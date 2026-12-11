const tabs = document.querySelectorAll(".tab");
const youtubePanel = document.getElementById("youtubePanel");
const offlinePanel = document.getElementById("offlinePanel");
tabs.forEach(tab => tab.addEventListener("click", () => {
  tabs.forEach(t => t.classList.toggle("active", t === tab));
  youtubePanel.classList.toggle("hidden", tab.dataset.tab !== "youtube");
  offlinePanel.classList.toggle("hidden", tab.dataset.tab !== "offline");
}));

const searchForm = document.getElementById("searchForm");
const searchInput = document.getElementById("searchInput");
const searchStatus = document.getElementById("searchStatus");
const results = document.getElementById("results");
let ytReady = false;
let ytPlayer = null;

window.onYouTubeIframeAPIReady = () => { ytReady = true; };
const ytScript = document.createElement("script");
ytScript.src = "https://www.youtube.com/iframe_api";
document.head.appendChild(ytScript);

searchForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  const query = searchInput.value.trim();
  if (!query) return;
  if (GAS_API_URL.startsWith("PASTE_")) {
    searchStatus.textContent = "Backend belum dipasang. Ikuti langkah pemasangan GAS di README.";
    return;
  }
  searchStatus.textContent = "Sedang mencari…";
  results.replaceChildren();
  try {
    const response = await fetch(`${GAS_API_URL}?action=search&q=${encodeURIComponent(query)}`);
    const data = await response.json();
    if (!data.items || !data.items.length) {
      searchStatus.textContent = "Tidak ada hasil. Periksa kata kunci atau kuota API.";
      return;
    }
    searchStatus.textContent = `${data.items.length} hasil ditemukan`;
    data.items.forEach(item => {
      const card = document.createElement("article");
      card.className = "result";
      const img = document.createElement("img");
      img.src = item.thumbnail || "";
      img.alt = "";
      const info = document.createElement("div");
      info.className = "result-info";
      const title = document.createElement("div");
      title.className = "result-title";
      title.textContent = item.title;
      const channel = document.createElement("div");
      channel.className = "result-channel";
      channel.textContent = item.channelTitle || "";
      info.append(title, channel);
      const actions = document.createElement("div");
      actions.style.display = "grid";
      actions.style.gap = "5px";
      const play = document.createElement("button");
      play.className = "play-btn";
      play.textContent = "Putar";
      play.addEventListener("click", () => playYoutube(item.videoId, item.title));
      const lyrics = document.createElement("button");
      lyrics.className = "play-btn";
      lyrics.textContent = "Lirik";
      lyrics.addEventListener("click", () => openLyricsEditor(item.title, item.channelTitle || ""));
      actions.append(play, lyrics);
      card.append(img, info, actions);
      results.append(card);
    });
  } catch (error) {
    searchStatus.textContent = "Pencarian gagal. Periksa URL GAS dan deployment.";
  }
});

function playYoutube(videoId, title) {
  document.getElementById("youtubePlayerWrap").classList.remove("hidden");
  document.getElementById("videoLink").value = `https://youtu.be/${videoId}`;
  document.getElementById("linkRow").classList.remove("hidden");
  document.getElementById("copyLinkBtn").textContent = "Salin link";
  document.getElementById("youtubePlayerWrap").scrollIntoView({behavior: "smooth", block: "nearest"});
  document.getElementById("nowPlaying").textContent = `Diputar: ${title}`;
  if (!ytReady) {
    document.getElementById("nowPlaying").textContent = "Pemutar YouTube sedang dimuat. Coba tekan Putar lagi sebentar.";
    return;
  }
  if (!ytPlayer) {
    ytPlayer = new YT.Player("youtubePlayer", {
      videoId,
      playerVars: {playsinline: 1, rel: 0},
      events: {
        onStateChange: event => { if (event.data === YT.PlayerState.PLAYING) audioPlayer.pause(); },
        onError: () => { document.getElementById("nowPlaying").textContent = "Video ini tidak dapat diputar di pemutar tertanam."; }
      }
    });
  } else {
    ytPlayer.loadVideoById(videoId);
  }
}

document.getElementById("copyLinkBtn").addEventListener("click", async event => {
  const button = event.currentTarget;
  const input = document.getElementById("videoLink");
  try {
    await navigator.clipboard.writeText(input.value);
  } catch (error) {
    input.select();
    document.execCommand("copy");
  }
  button.textContent = "Tersalin ✓";
});

