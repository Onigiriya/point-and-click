import { Engine, cm360, BASE_DEG_PER_COUNT } from './engine.js';
import {
  SCENARIOS, PLAYLISTS, RANKS, rankFor, customToDef, createScenario,
  BENCHMARK, FOCUS_SETS, skillValue, valueRank,
} from './scenarios.js';
import * as store from './storage.js';
import { Sfx } from './audio.js';
import { drawLineChart } from './charts.js';
import { applyCrosshair } from './crosshair.js';
import { initCalibration } from './calibrate.js';
import { THEMES, themeById, applyUITheme } from './themes.js';
import { ensureSession, renderBoard, mountAccount } from './session.js';

const sessionUser = await ensureSession();

const $ = (sel) => document.querySelector(sel);
const $$ = (sel) => [...document.querySelectorAll(sel)];
const CATEGORY_NAMES = {
  All: '전체',
  Clicking: '클릭',
  Tracking: '트래킹',
  Flicking: '플릭',
  Reaction: '반응',
  Custom: '사용자 지정',
};
const SCENARIO_NAMES = Object.fromEntries(SCENARIOS.map((def) => [def.id, def.name]));

function categoryName(category) {
  return CATEGORY_NAMES[category] || category;
}

function runScenarioName(run) {
  return SCENARIO_NAMES[run.scenarioId] || run.scenarioName;
}

// ============================== App state ==============================

let settings = store.loadSettings();
const sfx = new Sfx(settings);
const engine = new Engine($('#game-canvas'));
engine.applySettings(settings);

// ============================== Theming ==============================

function applyTheme(id, { persist = true } = {}) {
  const t = themeById(id);
  applyUITheme(t);          // CSS variables: colors, radius, font
  engine.applyTheme(t);     // 3D arena: walls, grid, fog, lights, strips
  sfx.setProfile(t.sfx);    // sound flavor
  settings.theme = t.id;
  settings.targetColor = t.targetColor;
  const colorInput = $('#set-target-color');
  if (colorInput) colorInput.value = t.targetColor;
  if (persist) store.saveSettings(settings);
  renderThemeGrid();
}

function renderThemeGrid() {
  const grid = $('#theme-grid');
  if (!grid) return;
  grid.innerHTML = '';
  for (const t of THEMES) {
    const a = t.arena;
    const card = document.createElement('button');
    card.className = 'theme-card' + (settings.theme === t.id ? ' active' : '');
    card.innerHTML = `
      <span class="tc-preview" style="background: linear-gradient(180deg, ${a.sky} 0%, ${a.wall} 55%, ${a.floor} 100%)">
        <span class="tc-target" style="background:${t.targetColor}"></span>
        <span class="tc-accent" style="background:${t.ui.accent}"></span>
      </span>
      <span class="tc-name">${t.emoji} ${t.name}</span>`;
    card.addEventListener('click', () => {
      applyTheme(t.id);
      sfx.kill(); // audible preview of the theme's sound profile
    });
    grid.appendChild(card);
  }
  $('#theme-desc').textContent = themeById(settings.theme).desc;
}

applyTheme(settings.theme || 'forge', { persist: false });

let currentDef = null;      // scenario def being played
let scenario = null;        // live scenario instance
let gameState = 'menu';     // menu | countdown | playing | paused | results
let countdownT = 0;
let timeLeft = 0;
let lastTime = 0;
let playlist = null;        // { def: playlistDef, index }
let activeCategory = 'All';

// ============================== Helpers ==============================

function allScenarioDefs() {
  return [...SCENARIOS, ...store.loadCustomScenarios().map(customToDef)];
}

function defById(id) {
  return allScenarioDefs().find((d) => d.id === id);
}

function runDuration(def) {
  if (playlist?.benchmark) return def.duration; // benchmarks always run standard
  const o = store.loadOverrides()[def.id];
  if (o?.duration) return o.duration; // per-scenario beats the global override
  return settings.durationOverride > 0 ? settings.durationOverride : def.duration;
}

// A def with the user's per-scenario tweaks folded into its params.
function effectiveDef(def) {
  const o = store.loadOverrides()[def.id];
  if (!o) return def;
  const params = { ...def.params };
  for (const k of ['radius', 'count', 'moveSpeed', 'botCount', 'distance']) {
    if (o[k] != null) params[k] = o[k];
  }
  return { ...def, params };
}

function showScreen(name) {
  $('#screen-menu').classList.toggle('hidden', name !== 'menu');
  $('#screen-game').classList.toggle('hidden', name !== 'game');
  $('#screen-results').classList.toggle('hidden', name !== 'results');
  if (name === 'game') engine.resize();
}

function fmtDate(iso) {
  const d = new Date(iso);
  return d.toLocaleDateString('ko-KR', { month: 'short', day: 'numeric' }) +
    ' ' + d.toLocaleTimeString('ko-KR', { hour: '2-digit', minute: '2-digit' });
}

// ============================== Menu: scenario cards ==============================

function rankBadgeHTML(def) {
  const pb = store.personalBest(def.id);
  if (!pb) return `<span class="rank-badge" style="color:#6b7280">기록 없음</span>`;
  const rank = rankFor(pb.score, def.benchmarks);
  if (!rank) return `<span class="rank-badge" style="color:var(--accent2)">개인 최고 ${pb.score.toLocaleString()}</span>`;
  return `<span class="rank-badge" style="color:${rank.color}">${rank.name}</span>`;
}

