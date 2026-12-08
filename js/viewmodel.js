/* ============================================================
   viewmodel.js — 1인칭 정통 블랙 M4A1 카빈 (삼각뿔 가늠쇠 + 접이식 가늠자)
   ============================================================ */
(function () {
  const U = LSF.U;

  const SIGHT_Y = 0.118;   // 기계식 가늠쇠·가늠자 조준선 높이
  const SIGHT_Z = -0.655;  // 삼각뿔 가늠쇠 앞뒤 위치

  function mesh(geo, mat, x, y, z) {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x || 0, y || 0, z || 0);
    return m;
  }

  class ViewModel {
    constructor() {
      this.scene = new THREE.Scene();
      this.camera = new THREE.PerspectiveCamera(58, 1, 0.05, 6);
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

      /* lights — crisp studio + rim so matte-black M4A1 edges read clearly */
      this.scene.add(new THREE.HemisphereLight(0xdceaf6, 0x2a2d32, 2.1));
      const key = new THREE.DirectionalLight(0xfff4e4, 2.8);
      key.position.set(-0.9, 1.5, 0.85);
      this.scene.add(key);
      const top = new THREE.DirectionalLight(0xffffff, 1.7);
      top.position.set(0.25, 2.0, -0.4);
      this.scene.add(top);
      const rim = new THREE.DirectionalLight(0x88b8e6, 1.6);
      rim.position.set(1.2, 0.4, -0.9);
      this.scene.add(rim);

      this.buildGun();
      this.poseHip = { x: 0.205, y: -0.24, z: -0.35, rx: 0.03, ry: 0.075, rz: -0.05 };
      this.adsPos = { x: 0, y: -SIGHT_Y, z: -0.18 };
    }

    buildGun() {
      const g = new THREE.Group();
      this.gun = g;
      this.scene.add(g);

      /* ---- classic matte-black M4A1 palette ---- */
      const receiver = U.flat(0x23262b);
      const receiverDk = U.flat(0x181a1e);
      const edgeHi = U.flat(0x454b54);
      const poly = U.flat(0x15171a);
      const polyRib = U.flat(0x202328);
      const barrelMat = U.flat(0x2c3037);
      const magMat = U.flat(0x2e333a);
      const magRib = U.flat(0x21252b);
      const glove = U.flat(0x181b1e);
      const sleeve = U.flat(0x363a40);

      /* ---- upper & lower receiver ---- */
      // lower receiver + magwell
      g.add(mesh(new THREE.BoxGeometry(0.052, 0.064, 0.28), receiver, 0, -0.022, -0.215));
      g.add(mesh(new THREE.BoxGeometry(0.056, 0.044, 0.095), receiverDk, 0, -0.042, -0.265));
      // upper receiver
      g.add(mesh(new THREE.BoxGeometry(0.050, 0.046, 0.27), receiver, 0, 0.036, -0.22));
      // receiver bevel highlights
      g.add(mesh(new THREE.BoxGeometry(0.002, 0.003, 0.27), edgeHi, -0.0255, 0.011, -0.22));
      g.add(mesh(new THREE.BoxGeometry(0.002, 0.003, 0.27), edgeHi, 0.0255, 0.011, -0.22));

      // top picatinny rail
      g.add(mesh(new THREE.BoxGeometry(0.044, 0.011, 0.285), receiverDk, 0, 0.064, -0.225));
      for (let i = 0; i < 11; i++) {
        g.add(mesh(new THREE.BoxGeometry(0.047, 0.005, 0.009), edgeHi, 0, 0.070, -0.115 - i * 0.022));
      }

      // ejection port, brass deflector, forward assist
      g.add(mesh(new THREE.BoxGeometry(0.003, 0.024, 0.068), U.flat(0x0d0f11), 0.026, 0.022, -0.215));
      g.add(mesh(new THREE.BoxGeometry(0.014, 0.022, 0.022), edgeHi, 0.030, 0.024, -0.155));
      const fa = mesh(new THREE.CylinderGeometry(0.007, 0.007, 0.032, 8), receiverDk, 0.029, 0.018, -0.125);
      fa.rotation.x = Math.PI / 2; fa.rotation.z = -0.3; g.add(fa);

      // selector, bolt catch, mag release, charging handle
      g.add(mesh(new THREE.BoxGeometry(0.006, 0.014, 0.018), edgeHi, -0.028, -0.018, -0.145));
      this.boltCatch = mesh(new THREE.BoxGeometry(0.007, 0.024, 0.014), edgeHi, -0.028, 0.002, -0.215);
      g.add(this.boltCatch);
      g.add(mesh(new THREE.BoxGeometry(0.044, 0.010, 0.024), receiverDk, 0, 0.056, -0.070));

      /* ---- buffer tube & classic M4 collapsible stock (flush with upper receiver) ---- */
      g.add(mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.018, 12), edgeHi, 0, 0.032, -0.072));
      const tube = mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.21, 10), receiverDk, 0, 0.032, 0.035);
      tube.rotation.x = Math.PI / 2; g.add(tube);

      // M4 stock body (aligned flush with upper receiver top)
      g.add(mesh(new THREE.BoxGeometry(0.044, 0.036, 0.165), poly, 0, 0.036, 0.115));
      const stockLower = mesh(new THREE.BoxGeometry(0.038, 0.055, 0.135), poly, 0, -0.002, 0.132);
      stockLower.rotation.x = 0.22; g.add(stockLower);
      g.add(mesh(new THREE.BoxGeometry(0.046, 0.112, 0.024), polyRib, 0, 0.005, 0.198));
      // adjustment latch underneath
      g.add(mesh(new THREE.BoxGeometry(0.018, 0.022, 0.065), receiverDk, 0, -0.025, 0.105));
      // sling loop at bottom rear
      g.add(mesh(new THREE.BoxGeometry(0.008, 0.014, 0.016), edgeHi, 0, -0.055, 0.192));

      /* ---- A2 pistol grip & trigger ---- */
      const grip = mesh(new THREE.BoxGeometry(0.038, 0.125, 0.052), poly, 0, -0.095, -0.115);
      grip.rotation.x = 0.32; g.add(grip);
      g.add(mesh(new THREE.BoxGeometry(0.041, 0.014, 0.054), polyRib, 0, -0.148, -0.095));
      // finger groove bump
      g.add(mesh(new THREE.BoxGeometry(0.032, 0.016, 0.014), polyRib, 0, -0.088, -0.142));
      // trigger guard + curved trigger
      g.add(mesh(new THREE.BoxGeometry(0.018, 0.006, 0.058), receiverDk, 0, -0.062, -0.168));
      g.add(mesh(new THREE.BoxGeometry(0.005, 0.024, 0.006), edgeHi, 0, -0.046, -0.162));

      /* ---- curved 30-rd STANAG magazine ---- */
      const magGroup = new THREE.Group();
      g.add(magGroup);
      this.magMesh = magGroup;
      const magTop = mesh(new THREE.BoxGeometry(0.038, 0.085, 0.068), magMat, 0, -0.092, -0.262);
      magTop.rotation.x = -0.10; magGroup.add(magTop);
      const magBot = mesh(new THREE.BoxGeometry(0.037, 0.095, 0.068), magMat, 0, -0.168, -0.278);
      magBot.rotation.x = -0.24; magGroup.add(magBot);
      // stamped magazine ribs
      for (const s of [-1, 1]) {
        magGroup.add(mesh(new THREE.BoxGeometry(0.003, 0.115, 0.012), magRib, s * 0.0195, -0.135, -0.258));
        magGroup.add(mesh(new THREE.BoxGeometry(0.003, 0.115, 0.012), magRib, s * 0.0195, -0.138, -0.285));
      }
      magGroup.add(mesh(new THREE.BoxGeometry(0.042, 0.010, 0.072), receiverDk, 0, -0.212, -0.290));

      /* ---- classic ribbed KAC M4 handguard ---- */
      // delta ring
      const delta = mesh(new THREE.CylinderGeometry(0.032, 0.037, 0.026, 14), receiverDk, 0, 0.012, -0.372);
      delta.rotation.x = Math.PI / 2; g.add(delta);
      // inner handguard tube
      const hgCore = mesh(new THREE.CylinderGeometry(0.028, 0.028, 0.245, 12), receiverDk, 0, 0.012, -0.505);
      hgCore.rotation.x = Math.PI / 2; g.add(hgCore);
      // top & bottom & side rail covers with classic vertical ribs
      g.add(mesh(new THREE.BoxGeometry(0.046, 0.014, 0.24), poly, 0, 0.045, -0.505));
      g.add(mesh(new THREE.BoxGeometry(0.046, 0.014, 0.24), poly, 0, -0.022, -0.505));
      for (const s of [-1, 1]) {
        g.add(mesh(new THREE.BoxGeometry(0.014, 0.044, 0.235), poly, s * 0.030, 0.012, -0.505));
      }
      for (let i = 0; i < 12; i++) {
        const rz = -0.402 - i * 0.019;
        g.add(mesh(new THREE.BoxGeometry(0.076, 0.036, 0.008), polyRib, 0, 0.012, rz));
        g.add(mesh(new THREE.BoxGeometry(0.040, 0.074, 0.008), polyRib, 0, 0.012, rz));
      }
      // front handguard cap
      const hgCap = mesh(new THREE.CylinderGeometry(0.030, 0.030, 0.014, 12), edgeHi, 0, 0.012, -0.630);
      hgCap.rotation.x = Math.PI / 2; g.add(hgCap);

      /* ---- A-frame triangle front sight tower (삼각뿔 가늠쇠) ---- */
      // gas block base
      g.add(mesh(new THREE.BoxGeometry(0.024, 0.036, 0.046), receiverDk, 0, 0.022, SIGHT_Z));
      // front + rear slanted A-frame legs
      const legFront = mesh(new THREE.BoxGeometry(0.014, 0.088, 0.013), receiver, 0, 0.070, SIGHT_Z - 0.015);
      legFront.rotation.x = -0.18; g.add(legFront);
      const legRear = mesh(new THREE.BoxGeometry(0.014, 0.088, 0.013), receiver, 0, 0.070, SIGHT_Z + 0.015);
      legRear.rotation.x = 0.22; g.add(legRear);
      // top bridge + protective sight wings + center post
      g.add(mesh(new THREE.BoxGeometry(0.022, 0.010, 0.022), receiverDk, 0, SIGHT_Y - 0.014, SIGHT_Z));
      for (const s of [-1, 1]) {
        g.add(mesh(new THREE.BoxGeometry(0.004, 0.026, 0.014), edgeHi, s * 0.011, SIGHT_Y - 0.002, SIGHT_Z));
      }
      // center front sight post (aligns dead center at SIGHT_Y!)
      g.add(mesh(new THREE.BoxGeometry(0.0032, 0.016, 0.004), edgeHi, 0, SIGHT_Y - 0.006, SIGHT_Z));
      // bayonet lug + front sling swivel
      g.add(mesh(new THREE.BoxGeometry(0.016, 0.018, 0.024), receiverDk, 0, -0.006, SIGHT_Z - 0.012));
      g.add(mesh(new THREE.BoxGeometry(0.008, 0.022, 0.014), edgeHi, -0.018, -0.012, SIGHT_Z));

      /* ---- rear flip-up iron sight (접이식 가늠자) ---- */
      const rearZ = -0.145;
      g.add(mesh(new THREE.BoxGeometry(0.040, 0.014, 0.034), receiverDk, 0, 0.075, rearZ));
      for (const s of [-1, 1]) {
        g.add(mesh(new THREE.BoxGeometry(0.006, 0.036, 0.018), receiver, s * 0.017, 0.098, rearZ));
      }
      // peep aperture ring centered at SIGHT_Y
      const peep = mesh(new THREE.TorusGeometry(0.011, 0.0032, 8, 18), edgeHi, 0, SIGHT_Y, rearZ);
      g.add(peep);

      // invisible dot anchor for dotScreen() verification
      const dotMat = new THREE.SpriteMaterial({
        map: U.tex.dot(), color: 0xff2a1a, transparent: true, opacity: 0.0, depthWrite: false
      });
      this.dot = new THREE.Sprite(dotMat);
      this.dot.scale.setScalar(0.004);
      this.dot.position.set(0, SIGHT_Y, SIGHT_Z);
      g.add(this.dot);

      /* ---- 14.5" step-cut barrel & birdcage flash hider ---- */
      const barrel1 = mesh(new THREE.CylinderGeometry(0.011, 0.0115, 0.14, 10), barrelMat, 0, 0.012, -0.74);
      barrel1.rotation.x = Math.PI / 2; g.add(barrel1);
      // M203 step-cut notch
      const barrelStep = mesh(new THREE.CylinderGeometry(0.0085, 0.0085, 0.032, 10), receiverDk, 0, 0.012, -0.82);
      barrelStep.rotation.x = Math.PI / 2; g.add(barrelStep);
      const barrel2 = mesh(new THREE.CylinderGeometry(0.0105, 0.0105, 0.06, 10), barrelMat, 0, 0.012, -0.86);
      barrel2.rotation.x = Math.PI / 2; g.add(barrel2);
      // birdcage flash hider
      const fh = mesh(new THREE.CylinderGeometry(0.0145, 0.0145, 0.056, 10), receiverDk, 0, 0.012, -0.918);
      fh.rotation.x = Math.PI / 2; g.add(fh);
      for (let i = 0; i < 4; i++) {
        g.add(mesh(new THREE.BoxGeometry(0.031, 0.004, 0.022), edgeHi, 0, 0.012, -0.922).rotateZ(i * Math.PI / 4));
      }

      /* ---- hands / arms (video-accurate C-clamp / side-wrap grip + articulated fingers) ---- */
      const cuffMat = U.flat(0x23262b);
      const addSegment = (pA, pB, rA, rB, mat) => {
        const a = new THREE.Vector3(...pA), b = new THREE.Vector3(...pB);
        const dir = new THREE.Vector3().subVectors(b, a);
        const len = dir.length();
        const m = new THREE.Mesh(new THREE.CylinderGeometry(rB, rA, len, 14), mat);
        m.position.copy(a).addScaledVector(dir, 0.5);
        m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
        g.add(m);
        return m;
      };

      // Left support hand & continuous forearm (cupping left side of handguard like video)
      this.elbowL = new THREE.Vector3(-0.22, -0.22, -0.14);
      this.wristLRest = new THREE.Vector3(-0.046, -0.026, -0.475);
      this.handLRest = new THREE.Vector3(-0.026, -0.016, -0.495);
      this.armLSeg = addSegment(this.elbowL.toArray(), this.wristLRest.toArray(), 0.054, 0.038, sleeve);
      this.cuffLSeg = addSegment([-0.088, -0.072, -0.395], this.wristLRest.toArray(), 0.042, 0.039, cuffMat);
      this._up = new THREE.Vector3(0, 1, 0);
      this._tmpA = new THREE.Vector3();
      this._tmpB = new THREE.Vector3();
      this._tmpDir = new THREE.Vector3();

      const palmMat = U.flat(0x1b1f24);
      const fingerMat = U.flat(0x2a2f36);
      const knuckleMat = U.flat(0x414750);

      const handL = new THREE.Group();
      handL.position.copy(this.handLRest);
      g.add(handL);
      this.handL = handL;

      // Palm + knuckle guard on outer-left side so fingers clearly wrap over the handguard
      handL.add(mesh(new THREE.BoxGeometry(0.034, 0.046, 0.072), palmMat, -0.010, -0.008, 0.004));
      handL.add(mesh(new THREE.BoxGeometry(0.016, 0.020, 0.068), knuckleMat, -0.022, 0.010, 0.004));
      // 4 articulated fingers wrapping over top/side of handguard (clearly visible!)
      this.fingersL = [];
      for (let i = 0; i < 4; i++) {
        const fg = new THREE.Group();
        fg.position.set(-0.008, 0.014, -0.025 + i * 0.017);
        const prox = mesh(new THREE.CylinderGeometry(0.0072, 0.0078, 0.034, 8), fingerMat, 0.014, 0.012, 0);
        prox.rotation.z = -1.05;
        fg.add(prox);
        const dist = mesh(new THREE.CylinderGeometry(0.0062, 0.0070, 0.030, 8), knuckleMat, 0.032, 0.014, 0);
        dist.rotation.z = -1.75;
        fg.add(dist);
        handL.add(fg);
        this.fingersL.push(fg);
      }
      // Articulated thumb resting along left-side rail
      const thumbL = new THREE.Group();
      thumbL.position.set(-0.018, 0.018, -0.016);
      const th1 = mesh(new THREE.CylinderGeometry(0.0082, 0.0088, 0.034, 8), fingerMat, 0.002, 0.010, -0.014);
      th1.rotation.set(1.25, 0, -0.20);
      thumbL.add(th1);
      const th2 = mesh(new THREE.CylinderGeometry(0.0070, 0.0080, 0.026, 8), knuckleMat, 0.005, 0.014, -0.036);
      th2.rotation.set(1.45, 0, -0.35);
      thumbL.add(th2);
      handL.add(thumbL);

      // Right trigger hand & continuous forearm
      const wristR = [0.018, -0.118, -0.105];
      const elbowR = [0.155, -0.255, 0.075];
      addSegment(elbowR, wristR, 0.056, 0.041, sleeve);
      addSegment([0.052, -0.152, -0.060], wristR, 0.045, 0.042, cuffMat);

      const handR = new THREE.Group();
      handR.position.set(0.004, -0.102, -0.114);
      g.add(handR);
      const palmR = mesh(new THREE.BoxGeometry(0.048, 0.072, 0.056), palmMat, 0.008, 0.0, 0.004);
      palmR.rotation.x = 0.32; handR.add(palmR);
      handR.add(mesh(new THREE.BoxGeometry(0.014, 0.062, 0.022), knuckleMat, 0.030, 0.005, -0.012));
      // Trigger finger (index) reaching forward to the trigger
      const trigF = mesh(new THREE.CylinderGeometry(0.007, 0.0075, 0.052, 8), knuckleMat, 0.016, 0.046, -0.036);
      trigF.rotation.x = 1.35; trigF.rotation.z = 0.25;
      handR.add(trigF);
      // 3 fingers wrapping pistol grip
      for (let i = 0; i < 3; i++) {
        const fr = mesh(new THREE.CylinderGeometry(0.0075, 0.008, 0.046, 8), fingerMat, -0.012, 0.016 - i * 0.020, -0.026);
        fr.rotation.z = Math.PI / 2; handR.add(fr);
      }
      // Right thumb
      const thR = mesh(new THREE.CylinderGeometry(0.008, 0.0085, 0.042, 8), fingerMat, -0.018, 0.032, 0.006);
      thR.rotation.set(0.6, 0.3, 0.4); handR.add(thR);

      /* ---- muzzle flash ---- */
      this.muzzle = new THREE.Sprite(new THREE.SpriteMaterial({
        map: U.tex.flash(), color: 0xffd79a, blending: THREE.AdditiveBlending,
        transparent: true, depthWrite: false, depthTest: false
      }));
      this.muzzle.position.set(0, 0.012, -0.96);
      this.muzzle.scale.setScalar(0.18);
      this.muzzle.visible = false;
      g.add(this.muzzle);
      this.muzzleLight = new THREE.PointLight(0xffc070, 0, 2.0);
      this.muzzleLight.position.set(0, 0.012, -0.92);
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
      if (this.shells.length < 8) {
        const m = new THREE.Mesh(this.shellGeo, this.shellMat);
        m.position.set(0.028, 0.02, -0.21);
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

      /* ---- 3-stage reload animation (1: pull mag out, 2: insert new mag, 3: slap bolt catch) ---- */
      let rlX = 0, rlY = 0, rlZ = 0, rlRx = 0, rlRy = 0, rlRz = 0;
      let magY = 0, magZ = 0, magVis = true, boltIn = 0;
      let handRx = 0, handRy = 0, handRz = 0;
      let wristOffX = -0.014, wristOffY = -0.006, wristOffZ = 0.01;
      const handTarget = this._tmpA.copy(this.handLRest);

      if (this.reloadT >= 0) {
        this.reloadT += dt;
        const p = U.clamp(this.reloadT / this.reloadDur, 0, 1);
        const sstep = (t) => t * t * (3 - 2 * t);

        // tilt gun so left receiver & bolt catch face the camera cleanly
        const tilt = Math.sin(Math.PI * Math.min(1, p / 0.94));
        rlX = -0.025 * tilt;
        rlY = -0.015 * tilt;
        rlRx = 0.16 * tilt;
        rlRy = 0.24 * tilt;
        rlRz = -0.36 * tilt;

        if (p < 0.35) {
          // Stage 1: left hand reaches mag, pulls old mag down & out
          const k = sstep(p / 0.35);
          const pull = Math.max(0, (p - 0.14) / 0.21);
          handTarget.set(U.lerp(0, -0.018, k), U.lerp(-0.046, -0.175 - pull * 0.20, k), U.lerp(-0.50, -0.27, k));
          handRy = -0.35 * k;
          handRz = -0.25 * k;
          magY = -pull * 0.28;
          magZ = -pull * 0.03;
          magVis = p < 0.32;
        } else if (p < 0.70) {
          // Stage 2: bring fresh mag up & seat into magwell
          const k = sstep((p - 0.35) / 0.35);
          magVis = p > 0.40;
          const seat = Math.max(0, 1 - k * 1.08);
          magY = -seat * 0.28;
          magZ = -seat * 0.03;
          handTarget.set(-0.018, -0.175 - seat * 0.20, -0.27);
          handRy = -0.35;
          handRz = -0.25;
          if (p > 0.65) { rlY += 0.012 * Math.sin(((p - 0.65) / 0.05) * Math.PI); }
        } else if (p < 0.90) {
          // Stage 3: left hand swings up inline with forearm & presses bolt catch naturally
          const k = (p - 0.70) / 0.20;
          const reach = sstep(Math.min(1, k * 2.2));
          const slap = k > 0.35 && k < 0.78 ? Math.sin(((k - 0.35) / 0.43) * Math.PI) : 0;
          handTarget.set(
            U.lerp(-0.018, -0.058, reach) + slap * 0.020,
            U.lerp(-0.175, -0.008, reach),
            U.lerp(-0.27, -0.22, reach)
          );
          // align palm vertically against left receiver, fingertips pointing UP-forward (zero bent wrist!)
          handRx = U.lerp(0.0, -0.55, reach);
          handRy = U.lerp(-0.35, -0.25, reach);
          handRz = U.lerp(-0.25, -1.15, reach);
          wristOffX = U.lerp(-0.014, -0.018, reach);
          wristOffY = U.lerp(-0.006, -0.042, reach);
          wristOffZ = U.lerp(0.01, 0.036, reach);
          boltIn = slap;
          rlRz += 0.07 * slap;
          rlZ += 0.014 * slap;
        } else {
          // Return left hand smoothly to handguard
          const k = sstep((p - 0.90) / 0.10);
          handTarget.set(U.lerp(-0.058, 0, k), U.lerp(-0.008, -0.046, k), U.lerp(-0.22, -0.50, k));
          handRx = -0.55 * (1 - k);
          handRy = -0.25 * (1 - k);
          handRz = -1.15 * (1 - k);
          wristOffX = U.lerp(-0.018, -0.014, k);
          wristOffY = U.lerp(-0.042, -0.006, k);
          wristOffZ = U.lerp(0.036, 0.01, k);
        }
        if (this.reloadT >= this.reloadDur) this.reloadT = -1;
      }

      /* bob */
      const bobAmp = (1 - a * 0.82) * this.moving;
      const bx = Math.sin(this.bobT) * 0.0085 * bobAmp;
      const by = Math.abs(Math.cos(this.bobT)) * 0.0075 * bobAmp;

      const p = this.poseHip;
      const x = U.lerp(p.x, this.adsPos.x, a) + bx + this.swayX * (1 - a * 0.7) + rlX;
      const y = U.lerp(p.y, this.adsPos.y, a) + by + this.swayY * (1 - a * 0.7) + rlY;
      const z = U.lerp(p.z, this.adsPos.z, a) + this.kick * 0.032 * (1 - a * 0.45) + rlZ;

      this.gun.position.set(x, y, z);
      this.gun.rotation.set(
        U.lerp(p.rx, 0, a) - this.kickRot * 0.075 * (1 - a * 0.35) + this.swayY * 0.5 + rlRx,
        U.lerp(p.ry, 0, a) + this.swayX * 0.6 + rlRy,
        U.lerp(p.rz, 0, a) + this.kickRoll * 0.012 + rlRz
      );
      if (a === 1 && this.reloadT < 0) {
        this.gun.position.set(this.adsPos.x, this.adsPos.y, this.adsPos.z);
        this.gun.rotation.set(0, 0, 0);
      }

      /* magazine + bolt catch + left arm follow */
      if (this.magMesh) {
        this.magMesh.visible = magVis;
        this.magMesh.position.set(0, magY, magZ);
      }
      if (this.boltCatch) this.boltCatch.position.x = -0.028 + boltIn * 0.0045;
      if (this.handL && this.armLSeg) {
        this.handL.position.copy(handTarget);
        this.handL.rotation.set(handRx, handRy, handRz);
        if (this.fingersL) {
          // flatten fingers slightly when pressing bolt catch (Stage 3)
          const flat = (this.reloadT >= 0 && this.reloadT / this.reloadDur >= 0.70 && this.reloadT / this.reloadDur < 0.90) ? 0.45 : 0;
          for (let i = 0; i < this.fingersL.length; i++) {
            this.fingersL[i].rotation.z = flat;
          }
        }
        const w = this._tmpB.set(handTarget.x + wristOffX, handTarget.y + wristOffY, handTarget.z + wristOffZ);
        const updateSeg = (seg, startVec, endVec) => {
          const dir = this._tmpDir.subVectors(endVec, startVec);
          const len = dir.length();
          if (len > 0.001) {
            seg.position.copy(startVec).addScaledVector(dir, 0.5);
            seg.quaternion.setFromUnitVectors(this._up, dir.divideScalar(len));
          }
        };
        updateSeg(this.armLSeg, this.elbowL, w);
        const cuffStart = this._tmpDir.copy(w).lerp(this.elbowL, 0.22).clone();
        updateSeg(this.cuffLSeg, cuffStart, w);
      }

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
