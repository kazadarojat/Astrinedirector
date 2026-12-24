"use strict";

const $ = (id) => document.getElementById(id);
const element = (tag, text, className) => {
  const node = document.createElement(tag);
  if (text !== undefined) node.textContent = text;
  if (className) node.className = className;
  return node;
};
const formatNames = {
  documentary: ["Pembuka", "Latar dan konteks", "Bukti dan temuan", "Perspektif lain", "Penutup"],
  talking: ["Hook", "Poin utama", "Contoh", "Penutup"],
  review: ["Pembuka", "Kriteria uji", "Pengalaman penggunaan", "Kelebihan dan kekurangan", "Kesimpulan"],
  explainer: ["Pertanyaan pembuka", "Konsep utama", "Contoh langkah demi langkah", "Rangkuman"],
  fyi: ["Hook", "Fakta utama", "Penutup"],
  podcast: ["Pembuka", "Segmen pembawa acara", "Segmen tamu", "Diskusi", "Penutup"],
  storytelling: ["Pembuka", "Tokoh dan situasi", "Konflik", "Titik balik", "Penutup"],
};
const aspects = {landscape: "16:9", portrait: "9:16", square: "1:1"};
const headers = {"Content-Type": "application/json"};
const prefs = "astrine-studio:";
let project;
let projectId;
let active = 0;
let saveTimer;
let saveQueue = Promise.resolve();
let generation = 0;
let capabilities = {};
let running = false;
let preparingJob = false;
let uploadCount = 0;
let resultVideo = "";
let promptBusy = false;
let promptJob;
let promptSource = "idea";
let composerFiles = [];
let elementPreview;
let extractingHomeScript = false;
const composerFields = ["format", "language", "aspect", "voice", "caption", "seconds", "footage"];
const visualFile = /\.(mp4|mov|mkv|webm|png|jpe?g|webp)$/i;
const promptExample = "Buat Short 25 detik tentang bagaimana gerhana bulan terjadi. Gunakan bahasa Indonesia untuk pelajar SMP. Jelaskan dengan analogi lampu sebagai Matahari, bola besar sebagai Bumi, dan bola kecil sebagai Bulan.";

async function api(url, options) {
  const response = await fetch(url, options);
  let data;
  try { data = await response.json(); } catch { data = {}; }
  if (!response.ok) {
    const detail = Array.isArray(data.detail) ? data.detail[0]?.msg : data.detail;
    throw new Error(detail || "Permintaan ke Studio gagal (" + response.status + ").");
  }
  return data;
}

function report(message) {
  $("notice").textContent = message;
  $("notice").hidden = !message;
}

function makeChapter(title, seconds) {
  return {id: crypto.randomUUID(), title, seconds, script: "", visual: "", stock: "", footage: null, audio: null};
}

function makeStructure(format, minutes) {
  const titles = formatNames[format];
  const weights = titles.length === 5 ? [1, 3, 4, 3, 1] : titles.length === 3 ? [1, 4, 1] : [1, 4, 3, 1];
  const total = weights.reduce((sum, weight) => sum + weight, 0);
  let remaining = minutes * 60;
  const chapters = [];
  titles.forEach((title, index) => {
    const share = index === titles.length - 1 ? remaining : Math.floor(minutes * 60 * weights[index] / total);
    remaining -= share;
    for (let part = 1, left = share; left > 0; part++) {
      const seconds = Math.min(600, left);
      chapters.push(makeChapter(title + (part > 1 ? " · " + part : ""), seconds));
      left -= seconds;
    }
  });
  return chapters;
}

function newDraft(demo = false) {
  const draft = {
    name: "", format: "documentary", brief: "", sources: "", language: "id",
    minutes: 10, aspect: "landscape", chapters: makeStructure("documentary", 10), bgm: null,
  };
  if (demo) {
    draft.name = "Sungai di tengah kota";
    draft.minutes = 1;
    draft.brief = "Dokumenter observasional tentang hubungan warga dengan sungai perkotaan.";
    draft.chapters = [
      {...makeChapter("Dari atas jembatan", 8),
        script: "Dari atas jembatan, sungai terlihat seperti garis yang membelah kota. Dari tepinya, kita bisa melihat apa saja yang ikut mengalir bersama air.",
        visual: "Buka dengan gambar lebar dari jembatan. Potong ke arus di antara batu.",
        stock: "urban river aerial"},
      {...makeChapter("Hidup di tepi air", 14),
        script: "Ada orang yang setiap hari melewati tepi sungai ini. Ada yang berhenti untuk memancing, ada yang hanya mencari jalan pulang. Dari kebiasaan mereka, kita bisa mulai membaca hubungan kota dengan air.",
        visual: "Rekam aktivitas warga dari tepi sungai. Sisakan beberapa detik untuk suara lingkungan.",
        stock: "people riverside city"},
      {...makeChapter("Aliran berikutnya", 8),
        script: "Sungai akan terus mengalir saat kita meninggalkan tempat ini. Yang bisa berubah adalah bagaimana kita memperhatikan dan merawatnya.",
        visual: "Tutup dengan aliran air menjauh dari kamera.",
        stock: "river flow close up"},
    ];
  }
  return draft;
}

function path() {
  return "/api/projects/" + projectId;
}

function formatTime(seconds) {
  return String(Math.floor(seconds / 60)).padStart(2, "0") + ":" + String(Math.floor(seconds) % 60).padStart(2, "0");
}

function flushSave() {
  clearTimeout(saveTimer);
  saveTimer = undefined;
  if (!project) return Promise.resolve();
  const url = path();
  const body = JSON.stringify(project);
  const savingId = projectId;
  $("save-status").textContent = "Menyimpan…";
  const saving = saveQueue.then(() => api(url, {method: "PUT", headers, body}));
  saveQueue = saving.catch(() => {});
  return saving.then(() => {
    if (savingId === projectId) {
      $("save-status").textContent = "Tersimpan lokal";
      if ($("projects").selectedOptions[0]?.value === projectId) {
        $("projects").selectedOptions[0].textContent = project.name || "Proyek tanpa judul";
      }
    }
  }).catch((error) => {
    if (savingId === projectId) $("save-status").textContent = "Gagal menyimpan";
    throw error;
  });
}

