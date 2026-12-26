/**
 * NAWAB ZADA MD — command handlers (Phase 4).
 *
 * Prefix: "."
 * Version: 4.0.0 — Phase 3 + games (.tictactoe/.quiz, in-memory state),
 * group safety (.antilink/.antibadword/.anticall), .pair, daily
 * commands (.quran/.hadith/.translate/.news — all free, no key).
 * Menu style + commands modelled on the ADEEL-MD menu the owner sent
 * (238 commands), built as an HONEST subset: every command that needs
 * a key/API says so plainly when unset. Nothing here ever fakes a
 * result, a download link, or a media file.
 *
 * Every media message the bot sends carries the WhatsApp channel link
 * in its caption (the "shared via the channel" model). Stickers cannot
 * carry a caption on WhatsApp, so the channel link travels as the
 * immediate follow-up text after a sticker.
 */

'use strict';

const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');

const PREFIX = '.';
const BOT_NAME = 'NAWAB ZADA MD';
const VERSION = '4.7.1';

// WhatsApp channel — har bot reply ke neeche ye link lagti hai (index.js
// har reply ke saath CHANNEL_FOOTER jodta hai; channel link LOCKED hai —
// hamesha ON, koi setting use band nahi kar sakti). Media messages ki
// caption me bhi yehi link hoti hai.
const CHANNEL_LINK = 'https://whatsapp.com/channel/0029VbAkDY78fewkogz8ci0Y';
const CHANNEL_FOOTER = `\n\n📢 Hamara WhatsApp channel follow karein:\n${CHANNEL_LINK}`;

// Pairing site — .list poster ki caption me ye link hoti hai.
const PAIRING_URL =
  (process.env.PUBLIC_URL || 'https://nawab-zada-md-production.up.railway.app/').replace(/\/$/, '') + '/';

// Poster image jo .list par bhejti hai (channel post wali tasveer).
const POSTER_FILE = path.join(__dirname, 'channel-poster.webp');

// ---------- command registry (menu + real command count) ----------

const COMMANDS = [
  // AI — sab ek hi backend par chalte hain (aliases, fake names nahi).
  // Free no-key backend default hai; owner ki key/endpoint ho to wo override.
  { cmd: 'ai', cat: 'AI', desc: 'AI se sawal (free, asal jawab)' },
  { cmd: 'gpt', cat: 'AI', desc: 'AI (same backend)' },
  { cmd: 'gemini', cat: 'AI', desc: 'AI (same backend)' },
  { cmd: 'chatgpt', cat: 'AI', desc: 'AI (same backend)' },
  { cmd: 'deepseek', cat: 'AI', desc: 'AI (same backend)' },
  { cmd: 'study', cat: 'AI', desc: 'study sawal — step by step (free)' },
  { cmd: 'imagine', cat: 'AI', desc: '<prompt> — AI tasveer banayein (free)' },
  { cmd: 'flux', cat: 'AI', desc: '<prompt> — AI tasveer banayein (free)' },
  // DOWNLOAD
  { cmd: 'play', cat: 'DOWNLOAD', desc: '<naam> — gaana/audio' },
  { cmd: 'gdrive', cat: 'DOWNLOAD', desc: '<drive link> — Drive video full HD download' },
  { cmd: 'playv', cat: 'DOWNLOAD', desc: '<naam> — video' },
  { cmd: 'video', cat: 'DOWNLOAD', desc: '<naam> — video' },
  { cmd: 'song', cat: 'DOWNLOAD', desc: '<naam> — gaana/audio' },
  { cmd: 'tiktok', cat: 'DOWNLOAD', desc: '<link> — TikTok video' },
  { cmd: 'fb', cat: 'DOWNLOAD', desc: '<link> — Facebook video' },
  { cmd: 'igdl', cat: 'DOWNLOAD', desc: '<link> — Instagram media' },
  { cmd: 'spotify', cat: 'DOWNLOAD', desc: '<link> — Spotify audio' },
  { cmd: 'apk', cat: 'DOWNLOAD', desc: '<naam> — APK download' },
  { cmd: 'movie', cat: 'DOWNLOAD', desc: '<naam> — movie search + link' },
  { cmd: 'download', cat: 'DOWNLOAD', desc: '<link> — video download' },
  // AUDIO
  { cmd: 'bass', cat: 'AUDIO', desc: 'replied audio — bass boost' },
  { cmd: 'slow', cat: 'AUDIO', desc: 'replied audio — slow' },
  { cmd: 'fast', cat: 'AUDIO', desc: 'replied audio — fast' },
  { cmd: 'nightcore', cat: 'AUDIO', desc: 'replied audio — nightcore' },
  { cmd: 'robot', cat: 'AUDIO', desc: 'replied audio — robot voice' },
  { cmd: 'chipmunk', cat: 'AUDIO', desc: 'replied audio — chipmunk' },
  { cmd: 'reverse', cat: 'AUDIO', desc: 'replied audio — reverse' },
  { cmd: 'deep', cat: 'AUDIO', desc: 'replied audio — deep voice' },
  { cmd: 'smooth', cat: 'AUDIO', desc: 'replied audio — smooth' },
  { cmd: 'toptt', cat: 'AUDIO', desc: 'audio → voice note' },
  { cmd: 'tomp3', cat: 'AUDIO', desc: 'voice note → mp3' },
  // GAME — state sirf memory me hoti hai (ek game per chat), restart par khatam.
  { cmd: 'tictactoe', cat: 'GAME', desc: 'bot ke saath tic-tac-toe (1-9)' },
  { cmd: 'quiz', cat: 'GAME', desc: '5 sawal — general knowledge quiz' },
  { cmd: '8ball', cat: 'GAME', desc: '<sawal> — magic 8-ball jawab' },
  { cmd: 'coinflip', cat: 'GAME', desc: 'sikka — heads ya tails' },
  { cmd: 'dice', cat: 'GAME', desc: 'pansa phenkein (1-6)' },
  { cmd: 'slots', cat: 'GAME', desc: 'slot machine — 3 ek jaise = jeet' },
  { cmd: 'joke', cat: 'GAME', desc: 'random joke (free)' },
  { cmd: 'trivia', cat: 'GAME', desc: 'ek sawal — trivia (A/B/C/D)' },
  { cmd: 'rps', cat: 'GAME', desc: '<rock/paper/scissors> — bot ke saath khelein' },
  { cmd: 'guess', cat: 'GAME', desc: '1-100 number guess karein' },
  { cmd: 'hangman', cat: 'GAME', desc: 'lafz guess karein (6 galtiyan)' },
  { cmd: 'math', cat: 'GAME', desc: '5 sawal — hisaab quiz' },
  { cmd: 'truth', cat: 'GAME', desc: 'truth sawal — group game' },
  { cmd: 'dare', cat: 'GAME', desc: 'dare challenge — group game' },
  // GROUP
  { cmd: 'kick', cat: 'GROUP', desc: 'member nikaalein (admin)' },
  { cmd: 'promote', cat: 'GROUP', desc: 'admin banayein (admin)' },
  { cmd: 'demote', cat: 'GROUP', desc: 'admin hatayein (admin)' },
  { cmd: 'add', cat: 'GROUP', desc: '<number> — member add (admin)' },
  { cmd: 'invite', cat: 'GROUP', desc: 'group invite link (admin)' },
  { cmd: 'close', cat: 'GROUP', desc: 'group band (admin)' },
  { cmd: 'open', cat: 'GROUP', desc: 'group kholein (admin)' },
  { cmd: 'hidetag', cat: 'GROUP', desc: '<text> — sab ko tag, bina dikhaye (admin)' },
  { cmd: 'tagadmins', cat: 'GROUP', desc: 'admins ko tag karein' },
  { cmd: 'tagall', cat: 'GROUP', desc: 'sab ko tag karein (admin)' },
  { cmd: 'members', cat: 'GROUP', desc: 'group members ki list' },
  { cmd: 'groupinfo', cat: 'GROUP', desc: 'group ki poori info' },
  { cmd: 'poll', cat: 'GROUP', desc: '<sawal> | <opt1> | <opt2> — group poll' },
  { cmd: 'admins', cat: 'GROUP', desc: 'group admins ki list' },
  { cmd: 'warn', cat: 'GROUP', desc: '<user> — warning dein (admin, 3 = kick)' },
  { cmd: 'unwarn', cat: 'GROUP', desc: '<user> — warning hatayein (admin)' },
  { cmd: 'warnlist', cat: 'GROUP', desc: 'warnings ki list (admin)' },
  { cmd: 'leave', cat: 'GROUP', desc: 'bot group chhor de' },
  { cmd: 'out', cat: 'GROUP', desc: 'bot group chhor de' },
  // UTILITY
  { cmd: 'sticker', cat: 'UTILITY', desc: 'photo/video se sticker' },
  { cmd: 'tourl', cat: 'UTILITY', desc: 'replied media ka link' },
  { cmd: 'weather', cat: 'UTILITY', desc: '<city> — mausam' },
  { cmd: 'uptime', cat: 'UTILITY', desc: 'bot kitni der se online hai' },
  { cmd: 'time', cat: 'UTILITY', desc: 'aaj ki tareekh + time (PKT)' },
  { cmd: 'ping2', cat: 'UTILITY', desc: 'speed check (2)' },
  { cmd: 'id', cat: 'UTILITY', desc: 'chat / user ID' },
  { cmd: 'rmbg', cat: 'UTILITY', desc: 'background remove (key chahiye)' },
  { cmd: 'vv', cat: 'UTILITY', desc: 'view-once media kholein (reply)' },
  { cmd: 'toimg', cat: 'UTILITY', desc: 'sticker → photo' },
  { cmd: 'blur', cat: 'UTILITY', desc: 'replied photo blur karein' },
  { cmd: 'flip', cat: 'UTILITY', desc: 'replied photo ulta karein' },
  { cmd: 'gray', cat: 'UTILITY', desc: 'replied photo black & white karein' },
  { cmd: 'wiki', cat: 'UTILITY', desc: '<topic> — Wikipedia se maloomat' },
  { cmd: 'currency', cat: 'UTILITY', desc: '<amount> <from> <to> — currency convert' },
  { cmd: 'lyrics', cat: 'UTILITY', desc: '<artist> - <title> — gaane ke bol' },
  { cmd: 'iplookup', cat: 'UTILITY', desc: '<IP> — IP ki location + ISP' },
  { cmd: 'ipinfo', cat: 'UTILITY', desc: '<IP> — IP ki maloomat' },
  { cmd: 'tts', cat: 'UTILITY', desc: '<text> — text ko voice note banayein' },
  { cmd: 'qr', cat: 'UTILITY', desc: '<text/link> — QR code banayein' },
  { cmd: 'chreact', cat: 'UTILITY', desc: '<channel post link> <emoji> — post par react' },
  // DAILY — free, koi key nahi chahiye.
  { cmd: 'quran', cat: 'DAILY', desc: '<surah no. ya random> — Quran ayah + tarjuma' },
  { cmd: 'hadith', cat: 'DAILY', desc: 'random sahih hadith (source ke saath)' },
  { cmd: 'translate', cat: 'DAILY', desc: '<lang> <text> — tarjuma (ur/en/ar/hi)' },
  { cmd: 'news', cat: 'DAILY', desc: 'top 5 khabrein (BBC)' },
  { cmd: 'namaz', cat: 'DAILY', desc: '<city> — namaz ke auqaat' },
  { cmd: 'poster', cat: 'DAILY', desc: 'roz ka status poster' },
  { cmd: 'dp', cat: 'UTILITY', desc: 'profile photo bari dekhein (reply/mention)' },
  // SETTINGS (owner only)
  { cmd: 'welcome', cat: 'SETTINGS', desc: 'welcome on/off (owner)' },
  { cmd: 'goodbye', cat: 'SETTINGS', desc: 'goodbye on/off (owner)' },
  { cmd: 'setwelcome', cat: 'SETTINGS', desc: '<text> — welcome message (owner)' },
  { cmd: 'setgoodbye', cat: 'SETTINGS', desc: '<text> — goodbye message (owner)' },
  { cmd: 'autoread', cat: 'SETTINGS', desc: 'auto-read on/off (owner)' },
  { cmd: 'autoreact', cat: 'SETTINGS', desc: 'auto-emoji on/off (owner)' },
  { cmd: 'antidelete', cat: 'SETTINGS', desc: 'anti-delete on/off (owner)' },
  { cmd: 'antiviewonce', cat: 'SETTINGS', desc: 'anti-viewonce on/off (owner)' },
  { cmd: 'voicereply', cat: 'SETTINGS', desc: 'voice note ka Urdu voice jawab on/off (owner)' },
  { cmd: 'statusview', cat: 'SETTINGS', desc: 'auto-status on/off (owner)' },
  { cmd: 'aiautoreply', cat: 'SETTINGS', desc: 'AI auto-reply on/off (owner)' },
  { cmd: 'antilink', cat: 'SETTINGS', desc: 'anti-link on/off (owner)' },
  { cmd: 'antibadword', cat: 'SETTINGS', desc: 'anti-badword on/off (owner)' },
  { cmd: 'anticall', cat: 'SETTINGS', desc: 'anti-call on/off (owner)' },
  { cmd: 'prefix', cat: 'SETTINGS', desc: '<symbol> — command prefix badlein (owner)' },
  { cmd: 'mode', cat: 'SETTINGS', desc: 'public/self (owner)' },
  { cmd: 'settings', cat: 'SETTINGS', desc: 'apni settings dekhein (owner)' },
  // MODERATION (owner only)
  { cmd: 'ban', cat: 'MODERATION', desc: 'user ban (owner)' },
  { cmd: 'unban', cat: 'MODERATION', desc: 'user unban (owner)' },
  { cmd: 'banlist', cat: 'MODERATION', desc: 'banned users (owner)' },
  { cmd: 'sudo', cat: 'MODERATION', desc: 'sudo add (owner)' },
  { cmd: 'delsudo', cat: 'MODERATION', desc: 'sudo remove (owner)' },
  { cmd: 'listsudo', cat: 'MODERATION', desc: 'sudo list (owner)' },
  { cmd: 'broadcast', cat: 'MODERATION', desc: '<text> — sab groups me bhejein (owner)' },
  { cmd: 'schedule', cat: 'MODERATION', desc: '<minutes> <text> — scheduled message (owner)' },
  // MAIN
  { cmd: 'menu', cat: 'MAIN', desc: 'ye list' },
  { cmd: 'list', cat: 'MAIN', desc: 'poster + poora menu' },
  { cmd: 'help', cat: 'MAIN', desc: 'yehi list' },
  { cmd: 'owner', cat: 'MAIN', desc: 'owner ka number' },
  { cmd: 'ping', cat: 'MAIN', desc: 'speed check' },
  { cmd: 'bot', cat: 'MAIN', desc: 'apne number par bot lagane ki link' },
  { cmd: 'save', cat: 'MEDIA', desc: 'photo/video par reply — save karne ke liye file bhej dein' },
  { cmd: 'shayari', cat: 'FUN', desc: 'kamaal ki shayari' },
  { cmd: 'love', cat: 'FUN', desc: '@user — love percentage check' },
  { cmd: 'pair', cat: 'MAIN', desc: 'pairing link + steps' },
  { cmd: 'alive', cat: 'MAIN', desc: 'bot online? status card' },
  { cmd: 'profile', cat: 'MAIN', desc: 'owner profile info' },
  { cmd: 'commands', cat: 'MAIN', desc: '<keyword> — command search karein' },
];

const CATEGORY_ORDER = ['AI', 'DOWNLOAD', 'AUDIO', 'GAME', 'GROUP', 'UTILITY', 'DAILY', 'SETTINGS', 'MODERATION', 'MAIN'];
const CATEGORY_SMALLCAPS = {
  AI: 'ᴀɪ',
  DOWNLOAD: 'ᴅᴏᴡɴʟᴏᴀᴅ',
  AUDIO: 'ᴀᴜᴅɪᴏ',
  GAME: 'ɢᴀᴍᴇ',
  GROUP: 'ɢʀᴏᴜᴘ',
  UTILITY: 'ᴜᴛɪʟɪᴛʏ',
  DAILY: 'ᴅᴀɪʟʏ',
  SETTINGS: 'sᴇᴛᴛɪɴɢs',
  MODERATION: 'ᴍᴏᴅᴇʀᴀᴛɪᴏɴ',
  MAIN: 'ᴍᴀɪɴ',
};

function formatUptime(ms) {
  const totalSec = Math.max(0, Math.floor(ms / 1000));
  const days = Math.floor(totalSec / 86400);
  const hours = Math.floor((totalSec % 86400) / 3600);
  const minutes = Math.floor((totalSec % 3600) / 60);
  const seconds = totalSec % 60;
  const parts = [];
  if (days) parts.push(`${days} day${days > 1 ? 's' : ''}`);
  if (hours || days) parts.push(`${hours} hour${hours === 1 ? '' : 's'}`);
  if (minutes || hours || days) parts.push(`${minutes} minute${minutes === 1 ? '' : 's'}`);
  parts.push(`${seconds} second${seconds === 1 ? '' : 's'}`);
  return parts.join(', ');
}

// Bot ki tagline — settings page se badalti hai (menu header ke neeche).
function botTagline(ctx) {
  const t = (ctx?.settings?.tagline || '').trim();
  return t || 'Apna WhatsApp Multi-Device Bot';
}

// Bot ka display naam — settings page se badla hua naam (settings.botName),
// na ho to default BOT_NAME. Har jagah naam dikhane ke liye yahi use karein.
function botDisplayName(ctx) {
  const n = (ctx?.settings?.botName || '').trim();
  return n || BOT_NAME;
}

// Owner ka display naam — settings.ownerName, na ho to default.
function ownerDisplayName(ctx) {
  const n = (ctx?.settings?.ownerName || '').trim();
  return n || 'Nawab Zada';
}

// Boxed menu — ADEEL-MD wali style, apna branding. Uptime aur command
// count hamesha ASAL hote hain (server start + registry se gine hue).
function buildMenu(ctx) {
  const startedAt = ctx?.startedAt || Date.now();
  const mode = ctx?.settings?.mode || 'public';
  const pfx = ctx?.settings?.prefix || PREFIX;
  const uptime = formatUptime(Date.now() - startedAt);
  const count = COMMANDS.length;
  const name = botDisplayName(ctx);
  const senderName = (ctx?.senderName || '').replace(/[\r\n]/g, ' ').trim().slice(0, 40);
  const lines = [];
  // Greeting line — bhejne wale ka WhatsApp naam (pushName) yahan dikhta hai.
  if (senderName) lines.push(`👋 Assalam-o-Alaikum, ${senderName}!`);
  lines.push(`*╭─═━━━ 🌟 ${name} 🌟 ━━━═─╮*`);
  lines.push(`*│ 👤 ᴏᴡɴᴇʀ: NAWAB ZADA*`);
  lines.push(`*│ ⚙️ ᴘʀᴇғɪx: ${pfx}*`);
  lines.push(`*│ ⏱️ ᴜᴘᴛɪᴍᴇ: ${uptime}*`);
  lines.push(`*│ 📊 ᴄᴏᴍᴍᴀɴᴅs: ${count}*`);
  lines.push(`*│ 🛡️ ᴍᴏᴅᴇ: ${mode}*`);
  lines.push(`*│ 🏷️ ᴠᴇʀsɪᴏɴ: ${VERSION}*`);
  lines.push(`*╰─═━━━━━━━━━━━━━━═─╯*`);
  lines.push(`> ${botTagline(ctx)}`);
  for (const cat of CATEGORY_ORDER) {
    const items = COMMANDS.filter((c) => c.cat === cat);
    if (!items.length) continue;
    lines.push('');
    lines.push(`*╭─═━━━ ⚡ ${CATEGORY_SMALLCAPS[cat]} ━━━═─╮*`);
    for (const it of items) lines.push(`*│ ✦ ${pfx}${it.cmd}*`);
    lines.push(`*╰─═━━━━━━━━━━━━━━═─╯*`);
  }
  lines.push('');
  lines.push(`> *ᴘᴏᴡᴇʀᴇᴅ ʙʏ ${name} 👑*`);
  return lines.join('\n');
}

// Static fallback (wahi boxed menu, abhi ka uptime) — purane code ke liye.
const MENU_TEXT = buildMenu({ startedAt: Date.now(), settings: { mode: 'public' } });

// Caption jo .list poster ke saath jati hai — channel post wali sharing:
// poster + chhota announcement + pairing link + channel link (tappable).
// Naam settings.botName se aata hai (owner order 2026-12-04).
function buildListCaption(ctx) {
  const name = botDisplayName(ctx);
  return (
    `👑 *${name}* — Apna WhatsApp Multi-Device Bot 🤖\n` +
    `\n` +
    `.menu — poora menu\n` +
    `.play <naam> — gaana/audio\n` +
    `.sticker — photo/video se sticker\n` +
    `.tagall — group mein sab ko tag\n` +
    `\n` +
    `🤖 Bot connect karne ke liye:\n${PAIRING_URL}\n` +
    `\n` +
    `📢 Hamara WhatsApp channel follow karein:\n${CHANNEL_LINK}`
  );
}
const LIST_CAPTION = buildListCaption();

// .menu / .help par logo image ka chhota caption (koi link nahi).
function buildLogoCaption(ctx) {
  return `👑 *${botDisplayName(ctx)}* — Apna WhatsApp Multi-Device Bot 🤖`;
}

// Logo/poster image bhejna (channel-forwarded) — .menu/.help/.list sab
// isi se bhejte hain. File na mile ya send fail ho to khamoshi se
// aage barhte hain — menu text phir bhi jata hai.
async function sendLogoImage(ctx, caption) {
  try {
    if (!fs.existsSync(POSTER_FILE)) return;
    const { sock, msg } = ctx;
    const fwd = await channelForwardCtx(ctx);
    await sock.sendMessage(
      msg.key.remoteJid,
      withFwd({ image: fs.readFileSync(POSTER_FILE), caption }, fwd),
      { quoted: msg }
    );
  } catch (err) {
    console.error('[logo] send failed:', err.message);
  }
}

function parseCommand(text, prefix) {
  if (!text || typeof text !== 'string') return null;
  const pfx = prefix || PREFIX;
  const t = text.trim();
  if (!t.startsWith(pfx)) return null;
  const parts = t.slice(pfx.length).trim().split(/\s+/);
  const command = (parts[0] || '').toLowerCase();
  if (!command) return null;
  return { command, args: parts.slice(1), rawArgs: t.slice(pfx.length + parts[0].length).trim() };
}

function isUrl(str) {
  try {
    const u = new URL(str);
    return u.protocol === 'http:' || u.protocol === 'https:';
  } catch {
    return false;
  }
}

// ---------- identity / permission helpers ----------

function jidDigits(jid) {
  return String(jid || '').replace(/\D/g, '');
}

// Owner = paired number khud, ya OWNER_NUMBER env, ya sudo list.
// ctx: { sender, sessionNumber, env, settings }
function isOwner(ctx) {
  const s = jidDigits(ctx.sender);
  if (!s) return false;
  if (ctx.sessionNumber && s === jidDigits(ctx.sessionNumber)) return true;
  if (ctx.env?.OWNER_NUMBER && s === jidDigits(ctx.env.OWNER_NUMBER)) return true;
  const sudo = ctx.settings?.sudo || [];
  return sudo.some((x) => jidDigits(x) === s);
}

// Sirf asal owner (sudo nahi) — sudo list badalne ke liye.
function isRealOwner(ctx) {
  const s = jidDigits(ctx.sender);
  if (!s) return false;
  if (ctx.sessionNumber && s === jidDigits(ctx.sessionNumber)) return true;
  if (ctx.env?.OWNER_NUMBER && s === jidDigits(ctx.env.OWNER_NUMBER)) return true;
  return false;
}

function isBanned(ctx) {
  const s = jidDigits(ctx.sender);
  const banned = ctx.settings?.banned || [];
  return banned.some((x) => jidDigits(x) === s);
}

// Har media caption me channel link (shared-via-channel model).
function mediaCaption(title, url) {
  return `${title}${url ? '\n' + url : ''}${CHANNEL_FOOTER}`;
}

// ---------- channel-forward (tasks 3 + 6) ----------
// Main shares channel se forwarded dikhein — WhatsApp neeche channel ka
// naam dikhata hai, tap karte hi channel khul jata hai. JID kabhi guess
// nahi karte: index.js sock.newsletterMetadata('invite', code) se asal
// JID nikaalta hai aur ctx.getChannelForward se deta hai (cached).
// Na mile to null — caption/follow-up link hi fallback hai (task 3 rule).
// serverMessageId JAAN BOOJH kar nahi lagate — channel ki kisi khaas post
// ka ID invent karna jhoot hoga; sirf newsletterJid + name bhejte hain.
async function channelForwardCtx(ctx) {
  try {
    const f = ctx.getChannelForward ? await ctx.getChannelForward() : null;
    if (!f || !f.newsletterJid) return null;
    return {
      isForwarded: true,
      forwardingScore: 2,
      forwardedNewsletterMessageInfo: {
        newsletterJid: f.newsletterJid,
        newsletterName: f.newsletterName || 'Nawab_zada_MD',
      },
    };
  } catch {
    return null;
  }
}
// Payload me contextInfo sirf tab jodein jab forward mila ho.
function withFwd(payload, fwdCtx) {
  return fwdCtx ? { ...payload, contextInfo: fwdCtx } : payload;
}

// ---------- AI backend (per-user key pehle, phir server env) ----------

// AI key/URL/model resolve karein: user ki apni key (settings) pehle,
// warna server env vars (AI_API_KEY/AI_API_URL/AI_MODEL).
function resolveAI(ctx) {
  const key = (ctx.settings?.aiApiKey || '').trim() || (ctx.env?.AI_API_KEY || '').trim();
  const url = (ctx.settings?.aiApiUrl || '').trim() || (ctx.env?.AI_API_URL || '').trim();
  const model = (ctx.settings?.aiModel || '').trim() || (ctx.env?.AI_MODEL || '').trim();
  return { key, url, model };
}

