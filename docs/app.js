"use strict";

const $ = (id) => document.getElementById(id);
const STORAGE_KEY = "astrine.web.project.v1";
const ASPECTS = { portrait: "9:16", landscape: "16:9", square: "1:1" };
const ASPECT_NAMES = { portrait: "Vertikal", landscape: "Horizontal", square: "Persegi" };
const DEFAULT_ASPECT = "portrait";
const DEFAULT_FORMAT = "fyi";
const DEFAULT_SECONDS = 30;

const FORMATS = {
  documentary: {
    label: "Dokumenter",
    titles: ["Pembuka", "Latar dan konteks", "Bukti dan temuan", "Perspektif lain", "Penutup"],
    weights: [1, 3, 4, 3, 1],
  },
  fyi: {
    label: "FYI singkat",
    titles: ["Hook", "Fakta utama", "Penutup"],
    weights: [1, 4, 1],
  },
  explainer: {
    label: "Video penjelasan",
    titles: ["Pertanyaan pembuka", "Konsep utama", "Contoh langkah demi langkah", "Rangkuman"],
    weights: [1, 4, 3, 1],
  },
  talking: {
    label: "Talking head",
    titles: ["Hook", "Poin utama", "Contoh", "Penutup"],
    weights: [1, 4, 3, 1],
  },
  review: {
    label: "Review",
    titles: ["Pembuka", "Kriteria uji", "Pengalaman penggunaan", "Kelebihan dan kekurangan", "Kesimpulan"],
    weights: [1, 3, 4, 3, 1],
  },
  podcast: {
    label: "Podcast",
    titles: ["Pembuka", "Segmen pembawa acara", "Segmen tamu", "Diskusi", "Penutup"],
    weights: [1, 3, 3, 4, 1],
  },
  storytelling: {
    label: "Storytelling",
    titles: ["Pembuka", "Tokoh dan situasi", "Konflik", "Titik balik", "Penutup"],
    weights: [1, 3, 4, 3, 1],
  },
};

const OPENINGS = {
  documentary: (subject) => `Buka dengan gambar lebar dan suara lingkungan yang langsung memperkenalkan ${subject}. Beri satu kalimat yang menjelaskan mengapa cerita ini penting untuk diikuti sampai akhir.`,
  fyi: (subject) => `Mulai dengan pertanyaan atau fakta mengejutkan tentang ${subject}. Langsung sampaikan inti video dalam satu kalimat agar penonton bertahan sampai akhir.`,
  explainer: (subject) => `Mulai dengan pertanyaan sederhana yang sering ditanyakan tentang ${subject}. Sampaikan bahwa jawabannya akan dijelaskan langkah demi langkah.`,
  talking: (subject) => `Buka dengan hook singkat tentang ${subject} sambil menatap kamera. Sebutkan satu hal yang akan dipelajari penonton dari video ini.`,
  review: (subject) => `Perkenalkan ${subject} dan alasan video ini dibuat. Sebutkan secara singkat apa saja yang akan dinilai.`,
  podcast: (subject) => `Buka dengan sapaan hangat dan perkenalan topik ${subject}. Beri gambaran singkat percakapan yang akan berlangsung.`,
  storytelling: (subject) => `Mulai dari momen paling menarik dari cerita tentang ${subject}. Gantung penonton dengan satu detail yang membuat mereka ingin tahu kelanjutannya.`,
};

