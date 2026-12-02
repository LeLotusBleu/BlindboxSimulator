const express = require('express');
const crypto = require('crypto');
const path = require('path');
const { DatabaseSync } = require('node:sqlite');

const PORT = process.env.PORT || 4000;
const BOX_PRICE = 50;
const START_COINS = 200;
const DAILY_BONUS = 50;
const DAY_MS = 24 * 60 * 60 * 1000;

const db = new DatabaseSync(process.env.DB_PATH || path.join(__dirname, 'blindbox.db'));
db.exec(`
  PRAGMA journal_mode = WAL;
  PRAGMA foreign_keys = ON;
  CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY, username TEXT UNIQUE NOT NULL COLLATE NOCASE,
    salt TEXT NOT NULL, hash TEXT NOT NULL, coins INTEGER NOT NULL,
    last_daily INTEGER NOT NULL DEFAULT 0
  );
  CREATE TABLE IF NOT EXISTS sessions (
    token TEXT PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    expires INTEGER NOT NULL
  );
  CREATE TABLE IF NOT EXISTS items (
    id INTEGER PRIMARY KEY, meme_id INTEGER NOT NULL,
    owner_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    created INTEGER NOT NULL
  );
  CREATE TABLE IF NOT EXISTS listings (
    id INTEGER PRIMARY KEY, item_id INTEGER UNIQUE NOT NULL REFERENCES items(id) ON DELETE CASCADE,
    seller_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    price INTEGER NOT NULL, created INTEGER NOT NULL
  );
`);

// ---------- Meme catalog (art is generated as SVG, so no image files needed) ----------
const MEMES = [
  { name: 'Grumpy Monday', top: 'MONDAY AGAIN', bottom: 'NO.', rarity: 'common', bg: '#f4a261', fur: '#6d6875', face: 'grumpy' },
  { name: 'Judgy Cat', top: 'YOU CALL THAT', bottom: 'A SALAD?', rarity: 'common', bg: '#a8dadc', fur: '#e9c46a', face: 'smug' },
  { name: 'Loaf Mode', top: 'LOAF', bottom: 'ENGAGED', rarity: 'common', bg: '#ffe8d6', fur: '#cb997e', face: 'sleepy' },
  { name: 'Hungry Boi', top: 'FEED ME', bottom: 'IT HAS BEEN 4 MIN', rarity: 'common', bg: '#bde0fe', fur: '#ffb703', face: 'shock' },
  { name: 'Zoomies', top: '3 AM', bottom: 'ZOOMIES', rarity: 'common', bg: '#d8f3dc', fur: '#adb5bd', face: 'shock' },
  { name: 'Sleepy Beans', top: 'ONE MORE', bottom: 'NAP', rarity: 'common', bg: '#cdb4db', fur: '#f1faee', face: 'sleepy' },
  { name: 'Keyboard Cat', top: 'I SAT ON', bottom: 'YOUR KEYBOARD', rarity: 'uncommon', bg: '#90e0ef', fur: '#343a40', face: 'smug' },
  { name: 'Table Pusher', top: 'WATCH ME', bottom: 'PUSH THIS CUP', rarity: 'uncommon', bg: '#ffd6a5', fur: '#e76f51', face: 'smug' },
  { name: 'Box Logic', top: 'IF I FITS', bottom: 'I SITS', rarity: 'uncommon', bg: '#caffbf', fur: '#8d99ae', face: 'sleepy' },
  { name: 'Vet Visit', top: 'BETRAYAL', bottom: 'ABSOLUTE BETRAYAL', rarity: 'uncommon', bg: '#ffadad', fur: '#f8f9fa', face: 'shock' },
  { name: 'Door Dilemma', top: 'IN', bottom: 'OUT. IN. OUT.', rarity: 'uncommon', bg: '#bdb2ff', fur: '#ffc971', face: 'grumpy' },
  { name: 'Tax Cat', top: 'TAXES DUE', bottom: 'PAY IN TREATS', rarity: 'rare', bg: '#264653', fur: '#e9c46a', face: 'grumpy', dark: true },
  { name: 'CEO Cat', top: 'SYNERGY', bottom: 'MEOWTING AT 9', rarity: 'rare', bg: '#14213d', fur: '#fca311', face: 'smug', dark: true },
  { name: 'Chaos Gremlin', top: 'I DID', bottom: 'A CHAOS', rarity: 'rare', bg: '#3d0066', fur: '#9d4edd', face: 'shock', dark: true },
  { name: 'Void Stare', top: 'THE VOID', bottom: 'STARES BACK', rarity: 'rare', bg: '#1b1b2f', fur: '#2b2d42', face: 'smug', dark: true },
  { name: 'Golden Floof', top: 'BEHOLD', bottom: 'THE GOLDEN FLOOF', rarity: 'legendary', bg: '#ffd166', fur: '#fff3b0', face: 'smug', glow: true },
  { name: 'Cosmic Meowster', top: 'ONE WITH', bottom: 'THE UNIVERSE', rarity: 'legendary', bg: '#240046', fur: '#c77dff', face: 'sleepy', glow: true, dark: true },
];
const RARITY_WEIGHTS = { common: 60, uncommon: 25, rare: 12, legendary: 3 };

