const mediaModes = {
  restyle: ["Restyle gambar", "Ubah gaya gambar menggunakan preset atau arahan kustom.", "image"],
  "video-restyle": ["Restyle video", "Kling mengubah gaya video sumber. Model bawaan menerima 3–30 detik.", "video"],
  animate: ["Gambar ke Video", "Animasikan foto atau ilustrasi selama 5 atau 10 detik.", "image"],
  motion: ["Motion Sync", "Gunakan gambar karakter dan video referensi tubuh yang terlihat jelas, maksimal 30 detik pada model bawaan.", "image", "video"],
  lip: ["Lip Sync", "Sinkronkan suara unggahan ke wajah dalam video presenter. Model bawaan menerima MP4/MOV 720p–1080p sepanjang 2–10 detik.", "video", "audio"],
};
const mediaTypes = {image: /\.(png|jpe?g|webp)$/i, video: /\.(mp4|mov|mkv|webm)$/i, audio: agentAudio};
const mediaAccept = {image: ".png,.jpg,.jpeg,.webp", video: ".mp4,.mov,.mkv,.webm", audio: ".mp3,.wav,.m4a,.aac,.flac,.ogg"};
let homeTimer, mediaBusy = false, mediaJob, mediaProject, mediaResult, readinessBusy = false, providerConfigured = {};
const storageNumber = new Intl.NumberFormat("id-ID", {maximumFractionDigits: 1});

function formatStorage(bytes) {
  if (!Number.isFinite(bytes) || bytes <= 0) return "ruang kosong tidak diketahui";
  const gb = bytes / 1024 ** 3;
  return gb >= 1 ? storageNumber.format(gb) + " GB" : storageNumber.format(bytes / 1024 ** 2) + " MB";
}

function readinessEntries(data) {
  const components = data.components || {};
  const render = components.render || {};
  const script = components.script_model || {};
  const stock = components.stock || {};
  const streamlit = components.streamlit || {};
  const characters = components.characters || {};
  const craft = components.craft || {};
  const charactersReady = Boolean(characters.face_landmarker && characters.wasm);
  const craftPackages = [["filmcraft", "FilmCraft"], ["effectcraft", "EffectCraft"], ["anicraft", "AniCraft"]];
  const installedCraft = craftPackages.filter(([key]) => craft[key]).map(([, name]) => name);
  const missingCraft = craftPackages.filter(([key]) => !craft[key]).map(([, name]) => name);
  const configure = {label: "Atur di API & Provider", run: () => selectMode("providers")};
  return [
    {
      title: "Render video",
      tone: render.ok ? "ready" : "missing",
      state: render.ok ? "Siap" : "Wajib",
      detail: render.ok ? "FFmpeg dan FFprobe tersedia untuk render MP4." :
        "FFmpeg atau FFprobe belum ditemukan. Letakkan keduanya di .studio-tools/bin atau pasang di PATH.",
    },
    {
      title: "Model naskah",
      tone: script.ok ? "ready" : "missing",
      state: script.ok ? "Siap" : "Belum siap",
      detail: script.ok ? (script.local ? "Model GGUF lokal siap dimuat saat menulis naskah." :
        "Provider naskah sudah dikonfigurasi.") :
        script.partial ? "Model lokal masih diunduh. Tunggu hingga selesai, lalu klik Periksa ulang." :
        "Pasang model GGUF lokal atau atur provider agar penulisan naskah otomatis aktif.",
      action: script.ok ? undefined : configure,
    },
    {
      title: "Footage stok",
      tone: stock.ok ? "ready" : "optional",
      state: stock.ok ? "Siap" : "Opsional",
      detail: stock.ok ? "Pexels aktif untuk pencarian footage stok." :
        "Tanpa Pexels, Studio memakai gambar Openverse/Wikimedia atau motion graphics.",
      action: stock.ok ? undefined : configure,
    },
    {
      title: "Produksi lanjutan",
      tone: streamlit.ok ? "ready" : "optional",
      state: streamlit.ok ? "Siap" : "Opsional",
      detail: streamlit.ok ? "Halaman Produksi lanjutan tersedia." :
        "Streamlit belum terpasang; halaman Produksi lanjutan belum tersedia.",
    },
    {
      title: "Renderer karakter",
      tone: charactersReady ? "ready" : "optional",
      state: charactersReady ? "Siap" : "Opsional",
      detail: charactersReady ? (characters.live2d ? "Animasi 3D, Talking head AI, dan Live2D siap." :
        "Animasi 3D dan Talking head AI siap. Live2D opsional belum terpasang.") :
        "MediaPipe belum lengkap. Jalankan langkah pemasangan karakter di STUDIO.md.",
    },
    {
      title: "Paket Craft",
      tone: installedCraft.length ? "ready" : "optional",
      state: installedCraft.length ? "Siap" : "Opsional",
      detail: installedCraft.length ? installedCraft.join(", ") + " tersedia." +
        (missingCraft.length ? " Belum terpasang: " + missingCraft.join(", ") + "." : "") :
        "FilmCraft, EffectCraft, dan AniCraft belum terpasang. Lihat bagian Craft di STUDIO.md.",
    },
  ];
}

