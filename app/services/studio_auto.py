"""Turn one brief into a renderable project and a local upload package."""

import json
import math
import re
import subprocess
from typing import Literal
from uuid import uuid4
from zipfile import ZIP_DEFLATED, ZIP_STORED, ZipFile

from pydantic import BaseModel, Field

from app.services import studio_graphics, studio_local_model, studio_production

ContentFormat = Literal["documentary", "talking", "review", "explainer", "fyi", "podcast", "storytelling"]


class Beat(BaseModel):
    title: str = Field(min_length=2, max_length=72)
    detail: str = Field(min_length=4, max_length=120)
    search: str = Field(min_length=2, max_length=100)
    motif: Literal["nature", "city", "technology", "product", "people", "abstract"]


class Treatment(BaseModel):
    title: str = Field(min_length=3, max_length=95)
    description: str = Field(min_length=10, max_length=1800)
    format: ContentFormat
    language: Literal["id", "en"]
    aspect: Literal["landscape", "portrait", "square"]
    voice: Literal["female", "male"]
    mood: Literal["ambient", "cinematic", "bright", "none"]
    beats: list[Beat] = Field(min_length=2, max_length=14)


def target_seconds(prompt):
    durations = list(re.finditer(r"\b(\d+(?:[.,]\d+)?)\s*[- ]?\s*(hours?|jam|minutes?|mins?|menit|seconds?|secs?|detik)\b", prompt, re.I))
    if not durations:
        return 45 if re.search(r"\b(shorts|reels|tiktok)\b", prompt, re.I) else 60

    def measure(match):
        number, unit = match.groups()
        unit = unit.lower()
        scale = 3600 if unit.startswith(("jam", "hour")) else 60 if unit.startswith(("min", "menit")) else 1
        return float(number.replace(",", ".")), scale

    amount, scale = measure(durations[0])
    seconds = amount * scale
    for previous, current in zip(durations, durations[1:]):
        amount, next_scale = measure(current)
        if next_scale >= scale or prompt[previous.end():current.start()].strip().lower() not in {"", "dan", "and"}:
            break
        seconds += amount * next_scale
        scale = next_scale
    if not math.isfinite(seconds) or not 10 <= round(seconds) <= 3600:
        raise ValueError("Durasi video satu prompt harus antara 10 detik dan 60 menit.")
    return round(seconds)


def inference(prompt, settings, *, schema=None, max_tokens=1600):
    from app.services import llm

    if settings.get("openai_model_name") == studio_local_model.ALIAS:
        from openai import OpenAI
        import httpx

        options = {"response_format": {"type": "json_schema", "json_schema": {
            "name": "treatment", "schema": schema}}} if schema else {}
        with OpenAI(api_key=settings["openai_api_key"], base_url=settings["openai_base_url"],
                    http_client=httpx.Client(trust_env=False), timeout=240, max_retries=0) as client:
            result = client.chat.completions.create(
                model=studio_local_model.ALIAS, messages=[{"role": "user", "content": prompt}],
                temperature=.45, max_tokens=max_tokens, **options,
            )
            if result.choices and result.choices[0].finish_reason == "length":
                raise ValueError("Keluaran model terpotong sebelum selesai. Ringkas brief atau gunakan model lain.")
            return llm._extract_chat_completion_text(result, "Studio lokal")
    result = llm._generate_response(prompt, app_config=settings, request_timeout=240, max_retries=1)
    if not result or result.startswith("Error: "):
        raise ValueError("Model naskah gagal menjawab. Periksa sambungan provider dan coba lagi.")
    return llm._strip_code_fence(result).strip()