function faceSvg(kind, dark) {
  const ink = '#1d1d1d';
  const eyeWhite = '#fff';
  switch (kind) {
    case 'grumpy':
      return `<ellipse cx="85" cy="105" rx="13" ry="11" fill="${eyeWhite}"/><ellipse cx="135" cy="105" rx="13" ry="11" fill="${eyeWhite}"/>
        <circle cx="87" cy="108" r="5" fill="${ink}"/><circle cx="133" cy="108" r="5" fill="${ink}"/>
        <path d="M68 92 L98 100 M152 92 L122 100" stroke="${ink}" stroke-width="5" stroke-linecap="round"/>
        <path d="M95 138 Q110 126 125 138" stroke="${ink}" stroke-width="4" fill="none" stroke-linecap="round"/>`;
    case 'smug':
      return `<path d="M72 108 Q85 98 98 108" stroke="${ink}" stroke-width="5" fill="none" stroke-linecap="round"/>
        <path d="M122 108 Q135 98 148 108" stroke="${ink}" stroke-width="5" fill="none" stroke-linecap="round"/>
        <path d="M92 132 Q110 148 128 132" stroke="${ink}" stroke-width="4" fill="none" stroke-linecap="round"/>`;
    case 'sleepy':
      return `<path d="M72 106 Q85 116 98 106" stroke="${ink}" stroke-width="5" fill="none" stroke-linecap="round"/>
        <path d="M122 106 Q135 116 148 106" stroke="${ink}" stroke-width="5" fill="none" stroke-linecap="round"/>
        <ellipse cx="110" cy="136" rx="5" ry="4" fill="${ink}"/>`;
    default: // shock
      return `<circle cx="85" cy="104" r="15" fill="${eyeWhite}"/><circle cx="135" cy="104" r="15" fill="${eyeWhite}"/>
        <circle cx="85" cy="104" r="4" fill="${ink}"/><circle cx="135" cy="104" r="4" fill="${ink}"/>
        <ellipse cx="110" cy="140" rx="9" ry="12" fill="${ink}"/>`;
  }
}

function memeSvg(i) {
  const m = MEMES[i];
  const txt = m.dark || m.glow ? '#fff' : '#fff';
  const glow = m.glow
    ? `<defs><radialGradient id="g"><stop offset="0%" stop-color="#fff" stop-opacity=".8"/><stop offset="100%" stop-color="#fff" stop-opacity="0"/></radialGradient></defs><circle cx="110" cy="115" r="100" fill="url(#g)"/>`
    : '';
  const caption = (t, y) =>
    `<text x="110" y="${y}" text-anchor="middle" font-family="Impact, 'Arial Black', sans-serif" font-size="${t.length > 14 ? 17 : 24}" fill="${txt}" stroke="#000" stroke-width="3" paint-order="stroke" stroke-linejoin="round">${t}</text>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 220 220">
    <rect width="220" height="220" fill="${m.bg}"/>${glow}
    <polygon points="50,80 62,28 98,62" fill="${m.fur}"/><polygon points="170,80 158,28 122,62" fill="${m.fur}"/>
    <polygon points="60,70 66,42 84,60" fill="#ffb3c1"/><polygon points="160,70 154,42 136,60" fill="#ffb3c1"/>
    <ellipse cx="110" cy="112" rx="68" ry="58" fill="${m.fur}"/>
    ${faceSvg(m.face, m.dark)}
    <polygon points="104,122 116,122 110,130" fill="#ff8fa3"/>
    <path d="M40 118 L72 124 M40 134 L72 132 M180 118 L148 124 M180 134 L148 132" stroke="#00000055" stroke-width="2" stroke-linecap="round"/>
    ${caption(m.top, 24)}${caption(m.bottom, 206)}
  </svg>`;
}

