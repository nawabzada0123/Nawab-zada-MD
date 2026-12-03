/**
 * NAWAB ZADA MD — bot backend (original code, Phase 1: 1 server).
 *
 * Stack: Node.js + Express + @whiskeysockets/baileys (WhatsApp Web protocol).
 * The bot is a WhatsApp "linked device" — exactly like WhatsApp Web.
 *
 * Endpoints:
 *   GET  /          — health check
 *   GET  /status    — connected? uptime? already paired?
 *   POST /pair      — { number } -> { code }  (8-char code, expires in 30s)
 *   POST /logout    — { confirm: true } -> unlinks this session
 *
 * Pairing flow (same idea as AHMAD-MD, our own code):
 *   1. User enters number on the pairing site.
 *   2. Site POSTs /pair to this server.
 *   3. We call sock.requestPairingCode(number); WhatsApp returns a code.
 *   4. User types the code in WhatsApp > Linked Devices > Link with
 *      phone number instead. Session is saved in ./session/ (gitignored).
 *   5. Bot stays connected 24/7 while this server runs.
 *
 * WARNING: Unofficial. WhatsApp can ban numbers linked to Baileys bots.
 * Use a TEST number only. Never the main number.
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

const { parseCommand, handleCommand, BOT_NAME } = require('./commands');

const PORT = Number(process.env.PORT || 3000);
const SESSION_DIR = path.join(__dirname, 'session');
const MAX_SESSIONS = 1; // Phase 1: one bot session on this server.
const PAIR_COOLDOWN_MS = 30_000;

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

let sock = null;
let sockState = 'stopped'; // stopped | connecting | open
let lastPairAtByNumber = new Map();
let startedAt = Date.now();
let recentTexts = new Map(); // chatJid -> [{ key, text, sender }] (anti-delete, text only, in-memory)
const env = {
  OWNER_NUMBER: process.env.OWNER_NUMBER || '',
  AI_API_KEY: process.env.AI_API_KEY || '',
  AI_API_URL: process.env.AI_API_URL || '',
  AI_MODEL: process.env.AI_MODEL || '',
  DOWNLOADER_API_URL: process.env.DOWNLOADER_API_URL || '',
};

function log(...args) {
  console.log(new Date().toISOString(), '[nawab-zada-md]', ...args);
}

function cleanNumber(raw) {
  return String(raw || '').replace(/\D/g, '');
}

function rememberText(jid, key, text, sender) {
  if (!text) return;
  const list = recentTexts.get(jid) || [];
  list.push({ key, text, sender });
  if (list.length > 50) list.shift();
  recentTexts.set(jid, list);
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

async function startSocket() {
  if (sock) return sock;
  sockState = 'connecting';
  const { state, saveCreds } = await useMultiFileAuthState(SESSION_DIR);

  let version;
  try {
    version = (await fetchLatestBaileysVersion()).version;
  } catch (err) {
    log('Could not fetch latest WA version, using default:', err.message);
  }

  sock = makeWASocket({
    version,
    auth: state,
    logger,
    browser: Browsers.windows('Chrome'),
    printQRInTerminal: false, // pairing-code only, no QR in Phase 1
    syncFullHistory: false,
  });
  sock.ev.on('creds.update', saveCreds);

  sock.ev.on('connection.update', (update) => {
    const { connection, lastDisconnect } = update;
    if (connection) {
      sockState = connection === 'open' ? 'open' : connection;
      log('connection:', connection);
    }
    if (connection === 'close') {
      const code = lastDisconnect?.error?.output?.statusCode;
      const loggedOut = code === DisconnectReason.loggedOut;
      log('closed, code:', code, loggedOut ? '(logged out)' : '(will reconnect)');
      sock = null;
      sockState = 'stopped';
      if (!loggedOut) {
        // Reconnect after a short pause. Session files in ./session/ persist.
        setTimeout(() => startSocket().catch((e) => log('reconnect failed:', e.message)), 5000);
      } else {
        // Logged out: clear the dead session so a fresh pair is possible.
        try { fs.rmSync(SESSION_DIR, { recursive: true, force: true }); } catch { /* ignore */ }
      }
    }
  });

  sock.ev.on('messages.upsert', async ({ messages, type }) => {
    if (type !== 'notify') return;
    for (const msg of messages) {
      try {
        await onMessage(msg);
      } catch (err) {
        log('onMessage failed:', err.message);
      }
    }
  });

  // Group join / leave notices.
  sock.ev.on('group-participants.update', async ({ id, participants, action }) => {
    try {
      const names = participants.map((p) => '@' + p.split('@')[0]).join(', ');
      const text =
        action === 'add'
          ? `Welcome ${names}! 👋 ${BOT_NAME} me khushamdeed. .menu likhein.`
          : action === 'remove'
            ? `Allah Hafiz ${names}.`
            : null;
      if (text) await sock.sendMessage(id, { text, mentions: participants });
    } catch (err) {
      log('group update failed:', err.message);
    }
  });

  return sock;
}

