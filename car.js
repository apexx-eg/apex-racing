// DUSTLINE - vehicles: specs, meshes, driving physics, skid marks, particles
import * as THREE from './three.module.min.js';
import { buildSupra, buildGtr, buildM3 } from './carmodel.js';
import { buildInterior } from './interior.js';

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const forwardVec = (yaw, out) => out.set(Math.sin(yaw), 0, Math.cos(yaw));
const rightVec = (yaw, out) => out.set(-Math.cos(yaw), 0, Math.sin(yaw));

/* ---------------------------------------------------------------- the cars
   Every entry drives the same physics model with different numbers, so the
   differences are real: mass, power, gearing, grip, brakes, steering and
   drivetrain all feed the simulation. The models are stylised low-poly builds
   standing in for the named production cars.                              */

export const CAR_SPECS = [
  {
    id: 'supra',
    name: 'Toyota Supra MK5',
    short: 'SUPRA MK5',
    brand: 'TOYOTA',
    cls: 'SPORTS',
    price: 0,
    mass: 1520,
    powerKw: 250,
    rpmPeak: 5200,
    redline: 6800,
    gears: [3.40, 2.20, 1.62, 1.25, 1.00, 0.82],
    final: 3.60,
    wheelR: 0.345,
    wheelbase: 2.47,
    mu: 1.30,
    brake: 19500,
    steerLimit: 0.56,
    steerRate: 15,
    dragK: 0.75,
    drive: 'RWD',
    paint: 0xeef0f3,
    accent: 0xd0182b,
    style: 'supra',
    stats: { power: 335, topSpeed: 250, accel: 4.3, handling: 7.4, grip: 7.8, weight: 1520 },
  },
  {
    id: 'm3',
    name: 'BMW M3',
    short: 'M3',
    brand: 'BMW',
    cls: 'SEDAN',
    price: 600,
    mass: 1730,
    powerKw: 375,
    rpmPeak: 5000,
    redline: 7200,
    gears: [3.50, 2.30, 1.70, 1.30, 1.05, 0.85],
    final: 3.50,
    wheelR: 0.35,
    wheelbase: 2.86,
    mu: 1.26,
    brake: 20000,
    steerLimit: 0.58,
    steerRate: 14,
    dragK: 0.72,
    drive: 'RWD',
    paint: 0x0f5bff,
    accent: 0x9fc0ff,
    style: 'm3',
    stats: { power: 503, topSpeed: 290, accel: 3.9, handling: 7.2, grip: 7.4, weight: 1730 },
  },
  {
    id: 'gtr',
    name: 'Nissan GT-R R35',
    short: 'GT-R R35',
    brand: 'NISSAN',
    cls: 'SUPERCAR',
    price: 1200,
    mass: 1750,
    powerKw: 420,
    rpmPeak: 5200,
    redline: 7000,
    gears: [3.20, 2.10, 1.55, 1.20, 0.98, 0.80],
    final: 3.70,
    wheelR: 0.35,
    wheelbase: 2.78,
    mu: 1.45,
    brake: 21000,
    steerLimit: 0.50,
    steerRate: 13,
    dragK: 0.63,
    drive: 'AWD',
    paint: 0x3c424b,
    accent: 0x8a949f,
    style: 'gtr',
    stats: { power: 565, topSpeed: 315, accel: 3.2, handling: 8.2, grip: 9.0, weight: 1750 },
  },
  {
    id: 'gt3',
    name: 'Porsche 911 GT3 RS',
    short: '911 GT3 RS',
    brand: 'PORSCHE',
    cls: 'TRACK',
    price: 1800,
    mass: 1430,
    powerKw: 386,
    rpmPeak: 6800,
    redline: 8500,
    gears: [3.60, 2.40, 1.75, 1.35, 1.10, 0.90],
    final: 3.90,
    wheelR: 0.345,
    wheelbase: 2.46,
    mu: 1.52,
    brake: 22500,
    steerLimit: 0.52,
    steerRate: 17,
    dragK: 0.70,
    drive: 'RWD',
    paint: 0xdfe3e8,
    accent: 0xf5d33a,
    style: 'gt3',
    stats: { power: 518, topSpeed: 296, accel: 3.4, handling: 9.4, grip: 9.6, weight: 1430 },
  },
  {
    id: 'huracan',
    name: 'Lamborghini Huracan',
    short: 'HURACAN',
    brand: 'LAMBORGHINI',
    cls: 'SUPERCAR',
    price: 2400,
    mass: 1420,
    powerKw: 470,
    rpmPeak: 6500,
    redline: 8500,
    gears: [3.30, 2.20, 1.65, 1.30, 1.05, 0.88],
    final: 3.60,
    wheelR: 0.35,
    wheelbase: 2.62,
    mu: 1.42,
    brake: 21500,
    steerLimit: 0.54,
    steerRate: 16,
    dragK: 0.64,
    drive: 'AWD',
    paint: 0x9ee83a,
    accent: 0x1b2a0d,
    style: 'huracan',
    stats: { power: 631, topSpeed: 325, accel: 3.0, handling: 8.8, grip: 9.2, weight: 1420 },
  },
];