// AI se jawab lein. Returns { ok: true, text } ya { ok: false, reason }.
// reason 'nokey' = koi key/URL nahi; 'error' = key hai lekin API fail.
// Kabhi fake jawab nahi — caller imaandari se batata hai.
// Free no-key AI text backend (Pollinations) — default jab koi key na ho.
// GET tez hai (is VM se verify: "2+2" ka jawab 0.9s me). Do quirks
// is VM se verify hue: (1) prompt me newline (%0A) ho to GET route
// 404 deta hai — is liye GET se pehle newlines ko space bana dete
// hain; (2) 402 = us model ki free quota khatam — dono models
// (default, openai) ek ke baad ek try hote hain, phir POST
// fallback. 'mistral' hata diya gaya (v4.5.0: wo model Classic API
// par hai hi nahi — 404 deta hai). Sab fail ho to { ok:false } — kabhi fake jawab nahi.
// v4.6.0: Pollinations token — Railway ke shared IP par free quota
// khatam ho jati hai (.imagine/.flux aur AI commands fail). Owner free
// key (enter.pollinations.ai) Railway env POLLINATIONS_TOKEN me lagaye
// to quota account ki hoti hai, shared IP ki nahi. Key kabhi code me
// hardcode nahi, kabhi log nahi hoti.
function polliToken() {
  return (process.env.POLLINATIONS_TOKEN || '').trim();
}
function polliTokenParam() {
  const t = polliToken();
  return t ? '&token=' + encodeURIComponent(t) : '';
}

// v4.6.0 diagnostics — aakhri .vv / .play koshish ka nateeja, /status
// me dikhta hai taake fail ki wajah server se pata chale (Boss ko
// screenshot bhejne ki zaroorat na pare).
const diag = { lastVvAttempt: null, lastPlayAttempt: null };
function getDiag() {
  return { lastVvAttempt: diag.lastVvAttempt, lastPlayAttempt: diag.lastPlayAttempt };
}

// View-once unwrap — ek hi helper .vv aur anti-viewonce dono ke liye
// (v4.6.0; pehle dono ki alag logic thi). Wrapper kayi level nested ho
// sakte hain (ephemeral + viewOnceMessage/V2/V2Extension). WhatsApp
// quoted message me view-once ko seedha image/video (viewOnce:true)
// bhi bhejta hai, ya wrapper strip kar deta hai — wo case bhi pakrein.
// Return: { inner, type, sawViewOnce } — type null ho to media nahi mila.
function unwrapViewOnce(message) {
  let q = message;
  let sawViewOnce = false;
  let guard = 0;
  while (q && guard++ < 5) {
    if (q.ephemeralMessage?.message) { q = q.ephemeralMessage.message; continue; }
    const vo = q.viewOnceMessage || q.viewOnceMessageV2 || q.viewOnceMessageV2Extension;
    if (vo) { sawViewOnce = true; if (vo.message) { q = vo.message; continue; } }
    break;
  }
  const inner = q || {};
  const media = inner.imageMessage || inner.videoMessage || inner.audioMessage;
  if (media && media.viewOnce) sawViewOnce = true;
  const type = inner.imageMessage ? 'image' : inner.videoMessage ? 'video' : inner.audioMessage ? 'audio' : null;
  return { inner, type, sawViewOnce };
}

const POLLI_TEXT_URL = 'https://text.pollinations.ai/';
const POLLI_TEXT_MODELS = ['', 'openai'];
async function askAIFree(prompt) {
  const flat = String(prompt).replace(/\s*\n\s*/g, ' ').replace(/\s+/g, ' ').trim();
  for (const model of POLLI_TEXT_MODELS) {
    try {
      const params = [];
      if (model) params.push('model=' + model);
      if (polliToken()) params.push('token=' + encodeURIComponent(polliToken()));
      const url = POLLI_TEXT_URL + encodeURIComponent(flat) + (params.length ? '?' + params.join('&') : '');
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), 60000);
      let res;
      try {
        res = await fetch(url, { signal: ctrl.signal, headers: { 'User-Agent': 'NAWAB-ZADA-MD/4.0' } });
      } finally {
        clearTimeout(timer);
      }
      if (res.ok) {
        const text = (await res.text()).trim();
        if (text) return { ok: true, text: text.slice(0, 3000) };
      }
    } catch { /* agla model */ }
  }
  // POST fallback (openai model) — lambi/newline wali prompts ke liye bhi.
  // Timeout 30s: kaam karne par POST 10s se pehle jawab deta hai; is
  // se zyada wait karna bekaar hai (quota hang).
  try {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 30000);
    let res;
    try {
      res = await fetch(POLLI_TEXT_URL, {
        method: 'POST',
        signal: ctrl.signal,
        headers: {
          'Content-Type': 'application/json',
          'User-Agent': 'NAWAB-ZADA-MD/4.0',
          ...(polliToken() ? { Authorization: 'Bearer ' + polliToken() } : {}),
        },
        body: JSON.stringify({ messages: [{ role: 'user', content: prompt }], model: 'openai' }),
      });
    } finally {
      clearTimeout(timer);
    }
    if (!res.ok) return { ok: false, reason: 'error' };
    const data = await res.json().catch(() => null);
    const text = typeof data === 'string' ? data : (data?.choices?.[0]?.message?.content || data?.reply || data?.text || '');
    if (!text) return { ok: false, reason: 'error' };
    return { ok: true, text: String(text).slice(0, 3000) };
  } catch (err) {
    console.error('[ai-free] failed:', err.message);
    return { ok: false, reason: 'error' };
  }
}

async function askAI(ctx, prompt) {
  const { key, url, model } = resolveAI(ctx);
  // 1) Owner ki apni key/endpoint ho to wo pehle (override).
  if (key && url) {
    try {
      const res = await fetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${key}`,
        },
        body: JSON.stringify({ model: model || 'default', prompt }),
      });
      if (res.ok) {
        const data = await res.json();
        const text = data.reply || data.text || data.answer || data.choices?.[0]?.message?.content || '';
        if (text) return { ok: true, text: String(text).slice(0, 3000) };
      }
      console.error('[ai] key backend failed, free fallback use kar rahe hain');
    } catch (err) {
      console.error('[ai] failed:', err.message, '— free fallback use kar rahe hain');
    }
  }
  // 2) Free no-key backend (default) — asal AI jawab, koi key nahi chahiye.
  return askAIFree(prompt);
}

// ---------- group helpers ----------

async function groupMeta(sock, jid) {
  try {
    return await sock.groupMetadata(jid);
  } catch {
    return null;
  }
}

// Participant ka admin check — id aur lid dono se match karte hain,
// kyunki Baileys kabhi LID bhejta hai.
function partIsAdmin(meta, jid) {
  if (!meta) return false;
  const d = jidDigits(jid);
  const p = (meta.participants || []).find(
    (x) => jidDigits(x.id) === d || (x.lid && jidDigits(x.lid) === d) || x.id === jid
  );
  return Boolean(p && (p.admin === 'admin' || p.admin === 'superadmin'));
}

function botIsAdmin(meta, sessionNumber) {
  if (!meta || !sessionNumber) return false;
  return partIsAdmin(meta, sessionNumber + '@s.whatsapp.net');
}

// Target nikaalna: pehle mentioned, phir quoted sender, phir number arg.
function resolveTarget(ctx) {
  const ci = ctx.msg.message?.extendedTextMessage?.contextInfo;
  if (ci?.mentionedJid?.length) return ci.mentionedJid[0];
  if (ci?.quotedMessage && ci?.participant) return ci.participant;
  const num = (ctx.args[0] || '').replace(/\D/g, '');
  if (num.length >= 7 && num.length <= 15) return num + '@s.whatsapp.net';
  return null;
}

// ---------- GAMES (in-memory only, ek game per chat) ----------

const games = new Map(); // chat JID -> { type, ... } — restart par khatam, settings me nahi.

// Hangman ke lafz — aasan English lafz (4-8 harf), koi key/API nahi.
const HANGMAN_WORDS = [
  'apple', 'tiger', 'mango', 'cricket', 'school', 'banana', 'orange',
  'rabbit', 'guitar', 'garden', 'pencil', 'monkey', 'summer', 'winter',
  'planet', 'rocket', 'castle', 'bridge', 'butter', 'cheese', 'doctor',
  'eagle', 'flower', 'grapes', 'honey', 'island', 'jungle', 'kitten',
];

function renderBoard(b) {
  const c = (i) => b[i] || String(i + 1);
  return `${c(0)} | ${c(1)} | ${c(2)}\n---------\n${c(3)} | ${c(4)} | ${c(5)}\n---------\n${c(6)} | ${c(7)} | ${c(8)}`;
}

const WIN_LINES = [[0, 1, 2], [3, 4, 5], [6, 7, 8], [0, 3, 6], [1, 4, 7], [2, 5, 8], [0, 4, 8], [2, 4, 6]];

function boardWinner(b) {
  for (const [a, c, d] of WIN_LINES) {
    if (b[a] && b[a] === b[c] && b[a] === b[d]) return b[a];
  }
  if (b.every(Boolean)) return 'draw';
  return null;
}

// Bot ki chaal: jeet sake to jeete, warna player ko roke, warna centre,
// warna corner, warna random khaali khana.
function botMove(b) {
  const empty = b.map((v, i) => (v ? -1 : i)).filter((i) => i >= 0);
  for (const i of empty) { const t = [...b]; t[i] = 'O'; if (boardWinner(t) === 'O') return i; }
  for (const i of empty) { const t = [...b]; t[i] = 'X'; if (boardWinner(t) === 'X') return i; }
  if (!b[4]) return 4;
  const corners = [0, 2, 6, 8].filter((i) => !b[i]);
  if (corners.length) return corners[Math.floor(Math.random() * corners.length)];
  return empty[Math.floor(Math.random() * empty.length)];
}

const QUIZ_POOL = [
  { q: 'Pakistan ka capital kya hai?', opts: ['Karachi', 'Lahore', 'Islamabad', 'Peshawar'], a: 2 },
  { q: 'Duniya ka sab se bara ocean kaunsa hai?', opts: ['Atlantic', 'Indian', 'Arctic', 'Pacific'], a: 3 },
  { q: '15 + 27 = ?', opts: ['42', '32', '52', '41'], a: 0 },
  { q: 'Quran ki pehli Surah kaunsi hai?', opts: ['Al-Baqarah', 'Al-Fatiha', 'Al-Ikhlas', 'Yaseen'], a: 1 },
  { q: 'Pakistan ka national animal kaunsa hai?', opts: ['Markhor', 'Lion', 'Tiger', 'Deer'], a: 0 },
  { q: 'Suraj kis taraf se nikalta hai?', opts: ['West', 'North', 'East', 'South'], a: 2 },
  { q: 'Insan ke dil me kitne chambers hote hain?', opts: ['2', '3', '4', '5'], a: 2 },
  { q: 'Paani ka chemical formula kya hai?', opts: ['CO2', 'H2O', 'O2', 'NaCl'], a: 1 },
  { q: 'Cricket me ek over me kitni balls hoti hain?', opts: ['5', '6', '8', '10'], a: 1 },
  { q: 'Lahore kis darya ke kinare hai?', opts: ['Indus', 'Ravi', 'Jhelum', 'Chenab'], a: 1 },
];

function quizQuestionText(game) {
  const q = game.questions[game.idx];
  const letters = ['A', 'B', 'C', 'D'];
  return (
    `❓ *Sawal ${game.idx + 1}/5:*\n${q.q}\n` +
    q.opts.map((o, i) => `${letters[i]}) ${o}`).join('\n') +
    `\n\nJawab likhein: .quiz A`
  );
}

// ---------- GROUP SAFETY helpers (decision yahan, enforcement index.js me) ----------

// Chhoti built-in list — sirf saaf gandi zubaan (word-boundary match).
const BAD_WORDS = [
  'fuck', 'shit', 'bitch', 'bastard', 'whore', 'slut', 'dick', 'pussy', 'cunt',
  'madarchod', 'behenchod', 'chutiya', 'gandu', 'randi', 'lund', 'chut', 'gaand', 'harami',
];

function containsLink(text) {
  return /(https?:\/\/|www\.|wa\.me\/|chat\.whatsapp\.com|t\.me\/)/i.test(text || '');
}

function containsBadWord(text) {
  const t = ' ' + String(text || '').toLowerCase().replace(/[^a-z0-9\s]/g, ' ') + ' ';
  return BAD_WORDS.some((w) => t.includes(' ' + w + ' '));
}

// Group me plain message par kya karna hai: 'link' | 'badword' | null.
function shouldDeleteMessage(settings, isGroup, text) {
  if (!isGroup || !text) return null;
  if (settings?.antiLink && containsLink(text)) return 'link';
  if (settings?.antiBadword && containsBadWord(text)) return 'badword';
  return null;
}

// ---------- DAILY: .quran / .hadith / .translate / .news (free, no key) ----------

async function fetchText(url, timeoutMs = 15000) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(url, { signal: ctrl.signal, headers: { 'User-Agent': 'NAWAB-ZADA-MD/4.0' } });
    if (!res.ok) return null;
    return await res.text();
  } catch { return null; } finally { clearTimeout(timer); }
}

// Quran — alquran.cloud (free, no key). Random ayah: Arabic + English
// (Saheeh International) + Urdu (Junagarhi) tarjuma.
const QURAN_API = 'https://api.alquran.cloud/v1';

async function quranRandomAyah() {
  const data = await fetchJson(`${QURAN_API}/ayah/random`);
  const ayah = data?.data;
  if (!ayah || !ayah.text) return null;
  const num = ayah.number;
  const [en, ur] = await Promise.all([
    fetchJson(`${QURAN_API}/ayah/${num}/en.sahih`),
    fetchJson(`${QURAN_API}/ayah/${num}/ur.junagarhi`),
  ]);
  return {
    arabic: String(ayah.text).trim(),
    english: en?.data?.text ? String(en.data.text).trim() : '',
    urdu: ur?.data?.text ? String(ur.data.text).trim() : '',
    ref: `Surah ${ayah.surah?.englishName || ayah.surah?.number} (${ayah.surah?.number}), Ayah ${ayah.numberInSurah}`,
  };
}

async function quranSurah(n) {
  const [ar, ur] = await Promise.all([
    fetchJson(`${QURAN_API}/surah/${n}`),
    fetchJson(`${QURAN_API}/surah/${n}/ur.junagarhi`),
  ]);
  const s = ar?.data;
  if (!s || !Array.isArray(s.ayahs)) return null;
  const urAyahs = ur?.data?.ayahs || [];
  return {
    name: s.name,
    englishName: s.englishName,
    translation: s.englishNameTranslation,
    total: s.numberOfAyahs,
    revelation: s.revelationType,
    ayahs: s.ayahs.map((a, i) => ({
      n: a.numberInSurah,
      arabic: String(a.text).trim(),
      urdu: urAyahs[i]?.text ? String(urAyahs[i].text).trim() : '',
    })),
  };
}

// Hadith — curated list, offline, kabhi invent nahi karte. Sirf mashhoor
// sahih hadithen, asal source + reference number ke saath.
const HADITHS = [
  { text: 'Actions are but by intentions, and every man shall have only that which he intended.', source: 'Sahih al-Bukhari 1' },
  { text: 'None of you [truly] believes until he loves for his brother what he loves for himself.', source: 'Sahih al-Bukhari 13' },
  { text: 'Cleanliness is half of faith.', source: 'Sahih Muslim 223' },
  { text: 'The best among you are those who learn the Qur\'an and teach it.', source: 'Sahih al-Bukhari 5027' },
  { text: 'Whoever believes in Allah and the Last Day, let him speak good or remain silent.', source: 'Sahih al-Bukhari 6018' },
  { text: 'Allah is Gentle and loves gentleness in all things.', source: 'Sahih al-Bukhari 6927' },
  { text: 'The strong is not the one who overcomes people by wrestling, but the strong is the one who controls himself in anger.', source: 'Sahih al-Bukhari 6114' },
  { text: 'You will not enter Paradise until you believe, and you will not believe until you love one another. Spread peace among yourselves.', source: 'Sahih Muslim 54' },
  { text: 'Make things easy and do not make them difficult; give glad tidings and do not repel people.', source: 'Sahih al-Bukhari 69' },
  { text: 'The most beloved deeds to Allah are the most consistent, even if they are small.', source: 'Sahih al-Bukhari 6464' },
  { text: 'Whoever fasts Ramadan out of faith and hope for reward, his previous sins will be forgiven.', source: 'Sahih al-Bukhari 38' },
  { text: 'Verily, Allah does not look at your appearance or wealth, but He looks at your hearts and actions.', source: 'Sahih Muslim 2564' },
  { text: 'A Muslim is the one from whose tongue and hand other Muslims are safe.', source: 'Sahih al-Bukhari 10' },
  { text: 'The best of you are the best to their families, and I am the best of you to my family.', source: 'Jami` at-Tirmidhi 3895' },
];

// Translate — pehle Google (no-key, client=at — is VM se verify hua),
// phir MyMemory fallback. Dono fail ho to imaandari se error.
const LANG_NAMES = { ur: 'Urdu', en: 'English', ar: 'Arabic', hi: 'Hindi', pa: 'Punjabi', ps: 'Pashto', fr: 'French', de: 'German', es: 'Spanish', tr: 'Turkish' };

async function translateText(text, target) {
  try {
    const url = 'https://translate.googleapis.com/translate_a/single?client=at&sl=auto&tl=' + encodeURIComponent(target) + '&dt=t&q=' + encodeURIComponent(text);
    const data = await fetchJson(url, 15000);
    const out = data?.[0]?.map((seg) => seg?.[0]).filter(Boolean).join('');
    if (out) return out;
  } catch { /* fallback */ }
  try {
    const data = await fetchJson('https://api.mymemory.translated.net/get?q=' + encodeURIComponent(text) + '&langpair=auto|' + encodeURIComponent(target), 15000);
    const out = data?.responseData?.translatedText;
    if (out && !out.includes('MYMEMORY WARNING')) return out;
  } catch { /* honest failure below */ }
  return null;
}

// News — BBC News RSS (free, public). Top 5 headlines + links.
async function fetchNews() {
  const xml = await fetchText('https://feeds.bbci.co.uk/news/rss.xml', 15000);
  if (!xml) return null;
  const items = [];
  const re = /<item>[\s\S]*?<title>(?:<!\[CDATA\[)?([\s\S]*?)(?:\]\]>)?<\/title>[\s\S]*?<link>([\s\S]*?)<\/link>/g;
  let m;
  while ((m = re.exec(xml)) && items.length < 5) {
    const title = m[1].replace(/<!\[CDATA\[|\]\]>/g, '').trim();
    const link = m[2].trim();
    if (title && title !== 'BBC News' && link.startsWith('http')) items.push({ title, link });
  }
  return items.length ? items : null;
}

// ---------- .play / .playv helpers (v2 se, waisi ki waisi) ----------

const YT_SEARCH_URL = 'https://www.youtube.com/results?search_query=';
const YT_UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Safari/537.36';

// YouTube search — no-key HTML scrape (pehla rasta). YouTube datacenter
// IPs ko kabhi-kabhi block/consent page deta hai, is liye 2 baar try
// hota hai; phir Invidious search fallback (alag network se kaam kar
// sakta hai — is VM se Invidious instances unreachable hain, is liye
// wo fallback yahan verify NAHI ho saka, live test par hi pata chalega).
async function searchYouTubeScrape(query) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 15000);
  try {
    const res = await fetch(YT_SEARCH_URL + encodeURIComponent(query), {
      signal: ctrl.signal,
      headers: { 'User-Agent': YT_UA, 'Accept-Language': 'en-US,en;q=0.9' },
    });
    if (!res.ok) return null;
    const html = await res.text();
    const marker = 'var ytInitialData = ';
    const start = html.indexOf(marker);
    if (start < 0) return null;
    let i = start + marker.length;
    let depth = 0, inStr = false, esc = false, end = -1;
    for (; i < html.length; i++) {
      const ch = html[i];
      if (inStr) {
        if (esc) esc = false;
        else if (ch === '\\') esc = true;
        else if (ch === '"') inStr = false;
        continue;
      }
      if (ch === '"') { inStr = true; continue; }
      if (ch === '{') depth++;
      else if (ch === '}') { depth--; if (depth === 0) { end = i + 1; break; } }
    }
    if (end < 0) return null;
    const data = JSON.parse(html.slice(start + marker.length, end));
    const sections = data?.contents?.twoColumnSearchResultsRenderer?.primaryContents?.sectionListRenderer?.contents || [];
    for (const sec of sections) {
      const items = sec?.itemSectionRenderer?.contents || [];
      for (const it of items) {
        const v = it?.videoRenderer;
        if (!v || !v.videoId) continue;
        const title = v.title?.runs?.map((r) => r.text).join('') || v.title?.simpleText || '';
        if (!title) continue;
        return { videoId: v.videoId, title, url: 'https://www.youtube.com/watch?v=' + v.videoId };
      }
    }
    return null;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

async function searchYouTubeInvidious(query) {
  for (const base of INVIDIOUS_INSTANCES) {
    try {
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), 15000);
      let res;
      try {
        res = await fetch(base + '/api/v1/search?q=' + encodeURIComponent(query) + '&type=video', {
          signal: ctrl.signal,
          headers: { 'User-Agent': 'NAWAB-ZADA-MD/4.0' },
        });
      } finally {
        clearTimeout(timer);
      }
      if (!res.ok) continue;
      const data = await res.json().catch(() => null);
      if (!Array.isArray(data)) continue;
      const v = data.find((x) => x && x.videoId && x.title);
      if (v) return { videoId: v.videoId, title: v.title, url: 'https://www.youtube.com/watch?v=' + v.videoId };
    } catch { /* agla instance */ }
  }
  return null;
}

async function searchYouTube(query) {
  for (let attempt = 0; attempt < 2; attempt++) {
    const found = await searchYouTubeScrape(query);
    if (found) return found;
    if (attempt === 0) await new Promise((r) => setTimeout(r, 1500));
  }
  const viaYtDlp = await searchYouTubeYtDlp(query);
  if (viaYtDlp) return viaYtDlp;
  return searchYouTubeInvidious(query);
}

// YouTube search via yt-dlp (innertube API) — naya rasta (v4.4.0).
// HTML scrape datacenter IP se kabhi block/consent page deta hai; yt-dlp
// ki search YouTube ke internal API se hoti hai, is liye bilkul alag
// rasta hai — scrape fail ho to ye try hota hai, phir Invidious.
// VM note: is VM ke egress IP par YouTube search par "Sign in to confirm
// you're not a bot" mangta hai — yahan fail ho to baaki raste chalte
// hain; Railway ke IP par alag natija ho sakta hai. Timeout 25s.
async function searchYouTubeYtDlp(query) {
  const bin = findYtDlp();
  if (!bin) return null;
  return new Promise((resolve) => {
    let done = false;
    const finish = (r) => { if (!done) { done = true; resolve(r); } };
    let p;
    try {
      p = spawn(bin, ['--no-warnings', '--no-playlist',
        '--extractor-args', 'youtube:player_client=android',
        '--get-id', '--get-title', 'ytsearch1:' + query],
        { stdio: ['ignore', 'pipe', 'pipe'] });
    } catch { return finish(null); }
    let out = '';
    p.stdout.on('data', (d) => { if (out.length < 8192) out += d.toString(); });
    p.on('error', () => finish(null));
    const timer = setTimeout(() => { try { p.kill('SIGKILL'); } catch { /* ignore */ } finish(null); }, 25000);
    p.on('close', (code) => {
      clearTimeout(timer);
      if (code !== 0) return finish(null);
      const lines = out.split('\n').map((s) => s.trim()).filter(Boolean);
      if (lines.length < 2) return finish(null);
      const videoId = lines[0];
      const title = lines.slice(1).join(' ');
      if (!/^[A-Za-z0-9_-]{11}$/.test(videoId) || !title) return finish(null);
      finish({ videoId, title, url: 'https://www.youtube.com/watch?v=' + videoId });
    });
  });
}

// Downloader API contract (owner-configured, env DOWNLOADER_API_URL):
//   GET {API}?url=<url>  (falls back to POST { url })
//   must return JSON with one of: audio / audioUrl / mp3 / video /
//   videoUrl / mp4 / download / url — also read inside result / data.
// Any shape we cannot read = honest failure, never a fake link.
function pickMediaUrls(data) {
  if (!data || typeof data !== 'object') return {};
  const flat = { ...data, ...(data.result || {}), ...(data.data || {}) };
  const str = (v) => (typeof v === 'string' && v.startsWith('http') ? v : null);
  return {
    audioUrl: str(flat.audio) || str(flat.audioUrl) || str(flat.mp3) || null,
    videoUrl: str(flat.video) || str(flat.videoUrl) || str(flat.mp4) || null,
    anyUrl: str(flat.download) || str(flat.url) || null,
  };
}

async function callDownloaderApi(apiUrl, ytUrl) {
  const attempts = [
    () => fetch(apiUrl + (apiUrl.includes('?') ? '&' : '?') + 'url=' + encodeURIComponent(ytUrl), {
      headers: { 'User-Agent': 'NAWAB-ZADA-MD/3.0' },
    }),
    () => fetch(apiUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'User-Agent': 'NAWAB-ZADA-MD/3.0' },
      body: JSON.stringify({ url: ytUrl }),
    }),
  ];
  for (const make of attempts) {
    try {
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), 30000);
      let res;
      try {
        res = await make();
      } finally {
        clearTimeout(timer);
      }
      if (!res.ok) continue;
      const data = await res.json().catch(() => null);
      const urls = pickMediaUrls(data);
      if (urls.audioUrl || urls.videoUrl || urls.anyUrl) return urls;
    } catch { /* try next attempt */ }
  }
  return null;
}

