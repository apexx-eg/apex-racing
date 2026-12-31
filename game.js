// DUSTLINE - game: states, garage, selection, race, camera, HUD, audio, input
import * as THREE from './three.module.min.js';
import { World } from './world.js';
import { Car, CAR_SPECS, specById, buildCarMesh, SkidMarks, Particles } from './car.js';
import { Garage } from './garage.js';
import { ROAD_WIDTH, KERB_WIDTH, WALL_OFFSET } from './track.js';

const LAPS = 3;
const SAVE_KEY = 'dustline.save.v1';
const CREDIT_BASE = 400;
const CREDIT_PER_LAP = 120;
const CREDIT_BEST = 300;

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const $ = (id) => document.getElementById(id);

function fmtTime(t) {
  if (t == null || !isFinite(t)) return '--:--.---';
  const m = Math.floor(t / 60);
  const s = t - m * 60;
  return `${m}:${s.toFixed(3).padStart(6, '0')}`;
}
const wrapAngle = (a) => {
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
};

/* -------------------------------------------------------------- save data */

function loadSave() {
  let s = null;
  try { s = JSON.parse(localStorage.getItem(SAVE_KEY) || 'null'); } catch (e) { s = null; }
  if (!s || typeof s !== 'object') {
    let legacy = null;
    try { legacy = parseFloat(localStorage.getItem('apex-best-lap') || '0') || null; } catch (e) { legacy = null; }
    s = { selected: 'supra', unlocked: ['supra'], credits: 0, bestLap: legacy, perCar: {} };
  }
  if (!Array.isArray(s.unlocked) || !s.unlocked.length) s.unlocked = ['supra'];
  if (!s.unlocked.includes('supra')) s.unlocked.push('supra');
  if (!s.perCar || typeof s.perCar !== 'object') s.perCar = {};
  if (typeof s.credits !== 'number' || !isFinite(s.credits)) s.credits = 0;
  if (!CAR_SPECS.some((c) => c.id === s.selected)) s.selected = 'supra';
  return s;
}

/* ----------------------------------------------------------------- audio */

class AudioEngine {
  constructor() { this.ready = false; this.muted = false; }

  init() {
    if (this.ready) return;
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return;
    const ctx = new Ctx();
    this.ctx = ctx;
    const master = ctx.createGain();
    master.gain.value = 0.9;
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -14;
    comp.ratio.value = 6;
    master.connect(comp);
    comp.connect(ctx.destination);
    this.master = master;

    const len = ctx.sampleRate * 2;
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    this.noiseBuf = buf;

    const engineGain = ctx.createGain();
    engineGain.gain.value = 0;
    const engineFilter = ctx.createBiquadFilter();
    engineFilter.type = 'lowpass';
    engineFilter.frequency.value = 900;
    engineFilter.Q.value = 1.4;
    engineFilter.connect(engineGain);
    engineGain.connect(master);
    this.engineGain = engineGain;
    this.engineFilter = engineFilter;

    this.osc = [];
    const ratios = [1, 2.01, 0.5, 3.02];
    const gains = [0.5, 0.26, 0.4, 0.12];
    for (let i = 0; i < ratios.length; i++) {
      const o = ctx.createOscillator();
      o.type = i === 1 ? 'square' : 'sawtooth';
      o.frequency.value = 60 * ratios[i];
      const g = ctx.createGain();
      g.gain.value = gains[i];
      o.connect(g);
      g.connect(engineFilter);
      o.start();
      this.osc.push({ o, ratio: ratios[i], g });
    }

    const rasp = ctx.createBufferSource();
    rasp.buffer = buf;
    rasp.loop = true;
    const raspFilter = ctx.createBiquadFilter();
    raspFilter.type = 'bandpass';
    raspFilter.frequency.value = 700;
    raspFilter.Q.value = 1.1;
    const raspGain = ctx.createGain();
    raspGain.gain.value = 0;
    rasp.connect(raspFilter);
    raspFilter.connect(raspGain);
    raspGain.connect(master);
    rasp.start();
    this.raspGain = raspGain;
    this.raspFilter = raspFilter;

    const tyre = ctx.createBufferSource();
    tyre.buffer = buf;
    tyre.loop = true;
    const tyreFilter = ctx.createBiquadFilter();
    tyreFilter.type = 'bandpass';
    tyreFilter.frequency.value = 1400;
    tyreFilter.Q.value = 5.5;
    const tyreGain = ctx.createGain();
    tyreGain.gain.value = 0;
    tyre.connect(tyreFilter);
    tyreFilter.connect(tyreGain);
    tyreGain.connect(master);
    tyre.start();
    this.tyreGain = tyreGain;
    this.tyreFilter = tyreFilter;

    const wind = ctx.createBufferSource();
    wind.buffer = buf;
    wind.loop = true;
    const windFilter = ctx.createBiquadFilter();
    windFilter.type = 'lowpass';
    windFilter.frequency.value = 600;
    const windGain = ctx.createGain();
    windGain.gain.value = 0;
    wind.connect(windFilter);
    windFilter.connect(windGain);
    windGain.connect(master);
    wind.start();
    this.windGain = windGain;
    this.windFilter = windFilter;
    this.ready = true;
  }

  resume() { if (this.ctx && this.ctx.state === 'suspended') this.ctx.resume(); }
  setMuted(m) { this.muted = m; if (this.master) this.master.gain.value = m ? 0 : 0.9; }

