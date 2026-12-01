"""Interchange with the original Craft editors."""

import os
from pathlib import Path
import subprocess

from app import paths


def library():
    return paths.runtime_root() / ".studio-tools" / "craft"


def web_root(name):
    folder = library() / name
    index = next(folder.glob("index.html"), None) or next(folder.glob("*/index.html"), None)
    return index.parent if index else None


def ani_executable():
    root = library() / "anicraft"
    return (next(root.glob("anicraft.exe"), None) or next(root.glob("*/anicraft.exe"), None)
            or next(root.glob("*/*/anicraft.exe"), None)) if os.name == "nt" else None


def open_ani():
    executable = ani_executable()
    if not executable:
        raise ValueError("Paket Windows AniCraft belum dipasang.")
    subprocess.Popen([str(executable.resolve())], cwd=executable.parent, close_fds=True)


def time_range(start, duration):
    def time(value):
        return {"OTIO_SCHEMA": "RationalTime.1", "rate": 24.0, "value": round(value * 24)}
    return {"OTIO_SCHEMA": "TimeRange.1", "start_time": time(start), "duration": time(duration)}


def otio(draft, lengths, prefix="uploads/", tag=""):
    tracks = []
    for field, name, kind in (("footage", "V1", "Video"), ("overlay", "V2", "Video"), ("audio", "A1", "Audio")):
        if field != "footage" and not any(row.get(field) for row in draft["chapters"]):
            continue
        clips = []
        for row in draft["chapters"]:
            asset = row.get(field)
            duration = row["seconds"]
            if not asset:
                clips.append({"OTIO_SCHEMA": "Gap.1", "source_range": time_range(0, duration), "effects": [],
                              "name": row["title"], "markers": [], "metadata": {}})
                continue
            start = row.get("trim_start", 0) if field == "footage" else 0
            source_end = row.get("trim_end") if field == "footage" else None
            length = lengths.get(asset["id"])
            end = min(start + duration, source_end or float("inf"), length or float("inf"))
            used = max(0, end - start)
            if used:
                reference = {"OTIO_SCHEMA": "ExternalReference.1", "name": asset["name"],
                             "target_url": prefix + tag + asset["id"].replace("-", "") + Path(asset["name"]).suffix.lower(),
                             "available_range": time_range(0, length or end), "metadata": {}}
                clips.append({"OTIO_SCHEMA": "Clip.2", "name": row["title"], "source_range": time_range(start, used),
                              "media_references": {"DEFAULT_MEDIA": reference}, "active_media_reference_key": "DEFAULT_MEDIA",
                              "effects": [], "markers": [], "metadata": {}})
            if duration > used:
                clips.append({"OTIO_SCHEMA": "Gap.1", "name": "", "source_range": time_range(0, duration - used),
                              "effects": [], "markers": [], "metadata": {}})
        tracks.append({"OTIO_SCHEMA": "Track.1", "kind": kind, "name": name, "children": clips,
                       "source_range": None, "effects": [], "markers": [], "metadata": {}})
    return {"OTIO_SCHEMA": "Timeline.1", "name": draft["name"], "global_start_time": None, "metadata": {},
            "tracks": {"OTIO_SCHEMA": "Stack.1", "name": "Tracks", "children": tracks,
                       "source_range": None, "effects": [], "markers": [], "metadata": {}}}
