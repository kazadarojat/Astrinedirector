const agentAudio = /\.(mp3|wav|m4a|aac|flac|ogg)$/i;
const agentImage = /\.(jpe?g|png|webp)$/i;
const agentMediaLimit = 48;
let agentProject, agentDraft, agentAsset, agentPreview, agentScene = 0, agentBusy = false;

function agentLibrary() {
  const assets = new Map();
  for (const row of project?.chapters || []) {
    for (const item of [row.footage, row.audio, row.overlay]) if (item) assets.set(item.id, item);
  }
  for (const item of project?.edit_media || []) assets.set(item.id, item);
  return assets;
}

function agentAssetUrl(asset) {
  return path() + "/assets/" + asset.id + "?name=" + encodeURIComponent(asset.name);
}

function agentMessage(message) { $("agent-status").textContent = message; }

function renderAgentControls() {
  const blocked = agentBusy || !project;
  $("agent-generate").disabled = blocked || !capabilities.ai;
  $("agent-upload").disabled = blocked || agentLibrary().size >= agentMediaLimit;
  $("agent-document").disabled = blocked;
  $("agent-apply").disabled = blocked;
  $("agent-discard").disabled = blocked;
  $("agent-media-label").disabled = blocked;
  $("agent-remove-media").disabled = blocked;
  $("agent-export").disabled = blocked || Boolean(agentDraft) || running || !capabilities.render;
  $("agent-manual").disabled = blocked || Boolean(agentDraft);
  cutRefreshControls();
}

function renderAgentLibrary() {
  const library = agentLibrary();
  $("agent-media-count").textContent = library.size + " / " + agentMediaLimit;
  const list = $("agent-media");
  list.replaceChildren();
  const query = $("cut-media-search").value.trim().toLocaleLowerCase();
  for (const asset of library.values()) {
    if (query && ![asset.name, asset.note].some((value) => value?.toLocaleLowerCase().includes(query))) continue;
    const item = element("button", undefined, "agent-media-button");
    item.type = "button";
    item.title = asset.note || asset.name;
    item.draggable = true;
    item.ondragstart = (event) => {
      event.dataTransfer.setData("application/x-astrine-media", asset.id);
      event.dataTransfer.effectAllowed = "copy";
    };
    item.setAttribute("aria-pressed", String(asset.id === agentAsset?.id));
    const extension = asset.name.split(".").at(-1).toUpperCase();
    const thumb = agentAudio.test(asset.name) ? element("span", extension) : element("img");
    if (thumb.tagName === "IMG") {
      thumb.alt = "";
      thumb.loading = "lazy";
      thumb.src = agentImage.test(asset.name) ? agentAssetUrl(asset) :
        path() + "/assets/" + asset.id + "/poster?name=" + encodeURIComponent(asset.name);
      thumb.onerror = () => {
        const fallback = element("span", extension);
        fallback.setAttribute("aria-hidden", "true");
        thumb.replaceWith(fallback);
      };
    } else thumb.setAttribute("aria-hidden", "true");
    item.append(thumb, element("span", asset.name));
    item.onclick = () => {
      cutPause();
      agentAsset = asset;
      agentPreview = {asset};
      renderAgentLibrary();
      renderAgentMonitor();
      [...list.children].find((entry) => entry.getAttribute("aria-pressed") === "true")?.focus();
    };
    list.append(item);
  }
  if (!library.size) list.append(element("p", "Media bab dan unggahan akan muncul di sini.", "hint"));
  else if (!list.children.length) list.append(element("p", "Tidak ada media yang cocok.", "hint"));
  const selected = agentAsset ? library.get(agentAsset.id) : null;
  $("agent-label-field").hidden = !selected;
  $("agent-media-label").value = selected?.note || "";
  $("agent-remove-media").hidden = !selected || project.chapters.some((row) =>
    row.footage?.id === selected.id || row.audio?.id === selected.id || row.overlay?.id === selected.id);
}

