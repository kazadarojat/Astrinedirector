"""Periksa kesiapan komponen Astrine Studio tanpa menyalakan server."""

from __future__ import annotations

import argparse
import importlib.util
import json
import os
import platform
import shutil
import sys
import tomllib
from pathlib import Path

from app import __version__, paths

CORE_PACKAGES = (
    ("fastapi", "fastapi"),
    ("uvicorn", "uvicorn"),
    ("starlette", "starlette"),
    ("pydantic", "pydantic"),
    ("dotenv", "python-dotenv"),
    ("loguru", "loguru"),
    ("toml", "toml"),
    ("requests", "requests"),
    ("edge_tts", "edge-tts"),
    ("multipart", "python-multipart"),
    ("openai", "openai"),
    ("moviepy", "moviepy"),
)
OPTIONAL_PACKAGES = (
    ("pypdf", "pypdf"),
    ("fal_client", "fal-client"),
    ("streamlit", "streamlit"),
    ("faster_whisper", "faster-whisper"),
)
LOCAL_MODELS = (
    "Qwen3-4B-Instruct-2507-Q4_K_M.gguf",
    "Qwen2.5-1.5B-Instruct-Q4_K_M.gguf",
    "Qwen2.5-0.5B-Instruct-Q4_K_M.gguf",
)


def executable(name: str) -> str | None:
    found = shutil.which(name)
    if found:
        return found
    suffix = ".exe" if os.name == "nt" else ""
    tools = paths.runtime_root() / ".studio-tools" / "bin"
    for candidate in (tools / (name + suffix), tools / name):
        if candidate.is_file():
            return str(candidate)
    return None


def local_model_install() -> tuple[Path, Path] | None:
    tools = paths.runtime_root() / ".studio-tools"
    try:
        from app.services.studio_local_model import MODELS, complete
    except Exception:
        MODELS = LOCAL_MODELS

        def complete(path: Path) -> bool:
            return path.is_file()

    name = "llama-server.exe" if os.name == "nt" else "llama-server"
    server = next((tools / "llama").rglob(name), None)
    model = next((tools / "models" / item for item in MODELS
                  if (tools / "models" / item).is_file() and complete(tools / "models" / item)), None)
    return (server, model) if server and model else None


def partial_model_state() -> dict | None:
    try:
        from app.services import studio_local_model

        path = studio_local_model.incomplete_model()
        if not path:
            return None
        return {
            "partial": path.name,
            "partial_bytes": path.stat().st_size,
            "expected_bytes": int(studio_local_model.EXPECTED_SIZES.get(path.name, 0)),
        }
    except Exception:
        return None


def config_values(root: Path) -> dict:
    try:
        with (root / "config.toml").open("rb") as handle:
            return tomllib.load(handle)
    except (OSError, ValueError, tomllib.TOMLDecodeError):
        return {}


def env_values(root: Path) -> dict:
    values = dict(os.environ)
    try:
        lines = (root / ".env").read_text(encoding="utf-8").splitlines()
    except OSError:
        lines = []
    for line in lines:
        line = line.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        key, value = line.split("=", 1)
        values.setdefault(key.strip(), value.strip().strip('"').strip("'"))
    return values


def stock_state() -> dict:
    root = paths.runtime_root()
    env = env_values(root)
    keys = config_values(root).get("pexels_api_keys", [])
    stored = keys if isinstance(keys, str) else next(iter(keys or []), "")
    return {"ok": bool(env.get("PEXELS_API_KEY", "").strip() or stored)}


def _installed_state(installation: tuple[Path, Path]) -> dict:
    _, model = installation
    return {
        "ok": True,
        "local": True,
        "model": model.name,
        "size_bytes": model.stat().st_size if model.is_file() else 0,
    }


def script_model_state() -> dict:
    root = paths.runtime_root()
    config = config_values(root)
    selected = config.get("astrine_llm")
    if selected == "shared" and config.get("llm_provider"):
        return {"ok": True, "local": False, "provider": str(config.get("llm_provider"))}
    if selected in {"openai", "ollama"}:
        return {"ok": True, "local": False, "provider": selected}
    installation = local_model_install()
    if selected == "local":
        if installation:
            return _installed_state(installation)
    else:
        env = env_values(root)
        provider = env.get("STUDIO_LLM_PROVIDER", "openai").strip().lower()
        model = env.get("STUDIO_LLM_MODEL", "").strip()
        key = env.get("STUDIO_LLM_API_KEY", "") or env.get("OPENAI_API_KEY", "")
        if provider in {"openai", "ollama"} and model and (key or provider == "ollama"):
            return {"ok": True, "local": False, "provider": provider}
        if (provider == "local" or not env.get("STUDIO_LLM_PROVIDER")) and installation:
            return _installed_state(installation)
    partial = partial_model_state()
    return {"ok": False, "local": bool(partial), **(partial or {})}