// Koleksi offline lokal menggunakan IndexedDB.
const DB_NAME = "my-music-db";
const STORE = "tracks";
const LYRICS_STORE = "lyrics";
let db;
let selectedLyrics = {title: "Lirik lagu", artist: ""};
const offlineStatus = document.getElementById("offlineStatus");
const offlineList = document.getElementById("offlineList");
const audioPlayer = document.getElementById("audioPlayer");
let currentObjectUrl = null;
let pendingRevokeUrl = null;

const lyricsPanel = document.getElementById("lyricsPanel");
const lyricsTitle = document.getElementById("lyricsTitle");
const lyricsEditor = document.getElementById("lyricsEditor");
const lyricsStatus = document.getElementById("lyricsStatus");
const offlineLyricsList = document.getElementById("offlineLyricsList");

function openLyricsEditor(title, artist) {
  selectedLyrics = {title, artist};
  lyricsTitle.textContent = `${title} — ${artist}`;
  lyricsEditor.value = "";
  lyricsStatus.textContent = "Tempel lirik dari sumber yang berizin, lalu tekan Simpan agar tersedia offline.";
  lyricsPanel.classList.remove("hidden");
  lyricsPanel.scrollIntoView({behavior:"smooth", block:"start"});
}

function openDb() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 1);
    request.onupgradeneeded = () => {
      const database = request.result;
      if (!database.objectStoreNames.contains(STORE)) database.createObjectStore(STORE, {keyPath: "id", autoIncrement: true});
      if (!database.objectStoreNames.contains(LYRICS_STORE)) database.createObjectStore(LYRICS_STORE, {keyPath: "id", autoIncrement: true});
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

function dbRequest(mode, action) {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, mode);
    const request = action(tx.objectStore(STORE));
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

function lyricsRequest(mode, action) {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(LYRICS_STORE, mode);
    const request = action(tx.objectStore(LYRICS_STORE));
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

document.getElementById("saveLyricsBtn").addEventListener("click", async () => {
  const lyrics = lyricsEditor.value.trim();
  if (!lyrics) {
    lyricsStatus.textContent = "Isi atau tempel lirik terlebih dahulu.";
    return;
  }
  await lyricsRequest("readwrite", store => store.add({...selectedLyrics, lyrics, savedAt: Date.now()}));
  lyricsStatus.textContent = "Lirik tersimpan di perangkat ini dan bisa dibaca offline.";
  refreshOfflineLyrics();
});

async function refreshOfflineLyrics() {
  if (!db) return;
  const items = await lyricsRequest("readonly", store => store.getAll());
  offlineLyricsList.replaceChildren();
  if (!items.length) {
    const empty = document.createElement("li");
    empty.className = "hint";
    empty.textContent = "Belum ada lirik tersimpan.";
    offlineLyricsList.append(empty);
    return;
  }
  items.forEach(item => {
    const li = document.createElement("li");
    li.className = "offline-item";
    const name = document.createElement("strong");
    name.textContent = `${item.title} — ${item.artist}`;
    const actions = document.createElement("div");
    actions.style.display = "flex";
    actions.style.gap = "6px";
    const read = document.createElement("button");
    read.textContent = "Baca";
    read.addEventListener("click", () => {
      selectedLyrics = {title:item.title, artist:item.artist};
      lyricsTitle.textContent = `${item.title} — ${item.artist}`;
      lyricsEditor.value = item.lyrics;
      lyricsStatus.textContent = "Lirik tersimpan · tersedia offline.";
      lyricsPanel.classList.remove("hidden");
      document.querySelector('[data-tab="youtube"]').click();
      lyricsPanel.scrollIntoView({behavior:"smooth", block:"start"});
    });
    const remove = document.createElement("button");
    remove.textContent = "Hapus";
    remove.addEventListener("click", async () => {
      await lyricsRequest("readwrite", store => store.delete(item.id));
      refreshOfflineLyrics();
    });
    actions.append(read, remove);
    li.append(name, actions);
    offlineLyricsList.append(li);
  });
}

// Antrean putar: urut atau acak
let playlist = [];
let currentId = null;
let shuffle = false;
let loopMode = "all"; // all | one | off
let filter = "";      // "" = semua, "liked", atau "p:nama"
const filterSelect = document.getElementById("filterSelect");
let played = [];
let autoStartedAt = 0;
let resumeTries = 0;

function clearAutoResume() {
  autoStartedAt = 0;
  resumeTries = 0;
}

function playTrack(track, remember = true) {
  if (!track) return;
  if (remember && currentId !== null) played.push(currentId);
  currentId = track.id;

  const previousUrl = currentObjectUrl;
  currentObjectUrl = URL.createObjectURL(track.blob);
  audioPlayer.src = currentObjectUrl;

  if (previousUrl) {
    clearTimeout(pendingRevokeUrl);
    pendingRevokeUrl = setTimeout(() => URL.revokeObjectURL(previousUrl), 1500);
  }

  audioPlayer.play().catch(error => {
    if (error.name === "AbortError") return;
    if (document.hidden && error.name === "NotAllowedError") {
      showPlayProblem("Pemutaran di latar belakang dijeda oleh HP/browser. Nyalakan layar atau tekan Putar.");
      return;
    }
    showPlayProblem(`Tidak bisa lanjut otomatis (${error.name}). Ketuk tombol putar.`);
  });

  document.getElementById("trackNow").textContent = `Diputar: ${track.name}`;
  showLyrics(track);

  if ("mediaSession" in navigator) {
    navigator.mediaSession.metadata = new MediaMetadata({
      title: track.name,
      artist: "Music Is Me"
    });
    navigator.mediaSession.playbackState = "playing";
  }
}

// Lirik lagu yang diputar: dari simpanan dulu, kalau belum ada cari di LRCLIB
async function showLyrics(track) {
  const box = document.getElementById("nowLyrics");
  const info = document.getElementById("nowLyricsInfo");
  const text = document.getElementById("nowLyricsText");
  const action = document.getElementById("nowLyricsAction");
  const render = (message, lyrics = "", label = "", onClick = null) => {
    info.textContent = message;
    text.textContent = lyrics;
    text.scrollTop = 0;
    action.textContent = label;
    action.onclick = onClick;
    action.classList.toggle("hidden", !label);
  };
  const write = () => {
    openLyricsEditor(track.name, "");
    document.querySelector('[data-tab="youtube"]').click();
    lyricsPanel.scrollIntoView({behavior: "smooth"});
  };
  box.classList.remove("hidden");
  render("Mencari lirik…");
  try {
    const saved = (await lyricsRequest("readonly", store => store.getAll())).filter(item => item.title === track.name).pop();
    let found = saved;
    if (!found) {
      const query = track.name
        .replace(/\.[a-z0-9]{2,4}$/i, "")
        .replace(/\(.*?\)|\[.*?\]/g, " ")
        .replace(/official|lyrics?|video|audio|[_\-|]+/gi, " ")
        .replace(/\s+/g, " ").trim();
      const response = await fetch(`https://lrclib.net/api/search?q=${encodeURIComponent(query)}`);
      if (!response.ok) throw new Error(response.status);
      const match = (await response.json()).find(item => item.plainLyrics);
      if (match) {
        found = {title: track.name, artist: `${match.artistName}, ${match.trackName}`, lyrics: match.plainLyrics, savedAt: Date.now()};
        found.id = await lyricsRequest("readwrite", store => store.add({...found}));
        refreshOfflineLyrics();
      }
    }
    if (currentId !== track.id) return;
    if (!found) return render("Lirik tidak ditemukan.", "", "Tempel lirik sendiri", write);
    render(found.artist ? `Lirik: ${found.artist}` : "Lirik", found.lyrics, "Lirik salah? Hapus", async () => {
      await lyricsRequest("readwrite", store => store.delete(found.id));
      refreshOfflineLyrics();
      render("Lirik dihapus.", "", "Tempel lirik sendiri", write);
    });
  } catch (error) {
    if (currentId === track.id) render("Lirik belum bisa diambil. Periksa internet.");
  }
}

function nextTrack() {
  if (!playlist.length) return;
  const index = playlist.findIndex(t => t.id === currentId);
  if (shuffle && playlist.length > 1) {
    // Pilih yang belum diputar pada putaran ini
    let pool = playlist.filter(t => t.id !== currentId && !played.includes(t.id));
    if (!pool.length) {
      played = [];
      pool = playlist.filter(t => t.id !== currentId);
    }
    playTrack(pool[Math.floor(Math.random() * pool.length)]);
  } else {
    playTrack(playlist[(index + 1) % playlist.length]);
  }
}

function prevTrack() {
  if (!playlist.length) return;
  const index = playlist.findIndex(t => t.id === currentId);
  const last = shuffle ? playlist.find(t => t.id === played.pop()) : null;
  playTrack(last || playlist[index > 0 ? index - 1 : playlist.length - 1], false);
}

audioPlayer.addEventListener("ended", () => {
  if (loopMode === "one") {
    autoStartedAt = Date.now();
    resumeTries = 0;
    audioPlayer.currentTime = 0;
    audioPlayer.play().catch(() => {});
    return;
  }
  if (loopMode === "off" && playlist.length) {
    const finished = shuffle
      ? playlist.every(t => t.id === currentId || played.includes(t.id))
      : playlist[playlist.length - 1].id === currentId;
    if (finished) {
      played = [];
      clearAutoResume();
      return;
    }
  }
  autoStartedAt = Date.now();
  resumeTries = 0;
  nextTrack();
});

document.getElementById("loopBtn").addEventListener("click", event => {
  loopMode = {all: "one", one: "off", off: "all"}[loopMode];
  const button = event.currentTarget;
  button.dataset.mode = loopMode;
  button.setAttribute("aria-label", {all: "Ulangi semua", one: "Ulangi satu", off: "Ulangi mati"}[loopMode]);
});

filterSelect.addEventListener("change", () => {
  filter = filterSelect.value;
  played = [];
  refreshTracks();
});

const playBtn = document.getElementById("playBtn");
playBtn.addEventListener("click", () => {
  clearAutoResume();
  if (currentId === null) playTrack(playlist[0]);
  else if (audioPlayer.paused) audioPlayer.play().catch(() => {});
  else audioPlayer.pause();
});

audioPlayer.addEventListener("playing", () => {
  errorsInRow = 0;
  clearAutoResume();
  playBtn.classList.add("playing");
  playBtn.setAttribute("aria-label", "Jeda");
  if ("mediaSession" in navigator) navigator.mediaSession.playbackState = "playing";
});

audioPlayer.addEventListener("pause", () => {
  playBtn.classList.remove("playing");
  playBtn.setAttribute("aria-label", "Putar");
  if ("mediaSession" in navigator && !audioPlayer.ended) {
    navigator.mediaSession.playbackState = "paused";
  }

  // Jangan memaksa auto-resume jika aplikasi sedang di latar belakang atau sudah melewati batas waktu/percobaan
  if (document.hidden || !autoStartedAt || audioPlayer.ended) return;
  if (Date.now() - autoStartedAt > 8000 || resumeTries >= 2) return;
  if (ytPlayer?.getPlayerState?.() === 1) return; // YouTube sedang diputar

  resumeTries++;
  setTimeout(() => {
    if (document.hidden || !autoStartedAt || !audioPlayer.paused || audioPlayer.ended) return;
    if (typeof note === "function") note(`coba lanjutkan lagi (${resumeTries})`);
    audioPlayer.play().catch(error => {
      clearAutoResume();
      showPlayProblem(`Gagal melanjutkan (${error.name})`);
    });
  }, 600);
});

// Hanya satu pemutar yang boleh bunyi
audioPlayer.addEventListener("play", () => ytPlayer?.pauseVideo?.());

let playlistNames = [];
const playlistDialog = document.getElementById("playlistDialog");
const playlistChoices = document.getElementById("playlistChoices");
const newPlaylistInput = document.getElementById("newPlaylistInput");
let dialogTrack = null;

function addToPlaylist(name) {
  playlistDialog.close();
  saveTrack({...dialogTrack, playlists: [...new Set([...(dialogTrack.playlists || []), name])]});
}

function openPlaylistDialog(track) {
  dialogTrack = track;
  newPlaylistInput.value = "";
  playlistChoices.replaceChildren(...playlistNames.map(name => {
    const button = document.createElement("button");
    button.type = "button";
    const inside = (track.playlists || []).includes(name);
    button.textContent = inside ? `✓ ${name}` : name;
    button.disabled = inside;
    button.addEventListener("click", () => addToPlaylist(name));
    return button;
  }));
  playlistDialog.showModal();
}

document.getElementById("newPlaylistBtn").addEventListener("click", () => {
  const name = newPlaylistInput.value.trim();
  if (name) addToPlaylist(name);
});
document.getElementById("closeDialogBtn").addEventListener("click", () => playlistDialog.close());

function renderFilter(all) {
  const names = [...new Set(all.flatMap(t => t.playlists || []))].sort();
  playlistNames = names;
  if (filter.startsWith("p:") && !names.includes(filter.slice(2))) filter = "";
  filterSelect.replaceChildren(
    new Option("Semua lagu", ""),
    new Option("Disukai", "liked"),
    ...names.map(n => new Option(n, `p:${n}`))
  );
  filterSelect.value = filter;
}

async function saveTrack(track) {
  await dbRequest("readwrite", store => store.put(track));
  await refreshTracks();
}

document.getElementById("nextBtn").addEventListener("click", () => {
  clearAutoResume();
  nextTrack();
});
document.getElementById("prevBtn").addEventListener("click", () => {
  clearAutoResume();
  prevTrack();
});
document.getElementById("offlineList")?.addEventListener("click", clearAutoResume, true);

document.getElementById("shuffleBtn").addEventListener("click", event => {
  shuffle = !shuffle;
  played = [];
  event.currentTarget.setAttribute("aria-pressed", String(shuffle));
});

if ("mediaSession" in navigator) {
  navigator.mediaSession.setActionHandler("play", () => {
    clearAutoResume();
    if (currentId === null && playlist.length) playTrack(playlist[0]);
    else audioPlayer.play().catch(() => {});
  });
  navigator.mediaSession.setActionHandler("pause", () => {
    clearAutoResume();
    audioPlayer.pause();
  });
  navigator.mediaSession.setActionHandler("nexttrack", () => {
    clearAutoResume();
    nextTrack();
  });
  navigator.mediaSession.setActionHandler("previoustrack", () => {
    clearAutoResume();
    prevTrack();
  });
}

async function refreshTracks() {
  const all = await dbRequest("readonly", store => store.getAll());
  renderFilter(all);
  const tracks = all.filter(t => !filter || (filter === "liked" ? t.liked : (t.playlists || []).includes(filter.slice(2))));
  offlineList.replaceChildren();
  playlist = tracks;
  if (!tracks.length) {
    offlineStatus.textContent = all.length ? "Belum ada lagu di daftar ini." : "Belum ada musik offline.";
    return;
  }
  offlineStatus.textContent = `${tracks.length} lagu di daftar ini.`;
  tracks.forEach(track => {
    const li = document.createElement("li");
    li.className = "offline-item";
    const name = document.createElement("strong");
    name.textContent = track.name;
    const play = document.createElement("button");
    play.textContent = "Putar";
    play.addEventListener("click", () => playTrack(track));
    const remove = document.createElement("button");
    remove.textContent = "Hapus";
    remove.addEventListener("click", async () => {
      await dbRequest("readwrite", store => store.delete(track.id));
      refreshTracks();
    });
    const actions = document.createElement("div");
    actions.style.display = "flex";
    actions.style.gap = "6px";
    const like = document.createElement("button");
    like.innerHTML = '<svg viewBox="0 0 24 24" width="18" height="18" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M12 20S3.500 14.800 3.500 8.800C3.500 6.200 5.500 4.500 7.800 4.500c1.800 0 3.300 1 4.200 2.500.9-1.500 2.400-2.500 4.200-2.500 2.300 0 4.300 1.700 4.300 4.300 0 6-8.500 11.200-8.500 11.200z"/></svg>';
    like.firstChild.setAttribute("fill", track.liked ? "currentColor" : "none");
    like.setAttribute("aria-label", "Suka");
    like.setAttribute("aria-pressed", String(!!track.liked));
    like.addEventListener("click", () => saveTrack({...track, liked: !track.liked}));
    const add = document.createElement("button");
    add.textContent = "+ Playlist";
    add.addEventListener("click", () => openPlaylistDialog(track));
    actions.append(like, play, add);
    if (filter.startsWith("p:")) {
      const take = document.createElement("button");
      take.textContent = "Keluarkan";
      take.addEventListener("click", () => saveTrack({...track, playlists: track.playlists.filter(n => n !== filter.slice(2))}));
      actions.append(take);
    }
    actions.append(remove);
    li.append(name, actions);
    offlineList.append(li);
  });
}

document.getElementById("audioFiles").addEventListener("change", async event => {
  const files = [...event.target.files];
  try {
    for (const file of files) {
      if (!file.type.startsWith("audio/")) continue;
      await dbRequest("readwrite", store => store.add({name: file.name, type: file.type, blob: file, addedAt: Date.now()}));
    }
    offlineStatus.textContent = `${files.length} file diproses.`;
    await refreshTracks();
  } catch (error) {
    offlineStatus.textContent = "Penyimpanan gagal. Ruang penyimpanan perangkat mungkin tidak cukup.";
  }
  event.target.value = "";
});

// Pindai satu folder beserta subfoldernya; lagu yang sudah ada dilewati
const AUDIO_EXT = /\.(mp3|m4a|aac|wav|ogg|opus|flac)$/i;
async function* walkFolder(folder) {
  for await (const entry of folder.values()) {
    try {
      if (entry.kind === "directory") yield* walkFolder(entry);
      else if (AUDIO_EXT.test(entry.name)) yield await entry.getFile();
    } catch (error) {
      console.warn("Dilewati:", entry.name, error);
    }
  }
}

document.getElementById("scanBtn").addEventListener("click", async event => {
  const button = event.currentTarget;
  if (!window.showDirectoryPicker) {
    offlineStatus.textContent = "Browser ini belum bisa memindai folder. Pakai Chrome terbaru atau Tambah file musik.";
    return;
  }
  let folder;
  try {
    folder = await window.showDirectoryPicker();
  } catch (error) {
    if (error.name !== "AbortError") offlineStatus.textContent = "Folder tidak bisa dibuka. Coba pilih folder lain.";
    return;
  }
  button.disabled = true;
  let added = 0, skipped = 0, message;
  try {
    const known = new Set((await dbRequest("readonly", store => store.getAll())).map(t => `${t.name}|${t.blob.size}`));
    for await (const file of walkFolder(folder)) {
      const key = `${file.name}|${file.size}`;
      if (known.has(key)) { skipped++; continue; }
      await dbRequest("readwrite", store => store.add({name: file.name, type: file.type, blob: file, addedAt: Date.now()}));
      known.add(key);
      added++;
      offlineStatus.textContent = `Memindai… ${added} lagu ditambahkan`;
    }
    message = `Selesai: ${added} lagu baru, ${skipped} sudah ada.`;
  } catch (error) {
    message = `Berhenti setelah ${added} lagu. Penyimpanan mungkin penuh.`;
  }
  await refreshTracks();
  offlineStatus.textContent = message;
  button.disabled = false;
});

openDb().then(value => { db = value; refreshTracks(); refreshOfflineLyrics(); }).catch(() => {
  offlineStatus.textContent = "Browser tidak mendukung penyimpanan musik lokal.";
});

// Ajakan install (muncul di Chrome Android kalau aplikasi belum terpasang)
let installPrompt = null;
const installBanner = document.getElementById("installBanner");
window.addEventListener("beforeinstallprompt", event => {
  event.preventDefault();
  installPrompt = event;
  installBanner.classList.remove("hidden");
});
document.getElementById("installBtn").addEventListener("click", async () => {
  installBanner.classList.add("hidden");
  if (!installPrompt) return;
  installPrompt.prompt();
  await installPrompt.userChoice;
  installPrompt = null;
});
document.getElementById("installLaterBtn").addEventListener("click", () => installBanner.classList.add("hidden"));
window.addEventListener("appinstalled", () => installBanner.classList.add("hidden"));

// BACKUP LOKAL: ekspor/impor seluruh koleksi tanpa OAuth atau akun Google.
// File backup disimpan sendiri oleh pengguna di perangkat (mis. folder Download).
const LOCAL_BACKUP_VERSION = 1;
let localBackupBusy = false;

function addLocalBackupPanel() {
  if (document.getElementById('musicLocalBackupPanel')) return;
  const panel = document.createElement('section');
  panel.id = 'musicLocalBackupPanel';
  panel.style.cssText = 'margin:16px 0;padding:16px;border:1px solid #8885;border-radius:14px;';
  const heading = document.createElement('h3');
  heading.textContent = 'Cadangan & Pemulihan';
  const desc = document.createElement('p');
  desc.textContent = 'Simpan salinan seluruh koleksi Music Is Me ke file HP. Backup mencakup lagu offline, playlist, favorit, dan lirik.';
  const exportBtn = document.createElement('button');
  exportBtn.type = 'button';
  exportBtn.textContent = 'Backup Semua Data';
  const importBtn = document.createElement('button');
  importBtn.type = 'button';
  importBtn.textContent = 'Pulihkan dari File Backup';
  const picker = document.createElement('input');
  picker.type = 'file';
  picker.accept = '.json,application/json';
  picker.hidden = true;
  const status = document.createElement('p');
  status.id = 'musicLocalBackupStatus';
  status.setAttribute('role', 'status');
  status.textContent = 'Belum ada backup yang dibuat. Simpan backup ke Download HP secara berkala.';
  const warning = document.createElement('small');
  warning.textContent = 'Penting: backup file musik dapat berukuran besar. Pemulihan akan mengganti seluruh data lagu dan lirik yang sekarang ada.';
  warning.style.cssText = 'display:block;opacity:.8;margin-top:8px;';
  exportBtn.addEventListener('click', exportLocalMusicBackup);
  importBtn.addEventListener('click', () => picker.click());
  picker.addEventListener('change', async () => {
    const file = picker.files && picker.files[0];
    if (!file) return;
    await importLocalMusicBackup(file);
    picker.value = '';
  });
  panel.append(heading, desc, exportBtn, importBtn, picker, status, warning);
  (offlinePanel || document.querySelector('main') || document.body).append(panel);
}

function setLocalBackupStatus(message) {
  const status = document.getElementById('musicLocalBackupStatus');
  if (status) status.textContent = message;
}

function blobToBase64(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = String(reader.result || '');
      resolve(result.slice(result.indexOf(',') + 1));
    };
    reader.onerror = () => reject(reader.error || new Error('File musik tidak bisa dibaca.'));
    reader.readAsDataURL(blob);
  });
}

