/**
 * NAWAB ZADA MD — bot backend (Phase 2: multi-user, channel link, voice note, settings).
 *
 * Stack: Node.js + Express + @whiskeysockets/baileys (WhatsApp Web protocol).
 * The bot is a WhatsApp "linked device" — exactly like WhatsApp Web.
 *
 * Phase 2 adds:
 *   - Multi-user sessions: one socket per paired number, session/<number>/.
 *     MAX_SESSIONS env var (default 10). /status lists every session.
 *   - Channel link: every text reply carries the WhatsApp channel link
 *     (unless that user turned it off in settings).
 *   - Voice note: .menu / .list (and auto-replies) also send the fixed
 *     announcement voice-menu.ogg as a voice note, when enabled.
 *   - Settings: GET/POST /settings — per-user toggles saved in
 *     session/<number>/settings.json (auto-reply, auto-status, auto-emoji,
 *     channel link, voice note, group welcome, anti-delete).
 *   - Auto-reply, auto-status (view + react), auto-emoji (react ❤️).
 *   - Groups: welcome/goodbye, .menu in groups, .tagall (admins only).
 *
 * Endpoints:
 *   GET  /            — pairing page (same server serves page + API)
 *   GET  /health      — health check
 *   GET  /status      — every session: state + paired (numbers masked)
 *   POST /pair        — { number } -> { code }  (8-char code, expires in 30s)
 *   POST /logout      — { number, confirm: true } -> unlinks that session
 *   GET  /settings?number=... — that user's settings
 *   POST /settings    — { number, settings: {...} } -> save settings
 *
 * Pairing flow (same idea as AHMAD-MD, our own code):
 *   1. User enters number on the pairing site.
 *   2. Site POSTs /pair to this server.
 *   3. We call sock.requestPairingCode(number); WhatsApp returns a code.
 *   4. User types the code in WhatsApp > Linked Devices > Link with
 *      phone number instead. Session is saved in session/<number>/.
 *   5. Bot stays connected 24/7 while this server runs. On restart,
 *      every saved session reconnects automatically.
 *
 * WARNING: Unofficial. WhatsApp can ban numbers linked to Baileys bots.
 * Use a TEST number only. Never the main number.
 *
 * NOTE on the voice note: voice-menu.ogg is a PRE-RECORDED announcement
 * (female TTS voice, Hindi — the TTS service does not support Urdu).
 * It is not a live AI voice. The owner can replace voice-menu.ogg with
 * his own recording (Opus .ogg, mono) any time — same file name, no code
 * change needed.
 *
 * NO logos, NO watermarks, NO text overlays are added to anything the
 * bot sends. .ai / .download never fake a reply without a key/API.
 */

'use strict';

const express = require('express');
const fs = require('fs');
const path = require('path');
const pino = require('pino');
const logger = pino({ level: 'silent' });

const {
  default: makeWASocket,
  useMultiFileAuthState,
  fetchLatestBaileysVersion,
  Browsers,
  DisconnectReason,
  downloadMediaMessage,
} = require('@whiskeysockets/baileys');

const { parseCommand, handleCommand, BOT_NAME, CHANNEL_FOOTER } = require('./commands');

const PORT = Number(process.env.PORT || 3000);
const BASE_SESSION_DIR = path.join(__dirname, 'session');
const MAX_SESSIONS = Number(process.env.MAX_SESSIONS || 10);
const PAIR_COOLDOWN_MS = 30_000;
const VOICE_FILE = path.join(__dirname, 'voice-menu.ogg');
const AUTO_EMOJI = '❤️'; // auto-emoji + auto-status reaction

const app = express();
app.use(express.json({ limit: '1mb' }));
// Pairing site may be hosted elsewhere (Vercel). Allow cross-origin for now;
// in production, restrict this to your pairing-site origin (see README).
app.use((req, res, next) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  if (req.method === 'OPTIONS') return res.sendStatus(204);
  next();
});

// ---------- per-user settings ----------