// Download a media file with a size cap (WhatsApp audio ~16MB).
async function fetchMediaBuffer(url, maxBytes) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 60000);
  try {
    const res = await fetch(url, { signal: ctrl.signal, headers: { 'User-Agent': 'NAWAB-ZADA-MD/3.0' } });
    if (!res.ok) return null;
    const buf = Buffer.from(await res.arrayBuffer());
    if (!buf.length || buf.length > maxBytes) return null;
    return buf;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

// ---------- built-in YouTube downloader (@distube/ytdl-core, pure JS) ----------
// Koi external API nahi chahiye — YouTube se seedha download karta hai.
// Is VM se verify hua: real audio (m4a, itag 140) aur video download hota
// hai. play-dl is VM par YouTube bot-check se block hota hai, aur
// yt-dlp-exec ko install ke waqt `python` binary chahiye hoti hai —
// is liye ytdl-core hi chuna gaya (sirf npm install, koi binary nahi).
// DOWNLOADER_API_URL agar set ho to wo pehle try hota hai (override),
// warna built-in downloader chalta hai. Dono fail ho to .play
// imaandari se asal YouTube link + ek line deta hai — kabhi fake media nahi.

let YTDL = null;
try {
  const { Ytdl } = require('@distube/ytdl-core');
  YTDL = new Ytdl();
} catch {
  YTDL = null; // package nahi laga to API / honest reply par gir jata hai
}

const MAX_MEDIA_BYTES = 16 * 1024 * 1024;

// Stream ko buffer me lein — size cap + timeout (na rukne wala download nahi).
function streamToBuffer(stream, maxBytes, timeoutMs = 90000) {
  return new Promise((resolve) => {
    const chunks = [];
    let bytes = 0;
    let done = false;
    const finish = (result) => { if (!done) { done = true; resolve(result); } };
    const timer = setTimeout(() => { try { stream.destroy(); } catch { /* ignore */ } finish(null); }, timeoutMs);
    stream.on('data', (c) => {
      bytes += c.length;
      if (bytes > maxBytes) { clearTimeout(timer); try { stream.destroy(); } catch { /* ignore */ } finish(null); return; }
      chunks.push(c);
    });
    stream.on('end', () => { clearTimeout(timer); finish(Buffer.concat(chunks)); });
    stream.on('error', () => { clearTimeout(timer); finish(null); });
  });
}

// Video + audio ko ek mp4 me mux karein (ffmpeg, -c copy).
async function muxVideoAudioAsync(videoBuf, audioBuf) {
  if (!FFMPEG) return null;
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'nzmd-'));
  const vFile = path.join(dir, 'v.mp4');
  const aFile = path.join(dir, 'a.m4a');
  const outFile = path.join(dir, 'out.mp4');
  try {
    fs.writeFileSync(vFile, videoBuf);
    fs.writeFileSync(aFile, audioBuf);
    const ok = await runFfmpeg(['-i', vFile, '-i', aFile, '-c:v', 'copy', '-c:a', 'copy', '-shortest', '-y', outFile]);
    if (!ok || !fs.existsSync(outFile)) return null;
    return fs.readFileSync(outFile);
  } catch {
    return null;
  } finally {
    try { fs.rmSync(dir, { recursive: true, force: true }); } catch { /* ignore */ }
  }
}

// YouTube URL se real media download karein (ytdl-core path).
// Returns { kind: 'audio'|'video', buffer, mimetype } ya null (fail).
// getInfo 2 baar try hota hai — pehli baar ka transient fail (jo live
// test me ek dafa dekha gaya) dobara try par aksar theek ho jata hai.
async function downloadYouTubeYtdl(ytUrl, wantVideo) {
  if (!YTDL) return null;
  let info = null;
  for (let attempt = 0; attempt < 2 && !info; attempt++) {
    try {
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), 30000);
      try {
        info = await YTDL.getInfo(ytUrl);
      } finally {
        clearTimeout(timer);
      }
    } catch {
      if (attempt === 0) await new Promise((r) => setTimeout(r, 1500));
    }
  }
  if (!info) return null;
  const formats = info.formats || [];
  if (!formats.length) return null;

  if (!wantVideo) {
    // Audio format — size-aware: chhoti video ho to best quality (itag
    // 140, 128kbps); lambi video (naat 15-30 min) ho to LOW bitrate
    // (itag 139, 48kbps) chunein taake 16 MB cap me sama sake. Sirf
    // itag 140 lene se lambi naatein hamesha fail hoti thin — yehi
    // owner ki ".play sirf link bhejta hai" shikayat ki asal wajah thi.
    const audioMp4 = formats.filter((f) => f.hasAudio && !f.hasVideo && (f.mimeType || '').includes('audio/mp4'));
    const fits = (f) => f && (!Number(f.contentLength) || Number(f.contentLength) <= MAX_MEDIA_BYTES - 1024 * 1024);
    const f140 = formats.find((f) => f.itag === 140);
    const f139 = formats.find((f) => f.itag === 139);
    let audio = null;
    if (fits(f140)) audio = f140;
    else if (fits(f139)) audio = f139;
    else {
      const sorted = audioMp4.slice().sort((a, b) => (a.audioBitrate || 0) - (b.audioBitrate || 0));
      audio = sorted.find((f) => fits(f)) || null;
    }
    if (!audio) return null;
    let buf;
    try {
      buf = await streamToBuffer(YTDL.download(info, { format: audio }), MAX_MEDIA_BYTES);
    } catch { return null; }
    if (!buf || !buf.length) return null;
    // MP3 bitrate source ke hisaab se — 48kbps source ko 128k mp3 me
    // convert karna file ko 3x bada kar deta (phir cap se bahar).
    const srcBr = Number(audio.audioBitrate || 128);
    const mp3Br = srcBr <= 50 ? '48k' : srcBr <= 96 ? '96k' : '128k';
    const mp3 = await convertAudio(buf, '.m4a', '.mp3', mp3Br);
    if (mp3 && mp3.length <= MAX_MEDIA_BYTES) return { kind: 'audio', buffer: mp3, mimetype: 'audio/mpeg', ext: '.mp3' };
    return { kind: 'audio', buffer: buf, mimetype: 'audio/mp4', ext: '.m4a' };
  }

  // Video: pehle progressive mp4 (audio+video ek saath, itag 18/22)
  // dhoondhein — aisa mila to mux ki zaroorat nahi.
  const prog = formats
    .filter((f) => f.hasAudio && f.hasVideo && (f.mimeType || '').includes('video/mp4'))
    .sort((a, b) => (Number(a.contentLength || 0) - Number(b.contentLength || 0)));
  for (const cand of prog) {
    const est = Number(cand.contentLength || 0);
    if (est && est > MAX_MEDIA_BYTES - 1024 * 1024) continue;
    let buf = null;
    try {
      buf = await streamToBuffer(YTDL.download(info, { format: cand }), MAX_MEDIA_BYTES);
    } catch { /* next candidate */ }
    if (buf && buf.length) return { kind: 'video', buffer: buf, mimetype: 'video/mp4', ext: '.mp4' };
  }

  // Adaptive formats: mp4 video-only + m4a audio, ffmpeg se mux karein.
  // Quality preference: 360p, phir 240p, phir 144p — sirf jo 15 MB me
  // sama sake (video + audio ka estimate).
  const audio = formats.find((f) => f.itag === 140)
    || formats.filter((f) => f.hasAudio && !f.hasVideo && (f.mimeType || '').includes('audio/mp4'))
      .sort((a, b) => (b.audioBitrate || 0) - (a.audioBitrate || 0))[0];
  if (!audio) return null;
  const audioEst = Number(audio.contentLength || 0);
  const pref = ['360p', '240p', '144p'];
  const videoCands = formats
    .filter((f) => f.hasVideo && !f.hasAudio && (f.mimeType || '').includes('video/mp4') && /avc1/.test(f.mimeType || '') && pref.includes(f.qualityLabel))
    .sort((a, b) => pref.indexOf(a.qualityLabel) - pref.indexOf(b.qualityLabel) || (Number(a.contentLength || 0) - Number(b.contentLength || 0)));
  for (const cand of videoCands) {
    const est = Number(cand.contentLength || 0);
    if (est && audioEst && est + audioEst > MAX_MEDIA_BYTES - 1024 * 1024) continue;
    let vBuf = null;
    let aBuf = null;
    try {
      vBuf = await streamToBuffer(YTDL.download(info, { format: cand }), MAX_MEDIA_BYTES);
    } catch { /* next candidate */ }
    if (!vBuf || !vBuf.length) continue;
    try {
      aBuf = await streamToBuffer(YTDL.download(info, { format: audio }), MAX_MEDIA_BYTES);
    } catch { /* next candidate */ }
    if (!aBuf || !aBuf.length) continue;
    const muxed = await muxVideoAudioAsync(vBuf, aBuf);
    if (muxed && muxed.length && muxed.length <= MAX_MEDIA_BYTES) {
      return { kind: 'video', buffer: muxed, mimetype: 'video/mp4', ext: '.mp4' };
    }
  }
  return null;
}

// ---------- no-key download fallbacks (Cobalt + Piped + Invidious) ----------
// ytdl-core pehla rasta hai (is VM se verify hua). Agar YouTube use
// block kare (datacenter IP — Railway par aam masla), to ye free no-key
// raste rotate hote hain. Sab fail ho to caller short honest text deta
// hai — kabhi link nahi (owner order 2026-12-04).
// NOTE (2026-12-04, is VM se probe): co.api.cobalt.tools aur
// cobalt.api.timelessnesses.me connect nahi hote; api.cobalt.tools
// reachable hai lekin JWT auth maangta hai (bina key ke 400). Invidious
// instances ya to 403 dete hain ya connect nahi hote. Piped
// (api.piped.private.coffee) is VM se KAAM karta hai (200 + real data).
// Railway ka IP alag hai — wahan Cobalt/Invidious bhi chal sakte hain,
// is liye sab instances list me rehte hain; live test ke baghair kisi
// par bharosa nahi.
const COBALT_INSTANCES = [
  'https://co.api.cobalt.tools/',
  'https://cobalt.api.timelessnesses.me/',
  'https://api.cobalt.tools/',
];

async function downloadViaCobalt(ytUrl, wantVideo) {
  for (const base of COBALT_INSTANCES) {
    try {
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), 20000);
      let res;
      try {
        res = await fetch(base, {
          method: 'POST',
          signal: ctrl.signal,
          headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
          body: JSON.stringify(wantVideo
            ? { url: ytUrl, vQuality: '360', filenamePattern: 'basic' }
            : { url: ytUrl, aFormat: 'mp3', filenamePattern: 'basic' }),
        });
      } finally {
        clearTimeout(timer);
      }
      if (!res.ok) continue;
      const data = await res.json().catch(() => null);
      if (!data) continue;
      let mediaUrl = data.url || null;
      if (!mediaUrl && Array.isArray(data.picker)) mediaUrl = data.picker[0]?.url || null;
      if (!mediaUrl || !String(mediaUrl).startsWith('http')) continue;
      const buf = await fetchMediaBuffer(mediaUrl, MAX_MEDIA_BYTES);
      if (!buf) continue;
      if (wantVideo) return { kind: 'video', buffer: buf, mimetype: 'video/mp4', ext: '.mp4' };
      return { kind: 'audio', buffer: buf, mimetype: 'audio/mpeg', ext: '.mp3' };
    } catch { /* agla instance */ }
  }
  return null;
}

// Piped API — free no-key YouTube frontend API. /streams/<id> se
// audio/video stream URLs milte hain (googlevideo direct links).
const PIPED_INSTANCES = [
  'https://api.piped.private.coffee',
  'https://pipedapi.kavin.rocks',
  'https://pipedapi-libre.kavin.rocks',
  'https://pipedapi.adminforge.de',
  'https://pipedapi.drgns.space',
];

async function downloadViaPiped(ytUrl, wantVideo) {
  const id = (String(ytUrl).match(/[?&]v=([\w-]{11})/) || [])[1];
  if (!id) return null;
  for (const base of PIPED_INSTANCES) {
    try {
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), 20000);
      let res;
      try {
        res = await fetch(base + '/streams/' + id, {
          signal: ctrl.signal,
          headers: { 'User-Agent': 'NAWAB-ZADA-MD/4.0' },
        });
      } finally {
        clearTimeout(timer);
      }
      if (!res.ok) continue;
      const data = await res.json().catch(() => null);
      if (!data) continue;
      if (wantVideo) {
        const v = (data.videoStreams || [])
          .filter((f) => (f.mimeType || '').includes('video/mp4'))
          .sort((a, b) => (Number(a.bitrate || 0) - Number(b.bitrate || 0)))[0];
        if (!v?.url) continue;
        const buf = await fetchMediaBuffer(v.url, MAX_MEDIA_BYTES);
        if (buf) return { kind: 'video', buffer: buf, mimetype: 'video/mp4', ext: '.mp4' };
      } else {
        const a = (data.audioStreams || [])
          .filter((f) => (f.mimeType || '').includes('audio/mp4'))
          .sort((a, b) => (Number(b.bitrate || 0) - Number(a.bitrate || 0)))[0];
        if (!a?.url) continue;
        const buf = await fetchMediaBuffer(a.url, MAX_MEDIA_BYTES);
        if (!buf) continue;
        const mp3 = await convertAudio(buf, '.m4a', '.mp3');
        if (mp3) return { kind: 'audio', buffer: mp3, mimetype: 'audio/mpeg', ext: '.mp3' };
        return { kind: 'audio', buffer: buf, mimetype: 'audio/mp4', ext: '.m4a' };
      }
    } catch { /* agla instance */ }
  }
  return null;
}

const INVIDIOUS_INSTANCES = [
  'https://inv.nadeko.net',
  'https://yewtu.be',
  'https://invidious.privacyredirect.com',
  'https://iv.datura.network',
  'https://inv.us.projectsegfau.lt',
];

async function downloadViaInvidious(ytUrl, wantVideo) {
  const id = (String(ytUrl).match(/[?&]v=([\w-]{11})/) || [])[1];
  if (!id) return null;
  for (const base of INVIDIOUS_INSTANCES) {
    try {
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), 20000);
      let res;
      try {
        res = await fetch(base + '/api/v1/videos/' + id, {
          signal: ctrl.signal,
          headers: { 'User-Agent': 'NAWAB-ZADA-MD/4.0' },
        });
      } finally {
        clearTimeout(timer);
      }
      if (!res.ok) continue;
      const data = await res.json().catch(() => null);
      if (!data) continue;
      if (wantVideo) {
        const v = (data.formatStreams || [])
          .filter((f) => (f.mimeType || '').includes('video/mp4'))
          .sort((a, b) => (Number(a.bitrate || 0) - Number(b.bitrate || 0)))[0];
        if (!v?.url) continue;
        const buf = await fetchMediaBuffer(v.url, MAX_MEDIA_BYTES);
        if (buf) return { kind: 'video', buffer: buf, mimetype: 'video/mp4', ext: '.mp4' };
      } else {
        const a = (data.adaptiveFormats || [])
          .filter((f) => (f.mimeType || '').includes('audio/mp4'))
          .sort((a, b) => (Number(b.bitrate || 0) - Number(a.bitrate || 0)))[0];
        if (!a?.url) continue;
        const buf = await fetchMediaBuffer(a.url, MAX_MEDIA_BYTES);
        if (!buf) continue;
        const mp3 = await convertAudio(buf, '.m4a', '.mp3');
        if (mp3) return { kind: 'audio', buffer: mp3, mimetype: 'audio/mpeg', ext: '.mp3' };
        return { kind: 'audio', buffer: buf, mimetype: 'audio/mp4', ext: '.m4a' };
      }
    } catch { /* agla instance */ }
  }
  return null;
}

// ---------- yt-dlp downloader (standalone binary, no python needed) ----------
// YouTube datacenter IPs (Railway) ko ytdl-core ke liye block karta hai —
// is liye Railway par .play/.playv fail hote hain. yt-dlp ka Android
// player client itag 18 (360p progressive mp4, audio+video) ka https URL
// deta hai jo datacenter IP se bhi chalta hai. Is VM se verify (2026-12-04):
// itag 18 = 11,829,048 bytes real MP4 (~4s); us se ffmpeg se 128k mp3 =
// 3,409,848 bytes real audio. Audio ke liye itag 18 download karke ffmpeg
// se mp3 nikaalte hain; video ke liye itag 18 seedha bhejte hain.
// PLAYER CLIENTS — VM se test (2026-12-04, video BadBAMnPX0I, 216s):
// android = OK (5 formats, itag 18); tv_embedded = OK (48 formats, itag
// 140 audio 3,495,098 B / 14s, 360p merge 9,353,344 B / 12s); ios = FAIL
// ("Requested format is not available"); web = FAIL (wahi error). Is
// liye chain: Android → tv_embedded → default client; ios/web kabhi use
// nahi hote.
// Binary: bin/yt-dlp (postinstall download karta hai, ya repo me shipped;
// PyInstaller standalone hai — system python nahi chahiye). Binary na mile
// to null — purani chain chalti hai, kabhi crash nahi.
function findYtDlp() {
  const cands = [];
  if (process.env.YTDLP_PATH) cands.push(process.env.YTDLP_PATH);
  cands.push(path.join(__dirname, 'bin', 'yt-dlp'));
  cands.push(path.join(__dirname, 'yt-dlp'));
  for (const c of cands) {
    try {
      if (!fs.statSync(c).isFile()) continue;
      try {
        fs.accessSync(c, fs.constants.X_OK);
      } catch {
        // GitHub web upload executable bit kho deta hai — runtime par
        // dobara chmod kar lete hain (postinstall bhi yehi karta hai).
        try { fs.chmodSync(c, 0o755); fs.accessSync(c, fs.constants.X_OK); } catch { continue; }
      }
      return c;
    } catch { /* next */ }
  }
  return null;
}

// ---------- yt-dlp diagnostic (v4.3.3) ----------
// Railway par .play fail hone ki wajah ka pata nahi chalta tha — code
// saari errors chhupa deta tha (zero observability). Ye diagnostic
// batata hai: binary mili? chalti hai? version kya hai? aakhri download
// kis stage par fail hua? /status aur .alive is ko dikhate hain. User ko
// kabhi technical jargon nahi milta — sirf ek chhoti line.
let lastYtDlpError = ''; // runYtDlp ki aakhri failure ka stderr tail
let lastDownloadDiag = null; // { stage, error, at } — downloadYouTube likhta hai
let ytdlpProbeCache = null; // { at, probe } — binary probe 5 min cache
function noteDownloadDiag(stage, error) {
  lastDownloadDiag = { stage, error: error ? String(error).slice(0, 200) : null, at: new Date().toISOString() };
}

function runYtDlp(args, timeoutMs = 150000) {
  const bin = findYtDlp();
  if (!bin) { lastYtDlpError = 'binary nahi mili'; return Promise.resolve(null); }
  return new Promise((resolve) => {
    let done = false;
    const finish = (r) => { if (!done) { done = true; resolve(r); } };
    let p;
    try {
      p = spawn(bin, args, { stdio: ['ignore', 'pipe', 'pipe'] });
    } catch (e) { lastYtDlpError = 'spawn failed: ' + (e.message || e); return finish(null); }
    let errText = '';
    p.stderr.on('data', (d) => { errText += d.toString(); });
    p.on('error', (e) => { lastYtDlpError = 'spawn error: ' + (e.message || e); finish(null); });
    const timer = setTimeout(() => {
      lastYtDlpError = `timeout ${Math.round(timeoutMs / 1000)}s`;
      try { p.kill('SIGKILL'); } catch { /* ignore */ } finish(null);
    }, timeoutMs);
    p.on('close', (code) => {
      clearTimeout(timer);
      if (code === 0) return finish({ code, errText: errText.slice(-500) });
      const tail = errText.trim().split('\n').slice(-3).join(' | ').slice(-300);
      lastYtDlpError = tail ? `exit ${code}: ${tail}` : `exit ${code}`;
      finish(null);
    });
  });
}

// yt-dlp binary ki haalat — presence, executability, version. Binary
// probe 5 min cache hota hai (pairing page /status har 5s poll karta
// hai); lastError/lastDownload har call par fresh attach hote hain.
async function getYtDlpStatus() {
  const fresh = { lastError: lastYtDlpError || null, lastDownload: lastDownloadDiag };
  if (ytdlpProbeCache && Date.now() - ytdlpProbeCache.at < 5 * 60 * 1000) {
    return { ...ytdlpProbeCache.probe, ...fresh };
  }
  const bin = findYtDlp();
  const probe = { present: !!bin, executable: false, version: null, error: null };
  if (!bin) {
    probe.error = 'binary nahi mili';
  } else {
    try { fs.accessSync(bin, fs.constants.X_OK); probe.executable = true; }
    catch { probe.error = 'binary executable nahi'; }
    if (probe.executable) {
      const v = await new Promise((resolve) => {
        let done = false;
        const finish = (r) => { if (!done) { done = true; resolve(r); } };
        let p;
        try { p = spawn(bin, ['--version'], { stdio: ['ignore', 'pipe', 'pipe'] }); }
        catch (e) { lastYtDlpError = 'version spawn failed: ' + (e.message || e); return finish(null); }
        let out = '';
        p.stdout.on('data', (d) => { if (out.length < 200) out += d.toString(); });
        p.on('error', (e) => { lastYtDlpError = 'version error: ' + (e.message || e); finish(null); });
        const timer = setTimeout(() => { try { p.kill('SIGKILL'); } catch { /* ignore */ } finish(null); }, 10000);
        p.on('close', (code) => { clearTimeout(timer); finish(code === 0 ? out.trim().split('\n')[0] : null); });
      });
      if (v) probe.version = v;
      else probe.error = lastYtDlpError || 'version nahi mili';
    }
  }
  ytdlpProbeCache = { at: Date.now(), probe };
  return { ...probe, ...fresh };
}

// yt-dlp se sirf video info (duration) lena — download nahi. Lambi video
// (full movie 2 ghante) kabhi 16MB cap me nahi sama sakti, is liye duration
// dekh kar foran mana kar dete hain bajaye 3 minute chain ghumane ke.
async function ytDlpDuration(ytUrl) {
  const bin = findYtDlp();
  if (!bin) return null;
  // Pehle Android, phir tv_embedded (VM se verify: ios/web fail hote
  // hain; tv_embedded 48 formats deta hai — Railway par Android fail
  // ho to duration phir bhi mile).
  for (const client of ['android', 'tv_embedded']) {
    const dur = await new Promise((resolve) => {
      let done = false;
      const finish = (r) => { if (!done) { done = true; resolve(r); } };
      let p;
      try {
        p = spawn(bin, ['--no-warnings', '--no-playlist', ...ytCookieArgs(),
          '--extractor-args', `youtube:player_client=${client}`,
          '--dump-single-json', '--no-download', ytUrl],
          { stdio: ['ignore', 'pipe', 'pipe'] });
      } catch { return finish(null); }
      let out = '';
      p.stdout.on('data', (d) => { if (out.length < 2 * 1024 * 1024) out += d.toString(); });
      p.on('error', () => finish(null));
      const timer = setTimeout(() => { try { p.kill('SIGKILL'); } catch { /* ignore */ } finish(null); }, 30000);
      p.on('close', (code) => {
        clearTimeout(timer);
        if (code !== 0) return finish(null);
        try {
          const j = JSON.parse(out);
          const d = Number(j.duration);
          finish(Number.isFinite(d) && d > 0 ? d : null);
        } catch { finish(null); }
      });
    });
    if (dur !== null) return dur;
  }
  return null;
}

// v4.6.0: YT_COOKIES env (Netscape cookies.txt ka content) — YouTube
// ke "sign in to confirm you're not a bot" / cookies-auth error ka
// asal hal. Owner Railway env me lagaye to har yt-dlp attempt ke saath
// --cookies jata hai. Cookies kabhi log nahi hotin, file 0600 mode par.
let ytCookiesFile = null;
let ytCookiesChecked = false;
function ytCookieArgs() {
  if (!ytCookiesChecked) {
    ytCookiesChecked = true;
    const raw = (process.env.YT_COOKIES || '').trim();
    if (raw) {
      try {
        ytCookiesFile = path.join(os.tmpdir(), 'nzmd-yt-cookies.txt');
        fs.writeFileSync(ytCookiesFile, raw + '\n', { mode: 0o600 });
      } catch { ytCookiesFile = null; }
    }
  }
  // v4.7.0: --js-runtimes node — YouTube ke naye formats ke liye JS
  // runtime lazmi hai, is ke baghair 'Requested format is not
  // available' aata tha aur .play kuch dair chal kar band ho jata tha.
  const base = ['--js-runtimes', 'node'];
  return ytCookiesFile ? ['--cookies', ytCookiesFile, ...base] : base;
}