const MIDDLE_HINTS = {
  "Latar dan konteks": "Jelaskan latar penting di balik topik ini: siapa yang terlibat, di mana peristiwanya, dan mengapa topik ini relevan sekarang.",
  "Bukti dan temuan": "Sajikan bukti atau temuan utama. Mulai dari satu klaim, dukung dengan data atau contoh konkret, lalu jelaskan artinya bagi penonton.",
  "Perspektif lain": "Tampilkan sudut pandang yang berbeda atau keberatan yang sering muncul. Bandingkan dengan pendapat utama secara adil.",
  "Konsep utama": "Jelaskan konsep inti dengan bahasa sederhana. Gunakan analogi sehari-hari lalu kaitkan kembali dengan topik.",
  "Contoh langkah demi langkah": "Uraikan contoh nyata langkah demi langkah. Sebutkan satu langkah per kalimat agar mudah diikuti.",
  "Contoh": "Beri satu contoh konkret yang dekat dengan pengalaman penonton. Tunjukkan bagaimana konsep tadi bekerja dalam contoh tersebut.",
  "Poin utama": "Sampaikan poin utama secara langsung. Beri satu alasan atau bukti singkat untuk memperkuatnya.",
  "Kriteria uji": "Jelaskan kriteria penilaian yang dipakai. Sebutkan apa yang diuji dan bagaimana penilaian dilakukan.",
  "Pengalaman penggunaan": "Ceritakan pengalaman menggunakan objek yang diulas. Fokus pada kejadian nyata, bukan sekadar daftar spesifikasi.",
  "Kelebihan dan kekurangan": "Bahas kelebihan dan kekurangan secara seimbang. Sebutkan untuk siapa kelebihan itu paling terasa dan kapan kekurangannya mengganggu.",
  "Segmen pembawa acara": "Bawa pendengar masuk ke topik lewat cerita atau pengamatan pembawa acara. Siapkan pertanyaan untuk tamu.",
  "Segmen tamu": "Beri ruang kepada tamu untuk menjelaskan perspektifnya. Ajukan pertanyaan terbuka lalu dengarkan jawabannya.",
  "Diskusi": "Kembangkan percakapan dengan pertanyaan lanjutan dan contoh nyata. Pertemukan pandangan yang berbeda.",
  "Tokoh dan situasi": "Perkenalkan tokoh dan situasinya. Jelaskan apa yang diinginkan tokoh dan apa yang menghalanginya.",
  "Konflik": "Naikkan ketegangan dengan menunjukkan konflik atau rintangan. Jelaskan pilihan sulit yang dihadapi tokoh.",
  "Titik balik": "Tampilkan momen ketika keadaan berubah. Jelaskan keputusan atau kejadian yang mengubah arah cerita.",
};

const EXAMPLES = {
  short: {
    prompt: "Buat Short 25 detik tentang bagaimana gerhana bulan terjadi. Gunakan bahasa Indonesia untuk pelajar SMP. Jelaskan dengan analogi lampu sebagai Matahari, bola besar sebagai Bumi, dan bola kecil sebagai Bulan.",
    format: "fyi",
    seconds: 25,
    aspect: "portrait",
  },
  documentary: {
    prompt: "Buat dokumenter 5 menit tentang kehidupan warga di bantaran sungai kota dan perubahan yang mereka rasakan setelah sungai ditata ulang.",
    format: "documentary",
    seconds: 300,
    aspect: "landscape",
  },
  explainer: {
    prompt: "Buat video penjelasan 90 detik tentang cara kerja mesin kopi espresso, dari biji sampai cangkir, untuk penonton yang baru belajar membuat kopi.",
    format: "explainer",
    seconds: 90,
    aspect: "landscape",
  },
};

let project = null;
let active = 0;
let view = "prompt";
let toastTimer;

function uid() {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID().replaceAll("-", "");
  }
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 10);
}

function clampNumber(value, min, max, fallback) {
  const number = Number(value);
  if (!Number.isFinite(number)) return fallback;
  return Math.min(max, Math.max(min, Math.round(number)));
}

function clock(seconds) {
  const total = Math.max(0, Math.round(Number(seconds) || 0));
  const minutes = Math.floor(total / 60);
  const rest = total % 60;
  return `${String(minutes).padStart(2, "0")}:${String(rest).padStart(2, "0")}`;
}

function totalSeconds() {
  return project.chapters.reduce((sum, chapter) => sum + Math.max(0, Math.round(Number(chapter.seconds) || 0)), 0);
}

function wordCount() {
  return project.chapters.reduce((sum, chapter) => {
    const matches = String(chapter.script || "").trim().match(/\S+/g);
    return sum + (matches ? matches.length : 0);
  }, 0);
}

function capitalize(text) {
  return text ? text.charAt(0).toUpperCase() + text.slice(1) : text;
}

function slugify(text) {
  const slug = String(text || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60);
  return slug || "astrine-proyek";
}

function extractSubject(prompt) {
  const clean = String(prompt || "").replace(/\s+/g, " ").trim();
  if (!clean) return "topik ini";
  const match = clean.match(/(?:tentang|mengenai|soal)\s+(.+?)(?:[.!?\n]|$)/i);
  let subject = (match ? match[1] : clean.split(/[.!?\n]/)[0]).replace(/^[,;:\s]+|[,;:\s]+$/g, "").trim();
  if (subject.length > 90) subject = subject.slice(0, 87).replace(/\s+\S*$/, "") + "…";
  return subject || "topik ini";
}