// ---------- Helpers ----------
const now = () => Date.now();
// Async scrypt runs on the libuv threadpool instead of blocking the event loop.
// Parameters are the defaults of scryptSync, so previously stored hashes still verify.
const hashPw = (pw, salt) => new Promise((resolve, reject) =>
  crypto.scrypt(pw, salt, 64, (err, key) => (err ? reject(err) : resolve(key.toString('hex')))));
const DUMMY_SALT = crypto.randomBytes(16).toString('hex');

// Minimal in-memory fixed-window limiter. State is per process and lost on restart.
// Keyed on req.ip, so behind a reverse proxy set `trust proxy` or every client shares one bucket.
function makeLimiter({ windowMs, max }) {
  const hits = new Map(); // key -> { count, reset }
  setInterval(() => { const t = Date.now(); for (const [k, v] of hits) if (v.reset <= t) hits.delete(k); }, 60000).unref();
  return {
    // Throws 429 (with Retry-After) if the key is over its limit.
    check(res, key) {
      const e = hits.get(key);
      if (e && e.reset > Date.now() && e.count >= max) {
        res.setHeader('Retry-After', Math.ceil((e.reset - Date.now()) / 1000));
        throw new HttpError(429, 'Too many attempts, please try again later');
      }
    },
    hit(key) {
      let e = hits.get(key);
      if (!e || e.reset <= Date.now()) { e = { count: 0, reset: Date.now() + windowMs }; hits.set(key, e); }
      e.count++;
    },
    reset(key) { hits.delete(key); },
  };
}
const loginIpLimit = makeLimiter({ windowMs: 15 * 60000, max: 30 });    // all login attempts per IP
const loginUserLimit = makeLimiter({ windowMs: 15 * 60000, max: 5 });   // failed attempts per username
const registerIpLimit = makeLimiter({ windowMs: 60 * 60000, max: 10 }); // registrations per IP
const wrapAsync = (fn) => (req, res, next) => { fn(req, res, next).catch(next); };
function pickMeme() {
  const total = Object.values(RARITY_WEIGHTS).reduce((a, b) => a + b, 0);
  let r = Math.random() * total, rarity = 'common';
  for (const [k, w] of Object.entries(RARITY_WEIGHTS)) { if ((r -= w) < 0) { rarity = k; break; } }
  const pool = MEMES.map((m, i) => [m, i]).filter(([m]) => m.rarity === rarity);
  return pool[crypto.randomInt(pool.length)][1];
}
function tx(fn) {
  db.exec('BEGIN IMMEDIATE');
  try { const r = fn(); db.exec('COMMIT'); return r; }
  catch (e) { db.exec('ROLLBACK'); throw e; }
}
class HttpError extends Error { constructor(status, msg) { super(msg); this.status = status; } }
const publicUser = (u) => ({ id: u.id, username: u.username, coins: u.coins, dailyReady: now() - u.last_daily >= DAY_MS });
const itemView = (row) => ({ id: row.id, memeId: row.meme_id, name: MEMES[row.meme_id].name, rarity: MEMES[row.meme_id].rarity });

// ---------- App ----------
const app = express();
app.use(express.json({ limit: '10kb' }));
app.use(express.static(path.join(__dirname, 'public')));

app.use((req, res, next) => {
  const cookie = (req.headers.cookie || '').split(';').map((s) => s.trim()).find((s) => s.startsWith('sid='));
  if (cookie) {
    const token = cookie.slice(4);
    const row = db.prepare(`SELECT u.* FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token = ? AND s.expires > ?`).get(token, now());
    if (row) { req.user = row; req.token = token; }
  }
  next();
});
const auth = (req, res, next) => (req.user ? next() : next(new HttpError(401, 'Please log in')));
const wrap = (fn) => (req, res, next) => { try { fn(req, res, next); } catch (e) { next(e); } };
const intParam = (v, name) => { const n = Number(v); if (!Number.isInteger(n) || n < 1) throw new HttpError(400, `Invalid ${name}`); return n; };
const priceOf = (v) => { const n = Number(v); if (!Number.isInteger(n) || n < 1 || n > 100000) throw new HttpError(400, 'Price must be a whole number from 1 to 100000'); return n; };

function startSession(res, userId) {
  const token = crypto.randomBytes(32).toString('hex');
  db.prepare('INSERT INTO sessions (token, user_id, expires) VALUES (?,?,?)').run(token, userId, now() + 7 * DAY_MS);
  res.setHeader('Set-Cookie', `sid=${token}; HttpOnly; SameSite=Lax; Path=/; Max-Age=${7 * 86400}`);
}

