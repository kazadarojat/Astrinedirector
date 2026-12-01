"""Shared provider configuration and media generation."""

import os
from typing import Literal
from urllib.parse import urlsplit

import requests
from pydantic import BaseModel, Field, HttpUrl

from app.services import studio_production

MODELS = {
    "restyle": "fal-ai/flux-pro/kontext",
    "video-restyle": "kling/v4/video-to-video/edit",
    "animate": "fal-ai/kling-video/v2.6/pro/image-to-video",
    "motion": "fal-ai/kling-video/v3/standard/motion-control",
    "lip": "fal-ai/kling-video/lipsync/audio-to-video",
}


class Providers(BaseModel):
    provider: Literal["local", "shared", "openai", "ollama"] = "local"
    model: str = Field(default="", max_length=180)
    endpoint: HttpUrl | Literal[""] = ""
    key: str = Field(default="", max_length=1000)
    fal_key: str = Field(default="", max_length=1000)
    pexels: str = Field(default="", max_length=1000)
    wavespeed: str = Field(default="", max_length=1000)
    models: dict[str, str] = Field(default_factory=dict)


def settings():
    from app.config import config
    return config.snapshot_config_with_pending(config.app)


def provider_state():
    data = settings()
    provider = data.get("astrine_llm", "local")
    return {
        "provider": provider, "model": data.get(f"{provider}_model_name", ""),
        "endpoint": data.get(f"{provider}_base_url", ""),
        "configured": {
            "key": bool(data.get(f"{provider}_api_key")),
            "fal_key": bool(data.get("astrine_fal_key") or os.getenv("FAL_KEY")),
            "pexels": bool(data.get("pexels_api_keys")),
            "wavespeed": bool(data.get("wavespeed_api_keys")),
        },
        "models": {**MODELS, **data.get("astrine_media_models", {})},
    }


def save_providers(body):
    import re
    from app.config import config

    if body.provider in {"openai", "ollama"} and not body.model.strip():
        raise ValueError("Masukkan ID model untuk provider naskah.")
    if body.endpoint:
        parsed = urlsplit(str(body.endpoint))
        if parsed.username or parsed.password or parsed.query or parsed.fragment:
            raise ValueError("URL dasar hanya boleh berisi alamat dan jalur API.")
    if any(key not in MODELS or not re.fullmatch(r"[A-Za-z0-9._-]+(?:/[A-Za-z0-9._-]+){1,5}", value)
           or any(part in {".", ".."} for part in value.split("/")) for key, value in body.models.items()):
        raise ValueError("ID model fal tidak valid.")
    updates = {"astrine_llm": body.provider, "astrine_media_models": body.models}
    if body.provider in {"openai", "ollama"}:
        updates.update({"llm_provider": body.provider, f"{body.provider}_model_name": body.model.strip(),
                        f"{body.provider}_base_url": str(body.endpoint).rstrip("/")})
        if body.key.strip():
            updates[f"{body.provider}_api_key"] = body.key.strip()
    for field, key in (("fal_key", "astrine_fal_key"), ("pexels", "pexels_api_keys"), ("wavespeed", "wavespeed_api_keys")):
        value = getattr(body, field).strip()
        if value:
            updates[key] = value if field == "fal_key" else [value]
    config.update_config_values_nonblocking(config.app, updates)
    config.try_save_config()


def run_media(folder, source, reference, mode, style, prompt, duration):
    from fal_client import SyncClient

    data = settings()
    key = data.get("astrine_fal_key") or os.getenv("FAL_KEY")
    if not key:
        raise ValueError("Simpan kunci fal di API & Provider.")
    client = SyncClient(key=key)
    primary = client.upload_file(source)
    if mode == "restyle":
        args = {"image_url": primary, "prompt": f"Restyle this image as {style}. Preserve subject and composition. {prompt}"}
    elif mode == "video-restyle":
        args = {"video_url": primary, "prompt": f"Restyle @Video1 as {style}. Preserve action and timing. {prompt}"}
    elif mode == "animate":
        args = {"start_image_url": primary, "prompt": prompt or "Animate the scene naturally with subtle movement.",
                "duration": str(duration), "generate_audio": False}
    elif mode == "motion":
        args = {"image_url": primary, "video_url": client.upload_file(reference),
                "character_orientation": "video", "keep_original_sound": False, "prompt": prompt}
    else:
        args = {"video_url": primary, "audio_url": client.upload_file(reference)}
    result = client.subscribe(data.get("astrine_media_models", {}).get(mode, MODELS[mode]), arguments=args,
                              interval=2, client_timeout=1800)
    url = (result["images"][0] if mode == "restyle" else result["video"])["url"]
    parsed = urlsplit(url)
    if parsed.scheme != "https" or not parsed.hostname or not (
        parsed.hostname.endswith(".fal.media") or parsed.hostname == "fal.media"
        or (parsed.hostname == "storage.googleapis.com" and parsed.path.startswith("/falserverless/"))
    ):
        raise ValueError("Provider tidak mengembalikan alamat hasil media yang didukung.")
    name = "hasil.jpg" if mode == "restyle" else "hasil.mp4"
    target = folder / name
    try:
        with requests.get(url, stream=True, timeout=(10, 60), allow_redirects=False) as response:
            response.raise_for_status()
            if response.status_code != 200:
                raise ValueError("Unduhan hasil provider gagal.")
            with target.open("wb") as output:
                size = 0
                for chunk in response.iter_content(1024 * 128):
                    size += len(chunk)
                    if size > 300 * 1024 * 1024:
                        raise ValueError("Hasil melebihi 300 MB.")
                    output.write(chunk)
        if mode == "restyle":
            from PIL import Image
            with Image.open(target) as image:
                image.verify()
            with Image.open(target) as image:
                image.convert("RGB").save(target, "JPEG", quality=94)
        elif not any(stream["codec_type"] == "video" for stream in studio_production.probe(target)[1]):
            raise ValueError("Hasil tidak berisi video.")
    except Exception:
        target.unlink(missing_ok=True)
        raise
    return name