function changed() {
  $("save-status").textContent = "Perubahan belum tersimpan";
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => flushSave().catch((error) => report(error.message)), 420);
}

async function loadLibrary() {
  const entries = await api("/api/projects");
  $("projects").replaceChildren();
  for (const item of entries) {
    const option = element("option", item.name || "Proyek tanpa judul");
    option.value = item.id;
    $("projects").append(option);
  }
  $("projects").value = projectId;
  return entries;
}

async function switchProject(id, demo = false) {
  if (project) await flushSave();
  if (id && id === projectId) return;
  const draft = id ? await api("/api/projects/" + id) : newDraft(demo);
  generation++;
  active = 0;
  running = false;
  resultVideo = "";
  projectId = id || crypto.randomUUID().replaceAll("-", "");
  project = draft;
  localStorage.setItem(prefs + "project", projectId);
  if (!id) await flushSave();
  await loadLibrary();
  report("");
  clearResults();
  renderProject();
  const job = localStorage.getItem(prefs + projectId);
  if (job) watch(job, generation);
  else if (id) {
    const version = generation;
    const latest = await api(path() + "/jobs/latest");
    if (latest && version === generation && latest.action !== "write") {
      watch(JSON.stringify({jobId: latest.id, action: latest.action}), version);
    }
  }
}

function renderProject() {
  for (const field of ["name", "format", "minutes", "language", "aspect", "brief", "sources"]) {
    $("project-" + field).value = project[field];
  }
  renderChapter();
  renderExport();
  if (!$("agent-workspace").hidden) renderEditAgent();
}

function renderTimeline() {
  const timeline = $("timeline");
  timeline.replaceChildren();
  let offset = 0;
  project.chapters.forEach((chapter, index) => {
    const tab = element("button", undefined, "chapter-tab");
    tab.type = "button";
    tab.setAttribute("aria-pressed", String(index === active));
    tab.append(element("span", formatTime(offset), "time"),
      element("span", chapter.title || "Bab tanpa judul", "tab-title"));
    tab.title = chapter.title;
    tab.onclick = () => {
      active = index;
      resultVideo = "";
      renderChapter();
      timeline.children[index].focus();
    };
    timeline.append(tab);
    offset += chapter.seconds;
  });
  $("timeline-summary").textContent = project.chapters.length + " bab · " + formatTime(offset) +
    " direncanakan / " + formatTime(project.minutes * 60) + " target";
  $("chapter-up").disabled = active === 0;
  $("chapter-down").disabled = active === project.chapters.length - 1;
  $("remove-chapter").disabled = project.chapters.length === 1;
  $("add-chapter").disabled = project.chapters.length >= 100;
  renderTracks();
}

function renderWordCount() {
  const chapter = project.chapters[active];
  const count = chapter.script.trim() ? chapter.script.trim().split(/\s+/).length : 0;
  $("word-count").textContent = count.toLocaleString("id-ID") + " kata · target sekitar " +
    Math.round(chapter.seconds * 2.1).toLocaleString("id-ID") + " kata";
}

function renderAsset(id, row, field, isChapter) {
  const container = $(id);
  container.replaceChildren();
  if (!row[field]) return;
  const remove = element("button", "Lepas", "quiet");
  remove.type = "button";
  remove.setAttribute("aria-label", "Lepas " + row[field].name);
  remove.onclick = () => {
    row[field] = null;
    changed();
    if (isChapter) renderChapter();
    else renderExport();
  };
  const title = element("span", row[field].name);
  title.title = row[field].name;
  container.append(title, remove);
}

function renderChapter() {
  const chapter = project.chapters[active];
  for (const field of ["title", "seconds", "script", "visual", "stock"]) {
    $("chapter-" + field).value = chapter[field];
  }
  for (const [field, value] of Object.entries(clipDefaults)) $("chapter-" + field).value = chapter[field] ?? value ?? "";
  renderTimeline();
  renderWordCount();
  renderAsset("footage-file", chapter, "footage", true);
  renderAsset("audio-file", chapter, "audio", true);
  renderPreview();
}

function renderPreview() {
  const chapter = project.chapters[active];
  $("preview-ratio").textContent = aspects[project.aspect];
  const panel = $("preview");
  panel.dataset.aspect = project.aspect;
  panel.replaceChildren();
  $("timeline-scrub").hidden = true;
  if (resultVideo || chapter.footage) {
    const asset = chapter.footage;
    const url = resultVideo || (path() + "/assets/" + asset.id + "?name=" + encodeURIComponent(asset.name));
    const isImage = !resultVideo && /\.(jpe?g|png|webp)$/i.test(asset.name);
    const media = element(isImage ? "img" : "video");
    if (isImage) media.alt = "Gambar untuk " + chapter.title;
    else {
      media.controls = true;
      media.playsInline = true;
      media.preload = "metadata";
      if (!resultVideo) {
        media.onloadedmetadata = () => {
          media.currentTime = Math.min(chapter.trim_start || 0, media.duration);
          media.playbackRate = chapter.speed || 1;
        };
        media.ontimeupdate = () => {
          if (chapter.trim_end && media.currentTime >= chapter.trim_end && !media.paused) media.pause();
        };
        media.onplay = () => {
          if (media.currentTime < (chapter.trim_start || 0) ||
              (chapter.trim_end && media.currentTime >= chapter.trim_end)) media.currentTime = chapter.trim_start || 0;
        };
      }
    }
    if (!resultVideo) media.style.objectFit = chapter.fit === "contain" ? "contain" : "cover";
    media.src = url;
    panel.append(media);
    if (!isImage) bindPlayhead(media, resultVideo ? null : chapter);
    $("preview-label").textContent = resultVideo ? "Hasil render video" : "Footage bab terpilih";
  } else {
    const card = element("div", undefined, "preview-card");
    card.append(element("span", undefined, "frame-mark"),
      element("strong", chapter.title || "Bab tanpa judul"),
      element("span", formatTime(chapter.seconds), "time"));
    panel.append(card);
    $("preview-label").textContent = chapter.motif ?
      "Bab ini memakai motion graphics saat dirender. Unggah footage untuk menggantinya." :
      "Kartu judul bab. Unggah footage untuk menggantinya.";
  }
}