  update(rpm, throttle, slip, speedKmh, redline = 7800) {
    if (!this.ready) return;
    const t = this.ctx.currentTime;
    const base = Math.max(28, (rpm / 60) * 2);
    for (const o of this.osc) o.o.frequency.setTargetAtTime(base * o.ratio, t, 0.04);
    const cut = 420 + (rpm / redline) * 2600 + throttle * 900;
    this.engineFilter.frequency.setTargetAtTime(cut, t, 0.06);
    this.engineGain.gain.setTargetAtTime(0.055 + throttle * 0.10 + (rpm / redline) * 0.05, t, 0.08);
    this.raspGain.gain.setTargetAtTime(throttle * 0.035, t, 0.1);
    this.raspFilter.frequency.setTargetAtTime(500 + rpm * 0.22, t, 0.1);
    const screech = clamp((Math.abs(slip) - 0.10) * 2.4, 0, 1) * clamp(speedKmh / 40, 0, 1);
    this.tyreGain.gain.setTargetAtTime(screech * 0.11, t, 0.05);
    this.tyreFilter.frequency.setTargetAtTime(1150 + screech * 700, t, 0.08);
    const w = clamp(speedKmh / 300, 0, 1);
    this.windGain.gain.setTargetAtTime(w * w * 0.09, t, 0.15);
    this.windFilter.frequency.setTargetAtTime(420 + w * 900, t, 0.2);
  }

  quiet() {
    if (!this.ready) return;
    const t = this.ctx.currentTime;
    this.engineGain.gain.setTargetAtTime(0, t, 0.1);
    this.tyreGain.gain.setTargetAtTime(0, t, 0.1);
    this.windGain.gain.setTargetAtTime(0, t, 0.1);
    this.raspGain.gain.setTargetAtTime(0, t, 0.1);
  }

  beep(freq, dur, gain = 0.18, type = 'square') {
    if (!this.ready) return;
    const ctx = this.ctx;
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = type;
    o.frequency.value = freq;
    g.gain.setValueAtTime(0, ctx.currentTime);
    g.gain.linearRampToValueAtTime(gain, ctx.currentTime + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + dur);
    o.connect(g);
    g.connect(this.master);
    o.start();
    o.stop(ctx.currentTime + dur + 0.02);
  }

  impact(strength = 1) {
    if (!this.ready) return;
    const ctx = this.ctx;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuf;
    const f = ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.value = 900;
    const g = ctx.createGain();
    g.gain.setValueAtTime(clamp(strength, 0, 1) * 0.5, ctx.currentTime);
    g.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.35);
    src.connect(f); f.connect(g); g.connect(this.master);
    src.start();
    src.stop(ctx.currentTime + 0.4);
    const o = ctx.createOscillator();
    const og = ctx.createGain();
    o.type = 'sine';
    o.frequency.setValueAtTime(90, ctx.currentTime);
    o.frequency.exponentialRampToValueAtTime(45, ctx.currentTime + 0.3);
    og.gain.setValueAtTime(clamp(strength, 0, 1) * 0.35, ctx.currentTime);
    og.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.35);
    o.connect(og); og.connect(this.master);
    o.start(); o.stop(ctx.currentTime + 0.4);
  }
}

/* ----------------------------------------------------------------- input */

const input = { throttle: 0, brake: 0, steer: 0, handbrake: false };
const keys = new Set();
const touch = { throttle: 0, brake: 0, left: 0, right: 0, handbrake: 0 };

function readInput() {
  const k = keys;
  const up = k.has('KeyW') || k.has('ArrowUp');
  const down = k.has('KeyS') || k.has('ArrowDown');
  const left = k.has('KeyA') || k.has('ArrowLeft');
  const right = k.has('KeyD') || k.has('ArrowRight');
  input.throttle = (up ? 1 : 0) || touch.throttle;
  input.brake = (down ? 1 : 0) || touch.brake;
  let steer = (right ? 1 : 0) - (left ? 1 : 0);
  if (!steer) steer = touch.right - touch.left;
  input.handbrake = k.has('Space') || !!touch.handbrake;

  const pads = navigator.getGamepads ? navigator.getGamepads() : [];
  for (const pad of pads) {
    if (!pad) continue;
    const ax = pad.axes[0] || 0;
    if (Math.abs(ax) > 0.12) steer = ax;
    const rt = pad.buttons[7] ? pad.buttons[7].value : 0;
    const lt = pad.buttons[6] ? pad.buttons[6].value : 0;
    if (rt > 0.05) input.throttle = Math.max(input.throttle, rt);
    if (lt > 0.05) input.brake = Math.max(input.brake, lt);
    if (pad.buttons[0] && pad.buttons[0].pressed) input.handbrake = true;
    break;
  }
  input.steer = clamp(steer, -1, 1);
  return input;
}

/* ---------------------------------------------------------------- camera */

class CameraRig {
  constructor(camera) {
    this.camera = camera;
    this.mode = 0;
    this.pos = new THREE.Vector3(0, 4, -10);
    this.look = new THREE.Vector3();
    this.shake = 0;
    this.modes = ['chase', 'close', 'hood', 'side', 'rear', 'cockpit'];
    this._v = new THREE.Vector3();
    this._f = new THREE.Vector3();
    this._r = new THREE.Vector3();
  }

  cycle() {
    this.mode = (this.mode + 1) % this.modes.length;
    return this.modes[this.mode];
  }

