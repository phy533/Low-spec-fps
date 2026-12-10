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
    constructor(team) {
      const T = TEAM[team] || TEAM.red;
      this.team = team;
      this.dead = false;
      this.group = new THREE.Group();
      this.hitMeshes = [];
      this.muzzleT = 0;

      const cloth = U.flat(T.cloth);
      const vest = U.flat(T.vest);
      const dark = U.flat(0x14171a);
      const skin = U.flat(0xb08a6a);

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

      /* head + helmet + visor + mask */
      this.head = new THREE.Group();
      this.head.position.y = 0.62;
      this.torso.add(this.head);
      /* neck + collar — 목이 몸통(어깨판)까지 내려와 틈 없이 붙는다 */
      const collar = cylM(0.098, 0.108, 0.075, 10, vest);
      collar.position.y = 0.545; this.torso.add(collar);
      const neck = cylM(0.062, 0.088, 0.22, 10, skin);
      neck.position.y = -0.03; this.head.add(neck);
      const skull = new THREE.Mesh(new THREE.SphereGeometry(0.115, 12, 10), skin);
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
        return { up, elbow };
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
        return { hip, knee };
      };
      this.legL = mkLeg(-1);
      this.legR = mkLeg(1);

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
      this.gunKind = 'm4a1';

      /* soft ground shadow */
      this.shadow = new THREE.Mesh(new THREE.PlaneGeometry(1.05, 1.05),
        new THREE.MeshBasicMaterial({ map: U.tex.shadow(), transparent: true, depthWrite: false, opacity: 0.55 }));
      this.shadow.rotation.x = -Math.PI / 2;
      this.shadow.position.y = 0.015;
      root.add(this.shadow);

      /* name tag + hp bar */
      this.tag = nameSprite('PLAYER');
      this.tag.position.set(0, 2.12, 0);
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

    /* 어떤 무기를 들었는지 (3인칭) */
    setGun(kind) {
      this.gunKind = kind === 'snowball' ? 'snowball' : 'm4a1';
      const sb = this.gunKind === 'snowball';
      if (this.rifle) this.rifle.visible = !sb;
      if (this.snowRifle) this.snowRifle.visible = sb;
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
      this.muzzleT = 0.055;
    }

    animate(dt, speed, aiming) {
      this.phase += dt * (2.5 + speed * 1.4);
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
      }
      if (this.muzzleT > 0) {
        this.muzzleT -= dt;
        if (this.muzzleT <= 0) this.flash.visible = false;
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
