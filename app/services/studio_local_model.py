"""Launch the workspace's optional llama.cpp model on an ephemeral loopback port."""

import atexit
import os
import re
import secrets
import socket
import subprocess
import time
from threading import Lock

import requests

from app import paths

MODELS = (
    "Qwen3-4B-Instruct-2507-Q4_K_M.gguf",
    "Qwen2.5-1.5B-Instruct-Q4_K_M.gguf",
    "Qwen2.5-0.5B-Instruct-Q4_K_M.gguf",
)
EXPECTED_SIZES = {
    "Qwen3-4B-Instruct-2507-Q4_K_M.gguf": 2497280736,
    "Qwen2.5-1.5B-Instruct-Q4_K_M.gguf": 986048768,
    "Qwen2.5-0.5B-Instruct-Q4_K_M.gguf": 397808192,
}
MINIMUM_SIZES = {}
ALIAS = "astrine-local"
LOCK = Lock()
PROCESS = None
SETTINGS = None


def complete(path):
    try:
        size = path.stat().st_size
        with path.open("rb") as handle:
            magic = handle.read(4)
    except OSError:
        return False
    if magic != b"GGUF":
        return False
    expected = EXPECTED_SIZES.get(path.name)
    if expected is not None:
        return size == expected
    minimum = MINIMUM_SIZES.get(path.name)
    return minimum is None or size >= minimum


def incomplete_model():
    folder = paths.runtime_root() / ".studio-tools" / "models"
    partials = [path for name in MODELS
                if (path := folder / name).is_file() and not complete(path)]
    return max(partials, key=lambda path: path.stat().st_mtime) if partials else None


def installed():
    tools = paths.runtime_root() / ".studio-tools"
    name = "llama-server.exe" if os.name == "nt" else "llama-server"
    server = next((tools / "llama").rglob(name), None)
    model = next((tools / "models" / item for item in MODELS
                  if (tools / "models" / item).is_file() and complete(tools / "models" / item)), None)
    return (server, model) if server and model else None


@atexit.register
def stop():
    if PROCESS and PROCESS.poll() is None:
        PROCESS.terminate()


def settings():
    global PROCESS, SETTINGS
    with LOCK:
        if PROCESS and PROCESS.poll() is None and SETTINGS:
            return SETTINGS
        installation = installed()
        if not installation:
            return None
        executable, model = installation
        with socket.socket() as address:
            address.bind(("127.0.0.1", 0))
            port = address.getsockname()[1]
        key = secrets.token_urlsafe(24)
        flags = subprocess.CREATE_NO_WINDOW if os.name == "nt" else 0
        try:
            devices = subprocess.run(
                [str(executable), "--list-devices"], capture_output=True,
                text=True, errors="replace", timeout=20, creationflags=flags,
            )
            device = re.search(r"(?im)^\s*(\S+):\s+.*NVIDIA", devices.stdout + devices.stderr)
        except (OSError, subprocess.TimeoutExpired):
            device = None
        arguments = [
            str(executable), "--model", str(model), "--alias", ALIAS,
            "--host", "127.0.0.1", "--port", str(port), "--api-key", key,
            "--no-webui", "--parallel", "1", "--ctx-size", "8192",
        ]
        arguments += ["--device", device[1], "-ngl", "99"] if device else ["-ngl", "0"]
        log = paths.runtime_root() / "storage" / "studio" / "local-model.log"
        log.parent.mkdir(parents=True, exist_ok=True)
        with log.open("wb") as handle:
            PROCESS = subprocess.Popen(arguments, stdout=handle, stderr=handle, creationflags=flags)
        url = f"http://127.0.0.1:{port}"
        deadline = time.monotonic() + 90
        with requests.Session() as client:
            client.trust_env = False
            while time.monotonic() < deadline and PROCESS.poll() is None:
                try:
                    if client.get(url + "/health", timeout=2).ok:
                        SETTINGS = {
                            "llm_provider": "openai", "openai_model_name": ALIAS,
                            "openai_api_key": key, "openai_base_url": url + "/v1",
                        }
                        return SETTINGS
                except requests.RequestException:
                    pass
                time.sleep(.5)
        stop()
        raise RuntimeError("Model AI lokal gagal dimuat. Periksa storage/studio/local-model.log atau pengaturan provider.")