function selectedOutputs() {
  return [...$("outputs").querySelectorAll("input:checked")].map((input) => input.value);
}

function renderExport() {
  const outputs = selectedOutputs();
  const video = outputs.includes("video");
  const music = outputs.includes("music") || (video && $("mix").checked);
  $("voice-settings").hidden = !(video || outputs.includes("audio") || outputs.includes("subtitle"));
  $("mix-field").hidden = !video;
  $("music-settings").hidden = !music;
  $("music-upload").hidden = $("mood").value !== "upload";
  $("stocks").hidden = !video;
  $("stock").disabled = !capabilities.stock;
  $("stock-hint").lastElementChild.textContent = capabilities.stock ? "" : " · Isi PEXELS_API_KEY untuk mengaktifkan.";
  $("ai-hint").textContent = capabilities.ai ? "Naskah AI bisa diedit sebelum diekspor." :
    "AI belum terhubung. Isi pengaturan model di .env, atau tulis naskah di sini.";
  const needsRender = video || music || outputs.includes("audio") ||
    (outputs.includes("subtitle") && $("voice").value !== "none");
  $("render-hint").hidden = !needsRender || capabilities.render;
  $("render-hint").textContent = "Pasang FFmpeg dan FFprobe untuk ekspor media.";
  $("export").disabled = running || uploadCount > 0 || !outputs.length || (needsRender && !capabilities.render);
  $("write-all").disabled = running || !capabilities.ai;
  $("write-chapter").disabled = running || !capabilities.ai;
  renderAsset("bgm-file", project, "bgm", false);
  if (!$("agent-workspace").hidden) renderAgentControls();
}

async function upload(input, row, field, isChapter) {
  const file = input.files[0];
  if (!file) return;
  const url = path();
  const id = crypto.randomUUID();
  input.disabled = true;
  uploadCount++;
  renderExport();
  $("save-status").textContent = "Mengunggah…";
  report("");
  try {
    await flushSave();
    const asset = await api(url + "/assets/" + id + "?name=" + encodeURIComponent(file.name),
      {method: "PUT", headers: {"Content-Type": "application/octet-stream"}, body: file});
    if (path() !== url) return;
    const previous = row[field];
    row[field] = asset;
    try { await flushSave(); } catch (error) {
      row[field] = previous;
      throw error;
    }
    if (isChapter) renderChapter();
  } finally {
    input.value = "";
    input.disabled = false;
    uploadCount--;
    renderExport();
  }
}

function assignPreset(preset) {
  const values = {script: ["script"], music: ["music"],
    complete: ["script", "storyboard", "subtitle", "music", "video"]}[preset];
  for (const input of $("outputs").querySelectorAll("input")) input.checked = values.includes(input.value);
  $("mix").checked = preset === "complete";
  if (preset === "complete") {
    $("voice").value = project.format === "talking" || project.format === "review" ? "recorded" : "none";
  }
  renderExport();
}

function clearResults() {
  if (typeof cutExportMessage === "function") cutExportMessage("");
  $("job-progress").hidden = true;
  $("result-empty").hidden = false;
  $("result-empty").textContent = "File siap unduh akan muncul di sini.";
  $("result-files").replaceChildren();
  $("result-notes").replaceChildren();
}

async function submit(action, chapterOnly = false) {
  if (running || preparingJob) return;
  const chapter = chapterOnly ? project.chapters[active].id : null;
  if (action === "write" && project.chapters.some((row) => (!chapter || row.id === chapter) && row.script.trim()) &&
    !window.confirm("Ganti naskah yang sudah ada pada bab yang dipilih?")) return;
  const url = path();
  const version = generation;
  const started = Object.fromEntries(project.chapters.map((row) => [row.id, row.script]));
  preparingJob = true;
  report("");
  try {
    await flushSave();
    const result = await api(url + "/jobs", {method: "POST", headers, body: JSON.stringify({
      action, chapter, outputs: selectedOutputs(), voice: $("voice").value, mood: $("mood").value,
      stock: $("stock").checked, mix: $("mix").checked,
      ...editingOptions(),
    })});
    const id = url.split("/").at(-1);
    localStorage.setItem(prefs + id, JSON.stringify({jobId: result.id, action}));
    if (version !== generation) return;
    clearResults();
    await watch(localStorage.getItem(prefs + id), version, started);
  } finally {
    preparingJob = false;
  }
}

