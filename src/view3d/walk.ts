/**
 * Modo caminhar: primeira pessoa dentro do mapa, como num jogo.
 * WASD/setas andam, mouse olha, Espaço pula, Shift corre, Esc sai. Gravidade, degraus e paredes.
 * Portas e janelas não bloqueiam (dá para atravessar o vão).
 */
import * as THREE from 'three';
import type { Viewport3D } from './viewport';

const EYE = 1.65, RADIUS = 0.28, STEP = 0.45, GRAVITY = 22, JUMP = 7, SPEED = 4.2;

export class WalkMode {
  active = false;
  private feet = new THREE.Vector3();
  private vy = 0;
  private yaw = 0;
  private pitch = 0;
  private keys = new Set<string>();
  private last = 0;
  private saved: { pos: THREE.Vector3; target: THREE.Vector3 } | null = null;
  private ray = new THREE.Raycaster();
  private overlay: HTMLDivElement;
  private cross: HTMLDivElement;
  private dragLook: { x: number; y: number } | null = null;
  onChange: (active: boolean) => void = () => {};

  constructor(private vp: Viewport3D) {
    this.overlay = document.createElement('div');
    this.overlay.className = 'walkHud';
    this.overlay.innerHTML = '<b>Modo caminhar</b> · <span class="k">WASD</span> andar · <span class="k">mouse</span> olhar · <span class="k">Espaço</span> pular · <span class="k">Shift</span> correr · <span class="k">Esc</span> sair';
    this.cross = document.createElement('div'); this.cross.className = 'walkCross';
    this.overlay.style.display = this.cross.style.display = 'none';
    vp.renderer.domElement.parentElement!.append(this.overlay, this.cross);
    vp.onFrame.push(() => this.frame());
    addEventListener('keydown', e => { if (this.active) { this.keys.add(e.code); if (e.code === 'Escape') this.stop(); if (/^(Space|Arrow)/.test(e.code)) e.preventDefault(); e.stopImmediatePropagation(); } }, true);
    addEventListener('keyup', e => { this.keys.delete(e.code); }, true);
    document.addEventListener('pointerlockchange', () => { if (this.active && document.pointerLockElement !== this.canvas && this.locked) this.stop(); this.locked = document.pointerLockElement === this.canvas; });
    addEventListener('mousemove', e => {
      if (!this.active) return;
      if (this.locked) this.look(e.movementX, e.movementY);
      else if (this.dragLook) { this.look(e.clientX - this.dragLook.x, e.clientY - this.dragLook.y); this.dragLook = { x: e.clientX, y: e.clientY }; }
    });
    // na janela, em captura: chega antes do editor 3D e da câmera orbital
    addEventListener('pointerdown', e => {
      if (!this.active || e.target !== this.canvas) return;
      e.stopPropagation(); e.preventDefault();
      if (!this.locked) { this.tryLock(); this.dragLook = { x: e.clientX, y: e.clientY }; }
    }, true);
    addEventListener('pointerup', () => (this.dragLook = null));
  }
  private locked = false;
  private get canvas() { return this.vp.renderer.domElement; }
  private tryLock() { try { const r = this.canvas.requestPointerLock() as unknown as Promise<void> | undefined; r?.catch?.(() => {}); } catch { /* sem pointer lock (ex.: embutido): arrastar para olhar */ } }
  private look(dx: number, dy: number) {
    this.yaw -= dx * 0.0025; this.pitch = Math.max(-1.45, Math.min(1.45, this.pitch - dy * 0.0025));
  }

  /** Objetos sólidos para colisão (sem bordas, alças, portas e vidros). */
  private solids() {
    this.vp.content.updateMatrixWorld();
    const out: THREE.Object3D[] = [];
    this.vp.content.traverse(o => { if ((o as THREE.Mesh).isMesh && !o.userData.opening && !o.userData.water) out.push(o); }); // água não segura
    return out;
  }
  /** Primeira superfície abaixo de fromY; com `lowest`, a mais baixa (o chão, mesmo dentro de uma casa com telhado). */
  private groundAt(x: number, z: number, fromY: number, solids: THREE.Object3D[], lowest = false) {
    this.ray.set(new THREE.Vector3(x, fromY, z), new THREE.Vector3(0, -1, 0)); this.ray.far = 500;
    const hits = this.ray.intersectObjects(solids, false).filter(h => (h.face?.normal.y ?? 1) >= 0 || !lowest);
    const h = lowest ? hits[hits.length - 1] : hits[0];
    return h ? h.point.y : 0; // chão infinito em 0
  }
  private blocked(from: THREE.Vector3, dir: THREE.Vector3, dist: number, solids: THREE.Object3D[]) {
    for (const hgt of [STEP + 0.05, 1.0, EYE - 0.1]) {
      this.ray.set(new THREE.Vector3(from.x, from.y + hgt, from.z), dir); this.ray.far = dist + RADIUS;
      if (this.ray.intersectObjects(solids, false).length) return true;
    }
    return false;
  }

