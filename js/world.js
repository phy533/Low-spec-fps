/* ============================================================
   world.js — 시가전 맵 (2층 건물 · 외부 계단 · 옥상 · 엄폐물)
   ============================================================ */
(function () {
  const U = LSF.U;

  class World {
    constructor(scene) {
      this.scene = scene;
      this.colliders = [];   // {minX,minY,minZ,maxX,maxY,maxZ,kind}
      this.rayMeshes = [];   // world geometry that stops bullets
      this.spawns = [];
      this.roofY = 6.6;
      this.build();
    }

    /* -------- primitives -------- */
    box(w, h, d, x, y, z, mat, opts) {
      opts = opts || {};
      const g = new THREE.BoxGeometry(w, h, d);
      const m = new THREE.Mesh(g, mat);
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
      // one textured pane per window (frame is painted into the texture)
      const mat = new THREE.MeshLambertMaterial({ map: U.tex.window(), color: 0xffffff });
      const t = 0.08;
      const pane = axis === 'x'
        ? new THREE.Mesh(new THREE.BoxGeometry(t, h, w), mat)
        : new THREE.Mesh(new THREE.BoxGeometry(w, h, t), mat);
      pane.position.set(x, y, z);
      this.scene.add(pane); this.rayMeshes.push(pane);
      const sill = new THREE.Mesh(axis === 'x'
        ? new THREE.BoxGeometry(0.2, 0.07, w + 0.2)
        : new THREE.BoxGeometry(w + 0.2, 0.07, 0.2), U.flat(0x6a6c66));
      sill.position.set(x, y - h / 2 - 0.02, z);
      this.scene.add(sill);
    }

    slab(x0, x1, z0, z1, y, th, hole) {
      const mat = this.texMat('concreteDark', 4, 4);
      const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
      if (!hole) {
        this.box(x1 - x0, th, z1 - z0, cx, y, cz, mat, { kind: 'floor' });
        return;
      }
      // north strip / south strip / west+east strips beside the hole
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
      const n = Math.max(2, Math.round(len / 1.2));
      for (let i = 0; i <= n; i++) {
        const t = i / n;
        const p = new THREE.Mesh(new THREE.BoxGeometry(0.045, h, 0.045), mat);
        p.position.set(U.lerp(x0, x1, t), y + h / 2, U.lerp(z0, z1, t));
        this.scene.add(p);
      }
    }

    sandbags(cx, cz, rows, cols, ry) {
      const mat = this.texMat('sandbag', 1, 1);
      const g = new THREE.Group();
      for (let r = 0; r < rows; r++) {
        const n = cols - (r % 2 ? 0 : 0);
        for (let c = 0; c < n; c++) {
          const bw = 0.62, bh = 0.3, bd = 0.34;
          const m = new THREE.Mesh(new THREE.BoxGeometry(bw, bh, bd), mat);
          m.position.set((c - (n - 1) / 2) * (bw + 0.03), 0.15 + r * (bh - 0.02),
            (r % 2 ? 0.04 : -0.04));
          m.rotation.y = U.rand(-0.05, 0.05);
          g.add(m);
        }
      }
      g.position.set(cx, 0, cz);
      g.rotation.y = ry || 0;
      this.scene.add(g);
      g.traverse(o => { if (o.isMesh) this.rayMeshes.push(o); });
      // collider from the group's footprint
      const w = cols * 0.66 + 0.2, d = 0.62, h = rows * 0.28;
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
      return this.box(s, s, s, x, (y || 0) + s / 2, z, mat, { ry: ry || 0 });
    }

    barrel(x, z, matKey) {
      const geo = new THREE.CylinderGeometry(0.29, 0.29, 0.9, 12);
      const m = new THREE.Mesh(geo, this.texMat(matKey || 'rustMetal', 1, 1));
      m.position.set(x, 0.45, z); this.scene.add(m); this.rayMeshes.push(m);
      this.collideBox(x, 0.45, z, 0.58, 0.9, 0.58);
      return m;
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
      return g;
    }

    lamp(x, z) {
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.12, 5.6, 8), U.flat(0x4a4f55));
      pole.position.set(x, 2.8, z); this.scene.add(pole);
      const arm = new THREE.Mesh(new THREE.BoxGeometry(1.3, 0.1, 0.12), U.flat(0x4a4f55));
      arm.position.set(x + 0.6, 5.5, z); this.scene.add(arm);
      const head = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.16, 0.34), U.glow(0xfff0c8));
      head.position.set(x + 1.15, 5.42, z); this.scene.add(head);
      this.collideBox(x, 2.8, z, 0.3, 5.6, 0.3);
    }

    tree(x, z, s) {
      s = s || 1;
      const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.18 * s, 0.26 * s, 2.6 * s, 7), U.flat(0x4a3a2a));
      trunk.position.set(x, 1.3 * s, z); this.scene.add(trunk); this.rayMeshes.push(trunk);
      const leafM = U.flat(0x35482c);
      for (let i = 0; i < 3; i++) {
        const c = new THREE.Mesh(new THREE.IcosahedronGeometry(1.15 * s * (1 - i * 0.18), 0), leafM);
        c.position.set(x + U.rand(-0.4, 0.4) * s, (2.8 + i * 0.85) * s, z + U.rand(-0.4, 0.4) * s);
        this.scene.add(c);
      }
      this.collideBox(x, 1.3 * s, z, 0.5, 2.6 * s, 0.5);
    }

    container(x, z, ry, color) {
      const mat = new THREE.MeshLambertMaterial({ map: U.tex.metal(), color });
      const g = new THREE.Group();
      const b = new THREE.Mesh(new THREE.BoxGeometry(2.5, 2.6, 6.1), mat);
      b.position.y = 1.3; g.add(b);
      for (let i = -2; i <= 2; i++) {
        const rib = new THREE.Mesh(new THREE.BoxGeometry(0.08, 2.5, 0.1), U.flat(0x2c3136));
        rib.position.set(1.26, 1.3, i * 1.1); g.add(rib);
        const rib2 = rib.clone(); rib2.position.x = -1.26; g.add(rib2);
      }
      g.position.set(x, 0, z); g.rotation.y = ry || 0;
      this.scene.add(g); g.traverse(o => { if (o.isMesh) this.rayMeshes.push(o); });
      const cs = Math.abs(Math.cos(ry || 0)), sn = Math.abs(Math.sin(ry || 0));
      this.collideBox(x, 1.3, z, 2.5 * cs + 6.1 * sn, 2.6, 2.5 * sn + 6.1 * cs);
      this.groundShadow(x, z, 3.2 * cs + 6.8 * sn, 3.2 * sn + 6.8 * cs, 0.5, ry);
      return g;
    }

    /* 문 — 경첩에 매달린 금속 문짝. 열린 각도로 세워 두고 충돌체는 넣지 않아 출입이 막히지 않는다 */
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
      // 문짝 테두리 + 손잡이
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
      return g;
    }

    /* ============================================================
       BUILD
       ============================================================ */
    build() {
      const S = this.scene;
      /* ---- sky ---- */
      const skyGeo = new THREE.SphereGeometry(220, 24, 14);
      const skyMat = new THREE.ShaderMaterial({
        side: THREE.BackSide, depthWrite: false, fog: false,
        uniforms: {
          top: { value: new THREE.Color(0x3d6491) },
          mid: { value: new THREE.Color(0xa8bccc) },
          bot: { value: new THREE.Color(0xe6d8bd) }
        },
        vertexShader: 'varying vec3 vP; void main(){ vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
        fragmentShader: 'uniform vec3 top; uniform vec3 mid; uniform vec3 bot; varying vec3 vP;' +
          'void main(){ float h = normalize(vP).y;' +
          ' vec3 c = h > 0.08 ? mix(mid, top, clamp((h-0.08)/0.7,0.0,1.0)) : mix(bot, mid, clamp((h+0.12)/0.2,0.0,1.0));' +
          ' gl_FragColor = vec4(c,1.0); }'
      });
      S.add(new THREE.Mesh(skyGeo, skyMat));
      S.fog = new THREE.Fog(0xbcc6cd, 48, 150);

      /* ---- lights ---- */
      S.add(new THREE.HemisphereLight(0xc6dcf0, 0x4a4636, 1.35));
      S.add(new THREE.AmbientLight(0x55606c, 0.35));
      const sun = new THREE.DirectionalLight(0xffeacb, 1.95);
      sun.position.set(-34, 52, 26); S.add(sun);
      const fill = new THREE.DirectionalLight(0x9fc0e0, 0.45);
      fill.position.set(28, 18, -30); S.add(fill);

      /* ---- ground ---- */
      const ground = new THREE.Mesh(new THREE.PlaneGeometry(190, 190),
        new THREE.MeshLambertMaterial({ map: (() => { const t = U.tex.ground().clone(); t.needsUpdate = true; t.repeat.set(26, 26); return t; })() }));
      ground.rotation.x = -Math.PI / 2; ground.position.y = -0.03;
      S.add(ground); this.rayMeshes.push(ground);

      const roadMat = (() => {
        const t = U.tex.asphalt().clone(); t.needsUpdate = true; t.repeat.set(5, 34);
        return new THREE.MeshLambertMaterial({ map: t });
      })();
      const road = new THREE.Mesh(new THREE.PlaneGeometry(12, 96), roadMat);
      road.rotation.x = -Math.PI / 2; road.position.set(0, 0.005, 0); S.add(road); this.rayMeshes.push(road);
      const cross = new THREE.Mesh(new THREE.PlaneGeometry(96, 10), roadMat);
      cross.rotation.x = -Math.PI / 2; cross.position.set(0, 0.006, 32); S.add(cross); this.rayMeshes.push(cross);

      /* sidewalks (raised 0.14) */
      const swMat = this.texMat('concrete', 3, 30);
      [[-8, 0, 4, 96], [8, 0, 4, 96]].forEach(p => {
        this.box(p[2], 0.28, p[3], p[0], 0.0, p[1], swMat, { kind: 'walk' });
      });
      const swMat2 = this.texMat('concrete', 26, 3);
      this.box(96, 0.28, 3.4, 0, 0, 26.0, swMat2, { kind: 'walk' });

      /* lane markings */
      const mark = U.glow(0xd8d4b8);
      for (let z = -44; z < 44; z += 8) {
        const m = new THREE.Mesh(new THREE.PlaneGeometry(0.22, 4.2), mark);
        m.rotation.x = -Math.PI / 2; m.position.set(0, 0.012, z); S.add(m);
      }
      for (let i = 0; i < 7; i++) {
        const m = new THREE.Mesh(new THREE.PlaneGeometry(0.55, 5.6), mark);
        m.rotation.x = -Math.PI / 2; m.position.set(-4.6 + i * 1.55, 0.013, 27.2); S.add(m);
      }
      const lineMat = U.glow(0xe8e3c4);
      [-6.1, 6.1].forEach(x => {
        const m = new THREE.Mesh(new THREE.PlaneGeometry(0.14, 96), lineMat);
        m.rotation.x = -Math.PI / 2; m.position.set(x, 0.011, 0); S.add(m);
      });

      /* ================= BUILDING A (west, 2 floors + roof) ================= */
      const A = { x0: -28, x1: -13, z0: -28, z1: -8, h: 6.6 };
      this.building(A, { door: 'south', stair: 'south', stairDir: 'west' });

      /* ================= BUILDING B (east, 2 floors + roof) ================= */
      const B = { x0: 13, x1: 28, z0: 2, z1: 22, h: 6.6 };
      this.building(B, { door: 'west', stair: 'north', stairDir: 'east' });

      /* ================= SHOP (single floor, open front) ================= */
      this.shop(-26.5, -15.4, 2.4, 12.0);

      /* ================= PROPS ================= */
      // sandbag nests
      this.sandbags(0, 24.2, 3, 7, 0);
      this.sandbags(-7.2, -2, 2, 5, Math.PI / 2);
      this.sandbags(9.2, 14.5, 2, 5, Math.PI / 2);
      this.sandbags(-19.5, -5.2, 2, 5, 0);
      this.sandbags(18.5, 30.0, 3, 6, 0.4);

      // crates / barrels
      this.crate(-6.9, 6.2, 1.1); this.crate(-7.4, 7.6, 0.9); this.crate(-11.9, -9.0, 1.0, 0);
      this.crate(7.2, 4.0, 1.0); this.crate(7.0, 5.3, 0.85); this.crate(-18.0, 14.6, 1.0);
      this.crate(22.0, -4.0, 1.15); this.crate(-8.0, 20.0, 1.0); this.crate(-9.2, 20.4, 0.8, 1.0);
      this.crate(11.6, 25.0, 1.0);
      this.barrel(-6.6, 9.4); this.barrel(-7.3, 9.9); this.barrel(20.4, -8.4); this.barrel(9.4, 1.2);

      // concrete barriers
      this.barrier(0, 6.0, 0.06); this.barrier(2.4, 16.4, -0.1);
      this.barrier(-2.8, -6.0, 0.14); this.barrier(20.0, 32.4, Math.PI / 2);
      this.barrier(-14.0, 24.0, 0.0);

      // cars
      this.car(-4.2, 12.5, 0.05, 0x3c4a58);
      this.car(3.9, -14.0, Math.PI + 0.03, 0x5a3b38);
      this.car(-3.0, 40.0, Math.PI / 2, 0x4a4f42);

      // containers
      this.container(-20.0, 30.4, 0.0, 0x8a4a34);
      this.container(-20.5, 36.6, 0.06, 0x3e5a68);
      this.container(21.0, -20.0, Math.PI / 2, 0x5a6042);

      // lamps / trees
      this.lamp(-7.2, 22.0); this.lamp(7.2, 2.0); this.lamp(-7.2, -18.0); this.lamp(7.2, 40.0);
      this.tree(-11.4, 22.6, 1.0); this.tree(11.0, -6.0, 0.9); this.tree(-12.0, 38.6, 1.1);

      // rooftop furniture
      this.crate(-20.0, -22.0, 1.1, this.roofY);
      this.sandbags(-17.0, -25.2, 2, 4, 0);
      this.crate(19.0, 17.6, 1.0, this.roofY);

      // spawns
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
        { x: 16.0, y: 0, z: 33.0, yaw: -Math.PI / 2 }
      ];
    }

    building(b, o) {
      const { x0, x1, z0, z1, h } = b;
      const t = 0.34;
      const matF = 'concrete', matU = 'bricks';
      const H = h;      // wall top / roof slab centre
      const fh = 3.2;   // second-floor slab centre

      /* exterior walls, split for the door gap */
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

      /* second floor slab — 내부 계단을 없앴으므로 구멍 없이 통짜로 깐다 */
      this.slab(x0, x1, z0, z1, fh, 0.26, null);

      /* roof slab */
      this.box(x1 - x0, 0.3, z1 - z0, (x0 + x1) / 2, H, (z0 + z1) / 2,
        this.texMat('concreteDark', 4, 4), { kind: 'roof' });

      /* parapet walls (gap where the external stair lands) */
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

      /* windows */
      const wy1 = 1.85, wy2 = 4.95;
      const westDoorZ = (o.door === 'west') ? (z0 + z1) / 2 + 2.0 : null;
      for (let i = 0; i < 3; i++) {
        const z = z0 + 3.4 + i * 4.2;
        this.window(x1, wy1, z, 1.7, 1.5, 'x');
        this.window(x1, wy2, z, 1.7, 1.5, 'x');
        /* 문이 있는 서쪽 벽에서는 출입구를 가리는 창을 달지 않는다 */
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

      /* interior wall */
      const midX = (x0 + x1) / 2 + 1.5;
      this.box(0.24, fh, (z1 - z0) * 0.5, midX, fh / 2, z0 + (z1 - z0) * 0.28, this.texMat('concreteDark', 1, 1));

      /* 입구 문 — 양문을 활짝 열어 둔다 (출입 그대로 가능) */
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

      /* external concrete stair up to the roof */
      const steps = 22, rise = 0.3, run = 0.57;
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
      // open east front with a lintel
      this.wallSeg(x1, z0, x1, z0 + 0.9, 0, h, 'bricks', t);
      this.wallSeg(x1, z1 - 0.9, x1, z1, 0, h, 'bricks', t);
      this.wallSeg(x1, z0 + 0.9, x1, z1 - 0.9, 2.7, h, 'bricks', t);
      this.box(x1 - x0, 0.28, z1 - z0, (x0 + x1) / 2, h, (z0 + z1) / 2, this.texMat('concreteDark', 2, 2), { kind: 'roof' });
      // counter + shelves
      this.box(0.5, 1.0, 2.6, x1 - 0.9, 0.5, (z0 + z1) / 2, this.texMat('wood', 1, 1));
      this.box(0.6, 1.9, 4.2, x0 + 0.7, 0.95, (z0 + z1) / 2, this.texMat('metal', 1, 1));
      // awning
      const aw = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.1, z1 - z0 - 1.2), U.flat(0x8d3b32));
      aw.position.set(x1 + 0.95, 2.95, (z0 + z1) / 2); aw.rotation.z = 0.1;
      this.scene.add(aw);
      // sign
      const sign = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.6, 3.2), U.glow(0xd9b064));
      sign.position.set(x1 + 0.1, 3.55, (z0 + z1) / 2); this.scene.add(sign);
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
      for (let i = 0; i < 14; i++) {
        const s = U.pick(this.spawns);
        const d = from ? Math.hypot(s.x - from.x, s.z - from.z) : 0;
        if (d > minDist) return s;
        if (d > bestD) { bestD = d; best = s; }
      }
      return best;
    }
  }

  LSF.World = World;
})();