async function downloadViaYtDlp(ytUrl, wantVideo) {
  const bin = findYtDlp();
  if (!bin) return null;
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'nzmd-ytdlp-'));
  const outFile = path.join(dir, 'media.mp4');
  try {
    // Attempt 1 — Android client, itag 18 (360p progressive, audio+video).
    // SABR experiment ki wajah se Android par aksar sirf itag 18 ka URL
    // milta hai — aur wahi hamari zaroorat hai (video seedha, audio extract).
    // --max-filesize: lambi video (full movie 2 ghante) ka itag 18 400MB+
    // hota hai — bina cap ke download karte rehna band; size zyada ho to
    // foran fail, phir audio ke liye chhoti stream try hoti hai.
    const a1 = await runYtDlp([
      '--no-warnings', '--no-playlist', ...ytCookieArgs(),
      '--extractor-args', 'youtube:player_client=android',
      '--max-filesize', '16M',
      '-f', '18', '-o', outFile, ytUrl,
    ], 150000);
    if (a1 && fs.existsSync(outFile)) {
      const buf = fs.readFileSync(outFile);
      if (buf && buf.length) {
        if (wantVideo) {
          if (buf.length <= MAX_MEDIA_BYTES - 1024 * 1024) {
            return { kind: 'video', buffer: buf, mimetype: 'video/mp4', ext: '.mp4' };
          }
          // itag 18 cap se bada — attempt 2 (360p merge, max-filesize)
          // ko mauqa dete hain; wahan bhi fail ho to purani chain.
        }
        // Audio: bohat badi file (lambi video) ko convert karne me CPU
        // jalana bekar hai — 64MB se badi ho to conversion skip karke
        // attempt 2 (worstaudio) par jate hain.
        else if (buf.length <= MAX_MEDIA_BYTES * 4 && FFMPEG) {
          const mp3 = await convertAudio(buf, '.mp4', '.mp3', '128k');
          if (mp3 && mp3.length && mp3.length <= MAX_MEDIA_BYTES - 1024 * 1024) {
            return { kind: 'audio', buffer: mp3, mimetype: 'audio/mpeg', ext: '.mp3' };
          }
          const mp3low = await convertAudio(buf, '.mp4', '.mp3', '48k');
          if (mp3low && mp3low.length && mp3low.length <= MAX_MEDIA_BYTES - 1024 * 1024) {
            return { kind: 'audio', buffer: mp3low, mimetype: 'audio/mpeg', ext: '.mp3' };
          }
        }
        // Attempt 1 se media nahi bana — neeche attempt 1b try hoti hai.
      }
    }
    // Attempt 1b — tv_embedded client (VM se verify 2026-12-04: ios aur
    // web FAIL — "Requested format is not available"; tv_embedded 48
    // formats deta hai: itag 140 audio (3,495,098 B, 14s) + 360p video
    // merge (9,353,344 B, 12s)). Railway par Android fail ho to ye
    // doosra rasta hai — alag player API, datacenter block se bachne ka
    // behtar chance.
    const outFileTv = path.join(dir, 'media-tv.mp4');
    if (!wantVideo) {
      const aTv = await runYtDlp([
        '--no-warnings', '--no-playlist', ...ytCookieArgs(),
        '--extractor-args', 'youtube:player_client=tv_embedded',
        '--max-filesize', '15M',
        '-f', 'bestaudio[ext=m4a]/bestaudio/best', '-o', outFileTv, ytUrl,
      ], 120000);
      if (aTv && fs.existsSync(outFileTv)) {
        const buf = fs.readFileSync(outFileTv);
        if (buf && buf.length && buf.length <= MAX_MEDIA_BYTES - 1024 * 1024) {
          return { kind: 'audio', buffer: buf, mimetype: 'audio/mp4', ext: '.m4a' };
        }
      }
    } else {
      const aTvArgs = FFMPEG
        ? ['--no-warnings', '--no-playlist', ...ytCookieArgs(),
          '--extractor-args', 'youtube:player_client=tv_embedded',
          '--max-filesize', '15M',
          '-f', 'bestvideo[height<=360][ext=mp4]+bestaudio[ext=m4a]/best[height<=360][ext=mp4]',
          '--ffmpeg-location', FFMPEG, '--merge-output-format', 'mp4',
          '-o', outFileTv, ytUrl]
        : ['--no-warnings', '--no-playlist', ...ytCookieArgs(),
          '--extractor-args', 'youtube:player_client=tv_embedded',
          '--max-filesize', '15M',
          '-f', 'best[height<=360][ext=mp4]/18', '-o', outFileTv, ytUrl];
      const aTv = await runYtDlp(aTvArgs, 120000);
      if (aTv && fs.existsSync(outFileTv)) {
        const buf = fs.readFileSync(outFileTv);
        if (buf && buf.length && buf.length <= MAX_MEDIA_BYTES - 1024 * 1024) {
          return { kind: 'video', buffer: buf, mimetype: 'video/mp4', ext: '.mp4' };
        }
      }
    }
    // Attempt 2 — default client (is VM se kaam karta hai; Railway par
    // 403 ho sakta hai, is liye sirf fallback). Audio: pehle best m4a,
    // phir worst m4a (itag 139, 48kbps — lambi naat bhi cap me sama jaye);
    // video: 360p video+audio, ffmpeg se merge.
    try { fs.unlinkSync(outFile); } catch { /* ignore */ }
    const outFile2 = path.join(dir, 'media2.mp4');
    if (!wantVideo) {
      for (const fmt of ['bestaudio[ext=m4a]/bestaudio/best', 'worstaudio[ext=m4a]/worstaudio']) {
        try { fs.unlinkSync(outFile2); } catch { /* ignore */ }
        const a2 = await runYtDlp([
          '--no-warnings', '--no-playlist', ...ytCookieArgs(),
          '--max-filesize', '15M',
          '-f', fmt, '-o', outFile2, ytUrl,
        ], 120000);
        if (a2 && fs.existsSync(outFile2)) {
          const buf = fs.readFileSync(outFile2);
          if (buf && buf.length && buf.length <= MAX_MEDIA_BYTES - 1024 * 1024) {
            return { kind: 'audio', buffer: buf, mimetype: 'audio/mp4', ext: '.m4a' };
          }
        }
      }
      // Attempt 3 (v4.6.0) — mweb client, aakhri yt-dlp koshish.
      try { fs.unlinkSync(outFile2); } catch { /* ignore */ }
      const a3 = await runYtDlp([
        '--no-warnings', '--no-playlist', ...ytCookieArgs(),
        '--extractor-args', 'youtube:player_client=mweb',
        '--max-filesize', '15M',
        '-f', 'bestaudio[ext=m4a]/bestaudio/best', '-o', outFile2, ytUrl,
      ], 90000);
      if (a3 && fs.existsSync(outFile2)) {
        const buf = fs.readFileSync(outFile2);
        if (buf && buf.length && buf.length <= MAX_MEDIA_BYTES - 1024 * 1024) {
          return { kind: 'audio', buffer: buf, mimetype: 'audio/mp4', ext: '.m4a' };
        }
      }
      return null;
    }
    const a2args = FFMPEG
      ? ['--no-warnings', '--no-playlist', ...ytCookieArgs(),
        '--max-filesize', '15M',
        '-f', 'bestvideo[height<=360][ext=mp4]+bestaudio[ext=m4a]/best[height<=360][ext=mp4]/18',
        '--ffmpeg-location', FFMPEG, '--merge-output-format', 'mp4',
        '-o', outFile2, ytUrl]
      : ['--no-warnings', '--no-playlist', ...ytCookieArgs(), '--max-filesize', '15M', '-f', '18', '-o', outFile2, ytUrl];
    const a2 = await runYtDlp(a2args, 120000);
    if (a2 && fs.existsSync(outFile2)) {
      const buf = fs.readFileSync(outFile2);
      if (buf && buf.length && buf.length <= MAX_MEDIA_BYTES - 1024 * 1024) {
        return { kind: 'video', buffer: buf, mimetype: 'video/mp4', ext: '.mp4' };
      }
    }
    // Attempt 3 (v4.6.0) — mweb client, aakhri yt-dlp koshish.
    try { fs.unlinkSync(outFile2); } catch { /* ignore */ }
    const a3 = await runYtDlp([
      '--no-warnings', '--no-playlist', ...ytCookieArgs(),
      '--extractor-args', 'youtube:player_client=mweb',
      '--max-filesize', '15M',
      '-f', 'best[height<=360][ext=mp4]/18', '-o', outFile2, ytUrl,
    ], 90000);
    if (a3 && fs.existsSync(outFile2)) {
      const buf = fs.readFileSync(outFile2);
      if (buf && buf.length && buf.length <= MAX_MEDIA_BYTES - 1024 * 1024) {
        return { kind: 'video', buffer: buf, mimetype: 'video/mp4', ext: '.mp4' };
      }
    }
    return null;
  } catch {
    return null;
  } finally {
    try { fs.rmSync(dir, { recursive: true, force: true }); } catch { /* ignore */ }
  }
}

// YouTube download ki poori chain: yt-dlp (Android itag 18 → tv_embedded
// itag 140/360p → default client) → ytdl-core (retry ke saath) → Cobalt
// (instances rotate) → Piped (instances rotate) → Invidious (instances
// rotate) → null (phir caller short honest text deta hai — kabhi link
// nahi). Har stage ki failure noteDownloadDiag me record hoti hai —
// /status aur .alive se pata chalta hai ke kahan atka (v4.3.3).
// Time budget: poori chain 180s se zyada nahi ghumti — lambi/bekar video
// par har fallback ke timeouts khana band; budget khatam ho to foran null.
async function downloadYouTube(ytUrl, wantVideo) {
  const started = Date.now();
  const overBudget = () => Date.now() - started > 180000;
  // Duration guard (yt-dlp info, ~5s) — video 16MB cap me sirf ~4.5 min
  // tak sama sakta hai (itag 18 ~444kbps); audio 48k par ~45 min tak. Is
  // se zyada lambi video kabhi kaam nahi karegi — foran null, poori chain
  // ghumane ki zaroorat nahi (warna .movie jaisi 2-ghante wali video par
  // har fallback ke timeouts kha kar 3-4 minute lag jate hain).
  if (findYtDlp()) {
    const dur = await ytDlpDuration(ytUrl);
    if (dur !== null) {
      if (wantVideo && dur > 300) { noteDownloadDiag('duration-guard', 'video lambi hai (16MB cap)'); return null; }
      if (!wantVideo && dur > 2700) { noteDownloadDiag('duration-guard', 'audio lamba hai (16MB cap)'); return null; }
    }
  }
  const ytdlp = await downloadViaYtDlp(ytUrl, wantVideo);
  if (ytdlp) { noteDownloadDiag('yt-dlp', null); return ytdlp; }
  noteDownloadDiag('yt-dlp', lastYtDlpError || 'download nahi hua');
  if (overBudget()) return null;
  const ytdl = await downloadYouTubeYtdl(ytUrl, wantVideo);
  if (ytdl) { noteDownloadDiag('ytdl-core', null); return ytdl; }
  noteDownloadDiag('ytdl-core', 'getInfo/download fail');
  if (overBudget()) return null;
  const cobalt = await downloadViaCobalt(ytUrl, wantVideo);
  if (cobalt) { noteDownloadDiag('cobalt', null); return cobalt; }
  noteDownloadDiag('cobalt', 'instances fail');
  if (overBudget()) return null;
  const piped = await downloadViaPiped(ytUrl, wantVideo);
  if (piped) { noteDownloadDiag('piped', null); return piped; }
  noteDownloadDiag('piped', 'instances fail');
  if (overBudget()) return null;
  const inv = await downloadViaInvidious(ytUrl, wantVideo);
  if (inv) { noteDownloadDiag('invidious', null); return inv; }
  noteDownloadDiag('invidious', 'instances fail');
  return null;
}

// .play = audio, .playv/.video = video, .song = audio.
// Search real hai (no-key YouTube scrape); media pehle configured
// downloader API se (agar set ho), phir built-in YouTube downloader se.
// Download fail ho to SHORT honest text — kabhi link nahi (owner order
// 2026-12-04: .play kabhi YouTube link nahi bhejta, kisi bhi path se).
// Media ki caption me sirf title + channel link hota hai (YouTube URL
// kabhi nahi) — shared-via-channel model, audio channel se forwarded.
async function playMedia(ctx, wantVideo) {
  const { sock, msg, rawArgs, env } = ctx;
  const replyJid = msg.key.remoteJid;
  if (!rawArgs) {
    return wantVideo
      ? 'Video ka naam bhi likhein: .playv atif aslam pehli nazar'
      : 'Gaane ka naam bhi likhein: .play atif aslam pehli nazar';
  }
  const found = await searchYouTube(rawArgs);
  if (!found) {
    diag.lastPlayAttempt = { at: new Date().toISOString(), query: rawArgs.slice(0, 80), result: 'search-fail', wantVideo };
    return `YouTube par "${rawArgs}" nahi mila (search nahi ho saka). Naam dobara likh kar try karein.`;
  }
  // Channel-forward context (task 3) — ek dafa resolve, har send me use.
  const fwd = await channelForwardCtx(ctx);
  // Download fail ka jawab — koi link NAHI (na YouTube, na kuch aur).
  const failReply =
    `🎵 *${found.title}*\n\n` +
    `Download nahi ho saka — dobara try karein ya doosra naam likhein.`;

  // 1) Downloader API (agar owner ne set ki ho) — pehle try karein.
  const api = (env.DOWNLOADER_API_URL || '').trim();
  if (api) {
    const urls = await callDownloaderApi(api, found.url);
    const mediaUrl = wantVideo ? (urls?.videoUrl || urls?.anyUrl) : (urls?.audioUrl || urls?.anyUrl);
    if (mediaUrl) {
      const buf = await fetchMediaBuffer(mediaUrl, 16 * 1024 * 1024);
      if (buf) {
        try {
          if (wantVideo) {
            await sock.sendMessage(
              replyJid,
              withFwd({ video: buf, caption: mediaCaption(`🎬 ${found.title}`, ''), mimetype: 'video/mp4' }, fwd),
              { quoted: msg }
            );
          } else {
            await sock.sendMessage(
              replyJid,
              withFwd({
                audio: buf,
                mimetype: 'audio/mpeg',
                fileName: found.title.slice(0, 60) + '.mp3',
                // Audio messages WhatsApp par caption dikhate nahi —
                // caption me sirf title + channel link hota hai, YouTube URL kabhi nahi.
                caption: mediaCaption(`🎵 ${found.title}`, ''),
              }, fwd),
              { quoted: msg }
            );
          }
          return `🎵 *${found.title}* — bhej diya!`;
        } catch (err) {
          console.error('[play] send failed:', err.message);
          return failReply;
        }
      }
    }
    // API se media nahi mila — built-in downloader try karein (neeche).
  }

  // 2) Built-in YouTube downloader — koi API nahi chahiye.
  // v4.7.1: ek dafa fail ho to khud dusri dafa try — user ko
  // error kam dikhe (2026-12-25 subah ek download fail hua tha).
  let media = await downloadYouTube(found.url, wantVideo);
  if (!media && lastDownloadDiag?.stage !== 'duration-guard') {
    media = await downloadYouTube(found.url, wantVideo);
  }
  if (!media) {
    diag.lastPlayAttempt = {
      at: new Date().toISOString(), query: rawArgs.slice(0, 80), title: found.title.slice(0, 80),
      result: 'download-fail', wantVideo,
      stage: lastDownloadDiag?.stage || null, error: lastDownloadDiag?.error || null,
    };
    // Duration guard ne roka ho to wajah saaf bataein — dobara try
    // karne se lambi video chhoti nahi hogi (v4.5.0 audit).
    if (lastDownloadDiag?.stage === 'duration-guard') {
      return wantVideo
        ? `🎬 *${found.title}*\n\nYe video bohat lambi hai — WhatsApp par sirf ~4.5 minute tak ki video bhej sakte hain (16 MB limit). Chhota clip ya koi aur naam try karein.`
        : `🎵 *${found.title}*\n\nYe audio bohat lamba hai — WhatsApp par sirf ~45 minute tak ka audio bhej sakte hain (16 MB limit). Chhota gaana ya koi aur naam try karein.`;
    }
    return failReply;
  }
  try {
    if (media.kind === 'video') {
      await sock.sendMessage(
        replyJid,
        withFwd({ video: media.buffer, caption: mediaCaption(`🎬 ${found.title}`, ''), mimetype: 'video/mp4' }, fwd),
        { quoted: msg }
      );
    } else {
      await sock.sendMessage(
        replyJid,
        withFwd({
          audio: media.buffer,
          mimetype: media.mimetype || 'audio/mpeg',
          fileName: found.title.slice(0, 60) + (media.ext || '.mp3'),
          // Audio messages WhatsApp par caption dikhate nahi —
          // caption me sirf title + channel link hota hai, YouTube URL kabhi nahi.
          caption: mediaCaption(`🎵 ${found.title}`, ''),
        }, fwd),
        { quoted: msg }
      );
    }
    diag.lastPlayAttempt = {
      at: new Date().toISOString(), query: rawArgs.slice(0, 80), title: found.title.slice(0, 80),
      result: 'ok', wantVideo, stage: lastDownloadDiag?.stage || null, bytes: media.buffer.length,
    };
    return `🎵 *${found.title}* — bhej diya!`;
  } catch (err) {
    console.error('[play] send failed:', err.message);
    diag.lastPlayAttempt = {
      at: new Date().toISOString(), query: rawArgs.slice(0, 80), title: found.title.slice(0, 80),
      result: 'send-fail', wantVideo, error: String(err.message || err).slice(0, 200),
    };
    return failReply;
  }
}

// ---------- audio effects (ffmpeg-static, bundled binary) ----------

let FFMPEG = null;
try {
  FFMPEG = require('ffmpeg-static');
} catch {
  FFMPEG = null; // package nahi laga to effects imaandari se "not available" kehte hain
}

const AUDIO_FILTERS = {
  bass: 'bass=g=12',
  slow: 'atempo=0.5',
  fast: 'atempo=2.0',
  nightcore: 'atempo=1.25,asetrate=44100*1.25',
  robot: 'vibrato=f=6:d=0.5,atempo=0.9',
  chipmunk: 'asetrate=44100*1.6,aresample=44100',
  reverse: 'areverse',
  deep: 'asetrate=44100*0.7,aresample=44100',
  smooth: 'lowpass=f=3000,atempo=0.95',
};

function runFfmpeg(args) {
  return new Promise((resolve) => {
    const p = spawn(FFMPEG, args);
    let err = '';
    p.stderr.on('data', (d) => { err += d.toString(); });
    p.on('error', () => resolve(false));
    p.on('close', (code) => resolve(code === 0));
  });
}

// Replied/direct audio nikaalna — wrapper message jo downloadMedia ko de sakein.
function getAudioSource(msg) {
  const direct = msg.message?.audioMessage;
  if (direct) {
    return { wrapper: { key: msg.key, message: { audioMessage: direct } }, mimetype: direct.mimetype || '' };
  }
  const ci = msg.message?.extendedTextMessage?.contextInfo;
  const q = ci?.quotedMessage;
  if (q?.audioMessage) {
    return {
      wrapper: {
        key: { remoteJid: msg.key.remoteJid, id: ci.stanzaId || '', fromMe: false, participant: ci.participant },
        message: { audioMessage: q.audioMessage },
      },
      mimetype: q.audioMessage.mimetype || '',
    };
  }
  return null;
}

function extFromMimetype(mime) {
  if (!mime) return '.ogg';
  if (mime.includes('ogg') || mime.includes('opus')) return '.ogg';
  if (mime.includes('mp4') || mime.includes('m4a')) return '.m4a';
  if (mime.includes('mpeg') || mime.includes('mp3')) return '.mp3';
  if (mime.includes('wav')) return '.wav';
  return '.ogg';
}

// Audio effect lagana: input buffer -> ffmpeg -> output buffer (mp3).
async function applyAudioEffect(inputBuf, inExt, filter) {
  if (!FFMPEG) return null;
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'nzmd-'));
  const inFile = path.join(dir, 'in' + inExt);
  const outFile = path.join(dir, 'out.mp3');
  try {
    fs.writeFileSync(inFile, inputBuf);
    const ok = await runFfmpeg(['-i', inFile, '-af', filter, '-y', outFile]);
    if (!ok || !fs.existsSync(outFile)) return null;
    return fs.readFileSync(outFile);
  } catch {
    return null;
  } finally {
    try { fs.rmSync(dir, { recursive: true, force: true }); } catch { /* ignore */ }
  }
}

// Audio ko convert karna (toptt = opus ogg voice note, tomp3 = mp3).
async function convertAudio(inputBuf, inExt, toExt, bitrate) {
  if (!FFMPEG) return null;
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'nzmd-'));
  const inFile = path.join(dir, 'in' + inExt);
  const outFile = path.join(dir, 'out' + toExt);
  try {
    fs.writeFileSync(inFile, inputBuf);
    const args = toExt === '.ogg'
      ? ['-i', inFile, '-c:a', 'libopus', '-y', outFile]
      : bitrate
        ? ['-i', inFile, '-c:a', 'libmp3lame', '-b:a', bitrate, '-y', outFile]
        : ['-i', inFile, '-y', outFile];
    const ok = await runFfmpeg(args);
    if (!ok || !fs.existsSync(outFile)) return null;
    return fs.readFileSync(outFile);
  } catch {
    return null;
  } finally {
    try { fs.rmSync(dir, { recursive: true, force: true }); } catch { /* ignore */ }
  }
}

// ---------- .tourl helpers ----------

function mimeToExt(mime) {
  if (!mime) return '.bin';
  if (mime.includes('jpeg') || mime.includes('jpg')) return '.jpg';
  if (mime.includes('png')) return '.png';
  if (mime.includes('webp')) return '.webp';
  if (mime.includes('mp4')) return '.mp4';
  if (mime.includes('ogg') || mime.includes('opus')) return '.ogg';
  if (mime.includes('mpeg') || mime.includes('mp3')) return '.mp3';
  if (mime.includes('pdf')) return '.pdf';
  return '.bin';
}

// Replied/direct media (image/video/audio/document) nikaalna.
function getMediaSource(msg) {
  const m = msg.message || {};
  const direct = m.imageMessage || m.videoMessage || m.audioMessage || m.documentMessage;
  if (direct) {
    const key = Object.keys(m).find((k) => k.endsWith('Message'));
    return { wrapper: { key: msg.key, message: { [key]: direct } }, mimetype: direct.mimetype || '', caption: direct.caption || '' };
  }
  const ci = m.extendedTextMessage?.contextInfo;
  const q = ci?.quotedMessage;
  if (q) {
    const key = Object.keys(q).find((k) => k.endsWith('Message'));
    const inner = key ? q[key] : null;
    if (inner && (key.includes('image') || key.includes('video') || key.includes('audio') || key.includes('document') || key.includes('sticker'))) {
      return {
        wrapper: {
          key: { remoteJid: msg.key.remoteJid, id: ci.stanzaId || '', fromMe: false, participant: ci.participant },
          message: { [key]: inner },
        },
        mimetype: inner.mimetype || '',
        caption: inner.caption || '',
      };
    }
  }
  return null;
}

// Free no-key upload: pehle catbox, phir tmpfiles.org. Dono fail ho to
// imaandari se error — kabhi fake link nahi.
async function uploadToUrl(buf, filename, mime) {
  const form = () => {
    const fd = new FormData();
    return fd;
  };
  // catbox.moe
  try {
    const fd = form();
    fd.append('reqtype', 'fileupload');
    fd.append('fileToUpload', new Blob([buf], { type: mime || 'application/octet-stream' }), filename);
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 30000);
    try {
      const res = await fetch('https://catbox.moe/user/api.php', { method: 'POST', body: fd, signal: ctrl.signal });
      const text = (await res.text()).trim();
      if (res.ok && text.startsWith('http')) return text;
    } finally {
      clearTimeout(timer);
    }
  } catch { /* fallback */ }
  // tmpfiles.org (is VM se verify hua: real link milta hai)
  try {
    const fd = form();
    fd.append('file', new Blob([buf], { type: mime || 'application/octet-stream' }), filename);
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 30000);
    try {
      const res = await fetch('https://tmpfiles.org/api/v1/upload', { method: 'POST', body: fd, signal: ctrl.signal });
      const data = await res.json().catch(() => null);
      if (res.ok && data?.data?.url && String(data.data.url).startsWith('http')) return String(data.data.url);
    } finally {
      clearTimeout(timer);
    }
  } catch { /* fallback */ }
  // 0x0.st — teesra free no-key host (is VM se verify NAHI ho saka:
  // is VM se 0x0.st/tmpfiles dono timeout hote hain; Railway se kaam
  // kar sakta hai — live test par hi pata chalega).
  try {
    const fd = form();
    fd.append('file', new Blob([buf], { type: mime || 'application/octet-stream' }), filename);
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 30000);
    try {
      const res = await fetch('https://0x0.st', { method: 'POST', body: fd, signal: ctrl.signal });
      const text = (await res.text()).trim();
      if (res.ok && text.startsWith('http')) return text;
    } finally {
      clearTimeout(timer);
    }
  } catch { /* honest failure below */ }
  return null;
}

// ---------- weather (wttr.in — free, no key) ----------