function titleFromSubject(subject) {
  let base = String(subject || "").split(",")[0].replace(/^(bagaimana|cara|kenapa|mengapa|apa itu)\s+/i, "");
  if (base.length > 62) base = base.slice(0, 59).replace(/\s+\S*$/, "") + "…";
  return capitalize(base) || "Proyek tanpa judul";
}

function allocateDurations(weights, total) {
  const count = weights.length;
  const minEach = total >= count * 3 ? 2 : 1;
  const safeTotal = Math.max(total, count * minEach);
  const weightSum = weights.reduce((sum, weight) => sum + weight, 0);
  const result = weights.map((weight) => Math.max(minEach, Math.floor((safeTotal * weight) / weightSum)));
  let diff = safeTotal - result.reduce((sum, value) => sum + value, 0);
  const maxIndex = weights.indexOf(Math.max(...weights));
  result[maxIndex] = Math.max(minEach, result[maxIndex] + diff);
  let remaining = safeTotal - result.reduce((sum, value) => sum + value, 0);
  for (let offset = 0; remaining !== 0 && offset < count * 2; offset++) {
    const index = (maxIndex + offset) % count;
    if (remaining > 0) {
      result[index] += 1;
      remaining -= 1;
    } else if (result[index] > minEach) {
      result[index] -= 1;
      remaining += 1;
    }
  }
  return result;
}

function buildChapters(format, seconds, subject, aspect = DEFAULT_ASPECT) {
  const spec = FORMATS[format] || FORMATS[DEFAULT_FORMAT];
  const durations = allocateDurations(spec.weights, clampNumber(seconds, 10, 3600, DEFAULT_SECONDS));
  const lastIndex = spec.titles.length - 1;
  return spec.titles.map((title, index) => {
    let script;
    if (index === 0) {
      script = (OPENINGS[format] || OPENINGS.fyi)(subject);
    } else if (index === lastIndex) {
      script = `Tutup video dengan merangkum satu pesan utama tentang ${subject}. Akhiri dengan pertanyaan atau langkah kecil yang bisa langsung dicoba penonton.`;
    } else {
      const hint = MIDDLE_HINTS[title] || "Kembangkan satu poin utama, dukung dengan fakta atau contoh konkret, lalu hubungkan dengan bagian sebelumnya.";
      script = `Kembangkan bagian "${title}" untuk topik ${subject}. ${hint} Tutup dengan kalimat penghubung ke bagian berikutnya.`;
    }
    const visual = index === 0
      ? `Siapkan visual pembuka yang langsung mewakili topik. Sisakan ruang teks di ${aspect === "portrait" ? "bagian bawah" : "sisi kiri atau bawah"}.`
      : `Pilih gambar atau footage pendukung untuk "${title}". Gunakan gerakan kamera pelan dan sisakan ruang untuk teks di layar.`;
    return { id: uid(), title, seconds: durations[index], script, visual };
  });
}

function demoProject() {
  return {
    id: uid(),
    name: "Lampu dan bola: gerhana bulan",
    format: "fyi",
    aspect: "portrait",
    language: "id",
    brief: "Buat Short 30 detik tentang bagaimana gerhana bulan terjadi. Gunakan bahasa Indonesia untuk pelajar SMP. Jelaskan dengan analogi lampu sebagai Matahari, bola besar sebagai Bumi, dan bola kecil sebagai Bulan.",
    chapters: [
      {
        id: uid(),
        title: "Hook",
        seconds: 5,
        script: "Pernah melihat Bulan perlahan berubah menjadi merah? Itu gerhana bulan. Dalam 30 detik, kita akan memahami cara kerjanya dengan tiga benda sederhana: lampu, bola besar, dan bola kecil.",
        visual: "Bidikan Bulan penuh di langit malam, lalu potong cepat ke meja dengan lampu dan dua bola.",
      },
      {
        id: uid(),
        title: "Fakta utama",
        seconds: 18,
        script: "Bayangkan lampu di meja sebagai Matahari. Bola besar di depannya adalah Bumi, dan bola kecil yang mengelilinginya adalah Bulan. Gerhana bulan terjadi saat Bumi berada tepat di antara Matahari dan Bulan. Bumi menghalangi cahaya Matahari, lalu bayangannya jatuh ke permukaan Bulan. Karena Bumi jauh lebih besar, bayangannya cukup lebar untuk menutupi Bulan.",
        visual: "Animasi sederhana tiga benda: lampu menyala, bola besar menghalangi cahaya, dan bola kecil masuk ke bayangan. Beri label Matahari, Bumi, Bulan.",
      },
      {
        id: uid(),
        title: "Penutup",
        seconds: 7,
        script: "Jadi, gerhana bulan bukan sihir: ini sekadar bayangan Bumi yang jatuh ke Bulan saat ketiganya sejajar. Kapan kamu ingin melihat gerhana berikutnya?",
        visual: "Kembali ke bidikan Bulan, lalu muncul teks penutup. Sertakan ajakan mengikuti untuk melihat jadwal gerhana berikutnya.",
      },
    ],
    updatedAt: Date.now(),
  };
}

