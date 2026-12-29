// APEX RACING - the car: mesh, driving physics, skid marks, particles
import * as THREE from './three.module.min.js';

const MASS = 1180;
const WHEELBASE = 2.72;
const WHEEL_R = 0.345;
const GEARS = [3.55, 2.42, 1.86, 1.48, 1.19, 0.96];
const FINAL = 3.62;
const IDLE_RPM = 900;
const REDLINE = 7800;

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const forwardVec = (yaw, out) => out.set(Math.sin(yaw), 0, Math.cos(yaw));
const rightVec = (yaw, out) => out.set(-Math.cos(yaw), 0, Math.sin(yaw));

/* ------------------------------------------------------------ car meshes */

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

function makeWheel(isFront) {
  const pivot = new THREE.Group();
  const spin = new THREE.Group();
  pivot.add(spin);

  const tyreMat = new THREE.MeshStandardMaterial({ color: 0x0d0e11, roughness: 0.94, metalness: 0.02 });
  const rimMat = new THREE.MeshStandardMaterial({ color: 0xc9d1dc, roughness: 0.24, metalness: 0.95 });
  const darkMat = new THREE.MeshStandardMaterial({ color: 0x15181d, roughness: 0.6, metalness: 0.4 });

  const tyre = new THREE.Mesh(new THREE.CylinderGeometry(WHEEL_R, WHEEL_R, 0.28, 22, 1), tyreMat);
  tyre.rotation.x = Math.PI / 2;
  tyre.castShadow = true;
  spin.add(tyre);

  const rim = new THREE.Mesh(new THREE.CylinderGeometry(WHEEL_R * 0.66, WHEEL_R * 0.66, 0.29, 18, 1), rimMat);
  rim.rotation.x = Math.PI / 2;
  spin.add(rim);

  const hub = new THREE.Mesh(new THREE.CylinderGeometry(WHEEL_R * 0.2, WHEEL_R * 0.2, 0.31, 10, 1), darkMat);
  hub.rotation.x = Math.PI / 2;
  spin.add(hub);

  // spokes
  for (let i = 0; i < 5; i++) {
    const spoke = new THREE.Mesh(new THREE.BoxGeometry(WHEEL_R * 1.2, 0.05, 0.06), darkMat);
    spoke.rotation.z = (i / 5) * Math.PI;
    spin.add(spoke);
  }

  return { pivot, spin };
}

