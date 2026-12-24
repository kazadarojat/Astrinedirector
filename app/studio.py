"""Astrine Studio local server and chapter production workspace."""

import importlib.util
import json
import os
import shutil
from zipfile import ZIP_STORED, ZipFile, BadZipFile
from concurrent.futures import ThreadPoolExecutor
from contextlib import asynccontextmanager
from pathlib import Path
from threading import Event, Lock, RLock
from typing import Literal
from uuid import UUID, uuid4

from dotenv import load_dotenv
from fastapi import FastAPI, HTTPException, Request, UploadFile
from fastapi.exception_handlers import request_validation_exception_handler
from fastapi.exceptions import RequestValidationError
from fastapi.responses import FileResponse, JSONResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field, model_validator
from starlette.middleware.trustedhost import TrustedHostMiddleware
from starlette.background import BackgroundTask
from starlette.concurrency import run_in_threadpool

from app import __version__, paths
from app.services import studio_auto, studio_avatars, studio_documents, studio_edit_agent, studio_local_model, studio_media_ai, studio_production
from app.services.video_project import _atomic_json
from app.services import studio_craft

ROOT = paths.runtime_root()
load_dotenv(ROOT / ".env")
TOOLS = ROOT / ".studio-tools" / "bin"
if TOOLS.is_dir():
    os.environ["PATH"] = str(TOOLS) + os.pathsep + os.environ["PATH"]

# Environment and PATH are configured above before app settings and routers load.
from app.asgi import application_lifespan, exception_handler, protect_generated_task_files, validation_exception_handler  # noqa: E402
from app.models.exception import HttpException  # noqa: E402
from app.router import root_api_router  # noqa: E402
from app.utils import utils  # noqa: E402

STORAGE = ROOT / "storage" / "studio"
ASSET_TYPES = {
    ".mp4", ".mov", ".mkv", ".webm", ".png", ".jpg", ".jpeg", ".webp",
    ".mp3", ".wav", ".m4a", ".aac", ".flac", ".ogg",
}
WORKERS = ThreadPoolExecutor(max_workers=1, thread_name_prefix="studio")
MEDIA_WORKERS = ThreadPoolExecutor(max_workers=1, thread_name_prefix="studio-media")
MEDIA_ACTIVE = set()
ACTIVE = set()
AUTOMATIC = set()
CANCEL_EVENTS = {}
FUTURES = {}
LOCK = RLock()
FILE_LOCK = Lock()

class ProductionWorkspace:
    """Load the embedded Streamlit workspace only when /production is visited."""

    def __init__(self, script: Path):
        self.script = script
        self.application = None
        self.lock = Lock()

    def load(self):
        if self.application is None:
            with self.lock:
                if self.application is None:
                    import streamlit

                    streamlit.config.set_option("theme.primaryColor", "#007f78")
                    self.application = streamlit.App(self.script)
        return self.application

    async def __call__(self, scope, receive, send):
        try:
            application = await run_in_threadpool(self.load)
        except ModuleNotFoundError as error:
            if not (error.name or "").startswith("streamlit"):
                raise
            if scope["type"] == "websocket":
                await send({"type": "websocket.close", "code": 1011})
            else:
                await JSONResponse(
                    {"detail": "Produksi lanjutan membutuhkan paket Streamlit."}, status_code=503
                )(scope, receive, send)
            return
        await application(scope, receive, send)


production = ProductionWorkspace(Path(__file__).resolve().parents[1] / "webui" / "Main.py")


@asynccontextmanager
async def studio_lifespan(application):
    recover_jobs()
    async with application_lifespan(application):
        yield


app = FastAPI(title="Astrine Studio", lifespan=studio_lifespan)
app.add_middleware(TrustedHostMiddleware, allowed_hosts=["localhost", "127.0.0.1", "[::1]"])
app.add_exception_handler(HttpException, exception_handler)
app.middleware("http")(protect_generated_task_files)


@app.exception_handler(RequestValidationError)
async def validation_error(request, error):
    if request.url.path.startswith("/api/v1/"):
        return validation_exception_handler(request, error)
    return await request_validation_exception_handler(request, error)


@app.middleware("http")
async def local_requests(request: Request, call_next):
    origin = request.headers.get("origin")
    expected_origin = f"{request.url.scheme}://{request.headers.get('host', '')}"
    protected = request.url.path.startswith(("/api", "/tasks", "/production"))
    if (protected or request.method not in {"GET", "HEAD"}) and (
        request.headers.get("sec-fetch-site") == "cross-site"
        or (origin and origin != expected_origin)
    ):
        return JSONResponse({"detail": "Permintaan harus berasal dari Studio lokal."}, status_code=403)
    return await call_next(request)


@app.middleware("http")
async def local_headers(request: Request, call_next):
    response = await call_next(request)
    response.headers.setdefault("X-Content-Type-Options", "nosniff")
    response.headers.setdefault("X-Frame-Options", "SAMEORIGIN")
    response.headers.setdefault("Referrer-Policy", "no-referrer")
    response.headers.setdefault("Content-Security-Policy", "frame-ancestors 'self'")
    return response


class Asset(BaseModel):
    id: UUID
    name: str = Field(max_length=255)


class EditMedia(Asset):
    note: str = Field(default="", max_length=120)