function normalizeProject(raw) {
  if (!raw || typeof raw !== "object") return null;
  const format = Object.prototype.hasOwnProperty.call(FORMATS, raw.format) ? raw.format : DEFAULT_FORMAT;
  const aspect = Object.prototype.hasOwnProperty.call(ASPECTS, raw.aspect) ? raw.aspect : DEFAULT_ASPECT;
  const rawChapters = Array.isArray(raw.chapters) ? raw.chapters : [];
  const chapters = rawChapters.slice(0, 120).map((chapter, index) => {
    const item = chapter && typeof chapter === "object" ? chapter : {};
    return {
      id: typeof item.id === "string" && item.id ? item.id.slice(0, 80) : uid(),
      title: typeof item.title === "string" ? item.title.slice(0, 180) : `Bab ${index + 1}`,
      seconds: clampNumber(item.seconds, 1, 1200, 10),
      script: typeof item.script === "string" ? item.script.slice(0, 20000) : "",
      visual: typeof item.visual === "string" ? item.visual.slice(0, 4000) : "",
    };
  });
  if (!chapters.length) return null;
  return {
    id: typeof raw.id === "string" && raw.id ? raw.id.slice(0, 80) : uid(),
    name: typeof raw.name === "string" && raw.name.trim() ? raw.name.slice(0, 180) : "Proyek tanpa judul",
    format,
    aspect,
    language: raw.language === "en" ? "en" : "id",
    brief: typeof raw.brief === "string" ? raw.brief.slice(0, 5000) : "",
    chapters,
    updatedAt: Number.isFinite(raw.updatedAt) ? raw.updatedAt : Date.now(),
  };
}

function loadProject() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const restored = normalizeProject(JSON.parse(raw));
      if (restored) return restored;
    }
  } catch {
    // Browser storage can be unavailable; the demo project still works in memory.
  }
  return demoProject();
}

function persist() {
  project.updatedAt = Date.now();
  let ok = true;
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(project));
  } catch {
    ok = false;
  }
  const tag = $("saved-tag");
  if (tag) tag.textContent = ok ? "Tersimpan di browser" : "Gagal menyimpan — unduh JSON";
  return ok;
}

function toast(message) {
  const node = $("toast");
  if (!node) return;
  node.textContent = message;
  node.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { node.hidden = true; }, 3800);
}

function showPromptError(message) {
  const node = $("prompt-error");
  node.textContent = message;
  node.hidden = !message;
}

/* Rendering */

function renderProjectMeta() {
  $("side-project-name").textContent = project.name.trim() || "Proyek tanpa judul";
  $("edit-name").value = project.name;
  $("edit-format").value = project.format;
  $("edit-aspect").value = project.aspect;
  $("edit-language").value = project.language;
  $("edit-brief").value = project.brief;
  $("edit-total").value = `${clock(totalSeconds())} · ${project.chapters.length} bab`;
}

function renderChapterEditor() {
  const chapter = project.chapters[active];
  if (!chapter) return;
  $("chapter-index").textContent = `Bab ${active + 1} dari ${project.chapters.length}`;
  $("chapter-title").value = chapter.title;
  $("chapter-seconds").value = chapter.seconds;
  $("chapter-script").value = chapter.script;
  $("chapter-visual").value = chapter.visual;
}

function renderTimeline() {
  const timeline = $("timeline");
  timeline.replaceChildren();
  project.chapters.forEach((chapter, index) => {
    const tab = document.createElement("button");
    tab.type = "button";
    tab.className = "chapter-tab";
    tab.setAttribute("aria-pressed", String(index === active));
    tab.title = chapter.title.trim() || `Bab ${index + 1}`;
    tab.style.flex = `${Math.max(1, Number(chapter.seconds) || 1)} 1 0`;
    const title = document.createElement("span");
    title.className = "tab-title";
    title.textContent = chapter.title.trim() || `Bab ${index + 1}`;
    const time = document.createElement("span");
    time.className = "tab-time";
    time.textContent = clock(chapter.seconds);
    tab.append(title, time);
    tab.addEventListener("click", () => selectChapter(index));
    timeline.append(tab);
  });
  $("timeline-summary").textContent = `${project.chapters.length} bab · ${clock(totalSeconds())} · ${ASPECTS[project.aspect]}`;
}