async function watch(saved, version, initialScripts) {
  const {jobId, action} = JSON.parse(saved);
  const url = path() + "/jobs/" + jobId;
  const id = projectId;
  running = true;
  renderExport();
  $("result-empty").hidden = true;
  let result;
  try {
    while (version === generation) {
      result = await api(url);
      if (version !== generation || result.state !== "running") break;
      $("job-progress").hidden = false;
      $("job-progress").querySelector("p").textContent = result.stage + " · " + result.progress + "%";
      $("job-progress").querySelector("progress").value = result.progress;
      if (typeof cutExportMessage === "function") cutExportMessage(result.stage + " · " + result.progress + "%");
      await new Promise((resolve) => setTimeout(resolve, 800));
    }
    if (version !== generation) return;
    $("job-progress").hidden = true;
    if (result.state === "failed") throw new Error(result.error);
    if (result.state === "cancelled") throw new Error("Pekerjaan dibatalkan.");
    if (action === "write") {
      let changes = 0;
      if (initialScripts || window.confirm("Terapkan naskah AI yang selesai dibuat ke proyek ini?")) {
        for (const update of result.chapters) {
          const row = project.chapters.find((item) => item.id === update.id);
          if (row && (!initialScripts || row.script === initialScripts[update.id])) {
            row.script = update.script;
            changes++;
          }
        }
        await flushSave();
        renderChapter();
      }
      localStorage.removeItem(prefs + id);
      $("result-empty").hidden = false;
      $("result-empty").textContent = changes + " bab diperbarui. Naskah yang diedit selama proses tetap tersimpan.";
      return;
    }
    displayResults(result, url);
  } catch (error) {
    if (version === generation) {
      $("job-progress").hidden = true;
      $("result-empty").hidden = false;
      $("result-empty").textContent = error.message;
      if (typeof cutExportMessage === "function") cutExportMessage(error.message);
    }
  } finally {
    if (version === generation) {
      running = false;
      renderExport();
    }
  }
}

function displayResults(result, url) {
  if (typeof cutExportResult === "function") cutExportResult(result, url);
  for (const file of result.files) {
    const address = url + "/files/" + encodeURIComponent(file.name);
    const item = element("li");
    item.append(element("span", file.label));
    const actions = element("div");
    if (file.name === "video.mp4") {
      const preview = element("button", "Putar", "quiet");
      preview.onclick = () => {
        resultVideo = address;
        renderPreview();
        $("preview").scrollIntoView({block: "nearest"});
      };
      actions.append(preview);
    }
    const link = element("a", "Unduh");
    link.href = address + "?download=true";
    link.download = file.name;
    actions.append(link);
    item.append(actions);
    $("result-files").append(item);
  }
  for (const note of result.notes) $("result-notes").append(element("p", note, "hint"));
  for (const credit of result.credits) {
    const line = element("p", credit.chapter + " · ", "hint");
    const link = element("a", credit.name + " / Pexels");
    link.href = credit.url;
    link.target = "_blank";
    link.rel = "noopener";
    line.append(link);
    $("result-notes").append(line);
  }
}

function selectMode(mode) {
  const pages = {
    prompt: ["Studio video", "Buat naskah atau paket video dari satu prompt."],
    home: ["Teras", "Buka proyek, pantau progres, dan pindahkan paket proyek."],
    providers: ["API & Provider", "Gunakan kredensial dan model AI milikmu."],
    mediaai: ["Media AI", "Ubah gaya, animasikan gambar, atau sinkronkan gerak dan suara."],
    craft: ["Craft", "Edit, animasikan, dan kompositkan media dengan editor Craft."],
    manual: ["Editor linimasa", "Atur bab, footage, audio, dan subtitle sebelum ekspor."],
    agent: ["Editor AI", "Arahkan Agent untuk menyusun draf edit dari naskah, media, atau linimasa proyek."],
    production: ["Produksi lanjutan", "Kelola sumber footage, provider, batch, dan tugas produksi."],
    document: ["Dokumen ke video", "Impor naskah atau olah isi dokumen menjadi brief."],
    live2d: ["Live2D Video", "Buat video VTuber dari paket Live2D dengan narasi, lip sync, dan arahan ekspresi."],
    model: ["Animasi 3D", "Animasikan model 3D dan atur sudut pandang kamera untuk pratinjau dan ekspor."],
    photo: ["Talking head AI", "Animasikan foto wajah atau seluruh badan dengan narasi."],
    appearance: ["Tampilan", "Pilih tema, font, dan warna aksen Studio."],
  };
  if (!Object.hasOwn(pages, mode)) mode = "prompt";
  for (const key of Object.keys(pages)) {
    $(key + "-workspace").hidden = key !== mode;
    $("mode-" + key).setAttribute("aria-pressed", String(key === mode));
  }
  $("manual-save").hidden = mode !== "manual";
  $("workspace-title").closest(".page-title").hidden = mode === "home";
  $("production-api").hidden = mode !== "production";
  if (mode === "production") openProductionControls();
  if (mode === "agent") renderEditAgent();
  else if (typeof cutPause === "function") cutPause();
  [$("workspace-title").textContent, $("workspace-description").textContent] = pages[mode];
  localStorage.setItem(prefs + "mode", mode);
  if (typeof openStudioTool === "function") openStudioTool(mode);
  if (mode === "craft") refreshCraft();
}

function promptControls() {
  $("produce").disabled = promptBusy || (promptSource === "idea" && !capabilities.ai) || !capabilities.render;
  $("make-script").disabled = promptBusy || (promptSource === "idea" && !capabilities.ai);
  $("make-script").textContent = promptSource === "idea" ? "Buat naskah" : "Pratinjau naskah";
  $("prompt-retry").disabled = promptBusy || !capabilities.render;
  $("prompt-readiness").textContent = promptSource === "script" ? "Teks asli disimpan bersama hasil." :
    !capabilities.render ? "FFmpeg belum tersedia." :
    !capabilities.ai ? (capabilities.model_partial ?
      "Model lokal masih diunduh. Tunggu hingga selesai, lalu muat ulang Studio." :
      "Model naskah belum terpasang. Lihat panduan Studio.") :
    capabilities.local_model ? "Naskah memakai model lokal." : "Naskah memakai provider yang dikonfigurasi.";
  const footage = $("composer-footage").value;
  $("prompt-visuals").textContent = ({
    uploads: "Visual memakai gambar atau video yang kamu lampirkan.",
    images: "Studio mencari gambar berlisensi terbuka untuk adegan yang belum punya unggahan.",
    graphics: "Visual memakai unggahan dan motion graphics.",
  })[footage] || (capabilities.stock ?
    "Visual memakai footage Pexels jika sesuai, dengan motion graphics untuk adegan lainnya." :
    "Visual memakai motion graphics. Hubungkan Pexels untuk memakai footage stok.");
  $("home-attach").disabled = extractingHomeScript;
  $("home-generate").disabled = promptBusy || extractingHomeScript ||
    ($("home-source").value === "idea" && !capabilities.ai) ||
    ($("home-output").value === "video" && !capabilities.render);
}