class Chapter(BaseModel):
    id: UUID
    title: str = Field(max_length=180)
    seconds: int = Field(ge=1, le=1200)
    script: str = Field(default="", max_length=20000)
    visual: str = Field(default="", max_length=4000)
    stock: str = Field(default="", max_length=150)
    motif: Literal["nature", "city", "technology", "product", "people", "abstract"] | None = None
    footage: Asset | None = None
    overlay: Asset | None = None
    overlay_position: Literal["top-left", "top-right", "bottom-left", "bottom-right", "center"] = "top-right"
    overlay_scale: int = Field(default=28, ge=5, le=100)
    audio: Asset | None = None
    trim_start: float = Field(default=0, ge=0, le=3600)
    trim_end: float | None = Field(default=None, gt=0, le=3600)
    speed: float = Field(default=1, ge=0.5, le=2)
    fit: Literal["crop", "contain"] = "crop"
    transition: Literal["cut", "fade"] = "cut"
    duration_locked: bool = False
    gain: float = Field(default=1, ge=0, le=2)
    brightness: float = Field(default=1, ge=0.5, le=1.5)
    contrast: float = Field(default=1, ge=0.5, le=2)
    saturation: float = Field(default=1, ge=0, le=2)

    @model_validator(mode="after")
    def validate_trim(self):
        if self.trim_end is not None and self.trim_end <= self.trim_start:
            raise ValueError("Akhir footage harus sesudah awal.")
        return self


class Project(BaseModel):
    name: str = Field(max_length=180)
    format: studio_auto.ContentFormat
    brief: str = Field(default="", max_length=5000)
    sources: str = Field(default="", max_length=16000)
    language: Literal["id", "en"]
    minutes: int = Field(ge=1, le=60)
    aspect: Literal["landscape", "portrait", "square"]
    chapters: list[Chapter] = Field(min_length=1, max_length=100)
    bgm: Asset | None = None
    edit_media: list[EditMedia] = Field(default_factory=list, max_length=studio_edit_agent.MAX_MEDIA)

    @model_validator(mode="after")
    def validate_chapters(self):
        if len({chapter.id for chapter in self.chapters}) != len(self.chapters):
            raise ValueError("Setiap bab harus memiliki ID yang berbeda.")
        if sum(chapter.seconds for chapter in self.chapters) > 3600:
            raise ValueError("Total target durasi bab maksimal 60 menit.")
        return self


class Job(BaseModel):
    action: Literal["write", "export"]
    chapter: UUID | None = None
    outputs: set[Literal["script", "storyboard", "music", "audio", "subtitle", "video"]] = Field(default_factory=set)
    voice: Literal["none", "recorded", "female", "male"] = "none"
    mood: Literal["ambient", "cinematic", "bright", "upload"] = "ambient"
    stock: bool = False
    mix: bool = False
    voice_volume: float = Field(default=1, ge=0, le=2)
    voice_speed: float = Field(default=1, ge=0.5, le=2)
    music_volume: float = Field(default=0.15, ge=0, le=1)
    caption_placement: Literal["separate", "top", "middle", "bottom"] = "separate"
    caption_font: Literal["Arial", "Georgia", "Consolas"] = "Arial"
    caption_size: int = Field(default=16, ge=12, le=42)
    caption_color: str = Field(default="#ffffff", pattern=r"^#[0-9a-fA-F]{6}$")
    caption_outline: str = Field(default="#000000", pattern=r"^#[0-9a-fA-F]{6}$")
    caption_width: float = Field(default=2, ge=0, le=6)
    caption_box: bool = False


class EditApply(BaseModel):
    revision: str = Field(pattern=r"^[a-f0-9]{64}$")
    chapters: list[Chapter] = Field(min_length=1, max_length=studio_edit_agent.MAX_CHAPTERS)


class PromptRequest(BaseModel):
    prompt: str = Field(min_length=1, max_length=18000)
    mode: Literal["idea", "script"] = "idea"
    output: Literal["video", "script"] = "video"
    format: studio_auto.ContentFormat | None = None
    aspect: Literal["landscape", "portrait", "square"] | None = None
    language: Literal["id", "en"] | None = None
    voice: Literal["female", "male"] | None = None
    seconds: int | None = Field(default=None, ge=10, le=3600)
    caption: Literal["bold", "minimal", "separate"] | None = None
    footage: Literal["auto", "graphics", "images", "uploads"] = "auto"
    source_project: UUID | None = None
    assets: list[Asset] = Field(default_factory=list, max_length=12)


def project_dir(project_id: UUID):
    return STORAGE / project_id.hex


def read_json(path):
    # Windows can reject a replace while another thread has the file open.
    with FILE_LOCK:
        if not path.is_file():
            raise HTTPException(404, "File atau proyek belum tersedia.")
        return json.loads(path.read_text(encoding="utf-8"))


def write_json(path, value):
    with FILE_LOCK:
        _atomic_json(path, value)


