"""Studio server safety, job cancellation, and diagnostics."""

import json
import shutil
import time
from concurrent.futures import ThreadPoolExecutor
from threading import Event, Thread
from uuid import uuid4

import pytest
from fastapi.testclient import TestClient

from app import studio
from app.services import studio_production


@pytest.fixture
def client(tmp_path, monkeypatch):
    monkeypatch.setattr(studio, "STORAGE", tmp_path)
    monkeypatch.setattr(studio, "ACTIVE", set())
    monkeypatch.setattr(studio, "AUTOMATIC", set())
    monkeypatch.setattr(studio, "MEDIA_ACTIVE", set())
    monkeypatch.setattr(studio, "CANCEL_EVENTS", {})
    monkeypatch.setattr(studio, "FUTURES", {})
    pool = ThreadPoolExecutor(max_workers=1, thread_name_prefix="studio-test")
    monkeypatch.setattr(studio, "WORKERS", pool)
    media_pool = ThreadPoolExecutor(max_workers=1, thread_name_prefix="studio-media-test")
    monkeypatch.setattr(studio, "MEDIA_WORKERS", media_pool)
    with TestClient(studio.app, base_url="http://localhost") as test_client:
        yield test_client, pool
    pool.shutdown(wait=True, cancel_futures=True)
    media_pool.shutdown(wait=True, cancel_futures=True)


def make_project(client):
    project = {
        "name": "Uji antrean", "format": "documentary", "language": "id",
        "minutes": 1, "aspect": "landscape",
        "chapters": [{
            "id": str(uuid4()), "title": "Bab satu", "seconds": 2,
            "script": "Narasi singkat untuk pengujian antrean.",
        }],
    }
    route = "/api/projects/" + uuid4().hex
    assert client.put(route, json=project).is_success
    return route


def wait_for(client, url, predicate, timeout=5):
    deadline = time.monotonic() + timeout
    while time.monotonic() < deadline:
        status = client.get(url).json()
        if predicate(status):
            return status
        time.sleep(0.02)
    pytest.fail(f"Job did not reach expected state: {status}")


@pytest.mark.parametrize("path", ["/api/projects", "/api/queue", "/api/capabilities", "/api/health"])
def test_cross_site_reads_are_rejected(client, path):
    http, _ = client
    assert http.get(path).status_code == 200
    assert http.get(path, headers={"Origin": "https://evil.example"}).status_code == 403
    assert http.get(path, headers={"Sec-Fetch-Site": "cross-site"}).status_code == 403
    assert http.get(path, headers={"Origin": "http://localhost"}).status_code == 200


def test_security_headers_and_health_shape(client):
    http, _ = client
    page = http.get("/")
    assert page.headers["x-frame-options"] == "SAMEORIGIN"
    assert page.headers["x-content-type-options"] == "nosniff"
    assert page.headers["content-security-policy"] == "frame-ancestors 'self'"
    data = http.get("/api/health").json()
    assert data["status"] in {"ok", "degraded"}
    assert data["version"]
    assert set(data["components"]) == {"render", "script_model", "stock", "streamlit", "characters", "craft"}
    assert data["components"]["render"]["ok"] == bool(shutil.which("ffmpeg") and shutil.which("ffprobe"))
    assert "partial" in data["components"]["script_model"]
    capabilities = http.get("/api/capabilities").json()
    assert isinstance(capabilities["model_partial"], bool)
    assert set(data["queue"]) == {"jobs", "media"}
    assert isinstance(data["storage"]["free_bytes"], int)
    assert isinstance(data["storage"]["projects"], int)


def test_health_status_requires_script_model(client, monkeypatch):
    http, _ = client
    monkeypatch.setattr(studio.shutil, "which", lambda name: "/bin/" + name)
    monkeypatch.setattr(studio_production, "llm_settings", lambda: None)
    monkeypatch.setattr(studio.studio_local_model, "incomplete_model", lambda: None)
    assert http.get("/api/health").json()["status"] == "degraded"
    monkeypatch.setattr(studio_production, "llm_settings", lambda: ("server", "model"))
    assert http.get("/api/health").json()["status"] == "ok"


