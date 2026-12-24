# Astrine Director

**Astrine Studio** adalah aplikasi lokal untuk merencanakan, menyunting, dan merender video per bab — mulai dari satu prompt, naskah final, dokumen, atau rekaman presenter.

Astrine Director adalah nama proyek dan repositori ini. Astrine Studio adalah antarmuka yang berjalan di [http://127.0.0.1:18765/](http://127.0.0.1:18765/) dan seluruh proyek, aset, serta hasil render disimpan di komputermu sendiri.

[Bahasa Indonesia](README.md) · [English](README-en.md) · [Pratinjau web](https://kazadarojat.github.io/Astrinedirector/) · [Panduan lengkap](STUDIO.md) · [Audit fitur](AUDIT-STUDIO.md)

[![CI](https://github.com/kazadarojat/Astrinedirector/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/kazadarojat/Astrinedirector/actions/workflows/ci.yml)

## Pratinjau web

Coba [Astrine Studio di browser](https://kazadarojat.github.io/Astrinedirector/) — versi statis di GitHub Pages untuk menyusun kerangka bab dari satu prompt, menyunting linimasa, dan mengekspor naskah, storyboard, serta proyek JSON langsung di browser tanpa server.

Pratinjau web tidak merender video. Render MP4, voice-over, media AI, karakter AI, dan fitur produksi lain tetap berjalan di Studio lokal (`http://127.0.0.1:18765/`) di komputermu.

## Fitur utama

- **Teras & proyek** — kelola proyek, impor paket ZIP, unduh MP4, dan lihat progres pekerjaan terakhir.
- **Satu prompt** — buat naskah, narasi, visual, voice-over, musik, subtitle, dan paket unggah dari satu brief.
- **Dokumen** — baca PDF, DOCX, TXT, Markdown, dan Fountain lalu kirim sebagai naskah atau brief.
- **Editor linimasa & Editor AI** — susun bab, trim, tempo, fade, warna, naskah, dan aset bernama di satu linimasa.
- **Produksi lanjutan** — atur sumber footage, provider AI dan suara, Whisper, gaya subtitle, BGM, batch, impor/ekspor konfigurasi, dan antrean produksi.
- **Media AI** — Restyle gambar/video, Gambar ke Video, Motion Sync, dan Lip Sync dengan kunci fal; pekerjaan yang sedang berjalan dapat dibatalkan.
- **Karakter** — Live2D Video, Animasi 3D (GLB, glTF, FBX, VRM), dan Talking Head AI.
- **Craft** — FilmCraft, AniCraft, dan EffectCraft untuk penyuntingan lanjutan.
- **Shorts vertikal/horizontal** — format 9:16 atau 16:9, subtitle langsung pada gambar, dan durasi target 10 detik hingga 60 menit.

## Mulai cepat di Windows

### Prasyarat

- Python 3.11 atau 3.12
- [uv](https://docs.astral.sh/uv/)
- FFmpeg dan FFprobe di `PATH`, atau letakkan keduanya di `.studio-tools/bin`
- Node.js hanya jika ingin memakai renderer karakter (Live2D, Animasi 3D, Talking Head AI)

### Menjalankan Studio

Jalankan dari PowerShell di folder repo:

```powershell
uv sync --frozen --no-dev --extra twelvelabs
uv pip install --python .\.venv\Scripts\python.exe -r requirements-studio.txt
.\start-studio.bat
```

`start-studio.bat` memeriksa dependensi, menyalakan server lokal jika belum berjalan (atau memakai Studio yang sudah aktif), lalu membuka Astrine Studio di Brave jika tersedia atau browser bawaan. Jalankan satu proses Studio untuk setiap folder penyimpanan.

- Aplikasi: `http://127.0.0.1:18765/`
- Dokumentasi API: `http://127.0.0.1:18765/docs`
- Status komponen: panel **Kesiapan Studio** di Teras, `GET /api/health`, atau `.\.venv\Scripts\python.exe -m app.studio_doctor`

Status kesehatan `ok` berarti FFmpeg dan model naskah siap; komponen lain dilaporkan terpisah.

## Konfigurasi

Salin `.studio.env.example` ke `.env` lalu isi pengaturan yang dibutuhkan, atau atur langsung lewat halaman **API & Provider** di Studio. Kunci yang tersimpan di konfigurasi lokal dapat dihapus dari halaman tersebut tanpa mengubah variabel lingkungan.

| Fitur | Pengaturan |
| --- | --- |
| Naskah OpenAI atau endpoint kompatibel | `STUDIO_LLM_MODEL`, `STUDIO_LLM_API_KEY`, dan opsional `STUDIO_LLM_BASE_URL` |
| Naskah melalui Ollama | `STUDIO_LLM_PROVIDER=ollama` dan nama model lokal di `STUDIO_LLM_MODEL` |
| Footage stok | `PEXELS_API_KEY` |
| Voice-over otomatis | Edge TTS melalui internet |
| Media AI | Kunci fal melalui halaman Media AI |

### Model naskah lokal

Penulisan naskah juga bisa berjalan tanpa API key memakai model GGUF lokal. Letakkan binary [llama.cpp](https://github.com/ggml-org/llama.cpp/releases) beserta DLL-nya di `.studio-tools/llama`, lalu tempatkan salah satu model berikut di `.studio-tools/models`:

- `Qwen3-4B-Instruct-2507-Q4_K_M.gguf` (disarankan, sekitar 2,5 GB)
- `Qwen2.5-1.5B-Instruct-Q4_K_M.gguf` (lebih ringan)
- `Qwen2.5-0.5B-Instruct-Q4_K_M.gguf` (paling ringan)

Unduhan yang ukurannya belum lengkap ditolak dan ditandai terpisah sampai selesai.

## Penyimpanan dan antrean

Proyek, aset, hasil, dan cache render disimpan di `storage/studio`. Berkas proyek bertahan saat browser ditutup. Permintaan pekerjaan antrean disimpan sehingga pekerjaan yang menunggu atau terputus dilanjutkan ketika Studio dimulai kembali, kecuali pekerjaan yang sudah diminta batal. Pekerjaan aktif dapat dibatalkan dari panel **Antrean** dengan membersihkan keluaran parsialnya.

## Renderer karakter (opsional)

Untuk menyiapkan renderer karakter (Live2D, Animasi 3D, Talking Head AI) di Windows, jalankan sekali:

```powershell
npm.cmd --prefix app/studio_client ci
npm.cmd --prefix app/studio_client run build
New-Item -ItemType Directory -Force .studio-tools/face
Invoke-WebRequest 'https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task' -OutFile '.studio-tools/face/face_landmarker.task'
```

Live2D juga memerlukan `live2dcubismcore.min.js` dari SDK Web di `.studio-tools/live2d/`. Detail ada di [STUDIO.md](STUDIO.md).

## Pengujian

```powershell
.\.venv\Scripts\python.exe -X utf8 -m pytest -q test/services/test_studio_auto.py test/services/test_studio_doctor.py test/services/test_studio_edit_agent.py test/services/test_studio_media_ai.py test/services/test_studio_production.py test/services/test_studio_server.py
```

Cara menjalankan seluruh suite, tes terarah, dan catatan Windows ada di [test/README.md](test/README.md).

## Struktur repositori

| Path | Isi |
| --- | --- |
| `app/studio.py` | Server lokal FastAPI di port 18765, rute API, dan penyaji antarmuka Studio |
| `app/services/studio_*.py` | Layanan produksi, naskah, media AI, dokumen, karakter, dan Craft |
| `app/studio_ui/` | Antarmuka Astrine Studio (HTML, CSS, JavaScript) |
| `webui/` | Halaman Produksi lanjutan dan konfigurasi provider |
| `docs/` | Situs pratinjau web statis untuk GitHub Pages |
| `test/` | Pengujian layanan dan alur produksi |
| `STUDIO.md` | Panduan penggunaan lengkap |
| `AUDIT-STUDIO.md` | Cakupan fitur, temuan audit, dan batas validasi |

## Dokumentasi

- [STUDIO.md](STUDIO.md) — panduan instalasi, fitur, konfigurasi, dan batasan
- [Pratinjau web](https://kazadarojat.github.io/Astrinedirector/) — coba perencanaan proyek langsung di browser
- [README-en.md](README-en.md) — versi bahasa Inggris dari halaman ini
- [AUDIT-STUDIO.md](AUDIT-STUDIO.md) — hasil audit dan rencana pengujian
- [test/README.md](test/README.md) — cara menjalankan pengujian

## Lisensi

Lisensi repositori tercantum di [LICENSE](LICENSE). Komponen engine produksi **Produksi lanjutan** berasal dari proyek MoneyPrinterTurbo (MIT, commit `7248b48`); atribusi lengkapnya ada di [LICENSE-MoneyPrinterTurbo](LICENSE-MoneyPrinterTurbo).
