/**
 * NAWAB ZADA MD — pairing site logic.
 *
 * The site does NOT generate codes itself. It asks the backend
 * (index.js, same server) for one: POST /pair { number }.
 *
 * Backend URL: same server serves both the page and the API, so
 * backendUrl() is window.location.origin — koi manual URL, koi
 * "advanced" box, koi localStorage nahi. DEFAULT_BACKEND_URL sirf
 * tab use hota hai jab page kisi aur host par ho.
 * If the backend is unreachable, the button explains that honestly
 * instead of showing a fake code.
 */
'use strict';

const DEFAULT_BACKEND_URL = ''; // e.g. 'https://nawab-zada-md.onrender.com'
const CODE_TTL_SEC = 30;

const $ = (id) => document.getElementById(id);
const phoneInput = $('phone');
const genBtn = $('genBtn');
const msgEl = $('msg');
const codeBox = $('codeBox');
const codeText = $('codeText');
const countdownEl = $('countdown');
const serverStatus = $('serverStatus');
const settingsCard = $('settingsCard');
const settingsNumber = $('settingsNumber');
const settingsMsg = $('settingsMsg');

// Yes/No segmented toggles: setting key -> container element id.
// channelLink yahan NAHI hai — wo LOCKED hai (hamesha ON), koi toggle nahi.
const TOGGLE_FIELDS = {
  autoEmoji: 'ynAutoEmoji',
  autoStatus: 'ynAutoStatus',
  autoReply: 'ynAutoReply',
  aiAutoReply: 'ynAiAutoReply',
  voice: 'ynVoice',
  autoRead: 'ynAutoRead',
  groupWelcome: 'ynGroupWelcome',
  groupGoodbye: 'ynGroupGoodbye',
  antiDelete: 'ynAntiDelete',
  antiViewOnce: 'ynAntiViewOnce',
  antiLink: 'ynAntiLink',
  antiBadword: 'ynAntiBadword',
  antiCall: 'ynAntiCall',
};

// Toggle state — backend DEFAULT_SETTINGS jaisi defaults, taake Load se
// pehle bhi buttons sahi dikhein (Auto Status Seen default YES hai — owner
// order 2026-12-08; autoReply/aiAutoReply default OFF hain — owner order 2026-12-04).
const toggleState = {
  autoEmoji: true,
  autoStatus: true,
  autoReply: false,
  aiAutoReply: false,
  voice: true,
  autoRead: false,
  groupWelcome: true,
  groupGoodbye: true,
  antiDelete: true,
  antiViewOnce: false,
  antiLink: false,
  antiBadword: false,
  antiCall: false,
};

function setToggle(key, value) {
  toggleState[key] = value === true;
  const box = $(TOGGLE_FIELDS[key]);
  if (!box) return;
  for (const btn of box.querySelectorAll('.yn-btn')) {
    const on = (btn.dataset.val === 'yes') === toggleState[key];
    btn.classList.toggle('on', on);
    btn.setAttribute('aria-pressed', on ? 'true' : 'false');
  }
}

// Text fields: input id -> settings key.
const TEXT_FIELDS = {
  setBotName: 'botName',
  setOwnerName: 'ownerName',
  setOwnerNumber: 'ownerNumber',
  setWelcomeText: 'welcomeText',
  setPrefix: 'prefix',
  setTagline: 'tagline',
  setGoodbyeText: 'goodbyeText',
  setAiApiUrl: 'aiApiUrl',
  setAiModel: 'aiModel',
};
// Mode select (public/self) — string setting, toggle nahi.
const MODE_FIELD = 'setMode';

let envDefaults = { aiApiUrl: '', aiModel: '' }; // GET /config se aate hain
let savedAiKeySet = false; // loadSettings se pata chalta hai (key kabhi dikhate nahi)
let settingsLoaded = false; // Save tab enable hota hai jab loadSettings kamyab ho (v4.3.3: save-before-load race — load se pehle Save dabane se defaults saved settings par overwrite ho jate thay, ON→OFF wipe)