def save_result(folder, job_id, project, job, cancel=None):
    result_path = folder / "jobs" / job_id / "status.json"
    automatic = job["action"] == "produce"
    progress = 0

    def update(stage, current, total):
        nonlocal progress
        if cancel is not None and cancel.is_set():
            raise studio_production.StudioCancelled()
        progress = max(progress, min(99, round(current * 100 / total)))
        write_json(result_path, {
            "id": job_id, "state": "running", "stage": stage, "progress": progress,
            "action": job["action"],
        })

    try:
        if automatic:
            plan_path = folder / "production.json"
            if plan_path.is_file():
                production = read_json(plan_path)
            else:
                options = job.get("options") or {}
                if options.get("mode") == "script":
                    production = studio_auto.from_script(job["prompt"], options)
                else:
                    production = studio_auto.plan(
                        job["prompt"], lambda stage, step, total: update(stage, step / total * 28, 100), options
                    )
                production["caption"] = options.get("caption")
                production["footage"] = options.get("footage", "auto")
                visuals = options.get("visuals", [])
                for index, chapter in enumerate(production["project"]["chapters"]):
                    if visuals and (index < len(visuals) or options.get("footage") == "uploads"):
                        chapter["footage"] = visuals[index % len(visuals)]
                if options.get("music"):
                    production["project"]["bgm"] = options["music"]
                    production["mood"] = "upload"
                production["project"] = Project.model_validate(production["project"]).model_dump(mode="json")
                write_json(plan_path, production)
                write_json(folder / "draft.json", production["project"])
            if job.get("options", {}).get("output") == "script":
                data = studio_auto.save_script(result_path.parent, production)
            else:
                data = studio_auto.render(folder, result_path.parent, production, update, cancel=cancel)
        else:
            data = studio_production.run(folder, result_path.parent, project, job, update, cancel=cancel)
        if cancel is not None and cancel.is_set():
            raise studio_production.StudioCancelled()
        result = {"id": job_id, "state": "done", "progress": 100, "action": job["action"], **data}
    except studio_production.StudioCancelled:
        result = {
            "id": job_id, "state": "cancelled", "stage": "Dibatalkan", "progress": progress,
            "action": job["action"], "files": [],
        }
    except Exception as exc:
        result = {"id": job_id, "state": "failed", "error": str(exc), "action": job["action"]}
    with LOCK:
        try:
            if result["state"] == "cancelled":
                for child in result_path.parent.iterdir():
                    if child.name == "status.json":
                        continue
                    if child.is_dir():
                        shutil.rmtree(child, ignore_errors=True)
                    else:
                        child.unlink(missing_ok=True)
            write_json(result_path, result)
        finally:
            ACTIVE.discard(job_id)
            CANCEL_EVENTS.pop(job_id, None)
            FUTURES.pop(job_id, None)
            if automatic:
                AUTOMATIC.discard(folder.name)


@app.get("/api/capabilities")
def capabilities():
    model = studio_production.llm_settings()
    return {
        "ai": bool(model),
        "local_model": isinstance(model, tuple),
        "model_partial": not model and studio_local_model.incomplete_model() is not None,
        "stock": bool(studio_production.stock_key()),
        "render": bool(shutil.which("ffmpeg") and shutil.which("ffprobe")),
    }


@app.get("/api/health")
def health():
    ffmpeg = shutil.which("ffmpeg")
    ffprobe = shutil.which("ffprobe")
    model = studio_production.llm_settings()
    partial_model = None if model else studio_local_model.incomplete_model()
    storage = STORAGE
    try:
        storage.mkdir(parents=True, exist_ok=True)
        free_bytes = shutil.disk_usage(storage).free
    except OSError:
        free_bytes = 0
    components = {
        "render": {"ok": bool(ffmpeg and ffprobe), "ffmpeg": bool(ffmpeg), "ffprobe": bool(ffprobe)},
        "script_model": {
            "ok": bool(model),
            "local": isinstance(model, tuple),
            "partial": partial_model.name if partial_model else None,
        },
        "stock": {"ok": bool(studio_production.stock_key())},
        "streamlit": {"ok": importlib.util.find_spec("streamlit") is not None},
        "characters": {
            "face_landmarker": (ROOT / ".studio-tools" / "face" / "face_landmarker.task").is_file(),
            "live2d": (ROOT / ".studio-tools" / "live2d" / "live2dcubismcore.min.js").is_file(),
            "wasm": (Path(__file__).resolve().parent / "studio_client" / "node_modules" / "@mediapipe" / "tasks-vision" / "wasm").is_dir(),
        },
        "craft": {
            **{name: bool(studio_craft.web_root(name)) for name in ("filmcraft", "effectcraft")},
            "anicraft": bool(studio_craft.ani_executable()),
        },
    }
    with LOCK:
        queue_state = {"jobs": len(ACTIVE), "media": len(MEDIA_ACTIVE)}
        projects_count = len(list(storage.glob("*/draft.json")))
    return {
        "status": "ok" if components["render"]["ok"] and components["script_model"]["ok"] else "degraded",
        "version": __version__,
        "components": components,
        "queue": queue_state,
        "storage": {"free_bytes": free_bytes, "projects": projects_count},
    }


@app.get("/api/queue")
def queue():
    rows = sorted(STORAGE.glob("*/jobs/*/status.json"), key=lambda file: file.stat().st_mtime_ns, reverse=True)[:30]
    items = []
    for row in rows:
        project = row.parents[2].name
        record = job_status(UUID(project), UUID(row.parent.name))
        items.append({**record, "project": project})
    return items


@app.get("/api/projects")
def projects():
    with LOCK:
        rows = sorted(STORAGE.glob("*/draft.json"), key=lambda path: path.stat().st_mtime, reverse=True)
        return [{"id": row.parent.name, "name": read_json(row)["name"]} for row in rows if row.parent.name not in AUTOMATIC]


@app.get("/api/provider-settings")
def provider_settings():
    return studio_media_ai.provider_state()


@app.put("/api/provider-settings")
def update_providers(body: studio_media_ai.Providers):
    try:
        studio_media_ai.save_providers(body)
    except ValueError as exc:
        raise HTTPException(422, str(exc)) from exc
    return studio_media_ai.provider_state()


