// DUSTLINE - modelled cars. The Supra body is a mesh generated from the owner's photo.
import { SUPRA_MESH } from './carmesh-supra.js';
import { CAR_MESH as GTR_MESH } from './carmesh-gtr.js';
import { CAR_MESH as M3_MESH } from './carmesh-m3.js';
// Authored space: +X forward, +Y up, +Z right. The caller rotates the group.
import * as THREE from './three.module.min.js';

const TAU = Math.PI * 2;
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

/* ------------------------------------------------------------- loft system
   A body is a set of cross-sections along X. Each section is a closed loop of
   [z, y] points. Consecutive sections are stitched with quads; face winding is
   fixed up per quad so normals always point away from the section centre.
   A duplicated pair of points puts a hard edge there (the two strips either
   side get their own normals), which is how the creases are made.            */

function bodySection(w, yTop, o = {}) {
  const yB = o.yB ?? 0.16;
  const h = Math.max(0.05, yTop - yB);
  const cf = clamp(((o.crease ?? 0.44) - yB) / h, 0.22, 0.78);
  const sc = o.scallop ?? 0;
  const crown = o.crown ?? 0.008;
  const yC = yB + h * cf;
  // the shoulder crease is a real ridge: the surface tucks in below it and
  // steps back out above it, so the two strips meet at a hard angle
  const half = [
    [0, yB],
    [w * 0.5, yB - h * 0.02],
    [w * 0.86, yB + h * 0.04],
    [w * (0.9 - sc), yB + h * cf * 0.5],
    [w * (0.925 - sc * 0.6), yC - h * 0.045],
    [w * 0.955, yC],
    [w * 0.994, yC + h * 0.006],
    [w * 1.0, yC + h * 0.1],
    [w * 0.988, yTop - h * 0.18],
    [w * 0.935, yTop - h * 0.05],
    [w * 0.7, yTop - h * 0.006],
    [w * 0.36, yTop + crown * 0.4],
    [0, yTop + crown],
  ];
  const pts = half.slice();
  for (let i = half.length - 2; i >= 1; i--) pts.push([-half[i][0], half[i][1]]);
  return pts;
}

// greenhouse: near vertical side glass, hard shoulder, flat roof panel
const CABIN_ANGLES = [0, 0.18, 0.38, 0.6, 0.606, 0.8, 1.02, 1.24, Math.PI / 2];
function cabinSection(w, yTop, yBase, bubble = 0) {
  const pts = [];
  const n = CABIN_ANGLES.length;
  const at = (a, sign) => {
    const z = Math.cos(a) * w * sign;
    let y = yBase + (yTop - yBase) * Math.pow(Math.sin(a), 0.34);
    if (bubble) y += bubble * Math.exp(-Math.pow((Math.abs(Math.cos(a) * w) - w * 0.46) / (w * 0.4), 2)) * Math.sin(a);
    return [z, y];
  };
  for (let i = 0; i < n; i++) pts.push(at(CABIN_ANGLES[i], 1));
  for (let i = n - 1; i >= 0; i--) pts.push(at(CABIN_ANGLES[i], -1));
  return pts;
}

// points along one side of a cabin section between angles a0 and a1
function cabinArc(w, yTop, yBase, bubble, a0, a1, N = 5, sign = 1) {
  const pts = [];
  for (let i = 0; i <= N; i++) {
    const a = a0 + ((a1 - a0) * i) / N;
    const z = Math.cos(a) * w * sign;
    let y = yBase + (yTop - yBase) * Math.pow(Math.sin(a), 0.34);
    if (bubble) y += bubble * Math.exp(-Math.pow((Math.abs(Math.cos(a) * w) - w * 0.46) / (w * 0.4), 2)) * Math.sin(a);
    pts.push([z, y]);
  }
  return pts;
}

function centroid(pts) {
  let y = 0, z = 0;
  for (const p of pts) { y += p[1]; z += p[0]; }
  return [y / pts.length, z / pts.length];
}

function triNormal(a, b, c) {
  const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2];
  const vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
  return [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx];
}