export function specById(id) {
  return CAR_SPECS.find((c) => c.id === id) || CAR_SPECS[0];
}

/* ------------------------------------------------------------- body shapes */

const PROFILES = {
  supra: {
    width: 1.90,
    lower: [[2.19, 0.30], [2.05, 0.50], [1.55, 0.58], [0.75, 0.62], [-0.2, 0.65], [-1.2, 0.67], [-1.9, 0.64], [-2.19, 0.56], [-2.24, 0.38], [-2.15, 0.17], [-1.4, 0.12], [1.5, 0.12], [1.95, 0.16]],
    cabin: [[0.80, 0.60], [0.25, 1.00], [-0.35, 1.06], [-1.00, 1.00], [-1.55, 0.68], [-1.50, 0.62], [0.85, 0.60]],
    wing: { x: -2.02, y: 0.82, w: 1.55, chord: 0.34, strut: 0.16, tilt: 0.08 },
    splitter: 2.02,
    exhaust: 2,
  },
  m3: {
    width: 1.88,
    lower: [[2.40, 0.32], [2.25, 0.54], [1.70, 0.62], [0.80, 0.66], [-0.40, 0.68], [-1.60, 0.70], [-2.30, 0.66], [-2.40, 0.42], [-2.30, 0.18], [-1.60, 0.13], [1.70, 0.13], [2.20, 0.18]],
    cabin: [[0.95, 0.64], [0.40, 1.06], [-0.50, 1.12], [-1.35, 1.08], [-1.95, 0.70], [-1.90, 0.64], [1.00, 0.64]],
    wing: { x: -2.12, y: 0.80, w: 1.50, chord: 0.22, strut: 0.10, tilt: 0.04 },
    splitter: 2.24,
    exhaust: 4,
  },
  gtr: {
    width: 1.95,
    lower: [[2.35, 0.34], [2.20, 0.56], [1.60, 0.64], [0.60, 0.68], [-0.60, 0.70], [-1.70, 0.72], [-2.25, 0.68], [-2.35, 0.44], [-2.25, 0.18], [-1.50, 0.13], [1.60, 0.13], [2.10, 0.18]],
    cabin: [[0.85, 0.66], [0.35, 1.04], [-0.40, 1.10], [-1.10, 1.06], [-1.75, 0.72], [-1.70, 0.66], [0.90, 0.66]],
    wing: { x: -2.14, y: 0.96, w: 1.80, chord: 0.40, strut: 0.26, tilt: 0.10 },
    splitter: 2.18,
    exhaust: 2,
  },
  gt3: {
    width: 1.92,
    lower: [[2.28, 0.26], [2.10, 0.46], [1.50, 0.54], [0.60, 0.60], [-0.50, 0.64], [-1.60, 0.66], [-2.20, 0.60], [-2.28, 0.40], [-2.20, 0.16], [-1.40, 0.11], [1.50, 0.11], [2.00, 0.15]],
    cabin: [[0.75, 0.56], [0.20, 0.94], [-0.50, 1.00], [-1.15, 0.94], [-1.65, 0.64], [-1.60, 0.58], [0.80, 0.56]],
    wing: { x: -2.02, y: 1.12, w: 1.88, chord: 0.46, strut: 0.34, tilt: 0.14 },
    splitter: 2.12,
    exhaust: 2,
  },
  huracan: {
    width: 1.98,
    lower: [[2.26, 0.24], [2.05, 0.42], [1.35, 0.50], [0.40, 0.56], [-0.60, 0.60], [-1.50, 0.62], [-2.10, 0.58], [-2.26, 0.38], [-2.15, 0.15], [-1.30, 0.10], [1.40, 0.10], [2.00, 0.14]],
    cabin: [[0.90, 0.52], [0.35, 0.88], [-0.35, 0.94], [-0.95, 0.88], [-1.45, 0.60], [-1.40, 0.54], [0.95, 0.52]],
    wing: { x: -1.98, y: 0.80, w: 1.60, chord: 0.26, strut: 0.12, tilt: 0.08 },
    splitter: 2.10,
    exhaust: 2,
  },
};

