const clipDefaults = {trim_start: 0, trim_end: null, speed: 1, fit: "crop", transition: "cut"};
const exportDefaults = {"voice-volume": "100", "voice-speed": "1", "music-volume": "15",
  "caption-placement": "separate", "caption-font": "Arial", "caption-size": "16", "caption-color": "#ffffff",
  "caption-outline": "#000000", "caption-width": "2", "caption-box": false};

function preference(key, fallback) {
  try { return JSON.parse(localStorage.getItem(prefs + key)) || fallback; }
  catch { return fallback; }
}

const exportOptions = {...exportDefaults, ...preference("editing", {})};
for (const [key, initial] of Object.entries(exportDefaults)) {
  const input = $(key);
  const flag = typeof initial === "boolean";
  input[flag ? "checked" : "value"] = exportOptions[key];
  input.onchange = () => {
    if (!input.checkValidity() || (!flag && !input.value)) {
      input.value = exportOptions[key];
      return;
    }
    exportOptions[key] = input[flag ? "checked" : "value"];
    localStorage.setItem(prefs + "editing", JSON.stringify(exportOptions));
  };
}

function editingOptions() {
  return {
    voice_volume: Number(exportOptions["voice-volume"]) / 100, voice_speed: Number(exportOptions["voice-speed"]),
    music_volume: Number(exportOptions["music-volume"]) / 100,
    caption_placement: exportOptions["caption-placement"], caption_font: exportOptions["caption-font"],
    caption_size: Number(exportOptions["caption-size"]), caption_color: exportOptions["caption-color"],
    caption_outline: exportOptions["caption-outline"], caption_width: Number(exportOptions["caption-width"]),
    caption_box: exportOptions["caption-box"],
  };
}

for (const [field, initial] of Object.entries(clipDefaults)) {
  const input = $("chapter-" + field);
  input.onchange = () => {
    const chapter = project.chapters[active];
    const value = input.type !== "number" ? input.value : (input.value === "" ? initial : Number(input.value));
    const settings = {...clipDefaults, ...chapter, [field]: value};
    if (!input.checkValidity() || (settings.trim_end !== null && settings.trim_end <= settings.trim_start)) {
      report("Akhir footage harus sesudah awal dan berada dalam batas input.");
      input.value = chapter[field] ?? initial ?? "";
      return;
    }
    report("");
    chapter[field] = value;
    changed();
    resultVideo = "";
    renderPreview();
  };
}

function renderTracks() {
  const tracks = $("timeline-tracks");
  tracks.replaceChildren();
  for (const [kind, label, available] of [
    ["visual", "Visual", (chapter) => chapter.footage?.name || chapter.stock || chapter.visual || chapter.motif || ""],
    ["audio", "Audio", (chapter) => chapter.audio?.name || ""],
    ["script", "Naskah", (chapter) => chapter.script.trim()],
  ]) {
    const track = element("div", undefined, "timeline-track");
    track.dataset.track = kind;
    track.append(element("span", label));
    project.chapters.forEach((chapter, index) => {
      const content = available(chapter);
      const cell = element("button", content ? chapter.title || label : "—");
      cell.type = "button";
      cell.style.flexGrow = chapter.seconds;
      cell.classList.toggle("has-content", Boolean(content));
      cell.setAttribute("aria-pressed", String(index === active));
      cell.setAttribute("aria-label", label + " · bab " + (index + 1) + (content ? "" : " · kosong"));
      cell.onclick = () => $("timeline").children[index].click();
      track.append(cell);
    });
    tracks.append(track);
  }
}

function bindPlayhead(video, chapter) {
  const bar = $("timeline-scrub");
  const slider = $("playhead");
  const clock = $("playhead-time");
  const start = chapter?.trim_start || 0;
  const offset = chapter ? project.chapters.slice(0, active).reduce((sum, row) => sum + row.seconds, 0) : 0;
  const speed = chapter?.speed || 1;
  video.addEventListener("loadedmetadata", () => {
    if (!video.isConnected || !Number.isFinite(video.duration)) return;
    const end = Math.min(video.duration, chapter?.trim_end || video.duration);
    bar.hidden = end <= start;
    slider.min = String(start);
    slider.max = String(Math.max(start, end));
    slider.value = String(start);
    clock.textContent = formatTime(offset);
  });
  video.addEventListener("timeupdate", () => {
    if (!video.isConnected) return;
    slider.value = String(video.currentTime);
    clock.textContent = formatTime(offset + Math.max(0, Number(slider.value) - start) / speed);
  });
  slider.oninput = () => { video.currentTime = Number(slider.value); };
}