function renderReadiness(data) {
  const list = $("readiness-list");
  const fragment = document.createDocumentFragment();
  for (const entry of readinessEntries(data)) {
    const item = element("li", undefined, "readiness-item");
    item.append(element("strong", entry.title));
    item.append(element("span", entry.state, "readiness-state is-" + entry.tone));
    item.append(element("p", entry.detail));
    if (entry.action) {
      const action = element("button", entry.action.label, "quiet readiness-action");
      action.type = "button";
      action.onclick = entry.action.run;
      item.append(action);
    }
    fragment.append(item);
  }
  list.replaceChildren(fragment);
  const renderReady = Boolean(data.components?.render?.ok);
  const script = data.components?.script_model || {};
  const scriptReady = Boolean(script.ok);
  const queue = data.queue || {};
  const storage = data.storage || {};
  const summary = renderReady && scriptReady ? "Siap untuk naskah dan render." :
    !renderReady && !scriptReady ? "Render dan naskah otomatis belum siap." :
    !renderReady ? "Render belum siap: FFmpeg/FFprobe belum ditemukan." :
    script.partial ? "Naskah otomatis belum siap: unduhan model lokal masih berjalan." :
    "Naskah otomatis belum siap: pasang model lokal atau atur provider.";
  $("readiness-status").textContent = summary + " Antrean " + (queue.jobs || 0) + " pekerjaan dan " +
    (queue.media || 0) + " media; " + formatStorage(storage.free_bytes) + " bebas; " +
    (storage.projects || 0) + " proyek.";
}

async function refreshReadiness() {
  if (readinessBusy) return;
  readinessBusy = true;
  const button = $("readiness-refresh");
  button.disabled = true;
  try {
    const data = await api("/api/health");
    if ($("home-workspace").hidden) return;
    renderReadiness(data);
    const script = data.components?.script_model || {};
    const next = {
      ai: Boolean(script.ok),
      local_model: Boolean(script.local),
      model_partial: !script.ok && Boolean(script.partial),
      render: Boolean(data.components?.render?.ok),
      stock: Boolean(data.components?.stock?.ok),
    };
    if (Object.entries(next).some(([key, value]) => capabilities[key] !== value)) {
      capabilities = {...capabilities, ...next};
      if (typeof promptControls === "function") promptControls();
    }
  } catch (error) {
    if (!$("home-workspace").hidden) $("readiness-status").textContent = "Kesiapan belum dapat dibaca: " + error.message;
  } finally {
    readinessBusy = false;
    button.disabled = false;
  }
}

$("readiness-refresh").onclick = refreshReadiness;