function extrudeProfile(points, width, bevel) {
  const shape = new THREE.Shape();
  shape.moveTo(points[0][0], points[0][1]);
  for (let i = 1; i < points.length; i++) shape.lineTo(points[i][0], points[i][1]);
  shape.closePath();
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: width - bevel * 2,
    bevelEnabled: true,
    bevelSize: bevel,
    bevelThickness: bevel,
    bevelSegments: 3,
    curveSegments: 6,
    steps: 1,
  });
  geo.translate(0, 0, -(width - bevel * 2) / 2);
  geo.computeVertexNormals();
  return geo;
}

function makeWheel(radius, width) {
  const pivot = new THREE.Group();
  const spin = new THREE.Group();
  pivot.add(spin);

  const tyreMat = new THREE.MeshStandardMaterial({ color: 0x0d0e11, roughness: 0.94, metalness: 0.02 });
  const rimMat = new THREE.MeshStandardMaterial({ color: 0xc9d1dc, roughness: 0.24, metalness: 0.95 });
  const darkMat = new THREE.MeshStandardMaterial({ color: 0x15181d, roughness: 0.6, metalness: 0.4 });

  const tyre = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, width, 22, 1), tyreMat);
  tyre.rotation.x = Math.PI / 2;
  tyre.castShadow = true;
  spin.add(tyre);

  const rim = new THREE.Mesh(new THREE.CylinderGeometry(radius * 0.66, radius * 0.66, width * 1.02, 18, 1), rimMat);
  rim.rotation.x = Math.PI / 2;
  spin.add(rim);

  const hub = new THREE.Mesh(new THREE.CylinderGeometry(radius * 0.2, radius * 0.2, width * 1.08, 10, 1), darkMat);
  hub.rotation.x = Math.PI / 2;
  spin.add(hub);

  for (let i = 0; i < 5; i++) {
    const spoke = new THREE.Mesh(new THREE.BoxGeometry(radius * 1.2, 0.05, width * 0.22), darkMat);
    spoke.rotation.z = (i / 5) * Math.PI;
    spin.add(spoke);
  }
  return { pivot, spin };
}