function setSaveEnabled(v) {
  const btn = $('saveSettingsBtn');
  if (btn) btn.disabled = !v;
}

let countdownTimer = null;
let pairPollTimer = null;
let pairedNumber = '';
// v4.5.0: pairing code auto-refresh — expire hote hi naya code khud aaye.
let autoRefreshActive = false;
let refreshCount = 0;
let isRefreshing = false;
const MAX_AUTO_REFRESH = 10; // ~5 min coverage, phir manual Generate

function setSettingsMsg(text, kind) {
  settingsMsg.textContent = text;
  settingsMsg.className = 'msg' + (kind ? ' ' + kind : '');
}

function fillSettings(s) {
  for (const [key] of Object.entries(TOGGLE_FIELDS)) {
    if (key in s) setToggle(key, s[key] === true);
  }
  for (const [id, key] of Object.entries(TEXT_FIELDS)) {
    const el = $(id);
    if (!el) continue;
    // AI URL/Model: saved value na ho to env default prefill karein.
    if (key === 'aiApiUrl') el.value = s[key] || envDefaults.aiApiUrl || '';
    else if (key === 'aiModel') el.value = s[key] || envDefaults.aiModel || '';
    else if (key === 'botName') el.value = s[key] || 'Nawab Zada MD';
    else if (key === 'tagline') el.value = s[key] || 'Apna WhatsApp Multi-Device Bot';
    else el.value = s[key] || '';
  }
  const modeEl = $(MODE_FIELD);
  if (modeEl) modeEl.value = s.mode === 'self' ? 'self' : 'public';
  // AI key kabhi input me nahi dikhate — sirf batate hain ke set hai ya nahi.
  savedAiKeySet = Boolean(s.aiApiKey);
  const keyEl = $('setAiApiKey');
  if (keyEl) {
    keyEl.value = '';
    keyEl.placeholder = savedAiKeySet ? 'Key set hai — badalne ke liye nayi key likhein' : 'sk-... (aapki apni AI key)';
  }
}

function readSettingsForm() {
  const out = {};
  for (const key of Object.keys(TOGGLE_FIELDS)) out[key] = toggleState[key] === true;
  for (const [id, key] of Object.entries(TEXT_FIELDS)) {
    const el = $(id);
    if (el) out[key] = el.value.trim().slice(0, 500);
  }
  const modeEl = $(MODE_FIELD);
  if (modeEl) out.mode = modeEl.value === 'self' ? 'self' : 'public';
  // AI key: khaali chhoda ho to purani key rehne dein (patch me na bhejein).
  const keyEl = $('setAiApiKey');
  if (keyEl && keyEl.value.trim()) out.aiApiKey = keyEl.value.trim().slice(0, 500);
  return out;
}

// GET /config — AI URL/Model ke server env defaults (key kabhi nahi aati).
async function loadConfig() {
  try {
    const res = await fetch(backendUrl().replace(/\/$/, '') + '/config', { signal: AbortSignal.timeout(8000) });
    const data = await res.json();
    if (res.ok) envDefaults = { aiApiUrl: data.aiApiUrl || '', aiModel: data.aiModel || '' };
  } catch { /* env defaults ke baghair bhi page chalta hai */ }
}

function showSettings(number) {
  settingsCard.classList.remove('hidden');
  if (number) settingsNumber.value = number;
  if (number) loadSettings(number);
}

