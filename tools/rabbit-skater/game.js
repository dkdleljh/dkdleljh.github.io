// Rabbit Skater HTML5 spinoff (stage 10).
// Lightweight endless runner using the same combo / fever / daily-mission rules
// as the Android app (rules.js). Fixed 60 Hz simulation, capped DPR and pooled
// particles keep mobile browsers at 60fps with no per-frame allocations.

import {
  ComboTracker, MissionState, riskFreeHydrateMissions, localDayIndex,
  FEVER_THRESHOLD,
} from './rules.js';
import { createI18n, resolveLang } from './i18n.js';

const $ = (id) => document.getElementById(id);
const canvas = $('game');
const ctx = canvas.getContext('2d', { alpha: false });
const i18n = createI18n(resolveLang(navigator.language));
const t = (key, params) => i18n.t(key, params);

document.documentElement.lang = i18n.lang;

const ui = {
  title: $('title'), subtitle: $('subtitle'), startButton: $('start-button'), tapHint: $('tap-hint'),
  hudDistance: $('hud-distance'), hudCoins: $('hud-coins'), hudBest: $('hud-best'),
  hudCombo: $('hud-combo'), hudFever: $('hud-fever'),
  notice: $('notice'), startOverlay: $('start-overlay'), resultOverlay: $('result-overlay'),
  resultTitle: $('result-title'), resultText: $('result-text'), retryButton: $('retry-button'),
  shareButton: $('share-button'), missionPanel: $('mission-panel'), missionsTitle: $('missions-title'),
  wallet: $('wallet'), missionsList: $('missions-list'),
};

function applyStaticText() {
  ui.title.textContent = t('title');
  ui.subtitle.textContent = t('subtitle');
  ui.startButton.textContent = t('start');
  ui.tapHint.textContent = t('tapToJump');
  ui.resultTitle.textContent = t('gameOver');
  ui.retryButton.textContent = t('retry');
  ui.shareButton.textContent = t('share');
  ui.missionsTitle.textContent = t('missions');
}

// ---------------------------------------------------------------------------
// Local storage: wallet, best records and today's mission state.
// ---------------------------------------------------------------------------
const STORAGE_KEY = 'rabbitSkaterWeb.v1';
const memoryStore = { walletCoins: 0, bestDistance: 0, bestCombo: 0, missionRaw: null };

function loadStore() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return { ...memoryStore };
    const parsed = JSON.parse(raw);
    return {
      walletCoins: Number.isFinite(parsed.walletCoins) ? Math.max(0, Math.floor(parsed.walletCoins)) : 0,
      bestDistance: Number.isFinite(parsed.bestDistance) ? Math.max(0, parsed.bestDistance) : 0,
      bestCombo: Number.isFinite(parsed.bestCombo) ? Math.max(0, Math.floor(parsed.bestCombo)) : 0,
      missionRaw: parsed.missionRaw && typeof parsed.missionRaw === 'object' ? parsed.missionRaw : null,
    };
  } catch (error) {
    return { ...memoryStore };
  }
}

function saveStore() {
  Object.assign(memoryStore, store);
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify(store)); } catch (error) { /* private mode */ }
}

const store = loadStore();
const todayIndex = () => localDayIndex(Date.now(), -new Date().getTimezoneOffset());
let missionState = riskFreeHydrateMissions(store.missionRaw, todayIndex());
if (!store.missionRaw || store.missionRaw.day !== missionState.day) {
  store.missionRaw = missionState;
  saveStore();
}

// ---------------------------------------------------------------------------
// Geometry (CSS pixels; canvas backing store capped at DPR 2 for 60fps mobile).
// ---------------------------------------------------------------------------
let W = 0, H = 0, dpr = 1;
let groundY = 0, body = 60, rabbitX = 90, pxPerMeter = 40;
let backdrop = null;