  reset(car) {
    const f = new THREE.Vector3(Math.sin(car.yaw), 0, Math.cos(car.yaw));
    this.pos.copy(car.pos).addScaledVector(f, -7.4).setY(2.75);
    this.look.copy(car.pos).addScaledVector(f, 9).setY(1.15);
  }

  update(dt, car, speedFactor) {
    const f = this._f.set(Math.sin(car.yaw), 0, Math.cos(car.yaw));
    const r = this._r.set(-Math.cos(car.yaw), 0, Math.sin(car.yaw));
    const mode = this.modes[this.mode];
    const targetPos = this._v;
    const targetLook = new THREE.Vector3();
    let lerpPos = 5.4, lerpLook = 8.5;

    if (mode === 'chase') {
      targetPos.copy(car.pos).addScaledVector(f, -7.4).setY(2.75);
      targetLook.copy(car.pos).addScaledVector(f, 9).setY(1.15);
    } else if (mode === 'close') {
      targetPos.copy(car.pos).addScaledVector(f, -4.9).setY(1.95);
      targetLook.copy(car.pos).addScaledVector(f, 7).setY(1.05);
      lerpPos = 7.5; lerpLook = 10;
    } else if (mode === 'hood') {
      targetPos.copy(car.pos).addScaledVector(f, 1.35).setY(1.16);
      targetLook.copy(car.pos).addScaledVector(f, 26).setY(1.0);
      lerpPos = 16; lerpLook = 16;
    } else if (mode === 'cockpit') {
      const eye = car && car.interior && car.interior.userData && car.interior.userData.eye;
      if (eye) {
        targetPos.copy(car.pos).addScaledVector(f, eye.z).addScaledVector(r, eye.x).setY(eye.y);
      } else {
        targetPos.copy(car.pos).addScaledVector(f, -0.22).addScaledVector(r, -0.3).setY(1.13);
      }
      targetLook.copy(car.pos).addScaledVector(f, 34).setY(1.0);
      lerpPos = 24; lerpLook = 24;
    } else if (mode === 'side') {
      targetPos.copy(car.pos).addScaledVector(r, 6.2).addScaledVector(f, -2.2).setY(2.0);
      targetLook.copy(car.pos).addScaledVector(f, 2).setY(0.8);
      lerpPos = 4.0; lerpLook = 7.0;
    } else {
      targetPos.copy(car.pos).addScaledVector(f, 8.5).setY(2.4);
      targetLook.copy(car.pos).addScaledVector(f, -6).setY(1.0);
      lerpPos = 4.0; lerpLook = 7.0;
    }

    this.pos.lerp(targetPos, 1 - Math.exp(-lerpPos * dt));
    this.look.lerp(targetLook, 1 - Math.exp(-lerpLook * dt));
    if (this.pos.y < 0.45) this.pos.y = 0.45;

    this.shake = Math.max(0, this.shake - dt * 2.2);
    const shakeAmt = this.shake * 0.35 + speedFactor * 0.012;
    this.camera.position.copy(this.pos);
    this.camera.position.x += (Math.random() - 0.5) * shakeAmt;
    this.camera.position.y += (Math.random() - 0.5) * shakeAmt;
    this.camera.lookAt(this.look);

    const targetFov = mode === 'cockpit' ? 58 + speedFactor * 4 : 62 + speedFactor * 14;
    this.camera.fov += (targetFov - this.camera.fov) * (1 - Math.exp(-3 * dt));
    this.camera.updateProjectionMatrix();
  }
}

/* ------------------------------------------------------------------ game */

class Game {
  constructor() {
    this.canvas = $('scene');
    this.world = new World(this.canvas);
    this.track = this.world.track;
    this.save = loadSave();
    this.car = new Car(this.world.scene, specById(this.save.selected));
    this.skids = new SkidMarks(this.world.scene, 1400);
    this.particles = new Particles(this.world.scene, 240);
    this.camera = new CameraRig(this.world.camera);
    this.audio = new AudioEngine();
    this.garage = new Garage(this.world.renderer);

    this.state = 'intro';
    this.viewing = this.save.selected;
    this.garageMesh = null;
    this.laps = LAPS;
    this.lap = 1;
    this.lapTimes = [];
    this.bestLap = this.save.bestLap || null;
    this.lapStartTime = 0;
    this.raceStartTime = 0;
    this.travel = 0;
    this.lapStartTravel = 0;
    this.hint = 0;
    this.acc = 0;
    this.clock = 0;
    this.autopilot = false;
    this.paused = false;
    this.impactCooldown = 0;
    this.raceCarId = this.save.selected;

    this._contactL = new THREE.Vector3();
    this._contactR = new THREE.Vector3();
    this._tmp = new THREE.Vector3();
    this._tmp2 = new THREE.Vector3();

    this.car.reset(this.track, 0.004, 0);
    this.hint = this.track.project(this.car.pos).index;

    this.bindUI();
    this.setupSizes();
    this.bindGarageInput();
    this.showIntro();
    this.lastFrame = performance.now();
    this.frame = this.frame.bind(this);
    requestAnimationFrame(this.frame);
  }

  /* ------------------------------------------------------------ UI wiring */