async function loadSettings(number) {
  number = (number || '').replace(/\D/g, '');
  if (number.length < 7 || number.length > 15) {
    setSettingsMsg('Pehle upar apna paired number likhein.', 'err');
    return;
  }
  // Naya load shuru — purana loaded state khatam, Save band.
  settingsLoaded = false;
  setSaveEnabled(false);
  setSettingsMsg('Settings load ho rahi hain…', '');
  try {
    const res = await fetch(backendUrl().replace(/\/$/, '') + '/settings?number=' + encodeURIComponent(number), { signal: AbortSignal.timeout(8000) });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || `Server error (${res.status})`);
    fillSettings(data.settings || {});
    settingsLoaded = true;
    setSaveEnabled(true);
    setSettingsMsg('Settings load ho gayin — badal kar Save dabayein.', 'ok');
  } catch (e) {
    // Load fail — Save band rehta hai, taake defaults saved settings par
    // overwrite na karein. Dobara Load dabayein.
    settingsLoaded = false;
    setSaveEnabled(false);
    setSettingsMsg('Settings load nahi ho sakin: ' + e.message, 'err');
  }
}

async function saveSettings() {
  // Save-before-load guard — load kamyab hue baghair Save nahi hota.
  if (!settingsLoaded) {
    setSettingsMsg('Pehle Load Settings se settings load karein — phir Save hoga.', 'err');
    return;
  }
  const number = settingsNumber.value.replace(/\D/g, '');
  if (number.length < 7 || number.length > 15) {
    setSettingsMsg('Sahi number likhein — country code ke saath, sirf digits.', 'err');
    return;
  }
  setSettingsMsg('Save ho raha hai…', '');
  try {
    const res = await fetch(backendUrl().replace(/\/$/, '') + '/settings', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ number, settings: readSettingsForm() }),
      signal: AbortSignal.timeout(8000),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || `Server error (${res.status})`);
    fillSettings(data.settings || {});
    setSettingsMsg('Settings save ho gayin — foran lagoo ho gayi hain.', 'ok');
  } catch (e) {
    setSettingsMsg('Save nahi ho saka: ' + e.message, 'err');
  }
}

// Pair hone ka wait: code milne ke baad har 5 second check karein —
// jaise hi /status paired bataye, settings panel khol dein.
function watchForPair(number) {
  pairedNumber = number;
  clearInterval(pairPollTimer);
  pairPollTimer = setInterval(async () => {
    try {
      const res = await fetch(backendUrl().replace(/\/$/, '') + '/status', { signal: AbortSignal.timeout(8000) });
      const data = await res.json();
      if (data.paired) {
        autoRefreshActive = false;
        clearInterval(countdownTimer);
        clearInterval(pairPollTimer);
        checkServer();
        // Settings web par NAHI khulti (owner order 2026-12-04) — bot
        // inbox me settings link bhejta hai, wahan se set karein.
        setMsg('Paired ho gaya! ✓ Apne WhatsApp inbox me settings link check karein.', 'ok');
      }
    } catch { /* keep polling */ }
  }, 5000);
}

function backendUrl() {
  // Same server serves both the page and the API — koi manual URL nahi.
  return DEFAULT_BACKEND_URL || window.location.origin;
}

function setMsg(text, kind) {
  msgEl.textContent = text;
  msgEl.className = 'msg' + (kind ? ' ' + kind : '');
}

function startCountdown() {
  let left = CODE_TTL_SEC;
  countdownEl.textContent = `Expires in ${left}s`;
  clearInterval(countdownTimer);
  countdownTimer = setInterval(() => {
    left -= 1;
    if (left <= 0) {
      clearInterval(countdownTimer);
      // v4.5.0: code 30s ka hi rehta hai (WhatsApp ki limit) — lekin page
      // khud har 30s baad naya code le aata hai (max 10 dafa, ~5 min),
      // user ko number dobara nahi likhna padta, button nahi dabana padta.
      if (autoRefreshActive && refreshCount < MAX_AUTO_REFRESH) {
        refreshCode();
        return;
      }
      autoRefreshActive = false;
      countdownEl.textContent = 'Code expired — generate a new one.';
      codeText.textContent = '--------';
      return;
    }
    countdownEl.textContent = `Expires in ${left}s`;
  }, 1000);
}