function renderPreview() {
  const chapter = project.chapters[active];
  if (!chapter) return;
  const count = project.chapters.length;
  $("preview-frame").dataset.aspect = project.aspect;
  $("preview-ratio-label").textContent = ASPECTS[project.aspect];
  $("preview-kicker").textContent = `BAB ${active + 1} DARI ${count} · ${clock(chapter.seconds)}`;
  $("preview-title").textContent = chapter.title.trim() || "Tanpa judul";
  $("preview-script").textContent = chapter.script.trim() || "Belum ada naskah untuk bab ini. Tulis di panel editor.";
  $("preview-position").textContent = `${active + 1} / ${count}`;
  $("prev-chapter").disabled = active === 0;
  $("next-chapter").disabled = active === count - 1;
  $("stat-chapters").textContent = String(count);
  $("stat-duration").textContent = clock(totalSeconds());
  $("stat-words").textContent = String(wordCount());
  $("stat-aspect").textContent = ASPECTS[project.aspect];
  $("edit-total").value = `${clock(totalSeconds())} · ${count} bab`;
}

function renderExport() {
  $("export-name").textContent = project.name.trim() || "Proyek tanpa judul";
  $("export-format").textContent = FORMATS[project.format].label;
  $("export-aspect").textContent = `${ASPECTS[project.aspect]} · ${ASPECT_NAMES[project.aspect]}`;
  $("export-duration").textContent = `${clock(totalSeconds())} (${totalSeconds()} detik)`;
  $("export-chapters").textContent = String(project.chapters.length);
  $("export-words").textContent = String(wordCount());
  const list = $("export-chapter-list");
  list.replaceChildren();
  project.chapters.forEach((chapter, index) => {
    const li = document.createElement("li");
    const number = document.createElement("span");
    number.className = "chapter-no";
    number.textContent = String(index + 1).padStart(2, "0");
    const name = document.createElement("span");
    name.className = "chapter-name";
    name.textContent = chapter.title.trim() || `Bab ${index + 1}`;
    const time = document.createElement("span");
    time.className = "chapter-time";
    time.textContent = clock(chapter.seconds);
    li.append(number, name, time);
    list.append(li);
  });
}

function renderAll() {
  $("side-project-name").textContent = project.name.trim() || "Proyek tanpa judul";
  renderProjectMeta();
  renderChapterEditor();
  renderTimeline();
  renderPreview();
  if (view === "export") renderExport();
}

function switchView(next) {
  const allowed = ["prompt", "editor", "export"];
  view = allowed.includes(next) ? next : "prompt";
  allowed.forEach((name) => { $(`view-${name}`).hidden = name !== view; });
  document.querySelectorAll(".mode-btn").forEach((button) => {
    button.setAttribute("aria-pressed", String(button.dataset.view === view));
  });
  if (view === "editor") {
    renderProjectMeta();
    renderChapterEditor();
    renderTimeline();
    renderPreview();
  } else if (view === "export") {
    renderExport();
  }
}

function selectChapter(index) {
  if (index < 0 || index >= project.chapters.length) return;
  active = index;
  renderChapterEditor();
  renderTimeline();
  renderPreview();
}

/* Project actions */

function startNewProject() {
  switchView("prompt");
  $("prompt-text").value = "";
  $("prompt-format").value = DEFAULT_FORMAT;
  $("prompt-seconds").value = String(DEFAULT_SECONDS);
  $("prompt-aspect").value = DEFAULT_ASPECT;
  showPromptError("");
  $("prompt-text").focus();
  toast("Tulis ide video lalu klik Buat kerangka proyek.");
}

function addChapter() {
  const insertAt = active + 1;
  project.chapters.splice(insertAt, 0, {
    id: uid(),
    title: "Bab baru",
    seconds: 10,
    script: "",
    visual: "",
  });
  active = insertAt;
  persist();
  renderChapterEditor();
  renderTimeline();
  renderPreview();
  $("chapter-title").focus();
  $("chapter-title").select();
  toast("Bab baru ditambahkan setelah bab terpilih.");
}

function deleteChapter() {
  if (project.chapters.length <= 1) {
    toast("Minimal harus ada satu bab dalam proyek.");
    return;
  }
  project.chapters.splice(active, 1);
  active = Math.min(active, project.chapters.length - 1);
  persist();
  renderChapterEditor();
  renderTimeline();
  renderPreview();
  toast("Bab dihapus.");
}