async function fetchWeather(city) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 10000);
  try {
    const res = await fetch('https://wttr.in/' + encodeURIComponent(city) + '?format=j1', { signal: ctrl.signal });
    if (!res.ok) return null;
    const data = await res.json();
    const cur = data?.current_condition?.[0];
    if (!cur) return null;
    const area = data?.nearest_area?.[0];
    const place = [area?.areaName?.[0]?.value, area?.country?.[0]?.value].filter(Boolean).join(', ') || city;
    return {
      place,
      tempC: cur.temp_C,
      feelsC: cur.FeelsLikeC,
      desc: cur.weatherDesc?.[0]?.value || '',
      humidity: cur.humidity,
      wind: cur.windspeedKmph,
    };
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

// ---------- IP lookup (ip-api.com primary, ipwho.is fallback — free, no key) ----------

function isValidIp(s) {
  const v4 = /^(25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)(\.(25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)){3}$/;
  const v6 = /^([0-9a-fA-F]{0,4}:){2,7}[0-9a-fA-F]{0,4}$/;
  return v4.test(s) || v6.test(s);
}

async function fetchIpInfo(ip) {
  const primary = await fetchJson(
    'http://ip-api.com/json/' + encodeURIComponent(ip) + '?fields=status,message,country,countryCode,regionName,city,zip,lat,lon,timezone,isp,org,as,query'
  );
  if (primary && primary.status === 'success') {
    return {
      ip: primary.query || ip,
      country: primary.country, countryCode: primary.countryCode,
      region: primary.regionName, city: primary.city, zip: primary.zip,
      lat: primary.lat, lon: primary.lon, timezone: primary.timezone,
      isp: primary.isp, org: primary.org, asn: primary.as,
    };
  }
  const fb = await fetchJson('https://ipwho.is/' + encodeURIComponent(ip));
  if (fb && fb.success) {
    return {
      ip: fb.ip || ip,
      country: fb.country, countryCode: fb.country_code,
      region: fb.region, city: fb.city, zip: fb.postal,
      lat: fb.latitude, lon: fb.longitude,
      timezone: fb.timezone?.id, isp: fb.connection?.isp, org: fb.connection?.org,
      asn: fb.connection?.asn ? 'AS' + fb.connection.asn + ' ' + (fb.connection.org || '') : '',
    };
  }
  return null;
}

// ---------- free no-key JSON fetch helper ----------
async function fetchJson(url, timeoutMs = 20000) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(url, { signal: ctrl.signal, headers: { 'User-Agent': 'NAWAB-ZADA-MD/4.0', Accept: 'application/json' } });
    if (!res.ok) return null;
    return await res.json().catch(() => null);
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

// ---------- AI image generation (Pollinations, free no-key) ----------
// GET https://image.pollinations.ai/prompt/<prompt> — asal tasveer banata
// hai, koi key nahi chahiye. Fail ho to null — caller imaandari se batata
// hai, kabhi fake/placeholder tasveer nahi bhejta. Pollinations free
// tier kabhi-kabhi HTTP 402 (rate-limit) deta hai — is liye pehle flux
// model, phir default model try hota hai (alag quota).
async function generateImage(prompt) {
  const urls = [
    'https://image.pollinations.ai/prompt/' + encodeURIComponent(prompt) + '?width=1024&height=1024&nologo=true&model=flux' + polliTokenParam(),
    'https://image.pollinations.ai/prompt/' + encodeURIComponent(prompt) + '?width=1024&height=1024&nologo=true' + polliTokenParam(),
  ];
  for (const url of urls) {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 120000);
    try {
      const res = await fetch(url, { signal: ctrl.signal, headers: { 'User-Agent': 'NAWAB-ZADA-MD/4.0' } });
      if (!res.ok) throw new Error('HTTP ' + res.status);
      const ct = res.headers.get('content-type') || '';
      if (!ct.includes('image/')) throw new Error('not an image: ' + ct);
      const buf = Buffer.from(await res.arrayBuffer());
      if (buf.length < 5000) throw new Error('image too small: ' + buf.length);
      return buf;
    } catch (err) {
      console.error('[imagine] failed:', err.message, '— next model try karein');
    } finally {
      clearTimeout(timer);
    }
  }
  return null;
}

// ---------- image filter (ffmpeg) ----------
async function applyImageFilter(inputBuf, filter) {
  if (!FFMPEG) return null;
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'nzmd-'));
  const inFile = path.join(dir, 'in.jpg');
  const outFile = path.join(dir, 'out.jpg');
  try {
    fs.writeFileSync(inFile, inputBuf);
    const ok = await runFfmpeg(['-i', inFile, '-vf', filter, '-y', outFile]);
    if (!ok || !fs.existsSync(outFile)) return null;
    return fs.readFileSync(outFile);
  } catch {
    return null;
  } finally {
    try { fs.rmSync(dir, { recursive: true, force: true }); } catch { /* ignore */ }
  }
}

// Replied/direct photo nikaalna (blur/flip ke liye).
function getImageSource(msg) {
  const direct = msg.message?.imageMessage;
  if (direct) return { wrapper: { key: msg.key, message: { imageMessage: direct } }, mimetype: direct.mimetype || '' };
  const ci = msg.message?.extendedTextMessage?.contextInfo;
  const q = ci?.quotedMessage;
  if (q?.imageMessage) {
    return {
      wrapper: {
        key: { remoteJid: msg.key.remoteJid, id: ci.stanzaId || '', fromMe: false, participant: ci.participant },
        message: { imageMessage: q.imageMessage },
      },
      mimetype: q.imageMessage.mimetype || '',
    };
  }
  return null;
}

// ---------- warn system (in-memory, group -> user -> count) ----------
const warns = new Map(); // chatJid -> Map(userJid -> count)
function addWarn(chatJid, userJid) {
  let m = warns.get(chatJid);
  if (!m) { m = new Map(); warns.set(chatJid, m); }
  const n = (m.get(userJid) || 0) + 1;
  m.set(userJid, n);
  return n;
}
function clearWarn(chatJid, userJid) {
  const m = warns.get(chatJid);
  if (!m) return 0;
  const n = m.get(userJid) || 0;
  m.delete(userJid);
  if (!m.size) warns.delete(chatJid);
  return n;
}

// ---------- 8-ball answers ----------
const EIGHT_BALL = [
  'Bilkul haan! ✅', 'Haan, zaroor! 😊', 'Lagta to hai. 🙂', 'Mumkin hai. 🤔',
  'Shayad. 🤷', 'Abhi keh nahi sakta. ⏳', 'Dobara poochhein. 🔮', 'Mushkil lagta hai. 😕',
  'Bilkul nahi! ❌', 'Na hi samjho. 🙅', 'Aap ki qismat achhi hai! 🍀', 'Bilkul sahi waqt hai! ⭐',
];

// ---------- download-by-link commands (API contract wahi, .play wala) ----------

// Generic link download via yt-dlp (v4.4.0) — Facebook public videos aur
// TikTok ke liye; koi API/key nahi chahiye. VM se verify (2026-12-05):
// FB public video 3,858,106 B / 8s (360p merge, no login); TikTok is VM
// ke IP par "No video formats found" deta hai — Railway ke IP par alag
// natija ho sakta hai, is liye ye sirf ek rasta hai (TikWM/API bhi
// chalte hain). 16MB cap — bara video ho to null, caller honest jawab deta hai.
async function downloadLinkViaYtDlp(url) {
  const bin = findYtDlp();
  if (!bin) return null;
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'nzmd-link-'));
  const outFile = path.join(dir, 'media.mp4');
  try {
    const fmtArgs = FFMPEG
      ? ['--no-warnings', '--no-playlist', '--max-filesize', '15M',
        '-f', 'bestvideo[height<=360]+bestaudio/best[height<=360]/worst',
        '--ffmpeg-location', FFMPEG, '--merge-output-format', 'mp4',
        '-o', outFile, url]
      : ['--no-warnings', '--no-playlist', '--max-filesize', '15M',
        '-f', 'sd/best[height<=360][ext=mp4]/worst',
        '-o', outFile, url];
    const r = await runYtDlp(fmtArgs, 120000);
    if (!r || !fs.existsSync(outFile)) return null;
    const buf = fs.readFileSync(outFile);
    if (!buf || !buf.length || buf.length > MAX_MEDIA_BYTES - 1024 * 1024) return null;
    return { buffer: buf, mimetype: 'video/mp4', ext: '.mp4' };
  } catch {
    return null;
  } finally {
    try { fs.rmSync(dir, { recursive: true, force: true }); } catch { /* ignore */ }
  }
}

async function downloadByLink(ctx, link, kind) {
  const { sock, msg, env } = ctx;
  const replyJid = msg.key.remoteJid;
  if (!link || !isUrl(link)) {
    return `Sahi link dein: .${kind} https://...`;
  }
  const fwd = await channelForwardCtx(ctx);

  // TikTok: free no-key TikWM API (koi key nahi chahiye).
  if (kind === 'tiktok') {
    try {
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), 25000);
      let res;
      try {
        res = await fetch('https://www.tikwm.com/api/?url=' + encodeURIComponent(link), {
          signal: ctrl.signal,
          headers: { 'User-Agent': 'NAWAB-ZADA-MD/4.0' },
        });
      } finally {
        clearTimeout(timer);
      }
      const data = await res.json().catch(() => null);
      const play = data?.data?.play;
      if (data && data.code === 0 && play) {
        const buf = await fetchMediaBuffer(play, 16 * 1024 * 1024);
        if (buf) {
          await sock.sendMessage(replyJid, withFwd({ video: buf, caption: mediaCaption('🎬 TikTok download', link), mimetype: 'video/mp4' }, fwd), { quoted: msg });
          return '📥 TikTok download — bhej diya!';
        }
      }
    } catch { /* API / honest message par gir jata hai */ }
  }

  // yt-dlp rasta (v4.4.0) — FB ke liye PEHLA rasta (public video, no login,
  // VM se verify), TikTok ke liye TikWM ke BAAD (TikWM quota khatam ho to
  // ye backup hai). Fail ho to neeche API/clean message par gir jata hai.
  if (kind === 'fb' || kind === 'tiktok') {
    const media = await downloadLinkViaYtDlp(link);
    if (media) {
      try {
        await sock.sendMessage(replyJid, withFwd({ video: media.buffer, caption: mediaCaption(`🎬 ${kind === 'fb' ? 'Facebook' : 'TikTok'} download`, link), mimetype: 'video/mp4' }, fwd), { quoted: msg });
        return `📥 ${kind === 'fb' ? 'Facebook' : 'TikTok'} download — bhej diya!`;
      } catch (err) {
        console.error('[downloadByLink] yt-dlp send failed:', err.message);
      }
    }
  }

  // Spotify: link se gaane ka naam (oEmbed, free no-key), phir YouTube se audio.
  if (kind === 'spotify') {
    try {
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), 20000);
      let res;
      try {
        res = await fetch('https://open.spotify.com/oembed?url=' + encodeURIComponent(link), {
          signal: ctrl.signal,
          headers: { 'User-Agent': 'NAWAB-ZADA-MD/4.0' },
        });
      } finally {
        clearTimeout(timer);
      }
      const data = await res.json().catch(() => null);
      if (data && data.title) {
        const found = await searchYouTube(data.title);
        if (found) {
          const media = await downloadYouTube(found.url, false);
          if (media) {
            await sock.sendMessage(replyJid, withFwd({ audio: media.buffer, mimetype: media.mimetype || 'audio/mpeg', fileName: found.title.slice(0, 60) + (media.ext || '.mp3'), caption: mediaCaption(`🎵 ${found.title}`, '') }, fwd), { quoted: msg });
            return `🎵 *${found.title}* — bhej diya!`;
          }
        }
      }
    } catch { /* API / honest message par gir jata hai */ }
  }

  const api = (env.DOWNLOADER_API_URL || '').trim();
  if (!api) {
    return 'Is link ka media downloader API ke baghair nahi mil sakta — API abhi set nahi hai.';
  }
  const urls = await callDownloaderApi(api, link);
  const mediaUrl = urls?.videoUrl || urls?.audioUrl || urls?.anyUrl;
  if (!mediaUrl) {
    return `Downloader API se is link ka media nahi mila. Link dobara check karke try karein.`;
  }
  const buf = await fetchMediaBuffer(mediaUrl, 16 * 1024 * 1024);
  if (!buf) return `Media download nahi ho saka (file badi ya link kharab).`;
  try {
    if (urls.videoUrl) {
      await sock.sendMessage(replyJid, withFwd({ video: buf, caption: mediaCaption(`🎬 ${kind} download`, link), mimetype: 'video/mp4' }, fwd), { quoted: msg });
    } else if (urls.audioUrl) {
      await sock.sendMessage(replyJid, withFwd({ audio: buf, mimetype: 'audio/mpeg', fileName: `${kind}.mp3`, caption: mediaCaption(`🎵 ${kind} download`, link) }, fwd), { quoted: msg });
    } else {
      await sock.sendMessage(replyJid, withFwd({ document: buf, fileName: `${kind}-download`, mimetype: 'application/octet-stream', caption: mediaCaption(`📥 ${kind} download`, link) }, fwd), { quoted: msg });
    }
    return `📥 ${kind} download — bhej diya!`;
  } catch (err) {
    console.error('[downloadByLink] send failed:', err.message);
    return `Media bhejte waqt error aaya.`;
  }
}

/**
 * Handle one command.
 * @param {object} ctx - { sock, msg, command, args, rawArgs, sender, isGroup, env, settings, sessionNumber, startedAt, updateSettings, downloadMedia }
 * @returns {Promise<string|null>} text to send back, or null if already handled.
 */
