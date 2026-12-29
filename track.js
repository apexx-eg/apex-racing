// APEX RACING - track geometry (pure math, no DOM)
import * as THREE from './three.module.min.js';

export const ROAD_WIDTH = 13.0;      // asphalt width in metres
export const KERB_WIDTH = 1.35;      // kerb strip outside the asphalt
export const RUNOFF = 4.6;           // grass between kerb and wall
export const WALL_OFFSET = ROAD_WIDTH / 2 + KERB_WIDTH + RUNOFF;

// Closed circuit control points (x, z). Start/finish is at index 0.
export const TRACK_POINTS = [
  [0, 0],
  [95, 0],
  [170, 4],
  [232, 24],
  [268, 72],
  [272, 128],
  [246, 176],
  [196, 200],
  [140, 194],
  [104, 160],
  [96, 116],
  [64, 92],
  [16, 96],
  [-26, 122],
  [-78, 148],
  [-142, 156],
  [-196, 130],
  [-214, 84],
  [-198, 36],
  [-152, 6],
  [-96, -6],
  [-42, -10],
];

export function createTrack() {
  const pts = TRACK_POINTS.map(([x, z]) => new THREE.Vector3(x, 0, z));
  const curve = new THREE.CatmullRomCurve3(pts, true, 'centripetal', 0.5);

  const N = 1600;
  const positions = curve.getSpacedPoints(N); // N+1, last ~= first
  positions.pop();                            // keep N unique samples

  const tangents = [];
  const rights = [];
  const lengths = [0];
  const up = new THREE.Vector3(0, 1, 0);
  for (let i = 0; i < N; i++) {
    const a = positions[(i - 1 + N) % N];
    const b = positions[(i + 1) % N];
    const t = new THREE.Vector3().subVectors(b, a).normalize();
    tangents.push(t);
    rights.push(new THREE.Vector3().crossVectors(up, t).normalize());
  }
  for (let i = 1; i <= N; i++) {
    const d = positions[i % N].distanceTo(positions[i - 1]);
    lengths.push(lengths[i - 1] + d);
  }
  const totalLength = lengths[N];

  // curvature (1/radius) per sample
  const curvature = new Float32Array(N);
  for (let i = 0; i < N; i++) {
    const a = tangents[(i - 2 + N) % N];
    const b = tangents[(i + 2) % N];
    const ang = Math.acos(THREE.MathUtils.clamp(a.dot(b), -1, 1));
    const ds = (lengths[(i + 2) % N > i ? i + 2 : i + 2] - lengths[(i - 2 + N) % N]) || 1;
    const span = Math.abs(ds) > 1e-3 ? Math.abs(ds) : 4 * (totalLength / N);
    curvature[i] = ang / span;
  }
  // smooth curvature a little so kerbs do not flicker
  const cs = new Float32Array(N);
  for (let i = 0; i < N; i++) {
    let sum = 0;
    for (let k = -6; k <= 6; k++) sum += curvature[(i + k + N) % N];
    cs[i] = sum / 13;
  }

  const kerb = new Uint8Array(N);
  for (let i = 0; i < N; i++) kerb[i] = cs[i] > 1 / 85 ? 1 : 0;
  // close small gaps / open small kerb islands
  for (let i = 0; i < N; i++) {
    if (kerb[i]) {
      let open = true;
      for (let k = -10; k <= 10; k++) if (!kerb[(i + k + N) % N]) { open = false; break; }
      if (!open) {
        let run = 0;
        for (let k = -14; k <= 14; k++) run += kerb[(i + k + N) % N];
        if (run < 6) kerb[i] = 0;
      }
    }
  }

  const sample = (i) => ({
    index: (i + N) % N,
    position: positions[(i + N) % N],
    tangent: tangents[(i + N) % N],
    right: rights[(i + N) % N],
  });

  // nearest sample index to a world position, searching a window around a hint
  function project(pos, hint) {
    let bestI = 0;
    let bestD = Infinity;
    if (hint === undefined || hint === null) {
      for (let i = 0; i < N; i += 2) {
        const d = positions[i].distanceToSquared(pos);
        if (d < bestD) { bestD = d; bestI = i; }
      }
      hint = bestI;
    }
    const W = 60;
    for (let k = -W; k <= W; k++) {
      const i = (hint + k + N) % N;
      const d = positions[i].distanceToSquared(pos);
      if (d < bestD) { bestD = d; bestI = i; }
    }
    // refine against the two adjacent segments for a smooth s
    const i = bestI;
    const p = positions[i];
    const t = tangents[i];
    const r = rights[i];
    const rel = new THREE.Vector3().subVectors(pos, p);
    const along = rel.dot(t);
    const lateral = rel.dot(r);
    return { index: i, s: i / N, along, lateral, tangent: t, right: r, position: p };
  }

  return {
    curve, N, positions, tangents, rights, lengths, totalLength, curvature: cs, kerb,
    sample, project,
    sampleAtS(s) {
      const i = Math.round(((s % 1) + 1) % 1 * N) % N;
      return sample(i);
    },
  };
}