function resize() {
  W = Math.max(1, canvas.clientWidth || window.innerWidth);
  H = Math.max(1, canvas.clientHeight || window.innerHeight);
  dpr = Math.min(window.devicePixelRatio || 1, 2);
  canvas.width = Math.round(W * dpr);
  canvas.height = Math.round(H * dpr);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  groundY = H * 0.78;
  body = Math.min(92, Math.max(34, H * 0.145));
  rabbitX = Math.min(W * 0.22, Math.max(body * 1.1, W * 0.15));
  pxPerMeter = body * 0.66;
  const grad = ctx.createLinearGradient(0, 0, 0, H);
  grad.addColorStop(0, '#1b2a36');
  grad.addColorStop(0.6, '#141d27');
  grad.addColorStop(1, '#12181f');
  backdrop = grad;
  if (typeof draw === 'function') draw(0);
}

// ---------------------------------------------------------------------------
// Game state.
// ---------------------------------------------------------------------------
const STEP = 1 / 60;
const combo = new ComboTracker();
let state = 'ready'; // ready | running | over
let distanceMeters = 0;
let runCoins = 0;
let jumpY = 0, jumpVy = 0, grounded = true;
let obstacleTimer = 0.9, coinTimer = 0.4;
let obstacles = [];
let coins = [];
let sessionFeverStarts = 0;
let lastRun = { distance: 0, coins: 0, combo: 0 };

// Fixed-size particle pool: no allocation while running.
const PARTICLE_COUNT = 96;
const pX = new Float32Array(PARTICLE_COUNT);
const pY = new Float32Array(PARTICLE_COUNT);
const pVx = new Float32Array(PARTICLE_COUNT);
const pVy = new Float32Array(PARTICLE_COUNT);
const pLife = new Float32Array(PARTICLE_COUNT);
const pMax = new Float32Array(PARTICLE_COUNT);
const pColor = new Array(PARTICLE_COUNT).fill('#FFD75E');
let nextParticle = 0;

const stats = { frames: 0, elapsed: 0, maxDelta: 0 };
let lastTimestamp = 0;
let accumulator = 0;

function speedForDistance() {
  return body * 5.2 * (1 + Math.min(0.6, distanceMeters / 800));
}

function spawnObstacle() {
  const h = body * (0.55 + Math.random() * 0.55);
  const w = body * (0.45 + Math.random() * 0.25);
  obstacles.push({ x: W + w, w, h });
  obstacleTimer = 0.95 + Math.random() * 0.85;
}

function spawnCoins() {
  const count = 3 + Math.floor(Math.random() * 3);
  const spacing = body * 0.52;
  const arc = Math.random() < 0.45;
  const baseY = groundY - body * (0.55 + Math.random() * 0.35);
  for (let i = 0; i < count; i += 1) {
    const lift = arc ? Math.sin((i + 1) / (count + 1) * Math.PI) * body * 1.55 : 0;
    coins.push({ x: W + body * 0.5 + i * spacing, y: baseY - lift, r: Math.max(6, body * 0.14), phase: i * 0.5 });
  }
  coinTimer = 0.75 + Math.random() * 0.55;
}

function spawnBurst(x, y, count, color) {
  for (let i = 0; i < count; i += 1) {
    const index = nextParticle;
    nextParticle = (nextParticle + 1) % PARTICLE_COUNT;
    pX[index] = x;
    pY[index] = y;
    pVx[index] = (Math.random() * 2 - 1) * body * 3.2;
    pVy[index] = (Math.random() * 2 - 1.2) * body * 2.2;
    pMax[index] = 0.3 + Math.random() * 0.3;
    pLife[index] = pMax[index];
    pColor[index] = color;
  }
}

function resetRun() {
  obstacles = [];
  coins = [];
  distanceMeters = 0;
  runCoins = 0;
  jumpY = 0;
  jumpVy = 0;
  grounded = true;
  combo.reset();
  sessionFeverStarts = 0;
  obstacleTimer = 0.9;
  coinTimer = 0.35;
  accumulator = 0;
  pLife.fill(0);
}

function startRun() {
  resetRun();
  state = 'running';
  ui.startOverlay.hidden = true;
  ui.resultOverlay.hidden = true;
  ui.notice.hidden = true;
  ui.missionPanel.classList.add('hidden');
  updateHud(true);
}

function jump() {
  if (state !== 'running') return;
  if (grounded) {
    grounded = false;
    jumpVy = -body * 15.5;
    spawnBurst(rabbitX, groundY - body * 0.2, 4, '#8fb3c9');
  }
}