function toGeometry(verts, tris) {
  const pos = new Float32Array(verts.length * 3);
  verts.forEach((v, i) => { pos[i * 3] = v[0]; pos[i * 3 + 1] = v[1]; pos[i * 3 + 2] = v[2]; });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setIndex(tris);
  g.computeVertexNormals();
  return g;
}

function loft(sections, opts = {}) {
  const P = sections[0].pts.length;
  const verts = [];
  const tris = [];
  const cs = sections.map((s) => centroid(s.pts));
  for (const s of sections) for (const p of s.pts) verts.push([s.x, p[1], p[0]]);

  for (let i = 0; i < sections.length - 1; i++) {
    const cy = (cs[i][0] + cs[i + 1][0]) / 2;
    const cz = (cs[i][1] + cs[i + 1][1]) / 2;
    const cx = (sections[i].x + sections[i + 1].x) / 2;
    for (let j = 0; j < P; j++) {
      const j2 = (j + 1) % P;
      const a = i * P + j, b = i * P + j2, c = (i + 1) * P + j, d = (i + 1) * P + j2;
      const A = verts[a], B = verts[b], C = verts[c], D = verts[d];
      const n = triNormal(A, C, B);
      const mid = [(A[0] + B[0] + C[0] + D[0]) / 4, (A[1] + B[1] + C[1] + D[1]) / 4, (A[2] + B[2] + C[2] + D[2]) / 4];
      const dot = n[0] * (mid[0] - cx) + n[1] * (mid[1] - cy) + n[2] * (mid[2] - cz);
      if (dot >= 0) tris.push(a, c, b, b, c, d);
      else tris.push(a, b, c, b, d, c);
    }
  }

  const cap = (s, dirX) => {
    const c = centroid(s.pts);
    const base = verts.length;
    for (const p of s.pts) verts.push([s.x, p[1], p[0]]);
    verts.push([s.x, c[0], c[1]]);
    const centre = verts.length - 1;
    for (let j = 0; j < P; j++) {
      const j2 = (j + 1) % P;
      const A = verts[base + j], B = verts[base + j2], C = verts[centre];
      const n = triNormal(A, B, C);
      if (n[0] * dirX >= 0) tris.push(base + j, base + j2, centre);
      else tris.push(base + j2, base + j, centre);
    }
  };
  if (opts.capStart !== false) cap(sections[0], 1);
  if (opts.capEnd !== false) cap(sections[sections.length - 1], -1);
  return toGeometry(verts, tris);
}

// open ribbon: sections of equal-length open polylines, no wrap, no caps
function ribbon(sections) {
  const P = sections[0].pts.length;
  const verts = [];
  const tris = [];
  for (const s of sections) for (const p of s.pts) verts.push([s.x, p[1], p[0]]);
  for (let i = 0; i < sections.length - 1; i++) {
    for (let j = 0; j < P - 1; j++) {
      const a = i * P + j, b = i * P + j + 1, c = (i + 1) * P + j, d = (i + 1) * P + j + 1;
      tris.push(a, c, b, b, c, d);
    }
  }
  return toGeometry(verts, tris);
}

/* --------------------------------------------------------------- materials */

