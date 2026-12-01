let filmcraftSending = false;
const filmcraftFrame = $("filmcraft-editor");

function openFilmcraftEditor() {
  if (!filmcraftFrame.hasAttribute("src")) filmcraftFrame.src = "/craft/filmcraft/?empty";
}

$("filmcraft-switch").onclick = () => {
  const legacy = $("astrine-workbench");
  legacy.hidden = !legacy.hidden;
  $("filmcraft-workbench").hidden = !legacy.hidden;
  $("filmcraft-switch").setAttribute("aria-pressed", String(!legacy.hidden));
  $("filmcraft-switch").textContent = legacy.hidden ? "Kontrol Astrine" : "Kembali ke FilmCraft";
  if (!legacy.hidden) renderEditAgent();
};

async function sendFilmcraftTimeline() {
  if (filmcraftSending || !project) return;
  const status = $("filmcraft-status");
  const host = filmcraftFrame.contentWindow;
  const version = generation;
  filmcraftSending = true;
  $("filmcraft-send").disabled = true;
  try {
    if (!host) throw new Error("FilmCraft belum terbuka.");
    const deadline = Date.now() + 45000;
    while (!host.filmcraftLoad?.readyMs) {
      if (version !== generation) return;
      if (host.filmcraftLoad?.error || Date.now() >= deadline) {
        throw new Error("FilmCraft belum siap. Draf tersimpan di Astrine. Coba Kirim linimasa setelah editor terbuka.");
      }
      status.textContent = "Menunggu FilmCraft siap…";
      await new Promise((resolve) => setTimeout(resolve, 250));
    }
    if (saveTimer) await flushSave();
    else await saveQueue;
    status.textContent = "Menyiapkan linimasa dan media…";
    const {timeline, assets} = await api(path() + "/filmcraft-timeline");
    const transfer = new host.DataTransfer();
    for (const asset of assets) {
      if (version !== generation) return;
      const response = await fetch(agentAssetUrl(asset));
      if (!response.ok) throw new Error("Media tidak dapat dibaca: " + asset.name);
      const blob = await response.blob();
      transfer.items.add(new host.File([blob], asset.filename, {type: blob.type}));
    }
    if (version !== generation || host !== filmcraftFrame.contentWindow) return;
    transfer.items.add(new host.File([JSON.stringify(timeline)], "linimasa-astrine.otio", {type: "application/json"}));
    host.dispatchEvent(new host.DragEvent("drop", {dataTransfer: transfer, bubbles: true, cancelable: true}));
    status.textContent = "Linimasa dan media dikirim. Periksa hasil impor di FilmCraft.";
  } catch (error) { status.textContent = error.message; }
  finally { filmcraftSending = false; $("filmcraft-send").disabled = false; }
}

$("filmcraft-send").onclick = sendFilmcraftTimeline;
$("filmcraft-return").onchange = async ({target}) => {
  const files = [...target.files];
  if (!project || !files.length) return;
  const url = path();
  const version = generation;
  const status = $("filmcraft-status");
  target.disabled = true;
  try {
    if (agentLibrary().size + files.length > agentMediaLimit) throw new Error("Pustaka proyek tidak cukup.");
    await flushSave();
    for (const file of files) {
      if (version !== generation) return;
      const asset = await api(url + "/assets/" + crypto.randomUUID() + "?name=" + encodeURIComponent(file.name),
        {method: "PUT", body: file});
      if (version !== generation) return;
      const previous = project.edit_media;
      project.edit_media = [...(previous || []), {...asset, note: "Hasil FilmCraft"}];
      try { await flushSave(); }
      catch (error) { if (version === generation) project.edit_media = previous; throw error; }
    }
    status.textContent = "Hasil tersimpan di pustaka proyek Astrine.";
  } catch (error) { if (version === generation) status.textContent = error.message; }
  finally { target.value = ""; target.disabled = false; }
};