async function updateHome() {
  const rows = await api("/api/teras");
  if ($("home-workspace").hidden) return;
  const tbody = $("home-projects");
  const fragment = document.createDocumentFragment();
  for (const item of rows) {
    const row = element("tr");
    const title = element("button", item.name || "Proyek tanpa judul", "quiet");
    title.onclick = async () => {
      try { await switchProject(item.id); selectMode("manual"); }
      catch (error) { $("home-status").textContent = error.message; }
    };
    const name = element("td");
    name.append(title);
    const progress = element("td", ({draft: "Draf", running: item.stage || "Berjalan", done: "Selesai", failed: "Gagal"})[item.state] || item.state);
    if (item.state !== "draft") {
      const meter = element("progress");
      meter.max = 100;
      meter.value = item.progress;
      meter.setAttribute("aria-label", "Progres " + (item.name || "proyek"));
      progress.append(meter);
    }
    const files = element("td");
    const bundle = element("a", "Paket ZIP");
    bundle.href = "/api/projects/" + item.id + "/package";
    files.append(bundle);
    if (item.video) {
      const video = element("a", "MP4");
      video.href = item.video;
      files.append(video);
    }
    const actions = element("td");
    const remove = element("button", "Hapus", "quiet home-delete");
    remove.type = "button";
    remove.setAttribute("aria-label", "Hapus proyek " + title.textContent);
    remove.disabled = item.state === "running";
    remove.onclick = async () => {
      if (!confirm("Hapus proyek «" + title.textContent + "» dari Teras?")) return;
      remove.disabled = true;
      try {
        if (projectId === item.id) await flushSave();
        await api("/api/projects/" + item.id, {method: "DELETE"});
        localStorage.removeItem(prefs + item.id);
        if (promptJob?.project === item.id) {
          promptJob = undefined;
          localStorage.removeItem(prefs + "production");
          resetPromptResult();
          $("prompt-empty").hidden = false;
        }
        const remaining = await loadLibrary();
        if (projectId === item.id) {
          project = null;
          await switchProject(remaining[0]?.id);
        }
        $("home-status").textContent = "Proyek dihapus dari Teras.";
        refreshHome();
      } catch (error) {
        $("home-status").textContent = error.message;
        remove.disabled = false;
      }
    };
    actions.append(remove);
    row.append(name, element("td", formatTime(item.seconds)), progress, files, actions);
    fragment.append(row);
  }
  if (!rows.length) {
    const row = element("tr");
    const cell = element("td", "Belum ada proyek.");
    cell.colSpan = 5;
    row.append(cell);
    fragment.append(row);
  }
  tbody.replaceChildren(fragment);
}

function refreshHome() {
  clearTimeout(homeTimer);
  updateHome().catch((error) => { $("home-status").textContent = error.message; }).finally(() => {
    if (!$("home-workspace").hidden) homeTimer = setTimeout(refreshHome, 4000);
  });
}

const providerForm = $("providers-form");
function syncProviderClear(configured = providerConfigured, provider = $("providers-form").elements.namedItem("provider").value) {
  const box = $("provider-clear-box");
  let any = false;
  for (const label of box.querySelectorAll("label[data-clear]")) {
    const key = label.dataset.clear;
    const input = label.querySelector("input");
    input.checked = false;
    const available = Boolean(configured[key]) && (key !== "key" || ["openai", "ollama"].includes(provider));
    label.hidden = !available;
    input.disabled = !available;
    any = any || available;
  }
  box.hidden = !any;
}

function showProviders(state) {
  for (const key of ["provider", "model", "endpoint"]) providerForm.elements.namedItem(key).value = state[key] || "";
  for (const [key, configured] of Object.entries(state.configured)) {
    const input = providerForm.elements.namedItem(key);
    input.value = "";
    input.placeholder = configured ? "Kunci tersimpan" : "Belum diatur";
  }
  providerConfigured = state.configured;
  syncProviderClear(providerConfigured, state.provider);
  $("provider-models").replaceChildren(...Object.entries(state.models).map(([mode, value]) => {
    const label = element("label", mediaModes[mode][0]);
    const input = element("input");
    input.dataset.model = mode;
    input.value = value;
    input.required = true;
    label.append(input);
    return label;
  }));
}

function syncMediaSelectors() {
  const mode = $("mediaai-mode").value;
  const [_, description, main, second] = mediaModes[mode];
  $("mediaai-hint").textContent = description;
  $("mediaai-reference-box").hidden = !second;
  $("mediaai-reference-label").textContent = second === "audio" ? "Voice-over proyek" : "Video referensi proyek";
  $("mediaai-style-box").hidden = !mode.includes("restyle");
  $("mediaai-custom-box").hidden = !mode.includes("restyle") || $("mediaai-style").value !== "custom";
  $("mediaai-duration-box").hidden = mode !== "animate";
  const assets = [...agentLibrary().values()];
  if (mediaResult && !assets.some((row) => row.id === mediaResult.id)) assets.push(mediaResult);
  for (const [id, type] of [["source", main], ["reference", second]]) {
    if (!type) continue;
    const list = $("mediaai-" + id);
    const choice = list.value;
    list.replaceChildren(new Option("Pilih media", ""), ...assets.filter((asset) => mediaTypes[type].test(asset.name))
      .map((asset) => new Option(asset.name, asset.id)));
    if ([...list.options].some((option) => option.value === choice)) list.value = choice;
    $(id === "source" ? "mediaai-upload" : "mediaai-reference-upload").accept = mediaAccept[type];
  }
  $("mediaai-submit").disabled = mediaBusy || !project;
  $("mediaai-cancel").hidden = !(mediaBusy && mediaJob);
  $("mediaai-cancel").disabled = false;
}

