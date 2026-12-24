const cutDefaults = {trim_start: 0, trim_end: null, speed: 1, fit: "crop", transition: "cut",
  duration_locked: false, gain: 1, brightness: 1, contrast: 1, saturation: 1, overlay_position: "top-right", overlay_scale: 28};
const cutMediaLengths = new Map();
const cutPast = [], cutFuture = [];
let cutTime = 0, cutPlaying = false, cutFrame, cutClockStart, cutPositionStart, cutWidths = [];
let cutFit = false, cutControlKey = "";

const cutRows = () => agentDraft?.chapters || project?.chapters || [];
const cutOffset = (index) => cutRows().slice(0, index).reduce((total, row) => total + row.seconds, 0);
const cutTotal = () => cutOffset(cutRows().length);
const cutPlayers = () => [...$("agent-monitor").querySelectorAll("video,audio")];
const cutVideo = (asset) => asset && !agentImage.test(asset.name) && !agentAudio.test(asset.name);
const cutFields = [...$("cut-fields").querySelectorAll("[data-field]")];

function cutClock(value) {
  const tenths = Math.max(0, Math.floor(value * 10 + 0.0001));
  return formatTime(Math.floor(tenths / 10)) + "." + tenths % 10;
}

function cutConversation(message, speaker) {
  if (!message) return;
  const log = $("cut-conversation");
  const line = element("p", message);
  line.dataset.speaker = speaker;
  log.append(line);
  while (log.children.length > 12) log.firstElementChild.remove();
  log.scrollTop = log.scrollHeight;
}

function cutHistoryReset() {
  cutPast.length = 0;
  cutFuture.length = 0;
}

function cutReset() {
  cutPause();
  cutHistoryReset();
  cutMediaLengths.clear();
  $("cut-media-search").value = "";
  $("cut-conversation").replaceChildren();
  cutConversation("Diskusikan urutan bab, trim, tempo, audio, atau warna. Perubahan Agent masuk sebagai draf.", "agent");
  cutExportMessage("");
}

function cutRefreshControls() {
  const rows = cutRows();
  const row = rows[agentScene];
  const disabled = agentBusy || !row;
  $("cut-project").textContent = project?.name || "Proyek tanpa judul";
  $("cut-model-state").textContent = capabilities.ai ? "Model siap" : "Model belum aktif";
  $("cut-fields").disabled = disabled;
  $("cut-add").disabled = disabled || rows.length >= (agentDraft ? 32 : 100) || cutTotal() >= 3600;
  $("cut-delete").disabled = disabled || rows.length <= 1;
  $("cut-duplicate").disabled = $("cut-add").disabled || !row || cutTotal() + row.seconds > 3600;
  $("cut-undo").disabled = disabled || !cutPast.length;
  $("cut-redo").disabled = disabled || !cutFuture.length;
  $("cut-left").disabled = $("cut-prev").disabled = disabled || agentScene <= 0;
  $("cut-right").disabled = $("cut-next").disabled = disabled || agentScene + 1 >= rows.length;
  $("cut-play").disabled = $("cut-seek").disabled = !row;
  const inside = row && Math.round(cutTime - cutOffset(agentScene));
  cutControlKey = agentScene + ":" + (inside ?? "");
  $("cut-split").disabled = disabled || $("cut-add").disabled || !cutVideo(row?.footage) || Boolean(row?.audio) ||
    !inside || inside >= row.seconds;
  $("cut-manual-link").disabled = Boolean(agentDraft);
}

function cutRefreshPlaybackControls() {
  const row = cutRows()[agentScene];
  const key = agentScene + ":" + (row ? Math.round(cutTime - cutOffset(agentScene)) : "");
  if (key !== cutControlKey) cutRefreshControls();
}