async function onMessage(msg) {
  if (!msg.message) return;
  const jid = msg.key.remoteJid;
  const text = getText(msg);

  // Anti-delete: a deleted message arrives as a REVOKE protocol message.
  const proto = msg.message.protocolMessage;
  if (proto && proto.type === 0 && proto.key) {
    const list = recentTexts.get(jid) || [];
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
  if (msg.key.fromMe) return; // ignore our own messages
  rememberText(jid, msg.key, text, msg.key.participant || msg.key.remoteJid);

  const parsed = parseCommand(text);
  if (!parsed) return;

  const reply = await handleCommand({
    sock,
    msg,
    command: parsed.command,
    args: parsed.args,
    rawArgs: parsed.rawArgs,
    sender: msg.key.participant || jid,
    isGroup: jid.endsWith('@g.us'),
    env,
    downloadMedia: async (m) => {
      const buf = await downloadMediaMessage(m, 'buffer', {}, {
        logger,
        reuploadRequest: sock.updateMediaMessage,
      });
      return buf;
    },
  });
  if (reply) await sock.sendMessage(jid, { text: reply }, { quoted: msg });
}

// ---------- HTTP API ----------

app.get('/health', (req, res) => {
  res.json({ bot: BOT_NAME, status: 'ok', state: sockState, maxSessions: MAX_SESSIONS });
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
  const registered = (() => {
    try {
      const creds = JSON.parse(fs.readFileSync(path.join(SESSION_DIR, 'creds.json'), 'utf8'));
      return Boolean(creds && creds.me);
    } catch {
      return false;
    }
  })();
  res.json({
    bot: BOT_NAME,
    state: sockState,
    paired: registered,
    uptimeSec: Math.floor((Date.now() - startedAt) / 1000),
    maxSessions: MAX_SESSIONS,
  });
});

app.post('/pair', async (req, res) => {
  const number = cleanNumber(req.body && req.body.number);
  if (!number || number.length < 7 || number.length > 15) {
    return res.status(400).json({ error: 'Sahi WhatsApp number dein (country code ke saath, sirf digits).' });
  }
  const now = Date.now();
  const last = lastPairAtByNumber.get(number) || 0;
  if (now - last < PAIR_COOLDOWN_MS) {
    return res.status(429).json({ error: '30 second wait karein, phir dobara try karein.' });
  }
  lastPairAtByNumber.set(number, now);

  try {
    const s = await startSocket();
    // Wait briefly for the socket to be ready to request a code.
    for (let i = 0; i < 20 && sockState === 'connecting'; i++) {
      await new Promise((r) => setTimeout(r, 500));
    }
    if (s.authState?.creds?.registered) {
      return res.status(409).json({ error: 'Ye server pehle se paired hai. Pehle /logout karein.' });
    }
    const code = await s.requestPairingCode(number);
    log('pair code issued for', number);
    return res.json({ code, expiresInSec: 30, note: 'WhatsApp > Linked Devices > Link with phone number instead me ye code daalein.' });
  } catch (err) {
    log('pair failed:', err.message);
    return res.status(500).json({ error: 'Pair code nahi ban saka: ' + err.message });
  }
});

app.post('/logout', async (req, res) => {
  if (!req.body || req.body.confirm !== true) {
    return res.status(400).json({ error: 'Logout ke liye { "confirm": true } bhejein.' });
  }
  try {
    if (sock) await sock.logout();
  } catch { /* already out */ }
  sock = null;
  sockState = 'stopped';
  try { fs.rmSync(SESSION_DIR, { recursive: true, force: true }); } catch { /* ignore */ }
  return res.json({ ok: true, message: 'Logged out. Session delete ho gayi — dobara pair karna hoga.' });
});

app.listen(PORT, () => {
  log(`${BOT_NAME} backend listening on port ${PORT}`);
  log('WARNING: unofficial Baileys bot — test number only, ban risk hai.');
  // Start the socket so /pair can issue a code right away.
  startSocket().catch((e) => log('startSocket failed:', e.message));
});
