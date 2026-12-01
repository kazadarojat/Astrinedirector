import json
import shutil
import time
from uuid import uuid4
from zipfile import ZipFile

import pytest
from fastapi.testclient import TestClient
from PIL import Image

from app import studio
from app.services import studio_auto, studio_production


@pytest.mark.parametrize("brief, expected", [
    ("Shorts untuk pemula", 45), ("Video penjelasan", 60),
    ("Dokumenter 1 menit 30 detik tentang sungai", 90),
    ("Buat video 0,5 menit", 30), ("A 45-second narrated film", 45),
])
def test_target_seconds(brief, expected):
    assert studio_auto.target_seconds(brief) == expected


def test_script_only_preserves_input_without_model(tmp_path, monkeypatch):
    monkeypatch.setattr(studio, "STORAGE", tmp_path / "studio")
    monkeypatch.setattr(studio_production, "llm_settings", lambda **_: None)
    script = "  Halo, ini naskah asli.\r\n\r\nSampai jumpa!   "
    with TestClient(studio.app, base_url="http://localhost") as client:
        response = client.post("/api/produce", json={
            "prompt": script, "mode": "script", "output": "script", "format": "podcast", "aspect": "landscape",
        })
        assert response.status_code == 202
        ids = response.json()
        project = "/api/projects/" + ids["project_id"]
        path = project + "/jobs/" + ids["id"]
        for _ in range(50):
            result = client.get(path).json()
            if result["state"] != "running":
                break
            time.sleep(.05)
        assert result["state"] == "done", result
        assert client.get(path + "/files/naskah.txt").content == script.encode()
        assert client.get("/api/queue").json()[0]["id"] == ids["id"]
        chapters = client.get(project).json()["chapters"]
        assert len(chapters) == 2
        assert "".join(chapter["script"] for chapter in chapters) == script


@pytest.mark.skipif(not (shutil.which("ffmpeg") and shutil.which("ffprobe")), reason="FFmpeg and FFprobe required")
def test_prompt_creates_reviewable_upload_package(tmp_path, monkeypatch):
    monkeypatch.setattr(studio, "STORAGE", tmp_path / "studio")
    monkeypatch.setattr(studio_production, "llm_settings", lambda **_: {"configured": True})
    monkeypatch.setattr(studio_production, "stock_key", lambda: "")
    plan = {
        "title": "Air dan Akar", "description": "Mengenal kebutuhan air dan udara pada akar tanaman.",
        "aspect": "portrait", "format": "explainer", "language": "id", "voice": "female", "mood": "ambient",
        "beats": [
            {"title": "Air untuk akar", "detail": "Akar menyerap air dari media", "search": "watering plants", "motif": "nature"},
            {"title": "Ruang untuk udara", "detail": "Jaga pori media tanam tetap terbuka", "search": "plant root soil", "motif": "nature"},
        ],
    }
    answers = iter([json.dumps(plan), "Akar tanaman menyerap air dari media tempat ia tumbuh.",
                    "Pori yang terbuka juga membantu udara masuk ke media."])
    monkeypatch.setattr(studio_auto, "inference", lambda *args, **kwargs: next(answers))
    audio = tmp_path / "voice.wav"
    studio_production.ffmpeg("-f", "lavfi", "-i", "sine=frequency=440", "-t", 2, "-c:a", "pcm_s16le", audio)
    monkeypatch.setattr(studio_production, "chapter_audio", lambda *args: (audio, None, 2))
    source, asset = uuid4(), uuid4()
    folder = studio.STORAGE / source.hex / "uploads"
    folder.mkdir(parents=True)
    Image.new("RGB", (160, 90), "#4fac8e").save(folder / f"{asset.hex}.jpg")
    with TestClient(studio.app, base_url="http://localhost") as client:
        response = client.post("/api/produce", json={
            "prompt": "Buat Shorts 15 detik tentang media tanam", "source_project": str(source),
            "assets": [{"id": str(asset), "name": "Gambar.jpg"}],
        })
        assert response.status_code == 202, response.text
        ids = response.json()
        project = "/api/projects/" + ids["project_id"]
        path = project + "/jobs/" + ids["id"]
        for _ in range(220):
            result = client.get(path).json()
            if result["state"] != "running":
                break
            time.sleep(.15)
        assert result["state"] == "done", result
        assert client.get(project).json()["chapters"][1]["title"] == "Ruang untuk udara"
        assert client.get(project + "/jobs/latest").json()["id"] == ids["id"]
        root = studio.STORAGE / ids["project_id"] / "jobs" / ids["id"]
        with ZipFile(root / "paket-upload.zip") as package:
            assert set(package.namelist()) == {
                "video.mp4", "thumbnail.jpg", "subtitle.srt", "judul-deskripsi.txt", "naskah.md", "naskah.txt", "storyboard.md",
            }
        probe = studio_auto.upload_metadata(root / "video.mp4")
        video = next(item for item in probe["streams"] if item["codec_type"] == "video")
        assert (video["width"], video["height"]) == (1080, 1920)
        assert client.get(path + "/files/video.mp4", headers={"Range": "bytes=0-9"}).status_code == 206