function moveChapter(direction) {
  const target = active + direction;
  if (target < 0 || target >= project.chapters.length) {
    toast(direction < 0 ? "Bab ini sudah berada di urutan paling awal." : "Bab ini sudah berada di urutan paling akhir.");
    return;
  }
  const [chapter] = project.chapters.splice(active, 1);
  project.chapters.splice(target, 0, chapter);
  active = target;
  persist();
  renderChapterEditor();
  renderTimeline();
  renderPreview();
}

/* Prompt generation */

function applyExample(key) {
  const example = EXAMPLES[key];
  if (!example) return;
  $("prompt-text").value = example.prompt;
  $("prompt-format").value = example.format;
  $("prompt-seconds").value = String(example.seconds);
  $("prompt-aspect").value = example.aspect;
  showPromptError("");
  $("prompt-text").focus();
}

function submitPrompt(event) {
  event.preventDefault();
  const text = $("prompt-text").value.trim();
  if (text.length < 8) {
    showPromptError("Tulis ide video minimal 8 karakter, atau pilih salah satu contoh di atas.");
    $("prompt-text").focus();
    return;
  }
  showPromptError("");
  const format = Object.prototype.hasOwnProperty.call(FORMATS, $("prompt-format").value) ? $("prompt-format").value : DEFAULT_FORMAT;
  const aspect = Object.prototype.hasOwnProperty.call(ASPECTS, $("prompt-aspect").value) ? $("prompt-aspect").value : DEFAULT_ASPECT;
  const seconds = clampNumber($("prompt-seconds").value, 10, 3600, DEFAULT_SECONDS);
  $("prompt-seconds").value = String(seconds);
  const subject = extractSubject(text);
  const title = titleFromSubject(subject);
  project = {
    id: uid(),
    name: title,
    format,
    aspect,
    language: "id",
    brief: text,
    chapters: buildChapters(format, seconds, subject, aspect),
    updatedAt: Date.now(),
  };
  active = 0;
  persist();
  renderAll();
  switchView("editor");
  toast("Kerangka proyek dibuat di browser. Sunting bab, lalu buka Ekspor proyek untuk mengunduh naskah.");
}

/* Exports */

function buildScriptMarkdown() {
  const total = totalSeconds();
  const lines = [
    `# ${project.name.trim() || "Proyek tanpa judul"}`,
    "",
    project.brief.trim() ? `> ${project.brief.trim().replace(/\n+/g, "\n> ")}` : "> Belum ada brief proyek.",
    "",
    `- Format: ${FORMATS[project.format].label}`,
    `- Rasio: ${ASPECTS[project.aspect]} (${ASPECT_NAMES[project.aspect]})`,
    `- Bahasa: ${project.language === "en" ? "Inggris" : "Indonesia"}`,
    `- Total durasi: ${clock(total)} (${total} detik, ${project.chapters.length} bab)`,
    "",
  ];
  project.chapters.forEach((chapter, index) => {
    lines.push(`## ${index + 1}. ${chapter.title.trim() || `Bab ${index + 1}`} (${clock(chapter.seconds)})`, "");
    lines.push(chapter.script.trim() || "_Belum ada naskah._", "");
    if (chapter.visual.trim()) lines.push(`**Arahan visual:** ${chapter.visual.trim()}`, "");
  });
  return lines.join("\n").trim() + "\n";
}

function buildStoryboardMarkdown() {
  const total = totalSeconds();
  const lines = [
    `# Storyboard — ${project.name.trim() || "Proyek tanpa judul"}`,
    "",
    project.brief.trim() ? `Brief: ${project.brief.trim().replace(/\n+/g, " ")}` : "Brief: —",
    "",
    `Format: ${FORMATS[project.format].label} · Rasio: ${ASPECTS[project.aspect]} · Total: ${clock(total)} · ${project.chapters.length} bab`,
    "",
    "| No | Bab | Durasi | Arahan visual |",
    "| --- | --- | --- | --- |",
  ];
  const cell = (value) => String(value || "—").replace(/\|/g, "\\|").replace(/\s*\n+\s*/g, " ").trim() || "—";
  project.chapters.forEach((chapter, index) => {
    lines.push(`| ${index + 1} | ${cell(chapter.title || `Bab ${index + 1}`)} | ${clock(chapter.seconds)} | ${cell(chapter.visual)} |`);
  });
  lines.push("", "## Naskah per bab", "");
  project.chapters.forEach((chapter, index) => {
    lines.push(`### ${index + 1}. ${chapter.title.trim() || `Bab ${index + 1}`} (${clock(chapter.seconds)})`, "");
    lines.push(chapter.script.trim() || "_Belum ada naskah._", "");
  });
  return lines.join("\n").trim() + "\n";
}