def plan(prompt, update, options=None):
    from app.services import llm

    options = options or {}
    seconds = options.get("seconds") or target_seconds(prompt)
    count = min(14, max(2, math.ceil(seconds / (10 if seconds <= 30 else 23 if seconds <= 120 else 48))))
    count = max(count, len(options.get("visuals", [])))
    update("Menyiapkan model naskah", 0, count + 2)
    settings = studio_production.llm_settings(start=True)
    if not settings:
        raise ValueError("Model naskah belum tersedia. Pasang model lokal atau atur provider di .env.")
    schema = Treatment.model_json_schema()
    schema["properties"]["beats"].update(minItems=count, maxItems=count)
    brief = prompt
    if options.get("format"):
        brief += "\nRequired content format: " + studio_production.FORMATS[options["format"]]
    if options.get("language"):
        brief += "\nRequired output language: " + ("Indonesian" if options["language"] == "id" else "English")
    delineation = json.dumps(brief, ensure_ascii=False)
    treatment_prompt = (
        f"Plan a video of about {seconds} seconds. Produce exactly {count} distinct beats in story order. "
        "Return only valid JSON that matches this schema. Follow the language in the brief (default Indonesian). "
        "Use landscape by default, portrait for Shorts, Reels or TikTok, or the explicit orientation. "
        "Write a publishable concise title and description in the video's language. Each beat must have a "
        "different, short title and a concise on-screen takeaway, detailed enough to convey the core idea. "
        "Use 2–5 English words describing concrete visible stock footage in search. Choose a motif for each beat. "
        "Use mood none only if requested. Keep the requested genre. Do not invent facts, quotes, citations "
        "or first-hand product tests. Use any facts or references supplied in the brief as material.\n"
        f"Brief: {delineation}\nSchema: {json.dumps(schema, ensure_ascii=False)}"
    )
    for attempt in range(2):
        raw = inference(treatment_prompt, settings, schema=schema, max_tokens=3100)
        try:
            treatment = Treatment.model_validate(llm._extract_embedded_json(raw, "{"))
            titles = {beat.title.casefold().strip() for beat in treatment.beats}
            if len(treatment.beats) != count or len(titles) != count or "" in titles:
                raise ValueError("jumlah atau judul adegan tidak valid")
            break
        except ValueError as exc:
            if attempt:
                raise ValueError("Model belum menghasilkan rencana yang valid. Perjelas prompt atau pilih model lain.") from exc
            treatment_prompt += "\nDouble-check the number of beats and give each one a fresh, different title."
    beats = treatment.beats
    aspect = treatment.aspect
    requested_aspect = re.search(r"\b(16:9|9:16|1:1|landscape|portrait|lanskap|vertikal|persegi)\b", prompt, re.I)
    if requested_aspect:
        aspect = {
            "16:9": "landscape", "landscape": "landscape", "lanskap": "landscape",
            "9:16": "portrait", "portrait": "portrait", "vertikal": "portrait",
            "1:1": "square", "persegi": "square",
        }[requested_aspect[0].lower()]
    elif re.search(r"\b(shorts|reels|tiktok)\b", prompt, re.I):
        aspect = "portrait"
    aspect = options.get("aspect") or aspect
    format_name = options.get("format") or treatment.format
    language_code = options.get("language") or treatment.language
    mood = "none" if re.search(r"\b(tanpa musik|no music|without music)\b", prompt, re.I) else treatment.mood
    chapters = []
    outline = " → ".join(f"{beat.title} ({beat.detail})" for beat in beats)
    language = "Indonesian" if language_code == "id" else "English"
    base, remainder = divmod(seconds, len(beats))
    previous = ""
    for index, beat in enumerate(beats):
        update(f"Menulis adegan {index + 1}/{len(beats)} · {beat.title}", index + 1, len(beats) + 2)
        length = base + (index < remainder)
        parts = math.ceil(length / 65)
        scripts = []
        for part in range(parts):
            desired = max(8, round((length / parts) * 2.25))
            request = (
                f"Write only spoken narration in {language} for beat {index + 1} of {len(beats)} "
                f"(part {part + 1} of {parts}). Target {desired} words. Use complete sentences. "
                "Start directly, use concrete useful detail, and vary the narrative. Avoid headings, Markdown, "
                "lists, citations without evidence, unverified exact numbers, and invented experiences. "
                "Do not repeat prior narration or jump to a later beat. If this is an educational or review script "
                "without evidence, explain mechanisms or evaluation criteria without implying tests took place.\n"
                f"Brief: {delineation}\nGenre: {studio_production.FORMATS[format_name]}\nWhole outline: {outline}\n"
                f"Current beat: {beat.title}. Key point: {beat.detail}\n"
                f"Previous ending: {json.dumps(previous[-650:], ensure_ascii=False)}"
            )
            narration = inference(request, settings, max_tokens=max(180, desired * 5)).strip()
            narration = llm._strip_code_fence(narration)
            if len(narration.split()) < 5 or narration in scripts:
                raise ValueError(f"Narasi adegan «{beat.title}» belum lengkap. Coba ulang atau ubah prompt.")
            scripts.append(narration)
            previous = narration
        chapters.append({
            "id": str(uuid4()), "title": beat.title, "seconds": max(1, length),
            "script": "\n\n".join(scripts), "visual": beat.detail, "stock": beat.search,
            "motif": beat.motif, "footage": None, "audio": None,
        })
    return {
        "project": {"name": treatment.title, "format": format_name, "brief": prompt, "sources": "",
                    "language": language_code, "minutes": max(1, math.ceil(seconds / 60)),
                    "aspect": aspect, "chapters": chapters, "bgm": None},
        "description": treatment.description, "voice": options.get("voice") or treatment.voice,
        "mood": mood, "seconds": seconds,
    }


