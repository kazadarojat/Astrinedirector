"""Local character library and sound/video preparation for browser animation."""

import json
import logging
from pathlib import Path, PurePosixPath
import re
from typing import Literal
from uuid import UUID, uuid4

from fastapi import APIRouter, HTTPException, Request
from fastapi.responses import FileResponse
from pydantic import BaseModel, Field
from starlette.concurrency import run_in_threadpool

from app import paths
from app.services import studio_auto, studio_production
from app.services.video_project import _atomic_json

router = APIRouter()
IMAGE = {".png", ".jpg", ".jpeg", ".webp"}
MODEL_3D = {".glb", ".gltf", ".vrm", ".fbx", ".bin", ".json"} | IMAGE
LIVE2D = {".moc3", ".json"} | IMAGE
MODEL = MODEL_3D | LIVE2D
ACTIONS = {"idle", "nod", "wave", "explain", "happy"}
LOG = logging.getLogger(__name__)
GESTURE_SCHEMA = {
    "type": "object",
    "properties": {"moves": {"type": "array", "items": {"type": "string", "enum": sorted(ACTIONS)},
                             "minItems": 2, "maxItems": 4}},
    "required": ["moves"], "additionalProperties": False,
}


class Profile(BaseModel):
    name: str = Field(min_length=1, max_length=100)
    kind: Literal["model", "live2d", "photo"]


class Performance(BaseModel):
    title: str = Field(default="Karakter", min_length=1, max_length=100)
    script: str = Field(min_length=1, max_length=3000)
    direction: str = Field(default="", max_length=500)
    language: Literal["id", "en"] = "id"
    voice: Literal["female", "male"] = "female"
    rate: float = Field(default=1, ge=0.5, le=2)


def data_dir():
    return paths.runtime_root() / "storage" / "studio" / "characters"


def record(folder, name):
    file = folder / name
    if not file.is_file():
        raise HTTPException(404, "Karakter atau render tidak ditemukan.")
    return json.loads(file.read_text(encoding="utf-8"))


def safe_asset(name):
    path = PurePosixPath(name.replace("\\", "/"))
    if path.is_absolute() or not path.parts or len(path.parts) > 12 or any(
        item == ".." or not re.fullmatch(r"[\w .()@+-]{1,150}", item) or item.endswith((".", " "))
        or item.split(".")[0].upper() in {"CON", "PRN", "AUX", "NUL", *(f"{prefix}{i}" for prefix in ("COM", "LPT") for i in range(1, 10))}
        for item in path.parts
    ):
        raise HTTPException(400, "Nama atau jalur file model tidak valid.")
    return path


async def save_upload(request, target, limit):
    target.parent.mkdir(parents=True, exist_ok=True)
    temporary = target.with_name(uuid4().hex + ".part")
    size = 0
    try:
        with temporary.open("xb") as handle:
            async for chunk in request.stream():
                size += len(chunk)
                if size > limit:
                    raise HTTPException(413, "File melebihi batas unggahan.")
                handle.write(chunk)
        if not size:
            raise HTTPException(400, "File kosong.")
        temporary.replace(target)
    finally:
        temporary.unlink(missing_ok=True)


@router.get("/api/characters")
def characters():
    profiles = []
    for manifest in sorted(data_dir().glob("*/profile.json"), key=lambda item: item.stat().st_mtime, reverse=True):
        profile = record(manifest.parent, "profile.json")
        profile["files"] = [
            item.relative_to(manifest.parent / "files").as_posix() for item in (manifest.parent / "files").rglob("*")
            if item.is_file() and item.suffix.lower() in MODEL
        ]
        profiles.append(profile)
    return profiles


@router.post("/api/characters", status_code=201)
def add_character(profile: Profile):
    if not profile.name.strip():
        raise HTTPException(400, "Beri nama karakter.")
    identifier = uuid4().hex
    info = {"id": identifier, "name": profile.name.strip(), "kind": profile.kind}
    _atomic_json(data_dir() / identifier / "profile.json", info)
    return info


@router.put("/api/characters/{identifier}/files/{name:path}")
async def upload_character(identifier: UUID, name: str, request: Request):
    folder = data_dir() / identifier.hex
    profile = record(folder, "profile.json")
    path = safe_asset(name)
    supported = {"photo": IMAGE, "live2d": LIVE2D, "model": MODEL}[profile["kind"]]
    if path.suffix.lower() not in supported:
        raise HTTPException(400, "Format ini tidak didukung untuk karakter tersebut.")
    if profile["kind"] == "photo" and (len(path.parts) != 1 or path.stem not in {"face", "body"}):
        raise HTTPException(400, "Pilih slot foto wajah atau seluruh badan.")
    target = folder / "files" / Path(*path.parts)
    await save_upload(request, target, 15 * 1024 * 1024 if profile["kind"] == "photo" else 160 * 1024 * 1024)
    if profile["kind"] == "photo":
        for suffix in IMAGE - {target.suffix}:
            target.with_suffix(suffix).unlink(missing_ok=True)
    return {"name": path.as_posix()}