function buildPlainScript() {
  const lines = [
    project.name.trim() || "Proyek tanpa judul",
    `${FORMATS[project.format].label} · ${ASPECTS[project.aspect]} · ${clock(totalSeconds())}`,
    "",
  ];
  project.chapters.forEach((chapter, index) => {
    lines.push(`${index + 1}. ${chapter.title.trim() || `Bab ${index + 1}`} (${clock(chapter.seconds)})`);
    lines.push(chapter.script.trim() || "(belum ada naskah)", "");
  });
  return lines.join("\n").trim() + "\n";
}

function buildProjectExport() {
  const total = totalSeconds();
  return {
    name: project.name,
    format: project.format,
    brief: project.brief,
    sources: "",
    language: project.language,
    minutes: Math.max(1, Math.round(total / 60)),
    duration_seconds: total,
    aspect: project.aspect,
    chapters: project.chapters.map((chapter) => ({
      id: chapter.id,
      title: chapter.title,
      seconds: chapter.seconds,
      script: chapter.script,
      visual: chapter.visual,
      stock: "",
      footage: null,
      audio: null,
    })),
    bgm: null,
  };
}

function downloadFile(filename, content, mime) {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

async function copyText(text) {
  if (navigator.clipboard && window.isSecureContext) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      // Fall through to the legacy copy path.
    }
  }
  const area = document.createElement("textarea");
  area.value = text;
  area.setAttribute("readonly", "");
  area.style.position = "fixed";
  area.style.top = "0";
  area.style.left = "-9999px";
  document.body.append(area);
  area.select();
  let ok = false;
  try {
    ok = document.execCommand("copy");
  } catch {
    ok = false;
  }
  area.remove();
  return ok;
}

function exportBaseName() {
  return slugify(project.name);
}

async function importProjectFile(event) {
  const input = event.target;
  const file = input.files && input.files[0];
  input.value = "";
  if (!file) return;
  if (file.size > 1_000_000) {
    toast("Berkas terlalu besar. Gunakan JSON cadangan proyek dari halaman ini (maksimal 1 MB).");
    return;
  }
  try {
    const parsed = JSON.parse(await file.text());
    const restored = normalizeProject(parsed);
    if (!restored) throw new Error("Struktur proyek tidak dikenali.");
    project = restored;
    active = 0;
    persist();
    renderAll();
    switchView("editor");
    toast("Proyek JSON berhasil diimpor.");
  } catch {
    toast("Gagal mengimpor. Pastikan berkas JSON berasal dari ekspor proyek halaman ini.");
  }
}

async function checkLocalStudio() {
  const status = $("local-status");
  const button = $("check-local");
  button.disabled = true;
  status.textContent = "Memeriksa Studio lokal…";
  let reachable = false;
  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 2600);
    await fetch("http://127.0.0.1:18765/api/health", { mode: "no-cors", cache: "no-store", signal: controller.signal });
    clearTimeout(timeout);
    reachable = true;
  } catch {
    reachable = false;
  }
  button.disabled = false;
  status.textContent = reachable
    ? "Studio lokal merespons. Klik Buka Studio lokal untuk masuk."
    : "Tidak dapat diverifikasi dari halaman ini. Coba buka http://127.0.0.1:18765/ langsung setelah start-studio.bat dijalankan.";
}

/* Events */

