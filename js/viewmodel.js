/* ============================================================
   viewmodel.js — 1인칭 M4A1 (힙샷 + 수평 일직선 정조준 · 레드도트 0px)
   ============================================================ */
(function () {
  const U = LSF.U;

  const SIGHT_Y = 0.107 + 0.0285;   // 도트의 총 로컬 높이 (사이트 그룹 y + 도트 y)
  const SIGHT_Z = -0.34 + 0.036;    // 도트의 총 로컬 앞뒤 위치 (사이트 그룹 z + 도트 z)

  function mesh(geo, mat, x, y, z) {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x || 0, y || 0, z || 0);
    return m;
  }
  function box(w, h, d, mat) { return new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat); }

  class ViewModel {
    constructor() {
      this.scene = new THREE.Scene();
      this.camera = new THREE.PerspectiveCamera(58, 1, 0.16, 6);
      this.scene.add(this.camera);

      this.ads = 0;       // 0 hip → 1 aimed
      this.adsTarget = 0;
      this.lock = null;
      this.kick = 0;
      this.kickRot = 0;
      this.kickRoll = 0;
      this.swayX = 0; this.swayY = 0;
      this.bobT = 0;
      this.reloadT = -1;
      this.reloadDur = 2.05;
      this.flashT = 0;
      this.shells = [];
      this.moving = 0;

      /* lights */
      this.scene.add(new THREE.HemisphereLight(0xdceaf6, 0x33322a, 2.0));
      const key = new THREE.DirectionalLight(0xfff2de, 2.6);
      key.position.set(-0.9, 1.4, 0.8);
      this.scene.add(key);
      const top = new THREE.DirectionalLight(0xffffff, 1.5);
      top.position.set(0.2, 2.0, -0.4);
      this.scene.add(top);
      const rim = new THREE.DirectionalLight(0x7fb0dc, 1.4);
      rim.position.set(1.2, 0.3, -0.9);
      this.scene.add(rim);

      this.buildGun();
      this.poseHip = { x: 0.205, y: -0.235, z: -0.36, rx: 0.03, ry: 0.075, rz: -0.05 };
      this.adsPos = { x: 0, y: -SIGHT_Y, z: -0.22 };
    }

    buildGun() {
      const g = new THREE.Group();
      this.gun = g;
      this.scene.add(g);

      const metal = U.flat(0x565f69);
      const metalDark = U.flat(0x343b43);
      const metalLight = U.flat(0x77828e);
      const poly = U.flat(0x3c444d);
      const metalTex = U.mat('metal', 1, 2);
      const metalTex2 = U.mat('metal', 1, 1);
      const tan = U.flat(0x6a5a41);
      const glove = U.flat(0x1b1f22);
      const sleeve = U.flat(0x2c3a34);

      /* ---- receiver ---- */
      g.add(mesh(new THREE.BoxGeometry(0.058, 0.072, 0.30), metalTex, 0, -0.030, -0.225));
      g.add(mesh(new THREE.BoxGeometry(0.002, 0.002, 0.30), metalLight, -0.028, 0.005, -0.225));
      g.add(mesh(new THREE.BoxGeometry(0.002, 0.002, 0.30), metalLight, 0.028, 0.005, -0.225));
      g.add(mesh(new THREE.BoxGeometry(0.056, 0.044, 0.28), metalTex2, 0, 0.046, -0.235));
      // rail
      g.add(mesh(new THREE.BoxGeometry(0.052, 0.012, 0.30), metalTex2, 0, 0.071, -0.235));
      g.add(mesh(new THREE.BoxGeometry(0.003, 0.006, 0.30), metalLight, -0.0255, 0.074, -0.235));
      g.add(mesh(new THREE.BoxGeometry(0.003, 0.006, 0.30), metalLight, 0.0255, 0.074, -0.235));
      // rail slots only forward of the optic (subtle)
      for (let i = 0; i < 5; i++) {
        g.add(mesh(new THREE.BoxGeometry(0.048, 0.014, 0.008), metal, 0, 0.071, -0.40 - i * 0.045));
      }
      // top edge highlight
      g.add(mesh(new THREE.BoxGeometry(0.004, 0.004, 0.30), metalLight, -0.027, 0.066, -0.235));
      // (no rail ribs near the eye — they read as stairs when aiming)
      // ejection port + forward assist details
      g.add(mesh(new THREE.BoxGeometry(0.002, 0.028, 0.055), U.flat(0x0e1113), 0.033, 0.005, -0.20));
      g.add(mesh(new THREE.BoxGeometry(0.012, 0.012, 0.03), metalLight, 0.034, 0.042, -0.155));
      // charging handle
      g.add(mesh(new THREE.BoxGeometry(0.05, 0.012, 0.026), metalDark, 0, 0.062, 0.02));
      // castle nut / buffer tube
      const tube = mesh(new THREE.CylinderGeometry(0.019, 0.019, 0.17, 10), metalDark, 0, 0.006, 0.005);
      tube.rotation.x = Math.PI / 2; g.add(tube);
      g.add(mesh(new THREE.CylinderGeometry(0.026, 0.026, 0.02, 10), metalLight, 0, 0.006, -0.055));

      /* ---- stock ---- */
      g.add(mesh(new THREE.BoxGeometry(0.048, 0.085, 0.15), poly, 0, -0.011, 0.115));
      g.add(mesh(new THREE.BoxGeometry(0.052, 0.11, 0.03), metalDark, 0, -0.012, 0.193));
      g.add(mesh(new THREE.BoxGeometry(0.05, 0.028, 0.10), metalDark, 0, 0.036, 0.10));
      // cheek rest
      g.add(mesh(new THREE.BoxGeometry(0.044, 0.018, 0.10), poly, 0, 0.028, 0.12));

      /* ---- handguard ---- */
      const hg = mesh(new THREE.CylinderGeometry(0.034, 0.034, 0.26, 12), metalTex, 0, 0.0, -0.505);
      hg.rotation.x = Math.PI / 2; g.add(hg);
      g.add(mesh(new THREE.BoxGeometry(0.05, 0.016, 0.26), metalDark, 0, 0.032, -0.505));
      // M-LOK slots
      for (let s = 0; s < 2; s++) for (let i = 0; i < 5; i++) {
        g.add(mesh(new THREE.BoxGeometry(0.002, 0.018, 0.026), metalDark,
          s ? 0.0315 : -0.0315, 0.0, -0.63 + i * 0.052));
      }
      g.add(mesh(new THREE.BoxGeometry(0.064, 0.012, 0.26), metalDark, 0, 0.036, -0.505));
      g.add(mesh(new THREE.BoxGeometry(0.066, 0.01, 0.02), metalLight, 0, -0.036, -0.40));
      // barrel + gas block
      const barrel = mesh(new THREE.CylinderGeometry(0.0105, 0.0115, 0.24, 8), metalDark, 0, 0.004, -0.755);
      barrel.rotation.x = Math.PI / 2; g.add(barrel);
      g.add(mesh(new THREE.BoxGeometry(0.03, 0.038, 0.05), metal, 0, 0.012, -0.655));
      // muzzle brake
      g.add(mesh(new THREE.CylinderGeometry(0.017, 0.019, 0.075, 8), metal, 0, 0.004, -0.895));
      for (let i = 0; i < 3; i++) {
        g.add(mesh(new THREE.BoxGeometry(0.038, 0.006, 0.008), metalDark, 0, 0.004, -0.915 + i * 0.022));
      }
      // front sling loop
      g.add(mesh(new THREE.BoxGeometry(0.008, 0.03, 0.008), metalDark, -0.036, -0.03, -0.60));

      /* ---- magazine + grip + trigger ---- */
      const mag = mesh(new THREE.BoxGeometry(0.046, 0.175, 0.075), poly, 0, -0.132, -0.205);
      mag.rotation.x = -0.16; g.add(mag);
      this.magMesh = mag;
      g.add(mesh(new THREE.BoxGeometry(0.05, 0.03, 0.08), metalDark, 0, -0.055, -0.21));
      const grip = mesh(new THREE.BoxGeometry(0.046, 0.14, 0.062), poly, 0, -0.115, -0.105);
      grip.rotation.x = 0.30; g.add(grip);
      g.add(mesh(new THREE.BoxGeometry(0.05, 0.012, 0.07), metalDark, 0, -0.20, -0.075));
      // trigger guard
      g.add(mesh(new THREE.BoxGeometry(0.022, 0.006, 0.058), metalDark, 0, -0.075, -0.145));
      g.add(mesh(new THREE.BoxGeometry(0.006, 0.032, 0.006), metalDark, 0, -0.062, -0.17));
      // bolt catch / mag release
      g.add(mesh(new THREE.BoxGeometry(0.008, 0.018, 0.012), metalLight, 0.033, -0.03, -0.15));
      g.add(mesh(new THREE.BoxGeometry(0.006, 0.016, 0.016), metalLight, -0.033, -0.01, -0.18));

      /* ---- red dot sight ---- */
      const sight = new THREE.Group();
      sight.position.set(0, 0.107, -0.34);
      g.add(sight);
      this.sight = sight;
      // riser from the rail up to the optic
      g.add(mesh(new THREE.BoxGeometry(0.036, 0.03, 0.07), metalDark, 0, 0.088, -0.34));
      sight.add(mesh(new THREE.BoxGeometry(0.038, 0.016, 0.075), metalDark, 0, 0.0, 0));
      for (const s of [-1, 1]) {
        sight.add(mesh(new THREE.BoxGeometry(0.008, 0.012, 0.014), metalLight, s * 0.014, 0.012, 0.012));
      }
      // hood: two side walls + top + bottom bars
      const hw = 0.027, hh = 0.0285, ht = 0.0042, hz = 0.028;
      for (const s of [-1, 1]) {
        sight.add(mesh(new THREE.BoxGeometry(ht, hh * 2 + ht, 0.062), metal, s * (hw + ht / 2), hh, 0));
      }
      sight.add(mesh(new THREE.BoxGeometry(hw * 2 + ht * 2, ht, 0.062), metal, 0, hh * 2, 0));
      sight.add(mesh(new THREE.BoxGeometry(hw * 2 + ht * 2, ht * 0.8, 0.062), metalDark, 0, 0, 0));
      // lens
      const lensMat = new THREE.MeshBasicMaterial({ color: 0x9fd6ff, transparent: true, opacity: 0.10, side: THREE.DoubleSide });
      const lens = mesh(new THREE.PlaneGeometry(0.048, 0.048), lensMat, 0, hh, 0.030);
      sight.add(lens);
      const lens2 = mesh(new THREE.PlaneGeometry(0.048, 0.048), lensMat.clone(), 0, hh, -0.030);
      sight.add(lens2);
      // red dot (exactly on the sight axis)
      const dotMat = new THREE.SpriteMaterial({
        map: U.tex.dot(), color: 0xff1a10, blending: THREE.AdditiveBlending,
        transparent: true, depthWrite: false, depthTest: true, opacity: 1.0
      });
      this.dot = new THREE.Sprite(dotMat);
      this.dot.scale.setScalar(0.012);
      this.dot.position.set(0, hh, 0.036);
      sight.add(this.dot);
      // small glow behind dot
      const glow = new THREE.Sprite(new THREE.SpriteMaterial({
        map: U.tex.dot(), color: 0xff3a20, blending: THREE.AdditiveBlending,
        transparent: true, depthWrite: false, depthTest: true, opacity: 0.42
      }));
      glow.scale.setScalar(0.030);
      glow.position.copy(this.dot.position);
      glow.position.z += 0.001;
      sight.add(glow);
      this.dotGlow = glow;

      /* ---- hands / arms ---- */
      const handL = new THREE.Group();
      handL.position.set(0.0, -0.055, -0.50);
      g.add(handL);
      handL.add(mesh(new THREE.BoxGeometry(0.085, 0.085, 0.135), glove, 0, 0, 0));
      // fingers wrapping the handguard
      for (let i = 0; i < 4; i++) {
        handL.add(mesh(new THREE.BoxGeometry(0.085, 0.017, 0.02), glove, 0, 0.038 - i * 0.024, 0.062));
      }
      handL.add(mesh(new THREE.BoxGeometry(0.03, 0.07, 0.05), glove, -0.048, 0.02, 0.01));
      // thumb over the top
      handL.add(mesh(new THREE.BoxGeometry(0.028, 0.03, 0.06), glove, 0.04, 0.045, -0.01));
      const armL = mesh(new THREE.BoxGeometry(0.10, 0.10, 0.34), sleeve, 0.015, -0.095, -0.30);
      armL.rotation.set(0.32, 0.06, 0.13);
      g.add(armL);
      const cuffL = mesh(new THREE.BoxGeometry(0.105, 0.06, 0.05), U.flat(0x1f2a25), 0.005, -0.075, -0.40);
      g.add(cuffL);

      const handR = new THREE.Group();
      handR.position.set(0.005, -0.125, -0.095);
      g.add(handR);
      handR.add(mesh(new THREE.BoxGeometry(0.075, 0.10, 0.10), glove, 0, 0, 0));
      handR.add(mesh(new THREE.BoxGeometry(0.02, 0.055, 0.075), glove, -0.045, 0.02, 0.01));
      for (let i = 0; i < 3; i++) {
        handR.add(mesh(new THREE.BoxGeometry(0.07, 0.018, 0.02), glove, 0.0, 0.035 - i * 0.026, -0.052));
      }
      const armR = mesh(new THREE.BoxGeometry(0.10, 0.10, 0.32), sleeve, 0.075, -0.20, 0.02);
      armR.rotation.set(-0.45, -0.18, -0.22);
      g.add(armR);
      g.add(mesh(new THREE.BoxGeometry(0.11, 0.06, 0.06), U.flat(0x1f2a25), 0.05, -0.165, -0.04));

      /* ---- muzzle flash ---- */
      this.muzzle = new THREE.Sprite(new THREE.SpriteMaterial({
        map: U.tex.flash(), color: 0xffd79a, blending: THREE.AdditiveBlending,
        transparent: true, depthWrite: false, depthTest: false
      }));
      this.muzzle.position.set(0, 0.004, -0.93);
      this.muzzle.scale.setScalar(0.18);
      this.muzzle.visible = false;
      g.add(this.muzzle);
      this.muzzleLight = new THREE.PointLight(0xffc070, 0, 2.0);
      this.muzzleLight.position.set(0, 0, -0.9);
      g.add(this.muzzleLight);

      /* ---- shell brass ---- */
      this.shellGeo = new THREE.CylinderGeometry(0.006, 0.006, 0.022, 5);
      this.shellMat = new THREE.MeshBasicMaterial({ color: 0xd7b25a });
    }

    resize(aspect) { this.camera.aspect = aspect; this.camera.updateProjectionMatrix(); }

    setADS(on) { this.adsTarget = on ? 1 : 0; }
    isReloading() { return this.reloadT >= 0; }

    reload() {
      if (this.reloadT >= 0) return;
      this.reloadT = 0;
    }

    shoot() {
      this.kick = 1;
      this.kickRot = 1;
      this.kickRoll = U.rand(-1, 1);
      this.flashT = 0.055;
      this.muzzle.visible = true;
      this.muzzle.material.rotation = Math.random() * 6.28;
      this.muzzle.scale.setScalar(U.rand(0.15, 0.26));
      this.muzzleLight.intensity = 2.2;
      // brass
      if (this.shells.length < 8) {
        const m = new THREE.Mesh(this.shellGeo, this.shellMat);
        m.position.set(0.03, 0.0, -0.19);
        m.userData.v = new THREE.Vector3(U.rand(0.6, 1.2), U.rand(0.6, 1.2), U.rand(0.2, 0.6));
        m.userData.life = 1.1;
        this.scene.add(m);
        this.shells.push(m);
      }
    }

    update(dt, moving, swayDX, swayDY) {
      this.moving = U.damp(this.moving, moving, 8, dt);
      this.bobT += dt * (4.0 + this.moving * 4.5);

      /* ads blend */
      const target = this.adsTarget;
      if (this.lock !== null && this.lock !== undefined) this.ads = this.lock;
      else {
        this.ads = U.damp(this.ads, target, 20, dt);
        if (Math.abs(this.ads - target) < 0.012) this.ads = target;
      }
      const a = this.ads;

      /* recoil return */
      this.kick = U.damp(this.kick, 0, 13, dt);
      this.kickRot = U.damp(this.kickRot, 0, 11, dt);
      this.kickRoll = U.damp(this.kickRoll, 0, 9, dt);

      /* sway */
      this.swayX = U.damp(this.swayX, U.clamp(swayDX, -1, 1) * 0.018, 7, dt);
      this.swayY = U.damp(this.swayY, U.clamp(swayDY, -1, 1) * 0.014, 7, dt);

      /* reload animation */
      let rl = 0, rlY = 0, rlZ = 0, magDrop = 0;
      if (this.reloadT >= 0) {
        this.reloadT += dt;
        const p = U.clamp(this.reloadT / this.reloadDur, 0, 1);
        const e = Math.sin(Math.PI * p);
        rl = e * 0.16; rlY = e * 0.55; rlZ = e * 0.42;
        magDrop = U.clamp((p - 0.12) / 0.28, 0, 1) * (1 - U.clamp((p - 0.52) / 0.18, 0, 1));
        if (this.reloadT >= this.reloadDur) this.reloadT = -1;
      }

      /* bob */
      const bobAmp = (1 - a * 0.82) * this.moving;
      const bx = Math.sin(this.bobT) * 0.0085 * bobAmp;
      const by = Math.abs(Math.cos(this.bobT)) * 0.0075 * bobAmp;

      const p = this.poseHip;
      const x = U.lerp(p.x, this.adsPos.x, a) + bx + this.swayX * (1 - a * 0.7) + rlZ * 0.12;
      const y = U.lerp(p.y, this.adsPos.y, a) + by + this.swayY * (1 - a * 0.7) - rl * 0.55;
      const z = U.lerp(p.z, this.adsPos.z, a) + this.kick * 0.032 * (1 - a * 0.45) + rl * 0.05;

      this.gun.position.set(x, y, z);
      this.gun.rotation.set(
        U.lerp(p.rx, 0, a) - this.kickRot * 0.075 * (1 - a * 0.35) + this.swayY * 0.5,
        U.lerp(p.ry, 0, a) + this.swayX * 0.6 - rlZ,
        U.lerp(p.rz, 0, a) + this.kickRoll * 0.012 - rlZ * 0.3
      );
      // at full ADS the sight axis is exactly on the camera axis
      if (a === 1) {
        this.gun.position.set(this.adsPos.x, this.adsPos.y, this.adsPos.z);
        this.gun.rotation.set(0, 0, 0);
      }

      /* magazine drop */
      if (this.magMesh) this.magMesh.position.y = -0.132 - magDrop * 0.22;

      /* flash */
      if (this.flashT > 0) {
        this.flashT -= dt;
        if (this.flashT <= 0) { this.muzzle.visible = false; this.muzzleLight.intensity = 0; }
      }
      /* shells */
      for (let i = this.shells.length - 1; i >= 0; i--) {
        const s = this.shells[i];
        s.userData.life -= dt;
        s.userData.v.y -= 5.5 * dt;
        s.position.addScaledVector(s.userData.v, dt);
        s.rotation.x += dt * 14; s.rotation.z += dt * 9;
        if (s.userData.life <= 0) { this.scene.remove(s); this.shells.splice(i, 1); }
      }
    }

    /* screen position of the red dot (for verification) */
    dotScreen(w, h) {
      this.scene.updateMatrixWorld(true);
      const v = new THREE.Vector3();
      this.dot.getWorldPosition(v);
      v.project(this.camera);
      return { x: (v.x * 0.5 + 0.5) * w, y: (-v.y * 0.5 + 0.5) * h, ndc: [v.x, v.y, v.z] };
    }
  }

  LSF.ViewModel = ViewModel;
  LSF.SIGHT = { y: SIGHT_Y, z: SIGHT_Z };
})();
