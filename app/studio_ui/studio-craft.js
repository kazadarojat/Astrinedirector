const craftDescriptions = {
  filmcraft: "FilmCraft adalah ruang utama Editor AI. Kirim linimasa langsung dari sana, atau unduh paket OTIO untuk proyek yang lebih besar.",
  anicraft: "Buka AniCraft di Windows untuk menggambar dan menganimasikan aset. Kembalikan hasil PNG atau video ke pustaka Astrine.",
  effectcraft: "Gunakan EffectCraft untuk komposisi, keyframe, dan efek. Ekstrak media dari paket proyek dan impor hasil render kembali.",
};
let activeCraft = "filmcraft", craftReady = {}, craftUploading = false;

function updateCraft() {
  for (const item of $("craft-workspace").querySelectorAll("[data-craft]")) {
    item.setAttribute("aria-pressed", String(item.dataset.craft === activeCraft));
  }
  $("craft-description").textContent = craftDescriptions[activeCraft];
  $("craft-open").disabled = !craftReady[activeCraft];
  $("craft-open").textContent = activeCraft === "anicraft" ? "Buka AniCraft di Windows" : "Buka editor lokal";
  const bundle = $("craft-package");
  bundle.hidden = !project;
  bundle.href = path() + "/package" + (activeCraft === "filmcraft" ? "?filmcraft=true" : "");
  bundle.textContent = activeCraft === "filmcraft" ? "Unduh linimasa OTIO dan media" : "Unduh paket media proyek";
  $("craft-return").disabled = !project || craftUploading;
  $("craft-send").hidden = activeCraft !== "effectcraft" || !project?.chapters[active]?.footage;
  $("craft-send").disabled = !craftReady.effectcraft;
}

async function refreshCraft() {
  updateCraft();
  try {
    craftReady = await api("/api/craft");
    updateCraft();
    $("craft-status").textContent = craftReady[activeCraft] ? "" : "Paket editor belum dipasang.";
  } catch (error) { $("craft-status").textContent = error.message; }
}

$("mode-craft").onclick = () => selectMode("craft");
for (const item of $("craft-workspace").querySelectorAll("[data-craft]")) item.onclick = () => {
  activeCraft = item.dataset.craft;
  const frame = $("craft-frame");
  frame.hidden = true;
  refreshCraft();
};
$("craft-open").onclick = async () => {
  try {
    if (activeCraft === "filmcraft") {
      selectMode("agent");
      if (!$("astrine-workbench").hidden) $("filmcraft-switch").click();
      return;
    }
    if (activeCraft === "anicraft") {
      await api("/api/craft/anicraft/open", {method: "POST"});
      $("craft-status").textContent = "AniCraft dibuka di Windows.";
      return;
    }
    const frame = $("craft-frame");
    const url = "/craft/" + activeCraft + "/" + (activeCraft === "effectcraft" ? "?nosw=1" : "");
    if (frame.getAttribute("src") !== url) frame.src = url;
    frame.title = activeCraft === "filmcraft" ? "FilmCraft" : "EffectCraft";
    frame.hidden = false;
  } catch (error) { $("craft-status").textContent = error.message; }
};
$("craft-send").onclick = async () => {
  const button = $("craft-send");
  button.disabled = true;
  try {
    const asset = project?.chapters[active]?.footage;
    const frame = $("craft-frame");
    const effect = frame.contentWindow?.effectcraft;
    if (!effect || !frame.contentWindow.effectcraftLoad?.readyMs || frame.hidden) {
      $("craft-open").click();
      throw new Error("Buka EffectCraft dan tunggu sampai editornya siap, lalu kirim footage.");
    }
    const response = await fetch(agentAssetUrl(asset));
    if (!response.ok) throw new Error("Footage bab tidak tersedia.");
    if (Number(response.headers.get("Content-Length")) > 100 * 1024 ** 2) throw new Error("Maksimal 100 MB per kiriman.");
    const file = await response.blob();
    if (file.size > 100 * 1024 ** 2) throw new Error("Maksimal 100 MB per kiriman.");
    await effect.addFile(file, asset.name);
    $("craft-status").textContent = "Footage dikirim ke EffectCraft.";
  } catch (error) { $("craft-status").textContent = error.message; }
  finally { updateCraft(); }
};
$("craft-cut").onclick = () => selectMode("agent");
$("craft-return").onchange = async ({target}) => {
  const files = [...target.files];
  if (!project || !files.length) return;
  const url = path();
  const version = generation;
  craftUploading = true;
  updateCraft();
  try {
    if (agentLibrary().size + files.length > agentMediaLimit) throw new Error("Ruang pustaka proyek tidak cukup.");
    await flushSave();
    for (const file of files) {
      $("craft-status").textContent = "Mengimpor " + file.name + "…";
      const asset = await api(url + "/assets/" + crypto.randomUUID() + "?name=" + encodeURIComponent(file.name),
        {method: "PUT", body: file});
      if (version !== generation) return;
      const previous = project.edit_media;
      project.edit_media = [...(previous || []), {...asset, note: "Hasil editor Craft"}];
      try { await flushSave(); }
      catch (error) { if (version === generation) project.edit_media = previous; throw error; }
    }
    $("craft-status").textContent = "Hasil tersimpan di pustaka proyek.";
    $("craft-cut").hidden = false;
  } catch (error) { if (version === generation) $("craft-status").textContent = error.message; }
  finally { craftUploading = false; target.value = ""; updateCraft(); }
};