function die() {
  if (state !== 'running') return;
  if (window.__rabbitSkater && window.__rabbitSkater.invincible) return;
  state = 'over';
  const distance = Math.floor(distanceMeters);
  const fevers = combo.state.feverStarts;
  const bestCombo = combo.state.bestCombo;
  lastRun = { distance: distanceMeters, coins: runCoins, combo: bestCombo };
  missionState = missionState.applyRun(distance, runCoins, fevers);
  store.walletCoins += runCoins;
  store.bestDistance = Math.max(store.bestDistance, distanceMeters);
  store.bestCombo = Math.max(store.bestCombo, bestCombo);
  store.missionRaw = missionState;
  saveStore();
  ui.resultText.textContent = t('result', {
    d: distanceMeters.toFixed(1), c: runCoins, m: bestCombo,
  });
  ui.resultOverlay.hidden = false;
  ui.missionPanel.classList.remove('hidden');
  refreshMissions();
  combo.reset();
  updateHud(true);
  window.dispatchEvent(new CustomEvent('rabbit-skater-run-end', {
    detail: { distance: distanceMeters, coins: runCoins, combo: bestCombo, fevers },
  }));
}

function update(dt) {
  const speed = speedForDistance();
  distanceMeters += (speed * dt) / pxPerMeter;
  updatePhysics(dt);

  obstacleTimer -= dt;
  if (obstacleTimer <= 0) spawnObstacle();
  coinTimer -= dt;
  if (coinTimer <= 0) spawnCoins();

  let n = 0;
  for (let i = 0; i < obstacles.length; i += 1) {
    const o = obstacles[i];
    o.x -= speed * dt;
    if (o.x + o.w > -body) obstacles[n++] = o;
  }
  obstacles.length = n;

  const bodyCenterY = groundY - jumpY - body * 0.55;
  n = 0;
  for (let i = 0; i < coins.length; i += 1) {
    const c = coins[i];
    c.x -= speed * dt;
    c.phase += dt * 6;
    const dx = c.x - rabbitX;
    const dy = c.y - bodyCenterY;
    const reach = c.r + body * 0.48;
    if (dx * dx + dy * dy <= reach * reach) {
      const beforeFevers = combo.state.feverStarts;
      const value = combo.onCoin();
      runCoins += value;
      const feverStarted = combo.state.feverStarts > beforeFevers;
      spawnBurst(c.x, c.y, feverStarted ? 18 : 6, feverStarted ? '#FF8A50' : '#FFD75E');
      if (feverStarted && sessionFeverStarts === beforeFevers) sessionFeverStarts = combo.state.feverStarts;
      continue;
    }
    if (c.x + c.r > -body) coins[n++] = c;
  }
  coins.length = n;

  // Collision with obstacles (AABB against the rabbit body).
  const rxLeft = rabbitX - body * 0.34;
  const rxRight = rabbitX + body * 0.34;
  const ryTop = groundY - jumpY - body * 1.02;
  const ryBottom = groundY - jumpY;
  for (let i = 0; i < obstacles.length; i += 1) {
    const o = obstacles[i];
    const oTop = groundY - o.h;
    if (rxRight > o.x && rxLeft < o.x + o.w && ryBottom > oTop && ryTop < groundY) {
      die();
      return;
    }
  }

  combo.update(dt);

  // Particles (life in seconds; light gravity).
  for (let i = 0; i < PARTICLE_COUNT; i += 1) {
    if (pLife[i] <= 0) continue;
    pLife[i] -= dt;
    pX[i] += pVx[i] * dt;
    pY[i] += pVy[i] * dt;
    pVy[i] += body * 7 * dt;
  }
}

function updatePhysics(dt) {
  if (grounded) return;
  // jumpY is height above ground; jumpVy negative = moving up.
  jumpY -= jumpVy * dt;
  jumpVy += body * 55 * dt;
  if (jumpY <= 0) {
    jumpY = 0;
    jumpVy = 0;
    grounded = true;
  }
}

