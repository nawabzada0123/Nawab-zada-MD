# NAWAB ZADA MD

Apna WhatsApp **Multi-Device (MD)** bot — AHMAD-MD jaisa flow, apna code, apna server.

> ⚠️ **Unofficial bot hai.** Ye WhatsApp ka official product nahi hai. Baileys library WhatsApp Web protocol use karti hai. WhatsApp aise numbers ko **ban kar sakta hai**. Sirf **TEST number** se pair karein — apna main number kabhi na lagayein.

## Ye kya hai?

- **Pairing site** (`pair-site/`): number likhein → 8-harf ka pairing code milta hai (30 second me expire).
- **Bot backend** (`bot/`): Node.js + Express + `@whiskeysockets/baileys`. Bot aapke WhatsApp se **linked device** ki tarah connect hota hai — bilkul WhatsApp Web ki tarah. Phone off ho tab bhi bot chalta hai, jab tak server chal raha ho.

## Pairing kaise kaam karta hai?

1. User site par number likhta hai (country code ke saath, masalan `923001234567`).
2. Site backend ko `POST /pair { number }` bhejti hai.
3. Backend `sock.requestPairingCode(number)` call karta hai — code **WhatsApp** banata hai, hum nahi.
4. User WhatsApp me jata hai: **Settings → Linked Devices → Link a Device → Link with phone number instead** → code type karta hai.
5. Session `session/` folder me save ho jati hai (gitignored). Dobara pair karne ki zaroorat nahi — jab tak session delete na ho ya logout na ho.

## Backup kya hai? (saaf baat)

- **Session ka koi download backup nahi hai.** Session sirf us server par hoti hai jis se pair kiya. Server wipe / reinstall ho to **dobara pair** karna hoga.
- AHMAD-MD ka backup uske **100 Heroku servers** hain. Hamara Phase 1 me **sirf 1 server** hai — isliye 1 server down ho to bot band ho jayega, jab tak server wapas na aaye.
- Free hosting (Render free tier) **sleep** karta hai — 15 min bina traffic ke baad band, pehli request par ~1 min me jaagta hai. 24/7 ke liye paid VPS (~$5–6/month) chahiye hota hai.

## Phase 1 me kya hai

| Feature | Status |
|---|---|
| Pairing site (number → code, 30s countdown, copy) | ✅ Tayyar |
| `.menu`, `.ping`, `.owner` | ✅ Tayyar |
| `.sticker` (photo/video → sticker) | ✅ Tayyar |
| `.ai <sawal>` | ⚠️ Key lagne par (bina key ke saaf bata deta hai, fake jawab nahi deta) |
| `.download <link>` | ⚠️ API lagne par (bina API ke saaf bata deta hai) |
| Anti-delete (text) | ✅ Tayyar — delete hua text dobara dikhata hai |
| Group welcome / goodbye | ✅ Tayyar |
| Auto-reconnect | ✅ Tayyar |
| Games | ❌ Phase 2 |

## Files

```
nawab-zada-md/
├── README.md            — ye file
├── package.json         — deps + scripts
├── .env.example         — env vars ki misaal (asli .env kabhi commit na karein)
├── .gitignore           — session/, .env, node_modules
├── bot/
│   ├── index.js         — Express server + Baileys socket + /pair, /status, /logout
│   └── commands.js      — .menu/.ping/.owner/.sticker/.ai/.download
└── pair-site/
    ├── index.html       — pairing page (original design, Navy+Gold)
    ├── style.css
    └── app.js           — backend ko /pair call karta hai
```

## Local test (bina pair kiye)

```bash
cd nawab-zada-md
npm install
npm run check        # syntax check: index.js, commands.js, app.js
npm start            # http://localhost:3000
curl http://localhost:3000/        # {"bot":"NAWAB ZADA MD","status":"ok",...}
curl http://localhost:3000/status  # {"paired":false,...}
```

Pair test **sirf tab karein jab aapke paas TEST number ho** — `POST /pair` kabhi main number par na chalain.

## Free deploy (koi paisa nahi)

Heroku ka **free tier khatam ho chuka hai** — isliye AHMAD-MD wale 100 Heroku servers free nahi hain. Hamara free plan:

### 1. Backend — Render (free tier)
1. Code ko apne GitHub repo me daalein (session/ aur .env **mat** daalein).
2. [render.com](https://render.com) par free account → New → Web Service → repo connect karein.
3. Settings: Build Command `npm install`, Start Command `npm start`, Plan **Free**.
4. Environment variables (Render dashboard me): `OWNER_NUMBER` likhein, baaki khaali chhor dein.
5. Deploy ke baad URL milega, masalan `https://nawab-zada-md.onrender.com` — ye aapka backend URL hai.
6. Note: free tier sleep karta hai. UptimeRobot jaisi free ping service se har 10 min `/` ko ping karke jaagta rakha ja sakta hai (ye bhi free hai).

### 2. Frontend — Vercel (free)
1. `pair-site/` folder ko Vercel par deploy karein (ya poora repo, root directory `pair-site`).
2. Site khulne par **Backend URL** wale box me Render ka URL likhein → Save. (Ye sirf browser me save hota hai.)
3. Ya `pair-site/app.js` me `DEFAULT_BACKEND_URL` me Render URL likh kar dobara deploy karein — phir har visitor ko khud URL nahi likhna padega.

## Env vars

| Var | Zaroori? | Kaam |
|---|---|---|
| `PORT` | Nahi (default 3000) | Server port |
| `OWNER_NUMBER` | Haan (`.owner` ke liye) | Owner number, digits only |
| `AI_API_KEY` / `AI_API_URL` / `AI_MODEL` | Nahi | `.ai` ke liye free AI key (Groq / Gemini free tier) |
| `DOWNLOADER_API_URL` | Nahi | `.download` ke liye |
| `PUBLIC_URL` | Nahi | Backend ka public URL (note ke liye) |

## Pair karne ke steps (TEST number se)

1. Backend deploy karein (upar), pairing site kholein.
2. TEST number likhein → **Generate Pair Code**.
3. TEST number wale phone par WhatsApp → Settings → Linked Devices → Link a Device → **Link with phone number instead** → code type karein (30 second ke andar).
4. Kisi chat me `.menu` likhein — bot jawab dega.

## Limits (imaandari se)

- 1 server, 1 session (Phase 1). AHMAD-MD ke 100 servers jaisa scale nahi.
- Free Render sleep karta hai; 24/7 ke liye VPS chahiye.
- Session backup nahi — server wipe = dobara pair.
- `.ai` aur `.download` bina key/API ke kaam nahi karte — aur bina key ke fake jawab **nahi** dete.
- Unofficial hone ki wajah se ban ka risk hamesha rehta hai — chahe kitna bhi ahtiyaat karein.

## Agle steps (Phase 2, jab Phase 1 test ho jaye)

- Games (.tictactoe, .quiz), YouTube/TikTok downloader API lagana, AI key lagana, 2–3 servers tak scale, session backup ka tareeqa (encrypted creds export — sirf owner ke liye).