function renderScenarioGrid() {
  const grid = $('#scenario-grid');
  grid.innerHTML = '';
  const defs = allScenarioDefs().filter(
    (d) => !d.hidden && (activeCategory === 'All' || d.cat === activeCategory)
  );

  for (const def of defs) {
    const pb = store.personalBest(def.id);
    const runs = store.runsFor(def.id);
    const card = document.createElement('div');
    card.className = 'scenario-card';
    card.innerHTML = `
      <span class="cat-badge">${categoryName(def.cat)}</span>
      <h3>${def.name}</h3>
      <p>${def.desc}</p>
      <div class="scenario-meta">
        ${rankBadgeHTML(def)}
        <span>${pb ? '개인 최고 ' + pb.score.toLocaleString() : ''}</span>
        <span>${runs.length ? runs.length + '회' : ''}</span>
        <span>${runDuration(def)}초</span>
      </div>
      <div class="card-actions">
        <button class="btn primary play-btn">▶ 훈련</button>
        <button class="btn gear-btn ${store.loadOverrides()[def.id] ? 'has-override' : ''}" title="시나리오 설정">⚙</button>
        ${def.custom ? '<button class="btn edit-btn">편집</button><button class="btn danger-outline del-btn" title="삭제">✕</button>' : ''}
      </div>`;
    card.querySelector('.play-btn').addEventListener('click', () => startScenario(def));
    card.querySelector('.gear-btn').addEventListener('click', (e) => openTweaks(def, e.currentTarget));
    if (def.custom) {
      card.querySelector('.edit-btn').addEventListener('click', () => openEditor(def.id));
      card.querySelector('.del-btn').addEventListener('click', () => {
        store.deleteCustomScenario(def.id);
        renderScenarioGrid();
      });
    }
    grid.appendChild(card);
  }

  if (activeCategory === 'All' || activeCategory === 'Custom') {
    const add = document.createElement('button');
    add.className = 'new-scenario-card';
    add.textContent = '+ 사용자 지정 시나리오 만들기';
    add.addEventListener('click', () => openEditor(null));
    grid.appendChild(add);
  }
}

function renderPlaylists() {
  const row = $('#playlist-row');
  row.innerHTML = '';
  if (activeCategory !== 'All') return;
  for (const pl of PLAYLISTS) {
    const el = document.createElement('div');
    el.className = 'playlist-card';
    el.innerHTML = `
      <div class="pl-info"><h3>⚡ ${pl.name}</h3><p>${pl.desc}</p></div>
      <button class="btn primary big">훈련 시작 ▶</button>`;
    el.querySelector('button').addEventListener('click', () => {
      playlist = { def: pl, index: 0 };
      startScenario(defById(pl.ids[0]));
    });
    row.appendChild(el);
  }
}

// ============================== Benchmark ==============================

function startBenchmark() {
  playlist = {
    def: { name: '종합 평가', ids: BENCHMARK.ids },
    index: 0,
    benchmark: true,
    results: {},
  };
  startScenario(defById(BENCHMARK.ids[0]));
}

function computeBenchmark(results) {
  const values = {};
  for (const id of BENCHMARK.ids) {
    values[id] = +skillValue(results[id] ?? 0, defById(id).benchmarks).toFixed(2);
  }
  const categories = {};
  for (const [cat, ids] of Object.entries(BENCHMARK.categories)) {
    categories[cat] = +(ids.reduce((a, id) => a + values[id], 0) / ids.length).toFixed(2);
  }
  const cats = Object.values(categories);
  const overall = +(cats.reduce((a, b) => a + b, 0) / cats.length).toFixed(2);
  return { date: new Date().toISOString(), scores: results, values, categories, overall };
}

function weakestCategory(entry) {
  return Object.entries(entry.categories).sort((a, b) => a[1] - b[1])[0][0];
}

function finishBenchmark() {
  const entry = computeBenchmark(playlist.results);
  const prev = store.loadBenchmarks().slice(-1)[0] || null;
  store.addBenchmark(entry);
  playlist = null;
  gameState = 'menu';
  showScreen('menu');
  refreshMenu();
  openBenchReport(entry, prev);
}

function openBenchReport(entry, prev) {
  const rank = valueRank(entry.overall);
  $('#bench-rank').textContent = rank.name;
  $('#bench-rank').style.color = rank.color;
  $('#bench-value').textContent = entry.overall.toFixed(1);

  const deltaEl = $('#bench-delta');
  if (prev) {
    const d = entry.overall - prev.overall;
    deltaEl.textContent = d >= 0 ? `▲ 이전 평가보다 +${d.toFixed(1)}` : `▼ 이전 평가보다 ${d.toFixed(1)}`;
    deltaEl.className = d > 0 ? 'up' : '';
  } else {
    deltaEl.textContent = '첫 종합 평가입니다. 이 결과가 기준이 됩니다.';
    deltaEl.className = '';
  }

  const weakest = weakestCategory(entry);
  $('#bench-cats').innerHTML = Object.entries(entry.categories).map(([cat, v]) => {
    const r = valueRank(v);
    return `
      <div class="bench-cat ${cat === weakest ? 'weakest' : ''}">
        <span class="bc-name">${categoryName(cat)}</span>
        <div class="bc-bar"><div class="bc-fill" style="width:${Math.max(2, (v / 8) * 100)}%; background:${r.color}"></div></div>
        <span class="bc-rank" style="color:${r.color}">${r.name} ${v.toFixed(1)}</span>
      </div>`;
  }).join('');

  $('#bench-scenarios').innerHTML = BENCHMARK.ids.map((id) => {
    const def = defById(id);
    const r = valueRank(entry.values[id]);
    return `
      <div class="bench-scenario-row">
        <span>${def.name}</span>
        <b>${(entry.scores[id] ?? 0).toLocaleString()}</b>
        <span style="color:${r.color}">${r.name}</span>
      </div>`;
  }).join('');

  $('#bench-focus').textContent = `⚡ ${categoryName(weakest)} 집중 훈련`;
  $('#bench-focus').dataset.cat = weakest;

  $('#bench-report').classList.remove('hidden');
  drawLineChart($('#bench-chart'), store.loadBenchmarks().map((b) => b.overall));
}