export function buildCarMesh(spec) {
  if (spec.style === 'supra') return buildSupra(spec);
  if (spec.style === 'gtr') return buildGtr(spec);
  if (spec.style === 'm3') return buildM3(spec);
  const p = PROFILES[spec.style] || PROFILES.supra;
  const root = new THREE.Group();
  const tilt = new THREE.Group();
  const body = new THREE.Group();
  body.rotation.y = -Math.PI / 2; // authored +X forward, group +Z forward
  tilt.add(body);
  root.add(tilt);

  const paint = new THREE.MeshPhysicalMaterial({
    color: spec.paint, metalness: 0.62, roughness: 0.24,
    clearcoat: 1.0, clearcoatRoughness: 0.07, envMapIntensity: 1.35,
  });
  const paintDark = new THREE.MeshPhysicalMaterial({
    color: 0x14171d, metalness: 0.5, roughness: 0.3, clearcoat: 0.8, clearcoatRoughness: 0.15,
  });
  const glass = new THREE.MeshPhysicalMaterial({
    color: 0x0b1220, metalness: 0.35, roughness: 0.06,
    transparent: true, opacity: 0.72, clearcoat: 1.0, envMapIntensity: 1.6,
  });
  const carbon = new THREE.MeshStandardMaterial({ color: 0x121519, roughness: 0.42, metalness: 0.35 });
  const chrome = new THREE.MeshStandardMaterial({ color: 0xb9c2cf, roughness: 0.2, metalness: 1.0 });
  const headMat = new THREE.MeshStandardMaterial({ color: 0xeaf3ff, emissive: 0xdce9ff, emissiveIntensity: 2.4, roughness: 0.2 });
  const tailMat = new THREE.MeshStandardMaterial({ color: 0x3a0508, emissive: 0xff1414, emissiveIntensity: 1.0, roughness: 0.3 });
  const accentMat = new THREE.MeshStandardMaterial({ color: spec.accent, roughness: 0.35, metalness: 0.4 });

  const bodyMesh = new THREE.Mesh(extrudeProfile(p.lower, p.width, 0.075), paint);
  bodyMesh.castShadow = true;
  bodyMesh.receiveShadow = true;
  body.add(bodyMesh);

  const cabinMesh = new THREE.Mesh(extrudeProfile(p.cabin, p.width * 0.84, 0.05), glass);
  cabinMesh.castShadow = true;
  body.add(cabinMesh);

  // roof panel
  const roofLen = Math.abs(p.cabin[2][0] - p.cabin[1][0]) + 0.5;
  const roof = new THREE.Mesh(new THREE.BoxGeometry(roofLen, 0.05, p.width * 0.76), paintDark);
  roof.position.set((p.cabin[1][0] + p.cabin[2][0]) / 2, p.cabin[2][1] + 0.03, 0);
  body.add(roof);

  // splitter, skirts, diffuser
  const splitter = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.06, p.width * 0.98), carbon);
  splitter.position.set(p.splitter, p.lower[0][1] - 0.12, 0);
  body.add(splitter);

  for (const z of [-p.width * 0.49, p.width * 0.49]) {
    const skirt = new THREE.Mesh(new THREE.BoxGeometry(2.5, 0.1, 0.1), carbon);
    skirt.position.set(-0.1, 0.17, z);
    body.add(skirt);
  }

  // wing
  const w = p.wing;
  const wing = new THREE.Mesh(new THREE.BoxGeometry(w.chord, 0.055, w.w), carbon);
  wing.position.set(w.x, w.y, 0);
  wing.rotation.z = w.tilt;
  wing.castShadow = true;
  body.add(wing);
  for (const z of [-w.w * 0.36, w.w * 0.36]) {
    const strut = new THREE.Mesh(new THREE.BoxGeometry(0.14, w.strut, 0.06), carbon);
    strut.position.set(w.x + 0.04, w.y - w.strut / 2, z);
    body.add(strut);
  }
  if (spec.style === 'gt3' || spec.style === 'gtr') {
    for (const z of [-w.w * 0.5, w.w * 0.5]) {
      const plate = new THREE.Mesh(new THREE.BoxGeometry(w.chord * 0.9, 0.22, 0.03), carbon);
      plate.position.set(w.x, w.y, z);
      body.add(plate);
    }
  }

  // lights
  for (const z of [-p.width * 0.32, p.width * 0.32]) {
    const hl = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.11, 0.34), headMat);
    hl.position.set(p.lower[0][0] - 0.02, p.lower[0][1] + 0.12, z);
    body.add(hl);
    const tl = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.1, 0.4), tailMat);
    tl.position.set(p.lower[8][0] - 0.02, p.lower[7][1] + 0.02, z);
    body.add(tl);
  }

  // exhausts
  for (let i = 0; i < p.exhaust; i++) {
    const off = (i - (p.exhaust - 1) / 2) * 0.34;
    const ex = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.075, 0.16, 10), chrome);
    ex.rotation.z = Math.PI / 2;
    ex.position.set(p.lower[8][0] - 0.06, 0.24, off);
    body.add(ex);
  }

  // mirrors
  for (const z of [-p.width * 0.52, p.width * 0.52]) {
    const arm = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.05, 0.16), carbon);
    arm.position.set(p.cabin[0][0] - 0.2, p.cabin[0][1] + 0.18, z * 0.94);
    body.add(arm);
    const mirror = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.1, 0.2), paintDark);
    mirror.position.set(p.cabin[0][0] - 0.16, p.cabin[0][1] + 0.21, z);
    body.add(mirror);
  }

  // accent stripe down the middle of the nose
  const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.02, 0.18), accentMat);
  stripe.position.set(p.lower[1][0] - 0.3, p.lower[1][1] + 0.02, 0);
  stripe.rotation.z = -0.05;
  body.add(stripe);

  // wheels
  const wheels = [];
  const halfBase = spec.wheelbase / 2;
  const offsets = [
    { x: halfBase + 0.12, z: p.width * 0.45, front: true },
    { x: halfBase + 0.12, z: -p.width * 0.45, front: true },
    { x: -halfBase + 0.02, z: p.width * 0.45, front: false },
    { x: -halfBase + 0.02, z: -p.width * 0.45, front: false },
  ];
  for (const o of offsets) {
    const wl = makeWheel(spec.wheelR, 0.26);
    wl.pivot.position.set(o.x, spec.wheelR, o.z);
    body.add(wl.pivot);
    wheels.push({ ...wl, front: o.front });
  }

  return { root, tilt, body, wheels, tailMat, headMat };
}

