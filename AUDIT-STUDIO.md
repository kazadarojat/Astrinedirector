# Audit Astrine Studio

Audit mencakup alur dari brief sampai berkas yang dapat dipakai untuk mengunggah video. Pemeriksaan dilakukan pada antarmuka, API, tahap render, dan hasil ekspor.

## Cakupan fitur MoneyPrinterTurbo

Astrine menempatkan Composer, Editor, serta **Produksi lanjutan** dalam navigasi yang sama. Server port 18765 melayani kontrol produksi MoneyPrinterTurbo dan semua rute Astrine serta upstream. CLI dan konfigurasi native tersedia dari checkout revisi **7248b48**.

| Kelompok | Composer dan editor Astrine | Produksi lanjutan |
| --- | --- | --- |
| Naskah | Ide ke video, naskah ke video, buat atau lihat naskah, mode konten, model lokal, impor PDF teks/DOCX/TXT/Markdown/Fountain | Provider dan OAuth upstream, pengolah naskah dan bahasa tambahan |
| Aset dan gambar | Unggah foto, video, musik, Pexels, dan motion graphics | Pixabay, Coverr, reranking, pengaturan footage, provider gambar dan video AI |
| Audio dan subtitle | Edge TTS dengan pratinjau, dua suara bergantian untuk podcast, audio unggahan dan kamera, kecepatan narasi, volume narasi dan musik, SRT dan gaya subtitle cetak | Provider tambahan, kloning suara, transkripsi Whisper, musik berbasis video, animasi subtitle |
| Produksi | Antrean lokal, linimasa bab, trim, kecepatan footage, fade, paket ZIP, Short vertikal dan horizontal | Varian batch, konfigurasi impor/ekspor, layanan API, CLI, alur agen yang disediakan repo |
| Karakter | Pustaka GLB, glTF, FBX, VRM, paket Live2D, foto wajah dan badan. Ekspor karakter ke MP4 dan sisipkan ke bab. | Fitur karakter dibangun di Astrine. |
| Publikasi | Paket untuk diunggah | Integrasi akun dan publikasi TikTok, Instagram, dan YouTube Shorts |