// Naya code khud le aayein — user kuch nahi dabata, number bhi dobara
// nahi likhta. Fail ho to loop nahi marta, 5s baad dobara koshish.
async function refreshCode() {
  if (isRefreshing) return;
  const number = phoneInput.value.replace(/\D/g, '');
  if (number.length < 7 || number.length > 15) { autoRefreshActive = false; return; }
  isRefreshing = true;
  setMsg('Naya code aa raha hai…', '');
  try {
    const res = await fetch(backendUrl().replace(/\/$/, '') + '/pair', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ number }),
      signal: AbortSignal.timeout(30000),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || `Server error (${res.status})`);
    if (data.alreadyPaired) { stopPairing('Ye number pehle se connected hai ✓'); return; }
    refreshCount += 1;
    codeText.textContent = data.code;
    codeBox.classList.remove('hidden');
    setMsg(`Naya code mil gaya — 30 second me expire hoga (code #${refreshCount + 1}).`, 'ok');
    startCountdown();
  } catch (e) {
    setMsg('Naya code nahi mila: ' + e.message + ' — dobara try ho raha hai…', 'err');
    setTimeout(() => { if (autoRefreshActive) refreshCode(); }, 5000);
  } finally {
    isRefreshing = false;
  }
}

// Pairing khatam — countdown + refresh loop + poll sab band.
function stopPairing(msg) {
  autoRefreshActive = false;
  clearInterval(countdownTimer);
  clearInterval(pairPollTimer);
  if (msg) setMsg(msg, 'ok');
}

async function checkServer() {
  const url = backendUrl();
  if (!url) {
    serverStatus.textContent = 'Backend not set';
    serverStatus.className = 'pill bad';
    return;
  }
  try {
    const res = await fetch(url.replace(/\/$/, '') + '/status', { signal: AbortSignal.timeout(8000) });
    const data = await res.json();
    // v4.6.0: live stats card — asal numbers, koi fake count nahi.
    const statUsers = $('statUsers');
    if (statUsers && typeof data.pairedCount === 'number') statUsers.textContent = data.pairedCount;
    const statVersion = $('statVersion');
    if (statVersion && data.version) statVersion.textContent = 'v' + data.version;
    if (data.paired) {
      serverStatus.textContent = 'Paired ✓';
      serverStatus.className = 'pill ok';
      // Settings yahan se NAHI khulti — sirf inbox wali ?settings= link se.
    } else {
      serverStatus.textContent = 'Online — ready to pair';
      serverStatus.className = 'pill ok';
    }
  } catch (e) {
    serverStatus.textContent = 'Backend unreachable';
    serverStatus.className = 'pill bad';
  }
}

async function generate() {
  const url = backendUrl();
  if (!url) {
    setMsg('Server se connect nahi ho saka. Page refresh karke dobara try karein.', 'err');
    return;
  }
  const number = phoneInput.value.replace(/\D/g, '');
  if (number.length < 7 || number.length > 15) {
    setMsg('Sahi number likhein — country code ke saath, sirf digits (masalan 923001234567).', 'err');
    return;
  }
  genBtn.disabled = true;
  setMsg('Pair code ban raha hai…', '');
  codeBox.classList.add('hidden');
  try {
    const res = await fetch(url.replace(/\/$/, '') + '/pair', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ number }),
      signal: AbortSignal.timeout(30000),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || `Server error (${res.status})`);
    // v4.5.0: number waqai live connected hai to code ki zaroorat nahi.
    if (data.alreadyPaired) {
      setMsg(data.message || 'Ye number pehle se connected hai ✓', 'ok');
      return;
    }
    codeText.textContent = data.code;
    codeBox.classList.remove('hidden');
    setMsg('Code mil gaya! WhatsApp > Linked Devices me type karein.', 'ok');
    autoRefreshActive = true;
    refreshCount = 0;
    startCountdown();
    watchForPair(number); // pair hote hi status check — settings panel web par NAHI khulta (inbox link se set hoti hain)
  } catch (e) {
    setMsg('Code nahi ban saka: ' + e.message, 'err');
  } finally {
    genBtn.disabled = false;
  }
}