function cutRenderInspector() {
  const row = cutRows()[agentScene];
  if (!row) { cutRefreshControls(); return; }
  $("cut-selection").textContent = "Bab " + (agentScene + 1) + " / " + cutRows().length;
  for (const [field, test] of [["footage", (asset) => !agentAudio.test(asset.name)], ["audio", (asset) => agentAudio.test(asset.name)], ["overlay", (asset) => agentImage.test(asset.name)]]) {
    const select = $("cut-" + field);
    const library = agentLibrary();
    for (const chapter of cutRows()) if (chapter[field]) library.set(chapter[field].id, chapter[field]);
    select.replaceChildren(new Option({audio:"Gunakan sumber ekspor", footage:"Tanpa footage", overlay:"Tanpa overlay"}[field], ""),
      ...[...library.values()].filter(test).map((asset) => new Option(asset.name, asset.id)));
  }
  for (const input of cutFields) {
    const field = input.dataset.field;
    const value = row[field] ?? cutDefaults[field] ?? "";
    if (input.type === "checkbox") input.checked = value;
    else input.value = ["audio", "footage", "overlay"].includes(field) ? value.id || "" : value;
    if (input.type === "range") document.querySelector('[data-value="' + field + '"]').textContent = Math.round(Number(value) * 100) + "%";
    input.disabled = ["trim_start", "trim_end", "speed"].includes(field) && !cutVideo(row.footage);
  }
  cutRefreshControls();
}

function cutSeekDisplay(follow = false) {
  $("cut-clock").textContent = cutClock(cutTime);
  $("cut-total").textContent = cutClock(cutTotal());
  const seek = $("cut-seek");
  seek.max = cutTotal() || 1;
  seek.value = cutTime;
  const row = cutRows()[agentScene];
  const head = $("cut-playhead");
  if (head && row) {
    const start = cutWidths.slice(0, agentScene).reduce((sum, width) => sum + width, 52);
    const left = start + (cutTime - cutOffset(agentScene)) / row.seconds * cutWidths[agentScene];
    head.style.left = left + "px";
    if (follow) {
      const view = $("agent-tracks");
      if (left > view.scrollLeft + view.clientWidth - 14 || left < view.scrollLeft + 52) {
        view.scrollLeft = Math.max(0, left - 75);
      }
    }
  }
}

function cutPause() {
  cutPlaying = false;
  cancelAnimationFrame(cutFrame);
  for (const item of cutPlayers()) item.pause();
  $("cut-play").textContent = "▶";
  $("cut-play").setAttribute("aria-label", "Putar linimasa");
}

function cutSyncPlayers() {
  const row = cutRows()[agentScene];
  if (!row || !agentPreview?.row) return;
  const elapsed = Math.max(0, cutTime - cutOffset(agentScene));
  const gain = row.gain ?? 1;
  const voice = $("agent-voice").value;
  for (const player of cutPlayers()) {
    if (!player.readyState || !Number.isFinite(player.duration)) continue;
    const video = player.tagName === "VIDEO";
    const limit = Math.min(video ? row.trim_end || player.duration : player.duration, player.duration);
    const time = video ? (row.trim_start || 0) + elapsed * (row.speed || 1) : elapsed;
    if (Math.abs(time - player.currentTime) > 0.3 || !cutPlaying) player.currentTime = Math.max(0, Math.min(time, limit - 0.02));
    player.muted = gain === 0 || (video && (row.audio || voice !== "recorded"));
    player.volume = Math.min(1, gain);
    if (cutPlaying && time < limit && player.paused) player.play().catch(() => {});
    if ((!cutPlaying || time >= limit) && !player.paused) player.pause();
  }
  const visual = $("agent-monitor").querySelector("video,img:not(.cut-overlay-image)");
  if (visual && row.transition === "fade") {
    const ramp = Math.min(0.35, row.seconds / 3);
    visual.style.opacity = String(Math.max(0, Math.min(1, elapsed / ramp, (row.seconds - elapsed) / ramp)));
  }
}

function cutTint(media, row) {
  if (media && ["IMG", "VIDEO"].includes(media.tagName)) {
    media.style.filter = "brightness(" + (row.brightness ?? 1) + ") contrast(" + (row.contrast ?? 1) +
      ") saturate(" + (row.saturation ?? 1) + ")";
  }
}