function renderAgentMonitor() {
  const container = $("agent-monitor");
  container.replaceChildren();
  const {asset, row} = agentPreview || {};
  container.dataset.aspect = row ? project.aspect : "";
  $("agent-monitor-label").textContent = asset?.name || row?.title || "";
  if (!asset) {
    container.append(element("p", row?.title || "Pilih klip atau bab untuk pratinjau."));
    cutPrepareMonitor(row);
    return;
  }
  const media = element(agentImage.test(asset.name) ? "img" : agentAudio.test(asset.name) ? "audio" : "video");
  if (row) media.style.objectFit = row.fit === "contain" ? "contain" : "cover";
  media.src = agentAssetUrl(asset);
  if (media.tagName === "IMG") media.alt = asset.name;
  else {
    media.controls = !row;
    media.playsInline = true;
    media.preload = "metadata";
    if (!row && media.tagName === "VIDEO") {
      media.onloadedmetadata = () => {
        if (Number.isFinite(media.duration)) cutMediaLengths.set(asset.id, media.duration);
      };
    }
  }
  media.onerror = () => {
    container.replaceChildren(element("p", "Browser tidak dapat memutar file ini. Gunakan MP4 untuk pratinjau video."));
  };
  container.append(media);
  cutPrepareMonitor(row, media, asset);
}

function selectAgentScene(index, kind = "visual", keepPosition = false) {
  const chapters = agentDraft?.chapters || project?.chapters || [];
  const row = chapters[index];
  if (!row) return;
  if (!keepPosition) {
    cutPause();
    cutTime = cutOffset(index);
  }
  agentScene = index;
  if (!agentDraft) active = index;
  agentPreview = {row, asset: kind === "audio" ? row.audio || row.footage : row.footage || row.audio};
  renderAgentTimeline();
  renderAgentMonitor();
  cutRenderInspector();
}

function renderAgentTimeline() {
  cutBuildTimeline();
}

function renderEditAgent() {
  if (!$("agent-workspace").hidden) openFilmcraftEditor();
  if (!project) { renderAgentControls(); return; }
  if (agentProject !== projectId) {
    cutReset();
    agentProject = projectId;
    agentDraft = null;
    agentAsset = null;
    $("agent-script").value = "";
    $("agent-instruction").value = "";
    $("agent-script-box").open = false;
    agentScene = active;
    agentPreview = null;
    agentMessage(capabilities.ai ? "" : "Hubungkan model AI di pengaturan Studio untuk membuat draf edit.");
  }
  $("agent-review").hidden = !agentDraft;
  $("agent-summary").textContent = agentDraft?.summary || "";
  agentScene = Math.min(agentScene, (agentDraft?.chapters || project.chapters).length - 1);
  renderAgentLibrary();
  if (!agentPreview) selectAgentScene(agentScene);
  else {
    renderAgentTimeline();
    renderAgentMonitor();
  }
  renderAgentControls();
  cutRenderInspector();
}

$("mode-agent").onclick = () => {
  if (!agentDraft) {
    agentPreview = null;
    agentScene = active;
  }
  selectMode("agent");
};

$("agent-document").onchange = async ({target}) => {
  const file = target.files[0];
  if (!file) return;
  const version = generation;
  agentBusy = true;
  renderAgentControls();
  agentMessage("Membaca dokumen…");
  try {
    const result = await api("/api/documents/extract?name=" + encodeURIComponent(file.name), {method: "POST", body: file});
    if (version !== generation) return;
    if (result.text.length > $("agent-script").maxLength) throw new Error("Naskah lebih dari 16.000 karakter. Impor bagian yang ingin diedit.");
    $("agent-script").value = result.text;
    agentMessage("Naskah dimuat dari " + result.name + ".");
  } catch (error) { if (version === generation) agentMessage(error.message); }
  finally { target.value = ""; agentBusy = false; renderAgentControls(); }
};

