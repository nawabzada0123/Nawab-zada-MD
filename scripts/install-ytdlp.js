// install-ytdlp.js — postinstall: REAL yt-dlp standalone binary rakhein.
// v4.4.0: purani script ghalat asset download karti thi — release asset
// "yt-dlp" Python zipapp hai (#!/usr/bin/env python3, ~3 MB) jo python3
// mangta hai; Railway ki Node image me python3 hai hi nahi, is liye
// .play Railway par "exit 127" se fail hota tha. Sahi asset "yt-dlp_linux"
// hai (~41 MB, ELF, PyInstaller standalone — system python nahi chahiye).
// Script kabhi install FAIL nahi karta (exit 0) — binary ke baghair bot
// purani chain (ytdl-core/Cobalt/Piped) par chalta rehta hai.
const fs = require('fs');
const path = require('path');
const https = require('https');
const { spawnSync } = require('child_process');

const BIN_DIR = path.join(__dirname, '..', 'bin');
const BIN_PATH = path.join(BIN_DIR, 'yt-dlp');
const URL = 'https://github.com/yt-dlp/yt-dlp/releases/latest/download/yt-dlp_linux';

// Binary sahi hai? ELF magic + size + `--version` chalna chahiye. Python
// zipapp (purani ghalat file) ELF nahi hoti — wo yahan FAIL hogi aur
// dobara download hogi.
function isValidBinary(p) {
  try {
    const st = fs.statSync(p);
    if (!st.isFile() || st.size < 10 * 1024 * 1024) return false;
    const fd = fs.openSync(p, 'r');
    const head = Buffer.alloc(4);
    fs.readSync(fd, head, 0, 4, 0);
    fs.closeSync(fd);
    if (head[0] !== 0x7f || head[1] !== 0x45 || head[2] !== 0x4c || head[3] !== 0x46) return false;
    try { fs.chmodSync(p, 0o755); } catch { /* ignore */ }
    const r = spawnSync(p, ['--version'], { timeout: 15000, encoding: 'utf8' });
    return r.status === 0 && typeof r.stdout === 'string' && /^\d{4}\.\d{2}\.\d{2}/.test(r.stdout.trim());
  } catch {
    return false;
  }
}

if (fs.existsSync(BIN_PATH) && isValidBinary(BIN_PATH)) {
  console.log('[install-ytdlp] bin/yt-dlp OK (standalone ELF), skipping download.');
  process.exit(0);
}
if (fs.existsSync(BIN_PATH)) {
  console.log('[install-ytdlp] bin/yt-dlp ghalat/purani hai (ELF nahi) — dobara download kar rahe hain.');
  try { fs.unlinkSync(BIN_PATH); } catch { /* ignore */ }
}

fs.mkdirSync(BIN_DIR, { recursive: true });

function download(url, redirectsLeft, done) {
  if (redirectsLeft < 0) return done(new Error('too many redirects'));
  https.get(url, { headers: { 'User-Agent': 'NAWAB-ZADA-MD/install' } }, (res) => {
    if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
      res.resume();
      return download(res.headers.location, redirectsLeft - 1, done);
    }
    if (res.statusCode !== 200) {
      res.resume();
      return done(new Error('HTTP ' + res.statusCode));
    }
    const file = fs.createWriteStream(BIN_PATH, { mode: 0o755 });
    res.pipe(file);
    file.on('finish', () => file.close(() => done(null)));
    file.on('error', (e) => done(e));
  }).on('error', (e) => done(e));
}

console.log('[install-ytdlp] downloading yt-dlp_linux from', URL);
download(URL, 5, (err) => {
  if (err) {
    console.log('[install-ytdlp] download failed:', err.message, '— continuing without yt-dlp.');
    try { fs.unlinkSync(BIN_PATH); } catch { /* ignore */ }
    process.exit(0);
  }
  try { fs.chmodSync(BIN_PATH, 0o755); } catch { /* ignore */ }
  if (!isValidBinary(BIN_PATH)) {
    console.log('[install-ytdlp] downloaded file valid nahi (ELF/version check fail) — continuing without yt-dlp.');
    try { fs.unlinkSync(BIN_PATH); } catch { /* ignore */ }
    process.exit(0);
  }
  console.log('[install-ytdlp] done — standalone binary ready.');
  process.exit(0);
});