async function handleCommand(ctx) {
  const { sock, msg, command, args, rawArgs, sender, env } = ctx;
  const replyJid = msg.key.remoteJid;
  // Channel-forward context (task 3) — ek dafa resolve (cached),
  // har media send me use hota hai.
  const fwd = await channelForwardCtx(ctx);

  // --- settings toggle helper (owner only) ---
  function toggleSetting(key, arg) {
    const cur = ctx.settings?.[key];
    let next;
    if (arg === 'on') next = true;
    else if (arg === 'off') next = false;
    else return cur; // bina arg ke kabhi toggle nahi — sirf report (2026-12-04: bare `.autoread` chup chaap ON kar deta tha)
    const saved = ctx.updateSettings ? ctx.updateSettings({ [key]: next }) : null;
    return saved ? saved[key] : next;
  }

  function needOwner() {
    return isOwner(ctx) ? null : 'Ye command sirf owner use kar sakta hai.';
  }

  switch (command) {
    // ---------- MAIN ----------
    case 'menu':
    case 'help':
      // Pehle logo image (channel-forwarded), phir menu text — .list jaisa.
      await sendLogoImage(ctx, buildLogoCaption(ctx));
      return buildMenu(ctx);

    case 'list': {
      // Channel post wali sharing: poster + caption, phir poora boxed menu.
      await sendLogoImage(ctx, buildListCaption(ctx));
      return buildMenu(ctx);
    }

    case 'save': {
      // v4.7.0: status/media saver — photo/video/audio par reply karke
      // .save likhein, bot file bana kar bhej dega (save ho jayegi).
      const ci = msg.message?.extendedTextMessage?.contextInfo;
      const { inner, type } = unwrapViewOnce(ci?.quotedMessage);
      if (!type) return 'Photo, video ya voice par reply karke .save likhein — file bana kar bhej dunga.';
      try {
        const wrapper = {
          key: { remoteJid: replyJid, id: ci.stanzaId || '', fromMe: false, participant: ci.participant },
          message: inner,
        };
        const buf = await ctx.downloadMedia(wrapper);
        const ext = type === 'image' ? 'jpg' : type === 'video' ? 'mp4' : 'ogg';
        const mime = type === 'image' ? 'image/jpeg' : type === 'video' ? 'video/mp4' : 'audio/ogg';
        await sock.sendMessage(replyJid, withFwd({
          document: buf,
          mimetype: mime,
          fileName: `NAWAB-ZADA-MD-${Date.now()}.${ext}`,
          caption: '✅ Save kar lein! 🤖 *NAWAB ZADA MD*',
        }, fwd), { quoted: msg });
        return null;
      } catch (err) {
        return 'Save nahi ho saka — dobara try karein.';
      }
    }

    case 'shayari': {
      const pool = [
        'Dil ki baat labon par laana mushkil hai,\nMohabbat ko lafzon mein samjhana mushkil hai.',
        'Waqt ne sikhaya hai har zakhm bhar jata hai,\nBas yaadon ka nishaan reh jata hai.',
        'Chand ko dekh kar tera chehra yaad aata hai,\nHar sitara teri muskurahat lagta hai.',
        'Zindagi mein kuch log aise milte hain,\nJo dil mein utar kar kabhi nahi nikalte.',
        'Mohabbat mein haar kar bhi jeet jate hain log,\nJo dil se chahte hain woh kabhi nahi haarte.',
        'Teri yaad aayi to laga jaise hawa chali,\nKhamosh raaton mein bhi roshni si mili.',
        'Dosti woh nahi jo duniya ko dikhayi jaye,\nDosti woh hai jo dil se nibhayi jaye.',
        'Har subah teri yaad se hoti hai,\nHar raat teri dua mein guzarti hai.',
      ];
      const s = pool[Math.floor(Math.random() * pool.length)];
      return `╭━━━〔 🌹 *SHAYARI* 〕━━━╮\n${s}\n— 🤖 *NAWAB ZADA MD*\n╰━━━━━━━━━━━━━━━━━━━━━━╯`;
    }

    case 'love': {
      const target = (args.join(' ') || '').trim() || 'kisi khaas';
      const pct = 70 + Math.floor(Math.random() * 31);
      const hearts = '❤️'.repeat(Math.max(1, Math.round(pct / 20)));
      return `╭━━━〔 💘 *LOVE CHECK* 〕━━━╮\n${target} ke saath mohabbat: *${pct}%* ${hearts}\n${pct >= 90 ? 'Wah! Ye to sachi mohabbat hai! 🔥' : pct >= 80 ? 'Bohat khoobsurat jodi hai! 😍' : 'Mohabbat barh rahi hai, koshish jaari rakhein! 💪'}\n— 🤖 *NAWAB ZADA MD*\n╰━━━━━━━━━━━━━━━━━━━━━━╯`;
    }


    case 'truth': {
      const pool = [
        'Aap ki zindagi ka sab se sharminda lamha kaun sa tha? 😳',
        'Kabhi kisi dost se jhoot bola hai? Kya tha woh jhoot? 🤥',
        'Aap ka pehla crush kaun tha? Naam batayein! 💘',
        'Phone mein sab se zyada kis ki chat kholte hain? 📱',
        'Kabhi bina wajah school/kaam se chhutti ki hai? 🏃',
        'Aap ki sab se buri aadat kya hai? 🙈',
        'Aakhri dafa kab roye thay aur kyun? 😢',
        'Agar ek din ke liye ameer ho jayein to pehle kya karenge? 💰',
        'Kis dost ko sab se zyada miss karte hain? 🥺',
        'Apni sab se bari galti batayein jo aaj bhi yaad hai. 😬',
        'Kabhi kisi ka message parh kar jawab nahi diya? Kis ka? 👀',
        'Aap ko sab se zyada gussa kab aata hai? 😡',
      ];
      const q = pool[Math.floor(Math.random() * pool.length)];
      return `╭━━━〔 🤔 *TRUTH* 〕━━━╮\n${q}\nSach sach jawab dein! 😄\n— 🤖 *NAWAB ZADA MD*\n╰━━━━━━━━━━━━━━━━━━━━━━╯`;
    }

    case 'dare': {
      const pool = [
        'Group mein apni sab se funny selfie bhejein! 📸',
        'Agla message ulta likh kar bhejein (har lafz ulta). 🔄',
        'Voice note mein ek gaana gaa kar bhejein, 10 second! 🎤',
        'Kisi ek dost ko tag karke uski tareef karein. 🌹',
        'Apna status ek ghante ke liye "Main haar gaya" laga dein. 😂',
        'Bina emoji ke 5 message bhejein, sirf text. 🚫',
        'Group ke kisi member ki nakal voice note mein karein. 🎭',
        'Apni gallery ki sab se purani photo bhejein. 🖼️',
        'Ek shayari khud bana kar bhejein, chahe tooti phooti ho. 🌹',
        'Agli 3 baaton mein har jumle ke aakhir mein "meow" likhein. 🐱',
        'Kisi dost ko call karke sirf "Assalam-o-Alaikum" keh kar kaat dein. 📞',
        'Apna naam group mein 10 minute ke liye badal dein. ✏️',
      ];
      const d = pool[Math.floor(Math.random() * pool.length)];
      return `╭━━━〔 🔥 *DARE* 〕━━━╮\n${d}\nHimmat hai to kar ke dikhayein! 💪\n— 🤖 *NAWAB ZADA MD*\n╰━━━━━━━━━━━━━━━━━━━━━━╯`;
    }

    case 'dp': {
      // Boss rule 2026-12-25: group me .dp = group ki DP; inbox me owner
      // bheje to saamne wale ki DP; koi aur bheje to owner ki DP.
      // Reply/mention ho to usi banday ki DP sab se pehle.
      let target = resolveTarget(ctx);
      if (!target) {
        if (ctx.isGroup) target = replyJid;
        else if (msg.key.fromMe) target = replyJid;
        else target = ctx.sessionNumber ? ctx.sessionNumber + '@s.whatsapp.net' : sender;
      }
      try {
        let url = null;
        try { url = await sock.profilePictureUrl(target, 'image'); } catch { /* preview try */ }
        if (!url) { try { url = await sock.profilePictureUrl(target, 'preview'); } catch { /* privacy */ } }
        if (!url) throw new Error('no dp');
        await sock.sendMessage(replyJid, withFwd({ image: { url }, caption: '🖼️ Profile photo — 🤖 *NAWAB ZADA MD*' }, fwd), { quoted: msg });
        return null;
      } catch {
        return 'Is number ki profile photo nahi mil saki — privacy lagi hui hai ya photo hai hi nahi. 🙈';
      }
    }

    case 'namaz': {
      const city = (rawArgs || '').trim() || 'Karachi';
      try {
        const r = await fetch(`https://api.aladhan.com/v1/timingsByCity?city=${encodeURIComponent(city)}&country=Pakistan&method=1`);
        const j = await r.json();
        const t = j?.data?.timings;
        if (!t) throw new Error('no timings');
        return `╭━━━〔 🕌 *NAMAZ AUQAAT* 〕━━━╮\n📍 ${city}\n🌅 Fajr: ${t.Fajr}\n☀️ Dhuhr: ${t.Dhuhr}\n🌤️ Asr: ${t.Asr}\n🌇 Maghrib: ${t.Maghrib}\n🌙 Isha: ${t.Isha}\n— 🤖 *NAWAB ZADA MD*\n╰━━━━━━━━━━━━━━━━━━━━━━╯`;
      } catch {
        return 'Namaz ke auqaat abhi nahi mil sake — thodi der baad dobara try karein. 🕌';
      }
    }

    case 'poster': {
      const pool = [
        'Subah ka salaam, dil ka chain mile,\nHar qadam par aap ko kamyabi mile. 🌅',
        'Mehnat karne walon ki kabhi haar nahi hoti,\nKoshish karne walon ki kabhi haar nahi hoti. 💪',
        'Waqt ki qadar karo, waqt tumhari qadar karega. ⏰',
        'Muskurahat sab se sasti dawa hai,\nRoz baanto, roz barhegi. 😊',
        'Sabr ka phal meetha hota hai,\nAllah sabr karne walon ke saath hai. 🤲',
        'Aaj ka din ek naya mauqa hai,\nKal ki fikar chhoro, aaj jee lo. 🌟',
      ];
      const s = pool[new Date().getDate() % pool.length];
      try {
        const fs2 = require('fs'); const path2 = require('path');
        const posterPath = path2.join(__dirname, 'channel-poster.webp');
        if (fs2.existsSync(posterPath)) {
          await sock.sendMessage(replyJid, withFwd({ image: fs2.readFileSync(posterPath), caption: `🌅 *Aaj ka poster*\n${s}\n— 🤖 *NAWAB ZADA MD*` }, fwd), { quoted: msg });
          return null;
        }
      } catch { /* text fallback */ }
      return `╭━━━〔 🌅 *AAJ KA POSTER* 〕━━━╮\n${s}\n— 🤖 *NAWAB ZADA MD*\n╰━━━━━━━━━━━━━━━━━━━━━━╯`;
    }

    case 'bot': {
      // v4.7.0 Boss order: .bot likho to bot lagane ki link mile —
      // stylish, channel se forwarded.
      const name = botDisplayName(ctx).toUpperCase();
      return (
        `╭━━━〔 🤖 *${name}* 🤖 〕━━━╮\n` +
        `Mere number par ye auto WhatsApp bot laga hua hai — aap bhi apne number par bilkul FREE laga sakte hain! 🔥\n\n` +
        `🔑 *Bot lagane ke liye link:*\n${PAIRING_URL}\n\n` +
        `Number likhein, code lein, WhatsApp me daal dein — bot chalu! ✅\n\n` +
        `📢 *Channel follow karein:*\n${CHANNEL_LINK}\n` +
        `╰━━━━━━━━━━━━━━━━━━━━━━╯`
      );
    }

    case 'ping': {
      // v4.6.0 ADEEL-MD style (Boss screenshot 2026-12-18): EK hi fancy
      // channel-forwarded message — "NAWAB ZADA MD 123ms 💨" + View
      // channel. Speed asal send roundtrip hai (ADEEL ki 0.1ms fake
      // hai, hamari asal). Pehle message bhejte hain, phir edit karke
      // speed likh dete hain — do message nahi jate.
      const start = Date.now();
      const name = botDisplayName(ctx).toUpperCase();
      // Boss 2026-12-25: .ping ke saath sender/group ka chhota logo (DP)
      // bhi aaye — externalAdReply thumbnail. Privacy ho to baghair logo.
      let dpUrl = null;
      try { dpUrl = await sock.profilePictureUrl(ctx.isGroup ? replyJid : sender, 'image'); } catch { /* privacy */ }
      if (!dpUrl) { try { dpUrl = await sock.profilePictureUrl(ctx.isGroup ? replyJid : sender, 'preview'); } catch { /* privacy */ } }
      // WhatsApp chhota logo tab dikhata hai jab photo ke asal bytes
      // (jpegThumbnail) saath hon — sirf link se aksar nahi dikhta.
      let dpThumb = null;
      if (dpUrl) {
        try {
          const r = await fetch(dpUrl);
          if (r.ok) dpThumb = Buffer.from(await r.arrayBuffer());
        } catch { /* link wala tareeqa reh jayega */ }
      }
      // Edit karne se logo gayab ho jata hai (Boss test 2026-12-25) —
      // is liye EK hi message, speed pehle naap kar seedha final bhejein.
      const ms = Date.now() - start;
      const pingPayload = { text: `⚡ *${name}* ${ms}ms 💨\n✅ Bot online hai — .menu likhein` };
      if (dpUrl) {
        pingPayload.contextInfo = {
          ...(fwd || {}),
          externalAdReply: {
            title: name, body: 'Speed test', thumbnailUrl: dpUrl,
            ...(dpThumb ? { jpegThumbnail: dpThumb } : {}),
            mediaType: 1, renderLargerThumbnail: false,
            sourceUrl: 'https://whatsapp.com/channel/0029VbAkDY78fewkogz8ci0Y',
          },
        };
      }
      await sock.sendMessage(
        replyJid,
        dpUrl ? pingPayload : withFwd(pingPayload, fwd),
        { quoted: msg }
      );
      return null;
    }

    case 'ping2': {
      const start = Date.now();
      const name = botDisplayName(ctx).toUpperCase();
      const sent = await sock.sendMessage(
        replyJid,
        withFwd({ text: `⚡ *${name}* — ping...` }, fwd),
        { quoted: msg }
      );
      const ms = Date.now() - start;
      const finalText = `⚡ *${name}* ${ms}ms 💨\n⏱️ Uptime: ${formatUptime(Date.now() - (ctx.startedAt || Date.now()))}\n✅ Bot online hai — .menu likhein`;
      try {
        if (sent?.key) await sock.sendMessage(replyJid, { text: finalText, edit: sent.key });
        else throw new Error('sent key nahi mili');
      } catch {
        return finalText;
      }
      return null;
    }

    case 'uptime':
      return `⏱️ *${BOT_NAME} uptime:*\n${formatUptime(Date.now() - (ctx.startedAt || Date.now()))}`;

    case 'time': {
      const now = new Date();
      const date = now.toLocaleDateString('en-GB', { timeZone: 'Asia/Karachi', weekday: 'long', day: '2-digit', month: 'long', year: 'numeric' });
      const time = now.toLocaleTimeString('en-GB', { timeZone: 'Asia/Karachi', hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: true });
      return `🕐 *Aaj:* ${date}\n⏰ *Time (PKT):* ${time}`;
    }

    case 'id':
      return `🆔 *Chat:* ${replyJid}\n👤 *Aap:* ${sender}`;

    case 'owner': {
      // Pehle user ka apna ownerNumber (settings page), phir env, phir
      // paired number — user ko Railway me kuch set nahi karna padta.
      const owner = (ctx.settings?.ownerNumber || env.OWNER_NUMBER || ctx.sessionNumber || '').replace(/\D/g, '');
      if (!owner) return 'Owner ka number abhi set nahi hai.';
      return `👑 *${ownerDisplayName(ctx)}*\n📱 Owner: wa.me/${owner}`;
    }

    case 'pair': {
      return (
        `🔗 *Bot pair karne ke liye:*\n${PAIRING_URL}\n\n` +
        `1. Link kholein, apna WhatsApp number likhein aur code banayein\n` +
        `2. WhatsApp > Settings > Linked Devices > Link a Device > Link with phone number instead\n` +
        `3. Code type karein — pair ho jayega, phir .menu likhein\n\n` +
        `⚠️ Sirf TEST number se pair karein — main number kabhi na lagayein.`
      );
    }

    case 'alive': {
      const ms = Date.now() - (ctx.startedAt || Date.now());
      // yt-dlp diagnostic — ek chhoti line, koi technical jargon nahi.
      let dlLine = '📥 yt-dlp: —';
      try {
        const dl = await getYtDlpStatus();
        dlLine = !dl.present
          ? '📥 yt-dlp: ❌ binary nahi mili'
          : !dl.executable
            ? '📥 yt-dlp: ❌ binary chal nahi rahi'
            : `📥 yt-dlp: ✅ v${dl.version || '?'}`;
      } catch { /* diagnostic fail ho to alive phir bhi chale */ }
      return (
        `🤖 *${botDisplayName(ctx)}* — Online ✅\n` +
        `👤 Owner: ${ownerDisplayName(ctx)}\n` +
        `⏱️ Uptime: ${formatUptime(ms)}\n` +
        `📊 Commands: ${COMMANDS.length}\n` +
        `🛡️ Mode: ${ctx.settings?.mode || 'public'}\n` +
        `🏷️ Version: ${VERSION}\n` +
        dlLine
      );
    }

    case 'profile': {
      const owner = (env.OWNER_NUMBER || ctx.sessionNumber || '').replace(/\D/g, '');
      return (
        `👑 *Owner Profile*\n` +
        `🤖 Bot: ${botDisplayName(ctx)} v${VERSION}\n` +
        `👤 Owner naam: ${ownerDisplayName(ctx)}\n` +
        `📱 Owner: ${owner ? 'wa.me/' + owner : 'set nahi hai'}\n` +
        `🛡️ Mode: ${ctx.settings?.mode || 'public'}\n` +
        `📊 Commands: ${COMMANDS.length}`
      );
    }

    case 'commands': {
      const kw = (rawArgs || '').toLowerCase().trim();
      if (!kw) return 'Keyword bhi likhein: .commands play';
      const hits = COMMANDS.filter((c) => c.cmd.includes(kw) || c.desc.toLowerCase().includes(kw) || c.cat.toLowerCase().includes(kw));
      if (!hits.length) return `"${rawArgs}" se koi command nahi mili. .menu likh kar poori list dekhein.`;
      const pfx = ctx.settings?.prefix || PREFIX;
      return `🔍 *Commands — "${rawArgs}" (${hits.length}):*\n` + hits.map((c) => `• ${pfx}${c.cmd} — ${c.desc}`).join('\n');
    }

    // ---------- AI (ek hi backend, sirf aliases) ----------
    case 'ai':
    case 'gpt':
    case 'gemini':
    case 'chatgpt':
    case 'deepseek':
    case 'study': {
      if (!rawArgs) return `Sawal bhi likhein: .${command} aap kaun hain?`;
      // .study: study-tutor instruction — seedha, step by step, usi
      // zubaan me jis me sawal hai; jo nahi pata, saaf keh de — guess nahi.
      const prompt = command === 'study'
        ? `You are a patient study tutor. Answer the question below simply and step by step, in the SAME language the question is written in (Urdu, Roman Urdu, or English). Give the correct answer with a short explanation. If you do not know the answer, say clearly that you do not know — never guess or invent facts.\n\nQuestion: ${rawArgs}`
        : rawArgs;
      const res = await askAI(ctx, prompt);
      if (res.ok) return res.text;
      // Free AI backend bhi fail ho to imaandari se batayein — kabhi
      // fake jawab nahi. (Key lagi ho to key wala backend pehle try
      // hota hai, phir free backend.)
      return command === 'study'
        ? 'Study AI se jawab nahi mila — AI service abhi busy hai. Thodi der baad dobara try karein.'
        : 'AI se jawab nahi mila — AI service abhi busy hai. Thodi der baad dobara try karein.';
    }

    // ---------- AI image (Pollinations, free no-key) ----------
    case 'imagine':
    case 'flux': {
      if (!rawArgs) return `Tasveer ka prompt bhi likhein: .${command} ek sundar phoolon wala bagh, shaam ka waqt`;
      const img = await generateImage(rawArgs);
      if (!img) return 'Tasveer nahi ban saki — image service abhi reachable nahi hai. Thodi der baad dobara try karein.';
      try {
        const fwdImg = await channelForwardCtx(ctx);
        await sock.sendMessage(
          replyJid,
          withFwd({ image: img, caption: fwdImg ? `🎨 ${rawArgs}` : `🎨 ${rawArgs}${CHANNEL_FOOTER}` }, fwdImg),
          { quoted: msg }
        );
        return null;
      } catch (err) {
        console.error('[imagine] send failed:', err.message);
        return 'Tasveer bhejte waqt error aaya. Dobara try karein.';
      }
    }

    // ---------- DOWNLOAD ----------
    case 'play':
    case 'song':
      return playMedia(ctx, false);

    case 'playv':
    case 'video':
      return playMedia(ctx, true);

    case 'gdrive': {
      // Boss 2026-12-26: .gdrive <link> — Drive video full quality
      // download karke document ki tarah bhejta hai (bari file chalti hai)
      const link = (rawArgs || '').trim();
      const m = link.match(/\/file\/d\/([\w-]+)/) || link.match(/[?&]id=([\w-]+)/);
      if (!m) return 'Google Drive video ka link dein: .gdrive https://drive.google.com/file/d/.../view';
      try {
        await sock.sendMessage(replyJid, { text: '⏳ Drive se video download ho rahi hai, thoda intezar karein...' }, { quoted: msg });
        const dl = `https://drive.usercontent.google.com/download?id=${m[1]}&export=download&confirm=t`;
        const r = await fetch(dl, { redirect: 'follow' });
        if (!r.ok) return 'Drive se download nahi hui. Link public (anyone with link) karein aur dobara try karein.';
        const buf = Buffer.from(await r.arrayBuffer());
        if (buf.length < 10000 || buf.slice(0, 15).toString().includes('<!DOCTYPE')) {
          return 'Drive se video nahi mili. Link ko public (anyone with the link) karke dobara try karein.';
        }
        const cd = r.headers.get('content-disposition') || '';
        const nameM = cd.match(/filename="?([^";]+)"?/);
        const fileName = nameM ? decodeURIComponent(nameM[1]) : 'video.mp4';
        const fwdCtx = await channelForwardCtx(ctx);
        await sock.sendMessage(replyJid, withFwd({
          document: buf, mimetype: 'video/mp4', fileName,
          caption: `🎬 ${fileName} (${(buf.length/1048576).toFixed(1)} MB)`,
        }, fwdCtx), { quoted: msg });
        return null;
      } catch (err) {
        console.error('[gdrive]', err.message);
        return 'Drive download mein masla aaya. Dobara try karein.';
      }
    }

    case 'tiktok':
      return downloadByLink(ctx, args[0], 'tiktok');

    case 'fb':
      return downloadByLink(ctx, args[0], 'fb');

    case 'igdl':
      return downloadByLink(ctx, args[0], 'igdl');

    case 'spotify':
      return downloadByLink(ctx, args[0], 'spotify');

    case 'apk': {
      const name = rawArgs;
      if (!name) return 'APK ka naam bhi likhein: .apk whatsapp';
      const api = (env.DOWNLOADER_API_URL || '').trim();
      if (!api) {
        return 'APK download ke liye downloader API chahiye — abhi set nahi hai.';
      }
      const playUrl = 'https://play.google.com/store/search?q=' + encodeURIComponent(name) + '&c=apps';
      const urls = await callDownloaderApi(api, playUrl);
      const mediaUrl = urls?.anyUrl || urls?.videoUrl || urls?.audioUrl;
      if (!mediaUrl) {
        return `"${name}" APK downloader API se nahi mila. Naam dobara likh kar try karein.`;
      }
      const buf = await fetchMediaBuffer(mediaUrl, 16 * 1024 * 1024);
      if (!buf) return `APK download nahi ho saka (file badi ya link kharab).`;
      try {
        await sock.sendMessage(replyJid, withFwd({ document: buf, fileName: name.replace(/\s+/g, '_').slice(0, 50) + '.apk', mimetype: 'application/vnd.android.package-archive', caption: mediaCaption(`📦 ${name} APK`, playUrl) }, fwd), { quoted: msg });
        return `📦 *${name}* APK — bhej diya!`;
      } catch (err) {
        console.error('[apk] send failed:', err.message);
        return `APK bhejte waqt error aaya.`;
      }
    }

    case 'movie': {
      const name = rawArgs;
      if (!name) return 'Movie ka naam bhi likhein: .movie pathaan';
      const found = await searchYouTube(name + ' full movie');
      if (!found) return `"${name}" movie YouTube par nahi mili. Naam dobara likh kar try karein.`;
      const failReply =
        `🎬 *${found.title}*\n\n` +
        `Poori movie WhatsApp par nahi bhej sakte — file 16 MB se badi hoti hai. Koi chhota clip ya gaana try karein (.playv / .play).`;
      const api = (env.DOWNLOADER_API_URL || '').trim();
      if (api) {
        const urls = await callDownloaderApi(api, found.url);
        const mediaUrl = urls?.videoUrl || urls?.anyUrl;
        if (mediaUrl) {
          const buf = await fetchMediaBuffer(mediaUrl, 16 * 1024 * 1024);
          if (buf) {
            try {
              await sock.sendMessage(replyJid, withFwd({ video: buf, caption: mediaCaption(`🎬 ${found.title}`, ''), mimetype: 'video/mp4' }, fwd), { quoted: msg });
              return `🎬 *${found.title}* — bhej diya!`;
            } catch (err) {
              console.error('[movie] send failed:', err.message);
              return failReply;
            }
          }
        }
      }
      // Built-in YouTube downloader (koi API nahi chahiye).
      const media = await downloadYouTube(found.url, true);
      if (!media) return failReply;
      try {
        await sock.sendMessage(replyJid, withFwd({ video: media.buffer, caption: mediaCaption(`🎬 ${found.title}`, ''), mimetype: 'video/mp4' }, fwd), { quoted: msg });
        return `🎬 *${found.title}* — bhej diya!`;
      } catch (err) {
        console.error('[movie] send failed:', err.message);
        return failReply;
      }
    }

    case 'download': {
      const url = args[0];
      if (!url || !isUrl(url)) return 'Sahi link dein: .download https://...';
      const api = (env.DOWNLOADER_API_URL || '').trim();
      if (api) {
        const urls = await callDownloaderApi(api, url);
        const mediaUrl = urls?.videoUrl || urls?.audioUrl || urls?.anyUrl;
        if (mediaUrl) {
          const buf = await fetchMediaBuffer(mediaUrl, 16 * 1024 * 1024);
          if (buf) {
            try {
              if (urls.videoUrl) {
                await sock.sendMessage(replyJid, withFwd({ video: buf, caption: mediaCaption('📥 Download', url), mimetype: 'video/mp4' }, fwd), { quoted: msg });
              } else if (urls.audioUrl) {
                await sock.sendMessage(replyJid, withFwd({ audio: buf, mimetype: 'audio/mpeg', fileName: 'download.mp3', caption: mediaCaption('📥 Download', url) }, fwd), { quoted: msg });
              } else {
                await sock.sendMessage(replyJid, withFwd({ document: buf, fileName: 'download', mimetype: 'application/octet-stream', caption: mediaCaption('📥 Download', url) }, fwd), { quoted: msg });
              }
              return `📥 Download — bhej diya!`;
            } catch (err) {
              console.error('[download] send failed:', err.message);
              return `Media bhejte waqt error aaya.`;
            }
          }
        }
      }
      // YouTube link ho to built-in downloader try karein (koi API nahi chahiye).
      if (/youtu\.?be/.test(url)) {
        const media = await downloadYouTube(url, true);
        if (media) {
          try {
            await sock.sendMessage(replyJid, withFwd({ video: media.buffer, caption: mediaCaption('📥 Download', url), mimetype: 'video/mp4' }, fwd), { quoted: msg });
            return `📥 Download — bhej diya!`;
          } catch (err) {
            console.error('[download] send failed:', err.message);
            return `Media bhejte waqt error aaya.`;
          }
        }
        return `Download nahi ho saka (YouTube ne block kiya ya file 16 MB se badi hai). Link asal hai: ${url}`;
      }
      // Non-YouTube link + koi API nahi — imaandari se bataein (v4.5.0 audit:
      // purana message kehta tha "API se nahi mila" jab ke API set hi nahi thi).
      return `Is link ka media downloader API ke baghair nahi mil sakta — API abhi set nahi hai. YouTube links seedha chalte hain.`;
    }

    // ---------- AUDIO EFFECTS ----------
    case 'bass':
    case 'slow':
    case 'fast':
    case 'nightcore':
    case 'robot':
    case 'chipmunk':
    case 'reverse':
    case 'deep':
    case 'smooth': {
      if (!FFMPEG) {
        return 'Ye feature abhi kaam nahi kar raha — thodi der baad try karein.';
      }
      const src = getAudioSource(msg);
      if (!src) {
        return `Audio effect ke liye kisi audio/voice note par reply karke .${command} likhein.`;
      }
      let inputBuf;
      try {
        inputBuf = await ctx.downloadMedia(src.wrapper);
      } catch (err) {
        console.error('[audiofx] download failed:', err.message);
      }
      if (!inputBuf || !inputBuf.length || inputBuf.length > 16 * 1024 * 1024) {
        return 'Audio download nahi ho saka (file badi ya kharab). Dobara try karein.';
      }
      const out = await applyAudioEffect(inputBuf, extFromMimetype(src.mimetype), AUDIO_FILTERS[command]);
      if (!out) return 'Audio effect lagate waqt error aaya. Dobara try karein.';
      try {
        await sock.sendMessage(replyJid, withFwd({ audio: out, mimetype: 'audio/mpeg', fileName: `${command}.mp3`, caption: mediaCaption(`🎧 ${command} effect`, '') }, fwd), { quoted: msg });
        return `🎧 *${command}* effect — bhej diya!`;
      } catch (err) {
        console.error('[audiofx] send failed:', err.message);
        return 'Audio bhejte waqt error aaya.';
      }
    }

    case 'toptt':
    case 'tomp3': {
      if (!FFMPEG) {
        return 'Ye feature abhi kaam nahi kar raha — thodi der baad try karein.';
      }
      const src = getAudioSource(msg);
      if (!src) {
        return `Convert ke liye kisi audio/voice note par reply karke .${command} likhein.`;
      }
      let inputBuf;
      try {
        inputBuf = await ctx.downloadMedia(src.wrapper);
      } catch (err) {
        console.error('[audioconv] download failed:', err.message);
      }
      if (!inputBuf || !inputBuf.length || inputBuf.length > 16 * 1024 * 1024) {
        return 'Audio download nahi ho saka (file badi ya kharab). Dobara try karein.';
      }
      if (command === 'toptt') {
        const out = await convertAudio(inputBuf, extFromMimetype(src.mimetype), '.ogg');
        if (!out) return 'Voice note banate waqt error aaya. Dobara try karein.';
        try {
          await sock.sendMessage(replyJid, withFwd({ audio: out, mimetype: 'audio/ogg; codecs=opus', ptt: true }, fwd), { quoted: msg });
          return '🎙️ Voice note — bhej diya!';
        } catch (err) {
          console.error('[toptt] send failed:', err.message);
          return 'Voice note bhejte waqt error aaya.';
        }
      }
      const out = await convertAudio(inputBuf, extFromMimetype(src.mimetype), '.mp3');
      if (!out) return 'MP3 banate waqt error aaya. Dobara try karein.';
      try {
        await sock.sendMessage(replyJid, withFwd({ audio: out, mimetype: 'audio/mpeg', fileName: 'audio.mp3', caption: mediaCaption('🎵 MP3 audio', '') }, fwd), { quoted: msg });
        return '🎵 MP3 — bhej diya!';
      } catch (err) {
        console.error('[tomp3] send failed:', err.message);
        return 'MP3 bhejte waqt error aaya.';
      }
    }

    // ---------- GAMES (in-memory, ek game per chat) ----------
    case 'tictactoe': {
      const arg = (args[0] || '').toLowerCase();
      const key = replyJid;
      if (arg === 'stop') {
        if (!games.has(key) || games.get(key).type !== 'tictactoe') return 'Abhi koi tic-tac-toe game nahi chal raha. Shuru karein: .tictactoe';
        games.delete(key);
        return '🎮 Game khatam kar diya gaya.';
      }
      let game = games.get(key);
      if (!game || game.type !== 'tictactoe') {
        game = { type: 'tictactoe', board: Array(9).fill('') };
        games.set(key, game);
        return (
          `🎮 *Tic-Tac-Toe* — aap *X* hain, bot *O* hai.\n\n${renderBoard(game.board)}\n\n` +
          `Apni chaal likhein: .tictactoe 5`
        );
      }
      const cell = Number(arg);
      if (!arg || Number.isNaN(cell) || cell < 1 || cell > 9) {
        return `Chaal ke liye number likhein (1-9): .tictactoe 5\n\n${renderBoard(game.board)}`;
      }
      const idx = cell - 1;
      if (game.board[idx]) return `Ye khana (${cell}) pehle se bhara hai — koi aur number try karein.\n\n${renderBoard(game.board)}`;
      game.board[idx] = 'X';
      let winner = boardWinner(game.board);
      if (winner) {
        games.delete(key);
        return winner === 'draw'
          ? `🤝 *Draw!*\n\n${renderBoard(game.board)}`
          : `🎉 *Aap jeet gaye!*\n\n${renderBoard(game.board)}`;
      }
      const botIdx = botMove(game.board);
      game.board[botIdx] = 'O';
      winner = boardWinner(game.board);
      if (winner) {
        games.delete(key);
        return winner === 'draw'
          ? `🤝 *Draw!*\n\n${renderBoard(game.board)}`
          : `🤖 *Bot jeet gaya!*\n\n${renderBoard(game.board)}\n\nDobara khelein: .tictactoe`;
      }
      return `🎮 *Tic-Tac-Toe*\n\n${renderBoard(game.board)}\n\nApni chaal: .tictactoe <1-9>`;
    }

    case 'quiz': {
      const arg = (args[0] || '').toLowerCase();
      const key = replyJid;
      if (arg === 'stop') {
        if (!games.has(key) || games.get(key).type !== 'quiz') return 'Abhi koi quiz nahi chal raha. Shuru karein: .quiz';
        const g = games.get(key);
        games.delete(key);
        return `🏆 Quiz khatam — score tha ${g.score}/${g.asked}. Dobara: .quiz`;
      }
      let game = games.get(key);
      if (!game || game.type !== 'quiz') {
        const pool = [...QUIZ_POOL].sort(() => Math.random() - 0.5).slice(0, 5);
        game = { type: 'quiz', questions: pool, idx: 0, score: 0, asked: 0 };
        games.set(key, game);
        return quizQuestionText(game);
      }
      if (!arg) return quizQuestionText(game);
      const letter = arg.toUpperCase();
      const choice = ['A', 'B', 'C', 'D'].indexOf(letter);
      if (choice < 0) return 'Jawab A, B, C ya D me likhein: .quiz A';
      const q = game.questions[game.idx];
      const correct = choice === q.a;
      if (correct) game.score++;
      game.asked++;
      let out = correct
        ? `✅ *Sahi jawab!*`
        : `❌ *Ghalat!* Sahi jawab: ${'ABCD'[q.a]}) ${q.opts[q.a]}`;
      game.idx++;
      if (game.idx >= game.questions.length) {
        games.delete(key);
        out += `\n\n🏆 *Quiz khatam! Score: ${game.score}/5*`;
        return out;
      }
      return out + '\n\n' + quizQuestionText(game);
    }

    case '8ball': {
      if (!rawArgs) return 'Sawal bhi likhein: .8ball kya aaj barish hogi?';
      return `🎱 *Magic 8-Ball*\n❓ ${rawArgs}\n💬 ${EIGHT_BALL[Math.floor(Math.random() * EIGHT_BALL.length)]}`;
    }

    case 'coinflip': {
      return Math.random() < 0.5 ? '🪙 *Heads!* (chitt)' : '🪙 *Tails!* (patt)';
    }

    case 'dice': {
      return `🎲 *Dice: ${1 + Math.floor(Math.random() * 6)}*`;
    }

    case 'slots': {
      const syms = ['🍒', '🍋', '🔔', '⭐', '💎', '7️⃣'];
      const pick = () => syms[Math.floor(Math.random() * syms.length)];
      const a = pick(), b = pick(), c = pick();
      const win = a === b && b === c;
      return `🎰 *Slots*\n| ${a} | ${b} | ${c} |\n` + (win ? '🎉 *JACKPOT! Teenon ek jaise — aap jeet gaye!*' : 'Phir try karein: .slots');
    }

    case 'joke': {
      const data = await fetchJson('https://v2.jokeapi.dev/joke/Any?safe-mode&type=single');
      if (!data || data.error || !data.joke) return 'Joke nahi mil saka — joke service abhi reachable nahi hai. Baad me dobara try karein.';
      return `😂 *Joke:* ${data.joke}`;
    }

    case 'trivia': {
      const arg = (args[0] || '').toLowerCase();
      const key = replyJid;
      if (arg === 'stop') {
        if (!games.has(key) || games.get(key).type !== 'trivia') return 'Abhi koi trivia nahi chal raha. Shuru karein: .trivia';
        games.delete(key);
        return '🏆 Trivia khatam kar diya gaya.';
      }
      let game = games.get(key);
      if (!game || game.type !== 'trivia') {
        const q = QUIZ_POOL[Math.floor(Math.random() * QUIZ_POOL.length)];
        game = { type: 'trivia', questions: [q], idx: 0, score: 0, asked: 0 };
        games.set(key, game);
        return `❓ *Trivia (1 sawal):*\n${q.q}\n` + q.opts.map((o, i) => `${'ABCD'[i]}) ${o}`).join('\n') + `\n\nJawab likhein: .trivia A`;
      }
      if (!arg) return 'Jawab A, B, C ya D me likhein: .trivia A';
      const letter = arg.toUpperCase();
      const choice = ['A', 'B', 'C', 'D'].indexOf(letter);
      if (choice < 0) return 'Jawab A, B, C ya D me likhein: .trivia A';
      const q = game.questions[0];
      games.delete(key);
      return choice === q.a
        ? `✅ *Sahi jawab!* ${q.opts[q.a]}`
        : `❌ *Ghalat!* Sahi jawab: ${'ABCD'[q.a]}) ${q.opts[q.a]}`;
    }

    case 'rps': {
      const pick = (args[0] || '').toLowerCase();
      const map = { rock: '🪨 Rock', stone: '🪨 Rock', paper: '📄 Paper', scissors: '✂️ Scissors', scissor: '✂️ Scissors' };
      const key = Object.keys(map).find((k) => k === pick) || null;
      if (!key) return 'Khelein: .rps rock / .rps paper / .rps scissors';
      const mine = ['rock', 'paper', 'scissors'][Math.floor(Math.random() * 3)];
      const you = key === 'stone' ? 'rock' : key === 'scissor' ? 'scissors' : key;
      const beats = { rock: 'scissors', paper: 'rock', scissors: 'paper' };
      const result = you === mine ? '🤝 Barabar!' : beats[you] === mine ? '🎉 Aap jeet gaye!' : '😅 Bot jeet gaya!';
      return `✊✋✌️ *Rock–Paper–Scissors*\nAap: ${map[you]}\nBot: ${map[mine]}\n\n${result}`;
    }

    case 'guess': {
      const arg = (args[0] || '').toLowerCase();
      const key = replyJid;
      if (arg === 'stop') {
        if (!games.has(key) || games.get(key).type !== 'guess') return 'Abhi koi guess game nahi chal raha. Shuru karein: .guess';
        const g = games.get(key);
        games.delete(key);
        return `🎮 Game khatam — number tha *${g.target}*. Dobara: .guess`;
      }
      let game = games.get(key);
      if (!game || game.type !== 'guess') {
        game = { type: 'guess', target: 1 + Math.floor(Math.random() * 100), tries: 0 };
        games.set(key, game);
        return `🔢 *Number Guess* — maine 1 se 100 ke beech ek number socha hai.\nAndaza lagayein: .guess 50\n(10 koshishein — band karne ke liye: .guess stop)`;
      }
      const n = Number(arg);
      if (!arg || Number.isNaN(n) || n < 1 || n > 100) return 'Number 1-100 likhein: .guess 50';
      game.tries++;
      if (n === game.target) {
        games.delete(key);
        return `🎉 *Sahi! Number ${game.target} tha — ${game.tries} koshish me jeet gaye!*`;
      }
      if (game.tries >= 10) {
        games.delete(key);
        return `😅 *Koshishein khatam!* Number tha *${game.target}*. Dobara: .guess`;
      }
      return (n < game.target ? '📈 *Zyada hai!*' : '📉 *Kam hai!*') + ` (${game.tries}/10 koshishein)`;
    }

    case 'hangman': {
      const arg = (args[0] || '').toLowerCase();
      const key = replyJid;
      const show = (g) => {
        const word = g.word.split('').map((ch) => (g.guessed.has(ch) ? ch : '_')).join(' ');
        return `🎯 *Hangman* — ${word}\nGalat: ${[...g.wrong].join(', ') || 'koi nahi'} (${g.wrong.size}/6)\nHarf likhein: .hangman a`;
      };
      if (arg === 'stop') {
        if (!games.has(key) || games.get(key).type !== 'hangman') return 'Abhi koi hangman nahi chal raha. Shuru karein: .hangman';
        const g = games.get(key);
        games.delete(key);
        return `🎮 Game khatam — lafz tha *${g.word}*. Dobara: .hangman`;
      }
      let game = games.get(key);
      if (!game || game.type !== 'hangman') {
        const word = HANGMAN_WORDS[Math.floor(Math.random() * HANGMAN_WORDS.length)];
        game = { type: 'hangman', word, guessed: new Set(), wrong: new Set() };
        games.set(key, game);
        return `🎯 *Hangman* — lafz ${word.length} harf ka hai.\n` + show(game);
      }
      if (!arg || !/^[a-z]$/.test(arg)) return 'Sirf ek harf (a-z) likhein: .hangman a\n\n' + show(game);
      if (game.guessed.has(arg) || game.wrong.has(arg)) return `Ye harf pehle use ho chuka hai.\n\n${show(game)}`;
      if (game.word.includes(arg)) {
        game.guessed.add(arg);
        const done = game.word.split('').every((ch) => game.guessed.has(ch));
        if (done) {
          games.delete(key);
          return `🎉 *Jeet gaye! Lafz tha: ${game.word}*`;
        }
        return `✅ *Sahi harf!*\n\n${show(game)}`;
      }
      game.wrong.add(arg);
      if (game.wrong.size >= 6) {
        games.delete(key);
        return `😅 *Haar gaye!* Lafz tha *${game.word}*. Dobara: .hangman`;
      }
      return `❌ *Ghalat harf!*\n\n${show(game)}`;
    }

    case 'math': {
      const arg = (args[0] || '').toLowerCase();
      const key = replyJid;
      const mkQ = () => {
        const op = ['+', '-', '×'][Math.floor(Math.random() * 3)];
        let a, b, ans;
        if (op === '+') { a = 2 + Math.floor(Math.random() * 48); b = 2 + Math.floor(Math.random() * 48); ans = a + b; }
        else if (op === '-') { a = 10 + Math.floor(Math.random() * 40); b = 2 + Math.floor(Math.random() * (a - 1)); ans = a - b; }
        else { a = 2 + Math.floor(Math.random() * 11); b = 2 + Math.floor(Math.random() * 11); ans = a * b; }
        return { text: `${a} ${op} ${b}`, ans };
      };
      const qText = (g) => `🔢 *Hisaab Quiz* (${g.asked + 1}/5)\n\n${g.questions[g.idx].text} = ?\n\nJawab likhein: .math 42`;
      if (arg === 'stop') {
        if (!games.has(key) || games.get(key).type !== 'math') return 'Abhi koi math quiz nahi chal raha. Shuru karein: .math';
        const g = games.get(key);
        games.delete(key);
        return `🏆 Quiz khatam — score tha ${g.score}/${g.asked}. Dobara: .math`;
      }
      let game = games.get(key);
      if (!game || game.type !== 'math') {
        game = { type: 'math', questions: [mkQ(), mkQ(), mkQ(), mkQ(), mkQ()], idx: 0, score: 0, asked: 0 };
        games.set(key, game);
        return qText(game);
      }
      if (!arg) return qText(game);
      const n = Number(arg);
      if (Number.isNaN(n)) return 'Jawab number me likhein: .math 42';
      const q = game.questions[game.idx];
      const correct = n === q.ans;
      if (correct) game.score++;
      game.asked++;
      let out = correct ? '✅ *Sahi jawab!*' : `❌ *Ghalat!* Sahi jawab: ${q.ans}`;
      game.idx++;
      if (game.idx >= game.questions.length) {
        games.delete(key);
        out += `\n\n🏆 *Quiz khatam! Score: ${game.score}/5*`;
        return out;
      }
      return out + '\n\n' + qText(game);
    }

    // ---------- UTILITY ----------
    case 'sticker': {
      const quoted = msg.message?.extendedTextMessage?.contextInfo?.quotedMessage;
      const directImage = msg.message?.imageMessage;
      const directVideo = msg.message?.videoMessage;
      const target = quoted || null;
      const hasMedia = Boolean(directImage || directVideo || target?.imageMessage || target?.videoMessage);
      if (!hasMedia) {
        return 'Sticker ke liye kisi photo ya chhoti video par reply karke .sticker likhein.';
      }
      try {
        // Quoted media ho to uska wrapper banayein, warna apna message.
        let source = msg;
        if (target && (target.imageMessage || target.videoMessage)) {
          const ci = msg.message.extendedTextMessage.contextInfo;
          const key = target.imageMessage ? 'imageMessage' : 'videoMessage';
          source = {
            key: { remoteJid: replyJid, id: ci.stanzaId || '', fromMe: false, participant: ci.participant },
            message: { [key]: target[key] },
          };
        }
        const buffer = await ctx.downloadMedia(source);
        if (!buffer) return 'Media download nahi ho saka. Dobara try karein.';
        const isVideo = Boolean(directVideo || target?.videoMessage);
        await sock.sendMessage(
          replyJid,
          withFwd(isVideo ? { video: buffer, asSticker: true } : { image: buffer, asSticker: true }, fwd),
          { quoted: msg }
        );
        // Sticker par caption nahi lagti (WhatsApp ki limit) — channel
        // link uske foran baad wale text reply ke saath jata hai.
        return 'Sticker bhej diya! 🎨';
      } catch (err) {
        console.error('[sticker] failed:', err.message);
        return 'Sticker banane me error aaya. Dobara try karein.';
      }
    }

    case 'tourl': {
      const src = getMediaSource(msg);
      if (!src) {
        return 'Link ke liye kisi photo, video, audio ya file par reply karke .tourl likhein.';
      }
      let buf;
      try {
        buf = await ctx.downloadMedia(src.wrapper);
      } catch (err) {
        console.error('[tourl] download failed:', err.message);
      }
      if (!buf || !buf.length || buf.length > 16 * 1024 * 1024) {
        return 'Media download nahi ho saka (file badi ya kharab). Dobara try karein.';
      }
      const ext = mimeToExt(src.mimetype);
      const url = await uploadToUrl(buf, 'nawab-zada-md' + ext, src.mimetype);
      if (!url) {
        return 'Upload nahi ho saka — upload service (catbox/tmpfiles) abhi reachable nahi hai. Baad me dobara try karein.';
      }
      return `🔗 *Media link:*\n${url}`;
    }

    case 'weather': {
      const city = rawArgs;
      if (!city) return 'Sheher ka naam bhi likhein: .weather Lahore';
      const w = await fetchWeather(city);
      if (!w) {
        return `"${city}" ka mausam nahi mil saka — weather service abhi reachable nahi hai. Baad me dobara try karein.`;
      }
      return (
        `🌤️ *Mausam — ${w.place}*\n` +
        `🌡️ ${w.tempC}°C (mehsoos ${w.feelsC}°C)\n` +
        `☁️ ${w.desc}\n` +
        `💧 Humidity: ${w.humidity}%\n` +
        `💨 Hawa: ${w.wind} km/h`
      );
    }

    case 'iplookup':
    case 'ipinfo': {
      const ip = (rawArgs || '').trim();
      if (!ip) return 'IP bhi likhein: .iplookup 8.8.8.8';
      if (!isValidIp(ip)) return `"${ip}" sahi IP nahi hai. Misal: .iplookup 8.8.8.8`;
      const info = await fetchIpInfo(ip);
      if (!info) {
        return `"${ip}" ki maloomat nahi mil sakin — IP lookup service abhi reachable nahi hai. Baad me dobara try karein.`;
      }
      const place = [info.city, info.region, info.country].filter(Boolean).join(', ');
      return (
        `🌐 *IP Lookup — ${info.ip}*\n` +
        (place ? `📍 ${place}\n` : '') +
        (info.countryCode ? `🏳️ ${info.country} (${info.countryCode})\n` : '') +
        (info.zip ? `📮 ZIP: ${info.zip}\n` : '') +
        (info.timezone ? `🕐 Timezone: ${info.timezone}\n` : '') +
        (info.isp ? `🏢 ISP: ${info.isp}\n` : '') +
        (info.org && info.org !== info.isp ? `🏭 Org: ${info.org}\n` : '') +
        (info.asn ? `🔢 ${info.asn}\n` : '') +
        ((info.lat != null && info.lon != null) ? `🗺️ ${info.lat}, ${info.lon}` : '')
      ).trim();
    }

    case 'vv': {
      const ci = msg.message?.extendedTextMessage?.contextInfo;
      // v4.7.0 asal fix: pehle CACHE me asal view-once message dekhein
      // (index.js aate hi save kar leta hai) — quoted copy me download
      // wala hissa (url/directPath) hota hi nahi, is liye .vv hamesha
      // fail hota tha. Cache na mile to purana quoted wala tareeqa.
      const cached = ci?.stanzaId && typeof ctx.getCachedViewOnce === 'function'
        ? ctx.getCachedViewOnce(ci.stanzaId)
        : null;
      const source = cached
        ? unwrapViewOnce(cached.message)
        : unwrapViewOnce(ci?.quotedMessage);
      const { inner, type, sawViewOnce } = source;
      if (!type) {
        diag.lastVvAttempt = { at: new Date().toISOString(), result: 'no-media', sawViewOnce, cached: Boolean(cached) };
        return sawViewOnce
          ? 'Ye view-once media samajh nahi aaya.'
          : 'View-once photo/video/voice par reply karke .vv likhein.';
      }
      try {
        // v4.7.1: pehle cached buffer (aate hi download hua tha)
        let buf = cached?.buffer || null;
        if (!buf) {
          const wrapper = cached
            ? { key: cached.key, message: inner }
            : {
                key: { remoteJid: replyJid, id: ci.stanzaId || '', fromMe: false, participant: ci.participant },
                message: inner,
              };
          buf = await ctx.downloadMedia(wrapper);
        }
        if (!buf || !buf.length) {
          diag.lastVvAttempt = { at: new Date().toISOString(), result: 'download-fail', type, sawViewOnce };
          return 'View-once media download nahi ho saka — agar photo pehle khul chuki ho to dobara nahi khulti. Agli dafa .vv kholne se PEHLE use karein, ya .antiviewonce on kar lein.';
        }
        if (type === 'audio') {
          await sock.sendMessage(replyJid, withFwd({ audio: buf, mimetype: 'audio/ogg; codecs=opus' }, fwd), { quoted: msg });
        } else {
          await sock.sendMessage(replyJid, withFwd({ [type]: buf, caption: mediaCaption('👁️ View-once media', '') }, fwd), { quoted: msg });
        }
        diag.lastVvAttempt = { at: new Date().toISOString(), result: 'ok', type, sawViewOnce, bytes: buf.length };
        return '👁️ View-once media — khol diya!';
      } catch (err) {
        console.error('[vv] failed:', err.message);
        diag.lastVvAttempt = { at: new Date().toISOString(), result: 'error', type, sawViewOnce, cached: Boolean(cached), dlError: cached?.dlError || null, error: String(err.message || err).slice(0, 200) };
        return 'View-once media kholte waqt error aaya — agar photo pehle khul chuki ho to dobara nahi khulti. Agli dafa .vv kholne se PEHLE use karein, ya .antiviewonce on kar lein.';
      }
    }

    case 'toimg': {
      const isSticker = Boolean(msg.message?.stickerMessage || msg.message?.extendedTextMessage?.contextInfo?.quotedMessage?.stickerMessage);
      if (!isSticker) return 'Sticker par reply karke .toimg likhein.';
      const src = getMediaSource(msg);
      if (!src) return 'Sticker par reply karke .toimg likhein.';
      let buf;
      try { buf = await ctx.downloadMedia(src.wrapper); } catch (err) { console.error('[toimg] download failed:', err.message); }
      if (!buf || !buf.length) return 'Sticker download nahi ho saka. Dobara try karein.';
      try {
        await sock.sendMessage(replyJid, withFwd({ image: buf, caption: mediaCaption('🖼️ Sticker → photo', '') }, fwd), { quoted: msg });
        return null;
      } catch (err) {
        console.error('[toimg] send failed:', err.message);
        return 'Photo bhejte waqt error aaya.';
      }
    }

    case 'tts': {
      // Text → voice note (free Google Translate TTS, koi key nahi).
      // Urdu script khud pehchanta hai; .tts ur <text> / .tts en <text>
      // se language zabardasti bhi de sakte hain.
      if (!rawArgs) return 'Text bhi likhein: .tts Assalam-o-Alaikum, kaise hain aap?';
      let lang = null;
      let ttsText = rawArgs.trim();
      const langMatch = ttsText.match(/^(ur|en|hi|ar)\s+(.+)$/is);
      if (langMatch) { lang = langMatch[1].toLowerCase(); ttsText = langMatch[2].trim(); }
      if (!lang) lang = /[\u0600-\u06FF]/.test(ttsText) ? 'ur' : 'en';
      if (ttsText.length > 600) return 'Text bohat lamba hai — 600 harf se kam likhein.';
      // Google TTS ek dafa me ~200 harf leta hai — tukron me baant kar
      // har tukra alag download, phir jod dein (mp3 frames jud jate hain).
      const chunks = [];
      let rest = ttsText;
      while (rest.length > 180) {
        let cut = rest.lastIndexOf(' ', 180);
        if (cut < 60) cut = 180;
        chunks.push(rest.slice(0, cut).trim());
        rest = rest.slice(cut).trim();
      }
      if (rest) chunks.push(rest);
      const parts = [];
      for (const chunk of chunks) {
        const url = 'https://translate.google.com/translate_tts?ie=UTF-8&client=tw-ob&tl=' + lang + '&q=' + encodeURIComponent(chunk);
        const buf = await fetchMediaBuffer(url, 4 * 1024 * 1024);
        if (!buf || !buf.length) return 'Awaaz nahi ban saki — voice service abhi reachable nahi hai. Thodi der baad try karein.';
        parts.push(buf);
      }
      const mp3 = Buffer.concat(parts);
      // Voice note ke liye ogg/opus me badlein; ffmpeg na ho to mp3 hi
      // audio file ki tarah bhej dein (imaandari se, fake PTT nahi).
      const ogg = FFMPEG ? await convertAudio(mp3, '.mp3', '.ogg') : null;
      try {
        if (ogg && ogg.length) {
          await sock.sendMessage(replyJid, withFwd({ audio: ogg, mimetype: 'audio/ogg; codecs=opus', ptt: true }, fwd), { quoted: msg });
        } else {
          await sock.sendMessage(replyJid, withFwd({ audio: mp3, mimetype: 'audio/mpeg', fileName: 'tts.mp3' }, fwd), { quoted: msg });
        }
        return null;
      } catch (err) {
        console.error('[tts] send failed:', err.message);
        return 'Voice note bhejte waqt error aaya.';
      }
    }

    case 'qr': {
      if (!rawArgs) return 'Text ya link bhi likhein: .qr https://example.com';
      if (rawArgs.length > 500) return 'Text bohat lamba hai — 500 harf se kam likhein.';
      const url = 'https://api.qrserver.com/v1/create-qr-code/?size=512x512&margin=16&data=' + encodeURIComponent(rawArgs.trim());
      const buf = await fetchMediaBuffer(url, 2 * 1024 * 1024);
      if (!buf || !buf.length) return 'QR code nahi ban saka — service abhi reachable nahi hai. Thodi der baad try karein.';
      try {
        await sock.sendMessage(replyJid, withFwd({ image: buf, caption: mediaCaption('🔳 QR Code', '') }, fwd), { quoted: msg });
        return null;
      } catch (err) {
        console.error('[qr] send failed:', err.message);
        return 'QR code bhejte waqt error aaya.';
      }
    }

    case 'chreact': {
      // Channel post par react: .chreact <post link> <emoji>
      // Imaandari wali hadd: ek number ki ek post par EK hi reaction
      // rehti hai — zyada emoji likhein to aakhri wali lag jati hai,
      // count stack nahi hota (WhatsApp ka rule hai).
      const m = (rawArgs || '').match(/whatsapp\.com\/channel\/([A-Za-z0-9]+)\/(\d+)/);
      if (!m) return 'Channel post ka link aur emoji likhein: .chreact https://whatsapp.com/channel/xxxx/123 😍';
      const emojiText = (rawArgs || '').replace(m[0], '').trim();
      const emojis = emojiText.match(/\p{Extended_Pictographic}(?:\uFE0F|\u200D\p{Extended_Pictographic})*/gu) || [];
      const reaction = emojis.length ? emojis[emojis.length - 1] : '❤️';
      try {
        const meta = await sock.newsletterMetadata('invite', m[1]);
        if (!meta || !meta.id) return 'Channel nahi mila — link check karke dobara try karein.';
        await sock.newsletterReactMessage(meta.id, m[2], reaction);
        return `✅ Channel post par ${reaction} react lag gaya!`;
      } catch (err) {
        console.error('[chreact] failed:', err.message);
        return 'React nahi lag saka — post ka link check karein, ya channel follow karke dobara try karein.';
      }
    }

    case 'blur':
    case 'flip':
    case 'gray': {
      if (!FFMPEG) return 'Ye feature abhi kaam nahi kar raha — thodi der baad try karein.';
      const src = getImageSource(msg);
      if (!src) return 'Kisi photo par reply karke .' + command + ' likhein.';
      let buf;
      try { buf = await ctx.downloadMedia(src.wrapper); } catch (err) { console.error('[imgedit] download failed:', err.message); }
      if (!buf || !buf.length) return 'Photo download nahi ho saki. Dobara try karein.';
      const filter = command === 'blur' ? 'boxblur=10:2' : command === 'flip' ? 'hflip' : 'format=gray';
      const out = await applyImageFilter(buf, filter);
      if (!out) return 'Photo edit karte waqt error aaya. Dobara try karein.';
      try {
        await sock.sendMessage(replyJid, withFwd({ image: out, caption: mediaCaption(command === 'blur' ? '🌫️ Blur photo' : command === 'flip' ? '↔️ Flip photo' : '⬛⬜ Black & white photo', '') }, fwd), { quoted: msg });
        return null;
      } catch (err) {
        console.error('[imgedit] send failed:', err.message);
        return 'Photo bhejte waqt error aaya.';
      }
    }

    case 'wiki': {
      if (!rawArgs) return 'Topic bhi likhein: .wiki Lahore';
      const data = await fetchJson('https://en.wikipedia.org/api/rest_v1/page/summary/' + encodeURIComponent(rawArgs));
      if (!data || !data.extract) return `"${rawArgs}" Wikipedia par nahi mila. Topic dobara likh kar try karein.`;
      return `📖 *${data.title || rawArgs}*\n\n${String(data.extract).slice(0, 1200)}${data.content_urls?.desktop?.page ? '\n\n🔗 ' + data.content_urls.desktop.page : ''}`;
    }

    case 'currency': {
      const amt = Number(args[0]);
      const from = (args[1] || '').toUpperCase();
      const to = (args[2] || '').toUpperCase();
      if (!amt || !from || !to) return 'Sahi likhein: .currency 100 USD PKR';
      const data = await fetchJson('https://open.er-api.com/v6/latest/' + from);
      if (!data || data.result !== 'success' || !data.rates || typeof data.rates[to] !== 'number') {
        return 'Currency rate nahi mil saka — currency service abhi reachable nahi hai ya code ghalat hai.';
      }
      const converted = (amt * data.rates[to]).toFixed(2);
      return `💱 *${amt} ${from} = ${converted} ${to}*\n(1 ${from} = ${data.rates[to]} ${to})`;
    }

    case 'lyrics': {
      const parts = (rawArgs || '').split(/\s+-\s+/);
      let artist, title;
      if (parts.length >= 2) { artist = parts[0].trim(); title = parts.slice(1).join(' - ').trim(); }
      else {
        const words = (rawArgs || '').split(/\s+/);
        if (words.length < 2) return 'Sahi likhein: .lyrics coldplay - yellow';
        artist = words[0]; title = words.slice(1).join(' ');
      }
      const data = await fetchJson('https://api.lyrics.ovh/v1/' + encodeURIComponent(artist) + '/' + encodeURIComponent(title));
      if (!data || !data.lyrics) return `"${artist} - ${title}" ke bol nahi mile. Naam dobara likh kar try karein.`;
      return `🎵 *${artist} — ${title}*\n\n${String(data.lyrics).slice(0, 1500)}`;
    }

    case 'rmbg': {
      // Background remove — remove.bg API (key chahiye, env REMOVE_BG_API_KEY).
      // Key na ho to imaandari se bataein, kabhi fake "ho gaya" nahi.
      const src = getMediaSource(msg);
      if (!src) return 'Photo par reply karke .rmbg likhein.';
      const key = (env.REMOVE_BG_API_KEY || '').trim();
      if (!key) {
        return 'Background remove ke liye API key chahiye — server par REMOVE_BG_API_KEY set karein (remove.bg se free key milti hai).';
      }
      let buf;
      try { buf = await ctx.downloadMedia(src.wrapper); } catch (err) { console.error('[rmbg] download failed:', err.message); }
      if (!buf || !buf.length) return 'Photo download nahi ho saki. Dobara try karein.';
      try {
        const ctrl = new AbortController();
        const timer = setTimeout(() => ctrl.abort(), 60000);
        let res;
        try {
          const fd = new FormData();
          fd.append('image_file', new Blob([buf], { type: src.mimetype || 'image/jpeg' }), 'photo.jpg');
          fd.append('size', 'auto');
          res = await fetch('https://api.remove.bg/v1.0/removebg', {
            method: 'POST', signal: ctrl.signal,
            headers: { 'X-Api-Key': key },
            body: fd,
          });
        } finally { clearTimeout(timer); }
        if (res.status === 402) return 'Background remove ke credits khatam ho gaye (remove.bg free limit). Key dobara check karein.';
        if (!res.ok) return 'Background remove nahi ho saka (API error). Dobara try karein.';
        const out = Buffer.from(await res.arrayBuffer());
        if (!out.length) return 'Background remove nahi ho saka. Dobara try karein.';
        await sock.sendMessage(replyJid, withFwd({ image: out, caption: mediaCaption('🖼️ Background remove', '') }, fwd), { quoted: msg });
        return null;
      } catch (err) {
        console.error('[rmbg] failed:', err.message);
        return 'Background remove nahi ho saka. Dobara try karein.';
      }
    }

    // ---------- DAILY (free, koi key nahi) ----------
    case 'quran': {
      const arg = (args[0] || '').toLowerCase();
      if (!arg || arg === 'random') {
        const ayah = await quranRandomAyah();
        if (!ayah) return 'Quran API abhi reachable nahi hai — thodi der baad dobara try karein.';
        let out = `📖 *Quran — ${ayah.ref}*\n\n${ayah.arabic}`;
        if (ayah.urdu) out += `\n\n🇵🇰 *Tarjuma (Urdu):*\n${ayah.urdu}`;
        if (ayah.english) out += `\n\n🇬🇧 *Translation (English):*\n${ayah.english}`;
        return out;
      }
      const n = Number(arg);
      if (!Number.isInteger(n) || n < 1 || n > 114) {
        return 'Surah number 1-114 likhein: .quran 36\nYa random ayah ke liye: .quran random';
      }
      const s = await quranSurah(n);
      if (!s) return 'Quran API abhi reachable nahi hai — thodi der baad dobara try karein.';
      const show = s.ayahs.length <= 15 ? s.ayahs : s.ayahs.slice(0, 5);
      let out = `📖 *Surah ${s.englishName}* (${s.name})\n${s.translation} • ${s.total} ayahs • ${s.revelation}\n`;
      for (const a of show) {
        out += `\n*${a.n}.* ${a.arabic}`;
        if (a.urdu) out += `\n   ${a.urdu}`;
      }
      if (s.ayahs.length > 15) out += `\n\n…(poori surah lambi hai — pehli 5 ayahs dikhayi gayi hain)`;
      return out;
    }

    case 'hadith': {
      const h = HADITHS[Math.floor(Math.random() * HADITHS.length)];
      return `📜 *Hadith:*\n\n"${h.text}"\n\n— ${h.source}`;
    }

    case 'translate': {
      const lang = (args[0] || '').toLowerCase();
      const text = rawArgs.slice((args[0] || '').length).trim();
      if (!lang || !text) return 'Tareeqa: .translate ur hello\nLanguages: ur, en, ar, hi, pa, ps, fr, de, es, tr';
      if (!LANG_NAMES[lang]) return `Ye language support nahi hai: ${lang}\nLanguages: ur, en, ar, hi, pa, ps, fr, de, es, tr`;
      const out = await translateText(text, lang);
      if (!out) return 'Translate service abhi reachable nahi hai — thodi der baad dobara try karein.';
      return `🌐 *Tarjuma (${LANG_NAMES[lang]}):*\n${out}`;
    }

    case 'news': {
      const items = await fetchNews();
      if (!items) return 'News feed abhi reachable nahi hai — thodi der baad dobara try karein.';
      let out = `📰 *Top Headlines (BBC News):*\n`;
      items.forEach((it, i) => { out += `\n${i + 1}. ${it.title}\n   ${it.link}`; });
      return out;
    }

    // ---------- GROUP (admin only) ----------
    case 'kick':
    case 'promote':
    case 'demote':
    case 'add':
    case 'invite':
    case 'close':
    case 'open':
    case 'hidetag':
    case 'tagadmins':
    case 'leave':
    case 'out': {
      if (!ctx.isGroup) return 'Ye command sirf group me chalti hai.';
      // .leave / .out — SIRF owner (paired number / OWNER_NUMBER).
      // Koi group admin, koi member, koi aur number bot ko group se
      // nahi nikaal sakta (owner bug report 2026-12-04: bot khud hi
      // group chhor gaya tha — ab aisa kabhi nahi hoga).
      if (command === 'leave' || command === 'out') {
        if (!isRealOwner(ctx)) return 'Ye command sirf owner use kar sakta hai — bot sirf owner ke kehne par group chhorega.';
        try {
          await sock.sendMessage(replyJid, { text: 'Allah Hafiz! 👋 Bot group chhor raha hai.' }, { quoted: msg });
          await sock.groupLeave(replyJid);
        } catch (err) {
          console.error('[leave] failed:', err.message);
        }
        return null;
      }
      const meta = await groupMeta(sock, replyJid);
      if (!meta) return 'Group ki info nahi mil saki. Dobara try karein.';
      // Sender group admin ho ya owner — dono chalega.
      if (!partIsAdmin(meta, sender) && !isOwner(ctx)) return 'Sirf group admin ya owner ye command use kar sakta hai.';
      if (command === 'invite') {
        if (!botIsAdmin(meta, ctx.sessionNumber)) return 'Pehle bot ko group admin banao — tab invite link banega.';
        try {
          const code = await sock.groupInviteCode(replyJid);
          return `🔗 *Group invite link:*\nhttps://chat.whatsapp.com/${code}`;
        } catch (err) {
          console.error('[invite] failed:', err.message);
          return 'Invite link nahi ban saka — bot ko group admin banao, phir dobara try karein.';
        }
      }
      if (command === 'close' || command === 'open') {
        if (!botIsAdmin(meta, ctx.sessionNumber)) return 'Pehle bot ko group admin banao — tab group band/khol sakta hai.';
        try {
          await sock.groupSettingUpdate(replyJid, command === 'close' ? 'announcement' : 'not_announcement');
          return command === 'close'
            ? '🔒 Group band kar diya gaya — ab sirf admin likh sakte hain.'
            : '🔓 Group khol diya gaya — sab likh sakte hain.';
        } catch (err) {
          console.error('[groupsetting] failed:', err.message);
          return 'Group setting badalte waqt error aaya — bot ko group admin banao.';
        }
      }
      if (command === 'hidetag') {
        if (!rawArgs) return 'Text bhi likhein: .hidetag Assalam-o-Alaikum sab ko';
        const mentions = (meta.participants || []).map((p) => p.id);
        try {
          await sock.sendMessage(replyJid, { text: rawArgs, mentions }, { quoted: msg });
          return null;
        } catch (err) {
          console.error('[hidetag] failed:', err.message);
          return 'Hidetag nahi bhej saka. Dobara try karein.';
        }
      }
      if (command === 'tagadmins') {
        const admins = (meta.participants || []).filter((p) => p.admin === 'admin' || p.admin === 'superadmin');
        if (!admins.length) return 'Is group me koi admin nahi mila.';
        const text = '👑 *Group Admins:*\n' + admins.map((p) => '@' + jidDigits(p.id)).join(' ');
        try {
          await sock.sendMessage(replyJid, { text, mentions: admins.map((p) => p.id) }, { quoted: msg });
          return null;
        } catch (err) {
          console.error('[tagadmins] failed:', err.message);
          return 'Tag nahi bhej saka. Dobara try karein.';
        }
      }
      // kick / promote / demote / add — bot ko bhi admin hona chahiye.
      if (!botIsAdmin(meta, ctx.sessionNumber)) {
        return 'Pehle bot ko group admin banao — tab ye command chalegi.';
      }
      if (command === 'add') {
        const target = resolveTarget(ctx);
        if (!target) return 'Number bhi likhein: .add 923001234567';
        try {
          const res = await sock.groupParticipantsUpdate(replyJid, [target], 'add');
          const status = res?.[0]?.status;
          return status === '200' ? '✅ Member add kar diya gaya.' : 'Member add nahi ho saka (shayad usne privacy on ki hui hai — invite link bhej dein).';
        } catch (err) {
          console.error('[add] failed:', err.message);
          return 'Member add nahi ho saka. Dobara try karein.';
        }
      }
      const target = resolveTarget(ctx);
      if (!target) {
        return `Kis ko? Kisi ke message par reply karke, ya tag karke, ya number likh kar likhein: .${command} @user`;
      }
      // Bot khud ko ya owner ko koi kick nahi kar sakta.
      if (command === 'kick') {
        if (jidDigits(target) === jidDigits(ctx.sessionNumber)) return 'Bot khud ko group se nikaal nahi sakta.';
        if (isOwner({ ...ctx, sender: target })) return 'Owner ko group se nikaal nahi sakte.';
      }
      const action = command === 'kick' ? 'remove' : command;
      try {
        await sock.groupParticipantsUpdate(replyJid, [target], action);
        const label = command === 'kick' ? 'nikaal diya gaya' : command === 'promote' ? 'admin bana diya gaya' : 'admin se hata diya gaya';
        return `✅ @${jidDigits(target)} ko ${label}.`;
      } catch (err) {
        console.error(`[${command}] failed:`, err.message);
        return 'Ye kaam nahi ho saka — bot ko group admin banao aur dobara try karein.';
      }
    }

    case 'members': {
      if (!ctx.isGroup) return 'Ye command sirf group me chalti hai.';
      const meta = await groupMeta(sock, replyJid);
      if (!meta) return 'Group ki info nahi mil saki. Dobara try karein.';
      const parts = meta.participants || [];
      const lines = [`👥 *Group Members (${parts.length}):*`];
      parts.forEach((p, i) => {
        const num = jidDigits(p.id);
        const nm = (p.notify || '').replace(/[\r\n]/g, ' ').trim().slice(0, 40);
        const isAdmin = p.admin === 'admin' || p.admin === 'superadmin';
        lines.push(`${i + 1}. ${nm ? nm + ' — ' : ''}${num}${isAdmin ? ' 👑' : ''}`);
      });
      return lines.join('\n');
    }

    case 'groupinfo': {
      if (!ctx.isGroup) return 'Ye command sirf group me chalti hai.';
      const meta = await groupMeta(sock, replyJid);
      if (!meta) return 'Group ki info nahi mil saki. Dobara try karein.';
      const parts = meta.participants || [];
      const admins = parts.filter((p) => p.admin === 'admin' || p.admin === 'superadmin');
      const created = meta.creation
        ? new Date(meta.creation * 1000).toLocaleString('en-GB', { timeZone: 'Asia/Karachi', day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })
        : '—';
      const lines = [
        `╭━━━〔 ℹ️ *GROUP INFO* 〕━━━╮`,
        `📛 Naam: ${meta.subject || '—'}`,
        `📝 Description: ${((meta.desc || '').replace(/[\r\n]+/g, ' ').trim().slice(0, 300)) || '—'}`,
        `📅 Banaya gaya: ${created}`,
        `👥 Members: ${parts.length}`,
        `👑 Admins (${admins.length}): ${admins.map((p) => '@' + jidDigits(p.id)).join(' ') || '—'}`,
        `🆔 Group ID: ${meta.id || replyJid}`,
        `╰━━━━━━━━━━━━━━━━━━━━━━╯`,
      ];
      return lines.join('\n');
    }

    case 'poll': {
      if (!ctx.isGroup) return 'Ye command sirf group me chalti hai.';
      const parts = (rawArgs || '').split('|').map((s) => s.trim()).filter(Boolean);
      const question = parts[0] || '';
      const options = parts.slice(1);
      if (!question || options.length < 2 || options.length > 12) {
        return 'Sahi likhein: .poll Sawal | Option 1 | Option 2 (kam se kam 2 options)';
      }
      try {
        await sock.sendMessage(replyJid, withFwd({
          poll: { name: question.slice(0, 200), values: options.slice(0, 12).map((o) => o.slice(0, 100)), selectableCount: 1 },
        }, fwd), { quoted: msg });
        return null; // poll already sent
      } catch (err) {
        console.error('[poll] failed:', err.message);
        return 'Poll nahi ban saka. Dobara try karein.';
      }
    }

    case 'admins': {
      if (!ctx.isGroup) return 'Ye command sirf group me chalti hai.';
      const meta = await groupMeta(sock, replyJid);
      if (!meta) return 'Group ki info nahi mil saki. Dobara try karein.';
      const admins = (meta.participants || []).filter((p) => p.admin === 'admin' || p.admin === 'superadmin');
      if (!admins.length) return 'Is group me koi admin nahi mila.';
      return `╭━━━〔 👑 *GROUP ADMINS (${admins.length})* 〕━━━╮\n` + admins.map((p, i) => `${i + 1}. @${jidDigits(p.id)}${p.admin === 'superadmin' ? ' (Creator)' : ''}`).join('\n') + `\n╰━━━━━━━━━━━━━━━━━━━━━━╯`;
    }

    case 'tagall': {
      if (!ctx.isGroup) return 'Ye command sirf group me chalti hai.';
      try {
        const meta = await sock.groupMetadata(replyJid);
        if (!partIsAdmin(meta, sender) && !isOwner(ctx)) return 'Sirf group admin ya owner .tagall use kar sakta hai.';
        const mentions = meta.participants.map((p) => p.id);
        const tagText =
          `╭━━━〔 📢 *TAG ALL* 〕━━━╮\n` +
          `🤖 *${botDisplayName(ctx)}* — sab ko tag kiya gaya hai:\n` +
          mentions.map((id) => '@' + id.split('@')[0]).join(' ') +
          `\n╰━━━━━━━━━━━━━━━━━━━━━━╯`;
        await sock.sendMessage(replyJid, withFwd({ text: tagText, mentions }, fwd), { quoted: msg });
        return null; // already sent
      } catch (err) {
        console.error('[tagall] failed:', err.message);
        return '.tagall nahi chal saka. Dobara try karein.';
      }
    }

    case 'warn':
    case 'unwarn':
    case 'warnlist': {
      if (!ctx.isGroup) return 'Ye command sirf group me chalti hai.';
      const meta = await groupMeta(sock, replyJid);
      if (!meta) return 'Group ki info nahi mil saki. Dobara try karein.';
      if (!partIsAdmin(meta, sender) && !isOwner(ctx)) return 'Sirf group admin ya owner ye command use kar sakta hai.';
      if (command === 'warnlist') {
        const m = warns.get(replyJid);
        if (!m || !m.size) return '⚠️ Is group me kisi ko warning nahi mili.';
        return '⚠️ *Warnings:*\n' + [...m.entries()].map(([u, n]) => `• @${jidDigits(u)} — ${n}/3`).join('\n');
      }
      const target = resolveTarget(ctx);
      if (!target) return `Kis ko? Reply/tag/number se batayein: .${command} @user`;
      if (command === 'unwarn') {
        const had = clearWarn(replyJid, target);
        return had ? `✅ @${jidDigits(target)} ki warnings clear kar di gayin.` : `@${jidDigits(target)} ko koi warning nahi mili thi.`;
      }
      const n = addWarn(replyJid, target);
      if (n >= 3) {
        clearWarn(replyJid, target);
        if (!botIsAdmin(meta, ctx.sessionNumber)) {
          return `⚠️ @${jidDigits(target)} ko 3rd warning mili — kick nahi ho saka (bot ko group admin banao).`;
        }
        try {
          await sock.groupParticipantsUpdate(replyJid, [target], 'remove');
          return `🚫 @${jidDigits(target)} ko 3 warnings ke baad group se nikaal diya gaya.`;
        } catch (err) {
          console.error('[warn-kick] failed:', err.message);
          return `⚠️ @${jidDigits(target)} ko 3rd warning mili — kick nahi ho saka (bot ko group admin banao).`;
        }
      }
      return `⚠️ @${jidDigits(target)} ko warning ${n}/3 mili hai. 3 warnings par kick ho jayega.`;
    }

    // ---------- SETTINGS (owner only) ----------
    case 'welcome':
    case 'goodbye':
    case 'autoread':
    case 'autoreact':
    case 'antidelete':
    case 'antiviewonce':
    case 'statusview':
    case 'aiautoreply':
    case 'antilink':
    case 'antibadword':
    case 'anticall':
    case 'voicereply': {
      const err = needOwner();
      if (err) return err;
      const keyMap = {
        welcome: 'groupWelcome',
        goodbye: 'groupGoodbye',
        autoread: 'autoRead',
        autoreact: 'autoEmoji',
        antidelete: 'antiDelete',
        antiviewonce: 'antiViewOnce',
        statusview: 'autoStatus',
        aiautoreply: 'aiAutoReply',
        antilink: 'antiLink',
        antibadword: 'antiBadword',
        anticall: 'antiCall',
        voicereply: 'voiceReply',
      };
      const key = keyMap[command];
      const arg = (args[0] || '').toLowerCase();
      // Bare command (koi on/off nahi) = sirf REPORT, kabhi toggle nahi.
      // Pehle bare likhne se value FLIP ho jati thi — check karne ke liye
      // bheja gaya `.autoread` chup chaap ON kar deta tha (2026-12-04:
      // Boss ke number par auto-read/status isi tarah ON hue thay).
      if (arg !== 'on' && arg !== 'off') {
        const cur = ctx.settings?.[key];
        return `⚙️ *${command}* abhi ${cur ? 'ON ✅' : 'OFF ❌'} hai.\nBadalne ke liye: .${command} on ya .${command} off`;
      }
      const val = toggleSetting(key, arg);
      return `⚙️ *${command}* ab ${val ? 'ON ✅' : 'OFF ❌'} hai.`;
    }

    case 'setwelcome':
    case 'setgoodbye': {
      const err = needOwner();
      if (err) return err;
      const key = command === 'setwelcome' ? 'welcomeText' : 'goodbyeText';
      if (!rawArgs) {
        const cur = ctx.settings?.[key] || '';
        return cur ? `Abhi ka message:\n${cur}` : `Abhi koi custom message set nahi hai. Likhein: .${command} Welcome {user}!`;
      }
      ctx.updateSettings && ctx.updateSettings({ [key]: rawArgs.slice(0, 500) });
      return `✅ ${command === 'setwelcome' ? 'Welcome' : 'Goodbye'} message save ho gaya:\n${rawArgs.slice(0, 500)}`;
    }

    case 'prefix': {
      const err = needOwner();
      if (err) return err;
      const arg = (args[0] || '').trim();
      if (!arg) return `Abhi ka prefix: *${ctx.settings?.prefix || '.'}*\nBadalne ke liye: .prefix ! (ek symbol, jaise ! # /)`;
      if (arg === 'reset' || arg === 'default') {
        ctx.updateSettings && ctx.updateSettings({ prefix: '.' });
        return '✅ Prefix wapas *.* kar diya gaya.';
      }
      if (arg.length !== 1 || /\s/.test(arg) || /[A-Za-z0-9]/.test(arg)) {
        return 'Prefix sirf ek symbol ho sakta hai (jaise ! # /). Letter ya number nahi.';
      }
      ctx.updateSettings && ctx.updateSettings({ prefix: arg });
      return `✅ Prefix ab *${arg}* hai — commands ab ${arg}menu jaise likhein.`;
    }

    case 'mode': {
      const err = needOwner();
      if (err) return err;
      const arg = (args[0] || '').toLowerCase();
      if (arg === 'public' || arg === 'self') {
        ctx.updateSettings && ctx.updateSettings({ mode: arg });
        return `⚙️ Bot mode ab *${arg}* hai.${arg === 'self' ? ' Ab sirf owner commands use kar sakta hai.' : ''}`;
      }
      return `⚙️ Abhi ka mode: *${ctx.settings?.mode || 'public'}*\nBadalne ke liye: .mode public ya .mode self`;
    }

    case 'settings': {
      const err = needOwner();
      if (err) return err;
      const s = ctx.settings || {};
      const onOff = (v) => (v ? 'ON ✅' : 'OFF ❌');
      const lines = [
        `⚙️ *${botDisplayName(ctx)} — Settings*`,
        ``,
        `🏷️ Bot naam: ${s.botName || BOT_NAME}`,
        `📢 Channel link: ${onOff(s.channelLink)} (hamesha ON — lock)`,
        `🎙️ Voice note: ${onOff(s.voice)}`,
        `🤖 Auto-reply: ${onOff(s.autoReply)}`,
        `🤖 AI auto-reply: ${onOff(s.aiAutoReply)}`,
        `🔑 AI key: ${s.aiApiKey ? 'set ✅' : 'nahi lagi ❌'}`,
        `👀 Auto-status: ${onOff(s.autoStatus)}`,
        `🎨 Auto-emoji: ${onOff(s.autoEmoji)}`,
        `👋 Welcome: ${onOff(s.groupWelcome)}`,
        `👋 Goodbye: ${onOff(s.groupGoodbye)}`,
        `🗑️ Anti-delete: ${onOff(s.antiDelete)}`,
        `👁️ Anti-viewonce: ${onOff(s.antiViewOnce)}`,
        `🔗 Anti-link: ${onOff(s.antiLink)}`,
        `🤬 Anti-badword: ${onOff(s.antiBadword)}`,
        `📵 Anti-call: ${onOff(s.antiCall)}`,
        `📖 Auto-read: ${onOff(s.autoRead)}`,
        `🛡️ Mode: ${s.mode || 'public'}`,
        `🔤 Prefix: ${s.prefix || '.'}`,
        `⏰ Scheduled: ${(s.scheduled || []).length} message`,
        `🚫 Banned: ${(s.banned || []).length} user`,
        `👑 Sudo: ${(s.sudo || []).length} user`,
      ];
      return lines.join('\n');
    }

    // ---------- MODERATION (owner only) ----------
    case 'ban':
    case 'unban': {
      const err = needOwner();
      if (err) return err;
      const target = resolveTarget(ctx);
      if (!target) return `Kis ko? Reply/tag/number se batayein: .${command} @user`;
      const banned = [...(ctx.settings?.banned || [])];
      if (command === 'ban') {
        if (banned.some((x) => jidDigits(x) === jidDigits(target))) return 'Ye user pehle se banned hai.';
        banned.push(target);
        ctx.updateSettings && ctx.updateSettings({ banned });
        return `🚫 @${jidDigits(target)} ban kar diya gaya — bot ab is ko jawab nahi dega.`;
      }
      const next = banned.filter((x) => jidDigits(x) !== jidDigits(target));
      if (next.length === banned.length) return 'Ye user banned list me nahi hai.';
      ctx.updateSettings && ctx.updateSettings({ banned: next });
      return `✅ @${jidDigits(target)} unban kar diya gaya.`;
    }

    case 'banlist': {
      const err = needOwner();
      if (err) return err;
      const banned = ctx.settings?.banned || [];
      if (!banned.length) return '🚫 Banned list khaali hai — koi user ban nahi hai.';
      return `🚫 *Banned users (${banned.length}):*\n` + banned.map((x) => '• ' + jidDigits(x)).join('\n');
    }

    case 'sudo':
    case 'delsudo': {
      // Sudo list sirf asal owner badal sakta hai (sudo users nahi).
      if (!isRealOwner(ctx)) return 'Ye command sirf asal owner use kar sakta hai.';
      const target = resolveTarget(ctx);
      if (!target) return `Kis ko? Reply/tag/number se batayein: .${command} @user`;
      const sudo = [...(ctx.settings?.sudo || [])];
      if (command === 'sudo') {
        if (sudo.some((x) => jidDigits(x) === jidDigits(target))) return 'Ye user pehle se sudo hai.';
        sudo.push(target);
        ctx.updateSettings && ctx.updateSettings({ sudo });
        return `👑 @${jidDigits(target)} sudo bana diya gaya — ab ye owner commands use kar sakta hai.`;
      }
      const next = sudo.filter((x) => jidDigits(x) !== jidDigits(target));
      if (next.length === sudo.length) return 'Ye user sudo list me nahi hai.';
      ctx.updateSettings && ctx.updateSettings({ sudo: next });
      return `✅ @${jidDigits(target)} sudo se hata diya gaya.`;
    }

    case 'listsudo': {
      const err = needOwner();
      if (err) return err;
      const sudo = ctx.settings?.sudo || [];
      if (!sudo.length) return '👑 Sudo list khaali hai.';
      return `👑 *Sudo users (${sudo.length}):*\n` + sudo.map((x) => '• ' + jidDigits(x)).join('\n');
    }

    case 'broadcast': {
      const err = needOwner();
      if (err) return err;
      if (!rawArgs) return 'Text bhi likhein: .broadcast Assalam-o-Alaikum!';
      if (typeof sock.groupFetchAllParticipating !== 'function') {
        return 'Broadcast abhi available nahi hai — WhatsApp connection ki group list nahi mil saki.';
      }
      let groups = {};
      try {
        groups = await sock.groupFetchAllParticipating();
      } catch (err2) {
        console.error('[broadcast] list failed:', err2.message);
        return 'Group list nahi mil saki. Dobara try karein.';
      }
      const ids = Object.keys(groups || {});
      if (!ids.length) return 'Bot kisi group me nahi hai — pehle bot ko kisi group me add karein.';
      let sent = 0;
      for (const gid of ids) {
        try {
          await sock.sendMessage(gid, { text: rawArgs });
          sent++;
        } catch (err2) {
          console.error('[broadcast] send failed:', gid, err2.message);
        }
      }
      return `📢 Broadcast ${sent}/${ids.length} groups me bhej diya gaya.`;
    }

    case 'schedule': {
      const err = needOwner();
      if (err) return err;
      const minutes = Number(args[0]);
      const text = rawArgs.slice((args[0] || '').length).trim();
      if (!minutes || minutes < 1 || minutes > 10080 || !text) {
        return 'Sahi likhein: .schedule 30 Apna message (minutes 1–10080).';
      }
      const scheduled = [...(ctx.settings?.scheduled || [])];
      scheduled.push({ jid: replyJid, text: text.slice(0, 1000), at: Date.now() + minutes * 60000, createdBy: sender });
      ctx.updateSettings && ctx.updateSettings({ scheduled });
      return `⏰ Message schedule ho gaya — ${minutes} minute baad isi chat me bhej dunga.`;
    }

    default:
      return 'Ye command nahi mili. .menu likhein — poori list ke liye.';
  }
}