/* -------------------------------------------------------------- skid marks */

export class SkidMarks {
  constructor(scene, max = 900) {
    this.max = max;
    this.cursor = 0;
    const geo = new THREE.BufferGeometry();
    this.pos = new Float32Array(max * 4 * 3);
    this.alpha = new Float32Array(max * 4);
    geo.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('alpha', new THREE.BufferAttribute(this.alpha, 1).setUsage(THREE.DynamicDrawUsage));
    const idx = new Uint32Array(max * 6);
    for (let i = 0; i < max; i++) {
      const a = i * 4;
      idx.set([a, a + 1, a + 2, a + 1, a + 3, a + 2], i * 6);
    }
    geo.setIndex(new THREE.BufferAttribute(idx, 1));
    this.geo = geo;
    this.mat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -4,
      vertexShader: `
        attribute float alpha;
        varying float vA;
        void main() { vA = alpha; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
      fragmentShader: `
        varying float vA;
        void main() { gl_FragColor = vec4(0.03, 0.03, 0.035, vA * 0.62); }`,
    });
    this.mesh = new THREE.Mesh(geo, this.mat);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 2;
    scene.add(this.mesh);
    this.lastL = null;
    this.lastR = null;
  }

  clear() {
    this.pos.fill(0);
    this.alpha.fill(0);
    this.geo.attributes.position.needsUpdate = true;
    this.geo.attributes.alpha.needsUpdate = true;
    this.lastL = null;
    this.lastR = null;
  }

  _quad(from, to, width) {
    const i = this.cursor;
    const base = i * 12;
    const a = this.alpha;
    const dx = to.x - from.x, dz = to.z - from.z;
    const len = Math.hypot(dx, dz) || 1;
    const nx = (-dz / len) * width * 0.5;
    const nz = (dx / len) * width * 0.5;
    const p = this.pos;
    const y = 0.021;
    p[base + 0] = from.x + nx; p[base + 1] = y; p[base + 2] = from.z + nz;
    p[base + 3] = from.x - nx; p[base + 4] = y; p[base + 5] = from.z - nz;
    p[base + 6] = to.x + nx; p[base + 7] = y; p[base + 8] = to.z + nz;
    p[base + 9] = to.x - nx; p[base + 10] = y; p[base + 11] = to.z - nz;
    const ai = i * 4;
    a[ai] = 1; a[ai + 1] = 1; a[ai + 2] = 1; a[ai + 3] = 1;
    this.cursor = (this.cursor + 1) % this.max;
    this.geo.attributes.position.needsUpdate = true;
    this.geo.attributes.alpha.needsUpdate = true;
  }

  add(left, right) {
    if (this.lastL) this._quad(this.lastL, left, 0.30);
    if (this.lastR) this._quad(this.lastR, right, 0.30);
    this.lastL = left.clone();
    this.lastR = right.clone();
  }

  lift() {
    this.lastL = null;
    this.lastR = null;
  }
}

/* --------------------------------------------------------------- particles */

export class Particles {
  constructor(scene, max = 260) {
    this.max = max;
    this.items = [];
    const geo = new THREE.BufferGeometry();
    this.pos = new Float32Array(max * 3);
    this.size = new Float32Array(max);
    this.alpha = new Float32Array(max);
    geo.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('size', new THREE.BufferAttribute(this.size, 1).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('alpha', new THREE.BufferAttribute(this.alpha, 1).setUsage(THREE.DynamicDrawUsage));
    const c = document.createElement('canvas');
    c.width = c.height = 64;
    const ctx = c.getContext('2d');
    const g = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
    g.addColorStop(0, 'rgba(255,255,255,1)');
    g.addColorStop(0.45, 'rgba(255,255,255,0.45)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 64, 64);
    const tex = new THREE.CanvasTexture(c);
    this.mat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      uniforms: { map: { value: tex } },
      vertexShader: `
        attribute float size;
        attribute float alpha;
        varying float vA;
        void main() {
          vA = alpha;
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          gl_PointSize = size * (300.0 / max(-mv.z, 1.0));
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: `
        uniform sampler2D map;
        varying float vA;
        void main() {
          vec4 t = texture2D(map, gl_PointCoord);
          gl_FragColor = vec4(0.78, 0.78, 0.8, t.a * vA);
        }`,
    });
    this.mesh = new THREE.Points(geo, this.mat);
    this.mesh.frustumCulled = false;
    scene.add(this.mesh);
    this.geo = geo;
    this.cursor = 0;
    for (let i = 0; i < max; i++) this.items.push({ life: 0, max: 1, vel: new THREE.Vector3(), pos: new THREE.Vector3(), size: 1 });
  }

  spawn(pos, vel, size, life) {
    const p = this.items[this.cursor];
    this.cursor = (this.cursor + 1) % this.max;
    p.pos.copy(pos);
    p.vel.copy(vel);
    p.size = size;
    p.life = life;
    p.max = life;
  }

  update(dt) {
    for (let i = 0; i < this.max; i++) {
      const p = this.items[i];
      if (p.life > 0) {
        p.life -= dt;
        p.pos.addScaledVector(p.vel, dt);
        p.vel.multiplyScalar(1 - 1.6 * dt);
        p.vel.y += 0.6 * dt;
        const k = Math.max(0, p.life / p.max);
        this.pos[i * 3] = p.pos.x;
        this.pos[i * 3 + 1] = p.pos.y;
        this.pos[i * 3 + 2] = p.pos.z;
        this.size[i] = p.size * (1.6 - k * 0.6);
        this.alpha[i] = k * 0.5;
      } else {
        this.alpha[i] = 0;
      }
    }
    this.geo.attributes.position.needsUpdate = true;
    this.geo.attributes.size.needsUpdate = true;
    this.geo.attributes.alpha.needsUpdate = true;
  }
}