for (const key of ["production", "document", "model", "live2d", "photo", "appearance"]) $("mode-" + key).onclick = () => selectMode(key);

$("document-file").onchange = async (event) => {
  const input = event.target;
  const file = input.files[0];
  if (!file) return;
  input.disabled = true;
  const status = $("document-status");
  status.textContent = "Membaca dokumen…";
  try {
    const result = await api("/api/documents/extract?name=" + encodeURIComponent(file.name), {method: "POST", body: file});
    $("document-text").value = result.text;
    status.textContent = result.name + " · " + result.text.length.toLocaleString("id-ID") + " karakter";
  } catch (error) { status.textContent = error.message; }
  finally { input.disabled = false; input.value = ""; }
};

function forwardDocument(mode) {
  const text = $("document-text").value;
  const limit = mode === "script" ? 18000 : 5000;
  if (!text.trim() || text.length > limit) {
    $("document-status").textContent = text.trim() ? "Pilih bagian dokumen hingga " + limit.toLocaleString("id-ID") +
      " karakter untuk sekali produksi." : "Masukkan atau unggah teks terlebih dahulu.";
    return;
  }
  $(mode === "script" ? "source-script" : "source-idea").click();
  selectMode("prompt");
  const target = $("production-prompt");
  target.value = text;
  target.dispatchEvent(new Event("input"));
  target.focus();
}
$("document-script").onclick = () => forwardDocument("script");
$("document-brief").onclick = () => forwardDocument("idea");

const appearanceDefaults = {theme: "light", font: "sans", accent: "#007f78"};
const savedAppearance = preference("appearance", {});
if (savedAppearance.accent === "#27452d") delete savedAppearance.accent;
const appearance = {...appearanceDefaults, ...savedAppearance};
const darkDevice = matchMedia("(prefers-color-scheme: dark)");
function applyAppearance() {
  const root = document.documentElement;
  root.dataset.theme = appearance.theme === "system" ? (darkDevice.matches ? "dark" : "light") : appearance.theme;
  root.dataset.font = appearance.font;
  const accent = /^#[a-f\d]{6}$/i.test(appearance.accent) ? appearance.accent : appearanceDefaults.accent;
  const [red, green, blue] = accent.slice(1).match(/../g).map((part) => {
    const v = parseInt(part, 16) / 255;
    return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  });
  root.style.setProperty("--accent-choice", accent);
  root.style.setProperty("--on-accent", red * 0.2126 + green * 0.7152 + blue * 0.0722 > 0.179 ? "#000" : "#fff");
  document.querySelector('meta[name="theme-color"]').content = getComputedStyle(root).getPropertyValue("--ground").trim();
  for (const key of Object.keys(appearanceDefaults)) $("appearance-" + key).value = appearance[key];
  syncProductionAppearance();
}

