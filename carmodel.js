// DUSTLINE - modelled cars: lofted body surfaces, real wheels, lights.
// Authored space: +X forward, +Y up, +Z right. The caller rotates the group.
import * as THREE from './three.module.min.js';

const TAU = Math.PI * 2;

/* ------------------------------------------------------------- loft system
   A body is a set of cross-sections along X. Each section is a closed loop of
   [z, y] points. Consecutive sections are stitched with quads; face winding is
   fixed up per quad so normals always point away from the section centre.    */

function bodySection(w, yTop, o = {}) {
  const yB = o.yB ?? 0.15;
  const h = Math.max(0.02, yTop - yB);
  const tuck = o.tuck ?? 0.9;
  const sh = o.shoulder ?? 0.62;
  const half = [
    [0, yB],
    [w * 0.52, yB - h * 0.02],
    [w * tuck * 0.97, yB + h * 0.04],
    [w * 0.985, yB + h * 0.22],
    [w, yB + h * 0.44],
    [w * 0.985, yB + h * sh],
    [w * 0.9, yB + h * 0.8],
    [w * 0.68, yB + h * 0.92],
    [w * 0.36, yB + h * 0.985],
    [0, yTop + (o.crown ?? 0.012)],
  ];
  const pts = half.slice();
  for (let i = half.length - 2; i >= 1; i--) pts.push([-half[i][0], half[i][1]]);
  return pts;
}

function cabinSection(w, yTop, yBase, bubble = 0) {
  const N = 8;
  const pts = [];
  for (let i = 0; i <= N; i++) {
    const a = (i / N) * Math.PI * 0.5;
    const z = Math.cos(a) * w;
    let y = yBase + (yTop - yBase) * Math.pow(Math.sin(a), 0.62);
    if (bubble) y += bubble * Math.exp(-Math.pow((Math.abs(z) - w * 0.5) / (w * 0.46), 2)) * Math.sin(a);
    pts.push([z, y]);
  }
  for (let i = N - 1; i >= 1; i--) pts.push([-pts[i][0], pts[i][1]]);
  pts.push([0, yBase - 0.03]);
  return pts;
}

// points along one side of a cabin section, from angle a0 to a1 (0 = beltline, pi/2 = roof)
function cabinArc(w, yTop, yBase, bubble, a0, a1, N = 6, sign = 1) {
  const pts = [];
  for (let i = 0; i <= N; i++) {
    const a = a0 + ((a1 - a0) * i) / N;
    const z = Math.cos(a) * w * sign;
    let y = yBase + (yTop - yBase) * Math.pow(Math.sin(a), 0.62);
    if (bubble) y += bubble * Math.exp(-Math.pow((Math.abs(Math.cos(a) * w) - w * 0.5) / (w * 0.46), 2)) * Math.sin(a);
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
      color: 0x060a10, metalness: 0.42, roughness: 0.045,
      transparent: true, opacity: 0.8, clearcoat: 1.0, envMapIntensity: 1.8,
      polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3,
    }),
    carbon: new THREE.MeshStandardMaterial({ color: 0x0e1116, roughness: 0.42, metalness: 0.4 }),
    chrome: new THREE.MeshStandardMaterial({ color: 0xc3ccd8, roughness: 0.18, metalness: 1.0 }),
    head: new THREE.MeshStandardMaterial({ color: 0xf2f7ff, emissive: 0xd6e6ff, emissiveIntensity: 3.0, roughness: 0.15 }),
    tail: new THREE.MeshStandardMaterial({ color: 0x3a0508, emissive: 0xff0f0f, emissiveIntensity: 1.1, roughness: 0.25 }),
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

  const rimR = r * 0.73;
  const barrel = new THREE.Mesh(new THREE.CylinderGeometry(rimR, rimR, width * 0.92, 28, 1, true), M.rim);
  barrel.rotation.x = Math.PI / 2;
  spin.add(barrel);
  for (const s of [-1, 1]) {
    const lip = new THREE.Mesh(new THREE.TorusGeometry(rimR, 0.014, 6, 28), M.chrome);
    lip.position.z = s * width * 0.44;
    spin.add(lip);
  }
  const disc = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.62, r * 0.62, 0.03, 24), M.disc);
  disc.rotation.x = Math.PI / 2;
  disc.position.z = -width * 0.04;
  spin.add(disc);
  const caliper = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.2, 0.055), M.caliper);
  caliper.position.set(-r * 0.36, r * 0.34, -width * 0.04);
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

