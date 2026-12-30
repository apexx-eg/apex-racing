// DUSTLINE - world: renderer, sky, lighting, circuit, scenery, post FX
import * as THREE from './three.module.min.js';
import { createTrack, ROAD_WIDTH, KERB_WIDTH, WALL_OFFSET } from './track.js';

const IS_MOBILE = /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent);

/* ---------------------------------------------------------------- textures */

function canvasTex(w, h, draw, opts = {}) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const ctx = c.getContext('2d');
  draw(ctx, w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = opts.aniso || 8;
  return t;
}

function noise(ctx, w, h, amount, alpha) {
  const img = ctx.getImageData(0, 0, w, h);
  const d = img.data;
  for (let i = 0; i < d.length; i += 4) {
    const n = (Math.random() - 0.5) * amount;
    d[i] = Math.max(0, Math.min(255, d[i] + n));
    d[i + 1] = Math.max(0, Math.min(255, d[i + 1] + n));
    d[i + 2] = Math.max(0, Math.min(255, d[i + 2] + n));
  }
  ctx.putImageData(img, 0, 0);
  if (alpha) {
    ctx.globalAlpha = alpha;
    ctx.globalAlpha = 1;
  }
}

function asphaltTexture() {
  return canvasTex(512, 512, (ctx, w, h) => {
    ctx.fillStyle = '#34373d';
    ctx.fillRect(0, 0, w, h);
    for (let i = 0; i < 900; i++) {
      const g = 20 + Math.random() * 40;
      ctx.fillStyle = `rgba(${g},${g},${g + 4},${0.10 + Math.random() * 0.25})`;
      const r = 6 + Math.random() * 46;
      ctx.beginPath();
      ctx.arc(Math.random() * w, Math.random() * h, r, 0, Math.PI * 2);
      ctx.fill();
    }
    noise(ctx, w, h, 26);
    for (let i = 0; i < 1400; i++) {
      const g = 70 + Math.random() * 90;
      ctx.fillStyle = `rgba(${g},${g},${g},${0.10 + Math.random() * 0.35})`;
      ctx.fillRect(Math.random() * w, Math.random() * h, 1.4, 1.4);
    }
    // faint tar seams
    ctx.strokeStyle = 'rgba(12,12,14,0.35)';
    ctx.lineWidth = 2;
    for (let i = 0; i < 3; i++) {
      ctx.beginPath();
      const y = Math.random() * h;
      ctx.moveTo(0, y);
      ctx.bezierCurveTo(w * 0.3, y + 30, w * 0.6, y - 25, w, y + 8);
      ctx.stroke();
    }
  });
}

function grassTexture() {
  return canvasTex(512, 512, (ctx, w, h) => {
    ctx.fillStyle = '#3a5c2c';
    ctx.fillRect(0, 0, w, h);
    for (let i = 0; i < 2200; i++) {
      const r = 60 + Math.random() * 40;
      const g = 80 + Math.random() * 55;
      const b = 40 + Math.random() * 30;
      ctx.fillStyle = `rgba(${r},${g},${b},${0.12 + Math.random() * 0.3})`;
      ctx.beginPath();
      ctx.arc(Math.random() * w, Math.random() * h, 3 + Math.random() * 22, 0, Math.PI * 2);
      ctx.fill();
    }
    noise(ctx, w, h, 22);
  });
}

function kerbTexture() {
  return canvasTex(128, 64, (ctx, w, h) => {
    ctx.fillStyle = '#e9e9e9';
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#cf1b28';
    ctx.fillRect(0, 0, w / 2, h);
    noise(ctx, w, h, 14);
  });
}

function wallTexture() {
  return canvasTex(512, 128, (ctx, w, h) => {
    ctx.fillStyle = '#dfe3e8';
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#c8102e';
    ctx.fillRect(0, 0, w, h * 0.22);
    ctx.fillStyle = '#0b0f18';
    ctx.fillRect(0, h * 0.22, w, h * 0.06);
    ctx.font = `bold ${Math.floor(h * 0.34)}px Arial, Helvetica, sans-serif`;
    ctx.fillStyle = '#12161f';
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'center';
    ctx.fillText('DUSTLINE', w / 2, h * 0.62);
    noise(ctx, w, h, 12);
  });
}

function checkerTexture() {
  return canvasTex(256, 64, (ctx, w, h) => {
    const cols = 16, rows = 4;
    const cw = w / cols, ch = h / rows;
    for (let y = 0; y < rows; y++) {
      for (let x = 0; x < cols; x++) {
        ctx.fillStyle = (x + y) % 2 ? '#101014' : '#f4f4f4';
        ctx.fillRect(x * cw, y * ch, cw, ch);
      }
    }
  });
}