function sourceMode(value) {
  promptSource = value;
  const original = value === "script";
  $("source-idea").setAttribute("aria-pressed", String(!original));
  $("source-script").setAttribute("aria-pressed", String(original));
  $("production-label").textContent = original ? "Tempel naskah video" : "Ceritakan video yang kamu inginkan";
  const box = $("production-prompt");
  box.minLength = original ? 1 : 8;
  box.maxLength = original ? 18000 : 5000;
  box.placeholder = original ? "Tempel naskah final yang ingin dibacakan. Naskah tersimpan sesuai teks yang kamu masukkan."
    : "Jelaskan video yang kamu inginkan. Sertakan topik, fakta, sudut pandang, atau suasananya.";
  box.value = localStorage.getItem(prefs + (original ? "original-script" : "prompt")) || "";
  localStorage.setItem(prefs + "composer-source", value);
  promptControls();
}

function showComposerElements() {
  for (const id of ["elements-list", "home-elements-list"]) {
    const list = $(id);
    list.replaceChildren();
    list.hidden = !composerFiles.length;
    composerFiles.forEach((file, index) => {
      const li = element("li");
      li.append(element("span", file.name));
      const remove = element("button", "Lepas");
      remove.type = "button";
      remove.setAttribute("aria-label", "Lepas " + file.name);
      remove.onclick = () => { composerFiles.splice(index, 1); showComposerElements(); };
      li.append(remove);
      list.append(li);
    });
  }
  if (elementPreview) URL.revokeObjectURL(elementPreview);
  const stage = $("composer-empty-frame");
  const file = composerFiles.find(item => visualFile.test(item.name));
  if (file) {
    elementPreview = URL.createObjectURL(file);
    const clip = /\.(mp4|mov|mkv|webm)$/i.test(file.name);
    const node = element(clip ? "video" : "img");
    node.src = elementPreview;
    if (clip) { node.controls = true; node.preload = "metadata"; node.playsInline = true; }
    else node.alt = file.name;
    stage.replaceChildren(node);
  } else {
    const image = element("img");
    image.src = "/composer-preview.webp";
    image.alt = "Contoh video gerhana bulan yang dibuat di Astrine";
    stage.replaceChildren(image, element("small", "Contoh pratinjau · 9:16", "example-caption"));
  }
}

function resetPromptResult() {
  for (const id of ["prompt-error", "prompt-retry", "prompt-preview", "prompt-files", "prompt-notes", "open-produced"]) {
    $(id).hidden = true;
  }
  for (const id of ["prompt-preview", "prompt-files", "prompt-notes"]) $(id).replaceChildren();
  $("script-view").hidden = true;
  $("script-view").open = false;
}

async function produceVideo(retry = false, output = "video", fromHome = false) {
  if (promptBusy) return;
  const prompt = $("production-prompt").value;
  if (!retry && !$("prompt-form").reportValidity()) return;
  const sourceError = !retry && footageError($("composer-footage").value, output);
  if (sourceError) {
    promptFailure(sourceError, false);
    return;
  }
  promptBusy = true;
  promptControls();
  resetPromptResult();
  const homeButton = $("home-generate");
  if (fromHome) {
    homeButton.setAttribute("aria-busy", "true");
    homeButton.textContent = "Memproses…";
    homeStatus.textContent = "Menyiapkan produksi…";
  }
  try {
    const url = retry ? "/api/projects/" + promptJob.project + "/produce" : "/api/produce";
    const payload = {prompt, mode: promptSource, output};
    if (!retry) {
      for (const key of composerFields) {
        const value = $("composer-" + key).value;
        if (value) payload[key] = key === "seconds" ? Number(value) : value;
      }
      if (composerFiles.length) {
        const files = [...composerFiles];
        await flushSave();
        payload.source_project = projectId;
        const sourcePath = path();
        payload.assets = [];
        for (const file of files) {
          const asset = await api(sourcePath + "/assets/" + crypto.randomUUID() + "?name=" + encodeURIComponent(file.name),
            {method: "PUT", headers: {"Content-Type": "application/octet-stream"}, body: file});
          payload.assets.push(asset);
        }
      }
    }
    const created = await api(url, {method: "POST", headers, body: retry ? undefined : JSON.stringify(payload)});
    promptJob = {project: created.project_id || promptJob.project, job: created.id};
    localStorage.setItem(prefs + "production", JSON.stringify(promptJob));
    const completed = await watchProduction(fromHome ? (message) => { homeStatus.textContent = message; } : undefined);
    if (completed && fromHome && !$("home-workspace").hidden) {
      selectMode("prompt");
      window.scrollTo(0, 0);
    }
  } catch (error) {
    promptFailure(error.message, retry);
    if (fromHome) homeStatus.textContent = error.message;
  } finally {
    promptBusy = false;
    if (fromHome) {
      homeButton.removeAttribute("aria-busy");
      homeButton.textContent = "Buat proyek";
    }
    promptControls();
  }
}

function promptFailure(message, retry) {
  $("prompt-progress").hidden = true;
  $("prompt-error").textContent = message;
  $("prompt-error").hidden = false;
  $("prompt-retry").hidden = !retry;
  $("prompt-empty").hidden = true;
}