function materials(spec) {
  return {
    paint: new THREE.MeshPhysicalMaterial({
      color: spec.paint, metalness: 0.62, roughness: 0.19,
      clearcoat: 1.0, clearcoatRoughness: 0.055, envMapIntensity: 1.3,
    }),
    trim: new THREE.MeshStandardMaterial({ color: 0x101318, roughness: 0.45, metalness: 0.45 }),
    trimGloss: new THREE.MeshPhysicalMaterial({ color: 0x0a0d12, roughness: 0.16, metalness: 0.5, clearcoat: 1 }),
    glass: new THREE.MeshPhysicalMaterial({
      color: 0x04060a, metalness: 0.15, roughness: 0.22,
      transparent: true, opacity: 0.94, clearcoat: 0.7, envMapIntensity: 0.18,
      polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3,
    }),
    carbon: new THREE.MeshStandardMaterial({ color: 0x0e1116, roughness: 0.42, metalness: 0.4 }),
    chrome: new THREE.MeshStandardMaterial({ color: 0xc3ccd8, roughness: 0.18, metalness: 1.0 }),
    head: new THREE.MeshStandardMaterial({ color: 0xf2f7ff, emissive: 0xd6e6ff, emissiveIntensity: 2.4, roughness: 0.15 }),
    tail: new THREE.MeshStandardMaterial({ color: 0x3a0508, emissive: 0xff0f0f, emissiveIntensity: 1.2, roughness: 0.25 }),
    rim: new THREE.MeshStandardMaterial({ color: 0x1b1f25, roughness: 0.34, metalness: 0.85, envMapIntensity: 0.85 }),
    tyre: new THREE.MeshStandardMaterial({ color: 0x0b0c0f, roughness: 0.95, metalness: 0.02 }),
    disc: new THREE.MeshStandardMaterial({ color: 0x585e67, roughness: 0.4, metalness: 0.85 }),
    caliper: new THREE.MeshStandardMaterial({ color: 0xc4101a, roughness: 0.32, metalness: 0.45 }),
    well: new THREE.MeshStandardMaterial({ color: 0x05070a, roughness: 1.0, metalness: 0.0 }),
  };
}

/* ------------------------------------------------------------------ wheels */

function makeWheel(r, width, M) {
  const pivot = new THREE.Group();
  const spin = new THREE.Group();
  pivot.add(spin);

  const hw = width / 2;
  const profile = [
    new THREE.Vector2(r * 0.66, -hw * 0.9),
    new THREE.Vector2(r * 0.9, -hw),
    new THREE.Vector2(r * 0.995, -hw * 0.74),
    new THREE.Vector2(r, -hw * 0.36),
    new THREE.Vector2(r, hw * 0.36),
    new THREE.Vector2(r * 0.995, hw * 0.74),
    new THREE.Vector2(r * 0.9, hw),
    new THREE.Vector2(r * 0.66, hw * 0.9),
  ];
  const tyre = new THREE.Mesh(new THREE.LatheGeometry(profile, 28), M.tyre);
  tyre.rotation.x = Math.PI / 2;
  tyre.castShadow = true;
  spin.add(tyre);

  const rimR = r * 0.74;
  const barrel = new THREE.Mesh(new THREE.CylinderGeometry(rimR, rimR, width * 0.92, 28, 1, true), M.rim);
  barrel.rotation.x = Math.PI / 2;
  spin.add(barrel);
  for (const s of [-1, 1]) {
    const lip = new THREE.Mesh(new THREE.TorusGeometry(rimR, 0.014, 6, 28), M.chrome);
    lip.position.z = s * width * 0.44;
    spin.add(lip);
  }

  const disc = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.64, r * 0.64, 0.03, 24), M.disc);
  disc.rotation.x = Math.PI / 2;
  disc.position.z = -width * 0.02;
  spin.add(disc);
  const caliper = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.21, 0.055), M.caliper);
  caliper.position.set(-r * 0.36, r * 0.34, -width * 0.02);
  caliper.rotation.z = -0.6;
  spin.add(caliper);

  // ten spokes in five pinched pairs, dished slightly inward
  for (let i = 0; i < 5; i++) {
    const a0 = (i / 5) * TAU;
    for (const s of [-1, 1]) {
      const a = a0 + s * 0.16;
      const spoke = new THREE.Mesh(new THREE.BoxGeometry(rimR * 0.94, 0.032, 0.045), M.rim);
      spoke.position.set(Math.cos(a) * rimR * 0.48, Math.sin(a) * rimR * 0.48, width * 0.19);
      spoke.rotation.z = a;
      spin.add(spoke);
    }
  }
  const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.058, 0.058, 0.045, 12), M.trim);
  hub.rotation.x = Math.PI / 2;
  hub.position.z = width * 0.26;
  spin.add(hub);

  return { pivot, spin };
}

/* ------------------------------------------------------------------ lights */