/* ------------------------------------------------------------------- car */

export class Car {
  constructor(scene, spec) {
    this.scene = scene;
    this.spec = spec || CAR_SPECS[0];
    this.group = null;
    this.build(this.spec);

    this.pos = new THREE.Vector3();
    this.vel = new THREE.Vector3();
    this.yaw = 0;
    this.yawRate = 0;
    this.steerAngle = 0;
    this.vLong = 0;
    this.vLat = 0;
    this.slip = 0;
    this.gear = 1;
    this.rpm = 900;
    this.shiftTimer = 0;
    this.wheelSpin = 0;
    this.spinAngle = 0;
    this.brakeLight = 0;
    this.roll = 0;
    this.pitch = 0;
    this.surface = 'asphalt';
    this._f = new THREE.Vector3();
    this._r = new THREE.Vector3();
  }

  build(spec) {
    if (this.group) {
      this.scene.remove(this.group);
      this.group.traverse((o) => {
        if (o.geometry) o.geometry.dispose();
      });
    }
    const m = buildCarMesh(spec);
    this.group = m.root;
    this.interior = buildInterior(spec);
    // the interior is authored in real car coordinates; the mesh root carries an
    // offset, so line the cabin up with the car's own origin before parenting it
    this.interior.position.set(0, 0, -0.55);
    this.interior.visible = false;
    this.group.add(this.interior);
    this.glassMats = [];
    this.shellMats = [];
    const seen = new Set();
    const collect = (root) => root.traverse((o) => {
      if (!o.isMesh || !o.material) return;
      const mats = Array.isArray(o.material) ? o.material : [o.material];
      for (const mm of mats) {
        if (seen.has(mm.uuid)) continue;
        seen.add(mm.uuid);
        if (mm.name === 'glass') this.glassMats.push(mm);
        this.shellMats.push({ m: mm, side: mm.side });
      }
    });
    for (const child of this.group.children) if (child !== this.interior) collect(child);
    this._cockpit = false;
    this.tilt = m.tilt;
    this.bodyGroup = m.body;
    this.wheels = m.wheels;
    this.tailMat = m.tailMat;
    this.scene.add(this.group);
  }