function buildCarMesh() {
  const root = new THREE.Group();
  const tilt = new THREE.Group();
  const body = new THREE.Group();
  body.rotation.y = -Math.PI / 2; // authored with +X forward, group +Z forward
  tilt.add(body);
  root.add(tilt);

  const paint = new THREE.MeshPhysicalMaterial({
    color: 0xd0182b, metalness: 0.62, roughness: 0.24,
    clearcoat: 1.0, clearcoatRoughness: 0.07, envMapIntensity: 1.35,
  });
  const paintDark = new THREE.MeshPhysicalMaterial({
    color: 0x1a1e26, metalness: 0.5, roughness: 0.3, clearcoat: 0.8, clearcoatRoughness: 0.15,
  });
  const glass = new THREE.MeshPhysicalMaterial({
    color: 0x0b1220, metalness: 0.35, roughness: 0.06,
    transparent: true, opacity: 0.72, clearcoat: 1.0, envMapIntensity: 1.6,
  });
  const carbon = new THREE.MeshStandardMaterial({ color: 0x121519, roughness: 0.42, metalness: 0.35 });
  const chrome = new THREE.MeshStandardMaterial({ color: 0xb9c2cf, roughness: 0.2, metalness: 1.0 });
  const headMat = new THREE.MeshStandardMaterial({ color: 0xeaf3ff, emissive: 0xdce9ff, emissiveIntensity: 2.4, roughness: 0.2 });
  const tailMat = new THREE.MeshStandardMaterial({ color: 0x3a0508, emissive: 0xff1414, emissiveIntensity: 1.0, roughness: 0.3 });

  // lower body (side profile, +X = nose)
  const lower = [
    [2.24, 0.26], [2.16, 0.46], [1.86, 0.58], [1.25, 0.63], [0.55, 0.66],
    [-0.35, 0.69], [-1.25, 0.71], [-1.92, 0.68], [-2.24, 0.6], [-2.3, 0.4],
    [-2.22, 0.17], [-1.5, 0.12], [1.35, 0.12], [1.98, 0.16],
  ];
  const bodyMesh = new THREE.Mesh(extrudeProfile(lower, 1.92, 0.075), paint);
  bodyMesh.castShadow = true;
  bodyMesh.receiveShadow = true;
  body.add(bodyMesh);

  // greenhouse
  const cabin = [
    [0.86, 0.6], [0.24, 1.02], [-0.42, 1.1], [-1.05, 1.04],
    [-1.6, 0.74], [-1.62, 0.66], [0.9, 0.6],
  ];
  const cabinMesh = new THREE.Mesh(extrudeProfile(cabin, 1.6, 0.05), glass);
  cabinMesh.castShadow = true;
  body.add(cabinMesh);

  // roof panel
  const roof = new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.05, 1.42), paintDark);
  roof.position.set(-0.36, 1.115, 0);
  roof.rotation.z = -0.03;
  body.add(roof);

  // splitter, skirts, diffuser, wing
  const splitter = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.06, 1.9), carbon);
  splitter.position.set(2.1, 0.13, 0);
  body.add(splitter);

  for (const z of [-0.94, 0.94]) {
    const skirt = new THREE.Mesh(new THREE.BoxGeometry(2.5, 0.1, 0.1), carbon);
    skirt.position.set(-0.1, 0.17, z);
    body.add(skirt);
  }

  const wing = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.055, 1.78), carbon);
  wing.position.set(-2.06, 0.92, 0);
  wing.rotation.z = 0.12;
  wing.castShadow = true;
  body.add(wing);
  for (const z of [-0.66, 0.66]) {
    const strut = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.3, 0.06), carbon);
    strut.position.set(-2.02, 0.78, z);
    body.add(strut);
  }

  // headlights + tail lights
  for (const z of [-0.62, 0.62]) {
    const hl = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.11, 0.34), headMat);
    hl.position.set(2.2, 0.44, z);
    body.add(hl);
    const tl = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.1, 0.4), tailMat);
    tl.position.set(-2.28, 0.56, z);
    body.add(tl);
  }

  // exhausts
  for (const z of [-0.34, 0.34]) {
    const ex = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.075, 0.16, 10), chrome);
    ex.rotation.z = Math.PI / 2;
    ex.position.set(-2.3, 0.24, z);
    body.add(ex);
  }

  // mirrors
  for (const z of [-0.98, 0.98]) {
    const arm = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.05, 0.16), carbon);
    arm.position.set(0.62, 0.8, z);
    body.add(arm);
    const mirror = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.1, 0.2), paintDark);
    mirror.position.set(0.66, 0.83, z * 1.06);
    body.add(mirror);
  }

  // wheels
  const wheels = [];
  const offsets = [
    { x: 1.42, z: 0.87, front: true },
    { x: 1.42, z: -0.87, front: true },
    { x: -1.4, z: 0.87, front: false },
    { x: -1.4, z: -0.87, front: false },
  ];
  for (const o of offsets) {
    const w = makeWheel(o.front);
    w.pivot.position.set(o.x, WHEEL_R, o.z);
    body.add(w.pivot);
    wheels.push({ ...w, front: o.front });
  }

  return { root, tilt, body, wheels, tailMat, headMat };
}

/* -------------------------------------------------------------- skid marks */