function tubeAlong(pts, radius, mat, seg = 18) {
  const curve = new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(p[0], p[1], p[2])));
  return new THREE.Mesh(new THREE.TubeGeometry(curve, seg, radius, 5, false), mat);
}

/* ------------------------------------------------------------- the Supra
   Reference: GR Supra MK5. Long hood, short deck, cab set far back, double
   bubble roof, ducktail, deep front intakes, J headlights, wrap-around tail
   lights, flared arches, side vents, multi-spoke wheels with visible discs. */

const SUPRA = {
  body: [
    // x, half width, top of the body (hood / deck line)
    [2.19, 0.78, 0.575],
    [2.16, 0.855, 0.605],
    [2.1, 0.895, 0.638],
    [2.0, 0.92, 0.668],
    [1.85, 0.932, 0.694],
    [1.65, 0.938, 0.715],
    [1.4, 0.938, 0.738],
    [1.15, 0.93, 0.758],
    [0.9, 0.922, 0.758],
    [0.6, 0.918, 0.782],
    [0.3, 0.918, 0.796],
    [0.0, 0.922, 0.788],
    [-0.35, 0.93, 0.778],
    [-0.7, 0.94, 0.786],
    [-1.0, 0.95, 0.806],
    [-1.25, 0.952, 0.83],
    [-1.5, 0.945, 0.852],
    [-1.75, 0.93, 0.868],
    [-1.95, 0.905, 0.882],
    [-2.08, 0.865, 0.892],
    [-2.15, 0.8, 0.878],
    [-2.19, 0.72, 0.85],
  ],
  cabin: [
    [0.3, 0.895, 0.796],
    [0.06, 0.888, 0.9],
    [-0.16, 0.878, 1.01],
    [-0.36, 0.865, 1.12],
    [-0.54, 0.855, 1.2],
    [-0.7, 0.842, 1.255],
    [-0.86, 0.83, 1.283],
    [-1.02, 0.815, 1.29],
    [-1.16, 0.792, 1.272],
    [-1.3, 0.762, 1.225],
    [-1.42, 0.718, 1.15],
    [-1.53, 0.645, 1.05],
    [-1.62, 0.56, 0.95],
  ],
  bubble: 0.024,
  wheel: { x: 1.235, r: 0.345, w: 0.27, z: 0.845 },
  wheelbase: 2.47,
};

function bodyTopAt(body, x) {
  for (let i = 0; i < body.length - 1; i++) {
    const a = body[i], b = body[i + 1];
    if (x <= a[0] && x >= b[0]) {
      const t = (a[0] - x) / (a[0] - b[0]);
      return a[2] + (b[2] - a[2]) * t;
    }
  }
  return body[body.length - 1][2];
}

