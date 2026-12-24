# Astrine Director

Astrine Studio adalah aplikasi lokal untuk merencanakan, menyunting, dan merender video per bab — mulai dari satu prompt, naskah final, dokumen, hingga rekaman presenter. Astrine Director adalah nama proyek dan repositori ini; Astrine Studio adalah antarmuka yang berjalan di [http://127.0.0.1:18765/](http://127.0.0.1:18765/).

Panduan lengkap instalasi, konfigurasi, fitur, dan batasan ada di [STUDIO.md](STUDIO.md). Versi bahasa Inggris tersedia di [README-en.md](README-en.md).

## Fitur utama

- **Teras & proyek** — kelola proyek, impor paket ZIP, unduh MP4, dan lihat progres pekerjaan terakhir.
- **Satu prompt** — buat naskah, narasi, visual, voice-over, musik, dan subtitle dari satu brief.
- **Dokumen** — baca PDF, DOCX, TXT, Markdown, dan Fountain lalu kirim sebagai naskah atau brief.
- **Editor linimasa & Editor AI** — susun bab, trim, tempo, fade, warna, naskah, dan aset bernama di satu linimasa.
- **Produksi lanjutan** — pengaturan sumber footage, provider AI dan suara, Whisper, gaya subtitle, BGM, batch, impor/ekspor konfigurasi, dan antrean produksi.
- **Media AI** — Restyle gambar/video, Gambar ke Video, Motion Sync, dan Lip Sync dengan kunci fal.
- **Karakter** — Live2D Video, Animasi 3D (GLB, glTF, FBX, VRM), dan Talking Head AI.
- **Craft** — FilmCraft, AniCraft, dan EffectCraft untuk penyuntingan lanjutan.
- **Shorts vertikal/horizontal** — format 9:16 atau 16:9, subtitle langsung pada gambar, dan durasi target 10 detik hingga 60 menit.

## Mulai cepat di Windows

Prasyarat: Python 3.11 atau 3.12, serta FFmpeg dan FFprobe di PATH (atau di folder `.studio-tools/bin`).

```powershell
uv sync --frozen --no-dev --extra twelvelabs
uv pip install --python .\.venv\Scripts\python.exe -r requirements-studio.txt
.\start-studio.bat
```

`start-studio.bat` memeriksa dependensi, menyalakan server lokal jika belum berjalan (atau membuka Studio yang sudah aktif), lalu membuka Astrine Studio di Brave jika tersedia; jika tidak, browser bawaan dipakai. Status komponen tampil di panel **Kesiapan Studio** pada Teras dan dapat diperiksa dari terminal dengan `.\.venv\Scripts\python.exe -m app.studio_doctor`. Halaman aplikasi ada di `http://127.0.0.1:18765/` dan dokumentasi API di `http://127.0.0.1:18765/docs`.

Untuk menyiapkan renderer karakter (Live2D, Animasi 3D, Talking Head AI) di Windows, jalankan sekali:

```powershell
npm.cmd --prefix app/studio_client ci
npm.cmd --prefix app/studio_client run build
New-Item -ItemType Directory -Force .studio-tools/face
Invoke-WebRequest 'https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task' -OutFile '.studio-tools/face/face_landmarker.task'
```

## Konfigurasi

Salin `.studio.env.example` ke `.env` lalu isi pengaturan yang dibutuhkan, atau atur langsung lewat halaman **API & Provider** di Studio.

| Fitur | Pengaturan |
| --- | --- |
| Naskah OpenAI atau endpoint kompatibel | `STUDIO_LLM_MODEL`, `STUDIO_LLM_API_KEY`, dan opsional `STUDIO_LLM_BASE_URL` |
| Naskah melalui Ollama | `STUDIO_LLM_PROVIDER=ollama` dan nama model lokal di `STUDIO_LLM_MODEL` |
| Footage stok | `PEXELS_API_KEY` |
| Voice-over otomatis | Edge TTS melalui internet |
| Media AI | Kunci fal melalui halaman Media AI |

Penulisan naskah juga bisa berjalan tanpa API key memakai model GGUF lokal. Letakkan binary llama.cpp beserta DLL-nya di `.studio-tools/llama`, lalu tempatkan model Qwen3-4B-Instruct-2507 Q4_K_M sebagai `.studio-tools/models/Qwen3-4B-Instruct-2507-Q4_K_M.gguf`. Studio juga mengenali `Qwen2.5-1.5B-Instruct-Q4_K_M.gguf` dan `Qwen2.5-0.5B-Instruct-Q4_K_M.gguf` sebagai pilihan lebih ringan; unduhan yang belum lengkap tidak dipakai.

Proyek, aset, hasil, dan cache render disimpan di `storage/studio`. Berkas proyek bertahan saat browser ditutup. Pekerjaan yang terputus karena Studio berhenti ditandai gagal dan dapat dijalankan ulang; pekerjaan aktif dapat dibatalkan dari panel **Antrean**.

## Struktur repositori

| Path | Isi |
| --- | --- |
| `app/studio.py` | Server lokal FastAPI di port 18765, rute API, dan penyaji antarmuka Studio |
| `app/services/studio_*.py` | Layanan produksi, naskah, media AI, dokumen, karakter, dan Craft |
| `app/studio_ui/` | Antarmuka Astrine Studio (HTML, CSS, JavaScript) |
| `webui/` | Halaman Produksi lanjutan dan konfigurasi provider |
| `test/` | Pengujian layanan dan alur produksi |
| `STUDIO.md` | Panduan penggunaan lengkap |

## Engine produksi dan lisensi

Fitur **Produksi lanjutan** memakai engine produksi turunan MoneyPrinterTurbo (MIT, commit upstream `7248b48`) untuk pipeline naskah, suara, materi, musik, dan revisi adegan. Engine ini adalah salah satu komponen di dalam Astrine Studio, meliputi riwayat dan pengaturan produksi lanjutan — bukan identitas proyek ini.

Lisensi repositori tercantum di [LICENSE](LICENSE). Atribusi dan lisensi MIT untuk komponen engine produksi tercantum di [LICENSE-MoneyPrinterTurbo](LICENSE-MoneyPrinterTurbo).