function startFocus(cat) {
  playlist = { def: { name: `${categoryName(cat)} 집중 훈련`, ids: FOCUS_SETS[cat] }, index: 0 };
  startScenario(defById(FOCUS_SETS[cat][0]));
}

$('#bench-done').addEventListener('click', () => $('#bench-report').classList.add('hidden'));
$('#bench-focus').addEventListener('click', (e) => {
  $('#bench-report').classList.add('hidden');
  startFocus(e.currentTarget.dataset.cat);
});

function renderBenchmarkRow() {
  const row = $('#benchmark-row');
  row.innerHTML = '';
  if (activeCategory !== 'All') return;
  const history = store.loadBenchmarks();
  const latest = history[history.length - 1];
  const el = document.createElement('div');
  el.className = 'benchmark-card';

  if (!latest) {
    el.innerHTML = `
      <div class="bm-info">
        <h3>📊 종합 평가</h3>
        <p>시나리오 7개로 조준 실력을 측정합니다 (약 7분). 종합 등급과 분야별 결과, 맞춤 집중 훈련을 확인하세요. 표준 설정이 적용됩니다.</p>
      </div>
      <button class="btn primary big bm-start">평가 시작 ▶</button>`;
  } else {
    const rank = valueRank(latest.overall);
    const weakest = weakestCategory(latest);
    const wr = valueRank(latest.categories[weakest]);
    el.innerHTML = `
      <div class="bm-info">
        <h3>📊 종합 평가 &nbsp;<span class="bm-rank-chip" style="color:${rank.color}">${rank.name} ${latest.overall.toFixed(1)}/8</span></h3>
        <p class="bm-focus-hint">집중 훈련 분야: ${categoryName(weakest)} (${wr.name}) — 훈련으로 등급을 높여 보세요.</p>
      </div>
      <button class="btn bm-report">최근 평가 결과</button>
      <button class="btn primary bm-focus">⚡ ${categoryName(weakest)} 집중 훈련</button>
      <button class="btn primary bm-start">다시 평가 ▶</button>`;
    el.querySelector('.bm-report').addEventListener('click', () => {
      const h = store.loadBenchmarks();
      openBenchReport(h[h.length - 1], h[h.length - 2] || null);
    });
    el.querySelector('.bm-focus').addEventListener('click', () => startFocus(weakest));
  }
  el.querySelector('.bm-start').addEventListener('click', startBenchmark);
  row.appendChild(el);
}

function renderProfileSummary() {
  const runs = store.loadRuns();
  const total = runs.length;
  const time = runs.reduce((a, r) => a + (r.duration || 0), 0);
  $('#profile-summary').innerHTML = total
    ? `<b>${total.toLocaleString()}</b>회 훈련<br/><b>${Math.round(time / 60)}</b>분 훈련`
    : '훈련 기록이 없습니다.<br/>매일 준비 훈련부터 시작해 보세요!';
}

function refreshMenu() {
  renderScenarioGrid();
  renderBenchmarkRow();
  renderPlaylists();
  renderProfileSummary();
}

// ============================== Per-scenario tweak popover ==============================

const tweakPanel = $('#tweak-panel');
let tweakDef = null;

function tweakCatalog(def) {
  const p = def.params;
  const fields = [
    { key: 'duration', label: '훈련 시간', min: 15, max: 120, step: 5, unit: '초', dflt: def.duration },
    { key: 'radius', label: '표적 크기', min: 0.15, max: 2, step: 0.05, dflt: p.radius ?? 0.8 },
  ];
  if (p.count != null) fields.push({ key: 'count', label: '동시 표적 수', min: 1, max: 8, step: 1, dflt: p.count });
  if (p.botCount != null) fields.push({ key: 'botCount', label: '표적 수', min: 2, max: 4, step: 1, dflt: p.botCount });
  if (p.moveSpeed) fields.push({ key: 'moveSpeed', label: '이동 속도', min: 1, max: 20, step: 0.5, dflt: p.moveSpeed });
  fields.push({ key: 'distance', label: '거리', min: 10, max: 28, step: 1, dflt: p.distance ?? 20 });
  return fields;
}

function fmtTweakVal(v, f) {
  const num = f.step < 1 ? (+v).toFixed(2).replace(/0$/, '') : String(Math.round(v));
  return num + (f.unit || '');
}

function buildTweakFields() {
  const o = store.loadOverrides()[tweakDef.id] || {};
  const fields = tweakCatalog(tweakDef);
  $('#tweak-fields').innerHTML = fields.map((f) => {
    const val = o[f.key] ?? f.dflt;
    return `
      <label class="tweak-field"><span>${f.label}</span>
        <span class="tf-row">
          <input type="range" data-key="${f.key}" min="${f.min}" max="${f.max}" step="${f.step}" value="${val}" />
          <span class="tf-val">${fmtTweakVal(val, f)}</span>
        </span>
      </label>`;
  }).join('');
  tweakPanel.querySelectorAll('input[type="range"]').forEach((input) => {
    const f = fields.find((x) => x.key === input.dataset.key);
    input.addEventListener('input', () => {
      const v = parseFloat(input.value);
      input.nextElementSibling.textContent = fmtTweakVal(v, f);
      store.setOverride(tweakDef.id, { [f.key]: v });
    });
  });
}

