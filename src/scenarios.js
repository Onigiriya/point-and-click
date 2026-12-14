import * as THREE from 'three';

// ============================== Ranks ==============================

export const RANKS = [
  { name: '아이언', color: '#9aa0a8' },
  { name: '브론즈', color: '#cd7f32' },
  { name: '실버', color: '#c8cfd9' },
  { name: '골드', color: '#f5c542' },
  { name: '플래티넘', color: '#4fd1c5' },
  { name: '다이아몬드', color: '#7aa2ff' },
  { name: '마스터', color: '#c084fc' },
  { name: '그랜드마스터', color: '#ff5c5c' },
];

// benchmarks: ascending score thresholds, one per rank.
export function rankFor(score, benchmarks) {
  if (!benchmarks || !benchmarks.length) return null;
  let idx = -1;
  for (let i = 0; i < benchmarks.length; i++) {
    if (score >= benchmarks[i]) idx = i;
  }
  if (idx === -1) {
    return {
      name: '등급 없음', color: '#6b7280',
      index: -1,
      progress: { from: 0, to: benchmarks[0], pct: Math.max(0, Math.min(1, score / benchmarks[0])) },
      nextName: RANKS[0].name,
    };
  }
  const rank = RANKS[idx];
  const next = idx + 1 < benchmarks.length ? benchmarks[idx + 1] : null;
  return {
    name: rank.name, color: rank.color, index: idx,
    progress: next
      ? { from: benchmarks[idx], to: next, pct: (score - benchmarks[idx]) / (next - benchmarks[idx]) }
      : { from: benchmarks[idx], to: benchmarks[idx], pct: 1 },
    nextName: next ? RANKS[idx + 1].name : null,
  };
}

// ============================== Target ==============================

class Target {
  constructor(scene, { shape = 'sphere', radius = 0.8, color = 0x2dd4bf, hp = 1 }) {
    this.scene = scene;
    this.radius = radius;
    this.shape = shape;
    this.hp = hp;
    this.maxHp = hp;
    this.velocity = new THREE.Vector3();
    this.spawnedAt = 0;
    this.cell = -1;

    const geo = shape === 'tile'
      ? new THREE.BoxGeometry(radius * 2, radius * 2, 0.12)
      : shape === 'capsule'
        ? new THREE.CapsuleGeometry(radius, radius * 2.2, 6, 14)
        : new THREE.SphereGeometry(radius, 26, 18);
    const c = new THREE.Color(color);
    const mat = new THREE.MeshStandardMaterial({
      color: c, emissive: c, emissiveIntensity: 0.35, roughness: 0.35,
    });
    this.mesh = new THREE.Mesh(geo, mat);
    this.mesh.userData.target = this;
    scene.add(this.mesh);
  }

  get position() { return this.mesh.position; }

  setGlow(on) {
    this.mesh.material.emissiveIntensity = on ? 0.9 : 0.35;
  }

  // Dim inactive bots (used by target-switching scenarios).
  setDim(dim) {
    const m = this.mesh.material;
    m.transparent = true;
    m.opacity = dim ? 0.25 : 1;
    m.emissiveIntensity = dim ? 0.05 : 0.9;
  }

  damageFlash() {
    this.mesh.material.emissiveIntensity = 1.2;
    setTimeout(() => { if (this.mesh.material) this.mesh.material.emissiveIntensity = 0.35; }, 60);
  }

  dispose() {
    this.scene.remove(this.mesh);
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
  }
}

// ============================== Base scenario ==============================

export class ScenarioBase {
  constructor(engine, sfx, def, settings) {
    this.engine = engine;
    this.sfx = sfx;
    this.def = def;
    this.p = def.params || {};
    this.settings = settings;
    this.targetColor = new THREE.Color(settings.targetColor);

    this.targets = [];
    this.score = 0;
    this.shots = 0;
    this.hits = 0;
    this.kills = 0;
    this.elapsed = 0;
  }

  get meshes() { return this.targets.map((t) => t.mesh); }
  get region() {
    const { width = 14, height = 5, distance = 20, yCenter = 2.9 } = this.p;
    return { w: width, h: height, dist: distance, yc: yCenter };
  }

  randomPos(avoid = [], minGapFactor = 2.2) {
    const r = this.region;
    const radius = this.p.radius ?? 0.8;
    for (let tries = 0; tries < 40; tries++) {
      const pos = new THREE.Vector3(
        (Math.random() - 0.5) * r.w,
        r.yc + (Math.random() - 0.5) * r.h,
        -r.dist
      );
      pos.y = Math.max(pos.y, radius + 0.3);
      let ok = true;
      for (const a of avoid) {
        if (a && pos.distanceTo(a) < radius * minGapFactor) { ok = false; break; }
      }
      if (ok) return pos;
    }
    return new THREE.Vector3((Math.random() - 0.5) * r.w, r.yc, -r.dist);
  }