function base64ToBlob(base64, type) {
  const binary = atob(base64);
  const chunks = [];
  const chunkSize = 1024 * 1024;
  for (let offset = 0; offset < binary.length; offset += chunkSize) {
    const slice = binary.slice(offset, offset + chunkSize);
    const bytes = new Uint8Array(slice.length);
    for (let i = 0; i < slice.length; i++) bytes[i] = slice.charCodeAt(i);
    chunks.push(bytes);
  }
  return new Blob(chunks, {type: type || 'application/octet-stream'});
}

async function exportLocalMusicBackup() {
  if (localBackupBusy || !db) return;
  localBackupBusy = true;
  try {
    setLocalBackupStatus('Menyiapkan backup… jangan tutup aplikasi.');
    const tracks = await dbRequest('readonly', store => store.getAll());
    const lyrics = await lyricsRequest('readonly', store => store.getAll());
    const savedTracks = [];
    for (let i = 0; i < tracks.length; i++) {
      const track = tracks[i];
      setLocalBackupStatus(`Menyiapkan lagu ${i + 1} dari ${tracks.length}…`);
      savedTracks.push({
        id: track.id,
        name: track.name,
        type: track.type || track.blob?.type || 'audio/mpeg',
        addedAt: track.addedAt || null,
        liked: !!track.liked,
        playlists: Array.isArray(track.playlists) ? track.playlists : [],
        data: await blobToBase64(track.blob)
      });
    }
    const payload = {
      app: 'Music Is Me',
      schemaVersion: LOCAL_BACKUP_VERSION,
      createdAt: new Date().toISOString(),
      tracks: savedTracks,
      lyrics
    };
    const backupBlob = new Blob([JSON.stringify(payload)], {type:'application/json'});
    const url = URL.createObjectURL(backupBlob);
    const link = document.createElement('a');
    const stamp = new Date().toISOString().replace(/[:.]/g, '-');
    link.href = url;
    link.download = `Music-Is-Me-Backup-${stamp}.json`;
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 60000);
    const sizeMb = (backupBlob.size / (1024 * 1024)).toFixed(1);
    setLocalBackupStatus(`Backup berhasil dibuat (${tracks.length} lagu, ${lyrics.length} lirik, ${sizeMb} MB). Pastikan file masuk folder Download HP.`);
  } catch (error) {
    setLocalBackupStatus('Backup gagal: ' + (error.message || 'Penyimpanan atau memori perangkat tidak cukup.'));
  } finally {
    localBackupBusy = false;
  }
}

