# Astrine Director

Astrine Studio is a local app for planning, editing, and rendering chapter-based videos — from a single prompt, a final script, a document, or presenter footage. Astrine Director is the project and this repository; Astrine Studio is the interface that runs at [http://127.0.0.1:18765/](http://127.0.0.1:18765/).

The full Indonesian guide is in [STUDIO.md](STUDIO.md). This page covers the main capabilities and setup.

## Main features

- **Home & projects** — manage projects, import ZIP packages, download MP4s, and review the latest job progress.
- **One prompt** — generate script, narration, visuals, voice-over, music, and subtitles from a single brief.
- **Documents** — import text-layer PDF, DOCX, TXT, Markdown, and Fountain files as scripts or briefs.
- **Timeline & AI Editor** — arrange chapters, trim, adjust tempo, fades, color, scripts, and named assets in one timeline.
- **Advanced production** — configure footage sources, AI and voice providers, Whisper, subtitle styles, BGM, batches, configuration import/export, and the production queue.
- **AI Media** — Restyle image/video, Image to Video, Motion Sync, and Lip Sync with a fal key.
- **Characters** — Live2D Video, 3D Animation (GLB, glTF, FBX, VRM), and AI Talking Head.
- **Craft** — FilmCraft, AniCraft, and EffectCraft for further editing.
- **Vertical/horizontal shorts** — 9:16 or 16:9, burned-in subtitles on vertical output, and target durations from 10 seconds to 60 minutes.

## Quick start on Windows

Requirements: Python 3.11 or 3.12, plus FFmpeg and FFprobe on PATH (or in `.studio-tools/bin`).

```powershell
uv sync --frozen --no-dev --extra twelvelabs
uv pip install --python .\.venv\Scripts\python.exe -r requirements-studio.txt
.\start-studio.bat
```

`start-studio.bat` checks dependencies, starts the local server when needed (or reuses a running Studio), and opens Astrine Studio in Brave when available, falling back to the default browser. Component status appears in the **Studio Readiness** panel on Home and can be checked from a terminal with `.\.venv\Scripts\python.exe -m app.studio_doctor`. The app is at `http://127.0.0.1:18765/` and the API documentation is at `http://127.0.0.1:18765/docs`.

To prepare character renderers (Live2D, 3D Animation, AI Talking Head) on Windows, run once:

```powershell
npm.cmd --prefix app/studio_client ci
npm.cmd --prefix app/studio_client run build
New-Item -ItemType Directory -Force .studio-tools/face
Invoke-WebRequest 'https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task' -OutFile '.studio-tools/face/face_landmarker.task'
```

## Configuration

Copy `.studio.env.example` to `.env` and fill in the settings you need, or configure them in the **API & Provider** page inside Studio.

| Feature | Setting |
| --- | --- |
| OpenAI-compatible script model | `STUDIO_LLM_MODEL`, `STUDIO_LLM_API_KEY`, optional `STUDIO_LLM_BASE_URL` |
| Scripts through Ollama | `STUDIO_LLM_PROVIDER=ollama` and a local model name in `STUDIO_LLM_MODEL` |
| Stock footage | `PEXELS_API_KEY` |
| Automatic voice-over | Edge TTS over the internet |
| AI media | fal key on the AI Media page |

Script writing can also run without an API key using a local GGUF model. Place the llama.cpp Windows binary and DLLs in `.studio-tools/llama`, then put Qwen3-4B-Instruct-2507 Q4_K_M at `.studio-tools/models/Qwen3-4B-Instruct-2507-Q4_K_M.gguf`. Studio also recognizes `Qwen2.5-1.5B-Instruct-Q4_K_M.gguf` and `Qwen2.5-0.5B-Instruct-Q4_K_M.gguf` as lighter options; incomplete downloads are ignored.

Projects, assets, outputs, and render caches are stored in `storage/studio`. Project files survive browser restarts, and interrupted jobs can resume from completed stages.

## Repository layout

| Path | Contents |
| --- | --- |
| `app/studio.py` | Local FastAPI server on port 18765, API routes, and Studio UI |
| `app/services/studio_*.py` | Production, script, AI media, document, character, and Craft services |
| `app/studio_ui/` | Astrine Studio interface (HTML, CSS, JavaScript) |
| `webui/` | Advanced production page and provider settings |
| `test/` | Service and production-flow tests |
| `STUDIO.md` | Full Indonesian user guide |

## Production engine and licensing

**Advanced production** uses a production engine derived from MoneyPrinterTurbo (MIT, upstream commit `7248b48`) for its script, voice, material, music, and scene-revision pipeline. That engine is one component inside Astrine Studio, covering advanced production history and settings — not the identity of this project.

The repository license is in [LICENSE](LICENSE). Attribution and the MIT license for the production engine component are in [LICENSE-MoneyPrinterTurbo](LICENSE-MoneyPrinterTurbo).
