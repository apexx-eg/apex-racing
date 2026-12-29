// APEX RACING - game loop, states, camera, HUD, audio, input
import * as THREE from './three.module.min.js';
import { World } from './world.js';
import { Car, SkidMarks, Particles } from './car.js';
import { ROAD_WIDTH, KERB_WIDTH, WALL_OFFSET } from './track.js';

const LAPS = 3;
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

/* --------------------------------------------------------------- helpers */

const $ = (id) => document.getElementById(id);

function fmtTime(t) {
  if (t == null || !isFinite(t)) return '--:--.---';
  const m = Math.floor(t / 60);
  const s = t - m * 60;
  return `${m}:${s.toFixed(3).padStart(6, '0')}`;
}

function wrapAngle(a) {
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

/* ----------------------------------------------------------------- audio */

class AudioEngine {
  constructor() {
    this.ready = false;
    this.muted = false;
  }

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

    // white noise buffer reused by several voices
    const len = ctx.sampleRate * 2;
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    this.noiseBuf = buf;

    // --- engine
    const engineGain = ctx.createGain();
    engineGain.gain.value = 0.0;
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

    // intake / exhaust rasp
    const rasp = ctx.createBufferSource();
    rasp.buffer = buf;
    rasp.loop = true;
    const raspFilter = ctx.createBiquadFilter();
    raspFilter.type = 'bandpass';
    raspFilter.frequency.value = 700;
    raspFilter.Q.value = 1.1;
    const raspGain = ctx.createGain();
    raspGain.gain.value = 0.0;
    rasp.connect(raspFilter);
    raspFilter.connect(raspGain);
    raspGain.connect(master);
    rasp.start();
    this.raspGain = raspGain;
    this.raspFilter = raspFilter;

    // --- tyres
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

    // --- wind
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

  resume() {
    if (this.ctx && this.ctx.state === 'suspended') this.ctx.resume();
  }

  setMuted(m) {
    this.muted = m;
    if (this.master) this.master.gain.value = m ? 0 : 0.9;
  }

  update(rpm, throttle, slip, speedKmh, onTrack) {
    if (!this.ready) return;
    const t = this.ctx.currentTime;
    const base = Math.max(28, (rpm / 60) * 2);
    for (const o of this.osc) o.o.frequency.setTargetAtTime(base * o.ratio, t, 0.04);
    const cut = 420 + (rpm / 7800) * 2600 + throttle * 900;
    this.engineFilter.frequency.setTargetAtTime(cut, t, 0.06);
    const eg = 0.055 + throttle * 0.10 + (rpm / 7800) * 0.05;
    this.engineGain.gain.setTargetAtTime(eg, t, 0.08);
    this.raspGain.gain.setTargetAtTime(throttle * 0.035, t, 0.1);
    this.raspFilter.frequency.setTargetAtTime(500 + rpm * 0.22, t, 0.1);

    const slipAbs = Math.abs(slip);
    const screech = clamp((slipAbs - 0.10) * 2.4, 0, 1) * clamp(speedKmh / 40, 0, 1);
    this.tyreGain.gain.setTargetAtTime(screech * 0.11, t, 0.05);
    this.tyreFilter.frequency.setTargetAtTime(1150 + screech * 700, t, 0.08);

    const w = clamp(speedKmh / 240, 0, 1);
    this.windGain.gain.setTargetAtTime(w * w * 0.09, t, 0.15);
    this.windFilter.frequency.setTargetAtTime(420 + w * 900, t, 0.2);
  }

  quiet() {
    if (!this.ready) return;
    const t = this.ctx.currentTime;
    this.engineGain.gain.setTargetAtTime(0.0, t, 0.1);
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

  // gamepad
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
    this.modes = ['chase', 'far', 'hood', 'side', 'rear'];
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

  update(dt, car, speedFactor, orbit = false) {
    const f = this._f.set(Math.sin(car.yaw), 0, Math.cos(car.yaw));
    const r = this._r.set(-Math.cos(car.yaw), 0, Math.sin(car.yaw));
    const mode = this.modes[this.mode];
    let targetPos = this._v;
    let targetLook = new THREE.Vector3();
    let lerpPos = 6.5, lerpLook = 9;

    if (orbit) {
      const a = performance.now() * 0.00016;
      targetPos.set(car.pos.x + Math.sin(a) * 8.2, 2.5 + Math.sin(a * 1.7) * 0.7, car.pos.z + Math.cos(a) * 8.2);
      targetLook.copy(car.pos).setY(0.85);
      lerpPos = 2.2; lerpLook = 3.0;
    } else if (mode === 'chase' || mode === 'far') {
      const back = mode === 'far' ? 11.5 : 7.4;
      const up = mode === 'far' ? 4.4 : 2.75;
      targetPos.copy(car.pos).addScaledVector(f, -back).setY(up);
      targetLook.copy(car.pos).addScaledVector(f, 9).setY(1.15);
      lerpPos = 5.2; lerpLook = 8.0;
    } else if (mode === 'hood') {
      targetPos.copy(car.pos).addScaledVector(f, 1.35).setY(1.16);
      targetLook.copy(car.pos).addScaledVector(f, 26).setY(1.0);
      lerpPos = 16; lerpLook = 16;
    } else if (mode === 'side') {
      targetPos.copy(car.pos).addScaledVector(r, 6.2).addScaledVector(f, -2.2).setY(2.0);
      targetLook.copy(car.pos).addScaledVector(f, 2).setY(0.8);
      lerpPos = 4.0; lerpLook = 7.0;
    } else {
      // rear: camera ahead of the car, looking back at it
      targetPos.copy(car.pos).addScaledVector(f, 8.5).setY(2.4);
      targetLook.copy(car.pos).addScaledVector(f, -6).setY(1.0);
      lerpPos = 4.0; lerpLook = 7.0;
    }

    const kp = 1 - Math.exp(-lerpPos * dt);
    const kl = 1 - Math.exp(-lerpLook * dt);
    this.pos.lerp(targetPos, kp);
    this.look.lerp(targetLook, kl);
    if (this.pos.y < 0.45) this.pos.y = 0.45;

    this.shake = Math.max(0, this.shake - dt * 2.2);
    const shakeAmt = this.shake * 0.35 + speedFactor * 0.012;
    const sx = (Math.random() - 0.5) * shakeAmt;
    const sy = (Math.random() - 0.5) * shakeAmt;
    this.camera.position.copy(this.pos);
    this.camera.position.x += sx;
    this.camera.position.y += sy;
    this.camera.lookAt(this.look);

    const targetFov = 62 + speedFactor * 14;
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
    this.car = new Car(this.world.scene);
    this.skids = new SkidMarks(this.world.scene, 1400);
    this.particles = new Particles(this.world.scene, 240);
    this.camera = new CameraRig(this.world.camera);
    this.audio = new AudioEngine();

    this.state = 'intro';
    this.laps = LAPS;
    this.lap = 1;
    this.lapTimes = [];
    this.bestLap = parseFloat(localStorage.getItem('apex-best-lap') || '0') || null;
    this.lapStartTime = 0;
    this.raceStartTime = 0;
    this.travel = 0;
    this.lapStartTravel = 0;
    this.hint = 0;
    this.countdownT = 0;
    this.acc = 0;
    this.clock = 0;
    this.autopilot = false;
    this.paused = false;
    this.lastSurface = 'asphalt';
    this._contactL = new THREE.Vector3();
    this._contactR = new THREE.Vector3();
    this._tmp = new THREE.Vector3();
    this._tmp2 = new THREE.Vector3();
    this.impactCooldown = 0;

    this.car.reset(this.track, 0.004, 0);
    this.hint = this.track.project(this.car.pos).index;

    this.bindUI();
    this.setupSizes();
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
      if (e.code === 'Enter' || e.code === 'Space') {
        if (this.state === 'menu') this.startRace();
        else if (this.state === 'finished') this.startRace();
      }
    });
    window.addEventListener('keyup', (e) => keys.delete(e.code));
    window.addEventListener('blur', () => keys.clear());

    document.addEventListener('visibilitychange', () => {
      if (document.hidden && this.state === 'racing') this.togglePause(true);
    });

    $('startBtn').addEventListener('click', () => this.startRace());
    $('restartBtn').addEventListener('click', () => this.startRace());
    $('menuBtn').addEventListener('click', () => this.showMenu());
    $('resumeBtn').addEventListener('click', () => this.togglePause(false));
    $('camBtn').addEventListener('click', () => this.cycleCamera());
    $('muteBtn').addEventListener('click', () => this.toggleMute());
    $('skipIntro').addEventListener('click', () => this.showMenu());

    const video = $('introVideo');
    video.addEventListener('ended', () => { if (this.state === 'intro') this.showMenu(); });
    video.addEventListener('error', () => { if (this.state === 'intro') this.showMenu(); });
    setTimeout(() => { if (this.state === 'intro' && video.readyState < 2) this.showMenu(); }, 4000);

    // touch controls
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

    if ('ontouchstart' in window || navigator.maxTouchPoints > 0) {
      document.body.classList.add('touch');
    }
  }

  setupSizes() {
    const w = window.innerWidth, h = window.innerHeight;
    this.world.setSize(w, h);
  }

  cycleCamera() {
    const name = this.camera.cycle();
    const el = $('camLabel');
    if (el) {
      el.textContent = name.toUpperCase();
      el.classList.add('show');
      clearTimeout(this._camTimer);
      this._camTimer = setTimeout(() => el.classList.remove('show'), 1200);
    }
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

  /* --------------------------------------------------------------- states */

  showIntro() {
    this.state = 'intro';
    $('intro').classList.remove('hidden');
    $('menu').classList.add('hidden');
    $('hud').classList.add('hidden');
    const v = $('introVideo');
    try {
      v.currentTime = 0;
      const p = v.play();
      if (p && p.catch) p.catch(() => { /* autoplay blocked: the skip timer handles it */ });
    } catch (e) { /* ignore */ }
  }

  showMenu() {
    if (this.state === 'menu') return;
    this.state = 'menu';
    const vid = $('introVideo');
    if (vid && !vid.paused) { try { vid.pause(); } catch (e) { /* ignore */ } }
    $('intro').classList.add('hidden');
    $('menu').classList.remove('hidden');
    $('hud').classList.add('hidden');
    $('results').classList.add('hidden');
    $('pause').classList.add('hidden');
    $('bestLapMenu').textContent = fmtTime(this.bestLap);
    this.audio.init();
    this.audio.quiet();
    this.car.reset(this.track, 0.004, 0);
    this.hint = this.track.project(this.car.pos).index;
    this.camera.reset(this.car);
  }

  startRace() {
    this.audio.init();
    this.audio.resume();
    $('intro').classList.add('hidden');
    $('menu').classList.add('hidden');
    $('results').classList.add('hidden');
    $('pause').classList.add('hidden');
    $('hud').classList.remove('hidden');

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
      const n = Math.ceil(3 - this.countdownT);
      const cd = $('countdown');
      cd.classList.remove('hidden');
      if (this.countdownT < 3) {
        const label = String(Math.max(1, n));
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
      this.physicsStep(dt, false);
      this.checkLap(this.clock);
    } else if (this.state === 'finished') {
      this.physicsStep(dt, 'coast');
    }

    // visuals
    const speedKmh = this.car.speedKmh;
    const speedFactor = clamp((speedKmh - 45) / 190, 0, 1);
    if (this.state === 'menu' || this.state === 'intro') {
      this.camera.update(dt, this.car, 0, this.state === 'menu');
    } else {
      this.camera.update(dt, this.car, speedFactor, false);
    }

    this.car.syncMesh(dt);
    this.emitEffects(dt);
    this.world.update(dt, this.car.pos);
    this.world.render(speedFactor);
    this.audio.update(this.car.rpm, input.throttle, this.car.slip, speedKmh, this.car.surface === 'asphalt');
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
        this.car.vLong = 0;
        this.car.vLat = 0;
        this.car.yawRate = 0;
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

    // progress along the lap (signed, continuous)
    const prev = this.lastIndex === undefined ? proj.index : this.lastIndex;
    let d = proj.index - prev;
    if (d > this.track.N / 2) d -= this.track.N;
    if (d < -this.track.N / 2) d += this.track.N;
    if (Math.abs(d) < 60) this.travel += (d / this.track.N) * this.track.totalLength;
    this.lastIndex = proj.index;

    // barrier collision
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
    const done = this.travel - this.lapStartTravel;
    if (done >= this.track.totalLength) {
      const lapTime = (now - this.lapStartTime) / 1000;
      this.lapTimes.push(lapTime);
      if (!this.bestLap || lapTime < this.bestLap) {
        this.bestLap = lapTime;
        localStorage.setItem('apex-best-lap', String(lapTime));
      }
      this.audio.beep(760, 0.22, 0.18, 'triangle');
      this.lapStartTravel += this.track.totalLength;
      this.lapStartTime = now;
      if (this.lapTimes.length >= this.laps) {
        this.finishRace();
      } else {
        this.lap++;
        this.flashLap();
      }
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
    $('resBest').textContent = fmtTime(best);
    $('resTotal').textContent = fmtTime(total);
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
    $('gear').textContent = this.car.gear < 0 ? 'R' : (this.car.gear === 0 ? 'N' : this.car.gear);
    const rpmPct = clamp((this.car.rpm - 800) / (7800 - 800), 0, 1);
    $('rpmFill').style.width = `${(rpmPct * 100).toFixed(1)}%`;
    $('lapNum').textContent = `${Math.min(this.lap, this.laps)}/${this.laps}`;
    const cur = this.state === 'racing' ? (now - this.lapStartTime) / 1000 : 0;
    $('lapTime').textContent = fmtTime(this.state === 'racing' ? cur : 0);
    $('bestTime').textContent = fmtTime(this.bestLap);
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
      } else {
        break;
      }
    }
    return {
      state: this.state, lap: this.lap, lapTimes: this.lapTimes.slice(),
      travel: this.travel, speedKmh: this.car.speedKmh, surface: this.car.surface,
      pos: { x: this.car.pos.x, z: this.car.pos.z },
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
    const vmax = Math.sqrt((1.25 * 9.81) / Math.max(curv, 1e-4));
    const v = this.car.vLong;
    const throttle = v < vmax * 0.92 ? 1 : 0;
    const brake = v > vmax * 1.06 ? 1 : 0;
    return { throttle, brake, steer, handbrake: false };
  }
}

/* ------------------------------------------------------------------ boot */

const game = new Game();
window.__apex = {
  game,
  get state() { return game.state; },
  get car() { return game.car; },
  get lapTimes() { return game.lapTimes; },
  get travel() { return game.travel; },
  get trackLength() { return game.track.totalLength; },
  setAutopilot(v) { game.autopilot = !!v; },
  tickSim(s) { return game.tickSim(s); },
  get lap() { return game.lap; },
  get speedKmh() { return game.car.speedKmh; },
  get surface() { return game.car.surface; },
  get clock() { return game.clock; },
  startRace() { game.startRace(); },
  showMenu() { game.showMenu(); },
  input,
  keys,
};