const productionFrame = $("production-controls");
function openProductionControls() {
  if (!productionFrame.hasAttribute("src")) productionFrame.src = "/production/?embed=true&astrine=1";
}
function syncProductionAppearance() {
  if (!productionFrame.hasAttribute("src")) return;
  const target = productionFrame.contentDocument;
  if (!target?.head) return;
  let style = target.getElementById("astrine-theme");
  if (!style) {
    style = target.createElement("style");
    style.id = "astrine-theme";
    target.head.append(style);
  }
  const rules = getComputedStyle(document.documentElement);
  const token = (name) => rules.getPropertyValue("--" + name).trim();
  style.textContent = `
    @layer astrine-corners {
      :where(*):not(:where(input[type="radio"], [role="radio"], [role="radio"] *,
      [role="slider"], [data-testid="stSpinner"], [data-testid="stSpinner"] *)) {
        border-radius: 0 !important;
      }
    }
    :root { color-scheme: ${rules.colorScheme}; }
    div[data-testid="stApp"] { background: ${token("ground")} !important; color: ${token("ink")} !important; }
    div[data-testid="stApp"] :is(p,label,button,input,textarea,select,h1,h2,h3,h4,li,[data-baseweb="select"]) {
      font-family: ${rules.fontFamily} !important; color: ${token("ink")} !important;
    }
    [data-testid="stMainBlockContainer"] { padding: 0 2px 20px !important; max-width: none !important; }
    [data-testid="stVerticalBlockBorderWrapper"], [data-testid="stForm"] { border-color: ${token("control")} !important; }
    [data-testid="stApp"] :is([data-testid="stTextAreaRootElement"],[data-testid="stTextInputRootElement"],
    .react-aria-ComboBox > div:has(> [role="combobox"]),[data-baseweb="input"],[data-baseweb="textarea"],[data-baseweb="select"] > div,
    [data-testid="stFileUploaderDropzone"],[data-testid="stBaseButton-secondary"],[data-testid="stPopoverButton"],
    [data-testid="stPopover"] button) {
      background: ${token("input")} !important; border-color: ${token("control")} !important;
    }
    [data-testid="stApp"] :is(textarea,input)::placeholder { color: ${token("muted")} !important; opacity: 1; }
    [data-baseweb="popover"], [role="dialog"], [role="listbox"], [role="option"] {
      background: ${token("surface")} !important; color: ${token("ink")} !important;
    }
    [data-testid="stApp"] [data-testid="stBaseButton-primary"] {
      background: ${token("accent-choice")} !important; border-color: ${token("accent-choice")} !important;
    }
    [data-testid="stApp"] [data-testid="stBaseButton-primary"] p { color: ${token("on-accent")} !important; }
    [data-testid="stApp"] [data-testid="stMarkdownContainer"] a { color: ${token("accent")} !important; }
    .st-key-top_bar [data-testid="stHorizontalBlock"] { justify-content: flex-end; }
    .st-key-top_bar [data-testid="stHorizontalBlock"] > [data-testid="stColumn"]:first-child {
      display: none;
    }
    .st-key-top_bar [data-testid="stHorizontalBlock"] > [data-testid="stColumn"]:last-child { flex: 1; }
  `;
}
productionFrame.addEventListener("load", () => {
  syncProductionAppearance();
  const target = productionFrame.contentDocument;
  if (!target?.body) return;
  const resize = new ResizeObserver(([entry]) => {
    const height = Math.max(680, Math.ceil(entry.contentRect.height) + 30);
    productionFrame.style.height = height + "px";
  });
  const watchContent = () => {
    const content = target.querySelector('[data-testid="stMainBlockContainer"]');
    if (content) {
      resize.observe(content);
      findContent.disconnect();
    }
  };
  const findContent = new MutationObserver(watchContent);
  findContent.observe(target.body, {childList: true, subtree: true});
  watchContent();
});
for (const key of Object.keys(appearanceDefaults)) $("appearance-" + key).oninput = (event) => {
  appearance[key] = event.target.value;
  localStorage.setItem(prefs + "appearance", JSON.stringify(appearance));
  applyAppearance();
};
$("appearance-reset").onclick = () => {
  Object.assign(appearance, appearanceDefaults);
  localStorage.removeItem(prefs + "appearance");
  applyAppearance();
};
darkDevice.addEventListener("change", applyAppearance);
applyAppearance();

const renderPath = (id) => "/api/character-renders/" + id;
async function prepareSpeech(body) {
  return api("/api/character-renders", {method: "POST", headers, body: JSON.stringify(body)});
}
$("voice-preview").onclick = async () => {
  const choice = $("voice").value;
  const status = $("voice-preview-status");
  if (!["female", "male"].includes(choice)) { status.textContent = "Pilih voice-over otomatis untuk mendengar sampel."; return; }
  $("voice-preview").disabled = true;
  status.textContent = "Membuat sampel suara…";
  try {
    const script = project.language === "id" ? "Halo, ini pratinjau suara narasi Astrine Studio." : "This is your Astrine Studio narration preview.";
    const result = await prepareSpeech({script, language: project.language, voice: choice, rate: editingOptions().voice_speed});
    const audio = $("voice-sample");
    audio.hidden = false;
    audio.src = renderPath(result.id) + "/speech.mp3";
    audio.volume = Math.min(1, editingOptions().voice_volume);
    status.textContent = "";
    await audio.play().catch(() => {});
  } catch (error) { status.textContent = error.message; }
  finally { $("voice-preview").disabled = false; }
};

function assetUrl(profile, file) {
  return "/api/characters/" + profile + "/files/" + file.split("/").map(encodeURIComponent).join("/");
}

