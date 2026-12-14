import express from 'express';
import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = process.env.PORT || 3000;
const DATA_DIR = path.join(__dirname, 'data');
const SEED_PATH = path.join(DATA_DIR, 'seed.json');
const STORE_PATH = path.join(DATA_DIR, 'store.json');

const sessions = new Map();

function loadStore() {
  if (!fs.existsSync(STORE_PATH)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
    fs.copyFileSync(SEED_PATH, STORE_PATH);
  }
  return JSON.parse(fs.readFileSync(STORE_PATH, 'utf8'));
}

function saveStore(store) {
  fs.writeFileSync(STORE_PATH, JSON.stringify(store, null, 2));
}

function parseCookies(req) {
  const out = {};
  const header = req.headers.cookie || '';
  for (const part of header.split(';')) {
    const trimmed = part.trim();
    if (!trimmed) continue;
    const eq = trimmed.indexOf('=');
    if (eq === -1) continue;
    out[trimmed.slice(0, eq)] = decodeURIComponent(trimmed.slice(eq + 1));
  }
  return out;
}

function currentUser(req) {
  const token = parseCookies(req).session;
  if (!token) return null;
  return sessions.get(token) || null;
}

function requireUser(req, res, next) {
  const user = currentUser(req);
  if (!user) return res.status(401).json({ error: '로그인이 필요합니다.' });
  req.user = user;
  next();
}

function publicUser(user) {
  return { id: user.id, role: user.role, displayName: user.displayName };
}

function startSession(res, user) {
  const token = crypto.randomBytes(24).toString('hex');
  sessions.set(token, publicUser(user));
  const secure = process.env.NODE_ENV === 'production' ? '; Secure' : '';
  res.setHeader(
    'Set-Cookie',
    `session=${token}; HttpOnly; Path=/; SameSite=Lax; Max-Age=${60 * 60 * 24 * 7}${secure}`
  );
  res.json(publicUser(user));
}

const app = express();
app.disable('x-powered-by');
app.use(express.json({ limit: '256kb' }));

app.get('/api/health', (_req, res) => {
  res.json({ ok: true });
});

app.post('/api/login', (req, res) => {
  const id = String(req.body?.id || '').trim();
  const password = String(req.body?.password || '');
  const store = loadStore();
  const user = store.users.find((u) => u.id === id && u.password === password);
  if (!user) {
    return res.status(401).json({ error: '아이디 또는 비밀번호가 올바르지 않습니다.' });
  }
  startSession(res, user);
});

app.post('/api/register', (req, res) => {
  const id = String(req.body?.id || '').trim().toLowerCase();
  const password = String(req.body?.password || '');
  if (!/^[a-z0-9_-]{3,20}$/.test(id)) {
    return res.status(400).json({ error: '아이디는 영문 소문자, 숫자, 밑줄(_) 또는 하이픈(-)으로 3~20자 입력하세요.' });
  }
  if (password.length < 8 || password.length > 128) {
    return res.status(400).json({ error: '비밀번호는 8~128자로 입력하세요.' });
  }

  const store = loadStore();
  if (store.users.some((user) => user.id.toLowerCase() === id)) {
    return res.status(409).json({ error: '이미 사용 중인 아이디입니다.' });
  }

  const user = { id, password, role: 'user', displayName: id };
  store.users.push(user);
  saveStore(store);
  res.status(201);
  startSession(res, user);
});

app.post('/api/logout', (req, res) => {
  const token = parseCookies(req).session;
  if (token) sessions.delete(token);
  res.setHeader('Set-Cookie', 'session=; HttpOnly; Path=/; Max-Age=0; SameSite=Lax');
  res.json({ ok: true });
});

app.get('/api/me', requireUser, (req, res) => {
  res.json(req.user);
});

app.get('/api/contents', requireUser, (_req, res) => {
  const store = loadStore();
  const contents = [...store.contents].sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1));
  res.json(contents);
});

app.post('/api/contents', requireUser, (req, res) => {
  if (req.user.role !== 'admin') return res.status(403).json({ error: '관리자만 글을 등록할 수 있습니다.' });
  const title = String(req.body?.title || '').trim();
  const body = String(req.body?.body || '').trim();
  if (!title || !body) return res.status(400).json({ error: '제목과 내용을 입력하세요.' });
  const store = loadStore();
  const item = {
    id: `c${crypto.randomBytes(4).toString('hex')}`,
    title: title.slice(0, 80),
    body: body.slice(0, 2000),
    author: req.user.id,
    createdAt: new Date().toISOString(),
  };
  store.contents.push(item);
  saveStore(store);
  res.status(201).json(item);
});

app.delete('/api/contents/:id', requireUser, (req, res) => {
  if (req.user.role !== 'admin') return res.status(403).json({ error: '관리자만 글을 삭제할 수 있습니다.' });
  const store = loadStore();
  const before = store.contents.length;
  store.contents = store.contents.filter((c) => c.id !== req.params.id);
  if (store.contents.length === before) return res.status(404).json({ error: '글을 찾을 수 없습니다.' });
  saveStore(store);
  res.json({ ok: true });
});

app.get('/api/scores', requireUser, (req, res) => {
  const store = loadStore();
  let list = store.scores;
  if (req.query.mine === '1') list = list.filter((s) => s.userId === req.user.id);
  list = [...list].sort((a, b) => b.score - a.score || (a.date < b.date ? 1 : -1));
  res.json(list);
});

app.post('/api/scores', requireUser, (req, res) => {
  const run = req.body || {};
  if (!run.scenarioId || typeof run.score !== 'number' || !Number.isFinite(run.score)) {
    return res.status(400).json({ error: '점수 형식이 올바르지 않습니다.' });
  }
  const store = loadStore();
  const saved = {
    id: `s${crypto.randomBytes(4).toString('hex')}`,
    userId: req.user.id,
    scenarioId: String(run.scenarioId).slice(0, 64),
    scenarioName: String(run.scenarioName || run.scenarioId).slice(0, 80),
    score: Math.round(run.score),
    accuracy: Number(run.accuracy) || 0,
    hits: Number(run.hits) || 0,
    misses: Number(run.misses) || 0,
    kills: Number(run.kills) || 0,
    duration: Number(run.duration) || 0,
    date: typeof run.date === 'string' ? run.date : new Date().toISOString(),
  };
  store.scores.push(saved);
  if (store.scores.length > 2000) store.scores.splice(0, store.scores.length - 2000);
  saveStore(store);
  res.status(201).json(saved);
});

app.use('/api', (_req, res) => {
  res.status(404).json({ error: 'not found' });
});

const dist = path.join(__dirname, 'dist');
app.use(express.static(dist));
app.get('*', (_req, res) => {
  res.sendFile(path.join(dist, 'index.html'));
});

loadStore();
app.listen(PORT, () => {
  console.log(`AimForge server listening on ${PORT}`);
});