async function watchProduction(onProgress) {
  const url = "/api/projects/" + promptJob.project + "/jobs/" + promptJob.job;
  const progress = $("prompt-progress");
  $("prompt-empty").hidden = true;
  while (true) {
    const result = await api(url);
    if (result.state === "failed") {
      promptFailure(result.error, true);
      onProgress?.(result.error);
      return false;
    }
    if (result.state === "cancelled") {
      promptFailure("Pekerjaan dibatalkan.", true);
      onProgress?.("Pekerjaan dibatalkan.");
      return false;
    }
    if (result.state === "done") {
      progress.hidden = true;
      await showProduction(result, url);
      await loadLibrary();
      onProgress?.("Proyek selesai.");
      return true;
    }
    progress.hidden = false;
    progress.querySelector("p").textContent = result.stage + " · " + result.progress + "%";
    onProgress?.(progress.querySelector("p").textContent);
    progress.querySelector("progress").value = result.progress;
    await new Promise((resolve) => setTimeout(resolve, 1000));
  }
}

async function showProduction(result, url) {
  const panel = $("prompt-preview");
  panel.append(element("h3", result.title));
  if (!result.script_only) {
    const video = element("video");
    video.controls = true;
    video.playsInline = true;
    video.preload = "metadata";
    video.src = url + "/files/video.mp4";
    video.poster = url + "/files/thumbnail.jpg";
    panel.append(element("p", Number(result.duration).toLocaleString("id-ID") + " detik", "hint"), video);
  }
  panel.hidden = false;
  const downloads = $("prompt-files");
  for (const file of result.files) {
    const link = element("a", (file.name === "paket-upload.zip" ? "Unduh paket ZIP" : "Unduh " + file.label));
    link.href = url + "/files/" + encodeURIComponent(file.name) + "?download=true";
    link.download = file.name;
    downloads.append(link);
  }
  downloads.hidden = false;
  for (const note of result.notes) $("prompt-notes").append(element("p", note));
  $("prompt-notes").hidden = !result.notes.length;
  $("open-produced").hidden = false;
  const script = result.files.find(item => item.name === "naskah.txt") || result.files.find(item => item.name === "naskah.md");
  if (script) {
    const response = await fetch(url + "/files/" + script.name);
    if (response.ok) {
      $("result-script").value = await response.text();
      $("script-view").hidden = false;
      $("script-view").open = Boolean(result.script_only);
    }
  }
}

for (const field of ["name", "format", "minutes", "language", "aspect", "brief", "sources"]) {
  const input = $("project-" + field);
  input.addEventListener("input", () => {
    if (!input.checkValidity() || (field === "minutes" && !input.value)) return;
    project[field] = field === "minutes" ? Number(input.value) : input.value;
    if (field === "format" && !project.chapters.some((row) => row.script || row.visual || row.stock || row.audio || row.footage)) {
      project.chapters = makeStructure(project.format, project.minutes);
      active = 0;
      resultVideo = "";
      renderChapter();
    }
    if (field === "minutes") renderTimeline();
    if (field === "aspect") {
      resultVideo = "";
      renderPreview();
    }
    changed();
  });
  if (field === "minutes") input.addEventListener("blur", () => { input.value = project[field]; });
}

for (const field of ["title", "seconds", "script", "visual", "stock"]) {
  const input = $("chapter-" + field);
  input.addEventListener("input", () => {
    if (!input.checkValidity() || (field === "seconds" && !input.value)) return;
    const chapter = project.chapters[active];
    if (field === "seconds") {
      const total = project.chapters.reduce((sum, row) => sum + (row === chapter ? Number(input.value) : row.seconds), 0);
      if (total > 3600) {
        report("Total target durasi bab maksimal 60 menit.");
        return;
      }
      report("");
    }
    chapter[field] = field === "seconds" ? Number(input.value) : input.value;
    if (field === "title" || field === "seconds") {
      renderTimeline();
      renderPreview();
    }
    if (["script", "visual", "stock"].includes(field)) renderTracks();
    renderWordCount();
    changed();
  });
  if (field === "seconds") input.addEventListener("blur", () => { input.value = project.chapters[active][field]; });
}

$("new-project").onclick = () => { selectMode("manual"); switchProject().catch((error) => report(error.message)); };
$("demo").onclick = () => switchProject(null, true).catch((error) => report(error.message));
$("projects").onchange = () => { selectMode("manual"); switchProject($("projects").value).catch((error) => report(error.message)); };
$("add-chapter").onclick = () => {
  const remaining = 3600 - project.chapters.reduce((sum, row) => sum + row.seconds, 0);
  if (!remaining) return report("Kurangi durasi bab sebelum menambah bab baru.");
  project.chapters.splice(++active, 0, makeChapter("Bab baru", Math.min(30, remaining)));
  resultVideo = "";
  renderChapter();
  $("chapter-title").focus();
  changed();
};
$("template").onclick = () => {
  if (project.chapters.some((row) => row.script || row.visual || row.stock || row.audio || row.footage) &&
    !window.confirm("Ganti urutan dan isi bab dengan struktur format ini?")) return;
  project.chapters = makeStructure(project.format, project.minutes);
  active = 0;
  resultVideo = "";
  renderChapter();
  changed();
};
$("remove-chapter").onclick = () => {
  if (!window.confirm("Hapus bab «" + project.chapters[active].title + "»?")) return;
  project.chapters.splice(active, 1);
  active = Math.min(active, project.chapters.length - 1);
  resultVideo = "";
  renderChapter();
  changed();
};
for (const [key, shift] of [["up", -1], ["down", 1]]) {
  $("chapter-" + key).onclick = () => {
    const next = active + shift;
    [project.chapters[active], project.chapters[next]] = [project.chapters[next], project.chapters[active]];
    active = next;
    renderChapter();
    changed();
  };
}
for (const field of ["footage", "audio"]) {
  const input = $("chapter-" + field);
  input.onchange = () => upload(input, project.chapters[active], field, true).catch((error) => report(error.message));
}
$("project-bgm").onchange = () => upload($("project-bgm"), project, "bgm", false).catch((error) => report(error.message));
for (const button of document.querySelectorAll("[data-preset]")) button.onclick = () => assignPreset(button.dataset.preset);
for (const id of ["outputs", "mix", "mood", "voice"]) $(id).onchange = renderExport;
$("export").onclick = () => submit("export", $("scope").value === "chapter").catch((error) => report(error.message));
$("write-all").onclick = () => submit("write").catch((error) => report(error.message));
$("write-chapter").onclick = () => submit("write", true).catch((error) => report(error.message));
const sidebar = $("studio-sidebar");
const sidebarToggle = $("sidebar-toggle");
const compactSidebar = matchMedia("(max-width: 760px)");