function tubeAlong(pts, radius, mat, seg = 18, radial = 6) {
  const curve = new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(p[0], p[1], p[2])));
  return new THREE.Mesh(new THREE.TubeGeometry(curve, seg, radius, radial, false), mat);
}

/* ------------------------------------------------------------- the Supra
   Every station below comes from measuring the side reference photo:
   4.38 m long, roof 1.135 m, wheelbase 2.586 m, beltline 0.712 m, the hood
   rising to 0.77 at the cowl, the roof flat from -0.37 to -0.61, and a long
   shallow fastback falling to the deck at -1.87.                             */

const SUPRA = {
  // body shell top line (hood, then the beltline under the glass, then the deck)
  body: [
    [2.19, 0.83, 0.44],
    [2.15, 0.885, 0.505],
    [2.08, 0.912, 0.545],
    [2.0, 0.935, 0.578],
    [1.85, 0.948, 0.591],
    [1.69, 0.955, 0.654],
    [1.53, 0.956, 0.697],
    [1.37, 0.954, 0.718],
    [1.21, 0.95, 0.734],
    [1.05, 0.945, 0.744],
    [0.9, 0.938, 0.752],
    [0.74, 0.934, 0.76],
    [0.58, 0.932, 0.766],
    [0.34, 0.932, 0.768],
    [0.1, 0.936, 0.732],
    [-0.2, 0.944, 0.722],
    [-0.5, 0.952, 0.722],
    [-0.8, 0.958, 0.734],
    [-1.1, 0.956, 0.756],
    [-1.4, 0.946, 0.778],
    [-1.65, 0.926, 0.796],
    [-1.87, 0.896, 0.79],
    [-2.03, 0.862, 0.786],
    [-2.11, 0.812, 0.808],
    [-2.17, 0.735, 0.73],
    [-2.19, 0.64, 0.62],
  ],
  // greenhouse top line measured off the side photo
  cabin: [
    [0.84, 0.842, 0.79],
    [0.72, 0.84, 0.9],
    [0.58, 0.837, 1.01],
    [0.44, 0.83, 1.12],
    [0.3, 0.824, 1.185],
    [0.1, 0.815, 1.235],
    [-0.1, 0.802, 1.262],
    [-0.35, 0.79, 1.27],
    [-0.71, 0.775, 1.268],
    [-0.9, 0.755, 1.23],
    [-1.08, 0.73, 1.18],
    [-1.24, 0.7, 1.12],
    [-1.38, 0.66, 1.05],
    [-1.52, 0.61, 0.96],
    [-1.66, 0.56, 0.87],
  ],
  bubble: 0.022,
  wheel: { x: 1.235, r: 0.335, w: 0.265, z: 0.878 },
};

function lerpTable(table, x, idx) {
  if (x >= table[0][0]) return table[0][idx];
  for (let i = 0; i < table.length - 1; i++) {
    const a = table[i], b = table[i + 1];
    if (x <= a[0] && x >= b[0]) {
      const k = (a[0] - x) / (a[0] - b[0]);
      return a[idx] + (b[idx] - a[idx]) * k;
    }
  }
  return table[table.length - 1][idx];
}
const bodyTopAt = (t, x) => lerpTable(t, x, 2);