def craft_state(root: Path) -> dict:
    try:
        from app.services import studio_craft

        installed = {name: bool(studio_craft.web_root(name)) for name in ("filmcraft", "effectcraft")}
        installed["anicraft"] = bool(studio_craft.ani_executable())
    except Exception:
        library = root / ".studio-tools" / "craft"
        installed = {}
        for name in ("filmcraft", "effectcraft"):
            folder = library / name
            installed[name] = bool(next(folder.glob("index.html"), None) or next(folder.glob("*/index.html"), None))
        if os.name == "nt":
            folder = library / "anicraft"
            installed["anicraft"] = bool(
                next(folder.glob("anicraft.exe"), None)
                or next(folder.glob("*/anicraft.exe"), None)
                or next(folder.glob("*/*/anicraft.exe"), None)
            )
        else:
            installed["anicraft"] = False
    return {"ok": any(installed.values()), **installed}


def collect() -> dict:
    root = paths.runtime_root()
    python_ok = sys.version_info >= (3, 11)
    missing_core = [label for module, label in CORE_PACKAGES if importlib.util.find_spec(module) is None]
    missing_optional = [label for module, label in OPTIONAL_PACKAGES if importlib.util.find_spec(module) is None]
    ffmpeg = executable("ffmpeg")
    ffprobe = executable("ffprobe")
    render = {"ok": bool(ffmpeg and ffprobe), "ffmpeg": ffmpeg, "ffprobe": ffprobe}
    script_model = script_model_state()
    stock = stock_state()
    face = root / ".studio-tools" / "face" / "face_landmarker.task"
    live2d = root / ".studio-tools" / "live2d" / "live2dcubismcore.min.js"
    wasm = Path(__file__).resolve().parent / "studio_client" / "node_modules" / "@mediapipe" / "tasks-vision" / "wasm"
    characters = {
        "ok": face.is_file() and wasm.is_dir(),
        "face_landmarker": face.is_file(),
        "live2d": live2d.is_file(),
        "wasm": wasm.is_dir(),
    }
    storage = root / "storage" / "studio"
    try:
        storage.mkdir(parents=True, exist_ok=True)
        free_bytes = shutil.disk_usage(storage).free
    except OSError:
        free_bytes = 0
    blocking = []
    if not python_ok:
        blocking.append("Python " + platform.python_version() + " (butuh 3.11 atau 3.12)")
    if missing_core:
        blocking.append("paket inti belum terpasang: " + ", ".join(missing_core))
    packages = {
        "ok": not missing_core,
        "missing": missing_core,
        "optional_missing": missing_optional,
    }
    status = "ok" if python_ok and packages["ok"] and render["ok"] and script_model["ok"] else "degraded"
    return {
        "version": __version__,
        "status": status,
        "blocking": blocking,
        "python": {"ok": python_ok, "version": platform.python_version()},
        "packages": packages,
        "render": render,
        "script_model": script_model,
        "stock": stock,
        "streamlit": {"ok": importlib.util.find_spec("streamlit") is not None},
        "characters": characters,
        "craft": craft_state(root),
        "storage": {"free_bytes": free_bytes, "projects": len(list(storage.glob("*/draft.json")))},
    }


def _format_size(size: int) -> str:
    if not size:
        return "ukuran tidak diketahui"
    value = size / 1024 ** 3
    return f"{value:.1f} GB" if value >= 1 else f"{size / 1024 ** 2:.0f} MB"