function openTweaks(def, anchorEl) {
  tweakDef = def;
  $('#tweak-title').textContent = def.name;
  $('#tweak-note').textContent =
    gameState === 'paused' ? '다시 시작하면 적용됩니다 (R)' : '저장됨 · 다음 훈련부터 적용';
  buildTweakFields();
  tweakPanel.classList.remove('hidden');
  if (anchorEl) {
    tweakPanel.classList.remove('centered');
    const r = anchorEl.getBoundingClientRect();
    tweakPanel.style.left = Math.max(8, Math.min(window.innerWidth - 286, r.left)) + 'px';
    tweakPanel.style.top = Math.max(8, Math.min(window.innerHeight - 340, r.bottom + 8)) + 'px';
  } else {
    tweakPanel.style.left = '';
    tweakPanel.style.top = '';
    tweakPanel.classList.add('centered');
  }
}

function closeTweaks() {
  if (tweakPanel.classList.contains('hidden')) return;
  tweakPanel.classList.add('hidden');
  tweakDef = null;
  if (gameState === 'menu') refreshMenu(); // reflect new durations / gear highlights
}

$('#tweak-close').addEventListener('click', closeTweaks);
$('#tweak-reset').addEventListener('click', () => {
  store.clearOverride(tweakDef.id);
  buildTweakFields();
});
$('#btn-tweak').addEventListener('click', () => openTweaks(currentDef, null));
document.addEventListener('mousedown', (e) => {
  if (tweakPanel.classList.contains('hidden')) return;
  if (tweakPanel.contains(e.target) || e.target.closest('.gear-btn') || e.target.closest('#btn-tweak')) return;
  closeTweaks();
});

// nav + category tabs
$$('.nav-btn').forEach((btn) =>
  btn.addEventListener('click', () => {
    $$('.nav-btn').forEach((b) => b.classList.toggle('active', b === btn));
    $$('.panel').forEach((p) => p.classList.remove('active'));
    $(`#panel-${btn.dataset.panel}`).classList.add('active');
    if (btn.dataset.panel === 'stats') renderStats();
    if (btn.dataset.panel === 'board') renderBoard();
  })
);
$$('#category-tabs .tab').forEach((tab) =>
  tab.addEventListener('click', () => {
    $$('#category-tabs .tab').forEach((t) => t.classList.toggle('active', t === tab));
    activeCategory = tab.dataset.cat;
    renderScenarioGrid();
    renderBenchmarkRow();
    renderPlaylists();
  })
);

// ============================== Game flow ==============================

function startScenario(def) {
  if (scenario) scenario.end(); // never leak targets from a still-live run
  currentDef = def;
  // Benchmarks ignore per-scenario tweaks so results stay comparable.
  scenario = createScenario(playlist?.benchmark ? def : effectiveDef(def), engine, sfx, settings);
  timeLeft = runDuration(def);
  engine.applySettings(settings);
  engine.resetView();
  engine.inputEnabled = false;

  $('#hud-scenario-name').textContent =
    def.name + (playlist ? `  ·  ${playlist.index + 1}/${playlist.def.ids.length}` : '');
  $('#hud-acc-label').textContent = scenario.hudAccLabel();
  applyCrosshair($('#crosshair'), settings.crosshair);
  $('#pause-overlay').classList.add('hidden');

  $('#welcome-done').classList.add('hidden');
  showScreen('game');
  gameState = 'countdown';
  countdownT = def.countdown ?? 3;
  $('#countdown').classList.remove('hidden');
  $('#countdown').textContent = String(Math.ceil(countdownT));

  // guided hints for the first-time intro
  guide = def.id === 'welcome' ? { moved: 0, stage: 0 } : null;
  setHint(guide ? '마우스를 움직여 주위를 둘러보세요.' : null);

  scenario.start();
  updateHUD();
  engine.requestLock();
}

// ---- first-run guidance ----
let guide = null;

function setHint(text) {
  const el = $('#guide-hint');
  el.classList.toggle('hidden', !text);
  if (text) el.textContent = text;
}

document.addEventListener('mousemove', (e) => {
  if (guide && (gameState === 'playing' || gameState === 'countdown')) {
    guide.moved += Math.abs(e.movementX) + Math.abs(e.movementY);
  }
});

function updateGuide() {
  if (!guide || !scenario) return;
  if (guide.stage === 0 && guide.moved > 300) {
    guide.stage = 1;
    setHint('이제 빛나는 표적을 클릭하세요!');
  } else if (guide.stage === 1 && scenario.kills >= 1) {
    guide.stage = 2;
    setHint('좋아요! 계속해서 표적 10개를 맞혀 보세요.');
  } else if (guide.stage === 2 && scenario.kills >= 5) {
    guide.stage = 3;
    setHint('훌륭해요! 5개만 더 맞히면 됩니다.');
  } else if (guide.stage === 3 && scenario.kills >= 8) {
    guide.stage = 4;
    setHint(null);
  }
}

function beginPlay() {
  $('#countdown').classList.add('hidden');
  gameState = 'playing';
  engine.inputEnabled = true;
  sfx.go();
}

function pauseGame() {
  if (gameState !== 'playing' && gameState !== 'countdown') return;
  gameState = 'paused';
  engine.inputEnabled = false;
  engine.releaseLock();
  $('#countdown').classList.add('hidden');
  $('#pause-overlay').classList.remove('hidden');
}