function cutPrepareMonitor(row, media, asset) {
  if (!row) return;
  cutTint(media, row);
  if (row.overlay) {
    const layer = element("img");
    layer.className = "cut-overlay-image";
    layer.dataset.position = row.overlay_position || "top-right";
    layer.alt = "";
    layer.src = agentAssetUrl(row.overlay);
    layer.style.setProperty("--overlay-scale", (row.overlay_scale || 28) + "%");
    const stage = element("div", undefined, "cut-overlay-stage");
    stage.dataset.aspect = project.aspect;
    const base = media?.tagName === "AUDIO" ? null : media || $("agent-monitor").firstElementChild;
    if (base) stage.append(base);
    stage.append(layer);
    $("agent-monitor").prepend(stage);
  }
  if (media?.tagName === "VIDEO") {
    media.playbackRate = row.speed || 1;
    media.addEventListener("loadedmetadata", () => {
      if (Number.isFinite(media.duration)) cutMediaLengths.set(asset.id, media.duration);
      cutSyncPlayers();
      cutRefreshControls();
    });
  } else if (media?.tagName === "AUDIO") media.addEventListener("loadedmetadata", cutSyncPlayers);
  if (row.audio && media?.tagName !== "AUDIO") {
    const audio = document.createElement("audio");
    audio.preload = "metadata";
    audio.src = agentAssetUrl(row.audio);
    audio.addEventListener("loadedmetadata", cutSyncPlayers);
    $("agent-monitor").append(audio);
  }
  cutSyncPlayers();
}

function cutSeek(seconds, follow = false) {
  const rows = cutRows();
  if (!rows.length) return;
  cutTime = Math.max(0, Math.min(seconds, cutTotal()));
  let end = 0;
  const index = rows.findIndex((row) => (end += row.seconds) > cutTime);
  const destination = index < 0 ? rows.length - 1 : index;
  if (destination !== agentScene || !agentPreview?.row || (agentPreview.asset !== rows[destination].footage && rows[destination].footage)) {
    selectAgentScene(destination, "visual", true);
  }
  cutSeekDisplay(follow);
  cutRefreshPlaybackControls();
  cutSyncPlayers();
}

function cutTogglePlayback() {
  if (cutPlaying) { cutPause(); return; }
  if (cutTime >= cutTotal()) cutSeek(0);
  cutPlaying = true;
  cutClockStart = performance.now();
  cutPositionStart = cutTime;
  $("cut-play").textContent = "Ⅱ";
  $("cut-play").setAttribute("aria-label", "Jeda linimasa");
  cutSeek(cutTime, true);
  const tick = (now) => {
    if (!cutPlaying) return;
    cutSeek(cutPositionStart + (now - cutClockStart) / 1000, true);
    if (cutTime >= cutTotal()) cutPause();
    else cutFrame = requestAnimationFrame(tick);
  };
  cutFrame = requestAnimationFrame(tick);
}

function cutApplyRows(rows, index) {
  cutPause();
  const row = rows[index];
  const clipOffset = cutTime - cutOffset(agentScene);
  if (agentDraft) {
    agentDraft.chapters = rows;
    agentDraft.summary = "Draf disunting manual · " + rows.length + " bab";
    $("agent-summary").textContent = agentDraft.summary;
  } else {
    project.chapters = rows;
    resultVideo = "";
    cutExportMessage("");
    changed();
  }
  cutTime = cutOffset(index) + Math.min(Math.max(0, clipOffset), Math.max(0, row.seconds - 0.05));
  selectAgentScene(index, "visual", true);
}

function cutEdit(change) {
  if (!project || agentBusy) return;
  const previous = structuredClone(cutRows());
  const next = structuredClone(previous);
  try {
    const index = change(next);
    if (next.reduce((total, row) => total + row.seconds, 0) > 3600) throw new Error("Total target proyek maksimal 60 menit.");
    if (JSON.stringify(next) === JSON.stringify(previous)) return;
    cutPast.push(previous);
    if (cutPast.length > 40) cutPast.shift();
    cutFuture.length = 0;
    cutApplyRows(next, index ?? agentScene);
  } catch (error) {
    agentMessage(error.message);
    cutRenderInspector();
  }
}