def format_report(data: dict) -> str:
    lines = [f"Astrine Studio doctor {data['version']}"]
    python = data["python"]
    lines.append(("[OK] " if python["ok"] else "[BELUM] ") + "Python " + python["version"])
    packages = data["packages"]
    if packages["ok"]:
        lines.append("[OK] Paket inti lengkap" + (
            " · opsional belum terpasang: " + ", ".join(packages["optional_missing"])
            if packages["optional_missing"] else ""))
    else:
        lines.append("[BELUM] Paket inti kurang: " + ", ".join(packages["missing"]))
    render = data["render"]
    lines.append("[OK] Render: FFmpeg dan FFprobe ditemukan" if render["ok"] else
                 "[BELUM] Render: FFmpeg/FFprobe belum ditemukan di PATH atau .studio-tools/bin")
    script = data["script_model"]
    if script["ok"] and script.get("local"):
        lines.append("[OK] Model naskah: " + str(script.get("model")) + " (" + _format_size(script.get("size_bytes", 0)) + ")")
    elif script["ok"]:
        lines.append("[OK] Model naskah: provider " + str(script.get("provider") or "terkonfigurasi"))
    elif script.get("partial"):
        expected = script.get("expected_bytes", 0)
        detail = _format_size(script.get("partial_bytes", 0)) + (" dari " + _format_size(expected) if expected else "")
        lines.append("[BELUM] Model naskah: unduhan " + str(script["partial"]) + " belum selesai (" + detail + ").")
    else:
        lines.append("[BELUM] Model naskah belum siap; pasang model GGUF lokal atau atur provider.")
    lines.append("[OK] Pexels siap untuk footage stok." if data["stock"]["ok"] else
                 "[opsional] Pexels belum dikonfigurasi; Openverse/Wikimedia dan motion graphics tetap tersedia.")
    lines.append("[OK] Produksi lanjutan (Streamlit) tersedia." if data["streamlit"]["ok"] else
                 "[opsional] Streamlit belum terpasang; halaman Produksi lanjutan belum tersedia.")
    characters = data["characters"]
    if characters["ok"]:
        devices = "Animasi 3D, Talking head AI" + (", dan Live2D" if characters["live2d"] else "")
        suffix = "" if characters["live2d"] else " (Live2D opsional belum terpasang)"
        lines.append("[OK] Karakter: " + devices + " siap" + suffix + ".")
    elif characters["live2d"]:
        lines.append("[opsional] Karakter: Live2D siap, tetapi MediaPipe untuk Animasi 3D/Talking head belum lengkap.")
    else:
        lines.append("[opsional] Karakter: renderer belum lengkap; lihat langkah pemasangan di STUDIO.md.")
    craft = data["craft"]
    craft_names = [label for key, label in (("filmcraft", "FilmCraft"), ("effectcraft", "EffectCraft"), ("anicraft", "AniCraft")) if craft.get(key)]
    lines.append("[OK] Craft: " + ", ".join(craft_names) if craft_names else
                 "[opsional] Craft: paket belum terpasang; lihat bagian Craft di STUDIO.md.")
    storage = data["storage"]
    free = storage["free_bytes"] / 1024 ** 3 if storage["free_bytes"] else 0
    lines.append(f"Penyimpanan: {free:.1f} GB bebas | {storage['projects']} proyek")
    if data["blocking"]:
        lines.append("Ringkasan: Studio belum bisa dijalankan. " + "; ".join(data["blocking"]) + ".")
    elif data["status"] == "ok":
        lines.append("Ringkasan: siap dipakai untuk naskah dan render.")
    else:
        missing = []
        if not render["ok"]:
            missing.append("FFmpeg/FFprobe")
        if not script["ok"]:
            missing.append("model naskah")
        lines.append("Ringkasan: server dapat dijalankan, tetapi " + " dan ".join(missing) + " belum siap.")
    return "\n".join(lines)


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(
        prog="python -m app.studio_doctor",
        description="Periksa kesiapan komponen Astrine Studio.",
    )
    parser.add_argument("--json", action="store_true", help="Cetak hasil sebagai JSON.")
    parser.add_argument("--quiet", action="store_true", help="Hanya cetak kesalahan yang menghalangi server.")
    args = parser.parse_args(argv)
    data = collect()
    if args.json:
        print(json.dumps(data, ensure_ascii=False, indent=2))
    elif args.quiet:
        if data["blocking"]:
            print("Astrine Studio belum siap: " + "; ".join(data["blocking"]), file=sys.stderr)
    else:
        print(format_report(data))
    return 1 if data["blocking"] else 0


if __name__ == "__main__":
    raise SystemExit(main())