def test_cancel_running_job_cleans_partial_output(client, monkeypatch):
    http, _ = client
    route = make_project(http)

    def slow_run(folder, work, project, job, update, cancel=None):
        (work / "partial.bin").write_bytes(b"partial")
        with studio_production.cancellation(cancel):
            for step in range(500):
                studio_production.check_cancelled()
                update("Memproses", step, 500)
                time.sleep(0.01)
        return {"files": []}

    monkeypatch.setattr(studio_production, "run", slow_run)
    response = http.post(route + "/jobs", json={"action": "export", "outputs": ["script"]})
    assert response.status_code == 202, response.text
    job_url = route + "/jobs/" + response.json()["id"]
    wait_for(http, job_url, lambda item: item.get("stage") == "Memproses")

    cancelled = http.post(job_url + "/cancel")
    assert cancelled.status_code == 202
    assert cancelled.json()["cancel_requested"] is True
    status = wait_for(http, job_url, lambda item: item["state"] == "cancelled")
    assert status["files"] == []
    assert status["stage"] == "Dibatalkan"
    job_folder = studio.STORAGE / route.rsplit("/", 1)[-1] / "jobs" / response.json()["id"]
    assert [item.name for item in job_folder.iterdir()] == ["status.json"]
    assert http.post(job_url + "/cancel").json()["state"] == "cancelled"


def test_queued_job_cancels_immediately_while_first_job_continues(client, monkeypatch):
    http, _ = client
    route = make_project(http)
    gate = Event()

    def blocking_run(folder, work, project, job, update, cancel=None):
        update("Memproses", 0, 1)
        try:
            while not gate.is_set():
                if cancel is not None and cancel.is_set():
                    raise studio_production.StudioCancelled()
                time.sleep(0.01)
        finally:
            gate.set()
        return {"files": []}

    monkeypatch.setattr(studio_production, "run", blocking_run)
    first = http.post(route + "/jobs", json={"action": "export", "outputs": ["script"]})
    assert first.status_code == 202
    first_url = route + "/jobs/" + first.json()["id"]
    wait_for(http, first_url, lambda item: item.get("stage") == "Memproses")

    second = http.post(route + "/jobs", json={"action": "export", "outputs": ["script"]})
    assert second.status_code == 202
    second_url = route + "/jobs/" + second.json()["id"]
    cancelled = http.post(second_url + "/cancel")
    assert cancelled.status_code == 202
    assert cancelled.json()["state"] == "cancelled"
    assert wait_for(http, second_url, lambda item: item["state"] == "cancelled")["files"] == []

    gate.set()
    assert wait_for(http, first_url, lambda item: item["state"] == "done")["state"] == "done"


def test_cancelling_finished_job_is_rejected(client, monkeypatch):
    http, _ = client
    route = make_project(http)
    monkeypatch.setattr(studio_production, "run", lambda *args, **kwargs: {"files": []})
    response = http.post(route + "/jobs", json={"action": "export", "outputs": ["script"]})
    job_url = route + "/jobs/" + response.json()["id"]
    wait_for(http, job_url, lambda item: item["state"] == "done")
    job_folder = studio.STORAGE / route.rsplit("/", 1)[-1] / "jobs" / response.json()["id"]
    assert (job_folder / "request.json").is_file()
    assert http.post(job_url + "/cancel").status_code == 409