@app.get("/api/teras")
def teras():
    with LOCK:
        items = []
        for row in sorted(STORAGE.glob("*/draft.json"), key=lambda file: file.stat().st_mtime, reverse=True):
            identifier = UUID(row.parent.name)
            draft = read_json(row)
            statuses = list(row.parent.glob("jobs/*/status.json")) + list(row.parent.glob("media/*/status.json"))
            latest = max(statuses, key=lambda file: file.stat().st_mtime, default=None)
            state = read_json(latest) if latest else {}
            if latest and latest.parent.parent.name == "jobs":
                state = job_status(identifier, UUID(latest.parent.name))
            elif latest:
                state = media_status(identifier, UUID(latest.parent.name))
            exported = next((file for file in sorted(row.parent.glob("jobs/*/video.mp4"),
                            key=lambda file: file.stat().st_mtime, reverse=True)
                            if (file.parent / "status.json").exists() and
                            any(item["name"] == "video.mp4" for item in read_json(file.parent / "status.json").get("files", []))), None)
            items.append({"id": identifier.hex, "name": draft["name"], "seconds": sum(chapter["seconds"] for chapter in draft["chapters"]),
                          "state": state.get("state", "draft"), "stage": state.get("stage"), "progress": state.get("progress", 0),
                          "video": f"/api/projects/{identifier.hex}/jobs/{exported.parent.name}/files/video.mp4?download=true" if exported else None})
        return items


def package_assets(draft):
    assets = list(studio_edit_agent.project_media(draft).values())
    if draft.get("bgm"):
        assets.append(draft["bgm"])
    return {UUID(asset["id"]).hex + Path(asset["name"]).suffix.lower(): asset for asset in assets}


@app.get("/api/projects/{project_id}/package")
def project_package(project_id: UUID, filmcraft: bool = False):
    folder = project_dir(project_id)
    draft = read_json(folder / "draft.json")
    output = folder / f"bundle-{uuid4().hex}.zip"
    try:
        with ZipFile(output, "w", compression=ZIP_STORED) as bundle:
            bundle.writestr("draft.json", json.dumps(draft, ensure_ascii=False))
            lengths = {}
            for name, asset in package_assets(draft).items():
                source = studio_production.asset_path(folder, asset)
                bundle.write(source, "uploads/" + name)
                if filmcraft and source.suffix not in studio_production.IMAGES:
                    lengths[asset["id"]] = studio_production.probe(source)[0]
            if filmcraft:
                bundle.writestr("timeline.otio", json.dumps(studio_craft.otio(draft, lengths), ensure_ascii=False))
    except (OSError, ValueError) as exc:
        output.unlink(missing_ok=True)
        raise HTTPException(422, str(exc)) from exc
    prefix = "filmcraft" if filmcraft else "astrine"
    return FileResponse(output, filename=f"{prefix}-{project_id.hex[:8]}.zip", background=BackgroundTask(output.unlink, missing_ok=True))


@app.get("/api/craft")
def craft_status():
    return {name: bool(studio_craft.web_root(name)) for name in ("filmcraft", "effectcraft")} | {
        "anicraft": bool(studio_craft.ani_executable())}


@app.get("/api/projects/{project_id}/filmcraft-timeline")
def filmcraft_timeline(project_id: UUID):
    folder = project_dir(project_id)
    draft = read_json(folder / "draft.json")
    assets = {row[field]["id"]: row[field] for row in draft["chapters"]
              for field in ("footage", "audio", "overlay") if row.get(field)}
    tag = uuid4().hex[:8] + "-"
    lengths = {}
    files = []
    total = 0
    try:
        for asset in assets.values():
            source = studio_production.asset_path(folder, asset)
            total += source.stat().st_size
            if total > 300 * 1024**2:
                raise ValueError("Kiriman melebihi 300 MB. Gunakan paket OTIO untuk proyek besar.")
            if source.suffix not in studio_production.IMAGES:
                lengths[asset["id"]] = studio_production.probe(source)[0]
            files.append({**asset, "filename": tag + source.name})
    except (OSError, ValueError) as exc:
        raise HTTPException(422, str(exc)) from exc
    return {"timeline": studio_craft.otio(draft, lengths, "/files/", tag), "assets": files}


@app.post("/api/craft/anicraft/open")
def craft_open_ani():
    try:
        studio_craft.open_ani()
    except (OSError, ValueError) as exc:
        raise HTTPException(422, str(exc)) from exc
    return {"opened": True}


@app.post("/api/import-project", status_code=201)
def import_project(file: UploadFile):
    identifier = uuid4()
    folder = project_dir(identifier)
    try:
        with ZipFile(file.file) as bundle:
            if bundle.getinfo("draft.json").file_size > 12 * 1024 * 1024:
                raise ValueError("Manifest proyek terlalu besar.")
            draft = Project.model_validate_json(bundle.read("draft.json")).model_dump(mode="json")
            assets = package_assets(draft)
            entries = [bundle.getinfo("uploads/" + name) for name in assets]
            if len(entries) > 250 or sum(item.file_size for item in entries) > 2 * 1024**3:
                raise ValueError("Paket proyek melebihi batas impor 2 GB.")
            (folder / "uploads").mkdir(parents=True)
            for name, entry in zip(assets, entries):
                if Path(name).suffix not in ASSET_TYPES:
                    raise ValueError("Format aset paket tidak didukung.")
                with bundle.open(entry) as source, (folder / "uploads" / name).open("xb") as target:
                    shutil.copyfileobj(source, target)
            write_json(folder / "draft.json", draft)
    except (BadZipFile, KeyError, OSError, ValueError, RuntimeError) as exc:
        shutil.rmtree(folder, ignore_errors=True)
        raise HTTPException(422, "Paket proyek tidak lengkap atau tidak valid.") from exc
    return {"id": identifier.hex}


