/* ============================================================
   viewmodel.js — 1인칭 정통 블랙 M4A1 카빈 (삼각뿔 가늠쇠 + 접이식 가늠자)
   ============================================================ */
(function () {
  const U = LSF.U;

  const SIGHT_Y = 0.118;   // 기계식 가늠쇠·가늠자 조준선 높이
  const SIGHT_Z = -0.655;  // 삼각뿔 가늠쇠 앞뒤 위치
  const SNOW_AIM_Y = 0.078; // 스노우볼 건 조준선(몸통 위) 높이
  const SNOW_SCALE = 0.92;  // 뷰모델 전체 크기 (사진 비율은 그대로, 화면만 살짝 작게)
  const AWP_SIGHT_Y = 0.100; // 🎯 에땁 스코프 중심 높이 (조준선) — 낮아진 리시버 위에 얹힌 레일·링에 맞춘 높이
  const AWP_SIGHT_Z = -0.10; // 스코프 튜브 가운데
  const AWP_SCALE = 0.92;    // 에땁 뷰모델 크기
  const AK_SIGHT_Y = 0.062;  // 🔫 AK-47 가늠쇠·가늠자 조준선 높이 (리시버 덮개 위)
  const AK_SIGHT_Z = -0.155; // 뒤 가늠자 위치
  const AK_SCALE = 0.78;     // AK-47 뷰모델 크기 (길어서 줄여야 화면에 자연스럽다)
  const DEAGLE_SIGHT_Y = 0.050;  // 🔫 데저트 이글 가늠자·가늠쇠 조준선 높이
  const DEAGLE_SIGHT_Z = -0.240; // 앞 가늠쇠 위치
  const DEAGLE_SCALE = 1.12;     // 데저트 이글 뷰모델 크기
  const DEAGLE_BODY_Y = 0.055;   // 모델 무게 중심 보정(안쪽 그룹 이동) — 조준 자세 계산에 함께 쓴다
  const DEAGLE_BODY_Z = -0.095;
  const smooth = (t) => { t = t < 0 ? 0 : t > 1 ? 1 : t; return t * t * (3 - 2 * t); };

  function mesh(geo, mat, x, y, z) {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x || 0, y || 0, z || 0);
    return m;
  }

  /* ============================================================
     🎨 M4A1 카모 스킨 — assets/m4-*.jpg 패턴을 총 몸체에 입힌다
     (테스처·재질은 모든 모델이 같이 쓰도록 한 번만 만든다)
     ============================================================ */
  const CAMO_SKINS = {
    woodland: { file: 'assets/m4-woodland.jpg', name: '우드랜드 카모' },
    snow:     { file: 'assets/m4-snow.jpg',     name: '설원 카모' },
    navy:     { file: 'assets/m4-navy.jpg',     name: '네이비 지오메트릭' },
    digital:  { file: 'assets/m4-digital.jpg',  name: '디지털 카모' }
  };
  const camoTexCache = {};
  const camoMatCache = {};
  function camoTexture(name) {
    const c = CAMO_SKINS[name];
    if (!c) return null;
    if (!camoTexCache[name]) {
      const t = new THREE.TextureLoader().load(c.file);
      t.colorSpace = THREE.SRGBColorSpace;
      t.wrapS = t.wrapT = THREE.RepeatWrapping;
      t.anisotropy = 4;
      t.repeat.set(0.18, 0.18);
      t.offset.set(0.4, 0.4);
      t.needsUpdate = true;
      camoTexCache[name] = t;
    }
    return camoTexCache[name];
  }
  /* 기본 부품색(baseHex)을 밝기로 살리면서 패턴을 곱한 재질 */
  function camoMaterial(name, baseHex) {
    const key = name + ':' + baseHex;
    if (camoMatCache[key]) return camoMatCache[key];
    const tex = camoTexture(name);
    if (!tex) return null;
    const base = new THREE.Color(baseHex);
    const lum = 0.2126 * base.r + 0.7152 * base.g + 0.0722 * base.b;
    const lighten = clamp(0.42 + lum * 1.05, 0.42, 0.82);
    const col = base.clone().lerp(new THREE.Color(0xffffff), lighten);
    const m = new THREE.MeshLambertMaterial({ map: tex, color: col });
    camoMatCache[key] = m;
    return m;
  }
  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
  /* 🎅 1인칭 팔 메시 표시 — 캐릭터 스킨(산타)에 따라 소매·손목 털 색만 바꾼다 */
  function tagArm(m, part, baseMat) {
    if (!m) return m;
    m.userData.armPart = part;
    m.userData.armBase = baseMat;
    return m;
  }

  class ViewModel {
    constructor() {
      this.scene = new THREE.Scene();
      this.camera = new THREE.PerspectiveCamera(58, 1, 0.05, 6);
      this.scene.add(this.camera);

      this.ads = 0;       // 0 hip → 1 aimed
      this.adsTarget = 0;
      this.sprinting = false;
      this.sprintT = 0;
      this.fireHoldT = 0;
      this.lock = null;
      this.kick = 0;
      this.kickRot = 0;
      this.kickRoll = 0;
      this.swayX = 0; this.swayY = 0;
      this.bobT = 0;
      this.reloadT = -1;
      this.reloadDur = 2.95;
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
      this.buildXmasDeco();
      this.buildSnowballGun();
      this.buildAwp();
      this.buildAwpXmasDeco();
      this.buildAk();
      this.buildKarambit();
      this.buildDeagle();
      this.buildWebShooter();
      this.awpSkin = 'default';
      this.lean = 0;
      this.skin = 'default';
      this.charSkin = 'default';   // 🎅 캐릭터 스킨 (1인칭 팔 색)
      this.weapon = 'm4a1';
      /* 🔫 허리 자세의 ry(좌우 꺾임)는 아주 작게 — 총열 축이 화면 앞(-Z)과 나란해야
         예광탄이 날아가는 조준선(화면 중앙) 쪽으로 총열이 자연스럽게 모인다.
         ry 가 크면 총열만 옆으로 꺾여 탄이 총열 밖으로 나가는 것처럼 보인다. */
      this.poseHipM4 = { x: 0.205, y: -0.24, z: -0.35, rx: 0.01, ry: 0.02, rz: -0.05 };
      this.adsM4 = { x: 0, y: -SIGHT_Y, z: -0.18 };
      /* 🎯 에땁 — 허리 자세 / 스코프 조준 자세 */
      this.poseHipAwp = { x: 0.155, y: -0.295, z: -0.55, rx: 0.0, ry: 0.02, rz: -0.06 };
      this.adsAwp = { x: 0, y: -AWP_SIGHT_Y * AWP_SCALE, z: -0.34 };
      this.reloadDurAwp = 3.4;
      this.awpAmmo = 5;
      this.boltT = -1;
      this.boltDelay = 0;     // 발사 후 노리쇠에 손대기까지의 여유(반동을 느끼는 시간)
      this.boltOpen = 0;      // 1 = 노리쇠 열려 있음 (5발째 뒤)
      this.boltHold = false;  // 이번 발사 뒤 노리쇠를 열어 둘지
      this.awpEjectPending = false; // 🎯 발사 뒤 노리쇠를 끝까지 당기는 순간에 탄피를 뺀다
      this.awpCloseDone = false;    // 장전 끝에 열린 노리쇠를 밀어 잠그는 소리를 한 번만
      this.poseHip = Object.assign({}, this.poseHipM4);
      this.adsPos = Object.assign({}, this.adsM4);
      this.reloadDurM4 = 2.95;
      this.reloadDurSnow = 2.4;
      /* 🔫 AK-47 — 허리 자세 / 가늠쇠 조준 자세 */
      this.poseHipAk = { x: 0.185, y: -0.205, z: -0.500, rx: 0.010, ry: 0.008, rz: -0.050 };
      this.adsAk = { x: 0, y: -AK_SIGHT_Y * AK_SCALE, z: -0.235 };
      this.reloadDurAk = 2.75;
      this.akAmmo = 30;
      /* 🔪 카람빗 — 오른손 역수 그립, 화면 오른쪽 아래 */
      this.poseHipKar = { x: 0.192, y: -0.138, z: -0.400, rx: 0.090, ry: 0.285, rz: 0.300 };
      this.adsKar = { x: 0.150, y: -0.155, z: -0.430 };
      this.reloadDurKar = 0.3;
      this.slash = null;          // 진행 중인 근접 공격 연출
      /* 🔫 데저트 이글 — 허리 자세 / 가늠쇠 조준 자세 */
      this.poseHipDeagle = { x: 0.170, y: -0.160, z: -0.395, rx: 0.016, ry: 0.060, rz: -0.026 };
      this.adsDeagle = { x: 0, y: -(DEAGLE_BODY_Y + DEAGLE_SIGHT_Y) * DEAGLE_SCALE, z: -0.300 };
      this.reloadDurDeagle = 2.20;
      this.deagleAmmo = 7;
      this.deagleBlowT = -1;      // 사격 뒤 슬라이드 왕복 타이머
      this.deagleSlideP = 0;      // 0 = 앞, 1 = 끝까지 뒤
      this.deagleLocked = false;  // 마지막 탄 뒤 슬라이드가 걸려 있다
      this.deagleHammer = 1;      // 1 = 젖혀짐(격발 대기)
      this.deagleEmpty = false;   // 이번 장전이 빈 탄창 장전인가
      /* 🕷️ 웹 슈터 — 손목 장치를 화면 오른쪽 아래에 내밀고 손가락으로 쏘는 자세 */
      this.poseHipWeb = { x: 0.125, y: -0.155, z: -0.480, rx: 1.300, ry: -0.300, rz: -0.080 };
      this.adsWeb = { x: 0.095, y: -0.135, z: -0.450, rx: 1.300, ry: -0.300 };
      this.reloadDurWeb = 0;
      this.setWeapon('m4a1');
    }

    /* ============================================================
       팔·손 공용 빌더 — M4A1 과 스노우볼 건이 '똑같은 크기·비율'의 팔·손을 쓰도록
       형상은 오직 이 두 함수에서만 만든다 (한쪽만 커지거나 작아질 수 없다)
       ============================================================ */
    makeLeftArm() {
      const sleeve = U.flat(0x363a40);
      const cuffMat = U.flat(0x23262b);
      const palmMat = U.flat(0x1b1f24);
      const fingerMat = U.flat(0x2a2f36);
      const knuckleMat = U.flat(0x414750);
      const addLocalSeg = (parent, pA, pB, rA, rB, mat) => {
        const a = new THREE.Vector3(...pA), b = new THREE.Vector3(...pB);
        const dir = new THREE.Vector3().subVectors(b, a);
        const len = dir.length();
        const m = new THREE.Mesh(new THREE.CylinderGeometry(rB, rA, len, 14), mat);
        m.position.copy(a).addScaledVector(dir, 0.5);
        m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
        parent.add(m);
        return m;
      };

      const leftArmGroup = new THREE.Group();
      // Rigid forearm + cuff locked to palm/wrist (zero separate wrist bending!)
      tagArm(addLocalSeg(leftArmGroup, [-0.194, -0.204, 0.355], [-0.020, -0.010, 0.020], 0.054, 0.038, sleeve), 'sleeve', sleeve);
      tagArm(addLocalSeg(leftArmGroup, [-0.062, -0.056, 0.100], [-0.020, -0.010, 0.020], 0.042, 0.039, cuffMat), 'cuff', cuffMat);

      const handL = new THREE.Group();
      leftArmGroup.add(handL);

      // Palm + knuckle guard on outer-left side so fingers clearly wrap over the handguard
      handL.add(mesh(new THREE.BoxGeometry(0.034, 0.046, 0.072), palmMat, -0.010, -0.008, 0.004));
      handL.add(mesh(new THREE.BoxGeometry(0.016, 0.020, 0.068), knuckleMat, -0.022, 0.010, 0.004));
      // 4 articulated fingers with nested knuckle + mid-joint pivots (unfold cleanly!)
      const fingers = [];
      for (let i = 0; i < 4; i++) {
        const fg = new THREE.Group();
        fg.position.set(-0.008, 0.014, -0.025 + i * 0.017);
        const proxPivot = new THREE.Group();
        proxPivot.rotation.z = -0.95;
        const prox = mesh(new THREE.CylinderGeometry(0.0072, 0.0078, 0.034, 8), fingerMat, 0, 0.017, 0);
        proxPivot.add(prox);
        const distPivot = new THREE.Group();
        distPivot.position.set(0, 0.032, 0);
        distPivot.rotation.z = -0.85;
        const dist = mesh(new THREE.CylinderGeometry(0.0062, 0.0070, 0.032, 8), knuckleMat, 0, 0.016, 0);
        distPivot.add(dist);
        proxPivot.add(distPivot);
        fg.add(proxPivot);
        fg.userData.prox = proxPivot;
        fg.userData.dist = distPivot;
        handL.add(fg);
        fingers.push(fg);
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

      leftArmGroup.userData.handL = handL;
      leftArmGroup.userData.fingers = fingers;
      return leftArmGroup;
    }

    makeRightArm() {
      const sleeve = U.flat(0x363a40);
      const cuffMat = U.flat(0x23262b);
      const palmMat = U.flat(0x1b1f24);
      const fingerMat = U.flat(0x2a2f36);
      const knuckleMat = U.flat(0x414750);
      const addLocalSeg = (parent, pA, pB, rA, rB, mat) => {
        const a = new THREE.Vector3(...pA), b = new THREE.Vector3(...pB);
        const dir = new THREE.Vector3().subVectors(b, a);
        const len = dir.length();
        const m = new THREE.Mesh(new THREE.CylinderGeometry(rB, rA, len, 14), mat);
        m.position.copy(a).addScaledVector(dir, 0.5);
        m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
        parent.add(m);
        return m;
      };

      const arm = new THREE.Group();      // 원점 = 손목
      tagArm(addLocalSeg(arm, [0.137, -0.137, 0.180], [0, 0, 0], 0.056, 0.041, sleeve), 'sleeve', sleeve);
      tagArm(addLocalSeg(arm, [0.034, -0.034, 0.045], [0, 0, 0], 0.045, 0.042, cuffMat), 'cuff', cuffMat);

      const handR = new THREE.Group();
      handR.position.set(-0.014, 0.016, -0.009);
      arm.add(handR);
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

      arm.userData.handR = handR;
      return arm;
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
      const sightSteel = U.flat(0x2b2f35);   // 가늠쇠·가늠자 (스킨 색을 입히지 않는 부품)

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
      const legFront = mesh(new THREE.BoxGeometry(0.014, 0.088, 0.013), sightSteel, 0, 0.070, SIGHT_Z - 0.015);
      legFront.rotation.x = -0.18; g.add(legFront);
      const legRear = mesh(new THREE.BoxGeometry(0.014, 0.088, 0.013), sightSteel, 0, 0.070, SIGHT_Z + 0.015);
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
        g.add(mesh(new THREE.BoxGeometry(0.006, 0.036, 0.018), sightSteel, s * 0.017, 0.098, rearZ));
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
      // Left support arm: ONE rigid connected group (elbow → cuff → wrist → palm → fingers)
      this.handLRest = new THREE.Vector3(-0.026, -0.016, -0.495);
      const leftArmGroup = this.makeLeftArm();
      leftArmGroup.position.copy(this.handLRest);
      g.add(leftArmGroup);
      this.leftArmGroup = leftArmGroup;
      this.handL = leftArmGroup.userData.handL;
      this.fingersL = leftArmGroup.userData.fingers;

      // Right trigger hand & continuous forearm (팔 모양은 makeRightArm() 한 곳에서 만든다)
      const armR = this.makeRightArm();
      armR.position.set(0.018, -0.118, -0.105);   // 손목 기준점
      g.add(armR);
      this.rightArmGroup = armR;

      /* ---- muzzle flash ---- */
      this.muzzle = new THREE.Sprite(new THREE.SpriteMaterial({
        map: U.tex.flash(), color: 0xffd79a, blending: THREE.AdditiveBlending,
        transparent: true, depthWrite: false, depthTest: true
      }));
      this.muzzle.position.set(0, 0.036, -0.94);
      this.muzzle.scale.setScalar(0.18);
      this.muzzle.visible = false;
      g.add(this.muzzle);
      this.muzzleLight = new THREE.PointLight(0xffc070, 0, 2.0);
      this.muzzleLight.position.set(0, 0.012, -0.92);
      g.add(this.muzzleLight);
      /* 무기 전환 때 쓰려고 M4A1 전용 총구·도트를 따로 들고 있는다 */
      this.muzzleM4 = this.muzzle;
      this.muzzleLightM4 = this.muzzleLight;

      /* ---- shell brass ---- */
      this.shellGeo = new THREE.CylinderGeometry(0.006, 0.006, 0.022, 5);
      this.shellMat = new THREE.MeshBasicMaterial({ color: 0xd7b25a });
    }

    /* ============================================================
       🎯 AWP (에땁) — 올리브 그린 엄지구멍 스톡 + 검은 총열·총구제동기
       + 검은 피카티니 레일·큰 망원 스코프 + 검은 볼트 손잡이
       (양각대는 없다 — 총열 아래는 깨끗하게 비워 둔다)
       ============================================================ */
    buildAwp() {
      const g = new THREE.Group();
      g.visible = false;
      g.scale.setScalar(AWP_SCALE);
      this.awp = g;
      this.scene.add(g);

      const olive = U.flat(0x556042);     // 올리브 그린 스톡
      const oliveDk = U.flat(0x434f39);   // 그립·홈 안쪽
      const oliveHi = U.flat(0x6b7752);   // 밝은 모서리
      const black = U.flat(0x171a1d);     // 무광 검정 총열·레일
      const black2 = U.flat(0x252a2f);    // 부품
      const blackRib = U.flat(0x333a41);  // 리브·링
      const steel = U.flat(0x2c3238);     // 노리쇠
      const glass = new THREE.MeshLambertMaterial({ color: 0x14232e, emissive: 0x0a1620 });
      const brass = new THREE.MeshBasicMaterial({ color: 0xd7b25a });

      /* ---- 개머리판 (엄지 구멍 · 볼 레스트) ---- */
      g.add(mesh(new THREE.BoxGeometry(0.052, 0.090, 0.205), olive, 0, -0.004, 0.252));
      g.add(mesh(new THREE.BoxGeometry(0.056, 0.116, 0.018), black2, 0, -0.004, 0.360));
      g.add(mesh(new THREE.BoxGeometry(0.038, 0.010, 0.020), blackRib, 0, 0.032, 0.362));
      /* 검은 볼 레스트(뺨 받침) */
      g.add(mesh(new THREE.BoxGeometry(0.040, 0.031, 0.170), black, 0, 0.050, 0.245));
      g.add(mesh(new THREE.BoxGeometry(0.042, 0.010, 0.060), blackRib, 0, 0.064, 0.255));
      /* 위쪽 뼈대 + 엄지가 들어가는 구멍 아래 훅 */
      g.add(mesh(new THREE.BoxGeometry(0.050, 0.044, 0.105), olive, 0, 0.030, 0.085));
      const hook = mesh(new THREE.BoxGeometry(0.046, 0.046, 0.070), oliveDk, 0, -0.050, 0.100);
      hook.rotation.x = -0.22; g.add(hook);
      g.add(mesh(new THREE.BoxGeometry(0.056, 0.012, 0.100), oliveHi, 0, 0.053, 0.085));
      /* 권총 손잡이 + 방아쇠울 */
      const grip = mesh(new THREE.BoxGeometry(0.044, 0.108, 0.056), oliveDk, 0, -0.092, 0.038);
      grip.rotation.x = 0.24; g.add(grip);
      g.add(mesh(new THREE.BoxGeometry(0.048, 0.013, 0.058), black2, 0, -0.148, 0.058).rotateX(0.24));
      g.add(mesh(new THREE.BoxGeometry(0.014, 0.006, 0.080), black2, 0, -0.070, -0.012));
      g.add(mesh(new THREE.BoxGeometry(0.005, 0.026, 0.007), steel, 0, -0.062, -0.006));

      /* ---- 리시버(총몸) · 포어엔드 — 초록 몸통 윗면을 y = 0.012 한 줄로 맞춘다 ---- */
      g.add(mesh(new THREE.BoxGeometry(0.060, 0.072, 0.240), olive, 0, -0.024, -0.045));
      g.add(mesh(new THREE.BoxGeometry(0.062, 0.008, 0.034), oliveHi, 0, 0.008, 0.066));
      g.add(mesh(new THREE.BoxGeometry(0.058, 0.056, 0.310), olive, 0, -0.016, -0.290));
      /* 포어엔드 윗면의 홈 — 총열이 이 줄에 앉힌다 */
      g.add(mesh(new THREE.BoxGeometry(0.032, 0.003, 0.310), oliveDk, 0, 0.0105, -0.290));
      /* 포어엔드 옆 통풍구 */
      for (const s of [-1, 1]) {
        for (let i = 0; i < 4; i++) {
          g.add(mesh(new THREE.BoxGeometry(0.003, 0.020, 0.032), black, s * 0.0295, -0.016, -0.210 - i * 0.052));
        }
      }
      /* 포어엔드 아래 레일 — 탄창집(매그웰) 자리는 비워 둔다 */
      g.add(mesh(new THREE.BoxGeometry(0.050, 0.010, 0.268), oliveDk, 0, -0.049, -0.300));
      /* 탄창집(매그웰) — 초록 몸통 아래로 살짝 내민 검은 하우징 */
      g.add(mesh(new THREE.BoxGeometry(0.050, 0.034, 0.080), black2, 0, -0.062, -0.108));
      g.add(mesh(new THREE.BoxGeometry(0.044, 0.010, 0.086), U.flat(0x0a0c0e), 0, -0.080, -0.108));

      /* ---- 검은 리시버 블록 — 초록 몸통 위에 얹되, 총열(윗면 y=0.042)보다 살짝만 높다 ----
         높이 0.040 (윗면 y = 0.052 = 총열 윗면 + 0.010) — 사진처럼 총열과 높이 차가 거의 없다 */
      g.add(mesh(new THREE.BoxGeometry(0.050, 0.040, 0.222), black, 0, 0.032, -0.079));
      g.add(mesh(new THREE.BoxGeometry(0.046, 0.006, 0.226), blackRib, 0, 0.0515, -0.079));   // 윗면 판
      g.add(mesh(new THREE.BoxGeometry(0.052, 0.008, 0.062), black2, 0, 0.0145, -0.079));     // 아래 텍

      /* ---- 총열 — 포어엔드 홈에 앉혀 앞으로 길게 뻣는 매끈한 검정 원통
         (사진처럼 총구제동기는 없다 — 끝은 크라운 링만 있는 가는 총구) ---- */
      const barrel = mesh(new THREE.CylinderGeometry(0.0152, 0.0138, 0.960, 14), black, 0, 0.0268, -0.520);
      barrel.rotation.x = Math.PI / 2; g.add(barrel);
      /* 총열 위 얇은 하이라이트 띠 (무광 검정이 밋밋하지 않게) */
      g.add(mesh(new THREE.BoxGeometry(0.005, 0.0025, 0.700), blackRib, 0, 0.0412, -0.600));
      /* 총구 — 살짝 들어간 크라운 링 + 구멍 */
      g.add(mesh(new THREE.TorusGeometry(0.0132, 0.0022, 6, 14), blackRib, 0, 0.0268, -0.9975));
      const bore = mesh(new THREE.CylinderGeometry(0.0062, 0.0062, 0.030, 10), U.flat(0x0a0c0e), 0, 0.0268, -0.990);
      bore.rotation.x = Math.PI / 2; g.add(bore);

      /* ---- 위쪽 피카티니 레일 — 리시버 블록 윗면에 바작 얹는다 ---- */
      g.add(mesh(new THREE.BoxGeometry(0.038, 0.013, 0.250), black, 0, 0.0585, -0.095));
      for (let i = 0; i < 10; i++) {
        g.add(mesh(new THREE.BoxGeometry(0.041, 0.004, 0.008), blackRib, 0, 0.0665, -0.205 + i * 0.024));
      }

      /* ---- 큰 망원 스코프 — 레일 위 마운트에 두 링으로 반듯하게 얹는다 ---- */
      g.add(mesh(new THREE.BoxGeometry(0.036, 0.020, 0.120), black2, 0, 0.0675, -0.060));
      for (const z of [0.000, -0.190]) {
        const ring = mesh(new THREE.TorusGeometry(0.0295, 0.0075, 8, 16), blackRib, 0, AWP_SIGHT_Y, z);
        g.add(ring);
        g.add(mesh(new THREE.BoxGeometry(0.034, 0.018, 0.022), black2, 0, 0.0685, z));
      }
      const tube = mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.350, 16), black, 0, AWP_SIGHT_Y, AWP_SIGHT_Z);
      tube.rotation.x = Math.PI / 2; g.add(tube);
      /* 앞 렌즈(오브젝티브 벨) */
      const bell = mesh(new THREE.CylinderGeometry(0.040, 0.030, 0.095, 18), black2, 0, AWP_SIGHT_Y, -0.300);
      bell.rotation.x = Math.PI / 2; g.add(bell);
      const lens = mesh(new THREE.CylinderGeometry(0.036, 0.036, 0.008, 18), glass, 0, AWP_SIGHT_Y, -0.348);
      lens.rotation.x = Math.PI / 2; g.add(lens);
      g.add(mesh(new THREE.TorusGeometry(0.040, 0.005, 6, 18), blackRib, 0, AWP_SIGHT_Y, -0.350));
      /* 뒤 접안부 */
      const eye = mesh(new THREE.CylinderGeometry(0.034, 0.028, 0.080, 16), black2, 0, AWP_SIGHT_Y, 0.086);
      eye.rotation.x = Math.PI / 2; g.add(eye);
      g.add(mesh(new THREE.TorusGeometry(0.034, 0.007, 6, 16), blackRib, 0, AWP_SIGHT_Y, 0.126));
      const eyeLens = mesh(new THREE.CylinderGeometry(0.030, 0.030, 0.006, 16), glass, 0, AWP_SIGHT_Y, 0.126);
      eyeLens.rotation.x = Math.PI / 2; g.add(eyeLens);
      /* 고도·풍향 조절 손잡이 */
      const elev = mesh(new THREE.CylinderGeometry(0.015, 0.015, 0.030, 12), black2, 0, AWP_SIGHT_Y + 0.036, -0.048);
      g.add(elev);
      g.add(mesh(new THREE.CylinderGeometry(0.017, 0.017, 0.008, 12), blackRib, 0, AWP_SIGHT_Y + 0.052, -0.048));
      const wind = mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.028, 12), black2, 0.038, AWP_SIGHT_Y, -0.048);
      wind.rotation.z = Math.PI / 2; g.add(wind);

      /* ---- 5발 탄창 (검은 박스) — 매그웰(z ≈ -0.108) 바로 아래, 위쪽은 하우징 안에 깊이 물린다 ---- */
      const mag = new THREE.Group();
      mag.position.set(0, 0, 0);
      g.add(mag);
      this.awpMag = mag;
      /* 위 끝(y=-0.044)이 매그웰 하우징(y -0.055~-0.025) 안에 들어가 끝까지 물린다 */
      const magBody = mesh(new THREE.BoxGeometry(0.040, 0.090, 0.078), black, 0, -0.089, -0.108);
      magBody.rotation.x = -0.04; mag.add(magBody);
      mag.add(mesh(new THREE.BoxGeometry(0.046, 0.012, 0.086), black2, 0, -0.139, -0.108));
      mag.add(mesh(new THREE.BoxGeometry(0.042, 0.010, 0.070), blackRib, 0, -0.129, -0.108));

      /* ---- 오른쪽 노리쇠 손잡이 (사격·장전 때 움직인다) ---- */
      const bolt = new THREE.Group();
      bolt.position.set(0.024, 0.018, -0.060);
      g.add(bolt);
      this.awpBolt = bolt;
      const boltBody = mesh(new THREE.CylinderGeometry(0.013, 0.013, 0.180, 12), steel, 0, 0, 0);
      boltBody.rotation.x = Math.PI / 2; bolt.add(boltBody);
      bolt.add(mesh(new THREE.CylinderGeometry(0.015, 0.015, 0.026, 12), blackRib, 0, 0, 0.078).rotateX(Math.PI / 2));
      /* 오른쪽으로 뻗은 손잡이 팔 + 둥근 손잡이 */
      const arm = mesh(new THREE.BoxGeometry(0.048, 0.013, 0.014), black2, 0.030, 0, 0.076);
      bolt.add(arm);
      bolt.add(mesh(new THREE.SphereGeometry(0.0185, 10, 8), steel, 0.058, 0, 0.076));
      bolt.add(mesh(new THREE.CylinderGeometry(0.006, 0.006, 0.030, 8), blackRib, 0.010, 0, 0.076).rotateZ(Math.PI / 2));
      /* 배출구 */
      g.add(mesh(new THREE.BoxGeometry(0.004, 0.022, 0.070), U.flat(0x0a0c0e), 0.0262, 0.030, -0.005));

      /* ---- 손 / 팔 (M4A1·스노우볼 건과 똑같은 형상) ---- */
      /* 왼손은 포어엔드(y -0.041~0.026, x ±0.029)를 왼쪽에서 감싼다 —
         손바닥이 왼쪽 아래 면에 닿고 손가락이 윗면으로 감겨 올라간다.
         팔은 뒤·아래에서 비스듬히 올라오게 돌려야 손목이 화면 밖에서 자연스럽다. */
      const armFix = 1 / AWP_SCALE;
      this.awpArmRot = { rx: 0.45, ry: -0.45 };
      this.awpRestL = { x: -0.022, y: -0.032, z: -0.300 };
      const armL = this.makeLeftArm();
      armL.scale.setScalar(armFix);
      armL.position.set(this.awpRestL.x, this.awpRestL.y, this.awpRestL.z);
      armL.rotation.set(this.awpArmRot.rx, this.awpArmRot.ry, 0);
      g.add(armL);
      this.awpLeftArm = armL;
      this.awpHandL = armL.userData.handL;
      /* 팔을 돌린 만큼 손목을 반대로 돌려 손바닥은 포어엔드에 붙은 채로 둔다 */
      this.awpHandL.quaternion.copy(armL.quaternion).invert();
      this.awpRestR = { x: 0.016, y: -0.140, z: 0.040 };
      const armR = this.makeRightArm();
      armR.scale.setScalar(armFix);
      armR.position.set(this.awpRestR.x, this.awpRestR.y, this.awpRestR.z);
      g.add(armR);
      this.awpRightArm = armR;

      /* ---- 총구 화염 ---- */
      this.awpMuzzle = new THREE.Sprite(new THREE.SpriteMaterial({
        map: U.tex.flash(), color: 0xffd9a0, blending: THREE.AdditiveBlending,
        transparent: true, depthWrite: false
      }));
      this.awpMuzzle.position.set(0, 0.0268, -1.005);
      this.awpMuzzle.scale.setScalar(0.24);
      this.awpMuzzle.visible = false;
      g.add(this.awpMuzzle);
      this.awpLight = new THREE.PointLight(0xffc070, 0, 2.2);
      this.awpLight.position.set(0, 0.0268, -0.985);
      g.add(this.awpLight);

      /* 조준 기준점 (스코프 광축) */
      this.awpDot = new THREE.Sprite(new THREE.SpriteMaterial({
        map: U.tex.dot(), color: 0xff3b2a, transparent: true, opacity: 0.0, depthWrite: false
      }));
      this.awpDot.scale.setScalar(0.004);
      this.awpDot.position.set(0, AWP_SIGHT_Y, AWP_SIGHT_Z);
      g.add(this.awpDot);

      /* 총구 화염 시점에 같이 쓸 탄피 재질 */
      this.awpBrassMat = brass;
    }

    /* ============================================================
       🔫 AK-47 — 붉은 갈색 나무 개머리판·손잡이·핸드가드 + 무광 검정 강철
       리시버·가스튜브·총열·가늠쇠 + 아이코닉한 곡선 바나나 탄창 (사진 그대로)
       ============================================================ */
    buildAk() {
      const g = new THREE.Group();
      g.visible = false;
      g.scale.setScalar(AK_SCALE);
      this.ak = g;
      this.scene.add(g);

      const wood = U.flat(0x61300f);      // 붉은 갈색 나무 (스톡·핸드가드·그립)
      const woodHi = U.flat(0x76391a);    // 나무 결 하이라이트
      const woodDk = U.flat(0x47200b);    // 그늘진 나무
      const black = U.flat(0x1a1d20);     // 무광 검정 강철
      const black2 = U.flat(0x272c31);    // 리시버 덮개·부품
      const rib = U.flat(0x363c43);       // 리브·모서리
      const steel = U.flat(0x2d3339);     // 노리쇠·가스튜브
      const bore = U.flat(0x0a0c0e);

      /* ---- 나무 개머리판 — 어깨 받이까지 완만하게 내려간다 ---- */
      g.add(mesh(new THREE.BoxGeometry(0.046, 0.100, 0.215), wood, 0, -0.010, 0.238));
      const butt = mesh(new THREE.BoxGeometry(0.050, 0.122, 0.020), woodDk, 0, -0.014, 0.344);
      butt.rotation.x = -0.055; g.add(butt);
      /* 개머리판 위쪽 나무 띠 — 리시버 등과 이어진다 */
      g.add(mesh(new THREE.BoxGeometry(0.040, 0.030, 0.120), woodHi, 0, 0.030, 0.140));
      /* 어깨 받이 금속판 · 나사 */
      g.add(mesh(new THREE.BoxGeometry(0.044, 0.116, 0.006), black2, 0, -0.014, 0.352));
      g.add(mesh(new THREE.CylinderGeometry(0.004, 0.004, 0.008, 8), rib, 0, 0.020, 0.352).rotateX(Math.PI / 2));

      /* ---- 리시버 (검정 강철) ---- */
      g.add(mesh(new THREE.BoxGeometry(0.054, 0.072, 0.255), black, 0, 0.000, -0.028));
      /* 덮개(더스트 커버) — 위에서 봤을 때 둥근 능선 */
      g.add(mesh(new THREE.BoxGeometry(0.048, 0.016, 0.205), black2, 0, 0.040, -0.035));
      g.add(mesh(new THREE.BoxGeometry(0.040, 0.006, 0.205), rib, 0, 0.0485, -0.035));
      /* 뒤 가늠자 블록 + 노치 */
      g.add(mesh(new THREE.BoxGeometry(0.042, 0.020, 0.040), black2, 0, 0.036, -0.152));
      g.add(mesh(new THREE.BoxGeometry(0.010, 0.012, 0.014), U.flat(0x0d0f11), 0, 0.049, -0.150));
      for (const s of [-1, 1]) g.add(mesh(new THREE.BoxGeometry(0.008, 0.016, 0.014), rib, s * 0.017, 0.048, -0.150));
      /* 리시버 앞·뒤 연결 리벳 */
      for (const z of [0.030, -0.060]) {
        g.add(mesh(new THREE.CylinderGeometry(0.004, 0.004, 0.058, 8), rib, 0, -0.020, z).rotateZ(Math.PI / 2));
      }
      /* 오른쪽 안전/장전 레버 (AK 특유의 긴 셀렉터) */
      const sel = mesh(new THREE.BoxGeometry(0.006, 0.014, 0.090), rib, 0.029, 0.004, -0.070);
      sel.rotation.x = -0.10; g.add(sel);
      /* 배출구 */
      g.add(mesh(new THREE.BoxGeometry(0.004, 0.020, 0.055), bore, 0.028, 0.022, -0.030));

      /* ---- 오른쪽 노리쇠 손잡이 (장전할 때 뒤로 당긴다) ---- */
      const charge = new THREE.Group();
      charge.position.set(0.030, 0.022, 0.018);
      g.add(charge);
      this.akCharge = charge;
      charge.add(mesh(new THREE.BoxGeometry(0.014, 0.016, 0.018), steel, 0.005, 0, 0));
      charge.add(mesh(new THREE.BoxGeometry(0.010, 0.011, 0.011), rib, 0.015, 0, 0));

      /* ---- 가스튜브 · 나무 핸드가드 ---- */
      /* 위 나무 손잡이 */
      g.add(mesh(new THREE.BoxGeometry(0.036, 0.032, 0.150), wood, 0, 0.030, -0.300));
      g.add(mesh(new THREE.BoxGeometry(0.034, 0.006, 0.150), woodHi, 0, 0.045, -0.300));
      /* 가스튜브 (강철 원통) */
      const gas = mesh(new THREE.CylinderGeometry(0.009, 0.009, 0.200, 10), steel, 0, 0.032, -0.295);
      gas.rotation.x = Math.PI / 2; g.add(gas);
      /* 아래 나무 손잡이 */
      g.add(mesh(new THREE.BoxGeometry(0.046, 0.054, 0.190), wood, 0, -0.022, -0.300));
      g.add(mesh(new THREE.BoxGeometry(0.040, 0.008, 0.190), woodDk, 0, -0.047, -0.300));
      /* 손가락 홈 */
      for (const z of [-0.245, -0.300, -0.355]) g.add(mesh(new THREE.BoxGeometry(0.048, 0.010, 0.014), woodDk, 0, -0.020, z));
      /* 핸드가드 앞 철제 링 */
      g.add(mesh(new THREE.BoxGeometry(0.048, 0.076, 0.016), black2, 0, -0.008, -0.398));

      /* ---- 가스 블록 · 총열 · 가늠쇠 ---- */
      g.add(mesh(new THREE.BoxGeometry(0.034, 0.052, 0.030), black2, 0, 0.026, -0.468));
      const barrel = mesh(new THREE.CylinderGeometry(0.0115, 0.0105, 0.400, 14), black, 0, 0.008, -0.560);
      barrel.rotation.x = Math.PI / 2; g.add(barrel);
      /* 총열 위 하이라이트 띠 */
      g.add(mesh(new THREE.BoxGeometry(0.004, 0.0025, 0.300), rib, 0, 0.0185, -0.600));
      /* 가늠쇠 기둥 + 좌우 날개 + 가는 쇠기둥 */
      g.add(mesh(new THREE.BoxGeometry(0.032, 0.048, 0.026), black2, 0, 0.030, -0.700));
      for (const s of [-1, 1]) g.add(mesh(new THREE.BoxGeometry(0.006, 0.030, 0.022), black2, s * 0.014, 0.056, -0.700));
      g.add(mesh(new THREE.BoxGeometry(0.004, 0.022, 0.005), steel, 0, 0.052, -0.700));
      /* 총구 (살짝 벌어진 슬랜트 브레이크) */
      const mz = mesh(new THREE.CylinderGeometry(0.0145, 0.0135, 0.058, 14), black2, 0, 0.008, -0.788);
      mz.rotation.x = Math.PI / 2; g.add(mz);
      g.add(mesh(new THREE.TorusGeometry(0.0125, 0.0022, 6, 14), rib, 0, 0.008, -0.815));
      const boreHole = mesh(new THREE.CylinderGeometry(0.0060, 0.0060, 0.030, 10), bore, 0, 0.008, -0.807);
      boreHole.rotation.x = Math.PI / 2; g.add(boreHole);
      /* 총열 아래 청소 막대 */
      const rod = mesh(new THREE.CylinderGeometry(0.0035, 0.0035, 0.220, 6), steel, 0, -0.008, -0.600);
      rod.rotation.x = Math.PI / 2; g.add(rod);

      /* ---- 나무 권총 손잡이 · 방아쇠울 ---- */
      const grip = mesh(new THREE.BoxGeometry(0.036, 0.104, 0.050), wood, 0, -0.090, 0.026);
      grip.rotation.x = 0.30; g.add(grip);
      g.add(mesh(new THREE.BoxGeometry(0.040, 0.012, 0.052), woodDk, 0, -0.146, 0.052).rotateX(0.30));
      g.add(mesh(new THREE.BoxGeometry(0.018, 0.006, 0.070), black2, 0, -0.048, -0.010));
      g.add(mesh(new THREE.BoxGeometry(0.005, 0.024, 0.007), steel, 0, -0.030, -0.016));
      /* 탄창 멈치 */
      g.add(mesh(new THREE.BoxGeometry(0.008, 0.014, 0.016), rib, 0, -0.044, -0.086));

      /* ---- 곡선 바나나 탄창 (30발) — 검정 강철 + 가로 리브 ---- */
      const mag = new THREE.Group();
      mag.position.set(0, -0.040, -0.100);
      g.add(mag);
      this.akMag = mag;
      /* 곡선 바나나 탄창 — 옆 단면(앞으로 휘어 내려가는 띠)을 두껍게 밀어낸 한 판 */
      const magShape = new THREE.Shape();
      const MP = [
        [-0.032, 0.016], [0.030, 0.012],           /* 탄창 입구 (매그웰 안) */
        [0.042, -0.054], [0.058, -0.124], [0.078, -0.192], [0.100, -0.244],  /* 앞면(곡선) */
        [0.078, -0.256], [0.052, -0.204], [0.032, -0.138], [0.012, -0.058], [-0.008, -0.014]  /* 뒷면(곡선) */
      ];
      magShape.moveTo(MP[0][0], MP[0][1]);
      for (let i = 1; i < MP.length; i++) magShape.lineTo(MP[i][0], MP[i][1]);
      magShape.closePath();
      const magGeo = new THREE.ExtrudeGeometry(magShape, {
        depth: 0.034, bevelEnabled: true, bevelThickness: 0.0015, bevelSize: 0.0015, bevelSegments: 1, curveSegments: 4
      });
      magGeo.translate(0, 0, -0.017);
      const magBody = new THREE.Mesh(magGeo, black);
      magBody.rotation.y = Math.PI / 2;      /* 단면의 x(앞) → 월드 -Z(총구 쪽) */
      mag.add(magBody);
      /* 탄창 가로 리브 — 앞면을 따라 4줄 */
      [[-0.036, 0.042], [-0.100, 0.058], [-0.164, 0.078], [-0.222, 0.100]].forEach((r) => {
        mag.add(mesh(new THREE.BoxGeometry(0.037, 0.007, 0.012), rib, 0, r[0], -r[1]));
      });
      /* 탄창 바닥판 */
      const magBase = mesh(new THREE.BoxGeometry(0.036, 0.009, 0.038), black2, 0, -0.246, -0.082);
      magBase.rotation.x = -0.52; mag.add(magBase);

      /* ---- 손 / 팔 (M4A1·AWP 와 같은 형상) ---- */
      const armFix = 1 / AK_SCALE;
      this.akArmRot = { rx: 0.45, ry: -0.45 };
      this.akRestL = { x: -0.024, y: -0.030, z: -0.300 };
      const armL = this.makeLeftArm();
      armL.scale.setScalar(armFix);
      armL.position.set(this.akRestL.x, this.akRestL.y, this.akRestL.z);
      armL.rotation.set(this.akArmRot.rx, this.akArmRot.ry, 0);
      g.add(armL);
      this.akLeftArm = armL;
      this.akHandL = armL.userData.handL;
      this.akHandL.quaternion.copy(armL.quaternion).invert();
      this.akRestR = { x: 0.012, y: -0.134, z: 0.030 };
      const armR = this.makeRightArm();
      armR.scale.setScalar(armFix);
      armR.position.set(this.akRestR.x, this.akRestR.y, this.akRestR.z);
      g.add(armR);
      this.akRightArm = armR;

      /* ---- 총구 화염 ---- */
      this.akMuzzle = new THREE.Sprite(new THREE.SpriteMaterial({
        map: U.tex.flash(), color: 0xffcf8e, blending: THREE.AdditiveBlending,
        transparent: true, depthWrite: false
      }));
      this.akMuzzle.position.set(0, 0.008, -0.822);
      this.akMuzzle.scale.setScalar(0.26);
      this.akMuzzle.visible = false;
      g.add(this.akMuzzle);
      this.akLight = new THREE.PointLight(0xffb45e, 0, 2.2);
      this.akLight.position.set(0, 0.008, -0.800);
      g.add(this.akLight);

      /* 조준 기준점 (가늠자 노치) */
      this.akDot = new THREE.Sprite(new THREE.SpriteMaterial({
        map: U.tex.dot(), color: 0xffc247, transparent: true, opacity: 0.0, depthWrite: false
      }));
      this.akDot.scale.setScalar(0.004);
      this.akDot.position.set(0, 0.049, AK_SIGHT_Z);
      g.add(this.akDot);
    }

    /* ============================================================
       🔫 데저트 이글 (.50 AE) — 두 장의 사진 그대로:
       · 밝은 브러시드 실버/크롬 슬라이드 · 각진 상부 총열 덮개 · 위 피카티니 레일
       · 검은 텍스처 그립(독수리 메달리온 · 손가락 홈) · 검은 방아쇠·가늠자·해머
       · 왼쪽 슬라이드 스톱 레버(장전할 때 엄지로 눌러 슬라이드를 앞으로 튀긴다)
       슬라이드는 따로 움직이는 자식 그룹(블로우백·장전 끝 잠금)이다.
       ============================================================ */
    buildDeagle() {
      const g = new THREE.Group();
      g.visible = false;
      g.scale.setScalar(DEAGLE_SCALE);
      this.deagle = g;
      this.scene.add(g);

      /* ---- 크롬 실버 팔레트 (사진의 밝은 브러시드 스틸) ---- */
      const silver = U.flat(0xc3c9ce);      // 슬라이드·총열 덮개 본체
      const silverHi = U.flat(0xe2e8ec);    // 윗면·모서리 하이라이트
      const silverDk = U.flat(0x8d969d);    // 각진 면 그늘 · 홈
      const silverMd = U.flat(0xaab2b9);    // 중간 면
      const black = U.flat(0x17191c);       // 가늠자·해머·안전레버·방아쇠
      const black2 = U.flat(0x23262a);      // 작은 부품
      const gripMat = U.flat(0x1c1f22);     // 검은 합성수지 그립
      const gripHi = U.flat(0x2b3036);      // 그립 체커링 하이라이트
      const bore = U.flat(0x06080a);

      /* ============================================================
         고정 총열 덮개 (앞쪽 위) — 각진 상부 + 위 피카티니 레일 + 총구
         ============================================================ */
      /* 총열 덮개 본체 (사진처럼 위가 평평하고 각이 진 긴 블록) */
      g.add(mesh(new THREE.BoxGeometry(0.050, 0.040, 0.232), silver, 0, 0.014, -0.140));
      /* 윗면 (레일이 얹히는 평평한 판) */
      g.add(mesh(new THREE.BoxGeometry(0.046, 0.006, 0.228), silverMd, 0, 0.034, -0.140));
      /* 옆면 각진 하이라이트 띠 — 사진의 브러시드 질감 */
      for (const s of [-1, 1]) {
        g.add(mesh(new THREE.BoxGeometry(0.0015, 0.006, 0.226), silverHi, s * 0.0252, 0.026, -0.140));
        g.add(mesh(new THREE.BoxGeometry(0.0015, 0.008, 0.226), silverDk, s * 0.0252, -0.001, -0.140));
      }
      /* 위 피카티니 레일 + 가로 홈 6개 (사진 앞쪽 톱니) */
      g.add(mesh(new THREE.BoxGeometry(0.040, 0.007, 0.140), silver, 0, 0.0395, -0.172));
      for (let i = 0; i < 6; i++) {
        g.add(mesh(new THREE.BoxGeometry(0.041, 0.0035, 0.0065), silverDk, 0, 0.0425, -0.232 + i * 0.024));
      }
      /* 50AE 각인 자리 (왼쪽·오른쪽 얇은 패널) */
      for (const s of [-1, 1]) g.add(mesh(new THREE.BoxGeometry(0.0018, 0.011, 0.060), silverMd, s * 0.0254, 0.002, -0.186));
      /* 가스 포트 (총구 위 3구멍) */
      for (let i = 0; i < 3; i++) g.add(mesh(new THREE.CylinderGeometry(0.0032, 0.0032, 0.006, 6), bore, 0, 0.036, -0.250 + i * 0.009).rotateX(Math.PI / 2));
      /* 총구 앞면 · 크라운 · 총강 */
      g.add(mesh(new THREE.BoxGeometry(0.051, 0.044, 0.010), silverMd, 0, 0.014, -0.260));
      const crown = mesh(new THREE.CylinderGeometry(0.0145, 0.0145, 0.010, 16), silverDk, 0, 0.014, -0.2635);
      crown.rotation.x = Math.PI / 2; g.add(crown);
      const boreHole = mesh(new THREE.CylinderGeometry(0.0100, 0.0100, 0.030, 14), bore, 0, 0.014, -0.266);
      boreHole.rotation.x = Math.PI / 2; g.add(boreHole);
      /* 앞 가늠쇠 (검정 블레이드) */
      g.add(mesh(new THREE.BoxGeometry(0.013, 0.007, 0.014), black2, 0, 0.0435, -0.240));
      g.add(mesh(new THREE.BoxGeometry(0.0042, 0.013, 0.006), black, 0, 0.052, -0.240));

      /* ============================================================
         고정 프레임 (아래) — 더스트 커버 · 방아쇠울 · 그립 프레임 · 비버테일
         ============================================================ */
      g.add(mesh(new THREE.BoxGeometry(0.044, 0.020, 0.150), silver, 0, -0.011, -0.090));
      g.add(mesh(new THREE.BoxGeometry(0.040, 0.007, 0.148), silverDk, 0, -0.022, -0.090));   /* 아래 면 그늘 */
      /* 프레임 앞 끝(더스트 커버) → 방아쇠울 앞 기둥까지 이어진 판 */
      g.add(mesh(new THREE.BoxGeometry(0.042, 0.017, 0.030), silver, 0, -0.020, -0.016));
      /* 방아쇠울 — 사진처럼 두꺼운 사각 고리 (앞 기둥 · 아래 판 · 뒤 기둥) */
      g.add(mesh(new THREE.BoxGeometry(0.013, 0.052, 0.012), silver, 0, -0.054, -0.058));
      const guardBot = mesh(new THREE.BoxGeometry(0.014, 0.011, 0.086), silverMd, 0, -0.081, -0.020);
      guardBot.rotation.x = 0.04; g.add(guardBot);
      g.add(mesh(new THREE.BoxGeometry(0.014, 0.032, 0.011), silverMd, 0, -0.062, 0.014));
      /* 방아쇠 (검정) */
      const trig = mesh(new THREE.BoxGeometry(0.0065, 0.026, 0.008), black, 0, -0.052, -0.030);
      trig.rotation.x = 0.22; g.add(trig);
      /* 프레임 뒤 블록 · 비버테일(손등 받이) */
      g.add(mesh(new THREE.BoxGeometry(0.047, 0.032, 0.072), silver, 0, -0.006, 0.030));
      const tail = mesh(new THREE.BoxGeometry(0.030, 0.024, 0.034), silverMd, 0, -0.012, 0.062);
      tail.rotation.x = -0.30; g.add(tail);

      /* ============================================================
         슬라이드 (따로 움직인다) — 뒤쪽 덩어리 · 배출구 · 톱니 · 가늠자
         ============================================================ */
      const slide = new THREE.Group();
      g.add(slide);
      this.deagleSlide = slide;
      slide.add(mesh(new THREE.BoxGeometry(0.054, 0.042, 0.110), silver, 0, 0.014, 0.006));
      slide.add(mesh(new THREE.BoxGeometry(0.048, 0.006, 0.104), silverMd, 0, 0.0355, 0.006));
      /* 뒤쪽 날개 (사진의 각진 사각 블록) */
      slide.add(mesh(new THREE.BoxGeometry(0.056, 0.034, 0.042), silverMd, 0, 0.006, 0.046));
      slide.add(mesh(new THREE.BoxGeometry(0.057, 0.006, 0.042), silver, 0, 0.0235, 0.046));
      /* 배출구 (오른쪽) */
      slide.add(mesh(new THREE.BoxGeometry(0.003, 0.012, 0.046), U.flat(0x2b2f33), 0.0275, 0.022, -0.004));
      slide.add(mesh(new THREE.BoxGeometry(0.0035, 0.003, 0.050), silverHi, 0.0278, 0.0315, -0.004));
      /* 사선 톱니 (양쪽 뒤) */
      for (const s of [-1, 1]) {
        for (let i = 0; i < 7; i++) {
          const ser = mesh(new THREE.BoxGeometry(0.0018, 0.026, 0.0055), silverDk, s * 0.0276, 0.010, 0.020 + i * 0.0075);
          ser.rotation.x = 0.32; slide.add(ser);
        }
      }
      /* 뒤 가늠자 (검정 · 노치) */
      slide.add(mesh(new THREE.BoxGeometry(0.030, 0.006, 0.013), black2, 0, 0.0425, 0.050));
      for (const s of [-1, 1]) slide.add(mesh(new THREE.BoxGeometry(0.007, 0.009, 0.010), black, s * 0.0105, 0.0465, 0.050));
      /* 왼쪽 안전 레버 (사진의 뒤쪽 검은 레버) */
      slide.add(mesh(new THREE.BoxGeometry(0.005, 0.009, 0.019), black, -0.0282, 0.018, 0.028));
      const safPiv = mesh(new THREE.CylinderGeometry(0.0050, 0.0050, 0.005, 10), black2, -0.0282, 0.018, 0.038);
      safPiv.rotation.z = Math.PI / 2; slide.add(safPiv);

      /* ============================================================
         해머 (검정 · 슬라이드가 뒤로 가면 젖혀진다)
         ============================================================ */
      const ham = new THREE.Group();
      ham.position.set(0, -0.004, 0.062);
      g.add(ham);
      this.deagleHammerG = ham;
      ham.add(mesh(new THREE.BoxGeometry(0.0095, 0.026, 0.010), black, 0, 0.013, 0));
      const spur = mesh(new THREE.BoxGeometry(0.013, 0.008, 0.017), black2, 0, 0.026, 0.004);
      spur.rotation.x = -0.25; ham.add(spur);

      /* ============================================================
         왼쪽 슬라이드 스톱 레버 — 방아쇠 위, 뒤쪽이 축
         (장전 끝에 엄지로 아래로 눌러 슬라이드를 앞으로 튀긴다)
         ============================================================ */
      const lever = new THREE.Group();
      lever.position.set(-0.0288, -0.003, -0.048);
      g.add(lever);
      this.deagleLever = lever;
      lever.add(mesh(new THREE.BoxGeometry(0.0060, 0.013, 0.060), silverMd, 0, 0.001, 0.022));
      lever.add(mesh(new THREE.BoxGeometry(0.0090, 0.011, 0.018), silverDk, 0, -0.002, -0.008));
      /* 엄지 걸쇠 톱니 */
      for (let i = 0; i < 3; i++) lever.add(mesh(new THREE.BoxGeometry(0.0095, 0.0034, 0.0026), silverHi, -0.0015, 0.0032 - i * 0.0038, -0.013));
      const lvPiv = mesh(new THREE.CylinderGeometry(0.0055, 0.0055, 0.006, 10), silverHi, 0, 0, 0.022);
      lvPiv.rotation.z = Math.PI / 2; lever.add(lvPiv);

      /* ============================================================
         탄창 (그립 안) — 바닥판이 보이고, 장전할 때 아래로 빠진다
         ============================================================ */
      const mag = new THREE.Group();
      mag.position.set(0, 0, 0);
      g.add(mag);
      this.deagleMag = mag;
      const magBody = mesh(new THREE.BoxGeometry(0.036, 0.090, 0.048), black2, 0, -0.086, 0.034);
      magBody.rotation.x = -0.16; mag.add(magBody);
      const magBase = mesh(new THREE.BoxGeometry(0.048, 0.010, 0.056), gripMat, 0, -0.140, 0.048);
      magBase.rotation.x = -0.16; mag.add(magBase);
      const magLip = mesh(new THREE.BoxGeometry(0.050, 0.003, 0.058), silverDk, 0, -0.1455, 0.049);
      magLip.rotation.x = -0.16; mag.add(magLip);

      /* ============================================================
         그립 — 검은 합성수지 · 손가락 홈 · 독수리 메달리온
         ============================================================ */
      const grip = mesh(new THREE.BoxGeometry(0.052, 0.122, 0.064), gripMat, 0, -0.086, 0.032);
      grip.rotation.x = -0.16; g.add(grip);
      /* 등쪽 금속 뼈대 (좁게 — 검은 그립이 양옆으로 보이게) · 배쪽 금속 띠 */
      const backStrap = mesh(new THREE.BoxGeometry(0.034, 0.114, 0.008), gripMat, 0, -0.088, 0.061);
      g.add(mesh(new THREE.BoxGeometry(0.036, 0.010, 0.009), silver, 0, -0.030, 0.060));   /* 등쪽 위 금속 이음새 */
      backStrap.rotation.x = -0.16; g.add(backStrap);
      const frontStrap = mesh(new THREE.BoxGeometry(0.040, 0.112, 0.008), silverMd, 0, -0.086, 0.002);
      frontStrap.rotation.x = -0.16; g.add(frontStrap);
      /* 손가락 홈 3줄 (앞면) */
      for (let i = 0; i < 3; i++) {
        const gr = mesh(new THREE.BoxGeometry(0.042, 0.009, 0.010), gripHi, 0, -0.052 - i * 0.026, 0.001);
        gr.rotation.x = -0.16; g.add(gr);
      }
      /* 체커링 패널 (양옆) + 독수리 메달리온 */
      for (const s of [-1, 1]) {
        const pan = mesh(new THREE.BoxGeometry(0.0016, 0.088, 0.046), gripHi, s * 0.0258, -0.084, 0.034);
        pan.rotation.x = -0.16; g.add(pan);
        const med = mesh(new THREE.CylinderGeometry(0.0082, 0.0082, 0.0020, 16), gripMat, s * 0.0272, -0.092, 0.038);
        med.rotation.z = Math.PI / 2; g.add(med);
        const medRing = mesh(new THREE.TorusGeometry(0.0082, 0.0013, 6, 16), gripHi, s * 0.0272, -0.092, 0.038);
        medRing.rotation.y = Math.PI / 2; g.add(medRing);
      }

      /* ============================================================
         손 · 팔
         ============================================================ */
      const scaleFix = 0.52 / DEAGLE_SCALE;   /* 팔·손은 이 총 크기에 맞춰 줄인다 */
      /* 오른손 — 그립을 쥔다 */
      this.deagleRestR = { x: 0.022, y: -0.078, z: 0.026 };
      const armR = this.makeRightArm();
      armR.scale.setScalar(scaleFix);
      armR.position.set(this.deagleRestR.x, this.deagleRestR.y, this.deagleRestR.z);
      armR.rotation.set(0.20, 0.10, 0.02);
      g.add(armR);
      this.deagleRightArm = armR;
      /* 왼손 — 오른손을 감싸는 지지 그립 */
      this.deagleArmRot = { rx: 0.62, ry: -0.80 };
      this.deagleRestL = { x: -0.016, y: -0.086, z: 0.008 };
      const armL = this.makeLeftArm();
      armL.scale.setScalar(scaleFix);
      armL.position.set(this.deagleRestL.x, this.deagleRestL.y, this.deagleRestL.z);
      armL.rotation.set(this.deagleArmRot.rx, this.deagleArmRot.ry, 0);
      g.add(armL);
      this.deagleLeftArm = armL;
      this.deagleHandL = armL.userData.handL;
      if (this.deagleHandL) this.deagleHandL.quaternion.copy(armL.quaternion).invert();

      /* ============================================================
         총구 화염 · 조준 기준점
         ============================================================ */
      this.deagleMuzzle = new THREE.Sprite(new THREE.SpriteMaterial({
        map: U.tex.flash(), color: 0xffd9a2, blending: THREE.AdditiveBlending,
        transparent: true, depthWrite: false
      }));
      this.deagleMuzzle.position.set(0, 0.014, -0.278);
      this.deagleMuzzle.scale.setScalar(0.30);
      this.deagleMuzzle.visible = false;
      g.add(this.deagleMuzzle);
      this.deagleLight = new THREE.PointLight(0xffb45e, 0, 2.4);
      this.deagleLight.position.set(0, 0.014, -0.262);
      g.add(this.deagleLight);

      this.deagleDot = new THREE.Sprite(new THREE.SpriteMaterial({
        map: U.tex.dot(), color: 0xffc247, transparent: true, opacity: 0.0, depthWrite: false
      }));
      this.deagleDot.scale.setScalar(0.004);
      this.deagleDot.position.set(0, DEAGLE_SIGHT_Y, DEAGLE_SIGHT_Z);
      g.add(this.deagleDot);

      /* 🔧 무게 중심을 총의 가운데로 — 총구·그립이 화면 안에 고르게 들어오도록
         (모델 좌표는 그대로 두고, 안쪽 그룹만 위·앞으로 옮긴다) */
      const body = new THREE.Group();
      body.position.set(0, DEAGLE_BODY_Y, DEAGLE_BODY_Z);
      while (g.children.length) body.add(g.children[0]);
      g.add(body);
      this.deagleBody = body;
    }

    /* ============================================================
       🔪 카람빗 — 무광 블랙 전술 카람빗 (Cold Steel 스타일)
       · 안쪽으로 날카롭게 휘어진 발톱 모양의 무광 블랙 코팅 강철 칼날
       · 검은 인체공학 곡선 그립 + 손가락 홈 3개 + 미끄럼 방지 패턴
       · 엄지 램프 + 끝부분 원형 핑거 링
       ============================================================ */
    buildKarambit() {
      const g = new THREE.Group();
      g.visible = false;
      this.karambit = g;
      this.scene.add(g);

      /* ---- 무광 블랙 코팅 (은색 반사 없음) ---- */
      const bladeMat = new THREE.MeshPhongMaterial({
        color: 0x23272c, specular: 0x6b737b, shininess: 34, emissive: 0x07090c
      });
      const edgeMat = new THREE.MeshPhongMaterial({
        color: 0x3b4249, specular: 0x59616a, shininess: 40
      });
      const handle = new THREE.MeshPhongMaterial({
        color: 0x191c21, specular: 0x4c535a, shininess: 26
      });
      const handleHi = new THREE.MeshPhongMaterial({
        color: 0x24292f, specular: 0x30363d, shininess: 26
      });
      const ringMat = new THREE.MeshPhongMaterial({
        color: 0x1b1f24, specular: 0x2a3036, shininess: 20
      });
      const palmMat = U.flat(0x1b1f24);
      const fingerMat = U.flat(0x2a2f36);
      const knuckleMat = U.flat(0x414750);
      const sleeve = U.flat(0x363a40);

      /* ---- 손잡이 — 살짝 휘어진 검은 그립 · 손가락 홈 3개 · 미끄럼 방지 요철 ---- */
      const grip = new THREE.Group();
      g.add(grip);
      this.karGrip = grip;
      const seg = (y, len, h, w) => mesh(new THREE.BoxGeometry(w, len, h), handle, 0, y, 0);
      /* 몸체를 세 토막으로 살짝 꺾어 인체공학 곡선을 만든다 */
      const b1 = seg(-0.046, 0.052, 0.042, 0.030); b1.rotation.x = -0.10; grip.add(b1);
      const b2 = seg(-0.002, 0.048, 0.044, 0.031); grip.add(b2);
      const b3 = seg(0.042, 0.048, 0.042, 0.029); b3.rotation.x = 0.12; grip.add(b3);
      /* 손가락 홈 3개 — 앞면이 오목하게 들어간 자리 (어두운 홈 + 위아래 능선) */
      for (const y of [-0.040, -0.004, 0.032]) {
        grip.add(mesh(new THREE.BoxGeometry(0.0305, 0.020, 0.010), handle, 0, y, -0.0205));
        grip.add(mesh(new THREE.BoxGeometry(0.029, 0.006, 0.014), handleHi, 0, y + 0.013, -0.019));
        grip.add(mesh(new THREE.BoxGeometry(0.029, 0.006, 0.014), handleHi, 0, y - 0.013, -0.019));
      }
      /* 미끄럼 방지 패턴 (양면 다이아몬드 요철) */
      for (const s of [-1, 1]) {
        for (let i = 0; i < 7; i++) {
          for (let j = 0; j < 2; j++) {
            const d = mesh(new THREE.BoxGeometry(0.0022, 0.0075, 0.0075), handleHi, s * 0.0158, -0.050 + i * 0.0165, -0.008 + j * 0.014);
            d.rotation.x = 0.78; grip.add(d);
          }
        }
      }
      /* 엄지 램프 — 칼날 쪽으로 올라가는 톱니 받침 */
      const ramp = mesh(new THREE.BoxGeometry(0.026, 0.030, 0.030), handle, 0, 0.072, 0.006);
      ramp.rotation.x = 0.55; grip.add(ramp);
      for (let i = 0; i < 3; i++) {
        const t = mesh(new THREE.BoxGeometry(0.025, 0.005, 0.006), handleHi, 0, 0.060 + i * 0.011, 0.019 - i * 0.006);
        t.rotation.x = 0.55; grip.add(t);
      }
      /* 손잡이 끝 판 + 원형 핑거 링 (사진의 동그란 고리) */
      grip.add(mesh(new THREE.BoxGeometry(0.026, 0.030, 0.036), ringMat, 0, -0.078, 0.002));
      const ring = mesh(new THREE.TorusGeometry(0.0275, 0.0062, 10, 24), ringMat, 0, -0.112, 0.002);
      ring.rotation.y = Math.PI / 2; g.add(ring);
      const ringHold = mesh(new THREE.BoxGeometry(0.008, 0.016, 0.014), handle, 0, -0.094, 0.002);
      g.add(ringHold);

      /* ---- 발톱 칼날 — 안쪽으로 날카롭게 휘어 들어오는 무광 블랙 탤런 ---- */
      const bladeShape = new THREE.Shape();
      const OUT = [
        [0.008, 0.066], [0.042, 0.072], [0.078, 0.058], [0.110, 0.026],   /* 칼등 (앞으로 길게 흐르며 내려온다) */
        [0.132, -0.014], [0.142, -0.056], [0.130, -0.086],               /* 발톱 끝 (안쪽으로 휜다) */
        [0.120, -0.050], [0.108, -0.016], [0.088, 0.016],                 /* 날 (안쪽 곡선) */
        [0.062, 0.040], [0.032, 0.050], [0.014, 0.042]
      ];
      bladeShape.moveTo(OUT[0][0], OUT[0][1]);
      for (let i = 1; i < OUT.length; i++) bladeShape.lineTo(OUT[i][0], OUT[i][1]);
      bladeShape.closePath();
      const bladeGeo = new THREE.ExtrudeGeometry(bladeShape, {
        depth: 0.0074, bevelEnabled: true, bevelThickness: 0.0010, bevelSize: 0.0010, bevelSegments: 1, curveSegments: 6
      });
      bladeGeo.translate(0, 0, -0.0037);
      const bladeMesh = new THREE.Mesh(bladeGeo, bladeMat);
      bladeMesh.rotation.y = Math.PI / 2;          /* 단면의 x(앞) → 월드 -Z(총구 쪽) */
      bladeMesh.position.set(0, 0.006, -0.004);
      g.add(bladeMesh);
      /* 칼날 결 — 아주 얇은 강철 띠 하나로 날카로움이 읽히게 (블레이드 안쪽에 붙는다) */
      const edge = mesh(new THREE.BoxGeometry(0.0014, 0.052, 0.0028), edgeMat, -0.0012, 0.028, -0.030);
      edge.rotation.x = 0.62; g.add(edge);

      /* ---- 쥔 주먹 + 오른 팔 (역수 그립) ---- */
      const fist = new THREE.Group();
      g.add(fist);
      this.karFist = fist;
      fist.add(mesh(new THREE.BoxGeometry(0.050, 0.086, 0.056), palmMat, 0.005, 0.002, 0.008));
      fist.add(mesh(new THREE.BoxGeometry(0.012, 0.070, 0.050), knuckleMat, 0.030, 0.004, -0.002));
      /* 손가락 4개 — 손잡이를 가로로 감싼다 */
      for (let i = 0; i < 4; i++) {
        const fr = mesh(new THREE.CylinderGeometry(0.0076, 0.0082, 0.058, 8), fingerMat, 0.000, 0.036 - i * 0.022, -0.022);
        fr.rotation.z = Math.PI / 2; fist.add(fr);
      }
      /* 엄지 — 손잡이 위쪽으로 감긴다 */
      const th = mesh(new THREE.CylinderGeometry(0.0080, 0.0086, 0.050, 8), knuckleMat, -0.020, 0.040, -0.002);
      th.rotation.set(0.55, 0.2, 0.55); fist.add(th);
      /* 소매(팔) — 오른쪽 아래 화면 밖으로 */
      const arm = new THREE.Group();
      g.add(arm);
      this.karArm = arm;
      const aA = new THREE.Vector3(0.150, -0.160, 0.230), aB = new THREE.Vector3(0.012, -0.010, 0.010);
      const dir = new THREE.Vector3().subVectors(aB, aA);
      const len = dir.length();
      const segArm = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.056, len, 14), sleeve);
      segArm.position.copy(aA).addScaledVector(dir, 0.5);
      segArm.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.clone().normalize());
      arm.add(segArm);
      const cuff = new THREE.Mesh(new THREE.CylinderGeometry(0.040, 0.046, 0.055, 14), U.flat(0x23262b));
      cuff.position.set(0.030, -0.028, 0.032);
      cuff.quaternion.copy(segArm.quaternion);
      arm.add(cuff);

      /* 근접 조준점 (화면 중앙) */
      this.karDot = new THREE.Sprite(new THREE.SpriteMaterial({
        map: U.tex.dot(), color: 0xffd9a0, transparent: true, opacity: 0.0, depthWrite: false
      }));
      this.karDot.scale.setScalar(0.004);
      this.karDot.position.set(0, 0.02, -0.30);
      g.add(this.karDot);
    }

    /* ============================================================
       ❄️ 스노우볼 건 — 하얀 원통 몸통 + 검은 총구 테 + 총구 속 큰 눈덩이
       + 아래 피카티니 레일 + 하얀 손잡이/검은 방아쇠 + 옆 검은 레일
       + 뒤 검은 당김대(T 핸들). 사진 그대로, 위쪽 스코프는 없다.
       ============================================================ */
    buildSnowballGun() {
      const g = new THREE.Group();
      g.visible = false;
      g.scale.setScalar(SNOW_SCALE);
      this.snowGun = g;
      this.scene.add(g);

      const white = U.flat(0xf2f5f8);
      const whiteDk = U.flat(0xd3dce4);
      const whiteHi = U.flat(0xffffff);
      const black = U.flat(0x14171b);
      const black2 = U.flat(0x24292f);
      const blackRib = U.flat(0x363c44);
      const ballMat = new THREE.MeshLambertMaterial({ color: 0xffffff, emissive: 0x38414c });

      /* ---- 하얀 원통 몸통 ---- */
      const body = mesh(new THREE.CylinderGeometry(0.056, 0.059, 0.40, 18), white, 0, 0, -0.19);
      body.rotation.x = Math.PI / 2; g.add(body);
      const bodyRear = mesh(new THREE.CylinderGeometry(0.052, 0.057, 0.05, 16), whiteDk, 0, 0, 0.02);
      bodyRear.rotation.x = Math.PI / 2; g.add(bodyRear);
      /* 몸통 위/옆 완만한 하이라이트 띠 (흰 원통이 밋밋하지 않게) */
      const hi = mesh(new THREE.BoxGeometry(0.055, 0.004, 0.36), whiteHi, 0, 0.055, -0.19);
      g.add(hi);

      /* ---- 앞 검은 총구 테 ----- */
      const nose = mesh(new THREE.CylinderGeometry(0.052, 0.058, 0.05, 16), black, 0, 0, -0.405);
      nose.rotation.x = Math.PI / 2; g.add(nose);
      g.add(mesh(new THREE.TorusGeometry(0.060, 0.012, 8, 22), black2, 0, 0, -0.432));
      g.add(mesh(new THREE.TorusGeometry(0.061, 0.006, 6, 22), blackRib, 0, 0, -0.426));

      /* ---- 총구에 딱 물려 있는 커다란 눈덩이 ---- */
      this.snowBall = mesh(new THREE.SphereGeometry(0.077, 16, 12), ballMat, 0, 0, -0.474);
      this.snowBall.scale.set(1, 1, 1.02);
      g.add(this.snowBall);
      /* 눈덩이 표면 결 (살짝 울퉁불퉁) — 눈덩이의 자식이라 눈덩이와 함께 숨는다 */
      const bumpMat = new THREE.MeshLambertMaterial({ color: 0xf4f8fc });
      [[0.05, 0.045, 0.034], [-0.045, 0.035, -0.026], [0.01, -0.05, -0.026], [-0.03, -0.02, 0.054]].forEach((p) => {
        const b = mesh(new THREE.SphereGeometry(0.026, 8, 6), bumpMat, p[0], p[1], p[2]);
        b.scale.set(1, 0.85, 1);
        this.snowBall.add(b);
      });

      /* ---- 아래 하얀 피카티니 레일 ---- */
      g.add(mesh(new THREE.BoxGeometry(0.030, 0.020, 0.30), white, 0, -0.062, -0.185));
      for (let i = 0; i < 9; i++) {
        g.add(mesh(new THREE.BoxGeometry(0.036, 0.008, 0.014), whiteDk, 0, -0.073, -0.055 - i * 0.033));
      }

      /* ---- 옆면 검은 레일/스트랩 ---- */
      g.add(mesh(new THREE.BoxGeometry(0.014, 0.042, 0.27), black, 0.058, 0.002, -0.20));
      for (let i = 0; i < 7; i++) {
        g.add(mesh(new THREE.BoxGeometry(0.008, 0.030, 0.013), blackRib, 0.067, 0.002, -0.10 - i * 0.033));
      }
      g.add(mesh(new THREE.BoxGeometry(0.014, 0.042, 0.20), black, -0.058, 0.002, -0.22));
      for (let i = 0; i < 5; i++) {
        g.add(mesh(new THREE.BoxGeometry(0.008, 0.030, 0.013), blackRib, -0.067, 0.002, -0.16 - i * 0.033));
      }
      /* 위쪽 뒤 검은 레일 조각 (스코프 아님 — 사진의 짧은 검은 덮개) */
      g.add(mesh(new THREE.BoxGeometry(0.030, 0.010, 0.100), black, 0, 0.049, 0.055));
      for (let i = 0; i < 3; i++) {
        g.add(mesh(new THREE.BoxGeometry(0.034, 0.005, 0.010), blackRib, 0, 0.055, 0.025 + i * 0.028));
      }

      /* ---- 하얀 손잡이 + 검은 방아쇠/그립 인셋 ---- */
      const grip = mesh(new THREE.BoxGeometry(0.050, 0.135, 0.062), white, 0, -0.115, -0.045);
      grip.rotation.x = 0.30; g.add(grip);
      const gripIn = mesh(new THREE.BoxGeometry(0.054, 0.062, 0.018), black, 0, -0.155, -0.062);
      gripIn.rotation.x = 0.30; g.add(gripIn);
      g.add(mesh(new THREE.BoxGeometry(0.024, 0.008, 0.070), black, 0, -0.072, -0.098));
      const trig = mesh(new THREE.BoxGeometry(0.006, 0.028, 0.008), blackRib, 0, -0.058, -0.088);
      trig.rotation.x = 0.18; g.add(trig);

      /* ---- 뒤 검은 당김대 + T 핸들 (땡겼다 놓으면 앞으로!) ----
         로드가 흰 원통 '안'까지 깊숙이 들어가 있어서 최대로 땡겨도(0.125+)
         몸통과 100% 이어져 있고, 뒤통수에는 고정 가이드 슬리브가 로드가
         빠져나오는 자리를 감싸 로드 끝이 떠 보이는 틈이 생기지 않는다. */
      this.pullRest = 0.055;   /* 놓인 상태의 당김대 위치 */
      this.pullDist = 0.070;   /* 최대로 땡겼을 때 뒤로 가는 거리 */

      /* 뒤통수 캡 테이퍼 + '고정' 가이드 슬리브(몸통에 붙어 있음 — 당김대와 함께 움직이지 않는다) */
      const tailCap = mesh(new THREE.CylinderGeometry(0.026, 0.050, 0.052, 16), whiteDk, 0, 0.004, 0.042);
      tailCap.rotation.x = Math.PI / 2; g.add(tailCap);
      const guideSleeve = mesh(new THREE.CylinderGeometry(0.018, 0.021, 0.098, 12), black2, 0, 0.004, 0.108);
      guideSleeve.rotation.x = Math.PI / 2; g.add(guideSleeve);
      const guideRing = mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.012, 12), blackRib, 0, 0.004, 0.152);
      guideRing.rotation.x = Math.PI / 2; g.add(guideRing);

      const pull = new THREE.Group();
      pull.position.set(0, 0.004, this.pullRest);   /* 기본 = 놓인 상태 */
      g.add(pull);
      this.pullGroup = pull;
      /* 로드 길이 0.36 — 앞끝이 원통 몸통 안쪽(z≈-0.11)까지 들어가 있다 */
      const rod = mesh(new THREE.CylinderGeometry(0.009, 0.009, 0.360, 10), black, 0, 0, 0.035);
      rod.rotation.x = Math.PI / 2; pull.add(rod);
      const bar = mesh(new THREE.CylinderGeometry(0.011, 0.011, 0.100, 10), black2, 0, -0.012, 0.212);
      bar.rotation.z = Math.PI / 2; pull.add(bar);
      pull.add(mesh(new THREE.SphereGeometry(0.016, 8, 6), blackRib, 0.050, -0.012, 0.212));
      pull.add(mesh(new THREE.SphereGeometry(0.016, 8, 6), blackRib, -0.050, -0.012, 0.212));
      for (let i = 0; i < 3; i++) {
        pull.add(mesh(new THREE.BoxGeometry(0.012, 0.020, 0.012), blackRib, 0, 0, 0.120 + i * 0.027));
      }

      /* ---- 손 / 팔 ----
         총 몸체만 SNOW_SCALE(0.92)로 살짝 작게 그렸고,
         팔·손은 M4A1 과 '완전히 같은' 형상(makeLeftArm / makeRightArm)을 쓰고
         그룹 크기를 1/SNOW_SCALE 로 되돌려 화면에서의 크기까지 M4A1 과 똑같다. */
      const armFix = 1 / SNOW_SCALE;

      /* 왼손 = 앞 몸통을 받치고, 장전할 때 총구로 올라가 눈덩이를 넣는 손 */
      this.snowLHandRest = { x: -0.030, y: -0.070, z: -0.285 };
      const armL = this.makeLeftArm();
      armL.scale.setScalar(armFix);
      armL.position.set(this.snowLHandRest.x, this.snowLHandRest.y, this.snowLHandRest.z);
      g.add(armL);
      this.snowLeftArm = armL;
      this.snowHandL = armL.userData.handL;
      this.snowFingersL = armL.userData.fingers;

      /* 왼손에 쥔 새 눈덩이 — 장전 2단계에서만 나타난다 */
      const handBallMat = new THREE.MeshLambertMaterial({ color: 0xffffff, emissive: 0x38414c });
      this.snowHandBall = mesh(new THREE.SphereGeometry(0.056, 14, 10), handBallMat, 0.000, 0.074, 0.004);
      this.snowHandBall.visible = false;
      this.snowHandL.add(this.snowHandBall);

      /* 오른손 = 손잡이를 쥔 방아쇠 손 */
      this.snowRHandRest = { x: 0.020, y: -0.130, z: -0.050 };
      const armR = this.makeRightArm();
      armR.scale.setScalar(armFix);
      armR.position.set(this.snowRHandRest.x, this.snowRHandRest.y, this.snowRHandRest.z);
      g.add(armR);
      this.snowRightArm = armR;

      /* ---- 총구 눈보라 ---- */
      this.snowPuff = new THREE.Sprite(new THREE.SpriteMaterial({
        map: U.tex.smoke(), color: 0xffffff, transparent: true, depthWrite: false, opacity: 0.9
      }));
      this.snowPuff.position.set(0, 0.005, -0.545);
      this.snowPuff.scale.setScalar(0.20);
      this.snowPuff.visible = false;
      g.add(this.snowPuff);
      this.snowMuzzle = this.snowPuff;

      /* 조준 기준점 (조준하면 몸통 위가 화면 중앙에 온다) */
      this.snowDot = new THREE.Sprite(new THREE.SpriteMaterial({
        map: U.tex.dot(), color: 0x7fd3ff, transparent: true, opacity: 0.0, depthWrite: false
      }));
      this.snowDot.scale.setScalar(0.004);
      this.snowDot.position.set(0, SNOW_AIM_Y, -0.44);
      g.add(this.snowDot);

      this.pullT = 0;
      this.snowReloadBall = 0;
      this.snowBallPop = 0;
      this.snowPuffT = 0;
    }

    /* ============================================================
       🕷️ 웹 슈터 — 손목에 찬 실버·레드 메탈릭 웹 슈터 장치
       + 사진의 거미줄 발사 손동작(엄지·검지·새끼손가락을 펴고 중지·약지는 접은 손)
       · 탄약 무한(∞) · 재장전 없음 · 총열은 손목 장치의 노즐
       ============================================================ */
    buildWebShooter() {
      const g = new THREE.Group();
      g.visible = false;
      this.webShooter = g;
      this.scene.add(g);

      /* ---- 재질 (실버·레드 메탈릭 · 무광 검정 밴드 · 골드 트림) ---- */
      const silver = new THREE.MeshPhongMaterial({ color: 0xd2d8de, specular: 0xffffff, shininess: 150, emissive: 0x0b0d10 });
      const silverHi = new THREE.MeshPhongMaterial({ color: 0xeef3f7, specular: 0xffffff, shininess: 170 });
      const silverDk = new THREE.MeshPhongMaterial({ color: 0x98a1a9, specular: 0xdfe6eb, shininess: 100 });
      const red = new THREE.MeshPhongMaterial({ color: 0xc81822, specular: 0xffc9cd, shininess: 95, emissive: 0x380307 });
      const black = new THREE.MeshPhongMaterial({ color: 0x121519, specular: 0x2c3138, shininess: 34 });
      const suit = new THREE.MeshPhongMaterial({ color: 0x23272d, specular: 0x3b424a, shininess: 40 });
      const suitDk = new THREE.MeshPhongMaterial({ color: 0x1a1e23, specular: 0x2c3238, shininess: 32 });
      const glove = new THREE.MeshPhongMaterial({ color: 0x1e2228, specular: 0x3a4149, shininess: 42 });
      const gold = new THREE.MeshPhongMaterial({ color: 0xd8a72c, specular: 0xffe9a8, shininess: 130, emissive: 0x5a3f05 });
      const webMat = new THREE.MeshBasicMaterial({ color: 0xffffff });

      const add = (parent, geo, mat, x, y, z) => {
        const m = new THREE.Mesh(geo, mat);
        m.position.set(x, y, z);
        parent.add(m);
        return m;
      };
      /* 두 점을 잇는 원기둥 (팔·손가락 공용) */
      const YV = new THREE.Vector3(0, 1, 0);
      const seg = (parent, a, b, rA, rB, mat) => {
        const A = new THREE.Vector3(a[0], a[1], a[2]), B = new THREE.Vector3(b[0], b[1], b[2]);
        const dir = new THREE.Vector3().subVectors(B, A);
        const len = dir.length() || 0.001;
        const m = new THREE.Mesh(new THREE.CylinderGeometry(rB, rA, len, 12), mat);
        m.position.copy(A).addScaledVector(dir, 0.5);
        m.quaternion.setFromUnitVectors(YV, dir.clone().normalize());
        parent.add(m);
        return m;
      };

      /* ============================================================
         팔 — 손목(원점)에서 오른쪽 아래 화면 밖으로
         ============================================================ */
      const arm = new THREE.Group();
      g.add(arm);
      const sleeveA = seg(arm, [0.128, -0.132, 0.078], [0.006, 0.004, 0.020], 0.030, 0.026, suit);
      tagArm(sleeveA, 'sleeve', suit);
      /* 아래팔 위 빨간 장갑판 + 금장 띠 */
      const fore = seg(arm, [0.070, -0.072, 0.046], [0.004, 0.002, 0.014], 0.027, 0.025, suitDk);
      tagArm(fore, 'cuff', suitDk);
      const cuffRing = add(arm, new THREE.CylinderGeometry(0.030, 0.032, 0.012, 16), gold, 0.006, 0.002, 0.020);
      cuffRing.rotation.x = Math.PI / 2; cuffRing.rotation.z = 0.16;
      tagArm(cuffRing, 'cuff', gold);

      /* ============================================================
         손 — 손바닥은 아래로, 손가락은 화면 앞(-Z)으로
         ============================================================ */
      const hand = new THREE.Group();
      hand.position.set(0.004, -0.006, 0.004);
      hand.rotation.x = -0.16;                 /* 손가락이 장치 위로 살짝 올라오게 */
      g.add(hand);
      this.webHand = hand;
      /* 손바닥 */
      const palm = add(hand, new THREE.SphereGeometry(0.5, 14, 10), glove, 0, -0.002, -0.046);
      palm.scale.set(0.080, 0.030, 0.090);
      palm.rotation.x = -0.04;
      tagArm(palm, 'sleeve', glove);
      /* 손등 가죽판 */
      tagArm(add(hand, new THREE.BoxGeometry(0.070, 0.012, 0.070), suitDk, 0, 0.020, -0.046), 'sleeve', suitDk);
      /* 손바닥 둥근 살 */
      tagArm(add(hand, new THREE.SphereGeometry(0.030, 10, 8), glove, -0.026, -0.008, -0.020), 'sleeve', glove).scale.set(1, 0.75, 1);

      /* ---- 검지 · 새끼손가락 : 곧게 펴서 거미줄을 쏘는 손동작 ---- */
      const mkFinger = (x, y, z, r, lens, spread) => {
        const fg = new THREE.Group();
        fg.position.set(x, y, z);
        fg.rotation.y = spread || 0;
        hand.add(fg);
        let cursor = [0, 0, 0];
        const joints = [];
        for (let i = 0; i < lens.length; i++) {
          const len = lens[i];
          const s = seg(fg, cursor, [0, 0, cursor[2] - len], r * (1 - i * 0.09), r * (1 - (i + 1) * 0.09), glove);
          tagArm(s, 'sleeve', glove);
          joints.push(s);
          cursor = [0, 0, cursor[2] - len];
          if (i < lens.length - 1) {
            const kn = add(fg, new THREE.SphereGeometry(r * (1 - (i + 1) * 0.09) * 1.02, 8, 6), suitDk, 0, 0, cursor[2]);
            kn.scale.set(1, 0.9, 1);
            tagArm(kn, 'sleeve', suitDk);
          }
        }
        fg.userData.cursor = cursor;
        return fg;
      };
      /* 검지 (왼쪽 끝) — 길게 앞으로 */
      this.webIndex = mkFinger(-0.033, 0.004, -0.088, 0.0108, [0.040, 0.032, 0.026], 0.05);
      /* 새끼손가락 (오른쪽 끝) — 바깥으로 살짝 벌려 */
      this.webPinky = mkFinger(0.032, 0.002, -0.084, 0.0092, [0.032, 0.026, 0.020], -0.20);
      this.webPinky.position.x = 0.035;

      /* ---- 중지 · 약지 : 손바닥 안으로 접는다 (마디 두 번 꺾임) ---- */
      const mkCurled = (x, r, L1, L2, L3) => {
        const base = new THREE.Group();
        base.position.set(x, 0.000, -0.090);
        base.rotation.x = -1.15;              /* 손바닥 쪽으로 내려간다 */
        hand.add(base);
        const p1 = add(base, new THREE.CylinderGeometry(r * 0.95, r, L1, 10), glove, 0, -L1 / 2, 0);
        tagArm(p1, 'sleeve', glove);
        const mid = new THREE.Group();
        mid.position.set(0, -L1, 0);
        mid.rotation.x = -1.55;               /* 두 번째 마디는 안쪽으로 더 접힌다 */
        base.add(mid);
        const p2 = add(mid, new THREE.CylinderGeometry(r * 0.85, r * 0.95, L2, 10), glove, 0, -L2 / 2, 0);
        tagArm(p2, 'sleeve', glove);
        const tip = new THREE.Group();
        tip.position.set(0, -L2, 0);
        tip.rotation.x = -1.15;
        mid.add(tip);
        const p3 = add(tip, new THREE.CylinderGeometry(r * 0.72, r * 0.85, L3, 10), suitDk, 0, -L3 / 2, 0);
        tagArm(p3, 'sleeve', suitDk);
        return { base, mid, tip };
      };
      this.webMiddle = mkCurled(-0.010, 0.0100, 0.038, 0.030, 0.021);
      this.webRing = mkCurled(0.011, 0.0094, 0.036, 0.028, 0.020);

      /* ---- 엄지 : 위쪽으로 펴 올린다 ---- */
      const thumb = new THREE.Group();
      thumb.position.set(-0.046, 0.004, -0.020);
      thumb.rotation.set(-0.30, 0, 0.65);
      hand.add(thumb);
      add(thumb, new THREE.CylinderGeometry(0.0115, 0.0125, 0.042, 10), glove, 0, 0.021, 0);
      tagArm(thumb.children[thumb.children.length - 1], 'sleeve', glove);
      const th2 = add(thumb, new THREE.CylinderGeometry(0.0098, 0.0112, 0.036, 10), glove, 0, 0.058, 0); th2.rotation.z = 0.36;
      tagArm(th2, 'sleeve', glove);
      tagArm(add(thumb, new THREE.SphereGeometry(0.0112, 8, 6), suitDk, -0.006, 0.078, 0), 'sleeve', suitDk);

      /* ============================================================
         손목 장치 — 실버 몸체 + 레드 카트리지 2줄 + 검은 밴드 + 노즐
         ============================================================ */
      const dev = new THREE.Group();
      dev.position.set(0, 0.010, 0.030);
      dev.scale.setScalar(0.80);
      g.add(dev);
      this.webDevice = dev;
      /* 검은 손목 밴드 (장치 아래로 감기는 가죽) */
      const band = add(dev, new THREE.CylinderGeometry(0.050, 0.050, 0.070, 16), black, 0, -0.008, 0.004);
      band.rotation.x = Math.PI / 2;
      band.scale.set(1.0, 1, 0.92);
      /* 실버 장치 몸체 — 손등 위 */
      const body = add(dev, new THREE.BoxGeometry(0.080, 0.034, 0.132), silver, 0, 0.028, 0.002);
      body.rotation.x = 0.04;
      add(dev, new THREE.BoxGeometry(0.084, 0.010, 0.136), silverHi, 0, 0.046, 0.002).rotation.x = 0.04;
      add(dev, new THREE.BoxGeometry(0.082, 0.012, 0.132), silverDk, 0, 0.012, 0.002).rotation.x = 0.04;
      /* 레드 카트리지 두 줄 (사진의 빨간 약실 — 위쪽에 나란히) */
      for (const s of [-1, 1]) {
        const cart = add(dev, new THREE.CylinderGeometry(0.0105, 0.0105, 0.092, 12), red, s * 0.021, 0.049, -0.002);
        cart.rotation.x = Math.PI / 2;
        /* 약실 앞뒤 캡 */
        add(dev, new THREE.CylinderGeometry(0.0125, 0.0125, 0.010, 12), silverDk, s * 0.021, 0.049, -0.048).rotation.x = Math.PI / 2;
        add(dev, new THREE.CylinderGeometry(0.0125, 0.0125, 0.010, 12), silverDk, s * 0.021, 0.049, 0.044).rotation.x = Math.PI / 2;
      }
      /* 가운데 실버 리지 + 노즐 (거미줄이 나오는 구멍) */
      add(dev, new THREE.BoxGeometry(0.016, 0.014, 0.120), silverHi, 0, 0.052, 0.000).rotation.x = 0.04;
      const nozzle = add(dev, new THREE.CylinderGeometry(0.0135, 0.0165, 0.026, 12), silverDk, 0, 0.034, -0.078);
      nozzle.rotation.x = Math.PI / 2;
      add(dev, new THREE.CylinderGeometry(0.0045, 0.0045, 0.016, 8), black, 0, 0.034, -0.092).rotation.x = Math.PI / 2;
      /* 손목 쪽 잠금 클립 */
      add(dev, new THREE.BoxGeometry(0.030, 0.010, 0.048), silverDk, 0, 0.006, 0.038);
      add(dev, new THREE.BoxGeometry(0.014, 0.020, 0.014), gold, 0, -0.020, 0.048);

      /* 노즐 발사 섬광 + 장치 빛 */
      this.webMuzzle = new THREE.Sprite(new THREE.SpriteMaterial({
        map: U.tex.flash(), color: 0xf2fbff, blending: THREE.AdditiveBlending,
        transparent: true, depthWrite: false
      }));
      this.webMuzzle.position.set(0, 0.034, -0.100);
      this.webMuzzle.scale.setScalar(0.10);
      this.webMuzzle.visible = false;
      dev.add(this.webMuzzle);
      this.webLight = new THREE.PointLight(0xbfe4ff, 0, 1.6);
      this.webLight.position.set(0, 0.036, -0.090);
      dev.add(this.webLight);

      /* 뷰모델 안의 짧은 흰 거미줄 — 발사 순간 노즐에서 앞으로 튀어나간다 */
      const webLine = add(dev, new THREE.CylinderGeometry(0.0035, 0.0035, 0.34, 6), webMat, 0, 0.034, -0.270);
      webLine.rotation.x = Math.PI / 2;
      webLine.visible = false;
      this.webLine = webLine;

      /* 조준 기준점 */
      this.webDot = new THREE.Sprite(new THREE.SpriteMaterial({
        map: U.tex.dot(), color: 0xe6f7ff, transparent: true, opacity: 0.0, depthWrite: false
      }));
      this.webDot.scale.setScalar(0.004);
      this.webDot.position.set(0, -0.010, -0.52);
      g.add(this.webDot);

      this.webThwip = 0;      /* 0.22 → 0 : 손가락 스냅 연출 */
    }

    /* 지금 들고 있는 무기의 3D 그룹 (자세·반동은 이 그룹에만 준다) */
    activeGun() {
      if (this.weapon === 'snowball') return this.snowGun;
      if (this.weapon === 'awp') return this.awp;
      if (this.weapon === 'ak47') return this.ak;
      if (this.weapon === 'karambit') return this.karambit;
      if (this.weapon === 'deagle') return this.deagle;
      if (this.weapon === 'webshooter') return this.webShooter;
      return this.gun;
    }
    /* 사망 연출 등으로 손에 든 총을 보이거나 감춘다 */
    setShown(on) {
      const a = this.activeGun();
      [this.gun, this.snowGun, this.awp, this.ak, this.karambit, this.deagle, this.webShooter].forEach((o) => { if (o && o !== a) o.visible = false; });
      if (a) a.visible = !!on;
    }

    /* 어떤 무기를 들고 있는지에 따라 총·조준 위치·도트를 바꾼다 */
    setWeapon(kind) {
      const w = (kind === 'snowball' || kind === 'awp' || kind === 'ak47' || kind === 'karambit' || kind === 'deagle' || kind === 'webshooter') ? kind : 'm4a1';
      const sb = w === 'snowball', ap = w === 'awp', ak = w === 'ak47', kn = w === 'karambit', dg = w === 'deagle', ws = w === 'webshooter';
      const changed = this.weapon !== w;
      this.weapon = w;
      if (!this.dotM4) this.dotM4 = this.dot;
      if (this.gun) this.gun.visible = !sb && !ap && !ak && !kn && !dg && !ws;
      if (this.snowGun) this.snowGun.visible = sb;
      if (this.awp) this.awp.visible = ap;
      if (this.ak) this.ak.visible = ak;
      if (this.karambit) this.karambit.visible = kn;
      if (this.deagle) this.deagle.visible = dg;
      if (this.webShooter) this.webShooter.visible = ws;
      this.muzzle = ap ? this.awpMuzzle
        : (sb ? this.snowMuzzle
          : (ak ? this.akMuzzle
            : (dg ? this.deagleMuzzle
              : (ws ? this.webMuzzle : this.muzzleM4))));
      this.muzzleLight = ap ? this.awpLight : (ak ? this.akLight : (dg ? this.deagleLight : (ws ? this.webLight : this.muzzleLightM4)));
      this.dot = ap ? this.awpDot
        : (sb ? this.snowDot
          : (ak ? this.akDot
            : (dg ? this.deagleDot : (ws ? this.webDot : (kn ? this.karDot : this.dotM4)))));
      this.reloadDur = ap ? (this.reloadDurAwp || 3.4)
        : (sb ? (this.reloadDurSnow || 2.0)
          : (ak ? (this.reloadDurAk || 2.75)
            : (dg ? (this.reloadDurDeagle || 2.2)
              : (kn ? 0.3 : (ws ? 0 : (this.reloadDurM4 || 2.95))))));
      if (sb) {
        /* 총열 축을 화면 앞과 나란히 — 눈덩이가 총열 방향 그대로 날아가 보이게 */
        this.poseHip = { x: 0.170, y: -0.225, z: -0.640, rx: 0.0, ry: 0.02, rz: -0.050 };
        this.adsPos = { x: 0, y: -SNOW_AIM_Y * SNOW_SCALE, z: -0.760 };
      } else if (ap) {
        this.poseHip = Object.assign({}, this.poseHipAwp);
        this.adsPos = Object.assign({}, this.adsAwp);
      } else if (ak) {
        this.poseHip = Object.assign({}, this.poseHipAk);
        this.adsPos = Object.assign({}, this.adsAk);
      } else if (dg) {
        this.poseHip = Object.assign({}, this.poseHipDeagle);
        this.adsPos = Object.assign({}, this.adsDeagle);
      } else if (kn) {
        this.poseHip = Object.assign({}, this.poseHipKar);
        this.adsPos = Object.assign({}, this.adsKar);
      } else if (ws) {
        this.poseHip = Object.assign({}, this.poseHipWeb);
        this.adsPos = Object.assign({}, this.adsWeb);
      } else {
        this.poseHip = Object.assign({}, this.poseHipM4);
        this.adsPos = Object.assign({}, this.adsM4);
      }
      /* 무기가 실제로 바뀔 때만 노리쇠·탄창·손 상태를 처음으로 돌린다
         (서버 동기화가 자주 applyWeapon 을 불러도 사격·장전 동작이 끊기지 않게) */
      if (changed) {
        /* 🎬 장전 모션은 무기가 바뀔 때만 끊는다 — 같은 무기로 다시 setWeapon 이 와도
           (클라우드 동기화·스킨 갱신 등) 진행 중인 장전 연출을 그대로 이어 간다 */
        this.reloadT = -1;
        this.boltT = -1;
        this.boltOpen = 0;
        this.boltHold = false;
        this.awpEjectPending = false;
        this.awpPullAtReload = 0;
        this.awpPullDone = false;
        this.awpCloseDone = false;
        this.awpEjectAtPull = false;
        this.awpAmmo = 5;
        if (this.awpBolt) { this.awpBolt.rotation.z = 0; this.awpBolt.position.set(0.024, 0.018, -0.060); }
        if (this.awpMag) { this.awpMag.visible = true; this.awpMag.position.y = 0; }
        if (this.awpLeftArm && this.awpRestL) {
          this.awpLeftArm.position.set(this.awpRestL.x, this.awpRestL.y, this.awpRestL.z);
          const ar = this.awpArmRot || { rx: 0.45, ry: -0.45 };
          this.awpLeftArm.rotation.set(ar.rx, ar.ry, 0);
          if (this.awpHandL) this.awpHandL.quaternion.copy(this.awpLeftArm.quaternion).invert();
        }
        if (this.awpRightArm && this.awpRestR) {
          this.awpRightArm.position.set(this.awpRestR.x, this.awpRestR.y, this.awpRestR.z);
          this.awpRightArm.rotation.set(0, 0, 0);
        }
        /* 🔫 AK-47 · 🔪 카람빗 상태 초기화 */
        this.slash = null;
        if (this.akMag) { this.akMag.visible = true; this.akMag.position.set(0, 0, 0); }
        if (this.akCharge) this.akCharge.position.z = 0.018;
        if (this.akLeftArm && this.akRestL) {
          this.akLeftArm.position.set(this.akRestL.x, this.akRestL.y, this.akRestL.z);
          const ar = this.akArmRot || { rx: 0.45, ry: -0.45 };
          this.akLeftArm.rotation.set(ar.rx, ar.ry, 0);
          if (this.akHandL) this.akHandL.quaternion.copy(this.akLeftArm.quaternion).invert();
        }
        if (this.akRightArm && this.akRestR) {
          this.akRightArm.position.set(this.akRestR.x, this.akRestR.y, this.akRestR.z);
          this.akRightArm.rotation.set(0, 0, 0);
        }
        /* 🔫 데저트 이글 상태 초기화 */
        this.deagleBlowT = -1;
        this.deagleSlideP = 0;
        this.deagleLocked = false;
        this.deagleHammer = 1;
        this.deagleEmpty = false;
        if (this.deagleMag) { this.deagleMag.visible = true; this.deagleMag.position.y = 0; }
        if (this.deagleLever) this.deagleLever.rotation.x = 0;
        if (this.deagleLeftArm && this.deagleRestL) {
          this.deagleLeftArm.position.set(this.deagleRestL.x, this.deagleRestL.y, this.deagleRestL.z);
          const dr = this.deagleArmRot || { rx: 0.62, ry: -0.80 };
          this.deagleLeftArm.rotation.set(dr.rx, dr.ry, 0);
          if (this.deagleHandL) this.deagleHandL.quaternion.copy(this.deagleLeftArm.quaternion).invert();
        }
        if (this.deagleRightArm && this.deagleRestR) {
          this.deagleRightArm.position.set(this.deagleRestR.x, this.deagleRestR.y, this.deagleRestR.z);
          this.deagleRightArm.rotation.set(0.20, 0.10, 0.02);
        }
        /* 🕷️ 웹 슈터 — 손가락 스냅 상태 초기화 */
        this.webThwip = 0;
        if (this.webLine) this.webLine.visible = false;
      }
      this.pullT = 0;
      this.snowPuffT = 0;
      this.snowBallPop = 0;
      /* 총알이 0 이면 총구의 눈덩이를 감춘다 */
      if (this.snowBall) {
        this.snowBall.visible = !(this.snowAmmo === 0);
        this.snowBall.scale.setScalar(1);
      }
      if (this.snowHandBall) this.snowHandBall.visible = false;
      if (this.snowLeftArm && this.snowLHandRest) {
        this.snowLeftArm.position.set(this.snowLHandRest.x, this.snowLHandRest.y, this.snowLHandRest.z);
        this.snowLeftArm.rotation.set(0, 0, 0);
      }
      if (this.snowHandL) this.snowHandL.rotation.set(0, 0, 0);
      if (this.snowPuff) this.snowPuff.visible = false;
      if (this.pullGroup) this.pullGroup.position.z = (this.pullRest || 0.055);
      if (this.muzzle) this.muzzle.visible = false;
    }

    /* 게임 쪽 탄 수를 받아 총구 눈덩이 표시를 맞춘다 (0 발이면 눈덩이 없음) */
    setAmmo(n) {
      this.snowAmmo = n;
      this.awpAmmo = n;
      this.deagleAmmo = n;
      if (this.weapon !== 'snowball') return;
      if (this.reloadT >= 0) return;          // 장전 연출이 눈덩이를 직접 다룬다
      if (!this.snowBall) return;
      if (!(n > 0)) {
        this.snowBall.visible = false;
        this.snowBallPop = 0;
        this.snowReloadBall = 0;
      } else if (!this.snowBall.visible) {
        this.snowBall.visible = true;
        this.snowBall.scale.setScalar(1);
      }
    }

    /* ============================================================
       CHRISTMAS SKIN
       ============================================================ */
    setSkin(name) {
      this._initSkinMats();
      const camo = !!CAMO_SKINS[name];
      const xmas = name === 'xmas';
      this.skin = camo ? name : (xmas ? 'xmas' : 'default');
      for (let i = 0; i < this._skinTargets.length; i++) {
        const t = this._skinTargets[i];
        if (camo) {
          /* 장갑·소매는 패턴을 입히지 않고 원래 검정 그대로 */
          if (this._isArmMesh(t.mesh) || t.big < 0.028) { t.mesh.material = t.base; continue; }
          t.mesh.material = camoMaterial(name, t.hex) || t.base;
        } else {
          t.mesh.material = xmas ? t.fest : t.base;
        }
      }
      if (this.xmasDeco) this.xmasDeco.visible = xmas;
      /* 🎅 팔 메시의 '지금 무기 스킨' 재질을 기억해 두고, 캐릭터 복장이면 그 위에 덮어쓴다 */
      this._armMeshes().forEach((m) => { m.userData.skinMat = m.material; });
      this._applyArmSkin();
    }
    /* 🎅🕷️ 캐릭터 스킨 — 1인칭 팔(소매·소매 끝)에 바로 반영 (모든 무기) */
    setCharSkin(id) {
      this._initSkinMats();
      this.charSkin = id === 'santa' ? 'santa' : (id === 'websuit' ? 'websuit' : 'default');
      this._applyArmSkin();
    }
    _armMeshes() {
      const out = [];
      this.scene.traverse((o) => {
        if (o.isMesh && o.userData && o.userData.armPart) out.push(o);
      });
      return out;
    }
    _initArmMats() {
      if (this._santaSleeveMat) return;
      this._santaSleeveMat = U.flat(0xc2262c);   // 산타 코트 빨강 (3인칭 산타와 같은 색)
      this._santaCuffMat = U.flat(0xf7fafc);    // 흰 털 소매 단
      /* 🕷️ WebSuit — 메탈릭 레드 슈트 + 골드 장갑/트림 */
      this._webSleeveMat = new THREE.MeshPhongMaterial({ color: 0xb8121c, specular: 0x8d1018, shininess: 64, emissive: 0x1c0204 });
      this._webCuffMat = new THREE.MeshPhongMaterial({ color: 0xd8a72c, specular: 0xffe9a8, shininess: 130, emissive: 0x5a3f05 });
    }
    _applyArmSkin() {
      this._initArmMats();
      const skin = this.charSkin || 'default';
      const santa = skin === 'santa';
      const web = skin === 'websuit';
      this._armMeshes().forEach((m) => {
        const part = m.userData.armPart;
        const base = m.userData.skinMat || m.userData.armBase;
        if (part === 'sleeve') {
          m.material = santa ? this._santaSleeveMat : (web ? this._webSleeveMat : base);
        } else if (part === 'cuff') {
          m.material = santa ? this._santaCuffMat : (web ? this._webCuffMat : base);
        }
        /* 흰 털 단은 조금 더 두툼하게 보이도록 살짝 부풀린다 */
        const k = santa ? 1.16 : 1;
        if (part === 'cuff') m.scale.set(k, k === 1 ? 1 : 1, k);
      });
    }
    /* 팔·손 메시인가 — 카모는 총 몸체에만 입히고 장갑·소매는 그대로 */
    _isArmMesh(o) {
      let p = o;
      while (p) {
        if (p === this.leftArmGroup || p === this.rightArmGroup) return true;
        p = p.parent;
      }
      return false;
    }
    _initSkinMats() {
      if (this._skinTargets) return;
      /* 기본 재질 색 → 크리스마스 색 (빨강·솔잎 초록·흰색·금색) */
      const MAP = {
        0x23262b: 0xa41d20,   // 리시버 → 축제 빨강
        0x181a1e: 0x14361f,   // 어두운 부품 → 짙은 솔잎
        0x454b54: 0xe0b83f,   // 엣지 하이라이트 → 금색
        0x15171a: 0x1f5233,   // 폴리머 스톡·그립 → 솔잎 초록
        0x202328: 0x17402a,   // 폴리머 리브
        0x2c3037: 0xc9a13c,   // 배럴 → 금색
        0x2e333a: 0xd4242c,   // 탄창 몸체 → 캔디 빨강
        0x21252b: 0xf4f1e8,   // 탄창 리브 → 캔디 흰색 (빨강·흰색 지팡이 사탕 줄무늬)
        0x1b1f24: 0x2b2f35,   // 장갑 손바닥 (살짝 밝게)
        0x2a2f36: 0x2f3b34,   // 손가락
        0x414750: 0xc9a13c    // 너클 → 금색 포인트
      };
      const festMats = {};
      this.gun.traverse((o) => {
        if (!o.isMesh || o.userData.noSkin) return;
        const hex = (o.material && o.material.color) ? o.material.color.getHex() : null;
        if (hex === null || MAP[hex] === undefined) return;
        if (!festMats[hex]) festMats[hex] = new THREE.MeshLambertMaterial({ color: MAP[hex] });
      });
      this._skinTargets = [];
      this.gun.traverse((o) => {
        if (!o.isMesh || o.userData.noSkin) return;
        if (this._isArmMesh(o)) return;   /* 장갑·소매는 크리스마스 스킨에서도 원래 색 그대로 */
        const hex = (o.material && o.material.color) ? o.material.color.getHex() : null;
        const fest = hex !== null ? festMats[hex] : null;
        if (!fest) return;
        /* 카모는 큰 몸체 판에만 입힌다 — 2mm 디테일에까지 패턴이 눌어붙으면 지저분하다 */
        let big = 0;
        try {
          if (o.geometry && !o.geometry.boundingBox) o.geometry.computeBoundingBox();
          const bb = o.geometry && o.geometry.boundingBox;
          if (bb) big = Math.max(bb.max.x - bb.min.x, bb.max.y - bb.min.y, bb.max.z - bb.min.z);
        } catch (e) { big = 0; }
        this._skinTargets.push({ mesh: o, base: o.material, fest, hex, big: big });
      });
    }
    buildXmasDeco() {
      const d = new THREE.Group();
      d.visible = false;
      d.userData.noSkin = true;
      this.gun.add(d);
      this.xmasDeco = d;
      const candyW = U.flat(0xf4f1e8);
      const candyR = U.flat(0xc9202a);
      const gold = U.flat(0xe8b93c);
      const holly = U.flat(0x1f5c33);
      const berry = U.flat(0xd42a2f);
      const tag = (m) => { m.userData.noSkin = true; d.add(m); return m; };

      /* 지푸라기 사탕 무늬 배럴 링 */
      for (let i = 0; i < 6; i++) {
        const ring = mesh(new THREE.CylinderGeometry(0.0138, 0.0138, 0.012, 8), i % 2 ? candyR : candyW, 0, 0.012, -0.705 - i * 0.023);
        ring.rotation.x = Math.PI / 2;
        tag(ring);
      }
      /* 핸드가드 앞쪽 리스 */
      const wreath = mesh(new THREE.TorusGeometry(0.049, 0.014, 6, 14), holly, 0, 0.012, -0.615);
      tag(wreath);
      for (let i = 0; i < 4; i++) {
        const a = (i / 4) * Math.PI * 2;
        tag(mesh(new THREE.SphereGeometry(0.010, 5, 4), i % 2 ? berry : gold,
          Math.cos(a) * 0.049, 0.012 + Math.sin(a) * 0.049, -0.612));
      }
      const bowL = mesh(new THREE.BoxGeometry(0.028, 0.012, 0.010), candyR, -0.026, -0.030, -0.612);
      bowL.rotation.z = 0.5; tag(bowL);
      const bowR = mesh(new THREE.BoxGeometry(0.028, 0.012, 0.010), candyR, 0.026, -0.030, -0.612);
      bowR.rotation.z = -0.5; tag(bowR);

      /* 호랑가시나무 잎 + 열매 (가늠쇠 왼쪽) */
      for (let i = 0; i < 3; i++) {
        const leaf = mesh(new THREE.ConeGeometry(0.011, 0.045, 5), holly, -0.034 - i * 0.004, 0.076 - i * 0.006, -0.60 - i * 0.010);
        leaf.rotation.z = -0.9 - i * 0.4; leaf.rotation.x = 0.3; tag(leaf);
      }
      tag(mesh(new THREE.SphereGeometry(0.008, 5, 4), berry, -0.032, 0.066, -0.596));
      tag(mesh(new THREE.SphereGeometry(0.008, 5, 4), berry, -0.040, 0.060, -0.602));

      /* 핸드가드 양옆 금색 별 (조준선을 가리지 않게 옆쪽에) */
      const star = mesh(new THREE.OctahedronGeometry(0.014, 0), gold, 0.040, 0.012, -0.420);
      star.scale.set(1, 1.3, 1); tag(star);
      const star2 = mesh(new THREE.OctahedronGeometry(0.011, 0), gold, -0.040, 0.012, -0.505);
      star2.scale.set(1, 1.3, 1); tag(star2);

      /* 스톡에 감싼 리본 */
      tag(mesh(new THREE.BoxGeometry(0.050, 0.044, 0.024), candyR, 0, 0.034, 0.150));
      tag(mesh(new THREE.BoxGeometry(0.052, 0.010, 0.026), candyW, 0, 0.034, 0.150));
      const tail = mesh(new THREE.BoxGeometry(0.016, 0.030, 0.010), candyR, -0.022, -0.006, 0.152);
      tail.rotation.z = 0.4; tag(tail);
      const tail2 = mesh(new THREE.BoxGeometry(0.016, 0.030, 0.010), candyR, 0.022, -0.006, 0.152);
      tail2.rotation.z = -0.4; tag(tail2);

      /* 탄창 옆 금색 종 */
      const bell = mesh(new THREE.ConeGeometry(0.013, 0.020, 7), gold, 0.024, -0.150, -0.272);
      bell.rotation.x = Math.PI; tag(bell);
    }


    /* ============================================================
       🎄 크리스마스 AWP (한정 고급 스킨)
       진홍 스톡 · 솔잎 리시버 · 눈색·금색 장식 + 흔들리는 별 참 + 반짝 전구
       (오브젝트 수를 아껴 저사양 폰에서도 가볍게 — 전구는 재질 3개를 공유)
       ============================================================ */
    _initAwpSkinMats() {
      if (this._awpSkinTargets) return;
      /* 기본 색 → 크리스마스 색 (진홍 · 솔잎 · 눈 · 금) */
      const MAP = {
        0x556042: 0xa51e24,   // 올리브 스톡 → 진홍
        0x434f39: 0x184a2a,   // 그립·홈 → 솔잎
        0x6b7752: 0xf0ebe0,   // 밝은 모서리 → 눈
        0x171a1d: 0x123322,   // 총열 검정 → 짙은 솔잎
        0x252a2f: 0x8e1a20,   // 부품 → 짙은 진홍
        0x333a41: 0xe0bd4a,   // 리브·링 → 금
        0x2c3238: 0xf4f1e8    // 노리쇠 → 눈
      };
      const festMats = {};
      this.awp.traverse((o) => {
        if (!o.isMesh || o.userData.noSkin) return;
        const hex = (o.material && o.material.color) ? o.material.color.getHex() : null;
        if (hex === null || MAP[hex] === undefined) return;
        if (!festMats[hex]) festMats[hex] = new THREE.MeshLambertMaterial({ color: MAP[hex] });
      });
      this._awpSkinTargets = [];
      this.awp.traverse((o) => {
        if (!o.isMesh || o.userData.noSkin) return;
        /* 🧤 장갑·소매는 스킨 색을 입히지 않는다 */
        let p = o, isArm = false;
        while (p) { if (p === this.awpLeftArm || p === this.awpRightArm) { isArm = true; break; } p = p.parent; }
        if (isArm) return;
        const hex = (o.material && o.material.color) ? o.material.color.getHex() : null;
        const fest = hex !== null ? festMats[hex] : null;
        if (fest) this._awpSkinTargets.push({ mesh: o, base: o.material, fest: fest, hex: hex });
      });
    }
    /* 'default' | 'xmas' — 1인칭 에땁 스킨 */
    setAwpSkin(name) {
      this._initAwpSkinMats();
      const xmas = name === 'xmas';
      this.awpSkin = xmas ? 'xmas' : 'default';
      for (let i = 0; i < this._awpSkinTargets.length; i++) {
        const t = this._awpSkinTargets[i];
        t.mesh.material = xmas ? t.fest : t.base;
      }
      if (this.awpXmasDeco) this.awpXmasDeco.visible = xmas;
      /* 총구 불꽃 색 — 크리스마스 스킨이면 축제 색으로 (발사할 때마다 shoot() 이 고른다) */
      if (this.awpMuzzle && this.awpMuzzle.material) {
        this.awpMuzzle.material.color.setHex(xmas ? 0xffd465 : 0xffd79a);
      }
      if (this.awpLight) this.awpLight.color.setHex(xmas ? 0xffb347 : 0xffc070);
    }
    buildAwpXmasDeco() {
      const d = new THREE.Group();
      d.visible = false;
      d.userData.noSkin = true;
      this.awp.add(d);
      this.awpXmasDeco = d;
      const gold = U.flat(0xe8b93c);
      const candyW = U.flat(0xf4f1e8);
      const candyR = U.flat(0xc9202a);
      const holly = U.flat(0x1f5c33);
      const tag = (m) => { m.userData.noSkin = true; d.add(m); return m; };

      /* ---- 금색 트림: 총열 밴드 · 총구 링 · 리시버 테두리 · 방아쇠 ---- */
      const band = tag(mesh(new THREE.CylinderGeometry(0.0182, 0.0182, 0.020, 12), gold, 0, 0.0268, -0.845));
      band.rotation.x = Math.PI / 2;
      const band2 = tag(mesh(new THREE.CylinderGeometry(0.0182, 0.0182, 0.016, 12), gold, 0, 0.0268, -0.700));
      band2.rotation.x = Math.PI / 2;
      tag(mesh(new THREE.TorusGeometry(0.0168, 0.0032, 6, 14), gold, 0, 0.0268, -0.985));
      tag(mesh(new THREE.BoxGeometry(0.052, 0.006, 0.060), gold, 0, 0.0530, -0.079));       /* 리시버 윗면 금띠 */
      tag(mesh(new THREE.BoxGeometry(0.010, 0.008, 0.070), gold, 0, -0.0705, -0.045));      /* 방아쇠울 금색 */
      tag(mesh(new THREE.TorusGeometry(0.0195, 0.0035, 5, 12), gold, 0.058, 0, 0.076)).rotation.y = Math.PI / 2; /* 노리쇠 손잡이 금테 */

      /* ---- 지팡이 사탕(캔디 케인) 줄무늬 — 탄창 · 스톡 ---- */
      for (let i = 0; i < 4; i++) {
        tag(mesh(new THREE.BoxGeometry(0.042, 0.008, 0.080), i % 2 ? candyR : candyW, 0, -0.058 - i * 0.016, -0.108));
      }
      for (let i = 0; i < 3; i++) {
        tag(mesh(new THREE.BoxGeometry(0.054, 0.010, 0.034), i % 2 ? candyR : candyW, 0, -0.004 + 0.030, 0.200 + i * 0.036));
      }
      /* 스톡 옆면 사탕 줄무늬(비스듬히) */
      for (let i = 0; i < 3; i++) {
        const st = tag(mesh(new THREE.BoxGeometry(0.0045, 0.052, 0.030), i % 2 ? candyW : candyR, 0.0262, -0.004, 0.190 + i * 0.044));
        st.rotation.x = 0.45;
      }

      /* ---- 반짝이는 전구 (빨강·초록·금) — 재질 3개만 공유 ---- */
      const bulbGeo = new THREE.SphereGeometry(0.0062, 6, 5);
      this.awpLights = [
        new THREE.MeshBasicMaterial({ color: 0xff4b4b }),
        new THREE.MeshBasicMaterial({ color: 0x46e37e }),
        new THREE.MeshBasicMaterial({ color: 0xffd465 })
      ];
      this.awpLightBase = [0xff4b4b, 0x46e37e, 0xffd465];
      const bulbSpots = [
        [0.0300, 0.030, -0.255], [-0.0300, 0.030, -0.300], [0.0300, 0.030, -0.350],
        [-0.0300, 0.030, -0.400], [0.0140, 0.043, -0.480], [-0.0140, 0.043, -0.540],
        [0.0140, 0.043, -0.610], [-0.0140, 0.043, -0.670], [0.0140, 0.043, -0.760],
        [-0.0140, 0.043, -0.820], [0.0140, 0.043, -0.900], [-0.0140, 0.043, -0.960]
      ];
      for (let i = 0; i < bulbSpots.length; i++) {
        const b = tag(mesh(bulbGeo, this.awpLights[i % 3], bulbSpots[i][0], bulbSpots[i][1], bulbSpots[i][2]));
        b.scale.setScalar(0.34);
        /* 전구 소켓(작은 금색 캡) */
        tag(mesh(new THREE.CylinderGeometry(0.0028, 0.0028, 0.005, 5), gold, bulbSpots[i][0], bulbSpots[i][1] - 0.006, bulbSpots[i][2])).rotation.x = Math.PI / 2;
      }

      /* ---- 흔들리는 크리스마스 별 참 (리시버 오른쪽) ---- */
      const charmRoot = new THREE.Group();
      charmRoot.position.set(0.042, 0.030, 0.020);
      charmRoot.userData.noSkin = true;
      d.add(charmRoot);
      this.awpCharm = charmRoot;
      const chain = gold;
      for (let i = 0; i < 3; i++) {
        tag(mesh(new THREE.TorusGeometry(0.0055, 0.0016, 4, 8), chain, 0, -0.012 - i * 0.014, 0)).rotation.y = Math.PI / 2;
      }
      const star = tag(mesh(new THREE.OctahedronGeometry(0.017, 0), gold, 0, -0.070, 0));
      star.scale.set(1, 1.25, 0.45);
      const star2 = tag(mesh(new THREE.OctahedronGeometry(0.011, 0), candyW, 0, -0.070, 0));
      star2.rotation.z = Math.PI / 4; star2.scale.set(1, 1.25, 0.42);
      this.awpCharmSwing = 0; this.awpCharmVel = 0;
      /* 리시버 위 작은 리본 (참 윗부분) */
      tag(mesh(new THREE.BoxGeometry(0.020, 0.010, 0.012), candyR, 0.042, 0.036, 0.020));
      tag(mesh(new THREE.BoxGeometry(0.022, 0.006, 0.013), holly, 0.042, 0.030, 0.020));
    }
    /* 크리스마스 AWP 연출 — 전구 반짝임 + 별 참 흔들림 (스킨일 때만) */
    awpXmasUpdate(dt) {
      if (!this.awpXmasDeco || !this.awpXmasDeco.visible) return;
      this._xmasT = (this._xmasT || 0) + dt;
      const t = this._xmasT;
      for (let i = 0; i < 3; i++) {
        const m = this.awpLights[i];
        const k = 0.45 + 0.55 * (0.5 + 0.5 * Math.sin(t * (3.1 + i * 0.9) + i * 2.1));
        const base = this.awpLightBase[i];
        const r = ((base >> 16) & 255) / 255, g = ((base >> 8) & 255) / 255, b = (base & 255) / 255;
        m.color.setRGB(r * k, g * k, b * k);
      }
      /* 별 참 — 총이 움직이거나 반동이 오면 흔들리는 작은 진자 */
      const kickNow = this.kick || 0;
      const dk = kickNow - (this._charmLastKick || 0);
      this._charmLastKick = kickNow;
      this.awpCharmVel += (dk * 9.0 + (this.kickRot || 0) * 0.4) * dt;
      this.awpCharmVel += (-this.awpCharmSwing * 42 - this.awpCharmVel * 6.5) * dt;
      this.awpCharmSwing += this.awpCharmVel * dt;
      this.awpCharmSwing = U.clamp(this.awpCharmSwing, -0.85, 0.85);
      if (this.awpCharm) {
        this.awpCharm.rotation.z = this.awpCharmSwing;
        this.awpCharm.rotation.x = this.awpCharmSwing * 0.45;
      }
    }

    resize(aspect) { this.camera.aspect = aspect; this.camera.updateProjectionMatrix(); }
    setADS(on) { this.adsTarget = on ? 1 : 0; }
    isReloading() { return this.reloadT >= 0; }

    reload() {
      if (this.reloadT >= 0) return;
      if (this.weapon === 'karambit') return;   /* 🔪 근접 무기는 장전이 없다 */
      this.reloadT = 0;
      if (this.weapon === 'ak47') {
        /* 🔫 AK-47 장전 — 탄창 빼기 → 새 탄창 끼우기 → 오른쪽을 위로 틸트하며 노리쇠 당겼다 놓기 → 복귀
           (동작은 akUpdate 가 그린다) */
        this.akChargeDone = false;
        this.akPullDone = false;
        return;
      }
      if (this.weapon === 'deagle') {
        /* 🔫 데저트 이글 장전 — 빈 탄창이면 '슬라이드 잠김 해제'까지, 탄이 남았으면 탄창만 교체
           (동작은 deagleUpdate 가 그린다) */
        this.deagleEmpty = (this.deagleAmmo <= 0) || !!this.deagleLocked;
        return;
      }
      if (this.weapon === 'awp') {
        /* 🎯 에땁 장전 — 노리쇠가 닫혀 있으면 장전 시작하자마자 올려서 끝까지 땡기고
           (탄이 남아 있었으면 약실 탄피 한 발 배출), 열린 채로 탄창을 바꾼 다음 마지막에 앞으로 민다.
           마지막 탄 뒤 이미 열려 있으면 그대로 둔다. */
        this.boltT = -1;
        this.awpEjectPending = false;
        this.awpPullAtReload = this.boltOpen ? 0 : 1;
        this.awpPullDone = false;
        this.awpCloseDone = false;
        this.awpEjectAtPull = (this.awpAmmo > 0);
        return;
      }
      if (this.weapon === 'snowball') {
        this.pullT = 0;                 // 발사 직후의 당김대 튐 연출과 겹치지 않게
        this.snowReloadBall = 0;
        this.snowBallPop = 0;
        if (this.snowHandBall) this.snowHandBall.visible = false;
      }
    }

    shoot(kickMul = 1, ammoLeft) {
      this.fireHoldT = 0.28;
      if (this.weapon === 'karambit') {
        /* 🔪 칼은 총성·반동이 없다 — 휘두르는 동작만 (melee) */
        this.fireHoldT = 0.2;
        return;
      }
      if (this.weapon === 'webshooter') {
        /* 🕷️ 웹 슈터 — 손목 장치에서 흰 거미줄이 튀어나가고, 손가락이 탁 쥐었다 펴진다 */
        this.fireHoldT = 0.22;
        this.kick = Math.min(1.2, this.kick + 0.40 * kickMul);
        this.kickRot = Math.min(1.2, this.kickRot + 0.32 * kickMul);
        this.kickRoll = U.rand(-1, 1) * 0.22 * kickMul;
        this.webThwip = 0.22;
        this.flashT = 0.07;
        this.muzzle.visible = true;
        this.muzzle.material.rotation = Math.random() * 6.28;
        this.muzzle.scale.setScalar(U.rand(0.10, 0.16));
        this.muzzleLight.intensity = 2.6;
        if (this.webLine) {
          this.webLine.visible = true;
          this.webLine.scale.y = 0.55;
        }
        return;
      }
      if (this.weapon === 'ak47') {
        /* 🔫 AK-47 — M4A1 보다 묵직하다: 총구가 크게 들리고 몸이 밀린다 */
        this.fireHoldT = 0.34;
        this.kick = Math.min(2.0, this.kick + 1.32 * kickMul);
        this.kickRot = Math.min(2.0, this.kickRot + 1.28 * kickMul);
        this.kickRoll = U.rand(-1, 1) * 1.05 * kickMul;
        this.flashT = 0.07;
        this.muzzle.visible = true;
        this.muzzle.material.rotation = Math.random() * 6.28;
        this.muzzle.scale.setScalar(U.rand(0.22, 0.34));
        this.muzzleLight.intensity = 2.7;
        if (ammoLeft !== undefined) this.akAmmo = ammoLeft;
        return;
      }
      if (this.weapon === 'deagle') {
        /* 🔫 데저트 이글 — .50 AE 한 발의 묵직한 반동 + 슬라이드 블로우백
           · 마지막 탄이면 슬라이드가 뒤로 간 채 걸린다(장전 전까지) */
        this.fireHoldT = 0.32;
        this.kick = Math.min(2.1, this.kick + 1.55 * kickMul);
        this.kickRot = Math.min(2.1, this.kickRot + 1.50 * kickMul);
        this.kickRoll = U.rand(-1, 1) * 0.62 * kickMul;
        this.flashT = 0.065;
        this.muzzle.visible = true;
        this.muzzle.material.rotation = Math.random() * 6.28;
        this.muzzle.scale.setScalar(U.rand(0.26, 0.40));
        this.muzzleLight.intensity = 3.2;
        if (ammoLeft !== undefined) this.deagleAmmo = ammoLeft;
        this.deagleLocked = (this.deagleAmmo <= 0);
        this.deagleBlowT = 0;
        this.deagleHammer = 0;            /* 방아쇠가 해머를 떨어뜨린다 → 블로우백이 다시 젖힌다 */
        return;
      }
      if (this.weapon === 'awp') {
        /* 🎯 볼트액션 — 한 발마다 묵직한 반동, 그리고 노리쇠를 올렸다 당겼다 미는 동작 */
        this.fireHoldT = 0.55;
        this.kick = Math.min(2.1, this.kick + 1.65 * kickMul);
        this.kickRot = Math.min(2.1, this.kickRot + 1.55 * kickMul);
        this.kickRoll = U.rand(-1, 1) * 0.85 * kickMul;
        this.flashT = 0.075;
        this.muzzle.visible = true;
        this.muzzle.material.rotation = Math.random() * 6.28;
        this.muzzle.scale.setScalar(U.rand(0.24, 0.38));
        this.muzzleLight.intensity = 3.0;
        /* 🎄 크리스마스 스킨 — 빨강·초록·금·눈색 불꽃이 매 발마다 번갈아 */
        if (this.awpSkin === 'xmas' && this.muzzle.material) {
          const fc = [0xff5a5a, 0x6ff09a, 0xffd465, 0xffffff][(Math.random() * 4) | 0];
          this.muzzle.material.color.setHex(fc);
          if (this.muzzleLight) this.muzzleLight.color.setHex(fc);
        }
        if (ammoLeft !== undefined) this.awpAmmo = ammoLeft;
        this.boltHold = (this.awpAmmo <= 0);   /* 마지막(5발째)이면 노리쇠를 열어 둔다 */
        /* 발사 반동을 먼저 느낀 뒤(약 0.25초) 오른손이 노리쇠로 올라간다 */
        this.boltDelay = 0.25;
        this.boltT = 0.0001;
        this.awpEjectPending = true;   /* 실제 배출은 노리쇠가 끝까지 당겨지는 순간(t≈0.30)에 */
        return;
      }
      if (this.weapon === 'snowball') {
        /* ❄️ 눈덩이 발사 — 당김대가 앞으로 튀고, 총구에 눈보라가 피어오른다 */
        this.fireHoldT = 0.32;
        this.kick = Math.min(1.5, this.kick + 0.52 * kickMul);
        this.kickRot = Math.min(1.5, this.kickRot + 0.46 * kickMul);
        this.kickRoll = U.rand(-1, 1) * 0.5 * kickMul;
        this.pullT = 0.0001;
        this.snowReloadBall = 0.34;
        if (this.snowBall) this.snowBall.visible = false;
        if (this.snowPuff) {
          this.snowPuff.visible = true;
          this.snowPuff.material.opacity = 0.9;
          this.snowPuff.material.rotation = Math.random() * 6.28;
          this.snowPuff.scale.setScalar(U.rand(0.17, 0.26));
        }
        this.snowPuffT = 0.11;
        return;
      }
      if (ammoLeft !== undefined) this.awpAmmo = ammoLeft;
      this.kick = Math.min(1.8, this.kick + 0.95 * kickMul);
      this.kickRot = Math.min(1.8, this.kickRot + 0.95 * kickMul);
      this.kickRoll = U.rand(-1, 1) * kickMul;
      this.flashT = 0.055;
      this.muzzle.visible = true;
      this.muzzle.material.rotation = Math.random() * 6.28;
      this.muzzle.scale.setScalar(U.rand(0.15, 0.26));
      this.muzzleLight.intensity = 2.2;
      /* 🎄 크리스마스 M4A1 — 빨강·초록·금·눈색 불꽃이 매 발마다 번갈아 */
      if (this.skin === 'xmas' && this.muzzle.material) {
        const fc = [0xff5a5a, 0x6ff09a, 0xffd465, 0xffffff][(Math.random() * 4) | 0];
        this.muzzle.material.color.setHex(fc);
        if (this.muzzleLight) this.muzzleLight.color.setHex(fc);
      }
      if (this.shells.length >= 20) {
        const old = this.shells.shift();
        this.scene.remove(old);
      }
      /* 탄피는 게임 세계 좌표로 떨어뜨린다 (game.js ejectShell) — 뷰모델 안에서는 만들지 않는다 */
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
      const sstep = (t) => { t = U.clamp(t, 0, 1); return t * t * (3 - 2 * t); };
      let rlX = 0, rlY = 0, rlZ = 0, rlRx = 0, rlRy = 0, rlRz = 0;
      let magY = 0, magZ = 0, magVis = true, boltIn = 0;
      let armX = this.handLRest.x, armY = this.handLRest.y, armZ = this.handLRest.z;
      let armRx = 0, armRy = 0, armRz = 0;

      if (this.reloadT >= 0) {
        this.reloadT += dt;
        const p = U.clamp(this.reloadT / this.reloadDur, 0, 1);

        // tilt gun so left receiver & bolt catch face the camera cleanly
        const tilt = Math.sin(Math.PI * Math.min(1, p / 0.94));
        rlX = -0.025 * tilt;
        rlY = -0.015 * tilt;
        rlRx = 0.16 * tilt;
        rlRy = 0.24 * tilt;
        rlRz = -0.36 * tilt;

        if (this.weapon === 'snowball') {
          /* ❄️ 스노우볼 건 장전 (최대 3발) —
             ①(0~28%)  왼손이 뒤 T 핸들로 가서 잡고 뒤로 '땡' 당긴다 (당김대가 몸통에 붙어 움직인다)
             ②(28~88%) 눈덩이를 한 번에 하나씩 3번 가져와 넣는다
                        박자마다: 손이 화면 밖 아래로 내려가 눈덩이를 챙기고 → 총구로 올라와 → 총구에 '톡' 밀어 넣는다
             ③(88~100%) 핸들이 앞으로 '착' 복귀하고 왼손은 앞 손잡이로 돌아온다 */
          const P1 = 0.28, P2 = 0.88, NLOAD = 3;
          rlX = -0.030 * tilt; rlY = 0.074 * tilt;
          rlRx = 0.06 * tilt; rlRy = 0.17 * tilt; rlRz = -0.17 * tilt;

          /* ①·②·③ 뒤 검은 당김대(T 핸들) */
          const pullRest = this.pullRest || 0.055, pullDist = this.pullDist || 0.070;
          let pullK;
          if (p < 0.09) pullK = 0;
          else if (p < P1) pullK = smooth((p - 0.09) / (P1 - 0.09));   // ① 잡아당김
          else if (p < P2) pullK = 1;                                 // ② 땡긴 채 유지
          else pullK = 1 - smooth((p - P2) / 0.06);                   // ③ 놓아서 앞으로 복귀
          if (this.pullGroup) this.pullGroup.position.z = pullRest + pullDist * pullK;

          /* 왼손 궤적 — 앞 손잡이 → 뒤 T 핸들(따라 당김) → (3번: 챙기기 → 총구 → 밀어 넣기) → 앞 손잡이 */
          const R = this.snowLHandRest || { x: -0.030, y: -0.070, z: -0.285 };
          const REST = [R.x, R.y, R.z, 0, 0, 0];
          const barZ = pullRest + 0.212;                       // T 바 기본 위치
          const H0 = [-0.048, -0.026, barZ - 0.034, 0.02, -0.26, -0.10];   // 핸들을 잡은 자세
          const H1 = [-0.048, -0.026, barZ - 0.034 + pullDist, 0.02, -0.30, -0.10]; // 땡긴 자세
          const FETCH = [-0.170, -0.318, -0.150, 0.30, 0.10, 0.26];       // 화면 밖 아래 — 눈덩이를 챙기는 자리
          const OUT = [-0.104, -0.092, -0.442, 0.14, 0.34, 0.42];         // 총구 앞 (눈덩이를 쥔 채)
          const IN = [-0.062, -0.050, -0.502, -0.02, 0.24, 0.30];         // 총구에 밀어 넣는 자세
          const PR = P1 + 0.06;                                // ② 시작 (핸들에서 첫 눈덩이를 챙기러)
          const bw = (P2 - PR) / NLOAD;                        // 눈덩이 한 개 박자
          const lerp6 = (A, B, k) => [U.lerp(A[0], B[0], k), U.lerp(A[1], B[1], k), U.lerp(A[2], B[2], k),
            U.lerp(A[3], B[3], k), U.lerp(A[4], B[4], k), U.lerp(A[5], B[5], k)];
          let ax, ay, az, arx, ary, arz;
          let handBall = -1;      // -1 = 빈 손, 0..1 = 눈덩이를 쥐고 넣는 위상
          let loaded = 0;         // 총구에 들어간 눈덩이 수
          if (p < 0.10) {                                      // ① 손을 앞 손잡이에서 뒤 핸들로
            const k = smooth(p / 0.10);
            const A = lerp6(REST, H0, k);
            ax = A[0]; ay = A[1]; az = A[2]; arx = A[3]; ary = A[4]; arz = A[5];
          } else if (p < PR) {                                 // ① 핸들을 잡고 뒤로 땡긴다
            const A = lerp6(H0, H1, pullK);
            ax = A[0]; ay = A[1]; az = A[2]; arx = A[3]; ary = A[4]; arz = A[5];
          } else if (p < P2) {                                 // ② 눈덩이 3개를 하나씩
            const beat = Math.min(NLOAD - 1, Math.floor((p - PR) / bw));
            const u = U.clamp((p - PR - beat * bw) / bw, 0, 1);
            const START = beat === 0 ? H1 : OUT;               // 첫 박자는 핸들에서 출발
            let A;
            if (u < 0.26) {                                     // ① 손을 내려 눈덩이를 챙긴다
              A = lerp6(START, FETCH, smooth(u / 0.26));
              handBall = -1;
            } else if (u < 0.56) {                              // ② 눈덩이를 챙겨 총구로 올라온다
              A = lerp6(FETCH, OUT, smooth((u - 0.26) / 0.30));
              handBall = 0;
            } else if (u < 0.80) {                              // ③ 총구에 톡 밀어 넣는다
              const k = smooth((u - 0.56) / 0.24);
              A = lerp6(OUT, IN, k);
              handBall = k;
            } else {                                            // ④ 빈 손을 빼며 다음 눈덩이를 챙기러
              A = lerp6(IN, OUT, smooth((u - 0.80) / 0.20));
              handBall = -1;
            }
            ax = A[0]; ay = A[1]; az = A[2]; arx = A[3]; ary = A[4]; arz = A[5];
            loaded = beat + (u >= 0.80 ? 1 : 0);
          } else {                                             // ③ 손을 앞 손잡이로 되돌린다
            const A = lerp6(OUT, REST, smooth((p - P2) / (1 - P2)));
            ax = A[0]; ay = A[1]; az = A[2]; arx = A[3]; ary = A[4]; arz = A[5];
            loaded = NLOAD;
          }
          if (this.snowLeftArm) {
            this.snowLeftArm.position.set(ax, ay, az);
            this.snowLeftArm.rotation.set(arx, ary, arz);
          }

          /* 눈덩이를 쥐는 동안만 손목을 돌려 손바닥이 눈덩이를 받치게 한다 */
          const gripK = p < 0.10 ? smooth(p / 0.10) : (p < P2 ? 1 : 1 - smooth((p - P2) / 0.10));
          if (this.snowHandL) this.snowHandL.rotation.set(0.5 * gripK, 0, 0.3 * gripK);

          /* 손에 든 눈덩이 — 챙겨 올라와서 총구에 들어가며 작아진다 (박자마다 하나씩) */
          if (this.snowHandBall) {
            if (handBall < 0) this.snowHandBall.visible = false;
            else {
              this.snowHandBall.visible = true;
              this.snowHandBall.scale.setScalar(1 - 0.62 * handBall);
            }
          }

          /* 총구 눈덩이 — 들어간 개수만큼 조금씩 차오르고, 3번째에 가득 찬다 */
          if (this.snowBall) {
            if (loaded <= 0) this.snowBall.visible = false;
            else {
              this.snowBall.visible = true;
              this.snowBall.scale.setScalar(0.55 + 0.15 * Math.min(NLOAD, loaded));
            }
          }
          this.snowReloadBall = 0;
          this.snowBallPop = 0;
        } else if (this.weapon === 'awp') {
          /* 🎯 에땁 장전 — 총을 살짝 기울여 탄창·노리쇠가 보이게 (동작은 awpUpdate) */
          rlX = -0.020 * tilt; rlY = 0.040 * tilt;
          rlRx = 0.10 * tilt; rlRy = 0.30 * tilt; rlRz = -0.39 * tilt;
        } else if (this.weapon === 'deagle') {
          /* 🔫 데저트 이글 장전 — 왼쪽 면(슬라이드 스톱 레버·탄창)이 보이도록 살짝 돌린다 */
          rlX = -0.016 * tilt;
          rlY = 0.034 * tilt;
          rlRx = 0.08 * tilt;
          rlRy = 0.58 * tilt;
          rlRz = -0.34 * tilt;
        } else if (this.weapon === 'ak47') {
          /* 🔫 AK-47 장전 — 탄창을 바꿀 때는 살짝만, 노리쇠를 당길 때(60%~86%)
             오른쪽 면이 위로 보이도록 총을 크게 돌린다 (동작은 akUpdate) */
          const bk = p < 0.58 ? 0 : (p < 0.68 ? sstep((p - 0.58) / 0.10) : (p < 0.86 ? 1 : 1 - sstep((p - 0.86) / 0.12)));
          rlX = -0.016 * tilt - 0.034 * bk;
          rlY = 0.026 * tilt + 0.048 * bk;
          rlZ = -0.012 * bk;
          rlRx = 0.06 * tilt + 0.10 * bk;
          rlRy = 0.18 * tilt + 0.12 * bk;
          rlRz = -0.16 * tilt + 0.52 * bk;
        } else if (p < 0.27) {
          // Stage 1: rigid left arm reaches mag, pulls old mag down & out (0.80s)
          const k = sstep(p / 0.27);
          const pull = sstep(Math.max(0, (p - 0.10) / 0.17));
          armX = U.lerp(this.handLRest.x, -0.016, k);
          armY = U.lerp(this.handLRest.y, -0.175 - pull * 0.20, k);
          armZ = U.lerp(this.handLRest.z, -0.27, k);
          armRy = -0.18 * k;
          magY = -pull * 0.28;
          magZ = -pull * 0.03;
          magVis = p < 0.25;
        } else if (p < 0.37) {
          // Stage 1.5: +0.30s beat reaching down for a fresh mag
          const f = Math.sin(((p - 0.27) / 0.10) * Math.PI);
          magVis = false;
          armX = -0.016 - f * 0.012;
          armY = -0.375 - f * 0.025;
          armZ = -0.27 + f * 0.015;
          armRy = -0.18;
        } else if (p < 0.68) {
          // Stage 2: bring fresh mag up & seat by p=0.55, then smooth natural beat (0.55->0.68) before bolt catch
          const k = sstep(Math.min(1, (p - 0.37) / 0.18));
          magVis = p > 0.39;
          const seat = 1 - k;
          const breath = p >= 0.55 ? Math.sin(((p - 0.55) / 0.13) * Math.PI) : 0;
          magY = -seat * 0.28;
          magZ = -seat * 0.03;
          armX = -0.016 - breath * 0.010;
          armY = -0.175 - seat * 0.20 - breath * 0.014;
          armZ = -0.27 + breath * 0.010;
          armRy = -0.18;
          if (p >= 0.52 && p < 0.59) { rlY += 0.012 * Math.sin(((p - 0.52) / 0.07) * Math.PI); }
        } else if (p < 0.85) {
          // Stage 3: snappy reach up to bolt catch (0.68->0.75) -> crisp slap (0.75->0.84)
          const snapOut = (t) => 1 - Math.pow(1 - U.clamp(t, 0, 1), 3);
          const reach = snapOut((p - 0.68) / 0.07);
          const slap = p >= 0.75 && p < 0.84 ? Math.sin(((p - 0.75) / 0.09) * Math.PI) : 0;
          armX = U.lerp(-0.016, -0.048, reach) + slap * 0.024;
          armY = U.lerp(-0.175, 0.004, reach);
          armZ = U.lerp(-0.27, -0.215, reach);
          armRy = U.lerp(-0.18, -0.12, reach);
          armRz = -0.15 * reach;
          boltIn = slap;
          rlRz += 0.085 * slap;
          rlZ += 0.018 * slap;
        } else {
          // Stage 4: smooth unhurried return to handguard (0.85->1.00)
          const k = sstep((p - 0.85) / 0.15);
          armX = U.lerp(-0.048, this.handLRest.x, k);
          armY = U.lerp(0.004, this.handLRest.y, k);
          armZ = U.lerp(-0.215, this.handLRest.z, k);
          armRy = -0.12 * (1 - k);
          armRz = -0.15 * (1 - k);
        }
        if (this.reloadT >= this.reloadDur) this.reloadT = -1;
      }

      /* ❄️ 당김대 · 새 눈덩이 · 총구 눈보라 — 스노우볼 건 전용 연출 */
      if (this.weapon === 'snowball') {
        if (this.pullT > 0 && this.reloadT < 0) {      // 장전 중에는 장전 연출이 당김대를 잡는다
          this.pullT += dt;
          const t = this.pullT;
          const pRest = this.pullRest || 0.055;
          let pz;
          if (t < 0.055) pz = U.lerp(pRest, pRest - 0.075, smooth(t / 0.055));   /* 발사와 함께 앞으로 '탁' */
          else if (t < 0.13) pz = pRest - 0.075;
          else if (t < 0.52) pz = U.lerp(pRest - 0.075, pRest, smooth((t - 0.13) / 0.39)); /* 다시 천천히 땡긴다 */
          else pz = pRest;
          if (this.pullGroup) this.pullGroup.position.z = pz;
          if (t > 0.54) this.pullT = 0;
        }
        if (this.snowReloadBall > 0) {
          this.snowReloadBall -= dt;
          /* 탄이 다 떨어졌으면(0 발) 총구에 눈덩이를 다시 보여주지 않는다 */
          if (this.snowReloadBall <= 0 && this.reloadT < 0) {
            if (this.snowAmmo > 0) {
              this.snowBall.visible = true;
              this.snowBall.scale.setScalar(0.55);
              this.snowBallPop = 0.18;
            }
          }
        }
        if (this.snowBallPop > 0) {
          this.snowBallPop -= dt;
          const k = 1 - Math.max(0, this.snowBallPop) / 0.18;
          this.snowBall.scale.setScalar(0.55 + 0.45 * k);
        }
        if (this.snowPuffT > 0) {
          this.snowPuffT -= dt;
          const k = Math.max(0, this.snowPuffT) / 0.11;
          this.snowPuff.material.opacity = k * 0.9;
          this.snowPuff.scale.multiplyScalar(1 + dt * 7);
          if (this.snowPuffT <= 0) this.snowPuff.visible = false;
        }
      }

      /* bob + sprint pose */
      if (this.fireHoldT > 0) this.fireHoldT = Math.max(0, this.fireHoldT - dt);
      const wantSprintPose = this.sprinting && this.reloadT < 0 && a < 0.1 && this.fireHoldT <= 0;
      this.sprintT = U.damp(this.sprintT, wantSprintPose ? 1 : 0, wantSprintPose ? 9 : 22, dt);
      const sp = this.sprintT;
      const bobAmp = (1 - a * 0.82) * this.moving;
      const bx = Math.sin(this.bobT) * 0.0085 * bobAmp;
      const by = Math.abs(Math.cos(this.bobT)) * 0.0075 * bobAmp;

      const p = this.poseHip;
      /* 몸 기울이기 — 총도 몸쪽으로 함께 기울인다 (정조준 중에는 최소화) */
      const ln = this.lean || 0;
      const leanK = (1 - a * 0.85);
      const x = U.lerp(p.x, this.adsPos.x, a) + bx + this.swayX * (1 - a * 0.7) + rlX - sp * 0.032 + ln * 0.075 * leanK;
      const y = U.lerp(p.y, this.adsPos.y, a) + by + this.swayY * (1 - a * 0.7) + rlY - sp * 0.042 + this.kick * 0.012 * (1 - a * 0.4) - Math.abs(ln) * 0.035 * leanK;
      const z = U.lerp(p.z, this.adsPos.z, a) + this.kick * 0.068 * (1 - a * 0.35) + rlZ + sp * 0.018;

      const AG = this.activeGun();
      /* 🔪 카람빗 — 휘두르기 / 역수 찌르기 궤적 */
      let mX = 0, mY = 0, mZ = 0, mRx = 0, mRy = 0, mRz = 0;
      if (this.weapon === 'karambit' && this.slash) {
        const S = this.slash;
        S.t += dt;
        if (S.t >= S.dur) this.slash = null;
        const q = U.clamp(S.t / S.dur, 0, 1);
        const ease = (t) => { t = U.clamp(t, 0, 1); return t * t * (3 - 2 * t); };
        if (S.kind === 'stab') {
          /* 역수 그립 찌르기 — 뒤로 뺐다가 화면 앞으로 곧게 밀어 넣고 돌아온다 */
          let k;
          if (q < 0.24) { k = ease(q / 0.24); mZ = 0.105 * k; mRx = -0.30 * k; mY = 0.030 * k; mRz = -0.10 * k; }
          else if (q < 0.46) { const u = ease((q - 0.24) / 0.22); mZ = 0.105 - 0.375 * u; mRx = -0.30 + 0.70 * u; mY = 0.030 - 0.070 * u; mRz = -0.10 + 0.16 * u; }
          else { const u = ease((q - 0.46) / 0.54); mZ = -0.270 * (1 - u); mRx = 0.40 * (1 - u); mY = -0.040 * (1 - u); mRz = 0.06 * (1 - u); }
        } else {
          /* 대각 베기 — 오른쪽 위로 들었다가 화면 왼쪽 아래로 사선으로 내려긋는다 */
          let k;
          if (q < 0.20) {
            k = ease(q / 0.20);
            mRz = 0.62 * k; mRx = 0.30 * k; mX = 0.055 * k; mY = 0.060 * k;
          } else if (q < 0.52) {
            const u = ease((q - 0.20) / 0.32);
            mRz = 0.62 - 1.75 * u; mRx = 0.30 - 0.95 * u; mRy = 1.05 * u;
            mX = 0.055 - 0.330 * u; mY = 0.060 - 0.185 * u; mZ = -0.075 * u;
          } else {
            const u = ease((q - 0.52) / 0.48);
            mRz = -1.13 * (1 - u); mRx = -0.65 * (1 - u); mRy = 1.05 * (1 - u);
            mX = -0.275 * (1 - u); mY = -0.125 * (1 - u); mZ = -0.075 * (1 - u);
          }
        }
      }
      if (AG) {
        /* 🎯 스코프를 보는 동안에는 총 몸체를 감춰 렌즈 안에 총이 보이지 않게 */
        if (this.weapon === 'awp') AG.visible = a < 0.55;
        AG.position.set(x + mX, y + mY, z + mZ);
        AG.rotation.set(
          U.lerp(p.rx, 0, a) + this.kickRot * 0.11 * (1 - a * 0.4) + this.swayY * 0.5 * (1 - a * 0.7) + rlRx - sp * 0.14 + mRx,
          U.lerp(p.ry, 0, a) + this.swayX * 0.6 * (1 - a * 0.7) + rlRy + sp * 0.36 + mRy,
          U.lerp(p.rz, 0, a) + this.kickRoll * 0.028 * (1 - a * 0.35) + rlRz + sp * 0.16 - ln * 0.16 * leanK + mRz
        );
      }

      /* magazine + bolt catch + rigid left arm follow (M4A1 전용) */
      if (this.weapon === 'm4a1') {
      if (this.magMesh) {
        this.magMesh.visible = magVis;
        this.magMesh.position.set(0, magY, magZ);
      }
      if (this.boltCatch) this.boltCatch.position.x = -0.028 + boltIn * 0.0045;
      if (this.leftArmGroup) {
        this.leftArmGroup.position.set(armX, armY, armZ);
        this.leftArmGroup.rotation.set(armRx, armRy, armRz);
      }
      if (this.fingersL) {
        // Extend fingers & rotate wrist 180° in sync with Stage 3->4 (0.58->0.74 turn, 0.74->0.84 press, 0.84->1.00 return)
        let flat = 0;
        if (this.reloadT >= 0) {
          const p = U.clamp(this.reloadT / this.reloadDur, 0, 1);
          if (p >= 0.68 && p < 0.75) {
            flat = sstep((p - 0.68) / 0.07);
          } else if (p >= 0.75 && p < 0.85) {
            flat = 1.0;
          } else if (p >= 0.85 && p < 0.98) {
            flat = 1.0 - sstep((p - 0.85) / 0.13);
          }
        }
        if (this.handL) {
          this.handL.rotation.z = 0;
          this.handL.rotation.y = Math.PI * flat;
        }
        for (let i = 0; i < this.fingersL.length; i++) {
          const fg = this.fingersL[i];
          if (fg.userData.prox) fg.userData.prox.rotation.z = U.lerp(-0.95, 0.05, flat);
          if (fg.userData.dist) fg.userData.dist.rotation.z = U.lerp(-0.85, 0.02, flat);
        }
      }
      }

      /* 🎯 에땁 — 노리쇠 사이클 · 장전 손놀림 · 탄창 · 🎄 크리스마스 연출 */
      if (this.weapon === 'awp') { this.awpUpdate(dt); this.awpXmasUpdate(dt); }
      /* 🔫 AK-47 — 탄창 교체 · 오른쪽을 위로 틸트하며 노리쇠 당겼다 놓기 */
      if (this.weapon === 'ak47') this.akUpdate(dt);
      /* 🔫 데저트 이글 — 슬라이드 블로우백 · 마지막 탄 잠금 · 빈/전술 장전 */
      if (this.weapon === 'deagle') this.deagleUpdate(dt);
      /* 🕷️ 웹 슈터 — 손가락 스냅 · 장치 섬광 */
      if (this.weapon === 'webshooter') this.webUpdate(dt);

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

    /* ============================================================
       🕷️ 웹 슈터 동작 — 발사 순간 손가락이 접힜다 펴지고, 장치에서 거미줄이 튄다
       ============================================================ */
    webUpdate(dt) {
      const T = this.webThwip || 0;
      let k = 0;
      if (T > 0) {
        this.webThwip = Math.max(0, T - dt);
        const p = 1 - this.webThwip / 0.22;
        k = Math.sin(Math.min(1, Math.max(0, p)) * Math.PI);
      }
      if (this.webIndex) this.webIndex.rotation.x = -0.62 * k;
      if (this.webPinky) this.webPinky.rotation.x = -0.52 * k;
      if (this.webHand) this.webHand.position.z = 0.004 + 0.048 * k;
      if (this.webLine) {
        if (k > 0.02) {
          this.webLine.visible = true;
          this.webLine.scale.y = 0.55 + 0.75 * k;
          this.webLine.position.z = -0.270 - 0.09 * k;
        } else {
          this.webLine.visible = false;
          this.webLine.position.z = -0.270;
        }
      }
    }

    /* ============================================================
       🎯 에땁 전용 동작 — 노리쇠 사이클 · 5발째 열린 노리쇠 · 장전 손놀림
       ============================================================ */
    awpUpdate(dt) {
      const sm = (t) => { t = t < 0 ? 0 : t > 1 ? 1 : t; return t * t * (3 - 2 * t); };
      const restL = this.awpRestL || { x: -0.020, y: -0.028, z: -0.300 };
      const restR = this.awpRestR || { x: 0.016, y: -0.140, z: 0.040 };
      let rot = this.boltOpen ? 1.45 : 0, pull = this.boltOpen ? 0.105 : 0, boltK = 0, magVis = true, magY = 0;
      let lx = restL.x, ly = restL.y, lz = restL.z, lrx = 0, lry = 0, lrz = 0;

      if (this.reloadT >= 0) {
        const p = U.clamp(this.reloadT / this.reloadDur, 0, 1);

        /* ---- 오른손 · 노리쇠 ----
           ⓪ 열려 있지 않으면 장전 시작에 올려서 끝까지 당긴다 (탄이 남아 있었으면 탄피 한 발 배출)
           ① 탄창을 빼기 전에 노리쇠를 먼저 끝까지 당겨 둔다 (당김 소리)
           ② 탄창을 바꾸는 동안에는 당긴 채로 둔다
           ③ 새 탄창이 물린 뒤에 앞으로 밀고 아래로 내린다 (미는 소리) */
        if (this.awpPullAtReload && !this.awpPullDone) {
          /* ⓪ 0~20% — 노리쇠를 올려 '끝까지' 당긴다. 당기는 동안 왼손은 앞 손잡이에 그대로 붙어 있다 */
          if (p < 0.07) { rot = 1.45 * sm(p / 0.07); pull = 0; boltK = sm(Math.min(1, p / 0.05)); }
          else if (p < 0.20) { rot = 1.45; pull = 0.105 * sm((p - 0.07) / 0.13); boltK = 1; }
          else { rot = 1.45; pull = 0.105; boltK = 1; }
          if (p >= 0.20) {
            this.awpPullDone = true;
            this.boltOpen = 1;
            /* 노리쇠를 미는(0.86)·잠그는(0.94) 순간을 소리에 알려 준다 */
            if (this.onAwpBoltPull) this.onAwpBoltPull(!!this.awpEjectAtPull, {
              push: (0.86 - p) * this.reloadDur,
              lock: (0.94 - p) * this.reloadDur
            });
          }
        } else if (this.boltOpen) {
          /* ① 20%~86% — 노리쇠는 당긴 채로 고정. 탄창 교체는 이 사이에만 일어난다 */
          rot = 1.45; pull = 0.105;
          if (p >= 0.86) {
            /* ② 새 탄창이 끝까지 물린 뒤에만 앞으로 밀고 잠근다 */
            if (!this.awpPullAtReload && !this.awpCloseDone) {
              this.awpCloseDone = true;
              if (this.onAwpBoltPull) this.onAwpBoltPull(false, { noDraw: true, push: 0, lock: (0.94 - p) * this.reloadDur });
            }
            const k = sm((p - 0.86) / 0.08);
            rot = 1.45 * (1 - k);
            pull = 0.105 * (1 - k);
            boltK = 0.55 + 0.45 * k;
            if (p >= 0.94) this.boltOpen = 0;
          }
        }

        /* ---- 왼손 · 탄창 교체 — 노리쇠가 완전히 당겨진 뒤(24%)에야 움직이기 시작한다 ----
           (예전에는 0%부터 손이 탄창으로 내려가 노리쇠 당김과 겹쳐 보였다) */
        if (p < 0.24) {
          /* 오른손이 노리쇠를 당기는 동안 왼손은 앞 손잡이를 쥐고 기다린다 */
          lx = restL.x; ly = restL.y; lz = restL.z; lry = -0.10;
          magVis = true;
        } else if (p < 0.34) {
          /* 왼손이 앞 손잡이 → 탄창으로 내려간다 (노리쇠는 이미 끝까지 당겨져 있다) */
          const k = sm((p - 0.24) / 0.10);
          lx = U.lerp(restL.x, -0.020, k); ly = U.lerp(restL.y, -0.090, k); lz = U.lerp(restL.z, -0.108, k);
          lry = U.lerp(-0.10, 0.10, k);
          magVis = true;
        } else if (p < 0.46) {
          /* ① 빈 탄창을 뽑아 내린다 */
          const k = sm((p - 0.34) / 0.12);
          lx = -0.020; ly = -0.090 - 0.075 * k; lz = -0.108; lry = 0.10;
          magY = -0.26 * k;
          magVis = p < 0.455;
        } else if (p < 0.54) {
          /* ② 새 탄창을 가지러 손이 아래로 */
          const k = sm((p - 0.46) / 0.08);
          lx = U.lerp(-0.020, -0.080, k); ly = U.lerp(-0.165, -0.345, k); lz = -0.108;
          lry = 0.14; magVis = false;
        } else if (p < 0.72) {
          /* ③ 새 탄창을 올려 끼운다 — 매그웰에 맞춰 곧게 밀어 올려 끝까지 물린다 */
          const k = sm((p - 0.54) / 0.18);
          const bump = p > 0.665 ? Math.sin(((p - 0.665) / 0.05) * Math.PI) : 0;
          lx = U.lerp(-0.080, -0.020, k); ly = U.lerp(-0.345, -0.090, k) - bump * 0.010; lz = -0.108;
          lry = U.lerp(0.14, 0.10, k);
          magVis = p > 0.56;
          magY = magVis ? -0.26 * (1 - k) : 0;
        } else if (p < 0.84) {
          /* ④ 탄창이 물린 채 왼손이 앞 손잡이로 돌아온다 (오른손은 아직 노리쇠를 잡고 있다) */
          const kb = sm((p - 0.72) / 0.12);
          lx = U.lerp(-0.020, restL.x, kb); ly = U.lerp(-0.090, restL.y, kb); lz = U.lerp(-0.108, restL.z, kb);
          lry = U.lerp(0.10, -0.10, kb);
          magVis = true; magY = 0;
        } else {
          /* 손이 제자리로 */
          magVis = true; magY = 0;
        }
      } else if (this.boltT >= 0) {
        /* 사격 직후 노리쇠 — 올린다 → 뒤로 땅긴다 → 앞으로 민다 → 내린다 */
        this.boltT += dt;
        const t = this.boltT - (this.boltDelay || 0);
        /* 🎯 노리쇠가 끝까지 당겨진 순간(아직 뒤에 머무는 t=0.30)에 .338 탄피가 튀어나온다 */
        if (t >= 0.30 && this.awpEjectPending) {
          this.awpEjectPending = false;
          /* 사격 뒤 사이클 — 앞으로 미는 0.37 · 잠그는 0.60 박자에 소리를 맞춘다 */
          if (this.onAwpBoltPull) this.onAwpBoltPull(true, { push: 0.37 - t, lock: 0.60 - t, hold: !!this.boltHold });
        }
        if (t < 0) { /* 반동 여운 — 노리쇠는 그대로 두고 오른손도 그립에 둔다 */ }
        else if (t < 0.10) { rot = 1.45 * sm(t / 0.10); boltK = sm(t / 0.07); }
        else if (t < 0.30) { rot = 1.45; pull = 0.105 * sm((t - 0.10) / 0.18); boltK = 1; }
        else if (t < 0.37) { rot = 1.45; pull = 0.105; boltK = 1; }
        else if (!this.boltHold) {
          if (t < 0.53) { rot = 1.45; pull = 0.105 * (1 - sm((t - 0.37) / 0.16)); boltK = 1; }
          else if (t < 0.64) { const k = sm((t - 0.53) / 0.11); rot = 1.45 * (1 - k); boltK = 1 - k; }
          else { this.boltT = -1; rot = 0; pull = 0; boltK = 0; }
        } else {
          /* 🔥 5발째 — 노리쇠를 당긴 채 열어 둔다 */
          rot = 1.45; pull = 0.105; boltK = 1;
          this.boltT = -1; this.boltOpen = 1;
        }
      } else if (this.boltOpen) {
        rot = 1.45; pull = 0.105;
      }

      if (this.awpBolt) {
        this.awpBolt.rotation.z = rot;
        this.awpBolt.position.set(0.024 + pull * 0.04, 0.018, -0.060 + pull);
      }
      if (this.awpMag) {
        this.awpMag.visible = magVis;
        this.awpMag.position.y = magY;
      }
      if (this.awpLeftArm) {
        const ar = this.awpArmRot || { rx: 0.45, ry: -0.45 };
        this.awpLeftArm.position.set(lx, ly, lz);
        this.awpLeftArm.rotation.set(ar.rx + lrx, ar.ry + lry, lrz);
        /* 손목은 팔 회전을 되돌려 손바닥이 항상 포어엔드를 감싼 자세를 유지한다 */
        if (this.awpHandL) this.awpHandL.quaternion.copy(this.awpLeftArm.quaternion).invert();
      }
      if (this.awpRightArm) {
        /* 오른손이 노리쇠 손잡이로 올라가 잡는다 */
        const bx = 0.090 + pull * 0.10, by = 0.026 + rot * 0.060, bz = 0.062 + pull;
        const k = boltK;
        this.awpRightArm.position.set(U.lerp(restR.x, bx, k), U.lerp(restR.y, by, k), U.lerp(restR.z, bz, k));
        this.awpRightArm.rotation.set(-0.55 * k, 0, -0.60 * k);
      }
    }

    /* ============================================================
       🔫 AK-47 전용 동작 — 탄창 빼기 → 새 탄창 끼우기 →
       오른쪽 면이 위로 보이게 틸트 · 노리쇠 당겼다 놓기 → 복귀
       ============================================================ */
    akUpdate(dt) {
      const sm = (t) => { t = t < 0 ? 0 : t > 1 ? 1 : t; return t * t * (3 - 2 * t); };
      const restL = this.akRestL || { x: -0.024, y: -0.030, z: -0.300 };
      const restR = this.akRestR || { x: 0.012, y: -0.134, z: 0.030 };
      const base = this.akArmRot || { rx: 0.45, ry: -0.45 };
      const CHARGE_REST = 0.018;
      let magVis = true, magY = 0, chargeZ = CHARGE_REST;
      let lx = restL.x, ly = restL.y, lz = restL.z, lry = 0;
      let rk = 0, rPitch = 0, rYaw = 0, rRoll = 0;

      if (this.reloadT >= 0) {
        const p = U.clamp(this.reloadT / this.reloadDur, 0, 1);

        /* ---- 왼손 : 탄창 ---- */
        if (p < 0.10) {
          /* 손이 앞 손잡이 → 탄창 */
          const k = sm(p / 0.10);
          lx = U.lerp(restL.x, -0.018, k); ly = U.lerp(restL.y, -0.062, k); lz = U.lerp(restL.z, -0.100, k);
          lry = 0.10 * k;
        } else if (p < 0.22) {
          /* ① 빈 탄창을 뽑아 내린다 */
          const k = sm((p - 0.10) / 0.12);
          lx = -0.018; ly = -0.062 - 0.078 * k; lz = -0.100; lry = 0.10;
          magY = -0.26 * k; magVis = p < 0.215;
        } else if (p < 0.32) {
          /* ② 새 탄창을 가지러 손이 아래로 */
          const k = sm((p - 0.22) / 0.10);
          lx = U.lerp(-0.018, -0.086, k); ly = U.lerp(-0.140, -0.330, k); lz = -0.100; lry = 0.14;
          magVis = false;
        } else if (p < 0.58) {
          /* ③ 새 탄창을 올려 매그웰에 곧게 밀어 넣는다 */
          const k = sm((p - 0.32) / 0.26);
          const bump = p > 0.535 ? Math.sin(((p - 0.535) / 0.045) * Math.PI) : 0;
          lx = U.lerp(-0.086, -0.018, k); ly = U.lerp(-0.330, -0.062, k) - bump * 0.012; lz = -0.100;
          lry = U.lerp(0.14, 0.10, k);
          magVis = p > 0.345;
          magY = magVis ? -0.26 * (1 - k) : 0;
        } else if (p < 0.90) {
          /* ④ 탄창을 잡아 준 채 자세 유지 */
          lx = -0.018; ly = -0.062; lz = -0.100; lry = 0.10;
          magVis = true; magY = 0;
        } else {
          /* 손이 앞 손잡이로 */
          const k = sm((p - 0.90) / 0.10);
          lx = U.lerp(-0.018, restL.x, k); ly = U.lerp(-0.062, restL.y, k); lz = U.lerp(-0.100, restL.z, k);
          lry = 0.10 * (1 - k);
        }

        /* ---- 오른손 : 노리쇠 손잡이로 올라가 뒤로 당겼다가 놓는다 ---- */
        if (p < 0.50) rk = 0;
        else if (p < 0.63) rk = sm((p - 0.50) / 0.13);
        else if (p < 0.86) rk = 1;
        else rk = 1 - sm((p - 0.86) / 0.12);
        let pullK = 0;
        if (p < 0.66) pullK = 0;
        else if (p < 0.74) pullK = sm((p - 0.66) / 0.08);
        else if (p < 0.79) pullK = 1;
        else if (p < 0.84) pullK = 1 - sm((p - 0.79) / 0.05);
        chargeZ = CHARGE_REST + 0.058 * pullK;
        rPitch = -0.80 * rk; rYaw = 0.18 * rk; rRoll = -0.92 * rk;
        /* 소리 박자 — 끝까지 당긴 순간 / 놓아서 앞으로 튀는 순간 (한 번씩만) */
        if (p >= 0.735 && !this._akPullSnd) { this._akPullSnd = true; if (this.onAkBolt) this.onAkBolt('pull'); }
        if (p >= 0.845 && !this._akRelSnd) { this._akRelSnd = true; if (this.onAkBolt) this.onAkBolt('release'); }
      } else {
        this._akPullSnd = false; this._akRelSnd = false;
      }

      if (this.akMag) {
        this.akMag.visible = magVis;
        this.akMag.position.y = magY;
      }
      if (this.akCharge) this.akCharge.position.z = chargeZ;
      if (this.akLeftArm) {
        this.akLeftArm.position.set(lx, ly, lz);
        this.akLeftArm.rotation.set(base.rx, base.ry + lry, 0);
        if (this.akHandL) this.akHandL.quaternion.copy(this.akLeftArm.quaternion).invert();
      }
      if (this.akRightArm) {
        const hx = 0.058, hy = 0.030, hz = 0.020 + (chargeZ - CHARGE_REST);
        this.akRightArm.position.set(
          U.lerp(restR.x, hx, rk), U.lerp(restR.y, hy, rk), U.lerp(restR.z, hz, rk)
        );
        this.akRightArm.rotation.set(rPitch, rYaw, rRoll);
      }
    }

    /* ============================================================
       🔫 데저트 이글 전용 동작
       · 사격 블로우백 : 매 발마다 슬라이드가 뒤로 튀었다가 앞으로 돌아온다
       · 마지막 탄      : 슬라이드가 뒤로 간 채 걸린다 (deagleLocked = true)
       · 빈 탄창 장전   : 빈 탄창 빼기 → 새 탄창 끼우기 → 왼쪽 엄지로 슬라이드 스톱 레버를
                          아래로 눌러 슬라이드를 앞으로 튀긴다
       · 전술 장전      : 탄이 남아 있으면 탄창만 교체하고 슬라이드는 건드리지 않는다
       ============================================================ */
    deagleUpdate(dt) {
      const sm = (t) => { t = t < 0 ? 0 : t > 1 ? 1 : t; return t * t * (3 - 2 * t); };
      const restL = this.deagleRestL || { x: -0.030, y: -0.104, z: 0.030 };
      const base = this.deagleArmRot || { rx: 0.62, ry: -0.80 };
      let slide = this.deagleLocked ? 1 : 0;
      let hammer = 1;
      let magVis = true, magDrop = 0, lever = 0;
      let lx = restL.x, ly = restL.y, lz = restL.z, lrx = 0, lry = 0, lrz = 0;

      if (this.reloadT >= 0) {
        const p = U.clamp(this.reloadT / this.reloadDur, 0, 1);
        const empty = !!this.deagleEmpty;
        /* 왼손 위치 (탄창 · 레버) */
        const MAG = { x: -0.014, y: -0.150, z: 0.036 };      /* 탄창 바닥을 잡는 자리 */
        const DOWN = { x: -0.070, y: -0.400, z: 0.060 };     /* 화면 아래 — 새 탄창을 챙기는 자리 */
        const LEV = { x: -0.048, y: -0.014, z: -0.030 };     /* 슬라이드 스톱 레버 */
        const T1 = empty ? 0.08 : 0.10;     /* 손이 탄창으로 */
        const T2 = empty ? 0.22 : 0.26;     /* 빈 탄창 배출 완료 */
        const T3 = empty ? 0.34 : 0.40;     /* 새 탄창 챙김 */
        const T4 = empty ? 0.56 : 0.66;     /* 새 탄창 끼움 완료 */
        const T5 = 0.70, T6 = 0.79;         /* (빈 장전) 레버 누름 · 슬라이드 복귀 */

        if (p < T1) {                        /* ① 지지 그립 → 탄창 */
          const k = sm(p / T1);
          lx = U.lerp(restL.x, MAG.x, k); ly = U.lerp(restL.y, MAG.y, k); lz = U.lerp(restL.z, MAG.z, k);
          lry = -0.25 * k; lrx = -0.10 * k;
        } else if (p < T2) {                 /* ② 탄창을 뽑아 내린다 */
          const k = sm((p - T1) / (T2 - T1));
          lx = MAG.x; ly = MAG.y - 0.105 * k; lz = MAG.z;
          lry = -0.25; lrx = -0.10;
          magDrop = k; magVis = p < T2 - 0.012;
        } else if (p < T3) {                 /* ③ 새 탄창을 챙기러 손이 아래로 */
          const k = sm((p - T2) / (T3 - T2));
          lx = U.lerp(MAG.x, DOWN.x, k); ly = U.lerp(MAG.y - 0.105, DOWN.y, k); lz = U.lerp(MAG.z, DOWN.z, k);
          lry = -0.35 * k; lrx = -0.18 * k;
          magDrop = 1; magVis = false;
        } else if (p < T4) {                 /* ④ 새 탄창을 올려 끼운다 */
          const k = sm((p - T3) / (T4 - T3));
          const bump = p > T4 - 0.035 ? Math.sin(((p - (T4 - 0.035)) / 0.035) * Math.PI) : 0;
          lx = U.lerp(DOWN.x, MAG.x, k); ly = U.lerp(DOWN.y, MAG.y, k) - bump * 0.012; lz = U.lerp(DOWN.z, MAG.z, k);
          lry = U.lerp(-0.35, -0.25, k); lrx = U.lerp(-0.18, -0.10, k);
          magDrop = 1 - k; magVis = p > T3 + 0.015;
        } else if (empty && p < T5) {        /* ⑤ (빈 장전) 왼쪽 엄지가 슬라이드 스톱 레버로 */
          const k = sm((p - T4) / (T5 - T4));
          lx = U.lerp(MAG.x, LEV.x, k); ly = U.lerp(MAG.y, LEV.y, k); lz = U.lerp(MAG.z, LEV.z, k);
          lry = U.lerp(-0.25, -0.05, k); lrx = U.lerp(-0.10, 0.05, k);
          lrz = 0.55 * k;                    /* 소매가 총 왼쪽을 가리지 않게 아래로 */
          magDrop = 0; magVis = true;
        } else if (empty && p < T6) {        /* ⑥ 레버를 아래로 누른다 → 슬라이드가 앞으로 튄다 */
          const k = sm((p - T5) / (T6 - T5));
          lever = Math.min(1, k * 1.6);
          const rel = sm((p - (T5 + 0.012)) / 0.045);
          slide = 1 - rel;
          hammer = 0.55 + 0.45 * rel;
          lx = LEV.x; ly = LEV.y + 0.008 * k; lz = LEV.z;
          lry = -0.05; lrx = 0.05; lrz = 0.60;
          magDrop = 0; magVis = true;
          if (rel >= 0.999) this.deagleLocked = false;
        } else {                              /* ⑦ 손이 지지 그립으로 돌아온다 */
          const from = empty ? LEV : MAG;
          const k0 = empty ? T6 : T4;
          const k = sm((p - k0) / (1 - k0));
          lx = U.lerp(from.x, restL.x, k); ly = U.lerp(from.y, restL.y, k); lz = U.lerp(from.z, restL.z, k);
          lry = U.lerp(0, 0, k); lrx = U.lerp(0, 0, k);
          magDrop = 0; magVis = true;
          lever = empty ? Math.max(0, 1 - sm((p - k0) / 0.18)) : 0;
          slide = empty ? 0 : (this.deagleLocked ? 1 : 0);
          hammer = 1;
          if (empty) this.deagleLocked = false;
        }
      } else {
        /* ---- 사격 블로우백 ---- */
        if (this.deagleBlowT >= 0) {
          this.deagleBlowT += dt;
          const t = this.deagleBlowT;
          if (this.deagleLocked) {
            /* 마지막 탄 — 뒤로 끝까지 가서 그대로 걸린다 */
            slide = sm(Math.min(1, t / 0.045));
            hammer = 1;
          } else {
            if (t < 0.040) slide = t / 0.040;
            else if (t < 0.140) slide = 1 - (t - 0.040) / 0.100;
            else { slide = 0; this.deagleBlowT = -1; }
            hammer = Math.min(1, t / 0.028);
          }
        } else {
          slide = this.deagleLocked ? 1 : 0;
          hammer = 1;
        }
      }

      this.deagleSlideP = slide;
      this.deagleHammer = hammer;
      if (this.deagleSlide) this.deagleSlide.position.z = 0.030 * slide;
      if (this.deagleHammerG) this.deagleHammerG.rotation.x = 0.60 * hammer;
      if (this.deagleMag) {
        this.deagleMag.visible = magVis;
        this.deagleMag.position.y = -0.115 * magDrop;
      }
      if (this.deagleLever) this.deagleLever.rotation.x = 0.52 * lever;
      if (this.deagleLeftArm) {
        this.deagleLeftArm.position.set(lx, ly, lz);
        this.deagleLeftArm.rotation.set(base.rx + lrx, base.ry + lry, 0);
        if (this.deagleHandL) this.deagleHandL.quaternion.copy(this.deagleLeftArm.quaternion).invert();
      }
    }

    /* ============================================================
       🔪 카람빗 근접 공격 연출 — 'slash' 대각 베기 / 'stab' 역수 찌르기
       (궤적은 update 에서 총 그룹에 더해 그린다)
       ============================================================ */
    melee(kind) {
      const stab = kind === 'stab';
      this.slash = { t: 0, dur: stab ? 0.34 : 0.36, kind: stab ? 'stab' : 'slash' };
      this.fireHoldT = 0.30;
      return this.slash;
    }

    dotScreen(w, h) {
      this.scene.updateMatrixWorld(true);
      const v = new THREE.Vector3();
      this.dot.getWorldPosition(v);
      v.project(this.camera);
      return { x: (v.x * 0.5 + 0.5) * w, y: (-v.y * 0.5 + 0.5) * h, ndc: [v.x, v.y, v.z] };
    }

    muzzleNDC() {
      this.scene.updateMatrixWorld(true);
      const v = new THREE.Vector3();
      this.muzzle.getWorldPosition(v);
      v.project(this.camera);
      return { x: v.x, y: v.y };
    }
  }

  LSF.ViewModel = ViewModel;
  LSF.SIGHT = { y: SIGHT_Y, z: SIGHT_Z };
  /* 🎨 M4A1 카모 스킨 — 게임 쪽(로비 총·상점·인벤토리)에서도 같은 재질을 쓴다 */
  LSF.CAMO_SKINS = CAMO_SKINS;
  LSF.camoTexture = camoTexture;
  LSF.camoMaterial = camoMaterial;
})();
