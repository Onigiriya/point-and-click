import * as store from './storage.js';

let currentUser = null;
const SCENARIO_NAMES = {
  gridshot: '그리드샷',
  tilefrenzy: '타일 광란',
  sixshot: '식스샷',
  microshot: '마이크로샷',
  spidershot: '스파이더샷',
  motionstrike: '모션 스트라이크',
  popcorn: '팝콘',
  bounceshot: '바운스샷',
  flickshot: '플릭샷',
  dodgeshot: '닷지샷',
  strafetrack: '좌우 이동 추적',
  airtrack: '공중 표적 추적',
  ascendedtrack: '점프 표적 추적',
  switchtrack: '표적 전환',
  reflexshot: '반사 신경 사격',
};

async function readJson(res) {
  try {
    return await res.json();
  } catch {
    return {};
  }
}

export function getUser() {
  return currentUser;
}

export async function ensureSession() {
  let me = { ok: false };
  try {
    me = await fetch('/api/me');
  } catch {
    me = { ok: false };
  }
  if (me.ok) {
    currentUser = await me.json();
    await pullMyScores();
    hideLogin();
    return currentUser;
  }

  const screen = document.getElementById('login-screen');
  const form = document.getElementById('login-form');
  const error = document.getElementById('login-error');
  const idInput = document.getElementById('login-id');
  const passwordInput = document.getElementById('login-password');
  const submitButton = form.querySelector('[type="submit"]');
  const modeToggle = document.getElementById('login-mode-toggle');
  const description = document.getElementById('login-description');
  const accountHints = document.getElementById('login-accounts');
  let registerMode = false;

  function updateAuthMode() {
    error.textContent = '';
    submitButton.textContent = registerMode ? '회원가입' : '로그인';
    modeToggle.textContent = registerMode ? '이미 계정이 있으신가요? 로그인' : '계정이 없으신가요? 회원가입';
    description.textContent = registerMode
      ? '새 계정을 만들 아이디와 비밀번호를 입력하세요.'
      : '아이디와 비밀번호로 로그인하세요.';
    passwordInput.autocomplete = registerMode ? 'new-password' : 'current-password';
    accountHints.classList.toggle('hidden', registerMode);
  }

  modeToggle.addEventListener('click', () => {
    registerMode = !registerMode;
    updateAuthMode();
  });

  screen.classList.remove('hidden');

  return new Promise((resolve) => {
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      error.textContent = '';
      const id = idInput.value.trim();
      const password = passwordInput.value;
      if (registerMode && !/^[a-zA-Z0-9_-]{3,20}$/.test(id)) {
        error.textContent = '아이디는 영문 소문자, 숫자, 밑줄(_) 또는 하이픈(-)으로 3~20자 입력하세요.';
        return;
      }
      if (registerMode && (password.length < 8 || password.length > 128)) {
        error.textContent = '비밀번호는 8~128자로 입력하세요.';
        return;
      }

      const res = await fetch(registerMode ? '/api/register' : '/api/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id, password }),
      });
      const data = await readJson(res);
      if (!res.ok) {
        error.textContent = data.error || '로그인에 실패했습니다.';
        return;
      }
      currentUser = data;
      await pullMyScores();
      hideLogin();
      resolve(currentUser);
    });
  });
}

async function pullMyScores() {
  const res = await fetch('/api/scores?mine=1');
  if (!res.ok) return;
  const scores = await res.json();
  store.replaceRuns(scores.map((s) => ({
    scenarioId: s.scenarioId,
    scenarioName: s.scenarioName,
    score: s.score,
    accuracy: s.accuracy,
    hits: s.hits,
    misses: s.misses,
    kills: s.kills,
    duration: s.duration,
    date: s.date,
  })));
}

function hideLogin() {
  document.getElementById('login-screen').classList.add('hidden');
}

export function mountAccount(user) {
  const bar = document.getElementById('account-bar');
  if (!bar) return;
  const displayName = user.id === 'test' ? '테스트 사용자' : user.id === 'admin' ? '관리자' : user.displayName;
  bar.innerHTML = `<b>${escapeHtml(displayName)}</b> · ${escapeHtml(user.id)} · ${user.role === 'admin' ? '관리자' : '사용자'}`;
  document.getElementById('btn-logout')?.addEventListener('click', async () => {
    await fetch('/api/logout', { method: 'POST' });
    location.reload();
  });
}

export async function renderBoard() {
  const user = currentUser;
  const form = document.getElementById('content-form');
  form.classList.toggle('hidden', user?.role !== 'admin');

  const [contentsRes, scoresRes] = await Promise.all([
    fetch('/api/contents'),
    fetch('/api/scores'),
  ]);
  const contents = contentsRes.ok ? await contentsRes.json() : [];
  const scores = scoresRes.ok ? await scoresRes.json() : [];

  const list = document.getElementById('content-list');
  list.innerHTML = contents.map((c) => `
    <article class="content-card" data-id="${c.id}">
      <header>
        <h3>${escapeHtml(c.title)}</h3>
        <span>${escapeHtml(c.author)} · ${formatDate(c.createdAt)}</span>
      </header>
      <p>${escapeHtml(c.body)}</p>
      ${user?.role === 'admin' ? '<button type="button" class="btn small danger-outline content-delete">삭제</button>' : ''}
    </article>
  `).join('') || '<p class="hint">등록된 컨텐츠가 없습니다.</p>';

  list.querySelectorAll('.content-delete').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const id = btn.closest('.content-card').dataset.id;
      const res = await fetch(`/api/contents/${id}`, { method: 'DELETE' });
      if (res.ok) renderBoard();
    });
  });

  const board = document.getElementById('leaderboard');
  const top = scores.slice(0, 12);
  board.innerHTML = top.length
    ? `<div class="runs-table">${top.map((s) => `
        <div class="run-row">
          <span>${escapeHtml(s.userId)}</span>
          <span>${escapeHtml(SCENARIO_NAMES[s.scenarioId] || s.scenarioName)}</span>
          <b>${Number(s.score).toLocaleString()}</b>
        </div>`).join('')}</div>`
    : '<p class="hint">아직 기록이 없습니다.</p>';
}

function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function formatDate(iso) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleString('ko-KR');
}

document.getElementById('content-form')?.addEventListener('submit', async (e) => {
  e.preventDefault();
  const title = document.getElementById('content-title').value.trim();
  const body = document.getElementById('content-body').value.trim();
  const note = document.getElementById('content-note');
  const res = await fetch('/api/contents', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ title, body }),
  });
  const data = await readJson(res);
  if (!res.ok) {
    note.textContent = data.error || '등록에 실패했습니다.';
    return;
  }
  e.target.reset();
  note.textContent = '';
  renderBoard();
});