def test_recover_jobs_resumes_persisted_requests(client, monkeypatch):
    http, _ = client
    route = make_project(http)
    project = http.get(route).json()
    jobs = studio.STORAGE / route.rsplit("/", 1)[-1] / "jobs"

    resumable = uuid4().hex
    (jobs / resumable).mkdir(parents=True)
    (jobs / resumable / "request.json").write_text(json.dumps({
        "job": {"action": "export", "outputs": ["script"]}, "project": project,
    }), encoding="utf-8")
    (jobs / resumable / "status.json").write_text(json.dumps({
        "id": resumable, "state": "running", "stage": "Memproses", "progress": 10, "action": "export",
    }), encoding="utf-8")

    incomplete = uuid4().hex
    (jobs / incomplete).mkdir()
    (jobs / incomplete / "status.json").write_text(json.dumps({
        "id": incomplete, "state": "running", "stage": "Memproses", "progress": 10, "action": "export",
    }), encoding="utf-8")

    cancelling = uuid4().hex
    (jobs / cancelling).mkdir()
    (jobs / cancelling / "request.json").write_text(json.dumps({
        "job": {"action": "export", "outputs": ["script"]}, "project": project,
    }), encoding="utf-8")
    (jobs / cancelling / "status.json").write_text(json.dumps({
        "id": cancelling, "state": "running", "stage": "Membatalkan…", "progress": 20,
        "action": "export", "cancel_requested": True,
    }), encoding="utf-8")
    (jobs / cancelling / "partial.bin").write_bytes(b"partial")

    monkeypatch.setattr(studio_production, "run", lambda *args, **kwargs: {"files": []})
    studio.recover_jobs()

    assert wait_for(http, route + "/jobs/" + resumable, lambda item: item["state"] == "done")["state"] == "done"
    assert http.get(route + "/jobs/" + incomplete).json()["state"] == "failed"
    assert http.get(route + "/jobs/" + cancelling).json()["state"] == "cancelled"
    assert [item.name for item in (jobs / cancelling).iterdir()] == ["status.json"]
    deadline = time.monotonic() + 2
    while studio.ACTIVE and time.monotonic() < deadline:
        time.sleep(0.01)
    assert not studio.ACTIVE


def test_media_job_can_be_cancelled(client, monkeypatch):
    http, _ = client
    route = make_project(http)
    asset = uuid4().hex
    assert http.put(route + f"/assets/{asset}?name=foto.png", content=b"image").status_code == 200
    monkeypatch.setattr(studio.studio_media_ai, "provider_state", lambda: {"configured": {"fal_key": True}})

    def slow_media(folder, source, reference, mode, style, prompt, duration, cancel=None):
        while not cancel.is_set():
            time.sleep(0.01)
        raise studio_production.StudioCancelled()

    monkeypatch.setattr(studio.studio_media_ai, "run_media", slow_media)
    response = http.post(route + "/media", json={"mode": "restyle", "source": {"id": asset, "name": "foto.png"}})
    assert response.status_code == 202, response.text
    media_url = route + "/media/" + response.json()["id"]
    wait_for(http, media_url, lambda item: item.get("stage") == "Provider memproses media")

    cancelled = http.post(media_url + "/cancel")
    assert cancelled.status_code == 202
    assert cancelled.json()["cancel_requested"] is True
    status = wait_for(http, media_url, lambda item: item["state"] == "cancelled")
    assert status["stage"] == "Dibatalkan"
    assert http.post(media_url + "/cancel").json()["state"] == "cancelled"


def test_stale_running_status_is_persisted_as_failed(client):
    http, _ = client
    route = make_project(http)
    job_id = uuid4().hex
    path = studio.STORAGE / route.rsplit("/", 1)[-1] / "jobs" / job_id / "status.json"
    path.parent.mkdir(parents=True)
    path.write_text(json.dumps({
        "id": job_id, "state": "running", "stage": "Memproses", "progress": 10, "action": "export",
    }), encoding="utf-8")

    status = http.get(route + "/jobs/" + job_id).json()
    assert status["state"] == "failed"
    assert "berhenti" in status["error"]
    assert json.loads(path.read_text(encoding="utf-8"))["state"] == "failed"


@pytest.mark.skipif(not shutil.which("ffmpeg"), reason="FFmpeg required")
def test_ffmpeg_stops_when_cancelled(tmp_path):
    cancel = Event()
    timer = Thread(target=lambda: (time.sleep(0.25), cancel.set()), daemon=True)
    timer.start()
    started = time.monotonic()
    with pytest.raises(studio_production.StudioCancelled):
        with studio_production.cancellation(cancel):
            studio_production.ffmpeg(
                "-re", "-f", "lavfi", "-i", "sine=frequency=440", "-t", "30", tmp_path / "long.wav",
            )
    assert time.monotonic() - started < 5