  bindUI() {
    window.addEventListener('resize', () => this.setupSizes());
    window.addEventListener('orientationchange', () => setTimeout(() => this.setupSizes(), 250));

    window.addEventListener('keydown', (e) => {
      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) e.preventDefault();
      keys.add(e.code);
      if (e.repeat) return;
      if (e.code === 'KeyC') this.cycleCamera();
      if (e.code === 'KeyR') this.respawn();
      if (e.code === 'KeyP' || e.code === 'Escape') this.togglePause();
      if (e.code === 'KeyM') this.toggleMute();
      if (this.state === 'garage') {
        if (e.code === 'ArrowRight' || e.code === 'KeyD') this.stepCar(1);
        if (e.code === 'ArrowLeft' || e.code === 'KeyA') this.stepCar(-1);
        if (e.code === 'Enter') this.actionButton();
      }
      if ((e.code === 'Enter' || e.code === 'Space') && this.state === 'finished') this.startRace();
    });
    window.addEventListener('keyup', (e) => keys.delete(e.code));
    window.addEventListener('blur', () => keys.clear());

    document.addEventListener('visibilitychange', () => {
      if (document.hidden && this.state === 'racing') this.togglePause(true);
    });

    $('restartBtn').addEventListener('click', () => this.startRace());
    $('menuBtn').addEventListener('click', () => this.showGarage());
    $('resumeBtn').addEventListener('click', () => this.togglePause(false));
    $('camBtn').addEventListener('click', () => this.cycleCamera());
    $('muteBtn').addEventListener('click', () => this.toggleMute());
    $('skipIntro').addEventListener('click', (e) => { e.stopPropagation(); this.showGarage(); });
    $('intro').addEventListener('click', () => this.unmuteIntro());
    $('garageCamBtn').addEventListener('click', () => this.cycleGarageCam());

    const video = $('introVideo');
    video.addEventListener('ended', () => { if (this.state === 'intro') this.showGarage(); });
    video.addEventListener('error', () => { if (this.state === 'intro') this.showGarage(); });
    setTimeout(() => { if (this.state === 'intro' && video.readyState < 2) this.showGarage(); }, 6000);

    const bindHold = (id, prop) => {
      const el = $(id);
      const on = (e) => { e.preventDefault(); touch[prop] = 1; el.classList.add('active'); };
      const off = (e) => { e.preventDefault(); touch[prop] = 0; el.classList.remove('active'); };
      el.addEventListener('pointerdown', on);
      el.addEventListener('pointerup', off);
      el.addEventListener('pointercancel', off);
      el.addEventListener('pointerleave', off);
    };
    bindHold('btnThrottle', 'throttle');
    bindHold('btnBrake', 'brake');
    bindHold('btnLeft', 'left');
    bindHold('btnRight', 'right');
    bindHold('btnHand', 'handbrake');