app.get('/art/:id.svg', (req, res) => {
  const i = Number(req.params.id);
  if (!Number.isInteger(i) || !MEMES[i]) return res.status(404).end();
  res.type('image/svg+xml').set('Cache-Control', 'public, max-age=86400').send(memeSvg(i));
});

// Auth (Create account / Login / Logout / Delete account)
app.post('/api/register', wrapAsync(async (req, res) => {
  registerIpLimit.check(res, req.ip);
  const { username, password } = req.body || {};
  if (typeof username !== 'string' || !/^[A-Za-z0-9_]{3,20}$/.test(username)) throw new HttpError(400, 'Username: 3-20 letters, numbers or _');
  if (typeof password !== 'string' || password.length < 6 || password.length > 100) throw new HttpError(400, 'Password must be 6-100 characters');
  registerIpLimit.hit(req.ip);
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = await hashPw(password, salt);
  try {
    const r = db.prepare('INSERT INTO users (username, salt, hash, coins) VALUES (?,?,?,?)').run(username, salt, hash, START_COINS);
    startSession(res, Number(r.lastInsertRowid));
    res.status(201).json(publicUser(db.prepare('SELECT * FROM users WHERE id = ?').get(r.lastInsertRowid)));
  } catch (e) {
    if (/UNIQUE/.test(e.message)) throw new HttpError(409, 'Username already taken');
    throw e;
  }
}));

app.post('/api/login', wrapAsync(async (req, res) => {
  const { username, password } = req.body || {};
  const valid = typeof username === 'string' && typeof password === 'string';
  const userKey = valid ? username : '';
  loginIpLimit.check(res, req.ip);
  loginUserLimit.check(res, userKey);
  loginIpLimit.hit(req.ip);
  const u = valid ? db.prepare('SELECT * FROM users WHERE username = ?').get(username) : null;
  // Always run one scrypt (dummy salt for unknown users) so timing does not reveal whether the user exists.
  const computed = Buffer.from(await hashPw(valid ? password : '', u ? u.salt : DUMMY_SALT), 'hex');
  const stored = u ? Buffer.from(u.hash, 'hex') : Buffer.alloc(computed.length);
  const ok = crypto.timingSafeEqual(computed, stored) && !!u;
  if (!ok) { loginUserLimit.hit(userKey); throw new HttpError(401, 'Wrong username or password'); }
  loginUserLimit.reset(userKey);
  startSession(res, u.id);
  res.json(publicUser(u));
}));

app.post('/api/logout', wrap((req, res) => {
  if (req.token) db.prepare('DELETE FROM sessions WHERE token = ?').run(req.token);
  res.setHeader('Set-Cookie', 'sid=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0');
  res.json({ ok: true });
}));

app.get('/api/me', wrap((req, res) => res.json(req.user ? publicUser(req.user) : null)));

app.delete('/api/me', auth, wrap((req, res) => {
  db.prepare('DELETE FROM users WHERE id = ?').run(req.user.id); // cascades to items, listings, sessions
  res.setHeader('Set-Cookie', 'sid=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0');
  res.json({ ok: true });
}));

app.post('/api/daily', auth, wrap((req, res) => {
  const u = tx(() => {
    const cur = db.prepare('SELECT * FROM users WHERE id = ?').get(req.user.id);
    if (now() - cur.last_daily < DAY_MS) throw new HttpError(400, 'Daily bonus already claimed');
    db.prepare('UPDATE users SET coins = coins + ?, last_daily = ? WHERE id = ?').run(DAILY_BONUS, now(), cur.id);
    return db.prepare('SELECT * FROM users WHERE id = ?').get(cur.id);
  });
  res.json(publicUser(u));
}));

// Blind box
app.get('/api/catalog', (req, res) => res.json({ boxPrice: BOX_PRICE, weights: RARITY_WEIGHTS, total: MEMES.length }));

app.post('/api/box/open', auth, wrap((req, res) => {
  const result = tx(() => {
    const cur = db.prepare('SELECT * FROM users WHERE id = ?').get(req.user.id);
    if (cur.coins < BOX_PRICE) throw new HttpError(402, `Not enough coins (a box costs ${BOX_PRICE})`);
    db.prepare('UPDATE users SET coins = coins - ? WHERE id = ?').run(BOX_PRICE, cur.id);
    const memeId = pickMeme();
    const r = db.prepare('INSERT INTO items (meme_id, owner_id, created) VALUES (?,?,?)').run(memeId, cur.id, now());
    return { item: itemView({ id: Number(r.lastInsertRowid), meme_id: memeId }), coins: cur.coins - BOX_PRICE };
  });
  res.json(result);
}));