function bindEvents() {
  document.querySelectorAll(".mode-btn").forEach((button) => {
    button.addEventListener("click", () => switchView(button.dataset.view));
  });

  $("prompt-form").addEventListener("submit", submitPrompt);
  $("prompt-text").addEventListener("input", () => showPromptError(""));
  document.querySelectorAll("[data-example]").forEach((button) => {
    button.addEventListener("click", () => applyExample(button.dataset.example));
  });
  $("prompt-new-project").addEventListener("click", startNewProject);
  $("editor-new-project").addEventListener("click", startNewProject);
  $("check-local").addEventListener("click", checkLocalStudio);

  $("edit-name").addEventListener("input", (event) => {
    project.name = event.target.value.slice(0, 180);
    $("side-project-name").textContent = project.name.trim() || "Proyek tanpa judul";
    persist();
  });
  $("edit-format").addEventListener("change", (event) => {
    project.format = Object.prototype.hasOwnProperty.call(FORMATS, event.target.value) ? event.target.value : DEFAULT_FORMAT;
    persist();
  });
  $("edit-aspect").addEventListener("change", (event) => {
    project.aspect = Object.prototype.hasOwnProperty.call(ASPECTS, event.target.value) ? event.target.value : DEFAULT_ASPECT;
    persist();
    renderTimeline();
    renderPreview();
  });
  $("edit-language").addEventListener("change", (event) => {
    project.language = event.target.value === "en" ? "en" : "id";
    persist();
  });
  $("edit-brief").addEventListener("input", (event) => {
    project.brief = event.target.value.slice(0, 5000);
    persist();
  });

  $("chapter-title").addEventListener("input", (event) => {
    const chapter = project.chapters[active];
    if (!chapter) return;
    chapter.title = event.target.value.slice(0, 180);
    renderTimeline();
    renderPreview();
    persist();
  });
  $("chapter-seconds").addEventListener("input", (event) => {
    const chapter = project.chapters[active];
    if (!chapter) return;
    const value = Number(event.target.value);
    if (!Number.isFinite(value) || value < 1) return;
    chapter.seconds = Math.min(1200, Math.round(value));
    renderTimeline();
    renderPreview();
    persist();
  });
  $("chapter-seconds").addEventListener("change", (event) => {
    const chapter = project.chapters[active];
    if (!chapter) return;
    chapter.seconds = clampNumber(chapter.seconds, 1, 1200, 10);
    event.target.value = chapter.seconds;
    renderTimeline();
    renderPreview();
    persist();
  });
  $("chapter-script").addEventListener("input", (event) => {
    const chapter = project.chapters[active];
    if (!chapter) return;
    chapter.script = event.target.value.slice(0, 20000);
    renderPreview();
    persist();
  });
  $("chapter-visual").addEventListener("input", (event) => {
    const chapter = project.chapters[active];
    if (!chapter) return;
    chapter.visual = event.target.value.slice(0, 4000);
    persist();
  });

  $("add-chapter").addEventListener("click", addChapter);
  $("delete-chapter").addEventListener("click", deleteChapter);
  $("move-left").addEventListener("click", () => moveChapter(-1));
  $("move-right").addEventListener("click", () => moveChapter(1));
  $("prev-chapter").addEventListener("click", () => selectChapter(active - 1));
  $("next-chapter").addEventListener("click", () => selectChapter(active + 1));
  $("to-export").addEventListener("click", () => switchView("export"));
  $("back-to-editor").addEventListener("click", () => switchView("editor"));
  $("import-json").addEventListener("click", () => $("import-file").click());
  $("import-file").addEventListener("change", importProjectFile);

  $("download-script").addEventListener("click", () => {
    downloadFile(`${exportBaseName()}-naskah.md`, buildScriptMarkdown(), "text/markdown;charset=utf-8");
    toast("Naskah Markdown diunduh.");
  });
  $("download-storyboard").addEventListener("click", () => {
    downloadFile(`${exportBaseName()}-storyboard.md`, buildStoryboardMarkdown(), "text/markdown;charset=utf-8");
    toast("Storyboard Markdown diunduh.");
  });
  $("download-json").addEventListener("click", () => {
    downloadFile(`${exportBaseName()}-proyek.json`, JSON.stringify(buildProjectExport(), null, 2) + "\n", "application/json;charset=utf-8");
    toast("Cadangan proyek JSON diunduh.");
  });
  $("copy-script").addEventListener("click", async () => {
    const ok = await copyText(buildPlainScript());
    toast(ok ? "Naskah disalin ke papan klip." : "Gagal menyalin otomatis. Buka naskah lalu salin manual.");
  });

  document.querySelectorAll("[data-copy]").forEach((button) => {
    button.addEventListener("click", async () => {
      const target = $(button.dataset.copy);
      if (!target) return;
      const ok = await copyText(target.innerText || target.textContent);
      if (ok) {
        const original = button.textContent;
        button.textContent = "Tersalin";
        toast("Perintah disalin ke papan klip.");
        setTimeout(() => { button.textContent = original; }, 1700);
      } else {
        toast("Gagal menyalin otomatis. Pilih teks perintah lalu salin manual.");
      }
    });
  });
}

function init() {
  project = loadProject();
  active = 0;
  bindEvents();
  renderAll();
  switchView("prompt");
  persist();
}

init();
