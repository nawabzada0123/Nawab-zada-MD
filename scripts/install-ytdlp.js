// install-ytdlp.js — postinstall: yt-dlp standalone binary download karein.
// yt-dlp PyInstaller binary hai — system python nahi chahiye. Binary pehle
// se ho (repo me shipped) to kuch nahi karte. Download fail ho to install
// FAIL nahi hota (exit 0) — bot purani chain (ytdl-core/Cobalt/Piped) par
// chalta rehta hai, aur runtime par dobara try nahi karta (binary ke baghair
// downloadViaYtDlp null deta hai).
const fs = require('fs');
const path = require('path');
const https = require('https');

const BIN_DIR = path.join(__dirname, '..', 'bin');
const BIN_PATH = path.join(BIN_DIR, 'yt-dlp');
const URL = 'https://github.com/yt-dlp/yt-dlp/releases/latest/download/yt-dlp';

if (fs.existsSync(BIN_PATH)) {
  // GitHub web upload executable bit kho deta hai — yahan dobara +x
  // karte hain taake Railway par binary chal sake.
  try { fs.chmodSync(BIN_PATH, 0o755); } catch { /* ignore */ }
  console.log('[install-ytdlp] bin/yt-dlp already present, skipping download.');
  process.exit(0);
}

fs.mkdirSync(BIN_DIR, { recursive: true });
const file = fs.createWriteStream(BIN_PATH, { mode: 0o755 });
console.log('[install-ytdlp] downloading yt-dlp from', URL);
https.get(URL, { headers: { 'User-Agent': 'NAWAB-ZADA-MD/install' } }, (res) => {
  if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
    https.get(res.headers.location, { headers: { 'User-Agent': 'NAWAB-ZADA-MD/install' } }, (r2) => {
      if (r2.statusCode !== 200) {
        console.log('[install-ytdlp] download failed, HTTP', r2.statusCode, '— continuing without yt-dlp.');
        try { fs.unlinkSync(BIN_PATH); } catch { /* ignore */ }
        process.exit(0);
      }
      r2.pipe(file);
      file.on('finish', () => { file.close(); console.log('[install-ytdlp] done.'); process.exit(0); });
    }).on('error', (e) => {
      console.log('[install-ytdlp] download error:', e.message, '— continuing without yt-dlp.');
      try { fs.unlinkSync(BIN_PATH); } catch { /* ignore */ }
      process.exit(0);
    });
    return;
  }
  if (res.statusCode !== 200) {
    console.log('[install-ytdlp] download failed, HTTP', res.statusCode, '— continuing without yt-dlp.');
    try { fs.unlinkSync(BIN_PATH); } catch { /* ignore */ }
    process.exit(0);
  }
  res.pipe(file);
  file.on('finish', () => { file.close(); console.log('[install-ytdlp] done.'); process.exit(0); });
}).on('error', (e) => {
  console.log('[install-ytdlp] download error:', e.message, '— continuing without yt-dlp.');
  try { fs.unlinkSync(BIN_PATH); } catch { /* ignore */ }
  process.exit(0);
});