  addTarget(pos, opts = {}) {
    const t = new Target(this.engine.scene, {
      shape: this.p.shape || 'sphere',
      radius: this.p.radius ?? 0.8,
      color: this.targetColor,
      hp: this.p.killHits ?? 1,
      ...opts,
    });
    t.position.copy(pos);
    t.spawnedAt = this.elapsed;
    this.targets.push(t);
    return t;
  }

  removeTarget(t, killed) {
    const i = this.targets.indexOf(t);
    if (i >= 0) this.targets.splice(i, 1);
    if (killed) this.engine.spawnKillEffect(t.position, this.targetColor);
    t.dispose();
  }

  accuracy() { return this.shots > 0 ? this.hits / this.shots : 1; }

  hudAccLabel() { return '명중률'; }
  hudAccValue() { return Math.round(this.accuracy() * 100) + '%'; }

  start() {}
  update(dt) {}
  onTriggerDown() {}
  end() {
    for (const t of [...this.targets]) t.dispose();
    this.targets = [];
  }

  baseResult() {
    return {
      score: Math.max(0, Math.round(this.score)),
      accuracy: this.accuracy(),
      hits: this.hits,
      misses: this.shots - this.hits,
      shots: this.shots,
      kills: this.kills,
    };
  }

  resultStats() {
    const r = this.baseResult();
    return [
      { label: '명중률', value: Math.round(r.accuracy * 100) + '%' },
      { label: '처치', value: r.kills },
      { label: '명중', value: r.hits },
      { label: '빗나감', value: r.misses },
      { label: '초당 처치', value: (r.kills / Math.max(1, this.elapsed)).toFixed(2) },
    ];
  }

  resultMeta() { return {}; }
}

// ============================== Clicking ==============================

class ClickScenario extends ScenarioBase {
  start() {
    const count = this.p.count ?? 3;
    if (this.p.grid) this.initGrid();
    for (let i = 0; i < count; i++) this.spawnOne();
  }

  initGrid() {
    const { rows = 4, cols = 4, cellSize = 1.6 } = this.p.grid;
    const r = this.region;
    this.cells = [];
    for (let y = 0; y < rows; y++) {
      for (let x = 0; x < cols; x++) {
        this.cells.push(new THREE.Vector3(
          (x - (cols - 1) / 2) * cellSize,
          r.yc + ((rows - 1) / 2 - y) * cellSize,
          -r.dist
        ));
      }
    }
  }

  spawnOne() {
    if (this.cells) {
      const used = new Set(this.targets.map((t) => t.cell));
      const free = this.cells.map((_, i) => i).filter((i) => !used.has(i));
      const cell = free[Math.floor(Math.random() * free.length)];
      const t = this.addTarget(this.cells[cell]);
      t.cell = cell;
      return t;
    }
    const avoid = this.targets.map((t) => t.position);
    const t = this.addTarget(this.randomPos(avoid));
    if (this.p.moveSpeed) {
      const ang = Math.random() * Math.PI * 2;
      t.velocity.set(Math.cos(ang) * this.p.moveSpeed, Math.sin(ang) * this.p.moveSpeed * 0.5, 0);
    }
    return t;
  }

  update(dt) {
    if (!this.p.moveSpeed) return;
    const r = this.region;
    const juke = this.p.movement === 'juke';
    for (const t of this.targets) {
      if (juke) {
        // Organic movement: accelerate toward a new random heading every few
        // hundred ms instead of billiard-ball straight lines.
        t.jukeTimer = (t.jukeTimer ?? 0) - dt;
        if (t.jukeTimer <= 0) {
          const sp = this.p.moveSpeed * (0.6 + Math.random() * 0.7);
          const ang = Math.random() * Math.PI * 2;
          t.vTarget = new THREE.Vector3(Math.cos(ang) * sp, Math.sin(ang) * sp * 0.45, 0);
          t.jukeTimer = 0.35 + Math.random() * 0.55;
        }
        t.velocity.lerp(t.vTarget, Math.min(1, dt * 6));
      }
      t.position.addScaledVector(t.velocity, dt);
      const xLim = r.w / 2, yMin = Math.max(0.6, r.yc - r.h / 2), yMax = r.yc + r.h / 2;
      if (t.position.x > xLim) { t.position.x = xLim; t.velocity.x = -Math.abs(t.velocity.x); if (t.vTarget) t.vTarget.x = -Math.abs(t.vTarget.x); }
      if (t.position.x < -xLim) { t.position.x = -xLim; t.velocity.x = Math.abs(t.velocity.x); if (t.vTarget) t.vTarget.x = Math.abs(t.vTarget.x); }
      if (t.position.y > yMax) { t.position.y = yMax; t.velocity.y = -Math.abs(t.velocity.y); if (t.vTarget) t.vTarget.y = -Math.abs(t.vTarget.y); }
      if (t.position.y < yMin) { t.position.y = yMin; t.velocity.y = Math.abs(t.velocity.y); if (t.vTarget) t.vTarget.y = Math.abs(t.vTarget.y); }
    }
  }

