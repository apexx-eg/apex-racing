// DUSTLINE - Phase 2 cockpit interiors, built to real GT-R R35 dimensions (metres).
// Car local frame: +z forward, +y up, +x is the passenger side (driver sits at +x).
// Reference numbers: roof 1.37, headliner 1.28, dash top 0.95, screen base 0.90,
// wheel 0.37 dia at 0.95 with a 25 deg rake, eye 1.15 and 0.60 behind the wheel centre,
// cabin 1.45 at the shoulders, screen 1.30 wide at the base and 1.10 at the header.
import * as THREE from './three.module.min.js';
import { INTERIOR_MESH } from './intermesh-cabin.js';

const SCHEME = {
  gtr:     { dash: 0x1c2027, accent: 0x8c0f1c, seat: 0x7d0f1a, stitch: 0x9c1f28, trim: 0x191d24 },
  supra:   { dash: 0x14171c, accent: 0x9b1420, seat: 0x8a1220, stitch: 0xa8242c, trim: 0x15181d },
  m3:      { dash: 0x161a20, accent: 0x1d4f7c, seat: 0x1b4a75, stitch: 0x2b6ea8, trim: 0x1a1f26 },
  gt3:     { dash: 0x15181c, accent: 0x8e1218, seat: 0x14171c, stitch: 0x9c1a22, trim: 0x181c22 },
  huracan: { dash: 0x101317, accent: 0x1a1d22, seat: 0x101317, stitch: 0x2a2f36, trim: 0x14181d },
};

function mat(color, rough = 0.75, metal = 0.05, extra = {}) {
  return new THREE.MeshStandardMaterial({ color, roughness: rough, metalness: metal, ...extra });
}


function grainTexture(size = 128, base = 34, spread = 16) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const x = c.getContext('2d');
  x.fillStyle = `rgb(${base},${base},${base + 3})`;
  x.fillRect(0, 0, size, size);
  const img = x.getImageData(0, 0, size, size);
  for (let i = 0; i < img.data.length; i += 4) {
    const n = (Math.random() - 0.5) * spread;
    img.data[i] += n; img.data[i + 1] += n; img.data[i + 2] += n;
  }
  x.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