function resumeGame() {
  $('#pause-overlay').classList.add('hidden');
  gameState = 'countdown';
  countdownT = Math.min(3, Math.max(1.2, countdownT));
  countdownT = 1.5;
  $('#countdown').classList.remove('hidden');
  engine.requestLock();
}

function quitToMenu() {
  endScenarioCleanup();
  playlist = null;
  gameState = 'menu';
  showScreen('menu');
  refreshMenu();
}

function endScenarioCleanup() {
  if (scenario) scenario.end();
  scenario = null;
  guide = null;
  setHint(null);
  engine.inputEnabled = false;
  engine.releaseLock();
}

function finishRun() {
  gameState = 'results';
  engine.inputEnabled = false;
  engine.releaseLock();
  setHint(null);
  sfx.end();

  // First-time intro: celebrate instead of the normal results screen,
  // and don't pollute run history/stats with the tutorial.
  if (currentDef.hidden) {
    const r = scenario.baseResult();
    $('#wd-stats').textContent =
      `표적 ${r.kills}개를 ${scenario.elapsed.toFixed(1)}초 동안 맞혔습니다. ` +
      `명중률은 ${Math.round(r.accuracy * 100)}%입니다. 다음 훈련을 선택하세요.`;
    scenario.end();
    scenario = null;
    $('#welcome-done').classList.remove('hidden');
    return;
  }

  const result = scenario.baseResult();
  const stats = scenario.resultStats();
  const meta = scenario.resultMeta();
  const prevPB = store.personalBest(currentDef.id);

  const run = {
    scenarioId: currentDef.id,
    scenarioName: currentDef.name,
    score: result.score,
    accuracy: +result.accuracy.toFixed(4),
    hits: result.hits,
    misses: result.misses,
    kills: result.kills,
    duration: runDuration(currentDef),
    date: new Date().toISOString(),
    modified: !playlist?.benchmark && !!store.loadOverrides()[currentDef.id],
    meta,
  };
  store.addRun(run);
  if (playlist?.benchmark) playlist.results[currentDef.id] = run.score;

  renderResults(run, stats, prevPB);
  scenario.end();
  scenario = null;
  showScreen('results');
}

function renderResults(run, stats, prevPB) {
  $('#res-scenario').textContent = run.scenarioName + (run.modified ? ' ⚙' : '');
  $('#res-scenario').title = run.modified ? '시나리오 설정을 변경하여 훈련했습니다.' : '';
  $('#res-score').textContent = run.score.toLocaleString();

  // delta vs previous PB
  const deltaEl = $('#res-delta');
  if (prevPB) {
    const d = run.score - prevPB.score;
    if (d > 0) { deltaEl.textContent = `▲ 개인 최고 기록! (+${d.toLocaleString()})`; deltaEl.className = 'up'; }
    else { deltaEl.textContent = `개인 최고 ${prevPB.score.toLocaleString()}`; deltaEl.className = 'down'; }
  } else {
    deltaEl.textContent = '★ 첫 훈련';
    deltaEl.className = 'up';
  }

  // rank
  const rank = rankFor(run.score, currentDef.benchmarks);
  const rankEl = $('#res-rank');
  const progEl = $('#res-rank-progress');
  if (rank) {
    rankEl.innerHTML = `<div class="rank-label">등급</div><div class="rank-name" style="color:${rank.color}">${rank.name}</div>`;
    const pct = Math.round(Math.min(1, Math.max(0, rank.progress.pct)) * 100);
    progEl.innerHTML = rank.nextName
      ? `<div class="bar"><div class="fill" style="width:${pct}%"></div></div>
         <div class="bar-label"><span>${rank.name}</span><span>${pct}% → ${rank.nextName} (${rank.progress.to.toLocaleString()})</span></div>`
      : `<div class="bar"><div class="fill" style="width:100%"></div></div>
         <div class="bar-label"><span>최고 등급 달성! 대단합니다.</span><span></span></div>`;
  } else {
    rankEl.innerHTML = `<div class="rank-label">사용자 지정</div><div class="rank-name" style="color:var(--accent2)">—</div>`;
    progEl.innerHTML = '';
  }

  // stat cards
  $('#res-stats').innerHTML = stats
    .map((s) => `<div class="stat-card"><label>${s.label}</label><span>${s.value}</span></div>`)
    .join('');

  // playlist progress + next button
  const nextBtn = $('#res-next');
  if (playlist) {
    const total = playlist.def.ids.length;
    const last = playlist.index >= total - 1;
    $('#res-playlist-progress').textContent =
      `${playlist.def.name} · ${last ? '완료! 🏁' : `${playlist.index + 1}/${total}`}`;
    if (playlist.benchmark && last) {
      nextBtn.textContent = '종합 평가 결과 보기 ▸';
      nextBtn.classList.remove('hidden');
    } else {
      nextBtn.textContent = '다음 훈련 ▸';
      nextBtn.classList.toggle('hidden', last);
    }
  } else {
    $('#res-playlist-progress').textContent = '';
    nextBtn.classList.add('hidden');
  }

  // history chart
  const scores = store.runsFor(run.scenarioId).slice(-20).map((r) => r.score);
  drawLineChart($('#res-chart'), scores);
}

// ============================== Main loop ==============================