  setCockpit(on) {
    on = !!on;
    if (this._cockpit === on) return;
    this._cockpit = on;
    if (this.interior) this.interior.visible = on;
    for (const m of (this.glassMats || [])) {
      m.opacity = on ? 0.32 : 0.94;
      m.depthWrite = !on;
      m.needsUpdate = true;
    }
    // hide the exterior shell in cockpit view: photo-derived meshes have mixed winding
    // and cannot be relied on to cull cleanly from the inside
    for (const child of this.group.children) if (child !== this.interior) child.visible = !on;
    // from inside the shell, cull the body's back faces so the cockpit can see out
    for (const e of (this.shellMats || [])) {
      const want = on ? THREE.FrontSide : e.side;
      if (e.m.side !== want) { e.m.side = want; e.m.needsUpdate = true; }
    }
  }

  setSpec(spec) {
    this.spec = spec;
    this.build(spec);
    this.gear = 1;
    this.rpm = 900;
    this.spinAngle = 0;
  }

  reset(track, s = 0.004, lateral = 0) {
    const sm = track.sampleAtS(s);
    const f = sm.tangent;
    this.pos.copy(sm.position).addScaledVector(sm.right, lateral);
    this.pos.y = 0;
    this.yaw = Math.atan2(f.x, f.z);
    this.vel.set(0, 0, 0);
    this.vLong = 0; this.vLat = 0; this.yawRate = 0; this.steerAngle = 0;
    this.gear = 1; this.rpm = 900; this.spinAngle = 0; this.slip = 0;
    this.wheelSpin = 0; this.brakeLight = 0; this.roll = 0; this.pitch = 0;
    this.syncMesh(0);
  }

  get torquePeak() {
    return (this.spec.powerKw * 1000) / (this.spec.rpmPeak * 0.10472);
  }

  torqueAt(rpm) {
    const peak = this.torquePeak;
    const x = (rpm - this.spec.rpmPeak) / (this.spec.redline * 0.55);
    return peak * clamp(1 - x * x * 0.5, 0.35, 1);
  }

  updateGears(h, input) {
    const s = this.spec;
    if (this.shiftTimer > 0) this.shiftTimer -= h;
    const wheelRpm = (Math.abs(this.vLong) / (2 * Math.PI * s.wheelR)) * 60;
    if (this.gear === -1) {
      this.rpm = clamp(wheelRpm * s.final * 2.4, 900, s.redline);
      if (input.throttle > 0.1) this.gear = 1;
      return;
    }
    const ratio = s.gears[this.gear - 1] * s.final;
    let rpm = wheelRpm * ratio;
    if (input.throttle > 0.05 && Math.abs(this.vLong) < 3) rpm = Math.max(rpm, s.redline * 0.26 + input.throttle * s.redline * 0.3);
    this.rpm += (clamp(rpm, 900, s.redline) - this.rpm) * (1 - Math.exp(-14 * h));

    if (this.rpm > s.redline * 0.93 && this.gear < s.gears.length && this.shiftTimer <= 0) {
      this.gear++; this.shiftTimer = 0.16; this.rpm *= 0.62;
    } else if (this.rpm < s.redline * 0.35 && this.gear > 1 && this.shiftTimer <= 0) {
      this.gear--; this.shiftTimer = 0.12;
    }
  }