function openStudioTool(mode) {
  if (mode === "home") {
    refreshHome();
    refreshReadiness();
  } else {
    clearTimeout(homeTimer);
  }
  if (mode === "providers") api("/api/provider-settings").then(showProviders)
    .catch((error) => { $("providers-status").textContent = error.message; });
  if (mode === "mediaai") {
    if (mediaProject !== projectId) {
      mediaProject = projectId;
      mediaResult = null;
      $("mediaai-preview").replaceChildren(element("p", "Hasil proyek akan tampil di sini."));
      $("mediaai-download").hidden = $("mediaai-editor").hidden = true;
      $("mediaai-status").textContent = "";
    }
    syncMediaSelectors();
    if (project && !mediaBusy && !mediaResult) restoreMedia();
  }
}

for (const key of ["home", "providers", "mediaai"]) $("mode-" + key).onclick = () => selectMode(key);
$("providers-production").onclick = () => {
  const frame = $("production-controls");
  if (frame.hasAttribute("src")) frame.removeAttribute("src");
  selectMode("production");
};

providerForm.elements.namedItem("provider").onchange = () => syncProviderClear();

providerForm.onsubmit = async (event) => {
  event.preventDefault();
  const button = event.submitter;
  button.disabled = true;
  try {
    const body = Object.fromEntries(new FormData(providerForm));
    body.models = Object.fromEntries([...$("provider-models").querySelectorAll("input")].map((input) => [input.dataset.model, input.value]));
    body.clear = [...$("provider-clear-box").querySelectorAll("input[name='clear']:checked")].map((input) => input.value);
    showProviders(await api("/api/provider-settings", {method: "PUT", headers, body: JSON.stringify(body)}));
    $("production-controls").removeAttribute("src");
    capabilities = await api("/api/capabilities");
    $("providers-status").textContent = body.clear.length ? "Pengaturan dan kunci tersimpan diperbarui." : "Pengaturan tersimpan.";
  } catch (error) { $("providers-status").textContent = error.message; }
  finally { button.disabled = false; }
};

$("home-import").onchange = async ({target}) => {
  const file = target.files[0];
  if (!file) return;
  const body = new FormData();
  body.append("file", file);
  $("home-status").textContent = "Mengimpor paket…";
  target.disabled = true;
  try {
    await api("/api/import-project", {method: "POST", body});
    await loadLibrary();
    await updateHome();
    $("home-status").textContent = "Proyek diimpor sebagai salinan baru.";
  } catch (error) { $("home-status").textContent = error.message; }
  finally { target.disabled = false; target.value = ""; }
};

$("mediaai-mode").onchange = () => {
  $("mediaai-upload").value = $("mediaai-reference-upload").value = "";
  syncMediaSelectors();
};
$("mediaai-style").onchange = syncMediaSelectors;
$("mediaai-editor").onclick = async () => {
  if (!mediaResult || mediaBusy) return;
  if (!agentLibrary().has(mediaResult.id)) {
    if (agentLibrary().size >= agentMediaLimit) {
      $("mediaai-status").textContent = "Pustaka Editor AI penuh. Lepas media yang tidak dipakai.";
      return;
    }
    project.edit_media = [...(project.edit_media || []), {...mediaResult, note: "Hasil Media AI"}];
    try { await flushSave(); }
    catch (error) { $("mediaai-status").textContent = error.message; return; }
  }
  selectMode("agent");
};