  onTriggerDown() {
    this.shots++;
    const hit = this.engine.raycast(this.meshes);
    if (hit) {
      this.hits++;
      const t = hit.object.userData.target;
      t.hp--;
      if (t.hp <= 0) {
        this.kills++;
        this.score += this.p.pointsPerKill ?? 100;
        this.sfx.kill();
        this.removeTarget(t, true);
        this.spawnOne();
      } else {
        this.score += 25;
        t.damageFlash();
        this.sfx.hit();
      }
    } else {
      this.score -= this.p.missPenalty ?? 25;
      this.sfx.miss();
    }
  }
}

// Spidershot-style: one target alternating between center and a random position.
class AlternatingClickScenario extends ClickScenario {
  start() {
    this.atCenter = true;
    this.spawnOne();
  }
  spawnOne() {
    const r = this.region;
    const pos = this.atCenter
      ? new THREE.Vector3(0, r.yc, -r.dist)
      : this.randomPos([new THREE.Vector3(0, r.yc, -r.dist)], 4);
    this.atCenter = !this.atCenter;
    return this.addTarget(pos);
  }
}

// Popcorn: targets launch from the floor in gravity arcs and fall away if not killed.
class PopcornScenario extends ClickScenario {
  start() {
    this.spawnTimer = 0;
    this.escaped = 0;
  }

  spawnOne() {} // stream-driven from update(); no instant respawn on kill

  update(dt) {
    const r = this.region;
    this.spawnTimer -= dt;
    if (this.spawnTimer <= 0 && this.targets.length < (this.p.count ?? 4)) {
      const t = this.addTarget(new THREE.Vector3((Math.random() - 0.5) * r.w, 0.3, -r.dist));
      t.velocity.set((Math.random() - 0.5) * 4, 6.5 + Math.random() * 3.8, 0);
      this.spawnTimer = 0.25 + Math.random() * 0.35;
    }
    const G = 9.5;
    for (const t of [...this.targets]) {
      t.velocity.y -= G * dt;
      t.position.addScaledVector(t.velocity, dt);
      if (t.velocity.y < 0 && t.position.y < -0.6) {
        this.escaped++;
        this.removeTarget(t, false);
      }
    }
  }

  resultStats() {
    return [...super.resultStats().slice(0, 4), { label: '놓친 표적', value: this.escaped }];
  }
  resultMeta() { return { escaped: this.escaped }; }
}

// Bounceshot: targets under gravity, bouncing off the floor and side walls.
class BounceClickScenario extends ClickScenario {
  spawnOne() {
    const t = this.addTarget(this.randomPos(this.targets.map((x) => x.position)));
    t.velocity.set(
      (Math.random() < 0.5 ? -1 : 1) * (2.5 + Math.random() * 3.5),
      (Math.random() - 0.5) * 4,
      0
    );
    return t;
  }

  update(dt) {
    const r = this.region;
    const G = 16;
    for (const t of this.targets) {
      t.velocity.y -= G * dt;
      t.position.addScaledVector(t.velocity, dt);
      const xLim = r.w / 2;
      if (t.position.x > xLim) { t.position.x = xLim; t.velocity.x = -Math.abs(t.velocity.x); }
      if (t.position.x < -xLim) { t.position.x = -xLim; t.velocity.x = Math.abs(t.velocity.x); }
      if (t.position.y < t.radius) {
        t.position.y = t.radius;
        t.velocity.y = 6.5 + Math.random() * 3.5; // fresh bounce height every hop
      }
    }
  }
}

// ============================== Flicking ==============================

class FlickScenario extends ScenarioBase {
  start() {
    this.respawnTimer = 0;
    this.ttks = [];
    this.spawn();
  }
  spawn() {
    const t = this.addTarget(this.randomPos(this.lastKillPos ? [this.lastKillPos] : [], 5));
    t.spawnedAt = this.elapsed;
  }
  update(dt) {
    if (this.targets.length === 0) {
      this.respawnTimer -= dt;
      if (this.respawnTimer <= 0) this.spawn();
    }
  }
  onTriggerDown() {
    this.shots++;
    const hit = this.engine.raycast(this.meshes);
    if (hit) {
      this.hits++;
      this.kills++;
      const t = hit.object.userData.target;
      const ttkMs = (this.elapsed - t.spawnedAt) * 1000;
      this.ttks.push(ttkMs);
      this.score += Math.round(Math.min(350, Math.max(60, 350 - ttkMs * 0.5)));
      this.lastKillPos = t.position.clone();
      this.sfx.kill();
      this.removeTarget(t, true);
      this.respawnTimer = 0.15;
    } else {
      this.score -= this.p.missPenalty ?? 15;
      this.sfx.miss();
    }
  }
  avgTtk() {
    return this.ttks.length ? this.ttks.reduce((a, b) => a + b, 0) / this.ttks.length : 0;
  }
  resultStats() {
    return [
      { label: '명중률', value: Math.round(this.accuracy() * 100) + '%' },
      { label: '처치', value: this.kills },
      { label: '평균 플릭 시간', value: Math.round(this.avgTtk()) + ' ms' },
      { label: '빗나감', value: this.shots - this.hits },
    ];
  }
  resultMeta() { return { avgTtkMs: Math.round(this.avgTtk()) }; }
}

