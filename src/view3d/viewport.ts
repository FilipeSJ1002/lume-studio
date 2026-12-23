/** Vista 3D: renderiza a cena, órbita de câmera, seleção por clique e exportação glTF. */
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { GLTFExporter } from 'three/examples/jsm/exporters/GLTFExporter.js';
import { OBJExporter } from 'three/examples/jsm/exporters/OBJExporter.js';
import type { Store } from '../core/store';
import { type Shape, type Opening, bounds, baseY, levelOf } from '../core/scene';
import { buildGeometry, openingFrame } from './mesh-builder';
import { materialFor } from './materials';

const ACCENT = 0x3ddc84;

export class Viewport3D {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(50, 1, 0.05, 2000);
  readonly controls: OrbitControls;
  readonly content = new THREE.Group();
  /** Chamado a cada quadro (usado pelo editor 3D para as alças). */
  readonly onFrame: (() => void)[] = [];
  /** Modo caminhar: a câmera é controlada por fora (sem órbita). */
  freeCamera = false;
  private grid: THREE.GridHelper;
  private dirty = true;
  private fitted = false;

  constructor(private host: HTMLElement, private store: Store) {
    this.renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
    this.renderer.setPixelRatio(devicePixelRatio);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    host.appendChild(this.renderer.domElement);

    this.scene.background = new THREE.Color(0x0d0f10);
    this.scene.fog = new THREE.Fog(0x0d0f10, 60, 180);
    this.scene.add(new THREE.HemisphereLight(0xdfe8e3, 0x1a1d1f, 1.4));
    const sun = new THREE.DirectionalLight(0xffffff, 2.2);
    sun.position.set(18, 30, 12); sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    Object.assign(sun.shadow.camera, { left: -40, right: 40, top: 40, bottom: -40, near: 1, far: 120 });
    sun.shadow.bias = -0.0005;
    this.scene.add(sun);

    const ground = new THREE.Mesh(new THREE.PlaneGeometry(400, 400), new THREE.MeshStandardMaterial({ color: 0x141719, roughness: 1 }));
    ground.rotation.x = -Math.PI / 2; ground.position.y = -0.001; ground.receiveShadow = true; ground.name = '__ground';
    this.scene.add(ground);
    this.grid = new THREE.GridHelper(200, 200, 0x2a9d5f, 0x30373c);
    this.grid.position.y = 0.002;
    (this.grid.material as THREE.Material).transparent = true; (this.grid.material as THREE.Material).opacity = 0.8;
    this.scene.add(this.grid, this.content);

    this.camera.position.set(14, 14, 18);
    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = true;
    this.controls.maxPolarAngle = Math.PI / 2 - 0.02;

    new ResizeObserver(() => this.resize()).observe(host);
    store.subscribe(() => { this.dirty = true; });
    this.loop();
  }

  private resize() {
    const w = this.host.clientWidth, h = this.host.clientHeight;
    if (!w || !h) return;
    this.renderer.setSize(w, h); this.camera.aspect = w / h; this.camera.updateProjectionMatrix();
  }

  private rebuild() {
    for (const c of [...this.content.children]) {
      this.content.remove(c);
      // geometrias ficam no cache do mesh-builder; só os materiais são descartados
      c.traverse(o => { const m = o as THREE.Mesh; if (o.userData.own) m.geometry?.dispose(); (m.material as THREE.Material | undefined)?.dispose?.(); });
    }
    for (const s of this.store.scene.shapes) {
      if (!levelOf(this.store.scene, s).visible) continue;
      let built: ReturnType<typeof buildGeometry>;
      try { built = buildGeometry(s); } catch { continue; }
      const geo = built.geo;
      const isSel = this.store.isSelected(s.id);
      const mat = materialFor(s, isSel);
      const mesh = new THREE.Mesh(geo, mat);
      mesh.position.y = baseY(this.store.scene, s); mesh.castShadow = mesh.receiveShadow = true;
      mesh.userData = { id: s.id }; mesh.name = s.name || s.id;
      const edges = new THREE.LineSegments(built.edges, new THREE.LineBasicMaterial({ color: isSel ? ACCENT : 0x000000, transparent: !isSel, opacity: isSel ? 1 : 0.25 }));
      edges.name = '__edges'; mesh.add(edges);
      this.content.add(mesh);
      for (const o of s.openings) this.addOpeningMeshes(mesh, s, o);
    }
    this.grid.visible = this.store.settings.grid;
    this.grid.position.y = this.store.level.elevation + 0.002; // a grade acompanha o andar ativo
    if (!this.fitted && this.store.scene.shapes.length) { this.fit(); this.fitted = true; }
  }

