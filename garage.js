// DUSTLINE - premium 3D garage: studio lighting, turntable, orbit + zoom
import * as THREE from './three.module.min.js';

function studioEnv(renderer) {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x000000);
  const add = (w, h, color, intensity, pos, rot) => {
    const m = new THREE.Mesh(
      new THREE.PlaneGeometry(w, h),
      new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(intensity), side: THREE.DoubleSide })
    );
    m.position.set(pos[0], pos[1], pos[2]);
    if (rot) m.rotation.set(rot[0], rot[1], rot[2]);
    scene.add(m);
  };
  add(12, 3, 0xffffff, 2.4, [0, 6, 0], [Math.PI / 2, 0, 0]);      // overhead softbox
  add(1.6, 6, 0x2f8bff, 3.0, [-6, 2.5, -1], [0, Math.PI / 2, 0]); // blue strip left
  add(1.6, 6, 0x1f6dff, 2.4, [6, 2.5, -1], [0, -Math.PI / 2, 0]); // blue strip right
  add(9, 1.2, 0xff8a4a, 0.9, [0, 1.2, -7], [0, 0, 0]);            // warm kicker behind
  const pmrem = new THREE.PMREMGenerator(renderer);
  const rt = pmrem.fromScene(scene, 0.04);
  pmrem.dispose();
  return rt.texture;
}

function floorTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 512;
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(256, 256, 20, 256, 256, 256);
  g.addColorStop(0, '#1a2230');
  g.addColorStop(0.45, '#0a0e15');
  g.addColorStop(1, '#000000');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 512, 512);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export class Garage {
  constructor(renderer, environment) {
    this.renderer = renderer;
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x03050a);
    this.camera = new THREE.PerspectiveCamera(38, 1, 0.1, 120);

    this.envMap = studioEnv(renderer);
    this.scene.environment = this.envMap;
    this.scene.environmentIntensity = 0.9;

    this.yaw = 0.85;
    this.pitch = 0.22;
    this.dist = 7.4;
    this.idle = 0;
    this.spin = 0;
    this.switchAnim = 1;
    this.dragging = false;

    // floor
    const floor = new THREE.Mesh(
      new THREE.CircleGeometry(26, 64),
      new THREE.MeshStandardMaterial({
        map: floorTexture(), color: 0xffffff, roughness: 0.22, metalness: 0.85,
        envMapIntensity: 0.55,
      })
    );
    floor.rotation.x = -Math.PI / 2;
    floor.position.y = -0.001;
    floor.receiveShadow = true;
    this.scene.add(floor);

    // platform
    const platform = new THREE.Mesh(
      new THREE.CylinderGeometry(3.15, 3.3, 0.1, 64),
      new THREE.MeshStandardMaterial({ color: 0x0b0f16, roughness: 0.35, metalness: 0.9 })
    );
    platform.position.y = 0.05;
    platform.receiveShadow = true;
    this.scene.add(platform);

    const ring = new THREE.Mesh(
      new THREE.TorusGeometry(3.18, 0.022, 8, 96),
      new THREE.MeshStandardMaterial({ color: 0x2f8bff, emissive: 0x2f8bff, emissiveIntensity: 2.6, roughness: 0.3 })
    );
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.1;
    this.scene.add(ring);
    this.ring = ring;

    // lights
    this.scene.add(new THREE.HemisphereLight(0x24344c, 0x05070a, 0.5));

    const key = new THREE.DirectionalLight(0xffffff, 2.6);
    key.position.set(4.5, 8, 5.5);
    key.castShadow = true;
    key.shadow.mapSize.set(1024, 1024);
    key.shadow.camera.near = 1;
    key.shadow.camera.far = 40;
    key.shadow.camera.left = -6;
    key.shadow.camera.right = 6;
    key.shadow.camera.top = 6;
    key.shadow.camera.bottom = -6;
    key.shadow.bias = -0.0008;
    key.shadow.normalBias = 0.03;
    this.scene.add(key);

    const rimL = new THREE.PointLight(0x2f8bff, 60, 22, 2);
    rimL.position.set(-5.2, 2.6, -3.4);
    this.scene.add(rimL);

    const rimR = new THREE.PointLight(0x1f6dff, 48, 22, 2);
    rimR.position.set(5.4, 2.2, -3.8);
    this.scene.add(rimR);

    const warm = new THREE.PointLight(0xff8a4a, 18, 18, 2);
    warm.position.set(0.5, 1.4, -6.2);
    this.scene.add(warm);

    const fill = new THREE.PointLight(0xbfd8ff, 22, 20, 2);
    fill.position.set(0, 3.4, 6.5);
    this.scene.add(fill);

    // turntable holds the car
    this.root = new THREE.Group();
    this.scene.add(this.root);

    this.carMesh = null;
    this.camera.position.set(0, 2.4, 7.4);
    this.camera.lookAt(0, 0.6, 0);
  }

  setSize(w, h) {
    this.camera.aspect = w / h;
    this.portrait = w / h < 1;
    this.fit = this.portrait ? Math.min(2.4, 1.02 / Math.max(w / h, 0.42)) : 1;
    this.camera.updateProjectionMatrix();
  }

  show(group) {
    if (this.carMesh) this.root.remove(this.carMesh);
    this.carMesh = group;
    this.root.add(group);
    this.switchAnim = 0;
  }

  dragStart() {
    this.dragging = true;
    this.idle = 0;
  }

  dragMove(dx, dy) {
    this.yaw -= dx * 0.008;
    this.pitch = Math.max(-0.05, Math.min(0.85, this.pitch + dy * 0.004));
    this.idle = 0;
  }

  dragEnd() {
    this.dragging = false;
  }

  zoomBy(delta) {
    this.dist = Math.max(4.2, Math.min(12.5, this.dist + delta));
    this.idle = 0;
  }

  update(dt) {
    this.idle += dt;
    if (!this.dragging && this.idle > 1.6) {
      this.spin += dt * 0.22;
    }
    this.switchAnim = Math.min(1, this.switchAnim + dt * 2.6);
    const k = 1 - Math.pow(1 - this.switchAnim, 3);
    if (this.carMesh) {
      this.carMesh.scale.setScalar(0.9 + 0.1 * k);
      this.carMesh.rotation.y = this.spin + (1 - k) * -0.55;
    }
    if (this.ring) this.ring.material.emissiveIntensity = 2.0 + Math.sin(performance.now() * 0.0016) * 0.5;

    const dist = this.dist * (this.fit || 1);
    const cy = Math.sin(this.pitch) * dist;
    const r = Math.cos(this.pitch) * dist;
    const lookY = this.portrait ? 1.35 : 0.62;
    this.camera.position.set(Math.sin(this.yaw) * r, 0.75 * (this.fit || 1) + cy, Math.cos(this.yaw) * r);
    this.camera.lookAt(0, lookY, 0);
  }
}
