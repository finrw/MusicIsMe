// Cadangan otomatis playlist, Like, dan lirik ke satu file di folder HP (lagu tidak ikut).
const AUTO_FILE = "MusicIsMe-data.json";
let autoFolder = null, autoMemory = {}, autoSeen = new Set(), autoLast = "", autoBusy = false;

const autoButton = document.createElement("button");
autoButton.type = "button";
autoButton.textContent = "Aktifkan cadangan otomatis";
const autoStatus = document.createElement("p");
autoStatus.setAttribute("role", "status");
autoStatus.textContent = "Otomatis: belum aktif. Berisi playlist, Like, dan lirik (tanpa file lagu).";
document.querySelector("#musicLocalBackupPanel h3").after(autoButton, autoStatus);

// Pilihan folder disimpan di database kecil terpisah
function autoSetting(mode, action) {
  return new Promise((resolve, reject) => {
    const open = indexedDB.open("music-is-me-settings", 1);
    open.onupgradeneeded = () => open.result.createObjectStore("settings");
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      const request = action(open.result.transaction("settings", mode).objectStore("settings"));
      request.onsuccess = () => { open.result.close(); resolve(request.result); };
      request.onerror = () => reject(request.error);
    };
  });
}

async function readAutoFile() {
  try {
    const handle = await autoFolder.getFileHandle(AUTO_FILE);
    return JSON.parse(await (await handle.getFile()).text());
  } catch (error) {
    if (error.name === "NotFoundError") return null;
    throw error; // file ada tapi tidak terbaca: jangan ditimpa
  }
}

async function syncAuto() {
  if (!autoFolder || autoBusy || !db || localBackupBusy) return;
  autoBusy = true;
  try {
    const tracks = await dbRequest("readonly", store => store.getAll());
    let restored = 0;
    for (const track of tracks) {
      const old = autoMemory[track.name];
      // Lagu yang baru masuk (misalnya setelah pindai ulang) mendapat Like dan playlist lamanya
      if (old && !autoSeen.has(track.name)) {
        track.liked = !!(track.liked || old.liked);
        track.playlists = [...new Set([...(track.playlists || []), ...(old.playlists || [])])];
        await dbRequest("readwrite", store => store.put(track));
        restored++;
      }
      autoSeen.add(track.name);
      autoMemory[track.name] = {liked: !!track.liked, playlists: track.playlists || []};
    }
    if (restored) await refreshTracks();
    const lyrics = await lyricsRequest("readonly", store => store.getAll());
    const body = JSON.stringify({tracks: autoMemory, lyrics});
    if (body !== autoLast) {
      const handle = await autoFolder.getFileHandle(AUTO_FILE, {create: true});
      const writer = await handle.createWritable();
      await writer.write(body);
      await writer.close();
      autoLast = body;
      autoStatus.textContent = `Otomatis aktif. Tersimpan ${new Date().toLocaleTimeString("id-ID")} di folder “${autoFolder.name}”.`;
    }
  } catch (error) {
    autoStatus.textContent = "Cadangan otomatis gagal. Tekan tombolnya dan pilih folder lagi.";
    autoFolder = null;
    autoButton.hidden = false;
  } finally {
    autoBusy = false;
  }
}

async function startAuto(folder, firstTime) {
  autoFolder = folder;
  const data = await readAutoFile();
  autoMemory = data?.tracks || {};
  const tracks = await dbRequest("readonly", store => store.getAll());
  autoSeen = new Set(firstTime ? [] : tracks.map(t => t.name));
  if (firstTime && data?.lyrics) {
    const have = new Set((await lyricsRequest("readonly", s => s.getAll())).map(l => `${l.title}|${l.lyrics}`));
    for (const {id, ...item} of data.lyrics) {
      if (!have.has(`${item.title}|${item.lyrics}`)) await lyricsRequest("readwrite", s => s.add(item));
    }
    refreshOfflineLyrics();
  }
  autoLast = "";
  autoButton.hidden = true;
  await syncAuto();
}

autoButton.addEventListener("click", async () => {
  if (!window.showDirectoryPicker) {
    autoStatus.textContent = "Browser ini belum mendukung cadangan otomatis.";
    return;
  }
  try {
    const saved = await autoSetting("readonly", s => s.get("folder")).catch(() => null);
    if (saved && autoButton.dataset.resume && await saved.requestPermission({mode: "readwrite"}) === "granted") {
      return await startAuto(saved, false);
    }
    const folder = await window.showDirectoryPicker({mode: "readwrite"});
    await startAuto(folder, true);
    await autoSetting("readwrite", s => s.put(folder, "folder"));
  } catch (error) {
    delete autoButton.dataset.resume;
    if (error.name !== "AbortError") autoStatus.textContent = "Folder tidak bisa dipakai. Pilih folder lain.";
  }
});

(async () => {
  const saved = await autoSetting("readonly", s => s.get("folder")).catch(() => null);
  if (!saved) return;
  while (!db) await new Promise(done => setTimeout(done, 200));
  if (await saved.queryPermission({mode: "readwrite"}) === "granted") return startAuto(saved, false);
  autoButton.dataset.resume = "1";
  autoButton.textContent = "Lanjutkan cadangan otomatis";
  autoStatus.textContent = "Ketuk untuk mengizinkan folder cadangan lagi.";
})().catch(() => {});

setInterval(syncAuto, 5000);
document.addEventListener("visibilitychange", () => { if (document.hidden) syncAuto(); });