// Dodgeshot: one target that idles, then dashes sideways in sharp bursts.
class DodgeFlickScenario extends FlickScenario {
  spawn() {
    super.spawn();
    const t = this.targets[0];
    t.velocity.set(0, 0, 0);
    t.dashT = 0;
    t.dodgeTimer = 0.5 + Math.random() * 0.8;
  }

  update(dt) {
    super.update(dt); // respawn timer
    const t = this.targets[0];
    if (!t) return;
    if (t.dashT > 0) {
      t.dashT -= dt;
      if (t.dashT <= 0) t.velocity.set(0, 0, 0);
    } else {
      t.dodgeTimer -= dt;
      if (t.dodgeTimer <= 0) {
        const dir = Math.random() < 0.5 ? -1 : 1;
        t.velocity.set(dir * (11 + Math.random() * 6), (Math.random() - 0.5) * 5, 0);
        t.dashT = 0.13 + Math.random() * 0.06;
        t.dodgeTimer = 0.6 + Math.random() * 0.9;
      }
    }
    const r = this.region;
    t.position.addScaledVector(t.velocity, dt);
    const xLim = r.w / 2;
    const yMin = Math.max(t.radius + 0.3, r.yc - r.h / 2);
    const yMax = r.yc + r.h / 2;
    if (t.position.x > xLim) { t.position.x = xLim; t.velocity.x = -Math.abs(t.velocity.x); }
    if (t.position.x < -xLim) { t.position.x = -xLim; t.velocity.x = Math.abs(t.velocity.x); }
    if (t.position.y > yMax) { t.position.y = yMax; t.velocity.y = -Math.abs(t.velocity.y); }
    if (t.position.y < yMin) { t.position.y = yMin; t.velocity.y = Math.abs(t.velocity.y); }
  }
}

// ============================== Tracking ==============================

class TrackScenario extends ScenarioBase {
  start() {
    this.onTime = 0;
    this.heldTime = 0;
    this.changeTimer = 0;
    const r = this.region;
    // Jumping bots stand on the floor (capsule center = half height above ground).
    this.groundY = this.p.jump ? this.p.radius * 2.1 : r.yc;
    this.bot = this.addTarget(
      new THREE.Vector3(0, this.groundY, -r.dist),
      this.p.capsule ? { shape: 'capsule' } : {}
    );
    this.jumpTimer = 0.8;
    this.pickVelocity();
  }

  pickVelocity() {
    const speed = (this.p.moveSpeed ?? 7) * (0.7 + Math.random() * 0.6);
    if (this.p.air) {
      const ang = Math.random() * Math.PI * 2;
      const vy = (Math.random() - 0.5) * speed * 0.8;
      this.bot.velocity.set(Math.cos(ang) * speed, vy, 0);
    } else {
      const dir = this.bot.velocity.x >= 0 ? -1 : 1; // strafe: flip direction
      this.bot.velocity.x = dir * speed; // leave velocity.y to gravity/jumps
    }
    this.changeTimer = 0.3 + Math.random() * (this.p.air ? 0.9 : 0.6);
  }

  update(dt) {
    const r = this.region;
    const b = this.bot;
    this.changeTimer -= dt;
    if (this.changeTimer <= 0) this.pickVelocity();

    if (this.p.jump) b.velocity.y -= 22 * dt;
    b.position.addScaledVector(b.velocity, dt);
    const xLim = r.w / 2;
    if (b.position.x > xLim) { b.position.x = xLim; b.velocity.x = -Math.abs(b.velocity.x); }
    if (b.position.x < -xLim) { b.position.x = -xLim; b.velocity.x = Math.abs(b.velocity.x); }
    if (this.p.jump) {
      if (b.position.y <= this.groundY) {
        b.position.y = this.groundY;
        b.velocity.y = 0;
        this.jumpTimer -= dt;
        if (this.jumpTimer <= 0) {
          b.velocity.y = 8; // hop ~1.5m
          this.jumpTimer = 0.7 + Math.random() * 1.5;
        }
      }
    } else {
      const yMin = Math.max(b.radius + 0.3, r.yc - r.h / 2);
      const yMax = r.yc + r.h / 2;
      if (b.position.y > yMax) { b.position.y = yMax; b.velocity.y = -Math.abs(b.velocity.y); }
      if (b.position.y < yMin) { b.position.y = yMin; b.velocity.y = Math.abs(b.velocity.y); }
    }

    if (this.engine.shooting) {
      this.heldTime += dt;
      const hit = this.engine.raycast(this.meshes);
      if (hit) {
        this.onTime += dt;
        this.score += dt * 100;
        b.setGlow(true);
      } else {
        b.setGlow(false);
      }
    } else {
      b.setGlow(false);
    }
  }