class MediaRequest(BaseModel):
    mode: Literal["restyle", "video-restyle", "animate", "motion", "lip"]
    source: Asset
    reference: Asset | None = None
    style: str = Field(default="photorealistic", max_length=150)
    prompt: str = Field(default="", max_length=1200)
    duration: Literal[5, 10] = 5


@app.post("/api/projects/{project_id}/media", status_code=202)
def generate_media(project_id: UUID, body: MediaRequest):
    folder = project_dir(project_id)
    read_json(folder / "draft.json")
    if not studio_media_ai.provider_state()["configured"]["fal_key"]:
        raise HTTPException(422, "Simpan kunci fal di API & Provider.")
    try:
        source = studio_production.asset_path(folder, body.source.model_dump(mode="json"))
        reference = studio_production.asset_path(folder, body.reference.model_dump(mode="json")) if body.reference else None
    except ValueError as exc:
        raise HTTPException(422, str(exc)) from exc
    image_modes = {"restyle", "animate", "motion"}
    videos = {".mp4", ".mov", ".webm", ".mkv"}
    if source.suffix not in (studio_production.IMAGES if body.mode in image_modes else videos):
        raise HTTPException(422, "Format media utama tidak sesuai.")
    allowed = videos if body.mode == "motion" else ASSET_TYPES - videos - set(studio_production.IMAGES)
    if body.mode in {"motion", "lip"} and (not reference or reference.suffix not in allowed):
        raise HTTPException(422, "Tambahkan video referensi atau audio sesuai mode.")
    if any(asset and asset.stat().st_size > 100 * 1024**2 for asset in (source, reference)):
        raise HTTPException(422, "Maksimal 100 MB per input.")
    identifier = uuid4()
    work = folder / "media" / identifier.hex
    cancel = Event()

    def render():
        write_json(work / "status.json", {"state": "running", "stage": "Provider memproses media", "progress": 10})
        try:
            name = studio_media_ai.run_media(work, source, reference, body.mode, body.style, body.prompt, body.duration, cancel=cancel)
            if cancel.is_set():
                raise studio_production.StudioCancelled()
            target = folder / "uploads" / (identifier.hex + Path(name).suffix)
            os.replace(work / name, target)
            result = {"state": "done", "progress": 100, "asset": {"id": str(identifier), "name": body.mode + "-" + name}}
        except studio_production.StudioCancelled:
            for child in work.iterdir():
                if child.name != "status.json":
                    child.unlink(missing_ok=True)
            result = {"state": "cancelled", "stage": "Dibatalkan", "progress": 0}
        except Exception as exc:
            result = {"state": "failed", "progress": 0, "error": str(exc) if isinstance(exc, ValueError)
                      else "Provider gagal memproses media. Periksa kunci, model, saldo, dan format input."}
        write_json(work / "status.json", result)

    def work_and_release():
        try:
            render()
        finally:
            with LOCK:
                MEDIA_ACTIVE.discard(identifier.hex)
                CANCEL_EVENTS.pop(identifier.hex, None)
                FUTURES.pop(identifier.hex, None)

    with LOCK:
        read_json(folder / "draft.json")
        write_json(work / "status.json", {"state": "running", "stage": "Antrean media", "progress": 0})
        MEDIA_ACTIVE.add(identifier.hex)
        CANCEL_EVENTS[identifier.hex] = cancel
        FUTURES[identifier.hex] = MEDIA_WORKERS.submit(work_and_release)
    return {"id": identifier.hex}


@app.post("/api/projects/{project_id}/media/{job_id}/cancel", status_code=202)
def cancel_media(project_id: UUID, job_id: UUID):
    path = project_dir(project_id) / "media" / job_id.hex / "status.json"
    with LOCK:
        read_json(project_dir(project_id) / "draft.json")
        status = read_json(path)
        if status["state"] == "cancelled":
            return status
        if status["state"] != "running":
            raise HTTPException(409, "Pekerjaan sudah selesai.")
        future = FUTURES.get(job_id.hex)
        if future is not None and future.cancel():
            MEDIA_ACTIVE.discard(job_id.hex)
            CANCEL_EVENTS.pop(job_id.hex, None)
            FUTURES.pop(job_id.hex, None)
            cancelled = {"state": "cancelled", "stage": "Dibatalkan", "progress": status.get("progress", 0)}
            write_json(path, cancelled)
            return {"id": job_id.hex, **cancelled}
        event = CANCEL_EVENTS.get(job_id.hex)
        if event is None:
            stale = {**status, "state": "failed", "progress": 0,
                     "error": "Studio sempat berhenti sebelum hasil diterima. Periksa antrean provider."}
            write_json(path, stale)
            raise HTTPException(409, stale["error"])
        write_json(path, {**status, "stage": "Membatalkan…", "cancel_requested": True})
        event.set()
        return {"id": job_id.hex, "state": "running", "stage": "Membatalkan…", "cancel_requested": True}


@app.get("/api/projects/{project_id}/media/{job_id}")
def media_status(project_id: UUID, job_id: UUID):
    path = project_dir(project_id) / "media" / job_id.hex / "status.json"
    with LOCK:
        state = read_json(path)
        if state["state"] == "running" and job_id.hex not in MEDIA_ACTIVE:
            stale = {**state, "state": "failed", "progress": 0,
                     "error": "Studio berhenti sebelum hasil diterima. Periksa antrean provider."}
            write_json(path, stale)
            return stale
    return state


@app.get("/api/projects/{project_id}/media")
def latest_media(project_id: UUID):
    folder = project_dir(project_id)
    latest = max(folder.glob("media/*/status.json"), key=lambda item: item.stat().st_mtime_ns, default=None)
    if latest:
        identifier = UUID(latest.parent.name)
        return {**media_status(project_id, identifier), "id": identifier.hex}
    return None