  start() {
    if (this.active) return;
    const cam = this.vp.camera, t = this.vp.controls.target.clone();
    this.saved = { pos: cam.position.clone(), target: t };
    const solids = this.solids();
    // começa do lado de onde a câmera olha, na beira da cena (fora das casas), virado para o centro
    const box = new THREE.Box3().setFromObject(this.vp.content);
    let sx = t.x, sz = t.z;
    if (!box.isEmpty()) {
      const dx = cam.position.x - t.x, dz = cam.position.z - t.z, L = Math.hypot(dx, dz) || 1;
      const reach = Math.min(Math.max(box.max.x - box.min.x, box.max.z - box.min.z) * 0.42, 30);
      sx = THREE.MathUtils.clamp(t.x + (dx / L) * reach, box.min.x + 1, box.max.x - 1);
      sz = THREE.MathUtils.clamp(t.z + (dz / L) * reach, box.min.z + 1, box.max.z - 1);
    }
    // procura em espiral um ponto livre: sem nada (árvore, telhado, móvel) acima do chão
    const free = (x: number, z: number) => this.groundAt(x, z, 200, solids) <= this.groundAt(x, z, 200, solids, true) + 0.05;
    for (let k = 0, ang = 0, rad = 0; k < 240 && !free(sx, sz); k++, ang += 2.4, rad += 0.12) {
      const nx = sx + Math.cos(ang) * rad, nz = sz + Math.sin(ang) * rad;
      if (free(nx, nz)) { sx = nx; sz = nz; break; }
    }
    this.feet.set(sx, 0, sz); this.feet.y = this.groundAt(sx, sz, 200, solids, true);
    const dir = new THREE.Vector3(t.x - sx, 0, t.z - sz); if (dir.lengthSq() < 1e-6) dir.subVectors(t, cam.position);
    this.yaw = Math.atan2(-dir.x, -dir.z); this.pitch = 0;
    this.vy = 0; this.keys.clear(); this.active = true; this.vp.freeCamera = true; this.vp.controls.enabled = false;
    this.overlay.style.display = this.cross.style.display = ''; this.last = performance.now();
    this.tryLock(); this.onChange(true);
  }
  stop() {
    if (!this.active) return;
    this.active = false; this.vp.freeCamera = false; this.vp.controls.enabled = true; this.overlay.style.display = this.cross.style.display = 'none';
    if (document.pointerLockElement === this.canvas) document.exitPointerLock();
    if (this.saved) { this.vp.camera.position.copy(this.saved.pos); this.vp.controls.target.copy(this.saved.target); this.vp.controls.update(); }
    this.onChange(false);
  }
  /**
   * Leva o jogador a um ponto da planta (x, y), olhando na direção dada em graus (0 = +x, 90 = +y).
   * `fromY` escolhe o andar: procura o chão logo abaixo dessa altura (padrão: o mais alto).
   */
  goTo(x: number, y: number, facing = 0, fromY = 200) {
    if (!this.active) this.start();
    const solids = this.solids();
    this.feet.set(x, this.groundAt(x, y, fromY, solids), y); this.vy = 0;
    const a = (facing * Math.PI) / 180; this.yaw = Math.atan2(-Math.cos(a), -Math.sin(a)); this.pitch = 0;
    this.frame();
  }
  /** Posição dos pés (para testes e para a IA conferir). */
  get position() { return { x: this.feet.x, y: this.feet.y, z: this.feet.z }; }

  private frame() {
    if (!this.active) return;
    const now = performance.now(), dt = Math.min(0.05, (now - this.last) / 1000); this.last = now;
    const solids = this.solids(), k = this.keys;
    const fwd = (k.has('KeyW') || k.has('ArrowUp') ? 1 : 0) - (k.has('KeyS') || k.has('ArrowDown') ? 1 : 0);
    const side = (k.has('KeyD') || k.has('ArrowRight') ? 1 : 0) - (k.has('KeyA') || k.has('ArrowLeft') ? 1 : 0);
    const speed = SPEED * (k.has('ShiftLeft') || k.has('ShiftRight') ? 2 : 1);
    const f = new THREE.Vector3(-Math.sin(this.yaw), 0, -Math.cos(this.yaw)), r = new THREE.Vector3(-f.z, 0, f.x);
    const move = f.multiplyScalar(fwd).add(r.multiplyScalar(side));
    if (move.lengthSq() > 0) {
      move.normalize().multiplyScalar(speed * dt);
      // tenta andar; se bater, desliza no eixo livre
      for (const m of [move, new THREE.Vector3(move.x, 0, 0), new THREE.Vector3(0, 0, move.z)]) {
        const L = m.length(); if (L < 1e-6) continue;
        if (!this.blocked(this.feet, m.clone().normalize(), L, solids)) { this.feet.add(m); break; }
      }
    }
    // gravidade e degraus
    const g = this.groundAt(this.feet.x, this.feet.z, this.feet.y + STEP, solids);
    const onGround = this.feet.y <= g + 0.02;
    if (onGround && k.has('Space')) this.vy = JUMP;
    this.vy -= GRAVITY * dt;
    this.feet.y += this.vy * dt;
    if (this.feet.y <= g) { this.feet.y = g; this.vy = 0; }
    const cam = this.vp.camera;
    cam.position.set(this.feet.x, this.feet.y + EYE, this.feet.z);
    cam.rotation.set(this.pitch, this.yaw, 0, 'YXZ');
  }
}