Ketersediaan provider berbayar, OAuth, dan pengiriman ke platform bergantung pada akun yang dikonfigurasi. Referensi alur lanjutan mengikuti daftar fitur upstream. [MoneyPrinterTurbo README](https://github.com/harry0703/MoneyPrinterTurbo/blob/main/README-en.md#features-)

Pemeriksaan composer mencakup pembuatan naskah dengan model lokal, pemakaian kembali naskah, preservasi teks asli, antrean, Short 1920 × 1080, serta Short 1080 × 1920 dengan JPEG unggahan. WebUI asli berhasil tampil di dalam Astrine, OpenAPI memuat 13 rute, dan CLI asli berhasil menjalankan tahap naskah dari teks lokal. Sebanyak 20 tes terarah lulus. Login dan publikasi yang membutuhkan akun pengguna belum diuji.

## Temuan dan perubahan

| Bagian | Temuan awal | Hasil perubahan |
| --- | --- | --- |
| Memulai dari topik | Pengguna perlu membuat proyek, bab, naskah, dan opsi ekspor secara manual. | Form **Satu prompt** membuat rencana, naskah, proyek, visual, suara, musik, subtitle, dan paket unggah dalam satu pekerjaan. Editor per bab tetap tersedia untuk revisi. |
| Kesiapan model | Penulisan naskah hanya aktif setelah menyiapkan provider. | Studio dapat memuat model GGUF lokal yang dipasang dalam workspace. OpenAI, endpoint kompatibel, dan Ollama tetap dapat dikonfigurasi lewat pengaturan yang ada. |
| Visual | Bab kosong menghasilkan kartu judul. Pencarian stok memerlukan kata kunci per bab. | Perencana mengisi kata kunci pencarian dan pesan visual. Render otomatis membuat motion graphics sendiri ketika stok belum dikonfigurasi atau tidak tersedia. |
| Format unggahan | MP4 keluar bersama komponen yang dipilih. Thumbnail, teks publikasi, dan paket gabungan belum tersedia. | Jalur otomatis membuat MP4 1080p, SRT, thumbnail, judul/deskripsi, naskah, dan storyboard. ZIP menyertakan semua keluaran, termasuk kredit apabila menggunakan stok. Subtitle vertikal juga tampil pada gambar. |
| Kesalahan provider atau render | Job dapat berhenti dan pengguna harus kembali menyusun langkah. Hasil lama bergantung pada riwayat browser. | Kemajuan ditampilkan di Studio. Percobaan ulang memakai rencana yang sudah disimpan. Editor bisa mengambil hasil terakhir dari server. |
| Pemeriksaan keluaran | Setelah render, pengguna hanya mengetahui berkas MP4 tersedia. | Studio menormalkan audio campuran. FFprobe memeriksa resolusi, durasi, H.264, chroma 4:2:0, AAC 48 kHz, dan trek subtitle sebelum ZIP tersedia. Deskripsi memakai timestamp aktual bila penanda memenuhi syarat YouTube. [Pengaturan pengodean YouTube](https://support.google.com/youtube/answer/1722171) · [Syarat bab YouTube](https://support.google.com/youtube/answer/9884579) |

## Batas validasi editorial

- Dokumenter faktual perlu catatan yang bisa diperiksa. Model menggunakan informasi yang ditempel pada prompt. Riset sumber terbuka, pengecekan klaim, dan sitasi otomatis belum tersedia di jalur satu prompt.
- Talking head dari Composer menghasilkan narasi bergaya presenter dan visual. Untuk menambahkan presenter, unggah rekaman atau buat MP4 di halaman **Talking head AI**. Foto dianimasikan dengan landmark wajah dan gerakan mulut mengikuti suara. Review berdasarkan pengalaman nyata memerlukan hasil uji yang diberikan pengguna.
- Motion graphics memberi visual tanpa kredensial stok. Untuk liputan dokumenter yang memerlukan footage spesifik, gunakan Pexels atau rekaman sendiri. Jalur manual masih memakai satu aset per bab. [Dokumentasi Pexels](https://www.pexels.com/api/documentation/)
- Server menyiapkan berkas untuk diunggah sendiri. Alur ini tidak menautkan akun platform atau menerbitkan video.
- Produksi panjang berjalan berurutan. Setelah rencana lengkap tersimpan, render dapat dicoba kembali. Pekerjaan aktif dapat dibatalkan dari panel **Antrean** dengan pembersihan keluaran parsial; antrean yang terputus saat Studio berhenti disimpan sebagai permintaan dan dilanjutkan saat Studio dimulai kembali, kecuali pekerjaan yang sudah diminta batal. Media AI juga dapat dibatalkan, dan kunci provider yang tersimpan di konfigurasi lokal dapat dihapus dari **API & Provider**. Penulisan model yang terputus di tengah dan audit atribusi otomatis masih menjadi celah. Kesiapan komponen lokal dapat diperiksa dari panel **Kesiapan Studio** di Teras, `GET /api/health`, atau `.\.venv\Scripts\python.exe -m app.studio_doctor`; status `ok` memerlukan render dan model naskah siap, dan unduhan model GGUF yang belum lengkap tidak dianggap terpasang.

## Hasil pengujian

Satu prompt berbahasa Indonesia tentang gerhana bulan dijalankan melalui Chrome dengan Qwen3-4B lokal dan Edge TTS. Target 22 detik menghasilkan MP4 vertikal 1080 × 1920 berdurasi 25,1 detik. Pemeriksaan FFprobe menemukan H.264 4:2:0, AAC 48 kHz, dan trek subtitle. Chrome memuat pratinjau, mengunduh ZIP, memulihkan hasil setelah muat ulang, dan membuka proyek yang sama di editor.

ZIP hasil uji lolos pemeriksaan integritas dan memuat enam file. Naskah menyertakan analogi lampu dan dua bola sesuai brief. Visual memakai motion graphics karena Pexels belum dikonfigurasi. Sebanyak 19 tes terarah lulus. Durasi 60 menit dari satu prompt belum diuji dari awal hingga akhir.

Pembaruan workspace diuji di Chrome. Impor TXT menghasilkan MP4 melalui Composer, API membaca DOCX dan PDF teks, dan PDF tanpa lapisan teks meminta OCR. GLB, FBX, VRM, dan foto menghasilkan MP4 H.264 dengan audio AAC. Model lokal memilih urutan gerak untuk model 3D. MP4 model berhasil dipakai di editor, dipotong dari 0,2 hingga 1,8 detik pada kecepatan 1,25×, lalu diekspor dengan fade dan subtitle. Tema gelap dan font tersimpan setelah muat ulang. Live2D memerlukan Cubism Core dan paket model lengkap untuk uji render. [Cubism SDK for Web](https://www.live2d.com/en/sdk/download/web/)

Sebelas tes Astrine lulus. Pada rangkaian tes renderer upstream, 58 lulus dan satu tes crop anamorfik mendeteksi selisih satu piksel pada build FFmpeg yang terpasang.
