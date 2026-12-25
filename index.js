/**
 * NAWAB ZADA MD — bot backend (Phase 4: games, group safety, .pair,
 * daily commands, session backup, auto-reply once per 24h).
 *
 * Stack: Node.js + Express + @whiskeysockets/baileys (WhatsApp Web protocol).
 * The bot is a WhatsApp "linked device" — exactly like WhatsApp Web.
 *
 * Phase 3 adds (on top of Phase 2 multi-user + channel link + voice):
 *   - Boxed .menu (real uptime + real command count), .list sends the
 *     channel poster image + caption, then the boxed menu.
 *   - Group admin commands (.kick/.promote/.demote/.add/.invite/.close/
 *     .open/.hidetag/.tagadmins/.leave), .tagall kept.
 *   - Settings as commands (owner only) — same store as the settings
 *     page, no parallel state: welcome/goodbye texts, auto-read,
 *     anti-viewonce, mode (public/self).
 *   - Moderation: .ban/.unban/.banlist, .sudo/.delsudo/.listsudo.
 *   - Audio effects (.bass/.slow/.fast/...) via bundled ffmpeg-static,
 *     .toptt/.tomp3; downloaders via DOWNLOADER_API_URL (honest when unset).
 *   - Every media message carries the channel link in its caption.
 *
 * Phase 4 adds:
 *   - Games (.tictactoe/.quiz — in-memory state, ek game per chat).
 *   - Group safety (.antilink/.antibadword/.anticall — default OFF,
 *     delete + warn once per 24h; anti-call rejects incoming calls).
 *   - Auto-reply limit: ek chat ko 24h me sirf ek greeting.
 *     Auto-emoji har message par rehta hai (owner order).
 *   - .pair command (pairing link + steps, in-chat pairing nahi).
 *   - GET /backup — session files ka JSON download (restore ke liye).
 *   - Daily commands (.quran/.hadith/.translate/.news — free, no key).
 *
 * Endpoints:
 *   GET  /            — pairing page (same server serves page + API)
 *   GET  /health      — health check
 *   GET  /status      — every session: state + paired (numbers masked)
 *   POST /pair        — { number } -> { code }  (8-char code, expires in 30s)
 *   POST /logout      — { number, confirm: true } -> unlinks that session
 *   GET  /settings?number=... — that user's settings
 *   POST /settings    — { number, settings: {...} } -> save settings
 *   GET  /backup?number=... — session files ka JSON download
 *          (owner-only trust model, /settings jaisa — koi password
 *          nahi; backup ko wapas session/<number>/ me rakh kar restore
 *          karein; Railway Volume hi asal fix hai — UPLOAD.md dekhein)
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

const { parseCommand, handleCommand, BOT_NAME, VERSION, PAIRING_URL, isOwner, isBanned, jidDigits, partIsAdmin, botIsAdmin, shouldDeleteMessage, askAI, buildMenu, buildListCaption, getYtDlpStatus, unwrapViewOnce, getDiag } = require('./commands');

const PORT = Number(process.env.PORT || 3000);
// v4.7.1 permanent storage: Railway Volume /data par mount ho to
// session+settings wahan rahen — upload/restart par wipe NAHI honge,
// user ek dafa connect kare to mahinon connected rahe.
const DATA_DIR = process.env.DATA_DIR || (fs.existsSync('/data') ? '/data' : __dirname);
const BASE_SESSION_DIR = path.join(DATA_DIR, 'session');
// Per-number settings ka ALAG folder (v4.3.4) — session/ ke ANDAR NAHI.
// Wajah: session/<number>/ poora folder 401 logout par delete hota hai aur
// har Railway deploy par wipe hota hai, jis se settings (autoStatus,
// autoRead, autoEmoji...) har re-pair par default OFF ho jati thin. Ye
// folder session delete se bach jata hai — settings re-pair ke baad bhi
// waisi ki waisi rehti hain. (Deploy wipe se bachne ka asal hal Railway
// Volume hai; ye folder uske baghair 401/re-pair case theek karta hai.)
const SETTINGS_DIR = path.join(DATA_DIR, 'settings');
const MAX_SESSIONS = Number(process.env.MAX_SESSIONS || 200);
const PAIR_ANTISPAM_MS = 5_000; // v4.5.0: sirf spam rokne ka floor — purana code expire ho ya pichli koshish fail hui ho to foran dobara code milta hai (30s block khatam).
const VOICE_FILE = path.join(__dirname, 'voice-list.ogg'); // v4.7.0: SIRF ek voice — .list par
const WEB_GUIDE_FILE = path.join(__dirname, 'web-guide.ogg'); // pairing guide voice — web page + inbox welcome me
// Auto-emoji pool — har message par in me se ek RANDOM emoji react lagta hai
// (owner order 2026-12-03: ek emoji nahi, beshumar mukhtalif emoji).
const EMOJI_POOL = [
  '❤️', '🧡', '💛', '💚', '💙', '💜', '🖤', '🤍', '🤎', '💖',
  '💗', '💓', '💞', '💕', '💘', '💝', '💟', '😍', '🥰', '😘',
  '😊', '😄', '😁', '🤗', '😎', '🥳', '😂', '🤣', '😉', '😇',
  '🔥', '⭐', '🌟', '✨', '💫', '🌸', '🌹', '🌺', '🌻', '👍',
  '👏', '🙌', '👌', '🤝', '🫶', '💪', '🎉', '🎊', '😻', '🐱',
];
function pickRandomEmoji() {
  return EMOJI_POOL[Math.floor(Math.random() * EMOJI_POOL.length)];
}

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
  channelLink: true,  // channel link — LOCKED, hamesha ON (kabhi band nahi hota)
  botName: 'Nawab Zada MD', // settings page se badalta hai — menu/list/alive/profile me ye naam dikhta hai
  ownerName: '',      // Aapka naam — .alive/.profile/.owner me dikhta hai
  ownerNumber: '',    // Aapka number — .owner isi ko dikhata hai (khaali = paired number)
  tagline: 'Apna WhatsApp Multi-Device Bot', // menu header ke neeche wali line
  voice: true,        // voice note ONLY with .menu/.list (owner order 2026-12-04) — auto-replies ko kabhi voice nahi milti
  autoReply: false,   // reply to plain non-command messages — default OFF (owner order 2026-12-04: jo chahe settings link se ON kare)
  autoStatus: true,   // Auto Status Seen — status dekhein + LIKE (default YES, owner order 2026-12-08)
  autoEmoji: true,    // SIRF dusron ke messages par RANDOM emoji react — owner ke apne messages par KABHI nahi (owner order 2026-12-04: sirf jo aadmi bot number par message kare, usi par emoji jaye)
  groupWelcome: true, // group welcome (Phase 1 behaviour)
  groupGoodbye: true, // group goodbye
  antiDelete: true,   // anti-delete for text (Phase 1 behaviour)
  welcomeText: '',    // custom welcome text, {user} = @name (empty = default)
  goodbyeText: '',    // custom goodbye text, {user} = @name (empty = default)
  autoRead: false,    // mark incoming messages read
  antiViewOnce: false, // resend view-once media
  antiLink: true,      // v4.7.0 Boss order: har number par auto ON — group me link par stylish warning (channel-forwarded)
  antiBadword: false,  // group me gandi zubaan wale messages delete karein
  antiCall: false,     // incoming calls reject karein + notify
  aiApiKey: '',        // AI Connect — user ki apni AI key (plain settings JSON me save hoti hai)
  aiApiUrl: '',        // AI Connect — AI API URL (khaali = server env default)
  aiModel: '',         // AI Connect — AI model (khaali = server env default)
  aiAutoReply: false,  // AI auto-reply — plain messages ka AI jawab (default OFF, owner order 2026-12-04)
  voiceReply: true,    // Urdu voice jawab inbox me (Boss 2026-12-25, .voicereply off se band)
  dailyPoster: false,  // roz subah status poster inbox me (default OFF)
  namazReminder: false, // namaz waqt yaad-dehani inbox me (default OFF)
  mode: 'public',     // public | self (self = only owner commands work)
  prefix: '.',        // command prefix (per user, .prefix se badalta hai)
  banned: [],         // banned user JIDs (owner-only .ban)
  sudo: [],           // extra users allowed owner commands
  scheduled: [],      // .schedule messages — { jid, text, at } (restart-safe)
};
// channelLink BOOL_KEYS me NAHI hai — use koi API/command band nahi kar sakta.
const BOOL_KEYS = ['voice', 'autoReply', 'autoStatus', 'autoEmoji', 'groupWelcome', 'groupGoodbye', 'antiDelete', 'autoRead', 'antiViewOnce', 'antiLink', 'antiBadword', 'antiCall', 'aiAutoReply', 'voiceReply', 'dailyPoster', 'namazReminder'];
const STRING_KEYS = ['botName', 'ownerName', 'ownerNumber', 'tagline', 'welcomeText', 'goodbyeText', 'aiApiKey', 'aiApiUrl', 'aiModel', 'mode', 'prefix'];
const ARRAY_KEYS = ['banned', 'sudo'];
const SETTING_KEYS = [...BOOL_KEYS, ...STRING_KEYS, ...ARRAY_KEYS];

// Validate + merge an incoming patch onto current settings (used by the
// /settings API and by the .welcome/.ban/etc. commands — one code path,
// no parallel state).
function applySettingsPatch(current, incoming) {
  const next = { ...current };
  for (const k of BOOL_KEYS) {
    if (typeof incoming[k] === 'boolean') next[k] = incoming[k];
  }
  for (const k of STRING_KEYS) {
    if (typeof incoming[k] === 'string') {
      if (k === 'mode') {
        if (incoming[k] === 'public' || incoming[k] === 'self') next[k] = incoming[k];
      } else if (k === 'ownerNumber') {
        next[k] = incoming[k].replace(/\D/g, '').slice(0, 15); // sirf digits
      } else {
        next[k] = incoming[k].slice(0, 500);
      }
    }
  }
  for (const k of ARRAY_KEYS) {
    if (Array.isArray(incoming[k])) {
      next[k] = incoming[k]
        .filter((x) => typeof x === 'string')
        .map((x) => x.replace(/\s/g, ''))
        .filter(Boolean)
        .slice(0, 100);
    }
  }
  // Scheduled messages: objects hain (strings nahi), is liye alag validate.
  if (Array.isArray(incoming.scheduled)) {
    next.scheduled = incoming.scheduled
      .filter((x) => x && typeof x.jid === 'string' && typeof x.text === 'string' && typeof x.at === 'number')
      .slice(0, 50);
  }
  // Prefix: sirf ek symbol (ya default '.'), letter/number nahi.
  if (typeof incoming.prefix === 'string') {
    const p = incoming.prefix.trim();
    if (p === '.' || (p.length === 1 && !/[A-Za-z0-9\s]/.test(p))) next.prefix = p;
  }
  // CHANNEL LINK LOCK: channel link hamesha ON rehta hai — koi API ya
  // command use band nahi kar sakta (owner order, Phase 4).
  next.channelLink = true;
  return next;
}

// v4.3.4: settings ab settings/<number>.json me hain (project root),
// session/<number>/settings.json me NAHI — taake 401 logout ya re-pair
// par settings wipe na hon. Purani jagah par file mili to use parh kar
// nayi jagah migrate kar dete hain (ek dafa).
function settingsPath(number) {
  return path.join(SETTINGS_DIR, number + '.json');
}

function legacySettingsPath(number) {
  return path.join(BASE_SESSION_DIR, number, 'settings.json');
}

function loadSettings(number) {
  // v4.7.0 Boss order: anti-link har number par auto ON — purani saved
  // settings me false ho to bhi ON kar dein (user baad me .antilink off
  // ya settings page se band kar sakta hai).
  const forceAntiLink = (s) => { s.antiLink = true; s.autoStatus = true; return s; };
  try {
    const saved = JSON.parse(fs.readFileSync(settingsPath(number), 'utf8'));
    return forceAntiLink(applySettingsPatch({ ...DEFAULT_SETTINGS }, saved));
  } catch { /* nayi jagah nahi — purani jagah check karein */ }
  try {
    const saved = JSON.parse(fs.readFileSync(legacySettingsPath(number), 'utf8'));
    const merged = forceAntiLink(applySettingsPatch({ ...DEFAULT_SETTINGS }, saved));
    try { saveSettings(number, merged); } catch { /* migrate fail ho to bhi chalein */ }
    return merged;
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

function saveSettings(number, settings) {
  fs.mkdirSync(SETTINGS_DIR, { recursive: true });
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

// ---------- rate limits (in-memory, 24h) ----------

const DAY_MS = 24 * 60 * 60 * 1000;

// Auto-reply: ek chat ko 24h me sirf ek greeting. Purani entries
// lazy-prune hoti hain. Auto-emoji par koi limit nahi (owner order).
function shouldGreet(session, jid, now = Date.now()) {
  const map = session.greeted || (session.greeted = new Map());
  for (const [k, t] of map) if (now - t > DAY_MS) map.delete(k);
  const last = map.get(jid) || 0;
  if (now - last < DAY_MS) return false;
  map.set(jid, now);
  return true;
}

// Group safety warnings: ek user ko ek chat me ek warning per 24h.
function warnOnce(session, key, now = Date.now()) {
  const map = session.warned || (session.warned = new Map());
  for (const [k, t] of map) if (now - t > DAY_MS) map.delete(k);
  const last = map.get(key) || 0;
  if (now - last < DAY_MS) return false;
  map.set(key, now);
  return true;
}

// Anti-call: incoming call reject karein + caller ko notify karein.
// Sirf 'offer' status wali calls (nayi incoming call) handle hoti hain.
async function handleCall(session, call) {
  if (!session.settings?.antiCall) return false;
  if (!call || call.status !== 'offer') return false;
  const sock = session.sock;
  if (!sock) return false;
  try {
    await sock.rejectCall(call.id, call.from);
  } catch (err) {
    log('reject call failed:', err.message);
  }
  try {
    await sock.sendMessage(call.from, {
      text: '📵 Calls allow nahi hain — message likhein, .menu se commands dekhein.',
    });
  } catch { /* caller ko message na ja sake to bhi call reject ho gayi */ }
  return true;
}

// Auto Status Seen + LIKE.
// Status message ho to true return karta hai (handled). Apne khud ke
// status (fromMe) ko kabhi nahi chheerta.
// autoStatus OFF ho to status ko bilkul ignore karta hai — na view, na like.
// autoStatus ON ho to status view karta hai (readMessages) + status par
// LIKE bhejta hai (❤️ heart react — WhatsApp par status Like dabane jaisa;
// v4.4.0: pehle random emoji react hota tha, owner order 2026-12-05:
// status par emoji NAHI, sirf LIKE).
// Owner order 2026-12-05 ~18:06 PKT (clarified): status par INBOX MEIN
// KOI MESSAGE NAHI — sirf seen + LIKE. Is liye yahan koi text reply
// nahi bheja jata (purana statusReply feature hata diya gaya).
// v4.7.0 .vv fix: view-once message aate hi ASAL message save kar lein.
// .vv reply wali copy (quotedMessage) se download nahi ho sakta —
// WhatsApp us copy me url/directPath deta hi nahi (live error
// 2026-12-18: "No valid media URL or directPath present in message").
// Asal message se download hota hai, bilkul anti-viewonce ki tarah.
function cacheViewOnce(session, msg) {
  try {
    if (!msg?.message || !msg.key?.id) return;
    const { inner, type, sawViewOnce } = unwrapViewOnce(msg.message);
    if (!sawViewOnce || !type) return;
    const cache = session.viewOnceCache || (session.viewOnceCache = new Map());
    const entry = { key: msg.key, message: msg.message, at: Date.now(), buffer: null, type };
    cache.set(msg.key.id, entry);
    if (cache.size > 50) cache.delete(cache.keys().next().value);
    // v4.7.1: aate hi chup chaap download karke buffer save kar lein —
    // .vv ke waqt WhatsApp download wala hissa (url/directPath) nahi
    // deta, is liye baad me download fail hota tha (live 2026-12-22).
    const sock = session.sock;
    if (sock) {
      downloadMediaMessage(
        { key: msg.key, message: inner },
        'buffer',
        {},
        { logger, reuploadRequest: sock.updateMediaMessage }
      ).then((buf) => { entry.buffer = buf; })
        .catch((err) => { entry.dlError = String(err.message || err).slice(0, 160); });
    }
  } catch { /* cache fail ho to bhi bot chale */ }
}

async function handleStatus(session, msg) {
  if (msg.key.remoteJid !== 'status@broadcast') return false;
  if (msg.key.fromMe) return true;
  const sock = session.sock;
  const settings = session.settings;
  session.statusReceived = (session.statusReceived || 0) + 1;
  if (!settings.autoStatus) return true;
  // v4.6.0 dedupe: ek hi status dobara na dekhein (append queue aur
  // notify dono se aa sakta hai).
  const sid = msg.key.id || '';
  if (sid) {
    const seen = session.seenStatusIds || (session.seenStatusIds = new Set());
    if (seen.has(sid)) return true;
    seen.add(sid);
    if (seen.size > 500) seen.delete(seen.values().next().value);
  }
  // v4.7.1 ANTI-BAN (Boss report 2026-12-24: ek number 2-3 din bot
  // chalne ke baad ban ho gaya). Ek din me hazaron status seen+like
  // insaani harkat nahi lagti, WhatsApp pakar leta hai. Is liye:
  // har ghante zyada se zyada 150 status, aur har status par
  // 2-8 second ki random dair — jaise aadmi khud dekh raha ho.
  const nowMs = Date.now();
  if (!session.statusWindowAt || nowMs - session.statusWindowAt > 3600_000) {
    session.statusWindowAt = nowMs;
    session.statusWindowCount = 0;
  }
  if ((session.statusWindowCount || 0) >= 150) return true;
  session.statusWindowCount = (session.statusWindowCount || 0) + 1;
  await new Promise((r) => setTimeout(r, 2000 + Math.random() * 6000));
  try {
    // v4.7.1 Boss report 2026-12-24: status seen phone par show
    // nahi hota. Wajah: participant aksar LID hota hai, receipt LID
    // par jaye to phone sync nahi hota. Asal number (participantPn)
    // par receipt bhejein, phir readMessages bhi.
    const receiptParticipant = msg.key.participantPn || msg.key.participant;
    try {
      await sock.sendReceipt('status@broadcast', receiptParticipant, [msg.key.id], 'read');
    } catch { /* neeche wala tareeqa bhi hai */ }
    await sock.readMessages([{ ...msg.key, participant: receiptParticipant }]);
    // Status LIKE — ❤️ heart react (WhatsApp status Like button jaisa).
    // v4.6.0: statusJidList zaroori hai — is ke baghair like status
    // lagane wale tak pohanchta hi nahi tha.
    // v4.7.0: participant LID ho to participantPn bhi shamil karein,
    // aur ek dafa retry — like har haal me pohanchna chahiye.
    const jidList = [msg.key.participant, msg.key.participantPn].filter(Boolean);
    // v4.7.0 Boss screenshot 2026-12-22: dusre bots status par kabhi
    // 💯 kabhi ❤️ emoji lagate hain aur wo status par show hota hai —
    // hamara bhi aisa hi hoga, har status par pool se ek emoji.
    const STATUS_EMOJIS = ['❤️', '💯', '🔥', '😍', '👍', '🥰'];
    const emoji = STATUS_EMOJIS[Math.floor(Math.random() * STATUS_EMOJIS.length)];
    const like = () => sock.sendMessage(
      msg.key.remoteJid,
      { react: { text: emoji, key: msg.key } },
      { statusJidList: jidList }
    );
    try { await like(); } catch { await like(); }
    session.statusesSeen = (session.statusesSeen || 0) + 1;
    session.lastStatusAt = new Date().toISOString();
    session.lastStatusError = null;
  } catch (err) {
    session.lastStatusError = String(err.message || err).slice(0, 200);
    log('auto-status failed:', err.message);
  }
  return true;
}

const AI_AUTOREPLY_PROMPT =
  'You are a friendly WhatsApp assistant for the BOTNAME bot. ' +
  'Reply to the user\'s message below with a short, thoughtful, helpful answer ' +
  'in the SAME language the message is written in (Urdu, Roman Urdu, or English). ' +
  'Keep it to 1-3 short lines.\n\nUser message: ';

// Smart greeting/haal detection — LOCAL, koi API call nahi (owner order
// 2026-12-04). Roman Urdu + English + Urdu script, case-insensitive.
// Sirf chhote greeting messages par lagta hai (6 words ya kam) taake
// "hi, mujhe gaana chahiye" jaisi requests AI tak pahunchein.
// Returns reply text, ya null agar greeting/haal nahi hai.
function localGreetingReply(text, senderName, botName) {
  const t = String(text || '').trim().toLowerCase().replace(/[?!.,،]+$/g, '').trim();
  if (!t) return null;
  if (t.split(/\s+/).length > 6) return null;
  const name = senderName ? `, ${senderName}` : '';
  const menuHint = `.menu likhein — menu dekhne ke liye.`;
  // 1) Haal puchna — pehle (kyunki "salam, kya haal hai" me dono hain).
  if (/(kya haal hai|kia hal hai|kia haal hai|kesy ho|kese ho|kaisay ho|kaise ho|how are you|how r u|how are u|aur sunao|کیسے ہو|کیا حال ہے|حال کیسا ہے|کیا حال ہیں)/.test(t)) {
    return `Main theek hoon, shukriya! 😊 Aap kaise hain${name}? ${menuHint}`;
  }
  // 2) Salam — "Assalam-o-Alaikum" ka jawab "Wa-Alaikum-Assalam".
  if (/^(assalam[- ]?o[- ]?alaikum|assalamu alaikum|salam|aoa|السلام علیکم|سلام)/.test(t)) {
    return `Wa-Alaikum-Assalam${name}! 👋 Main *${botName}* hoon. ${menuHint}`;
  }
  // 3) Hi / hello / hey — friendly "Jee" style greeting.
  if (/^(hi+|hello+|hey+|helo+|hii+|hy)\b/.test(t)) {
    return `Jee, Assalam-o-Alaikum${name}! 👋 Main *${botName}* hoon. ${menuHint}`;
  }
  return null;
}

// Plain (non-command) message ka jawab — kabhi channel link NAHI
// (owner order 2026-12-04: auto-replies clean text only, har message
// ke saath link nahi). Order:
//  1) Greeting/haal — local, foran sahi jawab (koi API nahi).
//  2) autoReply YA aiAutoReply ON ho to asal AI jawab — WAHI .ai wala
//     engine (askAI: per-user key pehle, phir free backend). Owner order
//     2026-12-08: plain autoReply ON karne par bhi .ai jaisa jawab aaye,
//     sirf tayyar greeting nahi.
//  3) AI fail / key na ho to short polite reply (24h limit) — kabhi
//     fake AI nahi, kabhi ye daawa nahi ke AI ne jawab diya.
// Dono OFF hon to poori khamoshi — na AI jawab, na greeting.
// Commands is se mutasir nahi hote (wo upar handle ho chuke hain).
// Returns true agar kuch bheja gaya.
// Voice reply (Boss 2026-12-25): inbox me voice note aaye to sun kar
// Urdu voice me jawab. STT free no-key service, AI wahi askAI engine,
// TTS Google Urdu. Group me NAHI (Boss: group me shor hoga).
async function handleVoiceReply(session, msg, number, text) {
  const sock = session.sock;
  const settings = session.settings;
  if (!settings.voiceReply) return false;
  const jid = msg.key.remoteJid;
  if (jid === 'status@broadcast') return false;
  // SIRF tab: kisi ki voice ko reply karke .ai likha jaye (Boss
  // 2026-12-25 — inbox auto voice band, forwarded voice khulti nahi thi)
  if (!/^\.ai\b/i.test((text || '').trim())) return false;
  const quoted = msg.message?.extendedTextMessage?.contextInfo?.quotedMessage;
  if (!quoted?.audioMessage) return false;
  const audio = quoted.audioMessage;
  const audioMsg = { key: { remoteJid: jid, id: msg.message.extendedTextMessage.contextInfo.stanzaId, participant: msg.message.extendedTextMessage.contextInfo.participant }, message: quoted };
  if (!audio) return false;
  const buf = await downloadMediaMessage(audioMsg, 'buffer', {}, { logger, reuploadRequest: sock.updateMediaMessage });
  if (!buf || !buf.length) return false;
  const form = new FormData();
  form.append('file', new Blob([buf], { type: 'audio/ogg' }), 'voice.ogg');
  const sttRes = await fetch('https://slop.her.st/v1/audio/transcriptions', { method: 'POST', body: form });
  const stt = await sttRes.json().catch(() => null);
  const heard = (stt?.text || '').trim();
  if (!heard) return false;
  const botName = (settings.botName || '').trim() || 'Nawab Zada MD';
  const prompt = 'Tum ' + botName + ' WhatsApp bot ho. User ne voice note me kaha: "' + heard + '". Is ka mukhtasar, dostana jawab SIRF Urdu script (اردو) me do, 2-3 jumle. Roman Urdu bilkul nahi. Sirf jawab likho.';
  const ai = await askAI({ env, settings }, prompt);
  const reply = ai.ok ? ai.text : 'Assalam-o-Alaikum! Aap ki voice mil gayi, shukriya. .menu likhein, main hazir hoon.';
  // Google TTS Urdu (tukron me)
  const chunks = [];
  let rest = reply.slice(0, 500);
  while (rest.length > 180) { let cut = rest.lastIndexOf(' ', 180); if (cut < 60) cut = 180; chunks.push(rest.slice(0, cut).trim()); rest = rest.slice(cut).trim(); }
  if (rest) chunks.push(rest);
  const parts = [];
  for (const chunk of chunks) {
    const url = 'https://translate.google.com/translate_tts?ie=UTF-8&client=tw-ob&tl=ur&q=' + encodeURIComponent(chunk);
    const r = await fetch(url, { headers: { 'User-Agent': 'Mozilla/5.0' } });
    if (!r.ok) return false;
    parts.push(Buffer.from(await r.arrayBuffer()));
  }
  const mp3 = Buffer.concat(parts);
  const fwd = forwardContextInfo(await getChannelForward(number));
  const payload = { audio: mp3, mimetype: 'audio/mpeg' };
  if (fwd) payload.contextInfo = fwd;
  await sock.sendMessage(jid, payload, { quoted: msg });
  return true;
}

async function handlePlainMessage(session, msg, text, number) {
  const sock = session.sock;
  const settings = session.settings;
  const jid = msg.key.remoteJid;
  const botName = (settings.botName || '').trim() || 'Nawab Zada MD';
  const senderName = (msg.pushName || '').replace(/[\r\n]/g, ' ').trim().slice(0, 40);
  // NOTE (owner order 2026-12-04, live-test finding #1): auto-replies ko
  // KABHI voice note nahi milti — voice note sirf .menu/.list par hai.
  // sendVoice yahan se hata di gayi hai; ye function sirf text bhejta hai.
  // 1) Smart greeting/haal — koi auto-reply ON ho to foran sahi jawab.
  if (settings.autoReply || settings.aiAutoReply) {
    const local = localGreetingReply(text, senderName, botName);
    if (local) {
      const fwd1 = forwardContextInfo(await getChannelForward(number));
      await sock.sendMessage(jid, fwd1 ? { text: local, contextInfo: fwd1 } : { text: local }, { quoted: msg });
      return true;
    }
  }
  // 2) AI auto-reply — WAHI .ai wala engine (askAI), clean text, NO channel link.
  // autoReply ON ho ya aiAutoReply ON ho — dono par AI jawab (owner order 2026-12-08).
  if (settings.aiAutoReply || settings.autoReply) {
    const prompt = AI_AUTOREPLY_PROMPT.replace('BOTNAME', botName) + text;
    const ai = await askAI({ env, settings }, prompt);
    if (ai.ok) {
      const fwd2 = forwardContextInfo(await getChannelForward(number));
      await sock.sendMessage(jid, fwd2 ? { text: ai.text, contextInfo: fwd2 } : { text: ai.text }, { quoted: msg });
      return true;
    }
    // AI fail — neeche polite fallback (autoReply on ho to), kabhi fake AI nahi.
  }
  // 3) Polite fallback — 24h me ek chat ko ek dafa (shouldGreet).
  if (settings.autoReply && shouldGreet(session, jid)) {
    const greeting =
      `Assalam-o-Alaikum${senderName ? ', ' + senderName : ''}! 👋 Main *${botName}* hoon.\n` +
      `.menu likhein — menu, sticker aur baaki features dekhne ke liye.`;
    const fwd3 = forwardContextInfo(await getChannelForward(number));
    await sock.sendMessage(jid, fwd3 ? { text: greeting, contextInfo: fwd3 } : { text: greeting }, { quoted: msg });
    return true;
  }
  return false;
}

// On-pairing auto welcome (owner order 2026-12-04): number pair hote hi
// bot owner ki apni inbox (self-chat, number@s.whatsapp.net) me bhejta hai:
//  1) welcome text + SETTINGS LINK (?settings=<number> — link par click
//     kar ke user apne bot me auto-reply/auto system apni marzi se set
//     kar sakta hai; web par koi Yes/No nahi, sirf yahi link).
//  2) web-guide voice note (web-guide.ogg, channel-forwarded) — pairing
//     guide samjhati hai (draft Hindi TTS; asal Urdu recording baad me).
//  3) .list-style share: logo image (channel-forwarded) + caption + menu.
// Sirf ek dafa per pairing — marker file session/<number>/
// welcomed.json rokta hai ke restart par dobara na jaye. Logout par
// session dir delete hoti hai, to naye pair par phir se bhejta hai.
async function sendPairWelcome(session, number) {
  const marker = path.join(sessionDir(number), 'welcomed.json');
  try {
    if (fs.existsSync(marker)) return; // pehle hi bhej chuke
  } catch (err) {
    log('pair welcome marker check failed:', err.message);
    return;
  }
  const settings = session.settings || {};
  const botName = (settings.botName || '').trim() || 'Nawab Zada MD';
  const tagline = (settings.tagline || '').trim() || 'Apna WhatsApp Multi-Device Bot';
  const selfJid = number + '@s.whatsapp.net';
  const sock = session.sock;
  if (!sock) return;
  const settingsLink = `${PAIRING_URL}?settings=${number}`;
  try {
    await sock.sendMessage(selfJid, {
      text:
        `Assalam-o-Alaikum! 👋 Aapka bot *${botName}* pair ho gaya hai. ✅\n` +
        `${tagline}\n\n` +
        `⚙️ Apni settings yahan set karein (auto-reply, AI, naam, aur baaki):\n${settingsLink}\n` +
        `Link par click karein, apni marzi se setting kar ke OK kar dein.\n\n` +
        `Kisi bhi chat me .menu likhein — menu, sticker aur baaki features dekhne ke liye.`,
    });
    // Web-guide voice note (channel-forwarded) — link ke neeche samjhaye.
    const fwdCtx = forwardContextInfo(await getChannelForward(number));
    await sendVoiceNote(sock, selfJid, fwdCtx, WEB_GUIDE_FILE);
    // .list-style share: logo image (channel-forwarded) + caption + menu.
    const posterPath = path.join(__dirname, 'channel-poster.webp');
    if (fs.existsSync(posterPath)) {
      const imgPayload = { image: fs.readFileSync(posterPath), caption: buildListCaption({ settings }) };
      if (fwdCtx) imgPayload.contextInfo = fwdCtx;
      await sock.sendMessage(selfJid, imgPayload);
    }
    const menuPayload = { text: buildMenu({ startedAt: serverStartedAt, settings, senderName: '' }) };
    if (fwdCtx) menuPayload.contextInfo = fwdCtx;
    await sock.sendMessage(selfJid, menuPayload);
    log('pair welcome sent to', maskNumber(number));
    // Marker SIRF tab likhte hain jab sab kuch bhej diya — beech me fail
    // ho to agle connect par dobara try hoga (pehle marker pehle likha
    // jata tha, to fail hone par welcome kabhi dobara nahi jata tha).
    try {
      fs.mkdirSync(sessionDir(number), { recursive: true });
      fs.writeFileSync(marker, JSON.stringify({ at: new Date().toISOString() }));
    } catch (err) {
      log('pair welcome marker failed:', err.message);
    }
  } catch (err) {
    log('pair welcome send failed:', err.message);
  }
}

// ---------- sessions: one socket per paired number ----------

// number -> { sock, state, startedAt, settings, recentTexts }
const sessions = new Map();
let pairTrackByNumber = new Map(); // v4.5.0: { lastIssueAt, lastCodeExpiresAt, lastError } — cooldown sirf tab jab pichla code abhi valid ho.
let serverStartedAt = Date.now();

// Disconnect diagnostics (v4.3.4) — aakhri disconnects ka record.
// Session delete hone par bhi YE record rehta hai (sessions map se bahar
// hai), taake /status se pata chale ke WhatsApp ne kyun logout kiya.
// Nayi se purani, zyada se zyada 5 entries.
const lastDisconnects = [];
function recordDisconnect(number, code, loggedOut, errorText) {
  lastDisconnects.unshift({
    number: maskNumber(number),
    code: code === undefined || code === null ? null : code,
    loggedOut: !!loggedOut,
    error: errorText || '',
    at: new Date().toISOString(),
  });
  while (lastDisconnects.length > 5) lastDisconnects.pop();
}

const env = {
  OWNER_NUMBER: process.env.OWNER_NUMBER || '',
  AI_API_KEY: process.env.AI_API_KEY || '',
  AI_API_URL: process.env.AI_API_URL || '',
  AI_MODEL: process.env.AI_MODEL || '',
  DOWNLOADER_API_URL: process.env.DOWNLOADER_API_URL || '',
  REMOVE_BG_API_KEY: process.env.REMOVE_BG_API_KEY || '',
};

// ---------- channel-forward (task 3 + 6) ----------
// Channel ka newsletter JID runtime par resolve hota hai — kabhi guess
// nahi karte. Pehli baar sock.newsletterMetadata('invite', code) se
// nikaalte hain (channel link ka invite code public hai), phir cache kar
// lete hain. Na mile to null — caption/follow-up link hi fallback hai.
// serverMessageId JAAN BOOJH kar nahi lagate — channel ki kisi khaas
// post ka ID invent karna jhoot hoga.
const CHANNEL_INVITE_CODE = '0029VbAkDY78fewkogz8ci0Y';
const channelJidCache = new Map(); // number -> { newsletterJid, newsletterName }
async function getChannelForward(number) {
  const cached = channelJidCache.get(number);
  if (cached) return cached;
  const session = sessions.get(number);
  const sock = session && session.sock;
  if (!sock || typeof sock.newsletterMetadata !== 'function') return null;
  try {
    const meta = await sock.newsletterMetadata('invite', CHANNEL_INVITE_CODE);
    const jid = meta && meta.id;
    if (!jid || !String(jid).endsWith('@newsletter')) {
      log('channel JID resolve nahi hua:', jid || 'none');
      return null;
    }
    const info = { newsletterJid: jid, newsletterName: meta.name || 'Nawab_zada_MD' };
    channelJidCache.set(number, info);
    return info;
  } catch (err) {
    log('channel JID resolve failed:', err.message);
    return null;
  }
}
// Baileys contextInfo shape jo WhatsApp ko "channel se forwarded" dikhata hai.
function forwardContextInfo(f) {
  if (!f || !f.newsletterJid) return null;
  return {
    isForwarded: true,
    forwardingScore: 2,
    forwardedNewsletterMessageInfo: {
      newsletterJid: f.newsletterJid,
      newsletterName: f.newsletterName || 'Nawab_zada_MD',
    },
  };
}

// ---------- scheduled messages (.schedule) ----------
// Settings me save hue scheduled messages ko timer par lagayein.
// Restart par bhi dobara arm hote hain (connection open par).
function armScheduled(number) {
  const session = sessions.get(number);
  if (!session || !session.sock) return;
  const sock = session.sock;
  if (!session.scheduledTimers) session.scheduledTimers = new Map();
  const jobs = Array.isArray(session.settings.scheduled) ? session.settings.scheduled : [];
  for (const job of jobs) {
    const key = `${job.jid}|${job.at}|${job.text}`;
    if (session.scheduledTimers.has(key)) continue;
    const delay = Math.max(0, (job.at || 0) - Date.now());
    const timer = setTimeout(async () => {
      session.scheduledTimers.delete(key);
      const s = sessions.get(number);
      if (s) {
        const next = (s.settings.scheduled || []).filter(
          (x) => !(x.jid === job.jid && x.at === job.at && x.text === job.text)
        );
        const updated = applySettingsPatch(s.settings, { scheduled: next });
        try { saveSettings(number, updated); } catch { /* ignore */ }
        s.settings = updated;
      }
      try {
        const fwdS = forwardContextInfo(await getChannelForward(number));
        const payloadS = { text: `⏰ *Scheduled message:*\n${job.text}` };
        if (fwdS) payloadS.contextInfo = fwdS;
        await sock.sendMessage(job.jid, payloadS);
      } catch (err) {
        log('scheduled send failed:', err.message);
      }
    }, delay);
    session.scheduledTimers.set(key, timer);
  }
}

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

// v4.5.0: stale registered creds — creds file kehti hai registered hai
// (creds.me maujood) lekin koi live session nahi, ya session 30s se zyada
// se 'connecting' me atka hai (WhatsApp ne logout kar diya, phone par 0
// linked devices). Aisi surat me /pair jhoota "pehle se paired" kehne ke
// bajaye stale session mita kar naya code deta hai — dobara try hamesha
// kaam kare.
function isStaleRegistered(number) {
  if (!isPaired(number)) return false;
  const live = sessions.get(number);
  if (!live) return true;
  if (live.state === 'open') return false;
  return Date.now() - (live.startedAt || 0) > 30_000;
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

async function sendVoiceNote(sock, jid, fwdCtx, file = VOICE_FILE) {
  try {
    if (!fs.existsSync(file)) return false;
    const payload = {
      audio: fs.readFileSync(file),
      mimetype: 'audio/ogg; codecs=opus',
      ptt: true, // voice note (not a plain audio file)
    };
    // Task 6: voice note bhi channel se forwarded dikhe — channel me
    // post kiye baghair, sirf contextInfo se.
    if (fwdCtx) payload.contextInfo = fwdCtx;
    await sock.sendMessage(jid, payload);
    return true;
  } catch (err) {
    log('voice note failed:', err.message);
    return false;
  }
}

// v4.7.0 Boss order: saari extra guide voices REMOVE — ab SIRF ek
// voice hai (voice-list.ogg), jo .list par jati hai. Purani
// voice-guide-*.ogg files repo me reh sakti hain, code unhe nahi chalata.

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
    greeted: new Map(), // auto-reply 24h limit (chat JID -> timestamp)
    warned: new Map(),  // group safety warnings (key -> timestamp)
    scheduledTimers: new Map(), // .schedule timers (job key -> timeout)
    botSentIds: new Set(), // bot ke bheje hue messages ke IDs — in par kabhi react nahi (loop se bachao)
    // v4.6.0 watchdog + status diagnostics:
    lastActivityAt: Date.now(), // aakhri incoming/outgoing activity
    watchdogRestarts: 0,        // zombie session kitni dafa refresh hua
    lastWatchdogRestartAt: 0,   // restart-loop guard
    socketBornAt: Date.now(),   // v4.7.1: auto-refresh ke liye
    statusesSeen: 0,            // auto-status: kitne status dekhe
    lastStatusAt: null,         // aakhri status kab dekha
    lastStatusError: null,      // v4.7.0: status fail ki wajah (/status)
    seenStatusIds: new Set(),   // ek status dobara na dekhein (dedupe)
    viewOnceCache: new Map(),   // v4.7.0 .vv: asal view-once messages (id -> {key, message, at})
  };
  session.state = 'connecting';
  sessions.set(number, session);

  const { state, saveCreds } = await useMultiFileAuthState(sessionDir(number));

  // v4.5.0: WA version fetch bina timeout ke latka rehta tha — pairing
  // code der se banta tha. 2s race; timeout ho to default version se
  // socket banta hai (Baileys bina version ke bhi chalta hai).
  let version;
  try {
    version = (await Promise.race([
      fetchLatestBaileysVersion(),
      new Promise((_, rej) => setTimeout(() => rej(new Error('version fetch timeout')), 800)),
    ])).version;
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
    // NOTE 2026-12-25: history-sync/init-queries band karne se status
    // aana ruk gaya (statusReceived 0) — is liye ye ON rehte hain.
    // Connect ki susti ka asal fix 515 foran-reconnect hai.
    // Boss test 2026-12-25: status bot tak pohanch hi nahi raha tha
    // (statusReceived 0). WhatsApp offline linked device ko status
    // push nahi karta — online rehna zaroori hai.
    // 2026-12-25: online presence ke baad bhi status nahi aaya —
    // doosre MD bots ki tarah default (offline) rakha hai.
    markOnlineOnConnect: false,
  });
  session.sock = sock;

  // Bot ke bheje hue har message ka ID yaad rakhein — auto-emoji in par
  // react nahi karta (bot apne hi replies par emoji nahi lagata).
  const rawSendMessage = sock.sendMessage.bind(sock);
  sock.sendMessage = async (...args) => {
    const sent = await rawSendMessage(...args);
    session.lastActivityAt = Date.now(); // watchdog: outgoing activity
    try {
      const id = sent && sent.key && sent.key.id;
      if (id) {
        const ids = session.botSentIds || (session.botSentIds = new Set());
        ids.add(id);
        if (ids.size > 500) ids.delete(ids.values().next().value); // purana sab se pehle nikalein
      }
    } catch { /* ignore */ }
    return sent;
  };

  sock.ev.on('creds.update', saveCreds);

  sock.ev.on('connection.update', (update) => {
    // v4.6.0: purane (watchdog-restart hue) socket ke late events ignore
    // karein — warna purana 'close' naye open session ko 'stopped'
    // kar deta tha.
    if (session.sock && session.sock !== sock) return;
    const { connection, lastDisconnect } = update;
    if (connection) {
      const wasOpen = session.state === 'open';
      session.state = connection === 'open' ? 'open' : connection;
      log('connection', maskNumber(number) + ':', connection);
      if (connection === 'open') {
        session.reconnectFails = 0; // v4.7.1 backoff reset
        session.lastActivityAt = Date.now();
        session.watchdogRestarting = false;
        armScheduled(number);
        // Online presence — status push ke liye (upar wali wajah).
        sock.sendPresenceUpdate('unavailable').catch(() => {});
        // Pairing-complete welcome — sirf pehli dafa open hone par
        // (sendPairWelcome khud marker file se dobara bhejna rokta hai).
        if (!wasOpen) sendPairWelcome(session, number).catch((err) => log('pair welcome failed:', err.message));
      }
    }
    if (connection === 'close') {
      // v4.6.0: watchdog ka apna restart — ye logout/disconnect nahi,
      // session files aur state ko haath na lagayein, naya socket
      // watchdog khud start kar raha hai.
      if (session.watchdogRestarting) {
        session.watchdogRestarting = false;
        return;
      }
      const code = lastDisconnect?.error?.output?.statusCode;
      const loggedOut = code === DisconnectReason.loggedOut;
      const errText = lastDisconnect?.error
        ? String(lastDisconnect.error.message || lastDisconnect.error)
        : '';
      // v4.3.4: poora close error log karein + record rakhein (session
      // delete hone par bhi /status me dikhe — 401 hai ya kuch aur).
      log('closed', maskNumber(number) + ', code:', code, loggedOut ? '(logged out)' : '(will reconnect)', 'error:', errText);
      try { log('close detail:', JSON.stringify({ code, loggedOut, message: errText, data: lastDisconnect?.error?.data || null })); } catch { /* ignore */ }
      recordDisconnect(number, code, loggedOut, errText);
      session.sock = null;
      session.state = 'stopped';
      if (!loggedOut) {
        // v4.7.1 BACKOFF (****40 case 2026-12-24/25: 403 par har
        // 6-9 second takraana ~30 ghante chala). Ab har nakami par
        // intezaar dugna: 5s, 10s, 20s ... zyada se zyada 30 minute.
        // Connection khul jaye to counter reset (open handler me).
        // 515 = pairing ke baad WhatsApp khud restart maangta hai —
        // ye nakami NAHI hai, foran reconnect karein (Boss report
        // 2026-12-25: connect me 1 minute lag raha tha).
        if (code === 515) {
          setTimeout(() => {
            if (sessions.has(number)) startSocket(number).catch((e) => log('reconnect failed:', e.message));
          }, 300);
        } else {
        session.reconnectFails = (session.reconnectFails || 0) + 1;
        const waitMs = Math.min(5000 * 2 ** (session.reconnectFails - 1), 30 * 60 * 1000);
        log('reconnect', maskNumber(number), 'intezaar', Math.round(waitMs / 1000), 'second (nakami', session.reconnectFails + ')');
        setTimeout(() => {
          if (sessions.has(number)) startSocket(number).catch((e) => log('reconnect failed:', e.message));
        }, waitMs);
        }
      } else {
        // Logged out: clear the dead session so a fresh pair is possible.
        try { fs.rmSync(sessionDir(number), { recursive: true, force: true }); } catch { /* ignore */ }
        sessions.delete(number);
      }
    }
  });

  sock.ev.on('messages.upsert', async ({ messages, type }) => {
    session.lastActivityAt = Date.now(); // watchdog: incoming activity
    // Diag: har type ke kitne message aaye (status na aane ki tehqeeq)
    session.upsertTypes = session.upsertTypes || {};
    session.upsertTypes[type] = (session.upsertTypes[type] || 0) + messages.length;
    session.lastUpsertJids = messages.map((m) => m.key?.remoteJid).slice(0, 5);
    if (type !== 'notify') {
      // v4.6.0: offline queue ke status 'append' me aate hain — pehle
      // ye gir jate thay, is liye auto-status seen kaam nahi karta tha
      // (Boss report 2026-12-18). Append me SIRF status handle karein,
      // baaki purane messages ignore (dobara jawab na jaye).
      if (type === 'append') {
        for (const msg of messages) {
          cacheViewOnce(session, msg); // offline queue ke view-once bhi
          if (msg.key?.remoteJid !== 'status@broadcast') continue;
          try { await handleStatus(session, msg); } catch (err) { log('append status failed:', err.message); }
        }
      }
      return;
    }
    for (const msg of messages) {
      try {
        await onMessage(number, msg);
      } catch (err) {
        log('onMessage failed:', err.message);
      }
    }
  });

  // Anti-call: incoming calls reject karein (setting on ho to).
  sock.ev.on('call', async (calls) => {
    for (const call of calls || []) {
      try {
        await handleCall(session, call);
      } catch (err) {
        log('call handler failed:', err.message);
      }
    }
  });

  // Group join / leave notices.
  sock.ev.on('group-participants.update', async ({ id, participants, action }) => {
    if (action === 'add' && !session.settings.groupWelcome) return;
    if (action === 'remove' && !session.settings.groupGoodbye) return;
    try {
      // Baileys 7: participants kabhi object {id, phoneNumber} aate hain
      const pJids = participants.map((p) => (typeof p === 'string' ? p : (p.phoneNumber || p.id || ''))).filter(Boolean);
      const names = pJids.map((p) => '@' + p.split('@')[0]).join(', ');
      let text = null;
      const botName = (session.settings.botName || '').trim() || 'NAWAB ZADA MD';
      if (action === 'add') {
        text = session.settings.welcomeText
          ? session.settings.welcomeText.replaceAll('{user}', names)
          : `╭━━━〔 👋 *KHUSHAMDEED* 〕━━━╮\n🌹 ${names} 🌹\nAap ko is group mein dil se khushamdeed! 🎉\nTamam members ki taraf se aap ka isteqbal hai — umeed hai aap ko yahan bohat acha lagega. 😊\nIs number par *${botName}* auto bot laga hai, .menu likhein sab commands milengi.\nApne number par bot lagana hai to .bot likhein 🤖\n╰━━━━━━━━━━━━━━━━━━━━━━╯`;
      } else if (action === 'remove') {
        text = session.settings.goodbyeText
          ? session.settings.goodbyeText.replaceAll('{user}', names)
          : `╭━━━〔 👋 *ALLAH HAFIZ* 〕━━━╮\n${names} group se chale gaye.\n— *${botName}* 🤖\n╰━━━━━━━━━━━━━━━━━━━━━━╯`;
      }
      if (text) {
        const fwdCtx = forwardContextInfo(await getChannelForward(number));
        // Welcome: choti si profile photo logo ki tarah (.ping style),
        // bari photo NAHI (Boss 2026-12-25)
        let thumb = null, thumbUrl = null;
        if (action === 'add' && pJids.length === 1) {
          try {
            thumbUrl = await sock.profilePictureUrl(pJids[0], 'preview');
            if (thumbUrl) {
              const r = await fetch(thumbUrl);
              if (r.ok) thumb = Buffer.from(await r.arrayBuffer());
            }
          } catch { /* privacy */ }
        }
        const ctxInfo = { ...(fwdCtx || {}), mentionedJid: pJids };
        if (thumb || thumbUrl) {
          ctxInfo.externalAdReply = {
            title: '👋 Khushamdeed!',
            body: botName,
            thumbnailUrl: thumbUrl || undefined,
            ...(thumb ? { jpegThumbnail: thumb } : {}),
            mediaType: 1,
            renderLargerThumbnail: false,
            sourceUrl: 'https://whatsapp.com/channel/0029VbAkDY78fewkogz8ci0Y',
          };
        }
        await sock.sendMessage(id, { text, contextInfo: ctxInfo });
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

// ---------- v4.6.0 watchdog: zombie session ka hal ----------
// Boss report 2026-12-18: bot 2-3 ghante chalta hai, phir "connected"
// dikhta hai (phone par linked, /status open) lekin jawab band —
// connection andar se mar jata hai. Baileys keepalive ping ka jawab
// milta rehta hai is liye dead connection kabhi pakra nahi jata tha.
// Watchdog: session open ho lekin 20 minute se koi activity na ho to
// pehle probe (presence query, 10s timeout) — jawab aaye to session
// zinda hai, sirf khamosh hai, kuch na karein. Jawab na aaye to socket
// restart (wahi creds, dobara pair NAHI) — user ko kuch nahi karna
// padta. Ek session 15 minute me ek se zyada dafa restart nahi hota.
const WATCHDOG_SILENCE_MS = 20 * 60 * 1000;
const WATCHDOG_MIN_RESTART_GAP_MS = 15 * 60 * 1000;
const WATCHDOG_PROBE_TIMEOUT_MS = 10000;
const WATCHDOG_PROBE_EVERY_MS = 10 * 60 * 1000; // v4.7.0: har 10 min probe

async function probeSession(session) {
  const sock = session.sock;
  if (!sock) return false;
  // v4.7.0 mazboot probe: asal IQ ping roundtrip — presence update
  // zombie connection par bhi "ok" ho jata tha. Boss report
  // 2026-12-22: ****01 aadha-ghanta chal kar connected dikhta lekin
  // working band, aur watchdog kabhi fire hi nahi hua (restarts 0)
  // kyunki status/activity se lastActivityAt taaza rehta tha.
  const attempt = async () => {
    if (typeof sock.query === 'function') {
      await sock.query({
        tag: 'iq',
        attrs: { to: 's.whatsapp.net', type: 'get', xmlns: 'w:p' },
        content: [{ tag: 'ping' }],
      });
    } else if (typeof sock.sendPresenceUpdate === 'function') {
      await sock.sendPresenceUpdate('available');
    } else {
      throw new Error('probe ka tareeqa nahi');
    }
  };
  try {
    await Promise.race([
      attempt(),
      new Promise((_, rej) => setTimeout(() => rej(new Error('probe timeout')), WATCHDOG_PROBE_TIMEOUT_MS)),
    ]);
    session.lastProbeAt = new Date().toISOString();
    session.lastProbeOk = true;
    return true;
  } catch {
    session.lastProbeAt = new Date().toISOString();
    session.lastProbeOk = false;
    return false;
  }
}

function refreshSession(number, session, now, wajah) {
  log('watchdog:', wajah, maskNumber(number), '— socket refresh ho raha hai');
  session.watchdogRestarts = (session.watchdogRestarts || 0) + 1;
  session.lastWatchdogRestartAt = now;
  const old = session.sock;
  session.sock = null;
  session.state = 'connecting';
  session.watchdogRestarting = true; // close handler isay logout na samjhe
  try { old.end(); } catch { /* ignore */ }
  setTimeout(() => {
    session.watchdogRestarting = false;
    if (sessions.has(number) && !session.sock) {
      startSocket(number).catch((e) => log('watchdog restart failed:', e.message));
    }
  }, 1000);
}

async function watchdogTick(now = Date.now()) {
  for (const [number, session] of sessions.entries()) {
    if (session.state !== 'open' || !session.sock) continue;
    if (now - (session.lastWatchdogRestartAt || 0) < WATCHDOG_MIN_RESTART_GAP_MS) continue;
    // v4.7.1 Boss report 2026-12-24: ****01 do-teen ghante chal kar
    // khud khatam ho jata hai, halanke probe ok aata hai — matlab
    // line zinda dikhti hai lekin messages aana band ho jate hain.
    // Hal: har ~90 minute me socket khud refresh kar dein (re-pair
    // nahi), marne se pehle hi nayi line jod dein. Har number ka
    // waqt thoda alag taake sab ek saath refresh na hon.
    const refreshAfterMs = (90 + (parseInt(number.slice(-2), 10) % 20)) * 60 * 1000;
    if (now - (session.socketBornAt || now) > refreshAfterMs) {
      refreshSession(number, session, now, 'auto-refresh (90 min)');
      continue;
    }
    // v4.7.0: har 10 minute me HAR open session ka probe — activity ho
    // ya na ho. Sirf khamoshi par probe karne se zombie pakra nahi
    // jata tha (status broadcasts activity taaza rakhte thay).
    const sinceProbe = now - (session.lastProbeCheckAt || 0);
    const silentFor = now - (session.lastActivityAt || 0);
    // v4.7.1 Boss sawal 2026-12-24: agar number dedh ghante se pehle
    // mar jaye to? Jawab: asal number par status/message aate rehte
    // hain; 30 minute tak kuch bhi na aaye to line mari hui samajh
    // kar foran refresh — dedh ghante ka intezaar nahi. Khamosh
    // number par ghalti se refresh ho bhi jaye to nuqsan nahi,
    // chand second me nayi line jud jati hai, re-pair nahi.
    if (silentFor > 30 * 60 * 1000) {
      refreshSession(number, session, now, '30 min khamoshi');
      continue;
    }
    if (sinceProbe < WATCHDOG_PROBE_EVERY_MS && silentFor < WATCHDOG_SILENCE_MS) continue;
    session.lastProbeCheckAt = now;
    const alive = await probeSession(session);
    if (alive) continue;
    // Zombie session — socket refresh karein, re-pair nahi.
    refreshSession(number, session, now, 'zombie session');
  }
}

setInterval(() => {
  watchdogTick().catch((err) => log('watchdog failed:', err.message));
}, 60000);

// Auto-emoji: SIRF dusron ke messages par pool se ek random emoji react.
// - Owner ke apne messages (fromMe) par KABHI react nahi (owner order
//   2026-12-04: sirf jo aadmi bot number par message kare, usi par emoji
//   jaye; owner jab khud kisi ko message kare to us par emoji nahi).
// - Bot ke apne bheje hue messages par KABHI react nahi (botSentIds).
// - Status messages par nahi (wo handleStatus ka kaam hai).
// React ek message nahi hota, is liye loop ka khatra nahi.
async function autoEmojiReact(session, msg) {
  if (!session.settings.autoEmoji) return;
  if (msg.key.fromMe) return; // owner ka apna message — emoji nahi
  if (msg.key.remoteJid === 'status@broadcast') return;
  if (session.botSentIds && session.botSentIds.has(msg.key.id)) return;
  // v4.7.1 anti-ban: 1-4 second random dair, insaani lage.
  await new Promise((r) => setTimeout(r, 1000 + Math.random() * 3000));
  try {
    await session.sock.sendMessage(msg.key.remoteJid, { react: { text: pickRandomEmoji(), key: msg.key } });
  } catch (err) {
    log('auto-emoji failed:', err.message);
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
  // Owner ke apne messages me sender = paired number khud (1:1 chats me
  // participant nahi hota, remoteJid dusre bande ka hota hai).
  const senderJid = msg.key.fromMe ? number + '@s.whatsapp.net' : (msg.key.participant || jid);
  const ownerCtx = { sender: senderJid, sessionNumber: number, env, settings };

  // --- Auto-read: incoming message ko read mark karein.
  if (settings.autoRead) {
    try { await sock.readMessages([msg.key]); } catch { /* ignore */ }
  }

  // v4.7.0: view-once asal message cache karein (.vv isi se kholega).
  cacheViewOnce(session, msg);

  // --- Anti-viewonce: view-once media ko dobara bhej dein.
  // v4.6.0: shared unwrapViewOnce helper (.vv bhi yahi use karta hai)
  // — direct viewOnce flag aur bare media case bhi pakarta hai.
  const voUnwrap = unwrapViewOnce(msg.message);
  if (voUnwrap.sawViewOnce && voUnwrap.type && settings.antiViewOnce) {
    const inner = voUnwrap.inner;
    const voType = voUnwrap.type;
    try {
      const buf = await downloadMediaMessage(
        { key: msg.key, message: inner },
        'buffer',
        {},
        { logger, reuploadRequest: sock.updateMediaMessage }
      );
      if (buf) {
        const payload = voType === 'audio'
          ? { audio: buf, mimetype: 'audio/ogg; codecs=opus' }
          : { [voType]: buf, caption: '👁️ View-once media — anti-viewonce' };
        await sock.sendMessage(jid, payload);
      }
    } catch (err) {
      log('anti-viewonce failed:', err.message);
    }
    return;
  }

  // --- Banned users: bot un ko kuch jawab nahi deta (owner/sudo nahi).
  if (isBanned(ownerCtx) && !isOwner(ownerCtx)) return;

  // --- Auto-status: view + react + optional reply (per-user settings).
  if (await handleStatus(session, msg)) return;

  // Anti-delete: a deleted message arrives as a REVOKE protocol message.
  const proto = msg.message.protocolMessage;
  if (proto && proto.type === 0 && proto.key) {
    if (!settings.antiDelete) return;
    const list = session.recentTexts.get(jid) || [];
    const orig = list.find((x) => x.key?.id === proto.key.id);
    const fwdCtx = forwardContextInfo(await getChannelForward(number));
    const sendDel = (text) => {
      const payload = { text };
      if (fwdCtx) payload.contextInfo = fwdCtx;
      return sock.sendMessage(jid, payload);
    };
    if (orig) {
      await sendDel(`╭━━━〔 🗑️ *ANTI-DELETE* 〕━━━╮\n@${orig.sender.split('@')[0]} ne message delete kiya tha:\n\n"${orig.text}"\n🤖 *NAWAB ZADA MD* ne pakar liya!\n╰━━━━━━━━━━━━━━━━━━━━━━╯`);
    } else {
      await sendDel('╭━━━〔 🗑️ *ANTI-DELETE* 〕━━━╮\nEk message delete hua tha (text save nahi tha).\n🤖 *NAWAB ZADA MD*\n╰━━━━━━━━━━━━━━━━━━━━━━╯');
    }
    return;
  }

  // --- Auto-emoji: SIRF dusron ke messages par random emoji react
  // (owner ke apne messages par nahi — autoEmojiReact me fromMe guard).
  // v4.5.0 fix (Boss 2026-12-09): text gate se PEHLE — voice note, photo,
  // video, sticker par bhi emoji aaye. Pehle `if (!text) return` ki wajah
  // se voice notes par kabhi emoji nahi lagta tha.
  await autoEmojiReact(session, msg);

  // Voice reply: inbox voice note (bina text) ya group me voice ko
  // reply karke .ai — dono yahan, command se pehle.
  if (/^\.ai\b/i.test((text || '').trim())) {
    const voiced = await handleVoiceReply(session, msg, number, text).catch((e) => { log('voice reply failed:', e.message); return false; });
    if (voiced) return;
  }
  if (!text) return;
  const parsed = parseCommand(text, settings.prefix || '.');
  // Apne number se bheja gaya command (.menu, .ping...) CHALNA chahiye.
  // Non-command apne messages par kuch nahi — na jawab, na emoji, na
  // command, na group safety (no self-reply loops; owner order 2026-12-04).
  if (msg.key.fromMe && !parsed) {
    return;
  }
  rememberText(session, jid, msg.key, text, msg.key.participant || msg.key.remoteJid);

  // --- Self mode: sirf owner/sudo ke commands chalte hain.
  if (settings.mode === 'self' && parsed && !isOwner(ownerCtx)) {
    await sock.sendMessage(jid, { text: 'Bot self mode me hai — sirf owner use kar sakta hai.' }, { quoted: msg });
    return;
  }

  // (Auto-emoji upar ho chuka hai — text gate se pehle, taake voice
  // notes / photos / videos par bhi emoji lage.)
  const isGroup = jid.endsWith('@g.us');

  // --- Group safety: anti-link / anti-badword (plain messages only,
  // sirf groups me, sirf dusron ke messages — commands kabhi delete nahi).
  if (isGroup && !parsed && !msg.key.fromMe) {
    const reason = shouldDeleteMessage(settings, isGroup, text);
    if (reason) {
      const deleteMsg = async () => {
        try {
          await sock.sendMessage(jid, {
            delete: { remoteJid: jid, fromMe: false, id: msg.key.id, participant: msg.key.participant },
          });
        } catch (err) {
          log('safety delete failed:', err.message);
        }
      };
      if (reason === 'link') {
        // Anti-link warn-then-kick (owner order 2026-12-04):
        // - Sirf member par lagoo — admin ya owner ke links par kuch nahi.
        // - Pehli ghalti: message delete + warning (dobara bheja to remove).
        // - Dusri ghalti: group se remove — SIRF tab jab bot khud group
        //   admin ho; bot admin na ho to sirf warning, kabhi remove ki
        //   koshish nahi. Offenses per-group per-user, in-memory map.
        let senderAdmin = false;
        let botAdmin = false;
        try {
          const meta = await sock.groupMetadata(jid);
          senderAdmin = partIsAdmin(meta, senderJid);
          botAdmin = botIsAdmin(meta, number);
        } catch { /* metadata na mile to warn-only, kabhi remove nahi */ }
        if (senderAdmin || isOwner(ownerCtx)) return;
        await deleteMsg();
        const offenses = session.linkOffenses || (session.linkOffenses = new Map());
        const key = `${jid}:${senderJid}`;
        const n = (offenses.get(key) || 0) + 1;
        offenses.set(key, n);
        // v4.7.0 Boss order: stylish warning, channel se forwarded —
        // "mere number par auto bot laga hai, link allow nahi, admin
        // hota to remove kar deta" wali baat saaf likhi ho.
        const fwdCtx = forwardContextInfo(await getChannelForward(number));
        const warnSend = (text) => {
          const payload = { text, mentions: [senderJid] };
          if (fwdCtx) payload.contextInfo = fwdCtx;
          return sock.sendMessage(jid, payload);
        };
        const botLine = `🤖 Mere number par *NAWAB ZADA MD* auto WhatsApp bot laga hua hai.`;
        try {
          if (n >= 2) {
            if (botAdmin) {
              try {
                await sock.groupParticipantsUpdate(jid, [senderJid], 'remove');
                await warnSend(`╭━━━〔 🚫 *LINK ALERT* 〕━━━╮\n${botLine}\n@${jidDigits(senderJid)} aap ne dobara link share ki hai — is group me link allow nahi hai, is liye aap ko group se nikaal diya gaya hai.\n╰━━━━━━━━━━━━━━━━━━━━━━╯`);
              } catch (err) {
                log('antilink kick failed:', err.message);
                await warnSend(`╭━━━〔 ⚠️ *LINK ALERT* 〕━━━╮\n${botLine}\n@${jidDigits(senderJid)} aap ne dobara link share ki hai — is group me link allow nahi hai. Agar main group admin hota to aap ko remove kar deta.\n╰━━━━━━━━━━━━━━━━━━━━━━╯`);
              }
            } else {
              await warnSend(`╭━━━〔 ⚠️ *LINK ALERT* 〕━━━╮\n${botLine}\n@${jidDigits(senderJid)} aap ne dobara link share ki hai — is group me link allow nahi hai. Agar main group admin hota to aap ko remove kar deta.\n╰━━━━━━━━━━━━━━━━━━━━━━╯`);
            }
          } else {
            await warnSend(`╭━━━〔 ⚠️ *LINK ALERT* 〕━━━╮\n${botLine}\n@${jidDigits(senderJid)} aap ne group me link share ki hai — is group me link allow nahi hai. Dobara link bheja to remove kar diya jayega.\n╰━━━━━━━━━━━━━━━━━━━━━━╯`);
          }
        } catch { /* warning bhi na ja sake to bhi delete ho chuka */ }
        return;
      }
      // Badword: pehle jaisa — delete + 24h me ek warning.
      await deleteMsg();
      if (warnOnce(session, `${jid}:${senderJid}:${reason}`)) {
        try {
          const fwdB = forwardContextInfo(await getChannelForward(number));
          const payloadB = { text: `╭━━━〔 ⚠️ *WARNING* 〕━━━╮\n@${jidDigits(senderJid)} — ghalat zubaan use na karein.\n🤖 *NAWAB ZADA MD*\n╰━━━━━━━━━━━━━━━━━━━━━━╯`, mentions: [senderJid] };
          if (fwdB) payloadB.contextInfo = fwdB;
          await sock.sendMessage(jid, payloadB);
        } catch { /* ignore */ }
      }
      return;
    }
  }

  if (parsed) {
    // Safety net (owner order 2026-12-04): command handler ka technical
    // error user ko kabhi raw text me nahi jata — sirf chhota saaf message.
    let reply = null;
    try {
      reply = await handleCommand({
      sock,
      msg,
      command: parsed.command,
      args: parsed.args,
      rawArgs: parsed.rawArgs,
      sender: senderJid,
      senderName: (msg.pushName || '').replace(/[\r\n]/g, ' ').trim().slice(0, 40),
      isGroup,
      env,
      settings,
      sessionNumber: number,
      startedAt: serverStartedAt,
      // Channel-forward (task 3): commands.js is se runtime-resolved
      // newsletter JID leta hai — kabhi hardcoded/guessed JID nahi.
      getChannelForward: () => getChannelForward(number),
      // Settings commands (.welcome/.ban/...) isi se save karte hain —
      // settings page wali API bhi wahi applySettingsPatch use karti hai.
      updateSettings: (patch) => {
        const s = sessions.get(number);
        if (!s) return null;
        const next = applySettingsPatch(s.settings, patch);
        try { saveSettings(number, next); } catch (err) { log('settings save failed:', err.message); return null; }
        s.settings = next;
        return next;
      },
      downloadMedia: async (m) => {
        const buf = await downloadMediaMessage(m, 'buffer', {}, {
          logger,
          reuploadRequest: sock.updateMediaMessage,
        });
        return buf;
      },
      // v4.7.0 .vv fix: asal view-once message cache se milega
      // (quoted copy me download wala hissa hota hi nahi).
      getCachedViewOnce: (id) => {
        const hit = session.viewOnceCache?.get(id);
        return hit && Date.now() - hit.at < 24 * 60 * 60 * 1000 ? hit : null;
      },
      });
    } catch (err) {
      log('command failed:', parsed.command, err.message);
      try {
        await sock.sendMessage(jid, { text: 'Kuch ghalat ho gaya — dobara try karein.' }, { quoted: msg });
      } catch { /* ignore */ }
      return;
    }
    if (reply) {
      // v4.7.0 Boss order: HAR command ka jawab channel se forwarded
      // dikhe (gaana, AI, group tools — sab stylish channel style me).
      const fwdCtx = forwardContextInfo(await getChannelForward(number));
      // v4.7.1 Boss order 2026-12-25: har jawab ke neeche link
      // NAHI lagana — baar baar link se log pareshan honge.
      let replyText = reply;
      // .ping: speed wala message channel se forwarded aaye aur
      // saath command likhne wale (ya group) ki chhoti profile
      // photo logo ki tarah lage — dusre bots wala style.
      if (parsed.command === 'ping') {
        let dpUrl = null;
        try { dpUrl = await sock.profilePictureUrl(isGroup ? jid : senderJid, 'image'); } catch { /* privacy */ }
        const payload = { text: replyText };
        const ctx = { ...(fwdCtx || {}) };
        if (dpUrl) {
          ctx.externalAdReply = {
            title: BOT_NAME,
            body: 'Speed test',
            thumbnailUrl: dpUrl,
            mediaType: 1,
            renderLargerThumbnail: false,
          };
        }
        if (Object.keys(ctx).length) payload.contextInfo = ctx;
        await sock.sendMessage(jid, payload, { quoted: msg });
        armScheduled(number);
        return;
      }
      // v4.7.1 Boss order: .menu/.list par command likhne wale ki
      // profile photo (logo) menu ke saath aaye. Photo na mile
      // (privacy) to bot ka poster lag jaye.
      if (parsed.command === 'menu' || parsed.command === 'list') {
        let img = null;
        try {
          const dpUrl = await sock.profilePictureUrl(senderJid, 'image');
          if (dpUrl) img = { url: dpUrl };
        } catch { /* privacy — poster fallback */ }
        if (!img) {
          const posterPath = path.join(__dirname, 'channel-poster.webp');
          if (fs.existsSync(posterPath)) img = fs.readFileSync(posterPath);
        }
        if (img) {
          const payload = { image: img, caption: replyText };
          if (fwdCtx) payload.contextInfo = fwdCtx;
          await sock.sendMessage(jid, payload, { quoted: msg });
          if (parsed.command === 'list') await sendVoiceNote(sock, jid, fwdCtx);
          armScheduled(number);
          return;
        }
      }
      const payload = { text: replyText };
      if (fwdCtx) payload.contextInfo = fwdCtx;
      await sock.sendMessage(jid, payload, { quoted: msg });
      // v4.7.0: SIRF ek voice — .list par (Boss order). Voice batati
      // hai ke bot is number par laga hai, .bot likho to link milegi.
      if (parsed.command === 'list') {
        await sendVoiceNote(sock, jid, fwdCtx);
      }
    }
    // .schedule ne koi naya job save kiya ho to use abhi arm karein.
    armScheduled(number);
    return;
  }

  // --- Plain messages: AI auto-reply / greeting fallback / khamoshi.
  // (Auto-emoji par koi limit nahi — wo har message par lagta hai.)
  if (!msg.key.fromMe) {
    try {
      const voiced = await handleVoiceReply(session, msg, number, text).catch((e) => { log('voice reply failed:', e.message); return false; });
      if (!voiced) await handlePlainMessage(session, msg, text, number);
    } catch (err) {
      log('auto-reply failed:', err.message);
    }
  }
}

// ---------- HTTP API ----------

app.get('/health', (req, res) => {
  const anyOpen = [...sessions.values()].some((s) => s.state === 'open');
  res.json({ bot: BOT_NAME, version: VERSION, status: 'ok', state: anyOpen ? 'open' : 'stopped', maxSessions: MAX_SESSIONS, sessions: sessions.size });
});

// GET /config — AI Connect fields ke liye server env defaults (key KABHI
// nahi bhejte — sirf URL aur model, taake page unhe prefill kar sake).
app.get('/config', (req, res) => {
  res.json({
    aiApiUrl: env.AI_API_URL || '',
    aiModel: env.AI_MODEL || '',
  });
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
// Web-guide voice (pairing guide) — web page par audio player is se chalta hai.
app.get('/web-guide.ogg', (req, res) => {
  res.sendFile(path.join(__dirname, 'web-guide.ogg'));
});
// Bot logo — web page ke hero me dikhta hai.
app.get('/channel-poster.webp', (req, res) => {
  res.sendFile(path.join(__dirname, 'channel-poster.webp'));
});

app.get('/status', async (req, res) => {
  const list = [...sessions.entries()].map(([number, s]) => ({
    number: maskNumber(number), // masked: only last 2 digits
    state: s.state,
    paired: isPaired(number),
    // v4.6.0 diagnostics: zombie/status masla server se dikhe.
    lastActivityAt: s.lastActivityAt ? new Date(s.lastActivityAt).toISOString() : null,
    watchdogRestarts: s.watchdogRestarts || 0,
    statusesSeen: s.statusesSeen || 0,
    statusReceived: s.statusReceived || 0,
    upsertTypes: s.upsertTypes || {},
    lastUpsertJids: s.lastUpsertJids || [],
    lastStatusAt: s.lastStatusAt || null,
    lastStatusError: s.lastStatusError || null,
    lastProbeAt: s.lastProbeAt || null,
    lastProbeOk: s.lastProbeOk ?? null,
  }));
  const pairedCount = list.filter((s) => s.paired).length;
  const anyOpen = list.some((s) => s.state === 'open');
  const anyConnecting = list.some((s) => s.state === 'connecting');
  // yt-dlp diagnostic (v4.3.3) — binary mili? chalti hai? version? aakhri
  // download kahan fail hua? Fail ho to /status phir bhi 200 deta hai.
  let ytdlp = { present: false, executable: false, version: null, error: 'diagnostic nahi chala' };
  try { ytdlp = await getYtDlpStatus(); } catch { /* ignore */ }
  res.json({
    bot: BOT_NAME,
    version: VERSION,
    state: anyOpen ? 'open' : anyConnecting ? 'connecting' : 'stopped',
    paired: pairedCount > 0,
    sessions: list,
    totalSessions: sessions.size,
    pairedCount,
    uptimeSec: Math.floor((Date.now() - serverStartedAt) / 1000),
    maxSessions: MAX_SESSIONS,
    ytdlp,
    // v4.6.0: aakhri .vv / .play koshish ka nateeja.
    diag: getDiag(),
    // v4.3.4: aakhri disconnects (nayi se purani, max 5) — session delete
    // hone par bhi rehte hain, taake pata chale WhatsApp ne kyun nikala.
    lastDisconnects,
  });
});

// ---------- settings (per user, saved in settings/<number>.json, v4.3.4) ----------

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
  const next = applySettingsPatch(current, incoming);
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

// ---------- session backup ----------

// GET /backup?number=... — is number ki session files ka JSON download.
// Trust model /settings jaisa hai (koi password nahi — jo backend URL
// janta hai wo backup le sakta hai). Backup me creds.json + settings.json
// hoti hain. RESTORE: backup JSON se files nikaal kar wapas
// session/<number>/ me rakh dein, server restart karein — session
// reconnect ho jayegi. Asal fix Railway Volume hai (UPLOAD.md dekhein);
// backup sirf safety net hai, redeploy se pehle le lena behtar hai.
app.get('/backup', (req, res) => {
  const number = cleanNumber(req.query.number);
  if (!number || number.length < 7 || number.length > 15) {
    return res.status(400).json({ error: 'Sahi WhatsApp number dein (country code ke saath, sirf digits).' });
  }
  if (!isPaired(number)) {
    return res.status(404).json({ error: 'Is number ki session nahi mili — pehle pair karein.' });
  }
  const dir = sessionDir(number);
  const files = {};
  let found = 0;
  try {
    for (const f of fs.readdirSync(dir)) {
      if (!f.endsWith('.json')) continue;
      try {
        files[f] = JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8'));
        found++;
      } catch { /* corrupt file skip karein */ }
    }
  } catch (err) {
    return res.status(500).json({ error: 'Backup parhte waqt error: ' + err.message });
  }
  // v4.3.4: settings ab session/ me nahi, settings/<number>.json me hain —
  // backup me wo bhi shamil karein taake restore par settings wapas milen.
  try {
    files['settings.json'] = JSON.parse(fs.readFileSync(settingsPath(number), 'utf8'));
    found++;
  } catch { /* settings file na ho to skip */ }
  if (!found) {
    return res.status(404).json({ error: 'Session files nahi milin — dobara pair karein.' });
  }
  res.setHeader('Content-Disposition', `attachment; filename="nawab-zada-md-backup-${number}.json"`);
  return res.json({
    bot: BOT_NAME,
    version: VERSION,
    number,
    backedUpAt: new Date().toISOString(),
    restoreNote: 'Is JSON se har file ko wapas session/<number>/ me same naam se rakh dein (settings.json ko settings/<number>.json me rakhein), phir server restart karein.',
    files,
  });
});

app.post('/pair', async (req, res) => {
  const number = cleanNumber(req.body && req.body.number);
  if (!number || number.length < 7 || number.length > 15) {
    return res.status(400).json({ error: 'Sahi WhatsApp number dein (country code ke saath, sirf digits).' });
  }
  if (!sessions.has(number) && sessions.size >= MAX_SESSIONS) {
    return res.status(403).json({ error: `Session limit full hai (${MAX_SESSIONS} users). Pehle kisi session ko /logout karein.` });
  }
  // v4.5.0: cooldown sirf spam rokne ke liye hai (~5s floor). Purana code
  // expire ho ya pichli koshish fail hui ho to foran dobara code milta hai —
  // 30s ka block ab expired-code retry ko nahi rokta.
  const now = Date.now();
  const track = pairTrackByNumber.get(number) || {};
  const prevExpired = track.lastCodeExpiresAt && now > track.lastCodeExpiresAt;
  const prevFailed = !!track.lastError;
  if (!prevExpired && !prevFailed && track.lastIssueAt && now - track.lastIssueAt < PAIR_ANTISPAM_MS) {
    return res.status(429).json({ error: '5 second wait karein, phir dobara try karein.' });
  }

  try {
    // v4.5.0: "pehle se paired" ka jhoota jawab khatam. Number waqai live
    // connected hai to wahi batayein (error nahi, friendly jawab); stale
    // creds hon to session mita kar naya code dein — dobara try hamesha
    // kaam kare (Boss ka acceptance test: re-pair must work).
    const live = sessions.get(number);
    if (live && live.state === 'open') {
      return res.json({ alreadyPaired: true, message: 'Ye number pehle se connected hai — bot chal raha hai. Dobara pair karne ke liye pehle logout karein.' });
    }
    if (isStaleRegistered(number)) {
      log('stale creds, clearing session for re-pair:', maskNumber(number));
      sessions.delete(number);
      try { fs.rmSync(sessionDir(number), { recursive: true, force: true }); } catch { /* ignore */ }
    }
    const s = await startSocket(number);
    const session = sessions.get(number);
    // Socket ready ka wait — v4.5.0: 10s se 5s (WS connect aam tor par
    // 1-2s me ho jata hai; version fetch par bhi 2s timeout lag gaya hai).
    for (let i = 0; i < 25 && session.state === 'connecting'; i++) {
      await new Promise((r) => setTimeout(r, 200));
    }
    const code = await s.requestPairingCode(number);
    pairTrackByNumber.set(number, { lastIssueAt: Date.now(), lastCodeExpiresAt: Date.now() + 30_000, lastError: null });
    log('pair code issued for', maskNumber(number));
    return res.json({ code, expiresInSec: 30, issuedAt: new Date().toISOString(), note: 'WhatsApp > Linked Devices > Link with phone number instead me ye code daalein.' });
  } catch (err) {
    pairTrackByNumber.set(number, { lastIssueAt: Date.now(), lastCodeExpiresAt: 0, lastError: err.message });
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
  log(`${BOT_NAME} backend listening on port ${PORT} (Phase 4, max ${MAX_SESSIONS} sessions)`);
  log('WARNING: unofficial Baileys bot — test number only, ban risk hai.');
  // Reconnect previously paired sessions so a redeploy keeps users online.
  restoreSessions().catch((e) => log('restoreSessions failed:', e.message));
  // v4.7.1 Boss approved: roz subah 8 baje PKT poster (sirf dailyPoster
  // ON walon ko, unke apne inbox me) + namaz reminder (namazReminder ON).
  // Har minute check, ek din me ek dafa — spam bilkul nahi.
  let lastPosterDay = '';
  const namazSent = new Set();
  setInterval(async () => {
    try {
      const pkt = new Date(Date.now() + 5 * 3600e3);
      const day = pkt.toISOString().slice(0, 10);
      const hhmm = pkt.toISOString().slice(11, 16);
      if (hhmm === '08:00' && lastPosterDay !== day) {
        lastPosterDay = day;
        for (const [number, s] of sessions) {
          if (!s.settings?.dailyPoster || s.state !== 'open') continue;
          try {
            const posterPath = path.join(__dirname, 'channel-poster.webp');
            const fwdCtx = forwardContextInfo(await getChannelForward(number));
            const payload = fs.existsSync(posterPath)
              ? { image: fs.readFileSync(posterPath), caption: '🌅 *Subah ka salaam! Aaj ka poster*\nStatus par lagayein aur din shuru karein. 😊\n— 🤖 *NAWAB ZADA MD*' }
              : { text: '🌅 *Subah ka salaam!*\n— 🤖 *NAWAB ZADA MD*' };
            if (fwdCtx) payload.contextInfo = fwdCtx;
            await s.sock.sendMessage(number + '@s.whatsapp.net', payload);
          } catch { /* ignore */ }
        }
      }
      // Namaz reminder: Karachi auqaat, waqt par ek khamosh message.
      const needNamaz = [...sessions.values()].some((s) => s.settings?.namazReminder && s.state === 'open');
      if (needNamaz) {
        const r = await fetch('https://api.aladhan.com/v1/timingsByCity?city=Karachi&country=Pakistan&method=1').then((x) => x.json()).catch(() => null);
        const t = r?.data?.timings;
        if (t) {
          for (const [name, time] of Object.entries({ Fajr: t.Fajr, Dhuhr: t.Dhuhr, Asr: t.Asr, Maghrib: t.Maghrib, Isha: t.Isha })) {
            const key = day + name;
            if (time === hhmm && !namazSent.has(key)) {
              namazSent.add(key);
              for (const [number, s] of sessions) {
                if (!s.settings?.namazReminder || s.state !== 'open') continue;
                try {
                  const fwdCtx = forwardContextInfo(await getChannelForward(number));
                  const payload = { text: `🕌 *${name} ka waqt ho gaya hai* (${time})\nAllah aap ki namaz qubool farmaye. 🤲\n— 🤖 *NAWAB ZADA MD*` };
                  if (fwdCtx) payload.contextInfo = fwdCtx;
                  await s.sock.sendMessage(number + '@s.whatsapp.net', payload);
                } catch { /* ignore */ }
              }
            }
          }
        }
      }
    } catch { /* scheduler kabhi server na giraye */ }
  }, 60e3);
  // v4.5.0: yt-dlp binary ka boot-time self-check — postinstall (build
  // time) par download fail ho to bhi server start par asli binary aa
  // jaye. Child process me chalta hai, server ko kabhi nahi rokta.
  try {
    const { spawn } = require('child_process');
    const installer = spawn(process.execPath, [path.join(__dirname, 'scripts', 'install-ytdlp.js')], { cwd: __dirname, stdio: 'ignore', detached: true });
    installer.unref();
    installer.on('error', () => {});
  } catch { /* ignore — fallback chain se .play chalta rahega */ }
});

// Tests ke liye export (server phir bhi chalu hota hai — test process
// end par process.exit karta hai).
module.exports = { shouldGreet, warnOnce, handleCall, handleStatus, handlePlainMessage, localGreetingReply, sendPairWelcome, onMessage, applySettingsPatch, DEFAULT_SETTINGS, getChannelForward, forwardContextInfo, armScheduled, watchdogTick, cacheViewOnce, _sessions: sessions };