async function recordPerformance(engine, plan, status) {
  const stream = engine.canvas.captureStream(24);
  const mimeType = ["video/webm;codecs=vp8", "video/webm;codecs=vp9", "video/webm"].find((type) => MediaRecorder.isTypeSupported(type));
  const chunks = [];
  let recorder, frame;
  try {
    if (!mimeType) throw new Error("Browser ini belum mendukung ekspor WebM. Gunakan Chrome atau Edge.");
    const response = await fetch(renderPath(plan.id) + "/speech.mp3");
    if (!response.ok) throw new Error("Audio narasi tidak tersedia.");
    const decoder = new OfflineAudioContext(1, 1, 48000);
    const buffer = await decoder.decodeAudioData(await response.arrayBuffer());
    const samples = buffer.getChannelData(0);
    recorder = new MediaRecorder(stream, {mimeType, videoBitsPerSecond: 3500000});
    const output = new Promise((resolve, reject) => {
      recorder.ondataavailable = ({data}) => { if (data.size) chunks.push(data); };
      recorder.onstop = () => resolve(new Blob(chunks, {type: mimeType}));
      recorder.onerror = () => reject(new Error("Browser gagal merekam kanvas."));
    });
    engine.draw(0, 0, plan.moves[0]);
    recorder.start(250);
    const start = performance.now();
    let last = 0;
    const draw = (now) => {
      try {
        const time = Math.max(0, (now - start) / 1000);
        const sample = Math.floor(time * buffer.sampleRate);
        let power = 0;
        for (let index = 0; index < 768; index += 4) power += (samples[sample + index] || 0) ** 2;
        const amplitude = Math.min(1, Math.sqrt(power / 192) * 6);
        const move = plan.moves[Math.min(plan.moves.length - 1, Math.floor(time / plan.duration * plan.moves.length))];
        engine.draw(time, amplitude, move);
        const progress = Math.min(100, Math.floor(time / plan.duration * 100));
        if (progress !== last) status.textContent = "Merekam " + progress + "% · " + (plan.ai ? "arahan AI" : "gerakan bawaan");
        last = progress;
        if (time >= plan.duration) recorder.stop();
        else frame = requestAnimationFrame(draw);
      } catch {
        if (recorder.state !== "inactive") recorder.stop();
      }
    };
    frame = requestAnimationFrame(draw);
    const blob = await output;
    if (!blob.size || last < 100) throw new Error("Rekaman tidak selesai. Biarkan halaman aktif sampai ekspor selesai.");
    return blob;
  } finally {
    cancelAnimationFrame(frame);
    for (const track of stream.getTracks()) track.stop();
  }
}

