import { enterGameFullscreen, leaveGameFullscreen } from '../arcade/fullscreen.mjs';
import { newRun, step, WAVE_COUNT } from './engine.mjs?v=2';
import { HEIGHT, render, steeringAt, WIDTH } from './view.mjs?v=2';

const $ = id => document.getElementById(id);
const field = $('field');
const ctx = field.getContext('2d', { alpha: false });
const overlay = $('overlay');
const action = $('action');
const restart = $('restart');
const pause = $('pause');
const fullscreen = $('fullscreen');
const keys = new Set();
const left = ['ArrowLeft', 'a', 'A'];
const right = ['ArrowRight', 'd', 'D'];
const bestKey = 'linkBaseGateDefenseBestV1';

if (new URLSearchParams(location.search).get('back') === 'admin') $('back').href = '../index.html';

let best = 0;
try { best = Math.max(0, Number(localStorage.getItem(bestKey)) || 0); } catch {}
$('best').textContent = best;

let run = newRun();
let phase = 'ready';
let pointer = null;
let target = null;
let frameId = 0;
let previous = 0;
let shown = {};

function paint() {
  const ratio = Math.min(devicePixelRatio || 1, 2);
  const width = Math.round(field.clientWidth * ratio);
  const height = Math.round(field.clientHeight * ratio);
  if (!width || !height || !ctx) return;
  if (field.width !== width) field.width = width;
  if (field.height !== height) field.height = height;
  ctx.setTransform(width / WIDTH, 0, 0, height / HEIGHT, 0, 0);
  render(ctx, run);
}

function updateHud() {
  const values = { team: run.team, wave: run.wave + ' / ' + WAVE_COUNT, score: run.score };
  for (const [id, value] of Object.entries(values)) {
    if (shown[id] !== value) $(id).textContent = value;
  }
  shown = values;
}

function clearInput() {
  keys.clear();
  pointer = target = null;
}

function showPanel(status, title, detail, label, canRestart = false) {
  $('status').textContent = status;
  $('message').textContent = title;
  $('detail').textContent = detail;
  action.textContent = label;
  restart.hidden = !canRestart;
  overlay.hidden = false;
  action.focus({ preventScroll: true });
}

function stop(nextPhase) {
  phase = nextPhase;
  pause.disabled = true;
  clearInput();
  cancelAnimationFrame(frameId);
}

function finish() {
  stop('finished');
  if (run.score > best) {
    best = run.score;
    $('best').textContent = best;
    try { localStorage.setItem(bestKey, String(best)); } catch {}
  }
  const won = run.result === 'win';
  showPanel(won ? '全3ウェーブ突破' : '防衛終了', won ? '防衛成功！' : '部隊全滅',
    'スコア ' + run.score.toLocaleString('ja-JP') + ' ・ 自己ベスト ' + best.toLocaleString('ja-JP'), 'もう一度');
}

function frame(now) {
  if (phase !== 'running') return;
  const dt = previous ? Math.min((now - previous) / 1000, 0.04) : 0;
  previous = now;
  const steer = Number(right.some(key => keys.has(key))) - Number(left.some(key => keys.has(key)));
  step(run, dt, steer, target);
  updateHud();
  paint();
  if (run.result) finish();
  else frameId = requestAnimationFrame(frame);
}

function play(fresh) {
  if (fresh) {
    run = newRun();
    try { localStorage.setItem('linkBaseLastPlayedGameV1', 'gate-defense'); } catch {}
  }
  clearInput();
  phase = 'running';
  overlay.hidden = true;
  pause.disabled = false;
  field.focus({ preventScroll: true });
  previous = 0;
  updateHud();
  paint();
  frameId = requestAnimationFrame(frame);
}

function pauseRun() {
  if (phase !== 'running') return;
  stop('paused');
  showPanel('一時停止', '休憩中', '続きから再開できます。', '再開する', true);
}

function pointerTarget(event) {
  const rect = field.getBoundingClientRect();
  target = steeringAt((event.clientX - rect.left) / rect.width);
}

field.addEventListener('pointerdown', event => {
  if (phase !== 'running' || pointer !== null || event.button !== 0) return;
  pointer = event.pointerId;
  field.setPointerCapture(pointer);
  pointerTarget(event);
});
field.addEventListener('pointermove', event => {
  if (pointer === event.pointerId) pointerTarget(event);
});
for (const name of ['pointerup', 'pointercancel', 'lostpointercapture']) {
  field.addEventListener(name, event => {
    if (pointer === event.pointerId) pointer = target = null;
  });
}
addEventListener('keydown', event => {
  if (phase !== 'running') return;
  if (event.key === 'Escape') pauseRun();
  if (left.includes(event.key) || right.includes(event.key)) {
    event.preventDefault();
    keys.add(event.key);
  }
});
addEventListener('keyup', event => keys.delete(event.key));
addEventListener('blur', clearInput);
addEventListener('pagehide', pauseRun);
document.addEventListener('visibilitychange', () => {
  if (document.hidden) pauseRun();
});

action.addEventListener('click', () => play(phase !== 'paused'));
restart.addEventListener('click', () => play(true));
pause.addEventListener('click', pauseRun);
function isFullscreen() {
  return document.fullscreenElement || document.webkitFullscreenElement || document.body.classList.contains('game-expanded');
}
function updateFullscreen() {
  fullscreen.textContent = isFullscreen() ? '全画面解除' : '全画面';
}
fullscreen.addEventListener('click', async () => {
  fullscreen.disabled = true;
  if (isFullscreen()) await leaveGameFullscreen();
  else await enterGameFullscreen($('console'));
  updateFullscreen();
  fullscreen.disabled = false;
});
document.addEventListener('fullscreenchange', updateFullscreen);
document.addEventListener('webkitfullscreenchange', updateFullscreen);
if ('ResizeObserver' in window) new ResizeObserver(paint).observe(field);
else addEventListener('resize', paint);

Object.assign(run, {
  distance: 1.2,
  gates: [{ z: 0.59, options: [{ add: 5 }, { multiply: 2 }] }],
  enemies: [
    { x: -0.46, z: 0.27, hp: 4, maxHp: 4 },
    { x: 0.52, z: 0.34, hp: 5, maxHp: 5 },
    { x: -0.56, z: 0.41, hp: 5, maxHp: 5 }
  ]
});
paint();