  /** Folha da porta ou vidro/caixilho da janela dentro do vão. */
  private addOpeningMeshes(wall: THREE.Mesh, s: Shape, o: Opening) {
    const f = openingFrame(s, o); if (!f || f.top <= f.bottom) return;
    const sel = this.store.openingSel === o.id, h = f.top - f.bottom;
    const group = new THREE.Group();
    group.position.set(f.pos.x, f.bottom, f.pos.y); group.rotation.y = f.angle;
    const add = (geo: THREE.BufferGeometry, mat: THREE.Material, x: number, y: number) => {
      const m = new THREE.Mesh(geo, mat); m.position.set(x, y, 0); m.castShadow = true; m.userData = { id: s.id, opening: o.id, own: true }; group.add(m);
    };
    const tint = sel ? 0x3ddc84 : 0x000000;
    if (o.kind === 'door') {
      add(new THREE.BoxGeometry(f.width - 0.04, h - 0.02, 0.045), new THREE.MeshStandardMaterial({ color: 0x7a5236, roughness: 0.6, emissive: tint, emissiveIntensity: 0.25 }), 0, h / 2);
      add(new THREE.SphereGeometry(0.035, 12, 8), new THREE.MeshStandardMaterial({ color: 0xc8c8c8, metalness: 0.9, roughness: 0.3 }), f.width / 2 - 0.12, Math.min(1.0, h / 2));
    } else {
      const frame = new THREE.MeshStandardMaterial({ color: 0xe8e8e4, roughness: 0.5, emissive: tint, emissiveIntensity: 0.35 }), t = 0.06;
      add(new THREE.BoxGeometry(f.width, t, 0.08), frame, 0, t / 2);
      add(new THREE.BoxGeometry(f.width, t, 0.08), frame, 0, h - t / 2);
      add(new THREE.BoxGeometry(t, h, 0.08), frame, -f.width / 2 + t / 2, h / 2);
      add(new THREE.BoxGeometry(t, h, 0.08), frame, f.width / 2 - t / 2, h / 2);
      add(new THREE.BoxGeometry(t * 0.6, h, 0.06), frame, 0, h / 2);
      add(new THREE.BoxGeometry(f.width - t, h - t, 0.015), new THREE.MeshStandardMaterial({ color: 0x9fc6d8, transparent: true, opacity: 0.32, roughness: 0.05, metalness: 0.1 }), 0, h / 2);
    }
    // o grupo fica no espaço do mundo; o mesh da parede já está deslocado em Y pela base
    wall.add(group);
  }

  /** Ferramenta Selecionar: botão esquerdo fica para seleção; girar = botão direito. */
  setSelectMode(on: boolean) {
    this.controls.mouseButtons = on
      ? { LEFT: THREE.MOUSE.ROTATE, MIDDLE: THREE.MOUSE.PAN, RIGHT: THREE.MOUSE.ROTATE }
      : { LEFT: THREE.MOUSE.ROTATE, MIDDLE: THREE.MOUSE.DOLLY, RIGHT: THREE.MOUSE.PAN };
  }

  toClient(x: number, h: number, y: number) {
    const q = new THREE.Vector3(x, h, y).project(this.camera), r = this.renderer.domElement.getBoundingClientRect();
    return [r.left + (q.x + 1) / 2 * r.width, r.top + (1 - q.y) / 2 * r.height];
  }

  fit() {
    const b = bounds(this.store.scene.shapes);
    if (!b) return;
    const cx = (b.minX + b.maxX) / 2, cz = (b.minY + b.maxY) / 2;
    const vis = this.store.scene.shapes.filter(s => levelOf(this.store.scene, s).visible);
    const top = Math.max(0, ...vis.map(s => baseY(this.store.scene, s) + s.height));
    const size = Math.max(b.maxX - b.minX, b.maxY - b.minY, top * 1.2, 4);
    this.controls.target.set(cx, top * 0.35, cz);
    this.camera.position.set(cx + size * 0.95, top * 0.35 + size * 0.9, cz + size * 1.25);
    this.controls.update();
  }

  private loop = () => {
    requestAnimationFrame(this.loop);
    if (this.dirty) { this.rebuild(); this.dirty = false; }
    if (!this.host.clientWidth) return;
    if (!this.freeCamera) this.controls.update();
    this.onFrame.forEach(f => f());
    this.renderer.render(this.scene, this.camera);
  };

  /** Grupo limpo (sem bordas/auxiliares) pronto para exportar. */
  private exportGroup() {
    const g = this.content.clone(true);
    g.traverse(o => { o.children.filter(c => c.name === '__edges').forEach(c => o.remove(c)); });
    g.children.forEach(m => { const mat = ((m as THREE.Mesh).material as THREE.MeshStandardMaterial).clone(); mat.emissive.set(0); (m as THREE.Mesh).material = mat; (mat as THREE.MeshStandardMaterial).bumpMap = null; });
    g.name = 'LumeScene';
    return g;
  }
  /**
   * glTF binário. Com `collision`, cada forma ganha um filho "<id>-colonly": o Godot cria a colisão
   * (StaticBody) sozinho ao importar; portas e vidros ficam sem colisão para dar para passar.
   */
  exportGLB(opts: { collision?: boolean } = {}): Promise<ArrayBuffer> {
    this.rebuild();
    const g = this.exportGroup();
    if (opts.collision) {
      const colMat = new THREE.MeshBasicMaterial({ color: 0xff00ff });
      for (const m of [...g.children] as THREE.Mesh[]) {
        if (!m.isMesh || m.userData.opening) continue;
        const c = new THREE.Mesh(m.geometry, colMat); c.name = `${m.userData.id}-colonly`; m.add(c);
      }
    }
    return new GLTFExporter().parseAsync(g, { binary: true }) as Promise<ArrayBuffer>;
  }
  exportOBJ(): string { this.rebuild(); return new OBJExporter().parse(this.exportGroup()); }
}