  hudAccLabel() { return '표적 추적'; }
  hudAccValue() {
    const pct = this.elapsed > 0 ? (this.onTime / this.elapsed) * 100 : 0;
    return Math.round(pct) + '%';
  }
  accuracy() { return this.elapsed > 0 ? this.onTime / this.elapsed : 0; }

  resultStats() {
    return [
      { label: '표적을 조준한 시간', value: this.onTime.toFixed(1) + '초' },
      { label: '조준 유지율', value: Math.round(this.accuracy() * 100) + '%' },
      { label: '발사 버튼 누른 시간', value: this.heldTime.toFixed(1) + '초' },
    ];
  }
  resultMeta() { return { timeOnTarget: +this.onTime.toFixed(2) }; }
  baseResult() {
    return {
      score: Math.max(0, Math.round(this.score)),
      accuracy: this.accuracy(),
      hits: 0, misses: 0, shots: 0, kills: 0,
    };
  }
}

// Target Switch (PatTargetSwitch-style): several juking bots, only the glowing
// one scores. The active bot rotates every couple of seconds with a sound cue.
class SwitchTrackScenario extends ScenarioBase {
  start() {
    this.onTime = 0;
    this.heldTime = 0;
    const r = this.region;
    const n = this.p.botCount ?? 3;
    this.groundY = this.p.radius * 2.1;
    for (let i = 0; i < n; i++) {
      const t = this.addTarget(
        new THREE.Vector3(((i + 0.5) / n - 0.5) * r.w, this.groundY, -r.dist),
        { shape: 'capsule' }
      );
      t.velocity.set((Math.random() < 0.5 ? -1 : 1) * (this.p.moveSpeed ?? 6), 0, 0);
      t.jukeTimer = 0.4 + Math.random();
    }
    this.activeIndex = 0;
    this.switchTimer = 2;
    this.applyActive();
  }

  applyActive() {
    this.targets.forEach((t, i) => t.setDim(i !== this.activeIndex));
  }

  update(dt) {
    const r = this.region;
    const xLim = r.w / 2;
    for (const t of this.targets) {
      t.jukeTimer -= dt;
      if (t.jukeTimer <= 0) {
        const sp = (this.p.moveSpeed ?? 6) * (0.6 + Math.random() * 0.8);
        t.velocity.x = (Math.random() < 0.5 ? -1 : 1) * sp;
        t.jukeTimer = 0.4 + Math.random() * 0.8;
      }
      t.position.addScaledVector(t.velocity, dt);
      if (t.position.x > xLim) { t.position.x = xLim; t.velocity.x = -Math.abs(t.velocity.x); }
      if (t.position.x < -xLim) { t.position.x = -xLim; t.velocity.x = Math.abs(t.velocity.x); }
    }

    this.switchTimer -= dt;
    if (this.switchTimer <= 0) {
      let next = Math.floor(Math.random() * this.targets.length);
      if (next === this.activeIndex) next = (next + 1) % this.targets.length;
      this.activeIndex = next;
      this.applyActive();
      this.sfx.tick();
      this.switchTimer = 1.4 + Math.random() * 1.2;
    }

    if (this.engine.shooting) {
      this.heldTime += dt;
      const hit = this.engine.raycast(this.meshes);
      if (hit && hit.object.userData.target === this.targets[this.activeIndex]) {
        this.onTime += dt;
        this.score += dt * 100;
      }
    }
  }

  hudAccLabel() { return '표적 추적'; }
  hudAccValue() { return Math.round((this.elapsed ? this.onTime / this.elapsed : 0) * 100) + '%'; }
  accuracy() { return this.elapsed > 0 ? this.onTime / this.elapsed : 0; }

  baseResult() {
    return {
      score: Math.max(0, Math.round(this.score)),
      accuracy: this.accuracy(),
      hits: 0, misses: 0, shots: 0, kills: 0,
    };
  }
  resultStats() {
    return [
      { label: '표적을 조준한 시간', value: this.onTime.toFixed(1) + '초' },
      { label: '조준 유지율', value: Math.round(this.accuracy() * 100) + '%' },
      { label: '발사 버튼 누른 시간', value: this.heldTime.toFixed(1) + '초' },
    ];
  }
  resultMeta() { return { timeOnTarget: +this.onTime.toFixed(2) }; }
}

// ============================== Reaction ==============================

class ReactionScenario extends ScenarioBase {
  start() {
    this.state = 'waiting';
    this.stateTimer = this.nextDelay();
    this.times = [];
    this.spawnAt = 0;
  }
  nextDelay() { return 0.6 + Math.random() * 1.4; }

