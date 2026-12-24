# Astrine Studio Desktop

Paket desktop ini menjalankan halaman Produksi lanjutan Astrine Studio melalui Tauri. Paket berisi Python, dependensi proyek, FFmpeg, FFprobe, dan sumber daya default.

| Sistem | Paket | Cara membuka |
| --- | --- | --- |
| macOS 14+ Apple Silicon | `Astrine-Studio-v<versi>-macos-arm64.zip` | Ekstrak lalu buka `Astrine Studio.app`. |
| Windows x64 | `Astrine-Studio-v<versi>-windows-x64.zip` | Ekstrak seluruh folder lalu jalankan `Astrine Studio.exe`. |
| Ubuntu 22.04 x64 | `Astrine-Studio-v<versi>-ubuntu-x64.zip` | Ekstrak lalu jalankan `bin/mpt-desktop`. |

Fitur daring memerlukan jaringan dan API key. Model Whisper dapat diunduh saat pertama dipakai. Redis, Ollama, dan Kokoro hanya diperlukan untuk fitur terkait.

## Penyimpanan

Hasil video, cache materi, dan berkas sementara disimpan di `storage` pada folder aplikasi. Lokasi dapat diubah dari **Pengaturan → Umum** dan berlaku setelah aplikasi dimulai ulang.

## Build dari sumber

Dari direktori akar proyek, siapkan uv, Rust 1.90+, dan alat media sesuai platform. Skrip build tersedia di folder ini (`build-macos.sh`, `build-windows.ps1`, `build-ubuntu.sh`). Panduan penggunaan utama ada di [STUDIO.md](../STUDIO.md).
