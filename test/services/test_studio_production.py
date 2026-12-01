"""Studio integration checks using the same chapter renderer as the web UI."""

import json
import shutil
import subprocess
import time
from uuid import uuid4

import pytest
from fastapi.testclient import TestClient

from app import studio
from app.services import studio_production


@pytest.fixture
def workspace(tmp_path, monkeypatch):
    monkeypatch.setattr(studio, "STORAGE", tmp_path)
    project = {
        "name": "Sungai kota", "format": "documentary", "language": "id",
        "minutes": 1, "aspect": "landscape", "sources": "Catatan lapangan",
        "chapters": [
            {"id": str(uuid4()), "title": title, "seconds": seconds, "script": script}
            for title, seconds, script in [
                ("Di tepi sungai", 2, "Sungai melintasi pusat kota."),
                ("Sebelum senja", 3, "Lihat tanggul dari arah jembatan."),
            ]
        ],
    }
    client = TestClient(studio.app, base_url="http://localhost")
    route = "/api/projects/" + uuid4().hex
    assert client.put(route, json=project).is_success
    return client, route, project


def complete(client, route, payload):
    response = client.post(route + "/jobs", json=payload)
    assert response.status_code == 202, response.text
    job = route + "/jobs/" + response.json()["id"]
    for _ in range(150):
        status = client.get(job).json()
        if status["state"] != "running":
            assert status["state"] == "done", status
            return job, status
        time.sleep(.15)
    pytest.fail("Studio job did not finish")


def test_scope_and_independent_outputs(workspace):
    client, route, project = workspace
    job, status = complete(client, route, {
        "action": "export", "chapter": project["chapters"][1]["id"], "outputs": ["script", "storyboard"],
    })
    assert [row["name"] for row in status["files"]] == ["naskah.md", "storyboard.md"]
    assert "Sebelum senja" in client.get(job + "/files/naskah.md").text
    assert "Di tepi sungai" not in client.get(job + "/files/naskah.md").text
    assert client.get(job + "/files/status.json").status_code == 404
    assert client.put(route, headers={"Origin": "https://example.com"}, json=project).status_code == 403


def test_ai_chapters_use_user_notes(workspace, monkeypatch):
    from app.services import llm

    client, route, _ = workspace
    prompts = []
    monkeypatch.setenv("STUDIO_LLM_PROVIDER", "ollama")
    monkeypatch.setenv("STUDIO_LLM_MODEL", "test-model")

    def respond(prompt, **options):
        prompts.append(prompt)
        assert options["app_config"]["ollama_model_name"] == "test-model"
        return "Narasi hasil pengujian."

    monkeypatch.setattr(llm, "_generate_response", respond)
    _, status = complete(client, route, {"action": "write"})
    assert len(prompts) == len(status["chapters"]) == 2
    assert "Catatan lapangan" in prompts[0]
    assert "Narasi hasil pengujian." in prompts[1]


def test_stock_download_follows_supported_cdn(monkeypatch, tmp_path):
    from contextlib import nullcontext
    from types import SimpleNamespace

    calls = []

    def http_get(url, **options):
        calls.append(url)
        assert options["allow_redirects"] is False
        if len(calls) == 1:
            response = SimpleNamespace(is_redirect=True, headers={"Location": "https://edge.vimeocdn.com/video.mp4"})
        else:
            response = SimpleNamespace(is_redirect=False, status_code=200, iter_content=lambda _: [b"sample"])
        return nullcontext(response)

    monkeypatch.setattr(studio_production.requests, "get", http_get)
    destination = tmp_path / "stock.mp4"
    assert studio_production.download_stock("https://player.vimeo.com/external/example.mp4", destination)
    assert destination.read_bytes() == b"sample"
    assert not studio_production.download_stock("https://example.org/unknown.mp4", destination)
    assert len(calls) == 2


@pytest.mark.skipif(not (shutil.which("ffmpeg") and shutil.which("ffprobe")), reason="FFmpeg and FFprobe required")
def test_render_camera_sound_stills_music_captions_and_chapters(workspace, tmp_path):
    client, route, project = workspace
    clip = tmp_path / "presenter.mp4"
    studio_production.ffmpeg("-f", "lavfi", "-i", "color=c=blue:s=240x160:r=24",
                             "-f", "lavfi", "-i", "sine=frequency=440",
                             "-t", 1, "-c:v", "libx264", "-c:a", "aac", clip)
    asset = uuid4()
    uploaded = client.put(route + f"/assets/{asset}?name=Presenter.mp4", content=clip.read_bytes())
    assert uploaded.is_success
    project["chapters"][0]["footage"] = uploaded.json()
    assert client.put(route, json=project).is_success
    _, music = complete(client, route, {"action": "export", "outputs": ["music"], "mood": "bright"})
    assert [item["name"] for item in music["files"]] == ["musik.mp3"]
    job, status = complete(client, route, {
        "action": "export", "outputs": ["audio", "music", "subtitle", "video"],
        "voice": "recorded", "mood": "cinematic", "mix": True,
    })
    assert {item["name"] for item in status["files"]} == {"narasi.mp3", "musik.mp3", "subtitle.srt", "video.mp4"}
    assert status["notes"]
    mp4 = tmp_path / "rendered.mp4"
    mp4.write_bytes(client.get(job + "/files/video.mp4").content)
    result = subprocess.check_output(["ffprobe", "-v", "error", "-show_streams", "-show_chapters", "-of", "json", str(mp4)])
    data = json.loads(result)
    assert {row["codec_type"] for row in data["streams"]} >= {"video", "audio", "subtitle"}
    assert [row["tags"]["title"] for row in data["chapters"]] == ["Di tepi sungai", "Sebelum senja"]
    assert float(data["chapters"][1]["start_time"]) < 1.1
