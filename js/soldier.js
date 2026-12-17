/* ============================================================
   soldier.js — 3D 관절 SWAT 병사 (적 / 원격 플레이어 공용)
   ============================================================ */
(function () {
  const U = LSF.U;

  const TEAM = {
    red: { cloth: 0x414a52, vest: 0x6d6450, accent: 0xe0453a, visor: 0xff5a4a },
    blue: { cloth: 0x3d4b58, vest: 0x4c5a66, accent: 0x3aa6e0, visor: 0x66d0ff },
    green: { cloth: 0x45543f, vest: 0x5a6550, accent: 0x8fbf5a, visor: 0xa8e060 },
    boss: { cloth: 0x241634, vest: 0x3b1f54, accent: 0xf59e0b, visor: 0xff1e1e }
  };

  function boxM(w, h, d, mat) {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    return m;
  }
  function cylM(rt, rb, h, seg, mat) {
    return new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, h, seg), mat);
  }

  function nameSprite(text, color, outline, pill) {
    const c = document.createElement('canvas');
    c.width = 512; c.height = 128;
    const g = c.getContext('2d');
    g.font = 'bold 62px ui-monospace, Menlo, Consolas, monospace';
    g.textAlign = 'center'; g.textBaseline = 'middle';
    if (pill) {
      /* ☀️ 밝은 하늘용 — 글자 뒤에 어두운 알약 배경 */
      const tw = Math.min(496, g.measureText(text).width + 52);
      const pw = tw, ph = 92, px = 256 - pw / 2, py = 64 - ph / 2;
      g.beginPath();
      if (g.roundRect) g.roundRect(px, py, pw, ph, ph / 2);
      else g.rect(px, py, pw, ph);
      g.fillStyle = pill; g.fill();
    } else {
      g.lineWidth = 10; g.strokeStyle = outline || 'rgba(0,0,0,.85)';
      g.strokeText(text, 256, 64);
    }
    g.fillStyle = color || '#e8edf3';
    g.fillText(text, 256, 64);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, transparent: true, depthTest: false, depthWrite: false }));
    s.scale.set(1.5, 0.375, 1);
    return s;
  }

  class Soldier {
    constructor(team, skin) {
      const T = TEAM[team] || TEAM.red;
      this.team = team;
      this.skin = 'default';          // 'default' | 'santa' | 'websuit'
      this._dress = {};
      this._santa = null;
      this._web = null;
      this.dead = false;
      this.group = new THREE.Group();
      this.hitMeshes = [];
      this.muzzleT = 0;

      const cloth = U.flat(T.cloth);
      const vest = U.flat(T.vest);
      const dark = U.flat(0x14171a);
      const skinMat = U.flat(0xb08a6a);

      const root = this.group;

      /* hips */
      this.hips = new THREE.Group();
      this.hips.position.y = 0.92;
      root.add(this.hips);
      const pelvis = boxM(0.36, 0.24, 0.24, cloth);
      pelvis.position.y = 0.02; this.hips.add(pelvis);

      /* torso */
      this.torso = new THREE.Group();
      this.torso.position.y = 0.12;
      this.hips.add(this.torso);
      const chest = boxM(0.38, 0.52, 0.22, cloth);
      chest.position.y = 0.26; this.torso.add(chest);
      const v = boxM(0.42, 0.40, 0.26, vest);
      v.position.y = 0.30; this.torso.add(v);
      const pouch = boxM(0.28, 0.13, 0.09, U.flat(0x3a3a32));
      pouch.position.set(0, 0.19, 0.16); this.torso.add(pouch);
      const backPack = boxM(0.25, 0.28, 0.10, U.flat(0x3a3a32));
      backPack.position.set(0, 0.30, -0.16); this.torso.add(backPack);
      const shoulder = boxM(0.46, 0.11, 0.21, vest);
      shoulder.position.y = 0.50; this.torso.add(shoulder);
      const armband = boxM(0.08, 0.10, 0.23, U.flat(T.accent));
      armband.position.set(0.215, 0.44, 0); this.torso.add(armband);
      /* 기본 복장 부품 — 스킨을 갈아입을 때 색·표시를 바꾼다 */
      Object.assign(this._dress, { pelvis, chest, vest: v, pouch, pack: backPack, shoulder, armband });

      /* head + helmet + visor + mask */
      this.head = new THREE.Group();
      this.head.position.y = 0.62;
      this.torso.add(this.head);
      /* neck + collar — 목이 몸통(어깨판)까지 내려와 틈 없이 붙는다 */
      const collar = cylM(0.098, 0.108, 0.075, 10, vest);
      collar.position.y = 0.545; this.torso.add(collar);
      const neck = cylM(0.062, 0.088, 0.22, 10, skinMat);
      neck.position.y = -0.03; this.head.add(neck);
      this._dress.neck = neck;
      const skull = new THREE.Mesh(new THREE.SphereGeometry(0.115, 12, 10), skinMat);
      skull.position.y = 0.12; skull.scale.set(1, 1.12, 1.05); this.head.add(skull);
      const helmet = new THREE.Mesh(new THREE.SphereGeometry(0.138, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.62), dark);
      helmet.position.y = 0.145; this.head.add(helmet);
      const brim = cylM(0.142, 0.142, 0.03, 12, dark);
      brim.position.y = 0.135; this.head.add(brim);
      const goggle = boxM(0.20, 0.06, 0.06, U.flat(0x101418));
      goggle.position.set(0, 0.135, 0.10); this.head.add(goggle);
      const visor = boxM(0.155, 0.028, 0.02, new THREE.MeshBasicMaterial({ color: T.visor }));
      visor.position.set(0, 0.135, 0.128); this.head.add(visor);
      const mask = boxM(0.10, 0.075, 0.06, U.flat(0x22262a));
      mask.position.set(0, 0.05, 0.10); this.head.add(mask);
      Object.assign(this._dress, { collar, skull, helmet, brim, goggle, visor, mask });

      /* arms */
      const mkArm = (sign) => {
        const up = new THREE.Group();
        up.position.set(sign * 0.24, 0.44, 0);
        this.torso.add(up);
        const upper = boxM(0.12, 0.30, 0.13, cloth);
        upper.position.y = -0.15; up.add(upper);
        const elbow = new THREE.Group();
        elbow.position.y = -0.30; up.add(elbow);
        const fore = boxM(0.11, 0.28, 0.12, cloth);
        fore.position.y = -0.13; elbow.add(fore);
        const hand = boxM(0.10, 0.11, 0.12, dark);
        hand.position.y = -0.30; elbow.add(hand);
        return { up, elbow, upper, fore, hand };
      };
      this.armL = mkArm(-1);
      this.armR = mkArm(1);

      /* legs */
      const mkLeg = (sign) => {
        const hip = new THREE.Group();
        hip.position.set(sign * 0.12, 0, 0);
        this.hips.add(hip);
        const thigh = boxM(0.16, 0.40, 0.18, cloth);
        thigh.position.y = -0.20; hip.add(thigh);
        const knee = new THREE.Group();
        knee.position.y = -0.40; hip.add(knee);
        const shin = boxM(0.14, 0.38, 0.15, cloth);
        shin.position.y = -0.19; knee.add(shin);
        const boot = boxM(0.16, 0.13, 0.26, dark);
        boot.position.set(0, -0.42, 0.03); knee.add(boot);
        const pad = boxM(0.17, 0.10, 0.19, U.flat(0x3a3a32));
        pad.position.set(0, -0.04, 0.01); knee.add(pad);
        return { hip, knee, thigh, shin, boot, pad };
      };
      this.legL = mkLeg(-1);
      this.legR = mkLeg(1);
      this._dress.arms = [this.armL, this.armR];
      this._dress.legs = [this.legL, this.legR];

      /* rifle held in front */
      this.rifle = new THREE.Group();
      this.rifle.position.set(0.10, 0.36, 0.18);
      this.torso.add(this.rifle);
      const gunBody = boxM(0.05, 0.07, 0.34, U.flat(0x23262a));
      gunBody.position.z = 0.12; this.rifle.add(gunBody);
      const barrel = cylM(0.011, 0.011, 0.34, 6, U.flat(0x1b1e21));
      barrel.rotation.x = Math.PI / 2; barrel.position.z = 0.45; this.rifle.add(barrel);
      const mag = boxM(0.04, 0.13, 0.06, U.flat(0x2c3034));
      mag.position.set(0, -0.08, 0.10); mag.rotation.x = 0.2; this.rifle.add(mag);
      const stock = boxM(0.04, 0.06, 0.14, U.flat(0x23262a));
      stock.position.z = -0.10; this.rifle.add(stock);
      const sight = boxM(0.035, 0.045, 0.09, U.flat(0x14171a));
      sight.position.set(0, 0.055, 0.16); this.rifle.add(sight);

      /* muzzle flash */
      this.flash = new THREE.Sprite(new THREE.SpriteMaterial({
        map: U.tex.flash(), color: 0xffd28a, blending: THREE.AdditiveBlending,
        transparent: true, depthWrite: false
      }));
      this.flash.position.set(0, 0, 0.66);
      this.flash.scale.setScalar(0.5);
      this.flash.visible = false;
      this.rifle.add(this.flash);

      /* ❄️ 스노우볼 건 — 3인칭(로비·멀티 상대) 모델, 필요할 때만 보인다 */
      this.snowRifle = this.buildSnowRifle();
      this.snowRifle.visible = false;
      /* 🎯 AWP (에땁) — 볼트액션 저격총 3인칭 모델 */
      this.awpRifle = this.buildAwpRifle();
      this.awpRifle.visible = false;
      /* 🔫 AK-47 — 나무 개머리판·핸드가드 + 검정 강철 + 곡선 탄창 (3인칭) */
      this.akRifle = this.buildAkRifle();
      this.akRifle.position.set(0.10, 0.36, 0.18);
      this.akRifle.visible = false;
      this.torso.add(this.akRifle);
      /* 🔪 카람빗 — 오른손에 쥔 역수 그립 (3인칭) */
      this.knife = this.buildKarambitHand();
      this.knife.visible = false;
      this.armR.hand.add(this.knife);
      /* 🔫 데저트 이글 — 오른손에 쥔 크롬 권총 (3인칭) */
      this.deaglePistol = this.buildDeaglePistol();
      this.deaglePistol.visible = false;
      this.armR.hand.add(this.deaglePistol);
      this.gunKind = 'm4a1';

      /* 🎅 캐릭터 스킨 — 기본은 기존 SWAT 복장, 'santa'·'websuit'면 그 복장으로 갈아입는다 */
      if (skin === 'santa' || skin === 'websuit') this.setSkin(skin);

      /* soft ground shadow */
      this.shadow = new THREE.Mesh(new THREE.PlaneGeometry(1.05, 1.05),
        new THREE.MeshBasicMaterial({ map: U.tex.shadow(), transparent: true, depthWrite: false, opacity: 0.55 }));
      this.shadow.rotation.x = -Math.PI / 2;
      this.shadow.position.y = 0.015;
      root.add(this.shadow);

      /* name tag + hp bar */
      this.tag = nameSprite('PLAYER');
      this.tag.position.set(0, this.skin === 'santa' ? 2.36 : (this.skin === 'websuit' ? 2.66 : 2.12), 0);
      this.tag.visible = false;
      root.add(this.tag);

      const hbBg = new THREE.Sprite(new THREE.SpriteMaterial({ color: 0x101418, transparent: true, opacity: 0.8, depthTest: false }));
      hbBg.scale.set(0.72, 0.075, 1); hbBg.position.set(0, 1.98, 0); root.add(hbBg);
      this.hpW = 0.7;
      this.hpBar = new THREE.Sprite(new THREE.SpriteMaterial({ color: 0xff5a4a, transparent: true, depthTest: false }));
      this.hpBar.scale.set(this.hpW, 0.05, 1); this.hpBar.position.set(0, 1.98, 0.001); root.add(this.hpBar);
      this.hpBar.visible = false; hbBg.visible = false;
      this.hpBg = hbBg;

      /* invisible hit volume: closes the chest↔head gap so eye-level shots register */
      const hitBody = new THREE.Mesh(
        new THREE.BoxGeometry(0.54, 0.80, 0.38),
        new THREE.MeshBasicMaterial({ visible: false })
      );
      hitBody.position.set(0, 1.27, 0);
      hitBody.userData.part = 'body';
      root.add(hitBody);
      this.hitMeshes.push(hitBody);

      const hitHead = new THREE.Mesh(
        new THREE.SphereGeometry(0.155, 8, 6),
        new THREE.MeshBasicMaterial({ visible: false })
      );
      hitHead.position.set(0, 1.76, 0);
      hitHead.userData.part = 'head';
      root.add(hitHead);
      this.hitMeshes.push(hitHead);

      /* raycast tags */
      chest.userData.part = 'body'; v.userData.part = 'body';
      pelvis.userData.part = 'body';
      skull.userData.part = 'head'; helmet.userData.part = 'head'; goggle.userData.part = 'head';
      this.hitMeshes.push(chest, v, pelvis, skull, helmet);
      [this.armL, this.armR].forEach(a => a.up.traverse(o => { if (o.isMesh) { o.userData.part = 'limb'; this.hitMeshes.push(o); } }));
      [this.legL, this.legR].forEach(l => l.hip.traverse(o => { if (o.isMesh) { o.userData.part = 'limb'; this.hitMeshes.push(o); } }));
      root.traverse(o => { if (o.isMesh) { o.userData.soldier = this; o.frustumCulled = true; } });

      this.setAim(true);
      this.baseY = 0;
      this.phase = Math.random() * 10;
    }

    /* 3인칭 스노우볼 건 — 하얀 원통 + 검은 총구 테 + 총구 속 눈덩이 + 뒤 당김대 */
    buildSnowRifle() {
      const g = new THREE.Group();
      g.position.set(0.10, 0.34, 0.20);
      this.torso.add(g);
      const white = U.flat(0xf1f4f7);
      const whiteDk = U.flat(0xd3dce4);
      const black = U.flat(0x15181c);
      const black2 = U.flat(0x2a2f36);
      const ball = new THREE.MeshLambertMaterial({ color: 0xffffff, emissive: 0x333b45 });
      const add = (geo, mat, x, y, z) => {
        const m = new THREE.Mesh(geo, mat);
        m.position.set(x, y, z); g.add(m); return m;
      };
      /* 몸통 */
      const body = add(new THREE.CylinderGeometry(0.042, 0.044, 0.42, 14), white, 0, 0, 0.14);
      body.rotation.x = Math.PI / 2;
      add(new THREE.BoxGeometry(0.024, 0.016, 0.26), whiteDk, 0, -0.050, 0.15);
      /* 앞 검은 테 + 눈덩이 */
      const nose = add(new THREE.CylinderGeometry(0.040, 0.045, 0.045, 14), black, 0, 0, 0.36);
      nose.rotation.x = Math.PI / 2;
      const ring = add(new THREE.TorusGeometry(0.046, 0.010, 6, 16), black2, 0, 0, 0.378);
      const snowball = add(new THREE.SphereGeometry(0.060, 12, 10), ball, 0, 0, 0.415);
      snowball.scale.set(1, 1, 1.05);
      /* 옆 검은 레일 · 위 검은 덮개 */
      add(new THREE.BoxGeometry(0.012, 0.032, 0.20), black, 0.045, 0.002, 0.14);
      add(new THREE.BoxGeometry(0.012, 0.032, 0.16), black, -0.045, 0.002, 0.12);
      add(new THREE.BoxGeometry(0.024, 0.010, 0.10), black, 0, 0.043, -0.01);
      /* 손잡이 · 방아쇠울 */
      const grip = add(new THREE.BoxGeometry(0.038, 0.10, 0.05), white, 0, -0.075, -0.01);
      grip.rotation.x = 0.28;
      add(new THREE.BoxGeometry(0.042, 0.048, 0.016), black, 0, -0.105, -0.026).rotation.x = 0.28;
      add(new THREE.BoxGeometry(0.020, 0.007, 0.055), black, 0, -0.042, -0.045);
      /* 뒤 당김대 + T 핸들 */
      const rod = add(new THREE.CylinderGeometry(0.008, 0.008, 0.14, 8), black, 0, 0, -0.14);
      rod.rotation.x = Math.PI / 2;
      const bar = add(new THREE.CylinderGeometry(0.011, 0.011, 0.085, 8), black2, 0, 0, -0.205);
      bar.rotation.z = Math.PI / 2;
      add(new THREE.SphereGeometry(0.015, 6, 5), black2, 0.042, 0, -0.205);
      add(new THREE.SphereGeometry(0.015, 6, 5), black2, -0.042, 0, -0.205);
      return g;
    }

    /* ============================================================
       🎅 산타 캐릭터 스킨
       빨간 코트·바지 + 흰 털 단(깃·소매·밑단·바지 끝),
       어두운 갈색 벨트 + 금색 사각 버클, 갈색 부츠·장갑,
       흰 털 테두리 빨간 모자(삐죽 꺾인 끝 + 흰 방울), 덥수룩한 흰 수염·콧수염
       ============================================================ */
    buildSanta() {
      if (this._santa) return this._santa;
      const M = {
        coat: U.flat(0xc2262c), coatDk: U.flat(0x8f1a20),
        fur: U.flat(0xf7fafc), belt: U.flat(0x4a2c17),
        buckle: U.flat(0xf3c64c), buckleDk: U.flat(0x7a5210),
        leather: U.flat(0x7d4b29), mitten: U.flat(0x6a3d20),
        cheek: U.flat(0xdd8f80), eye: U.flat(0x2a2f35)
      };
      const SPH = new THREE.SphereGeometry(1, 12, 9);
      const torsoG = new THREE.Group();
      const headG = new THREE.Group();
      this.torso.add(torsoG);
      this.head.add(headG);
      const made = [];
      const put = (parent, geo, mat, x, y, z, s) => {
        const m = new THREE.Mesh(geo, mat);
        m.position.set(x, y, z);
        if (s) m.scale.set(s[0], s[1], s[2]);
        parent.add(m);
        m.userData.soldier = this;
        m.frustumCulled = true;
        made.push(m);
        return m;
      };
      const BOX = U.unitBox();

      /* ---- 몸통: 코트 밑단 · 흰 털 · 벨트 · 금 버클 · 앞 털 단 · 털 깃 ---- */
      put(torsoG, BOX, M.coat, 0, -0.05, 0, [0.41, 0.23, 0.255]);
      put(torsoG, BOX, M.fur, 0, -0.168, 0, [0.43, 0.075, 0.275]);
      put(torsoG, BOX, M.belt, 0, 0.125, 0, [0.415, 0.09, 0.262]);
      put(torsoG, BOX, M.buckle, 0, 0.125, 0.134, [0.115, 0.082, 0.024]);
      put(torsoG, BOX, M.buckleDk, 0, 0.125, 0.147, [0.056, 0.036, 0.012]);
      put(torsoG, BOX, M.fur, 0, 0.315, 0.117, [0.085, 0.365, 0.022]);
      /* 털 깃 — 목을 감싸는 폭신한 덩어리 */
      put(torsoG, SPH, M.fur, 0, 0.508, 0.015, [0.185, 0.066, 0.135]);

      /* ---- 팔: 소매 털 단 ---- */
      this._dress.arms.forEach((a) => {
        put(a.elbow, SPH, M.fur, 0, -0.245, 0, [0.082, 0.05, 0.082]);
      });
      /* ---- 다리: 바지 끝 털 단 ---- */
      this._dress.legs.forEach((l) => {
        put(l.knee, SPH, M.fur, 0, -0.35, 0, [0.088, 0.056, 0.09]);
      });

      /* ---- 얼굴: 흰 수염 · 콧수염 · 코 · 볼 · 눈 · 눈썹 ---- */
      put(headG, SPH, M.fur, 0, -0.045, 0.035, [0.130, 0.164, 0.103]);
      put(headG, SPH, M.fur, 0, -0.185, 0.02, [0.072, 0.094, 0.06]);
      put(headG, SPH, M.fur, -0.048, 0.058, 0.093, [0.062, 0.032, 0.036]);
      put(headG, SPH, M.fur, 0.048, 0.058, 0.093, [0.062, 0.032, 0.036]);
      put(headG, SPH, M.cheek, 0, 0.098, 0.112, [0.031, 0.030, 0.026]);
      put(headG, SPH, M.cheek, -0.077, 0.068, 0.076, [0.030, 0.027, 0.024]);
      put(headG, SPH, M.cheek, 0.077, 0.068, 0.076, [0.030, 0.027, 0.024]);
      put(headG, SPH, M.eye, -0.043, 0.145, 0.098, [0.0145, 0.0145, 0.012]);
      put(headG, SPH, M.eye, 0.043, 0.145, 0.098, [0.0145, 0.0145, 0.012]);
      put(headG, SPH, M.fur, -0.047, 0.173, 0.094, [0.042, 0.011, 0.014]);
      put(headG, SPH, M.fur, 0.047, 0.173, 0.094, [0.042, 0.011, 0.014]);

      /* ---- 모자: 흰 털 테 · 빨간 원뿔 · 옆으로 꺾인 끝 · 흰 방울 ---- */
      const brim = new THREE.Mesh(new THREE.TorusGeometry(0.132, 0.031, 8, 16), M.fur);
      brim.position.set(0, 0.207, 0);
      brim.rotation.x = Math.PI / 2;
      brim.userData.soldier = this;
      headG.add(brim); made.push(brim);
      const crown = put(headG, new THREE.ConeGeometry(0.129, 0.21, 12), M.coat, 0, 0.312, 0);
      crown.rotation.z = -0.10;
      const tip = put(headG, new THREE.ConeGeometry(0.062, 0.17, 10), M.coat, 0.100, 0.395, -0.02);
      tip.rotation.z = -2.0;                 /* 오른쪽으로 축 늘어진 끝 */
      put(headG, SPH, M.fur, 0.185, 0.360, -0.02, [0.055, 0.055, 0.055]);

      this._santa = { torsoG, headG, meshes: made };
      return this._santa;
    }

    /* ============================================================
       🕷️ WebSuit — 아이언 스파이더 슈트 (메탈릭 레드 + 다크 네이비 + 골드 트림)
       · 광택 있는 금속 재질(Phong 스펙큘러) + 골드 트림 은은한 발광
       · 눈은 밝은 하늘색 발광(기본재질 = 항상 빛남)
       · 등 뒤에서 위·옆으로 뻗은 황금 기계 거미 다리 4개 (관절 꺾임 포함)
       ============================================================ */
    buildWebSuit() {
      if (this._web) return this._web;
      const metal = (hex, emis, ei, shin) => new THREE.MeshPhongMaterial({
        color: hex, emissive: emis || 0x000000, emissiveIntensity: ei === undefined ? 0 : ei,
        specular: 0x464d55, shininess: shin === undefined ? 78 : shin
      });
      const M = {
        red: metal(0xb8121c, 0x2a0205, 0.55, 96),
        redDk: metal(0x7d0a12, 0x1a0103, 0.4, 70),
        navy: metal(0x1b2c4a, 0x04070f, 0.35, 62),
        navyDk: metal(0x121e33, 0x02040a, 0.3, 52),
        gold: metal(0xd8a72c, 0x6a4a05, 0.75, 120),
        goldDk: metal(0xa97c15, 0x4a3204, 0.6, 100),
        eye: new THREE.MeshBasicMaterial({ color: 0xe6f7ff }),
        eyeRim: new THREE.MeshBasicMaterial({ color: 0x9fd8ff })
      };
      const torsoG = new THREE.Group();
      const headG = new THREE.Group();
      const legsWrap = new THREE.Group();
      this.torso.add(torsoG);
      this.head.add(headG);
      this.torso.add(legsWrap);
      const made = [];
      const BOX = U.unitBox();
      const SPH = new THREE.SphereGeometry(1, 12, 10);
      const put = (parent, geo, mat, x, y, z, s, rx, ry, rz) => {
        const m = new THREE.Mesh(geo, mat);
        m.position.set(x, y, z);
        if (s) m.scale.set(s[0], s[1], s[2]);
        if (rx || ry || rz) m.rotation.set(rx || 0, ry || 0, rz || 0);
        parent.add(m);
        m.userData.soldier = this;
        m.frustumCulled = true;
        made.push(m);
        return m;
      };

      /* ---- 몸통 — 가슴은 레드 아머, 배·허리는 네이비, 가슴 금장 트림 ---- */
      put(torsoG, BOX, M.red, 0, 0.30, 0.008, [0.395, 0.315, 0.225]);
      put(torsoG, BOX, M.navy, 0, 0.075, 0.004, [0.375, 0.175, 0.215]);
      /* 가슴 한가운데 얕게 패인 선 (사진의 골드 라인) */
      put(torsoG, BOX, M.gold, 0, 0.245, 0.118, [0.012, 0.235, 0.008]);
      for (const s of [-1, 1]) {
        put(torsoG, BOX, M.gold, s * 0.075, 0.32, 0.115, [0.012, 0.16, 0.008], 0, 0, s * 0.42);
        put(torsoG, BOX, M.goldDk, s * 0.125, 0.40, 0.104, [0.115, 0.014, 0.010], 0, 0, s * 0.30);
      }
      /* 허리 금장 띠 + 옆 갈비 트림 */
      put(torsoG, BOX, M.gold, 0, 0.155, 0.004, [0.395, 0.028, 0.222]);
      put(torsoG, BOX, M.navyDk, 0, 0.02, 0.004, [0.365, 0.075, 0.205]);
      /* 가슴 골드 거미 문양 (다리 4쌍) */
      for (let i = 0; i < 4; i++) {
        const yy = 0.345 - i * 0.042;
        const sp = 0.030 + i * 0.008;
        for (const s of [-1, 1]) {
          put(torsoG, BOX, M.gold, s * sp, yy, 0.122, [0.062 - i * 0.006, 0.008, 0.005], 0, 0, s * (0.55 + i * 0.12));
        }
      }
      put(torsoG, SPH, M.gold, 0, 0.30, 0.124, [0.019, 0.026, 0.010]);

      /* ---- 팔 — 위팔 레드, 아래팔 레드 + 손목 금장 띠 ---- */
      this._dress.arms.forEach((a) => {
        put(a.upper, BOX, M.red, 0, 0.06, 0, [0.128, 0.30, 0.132]);
        put(a.fore, BOX, M.red, 0, 0.01, 0, [0.118, 0.28, 0.124]);
        put(a.elbow, BOX, M.gold, 0, -0.30, 0, [0.118, 0.020, 0.124]);
        put(a.elbow, BOX, M.navy, 0, -0.16, 0, [0.116, 0.03, 0.122]);
      });
      /* 어깨 금장 판 */
      for (const s of [-1, 1]) put(torsoG, BOX, M.gold, s * 0.205, 0.485, 0.045, [0.10, 0.030, 0.135], 0, 0, s * 0.16);

      /* ---- 다리 — 허벅지·정강이 네이비, 무릎·발끝 레드 + 금장 ---- */
      this._dress.legs.forEach((l) => {
        put(l.thigh, BOX, M.navy, 0, 0.02, 0, [0.165, 0.40, 0.185]);
        put(l.shin, BOX, M.navy, 0, 0.01, 0, [0.145, 0.38, 0.155]);
        put(l.knee, BOX, M.red, 0, -0.02, 0, [0.165, 0.10, 0.19]);
        put(l.knee, BOX, M.gold, 0, -0.09, 0.005, [0.150, 0.020, 0.162]);
        put(l.knee, BOX, M.red, 0, -0.42, 0.03, [0.165, 0.135, 0.265]);
        put(l.knee, BOX, M.goldDk, 0, -0.485, 0.03, [0.168, 0.022, 0.268]);
      });

      /* ---- 머리 — 레드 마스크 + 금장 거미줄 + 밝게 빛나는 하늘색 눈 ---- */
      put(headG, SPH, M.red, 0, 0.120, 0.006, [0.139, 0.158, 0.142]);
      put(headG, SPH, M.redDk, 0, 0.030, 0.020, [0.118, 0.095, 0.118]);
      /* 목까지 이어지는 마스크 칼라 (피부가 보이지 않게) */
      put(headG, new THREE.CylinderGeometry(0.098, 0.108, 0.150, 12), M.redDk, 0, -0.070, 0.010);
      /* 금장 눈 테두리 */
      for (const s of [-1, 1]) {
        put(headG, SPH, M.gold, s * 0.049, 0.145, 0.118, [0.050, 0.038, 0.012], 0, s * 0.25, s * -0.22);
        put(headG, SPH, M.eyeRim, s * 0.049, 0.145, 0.126, [0.040, 0.030, 0.010], 0, s * 0.25, s * -0.22);
        put(headG, SPH, M.eye, s * 0.049, 0.145, 0.130, [0.031, 0.023, 0.008], 0, s * 0.25, s * -0.22);
      }
      /* 이마·뺨의 금장 거미줄 선 */
      put(headG, BOX, M.gold, 0, 0.205, 0.100, [0.014, 0.075, 0.008], 0.35, 0, 0);
      for (const s of [-1, 1]) {
        put(headG, BOX, M.gold, s * 0.055, 0.215, 0.098, [0.075, 0.010, 0.007], 0, 0, s * 0.35);
        put(headG, BOX, M.gold, s * 0.082, 0.105, 0.080, [0.010, 0.090, 0.007], 0, 0, s * 0.18);
        put(headG, BOX, M.gold, s * 0.062, 0.055, 0.100, [0.060, 0.009, 0.007], 0, 0, s * -0.28);
      }
      /* 목 — 네이비 목받이 */
      put(torsoG, new THREE.CylinderGeometry(0.085, 0.098, 0.105, 10), M.navy, 0, 0.505, 0.008);
      put(torsoG, new THREE.CylinderGeometry(0.092, 0.100, 0.020, 10), M.gold, 0, 0.548, 0.008);

      /* ---- 등 뒤 황금 거미 다리 4개 ---- */
      const legParts = [];
      const Y = new THREE.Vector3(0, 1, 0);
      const buildLeg = (side, up, pts, radii) => {
        const base = pts[0];
        const g = new THREE.Group();
        g.position.set(base[0] * side, base[1], base[2]);
        legsWrap.add(g);
        g.userData.baseRot = { x: up ? -0.06 : 0.04, z: side * (up ? 0.16 : -0.10) };
        g.rotation.set(g.userData.baseRot.x, 0, g.userData.baseRot.z);
        legParts.push(g);
        let prev = new THREE.Vector3(0, 0, 0);
        for (let i = 1; i < pts.length; i++) {
          const v = new THREE.Vector3((pts[i][0] - base[0]) * side, pts[i][1] - base[1], pts[i][2] - base[2]);
          const dir = v.clone().sub(prev);
          const len = dir.length() || 0.001;
          const seg = new THREE.Mesh(new THREE.CylinderGeometry(radii[i] || 0.020, radii[i - 1] || 0.026, len, 8), M.gold);
          seg.position.copy(prev).addScaledVector(dir, 0.5);
          seg.quaternion.setFromUnitVectors(Y, dir.clone().normalize());
          seg.userData.soldier = this;
          g.add(seg); made.push(seg);
          /* 관절 — 굵은 금장 구슬 */
          const j = new THREE.Mesh(SPH, M.goldDk);
          j.position.copy(v); j.scale.setScalar(radii[i] ? radii[i] * 1.55 : 0.032);
          j.userData.soldier = this; g.add(j); made.push(j);
          prev = v;
          if (i === pts.length - 1) {
            /* 끝 발톱 */
            const claw = new THREE.Mesh(new THREE.ConeGeometry(radii[i] * 0.95, 0.085, 8), M.goldDk);
            claw.position.copy(v).addScaledVector(dir.clone().normalize(), 0.042);
            claw.quaternion.setFromUnitVectors(Y, dir.clone().normalize());
            claw.userData.soldier = this; g.add(claw); made.push(claw);
          }
        }
        return g;
      };
      /* 위로 뻗은 두 다리 — 등에서 위·바깥으로, 가운데 관절에서 꺾여 다시 앞쪽으로 */
      buildLeg(1, true, [[0.165, 0.43, -0.175], [0.38, 0.82, -0.31], [0.56, 1.10, -0.45], [0.68, 1.24, -0.17]], [0.038, 0.031, 0.025, 0.017]);
      buildLeg(-1, true, [[0.165, 0.43, -0.175], [0.38, 0.82, -0.31], [0.56, 1.10, -0.45], [0.68, 1.24, -0.17]], [0.038, 0.031, 0.025, 0.017]);
      /* 옆으로 뻗은 두 다리 — 바깥으로 넓게, 팔꿈치에서 아래로 꺾여 다시 앞으로 */
      buildLeg(1, false, [[0.175, 0.32, -0.175], [0.50, 0.48, -0.33], [0.78, 0.29, -0.42], [0.88, 0.13, -0.12]], [0.036, 0.030, 0.024, 0.016]);
      buildLeg(-1, false, [[0.175, 0.32, -0.175], [0.50, 0.48, -0.33], [0.78, 0.29, -0.42], [0.88, 0.13, -0.12]], [0.036, 0.030, 0.024, 0.016]);
      /* 등판 — 다리가 나오는 금장 받침 */
      put(torsoG, BOX, M.gold, 0, 0.38, -0.120, [0.34, 0.150, 0.036]);
      put(torsoG, BOX, M.redDk, 0, 0.38, -0.102, [0.26, 0.110, 0.024]);
      for (const s of [-1, 1]) put(torsoG, BOX, M.goldDk, s * 0.15, 0.40, -0.116, [0.055, 0.090, 0.040]);

      this._web = { torsoG, headG, legsWrap, legs: legParts, meshes: made, mats: M };
      return this._web;
    }

    /* 스킨 갈아입기 — 'default' ↔ 'santa' ↔ 'websuit' (기본 부품을 숨기고 색만 바꾼다) */
    setSkin(id) {
      const want = id === 'santa' ? 'santa' : (id === 'websuit' ? 'websuit' : 'default');
      if (this.skin === want) return this;
      this.skin = want;
      const on = want === 'santa';
      const web = want === 'websuit';
      if (on && !this._santa) this.buildSanta();
      if (web && !this._web) this.buildWebSuit();
      const D = this._dress;
      if (this._santa) {
        this._santa.torsoG.visible = on;
        this._santa.headG.visible = on;
      }
      if (this._web) {
        this._web.torsoG.visible = web;
        this._web.headG.visible = web;
        this._web.legsWrap.visible = web;
      }
      ['vest', 'pouch', 'pack', 'armband', 'helmet', 'brim', 'goggle', 'visor', 'mask', 'collar'].forEach((k) => {
        const m = D[k];
        if (m) m.visible = !on && !web;
      });
      if (D.skull) D.skull.visible = !web;      /* 🕷️ 마스크가 얼굴을 덮는다 */
      if (D.neck) D.neck.visible = !web;
      const swap = (m, matS, matW) => {
        if (!m) return;
        if (!m.userData.baseMat) m.userData.baseMat = m.material;
        m.material = on ? matS : (web ? matW : m.userData.baseMat);
      };
      /* 빨간 코트·바지 (산타) / 레드·네이비 아머 (WebSuit) */
      const WRED = () => (this._web ? this._web.mats.red : U.flat(0xb8121c));
      const WNAVY = () => (this._web ? this._web.mats.navy : U.flat(0x1b2c4a));
      const WGOLD = () => (this._web ? this._web.mats.gold : U.flat(0xd8a72c));
      swap(D.chest, U.flat(0xc2262c), WRED());
      swap(D.shoulder, U.flat(0xc2262c), WRED());
      swap(D.pelvis, U.flat(0xc2262c), WNAVY());
      (D.arms || []).forEach((a) => {
        swap(a.upper, U.flat(0xc2262c), WRED());
        swap(a.fore, U.flat(0xc2262c), WRED());
        swap(a.hand, U.flat(0x6a3d20), this._web ? this._web.mats.redDk : WRED());
      });
      (D.legs || []).forEach((l) => {
        swap(l.thigh, U.flat(0xc2262c), WNAVY()); swap(l.shin, U.flat(0xd22c33), WNAVY());
        swap(l.boot, U.flat(0x7d4b29), WRED());
        if (l.pad) l.pad.visible = !on && !web;
      });
      /* 거미 다리·마스크가 이름표에 가리지 않게 스킨마다 이름표 높이를 맞춘다 */
      if (this.tag) this.tag.position.y = on ? 2.36 : (web ? 2.66 : 2.12);
      return this;
    }

    /* 🕷️ 웹 슈터 3인칭 — 오른손목에 찬 실버·레드 장치 (사진의 웹 슈터) */
    buildWebShooterHand() {
      const g = new THREE.Group();
      const silver = new THREE.MeshPhongMaterial({ color: 0xc9d0d6, specular: 0xffffff, shininess: 110 });
      const silverDk = new THREE.MeshPhongMaterial({ color: 0x8e979e, specular: 0xdfe6eb, shininess: 80 });
      const red = new THREE.MeshPhongMaterial({ color: 0xc21722, specular: 0x8a1018, shininess: 70, emissive: 0x2a0206 });
      const black = new THREE.MeshPhongMaterial({ color: 0x101216, specular: 0x24282d, shininess: 24 });
      const white = new THREE.MeshBasicMaterial({ color: 0xf2f6fa });
      g.position.set(0.006, -0.052, 0.058);
      g.rotation.set(-1.15, 0, 0);
      const add = (geo, mat, x, y, z) => {
        const m = new THREE.Mesh(geo, mat);
        m.position.set(x, y, z); g.add(m); return m;
      };
      /* 검은 손목 밴드 */
      add(new THREE.CylinderGeometry(0.045, 0.045, 0.050, 12), black, 0, -0.020, 0).rotation.z = Math.PI / 2;
      /* 실버 장치 몸체 (손등 위) */
      add(new THREE.BoxGeometry(0.062, 0.030, 0.120), silver, 0, 0.014, 0.040);
      add(new THREE.BoxGeometry(0.064, 0.008, 0.120), silverDk, 0, 0.030, 0.040);
      /* 레드 카트리지 두 줄 (사진의 빨간 약실) */
      add(new THREE.BoxGeometry(0.020, 0.016, 0.086), red, -0.017, 0.026, 0.036);
      add(new THREE.BoxGeometry(0.020, 0.016, 0.086), red, 0.017, 0.026, 0.036);
      /* 앞 노즐 */
      add(new THREE.CylinderGeometry(0.013, 0.016, 0.020, 10), silverDk, 0, 0.008, 0.100).rotation.x = Math.PI / 2;
      add(new THREE.CylinderGeometry(0.005, 0.005, 0.014, 8), black, 0, 0.008, 0.112).rotation.x = Math.PI / 2;
      /* 손등 걸쇠 */
      add(new THREE.BoxGeometry(0.030, 0.006, 0.054), silverDk, 0, 0.000, 0.020);
      /* 손가락 끝에서 나오는 흰 거미줄 한 가닥 (서 있을 때도 장치가 읽힌다) */
      const line = add(new THREE.BoxGeometry(0.004, 0.004, 0.26), white, 0, 0.006, 0.240);
      line.rotation.x = 0.02;
      return g;
    }

    /* 어떤 무기를 들었는지 (3인칭) */
    setGun(kind) {
      /* 'none' — 로비에서 총 없이 서는 경우 (웹 슈터 손목 장치만·기본 총은 별도 모델) */
      if (kind === 'none') {
        this.gunKind = 'none';
        [this.rifle, this.snowRifle, this.awpRifle, this.akRifle, this.knife, this.deaglePistol, this.webShooter].forEach((o) => { if (o) o.visible = false; });
        return;
      }
      this.gunKind = (kind === 'snowball' || kind === 'awp' || kind === 'ak47' || kind === 'karambit' || kind === 'deagle' || kind === 'webshooter') ? kind : 'm4a1';
      const sb = this.gunKind === 'snowball';
      const ap = this.gunKind === 'awp';
      const ak = this.gunKind === 'ak47';
      const kn = this.gunKind === 'karambit';
      const dg = this.gunKind === 'deagle';
      const ws = this.gunKind === 'webshooter';
      if (this.rifle) this.rifle.visible = !sb && !ap && !ak && !kn && !dg && !ws;
      if (this.snowRifle) this.snowRifle.visible = sb;
      if (this.awpRifle) this.awpRifle.visible = ap;
      if (this.akRifle) this.akRifle.visible = ak;
      if (this.knife) this.knife.visible = kn;
      if (this.deaglePistol) this.deaglePistol.visible = dg;
      if (!this.webShooter && ws) {
        this.webShooter = this.buildWebShooterHand();
        this.armR.hand.add(this.webShooter);
      }
      if (this.webShooter) this.webShooter.visible = ws;
    }
    setName(n, color, outline, pill) {
      this.tag.material.map.dispose();
      const s = nameSprite(n, color || '#e8edf3', outline, pill);
      this.tag.material.map = s.material.map;
      this.tag.material.needsUpdate = true;
      this.tag.visible = true;
    }

    setHP(hp, maxHp) {
      const f = U.clamp(hp / (maxHp || 100), 0, 1);
      const w = this.hpW || 0.7;
      this.hpBar.material.color.setHex(f > 0.6 ? 0x65e08a : f > 0.3 ? 0xffc247 : 0xff5a4a);
      this.hpBar.scale.x = w * f;
      this.hpBar.position.x = -(w / 2) * (1 - f);
      this.hpBar.visible = f < 0.999;
      this.hpBg.visible = this.hpBar.visible;
    }

    /* 보스 등 표식 — 이름표를 붙이고 머리 위로 올린다 (없으면 웨이브 시작이 예외로 멈춘다) */
    setTag(text, color) {
      const label = (text === undefined || text === null || text === '') ? 'BOSS' : String(text);
      this.setName(label, color || '#ffc247');
      this.tag.position.set(0, 2.06, 0);
      this.tag.visible = true;
      return this;
    }

    setAim(aiming) { this.aiming = aiming; }

    muzzle() {
      this.flash.visible = true;
      this.flash.material.rotation = Math.random() * 6.28;
      this.flash.scale.setScalar(U.rand(0.35, 0.6));
      if (this.flashAwp) {
        this.flashAwp.visible = true;
        this.flashAwp.material.rotation = Math.random() * 6.28;
        this.flashAwp.scale.setScalar(U.rand(0.45, 0.75));
      }
      if (this.flashAk) {
        this.flashAk.visible = true;
        this.flashAk.material.rotation = Math.random() * 6.28;
        this.flashAk.scale.setScalar(U.rand(0.42, 0.68));
      }
      if (this.flashDeagle) {
        this.flashDeagle.visible = true;
        this.flashDeagle.material.rotation = Math.random() * 6.28;
        this.flashDeagle.scale.setScalar(U.rand(0.22, 0.38));
      }
      this.muzzleT = 0.055;
    }

    /* 🎯 AWP 3인칭 모델 — 올리브 스톡 + 검은 총열·큰 스코프·볼트 손잡이 */
    buildAwpRifle() {
      const g = new THREE.Group();
      const olive = U.flat(0x556042);
      const oliveDk = U.flat(0x434f39);
      const black = U.flat(0x171a1d);
      const black2 = U.flat(0x252a2f);
      const add = (m, x, y, z) => {
        m.position.set(x, y, z); g.add(m); return m;
      };
      /* 개머리판(엄지 구멍) · 볼 레스트 */
      add(boxM(0.046, 0.078, 0.17, olive), 0, -0.004, -0.155);
      add(boxM(0.044, 0.026, 0.13, black), 0, 0.042, -0.145);
      add(boxM(0.05, 0.095, 0.015, black2), 0, -0.004, -0.245);
      add(boxM(0.052, 0.068, 0.20, olive), 0, 0.004, 0.03);
      add(boxM(0.048, 0.052, 0.24, olive), 0, -0.004, 0.245);
      add(boxM(0.046, 0.014, 0.20, U.flat(0x6b7752)), 0, 0.040, 0.245);
      const grip = add(boxM(0.038, 0.09, 0.048, oliveDk), 0, -0.070, 0.005);
      grip.rotation.x = 0.24;
      /* 총열 · 총구제동기 */
      const bar = add(cylM(0.013, 0.013, 0.44, 8, black), 0, 0.010, 0.585);
      bar.rotation.x = Math.PI / 2;
      const mz = add(cylM(0.020, 0.019, 0.070, 10, black2), 0, 0.010, 0.835);
      mz.rotation.x = Math.PI / 2;
      /* 큰 망원 스코프 */
      const scope = add(cylM(0.020, 0.020, 0.28, 12, black), 0, 0.080, 0.03);
      scope.rotation.x = Math.PI / 2;
      const bell = add(cylM(0.031, 0.022, 0.07, 14, black2), 0, 0.080, 0.195);
      bell.rotation.x = Math.PI / 2;
      const eye = add(cylM(0.026, 0.021, 0.06, 14, black2), 0, 0.080, -0.115);
      eye.rotation.x = Math.PI / 2;
      add(boxM(0.03, 0.022, 0.10, black2), 0, 0.052, 0.03);
      /* 5발 탄창 · 볼트 손잡이 (양각대 없음) */
      const mag = add(boxM(0.038, 0.075, 0.085, black), 0, -0.075, 0.02);
      mag.rotation.x = -0.06;
      add(boxM(0.012, 0.012, 0.06, black2), 0.030, 0.020, -0.03);
      add(new THREE.Mesh(new THREE.SphereGeometry(0.015, 6, 5), black2), 0.042, 0.020, -0.03);
      /* 총구 화염 */
      this.flashAwp = new THREE.Sprite(new THREE.SpriteMaterial({
        map: U.tex.flash(), color: 0xffe2b0, blending: THREE.AdditiveBlending,
        transparent: true, depthWrite: false
      }));
      this.flashAwp.position.set(0, 0.010, 0.880);
      this.flashAwp.scale.setScalar(0.55);
      this.flashAwp.visible = false;
      g.add(this.flashAwp);
      return g;
    }

    /* ============================================================
       🔫 AK-47 3인칭 모델 — 나무 개머리판·손잡이·핸드가드 + 검정 강철
       리시버·가스튜브·총열·가늠쇠 + 곡선 바나나 탄창
       ============================================================ */
    buildAkRifle() {
      const g = new THREE.Group();
      const wood = U.flat(0x7c3d1f);
      const woodDk = U.flat(0x5c2b13);
      const black = U.flat(0x1a1d20);
      const black2 = U.flat(0x272c31);
      const rib = U.flat(0x363c43);
      const add = (m, x, y, z) => { m.position.set(x, y, z); g.add(m); return m; };
      /* 나무 개머리판 */
      add(boxM(0.044, 0.088, 0.185, wood), 0, -0.010, -0.170);
      add(boxM(0.048, 0.108, 0.020, woodDk), 0, -0.012, -0.268);
      add(boxM(0.038, 0.028, 0.100, wood), 0, 0.030, -0.100);
      /* 리시버 */
      add(boxM(0.050, 0.070, 0.230, black), 0, 0, 0.030);
      add(boxM(0.046, 0.016, 0.190, black2), 0, 0.040, 0.030);
      add(boxM(0.036, 0.018, 0.036, rib), 0, 0.036, -0.082);
      /* 나무 핸드가드 · 가스튜브 */
      add(boxM(0.034, 0.030, 0.140, wood), 0, 0.030, 0.235);
      add(boxM(0.042, 0.050, 0.180, wood), 0, -0.020, 0.235);
      const gas = add(cylM(0.009, 0.009, 0.190, 8, black2), 0, 0.030, 0.235);
      gas.rotation.x = Math.PI / 2;
      add(boxM(0.032, 0.046, 0.028, black2), 0, 0.024, 0.390);
      /* 총열 · 가늠쇠 · 총구 */
      const bar = add(cylM(0.0115, 0.0105, 0.360, 8, black), 0, 0.008, 0.520);
      bar.rotation.x = Math.PI / 2;
      add(boxM(0.030, 0.044, 0.024, black2), 0, 0.028, 0.640);
      add(boxM(0.006, 0.026, 0.020, black2), -0.013, 0.050, 0.640);
      add(boxM(0.006, 0.026, 0.020, black2), 0.013, 0.050, 0.640);
      const mz = add(cylM(0.014, 0.013, 0.052, 8, black2), 0, 0.008, 0.720);
      mz.rotation.x = Math.PI / 2;
      /* 나무 권총 손잡이 · 방아쇠울 */
      const grip = add(boxM(0.034, 0.100, 0.046, wood), 0, -0.082, -0.010);
      grip.rotation.x = -0.30;
      add(boxM(0.016, 0.008, 0.060, black2), 0, -0.048, 0.030);
      /* 곡선 바나나 탄창 */
      const mag = new THREE.Group();
      mag.position.set(0, -0.040, 0.060);
      g.add(mag);
      this.akMagMesh = mag;
      const addM = (m, x, y, z) => { m.position.set(x, y, z); mag.add(m); return m; };
      addM(boxM(0.036, 0.070, 0.058, black), 0, -0.032, 0.000).rotation.x = -0.10;
      addM(boxM(0.034, 0.068, 0.056, black), 0, -0.090, 0.014).rotation.x = -0.32;
      addM(boxM(0.032, 0.062, 0.052, black), 0, -0.142, 0.044).rotation.x = -0.56;
      addM(boxM(0.034, 0.010, 0.056, rib), 0, -0.176, 0.064).rotation.x = -0.62;
      /* 오른쪽 노리쇠 손잡이 */
      add(boxM(0.012, 0.012, 0.050, rib), 0.030, 0.020, 0.010);
      add(new THREE.Mesh(new THREE.SphereGeometry(0.012, 6, 5), black2), 0.040, 0.020, 0.010);
      /* 총구 화염 */
      this.flashAk = new THREE.Sprite(new THREE.SpriteMaterial({
        map: U.tex.flash(), color: 0xffcf8e, blending: THREE.AdditiveBlending,
        transparent: true, depthWrite: false
      }));
      this.flashAk.position.set(0, 0.008, 0.755);
      this.flashAk.scale.setScalar(0.5);
      this.flashAk.visible = false;
      g.add(this.flashAk);
      return g;
    }

    /* 🔪 카람빗 3인칭 — 오른손에 쥔 무광 블랙 발톱 칼날 + 손가락 홈 3개 + 끝 고리 */
    buildKarambitHand() {
      const g = new THREE.Group();
      const blade = new THREE.MeshPhongMaterial({ color: 0x191c20, specular: 0x22262b, shininess: 12 });
      const handle = new THREE.MeshPhongMaterial({ color: 0x141619, specular: 0x1d2126, shininess: 18 });
      const steel = new THREE.MeshPhongMaterial({ color: 0x24292f, specular: 0x30363d, shininess: 24 });
      g.position.set(0.010, -0.045, 0.075);
      g.rotation.set(0.25, 0, -0.15);
      const grip = new THREE.Mesh(new THREE.BoxGeometry(0.020, 0.095, 0.026), handle);
      grip.position.set(0, 0, 0); g.add(grip);
      /* 3개 손가락 홈 (앞면 능선) */
      for (let i = 0; i < 3; i++) {
        const gr = new THREE.Mesh(new THREE.BoxGeometry(0.021, 0.006, 0.007), steel);
        gr.position.set(0, -0.030 + i * 0.026, 0.013); g.add(gr);
      }
      /* 엄지 램프 */
      const ramp = new THREE.Mesh(new THREE.BoxGeometry(0.018, 0.020, 0.016), handle);
      ramp.position.set(0, 0.052, 0.010); ramp.rotation.x = 0.5; g.add(ramp);
      /* 발톱칼날 — 앞으로 휘었다가 안쪽으로 감기는 무광 검정 */
      const b1 = new THREE.Mesh(new THREE.BoxGeometry(0.007, 0.070, 0.024), blade);
      b1.position.set(0, 0.060, 0.018); b1.rotation.x = -0.55; g.add(b1);
      const b2 = new THREE.Mesh(new THREE.BoxGeometry(0.006, 0.058, 0.020), blade);
      b2.position.set(0, 0.082, 0.052); b2.rotation.x = -1.15; g.add(b2);
      const tip = new THREE.Mesh(new THREE.BoxGeometry(0.005, 0.040, 0.016), blade);
      tip.position.set(0, 0.064, 0.082); tip.rotation.x = -1.95; g.add(tip);
      /* 끝 원형 핑거 링 (검정) */
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.020, 0.0045, 6, 14), steel);
      ring.position.set(0, -0.062, 0.002); ring.rotation.y = Math.PI / 2; g.add(ring);
      return g;
    }

    /* 🔫 데저트 이글 3인칭 — 크롬 슬라이드·총열 덮개 + 검은 그립 (멀리서도 실루엣이 읽히게) */
    buildDeaglePistol() {
      const g = new THREE.Group();
      const silver = U.flat(0xc3c9ce);
      const silverMd = U.flat(0xaab2b9);
      const silverDk = U.flat(0x8d969d);
      const black = U.flat(0x17191c);
      const gripMat = U.flat(0x1c1f22);
      g.position.set(0.010, -0.045, 0.055);
      g.rotation.set(-1.30, 0, 0);     /* 손에서 앞을 향하도록 눕힌다 */
      const add = (geo, mat, x, y, z) => {
        const m = new THREE.Mesh(geo, mat);
        m.position.set(x, y, z); g.add(m); return m;
      };
      /* 총열 덮개(앞) + 레일 */
      add(new THREE.BoxGeometry(0.026, 0.024, 0.125), silver, 0, 0, 0.075);
      add(new THREE.BoxGeometry(0.020, 0.005, 0.080), silverMd, 0, 0.014, 0.075);
      add(new THREE.BoxGeometry(0.027, 0.026, 0.007), silverMd, 0, 0, 0.140);
      /* 슬라이드(뒤) */
      add(new THREE.BoxGeometry(0.028, 0.025, 0.062), silver, 0, 0, -0.030);
      add(new THREE.BoxGeometry(0.030, 0.020, 0.026), silverMd, 0, -0.004, -0.055);
      /* 프레임 · 방아쇠울 */
      add(new THREE.BoxGeometry(0.023, 0.012, 0.080), silver, 0, -0.014, 0.040);
      add(new THREE.BoxGeometry(0.008, 0.030, 0.008), silver, 0, -0.040, 0.020);
      add(new THREE.BoxGeometry(0.009, 0.007, 0.050), silverDk, 0, -0.056, -0.004);
      /* 그립 · 탄창 바닥 */
      const grip = add(new THREE.BoxGeometry(0.028, 0.070, 0.036), gripMat, 0, -0.050, -0.018);
      grip.rotation.x = 0.16;
      const base = add(new THREE.BoxGeometry(0.028, 0.007, 0.034), silverMd, 0, -0.082, -0.030);
      base.rotation.x = 0.16;
      /* 가늠자 · 해머 */
      add(new THREE.BoxGeometry(0.015, 0.005, 0.008), black, 0, 0.015, -0.060);
      add(new THREE.BoxGeometry(0.006, 0.015, 0.006), black, 0, 0.004, -0.066);
      /* 총구 화염 */
      this.flashDeagle = new THREE.Sprite(new THREE.SpriteMaterial({
        map: U.tex.flash(), color: 0xffd9a2, blending: THREE.AdditiveBlending,
        transparent: true, depthWrite: false
      }));
      this.flashDeagle.position.set(0, 0, 0.150);
      this.flashDeagle.scale.setScalar(0.28);
      this.flashDeagle.visible = false;
      g.add(this.flashDeagle);
      return g;
    }

    animate(dt, speed, aiming) {
      this.phase += dt * (2.5 + speed * 1.4);
      /* 🕷️ 웹 슈트 — 등 뒤 황금 거미 다리가 살짝씩 숨쉬듯 흔들린다 */
      if (this._web && this._web.legsWrap && this._web.legsWrap.visible) {
        const t = this.phase;
        this._web.legs.forEach((lg, i) => {
          const b = lg.userData.baseRot || { x: 0, z: 0 };
          lg.rotation.z = b.z + Math.sin(t * 0.85 + i * 1.7) * 0.030;
          lg.rotation.x = b.x + Math.cos(t * 0.62 + i * 1.1) * 0.026;
        });
      }
      const walk = U.clamp(speed / 4.2, 0, 1.2);
      const s = Math.sin(this.phase * 2.2) * 0.55 * walk;
      if (!this.dead) {
        this.legL.hip.rotation.x = s;
        this.legR.hip.rotation.x = -s;
        this.legL.knee.rotation.x = Math.max(0, -s) * 1.1;
        this.legR.knee.rotation.x = Math.max(0, s) * 1.1;
        this.hips.position.y = 0.92 + Math.abs(Math.cos(this.phase * 2.2)) * 0.02 * walk;
        this.torso.rotation.y = s * 0.08;
        this.torso.rotation.x = walk * 0.05;
        const aim = aiming ? 1 : 0;
        this.armL.up.rotation.x = U.lerp(s * 0.6, -1.15, aim);
        this.armL.up.rotation.z = U.lerp(0.08, 0.42, aim);
        this.armL.elbow.rotation.x = U.lerp(-0.5, -0.55, aim);
        this.armR.up.rotation.x = U.lerp(-s * 0.6, -1.0, aim);
        this.armR.up.rotation.z = U.lerp(-0.08, -0.32, aim);
        this.armR.elbow.rotation.x = U.lerp(-0.4, -0.75, aim);
        this.rifle.rotation.x = U.lerp(0.12, 0.0, aim);
        if (this.snowRifle) this.snowRifle.rotation.x = U.lerp(0.12, 0.0, aim);
        if (this.awpRifle) this.awpRifle.rotation.x = U.lerp(0.12, 0.0, aim);
        if (this.akRifle) this.akRifle.rotation.x = U.lerp(0.12, 0.0, aim);
      }
      if (this.muzzleT > 0) {
        this.muzzleT -= dt;
        if (this.muzzleT <= 0) {
          this.flash.visible = false;
          if (this.flashAwp) this.flashAwp.visible = false;
          if (this.flashAk) this.flashAk.visible = false;
        }
      }
      if (this.dead) {
        this.group.rotation.x = U.damp(this.group.rotation.x, -Math.PI / 2 * 0.92, 6, dt);
        this.group.position.y = U.damp(this.group.position.y, this.baseY + 0.22, 6, dt);
      }
    }

    die() {
      this.dead = true;
      if (this.shadow) this.shadow.visible = false;
      this.flash.visible = false;
      this.hpBar.visible = false; this.hpBg.visible = false;
    }

    respawn() {
      this.dead = false;
      if (this.shadow) this.shadow.visible = true;
      this.group.rotation.x = 0;
      this.group.position.y = this.baseY;
    }
  }

  LSF.Soldier = Soldier;
  LSF.nameSprite = nameSprite;
})();