  update(dt) {
    this.stateTimer -= dt;
    if (this.state === 'waiting' && this.stateTimer <= 0) {
      const r = this.region;
      this.addTarget(new THREE.Vector3(
        (Math.random() - 0.5) * r.w,
        r.yc + (Math.random() - 0.5) * r.h,
        -r.dist
      ));
      this.spawnAt = this.elapsed;
      this.state = 'active';
    } else if (this.state === 'gap' && this.stateTimer <= 0) {
      this.state = 'waiting';
      this.stateTimer = this.nextDelay();
    }
  }

  onTriggerDown() {
    this.shots++;
    if (this.state !== 'active') {
      // fired early — small penalty
      this.score -= 10;
      this.sfx.miss();
      return;
    }
    const hit = this.engine.raycast(this.meshes);
    if (hit) {
      this.hits++;
      this.kills++;
      const ms = (this.elapsed - this.spawnAt) * 1000;
      this.times.push(ms);
      this.score += Math.round(Math.min(350, Math.max(50, ms <= 150 ? 350 : 350 - (ms - 150) * 0.5)));
      this.sfx.kill();
      this.removeTarget(hit.object.userData.target, true);
      this.state = 'gap';
      this.stateTimer = 0.35;
    } else {
      this.score -= 15;
      this.sfx.miss();
    }
  }

  avgMs() { return this.times.length ? this.times.reduce((a, b) => a + b, 0) / this.times.length : 0; }
  bestMs() { return this.times.length ? Math.min(...this.times) : 0; }

  hudAccLabel() { return '평균 반응'; }
  hudAccValue() { return this.times.length ? Math.round(this.avgMs()) + 'ms' : '—'; }

  resultStats() {
    return [
      { label: '평균 반응 시간', value: Math.round(this.avgMs()) + ' ms' },
      { label: '최고 반응 시간', value: Math.round(this.bestMs()) + ' ms' },
      { label: '명중한 표적', value: this.kills },
      { label: '명중률', value: Math.round(this.accuracy() * 100) + '%' },
    ];
  }
  resultMeta() { return { avgReactionMs: Math.round(this.avgMs()), bestReactionMs: Math.round(this.bestMs()) }; }
}

// ============================== Registry ==============================

const MODES = {
  click: ClickScenario,
  alternating: AlternatingClickScenario,
  popcorn: PopcornScenario,
  bounce: BounceClickScenario,
  flick: FlickScenario,
  dodge: DodgeFlickScenario,
  track: TrackScenario,
  switch: SwitchTrackScenario,
  reaction: ReactionScenario,
};