$("agent-upload").onchange = async ({target}) => {
  const files = [...target.files];
  if (!files.length || agentBusy || !project) return;
  const room = agentMediaLimit - agentLibrary().size;
  if (files.length > room) {
    agentMessage("Ruang pustaka tersisa " + room + " file.");
    target.value = "";
    return;
  }
  const version = generation;
  const url = path();
  agentBusy = true;
  uploadCount++;
  renderAgentControls();
  try {
    await flushSave();
    for (const file of files) {
      if (version !== generation) break;
      agentMessage("Mengunggah " + file.name + "…");
      const asset = await api(url + "/assets/" + crypto.randomUUID() + "?name=" + encodeURIComponent(file.name),
        {method: "PUT", body: file});
      if (version !== generation) break;
      const previous = project.edit_media;
      project.edit_media = [...(previous || []), {...asset, note: ""}];
      try { await flushSave(); }
      catch (error) { if (version === generation) project.edit_media = previous; throw error; }
    }
    if (version === generation) {
      agentDraft = null;
      agentMessage("Media tersimpan di proyek.");
    }
  } catch (error) { if (version === generation) agentMessage(error.message); }
  finally {
    target.value = "";
    agentBusy = false;
    uploadCount--;
    renderEditAgent();
    if (project) renderExport();
  }
};

$("agent-media-label").onchange = ({target}) => {
  if (!agentAsset) return;
  const items = (project.edit_media || []).filter(({id}) => id !== agentAsset.id);
  project.edit_media = [...items, {id: agentAsset.id, name: agentAsset.name, note: target.value.trim()}];
  agentDraft = null;
  changed();
  renderEditAgent();
};

$("agent-remove-media").onclick = () => {
  if (!agentAsset || agentBusy) return;
  project.edit_media = (project.edit_media || []).filter(({id}) => id !== agentAsset.id);
  agentAsset = null;
  agentDraft = null;
  agentPreview = null;
  changed();
  renderEditAgent();
};

$("agent-form").onsubmit = async (event) => {
  event.preventDefault();
  if (agentBusy || !project) return;
  const instruction = $("agent-instruction").value.trim();
  if (!instruction) { agentMessage("Tulis instruksi untuk Agent."); return; }
  const version = generation;
  const url = path();
  agentBusy = true;
  cutPause();
  cutConversation(instruction, "user");
  renderAgentControls();
  agentMessage("Membaca naskah dan media, lalu menyusun linimasa…");
  try {
    await flushSave();
    const draft = await api(url + "/edit-plan", {method: "POST", headers,
      body: JSON.stringify({instruction, script: $("agent-script").value})});
    if (version !== generation) return;
    agentDraft = draft;
    cutHistoryReset();
    cutConversation(draft.summary, "agent");
    selectAgentScene(0);
    agentMessage("Draf siap ditinjau.");
  } catch (error) { if (version === generation) agentMessage(error.message); }
  finally { agentBusy = false; renderEditAgent(); }
};

$("agent-apply").onclick = async () => {
  if (!agentDraft || agentBusy) return;
  const version = generation;
  const url = path();
  const draft = agentDraft;
  const previous = structuredClone(project.chapters);
  agentBusy = true;
  renderAgentControls();
  try {
    if (saveTimer) await flushSave();
    else await saveQueue;
    const updated = await api(url + "/edit-plan/apply", {method: "POST", headers,
      body: JSON.stringify({revision: draft.revision, chapters: draft.chapters})});
    if (version !== generation) return;
    project = updated;
    active = agentScene;
    resultVideo = "";
    agentDraft = null;
    cutHistoryReset();
    cutPast.push(previous);
    agentPreview = null;
    $("agent-script").value = "";
    renderProject();
    agentMessage("Draf diterapkan ke proyek. Hasilnya siap disunting atau diekspor.");
    if (!$("filmcraft-workbench").hidden) sendFilmcraftTimeline();
  } catch (error) { if (version === generation) agentMessage(error.message); }
  finally { agentBusy = false; renderAgentControls(); }
};

$("agent-discard").onclick = () => {
  agentDraft = null;
  cutHistoryReset();
  selectAgentScene(active);
  agentMessage("Draf dibuang.");
  renderEditAgent();
};

$("agent-manual").onclick = () => {
  selectMode("manual");
  renderChapter();
};
$("agent-export").onclick = () => {
  if (running || preparingJob || agentDraft) return;
  cutPause();
  $("scope").value = "all";
  for (const input of $("outputs").querySelectorAll("input")) input.checked = input.value === "video" ||
    (input.value === "subtitle" && project.chapters.some(({script}) => script.trim()));
  $("voice").value = $("agent-voice").value;
  renderExport();
  cutExportMessage("Menyiapkan ekspor…");
  submit("export").catch((error) => cutExportMessage(error.message));
};
