"""Readiness diagnostics and local model integrity checks."""

import json
import os

from app import paths, studio_doctor
from app.services import studio_local_model


def test_local_model_requires_complete_gguf(tmp_path, monkeypatch):
    monkeypatch.setattr(paths, "runtime_root", lambda: tmp_path)
    tools = tmp_path / ".studio-tools"
    server = tools / "llama" / ("llama-server.exe" if os.name == "nt" else "llama-server")
    server.parent.mkdir(parents=True)
    server.write_bytes(b"")
    model = tools / "models" / studio_local_model.MODELS[0]
    model.parent.mkdir(parents=True)
    model.write_bytes(b"GGUF" + b"0" * 8)
    monkeypatch.setitem(studio_local_model.EXPECTED_SIZES, model.name, model.stat().st_size + 4)

    assert studio_local_model.installed() is None
    assert studio_local_model.incomplete_model() == model

    with model.open("ab") as handle:
        handle.write(b"0000")
    assert studio_local_model.incomplete_model() is None
    assert studio_local_model.installed() == (server, model)


def test_doctor_reads_env_provider_and_stock(tmp_path, monkeypatch):
    monkeypatch.setattr(paths, "runtime_root", lambda: tmp_path)
    for key in ("STUDIO_LLM_PROVIDER", "STUDIO_LLM_MODEL", "STUDIO_LLM_API_KEY", "OPENAI_API_KEY", "PEXELS_API_KEY"):
        monkeypatch.delenv(key, raising=False)
    (tmp_path / ".env").write_text(
        "STUDIO_LLM_PROVIDER=openai\nSTUDIO_LLM_MODEL=model-uji\nSTUDIO_LLM_API_KEY=rahasia\nPEXELS_API_KEY=stok\n",
        encoding="utf-8",
    )
    monkeypatch.setattr(studio_doctor, "local_model_install", lambda: None)
    monkeypatch.setattr(studio_doctor, "partial_model_state", lambda: None)

    model = studio_doctor.script_model_state()

    assert model == {"ok": True, "local": False, "provider": "openai"}
    assert "rahasia" not in json.dumps(model)
    assert studio_doctor.stock_state() == {"ok": True}


def test_doctor_collect_reports_partial_model(tmp_path, monkeypatch):
    monkeypatch.setattr(paths, "runtime_root", lambda: tmp_path)
    monkeypatch.setattr(studio_doctor, "CORE_PACKAGES", (("json", "json"),))
    monkeypatch.setattr(studio_doctor, "OPTIONAL_PACKAGES", (("astrine_missing_optional", "opsional"),))
    monkeypatch.setattr(studio_doctor, "executable", lambda name: str(tmp_path / name))
    monkeypatch.setattr(studio_doctor, "stock_state", lambda: {"ok": False})
    monkeypatch.setattr(studio_doctor, "craft_state", lambda root: {
        "ok": False, "filmcraft": False, "effectcraft": False, "anicraft": False,
    })
    monkeypatch.setattr(studio_doctor, "script_model_state", lambda: {
        "ok": False, "local": True, "partial": studio_doctor.LOCAL_MODELS[0],
        "partial_bytes": 6, "expected_bytes": 10,
    })
    draft = tmp_path / "storage" / "studio" / "project" / "draft.json"
    draft.parent.mkdir(parents=True)
    draft.write_text("{}", encoding="utf-8")

    data = studio_doctor.collect()

    assert data["status"] == "degraded"
    assert data["blocking"] == []
    assert data["packages"] == {"ok": True, "missing": [], "optional_missing": ["opsional"]}
    assert data["storage"]["projects"] == 1
    report = studio_doctor.format_report(data)
    assert "belum selesai" in report
    assert "server dapat dijalankan" in report
    assert "opsional" in report


def test_doctor_cli_json_and_quiet(capsys, monkeypatch):
    data = {
        "version": "test",
        "status": "ok",
        "blocking": [],
        "python": {"ok": True, "version": "3.12.0"},
        "packages": {"ok": True, "missing": [], "optional_missing": []},
        "render": {"ok": True, "ffmpeg": "ffmpeg", "ffprobe": "ffprobe"},
        "script_model": {"ok": True, "local": True, "model": "model.gguf", "size_bytes": 1024 ** 3},
        "stock": {"ok": False},
        "streamlit": {"ok": True},
        "characters": {"ok": True, "face_landmarker": True, "live2d": False, "wasm": True},
        "craft": {"ok": True, "filmcraft": True, "effectcraft": True, "anicraft": True},
        "storage": {"free_bytes": 2 * 1024 ** 3, "projects": 2},
    }
    monkeypatch.setattr(studio_doctor, "collect", lambda: data)

    assert studio_doctor.main(["--json"]) == 0
    payload = json.loads(capsys.readouterr().out)
    assert payload["status"] == "ok"
    assert studio_doctor.main([]) == 0
    report = capsys.readouterr().out
    assert "Astrine Studio doctor test" in report
    assert "siap dipakai" in report

    data["blocking"] = ["paket inti belum terpasang: fastapi"]
    assert studio_doctor.main(["--quiet"]) == 1
    captured = capsys.readouterr()
    assert captured.out == ""
    assert "belum siap" in captured.err