export const SCENARIOS = [
  {
    // First-time intro: hidden from the scenario grid, ends after 10 kills,
    // 1s countdown, big forgiving targets, no miss penalty.
    id: 'welcome', name: '환영 훈련장', cat: 'Clicking', duration: 60,
    hidden: true, killTarget: 10, countdown: 1,
    desc: '처음 방문한 사용자를 위한 안내 훈련입니다.',
    mode: 'click',
    params: { count: 3, radius: 1.1, width: 12, height: 4.5, yCenter: 2.9, distance: 18, missPenalty: 0 },
    benchmarks: null,
  },
  {
    id: 'gridshot', name: '그리드샷', cat: 'Clicking', duration: 60,
    desc: '표적 세 개가 항상 떠 있습니다. 하나를 맞히면 새 표적이 나타나는 대표적인 속사 훈련입니다.',
    mode: 'click',
    params: { count: 3, radius: 0.9, width: 14, height: 5, yCenter: 2.9, distance: 20 },
    benchmarks: [3000, 6000, 9000, 12000, 15000, 18000, 21000, 24000],
  },
  {
    id: 'tilefrenzy', name: '타일 광란', cat: 'Clicking', duration: 60,
    desc: '타일 벽에서 한 번에 세 개가 켜집니다. 고정된 격자에서 클릭 속도를 훈련합니다.',
    mode: 'click',
    params: { count: 3, radius: 0.72, shape: 'tile', width: 8, height: 8, yCenter: 3.2, distance: 18, grid: { rows: 4, cols: 4, cellSize: 1.65 } },
    benchmarks: [4000, 7000, 10000, 13000, 16000, 19000, 22000, 25000],
  },
  {
    id: 'sixshot', name: '식스샷', cat: 'Clicking', duration: 60,
    desc: '작은 고정 표적 여섯 개를 빠르게 맞혀 명중률을 높이세요.',
    mode: 'click',
    params: { count: 6, radius: 0.45, width: 10, height: 4.5, yCenter: 2.9, distance: 20 },
    benchmarks: [2500, 5000, 7500, 10000, 12500, 15000, 17500, 20000],
  },
  {
    id: 'microshot', name: '마이크로샷', cat: 'Clicking', duration: 60,
    desc: '좁은 영역에 나타나는 작은 표적을 정밀하게 맞히세요. 빗나가면 점수가 깎입니다.',
    mode: 'click',
    params: { count: 3, radius: 0.33, width: 8, height: 3.5, yCenter: 2.9, distance: 20, missPenalty: 40 },
    benchmarks: [2000, 4000, 6000, 8000, 10000, 12000, 14000, 16000],
  },
  {
    id: 'spidershot', name: '스파이더샷', cat: 'Clicking', duration: 60,
    desc: '표적 하나가 중앙과 무작위 위치를 오갑니다. 조준점을 중앙으로 되돌리는 플릭을 훈련하세요.',
    mode: 'alternating',
    params: { radius: 0.55, width: 12, height: 5, yCenter: 2.9, distance: 20 },
    benchmarks: [1500, 3000, 4500, 6000, 7500, 9000, 10500, 12000],
  },
  {
    id: 'motionstrike', name: '모션 스트라이크', cat: 'Clicking', duration: 60,
    desc: '표적 두 개가 갑자기 방향을 바꾸며 움직입니다. 압박 속에서 움직이는 표적을 맞히세요.',
    mode: 'click',
    params: { count: 2, radius: 0.7, width: 14, height: 4, yCenter: 2.9, distance: 20, moveSpeed: 7, movement: 'juke' },
    benchmarks: [1500, 3000, 4500, 6000, 7500, 9000, 10500, 12000],
  },
  {
    id: 'popcorn', name: '팝콘', cat: 'Clicking', duration: 60,
    desc: '표적이 바닥에서 포물선을 그리며 튀어 올랐다가 떨어집니다. 공중의 표적을 맞히세요.',
    mode: 'popcorn',
    params: { count: 4, radius: 0.45, width: 16, height: 5, yCenter: 2.9, distance: 20, missPenalty: 20 },
    benchmarks: [1500, 3000, 4500, 6000, 7500, 9000, 10500, 12000],
  },
  {
    id: 'bounceshot', name: '바운스샷', cat: 'Clicking', duration: 60,
    desc: '표적 세 개가 예측할 수 없는 높이로 계속 튀어 오릅니다. 가장 높은 순간을 노리세요.',
    mode: 'bounce',
    params: { count: 3, radius: 0.6, width: 14, height: 5, yCenter: 3.2, distance: 20 },
    benchmarks: [1500, 3000, 4500, 6000, 7500, 9000, 10500, 12000],
  },
  {
    id: 'flickshot', name: '플릭샷', cat: 'Flicking', duration: 60,
    desc: '조준점에서 멀리 떨어진 표적 하나를 빠르게 플릭해 맞히세요.',
    mode: 'flick',
    params: { radius: 0.6, width: 16, height: 5, yCenter: 2.9, distance: 18 },
    benchmarks: [2000, 4000, 6000, 8000, 10000, 12000, 13500, 15000],
  },
  {
    id: 'dodgeshot', name: '닷지샷', cat: 'Flicking', duration: 60,
    desc: '가만히 있던 표적이 순식간에 옆으로 돌진합니다. 회피 동작 사이를 노려 빠르게 맞히세요.',
    mode: 'dodge',
    params: { radius: 0.55, width: 16, height: 5, yCenter: 2.9, distance: 18 },
    benchmarks: [1500, 3000, 4500, 6000, 7500, 9000, 10000, 11000],
  },
  {
    id: 'strafetrack', name: '좌우 이동 추적', cat: 'Tracking', duration: 60,
    desc: '표적이 좌우로 움직이며 갑자기 방향을 바꿉니다. 발사 버튼을 누른 채 조준을 따라가세요.',
    mode: 'track',
    params: { radius: 0.8, width: 16, height: 0, yCenter: 2.6, distance: 16, moveSpeed: 8 },
    benchmarks: [1200, 1800, 2400, 3000, 3600, 4200, 4800, 5400],
  },
  {
    id: 'airtrack', name: '공중 표적 추적', cat: 'Tracking', duration: 60,
    desc: '표적이 화면에서 자유롭게 떠다닙니다. 모든 방향으로 부드럽게 조준을 따라가세요.',
    mode: 'track',
    params: { radius: 0.9, width: 16, height: 6, yCenter: 3.2, distance: 18, moveSpeed: 6, air: true },
    benchmarks: [1000, 1600, 2200, 2800, 3400, 4000, 4600, 5200],
  },
  {
    id: 'ascendedtrack', name: '점프 표적 추적', cat: 'Tracking', duration: 60,
    desc: '표적이 좌우로 빠르게 움직이고 점프합니다. 높낮이가 바뀌어도 조준을 유지하세요.',
    mode: 'track',
    params: { radius: 0.55, capsule: true, jump: true, width: 14, height: 0, yCenter: 1.2, distance: 16, moveSpeed: 7 },
    benchmarks: [1000, 1500, 2100, 2700, 3300, 3900, 4500, 5100],
  },
  {
    id: 'switchtrack', name: '표적 전환', cat: 'Tracking', duration: 60,
    desc: '표적 세 개 중 빛나는 표적만 점수로 인정됩니다. 빛이 바뀌는 즉시 새 표적으로 조준을 옮기세요.',
    mode: 'switch',
    params: { radius: 0.55, botCount: 3, width: 16, height: 0, yCenter: 1.2, distance: 17, moveSpeed: 6 },
    benchmarks: [800, 1400, 2000, 2600, 3200, 3800, 4400, 5000],
  },
  {
    id: 'reflexshot', name: '반사 신경 사격', cat: 'Reaction', duration: 60,
    desc: '잠시 기다린 뒤 나타나는 표적을 즉시 맞히세요. 반응 속도에 따라 점수가 정해집니다.',
    mode: 'reaction',
    params: { radius: 0.55, width: 7, height: 3, yCenter: 2.9, distance: 18 },
    benchmarks: [2000, 3500, 5000, 6000, 7000, 8000, 8800, 9500],
  },
];