module.exports = {
  PREFIX,
  BOT_NAME,
  VERSION,
  MENU_TEXT,
  CHANNEL_LINK,
  CHANNEL_FOOTER,
  LIST_CAPTION,
  buildListCaption,
  PAIRING_URL,
  COMMANDS,
  buildMenu,
  parseCommand,
  handleCommand,
  isUrl,
  isOwner,
  isRealOwner,
  isBanned,
  jidDigits,
  partIsAdmin,
  botIsAdmin,
  // Group safety decision helpers (enforcement index.js me hai).
  containsLink,
  containsBadWord,
  shouldDeleteMessage,
  // AI backend (per-user key pehle, phir env).
  askAI,
  // Free no-key AI text backend (tests ke liye).
  _askAIFree: askAIFree,
  // Built-in YouTube downloader (tests ke liye).
  _downloadYouTube: downloadYouTube,
  _downloadViaYtDlp: downloadViaYtDlp,
  _ytDlpDuration: ytDlpDuration,
  // yt-dlp diagnostic — /status aur .alive ke liye (v4.3.3).
  getYtDlpStatus,
  _downloadViaCobalt: downloadViaCobalt,
  _downloadViaPiped: downloadViaPiped,
  _downloadViaInvidious: downloadViaInvidious,
  _searchYouTube: searchYouTube,
  _searchYouTubeYtDlp: searchYouTubeYtDlp,
  // Games state (tests ke liye — production me sirf memory).
  _games: games,
  // Warn state (tests ke liye — production me sirf memory).
  _warns: warns,
  // Image gen (tests ke liye).
  _generateImage: generateImage,
  // v4.6.0: view-once unwrap (index.js anti-viewonce bhi use karta hai)
  // + .vv/.play diagnostics (/status ke liye).
  unwrapViewOnce,
  getDiag,
};