async function watchMedia(jobId, version, url) {
  let result;
  do {
    result = await api(url + "/media/" + jobId);
    if (version !== generation) return;
    if (result.state === "running") {
      $("mediaai-status").textContent = result.stage;
      await new Promise((resolve) => setTimeout(resolve, 3500));
    }
  } while (result.state === "running");
  if (result.state === "cancelled") {
    $("mediaai-status").textContent = "Media dibatalkan.";
    return;
  }
  if (result.state === "failed") throw new Error(result.error);
  mediaResult = result.asset;
  const assetUrl = agentAssetUrl(result.asset);
  const preview = element(mediaTypes.image.test(result.asset.name) ? "img" : "video");
  preview.src = assetUrl;
  if (preview.tagName === "IMG") preview.alt = "Hasil restyle";
  else { preview.controls = true; preview.playsInline = true; }
  $("mediaai-preview").replaceChildren(preview);
  $("mediaai-download").href = assetUrl;
  $("mediaai-download").download = result.asset.name;
  $("mediaai-download").hidden = $("mediaai-editor").hidden = false;
  $("mediaai-status").textContent = "Hasil siap diunduh.";
}

async function restoreMedia() {
  const version = generation;
  const url = path();
  mediaBusy = true;
  mediaJob = null;
  syncMediaSelectors();
  try {
    const latest = await api(url + "/media");
    if (latest && version === generation) {
      if (latest.state === "running") {
        mediaJob = {url, id: latest.id, version};
        syncMediaSelectors();
      }
      await watchMedia(latest.id, version, url);
    }
  } catch (error) { if (version === generation) $("mediaai-status").textContent = error.message; }
  finally {
    if (version === generation) mediaJob = null;
    mediaBusy = false;
    syncMediaSelectors();
  }
}

async function mediaInput(url, file, selected, type) {
  const asset = agentLibrary().get(selected) || (mediaResult?.id === selected ? mediaResult : null);
  if (!file) {
    if (!asset) throw new Error("Pilih atau unggah " + type + " terlebih dahulu.");
    return asset;
  }
  if (!mediaTypes[type].test(file.name)) throw new Error("Format " + type + " tidak sesuai.");
  if (file.size > 100 * 1024 ** 2) throw new Error("Maksimal 100 MB per input.");
  return api(url + "/assets/" + crypto.randomUUID() + "?name=" + encodeURIComponent(file.name), {method: "PUT", body: file});
}

$("mediaai-cancel").onclick = async () => {
  if (!mediaJob || !mediaBusy) return;
  const button = $("mediaai-cancel");
  button.disabled = true;
  try {
    await api(mediaJob.url + "/media/" + mediaJob.id + "/cancel", {method: "POST", headers});
    $("mediaai-status").textContent = "Membatalkan…";
  } catch (error) {
    $("mediaai-status").textContent = error.message;
    button.disabled = false;
  }
};

$("mediaai-form").onsubmit = async (event) => {
  event.preventDefault();
  if (!project || mediaBusy) return;
  const version = generation;
  const url = path();
  const mode = $("mediaai-mode").value;
  const [_, , main, second] = mediaModes[mode];
  mediaBusy = true;
  mediaJob = null;
  syncMediaSelectors();
  $("mediaai-status").textContent = "Menyiapkan media…";
  try {
    const state = await api("/api/provider-settings");
    if (!state.configured.fal_key) throw new Error("Simpan kunci fal di API & Provider.");
    await flushSave();
    const source = await mediaInput(url, $("mediaai-upload").files[0], $("mediaai-source").value, main);
    const reference = second ? await mediaInput(url, $("mediaai-reference-upload").files[0], $("mediaai-reference").value, second) : null;
    if (version !== generation) return;
    const style = $("mediaai-style").value === "custom" ? $("mediaai-custom").value.trim() : $("mediaai-style").value;
    const job = await api(url + "/media", {method: "POST", headers, body: JSON.stringify({
      mode, source, reference, style, prompt: $("mediaai-prompt").value, duration: Number($("mediaai-duration").value),
    })});
    if (version !== generation) return;
    mediaJob = {url, id: job.id, version};
    syncMediaSelectors();
    await watchMedia(job.id, version, url);
  } catch (error) { if (version === generation) $("mediaai-status").textContent = error.message; }
  finally {
    if (version === generation) mediaJob = null;
    mediaBusy = false;
    syncMediaSelectors();
  }
};