    if ('ontouchstart' in window || navigator.maxTouchPoints > 0) document.body.classList.add('touch');
  }

  bindGarageInput() {
    const pointers = new Map();
    let pinchStart = 0;
    const el = this.canvas;

    el.addEventListener('pointerdown', (e) => {
      if (this.state !== 'garage') return;
      pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (pointers.size === 1) this.garage.dragStart();
      if (pointers.size === 2) {
        const [a, b] = [...pointers.values()];
        pinchStart = Math.hypot(a.x - b.x, a.y - b.y);
      }
    });
    el.addEventListener('pointermove', (e) => {
      if (this.state !== 'garage') return;
      const p = pointers.get(e.pointerId);
      if (!p) return;
      const dx = e.clientX - p.x;
      const dy = e.clientY - p.y;
      p.x = e.clientX; p.y = e.clientY;
      if (pointers.size === 1) this.garage.dragMove(dx, dy);
      else if (pointers.size === 2) {
        const [a, b] = [...pointers.values()];
        const d = Math.hypot(a.x - b.x, a.y - b.y);
        if (pinchStart) this.garage.zoomBy((pinchStart - d) * 0.02);
        pinchStart = d;
      }
    });
    const up = (e) => {
      pointers.delete(e.pointerId);
      if (pointers.size === 0) this.garage.dragEnd();
      pinchStart = 0;
    };
    el.addEventListener('pointerup', up);
    el.addEventListener('pointercancel', up);
    el.addEventListener('wheel', (e) => {
      if (this.state !== 'garage') return;
      e.preventDefault();
      this.garage.zoomBy(e.deltaY * 0.006);
    }, { passive: false });
  }

  setupSizes() {
    const w = window.innerWidth, h = window.innerHeight;
    this.world.setSize(w, h);
    this.garage.setSize(w, h);
  }

  cycleCamera() {
    if (this.state !== 'racing' && this.state !== 'countdown' && this.state !== 'finished') return;
    const name = this.camera.cycle();
    if (this.car) this.car.setCockpit(name === 'cockpit');
    const el = $('camLabel');
    if (el) {
      el.textContent = name.toUpperCase();
      el.classList.add('show');
      clearTimeout(this._camTimer);
      this._camTimer = setTimeout(() => el.classList.remove('show'), 1200);
    }
  }

  cycleGarageCam() {
    this.garage.preset = ((this.garage.preset || 0) + 1) % 4;
    const p = [[0.85, 0.22, 7.4], [0.0, 0.16, 6.6], [1.57, 0.12, 6.9], [2.5, 0.3, 7.6]][this.garage.preset];
    this.garage.yaw = p[0]; this.garage.pitch = p[1]; this.garage.dist = p[2];
    this.garage.idle = 0;
  }

  toggleMute() {
    this.audio.init();
    this.audio.setMuted(!this.audio.muted);
    $('muteBtn').textContent = this.audio.muted ? 'SOUND OFF' : 'SOUND ON';
  }

  togglePause(force) {
    if (this.state !== 'racing' && this.state !== 'paused') return;
    const toPaused = force === undefined ? this.state === 'racing' : force;
    if (toPaused) {
      this.state = 'paused';
      $('pause').classList.remove('hidden');
      this.audio.quiet();
    } else {
      this.state = 'racing';
      $('pause').classList.add('hidden');
      this.audio.resume();
    }
  }

  /* --------------------------------------------------------- garage / menu */

  isUnlocked(id) { return this.save.unlocked.includes(id); }

  showIntro() {
    this.state = 'intro';
    $('intro').classList.remove('hidden');
    $('garage').classList.add('hidden');
    $('hud').classList.add('hidden');
    $('introHint').classList.remove('hidden');
    const v = $('introVideo');
    try {
      v.currentTime = 0;
      v.muted = true;
      const p = v.play();
      if (p && p.catch) p.catch(() => {});
    } catch (e) { /* ignore */ }
  }

  unmuteIntro() {
    const v = $('introVideo');
    if (!v || this.state !== 'intro') return;
    try {
      v.muted = false;
      v.volume = 1;
      const p = v.play();
      if (p && p.catch) p.catch(() => {});
    } catch (e) { /* ignore */ }
    $('introHint').classList.add('hidden');
  }

  showGarage() {
    const vid = $('introVideo');
    if (vid && !vid.paused) { try { vid.pause(); } catch (e) { /* ignore */ } }
    this.state = 'garage';
    $('intro').classList.add('hidden');
    $('garage').classList.remove('hidden');
    $('hud').classList.add('hidden');
    $('results').classList.add('hidden');
    $('pause').classList.add('hidden');
    this.audio.init();
    this.audio.quiet();
    this.renderWallet();
    this.viewCar(this.save.selected, true);
  }

  renderWallet() {
    $('credits').textContent = String(this.save.credits);
    $('garageBest').textContent = fmtTime(this.save.bestLap);
  }

  viewCar(id, force) {
    if (!force && this.viewing === id) { this.renderList(); this.renderPanel(); return; }
    this.viewing = id;
    const spec = specById(id);
    if (this.garageMesh) {
      this.garageMesh.traverse((o) => { if (o.geometry) o.geometry.dispose(); });
    }
    const m = buildCarMesh(spec);
    this.garageMesh = m.root;
    this.garage.show(m.root);
    this.renderList();
    this.renderPanel();
  }

  stepCar(dir) {
    const i = CAR_SPECS.findIndex((c) => c.id === this.viewing);
    const next = (i + dir + CAR_SPECS.length) % CAR_SPECS.length;
    this.viewCar(CAR_SPECS[next].id);
  }

  renderList() {
    const el = $('carList');
    el.innerHTML = '';
    for (const spec of CAR_SPECS) {
      const unlocked = this.isUnlocked(spec.id);
      const b = document.createElement('button');
      b.className = 'car-item'
        + (spec.id === this.viewing ? ' active' : '')
        + (unlocked ? '' : ' locked')
        + (spec.id === this.save.selected ? ' selected' : '');
      b.dataset.id = spec.id;
      const tag = unlocked
        ? (spec.id === this.save.selected ? 'SELECTED' : 'OWNED')
        : `${spec.price.toLocaleString('en-US')} CR`;
      b.innerHTML = `<span class="ci-name">${spec.name}</span>`
        + `<span class="ci-sub">${spec.brand} &middot; ${spec.cls}</span>`
        + `<span class="ci-tag">${tag}</span>`;
      b.addEventListener('click', () => this.viewCar(spec.id));
      el.appendChild(b);
    }
  }

  renderPanel() {
    const spec = specById(this.viewing);
    const unlocked = this.isUnlocked(spec.id);
    const selected = this.save.selected === spec.id;
    $('carBrand').textContent = spec.brand;
    $('carName').textContent = spec.name.toUpperCase();
    $('carClass').textContent = spec.cls;
    $('carDrive').textContent = spec.drive;
    const stateEl = $('carState');
    if (!unlocked) {
      stateEl.textContent = 'LOCKED';
      stateEl.className = 'car-state';
    } else if (selected) {
      stateEl.textContent = 'SELECTED';
      stateEl.className = 'car-state owned';
    } else {
      stateEl.textContent = 'OWNED';
      stateEl.className = 'car-state owned';
    }

    const bars = [
      ['POWER', spec.stats.power / 700],
      ['GRIP', spec.stats.grip / 10],
      ['HANDLING', spec.stats.handling / 10],
      ['WEIGHT', 1 - (spec.stats.weight - 1300) / 700],
    ];
    $('specBars').innerHTML = bars.map(([k, v]) => {
      const pct = clamp(v, 0.06, 1) * 100;
      return `<div class="bar-row"><span class="bk">${k}</span>`
        + `<span class="bar-track"><span class="bar-fill" style="width:${pct.toFixed(1)}%"></span></span>`
        + `<span class="bv">${Math.round(pct)}</span></div>`;
    }).join('');

    const rec = this.save.perCar[spec.id];
    $('specNumbers').innerHTML = [
      ['TOP SPEED', `${spec.stats.topSpeed} KM/H`],
      ['0-100', `${spec.stats.accel.toFixed(1)} S`],
      ['WEIGHT', `${spec.stats.weight} KG`],
      ['POWER', `${spec.stats.power} HP`],
      ['BEST LAP', rec && rec.best ? fmtTime(rec.best) : '--:--.---'],
      ['RACES', rec ? String(rec.races) : '0'],
    ].map(([k, v]) => `<div><span class="k">${k}</span><span class="v">${v}</span></div>`).join('');

    const btn = $('actionBtn');
    btn.disabled = false;
    btn.className = 'primary-btn';
    if (!unlocked) {
      if (this.save.credits >= spec.price) {
        btn.textContent = `UNLOCK · ${spec.price.toLocaleString('en-US')} CR`;
        btn.onclick = () => this.unlockCar(spec.id);
      } else {
        btn.textContent = `LOCKED · ${spec.price.toLocaleString('en-US')} CR`;
        btn.disabled = true;
        btn.onclick = null;
      }
    } else if (!selected) {
      btn.textContent = 'SELECT VEHICLE';
      btn.onclick = () => this.selectCar(spec.id);
    } else {
      btn.textContent = 'START RACE';
      btn.className = 'primary-btn race';
      btn.onclick = () => this.startRace();
    }
  }

  actionButton() {
    const btn = $('actionBtn');
    if (btn && !btn.disabled && btn.onclick) btn.click();
  }

  selectCar(id) {
    if (!this.isUnlocked(id)) return false;
    this.save.selected = id;
    this.persist();
    this.renderWallet();
    this.renderList();
    this.renderPanel();
    this.audio.beep(660, 0.12, 0.12, 'triangle');
    return true;
  }

  unlockCar(id) {
    const spec = specById(id);
    if (this.isUnlocked(id) || this.save.credits < spec.price) return false;
    this.save.credits -= spec.price;
    this.save.unlocked.push(id);
    this.save.selected = id;
    this.persist();
    this.renderWallet();
    this.renderList();
    this.renderPanel();
    this.audio.init();
    this.audio.beep(880, 0.18, 0.16, 'triangle');
    return true;
  }

  persist() {
    try { localStorage.setItem(SAVE_KEY, JSON.stringify(this.save)); } catch (e) { /* ignore */ }
  }

  /* ---------------------------------------------------------------- race */

  startRace() {
    const spec = specById(this.save.selected);
    this.raceCarId = spec.id;
    this.audio.init();
    this.audio.resume();
    $('intro').classList.add('hidden');
    $('garage').classList.add('hidden');
    $('results').classList.add('hidden');
    $('pause').classList.add('hidden');
    $('hud').classList.remove('hidden');
    $('hudCar').textContent = spec.short;

    this.car.setSpec(spec);
    this.lap = 1;
    this.lapTimes = [];
    this.travel = 0;
    this.lapStartTravel = 0;
    this.car.reset(this.track, 0.004, 0);
    this.hint = this.track.project(this.car.pos).index;
    this.skids.clear();
    this.camera.reset(this.car);
    this.world.setStartLights('red');
    this.countdownT = 0;
    this.acc = 0;
    this.state = 'countdown';
    this.paused = false;
    this.updateHud(true);
  }

  respawn() {
    if (this.state !== 'racing') return;
    const proj = this.track.project(this.car.pos, this.hint);
    const sm = this.track.sample(proj.index);
    this.car.pos.copy(sm.position);
    this.car.yaw = Math.atan2(sm.tangent.x, sm.tangent.z);
    this.car.vel.set(0, 0, 0);
    this.car.vLong = 0; this.car.vLat = 0; this.car.yawRate = 0;
    this.car.gear = 1; this.car.rpm = 900;
    this.skids.lift();
    this.camera.reset(this.car);
  }

  /* ------------------------------------------------------------ main loop */

  frame(now) {
    const dt = Math.min((now - this.lastFrame) / 1000, 0.05);
    this.lastFrame = now;
    this.clock += dt * 1000;

    if (this.state === 'countdown') {
      this.countdownT += dt;
      const cd = $('countdown');
      cd.classList.remove('hidden');
      if (this.countdownT < 3) {
        const label = String(Math.max(1, Math.ceil(3 - this.countdownT)));
        if (cd.textContent !== label) {
          cd.textContent = label;
          cd.classList.remove('pulse');
          void cd.offsetWidth;
          cd.classList.add('pulse');
          this.audio.beep(520, 0.16, 0.16);
        }
      } else {
        cd.textContent = 'GO!';
        cd.classList.add('go');
        this.world.setStartLights('green');
        this.audio.beep(880, 0.5, 0.2, 'square');
        this.state = 'racing';
        this.raceStartTime = this.clock;
        this.lapStartTime = this.clock;
        setTimeout(() => cd.classList.add('hidden'), 700);
      }
      this.physicsStep(dt, 'hold');
    } else if (this.state === 'racing') {
      this.physicsStep(dt, 'race');
      this.checkLap(this.clock);
    } else if (this.state === 'finished') {
      this.physicsStep(dt, 'coast');
    }

    if (this.state === 'garage' || this.state === 'intro') {
      this.garage.update(dt);
      this.world.renderCustom(this.garage.scene, this.garage.camera, { vignette: 0.44, exposure: 1.06 });
    } else {
      const speedKmh = this.car.speedKmh;
      const speedFactor = clamp((speedKmh - 45) / 190, 0, 1);
      this.camera.update(dt, this.car, speedFactor);
      this.car.syncMesh(dt);
      this.emitEffects(dt);
      this.world.update(dt, this.car.pos);
      this.world.render(speedFactor);
      this.audio.update(this.car.rpm, input.throttle, this.car.slip, speedKmh, this.car.spec.redline);
    }
    if (this.state === 'racing' || this.state === 'countdown') this.updateHud();

    requestAnimationFrame(this.frame);
  }

  physicsStep(dt, mode = 'race') {
    const H = 1 / 120;
    this.acc += dt;
    let steps = 0;
    let cmd;
    if (mode === 'hold') cmd = { throttle: 0, brake: 0, steer: 0, handbrake: true };
    else if (mode === 'coast') cmd = { throttle: 0, brake: 0, steer: 0, handbrake: false };
    else cmd = this.autopilot ? this.autopilotInput() : readInput();
    while (this.acc >= H && steps < 8) {
      this.car.update(H, cmd, { mu: this.mu(), offTrack: this.car.surface === 'grass' });
      if (mode === 'hold') {
        this.car.vel.set(0, 0, 0);
        this.car.vLong = 0; this.car.vLat = 0; this.car.yawRate = 0;
      }
      this.constrain();
      this.acc -= H;
      steps++;
    }
    if (this.acc > H * 8) this.acc = 0;
  }

  mu() {
    if (this.car.surface === 'grass') return 0.62;
    if (this.car.surface === 'kerb') return 1.12;
    return 1.35;
  }

  constrain() {
    const proj = this.track.project(this.car.pos, this.hint);
    this.hint = proj.index;
    const lat = proj.lateral;
    const absLat = Math.abs(lat);
    const surface = absLat > ROAD_WIDTH / 2 + KERB_WIDTH ? 'grass' : (absLat > ROAD_WIDTH / 2 ? 'kerb' : 'asphalt');
    if (surface !== this.car.surface) {
      if (surface === 'grass' && this.car.surface !== 'grass') this.camera.shake = Math.max(this.camera.shake, 0.5);
      this.car.surface = surface;
    }

    const prev = this.lastIndex === undefined ? proj.index : this.lastIndex;
    let d = proj.index - prev;
    if (d > this.track.N / 2) d -= this.track.N;
    if (d < -this.track.N / 2) d += this.track.N;
    if (Math.abs(d) < 60) this.travel += (d / this.track.N) * this.track.totalLength;
    this.lastIndex = proj.index;

    const limit = WALL_OFFSET - 0.95;
    if (absLat > limit) {
      const sign = Math.sign(lat);
      this.car.pos.addScaledVector(proj.right, -sign * (absLat - limit));
      const vn = this.car.vel.dot(proj.right) * sign;
      if (vn > 0) {
        this.car.vel.addScaledVector(proj.right, -sign * vn * 1.45);
        this.car.vel.multiplyScalar(0.9);
        if (vn > 4 && this.impactCooldown <= 0) {
          this.audio.impact(clamp(vn / 18, 0.2, 1));
          this.camera.shake = Math.min(1.6, this.camera.shake + clamp(vn / 14, 0.2, 1.1));
          this.world.flash = Math.min(0.35, vn / 60);
          this.impactCooldown = 0.25;
        }
      }
      this.car.vLong *= 0.985;
    }
    if (this.impactCooldown > 0) this.impactCooldown -= 1 / 120;
  }

  checkLap(now) {
    if (this.travel - this.lapStartTravel >= this.track.totalLength) {
      const lapTime = (now - this.lapStartTime) / 1000;
      this.lapTimes.push(lapTime);
      if (!this.bestLap || lapTime < this.bestLap) {
        this.bestLap = lapTime;
        this.save.bestLap = lapTime;
        this.persist();
      }
      this.audio.beep(760, 0.22, 0.18, 'triangle');
      this.lapStartTravel += this.track.totalLength;
      this.lapStartTime = now;
      if (this.lapTimes.length >= this.laps) this.finishRace();
      else { this.lap++; this.flashLap(); }
    }
  }

  flashLap() {
    const el = $('lapFlash');
    el.textContent = `LAP ${this.lap} / ${this.laps}`;
    el.classList.add('show');
    clearTimeout(this._lapTimer);
    this._lapTimer = setTimeout(() => el.classList.remove('show'), 1400);
  }

  finishRace() {
    this.state = 'finished';
    this.world.setStartLights('off');
    this.audio.quiet();
    this.audio.beep(980, 0.6, 0.2, 'triangle');

    const best = Math.min(...this.lapTimes);
    const total = this.lapTimes.reduce((a, b) => a + b, 0);
    const spec = specById(this.raceCarId);
    const rec = this.save.perCar[spec.id] || { races: 0, best: null };
    const newBest = !rec.best || best < rec.best;
    rec.races += 1;
    if (newBest) rec.best = best;
    this.save.perCar[spec.id] = rec;
    const earned = CREDIT_BASE + this.lapTimes.length * CREDIT_PER_LAP + (newBest ? CREDIT_BEST : 0);
    this.save.credits += earned;
    this.persist();

    $('resCar').textContent = spec.name.toUpperCase();
    $('resBest').textContent = fmtTime(best);
    $('resTotal').textContent = fmtTime(total);
    $('resCredits').textContent = `+${earned}`;
    const list = $('resLaps');
    list.innerHTML = '';
    this.lapTimes.forEach((t, i) => {
      const row = document.createElement('div');
      row.className = 'laprow' + (t === best ? ' best' : '');
      row.innerHTML = `<span>LAP ${i + 1}</span><span>${fmtTime(t)}</span>`;
      list.appendChild(row);
    });
    $('results').classList.remove('hidden');
    $('hud').classList.add('hidden');
  }

  updateHud(force) {
    const wall = performance.now();
    if (!force && wall - (this._hudAt || 0) < 60) return;
    this._hudAt = wall;
    const now = this.clock;
    $('speed').textContent = Math.round(this.car.speedKmh);
    $('gear').textContent = this.car.gear < 0 ? 'R' : String(this.car.gear || 1);
    const red = this.car.spec.redline;
    $('rpmFill').style.width = `${(clamp((this.car.rpm - 800) / (red - 800), 0, 1) * 100).toFixed(1)}%`;
    $('lapNum').textContent = `${Math.min(this.lap, this.laps)}/${this.laps}`;
    $('lapTime').textContent = fmtTime(this.state === 'racing' ? (now - this.lapStartTime) / 1000 : 0);
    $('bestTime').textContent = fmtTime(this.save.bestLap);
    $('lastTime').textContent = this.lapTimes.length ? fmtTime(this.lapTimes[this.lapTimes.length - 1]) : '--:--.---';
  }

  emitEffects(dt) {
    const car = this.car;
    const speed = Math.abs(car.vLong);
    const slip = Math.abs(car.slip);
    const skidding = (slip > 0.16 && speed > 6) || (car.wheelSpin > 0.35 && speed < 12) || (input.handbrake && speed > 4);
    if (skidding) {
      const [l, r] = car.rearContact(this._contactL, this._contactR);
      this.skids.add(l, r);
      if (Math.random() < 0.5) {
        const p = Math.random() < 0.5 ? l : r;
        this.particles.spawn(
          this._tmp.copy(p).setY(0.2),
          this._tmp2.set((Math.random() - 0.5) * 1.6, 0.5 + Math.random() * 0.8, (Math.random() - 0.5) * 1.6),
          1.1 + Math.random() * 1.2, 0.75
        );
      }
    } else {
      this.skids.lift();
    }
    if (car.surface === 'grass' && speed > 5) {
      const back = this._tmp.copy(car.pos).addScaledVector(car.forward, -1.6);
      if (Math.random() < 0.7) {
        this.particles.spawn(
          back.setY(0.15),
          this._tmp2.set((Math.random() - 0.5) * 3, 0.8 + Math.random(), (Math.random() - 0.5) * 3),
          1.4 + Math.random() * 1.6, 0.9
        );
      }
    }
    this.particles.update(dt);
  }

  tickSim(seconds) {
    const dt = 1 / 60;
    const n = Math.round(seconds / dt);
    if (this.state === 'countdown') {
      this.state = 'racing';
      this.raceStartTime = this.clock;
      this.lapStartTime = this.clock;
    }
    for (let i = 0; i < n; i++) {
      this.clock += dt * 1000;
      if (this.state === 'racing') {
        this.physicsStep(dt, 'race');
        this.checkLap(this.clock);
      } else if (this.state === 'finished') {
        this.physicsStep(dt, 'coast');
      } else break;
    }
    return {
      state: this.state, lap: this.lap, lapTimes: this.lapTimes.slice(),
      travel: this.travel, speedKmh: this.car.speedKmh, surface: this.car.surface,
      topSpeed: this.car.speedKmh,
    };
  }

  autopilotInput() {
    const t = this.track;
    const lookS = 0.010 + Math.min(Math.abs(this.car.vLong) * 0.00042, 0.014);
    const idx = (this.hint + Math.round(lookS * t.N)) % t.N;
    const target = t.positions[idx];
    const to = this._tmp.set(target.x - this.car.pos.x, 0, target.z - this.car.pos.z);
    const ang = Math.atan2(to.x, to.z);
    const diff = wrapAngle(ang - this.car.yaw);
    const steer = clamp(-diff * 2.6, -1, 1);
    const curv = Math.abs(t.curvature[(this.hint + Math.round(0.02 * t.N)) % t.N]);
    const grip = this.car.spec.mu;
    const vmax = Math.sqrt((1.15 * grip * 9.81) / Math.max(curv, 1e-4));
    const v = this.car.vLong;
    return { throttle: v < vmax * 0.92 ? 1 : 0, brake: v > vmax * 1.06 ? 1 : 0, steer, handbrake: false };
  }
}

/* ------------------------------------------------------------------ boot */

const game = new Game();
window.__dustline = {
  game,
  get state() { return game.state; },
  get car() { return game.car; },
  get save() { return game.save; },
  get lapTimes() { return game.lapTimes; },
  get travel() { return game.travel; },
  get trackLength() { return game.track.totalLength; },
  cars: CAR_SPECS.map((c) => ({ id: c.id, name: c.name, price: c.price })),
  setAutopilot(v) { game.autopilot = !!v; },
  tickSim(s) { return game.tickSim(s); },
  startRace() { game.startRace(); },
  showGarage() { game.showGarage(); },
  viewCar(id) { game.viewCar(id); },
  selectCar(id) { return game.selectCar(id); },
  unlockCar(id) { return game.unlockCar(id); },
  setCredits(n) { game.save.credits = n; game.persist(); game.renderWallet(); game.renderPanel(); },
  unlockAll() { for (const c of CAR_SPECS) if (!game.isUnlocked(c.id)) game.save.unlocked.push(c.id); game.persist(); game.renderList(); game.renderPanel(); },
  get viewing() { return game.viewing; },
  get garageMesh() { return game.garageMesh; },
  input,
  keys,
};
