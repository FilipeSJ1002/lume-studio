/** Vista 3D: renderiza a cena, órbita de câmera, seleção por clique e exportação glTF. */
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { Sky } from 'three/examples/jsm/objects/Sky.js';
import { GLTFExporter } from 'three/examples/jsm/exporters/GLTFExporter.js';
import { OBJExporter } from 'three/examples/jsm/exporters/OBJExporter.js';
import type { Store } from '../core/store';
import { type Shape, type Opening, bounds, baseY, levelOf } from '../core/scene';
import { placeMesh, buildGeometry, openingFrame } from './mesh-builder';
import { sharedMaterial } from './materials';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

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
  private groundMesh: THREE.Mesh;
  private grid: THREE.GridHelper;
  private hemi: THREE.HemisphereLight;
  private sun: THREE.DirectionalLight;
  private sky: Sky;
  private lamps = new THREE.Group();
  /** 0 = dia, 1 = noite (para brilhos e luzes das lâmpadas). */
  night = 0;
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
    this.hemi = new THREE.HemisphereLight(0xdfe8e3, 0x6e6c66, 1.4);
    this.scene.add(this.hemi);
    const sun = this.sun = new THREE.DirectionalLight(0xffffff, 2.2);
    sun.position.set(18, 30, 12); sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    Object.assign(sun.shadow.camera, { left: -40, right: 40, top: 40, bottom: -40, near: 1, far: 120 });
    sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.045;
    this.scene.add(sun, sun.target);
    this.sky = new Sky(); this.sky.scale.setScalar(4000); this.sky.visible = false;
    this.sky.material.uniforms.turbidity.value = 5; this.sky.material.uniforms.rayleigh.value = 1.4;
    this.sky.material.uniforms.mieCoefficient.value = 0.004; this.sky.material.uniforms.mieDirectionalG.value = 0.8;
    this.scene.add(this.sky, this.lamps);

    const ground = this.groundMesh = new THREE.Mesh(new THREE.PlaneGeometry(4000, 4000), new THREE.MeshStandardMaterial({ color: 0x141719, roughness: 1 }));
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
    this.applyEnv();
    for (const c of [...this.content.children]) {
      this.content.remove(c);
      // geometrias ficam no cache do mesh-builder; só os materiais são descartados
      c.traverse(o => {
        const m = o as THREE.Mesh; if (o.userData.own && !o.userData.batch) m.geometry?.dispose();
        const mat = m.material as THREE.Material | undefined; if (mat && !mat.userData.shared) mat.dispose();
      });
    }
    const lines: { geo: THREE.BufferGeometry; m: THREE.Matrix4 }[] = [];
    const batchable = new Map<THREE.Material, THREE.Mesh[]>();
    for (const s of this.store.scene.shapes) {
      if (!levelOf(this.store.scene, s).visible || s.note) continue;
      let built: ReturnType<typeof buildGeometry>;
      try { built = buildGeometry(s); } catch { continue; }
      const geo = built.geo;
      const isSel = this.store.isSelected(s.id);
      const mat = sharedMaterial(s, isSel, this.night);
      const mesh = new THREE.Mesh(geo, mat);
      mesh.position.y = baseY(this.store.scene, s); mesh.castShadow = mesh.receiveShadow = true;
      placeMesh(mesh, s);
      mesh.userData = { id: s.id, water: s.material === 'water' }; mesh.name = s.name || s.id;
      if (s.material === 'water') { mesh.castShadow = false; mesh.renderOrder = 2; }
      if (isSel) {
        const edges = new THREE.LineSegments(built.edges, new THREE.LineBasicMaterial({ color: ACCENT }));
        edges.name = '__edges'; edges.raycast = () => {}; mesh.add(edges);
      } else if (built.edges.getAttribute('position')) {
        // contornos das formas não selecionadas: juntados num desenho só (uma chamada à placa de vídeo)
        mesh.updateMatrix(); lines.push({ geo: built.edges, m: mesh.matrix });
      }
      // peças paradas (não selecionadas, sem vãos, sem água/brilho) entram num bloco por material
      if (!isSel && !s.terrain && !s.openings.length && s.material !== 'water' && !(s.glow > 0)) {
        mesh.updateMatrix(); const arr = batchable.get(mat); arr ? arr.push(mesh) : batchable.set(mat, [mesh]);
      }
      this.content.add(mesh);
      for (const o of s.openings) this.addOpeningMeshes(mesh, s, o);
    }
    const used = new Set<string>();
    if (lines.length) {
      const g = this.merged('e', lines, used);
      if (g) {
        const merged = new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.25 }));
        merged.name = '__edges'; merged.userData = { own: true, batch: true }; merged.raycast = () => {}; // não atrapalha cliques
        this.content.add(merged);
      }
    }
    // blocos: a placa de vídeo desenha um bloco por material em vez de uma peça por vez.
    // As peças originais continuam na cena, invisíveis: servem para clique, colisão e exportação.
    for (const [mat, meshes] of batchable) {
      if (meshes.length < 4) continue;
      const g = this.merged((mat as THREE.Material).uuid, meshes.map(m => ({ geo: m.geometry, m: m.matrix })), used);
      if (!g) continue;
      const b = new THREE.Mesh(g, mat); b.castShadow = b.receiveShadow = true;
      b.name = '__batch'; b.userData = { own: true, batch: true }; b.raycast = () => {};
      meshes.forEach(m => (m.visible = false));
      this.content.add(b);
    }
    for (const [k, g] of this.batches) if (!used.has(k)) { g.dispose(); this.batches.delete(k); }
    this.grid.visible = this.store.settings.grid;
    this.grid.position.y = this.store.level.elevation + 0.002; // a grade acompanha o andar ativo
    if (!this.fitted && this.store.scene.shapes.length) { this.fit(); this.fitted = true; }
  }

  /** Geometrias juntadas, guardadas pela lista de peças: editar uma peça selecionada não refaz os blocos. */
  private batches = new Map<string, THREE.BufferGeometry>();
  private merged(tag: string, parts: { geo: THREE.BufferGeometry; m: THREE.Matrix4 }[], used: Set<string>) {
    const key = tag + '|' + parts.map(p => p.geo.uuid + ':' + p.m.elements.map(x => x.toFixed(4)).join(',')).join(';');
    used.add(key);
    let g = this.batches.get(key);
    if (g) return g;
    const names = Object.keys(parts[0].geo.attributes).filter(n => parts.every(p => p.geo.getAttribute(n)));
    const list = parts.map(p => {
      const src = p.geo.index ? p.geo.toNonIndexed() : p.geo, c = new THREE.BufferGeometry();
      for (const n of names) c.setAttribute(n, src.getAttribute(n).clone());
      if (src !== p.geo) src.dispose();
      return c.applyMatrix4(p.m);
    });
    g = mergeGeometries(list, false) ?? undefined;
    list.forEach(x => x.dispose());
    if (!g) return null;
    this.batches.set(key, g);
    return g;
  }

  /** Ondulação da água: desloca o relevo das superfícies de água com o tempo. */
  private animateWater() {
    const t = performance.now() / 1000;
    for (const m of this.content.children as THREE.Mesh[]) {
      const mat = m.material as THREE.MeshStandardMaterial;
      if (mat?.userData?.water && mat.bumpMap) { mat.bumpMap.offset.set(t * 0.012, t * 0.007); if (mat.map) mat.map.offset.set(-t * 0.004, t * 0.003); }
    }
  }

  /** Céu, sol, névoa e lâmpadas conforme a hora do dia. Sem céu: o fundo escuro de editor. */
  /** Ver o dia passar: hora de pré-visualização (não muda a cena). null = usa a hora salva. */
  dayPreview: number | null = null;
  private lastFrame = performance.now();
  /** Liga/desliga o ciclo do dia (24 h em ~48 s). */
  playDay(on: boolean) { this.dayPreview = on ? this.store.scene.env.time : null; this.dirty = true; }

  private applyEnv() {
    const env = this.dayPreview === null ? this.store.scene.env : { ...this.store.scene.env, time: this.dayPreview, sky: true }, sun = this.sun, hemi = this.hemi;
    // sol nasce a leste (+x) às 6h, sobe até ~70° ao meio-dia e se põe a oeste às 18h
    const az = ((env.time - 6) / 12) * Math.PI, elev = Math.sin(az) * (70 * Math.PI) / 180;
    const dir = new THREE.Vector3(Math.cos(az) * Math.cos(elev), Math.sin(elev), 0.35).normalize();
    const day = THREE.MathUtils.smoothstep(Math.sin(elev), -0.08, 0.25), dusk = Math.max(0, 1 - Math.abs(Math.sin(elev)) / 0.3) * (elev > -0.15 ? 1 : 0);
    this.night = env.sky ? 1 - day : 0;
    // sombra cobre a cena toda
    const b = bounds(this.store.scene.shapes), cx = b ? (b.minX + b.maxX) / 2 : 0, cz = b ? (b.minY + b.maxY) / 2 : 0;
    const half = b ? Math.max(b.maxX - b.minX, b.maxY - b.minY) / 2 + 8 : 40;
    sun.target.position.set(cx, 0, cz);
    const sdir = env.sky ? (elev > 0.02 ? dir : new THREE.Vector3(-0.3, 0.8, 0.4).normalize()) : new THREE.Vector3(18, 30, 12).normalize();
    sun.position.set(cx, 0, cz).addScaledVector(sdir, half * 2 + 20);
    Object.assign(sun.shadow.camera, { left: -half, right: half, top: half, bottom: -half, near: 1, far: half * 4 + 60 });
    sun.shadow.camera.updateProjectionMatrix();
    const fogFar = THREE.MathUtils.lerp(1500, 45, env.fog), fog = this.scene.fog as THREE.Fog;
    this.sky.visible = env.sky;
    if (!env.sky) {
      this.scene.background = new THREE.Color(0x0d0f10); fog.color.set(0x0d0f10); fog.near = 60; fog.far = 180;
      hemi.color.set(0xdfe8e3); hemi.groundColor.set(0x6e6c66); hemi.intensity = 1.4;
      sun.color.set(0xffffff); sun.intensity = 2.2; this.renderer.toneMappingExposure = 1; (this.grid.material as THREE.Material).opacity = 0.8;
      (this.groundMesh.material as THREE.MeshStandardMaterial).color.set(0x141719);
    } else {
      this.sky.material.uniforms.sunPosition.value.copy(dir);
      this.scene.background = null;
      const horizon = new THREE.Color(0x0b1320).lerp(new THREE.Color(0xe7a56f), dusk * 0.8).lerp(new THREE.Color(0xbcd4e6), day * (1 - dusk * 0.6));
      fog.color.copy(horizon); fog.far = fogFar; fog.near = fogFar * 0.12;
      hemi.color.set(0x2a3b5c).lerp(new THREE.Color(0xd6e6ff), day); hemi.groundColor.set(0x1a1c22).lerp(new THREE.Color(0xa29e94), day);
      hemi.intensity = 0.6 + day * 0.65;
      sun.color.set(0xffb27a).lerp(new THREE.Color(0xfff3e2), Math.min(1, Math.max(0, Math.sin(elev) / 0.5)));
      sun.intensity = elev > 0.02 ? 3.2 * day : 0.6; // à noite: luar
      if (elev <= 0.02) sun.color.set(0x8fa6d6);
      this.renderer.toneMappingExposure = 0.7 - day * 0.05;
      (this.grid.material as THREE.Material).opacity = 0.25 * day + 0.08; // grade discreta no modo mundo
      (this.groundMesh.material as THREE.MeshStandardMaterial).color.set(0x1b1f1c).lerp(new THREE.Color(0x3a4034), day);
    }
    this.pickLamps();
  }

  private lampsAt = new THREE.Vector3(1e9, 0, 0);
  /** Lâmpadas: formas que brilham viram luzes à noite; acendem as 16 mais perto de quem olha, para não pesar. */
  private pickLamps() {
    this.lamps.clear(); this.lampsAt.copy(this.camera.position);
    if (this.night <= 0.3) return;
    const eye = this.camera.position;
    const glowing = this.store.scene.shapes.filter(s => s.glow > 0 && levelOf(this.store.scene, s).visible).map(s => {
      const c = s.kind === 'circle' ? { x: s.x, y: s.y } : (() => { const o = bounds([s])!; return { x: (o.minX + o.maxX) / 2, y: (o.minY + o.maxY) / 2 }; })();
      const y = baseY(this.store.scene, s) + s.height * 0.5;
      return { s, p: new THREE.Vector3(c.x, y, c.y) };
    }).sort((a, b) => a.p.distanceToSquared(eye) - b.p.distanceToSquared(eye)).slice(0, 16);
    for (const { s, p } of glowing) {
      const indoor = s.height < 0.5 && s.prefab !== 'lamp'; // luminária de casa: alcance menor (não atravessa a casa toda)
      const l = new THREE.PointLight(s.color, (indoor ? 4.5 : 6) * s.glow * this.night, indoor ? 8 : 14, 1.6);
      l.position.copy(p); this.lamps.add(l);
    }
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
    const now = performance.now(), dt = Math.min(0.1, (now - this.lastFrame) / 1000); this.lastFrame = now;
    if (this.dayPreview !== null) {
      this.dayPreview = (this.dayPreview + dt * 0.5) % 24; // meia hora por segundo
      const was = Math.round(this.night * 10);
      this.applyEnv();
      if (Math.round(this.night * 10) !== was) this.dirty = true; // brilho das lâmpadas acompanha a noite
    }
    if (this.dirty) { this.rebuild(); this.dirty = false; }
    if (!this.host.clientWidth) return;
    if (this.night > 0.3 && this.camera.position.distanceToSquared(this.lampsAt) > 9) this.pickLamps(); // andou 3 m: troca as luzes acesas
    if (!this.freeCamera) this.controls.update();
    this.animateWater();
    this.onFrame.forEach(f => f());
    this.renderer.render(this.scene, this.camera);
  };

  /**
   * Foto da vista 3D em alta resolução (o dobro da tela, no máx. 4096 px), sem grade nem linhas de aresta.
   * A seleção é tirada antes pela interface.
   */
  photo(scale = 2): Promise<Blob> {
    if (this.dirty) { this.rebuild(); this.dirty = false; }
    const r = this.renderer, pr = r.getPixelRatio(), w = this.host.clientWidth || 1280, h = this.host.clientHeight || 720;
    const k = Math.min(scale, 4096 / Math.max(w, h));
    const hidden: THREE.Object3D[] = [];
    this.scene.traverse(o => { if (o.visible && (o === this.grid || (o as THREE.LineSegments).isLineSegments || (o as THREE.Line).isLine)) { hidden.push(o); o.visible = false; } });
    r.setPixelRatio(k); r.setSize(w, h, false);
    r.render(this.scene, this.camera);
    return new Promise<Blob>((res, rej) => r.domElement.toBlob(b => {
      hidden.forEach(o => (o.visible = true)); r.setPixelRatio(pr); r.setSize(w, h, false);
      b ? res(b) : rej(new Error('falha ao gerar a foto'));
    }, 'image/png'));
  }

  /** Grupo limpo (sem bordas/auxiliares) pronto para exportar. */
  private exportGroup() {
    const g = this.content.clone(true);
    g.traverse(o => { o.children.filter(c => c.name === '__edges' || c.userData.batch).forEach(c => o.remove(c)); });
    g.traverse(o => (o.visible = true)); // peças que estavam nos blocos voltam a ser objetos próprios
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
        if (!m.isMesh || m.userData.opening || m.userData.water) continue;
        const c = new THREE.Mesh(m.geometry, colMat); c.name = `${m.userData.id}-colonly`; m.add(c);
      }
    }
    return new GLTFExporter().parseAsync(g, { binary: true }) as Promise<ArrayBuffer>;
  }
  exportOBJ(): string { this.rebuild(); return new OBJExporter().parse(this.exportGroup()); }
}
