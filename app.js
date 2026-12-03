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

let countdownTimer = null;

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

backendInput.value = backendUrl();
if (backendUrl()) backendSaved.textContent = 'Saved: ' + backendUrl();
checkServer();