@router.get("/api/characters/{identifier}/files/{name:path}")
def character_file(identifier: UUID, name: str):
    path = safe_asset(name)
    target = data_dir() / identifier.hex / "files" / Path(*path.parts)
    if path.suffix.lower() not in MODEL or not target.is_file():
        raise HTTPException(404)
    return FileResponse(target, headers={"X-Content-Type-Options": "nosniff"})


@router.get("/api/character-runtime/{name}")
def runtime_file(name: Literal["face_landmarker.task", "live2dcubismcore.min.js"]):
    folder = "face" if name.endswith(".task") else "live2d"
    asset = paths.runtime_root() / ".studio-tools" / folder / name
    if not asset.is_file():
        raise HTTPException(404)
    return FileResponse(asset, media_type="application/javascript" if name.endswith(".js") else "application/octet-stream")


@router.post("/api/character-renders", status_code=201)
def prepare_performance(body: Performance):
    if not body.script.strip():
        raise HTTPException(400, "Masukkan narasi karakter.")
    key = uuid4().hex
    folder = data_dir() / "renders" / key
    folder.mkdir(parents=True)
    session = {"name": body.title, "script": body.script}
    chapter = {"id": key, "title": body.title, "script": body.script, "seconds": 10, "audio": None, "footage": None}
    try:
        sound, _, _ = studio_production.chapter_audio(
            folder, folder, chapter, {"language": body.language}, body.voice, rate=body.rate,
        )
        if not sound:
            raise ValueError("Narasi belum berhasil dibuat.")
        audio = folder / "speech.mp3"
        audio.write_bytes(sound.read_bytes())
        duration, _ = studio_production.probe(audio)
        if not 0 < duration <= 180:
            raise ValueError("Satu render karakter dibatasi tiga menit.")
    except (ValueError, OSError) as exc:
        raise HTTPException(422, str(exc)) from exc
    moves = ["idle", "explain", "nod"]
    ai = False
    if body.direction.strip():
        try:
            settings = studio_production.llm_settings(start=True)
            if settings:
                from app.services import llm

                reply = studio_auto.inference(
                    'Choose 2–4 gesture beats that suit the narration and direction. Return a JSON object '
                    'like {"moves":["idle","explain","nod"]}. Only use idle, nod, wave, explain, happy.\n'
                    + json.dumps({"direction": body.direction, "narration": body.script[:1400]}, ensure_ascii=False),
                    settings, schema=GESTURE_SCHEMA, max_tokens=180,
                )
                selected = llm._extract_embedded_json(reply, "{").get("moves")
                if isinstance(selected, list) and 2 <= len(selected) <= 4 and all(
                    isinstance(item, str) and item in ACTIONS for item in selected
                ):
                    moves, ai = selected, True
        except Exception as exc:
            LOG.warning("Rencana gerak memakai preset setelah %s.", type(exc).__name__)
    _atomic_json(folder / "render.json", {**session, "duration": duration, "moves": moves, "ai": ai})
    return {"id": key, "duration": duration, "moves": moves, "ai": ai}


@router.put("/api/character-renders/{identifier}/capture")
async def publish_performance(identifier: UUID, request: Request):
    folder = data_dir() / "renders" / identifier.hex
    render = record(folder, "render.json")
    capture = folder / (uuid4().hex + ".webm")
    export = capture.with_suffix(".mp4")
    try:
        await save_upload(request, capture, 160 * 1024 * 1024)
        await run_in_threadpool(
            studio_production.ffmpeg, "-f", "matroska", "-i", capture, "-i", folder / "speech.mp3",
            "-map", "0:v:0", "-map", "1:a:0", "-vf", "fps=24,format=yuv420p,tpad=stop_mode=clone:stop_duration=1",
            "-t", render["duration"], "-c:v", "libx264", "-preset", "veryfast", "-c:a", "aac", "-ar", 48000,
            "-movflags", "+faststart", export,
        )
        export.replace(folder / "karakter.mp4")
    except (OSError, ValueError) as exc:
        raise HTTPException(422, "Render karakter gagal: " + str(exc)) from exc
    finally:
        capture.unlink(missing_ok=True)
        export.unlink(missing_ok=True)
    return {"url": f"/api/character-renders/{identifier.hex}/karakter.mp4"}


@router.get("/api/character-renders/{identifier}/{name}")
def performance_file(identifier: UUID, name: Literal["speech.mp3", "karakter.mp4"], download: bool = False):
    asset = data_dir() / "renders" / identifier.hex / name
    if not asset.is_file():
        raise HTTPException(404)
    return FileResponse(asset, filename=name if download else None)