function buildSupraLoft(spec) {
  const M = materials(spec);
  const root = new THREE.Group();
  const tilt = new THREE.Group();
  const body = new THREE.Group();
  body.rotation.y = -Math.PI / 2;
  tilt.add(body);
  root.add(tilt);

  const S = SUPRA;
  const add = (mesh, cast = true) => { mesh.castShadow = cast; body.add(mesh); return mesh; };

  // ---- body shell: hard shoulder crease, scalloped doors, tight sill
  const bodySections = S.body.map(([x, w, yTop], i) => {
    const doorZone = x < 0.95 && x > -1.05;
    return {
      x,
      pts: bodySection(w, yTop, {
        yB: 0.135,
        crease: 0.44,
        scallop: doorZone ? 0.022 : 0,
        crown: 0.006,
      }),
    };
  });
  const shell = add(new THREE.Mesh(loft(bodySections), M.paint));
  shell.receiveShadow = true;

  // ---- greenhouse: painted shell, glass set into the openings
  const cabinSections = S.cabin.map(([x, w, yTop]) => ({
    x, pts: cabinSection(w, yTop, bodyTopAt(S.body, x) - 0.035, S.bubble),
  }));
  const cabinShell = add(new THREE.Mesh(loft(cabinSections), M.paint));
  cabinShell.receiveShadow = true;

  const glassPanel = (sections) => {
    const m = new THREE.Mesh(ribbon(sections), M.glass);
    m.material.side = THREE.DoubleSide;
    m.renderOrder = 2;
    body.add(m);
  };
  const panel = (xs, a0, a1, sign, out = 1.02) => {
    glassPanel(xs.map((x) => {
      const w = lerpTable(S.cabin, x, 1);
      const yTop = lerpTable(S.cabin, x, 2);
      return { x, pts: cabinArc(w * out, yTop + 0.005, bodyTopAt(S.body, x) - 0.035, S.bubble, a0, a1, 5, sign) };
    }));
  };
  panel([0.84, 0.72, 0.58, 0.44, 0.3, 0.16], 0.34, Math.PI - 0.34, 1);        // windscreen
  panel([-0.71, -0.9, -1.08, -1.24, -1.38, -1.52, -1.66], 0.4, Math.PI - 0.4, 1); // rear screen
  panel([0.62, 0.42, 0.18, -0.1, -0.42, -0.74], 0.0, 0.5, 1, 1.03);         // side glass
  panel([0.62, 0.42, 0.18, -0.1, -0.42, -0.74], 0.0, 0.5, -1, 1.03);

  // ---- cabin interior so the glass reads as a window
  const cabinMat = new THREE.MeshStandardMaterial({ color: 0x1a1d23, roughness: 0.75, metalness: 0.2 });
  const dash = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.13, 1.3), cabinMat);
  dash.position.set(0.18, 0.8, 0);
  add(dash, false);
  for (const s of [-1, 1]) {
    const base = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.11, 0.42), cabinMat);
    base.position.set(-0.5, 0.62, s * 0.32);
    add(base, false);
    const back = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.5, 0.42), cabinMat);
    back.position.set(-0.76, 0.84, s * 0.32);
    back.rotation.z = 0.16;
    add(back, false);
  }
  const wheelRim = new THREE.Mesh(new THREE.TorusGeometry(0.15, 0.022, 5, 14), M.trim);
  wheelRim.position.set(-0.12, 0.88, 0.32);
  wheelRim.rotation.y = Math.PI / 2;
  wheelRim.rotation.x = 0.32;
  add(wheelRim, false);

  // ---- wheel arches: dark well, tight opening, tyre proud of the body
  for (const sx of [S.wheel.x, -S.wheel.x]) {
    for (const sz of [1, -1]) {
      const well = new THREE.Mesh(new THREE.CircleGeometry(S.wheel.r + 0.03, 24), M.well);
      well.position.set(sx, S.wheel.r + 0.005, sz * (S.wheel.z - S.wheel.w * 0.5 - 0.02));
      well.rotation.y = sz > 0 ? 0 : Math.PI;
      body.add(well);
      // arch lip: a thin painted arc that follows the opening
      const lip = new THREE.Mesh(new THREE.TorusGeometry(S.wheel.r + 0.05, 0.02, 6, 20, Math.PI * 0.98), M.trim);
      lip.position.set(sx, S.wheel.r + 0.005, sz * (lerpTable(S.body, sx, 1) - 0.055));
      lip.rotation.z = Math.PI * 0.02;
      lip.castShadow = true;
      body.add(lip);
    }
  }

  // ---- front end: low wide intake, side pods, lip, sculpted nose
  const lipBlade = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.045, 1.6), M.carbon);
  lipBlade.position.set(2.09, 0.115, 0);
  add(lipBlade);
  const intake = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.185, 0.9), M.trimGloss);
  intake.position.set(2.155, 0.255, 0);
  intake.rotation.z = 0.06;
  add(intake);
  const intakeMesh = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.15, 0.82), M.carbon);
  intakeMesh.position.set(2.185, 0.255, 0);
  add(intakeMesh);
  for (const s of [-1, 1]) {
    const pod = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.15, 0.26), M.trimGloss);
    pod.position.set(2.13, 0.235, s * 0.62);
    pod.rotation.y = s * 0.22;
    add(pod);
    const blade = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.26, 0.05), M.trimGloss);
    blade.position.set(2.11, 0.3, s * 0.775);
    blade.rotation.z = -s * 0.05;
    add(blade);
    const canard = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.03, 0.2), M.carbon);
    canard.position.set(2.12, 0.16, s * 0.7);
    canard.rotation.z = -0.22;
    add(canard);
  }
  // the nose drops between the headlights
  const noseCentre = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.05, 0.72), M.paint);
  noseCentre.position.set(2.13, 0.395, 0);
  noseCentre.rotation.z = 0.1;
  add(noseCentre);

  // ---- headlights: one continuous blade that hooks down and back into the bumper
  for (const s of [-1, 1]) {
    const pts = [
      [2.135, 0.455, s * 0.16],
      [2.115, 0.47, s * 0.34],
      [2.075, 0.478, s * 0.52],
      [2.02, 0.472, s * 0.66],
      [1.975, 0.44, s * 0.74],
      [1.955, 0.395, s * 0.775],
    ];
    const recess = tubeAlong(pts, 0.043, M.trimGloss, 18, 6);
    add(recess, false);
    add(tubeAlong(pts, 0.026, M.head, 18, 6), false);
  }

  // ---- tail: wide light bar with a lip, integrated ducktail, diffuser, exhausts
  for (const s of [-1, 1]) {
    add(tubeAlong([
      [-2.145, 0.735, s * 0.06],
      [-2.175, 0.738, s * 0.28],
      [-2.175, 0.734, s * 0.52],
      [-2.16, 0.726, s * 0.72],
      [-2.1, 0.716, s * 0.845],
      [-2.02, 0.71, s * 0.885],
    ], 0.03, M.tail, 18, 6));
    const shelf = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.02, 0.42), M.trimGloss);
    shelf.position.set(-2.16, 0.706, s * 0.56);
    shelf.rotation.z = -0.12;
    add(shelf, false);
  }
  const plate = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.13, 0.44), M.trimGloss);
  plate.position.set(-2.175, 0.6, 0);
  add(plate);
  const diffuser = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.16, 1.28), M.carbon);
  diffuser.position.set(-2.05, 0.22, 0);
  add(diffuser);
  for (let i = -2; i <= 2; i++) {
    const fin = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.11, 0.028), M.trim);
    fin.position.set(-2.06, 0.21, i * 0.24);
    add(fin);
  }
  for (const s of [-1, 1]) {
    const ex = new THREE.Mesh(new THREE.CylinderGeometry(0.062, 0.062, 0.13, 12), M.chrome);
    ex.rotation.z = Math.PI / 2;
    ex.position.set(-2.15, 0.245, s * 0.34);
    add(ex);
    const inner = new THREE.Mesh(new THREE.CylinderGeometry(0.044, 0.044, 0.14, 10), M.trim);
    inner.rotation.z = Math.PI / 2;
    inner.position.set(-2.155, 0.245, s * 0.34);
    add(inner);
  }

  // ---- mirrors, handles, vents, rockers
  for (const s of [-1, 1]) {
    const arm = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.03, 0.16), M.trim);
    arm.position.set(0.26, 0.795, s * 0.86);
    add(arm);
    const cap = new THREE.Mesh(new THREE.BoxGeometry(0.17, 0.085, 0.2), M.trimGloss);
    cap.position.set(0.23, 0.835, s * 0.95);
    cap.rotation.y = s * 0.1;
    add(cap);
    const handle = new THREE.Mesh(new THREE.BoxGeometry(0.17, 0.032, 0.035), M.trimGloss);
    handle.position.set(-0.2, 0.735, s * 0.9);
    add(handle);
    const vent = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.16, 0.035), M.trimGloss);
    vent.position.set(1.0, 0.5, s * 0.905);
    vent.rotation.y = -s * 0.3;
    add(vent);
    const rocker = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.07, 0.07), M.carbon);
    rocker.position.set(0.1, 0.155, s * 0.87);
    add(rocker);
  }

  // ---- wheels
  const wheels = [];
  const offsets = [
    { x: S.wheel.x, z: S.wheel.z, front: true }, { x: S.wheel.x, z: -S.wheel.z, front: true },
    { x: -S.wheel.x, z: S.wheel.z, front: false }, { x: -S.wheel.x, z: -S.wheel.z, front: false },
  ];
  for (const o of offsets) {
    const wl = makeWheel(S.wheel.r, S.wheel.w, M);
    wl.pivot.position.set(o.x, S.wheel.r, o.z);
    if (o.z < 0) wl.spin.rotation.y = Math.PI;
    body.add(wl.pivot);
    wheels.push({ ...wl, front: o.front });
  }

  return { root, tilt, body, wheels, tailMat: M.tail, headMat: M.head };
}