function bodyHalfWidthAt(body, x) {
  for (let i = 0; i < body.length - 1; i++) {
    const a = body[i], b = body[i + 1];
    if (x <= a[0] && x >= b[0]) {
      const t = (a[0] - x) / (a[0] - b[0]);
      return a[1] + (b[1] - a[1]) * t;
    }
  }
  return body[body.length - 1][1];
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
  const add = (mesh, cast = true) => { mesh.castShadow = cast; body.add(mesh); return mesh; };

  // ---- main body shell
  const bodySections = S.body.map(([x, w, yTop]) => ({
    x, pts: bodySection(w, yTop, { yB: 0.16, tuck: 0.9, shoulder: 0.6, crown: 0.008 }),
  }));
  const shell = add(new THREE.Mesh(loft(bodySections), M.paint));
  shell.receiveShadow = true;

  // ---- greenhouse: painted shell with glass set into the openings
  const cabinSections = S.cabin.map(([x, w, yTop]) => ({
    x, pts: cabinSection(w, yTop, bodyTopAt(S.body, x) - 0.03, S.bubble),
  }));
  const cabinShell = add(new THREE.Mesh(loft(cabinSections), M.paint));
  cabinShell.receiveShadow = true;

  const glassPanel = (sections) => {
    const m = new THREE.Mesh(ribbon(sections), M.glass);
    m.material.side = THREE.DoubleSide;
    m.renderOrder = 2;
    body.add(m);
  };
  const cabinAt = (x) => {
    const t = S.cabin;
    if (x >= t[0][0]) return t[0];
    for (let i = 0; i < t.length - 1; i++) {
      const a = t[i], b = t[i + 1];
      if (x <= a[0] && x >= b[0]) {
        const k = (a[0] - x) / (a[0] - b[0]);
        return [x, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k];
      }
    }
    return t[t.length - 1];
  };
  const panel = (x0, x1, a0, a1, sign, steps = 5, out = 1.012) => {
    const secs = [];
    for (let i = 0; i <= steps; i++) {
      const x = x0 + ((x1 - x0) * i) / steps;
      const [, w, yTop] = cabinAt(x);
      const [, w0, yTop0] = cabinAt(x);
      secs.push({ x, pts: cabinArc(w0 * out, yTop0 + 0.004, bodyTopAt(S.body, x) - 0.03, S.bubble, a0, a1, 5, sign) });
    }
    glassPanel(secs);
  };
  // windscreen
  panel(0.26, -0.34, 0.3, Math.PI - 0.3, 1, 5, 1.022);
  // rear screen
  panel(-1.08, -1.52, 0.34, Math.PI - 0.34, 1, 4, 1.022);
  // side windows
  panel(0.08, -1.02, 0.02, 0.86, 1, 5, 1.018);
  panel(0.08, -1.02, 0.02, 0.86, -1, 5, 1.018);

  // ---- simple cabin interior so the glass reads as a window, not a hole
  const cabinMat = new THREE.MeshStandardMaterial({ color: 0x1a1d23, roughness: 0.75, metalness: 0.2 });
  const dash = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.13, 1.32), cabinMat);
  dash.position.set(0.16, 0.82, 0);
  add(dash, false);
  for (const s of [-1, 1]) {
    const base = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.11, 0.42), cabinMat);
    base.position.set(-0.44, 0.66, s * 0.33);
    add(base, false);
    const back = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.52, 0.42), cabinMat);
    back.position.set(-0.7, 0.88, s * 0.33);
    back.rotation.z = 0.16;
    add(back, false);
  }
  const wheelRim = new THREE.Mesh(new THREE.TorusGeometry(0.15, 0.022, 5, 14), M.trim);
  wheelRim.position.set(-0.1, 0.9, 0.33);
  wheelRim.rotation.y = Math.PI / 2;
  wheelRim.rotation.x = 0.32;
  add(wheelRim, false);

  // ---- wheel arches: dark well behind each tyre, then a painted arch lip
  for (const sx of [S.wheel.x, -S.wheel.x]) {
    for (const sz of [1, -1]) {
      const well = new THREE.Mesh(new THREE.CircleGeometry(S.wheel.r + 0.022, 20), M.well);
      well.position.set(sx, S.wheel.r + 0.01, sz * (S.wheel.z - S.wheel.w * 0.5 - 0.02));
      well.rotation.y = sz > 0 ? 0 : Math.PI;
      body.add(well);
    }
  }

  // ---- front splitter, intakes, grille
  const splitter = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.045, 1.56), M.carbon);
  splitter.position.set(2.05, 0.095, 0);
  add(splitter);
  for (const s of [-1, 1]) {
    const canard = new THREE.Mesh(new THREE.BoxGeometry(0.19, 0.04, 0.22), M.carbon);
    canard.position.set(2.07, 0.15, s * 0.72);
    canard.rotation.z = -0.2;
    add(canard);
  }
  const grille = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.2, 0.92), M.trimGloss);
  grille.position.set(2.175, 0.3, 0);
  add(grille);
  const grilleInner = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.16, 0.84), M.carbon);
  grilleInner.position.set(2.2, 0.3, 0);
  add(grilleInner);
  for (const s of [-1, 1]) {
    const intake = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.16, 0.26), M.trimGloss);
    intake.position.set(2.13, 0.29, s * 0.63);
    intake.rotation.y = s * 0.2;
    add(intake);
    const blade = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.22, 0.045), M.carbon);
    blade.position.set(2.15, 0.33, s * 0.775);
    add(blade);
    // side vent behind the front arch
    const vent = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.17, 0.04), M.trimGloss);
    vent.position.set(0.97, 0.48, s * 0.905);
    vent.rotation.y = -s * 0.3;
    add(vent);
    // rocker blade
    const rocker = new THREE.Mesh(new THREE.BoxGeometry(1.86, 0.075, 0.08), M.carbon);
    rocker.position.set(0.12, 0.155, s * 0.855);
    add(rocker);
  }

  // ---- J headlights: bright blade across the fascia with a down-hook at the outer end
  for (const s of [-1, 1]) {
    const bar = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.085, 0.42), M.head);
    bar.position.set(2.203, 0.505, s * 0.46);
    bar.rotation.x = s * 0.06;
    add(bar, false);
    const hook = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.2, 0.085), M.head);
    hook.position.set(2.198, 0.44, s * 0.7);
    hook.rotation.x = s * 0.1;
    add(hook, false);
    const recess = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.13, 0.5), M.trimGloss);
    recess.position.set(2.19, 0.5, s * 0.47);
    add(recess, false);
  }

  // ---- tail: ducktail lip, wrap-around bars, rear panel, diffuser, exhausts
  const lip = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.028, 0.94), M.paint);
  lip.position.set(-2.07, 0.893, 0);
  lip.rotation.z = 0.2;
  add(lip);

  for (const s of [-1, 1]) {
    add(tubeAlong([
      [-2.18, 0.775, s * 0.1],
      [-2.2, 0.778, s * 0.32],
      [-2.2, 0.772, s * 0.54],
      [-2.18, 0.76, s * 0.71],
      [-2.13, 0.75, s * 0.83],
      [-2.05, 0.744, s * 0.872],
    ], 0.025, M.tail, 16));
    const corner = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.09, 0.1), M.trimGloss);
    corner.position.set(-2.2, 0.775, s * 0.18);
    add(corner);
  }
  const rearPanel = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.12, 1.05), M.trimGloss);
  rearPanel.position.set(-2.19, 0.66, 0);
  add(rearPanel);
  const diffuser = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.15, 1.26), M.carbon);
  diffuser.position.set(-2.06, 0.21, 0);
  add(diffuser);
  for (let i = -2; i <= 2; i++) {
    const fin = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.1, 0.028), M.trim);
    fin.position.set(-2.07, 0.2, i * 0.23);
    add(fin);
  }
  for (const s of [-1, 1]) {
    const ex = new THREE.Mesh(new THREE.CylinderGeometry(0.062, 0.062, 0.13, 12), M.chrome);
    ex.rotation.z = Math.PI / 2;
    ex.position.set(-2.19, 0.235, s * 0.34);
    add(ex);
    const inner = new THREE.Mesh(new THREE.CylinderGeometry(0.044, 0.044, 0.14, 10), M.trim);
    inner.rotation.z = Math.PI / 2;
    inner.position.set(-2.195, 0.235, s * 0.34);
    add(inner);
  }

  // ---- mirrors, handles, badge
  for (const s of [-1, 1]) {
    const arm = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.03, 0.15), M.trim);
    arm.position.set(0.14, 0.855, s * 0.9);
    add(arm);
    const cap = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.085, 0.2), M.trimGloss);
    cap.position.set(0.11, 0.895, s * 0.99);
    cap.rotation.y = s * 0.1;
    add(cap);
    const handle = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.032, 0.035), M.trimGloss);
    handle.position.set(-0.32, 0.795, s * 0.895);
    add(handle);
  }
  const badge = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.055, 0.13), M.chrome);
  badge.position.set(2.19, 0.41, 0);
  add(badge, false);

  // ---- wheels
  const wheels = [];
  const zf = S.wheel.z, xf = S.wheel.x;
  const offsets = [
    { x: xf, z: zf, front: true }, { x: xf, z: -zf, front: true },
    { x: -xf, z: zf, front: false }, { x: -xf, z: -zf, front: false },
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