function showSidebar(visible) {
  sidebar.hidden = !visible;
  sidebarToggle.setAttribute("aria-expanded", String(visible));
  const label = visible ? "Sembunyikan navigasi" : "Tampilkan navigasi";
  sidebarToggle.setAttribute("aria-label", label);
  sidebarToggle.title = label;
}

function restoreSidebar() {
  if (sidebar.contains(document.activeElement)) sidebarToggle.focus();
  showSidebar(!compactSidebar.matches && localStorage.getItem(prefs + "sidebar") !== "hidden");
}

sidebarToggle.onclick = () => {
  showSidebar(sidebar.hidden);
  if (!compactSidebar.matches) localStorage.setItem(prefs + "sidebar", sidebar.hidden ? "hidden" : "visible");
};
sidebar.addEventListener("click", (event) => {
  if (compactSidebar.matches && event.target.closest("button")) {
    sidebarToggle.focus();
    showSidebar(false);
  }
});
sidebar.addEventListener("keydown", (event) => {
  if (event.key === "Escape") {
    sidebarToggle.focus();
    showSidebar(false);
    if (!compactSidebar.matches) localStorage.setItem(prefs + "sidebar", "hidden");
  }
});
compactSidebar.addEventListener("change", restoreSidebar);
restoreSidebar();

$("mode-prompt").onclick = () => selectMode("prompt");
$("mode-manual").onclick = () => selectMode("manual");
$("source-idea").onclick = () => sourceMode("idea");
$("source-script").onclick = () => sourceMode("script");
$("prompt-example").onclick = () => {
  $("production-prompt").value = promptSource === "idea" ? promptExample :
    "Gerhana bulan terjadi saat Bumi berada di antara Matahari dan Bulan.\n\nBayangkan Matahari sebagai lampu dan Bumi sebagai bola besar. Ketika Bulan memasuki bayangan Bumi, cahaya yang sampai ke Bulan berkurang.";
  $("production-prompt").dispatchEvent(new Event("input"));
  $("production-prompt").focus();
};
$("production-prompt").addEventListener("input", (event) =>
  localStorage.setItem(prefs + (promptSource === "script" ? "original-script" : "prompt"), event.target.value));
$("prompt-form").onsubmit = (event) => { event.preventDefault(); produceVideo(); };
$("make-script").onclick = () => produceVideo(false, "script");
$("prompt-retry").onclick = () => produceVideo(true);
$("use-script").onclick = () => {
  localStorage.setItem(prefs + "original-script", $("result-script").value);
  sourceMode("script");
  $("production-prompt").focus();
};
$("choose-elements").onclick = () => $("composer-elements").click();
$("composer-elements").onchange = (event) => {
  const incoming = [...event.target.files];
  if (composerFiles.length + incoming.length > 12) return report("Maksimal 12 elemen per produksi.");
  composerFiles.push(...incoming);
  event.target.value = "";
  showComposerElements();
};

for (const key of composerFields.filter((field) => !["footage", "seconds"].includes(field))) {
  $("home-" + key).replaceChildren(...Array.from($("composer-" + key).options, (option) =>
    new Option(option.text, option.value)));
}
const homeDraft = $("home-prompt");
const homeSource = $("home-source");
const homeStatus = $("home-compose-status");
const homeDraftKey = () => prefs + "teras-" + homeSource.value;

function footageError(source, output) {
  if (output !== "video") return "";
  if (source === "uploads" && !composerFiles.some(({name}) => visualFile.test(name))) {
    return "Lampirkan minimal satu gambar atau video untuk mode Unggahan saja.";
  }
  return "";
}

function updateHomeSource() {
  const script = homeSource.value === "script";
  homeDraft.minLength = script ? 1 : 8;
  homeDraft.maxLength = script ? 18000 : 5000;
  homeDraft.placeholder = script ? "Tempel naskah final yang akan dibacakan."
    : "Buat dokumenter 10 menit tentang mengapa kita tetap mengantuk walau sudah tidur cukup.";
  $("home-prompt-label").textContent = script ? "Naskah final" : "Ide video";
  homeDraft.value = localStorage.getItem(homeDraftKey()) || "";
  localStorage.setItem(prefs + "teras-source", homeSource.value);
  promptControls();
}