  update(h, input, env) {
    const s = this.spec;
    const mu = env.mu * (s.mu / 1.35);
    const speedAbs = Math.abs(this.vLong);

    // steering, with less lock the faster we go
    const steerLimit = s.steerLimit * (1 - 0.6 * Math.min(speedAbs / 72, 1));
    const targetSteer = -input.steer * steerLimit;
    this.steerAngle += (targetSteer - this.steerAngle) * (1 - Math.exp(-s.steerRate * h));

    this.updateGears(h, input);

    // yaw from the bicycle model, capped by the grip the car can actually make
    const aLatMax = mu * 9.81 * (input.handbrake ? 0.92 : 1.0);
    let desiredYaw = (this.vLong / s.wheelbase) * Math.tan(this.steerAngle);
    const cap = aLatMax / Math.max(speedAbs, 5);
    desiredYaw = clamp(desiredYaw, -cap, cap);
    if (input.handbrake) desiredYaw *= 1.55;
    this.yawRate += (desiredYaw - this.yawRate) * (1 - Math.exp(-11 * h));
    this.yaw += this.yawRate * h;

    forwardVec(this.yaw, this._f);
    rightVec(this.yaw, this._r);
    let vLong = this.vel.dot(this._f);
    let vLat = this.vel.dot(this._r);
    const speed = Math.abs(vLong);

    // engine and brakes
    const traction = (s.drive === 'AWD' ? 0.95 : 0.82) * mu * s.mass * 9.81;
    let Fdrive = 0;
    if (this.gear > 0) {
      const torque = this.torqueAt(this.rpm) * input.throttle * (this.shiftTimer > 0 ? 0.12 : 1);
      Fdrive = torque * s.gears[this.gear - 1] * s.final / s.wheelR * 0.88;
      Fdrive = Math.min(Fdrive, traction);
    } else {
      Fdrive = -Math.min(5600 * input.throttle, mu * s.mass * 9.81 * 0.4);
    }
    if (input.brake > 0.05 && vLong < 0.6 && input.throttle < 0.05) {
      this.gear = -1;
      Fdrive = -5200 * input.brake;
    }

    let brakeF = 0;
    if (input.brake > 0 && vLong > 0.6) brakeF = input.brake * s.brake;
    if (input.throttle > 0 && vLong < -0.6) brakeF = input.throttle * s.brake * 0.78;

    const dragF = s.dragK * vLong * speed;
    const rollF = (s.mass * 0.011) * vLong + (env.offTrack ? 3200 * Math.sign(vLong) * Math.min(1, speed / 5) : 0);
    const dir = Math.abs(vLong) > 0.05 ? Math.sign(vLong) : 0;
    const aLong = (Fdrive - dir * (brakeF + Math.abs(dragF) + Math.abs(rollF))) / s.mass;
    vLong += aLong * h;
    if (Math.abs(vLong) < 0.1 && input.throttle < 0.02 && input.brake < 0.02) vLong = 0;

    // wheelspin
    const spinning = input.throttle > 0.65 && speed < 11 && this.gear <= 2 && mu > 0.8 && s.drive === 'RWD';
    this.wheelSpin += ((spinning ? 1 : 0) - this.wheelSpin) * (1 - Math.exp(-8 * h));

    // lateral grip pulls the velocity back in line with the car
    const gripLat = mu * 6.6 * (input.handbrake ? 0.3 : 1) * (1 - this.wheelSpin * 0.3);
    const align = 1 - Math.exp(-gripLat * h);
    vLat *= (1 - align);

    this.vLong = vLong;
    this.vLat = vLat;
    this.vel.copy(this._f).multiplyScalar(vLong).addScaledVector(this._r, vLat);
    this.pos.addScaledVector(this.vel, h);

    this.slip = Math.atan2(vLat, Math.abs(vLong) + 0.4);
    this.brakeLight = (input.brake > 0.05 || input.handbrake) ? 1 : 0;

    const latAcc = this.yawRate * vLong;
    const targetRoll = clamp(-latAcc * 0.012, -0.09, 0.09);
    const targetPitch = clamp(aLong * 0.006, -0.05, 0.05);
    this.roll += (targetRoll - this.roll) * (1 - Math.exp(-8 * h));
    this.pitch += (targetPitch - this.pitch) * (1 - Math.exp(-8 * h));

    this.spinAngle += (vLong / s.wheelR) * h;
  }

  syncMesh(dt) {
    this.group.position.copy(this.pos);
    this.group.rotation.y = this.yaw;
    this.tilt.rotation.z = this.roll;
    this.tilt.rotation.x = this.pitch;
    for (const w of this.wheels) {
      w.spin.rotation.z = -this.spinAngle;
      if (w.front) w.pivot.rotation.y = this.steerAngle;
    }
    this.tailMat.emissiveIntensity = 0.7 + this.brakeLight * 3.4;
  }

  get speedKmh() {
    return Math.abs(this.vLong) * 3.6;
  }

  get forward() {
    return forwardVec(this.yaw, new THREE.Vector3());
  }

  get right() {
    return rightVec(this.yaw, new THREE.Vector3());
  }

  rearContact(outL, outR) {
    forwardVec(this.yaw, this._f);
    rightVec(this.yaw, this._r);
    outL.copy(this.pos).addScaledVector(this._f, -this.spec.wheelbase / 2).addScaledVector(this._r, this.spec.width || 0.87);
    outR.copy(this.pos).addScaledVector(this._f, -this.spec.wheelbase / 2).addScaledVector(this._r, -(this.spec.width || 0.87));
    outL.y = 0.02; outR.y = 0.02;
    return [outL, outR];
  }
}