@app.get("/api/projects/{project_id}")
def get_project(project_id: UUID):
    return read_json(project_dir(project_id) / "draft.json")


@app.delete("/api/projects/{project_id}")
def delete_project(project_id: UUID):
    folder = project_dir(project_id)
    with LOCK:
        read_json(folder / "draft.json")
        if project_id.hex in AUTOMATIC or any(
            (folder / group / job).is_dir()
            for group, jobs in (("jobs", ACTIVE), ("media", MEDIA_ACTIVE))
            for job in jobs
        ):
            raise HTTPException(409, "Tunggu pekerjaan proyek selesai sebelum menghapus.")
        trash = STORAGE / ".trash"
        trash.mkdir(exist_ok=True)
        try:
            folder.rename(trash / project_id.hex)
        except OSError as exc:
            raise HTTPException(409, "Berkas proyek sedang dipakai. Coba lagi setelah aktivitas selesai.") from exc
    return {"deleted": True}


@app.put("/api/projects/{project_id}")
def save_project(project_id: UUID, project: Project):
    with LOCK:
        if (STORAGE / ".trash" / project_id.hex).exists():
            raise HTTPException(404, "Proyek sudah dihapus.")
        if project_id.hex in AUTOMATIC:
            raise HTTPException(409, "Tunggu produksi satu prompt selesai sebelum mengedit proyek ini.")
        write_json(project_dir(project_id) / "draft.json", project.model_dump(mode="json"))
    return {"saved": True}


@app.put("/api/projects/{project_id}/assets/{asset_id}")
async def upload(project_id: UUID, asset_id: UUID, request: Request, name: str):
    suffix = Path(name).suffix.lower()
    if suffix not in ASSET_TYPES or len(name) > 255:
        raise HTTPException(400, "Format atau nama file tidak didukung.")
    target = project_dir(project_id) / "uploads" / f"{asset_id.hex}{suffix}"
    temporary = target.with_name(f".{uuid4().hex}.upload")
    size = 0
    with LOCK:
        read_json(project_dir(project_id) / "draft.json")
        target.parent.mkdir(parents=True, exist_ok=True)
        handle = temporary.open("xb")
    try:
        with handle:
            async for chunk in request.stream():
                size += len(chunk)
                if size > 1024 * 1024 * 1024:
                    raise HTTPException(413, "Batas unggahan 1 GB per file.")
                handle.write(chunk)
        if not size:
            raise HTTPException(400, "File kosong.")
        with LOCK:
            read_json(project_dir(project_id) / "draft.json")
            os.replace(temporary, target)
    finally:
        temporary.unlink(missing_ok=True)
    return {"id": asset_id, "name": name}


@app.get("/api/projects/{project_id}/assets/{asset_id}")
def asset_preview(project_id: UUID, asset_id: UUID, name: str):
    suffix = Path(name).suffix.lower()
    if suffix not in ASSET_TYPES:
        raise HTTPException(404)
    path = project_dir(project_id) / "uploads" / f"{asset_id.hex}{suffix}"
    if not path.is_file():
        raise HTTPException(404)
    return FileResponse(path, headers={"X-Content-Type-Options": "nosniff"})


@app.get("/api/projects/{project_id}/assets/{asset_id}/poster")
def asset_poster(project_id: UUID, asset_id: UUID, name: str):
    suffix = Path(name).suffix.lower()
    folder = project_dir(project_id)
    source = folder / "uploads" / f"{asset_id.hex}{suffix}"
    if suffix not in {".mp4", ".mov", ".mkv", ".webm"} or not source.is_file():
        raise HTTPException(404)
    poster = folder / "posters" / f"{asset_id.hex}.jpg"
    if not poster.is_file():
        poster.parent.mkdir(parents=True, exist_ok=True)
        temporary = poster.with_name(f"{uuid4().hex}.jpg")
        try:
            studio_production.ffmpeg(
                "-format_whitelist", studio_production.PREPARED_FORMATS, "-i", source, "-an",
                "-vf", "scale=160:90:force_original_aspect_ratio=increase,crop=160:90",
                "-frames:v", 1, temporary, timeout=15,
            )
            os.replace(temporary, poster)
        except Exception as exc:
            raise HTTPException(422, "Pratinjau klip belum tersedia.") from exc
        finally:
            temporary.unlink(missing_ok=True)
    return FileResponse(poster, headers={"Cache-Control": "private, max-age=86400"})


@app.post("/api/projects/{project_id}/edit-plan")
def edit_plan(project_id: UUID, body: studio_edit_agent.EditRequest):
    folder = project_dir(project_id)
    draft = read_json(folder / "draft.json")
    try:
        planned = studio_edit_agent.suggest(folder, draft, body)
        updated = Project.model_validate({**draft, "chapters": planned["chapters"]})
        planned["chapters"] = updated.model_dump(mode="json")["chapters"]
        return planned
    except (ValueError, RuntimeError, OSError) as exc:
        raise HTTPException(422, str(exc)) from exc


@app.post("/api/projects/{project_id}/edit-plan/apply")
def apply_edit_plan(project_id: UUID, body: EditApply):
    folder = project_dir(project_id)
    with LOCK:
        draft = read_json(folder / "draft.json")
        if project_id.hex in AUTOMATIC or body.revision != studio_edit_agent.revision(draft):
            raise HTTPException(409, "Proyek berubah. Buat draf edit baru dari versi terbaru.")
        library = studio_edit_agent.project_media(draft)
        for chapter in body.chapters:
            for asset in (chapter.footage, chapter.audio, chapter.overlay):
                if asset and library.get(str(asset.id), {}).get("name") != asset.name:
                    raise HTTPException(422, "Draf merujuk media yang sudah tidak tersedia.")
        try:
            data = Project.model_validate({**draft, "chapters": body.chapters}).model_dump(mode="json")
        except ValueError as exc:
            raise HTTPException(422, "Durasi atau urutan bab dalam draf tidak valid.") from exc
        write_json(folder / "draft.json", data)
    return data


