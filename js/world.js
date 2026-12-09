/* ============================================================
   world.js — 맵 (아레나 · 안양역)
   · arena     : 눈 덮인 시가전 훈련 구역 (2층 건물 · 옥상 · 엄폐물)
   · anyang1st : 실제 OpenStreetMap 데이터(안양역)를 옮긴 도심 거리
   맵은 고를 때마다 새로 지어지고, 이전 맵은 dispose()로 통째로 걷어낸다.
   ============================================================ */
(function () {
  const U = LSF.U;

  const MAP_LABELS = { arena: '아레나', anyang1st: '안양역' };

  class World {
    constructor(scene, mapId) {
      this.outScene = scene;                 // 실제 씬 (조명·안개는 여기에)
      this.mapId = MAP_LABELS[mapId] ? mapId : 'arena';
      this.root = new THREE.Group();
      this.root.name = 'map-' + this.mapId;
      scene.add(this.root);
      this.scene = this.root;                // 모든 맵 지형은 이 그룹 아래에 들어간다
      this.colliders = [];                   // {minX,minY,minZ,maxX,maxY,maxZ,kind}
      this.rayMeshes = [];                   // 총알을 막는 지형
      this.spawns = [];
      this.barrels = [];                     // 🛢️ 폭발하는 파란 드럼통
      this.roofY = 6.6;
      this.bounds = { x0: -52, x1: 52, z0: -58, z1: 60 };
      if (this.mapId === 'anyang1st') this.buildAnyang();
      else this.buildArena();
      this.pruneSpawns();
    }

    /* 맵 이름 */
    static labelOf(id) { return MAP_LABELS[id] || MAP_LABELS.arena; }
    static isMap(id) { return !!MAP_LABELS[id]; }

    /* 다른 맵으로 갈 때 이전 맵 지형을 통째로 걷어낸다 */
    dispose() {
      if (!this.root) return;
      const cached = [];
      for (const k in U.matCache) cached.push(U.matCache[k]);
      this.root.traverse((o) => {
        if (!o.isMesh && !o.isPoints && !o.isLineSegments) return;
        if (o.geometry && o.geometry !== U._barrelGeo && !(o.geometry.userData && o.geometry.userData.shared)) o.geometry.dispose();
        const ms = Array.isArray(o.material) ? o.material : (o.material ? [o.material] : []);
        for (const m of ms) {
          if (cached.indexOf(m) >= 0) continue;      // 공용 재질·텍스처는 그대로 둔다
          m.dispose();
        }
      });
      this.outScene.remove(this.root);
      this.outScene.fog = null;
      this.root = null;
      this.scene = null;
      this.colliders.length = 0;
      this.rayMeshes.length = 0;
      this.spawns.length = 0;
      for (const b of this.barrels) b.live = false;
      this.barrels.length = 0;
    }

    /* -------- primitives -------- */
    box(w, h, d, x, y, z, mat, opts) {
      opts = opts || {};
      const m = new THREE.Mesh(U.unitBox(), mat);
      m.scale.set(w, h, d);
      m.position.set(x, y, z);
      if (opts.ry) m.rotation.y = opts.ry;
      if (opts.rx) m.rotation.x = opts.rx;
      if (opts.rz) m.rotation.z = opts.rz;
      m.castShadow = false; m.receiveShadow = false;
      this.scene.add(m);
      this.rayMeshes.push(m);
      if (opts.collide !== false) this.collideBox(x, y, z, w, h, d, opts.kind || 'solid');
      return m;
    }
    /* 간판·광고판 판 하나 (공유 평면 지오메트리) */
    panel(w, h, x, y, z, mat, ry) {
      const m = new THREE.Mesh(U.planeGeo(), mat);
      m.scale.set(w, h, 1);
      m.position.set(x, y, z);
      if (ry) m.rotation.y = ry;
      this.scene.add(m);                 // 간판은 얇은 판이라 총알을 막지 않는다
      return m;
    }
    collide(x, y, z, w, h, d, kind) { this.collideBox(x, y, z, w, h, d, kind || 'solid'); }
    collideBox(x, y, z, w, h, d, kind) {
      this.colliders.push({
        minX: x - w / 2, maxX: x + w / 2,
        minY: y - h / 2, maxY: y + h / 2,
        minZ: z - d / 2, maxZ: z + d / 2, kind: kind || 'solid'
      });
    }
    texMat(key, rx, ry) { return U.mat(key, Math.max(0.5, rx), Math.max(0.5, ry)); }

    wallSeg(x0, z0, x1, z1, y0, y1, matKey, t) {
      t = t || 0.3;
      const w = Math.abs(x1 - x0) + (Math.abs(x1 - x0) < 0.01 ? t : 0);
      const d = Math.abs(z1 - z0) + (Math.abs(z1 - z0) < 0.01 ? t : 0);
      const h = y1 - y0;
      const mat = this.texMat(matKey, Math.max(w, d) / 3.2, h / 3.2);
      return this.box(w, h, d, (x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2, mat);
    }

    window(x, y, z, w, h, axis) {
      const mat = new THREE.MeshLambertMaterial({ map: U.tex.window(), color: 0xffffff });
      const t = 0.08;
      const pane = axis === 'x'
        ? new THREE.Mesh(new THREE.BoxGeometry(t, h, w), mat)
        : new THREE.Mesh(new THREE.BoxGeometry(w, h, t), mat);
      pane.position.set(x, y, z);
      this.scene.add(pane); this.rayMeshes.push(pane);
    }

    slab(x0, x1, z0, z1, y, th, hole) {
      const mat = this.texMat('concreteDark', 4, 4);
      const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
      if (!hole) {
        this.box(x1 - x0, th, z1 - z0, cx, y, cz, mat, { kind: 'floor' });
        return;
      }
      if (hole.z0 > z0) this.box(x1 - x0, th, hole.z0 - z0, cx, y, (z0 + hole.z0) / 2, mat, { kind: 'floor' });
      if (hole.z1 < z1) this.box(x1 - x0, th, z1 - hole.z1, cx, y, (hole.z1 + z1) / 2, mat, { kind: 'floor' });
      const mz = (hole.z0 + hole.z1) / 2, md = hole.z1 - hole.z0;
      if (hole.x0 > x0) this.box(hole.x0 - x0, th, md, (x0 + hole.x0) / 2, y, mz, mat, { kind: 'floor' });
      if (hole.x1 < x1) this.box(x1 - hole.x1, th, md, (hole.x1 + x1) / 2, y, mz, mat, { kind: 'floor' });
    }

    /* -------- stairs -------- */
    stairs(x, z, dirX, dirZ, steps, rise, run, width, matKey) {
      const mat = this.texMat(matKey || 'concreteDark', 1, 1);
      const stepW = (!dirX ? width : run);
      const stepD = (!dirX ? run : width);
      for (let i = 0; i < steps; i++) {
        const cx = x + dirX * run * (i + 0.5);
        const cz = z + dirZ * run * (i + 0.5);
        const h = rise * (i + 1);
        this.box(stepW, h, stepD, cx, h / 2, cz, mat, { kind: 'step' });
      }
    }

    railing(x0, z0, x1, z1, y, h) {
      const mat = U.flat(0x7c8288);
      const len = Math.hypot(x1 - x0, z1 - z0);
      const ang = Math.atan2(x1 - x0, z1 - z0);
      const bar = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.05, len), mat);
      bar.position.set((x0 + x1) / 2, y + h, (z0 + z1) / 2);
      bar.rotation.y = ang; this.scene.add(bar);
      const n = Math.max(2, Math.round(len / 2.6));
      for (let i = 0; i <= n; i++) {
        const t = i / n;
        const p = new THREE.Mesh(new THREE.BoxGeometry(0.045, h, 0.045), mat);
        p.position.set(U.lerp(x0, x1, t), y + h / 2, U.lerp(z0, z1, t));
        this.scene.add(p);
      }
    }

    /* 모래주머니 진지 — 한 덩어리 벽 + 위에 몇 개만 얹어 그리기 횟수를 줄인다 */
    sandbags(cx, cz, rows, cols, ry) {
      const mat = this.texMat('sandbag', Math.max(0.5, cols / 5.8), Math.max(0.5, rows / 7));
      const w = cols * 0.66 + 0.2, d = 0.62, h = rows * 0.28;
      const g = new THREE.Group();
      const body = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
      body.position.y = h / 2; g.add(body);
      const bagG = new THREE.BoxGeometry(0.62, 0.3, 0.34);
      for (let i = 0; i < Math.min(4, cols); i++) {
        const b = new THREE.Mesh(bagG, mat);
        b.position.set((i - (Math.min(4, cols) - 1) / 2) * 0.68, h + 0.14, (i % 2 ? 0.05 : -0.05));
        b.rotation.y = (i % 2 ? 0.06 : -0.06);
        g.add(b);
      }
      const cap = new THREE.Mesh(new THREE.BoxGeometry(w, 0.05, d), U.flat(0xf1f7fc));
      cap.position.y = h + 0.32; g.add(cap);
      g.position.set(cx, 0, cz);
      g.rotation.y = ry || 0;
      this.scene.add(g);
      g.traverse(o => { if (o.isMesh) this.rayMeshes.push(o); });
      const cs = Math.abs(Math.cos(ry || 0)), sn = Math.abs(Math.sin(ry || 0));
      this.collideBox(cx, h / 2, cz, w * cs + d * sn, h, w * sn + d * cs);
    }

    groundShadow(x, z, w, d, op, ry) {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(w, d),
        new THREE.MeshBasicMaterial({ map: U.tex.shadow(), transparent: true, depthWrite: false, opacity: op || 0.5 }));
      m.rotation.x = -Math.PI / 2;
      m.rotation.z = ry || 0;
      m.position.set(x, 0.012, z);
      this.scene.add(m);
      return m;
    }

    crate(x, z, s, y, ry) {
      s = s || 1.0;
      const mat = this.texMat('wood', s / 1.2, s / 1.2);
      const m = this.box(s, s, s, x, (y || 0) + s / 2, z, mat, { ry: ry || 0 });
      this.snowCap(x, (y || 0) + s + 0.03, z, s * 0.97, s * 0.97, ry);
      return m;
    }

    barrel(x, z, matKey, y, ry) {
      const yy = y || 0;
      const ang = ry === undefined ? U.rand(0, Math.PI * 2) : ry;
      const b = {
        id: this.barrels.length, x: x, z: z, y: yy, ry: ang,
        hp: 3, maxHp: 3, live: true, removed: false,
        mesh: null, collider: null, r: 0.30, cy: yy + 0.45
      };
      this.barrels.push(b);
      this._placeBarrel(b);
      return b.mesh;
    }

    /* 드럼통 메시·충돌체를 세운다 (새 판 시작 때 되살릴 때도 쓴다) */
    _placeBarrel(b) {
      const m = new THREE.Mesh(U.barrelGeo(), U.barrelMat());
      m.position.set(b.x, b.y, b.z);
      m.rotation.y = b.ry;
      m.castShadow = false; m.receiveShadow = false;
      m.userData.barrel = b;
      this.scene.add(m);
      this.rayMeshes.push(m);
      this.collideBox(b.x, b.y + 0.45, b.z, 0.58, 0.90, 0.58, 'barrel');
      b.collider = this.colliders[this.colliders.length - 1];
      b.collider.barrel = b;
      b.mesh = m; b.live = true; b.removed = false; b.hp = b.maxHp;
    }

    /* 폭발한 드럼통을 씬·총알 판정·충돌에서 깔끔히 뺀다 */
    removeBarrel(b) {
      if (!b || b.removed) return;
      b.removed = true; b.live = false; b.hp = 0;
      if (b.mesh) {
        this.scene.remove(b.mesh);
        const i = this.rayMeshes.indexOf(b.mesh);
        if (i >= 0) this.rayMeshes.splice(i, 1);
        b.mesh.userData.barrel = null;
        b.mesh = null;
      }
      if (b.collider) {
        const ci = this.colliders.indexOf(b.collider);
        if (ci >= 0) this.colliders.splice(ci, 1);
        b.collider = null;
      }
    }

    /* 새 판 시작 — 터진 드럼통까지 전부 원래 자리에 되돌린다 */
    resetBarrels() {
      for (const b of this.barrels) {
        if (b.removed || !b.mesh) this._placeBarrel(b);
        else b.hp = b.maxHp;
      }
    }

    barrier(x, z, ry) {
      const mat = this.texMat('concrete', 1.2, 0.5);
      const g = new THREE.Group();
      const b = new THREE.Mesh(new THREE.BoxGeometry(2.0, 0.9, 0.45), mat);
      b.position.y = 0.45; g.add(b);
      const top = new THREE.Mesh(new THREE.BoxGeometry(2.0, 0.16, 0.75), mat);
      top.position.y = 0.98; g.add(top);
      g.position.set(x, 0, z); g.rotation.y = ry || 0;
      this.scene.add(g); g.traverse(o => { if (o.isMesh) this.rayMeshes.push(o); });
      const cs = Math.abs(Math.cos(ry || 0)), sn = Math.abs(Math.sin(ry || 0));
      this.collideBox(x, 0.55, z, 2.0 * cs + 0.45 * sn, 1.1, 2.0 * sn + 0.45 * cs);
      this.groundShadow(x, z, 2.6 * cs + 1.1 * sn, 2.6 * sn + 1.1 * cs, 0.4, ry);
      const cap = new THREE.Mesh(new THREE.BoxGeometry(1.98, 0.055, 0.72), U.flat(0xf1f7fc));
      cap.position.set(0, 1.08, 0); g.add(cap); this.rayMeshes.push(cap);
      return g;
    }

    car(x, z, ry, color) {
      const g = new THREE.Group();
      const body = new THREE.Mesh(new THREE.BoxGeometry(1.86, 0.62, 4.3), U.flat(color));
      body.position.y = 0.66; g.add(body);
      const cab = new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.6, 2.0), U.flat(color));
      cab.position.set(0, 1.2, -0.15); g.add(cab);
      const glassM = new THREE.MeshLambertMaterial({ color: 0x223038 });
      const ws = new THREE.Mesh(new THREE.BoxGeometry(1.62, 0.46, 0.06), glassM);
      ws.position.set(0, 1.24, 0.86); ws.rotation.x = -0.32; g.add(ws);
      const rs = ws.clone(); rs.position.z = -1.16; rs.rotation.x = 0.32; g.add(rs);
      const wheelG = new THREE.CylinderGeometry(0.34, 0.34, 0.24, 10);
      [[0.9, 1.35], [-0.9, 1.35], [0.9, -1.35], [-0.9, -1.35]].forEach(p => {
        const w = new THREE.Mesh(wheelG, U.flat(0x1b1d1f));
        w.rotation.z = Math.PI / 2; w.position.set(p[0], 0.34, p[1]); g.add(w);
      });
      const lightM = U.glow(0xffe9b0);
      [[0.62, 1], [-0.62, 1]].forEach(p => {
        const l = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.16, 0.06), lightM);
        l.position.set(p[0], 0.78, -2.16); g.add(l);
      });
      g.position.set(x, 0, z); g.rotation.y = ry || 0;
      this.scene.add(g); g.traverse(o => { if (o.isMesh) this.rayMeshes.push(o); });
      const cs = Math.abs(Math.cos(ry || 0)), sn = Math.abs(Math.sin(ry || 0));
      this.collideBox(x, 0.8, z, 1.9 * cs + 4.3 * sn, 1.6, 1.9 * sn + 4.3 * cs);
      this.groundShadow(x, z, 2.4 * cs + 4.8 * sn, 2.4 * sn + 4.8 * cs, 0.5, ry);
      const roofSnow = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.05, 1.86), U.flat(0xf1f7fc));
      roofSnow.position.set(0, 1.52, -0.15); g.add(roofSnow); this.rayMeshes.push(roofSnow);
      const hoodSnow = new THREE.Mesh(new THREE.BoxGeometry(1.74, 0.04, 1.5), U.flat(0xeef4fa));
      hoodSnow.position.set(0, 0.99, 1.35); g.add(hoodSnow); this.rayMeshes.push(hoodSnow);
      return g;
    }

    lamp(x, z, ry) {
      const ga = ry || 0;
      const g = new THREE.Group();
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.12, 5.6, 8), U.flat(0x4a4f55));
      pole.position.y = 2.8; g.add(pole);
      const arm = new THREE.Mesh(new THREE.BoxGeometry(1.3, 0.1, 0.12), U.flat(0x4a4f55));
      arm.position.set(0.6, 5.5, 0); g.add(arm);
      const head = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.16, 0.34), U.glow(0xfff0c8));
      head.position.set(1.15, 5.42, 0); g.add(head);
      const lampSnow = new THREE.Mesh(new THREE.BoxGeometry(0.72, 0.05, 0.36), U.flat(0xf1f7fc));
      lampSnow.position.set(1.15, 5.52, 0); g.add(lampSnow);
      g.position.set(x, 0, z); g.rotation.y = ga;
      this.scene.add(g);
      this.collideBox(x, 2.8, z, 0.3, 5.6, 0.3);
      return g;
    }

    tree(x, z, s, y) {
      s = s || 1;
      const yy = y || 0;
      const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.18 * s, 0.26 * s, 2.6 * s, 7), U.flat(0x4a3a2a));
      trunk.position.set(x, yy + 1.3 * s, z); this.scene.add(trunk); this.rayMeshes.push(trunk);
      const leafM = U.flat(0x35482c);
      for (let i = 0; i < 3; i++) {
        const c = new THREE.Mesh(new THREE.IcosahedronGeometry(1.15 * s * (1 - i * 0.18), 0), i === 2 ? U.flat(0xe9f1f8) : leafM);
        c.position.set(x + U.rand(-0.4, 0.4) * s, yy + (2.8 + i * 0.85) * s, z + U.rand(-0.4, 0.4) * s);
        this.scene.add(c);
      }
      this.collideBox(x, yy + 1.3 * s, z, 0.5, 2.6 * s, 0.5);
    }

    container(x, z, ry, color) {
      const mat = new THREE.MeshLambertMaterial({ map: U.tex.metal(), color });
      const g = new THREE.Group();
      const b = new THREE.Mesh(new THREE.BoxGeometry(2.5, 2.6, 6.1), mat);
      b.position.y = 1.3; g.add(b);
      /* 모서리 기둥 4개만 (앞뒤 판을 깔면 통짜로 검게 보임) */
      const frame = U.flat(0x3b4247);
      const postG = new THREE.BoxGeometry(0.14, 2.6, 0.14);
      [[-1.24, -3.0], [1.24, -3.0], [-1.24, 3.0], [1.24, 3.0]].forEach((p) => {
        const f = new THREE.Mesh(postG, frame);
        f.position.set(p[0], 1.3, p[1]); g.add(f);
      });
      g.position.set(x, 0, z); g.rotation.y = ry || 0;
      this.scene.add(g); g.traverse(o => { if (o.isMesh) this.rayMeshes.push(o); });
      const cs = Math.abs(Math.cos(ry || 0)), sn = Math.abs(Math.sin(ry || 0));
      this.collideBox(x, 1.3, z, 2.5 * cs + 6.1 * sn, 2.6, 2.5 * sn + 6.1 * cs);
      this.groundShadow(x, z, 3.2 * cs + 6.8 * sn, 3.2 * sn + 6.8 * cs, 0.5, ry);
      const contSnow = new THREE.Mesh(new THREE.BoxGeometry(2.44, 0.06, 6.02), U.flat(0xf1f7fc));
      contSnow.position.y = 2.63; g.add(contSnow); this.rayMeshes.push(contSnow);
      return g;
    }

    /* ---- 거리 가구 (안양역용 엄폐물) ---- */
    planter(x, z, ry) {
      const g = new THREE.Group();
      const pot = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.62, 0.66), this.texMat('concrete', 1.4, 0.6));
      pot.position.y = 0.31; g.add(pot);
      const soil = new THREE.Mesh(new THREE.BoxGeometry(1.28, 0.08, 0.48), U.flat(0x3a3730));
      soil.position.y = 0.63; g.add(soil);
      const bush = new THREE.Mesh(new THREE.IcosahedronGeometry(0.42, 0), U.flat(0x2f4a2c));
      bush.position.set(-0.3, 0.95, 0); bush.scale.set(1, 0.8, 0.9); g.add(bush);
      const bush2 = new THREE.Mesh(new THREE.IcosahedronGeometry(0.34, 0), U.flat(0x3a5a36));
      bush2.position.set(0.35, 0.9, 0.05); g.add(bush2);
      const snow = new THREE.Mesh(new THREE.BoxGeometry(1.44, 0.06, 0.6), U.flat(0xf1f7fc));
      snow.position.y = 0.66; g.add(snow);
      g.position.set(x, 0, z); g.rotation.y = ry || 0;
      this.scene.add(g); g.traverse(o => { if (o.isMesh) this.rayMeshes.push(o); });
      const cs = Math.abs(Math.cos(ry || 0)), sn = Math.abs(Math.sin(ry || 0));
      this.collideBox(x, 0.36, z, 1.5 * cs + 0.66 * sn, 0.72, 1.5 * sn + 0.66 * cs);
      return g;
    }

    bollard(x, z) {
      const m = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.13, 0.86, 8), U.flat(0x8d949b));
      m.position.set(x, 0.43, z); this.scene.add(m); this.rayMeshes.push(m);
      const cap = new THREE.Mesh(new THREE.SphereGeometry(0.12, 8, 6), U.flat(0xf1f7fc));
      cap.position.set(x, 0.87, z); this.scene.add(cap); this.rayMeshes.push(cap);
      this.collideBox(x, 0.43, z, 0.26, 0.86, 0.26);
    }

    /* 노점·가판대 — 낮은 엄폐물 + 천막 */
    stall(x, z, ry) {
      const g = new THREE.Group();
      const table = new THREE.Mesh(new THREE.BoxGeometry(1.8, 0.85, 0.9), this.texMat('wood', 1.6, 0.8));
      table.position.y = 0.43; g.add(table);
      const cloth = new THREE.Mesh(new THREE.BoxGeometry(1.86, 0.5, 0.96), U.flat(0x9c3b32));
      cloth.position.y = 0.3; g.add(cloth);
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.08, 2.1, 0.08), U.flat(0x6a6f74));
      post.position.set(-0.85, 1.05, -0.4); g.add(post);
      const post2 = post.clone(); post2.position.set(0.85, 1.05, -0.4); g.add(post2);
      const canopy = new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.08, 1.25), U.flat(0xd9b13f));
      canopy.position.set(0, 2.14, -0.02); canopy.rotation.x = 0.12; g.add(canopy);
      const cSnow = new THREE.Mesh(new THREE.BoxGeometry(2.08, 0.06, 1.2), U.flat(0xf1f7fc));
      cSnow.position.set(0, 2.19, -0.02); cSnow.rotation.x = 0.12; g.add(cSnow);
      g.position.set(x, 0, z); g.rotation.y = ry || 0;
      this.scene.add(g); g.traverse(o => { if (o.isMesh) this.rayMeshes.push(o); });
      const cs = Math.abs(Math.cos(ry || 0)), sn = Math.abs(Math.sin(ry || 0));
      this.collideBox(x, 0.52, z, 1.9 * cs + 1.0 * sn, 1.05, 1.9 * sn + 1.0 * cs);
      return g;
    }

    bench(x, z, ry) {
      const g = new THREE.Group();
      const seat = new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.1, 0.46), this.texMat('wood', 1.5, 0.4));
      seat.position.y = 0.45; g.add(seat);
      const back = new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.42, 0.08), this.texMat('wood', 1.5, 0.4));
      back.position.set(0, 0.68, -0.2); g.add(back);
      [[-0.7, 0.3], [0.7, 0.3], [-0.7, -0.2], [0.7, -0.2]].forEach(p => {
        const leg = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.45, 0.08), U.flat(0x4c5156));
        leg.position.set(p[0], 0.22, p[1]); g.add(leg);
      });
      const snow = new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.06, 0.46), U.flat(0xf1f7fc));
      snow.position.y = 0.52; g.add(snow);
      g.position.set(x, 0, z); g.rotation.y = ry || 0;
      this.scene.add(g); g.traverse(o => { if (o.isMesh) this.rayMeshes.push(o); });
      const cs = Math.abs(Math.cos(ry || 0)), sn = Math.abs(Math.sin(ry || 0));
      this.collideBox(x, 0.34, z, 1.7 * cs + 0.5 * sn, 0.68, 1.7 * sn + 0.5 * cs);
      return g;
    }

    /* 눈 쌓임 — 지붕·상자 위에 얇게 덮는 흰 판 (충돌 없음) */
    snowCap(x, y, z, w, d, ry) {
      const m = new THREE.Mesh(U.unitBox(), U.flat(0xf1f7fc));
      m.scale.set(w, 0.055, d);
      m.position.set(x, y, z);
      if (ry) m.rotation.y = ry;
      this.scene.add(m);
      return m;
    }
    /* 눈더미 — 낮게 퍼진 흰 덩어리 (장식, 충돌 없음) */
    snowDrift(x, z, r, h, ry) {
      const hh = h || r * 0.4;
      const m = new THREE.Mesh(new THREE.IcosahedronGeometry(r, 0), U.flat(0xe9f1f8));
      m.position.set(x, hh * 0.18, z);
      m.scale.set(1, hh / r, 0.85);
      m.rotation.y = ry || Math.random() * 6.28;
      this.scene.add(m); this.rayMeshes.push(m);
      return m;
    }

    /* 크리스마스 트리 — 소나무 층 + 눈 + 장식 + 별 */
    xmasTree(x, z, s, ry) {
      s = s || 1;
      const g = new THREE.Group();
      const snowM = U.flat(0xf1f7fc);
      const pineM = U.flat(0x1b5a33);
      const pineDk = U.flat(0x144227);

      const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.17 * s, 0.26 * s, 2.0 * s, 8), U.flat(0x4a3a28));
      trunk.position.y = 1.0 * s; g.add(trunk);

      const base = new THREE.Mesh(new THREE.IcosahedronGeometry(1.45 * s, 1), snowM);
      base.position.y = 0.16 * s; base.scale.set(1, 0.26, 1); g.add(base);

      for (let i = 0; i < 4; i++) {
        const r = (1.62 - i * 0.31) * s;
        const hh = (1.35 - i * 0.13) * s;
        const y = (1.55 + i * 0.82) * s;
        const cone = new THREE.Mesh(new THREE.ConeGeometry(r, hh, 12), i % 2 ? pineM : pineDk);
        cone.position.y = y; g.add(cone);
        const cap = new THREE.Mesh(new THREE.ConeGeometry(r * 0.995, hh * 0.34, 12), snowM);
        cap.position.y = y + hh * 0.33; g.add(cap);
      }

      const cols = [0xd32f2f, 0xf5c518, 0x2f7fd3, 0xf4f1e8, 0x35b06a, 0xd85aa8];
      const ornGeo = new THREE.SphereGeometry(0.078 * s, 6, 5);
      const lightGeo = new THREE.SphereGeometry(0.045 * s, 5, 4);
      const ornN = Math.round(10 * Math.min(1, s * 1.1));
      for (let i = 0; i < ornN; i++) {
        const layer = i % 4;
        const rr = (1.45 - layer * 0.29) * s * (0.55 + Math.random() * 0.42);
        const ang = Math.random() * Math.PI * 2;
        const o = new THREE.Mesh(ornGeo, U.flat(cols[i % cols.length]));
        o.position.set(Math.cos(ang) * rr, (1.45 + layer * 0.8 + Math.random() * 0.55) * s, Math.sin(ang) * rr);
        g.add(o);
      }
      const lightN = Math.round(5 * Math.min(1, s * 1.1));
      for (let i = 0; i < lightN; i++) {
        const ang = (i / lightN) * Math.PI * 2 + Math.random() * 0.3;
        const rr = (1.25 - (i % 4) * 0.26) * s;
        const l = new THREE.Mesh(lightGeo, U.glow(0xffe9a8));
        l.position.set(Math.cos(ang) * rr, (1.75 + (i % 4) * 0.8) * s, Math.sin(ang) * rr);
        g.add(l);
      }

      const star = new THREE.Mesh(new THREE.OctahedronGeometry(0.26 * s, 0), U.glow(0xffe066));
      star.position.y = 5.05 * s; star.scale.set(1, 1.35, 1); g.add(star);

      g.position.set(x, 0, z);
      if (ry) g.rotation.y = ry;
      this.scene.add(g);
      g.traverse(o => { if (o.isMesh) this.rayMeshes.push(o); });
      this.collideBox(x, 1.1 * s, z, 0.62 * s, 2.2 * s, 0.62 * s, 'tree');
      this.groundShadow(x, z, 4.0 * s, 4.0 * s, 0.4);
      return g;
    }

    /* 문 — 경첩에 매달린 금속 문짝 */
    door(x, z, axis, leafW, ry) {
      const h = 2.3;
      const mat = new THREE.MeshLambertMaterial({ map: U.tex.metal(), color: 0x9aa3aa });
      const edge = U.flat(0x3d4348);
      const g = new THREE.Group();
      const leaf = axis === 'x'
        ? new THREE.Mesh(new THREE.BoxGeometry(leafW, h, 0.055), mat)
        : new THREE.Mesh(new THREE.BoxGeometry(0.055, h, leafW), mat);
      if (axis === 'x') leaf.position.set(leafW / 2, h / 2, 0);
      else leaf.position.set(0, h / 2, leafW / 2);
      g.add(leaf);
      const rim = axis === 'x'
        ? new THREE.Mesh(new THREE.BoxGeometry(leafW, 0.06, 0.075), edge)
        : new THREE.Mesh(new THREE.BoxGeometry(0.075, 0.06, leafW), edge);
      rim.position.set(axis === 'x' ? leafW / 2 : 0, 0.03, axis === 'x' ? 0 : leafW / 2);
      g.add(rim);
      const knob = axis === 'x'
        ? new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.12, 0.09), U.flat(0xcfd6dc))
        : new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.12, 0.05), U.flat(0xcfd6dc));
      knob.position.set(
        axis === 'x' ? leafW - 0.12 : 0.06,
        1.05,
        axis === 'x' ? 0.06 : leafW - 0.12
      );
      g.add(knob);
      g.position.set(x, 0, z);
      g.rotation.y = ry || 0;
      this.scene.add(g);
      g.traverse(o => { if (o.isMesh) this.rayMeshes.push(o); });

      const th = Math.cos(ry || 0), sh = Math.sin(ry || 0);
      const N = 5, seg = leafW / N, thick = 0.075;
      for (let i = 0; i < N; i++) {
        const lx = (i + 0.5) * seg;
        const wx = axis === 'x' ? x + lx * th : x + lx * sh;
        const wz = axis === 'x' ? z - lx * sh : z + lx * th;
        const hw = axis === 'x'
          ? (Math.abs(th) * seg + Math.abs(sh) * thick) / 2
          : (Math.abs(sh) * seg + Math.abs(th) * thick) / 2;
        const hd = axis === 'x'
          ? (Math.abs(sh) * seg + Math.abs(th) * thick) / 2
          : (Math.abs(th) * seg + Math.abs(sh) * thick) / 2;
        this.collideBox(wx, h / 2, wz, Math.max(hw, 0.05) * 2, h, Math.max(hd, 0.05) * 2, 'door');
      }
      return g;
    }

    /* ============================================================
       공통 환경 (하늘·조명·눈)
       ============================================================ */
    env(fogNear, fogFar, groundSize, groundTex, groundRep, groundTint) {
      const S = this.scene;
      const skyGeo = new THREE.SphereGeometry(240, 24, 14);
      const skyMat = new THREE.ShaderMaterial({
        side: THREE.BackSide, depthWrite: false, fog: false,
        uniforms: {
          top: { value: new THREE.Color(0x51749b) },
          mid: { value: new THREE.Color(0xbccbda) },
          bot: { value: new THREE.Color(0xe9eef3) }
        },
        vertexShader: 'varying vec3 vP; void main(){ vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
        fragmentShader: 'uniform vec3 top; uniform vec3 mid; uniform vec3 bot; varying vec3 vP;' +
          'void main(){ float h = normalize(vP).y;' +
          ' vec3 c = h > 0.08 ? mix(mid, top, clamp((h-0.08)/0.7,0.0,1.0)) : mix(bot, mid, clamp((h+0.12)/0.2,0.0,1.0));' +
          ' gl_FragColor = vec4(c,1.0); }'
      });
      S.add(new THREE.Mesh(skyGeo, skyMat));
      this.outScene.fog = new THREE.Fog(0xd2dce6, fogNear, fogFar);

      S.add(new THREE.HemisphereLight(0xc6dcf0, 0x4a4636, 1.35));
      S.add(new THREE.AmbientLight(0x55606c, 0.35));
      const sun = new THREE.DirectionalLight(0xffeacb, 1.95);
      sun.position.set(-34, 52, 26); S.add(sun);
      const fill = new THREE.DirectionalLight(0x9fc0e0, 0.45);
      fill.position.set(28, 18, -30); S.add(fill);

      const gt = U.tex[groundTex]().clone();
      gt.needsUpdate = true;
      gt.repeat.set(groundRep, groundRep);
      const ground = new THREE.Mesh(new THREE.PlaneGeometry(groundSize, groundSize),
        new THREE.MeshLambertMaterial({ map: gt, color: groundTint || 0xffffff }));
      ground.rotation.x = -Math.PI / 2; ground.position.y = -0.03;
      S.add(ground); this.rayMeshes.push(ground);
    }

    /* 지면에 깔린 눈 */
    snowGround(size) {
      const t = U.tex.snow().clone();
      t.needsUpdate = true;
      t.repeat.set(size / 7, size / 7);
      const g = new THREE.Mesh(new THREE.PlaneGeometry(size, size), new THREE.MeshLambertMaterial({ map: t }));
      g.rotation.x = -Math.PI / 2; g.position.y = -0.032;
      this.scene.add(g); this.rayMeshes.push(g);
      return g;
    }

    /* 맵 경계 — 넘어가지 못하게 두르는 콘크리트 담장 */
    boundary(x0, x1, z0, z1, h) {
      const H = h || 5.2;
      const t = 1.1;
      const ny = H / 2;
      const mat = this.texMat('concrete', 6, 2);
      const seg = 26;
      const make = (ax, az, bx, bz) => {
        const n = Math.max(1, Math.round(Math.hypot(bx - ax, bz - az) / seg));
        for (let i = 0; i < n; i++) {
          const t0 = i / n, t1 = (i + 1) / n;
          const xa = U.lerp(ax, bx, t0), za = U.lerp(az, bz, t0);
          const xb = U.lerp(ax, bx, t1), zb = U.lerp(az, bz, t1);
          const w = Math.abs(xb - xa) + (Math.abs(xb - xa) < 0.01 ? t : 0);
          const d = Math.abs(zb - za) + (Math.abs(zb - za) < 0.01 ? t : 0);
          this.box(w, H, d, (xa + xb) / 2, ny, (za + zb) / 2, mat, { kind: 'wall' });
        }
      };
      make(x0, z0, x1, z0);
      make(x0, z1, x1, z1);
      make(x0, z0, x0, z1);
      make(x1, z0, x1, z1);
      /* 위에 덮인 눈 */
      const capMat = U.flat(0xf1f7fc);
      const cap = (w, d, x, z) => {
        const m = new THREE.Mesh(new THREE.BoxGeometry(w, 0.08, d), capMat);
        m.position.set(x, H + 0.04, z); this.scene.add(m); this.rayMeshes.push(m);
      };
      cap(Math.abs(x1 - x0) + t, t + 0.1, (x0 + x1) / 2, z0);
      cap(Math.abs(x1 - x0) + t, t + 0.1, (x0 + x1) / 2, z1);
      cap(t + 0.1, Math.abs(z1 - z0) + t, x0, (z0 + z1) / 2);
      cap(t + 0.1, Math.abs(z1 - z0) + t, x1, (z0 + z1) / 2);
      /* 모서리 기둥 4개만 */
      const pil = this.texMat('concreteDark', 1, 1);
      [[x0, z0], [x1, z0], [x0, z1], [x1, z1]].forEach((p) => {
        this.box(1.6, H + 0.5, 1.6, p[0], (H + 0.5) / 2, p[1], pil, { kind: 'wall' });
      });
    }

    /* ============================================================
       ARENA — 눈 덮인 시가지 (넓힌 전장 + 엄폐물)
       ============================================================ */
    buildArena() {
      this.bounds = { x0: -52, x1: 52, z0: -58, z1: 54 };
      this.menuCam = { r: 24, y: 9.5, tx: 0, tz: 4 };
      this.env(50, 168, 250, 'snow', 34);
      this.snowGround(0);   // env의 바닥이 이미 눈 — 추가 판 없음

      const S = this.scene;
      const B = this.bounds;

      /* ---- 도로 ---- */
      const roadMat = (() => {
        const t = U.tex.snowRoad().clone(); t.needsUpdate = true; t.repeat.set(5, 40);
        return new THREE.MeshLambertMaterial({ map: t });
      })();
      const road = new THREE.Mesh(new THREE.PlaneGeometry(13, 120), roadMat);
      road.rotation.x = -Math.PI / 2; road.position.set(0, 0.005, 1); S.add(road); this.rayMeshes.push(road);
      const cross = new THREE.Mesh(new THREE.PlaneGeometry(106, 11), roadMat);
      cross.rotation.x = -Math.PI / 2; cross.position.set(0, 0.006, 32); S.add(cross); this.rayMeshes.push(cross);
      const cross2 = new THREE.Mesh(new THREE.PlaneGeometry(106, 9), roadMat);
      cross2.rotation.x = -Math.PI / 2; cross2.position.set(0, 0.006, -34); S.add(cross2); this.rayMeshes.push(cross2);

      /* 보도 (0.14 높이) */
      const swMat = this.texMat('concrete', 3, 34);
      [[-8.75, 1, 4.5, 120], [8.75, 1, 4.5, 120]].forEach(p => {
        this.box(p[2], 0.28, p[3], p[0], 0.0, p[1], swMat, { kind: 'walk' });
      });
      const swMat2 = this.texMat('concrete', 30, 3);
      this.box(106, 0.28, 3.6, 0, 0, 24.6, swMat2, { kind: 'walk' });
      this.box(106, 0.28, 3.4, 0, 0, 39.4, swMat2, { kind: 'walk' });
      this.box(106, 0.28, 3.2, 0, 0, -27.2, swMat2, { kind: 'walk' });
      this.box(106, 0.28, 3.2, 0, 0, -40.6, swMat2, { kind: 'walk' });

      /* 차선 표시 */
      const mark = U.glow(0xd8d4b8);
      for (let z = -54; z < 58; z += 8) {
        const m = new THREE.Mesh(new THREE.PlaneGeometry(0.22, 4.2), mark);
        m.rotation.x = -Math.PI / 2; m.position.set(0, 0.012, z); S.add(m);
      }
      for (let i = 0; i < 7; i++) {
        const m = new THREE.Mesh(new THREE.PlaneGeometry(0.55, 5.6), mark);
        m.rotation.x = -Math.PI / 2; m.position.set(-4.6 + i * 1.55, 0.013, 27.2); S.add(m);
      }
      for (let i = 0; i < 7; i++) {
        const m = new THREE.Mesh(new THREE.PlaneGeometry(0.55, 4.6), mark);
        m.rotation.x = -Math.PI / 2; m.position.set(-4.6 + i * 1.55, 0.013, -30.4); S.add(m);
      }
      const lineMat = U.glow(0xe8e3c4);
      [-6.6, 6.6].forEach(x => {
        const m = new THREE.Mesh(new THREE.PlaneGeometry(0.14, 120), lineMat);
        m.rotation.x = -Math.PI / 2; m.position.set(x, 0.011, 1); S.add(m);
      });

      /* ---- 건물 ---- */
      const A = { x0: -30, x1: -15, z0: -24, z1: -6, h: 6.6 };
      this.building(A, { door: 'south', stair: 'south' });
      const Bb = { x0: 15, x1: 30, z0: -2, z1: 18, h: 6.6 };
      this.building(Bb, { door: 'west', stair: 'north' });
      const C = { x0: -32, x1: -16, z0: 4, z1: 20, h: 6.6 };
      this.building(C, { door: 'south', stair: 'south' });
      const D = { x0: 15, x1: 30, z0: -50, z1: -34, h: 6.6 };
      this.building(D, { door: 'west', stair: 'north' });

      /* 단층 상가 */
      this.shop(-44, -40.2, -22, -8);

      /* ---- 엄폐물 ---- */
      // 모래주머니 진지
      this.sandbags(0, 24.2, 3, 7, 0);
      this.sandbags(-7.4, -18, 2, 5, Math.PI / 2);
      this.sandbags(9.4, 14.5, 2, 5, Math.PI / 2);
      this.sandbags(-28.5, 30.4, 3, 6, 0);
      this.sandbags(18.5, 30.0, 3, 6, 0.4);
      this.sandbags(-14.0, -30.6, 2, 5, 0.1);
      this.sandbags(34.0, -18.0, 2, 5, Math.PI / 2);
      this.sandbags(-36.0, 8.0, 2, 5, Math.PI / 2);
      this.sandbags(26.0, 42.0, 2, 5, 0.2);

      // 상자 · 드럼통
      this.crate(-6.9, 6.2, 1.1); this.crate(-7.4, 7.6, 0.9); this.crate(-12.2, -28.0, 1.0);
      this.crate(7.2, 4.0, 1.0); this.crate(7.0, 5.3, 0.85); this.crate(-20.0, 14.6, 1.0);
      this.crate(22.0, -4.0, 1.15); this.crate(-8.0, 20.0, 1.0); this.crate(-9.2, 20.4, 0.8, 1.0);
      this.crate(11.6, 25.0, 1.0); this.crate(40.0, 6.0, 1.1); this.crate(41.2, 7.4, 0.9);
      this.crate(-40.0, 20.0, 1.0); this.crate(-41.4, 21.2, 0.85); this.crate(2.0, -46.0, 1.05);
      this.crate(0.6, -46.6, 0.9); this.crate(44.0, -10.0, 1.0); this.crate(-2.0, 44.0, 1.0);
      this.barrel(-6.6, 9.4); this.barrel(-7.3, 9.9); this.barrel(20.4, -8.4); this.barrel(9.4, 1.2);
      this.barrel(-24.0, 26.0); this.barrel(34.0, 24.0); this.barrel(12.0, -44.0); this.barrel(-44.0, -16.0);
      this.barrel(-12.4, -12.6); this.barrel(13.0, 3.6); this.barrel(13.8, 4.6); this.barrel(1.8, -34.2);
      this.barrel(-19.4, 30.6);

      // 콘크리트 방벽
      this.barrier(0, 6.0, 0.06); this.barrier(2.4, 16.4, -0.1);
      this.barrier(-2.8, -10.0, 0.14); this.barrier(20.0, 32.4, Math.PI / 2);
      this.barrier(-34.0, 26.0, 0.0); this.barrier(36.0, 0.0, Math.PI / 2);
      this.barrier(-10.0, -24.0, 0.0); this.barrier(28.0, -26.0, 0.3);
      this.barrier(-30.0, -44.0, Math.PI / 2); this.barrier(6.0, 34.0, 0.0);

      // 차량
      this.car(-4.2, 12.5, 0.05, 0x3c4a58);
      this.car(3.9, -14.0, Math.PI + 0.03, 0x5a3b38);
      this.car(-3.0, 40.0, Math.PI / 2, 0x4a4f42);
      this.car(4.6, 48.0, -Math.PI / 2 + 0.04, 0x6b6f76);
      this.car(-4.4, -40.0, 0.02, 0x2f3b33);
      this.car(38.0, 34.0, Math.PI, 0x7a3a3a);
      this.car(-38.0, -36.0, 0.06, 0x394b5c);
      this.car(2.6, 22.0, Math.PI / 2, 0x3c4a58);

      // 컨테이너
      this.container(-46.0, 34.0, 0.0, 0xb4533a);
      this.container(-46.0, 40.2, 0.06, 0x3f7d99);
      this.container(46.0, -34.0, Math.PI / 2, 0x6d8a55);
      this.container(24.0, -52.0, 0.0, 0xa8724a);

      // 가로등 · 나무 · 거리 가구
      this.lamp(-10.4, 22.0, 0); this.lamp(10.4, 2.0, Math.PI); this.lamp(-10.4, -18.0, 0);
      this.lamp(10.4, 44.0, Math.PI); this.lamp(-10.4, -44.0, 0); this.lamp(24.0, 24.0, Math.PI / 2);
      this.lamp(-24.0, 24.0, -Math.PI / 2);
      this.tree(-12.2, 22.6, 1.0); this.tree(11.4, -6.0, 0.9); this.tree(-12.4, 38.6, 1.1);
      this.tree(12.2, 36.0, 0.95); this.tree(-12.0, -36.0, 0.9);
      this.planter(6.0, -22.0, Math.PI / 2); this.planter(-6.0, -28.0, Math.PI / 2);
      this.planter(18.0, 6.0, 0); this.planter(-18.0, 12.0, 0);
      this.stall(30.0, 26.0, 0.2); this.stall(-20.0, -32.0, -0.3);
      this.bench(-8.0, 30.0, 0); this.bench(8.0, 30.0, Math.PI);

      /* ---- 크리스마스 ---- */
      this.xmasTree(0, 33.6, 1.3, 0.25);
      this.xmasTree(-24.8, -4.0, 0.78);
      this.xmasTree(12.6, 21.0, 0.66);
      this.xmasTree(40.0, -20.0, 0.7);
      this.xmasTree(-40.0, 40.0, 0.62);

      this.snowDrift(-6.4, 8.0, 1.5, 0.42);
      this.snowDrift(-8.0, -8.5, 1.8, 0.5);
      this.snowDrift(6.6, -9.4, 1.7, 0.46);
      this.snowDrift(-12.5, -5.6, 2.1, 0.55);
      this.snowDrift(12.2, 1.4, 2.0, 0.52);
      this.snowDrift(2.6, 27.4, 2.4, 0.6);
      this.snowDrift(-3.8, 30.6, 1.9, 0.5);
      this.snowDrift(9.8, 34.4, 1.6, 0.44);
      this.snowDrift(-16.4, 21.2, 2.2, 0.56);
      this.snowDrift(17.6, -3.0, 2.3, 0.58);
      this.snowDrift(0.6, -19.0, 2.0, 0.5);
      this.snowDrift(20.4, 25.0, 1.7, 0.46);
      this.snowDrift(-30.0, -40.0, 2.2, 0.5);
      this.snowDrift(44.0, 12.0, 2.0, 0.5);
      this.snowDrift(-44.0, -30.0, 1.9, 0.46);

      this.buildSnow(640);

      /* 옥상 가구 */
      this.crate(-22.0, -20.0, 1.1, this.roofY);
      this.crate(20.0, 14.0, 1.0, this.roofY);
      this.crate(-22.0, 16.0, 1.0, this.roofY);
      this.crate(24.0, -40.0, 1.0, this.roofY);
      this.sandbags(-18.0, -22.0, 1, 4, 0);
      this.crate(6.0, 32.0, 1.0);

      /* 경계 담장 */
      this.boundary(B.x0, B.x1, B.z0, B.z1, 5.2);

      /* ---- 스폰 ---- */
      this.spawns = [
        { x: 0, y: 0, z: 20, yaw: Math.PI },
        { x: 0, y: 0, z: -2, yaw: Math.PI },
        { x: -9.0, y: 0, z: -14, yaw: -Math.PI / 2 },
        { x: 9.0, y: 0, z: 24, yaw: Math.PI },
        { x: -19.0, y: 0, z: 14.4, yaw: 0 },
        { x: 11.2, y: 0, z: 14.0, yaw: -Math.PI / 2 },
        { x: -21.0, y: 6.75, z: -18.0, yaw: 0.4 },
        { x: 20.0, y: 6.75, z: 12.0, yaw: -0.8 },
        { x: 0, y: 0, z: -30, yaw: 0 },
        { x: 16.0, y: 0, z: 33.0, yaw: -Math.PI / 2 },
        { x: -24.0, y: 0, z: 34.0, yaw: Math.PI },
        { x: 34.0, y: 0, z: 8.0, yaw: -Math.PI / 2 },
        { x: -36.0, y: 0, z: -14.0, yaw: Math.PI / 2 },
        { x: 8.0, y: 0, z: -44.0, yaw: 0 },
        { x: -8.0, y: 0, z: 46.0, yaw: Math.PI },
        { x: 44.0, y: 0, z: 30.0, yaw: -Math.PI / 2 },
        { x: -44.0, y: 0, z: 44.0, yaw: Math.PI / 2 }
      ];
      this.start = { x: 0, y: 0, z: 20, yaw: Math.PI };
    }

    /* ============================================================
       ANYANG 1ST — 실제 지도 데이터 (js/map_anyang.js)
       ============================================================ */
    buildAnyang() {
      const D = (LSF.MAP_DATA && LSF.MAP_DATA.anyang1st) || null;
      const half = D && D.half ? D.half : 80;
      this.bounds = { x0: -half, x1: half, z0: -half, z1: half };
      this.menuCam = { r: 52, y: 34, ty: 9, tx: -4, tz: -44 };
      this.env(70, 260, half * 3.0, 'snow', half / 2.6, 0xc2ccd6);

      if (!D) {
        /* 데이터가 없을 때를 대비한 최소한의 사각 경기장 */
        this.boundary(-half, half, -half, half, 5.2);
        this.spawns = [{ x: 0, y: 0, z: 12, yaw: Math.PI }, { x: -14, y: 0, z: -12, yaw: 0 }];
        this.start = this.spawns[0];
        this.buildSnow(420);
        return;
      }
      /* ---- 도로면 (월드 좌표 UV로 이어 붙인 한 장의 메쉬) ---- */
      const roadMat = new THREE.MeshLambertMaterial({ map: U.tex.snowRoad(), color: 0xaab4bd });
      const sideMat = new THREE.MeshLambertMaterial({ map: U.tex.concrete(), color: 0xe6edf3 });
      const asphalt = { pos: [], uv: [] };
      const walk = { pos: [], uv: [] };
      const PUSH = (arr, x, y, z, u, v) => { arr.pos.push(x, y, z); arr.uv.push(u, v); };

      const quad = (arr, a, b, c, d, y) => {
        /* a,b,c,d = [x,z] 시계방향 */
        const uvs = (p) => [p[0] / 9, p[1] / 9];
        const p0 = uvs(a), p1 = uvs(b), p2 = uvs(c), p3 = uvs(d);
        PUSH(arr, a[0], y, a[1], p0[0], p0[1]);
        PUSH(arr, b[0], y, b[1], p1[0], p1[1]);
        PUSH(arr, c[0], y, c[1], p2[0], p2[1]);
        PUSH(arr, a[0], y, a[1], p0[0], p0[1]);
        PUSH(arr, c[0], y, c[1], p2[0], p2[1]);
        PUSH(arr, d[0], y, d[1], p3[0], p3[1]);
      };
      const strip = (arr, ax, az, bx, bz, off, width, y) => {
        const dx = bx - ax, dz = bz - az;
        const L = Math.hypot(dx, dz) || 1e-6;
        const nx = -dz / L, nz = dx / L;
        const a0 = [ax + nx * off, az + nz * off], b0 = [bx + nx * off, bz + nz * off];
        const a1 = [ax + nx * (off + width), az + nz * (off + width)];
        const b1 = [bx + nx * (off + width), bz + nz * (off + width)];
        quad(arr, a0, b0, b1, a1, y);
      };

      for (const rd of D.roads) {
        const w = rd.w, hw = w / 2;
        for (let i = 0; i < rd.p.length - 1; i++) {
          const a = rd.p[i], b = rd.p[i + 1];
          const dx = b[0] - a[0], dz = b[1] - a[1];
          const L = Math.hypot(dx, dz) || 1e-6;
          const nx = -dz / L, nz = dx / L;
          quad(asphalt,
            [a[0] + nx * hw, a[1] + nz * hw], [b[0] + nx * hw, b[1] + nz * hw],
            [b[0] - nx * hw, b[1] - nz * hw], [a[0] - nx * hw, a[1] - nz * hw], 0.006);
          /* 양쪽 보도 */
          if (rd.k !== 'pedestrian') {
            strip(walk, a[0], a[1], b[0], b[1], hw, 3.0, 0.1);
            strip(walk, a[0], a[1], b[0], b[1], -hw - 3.0, 3.0, 0.1);
          }
        }
      }

      const bake = (arr, mat, order) => {
        if (!arr.pos.length) return;
        const g = new THREE.BufferGeometry();
        g.setAttribute('position', new THREE.Float32BufferAttribute(arr.pos, 3));
        g.setAttribute('uv', new THREE.Float32BufferAttribute(arr.uv, 2));
        const n = new Float32Array(arr.pos.length);
        for (let i = 1; i < n.length; i += 3) n[i] = 1;
        g.setAttribute('normal', new THREE.BufferAttribute(n, 3));
        g.computeBoundingSphere();
        const m = new THREE.Mesh(g, mat);
        m.renderOrder = order || 0;
        this.scene.add(m); this.rayMeshes.push(m);
      };
      bake(walk, sideMat, 0);
      bake(asphalt, roadMat, 1);

      /* 차선·횡단보도 — 하나의 메쉬로 합쳐 그린다 (저사양) */
      const lane = { pos: [], uv: [] };
      const rectQuad = (arr, cx, cz, lenAlong, lenAcross, ang, y) => {
        const ux = Math.cos(ang), uz = Math.sin(ang);
        const nx = -uz, nz = ux;
        const hl = lenAlong / 2, hw = lenAcross / 2;
        const a = [cx - ux * hl - nx * hw, cz - uz * hl - nz * hw];
        const b = [cx + ux * hl - nx * hw, cz + uz * hl - nz * hw];
        const c = [cx + ux * hl + nx * hw, cz + uz * hl + nz * hw];
        const d = [cx - ux * hl + nx * hw, cz - uz * hl + nz * hw];
        quad(arr, a, b, c, d, y);
      };
      for (const rd of D.roads) {
        if (rd.w < 9) continue;
        for (let i = 0; i < rd.p.length - 1; i++) {
          const a = rd.p[i], b = rd.p[i + 1];
          const L = Math.hypot(b[0] - a[0], b[1] - a[1]);
          if (L < 2) continue;
          const ux = (b[0] - a[0]) / L, uz = (b[1] - a[1]) / L;
          const ang = Math.atan2(uz, ux);
          const dx = Math.floor(L / 11);
          for (let k = 0; k < dx; k++) {
            const t = (k + 0.5) / dx;
            rectQuad(lane, a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, 3.4, 0.16, ang, 0.014);
          }
        }
      }

      /* 횡단보도 — 차선 방향으로 긴 흰 줄무늬 */
      for (const cw of D.crosswalks) {
        const ux = Math.cos(cw.ry), uz = Math.sin(cw.ry);
        const nx = -uz, nz = ux;
        const N = Math.max(4, Math.round(cw.w / 0.85));
        for (let i = 0; i < N; i++) {
          const o = (i - (N - 1) / 2) * 0.85;
          rectQuad(lane, cw.x + nx * o, cw.z + nz * o, cw.len, 0.42, cw.ry, 0.016);
        }
      }
      bake(lane, new THREE.MeshBasicMaterial({ color: 0xdfe6ec }), 2);

      /* ---- 건물 ---- */
      const facades = ['facade0', 'facade1', 'facade2'];
      const shops = ['shopfront0', 'shopfront1', 'shopfront2'];
      D.buildings.forEach((b, i) => {
        if (b.k === 'train_station') { this.anyangStation(b); return; }
        if (b.k === 'ent6') { this.anyangEnter6(b); return; }
        if (b.k === 'terminal') { this.anyangTerminal(b); return; }
        if (b.k === 'block') { this.anyangBlock(b, i); return; }
        this.anyangBuilding(b, i, facades[i % 3], shops[i % 3]);
      });

      /* ---- 가로등 ---- */
      for (const l of D.lamps) this.lamp(l.x, l.z, l.ry);

      /* ---- 거리 엄폐물 ---- */
      for (const p of D.props) {
        const ry = p.ry || 0;
        switch (p.t) {
          case 'car': this.car(p.x, p.z, ry, U.pick([0x3c4a58, 0x5a3b38, 0x4a4f42, 0x6b6f76, 0x7a3a3a])); break;
          case 'crate': this.crate(p.x, p.z, 1.0 * (p.s || 1), 0, ry); break;
          case 'barrel': this.barrel(p.x, p.z, 'rustMetal', 0, ry); break;
          case 'barrier': this.barrier(p.x, p.z, ry); break;
          case 'sandbag': this.sandbags(p.x, p.z, 2, 4, ry); break;
          case 'container': this.container(p.x, p.z, ry, U.pick([0xb4533a, 0x3f7d99, 0xb28a52, 0x6d8a55])); break;
          case 'planter': this.planter(p.x, p.z, ry); break;
          case 'bollard': this.bollard(p.x, p.z); break;
          case 'stall': this.stall(p.x, p.z, ry); break;
          case 'bench': this.bench(p.x, p.z, ry); break;
          case 'tree': this.tree(p.x, p.z, 0.9 * (p.s || 1)); break;
          default: this.crate(p.x, p.z, 0.9, 0, ry);
        }
      }

      /* ---- 크리스마스 장식 ---- */
      this.xmasTree(-2.5, -8.0, 1.15, 0.2);
      this.xmasTree(52, 30, 0.8);

      /* ---- 카카오 로드뷰로 확인한 거리 풍경 ---- */
      const S = D.street;
      if (S) {
        /* 버스 정류장 쉘터 + 역 앞 버스들 */
        for (const sh of (S.shelters || [])) this.busShelter(sh.x, sh.z, sh.ry, sh.name, sh.code);
        for (const bs of (S.buses || [])) this.bus(bs.x, bs.z, bs.ry, bs.k);
        /* 신호등 */
        for (const lt of (S.lights || [])) this.trafficLight(lt.x, lt.z, lt.ry);
        /* 공사 현장 — 가림막 + 타워크레인 + 철골 골조 */
        const C = S.construction;
        if (C) {
          this.hoarding(C.x0, C.z0, C.x1, C.z0);
          this.hoarding(C.x1, C.z0, C.x1, C.z1);
          this.hoarding(C.x0, C.z1, C.x0, C.z0);
          this.crane(C.cx, C.cz, 0.6, C.ch || 34);
          /* 올라가는 철골 골조 (기둥 + 슬래브) */
          const fw = 16, fd = 14, cols = [-1, -0.34, 0.34, 1];
          for (let f = 0; f < 3; f++) {
            const fy = 3.2 + f * 3.4;
            for (const cx of cols) for (const cz of cols) {
              this.box(0.5, 3.4, 0.5, C.x1 - 12 + cx * fw / 2, fy - 1.7, C.z0 + 18 + cz * fd / 2, this.texMat('concreteDark', 0.6, 2));
            }
            this.box(fw + 1, 0.4, fd + 1, C.x1 - 12, fy, C.z0 + 18, this.texMat('concrete', 4, 3));
          }
          for (let i = 0; i < 3; i++) this.container(C.x1 - 6 + i * 3.2, C.z0 + 4, 0.1, U.pick([0xb4533a, 0x3f7d99, 0x6d8a55]));
        }
        /* 안양1번가 아치 */
        if (S.arch) this.arch(S.arch.x, S.arch.z, S.arch.ry, S.arch.text);
        /* 상가 세로 간판 */
        for (const sg of (S.signs || [])) this.shopSign(sg.x, sg.y, sg.z, sg.text, { bg: sg.bg, fg: sg.fg }, sg.ry);
      }

      /* ---- 경계 ---- */
      this.boundary(-half, half, -half, half, 4.6);

      /* ---- 스폰 ---- */
      this.spawns = (D.spawns || []).map(s => ({ x: s.x, y: s.y || 0, z: s.z, yaw: s.yaw || 0 }));
      this.start = this.spawns[0] || { x: 0, y: 0, z: 0, yaw: 0 };
      /* 시작 지점은 지도 한가운데 쪽이 보기 좋다 */
      let best = 1e9;
      for (const s of this.spawns) {
        const d = Math.hypot(s.x, s.z);
        if (d < best) { best = d; this.start = s; }
      }

      this.buildSnow(760);
    }

    /* 안양역 건물 한 채 — 1층 상가 + 위층 사무실/주거 */
    anyangBuilding(b, i, facadeKey, shopKey) {
      const w = b.w, d = b.d;
      const lv = U.clamp(Math.round(b.lv || 3), 2, 5);
      const gh = 3.6;                       // 1층(상가) 높이
      const fh = 2.9;                       // 위층 높이
      const H = gh + (lv - 1) * fh;
      const x = b.x, z = b.z;
      const wall = U.mat(facadeKey, Math.max(1, w / 6.5), Math.max(1, (lv - 1)));
      const shop = U.mat(shopKey, Math.max(1, w / 5.0), 1);

      /* 위층 본체 */
      const bodyH = Math.max(1.2, H - gh);
      this.box(w, bodyH, d, x, gh + bodyH / 2, z, wall, { collide: false });
      /* 1층 상가 띠 (살짝 튀어나오게) */
      this.box(w + 0.34, gh, d + 0.34, x, gh / 2, z, shop, { collide: false });
      /* 하나의 충돌 박스로 건물 전체를 막는다 */
      this.collideBox(x, H / 2, z, w + 0.34, H, d + 0.34, 'building');

      /* 지붕 슬래브 + 눈 + 옥상 물탱크 */
      this.box(w + 0.5, 0.26, d + 0.5, x, H + 0.13, z, this.texMat('concreteDark', 3, 3), { collide: false });
      this.snowCap(x, H + 0.29, z, w + 0.2, d + 0.2);
      if (lv >= 4 && (i % 3) === 0) {
        const tw = Math.min(2.4, w * 0.3);
        this.box(tw, 1.5, tw, x + w * 0.22, H + 0.95, z - d * 0.18, this.texMat('metal', 1, 1), { collide: false });
        this.snowCap(x + w * 0.22, H + 1.72, z - d * 0.18, tw, tw);
      }
      /* 옥상 난간 */
      const pr = 0.55, pt = 0.22;
      const py = H + 0.26 + pr / 2;
      this.box(w + 0.5, pr, pt, x, py, z - d / 2 - 0.14, this.texMat('concrete', 3, 1), { collide: false });
      this.box(w + 0.5, pr, pt, x, py, z + d / 2 + 0.14, this.texMat('concrete', 3, 1), { collide: false });
      this.box(pt, pr, d + 0.5, x - w / 2 - 0.14, py, z, this.texMat('concrete', 1, 2), { collide: false });
      this.box(pt, pr, d + 0.5, x + w / 2 + 0.14, py, z, this.texMat('concrete', 1, 2), { collide: false });

      /* 간판 — 상가 1층 위 띠 (네온 박스) */
      if (b.k === 'commercial' || b.k === 'yes') {
        const cols = [0xff8a3d, 0xffd166, 0x63d2ff, 0xff5d73, 0x9dff8a];
        const col = cols[i % cols.length];
        const face = (i % 2) ? 1 : -1;                 // 남/북 면 중 하나
        const sw = w * 0.72, sh = 0.9;
        const sign = new THREE.Mesh(new THREE.BoxGeometry(sw, sh, 0.18),
          new THREE.MeshBasicMaterial({ color: col }));
        sign.position.set(x, gh + 0.55, z + face * (d / 2 + 0.26));
        this.scene.add(sign); this.rayMeshes.push(sign);
        const glowEdge = new THREE.Mesh(new THREE.BoxGeometry(sw + 0.16, 0.1, 0.22),
          new THREE.MeshBasicMaterial({ color: 0xfff3d0 }));
        glowEdge.position.set(x, gh + 0.55 + sh / 2, z + face * (d / 2 + 0.26));
        this.scene.add(glowEdge);
      }

      /* 가게 앞 어닝 */
      if ((i % 4) === 1) {
        const aw = new THREE.Mesh(new THREE.BoxGeometry(w * 0.55, 0.1, 1.3), U.flat(0x8d3b32));
        aw.position.set(x, gh - 0.5, z + d / 2 + 0.6);
        aw.rotation.x = -0.12;
        this.scene.add(aw); this.rayMeshes.push(aw);
        this.snowCap(x, gh - 0.42, z + d / 2 + 0.6, w * 0.55, 1.24);
      }
    }

    /* ============================================================
       안양역 랜드마크 — 카카오 로드뷰(2025.11~12 촬영) 참고
       · 역: 유리 커튼월 · 낡은 목재 슬랫 벽 · 캐노피 · 자전거 거치대
       · 엔터식스: 어두운 화강암 + ENTER 6 + 롯데하이마트 현수막
       · 시외버스정류장 · 정류장 쉘터 · 경기도 적색버스 · 시내버스
       · 공사 가림막 + 타워크레인 · 안양1번가 아치 · 한글 간판
       ============================================================ */

    /* 방향이 있는 충돌 박스 — 회전한 폭/깊이를 AABB로 감싼다 */
    obb(x, z, w, d, h, ry, yBase) {
      const cs = Math.abs(Math.cos(ry || 0)), sn = Math.abs(Math.sin(ry || 0));
      const y0 = yBase || 0;
      this.collideBox(x, y0 + h / 2, z, w * cs + d * sn, h, w * sn + d * cs, 'solid');
    }
    /* 그룹 로컬 좌표 → 월드 좌표 */
    lp(x, z, ry, lx, lz) {
      const c = Math.cos(ry || 0), s = Math.sin(ry || 0);
      return [x + lx * c + lz * s, z - lx * s + lz * c];
    }

    /* ---- 안양역사 (유리 돔 + 슬랫 벽 + 자전거 거치대) ---- */
    anyangStation(b) {
      const x = b.x, z = b.z, w = b.w || 77, d = b.d || 10.1;
      const zf = z + d / 2;                       // 광장 쪽(남쪽) 면
      const H = 15.6;
      /* 1) 아래층 — 콘크리트 + 낡은 목재 슬랫 */
      this.box(w, 4.6, d, x, 2.3, z, this.texMat('slatWall', w / 13, 1.5), { collide: false });
      /* 2) 위층 — 유리 커튼월 덩어리 */
      this.box(w - 3.0, 10.6, d - 1.2, x, 4.6 + 5.3, z - 0.2,
        this.texMat('stationGlass', w / 15, 2.1), { collide: false });
      /* 3) 경사진 유리 지붕 + 처마 띠 */
      this.box(w + 2.6, 0.36, d + 4.2, x, H + 0.2, z + 1.2,
        this.texMat('stationGlass', w / 15, 0.5), { collide: false, rx: -0.1 });
      this.box(w + 3.2, 0.5, 0.7, x, 4.95, zf + 0.1, U.flat(0xe4ebf1), { collide: false });
      /* 4) '안양역 / Anyang Station' 간판 */
      this.box(27, 3.9, 0.4, x - 2, 13.0, -68.35, U.flat(0x0f1c28), { collide: false });
      this.panel(26, 3.5, x - 2, 13.0, -68.10,
        U.signMat('안양역', { sub: 'Anyang Station', bg: '#0f1c28', fg: '#ffffff', w: 1024, h: 160, scale: 0.92 }));
      /* 5) 출입구 캐노피 — 얇은 지붕 + 기둥 */
      const cw = 26, cx = x - 8, cz = zf + 3.6;
      this.box(cw, 0.24, 7.4, cx, 5.1, cz, U.flat(0xdbe7ef), { collide: false });
      this.box(cw, 0.34, 0.42, cx, 5.28, cz + 3.5, U.flat(0xbcc8d2), { collide: false });
      for (let i = 0; i < 5; i++) {
        const px = cx - cw / 2 + 1.3 + i * (cw - 2.6) / 4;
        this.box(0.3, 5.0, 0.3, px, 2.5, cz + 3.3, this.texMat('metal', 0.5, 3));
      }
      /* 6) 유리 출입문 띠 */
      this.box(17, 3.4, 0.4, cx, 1.7, zf + 0.22, U.mat('glass', 9, 2), { collide: false });
      /* 7) 자전거 거치대 — 실루엣 판 두 줄 */
      const bikeMat = new THREE.MeshBasicMaterial({ map: U.bikeTex(), transparent: true, alphaTest: 0.35, side: THREE.DoubleSide, toneMapped: false });
      for (let r = 0; r < 2; r++) {
        const bx = x - w * 0.33 + r * 27;
        this.panel(24, 1.3, bx, 0.98, zf + 2.1, bikeMat);
        this.panel(24, 1.3, bx, 0.98, zf + 4.1, bikeMat);
        this.box(24, 0.14, 0.26, bx, 0.86, zf + 2.1, U.flat(0x6d737a), { collide: false });
        this.box(24, 0.14, 0.26, bx, 0.86, zf + 4.1, U.flat(0x6d737a), { collide: false });
        this.collideBox(bx, 0.7, zf + 3.1, 24, 1.4, 2.4, 'solid');
      }
      /* 8) 파란 역 안내판 (플랫폼 안내) */
      const sx = x + w * 0.33;
      this.box(0.22, 3.4, 0.22, sx, 1.7, zf + 2.6, this.texMat('metal', 0.4, 2));
      this.panel(2.6, 1.6, sx, 3.1, zf + 2.45,
        U.signMat('안양역', { sub: '1호선 · 경부선', bg: '#12408f', fg: '#ffffff', w: 512, h: 320, scale: 0.9 }));
      /* 9) 건물 전체 충돌 */
      this.collideBox(x, H / 2, z, w, H, d, 'building');
    }

    /* ---- 엔터식스 안양역점 (어두운 화강암 + 유리 + 하이마트) ---- */
    anyangEnter6(b) {
      const x = b.x, z = b.z, w = b.w || 26, d = b.d || 24;
      const zn = z - d / 2;                       // 만안로 쪽(북쪽) 면
      const H = 29.5;
      this.box(w, 5.8, d, x, 2.9, z, this.texMat('stoneDark', w / 9, 3), { collide: false });
      this.box(w - 5, H - 5.8, d - 3, x, 5.8 + (H - 5.8) / 2, z,
        this.texMat('stoneDark', (w - 5) / 9, (H - 5.8) / 7), { collide: false });
      /* 앞면 유리 커튼월 */
      this.box(w - 11, H - 10, 0.9, x, 5.8 + (H - 10) / 2, zn + 0.7,
        this.texMat('towerGlass', 3.4, 6), { collide: false });
      /* 동쪽 옆면 유리 */
      this.box(0.9, H - 11, d - 9, x + w / 2 - 1.6, 5.8 + (H - 11) / 2, z,
        this.texMat('towerGlass', 3, 6), { collide: false });
      /* ENTER 6 간판 띠 */
      this.box(w * 0.68, 3.1, 0.5, x - 1.2, 8.0, zn - 0.2, U.flat(0x191b1e), { collide: false });
      this.panel(w * 0.64, 2.3, x - 1.2, 8.0, zn - 0.66,
        U.signMat('ENTER 6', { bg: '#191b1e', fg: '#e8433f', w: 1024, h: 160, scale: 0.82 }), Math.PI);
      /* 롯데하이마트 현수막 */
      const himart = this._himart || (this._himart = new THREE.MeshBasicMaterial({ map: U.himartTex(), toneMapped: false }));
      this.panel(9.6, 12.8, x + w * 0.29, 20.6, -33.75, himart, Math.PI);
      /* 출입구 + 캐노피 */
      this.box(11.5, 4.6, 0.5, x - 1.2, 2.3, zn - 0.15, U.mat('glass', 7, 2), { collide: false });
      this.box(14.5, 0.36, 3.8, x - 1.2, 5.2, zn - 1.9, U.flat(0x1b1d20), { collide: false });
      this.panel(6.6, 0.95, x - 1.2, 5.2, zn - 3.82,
        U.signMat('ENTER 6', { bg: '#0e1012', fg: '#ffffff', w: 1024, h: 128, scale: 0.9 }), Math.PI);
      /* 옥상 난간 + 눈 */
      this.box(w - 5, 1.0, 0.26, x, H + 0.5, zn + 1.7, this.texMat('concrete', 3, 1), { collide: false });
      this.box(w - 5, 1.0, 0.26, x, H + 0.5, z + d / 2 - 1.5, this.texMat('concrete', 3, 1), { collide: false });
      this.snowCap(x, H + 0.08, z, w - 5, d - 3);
      this.collideBox(x, H / 2, z, w, H, d, 'building');
    }

    /* ---- 안양역시외버스정류장 (한 층 유리 매표소) ---- */
    anyangTerminal(b) {
      const x = b.x, z = b.z, w = b.w || 18, d = b.d || 9;
      this.box(w, 4.4, d, x, 2.2, z, U.mat('glass', 9, 1.8), { collide: false });
      this.box(w + 0.4, 1.2, d + 0.4, x, 4.9, z, U.flat(0xe8eef3), { collide: false });
      this.panel(w * 0.92, 1.05, x, 4.9, z + d / 2 + 0.5,
        U.signMat('안양역시외버스정류장', { bg: '#20448a', fg: '#ffffff', w: 1024, h: 88, scale: 0.8 }));
      this.box(w + 1.6, 0.32, d + 1.6, x, 5.6, z, U.flat(0xcfd8df), { collide: false });
      this.snowCap(x, 5.79, z, w + 1.4, d + 1.4);
      /* 유료주차장 안내판 */
      this.box(0.2, 3.0, 0.2, x + w / 2 + 2.4, 1.5, z - d / 2 + 0.6, this.texMat('metal', 0.4, 2));
      this.panel(2.2, 1.0, x + w / 2 + 2.4, 3.2, z - d / 2 + 0.45,
        U.signMat('공영유료주차장', { bg: '#f3f6f9', fg: '#1d4f92', w: 512, h: 128, scale: 0.9 }));
      this.collideBox(x, 2.2, z, w, 4.4, d, 'building');
    }

    /* ---- 바깥 구역 건물 (저사양: 몸통 + 지붕만) ---- */
    anyangBlock(b, i) {
      const w = b.w, d = b.d;
      const lv = U.clamp(Math.round(b.lv || 3), 2, 6);
      const H = 3.6 + (lv - 1) * 2.9;
      const keys = ['facade0', 'facade1', 'facade2'];
      this.box(w, H, d, b.x, H / 2, b.z,
        this.texMat(keys[i % 3], Math.max(1, w / 6.5), Math.max(1, lv - 1)), { collide: false });
      this.snowCap(b.x, H + 0.12, b.z, w + 0.2, d + 0.2);
      this.collideBox(b.x, H / 2, b.z, w + 0.4, H, d + 0.4, 'building');
    }

    /* ---- 버스 (경기도 적색 광역 · 시내 파랑 · 시외 보라) ---- */
    bus(x, z, ry, kind) {
      const L = kind === 'purple' ? 12.2 : 11.6, Wd = 2.5;
      const g = new THREE.Group();
      g.position.set(x, 0, z); g.rotation.y = ry || 0;
      this.scene.add(g);
      const put = (w, h, d, px, py, pz, mat, solid) => {
        const m = new THREE.Mesh(U.unitBox(), mat);
        m.scale.set(w, h, d); m.position.set(px, py, pz);
        g.add(m); if (solid) this.rayMeshes.push(m); return m;
      };
      const livery = U.pixMat('bus:' + kind, () => U.busTex(kind));
      const dark = U.flat(0x1b242b);
      put(L, 2.5, Wd, 0, 1.86, 0, livery, true);
      put(L - 0.5, 0.34, Wd - 0.22, 0, 3.24, 0, U.flat(0xdfe6eb));
      put(0.18, 1.55, Wd - 0.28, L / 2 - 0.02, 2.15, 0, dark, true);
      put(0.18, 1.35, Wd - 0.38, -L / 2 + 0.02, 2.05, 0, dark, true);
      put(0.34, 0.5, Wd - 0.18, L / 2 + 0.06, 0.62, 0, U.flat(0x3a4148));
      put(0.34, 0.5, Wd - 0.18, -L / 2 - 0.06, 0.62, 0, U.flat(0x3a4148));
      const wg = U.wheelGeo();
      [[L * 0.33, Wd / 2 - 0.06], [L * 0.33, -Wd / 2 + 0.06],
       [-L * 0.3, Wd / 2 - 0.06], [-L * 0.3, -Wd / 2 + 0.06]].forEach((p) => {
        const m = new THREE.Mesh(wg, U.flat(0x1a1c1e));
        m.rotation.x = Math.PI / 2;
        m.position.set(p[0], 0.52, p[1]);
        g.add(m);
      });
      /* 앞 행선판 */
      const label = kind === 'blue2' ? '2 안양역' : (kind === 'purple' ? '5188 시외' : (kind === 'gyeonggi' ? '9700 안양역' : '333 안양역'));
      const sign = new THREE.Mesh(U.planeGeo(),
        U.signMat(label, { bg: '#0d1114', fg: '#ffe9a8', w: 320, h: 80, scale: 0.8 }));
      sign.scale.set(1.9, 0.5, 1);
      sign.position.set(L / 2 + 0.02, 2.98, 0);
      sign.rotation.y = Math.PI / 2;
      g.add(sign);
      /* 지붕 냉방기 + 눈 */
      put(2.2, 0.4, 1.4, 0, 3.6, 0, U.flat(0xc9d2d8));
      this.snowCap(x, 3.76, z, 2.2, 1.5, ry);
      this.obb(x, z, L, Wd, 3.5, ry);
      return g;
    }

    /* ---- 버스 정류장 쉘터 (유리 지붕 + 광고판 + 노선 표지) ---- */
    busShelter(x, z, ry, name, code) {
      const g = new THREE.Group();
      g.position.set(x, 0, z); g.rotation.y = ry || 0;
      this.scene.add(g);
      const put = (w, h, d, px, py, pz, mat) => {
        const m = new THREE.Mesh(U.unitBox(), mat);
        m.scale.set(w, h, d); m.position.set(px, py, pz);
        g.add(m); this.rayMeshes.push(m); return m;
      };
      const steel = this.texMat('metal', 1, 2);
      for (let i = -1; i <= 1; i++) put(0.14, 2.7, 0.14, i * 2.6, 1.35, -0.85, steel);
      put(5.6, 0.16, 2.1, 0, 2.78, 0, U.flat(0xd7e3ea));
      put(5.6, 0.3, 0.18, 0, 2.7, 1.02, steel);
      put(5.2, 2.2, 0.1, 0, 1.5, -0.92, U.mat('glass', 6, 2));
      const ad = new THREE.Mesh(U.planeGeo(), U.pixMat('busAd', () => U.busAdTex()));
      ad.scale.set(1.25, 1.65, 1);
      ad.position.set(1.95, 1.45, -0.85);
      g.add(ad); this.rayMeshes.push(ad);
      put(2.0, 0.1, 0.44, -1.2, 0.46, -0.5, this.texMat('wood', 2, 0.5));
      put(0.1, 0.44, 0.4, -2.1, 0.23, -0.5, U.flat(0x4c5156));
      put(0.1, 0.44, 0.4, -0.3, 0.23, -0.5, U.flat(0x4c5156));
      put(0.1, 3.0, 0.1, -3.1, 1.5, 0.3, steel);
      const plate = new THREE.Mesh(U.planeGeo(),
        U.signMat(name, { sub: code, bg: '#ffffff', fg: '#1d4f92', w: 320, h: 400, scale: 0.8 }));
      plate.scale.set(0.95, 1.2, 1);
      plate.position.set(-3.1, 2.55, 0.42);
      g.add(plate); this.rayMeshes.push(plate);
      /* 뒤 유리벽만 막는다 (쉘터 안으로는 들어갈 수 있음) */
      const back = this.lp(x, z, ry, 0, -0.92);
      this.obb(back[0], back[1], 5.2, 0.24, 2.2, ry);
      const post = this.lp(x, z, ry, -3.1, 0.3);
      this.obb(post[0], post[1], 0.3, 0.3, 3.0, ry);
      return g;
    }

    /* ---- 신호등 (차량용 3구 + 보행 신호) ---- */
    trafficLight(x, z, ry) {
      const g = new THREE.Group();
      g.position.set(x, 0, z); g.rotation.y = ry || 0;
      this.scene.add(g);
      const put = (w, h, d, px, py, pz, mat) => {
        const m = new THREE.Mesh(U.unitBox(), mat);
        m.scale.set(w, h, d); m.position.set(px, py, pz);
        g.add(m); this.rayMeshes.push(m); return m;
      };
      const steel = U.flat(0x53585e);
      put(0.2, 6.0, 0.2, 0, 3.0, 0, steel);
      put(4.6, 0.16, 0.16, 2.3, 5.6, 0, steel);
      put(1.05, 0.4, 0.3, 4.3, 5.4, 0, U.flat(0x23272b));
      [[0xff3b30, -0.32], [0xffcc33, 0], [0x35d07f, 0.32]].forEach((p) => {
        put(0.2, 0.2, 0.05, 4.3 + p[1], 5.4, 0.17, U.glow(p[0]));
      });
      put(0.18, 1.1, 0.26, 0.34, 3.2, 0.1, U.flat(0x23272b));
      put(0.15, 0.15, 0.05, 0.34, 3.5, 0.25, U.glow(0xff5548));
      put(0.15, 0.15, 0.05, 0.34, 2.95, 0.25, U.glow(0x35d07f));
      this.obb(x, z, 0.5, 0.5, 6.0, ry);
      return g;
    }

    /* ---- 타워크레인 ---- */
    crane(x, z, ry, h) {
      const H = h || 34;
      const g = new THREE.Group();
      g.position.set(x, 0, z); g.rotation.y = ry || 0;
      this.scene.add(g);
      const put = (w, hh, d, px, py, pz, mat) => {
        const m = new THREE.Mesh(U.unitBox(), mat);
        m.scale.set(w, hh, d); m.position.set(px, py, pz);
        g.add(m); this.rayMeshes.push(m); return m;
      };
      const yel = U.flat(0xd9a02b), yel2 = U.flat(0xe8b53f);
      put(1.8, H, 1.8, 0, H / 2, 0, yel);
      put(26, 0.8, 0.9, 9, H + 0.6, 0, yel2);
      put(8, 0.7, 0.8, -4.2, H + 0.6, 0, yel2);
      put(1.2, 2.2, 1.2, 0, H + 1.4, 0, yel);
      put(2.6, 1.8, 1.6, -7.4, H - 0.5, 0, U.flat(0x6a6f74));
      put(0.09, 7, 0.09, 0.9, H + 3.6, 0, U.flat(0x33373a));
      put(0.09, 11, 0.09, 21, H - 4.4, 0, U.flat(0x33373a));
      put(0.9, 0.9, 0.9, 20.6, H - 9.6, 0, U.flat(0x2d3236));
      this.obb(x, z, 2.2, 2.2, H, ry);
      return g;
    }

    /* ---- 공사 가림막 (파란 글씨 판) ---- */
    hoarding(x0, z0, x1, z1, h) {
      const H = h || 2.9;
      const dx = x1 - x0, dz = z1 - z0;
      const L = Math.hypot(dx, dz);
      if (L < 0.5) return;
      const ang = Math.atan2(dz, dx);
      const mat = U.pixMat('hoarding', () => U.hoardingTex());
      const n = Math.max(1, Math.round(L / 6));
      for (let i = 0; i < n; i++) {
        const t = (i + 0.5) / n;
        const cx = x0 + dx * t, cz = z0 + dz * t;
        const m = new THREE.Mesh(U.unitBox(), mat);
        m.scale.set(L / n + 0.05, H, 0.2);
        m.position.set(cx, H / 2, cz);
        m.rotation.y = -ang;
        this.scene.add(m); this.rayMeshes.push(m);
        this.obb(cx, cz, L / n, 0.2, H, -ang);
      }
    }

    /* ---- 안양1번가 아치 ---- */
    arch(x, z, ry, text) {
      const g = new THREE.Group();
      g.position.set(x, 0, z); g.rotation.y = ry || 0;
      this.scene.add(g);
      const put = (w, h, d, px, py, pz, mat) => {
        const m = new THREE.Mesh(U.unitBox(), mat);
        m.scale.set(w, h, d); m.position.set(px, py, pz);
        g.add(m); this.rayMeshes.push(m); return m;
      };
      const steel = U.flat(0x3c4750);
      put(0.6, 6.6, 0.6, -5.2, 3.3, 0, steel);
      put(0.6, 6.6, 0.6, 5.2, 3.3, 0, steel);
      put(11.8, 0.5, 0.7, 0, 6.7, 0, steel);
      const mat = U.signMat(text, { bg: '#1d4f92', fg: '#ffffff', w: 1024, h: 96, scale: 0.9 });
      const a = new THREE.Mesh(U.planeGeo(), mat);
      a.scale.set(10.6, 1.15, 1); a.position.set(0, 5.6, -0.36);
      g.add(a); this.rayMeshes.push(a);
      const b2 = new THREE.Mesh(U.planeGeo(), mat);
      b2.scale.set(10.6, 1.15, 1); b2.position.set(0, 5.6, 0.36); b2.rotation.y = Math.PI;
      g.add(b2); this.rayMeshes.push(b2);
      this.obb(x, z, 0.8, 0.8, 6.6, ry);
      const [px2, pz2] = this.lp(x, z, ry, 5.2, 0);
      const [px3, pz3] = this.lp(x, z, ry, -5.2, 0);
      this.obb(px2, pz2, 0.8, 0.8, 6.6, ry);
      this.obb(px3, pz3, 0.8, 0.8, 6.6, ry);
      return g;
    }

    /* ---- 상가 세로 간판 ---- */
    shopSign(x, y, z, text, o, ry) {
      return this.panel(1.05, 3.0, x, y, z, U.signMat(text, Object.assign({ vert: true }, o || {})), ry || 0);
    }

    /* ============================================================
       건물 (아레나)
       ============================================================ */
    building(b, o) {
      const { x0, x1, z0, z1, h } = b;
      const t = 0.34;
      const matF = 'concrete', matU = 'bricks';
      const H = h;
      const fh = 3.2;

      const doorW = 2.2;
      if (o.door === 'south') {
        const dx = (x0 + x1) / 2 - 3.0;
        this.wallSeg(x0, z1, dx - doorW / 2, z1, 0, H, matF, t);
        this.wallSeg(dx + doorW / 2, z1, x1, z1, 0, H, matF, t);
        this.wallSeg(dx - doorW / 2, z1, dx + doorW / 2, z1, 2.35, H, matF, t);
        this.box(0.16, 2.4, 0.42, dx - doorW / 2, 1.2, z1, U.flat(0x4c5156), { collide: false });
        this.box(0.16, 2.4, 0.42, dx + doorW / 2, 1.2, z1, U.flat(0x4c5156), { collide: false });
      } else this.wallSeg(x0, z1, x1, z1, 0, H, matU, t);

      if (o.door === 'west') {
        const dz = (z0 + z1) / 2 + 2.0;
        this.wallSeg(x0, z0, x0, dz - doorW / 2, 0, H, matF, t);
        this.wallSeg(x0, dz + doorW / 2, x0, z1, 0, H, matF, t);
        this.wallSeg(x0, dz - doorW / 2, x0, dz + doorW / 2, 2.35, H, matF, t);
        this.box(0.42, 2.4, 0.16, x0, 1.2, dz - doorW / 2, U.flat(0x4c5156), { collide: false });
        this.box(0.42, 2.4, 0.16, x0, 1.2, dz + doorW / 2, U.flat(0x4c5156), { collide: false });
      } else this.wallSeg(x0, z0, x0, z1, 0, H, matU, t);

      this.wallSeg(x0, z0, x1, z0, 0, H, matF, t);
      this.wallSeg(x1, z0, x1, z1, 0, H, matF, t);

      this.slab(x0, x1, z0, z1, fh, 0.26, null);

      this.box(x1 - x0, 0.3, z1 - z0, (x0 + x1) / 2, H, (z0 + z1) / 2,
        this.texMat('concreteDark', 4, 4), { kind: 'roof' });
      this.box(x1 - x0 - 0.5, 0.04, z1 - z0 - 0.5, (x0 + x1) / 2, H + 0.17, (z0 + z1) / 2,
        U.flat(0xf1f7fc), { collide: false });

      const para = 0.95, pt = 0.3, py = H + para / 2;
      const gapS = [x0 + 1.2, x0 + 3.9];
      const gapN = [x1 - 3.9, x1 - 1.2];
      const edgeX = (zPos, gap) => {
        if (gap) {
          if (gap[0] > x0) this.box(gap[0] - x0, para, pt, (x0 + gap[0]) / 2, py, zPos, this.texMat('concrete', 2, 1), { kind: 'parapet' });
          if (gap[1] < x1) this.box(x1 - gap[1], para, pt, (gap[1] + x1) / 2, py, zPos, this.texMat('concrete', 2, 1), { kind: 'parapet' });
        } else this.box(x1 - x0, para, pt, (x0 + x1) / 2, py, zPos, this.texMat('concrete', 3, 1), { kind: 'parapet' });
      };
      edgeX(z0 + pt / 2, o.stair === 'north' ? gapN : null);
      edgeX(z1 - pt / 2, o.stair === 'south' ? gapS : null);
      this.box(pt, para, z1 - z0, x0 + pt / 2, py, (z0 + z1) / 2, this.texMat('concrete', 1, 3), { kind: 'parapet' });
      this.box(pt, para, z1 - z0, x1 - pt / 2, py, (z0 + z1) / 2, this.texMat('concrete', 1, 3), { kind: 'parapet' });

      const wy1 = 1.85, wy2 = 4.95;
      const westDoorZ = (o.door === 'west') ? (z0 + z1) / 2 + 2.0 : null;
      for (let i = 0; i < 2; i++) {
        const z = z0 + 4.2 + i * 5.6;
        this.window(x1, wy1, z, 1.7, 1.5, 'x');
        this.window(x1, wy2, z, 1.7, 1.5, 'x');
        const blocksDoor = westDoorZ !== null && Math.abs(z - westDoorZ) < doorW / 2 + 1.0;
        if (!blocksDoor) {
          this.window(x0, wy1, z, 1.7, 1.5, 'x');
          this.window(x0, wy2, z, 1.7, 1.5, 'x');
        }
      }
      for (let i = 0; i < 2; i++) {
        const x = x0 + 4.6 + i * 6.2;
        this.window(x, wy1, z0, 2.0, 1.5, 'z');
        this.window(x, wy2, z0, 2.0, 1.5, 'z');
      }

      const midX = (x0 + x1) / 2 + 1.5;
      this.box(0.24, fh, (z1 - z0) * 0.5, midX, fh / 2, z0 + (z1 - z0) * 0.28, this.texMat('concreteDark', 1, 1));

      const halfW = doorW / 2 - 0.02;
      if (o.door === 'south') {
        const ddx = (x0 + x1) / 2 - 3.0;
        this.door(ddx - doorW / 2, z1, 'x', halfW, 1.25);
        this.door(ddx + doorW / 2, z1, 'x', halfW, Math.PI - 1.25);
      } else {
        const ddz = (z0 + z1) / 2 + 2.0;
        this.door(x0, ddz - doorW / 2, 'z', halfW, -1.25);
        this.door(x0, ddz + doorW / 2, 'z', halfW, -Math.PI + 1.25);
      }

      const steps = 14, rise = 0.47, run = 0.8;
      if (o.stair === 'south') {
        const sx = x1 + 0.55, sz = z1 + 1.7;
        this.stairs(sx, sz, -1, 0, steps, rise, run, 2.1, 'concreteDark');
        this.railing(sx, sz - 1.1, sx - steps * run, sz - 1.1, 0.2, 1.0);
        this.railing(sx, sz + 1.1, sx - steps * run, sz + 1.1, 0.2, 1.0);
        this.box(2.9, 0.3, 2.3, x0 + 2.2, H + 0.15, z1 + 1.15, this.texMat('metal', 1, 1), { kind: 'landing' });
      } else {
        const sx = x0 - 0.55, sz = z0 - 1.7;
        this.stairs(sx, sz, 1, 0, steps, rise, run, 2.1, 'concreteDark');
        this.railing(sx, sz - 1.1, sx + steps * run, sz - 1.1, 0.2, 1.0);
        this.railing(sx, sz + 1.1, sx + steps * run, sz + 1.1, 0.2, 1.0);
        this.box(2.9, 0.3, 2.3, x1 - 2.2, H + 0.15, z0 - 1.15, this.texMat('metal', 1, 1), { kind: 'landing' });
      }
    }

    shop(x0, x1, z0, z1) {
      const h = 3.4, t = 0.26;
      this.wallSeg(x0, z0, x1, z0, 0, h, 'bricks', t);
      this.wallSeg(x0, z1, x1, z1, 0, h, 'bricks', t);
      this.wallSeg(x0, z0, x0, z1, 0, h, 'bricks', t);
      this.wallSeg(x1, z0, x1, z0 + 0.9, 0, h, 'bricks', t);
      this.wallSeg(x1, z1 - 0.9, x1, z1, 0, h, 'bricks', t);
      this.wallSeg(x1, z0 + 0.9, x1, z1 - 0.9, 2.7, h, 'bricks', t);
      this.box(x1 - x0, 0.28, z1 - z0, (x0 + x1) / 2, h, (z0 + z1) / 2, this.texMat('concreteDark', 2, 2), { kind: 'roof' });
      this.box(0.5, 1.0, 2.6, x1 - 0.9, 0.5, (z0 + z1) / 2, this.texMat('wood', 1, 1));
      this.box(0.6, 1.9, 4.2, x0 + 0.7, 0.95, (z0 + z1) / 2, this.texMat('metal', 1, 1));
      const aw = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.1, z1 - z0 - 1.2), U.flat(0x8d3b32));
      aw.position.set(x1 + 0.95, 2.95, (z0 + z1) / 2); aw.rotation.z = 0.1;
      this.scene.add(aw);
      const sign = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.6, 3.2), U.glow(0xd9b064));
      sign.position.set(x1 + 0.1, 3.55, (z0 + z1) / 2); this.scene.add(sign);
    }

    /* ============================================================
       SNOW (lightweight THREE.Points, 저사양)
       ============================================================ */
    buildSnow(n) {
      const N = n || 620;
      const pos = new Float32Array(N * 3);
      const spd = new Float32Array(N);
      const pha = new Float32Array(N);
      const R = this.mapId === 'anyang1st' ? 96 : 56;
      for (let i = 0; i < N; i++) {
        pos[i * 3] = U.rand(-R, R);
        pos[i * 3 + 1] = U.rand(0, 26);
        pos[i * 3 + 2] = U.rand(-R, R);
        spd[i] = U.rand(0.8, 2.1);
        pha[i] = Math.random() * 6.28;
      }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      const mat = new THREE.PointsMaterial({
        color: 0xffffff, size: 0.085, sizeAttenuation: true,
        transparent: true, opacity: 0.85, depthWrite: false, fog: true
      });
      const pts = new THREE.Points(geo, mat);
      pts.frustumCulled = false;
      this.scene.add(pts);
      this.snow = pts;
      this.snowSpd = spd;
      this.snowPha = pha;
      this.snowT = 0;
      this.snowR = R;
    }
    updateSnow(dt, cx, cz) {
      if (!this.snow) return;
      this.snowT += dt;
      const arr = this.snow.geometry.attributes.position.array;
      const spd = this.snowSpd, pha = this.snowPha;
      const t = this.snowT;
      const R = this.snowR || 52, R2 = R * 2;
      for (let i = 0, n = spd.length; i < n; i++) {
        const j = i * 3;
        arr[j + 1] -= spd[i] * dt;
        arr[j] += Math.sin(t * 0.9 + pha[i]) * 0.22 * dt;
        arr[j + 2] += Math.cos(t * 0.7 + pha[i]) * 0.18 * dt;
        if (arr[j + 1] < -0.3) arr[j + 1] += 26;
        let dx = arr[j] - cx;
        if (dx > R) arr[j] -= R2; else if (dx < -R) arr[j] += R2;
        let dz = arr[j + 2] - cz;
        if (dz > R) arr[j + 2] -= R2; else if (dz < -R) arr[j + 2] += R2;
      }
      this.snow.geometry.attributes.position.needsUpdate = true;
    }

    /* collision helpers */
    pointFree(x, z, r) {
      const cs = this.colliders;
      for (let i = 0; i < cs.length; i++) {
        const c = cs[i];
        if (c.maxY < 0.5) continue;
        if (x + r > c.minX && x - r < c.maxX && z + r > c.minZ && z - r < c.maxZ) return false;
      }
      return true;
    }
    randomSpawn(minDist, from) {
      let best = this.spawns[0], bestD = -1;
      for (let i = 0; i < 16; i++) {
        const s = U.pick(this.spawns);
        const d = from ? Math.hypot(s.x - from.x, s.z - from.z) : 0;
        if (d > minDist) return s;
        if (d > bestD) { bestD = d; best = s; }
      }
      return best;
    }
    /* 스폰 지점이 엄폐물·건물에 파묻히지 않았는지 확인해서 걸러 낸다 */
    pruneSpawns() {
      if (!this.spawns || !this.spawns.length) return;
      const ok = this.spawns.filter(s => this.pointFree(s.x, s.z, 0.85));
      if (ok.length >= 4) this.spawns = ok;
      if (!this.start || !this.pointFree(this.start.x, this.start.z, 0.85)) this.start = this.spawns[0];
    }
  }

  LSF.World = World;
})();