function tick(now) {
  const dt = Math.min(0.1, (now - lastTime) / 1000 || 0);
  lastTime = now;

  if (gameState === 'countdown') {
    const prev = Math.ceil(countdownT);
    countdownT -= dt;
    const cur = Math.ceil(countdownT);
    if (countdownT <= 0) beginPlay();
    else {
      if (cur !== prev) sfx.tick();
      $('#countdown').textContent = String(cur);
    }
  }

  if (gameState === 'playing' && scenario) {
    scenario.elapsed += dt;
    timeLeft -= dt;
    scenario.update(dt);
    updateGuide();
    updateHUD();
    if (timeLeft <= 0 || (currentDef.killTarget && scenario.kills >= currentDef.killTarget)) {
      finishRun();
    }
  }

  if (gameState === 'countdown' || gameState === 'playing' || gameState === 'paused') {
    engine.updateEffects(dt);
    engine.render();
  }
}

function updateHUD() {
  $('#hud-score').textContent = Math.max(0, Math.round(scenario.score)).toLocaleString();
  $('#hud-timer').textContent = currentDef.killTarget
    ? `${scenario.kills}/${currentDef.killTarget}`
    : Math.max(0, timeLeft).toFixed(1);
  $('#hud-acc').textContent = scenario.hudAccValue();
}

engine.onTriggerDown = () => {
  if (gameState === 'playing' && scenario) scenario.onTriggerDown();
};
engine.onPointerLockLost = () => {
  if (gameState === 'playing' || gameState === 'countdown') pauseGame();
};

// clicking the canvas while paused shouldn't shoot; clicking when countdown w/o lock re-requests
$('#game-canvas').addEventListener('click', () => {
  if (gameState === 'countdown' && !engine.pointerLocked) engine.requestLock();
});

// keyboard
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') {
    if (!tweakPanel.classList.contains('hidden')) { closeTweaks(); return; }
    if (gameState === 'results') { backToMenuFromResults(); }
    // pointer lock exit already triggers pause during play
  }
  if (e.key === 'r' || e.key === 'R') {
    if (gameState === 'paused' || gameState === 'playing' || gameState === 'countdown') {
      endScenarioCleanup();
      startScenario(currentDef);
    } else if (gameState === 'results') {
      startScenario(currentDef);
    }
  }
});

$('#btn-resume').addEventListener('click', resumeGame);
$('#btn-restart').addEventListener('click', () => { endScenarioCleanup(); startScenario(currentDef); });
$('#btn-quit').addEventListener('click', quitToMenu);

function backToMenuFromResults() {
  playlist = null;
  gameState = 'menu';
  showScreen('menu');
  refreshMenu();
}

$('#res-retry').addEventListener('click', () => startScenario(currentDef));
$('#res-menu').addEventListener('click', backToMenuFromResults);
$('#res-next').addEventListener('click', () => {
  if (!playlist) return;
  if (playlist.benchmark && playlist.index >= playlist.def.ids.length - 1) {
    finishBenchmark();
    return;
  }
  playlist.index++;
  const def = defById(playlist.def.ids[playlist.index]);
  if (def) startScenario(def);
  else backToMenuFromResults();
});

// ============================== Stats panel ==============================

function renderStats() {
  const runs = store.loadRuns();

  // summary cards
  const totalShots = runs.reduce((a, r) => a + (r.hits || 0) + (r.misses || 0), 0);
  const totalHits = runs.reduce((a, r) => a + (r.hits || 0), 0);
  const totalTime = runs.reduce((a, r) => a + (r.duration || 0), 0);
  const counts = {};
  runs.forEach((r) => (counts[r.scenarioId] = (counts[r.scenarioId] || 0) + 1));
  const favorite = Object.entries(counts).sort((a, b) => b[1] - a[1])[0];

  $('#stats-summary').innerHTML = `
    <div class="stat-card"><label>전체 훈련 횟수</label><span>${runs.length.toLocaleString()}</span></div>
    <div class="stat-card"><label>총 훈련 시간</label><span>${(totalTime / 60).toFixed(0)}<small>분</small></span></div>
    <div class="stat-card"><label>발사 횟수</label><span>${totalShots.toLocaleString()}</span></div>
    <div class="stat-card"><label>전체 명중률</label><span>${totalShots ? Math.round((totalHits / totalShots) * 100) + '%' : '—'}</span></div>
    <div class="stat-card"><label>가장 많이 훈련한 시나리오</label><span style="font-size:1rem">${favorite ? (SCENARIO_NAMES[favorite[0]] || runs.find((r) => r.scenarioId === favorite[0])?.scenarioName || '—') : '—'}</span></div>`;

  // scenario select
  const sel = $('#stats-scenario-select');
  const defs = allScenarioDefs().filter((d) => !d.hidden);
  const prev = sel.value;
  sel.innerHTML = defs.map((d) => `<option value="${d.id}">${d.name}</option>`).join('');
  if (defs.some((d) => d.id === prev)) sel.value = prev;
  renderStatsChart();

  // recent runs
  const recent = [...runs].reverse().slice(0, 30);
  $('#recent-runs').innerHTML = recent.length
    ? recent.map((r) => `
        <div class="run-row">
          <span class="rr-name">${runScenarioName(r)}${r.modified ? ' ⚙' : ''}</span>
          <span class="rr-score">${r.score.toLocaleString()}</span>
          <span class="rr-dim">${Math.round((r.accuracy || 0) * 100)}%</span>
          <span class="rr-dim">${fmtDate(r.date)}</span>
        </div>`).join('')
    : '<div class="hint">아직 훈련 기록이 없습니다.</div>';
}