function bannerTexture(text, sub) {
  return canvasTex(1024, 256, (ctx, w, h) => {
    const grd = ctx.createLinearGradient(0, 0, 0, h);
    grd.addColorStop(0, '#111726');
    grd.addColorStop(1, '#070a12');
    ctx.fillStyle = grd;
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = '#2f6df6';
    ctx.lineWidth = 8;
    ctx.strokeRect(10, 10, w - 20, h - 20);
    ctx.fillStyle = '#ffffff';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = 'bold 120px Arial, Helvetica, sans-serif';
    ctx.fillText(text, w / 2, h * 0.44);
    if (sub) {
      ctx.fillStyle = '#7fa8ff';
      ctx.font = 'bold 44px Arial, Helvetica, sans-serif';
      ctx.fillText(sub, w / 2, h * 0.78);
    }
  });
}

function adTexture(text, bg, fg) {
  return canvasTex(512, 128, (ctx, w, h) => {
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = fg;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = 'bold 58px Arial, Helvetica, sans-serif';
    ctx.fillText(text, w / 2, h / 2);
    ctx.strokeStyle = fg;
    ctx.globalAlpha = 0.25;
    ctx.lineWidth = 6;
    ctx.strokeRect(8, 8, w - 16, h - 16);
    ctx.globalAlpha = 1;
  });
}

function crowdTexture() {
  return canvasTex(256, 128, (ctx, w, h) => {
    ctx.fillStyle = '#1a1f2b';
    ctx.fillRect(0, 0, w, h);
    const cols = ['#e8e8e8', '#d8412f', '#3b6fd4', '#e0c341', '#8d939e', '#b8452f'];
    for (let i = 0; i < 900; i++) {
      ctx.fillStyle = cols[(Math.random() * cols.length) | 0];
      ctx.globalAlpha = 0.5 + Math.random() * 0.5;
      ctx.fillRect(Math.random() * w, Math.random() * h, 3, 4);
    }
    ctx.globalAlpha = 1;
  });
}

/* ------------------------------------------------------------------- sky */

const SKY_VERT = `
varying vec3 vWorld;
void main() {
  vWorld = (modelMatrix * vec4(position, 1.0)).xyz;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;

const SKY_FRAG = `
varying vec3 vWorld;
uniform vec3 sunDir;
uniform vec3 topColor;
uniform vec3 horizonColor;
uniform vec3 sunColor;
uniform float sunPower;
void main() {
  vec3 dir = normalize(vWorld);
  float up = clamp(dir.y, 0.0, 1.0);
  float t = pow(up, 0.55);
  vec3 col = mix(horizonColor, topColor, t);
  float sd = max(dot(dir, normalize(sunDir)), 0.0);
  col += sunColor * pow(sd, sunPower) * 1.6;
  col += sunColor * pow(sd, 9.0) * 0.30;
  col = mix(col, horizonColor * 1.04, pow(1.0 - up, 7.0) * 0.7);
  if (dir.y < 0.0) col = mix(horizonColor, vec3(0.05, 0.06, 0.07), clamp(-dir.y * 3.0, 0.0, 1.0));
  gl_FragColor = vec4(col, 1.0);
}`;

/* --------------------------------------------------------------- post FX */

const POST_VERT = `
varying vec2 vUv;
void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`;

const POST_FRAG = `
varying vec2 vUv;
uniform sampler2D tDiffuse;
uniform vec2 res;
uniform float blur;
uniform float vignette;
uniform float grain;
uniform float aberration;
uniform float exposure;
uniform float flash;
uniform sampler2D tBloom;
uniform float bloom;

vec3 aces(vec3 x) {
  const float a = 2.51, b = 0.03, c = 2.43, d = 0.59, e = 0.14;
  return clamp((x * (a * x + b)) / (x * (c * x + d) + e), 0.0, 1.0);
}
vec3 toSRGB(vec3 c) { return pow(clamp(c, 0.0, 1.0), vec3(1.0 / 2.2)); }