function cutMove(from, to) {
  cutEdit((rows) => {
    rows.splice(to, 0, rows.splice(from, 1)[0]);
    return to;
  });
}

function cutHistory(from, to) {
  if (!from.length || agentBusy) return;
  to.push(structuredClone(cutRows()));
  const rows = from.pop();
  cutApplyRows(rows, Math.min(agentScene, rows.length - 1));
}

function cutAssign(row, field, asset) {
  if (row[field]?.id === asset?.id) return;
  row[field] = asset ? {id: asset.id, name: asset.name} : null;
  if (field === "footage") Object.assign(row, {trim_start: 0, trim_end: null, speed: 1, motif: null});
}

function cutBuildTimeline() {
  const rows = cutRows();
  const timeline = $("agent-tracks");
  const stack = element("div");
  stack.id = "cut-track-stack";
  const head = element("div");
  head.id = "cut-playhead";
  head.setAttribute("aria-hidden", "true");
  const zoom = Number($("cut-zoom").value);
  cutWidths = rows.map((row) => cutFit ? Math.max(32, row.seconds / cutTotal() * (timeline.clientWidth - 54)) : Math.max(54, row.seconds * zoom));
  stack.style.setProperty("--agent-columns", "52px " + cutWidths.map((width) => width + "px").join(" "));
  $("agent-timeline-status").textContent = rows.length + " bab · " + cutClock(cutTotal()) + (agentDraft ? " · draf" : "");
  for (const [kind, label] of [["time", "Waktu"], ["overlay", "V2"], ["visual", "V1"], ["audio", "A1"], ["script", "Teks"]]) {
    const track = element("div", undefined, "agent-track");
    track.dataset.kind = kind;
    track.append(element("span", label));
    rows.forEach((row, index) => {
      const content = {time: cutClock(cutOffset(index)), visual: row.footage?.name, overlay: row.overlay?.name, audio: row.audio?.name,
        script: row.script ? row.title || "Naskah" : null}[kind];
      const cell = element("button", content || "—", "agent-cell");
      cell.type = "button";
      cell.setAttribute("aria-pressed", String(index === agentScene));
      cell.setAttribute("aria-label", label + " · " + (row.title || "Bab " + (index + 1)) + " · " + (content || "kosong"));
      cell.classList.toggle("has-media", Boolean(content));
      cell.title = content || "Kosong";
      cell.onclick = (event) => {
        if (kind === "time" && event.detail) {
          cutPause();
          const box = cell.getBoundingClientRect();
          cutSeek(cutOffset(index) + (event.clientX - box.left) / box.width * row.seconds, true);
        } else selectAgentScene(index, kind);
        timeline.querySelector('[data-kind="' + kind + '"]')?.children[index + 1]?.focus({preventScroll: true});
      };
      if (["visual", "audio", "overlay"].includes(kind)) {
        cell.draggable = kind === "visual";
        cell.ondragstart = (event) => {
          event.dataTransfer.setData("application/x-astrine-scene", row.id);
          event.dataTransfer.effectAllowed = "move";
        };
        cell.ondragover = (event) => {
          if (agentBusy || !event.dataTransfer.types.some((type) =>
            type === "application/x-astrine-media" || (kind === "visual" && type === "application/x-astrine-scene"))) return;
          event.preventDefault();
          cell.dataset.drop = "true";
        };
        cell.ondragleave = () => { delete cell.dataset.drop; };
        cell.ondrop = (event) => {
          event.preventDefault();
          delete cell.dataset.drop;
          const asset = agentLibrary().get(event.dataTransfer.getData("application/x-astrine-media"));
          if (asset && (kind === "overlay" ? agentImage.test(asset.name) : (kind === "audio") === agentAudio.test(asset.name))) {
            cutEdit((items) => { cutAssign(items[index], kind === "visual" ? "footage" : kind, asset); return index; });
          } else if (asset) agentMessage("Gunakan gambar untuk V2, footage untuk V1, dan audio untuk A1.");
          else {
            const from = rows.findIndex((item) => item.id === event.dataTransfer.getData("application/x-astrine-scene"));
            if (from >= 0 && from !== index) cutMove(from, index);
          }
        };
      }
      track.append(cell);
    });
    stack.append(track);
  }
  stack.append(head);
  timeline.replaceChildren(stack);
  const row = rows[agentScene];
  $("agent-scene-detail").textContent = row ? (row.title || "Bab " + (agentScene + 1)) + " · " + row.seconds + " dtk" : "";
  cutRefreshControls();
  cutSeekDisplay();
}