function characterWorkspace(kind) {
  const page = $(kind + "-workspace");
  page.append($("character-template").content.cloneNode(true));
  const ui = Object.fromEntries([...page.querySelectorAll("[data-ref]")].map((node) => [node.dataset.ref, node]));
  for (const node of page.querySelectorAll("[data-kind]")) node.hidden = !node.dataset.kind.split(" ").includes(kind);
  const photo = kind === "photo";
  const vtuber = kind === "live2d";
  const live2dEntry = /\.model3\.json$/i;
  const threeEntry = /\.(glb|gltf|fbx|vrm)$/i;
  const modelEntry = vtuber ? live2dEntry : threeEntry;
  const accepted = vtuber ? ".moc3,.json,.png,.jpg,.jpeg,.webp" : ".glb,.gltf,.fbx,.vrm,.bin,.json,.png,.jpg,.jpeg,.webp";
  ui.model.accept = accepted;
  ui.library.textContent = photo ? "Pustaka wajah dan badan" : vtuber ? "Pustaka VTuber" : "Pustaka model 3D";
  ui["format-help"].textContent = photo ? "Pilih foto dengan wajah terlihat jelas. Studio menyelaraskan gerakan mulut dengan suara." :
    vtuber ? "Unggah folder model agar struktur tekstur dan gerakan tetap utuh. Dibutuhkan .model3.json, MOC3, tekstur, dan Cubism Core." :
      "Pilih GLB, glTF, FBX, atau VRM. Jika model memiliki tekstur terpisah, unggah folder lengkap.";
  if (vtuber) ui.direction.placeholder = "Sapa penonton dengan ceria, lalu anggukkan kepala.";
  const cameraFields = kind === "model" ? [...page.querySelectorAll("[data-camera]")] : [];
  function updateCamera() {
    if (!engine?.setCamera) return;
    engine.setCamera(Object.fromEntries(cameraFields.map((field) => [field.dataset.camera, field.valueAsNumber])));
  }
  for (const field of cameraFields) field.oninput = updateCamera;
  ui["reset-camera"].onclick = () => {
    for (const field of cameraFields) field.value = field.defaultValue;
    updateCamera();
  };
  let profiles = [], engine, result, locked = false, previewFrame;
  ui["chapter-script"].onclick = () => {
    const script = project?.chapters[active]?.script;
    if (!script?.trim() || script.length > 3000) {
      ui.status.textContent = script?.trim() ? "Ambil bagian bab hingga 3.000 karakter." : "Bab aktif belum memiliki naskah.";
      return;
    }
    ui.script.value = script;
    ui.language.value = project.language;
    ui.script.focus();
  };
  const controls = [ui.profile, ui.entry, ui.ratio, ui.preview, ui.render, ui.use, ui.name, ui.model, ui.folder, ui.face, ui.body,
    ui.create.querySelector("button"), ...cameraFields, ui["reset-camera"]];
  function lock(value) {
    locked = value;
    controls.forEach((node) => { node.disabled = value; });
  }
  function clearMonitor() {
    cancelAnimationFrame(previewFrame);
    engine?.dispose();
    engine = null;
    ui.monitor.replaceChildren(element("p", "Pilih aset untuk membuka pratinjau."));
    ui.result.hidden = true;
  }
  function setEntries() {
    const profile = profiles.find(({id}) => id === ui.profile.value);
    ui.uploads.hidden = !profile;
    const files = profile?.files.filter((file) => photo || modelEntry.test(file)) || [];
    const previous = ui.entry.value;
    ui.entry.replaceChildren(...files.map((file) => {
      const option = new Option(photo ? (file.startsWith("face.") ? "Foto wajah" : "Foto seluruh badan") : file, file);
      return option;
    }));
    if (files.includes(previous)) ui.entry.value = previous;
    ui["entry-label"].hidden = !files.length;
  }
  async function refresh(selected = ui.profile.value || localStorage.getItem(prefs + kind + "-profile")
    || (vtuber && localStorage.getItem(prefs + "model-profile"))) {
    profiles = (await api("/api/characters")).filter((profile) => {
      if (vtuber) return profile.kind === kind || (profile.kind === "model" && profile.files.some((file) => live2dEntry.test(file)));
      if (photo) return profile.kind === kind;
      return profile.kind === kind && (!profile.files.some((file) => live2dEntry.test(file))
        || profile.files.some((file) => threeEntry.test(file)));
    });
    ui.profile.replaceChildren(new Option("Pilih profil", ""), ...profiles.map(({id, name}) => new Option(name, id)));
    ui.profile.value = profiles.some(({id}) => id === selected) ? selected : "";
    setEntries();
  }
  ui.profile.onchange = () => {
    localStorage.setItem(prefs + kind + "-profile", ui.profile.value);
    setEntries();
    clearMonitor();
  };
  ui.entry.onchange = ui.ratio.onchange = clearMonitor;
  ui.create.onsubmit = async (event) => {
    event.preventDefault();
    if (locked) return;
    const name = ui.name.value;
    lock(true);
    try {
      const profile = await api("/api/characters", {method: "POST", headers, body: JSON.stringify({name, kind})});
      await refresh(profile.id);
      localStorage.setItem(prefs + kind + "-profile", profile.id);
      clearMonitor();
      ui.name.value = "";
      ui["library-status"].textContent = "Profil tersimpan.";
    } catch (error) { ui["library-status"].textContent = error.message; }
    finally { lock(false); }
  };
  for (const slot of ["model", "folder", "face", "body"]) ui[slot].onchange = async () => {
    const files = [...ui[slot].files];
    if (!files.length || !ui.profile.value || locked) return;
    lock(true);
    try {
      let count = 0;
      for (const file of files) {
        const extensions = photo ? ui[slot].accept : accepted;
        if (!extensions.split(",").includes("." + file.name.split(".").at(-1).toLowerCase())) {
          if (slot === "folder") continue;
          throw new Error("Format aset tidak didukung.");
        }
        const name = photo ? slot + "." + file.name.split(".").at(-1).toLowerCase() : file.webkitRelativePath || file.name;
        ui["library-status"].textContent = "Mengunggah " + file.name + "…";
        await api(assetUrl(ui.profile.value, name), {method: "PUT", body: file});
        count++;
      }
      ui["library-status"].textContent = count + " file tersimpan.";
    } catch (error) { ui["library-status"].textContent = error.message; }
    finally {
      try { await refresh(); } catch (error) { ui["library-status"].textContent = error.message; }
      clearMonitor();
      ui[slot].value = "";
      lock(false);
    }
  };
  async function open() {
    if (!ui.entry.value) throw new Error(vtuber ? "Pilih file .model3.json dari paket Live2D." : "Pilih profil dan unggah aset.");
    clearMonitor();
    const runtime = await import("/character-runtime/character-engine.js?v=character-modes-1")
      .catch(() => { throw new Error("Runtime karakter belum dibangun. Lihat panduan Studio."); });
    engine = await runtime.createEngine(kind, assetUrl(ui.profile.value, ui.entry.value), ui.ratio.value);
    updateCamera();
    engine.draw(0, 0, "idle");
    ui.monitor.replaceChildren(engine.canvas);
  }
  ui.preview.onclick = async () => {
    lock(true);
    ui.status.textContent = "Memuat pratinjau…";
    try {
      await open();
      const start = performance.now();
      const draw = (now) => {
        if (page.hidden || !engine) return;
        engine.draw((now - start) / 1000, 0, "idle");
        previewFrame = requestAnimationFrame(draw);
      };
      previewFrame = requestAnimationFrame(draw);
      ui.status.textContent = "Pratinjau siap.";
    } catch (error) { ui.status.textContent = error.message; }
    finally { lock(false); }
  };
  ui.render.onclick = async () => {
    if (!ui.script.value.trim()) { ui.status.textContent = "Masukkan narasi sebelum merender."; return; }
    if (!window.MediaRecorder || !HTMLCanvasElement.prototype.captureStream) {
      ui.status.textContent = "Gunakan Chrome atau Edge untuk merekam karakter.";
      return;
    }
    lock(true);
    ui.status.textContent = "Menyiapkan aset, suara, dan gerakan…";
    try {
      await open();
      const plan = await prepareSpeech({
        title: ui.profile.selectedOptions[0].text, script: ui.script.value,
        direction: ui.direction.value.trim() || (photo ? "" : "Pilih gerakan yang sesuai dengan isi narasi."),
        language: ui.language.value, voice: ui.voice.value,
      });
      const capture = await recordPerformance(engine, plan, ui.status);
      ui.status.textContent = "Menyatukan video dan audio…";
      result = await api(renderPath(plan.id) + "/capture", {method: "PUT", body: capture});
      clearMonitor();
      const video = document.createElement("video");
      video.src = result.url;
      video.controls = true;
      video.playsInline = true;
      ui.monitor.replaceChildren(video);
      ui.download.href = result.url + "?download=true";
      ui.result.hidden = false;
      ui.status.textContent = "MP4 siap diunduh · " + (plan.ai ? "arahan gerak AI." : "gerakan bawaan.");
    } catch (error) { ui.status.textContent = error.message; }
    finally { lock(false); }
  };
  ui.use.onclick = async () => {
    if (!result) return;
    lock(true);
    try {
      const projectUrl = path();
      const chapter = project.chapters[active];
      await flushSave();
      const response = await fetch(result.url);
      if (!response.ok) throw new Error("Video karakter belum tersedia.");
      const asset = await api(projectUrl + "/assets/" + crypto.randomUUID() + "?name=karakter.mp4",
        {method: "PUT", body: await response.blob()});
      if (path() !== projectUrl) throw new Error("Proyek aktif berubah. Pilih kembali proyek tujuan.");
      const previous = chapter.footage;
      chapter.footage = asset;
      try { await flushSave(); }
      catch (error) { chapter.footage = previous; throw error; }
      $("voice").value = "recorded";
      resultVideo = "";
      selectMode("manual");
      renderChapter();
      renderExport();
      report("");
    } catch (error) { ui.status.textContent = error.message; }
    finally { lock(false); }
  };
  refresh().catch((error) => { ui["library-status"].textContent = error.message; });
}

for (const kind of ["live2d", "model", "photo"]) characterWorkspace(kind);
