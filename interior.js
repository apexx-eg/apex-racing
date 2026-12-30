// DUSTLINE - Phase 2 cockpit interiors (low-poly, only shown in cockpit camera)
import * as THREE from './three.module.min.js';

const SCHEME = {
  gtr:     { dash: 0x171b22, accent: 0x8c0f1c, seat: 0x7d0f1a, stitch: 0x9c1f28, trim: 0x161a20 },
  supra:   { dash: 0x0d0f13, accent: 0x9b1420, seat: 0x8a1220, stitch: 0xa8242c, trim: 0x15181d },
  m3:      { dash: 0x0e1116, accent: 0x1d4f7c, seat: 0x1b4a75, stitch: 0x2b6ea8, trim: 0x1a1f26 },
  gt3:     { dash: 0x101216, accent: 0x8e1218, seat: 0x14171c, stitch: 0x9c1a22, trim: 0x181c22 },
  huracan: { dash: 0x0b0d10, accent: 0x1a1d22, seat: 0x101317, stitch: 0x2a2f36, trim: 0x14181d },
};

function mat(color, rough = 0.75, metal = 0.05, extra = {}) {
  return new THREE.MeshStandardMaterial({ color, roughness: rough, metalness: metal, ...extra });
}

export function buildInterior(spec) {
  const id = (spec && spec.id) || 'gtr';
  const c = SCHEME[id] || SCHEME.gtr;
  const g = new THREE.Group();
  g.name = 'interior';

  const dashMat = mat(c.dash, 0.82, 0.02);
  const padMat = mat(0x2a3038, 0.62, 0.04);          // soft-touch dash pad, a shade lighter
  const softMat = mat(0x22272e, 0.9, 0.0);           // matte cabin plastic
  const trimMat = mat(c.trim, 0.45, 0.35);
  const seatMat = mat(c.seat, 0.86, 0.0);
  const stitchMat = mat(c.stitch, 0.7, 0.0, { emissive: c.stitch, emissiveIntensity: 0.12 });
  const carbonMat = mat(0x14171b, 0.35, 0.45);
  const screenMat = new THREE.MeshStandardMaterial({ color: 0x081726, emissive: 0x1d6fd0, emissiveIntensity: 0.2, roughness: 0.3 });

  // dashboard: main body, top pad and a stitch line
  const dash = new THREE.Mesh(new THREE.BoxGeometry(1.52, 0.42, 0.46), dashMat);
  dash.position.set(0, 0.92, 0.86);
  g.add(dash);
  const dashTop = new THREE.Mesh(new THREE.BoxGeometry(1.52, 0.1, 0.32), padMat);
  dashTop.position.set(0, 0.95, 0.86);
  g.add(dashTop);
  const dashSlope = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.06, 0.34), padMat);
  dashSlope.position.set(0, 1.0, 0.66);
  dashSlope.rotation.x = 0.22;
  g.add(dashSlope);
  // binnacle hood over the gauges
  const hood2 = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.05, 0.16), padMat);
  hood2.position.set(0.3, 1.15, 0.63);
  hood2.rotation.x = 0.1;
  g.add(hood2);
  // knee panel closes the space under the dash so the cabin does not look open
  const knee = new THREE.Mesh(new THREE.BoxGeometry(1.48, 0.42, 0.12), softMat);
  knee.position.set(0, 0.62, 0.7);
  knee.rotation.x = 0.12;
  g.add(knee);
  const stitch = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.014, 0.02), stitchMat);
  stitch.position.set(0, 0.99, 0.72);
  g.add(stitch);

  // instrument binnacle with two round gauges
  const bin = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.2, 0.18), dashMat);
  bin.position.set(0.3, 1.07, 0.64);
  g.add(bin);
  for (const dx of [-0.1, 0.1]) {
    const gauge = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, 0.03, 18), screenMat);
    gauge.rotation.x = Math.PI / 2;
    gauge.position.set(0.3 + dx, 1.07, 0.59);
    g.add(gauge);
  }

  // centre stack: screen, vents, tunnel
  const screen = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.2, 0.03), screenMat);
  screen.position.set(0, 0.95, 0.58);
  g.add(screen);
  const stack = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.34, 0.12), trimMat);
  stack.position.set(0, 0.86, 0.58);
  g.add(stack);
  const tunnel = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.22, 0.9), carbonMat);
  tunnel.position.set(0, 0.55, 0.15);
  g.add(tunnel);
  const shifter = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.16, 0.07), mat(0x1a1d22, 0.4, 0.5));
  shifter.position.set(0, 0.7, 0.18);
  g.add(shifter);

  // steering wheel: rim, spokes, hub, top marker
  const wheel = new THREE.Group();
  const rim = new THREE.Mesh(new THREE.TorusGeometry(0.185, 0.021, 8, 22), mat(0x101216, 0.85, 0.02));
  wheel.add(rim);
  for (const a of [0, Math.PI, -Math.PI / 2]) {
    const spoke = new THREE.Mesh(new THREE.BoxGeometry(0.17, 0.028, 0.022), mat(0x7d848c, 0.35, 0.7));
    spoke.position.set(Math.cos(a) * 0.08, Math.sin(a) * 0.08, 0);
    spoke.rotation.z = a;
    wheel.add(spoke);
  }
  const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.035, 14), mat(0x9aa1a9, 0.32, 0.75));
  hub.rotation.x = Math.PI / 2;
  wheel.add(hub);
  const marker = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.05, 0.012), stitchMat);
  marker.position.set(0, 0.19, 0.004);
  wheel.add(marker);
  wheel.position.set(0.3, 1.0, 0.5);
  wheel.rotation.x = -0.35;
  g.add(wheel);

  // door tops either side, A-pillars, roof header
  for (const sx of [-1, 1]) {
    const door = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.16, 1.5), dashMat);
    door.position.set(sx * 0.78, 0.98, 0.02);
    g.add(door);
    const doorIn = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.1, 1.2), stitchMat);
    doorIn.position.set(sx * 0.74, 0.9, 0.02);
    g.add(doorIn);
    const card = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.52, 1.34), mat(c.trim, 0.92, 0.0));
    card.position.set(sx * 0.79, 0.68, 0.0);
    g.add(card);
    const pillar = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.86, 0.1), softMat);
    pillar.position.set(sx * 0.66, 1.2, 0.86);
    pillar.rotation.x = -0.45;
    g.add(pillar);
  }
  const header = new THREE.Mesh(new THREE.BoxGeometry(1.34, 0.05, 0.09), mat(0x080a0d, 0.95, 0.0));
  header.position.set(0, 1.52, 0.82);
  g.add(header);
  const roof = new THREE.Mesh(new THREE.BoxGeometry(1.46, 0.03, 0.52), mat(0x101318, 0.96, 0.0));
  roof.position.set(0, 1.53, 0.08);
  roof.rotation.x = 0.04;
  g.add(roof);
  // rear-view mirror hanging off the header
  const rv = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.08, 0.05), mat(0x14171c, 0.8, 0.1));
  rv.position.set(0.16, 1.42, 0.78);
  g.add(rv);

  // seats (visible at the edges from the driving seat)
  for (const sx of [-1, 1]) {
    const base = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.14, 0.5), seatMat);
    base.position.set(sx * 0.36, 0.66, -0.95);
    g.add(base);
    const back = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.62, 0.14), seatMat);
    back.position.set(sx * 0.36, 0.96, -1.22);
    back.rotation.x = 0.12;
    g.add(back);
  }

  // bonnet and mirrors: the exterior shell is hidden in cockpit view, so the
  // car needs a foreground of its own or the view reads as a floating camera
  const paint = new THREE.MeshPhysicalMaterial({
    color: (spec && spec.paint) || 0x9aa3ad, metalness: 0.55, roughness: 0.28,
    clearcoat: 1.0, clearcoatRoughness: 0.08, envMapIntensity: 1.0,
  });
  const hood = new THREE.Mesh(new THREE.BoxGeometry(1.62, 0.06, 1.42), paint);
  hood.position.set(0, 1.0, 1.6);
  hood.rotation.x = 0.045;
  g.add(hood);
  const hoodEdge = new THREE.Mesh(new THREE.BoxGeometry(1.66, 0.05, 0.1), mat(0x0c0e12, 0.6, 0.3));
  hoodEdge.position.set(0, 0.99, 0.97);
  g.add(hoodEdge);
  for (const sx of [-1, 1]) {
    const stalk = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.05, 0.16), mat(0x101318, 0.6, 0.3));
    stalk.position.set(sx * 0.86, 0.98, 0.86);
    g.add(stalk);
    const cap = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.1, 0.06), paint);
    cap.position.set(sx * 0.9, 1.0, 0.82);
    g.add(cap);
    const glassM = new THREE.Mesh(new THREE.BoxGeometry(0.17, 0.08, 0.012), new THREE.MeshStandardMaterial({ color: 0x1a2733, metalness: 0.7, roughness: 0.15, envMapIntensity: 1.2 }));
    glassM.position.set(sx * 0.9, 1.0, 0.79);
    g.add(glassM);
  }

  for (const sx of [-1, 1]) {
    const side = new THREE.Mesh(new THREE.PlaneGeometry(1.05, 0.42),
      new THREE.MeshPhysicalMaterial({ color: 0x6c8598, metalness: 0, roughness: 0.1,
        transparent: true, opacity: 0.22, side: THREE.DoubleSide, depthWrite: false, envMapIntensity: 1.4 }));
    side.position.set(sx * 0.8, 1.2, 0.28);
    side.rotation.y = sx * Math.PI / 2;
    g.add(side);
  }

  // cockpit windscreen: the body's glass is painted into the texture, so the
  // cockpit view gets its own lightly tinted, reflective screen
  const wsShape = new THREE.Shape();
  wsShape.moveTo(-0.68, 0); wsShape.lineTo(0.68, 0); wsShape.lineTo(0.56, 0.6); wsShape.lineTo(-0.56, 0.6); wsShape.closePath();
  const screenGlass = new THREE.Mesh(
    new THREE.ShapeGeometry(wsShape),
    new THREE.MeshPhysicalMaterial({
      color: 0xcfe4f0, metalness: 0.0, roughness: 0.05, transparent: true, opacity: 0.09,
      envMapIntensity: 1.6, clearcoat: 1.0, clearcoatRoughness: 0.05,
      side: THREE.DoubleSide, depthWrite: false,
    })
  );
  screenGlass.position.set(0, 1.04, 0.94);
  screenGlass.rotation.x = -0.42;
  g.add(screenGlass);

  // cabin fill so the dash reads from the driver's seat
  const cabin = new THREE.PointLight(0xdfe9ff, 0.85, 2.4, 2);
  cabin.position.set(0.2, 1.2, 0.3);
  g.add(cabin);
  const glow = new THREE.PointLight(0x3f7fd8, 0.25, 1.4, 2);
  glow.position.set(0, 0.95, 0.5);
  g.add(glow);

  g.traverse((o) => { if (o.isMesh) { o.castShadow = false; o.receiveShadow = true; } });
  return g;
}
