// Mouse calibration wizard.
//
// Browsers can't read mouse DPI, so instead of asking for numbers we measure
// the user's natural "180° turn" flick in raw pointer-lock counts and set
// sensitivity so that flick rotates exactly 180°. While capturing we also
// estimate polling rate, detect trackpad-like input, and detect whether raw
// (unaccelerated) input is available.

import { BASE_DEG_PER_COUNT, cm360 } from './engine.js';

const MIN_FLICK_COUNTS = 150;  // below this a burst isn't a real flick
const SMALL_BURST_COUNTS = 40; // above this we at least coach the user
const BURST_GAP_MS = 200;      // idle gap that ends a burst
const TRACKPAD_PEAK = 6;       // flicks whose per-event peak is tiny → trackpad

export function initCalibration({ onApply, sfx }) {
  const $ = (s) => document.querySelector(s);
  const modal = $('#cal-modal');
  const steps = {
    choose: $('#cal-choose'),
    import: $('#cal-import'),
    auto: $('#cal-auto'),
    result: $('#cal-result'),
  };
  const capture = $('#cal-capture');
  const captureMsg = $('#cal-capture-msg');
  const feedback = $('#cal-feedback');

  let samples = [];        // |net dx| per accepted flick
  let burst = null;        // { sumX, absX, peak, intervals, lastT }
  let idleTimer = null;
  let lockActive = false;
  let warnings = new Set();
  let pollingHz = 0;
  let resultSens = null;
  let resultCounts = null;

  // ---------- step plumbing ----------

  function show(step) {
    Object.entries(steps).forEach(([k, el]) => el.classList.toggle('hidden', k !== step));
  }

  function open(step = 'choose') {
    modal.classList.remove('hidden');
    if (step === 'auto') resetAuto();
    show(step);
  }

  function close(applied) {
    modal.classList.add('hidden');
    stopCapture();
    // Any exit from the wizard counts as onboarded — it never nags again.
    if (!applied) onApply({});
  }

  function resetAuto() {
    samples = [];
    burst = null;
    warnings = new Set();
    pollingHz = 0;
    updateDots();
    feedback.textContent = '플릭 1회차를 기다리는 중…';
    captureMsg.classList.remove('hidden');
    capture.classList.remove('locked');
  }

  function updateDots() {
    modal.querySelectorAll('.cal-dot').forEach((d, i) =>
      d.classList.toggle('done', i < samples.length)
    );
  }

  // ---------- pointer lock capture ----------

  function requestLock() {
    try {
      const p = capture.requestPointerLock({ unadjustedMovement: true });
      if (p && p.catch) {
        p.catch(() => {
          warnings.add('accel');
          try { capture.requestPointerLock(); } catch {}
        });
      }
    } catch {
      // older API shape: no options / no promise
      warnings.add('accel');
      try { capture.requestPointerLock(); } catch {}
    }
  }

  function stopCapture() {
    if (document.pointerLockElement === capture) document.exitPointerLock();
    lockActive = false;
    if (idleTimer) { clearInterval(idleTimer); idleTimer = null; }
  }

  capture.addEventListener('click', () => {
    if (!lockActive) requestLock();
  });

  document.addEventListener('pointerlockchange', () => {
    const wasActive = lockActive;
    lockActive = document.pointerLockElement === capture;
    capture.classList.toggle('locked', lockActive);
    if (lockActive) {
      captureMsg.innerHTML = '마우스가 고정되었습니다. 자연스럽게 <b>180° 플릭</b>하세요. (Esc 키로 해제)';
      if (!idleTimer) idleTimer = setInterval(checkIdle, 60);
    } else if (wasActive && samples.length < 3 && !steps.auto.classList.contains('hidden')) {
      captureMsg.innerHTML = '<b>여기를 클릭</b>해 감도 보정을 다시 시작하세요.';
      if (idleTimer) { clearInterval(idleTimer); idleTimer = null; }
    }
  });

  document.addEventListener('mousemove', (e) => {
    if (!lockActive || steps.auto.classList.contains('hidden')) return;
    handleMove(e.movementX, performance.now());
  });

  function handleMove(dx, now) {
    if (!burst) {
      burst = { sumX: 0, absX: 0, peak: 0, intervals: [], lastT: now };
    } else {
      const gap = now - burst.lastT;
      if (gap > BURST_GAP_MS) { endBurst(); burst = { sumX: 0, absX: 0, peak: 0, intervals: [], lastT: now }; }
      else if (gap > 0 && gap < 30) burst.intervals.push(gap);
      burst.lastT = now;
    }
    burst.sumX += dx;
    burst.absX += Math.abs(dx);
    burst.peak = Math.max(burst.peak, Math.abs(dx));
  }

  function checkIdle() {
    if (burst && performance.now() - burst.lastT > BURST_GAP_MS) endBurst();
  }

  function endBurst() {
    if (!burst) return;
    const b = burst;
    burst = null;
    const counts = Math.abs(b.sumX);
    if (counts >= MIN_FLICK_COUNTS) {
      samples.push(counts);
      if (b.peak < TRACKPAD_PEAK) warnings.add('trackpad');
      if (b.intervals.length >= 4) {
        const sorted = [...b.intervals].sort((x, y) => x - y);
        const med = sorted[Math.floor(sorted.length / 2)];
        if (med > 0) pollingHz = Math.round(1000 / med);
      }
      updateDots();
      sfx && sfx.tick();
      if (samples.length >= 3) {
        finishAuto();
      } else {
        feedback.textContent = `플릭 ${samples.length}회 측정 완료 (${Math.round(counts)}카운트) — ${3 - samples.length}회 남음`;
      }
    } else if (b.absX > SMALL_BURST_COUNTS) {
      feedback.textContent = '이동량이 짧습니다. 빠르고 자연스럽게 크게 한 번 움직여 주세요.';
    }
  }

  // ---------- result ----------

  function median(arr) {
    const s = [...arr].sort((a, b) => a - b);
    return s[Math.floor(s.length / 2)];
  }

  function finishAuto() {
    stopCapture();
    resultCounts = median(samples);
    const degPerCount = 180 / resultCounts;
    resultSens = Math.min(15, Math.max(0.05, +(degPerCount / BASE_DEG_PER_COUNT).toFixed(2)));

    $('#cal-result-sens').textContent = resultSens;
    $('#cal-result-info').textContent =
      `자연스러운 플릭의 이동량은 약 ${Math.round(resultCounts)}카운트입니다. ` +
      `이만큼 움직이면 180° 회전하도록 감도를 설정했습니다.` +
      (pollingHz ? ` 마우스 폴링률 약 ${pollingHz >= 900 ? '1000' : pollingHz >= 400 ? '500' : pollingHz >= 200 ? '250' : '125'} Hz.` : '');
    renderResultCm();
    renderWarnings();
    show('result');
    sfx && sfx.go();
  }

  function renderResultCm() {
    const dpi = parseInt($('#cal-dpi').value) || 800;
    $('#cal-result-cm').textContent =
      `DPI ${dpi} 기준 360° 회전 거리 약 ${cm360(resultSens, dpi).toFixed(1)}cm`;
  }

  function renderWarnings() {
    const texts = {
      trackpad: '🖱️ 터치패드 입력으로 보입니다. 보정은 적용했지만, 조준 훈련에는 외장 마우스를 권장합니다.',
      accel: '⚠️ 이 브라우저에서는 원시 입력을 사용할 수 없어 운영체제의 포인터 가속이 조준에 영향을 줄 수 있습니다. Windows에서는 "포인터 정확도 향상"을 끄는 것을 권장합니다.',
    };
    $('#cal-warnings').innerHTML = [...warnings]
      .map((w) => `<div class="cal-warning">${texts[w]}</div>`)
      .join('');
  }

  // ---------- wiring ----------

  $('#cal-opt-auto').addEventListener('click', () => { resetAuto(); show('auto'); });
  $('#cal-opt-import').addEventListener('click', () => show('import'));
  $('#cal-opt-skip').addEventListener('click', () => close(false));
  modal.querySelectorAll('.cal-back').forEach((b) =>
    b.addEventListener('click', () => { stopCapture(); show('choose'); })
  );

  $('#cal-import-apply').addEventListener('click', () => {
    const gameSens = parseFloat($('#cal-game-sens').value);
    if (!gameSens || gameSens <= 0) return;
    const degPerCount = parseFloat($('#cal-game').value) * gameSens;
    const sens = Math.min(15, Math.max(0.05, +(degPerCount / BASE_DEG_PER_COUNT).toFixed(2)));
    const dpi = parseInt($('#cal-import-dpi').value) || null;
    onApply({ sens, dpi });
    close(true);
  });

  $('#cal-dpi').addEventListener('input', renderResultCm);
  $('#cal-accept').addEventListener('click', () => {
    onApply({ sens: resultSens, dpi: parseInt($('#cal-dpi').value) || null });
    close(true);
  });
  $('#cal-redo').addEventListener('click', () => { resetAuto(); show('auto'); });

  return {
    open,
    // dev-only test hook: feed synthetic movement without real pointer lock
    _test: { handleMove, endBurst, get samples() { return samples; }, get resultSens() { return resultSens; }, forceActive() { lockActive = true; } },
  };
}
