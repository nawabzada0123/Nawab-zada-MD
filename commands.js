/**
 * NAWAB ZADA MD — command handlers (original code).
 *
 * Prefix: "."
 * Every handler returns a string to send, or null when it already sent
 * something itself (e.g. a sticker). Nothing here ever fakes a result:
 * if a feature has no API key configured, it says so plainly.
 */

'use strict';

const PREFIX = '.';
const BOT_NAME = 'NAWAB ZADA MD';

const MENU_TEXT = `*${BOT_NAME}* — Menu

*General*
.menu — ye list
.ping — speed check
.owner — owner ka number

*Tools*
.sticker — photo/video ko sticker banao
  (photo ya video par reply karke likhein)
.ai <sawal> — AI se sawal (key lagegi to)
.download <link> — video download (API lagegi to)

*Note:* Ye unofficial bot hai. Test number par
use karein, main number par ban ka risk hai.`;

function parseCommand(text) {
  if (!text || typeof text !== 'string') return null;
  const t = text.trim();
  if (!t.startsWith(PREFIX)) return null;
  const parts = t.slice(PREFIX.length).trim().split(/\s+/);
  const command = (parts[0] || '').toLowerCase();
  if (!command) return null;
  return { command, args: parts.slice(1), rawArgs: t.slice(PREFIX.length + parts[0].length).trim() };
}

function isUrl(str) {
  try {
    const u = new URL(str);
    return u.protocol === 'http:' || u.protocol === 'https:';
  } catch {
    return false;
  }
}

/**
 * Handle one command.
 * @param {object} ctx - { sock, msg, command, args, rawArgs, sender, isGroup, env, downloadMedia }
 * @returns {Promise<string|null>} text to send back, or null if already handled.
 */
async function handleCommand(ctx) {
  const { sock, msg, command, args, rawArgs, sender, env } = ctx;
  const replyJid = msg.key.remoteJid;

  switch (command) {
    case 'menu':
    case 'help':
      return MENU_TEXT;

    case 'ping': {
      const start = Date.now();
      await sock.sendMessage(replyJid, { text: 'Pong! 🏓' }, { quoted: msg });
      return `Speed: ${Date.now() - start}ms\n${BOT_NAME} online hai.`;
    }

    case 'owner': {
      const owner = (env.OWNER_NUMBER || '').replace(/\D/g, '');
      if (!owner) return 'Owner ka number abhi set nahi hai.';
      return `Owner: wa.me/${owner}`;
    }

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
        // Download the quoted/direct media through Baileys.
        const buffer = await ctx.downloadMedia(msg);
        if (!buffer) return 'Media download nahi ho saka. Dobara try karein.';
        const isVideo = Boolean(directVideo || target?.videoMessage);
        await sock.sendMessage(
          replyJid,
          isVideo ? { video: buffer, asSticker: true } : { image: buffer, asSticker: true },
          { quoted: msg }
        );
        return null; // already sent the sticker
      } catch (err) {
        console.error('[sticker] failed:', err.message);
        return 'Sticker banane me error aaya. Dobara try karein.';
      }
    }

    case 'ai': {
      if (!rawArgs) return 'Sawal bhi likhein: .ai aap kaun hain?';
      if (!env.AI_API_KEY || !env.AI_API_URL) {
        return 'AI abhi set nahi hai — owner ne abhi koi AI key nahi lagayi. Key lagte hi .ai kaam karega.';
      }
      try {
        const res = await fetch(env.AI_API_URL, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${env.AI_API_KEY}`,
          },
          body: JSON.stringify({ model: env.AI_MODEL || 'default', prompt: rawArgs }),
        });
        if (!res.ok) return `AI se jawab nahi mila (HTTP ${res.status}). Baad me try karein.`;
        const data = await res.json();
        const text = data.reply || data.text || data.answer || data.choices?.[0]?.message?.content || '';
        return text ? String(text).slice(0, 3000) : 'AI ne khaali jawab diya.';
      } catch (err) {
        console.error('[ai] failed:', err.message);
        return 'AI se connect nahi ho saka. Baad me try karein.';
      }
    }

    case 'download': {
      const url = args[0];
      if (!url || !isUrl(url)) return 'Sahi link dein: .download https://...';
      if (!env.DOWNLOADER_API_URL) {
        return 'Downloader abhi set nahi hai — owner ne abhi koi downloader API nahi lagayi. Lagte hi .download kaam karega.';
      }
      return 'Downloader API lagi hui hai, magar is version me download abhi test nahi hua. Owner se confirm karke dobara try karein.';
    }

    default:
      return `Ye command nahi mili: .${command}\nCommands dekhne ke liye .menu likhein.`;
  }
}

module.exports = { PREFIX, BOT_NAME, MENU_TEXT, parseCommand, handleCommand, isUrl };
