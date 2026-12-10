// Catatan putar: mencari tahu kenapa musik berhenti. Tersimpan walau aplikasi ditutup.
const LOG_KEY = "music-is-me-log";
const logBox = document.createElement("details");
logBox.id = "playLog";
logBox.innerHTML = "<summary>Catatan putar (untuk cek masalah)</summary><pre></pre>";
document.getElementById("musicLocalBackupPanel").before(logBox);

function readLog() {
  try { return JSON.parse(localStorage.getItem(LOG_KEY)) || []; } catch (error) { return []; }
}
function showLog() { logBox.querySelector("pre").textContent = readLog().join("\n"); }
function note(text) {
  const line = `${new Date().toLocaleTimeString("id-ID")} ${document.hidden ? "[latar]" : "[layar]"} ${text}`;
  try { localStorage.setItem(LOG_KEY, JSON.stringify([line, ...readLog()].slice(0, 40))); } catch (error) {}
  showLog();
}
const at = () => `${Math.round(audioPlayer.currentTime)}/${Math.round(audioPlayer.duration) || "?"} dtk`;

audioPlayer.addEventListener("playing", () => note(`main: ${(playlist.find(t => t.id === currentId)?.name || "").slice(0, 28)}`));
["pause", "ended", "waiting", "stalled"].forEach(type => audioPlayer.addEventListener(type, () => note(`${type} ${at()}`)));
audioPlayer.addEventListener("error", () => note(`error ${audioPlayer.error?.code || ""} ${at()}`));
document.getElementById("playBtn").addEventListener("click", () => note("tombol putar/jeda ditekan"), true);
const originalProblem = showPlayProblem;
showPlayProblem = message => { note(message); originalProblem(message); };
document.addEventListener("visibilitychange", () => note(document.hidden ? "aplikasi ke latar" : "aplikasi dibuka"));
document.addEventListener("freeze", () => note("DIBEKUKAN oleh HP/Chrome"));
document.addEventListener("resume", () => note("dilanjutkan setelah beku"));
note("aplikasi dimulai");
