# Astrine Studio

Astrine Studio adalah aplikasi lokal untuk menyiapkan naskah, musik, dan video per bab. Buka [Studio di localhost](http://127.0.0.1:18765/). Di Windows, jalankan kembali lewat **start-studio.bat**; skrip ini menyalakan server lalu membuka Brave jika tersedia, atau browser bawaan.

## Composer

- **Ide ke video** menerima brief. **Buat naskah** menghasilkan naskah tanpa merender video. Buka **Lihat naskah** untuk membaca hasil, lalu pilih **Pakai naskah ini** jika ingin melanjutkan ke video.
- **Naskah ke video** menerima teks final. Studio memakai teks tersebut sebagai narasi dan menyimpan salinannya di **naskah.txt**. Mode ini bisa mulai dari teks yang ditempel tanpa model penulis.
- **Short vertikal** memulai dari 9:16 dan 30 detik. **Short horizontal** memulai dari 16:9 dan 30 detik. Jenis konten dapat dipilih terpisah, termasuk FYI singkat, dokumenter, talking head, podcast, storytelling, review, dan video penjelasan.
- **Tambah elemen** menerima foto dan klip sesuai urutan unggah serta satu file musik. Mode **Podcast** memakai dua suara bergantian antarsegmen. Rekaman presenter dengan audio kamera dapat ditata di **Editor per bab**.
- **Antrean** menampilkan status dan riwayat pekerjaan lokal. Pekerjaan yang masih berjalan atau menunggu dapat dibatalkan lewat tombol **Batalkan**; output parsial dibersihkan. Permintaan pekerjaan disimpan sehingga antrean yang terputus saat Studio berhenti dilanjutkan ketika Studio dimulai kembali, kecuali pekerjaan yang sudah diminta batal. Pratinjau, naskah, dan unduhan tersedia setelah pekerjaan selesai.
- **Pemeriksaan kesehatan** tampil di panel **Kesiapan Studio** pada halaman Teras dan tersedia sebagai `GET /api/health`. Status `ok` hanya diberikan bila render dan model naskah siap; komponen lain dilaporkan terpisah. Panel menampilkan kesiapan FFmpeg, model naskah, stok, Streamlit, karakter, Craft, antrean, dan ruang penyimpanan tanpa menampilkan kunci provider. Unduhan model GGUF yang belum selesai ditandai terpisah dan tidak dipakai sampai ukurannya lengkap. Pemeriksaan yang sama dapat dijalankan dari terminal dengan `.\.venv\Scripts\python.exe -m app.studio_doctor` atau `--json`.

## Produksi lanjutan

Pilih **Produksi lanjutan** di sidebar Astrine untuk mengatur sumber footage, provider AI dan suara, Whisper, gaya subtitle, BGM, batch, impor/ekspor konfigurasi, antrean produksi, dan pengiriman ke platform. Alur ini memakai riwayat dan konfigurasi mesin produksi internal. Kredensial, lisensi, dan biaya mengikuti masing-masing provider.

Satu server di port 18765 menjalankan halaman Astrine, kontrol produksi, dan kedua kelompok rute di spesifikasi OpenAPI yang sama. [Dokumentasi API Astrine](http://127.0.0.1:18765/docs)

## Buat paket video dari satu prompt

Pada tab **Satu prompt**, tulis topik, durasi, audiens, format, dan arah kreatif dalam satu paragraf. Misalnya, “Buat Shorts 30 detik tentang bagaimana gerhana bulan terjadi. Pakai bahasa Indonesia untuk pelajar SMP, dengan satu analogi sederhana dan rangkuman singkat.” Klik **Buat video**.

Studio menyiapkan struktur, narasi, visual, voice-over, musik, dan subtitle. Setelah render, tersedia MP4 1080p dengan H.264 dan AAC 48 kHz, subtitle SRT, thumbnail JPG, judul/deskripsi, naskah, storyboard, dan kredit jika memakai stok. Format vertikal juga menampilkan subtitle langsung pada gambar. Unduh semuanya melalui **Unduh paket ZIP** atau buka hasilnya di **Editor per bab**.

Durasi target dapat disebut dari 10 detik sampai 60 menit. Durasi akhir mengikuti narasi yang dibuat. Jika percobaan terhenti setelah rencana disimpan, **Coba lagi** memakai rencana yang sama. Gunakan **Editor per bab** untuk unggahan presenter, penggantian material, dan ekspor komponen terpisah.

Jika model lokal sudah dipasang, Studio memakainya saat provider eksternal belum dikonfigurasi. Narasi memakai Edge TTS lewat internet. Visual memakai motion graphics lokal. Jika kunci Pexels tersedia, Studio akan mencoba mencari footage yang relevan dan memakai motion graphics pada adegan yang gagal mengambil footage.

## Mulai dari contoh

1. Buka **Editor per bab**, lalu klik **Muat contoh** untuk membuka proyek dokumenter dengan tiga bab.
2. Pilih bab pada linimasa. Kamu bisa mengedit naskah, durasi, arahan visual, dan rekamannya.
3. Pilih **Naskah saja**, **Musik saja**, **Video lengkap**, atau centang sendiri komponen yang dibutuhkan. Gunakan **Bab terpilih** untuk menguji satu bagian sebelum mengekspor seluruh proyek.
4. Klik **Mulai ekspor** dan unduh file dari **Hasil terakhir**. Pilih **Putar** untuk melihat MP4.

| Format | Alur |
| --- | --- |
| Dokumenter | Susun pembuka, konteks, bukti, perspektif lain, dan penutup. Tempel catatan riset di brief sebelum membuat naskah. |
| Talking head | Tulis narasi per segmen, unggah rekaman presenter, dan pilih **Audio kamera / unggahan**. |
| Review | Catat metode serta hasil uji. Gunakan bab kriteria, pengalaman penggunaan, pro-kontra, dan kesimpulan. |
| Video penjelasan | Gunakan urutan pertanyaan, konsep, contoh, dan rangkuman. |

Target durasi dapat diatur hingga 60 menit dengan maksimal 100 bab. Tombol **Terapkan struktur format** membagi target ke bab-bab. Pada ekspor MP4, audio yang diunggah, audio kamera, atau voice-over menentukan durasi aktual bab. Bab tanpa suara mengikuti targetnya. Setiap bab menerima satu video atau gambar. Gunakan bab tambahan untuk potongan B-roll, atau unggah klip yang sudah dirangkai. Footage yang lebih pendek bisa berulang saat pengisi suara lebih panjang. Bab tanpa footage memakai kartu judul.

Subtitle dari rekaman manual diestimasi berdasarkan naskah dan durasi. Timing voice-over otomatis memakai data suara bila tersedia. Jika MP4 dan SRT sama-sama dipilih, MP4 juga memuat trek subtitle yang dapat diaktifkan. Musik lokal adalah instrumental berulang dengan tiga pilihan suasana. Kamu juga bisa mengunggah track sendiri dan mencampurnya ke video.

## Pasang di Windows

Gunakan Python 3.11 atau 3.12. Pastikan FFmpeg dan FFprobe tersedia di PATH. Keduanya juga dapat diletakkan di folder **.studio-tools/bin** di dalam repo. Jalankan perintah berikut dari PowerShell di folder repo.

~~~powershell
uv sync --frozen --no-dev --extra twelvelabs
uv pip install --python .\.venv\Scripts\python.exe -r requirements-studio.txt
.\start-studio.bat
~~~

Gunakan satu proses Studio. Proyek, aset, hasil, dan cache render disimpan di **storage/studio**. Berkas proyek bertahan saat browser ditutup. Pekerjaan yang terputus karena proses Studio berhenti bisa dijalankan ulang, dan mesin render dapat memakai kembali tahap yang sudah selesai. **start-studio.bat** memeriksa dependensi lebih dulu, membuka Studio yang sedang berjalan bila port sudah aktif, dan menunggu server merespons sebelum membuka browser.

## Dokumen, karakter, dan editor

### Craft

- **FilmCraft** menjadi ruang utama Editor AI. **Kirim linimasa ke FilmCraft** mengimpor V1, V2 gambar, A1, dan media dari draf Astrine. Saat draf Agent diterapkan, Studio mengirimnya ke FilmCraft jika editor sudah siap. Transfer langsung dibatasi 300 MB. Untuk proyek besar, unduh paket OTIO dari tab Craft. Tempo, grading, transisi, naskah, dan audio sintetis tetap tersedia pada draf Astrine. Simpan atau ekspor dari menu FilmCraft, lalu impor hasil render ke pustaka Astrine. Perubahan edit FilmCraft tetap di dokumen FilmCraft.
- **AniCraft** dibuka sebagai aplikasi Windows. Gunakan paket media untuk mengambil sumber. Ekspor PNG atau video dan impor hasil ke pustaka Astrine.
- **EffectCraft** membuka compositor WebAssembly lokal. Kirim footage bab melalui tombol **Kirim footage bab ke EffectCraft**, atau ambil media dari paket ZIP. Kembalikan render melalui **Impor hasil ke pustaka proyek**.

Paket yang terpasang di `.studio-tools/craft` ialah FilmCraft Web 0.21.0, AniCraft Windows x64 portable 0.3.0, dan EffectCraft Web 0.26.0. Gunakan ZIP resmi dan cocokkan SHA-256 dengan `SHA256SUMS.txt` pada rilis yang sama saat memasang ulang. Ekstrak masing-masing ke subfolder `filmcraft`, `anicraft`, dan `effectcraft`, lalu jalankan ulang Astrine. [FilmCraft](https://github.com/storytold/filmcraft/releases/tag/v0.21.0) · [AniCraft](https://github.com/storytold/anicraft/releases/tag/v0.3.0) · [EffectCraft](https://github.com/storytold/effectcraft/releases/tag/v0.26.0)

- **Teras** menampilkan durasi target, progres pekerjaan terakhir, paket ZIP proyek, dan unduhan MP4 bila tersedia. Paket ZIP membawa draf dan aset yang dipakai proyek. Impor membuat salinan baru.
- **API & Provider** memakai konfigurasi yang sama dengan Produksi lanjutan untuk model naskah, Pexels, dan WaveSpeed. Pilih OpenAI-kompatibel, Ollama, model lokal, atau ikuti provider Produksi lanjutan. Kunci tersimpan di konfigurasi server lokal. Centang opsi **Hapus kunci** untuk menghapus kunci yang tersimpan di konfigurasi lokal; variabel lingkungan tidak diubah.
- **Media AI** memakai kunci fal untuk Restyle gambar/video, Gambar ke Video, Motion Sync berbasis gambar karakter dan video referensi, serta Lip Sync berbasis klip presenter dan voice-over unggahan. Pekerjaan yang sedang diproses dapat dibatalkan lewat **Batalkan**. Pilih hasil di **Buka di Editor AI** untuk menyimpannya ke pustaka proyek. Gunakan keluaran Motion Sync sebagai sumber Lip Sync bila durasi dan resolusinya memenuhi batas model. [Motion Control](https://fal.ai/models/fal-ai/kling-video/v3/standard/motion-control/api) · [Lip Sync](https://fal.ai/models/fal-ai/kling-video/lipsync/audio-to-video/api)

- **Editor AI** menyatukan Agent, monitor, pustaka media, linimasa, dan inspector klip. Seret media ke V1 atau A1, geser bab, dan klik penggaris untuk memindahkan playhead. **Belah** membagi satu bab video di detik terdekat bila bab tersebut tidak memakai file audio terpisah. Inspector mengatur trim, durasi, tempo, fade, gain, warna, dan naskah. **Ekspor MP4** menampilkan hasil unduhan di ruang editor.
- Agent menyusun draf dari instruksi, media bernama atau berlabel, serta naskah PDF teks/DOCX/TXT/Markdown/Fountain. Kosongkan naskah sumber untuk mengedit bab yang sudah ada. Draf mendukung hingga 32 bab dan 48 aset per proyek. Perubahan tersimpan setelah **Terapkan draf**. Monitor memainkan urutan bab dan audio sumber. Voice-over sintetis dibuat pada saat ekspor.
- **Dokumen** membaca PDF dengan lapisan teks, DOCX, TXT, Markdown, dan Fountain hingga 20 MB. Edit hasil impor sebelum mengirimkannya ke Composer sebagai naskah atau brief. Untuk PDF pindai, tambahkan lapisan teks dengan OCR terlebih dahulu.
- **Editor linimasa** mengatur trim, kecepatan footage, crop atau letterbox, dan fade per bab. Aktifkan hasil Subtitle SRT untuk menyimpan subtitle dan menerapkan gaya cetak pada MP4. Tab **Produksi lanjutan** menyediakan pengaturan provider, stok, pengacakan, batch, dan encoder.
- **Live2D Video** membuat klip VTuber dari paket Live2D dengan narasi, sinkronisasi mulut, dan ekspresi pada parameter yang tersedia di rig.
- **Animasi 3D** menerima GLB, glTF, FBX, dan VRM. Atur sudut horizontal, sudut vertikal, dan jarak kamera di Monitor. Sudut pandang yang dipilih dipakai saat membuat MP4. Pratinjau memakai animasi pertama yang tertanam pada model, jika tersedia. Unggah folder paket agar jalur tekstur tetap utuh.
- **Talking head AI** menyimpan foto wajah dan badan dalam satu profil. MediaPipe mendeteksi posisi mulut di browser, lalu Studio menggerakkan area mulut berdasarkan energi narasi. Foto seluruh badan memerlukan wajah yang cukup jelas. Suara memakai Edge TTS. Pilih **Pakai di bab aktif** untuk memakai MP4 karakter dan audio bawaannya pada proyek.

Di Windows, pasang Node.js dan jalankan perintah ini satu kali untuk menyiapkan renderer karakter. Buka Chrome atau Edge, lalu biarkan halaman aktif saat kanvas direkam. Satu ekspor karakter berdurasi maksimal tiga menit.

~~~powershell
npm.cmd --prefix app/studio_client ci
npm.cmd --prefix app/studio_client run build
New-Item -ItemType Directory -Force .studio-tools/face
Invoke-WebRequest 'https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task' -OutFile '.studio-tools/face/face_landmarker.task'
~~~

Untuk Live2D, pasang **live2dcubismcore.min.js** dari SDK Web yang sesuai di **.studio-tools/live2d/**. Pilih **.model3.json** sebagai aset aktif dan sertakan **.moc3**, tekstur, dan file yang dirujuk manifest. [Cubism SDK for Web](https://www.live2d.com/en/sdk/download/web/) · [Struktur model Live2D](https://docs.live2d.com/en/cubism-sdk-manual/model-web/)

Salin **.studio.env.example** ke **.env** dan isi pengaturan yang diperlukan. Jalankan ulang Studio setelah mengubahnya.

| Fitur | Pengaturan |
| --- | --- |
| Naskah OpenAI atau endpoint yang kompatibel | Isi STUDIO_LLM_MODEL dan STUDIO_LLM_API_KEY. Untuk endpoint lain, isi juga STUDIO_LLM_BASE_URL. |
| Naskah melalui Ollama | Set STUDIO_LLM_PROVIDER=ollama, isi STUDIO_LLM_MODEL dengan nama model lokal, dan nyalakan Ollama. |
| Footage stok | Isi PEXELS_API_KEY, masukkan kata kunci pada bab, lalu centang opsi stok saat mengekspor video. Kredit footage disertakan pada ekspor. |
| Voice-over otomatis | Pilih suara perempuan atau laki-laki saat ekspor. Layanan Edge TTS memakai internet. |

Untuk menjalankan penulisan naskah tanpa API key, letakkan binary Windows dari llama.cpp beserta DLL-nya di **.studio-tools/llama**, dan tempatkan GGUF Qwen3-4B-Instruct-2507 Q4_K_M sebagai **.studio-tools/models/Qwen3-4B-Instruct-2507-Q4_K_M.gguf**. Pilihan lebih ringan yang juga dikenali adalah **Qwen2.5-1.5B-Instruct-Q4_K_M.gguf** dan **Qwen2.5-0.5B-Instruct-Q4_K_M.gguf**. Berkas yang ukurannya belum lengkap tidak dipakai, dan panel **Kesiapan Studio** menandai unduhan yang masih berjalan. Studio memuat model saat ada permintaan pertama. Model 4B memakai sekitar 2,5 GB ruang disk dan proses pemuatan berjalan di localhost yang terpisah dari browser. Model kuantisasi yang dipakai pada instalasi lokal berasal dari repositori berikut. [llama.cpp](https://github.com/ggml-org/llama.cpp/releases) · [Qwen3-4B-Instruct-2507 GGUF](https://huggingface.co/bartowski/Qwen_Qwen3-4B-Instruct-2507-GGUF)

Saat memilih AI atau voice-over daring, teks yang relevan dikirim ke penyedia yang dipilih. Unggahan lokal dan musik sintetis dapat digunakan tanpa layanan eksternal.

## Dasar rancangan

Studio memisahkan produksi menjadi dua lapis: engine **Produksi lanjutan** untuk naskah, suara, materi, musik, dan render, lalu lapisan Astrine Studio untuk proyek per bab, antrean, editor, dan karakter. Konektor LLM, Edge TTS, dan mesin revisi adegan memakai komponen MoneyPrinterTurbo (MIT, atribusi ada di `LICENSE-MoneyPrinterTurbo`) sebagai salah satu bagian dari aplikasi. Pemisahan per bab membuat naskah bisa ditinjau dulu dan memungkinkan ekspor satu komponen tanpa harus memulai render video. [MoneyPrinterTurbo](https://github.com/harry0703/MoneyPrinterTurbo)

Linimasa bab menempatkan naskah, arahan visual, dan rekaman dalam satu urutan produksi. Referensi dokumenter dan catatan uji dimasukkan secara manual. Studio memberikan teks catatan tersebut ke model ketika diminta menulis naskah. [Premiere Text-Based Editing](https://helpx.adobe.com/uk/premiere/desktop/edit-projects/edit-video-using-text-based-editing/edit-sequences-using-text-based-editing.html)

Studio menyiapkan media per bab dan memakai mesin FFmpeg lokal untuk merakitnya, mencampur audio, serta memakai ulang adegan yang hasilnya masih cocok. [FFmpeg concat](https://ffmpeg.org/faq.html#How-can-I-concatenate-video-files) · [FFmpeg amix](https://ffmpeg.org/ffmpeg-filters.html#amix)