const DEFAULT_SETTINGS = {
  channelLink: true,  // channel link under every reply
  voice: true,        // voice note with .menu/.list + auto-replies
  autoReply: true,    // reply to plain non-command messages
  autoStatus: false,  // view + react to status broadcasts
  autoEmoji: false,   // react ❤️ to every incoming message
  groupWelcome: true, // group welcome / goodbye (Phase 1 behaviour)
  antiDelete: true,   // anti-delete for text (Phase 1 behaviour)
};
const SETTING_KEYS = Object.keys(DEFAULT_SETTINGS);

function settingsPath(number) {
  return path.join(BASE_SESSION_DIR, number, 'settings.json');
}

function loadSettings(number) {
  try {
    const saved = JSON.parse(fs.readFileSync(settingsPath(number), 'utf8'));
    const out = { ...DEFAULT_SETTINGS };
    for (const k of SETTING_KEYS) if (typeof saved[k] === 'boolean') out[k] = saved[k];
    return out;
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

function saveSettings(number, settings) {
  const dir = path.join(BASE_SESSION_DIR, number);
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(settingsPath(number), JSON.stringify(settings, null, 2));
}

// ---------- helpers ----------

function log(...args) {
  console.log(new Date().toISOString(), '[nawab-zada-md]', ...args);
}

function cleanNumber(raw) {
  return String(raw || '').replace(/\D/g, '');
}

// Numbers are NEVER logged in full — only the last 2 digits.
function maskNumber(number) {
  const s = String(number || '');
  return s.length > 2 ? '****' + s.slice(-2) : '****';
}

function withChannelLink(text, settings) {
  if (!settings.channelLink) return text;
  if (text.includes('whatsapp.com/channel/')) return text;
  return text + CHANNEL_FOOTER;
}

// ---------- sessions: one socket per paired number ----------

// number -> { sock, state, startedAt, settings, recentTexts }
const sessions = new Map();
let lastPairAtByNumber = new Map();
let serverStartedAt = Date.now();

const env = {
  OWNER_NUMBER: process.env.OWNER_NUMBER || '',
  AI_API_KEY: process.env.AI_API_KEY || '',
  AI_API_URL: process.env.AI_API_URL || '',
  AI_MODEL: process.env.AI_MODEL || '',
  DOWNLOADER_API_URL: process.env.DOWNLOADER_API_URL || '',
};

function sessionDir(number) {
  return path.join(BASE_SESSION_DIR, number);
}

function isPaired(number) {
  try {
    const creds = JSON.parse(fs.readFileSync(path.join(sessionDir(number), 'creds.json'), 'utf8'));
    return Boolean(creds && creds.me);
  } catch {
    return false;
  }
}

function rememberText(session, jid, key, text, sender) {
  if (!text) return;
  const list = session.recentTexts.get(jid) || [];
  list.push({ key, text, sender });
  if (list.length > 50) list.shift();
  session.recentTexts.set(jid, list);
}

function getText(msg) {
  const m = msg.message || {};
  return (
    m.conversation ||
    m.extendedTextMessage?.text ||
    m.imageMessage?.caption ||
    m.videoMessage?.caption ||
    ''
  );
}

async function sendVoiceNote(sock, jid) {
  try {
    if (!fs.existsSync(VOICE_FILE)) return false;
    await sock.sendMessage(jid, {
      audio: fs.readFileSync(VOICE_FILE),
      mimetype: 'audio/ogg; codecs=opus',
      ptt: true, // voice note (not a plain audio file)
    });
    return true;
  } catch (err) {
    log('voice note failed:', err.message);
    return false;
  }
}

async function startSocket(number) {
  const existing = sessions.get(number);
  if (existing && existing.sock) return existing.sock;
  if (!existing && sessions.size >= MAX_SESSIONS) {
    throw new Error(`Session limit reached (${MAX_SESSIONS}). Pehle kisi session ko /logout karein.`);
  }

  const session = existing || {
    sock: null,
    state: 'connecting',
    startedAt: Date.now(),
    settings: loadSettings(number),
    recentTexts: new Map(),
  };
  session.state = 'connecting';
  sessions.set(number, session);

  const { state, saveCreds } = await useMultiFileAuthState(sessionDir(number));

  let version;
  try {
    version = (await fetchLatestBaileysVersion()).version;
  } catch (err) {
    log('Could not fetch latest WA version, using default:', err.message);
  }

  const sock = makeWASocket({
    version,
    auth: state,
    logger,
    browser: Browsers.windows('Chrome'),
    printQRInTerminal: false, // pairing-code only, no QR
    syncFullHistory: false,
  });
  session.sock = sock;

  sock.ev.on('creds.update', saveCreds);

  sock.ev.on('connection.update', (update) => {
    const { connection, lastDisconnect } = update;
    if (connection) {
      session.state = connection === 'open' ? 'open' : connection;
      log('connection', maskNumber(number) + ':', connection);
    }
    if (connection === 'close') {
      const code = lastDisconnect?.error?.output?.statusCode;
      const loggedOut = code === DisconnectReason.loggedOut;
      log('closed', maskNumber(number) + ', code:', code, loggedOut ? '(logged out)' : '(will reconnect)');
      session.sock = null;
      session.state = 'stopped';
      if (!loggedOut) {
        // Reconnect after a short pause. Session files persist.
        setTimeout(() => {
          if (sessions.has(number)) startSocket(number).catch((e) => log('reconnect failed:', e.message));
        }, 5000);
      } else {
        // Logged out: clear the dead session so a fresh pair is possible.
        try { fs.rmSync(sessionDir(number), { recursive: true, force: true }); } catch { /* ignore */ }
        sessions.delete(number);
      }
    }
  });

  sock.ev.on('messages.upsert', async ({ messages, type }) => {
    if (type !== 'notify') return;
    for (const msg of messages) {
      try {
        await onMessage(number, msg);
      } catch (err) {
        log('onMessage failed:', err.message);
      }
    }
  });

  // Group join / leave notices.
  sock.ev.on('group-participants.update', async ({ id, participants, action }) => {
    if (!session.settings.groupWelcome) return;
    try {
      const names = participants.map((p) => '@' + p.split('@')[0]).join(', ');
      let text =
        action === 'add'
          ? `Welcome ${names}! 👋 ${BOT_NAME} me khushamdeed. .menu likhein.`
          : action === 'remove'
            ? `Allah Hafiz ${names}.`
            : null;
      if (text) {
        text = withChannelLink(text, session.settings);
        await sock.sendMessage(id, { text, mentions: participants });
      }
    } catch (err) {
      log('group update failed:', err.message);
    }
  });

  return sock;
}

// Reconnect every previously paired session when the server (re)starts,
// so a Railway redeploy does not silently drop live users.
async function restoreSessions() {
  let dirs = [];
  try {
    dirs = fs.readdirSync(BASE_SESSION_DIR, { withFileTypes: true })
      .filter((d) => d.isDirectory())
      .map((d) => d.name);
  } catch { /* no session dir yet */ }
  for (const number of dirs) {
    if (!/^\d{7,15}$/.test(number)) continue;
    if (!isPaired(number)) continue;
    if (sessions.size >= MAX_SESSIONS) break;
    log('restoring session', maskNumber(number));
    startSocket(number).catch((e) => log('restore failed:', e.message));
  }
}

async function onMessage(number, msg) {
  const session = sessions.get(number);
  if (!session || !session.sock) return;
  const sock = session.sock;
  const settings = session.settings;
  if (!msg.message) return;

  const jid = msg.key.remoteJid;
  const text = getText(msg);

  // --- Auto-status: view + react to status broadcasts (per-user setting).
  if (jid === 'status@broadcast') {
    if (!settings.autoStatus) return;
    try {
      await sock.readMessages([msg.key]); // mark viewed
      await sock.sendMessage(jid, { react: { text: AUTO_EMOJI, key: msg.key } });
    } catch (err) {
      log('auto-status failed:', err.message);
    }
    return;
  }

  // Anti-delete: a deleted message arrives as a REVOKE protocol message.
  const proto = msg.message.protocolMessage;
  if (proto && proto.type === 0 && proto.key) {
    if (!settings.antiDelete) return;
    const list = session.recentTexts.get(jid) || [];
    const orig = list.find((x) => x.key?.id === proto.key.id);
    if (orig) {
      await sock.sendMessage(jid, {
        text: `🗑️ Anti-delete: ek message delete hua tha:\n\n"${orig.text}"\n— ${orig.sender.split('@')[0]}`,
      });
    } else {
      await sock.sendMessage(jid, { text: '🗑️ Anti-delete: ek message delete hua (text save nahi tha).' });
    }
    return;
  }

  if (!text) return;
  const parsed = parseCommand(text);
  // Apne number se bheja gaya command (.menu, .ping...) CHALNA chahiye —
  // sirf non-command apne messages ignore hote hain (no self-reply loops).
  if (msg.key.fromMe && !parsed) return;
  rememberText(session, jid, msg.key, text, msg.key.participant || msg.key.remoteJid);

  // --- Auto-emoji: react to each incoming message from others.
  if (settings.autoEmoji && !msg.key.fromMe) {
    try {
      await sock.sendMessage(jid, { react: { text: AUTO_EMOJI, key: msg.key } });
    } catch (err) {
      log('auto-emoji failed:', err.message);
    }
  }

  const isGroup = jid.endsWith('@g.us');

  if (parsed) {
    const reply = await handleCommand({
      sock,
      msg,
      command: parsed.command,
      args: parsed.args,
      rawArgs: parsed.rawArgs,
      sender: msg.key.participant || jid,
      isGroup,
      env,
      settings,
      downloadMedia: async (m) => {
        const buf = await downloadMediaMessage(m, 'buffer', {}, {
          logger,
          reuploadRequest: sock.updateMediaMessage,
        });
        return buf;
      },
    });
    if (reply) {
      await sock.sendMessage(jid, { text: withChannelLink(reply, settings) }, { quoted: msg });
      // Voice note under .menu / .list (and .help) when enabled.
      if (settings.voice && ['menu', 'list', 'help'].includes(parsed.command)) {
        await sendVoiceNote(sock, jid);
      }
    }
    return;
  }

  // --- Auto-reply: one short reply per plain message, never to own messages.
  if (settings.autoReply && !msg.key.fromMe) {
    const greeting =
      `Assalam-o-Alaikum! 👋 Main *${BOT_NAME}* hoon.\n` +
      `.menu likhein — menu, sticker aur baaki features dekhne ke liye.`;
    await sock.sendMessage(jid, { text: withChannelLink(greeting, settings) }, { quoted: msg });
    if (settings.voice) await sendVoiceNote(sock, jid);
  }
}

// ---------- HTTP API ----------

app.get('/health', (req, res) => {
  const anyOpen = [...sessions.values()].some((s) => s.state === 'open');
  res.json({ bot: BOT_NAME, status: 'ok', state: anyOpen ? 'open' : 'stopped', maxSessions: MAX_SESSIONS, sessions: sessions.size });
});

// Pairing page + its assets are served by this same server, so the
// page never needs a manually entered Backend URL (Railway single service).
app.get('/', (req, res) => {
  res.sendFile(path.join(__dirname, 'index.html'));
});
app.get('/style.css', (req, res) => {
  res.sendFile(path.join(__dirname, 'style.css'));
});
app.get('/app.js', (req, res) => {
  res.sendFile(path.join(__dirname, 'app.js'));
});

app.get('/status', (req, res) => {
  const list = [...sessions.entries()].map(([number, s]) => ({
    number: maskNumber(number), // masked: only last 2 digits
    state: s.state,
    paired: isPaired(number),
  }));
  const pairedCount = list.filter((s) => s.paired).length;
  const anyOpen = list.some((s) => s.state === 'open');
  const anyConnecting = list.some((s) => s.state === 'connecting');
  res.json({
    bot: BOT_NAME,
    state: anyOpen ? 'open' : anyConnecting ? 'connecting' : 'stopped',
    paired: pairedCount > 0,
    sessions: list,
    totalSessions: sessions.size,
    pairedCount,
    uptimeSec: Math.floor((Date.now() - serverStartedAt) / 1000),
    maxSessions: MAX_SESSIONS,
  });
});

// ---------- settings (per user, saved in session/<number>/settings.json) ----------

app.get('/settings', (req, res) => {
  const number = cleanNumber(req.query.number);
  if (!number || number.length < 7 || number.length > 15) {
    return res.status(400).json({ error: 'Sahi WhatsApp number dein (country code ke saath, sirf digits).' });
  }
  const session = sessions.get(number);
  return res.json({ number: maskNumber(number), settings: session ? session.settings : loadSettings(number) });
});

app.post('/settings', (req, res) => {
  const number = cleanNumber(req.body && req.body.number);
  if (!number || number.length < 7 || number.length > 15) {
    return res.status(400).json({ error: 'Sahi WhatsApp number dein (country code ke saath, sirf digits).' });
  }
  const incoming = (req.body && req.body.settings) || {};
  const current = sessions.get(number)?.settings || loadSettings(number);
  const next = { ...current };
  for (const k of SETTING_KEYS) {
    if (typeof incoming[k] === 'boolean') next[k] = incoming[k];
  }
  try {
    saveSettings(number, next);
  } catch (err) {
    return res.status(500).json({ error: 'Settings save nahi ho sakin: ' + err.message });
  }
  const session = sessions.get(number);
  if (session) session.settings = next; // live update, no restart needed
  log('settings saved for', maskNumber(number));
  return res.json({ ok: true, number: maskNumber(number), settings: next });
});

app.post('/pair', async (req, res) => {
  const number = cleanNumber(req.body && req.body.number);
  if (!number || number.length < 7 || number.length > 15) {
    return res.status(400).json({ error: 'Sahi WhatsApp number dein (country code ke saath, sirf digits).' });
  }
  if (!sessions.has(number) && sessions.size >= MAX_SESSIONS) {
    return res.status(403).json({ error: `Session limit full hai (${MAX_SESSIONS} users). Pehle kisi session ko /logout karein.` });
  }
  const now = Date.now();
  const last = lastPairAtByNumber.get(number) || 0;
  if (now - last < PAIR_COOLDOWN_MS) {
    return res.status(429).json({ error: '30 second wait karein, phir dobara try karein.' });
  }
  lastPairAtByNumber.set(number, now);

  try {
    const s = await startSocket(number);
    const session = sessions.get(number);
    // Wait briefly for the socket to be ready to request a code.
    for (let i = 0; i < 20 && session.state === 'connecting'; i++) {
      await new Promise((r) => setTimeout(r, 500));
    }
    if (s.authState?.creds?.registered) {
      return res.status(409).json({ error: 'Ye number pehle se paired hai. Pehle /logout karein.' });
    }
    const code = await s.requestPairingCode(number);
    log('pair code issued for', maskNumber(number));
    return res.json({ code, expiresInSec: 30, note: 'WhatsApp > Linked Devices > Link with phone number instead me ye code daalein.' });
  } catch (err) {
    log('pair failed:', err.message);
    return res.status(500).json({ error: 'Pair code nahi ban saka: ' + err.message });
  }
});

app.post('/logout', async (req, res) => {
  const number = cleanNumber(req.body && req.body.number);
  if (!number || number.length < 7 || number.length > 15) {
    return res.status(400).json({ error: 'Logout ke liye { "number": "...", "confirm": true } bhejein.' });
  }
  if (!req.body || req.body.confirm !== true) {
    return res.status(400).json({ error: 'Logout ke liye { "confirm": true } bhejein.' });
  }
  const session = sessions.get(number);
  try {
    if (session && session.sock) await session.sock.logout();
  } catch { /* already out */ }
  sessions.delete(number);
  try { fs.rmSync(sessionDir(number), { recursive: true, force: true }); } catch { /* ignore */ }
  return res.json({ ok: true, message: 'Logged out. Session delete ho gayi — dobara pair karna hoga.' });
});

app.listen(PORT, () => {
  log(`${BOT_NAME} backend listening on port ${PORT} (Phase 2, max ${MAX_SESSIONS} sessions)`);
  log('WARNING: unofficial Baileys bot — test number only, ban risk hai.');
  // Reconnect previously paired sessions so a redeploy keeps users online.
  restoreSessions().catch((e) => log('restoreSessions failed:', e.message));
});