function cutExportMessage(message) {
  $("cut-export-status").textContent = message;
  if (!message || message === "Menyiapkan ekspor…") $("cut-download").hidden = true;
}

function cutExportResult(result, url) {
  const video = result.files.find((file) => file.name === "video.mp4");
  if (!video) return;
  const link = $("cut-download");
  link.href = url + "/files/video.mp4?download=true";
  link.download = "video.mp4";
  link.hidden = false;
  cutExportMessage("Render selesai.");
}

$("cut-play").onclick = cutTogglePlayback;
$("cut-prev").onclick = () => selectAgentScene(agentScene - 1);
$("cut-next").onclick = () => selectAgentScene(agentScene + 1);
$("cut-seek").oninput = (event) => { cutPause(); cutSeek(Number(event.target.value), true); };
$("cut-zoom").oninput = () => { cutFit = false; $("cut-fit").setAttribute("aria-pressed", "false"); cutBuildTimeline(); };
$("cut-fit").onclick = () => { cutFit = !cutFit; $("cut-fit").setAttribute("aria-pressed", String(cutFit)); cutBuildTimeline(); };
window.addEventListener("resize", () => { if (cutFit && !$("agent-workspace").hidden) cutBuildTimeline(); });
$("cut-media-search").oninput = renderAgentLibrary;
$("cut-left").onclick = () => cutMove(agentScene, agentScene - 1);
$("cut-right").onclick = () => cutMove(agentScene, agentScene + 1);
$("cut-undo").onclick = () => cutHistory(cutPast, cutFuture);
$("cut-redo").onclick = () => cutHistory(cutFuture, cutPast);
$("cut-manual-link").onclick = () => $("agent-manual").click();
$("cut-add").onclick = () => cutEdit((rows) => {
  rows.splice(agentScene + 1, 0, makeChapter("Bab baru", Math.min(5, 3600 - cutTotal())));
  return agentScene + 1;
});
$("cut-duplicate").onclick = () => cutEdit((rows) => {
  const row = rows[agentScene];
  rows.splice(agentScene + 1, 0, {...row, id: crypto.randomUUID()});
  return agentScene + 1;
});
$("cut-delete").onclick = () => cutEdit((rows) => {
  rows.splice(agentScene, 1);
  return Math.min(agentScene, rows.length - 1);
});
$("cut-split").onclick = () => cutEdit((rows) => {
  const row = rows[agentScene];
  const left = Math.round(cutTime - cutOffset(agentScene));
  const start = row.trim_start || 0;
  const middle = Math.round((start + left * (row.speed || 1)) * 1000) / 1000;
  const length = cutMediaLengths.get(row.footage.id);
  const end = Math.min(3600, row.trim_end || Infinity, length || Infinity);
  if ((!length && !row.trim_end) || middle >= end || left < 1 || left >= row.seconds) {
    throw new Error("Putar klip dan pilih posisi belah di dalam bagian footage.");
  }
  const words = row.script.match(/\S+\s*/g) || [];
  const boundary = Math.round(words.length * left / row.seconds);
  const right = {...row, id: crypto.randomUUID(), title: (row.title + " · lanjutan").slice(0, 180),
    seconds: row.seconds - left, trim_start: middle, duration_locked: true, script: words.slice(boundary).join("").trim()};
  Object.assign(row, {seconds: left, trim_end: middle, duration_locked: true, script: words.slice(0, boundary).join("").trim()});
  rows.splice(agentScene + 1, 0, right);
  return agentScene;
});