// ---------------------------------------------------------------------------
// Rendering
// ---------------------------------------------------------------------------
function drawRabbit() {
  const x = rabbitX;
  const feet = groundY - jumpY;
  const scale = body / 60;
  const tilt = state === 'running' ? Math.max(-0.25, Math.min(0.25, jumpVy / (body * 40))) : 0;
  ctx.save();
  ctx.translate(x, feet);
  ctx.rotate(tilt);
  ctx.scale(scale, scale);
  // Ears
  ctx.fillStyle = '#f5f5fa';
  ctx.beginPath(); ctx.ellipse(-12, -74, 8, 26, -0.15, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.ellipse(12, -74, 8, 26, 0.15, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#ff8a50';
  ctx.beginPath(); ctx.ellipse(-12, -74, 4, 16, -0.15, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.ellipse(12, -74, 4, 16, 0.15, 0, Math.PI * 2); ctx.fill();
  // Head + body
  ctx.fillStyle = '#f5f5fa';
  ctx.beginPath(); ctx.ellipse(0, -42, 24, 22, 0, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.ellipse(0, -18, 26, 22, 0, 0, Math.PI * 2); ctx.fill();
  // Eyes
  ctx.fillStyle = '#181a21';
  ctx.beginPath(); ctx.arc(-9, -45, 3.2, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.arc(9, -45, 3.2, 0, Math.PI * 2); ctx.fill();
  // Nose + scarf
  ctx.fillStyle = '#ff8a50';
  ctx.beginPath(); ctx.ellipse(0, -36, 4, 3, 0, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#ffd75e';
  ctx.fillRect(-24, -24, 48, 9);
  // Wheel underneath
  ctx.fillStyle = '#2f5160';
  ctx.beginPath(); ctx.arc(0, -6, 12, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = '#ffd75e';
  ctx.lineWidth = 3;
  ctx.beginPath(); ctx.arc(0, -6, 6, 0, Math.PI * 2); ctx.stroke();
  ctx.restore();
}

function draw() {
  const fever = combo.state.feverActive;
  ctx.fillStyle = backdrop || '#12181f';
  ctx.fillRect(0, 0, W, H);

  // Parallax hills computed from distance (no random per frame).
  const scroll = distanceMeters * pxPerMeter;
  const hillY = groundY - body * 1.2;
  ctx.fillStyle = '#1b2f3b';
  for (let i = -1; i < Math.ceil(W / (body * 6)) + 1; i += 1) {
    const bx = ((i * body * 6 - scroll * 0.25) % (W + body * 6) + W + body * 6) % (W + body * 6) - body * 3;
    ctx.beginPath();
    ctx.ellipse(bx, hillY + body * 2.4, body * 3.8, body * 2.6, 0, Math.PI, 0);
    ctx.fill();
  }
  ctx.fillStyle = '#16242e';
  for (let i = -1; i < Math.ceil(W / (body * 4.2)) + 1; i += 1) {
    const bx = ((i * body * 4.2 - scroll * 0.5) % (W + body * 4.2) + W + body * 4.2) % (W + body * 4.2) - body * 2;
    ctx.beginPath();
    ctx.ellipse(bx, groundY + body * 0.2, body * 2.6, body * 1.2, 0, Math.PI, 0);
    ctx.fill();
  }

  // Ground
  ctx.fillStyle = '#1d2a33';
  ctx.fillRect(0, groundY, W, H - groundY);
  ctx.fillStyle = '#ff8a50';
  ctx.fillRect(0, groundY - 2, W, 3);

  // Obstacles
  for (let i = 0; i < obstacles.length; i += 1) {
    const o = obstacles[i];
    const top = groundY - o.h;
    ctx.fillStyle = '#5b3940';
    ctx.fillRect(o.x, top, o.w, o.h);
    ctx.fillStyle = '#ff6b6b';
    ctx.fillRect(o.x, top, o.w, Math.max(4, body * 0.08));
  }

  // Coins
  for (let i = 0; i < coins.length; i += 1) {
    const c = coins[i];
    const squash = 0.75 + Math.abs(Math.cos(c.phase)) * 0.25;
    ctx.fillStyle = '#ffd75e';
    ctx.beginPath(); ctx.ellipse(c.x, c.y, c.r * squash, c.r, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#c99a26';
    ctx.beginPath(); ctx.ellipse(c.x, c.y, c.r * 0.45 * squash, c.r * 0.45, 0, 0, Math.PI * 2); ctx.fill();
  }

  // Particles
  for (let i = 0; i < PARTICLE_COUNT; i += 1) {
    if (pLife[i] <= 0) continue;
    const alpha = Math.max(0, pLife[i] / pMax[i]);
    ctx.globalAlpha = alpha;
    ctx.fillStyle = pColor[i];
    ctx.fillRect(pX[i] - 2.5, pY[i] - 2.5, 5, 5);
  }
  ctx.globalAlpha = 1;

  drawRabbit();

  if (fever && state === 'running') {
    const pulse = 0.12 + Math.abs(Math.sin(stats.elapsed * 6)) * 0.08;
    ctx.fillStyle = `rgba(255, 138, 80, ${pulse.toFixed(3)})`;
    ctx.fillRect(0, 0, W, H);
  }
}

let lastHud = { distance: '', coins: '', combo: '', fever: '', best: '' };
function updateHud(force) {
  const d = `${distanceMeters.toFixed(1)} m`;
  const c = `🪙 ${runCoins}`;
  const s = combo.state;
  const comboText = s.combo >= 2 || s.feverActive ? t('combo') + ` ×${s.combo}` : '';
  const feverText = s.feverActive ? `${t('fever')} ${s.feverRemaining.toFixed(1)}s` : '';
  const bestText = t('best', { d: store.bestDistance.toFixed(1) });
  if (force || d !== lastHud.distance) { ui.hudDistance.textContent = d; lastHud.distance = d; }
  if (force || c !== lastHud.coins) { ui.hudCoins.textContent = c; lastHud.coins = c; }
  if (force || comboText !== lastHud.combo) { ui.hudCombo.textContent = comboText; lastHud.combo = comboText; }
  if (force || feverText !== lastHud.fever) { ui.hudFever.textContent = feverText; lastHud.fever = feverText; }
  if (force || bestText !== lastHud.best) { ui.hudBest.textContent = bestText; lastHud.best = bestText; }
}

// ---------------------------------------------------------------------------
// Mission panel
// ---------------------------------------------------------------------------
function goalText(mission) {
  if (mission.goal === 'distance') return t('mission_distance', { n: mission.target });
  if (mission.goal === 'coins') return t('mission_coins', { n: mission.target });
  return t('mission_fever', { n: mission.target });
}

function refreshMissions() {
  const today = todayIndex();
  if (missionState.day !== today) {
    missionState = MissionState.forDay(today);
    store.missionRaw = missionState;
    saveStore();
  }
  ui.wallet.textContent = t('wallet', { n: store.walletCoins });
  ui.missionsList.innerHTML = '';
  if (missionState.isDone()) {
    const done = document.createElement('div');
    done.className = 'mission-done';
    done.textContent = t('done');
    ui.missionsList.appendChild(done);
    return;
  }
  for (const mission of missionState.missions) {
    const row = document.createElement('div');
    row.className = 'mission-row';
    const info = document.createElement('div');
    const goal = document.createElement('div');
    goal.className = 'goal';
    const progress = Math.min(missionState.progress(mission), mission.target);
    goal.textContent = `${goalText(mission)} · ${t('progress', { a: progress, b: mission.target })}`;
    const sub = document.createElement('div');
    sub.className = 'sub';
    sub.textContent = t('mission_reward', { n: mission.reward });
    info.appendChild(goal);
    info.appendChild(sub);
    const button = document.createElement('button');
    button.type = 'button';
    const claimed = missionState.isClaimed(mission);
    const claimable = missionState.isComplete(mission) && !claimed;
    button.textContent = claimed ? t('claimed') : t('claim');
    button.disabled = !claimable;
    button.addEventListener('click', () => {
      if (!claimable) return;
      const result = missionState.claim(mission.goal);
      missionState = result.state;
      store.walletCoins += result.reward;
      store.missionRaw = missionState;
      saveStore();
      refreshMissions();
      updateHud(true);
    });
    row.appendChild(info);
    row.appendChild(button);
    ui.missionsList.appendChild(row);
  }
}

// ---------------------------------------------------------------------------
// Share / deep link notice / controls / loop
// ---------------------------------------------------------------------------
function showNotice(text, millis = 4000) {
  ui.notice.textContent = text;
  ui.notice.hidden = false;
  clearTimeout(showNotice.timer);
  showNotice.timer = setTimeout(() => { ui.notice.hidden = true; }, millis);
}

async function shareScore() {
  const base = `${location.origin}${location.pathname}`;
  const url = `${base}?ref=share&dist=${Math.round(Math.max(0, distanceMeters) * 10)}&coins=${Math.max(0, runCoins)}`;
  const text = t('shareText', {
    d: distanceMeters.toFixed(1), c: runCoins, m: combo.state.bestCombo, u: url,
  });
  if (navigator.share) {
    try { await navigator.share({ title: t('title'), text, url }); return; } catch (error) {
      if (error && error.name === 'AbortError') return;
    }
  }
  try { await navigator.clipboard.writeText(text); showNotice(t('copied')); } catch (error) {
    window.prompt(t('share'), text);
  }
}

function loadDeepLinkNotice() {
  const params = new URLSearchParams(location.search);
  const ref = (params.get('ref') || '').toLowerCase();
  window.__rabbitSkaterRef = ref || 'direct';
  if (ref === 'invite') showNotice(t('invite'), 5000);
  else if (ref === 'share') showNotice(t('sharedLink'), 4000);
}

function frame(timestamp) {
  requestAnimationFrame(frame);
  if (!lastTimestamp) lastTimestamp = timestamp;
  let delta = (timestamp - lastTimestamp) / 1000;
  lastTimestamp = timestamp;
  if (!Number.isFinite(delta) || delta < 0) delta = 0;
  if (delta > 0.1) delta = 0.1;
  stats.frames += 1;
  stats.elapsed += delta;
  if (delta > stats.maxDelta) stats.maxDelta = delta;
  if (state === 'running') {
    accumulator += delta;
    let steps = 0;
    while (accumulator >= STEP && steps < 5 && state === 'running') {
      update(STEP);
      accumulator -= STEP;
      steps += 1;
    }
    if (steps >= 5) accumulator = 0;
  } else {
    // Keep fever/particles cooling down on menus without advancing distance.
    for (let i = 0; i < PARTICLE_COUNT; i += 1) {
      if (pLife[i] <= 0) continue;
      pLife[i] -= delta;
      pX[i] += pVx[i] * delta;
      pY[i] += pVy[i] * delta;
    }
  }
  draw();
  updateHud(false);
}

// Public seam for automated performance/behaviour checks.
window.__rabbitSkater = {
  get stats() { return { ...stats, state, distance: distanceMeters, coins: runCoins, combo: combo.state }; },
  startRun,
  jump,
  endRun: die,
  setInvincible(value) { window.__rabbitSkater.invincible = Boolean(value); },
  invincible: false,
  constants: { STEP, FEVER_THRESHOLD },
};

function bindEvents() {
  ui.startButton.addEventListener('click', startRun);
  ui.retryButton.addEventListener('click', startRun);
  ui.shareButton.addEventListener('click', shareScore);
  canvas.addEventListener('pointerdown', (event) => {
    event.preventDefault();
    if (state === 'running') jump();
    else if (state === 'ready') startRun();
  });
  window.addEventListener('keydown', (event) => {
    if (event.target.closest?.('a, button, input, textarea, select, .rs-about')) return;
    if (event.code === 'Space' || event.code === 'ArrowUp' || event.code === 'Enter') {
      event.preventDefault();
      if (state === 'running') jump();
      else if (state === 'ready' || state === 'over') startRun();
    }
  });
  window.addEventListener('resize', resize);
  window.addEventListener('orientationchange', () => setTimeout(resize, 50));
}

function init() {
  applyStaticText();
  resize();
  refreshMissions();
  loadDeepLinkNotice();
  bindEvents();
  updateHud(true);
  requestAnimationFrame(frame);
}

init();