genBtn.addEventListener('click', generate);
// v4.5.0: Logout / session hatayein — stale "pehle se paired" ka hal.
// Server ka /logout pehle se hai (confirm:true), page par button nahi tha.
$('logoutBtn').addEventListener('click', async () => {
  const number = phoneInput.value.replace(/\D/g, '');
  if (number.length < 7 || number.length > 15) {
    setMsg('Pehle number likhein, phir logout dabayein.', 'err');
    return;
  }
  if (!confirm('Is number ka session delete ho jayega — dobara pair karna hoga. Continue?')) return;
  try {
    const res = await fetch(backendUrl().replace(/\/$/, '') + '/logout', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ number, confirm: true }),
      signal: AbortSignal.timeout(15000),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || `Server error (${res.status})`);
    stopPairing();
    codeText.textContent = '--------';
    setMsg('Session delete ho gaya — ab dobara pair kar sakte hain.', 'ok');
  } catch (e) {
    setMsg('Logout nahi ho saka: ' + e.message, 'err');
  }
});
// Yes/No segmented buttons — ek click se toggle state badalta hai.
settingsCard.addEventListener('click', (e) => {
  const btn = e.target.closest('.yn-btn');
  if (!btn) return;
  const box = btn.closest('.yn');
  if (!box) return;
  const key = Object.keys(TOGGLE_FIELDS).find((k) => TOGGLE_FIELDS[k] === box.id);
  if (key) setToggle(key, btn.dataset.val === 'yes');
});
// Defaults paint karein (Load se pehle bhi sahi dikhein).
for (const key of Object.keys(TOGGLE_FIELDS)) setToggle(key, toggleState[key]);
phoneInput.addEventListener('keydown', (e) => { if (e.key === 'Enter') generate(); });
$('copyBtn').addEventListener('click', async () => {
  try {
    await navigator.clipboard.writeText(codeText.textContent.trim());
    setMsg('Code copy ho gaya.', 'ok');
  } catch {
    setMsg('Copy nahi ho saka — code ko haath se likh lein.', 'err');
  }
});
$('loadSettingsBtn').addEventListener('click', () => loadSettings(settingsNumber.value));
$('saveSettingsBtn').addEventListener('click', saveSettings);
// Save shuru me band — sirf loadSettings kamyab hone par khulta hai.
setSaveEnabled(false);
$('clearAiKeyBtn').addEventListener('click', async () => {
  const number = settingsNumber.value.replace(/\D/g, '');
  if (number.length < 7 || number.length > 15) {
    setSettingsMsg('Pehle upar apna paired number likhein.', 'err');
    return;
  }
  setSettingsMsg('AI key clear ho rahi hai…', '');
  try {
    const res = await fetch(backendUrl().replace(/\/$/, '') + '/settings', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ number, settings: { aiApiKey: '' } }),
      signal: AbortSignal.timeout(8000),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || `Server error (${res.status})`);
    savedAiKeySet = false;
    const keyEl = $('setAiApiKey');
    if (keyEl) { keyEl.value = ''; keyEl.placeholder = 'sk-... (aapki apni AI key)'; }
    setSettingsMsg('AI key clear kar di gayi.', 'ok');
  } catch (e) {
    setSettingsMsg('Key clear nahi ho saki: ' + e.message, 'err');
  }
});

loadConfig();
checkServer();

// Settings deep link (?settings=<number>) — sirf is se settings card
// khulta hai (owner order 2026-12-04: web landing par koi Yes/No nahi).
// Bot pairing ke baad inbox me yehi link bhejta hai.
(function openSettingsDeepLink() {
  try {
    const q = new URLSearchParams(window.location.search);
    const n = (q.get('settings') || '').replace(/\D/g, '');
    if (n.length >= 7 && n.length <= 15) {
      document.body.classList.add('settings-mode');
      showSettings(n);
    }
  } catch { /* no deep link — landing page */ }
})();