for (const input of cutFields) {
  const field = input.dataset.field;
  if (input.type === "range") input.oninput = () => {
    document.querySelector('[data-value="' + field + '"]').textContent = Math.round(Number(input.value) * 100) + "%";
    if (field !== "gain" && agentPreview?.row) {
      cutTint($("agent-monitor").querySelector("video,img"), {...cutRows()[agentScene], [field]: Number(input.value)});
    }
  };
  input.onchange = () => cutEdit((rows) => {
    const row = rows[agentScene];
    if (["footage", "audio", "overlay"].includes(field)) {
      cutAssign(row, field, agentLibrary().get(input.value) || cutRows().find((item) => item[field]?.id === input.value)?.[field]);
      return;
    }
    if (!input.checkValidity() || (["seconds", "overlay_scale"].includes(field) && !input.value)) throw new Error("Nilai klip di luar rentang.");
    row[field] = input.type === "checkbox" ? input.checked : ["number", "range"].includes(input.type) ?
      (input.value === "" ? cutDefaults[field] : Number(input.value)) : input.value;
    const sourceLength = cutMediaLengths.get(row.footage?.id);
    if ((row.trim_end != null && row.trim_end <= (row.trim_start || 0)) ||
      (sourceLength && ((row.trim_start || 0) >= sourceLength || (row.trim_end || 0) > sourceLength + 0.01))) {
      throw new Error("Posisi masuk dan keluar harus berada dalam durasi footage.");
    }
    if (field === "seconds") row.duration_locked = true;
    if (["trim_start", "trim_end", "speed"].includes(field) && !row.duration_locked && !row.audio && (row.trim_end || sourceLength)) {
      row.seconds = Math.max(1, Math.min(1200, Math.round(((row.trim_end || sourceLength) - (row.trim_start || 0)) / (row.speed || 1))));
    }
  });
}
$("cut-reset-color").onclick = () => cutEdit((rows) => {
  Object.assign(rows[agentScene], {brightness: 1, contrast: 1, saturation: 1});
});
$("agent-voice").onchange = cutSyncPlayers;
for (const tab of $("cut-inspector-tabs").querySelectorAll("button")) tab.onclick = () => {
  for (const other of tab.parentElement.children) other.setAttribute("aria-pressed", String(tab === other));
  for (const pane of $("cut-fields").children) pane.hidden = pane.dataset.pane !== tab.dataset.view;
};
$("agent-workspace").dataset.followTheme = String(localStorage.getItem(prefs + "cut-follow-theme") === "true");
$("cut-theme").setAttribute("aria-pressed", $("agent-workspace").dataset.followTheme);
$("cut-theme").onclick = () => {
  const value = String($("agent-workspace").dataset.followTheme !== "true");
  $("agent-workspace").dataset.followTheme = value;
  $("cut-theme").setAttribute("aria-pressed", value);
  localStorage.setItem(prefs + "cut-follow-theme", value);
};
const updateCutSave = () => { $("cut-save-state").textContent = $("save-status").textContent; };
new MutationObserver(updateCutSave).observe($("save-status"), {childList: true, characterData: true, subtree: true});
updateCutSave();
document.addEventListener("keydown", (event) => {
  if ($("agent-workspace").hidden || event.target.closest("input, textarea, select, [contenteditable]")) return;
  if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "z") {
    event.preventDefault();
    $(event.shiftKey ? "cut-redo" : "cut-undo").click();
  } else if (event.code === "Space" && !event.target.closest("button, a, summary")) {
    event.preventDefault();
    $("cut-play").click();
  } else if (event.key === "Delete" && event.target.closest("#agent-tracks")) {
    event.preventDefault();
    $("cut-delete").click();
  }
});
