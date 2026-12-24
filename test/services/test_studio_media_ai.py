from io import BytesIO
from threading import Event
from uuid import uuid4
from zipfile import ZipFile

import pytest
from fastapi.testclient import TestClient
from PIL import Image

from app import studio
from app.services import studio_media_ai, studio_production


def test_project_package_round_trip_with_media(monkeypatch, tmp_path):
    monkeypatch.setattr(studio, "STORAGE", tmp_path)
    client = TestClient(studio.app, base_url="http://localhost")
    project = uuid4().hex
    asset = {"id": str(uuid4()), "name": "foto.png"}
    draft = {"name": "Paket uji", "format": "explainer", "language": "id", "aspect": "landscape",
             "minutes": 1, "chapters": [{"id": str(uuid4()), "title": "Bab", "seconds": 8, "footage": asset}]}
    path = f"/api/projects/{project}"
    assert client.put(path, json=draft).status_code == 200
    assert client.put(path + f"/assets/{asset['id']}?name=foto.png", content=b"asset-bytes").status_code == 200
    archive = client.get(path + "/package")
    assert archive.status_code == 200
    with ZipFile(BytesIO(archive.content)) as package:
        assert len(package.namelist()) == 2
    imported = client.post("/api/import-project", files={"file": ("proyek.zip", archive.content, "application/zip")})
    assert imported.status_code == 201
    new = imported.json()["id"]
    assert new != project
    assert client.get(f"/api/projects/{new}/assets/{asset['id']}?name=foto.png").content == b"asset-bytes"
    assert {item["id"]: item["seconds"] for item in client.get("/api/teras").json()} == {project: 8, new: 8}


def test_shared_settings_write_without_returning_keys(monkeypatch):
    from app.config import config

    data = {}
    monkeypatch.setattr(config, "update_config_values_nonblocking", lambda section, changes: data.update(changes))
    monkeypatch.setattr(config, "try_save_config", lambda: True)
    monkeypatch.setattr(studio_media_ai, "settings", lambda: data)
    studio_media_ai.save_providers(studio_media_ai.Providers(
        provider="openai", model="my-model", endpoint="https://example.com/v1", key="secret", pexels="other-key",
    ))
    assert data["llm_provider"] == "openai"
    assert data["pexels_api_keys"] == ["other-key"]
    result = studio_media_ai.provider_state()
    assert result["configured"]["key"]
    assert "secret" not in str(result) and "other-key" not in str(result)


def test_shared_settings_clear_stored_keys(monkeypatch):
    from app.config import config

    data = {
        "llm_provider": "openai", "openai_api_key": "secret", "astrine_fal_key": "fal",
        "pexels_api_keys": ["pexels"], "wavespeed_api_keys": ["wavespeed"],
    }
    monkeypatch.delenv("FAL_KEY", raising=False)
    monkeypatch.setattr(config, "update_config_values_nonblocking", lambda section, changes: data.update(changes))
    monkeypatch.setattr(config, "try_save_config", lambda: True)
    monkeypatch.setattr(studio_media_ai, "settings", lambda: data)

    studio_media_ai.save_providers(studio_media_ai.Providers(
        provider="openai", model="my-model", clear=["key", "fal_key", "pexels", "wavespeed"],
    ))

    assert data["openai_api_key"] == ""
    assert data["astrine_fal_key"] == ""
    assert data["pexels_api_keys"] == []
    assert data["wavespeed_api_keys"] == []
    assert not any(studio_media_ai.provider_state()["configured"].values())
    with pytest.raises(ValueError):
        studio_media_ai.save_providers(studio_media_ai.Providers(
            provider="openai", model="my-model", key="new", clear=["key"],
        ))
    with pytest.raises(ValueError):
        studio_media_ai.save_providers(studio_media_ai.Providers(
            provider="local", clear=["key"],
        ))


def test_fal_mode_payloads_and_media_download(monkeypatch, tmp_path):
    import fal_client

    calls = []

    class Handle:
        request_id = "mock-request"

        def status(self):
            return fal_client.Completed(logs=None, metrics={})

        def get(self, *, interval=0.1):
            file = {"url": "https://v3b.fal.media/media/output"}
            return {"images": [file], "video": file}

        def cancel(self):
            raise AssertionError("unexpected cancel")

    class Client:
        def __init__(self, key):
            assert key == "mock-key"

        def upload_file(self, path):
            return "https://fal.media/" + path.name

        def submit(self, model, arguments, **kwargs):
            calls.append((model, arguments))
            return Handle()

    class Response:
        status_code = 200

        def __enter__(self):
            return self

        def __exit__(self, *args):
            pass

        def raise_for_status(self):
            pass

        def iter_content(self, size):
            picture = BytesIO()
            Image.new("RGB", (4, 4)).save(picture, "PNG")
            yield picture.getvalue()

    monkeypatch.setattr(fal_client, "SyncClient", Client)
    monkeypatch.setattr(studio_media_ai, "settings", lambda: {"astrine_fal_key": "mock-key"})
    monkeypatch.setattr(studio_media_ai.requests, "get", lambda *args, **kwargs: Response())
    monkeypatch.setattr(studio_media_ai.studio_production, "probe", lambda *_: (5, [{"codec_type": "video"}]))
    expected = {
        "restyle": {"image_url", "prompt"}, "video-restyle": {"video_url", "prompt"},
        "animate": {"start_image_url", "prompt", "duration", "generate_audio"},
        "motion": {"image_url", "video_url", "character_orientation", "keep_original_sound", "prompt"},
        "lip": {"video_url", "audio_url"},
    }
    for mode, fields in expected.items():
        name = studio_media_ai.run_media(tmp_path, tmp_path / "input", tmp_path / "reference", mode, "anime", "", 5)
        assert (tmp_path / name).is_file()
        assert calls[-1][0] == studio_media_ai.MODELS[mode]
        assert calls[-1][1].keys() == fields


def test_run_media_cancels_provider_request(monkeypatch, tmp_path):
    import fal_client

    cancel = Event()
    cancelled = []

    class Handle:
        def status(self):
            cancel.set()
            return fal_client.Queued(position=1)

        def get(self, *, interval=0.1):
            raise AssertionError("result should not be fetched after cancel")

        def cancel(self):
            cancelled.append(True)

    class Client:
        def __init__(self, key):
            pass

        def upload_file(self, path):
            return "https://fal.media/" + path.name

        def submit(self, model, arguments, **kwargs):
            return Handle()

    monkeypatch.setattr(fal_client, "SyncClient", Client)
    monkeypatch.setattr(studio_media_ai, "settings", lambda: {"astrine_fal_key": "mock-key"})

    with pytest.raises(studio_production.StudioCancelled):
        studio_media_ai.run_media(tmp_path, tmp_path / "input", tmp_path / "reference", "restyle", "anime", "", 5, cancel=cancel)
    assert cancelled == [True]
