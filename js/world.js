/* ============================================================
   world.js — 맵 (아레나 · 안양역)
   · arena     : 눈 덮인 시가전 훈련 구역 (2층 건물 · 옥상 · 엄폐물)
   · anyang1st : 실제 OpenStreetMap 데이터(안양역)를 옮긴 도심 거리
   맵은 고를 때마다 새로 지어지고, 이전 맵은 dispose()로 통째로 걷어낸다.
   ============================================================ */
(function () {
  const U = LSF.U;

  const MAP_LABELS = { arena: '아레나', anyang1st: '안양역' };

  /* 표면 크기에 따른 눈 두께 (작은 상자는 살짝, 큰 지붕은 두둑하게) */
  const clampSnowDepth = (w, d) => {
    const area = Math.max(0.05, Math.abs(w * d));
    return Math.min(0.17, Math.max(0.05, 0.04 + Math.sqrt(area) * 0.016));
  };

  /* 점이 삼각형 안에 있는지 (바닥면 포함 판정) */
  function ptInTri(px, pz, ax, az, bx, bz, cx, cz) {
    const d1 = (px - bx) * (az - bz) - (ax - bx) * (pz - bz);
    const d2 = (px - cx) * (bz - cz) - (bx - cx) * (pz - cz);
    const d3 = (px - ax) * (cz - az) - (cx - ax) * (pz - az);
    const neg = (d1 < 0) || (d2 < 0) || (d3 < 0);
    const pos = (d1 > 0) || (d2 > 0) || (d3 > 0);
    return !(neg && pos);
  }

  /* 안양역 바닥 높이 — 차도·인도·광장을 한 단계씩만 쌓아 겹침을 없앤다 */
  const GROUND = { road: 0.06, walk: 0.18, paint: 0.067, rail: 0.03 };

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
      this.groundQuads = [];                 // 바닥면(도로·보도·광장·선로) — 탄피·탄장이 이 위에 앉는다
      this.noSnowRects = [];                 // 건물 안 — 눈더미를 쌓지 않는 영역
      this.stairNav = [];                    // 적 AI가 옥상까지 올라갈 계단 정보 (밑변 → 꼭대기)
      this.batches = [];                     // 재질별로 합친 정적 메쉬 (드로우콜 절감)
      this.roofY = 6.6;
      this.bounds = { x0: -52, x1: 52, z0: -58, z1: 60 };
      if (this.mapId === 'anyang1st') this.buildAnyang();
      else this.buildArena();
      this.mergeStaticMeshes();              // 다 지은 뒤 정적 지형만 한 번에 굽는다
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
      this.batches.length = 0;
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
      if (opts.collide !== false) m.userData.collider = this.collideBox(x, y, z, w, h, d, opts.kind || 'solid');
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
    collide(x, y, z, w, h, d, kind) { return this.collideBox(x, y, z, w, h, d, kind || 'solid'); }

    /* 바닥면(도로·보도·광장) 등록 — 충돌체 없이 눈에만 그린 판도
       탄피·메드킷이 그 위에 맺히도록 따로 기억해 둔다 */
    addGroundQuad(pts, y) {
      if (!pts || pts.length < 4) return;
      let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
      const flat = [];
      for (const p of pts) {
        flat.push(p[0], p[1]);
        if (p[0] < x0) x0 = p[0]; if (p[0] > x1) x1 = p[0];
        if (p[1] < z0) z0 = p[1]; if (p[1] > z1) z1 = p[1];
      }
      this.groundQuads.push({ x0, x1, z0, z1, y, p: flat });
    }
    /* 그 지점 바닥(도로·보도·광장 등)의 높이 — 없으면 0 */
    groundHeightAt(x, z) {
      const qs = this.groundQuads;
      let best = 0;
      for (let i = 0; i < qs.length; i++) {
        const q = qs[i];
        if (q.y <= best) continue;
        if (x < q.x0 || x > q.x1 || z < q.z0 || z > q.z1) continue;
        const p = q.p;
        /* 사각형을 삼각형 두 개로 나누어 포함 여부 확인 */
        if (ptInTri(x, z, p[0], p[1], p[2], p[3], p[4], p[5]) ||
            ptInTri(x, z, p[0], p[1], p[4], p[5], p[6], p[7])) best = q.y;
      }
      return best;
    }
    collideBox(x, y, z, w, h, d, kind) {
      const col = {
        minX: x - w / 2, maxX: x + w / 2,
        minY: y - h / 2, maxY: y + h / 2,
        minZ: z - d / 2, maxZ: z + d / 2, kind: kind || 'solid'
      };
      this.colliders.push(col);
      return col;
    }
    texMat(key, rx, ry) { return U.mat(key, Math.max(0.5, rx), Math.max(0.5, ry)); }
    /* 밝기를 올린 텍스처 재질 — 어두운 텍스처에 자체 발광을 조금 더한다 */
    texMatTint(key, rx, ry, lift) {
      const k = 'lift|' + key + '|' + Math.round(rx) + '|' + Math.round(ry) + '|' + lift;
      if (U.matCache[k]) return U.matCache[k];
      const t = U.tex[key]().clone();
      t.needsUpdate = true;
      t.wrapS = t.wrapT = THREE.RepeatWrapping;
      t.repeat.set(Math.max(0.5, rx), Math.max(0.5, ry));
      const m = new THREE.MeshLambertMaterial({ map: t, color: 0xffffff, emissive: lift });
      U.matCache[k] = m;
      return m;
    }

    wallSeg(x0, z0, x1, z1, y0, y1, matKey, t) {
      t = t || 0.3;
      const w = Math.abs(x1 - x0) + (Math.abs(x1 - x0) < 0.01 ? t : 0);
      const d = Math.abs(z1 - z0) + (Math.abs(z1 - z0) < 0.01 ? t : 0);
      const h = y1 - y0;
      const mat = this.texMat(matKey, Math.max(w, d) / 3.2, h / 3.2);
      return this.box(w, h, d, (x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2, mat);
    }

    window(x, y, z, w, h, axis) {
      const mat = this.texMat('window', 1, 1);   // 같은 재질을 함께 써서 한 메쉬로 합칠 수 있게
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
    stairs(x, z, dirX, dirZ, steps, rise, run, width, matKey, exitPt) {
      const mat = this.texMat(matKey || 'concreteDark', 1, 1);
      const stepW = (!dirX ? width : run);
      const stepD = (!dirX ? run : width);
      for (let i = 0; i < steps; i++) {
        const cx = x + dirX * run * (i + 0.5);
        const cz = z + dirZ * run * (i + 0.5);
        const h = rise * (i + 1);
        this.box(stepW, h, stepD, cx, h / 2, cz, mat, { kind: 'step' });
      }
      /* 적 AI용 길찾기 정보 — (bx,bz) 밑변에서 dir 방향으로 올라가 (tx,tz,topY) 꼭대기,
         exit 는 꼭대기에서 옥상으로 들어가는 지점(계단 위 ↔ 옥상 사이) */
      if (this.stairNav) this.stairNav.push({
        bx: x, bz: z,
        tx: x + dirX * run * steps, tz: z + dirZ * run * steps,
        dirX, dirZ, run, steps, width,
        len: run * steps, topY: rise * steps,
        exit: exitPt ? { x: exitPt.x, z: exitPt.z } : null
      });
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

    /* 계단용 난간 — 발판 경사를 그대로 따라 올라가고 기둥은 계단에 세운다 */
    railingStair(x0, z0, y0, x1, z1, y1, h) {
      const mat = U.flat(0x7c8288);
      const hh = (h === undefined ? 0.92 : h);
      const a = new THREE.Vector3(x0, y0 + hh, z0);
      const b = new THREE.Vector3(x1, y1 + hh, z1);
      const len = a.distanceTo(b);
      const bar = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.05, len), mat);
      bar.position.copy(a).lerp(b, 0.5);
      bar.lookAt(b);
      this.scene.add(bar);
      const n = Math.max(2, Math.round(len / 1.5));
      for (let i = 0; i <= n; i++) {
        const t = i / n;
        const post = new THREE.Mesh(new THREE.BoxGeometry(0.045, hh, 0.045), mat);
        post.position.set(U.lerp(x0, x1, t), U.lerp(y0, y1, t) + hh / 2, U.lerp(z0, z1, t));
        this.scene.add(post);
      }
    }

    /* 모래주머니 진지 — 한 덩어리 벽 + 위에 몇 개만 얹어 그리기 횟수를 줄인다 */
    sandbags(cx, cz, rows, cols, ry, y) {
      const yy = y || 0;
      const mat = this.texMat('sandbag', Math.max(0.5, cols / 5.8), Math.max(0.5, rows / 7));
      const w = cols * 0.66 + 0.2, d = 0.62, h = rows * 0.28;
      const g = new THREE.Group();
      const body = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
      body.position.y = h / 2; g.add(body);
      const bagG = new THREE.BoxGeometry(0.62, 0.3, 0.34);
      const topN = Math.min(4, cols);
      for (let i = 0; i < topN; i++) {
        const b = new THREE.Mesh(bagG, mat);
        b.position.set((i - (topN - 1) / 2) * 0.68, h + 0.14, (i % 2 ? 0.05 : -0.05));
        b.rotation.y = (i % 2 ? 0.06 : -0.06);
        g.add(b);
        /* 맨 위 모래주머니마다 앉은 눈 */
        this.snowPatch(g, b.position.x, h + 0.29, b.position.z, 0.6, 0.33, b.rotation.y, 0.075);
      }
      g.position.set(cx, yy, cz);
      g.rotation.y = ry || 0;
      this.scene.add(g);
      g.traverse(o => { if (o.isMesh) this.rayMeshes.push(o); });
      const cs = Math.abs(Math.cos(ry || 0)), sn = Math.abs(Math.sin(ry || 0));
      const col = this.collideBox(cx, yy + h / 2 + 0.14, cz, w * cs + d * sn, h + 0.28, w * sn + d * cs);
      g.userData.collider = col;
      g.userData.prop = 'sandbags';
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
      this.snowCap(x, (y || 0) + s + 0.004, z, s * 0.97, s * 0.97, ry);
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
      const cap = this.snowPatch(g, 0, 1.05, 0, 1.96, 0.72);
      cap.userData.snow = true;
      return g;
    }

    car(x, z, ry, color) {
      const g = new THREE.Group();
      const body = new THREE.Mesh(new THREE.BoxGeometry(1.86, 0.62, 4.3), U.flat(color));
      body.position.y = 0.66; g.add(body);
      const cab = new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.6, 2.0), U.flat(color));
      cab.position.set(0, 1.2, -0.15); g.add(cab);
      const glassM = U.flat(0x223038);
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
      /* 지붕·보닛에 앉은 눈 (부드러운 눈더미) */
      const roofSnow = this.snowPatch(g, 0, 1.49, -0.15, 1.62, 1.84);
      roofSnow.userData.snow = true;
      const hoodSnow = this.snowPatch(g, 0, 0.96, 1.35, 1.72, 1.46);
      hoodSnow.userData.snow = true;
      const trunkSnow = this.snowPatch(g, 0, 0.96, -1.72, 1.72, 0.9);
      trunkSnow.userData.snow = true;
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
      const lampSnow = this.snowPatch(g, 0, 5.5, 0, 0.74, 0.38);
      lampSnow.position.set(1.15, 5.5, 0);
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
      const contSnow = this.snowPatch(g, 0, 2.6, 0, 2.46, 6.04, 0, 0.12);
      contSnow.userData.snow = true;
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
      const snow = this.snowPatch(g, 0, 0.66, 0, 1.46, 0.62);
      snow.userData.snow = true;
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
      const cSnow = this.snowPatch(g, 0, 2.16, -0.02, 2.06, 1.2, 0, 0.085);
      cSnow.rotation.x = 0.12;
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
      const snow = this.snowPatch(g, 0, 0.5, 0, 1.68, 0.44, 0, 0.07);
      snow.userData.snow = true;
      g.position.set(x, 0, z); g.rotation.y = ry || 0;
      this.scene.add(g); g.traverse(o => { if (o.isMesh) this.rayMeshes.push(o); });
      const cs = Math.abs(Math.cos(ry || 0)), sn = Math.abs(Math.sin(ry || 0));
      this.collideBox(x, 0.34, z, 1.7 * cs + 0.5 * sn, 0.68, 1.7 * sn + 0.5 * cs);
      return g;
    }

    /* 눈 쌓임 — 지붕·상자 위에 부드럽게 앉은 눈더미 (충돌 없음)
       평평한 흰 판 대신 가장자리가 살짝 부풀고 위가 둥근 눈더미를 얹는다. */
    snowCap(x, y, z, w, d, ry, th) {
      const t = th || clampSnowDepth(w, d);
      const m = new THREE.Mesh(U.snowGeo((x * 7 + z * 3) | 0), U.snowMat());
      m.scale.set(w, t, d);
      m.position.set(x, y, z);
      if (ry) m.rotation.y = ry;
      this.scene.add(m);
      /* 넓은 지붕 — 바람에 쌓인 눈더미 몇 개를 더 얹어 평평한 느낌을 덜다 */
      if (w * d > 55) {
        const seed = Math.abs((x * 13.7 + z * 7.3) | 0);
        for (let i = 0; i < 2; i++) {
          const f1 = ((seed + i * 37) % 97) / 97;
          const f2 = ((seed * 7 + i * 53) % 89) / 89;
          const bw = w * (0.26 + 0.16 * (((seed + i * 11) % 7) / 7));
          const bd = d * (0.22 + 0.15 * (((seed + i * 5) % 5) / 5));
          const bump = new THREE.Mesh(U.snowGeo(1 + i), U.snowMat());
          bump.scale.set(bw, Math.max(0.05, t * 0.55), bd);
          bump.position.set(x + (f1 - 0.5) * (w - bw) * 0.72, y + t * 0.85, z + (f2 - 0.5) * (d - bd) * 0.72);
          bump.rotation.y = i ? 0.07 : -0.05;
          this.scene.add(bump);
        }
      }
      return m;
    }
    /* 같은 눈더미를 그룹(차·컨테이너 등) 안쪽 좌표로 얹는다 */
    snowPatch(parent, x, y, z, w, d, ry, th) {
      const t = th || clampSnowDepth(w, d);
      const m = new THREE.Mesh(U.snowGeo((w * 11 + d * 5) | 0), U.snowMat());
      m.scale.set(w, t, d);
      m.position.set(x, y, z);
      if (ry) m.rotation.y = ry;
      parent.add(m);
      return m;
    }
    /* 눈더미 — 낮게 퍼진 흰 덩어리 (장식, 충돌 없음) */
    snowDrift(x, z, r, h, ry, deco) {
      /* 가게 안 바닥에는 눈더미가 쌓이지 않는다 (문 열린 실내) */
      if (this.shopRect) {
        const S = this.shopRect;
        if (x > S.x0 - 0.2 && x < S.x1 + 0.2 && z > S.z0 - 0.2 && z < S.z1 + 0.2) return null;
      }
      /* 🏭 건물(창고) 네 채 안쪽 바닥에는 눈이 쌓이지 않는다 —
         눈더미의 반지름까지 따져서, 벽 밖에서 벽 안으로 삐져나올 눈더미도 넣지 않는다 */
      if (this.noSnowRects) {
        const rr = Math.max(0.35, (r || 0.5) * 0.85);
        for (let i = 0; i < this.noSnowRects.length; i++) {
          const S = this.noSnowRects[i];
          if (x + rr > S.x0 - 0.1 && x - rr < S.x1 + 0.1 && z + rr > S.z0 - 0.1 && z - rr < S.z1 + 0.1) return null;
        }
      }
      const hh = h || r * 0.4;
      /* 지오메트리 하나를 같이 쓴다 (수십 개를 깔아도 렉 없게) */
      if (!this._driftGeo) {
        this._driftGeo = new THREE.IcosahedronGeometry(1, 1);
        this._driftGeo.userData.shared = true;
      }
      const mat = U.flat(0xeaf2f9);
      const m = new THREE.Mesh(this._driftGeo, mat);
      m.position.set(x, hh * 0.18, z);
      m.scale.set(r, hh, r * 0.85);
      const rot = (ry === undefined || ry === null) ? Math.random() * 6.28 : ry;
      m.rotation.y = rot;
      this.scene.add(m);
      /* 큰 눈더미는 옆에 작은 봉우리를 붙여 폭신하게 보이게 (지오메트리 공유) */
      if (r >= 1.5) {
        const seed = Math.abs((x * 11.3 + z * 5.7 + r * 17) | 0);
        for (let i = 0; i < 2; i++) {
          const a = rot + (i ? 2.4 : 0.9) + ((seed + i * 31) % 13) / 13;
          const d = r * (0.55 + ((seed + i * 7) % 5) / 16);
          const br = r * (0.38 + ((seed + i * 3) % 7) / 34);
          const bump = new THREE.Mesh(this._driftGeo, mat);
          bump.position.set(x + Math.cos(a) * d, hh * 0.14, z + Math.sin(a) * d * 0.85);
          bump.scale.set(br, hh * 0.68, br * 0.9);
          bump.rotation.y = a;
          this.scene.add(bump);
        }
      }
      /* 담장·건물 밑동에 낮게 깔린 장식용 눈더미는 총알을 막지 않는다 */
      if (!deco) this.rayMeshes.push(m);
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

    /* 문 — 경첩에 매달린 금속 문짝 (합치지 않는다: 따로 다뤄야 하는 문) */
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
      g.userData.noMerge = true;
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
      /* 바깥 담장은 이음매 없이 평평하게 — 위를 덮던 눈 판(튀어나온 턱)과
         모서리 기둥(벽보다 0.25m 튀어나오던 장식)은 걷어 냈다. */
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

      /* ---- 도로 ----
         🛣 중앙 대로는 폭 13m 하나의 아스팔트 — 보도가 이 위를 가로지르지 않는다.
         양옆 보도(4.5m)는 도로와 나란히 건물 앞까지 이어진다. */
      const roadMat = (() => {
        const t = U.tex.snowRoad().clone(); t.needsUpdate = true; t.repeat.set(5, 40);
        return new THREE.MeshLambertMaterial({ map: t });
      })();
      const road = new THREE.Mesh(new THREE.PlaneGeometry(13, 120), roadMat);
      road.rotation.x = -Math.PI / 2; road.position.set(0, 0.02, 1); S.add(road); this.rayMeshes.push(road);
      const cross = new THREE.Mesh(new THREE.PlaneGeometry(106, 11), roadMat);
      cross.rotation.x = -Math.PI / 2; cross.position.set(0, 0.024, 32); S.add(cross); this.rayMeshes.push(cross);
      const cross2 = new THREE.Mesh(new THREE.PlaneGeometry(106, 9), roadMat);
      cross2.rotation.x = -Math.PI / 2; cross2.position.set(0, 0.024, -34); S.add(cross2); this.rayMeshes.push(cross2);

      /* ---- 보도 (높이 0.14m) ----
         · 세로 보도 : 대로 양옆 x ±6.5~±11 (폭 4.5m) — 건물 앞까지 이어진다.
           가로 차도(교차로 z 26.5~37.5 · -38.5~-29.5) 자리만 끊어 차도를 막지 않는다.
         · 가로 보도 : 세로 보도 바깥(±11)에서 시작해 바깥으로만 뻗는다 —
           중앙 대로(x -6.5~6.5)를 절대 가로지르지 않아 아스팔트가 한 줄로 이어진다. */
      const walkSegs = [[-59, -38.5], [-29.5, 26.5], [37.5, 61]];
      [-8.75, 8.75].forEach((wx) => {
        walkSegs.forEach((seg) => {
          const len = seg[1] - seg[0];
          const mat = this.texMat('concrete', 1.4, Math.round(len / 3.2 * 10) / 10);
          this.box(4.5, 0.28, len, wx, 0, (seg[0] + seg[1]) / 2, mat, { kind: 'walk' });
        });
      });
      const swMat2 = this.texMat('concrete', 30, 3);
      [[24.6, 3.6], [39.4, 3.4], [-27.2, 3.2], [-40.6, 3.2]].forEach(p => {
        this.box(42, 0.28, p[1], -32, 0, p[0], swMat2, { kind: 'walk' });
        this.box(42, 0.28, p[1], 32, 0, p[0], swMat2, { kind: 'walk' });
      });

      /* 차선 표시 */
      const mark = U.glow(0xd8d4b8);
      for (let z = -54; z < 58; z += 8) {
        const m = new THREE.Mesh(new THREE.PlaneGeometry(0.22, 4.2), mark);
        m.rotation.x = -Math.PI / 2; m.position.set(0, 0.034, z); S.add(m);
      }
      for (let i = 0; i < 7; i++) {
        const m = new THREE.Mesh(new THREE.PlaneGeometry(0.55, 5.6), mark);
        m.rotation.x = -Math.PI / 2; m.position.set(-4.6 + i * 1.55, 0.036, 27.2); S.add(m);
      }
      for (let i = 0; i < 7; i++) {
        const m = new THREE.Mesh(new THREE.PlaneGeometry(0.55, 4.6), mark);
        m.rotation.x = -Math.PI / 2; m.position.set(-4.6 + i * 1.55, 0.036, -30.4); S.add(m);
      }
      const lineMat = U.glow(0xe8e3c4);
      [-6.6, 6.6].forEach(x => {
        const m = new THREE.Mesh(new THREE.PlaneGeometry(0.14, 120), lineMat);
        m.rotation.x = -Math.PI / 2; m.position.set(x, 0.032, 1); S.add(m);
      });

      /* ---- 건물 ---- */
      const A = { x0: -30, x1: -15, z0: -24, z1: -6, h: 6.6 };
      this.building(A, { door: 'south', stair: 'south' });
      const Bb = { x0: 15, x1: 30, z0: -2, z1: 18, h: 6.6 };
      this.building(Bb, { door: 'west', stair: 'north' });
      const C = { x0: -32, x1: -16, z0: 4, z1: 20, h: 6.6 };
      this.building(C, { door: 'south', stair: 'south' });
      /* 🏙 네 채를 2×2 로 — D 를 A 와 같은 z(-24..-6) · Bb 와 같은 x(15..30) 로 옮겼다 */
      const D = { x0: 15, x1: 30, z0: -24, z1: -6, h: 6.6 };
      this.building(D, { door: 'west', stair: 'north' });

      /* 단층 상가 — 두 큰 건물 사이 좁은 길을 기준으로 가운데 정렬 (z -8..6) */
      this.shop(-44, -40.2, -8, 6);
      /* 🛒 상점 NPC — 단층 상가 안, 출입구 쪽을 바라보고 카운터 뒤에 선다 */
      this.shopKeeper(-42.15, -1);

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
      this.crate(7.2, 4.0, 1.0); this.crate(7.0, 5.3, 0.85); this.crate(-13.6, 14.6, 1.0);
      this.crate(22.0, -4.0, 1.15); this.crate(-8.0, 20.0, 1.0); this.crate(-8.12, 20.06, 0.78, 1.0, 0.32);
      this.crate(11.6, 25.0, 1.0); this.crate(40.0, 6.0, 1.1); this.crate(41.2, 7.4, 0.9);
      this.crate(-40.0, 20.0, 1.0); this.crate(-41.4, 21.2, 0.85); this.crate(2.0, -46.0, 1.05);
      this.crate(0.6, -46.6, 0.9); this.crate(44.0, -10.0, 1.0); this.crate(-2.0, 44.0, 1.0);
      this.barrel(-6.6, 9.4); this.barrel(-7.3, 9.9); this.barrel(12.9, -8.2); this.barrel(9.4, 1.2);
      this.barrel(-24.0, 26.0); this.barrel(34.0, 24.0); this.barrel(12.0, -44.0); this.barrel(-44.0, -16.0);
      this.barrel(-12.4, -12.6); this.barrel(13.0, 3.6); this.barrel(13.8, 4.6); this.barrel(1.8, -34.2);
      this.barrel(-19.4, 30.6);

      // 콘크리트 방벽
      this.barrier(0, 6.0, 0.06); this.barrier(2.4, 16.4, -0.1);
      this.barrier(-2.8, -10.0, 0.14); this.barrier(20.0, 32.4, Math.PI / 2);
      this.barrier(-34.0, 26.0, 0.0); this.barrier(36.0, 0.0, Math.PI / 2);
      this.barrier(-10.0, -24.0, 0.0); this.barrier(36.5, -26.5, 0.3);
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
      this.container(36.5, -12.0, 0.0, 0xa8724a);   /* D 동쪽 벽 옆 — 계단과 겹치지 않는 자리 */

      // 가로등 · 나무 · 거리 가구
      this.lamp(-10.4, 22.0, 0); this.lamp(10.4, 2.0, Math.PI); this.lamp(-10.4, -18.0, 0);
      this.lamp(10.4, 44.0, Math.PI); this.lamp(-10.4, -44.0, 0); this.lamp(24.0, 24.0, Math.PI / 2);
      this.lamp(-24.0, 24.0, -Math.PI / 2);
      this.tree(-12.2, 22.6, 1.0); this.tree(11.4, -6.0, 0.9); this.tree(-12.4, 38.6, 1.1);
      this.tree(12.2, 36.0, 0.95); this.tree(-12.0, -36.0, 0.9);
      this.planter(6.0, -22.0, Math.PI / 2); this.planter(-6.0, -28.0, Math.PI / 2);
      /* 화단은 건물 앞 눈밭(보도 ↔ 건물 사이)에 — 창고 안으로 들어가지 않게 */
      this.planter(13.2, 6.0, 0); this.planter(-13.2, 12.0, 0);
      this.stall(30.0, 26.0, 0.2); this.stall(-20.0, -32.0, -0.3);
      this.bench(-8.0, 30.0, 0); this.bench(8.0, 30.0, Math.PI);

      /* ---- 크리스마스 ---- */
      this.xmasTree(0, 33.6, 1.3, 0.25);
      this.xmasTree(-24.8, 0.9, 0.78);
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

      /* ❄️ 눈을 더 풍성하게 — 건물 밑동 · 경계 담장 · 모서리 · 엄폐물 옆에 낮게 쌓인 눈더미
         (충돌·총알 판정 없이 눈에만 보이는 장식, 지오메트리 하나를 같이 쓴다) */
      const piles = [
        /* 건물 A · B · C · D 밑동 */
        [-15.6, -10.0, 1.6, 0.30], [-16.4, -18.6, 1.3, 0.26], [-23.0, -5.4, 1.7, 0.34],
        [-29.4, -8.2, 1.4, 0.28], [-27.6, -23.4, 1.6, 0.32], [-18.2, -24.6, 1.2, 0.24],
        [14.6, 4.0, 1.5, 0.30], [14.6, 12.4, 1.3, 0.26], [30.4, 8.0, 1.7, 0.34],
        [20.0, 18.4, 1.4, 0.28], [24.4, -2.4, 1.5, 0.30], [30.2, 16.6, 1.2, 0.24],
        [-16.4, 8.0, 1.5, 0.30], [-16.4, 16.2, 1.3, 0.26], [-32.4, 12.0, 1.7, 0.34],
        [-22.0, 20.4, 1.4, 0.28], [-26.0, 3.6, 1.5, 0.30], [-31.0, 4.2, 1.2, 0.24],
        [14.6, -44.0, 1.5, 0.30], [14.6, -37.0, 1.3, 0.26], [30.4, -40.0, 1.7, 0.34],
        [22.0, -33.6, 1.4, 0.28], [26.0, -50.4, 1.5, 0.30], [18.0, -49.8, 1.2, 0.24],
        /* 상가 (가게 안으로 밀려 들어가지 않게 출입구 밖에) */
        [-39.4, -11.0, 1.2, 0.26], [-42.0, 8.6, 1.4, 0.28], [-39.2, 10.4, 1.0, 0.22],
        /* 경계 담장 밑 */
        [-50.8, -52.0, 1.8, 0.44], [-50.6, -20.0, 1.6, 0.38], [-50.9, 8.0, 1.9, 0.46],
        [-50.5, 36.0, 1.7, 0.40], [-50.8, 52.2, 1.8, 0.44],
        [50.8, -50.0, 1.8, 0.44], [50.6, -18.0, 1.6, 0.38], [50.9, 10.0, 1.9, 0.46],
        [50.5, 38.0, 1.7, 0.40], [50.8, 52.2, 1.8, 0.44],
        [-34.0, -56.6, 1.6, 0.38], [-6.0, -56.8, 1.9, 0.46], [14.0, -56.5, 1.7, 0.40],
        [40.0, -56.7, 1.8, 0.44], [-40.0, 52.6, 1.7, 0.40], [-12.0, 52.8, 1.9, 0.46],
        [20.0, 52.5, 1.6, 0.38], [44.0, 52.7, 1.8, 0.44],
        /* 네 모서리 */
        [-50.6, -56.4, 2.0, 0.50], [50.4, -56.6, 2.0, 0.50], [-50.2, 52.4, 2.1, 0.52], [50.6, 52.6, 2.0, 0.50],
        /* 상자 · 드럼통 · 방벽 옆 작은 눈봉우리 */
        [-6.1, 5.5, 0.8, 0.16], [-7.9, 6.9, 0.7, 0.14], [-11.4, -27.3, 0.9, 0.18],
        [7.8, 3.4, 0.8, 0.16], [-12.9, -11.8, 0.9, 0.18], [9.1, 0.5, 0.7, 0.14],
        [20.8, -7.6, 0.8, 0.16], [1.1, -33.5, 0.9, 0.18], [13.4, 2.9, 0.7, 0.14],
        [-18.9, 29.8, 0.8, 0.16], [34.6, 23.5, 0.9, 0.18], [-23.4, 25.6, 0.8, 0.16],
        [-45.2, -15.4, 0.7, 0.14], [43.4, -9.4, 0.8, 0.16], [-1.3, 43.5, 0.9, 0.18],
        [39.4, 6.6, 0.7, 0.14], [-9.4, 22.6, 0.8, 0.16], [6.8, 26.0, 0.7, 0.14]
      ];
      for (let i = 0; i < piles.length; i++) {
        const p = piles[i];
        this.snowDrift(p[0], p[1], p[2], p[3], (i * 1.37) % 6.28, true);
      }

      this.buildSnow(640);

      /* 옥상 가구 — 지붕 윗면(roofY + 슬래브 절반)에 딱 앉힌다 */
      const RT = this.roofY + 0.15;
      this.crate(-22.0, -20.0, 1.1, RT);
      this.crate(20.0, 14.0, 1.0, RT);
      this.crate(-22.0, 16.0, 1.0, RT);
      this.crate(24.0, -40.0, 1.0, RT);
      this.sandbags(-18.0, -22.0, 1, 4, 0, RT);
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
       ANYANG 1ST — 1단계: 바닥 + 실제 건물 배치 (js/map_anyang.js)
       · 카카오맵 스카이뷰·로드뷰에서 확인한 실제 위치·크기·모양만 옮긴다.
       · 안양역·엔터식스는 선로 남쪽 같은 필지에 붙어 있고(만안로 232/244),
         만안로를 건너 남쪽에 일반 상가 블록이 있다.
       · 이 단계에서는 장식(가로수·벤치·버스·간판·현수막…)을 넣지 않는다.
       ============================================================ */
    buildAnyang() {
      const D = (LSF.MAP_DATA && LSF.MAP_DATA.anyang1st) || null;
      const half = D && D.half ? D.half : 105;
      this.bounds = { x0: -half, x1: half, z0: -half, z1: half };
      this.menuCam = { r: 82, y: 66, ty: 4, tx: 8, tz: -8 };
      this.env(90, 330, half * 3.4, 'snow', half / 2.6, 0xc9d3dd);

      if (!D) {
        /* 데이터가 없을 때를 대비한 최소 경기장 */
        this.boundary(-half, half, -half, half, 4.2);
        this.spawns = [{ x: 0, y: 0, z: 12, yaw: Math.PI }, { x: -14, y: 0, z: -12, yaw: 0 }];
        this.start = this.spawns[0];
        this.buildSnow(420);
        return;
      }

      this.anyangGround(D);
      this.anyangRoads(D);
      this.anyangRail(D.landmarks.rail);
      this.anyangCanopy(D.landmarks.canopy);
      this.anyangStationHall(D.landmarks.stationHall);
      this.anyangEnter6(D.landmarks.ent6);
      this.anyangTerminal(D.landmarks.terminal);
      for (let i = 0; i < D.buildings.length; i++) this.anyangBlock(D.buildings[i], i);

      /* ---- 경계 ---- */
      this.boundary(-half, half, -half, half, 4.0);

      /* ---- 스폰: 모두 도로·광장 위 ---- */
      this.spawns = (D.spawns || []).map(s => ({ x: s.x, y: s.y || 0, z: s.z, yaw: s.yaw || 0 }));
      this.start = this.spawns[0] || { x: 0, y: 0, z: 0, yaw: 0 };
      let best = 1e9;
      for (const s of this.spawns) {
        const d2 = Math.hypot(s.x, s.z - 26);
        if (d2 < best) { best = d2; this.start = s; }
      }

      this.buildSnow(760);
    }

    /* ---------- 바닥: 광장 · 버스터미널 앞 ---------- */
    anyangGround(D) {
      const plaza = { pos: [], uv: [] };
      /* (x0,z0)-(x1,z1) 사각형을 위를 보게 굽는다 */
      const q = (arr, x0, x1, z0, z1, y) => {
        const pts = [[x0, z0], [x1, z1], [x1, z0], [x0, z0], [x0, z1], [x1, z1]];
        for (const p of pts) {
          arr.pos.push(p[0], y, p[1]);
          arr.uv.push(p[0] / 9, p[1] / 9);
        }
        this.addGroundQuad([[x0, z0], [x1, z0], [x1, z1], [x0, z1]], y);
      };
      /* 역 앞 광장 — 만안로 북쪽 인도와 역사 사이 (버스 정류장이 서는 자리) */
      q(plaza, -62, 70, 15.5, 33.5, GROUND.walk);
      /* 시외버스터미널 앞 차로·주차장 */
      q(plaza, -56, -16, 57, 97, GROUND.walk);
      this.bakeMesh(plaza, new THREE.MeshLambertMaterial({ map: U.tex.concrete(), color: 0xe6edf3, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -6 }), 0);
    }

    /* ---------- 도로 · 차선 · 횡단보도 ---------- */
    anyangRoads(D) {
      const asphalt = { pos: [], uv: [] };
      const walk = { pos: [], uv: [] };
      const lane = { pos: [], uv: [] };
      const curb = { pos: [], uv: [] };   // 인도 옆면(연석) — 들떠 보이지 않게

      /* 네 점을 받아 위(+Y)를 보는 두 삼각형으로 굽는다 */
      const quad = (arr, a, b, c, d, y, reg) => {
        if (reg !== false && arr !== lane) this.addGroundQuad([a, b, c, d], y);
        const ux = b[0] - a[0], uz = b[1] - a[1];
        const vx = c[0] - a[0], vz = c[1] - a[1];
        const up = (uz * vx - ux * vz) > 0;      // cross.y > 0 → 윗면
        const tri = up ? [a, b, c, a, c, d] : [a, c, b, a, d, c];
        for (const p of tri) {
          arr.pos.push(p[0], y, p[1]);
          arr.uv.push(p[0] / 9, p[1] / 9);
        }
      };
      const strip = (arr, ax, az, bx, bz, off, width, y, reg) => {
        const dx = bx - ax, dz = bz - az;
        const L = Math.hypot(dx, dz) || 1e-6;
        const nx = -dz / L, nz = dx / L;
        quad(arr,
          [ax + nx * off, az + nz * off], [bx + nx * off, bz + nz * off],
          [bx + nx * (off + width), bz + nz * (off + width)],
          [ax + nx * (off + width), az + nz * (off + width)], y, reg);
      };
      /* 띄(w) 폭의 띠 네 모서리 (높이 조회용) */
      const band = (ax, az, bx, bz, off, width) => {
        const dx = bx - ax, dz = bz - az;
        const L = Math.hypot(dx, dz) || 1e-6;
        const nx = -dz / L, nz = dx / L;
        return [
          [ax + nx * off, az + nz * off],
          [bx + nx * off, bz + nz * off],
          [bx + nx * (off + width), bz + nz * (off + width)],
          [ax + nx * (off + width), az + nz * (off + width)]
        ];
      };
      /* 세로면 하나 (연석) */
      const stripV = (ax, az, bx, bz, off, y0, y1) => {
        const dx = bx - ax, dz = bz - az;
        const L = Math.hypot(dx, dz) || 1e-6;
        const nx = -dz / L, nz = dx / L;
        const x1 = ax + nx * off, z1 = az + nz * off;
        const x2 = bx + nx * off, z2 = bz + nz * off;
        const put = (x, z, y) => { curb.pos.push(x, y, z); curb.uv.push(x / 4, y / 4); };
        put(x1, z1, y0); put(x2, z2, y0); put(x2, z2, y1);
        put(x1, z1, y0); put(x2, z2, y1); put(x1, z1, y1);
      };

      for (let ri = 0; ri < D.roads.length; ri++) {
        const rd = D.roads[ri];
        const hw = rd.w / 2;
        for (let i = 0; i < rd.p.length - 1; i++) {
          const a = rd.p[i], b = rd.p[i + 1];
          const L = Math.hypot(b[0] - a[0], b[1] - a[1]);
          if (L < 0.4) continue;
          const nx = -(b[1] - a[1]) / L, nz = (b[0] - a[0]) / L;
          quad(asphalt,
            [a[0] + nx * hw, a[1] + nz * hw],
            [b[0] + nx * hw, b[1] + nz * hw],
            [b[0] - nx * hw, b[1] - nz * hw],
            [a[0] - nx * hw, a[1] - nz * hw], GROUND.road);
          /* 양쪽 보도 — 교차로에서는 끊어(차도 위로 판이 겹치지 않게) 짧게 나눠 깐다 */
          if (rd.k !== 'pedestrian' && rd.k !== 'steps') {
            const nseg = Math.max(1, Math.round(L / 3.2));
            for (let s = 0; s < nseg; s++) {
              const t0 = s / nseg, t1 = (s + 1) / nseg;
              const ax2 = a[0] + (b[0] - a[0]) * t0, az2 = a[1] + (b[1] - a[1]) * t0;
              const bx2 = a[0] + (b[0] - a[0]) * t1, bz2 = a[1] + (b[1] - a[1]) * t1;
              if (this.anyangRoadBand((ax2 + bx2) / 2, (az2 + bz2) / 2, D, ri)) continue;
              strip(walk, ax2, az2, bx2, bz2, hw, 3.2, GROUND.walk, false);
              strip(walk, ax2, az2, bx2, bz2, -hw - 3.2, 3.2, GROUND.walk, false);
              /* 차도 쪽 연석 + 바깥쪽 단 */
              stripV(ax2, az2, bx2, bz2, hw, GROUND.road, GROUND.walk);
              stripV(ax2, az2, bx2, bz2, -hw, GROUND.road, GROUND.walk);
              stripV(ax2, az2, bx2, bz2, hw + 3.2, 0.015, GROUND.walk);
              stripV(ax2, az2, bx2, bz2, -hw - 3.2, 0.015, GROUND.walk);
            }
            /* 높이 조회는 구간 전체로 — 탄피·메드킷이 인도 위에 앉는다 */
            this.addGroundQuad(band(a[0], a[1], b[0], b[1], hw, 3.2), GROUND.walk);
            this.addGroundQuad(band(a[0], a[1], b[0], b[1], -hw - 3.2, 3.2), GROUND.walk);
          }
          /* 중앙선 점선 */
          if (rd.w >= 9) {
            const ang = Math.atan2(b[1] - a[1], b[0] - a[0]);
            const n = Math.max(1, Math.floor(L / 10));
            for (let k = 0; k < n; k++) {
              const t = (k + 0.5) / n;
              this.markQuad(lane, a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, 3.6, 0.16, ang, GROUND.paint);
            }
          }
        }
      }
      /* 횡단보도 */
      for (const cw of D.crosswalks) {
        const ux = Math.cos(cw.ry), uz = Math.sin(cw.ry);
        const nx = -uz, nz = ux;
        const N = Math.max(4, Math.round(cw.w / 0.9));
        for (let i = 0; i < N; i++) {
          const o = (i - (N - 1) / 2) * 0.9;
          this.markQuad(lane, cw.x + nx * o, cw.z + nz * o, cw.len, 0.44, cw.ry, GROUND.paint);
        }
      }
      this.bakeMesh(curb, new THREE.MeshBasicMaterial({ color: 0x99a2aa, side: THREE.DoubleSide }), 1);
      this.bakeMesh(walk, new THREE.MeshLambertMaterial({ map: U.tex.concrete(), color: 0xe6edf3, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -8 }), 1);
      this.bakeMesh(asphalt, new THREE.MeshLambertMaterial({ map: U.tex.snowRoad(), color: 0xa2abb2, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2 }), 2);
      this.bakeMesh(lane, new THREE.MeshBasicMaterial({ color: 0xdfe6ec, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -6, polygonOffsetUnits: -12 }), 3);
    }

    /* (x,z)가 다른 도로의 차도 안쪽인가 — 인도를 교차로에서 끊어 내기 위한 판정 */
    anyangRoadBand(x, z, D, skip) {
      for (let i = 0; i < D.roads.length; i++) {
        if (i === skip) continue;
        const rd = D.roads[i];
        if (rd.k === 'pedestrian' || rd.k === 'steps') continue;
        const rad = rd.w / 2 + 0.1;
        for (let k = 0; k < rd.p.length - 1; k++) {
          const a = rd.p[k], b = rd.p[k + 1];
          const dx = b[0] - a[0], dz = b[1] - a[1];
          const L2 = dx * dx + dz * dz;
          if (L2 < 1e-6) continue;
          let t = ((x - a[0]) * dx + (z - a[1]) * dz) / L2;
          t = t < 0 ? 0 : t > 1 ? 1 : t;
          const px = a[0] + dx * t, pz = a[1] + dz * t;
          if ((x - px) * (x - px) + (z - pz) * (z - pz) < rad * rad) return true;
        }
      }
      return false;
    }

    /* 축에 나란한 흰 표시(차선·횡단보도) 한 칸 */
    markQuad(arr, cx, cz, lenAlong, lenAcross, ang, y) {
      const ux = Math.cos(ang), uz = Math.sin(ang);
      const nx = -uz, nz = ux;
      const hl = lenAlong / 2, hw = lenAcross / 2;
      const pts = [
        [cx - ux * hl - nx * hw, cz - uz * hl - nz * hw],
        [cx + ux * hl - nx * hw, cz + uz * hl - nz * hw],
        [cx + ux * hl + nx * hw, cz + uz * hl + nz * hw],
        [cx - ux * hl + nx * hw, cz - uz * hl + nz * hw]
      ];
      const push = (p) => { arr.pos.push(p[0], y, p[1]); arr.uv.push(p[0] / 4, p[1] / 4); };
      const ux2 = pts[1][0] - pts[0][0], uz2 = pts[1][1] - pts[0][1];
      const vx2 = pts[2][0] - pts[0][0], vz2 = pts[2][1] - pts[0][1];
      if (uz2 * vx2 - ux2 * vz2 > 0) { push(pts[0]); push(pts[1]); push(pts[2]); push(pts[0]); push(pts[2]); push(pts[3]); }
      else { push(pts[0]); push(pts[2]); push(pts[1]); push(pts[0]); push(pts[3]); push(pts[2]); }
    }

    /* positions/uv 배열을 하나의 메쉬로 구워 넣는다 (저사양: 드로우콜 절약) */
    bakeMesh(arr, mat, order) {
      if (!arr.pos.length) return null;
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(arr.pos, 3));
      g.setAttribute('uv', new THREE.Float32BufferAttribute(arr.uv, 2));
      const nrm = new Float32Array(arr.pos.length);
      for (let i = 1; i < nrm.length; i += 3) nrm[i] = 1;
      g.setAttribute('normal', new THREE.BufferAttribute(nrm, 3));
      g.computeBoundingSphere();
      const m = new THREE.Mesh(g, mat);
      m.renderOrder = order || 0;
      this.scene.add(m); this.rayMeshes.push(m);
      return m;
    }

    /* ============================================================
       정적 메쉬 합치기 — 같은 재질을 쓰는, 움직이지 않는 지형을
       재질 하나당 메쉬 하나로 굽는다 (드로우콜 절감).
       · 드럼통(폭발)·문처럼 따로 움직이거나 상태가 바뀌는 것,
         투명한 판(그림자·유리)과 하늘 셰이더는 건드리지 않는다.
       · 원본 메쉬는 씬에 그대로 두고 visible=false 로만 꺼 둔다.
         그래서 충돌 상자(colliders)·총알/시야 판정(rayMeshes)은
         예전과 완전히 같은 메쉬를 같은 자리에서 쓴다.
       ============================================================ */
    mergeStaticMeshes() {
      const root = this.root;
      if (!root) return;
      root.updateMatrixWorld(true);
      const groups = new Map();
      root.traverse((o) => {
        if (!this._batchable(o)) return;
        let arr = groups.get(o.material);
        if (!arr) { arr = []; groups.set(o.material, arr); }
        arr.push(o);
      });
      for (const [mat, list] of groups) {
        if (list.length < 2) continue;
        const pos = [], nrm = [], uvs = [];
        for (const o of list) {
          const g = this._bakeGeometry(o);
          if (!g) continue;
          const p = g.getAttribute('position');
          const n = g.getAttribute('normal');
          const u = g.getAttribute('uv');
          for (let i = 0; i < p.count; i++) {
            pos.push(p.getX(i), p.getY(i), p.getZ(i));
            nrm.push(n.getX(i), n.getY(i), n.getZ(i));
            uvs.push(u ? u.getX(i) : 0, u ? u.getY(i) : 0);
          }
          g.dispose();
        }
        if (!pos.length) continue;
        const geo = new THREE.BufferGeometry();
        geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
        geo.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
        geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
        geo.computeBoundingSphere();
        const mesh = new THREE.Mesh(geo, mat);
        mesh.name = 'batch';
        mesh.castShadow = false; mesh.receiveShadow = false;
        mesh.frustumCulled = true;           // 월드 좌표로 구웠으니 경계구로 그대로 컵툴링
        mesh.matrixAutoUpdate = false;       // 이미 월드 좌표로 구웠다
        mesh.updateMatrix();
        mesh.userData.batch = list.length;
        this.scene.add(mesh);
        for (const o of list) { o.visible = false; o.userData.batched = true; }
        this.batches.push(mesh);
      }
    }

    /* 합칠 수 있는 메쉬인가 — 움직이거나 따로 다뤄야 하는 것은 제외한다 */
    _batchable(o) {
      if (!o.isMesh || o.isSkinnedMesh) return false;
      if (!o.visible || o.renderOrder !== 0) return false;
      if (!o.geometry || !o.geometry.attributes || !o.geometry.attributes.position) return false;
      if (o.userData.barrel || o.userData.batched) return false;
      for (let p = o; p; p = p.parent) {
        if (p.userData && (p.userData.noMerge || p.userData.barrel)) return false;
        if (p === this.scene) break;
      }
      const m = o.material;
      if (!m || Array.isArray(m)) return false;
      if (m.isShaderMaterial || m.isSpriteMaterial || m.isPointsMaterial || m.isLineBasicMaterial) return false;
      if (m.transparent || m.opacity < 1 || m.depthWrite === false) return false;
      if (m.blending !== undefined && m.blending !== THREE.NormalBlending) return false;
      return true;
    }

    /* 메쉬 하나의 월드 변환을 지오메트리에 구워 새 지오메트리로 돌려준다 */
    _bakeGeometry(o) {
      const src = o.geometry;
      if (!src || !src.attributes || !src.attributes.position) return null;
      let g;
      try {
        g = src.index ? src.toNonIndexed() : src.clone();
      } catch (e) { return null; }
      if (!g.getAttribute('normal')) g.computeVertexNormals();
      g.applyMatrix4(o.matrixWorld);
      return g;
    }

    /* ---------- 선로 · 승강장 ---------- */
    anyangRail(R) {
      if (!R) return;
      const half = this.bounds.x1;
      const bed = { pos: [], uv: [] };
      this.markQuad(bed, 0, (R.z0 + R.z1) / 2, half * 2, R.z1 - R.z0, 0, 0.03);
      this.addGroundQuad([[-half, R.z0], [half, R.z0], [half, R.z1], [-half, R.z1]], 0.03);
      this.bakeMesh(bed, new THREE.MeshLambertMaterial({ color: 0x6e7276, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2 }), 1);
      /* 레일 */
      const sleepMat = U.flat(0x8b8f93);
      const railSteel = U.flat(0xc3c9cf);
      for (const z of (R.tracks || [])) {
        this.box(half * 2, 0.12, 1.7, 0, 0.09, z, sleepMat, { collide: false });
        this.box(half * 2, 0.1, 0.14, 0, 0.19, z - 0.6, railSteel, { collide: false });
        this.box(half * 2, 0.1, 0.14, 0, 0.19, z + 0.6, railSteel, { collide: false });
      }
      /* 승강장 — 1m 높이 슬래브 */
      for (const p of (R.platforms || [])) {
        const d = p.z1 - p.z0;
        this.box(half * 2 - 4, 1.0, d, 0, 0.5, (p.z0 + p.z1) / 2,
          this.texMat('concrete', 12, 1), { kind: 'floor' });
      }
    }

    /* ---------- 승강장 캐노피 (아치형 유리 지붕) ---------- */
    anyangCanopy(C) {
      if (!C) return;
      const x0 = C.x0, x1 = C.x1, z0 = C.z0, z1 = C.z1;
      const w = x1 - x0, d = z1 - z0;
      const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
      const h = C.h || 8.6, rise = C.rise || 4.2;
      const glass = this.texMat('stationGlass', Math.max(1, w / 14), 1.4);
      /* 두 장의 경사 지붕으로 아치를 흉내낸다 */
      this.box(w, 0.34, d * 0.58, cx, h + rise * 0.5, cz - d * 0.23, glass, { collide: false, rx: 0.2 });
      this.box(w, 0.34, d * 0.58, cx, h + rise * 0.5, cz + d * 0.23, glass, { collide: false, rx: -0.2 });
      /* 캐노피 두 경사면에 나란히 앉은 눈 (허공에 뜨지 않게 경사면을 따라) */
      const snow1 = new THREE.Mesh(U.snowGeo(0), U.snowMat());
      snow1.scale.set(w - 0.3, 0.14, d * 0.54);
      snow1.position.set(cx, h + rise * 0.5 + 0.19, cz - d * 0.23 - 0.04);
      snow1.rotation.x = 0.2;
      this.scene.add(snow1);
      const snow2 = new THREE.Mesh(U.snowGeo(1), U.snowMat());
      snow2.scale.set(w - 0.3, 0.14, d * 0.54);
      snow2.position.set(cx, h + rise * 0.5 + 0.19, cz + d * 0.23 + 0.04);
      snow2.rotation.x = -0.2;
      this.scene.add(snow2);
      /* 마구리 유리벽 */
      this.box(0.3, h + rise * 0.4, d, x0 + 0.15, (h + rise * 0.4) / 2, cz,
        this.texMat('stationGlass', d / 14, 1.6), { collide: false });
      this.box(0.3, h + rise * 0.4, d, x1 - 0.15, (h + rise * 0.4) / 2, cz,
        this.texMat('stationGlass', d / 14, 1.6), { collide: false });
      /* 기둥 */
      const colMat = this.texMat('metal', 0.5, 3);
      for (let x = x0 + 3; x <= x1 - 3; x += 12) {
        this.box(0.5, h, 0.5, x, h / 2, z1 - 0.6, colMat);
        this.box(0.5, h, 0.5, x, h / 2, z0 + 0.6, colMat);
      }
    }

    /* ---------- 안양역사 (긴 유리 홀 + 낮은 슬랫 벽) ---------- */
    anyangStationHall(L) {
      if (!L) return;
      const x0 = L.x0, x1 = L.x1, z0 = L.z0, z1 = L.z1;
      const w = x1 - x0, d = z1 - z0;
      const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
      const base = L.base || 4.6, H = L.h || 15.6;
      /* 1) 아래층 — 낡은 목재 슬랫 벽 (앞으로 살짝 내민다) */
      this.box(w + 0.9, base, d + 0.9, cx, base / 2, cz,
        this.texMat('slatWall', Math.max(1, w / 13), 1.4), { collide: false });
      /* 2) 위층 — 유리 커튼월 홀 */
      const gh = H - base;
      this.box(w - 2.2, gh, d - 2.6, cx, base + gh / 2, cz - 0.7,
        this.texMatTint('stationGlass', Math.max(1, w / 15), 2.2, 0x1a2c3a), { collide: false });
      /* 3) 살짝 기운 유리 지붕 + 처마 띠 */
      this.box(w + 0.9, 0.3, d + 1.0, cx, H + 0.16, cz + 0.1,
        U.flat(0xc7d6e0), { collide: false, rx: -0.04 });
      this.box(w + 1.9, 0.5, 0.9, cx, H - 0.2, z1 + 0.55, U.flat(0xe9eff4), { collide: false });
      this.box(w + 2.2, 0.34, 0.85, cx, base + 0.05, z1 + 0.9, U.flat(0xe6edf2), { collide: false });
      /* 4) 출입구 캐노피 — 광장 쪽 */
      const cw = Math.min(34, w * 0.62);
      const ccx = cx - w * 0.12;
      this.box(cw, 0.3, 6.6, ccx, base + 1.0, z1 + 3.2, U.flat(0xdbe7ef), { collide: false });
      this.box(cw, 0.4, 0.5, ccx, base + 1.15, z1 + 6.4, U.flat(0xbcc8d2), { collide: false });
      for (let i = 0; i < 4; i++) {
        const px = ccx - cw / 2 + 1.6 + i * (cw - 3.2) / 3;
        this.box(0.34, base + 0.9, 0.34, px, (base + 0.9) / 2, z1 + 6.2, this.texMat('metal', 0.5, 3));
      }
      /* 5) 출입구 유리 띠 */
      this.box(cw * 0.66, 3.3, 0.4, ccx, 1.65, z1 + 0.5, U.mat('glass', 9, 2), { collide: false });
      /* 건물 전체 충돌 */
      this.collideBox(cx, H / 2, cz, w, H, d, 'building');
      this.snowCap(cx, H + 0.3, cz, w, d);
    }

    /* ---------- 엔터식스 (계단식 매스: 화강암 타워 + 유리 타워 + 낮은 유리동) ---------- */
    anyangEnter6(E) {
      if (!E) return;
      const put = (m, matKey, rx, ry, tint) => {
        const w = m.x1 - m.x0, d = m.z1 - m.z0;
        const cx = (m.x0 + m.x1) / 2, cz = (m.z0 + m.z1) / 2;
        const h = m.h;
        this.box(w, h, d, cx, h / 2, cz,
          tint ? this.texMatTint(matKey, Math.max(1, rx), Math.max(1, ry), tint)
               : this.texMat(matKey, Math.max(1, rx), Math.max(1, ry)), { collide: false });
        this.box(w + 0.5, 0.26, d + 0.5, cx, h + 0.13, cz, this.texMat('concreteDark', 3, 3), { collide: false });
        this.snowCap(cx, h + 0.3, cz, w + 0.2, d + 0.2);
        this.collideBox(cx, h / 2, cz, w, h, d, 'building');
      };
      /* 화강암 메인 타워 (북서쪽, 7층) */
      if (E.granite) put(E.granite, 'stoneDark', 3.4, 5, 0x3c4248);
      /* 유리 타워 (중앙, 가장 높다) */
      if (E.glass) put(E.glass, 'towerGlass', 2.6, 6, 0x22333d);
      /* 그 앞 낮은 포디움 (5층) */
      if (E.podium) put(E.podium, 'stoneDark', 2.6, 4, 0x3c4248);
      /* 남동 끝 낮은 유리동 (4층) */
      if (E.low) put(E.low, 'glass', 4, 3, 0x1d2a33);
      /* 1~2층 상가 유리 띠 (거리 쪽) — 매스 아래를 유리로 띄운다 */
      const band = (m) => {
        const w = m.x1 - m.x0;
        this.box(w - 1.6, 8.0, 0.7, (m.x0 + m.x1) / 2, 5.2, m.z1 + 0.36,
          this.texMatTint('glass', Math.max(2, w / 5), 2, 0x223038), { collide: false });
      };
      if (E.granite) band(E.granite);
      if (E.podium) band(E.podium);
    }

    /* ---------- 안양역시외버스터미널 (한 층 유리 매표소) ---------- */
    anyangTerminal(T) {
      if (!T) return;
      const w = T.x1 - T.x0, d = T.z1 - T.z0;
      const cx = (T.x0 + T.x1) / 2, cz = (T.z0 + T.z1) / 2;
      const H = T.h || 6.4;
      this.box(w, H, d, cx, H / 2, cz, this.texMatTint('glass', 9, 1.8, 0x2b3a44), { collide: false });
      this.box(w + 1.4, 0.6, d + 1.4, cx, H + 0.3, cz, U.flat(0xdfe6eb), { collide: false });
      this.snowCap(cx, H + 0.62, cz, w + 1.2, d + 1.2);
      this.box(w + 1.2, 1.1, 0.3, cx, H - 0.6, T.z1 + 0.7, U.flat(0x2f5aa0), { collide: false });
      this.collideBox(cx, H / 2, cz, w, H, d, 'building');
    }

    /* ---------- 일반 상가·오피스 (실제 발자국 그대로) ---------- */
    anyangBlock(b, i) {
      const w = b.w, d = b.d;
      const lv = U.clamp(Math.round(b.lv || 3), 1, 27);
      const H = 3.4 + (lv - 1) * 2.9;
      const keys = ['facade0', 'facade1', 'facade2'];
      this.box(w, H, d, b.x, H / 2, b.z,
        this.texMat(keys[i % 3], Math.max(1, w / 6.5), Math.max(1, lv - 1)), { collide: false });
      /* 지붕 슬래브 + 눈 */
      this.box(w + 0.4, 0.26, d + 0.4, b.x, H + 0.13, b.z,
        this.texMat('concreteDark', 3, 3), { collide: false });
      this.snowCap(b.x, H + 0.28, b.z, w + 0.2, d + 0.2);
      this.collideBox(b.x, H / 2, b.z, w, H, d, 'building');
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
      const doorX = x0 + 2.7;   /* 계단 랜딩(옥상으로 올라가는 단) 가운데에 문을 맞춘다 */
      if (o.door === 'south') {
        const dx = doorX;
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

      /* 🏭 1층 — 눈이 들어오지 않는 콘크리트 바닥 + 창고 집기(랙·상자·파렛트·드럼) */
      this.warehouseFloor(b);
      this.warehouseInterior(b, o);

      this.box(x1 - x0, 0.3, z1 - z0, (x0 + x1) / 2, H, (z0 + z1) / 2,
        this.texMat('concreteDark', 4, 4), { kind: 'roof' });
      /* 옥상 눈 — 평평한 판 대신 가장자리가 둥근 눈더미 */
      this.snowCap((x0 + x1) / 2, H + 0.15, (z0 + z1) / 2, x1 - x0 - 0.18, z1 - z0 - 0.18, 0, 0.135);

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
        /* 두 문짝 모두 문틀(구멍) 안에 — 예전엔 문짝만 1.8m 옆에 놓여 벽을 뚫고 떠 있었다 */
        const ddx = doorX;
        this.door(ddx - doorW / 2, z1, 'x', halfW, 1.25);
        this.door(ddx + doorW / 2, z1, 'x', halfW, Math.PI - 1.25);
      } else {
        const ddz = (z0 + z1) / 2 + 2.0;
        this.door(x0, ddz - doorW / 2, 'z', halfW, -1.25);
        this.door(x0, ddz + doorW / 2, 'z', halfW, -Math.PI + 1.25);
      }

      /* 계단·참 — 마지막 발판과 옥상 바닥을 같은 높이로 맞춰 틈 없이 이어진다
         · 계단 안쪽 면을 건물 벽 바깥면(z1+0.17 / z0-0.17)에 딱 붙여 세운다 */
      const roofTop = H + 0.15;
      const steps = 14, rise = roofTop / steps, run = 0.8;
      const wallHalf = 0.17;            /* 벽 두께 0.34 의 절반 */
      const flight = 1.05;              /* 계단 폭 2.1 의 절반 */
      const railOff = flight - 0.06;    /* 난간은 계단 안쪽으로 살짝 */
      if (o.stair === 'south') {
        const sx = x1 + 0.55, sz = z1 + wallHalf + flight;
        this.stairs(sx, sz, -1, 0, steps, rise, run, 2.1, 'concreteDark', { x: x0 + 2.7, z: z1 - 1.2 });
        this.railingStair(sx, sz - railOff, 0, sx - steps * run, sz - railOff, roofTop);
        this.railingStair(sx, sz + railOff, 0, sx - steps * run, sz + railOff, roofTop);
        this.box(3.9, 0.3, 2.5, x0 + 2.7, H + 0.012, z1 + 1.05, this.texMat('metal', 1, 1), { kind: 'landing' });
      } else {
        const sx = x0 - 0.55, sz = z0 - wallHalf - flight;
        this.stairs(sx, sz, 1, 0, steps, rise, run, 2.1, 'concreteDark', { x: x1 - 2.7, z: z0 + 1.2 });
        this.railingStair(sx, sz - railOff, 0, sx + steps * run, sz - railOff, roofTop);
        this.railingStair(sx, sz + railOff, 0, sx + steps * run, sz + railOff, roofTop);
        this.box(3.9, 0.3, 2.5, x1 - 2.7, H + 0.012, z0 - 1.05, this.texMat('metal', 1, 1), { kind: 'landing' });
      }
    }

    /* ============================================================
       🏭 창고 내부 (건물 A · Bb · C · D 의 1층)
       · 콘크리트 바닥 슬래브를 지면보다 12cm 높게 깔아 눈 텍스처가 비치지 않는다
       · 철제 랙 · 목재 상자 · 파렛트 · 보관 드럼을 엄폐물로 배치
       · 문 앞과 지나다니는 길(폭 1.6m 이상)은 비워 두어 사람·봇이 끼이지 않는다
       · 조각은 모두 box()/공유 재질 → mergeStaticMeshes 가 재질별로 한 번에 굽는다
       ============================================================ */
    warehouseFloor(b) {
      const { x0, x1, z0, z1 } = b;
      const w = x1 - x0, d = z1 - z0;
      const mat = this.texMat('concrete', Math.round(w / 3.4 * 10) / 10, Math.round(d / 3.4 * 10) / 10);
      this.box(w + 0.3, 0.16, d + 0.3, (x0 + x1) / 2, 0.04, (z0 + z1) / 2, mat, { kind: 'floor' });
      /* 천장 마감판 — 위층슬래브 아래면이 세까맣게 보이지 않게 살짝 빛을 더한 판 */
      const ceil = this.texMatTint('concreteDark', Math.round(w / 3.2), Math.round(d / 3.2), 0x343b43);
      this.box(w - 0.2, 0.06, d - 0.2, (x0 + x1) / 2, 3.04, (z0 + z1) / 2, ceil, { collide: false });
      if (!this.noSnowRects) this.noSnowRects = [];
      this.noSnowRects.push({ x0: x0, x1: x1, z0: z0, z1: z1 });
    }

    whRack(cx, cz, len, along, y) {
      const Y = y === undefined ? 0.12 : y;
      const dep = 0.95, h = 2.35;
      const mat = this.texMat('metal', 1.2, 1.4);
      const w = along === 'z' ? dep : len;
      const d = along === 'z' ? len : dep;
      /* 기둥 4개 */
      for (const sx of [-1, 1]) {
        for (const sz of [-1, 1]) {
          this.box(0.09, h, 0.09, cx + sx * (w / 2 - 0.07), Y + h / 2, cz + sz * (d / 2 - 0.07), mat, { collide: false });
        }
      }
      /* 선반 3단 + 맨 윗판 */
      for (const sy of [0.2, 0.95, 1.7]) {
        this.box(w - 0.04, 0.05, d - 0.04, cx, Y + sy, cz, mat, { collide: false });
      }
      this.box(w, 0.07, d, cx, Y + h - 0.035, cz, mat, { collide: false });
      /* 양쪽 마구리 판 */
      const ex = along === 'z' ? 0 : (w / 2 - 0.06);
      const ez = along === 'z' ? (d / 2 - 0.06) : 0;
      for (const s of [-1, 1]) {
        this.box(along === 'z' ? w - 0.02 : 0.07, h - 0.1, along === 'z' ? 0.07 : d - 0.02,
          cx + s * ex, Y + h / 2, cz + s * ez, mat, { collide: false });
      }
      this.collideBox(cx, Y + h / 2, cz, w, h, d, 'shelf');
    }

    /* 눈이 앉지 않는 목재 상자 (실내용 · crate() 는 지붕에 눈을 얹는다) */
    whCrate(x, y, z, s, ry) {
      s = s || 0.9;
      const Y = y === undefined ? 0.12 : y;
      this.box(s, s, s, x, Y + s / 2, z, this.texMat('wood', 1, 1), { ry: ry || 0 });
      this.box(s + 0.03, 0.05, s + 0.03, x, Y + s + 0.005, z, U.flat(0x6b4a26), { ry: ry || 0, collide: false });
    }

    /* 나무 파렛트 — 낮은 발판 (0.18m, 밟고 올라갈 수 있다) */
    whPallet(cx, cz, along, y) {
      const Y = y === undefined ? 0.12 : y;
      const wood = this.texMat('wood', 1, 1);
      const w = along === 'z' ? 1.0 : 1.3;
      const d = along === 'z' ? 1.3 : 1.0;
      for (let i = -1; i <= 1; i++) {
        this.box(along === 'z' ? w : 0.14, 0.1, along === 'z' ? 0.14 : d,
          cx + (along === 'z' ? 0 : i * (w / 2 - 0.09)), Y + 0.05, cz + (along === 'z' ? i * (d / 2 - 0.09) : 0), wood, { collide: false });
      }
      for (let i = -2; i <= 2; i++) {
        this.box(along === 'z' ? w : 0.18, 0.05, along === 'z' ? 0.18 : d,
          cx + (along === 'z' ? 0 : i * (w / 5.4)), Y + 0.13, cz + (along === 'z' ? i * (d / 5.4) : 0), wood, { collide: false });
      }
      this.collideBox(cx, Y + 0.09, cz, w, 0.18, d, 'pallet');
    }

    /* 보관용 스틸 드럼 — 터지지 않는 창고 비품 (폭발 드럼통 barrel() 과 다르다) */
    whDrum(x, z, color, y, h) {
      const Y = y === undefined ? 0.12 : y;
      const H = h || 0.92;
      const body = new THREE.Mesh(new THREE.CylinderGeometry(0.29, 0.30, H, 12), U.flat(color || 0x5f7a52));
      body.position.set(x, Y + H / 2, z);
      this.scene.add(body); this.rayMeshes.push(body);
      const band = new THREE.Mesh(new THREE.CylinderGeometry(0.305, 0.305, 0.07, 12), U.flat(0x2d333a));
      band.position.set(x, Y + H * 0.62, z);
      this.scene.add(band); this.rayMeshes.push(band);
      const lid = new THREE.Mesh(new THREE.CylinderGeometry(0.31, 0.31, 0.06, 12), U.flat(0x3c4247));
      lid.position.set(x, Y + H + 0.02, z);
      this.scene.add(lid); this.rayMeshes.push(lid);
      this.collideBox(x, Y + H / 2, z, 0.62, H, 0.62, 'drum');
    }

    /* 골판지 상자 */
    whBox(x, y, z, w, h, d, ry) {
      const Y = y === undefined ? 0.12 : y;
      this.box(w, h, d, x, Y + h / 2, z, U.flat(0x9b7d54), { ry: ry || 0 });
      this.box(w + 0.012, 0.022, d * 0.24, x, Y + h + 0.008, z, U.flat(0xd9c9a8), { ry: ry || 0, collide: false });
    }

    /* 천장 등 — 형광등 바 (실내가 어둡게 보이지 않게) */
    whLamp(x, z) {
      this.box(0.34, 0.12, 0.4, x, 2.98, z, U.flat(0x3a4046), { collide: false });
      this.box(1.9, 0.07, 0.24, x, 2.9, z, U.glow(0xffe9b0), { collide: false });
    }

    warehouseInterior(b, o) {
      const { x0, x1, z0, z1 } = b;
      const W = x1 - x0, D = z1 - z0;
      const Y = 0.12;                                  /* 바닥 윗면 */
      const P = (u, v) => ({ x: x0 + u, z: z0 + v });  /* 건물 안쪽 좌표 → 월드 */
      const midU = W / 2 + 1.5;                        /* building() 이 세운 안쪽 칸막이 벽 */
      let p;

      /* --- 북쪽 벽 철제 랙 (칸막이 벽 양쪽으로 나눠) --- */
      let r1 = 1.7, r2 = midU - 1.0;
      p = P((r1 + r2) / 2, 0.66);
      this.whRack(p.x, p.z, r2 - r1, 'x', Y);
      r1 = midU + 0.9; r2 = W - 1.4;
      p = P((r1 + r2) / 2, 0.66);
      this.whRack(p.x, p.z, r2 - r1, 'x', Y);

      /* --- 동쪽 벽 철제 랙 --- */
      p = P(W - 0.65, 6.0);
      this.whRack(p.x, p.z, 5.2, 'z', Y);

      /* --- 랙 선반 위 상자 --- */
      p = P(3.1, 0.66); this.whCrate(p.x, Y + 0.98, p.z, 0.55);
      p = P(4.0, 0.66); this.whCrate(p.x, Y + 0.98, p.z, 0.42);
      p = P(5.5, 0.66); this.whCrate(p.x, Y + 0.98, p.z, 0.5);
      p = P(midU + 1.7, 0.66); this.whCrate(p.x, Y + 0.98, p.z, 0.5);
      p = P(midU + 2.6, 0.66); this.whCrate(p.x, Y + 1.73, p.z, 0.46);
      p = P(W - 0.65, 4.4); this.whCrate(p.x, Y + 0.98, p.z, 0.5);
      p = P(W - 0.65, 7.6); this.whCrate(p.x, Y + 0.98, p.z, 0.44);

      /* --- 바닥 상자 더미 (동남쪽 구석) --- */
      p = P(W - 2.5, D - 4.3); this.whCrate(p.x, Y, p.z, 1.0, 0.06);
      p = P(W - 2.5, D - 3.2); this.whCrate(p.x, Y, p.z, 0.92, -0.04);
      p = P(W - 2.55, D - 3.26); this.whCrate(p.x, Y + 1.0, p.z, 0.7, 0.22);
      p = P(W - 1.35, D - 3.9); this.whCrate(p.x, Y, p.z, 0.82, 0.12);

      /* --- 파렛트 + 그 위 상자 --- */
      p = P(6.4, D - 3.3); this.whPallet(p.x, p.z, 'x', Y);
      p = P(6.4, D - 3.3); this.whCrate(p.x, Y + 0.18, p.z, 0.86, 0.03);
      p = P(6.5, D - 3.35); this.whCrate(p.x, Y + 1.06, p.z, 0.62, -0.18);
      p = P(7.5, D - 4.6); this.whPallet(p.x, p.z, 'z', Y);
      p = P(7.5, D - 4.6); this.whBox(p.x, Y + 0.18, p.z, 0.86, 0.6, 0.9, 0.1);

      /* --- 보관 드럼 (서쪽 벽 · 동쪽 벽) --- */
      const dc = [0x5f7a52, 0x7a5a3c, 0x4f6b7d, 0x6d6a4f];
      p = P(0.75, D - 5.2); this.whDrum(p.x, p.z, dc[0], Y);
      p = P(0.75, D - 4.2); this.whDrum(p.x, p.z, dc[1], Y);
      p = P(0.75, D - 3.2); this.whDrum(p.x, p.z, dc[2], Y);
      p = P(W - 1.0, D - 7.0); this.whDrum(p.x, p.z, dc[3], Y);
      p = P(W - 1.0, 2.2); this.whDrum(p.x, p.z, dc[0], Y);

      /* --- 골판지 상자 몇 개 (칸막이 남쪽 · 북동 구석) --- */
      p = P(2.1, 5.4); this.whBox(p.x, Y, p.z, 0.72, 0.56, 0.62, 0.14);
      p = P(2.85, 5.85); this.whBox(p.x, Y, p.z, 0.52, 0.44, 0.5, -0.22);
      p = P(2.1, 5.4); this.whBox(p.x, Y + 0.56, p.z, 0.5, 0.34, 0.46, 0.3);
      p = P(W - 3.2, 1.9); this.whBox(p.x, Y, p.z, 0.66, 0.48, 0.6, 0.08);

      /* --- 천장 등 4개 (건물이 넓어서 한 줄로는 어둡다) --- */
      p = P(W * 0.3, D * 0.3); this.whLamp(p.x, p.z);
      p = P(W * 0.3, D * 0.72); this.whLamp(p.x, p.z);
      p = P(W * 0.72, D * 0.3); this.whLamp(p.x, p.z);
      p = P(W * 0.72, D * 0.72); this.whLamp(p.x, p.z);
    }

    shop(x0, x1, z0, z1) {
      const h = 3.4, t = 0.26;
      /* 가게 안(바닥) — 눈더미·장식이 들어오지 않게 영역을 기억해 둔다 */
      this.shopRect = { x0, x1, z0, z1 };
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
       🛒 상점 NPC (아레나 단층 상가)
       ============================================================ */
    shopKeeper(x, z) {
      /* 기존 나무 카운터(shop() 의 x1-0.9 상자) 위 소품 — 금전 등록기 · 진열 상자 */
      this.box(0.26, 0.24, 0.32, -41.10, 1.12, z - 0.62, this.texMat('metal', 1, 1));
      this.box(0.24, 0.16, 0.26, -41.10, 1.08, z + 0.55, this.texMat('wood', 1, 1));
      /* 사람 — 초록 제복 병사 모델을 그대로 세워 팔을 내리고 카운터를 본다 */
      let sol = null;
      if (LSF.Soldier) {
        sol = new LSF.Soldier('green');
        sol.baseY = 0;
        sol.group.position.set(x, 0, z);
        sol.group.rotation.y = Math.PI / 2;   /* +x(출입구) 쪽을 바라본다 */
        sol.setAim(false);
        sol.animate(0.016, 0, false);
        sol.setHP(100);
        sol.setName('🛒 상점 NPC', '#ffe9a8', null, 'rgba(9,15,21,.82)');
        sol.tag.scale.set(0.9, 0.225, 1);
        sol.tag.position.set(0, 2.12, 0);
        if (sol.rifle) sol.rifle.visible = false;
        this.scene.add(sol.group);
      }
      /* 출입구 위 간판 — 멀리서도 상점인 걸 알아보게 */
      if (LSF.nameSprite) {
        const sign = LSF.nameSprite('🛒 상점', '#ffe6a1', null, 'rgba(9,15,21,.86)');
        sign.scale.set(2.1, 0.52, 1);
        sign.position.set(-39.9, 3.05, z);
        sign.rotation.y = Math.PI / 2;   /* 동쪽(거리)을 향한다 */
        this.scene.add(sign);
      }
      this.shopSpot = { x, z };
      this.shopNpc = sol;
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
    pointFree(x, z, r, aboveY) {
      const cs = this.colliders;
      for (let i = 0; i < cs.length; i++) {
        const c = cs[i];
        if (c.maxY < 0.5) continue;
        /* aboveY 를 주면 발밑 높이보다 낮은 것(계단·지붕 바닥)은 장애물로 치지 않는다 */
        if (aboveY !== undefined && c.maxY <= aboveY + 0.55) continue;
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