@app.post("/api/projects/{project_id}/jobs", status_code=202)
def start_job(project_id: UUID, job: Job):
    folder = project_dir(project_id)
    project = read_json(folder / "draft.json")
    data = job.model_dump(mode="json")
    if job.action == "export" and not job.outputs:
        raise HTTPException(400, "Pilih minimal satu hasil ekspor.")
    if data["chapter"] and not any(row["id"] == data["chapter"] for row in project["chapters"]):
        raise HTTPException(400, "Bab sudah tidak tersedia.")
    return enqueue(folder, project, data)


def enqueue(folder, project, job):
    job_id = uuid4().hex
    cancel = Event()
    with LOCK:
        if (STORAGE / ".trash" / folder.name).exists():
            raise HTTPException(404, "Proyek sudah dihapus.")
        if len(ACTIVE) >= 8:
            raise HTTPException(429, "Antrean penuh. Tunggu salah satu pekerjaan selesai.")
        if folder.name in AUTOMATIC:
            raise HTTPException(409, "Produksi otomatis untuk proyek ini masih berlangsung.")
        write_json(folder / "jobs" / job_id / "request.json", {"job": job, "project": project})
        write_json(folder / "jobs" / job_id / "status.json", {
            "id": job_id, "state": "running", "stage": "Menunggu giliran", "progress": 0, "action": job["action"],
        })
        ACTIVE.add(job_id)
        CANCEL_EVENTS[job_id] = cancel
        if job["action"] == "produce":
            AUTOMATIC.add(folder.name)
        FUTURES[job_id] = WORKERS.submit(save_result, folder, job_id, project, job, cancel)
    return {"id": job_id}


def recover_jobs():
    for status_path in sorted(STORAGE.glob("*/jobs/*/status.json"), key=lambda path: path.stat().st_mtime_ns):
        with LOCK:
            try:
                status = read_json(status_path)
            except (HTTPException, ValueError, OSError):
                continue
            if status.get("state") != "running":
                continue
            job_id = status_path.parent.name
            folder = status_path.parents[2]
            if job_id in ACTIVE or (STORAGE / ".trash" / folder.name).exists():
                continue
            if status.get("cancel_requested"):
                for child in status_path.parent.iterdir():
                    if child.name == "status.json":
                        continue
                    if child.is_dir():
                        shutil.rmtree(child, ignore_errors=True)
                    else:
                        child.unlink(missing_ok=True)
                write_json(status_path, {
                    "id": job_id, "state": "cancelled", "stage": "Dibatalkan",
                    "progress": status.get("progress", 0), "action": status.get("action"), "files": [],
                })
                continue
            request = None
            try:
                request = read_json(status_path.parent / "request.json")
            except (HTTPException, ValueError, OSError):
                pass
            error = None
            if not isinstance(request, dict) or not isinstance(request.get("job"), dict):
                error = "Studio sempat berhenti dan data pekerjaan tidak lengkap. Jalankan ulang pekerjaan."
            elif request["job"].get("action") == "produce" and folder.name in AUTOMATIC:
                error = "Produksi lain untuk proyek ini sudah berjalan."
            if error:
                write_json(status_path, {**status, "state": "failed", "stage": "Terhenti", "error": error})
                continue
            job = request["job"]
            cancel = Event()
            write_json(status_path, {
                "id": job_id, "state": "running", "stage": "Menunggu giliran", "progress": 0,
                "action": job["action"],
            })
            ACTIVE.add(job_id)
            CANCEL_EVENTS[job_id] = cancel
            if job["action"] == "produce":
                AUTOMATIC.add(folder.name)
            FUTURES[job_id] = WORKERS.submit(save_result, folder, job_id, request.get("project"), job, cancel)


@app.post("/api/produce", status_code=202)
def start_production(body: PromptRequest):
    prompt = body.prompt if body.mode == "script" else body.prompt.strip()
    if not prompt.strip() or (body.mode == "idea" and not 8 <= len(prompt) <= 5000):
        raise HTTPException(400, "Tulis topik dan arahan video terlebih dahulu.")
    try:
        if body.mode == "idea" and body.seconds is None:
            studio_auto.target_seconds(prompt)
    except ValueError as exc:
        raise HTTPException(400, str(exc)) from exc
    if body.mode == "idea" and not studio_production.llm_settings():
        raise HTTPException(503, "Model naskah belum tersedia. Lihat pengaturan model di panduan Studio.")
    if body.output == "video" and (not shutil.which("ffmpeg") or not shutil.which("ffprobe")):
        raise HTTPException(503, "FFmpeg dan FFprobe diperlukan untuk membuat video.")
    if body.output == "video" and body.footage == "uploads" and not any(
        Path(asset.name).suffix.lower() in studio_production.IMAGES or
        Path(asset.name).suffix.lower() in {".mp4", ".mov", ".mkv", ".webm"}
        for asset in body.assets
    ):
        raise HTTPException(422, "Lampirkan minimal satu gambar atau video untuk mode Unggahan saja.")
    project_id = uuid4()
    folder = project_dir(project_id)
    options = body.model_dump(mode="json", exclude={"prompt", "assets", "source_project"}, exclude_none=True)
    if body.assets:
        if body.source_project is None:
            raise HTTPException(400, "Sumber aset tidak tersedia.")
        visuals, music = [], None
        sources = []
        for asset in body.assets:
            data = asset.model_dump(mode="json")
            suffix = Path(asset.name).suffix.lower()
            if suffix not in ASSET_TYPES:
                raise HTTPException(400, "Format elemen tidak didukung.")
            try:
                source = studio_production.asset_path(project_dir(body.source_project), data)
            except ValueError as exc:
                raise HTTPException(400, str(exc)) from exc
            if suffix in studio_production.IMAGES or suffix in {".mp4", ".mov", ".mkv", ".webm"}:
                visuals.append(data)
            elif music:
                raise HTTPException(400, "Tambahkan hanya satu file musik.")
            else:
                music = data
            sources.append(source)
        (folder / "uploads").mkdir(parents=True, exist_ok=True)
        for source in sources:
            target = folder / "uploads" / source.name
            if not target.exists():
                try:
                    os.link(source, target)
                except OSError:
                    shutil.copyfile(source, target)
        options.update(visuals=visuals, music=music)
    payload = {"prompt": prompt, "options": options}
    write_json(folder / "prompt.json", payload)
    return {"project_id": project_id.hex, **enqueue(folder, None, {"action": "produce", **payload})}


