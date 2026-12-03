/**
 * NAWAB ZADA MD — pairing site logic (original code).
 *
 * The site does NOT generate codes itself. It asks YOUR backend
 * (bot/index.js) for one: POST {BACKEND_URL}/pair { number }.
 *
 * Backend URL: set it in the "advanced" box on the page (saved in
 * localStorage), or edit DEFAULT_BACKEND_URL below before deploying.
 * If no backend is set, the button explains that honestly instead of
 * showing a fake code.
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
const backendInput = $('backendUrl');
const backendSaved = $('backendSaved');
const settingsCard = $('settingsCard');
const settingsNumber = $('settingsNumber');
const settingsMsg = $('settingsMsg');

// Settings toggles: checkbox id -> settings key (backend /settings API).
const SETTING_FIELDS = {
  setChannelLink: 'channelLink',
  setVoice: 'voice',
  setAutoReply: 'autoReply',
  setAutoStatus: 'autoStatus',
  setAutoEmoji: 'autoEmoji',
  setGroupWelcome: 'groupWelcome',
  setAntiDelete: 'antiDelete',
};

let countdownTimer = null;
let pairPollTimer = null;
let pairedNumber = '';

function setSettingsMsg(text, kind) {
  settingsMsg.textContent = text;
  settingsMsg.className = 'msg' + (kind ? ' ' + kind : '');
}

function fillSettings(s) {
  for (const [id, key] of Object.entries(SETTING_FIELDS)) {
    const el = $(id);
    if (el) el.checked = s[key] === true;
  }
}

function readSettingsForm() {
  const out = {};
  for (const [id, key] of Object.entries(SETTING_FIELDS)) {
    const el = $(id);
    if (el) out[key] = el.checked;
  }
  return out;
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
  setSettingsMsg('Settings load ho rahi hain…', '');
  try {
    const res = await fetch(backendUrl().replace(/\/$/, '') + '/settings?number=' + encodeURIComponent(number), { signal: AbortSignal.timeout(8000) });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || `Server error (${res.status})`);
    fillSettings(data.settings || {});
    setSettingsMsg('Settings load ho gayin — badal kar Save dabayein.', 'ok');
  } catch (e) {
    setSettingsMsg('Settings load nahi ho sakin: ' + e.message, 'err');
  }
}

async function saveSettings() {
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
        clearInterval(pairPollTimer);
        checkServer();
        showSettings(number);
        setMsg('Paired ho gaya! ✓ Neeche apni Settings set kar lein.', 'ok');
      }
    } catch { /* keep polling */ }
  }, 5000);
}

function backendUrl() {
  const saved = (localStorage.getItem('nawab_backend_url') || '').trim();
  // Same server serves both the page and the API, so default to this origin.
  return saved || DEFAULT_BACKEND_URL || window.location.origin;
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
      countdownEl.textContent = 'Code expired — generate a new one.';
      codeText.textContent = '--------';
      return;
    }
    countdownEl.textContent = `Expires in ${left}s`;
  }, 1000);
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
    if (data.paired) {
      serverStatus.textContent = 'Paired ✓';
      serverStatus.className = 'pill ok';
      // Agar number likha hua hai to settings panel dikhayein.
      const n = (phoneInput.value || pairedNumber || '').replace(/\D/g, '');
      if (n.length >= 7) showSettings(n);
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
    setMsg('Backend URL set nahi hai. Upar “Backend URL set karein” se apne bot server ka URL likhein — README me deploy steps hain.', 'err');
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
    codeText.textContent = data.code;
    codeBox.classList.remove('hidden');
    setMsg('Code mil gaya! WhatsApp > Linked Devices me type karein.', 'ok');
    startCountdown();
    watchForPair(number); // pair hote hi settings panel kholein
  } catch (e) {
    setMsg('Code nahi ban saka: ' + e.message, 'err');
  } finally {
    genBtn.disabled = false;
  }
}

genBtn.addEventListener('click', generate);
phoneInput.addEventListener('keydown', (e) => { if (e.key === 'Enter') generate(); });
$('copyBtn').addEventListener('click', async () => {
  try {
    await navigator.clipboard.writeText(codeText.textContent.trim());
    setMsg('Code copy ho gaya.', 'ok');
  } catch {
    setMsg('Copy nahi ho saka — code ko haath se likh lein.', 'err');
  }
});
$('saveBackend').addEventListener('click', () => {
  const v = backendInput.value.trim().replace(/\/$/, '');
  if (!v.startsWith('http')) {
    backendSaved.textContent = 'Sahi URL likhein, jo http(s) se shuru ho.';
    return;
  }
  localStorage.setItem('nawab_backend_url', v);
  backendSaved.textContent = 'Saved: ' + v;
  checkServer();
});
$('loadSettingsBtn').addEventListener('click', () => loadSettings(settingsNumber.value));
$('saveSettingsBtn').addEventListener('click', saveSettings);

backendInput.value = backendUrl();
if (backendUrl()) backendSaved.textContent = 'Saved: ' + backendUrl();
checkServer();
