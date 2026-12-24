# Astrine Studio — Paket Python

Paket `mpt` menyediakan engine produksi dan CLI untuk fitur **Produksi lanjutan** di Astrine Director. Antarmuka utama Astrine Studio dijalankan dari repositori dengan `start-studio.bat` atau `python -m app.studio`.

Panduan pemasangan dan penggunaan lengkap ada di [STUDIO.md](STUDIO.md).

## Instalasi

Memerlukan Python 3.11 atau lebih baru:

```sh
python -m pip install mpt
mpt webui
mpt cli --help
```

## CLI

```sh
mpt cli --video-script "Naskah video lengkap." \
  --video-source local --video-materials /path/klip.mp4 \
  --custom-audio-file /path/narasi.wav \
  --no-subtitle-enabled --bgm-type none
```

Model bahasa daring, stok media, dan suara daring memerlukan konfigurasi, kunci API, dan koneksi jaringan. Atur provider di halaman Produksi lanjutan atau `config.toml`.

## Konfigurasi dan berkas

Konfigurasi, kredensial, unggahan, dan video hasil disimpan di direktori pengguna:

| Sistem | Direktori default |
| --- | --- |
| macOS | `~/Library/Application Support/MoneyPrinterTurbo` |
| Windows | `%LOCALAPPDATA%\MoneyPrinterTurbo` |
| Linux | `~/.local/share/MoneyPrinterTurbo` (atau `$XDG_DATA_HOME/MoneyPrinterTurbo`) |

Atur `MPT_HOME` untuk memilih direktori lain. Konfigurasi disimpan di `config.toml`, sedangkan hasil video ada di `storage/tasks/<task-id>/`. Konfigurasi dan sumber daya pengguna yang sudah ada dipertahankan saat aplikasi dimulai atau diperbarui.

Lisensi paket dan atribusi engine ada di [LICENSE](LICENSE) dan [LICENSE-MoneyPrinterTurbo](LICENSE-MoneyPrinterTurbo).