async function importLocalMusicBackup(file) {
  if (localBackupBusy || !db) return;
  if (!confirm('Pulihkan backup ini? Semua lagu dan lirik yang saat ini ada di aplikasi akan DIGANTI oleh isi file backup.')) return;
  localBackupBusy = true;
  try {
    setLocalBackupStatus('Membaca file backup…');
    const payload = JSON.parse(await file.text());
    if (payload.app !== 'Music Is Me' || payload.schemaVersion !== LOCAL_BACKUP_VERSION || !Array.isArray(payload.tracks) || !Array.isArray(payload.lyrics)) {
      throw new Error('File bukan backup Music Is Me yang didukung atau isinya tidak lengkap.');
    }
    // Validasi dan siapkan semua Blob terlebih dahulu sebelum data lama disentuh.
    const restoredTracks = payload.tracks.map(item => {
      if (typeof item.name !== 'string' || typeof item.data !== 'string') throw new Error('Ada data lagu yang tidak valid.');
      return {
        id: item.id,
        name: item.name,
        type: item.type || 'audio/mpeg',
        addedAt: item.addedAt || Date.now(),
        liked: !!item.liked,
        playlists: Array.isArray(item.playlists) ? item.playlists : [],
        blob: base64ToBlob(item.data, item.type)
      };
    });
    if (payload.lyrics.some(item => !item || typeof item.lyrics !== 'string')) throw new Error('Ada data lirik yang tidak valid.');
    setLocalBackupStatus('Memulihkan data… jangan tutup aplikasi.');
    await new Promise((resolve, reject) => {
      const tx = db.transaction([STORE, LYRICS_STORE], 'readwrite');
      const trackStore = tx.objectStore(STORE);
      const lyricsStore = tx.objectStore(LYRICS_STORE);
      trackStore.clear();
      lyricsStore.clear();
      restoredTracks.forEach(item => trackStore.put(item));
      payload.lyrics.forEach(item => lyricsStore.put(item));
      tx.oncomplete = resolve;
      tx.onerror = () => reject(tx.error || new Error('Transaksi pemulihan gagal.'));
      tx.onabort = () => reject(tx.error || new Error('Pemulihan dibatalkan browser.'));
    });
    filter = '';
    played = [];
    currentId = null;
    audioPlayer.pause();
    audioPlayer.removeAttribute('src');
    await refreshTracks();
    await refreshOfflineLyrics();
    setLocalBackupStatus(`Pemulihan berhasil: ${restoredTracks.length} lagu dan ${payload.lyrics.length} lirik dikembalikan.`);
  } catch (error) {
    setLocalBackupStatus('Pemulihan gagal: ' + (error.message || 'File tidak dapat dipulihkan.'));
  } finally {
    localBackupBusy = false;
  }
}

// Minta perlindungan dari penghapusan otomatis karena eviksi; tidak melindungi dari Clear Data manual.
if (navigator.storage?.persist) {
  navigator.storage.persist().then(granted => {
    console.info(granted
      ? 'Music Is Me: penyimpanan persisten diizinkan.'
      : 'Music Is Me: browser belum memberi penyimpanan persisten.');
  }).catch(() => {});
}
addLocalBackupPanel();

// Kalau ada masalah, tulis di layar supaya penyebabnya kelihatan
function showPlayProblem(message) {
  document.getElementById("trackNow").textContent = message;
}
let errorsInRow = 0;
audioPlayer.addEventListener("error", () => {
  if (currentId === null || !audioPlayer.getAttribute("src")) return;
  const bad = playlist.find(t => t.id === currentId);
  showPlayProblem(`File rusak atau tidak didukung: ${bad?.name || ""}`);
  // Lompati file bermasalah, tapi jangan berputar tanpa henti
  if (++errorsInRow < playlist.length) setTimeout(nextTrack, 800);
});