@app.post("/api/projects/{project_id}/produce", status_code=202)
def retry_production(project_id: UUID):
    folder = project_dir(project_id)
    payload = read_json(folder / "prompt.json")
    return enqueue(folder, None, {"action": "produce", **payload})


@app.get("/api/projects/{project_id}/jobs/latest")
def latest_job(project_id: UUID):
    histories = list((project_dir(project_id) / "jobs").glob("*/status.json"))
    if not histories:
        return None
    latest = max(histories, key=lambda path: path.parent.stat().st_mtime_ns)
    return job_status(project_id, UUID(latest.parent.name))


@app.post("/api/projects/{project_id}/jobs/{job_id}/cancel", status_code=202)
def cancel_job(project_id: UUID, job_id: UUID):
    folder = project_dir(project_id) / "jobs" / job_id.hex
    with LOCK:
        status = read_json(folder / "status.json")
        if status["state"] == "cancelled":
            return status
        if status["state"] != "running":
            raise HTTPException(409, "Pekerjaan sudah selesai.")
        future = FUTURES.get(job_id.hex)
        if future is not None and future.cancel():
            ACTIVE.discard(job_id.hex)
            CANCEL_EVENTS.pop(job_id.hex, None)
            FUTURES.pop(job_id.hex, None)
            if status.get("action") == "produce":
                AUTOMATIC.discard(project_id.hex)
            cancelled = {
                "id": job_id.hex, "state": "cancelled", "stage": "Dibatalkan",
                "progress": status.get("progress", 0), "action": status.get("action"), "files": [],
            }
            write_json(folder / "status.json", cancelled)
            return cancelled
        event = CANCEL_EVENTS.get(job_id.hex)
        if event is None:
            stale = {
                **status, "state": "failed", "stage": "Terhenti",
                "error": "Studio sempat berhenti. Jalankan ulang pekerjaan.",
            }
            write_json(folder / "status.json", stale)
            raise HTTPException(409, stale["error"])
        event.set()
        write_json(folder / "status.json", {**status, "stage": "Membatalkan…", "cancel_requested": True})
        return {"id": job_id.hex, "state": "running", "stage": "Membatalkan…", "cancel_requested": True}


@app.get("/api/projects/{project_id}/jobs/{job_id}")
def job_status(project_id: UUID, job_id: UUID):
    path = project_dir(project_id) / "jobs" / job_id.hex / "status.json"
    with LOCK:
        status = read_json(path)
        if status["state"] == "running" and job_id.hex not in ACTIVE:
            stale = {
                **status, "state": "failed", "stage": "Terhenti",
                "error": "Studio sempat berhenti. Jalankan ulang pekerjaan.",
            }
            write_json(path, stale)
            return stale
    return status


@app.get("/api/projects/{project_id}/jobs/{job_id}/files/{name}")
def result_file(project_id: UUID, job_id: UUID, name: str, download: bool = False):
    status = job_status(project_id, job_id)
    if not any(item["name"] == name for item in status.get("files", [])):
        raise HTTPException(404, "Hasil ekspor belum tersedia.")
    path = project_dir(project_id) / "jobs" / job_id.hex / name
    return FileResponse(path, filename=name if download else None,
                        headers={"X-Content-Type-Options": "nosniff"})


app.include_router(studio_documents.router)
app.include_router(studio_avatars.router)
app.include_router(root_api_router)
app.mount("/tasks", StaticFiles(directory=utils.task_dir(), html=True), name="task-files")
app.mount("/production", production, name="production")
for craft in ("filmcraft", "effectcraft"):
    craft_root = studio_craft.web_root(craft)
    if craft_root:
        app.mount("/craft/" + craft, StaticFiles(directory=craft_root, html=True), name=craft)
wasm = Path(__file__).resolve().parent / "studio_client" / "node_modules" / "@mediapipe" / "tasks-vision" / "wasm"
if wasm.is_dir():
    app.mount("/character-wasm", StaticFiles(directory=wasm), name="character-wasm")
app.mount("/", StaticFiles(directory=Path(__file__).resolve().parent / "studio_ui", html=True), name="studio")


if __name__ == "__main__":
    import uvicorn

    uvicorn.run(app, host="127.0.0.1", port=18765)