void main() {
  vec2 uv = vUv;
  vec2 dir = uv - vec2(0.5);
  float dist = length(dir);
  vec3 col = vec3(0.0);
  float total = 0.0;
  const int TAPS = 7;
  float b = blur * smoothstep(0.05, 0.75, dist);
  for (int i = 0; i < TAPS; i++) {
    float f = float(i) / float(TAPS - 1);
    vec2 off = dir * b * f * 0.45;
    float w = 1.0 - f * 0.55;
    vec2 ca = off * aberration * 2.2;
    col.r += texture2D(tDiffuse, uv - off - ca).r * w;
    col.g += texture2D(tDiffuse, uv - off).g * w;
    col.b += texture2D(tDiffuse, uv - off + ca).b * w;
    total += w;
  }
  col /= total;
  col *= exposure;
  col += texture2D(tBloom, vUv).rgb * bloom;
  col = aces(col);
  col = toSRGB(col);
  col = mix(col, vec3(1.0), flash * 0.85);
  float v = smoothstep(0.35, 1.15, dist * 1.35);
  col *= 1.0 - vignette * v;
  float g = fract(sin(dot(uv * res, vec2(12.9898, 78.233))) * 43758.5453);
  col += (g - 0.5) * grain;
  gl_FragColor = vec4(col, 1.0);
}`;


/* ------------------------------------------------------------- bloom pass */

const BRIGHT_FRAG = `
varying vec2 vUv;
uniform sampler2D tDiffuse;
uniform float threshold;
uniform float knee;
void main() {
  vec3 c = texture2D(tDiffuse, vUv).rgb;
  float l = max(c.r, max(c.g, c.b));
  float w = smoothstep(threshold, threshold + knee, l);
  gl_FragColor = vec4(c * w, 1.0);
}`;

const BLUR_FRAG = `
varying vec2 vUv;
uniform sampler2D tDiffuse;
uniform vec2 dir;
void main() {
  vec3 s = texture2D(tDiffuse, vUv).rgb * 0.227027;
  s += texture2D(tDiffuse, vUv + dir * 1.3846).rgb * 0.316216;
  s += texture2D(tDiffuse, vUv - dir * 1.3846).rgb * 0.316216;
  s += texture2D(tDiffuse, vUv + dir * 3.2308).rgb * 0.070270;
  s += texture2D(tDiffuse, vUv - dir * 3.2308).rgb * 0.070270;
  gl_FragColor = vec4(s, 1.0);
}`;

export class World {
  constructor(canvas) {
    this.renderer = new THREE.WebGLRenderer({
      canvas, antialias: false, powerPreference: 'high-performance', stencil: false,
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, IS_MOBILE ? 1.6 : 2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.NoToneMapping;
    this.renderer.outputColorSpace = THREE.LinearSRGBColorSpace;

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(64, 1, 0.35, 3200);
    this.camera.position.set(0, 3, -10);

    this.track = createTrack();
    this.aniso = Math.min(8, this.renderer.capabilities.getMaxAnisotropy());

    // late-afternoon sun
    this.sunDir = new THREE.Vector3(-0.45, 0.42, 0.79).normalize();
    this.horizon = new THREE.Color(0xa8bdd8).multiplyScalar(0.9);
    this.zenith = new THREE.Color(0x1d4b93);
    this.sunColor = new THREE.Color(0xffe6bd);

    this.buildSky();
    this.buildLights();
    this.buildTrackMeshes();
    this.buildScenery();
    this.buildPost();
    this.flash = 0;
  }

  buildSky() {
    const geo = new THREE.SphereGeometry(2400, 32, 20);
    this.skyMat = new THREE.ShaderMaterial({
      vertexShader: SKY_VERT,
      fragmentShader: SKY_FRAG,
      side: THREE.BackSide,
      depthWrite: false,
      uniforms: {
        sunDir: { value: this.sunDir },
        topColor: { value: this.zenith },
        horizonColor: { value: this.horizon },
        sunColor: { value: this.sunColor },
        sunPower: { value: 900 },
      },
    });
    this.sky = new THREE.Mesh(geo, this.skyMat);
    this.sky.frustumCulled = false;
    this.scene.add(this.sky);

    this.scene.fog = new THREE.Fog(this.horizon.clone().multiplyScalar(0.9).getHex(), 260, 1500);

    // environment map from the sky for reflections on paint and glass
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    pmrem.compileEquirectangularShader();
    const envScene = new THREE.Scene();
    const envSky = new THREE.Mesh(new THREE.SphereGeometry(100, 24, 16), this.skyMat.clone());
    envSky.material.uniforms = this.skyMat.uniforms;
    envScene.add(envSky);
    const rt = pmrem.fromScene(envScene, 0.02);
    this.scene.environment = rt.texture;
    this.scene.environmentIntensity = 0.95;
    pmrem.dispose();
  }

  buildLights() {
    const sun = new THREE.DirectionalLight(0xfff1d6, 3.35);
    sun.position.copy(this.sunDir).multiplyScalar(160);
    sun.castShadow = true;
    const sm = IS_MOBILE ? 1536 : 4096;
    sun.shadow.mapSize.set(sm, sm);
    sun.shadow.camera.near = 1;
    sun.shadow.camera.far = 420;
    const s = 46;
    sun.shadow.camera.left = -s;
    sun.shadow.camera.right = s;
    sun.shadow.camera.top = s;
    sun.shadow.camera.bottom = -s;
    sun.shadow.bias = -0.0006;
    sun.shadow.normalBias = 0.035;
    sun.shadow.radius = 2.2;
    this.scene.add(sun);
    this.scene.add(sun.target);
    this.sun = sun;

    const hemi = new THREE.HemisphereLight(0x9dc4ff, 0x3a4030, 0.62);
    this.scene.add(hemi);

    const fill = new THREE.DirectionalLight(0x88aaff, 0.35);
    fill.position.set(this.sunDir.x * -80, 40, this.sunDir.z * -80);
    this.scene.add(fill);
  }

  /* ---------------------------------------------------------- the circuit */

  buildTrackMeshes() {
    const t = this.track;
    const N = t.N;
    const hw = ROAD_WIDTH / 2;
    const group = new THREE.Group();

    const asphalt = asphaltTexture();
    asphalt.anisotropy = this.aniso;
    const grass = grassTexture();
    grass.anisotropy = this.aniso;
    const kerbTex = kerbTexture();
    kerbTex.anisotropy = this.aniso;
    const wallTex = wallTexture();
    wallTex.anisotropy = this.aniso;

    // ---- asphalt ribbon
    {
      const pos = [], uv = [], idx = [];
      for (let i = 0; i <= N; i++) {
        const k = i % N;
        const p = t.positions[k], r = t.rights[k];
        const v = t.lengths[i] / 7.0;
        pos.push(p.x - r.x * hw, 0, p.z - r.z * hw);
        pos.push(p.x + r.x * hw, 0, p.z + r.z * hw);
        uv.push(0, v, 2.0, v);
      }
      for (let i = 0; i < N; i++) {
        const a = i * 2, b = a + 1, c = a + 2, d = a + 3;
        idx.push(a, c, b, b, c, d);
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
      g.setIndex(idx);
      g.computeVertexNormals();
      const m = new THREE.MeshStandardMaterial({ map: asphalt, roughness: 0.92, metalness: 0.02, color: 0xffffff });
      const mesh = new THREE.Mesh(g, m);
      mesh.receiveShadow = true;
      group.add(mesh);
    }

    // ---- kerbs on both sides where the track bends
    {
      const buildSide = (sign) => {
        const pos = [], uv = [], idx = [];
        let count = 0;
        const push = (i, offset) => {
          const k = i % N;
          const p = t.positions[k], r = t.rights[k];
          pos.push(p.x + r.x * offset * sign, 0.055, p.z + r.z * offset * sign);
          uv.push(t.lengths[i] / (KERB_WIDTH * 2), sign > 0 ? 0 : 1);
        };
        for (let i = 0; i < N; i++) {
          if (!t.kerb[i] || !t.kerb[(i + 1) % N]) continue;
          push(i, hw); push(i, hw + KERB_WIDTH);
          push(i + 1, hw); push(i + 1, hw + KERB_WIDTH);
          const a = count * 4;
          idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
          count++;
        }
        if (!count) return;
        const g = new THREE.BufferGeometry();
        g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
        g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
        g.setIndex(idx);
        g.computeVertexNormals();
        const m = new THREE.MeshStandardMaterial({ map: kerbTex, roughness: 0.75, metalness: 0.0 });
        const mesh = new THREE.Mesh(g, m);
        mesh.receiveShadow = true;
        group.add(mesh);
      };
      buildSide(1);
      buildSide(-1);
    }

    // ---- barriers: vertical ribbon plus a top rail
    {
      const buildWall = (sign) => {
        const pos = [], uv = [], idx = [];
        for (let i = 0; i <= N; i++) {
          const k = i % N;
          const p = t.positions[k], r = t.rights[k];
          const x = p.x + r.x * WALL_OFFSET * sign;
          const z = p.z + r.z * WALL_OFFSET * sign;
          const u = t.lengths[i] / 8.0;
          pos.push(x, 0, z, x, 1.05, z);
          uv.push(u, 0, u, 1);
        }
        for (let i = 0; i < N; i++) {
          const a = i * 2, b = a + 1, c = a + 2, d = a + 3;
          if (sign > 0) idx.push(a, c, b, b, c, d);
          else idx.push(a, b, c, b, d, c);
        }
        const g = new THREE.BufferGeometry();
        g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
        g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
        g.setIndex(idx);
        g.computeVertexNormals();
        const m = new THREE.MeshStandardMaterial({ map: wallTex, roughness: 0.7, metalness: 0.05, side: THREE.DoubleSide });
        const mesh = new THREE.Mesh(g, m);
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        group.add(mesh);

        // dark top rail
        const rpos = [], ridx = [];
        for (let i = 0; i <= N; i++) {
          const k = i % N;
          const p = t.positions[k], r = t.rights[k];
          const x = p.x + r.x * WALL_OFFSET * sign;
          const z = p.z + r.z * WALL_OFFSET * sign;
          const x2 = p.x + r.x * (WALL_OFFSET - 0.18) * sign;
          const z2 = p.z + r.z * (WALL_OFFSET - 0.18) * sign;
          rpos.push(x, 1.05, z, x2, 1.05, z2);
        }
        for (let i = 0; i < N; i++) {
          const a = i * 2, b = a + 1, c = a + 2, d = a + 3;
          ridx.push(a, b, c, b, d, c);
        }
        const rg = new THREE.BufferGeometry();
        rg.setAttribute('position', new THREE.Float32BufferAttribute(rpos, 3));
        rg.setIndex(ridx);
        rg.computeVertexNormals();
        const rail = new THREE.Mesh(rg, new THREE.MeshStandardMaterial({ color: 0x2a2f3a, roughness: 0.6, metalness: 0.4, side: THREE.DoubleSide }));
        rail.castShadow = true;
        group.add(rail);
      };
      buildWall(1);
      buildWall(-1);
    }

    // ---- ground
    {
      const g = new THREE.PlaneGeometry(2400, 2400, 1, 1);
      const m = new THREE.MeshStandardMaterial({ map: grass, roughness: 1.0, metalness: 0.0 });
      grass.repeat.set(140, 140);
      const ground = new THREE.Mesh(g, m);
      ground.rotation.x = -Math.PI / 2;
      ground.position.y = -0.02;
      ground.receiveShadow = true;
      group.add(ground);
    }

    // ---- finish line + start gantry + start lights
    {
      const sLine = 0.004 + 20 / t.totalLength;
      const s0 = t.sampleAtS(sLine);
      const p = s0.position, tan = s0.tangent, right = s0.right;
      const checker = checkerTexture();
      const fl = new THREE.Mesh(
        new THREE.PlaneGeometry(ROAD_WIDTH, 2.4),
        new THREE.MeshStandardMaterial({ map: checker, roughness: 0.85, metalness: 0.0 })
      );
      fl.rotation.x = -Math.PI / 2;
      fl.rotation.z = Math.atan2(tan.x, tan.z);
      fl.position.set(p.x, 0.02, p.z);
      fl.receiveShadow = true;
      group.add(fl);

      // ---- start gantry: full arch with visible uprights outside the barriers
      const gantry = new THREE.Group();
      const postMat = new THREE.MeshStandardMaterial({ color: 0x39434f, roughness: 0.42, metalness: 0.45 });
      const trussMat = new THREE.MeshStandardMaterial({ color: 0x2b333d, roughness: 0.5, metalness: 0.5 });
      const legX = hw + 5.2;
      const beamY = 8.6;
      const archYaw = Math.atan2(tan.x, tan.z) + Math.PI / 2;
      for (const sign of [-1, 1]) {
        const post = new THREE.Mesh(new THREE.BoxGeometry(0.62, beamY, 0.62), postMat);
        post.position.set(right.x * legX * sign, beamY / 2, right.z * legX * sign);
        post.castShadow = true;
        gantry.add(post);
        const foot = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.35, 1.5), postMat);
        foot.position.set(right.x * legX * sign, 0.17, right.z * legX * sign);
        gantry.add(foot);
      }
      const span = legX * 2;
      for (const y of [beamY - 0.95, beamY - 0.15]) {
        const chord = new THREE.Mesh(new THREE.BoxGeometry(span, 0.5, 0.46), trussMat);
        chord.position.set(0, y, 0);
        chord.rotation.y = archYaw;
        chord.castShadow = true;
        gantry.add(chord);
      }
      for (let i = 0; i <= 10; i++) {
        const off = (i / 10 - 0.5) * span * 0.94;
        const strut = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.95, 0.26), trussMat);
        strut.position.set(right.x * off, beamY - 0.55, right.z * off);
        gantry.add(strut);
      }
      const ledStrip = new THREE.Mesh(
        new THREE.BoxGeometry(span * 0.9, 0.1, 0.16),
        new THREE.MeshStandardMaterial({ color: 0x0a1a2a, emissive: 0x2f8bff, emissiveIntensity: 2.6, roughness: 0.4 })
      );
      ledStrip.position.set(0, beamY - 1.22, 0);
      ledStrip.rotation.y = archYaw;
      gantry.add(ledStrip);

      const bannerMat = new THREE.MeshStandardMaterial({
        map: bannerTexture('DUSTLINE', 'GRAND PRIX'), roughness: 0.6, metalness: 0.1,
        emissive: 0x123a6b, emissiveIntensity: 1.35,
      });
      const banner = new THREE.Mesh(new THREE.PlaneGeometry(span * 0.86, 0.95), bannerMat);
      banner.position.set(0, beamY - 0.55, 0);
      banner.rotation.y = archYaw;
      gantry.add(banner);
      const banner2 = banner.clone();
      banner2.rotation.y += Math.PI;
      banner2.position.z -= 0.02;
      gantry.add(banner2);

      gantry.position.set(p.x, 0, p.z);
      group.add(gantry);

      // start lights hanging under the beam
      this.startLights = [];
      const lightGeo = new THREE.SphereGeometry(0.22, 12, 10);
      const housing = new THREE.Mesh(new THREE.BoxGeometry(3.6, 0.5, 0.6), trussMat);
      housing.position.set(0, beamY - 1.75, 0);
      housing.rotation.y = archYaw;
      gantry.add(housing);
      for (let i = 0; i < 5; i++) {
        const mat = new THREE.MeshStandardMaterial({ color: 0x220000, emissive: 0x000000, emissiveIntensity: 1, roughness: 0.35 });
        const bulb = new THREE.Mesh(lightGeo, mat);
        const off = (i - 2) * 0.6;
        bulb.position.set(right.x * off, beamY - 2.05, right.z * off);
        gantry.add(bulb);
        this.startLights.push(mat);
      }
    }

    // ---- advertising boards along the straights
    {
      const boards = [
        ['ZYRO', '#0b1020', '#4d8bff'],
        ['DUSTLINE', '#0b1020', '#008cff'],
        ['NITRO FUEL', '#101418', '#f5d33a'],
        ['GRIP TYRES', '#0d2b4a', '#e8f1ff'],
      ];
      const texs = boards.map(([a, b, c]) => adTexture(a, b, c));
      for (let s = 0; s < 4; s++) {
        const idx = Math.floor((s / 4) * t.N);
        const sm = t.sample(idx);
        const tex = texs[s % texs.length];
        const mat = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.7, metalness: 0.05 });
        for (const sign of [-1, 1]) {
          const b = new THREE.Mesh(new THREE.PlaneGeometry(6.4, 1.6), mat);
          const off = (WALL_OFFSET + 2.6) * sign;
          b.position.set(sm.position.x + sm.right.x * off, 1.1, sm.position.z + sm.right.z * off);
          b.rotation.y = Math.atan2(sm.tangent.x, sm.tangent.z) + (sign > 0 ? Math.PI : 0);
          b.castShadow = true;
          group.add(b);
        }
      }
    }

    // ---- grandstand near the start
    {
      const crowd = crowdTexture();
      crowd.anisotropy = this.aniso;
      const sm = t.sample(Math.floor(t.N * 0.02));
      const standMat = new THREE.MeshStandardMaterial({ color: 0x2b3340, roughness: 0.8, metalness: 0.1 });
      const crowdMat = new THREE.MeshStandardMaterial({ map: crowd, roughness: 0.9, metalness: 0.0 });
      for (const sign of [1]) {
        const base = new THREE.Vector3(
          sm.position.x + sm.right.x * (WALL_OFFSET + 9) * sign, 0,
          sm.position.z + sm.right.z * (WALL_OFFSET + 9) * sign
        );
        const g = new THREE.Group();
        for (let row = 0; row < 5; row++) {
          const step = new THREE.Mesh(new THREE.BoxGeometry(34, 0.9, 1.5), standMat);
          step.position.set(0, 0.45 + row * 0.9, -row * 1.5);
          step.castShadow = true;
          step.receiveShadow = true;
          g.add(step);
          const people = new THREE.Mesh(new THREE.PlaneGeometry(34, 1.4), crowdMat);
          people.position.set(0, 0.9 + row * 0.9, -row * 1.5 + 0.76);
          people.rotation.x = -0.18;
          g.add(people);
        }
        g.position.copy(base);
        g.rotation.y = Math.atan2(sm.tangent.x, sm.tangent.z);
        group.add(g);
      }
    }

    this.trackGroup = group;
    this.scene.add(group);
  }

  buildScenery() {
    const t = this.track;
    const N = t.N;
    const group = new THREE.Group();
    const coarse = [];
    for (let i = 0; i < N; i += 4) coarse.push(t.positions[i]);

    const farFromTrack = (x, z, min) => {
      const p = new THREE.Vector3(x, 0, z);
      let best = Infinity;
      for (const c of coarse) {
        const d = c.distanceToSquared(p);
        if (d < best) best = d;
      }
      return best > min * min;
    };

    // ---- trees
    const trunkGeo = new THREE.CylinderGeometry(0.28, 0.42, 3.2, 6);
    const leafGeo = new THREE.ConeGeometry(2.2, 6.2, 7);
    const trunkMat = new THREE.MeshStandardMaterial({ color: 0x4a3524, roughness: 0.95 });
    const leafMat = new THREE.MeshStandardMaterial({ color: 0x2f5a2c, roughness: 0.9 });
    const TREES = IS_MOBILE ? 90 : 160;
    const trunks = new THREE.InstancedMesh(trunkGeo, trunkMat, TREES);
    const leaves = new THREE.InstancedMesh(leafGeo, leafMat, TREES);
    trunks.castShadow = leaves.castShadow = true;
    leaves.receiveShadow = true;
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const sc = new THREE.Vector3();
    let placed = 0, guard = 0;
    while (placed < TREES && guard < TREES * 60) {
      guard++;
      const a = Math.random() * Math.PI * 2;
      const r = 40 + Math.random() * 480;
      const x = Math.cos(a) * r, z = Math.sin(a) * r;
      if (!farFromTrack(x, z, WALL_OFFSET + 9)) continue;
      const s = 0.7 + Math.random() * 0.9;
      q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.random() * Math.PI);
      sc.set(s, s * (0.85 + Math.random() * 0.4), s);
      m.compose(new THREE.Vector3(x, 1.6 * s, z), q, sc);
      trunks.setMatrixAt(placed, m);
      m.compose(new THREE.Vector3(x, 5.0 * s, z), q, sc);
      leaves.setMatrixAt(placed, m);
      placed++;
    }
    trunks.count = leaves.count = placed;
    group.add(trunks, leaves);

    // ---- tyre stacks at the corners
    const tyreGeo = new THREE.TorusGeometry(0.55, 0.24, 8, 16);
    const tyreMat = new THREE.MeshStandardMaterial({ color: 0x14161a, roughness: 0.95 });
    const stackCount = 46;
    const tyres = new THREE.InstancedMesh(tyreGeo, tyreMat, stackCount);
    tyres.castShadow = true;
    let ti = 0;
    for (let i = 0; i < N && ti < stackCount; i += 4) {
      if (!t.kerb[i]) continue;
      if (Math.random() > 0.25) continue;
      const sm = t.sample(i);
      const sign = Math.random() > 0.5 ? 1 : -1;
      const off = (WALL_OFFSET - 1.2) * sign;
      const base = new THREE.Vector3(
        sm.position.x + sm.right.x * off, 0.3, sm.position.z + sm.right.z * off
      );
      for (let k = 0; k < 3 && ti < stackCount; k++) {
        m.compose(new THREE.Vector3(base.x, base.y + k * 0.32, base.z),
          new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), Math.PI / 2),
          new THREE.Vector3(1, 1, 1));
        tyres.setMatrixAt(ti++, m);
      }
    }
    tyres.count = ti;
    group.add(tyres);

    // ---- floodlight poles
    const poleMat = new THREE.MeshStandardMaterial({ color: 0x30363f, roughness: 0.6, metalness: 0.5 });
    const lampMat = new THREE.MeshStandardMaterial({ color: 0xf0f4ff, emissive: 0xfff4dd, emissiveIntensity: 0.8, roughness: 0.3 });
    for (let i = 0; i < 6; i++) {
      const sm = t.sample(Math.floor((i / 6) * N));
      const sign = i % 2 ? 1 : -1;
      const off = (WALL_OFFSET + 6) * sign;
      const base = new THREE.Vector3(sm.position.x + sm.right.x * off, 0, sm.position.z + sm.right.z * off);
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.24, 14, 8), poleMat);
      pole.position.set(base.x, 7, base.z);
      pole.castShadow = true;
      group.add(pole);
      const head = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.35, 0.7), lampMat);
      head.position.set(base.x, 14.1, base.z);
      head.rotation.y = Math.atan2(sm.tangent.x, sm.tangent.z);
      group.add(head);
    }

    // ---- distant hills
    const hillMat = new THREE.MeshStandardMaterial({ color: 0x3b4a52, roughness: 1.0, metalness: 0.0, flatShading: true });
    for (let i = 0; i < 26; i++) {
      const a = (i / 26) * Math.PI * 2 + Math.random() * 0.1;
      const r = 700 + Math.random() * 420;
      const h = 60 + Math.random() * 130;
      const hill = new THREE.Mesh(new THREE.ConeGeometry(90 + Math.random() * 130, h, 7), hillMat);
      hill.position.set(Math.cos(a) * r, h / 2 - 8, Math.sin(a) * r);
      hill.rotation.y = Math.random() * Math.PI;
      group.add(hill);
    }

    this.scene.add(group);
  }

  buildPost() {
    const size = this.renderer.getDrawingBufferSize(new THREE.Vector2());
    this.rt = new THREE.WebGLRenderTarget(size.x, size.y, {
      type: THREE.HalfFloatType,
      samples: IS_MOBILE ? 0 : 4,
      colorSpace: THREE.LinearSRGBColorSpace,
    });
    this.postMat = new THREE.ShaderMaterial({
      vertexShader: POST_VERT,
      fragmentShader: POST_FRAG,
      depthTest: false,
      depthWrite: false,
      uniforms: {
        tDiffuse: { value: this.rt.texture },
        res: { value: new THREE.Vector2(size.x, size.y) },
        blur: { value: 0 },
        vignette: { value: 0.35 },
        grain: { value: 0.018 },
        aberration: { value: 0.0 },
        exposure: { value: 1.05 },
        flash: { value: 0 },
        tBloom: { value: null },
        bloom: { value: IS_MOBILE ? 0.42 : 0.55 },
      },
    });
    const bs = new THREE.Vector2(Math.max(1, Math.floor(size.x / (IS_MOBILE ? 4 : 2))), Math.max(1, Math.floor(size.y / (IS_MOBILE ? 4 : 2))));
    this.rtBloomA = new THREE.WebGLRenderTarget(bs.x, bs.y, { type: THREE.HalfFloatType, colorSpace: THREE.LinearSRGBColorSpace, depthBuffer: false });
    this.rtBloomB = new THREE.WebGLRenderTarget(bs.x, bs.y, { type: THREE.HalfFloatType, colorSpace: THREE.LinearSRGBColorSpace, depthBuffer: false });
    this.brightMat = new THREE.ShaderMaterial({
      vertexShader: POST_VERT, fragmentShader: BRIGHT_FRAG, depthTest: false, depthWrite: false,
      uniforms: { tDiffuse: { value: null }, threshold: { value: 0.95 }, knee: { value: 0.35 } },
    });
    this.blurMat = new THREE.ShaderMaterial({
      vertexShader: POST_VERT, fragmentShader: BLUR_FRAG, depthTest: false, depthWrite: false,
      uniforms: { tDiffuse: { value: null }, dir: { value: new THREE.Vector2() } },
    });
    this.postScene = new THREE.Scene();
    this.postCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.postMat);
    quad.frustumCulled = false;
    this.postScene.add(quad);
    this.postQuad = quad;
  }

  setSize(w, h) {
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    const size = this.renderer.getDrawingBufferSize(new THREE.Vector2());
    this.rt.setSize(size.x, size.y);
    this.postMat.uniforms.res.value.set(size.x, size.y);
    if (this.rtBloomA) {
      const bx = Math.max(1, Math.floor(size.x / (IS_MOBILE ? 4 : 2)));
      const by = Math.max(1, Math.floor(size.y / (IS_MOBILE ? 4 : 2)));
      this.rtBloomA.setSize(bx, by);
      this.rtBloomB.setSize(bx, by);
    }
  }

  setStartLights(state) {
    // state: 'off' | 'red' | 'green'
    for (const m of this.startLights) {
      if (state === 'red') {
        m.emissive.setHex(0xff1a1a);
        m.emissiveIntensity = 3.2;
        m.color.setHex(0x330000);
      } else if (state === 'green') {
        m.emissive.setHex(0x18ff5a);
        m.emissiveIntensity = 3.6;
        m.color.setHex(0x002200);
      } else {
        m.emissive.setHex(0x000000);
        m.emissiveIntensity = 0;
        m.color.setHex(0x1a1a1a);
      }
    }
  }

  update(dt, focus) {
    // keep the shadow frustum around the car
    if (focus) {
      this.sun.position.set(focus.x + this.sunDir.x * 130, this.sunDir.y * 130, focus.z + this.sunDir.z * 130);
      this.sun.target.position.set(focus.x, 0, focus.z);
      this.sun.target.updateMatrixWorld();
      this.sky.position.set(focus.x, 0, focus.z);
    }
    this.flash = Math.max(0, this.flash - dt * 2.5);
  }

  applyBloom() {
    if (!this.rtBloomA) return;
    const q = this.postQuad;
    q.material = this.brightMat;
    this.brightMat.uniforms.tDiffuse.value = this.rt.texture;
    this.renderer.setRenderTarget(this.rtBloomA);
    this.renderer.render(this.postScene, this.postCam);
    q.material = this.blurMat;
    this.blurMat.uniforms.tDiffuse.value = this.rtBloomA.texture;
    this.blurMat.uniforms.dir.value.set(1 / this.rtBloomA.width, 0);
    this.renderer.setRenderTarget(this.rtBloomB);
    this.renderer.render(this.postScene, this.postCam);
    this.blurMat.uniforms.tDiffuse.value = this.rtBloomB.texture;
    this.blurMat.uniforms.dir.value.set(0, 1 / this.rtBloomA.height);
    this.renderer.setRenderTarget(this.rtBloomA);
    this.renderer.render(this.postScene, this.postCam);
    q.material = this.postMat;
    this.postMat.uniforms.tBloom.value = this.rtBloomA.texture;
  }

  renderCustom(scene, camera, opts = {}) {
    const u = this.postMat.uniforms;
    u.blur.value = opts.blur || 0;
    u.aberration.value = opts.aberration || 0;
    u.vignette.value = opts.vignette === undefined ? 0.34 : opts.vignette;
    u.flash.value = opts.flash || 0;
    u.exposure.value = opts.exposure === undefined ? 1.05 : opts.exposure;
    u.bloom.value = opts.bloom === undefined ? 0.30 : opts.bloom;
    this.renderer.setRenderTarget(this.rt);
    this.renderer.render(scene, camera);
    this.applyBloom();
    this.renderer.setRenderTarget(null);
    this.renderer.render(this.postScene, this.postCam);
  }

  render(speedFactor) {
    const u = this.postMat.uniforms;
    u.blur.value = speedFactor * 0.55;
    u.aberration.value = speedFactor * 0.10;
    u.vignette.value = 0.26 + speedFactor * 0.14;
    u.flash.value = this.flash;
    this.renderer.setRenderTarget(this.rt);
    this.renderer.render(this.scene, this.camera);
    this.applyBloom();
    this.renderer.setRenderTarget(null);
    this.renderer.render(this.postScene, this.postCam);
  }
}