def from_script(script, options):
    words = list(re.finditer(r"\S+", script))
    if not words:
        raise ValueError("Tempel naskah untuk membuat video.")
    title = " ".join(script.split()[:8])[:95]
    seconds = options.get("seconds") or max(10, min(3600, round(len(words) / 2.2)))
    podcast = 2 if options.get("format") == "podcast" and len(words) >= 2 else 1
    scenes = max(math.ceil(len(words) / 85), math.ceil(seconds / 1200), len(options.get("visuals", [])), podcast)
    if scenes > len(words):
        raise ValueError("Naskah perlu lebih banyak kata agar setiap adegan bisa diberi narasi.")
    cuts = [0, *(words[index * len(words) // scenes].start() for index in range(1, scenes)), len(script)]
    if scenes > 100:
        raise ValueError("Naskah terlalu panjang untuk satu proyek. Bagi menjadi beberapa episode.")
    chapters = []
    for index, (begin, end) in enumerate(zip(cuts, cuts[1:])):
        excerpt = script[begin:end]
        position, extra = divmod(seconds, len(cuts) - 1)
        chapters.append({
            "id": str(uuid4()), "title": title if index == 0 else f"Bagian {index + 1}",
            "seconds": max(1, position + (index < extra)), "script": excerpt,
            "visual": "", "stock": "", "motif": "abstract",
        })
    return {
        "project": {"name": title, "format": options.get("format") or "explainer", "brief": "", "sources": "",
                    "language": options.get("language") or "id", "minutes": max(1, math.ceil(seconds / 60)),
                    "aspect": options.get("aspect") or "landscape", "chapters": chapters, "bgm": None},
        "description": title, "voice": options.get("voice") or "female", "mood": "ambient",
        "seconds": seconds, "source_script": script,
    }


def save_script(work, production):
    project = production["project"]
    text = production.get("source_script")
    if text is None:
        text = "\n\n".join(chapter["script"] for chapter in project["chapters"])
    (work / "naskah.txt").write_bytes(text.encode("utf-8"))
    return {"title": project["name"], "script_only": True, "notes": [],
            "files": [{"name": "naskah.txt", "label": "Naskah"}]}


def upload_metadata(video):
    data = json.loads(subprocess.check_output([
        "ffprobe", "-v", "error", "-show_streams", "-show_format", "-show_chapters", "-of", "json", str(video),
    ], timeout=30))
    streams = {row["codec_type"]: row for row in data["streams"]}
    visual = streams.get("video", {})
    audio = streams.get("audio", {})
    if visual.get("codec_name") != "h264" or visual.get("pix_fmt") not in {"yuv420p", "yuvj420p"} or (
        audio.get("codec_name") != "aac" or audio.get("sample_rate") != "48000"
    ) or "subtitle" not in streams:
        raise ValueError("Video hasil render gagal pemeriksaan H.264, AAC 48 kHz, atau trek subtitle.")
    return data


def upload_description(production, timing, credits):
    project = production["project"]
    description = production["description"]
    chapters = timing["chapters"]
    if project["aspect"] == "landscape" and len(chapters) >= 3 and all(
        float(chapter["end_time"]) - float(chapter["start_time"]) >= 10 for chapter in chapters
    ):
        lines = []
        for chapter in chapters:
            offset = int(float(chapter["start_time"]))
            minutes, seconds = divmod(offset, 60)
            hour, minutes = divmod(minutes, 60)
            stamp = f"{hour:02}:{minutes:02}:{seconds:02}" if hour else f"{minutes:02}:{seconds:02}"
            lines.append(f"{stamp} {chapter['tags']['title']}")
        description += "\n\n" + "\n".join(lines)
    if credits:
        description += "\n\n" + "\n".join(studio_production.credit_line(item) for item in credits)
    return f"{project['name']}\n\n{description}\n"


def render(folder, work, production, update, cancel=None):
    with studio_production.cancellation(cancel):
        return _render(folder, work, production, update, cancel)


def _render(folder, work, production, update, cancel):
    project = production["project"]
    update("Menyiapkan pengisi suara dan visual", 29, 100)
    job = {
        "action": "export", "chapter": None, "outputs": ["video", "subtitle", "script", "storyboard"],
        "voice": production["voice"], "mood": production["mood"],
        "stock": production.get("footage", "auto") == "auto" and bool(studio_production.stock_key()),
        "stock_photos": production.get("footage") == "images",
        "mix": production["mood"] != "none",
        "strict_voice": True, "caption": production.get("caption"),
        "alternating_voices": project["format"] == "podcast",
    }
    result = studio_production.run(
        folder, work, project, job, lambda stage, step, total: update(stage, 30 + round(63 * step / total), 100),
        cancel=cancel,
    )
    studio_production.check_cancelled()
    update("Memeriksa MP4 dan menyiapkan paket unggah", 94, 100)
    timing = upload_metadata(work / "video.mp4")
    studio_production.check_cancelled()
    actual = float(timing["format"]["duration"])
    visual = next(stream for stream in timing["streams"] if stream["codec_type"] == "video")
    if (visual["width"], visual["height"]) != studio_production.UPLOAD_SIZES[project["aspect"]] or actual <= 0:
        raise ValueError("Resolusi atau durasi MP4 hasil render tidak sesuai.")
    planned = production["seconds"]
    if not .65 * planned <= actual <= 1.35 * planned:
        result["notes"].append(f"Target {planned} detik. Durasi akhir {round(actual)} detik mengikuti panjang narasi.")
    first_motif = project["chapters"][0].get("motif") or "abstract"
    studio_graphics.artwork(work / "thumbnail.jpg", (1280, 720), project["name"], motif=first_motif)
    video_info = upload_description(production, timing, result["credits"])
    (work / "judul-deskripsi.txt").write_text(video_info, encoding="utf-8")
    result["files"] += [
        {"name": "thumbnail.jpg", "label": "Thumbnail"},
        {"name": "judul-deskripsi.txt", "label": "Judul dan deskripsi"},
    ]
    save_script(work, production)
    result["files"].append({"name": "naskah.txt", "label": "Naskah teks"})
    studio_production.check_cancelled()
    with ZipFile(work / "paket-upload.zip", "w", compression=ZIP_DEFLATED) as package:
        for index, file in enumerate(result["files"]):
            if index % 4 == 0:
                studio_production.check_cancelled()
            name = file["name"]
            method = ZIP_STORED if name.endswith((".mp4", ".jpg")) else ZIP_DEFLATED
            package.write(work / name, name, compress_type=method)
    studio_production.check_cancelled()
    result["files"].insert(0, {"name": "paket-upload.zip", "label": "Paket upload ZIP"})
    if project["format"] == "talking":
        result["notes"].append("Gaya tutur pembawa acara dirender sebagai narasi dengan visual. Rekaman presenter dapat ditambahkan di editor.")
    result["duration"] = round(actual, 1)
    result["title"] = project["name"]
    return result