export class SkidMarks {
  constructor(scene, max = 900) {
    this.max = max;
    this.count = 0;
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
      uniforms: {},
      vertexShader: `
        attribute float alpha;
        varying float vA;
        void main() {
          vA = alpha;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }`,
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
    // 4 corners: from-left, from-right, to-left, to-right
    p[base + 0] = from.x + nx; p[base + 1] = y; p[base + 2] = from.z + nz;
    p[base + 3] = from.x - nx; p[base + 4] = y; p[base + 5] = from.z - nz;
    p[base + 6] = to.x + nx; p[base + 7] = y; p[base + 8] = to.z + nz;
    p[base + 9] = to.x - nx; p[base + 10] = y; p[base + 11] = to.z - nz;
    const ai = i * 4;
    a[ai + 0] = 1; a[ai + 1] = 1; a[ai + 2] = 1; a[ai + 3] = 1;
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

/* -------------------------------------------------------------- particles */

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
  constructor(scene) {
    const m = buildCarMesh();
    this.group = m.root;
    this.tilt = m.tilt;
    this.bodyGroup = m.body;
    this.wheels = m.wheels;
    this.tailMat = m.tailMat;
    scene.add(this.group);

    this.pos = new THREE.Vector3();
    this.vel = new THREE.Vector3();
    this.yaw = 0;
    this.yawRate = 0;
    this.steerAngle = 0;
    this.vLong = 0;
    this.vLat = 0;
    this.slip = 0;
    this.gear = 1;
    this.rpm = IDLE_RPM;
    this.shiftTimer = 0;
    this.wheelSpin = 0;
    this.spinAngle = 0;
    this.brakeLight = 0;
    this.roll = 0;
    this.pitch = 0;
    this.surface = 'asphalt';
    this._f = new THREE.Vector3();
    this._r = new THREE.Vector3();
    this.lastPos = new THREE.Vector3();
  }

  reset(track, s = 0.004, lateral = 0) {
    const sm = track.sampleAtS(s);
    const f = sm.tangent;
    this.pos.copy(sm.position).addScaledVector(sm.right, lateral);
    this.pos.y = 0;
    this.yaw = Math.atan2(f.x, f.z);
    this.vel.set(0, 0, 0);
    this.vLong = 0; this.vLat = 0; this.yawRate = 0; this.steerAngle = 0;
    this.gear = 1; this.rpm = IDLE_RPM; this.spinAngle = 0; this.slip = 0;
    this.wheelSpin = 0; this.brakeLight = 0; this.roll = 0; this.pitch = 0;
    this.lastPos.copy(this.pos);
    this.syncMesh(0);
  }

  torqueAt(rpm) {
    const peak = 520;
    const x = (rpm - 4700) / 3600;
    return peak * clamp(1 - x * x * 0.5, 0.35, 1);
  }

  updateGears(h, input) {
    if (this.shiftTimer > 0) this.shiftTimer -= h;
    const wheelRpm = (Math.abs(this.vLong) / (2 * Math.PI * WHEEL_R)) * 60;
    if (this.gear === -1) {
      this.rpm = clamp(wheelRpm * FINAL * 2.4, IDLE_RPM, REDLINE);
      if (input.throttle > 0.1) this.gear = 1;
      return;
    }
    const ratio = GEARS[this.gear - 1] * FINAL;
    let rpm = wheelRpm * ratio;
    if (input.throttle > 0.05 && Math.abs(this.vLong) < 3) rpm = Math.max(rpm, 1800 + input.throttle * 2200);
    this.rpm += (clamp(rpm, IDLE_RPM, REDLINE) - this.rpm) * (1 - Math.exp(-14 * h));

    if (this.rpm > 7000 && this.gear < GEARS.length && this.shiftTimer <= 0) {
      this.gear++; this.shiftTimer = 0.16; this.rpm *= 0.62;
    } else if (this.rpm < 2700 && this.gear > 1 && this.shiftTimer <= 0) {
      this.gear--; this.shiftTimer = 0.12;
    }
  }

  update(h, input, env) {
    const mu = env.mu;
    const speedAbs = Math.abs(this.vLong);

    // ---- steering, with less lock the faster we go
    const steerLimit = 0.56 * (1 - 0.6 * Math.min(speedAbs / 72, 1));
    const targetSteer = -input.steer * steerLimit;
    this.steerAngle += (targetSteer - this.steerAngle) * (1 - Math.exp(-15 * h));

    this.updateGears(h, input);

    // ---- yaw from the bicycle model, capped by available grip
    const aLatMax = mu * 9.81 * (input.handbrake ? 0.92 : 1.0);
    let desiredYaw = (this.vLong / WHEELBASE) * Math.tan(this.steerAngle);
    const cap = aLatMax / Math.max(speedAbs, 5);
    desiredYaw = clamp(desiredYaw, -cap, cap);
    if (input.handbrake) desiredYaw *= 1.55;
    this.yawRate += (desiredYaw - this.yawRate) * (1 - Math.exp(-11 * h));
    this.yaw += this.yawRate * h;

    // ---- velocity in the new car frame
    forwardVec(this.yaw, this._f);
    rightVec(this.yaw, this._r);
    let vLong = this.vel.dot(this._f);
    let vLat = this.vel.dot(this._r);
    const speed = Math.abs(vLong);

    // ---- engine and brakes
    let Fdrive = 0;
    if (this.gear > 0) {
      const torque = this.torqueAt(this.rpm) * input.throttle * (this.shiftTimer > 0 ? 0.12 : 1);
      Fdrive = torque * GEARS[this.gear - 1] * FINAL / WHEEL_R * 0.88;
      Fdrive = Math.min(Fdrive, mu * MASS * 9.81 * 0.82);
    } else {
      Fdrive = -Math.min(5600 * input.throttle, mu * MASS * 9.81 * 0.4);
    }
    if (input.brake > 0.05 && vLong < 0.6 && input.throttle < 0.05) {
      this.gear = -1;
      Fdrive = -5200 * input.brake;
    }

    let brakeF = 0;
    if (input.brake > 0 && vLong > 0.6) brakeF = input.brake * 22000;
    if (input.throttle > 0 && vLong < -0.6) brakeF = input.throttle * 17000;

    const dragF = 0.50 * vLong * speed;
    const rollF = 17 * vLong + (env.offTrack ? 3200 * Math.sign(vLong) * Math.min(1, speed / 5) : 0);
    const dir = Math.abs(vLong) > 0.05 ? Math.sign(vLong) : 0;
    const aLong = (Fdrive - dir * (brakeF + Math.abs(dragF) + Math.abs(rollF))) / MASS;
    vLong += aLong * h;
    if (Math.abs(vLong) < 0.1 && input.throttle < 0.02 && input.brake < 0.02) vLong = 0;

    // ---- wheelspin
    const spinning = input.throttle > 0.65 && speed < 11 && this.gear <= 2 && mu > 0.8;
    this.wheelSpin += ((spinning ? 1 : 0) - this.wheelSpin) * (1 - Math.exp(-8 * h));

    // ---- lateral grip pulls the velocity back in line with the car
    const gripLat = mu * 6.6 * (input.handbrake ? 0.3 : 1) * (1 - this.wheelSpin * 0.3);
    const align = 1 - Math.exp(-gripLat * h);
    vLat *= (1 - align);

    this.vLong = vLong;
    this.vLat = vLat;
    this.vel.copy(this._f).multiplyScalar(vLong).addScaledVector(this._r, vLat);
    this.pos.addScaledVector(this.vel, h);

    this.slip = Math.atan2(vLat, Math.abs(vLong) + 0.4);
    this.brakeLight = (input.brake > 0.05 || input.handbrake) ? 1 : 0;

    // ---- body attitude
    const latAcc = this.yawRate * vLong;
    const targetRoll = clamp(-latAcc * 0.012, -0.09, 0.09);
    const targetPitch = clamp(aLong * 0.006, -0.05, 0.05);
    this.roll += (targetRoll - this.roll) * (1 - Math.exp(-8 * h));
    this.pitch += (targetPitch - this.pitch) * (1 - Math.exp(-8 * h));

    this.spinAngle += (vLong / WHEEL_R) * h;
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

  // world position of the two rear contact patches (for skid marks)
  rearContact(outL, outR) {
    forwardVec(this.yaw, this._f);
    rightVec(this.yaw, this._r);
    outL.copy(this.pos).addScaledVector(this._f, -1.4).addScaledVector(this._r, 0.87);
    outR.copy(this.pos).addScaledVector(this._f, -1.4).addScaledVector(this._r, -0.87);
    outL.y = 0.02; outR.y = 0.02;
    return [outL, outR];
  }
}