homeSource.value = localStorage.getItem(prefs + "teras-source") === "script" ? "script" : "idea";
updateHomeSource();
homeSource.onchange = () => {
  homeStatus.textContent = "";
  updateHomeSource();
};
let typingTimer;
const homePromptBox = homeDraft.closest(".home-prompt-box");
homeDraft.oninput = () => {
  localStorage.setItem(homeDraftKey(), homeDraft.value);
  homePromptBox.classList.add("is-typing");
  clearTimeout(typingTimer);
  typingTimer = setTimeout(() => homePromptBox.classList.remove("is-typing"), 900);
};
$("home-output").onchange = promptControls;
$("home-footage").onchange = () => {
  $("home-image-provider").hidden = $("home-footage").value !== "images";
  homeStatus.textContent = "";
};
$("composer-footage").onchange = promptControls;
$("home-attach").onclick = () => $("home-attachments").click();
$("home-attachments").onchange = async (event) => {
  const files = [...event.target.files];
  event.target.value = "";
  if (!files.length || extractingHomeScript) return;
  const documents = files.filter(({name}) => /\.(pdf|docx|txt|md|fountain)$/i.test(name));
  const media = files.filter(({name}) => /\.(mp4|mov|mkv|webm|png|jpe?g|webp|mp3|wav|m4a|aac|flac|ogg)$/i.test(name));
  if (documents.length + media.length !== files.length || documents.length > 1 || composerFiles.length + media.length > 12) {
    homeStatus.textContent = "Pilih paling banyak satu dokumen dan 12 elemen media dengan format yang didukung.";
    return;
  }
  homeStatus.textContent = "";
  if (documents.length) {
    extractingHomeScript = true;
    promptControls();
    homeStatus.textContent = "Membaca naskah…";
    try {
      const file = documents[0];
      const {text} = await api("/api/documents/extract?name=" + encodeURIComponent(file.name), {method: "POST", body: file});
      if (text.length > 18000) throw new Error("Pilih bagian naskah hingga 18.000 karakter lewat tab Dokumen.");
      homeSource.value = "script";
      localStorage.setItem(homeDraftKey(), text);
      updateHomeSource();
      homeSource.closest("details").open = true;
      homeStatus.textContent = "Naskah final dimuat dari " + file.name + ".";
    } catch (error) {
      homeStatus.textContent = error.message;
      return;
    } finally {
      extractingHomeScript = false;
      promptControls();
    }
  }
  composerFiles.push(...media);
  showComposerElements();
};
$("home-compose-form").onsubmit = (event) => {
  event.preventDefault();
  if ($("home-generate").disabled) return;
  const prompt = homeDraft.value.trim();
  if (prompt.length < homeDraft.minLength) {
    homeStatus.textContent = "Isi ide video atau lampirkan naskah.";
    return;
  }
  const sourceError = footageError($("home-footage").value, $("home-output").value);
  if (sourceError) {
    homeStatus.textContent = sourceError;
    return;
  }
  homeStatus.textContent = "";
  sourceMode(homeSource.value);
  $("production-prompt").value = homeDraft.value;
  $("production-prompt").dispatchEvent(new Event("input"));
  for (const key of composerFields) $("composer-" + key).value = $("home-" + key).value;
  promptControls();
  previewShape();
  produceVideo(false, $("home-output").value, true);
};
function previewShape() {
  const aspect = $("composer-aspect").value || "portrait";
  $("preview-shape").textContent = aspects[aspect];
  $("composer-empty-frame").dataset.aspect = aspect;
}
$("composer-aspect").onchange = previewShape;
for (const [name, aspect] of [["vertical", "portrait"], ["horizontal", "landscape"]]) {
  $("short-" + name).onclick = () => {
    $("composer-seconds").value = "30";
    $("composer-aspect").value = aspect;
    if (!$("composer-format").value) $("composer-format").value = "fyi";
    previewShape();
  };
}

$("queue-button").onclick = async () => {
  $("queue-dialog").showModal();
  const list = $("queue-list");
  list.replaceChildren(element("li", "Memuat antrean…"));
  try {
    const jobs = await api("/api/queue");
    list.replaceChildren();
    for (const job of jobs) {
      const item = element("li");
      const button = element("button", job.title || (job.action === "produce" ? "Produksi composer" : "Pekerjaan editor"));
      button.disabled = promptBusy;
      button.onclick = async () => {
        $("queue-dialog").close();
        try {
          if (job.action !== "produce") {
            selectMode("manual");
            await switchProject(job.project);
            return;
          }
          resetPromptResult();
          promptJob = {project: job.project, job: job.id};
          localStorage.setItem(prefs + "production", JSON.stringify(promptJob));
          await resumeProduction();
        } catch (error) { report(error.message); }
      };
      const status = element("span", job.cancel_requested ? "Membatalkan…" :
        job.state === "done" ? "Selesai" : job.state === "failed" ? "Gagal" :
        job.state === "cancelled" ? "Dibatalkan" : job.stage);
      item.append(button, status);
      if (job.state === "running") {
        const cancel = element("button", "Batalkan", "quiet");
        cancel.type = "button";
        cancel.onclick = async () => {
          cancel.disabled = true;
          try {
            await api("/api/projects/" + job.project + "/jobs/" + job.id + "/cancel", {method: "POST"});
            status.textContent = "Membatalkan…";
            cancel.hidden = true;
          } catch (error) {
            status.textContent = error.message;
            cancel.disabled = false;
          }
        };
        item.append(cancel);
      }
      list.append(item);
    }
    if (!jobs.length) list.append(element("li", "Belum ada pekerjaan."));
  } catch (error) { list.replaceChildren(element("li", error.message)); }
};

$("open-produced").onclick = () => {
  selectMode("manual");
  switchProject(promptJob.project).catch((error) => report(error.message));
};

async function resumeProduction() {
  promptBusy = true;
  promptControls();
  try { await watchProduction(); }
  catch (error) { promptFailure(error.message, true); }
  finally { promptBusy = false; promptControls(); }
}

async function initialize() {
  const [entries, features] = await Promise.all([api("/api/projects"), api("/api/capabilities")]);
  capabilities = features;
  selectMode(localStorage.getItem(prefs + "mode") || "home");
  sourceMode(localStorage.getItem(prefs + "composer-source") === "script" ? "script" : "idea");
  previewShape();
  const stored = localStorage.getItem(prefs + "project");
  await switchProject(entries.find((item) => item.id === stored)?.id || entries[0]?.id);
  if (typeof openStudioTool === "function") openStudioTool(localStorage.getItem(prefs + "mode"));
  if (localStorage.getItem(prefs + "mode") === "craft") refreshCraft();
  const pending = localStorage.getItem(prefs + "production");
  if (pending) {
    promptJob = JSON.parse(pending);
    resumeProduction();
  }
}

document.addEventListener("DOMContentLoaded", () => initialize().catch((error) => report(error.message)));