function stitchTexture() {
  const c = document.createElement('canvas');
  c.width = 256; c.height = 32;
  const x = c.getContext('2d');
  x.fillStyle = '#1a1d23'; x.fillRect(0, 0, 256, 32);
  x.strokeStyle = '#b03a44'; x.lineWidth = 3; x.setLineDash([7, 5]);
  x.beginPath(); x.moveTo(0, 16); x.lineTo(256, 16); x.stroke();
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

const D = {
  eyeY: 1.15, wheelZ: 0.55, wheelY: 1.0, wheelR: 0.185, wheelTube: 0.015,
  headliner: 1.28, dashTop: 0.95, screenBase: 0.9, cabinHW: 0.725,
  screenHW: 0.65, headerHW: 0.55, screenTopZ: 0.72, screenBaseZ: 0.92,
};


// modelled interior (Summer Engine, free licence) - used for the GT-R when ?int=model
function modelledInterior() {
  const g = new THREE.Group();
  g.name = 'interior';
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(INTERIOR_MESH.positions, 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(INTERIOR_MESH.normals, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(INTERIOR_MESH.uvs, 2));
  geo.setIndex(new THREE.BufferAttribute(INTERIOR_MESH.indices, 1));
  const tex = new THREE.TextureLoader().load('gtr-cabin.png');
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.flipY = false;
  const m = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ map: tex, roughness: 0.8, metalness: 0.05, side: THREE.DoubleSide }));
  // Asset axes: X = length (front at -X), Y = up, Z = lateral (driver at -Z). The car's forward is +Z,
  // so a quarter turn puts the cabin's nose down +Z. 3.4 scales the asset's units to metres
  // (its cabin is 0.446 units wide, which becomes 1.45 m).
  const S = 3.4;
  m.scale.setScalar(S);
  m.rotation.y = Math.PI / 2;
  // NOTE: car.js re-positions this group to (0, 0, -0.55) after buildInterior returns, so the
  // placement lives on the mesh. These numbers put the wheel centre at car-local (-0.30, 0.95, 0.13)
  // and the cabin floor at 0.07, i.e. the wheel 0.35 m ahead of the eye and the dash top at 0.95.
  const q = (typeof location !== 'undefined' && location.search) ? new URLSearchParams(location.search) : null;
  const num = (k, d) => (q && q.has(k) ? parseFloat(q.get(k)) : d);
  m.position.set(num('px', 0.142), num('py', -0.07), num('pz', 0.04));
  // header trim: one thin dark bar along the top edge of the windscreen, in the model's own
  // coordinates (0.015 x 0.02 x 0.44 units = about 5 x 7 x 150 cm once scaled).
  const barMat = new THREE.MeshStandardMaterial({ color: 0x14171b, roughness: 0.92, metalness: 0.0, side: THREE.DoubleSide });
  const bar = new THREE.Mesh(new THREE.BoxGeometry(0.010, 0.007, 0.44), barMat);
  bar.position.set(-0.150, 0.380, 0);
  m.add(bar);
  g.add(m);
  g.userData.modelled = true;
  g.userData.eye = new THREE.Vector3(num('ex', -0.30), num('ey', 1.07), num('ez', -0.22));
  return g;
}
export function buildInterior(spec) {
  const id = (spec && spec.id) || 'gtr';
  if (id === 'gtr' && typeof location !== 'undefined' && /[?&]int=model/.test(location.search)) return modelledInterior();
  const c = SCHEME[id] || SCHEME.gtr;
  const g = new THREE.Group();
  g.name = 'interior';

  const dashMat = mat(c.dash, 0.78, 0.04);
  const grain = grainTexture();
  grain.repeat.set(6, 2);
  const padMat = mat(0x2b3138, 0.72, 0.02, { map: grain });
  const softMat = mat(0x22272e, 0.9, 0.0);
  const trimMat = mat(c.trim, 0.42, 0.3);
  const seatMat = mat(c.seat, 0.88, 0.0);
  const stitchMat = mat(c.stitch, 0.7, 0.0, { emissive: c.stitch, emissiveIntensity: 0.18 });
  const carbonMat = mat(0x15181c, 0.35, 0.45);
  const silverMat = mat(0x9aa1a9, 0.3, 0.8);
  const screenMat = new THREE.MeshStandardMaterial({ color: 0x0a1a2c, emissive: 0x1d6fd0, emissiveIntensity: 0.22, roughness: 0.28 });
  const dialMat = new THREE.MeshStandardMaterial({ color: 0x0b0e13, emissive: 0x2f7fd0, emissiveIntensity: 0.4, roughness: 0.35 });

  // ---- dashboard: 1.45 wide, top at 0.95, scuttle face at 0.90
  const dash = new THREE.Mesh(new THREE.BoxGeometry(D.cabinHW * 2, 0.3, 0.3), dashMat);
  dash.position.set(0, 0.72, 0.8);
  g.add(dash);
  const scuttleRise = new THREE.Mesh(new THREE.BoxGeometry(D.cabinHW * 2, 0.12, 0.16), dashMat);
  scuttleRise.position.set(0, 0.9, 0.9);
  scuttleRise.rotation.x = 0.32;
  g.add(scuttleRise);
  const dashFall = new THREE.Mesh(new THREE.BoxGeometry(D.cabinHW * 2, 0.1, 0.26), padMat);
  dashFall.position.set(0, 0.9, 0.7);
  dashFall.rotation.x = -0.18;
  g.add(dashFall);
  const dashFace = new THREE.Mesh(new THREE.BoxGeometry(D.cabinHW * 2, 0.22, 0.06), dashMat);
  dashFace.position.set(0, 0.76, 0.6);
  dashFace.rotation.x = 0.1;
  g.add(dashFace);
  const dashTop = new THREE.Mesh(new THREE.BoxGeometry(D.cabinHW * 2, 0.05, 0.34), padMat);
  dashTop.position.set(0, 0.89, 0.76);
  g.add(dashTop);
  const dashLip = new THREE.Mesh(new THREE.BoxGeometry(D.cabinHW * 2 - 0.02, 0.03, 0.06), padMat);
  dashLip.position.set(0, 0.885, 0.6);
  g.add(dashLip);
  const stitchTex = stitchTexture(); stitchTex.repeat.set(3, 1);
  const stitchLineMat = new THREE.MeshStandardMaterial({ map: stitchTex, roughness: 0.7, metalness: 0 });
  const stitch = new THREE.Mesh(new THREE.BoxGeometry(D.cabinHW * 2 - 0.1, 0.008, 0.012), stitchLineMat);
  stitch.position.set(0, 0.907, 0.68);
  g.add(stitch);

  // ---- binnacle hood and instrument cluster behind the wheel
  const binnacle = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.16, 0.16), dashMat);
  binnacle.position.set(0.3, 0.97, 0.63);
  g.add(binnacle);
  const binHood = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.03, 0.18), padMat);
  binHood.position.set(0.3, 1.06, 0.64);
  binHood.rotation.x = 0.08;
  g.add(binHood);
  for (const dx of [-0.095, 0.095]) {
    const dial = new THREE.Mesh(new THREE.CylinderGeometry(0.058, 0.058, 0.02, 22), dialMat);
    dial.rotation.x = Math.PI / 2;
    dial.position.set(0.3 + dx, 0.99, 0.58);
    g.add(dial);
    const needle = new THREE.Mesh(new THREE.BoxGeometry(0.006, 0.048, 0.004),
      new THREE.MeshStandardMaterial({ color: 0xd8232e, emissive: 0xd8232e, emissiveIntensity: 0.8, roughness: 0.4 }));
    needle.position.set(0.3 + dx, 1.0, 0.566);
    needle.rotation.z = dx > 0 ? -0.5 : 0.35;
    g.add(needle);
  }

  // ---- centre stack: screen, vents, tunnel
  const screen = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.17, 0.02), screenMat);
  screen.position.set(-0.02, 0.86, 0.62);
  g.add(screen);
  const stack = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.26, 0.1), trimMat);
  stack.position.set(-0.02, 0.72, 0.64);
  g.add(stack);
  for (const dy of [0.78, 0.74]) {
    const vent = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.02, 0.03), mat(0x0c0f13, 0.9, 0.0));
    vent.position.set(-0.02, dy, 0.6);
    g.add(vent);
  }

  // ---- knee panel and tunnel: fills the lower cabin instead of a dark corridor
  const knee = new THREE.Mesh(new THREE.BoxGeometry(D.cabinHW * 2 - 0.04, 0.4, 0.14), softMat);
  knee.position.set(0, 0.52, 0.66);
  knee.rotation.x = 0.16;
  g.add(knee);
  const tunnel = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.34, 1.15), trimMat);
  tunnel.position.set(0.02, 0.34, 0.18);
  g.add(tunnel);
  const shifter = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.026, 0.14, 10), mat(0x14181d, 0.4, 0.5));
  shifter.position.set(0.02, 0.56, 0.26);
  shifter.rotation.x = 0.12;
  g.add(shifter);
  const knob = new THREE.Mesh(new THREE.SphereGeometry(0.035, 12, 10), mat(0x101318, 0.35, 0.4));
  knob.position.set(0.02, 0.63, 0.24);
  g.add(knob);

  // ---- steering wheel: 370 mm, 30 mm rim, centre at 0.95, raked 25 degrees
  const wheel = new THREE.Group();
  const rim = new THREE.Mesh(new THREE.TorusGeometry(D.wheelR, D.wheelTube, 10, 28), mat(0x0e1116, 0.82, 0.04));
  wheel.add(rim);
  for (const a of [Math.PI, Math.PI * 0.75, Math.PI * 0.25]) {
    const spoke = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.026, 0.02), silverMat);
    spoke.position.set(Math.cos(a) * 0.08, Math.sin(a) * 0.08, 0);
    spoke.rotation.z = a;
    wheel.add(spoke);
  }
  const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, 0.03, 16), silverMat);
  hub.rotation.x = Math.PI / 2;
  wheel.add(hub);
  const marker = new THREE.Mesh(new THREE.BoxGeometry(0.035, 0.045, 0.01), stitchMat);
  marker.position.set(0, D.wheelR - 0.01, 0.004);
  wheel.add(marker);
  const col = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.055, 0.28, 12), softMat);
  col.rotation.x = Math.PI / 2 + 0.44;
  col.position.set(0.3, 0.9, 0.68);
  g.add(col);
  wheel.position.set(0.3, D.wheelY, D.wheelZ);
  wheel.rotation.x = -0.44;
  g.add(wheel);

  // ---- door cards, arm rests and stitching
  for (const sx of [-1, 1]) {
    const card = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.5, 1.3), softMat);
    card.position.set(sx * 0.7, 0.7, 0.05);
    g.add(card);
    const top = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.06, 1.25), padMat);
    top.position.set(sx * 0.69, 0.95, 0.05);
    g.add(top);
    const seam = new THREE.Mesh(new THREE.BoxGeometry(0.01, 0.008, 1.15), stitchMat);
    seam.position.set(sx * 0.665, 0.92, 0.05);
    g.add(seam);
    const arm = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.05, 0.5), trimMat);
    arm.position.set(sx * 0.68, 0.82, 0.1);
    g.add(arm);
    // A-pillar: from the scuttle corner up to the header corner
    const pillar = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.44, 0.08), softMat);
    pillar.position.set(sx * 0.6, 1.09, 0.82);
    pillar.rotation.x = -0.42;
    pillar.rotation.z = sx * 0.12;
    g.add(pillar);
  }

  // ---- header and headliner
  const header = new THREE.Mesh(new THREE.BoxGeometry(D.headerHW * 2, 0.05, 0.1), mat(0x0d1014, 0.92, 0.0));
  header.position.set(0, D.headliner, 0.72);
  g.add(header);
  const roof = new THREE.Mesh(
    new THREE.CylinderGeometry(2.6, 2.6, D.headerHW * 2 + 0.2, 16, 1, true, -0.24, 0.48),
    mat(0x1a1e24, 0.98, 0.0, { side: THREE.DoubleSide })
  );
  roof.rotation.z = Math.PI / 2;
  roof.position.set(0, D.headliner - 2.55, 0.42);
  g.add(roof);
  const rv = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.07, 0.04), mat(0x14171c, 0.8, 0.1));
  rv.position.set(0.1, 1.235, 0.68);
  g.add(rv);

  // ---- seats: behind the eye, red centre panels visible at the edges of the view
  for (const sx of [-1, 1]) {
    const base = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.12, 0.5), seatMat);
    base.position.set(sx * 0.36, 0.58, -0.5);
    g.add(base);
    const back = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.62, 0.13), seatMat);
    back.position.set(sx * 0.36, 0.92, -0.78);
    back.rotation.x = 0.14;
    g.add(back);
    const inset = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.44, 0.02), mat(c.accent, 0.9, 0.0));
    inset.position.set(sx * 0.36, 0.94, -0.71);
    inset.rotation.x = 0.14;
    g.add(inset);
  }

  // ---- bonnet: 0.95 at the scuttle, sloping away, so it reads from the driver's seat
  const paint = new THREE.MeshPhysicalMaterial({
    color: (spec && spec.paint) || 0x9aa3ad, metalness: 0.55, roughness: 0.28,
    clearcoat: 1.0, clearcoatRoughness: 0.08, envMapIntensity: 1.0,
  });
  const hood = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.05, 1.5), paint);
  hood.position.set(0, 0.955, 1.62);
  hood.rotation.x = -0.03;
  g.add(hood);
  const scuttle = new THREE.Mesh(new THREE.BoxGeometry(1.44, 0.04, 0.12), mat(0x0d1014, 0.9, 0.0));
  scuttle.position.set(0, 0.925, 0.92);
  g.add(scuttle);
  for (const sx of [-1, 1]) {
    const stalk = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.04, 0.14), mat(0x101318, 0.6, 0.3));
    stalk.position.set(sx * 0.86, 0.98, 0.86);
    g.add(stalk);
    const cap = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.09, 0.05), paint);
    cap.position.set(sx * 0.9, 1.0, 0.82);
    g.add(cap);
    const glassM = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.07, 0.01), mat(0x1a2733, 0.15, 0.7));
    glassM.position.set(sx * 0.9, 1.0, 0.79);
    g.add(glassM);
  }

  // ---- glazing: side glass darker than the windscreen
  for (const sx of [-1, 1]) {
    const side = new THREE.Mesh(new THREE.PlaneGeometry(1.0, 0.34),
      new THREE.MeshPhysicalMaterial({ color: 0x6c8598, metalness: 0, roughness: 0.1,
        transparent: true, opacity: 0.2, side: THREE.DoubleSide, depthWrite: false, envMapIntensity: 1.4 }));
    side.position.set(sx * 0.71, 1.11, 0.28);
    side.rotation.y = sx * Math.PI / 2;
    g.add(side);
  }
  const wsShape = new THREE.Shape();
  wsShape.moveTo(-D.screenHW, 0);
  wsShape.lineTo(D.screenHW, 0);
  wsShape.lineTo(D.headerHW, D.headliner - D.screenBase);
  wsShape.lineTo(-D.headerHW, D.headliner - D.screenBase);
  wsShape.closePath();
  const screenGlass = new THREE.Mesh(
    new THREE.ShapeGeometry(wsShape),
    new THREE.MeshPhysicalMaterial({
      color: 0xcfe4f0, metalness: 0.0, roughness: 0.05, transparent: true, opacity: 0.08,
      envMapIntensity: 1.6, clearcoat: 1.0, clearcoatRoughness: 0.05,
      side: THREE.DoubleSide, depthWrite: false,
    })
  );
  screenGlass.position.set(0, D.screenBase, D.screenBaseZ);
  screenGlass.rotation.x = -0.38;
  g.add(screenGlass);

  // ---- cabin lighting: one soft fill, one dim screen bounce
  const cabin = new THREE.PointLight(0xdfe9ff, 0.45, 2.2, 2);
  cabin.position.set(0.2, 1.0, 0.55);
  g.add(cabin);
  const glow = new THREE.PointLight(0x3f7fd8, 0.3, 1.1, 2);
  glow.position.set(0, 0.88, 0.62);
  g.add(glow);

  g.traverse((o) => { if (o.isMesh) { o.castShadow = false; o.receiveShadow = true; } });
  return g;
}