function buildSupra(spec) {
  const M = materials(spec);
  const root = new THREE.Group();
  const tilt = new THREE.Group();
  const body = new THREE.Group();
  body.rotation.y = -Math.PI / 2;
  tilt.add(body);
  root.add(tilt);
  const S = SUPRA;

  // ---- body shell: generated from the owner's side photo with TRELLIS.2,
  //      decimated to 43k triangles with its texture baked in. The baked-in
  //      wheels were cut out so the game's own wheels sit in the arches.
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(SUPRA_MESH.positions, 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(SUPRA_MESH.normals, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(SUPRA_MESH.uvs, 2));
  geo.setIndex(new THREE.BufferAttribute(SUPRA_MESH.indices, 1));
  const tex = new THREE.TextureLoader().load('supra-body.png');
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  // The garage is lit with strong blue rim lights, so a plain white body
  // picks up a blue cast. The paint is therefore lit mostly by its own
  // neutral white emissive term: envMapIntensity 0 stops the blue room
  // reflection, and the emissive map keeps the panel detail. Measured on the
  // rendered body panels: R 168 / G 158 / B 167, a 6% spread.
  const skinMat = new THREE.MeshStandardMaterial({
    map: tex, roughness: 0.6, metalness: 0.0, side: THREE.DoubleSide,
    emissive: 0xffffff, emissiveMap: tex, emissiveIntensity: 0.35,
  });
  skinMat.envMapIntensity = 0.0;
  const skin = new THREE.Mesh(geo, skinMat);
  skin.castShadow = true;
  skin.receiveShadow = true;
  body.add(skin);

  // ---- wheels: the game's own, on the measured axle positions
  const wheels = [];
  const offsets = [
    { x: S.wheel.x, z: S.wheel.z, front: true }, { x: S.wheel.x, z: -S.wheel.z, front: true },
    { x: -S.wheel.x, z: S.wheel.z, front: false }, { x: -S.wheel.x, z: -S.wheel.z, front: false },
  ];
  for (const o of offsets) {
    const wl = makeWheel(S.wheel.r, S.wheel.w, M);
    wl.pivot.position.set(o.x, S.wheel.r, o.z);
    if (o.z < 0) wl.spin.rotation.y = Math.PI;
    body.add(wl.pivot);
    wheels.push({ ...wl, front: o.front });
  }

  return { root, tilt, body, wheels, tailMat: M.tail, headMat: M.head };
}

export { buildSupra };

/* ------------------------------------------------------------- GT-R body
   Generated from a CC BY 2.0 side photo of a Nissan GT-R R35 (Tony Hisgett,
   Wikimedia Commons), scaled to 4.70 m, the baked wheels cut out and the
   game's own wheels kept. Paint neutralised and lit by its own white term for
   the same reason as the Supra: the garage rim lights are blue.            */
function buildGtr(spec) {
  const M = materials(spec);
  const root = new THREE.Group();
  const tilt = new THREE.Group();
  const body = new THREE.Group();
  body.rotation.y = -Math.PI / 2;
  tilt.add(body);
  root.add(tilt);

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(GTR_MESH.positions, 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(GTR_MESH.normals, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(GTR_MESH.uvs, 2));
  geo.setIndex(new THREE.BufferAttribute(GTR_MESH.indices, 1));
  const tex = new THREE.TextureLoader().load('gtr-body.png');
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  // Same treatment as the Supra: no room reflection, and the paint lit mostly
  // by its own emissive term. The tint is slightly warm on purpose - it cancels
  // the garage's blue rim lights on a mid-grey body. Measured on the rendered
  // panels: R 141 / G 136 / B 142, a 4% spread.
  const skinMat = new THREE.MeshStandardMaterial({
    color: 0xffe8c8, map: tex, roughness: 0.45, metalness: 0.15, side: THREE.DoubleSide,
    emissive: 0xffffff, emissiveMap: tex, emissiveIntensity: 0.28,
  });
  skinMat.envMapIntensity = 0.1;
  const skin = new THREE.Mesh(geo, skinMat);
  skin.castShadow = true;
  skin.receiveShadow = true;
  body.add(skin);

  const wheels = [];
  const halfBase = spec.wheelbase / 2;
  const offsets = [
    { x: halfBase + 0.12, z: 0.8775, front: true },
    { x: halfBase + 0.12, z: -0.8775, front: true },
    { x: -halfBase + 0.02, z: 0.8775, front: false },
    { x: -halfBase + 0.02, z: -0.8775, front: false },
  ];
  for (const o of offsets) {
    const wl = makeWheel(spec.wheelR, 0.26, M);
    wl.pivot.position.set(o.x, spec.wheelR, o.z);
    if (o.z < 0) wl.spin.rotation.y = Math.PI;
    body.add(wl.pivot);
    wheels.push({ ...wl, front: o.front });
  }
  return { root, tilt, body, wheels, tailMat: M.tail, headMat: M.head };
}


function buildM3(spec) {
  const M = materials(spec);
  const root = new THREE.Group();
  const tilt = new THREE.Group();
  const body = new THREE.Group();
  body.rotation.y = -Math.PI / 2;
  tilt.add(body);
  root.add(tilt);

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(M3_MESH.positions, 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(M3_MESH.normals, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(M3_MESH.uvs, 2));
  geo.setIndex(new THREE.BufferAttribute(M3_MESH.indices, 1));
  const tex = new THREE.TextureLoader().load('m3-body.png');
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  // Same treatment as the GT-R: no room reflection, paint lit by its own
  // emissive term, warm tint to cancel the garage's blue rim lights.
  const skinMat = new THREE.MeshStandardMaterial({
    color: 0xffe8c8, map: tex, roughness: 0.45, metalness: 0.15, side: THREE.DoubleSide,
    emissive: 0xffffff, emissiveMap: tex, emissiveIntensity: 0.28,
  });
  skinMat.envMapIntensity = 0.1;
  const skin = new THREE.Mesh(geo, skinMat);
  skin.castShadow = true;
  skin.receiveShadow = true;
  body.add(skin);

  const wheels = [];
  const offsets = [
    { x: 1.47, z: 0.766, front: true },
    { x: 1.47, z: -0.766, front: true },
    { x: -1.382, z: 0.766, front: false },
    { x: -1.382, z: -0.766, front: false },
  ];
  for (const o of offsets) {
    const wl = makeWheel(spec.wheelR, 0.26, M);
    wl.pivot.position.set(o.x, spec.wheelR, o.z);
    if (o.z < 0) wl.spin.rotation.y = Math.PI;
    body.add(wl.pivot);
    wheels.push({ ...wl, front: o.front });
  }
  return { root, tilt, body, wheels, tailMat: M.tail, headMat: M.head };
}

export { buildGtr, buildM3 };