// ============================== Benchmark ==============================

// Fixed gauntlet, always played at standard settings so results are comparable.
export const BENCHMARK = {
  ids: ['gridshot', 'microshot', 'strafetrack', 'airtrack', 'flickshot', 'dodgeshot', 'reflexshot'],
  categories: {
    Clicking: ['gridshot', 'microshot'],
    Tracking: ['strafetrack', 'airtrack'],
    Flicking: ['flickshot', 'dodgeshot'],
    Reaction: ['reflexshot'],
  },
};

// Focus routines recommended for a weak category.
export const FOCUS_SETS = {
  Clicking: ['gridshot', 'microshot', 'sixshot', 'tilefrenzy'],
  Tracking: ['strafetrack', 'airtrack', 'ascendedtrack', 'switchtrack'],
  Flicking: ['flickshot', 'dodgeshot', 'spidershot', 'microshot'],
  Reaction: ['reflexshot', 'dodgeshot', 'spidershot', 'flickshot'],
};

// Continuous skill value 0..8 from a score against rank thresholds:
// 0..1 = progress toward Iron, 1..2 = Iron, … 8 = top of Grandmaster.
export function skillValue(score, benchmarks) {
  if (!benchmarks || !benchmarks.length) return 0;
  if (score < benchmarks[0]) return Math.max(0, score / benchmarks[0]);
  for (let i = benchmarks.length - 1; i >= 0; i--) {
    if (score >= benchmarks[i]) {
      if (i === benchmarks.length - 1) return 8;
      return i + 1 + (score - benchmarks[i]) / (benchmarks[i + 1] - benchmarks[i]);
    }
  }
  return 0;
}

export function valueRank(v) {
  if (v < 1) return { name: '등급 없음', color: '#6b7280' };
  return RANKS[Math.min(RANKS.length - 1, Math.floor(v - 1))];
}

export const PLAYLISTS = [
  {
    id: 'daily-warmup',
    name: '매일 준비 훈련',
    desc: '시나리오 6개 · 약 6분 · 클릭, 플릭, 트래킹, 반응을 한 번에 훈련합니다.',
    ids: ['gridshot', 'spidershot', 'flickshot', 'strafetrack', 'microshot', 'reflexshot'],
  },
  {
    id: 'movement-mastery',
    name: '움직임 집중 훈련',
    desc: '시나리오 6개 · 약 6분 · 포물선, 바운스, 방향 전환, 점프 표적을 훈련합니다.',
    ids: ['popcorn', 'bounceshot', 'motionstrike', 'dodgeshot', 'ascendedtrack', 'switchtrack'],
  },
];

export function customToDef(c) {
  const modeMap = { click: 'click', moving: 'click', bounce: 'bounce', flick: 'flick', dodge: 'dodge', track: 'track' };
  return {
    id: c.id,
    name: c.name,
    cat: 'Custom',
    duration: c.duration,
    desc: `사용자 지정 시나리오 — 표적 ${c.count}개, 크기 ${c.size}, 거리 ${c.distance}.`,
    mode: modeMap[c.mode] || 'click',
    custom: true,
    params: {
      count: c.count,
      radius: c.size,
      width: c.width,
      height: c.height,
      yCenter: Math.max(1.2, Math.min(6, 1.2 + c.height / 2)),
      distance: c.distance,
      moveSpeed: c.mode === 'moving' || c.mode === 'track' ? c.speed : 0,
      movement: c.mode === 'moving' ? 'juke' : undefined,
      killHits: c.hits,
      air: c.mode === 'track' && c.height > 1,
    },
    benchmarks: null,
  };
}

export function createScenario(def, engine, sfx, settings) {
  const Cls = MODES[def.mode] || ClickScenario;
  return new Cls(engine, sfx, def, settings);
}