function renderStatsChart() {
  const id = $('#stats-scenario-select').value;
  const def = defById(id);
  if (!def) return;
  const runs = store.runsFor(id);
  drawLineChart($('#stats-chart'), runs.slice(-40).map((r) => r.score));

  const pb = store.personalBest(id);
  const avg = runs.length ? Math.round(runs.reduce((a, r) => a + r.score, 0) / runs.length) : 0;
  const rank = pb ? rankFor(pb.score, def.benchmarks) : null;
  $('#stats-scenario-info').innerHTML = runs.length
    ? `<span>개인 최고 <b>${pb.score.toLocaleString()}</b></span>
       <span>평균 <b>${avg.toLocaleString()}</b></span>
       <span>훈련 횟수 <b>${runs.length}</b></span>
       ${rank ? `<span>등급 <b style="color:${rank.color}">${rank.name}</b></span>` : ''}`
    : '';
}

$('#stats-scenario-select').addEventListener('change', renderStatsChart);

// ============================== Settings panel ==============================

let syncSettingsUI = () => {}; // assigned inside bindSettings; used after calibration

function bindSettings() {
  const s = settings;

  // sensitivity
  $('#set-sens').value = s.sens;
  $('#set-sens-slider').value = Math.min(5, s.sens);
  $('#set-dpi').value = s.dpi;
  const syncSens = (v) => {
    s.sens = Math.max(0.01, parseFloat(v) || 1);
    $('#set-sens').value = s.sens;
    $('#set-sens-slider').value = Math.min(5, s.sens);
    updateCm360();
    persist();
  };
  $('#set-sens').addEventListener('change', (e) => syncSens(e.target.value));
  $('#set-sens-slider').addEventListener('input', (e) => syncSens(e.target.value));
  $('#set-dpi').addEventListener('change', (e) => {
    s.dpi = Math.max(50, parseInt(e.target.value) || 800);
    updateCm360();
    persist();
  });

  function updateCm360() {
    const cm = cm360(s.sens, s.dpi);
    $('#cm360-display').textContent =
      `${cm.toFixed(1)} cm / 360°  ·  카운트당 ${(BASE_DEG_PER_COUNT * s.sens).toFixed(4)}°  ·  DPI ${s.dpi}`;
  }
  updateCm360();

  syncSettingsUI = () => {
    $('#set-sens').value = s.sens;
    $('#set-sens-slider').value = Math.min(5, s.sens);
    $('#set-dpi').value = s.dpi;
    updateCm360();
  };

  // game sens converter
  $('#conv-apply').addEventListener('click', () => {
    const degPerCount = parseFloat($('#conv-game').value);
    const gameSens = parseFloat($('#conv-value').value);
    if (!gameSens || gameSens <= 0) return;
    syncSens((degPerCount * gameSens) / BASE_DEG_PER_COUNT);
  });

  // display
  $('#set-fov').value = s.fov;
  $('#set-fov-slider').value = s.fov;
  const syncFov = (v) => {
    s.fov = Math.min(140, Math.max(60, parseInt(v) || 103));
    $('#set-fov').value = s.fov;
    $('#set-fov-slider').value = s.fov;
    persist();
  };
  $('#set-fov').addEventListener('change', (e) => syncFov(e.target.value));
  $('#set-fov-slider').addEventListener('input', (e) => syncFov(e.target.value));

  $('#set-duration').value = String(s.durationOverride);
  $('#set-duration').addEventListener('change', (e) => {
    s.durationOverride = parseInt(e.target.value);
    persist();
    renderScenarioGrid();
  });
  $('#set-target-color').value = s.targetColor;
  $('#set-target-color').addEventListener('input', (e) => {
    s.targetColor = e.target.value;
    persist();
  });

  // crosshair
  const ch = s.crosshair;
  $('#ch-style').value = ch.style;
  $('#ch-color').value = ch.color;
  $('#ch-size').value = ch.size;
  $('#ch-thickness').value = ch.thickness;
  $('#ch-gap').value = ch.gap;
  $('#ch-outline').checked = ch.outline;
  const refreshCh = () => {
    applyCrosshair($('#crosshair-preview'), ch);
    persist();
  };
  $('#ch-style').addEventListener('change', (e) => { ch.style = e.target.value; refreshCh(); });
  $('#ch-color').addEventListener('input', (e) => { ch.color = e.target.value; refreshCh(); });
  $('#ch-size').addEventListener('input', (e) => { ch.size = parseInt(e.target.value); refreshCh(); });
  $('#ch-thickness').addEventListener('input', (e) => { ch.thickness = parseInt(e.target.value); refreshCh(); });
  $('#ch-gap').addEventListener('input', (e) => { ch.gap = parseInt(e.target.value); refreshCh(); });
  $('#ch-outline').addEventListener('change', (e) => { ch.outline = e.target.checked; refreshCh(); });
  applyCrosshair($('#crosshair-preview'), ch);

  // audio
  $('#set-volume').value = s.volume;
  $('#set-volume').addEventListener('input', (e) => {
    s.volume = parseFloat(e.target.value);
    persist();
    sfx.tick();
  });
  $('#set-hitsound').checked = s.hitSound;
  $('#set-hitsound').addEventListener('change', (e) => { s.hitSound = e.target.checked; persist(); });

  // data
  $('#btn-export').addEventListener('click', () => {
    const blob = new Blob([store.exportAll()], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `point-and-click-export-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(a.href);
  });
  $('#btn-import').addEventListener('click', () => $('#import-file').click());
  $('#import-file').addEventListener('change', async (e) => {
    const file = e.target.files[0];
    if (!file) return;
    try {
      store.importAll(await file.text());
      settings = store.loadSettings();
      engine.applySettings(settings);
      alert('데이터를 가져왔습니다.');
      location.reload();
    } catch (err) {
      alert('데이터 가져오기에 실패했습니다: ' + err.message);
    }
  });
  $('#btn-reset-settings').addEventListener('click', () => {
    if (!confirm('모든 설정을 기본값으로 초기화할까요?')) return;
    store.resetSettings();
    location.reload();
  });
  $('#btn-reset-progress').addEventListener('click', () => {
    if (!confirm('모든 훈련 기록을 삭제할까요? 이 작업은 되돌릴 수 없습니다.')) return;
    store.wipeProgress();
    refreshMenu();
    renderStats();
  });

  function persist() {
    store.saveSettings(s);
    engine.applySettings(s);
    sfx.settings = s;
  }
}

// ============================== Custom scenario editor ==============================

let editingId = null;

function openEditor(id) {
  editingId = id;
  const existing = id ? store.loadCustomScenarios().find((c) => c.id === id) : null;
  $('#editor-title').textContent = existing ? '시나리오 편집' : '새 사용자 지정 시나리오';
  $('#ed-name').value = existing?.name || '';
  $('#ed-mode').value = existing?.mode || 'click';
  $('#ed-count').value = existing?.count ?? 3;
  $('#ed-size').value = existing?.size ?? 0.9;
  $('#ed-duration').value = existing?.duration ?? 60;
  $('#ed-distance').value = existing?.distance ?? 20;
  $('#ed-width').value = existing?.width ?? 14;
  $('#ed-height').value = existing?.height ?? 6;
  $('#ed-speed').value = existing?.speed ?? 6;
  $('#ed-hits').value = existing?.hits ?? 1;
  $('#editor-modal').classList.remove('hidden');
}

$('#ed-save').addEventListener('click', () => {
  const name = $('#ed-name').value.trim() || '사용자 지정 시나리오';
  const def = {
    id: editingId || 'custom-' + Date.now().toString(36),
    name,
    mode: $('#ed-mode').value,
    count: Math.max(1, parseInt($('#ed-count').value) || 3),
    size: Math.max(0.05, parseFloat($('#ed-size').value) || 0.9),
    duration: Math.max(10, parseInt($('#ed-duration').value) || 60),
    distance: Math.max(5, parseFloat($('#ed-distance').value) || 20),
    width: Math.max(2, parseFloat($('#ed-width').value) || 14),
    height: Math.max(1, parseFloat($('#ed-height').value) || 6),
    speed: Math.max(0, parseFloat($('#ed-speed').value) || 0),
    hits: Math.max(1, parseInt($('#ed-hits').value) || 1),
  };
  store.saveCustomScenario(def);
  $('#editor-modal').classList.add('hidden');
  activeCategory = 'Custom';
  $$('#category-tabs .tab').forEach((t) => t.classList.toggle('active', t.dataset.cat === 'Custom'));
  renderScenarioGrid();
  renderPlaylists();
});
$('#ed-cancel').addEventListener('click', () => $('#editor-modal').classList.add('hidden'));

// ============================== Boot ==============================

// ============================== First-run welcome ==============================

function dismissWelcome() {
  $('#welcome-modal').classList.add('hidden');
  settings.onboarded = true;
  store.saveSettings(settings);
}

$('#welcome-start').addEventListener('click', () => {
  dismissWelcome();
  startScenario(defById('welcome'));
});
$('#welcome-skip').addEventListener('click', dismissWelcome);

$('#wd-warmup').addEventListener('click', () => {
  $('#welcome-done').classList.add('hidden');
  const pl = PLAYLISTS[0];
  playlist = { def: pl, index: 0 };
  startScenario(defById(pl.ids[0]));
});
$('#wd-browse').addEventListener('click', () => {
  $('#welcome-done').classList.add('hidden');
  backToMenuFromResults();
});
$('#wd-calibrate').addEventListener('click', () => {
  $('#welcome-done').classList.add('hidden');
  backToMenuFromResults();
  calibration.open('auto');
});

// ============================== Mouse calibration ==============================

const calibration = initCalibration({
  sfx,
  onApply: ({ sens, dpi }) => {
    if (sens) settings.sens = sens;
    if (dpi) settings.dpi = dpi;
    settings.calibrated = true;
    store.saveSettings(settings);
    engine.applySettings(settings);
    sfx.settings = settings;
    syncSettingsUI();
  },
});
$('#btn-calibrate').addEventListener('click', () => calibration.open('auto'));

bindSettings();
mountAccount(sessionUser);
refreshMenu();
showScreen('menu');

// First visit: one-click guided intro. (Users from before the intro existed
// are considered onboarded — never nag returning players.)
if (!settings.onboarded) {
  if (settings.calibrated) {
    settings.onboarded = true;
    store.saveSettings(settings);
  } else {
    $('#welcome-modal').classList.remove('hidden');
  }
}

// Main loop: rAF when available, with an interval fallback so the game
// keeps stepping if rAF is throttled (background/embedded tabs).
function rafLoop(now) {
  tick(now);
  requestAnimationFrame(rafLoop);
}
requestAnimationFrame((t) => {
  lastTime = t;
  requestAnimationFrame(rafLoop);
});
setInterval(() => {
  const now = performance.now();
  if (now - lastTime > 60) tick(now);
}, 40);

// dev-only hook for automated testing
if (import.meta.env.DEV) {
  window.__AF = {
    engine,
    get scenario() { return scenario; },
    get gameState() { return gameState; },
    get timeLeft() { return timeLeft; },
    set timeLeft(v) { timeLeft = v; },
    resume: () => { $('#pause-overlay').classList.add('hidden'); gameState = 'playing'; engine.inputEnabled = true; },
    startScenario,
    defById,
    calibration,
    startBenchmark,
    get playlist() { return playlist; },
  };
}