// Inventory (Read)
app.get('/api/inventory', auth, wrap((req, res) => {
  const rows = db.prepare(`
    SELECT i.id, i.meme_id, l.id AS listing_id, l.price FROM items i
    LEFT JOIN listings l ON l.item_id = i.id WHERE i.owner_id = ? ORDER BY i.id DESC`).all(req.user.id);
  res.json(rows.map((r) => ({ ...itemView(r), listingId: r.listing_id, price: r.price })));
}));

// Marketplace: Create / Read / Update / Delete listings, plus Buy
app.get('/api/market', wrap((req, res) => {
  const rows = db.prepare(`
    SELECT l.id, l.price, l.seller_id, u.username AS seller, i.id AS item_id, i.meme_id
    FROM listings l JOIN items i ON i.id = l.item_id JOIN users u ON u.id = l.seller_id
    ORDER BY l.id DESC LIMIT 200`).all();
  res.json(rows.map((r) => ({
    id: r.id, price: r.price, seller: r.seller, mine: req.user ? r.seller_id === req.user.id : false,
    item: itemView({ id: r.item_id, meme_id: r.meme_id }),
  })));
}));

app.post('/api/market', auth, wrap((req, res) => {
  const itemId = intParam(req.body?.itemId, 'item');
  const price = priceOf(req.body?.price);
  tx(() => {
    const item = db.prepare('SELECT * FROM items WHERE id = ? AND owner_id = ?').get(itemId, req.user.id);
    if (!item) throw new HttpError(404, 'You do not own that item');
    if (db.prepare('SELECT 1 FROM listings WHERE item_id = ?').get(itemId)) throw new HttpError(409, 'Already listed');
    db.prepare('INSERT INTO listings (item_id, seller_id, price, created) VALUES (?,?,?,?)').run(itemId, req.user.id, price, now());
  });
  res.status(201).json({ ok: true });
}));

app.patch('/api/market/:id', auth, wrap((req, res) => {
  const id = intParam(req.params.id, 'listing');
  const price = priceOf(req.body?.price);
  const r = db.prepare('UPDATE listings SET price = ? WHERE id = ? AND seller_id = ?').run(price, id, req.user.id);
  if (!r.changes) throw new HttpError(404, 'Listing not found');
  res.json({ ok: true });
}));

app.delete('/api/market/:id', auth, wrap((req, res) => {
  const id = intParam(req.params.id, 'listing');
  const r = db.prepare('DELETE FROM listings WHERE id = ? AND seller_id = ?').run(id, req.user.id);
  if (!r.changes) throw new HttpError(404, 'Listing not found');
  res.json({ ok: true });
}));

app.post('/api/market/:id/buy', auth, wrap((req, res) => {
  const id = intParam(req.params.id, 'listing');
  const coins = tx(() => {
    const l = db.prepare('SELECT * FROM listings WHERE id = ?').get(id);
    if (!l) throw new HttpError(404, 'Listing no longer exists');
    if (l.seller_id === req.user.id) throw new HttpError(400, 'You cannot buy your own listing');
    const buyer = db.prepare('SELECT * FROM users WHERE id = ?').get(req.user.id);
    if (buyer.coins < l.price) throw new HttpError(402, 'Not enough coins');
    db.prepare('UPDATE users SET coins = coins - ? WHERE id = ?').run(l.price, buyer.id);
    db.prepare('UPDATE users SET coins = coins + ? WHERE id = ?').run(l.price, l.seller_id);
    db.prepare('UPDATE items SET owner_id = ? WHERE id = ?').run(buyer.id, l.item_id);
    db.prepare('DELETE FROM listings WHERE id = ?').run(l.id);
    return buyer.coins - l.price;
  });
  res.json({ ok: true, coins });
}));

app.use('/api', (req, res) => res.status(404).json({ error: 'Not found' }));
app.use((err, req, res, next) => {
  if (err instanceof HttpError) return res.status(err.status).json({ error: err.message });
  if (err.type === 'entity.parse.failed') return res.status(400).json({ error: 'Bad JSON' });
  console.error(err);
  res.status(500).json({ error: 'Server error' });
});

app.listen(PORT, () => console.log(`Blind box app on http://localhost:${PORT}`));
