# Astrine Director

**Astrine Studio** is a local app for planning, editing, and rendering chapter-based videos — from a single prompt, a final script, a document, or presenter footage.

Astrine Director is the project and this repository. Astrine Studio is the interface that runs at [http://127.0.0.1:18765/](http://127.0.0.1:18765/), with projects, assets, and rendered outputs stored on your own machine.

[Bahasa Indonesia](README.md) · [English](README-en.md) · [Web preview](https://kazadarojat.github.io/Astrinedirector/) · [Full guide (Indonesian)](STUDIO.md) · [Feature audit](AUDIT-STUDIO.md)

[![CI](https://github.com/kazadarojat/Astrinedirector/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/kazadarojat/Astrinedirector/actions/workflows/ci.yml)

## Web preview

Try [Astrine Studio in your browser](https://kazadarojat.github.io/Astrinedirector/) — a static GitHub Pages version for drafting a chapter outline from one prompt, editing the timeline, and exporting scripts, storyboards, and JSON projects right in the browser with no server.

The web preview does not render video. MP4 rendering, voice-over, AI media, AI characters, and other production features still run in the local Studio (`http://127.0.0.1:18765/`) on your computer.

## Main features

- **Home & projects** — manage projects, import ZIP packages, download MP4s, and review the latest job progress.
- **One prompt** — generate script, narration, visuals, voice-over, music, subtitles, and an upload package from one brief.
- **Documents** — import text-layer PDF, DOCX, TXT, Markdown, and Fountain files as scripts or briefs.
- **Timeline & AI Editor** — arrange chapters, trim, adjust tempo, fades, color, scripts, and named assets in one timeline.
- **Advanced production** — configure footage sources, AI and voice providers, Whisper, subtitle styles, BGM, batches, configuration import/export, and the production queue.
- **AI Media** — Restyle image/video, Image to Video, Motion Sync, and Lip Sync with a fal key; running jobs can be cancelled.
- **Characters** — Live2D Video, 3D Animation (GLB, glTF, FBX, VRM), and AI Talking Head.
- **Craft** — FilmCraft, AniCraft, and EffectCraft for further editing.
- **Vertical/horizontal shorts** — 9:16 or 16:9, burned-in subtitles on vertical output, and target durations from 10 seconds to 60 minutes.

## Quick start on Windows

### Requirements

- Python 3.11 or 3.12
- [uv](https://docs.astral.sh/uv/)
- FFmpeg and FFprobe on `PATH`, or place them in `.studio-tools/bin`
- Node.js only if you want the character renderers (Live2D, 3D Animation, AI Talking Head)

### Start Studio

Run from PowerShell in the repository root:

```powershell
uv sync --frozen --no-dev --extra twelvelabs
uv pip install --python .\.venv\Scripts\python.exe -r requirements-studio.txt
.\start-studio.bat
```

`start-studio.bat` checks dependencies, starts the local server when needed (or reuses a running Studio), and opens Astrine Studio in Brave when available, falling back to the default browser. Run one Studio process per storage folder.

- App: `http://127.0.0.1:18765/`
- API documentation: `http://127.0.0.1:18765/docs`
- Component status: the **Studio Readiness** panel on Home, `GET /api/health`, or `.\.venv\Scripts\python.exe -m app.studio_doctor`

A health status of `ok` means FFmpeg and the script model are ready; other components are reported separately.

## Configuration

Copy `.studio.env.example` to `.env` and fill in the settings you need, or configure them in the **API & Provider** page inside Studio. Stored keys can be removed from that page without changing environment variables.

| Feature | Setting |
| --- | --- |
| OpenAI-compatible script model | `STUDIO_LLM_MODEL`, `STUDIO_LLM_API_KEY`, optional `STUDIO_LLM_BASE_URL` |
| Scripts through Ollama | `STUDIO_LLM_PROVIDER=ollama` and a local model name in `STUDIO_LLM_MODEL` |
| Stock footage | `PEXELS_API_KEY` |
| Automatic voice-over | Edge TTS over the internet |
| AI media | fal key on the AI Media page |

### Local script model

Script writing can also run without an API key using a local GGUF model. Place the [llama.cpp](https://github.com/ggml-org/llama.cpp/releases) Windows binary and its DLLs in `.studio-tools/llama`, then put one of these models in `.studio-tools/models`:

- `Qwen3-4B-Instruct-2507-Q4_K_M.gguf` (recommended, about 2.5 GB)
- `Qwen2.5-1.5B-Instruct-Q4_K_M.gguf` (lighter)
- `Qwen2.5-0.5B-Instruct-Q4_K_M.gguf` (lightest)

Incomplete downloads are rejected and flagged separately until their size is complete.

## Storage and queue

Projects, assets, outputs, and render caches are stored in `storage/studio`. Project files survive browser restarts. Queued job requests are persisted so waiting or interrupted jobs resume when Studio starts again, except jobs that were already cancelled. Running jobs can be cancelled from the **Queue** panel, which cleans up partial outputs.

## Character renderers (optional)

To prepare character renderers (Live2D, 3D Animation, AI Talking Head) on Windows, run once:

```powershell
npm.cmd --prefix app/studio_client ci
npm.cmd --prefix app/studio_client run build
New-Item -ItemType Directory -Force .studio-tools/face
Invoke-WebRequest 'https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task' -OutFile '.studio-tools/face/face_landmarker.task'
```

Live2D also requires `live2dcubismcore.min.js` from the Web SDK in `.studio-tools/live2d/`. See [STUDIO.md](STUDIO.md) for details (in Indonesian).

## Tests

```powershell
.\.venv\Scripts\python.exe -X utf8 -m pytest -q test/services/test_studio_auto.py test/services/test_studio_doctor.py test/services/test_studio_edit_agent.py test/services/test_studio_media_ai.py test/services/test_studio_production.py test/services/test_studio_server.py
```

See [test/README.md](test/README.md) for the full suite, targeted tests, and Windows notes.

## Repository layout

| Path | Contents |
| --- | --- |
| `app/studio.py` | Local FastAPI server on port 18765, API routes, and Studio UI |
| `app/services/studio_*.py` | Production, script, AI media, document, character, and Craft services |
| `app/studio_ui/` | Astrine Studio interface (HTML, CSS, JavaScript) |
| `webui/` | Advanced production page and provider settings |
| `docs/` | Static web preview site for GitHub Pages |
| `test/` | Service and production-flow tests |
| `STUDIO.md` | Full Indonesian user guide |
| `AUDIT-STUDIO.md` | Feature coverage, audit findings, and validation limits |

## Documentation

- [STUDIO.md](STUDIO.md) — installation, features, configuration, and limitations (Indonesian)
- [Web preview](https://kazadarojat.github.io/Astrinedirector/) — try project planning directly in the browser
- [README-en.md](README-en.md) — English version of this page
- [AUDIT-STUDIO.md](AUDIT-STUDIO.md) — audit results and test coverage
- [test/README.md](test/README.md) — how to run the tests

## Licensing

The repository license is in [LICENSE](LICENSE). The **Advanced production** engine component is derived from MoneyPrinterTurbo (MIT, upstream commit `7248b48`); full attribution is in [LICENSE-MoneyPrinterTurbo](LICENSE-MoneyPrinterTurbo).
