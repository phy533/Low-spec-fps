/* ============================================================
   game.js — 저사양 FPS WEB (Three.js + PeerJS)
   ============================================================ */
(function () {
  const U = LSF.U;
  const $ = (id) => document.getElementById(id);
  const V3 = (x, y, z) => new THREE.Vector3(x, y, z);
  const clamp = U.clamp, lerp = U.lerp, damp = U.damp;

  const MAXHP = 150;          // 플레이어 최대 체력
  const REVIVE_TIME = 6.0;    // 협동 부활 — 6초간 계속 누르기
  const REVIVE_HP = 75;       // 부활 시 체력 (최대의 절반)
  const REVIVE_RANGE = 2.6;   // 살리기 버튼이 뜨는 거리
  const WPN = { mag: 30, reserve: 120, rate: 0.092, reload: 2.95, body: 20, head: 45, limb: 15 };
  /* ❄️ 무기별 성능 — M4A1 은 그대로, 스노우볼 건은 한 발씩 땡겨 쏘는 눈덩이 */
  const WEAPONS = {
    m4a1: {
      id: 'm4a1', name: 'M4A1', ammo: '5.56×45mm', snow: false, auto: true,
      mag: WPN.mag, reserve: WPN.reserve, rate: WPN.rate, reload: WPN.reload,
      body: WPN.body, head: WPN.head, limb: WPN.limb
    },
    snowball: {
      id: 'snowball', name: '스노우볼 건', ammo: '눈덩이', snow: true, auto: false,
      mag: 3, reserve: 64, rate: 0.62, reload: 2.4,
      body: 55, head: 95, limb: 35
    },
    /* 🎯 AWP — 볼트액션 저격총: 5발 탄창 · 한 발 1.3초 · 몸통 100 / 머리 150 / 팔·다리 75 */
    awp: {
      id: 'awp', name: 'AWP', ammo: '.338 Lapua', snow: false, sniper: true, auto: false,
      mag: 5, reserve: 30, rate: 1.3, reload: 3.4,
      body: 100, head: 150, limb: 75
    },
    /* 🔫 AK-47 — 7.62×39mm 돌격소총: 30발 탄창 · M4A1 보다 묵직한 한 발(몸통 26 / 머리 58)
       연사는 살짝 느리고(0.105초) 반동·장전도 더 무겁다 */
    ak47: {
      id: 'ak47', name: 'AK-47', ammo: '7.62×39mm', snow: false, auto: true,
      mag: 30, reserve: 120, rate: 0.105, reload: 2.75,
      body: 26, head: 58, limb: 19
    },
    /* 🔫 데저트 이글 — .50 AE 반자동 권총: 7발 탄창 · 한 발이 아주 묵직(몸통 45 / 머리 95)
       · 마지막 탄을 쏘면 슬라이드가 뒤로 걸리고, 장전 끝에 왼쪽 슬라이드 스톱 레버를 눌러 푼다 */
    deagle: {
      id: 'deagle', name: '데저트 이글', ammo: '.50 AE', snow: false, sniper: false, auto: false, pistol: true,
      mag: 7, reserve: 84, rate: 0.34, reload: 2.2,
      body: 45, head: 95, limb: 30
    },
    /* 🔪 카람빗 — 근접 무기: 탄약 없음 · 뒤에서 찌르면 즉사(백스탭), 앞·옆에서는 20 대미지 */
    karambit: {
      id: 'karambit', name: '카람빗', ammo: '근접', snow: false, auto: false, melee: true,
      mag: 1, reserve: 0, rate: 0.46, reload: 0,
      body: 20, head: 20, limb: 20, backstab: 999, range: 2.6
    },
    /* 🕷️ 웹 슈터 — 탄약 무한(∞) · 재장전 없음 · 거미줄로 적 속박 + 벽에 걸어 웹 스윙 */
    webshooter: {
      id: 'webshooter', name: '웹 슈터', ammo: '거미줄', snow: false, auto: false, web: true,
      mag: 1, reserve: 0, rate: 0.55, reload: 0,
      body: 22, head: 40, limb: 14, bind: 2.6, range: 34
    }
  };
  const ENEMY_HP = 150;       // 일반 AI 적 체력
  /* 🎯 웨이브전 예비탄 제한 — 무한(∞) 대신 이 숫자로 시작하고 장전할 때마다 줄어든다 */
  const WAVE_AMMO = {
    m4a1:     { mag: 30, reserve: 120 },
    awp:      { mag: 5,  reserve: 40 },
    ak47:     { mag: 30, reserve: 120 },
    deagle:   { mag: 7,  reserve: 84 },
    snowball: { mag: 3,  reserve: 60 }
  };
  /* 💵 인게임 상점 — 판마다 0부터 모으는 전용 재화 */
  const SHOP_PRICES = { med: 50, drink: 40 };
  const CASH_KILL = 5;        // 적 1킬
  const CASH_WAVE = 10;       // 웨이브 클리어
  const DM_PREP_TIME = 5.0;   // ⚔️ 데스매치 준비 시간(초) — 이 동안은 이동·사격 금지
  const DM_TEAM_KILLS = 25;   // ⚔️ 팀 데스매치 — 먼저 이만큼 킬을 채운 팀이 이긴다
  const SHOP_RANGE = 3.2;     // NPC 상호작용 거리(m)
  const M4_SKIN_PRICE = 100;  // 🎨 M4A1 카모 스킨 — 일반 상점 가격(골드 코인)
  const AWP_PRICE = 2000;     // 🎯 AWP — 일반 상점 가격(골드 코인)
  const KARAMBIT_PRICE = 1500; // 🔪 카람빗 — 일반 상점 가격(골드 코인)
  const AK47_PRICE = 2500;     // 🔫 AK-47 — 일반 상점 가격(골드 코인)
  const DEAGLE_PRICE = 3000;   // 🔫 데저트 이글 — 일반 상점 가격(골드 코인)
  /* 🕷️ WebSuit · 웹 슈터 — 각 1억 골드 (사용자 지정 가격) */
  const WEBSUIT_PRICE = 100000000;
  const WEBSHOOTER_PRICE = 100000000;
  const LEAN_ANGLE = 0.314;  // ≈ 18°
  const ROOM_CHARS = '0123456789';

  /* 🎚 그래픽 품질 — 픽셀 비율 · 눈 송이 수 · 가시거리 */
  const GFX = {
    low:  { pr: 0.8,  snow: 0.42, fog: 0.72, label: '낮음' },
    mid:  { pr: 1.25, snow: 1.00, fog: 1.00, label: '보통' },
    high: { pr: 2.0,  snow: 1.60, fog: 1.22, label: '높음' }
  };
  const gfxOf = (id) => GFX[id] || GFX.mid;

  /* 🖼 인벤토리·상점 카드 사진(assets/*.png) 캐시 버스터 — index.html 의 ?v= 와 같이 올린다 */
  const ASSET_V = 285;

  /* 🪙 크리스마스 코인 (서리 낀 은백색 주화 · 트리·눈사람·진저브레드 각인) */
  const COIN_SVG = '<svg class="coin-ico" viewBox="0 0 32 32" aria-hidden="true">' +
    '<circle cx="16" cy="16" r="14.6" fill="#eaf6ff"/>' +
    '<circle cx="16" cy="16" r="14.4" fill="none" stroke="#ffffff" stroke-width="2.4" stroke-dasharray="1.1 2.3" opacity=".9"/>' +
    '<circle cx="16" cy="16" r="13.1" fill="none" stroke="#ffffff" stroke-width="1.3" opacity=".95"/>' +
    '<circle cx="16" cy="16" r="14.6" fill="none" stroke="#9dc3da" stroke-width="1.1"/>' +
    '<path d="M13.1 9.4 L16.4 14.2 L9.8 14.2 Z" fill="#2f7f9c"/>' +
    '<path d="M13.1 11.9 L17 17.9 L9.2 17.9 Z" fill="#2b7590"/>' +
    '<path d="M13.1 15.1 L17.8 21.3 L8.4 21.3 Z" fill="#256a83"/>' +
    '<rect x="12.4" y="21.1" width="1.5" height="2.1" rx=".35" fill="#8a5a34"/>' +
    '<path d="M13.1 7.4 l1.1 1.8 h-2.2 z" fill="#ffe6a0"/>' +
    '<circle cx="22.6" cy="19.6" r="3.3" fill="#ffffff" stroke="#a8cbe0" stroke-width=".7"/>' +
    '<circle cx="22.6" cy="14.5" r="2.15" fill="#ffffff" stroke="#a8cbe0" stroke-width=".7"/>' +
    '<path d="M22.6 14.7 l2.4 .7 -2.4 .8 z" fill="#f2a03d"/>' +
    '<circle cx="21.8" cy="14" r=".4" fill="#40607a"/><circle cx="23.4" cy="14" r=".4" fill="#40607a"/>' +
    '<circle cx="22.7" cy="25.6" r="2.5" fill="#b97a41"/>' +
    '<circle cx="21.8" cy="25" r=".36" fill="#fff3e2"/><circle cx="23.6" cy="25" r=".36" fill="#fff3e2"/>' +
    '<circle cx="22.7" cy="26.5" r=".38" fill="#fff3e2"/>' +
    '</svg>';
  /* 🪙 일반 골드 코인 (인라인 SVG) */
  /* 🪙 일반 골드 코인 (인라인 SVG) — 반짝이는 금화: 금색 그라데이션 · 테두리 베벨 · 별 문양 */
  const GOLD_SVG = '<svg class="coin-ico gold-ico" viewBox="0 0 24 24" aria-hidden="true">' +
    '<defs>' +
    '<radialGradient id="gcoinBody" cx="36%" cy="26%" r="86%">' +
    '<stop offset="0" stop-color="#fffbdc"/><stop offset=".34" stop-color="#ffe27a"/>' +
    '<stop offset=".68" stop-color="#f2bf35"/><stop offset=".88" stop-color="#cf9315"/>' +
    '<stop offset="1" stop-color="#9b6206"/></radialGradient>' +
    '<linearGradient id="gcoinRim" x1="0" y1="0" x2="0.3" y2="1">' +
    '<stop offset="0" stop-color="#fff6c8"/><stop offset=".42" stop-color="#f0c14a"/>' +
    '<stop offset=".78" stop-color="#b57b0d"/><stop offset="1" stop-color="#7d4f03"/></linearGradient>' +
    '</defs>' +
    '<circle cx="12" cy="12" r="11.3" fill="url(#gcoinRim)"/>' +
    '<circle cx="12" cy="12" r="10.15" fill="url(#gcoinBody)"/>' +
    '<circle cx="12" cy="12" r="9.55" fill="none" stroke="#fff8d2" stroke-width=".85" opacity=".85"/>' +
    '<circle cx="12" cy="12" r="7.55" fill="none" stroke="#a86c0c" stroke-width=".9" opacity=".55"/>' +
    '<circle cx="12" cy="12" r="6.9" fill="none" stroke="#fff3bd" stroke-width=".7" opacity=".55"/>' +
    /* 별 문양 — 아래에 어두운 별을 살짝 겹쳐 양각(볼록) 느낌 */
    '<path d="M12 5.9 L13.62 9.86 L17.86 10.15 L14.62 12.86 L15.65 16.9 L12 14.6 L8.35 16.9 L9.38 12.86 L6.14 10.15 L10.38 9.86 Z" fill="#8b5806" opacity=".75" transform="translate(.28 .34)"/>' +
    '<path d="M12 5.9 L13.62 9.86 L17.86 10.15 L14.62 12.86 L15.65 16.9 L12 14.6 L8.35 16.9 L9.38 12.86 L6.14 10.15 L10.38 9.86 Z" fill="#ffe45c"/>' +
    '<path d="M12 7.5 L13.2 10.5 L16.3 10.7 L13.9 12.7 L14.7 15.7 L12 14.1 L9.3 15.7 L10.1 12.7 L7.7 10.7 L10.8 10.5 Z" fill="#fffbe0" opacity=".92"/>' +
    /* 왼쪽 위 하이라이트 */
    '<ellipse cx="8.4" cy="6.5" rx="3.1" ry="1.35" fill="#ffffff" opacity=".55" transform="rotate(-32 8.4 6.5)"/>' +
    '<ellipse cx="7.2" cy="8.4" rx="1.2" ry=".7" fill="#ffffff" opacity=".35" transform="rotate(-32 7.2 8.4)"/>' +
    '</svg>';
  /* 💵 인게임 재화 아이콘 (초록 지폐) */
  const CASH_SVG = '<svg class="cash-ico-ico" viewBox="0 0 24 24" aria-hidden="true" style="width:14px;height:14px;vertical-align:-2px">' +
    '<rect x="2" y="6.2" width="20" height="11.6" rx="2" fill="#2f9e63" stroke="#17613c" stroke-width="1.3"/>' +
    '<rect x="4.5" y="8.4" width="15" height="7.2" rx="1" fill="none" stroke="#b9f0d0" stroke-width="0.9" opacity=".85"/>' +
    '<circle cx="12" cy="12" r="2.2" fill="#e6fff0"/>' +
    '<path d="M12 10.5v3M11 11.3h2M11 12.7h1.7" stroke="#17613c" stroke-width="0.75" stroke-linecap="round"/></svg>';
  const CASH_HTML = (n) => CASH_SVG + ' ' + n;
    const coinHTML = (n) => COIN_SVG + ' ' + n;
  const goldHTML = (n) => GOLD_SVG + ' ' + n;

  /* 📬 우편으로 보낼 수 있는 무기·스킨 (서버 fps_admin_send_mail 허용 목록과 같다) */
  const MAIL_SKINS = [
    { id: '', name: '없음 (코인만)', icon: '🎁' },
    { id: 'awp', name: 'AWP', icon: '🎯' },
    { id: 'snowball', name: '스노우볼 건', icon: '❄️' },
    { id: 'santa', name: '산타 스킨', icon: '🎅' },
    { id: 'xmas', name: '크리스마스 M4A1', icon: '🎄' },
    { id: 'awp-xmas', name: '크리스마스 AWP', icon: '🎄' },
    { id: 'm4-woodland', name: 'M4A1 우드랜드 카모', icon: '🎨' },
    { id: 'm4-snow', name: 'M4A1 설원 카모', icon: '🎨' },
    { id: 'm4-navy', name: 'M4A1 네이비 지오메트릭', icon: '🎨' },
    { id: 'm4-digital', name: 'M4A1 디지털 카모', icon: '🎨' }
  ];
  const mailSkin = (id) => MAIL_SKINS.find((s) => s.id === String(id || '')) || null;
  const mailSkinName = (id) => { const s = mailSkin(id); return s ? s.name : String(id || ''); };
  const mailSkinIcon = (id) => { const s = mailSkin(id); return (s && s.icon) || '🎁'; };
  /* 📬 우편 보상 칩 — 우편함 카드와 [📤 우편 발송] 미리보기가 **같은 문구**를 쓴다
     (크리스마스 코인 ← coins / 골드 코인 ← gold_coins · 무기·스킨) */
  const mailRewardChips = (coins, gold, skin) => {
    const out = [];
    if (Number(coins) > 0) out.push('<span class="mail-reward xmas">' + coinHTML(Number(coins)) + ' 크리스마스 코인</span>');
    if (Number(gold) > 0) out.push('<span class="mail-reward gold">' + goldHTML(Number(gold)) + ' 골드 코인</span>');
    if (skin) out.push('<span class="mail-reward skin">' + mailSkinIcon(skin) + ' ' + escapeHtml(mailSkinName(skin)) + '</span>');
    return out;
  };

  /* 🎄 14일 크리스마스 출석 보상 */
  const ATTEND = [
    { kind: 'coin', n: 5 },
    { kind: 'coin', n: 5 },
    { kind: 'coin', n: 10 },
    { kind: 'coin', n: 10 },
    { kind: 'coin', n: 15 },
    { kind: 'coin', n: 15 },
    { kind: 'weapon', id: 'snowball' },
    { kind: 'coin', n: 20 },
    { kind: 'coin', n: 25 },
    { kind: 'coin', n: 25 },
    { kind: 'coin', n: 30 },
    { kind: 'coin', n: 35 },
    { kind: 'coin', n: 50 },
    { kind: 'skin', n: 0 }
  ];
  const ATTEND_MAX = ATTEND.length;

  /* 📅 30일 일반 출석 보상 — 골드 코인 (하루 +10씩 늘어나고, 7·14·21·30일은 특별 보상)
     특별 보상은 지금은 정해 둔 잠정값(300/500/700/1000) — 나중에 숫자만 바꿔 정하면 된다. */
  const NORMAL_ATTEND_MAX = 30;
  const NORMAL_SPECIAL = { 7: 300, 14: 500, 21: 700, 30: 1000 };
  const NORMAL_ATTEND = [];
  for (let d = 1; d <= NORMAL_ATTEND_MAX; d++) {
    const sp = NORMAL_SPECIAL[d] || 0;
    NORMAL_ATTEND.push({ day: d, gold: sp || (100 + (d - 1) * 10), special: sp > 0 });
  }

  /* 🗺 맵 카드 (사진 미리보기) — assets/ 안의 실제 맵 썸네일을 보여 준다.
     · 안양역은 개발자 모드에서만 열린다 (data-dev-map). */
  const MAP_CARDS = [
    { id: 'arena', name: '아레나', desc: '눈 덮인 시가전 훈련 구역 · 웨이브 방어', img: 'assets/map-arena.webp' },
    { id: 'anyang1st', name: '안양역', desc: '실제 안양역 사거리·만안로를 옮긴 도심 거리', img: 'assets/map-anyang.webp', dev: true }
  ];

  /* 오늘 날짜 (YYYY-MM-DD, 기기 시간대) */
  function todayKey() {
    const d = new Date();
    const p = (n) => (n < 10 ? '0' + n : '' + n);
    return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate());
  }

  class Game {
    constructor() {
      this.canvas = $('gl');
      this.renderer = new THREE.WebGLRenderer({
        canvas: this.canvas, antialias: false, alpha: false, powerPreference: 'high-performance',
        stencil: false
      });
      this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
      this.renderer.outputColorSpace = THREE.SRGBColorSpace;
      this.renderer.setClearColor(0x07090b, 1);
      this.renderer.autoClear = false;

      this.scene = new THREE.Scene();
      this.mapId = 'arena';
      this.world = new LSF.World(this.scene, this.mapId);
      this.camera = new THREE.PerspectiveCamera(63, 1, 0.1, 360);
      this.camera.rotation.order = 'YXZ';
      this.scene.add(this.camera);
      this.vm = new LSF.ViewModel();
      /* 🎯 에땁 장전할 때 노리쇠를 당기면 '철컥' 소리 + (탄이 남아 있었으면) 약실 탄피 한 발 배출 */
      this.vm.onAwpBoltPull = (withShell, timing) => {
        try { this.audio.awpBolt(timing); } catch (e) {}
        if (withShell) { try { this.ejectShell('sniper'); } catch (e) {} }
      };
      this.audio = new U.Audio();

      this.ray = new THREE.Raycaster();
      this.ray.far = 170;

      this.state = 'menu';          // menu · lobby · playing · paused · over
      this.mode = 'solo';
      this.lobbyMode = 'solo';      // 로비에서 고른 모드: solo · coop · dm · sandbox
      this.lobby = null;            // 3D 로비 씬 (처음 들어갈 때 만든다)
      this.netRole = null;
      this.roomPublic = true;        // 방 만들 때 공개 방으로 올릴지 (기본 공개)
      this._roomBeat = null;         // 방장 heartbeat 타이머
      this._roomBeatN = 0;
      this._roomsT = null;           // 열린 방 목록 자동 새로고침
      this._roomsBusy = false;
      this._attendAutoShown = false; // 로비 한 번 들어올 때 한 번만 자동 출석 팝업
      this.myId = 'H';
      this.players = new Map();     // id -> {name, hp, kills, deaths, dead}
      this.remoteState = {};        // host: last state packet per guest
      this.remotes = new Map();     // id -> {s, pos, target, yaw, tyaw, pitch, name, dead, hp}
      this.enemies = new Map();
      this.effects = [];
      this.medkits = [];
      this.medkitSpawnT = 4.0;
      this.shellsW = [];      // 세계 좌표에 떨어진 탄피
      this.magDrops = [];     // 바닥에 떨어진 탄창
      this.supplyDrops = [];  // 📦 하늘에서 내려오는 보급 상자
      this.enemyBullets = []; // 적이 쏜 실제 탄환 (날아가서 맞으면 피해)
      this.decals = [];       // 벽·바닥 탄흔
      this.footprints = [];   // 👣 눈 위 발자국 (풀)
      this.fpDist = 0;
      this.fpSide = 1;
      this.sandboxWaves = false;
      this.feedTimers = [];
      /* 🔒 예전 개발자 모드 잠금 해제는 전부 무효 — 새 키(lsfps_dev_v3)로만 열린다 */
      try { localStorage.removeItem('lsfps_dev'); localStorage.removeItem('lsfps_dev_v2'); } catch (e) {}
      const devQ = new URLSearchParams(location.search).get('dev');
      this.devUnlocked = localStorage.getItem('lsfps_dev_v3') === '1' || devQ === '%~9833186' || devQ === '%25~9833186';
      this.devOpts = { god: false, infAmmo: false, infStam: false, freezeAi: false, fly: false };
      this._devTapN = 0; this._devTapT = 0;
      this.enemySeq = 1;
      this.score = 0;
      this.wave = 0;
      this.waveQueue = [];
      this.waveBreak = 0;
      /* ⏭ 웨이브 스킵 — 협동은 전원 찬성이 모여야 넘어간다 */
      this.skipVotes = new Set();   // 방장 기준: 찬성한 플레이어 id
      this.skipVotesView = [];      // 손님 기준: 방장이 알려 준 찬성 목록
      this.skipMine = false;        // 손님 기준: 내가 찬성했는지
      this.skipTotal = 0;           // 찬성이 필요한 인원 (방장이 알려 준다)
      /* ⚔️ 데스매치 준비 시간(5초) — 방장 권한, 스냅샷으로 손님과 맞춘다 */
      this.dmPrep = 0;
      this.dmSpawnMap = null;       // 방장: 플레이어별 시작 지점
      this.pendingDmSpawns = null;  // 손님: 'go' 와 함께 받은 시작 지점
      /* ⚔️ 팀 데스매치 — 방장이 개인전/팀전을 고르고, 각자 레드·블루를 고른다 */
      this.dmTeamMode = false;      // true = 팀전(레드 vs 블루)
      this.dmTeamScore = { red: 0, blue: 0 };  // 손님: 방장 스냅샷으로 받은 팀 합산 킬
      this.dmWinner = null;         // 이미 끝난 매치의 승리 팀
      this.killsMe = 0;
      this.deathsMe = 0;
      /* 💵 인게임 전용 재화 · 🛒 상점 상태 (판마다 beginMatch 에서 0으로) */
      this.cash = 0;
      this.shopOpen = false;
      this._shopNear = false;
      this.startTime = 0;
      this.lastFps = 60;
      this.frameCount = 0;
      this.fpsT = 0;
      this.lowQualityT = 0;
      this.qualityStep = 0;

      this.recP = 0; this.recY = 0;
      this.shake = 0;
      this.nukeActive = false;
      this.hurtT = 0;
      this.hitT = 0;
      this.killT = 0;
      this.gunCool = 0;
      this.lastShotT = 0;
      /* 🎯 에땁 스코프 배율 (1×~4×) — 설정에 저장, 슬라이더로 바로 바꿈 */
      this.awpZoom = 2.0;
      this.awpScopeOn = false;

      this.settings = {
        sens: 1.0, adsSens: 0.7, name: '플레이어', sound: true, bgm: true, waveTts: true, shake: true, adsMode: 'toggle', skin: 'default', charSkin: 'default', btnPos: {}, btnAlpha: 1, map: 'arena',
        aimAssist: false, autoFire: false, weapon: 'm4a1', gfx: 'mid', awpZoom: 2.0, minimap: true,
        awpSkin: 'default'
      };
      this.profile = {
        bestWave: 0, bestScore: 0, totalKills: 0, gamesPlayed: 0, coins: 0,
        deaths: 0, wins: 0,
        claimedDays: 0, lastClaimDate: '', xmasSkinUnlocked: false, goldCoins: 0,
        snowballUnlocked: false, santaUnlocked: false, m4Skins: [],
        awpUnlocked: false, awpXmasUnlocked: false, normalAttendDays: 0, normalLastAttend: '',
        karambitUnlocked: false, ak47Unlocked: false, deagleUnlocked: false,
        websuitUnlocked: false, webshooterUnlocked: false
      };
      /* ☁ 서버 계정 상태 (로그인 안 했으면 on=false → 예전처럼 로컬 플레이) */
      this.cloud = { on: false, username: '', syncT: 0, busy: false, lastOk: 0, mails: [], unread: 0, mailT: 0 };
      this.loadSettings();
      this.migrateDefaults();
      this.awpZoom = clamp(Number(this.settings.awpZoom) || 2, 1, 4);
      /* 저장해 둔 맵으로 시작 (안양역은 개발 모드에서만 열린다) */
      if (!this.devUnlocked && this.settings.map === 'anyang1st') {
        this.settings.map = 'arena';
        try { localStorage.setItem('lsfps_web_settings', JSON.stringify(this.settings)); } catch (e) {}
      }
      if (this.settings.map && this.settings.map !== this.mapId && LSF.World.isMap(this.settings.map)) {
        safeInit('map', () => this.loadMap(this.settings.map, false));
      }
      /* 🛡 초기화 단계는 하나씩 감싼다 — 한 단계가 실패해도 게임은 뜨고,
         무엇이 실패했는지는 console 에 남는다 (예전에는 부팅 화면에서 멈췄다) */
      safeInit('profile UI', () => this.updateMenuProfile());
      safeInit('skin', () => this.applySkin());
      safeInit('weapon', () => this.applyWeapon());
      safeInit('graphics', () => this.applyGfx(true));
      safeInit('map UI', () => this.syncMapUI());
      safeInit('attend', () => this.syncAttendPill());

      this.P = {
        pos: V3(0, 0, 20), vel: V3(0, 0, 0), yaw: 0, pitch: 0,
        crouch: false, prone: false, slide: { t: 0, dx: 0, dz: 0 }, slideCd: 0,
        lean: 0, leanA: 0,
        sprint: false, stamina: 100, onGround: true, hp: MAXHP, ammo: WPN.mag, reserve: WPN.reserve,
        reloadT: 0, reloading: false, dead: false, respawnT: 0, eye: 1.62,
        webBindT: 0,
        kills: 0, deaths: 0, name: this.settings.name
      };
      this.stamDelay = 0;
      this.pantT = 0;

      this.input = { f: 0, b: 0, l: 0, r: 0, fire: false, ads: false, jump: false, crouch: false, sprint: false, jumpHeld: false, crouchHeld: false };
      this.revive = { id: null, t: 0 };
      this.reviveHolding = false;
      this.stick = { active: false, id: -1, x: 0, y: 0, cx: 0, cy: 0 };
      this.look = { id: -1, lx: 0, ly: 0, active: false };
      this.lookInputT = 9;
      this.keys = {};
      this.leanTap = 0; this.leanKeyL = false; this.leanKeyR = false;
      this._crouchTapT = 0;

      this.net = new LSF.Net({
        onHostReady: (code) => this.onHostReady(code),
        onJoined: (code) => this.onJoined(code),
        onPeerOpen: (id) => this.onPeerOpen(id),
        onPeerClose: (id) => this.onPeerClose(id),
        onData: (id, msg) => this.onNetData(id, msg),
        onError: (err) => this.onNetError(err)
      });

      this.bindUI();
      this.bindInput();
      /* 🛡 부팅 화면은 여기서 먼저 걷는다 — 아래의 계정·네트워크 초기화가
         (서버 응답·저장 값 문제로) 실패해도 '불러오는 중…' 에 갇히지 않게. */
      bootProgress(100);
      hideBoot();
      /* 나머지 초기화는 하나씩 따로 감싼다 — 하나가 실패해도 게임은 뜬다 */
      safeInit('network hash', () => this.bindNetworkHash());
      /* ☁ 저장된 계정으로 이어하기 (로그인 안 했으면 예전처럼 로컬 플레이) */
      safeInit('account', () => this.accountInit());
      safeInit('resize', () => this.resize());
      window.addEventListener('resize', () => { try { this.resize(); } catch (e) {} });
      window.addEventListener('orientationchange', () => setTimeout(() => { try { this.resize(); } catch (e) {} }, 200));
      document.addEventListener('visibilitychange', () => {
        if (document.hidden && this.state === 'playing') this.pause();
      });
      const VER = ($('verTag') && $('verTag').textContent.trim()) || 'ALPHA v1.7.5';
      const checkUpdate = () => {
        if (this.state !== 'menu') return;
        fetch('./index.html?t=' + Date.now(), { cache: 'no-store' })
          .then((r) => r.ok ? r.text() : '')
          .then((html) => {
            const m = html.match(/id="verTag">([^<]+)</);
            if (m && m[1] && m[1] !== VER) {
              this.toast('새 버전(' + m[1] + ') 자동 적용 중…', 1500);
              setTimeout(() => location.reload(), 500);
            }
          }).catch(() => {});
      };
      setInterval(checkUpdate, 20000);
      document.addEventListener('visibilitychange', () => { if (!document.hidden) checkUpdate(); });
      /* 개발자 모드 진입 — 로비의 '개발 샌드박스' 모드와 안양역 맵 카드가 열린다 */
      const openDevModeSelect = () => {
        this.syncMapAccess();
        this.lobbyMode = 'sandbox';
        this.enterLobby();
        this.syncLobbyModeUI();
        this.syncLobbyStartButton();
        this.syncDevUI();
        this.toast('🛠 개발자 모드 · 안양역 맵이 열렸어요', 2200);
      };
      const vt = $('verTag');
      if (vt) {
        vt.style.cursor = 'pointer';
        vt.addEventListener('pointerup', (e) => {
          e.stopPropagation();
          const now = performance.now();
          if (now - this._devTapT > 2500) this._devTapN = 0;
          this._devTapT = now;
          this._devTapN++;
          if (this._devTapN >= 5) {
            this._devTapN = 0;
            if (this.devUnlocked) {
              openDevModeSelect();
              return;
            }
            const m = $('devPinModal');
            const inp = $('devPinInput');
            if (m && inp) {
              inp.value = '';
              m.classList.add('on');
              setTimeout(() => inp.focus(), 60);
            }
          }
        });
      }
      const closeDevPin = () => { if ($('devPinModal')) $('devPinModal').classList.remove('on'); };
      const submitDevPin = () => {
        const inp = $('devPinInput');
        if (!inp) return;
        if (inp.value.trim() === '%~9833186') {
          this.devUnlocked = true;
          try { localStorage.removeItem('lsfps_dev'); localStorage.removeItem('lsfps_dev_v2'); } catch (e) {}
          localStorage.setItem('lsfps_dev_v3', '1');
          this.audio.kill();
          closeDevPin();
          openDevModeSelect();
        } else {
          inp.value = '';
          inp.placeholder = '틀림';
        }
      };
      if ($('devPinOk')) $('devPinOk').addEventListener('click', submitDevPin);
      if ($('devPinCancel')) $('devPinCancel').addEventListener('click', closeDevPin);
      if ($('devPinX')) $('devPinX').addEventListener('click', closeDevPin);
      if ($('devPinInput')) $('devPinInput').addEventListener('keydown', (e) => { if (e.key === 'Enter') submitDevPin(); });

      this.clock = new THREE.Clock();
      this.snapshotT = 0;
      this.stateT = 0;
      this.lastHud = 0;
      this.loop = this.loop.bind(this);
      requestAnimationFrame(this.loop);
    }

    /* ============================================================
       SETTINGS
       ============================================================ */
    loadSettings() {
      try {
        const s = JSON.parse(localStorage.getItem('lsfps_web_settings') || '{}');
        Object.assign(this.settings, s);
      } catch (e) {}
      try {
        const p = JSON.parse(localStorage.getItem('lsfps_web_profile') || '{}');
        Object.assign(this.profile, p);
      } catch (e) {}
      /* 7일차를 이미 지난 사람은 스노우볼 건을 그대로 갖고 시작한다 */
      if (this.claimedDays() >= 7) this.profile.snowballUnlocked = true;
      this.seasonReset();
    }
    /* ============================================================
       ❄️ 시즌 리셋 (ALPHA v1.8.3) — 이 기기에 남은 예전 출석·크리스마스 코인·
       스킨·무기를 한 번만 지운다. 서버 fps_sync 가 greatest 로 값을 올리기 때문에
       서버를 먼저 비우고, 이 기기도 동시에 비워야 예전 값이 다시 올라가지 않는다.
       ============================================================ */
    seasonReset() {
      const KEY = 'lsfps_season_reset_1';
      try {
        if (localStorage.getItem(KEY) === '1') return false;
        this.profile.coins = 0;
        this.profile.claimedDays = 0;
        this.profile.lastClaimDate = '';
        this.profile.xmasSkinUnlocked = false;
        this.profile.snowballUnlocked = false;
        this.profile.santaUnlocked = false;
        this.profile.awpXmasUnlocked = false;
        this.settings.skin = 'default';
        this.settings.awpSkin = 'default';
        this.settings.charSkin = 'default';
        this.settings.weapon = 'm4a1';
        this.weapon = 'm4a1';
        localStorage.setItem('lsfps_web_profile', JSON.stringify(this.profile));
        localStorage.setItem('lsfps_web_settings', JSON.stringify(this.settings));
        localStorage.setItem(KEY, '1');
        return true;
      } catch (e) { return false; }
    }
    /* 🎯 한 번만 — 기존 기기에 예전 기본값(홀드·에임보정·자동발사 켜짐)이 남아 있으면
       새 기본값(토글·둘 다 꺼짐·그래픽 보통)으로 맞춰 준다. 그 뒤에는 사용자가 고른 값을 따른다. */
    migrateDefaults() {
      const KEY = 'lsfps_defaults_2';
      try {
        if (localStorage.getItem(KEY) === '1') return false;
        this.settings.adsMode = 'toggle';
        this.settings.aimAssist = false;
        this.settings.autoFire = false;
        if (!GFX[this.settings.gfx]) this.settings.gfx = 'mid';
        if (this.input) this.input.ads = false;
        localStorage.setItem(KEY, '1');
        this.saveSettings(true);
        return true;
      } catch (e) { return false; }
    }
    saveSettings(noCloud) {
      try { localStorage.setItem('lsfps_web_settings', JSON.stringify(this.settings)); } catch (e) {}
      try { localStorage.setItem('lsfps_web_profile', JSON.stringify(this.profile)); } catch (e) {}
      this.updateMenuProfile();
      if (!noCloud) this.queueCloudSync();
    }
    coins() { return Math.max(0, Math.floor(Number(this.profile.coins) || 0)); }
    goldCoins() { return Math.max(0, Math.floor(Number(this.profile.goldCoins) || 0)); }
    syncCoinChips() {
      const c = this.coins(), g = this.goldCoins();
      if ($('coinChip')) $('coinChip').innerHTML = coinHTML(c);
      if ($('goldChip')) $('goldChip').innerHTML = goldHTML(g);
      /* 🪙 3D 로비 상단 — 우편함 왼쪽 재화 칩 */
      if ($('lbCoinChip')) $('lbCoinChip').innerHTML = coinHTML(c);
      if ($('lbGoldChip')) $('lbGoldChip').innerHTML = goldHTML(g);
      if ($('acctCoins')) $('acctCoins').innerHTML = coinHTML(c);
      if ($('acctGold')) $('acctGold').innerHTML = goldHTML(g);
      if ($('shopCoins')) $('shopCoins').innerHTML = coinHTML(c);
      if ($('shopGold')) $('shopGold').innerHTML = goldHTML(g);
      if ($('goldShopGold')) $('goldShopGold').innerHTML = goldHTML(g);
      if ($('attendGold')) $('attendGold').innerHTML = goldHTML(g);
    }
    addCoins(n, quiet) {
      const add = Math.floor(Number(n) || 0);
      if (!add) return;
      this.profile.coins = this.coins() + add;
      try { localStorage.setItem('lsfps_web_profile', JSON.stringify(this.profile)); } catch (e) {}
      this.syncCoinChips();
      if (!quiet) this.flashCoins(add);
    }
    /* 🪙 골드 코인 더하기 (일반 출석·우편 보상) */
    addGold(n, quiet) {
      const add = Math.floor(Number(n) || 0);
      if (!add) return;
      this.profile.goldCoins = this.goldCoins() + add;
      try { localStorage.setItem('lsfps_web_profile', JSON.stringify(this.profile)); } catch (e) {}
      this.syncCoinChips();
      if (!quiet) this.toast('🪙 +' + add + ' 골드', 1400);
    }
    flashCoins(add) {
      const c = $('coinChip');
      if (!c) return;
      c.classList.add('gain');
      clearTimeout(this._coinT);
      this._coinT = setTimeout(() => c.classList.remove('gain'), 600);
      if (add > 0) this.toast('🪙 +' + add + ' 코인', 1100);
    }
    /* 이 스킨을 지금 쓸 수 있는지 — 개발자 모드에서는 전부 열린다(소유 기록은 안 남김) */
    skinAllowed(id) {
      if (id !== 'xmas') return true;
      return !!this.profile.xmasSkinUnlocked || !!this.devUnlocked;
    }
    /* 🎄 크리스마스 AWP 스킨 (한정 · 크리스마스 상점 100코인) */
    awpXmasPrice() { return 100; }
    awpSkinAllowed() { return !!this.profile.awpXmasUnlocked || !!this.devUnlocked; }
    awpSkinId() { return (this.settings.awpSkin === 'xmas' && this.awpSkinAllowed()) ? 'xmas' : 'default'; }
    awpSkinLabel() { return this.awpSkinId() === 'xmas' ? '🎄 크리스마스 AWP' : '기본 AWP'; }
    awpSkinList() {
      return [
        { id: 'default', name: '기본 AWP', img: 'assets/inv-awp.png', owned: true },
        { id: 'xmas', name: '🎄 크리스마스 AWP', img: 'assets/awp-xmas.png', owned: this.awpSkinAllowed() }
      ];
    }
    equipAwpSkin(id) {
      if (id === 'xmas' && !this.awpSkinAllowed()) {
        this.toast('🎄 크리스마스 AWP 는 크리스마스 상점에서 ' + this.awpXmasPrice() + '코인이에요', 2600);
        this.openShop();
        return false;
      }
      this.settings.awpSkin = id === 'xmas' ? 'xmas' : 'default';
      this._equipLockUntil = Date.now() + 20000;
      this.saveSettings();
      this.applyWeapon();
      this.audio.ui();
      this.renderM4Detail();
      this.refreshWardrobeUI();
      return true;
    }
    /* 🎄 지금 든 총이 크리스마스 스킨인가 (예광탄·탄피 색에 쓴다) */
    festiveGun(kind) {
      if (kind === 'sniper') return this.awpSkinId() === 'xmas';
      if (kind === 'rifle') return this.settings.skin === 'xmas' && this.skinAllowed('xmas');
      return false;
    }
    festiveColor(kind) {
      const pal = [0xff5a5a, 0x6ff09a, 0xffd465, 0xffffff];
      return pal[(Math.random() * pal.length) | 0];
    }
    /* 🎨 M4A1 카모 스킨 — 보유 목록(로컬·서버 owned_skins) */
    camoDefs() { return (window.LSF && LSF.CAMO_SKINS) || {}; }
    m4SkinsOwned() { return Array.isArray(this.profile.m4Skins) ? this.profile.m4Skins : []; }
    m4SkinOwned(id) { return !!this.camoDefs()[id] && (this.m4SkinsOwned().indexOf(id) >= 0 || !!this.devUnlocked); }
    /* 인벤토리 M4A1 상세에 보이는 스킨 목록 — 기본 · 크리스마스(보유/개발) · 카모 */
    m4SkinList() {
      const out = [{ id: 'default', name: '기본', img: 'assets/inv-m4a1.png', owned: true }];
      if (this.skinAllowed('xmas')) out.push({ id: 'xmas', name: '🎄 크리스마스 M4A1', img: 'assets/inv-m4-xmas.png', owned: true });
      const defs = this.camoDefs();
      Object.keys(defs).forEach((id) => {
        out.push({ id, name: defs[id].name, img: 'assets/inv-m4-' + id + '.png', owned: this.m4SkinOwned(id) });
      });
      return out;
    }
    m4SkinLabel() {
      const s = this.settings.skin;
      if (s === 'xmas') return '크리스마스 스킨';
      const d = this.camoDefs()[s];
      return d ? d.name : '기본';
    }
    /* M4A1 스킨 장착 (기본·크리스마스·카모) */
    equipM4Skin(id) {
      let want = 'default';
      if (id === 'xmas' && this.skinAllowed('xmas')) want = 'xmas';
      else if (this.camoDefs()[id]) want = id;
      if (want !== 'default' && want !== 'xmas' && !this.m4SkinOwned(want)) {
        this.toast('🔒 아직 안 산 스킨이에요 · 일반 상점에서 ' + M4_SKIN_PRICE + '코인', 2400);
        this.openGoldShop();
        return false;
      }
      if (want === 'xmas' && !this.skinAllowed('xmas')) {
        this.toast('🎄 크리스마스 스킨은 출석 14일 보상이에요', 2200);
        return false;
      }
      this.settings.skin = want;
      this._equipLockUntil = Date.now() + 20000;
      this.saveSettings();
      this.applySkin();
      this.audio.ui();
      this.renderM4Detail();
      this.refreshWardrobeUI();
      return true;
    }
    /* ============================================================
       ❄️ 무기 (M4A1 · 스노우볼 건)
       ============================================================ */
    /* 이 무기를 지금 들 수 있는지 — 눈싸움 모드에서는 누구나, 개발자 모드에서도 */
    weaponAllowed(id) {
      if (id === 'awp') return !!this.devUnlocked || this._sbForce === 'awp' || !!this.profile.awpUnlocked;
      if (id === 'ak47') return !!this.devUnlocked || this._sbForce === 'ak47' || !!this.profile.ak47Unlocked;
      if (id === 'karambit') return !!this.devUnlocked || this._sbForce === 'karambit' || !!this.profile.karambitUnlocked;
      if (id === 'deagle') return !!this.devUnlocked || this._sbForce === 'deagle' || !!this.profile.deagleUnlocked;
      if (id === 'webshooter') return !!this.devUnlocked || this._sbForce === 'webshooter' || !!this.profile.webshooterUnlocked;
      if (id !== 'snowball') return true;
      return this.mode === 'sb' || this._sbForce || !!this.profile.snowballUnlocked || !!this.devUnlocked;
    }
    /* 지금 들고 있는 무기의 성능표 */
    wpn() { return WEAPONS[this.weapon] || WEAPONS.m4a1; }
    /* 🌊 웨이브전(싱글·협동)인가 — 아레나 상점을 쓸 수 있는 판 */
    isWaveMode() { return this.mode === 'solo' || this.mode === 'coop'; }
    /* 예비탄이 무제한인 판 (웨이브전·샌드박스) — HUD 에 ∞ 로 보인다 */
    unlimitedReserve() { return this.mode === 'sandbox' || this.isWaveMode(); }
    /* 이 무기의 웨이브전 탄약표 (없으면 성능표 그대로) */
    waveAmmo(W) { return WAVE_AMMO[(W || this.wpn()).id] || null; }
    /* 판 시작·재배치 때 채울 예비탄 — 예비탄은 무제한 */
    startReserve(W) { return W.reserve; }
    /* 예비탄 상한 (예비탄 무제한인 판에서는 의미 없음) */
    maxReserve(W) {
      const wa = this.waveAmmo(W);
      return wa ? wa.reserve : W.reserve;
    }
    weaponLabel(id) {
      if (id === 'awp') return 'AWP <em>· 볼트액션</em>';
      if (id === 'snowball') return '스노우볼 건 <em>· 한 발씩</em>';
      if (id === 'ak47') return 'AK-47 <em>· 7.62 연사</em>';
      if (id === 'karambit') return '카람빗 <em>· 근접 / 백스탭</em>';
      if (id === 'deagle') return '데저트 이글 <em>· .50 AE 반자동</em>';
      if (id === 'webshooter') return '웹 슈터 <em>· 거미줄 ∞</em>';
      return 'M4A1 <em>· 연사</em>';
    }
    applyWeapon() {
      const want = this.settings.weapon;
      let w = (want === 'snowball' || want === 'awp' || want === 'ak47' || want === 'karambit' || want === 'deagle' || want === 'webshooter') ? want : 'm4a1';
      if (this.mode === 'sb' || this._sbForce) w = 'snowball';
      if (!this.weaponAllowed(w)) w = 'm4a1';
      const changed = this.weapon !== w;
      /* 무기가 바뀌면 에땁 장전 지연 시작 예약도 버린다 */
      if (changed) { this._reloadId = (this._reloadId || 0) + 1; clearTimeout(this._reloadDelayT); }
      this.weapon = w;
      if (this.vm && this.vm.setWeapon) this.vm.setWeapon(w);
      /* 🎄 크리스마스 AWP 스킨 — 보유하지 않았으면 기본 스킨으로 */
      if (this.vm && this.vm.setAwpSkin) this.vm.setAwpSkin(this.awpSkinId());
      const W = this.wpn();
      if (changed && this.P) {
        this.P.ammo = W.mag;
        this.P.reserve = this.startReserve(W);
        this.P.reloading = false; this.P.reloadT = 0;
      }
      const lab = $('ammoLab');
      if (lab) lab.textContent = W.melee ? '근접 무기 · 백스탭 즉사' : (W.web ? '거미줄 · 무한 (재장전 없음)' : (W.ammo + ' · 장전됨'));
      const wn = $('wname');
      if (wn) wn.innerHTML = this.weaponLabel(w);
      if ($('ammoBox')) $('ammoBox').classList.toggle('snow', !!W.snow);
      if ($('ammoBox')) $('ammoBox').classList.toggle('sniper', !!W.sniper);
      if ($('ammoBox')) $('ammoBox').classList.toggle('melee', !!W.melee);
      if ($('ammoBox')) $('ammoBox').classList.toggle('web', !!W.web);
      this.updateLobbySkinName();
      this.refreshLobbySkin();
      if ($('invGrid')) this.renderInventory();
    }
    updateLobbySkinName() {
      const el = $('lbSkinName');
      if (!el) return;
      if (this.weapon === 'awp') el.textContent = 'AWP · 볼트액션 저격총';
      else if (this.weapon === 'snowball') el.textContent = '스노우볼 건 · 눈덩이 발사';
      else if (this.weapon === 'ak47') el.textContent = 'AK-47 · 7.62×39mm 돌격소총';
      else if (this.weapon === 'karambit') el.textContent = '카람빗 · 근접 / 백스탭 즉사';
      else if (this.weapon === 'deagle') el.textContent = '데저트 이글 · .50 AE 반자동 권총';
      else if (this.weapon === 'webshooter') el.textContent = '웹 슈터 · 거미줄 무한 / 속박 · 웹 스윙';
      else el.textContent = 'M4A1 ' + (this.m4SkinLabel() === '기본' ? '기본 스킨' : this.m4SkinLabel());
    }

    /* ============================================================
       🎚 그래픽 품질 — 낮음 / 보통 / 높음 (즉시 적용 · 설정에 저장)
       ============================================================ */
    gfx() { return gfxOf(this.settings.gfx); }
    captureQualityBase() {
      const w = this.world;
      if (!w) return;
      const fog = w.outScene && w.outScene.fog;
      if (fog && !w._fogBase) w._fogBase = { near: fog.near, far: fog.far };
      if (!w._snowBase && w.snow && w.snow.geometry) w._snowBase = w.snow.geometry.attributes.position.count;
    }
    applyGfx(silent) {
      const q = this.gfx();
      const dpr = window.devicePixelRatio || 1;
      const down = this.qualityStep === 1 ? 0.8 : (this.qualityStep >= 2 ? 0.64 : 1);
      try {
        this.renderer.setPixelRatio(Math.max(0.5, Math.min(dpr, q.pr * down)));
        this.resize();
      } catch (e) {}
      const w = this.world;
      if (w) {
        this.captureQualityBase();
        const base = w._snowBase || 640;
        const want = Math.max(120, Math.round(base * q.snow));
        const have = (w.snow && w.snow.geometry) ? w.snow.geometry.attributes.position.count : 0;
        if (w.buildSnow && Math.abs(have - want) > Math.max(70, Math.round(base * 0.18))) {
          try {
            if (w.snow) {
              w.outScene.remove(w.snow);
              if (w.snow.geometry) w.snow.geometry.dispose();
              if (w.snow.material) w.snow.material.dispose();
              w.snow = null;
            }
            w.buildSnow(want);
          } catch (e) {}
        }
        const fog = w.outScene && w.outScene.fog;
        if (fog && w._fogBase) {
          fog.near = w._fogBase.near * q.fog;
          fog.far = w._fogBase.far * q.fog;
        }
      }
      this.syncGfxUI();
      if (!silent) {
        this.saveSettings();
        this.toast('그래픽 품질 · ' + q.label, 1500);
      }
    }
    setGfx(id) {
      this.settings.gfx = GFX[id] ? id : 'mid';
      this.qualityStep = 0; this.lowQualityT = 0;
      this.applyGfx();
      this.audio.ui();
    }
    syncGfxUI() {
      const id = GFX[this.settings.gfx] ? this.settings.gfx : 'mid';
      document.querySelectorAll('#gfxSeg .gfx-btn').forEach((b) => {
        const on = b.getAttribute('data-gfx') === id;
        b.classList.toggle('on', on);
        b.setAttribute('aria-pressed', on ? 'true' : 'false');
      });
    }
    /* 인벤토리에서 무기를 고른다 (개발자 모드면 소유 기록 없이도 들 수 있다) */
    equipWeapon(id) {
      const want = (id === 'awp' || id === 'snowball' || id === 'ak47' || id === 'karambit' || id === 'deagle' || id === 'webshooter') ? id : 'm4a1';
      if (want === 'awp' && !this.weaponAllowed('awp')) {
        this.toast('🎯 AWP 는 일반 상점에서 ' + AWP_PRICE + '코인에 살 수 있어요', 2600);
        this.openGoldShop();
        return false;
      }
      if (want === 'ak47' && !this.weaponAllowed('ak47')) {
        this.toast('🔫 AK-47 은 일반 상점에서 ' + AK47_PRICE + '코인에 살 수 있어요', 2600);
        this.openGoldShop();
        return false;
      }
      if (want === 'karambit' && !this.weaponAllowed('karambit')) {
        this.toast('🔪 카람빗은 일반 상점에서 ' + KARAMBIT_PRICE + '코인에 살 수 있어요', 2600);
        this.openGoldShop();
        return false;
      }
      if (want === 'deagle' && !this.weaponAllowed('deagle')) {
        this.toast('🔫 데저트 이글은 일반 상점에서 ' + DEAGLE_PRICE + '코인에 살 수 있어요', 2600);
        this.openGoldShop();
        return false;
      }
      if (want === 'webshooter' && !this.weaponAllowed('webshooter')) {
        this.toast('🕷️ 웹 슈터는 일반 상점에서 ' + WEBSHOOTER_PRICE.toLocaleString('ko-KR') + '코인에 살 수 있어요', 2600);
        this.openGoldShop();
        return false;
      }
      if (want === 'snowball' && !this.weaponAllowed('snowball')) {
        this.toast('❄️ 스노우볼 건은 7일 출석 보상으로 열려요!', 2600);
        this.openAttendance('invModal', 'xmas');
        return false;
      }
      if (this.mode === 'sb') {
        this.toast('눈싸움 모드에서는 모두 스노우볼 건을 씁니다', 2200);
        this.audio.ui();
        return false;
      }
      this.settings.weapon = want;
      this._equipLockUntil = Date.now() + 20000;
      this.applyWeapon();
      this.saveSettings();
      this.audio.ui();
      const MSG = {
        awp: '🎯 AWP 를 들었습니다! 조준하면 스코프 · 오른쪽 슬라이더로 1×~4×',
        snowball: '❄️ 스노우볼 건을 들었습니다!',
        ak47: '🔫 AK-47 을 들었습니다! 7.62 · 묵직한 한 발',
        karambit: '🔪 카람빗을 들었습니다! 뒤에서 찌르면 백스탭 즉사',
        deagle: '🔫 데저트 이글을 들었습니다! .50 AE — 7발, 마지막 탄 뒤 슬라이드가 걸려요',
        webshooter: '🕷️ 웹 슈터를 들었습니다! 적에게는 속박, 벽에는 거미줄을 걸어 웹 스윙',
        m4a1: 'M4A1 을 들었습니다'
      };
      this.toast(MSG[want] || MSG.m4a1, 2200);
      return true;
    }
    /* ============================================================
       🎬 캐릭터 스킨 (산타 🎅 · WebSuit 🕷️) — 계정·개발 모드에서 고른다
       ============================================================ */
    /* 네트워크·저장값을 아는 캐릭터 스킨 코드로 정리한다 */
    charSkinCode(v) { return v === 'santa' ? 'santa' : (v === 'websuit' ? 'websuit' : 'default'); }
    /* 이 캐릭터 스킨을 지금 쓸 수 있는지 (산타는 크리스마스 상점, WebSuit 은 일반 상점 1억 골드) */
    charSkinAllowed(id) {
      if (id === 'santa') return !!this.profile.santaUnlocked || !!this.devUnlocked;
      if (id === 'websuit') return !!this.profile.websuitUnlocked || !!this.devUnlocked;
      return true;
    }
    charSkinId() {
      const id = this.charSkinCode(this.settings.charSkin);
      return (id !== 'default' && this.charSkinAllowed(id)) ? id : 'default';
    }
    /* 이름표가 거미 다리·산타 모자에 가리지 않는 높이 */
    charTagY(skin) {
      const id = this.charSkinCode(skin);
      return id === 'santa' ? 2.54 : (id === 'websuit' ? 3.02 : 2.16);
    }
    /* 로비 3D 캐릭터에 지금 스킨을 입힌다 (친구들도 각자 스킨대로) */
    applyCharSkin() {
      const L = this.lobby;
      const id = this.charSkinId();
      /* 🎅 1인칭 팔(내 시점 소매·털 단)도 같이 갈아입는다 — M4A1 · AWP · 스노우볼 건 모두 */
      if (this.vm && this.vm.setCharSkin) this.vm.setCharSkin(id);
      if (L && L.self && L.self.setSkin) L.self.setSkin(id);
      if (L && L.mates) {
        for (const [, ent] of L.mates) {
          if (!ent.s || !ent.s.setSkin) continue;
          const rec = this.players.get(ent.id);
          const sk = this.charSkinCode(rec && rec.sk);
          ent.s.setSkin(sk);
          ent.s.tag.position.y = this.charTagY(sk);
        }
      }
      return id;
    }
    /* 캐릭터 복장 장착/해제 — 계정·개발 모드·__lsf 에서 호출한다 */
    equipCharSkin(id) {
      const want = this.charSkinCode(id);
      /* 안 산 복장은 입을 수 없다 — 상점을 열어 준다 */
      if (want === 'santa' && !this.charSkinAllowed('santa')) {
        this.toast('🎅 산타 스킨은 크리스마스 상점에서 60코인에 살 수 있어요', 2400);
        this.openShop();
        return false;
      }
      if (want === 'websuit' && !this.charSkinAllowed('websuit')) {
        this.toast('🕷️ WebSuit 은 일반 상점에서 ' + WEBSUIT_PRICE.toLocaleString('ko-KR') + '코인에 살 수 있어요', 2600);
        this.openGoldShop();
        return false;
      }
      this.settings.charSkin = want;
      this.saveSettings();
      this.applyCharSkin();
      /* 멀티 — 로비에 같이 있는 친구들에게도 지금 복장을 알려 준다 */
      if (this.net && this.net.ready) {
        if (this.netRole === 'client') this.net.send({ t: 'skin', sk: want });
        else if (this.netRole === 'host') {
          const me = this.players.get('H');
          if (me) me.sk = want;
          this.broadcastLobby();
          this.syncLobbyPlayers();
        }
      }
      this.audio.ui();
      this.toast(want === 'santa' ? '🎅 산타 복장을 입었습니다'
        : (want === 'websuit' ? '🕷️ WebSuit 을 입었습니다 — 눈이 빛나고 등 뒤 황금 거미 다리 4개' : '기본 복장으로 돌아왔습니다'), 2200);
      this.refreshWardrobeUI();
      return true;
    }
    /* 인벤토리·상점 카드의 장착 표시를 바로 새로 고친다 */
    refreshWardrobeUI() {
      if ($('invGrid')) this.renderInventory();
      if ($('shopBody')) this.renderShop();
      if ($('goldShopBody')) this.renderGoldShop();
      if (this._m4Detail && $('igdSkins')) this.renderM4Detail();
    }
    applySkin() {
      const owned = !!this.profile.xmasSkinUnlocked;
      const unlocked = this.skinAllowed('xmas');
      const devOnly = unlocked && !owned;
      const raw = this.settings.skin;
      let s = 'default';
      if (raw === 'xmas' && unlocked) s = 'xmas';
      else if (this.camoDefs()[raw] && this.m4SkinOwned(raw)) s = raw;
      this.settings.skin = s;
      if (this.vm && this.vm.setSkin) this.vm.setSkin(s);
      const b = $('skinTog');
      if (b) {
        b.textContent = unlocked ? (s === 'xmas' ? '크리스마스' : '기본') : '기본 🔒';
        b.classList.toggle('on', s === 'xmas');
        b.classList.toggle('locked', !unlocked);
        b.title = devOnly ? '개발자 모드 · 모든 스킨 사용 중' : (unlocked ? '기본 M4A1 ↔ 크리스마스 스킨' : '🎄 14일 출석으로 해금');
      }
      const hint = $('skinHint');
      if (hint) {
        hint.textContent = devOnly ? '개발자 모드 · 모든 스킨을 쓸 수 있어요' : (unlocked ? '출석 14일 보상 해금 · 눌러서 전환' : '🎄 14일 출석으로 해금');
        hint.classList.toggle('open', unlocked);
      }
      if ($('invGrid')) this.renderInventory();
      /* 로비에 서 있는 캐릭터의 총 스킨도 바로 바꿔 준다 */
      this.updateLobbySkinName();
      this.refreshLobbySkin();
    }

    /* ============================================================
       🎒 인벤토리 (코인 · 총기 스킨)
       ============================================================ */
    openShop() {
      this.syncCoinChips();
      this.renderShop();
      this.showScreen('shopModal');
      this.audio.ui();
    }
    openGoldShop() {
      this.syncCoinChips();
      this.syncGoldShopTabs();
      this.renderGoldShop();
      this.showScreen('goldShopModal');
      this.audio.ui();
    }
    /* 🛒 일반 상점 — 인벤토리처럼 무기 · 스킨 두 칸 */
    goldShopTab() { return this._goldShopTab === 'skin' ? 'skin' : 'weapon'; }
    syncGoldShopTabs() {
      const cur = this.goldShopTab();
      document.querySelectorAll('#goldShopTabs .inv-tab').forEach((b) => {
        b.classList.toggle('on', b.getAttribute('data-goldtab') === cur);
      });
    }
    setGoldShopTab(t) {
      const v = t === 'skin' ? 'skin' : 'weapon';
      if (v === this._goldShopTab) return;
      this._goldShopTab = v;
      this.syncGoldShopTabs();
      this.renderGoldShop();
      this.audio.ui();
    }
    /* ============================================================
       🎨 M4A1 카모 스킨 (일반 상점 · 20 골드 코인)
       ============================================================ */
    renderGoldShop() {
      this.syncCoinChips();
      this.syncGoldShopTabs();
      const body = $('goldShopBody');
      if (!body) return;
      const defs = this.camoDefs();
      const have = this.goldCoins();
      const price = M4_SKIN_PRICE;
      /* 무기 칸 — 총기류(AWP · AK-47) · 근접 무기(카람빗) */
      if (this.goldShopTab() === 'weapon') {
        body.innerHTML = this.goldShopAwpCard(have) + this.goldShopAkCard(have) + this.goldShopKarambitCard(have) + this.goldShopDeagleCard(have) + this.goldShopWebShooterCard(have);
        return;
      }
      /* 스킨 칸 — 🕷️ WebSuit (1억 골드) + M4A1 카모 4종 */
      body.innerHTML = this.goldShopWebSuitCard(have) + (Object.keys(defs).map((id) => {
        const d = defs[id];
        const equipped = this.settings.skin === id;
        const owned = this.m4SkinsOwned().indexOf(id) >= 0;
        const short = have < price;
        let foot;
        if (equipped) {
          foot = '<span class="shop-state">장착 중</span>' +
            '<button class="go ghost" data-gold-unequip="1" type="button">기본으로</button>';
        } else if (owned) {
          foot = '<span class="shop-state owned">보유 중</span>' +
            '<button class="go" data-gold-equip="' + id + '" type="button">장착하기</button>';
        } else {
          foot = '<button class="go buy' + (short ? ' short' : '') + '" data-gold-buy="' + id + '" type="button" aria-label="' + d.name + ' ' + price + '코인에 사기">' + goldHTML(price) + '</button>' +
            (short ? '<span class="shop-note">' + (price - have) + '코인 더 모으면 살 수 있어요</span>' : '');
        }
        return '<div class="shop-card' + (equipped ? ' on' : '') + '">' +
            '<div class="shop-shot"><img src="assets/inv-m4-' + id + '.png?v=' + ASSET_V + '" alt="' + d.name + '" draggable="false"></div>' +
            '<div class="shop-mid">' +
              '<div class="shop-line"><b class="shop-name">' + d.name + '</b></div>' +
              '<div class="shop-foot">' + foot + '</div>' +
            '</div>' +
          '</div>';
      }).join('') || '<p class="inv-empty">지금은 살 수 있는 스킨이 없어요</p>');
    }
    /* 🎯 일반 상점 맨 위 — AWP (1000 골드 코인) 카드 */
    goldShopAwpCard(have) {
      const owned = !!this.profile.awpUnlocked;
      const on = this.weapon === 'awp';
      const short = have < AWP_PRICE;
      let foot;
      if (on) {
        foot = '<span class="shop-state">장착 중</span>' +
          '<button class="go ghost" data-awp-unequip="1" type="button">M4A1 로</button>';
      } else if (owned) {
        foot = '<span class="shop-state owned">보유 중</span>' +
          '<button class="go" data-awp-equip="1" type="button">장착하기</button>';
      } else {
        foot = '<button class="go buy' + (short ? ' short' : '') + '" data-awp-buy="1" type="button" aria-label="AWP ' + AWP_PRICE + '코인에 사기">' + goldHTML(AWP_PRICE) + '</button>' +
          (short ? '<span class="shop-note">' + (AWP_PRICE - have) + '코인 더 모으면 살 수 있어요</span>' : '');
      }
      return '<div class="shop-card awp' + (on ? ' on' : '') + '">' +
          '<div class="shop-shot awp"><img src="assets/inv-awp.png?v=' + ASSET_V + '" alt="AWP" draggable="false"></div>' +
          '<div class="shop-mid">' +
            '<div class="shop-line"><b class="shop-name">AWP <i class="shop-tag">저격총</i></b></div>' +
            '<div class="shop-foot">' + foot + '</div>' +
          '</div>' +
        '</div>';
    }
    /* 🔫 AK-47 카드 (2500 골드 코인) */
    goldShopAkCard(have) {
      return this.goldShopWeaponCard({
        id: 'ak47', name: 'AK-47', tag: '돌격소총', cls: 'ak', img: 'assets/inv-ak47.png',
        price: AK47_PRICE, owned: !!this.profile.ak47Unlocked, on: this.weapon === 'ak47', have: have,
        altTo: 'M4A1 로'
      });
    }
    /* 🔪 카람빗 카드 (1500 골드 코인) */
    goldShopKarambitCard(have) {
      return this.goldShopWeaponCard({
        id: 'karambit', name: '카람빗', tag: '근접', cls: 'karambit', img: 'assets/inv-karambit.png',
        price: KARAMBIT_PRICE, owned: !!this.profile.karambitUnlocked, on: this.weapon === 'karambit', have: have,
        altTo: 'M4A1 로'
      });
    }
    /* 🔫 데저트 이글 카드 (3000 골드 코인) */
    goldShopDeagleCard(have) {
      return this.goldShopWeaponCard({
        id: 'deagle', name: '데저트 이글', tag: '.50 AE 권총', cls: 'deagle', img: 'assets/inv-deagle.png',
        price: DEAGLE_PRICE, owned: !!this.profile.deagleUnlocked, on: this.weapon === 'deagle', have: have,
        altTo: 'M4A1 로'
      });
    }
    /* 🕷️ WebSuit 카드 (일반 상점 · 스킨 탭 · 1억 골드) */
    goldShopWebSuitCard(have) {
      const owned = !!this.profile.websuitUnlocked;
      const on = this.charSkinId() === 'websuit';
      const short = have < WEBSUIT_PRICE;
      const price = WEBSUIT_PRICE.toLocaleString('ko-KR');
      let foot;
      if (on) {
        foot = '<span class="shop-state">장착 중</span>' +
          '<button class="go ghost" data-websuit-unequip="1" type="button">기본 복장으로</button>';
      } else if (owned) {
        foot = '<span class="shop-state owned">보유 중</span>' +
          '<button class="go" data-websuit-equip="1" type="button">장착하기</button>';
      } else {
        foot = '<button class="go buy' + (short ? ' short' : '') + '" data-websuit-buy="1" type="button" aria-label="WebSuit ' + price + '코인에 사기">' + goldHTML(price) + '</button>' +
          (short ? '<span class="shop-note">' + (WEBSUIT_PRICE - have).toLocaleString('ko-KR') + '코인 더 모으면 살 수 있어요</span>' : '');
      }
      return '<div class="shop-card websuit' + (on ? ' on' : '') + '">' +
          '<div class="shop-shot websuit"><img src="assets/inv-websuit.png?v=' + ASSET_V + '" alt="WebSuit" draggable="false"></div>' +
          '<div class="shop-mid">' +
            '<div class="shop-line"><b class="shop-name">WebSuit <i class="shop-tag">캐릭터 스킨</i></b></div>' +
            '<div class="shop-foot">' + foot + '</div>' +
          '</div>' +
        '</div>';
    }
    /* 🕷️ 웹 슈터 카드 (일반 상점 · 무기 탭 · 1억 골드) */
    goldShopWebShooterCard(have) {
      return this.goldShopWeaponCard({
        id: 'webshooter', name: '웹 슈터', tag: '거미줄 ∞', cls: 'webshooter', img: 'assets/inv-webshooter.png',
        price: WEBSHOOTER_PRICE, owned: !!this.profile.webshooterUnlocked, on: this.weapon === 'webshooter', have: have,
        altTo: 'M4A1 로'
      });
    }
    /* 일반 상점 무기 카드 한 장 — AWP 카드와 같은 골격(이름 · 태그 · 가격 버튼) */
    goldShopWeaponCard(o) {
      const short = o.have < o.price;
      let foot;
      if (o.on) {
        foot = '<span class="shop-state">장착 중</span>' +
          '<button class="go ghost" data-' + o.id + '-unequip="1" type="button">' + (o.altTo || 'M4A1 로') + '</button>';
      } else if (o.owned) {
        foot = '<span class="shop-state owned">보유 중</span>' +
          '<button class="go" data-' + o.id + '-equip="1" type="button">장착하기</button>';
      } else {
        const pTxt = Number(o.price).toLocaleString('ko-KR');
        foot = '<button class="go buy' + (short ? ' short' : '') + '" data-' + o.id + '-buy="1" type="button" aria-label="' + o.name + ' ' + pTxt + '코인에 사기">' + goldHTML(pTxt) + '</button>' +
          (short ? '<span class="shop-note">' + (o.price - o.have).toLocaleString('ko-KR') + '코인 더 모으면 살 수 있어요</span>' : '');
      }
      return '<div class="shop-card ' + o.cls + (o.on ? ' on' : '') + '">' +
          '<div class="shop-shot ' + o.cls + '"><img src="' + o.img + '?v=' + ASSET_V + '" alt="' + o.name + '" draggable="false"></div>' +
          '<div class="shop-mid">' +
            '<div class="shop-line"><b class="shop-name">' + o.name + ' <i class="shop-tag">' + o.tag + '</i></b></div>' +
            '<div class="shop-foot">' + foot + '</div>' +
          '</div>' +
        '</div>';
    }
    /* 💰 일반 상점 무기 공통 구매 — 골드 코인을 깎고 해금 + 바로 장착 (로컬 · 서버 동기화) */
    buyGoldWeapon(id) {
      const CONF = {
        awp:      { price: AWP_PRICE,      field: 'awpUnlocked',      name: 'AWP',      msg: '🎯 AWP 를 샀어요!' },
        ak47:     { price: AK47_PRICE,     field: 'ak47Unlocked',     name: 'AK-47',    msg: '🔫 AK-47 을 샀어요!' },
        karambit: { price: KARAMBIT_PRICE, field: 'karambitUnlocked', name: '카람빗', msg: '🔪 카람빗을 샀어요!' },
        deagle:   { price: DEAGLE_PRICE,   field: 'deagleUnlocked',   name: '데저트 이글', msg: '🔫 데저트 이글을 샀어요!' },
        webshooter: { price: WEBSHOOTER_PRICE, field: 'webshooterUnlocked', name: '웹 슈터', msg: '🕷️ 웹 슈터를 샀어요!' }
      };
      const c = CONF[id];
      if (!c) return false;
      if (this.profile[c.field]) return this.equipWeapon(id);
      const have = this.goldCoins();
      if (have < c.price) {
        this.toast('골드 코인이 모자라요 · ' + c.name + ' 은 ' + c.price.toLocaleString('ko-KR') + '코인, 지금 ' + have.toLocaleString('ko-KR') + '코인이에요', 2800);
        this.audio.ui();
        return false;
      }
      this.profile.goldCoins = have - c.price;
      this.profile[c.field] = true;
      this.settings.weapon = id;
      this._equipLockUntil = Date.now() + 20000;
      try { localStorage.setItem('lsfps_web_profile', JSON.stringify(this.profile)); } catch (e) {}
      this.saveSettings();
      this.applyWeapon();
      this.syncCoinChips();
      this.queueCloudSync(600);
      this.renderGoldShop();
      this.refreshWardrobeUI();
      this.audio.kill();
      this.toast(c.msg + ' 인벤토리 · 소총 에서 언제든 바꿀 수 있어요', 3000);
      return true;
    }
    /* 🎯 AWP 구매 — 1000 골드 코인 차감 + 해금 + 바로 장착 (로컬 · 서버 동기화) */
    buyAwp() {
      if (this.profile.awpUnlocked) return this.equipWeapon('awp');
      const have = this.goldCoins();
      if (have < AWP_PRICE) {
        this.toast('골드 코인이 모자라요 · AWP 는 ' + AWP_PRICE + '코인, 지금 ' + have + '코인이에요', 2800);
        this.audio.ui();
        return false;
      }
      this.profile.goldCoins = have - AWP_PRICE;
      this.profile.awpUnlocked = true;
      this.settings.weapon = 'awp';
      this._equipLockUntil = Date.now() + 20000;
      try { localStorage.setItem('lsfps_web_profile', JSON.stringify(this.profile)); } catch (e) {}
      this.saveSettings();
      this.applyWeapon();
      this.syncCoinChips();
      this.queueCloudSync(600);
      this.renderGoldShop();
      this.refreshWardrobeUI();
      this.audio.kill();
      this.toast('🎯 AWP 를 샀어요! 인벤토리 · 소총 에서 언제든 바꿀 수 있어요', 3000);
      return true;
    }
    /* 🕷️ WebSuit 구매 — 1억 골드 코인 + 보유 저장 + 바로 장착 */
    buyWebSuit() {
      if (this.profile.websuitUnlocked) return this.equipCharSkin('websuit');
      const have = this.goldCoins();
      if (have < WEBSUIT_PRICE) {
        this.toast('골드 코인이 모자라요 · WebSuit 은 ' + WEBSUIT_PRICE.toLocaleString('ko-KR') + '코인, 지금 ' + have.toLocaleString('ko-KR') + '코인이에요', 3000);
        this.audio.ui();
        return false;
      }
      this.profile.goldCoins = have - WEBSUIT_PRICE;
      this.profile.websuitUnlocked = true;
      this.settings.charSkin = 'websuit';
      this._equipLockUntil = Date.now() + 20000;
      try { localStorage.setItem('lsfps_web_profile', JSON.stringify(this.profile)); } catch (e) {}
      this.saveSettings();
      this.applyCharSkin();
      this.syncCoinChips();
      this.queueCloudSync(600);
      this.renderGoldShop();
      this.refreshWardrobeUI();
      this.audio.kill();
      this.toast('🕷️ WebSuit 을 샀어요! 인벤토리 · 캐릭터 에서 언제든 바꿀 수 있어요', 3000);
      return true;
    }
    /* 카모 스킨 구매 — 100 골드 코인 + 보유 저장 + 바로 장착 */
    buyM4Skin(id) {
      const defs = this.camoDefs();
      if (!defs[id]) return false;
      if (this.m4SkinsOwned().indexOf(id) >= 0) return this.equipM4Skin(id);
      const price = M4_SKIN_PRICE;
      const have = this.goldCoins();
      if (have < price) {
        this.toast('골드 코인이 모자라요 · ' + defs[id].name + ' 은 ' + price + '코인, 지금 ' + have + '코인이에요', 2800);
        this.audio.ui();
        return false;
      }
      this.profile.goldCoins = have - price;
      this.profile.m4Skins = this.m4SkinsOwned().concat([id]);
      try { localStorage.setItem('lsfps_web_profile', JSON.stringify(this.profile)); } catch (e) {}
      this.settings.skin = id;
      this._equipLockUntil = Date.now() + 20000;
      this.saveSettings();
      this.applySkin();
      this.syncCoinChips();
      this.queueCloudSync(600);
      this.renderGoldShop();
      this.refreshWardrobeUI();
      this.toast('🎨 ' + defs[id].name + ' 스킨을 샀어요! M4A1 에 바로 입혔어요', 2600);
      return true;
    }
    openInventory(back) {
      this._invBack = back || 'lobbyScreen';
      this._m4Detail = false;
      if ($('invGunDetail')) $('invGunDetail').classList.add('hidden');
      if ($('invTabs')) $('invTabs').classList.remove('hidden');
      if ($('invGrid')) $('invGrid').classList.remove('hidden');
      this.renderInventory();
      this.showScreen('invModal');
      this.audio.ui();
    }
    renderInventory() {
      this.syncCoinChips();
      const grid = $('invGrid');
      if (!grid) return;
      if ($('invAttendNote')) $('invAttendNote').textContent = '🎄 출석 ' + this.claimedDays() + ' / ' + ATTEND_MAX + '일';

      /* ---- 카테고리 탭 (소총 · 캐릭터) — 보유한 것만 뜨다 ---- */
      const tab = this._invTab === 'char' ? 'char' : 'gun';
      const tabBox = $('invTabs');
      if (tabBox) {
        tabBox.querySelectorAll('[data-invtab]').forEach((b) => {
          b.classList.toggle('on', b.getAttribute('data-invtab') === tab);
        });
      }
      const cards = [];
      if (tab === 'gun') {
        const cur = this.weapon || 'm4a1';
        const skinLbl = this.m4SkinLabel();
        cards.push({ kind: 'gun', id: 'm4a1', name: 'M4A1',
          img: this.settings.skin === 'xmas' && this.skinAllowed('xmas') ? 'assets/inv-m4-xmas.png' : 'assets/inv-m4a1.png',
          on: cur === 'm4a1', sub: skinLbl === '기본' ? '' : skinLbl });
        /* 🔫 AK-47 — 사기 전에는 잠금 카드 (누르면 일반 상점) */
        const akOk = this.weaponAllowed('ak47');
        cards.push({
          kind: 'gun', id: 'ak47', name: 'AK-47', img: 'assets/inv-ak47.png',
          on: cur === 'ak47' && akOk, locked: !akOk,
          sub: akOk ? '7.62×39mm' : '🔒 ' + AK47_PRICE + '코인'
        });
        /* 🎯 AWP — 사기 전에는 잠금 카드로 보이고, 누르면 일반 상점으로 간다 */
        const awpOk = this.weaponAllowed('awp');
        const awpSkinTxt = this.awpSkinId() === 'xmas' ? '🎄 크리스마스' : '';
        cards.push({
          kind: 'gun', id: 'awp', name: 'AWP', img: this.awpSkinId() === 'xmas' ? 'assets/awp-xmas.png' : 'assets/inv-awp.png',
          on: cur === 'awp' && awpOk, locked: !awpOk,
          sub: awpOk ? awpSkinTxt : '🔒 ' + AWP_PRICE + '코인'
        });
        /* 🔫 데저트 이글 — 사기 전에는 잠금 카드 */
        const dgOk = this.weaponAllowed('deagle');
        cards.push({
          kind: 'gun', id: 'deagle', name: '데저트 이글', img: 'assets/inv-deagle.png',
          on: cur === 'deagle' && dgOk, locked: !dgOk,
          sub: dgOk ? '.50 AE · 7발' : '🔒 ' + DEAGLE_PRICE + '코인'
        });
        /* 🕷️ 웹 슈터 — 사기 전에는 잠금 카드 */
        const wsOk = this.weaponAllowed('webshooter');
        cards.push({
          kind: 'gun', id: 'webshooter', name: '웹 슈터', img: 'assets/inv-webshooter.png',
          on: cur === 'webshooter' && wsOk, locked: !wsOk,
          sub: wsOk ? '거미줄 ∞ · 속박/스윙' : '🔒 ' + WEBSHOOTER_PRICE.toLocaleString('ko-KR') + '코인'
        });
        /* 🔪 카람빗 — 근접 무기 (사기 전에는 잠금 카드) */
        const karOk = this.weaponAllowed('karambit');
        cards.push({
          kind: 'gun', id: 'karambit', name: '카람빗', img: 'assets/inv-karambit.png',
          on: cur === 'karambit' && karOk, locked: !karOk,
          sub: karOk ? '근접 · 백스탭' : '🔒 ' + KARAMBIT_PRICE + '코인'
        });
        if (this.weaponAllowed('snowball')) {
          cards.push({ kind: 'gun', id: 'snowball', name: '스노우볼 건', img: 'assets/inv-snowball.png', on: cur === 'snowball' });
        }
      } else {
        const cur = this.charSkinId();
        cards.push({ kind: 'char', id: 'default', name: '기본', img: 'assets/inv-default.png', on: cur === 'default' });
        if (this.charSkinAllowed('santa')) {
          cards.push({ kind: 'char', id: 'santa', name: '산타 스킨', img: 'assets/inv-santa.png', on: cur === 'santa' });
        }
        if (this.charSkinAllowed('websuit')) {
          cards.push({ kind: 'char', id: 'websuit', name: 'WebSuit', img: 'assets/inv-websuit.png', on: cur === 'websuit' });
        } else {
          cards.push({ kind: 'char', id: 'websuit', name: 'WebSuit', img: 'assets/inv-websuit.png', locked: true, sub: '🔒 ' + WEBSUIT_PRICE.toLocaleString('ko-KR') + '코인' });
        }
      }
      grid.innerHTML = '';
      if (!cards.length) {
        const p = document.createElement('p');
        p.className = 'inv-empty';
        p.textContent = tab === 'gun' ? '아직 보유한 소총이 없어요' : '아직 보유한 캐릭터가 없어요';
        grid.appendChild(p);
        return;
      }
      for (const c of cards) {
        const d = document.createElement('div');
        d.className = 'inv-card' + (c.on ? ' on' : '') + (c.locked ? ' locked' : '');
        d.setAttribute('role', 'button');
        d.setAttribute('tabindex', '0');
        d.setAttribute(c.kind === 'gun' ? 'data-inv-gun' : 'data-inv-char', c.id);
        d.innerHTML = '<img class="inv-shot" src="' + c.img + '?v=' + ASSET_V + '" alt="' + c.name + '" draggable="false">' +
          '<span class="inv-name">' + c.name + '</span>' +
          (c.sub ? '<span class="inv-skin-tag">' + c.sub + '</span>' : '') +
          (c.locked ? '<span class="inv-on-tag lock">🔒</span>' : '') +
          (c.on ? '<span class="inv-on-tag">장착 중</span>' : '');
        grid.appendChild(d);
      }
    }
    setInvTab(tab) {
      this._invTab = tab === 'char' ? 'char' : 'gun';
      this.closeM4Detail(true);
      this.renderInventory();
      this.audio.ui();
    }

    /* ============================================================
       🔫 M4A1 상세 · 스킨 고르기 (인벤토리 소총 탭)
       ============================================================ */
    openM4Detail(gun) {
      if (!$('invGunDetail')) return;
      this._detailGun = gun === 'awp' ? 'awp' : 'm4a1';
      this._m4Detail = true;
      $('invGunDetail').classList.remove('hidden');
      if ($('invTabs')) $('invTabs').classList.add('hidden');
      if ($('invGrid')) $('invGrid').classList.add('hidden');
      this.renderM4Detail();
      this.audio.ui();
    }
    closeM4Detail(quiet) {
      if (!$('invGunDetail') || !this._m4Detail) return;
      this._m4Detail = false;
      $('invGunDetail').classList.add('hidden');
      if ($('invTabs')) $('invTabs').classList.remove('hidden');
      if ($('invGrid')) $('invGrid').classList.remove('hidden');
      if (!quiet) this.audio.ui();
    }
    renderM4Detail() {
      const isAwp = this._detailGun === 'awp';
      const list = isAwp ? this.awpSkinList() : this.m4SkinList();
      const curId = isAwp ? this.awpSkinId() : this.settings.skin;
      if ($('igdShot')) {
        const cur = list.find(s => s.id === curId) || list[0];
        $('igdShot').src = cur.img + '?v=' + ASSET_V;
      }
      if ($('igdName')) $('igdName').textContent = isAwp ? 'AWP' : 'M4A1';
      if ($('igdSub')) $('igdSub').textContent = isAwp
        ? '볼트액션 저격총 · .338 Lapua · ' + this.awpSkinLabel()
        : '돌격소총 · 5.56×45mm · ' + this.m4SkinLabel();
      if ($('igdSecTitle')) $('igdSecTitle').textContent = isAwp ? 'AWP 스킨' : 'M4A1 스킨';
      const eq = $('igdEquip');
      if (eq) {
        const on = this.weapon === (isAwp ? 'awp' : 'm4a1');
        eq.classList.toggle('on', on);
        eq.textContent = on ? '장착 중' : '장착하기';
      }
      if ($('igdSkinCount')) {
        const owned = list.filter(s => s.owned).length;
        $('igdSkinCount').textContent = owned + ' / ' + list.length + ' 보유';
      }
      const grid = $('igdSkins');
      if (!grid) return;
      grid.innerHTML = list.map((s) => {
        const on = curId === s.id;
        const lock = !s.owned;
        const note = on ? '장착 중' : (lock ? '🔒 ' + (isAwp ? this.awpXmasPrice() : M4_SKIN_PRICE) + '코인' : (s.id === 'default' ? '기본' : '눌러서 입기'));
        return '<button class="igd-skin' + (on ? ' on' : '') + (lock ? ' lock' : '') + '" type="button" data-m4skin="' + s.id + '" title="' + s.name + '">' +
            '<img src="' + s.img + '?v=' + ASSET_V + '" alt="' + s.name + '" draggable="false">' +
            '<span>' + s.name + '</span><i>' + note + '</i></button>';
      }).join('');
    }

    /* ============================================================
       🎁 크리스마스 상점 — 산타 스킨 60코인
       ============================================================ */
    santaPrice() { return 60; }
    renderShop() {
      this.syncCoinChips();
      const body = $('shopBody');
      if (!body) return;
      const price = this.santaPrice();
      const have = this.coins();
      const owned = !!this.profile.santaUnlocked;
      const on = this.charSkinId() === 'santa';
      const short = have < price;
      let foot;
      if (on) {
        foot = '<span class="shop-state">장착 중</span>' +
          '<button class="go ghost" data-shop-unequip="santa" type="button">기본 복장으로</button>';
      } else if (owned) {
        foot = '<span class="shop-state owned">보유 중</span>' +
          '<button class="go" data-shop-equip="santa" type="button">장착하기</button>';
      } else {
        foot = '<button class="go" data-shop-buy="santa" type="button">' + price + '코인에 사기</button>' +
          (short ? '<span class="shop-note">' + (price - have) + '코인 더 모으면 살 수 있어요</span>' : '');
      }
      /* 🎄 크리스마스 AWP — 100 크리스마스 코인 (AWP 를 먼저 보유해야 한다) */
      const aPrice = this.awpXmasPrice();
      const aOwned = this.awpSkinAllowed();
      const aOn = this.awpSkinId() === 'xmas';
      const aShort = have < aPrice;
      const aHasGun = this.weaponAllowed('awp');
      let aFoot;
      if (aOn) {
        aFoot = '<span class="shop-state">장착 중</span>' +
          '<button class="go ghost" data-shop-aunequip="awp-xmas" type="button">기본 AWP 로</button>';
      } else if (aOwned) {
        aFoot = '<span class="shop-state owned">보유 중</span>' +
          '<button class="go" data-shop-aequip="awp-xmas" type="button">장착하기</button>';
      } else if (!aHasGun) {
        aFoot = '<span class="shop-note">🎯 AWP 를 먼저 사야 스킨을 쓸 수 있어요 (일반 상점 ' + AWP_PRICE + '코인)</span>';
      } else {
        aFoot = '<button class="go" data-shop-abuy="awp-xmas" type="button">' + aPrice + '코인에 사기</button>' +
          (aShort ? '<span class="shop-note">' + (aPrice - have) + '코인 더 모으면 살 수 있어요</span>' : '');
      }
      body.innerHTML =
        '<div class="shop-card' + (on ? ' on' : '') + '">' +
          '<div class="shop-shot"><img src="assets/inv-santa.png?v=' + ASSET_V + '" alt="산타 스킨" draggable="false"></div>' +
          '<div class="shop-mid">' +
            '<div class="shop-line"><b class="shop-name">산타 스킨</b>' +
              '<span class="shop-price' + ((!owned && short) ? ' short' : '') + '">' + COIN_SVG + ' ' + price + '코인</span></div>' +
            '<p class="shop-desc">빨간 코트에 흰 털 단, 금색 버클 벨트, 덥수룩한 흰 수염과 방울 모자 — 크리스마스 한정 캐릭터 스킨</p>' +
            '<div class="shop-foot">' + foot + '</div>' +
          '</div>' +
        '</div>' +
        '<div class="shop-card' + (aOn ? ' on' : '') + '">' +
          '<div class="shop-shot"><img src="assets/awp-xmas.png?v=' + ASSET_V + '" alt="크리스마스 AWP" draggable="false"></div>' +
          '<div class="shop-mid">' +
            '<div class="shop-line"><b class="shop-name">🎄 크리스마스 AWP</b>' +
              '<span class="shop-price' + ((!aOwned && aShort) ? ' short' : '') + '">' + COIN_SVG + ' ' + aPrice + '코인</span></div>' +
            '<p class="shop-desc">진홍 스톡에 솔잎색 리시버, 금색 트림과 지팡이 사탕 줄무늬 — 반짝이는 전구와 흔들리는 별 참, 축제색 .338 예광탄까지. 크리스마스 한정 AWP 스킨</p>' +
            '<div class="shop-foot">' + aFoot + '</div>' +
          '</div>' +
        '</div>';
    }
    /* 산타 스킨 구매 — 60코인 차감 + 해금 + 바로 장착 (로컬 저장 · 서버 owned_skins 동기화) */
    buySantaSkin() {
      const price = this.santaPrice();
      if (this.profile.santaUnlocked) return this.equipCharSkin('santa');
      const have = this.coins();
      if (have < price) {
        this.toast('코인이 조금 모자라요 · 산타 스킨은 ' + price + '코인, 지금 ' + have + '코인이에요', 2800);
        this.audio.ui();
        return false;
      }
      this.profile.coins = have - price;
      this.profile.santaUnlocked = true;
      this.settings.charSkin = 'santa';
      this._equipLockUntil = Date.now() + 20000;
      try { localStorage.setItem('lsfps_web_profile', JSON.stringify(this.profile)); } catch (e) {}
      this.saveSettings();
      this.applyCharSkin();
      this.syncCoinChips();
      this.refreshWardrobeUI();
      this.toast('🎅 산타 스킨을 샀어요! 바로 입었어요', 2600);
      return true;
    }
    /* 🎄 크리스마스 AWP 구매 — 100 크리스마스 코인 차감 + 해금 + 바로 장착 */
    buyAwpXmas() {
      const price = this.awpXmasPrice();
      if (this.profile.awpXmasUnlocked) return this.equipAwpSkin('xmas');
      if (!this.weaponAllowed('awp')) {
        this.toast('🎯 AWP 를 먼저 사야 크리스마스 스킨을 쓸 수 있어요', 2600);
        this.openGoldShop();
        return false;
      }
      const have = this.coins();
      if (have < price) {
        this.toast('코인이 조금 모자라요 · 크리스마스 AWP 는 ' + price + '코인, 지금 ' + have + '코인이에요', 2800);
        this.audio.ui();
        return false;
      }
      this.profile.coins = have - price;
      this.profile.awpXmasUnlocked = true;
      this.settings.awpSkin = 'xmas';
      this.settings.weapon = 'awp';
      this._equipLockUntil = Date.now() + 20000;
      try { localStorage.setItem('lsfps_web_profile', JSON.stringify(this.profile)); } catch (e) {}
      this.saveSettings();
      this.applyWeapon();
      this.syncCoinChips();
      this.refreshWardrobeUI();
      this.toast('🎄 크리스마스 AWP 를 샀어요! 바로 들었어요', 2800);
      return true;
    }

    /* ============================================================
       💵 인게임 재화 · 🛒 보급 상점 (아레나 상점 NPC)
       ============================================================ */
    /* 지금 판에서 상점을 쓸 수 있는가 — 아레나 웨이브전(싱글·협동)·샌드박스 */
    canUseGameShop() {
      return this.mapId === 'arena' && !!this.world && !!this.world.shopSpot &&
        (this.isWaveMode() || this.mode === 'sandbox');
    }
    /* 상점 NPC 와의 2D 거리(m) */
    shopDist() {
      const sp = this.world && this.world.shopSpot;
      if (!sp) return 9999;
      return Math.hypot(this.P.pos.x - sp.x, this.P.pos.z - sp.z);
    }
    shopInRange() {
      return this.state === 'playing' && !this.P.dead && this.canUseGameShop() &&
        this.shopDist() <= SHOP_RANGE && Math.abs(this.P.pos.y) < 2.4;
    }
    /* 재화 증감 — HUD 칩을 바로 갱신하고 반짝인다 */
    addCash(n) {
      n = Math.round(Number(n) || 0);
      if (!n) return;
      this.cash = Math.max(0, this.cash + n);
      this.syncCashHUD(true, n);
      if (this.shopOpen) this.renderGameShop();
    }
    syncCashHUD(force, delta) {
      const chip = $('cashChip'), num = $('cashNum');
      if (!chip || !num) return;
      const show = this.state === 'playing' && this.canUseGameShop();
      chip.classList.toggle('hidden', !show);
      if (num.textContent !== String(this.cash)) num.textContent = this.cash;
      if (delta) {
        chip.classList.toggle('spend', delta < 0);
        chip.classList.remove('gain'); void chip.offsetWidth; chip.classList.add('gain');
        clearTimeout(this._cashT);
        this._cashT = setTimeout(() => { chip.classList.remove('gain'); chip.classList.remove('spend'); }, 620);
      }
    }
    /* 상점 NPC — 가까우면 몸을 플레이어 쪽으로 조금 돌리고, 상점 버튼을 띄운다 */
    updateShopNpc(dt) {
      const sol = this.world && this.world.shopNpc;
      const near = this.shopInRange();
      if (sol && near) {
        const sp = this.world.shopSpot;
        const want = Math.atan2(this.P.pos.x - sp.x, this.P.pos.z - sp.z);
        sol.group.rotation.y = U.angLerp(sol.group.rotation.y, want, Math.min(1, dt * 2.2));
      }
      if (near !== this._shopNear) {
        this._shopNear = near;
        if ($('shopPrompt')) $('shopPrompt').classList.toggle('hidden', !near || this.shopOpen);
      }
      this.syncCashHUD();
      if (!near && this.shopOpen) this.closeGameShop(true);
    }
    openGameShop() {
      if (!this.shopInRange()) return false;
      this.shopOpen = true;
      /* 사격·조준이 눌린 채로 열리면 그대로 발사되지 않게 푼다 */
      this.input.fire = false; this.input.ads = false;
      this.P.ads = false; this.vm.ads = 0; this.vm.adsTarget = 0;
      if (this.vm.setADS) this.vm.setADS(false);
      if (document.pointerLockElement) { try { document.exitPointerLock(); } catch (e) {} }
      this.renderGameShop();
      const m = $('inGameShopModal');
      if (m) { m.classList.add('on'); m.setAttribute('aria-hidden', 'false'); }
      if ($('shopPrompt')) $('shopPrompt').classList.add('hidden');
      this.audio.ui();
      return true;
    }
    closeGameShop(silent) {
      if (!this.shopOpen) return;
      this.shopOpen = false;
      const m = $('inGameShopModal');
      if (m) { m.classList.remove('on'); m.setAttribute('aria-hidden', 'true'); }
      if ($('shopPrompt')) $('shopPrompt').classList.toggle('hidden', !this._shopNear);
      if (!silent) this.audio.ui();
      if (this.state === 'playing' && !U.isTouch()) this.lockPointer();
    }
    /* 상점 품목 — 가격과 지금 상태(가득 참)까지 */
    gameShopItems() {
      return [
        { id: 'med', name: '메드킷', price: SHOP_PRICES.med, cls: 'med',
          desc: '체력 +30 — 사면 바로 사용합니다',
          full: this.P.hp >= MAXHP, fullNote: '체력이 가득' },
        { id: 'drink', name: '드링크', price: SHOP_PRICES.drink, cls: 'drink',
          desc: '기력 +35 — 사면 바로 마십니다',
          full: this.P.stamina >= 100, fullNote: '기력이 가득' }
      ];
    }
    shopThumb(kind) {
      if (kind === 'med') {
        return '<svg viewBox="0 0 48 48" aria-hidden="true">' +
          '<rect x="7" y="12" width="34" height="25" rx="3.5" fill="#f1f5f9" stroke="#cbd5e1" stroke-width="1.6"/>' +
          '<path d="M7 16.5h34" stroke="#cbd5e1" stroke-width="1.6"/>' +
          '<rect x="24" y="17" width="3.4" height="15" fill="#e63946"/>' +
          '<rect x="18" y="22.8" width="15.4" height="3.4" fill="#e63946"/>' +
          '<rect x="19.5" y="7.5" width="9" height="4.5" rx="1.4" fill="#94a3b8"/>' +
          '</svg>';
      }
      if (kind === 'drink') {
        return '<svg viewBox="0 0 48 48" aria-hidden="true">' +
          '<rect x="17" y="10" width="14" height="30" rx="3" fill="#0ea5e9" stroke="#0369a1" stroke-width="1.4"/>' +
          '<rect x="17" y="21" width="14" height="7" fill="#0f172a"/>' +
          '<rect x="16" y="7.5" width="16" height="4" rx="1.6" fill="#facc15" stroke="#b45309" stroke-width="1.1"/>' +
          '<path d="M21 25h6" stroke="#facc15" stroke-width="2.2" stroke-linecap="round"/>' +
          '<path d="M24 34v-5M21.4 31.6 24 34l2.6-2.4" stroke="#e0f2fe" stroke-width="1.7" stroke-linecap="round" fill="none"/>' +
          '</svg>';
      }
      return '<svg viewBox="0 0 48 48" aria-hidden="true">' +
        '<path d="M17 8h9.5l3.5 4.5V38a3 3 0 0 1-3 3H17a3 3 0 0 1-3-3V11a3 3 0 0 1 3-3Z" fill="#2b3239" stroke="#0f1317" stroke-width="1.5"/>' +
        '<path d="M20.5 14h6.5" stroke="#5b666f" stroke-width="1.3"/>' +
        '<path d="M20.5 19h6.5" stroke="#5b666f" stroke-width="1.3"/>' +
        '<rect x="18" y="24" width="10" height="12" rx="1.4" fill="#f6c64b"/>' +
        '<path d="M20 26.5v7M23 26.5v7M26 26.5v7" stroke="#8a5c00" stroke-width="1.2"/>' +
        '<path d="M31 12h5.5v22l-2.75 4-2.75-4Z" fill="#eab308" stroke="#a16207" stroke-width="1.2"/>' +
        '</svg>';
    }
    renderGameShop() {
      const body = $('igsBody');
      if (!body) return;
      const have = this.cash;
      if ($('igsCash')) $('igsCash').innerHTML = CASH_HTML(have);
      body.innerHTML = this.gameShopItems().map((it) => {
        const short = have < it.price;
        const notes = [];
        if (short) notes.push(it.price - have + ' 더 모으면 살 수 있어요');
        if (it.full) notes.push(it.fullNote);
        return '<div class="shop-card">' +
            '<div class="shop-shot"><div class="igs-thumb ' + it.cls + '">' + this.shopThumb(it.id) + '</div></div>' +
            '<div class="shop-mid">' +
              '<div class="shop-line"><b class="shop-name">' + it.name + '</b>' +
                '<span class="shop-price' + (short ? ' short' : '') + '">' + CASH_HTML(it.price) + '</span></div>' +
              '<p class="shop-desc">' + it.desc + '</p>' +
              '<div class="shop-foot">' +
                '<button class="go" data-buy="' + it.id + '" type="button">' + it.price + '에 사기</button>' +
                (notes.length ? '<span class="shop-note">' + notes.join(' · ') + '</span>' : '') +
              '</div>' +
            '</div>' +
          '</div>';
      }).join('');
    }
    shopDeny(msg) {
      this.toast(msg, 2200);
      const p = $('inGameShopModal') && $('inGameShopModal').querySelector('.igs-panel');
      if (p) {
        p.classList.add('deny');
        clearTimeout(this._shopDenyT);
        this._shopDenyT = setTimeout(() => p.classList.remove('deny'), 320);
      }
      this.audio.ui();
      return false;
    }
    buyGameItem(kind) {
      if (!this.shopOpen) return false;
      const price = SHOP_PRICES[kind];
      if (!price) return false;
      if (this.cash < price) return this.shopDeny('재화가 부족해요 · ' + price + ' 필요 (지금 ' + this.cash + ')');
      if (kind === 'med') {
        if (this.P.hp >= MAXHP) return this.shopDeny('체력이 이미 가득 차 있어요');
        this.P.hp = Math.min(MAXHP, this.P.hp + 30);
        this.syncHurtBorder(); this.updateHP();
        this.pushFeed('🧰 메드킷 사용! 체력 +30', 'wave');
      } else if (kind === 'drink') {
        if (this.P.stamina >= 100) return this.shopDeny('기력이 이미 가득 차 있어요');
        this.P.stamina = Math.min(100, this.P.stamina + 35);
        if ($('stamNum')) $('stamNum').textContent = Math.round(this.P.stamina);
        this.pushFeed('🥤 드링크! 기력 +35', 'wave');
      }
      this.addCash(-price);
      this.renderGameShop();
      this.audio.ui();
      return true;
    }

    /* (나중에 다시 쓸 카드 화면) 무기 · 스킨 카드 */
    renderInventoryCards() {
      const grid = $('invGrid');
      if (!grid) return;
      this.syncCoinChips();
      if ($('invAttendNote')) $('invAttendNote').textContent = '🎄 출석 ' + this.claimedDays() + ' / ' + ATTEND_MAX + '일';

      /* ---- 무기 (M4A1 · 스노우볼 건) ---- */
      const wgrid = $('invWpnGrid');
      if (wgrid) {
        const sbOwned = !!this.profile.snowballUnlocked;
        const sbOpen = this.weaponAllowed('snowball');
        const sbDev = sbOpen && !sbOwned;
        const curW = this.weapon || 'm4a1';
        const wcards = [
          {
            id: 'm4a1', icon: '🔫', name: 'M4A1', locked: false,
            desc: '제식 카본 블랙 M4A1 · 연사 30발 · 처음부터 보유'
          },
          {
            id: 'snowball', icon: sbOpen ? '❄️' : '🔒', name: '스노우볼 건', locked: !sbOpen,
            desc: sbOpen
              ? (sbDev
                ? '하얀 원통 몸통 · 총구 속 눈덩이 · 당김대로 한 발씩 · <b>개발자 모드로 열림</b> (7일 출석 보상은 아니에요)'
                : '하얀 원통 몸통 · 총구 속 눈덩이 · 당김대로 한 발씩 · <b>출석 7일 보상</b>')
              : '🔒 <b>7일 출석</b> 보상으로 해금'
          }
        ];
        wgrid.innerHTML = '';
        for (const c of wcards) {
          const on = c.id === curW && !c.locked;
          const d = document.createElement('div');
          d.className = 'inv-card' + (on ? ' on' : '') + (c.locked ? ' locked' : '');
          let foot;
          if (c.locked) foot = '<button class="go ghost" data-inv-attend="1" type="button">🎄 출석 보러 가기</button>';
          else if (on) foot = '<span class="inv-tag">장착 중</span>';
          else foot = '<button class="go" data-inv-weapon="' + c.id + '" type="button">장착하기</button>';
          d.innerHTML = '<span class="inv-ic">' + c.icon + '</span>' +
            '<span class="inv-name">' + c.name + '</span>' + foot;
          wgrid.appendChild(d);
        }
      }

      const unlocked = this.skinAllowed('xmas');
      const devOnly = unlocked && !this.profile.xmasSkinUnlocked;
      const cur = (this.settings.skin === 'xmas' && unlocked) ? 'xmas' : 'default';
      const cards = [
        {
          id: 'default', icon: '🔫', name: 'M4A1 기본 스킨',
          desc: '제식 카본 블랙 M4A1 · 처음부터 보유', locked: false
        },
        {
          id: 'xmas', icon: unlocked ? '🎄' : '🔒', name: 'M4A1 크리스마스 스킨',
          desc: unlocked
            ? (devOnly
              ? '빨강·솔잎 초록·금색 장식 · <b>개발자 모드로 열림</b> (출석 14일 보상은 아니에요)'
              : '빨강·솔잎 초록·금색 장식 · <b>출석 14일 보상</b>')
            : '🔒 <b>14일 출석</b> 보상으로 해금',
          locked: !unlocked
        }
      ];
      grid.innerHTML = '';
      for (const c of cards) {
        const on = c.id === cur && !c.locked;
        const d = document.createElement('div');
        d.className = 'inv-card' + (on ? ' on' : '') + (c.locked ? ' locked' : '');
        let foot;
        if (c.locked) foot = '<button class="go ghost" data-inv-attend="1" type="button">🎄 출석 보러 가기</button>';
        else if (on) foot = '<span class="inv-tag">장착 중</span>';
        else foot = '<button class="go" data-inv-equip="' + c.id + '" type="button">장착하기</button>';
        d.innerHTML = '<span class="inv-ic">' + c.icon + '</span>' +
          '<span class="inv-name">' + c.name + '</span>' + foot;
        grid.appendChild(d);
      }
    }
    equipSkin(id) {
      const want = id === 'xmas' ? 'xmas' : 'default';
      if (want === 'xmas' && !this.skinAllowed('xmas')) {
        this.toast('🎄 14일 출석 보상으로 해금돼요!', 2400);
        this.openAttendance('invModal');
        return false;
      }
      this.settings.skin = want;
      /* 방금 고른 스킨을 서버의 예전 값이 되돌리지 않게 잠가 둔다 */
      this._equipLockUntil = Date.now() + 20000;
      this.applySkin();
      this.saveSettings();
      this.audio.ui();
      this.toast(this.settings.skin === 'xmas' ? '🎄 크리스마스 스킨 장착!' : '기본 M4A1 스킨 장착', 1800);
      return true;
    }

    /* ============================================================
       MAP
       ============================================================ */
    /* 맵을 새로 건설한다 (이전 맵은 통째로 걷어냄) */
    loadMap(id, persist) {
      const next = LSF.World.isMap(id) ? id : 'arena';
      if (this.world && this.world.mapId === next && this.world.root) {
        this.mapId = next;
      } else {
        if (this.world && this.world.dispose) this.world.dispose();
        this.world = new LSF.World(this.scene, next);
        this.mapId = next;
      }
      if (persist !== false) {
        this.settings.map = next;
        this.saveSettings();
      }
      this.syncMapUI();
      this.applyGfx(true);
      return this.world;
    }

    /* 로비의 맵 카드·방 정보를 현재 맵에 맞춘다 */
    syncMapUI() {
      document.querySelectorAll('#mapCards .map-card').forEach((b) => {
        const on = b.getAttribute('data-map') === this.mapId;
        b.classList.toggle('on', on);
        const pick = b.querySelector('.mc-pick');
        if (pick) pick.textContent = on ? '선택됨' : '고르기';
      });
      const lm = $('lobbyMap');
      if (lm) lm.textContent = '맵 · ' + LSF.World.labelOf(this.mapId);
      this.syncMapAccess();
    }
    /* 맵 카드 그리드 — 사진·이름·설명을 그리고 현재 맵을 표시 */
    renderMapCards() {
      const wrap = $('mapCards');
      if (!wrap) return;
      wrap.innerHTML = '';
      for (const m of MAP_CARDS) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'map-card' + (this.mapId === m.id ? ' on' : '');
        btn.setAttribute('data-map', m.id);
        if (m.dev) btn.setAttribute('data-dev-map', '1');
        btn.innerHTML =
          '<span class="mc-shot"><img src="' + m.img + '" alt="' + m.name + ' 맵 미리보기" decoding="async"></span>' +
          '<span class="mc-body"><b>' + m.name + '</b><small>' + m.desc + '</small></span>' +
          '<span class="mc-pick">' + (this.mapId === m.id ? '선택됨' : '고르기') + '</span>';
        wrap.appendChild(btn);
      }
      this.syncMapAccess();
    }
    /* 맵 카드는 로비 오른쪽 패널에 바로 그려진다 — 누르면 그 맵으로 바뀐다 */
    pickMap(id) {
      if (!LSF.World.isMap(id)) return;
      if (!this.canUseMap(id)) { this.toast('이 맵은 아직 열리지 않았어요', 2000); return; }
      if (this.netRole) { this.toast('방에 있는 동안에는 맵을 바꿀 수 없어요', 2200); return; }
      if (this.state === 'playing' || this.state === 'paused') return;
      this.setMap(id);
      this.audio.ui();
    }
    /* 안양역은 개발 모드(개발자 샌드박스)에서만 고를 수 있다 */
    canUseMap(id) { return id !== 'anyang1st' || !!this.devUnlocked; }
    syncMapAccess() {
      const dev = !!this.devUnlocked;
      document.querySelectorAll('[data-dev-map],[data-dev-only]').forEach((el) => {
        if (el.tagName === 'OPTION') { el.hidden = !dev; el.disabled = !dev; }
        else el.classList.toggle('hidden', !dev);
      });
      document.querySelectorAll('#mapCards .map-card').forEach((b) => {
        if (!dev && b.getAttribute('data-map') === 'anyang1st') b.classList.remove('on');
      });
      const dm = $('devMap');
      if (dm) dm.textContent = '맵: ' + LSF.World.labelOf(this.mapId);
      if (!dev && this.mapId === 'anyang1st') this.loadMap('arena', true);
    }
    setMap(id, persist) {
      if (!LSF.World.isMap(id)) return;
      if (!this.canUseMap(id)) { this.toast('이 맵은 아직 열리지 않았어요', 2000); return; }
      if (this.state === 'playing' || this.state === 'paused') return;
      this.loadMap(id, persist !== false);
      this.audio.ui();
    }

    /* 개발자 샌드박스 — 맵 바로 바꾸기 (아레나 ↔ 안양역) */
    devToggleMap() {
      if (!this.devUnlocked) return;
      const next = this.mapId === 'anyang1st' ? 'arena' : 'anyang1st';
      this.settings.map = next;
      this.loadMap(next, true);
      this.clearActors();
      this.spawnPlayer(true);
      this.waveQueue = []; this.wave = 0; this.waveBreak = 0;
      if ($('waveNum')) $('waveNum').textContent = 'DEV';
      if ($('enemyLeft')) $('enemyLeft').textContent = '샌드박스';
      this.syncDevUI();
      this.toast('맵 · ' + LSF.World.labelOf(next), 2200);
      this.audio.ui();
    }

    /* ============================================================
       🎁 출석 보상 — 📅 일반 출석(30일 · 골드 코인) + 🎄 크리스마스 출석(14일)
       · 탭으로 나눠서 보여 주고, 하루에 각각 한 번씩 받을 수 있다
       ============================================================ */
    claimedDays() { return clamp(Math.floor(Number(this.profile.claimedDays) || 0), 0, ATTEND_MAX); }
    canClaimToday() {
      if (this.claimedDays() >= ATTEND_MAX) return false;
      return this.profile.lastClaimDate !== todayKey();
    }
    /* 📅 일반 출석 (30일) */
    attendTab() { return this._attendTab === 'xmas' ? 'xmas' : 'normal'; }
    normalAttendDays() {
      return clamp(Math.floor(Number(this.profile.normalAttendDays) || 0), 0, NORMAL_ATTEND_MAX);
    }
    canClaimNormalToday() {
      if (this.normalAttendDays() >= NORMAL_ATTEND_MAX) return false;
      return String(this.profile.normalLastAttend || '') !== todayKey();
    }
    setAttendTab(tab) {
      this._attendTab = tab === 'xmas' ? 'xmas' : 'normal';
      this.renderAttendance();
      this.audio.ui();
    }
    openAttendance(back, tab) {
      this._attendBack = back || 'lobbyScreen';
      if (tab) this._attendTab = tab === 'xmas' ? 'xmas' : 'normal';
      else if (!this._attendTab) this._attendTab = this.canClaimNormalToday() ? 'normal' : 'xmas';
      this.renderAttendance();
      this.showScreen('attendModal');
      this.audio.ui();
    }
    renderAttendance() {
      const tab = this.attendTab();
      const xmas = tab === 'xmas';
      const tabs = document.querySelectorAll('#attendTabs [data-attendtab]');
      tabs.forEach((b) => b.classList.toggle('on', b.getAttribute('data-attendtab') === tab));
      const sub = $('attendSub');
      if (sub) {
        sub.innerHTML = xmas
          ? '하루에 한 번 출석 체크! <b>7일</b>을 채우면 <b>❄️ 스노우볼 건</b>, <b>14일</b>을 채우면 <b>M4A1 크리스마스 스킨</b>이 열려요.'
          : '매일 한 번 출석하면 <b>골드 코인</b>이 쌓여요 — 하루마다 +10골드, <b>7·14·21·30일</b>은 특별 보상!';
      }
      const grid = $('attendGrid');
      const claimed = xmas ? this.claimedDays() : this.normalAttendDays();
      const canClaim = xmas ? this.canClaimToday() : this.canClaimNormalToday();
      const max = xmas ? ATTEND_MAX : NORMAL_ATTEND_MAX;
      if (grid) {
        grid.innerHTML = '';
        for (let i = 0; i < max; i++) {
          const day = i + 1;
          const done = day <= claimed;
          const isToday = canClaim && day === claimed + 1;
          const el = document.createElement('div');
          if (xmas) {
            const r = ATTEND[i];
            el.className = 'attend-day' + (done ? ' done' : isToday ? ' today' : ' locked') +
              (r.kind === 'skin' ? ' final' : '') + (r.kind === 'weapon' ? ' weapon' : '');
            const icon = r.kind === 'skin' ? (done ? '🎁' : '🎄')
              : (r.kind === 'weapon' ? '❄️' : COIN_SVG);
            const txt = r.kind === 'skin' ? 'M4A1 크리스마스 스킨'
              : (r.kind === 'weapon' ? '스노우볼 건' : (r.n + ' 코인'));
            el.innerHTML = '<small>' + (isToday ? 'TODAY' : 'DAY ' + day) + '</small>' +
              '<i>' + icon + '</i><span>' + txt + '</span>' +
              (done ? '<em class="chk">✓</em>' : '');
          } else {
            const r = NORMAL_ATTEND[i];
            el.className = 'attend-day' + (done ? ' done' : isToday ? ' today' : ' locked') +
              (r.special ? ' special' : '');
            el.innerHTML = '<small>' + (isToday ? 'TODAY' : 'DAY ' + day) + '</small>' +
              '<i>' + (r.special ? '🎁' : GOLD_SVG) + '</i>' +
              '<span>' + (r.special ? '특별 보상<br>' + r.gold + ' 골드' : r.gold + ' 골드') + '</span>' +
              (r.special && !done ? '<b class="soon">예정</b>' : '') +
              (done ? '<em class="chk">✓</em>' : '');
            if (r.special) el.title = day + '일 특별 보상 · ' + r.gold + ' 골드 (보상 내용은 정하는 중)';
          }
          grid.appendChild(el);
        }
      }
      const bar = $('attendBar'), cnt = $('attendCount');
      if (bar) bar.style.width = Math.round((claimed / max) * 100) + '%';
      if (cnt) cnt.textContent = claimed + ' / ' + max + '일';
      const note = $('attendNote'), btn = $('attendClaim');
      if (note) {
        if (claimed >= max) {
          note.textContent = xmas ? '🎉 14일 완주! M4A1 크리스마스 스킨을 받았어요.'
            : '🎉 30일 완주! 30일 특별 보상까지 다 받았어요.';
        } else if (!canClaim) {
          note.textContent = '오늘은 이미 출석했어요. 내일 또 오시면 DAY ' + (claimed + 1) + ' 보상!';
        } else if (xmas) {
          note.innerHTML = '오늘 출석하시면 DAY ' + (claimed + 1) +
            (ATTEND[claimed].kind === 'skin' ? ' · M4A1 크리스마스 스킨 해금!'
              : ATTEND[claimed].kind === 'weapon' ? ' · ❄️ 스노우볼 건 해금!'
                : ' · ' + coinHTML(ATTEND[claimed].n) + ' 코인!');
        } else {
          const r = NORMAL_ATTEND[claimed];
          note.innerHTML = '오늘 출석하시면 DAY ' + (claimed + 1) + ' · ' +
            (r.special ? '🎁 <b>특별 보상</b> ' : '') + goldHTML(r.gold) + ' 골드!';
        }
      }
      if (btn) {
        btn.disabled = !canClaim;
        btn.textContent = claimed >= max ? '완주 완료' : (canClaim ? '오늘 출석하기' : '내일 또 오기');
      }
      this.syncAttendPill();
    }
    syncAttendPill() {
      const ready = this.canClaimNormalToday() || this.canClaimToday();
      /* 🎄 상단 바 출석 알약 */
      const b = $('btnAttend');
      if (b) {
        const n = this.normalAttendDays();
        b.classList.toggle('ready', ready);
        b.textContent = '📅 출석 ' + n + '/' + NORMAL_ATTEND_MAX + (n >= NORMAL_ATTEND_MAX ? ' ✓' : '');
        b.title = '📅 일반 출석 ' + n + '/' + NORMAL_ATTEND_MAX + ' · 🎄 크리스마스 출석 ' +
          this.claimedDays() + '/' + ATTEND_MAX;
      }
      /* 📅 3D 로비 왼쪽 네모 출석 타일 + 오늘 아직 확인 안 했으면 '!' 배지 */
      const lb = $('lbAttendBtn');
      if (lb) {
        lb.classList.toggle('ready', ready);
        lb.title = '출석 · 📅 일반 ' + this.normalAttendDays() + '/' + NORMAL_ATTEND_MAX +
          ' · 🎄 크리스마스 ' + this.claimedDays() + '/' + ATTEND_MAX + (ready ? ' · 오늘 출석 보상이 있어요!' : '');
      }
      const dot = $('attendDot');
      if (dot) dot.classList.toggle('hidden', !ready);
    }
    /* 출석 받기 — 지금 보고 있는 탭의 출석을 받는다 */
    claimAttendance() {
      if (this.attendTab() === 'xmas') return this.claimXmasAttendance();
      return this.claimNormalAttendance();
    }
    /* 📅 일반 출석 — 골드 코인 지급 */
    claimNormalAttendance() {
      if (!this.canClaimNormalToday()) { this.renderAttendance(); return; }
      const day = this.normalAttendDays() + 1;
      const r = NORMAL_ATTEND[day - 1];
      this.profile.normalAttendDays = day;
      this.profile.normalLastAttend = todayKey();
      this.addGold(r.gold, true);
      this.saveSettings();
      this.syncAttendPill();
      this.renderAttendance();
      if (r.special) this.audio.kill(); else this.audio.ui();
      this.toast((r.special ? '🎁 DAY ' + day + ' 특별 보상!' : '📅 DAY ' + day + ' 출석!') +
        ' 🪙 +' + r.gold + ' 골드', 3200);
    }
    /* 🎄 크리스마스 출석 — 코인 · 스노우볼 건 · M4A1 크리스마스 스킨 */
    claimXmasAttendance() {
      if (!this.canClaimToday()) { this.renderAttendance(); return; }
      const day = this.claimedDays() + 1;
      const r = ATTEND[day - 1];
      this.profile.claimedDays = day;
      this.profile.lastClaimDate = todayKey();
      let msg;
      if (r.kind === 'skin') {
        this.profile.xmasSkinUnlocked = true;
        this.settings.skin = 'xmas';
        msg = '🎉 DAY 14 완주! M4A1 크리스마스 스킨 해금!';
      } else if (r.kind === 'weapon') {
        this.profile.snowballUnlocked = true;
        this.settings.weapon = 'snowball';
        /* 방금 해금한 무기가 클라우드 동기화의 옛 값으로 되돌아가지 않게 잠깐 잠근다 */
        this._equipLockUntil = Date.now() + 20000;
        msg = '❄️ DAY ' + day + ' 출석! 스노우볼 건 해금!';
      } else {
        this.addCoins(r.n, true);
        msg = '🎄 DAY ' + day + ' 출석! 🪙 +' + r.n + ' 코인';
      }
      this.saveSettings();
      this.applySkin();
      this.applyWeapon();
      this.renderAttendance();
      if (r.kind === 'skin') this.audio.kill(); else this.audio.ui();
      this.toast(msg, 3200);
    }
    updateMenuProfile() {
      const btn = $('btnMenuAcct');
      if (btn) btn.textContent = this.cloud && this.cloud.on ? ('계정 · @' + this.cloud.username) : '계정 · 로그인';
      if ($('lbNick')) $('lbNick').textContent = this.settings.name || '플레이어';
      const st = $('acctStats');
      if (st) st.innerHTML = `최고 웨이브 ${this.profile.bestWave} · 총 ${this.profile.totalKills}킬 · ${coinHTML(this.coins())}`;
      this.syncCoinChips();
    }
    encodeAccountCode() {
      const payload = {
        v: 1,
        s: this.settings,
        p: this.profile
      };
      const json = JSON.stringify(payload);
      const bytes = new TextEncoder().encode(json);
      let bin = '';
      for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
      return 'LSFPS1-' + btoa(bin);
    }
    importAccountCode(raw) {
      const code = (raw || '').trim();
      if (!code.startsWith('LSFPS1-')) {
        this.toast('올바른 계정 코드(LSFPS1-...)가 아니에요', 2600);
        return false;
      }
      try {
        const bin = atob(code.slice(7));
        const bytes = new Uint8Array(bin.length);
        for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
        const data = JSON.parse(new TextDecoder().decode(bytes));
        if (!data || data.v !== 1 || !data.s || !data.p) throw new Error('invalid');
        this.settings.sens = clamp(Number(data.s.sens) || 1.0, 0.1, 3.0);
        this.settings.adsSens = clamp(Number(data.s.adsSens) || 0.7, 0.1, 3.0);
        this.settings.name = String(data.s.name || '플레이어').slice(0, 12) || '플레이어';
        this.settings.sound = data.s.sound !== false;
        this.settings.shake = data.s.shake !== false;
        this.profile.bestWave = Math.max(0, Math.floor(Number(data.p.bestWave) || 0));
        this.profile.bestScore = Math.max(0, Math.floor(Number(data.p.bestScore) || 0));
        this.profile.totalKills = Math.max(0, Math.floor(Number(data.p.totalKills) || 0));
        this.profile.gamesPlayed = Math.max(0, Math.floor(Number(data.p.gamesPlayed) || 0));
        this.profile.coins = Math.max(0, Math.floor(Number(data.p.coins) || 0));
        this.profile.claimedDays = clamp(Math.floor(Number(data.p.claimedDays) || 0), 0, ATTEND_MAX);
        this.profile.lastClaimDate = String(data.p.lastClaimDate || '').slice(0, 10);
        this.profile.xmasSkinUnlocked = !!data.p.xmasSkinUnlocked;
        if (data.s.map && LSF.World.isMap(data.s.map)) this.loadMap(data.s.map, false);
        this.settings.skin = data.s.skin === 'xmas' ? 'xmas' : 'default';
        this.P.name = this.settings.name;
        this.audio.on = this.settings.sound;
        this.saveSettings();
        this.applySkin();
        this.syncAttendPill();
        this.openSettings(this._settingsBack || 'menu');
        $('acctCodeIn').value = '';
        this.toast('계정 데이터를 불러왔어요!', 2600);
        return true;
      } catch (e) {
        this.toast('계정 코드가 손상되었거나 잘못됐어요', 2600);
        return false;
      }
    }

    /* ============================================================
       ☁ 서버 계정 (Supabase) · 📬 우편함
       ============================================================ */
    /* 저장된 로그인으로 조용히 이어하기 — 서버 값은 로컬보다 작아지지 않음 */
    accountInit() {
      if (!window.LSF || !LSF.DB) return;
      if (!LSF.DB.signedIn()) { this.cloud.on = false; this.syncAccountUI(); return; }
      const prevOwner = this.profile.owner || '';
      this.cloud.on = true;
      this.cloud.username = LSF.DB.username();
      this.syncAccountUI();
      if (this.profile.owner === this.cloud.username) {
        /* 같은 계정으로 이어하기 — 이 기기 기록 위에 서버 값을 합친다 (값이 줄지 않음) */
        LSF.DB.sync(this.cloudState()).then((res) => this.onCloudResult(res, true)).catch(() => {});
      } else {
        /* 🔒 이 기기 기록이 다른 계정 것(또는 계정 없던 기록)이면 절대 올리지 않고,
           서버에 저장된 그 계정 값만 받아서 이 기기를 서버 값으로 맞춘다 */
        /* 🔒 계정을 바꿔 로그인했으면 데브 모드도 꺼진다 (첫 로그인일 때는 그대로 둔다) */
        if (prevOwner && prevOwner !== this.cloud.username) this.disableDevMode(true);
        LSF.DB.sync({}).then((res) => {
          if (res && res.ok) {
            this.profile.owner = this.cloud.username;
            this.cloud.lastOk = Date.now();
            this.applyCloudProfile(res.profile, true, true);
            this.syncAccountUI();
          } else {
            this.onCloudResult(res, true);
          }
        }).catch(() => {});
      }
      this.refreshMail(true);
    }
    /* 🔒 계정이 바뀔 때 이 기기에 남은 진행 상황(코인·출석·전적·스킨)을 깨끗이 비운다.
       기기 설정(감도·HUD 배치·맵·그래픽 품질)은 그대로 둔다 — 계정 기록만 지운다. */
    clearLocalProgress() {
      const devAwp = this.devUnlocked && this.settings.weapon === 'awp';
      this.profile = {
        bestWave: 0, bestScore: 0, totalKills: 0, gamesPlayed: 0, coins: 0,
        deaths: 0, wins: 0,
        claimedDays: 0, lastClaimDate: '', xmasSkinUnlocked: false, goldCoins: 0,
        snowballUnlocked: false, santaUnlocked: false, m4Skins: [], owner: '',
        awpUnlocked: false, awpXmasUnlocked: false, normalAttendDays: 0, normalLastAttend: '',
        karambitUnlocked: false, ak47Unlocked: false, deagleUnlocked: false,
        websuitUnlocked: false, webshooterUnlocked: false
      };
      if (!devAwp) { this.settings.weapon = 'm4a1'; this.weapon = 'm4a1'; }
      this.settings.skin = 'default';
      this.settings.charSkin = 'default';
      this.settings.name = '플레이어';
      if (this.P) this.P.name = '플레이어';
      try { localStorage.setItem('lsfps_web_profile', JSON.stringify(this.profile)); } catch (e) {}
      try { localStorage.setItem('lsfps_web_settings', JSON.stringify(this.settings)); } catch (e) {}
      this.applySkin();
      this.applyWeapon();
      this.applyCharSkin();
      this.syncAttendPill();
      this.syncCoinChips();
      this.updateMenuProfile();
    }
    /* 서버로 올릴 현재 진행 상황 */
    cloudState() {
      const st = {
        coins: this.coins(),
        gold_coins: this.goldCoins(),
        attend_days: this.claimedDays(),
        last_attend: this.profile.lastClaimDate || '',
        kills: Math.max(0, Math.floor(Number(this.profile.totalKills) || 0)),
        deaths: Math.max(0, Math.floor(Number(this.profile.deaths) || 0)),
        wins: Math.max(0, Math.floor(Number(this.profile.wins) || 0)),
        games: Math.max(0, Math.floor(Number(this.profile.gamesPlayed) || 0)),
        best_wave: Math.max(0, Math.floor(Number(this.profile.bestWave) || 0)),
        best_score: Math.max(0, Math.floor(Number(this.profile.bestScore) || 0)),
        /* 📅 일반 출석 (30일) — 크리스마스 출석과 따로 저장 */
        normal_attend_days: this.normalAttendDays(),
        normal_last_attend: String(this.profile.normalLastAttend || '')
      };
      /* 닉네임은 진짜로 지어 둔 경우에만 (새 기기에서 '플레이어'로 덮어쓰지 않게) */
      if (this.settings.name && this.settings.name !== '플레이어') st.display_name = this.settings.name;
      /* 스킨을 하나도 모르는 기기에서 서버의 착용 스킨을 끄지 않도록 */
      if (this.profile.xmasSkinUnlocked) {
        st.skin = this.settings.skin === 'xmas' ? 'xmas' : 'default';
      }
      /* 🎨 카모 스킨을 입고 있으면 그대로 올린다 */
      if (this.camoDefs()[this.settings.skin] && this.m4SkinOwned(this.settings.skin)) st.skin = this.settings.skin;
      /* 🎄 크리스마스 AWP 를 입고 있으면 equipped_skin 자리에 'awp-xmas' 로 올린다 (칸 추가 없이) */
      if (this.awpSkinId() === 'xmas') st.skin = 'awp-xmas';
      /* ❄️ 보유한 무기·스킨을 한 배열로 올린다 (owned_skins jsonb 를 그대로 재사용) */
      const owned = ['default'];
      if (this.profile.xmasSkinUnlocked) owned.push('xmas');
      if (this.profile.snowballUnlocked) owned.push('snowball');
      if (this.profile.santaUnlocked) owned.push('santa');
      if (this.profile.awpUnlocked) owned.push('awp');
      if (this.profile.karambitUnlocked) owned.push('karambit');
      if (this.profile.ak47Unlocked) owned.push('ak47');
      if (this.profile.deagleUnlocked) owned.push('deagle');
      if (this.profile.webshooterUnlocked) owned.push('webshooter');
      if (this.profile.websuitUnlocked) owned.push('websuit');
      if (this.profile.awpXmasUnlocked) owned.push('awp-xmas');
      this.m4SkinsOwned().forEach((id) => { if (this.camoDefs()[id]) owned.push('m4-' + id); });
      if (owned.length > 1) {
        st.skins = owned;
        if (this.settings.skin === 'xmas' && this.profile.xmasSkinUnlocked) st.skin = 'xmas';
      }
      /* 들고 있는 무기 (서버가 아직 무기 칸을 모르면 무시된다 — 기기 설정에 남는다) */
      const heldW = this.settings.weapon;
      st.equipped_weapon = (heldW === 'awp' && this.weaponAllowed('awp')) ? 'awp'
        : (heldW === 'ak47' && this.weaponAllowed('ak47')) ? 'ak47'
        : (heldW === 'karambit' && this.weaponAllowed('karambit')) ? 'karambit'
        : (heldW === 'deagle' && this.weaponAllowed('deagle')) ? 'deagle'
        : (heldW === 'webshooter' && this.weaponAllowed('webshooter')) ? 'webshooter'
        : (heldW === 'snowball' && this.weaponAllowed('snowball') ? 'snowball' : 'm4a1');
      /* 🎅 캐릭터 스킨 (서버가 아직 모르는 칸이면 그냥 무시된다 — 기기 설정에 남는다) */
      st.char_skin = this.charSkinId();
      return st;
    }
    /* 서버 프로필을 이 기기에 반영 */
    applyCloudProfile(p, quiet, replace) {
      if (!p) return;
      /* 🔒 replace = 다른 계정으로 로그인했을 때. 이 기기에 남아 있던 예전 계정 값(스킨·코인·출석)을
         하나도 남기지 않고 서버 값 그대로 이 기기를 맞춘다. */
      if (replace) {
        const devAwp = this.devUnlocked && this.settings.weapon === 'awp';
        this.profile.bestWave = 0; this.profile.bestScore = 0; this.profile.totalKills = 0;
        this.profile.gamesPlayed = 0; this.profile.coins = 0; this.profile.goldCoins = 0;
        this.profile.deaths = 0; this.profile.wins = 0;
        this.profile.claimedDays = 0; this.profile.lastClaimDate = '';
        this.profile.xmasSkinUnlocked = false; this.profile.snowballUnlocked = false;
        this.profile.santaUnlocked = false; this.profile.m4Skins = [];
        this.profile.awpUnlocked = false;
        this.profile.karambitUnlocked = false;
        this.profile.ak47Unlocked = false;
        this.profile.deagleUnlocked = false;
        this.profile.webshooterUnlocked = false;
        this.profile.websuitUnlocked = false;
        this.profile.awpXmasUnlocked = false;
        this.profile.normalAttendDays = 0; this.profile.normalLastAttend = '';
        if (!devAwp) { this.settings.weapon = 'm4a1'; this.weapon = 'm4a1'; }
        this.settings.skin = 'default';
        this.settings.awpSkin = 'default';
        this.settings.charSkin = 'default';
        this.settings.name = '플레이어';
        if (this.P) this.P.name = '플레이어';
        this.profile.owner = this.cloud.username || '';
      }
      const int = (v, d) => { const x = Math.floor(Number(v)); return isFinite(x) ? Math.max(0, x) : d; };
      this.profile.coins = int(p.coins, this.coins());
      this.profile.goldCoins = int(p.gold_coins, this.goldCoins());
      this.profile.totalKills = int(p.kills, this.profile.totalKills);
      this.profile.deaths = int(p.deaths, this.profile.deaths || 0);
      this.profile.wins = int(p.wins, this.profile.wins || 0);
      this.profile.gamesPlayed = int(p.games, this.profile.gamesPlayed);
      this.profile.bestWave = int(p.best_wave, this.profile.bestWave);
      this.profile.bestScore = int(p.best_score, this.profile.bestScore);
      const days = int(p.attend_days, this.claimedDays());
      this.profile.claimedDays = clamp(days, 0, ATTEND_MAX);
      if (/^\d{4}-\d{2}-\d{2}$/.test(String(p.last_attend || ''))) {
        const cur = String(this.profile.lastClaimDate || '');
        if (String(p.last_attend) > cur) this.profile.lastClaimDate = String(p.last_attend);
      }
      const skins = Array.isArray(p.owned_skins) ? p.owned_skins : [];
      /* 🔒 이 기기에서 이미 해금한 무기·스킨은 서버 목록이 아직 따라오지 않았더라도 되돌리지 않는다.
         (출석으로 스노우볼 건을 받은 직후 서버의 옛 목록이 돌아와 총이 M4A1 으로 바뀌던 문제 ·
          계정을 바꿔 로그인한 replace 일 때는 예전 계정 값을 절대 남기지 않는다) */
      const keepLocal = !replace;
      this.profile.xmasSkinUnlocked = skins.indexOf('xmas') >= 0 || (keepLocal && !!this.profile.xmasSkinUnlocked);
      this.profile.snowballUnlocked = skins.indexOf('snowball') >= 0 || (keepLocal && !!this.profile.snowballUnlocked);
      this.profile.santaUnlocked = skins.indexOf('santa') >= 0 || (keepLocal && !!this.profile.santaUnlocked);
      /* 🎯 AWP 보유 (일반 상점 1000골드 구매) */
      this.profile.awpUnlocked = skins.indexOf('awp') >= 0 || (keepLocal && !!this.profile.awpUnlocked);
      /* 🔪 카람빗 · 🔫 AK-47 보유 (일반 상점 1500 · 2500골드 구매) */
      this.profile.karambitUnlocked = skins.indexOf('karambit') >= 0 || (keepLocal && !!this.profile.karambitUnlocked);
      this.profile.ak47Unlocked = skins.indexOf('ak47') >= 0 || (keepLocal && !!this.profile.ak47Unlocked);
      this.profile.deagleUnlocked = skins.indexOf('deagle') >= 0 || (keepLocal && !!this.profile.deagleUnlocked);
      /* 🕷️ 웹 슈터 · WebSuit 보유 (일반 상점 1억 골드 구매) */
      this.profile.webshooterUnlocked = skins.indexOf('webshooter') >= 0 || (keepLocal && !!this.profile.webshooterUnlocked);
      this.profile.websuitUnlocked = skins.indexOf('websuit') >= 0 || (keepLocal && !!this.profile.websuitUnlocked);
      this.profile.awpXmasUnlocked = skins.indexOf('awp-xmas') >= 0 || (keepLocal && !!this.profile.awpXmasUnlocked);
      /* 📅 일반 출석 — 서버가 모르는 예전 기록이면 이 기기 값을 지킨다 */
      const naDays = int(p.normal_attend_days, this.normalAttendDays());
      this.profile.normalAttendDays = clamp(Math.max(naDays, this.normalAttendDays()), 0, NORMAL_ATTEND_MAX);
      if (/^\d{4}-\d{2}-\d{2}$/.test(String(p.normal_last_attend || ''))) {
        const curN = String(this.profile.normalLastAttend || '');
        if (String(p.normal_last_attend) > curN) this.profile.normalLastAttend = String(p.normal_last_attend);
      }
      /* 🎨 M4A1 카모 스킨 보유 목록 (서버 owned_skins) */
      const camoOwned = this.m4SkinsOwned().slice();
      skins.forEach((s) => {
        const id = String(s || '').indexOf('m4-') === 0 ? String(s).slice(3) : null;
        if (id && this.camoDefs()[id] && camoOwned.indexOf(id) < 0) camoOwned.push(id);
      });
      this.profile.m4Skins = camoOwned;
      /* 장착 값은 '방금 이 기기에서 고른 직후'에는 서버 값으로 덮지 않는다.
         (서버가 아직 옛 스킨을 돌려줘 장착이 취소되어 보이던 문제 해결) */
      const lockEquip = this._equipLockUntil && Date.now() < this._equipLockUntil;
      /* 🎮 판이 돌아가는 중에는 서버 값으로 손에 든 무기를 바꾸지 않는다
         (스노우볼 건·AWP 를 들고 싸우는데 동기화가 돌아와 M4A1 으로 바뀌던 문제) */
      const inMatch = this.state === 'playing' || this.state === 'paused' || this.state === 'over';
      if (!lockEquip) {
        if (!inMatch) {
          /* 🎯 개발자 모드에서 고른 AWP 는 서버 값(m4a1)에 덮이지 않는다 */
          const localAwp = this.settings.weapon === 'awp';
          /* 🔫🔪 서버가 아직 AK-47 · 카람빗을 모르면(무기 칸이 m4a1/snowball 뿐) 기기에서 고른 것을 지킨다 */
          const localNew = this.settings.weapon === 'ak47' || this.settings.weapon === 'karambit' || this.settings.weapon === 'deagle';
          if (p.equipped_weapon === 'deagle' && this.profile.deagleUnlocked && !localNew) this.settings.weapon = 'deagle';
          else if (p.equipped_weapon === 'awp' && this.profile.awpUnlocked && !localAwp && !localNew) this.settings.weapon = 'awp';
          else if (p.equipped_weapon === 'snowball' && this.profile.snowballUnlocked && !localAwp && !localNew) this.settings.weapon = 'snowball';
          else if (p.equipped_weapon === 'm4a1' && !localAwp && !localNew) this.settings.weapon = 'm4a1';
        }
        /* 진짜로 보유한 스킨만 서버 값을 따른다 (개발자 모드·기기 전용 스킨은 그대로) */
        const es = String(p.equipped_skin || '');
        if (es === 'awp-xmas') {
          this.settings.awpSkin = this.profile.awpXmasUnlocked ? 'xmas' : 'default';
        } else if (es === 'xmas' && this.profile.xmasSkinUnlocked) {
          this.settings.skin = 'xmas';
        } else if (this.camoDefs()[es] && this.m4SkinOwned(es)) {
          this.settings.skin = es;
        } else if (es === 'default' && !this.camoDefs()[this.settings.skin]) {
          this.settings.skin = 'default';
        }
      }
      if (p.display_name && String(p.display_name).trim()) {
        this.settings.name = String(p.display_name).slice(0, 12);
        this.P.name = this.settings.name;
      }
      /* 🎅 서버가 캐릭터 스킨을 돌려주면 그대로 입는다 (모르는 서버면 기기 값 유지) */
      if (p.char_skin === 'santa' || p.char_skin === 'default' || p.char_skin === 'websuit') this.settings.charSkin = p.char_skin;
      this.saveSettings(true);
      this.applySkin();
      this.applyWeapon();
      this.applyCharSkin();
      this.syncAttendPill();
      this.updateMenuProfile();
      this.syncAccountUI();
    }
    queueCloudSync(delay) {
      if (!this.cloud || !this.cloud.on || !window.LSF || !LSF.DB) return;
      clearTimeout(this._cloudT);
      this._cloudT = setTimeout(() => this.cloudSync(), delay || 2600);
    }
    cloudSync() {
      if (!this.cloud || !this.cloud.on || this.cloud.busy) return;
      this.cloud.busy = true;
      this.syncAccountUI();
      LSF.DB.sync(this.cloudState()).then((res) => {
        this.cloud.busy = false;
        this.onCloudResult(res, true);
      }).catch(() => { this.cloud.busy = false; this.syncAccountUI(); });
    }
    onCloudResult(res, quiet) {
      if (!res) return;
      if (res.ok) {
        this.cloud.lastOk = Date.now();
        this.applyCloudProfile(res.profile, true);
        return;
      }
      if (res.needLogin) {
        LSF.DB.clear();
        this.cloud.on = false; this.cloud.username = '';
        this.cloud.mails = []; this.cloud.unread = 0;
        this.syncAccountUI();
        this.renderMail();
        if (!quiet) this.toast('로그인이 만료됐어요. 다시 로그인해 주세요', 2600);
        return;
      }
      if (!quiet) this.toast(res.error || '서버 저장에 실패했어요', 2400);
    }
    /* 계정 화면 상태 그리기 */
    syncAccountUI() {
      const on = !!this.cloud.on;
      const g = $('acctGuest'), b = $('acctBox');
      if (g) g.classList.toggle('hidden', on);
      if (b) b.classList.toggle('hidden', !on);
      if (on) {
        if ($('acctWho')) $('acctWho').textContent = '@' + this.cloud.username;
        if ($('acctSaved')) {
          $('acctSaved').textContent = this.cloud.busy ? '저장 중…' : (this.cloud.lastOk ? '☁ 서버에 저장됨' : '서버 연결 중…');
        }
        this.syncCoinChips();
        if ($('acctAttend')) $('acctAttend').textContent = this.normalAttendDays() + '/30 · ' + this.claimedDays() + '/14';
        if ($('acctKills')) $('acctKills').textContent = Math.max(0, Math.floor(Number(this.profile.totalKills) || 0)).toLocaleString();
        if ($('acctWave')) $('acctWave').textContent = Math.max(0, Math.floor(Number(this.profile.bestWave) || 0));
      }
      const btn = $('btnMenuAcct');
      if (btn) btn.textContent = on ? ('계정 · @' + this.cloud.username) : '계정 · 로그인';
      this.syncMailDot();
    }
    openAccount() {
      this.enterFullscreen();
      this.setAcctTab(this.acctTab || 'login', true);
      const msg = $('acctMsg');
      if (msg) {
        msg.className = 'acct-msg';
        msg.textContent = '로그인하면 코인 · 스킨 · 출석 · 전적이 서버에 저장돼서 폰을 바꿔도 그대로예요. 로그인 후 플레이할 수 있어요!';
      }
      this.updateMenuProfile();
      this.syncAccountUI();
      this.showScreen('acctModal');
      this.audio.ui();
    }
    closeAccount() {
      this._afterLogin = null;
      this.showScreen(this.state === 'lobby' ? 'lobbyScreen' : 'menu');
      this.audio.ui();
    }
    setAcctTab(tab, quiet) {
      this.acctTab = tab === 'signup' ? 'signup' : 'login';
      const login = this.acctTab === 'login';
      if ($('acctTabLogin')) $('acctTabLogin').classList.toggle('on', login);
      if ($('acctTabSignup')) $('acctTabSignup').classList.toggle('on', !login);
      if ($('acctNick')) $('acctNick').classList.toggle('hidden', login);
      if ($('acctNick') && login) $('acctNick').value = '';
      if ($('acctSubmit')) $('acctSubmit').textContent = login ? '로그인' : '회원가입';
      if ($('acctPass')) $('acctPass').setAttribute('autocomplete', login ? 'current-password' : 'new-password');
      if (!quiet) this.audio.ui();
    }
    accountSubmit() {
      if (!window.LSF || !LSF.DB || this._acctBusy) return;
      const mode = this.acctTab === 'signup' ? 'signup' : 'login';
      const u = String(($('acctUser') && $('acctUser').value) || '').trim();
      const p = String(($('acctPass') && $('acctPass').value) || '');
      const nk = String(($('acctNick') && $('acctNick').value) || '').trim();
      const msg = $('acctMsg'), btn = $('acctSubmit');
      const setMsg = (t, cls) => { if (msg) { msg.textContent = t; msg.className = 'acct-msg' + (cls ? ' ' + cls : ''); } };
      const label = mode === 'signup' ? '회원가입' : '로그인';
      if (!/^[a-z0-9_.-]{2,20}$/.test(u.toLowerCase())) { setMsg('아이디는 영문 소문자·숫자·_ . - 로 2~20자입니다', 'err'); return; }
      if (p.length < 4) { setMsg('비밀번호는 4자 이상 입력해 주세요', 'err'); return; }
      this._acctBusy = true;
      if (btn) { btn.disabled = true; btn.textContent = label + ' 중…'; }
      setMsg('서버에 연결하는 중…');
      const finish = (res) => {
        this._acctBusy = false;
        if (btn) { btn.disabled = false; btn.textContent = label; }
        if (!res || !res.ok) { setMsg((res && res.error) || '실패했어요. 잠시 뒤 다시 시도해 주세요', 'err'); return; }
        this.afterAuth(res, mode === 'signup');
      };
      /* 🔒 회원가입은 빈 상태로 시작하고, 로그인은 이 기기 기록을 올리지 않는다.
         (로그아웃하고 다른 계정으로 들어올 때 예전 계정 기록이 섞여 저장되던 문제) */
      const req = mode === 'signup'
        ? LSF.DB.register(u, p, nk, {})
        : LSF.DB.login(u, p);
      req.then(finish).catch(() => finish({ ok: false, error: '서버에 연결하지 못했어요' }));
    }
    afterAuth(res, isNew) {
      this.cloud.on = true;
      this.cloud.username = LSF.DB.username();
      this.cloud.lastOk = Date.now();
      const p = res.profile;
      /* 🔒 이 기기에 남아 있던 다른 계정 값은 버리고, 방금 로그인한 계정의 서버 값으로 맞춘다 */
      if (p) this.applyCloudProfile(p, true, true);
      this.profile.owner = this.cloud.username;
      try { localStorage.setItem('lsfps_web_profile', JSON.stringify(this.profile)); } catch (e) {}
      this.syncAccountUI();
      if ($('acctPass')) $('acctPass').value = '';
      if ($('acctMsg')) {
        $('acctMsg').className = 'acct-msg ok';
        $('acctMsg').textContent = isNew
          ? '@' + this.cloud.username + ' 계정을 만들었어요! 이제 어느 기기에서든 이어서 할 수 있어요.'
          : '@' + this.cloud.username + ' 로그인 완료! 코인 · 스킨 · 출석을 불러왔어요.';
      }
      this.audio.kill();
      this.toast(isNew ? '계정을 만들었어요! ☁ 이제 폰을 바꿔도 이어져요' : '로그인했어요! ☁ 코인·스킨·출석을 불러왔어요', 3000);
      this.refreshMail(true);
      /* 로그인하러 왔던 거면 바로 이어서 (로비/플레이) */
      this.runAfterLogin();
    }
    /* ---------- 🔐 로그인해야 플레이 ---------- */
    isLoggedIn() { return !!(window.LSF && LSF.DB && typeof LSF.DB.isLoggedIn === 'function' && LSF.DB.isLoggedIn()); }
    requireLogin(next) {
      if (this.isLoggedIn()) { if (typeof next === 'function') next(); return true; }
      this._afterLogin = (typeof next === 'function') ? next : null;
      this.toast('로그인 후 플레이할 수 있어요!', 2600);
      this.openAccount();
      return false;
    }
    runAfterLogin() {
      const next = this._afterLogin;
      this._afterLogin = null;
      if (typeof next === 'function') { try { next(); } catch (e) {} }
    }
    accountLogout() {
      LSF.DB.clear();
      this.cloud.on = false; this.cloud.username = '';
      this.cloud.mails = []; this.cloud.unread = 0; this.cloud.lastOk = 0;
      clearTimeout(this._cloudT);
      /* 🔒 로그아웃하면 데브 모드도 같이 꺼진다 — 다음에 로그인한 다른 계정(@putput 등)으로
         데브 모드·안양역 맵·AWP 권한이 넘어가지 않게 */
      const hadDev = this.disableDevMode(true);
      /* 🔒 이 기기에 남은 계정 기록(코인·출석·전적·스킨)을 비운다 —
         다른 계정으로 로그인했을 때 예전 계정 기록이 섞여 저장되지 않게 */
      const hadProgress = this.coins() > 0 || this.claimedDays() > 0 || this.profile.totalKills > 0;
      this.clearLocalProgress();
      this.syncAccountUI();
      this.renderMail();
      this.setAcctTab('login', true);
      this.toast(hadProgress
        ? '로그아웃했어요. 이 기기의 계정 기록은 비웠고, 서버에는 그대로 남아 있어요'
        : (hadDev ? '로그아웃했어요 · 데브 모드도 같이 꺼졌어요' : '로그아웃했어요'), 2600);
      this.audio.ui();
    }

    /* ---------- 📬 우편함 ---------- */
    openMail() {
      this.enterFullscreen();
      /* 우편함을 열면 항상 [수신 대기] 탭부터 (안 받은 우편이 먼저 보이게) */
      this._mailTab = 'pending';
      this.renderMail(true);
      this.showScreen('mailModal');
      this.audio.ui();
      if (this.cloud.on) this.refreshMail(false);
    }
    /* 📬 우편함 카테고리 탭 — 수신 대기 · 수신 완료 · 우편 발송(개발자 모드) */
    setMailTab(tab) {
      const t = tab === 'claimed' ? 'claimed' : (tab === 'send' ? 'send' : 'pending');
      if (t === 'send') {
        if (!this.devUnlocked) { this.toast('개발자 모드에서만 열 수 있어요', 2200); return; }
        this._mailTab = 'send';
        this.renderMail();
        this.openDevMail();   /* 비번을 아직 안 넣었으면 비번 창부터 */
        return;
      }
      this._mailTab = t;
      this.renderMail();
      this.audio.ui();
    }
    /* 탭 줄 · 안 받은 우편 개수 · 탭별로 보이는 칸을 한 번에 맞춘다 */
    syncMailTabs() {
      const dev = !!this.devUnlocked;
      let tab = this._mailTab === 'claimed' ? 'claimed' : (this._mailTab === 'send' ? 'send' : 'pending');
      if (tab === 'send' && !dev) tab = 'pending';
      this._mailTab = tab;
      const box = $('mailTabs');
      if (box) {
        box.querySelectorAll('[data-mailtab]').forEach((b) => {
          b.classList.toggle('on', b.getAttribute('data-mailtab') === tab);
        });
      }
      const sendBtn = $('mailTabSend');
      if (sendBtn) sendBtn.classList.toggle('hidden', !dev);
      const all = this.cloud.mails || [];
      const n = all.filter((m) => !m.claimed).length;
      const badge = $('mailPendingN');
      if (badge) { badge.textContent = n > 99 ? '99+' : String(n); badge.classList.toggle('hidden', n <= 0); }
      const send = tab === 'send';
      const pane = $('mailSendPane'), foot = $('mailFoot');
      if (pane) pane.classList.toggle('hidden', !send);
      if (foot) foot.classList.toggle('hidden', send);
      if (send && $('mailGuest')) $('mailGuest').classList.add('hidden');
      if ($('mailList')) $('mailList').classList.toggle('hidden', send);
    }
    refreshMail(quiet) {
      if (!this.cloud.on || !window.LSF || !LSF.DB) return;
      if (this.cloud.mailBusy) return;
      this.cloud.mailBusy = true;
      LSF.DB.getMail().then((res) => {
        this.cloud.mailBusy = false;
        if (!res || !res.ok) {
          if (!quiet && res && res.error && !res.needLogin) this.toast(res.error, 2400);
          if (res && res.needLogin) this.onCloudResult(res, true);
          return;
        }
        this.cloud.mails = Array.isArray(res.mails) ? res.mails : [];
        this.cloud.unread = Math.max(0, Math.floor(Number(res.unread) || 0));
        this.syncMailDot();
        this.renderMail();
      }).catch(() => { this.cloud.mailBusy = false; });
    }
    syncMailDot() {
      const btn = $('btnMail'), dot = $('mailDot');
      const lb = $('lbMailBtn'), lbDot = $('mailDotLobby');
      const n = this.cloud.on ? Math.max(0, Math.floor(Number(this.cloud.unread) || 0)) : 0;
      if (btn) btn.classList.toggle('has-unread', n > 0);
      if (dot) dot.classList.toggle('hidden', n <= 0);
      if (btn) btn.title = n > 0 ? ('안 받은 우편 ' + n + '통') : '우편함';
      /* 📬 로비 오른쪽 위 아이콘 우편함 — 같은 빨간 점 */
      if (lb) { lb.classList.toggle('has-unread', n > 0); lb.title = n > 0 ? ('안 받은 우편 ' + n + '통') : '우편함'; }
      if (lbDot) lbDot.classList.toggle('hidden', n <= 0);
    }
    renderMail(loading) {
      const list = $('mailList'), guest = $('mailGuest'), note = $('mailNote');
      if (!list) return;
      this.syncMailTabs();
      if (this._mailTab === 'send') return;   /* 발송 화면은 그대로 둔다 */
      if (!this.cloud.on) {
        if (guest) guest.classList.remove('hidden');
        list.classList.add('hidden');
        list.innerHTML = '';
        if (note) note.textContent = '로그인하면 우편함이 열려요.';
        return;
      }
      if (guest) guest.classList.add('hidden');
      list.classList.remove('hidden');
      const all = this.cloud.mails || [];
      const claimedTab = this._mailTab === 'claimed';
      const mails = all.filter((m) => claimedTab ? !!m.claimed : !m.claimed);
      const claimedN = all.filter((m) => !!m.claimed).length;
      if (!mails.length) {
        list.innerHTML = '<div class="mail-empty">' +
          (loading ? '우편함을 확인하는 중…'
            : (claimedTab
              ? '아직 받은 우편이 없어요.<br>보상을 받으면 여기에 보관돼요!'
              : '아직 우편이 없어요.<br>이벤트 보상이 오면 여기로 도착해요!')) + '</div>';
        if (note) note.textContent = claimedTab
          ? '아직 받은 우편이 없어요.'
          : '받기 버튼을 누르면 코인·골드·무기·스킨이 바로 들어와요.';
        return;
      }
      list.innerHTML = '';
      for (const m of mails) {
        const el = document.createElement('div');
        el.className = 'mail-card' + (m.claimed ? ' claimed' : ' unread');
        /* 🪙 크리스마스 코인 · 골드 코인을 아이콘·이름까지 다르게 보여 준다 */
        const rewards = mailRewardChips(m.coins, m.gold_coins, m.skin);
        const hasR = rewards.length > 0;
        el.innerHTML =
          '<div class="mail-head"><b>' + escapeHtml(m.title || '우편') + '</b>' +
          (m.claimed ? '' : '<span class="mail-new">NEW</span>') + '</div>' +
          (m.body ? '<p class="mail-body">' + escapeHtml(m.body) + '</p>' : '') +
          '<div class="mail-foot">' + rewards.join('') +
          (hasR
            ? '<button class="go" data-mail-claim="' + Number(m.id) + '" type="button"' + (m.claimed ? ' disabled' : '') + '>' + (m.claimed ? '받음' : '받기') + '</button>'
            : '<span class="mail-reward" style="border:none;background:none;color:var(--dim2)">보상 없음</span>') +
          '</div>';
        list.appendChild(el);
      }
      if (note) {
        const n = all.filter((m) => !m.claimed).length;
        note.textContent = claimedTab
          ? ('받은 우편 ' + claimedN + '통을 보관하고 있어요.')
          : (n > 0 ? ('안 받은 우편 ' + n + '통이 있어요!') : '우편을 모두 받았어요.');
      }
    }
    claimMail(id) {
      if (!this.cloud.on) return;
      const btn = document.querySelector('[data-mail-claim="' + Number(id) + '"]');
      if (btn) { btn.disabled = true; btn.textContent = '받는 중…'; }
      LSF.DB.claimMail(id).then((res) => {
        if (!res || !res.ok) {
          this.toast((res && res.error) || '받지 못했어요', 2600);
          this.refreshMail(true);
          return;
        }
        if (res.profile) this.applyCloudProfile(res.profile, true);
        const bits = [];
        /* 토스트는 글자만 보여 준다 — 여기에는 아이콘 SVG 대신 글자로 적는다 */
        if (Number(res.coins_added) > 0) bits.push('🎄 크리스마스 코인 +' + Number(res.coins_added));
        if (Number(res.gold_added) > 0) bits.push('🪙 골드 코인 +' + Number(res.gold_added));
        if (res.skin_added) bits.push(mailSkinIcon(res.skin_added) + ' ' + mailSkinName(res.skin_added));
        this.toast('📬 "' + (res.title || '우편') + '" 받았어요!' + (bits.length ? ' ' + bits.join(' · ') : ''), 3200);
        this.audio.kill();
        this.cloud.unread = Math.max(0, Math.floor(Number(this.cloud.unread) || 0) - 1);
        /* 받은 우편은 바로 '받음'으로 보이게 */
        (this.cloud.mails || []).forEach((m) => { if (Number(m.id) === Number(id)) m.claimed = true; });
        this.syncMailDot();
        this.renderMail();
        this.refreshMail(true);
      }).catch(() => {
        this.toast('받지 못했어요. 잠시 뒤 다시 시도해 주세요', 2400);
        this.refreshMail(true);
      });
    }

    /* ---------- 📤 관리자 우편 발송 (개발자 모드 전용 — DEV 메뉴에만 보인다) ---------- */
    devMailPin() {
      try { return localStorage.getItem('lsfps_dev_mail_pin') || ''; } catch (e) { return ''; }
    }
    openDevMail() {
      if (!this.devUnlocked) return;
      /* 이 기기에서 아직 비번을 안 넣었으면 처음 한 번만 물어본다 */
      if (!this.devMailPin()) {
        const m = $('devMailPinModal'), inp = $('devMailPinInput');
        if (m && inp) {
          inp.value = '';
          inp.placeholder = '••••';
          const mmsg = $('devMailPinMsg');
          if (mmsg) { mmsg.textContent = ''; mmsg.className = 'acct-msg'; }
          m.classList.add('on');
          setTimeout(() => inp.focus(), 60);
          return;
        }
      }
      this.openDevMailForm();
    }
    closeDevMailPin() {
      const m = $('devMailPinModal');
      if (m) m.classList.remove('on');
    }
    /* 비번 창을 그냥 닫으면 우편함의 [수신 대기] 로 돌아간다 */
    cancelDevMailPin() {
      this.closeDevMailPin();
      if (this._mailTab === 'send') { this._mailTab = 'pending'; this.renderMail(); }
      this.audio.ui();
    }
    submitDevMailPin() {
      const inp = $('devMailPinInput');
      if (!inp || this._devMailPinBusy) return;
      const val = String(inp.value || '').trim();
      const mmsg = $('devMailPinMsg');
      const setMsg = (t, cls) => { if (mmsg) { mmsg.textContent = t; mmsg.className = 'acct-msg' + (cls ? ' ' + cls : ''); } };
      if (!val) { setMsg('비번을 입력해 주세요', 'err'); return; }
      /* 비번은 코드에 없고 서버(RPC)에 물어본다 — 맞으면 이 기기에만 저장 */
      this._devMailPinBusy = true;
      setMsg('확인 중…');
      LSF.DB.verifyAdminMailPin(val).then((res) => {
        this._devMailPinBusy = false;
        if (res && res.ok) {
          try { localStorage.setItem('lsfps_dev_mail_pin', val); } catch (e) {}
          this.closeDevMailPin();
          this.audio.kill();
          this.openDevMailForm();
          return;
        }
        if (res && res.status >= 400) { setMsg((res.error || '확인하지 못했어요'), 'err'); return; }
        inp.value = '';
        inp.placeholder = '틀렸어요';
        setMsg((res && res.error) || '비번이 틀렸어요', 'err');
      });
    }
    openDevMailForm() {
      if (!this.devUnlocked) return;
      const msg = $('devMailMsg');
      if (msg) {
        msg.className = 'acct-msg';
        msg.textContent = '받는 사람을 비우면 전체에게 갑니다. 보낸 우편은 상대가 로비 [📬 우편함]에서 [받기]를 눌러야 들어와요.';
      }
      this.fillDevMailSkinOptions();
      this.syncDevMailPreview();
      /* 별도의 화면 대신 우편함 안 [📤 우편 발송] 탭으로 보여 준다 */
      this._mailTab = 'send';
      this.renderMail();
      if ($('mailModal') && !$('mailModal').classList.contains('on')) {
        this.enterFullscreen();
        this.showScreen('mailModal');
      }
      this.audio.ui();
    }
    /* 우편으로 보낼 무기·스킨 선택지를 게임에 있는 것으로 가득 채운다 */
    fillDevMailSkinOptions() {
      const sel = $('devMailSkin');
      if (!sel) return;
      const cur = sel.value;
      sel.innerHTML = MAIL_SKINS.map((s) =>
        '<option value="' + s.id + '">' + (s.icon ? s.icon + ' ' : '') + s.name + '</option>').join('');
      if (cur) sel.value = cur;
    }
    /* 📤 우편 발송 미리보기 — 받는 사람 우편함 카드와 **똑같은** 보상 칩을 보여 준다
       (크리스마스 코인과 골드 코인이 어떻게 표시되는지 보내기 전에 확인) */
    syncDevMailPreview() {
      const box = $('devMailPreview');
      if (!box) return;
      const coins = Math.max(0, Math.floor(Number(($('devMailCoins') && $('devMailCoins').value) || 0)));
      const gold = Math.max(0, Math.floor(Number(($('devMailGold') && $('devMailGold').value) || 0)));
      const sk = $('devMailSkin');
      const chips = mailRewardChips(coins, gold, sk ? String(sk.value || '') : '');
      box.innerHTML = chips.length
        ? '<span class="devmail-preview-lab">받는 사람에게 이렇게 보여요</span>' + chips.join('')
        : '<span class="devmail-preview-lab">보상을 넣으면 받는 사람 우편함에 이렇게 보여요</span>';
    }
    sendDevMail() {      if (!this.devUnlocked || this._devMailBusy) return;
      const to = String(($('devMailTo') && $('devMailTo').value) || '').trim();
      const title = String(($('devMailTitle') && $('devMailTitle').value) || '').trim();
      const body = String(($('devMailBody') && $('devMailBody').value) || '').trim();
      const coins = Math.max(0, Math.floor(Number(($('devMailCoins') && $('devMailCoins').value) || 0)));
      const gold = Math.max(0, Math.floor(Number(($('devMailGold') && $('devMailGold').value) || 0)));
      const skinSel = $('devMailSkin');
      const skin = skinSel ? String(skinSel.value || '') : '';
      const pin = this.devMailPin();
      const msg = $('devMailMsg'), btn = $('devMailSend');
      const setMsg = (t, cls) => { if (msg) { msg.textContent = t; msg.className = 'acct-msg' + (cls ? ' ' + cls : ''); } };
      if (!pin) { setMsg('비번이 필요해요 — [📤 우편 발송] 탭을 다시 누르면 비번을 물어봐요', 'err'); return; }
      if (!title) { setMsg('제목을 입력해 주세요', 'err'); return; }
      if (!coins && !gold && !skin) { setMsg('보상을 하나는 넣어 주세요 — 🎄 크리스마스 코인 · 🪙 골드 코인 · 무기/스킨', 'err'); return; }
      this._devMailBusy = true;
      if (btn) { btn.disabled = true; btn.textContent = '보내는 중…'; }
      setMsg('보내는 중…');
      LSF.DB.adminSendMail(pin, to, title, body, coins, gold, skin).then((res) => {
        this._devMailBusy = false;
        if (btn) { btn.disabled = false; btn.textContent = '보내기'; }
        if (!res || !res.ok) {
          const err = (res && res.error) || '보내지 못했어요';
          /* 서버가 비번을 거절하면 저장된 비번을 지워서 다음에 다시 물어보게 */
          if (/pin|비번/i.test(err)) { try { localStorage.removeItem('lsfps_dev_mail_pin'); } catch (e) {} }
          setMsg(err, 'err');
          return;
        }
        setMsg((res.target ? '@' + res.target + '에게' : '전체에게') + ' 우편을 보냈어요!' + (res.warning ? ' · ' + res.warning : ''), res.warning ? 'err' : 'ok');
        this.toast('📤 우편 발송 완료' + (res.target ? ' → @' + res.target : ' (전체)'), 2600);
        this.audio.ui();
        if ($('devMailTitle')) $('devMailTitle').value = '';
        if ($('devMailBody')) $('devMailBody').value = '';
        if ($('devMailCoins')) $('devMailCoins').value = '';
        if ($('devMailGold')) $('devMailGold').value = '';
        if (skinSel) skinSel.value = '';
        this.syncDevMailPreview();
        this.refreshMail(true);
      }).catch(() => {
        this._devMailBusy = false;
        if (btn) { btn.disabled = false; btn.textContent = '보내기'; }
        setMsg('서버에 연결하지 못했어요', 'err');
      });
    }

    /* ============================================================
       UI
       ============================================================ */
    showScreen(id) {
      document.querySelectorAll('.screen').forEach(s => s.classList.toggle('on', s.id === id));
      if (id === 'menu') this.syncAttendPill();
      if (id === 'lobbyScreen') { this.syncMapUI(); this.syncCoinChips(); this.syncAttendPill(); }
      /* 판 밖으로 나가면 말하던 웨이브 안내를 끊는다 */
      if (id !== 'pause') this.stopWaveTts();
      safeInit('bgm', () => this.updateBgm());
    }
    hideScreens() { document.querySelectorAll('.screen').forEach(s => s.classList.remove('on')); }

    toast(txt, ms) {
      const t = $('toast');
      t.textContent = txt;
      t.classList.add('on');
      clearTimeout(this._toastT);
      this._toastT = setTimeout(() => t.classList.remove('on'), ms || 2400);
    }

    bindUI() {
      const go = (id, fn) => { const e = $(id); if (e) e.addEventListener('click', fn); };
      go('btnPlay', () => this.requireLogin(() => this.enterLobby()));
      go('btnMenuAcct', () => this.openAccount());
      go('acctX', () => this.closeAccount());
      go('acctDone', () => this.closeAccount());
      go('acctTabLogin', () => this.setAcctTab('login'));
      go('acctTabSignup', () => this.setAcctTab('signup'));
      go('acctSubmit', () => this.accountSubmit());
      ['acctUser', 'acctPass', 'acctNick'].forEach((id) => {
        const el = $(id);
        if (el) el.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); this.accountSubmit(); } });
      });
      go('acctSync', () => { this.cloudSync(); this.toast('☁ 서버에 저장하는 중…', 1400); });
      go('acctLogout', () => this.accountLogout());
      /* 📬 우편함 */
      go('btnMail', () => this.openMail());
      go('mailClose', () => { this._mailTab = 'pending'; this.showScreen('lobbyScreen'); this.audio.ui(); });
      go('mailRefresh', () => { this.refreshMail(false); this.audio.ui(); });
      go('mailGoLogin', () => { this.openAccount(); });
      const mailTabsEl = $('mailTabs');
      if (mailTabsEl) {
        mailTabsEl.addEventListener('click', (e) => {
          const b = e.target.closest('[data-mailtab]');
          if (b) this.setMailTab(b.getAttribute('data-mailtab'));
        });
      }
      const mailListEl = $('mailList');
      if (mailListEl) {
        mailListEl.addEventListener('click', (e) => {
          const b = e.target.closest('[data-mail-claim]');
          if (b) this.claimMail(b.getAttribute('data-mail-claim'));
        });
      }
      /* 📤 개발자 모드 전용 · 관리자 우편 발송 */
      go('btnDevMail', () => this.openDevMail());
      go('devMailX', () => this.setMailTab('pending'));
      go('devMailSend', () => this.sendDevMail());
      ['devMailCoins', 'devMailGold'].forEach((id) => {
        const el = $(id);
        if (el) el.addEventListener('input', () => this.syncDevMailPreview());
      });
      if ($('devMailSkin')) $('devMailSkin').addEventListener('change', () => this.syncDevMailPreview());
      go('devMailPinOk', () => this.submitDevMailPin());
      go('devMailPinCancel', () => this.cancelDevMailPin());
      go('devMailPinX', () => this.cancelDevMailPin());
      if ($('devMailPinInput')) $('devMailPinInput').addEventListener('keydown', (e) => { if (e.key === 'Enter') this.submitDevMailPin(); });
      go('btnLog', () => { this.enterFullscreen(); this.openLog(); });
      go('logClose', () => { this.showScreen(this._logBack || (this.state === 'lobby' ? 'lobbyScreen' : 'menu')); this.audio.ui(); });
      const mapCardsEl = $('mapCards');
      if (mapCardsEl) {
        mapCardsEl.addEventListener('click', (e) => {
          const card = e.target.closest('[data-map]');
          if (card) this.pickMap(card.getAttribute('data-map'));
        });
      }
      go('btnAttend', () => { this.enterFullscreen(); this.audio.ui(); this.openAttendance(); });
      /* 📅 3D 로비 왼쪽 네모 출석 타일 */
      go('lbAttendBtn', () => { this.enterFullscreen(); this.audio.ui(); this.openAttendance('lobbyScreen'); });
      go('attendClose', () => { this.showScreen(this._attendBack || 'lobbyScreen'); this.audio.ui(); });
      go('attendClaim', () => this.claimAttendance());
      const attendTabs = $('attendTabs');
      if (attendTabs) {
        attendTabs.addEventListener('click', (e) => {
          const b = e.target.closest('[data-attendtab]');
          if (b) this.setAttendTab(b.getAttribute('data-attendtab'));
        });
      }
      go('btnInv', () => { this.enterFullscreen(); this.openInventory(); });
      go('btnShop', () => { this.enterFullscreen(); this.audio.ui(); this.openShop(); });
      go('shopClose', () => { this.showScreen('lobbyScreen'); this.audio.ui(); });
      go('goldShopClose', () => { this.showScreen('lobbyScreen'); this.audio.ui(); });
      /* 🛒 일반 상점 카테고리 — 무기 · 스킨 (인벤토리와 같은 탭 디자인) */
      const goldTabs = $('goldShopTabs');
      if (goldTabs) {
        goldTabs.addEventListener('click', (e) => {
          const b = e.target.closest('[data-goldtab]');
          if (b) this.setGoldShopTab(b.getAttribute('data-goldtab'));
        });
      }
      /* 🎨 일반 상점 — M4A1 카모 스킨 */
      const goldBody = $('goldShopBody');
      if (goldBody) {
        goldBody.addEventListener('click', (e) => {
          if (e.target.closest('[data-awp-buy]')) { this.buyAwp(); return; }
          if (e.target.closest('[data-awp-equip]')) { this.equipWeapon('awp'); this.renderGoldShop(); return; }
          if (e.target.closest('[data-awp-unequip]')) { this.equipWeapon('m4a1'); this.renderGoldShop(); return; }
          /* 🔫 AK-47 · 🔪 카람빗 */
          if (e.target.closest('[data-ak47-buy]')) { this.buyGoldWeapon('ak47'); return; }
          if (e.target.closest('[data-ak47-equip]')) { this.equipWeapon('ak47'); this.renderGoldShop(); return; }
          if (e.target.closest('[data-ak47-unequip]')) { this.equipWeapon('m4a1'); this.renderGoldShop(); return; }
          if (e.target.closest('[data-karambit-buy]')) { this.buyGoldWeapon('karambit'); return; }
          if (e.target.closest('[data-deagle-buy]')) { this.buyGoldWeapon('deagle'); return; }
          if (e.target.closest('[data-deagle-equip]')) { this.equipWeapon('deagle'); this.renderGoldShop(); return; }
          if (e.target.closest('[data-deagle-unequip]')) { this.equipWeapon('m4a1'); this.renderGoldShop(); return; }
          if (e.target.closest('[data-karambit-equip]')) { this.equipWeapon('karambit'); this.renderGoldShop(); return; }
          if (e.target.closest('[data-karambit-unequip]')) { this.equipWeapon('m4a1'); this.renderGoldShop(); return; }
          /* 🕷️ 웹 슈터 · WebSuit */
          if (e.target.closest('[data-webshooter-buy]')) { this.buyGoldWeapon('webshooter'); return; }
          if (e.target.closest('[data-webshooter-equip]')) { this.equipWeapon('webshooter'); this.renderGoldShop(); return; }
          if (e.target.closest('[data-webshooter-unequip]')) { this.equipWeapon('m4a1'); this.renderGoldShop(); return; }
          if (e.target.closest('[data-websuit-buy]')) { this.buyWebSuit(); return; }
          if (e.target.closest('[data-websuit-equip]')) { this.equipCharSkin('websuit'); this.renderGoldShop(); return; }
          if (e.target.closest('[data-websuit-unequip]')) { this.equipCharSkin('default'); this.renderGoldShop(); return; }
          const b = e.target.closest('[data-gold-buy]');
          if (b) { this.buyM4Skin(b.getAttribute('data-gold-buy')); return; }
          const eq = e.target.closest('[data-gold-equip]');
          if (eq) { this.equipM4Skin(eq.getAttribute('data-gold-equip')); this.renderGoldShop(); return; }
          if (e.target.closest('[data-gold-unequip]')) { this.equipM4Skin('default'); this.renderGoldShop(); }
        });
      }
      /* 🛒 인게임 보급 상점 (아레나 상점 NPC) */
      go('btnShopOpen', () => { this.openGameShop(); });
      go('igsClose', () => { this.closeGameShop(); });
      const igsBody = $('igsBody');
      if (igsBody) {
        igsBody.addEventListener('click', (e) => {
          const b = e.target.closest('[data-buy]');
          if (b) { e.preventDefault(); this.buyGameItem(b.getAttribute('data-buy')); }
        });
      }
      go('invClose', () => { this.showScreen(this._invBack || 'lobbyScreen'); this.audio.ui(); });
      /* 🔫 M4A1 상세 · 스킨 고르기 */
      go('igdBack', () => { this.closeM4Detail(); this.renderInventory(); });
      go('igdEquip', () => {
        if (this.weapon === 'm4a1') { this.toast('M4A1 을 이미 들고 있어요'); return; }
        this.equipWeapon('m4a1');
        this.renderM4Detail();
        this.renderInventory();
      });
      const igdSkins = $('igdSkins');
      if (igdSkins) {
        igdSkins.addEventListener('click', (e) => {
          const b = e.target.closest('[data-m4skin]');
          if (!b) return;
          const id = b.getAttribute('data-m4skin');
          if (this._detailGun === 'awp') {
            this.equipAwpSkin(id);
            this.renderM4Detail();
            this.renderInventory();
            return;
          }
          if (id !== 'default' && id !== 'xmas' && !this.m4SkinOwned(id)) { this.openGoldShop(); return; }
          this.equipM4Skin(id);
          this.renderM4Detail();
          this.renderInventory();
        });
      }
      if ($('igdEquip')) $('igdEquip').addEventListener('click', () => {
        this.equipWeapon(this._detailGun === 'awp' ? 'awp' : 'm4a1');
        this.renderM4Detail(); this.renderInventory();
      });
      go('invGoAttend', () => { this.openAttendance('invModal'); });
      const invGrid = $('invGrid');
      if (invGrid) {
        invGrid.addEventListener('click', (e) => {
          const g = e.target.closest('[data-inv-gun]');
          if (g) {
            const id = g.getAttribute('data-inv-gun');
            if (id === 'm4a1') { this.openM4Detail('m4a1'); return; }
            if (id === 'awp') {
              if (!this.weaponAllowed('awp')) { this.equipWeapon('awp'); return; }
              this.openM4Detail('awp'); return;
            }
            if (id === 'ak47' || id === 'karambit' || id === 'deagle') { this.equipWeapon(id); this.renderInventory(); return; }
            this.equipWeapon(id); this.renderInventory(); return;
          }
          const ch = e.target.closest('[data-inv-char]');
          if (ch) { this.equipCharSkin(ch.getAttribute('data-inv-char')); this.renderInventory(); return; }
          const eq = e.target.closest('[data-inv-equip]');
          if (eq) { this.equipSkin(eq.getAttribute('data-inv-equip')); return; }
          if (e.target.closest('[data-inv-attend]')) this.openAttendance('invModal');
        });
      }
      const invTabs = $('invTabs');
      if (invTabs) {
        invTabs.addEventListener('click', (e) => {
          const b = e.target.closest('[data-invtab]');
          if (b) this.setInvTab(b.getAttribute('data-invtab'));
        });
      }
      const shopBody = $('shopBody');
      if (shopBody) {
        shopBody.addEventListener('click', (e) => {
          if (e.target.closest('[data-shop-abuy]')) { this.buyAwpXmas(); this.renderShop(); return; }
          if (e.target.closest('[data-shop-aequip]')) { this.equipAwpSkin('xmas'); this.renderShop(); return; }
          if (e.target.closest('[data-shop-aunequip]')) { this.equipAwpSkin('default'); this.renderShop(); return; }
          if (e.target.closest('[data-shop-buy]')) { this.buySantaSkin(); this.renderShop(); return; }
          if (e.target.closest('[data-shop-equip]')) { this.equipCharSkin('santa'); this.renderShop(); return; }
          if (e.target.closest('[data-shop-unequip]')) { this.equipCharSkin('default'); this.renderShop(); return; }
        });
      }
      const invWpnGrid = $('invWpnGrid');
      if (invWpnGrid) {
        invWpnGrid.addEventListener('click', (e) => {
          const eq = e.target.closest('[data-inv-weapon]');
          if (eq) { this.equipWeapon(eq.getAttribute('data-inv-weapon')); return; }
          if (e.target.closest('[data-inv-attend]')) this.openAttendance('invModal');
        });
      }
      go('devToggle', () => { $('devBar').classList.toggle('open'); this.audio.ui(); });
      go('devMap', () => this.devToggleMap());
      go('devOff', () => { this.disableDevMode(); this.audio.ui(); });
      go('devOffSet', () => {
        if (!this.devUnlocked) return;
        this.disableDevMode();
        this.audio.ui();
      });
      go('devGod', () => {
        this.devOpts.god = !this.devOpts.god;
        if (this.devOpts.god) this.P.hp = MAXHP;
        this.syncDevUI();
      });
      go('devInf', () => {
        this.devOpts.infAmmo = !this.devOpts.infAmmo;
        this.syncDevUI();
        this.updateAmmo();
      });
      go('devInfStam', () => {
        this.devOpts.infStam = !this.devOpts.infStam;
        if (this.devOpts.infStam) this.P.stamina = 100;
        this.syncDevUI();
      });
      go('devFly', () => {
        if (this.mode !== 'sandbox') { this.toast('비행은 개발 샌드박스에서만 켤 수 있어요'); return; }
        this.devOpts.fly = !this.devOpts.fly;
        if (this.devOpts.fly) {
          this.P.crouch = false; this.P.prone = false; this.P.slide.t = 0; this.P.slideCd = 0;
          this.P.vel.set(0, 0, 0);
          this.syncStanceUI();
          this.toast('🕊 비행 ON — 앞으로/뒤로 = 보는 방향, 점프 = 상승, 웅크리기 = 하강 · 벽도 통과', 3600);
        } else {
          this.P.vel.set(0, 0, 0);
          this.P.onGround = false;
          this.input.jumpHeld = false; this.input.crouchHeld = false;
          this.toast('비행 OFF · 다시 걸어다닙니다', 1800);
        }
        this.audio.ui();
        this.syncDevUI();
      });
      go('devFreeze', () => {
        this.devOpts.freezeAi = !this.devOpts.freezeAi;
        this.freezeAI = this.devOpts.freezeAi;
        this.syncDevUI();
      });
      go('devSpawnEnemy', () => {
        this.spawnEnemyNear(6, 10);
        this.pushFeed('적 1명 스폰', 'wave');
      });
      go('devWaveBtn', () => this.toggleSandboxWaves());
      go('devSpawnMed', () => {
        const fwd = V3(-Math.sin(this.P.yaw), 0, -Math.cos(this.P.yaw));
        const p = this.P.pos.clone().addScaledVector(fwd, 3.2);
        this.spawnMedkitAt(p, 'heal');
        this.pushFeed('힐 템 스폰', 'wave');
      });
      go('devSpawnStam', () => {
        const fwd = V3(-Math.sin(this.P.yaw), 0, -Math.cos(this.P.yaw));
        const p = this.P.pos.clone().addScaledVector(fwd, 3.2);
        this.spawnMedkitAt(p, 'stam');
        this.pushFeed('에너지 드링크 스폰', 'wave');
      });
      go('devCmdBtn', () => {
        const m = $('devCmdModal'), inp = $('devCmdInput');
        if (m && inp) { inp.value = ''; m.classList.add('on'); setTimeout(() => inp.focus(), 60); }
      });
      const closeDevCmd = () => { if ($('devCmdModal')) $('devCmdModal').classList.remove('on'); };
      const runDevCmd = () => {
        const inp = $('devCmdInput');
        if (!inp) return;
        const raw = inp.value.trim();
        if (raw) this.execDevCmd(raw);
        closeDevCmd();
      };
      if ($('devCmdRun')) $('devCmdRun').addEventListener('click', runDevCmd);
      if ($('devCmdCancel')) $('devCmdCancel').addEventListener('click', closeDevCmd);
      if ($('devCmdX')) $('devCmdX').addEventListener('click', closeDevCmd);
      if ($('devCmdInput')) $('devCmdInput').addEventListener('keydown', (e) => { if (e.key === 'Enter') runDevCmd(); });
      go('devClearEnemies', () => {
        this.clearEnemies();
        this.pushFeed('적 전체 제거', 'wave');
      });
      go('devNuke', () => this.devNuke());
      go('btnSettings', () => { this.enterFullscreen(); this.openSettings(this.state === 'lobby' ? 'lobbyScreen' : 'menu'); });
      go('btnLobbyBack', () => this.leaveLobbyToMain());
      const modeWrap = $('lobbyModes');
      if (modeWrap) {
        modeWrap.addEventListener('click', (e) => {
          const b = e.target.closest('[data-mode]');
          if (!b) return;
          this.setLobbyMode(b.getAttribute('data-mode'));
          this.playStep(2);
        });
      }
      go('menuFsBtn', () => this.toggleFullscreen());
      /* ✚ 협동 부활 — 6초간 계속 누르고 있어야 한다 */
      const rvBtn = $('btnRevive');
      if (rvBtn) {
        const rvStart = (e) => {
          if (e && e.cancelable) e.preventDefault();
          if (this.state !== 'playing' || this.P.dead) return;
          this.reviveHolding = true;
        };
        const rvEnd = () => { this.reviveHolding = false; };
        rvBtn.addEventListener('touchstart', rvStart, { passive: false });
        rvBtn.addEventListener('touchend', rvEnd);
        rvBtn.addEventListener('touchcancel', rvEnd);
        rvBtn.addEventListener('mousedown', rvStart);
        rvBtn.addEventListener('mouseleave', rvEnd);
        window.addEventListener('mouseup', rvEnd);
      }
      $('menu').addEventListener('pointerdown', (e) => {
        if (e.target && e.target.id === 'menuFsBtn') return;
        this.enterFullscreen();
      }, { passive: true });
      /* 🎮 하단 [플레이] — 가운데 팝업(모드 선택 → 맵 선택)을 열고 닫는다 */
      go('lbPlayBtn', () => {
        this.enterFullscreen();
        this.setPlayPanel();
      });
      go('playClose', () => this.setPlayPanel(false));
      go('playBack', () => this.playStep(1));
      go('playChangeMode', () => this.playStep(1));
      const playModalEl = $('playModal');
      if (playModalEl) playModalEl.addEventListener('click', (e) => { if (e.target === playModalEl) this.setPlayPanel(false); });
      go('lbInvBtn', () => { this.enterFullscreen(); this.audio.ui(); this.openInventory(); });
      go('lbSettingsBtn', () => { this.enterFullscreen(); this.audio.ui(); this.openSettings('lobbyScreen'); });
      go('lbXmasShopBtn', () => { this.enterFullscreen(); this.audio.ui(); this.openShop(); });
      go('lbShopBtn', () => { this.enterFullscreen(); this.audio.ui(); this.openGoldShop(); });
      /* 👥 친구 · 1:1 쪽지 · 💬 채팅 · 🎯 스코프 슬라이더 (ALPHA v1.8.5) */
      go('lbFriendsBtn', () => this.openFriends('friends'));
      go('lbMailBtn', () => this.openMail());
      go('lbNoteBtn', () => { this.enterFullscreen(); this.openLog(); });
      go('lbBackBtn', () => { this.leaveLobbyToMain(); });
      go('friendsClose', () => this.closeFriends());
      go('frDmBack', () => { this._frWith = null; if ($('frDM')) $('frDM').classList.add('hidden'); this.refreshFriends(true); this.audio.ui(); });
      go('frDmSend', () => this.sendDM());
      go('frSearchBtn', () => { this.audio.ui(); this.searchUsers($('frSearchInput') ? $('frSearchInput').value : ''); });
      document.querySelectorAll('#frTabs .fr-tab').forEach((b) => {
        b.addEventListener('click', () => { this.setFrTab(b.getAttribute('data-frtab')); this.audio.ui(); });
      });
      if ($('frSearchInput')) $('frSearchInput').addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); this.searchUsers(e.target.value); } });
      if ($('frDmInput')) $('frDmInput').addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); this.sendDM(); } });
      if ($('friendsModal')) {
        $('friendsModal').addEventListener('click', (e) => {
          const add = e.target.closest('[data-fr-add]');
          if (add) { this.frAdd(add.getAttribute('data-fr-add')); return; }
          const acc = e.target.closest('[data-fr-accept]');
          if (acc) { this.frRespond(acc.getAttribute('data-fr-accept'), true); return; }
          const rej = e.target.closest('[data-fr-reject]');
          if (rej) { this.frRespond(rej.getAttribute('data-fr-reject'), false); return; }
          const dm = e.target.closest('[data-fr-dm]');
          if (dm) { this.openDM(dm.getAttribute('data-fr-dm'), dm.getAttribute('data-fr-dm-name')); return; }
          const fol = e.target.closest('[data-fr-follow]');
          if (fol) {
            const code = fol.getAttribute('data-fr-follow');
            const mode = fol.getAttribute('data-fr-mode');
            this.closeFriends();
            this.enterFullscreen();
            this.setLobbyMode(mode === 'dm' || mode === 'sb' ? mode : 'coop');
            this.joinRoomCode(code, mode);
          }
        });
      }
      if ($('roomChatSend')) $('roomChatSend').addEventListener('click', () => {
        const i = $('roomChatInput'); if (i) { this.chatSend(i.value); i.value = ''; i.focus(); }
      });
      if ($('roomChatInput')) $('roomChatInput').addEventListener('keydown', (e) => {
        if (e.key === 'Enter') { e.preventDefault(); this.chatSend(e.target.value); e.target.value = ''; }
      });
      if ($('gameChatSend')) $('gameChatSend').addEventListener('click', () => {
        const i = $('gameChatInput');
        if (i) { this.chatSend(i.value); i.value = ''; }
        this.chatToggle(false);
      });
      if ($('gameChatInput')) $('gameChatInput').addEventListener('keydown', (e) => {
        if (e.key === 'Enter') { e.preventDefault(); this.chatSend(e.target.value); e.target.value = ''; this.chatToggle(false); }
        if (e.key === 'Escape') { e.preventDefault(); this.chatToggle(false); }
      });
      go('gameChatToggle', () => this.chatToggle());
      go('devAwp', () => {
        const ok = this.equipWeapon('awp');
        this.syncDevUI();
        if (ok) this.pushFeed('🎯 AWP 장착 · 조준하면 1×~4× 스코프', 'wave');
      });
      go('devUsers', () => this.openDevUsers());
      go('devUsersClose', () => {
        $('devUsersModal').classList.remove('on');
        if (this.state === 'lobby') this.showScreen('lobbyScreen');
        else if (this.state === 'menu') this.showScreen('menu');
        else this.hideScreens();
      });
      go('devUsersRefresh', () => this.devUsersSearch($('devUsersSearch') ? $('devUsersSearch').value : ''));
      if ($('devUsersSearch')) $('devUsersSearch').addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); this.devUsersSearch(e.target.value); } });
      this.bindAwpZoom();
      document.addEventListener('pointerdown', (e) => {
        if (e.target && (e.target.id === 'menuFsBtn' || e.target.tagName === 'INPUT')) return;
        if (!document.fullscreenElement && !document.webkitFullscreenElement) this.enterFullscreen();
      }, { capture: true, passive: true });
      go('btnCreate', () => this.requireLogin(() => { this.enterFullscreen(); this.createRoom(); }));
      go('btnJoin', () => this.requireLogin(() => { this.enterFullscreen(); this.joinRoom(); }));
      go('btnCopyLink', () => this.copyLink());
      go('btnShare', () => this.shareLink());
      go('btnStart', () => this.requireLogin(() => { this.enterFullscreen(); this.lobbyStart(); }));
      go('lobbyLeave', () => this.leaveRoom());
      go('btnResume', () => this.resume());
      go('btnPauseSettings', () => { $('pause').classList.remove('on'); this.openSettings('pause'); });
      go('btnQuit', () => this.quitMatch());
      go('btnRestart', () => {
        $('over').classList.remove('on');
        this.enterFullscreen();
        if (this.netRole) { this.quitMatch(); return; }
        if (this.lobbyMode === 'sandbox') this.startSandbox(); else this.startSolo();
      });
      go('btnToMenu', () => { $('over').classList.remove('on'); this.quitMatch(); });
      go('pauseBtn', () => this.pause());
      go('btnWaveSkip', () => this.pressWaveSkip());
      go('fsBtn', () => this.toggleFullscreen());
      go('sbBtn', () => this.toggleScoreboard());
      go('sbClose', () => this.toggleScoreboard(false));
      $('sbWrap').addEventListener('click', (e) => { if (e.target === $('sbWrap')) this.toggleScoreboard(false); });
      go('muteBtn', () => this.toggleSound());
      go('settingsDone', () => this.closeSettings());
      go('settingsCloseX', () => this.closeSettings());
      go('btnEditHud', () => this.openHudEditor());
      go('edReset', () => {
        this._edDraft = {};
        this._edAlphaTmp = 1;
        document.querySelectorAll('#edStage .ed-btn').forEach((el) => { el.style.transform = ''; });
        this.updateEdScaleUI();
        this.syncEdAlphaUI();
        this.applyBtnAlpha(1);
      });
      go('edScaleDown', () => this.setEdScale(-0.1));
      go('edScaleUp', () => this.setEdScale(0.1));
      /* 🫥 투명도 슬라이더 — 편집기 미리보기와 실제 게임 버튼에 바로 적용 */
      const edAlpha = $('edAlphaRange');
      if (edAlpha) {
        edAlpha.addEventListener('input', () => this.setEdAlpha(Number(edAlpha.value) / 100));
      }
      go('edAlphaDown', () => this.setEdAlpha(this.edAlphaTmp() - 0.05));
      go('edAlphaUp', () => this.setEdAlpha(this.edAlphaTmp() + 0.05));
      const edRange = $('edScaleRange');
      if (edRange) {
        edRange.addEventListener('input', () => {
          if (!this._edSel) return;
          const cur = Object.assign({ x: 0, y: 0, scale: 1 }, this._edDraft[this._edSel] || {});
          cur.scale = clamp(Number(edRange.value) / 100, 0.6, 1.8);
          this._edDraft[this._edSel] = cur;
          const el = document.querySelector('#edStage .ed-btn[data-id="' + this._edSel + '"]');
          if (el) this.edApply(el, cur);
          this.updateEdScaleUI();
        });
      }
      go('edCancel', () => {
        $('hudEditor').classList.remove('on');
        $('settings').classList.add('on');
        this.applyBtnAlpha();            /* 저장된 값으로 되돌린다 */
      });
      go('edSave', () => {
        this.settings.btnPos = Object.assign({}, this._edDraft || {});
        this.settings.btnAlpha = this.edAlphaTmp();
        this.saveSettings();
        this.applyBtnPos();
        this.applyBtnAlpha();
        $('hudEditor').classList.remove('on');
        $('settings').classList.add('on');
        this.toast('버튼 위치·투명도가 저장되었습니다.');
      });
      document.querySelectorAll('#edStage .ed-btn').forEach((el) => {
        let drag = null;
        el.addEventListener('pointerdown', (e) => {
          e.preventDefault();
          const id = el.dataset.id;
          this.edSelect(el);
          const cur = Object.assign({ x: 0, y: 0, scale: 1 }, (this._edDraft && this._edDraft[id]) || {});
          drag = { id, sx: e.clientX, sy: e.clientY, bx: cur.x || 0, by: cur.y || 0, scale: Number(cur.scale) || 1 };
          try { el.setPointerCapture(e.pointerId); } catch (_) {}
        });
        el.addEventListener('pointermove', (e) => {
          if (!drag) return;
          const nx = Math.round(drag.bx + (e.clientX - drag.sx));
          const ny = Math.round(drag.by + (e.clientY - drag.sy));
          this._edDraft[drag.id] = { x: nx, y: ny, scale: drag.scale };
          this.edApply(el, this._edDraft[drag.id]);
        });
        const endDrag = () => { drag = null; };
        el.addEventListener('pointerup', endDrag);
        el.addEventListener('pointercancel', endDrag);
      });
      this.applyBtnPos();
      this.applyBtnAlpha();
      go('btnExportAcct', () => {
        const code = this.encodeAccountCode();
        $('acctCodeOut').value = code;
        if (navigator.clipboard && navigator.clipboard.writeText) {
          navigator.clipboard.writeText(code).then(
            () => this.toast('계정 코드를 복사했어요! 메모장에 저장해 두세요', 2600),
            () => this.toast('아래 칸의 코드를 길게 눌러 복사해 주세요', 2600)
          );
        } else {
          this.toast('아래 칸의 코드를 길게 눌러 복사해 주세요', 2600);
        }
      });
      go('btnImportAcct', () => this.importAccountCode($('acctCodeIn').value));
      go('rotDismiss', () => $('rotate').classList.remove('on'));
      document.querySelectorAll('[data-back]').forEach(b => b.addEventListener('click', () => {
        this.showScreen(b.getAttribute('data-back'));
      }));
      go('soundTog', () => {
        this.settings.sound = !this.settings.sound;
        this.audio.on = this.settings.sound;
        $('soundTog').textContent = this.settings.sound ? '켜짐' : '꺼짐';
        $('soundTog').classList.toggle('on', this.settings.sound);
        this.saveSettings();
      });
      /* 🎵 로비 BGM 켜기/끄기 (설정에 저장) */
      go('bgmTog', () => {
        this.settings.bgm = this.settings.bgm === false;
        this.syncBgmUI();
        this.saveSettings();
        this.updateBgm();
        this.audio.ui();
      });
      /* 🔊 웨이브 안내 TTS 켜기/끄기 */
      go('ttsTog', () => {
        this.settings.waveTts = this.settings.waveTts === false;
        this.syncTtsUI();
        this.saveSettings();
        if (this.settings.waveTts === false) this.stopWaveTts();
        else this.sayWave('웨이브 안내 음성 켬');
        this.audio.ui();
      });
      go('shakeTog', () => {
        this.settings.shake = !this.settings.shake;
        $('shakeTog').textContent = this.settings.shake ? '켜짐' : '꺼짐';
        $('shakeTog').classList.toggle('on', this.settings.shake);
        this.saveSettings();
      });
      go('minimapTog', () => {
        this.settings.minimap = !this.settings.minimap;
        this.syncMinimapUI();
        this.saveSettings();
      });
      go('adsModeTog', () => {
        this.settings.adsMode = this.settings.adsMode === 'toggle' ? 'hold' : 'toggle';
        const isToggle = this.settings.adsMode === 'toggle';
        $('adsModeTog').textContent = isToggle ? '토글' : '홀드';
        $('adsModeTog').classList.toggle('on', true);
        if (!isToggle) this.input.ads = false;
        this.saveSettings();
      });
      /* 🎚 그래픽 품질 (낮음 · 보통 · 높음) */
      document.querySelectorAll('#gfxSeg .gfx-btn').forEach((b) => {
        b.addEventListener('click', () => this.setGfx(b.getAttribute('data-gfx')));
      });
      this.syncGfxUI();
      /* 에임 보정 · 자동 발사 토글 */
      const syncAimTog = () => {
        const a = $('aimAssistTog'), f = $('autoFireTog');
        if (a) {
          a.textContent = this.settings.aimAssist ? '켜짐' : '꺼짐';
          a.classList.toggle('on', !!this.settings.aimAssist);
        }
        if (f) {
          f.textContent = this.settings.autoFire ? '켜짐' : '꺼짐';
          f.classList.toggle('on', !!this.settings.autoFire);
        }
      };
      this.syncAimTog = syncAimTog;
      go('aimAssistTog', () => {
        this.settings.aimAssist = !this.settings.aimAssist;
        syncAimTog();
        this.saveSettings();
        this.audio.ui();
      });
      go('autoFireTog', () => {
        this.settings.autoFire = !this.settings.autoFire;
        syncAimTog();
        this.saveSettings();
        this.audio.ui();
      });
      const sens = $('sens'), asens = $('adsSens');
      const sync = () => {
        $('sensVal').textContent = Number(sens.value).toFixed(2);
        $('adsSensVal').textContent = Number(asens.value).toFixed(2);
      };
      sens.addEventListener('input', () => {
        this.settings.sens = parseFloat(sens.value); sync(); this.saveSettings();
      });
      asens.addEventListener('input', () => {
        this.settings.adsSens = parseFloat(asens.value); sync(); this.saveSettings();
      });
      $('setName').addEventListener('input', (e) => {
        this.settings.name = (e.target.value || '플레이어').slice(0, 12);
        this.P.name = this.settings.name;
        $('nickChip').textContent = this.settings.name;
        this.saveSettings();
      });
      $('joinCode').addEventListener('input', (e) => {
        e.target.value = e.target.value.replace(/[^0-9]/g, '').slice(0, 4);
      });
      $('joinCode').addEventListener('keydown', (e) => { if (e.key === 'Enter') this.joinRoom(); });

      /* 🚪 방 공개/비공개 토글 · 열린 방 새로고침 · [입장] 바로 참가 */
      this.syncRoomVisUI();
      document.querySelectorAll('#roomVisBtns .lb-vis-btn').forEach((b) => {
        b.addEventListener('click', () => this.setRoomPublic(b.getAttribute('data-vis') === 'public'));
      });
      /* ⚔️ 대기실 팀전 — 방장은 개인전/팀전, 모두는 내 팀(레드·블루) */
      document.querySelectorAll('#dmFormatBtns .lb-vis-btn').forEach((b) => {
        b.addEventListener('click', () => {
          if (this.netRole !== 'host') { this.toast('방장만 개인전·팀전을 바꿀 수 있어요', 2200); return; }
          this.setDmTeamMode(b.getAttribute('data-dmformat') === 'team');
        });
      });
      document.querySelectorAll('#dmTeamBtns .lb-team-btn').forEach((b) => {
        b.addEventListener('click', () => this.pickTeam(b.getAttribute('data-team')));
      });
      go('openRoomsRefresh', () => { this.audio.ui(); this.refreshOpenRooms(); });
      const orList = $('openRoomsList');
      if (orList) {
        orList.addEventListener('click', (e) => {
          const btn = e.target.closest('[data-join-code]');
          if (!btn || btn.disabled) return;
          this.enterFullscreen();
          this.joinRoomCode(btn.getAttribute('data-join-code'), btn.getAttribute('data-join-mode'));
        });
      }
      /* 창 닫기 / 백그라운드로 갈 때 공개 방 목록에서 내 방 행 삭제 */
      window.addEventListener('pagehide', () => this.flushRoomRow());
      window.addEventListener('beforeunload', () => this.flushRoomRow());
    }

    openSettings(back) {
      this._settingsBack = back || 'menu';
      $('sens').value = this.settings.sens;
      $('adsSens').value = this.settings.adsSens;
      $('setName').value = this.settings.name;
      $('sensVal').textContent = this.settings.sens.toFixed(2);
      $('adsSensVal').textContent = this.settings.adsSens.toFixed(2);
      $('soundTog').textContent = this.settings.sound ? '켜짐' : '꺼짐';
      $('soundTog').classList.toggle('on', this.settings.sound);
      this.syncBgmUI();
      this.syncTtsUI();
      $('shakeTog').textContent = this.settings.shake ? '켜짐' : '꺼짐';
      $('shakeTog').classList.toggle('on', this.settings.shake);
      this.syncMinimapUI();
      $('adsModeTog').textContent = this.settings.adsMode === 'toggle' ? '토글' : '홀드';
      $('adsModeTog').classList.toggle('on', true);
      this.syncGfxUI();
      this.syncDevUI();
      if (this.syncAimTog) this.syncAimTog();
      this.applySkin();
      this.updateMenuProfile();
      if (this._settingsBack === 'pause') $('hud').classList.add('hidden');
      this.showScreen('settings');
    }
    closeSettings() {
      const back = this._settingsBack || 'menu';
      if (back === 'pause') {
        $('hud').classList.remove('hidden');
        this.showScreen('pause');
      } else {
        this.showScreen(back);
      }
    }

    enterFullscreen() {
      const el = document.documentElement;
      const fsEl = document.fullscreenElement || document.webkitFullscreenElement;
      if (!fsEl) {
        const req = el.requestFullscreen || el.webkitRequestFullscreen;
        if (req) {
          Promise.resolve(req.call(el)).then(() => {
            if (U.isTouch() && screen.orientation && screen.orientation.lock) {
              screen.orientation.lock('landscape').catch(() => {});
            }
          }).catch(() => {});
        }
      }
    }
    toggleFullscreen() {
      const fsEl = document.fullscreenElement || document.webkitFullscreenElement;
      if (fsEl) {
        const exit = document.exitFullscreen || document.webkitExitFullscreen;
        if (exit) Promise.resolve(exit.call(document)).catch(() => {});
      } else {
        this.enterFullscreen();
      }
    }
    toggleSound() {
      this.settings.sound = !this.settings.sound;
      this.audio.on = this.settings.sound;
      this.updateBgm();
      $('muteBtn').textContent = this.settings.sound ? '🔊' : '🔇';
      this.saveSettings();
    }
    /* ============================================================
       🎵 로비 BGM (audio/lobby_bgm.mp3)
       · 메인 화면과 3D 로비에서 계속 이어진다 (화면을 옮겨도 끊지 않음)
       · 판에 들어가면 멈추고, 메인·로비로 돌아오면 이어서 재생
       · 모바일 자동재생 정책 — 첫 터치/키 이후에 시작 (그때까지 조용히 대기)
       ============================================================ */
    /* ============================================================
       🔊 웨이브 안내 음성 (TTS) — 웨이브 시작 · 보스 웨이브 · 웨이브 클리어
       · 브라우저 speechSynthesis (ko-KR) · 지원하지 않으면 조용히 건너뜀
       · 설정에서 끌 수 있고, 판을 나가거나 잠시 멈추면 말하던 것을 끊는다
       ============================================================ */
    sayWave(text) {
      if (this.settings.waveTts === false) return;
      if (typeof window === 'undefined' || !window.speechSynthesis || typeof window.SpeechSynthesisUtterance === 'undefined') return;
      try {
        const s = window.speechSynthesis;
        s.cancel();
        const u = new window.SpeechSynthesisUtterance(String(text));
        u.lang = 'ko-KR';
        u.rate = 1.0;
        u.pitch = 1.0;
        u.volume = 1.0;
        s.speak(u);
      } catch (e) {}
    }
    stopWaveTts() {
      try { if (typeof window !== 'undefined' && window.speechSynthesis) window.speechSynthesis.cancel(); } catch (e) {}
    }
    syncTtsUI() {
      const b = $('ttsTog');
      if (!b) return;
      const on = this.settings.waveTts !== false;
      b.textContent = on ? '켜짐' : '꺼짐';
      b.classList.toggle('on', on);
    }
    bgmWanted() {
      if (this.settings.bgm === false) return false;
      if (this.audio && this.audio.on === false) return false;   /* 사운드 꺼짐 → BGM 도 꺼짐 */
      if (this.state === 'playing' || this.state === 'paused' || this.state === 'over') return false;
      const s = document.querySelector('.screen.on');
      const id = s ? s.id : 'menu';
      return id === 'menu' || id === 'lobbyScreen' || id === 'settings' || id === 'changelog';
    }
    syncBgmUI() {
      const b = $('bgmTog');
      if (!b) return;
      const on = this.settings.bgm !== false;
      b.textContent = on ? '켜짐' : '꺼짐';
      b.classList.toggle('on', on);
    }
    ensureBgm() {
      if (this._bgm) return this._bgm;
      if (typeof Audio === 'undefined') return null;
      let el;
      try {
        el = new Audio('audio/lobby_bgm.mp3?v=283');
        el.loop = true;
        el.preload = 'auto';
        el.volume = 0;
      } catch (e) { return null; }
      this._bgm = el;
      /* 첫 터치·키로 브라우저의 자동재생 잠금이 풀리면 바로 시작 */
      const kick = () => { this._bgmGesture = true; this.updateBgm(); };
      ['pointerdown', 'touchstart', 'keydown'].forEach((ev) =>
        document.addEventListener(ev, kick, { once: true, passive: true }));
      return el;
    }
    updateBgm() {
      const el = this.ensureBgm();
      if (!el) return;
      const want = this.bgmWanted();
      const target = want ? 0.30 : 0;
      if (want) {
        if (el.paused) {
          const pr = el.play();
          if (pr && pr.catch) pr.catch(() => { this._bgmGesture = false; });
        }
      }
      clearInterval(this._bgmFadeT);
      if (this._bgmVolumeSet === target) return;
      this._bgmVolumeSet = target;
      if (!want) {
        /* 부드럽게 줄이고 멈춘다 */
        this._bgmFadeT = setInterval(() => {
          el.volume = Math.max(0, el.volume - 0.06);
          if (el.volume <= 0.001) { clearInterval(this._bgmFadeT); this._bgmVolumeSet = null; el.pause(); }
        }, 50);
      } else {
        el.volume = Math.min(target, el.volume + 0.04);
        this._bgmFadeT = setInterval(() => {
          el.volume = Math.min(target, el.volume + 0.04);
          if (el.volume >= target - 0.001) { clearInterval(this._bgmFadeT); }
        }, 60);
      }
    }
    btnTransform(p, id) {
      /* x0 · y0 = 저장된 이동값(px). 저장값이 없으면 0 (예: 버튼 위치를 한 번도 안 옮긴 기기) */
      const x = Math.round((p && p.x) || 0), y = Math.round((p && p.y) || 0);
      const s = clamp(Number(p && p.scale) || 1, 0.6, 1.8);
      /* 🎯 배율 슬라이더는 원래 top:50% + translateY(-50%) 로 세로 중앙에 있다 — 그 기준을 유지한 채 옮긴다 */
      const t = id === 'awpZoom'
        ? `translate(${x}px, calc(-50% + ${y}px))`
        : `translate(${x}px, ${y}px)`;
      return `${t} scale(${s.toFixed(2)})`;
    }
    applyBtnPos() {
      const bp = this.settings.btnPos || {};
      ['btnFire', 'btnAds', 'btnReload', 'btnJump', 'btnCrouch', 'btnSlide', 'btnSprint', 'btnLeanL', 'btnLeanR'].forEach((id) => {
        const el = $(id);
        if (!el) return;
        const p = bp[id];
        el.style.transform = p ? this.btnTransform(p, id) : '';
      });
      /* 🎯 AWP 배율 조정 슬라이더 — 스코프 안(.sc-wrap)에도 같은 위치·크기를 적용 */
      const zs = document.querySelector('#awpScope .sc-wrap');
      if (zs) {
        const p = bp.awpZoom;
        zs.style.transform = p ? this.btnTransform(p, 'awpZoom') : '';
      }
    }
    edApply(el, p) { if (el) el.style.transform = this.btnTransform(p || {}, el.dataset ? el.dataset.id : null); }
    /* ============================================================
       🫥 조작 버튼 투명도 — 버튼 위치 편집기의 슬라이더 (20% ~ 100%)
       · settings.btnAlpha 에 저장(localStorage)되고, 게임 안 조작 버튼과
         AWP 조준 조이스틱에 그대로 적용된다
       ============================================================ */
    btnAlpha() {
      const a = Number(this.settings && this.settings.btnAlpha);
      return (a >= 0.2 && a <= 1) ? a : 1;
    }
    edAlphaTmp() {
      const a = Number(this._edAlphaTmp);
      return (a >= 0.2 && a <= 1) ? a : this.btnAlpha();
    }
    applyBtnAlpha(val) {
      const a = clamp(val === undefined ? this.btnAlpha() : Number(val), 0.2, 1);
      const v = a.toFixed(2);
      ['btnFire', 'btnAds', 'btnReload', 'btnJump', 'btnCrouch', 'btnSlide', 'btnSprint', 'btnLeanL', 'btnLeanR'].forEach((id) => {
        const el = $(id);
        if (el) el.style.opacity = v;
      });
      /* 편집기 안의 미리보기 버튼도 같은 값으로 */
      document.querySelectorAll('#edStage .ed-btn').forEach((el) => { el.style.opacity = v; });
    }
    syncEdAlphaUI() {
      const a = this.edAlphaTmp();
      if ($('edAlphaRange')) $('edAlphaRange').value = Math.round(a * 100);
      if ($('edAlphaVal')) $('edAlphaVal').textContent = Math.round(a * 100) + '%';
      if ($('edAlphaBox')) $('edAlphaBox').classList.toggle('ed-dim', a >= 1);
    }
    setEdAlpha(v) {
      this._edAlphaTmp = clamp(Number(v) || 1, 0.2, 1);
      this.syncEdAlphaUI();
      this.applyBtnAlpha(this._edAlphaTmp);   /* 미리보기 즉시 반영 */
      this.audio.ui();
    }
    edSelect(el) {
      this._edSel = el.dataset.id;
      document.querySelectorAll('#edStage .ed-btn').forEach((b) => b.classList.toggle('sel', b.dataset.id === this._edSel));
      this.updateEdScaleUI();
    }
    updateEdScaleUI() {
      const p = (this._edDraft && this._edSel && this._edDraft[this._edSel]) || null;
      const s = clamp(Number(p && p.scale) || 1, 0.6, 1.8);
      if ($('edScaleVal')) $('edScaleVal').textContent = Math.round(s * 100) + '%';
      if ($('edScaleRange')) $('edScaleRange').value = Math.round(s * 100);
      if ($('edScaleBox')) $('edScaleBox').classList.toggle('off', !this._edSel);
    }
    setEdScale(delta) {
      if (!this._edSel) { this.toast('먼저 버튼을 눌러 선택해 주세요'); return; }
      const id = this._edSel;
      const cur = Object.assign({ x: 0, y: 0, scale: 1 }, this._edDraft[id] || {});
      cur.scale = clamp((Number(cur.scale) || 1) + delta, 0.6, 1.8);
      this._edDraft[id] = cur;
      const el = document.querySelector('#edStage .ed-btn[data-id="' + id + '"]');
      this.edApply(el, cur);
      this.updateEdScaleUI();
    }
    openHudEditor() {
      this._edDraft = JSON.parse(JSON.stringify(this.settings.btnPos || {}));
      this._edSel = null;
      this._edAlphaTmp = this.btnAlpha();
      document.querySelectorAll('#edStage .ed-btn').forEach((el) => {
        const p = this._edDraft[el.dataset.id];
        el.classList.remove('sel');
        el.style.transform = p ? this.btnTransform(p, el.dataset.id) : '';
      });
      this.updateEdScaleUI();
      this.syncEdAlphaUI();
      this.applyBtnAlpha(this._edAlphaTmp);
      $('settings').classList.remove('on');
      $('hudEditor').classList.add('on');
    }
    toggleScoreboard(force) {
      const el = $('sbWrap');
      const on = force === undefined ? el.classList.contains('hidden') : force;
      el.classList.toggle('hidden', !on);
      if (on) this.renderScoreboard();
    }

    bindNetworkHash() {
      const grab = () => {
        const m = (location.hash || '').match(/room=(\d{4})/);
        if (!m) return;
        if ($('joinCode')) $('joinCode').value = m[1];
        if (this.state === 'menu') {
          this.lobbyMode = 'coop';
          this.enterLobby();
          this.toast('방 코드 ' + m[1] + ' 가 들어갔어요 · 참가를 눌러 주세요', 3200);
        }
      };
      grab();
      window.addEventListener('hashchange', grab);
    }

    /* ============================================================
       INPUT
       ============================================================ */
    /* ============================================================
       🎯 AWP 스코프 · 1×~4× 배율 슬라이드
       ============================================================ */
    setAwpZoom(z, save) {
      this.awpZoom = clamp(Number(z) || 1, 1, 4);
      const k = (this.awpZoom - 1) / 3;
      const lab = $('awpZoomLbl');
      if (lab) lab.textContent = this.awpZoom.toFixed(1) + '×';
      const fill = $('awpZoomFill');
      if (fill) fill.style.height = (k * 100).toFixed(1) + '%';
      const knob = $('awpZoomKnob');
      if (knob) knob.style.bottom = (k * 100).toFixed(1) + '%';
      if (save) { this.settings.awpZoom = this.awpZoom; this.saveSettings(); }
    }
    syncAwpScope(on) {
      if (this.awpScopeOn === on) return;
      this.awpScopeOn = on;
      const el = $('awpScope');
      if (el) el.classList.toggle('on', on);
      if ($('cross')) $('cross').style.opacity = on ? '0' : '';
      if (on) this.setAwpZoom(this.awpZoom, false);
      /* 🎯 예전의 AWP 전용 조준 조이스틱은 없앴다 — 스코프 중에도 오른쪽 화면 드래그로 시점을 돌린다 */
    }
    bindAwpZoom() {
      const track = $('awpZoomTrack');
      if (!track) return;
      this.setAwpZoom(this.awpZoom, false);
      let dragging = false;
      const applyFromEvent = (e) => {
        const r = track.getBoundingClientRect();
        const k = clamp(1 - (e.clientY - r.top) / Math.max(1, r.height), 0, 1);
        this.setAwpZoom(1 + k * 3, false);
      };
      const down = (e) => {
        dragging = true;
        try { track.setPointerCapture(e.pointerId); } catch (err) {}
        applyFromEvent(e);
        e.preventDefault(); e.stopPropagation();
      };
      const move = (e) => { if (!dragging) return; applyFromEvent(e); e.preventDefault(); };
      const up = (e) => {
        if (!dragging) return;
        dragging = false;
        this.settings.awpZoom = this.awpZoom; this.saveSettings();
        this.audio.ui();
      };
      track.addEventListener('pointerdown', down);
      track.addEventListener('pointermove', move);
      track.addEventListener('pointerup', up);
      track.addEventListener('pointercancel', up);
    }

    /* ============================================================
       💬 방 채팅 — 로비·게임 안에서 같은 방 사람끼리
       ============================================================ */
    chatName() { return (this.P && this.P.name) || this.settings.name || '플레이어'; }
    /* ⌨️ 채팅 입력 중인가 — 이때는 이동·시점·사격 입력을 멈추고 글자만 받는다 */
    chatTyping() {
      const inp = $('gameChatInput');
      const bar = $('gameChatBar');
      if (!inp || !bar || bar.classList.contains('hidden')) return false;
      return document.activeElement === inp;
    }
    inRoom() { return !!(this.net && this.net.code && (this.netRole === 'host' || this.netRole === 'client')); }
    syncChatVisible() {
      const room = this.inRoom();
      const lobby = this.state === 'lobby';
      const play = this.state === 'playing' || this.state === 'paused';
      const rc = $('roomChat'), gc = $('gameChat');
      if (rc) rc.classList.toggle('hidden', !(room && lobby));
      if (gc) gc.classList.toggle('hidden', !(room && play));
      if (!(room && play) && $('gameChatBar')) $('gameChatBar').classList.add('hidden');
    }
    chatSend(raw) {
      const text = String(raw || '').replace(/[\r\n]+/g, ' ').trim().slice(0, 120);
      if (!text) return;
      const name = this.chatName();
      if (this.inRoom()) {
        const m = { t: 'chat', n: name, x: text };
        if (this.netRole === 'host') this.net.broadcast(m);
        else this.net.send(m);
      }
      this.chatShow(name, text, true);
      this.audio.ui();
    }
    chatShow(name, text, mine) {
      /* 게임 안 피드 */
      const log = $('gameChatLog');
      if (!mine && $('gameChatBar') && $('gameChatBar').classList.contains('hidden')) {
        /* 채팅창이 닫혀 있을 때 새 소식이 오면 💬 버튼에 빨간 점 */
        const dot = $('gameChatDot');
        if (dot) {
          dot.classList.remove('hidden');
          clearTimeout(this._chatDotT);
          this._chatDotT = setTimeout(() => dot.classList.add('hidden'), 6000);
        }
      }
      if (log) {
        const row = document.createElement('div');
        row.className = 'gc-line' + (mine ? ' me' : '');
        row.innerHTML = '<b>' + escapeHtml(name) + '</b>' + escapeHtml(text);
        log.appendChild(row);
        while (log.children.length > 4) log.removeChild(log.firstChild);
        setTimeout(() => { row.style.transition = 'opacity .6s'; row.style.opacity = '0'; setTimeout(() => { if (row.parentNode) row.remove(); }, 700); }, 11000);
      }
      /* 로비 방 채팅 기록 */
      const rlog = $('roomChatLog');
      if (rlog) {
        const empty = rlog.querySelector('.rc-empty');
        if (empty) empty.remove();
        const row = document.createElement('div');
        row.className = 'rc-line' + (mine ? ' me' : '');
        row.innerHTML = '<b>' + escapeHtml(name) + '</b>' + escapeHtml(text);
        rlog.appendChild(row);
        while (rlog.children.length > 40) rlog.removeChild(rlog.firstChild);
        rlog.scrollTop = rlog.scrollHeight;
      }
    }
    chatToggle(force) {
      const bar = $('gameChatBar');
      if (!bar) return;
      const on = force === undefined ? bar.classList.contains('hidden') : !!force;
      bar.classList.toggle('hidden', !on);
      if (on) {
        const inp = $('gameChatInput');
        if ($('gameChatDot')) $('gameChatDot').classList.add('hidden');
        /* ⌨️ 채팅 중에는 시점 회전을 멈추고 글자만 받는다 (포인터 락 해제) */
        this.input.fire = false; this.input.ads = false;
        this.mouseDown = false;
        this.stick.active = false; this.stick.x = 0; this.stick.y = 0;
        if ($('stick')) $('stick').classList.add('hidden');
        this.look.active = false;
        if (document.pointerLockElement) { try { document.exitPointerLock(); } catch (e) {} }
        if (inp) { inp.value = ''; setTimeout(() => inp.focus(), 30); }
      } else {
        if ($('gameChatInput')) $('gameChatInput').blur();
        /* 보내거나 닫으면 바로 다시 움직이고 볼 수 있게 */
        this.mouseDown = false;
        if (this.state === 'playing' && !U.isTouch()) this.lockPointer();
      }
    }
    chatRefreshRoom() {
      const rlog = $('roomChatLog');
      if (rlog && !rlog.children.length) rlog.innerHTML = '<div class="rc-empty">같은 방 친구와 여기서 대화해요.</div>';
    }

    /* ============================================================
       👥 친구 · 가입자 목록 · 1:1 쪽지
       ============================================================ */
    frName(u) { return (u && (u.display_name || u.username)) || '플레이어'; }
    frWhen(iso) {
      if (!iso) return '';
      const t = new Date(iso).getTime();
      if (!t) return '';
      const d = Math.max(0, (Date.now() - t) / 1000);
      if (d < 60) return '방금';
      if (d < 3600) return Math.floor(d / 60) + '분 전';
      if (d < 86400) return Math.floor(d / 3600) + '시간 전';
      return Math.floor(d / 86400) + '일 전';
    }
    frAvatar(name) { return escapeHtml((name || '?').slice(0, 1)); }
    openFriends(tab) {
      this.enterFullscreen();
      if (!this.isLoggedIn()) {
        this.toast('로그인하면 친구를 추가하고 1:1 쪽지를 주고받을 수 있어요', 2800);
        this.openAccount();
        return;
      }
      $('frDM').classList.add('hidden');
      this._frWith = null;
      this.setFrTab(tab || 'friends');
      this.showScreen('friendsModal');
      this.audio.ui();
      this.refreshFriends(true);
      if (!this._frPoll) {
        this._frPoll = setInterval(() => {
          if (!$('friendsModal') || !$('friendsModal').classList.contains('on')) return;
          if (this._frWith) this.loadDM(this._frWith, true);
          else this.refreshFriends(false);
        }, 4000);
      }
    }
    closeFriends() {
      $('friendsModal').classList.remove('on');
      this._frWith = null;
      if (this.state === 'lobby') this.showScreen('lobbyScreen');
      else if (this.state === 'menu') this.showScreen('menu');
      else this.hideScreens();
      this.audio.ui();
    }
    setFrTab(tab) {
      this._frTab = tab === 'requests' || tab === 'find' ? tab : 'friends';
      /* 다른 탭을 고르면 열려 있던 1:1 쪽지 창을 닫는다 */
      this._frWith = null;
      if ($('frDM')) $('frDM').classList.add('hidden');
      document.querySelectorAll('#frTabs .fr-tab').forEach((b) => {
        b.classList.toggle('on', b.getAttribute('data-frtab') === this._frTab);
      });
      $('frPaneFriends').classList.toggle('hidden', this._frTab !== 'friends');
      $('frPaneRequests').classList.toggle('hidden', this._frTab !== 'requests');
      $('frPaneFind').classList.toggle('hidden', this._frTab !== 'find');
      $('frFoot').textContent = this._frTab === 'find'
        ? '아이디를 눌러 친구 요청을 보낼 수 있어요. (받은 요청은 서로 수락하면 친구가 됩니다)'
        : '친구에게 💬 를 누르면 1:1 쪽지를 보낼 수 있어요.';
      if (this._frTab === 'find' && !this._frUsers) this.searchUsers('');
    }
    refreshFriends(noToast) {
      return LSF.DB.friendsList().then((res) => {
        if (!res || !res.ok) {
          if (!noToast) this.toast((res && res.error) || '친구 목록을 불러오지 못했어요', 2200);
          return res;
        }
        this._frData = res;
        /* 내용이 그대로면 다시 그리지 않는다 (불필요한 다시 그리기로 목록 스크롤·버튼이 흔들리지 않게) */
        const sig = JSON.stringify(res.friends || []) + '|' + JSON.stringify(res.incoming || []) + '|' + JSON.stringify(res.outgoing || []) + '|' + (res.request_count || 0) + '|' + (res.unread || 0);
        if (sig !== this._frSig) { this._frSig = sig; this.renderFriends(); }
        this.updateFriendBadge(res.request_count, res.unread);
        return res;
      });
    }
    renderFriends() {
      const d = this._frData;
      if (!d) return;
      if ($('frMe')) $('frMe').textContent = '@' + (d.me ? d.me.username : '');
      if ($('frCntFriends')) $('frCntFriends').textContent = d.friend_count || 0;
      if ($('frCntReq')) $('frCntReq').textContent = d.request_count || 0;
      /* 친구 목록 */
      const fl = $('frFriendsList');
      if (fl) {
        if (!(d.friends || []).length) {
          fl.innerHTML = '<div class="fr-empty">아직 친구가 없어요.<br>[유저 찾기]에서 아이디로 친구를 추가해 보세요.</div>';
        } else {
          fl.innerHTML = d.friends.map((f) => {
            const nm = this.frName(f);
            const state = f.online ? '<span class="on">● 온라인</span>' : '○ ' + this.frWhen(f.last_seen_at);
            const room = f.room ? '<span class="on"> · 방 ' + escapeHtml(f.room.code) + '</span>' : '';
            const unread = f.unread ? '<i class="fr-badge">' + f.unread + '</i>' : '';
            const follow = f.room ? '<button class="fr-btn pri" data-fr-follow="' + escapeHtml(f.room.code) + '" data-fr-mode="' + escapeHtml(f.room.mode || 'coop') + '">방 따라가기</button>' : '';
            return '<div class="fr-row' + (f.online ? ' on' : '') + '">' +
              '<span class="fr-av">' + this.frAvatar(nm) + '</span>' +
              '<span class="fr-info"><b>' + escapeHtml(nm) + '</b><small>@' + escapeHtml(f.username) + ' · ' + state + room + '</small></span>' +
              '<span class="fr-acts">' + follow +
              '<button class="fr-btn" data-fr-dm="' + escapeHtml(f.username) + '" data-fr-dm-name="' + escapeHtml(nm) + '">💬' + unread + '</button>' +
              '</span></div>';
          }).join('');
        }
      }
      /* 받은 요청 */
      const rl = $('frReqList');
      if (rl) {
        if (!(d.incoming || []).length) rl.innerHTML = '<div class="fr-empty">받은 친구 요청이 없어요.</div>';
        else rl.innerHTML = d.incoming.map((r) => {
          const nm = this.frName(r);
          return '<div class="fr-row"><span class="fr-av">' + this.frAvatar(nm) + '</span>' +
            '<span class="fr-info"><b>' + escapeHtml(nm) + '</b><small>@' + escapeHtml(r.username) + ' · ' + this.frWhen(r.created_at) + '</small></span>' +
            '<span class="fr-acts"><button class="fr-btn good" data-fr-accept="' + escapeHtml(r.username) + '">수락</button>' +
            '<button class="fr-btn bad" data-fr-reject="' + escapeHtml(r.username) + '">거절</button></span></div>';
        }).join('');
      }
      const ol = $('frOutList');
      if (ol) {
        if (!(d.outgoing || []).length) ol.innerHTML = '<div class="fr-empty">보낸 요청이 없어요.</div>';
        else ol.innerHTML = d.outgoing.map((r) => {
          const nm = this.frName(r);
          return '<div class="fr-row"><span class="fr-av">' + this.frAvatar(nm) + '</span>' +
            '<span class="fr-info"><b>' + escapeHtml(nm) + '</b><small>@' + escapeHtml(r.username) + ' · 수락을 기다리는 중</small></span></div>';
        }).join('');
      }
    }
    searchUsers(q) {
      const list = $('frUserList');
      if (list) list.innerHTML = '<div class="fr-empty">찾는 중…</div>';
      return LSF.DB.usersSearch(q).then((res) => {
        if (!res || !res.ok) {
          if (list) list.innerHTML = '<div class="fr-empty">' + escapeHtml((res && res.error) || '불러오지 못했어요') + '</div>';
          if (res && res.needLogin) this.toast('로그인이 필요해요', 2200);
          return res;
        }
        this._frUsers = res.users || [];
        this.renderUsers();
        return res;
      });
    }
    renderUsers() {
      const list = $('frUserList');
      if (!list) return;
      const arr = this._frUsers || [];
      if (!arr.length) { list.innerHTML = '<div class="fr-empty">찾는 가입자가 없어요.</div>'; return; }
      list.innerHTML = arr.map((u) => {
        const nm = this.frName(u);
        const st = u.friend ? '<span class="on">● 친구</span>' : (u.incoming ? '<span class="on">받은 요청</span>' : (u.outgoing ? '요청 보냄' : '○ ' + this.frWhen(u.last_seen_at)));
        let act;
        if (u.friend) act = '<button class="fr-btn" data-fr-dm="' + escapeHtml(u.username) + '" data-fr-dm-name="' + escapeHtml(nm) + '">💬</button>';
        else if (u.incoming) act = '<button class="fr-btn good" data-fr-accept="' + escapeHtml(u.username) + '">수락</button>';
        else if (u.outgoing) act = '<button class="fr-btn" disabled>요청됨</button>';
        else act = '<button class="fr-btn pri" data-fr-add="' + escapeHtml(u.username) + '">친구 추가</button>';
        return '<div class="fr-row"><span class="fr-av">' + this.frAvatar(nm) + '</span>' +
          '<span class="fr-info"><b>' + escapeHtml(nm) + '</b><small>@' + escapeHtml(u.username) + ' · ' + st + '</small></span>' +
          '<span class="fr-acts">' + act + '</span></div>';
      }).join('');
    }
    frAdd(username) {
      return LSF.DB.friendRequest(username).then((res) => {
        if (!res || !res.ok) { this.toast((res && res.error) || '요청을 보내지 못했어요', 2400); return res; }
        this.toast(res.status === 'accepted' ? '🤝 바로 친구가 되었어요!' : '👥 친구 요청을 보냈어요', 2000);
        this.audio.ui();
        this.refreshFriends(true);
        if (this._frUsers) { const u = this._frUsers.find((x) => x.username === username); if (u) { u.outgoing = res.status !== 'accepted'; u.friend = res.status === 'accepted'; this.renderUsers(); } }
        return res;
      });
    }
    frRespond(username, accept) {
      return LSF.DB.friendRespond(username, accept).then((res) => {
        if (!res || !res.ok) { this.toast((res && res.error) || '처리하지 못했어요', 2400); return res; }
        this.toast(accept ? '🤝 친구가 되었어요!' : '요청을 거절했어요', 1800);
        this.audio.ui();
        this.refreshFriends(true);
        if (this._frUsers) { this.searchUsers($('frSearchInput') ? $('frSearchInput').value : ''); }
        return res;
      });
    }
    openDM(username, name) {
      this._frWith = username;
      this._dmSig = null;
      if ($('frDmName')) $('frDmName').textContent = name || username;
      if ($('frDmLog')) $('frDmLog').innerHTML = '<div class="fr-empty">불러오는 중…</div>';
      $('frDM').classList.remove('hidden');
      this.loadDM(username, true);
      const inp = $('frDmInput');
      if (inp) { inp.value = ''; setTimeout(() => inp.focus(), 40); }
    }
    loadDM(username, quiet) {
      return LSF.DB.dmList(username).then((res) => {
        if (!res || !res.ok) {
          if (!quiet && $('frDmLog')) $('frDmLog').innerHTML = '<div class="fr-empty">' + escapeHtml((res && res.error) || '쪽지를 불러오지 못했어요') + '</div>';
          return res;
        }
        if (this._frWith !== username) return res;
        if ($('frDmName') && res.with) $('frDmName').textContent = this.frName(res.with);
        if ($('frDmState') && res.with) $('frDmState').textContent = res.with.online ? '● 온라인' : this.frWhen(res.with.last_seen_at) + ' 접속';
        const log = $('frDmLog');
        const msig = JSON.stringify(res.messages || []) + '|' + (res.with ? (res.with.online ? 1 : 0) : 0);
        if (log && msig !== this._dmSig) {
          this._dmSig = msig;
          const msgs = res.messages || [];
          if (!msgs.length) log.innerHTML = '<div class="fr-empty">첫 쪽지를 보내 보세요.</div>';
          else {
            const atBottom = log.scrollHeight - log.scrollTop - log.clientHeight < 40;
            log.innerHTML = msgs.map((m) => {
              const t = new Date(m.created_at);
              const hh = (t.getHours() < 10 ? '0' : '') + t.getHours() + ':' + (t.getMinutes() < 10 ? '0' : '') + t.getMinutes();
              return '<div class="dm ' + (m.mine ? 'me' : 'you') + '">' + escapeHtml(m.body) + '<small>' + hh + '</small></div>';
            }).join('');
            if (atBottom || quiet === false) log.scrollTop = log.scrollHeight;
          }
        }
        this.updateFriendBadge();
        return res;
      });
    }
    sendDM() {
      const inp = $('frDmInput');
      if (!inp || !this._frWith) return;
      const body = inp.value.trim();
      if (!body) return;
      inp.value = '';
      LSF.DB.dmSend(this._frWith, body).then((res) => {
        if (!res || !res.ok) { this.toast((res && res.error) || '쪽지를 보내지 못했어요', 2400); return; }
        this.loadDM(this._frWith, false);
      });
    }
    updateFriendBadge(reqCount, unread) {
      if (reqCount === undefined || unread === undefined) {
        const d = this._frData || {};
        reqCount = d.request_count || 0; unread = d.unread || 0;
      }
      this._frBadge = (reqCount || 0) + (unread || 0);
      const dot = $('friendsDot');
      if (dot) dot.classList.toggle('hidden', !(this._frBadge > 0));
      if ($('frCntFriends') && this._frData) $('frCntFriends').textContent = this._frData.friend_count || 0;
      if ($('frCntReq')) $('frCntReq').textContent = reqCount || 0;
    }
    pollFriendBadge() {
      if (!this.isLoggedIn()) { this.updateFriendBadge(0, 0); return; }
      LSF.DB.friendsList().then((res) => {
        if (!res || !res.ok) return;
        this._frData = res;
        if ($('friendsModal') && $('friendsModal').classList.contains('on')) this.renderFriends();
        this.updateFriendBadge(res.request_count, res.unread);
      });
    }
    openDevUsers() {
      this.showScreen('devUsersModal');
      this.devUsersSearch('');
    }
    devUsersSearch(q) {
      const list = $('devUsersList');
      if (list) list.innerHTML = '<div class="fr-empty">불러오는 중…</div>';
      return LSF.DB.usersSearch(q).then((res) => {
        if (!res || !res.ok) {
          if (list) list.innerHTML = '<div class="fr-empty">' + escapeHtml((res && res.error) || '불러오지 못했어요') + (res && res.needLogin ? ' — 로그인이 필요합니다' : '') + '</div>';
          return res;
        }
        const arr = res.users || [];
        if ($('devUsersCnt')) $('devUsersCnt').textContent = arr.length + '명';
        if (!list) return res;
        if (!arr.length) { list.innerHTML = '<div class="fr-empty">가입자가 없어요.</div>'; return res; }
        list.innerHTML = arr.map((u) => {
          const nm = this.frName(u);
          return '<div class="fr-row"><span class="fr-av">' + this.frAvatar(nm) + '</span>' +
            '<span class="fr-info"><b>' + escapeHtml(nm) + '</b><small>@' + escapeHtml(u.username) + ' · 코인 ' + (u.coins || 0) + ' · ' + this.frWhen(u.last_seen_at) + (u.friend ? ' · 친구' : '') + '</small></span></div>';
        }).join('');
        return res;
      });
    }

    bindInput() {
      const canvas = this.canvas;
      const unlock = () => { this.audio.init(); this.audio.resume(); };

      window.addEventListener('keydown', (e) => {
        unlock();
        /* 아이디·비밀번호·우편 같은 입력칸에서는 게임 단축키가 글자를 먹지 않게 */
        const t = e.target;
        if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable)) {
          if (e.code === 'Escape' && t.blur) t.blur();
          return;
        }
        this.keys[e.code] = true;
        if (e.code === 'Escape') {
          /* 🛒 상점 창이 열려 있으면 먼저 닫는다 (일시정지보다 우선) */
          if (this.shopOpen) this.closeGameShop();
          else if (this.state === 'playing') this.pause();
          else if (this.state === 'paused') this.resume();
        }
        if (e.code === 'KeyR' && this.state === 'playing' && !this.shopOpen) this.reload();
        if (e.code === 'KeyB' && this.state === 'playing' && !this.shopOpen) this.openGameShop();
        if (e.code === 'Enter' && this.state === 'playing') { e.preventDefault(); this.chatToggle(true); }
        if (e.code === 'KeyF' && this.state === 'playing') this.reviveHolding = true;
        if (this.state === 'playing') {
          if (e.code === 'KeyZ' && !this._proneKHeld) { this._proneKHeld = true; this.toggleProne(); }
          if (e.code === 'KeyQ' && !this._leanKL) { this._leanKL = true; this.leanKeyL = true; this.updateLeanTarget(); this.syncLeanUI(); }
          if (e.code === 'KeyE' && !this._leanKR) { this._leanKR = true; this.leanKeyR = true; this.updateLeanTarget(); this.syncLeanUI(); }
        }
        if (e.code === 'Tab') { e.preventDefault(); this.toggleScoreboard(); }
        if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) e.preventDefault();
      });
      window.addEventListener('keyup', (e) => {
        this.keys[e.code] = false;
        if (e.code === 'KeyF') this.reviveHolding = false;
        if (e.code === 'KeyZ') this._proneKHeld = false;
        if (e.code === 'KeyQ') { this._leanKL = false; this.leanKeyL = false; this.updateLeanTarget(); this.syncLeanUI(); }
        if (e.code === 'KeyE') { this._leanKR = false; this.leanKeyR = false; this.updateLeanTarget(); this.syncLeanUI(); }
      });

      canvas.addEventListener('mousedown', (e) => {
        unlock();
        if (this.state !== 'playing' || U.isTouch()) return;
        if (e.button === 0) { this.input.fire = true; this.fire(); if (!U.isTouch()) this.lockPointer(); }
        if (e.button === 2) this.input.ads = true;
      });
      window.addEventListener('mouseup', (e) => {
        if (e.button === 0) this.input.fire = false;
        if (e.button === 2) this.input.ads = false;
      });
      canvas.addEventListener('contextmenu', (e) => e.preventDefault());

      canvas.addEventListener('mousemove', (e) => {
        if (this.state !== 'playing') return;
        if (this.chatTyping()) return;       /* ⌨️ 채팅 입력 중에는 시점 고정 */
        if (document.pointerLockElement === canvas || this.mouseDown) {
          const s = this.lookSpeed();
          this.P.yaw -= (e.movementX || 0) * s;
          this.P.pitch -= (e.movementY || 0) * s;
          this.P.pitch = clamp(this.P.pitch, -1.45, 1.45);
          this.lookInputT = 0;
        }
      });
      canvas.addEventListener('mousedown', () => { this.mouseDown = true; });
      window.addEventListener('mouseup', () => { this.mouseDown = false; });

      /* ---- touch ---- */
      const touchWrap = $('touch');
      const onStart = (e) => {
        unlock();
        if (this.state !== 'playing') return;
        for (const t of e.changedTouches) {
          const x = t.clientX, y = t.clientY;
          const w = window.innerWidth;
          if (x < w * 0.42 && !this.stick.active) {
            this.stick.active = true; this.stick.id = t.identifier;
            this.stick.cx = x; this.stick.cy = y; this.stick.x = 0; this.stick.y = 0;
            const el = $('stick');
            el.classList.remove('hidden');
            el.style.left = x + 'px'; el.style.top = y + 'px';
            $('stickKnob').style.transform = 'translate(0,0)';
          } else if (x >= w * 0.42 && !this.look.active) {
            this.look.active = true; this.look.id = t.identifier;
            this.look.lx = x; this.look.ly = y;
          }
        }
        e.preventDefault();
      };
      const onMove = (e) => {
        if (this.state !== 'playing') return;
        if (this.chatTyping()) return;       /* ⌨️ 채팅 입력 중에는 이동·시점 고정 */
        for (const t of e.changedTouches) {
          if (t.identifier === this.stick.id) {
            const dx = t.clientX - this.stick.cx, dy = t.clientY - this.stick.cy;
            const max = 52, len = Math.hypot(dx, dy) || 1;
            const k = Math.min(1, len / max);
            this.stick.x = (dx / len) * k; this.stick.y = (dy / len) * k;
            $('stickKnob').style.transform = `translate(${this.stick.x * 40}px,${this.stick.y * 40}px)`;
          } else if (t.identifier === this.look.id) {
            const dx = t.clientX - this.look.lx, dy = t.clientY - this.look.ly;
            this.look.lx = t.clientX; this.look.ly = t.clientY;
            const s = this.lookSpeed() * 1.25;
            this.P.yaw -= dx * s;
            this.P.pitch = clamp(this.P.pitch - dy * s, -1.45, 1.45);
            this.lookInputT = 0;
          }
        }
        e.preventDefault();
      };
      const onEnd = (e) => {
        for (const t of e.changedTouches) {
          if (t.identifier === this.stick.id) {
            this.stick.active = false; this.stick.id = -1; this.stick.x = 0; this.stick.y = 0;
            $('stick').classList.add('hidden');
          }
          if (t.identifier === this.look.id) { this.look.active = false; this.look.id = -1; }
        }
      };
      touchWrap.addEventListener('touchstart', onStart, { passive: false });
      touchWrap.addEventListener('touchmove', onMove, { passive: false });
      touchWrap.addEventListener('touchend', onEnd);
      touchWrap.addEventListener('touchcancel', onEnd);

      const holdBtn = (id, on, off) => {
        const el = $(id);
        const start = (e) => { e.preventDefault(); e.stopPropagation(); el.classList.add('on'); on(); };
        const end = (e) => { e.preventDefault(); e.stopPropagation(); el.classList.remove('on'); off && off(); };
        el.addEventListener('touchstart', start, { passive: false });
        el.addEventListener('touchend', end);
        el.addEventListener('touchcancel', end);
        el.addEventListener('mousedown', start);
        el.addEventListener('mouseup', end);
        el.addEventListener('mouseleave', (e) => { if (el.classList.contains('on')) end(e); });
      };
      holdBtn('btnFire', () => { this.input.fire = true; this.fire(); }, () => { this.input.fire = false; });
      holdBtn('btnAds', () => {
        if (this.settings.adsMode === 'toggle') {
          this.input.ads = !this.input.ads;
          $('btnAds').classList.toggle('on', this.input.ads);
        } else {
          this.input.ads = true;
        }
      }, () => {
        if (this.settings.adsMode !== 'toggle') {
          this.input.ads = false;
        } else {
          $('btnAds').classList.toggle('on', this.input.ads);
        }
      });
      $('btnReload').addEventListener('touchstart', (e) => { e.preventDefault(); this.reload(); }, { passive: false });
      $('btnReload').addEventListener('click', () => this.reload());
      $('btnJump').addEventListener('touchstart', (e) => { e.preventDefault(); this.input.jumpHeld = true; this.tryJump(); }, { passive: false });
      $('btnJump').addEventListener('touchend', () => { this.input.jumpHeld = false; });
      $('btnJump').addEventListener('touchcancel', () => { this.input.jumpHeld = false; });
      $('btnJump').addEventListener('mousedown', () => { this.input.jumpHeld = true; });
      window.addEventListener('mouseup', () => { this.input.jumpHeld = false; });
      $('btnJump').addEventListener('click', () => this.tryJump());
      /* 🧎 앉기 · 엎드리기 — 한 버튼, 누를 때마다 3단계 순환
         서기 → (1번) 웅크리기 → (2번) 엎드리기 → (3번) 일어서기 */
      const crouchBtn = $('btnCrouch');
      if (crouchBtn) {
        const tapCrouch = (e) => {
          if (e && e.cancelable) e.preventDefault();
          if (this.devOn('fly')) return;
          this._crouchTapAt = performance.now();
          this.cycleStance();
        };
        crouchBtn.addEventListener('touchstart', tapCrouch, { passive: false });
        crouchBtn.addEventListener('mousedown', tapCrouch);
        /* 터치 뒤 따라오는 click 이 한 번 더 넘기지 않게 (키보드·자동화 click 은 통과) */
        crouchBtn.addEventListener('click', () => {
          if (performance.now() - (this._crouchTapAt || 0) < 450) return;
          if (!this.devOn('fly')) this.cycleStance();
        });
      }
      /* 🛷 슬라이드 — 전용 버튼 (1.5초 쿨타임 · 기력 5) */
      const slideBtn = $('btnSlide');
      if (slideBtn) {
        const doSlide = (e) => {
          if (e && e.cancelable) e.preventDefault();
          if (this.state !== 'playing' || this.P.dead) return;
          if (!this.devOn('fly')) this.startSlide(true);
        };
        slideBtn.addEventListener('touchstart', doSlide, { passive: false });
        slideBtn.addEventListener('click', () => doSlide());
      }
      const leanTap = (dir) => {
        if (this.state !== 'playing' || this.P.dead) return;
        this.leanTap = this.leanTap === dir ? 0 : dir;
        this.updateLeanTarget();
        this.syncLeanUI();
      };
      [['btnLeanL', -1], ['btnLeanR', 1]].forEach((pair) => {
        const el = $(pair[0]);
        if (!el) return;
        el.addEventListener('touchstart', (e) => { e.preventDefault(); e.stopPropagation(); leanTap(pair[1]); }, { passive: false });
        el.addEventListener('click', () => leanTap(pair[1]));
      });
      const togSprint = () => {
        if (this.P.stamina > 5) {
          this.P.sprint = !this.P.sprint;
          if ($('btnSprint')) $('btnSprint').classList.toggle('on', this.P.sprint);
        }
      };
      if ($('btnSprint')) {
        $('btnSprint').addEventListener('touchstart', (e) => { e.preventDefault(); togSprint(); }, { passive: false });
        $('btnSprint').addEventListener('click', () => togSprint());
      }
    }

    lockPointer() {
      if (U.isTouch()) return;
      if (document.pointerLockElement !== this.canvas) {
        try { this.canvas.requestPointerLock(); } catch (e) {}
      }
    }
    lookSpeed() {
      const base = 0.0023;
      const adsMul = this.P.ads ? (this.settings.adsSens / Math.max(0.1, this.settings.sens)) : 1;
      return base * this.settings.sens * adsMul;
    }
    tryJump() {
      if (this.state !== 'playing' || this.P.dead) return;
      /* 앉거나 엎드린 상태에서 점프하면 먼저 일어난다 */
      if (this.P.crouch || this.P.prone) {
        this.P.crouch = false; this.P.prone = false;
        this.syncStanceUI();
        return;
      }
      if (this.P.onGround) { this.P.vel.y = 5.4; this.P.onGround = false; }
    }
    stanceCode() {
      return this.P.prone ? 2 : (this.P.crouch ? 1 : 0);
    }
    syncStanceUI() {
      const b = $('btnCrouch');
      if (b) {
        const on = !!this.P.crouch, pr = !!this.P.prone;
        b.classList.toggle('on', on);
        b.classList.toggle('prone', pr);
        /* 버튼 그림·글씨 = 다음에 할 동작 — ▼ 앉기 / ▬ 엎드리기 / ▲ 일어서기(▼ 를 위아래로 뒤집은 모양) */
        const ic = b.querySelector('.cico'), tx = b.querySelector('.ctxt');
        if (ic) ic.textContent = pr ? '▲' : on ? '▬' : '▼';
        if (tx) tx.textContent = pr ? '일어서기' : on ? '엎드리기' : '앉기';
      }
      this.syncLeanUI();
    }
    /* 🧎 버튼 한 번 = 자세 한 단계 — 서기 → 앉기 → 엎드리기 → 서기 */
    cycleStance() {
      if (this.state !== 'playing' || this.P.dead) return;
      const P = this.P;
      if (P.prone) { P.prone = false; P.crouch = false; }            /* 엎드리기 → 일어서기 */
      else if (P.crouch) { P.crouch = false; P.prone = true; P.slide.t = 0; }  /* 앉기 → 엎드리기 */
      else { P.slide.t = 0; P.prone = false; P.crouch = true; }      /* 서기 → 앉기 */
      this.keepHeldWeapon();
      this.syncStanceUI();
    }
    /* 자세를 바꿔도 손에 든 무기는 그대로 — 총 모델이 장비 상태와 어긋나 있으면 다시 맞춘다 */
    keepHeldWeapon() {
      const w = this.weapon;
      if (!w) return;
      /* 내가 산·받은 무기만 설정에 남긴다 (눈싸움 모드가 쥐여 준 눈덩이는 그대로) */
      const owned = w === 'awp' ? !!this.profile.awpUnlocked
        : (w === 'snowball' ? !!this.profile.snowballUnlocked
          : (w === 'ak47' ? !!this.profile.ak47Unlocked
            : (w === 'deagle' ? !!this.profile.deagleUnlocked
              : (w === 'karambit' ? !!this.profile.karambitUnlocked : true))));
      if (owned && this.settings.weapon !== w) this.settings.weapon = w;
      if (this.vm && this.vm.weapon !== w) this.applyWeapon();
    }
    /* 앉기 토글 — 키보드 C/Ctrl */
    toggleCrouch() {
      if (this.state !== 'playing' || this.P.dead) return;
      const P = this.P;
      if (P.prone) { P.prone = false; P.crouch = false; }
      else if (P.crouch) { P.crouch = false; }
      else { P.slide.t = 0; P.crouch = true; }
      this.keepHeldWeapon();
      this.syncStanceUI();
    }
    /* 예전 이름 — 키보드·기존 호출부가 그대로 쓴다 (이제 더블탭 슬라이드는 없다) */
    crouchTap() {
      this.toggleCrouch();
    }
    /* 엎드리기 — 전용 버튼/키 */
    toggleProne() {
      if (this.state !== 'playing' || this.P.dead) return;
      const P = this.P;
      P.prone = !P.prone;
      if (P.prone) { P.crouch = false; P.slide.t = 0; }
      this.keepHeldWeapon();
      this.syncStanceUI();
    }
    startSlide(force) {
      const P = this.P;
      if (P.dead || !P.onGround) return false;
      /* 이미 미끄러지는 중이면 다시 시작하지 않는다 */
      if (P.slide.t > 0.05) return false;
      /* 🕒 슬라이드가 끝난 뒤 1.5초는 다시 미끄러지지 않는다 */
      if (P.slideCd > 0) return false;
      if (!force && P.ads) return false;
      const spd = Math.hypot(P.vel.x, P.vel.z);
      const sprinting = P.sprint || !!this.keys['ShiftLeft'] || this.stick.y < -0.8;
      if (!force && (!sprinting || spd < 3.4)) return false;
      /* ⚡ 기력 5를 쓰고, 5가 없으면 슬라이드할 수 없다 (개발 무한 기력은 제외) */
      if (!this.devOn('infStam')) {
        if (P.stamina < 5) return false;
        P.stamina = Math.max(0, P.stamina - 5);
        if ($('stamNum')) $('stamNum').textContent = Math.round(P.stamina);
        if ($('stamFill')) {
          $('stamFill').style.width = Math.max(0, P.stamina) + '%';
          $('stamFill').classList.toggle('low', P.stamina <= 30);
        }
      }
      let dx, dz;
      if (spd > 0.8) { dx = P.vel.x / spd; dz = P.vel.z / spd; }
      else { dx = -Math.sin(P.yaw); dz = -Math.cos(P.yaw); }
      P.slide.t = 0.85;   /* 기존 0.68초 → 더 길고(약 1.5배 거리) 시원하게 */
      P.slide.dx = dx;
      P.slide.dz = dz;
      P.sprint = false; P.crouch = false; P.prone = false;
      if ($('btnSprint')) $('btnSprint').classList.remove('on');
      if ($('btnSlide')) $('btnSlide').classList.add('on');
      this.audio.ui();
      this.syncStanceUI();
      return true;
    }

    /* 몸 기울이기(리드) — 벽 모서리에서 몸을 내밀어 쏘기 */
    updateLeanTarget() {
      let v = (this.leanTap || 0) + (this.leanKeyR ? 1 : 0) + (this.leanKeyL ? -1 : 0);
      v = clamp(v, -1, 1);
      this.P.lean = v;
    }
    syncLeanUI() {
      const l = $('btnLeanL'), r = $('btnLeanR');
      const tl = (this.leanTap || 0) < 0 || !!this.leanKeyL;
      const tr = (this.leanTap || 0) > 0 || !!this.leanKeyR;
      if (l) l.classList.toggle('on', tl);
      if (r) r.classList.toggle('on', tr);
    }
    /* 기울인 만큼 시야를 옆으로 옮기되 벽을 뚫지 않도록 거리 제한 */
    leanAmount() {
      const P = this.P;
      const la = P.leanA;
      if (Math.abs(la) < 0.03) return 0;
      const sgn = la > 0 ? 1 : -1;
      const dx = Math.cos(P.yaw) * sgn, dz = -Math.sin(P.yaw) * sgn;
      const eyeY = P.pos.y + P.eye;
      const want = 0.44 * Math.abs(la);
      let best = 0;
      for (let d = want; d >= 0.05; d -= 0.065) {
        if (this.leanFreePoint(P.pos.x + dx * d, eyeY, P.pos.z + dz * d)) { best = d; break; }
      }
      return sgn * best;
    }
    leanFreePoint(x, y, z) {
      const cs = this.world.colliders;
      for (let i = 0; i < cs.length; i++) {
        const c = cs[i];
        if (c.maxY < y - 0.25 || c.minY > y + 0.25) continue;
        if (x > c.minX - 0.16 && x < c.maxX + 0.16 && z > c.minZ - 0.16 && z < c.maxZ + 0.16) return false;
      }
      return true;
    }

    /* ============================================================
       🏕️ 3D 로비 — 내 캐릭터가 장착한 총을 들고 서 있는 대기 공간
       ============================================================ */
    enterLobby() {
      /* 로비는 언제나 선명하게 — 사망 블러·피격 테두리 잔여값을 지우고 들어간다 */
      if ($('gl')) $('gl').classList.remove('dead-blur');
      if ($('hurt')) $('hurt').style.opacity = 0;
      this._attendAutoShown = false;
      this.buildLobbyScene();
      this.state = 'lobby';
      this.showScreen('lobbyScreen');
      this.setPlayPanel(false, true);
      this.resize();
      this.syncLobbyModeUI();
      this.renderMapCards();
      this.syncLobbyRoom();
      this.syncLobbyPlayers();
      this.syncLobbyStartButton();
      this.syncAttendPill();
      this.updateMenuProfile();
      this.refreshLobbySkin();
      if (this.cloud && this.cloud.on) this.refreshMail(true);
      /* 👥 친구 배지 — 로비에 있는 동안 가끔씩 새 쪽지·요청을 확인 */
      this.pollFriendBadge();
      if (!this._frBadgeT) {
        this._frBadgeT = setInterval(() => {
          if (this.state === 'lobby' || this.state === 'playing') this.pollFriendBadge();
        }, 25000);
      }
      this.syncChatVisible();
      this.chatRefreshRoom();
      if (U.isTouch() && window.innerHeight > window.innerWidth * 1.15 && $('rotate')) $('rotate').classList.add('on');
      this.maybeAutoAttendance();
    }

    /* 🎁 로비에 들어오면 오늘 아직 안 받은 출석(일반·크리스마스)이 있을 때 출석 팝업을 저절로 띄운다.
       · 로비에 들어올 때마다 한 번 · 받을 게 없으면 뜨지 않는다
       · ✕ 로 닫으면 로비에 머무는 동안 다시 열지 않는다 */
    maybeAutoAttendance() {
      if (this._attendAutoShown) return;
      if (!this.isLoggedIn()) return;
      if (!this.canClaimNormalToday() && !this.canClaimToday()) return;
      this._attendAutoShown = true;
      clearTimeout(this._attendAutoT);
      this._attendAutoT = setTimeout(() => {
        if (this.state !== 'lobby') return;
        const nOK = this.canClaimNormalToday(), xOK = this.canClaimToday();
        if (!nOK && !xOK) return;
        const open = document.querySelector('.screen.on');
        if (open && open.id !== 'lobbyScreen') return;
        const pm = $('playModal');
        if (pm && pm.classList.contains('on')) return;
        this.openAttendance('lobbyScreen', nOK ? 'normal' : 'xmas');
      }, 420);
    }

    /* 메인(타이틀)으로 — 방에 있었다면 먼저 나간다 */
    leaveLobbyToMain() {
      if (this.netRole) this.leaveRoom(true);
      this.audio.ui();
      this.state = 'menu';
      this.showScreen('menu');
    }

    openLog() {
      this._logBack = this.state === 'lobby' ? 'lobbyScreen' : 'menu';
      this.showScreen('changelog');
      this.audio.ui();
    }

    setLobbyMode(m) {
      if (m === 'sandbox' && !this.devUnlocked) return;
      if (m === this.lobbyMode) return;
      if (this.netRole) this.leaveRoom(true);
      this.lobbyMode = m;
      this.mode = (m === 'coop' || m === 'dm' || m === 'sb') ? m : 'solo';
      this.audio.ui();
      this.syncLobbyModeUI();
      this.syncLobbyRoom();
      this.syncLobbyStartButton();
      this.applyWeapon();
      this.updateLobbySkinName();
      this.refreshLobbySkin();
    }

    syncLobbyModeUI() {
      this.syncMapAccess();
      document.querySelectorAll('#lobbyModes .lb-mode').forEach((b) => {
        b.classList.toggle('on', b.getAttribute('data-mode') === this.lobbyMode);
      });
      const slot = $('lobbyRoom');
      if (slot) slot.classList.toggle('hidden', this.lobbyMode === 'solo' || this.lobbyMode === 'sandbox');
      if ($('playModeName')) $('playModeName').textContent = this.lobbyModeName();
      if ($('playModeIco')) $('playModeIco').textContent = this.lobbyModeIcon();
    }

    /* 방 상태에 따라 '방 만들기/참가' 칸과 '방 안' 칸을 바꾼다 */
    syncLobbyRoom() {
      const inRoom = !!this.netRole;
      if ($('roomIdle')) $('roomIdle').classList.toggle('hidden', inRoom);
      if ($('roomLive')) $('roomLive').classList.toggle('hidden', !inRoom);
      const slot = $('lobbyRoom');
      if (slot) slot.classList.toggle('hidden', this.lobbyMode === 'solo' || this.lobbyMode === 'sandbox');
      if (inRoom && $('lobbyMode')) {
        $('lobbyMode').textContent = this.modeLabel();
      }
      this.syncLobbyTeamUI();
      this.syncLobbyStartButton();
    }

    /* 지금 모드 이름 (방 안•로비 공통) */
    modeLabel() {
      if (this.mode === 'dm') return this.dmTeamMode ? '⚔️ 팀 데스매치 · 레드 vs 블루' : '데스매치 · 서로 사격';
      if (this.mode === 'sb') return '❄️ 눈싸움 · 스노우볼 건 대전';
      return '협동 웨이브 · 같이 방어';
    }

    syncLobbyStartButton() {
      const b = $('btnStart'), lab = $('btnStartLabel');
      if (!b) return;
      let label = '▶ 게임 시작';
      let dis = false;
      if (this.lobbyMode === 'sandbox') label = '▶ 샌드박스 시작';
      else if (this.lobbyMode === 'coop' || this.lobbyMode === 'dm' || this.lobbyMode === 'sb') {
        if (!this.netRole) label = '＋ 방 만들고 시작';
        else if (this.netRole === 'client') { label = '방장을 기다리는 중…'; dis = true; }
        else label = (this.players.size > 1 ? '▶ 게임 시작 · ' + this.players.size + '명' : '▶ 게임 시작');
      }
      if (lab) lab.textContent = label; else b.textContent = label;
      b.disabled = dis;
    }

    /* ⚔️ 대기실 팀 설정 — 방장은 개인전/팀전, 모두는 내 팀(레드·블루)을 고른다 */
    syncLobbyTeamUI() {
      const box = $('dmTeamBox');
      if (!box) return;
      const inDm = (this.lobbyMode === 'dm' || this.mode === 'dm') && !!this.netRole;
      box.classList.toggle('hidden', !inDm);
      if (!inDm) return;
      const host = this.netRole === 'host';
      document.querySelectorAll('#dmFormatBtns .lb-vis-btn').forEach((b) => {
        const wantTeam = b.getAttribute('data-dmformat') === 'team';
        const on = (wantTeam === !!this.dmTeamMode);
        b.classList.toggle('on', on);
        b.setAttribute('aria-pressed', on ? 'true' : 'false');
        b.disabled = !host;
        b.classList.toggle('ro', !host);
      });
      const mine = this.myTeamId();
      document.querySelectorAll('#dmTeamBtns .lb-team-btn').forEach((b) => {
        const t = b.getAttribute('data-team');
        const on = !!(this.dmTeamMode && mine === t);
        b.classList.toggle('on', on);
        b.setAttribute('aria-pressed', on ? 'true' : 'false');
        b.disabled = !this.dmTeamMode;
      });
      const pick = $('dmTeamPick');
      if (pick) pick.classList.toggle('dim', !this.dmTeamMode);
      const note = $('dmTeamNote');
      if (note) {
        note.textContent = this.dmTeamMode
          ? (host ? '팀전 — 각자 레드·블루를 고를 수 있어요 · 아군끼리는 피해가 없어요'
                  : '팀전 — 버튼을 눌러 내 팀을 바꿀 수 있어요')
          : (host ? '개인전 — 팀전으로 바꾸면 레드 vs 블루로 시작해요'
                  : '방장이 팀전으로 바꾸면 팀을 고를 수 있어요');
      }
    }

    lobbyStart() {
      this.audio.ui();
      if (!this.isLoggedIn()) { this.requireLogin(() => this.lobbyStart()); return; }
      const m = this.lobbyMode;
      if (m === 'solo') { this.startSolo(); return; }
      if (m === 'sandbox') { this.startSandbox(); return; }
      if (!this.netRole) { this.createRoom(); return; }
      if (this.netRole === 'client') { this.toast('방장이 시작하기를 기다리고 있습니다', 2000); return; }
      this.hostStart();
    }

    /* ---------- 로비 3D 씬 ---------- */
    /* ☀️ 밝은 설경 — 검은 하늘 대신 새하얀 겨울 낮 하늘·눈빛 (밝은 배경에서도 캐릭터·UI가 또렷하게) */
    buildLobbyScene() {
      if (this.lobby) return this.lobby;
      const SKY = 0xeef4fb;
      const scene = new THREE.Scene();
      scene.background = new THREE.Color(SKY);
      scene.fog = new THREE.Fog(SKY, 24, 74);
      const camera = new THREE.PerspectiveCamera(46, 1, 0.1, 140);

      scene.add(new THREE.HemisphereLight(0xffffff, 0xdce8f5, 0.78));
      const key = new THREE.DirectionalLight(0xfffaf0, 1.0);
      key.position.set(-4.2, 8.5, 5.5); scene.add(key);
      const rim = new THREE.DirectionalLight(0x9fd4ff, 0.5);
      rim.position.set(4.5, 3.2, -6.5); scene.add(rim);
      const warm = new THREE.PointLight(0xffc98f, 0.4, 22, 2);
      warm.position.set(0.4, 2.6, 4.2); scene.add(warm);

      const root = new THREE.Group();
      scene.add(root);

      /* 눈밭 바닥 — 밝은 설경이라야 하늘과 이어진다 */
      const snowTex = U.tex.snow().clone();
      snowTex.needsUpdate = true; snowTex.repeat.set(9, 9);
      const snowMat = new THREE.MeshLambertMaterial({ map: snowTex, color: 0xffffff });
      const ground = new THREE.Mesh(new THREE.CircleGeometry(34, 48), snowMat);
      ground.rotation.x = -Math.PI / 2; ground.position.y = -0.02; root.add(ground);

      /* 전술 격자 — 밝은 눈 위에서도 읽히는 연한 청회색 */
      const grid = new THREE.GridHelper(44, 44, 0x8fb0c8, 0xb3cadd);
      grid.position.y = 0.004;
      if (grid.material) { grid.material.transparent = true; grid.material.opacity = 0.28; }
      root.add(grid);

      /* 원형 플랫폼 */
      const plate = new THREE.Mesh(new THREE.CylinderGeometry(3.05, 3.32, 0.3, 40), U.mat('metal', 6, 2));
      plate.position.y = 0.15; root.add(plate);
      const deckTex = U.tex.snow().clone();
      deckTex.needsUpdate = true; deckTex.repeat.set(4, 4);
      const deck = new THREE.Mesh(new THREE.CircleGeometry(2.98, 40), new THREE.MeshLambertMaterial({ map: deckTex, color: 0xf8fcff }));
      deck.rotation.x = -Math.PI / 2; deck.position.y = 0.306; root.add(deck);
      const ring = new THREE.Mesh(new THREE.TorusGeometry(3.02, 0.028, 8, 64),
        new THREE.MeshBasicMaterial({ color: 0xffb733, transparent: true, opacity: 0.8 }));
      ring.rotation.x = -Math.PI / 2; ring.position.y = 0.30; root.add(ring);
      const ring2 = new THREE.Mesh(new THREE.TorusGeometry(3.26, 0.012, 6, 64),
        new THREE.MeshBasicMaterial({ color: 0x5fc8ff, transparent: true, opacity: 0.5 }));
      ring2.rotation.x = -Math.PI / 2; ring2.position.y = 0.02; root.add(ring2);

      this.lobby = {
        scene, camera, root, t: 0, self: null, mates: new Map(),
        gunDefault: null, gunXmas: null, snow: null, ring
      };
      this.buildLobbyProps(root);
      this.spawnLobbyCharacter();
      return this.lobby;
    }

    /* 로비 주변 소품 — 모래주머니·상자·크리스마스 트리·기둥 조명 */
    buildLobbyProps(root) {
      const bagMat = U.mat('sandbag', 2, 1);
      /* ☀️ 밝은 낮 조명에서 하얗게 날아가지 않도록 로비 소품만 살짝 어둡게 튜닝 */
      const woodMat = U.mat('wood', 1, 1).clone(); woodMat.color.setHex(0xbfa079);
      const metalMat = U.mat('metal', 1, 1).clone(); metalMat.color.setHex(0x6e7a86);
      const box = (w, h, d, x, y, z, mat, ry) => {
        const m = new THREE.Mesh(U.unitBox(), mat);
        m.scale.set(w, h, d); m.position.set(x, y, z);
        if (ry) m.rotation.y = ry;
        root.add(m); return m;
      };

      /* 뒤쪽 모래주머니 벽 (반원) */
      for (let i = 0; i < 9; i++) {
        const a = Math.PI * 0.72 + (i / 8) * Math.PI * 0.56;
        const r = 6.6;
        box(1.5, 0.42, 0.62, Math.cos(a) * r, 0.21, Math.sin(a) * r, bagMat, -a + Math.PI / 2);
        if (i % 2 === 0) box(1.4, 0.36, 0.58, Math.cos(a) * r, 0.58, Math.sin(a) * r, bagMat, -a + Math.PI / 2);
      }
      /* 상자 더미 */
      box(1.5, 0.9, 1.2, -6.4, 0.45, 1.4, woodMat, -0.2);
      box(1.6, 0.85, 1.7, -6.1, 1.32, 1.2, woodMat, 0.15);
      box(0.9, 0.7, 0.9, -4.9, 0.35, 2.4, metalMat, 0.4);
      box(1.2, 0.8, 1.2, 6.6, 0.4, 1.2, woodMat, 0.25);
      box(1.0, 0.6, 1.0, 6.9, 1.05, 1.5, metalMat, -0.3);

      /* 크리스마스 트리 */
      const tree = new THREE.Group();
      tree.position.set(-7.2, 0, -3.2);
      const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.22, 1.1, 8), U.flat(0x5a3a22));
      trunk.position.y = 0.55; tree.add(trunk);
      const coneMat = U.flat(0x2f7d4a);
      [[1.5, 1.5, 1.2], [1.2, 1.3, 1.9], [0.86, 1.15, 2.5], [0.5, 0.9, 3.05]].forEach((c) => {
        const cone = new THREE.Mesh(new THREE.ConeGeometry(c[0], c[1], 10), coneMat);
        cone.position.y = c[2]; tree.add(cone);
      });
      for (let i = 0; i < 16; i++) {
        const a = (i / 16) * Math.PI * 2 * 2.2, y = 1.1 + (i % 8) * 0.28;
        const r = 1.42 - (y - 1.1) * 0.24;
        const bob = new THREE.Mesh(new THREE.SphereGeometry(0.055, 6, 5),
          U.glow(i % 3 === 0 ? 0xffe08a : (i % 3 === 1 ? 0xff5a5a : 0x8ce8ff)));
        bob.position.set(Math.cos(a) * r, y, Math.sin(a) * r); tree.add(bob);
      }
      const star = new THREE.Mesh(new THREE.OctahedronGeometry(0.18, 0), U.glow(0xffd465));
      star.position.y = 3.62; tree.add(star);
      tree.traverse((o) => { if (o.isMesh) o.castShadow = false; });
      root.add(tree);
      this.lobby.root.userData.tree = tree;

      /* 기둥 조명 */
      for (let i = 0; i < 4; i++) {
        const a = Math.PI * 0.25 + i * Math.PI * 0.5;
        const r = 9.4;
        const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.12, 3.4, 8), U.flat(0x2b323b));
        pole.position.set(Math.cos(a) * r, 1.7, Math.sin(a) * r); root.add(pole);
        const cap = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.14, 0.34), U.glow(0xffd08a));
        cap.position.set(Math.cos(a) * r, 3.44, Math.sin(a) * r); root.add(cap);
      }

      /* 눈 내림 */
      const N = 240;
      const arr = new Float32Array(N * 3);
      for (let i = 0; i < N; i++) {
        arr[i * 3] = U.rand(-16, 16);
        arr[i * 3 + 1] = U.rand(0, 14);
        arr[i * 3 + 2] = U.rand(-16, 16);
      }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(arr, 3));
      const snow = new THREE.Points(geo, new THREE.PointsMaterial({
        color: 0xffffff, size: 0.065, transparent: true, opacity: 0.95, depthWrite: false
      }));
      root.add(snow);
      this.lobby.snow = snow;
    }

    spawnLobbyCharacter() {
      const L = this.lobby;
      const sol = new LSF.Soldier('blue');
      sol.baseY = 0.31;
      sol.group.position.set(0, 0.31, 0);
      sol.group.rotation.y = 0.42;   /* 3/4 옆모습이라야 손에 큰 총이 읽힌다 */
      sol.setAim(true);
      /* ☀️ 밝은 하늘 위에서도 읽히게 — 진한 남색 글씨 + 흰 테두리 */
      sol.setName(this.settings.name || '플레이어', '#ffffff', null, 'rgba(11,22,34,.76)');
      sol.tag.scale.set(1.18, 0.295, 1);
      sol.tag.position.set(0, this.charTagY(sol.skin), 0);
      sol.setHP(100);
      L.scene.add(sol.group);
      L.self = sol;
      /* 🎅🕷️ 지금 고른 캐릭터 스킨을 바로 입힌다 */
      const nowSkin = this.charSkinId();
      if (nowSkin !== 'default') sol.setSkin(nowSkin);
      sol.tag.position.set(0, this.charTagY(nowSkin), 0);
      /* 손에 쥔 총 — 기본/크리스마스 두 벌을 만들어 두고 장착한 것만 보여 준다 */
      sol.rifle.visible = false;
      const gd = this.makeLobbyGun(false);
      const gx = this.makeLobbyGun(true);
      [gd, gx].forEach((g) => {
        g.position.set(0.10, 0.34, 0.16);
        g.rotation.x = 0.03;
        sol.torso.add(g);
      });
      gx.visible = false;
      L.gunDefault = gd; L.gunXmas = gx;
      /* 🎨 카모 스킨용 같은 총 — 입힌 패턴만 다르게 보여 준다 */
      const gc = this.makeLobbyGun(false);
      gc.position.set(0.10, 0.34, 0.16);
      gc.rotation.x = 0.03;
      gc.visible = false;
      sol.torso.add(gc);
      L.gunCamo = gc;
      L.gunCamoSkin = null;
      /* ❄️ 스노우볼 건도 미리 만들어 두고 장착한 것만 보여 준다 */
      const gsn = this.makeLobbySnowGun();
      gsn.position.set(0.10, 0.33, 0.20);
      gsn.rotation.x = 0.03;
      gsn.visible = false;
      sol.torso.add(gsn);
      L.gunSnow = gsn;
      /* 🎯 AWP (에땁) — 개발자 모드에서 장착하면 로비 캐릭터도 들고 있는다 */
      const gap = this.makeLobbyAwp(false);
      gap.position.set(0.10, 0.335, 0.16);
      gap.rotation.x = 0.03;
      gap.visible = false;
      sol.torso.add(gap);
      L.gunAwp = gap;
      /* 🎄 크리스마스 AWP — 같은 자리에 축제 버전을 하나 더 (장착한 것만 보인다) */
      const gapx = this.makeLobbyAwp(true);
      gapx.position.set(0.10, 0.335, 0.16);
      gapx.rotation.x = 0.03;
      gapx.visible = false;
      sol.torso.add(gapx);
      L.gunAwpXmas = gapx;
      /* 🔫 AK-47 — 로비 캐릭터가 들고 서는 나무·강철 AK */
      const gak = this.makeLobbyAk();
      gak.position.set(0.10, 0.345, 0.16);
      gak.rotation.x = 0.03;
      gak.visible = false;
      sol.torso.add(gak);
      L.gunAk = gak;
      /* 🔫 데저트 이글 — 로비 캐릭터가 든 크롬 .50 AE 권총 */
      const gdg = this.makeLobbyDeagle();
      gdg.position.set(0.10, 0.315, 0.20);
      gdg.rotation.x = 0.03;
      gdg.visible = false;
      sol.torso.add(gdg);
      L.gunDeagle = gdg;
    }

    /* 로비용 데저트 이글 — 크롬 슬라이드 + 검은 그립 (3인칭) */
    makeLobbyDeagle() {
      const g = new THREE.Group();
      const silver = U.flat(0xc3c9ce);
      const silverMd = U.flat(0xaab2b9);
      const silverDk = U.flat(0x8d969d);
      const black = U.flat(0x17191c);
      const gripMat = U.flat(0x1c1f22);
      const add = (geo, mat, x, y, z) => {
        const m = new THREE.Mesh(geo, mat);
        m.position.set(x, y, z);
        m.userData.baseHex = mat && mat.color ? mat.color.getHex() : undefined;
        m.userData.baseMat = mat;
        g.add(m); return m;
      };
      /* 총열 덮개 + 위 레일 */
      add(new THREE.BoxGeometry(0.050, 0.040, 0.232), silver, 0, 0.014, 0.115);
      add(new THREE.BoxGeometry(0.040, 0.007, 0.140), silverMd, 0, 0.0395, 0.148);
      add(new THREE.BoxGeometry(0.051, 0.044, 0.010), silverMd, 0, 0.014, 0.236);
      /* 슬라이드 (뒤) */
      add(new THREE.BoxGeometry(0.054, 0.042, 0.110), silver, 0, 0.014, -0.101);
      add(new THREE.BoxGeometry(0.056, 0.034, 0.042), silverMd, 0, 0.006, -0.141);
      /* 프레임 · 방아쇠울 */
      add(new THREE.BoxGeometry(0.044, 0.020, 0.150), silver, 0, -0.011, 0.075);
      add(new THREE.BoxGeometry(0.013, 0.052, 0.012), silver, 0, -0.054, 0.043);
      add(new THREE.BoxGeometry(0.014, 0.011, 0.086), silverDk, 0, -0.081, 0.005);
      /* 그립 · 탄창 바닥판 */
      const grip = add(new THREE.BoxGeometry(0.052, 0.122, 0.064), gripMat, 0, -0.086, -0.017);
      grip.rotation.x = -0.16;
      const base = add(new THREE.BoxGeometry(0.050, 0.011, 0.058), silverMd, 0, -0.140, -0.033);
      base.rotation.x = -0.16;
      /* 가늠자 · 해머 */
      add(new THREE.BoxGeometry(0.026, 0.008, 0.012), black, 0, 0.042, -0.145);
      add(new THREE.BoxGeometry(0.0095, 0.026, 0.010), black, 0, 0.010, -0.157);
      g.rotation.y = 0;
      return g;
    }

    /* 로비용 AK-47 — 붉은 나무 개머리판·핸드가드 + 검정 강철 + 곡선 탄창 (3인칭) */
    makeLobbyAk() {
      const g = new THREE.Group();
      const wood = U.flat(0x7c3d1f);
      const woodDk = U.flat(0x5c2b13);
      const black = U.flat(0x1a1d20);
      const black2 = U.flat(0x272c31);
      const rib = U.flat(0x363c43);
      const add = (geo, mat, x, y, z) => {
        const m = new THREE.Mesh(geo, mat);
        m.position.set(x, y, z);
        m.userData.baseHex = mat && mat.color ? mat.color.getHex() : undefined;
        m.userData.baseMat = mat;
        g.add(m); return m;
      };
      /* 나무 개머리판 */
      add(new THREE.BoxGeometry(0.044, 0.090, 0.190), wood, 0, -0.010, -0.165);
      add(new THREE.BoxGeometry(0.048, 0.110, 0.020), woodDk, 0, -0.012, -0.262);
      add(new THREE.BoxGeometry(0.038, 0.028, 0.105), wood, 0, 0.030, -0.095);
      /* 리시버 · 덮개 */
      add(new THREE.BoxGeometry(0.050, 0.070, 0.235), black, 0, 0, 0.030);
      add(new THREE.BoxGeometry(0.046, 0.016, 0.190), black2, 0, 0.040, 0.030);
      add(new THREE.BoxGeometry(0.036, 0.018, 0.036), rib, 0, 0.036, -0.082);
      /* 나무 핸드가드 · 가스튜브 */
      add(new THREE.BoxGeometry(0.034, 0.030, 0.140), wood, 0, 0.030, 0.238);
      add(new THREE.BoxGeometry(0.042, 0.050, 0.180), wood, 0, -0.020, 0.238);
      const gas = add(new THREE.CylinderGeometry(0.009, 0.009, 0.190, 8), black2, 0, 0.030, 0.238);
      gas.rotation.x = Math.PI / 2;
      add(new THREE.BoxGeometry(0.032, 0.046, 0.028), black2, 0, 0.024, 0.392);
      /* 총열 · 가늠쇠 · 총구 */
      const bar = add(new THREE.CylinderGeometry(0.0115, 0.0105, 0.360, 8), black, 0, 0.008, 0.522);
      bar.rotation.x = Math.PI / 2;
      add(new THREE.BoxGeometry(0.030, 0.044, 0.024), black2, 0, 0.028, 0.642);
      add(new THREE.BoxGeometry(0.006, 0.026, 0.020), black2, -0.013, 0.050, 0.642);
      add(new THREE.BoxGeometry(0.006, 0.026, 0.020), black2, 0.013, 0.050, 0.642);
      const mz = add(new THREE.CylinderGeometry(0.014, 0.013, 0.052, 8), black2, 0, 0.008, 0.722);
      mz.rotation.x = Math.PI / 2;
      /* 나무 권총 손잡이 · 방아쇠울 */
      const grip = add(new THREE.BoxGeometry(0.034, 0.100, 0.046), wood, 0, -0.082, -0.010);
      grip.rotation.x = -0.30;
      add(new THREE.BoxGeometry(0.016, 0.008, 0.060), black2, 0, -0.048, 0.030);
      /* 곡선 바나나 탄창 */
      const mag = new THREE.Group();
      mag.position.set(0, -0.040, 0.060);
      g.add(mag);
      const addM = (geo, mat, x, y, z) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); mag.add(m); return m; };
      addM(new THREE.BoxGeometry(0.036, 0.070, 0.058), black, 0, -0.032, 0.000).rotation.x = -0.10;
      addM(new THREE.BoxGeometry(0.034, 0.068, 0.056), black, 0, -0.090, 0.014).rotation.x = -0.32;
      addM(new THREE.BoxGeometry(0.032, 0.062, 0.052), black, 0, -0.142, 0.044).rotation.x = -0.56;
      addM(new THREE.BoxGeometry(0.034, 0.010, 0.056), rib, 0, -0.176, 0.064).rotation.x = -0.62;
      return g;
    }

    /* 로비용 AWP — 올리브 스톡 + 검은 총열·스코프 (3인칭) */
    makeLobbyAwp(xmas) {
      const g = new THREE.Group();
      const olive = U.flat(xmas ? 0xa51e24 : 0x556042);
      const oliveDk = U.flat(xmas ? 0x184a2a : 0x434f39);
      const black = U.flat(xmas ? 0x123322 : 0x171a1d);
      const black2 = U.flat(xmas ? 0x8e1a20 : 0x252a2f);
      const add = (geo, mat, x, y, z) => {
        const m = new THREE.Mesh(geo, mat);
        m.position.set(x, y, z); g.add(m); return m;
      };
      /* 스톡 · 리시버 */
      add(new THREE.BoxGeometry(0.046, 0.078, 0.17), olive, 0, -0.004, -0.155);
      add(new THREE.BoxGeometry(0.044, 0.026, 0.13), black, 0, 0.042, -0.145);
      add(new THREE.BoxGeometry(0.05, 0.095, 0.015), black2, 0, -0.004, -0.245);
      add(new THREE.BoxGeometry(0.052, 0.068, 0.20), olive, 0, 0.004, 0.03);
      add(new THREE.BoxGeometry(0.048, 0.052, 0.24), olive, 0, -0.004, 0.245);
      const grip = add(new THREE.BoxGeometry(0.038, 0.09, 0.048), oliveDk, 0, -0.070, 0.005);
      grip.rotation.x = 0.24;
      /* 총열 · 총구제동기 */
      const bar = add(new THREE.CylinderGeometry(0.013, 0.013, 0.44, 8), black, 0, 0.010, 0.585);
      bar.rotation.x = Math.PI / 2;
      const mz = add(new THREE.CylinderGeometry(0.020, 0.019, 0.070, 10), black2, 0, 0.010, 0.835);
      mz.rotation.x = Math.PI / 2;
      /* 스코프 */
      const scope = add(new THREE.CylinderGeometry(0.020, 0.020, 0.28, 12), black, 0, 0.080, 0.03);
      scope.rotation.x = Math.PI / 2;
      const bell = add(new THREE.CylinderGeometry(0.031, 0.022, 0.07, 14), black2, 0, 0.080, 0.195);
      bell.rotation.x = Math.PI / 2;
      const eye = add(new THREE.CylinderGeometry(0.026, 0.021, 0.06, 14), black2, 0, 0.080, -0.115);
      eye.rotation.x = Math.PI / 2;
      add(new THREE.BoxGeometry(0.03, 0.022, 0.10), black2, 0, 0.052, 0.03);
      /* 탄창 · 볼트 손잡이 */
      const mag = add(new THREE.BoxGeometry(0.038, 0.075, 0.085), black, 0, -0.075, 0.02);
      mag.rotation.x = -0.06;
      add(new THREE.BoxGeometry(0.012, 0.012, 0.06), black2, 0.030, 0.020, -0.03);
      add(new THREE.SphereGeometry(0.015, 6, 5), black2, 0.042, 0.020, -0.03);
      /* (양각대 없음 — 총열 아래는 깨끗하게) */
      /* 🎄 크리스마스 AWP — 금색 트림 · 반짝 전구 · 별 참 (3인칭도 같은 느낌) */
      if (xmas) {
        const gold = U.flat(0xe8b93c);
        const snow = U.flat(0xf4f1e8);
        const candyR = U.flat(0xc9202a);
        const addF = (geo, mat, x, y, z) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); g.add(m); return m; };
        const ring = addF(new THREE.TorusGeometry(0.0145, 0.003, 6, 12), gold, 0, 0.010, 0.870);
        addF(new THREE.BoxGeometry(0.032, 0.004, 0.10), gold, 0, 0.045, -0.140);
        addF(new THREE.SphereGeometry(0.017, 6, 5), gold, 0.042, 0.020, -0.030);
        const lights = [0xff4b4b, 0x46e37e, 0xffd465];
        for (let i = 0; i < 7; i++) {
          const b = addF(new THREE.SphereGeometry(0.0055, 5, 4), new THREE.MeshBasicMaterial({ color: lights[i % 3] }),
            (i % 2 ? 0.020 : -0.020), 0.030, 0.470 + i * 0.045);
          b.scale.setScalar(0.9);
        }
        for (let i = 0; i < 3; i++) {
          const sb = addF(new THREE.BoxGeometry(0.041, 0.010, 0.088), i % 2 ? candyR : snow, 0, -0.052 - i * 0.022, 0.020);
          sb.rotation.x = -0.06;
        }
        /* 흔들리는 별 참 */
        const charm = new THREE.Group();
        charm.position.set(0.030, 0.010, 0.045);
        g.add(charm);
        for (let i = 0; i < 3; i++) {
          const t = new THREE.Mesh(new THREE.TorusGeometry(0.005, 0.0015, 4, 8), gold);
          t.position.set(0, -0.012 - i * 0.013, 0); t.rotation.y = Math.PI / 2; charm.add(t);
        }
        const star = new THREE.Mesh(new THREE.OctahedronGeometry(0.016, 0), gold);
        star.position.set(0, -0.068, 0); star.scale.set(1, 1.25, 0.45); charm.add(star);
        g.userData.charm = charm;
        g.userData.lights = [];
        g.traverse((o) => { if (o.isMesh && o.material && o.material.isMeshBasicMaterial) g.userData.lights.push(o.material); });
      }
      return g;
    }

    /* 로비용 스노우볼 건 — 하얀 원통 · 검은 총구 테 · 총구 속 눈덩이 · 뒤 당김대 */
    makeLobbySnowGun() {
      const g = new THREE.Group();
      const white = U.flat(0xf1f4f7);
      const whiteDk = U.flat(0xd3dce4);
      const black = U.flat(0x15181c);
      const black2 = U.flat(0x2a2f36);
      const ball = new THREE.MeshLambertMaterial({ color: 0xffffff, emissive: 0x333b45 });
      const add = (geo, mat, x, y, z) => {
        const m = new THREE.Mesh(geo, mat);
        m.position.set(x, y, z); g.add(m); return m;
      };
      const body = add(new THREE.CylinderGeometry(0.042, 0.045, 0.42, 14), white, 0, 0, 0.14);
      body.rotation.x = Math.PI / 2;
      add(new THREE.BoxGeometry(0.024, 0.016, 0.26), whiteDk, 0, -0.052, 0.15);
      const nose = add(new THREE.CylinderGeometry(0.040, 0.046, 0.045, 14), black, 0, 0, 0.36);
      nose.rotation.x = Math.PI / 2;
      add(new THREE.TorusGeometry(0.046, 0.010, 6, 16), black2, 0, 0, 0.378);
      const snowball = add(new THREE.SphereGeometry(0.062, 12, 10), ball, 0, 0, 0.415);
      snowball.scale.set(1, 1, 1.05);
      add(new THREE.BoxGeometry(0.012, 0.032, 0.20), black, 0.046, 0.002, 0.14);
      add(new THREE.BoxGeometry(0.012, 0.032, 0.16), black, -0.046, 0.002, 0.12);
      add(new THREE.BoxGeometry(0.024, 0.010, 0.10), black, 0, 0.044, -0.01);
      const grip = add(new THREE.BoxGeometry(0.038, 0.10, 0.05), white, 0, -0.078, -0.01);
      grip.rotation.x = 0.28;
      const gripIn = add(new THREE.BoxGeometry(0.042, 0.048, 0.016), black, 0, -0.108, -0.026);
      gripIn.rotation.x = 0.28;
      add(new THREE.BoxGeometry(0.020, 0.007, 0.055), black, 0, -0.044, -0.045);
      const rod = add(new THREE.CylinderGeometry(0.008, 0.008, 0.14, 8), black, 0, 0, -0.14);
      rod.rotation.x = Math.PI / 2;
      const bar = add(new THREE.CylinderGeometry(0.011, 0.011, 0.085, 8), black2, 0, 0, -0.205);
      bar.rotation.z = Math.PI / 2;
      add(new THREE.SphereGeometry(0.015, 6, 5), black2, 0.042, 0, -0.205);
      add(new THREE.SphereGeometry(0.015, 6, 5), black2, -0.042, 0, -0.205);
      return g;
    }

    /* 로비용 M4A1 — 스킨 색을 입혀 캐릭터 손에 쥐여 준다 */
    makeLobbyGun(xmas) {
      const g = new THREE.Group();
      const P = xmas
        ? { body: 0xa41d20, dark: 0x14361f, hg: 0x1f5233, metal: 0xc9a13c, mag: 0xc9202a, grip: 0x17402a, ac: 0xe0b83f }
        : { body: 0x23262b, dark: 0x181a1e, hg: 0x2a2f36, metal: 0x2c3037, mag: 0x2e333a, grip: 0x15171a, ac: 0x454b54 };
      const M = (hex) => U.flat(hex);
      const add = (geo, mat, x, y, z) => {
        const m = new THREE.Mesh(geo, mat);
        m.position.set(x, y, z);
        /* 🎨 카모 스킨을 입힐 때 쓰려고 부품 색을 기억해 둔다 */
        m.userData.baseHex = mat && mat.color ? mat.color.getHex() : undefined;
        m.userData.baseMat = mat;
        g.add(m); return m;
      };
      /* 리시버 · 레일 */
      add(new THREE.BoxGeometry(0.052, 0.078, 0.30), M(P.body), 0, 0, 0.08);
      add(new THREE.BoxGeometry(0.040, 0.012, 0.30), M(P.dark), 0, 0.045, 0.08);
      add(new THREE.BoxGeometry(0.054, 0.014, 0.20), M(P.ac), 0, 0.012, 0.10);
      /* 핸드가드 */
      add(new THREE.BoxGeometry(0.046, 0.052, 0.22), M(P.hg), 0, -0.002, 0.335);
      add(new THREE.BoxGeometry(0.048, 0.010, 0.18), M(P.dark), 0, -0.026, 0.335);
      /* 총열 · 소염기 */
      const bar = add(new THREE.CylinderGeometry(0.011, 0.011, 0.30, 8), M(P.metal), 0, 0.005, 0.58);
      bar.rotation.x = Math.PI / 2;
      const muzzle = add(new THREE.CylinderGeometry(0.016, 0.016, 0.055, 8), M(P.dark), 0, 0.005, 0.745);
      muzzle.rotation.x = Math.PI / 2;
      /* 탄창 · 손잡이 · 개머리판 */
      const mag = add(new THREE.BoxGeometry(0.038, 0.15, 0.06), M(P.mag), 0, -0.10, 0.06);
      mag.rotation.x = 0.18;
      const grip = add(new THREE.BoxGeometry(0.036, 0.11, 0.05), M(P.grip), 0, -0.075, -0.03);
      grip.rotation.x = -0.32;
      add(new THREE.BoxGeometry(0.042, 0.072, 0.17), M(P.grip), 0, -0.005, -0.20);
      add(new THREE.BoxGeometry(0.046, 0.10, 0.02), M(P.dark), 0, -0.01, -0.285);
      /* 가늠쇠 · 가늠자 */
      add(new THREE.BoxGeometry(0.022, 0.032, 0.02), M(P.ac), 0, 0.058, 0.40);
      add(new THREE.BoxGeometry(0.030, 0.022, 0.02), M(P.ac), 0, 0.054, -0.05);
      if (xmas) {
        const wreath = new THREE.Mesh(new THREE.TorusGeometry(0.055, 0.014, 6, 16), U.flat(0x1f5c33));
        wreath.position.set(0, 0.0, 0.44); g.add(wreath);
        for (let i = 0; i < 5; i++) {
          const a = (i / 5) * Math.PI * 2;
          const b = new THREE.Mesh(new THREE.SphereGeometry(0.012, 6, 5), U.flat(i % 2 ? 0xd42a2f : 0xe8b93c));
          b.position.set(Math.cos(a) * 0.055, Math.sin(a) * 0.055, 0.44);
          g.add(b);
        }
        add(new THREE.BoxGeometry(0.048, 0.04, 0.03), U.flat(0xc9202a), 0, 0.0, -0.20);
        add(new THREE.BoxGeometry(0.05, 0.010, 0.032), U.flat(0xf4f1e8), 0, 0.0, -0.20);
        for (let i = 0; i < 4; i++) {
          const r = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.012, 8), U.flat(i % 2 ? 0xc9202a : 0xf4f1e8));
          r.rotation.x = Math.PI / 2;
          r.position.set(0, 0.005, 0.60 + i * 0.03);
          g.add(r);
        }
        /* 🍬 탄창 지팡이 사탕 줄무늬 */
        for (let i = 0; i < 4; i++) {
          const sb = add(new THREE.BoxGeometry(0.040, 0.011, 0.064), U.flat(i % 2 ? 0xf4f1e8 : 0xc9202a), 0, -0.055 - i * 0.030, 0.052);
          sb.rotation.x = 0.18;
        }
        /* 🎄 별 참 */
        const charm = new THREE.Group();
        charm.position.set(0.032, 0.010, 0.0);
        g.add(charm);
        for (let i = 0; i < 3; i++) {
          const t = new THREE.Mesh(new THREE.TorusGeometry(0.005, 0.0015, 4, 8), U.flat(0xe8b93c));
          t.position.set(0, -0.012 - i * 0.013, 0); t.rotation.y = Math.PI / 2; charm.add(t);
        }
        const st = new THREE.Mesh(new THREE.OctahedronGeometry(0.016, 0), U.flat(0xe8b93c));
        st.position.set(0, -0.068, 0); st.scale.set(1, 1.25, 0.45); charm.add(st);
      }
      return g;
    }

    refreshLobbySkin() {
      const L = this.lobby;
      if (!L || !L.gunDefault) return;
      const lw = this.lobbyWeapon();
      const sb = lw === 'snowball';
      const ap = lw === 'awp';
      const ak = lw === 'ak47';
      const kara = lw === 'karambit';
      const dg = lw === 'deagle';
      const ws = lw === 'webshooter';
      const xmas = !sb && !ap && !ak && !kara && !dg && !ws && this.settings.skin === 'xmas' && this.skinAllowed('xmas');
      const camo = (!sb && !ap && !ak && !kara && !dg && !ws && !xmas && this.camoDefs()[this.settings.skin] && this.m4SkinOwned(this.settings.skin))
        ? this.settings.skin : null;
      L.gunDefault.visible = !sb && !ap && !ak && !kara && !dg && !ws && !xmas && !camo;
      /* 🕷️ 웹 슈터 — 로비 캐릭터는 총 없이 손목 장치를 내밀고 선다 */
      if (L.self && L.self.setGun) L.self.setGun(ws ? 'webshooter' : 'none');
      L.gunXmas.visible = xmas;
      if (L.gunAk) L.gunAk.visible = ak;
      if (L.gunDeagle) L.gunDeagle.visible = dg;
      /* 🔪 카람빗 — 로비 캐릭터의 오른손에 쥐여 준다 */
      if (L.self && L.self.knife) L.self.knife.visible = kara;
      if (L.gunCamo) {
        L.gunCamo.visible = !!camo;
        if (camo && L.gunCamoSkin !== camo) this.paintLobbyCamo(camo);
      }
      if (L.gunSnow) L.gunSnow.visible = sb;
      const apx = ap && this.awpSkinId() === 'xmas';
      if (L.gunAwp) L.gunAwp.visible = ap && !apx;
      if (L.gunAwpXmas) L.gunAwpXmas.visible = apx;
      if (L.self) L.self.setName(this.settings.name || '플레이어', '#ffffff', null, 'rgba(11,22,34,.76)');
      /* 🎅 로비 캐릭터 복장(산타)도 함께 맞춘다 */
      this.applyCharSkin();
    }
    /* 로비 총에 카모 패턴을 입힌다 (패턴이 바뀔 때만 다시 칠한다) */
    paintLobbyCamo(name) {
      const L = this.lobby;
      if (!L || !L.gunCamo || !LSF.camoMaterial) return;
      L.gunCamo.traverse((o) => {
        if (!o.isMesh || o.userData.baseHex === undefined) return;
        o.material = LSF.camoMaterial(name, o.userData.baseHex) || o.userData.baseMat;
      });
      L.gunCamoSkin = name;
    }

    /* 로비에서 캐릭터가 들 무기 — 눈싸움 모드면 무조건 스노우볼 건 */
    lobbyWeapon() {
      if (this.lobbyMode === 'sb' || this.mode === 'sb') return 'snowball';
      if (this.settings.weapon === 'awp' && this.weaponAllowed('awp')) return 'awp';
      if (this.settings.weapon === 'ak47' && this.weaponAllowed('ak47')) return 'ak47';
      if (this.settings.weapon === 'karambit' && this.weaponAllowed('karambit')) return 'karambit';
      if (this.settings.weapon === 'deagle' && this.weaponAllowed('deagle')) return 'deagle';
      if (this.settings.weapon === 'webshooter' && this.weaponAllowed('webshooter')) return 'webshooter';
      if (this.settings.weapon === 'snowball' && (this.profile.snowballUnlocked || this.devUnlocked)) return 'snowball';
      return 'm4a1';
    }

    /* 방에 같이 있는 친구들을 내 옆에 나란히 세운다 (닉네임 머리 위) */
    syncLobbyPlayers() {
      const L = this.lobby;
      if (!L) return;
      const mates = [];
      for (const [id, p] of this.players) {
        if (id === this.myId) continue;
        mates.push({ id, name: p.name || '플레이어' });
      }
      const want = new Set(mates.map((m) => m.id));
      for (const [id, ent] of L.mates) {
        if (!want.has(id)) {
          L.scene.remove(ent.s.group);
          L.mates.delete(id);
        }
      }
      const slots = [-1.3, 1.3, -2.6, 2.6, -3.9, 3.9];
      const showTeam = (this.lobbyMode === 'dm' || this.mode === 'dm') && !!this.dmTeamMode;
      mates.forEach((m, i) => {
        const tm = showTeam ? this.teamOf(m.id) : null;
        const color = tm ? this.teamColor(tm) : (i % 2 ? '#a8e060' : '#7dd3fc');
        let ent = L.mates.get(m.id);
        if (!ent) {
          const sk = this.charSkinCode((this.players.get(m.id) || {}).sk);
          const sol = new LSF.Soldier(i % 2 ? 'green' : 'blue', sk);
          sol.baseY = 0.31;
          sol.setAim(true);
          sol.setName(m.name, color);
          sol.tag.scale.set(1.18, 0.295, 1);
          sol.tag.position.set(0, this.charTagY(sk), 0);
          sol.setHP(100);
          L.scene.add(sol.group);
          ent = { s: sol, name: m.name, id: m.id, color };
          L.mates.set(m.id, ent);
        } else if (ent.name !== m.name || ent.color !== color) {
          ent.name = m.name; ent.color = color;
          ent.s.setName(m.name, color);
        }
        /* 상대가 바꾼 복장(산타 · WebSuit)이면 로비에서도 같이 */
        if (ent.s.setSkin) {
          const sk = this.charSkinCode((this.players.get(m.id) || {}).sk);
          if (ent.s.skin !== sk) {
            ent.s.setSkin(sk);
            ent.s.tag.position.set(0, this.charTagY(sk), 0);
          }
        }
        const x = slots[i] !== undefined ? slots[i] : (i % 2 ? -1 : 1) * (1.3 * Math.ceil((i + 1) / 2));
        ent.s.group.position.set(x, 0.31, 0.5 + Math.abs(x) * 0.05);
        ent.s.group.rotation.y = -x * 0.16 + 0.3;
      });
    }

    updateLobby(dt) {
      const L = this.lobby;
      if (!L) return;
      this.syncChatVisible();
      L.t += dt;
      const R = 4.5 + L.mates.size * 0.42;
      const a = Math.sin(L.t * 0.14) * 0.24;
      L.camera.position.set(Math.sin(a) * R, 1.62 + Math.sin(L.t * 0.21) * 0.05, Math.cos(a) * R);
      L.camera.lookAt(0, 1.05, 0);
      if (L.self) {
        L.self.group.rotation.y = 0.42 + Math.sin(L.t * 0.55) * 0.05;
        L.self.animate(dt, 0, true);
      }
      for (const [, ent] of L.mates) ent.s.animate(dt, 0, true);
      if (L.ring) L.ring.material.opacity = 0.55 + Math.sin(L.t * 1.6) * 0.22;
      if (L.snow) {
        const arr = L.snow.geometry.attributes.position.array;
        for (let i = 0; i < arr.length; i += 3) {
          arr[i + 1] -= (0.5 + (i % 7) * 0.06) * dt;
          arr[i] += Math.sin(L.t * 0.6 + i) * 0.14 * dt;
          if (arr[i + 1] < 0) {
            arr[i + 1] = 14;
            arr[i] = U.rand(-16, 16);
            arr[i + 2] = U.rand(-16, 16);
          }
        }
        L.snow.geometry.attributes.position.needsUpdate = true;
      }
    }

    /* ============================================================
       ROOM / MATCH FLOW
       ============================================================ */
    randomCode() {
      let c = '';
      for (let i = 0; i < 4; i++) c += U.pick(ROOM_CHARS.split(''));
      return c;
    }

    setNicknameFromInputs() {
      const n = (this.settings.name || '플레이어').trim().slice(0, 12) || '플레이어';
      this.settings.name = n;
      this.P.name = n;
      if ($('nickChip')) $('nickChip').textContent = n;
      this.updateMenuProfile();
      this.saveSettings();
      return n;
    }

    createRoom() {
      if (!this.isLoggedIn()) { this.requireLogin(() => this.createRoom()); return; }
      if (this.netRole) { this.toast('이미 방에 있어요'); return; }
      this.audio.init(); this.audio.ui();
      this.setNicknameFromInputs();
      if (this.lobbyMode !== 'coop' && this.lobbyMode !== 'dm' && this.lobbyMode !== 'sb') this.lobbyMode = 'coop';
      this.mode = this.lobbyMode;
      this.netRole = 'host';
      const st = $('mpStatus');
      if (st) { st.classList.remove('err'); st.textContent = '방을 만드는 중…'; }
      this.hostTries = 0;
      this.net.host(this.randomCode());
    }

    onHostReady(code) {
      this.myId = 'H';
      this.players.clear();
      this.players.set('H', { name: this.P.name, hp: MAXHP, kills: 0, deaths: 0, dead: false, sk: this.charSkinId() });
      if ($('roomCode')) $('roomCode').textContent = code;
      if ($('lobbyMode')) $('lobbyMode').textContent = this.modeLabel();
      const st = $('mpStatus');
      if (st) { st.classList.remove('err'); st.textContent = ''; }
      this.syncMapUI();
      this.syncLobbyRoom();
      this.updateLobbyList();
      this.broadcastLobby();
      this.startHash(code);
      this.startRoomHeartbeat();
      this.audio.ui();
      this.toast('방이 만들어졌어요 · 코드 ' + code, 2600);
    }

    joinRoom() {
      if (!this.isLoggedIn()) { this.requireLogin(() => this.joinRoom()); return; }
      if (this.netRole === 'host') { this.toast('방장은 참가할 수 없어요 · 먼저 나가 주세요'); return; }
      this.audio.init(); this.audio.ui();
      this.setNicknameFromInputs();
      const code = (($('joinCode') && $('joinCode').value) || '').trim();
      if (!/^\d{4}$/.test(code)) { this.toast('4자리 방 코드를 입력해 주세요'); return; }
      this.netRole = 'client';
      this.mode = (this.lobbyMode === 'dm' || this.lobbyMode === 'sb') ? this.lobbyMode : 'coop';
      const st = $('mpStatus');
      if (st) { st.classList.remove('err'); st.textContent = '방 ' + code + '에 접속하는 중…'; }
      this.net.join(code);
    }

    onJoined(code) {
      this.myId = this.net.peerId || 'C';
      this.net.send({ t: 'hello', n: this.P.name, sk: this.charSkinId() });
      clearInterval(this._helloT);
      this._helloT = setInterval(() => {
        if (this.netRole === 'client' && this.state === 'lobby') {
          this.net.send({ t: 'hello', n: this.P.name, sk: this.charSkinId() });
        } else clearInterval(this._helloT);
      }, 2500);
      if ($('roomCode')) $('roomCode').textContent = code;
      const st = $('mpStatus');
      if (st) { st.classList.remove('err'); st.textContent = ''; }
      this.syncLobbyRoom();
      this.updateLobbyList();
      this.startHash(code);
    }

    startHash(code) {
      try { history.replaceState(null, '', location.pathname + location.search + '#room=' + code); } catch (e) {}
    }

    broadcastLobby() {
      if (this.netRole !== 'host' || !this.net.ready) return;
      const list = [...this.players.entries()].map(([i, p]) => ({ i, n: p.name, sk: p.sk || 'default', tm: p.tm === 'red' || p.tm === 'blue' ? p.tm : null }));
      this.net.broadcast({ t: 'lobby', p: list, m: this.mode, mapId: this.mapId, tt: this.dmTeamMode ? 1 : 0 });
    }

    updateLobbyList() {
      const ul = $('playerList');
      const showTeam = (this.lobbyMode === 'dm' || this.mode === 'dm') && !!this.dmTeamMode;
      if (ul) {
        ul.innerHTML = '';
        let i = 0;
        for (const [id, p] of this.players) {
          const li = document.createElement('li');
          if (id === 'H' || id === this.myId) li.classList.add('host');
          const tm = (p.tm === 'red' || p.tm === 'blue') ? p.tm : null;
          li.innerHTML = '<span class="dot' + (showTeam && tm ? ' ' + tm : '') + '"></span><span>' + escapeHtml(p.name) + '</span>' +
            (showTeam && tm ? '<span class="tm-tag ' + tm + '">' + (tm === 'red' ? '🔴' : '🔵') + ' ' + this.teamName(tm) + '</span>' : '') +
            '<span class="tag">' + (id === 'H' ? 'HOST' : (id === this.myId ? 'YOU' : 'GUEST')) + '</span>';
          ul.appendChild(li);
          i++;
        }
        if (!i) ul.innerHTML = '<li><span class="dot"></span><span>…</span></li>';
      }
      const note = $('lobbyNote');
      if (note) {
        if (this.netRole === 'host') {
          note.textContent = this.players.size > 1
            ? this.players.size + '명 준비 완료 · [▶ 게임 시작]을 눌러 주세요!'
            : '친구를 기다리는 중… (혼자서도 시작할 수 있어요)';
        } else if (this.netRole === 'client') {
          note.textContent = '방장이 시작하기를 기다리는 중…';
        } else {
          note.textContent = '';
        }
      }
      this.syncLobbyPlayers();
      this.syncLobbyStartButton();
      this.syncLobbyTeamUI();
      /* 인원이 바뀌면 공개 방 목록의 n/8 도 바로 갱신 */
      if (this.netRole === 'host' && this.roomPublic && this.roomCodeNow() && (this.players.size || 1) !== this._roomBeatN) {
        this.sendRoomHeartbeat();
      }
    }

    copyLink() {
      const code = $('roomCode').textContent;
      const link = location.origin + location.pathname + '#room=' + code;
      const done = () => this.toast('링크를 복사했어요! 친구에게 붙여넣기 해 주세요');
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(link).then(done).catch(() => this._fallbackCopy(link, done));
      } else this._fallbackCopy(link, done);
    }
    _fallbackCopy(text, done) {
      const ta = document.createElement('textarea');
      ta.value = text; ta.style.position = 'fixed'; ta.style.opacity = '0';
      document.body.appendChild(ta); ta.select();
      try { document.execCommand('copy'); done(); } catch (e) { this.toast('복사가 안 됐어요 · 코드 ' + $('roomCode').textContent); }
      document.body.removeChild(ta);
    }
    shareLink() {
      const code = $('roomCode').textContent;
      const link = location.origin + location.pathname + '#room=' + code;
      if (navigator.share) {
        navigator.share({ title: '저사양 FPS', text: '방 코드 ' + code + ' 같이 해요!', url: link }).catch(() => {});
      } else this.copyLink();
    }

    /* ============================================================
       🚪 공개 방 — 방장 heartbeat / 열린 방 목록 / 바로 입장
       ============================================================ */
    roomCodeNow() { return (this.net && this.net.code) || ''; }

    setRoomPublic(v) {
      this.roomPublic = v !== false;
      this.syncRoomVisUI();
      if (this.netRole === 'host' && this.roomCodeNow()) {
        if (this.roomPublic) this.sendRoomHeartbeat();
        else this.removeRoomRow(this.roomCodeNow());
      }
      this.audio.ui();
    }

    syncRoomVisUI() {
      document.querySelectorAll('#roomVisBtns .lb-vis-btn').forEach((b) => {
        const isPublic = b.getAttribute('data-vis') === 'public';
        b.classList.toggle('on', isPublic === !!this.roomPublic);
        b.setAttribute('aria-pressed', (isPublic === !!this.roomPublic) ? 'true' : 'false');
      });
    }

    /* 방장: 10초마다 방 행 갱신 → 35초 넘게 갱신이 없으면 목록에서 빠진다 */
    startRoomHeartbeat() {
      this.stopRoomHeartbeat();
      if (this.netRole !== 'host') return;
      if (!this.roomPublic) { this.removeRoomRow(this.roomCodeNow()); return; }
      this.sendRoomHeartbeat();
      this._roomBeat = setInterval(() => this.sendRoomHeartbeat(), 10000);
    }

    stopRoomHeartbeat() {
      if (this._roomBeat) { clearInterval(this._roomBeat); this._roomBeat = null; }
    }

    sendRoomHeartbeat() {
      if (this.netRole !== 'host' || !this.netRole) return;
      const code = this.roomCodeNow();
      if (!code) return;
      if (!this.roomPublic) return;
      if (!window.LSF || !LSF.DB || !LSF.DB.roomHeartbeat) return;
      this._roomBeatN = this.players.size || 1;
      LSF.DB.roomHeartbeat(code, this.mode, this.mapId, this.P.name, this.players.size || 1, true,
        (LSF.DB.session && LSF.DB.session() ? LSF.DB.session().username : null))
        .then((res) => { if (res && res.ok === false) this.stopRoomHeartbeat(); })
        .catch(() => {});
    }

    removeRoomRow(code) {
      if (!code) return;
      if (!window.LSF || !LSF.DB || !LSF.DB.roomLeave) return;
      try { LSF.DB.roomLeave(code, true); } catch (e) {}
    }

    /* 창을 닫거나 다른 페이지로 나가도 목록에 유령 방이 안 남게 */
    flushRoomRow() {
      if (this.netRole !== 'host') return;
      if (!this.roomPublic) return;
      this.removeRoomRow(this.roomCodeNow());
    }

    /* 열린 방 목록 불러오기 (협동 · 데스매치 · 눈싸움) */
    refreshOpenRooms() {
      const box = $('openRooms');
      if (!box) return;
      const mp = (this.lobbyMode === 'coop' || this.lobbyMode === 'dm' || this.lobbyMode === 'sb');
      box.classList.toggle('hidden', !mp);
      if (!mp) return;
      if (this._roomsBusy) return;
      if (!this.isLoggedIn()) { this.renderOpenRooms([], '로그인하면 열린 방 목록을 볼 수 있어요'); return; }
      if (!window.LSF || !LSF.DB || !LSF.DB.roomsList) return;
      this._roomsBusy = true;
      const note = $('openRoomsNote');
      if (note) note.textContent = '열린 방을 불러오는 중…';
      LSF.DB.roomsList(this.lobbyMode).then((res) => {
        this._roomsBusy = false;
        if (!res || res.ok === false) { this.renderOpenRooms([], (res && res.error) || '목록을 불러오지 못했어요'); return; }
        this.renderOpenRooms(res.rooms || [], '');
      }).catch(() => {
        this._roomsBusy = false;
        this.renderOpenRooms([], '목록을 불러오지 못했어요 · 잠시 뒤 다시 시도해 주세요');
      });
    }

    renderOpenRooms(rooms, noteTxt) {
      const list = $('openRoomsList');
      if (!list) return;
      const cnt = $('openRoomsCount');
      const mine = this.roomCodeNow();
      const shown = (rooms || []).filter((r) => r && r.code && r.code !== mine);
      if (cnt) cnt.textContent = String(shown.length);
      list.innerHTML = '';
      if (!shown.length) {
        list.innerHTML = '<div class="or-empty">지금 열려 있는 공개 방이 없어요.<br>방을 만들면 친구가 여기서 바로 들어올 수 있어요.</div>';
      } else {
        for (const r of shown) {
          const el = document.createElement('div');
          el.className = 'or-item';
          const badge = r.mode === 'dm' ? '데스매치' : (r.mode === 'sb' ? '눈싸움' : '협동');
          const bcls = r.mode === 'dm' ? 'dm' : (r.mode === 'sb' ? 'sb' : '');
          let mapName = r.map_id || 'arena';
          try { if (window.LSF && LSF.World && LSF.World.labelOf) mapName = LSF.World.labelOf(r.map_id); } catch (e) {}
          const canJoin = this.netRole !== 'host';
          el.innerHTML = '<span class="or-badge ' + bcls + '">' + badge + '</span>' +
            '<span class="or-body"><b class="or-host">' + escapeHtml(r.host || '플레이어') + '</b>' +
            '<small class="or-meta">' + escapeHtml(mapName) + ' · 코드 ' + escapeHtml(r.code) + '</small></span>' +
            '<span class="or-players">' + (Math.max(1, Math.min(8, Number(r.players) || 1))) + '/8</span>' +
            '<button class="or-join" type="button" data-join-code="' + escapeHtml(r.code) + '" data-join-mode="' + escapeHtml(r.mode || 'coop') + '"' +
            (canJoin ? '' : ' disabled') + '>입장</button>';
          list.appendChild(el);
        }
      }
      const note = $('openRoomsNote');
      if (note) note.textContent = noteTxt || '10초마다 자동으로 새로 불러와요 · 공개 방만 보여요';
    }

    /* 열린 방 [입장] — 코드 입력 없이 바로 참가 */
    joinRoomCode(code, mode) {
      if (!this.isLoggedIn()) { this.requireLogin(() => this.joinRoomCode(code, mode)); return; }
      if (this.netRole === 'host') { this.toast('방장은 다른 방에 들어갈 수 없어요 · 먼저 방에서 나와 주세요', 2600); return; }
      const c = String(code || '').replace(/[^0-9]/g, '').slice(0, 4);
      if (!/^\d{4}$/.test(c)) { this.toast('방 코드가 올바르지 않아요'); return; }
      if (this.netRole === 'client') this.leaveRoom(true);
      if (mode === 'coop' || mode === 'dm' || mode === 'sb') {
        this.lobbyMode = mode;
        this.mode = mode;
        this.syncLobbyModeUI();
        this.syncLobbyRoom();
      }
      this.audio.init(); this.audio.ui();
      this.setNicknameFromInputs();
      this.netRole = 'client';
      this.mode = (this.lobbyMode === 'dm' || this.lobbyMode === 'sb') ? this.lobbyMode : 'coop';
      if ($('joinCode')) $('joinCode').value = c;
      const st = $('mpStatus');
      if (st) { st.classList.remove('err'); st.textContent = '방 ' + c + '에 접속하는 중…'; }
      this.net.join(c);
    }

    ensureRoomsPolling() {
      if (this._roomsT) return;
      this._roomsT = setInterval(() => {
        const pm = $('playModal');
        if (!pm || !pm.classList.contains('on') || this._playStep !== 2) { this.stopRoomsPolling(); return; }
        this.refreshOpenRooms();
      }, 12000);
    }

    stopRoomsPolling() {
      if (this._roomsT) { clearInterval(this._roomsT); this._roomsT = null; }
    }

    hostStart() {
      if (this.netRole !== 'host') return;
      this.audio.ui();
      this.syncMapUI();
      /* ⚔️ 데스매치 — 시작 전에 지도를 먼저 고르고, 플레이어별 시작 지점을 정해 함께 보낸다 */
      let sp = null;
      if (this.mode === 'dm') {
        if (!this.world || this.world.mapId !== this.mapId) this.loadMap(this.mapId, false);
        if (this.dmTeamMode) this.balanceTeams();
        sp = this.prepareDmSpawns();
      }
      this.net.broadcast({ t: 'go', m: this.mode, mapId: this.mapId, tt: this.dmTeamMode ? 1 : 0, sp: sp || undefined });
      this.beginMatch(true);
    }

    leaveRoom(silent) {
      const was = this.netRole;
      const code = this.roomCodeNow();
      this.stopRoomHeartbeat();
      if (was === 'host' && code) this.removeRoomRow(code);
      this.net.close();
      this.netRole = null;
      this.players.clear();
      this.remoteState = {};
      /* ⚔️ 팀전 설정은 방에 돌아간다 */
      this.dmTeamMode = false; this.dmWinner = null; this.dmTeamScore = { red: 0, blue: 0 };
      clearInterval(this._helloT);
      try { history.replaceState(null, '', location.pathname + location.search); } catch (e) {}
      if ($('joinCode')) $('joinCode').value = '';
      const st = $('mpStatus');
      if (st) { st.classList.remove('err'); st.textContent = ''; }
      this.syncLobbyRoom();
      this.updateLobbyList();
      this.syncLobbyStartButton();
      if (!silent && was) this.toast('방에서 나왔어요', 1600);
      /* 방 행 삭제가 끝난 뒤에 목록을 다시 읽는다 (내 방이 목록에 남아 보이던 문제) */
      clearTimeout(this._roomsRefreshT);
      this._roomsRefreshT = setTimeout(() => this.refreshOpenRooms(), 420);
    }

    onPeerOpen(id) {
      // host: wait for hello
    }
    onPeerClose(id) {
      if (this.netRole === 'host') {
        this.players.delete(id);
        /* ⏭ 나간 사람의 찬성표는 버리고, 남은 인원이 전원 찬성이면 바로 넘어간다 */
        if (this.skipVotes.delete(id)) { /* 지워졌다 */ }
        const r = this.remotes.get(id);
        if (r) { this.scene.remove(r.s.group); this.remotes.delete(id); }
        this.updateLobbyList();
        this.broadcastLobby();
        this.pushFeed('플레이어가 나갔어요', '');
        if (this.state === 'playing') this.net.broadcast({ t: 'left', i: id });
        if (this.mode === 'coop' && this.state === 'playing' && this.waveBreak > 0) this.syncSkipVotes();
      } else {
        if (this.state === 'playing' || this.state === 'paused') {
          this.toast('방 연결이 끊어졌어요');
          this.quitMatch();
        } else if (this.state === 'lobby') {
          this.toast('방 연결이 끊어졌어요', 2600);
          this.leaveRoom(true);
        }
      }
    }

    onNetError(err) {
      const type = err && err.type;
      if (this.netRole === 'host' && type === 'unavailable-id' && (this.hostTries || 0) < 4) {
        this.hostTries = (this.hostTries || 0) + 1;
        this.net.host(this.randomCode());
        return;
      }
      let msg = '연결 실패';
      if (type === 'peer-unavailable') msg = '방을 찾을 수 없어요 · 코드를 확인해 주세요';
      else if (type === 'unavailable-id') msg = '방 코드가 겹쳤어요 · 다시 시도해 주세요';
      else if (type === 'network' || type === 'server-error') msg = '네트워크 오류 · 잠시 후 다시 시도해 주세요';
      else if (type === 'timeout') msg = '응답이 없어요 · 방장이 아직 켜져 있는지 확인해 주세요';
      else if (type === 'browser-incompatible') msg = '이 브라우저는 실시간 연결을 지원하지 않아요';
      const st = $('mpStatus');
      if (st) { st.classList.add('err'); st.textContent = msg; }
      this.toast(msg, 3200);
      if (this.state === 'lobby' && this.netRole === 'client' && !this.net.ready) this.leaveRoom(true);
    }

    /* ============================================================
       MATCH
       ============================================================ */
    /* ============================================================
       개발 치트 — 샌드박스 안에서만. 일반 게임엔 절대 새어 나가지 않는다
       ============================================================ */
    devOn(key) { return this.mode === 'sandbox' && !!this.devOpts[key]; }
    /* 🎮 로비 플레이 팝업 — [플레이]로 열고, 1단계 모드 → 2단계 맵. (on 없으면 토글) */
    setPlayPanel(on, silent) {
      const m = $('playModal');
      if (!m) return false;
      const want = (on === undefined) ? !m.classList.contains('on') : !!on;
      if (want) {
        this.playStep(1);
        m.classList.add('on');
        m.setAttribute('aria-hidden', 'false');
      } else {
        m.classList.remove('on');
        m.setAttribute('aria-hidden', 'true');
        this.stopRoomsPolling();
      }
      const b = $('lbPlayBtn');
      if (b) b.classList.toggle('on', want);
      if (b) b.setAttribute('aria-expanded', want ? 'true' : 'false');
      if (!silent) { try { this.audio.ui(); } catch (e) {} }
      return want;
    }
    /* 1 = 모드 고르기, 2 = 맵 고르기 */
    playStep(n) {
      const step = (n === 2) ? 2 : 1;
      this._playStep = step;
      const s1 = $('playStep1'), s2 = $('playStep2');
      if (s1) s1.classList.toggle('hidden', step !== 1);
      if (s2) s2.classList.toggle('hidden', step !== 2);
      const t = $('playTitle');
      if (t) t.textContent = step === 1 ? '모드 선택' : '맵 선택';
      const back = $('playBack');
      if (back) back.classList.toggle('hidden', step === 1);
      if (step === 2) {
        if ($('playModeName')) $('playModeName').textContent = this.lobbyModeName();
        if ($('playModeIco')) $('playModeIco').textContent = this.lobbyModeIcon();
        this.syncLobbyModeUI();
        this.syncLobbyRoom();
        this.renderMapCards();
        this.syncMapUI();
        this.syncLobbyStartButton();
        this.syncRoomVisUI();
        const mp = (this.lobbyMode === 'coop' || this.lobbyMode === 'dm' || this.lobbyMode === 'sb');
        if (mp) { this.refreshOpenRooms(); this.ensureRoomsPolling(); }
        else {
          const box = $('openRooms');
          if (box) box.classList.add('hidden');
          this.stopRoomsPolling();
        }
      }
      return step;
    }
    lobbyModeName() {
      if (this.lobbyMode === 'coop') return '협동';
      if (this.lobbyMode === 'dm') return '데스매치';
      if (this.lobbyMode === 'sb') return '눈싸움';
      if (this.lobbyMode === 'sandbox') return '개발 샌드박스';
      return '싱글 웨이브';
    }
    lobbyModeIcon() {
      if (this.lobbyMode === 'coop') return '🤝';
      if (this.lobbyMode === 'dm') return '⚔️';
      if (this.lobbyMode === 'sb') return '❄️';
      if (this.lobbyMode === 'sandbox') return '🛠';
      return '🎯';
    }
    resetDevOpts() {
      this.devOpts = { god: false, infAmmo: false, infStam: false, freezeAi: false, fly: false };
      this.freezeAI = false;
      this.sandboxWaves = false;
      this.input.jumpHeld = false; this.input.crouchHeld = false;
      const bar = $('devBar');
      if (bar) { bar.classList.add('hidden'); bar.classList.remove('open'); }
      this.syncDevUI();
    }

    startSandbox() {
      this.audio.init();
      this.mode = 'sandbox';
      this.netRole = null;
      this.myId = 'H';
      this.devOpts = { god: true, infAmmo: true, infStam: false, freezeAi: false, fly: false };
      this.freezeAI = false;
      this.sandboxWaves = false;
      this.beginMatch(true);   // 샌드박스도 권한을 가져야 적이 실제로 움직인다
      this.wave = 0;
      this.waveQueue = [];
      this.waveBreak = 0;
      if ($('waveNum')) $('waveNum').textContent = 'DEV';
      if ($('enemyLeft')) $('enemyLeft').textContent = '샌드박스';
      $('devBar').classList.remove('hidden');
      $('devBar').classList.add('open');
      this.syncDevUI();
      this.updateAmmo();
      this.spawnEnemyNear(9, 13);
      this.spawnEnemyNear(9, 13);
      this.pushFeed('🛠 개발자 샌드박스 시작 (무적·무한탄 ON)', 'wave');
    }

    toggleSandboxWaves() {
      if (this.mode !== 'sandbox') { this.toast('샌드박스에서만 쓸 수 있어요'); return; }
      this.sandboxWaves = !this.sandboxWaves;
      if (this.sandboxWaves) {
        /* 데브에서 소환해 둔 적이 웨이브에 섞이지 않게 먼저 정리한다 */
        this.clearEnemies();
        this.waveQueue = [];
        this.waveBreak = 0;
        this.startWave(Math.max(1, this.wave + 1));
      } else {
        this.waveQueue = [];
        this.waveBreak = 0;
        if ($('waveNum')) $('waveNum').textContent = 'DEV';
        if ($('enemyLeft')) $('enemyLeft').textContent = '샌드박스';
        this.pushFeed('웨이브 모드 중지', 'wave');
      }
      this.syncDevUI();
    }

    syncDevUI() {
      const g = $('devGod'), inf = $('devInf'), ist = $('devInfStam'), frz = $('devFreeze');
      if (g) { g.textContent = '무적 ' + (this.devOpts.god ? 'ON' : 'OFF'); g.classList.toggle('on', this.devOpts.god); }
      if (inf) { inf.textContent = '무한탄 ' + (this.devOpts.infAmmo ? 'ON' : 'OFF'); inf.classList.toggle('on', this.devOpts.infAmmo); }
      if (ist) { ist.textContent = '기력무한 ' + (this.devOpts.infStam ? 'ON' : 'OFF'); ist.classList.toggle('on', this.devOpts.infStam); }
      const fly = $('devFly');
      if (fly) { fly.textContent = '비행 ' + (this.devOpts.fly ? 'ON' : 'OFF'); fly.classList.toggle('on', !!this.devOpts.fly); }
      if (frz) { frz.textContent = 'AI정지 ' + (this.devOpts.freezeAi ? 'ON' : 'OFF'); frz.classList.toggle('on', this.devOpts.freezeAi); }
      const wv = $('devWaveBtn');
      if (wv) {
        wv.textContent = this.sandboxWaves ? '웨이브 중지' : '웨이브 시작';
        wv.classList.toggle('on', !!this.sandboxWaves);
      }
      this.syncDevModeUI();
    }

    /* 설정 화면의 '개발자 모드 끄기' 칸은 데브 모드가 열려 있을 때만 보인다 */
    syncDevModeUI() {
      const row = $('devOffRow');
      if (row) row.classList.toggle('hidden', !this.devUnlocked);
    }

    /* 🛠 데브 모드 끄기 — 잠금 해제를 지우고 일반 플레이어 상태로 되돌린다.
       다시 켜려면 로비 버전 표시를 5번 두드리고 PIN(%~9833186)을 넣는다. */
    disableDevMode(quiet) {
      const was = !!this.devUnlocked;
      this.devUnlocked = false;
      try {
        localStorage.removeItem('lsfps_dev_v3');
        localStorage.removeItem('lsfps_dev');
        localStorage.removeItem('lsfps_dev_v2');
      } catch (e) {}
      this.devOpts = { god: false, infAmmo: false, infStam: false, freezeAi: false, fly: false };
      this.freezeAI = false;
      this.sandboxWaves = false;
      this.input.jumpHeld = false; this.input.crouchHeld = false;
      /* 데브 전용 AWP 를 들고 있었으면 기본 총으로 돌린다 (일반 플레이어 상태로 시험할 수 있게)
         — 일반 상점에서 산 AWP 는 그대로 들고 있게 둔다 */
      if (this.settings.weapon === 'awp' && !this._sbForce && !this.profile.awpUnlocked) {
        this.settings.weapon = 'm4a1';
        this.weapon = 'm4a1';
        try { this.applyWeapon(); } catch (e) {}
      }
      /* 데브 모드로만 들던 AK-47 · 카람빗도 같은 방식으로 되돌린다 */
      const dw = this.settings.weapon;
      if ((dw === 'ak47' && !this._sbForce && !this.profile.ak47Unlocked) ||
          (dw === 'karambit' && !this._sbForce && !this.profile.karambitUnlocked) ||
          (dw === 'deagle' && !this._sbForce && !this.profile.deagleUnlocked)) {
        this.settings.weapon = 'm4a1';
        this.weapon = 'm4a1';
        try { this.applyWeapon(); } catch (e) {}
      }
      try { this.applyCharSkin(); } catch (e) {}
      const bar = $('devBar');
      if (bar) { bar.classList.add('hidden'); bar.classList.remove('open'); }
      /* 샌드박스는 데브 전용 모드 — 끄면 일반 로비(싱글 웨이브)로 돌아간다 */
      if (this.mode === 'sandbox') {
        if (this.state === 'playing' || this.state === 'paused') this.quitMatch();
        else this.mode = 'solo';
      }
      if (this.lobbyMode === 'sandbox') this.lobbyMode = 'solo';
      this.syncMapAccess();
      this.syncLobbyModeUI();
      this.syncLobbyStartButton();
      this.syncDevUI();
      this.updateAmmo();
      if (!quiet && was) this.toast('데브 모드 OFF · 일반 플레이어로 돌아왔어요', 2600);
      return was;
    }

    execDevCmd(raw) {
      const parts = raw.replace(/^\//, '').trim().split(/\s+/);
      const cmd = (parts[0] || '').toLowerCase();
      const arg = Number(parts[1]);
      /* 🎯 무기 교체는 개발자 모드면 어느 모드에서든 된다 (/gun awp · /gun m4a1 · /gun snowball) */
      if (cmd === 'gun' || cmd === 'weapon' || cmd === 'wpn') {
        if (!this.devUnlocked) { this.toast('무기 교체는 개발자 모드에서만 됩니다'); return; }
        const want = (parts[1] || '').toLowerCase();
        const id = (want === 'awp' || want === 'sniper' || want === '저격') ? 'awp'
          : (want === 'ak' || want === 'ak47') ? 'ak47'
            : (want === 'karambit' || want === 'knife' || want === '카람빗' || want === '칼') ? 'karambit'
              : (want === 'deagle' || want === 'pistol' || want === '데저트' || want === '권총') ? 'deagle'
                : ((want === 'snowball' || want === 'snow') ? 'snowball' : 'm4a1');
        const ok = this.equipWeapon(id);
        const NAME = { awp: '🎯 AWP', ak47: '🔫 AK-47', karambit: '🔪 카람빗', deagle: '🔫 데저트 이글', snowball: '❄️ 스노우볼 건', m4a1: 'M4A1' };
        this.pushFeed('무기: ' + NAME[id] + (ok ? '' : ' (장착 안 됨)'), 'wave');
        return;
      }
      if (this.mode !== 'sandbox') { this.toast('명령어는 개발 샌드박스에서만 쓸 수 있어요'); return; }
      if (cmd === 'spawn') {
        const n = clamp(isNaN(arg) ? 1 : Math.round(arg), 1, 20);
        for (let i = 0; i < n; i++) this.spawnEnemyNear(7, 12);
        this.pushFeed('적 ' + n + '명 스폰', 'wave');
      } else if (cmd === 'clear') {
        this.clearEnemies();
        this.pushFeed('적 전체 정리', 'wave');
      } else if (cmd === 'wave' && !isNaN(arg)) {
        this.wave = clamp(Math.round(arg), 1, 99);
        $('waveNum').textContent = this.wave;
        this.pushFeed('WAVE ' + this.wave + ' 설정', 'wave');
      } else if (cmd === 'hp' && !isNaN(arg)) {
        this.P.hp = clamp(arg, 1, MAXHP);
        this.pushFeed('체력 ' + Math.round(this.P.hp), 'wave');
      } else if ((cmd === 'stam' || cmd === 'stamina') && !isNaN(arg)) {
        this.P.stamina = clamp(arg, 0, 100);
        this.pushFeed('기력 ' + Math.round(this.P.stamina), 'wave');
      } else if (cmd === 'god') {
        this.devOpts.god = !this.devOpts.god;
        if (this.devOpts.god) this.P.hp = MAXHP;
        this.syncDevUI();
      } else if (cmd === 'ammo') {
        this.devOpts.infAmmo = !this.devOpts.infAmmo;
        this.syncDevUI(); this.updateAmmo();
      } else if (cmd === 'stam' || cmd === 'stamina') {
        this.devOpts.infStam = !this.devOpts.infStam;
        if (this.devOpts.infStam) this.P.stamina = 100;
        this.syncDevUI();
      } else if (cmd === 'freeze') {
        this.devOpts.freezeAi = !this.devOpts.freezeAi;
        this.freezeAI = this.devOpts.freezeAi;
        this.syncDevUI();
      } else if (cmd === 'heal' || cmd === 'med') {
        const fwd = V3(-Math.sin(this.P.yaw), 0, -Math.cos(this.P.yaw));
        this.spawnMedkitAt(this.P.pos.clone().addScaledVector(fwd, 3.2), 'heal');
        this.pushFeed('힐 템 스폰', 'wave');
      } else if (cmd === 'drink') {
        const fwd = V3(-Math.sin(this.P.yaw), 0, -Math.cos(this.P.yaw));
        this.spawnMedkitAt(this.P.pos.clone().addScaledVector(fwd, 3.2), 'stam');
        this.pushFeed('에너지 드링크 스폰', 'wave');
      } else if (cmd === 'boss') {
        const fwd = V3(-Math.sin(this.P.yaw), 0, -Math.cos(this.P.yaw));
        this.makeEnemy(this.P.pos.clone().addScaledVector(fwd, 7.0), true);
        this.pushFeed('보스 스폰', 'wave');
      } else if (cmd === 'nuke') {
        this.devNuke();
      } else if (cmd === 'skin') {
        /* /skin santa · /skin default — 캐릭터 복장 바꾸기 */
        const want = (parts[1] || '').toLowerCase();
        if (want !== 'santa' && want !== 'default') { this.pushFeed('쓰는 법: /skin santa · /skin default', 'wave'); return; }
        this.equipCharSkin(want);
        this.pushFeed('캐릭터 스킨: ' + (want === 'santa' ? '🎅 산타' : '기본'), 'wave');
      } else {
        this.pushFeed('알 수 없는 명령어: ' + cmd, 'wave');
      }
    }

    startSolo() {
      this.audio.init();
      this.mode = 'solo';
      this.netRole = null;
      this.myId = 'H';
      this.resetDevOpts();
      this.players.clear();
      this.players.set('H', { name: this.P.name, hp: MAXHP, kills: 0, deaths: 0, dead: false });
      this.beginMatch(true);
    }

    beginMatch(authority) {
      this.setPlayPanel(false, true);
      this.updateBgm();       /* 🎵 판에 들어가면 로비 BGM 을 멈춘다 */
      this.isAuthority = authority;
      /* 샌드박스가 아닌 모든 판(싱글·협동·데스매치)에서는 개발 치트를 끈다 */
      if (this.mode !== 'sandbox') this.resetDevOpts();
      /* ❄️ 모드에 맞는 무기를 손에 쥔다 (눈싸움 모드면 모두 스노우볼 건) */
      this.applyWeapon();
      const W0 = this.wpn();
      if (!this.world || this.world.mapId !== this.mapId) this.loadMap(this.mapId, false);
      this.profile.gamesPlayed++;
      this.saveSettings();
      this.clearActors();
      this.score = 0; this.wave = 0; this.killsMe = 0; this.deathsMe = 0;
      /* 새 판은 모두 0킬부터 — 팀 합산 점수도 여기서 비운다 */
      this.P.kills = 0; this.P.deaths = 0;
      for (const p of this.players.values()) { p.kills = 0; p.deaths = 0; }
      /* 💵 인게임 재화는 매 판 0부터 — 로비 코인과 완전히 별개 */
      this.cash = 0;
      this.shopOpen = false;
      this._shopNear = false;
      if ($('inGameShopModal')) $('inGameShopModal').classList.remove('on');
      if ($('shopPrompt')) $('shopPrompt').classList.add('hidden');
      this.waveQueue = []; this.waveBreak = 0;
      if ($('waveNum')) $('waveNum').textContent = '준비';
      this.syncHurtBorder();
      this.P.ammo = W0.mag; this.P.reserve = this.startReserve(W0);
      this.P.hp = MAXHP; this.P.stamina = 100; this.P.sprint = false;
      this.stamDelay = 0; this.pantT = 0;
      if ($('btnSprint')) $('btnSprint').classList.remove('on');
      this.P.dead = false; this.P.respawnT = 0;
      this.P.reloading = false; this.P.reloadT = 0;
      this._reloadId = (this._reloadId || 0) + 1; clearTimeout(this._reloadDelayT);
      this.P.crouch = false; this.P.prone = false; this.P.slide.t = 0; this.P.slideCd = 0;
      this.P.lean = 0; this.P.leanA = 0; this.leanTap = 0; this.leanKeyL = false; this.leanKeyR = false;
      this.P.ads = false; this.P.pitch = 0;
      this.P.eye = 1.65; this.input.ads = false;
      this.stepSmooth = 0;
      this.syncStanceUI();
      $('btnAds').classList.remove('on');
      clearTimeout(this._hurtT);
      $('hurt').style.opacity = 0;
      $('dmgdir').innerHTML = '';
      $('gl').classList.remove('dead-blur');
      this.camera.rotation.z = 0;
      this.vm.ads = 0; this.vm.adsTarget = 0;
      this.spawnPlayer(true);
      if (this.world && this.world.resetBarrels) this.world.resetBarrels();
      this.state = 'playing';
      this.hideScreens();
      $('hud').classList.remove('hidden');
      $('touch').classList.toggle('hidden', !U.isTouch());
      $('cross').classList.remove('ads');
      $('respawn').classList.add('hidden');
      this.updateBgm();       /* 🎵 판에 들어가면 로비 BGM 을 멸춘다 */
      $('matchBox').classList.toggle('hidden', !(this.mode === 'dm' || this.mode === 'sb'));
      $('waveBox').classList.toggle('hidden', this.mode === 'dm' || this.mode === 'sb');
      /* 모드 칩 — 싱글일 때는 '싱글' 표시 없이 숨겨서 탄약 박스가 체력 바에 밀착 */
      const chips = $('hudChips');
      if (chips) chips.classList.toggle('hidden', this.mode === 'solo');
      if ($('netChip')) {
        $('netChip').textContent = this.mode === 'sandbox' ? 'DEV'
          : (this.netRole === 'host' ? 'HOST' : 'GUEST');
      }
      if ($('nickChip')) $('nickChip').textContent = this.P.name;
      $('muteBtn').textContent = this.settings.sound ? '🔊' : '🔇';
      if ($('scoreNum')) $('scoreNum').textContent = '0';
      $('feed').innerHTML = '';
      this.startTime = performance.now();
      this.audio.wave();
      if (U.isTouch()) {
        $('rotate').classList.remove('on');
        if (!localStorage.getItem('lsfps_hint')) {
          setTimeout(() => this.toast('왼쪽 화면 = 이동 스틱 · 오른쪽 드래그 = 시점 · FIRE 발사', 4200), 500);
          try { localStorage.setItem('lsfps_hint', '1'); } catch (e) {}
        }
      }
      if (!U.isTouch()) this.lockPointer();
      this.snapshotT = 0; this.stateT = 0;

      if (this.mode === 'coop' || this.mode === 'solo') {
        if (this.isAuthority) {
          this.wave = 0;
          this.waveQueue = [];
          this.waveBreak = 15.0;
          $('enemyLeft').textContent = '준비 15초';
          this.showWaveBanner('전투 준비 15초');
        }
      }
      if (this.mode === 'coop' && this.netRole === 'client') {
        // wait for host waves/snapshots
      }
      /* ⏭ 웨이브 스킵 찬성 초기화 */
      this.skipVotes.clear(); this.skipMine = false; this.skipVotesView = [];
      this.skipTotal = Math.max(1, this.skipVoterIds().length);
      this.updateSkipUI();
      /* ⚔️ 데스매치 — 서로 반대편 시작 지점 + 5초 준비 시간 */
      this.dmPrep = 0;
      this.dmWinner = null;
      this.dmTeamScore = { red: 0, blue: 0 };
      if (this.mode !== 'dm') { this.dmSpawnMap = null; this.pendingDmSpawns = null; }
      if (this.mode === 'dm') {
        this.applyDmSpawn();
        if (this.isAuthority) {
          this.dmPrep = DM_PREP_TIME;
          this.pushFeed(this.dmTeamMode ? '⚔ 팀 데스매치 · 5초 뒤 시작' : '⚔ 데스매치 · 5초 뒤 시작', 'wave');
        }
        if (this.dmTeamMode) {
          const mine = this.myTeamId();
          if (mine) this.pushFeed('내 팀 · ' + this.teamTagHtml(this.myId) + ' ' + this.teamName(mine) + ' 팀 · ' + DM_TEAM_KILLS + '킬 선취', 'wave');
        }
      }
      this.renderDmPrepUI();
      this.syncMatchHud();
    }

    clearEnemies() {
      for (const e of this.enemies.values()) if (e && e.s && e.s.group) this.scene.remove(e.s.group);
      this.enemies.clear();
      this.waveQueue = [];
    }

    clearActors() {
      this.clearEnemies();
      for (const r of this.remotes.values()) this.scene.remove(r.s.group);
      this.remotes.clear();
      for (const f of this.effects) this.scene.remove(f.obj);
      this.effects.length = 0;
      for (const m of this.medkits) this.scene.remove(m.mesh);
      this.medkits.length = 0;
      for (const s of this.shellsW) this.scene.remove(s.m);
      this.shellsW.length = 0;
      for (const m of this.magDrops) this.scene.remove(m.m);
      this.magDrops.length = 0;
      for (const d of this.decals) this.scene.remove(d);
      this.decals.length = 0;
      /* 👣 발자국은 풀이라 지우지 않고 숨긴다 */
      if (this._fpPool) for (const e of this._fpPool) { e.life = 0; e.m.visible = false; e.m.material.opacity = 0; }
      this.fpDist = 0;
      for (const s of this.supplyDrops) this.scene.remove(s.g);
      this.supplyDrops.length = 0;
      this.enemyBullets.length = 0;
      this.medkitSpawnT = 3.5;
      this.sandboxWaves = false;
      this.nukeActive = false;
      if ($('nukeFlash')) $('nukeFlash').classList.remove('on');
      if ($('devWaveBtn')) $('devWaveBtn').classList.remove('on');
    }

    quitMatch() {
      this.syncAwpScope(false);
      /* 💀 죽어서 화면이 흐려진 채(game.dead-blur) 로비로 돌아오면 로비까지 뿌옇게 남는다 — 반드시 같이 걷어 낸다 */
      if ($('gl')) $('gl').classList.remove('dead-blur');
      if ($('hurt')) $('hurt').style.opacity = 0;
      clearTimeout(this._hurtT);
      clearInterval(this._helloT);
      this.hideScreens();
      $('hud').classList.add('hidden');
      $('touch').classList.add('hidden');
      $('sbWrap').classList.add('hidden');
      $('respawn').classList.add('hidden');
      $('devBar').classList.add('hidden');
      $('devBar').classList.remove('open');
      if (this.shopOpen) this.closeGameShop(true);
      if ($('shopPrompt')) $('shopPrompt').classList.add('hidden');
      if ($('inGameShopModal')) $('inGameShopModal').classList.remove('on');
      if ($('cashChip')) $('cashChip').classList.add('hidden');
      this._shopNear = false;
      this.freezeAI = false;
      this.clearActors();
      this.players.clear();
      /* ⏭ 스킵 찬성 · ⚔️ 데스매치 준비/시작 지점 상태 되돌리기 */
      this.skipVotes.clear(); this.skipVotesView = []; this.skipMine = false; this.skipTotal = 0;
      this.dmPrep = 0; this.dmSpawnMap = null; this.pendingDmSpawns = null;
      this.dmTeamMode = false; this.dmWinner = null; this.dmTeamScore = { red: 0, blue: 0 };
      if (document.pointerLockElement) { try { document.exitPointerLock(); } catch (e) {} }
      this.net.close();
      this.netRole = null;
      this.mode = 'solo';
      this.resetDevOpts();
      if (this.lobbyMode === 'sandbox') this.lobbyMode = 'solo';
      try { history.replaceState(null, '', location.pathname + location.search); } catch (e) {}
      this.enterLobby();
      /* 로비로 돌아온 뒤 버튼·카운트다운 표시를 깔끔하게 정리 */
      this.updateSkipUI(); this.renderDmPrepUI();
    }

    pause() {
      if (this.state !== 'playing') return;
      this.state = 'paused';
      this.stopWaveTts();          /* 🔊 말하던 웨이브 안내 끊기 */
      if (this.shopOpen) this.closeGameShop(true);
      this.input.fire = false; this.input.ads = false;
      if (document.pointerLockElement) { try { document.exitPointerLock(); } catch (e) {} }
      this.showScreen('pause');
    }
    resume() {
      if (this.state !== 'paused') return;
      this.state = 'playing';
      this.hideScreens();
      if (!U.isTouch()) this.lockPointer();
    }

    spawnPlayer(initial) {
      const from = this.P.pos;
      const st = this.world.start || { x: 0, y: 0, z: 20, yaw: Math.PI };
      const s = initial ? st : this.world.randomSpawn(6, from);
      this.P.pos.set(s.x, s.y + 0.02, s.z);
      this.P.vel.set(0, 0, 0);
      if (s.yaw !== undefined && initial) {
        this.P.yaw = s.yaw;
      } else {
        const dx = 0 - s.x, dz = 0 - s.z;
        this.P.yaw = Math.atan2(-dx, -dz);
      }
      this.P.pitch = 0;
      this.P.onGround = true;
      this.P.webBindT = 0;
      this.endWebSwing();
      this.recP = 0; this.recY = 0;
    }

    /* ---------- waves ---------- */
    startWave(n) {
      this.wave = n;
      if (n > this.profile.bestWave) {
        this.profile.bestWave = n;
        this.saveSettings();
      }
      const count = n;
      const isBossWave = n > 0 && n % 10 === 0;
      this.waveQueue = [];
      if (isBossWave) {
        for (let i = 0; i < Math.max(0, count - 1); i++) this.waveQueue.push({ t: i * 0.55, boss: false });
        this.waveQueue.push({ t: Math.max(0, count - 1) * 0.55 + 0.6, boss: true });
      } else {
        for (let i = 0; i < count; i++) this.waveQueue.push({ t: i * 0.55, boss: false });
      }
      this.waveBreak = 0;
      /* ⏭ 새 웨이브가 시작되면 스킵 찬성표는 비운다 */
      this.skipVotes.clear();
      this.skipMine = false;
      if (this.isAuthority) this.broadcastSkipVotes(true);
      this.audio.wave();
      this.pushFeed(isBossWave ? ('⚠ 웨이브 ' + n + ' · 보스 등장!') : ('웨이브 ' + n + ' 시작'), 'wave');
      this.showWaveBanner(isBossWave ? ('⚠ 웨이브 ' + n + ' · 보스 등장!') : ('웨이브 ' + n + ' 시작'));
      /* 🔊 웨이브 안내 TTS — "웨이브 N 시작" / "N웨이브, 보스 등장" */
      this.sayWave(isBossWave ? (n + '웨이브, 보스 등장') : ('웨이브 ' + n + ' 시작'));
      $('waveNum').textContent = n;
      if (isBossWave) this.dropSupply();
    }

    /* 10웨이브마다 맵 가운데에 보급품(힐·드링크)을 떨군다 */
    dropSupply() {
      /* 맵 가운데(0,0)에서 시작해 바깥으로 둘러보며, 건물·엄폐물과
         겹치지 않는 빈 자리를 찾는다 (상자가 떨어져 내려앉을 자리) */
      let cx = 0, cz = 0, found = false;
      for (let r = 0; r <= 30 && !found; r += 1.5) {
        const steps = r < 0.1 ? 1 : Math.max(10, Math.round(r * 2.2));
        for (let a = 0; a < steps && !found; a++) {
          const ang = (a / steps) * Math.PI * 2 + r * 0.37;
          const nx = Math.cos(ang) * r, nz = Math.sin(ang) * r;
          if (!this.world.pointFree(nx, nz, 2.3)) continue;
          cx = nx; cz = nz; found = true;
        }
      }
      const gy = this.surfaceBelow(cx, 3.6, cz);
      this.spawnSupplyCrate(cx, gy, cz);
      this.pushFeed('📦 보급품이 하늘에서 내려옵니다!', 'wave');
      this.toast('📦 보급품 투하! 상자가 떨어져 내려옵니다', 2600);
    }

    /* 하늘에서 낙하산을 타고 내려오는 보급 상자 (웨이브 10 보급품) */
    spawnSupplyCrate(x, groundY, z) {
      const g = new THREE.Group();
      const olive = U.flat(0x4c5a38);
      const band = U.flat(0x2b3322);
      const steel = U.flat(0x8d949b);

      /* 본체 · 모서리 띠 · 고리 */
      const body = new THREE.Mesh(U.unitBox(), olive);
      body.scale.set(1.08, 0.78, 1.08); body.position.y = 0.4; g.add(body);
      const rim = new THREE.Mesh(U.unitBox(), band);
      rim.scale.set(1.12, 0.09, 1.12); rim.position.y = 0.78; g.add(rim);
      for (const sx of [-1, 1]) {
        const strap = new THREE.Mesh(U.unitBox(), band);
        strap.scale.set(0.12, 0.8, 1.14); strap.position.set(sx * 0.3, 0.4, 0); g.add(strap);
      }
      /* 뚜껑 (뒤쪽 경저) */
      const lidPivot = new THREE.Group();
      lidPivot.position.set(0, 0.8, -0.54); g.add(lidPivot);
      const lid = new THREE.Mesh(U.unitBox(), olive);
      lid.scale.set(1.1, 0.1, 1.1); lid.position.set(0, 0.05, 0.54); lidPivot.add(lid);
      /* 비콘 (빨간 경광등) */
      const beacon = new THREE.Mesh(new THREE.SphereGeometry(0.085, 8, 6), U.glow(0xff4b4b));
      beacon.position.set(0, 0.86, 0.42); g.add(beacon);

      /* 낙하산 + 줄 */
      const chuteMat = new THREE.MeshLambertMaterial({
        color: 0xd8e2ec, side: THREE.DoubleSide, transparent: true, opacity: 0.92, emissive: 0x1a2733
      });
      const chute = new THREE.Mesh(new THREE.SphereGeometry(1.15, 14, 8, 0, Math.PI * 2, 0, Math.PI * 0.46), chuteMat);
      chute.position.y = 3.15; g.add(chute);
      const lineGeo = new THREE.BufferGeometry();
      const lp = [];
      [[-0.5, -0.5], [0.5, -0.5], [0.5, 0.5], [-0.5, 0.5]].forEach((c) => {
        lp.push(c[0], 0.8, c[1], c[0] * 1.9, 3.1, c[1] * 1.9);
      });
      lineGeo.setAttribute('position', new THREE.Float32BufferAttribute(lp, 3));
      const lines = new THREE.LineSegments(lineGeo, new THREE.LineBasicMaterial({ color: 0xc7d2dc, transparent: true, opacity: 0.75 }));
      g.add(lines);

      g.position.set(x, 30, z);
      this.scene.add(g);
      this.supplyDrops.push({
        g, x, z, y: 30, vy: 0, groundY: groundY + 0.02, state: 'fall', t: 0,
        chute, lines, lid: lidPivot, beacon, opened: false
      });
    }

    updateSupplyDrops(dt) {
      const list = this.supplyDrops;
      for (let i = list.length - 1; i >= 0; i--) {
        const s = list[i];
        s.t += dt;
        if (s.state === 'fall') {
          /* 낙하산 — 천천히, 살짝 흔들리며 내려온다 */
          s.vy = Math.max(-5.6, s.vy - 11 * dt);
          s.y += s.vy * dt;
          s.g.position.set(s.x + Math.sin(s.t * 1.1) * 0.35, s.y, s.z + Math.cos(s.t * 0.85) * 0.35);
          if (s.chute) s.chute.rotation.y += dt * 0.35;
          if (s.beacon && s.beacon.material) {
            s.beacon.material = U.glow(Math.sin(s.t * 8) > 0 ? 0xff4b4b : 0x7a1d1d);
          }
          if (s.y <= s.groundY) {
            s.y = s.groundY;
            s.g.position.set(s.x, s.y, s.z);
            s.state = 'land'; s.t = 0;
            /* 낙하산은 벗겨 내리고 먼지가 피어오른다 */
            if (s.chute) { s.g.remove(s.chute); s.chute = null; }
            if (s.lines) { s.g.remove(s.lines); s.lines = null; }
            this.smokePuff(new THREE.Vector3(s.x, s.y + 0.1, s.z), 7, 0xc9c3b4);
            this.audio.thud();
            if (this.settings.shake) {
              const d = this.camera.position.distanceTo(s.g.position);
              this.shake = Math.min(0.5, this.shake + Math.max(0.05, 0.5 - d * 0.02));
            }
          }
        } else if (s.state === 'land') {
          /* 뚜껑이 열리고 그 안에서 힐·드링크가 튀어나온다 */
          if (s.t > 0.45 && !s.opened) {
            s.opened = true;
            s.state = 'open'; s.t = 0;
            s.lid.rotation.x = -1.75;
            if (s.beacon && s.beacon.material) s.beacon.material = U.glow(0x65e08a);
            const kinds = ['heal', 'stam', 'heal', 'stam', 'heal', 'stam'];
            let heal = 0, stam = 0;
            kinds.forEach((kind, k) => {
              const a = (k / kinds.length) * Math.PI * 2 + 0.35;
              const px = s.x + Math.cos(a) * U.rand(1.2, 2.1);
              const pz = s.z + Math.sin(a) * U.rand(1.2, 2.1);
              const y = this.surfaceBelow(px, s.y + 1.6, pz);
              this.spawnMedkitAt({ x: px, y, z: pz }, kind);
              if (kind === 'heal') heal++; else stam++;
            });
            this.smokePuff(new THREE.Vector3(s.x, s.y + 0.7, s.z), 4, 0xd9e6ef);
            this.audio.ui();
            this.pushFeed('📦 보급 상자 오픈! 힐 ' + heal + ' · 드링크 ' + stam, 'wave');
            this.toast('📦 보급 상자가 열렸어요! 힐 ' + heal + ' · 드링크 ' + stam, 2600);
          }
        } else {
          /* 열린 상자는 잠시 남아 표지물이 되고 사라진다 */
          if (s.t > 22) {
            this.scene.remove(s.g);
            list.splice(i, 1);
          }
        }
      }
    }

    showWaveBanner(text, isDead) {
      const el = $('waveBanner'), txt = $('waveBannerTxt');
      if (!el || !txt) return;
      txt.textContent = text;
      const sm = el.querySelector('small');
      if (sm) sm.textContent = isDead ? '전투 불능' : '웨이브 안내';
      el.classList.toggle('dead', !!isDead);
      el.classList.remove('hidden', 'on');
      void el.offsetWidth;
      el.classList.add('on');
      clearTimeout(this._wbTimer);
      this._wbTimer = setTimeout(() => {
        el.classList.remove('on');
        setTimeout(() => el.classList.add('hidden'), 260);
      }, isDead ? 1400 : 2100);
    }

    updateWaves(dt) {
      if (this.mode === 'dm' || this.mode === 'sb') return;
      if (this.mode === 'sandbox' && !this.sandboxWaves) return;
      if (!this.isAuthority) {
        /* 🌊 협동 손님 — 남은 준비 시간은 방장 스냅샷이 기준이고, 그 사이는 직접 줄여
           숫자가 뚝뚝 끊기지 않게 한다 */
        if (this.waveBreak > 0) this.waveBreak = Math.max(0, this.waveBreak - dt);
        return;
      }
      for (let i = this.waveQueue.length - 1; i >= 0; i--) {
        const q = this.waveQueue[i];
        q.t -= dt;
        if (q.t <= 0) { this.spawnEnemy(!!q.boss); this.waveQueue.splice(i, 1); }
      }
      let alive = 0;
      for (const e of this.enemies.values()) if (e.alive) alive++;
      if (!this.waveQueue.length && alive === 0) {
        if (!this.waveBreak) {
          this.waveBreak = 15.0;
          if (this.wave > 0) {
            /* 코인은 아직 표시만 한다 — 획득(지급) 비활성 */
            this.pushFeed('웨이브 ' + this.wave + ' 클리어!', 'wave');
            this.showWaveBanner('웨이브 ' + this.wave + ' 클리어!');
            this.sayWave('웨이브 클리어');
            this.audio.wave();
            /* 💵 웨이브 클리어 +10 — 협동은 모두에게 */
            this.addCash(CASH_WAVE);
            this.pushFeed('💵 웨이브 보상 +' + CASH_WAVE, 'wave');
            if (this.mode === 'coop' && this.netRole === 'host') {
              try { this.net.broadcast({ t: 'cash', n: CASH_WAVE }); } catch (e) {}
            }
            if (this.mode === 'coop') {
              let alivePlayers = 0;
              for (const p of this.players.values()) if (!p.dead) alivePlayers++;
              if (alivePlayers > 0) {
                let revived = 0;
                for (const [pid, p] of this.players.entries()) {
                  if (p.dead) { this.respawnPlayer(pid); revived++; }
                }
                if (revived > 0) {
                  this.pushFeed('팀원 ' + revived + '명 부활!', 'wave');
                  this.net.broadcast({ t: 'feed', x: '팀원 ' + revived + '명 부활!', k: 'wave' });
                }
              }
            }
          }
        }
        this.waveBreak -= dt;
        const sec = Math.max(1, Math.ceil(this.waveBreak));
        $('waveNum').textContent = (this.wave === 0 ? '준비 ' : '다음 ') + sec + '초';
        $('enemyLeft').textContent = (this.wave === 0 ? '준비 ' : '다음 웨이브 ') + sec + '초';
        if (this.waveBreak <= 0) this.startWave(this.wave + 1);
        return;
      }
      $('enemyLeft').textContent = '적 ' + (this.enemies.size + this.waveQueue.length);
    }

    /* ============================================================
       ⏭ 웨이브 스킵 — 협동은 모두가 찬성해야 넘어간다
       · 솔로: 누르면 바로 다음 웨이브
       · 협동: 누르면 ‘찬성’ 투표 → 전원 찬성 시 시작 (방장이 판정·방송)
       ============================================================ */
    /* 지금 스킵 버튼을 쓸 수 있는 순간인가 — 웨이브 사이 준비 시간일 때만 */
    canSkipWave() {
      if (this.state !== 'playing') return false;
      if (this.mode !== 'solo' && this.mode !== 'coop') return false;
      return this.waveBreak > 0.05;
    }

    /* 찬성해야 하는 인원 — 지금 접속해 있는 협동 플레이어 전원 */
    skipVoterIds() { return [...this.players.keys()]; }

    pressWaveSkip() {
      if (this.state !== 'playing') return;
      if (!this.canSkipWave()) { this.toast('다음 웨이브 준비 중에만 넘길 수 있어요', 1800); return; }
      this.audio.ui();
      if (this.mode === 'coop' && this.inRoom()) {
        if (this.netRole === 'host') {
          this.hostToggleSkipVote('H');
        } else {
          this.skipMine = !this.skipMine;
          try { this.net.send({ t: 'skip', on: this.skipMine ? 1 : 0 }); } catch (e) {}
          this.updateSkipUI();
        }
        return;
      }
      /* 솔로 — 바로 다음 웨이브 */
      this.doWaveSkip();
    }

    /* 방장: 플레이어 한 명의 찬성/취소를 뒤집고 전원에게 알린다 */
    hostToggleSkipVote(id) {
      if (this.mode !== 'coop' || !this.isAuthority) return;
      if (!(this.waveBreak > 0)) return;
      if (this.skipVotes.has(id)) this.skipVotes.delete(id);
      else this.skipVotes.add(id);
      this.syncSkipVotes();
    }

    /* 방장: 지금 찬성 상태를 모두에게 방송하고, 전원 찬성이면 바로 넘긴다 */
    syncSkipVotes() {
      if (!this.isAuthority) return;
      const ids = this.skipVoterIds();
      /* 남아 있지 않은 플레이어의 표는 버린다 (중간에 나간 사람) */
      for (const id of [...this.skipVotes]) if (!this.players.has(id)) this.skipVotes.delete(id);
      this.skipTotal = ids.length;
      this.broadcastSkipVotes();
      this.updateSkipUI();
      this.maybeSkipFromVotes();
    }

    broadcastSkipVotes(reset) {
      if (this.netRole !== 'host' || !this.net.ready) return;
      const ids = this.skipVoterIds();
      try {
        this.net.broadcast({ t: 'skipv', v: [...this.skipVotes], n: ids.length, r: reset ? 1 : 0 });
      } catch (e) {}
    }

    /* 접속 중인 모든 협동 플레이어가 찬성했으면 웨이브를 넘긴다 */
    maybeSkipFromVotes() {
      if (this.mode !== 'coop' || !this.isAuthority) return;
      if (!(this.waveBreak > 0)) return;
      const ids = this.skipVoterIds();
      if (!ids.length) return;
      for (const id of ids) if (!this.skipVotes.has(id)) return;
      this.doWaveSkip();
    }

    /* 실제로 다음 웨이브를 시작한다 (권한이 있는 쪽만 호출) */
    doWaveSkip() {
      if (!this.isAuthority) return;
      if (this.mode !== 'solo' && this.mode !== 'coop') return;
      if (!(this.waveBreak > 0)) return;
      const next = this.wave + 1;
      this.pushFeed('⏭ 웨이브 스킵 · 웨이브 ' + next + ' 바로 시작', 'wave');
      this.startWave(next);        /* waveBreak 0 · 찬성 초기화 · 손님 방송까지 같이 */
      this.updateSkipUI();
    }

    /* ⏭ 버튼·찬성 인원 표시 (솔로·협동 공통) */
    updateSkipUI() {
      const wrap = $('waveSkipWrap'), btn = $('btnWaveSkip'), vote = $('waveSkipVote');
      if (!wrap || !btn) return;
      const show = this.canSkipWave();
      wrap.classList.toggle('hidden', !show);
      if (!show) { btn.classList.remove('on'); if (vote) vote.classList.add('hidden'); return; }
      if (this.mode === 'coop' && this.inRoom()) {
        const total = Math.max(1, this.skipTotal || this.skipVoterIds().length || 1);
        const view = this.netRole === 'host' ? [...this.skipVotes] : (this.skipVotesView || []);
        const mineOn = this.netRole === 'host' ? this.skipVotes.has('H') : !!this.skipMine;
        let n = view.length;
        /* 손님 — 방장의 집계가 돌아오기 전에도 내 표는 바로 보이게 */
        if (this.netRole === 'client' && this.skipMine && this.myId && !view.includes(this.myId)) n += 1;
        btn.textContent = mineOn ? '✅ 찬성함' : '⏭ 스킵 찬성';
        btn.classList.toggle('on', mineOn);
        if (vote) {
          vote.classList.remove('hidden');
          vote.textContent = '찬성 ' + Math.min(n, total) + '/' + total;
        }
      } else {
        btn.textContent = '⏭ 웨이브 스킵';
        btn.classList.remove('on');
        if (vote) vote.classList.add('hidden');
      }
    }

    /* 협동 웨이브 시작 안내 — 호스트가 하는 것과 같은 배너·피드·TTS 를 손님도 */
    waveAnnounce(n) {
      const isBoss = n > 0 && n % 10 === 0;
      const txt = isBoss ? ('⚠ 웨이브 ' + n + ' · 보스 등장!') : ('웨이브 ' + n + ' 시작');
      this.pushFeed(txt, 'wave');
      this.showWaveBanner(txt);
      this.sayWave(isBoss ? (n + '웨이브, 보스 등장') : ('웨이브 ' + n + ' 시작'));
      if (isBoss) this.audio.wave();
    }

    /* ============================================================
       ⚔️ 팀 데스매치 — 레드 / 블루
       · 방장이 개인전 ↔ 팀전을 바꾸고, 각자 자기 팀을 고른다
       · 팀전에서는 새로 들어온 사람이 인원이 적은 팀으로 자동 배정된다
       ============================================================ */
    isTeamDm() { return this.mode === 'dm' && !!this.dmTeamMode; }
    teamOf(id) {
      const p = this.players.get(id);
      const t = p && p.tm;
      return (t === 'red' || t === 'blue') ? t : null;
    }
    myTeamId() { return this.teamOf(this.myId); }
    teamName(t) { return t === 'red' ? '레드' : t === 'blue' ? '블루' : ''; }
    teamColor(t) { return t === 'red' ? '#ff5a5a' : '#5fc8ff'; }
    /* 킬 피드·목록에 붙는 팀 점 (HTML) */
    teamTagHtml(id) {
      const t = this.teamOf(id);
      return t ? '<i class="tm-dot ' + t + '"></i>' : '';
    }
    /* 호스트: 지금 인원이 적은 팀 (같으면 레드) */
    pickOpenTeam() {
      let red = 0, blue = 0;
      for (const p of this.players.values()) {
        if (p.tm === 'red') red++;
        else if (p.tm === 'blue') blue++;
      }
      return red <= blue ? 'red' : 'blue';
    }
    /* 호스트: 팀이 비어 있는 사람을 인원이 적은 팀으로 채운다 */
    balanceTeams() {
      if (!this.dmTeamMode) return;
      for (const [id, p] of this.players) {
        if (!p || p.tm === 'red' || p.tm === 'blue') continue;
        p.tm = this.pickOpenTeam();
      }
    }
    /* ⚔️ 방장: 개인전 ↔ 팀전 */
    setDmTeamMode(on) {
      if (this.lobbyMode !== 'dm' && this.mode !== 'dm') return;
      if (this.netRole !== 'host') { this.toast('방장만 개인전·팀전을 바꿀 수 있어요', 2200); return; }
      this.dmTeamMode = !!on;
      if (this.dmTeamMode) this.balanceTeams();
      else for (const p of this.players.values()) p.tm = null;
      this.audio.ui();
      this.broadcastLobby();
      this.updateLobbyList();
      this.syncLobbyPlayers();
      this.syncLobbyRoom();
      this.syncLobbyTeamUI();
      this.toast(this.dmTeamMode ? '⚔ 팀전 — 레드 vs 블루 (아군끼리는 피해 없음)' : '⚔ 개인전 — 모두가 서로 사격', 2400);
    }
    /* 내 팀 고르기 — 방장이면 바로, 손님이면 방장에게 부탁 */
    pickTeam(t) {
      if (t !== 'red' && t !== 'blue') return;
      if (this.lobbyMode !== 'dm' && this.mode !== 'dm') return;
      if (!this.netRole) { this.toast('방에 들어가야 팀을 고를 수 있어요', 2000); return; }
      if (!this.dmTeamMode) { this.toast('방장이 팀전으로 바꾸면 팀을 고를 수 있어요', 2200); return; }
      if (this.state !== 'lobby') { this.toast('경기 중에는 팀을 바꿀 수 없어요 · 다음 판 전에 골라 주세요', 2400); return; }
      this.audio.ui();
      if (this.netRole === 'host') this.setTeamById(this.myId, t);
      else { this.net.send({ t: 'team', tm: t }); this.toast(this.teamName(t) + ' 팀으로 바꿨어요', 1600); }
    }
    /* ⚔️ 호스트: 팀 지정 → 모두에게 바로 알린다 */
    setTeamById(id, t) {
      if (t !== 'red' && t !== 'blue') return;
      if (this.state !== 'lobby') return;   /* 팀은 대기실에서만 바꾼다 */
      const p = this.players.get(id);
      if (!p) return;
      p.tm = t;
      this.broadcastLobby();
      this.updateLobbyList();
      this.syncLobbyPlayers();
      this.syncLobbyTeamUI();
    }

    /* ============================================================
       ⚔️ 데스매치 — 시작 지점은 서로 반대편, 준비 시간 5초
       ============================================================ */
    /* 지도 스폰 지점 중 서로 가장 멀리 떨어지는 자리들을 플레이어 수만큼 고른다 */
    dmSpawnPoints(n) {
      const src = ((this.world && this.world.spawns) || []).filter(s => s && this.world.pointFree(s.x, s.z, 0.85));
      if (!src.length) return [{ x: 0, y: 0, z: 20, yaw: Math.PI }];
      const start = (this.world && this.world.start) || src[0];
      const chosen = [start];
      while (chosen.length < Math.max(1, n) && chosen.length < src.length) {
        let pick = null, pickD = -1;
        for (const s of src) {
          if (chosen.includes(s)) continue;
          let d = Infinity;
          for (const c of chosen) d = Math.min(d, Math.hypot(s.x - c.x, s.z - c.z));
          if (d > pickD) { pickD = d; pick = s; }
        }
        if (!pick || pickD < 6) break;   /* 너무 가까운 자리면 억지로 채우지 않는다 */
        chosen.push(pick);
      }
      return chosen;
    }

    /* 방장: 플레이어마다 시작 지점을 정해 둔다.
       · 팀전 — 레드 팀은 한쪽 끝, 블루 팀은 가장 먼 반대편 끝에 모여 서로 마주 본다
       · 개인전 — 예전처럼 서로 가장 먼 자리들을 골라 흩어 놓는다 */
    prepareDmSpawns() {
      if (!this.world) return null;
      if (this.dmTeamMode) this.balanceTeams();
      const ids = [...this.players.keys()];
      const map = {};
      if (this.dmTeamMode) {
        const src = this.dmSpawnPool();
        const anchors = this.dmTeamAnchors(src);
        const used = new Set();
        const place = (list, mine, foe) => {
          list.forEach((id) => {
            const s = this.dmSpawnNear(src, mine, used, foe) || this.dmSpawnNear(src, mine, used, null) || mine;
            used.add(s);
            map[id] = {
              x: s.x, y: (s.y || 0) + 0.02, z: s.z,
              a: Math.atan2(s.x - foe.x, s.z - foe.z),   /* 상대 진영을 바라본다 (정면 = -Z) */
              tm: this.teamOf(id)
            };
          });
        };
        place(ids.filter(id => this.teamOf(id) === 'red'), anchors.red, anchors.blue);
        place(ids.filter(id => this.teamOf(id) === 'blue'), anchors.blue, anchors.red);
        /* 팀이 없는 사람(이론상 없음)은 남는 자리로 */
        for (const id of ids) {
          if (map[id]) continue;
          const s = this.dmSpawnNear(src, anchors.red, used, anchors.blue) || this.dmSpawnNear(src, anchors.red, used, null) || anchors.red;
          used.add(s);
          map[id] = { x: s.x, y: (s.y || 0) + 0.02, z: s.z, a: Math.atan2(s.x - anchors.blue.x, s.z - anchors.blue.z), tm: null };
        }
        this.dmSpawnMap = map;
        return ids.map(id => Object.assign({ i: id }, map[id]));
      }
      const pts = this.dmSpawnPoints(Math.max(1, ids.length));
      ids.forEach((id, i) => {
        const s = pts[i % pts.length] || (this.world.start || { x: 0, y: 0, z: 20 });
        /* 가운데(0,0) 쪽을 바라보게 — 2명이면 사실상 서로 마주 본다 */
        const a = Math.atan2(s.x - 0, s.z - 0);
        map[id] = { x: s.x, y: (s.y || 0) + 0.02, z: s.z, a, tm: null };
      });
      this.dmSpawnMap = map;
      return ids.map(id => Object.assign({ i: id }, map[id]));
    }

    /* 지도에서 쓸 수 있는 시작 지점들 */
    dmSpawnPool() {
      const src = ((this.world && this.world.spawns) || []).filter(s => s && this.world.pointFree(s.x, s.z, 0.85));
      return src.length ? src.slice() : [{ x: 0, y: 0, z: 20 }];
    }
    /* 두 팀 진영 — 레드 = 기본 시작 지점, 블루 = 거기서 가장 먼 지점 */
    dmTeamAnchors(src) {
      const red = (this.world && this.world.start) || src[0] || { x: 0, y: 0, z: 20 };
      let blue = red, bd = -1;
      for (const s of src) {
        const d = Math.hypot(s.x - red.x, s.z - red.z);
        if (d > bd) { bd = d; blue = s; }
      }
      return { red, blue };
    }
    /* 그 팀 진영에 가장 가까운, 아직 안 쓴 시작 지점
       (foe 를 주면 상대 진영 절반으로 넘어간 자리는 비워 둔다) */
    dmSpawnNear(src, anchor, used, foe) {
      const foeDist = foe ? Math.hypot(anchor.x - foe.x, anchor.z - foe.z) : 0;
      let best = null, bd = Infinity;
      for (const s of src) {
        if (used.has(s)) continue;
        if (foe && Math.hypot(s.x - foe.x, s.z - foe.z) < foeDist * 0.5) continue;
        const d = Math.hypot(s.x - anchor.x, s.z - anchor.z);
        if (d < bd) { bd = d; best = s; }
      }
      return best;
    }

    /* 내 시작 지점으로 자리를 잡고 그쪽을 바라본다 (반대편 스폰) */
    applyDmSpawn() {
      const map = this.dmSpawnMap || this.pendingDmSpawns;
      if (!map) return false;
      const list = Array.isArray(map) ? map : Object.keys(map).map(i => Object.assign({ i }, map[i]));
      const mine = list.find(s => s && s.i === this.myId);
      if (!mine) return false;
      if (mine.tm === 'red' || mine.tm === 'blue') {
        const p = this.players.get(this.myId);
        if (p) p.tm = mine.tm;
      }
      this.P.pos.set(mine.x, mine.y, mine.z);
      this.P.vel.set(0, 0, 0);
      this.P.yaw = mine.a || 0;
      this.P.pitch = 0;
      this.P.onGround = true;
      this.P.webBindT = 0;
      this.endWebSwing();
      return true;
    }

    /* 준비 시간동안 이동·사격을 막는다 */
    dmPrepBlocking() {
      return this.mode === 'dm' && this.dmPrep > 0 && this.state === 'playing';
    }

    updateDmPrep(dt) {
      if (this.mode !== 'dm') { if (this.dmPrep) { this.dmPrep = 0; this.renderDmPrepUI(); } return; }
      if (this.isAuthority && this.dmPrep > 0) {
        this.dmPrep = Math.max(0, this.dmPrep - dt);
        if (this.dmPrep === 0) {
          this.pushFeed('⚔ 전투 시작!', 'wave');
          this.showWaveBanner('전투 시작!');
          this.audio.wave();
        }
      }
      this.renderDmPrepUI();
    }

    renderDmPrepUI() {
      const box = $('dmPrep'), num = $('dmPrepNum');
      if (!box) return;
      const on = this.mode === 'dm' && this.dmPrep > 0 && this.state === 'playing';
      box.classList.toggle('hidden', !on);
      if (on && num) num.textContent = Math.max(1, Math.ceil(this.dmPrep));
    }

    /* 보스 체력 배율 — 웨이브 20·30… 으로 갈수록, 협동 인원이 많을수록 두둑해진다 */
    bossHpMul() {
      const waveMul = 1 + Math.max(0, Math.floor((this.wave || 1) / 10) - 1) * 0.45;
      const coopMul = this.mode === 'coop' ? 1 + Math.max(0, this.players.size - 1) * 0.6 : 1;
      return waveMul * coopMul;
    }

    spawnEnemy(isBoss) {
      const s = this.world.randomSpawn(16, this.P.pos);
      const pos = V3(s.x + U.rand(-1.5, 1.5), s.y + 0.02, s.z + U.rand(-1.5, 1.5));
      this.makeEnemy(pos, isBoss);
    }

    /* 플레이어 앞쪽 가까운 곳에 적을 세운다 (데브 소환용) */
    spawnEnemyNear(minD, maxD) {
      const P = this.P;
      for (let i = 0; i < 18; i++) {
        const a = P.yaw + U.rand(-1.0, 1.0) + (Math.random() < 0.25 ? Math.PI : 0);
        const d = U.rand(minD || 7, maxD || 12);
        const x = P.pos.x - Math.sin(a) * d;
        const z = P.pos.z - Math.cos(a) * d;
        if (!this.world.pointFree(x, z, 0.7)) continue;
        const bd = this.world.bounds;
        if (bd && (x < bd.x0 + 3 || x > bd.x1 - 3 || z < bd.z0 + 3 || z > bd.z1 - 3)) continue;
        const y = this.surfaceBelow(x, P.pos.y + 2.5, z);
        return this.makeEnemy(V3(x, y + 0.02, z), false);
      }
      const s = this.world.randomSpawn(minD || 7, P.pos);
      return this.makeEnemy(V3(s.x, s.y + 0.02, s.z), false);
    }

    /* 그 지점 아래에서 가장 높은 바닥면 */
    /* 그 지점 아래에서 가장 높은 바닥면 — 맵의 눈에 보이는 바닥(도로·보도·광장)
       높이도 함께 본다. 안양역처럼 도로·인도 판을 y=0 위에 덧그린 맵에서
       탄피·탄장이 바닥을 뚫고 내려가지 않게 하기 위함 */
    surfaceBelow(x, y, z) {
      let top = 0.02;
      if (this.world && this.world.groundHeightAt) {
        const gy = this.world.groundHeightAt(x, z);
        if (gy > top && gy <= y + 0.05) top = gy;
      }
      const cs = this.world.colliders;
      for (let i = 0; i < cs.length; i++) {
        const c = cs[i];
        if (x > c.minX && x < c.maxX && z > c.minZ && z < c.maxZ && c.maxY <= y + 0.05 && c.maxY > top) top = c.maxY;
      }
      return top;
    }

    makeEnemy(pos, isBoss) {
      const id = 'e' + (this.enemySeq++);
      const boss = !!isBoss;
      const sol = new LSF.Soldier(boss ? 'boss' : 'red');
      sol.baseY = pos.y;
      sol.group.position.copy(pos);
      if (boss) {
        sol.group.scale.setScalar(1.85);
        try { sol.setTag('BOSS'); } catch (e) { console.warn('boss tag', e); }
      }
      this.scene.add(sol.group);
      const maxHp = boss ? Math.round(3000 * this.bossHpMul()) : ENEMY_HP;
      const e = {
        id, s: sol, pos: pos.clone(), yaw: 0, hp: maxHp, maxHp, boss, alive: true,
        fireT: U.rand(0.7, 1.8), strafe: U.rand(-1, 1), phase: U.rand(0, 9),
        deadT: 0, speed: boss ? 3.4 : U.rand(2.6, 3.5), lastSeen: 0,
        /* ❄️ 스노우볼 상태 — slowT(느려짐 남은 초) · frozenT(얼음 남은 초) · snowHits(맞은 수) */
        slowT: 0, frozenT: 0, snowHits: 0, frost: null
      };
      /* 얼었을 때 몸을 덮는 반투명 얼음 결정 */
      this.attachEnemyFrost(e);
      this.enemies.set(id, e);
      return e;
    }

    /* ============================================================
       NETWORK EVENTS
       ============================================================ */
    onNetData(from, msg) {
      if (!msg || !msg.t) return;
      if (this.netRole === 'host') this.hostData(from, msg);
      else this.clientData(from, msg);
    }

    hostData(from, msg) {
      switch (msg.t) {
        case 'hello': {
          const name = (msg.n || '플레이어').toString().slice(0, 12);
          const sk = this.charSkinCode(msg.sk);
          /* ⚔️ 팀전이면 새로 온 사람은 인원이 적은 팀으로 */
          const tm = this.dmTeamMode ? this.pickOpenTeam() : null;
          this.players.set(from, { name, hp: MAXHP, kills: 0, deaths: 0, dead: false, sk, tm });
          this.net.sendTo(from, {
            t: 'welcome', i: from, m: this.mode, mapId: this.mapId, tt: this.dmTeamMode ? 1 : 0,
            p: [...this.players.entries()].map(([i, p]) => ({ i, n: p.name, sk: p.sk || 'default', tm: p.tm === 'red' || p.tm === 'blue' ? p.tm : null }))
          });
          if (this.state === 'playing') {
            /* 경기 중에 들어온 사람도 팀전·시작 지점을 그대로 받는다 */
            const spNow = (this.mode === 'dm' && this.dmSpawnMap)
              ? Object.keys(this.dmSpawnMap).map(i => Object.assign({ i }, this.dmSpawnMap[i])) : null;
            this.net.sendTo(from, { t: 'go', m: this.mode, mapId: this.mapId, tt: this.dmTeamMode ? 1 : 0, sp: spNow || undefined });
            this.toast(name + ' 님이 들어왔어요' + (tm ? ' · ' + this.teamName(tm) + ' 팀' : ''));
          }
          /* ⏭ 웨이브 준비 중에 들어온 사람도 지금 찬성 현황을 본다 */
          if (this.state === 'playing' && this.mode === 'coop' && this.waveBreak > 0) {
            try { this.net.sendTo(from, { t: 'skipv', v: [...this.skipVotes], n: this.skipVoterIds().length, r: 0 }); } catch (e) {}
            this.syncSkipVotes();
          }
          this.updateLobbyList();
          this.broadcastLobby();
          break;
        }
        case 'p': {
          const p = this.players.get(from);
          if (!p) return;
          this.remoteState[from] = msg;
          const sk = this.charSkinCode(msg.sk);
          if (p.sk !== sk) p.sk = sk;
          if (this.state === 'playing') {
            if (this.mode === 'coop' && msg.dd && !p.dead) {
              p.dead = true; p.hp = 0; p.deaths++;
              this.checkCoopWipe();
            }
            this.applyRemoteState(from, msg.x, msg.y, msg.z, msg.a, msg.p, msg.c, msg.dd, p.hp, msg.l, msg.w, sk);
          }
          break;
        }
        case 'fire': {
          const r = this.remotes.get(from);
          if (r && !r.dead) r.s.muzzle();
          if (msg.a && msg.b) {
            const a = V3(msg.a[0], msg.a[1], msg.a[2]), b = V3(msg.b[0], msg.b[1], msg.b[2]);
            if (msg.k === 1) { this.spawnSnowballShot(a, b); this.audio.enemySnowShot(); }
            else if (msg.k === 3) { this.spawnWebStrand(a, b, { life: 0.4, stick: true }); this.audio.webSwing(); }
            else if (msg.k === 2) {
              /* 🎯 저격총 — 굵고 밝은 궤적 */
              this.spawnTracer(a, b, 0xfff2cc);
              this.spawnBulletStreak(a, b, 0xffe6a8, { trail: 2.6, speed: 150, width: 1.9 });
            } else {
              this.spawnTracer(a, b, 0xffb060);
              this.spawnBulletStreak(a, b, 0xffb060, { trail: 1.5, speed: 90 });
            }
          }
          this.net.broadcast({ t: 'fire', i: from, k: msg.k, a: msg.a, b: msg.b });
          break;
        }
        case 'frz': {
          const en = this.enemies.get(msg.i);
          if (en) this.setEnemyFrozen(en, Number(msg.f) || 0);
          break;
        }
        case 'ehit': {
          if (this.mode === 'dm' || !this.isAuthority) break;
          const e = this.enemies.get(msg.i);
          if (!e || !e.alive) break;
          const wd = (msg.w && WEAPONS[msg.w]) ? WEAPONS[msg.w] : WEAPONS.m4a1;
          const part = msg.part === 'head' ? 'head' : (msg.part === 'limb' ? 'limb' : 'body');
          this.damageEnemy(e, part, from, wd[part], msg.w === 'snowball');
          /* 🕷️ 웹 슈터로 맞히면 방장도 거미줄 속박을 걸고 모두에게 알린다 */
          if (msg.w === 'webshooter') this.bindEnemy(e, (wd.bind || 2.6));
          break;
        }
        case 'dmg': {
          /* ⚔️ 데스매치 · ❄️ 눈싸움 — 손님이 쏘아 맞힌 상대 플레이어의 피해 (예전에는
             데스매치에서만 받아서 눈싸움에서는 맞아도 내 피가 닳지 않았다) */
          if (this.mode !== 'dm' && this.mode !== 'sb') break;
          if (!msg.i || msg.i === from) break;      /* 내 총에 내가 맞는 건 막는다 */
          const tgt = this.players.get(msg.i);
          if (!tgt || tgt.dead) break;
          /* ⚔️ 팀전 — 아군 오사는 방장 판정에서도 막는다 */
          if (this.mode === 'dm' && this.dmTeamMode) {
            const a = this.teamOf(from), b = this.teamOf(msg.i);
            if (a && b && a === b) break;
          }
          this.damagePlayer(msg.i, msg.k ? 999 : clamp(Number(msg.d) || 0, 0, 100), from);
          break;
        }
        case 'team': {
          /* ⚔️ 팀전 — 손님이 고른 팀 */
          if (this.mode !== 'dm' || !this.dmTeamMode) break;
          this.setTeamById(from, msg.tm);
          break;
        }
        case 'respawn': {
          if (this.mode !== 'dm' && this.mode !== 'sb') break;
          this.respawnPlayer(from);
          break;
        }
        case 'bhit': {
          if (!this.isAuthority || !this.world) break;
          const b = this.world.barrels[msg.i];
          if (!b || !b.live) break;
          this.damageBarrel(b, clamp(Math.round(Number(msg.d) || 1), 1, 3), from);
          break;
        }
        case 'web': {
          /* 🕷️ 손님이 쏜 거미줄 — 방장이 피해·속박을 판정하고 모두에게 알린다 */
          if (this.mode !== 'dm' && this.mode !== 'sb') break;
          if (!msg.i || msg.i === from) break;
          if (this.mode === 'dm' && this.dmTeamMode) {
            const a = this.teamOf(from), b = this.teamOf(msg.i);
            if (a && b && a === b) break;      /* 팀전 아군 오사 방지 */
          }
          const tgt = this.players.get(msg.i);
          if (!tgt || tgt.dead) break;
          const sec = Math.max(0.4, Math.min(5, Number(msg.dur) || 2.6));
          if (msg.d) this.damagePlayer(msg.i, clamp(Number(msg.d) || 0, 0, 100), from);
          this.applyWebBind(msg.i, sec);
          this.net.broadcast({ t: 'web', i: msg.i, dur: sec });
          break;
        }
        case 'swing': {
          /* 🕸️ 손님이 거미줄로 날아간다 — 줄기만 보여 준다 */
          if (msg.a && msg.b) this.spawnWebStrand(V3(msg.a[0], msg.a[1] + 1.5, msg.a[2]), V3(msg.b[0], msg.b[1], msg.b[2]), { life: 0.7, stick: true });
          this.net.broadcast(msg);
          break;
        }
        case 'skin': {
          /* 친구가 산타 복장으로 갈아입었다 — 로비 캐릭터도 같이 바꾼다 */
          const p = this.players.get(from);
          if (p) p.sk = this.charSkinCode(msg.sk);
          this.broadcastLobby();
          this.syncLobbyPlayers();
          break;
        }
        case 'chat': {
          /* 💬 방 채팅 — 방장이 보낸 사람 이름을 붙여 모두에게 다시 뿌린다 */
          const nm = (msg.n || (this.players.get(from) || {}).name || '플레이어').toString().slice(0, 12);
          const tx = String(msg.x || '').slice(0, 120).replace(/[\r\n]+/g, ' ').trim();
          if (!tx) break;
          this.chatShow(nm, tx, false);
          this.net.broadcast({ t: 'chat', n: nm, x: tx, i: from });
          break;
        }
        case 'revive': this.hostRevive(from, msg.i); break;
        case 'skip': {
          /* ⏭ 협동 웨이브 스킵 — 손님의 찬성/취소 표 */
          if (this.mode !== 'coop') break;
          if (!this.players.has(from)) break;
          if (this.waveBreak > 0) {
            if (msg.on) this.skipVotes.add(from); else this.skipVotes.delete(from);
          }
          this.syncSkipVotes();
          break;
        }
        case 'nuke': {
          /* 손님이 요청한 핵폭탄 — 방장이 판정하고 모두에게 방송 */
          if (this.mode !== 'sandbox') break;
          const x = clamp(Number(msg.x) || 0, -1e4, 1e4);
          const z = clamp(Number(msg.z) || 0, -1e4, 1e4);
          const gy = this.world && this.world.groundHeightAt ? this.world.groundHeightAt(x, z) : 0;
          this.launchNuke(V3(x, gy, z), { authority: true, broadcast: true, byId: from });
          break;
        }
      }
    }

    clientData(from, msg) {
      switch (msg.t) {
        case 'welcome':
          clearInterval(this._helloT);
          this.myId = msg.i;
          this.mode = msg.m || 'coop';
          this.dmTeamMode = !!msg.tt && this.mode === 'dm';
          if (msg.mapId && LSF.World.isMap(msg.mapId)) {
            this.pendingMapId = msg.mapId;
            this.loadMap(msg.mapId, false);
          }
          this.players.clear();
          (msg.p || []).forEach(p => this.players.set(p.i, { name: p.n, hp: MAXHP, kills: 0, deaths: 0, dead: false, sk: p.sk || 'default', tm: p.tm === 'red' || p.tm === 'blue' ? p.tm : null }));
          if (!this.players.has(this.myId)) this.players.set(this.myId, { name: this.P.name, hp: MAXHP, kills: 0, deaths: 0, dead: false, sk: this.charSkinId(), tm: null });
          $('lobbyMode').textContent = this.modeLabel();
          this.updateLobbyList();
          this.syncLobbyTeamUI();
          break;
        case 'lobby':
          this.mode = msg.m || this.mode;
          this.dmTeamMode = !!msg.tt && this.mode === 'dm';
          if (msg.mapId && LSF.World.isMap(msg.mapId)) {
            this.pendingMapId = msg.mapId;
            this.loadMap(msg.mapId, false);
          }
          this.players.clear();
          (msg.p || []).forEach(p => this.players.set(p.i, { name: p.n, hp: MAXHP, kills: 0, deaths: 0, dead: false, sk: p.sk || 'default', tm: p.tm === 'red' || p.tm === 'blue' ? p.tm : null }));
          if ($('lobbyMode')) $('lobbyMode').textContent = this.modeLabel();
          this.updateLobbyList();
          this.syncLobbyPlayers();
          this.syncLobbyTeamUI();
          break;
        case 'go':
          this.mode = msg.m || this.mode;
          this.dmTeamMode = !!msg.tt && this.mode === 'dm';
          if (msg.mapId && LSF.World.isMap(msg.mapId)) this.loadMap(msg.mapId, false);
          /* ⚔️ 데스매치 — 방장이 정한 시작 지점 (팀별 진영 포함) */
          this.pendingDmSpawns = Array.isArray(msg.sp) ? msg.sp : null;
          if (this.pendingDmSpawns) {
            this.pendingDmSpawns.forEach(s => {
              const p = s && this.players.get(s.i);
              if (p && (s.tm === 'red' || s.tm === 'blue')) p.tm = s.tm;
            });
          }
          this.hideScreens();
          this.beginMatch(false);
          break;
        case 'skipv': {
          /* ⏭ 협동 웨이브 스킵 찬성 현황 (방장 → 모두) */
          this.skipVotesView = Array.isArray(msg.v) ? msg.v.filter(x => typeof x === 'string').slice(0, 8) : [];
          this.skipTotal = Math.max(1, Number(msg.n) || 1);
          if (msg.r) this.skipMine = false;
          else if (this.myId && this.skipVotesView.includes(this.myId)) this.skipMine = true;
          this.updateSkipUI();
          break;
        }
        case 'snap':
          this.applySnapshot(msg);
          break;
        case 'cash':
          /* 💵 협동 — 방장이 보낸 인게임 재화 */
          this.addCash(Number(msg.n) || 0);
          break;
        case 'chat': {
          /* 내가 보낸 채팅이 방장을 거쳐 되돌아오면 두 번 보이지 않게 건너뛴다 */
          if (msg.i && msg.i === this.myId) break;
          const nm = (msg.n || '플레이어').toString().slice(0, 12);
          const tx = String(msg.x || '').slice(0, 120).replace(/[\r\n]+/g, ' ').trim();
          if (tx) this.chatShow(nm, tx, false);
          break;
        }
        case 'hp': {
          const p = this.players.get(msg.i);
          if (p) p.hp = msg.h;
          if (msg.i === this.myId) {
            const wasAlive = !this.P.dead;
            const before = this.P.hp;
            this.P.hp = msg.h;
            if (msg.h <= 0 && wasAlive) this.localDied();
            else if (msg.h > 0) {
              this.P.hp = msg.h;
              /* 💥 맞았을 때 화면 깜박임·흔들림 — 숫자만 줄고 맞은 느낌이 없던 문제 */
              if (msg.h < before - 0.5 && !this.P.dead) {
                this.audio.hurt();
                const base = this.hurtBase ? this.hurtBase() : 0;
                $('hurt').style.opacity = Math.min(0.92, base + 0.28 + Math.min(40, before - msg.h) / 40);
                clearTimeout(this._hurtT);
                this._hurtT = setTimeout(() => { $('hurt').style.opacity = this.hurtBase ? this.hurtBase() : 0; }, 200);
                if (this.settings.shake) this.shake = Math.min(0.4, this.shake + 0.14);
              }
              this.updateHP();
            }
          }
          break;
        }
        case 'dead':
          if (msg.i === this.myId) this.localDied();
          else {
            const r = this.remotes.get(msg.i);
            if (r) { r.dead = true; r.s.die(); }
            const p = this.players.get(msg.i); if (p) { p.dead = true; p.hp = 0; }
          }
          break;
        case 'spawn':
          if (msg.i === this.myId) {
            this.P.pos.set(msg.x, msg.y, msg.z);
            this.P.vel.set(0, 0, 0);
            this.P.dead = false; this.P.hp = MAXHP;
            this.P.yaw = msg.a !== undefined ? msg.a : this.P.yaw;
            this.P.eye = 1.65; this.camera.rotation.z = 0;
            this.P.crouch = false; this.P.prone = false; this.P.slide.t = 0; this.P.slideCd = 0;
            this.P.lean = 0; this.P.leanA = 0; this.leanTap = 0;
            this.syncStanceUI();
            clearTimeout(this._hurtT);
            $('hurt').style.opacity = 0;
            $('dmgdir').innerHTML = '';
            $('gl').classList.remove('dead-blur');
            const WR = this.wpn();
            this.P.ammo = WR.mag; this.P.reserve = this.startReserve(WR);
            this.updateHP(); this.updateAmmo();
            $('respawn').classList.add('hidden');
          } else {
            const r = this.remotes.get(msg.i);
            if (r) {
              r.pos.set(msg.x, msg.y, msg.z); r.target.copy(r.pos);
              r.dead = false; r.s.group.position.copy(r.pos); r.s.respawn(); r.s.setHP(MAXHP, MAXHP);
            }
          }
          break;
        case 'feed': this.pushFeed(msg.x || '', msg.k || ''); break;
        case 'reviveFail': this.toast('너무 멀어요 · 쓰러진 팀원 바로 옆에서 눌러 주세요', 2200); break;
        case 'over': if (this.state === 'playing' || this.state === 'paused') this.gameOver(); break;
        case 'score': this.updateScoreboard(msg.p || []); break;
        case 'left': {
          const r = this.remotes.get(msg.i);
          if (r) { this.scene.remove(r.s.group); this.remotes.delete(msg.i); }
          this.players.delete(msg.i);
          break;
        }
        case 'end': this.showOver(msg); break;
        case 'tracer': {
          const a = V3(msg.a[0], msg.a[1], msg.a[2]), b = V3(msg.b[0], msg.b[1], msg.b[2]);
          this.spawnTracer(a, b, msg.c);
          if (msg.k === 'b') this.spawnBulletStreak(a, b, msg.c, { trail: 1.8, speed: 82 });
          break;
        }
        case 'fire': {
          if (msg.i === this.myId) break;
          const r = this.remotes.get(msg.i);
          if (msg.k === 1) {
            if (r && !r.dead) this.audio.enemySnowShot();
          } else if (msg.k === 3) {
            if (r && !r.dead) this.audio.webShot();
          } else if (msg.k === 2) {
            if (r && !r.dead) { r.s.muzzle(); this.audio.awpShot(); }
          } else if (r && !r.dead) { r.s.muzzle(); this.audio.enemyShot(); }
          if (msg.a && msg.b) {
            const a = V3(msg.a[0], msg.a[1], msg.a[2]), b = V3(msg.b[0], msg.b[1], msg.b[2]);
            if (msg.k === 1) this.spawnSnowballShot(a, b);
            else if (msg.k === 3) this.spawnWebStrand(a, b, { life: 0.4, stick: true });
            else if (msg.k === 2) {
              this.spawnTracer(a, b, 0xfff2cc);
              this.spawnBulletStreak(a, b, 0xffe6a8, { trail: 2.6, speed: 150, width: 1.9 });
            } else {
              this.spawnTracer(a, b, 0xffb060);
              this.spawnBulletStreak(a, b, 0xffb060, { trail: 1.5, speed: 90 });
            }
          }
          break;
        }
        case 'web': {
          /* 🕷️ 거미줄 — 맞은 사람은 잠깐 묶이고, 모두의 화면에 흰 거미줄이 감긴다 */
          if (msg.e !== undefined) { if (this.enemies.has(msg.e)) this.bindEnemy(this.enemies.get(msg.e), msg.dur); break; }
          if (!msg.i) break;
          const sec = Math.max(0.4, Math.min(5, Number(msg.dur) || 2.6));
          this.applyWebBind(msg.i, sec);
          break;
        }
        case 'swing': {
          if (msg.a && msg.b) this.spawnWebStrand(V3(msg.a[0], msg.a[1] + 1.5, msg.a[2]), V3(msg.b[0], msg.b[1], msg.b[2]), { life: 0.7, stick: true });
          break;
        }
        case 'bhp': {
          if (!this.world) break;
          const b = this.world.barrels[msg.i];
          if (b && b.live) b.hp = Math.max(1, Number(msg.h) || 1);
          break;
        }
        case 'bexp': {
          const b = this.world && this.world.barrels[msg.i];
          if (b && b.live) {
            b.live = false; b.hp = 0;
            this.world.removeBarrel(b);
          }
          this.explosionFX(V3(Number(msg.x) || 0, Number(msg.y) || 0, Number(msg.z) || 0));
          break;
        }
        case 'nuke': {
          /* 방장이 방송한 핵폭탄 — 같은 연출만 재생 (판정은 방장이 끝냈다) */
          if (this.nukeActive) break;
          const x = Number(msg.x) || 0, z = Number(msg.z) || 0;
          const gy = this.world && this.world.groundHeightAt ? this.world.groundHeightAt(x, z) : 0;
          this.launchNuke(V3(x, gy, z), { authority: false });
          break;
        }
      }
    }

    ensureRemote(id, name, sk) {
      let r = this.remotes.get(id);
      if (r) return r;
      const p = this.players.get(id);
      const want = this.charSkinCode(sk || (p && p.sk));
      const sol = new LSF.Soldier('blue', want);
      /* ⚔️ 팀전 — 이름표를 팀 색(레드/블루)으로 */
      const tm = (this.mode === 'dm' && this.dmTeamMode) ? this.teamOf(id) : null;
      const tagCol = tm ? this.teamColor(tm) : '#5fc8ff';
      sol.setName(name || (p && p.name) || '플레이어', tagCol);
      this.scene.add(sol.group);
      r = {
        s: sol, pos: V3(0, 0, 0), target: V3(0, 0, 0), yaw: 0, tyaw: 0, pitch: 0, tagColor: tagCol,
        name: name || (p && p.name) || '플레이어', dead: false, crouch: false, prone: false, inited: false
      };
      this.remotes.set(id, r);
      return r;
    }

    applyRemoteState(id, x, y, z, a, p, c, dead, hp, lean, gun, sk) {
      const r = this.ensureRemote(id, undefined, sk);
      /* 상대가 무슨 총을 들었는지도 함께 맞춘다 (3인칭 모델) */
      if (gun && r.s.setGun && r.s.gunKind !== gun) r.s.setGun(gun);
      /* 🎅 상대 캐릭터 스킨도 함께 맞춘다 */
      if (sk && r.s.setSkin) {
        const want = this.charSkinCode(sk);
        if (r.s.skin !== want) r.s.setSkin(want);
      }
      r.target.set(x, y, z);
      /* 카메라 yaw는 정면이 -Z, Soldier 모델은 정면이 +Z — 180° 돌려서 몸 yaw로 바꾼다 */
      const bodyYaw = (Number(a) || 0) + Math.PI;
      if (!r.inited) {
        r.pos.set(x, y, z); r.s.group.position.copy(r.pos);
        r.yaw = bodyYaw; r.s.group.rotation.y = bodyYaw;
        r.inited = true;
      }
      r.tyaw = bodyYaw; r.pitch = p || 0;
      r.lean = Number(lean) || 0;
      const stance = typeof c === 'number' ? c : (c ? 1 : 0);
      r.crouch = stance === 1;
      r.prone = stance === 2;
      if (dead && !r.dead) { r.dead = true; r.s.die(); }
      if (!dead && r.dead) { r.dead = false; r.pos.copy(r.target); r.s.group.position.copy(r.pos); r.s.respawn(); }
      if (hp !== undefined) r.s.setHP(hp, MAXHP);
    }

    applySnapshot(msg) {
      if (msg.w !== undefined) {
        const prevWave = this.wave, prevBreak = this.waveBreak;
        this.wave = msg.w;
        this.score = msg.s || 0;
        /* 🌊 협동 준비 시간 — 호스트와 같은 "다음 N초" 카운트다운을 손님도 본다 */
        const wb = Math.max(0, Number(msg.wb) || 0);
        this.waveBreak = wb;
        if (wb > 0) {
          const sec = Math.max(1, Math.ceil(wb));
          $('waveNum').textContent = (msg.w === 0 ? '준비 ' : '다음 ') + sec + '초';
        } else {
          $('waveNum').textContent = msg.w;
        }
        $('enemyLeft').textContent = '적 ' + (msg.l || 0);
        if ($('scoreNum')) $('scoreNum').textContent = msg.s || 0;
        /* 🌊 웨이브 시작·준비 안내도 호스트와 똑같이 (배너 · 피드 · TTS) */
        if (this.mode === 'coop') {
          if (msg.w > prevWave) {
            this.skipMine = false;
            this.waveAnnounce(msg.w);
          } else if (prevBreak === 0 && wb > 0 && msg.w > 0) {
            /* 방금 웨이브를 끝냈다 — 호스트와 같은 클리어 안내 */
            this.pushFeed('웨이브 ' + msg.w + ' 클리어!', 'wave');
            this.showWaveBanner('웨이브 ' + msg.w + ' 클리어!');
          } else if (msg.w === 0 && prevBreak === 0 && wb > 0) {
            this.skipMine = false;
            this.showWaveBanner('전투 준비 ' + Math.max(1, Math.ceil(wb)) + '초');
          }
        }
        /* ⚔️ 데스매치 준비 시간 */
        if (msg.q !== undefined) {
          const q = Math.max(0, Number(msg.q) || 0);
          /* 준비가 끝나는 순간 — 호스트와 같이 '전투 시작!' 안내 */
          if (this.mode === 'dm' && this.dmPrep > 0 && q === 0) {
            this.pushFeed('⚔ 전투 시작!', 'wave');
            this.showWaveBanner('전투 시작!');
            this.audio.wave();
          }
          this.dmPrep = q;
        }
        if (this.mode === 'dm' || this.mode === 'sb') {
          if (msg.tr !== undefined || msg.tb !== undefined) {
            this.dmTeamScore = { red: Math.max(0, Number(msg.tr) || 0), blue: Math.max(0, Number(msg.tb) || 0) };
          }
          this.syncMatchHud();
        }
      }
      (msg.p || []).forEach(p => {
        let rec = this.players.get(p.i);
        if (!rec) { rec = { name: p.n || '플레이어', hp: MAXHP, kills: 0, deaths: 0, dead: false }; this.players.set(p.i, rec); }
        rec.name = p.n || rec.name;
        rec.kills = p.k ?? rec.kills;
        rec.deaths = p.d ?? rec.deaths;
        rec.hp = p.h ?? rec.hp;
        rec.dead = !!p.dd;
        if (p.sk) rec.sk = this.charSkinCode(p.sk);
        if (p.i === this.myId) {
          this.P.kills = rec.kills; this.P.deaths = rec.deaths;
          return;
        }
        this.applyRemoteState(p.i, p.x, p.y, p.z, p.a, p.p, p.c, !!p.dd, p.h ?? 100, p.l, p.w, p.sk);
      });
      if (msg.e) {
        const seen = new Set();
        msg.e.forEach(e => {
          seen.add(e.i);
          let en = this.enemies.get(e.i);
          if (!en) {
            const boss = !!e.b;
            const sol = new LSF.Soldier(boss ? 'boss' : 'red');
            sol.group.position.set(e.x, e.y, e.z);
            if (boss) { sol.group.scale.setScalar(1.85); try { sol.setTag('BOSS'); } catch (err) {} this.scene.add(sol.group); } else this.scene.add(sol.group);
            en = { id: e.i, s: sol, pos: V3(e.x, e.y, e.z), target: V3(e.x, e.y, e.z), yaw: e.a, hp: e.h, maxHp: e.m || (boss ? Math.round(3000 * this.bossHpMul()) : ENEMY_HP), boss, alive: !e.d, deadT: 0, strafe: 0, phase: U.rand(0, 9), slowT: 0, frozenT: 0, snowHits: 0, frost: null };
            this.attachEnemyFrost(en);
            this.enemies.set(e.i, en);
          }
          en.target.set(e.x, e.y, e.z);
          en.yaw = e.a;
          en.hp = e.h;
          if (e.d && en.alive) { en.alive = false; en.s.die(); en.deadT = 0; }
          if (e.f !== undefined) this.setEnemyFrozen(en, e.f || 0);
          en.s.setHP(e.h, en.maxHp || ENEMY_HP);
        });
        for (const [id, en] of this.enemies) {
          if (!seen.has(id)) { this.scene.remove(en.s.group); this.enemies.delete(id); }
        }
      }
      // remove remotes no longer present
      const ids = new Set((msg.p || []).map(p => p.i));
      for (const [id, r] of this.remotes) {
        if (!ids.has(id)) { this.scene.remove(r.s.group); this.remotes.delete(id); }
      }
    }

    onSnapshotTick(dt) {
      this.snapshotT -= dt;
      if (this.snapshotT > 0) return;
      this.snapshotT = 0.08;
      if (this.netRole === 'host' && this.net.ready) {
        const ps = [];
        const me = this.players.get('H');
        if (me) { me.hp = this.P.hp; me.kills = this.P.kills; me.deaths = this.P.deaths; me.dead = this.P.dead; }
        for (const [id, p] of this.players) {
          if (id === 'H') {
            ps.push({ i: 'H', n: this.P.name, x: r2(this.P.pos.x), y: r2(this.P.pos.y), z: r2(this.P.pos.z), a: r2(this.P.yaw), p: r2(this.P.pitch), c: this.stanceCode(), l: r2(this.P.leanA), h: this.P.hp, k: this.P.kills, d: this.P.deaths, dd: this.P.dead, w: this.weapon, sk: this.charSkinId() });
          } else {
            const st = (this.remoteState || {})[id];
            ps.push({ i: id, n: p.name, x: st ? r2(st.x) : 0, y: st ? r2(st.y) : 0, z: st ? r2(st.z) : 0, a: st ? r2(st.a) : 0, p: st ? r2(st.p) : 0, c: st && st.c ? Number(st.c) || 1 : 0, l: st ? r2(st.l || 0) : 0, h: p.hp, k: p.kills, d: p.deaths, dd: p.dead, w: st ? st.w : undefined, sk: p.sk || 'default' });
          }
        }
        const es = [];
        for (const e of this.enemies.values()) {
          es.push({ i: e.id, x: r2(e.pos.x), y: r2(e.pos.y), z: r2(e.pos.z), a: r2(e.yaw), h: e.hp, m: e.maxHp || 100, b: e.boss ? 1 : 0, d: e.alive ? 0 : 1, f: e.frozenT > 0 ? r2(e.frozenT) : 0 });
        }
        this.net.broadcast({
          t: 'snap', p: ps, e: es, w: this.wave, l: this.enemies.size + this.waveQueue.length,
          s: this.score,
          /* 🌊 다음 웨이브까지 남은 시간(손님 카운트다운) · ⚔️ 데스매치 준비 남은 시간 */
          wb: r2(Math.max(0, this.waveBreak || 0)), q: r2(Math.max(0, this.dmPrep || 0)),
          /* ⚔️ 팀전 — 레드·블루 합산 킬 */
          tr: this.dmTeamKills().red, tb: this.dmTeamKills().blue
        });
      } else if (this.netRole === 'client') {
        this.net.send({
          t: 'p', x: r2(this.P.pos.x), y: r2(this.P.pos.y), z: r2(this.P.pos.z),
          a: r2(this.P.yaw), p: r2(this.P.pitch), c: this.stanceCode(), l: r2(this.P.leanA), dd: this.P.dead,
          w: this.weapon, sk: this.charSkinId()
        });
      }
    }

    /* ============================================================
       DAMAGE / DEATH
       ============================================================ */
    damageEnemy(e, part, byId, amount, snowHit) {
      if (!e.alive) return;
      const dmg = amount !== undefined ? Math.max(1, Math.round(amount))
        : (part === 'head' ? WPN.head : part === 'limb' ? WPN.limb : WPN.body);
      e.hp -= dmg;
      e.s.setHP(Math.max(0, e.hp), e.maxHp || ENEMY_HP);
      e.s.muzzleFlash = 0;
      if (e.hp <= 0) {
        e.alive = false; e.deadT = 0;
        e.frozenT = 0; e.slowT = 0;
        if (e.frost) e.frost.visible = false;
        e.s.die();
        /* 💀 적이 죽는 비명 — 적 자리에서, 거리에 따라 작게 */
        this.deathScreamAt(e.pos);
        const killerId = byId || this.myId;
        this.score += 100 + (this.wave * 10);
        /* 코인은 아직 표시만 한다 — 처치·보스 처치 코인 지급 비활성 */
        if ($('scoreNum')) $('scoreNum').textContent = this.score;
        if (this.score > this.profile.bestScore) this.profile.bestScore = this.score;
        if (killerId === this.myId) {
          this.P.kills++;
          const meRec = this.players.get(this.myId); if (meRec) meRec.kills = this.P.kills;
          this.killsMe++;
          this.profile.totalKills++;
          this.saveSettings();
          this.showKillMark();
          this.audio.kill();
          /* 💵 인게임 재화 — 적 1킬 +5 */
          this.addCash(CASH_KILL);
          this.pushFeed('적 처치' + (part === 'head' ? ' · 헤드샷' : '') + ' · 💵 +' + CASH_KILL, 'kill');
        } else {
          const p = this.players.get(killerId);
          if (p) p.kills++;
          const who = this.players.get(killerId);
          if (this.netRole === 'host') this.pushFeed((who ? who.name : '플레이어') + ' ⟶ 적', 'kill');
          /* 협동 — 처치한 클라이언트에게도 같은 재화를 보내 준다 */
          if (this.netRole === 'host' && killerId) {
            try { this.net.sendTo(killerId, { t: 'cash', n: CASH_KILL }); } catch (e) {}
          }
        }
        if (this.netRole === 'host') {
          const who = this.players.get(killerId);
          this.net.broadcast({ t: 'feed', x: (who ? who.name : '플레이어') + ' ⟶ 적', k: 'kill' });
        }
        this.addEffect(this.bloodBurst(e.pos.clone().setY(e.pos.y + 1.2), 8));
      }
      /* ❄️ 스노우볼 명중 — 1발: 2.5초 동안 이동 50% · 3발 누적: 3초 완전 동결(빙결 틴트) */
      if (snowHit && e.alive) {
        e.slowT = 2.5;
        e.snowHits = (e.snowHits || 0) + 1;
        if (e.snowHits >= 3) {
          e.snowHits = 0;
          e.slowT = 3.0;
          e.frozenT = 3.0;
          if (e.frost) e.frost.visible = true;
          this.noteFrozen(e);
          this.pushFeed('❄️ 적이 얼었어요!', 'wave');
        }
      }
    }
    /* 동결된 적이 있으면 모두에게도 알려 준다 (얼음 틴트는 스냅샷의 f 값으로 따라온다) */
    noteFrozen(e) {
      if (this.netRole === 'host' && this.net.ready) {
        try { this.net.broadcast({ t: 'frz', i: e.id, f: 3.0 }); } catch (err) {}
      }
    }
    setEnemyFrozen(e, sec) {
      e.frozenT = Math.max(0, sec || 0);
      if (e.frost) e.frost.visible = e.frozenT > 0;
    }
    attachEnemyFrost(e) {
      if (!e || e.frost || !e.s || !e.s.group) return;
      const g = new THREE.Group();
      const iceMat = new THREE.MeshLambertMaterial({ color: 0xbfe6fb, transparent: true, opacity: 0.42, depthWrite: false });
      const edgeMat = new THREE.MeshBasicMaterial({ color: 0xe6f7ff, transparent: true, opacity: 0.5, depthWrite: false });
      /* 몸을 감싸는 다면체 얼음 결정 — 머리·몸통을 함께 얼린다 */
      const core = new THREE.Mesh(new THREE.IcosahedronGeometry(0.58, 0), iceMat);
      core.scale.set(1.0, 1.62, 0.82);
      core.position.y = 0.95;
      core.renderOrder = 2;
      g.add(core);
      const head = new THREE.Mesh(new THREE.IcosahedronGeometry(0.28, 0), iceMat);
      head.position.y = 1.62;
      head.renderOrder = 2;
      g.add(head);
      const rim = new THREE.Mesh(new THREE.IcosahedronGeometry(0.6, 0), edgeMat);
      rim.scale.set(1.02, 1.6, 0.84);
      rim.position.y = 0.95;
      rim.renderOrder = 3;
      g.add(rim);
      g.visible = false;
      e.s.group.add(g);
      e.frost = g;
    }

    damagePlayer(tid, dmg, byId) {
      /* ⚔️ 팀전 — 아군 오사 방지 (쏜 사람·맞은 사람이 같은 팀이면 피해 없음) */
      if (this.mode === 'dm' && this.dmTeamMode && byId && byId !== tid) {
        const a = this.teamOf(byId), b = this.teamOf(tid);
        if (a && b && a === b) return;
      }
      const tgt = this.players.get(tid);
      if (!tgt || tgt.dead) return;
      tgt.hp = Math.max(0, tgt.hp - dmg);
      if (this.netRole === 'host') this.net.broadcast({ t: 'hp', i: tid, h: tgt.hp });
      if (tid === this.myId) {
        this.P.hp = tgt.hp;
        this.updateHP();
        $('hurt').style.opacity = Math.min(0.85, 0.25 + dmg / 40);
        clearTimeout(this._hurtT);
        this._hurtT = setTimeout(() => { $('hurt').style.opacity = 0; }, 180);
        if (this.settings.shake) this.shake = Math.min(0.4, this.shake + 0.14);
        if (tgt.hp <= 0) this.localDied();
      }
      if (tgt.hp <= 0) this.playerDied(tid, byId);
    }

    playerDied(victimId, killerId) {
      const v = this.players.get(victimId);
      if (!v || v.dead) return;
      v.dead = true; v.hp = 0; v.deaths++;
      if (victimId === 'H') {
        this.profile.deaths = Math.max(0, Math.floor(Number(this.profile.deaths) || 0)) + 1;
        this.saveSettings();
      }
      if (killerId && killerId !== victimId) {
        const k = this.players.get(killerId);
        if (k) k.kills++;
      }
      this.net.broadcast({ t: 'dead', i: victimId });
      /* 💀 멀티에서 다른 플레이어가 죽을 때 — 그 자리에서 들리는 비명 */
      if (victimId !== 'H' && victimId !== this.myId && v.pos) this.deathScreamAt(v.pos);
      const kn = killerId === 'H' ? this.P.name : (this.players.get(killerId) || {}).name || '?';
      const vn = victimId === 'H' ? this.P.name : (v.name || '?');
      /* ⚔️ 팀전 — 킬 피드에도 레드·블루 색 점 */
      const feedLine = (this.mode === 'dm' && this.dmTeamMode && killerId && killerId !== victimId)
        ? this.teamTagHtml(killerId) + kn + ' ⟶ ' + this.teamTagHtml(victimId) + vn
        : kn + ' ⟶ ' + vn;
      this.net.broadcast({ t: 'feed', x: feedLine, k: 'kill' });
      if (this.netRole === 'host') this.pushFeed(feedLine, 'kill');
      if (killerId === 'H') {
        this.P.kills++;
        const kr = this.players.get('H'); if (kr) kr.kills = this.P.kills;
        this.audio.kill();
      }
      if (victimId === 'H') this.localDied();
      if (this.mode === 'coop' && this.isAuthority) this.checkCoopWipe();
      /* ⚔️ 팀전 — 25킬을 먼저 채운 팀이 이긴다 */
      if (this.mode === 'dm' && this.isAuthority) this.checkDmTeamWin();
    }

    /* ============================================================
       ⚔️ 팀 스코어보드 · 승리 판정
       ============================================================ */
    dmTeamKills() {
      let red = 0, blue = 0;
      for (const [, p] of this.players) {
        if (p.tm === 'red') red += p.kills || 0;
        else if (p.tm === 'blue') blue += p.kills || 0;
      }
      return { red, blue };
    }
    /* 방장은 지금 값, 손님은 방장이 보내 준 스냅샷 값 */
    dmTeamScoreNow() {
      if (this.isAuthority) return this.dmTeamKills();
      return this.dmTeamScore || { red: 0, blue: 0 };
    }
    /* 상단 스코어보드 — 팀전은 레드 vs 블루 합산 킬, 개인전은 예전 그대로 */
    syncMatchHud() {
      if (this.mode === 'dm' && this.dmTeamMode) {
        const s = this.dmTeamScoreNow();
        if ($('teamB')) $('teamB').textContent = s.blue;
        if ($('teamR')) $('teamR').textContent = s.red;
        if ($('matchGoal')) {
          const mine = this.myTeamId();
          $('matchGoal').textContent = (mine ? (mine === 'red' ? '🔴 레드' : '🔵 블루') : '팀전') + ' · ' + DM_TEAM_KILLS + '킬 선취';
        }
        return;
      }
      if (this.mode === 'dm' || this.mode === 'sb') {
        const mine = this.P.kills || 0;
        let best = 0;
        for (const [id, p] of this.players) if (id !== this.myId) best = Math.max(best, p.kills || 0);
        if ($('teamB')) $('teamB').textContent = mine;
        if ($('teamR')) $('teamR').textContent = best;
        if ($('matchGoal')) $('matchGoal').textContent = '25킬 선취';
      }
    }
    checkDmTeamWin() {
      if (this.mode !== 'dm' || !this.dmTeamMode || !this.isAuthority || this.dmWinner) return;
      const s = this.dmTeamKills();
      if (s.red < DM_TEAM_KILLS && s.blue < DM_TEAM_KILLS) return;
      this.endDmMatch(s.red >= DM_TEAM_KILLS ? 'red' : 'blue', s);
    }
    endDmMatch(win, score) {
      if (this.dmWinner) return;
      this.dmWinner = win;
      const s = score || this.dmTeamKills();
      this.dmTeamScore = { red: s.red || 0, blue: s.blue || 0 };
      if (this.netRole === 'host') {
        try { this.net.broadcast({ t: 'end', dm: 1, win, red: s.red || 0, blue: s.blue || 0 }); } catch (e) {}
      }
      this.showOver({ dm: 1, win, red: s.red || 0, blue: s.blue || 0, s: this.score });
    }

    checkCoopWipe() {
      if (this.mode !== 'coop' || !this.isAuthority) return;
      let alive = 0;
      for (const p of this.players.values()) if (!p.dead) alive++;
      if (alive === 0) {
        setTimeout(() => {
          if (this.state === 'playing' || this.state === 'paused') {
            this.net.broadcast({ t: 'over' });
            this.gameOver();
          }
        }, 2300);
      }
    }

    respawnPlayer(id) {
      const p = this.players.get(id);
      if (!p) return;
      let s, yaw;
      if (this.mode === 'dm' && this.dmTeamMode) {
        /* ⚔️ 팀전 — 죽어도 내 진영 쪽에서 다시 시작한다 (적진 한가운데에 서지 않게) */
        const pool = this.dmSpawnPool();
        const anchors = this.dmTeamAnchors(pool);
        const t = this.teamOf(id);
        const mine = t === 'blue' ? anchors.blue : anchors.red;
        const foe = t === 'blue' ? anchors.red : anchors.blue;
        s = this.dmSpawnNear(pool, mine, new Set(), foe) || this.dmSpawnNear(pool, mine, new Set(), null) || mine;
        yaw = Math.atan2(s.x - foe.x, s.z - foe.z);
      } else {
        s = this.world.randomSpawn(4, this.P.pos);
        yaw = Math.atan2(-(0 - s.x), -(0 - s.z));
      }
      p.dead = false; p.hp = MAXHP;
      this.net.broadcast({ t: 'spawn', i: id, x: s.x, y: s.y + 0.02, z: s.z, a: yaw });
      if (id === 'H') {
        this.P.pos.set(s.x, s.y + 0.02, s.z); this.P.vel.set(0, 0, 0);
        this.P.dead = false; this.P.hp = MAXHP; this.P.yaw = yaw;
        this.P.eye = 1.65; this.camera.rotation.z = 0;
        this.P.crouch = false; this.P.prone = false; this.P.slide.t = 0; this.P.slideCd = 0;
        this.P.lean = 0; this.P.leanA = 0; this.leanTap = 0;
        this.syncStanceUI();
        clearTimeout(this._hurtT);
        $('hurt').style.opacity = 0;
        $('dmgdir').innerHTML = '';
        $('gl').classList.remove('dead-blur');
        const WQ = this.wpn();
        this.P.ammo = WQ.mag; this.P.reserve = this.startReserve(WQ);
        $('respawn').classList.add('hidden');
      }
      this.net.broadcast({ t: 'hp', i: id, h: MAXHP });
    }

    /* ============================================================
       ✚ 협동 부활 — 쓰러진 팀원 옆에서 6초간 계속 눌러 살린다
       ============================================================ */
    deadPosOf(id) {
      if (id === this.myId) return { x: this.P.pos.x, y: this.P.pos.y, z: this.P.pos.z };
      const st = this.remoteState && this.remoteState[id];
      if (st) return { x: st.x, y: st.y, z: st.z };
      const r = this.remotes.get(id);
      if (r) return { x: r.pos.x, y: r.pos.y, z: r.pos.z };
      return null;
    }

    /* 내 근처에 쓰러진 팀원이 있는지 (가장 가까운 한 명) */
    nearestDowned() {
      let best = null, bd = REVIVE_RANGE;
      for (const [id, r] of this.remotes) {
        if (!r.dead) continue;
        const d = Math.hypot(r.pos.x - this.P.pos.x, r.pos.z - this.P.pos.z);
        if (d < bd) { bd = d; best = { id, r, d }; }
      }
      return best;
    }

    updateRevive(dt) {
      const box = $('reviveBox'), bar = $('rvBar'), btn = $('btnRevive');
      const can = this.mode === 'coop' && this.state === 'playing' && !this.P.dead;
      const tgt = can ? this.nearestDowned() : null;
      if (!tgt) {
        if (box) box.classList.add('hidden');
        if (btn) btn.classList.remove('holding');
        this.revive.id = null; this.revive.t = 0;
        this.reviveHolding = false;
        return;
      }
      if (box) box.classList.remove('hidden');
      if (this.revive.id !== tgt.id) { this.revive.id = tgt.id; this.revive.t = 0; }
      const nm = ((this.players.get(tgt.id) || {}).name) || tgt.r.name || '팀원';
      if ($('rvName')) $('rvName').textContent = nm + ' 살리기';
      if (this.reviveHolding) {
        this.revive.t = Math.min(REVIVE_TIME, this.revive.t + dt);
        if (btn) btn.classList.add('holding');
        if (this.revive.t >= REVIVE_TIME) {
          const id = tgt.id;
          this.revive.t = 0; this.revive.id = null; this.reviveHolding = false;
          if (btn) btn.classList.remove('holding');
          if (bar) bar.style.width = '0%';
          this.requestRevive(id);
          return;
        }
      } else {
        if (btn) btn.classList.remove('holding');
        this.revive.t = Math.max(0, this.revive.t - dt * 2.5);   // 놓으면 빠르게 초기화
      }
      if (bar) bar.style.width = ((this.revive.t / REVIVE_TIME) * 100).toFixed(1) + '%';
    }

    requestRevive(id) {
      if (this.netRole === 'host') { this.hostRevive(this.myId, id); return; }
      this.net.send({ t: 'revive', i: id });
    }

    /* 호스트 판정 — 요청자가 아직 살아 있고 쓰러진 팀원 가까이 있는지 확인 후 부활 */
    hostRevive(fromId, targetId) {
      if (this.mode !== 'coop') return;
      const target = this.players.get(targetId);
      if (!target || !target.dead) return;
      let fx = null, fz = null;
      if (fromId === this.myId) { fx = this.P.pos.x; fz = this.P.pos.z; }
      else {
        const st = this.remoteState[fromId];
        if (st) { fx = st.x; fz = st.z; }
      }
      if (fx === null) return;
      const dp = this.deadPosOf(targetId);
      if (!dp) return;
      if (Math.hypot(fx - dp.x, fz - dp.z) > REVIVE_RANGE + 1.0) {
        if (fromId !== this.myId) this.net.sendTo(fromId, { t: 'reviveFail' });
        return;
      }
      this.revivePlayer(targetId, REVIVE_HP);
    }

    revivePlayer(id, hp) {
      const p = this.players.get(id);
      if (!p || !p.dead) return;
      const dp = this.deadPosOf(id) || { x: this.P.pos.x, y: this.P.pos.y, z: this.P.pos.z };
      const wantHp = clamp(hp || REVIVE_HP, 1, MAXHP);
      p.dead = false; p.hp = wantHp;
      this.net.broadcast({ t: 'spawn', i: id, x: r2(dp.x), y: r2(dp.y + 0.02), z: r2(dp.z), a: 0 });
      this.net.broadcast({ t: 'hp', i: id, h: wantHp });
      if (id === this.myId) {
        this.P.pos.set(dp.x, dp.y + 0.02, dp.z);
        this.P.vel.set(0, 0, 0);
        this.P.dead = false; this.P.hp = wantHp;
        this.P.eye = 1.65; this.camera.rotation.z = 0;
        this.P.crouch = false; this.P.prone = false; this.P.slide.t = 0; this.P.slideCd = 0;
        this.P.lean = 0; this.P.leanA = 0; this.P.leanTap = 0;
        this.syncStanceUI();
        clearTimeout(this._hurtT);
        $('hurt').style.opacity = 0;
        $('dmgdir').innerHTML = '';
        $('gl').classList.remove('dead-blur');
        const WV = this.wpn();
        this.P.ammo = WV.mag; this.P.reserve = this.startReserve(WV);
        $('respawn').classList.add('hidden');
        this.updateHP(); this.updateAmmo();
      } else {
        const r = this.remotes.get(id);
        if (r) {
          r.dead = false;
          r.pos.set(dp.x, dp.y + 0.02, dp.z); r.target.copy(r.pos);
          r.s.group.position.copy(r.pos); r.s.group.rotation.x = 0;
          r.s.respawn(); r.s.setHP(wantHp, MAXHP);
        }
      }
      const nm = id === this.myId ? this.P.name : (p.name || '팀원');
      this.pushFeed('✚ ' + nm + ' 부활!', 'wave');
      if (this.netRole === 'host') this.net.broadcast({ t: 'feed', x: '✚ ' + nm + ' 부활!', k: 'wave' });
      this.audio.ui();
    }

    localDied() {
      if (this.P.dead) return;
      if (this.shopOpen) this.closeGameShop(true);
      this.P.dead = true;
      this.P.hp = 0;
      this.P.slide.t = 0;
      this.input.ads = false;
      $('btnAds').classList.remove('on');
      this.audio.hurt();
      this.audio.deathScream(0.62);          /* 💀 내가 죽을 때의 비명 */
      clearTimeout(this._hurtT);
      $('hurt').style.opacity = 0.92;
      $('gl').classList.add('dead-blur');
      this.showWaveBanner('사망', true);
      if (this.mode === 'solo') {
        setTimeout(() => { if (this.state === 'playing' || this.state === 'paused') this.gameOver(); }, 2300);
      } else if (this.mode === 'coop') {
        this.P.respawnT = 0;
        const pMe = this.players.get(this.myId);
        if (pMe) { pMe.dead = true; pMe.hp = 0; }
        $('respawn').classList.remove('hidden');
        $('respawnT').textContent = '대기';
        const sm = $('respawn').querySelector('small');
        if (sm) sm.textContent = '팀원이 6초 동안 살려줄 수 있어요';
        if (this.isAuthority) this.checkCoopWipe();
      } else {
        this.P.respawnT = 3.0;
        $('respawn').classList.remove('hidden');
        $('respawnT').textContent = '3.0';
        const sm = $('respawn').querySelector('small');
        if (sm) sm.textContent = '재배치까지';
      }
    }

    gameOver() {
      this.state = 'over';
      $('gl').classList.remove('dead-blur');
      $('hud').classList.add('hidden');
      $('touch').classList.add('hidden');
      if (document.pointerLockElement) { try { document.exitPointerLock(); } catch (e) {} }
      if ($('ovLbl1')) $('ovLbl1').textContent = '웨이브';
      if ($('ovLbl2')) $('ovLbl2').textContent = '처치';
      if ($('ovSub')) $('ovSub').textContent = '';
      $('ovWave').textContent = this.wave;
      if ($('ovScore')) $('ovScore').textContent = this.score;
      $('ovKills').textContent = this.killsMe;
      $('overTitle').textContent = '작전 종료';
      $('btnRestart').classList.remove('hidden');
      this.showScreen('over');
    }

    showOver(msg) {
      this.state = 'over';
      $('hud').classList.add('hidden');
      if (msg && msg.dm) {
        /* ⚔️ 팀 데스매치 종료 — 승리 팀과 레드·블루 합산 킬 */
        const win = msg.win;
        const red = Math.max(0, Math.round(Number(msg.red) || 0));
        const blue = Math.max(0, Math.round(Number(msg.blue) || 0));
        this.dmWinner = win;
        $('overTitle').textContent = (win === 'red' ? '🔴 레드 팀 승리!' : '🔵 블루 팀 승리!');
        if ($('ovLbl1')) $('ovLbl1').textContent = '🔴 레드';
        if ($('ovLbl2')) $('ovLbl2').textContent = '🔵 블루';
        $('ovWave').textContent = red;
        $('ovKills').textContent = blue;
        const mine = this.myTeamId();
        if ($('ovSub')) {
          $('ovSub').textContent = mine
            ? (mine === win ? '우리 팀이 이겼어요 · 내 처치 ' + (this.P.kills || 0) : '아쉽지만 다음에 이겨요 · 내 처치 ' + (this.P.kills || 0))
            : (DM_TEAM_KILLS + '킬 선취 · ' + (this.dmTeamMode ? '팀전' : '개인전'));
        }
        $('btnRestart').classList.add('hidden');
        this.showScreen('over');
        return;
      }
      if ($('ovLbl1')) $('ovLbl1').textContent = '웨이브';
      if ($('ovLbl2')) $('ovLbl2').textContent = '처치';
      if ($('ovSub')) $('ovSub').textContent = '';
      $('ovWave').textContent = this.wave;
      if ($('ovScore')) $('ovScore').textContent = msg.s || this.score;
      $('ovKills').textContent = this.P.kills;
      $('overTitle').textContent = '매치 종료';
      $('btnRestart').classList.add('hidden');
      this.showScreen('over');
    }

    /* ============================================================
       PLAYER UPDATE
       ============================================================ */
    updatePlayer(dt) {
      const P = this.P;
      if (P.dead) {
        if ((this.mode === 'dm' || this.mode === 'sb') && P.respawnT > 0) {
          P.respawnT -= dt;
          $('respawnT').textContent = Math.max(0, P.respawnT).toFixed(1);
          if (P.respawnT <= 0) {
            if (this.netRole === 'client') this.net.send({ t: 'respawn' });
            else if (this.isAuthority) this.respawnPlayer(this.myId);
          }
        }
        P.vel.y -= 20 * dt;
        P.pos.y += P.vel.y * dt;
        this.resolveGround(dt);
        this.applyCamera(dt);
        return;
      }

      /* look from keyboard (desktop alt) */
      const keys = this.keys;
      this.lookInputT += dt;
      if (keys['ArrowLeft']) { P.yaw += 1.9 * dt; this.lookInputT = 0; }
      if (keys['ArrowRight']) { P.yaw -= 1.9 * dt; this.lookInputT = 0; }

      /* input axes */
      let ix = 0, iz = 0;
      if (this.stick.active) { ix += this.stick.x; iz += this.stick.y; }
      if (keys['KeyW'] || keys['ArrowUp']) iz -= 1;
      if (keys['KeyS'] || keys['ArrowDown']) iz += 1;
      if (keys['KeyA']) ix -= 1;
      if (keys['KeyD']) ix += 1;
      /* ⚔️ 데스매치 준비 시간 — 서 있는 자리에서 시점만 돌릴 수 있다 */
      if (this.dmPrepBlocking()) {
        ix = 0; iz = 0;
        P.sprint = false; P.crouch = false; P.prone = false; P.slide.t = 0;
        this.stick.active = false;
      }
      /* 🕷️ 거미줄 속박 — 잠깐 몸이 묶여 움직이지 못한다 (시점은 돌릴 수 있다) */
      if (P.webBindT > 0) {
        ix = 0; iz = 0;
        P.sprint = false; P.slide.t = 0;
        this.stick.active = false;
      }
      const mag = Math.hypot(ix, iz);
      if (mag > 1) { ix /= mag; iz /= mag; }

      /* 🕊 개발자 비행(프리캠) — 중력 없이 보는 방향으로 난다 */
      if (this.devOn('fly')) { this.updateFly(dt, ix, iz); return; }

      /* ads + sprint + stamina */
      let wantAds = this.input.ads && !P.reloading && !P.dead;
      P.ads = wantAds;
      /* 🎯 에땁 스코프를 오래 들고 있으면 기력이 초당 1씩 준다 (자연 회복도 멈춘다) */
      const awpScope = this.weapon === 'awp' && wantAds && !P.dead && this.mode !== 'paused';
      const wantSprint = (P.sprint || !!keys['ShiftLeft']) && mag > 0.15 && !P.ads && !P.crouch && !P.prone && !P.reloading && P.stamina > 0;
      if (P.stamina <= 0 && P.sprint) {
        P.sprint = false;
        if ($('btnSprint')) $('btnSprint').classList.remove('on');
      }
      if (wantSprint) {
        if (!this.devOn('infStam')) {
          P.stamina = Math.max(0, P.stamina - 10 * dt);
        }
        this.stamDelay = 1.8;
        if (P.stamina <= 0) {
          P.sprint = false;
          if ($('btnSprint')) $('btnSprint').classList.remove('on');
        }
      } else {
        if (this.stamDelay > 0) this.stamDelay -= dt;
        else if (!awpScope) P.stamina = Math.min(100, P.stamina + (mag > 0.15 ? 4.0 : 7.0) * dt);
      }
      if (awpScope && !this.devOn('infStam')) {
        P.stamina = Math.max(0, P.stamina - 1.0 * dt);
      }
      /* 기력이 바닥나면 스코프를 내린다 */
      if (awpScope && this.P.stamina <= 0) {
        this.input.ads = false;
        P.ads = false;
        wantAds = false;
        if ($('btnAds')) $('btnAds').classList.remove('on');
      }

      this.vm.setADS(wantAds && this.mode !== 'paused');
      this.vm.sprinting = wantSprint;
      $('cross').classList.toggle('ads', wantAds);
      /* 🎯 에땁 — 조준하면 스코프 오버레이 + 1×~4× 배율만큼 카메라 FOV 를 좁힌다 */
      const awpAds = this.weapon === 'awp' && wantAds && this.mode !== 'paused';
      const fovTarget = awpAds ? Math.max(9, 44 / this.awpZoom)
        : (wantAds ? 44 : (wantSprint ? 68 : 63));
      this.camera.fov = damp(this.camera.fov, fovTarget, awpAds ? 20 : 12, dt);
      this.camera.updateProjectionMatrix();
      this.syncAwpScope(awpAds);

      /* speed */
      const walkFatigue = P.stamina < 40 ? ((40 - P.stamina) / 40) * 0.75 : 0;
      let speed = 4.7 - walkFatigue;
      /* 기력이 남아 있을수록 달리기가 빨라진다 — 무한 기력(개발)은 기력이
         마르지 않게만 해 주고, 속도 보너스는 주지 않는다(기본 달리기 속도) */
      const stamSpeed = this.devOn('infStam') ? 0 : P.stamina;
      if (wantSprint) speed = 4.9 + (stamSpeed / 100) * 2.8;
      if (P.ads) speed = 2.9 - walkFatigue * 0.4;
      if (P.crouch) speed = 2.2 - walkFatigue * 0.3;
      if (P.prone) speed = 1.15 - walkFatigue * 0.2;
      if (Math.abs(P.leanA) > 0.15) speed *= 1 - 0.18 * Math.abs(P.leanA);
      const moveX = (ix * Math.cos(P.yaw) + iz * Math.sin(P.yaw));
      const moveZ = (-ix * Math.sin(P.yaw) + iz * Math.cos(P.yaw));
      // forward = (-sin yaw, -cos yaw), right = (cos yaw, -sin yaw); iz=-1 is forward
      let tx = moveX * speed;
      let tz = moveZ * speed;
      let accel = P.onGround ? 14 : 3.5;

      /* 슬라이드 — 정해진 방향으로 빠르게 미끄러지며 감속 */
      if (P.slideCd > 0) P.slideCd = Math.max(0, P.slideCd - dt);
      if (P.slide.t > 0) {
        P.slide.t = Math.max(0, P.slide.t - dt);
        /* 🕒 미끄러짐이 막 끝나면 1.5초 쉬다가 다시 슬라이드 */
        if (P.slide.t === 0) {
          P.slideCd = 1.5;
          if ($('btnSlide')) $('btnSlide').classList.remove('on');
        }
        const k = P.slide.t / 0.85;
        const slideSpd = 3.4 + 8.0 * k * k;
        tx = P.slide.dx * slideSpd;
        tz = P.slide.dz * slideSpd;
        accel = 7;
      }

      P.vel.x = damp(P.vel.x, tx, accel, dt);
      P.vel.z = damp(P.vel.z, tz, accel, dt);

      /* 🕸️ 웹 스윙 — 걸린 지점 쪽으로 빠르게 당겨지며 날아간다 (중력·충돌은 그대로) */
      if (this.webSwing) {
        const S = this.webSwing;
        const dx = S.to.x - P.pos.x, dz = S.to.z - P.pos.z;
        const dh = Math.hypot(dx, dz) || 0.001;
        const pull = 17;
        P.vel.x = damp(P.vel.x, (dx / dh) * pull, 9, dt);
        P.vel.z = damp(P.vel.z, (dz / dh) * pull, 9, dt);
        const dy = (S.to.y + 0.6) - (P.pos.y + 1.1);
        P.vel.y = Math.max(P.vel.y, U.clamp(2.6 + dy * 1.15, -3.0, 9.0));
        P.onGround = false;
        P.slide.t = 0;
        if (dh < 1.6) this.endWebSwing();
      }

      if (this.input.jump || keys['Space']) { if (!this.dmPrepBlocking()) this.tryJump(); this.input.jump = false; }
      if (keys['ControlLeft'] || keys['KeyC']) { if (!this._crouchHeld) { this.crouchTap(); this._crouchHeld = true; } }
      else this._crouchHeld = false;

      /* integrate + collide */
      this.moveWithCollision(dt);
      /* 가만히 서 있을 때 0으로 수렴하던 미세한 속도를 지워 카메라·손이 떨리지 않게 */
      if (Math.hypot(P.vel.x, P.vel.z) < 0.02) { P.vel.x = 0; P.vel.z = 0; }

      /* eye height + camera */
      const eyeTarget = P.slide.t > 0 ? 0.92 : P.prone ? 0.52 : P.crouch ? 1.06 : 1.62;
      P.eye = damp(P.eye, eyeTarget, 14, dt);
      /* 몸 기울이기 목표값을 부드럽게 따라간다 */
      P.leanA = damp(P.leanA, P.lean, 11, dt);
      if (Math.abs(P.leanA) < 0.008) P.leanA = 0;
      this.vm.lean = P.leanA;
      /* 조준선 근처 적을 살짝 끌어당기는 에임 보정 */
      this.updateAimAssist(dt);
      this.applyCamera(dt);

      /* weapon */
      this.vm.moving = Math.min(1, Math.hypot(P.vel.x, P.vel.z) / 4.0);
      this.gunCool -= dt;
      if (this.input.fire && !P.reloading && this.gunCool <= 0) this.fire();
      else if (this.settings.autoFire && !P.reloading && !P.sprint && this.gunCool <= 0 && this.autoFireTarget()) this.fire();

      if (P.reloading) {
        const WRD = this.wpn();
        P.reloadT -= dt;
        const prog = 1 - Math.max(0, P.reloadT) / WRD.reload;
        if (!WRD.snow && !this._magDropped && prog >= 0.17) { this._magDropped = true; this.dropMagazine(); }
        if (P.reloadT <= 0) {
          if (this.unlimitedReserve()) {
            /* 🛠 샌드박스 · 웨이브전은 예비탄 무제한 — 장전하면 한 탄창이 그대로 찼다 */
            P.ammo = WRD.mag;
          } else {
            /* 🎯 웨이브전·대전 모두 예비탄에서 한 탄창만큼 당겨 온다 */
            const need = WRD.mag - P.ammo;
            const take = Math.min(need, P.reserve);
            P.ammo += take; P.reserve -= take;
          }
          P.reloading = false;
          $('ammoBox').classList.remove('reloading');
          $('ammoLab').textContent = WRD.ammo + ' · 장전됨';
          this.updateAmmo();
        }
      }

      /* recoil recovery */
      this.recP = damp(this.recP, 0, 7, dt);
      this.recY = damp(this.recY, 0, 7, dt);
    }

    /* 🕊 비행 — 앞/뒤 = 보는 방향(상하 포함), 점프 = 상승, 웅크리기 = 하강, 충돌 무시 */
    updateFly(dt, ix, iz) {
      const P = this.P, keys = this.keys;
      const spd = (keys['ShiftLeft'] || P.sprint) ? 26 : 11;
      const cp = Math.cos(P.pitch), sp = Math.sin(P.pitch);
      const fx = -Math.sin(P.yaw) * cp, fy = sp, fz = -Math.cos(P.yaw) * cp;
      const rx = Math.cos(P.yaw), rz = -Math.sin(P.yaw);
      let vx = (fx * (-iz) + rx * ix) * spd;
      let vy = (fy * (-iz)) * spd;
      let vz = (fz * (-iz) + rz * ix) * spd;
      if (keys['Space'] || this.input.jumpHeld) vy += spd;
      if (keys['ControlLeft'] || keys['KeyC'] || keys['KeyZ'] || this.input.crouchHeld) vy -= spd;
      P.vel.set(vx, vy, vz);
      P.pos.addScaledVector(P.vel, dt);
      /* 맵 밖으로 나가지 않게만 살짤 묶어 둔다 (벽은 통과) */
      const bd = (this.world && this.world.bounds) || { x0: -200, x1: 200, z0: -200, z1: 200 };
      P.pos.x = clamp(P.pos.x, bd.x0 - 30, bd.x1 + 30);
      P.pos.z = clamp(P.pos.z, bd.z0 - 30, bd.z1 + 30);
      P.pos.y = clamp(P.pos.y, 0.06, 90);
      P.onGround = false;
      P.slide.t = 0;
      P.lean = 0; P.leanA = 0;
      P.ads = !!this.input.ads && !P.reloading;
      P.eye = damp(P.eye, 1.62, 14, dt);
      this.syncAwpScope(this.weapon === 'awp' && P.ads);
      this.vm.lean = 0;
      this.vm.moving = 0;
      this.vm.setADS(!!P.ads);
      this.camera.fov = damp(this.camera.fov, (this.weapon === 'awp' && P.ads) ? Math.max(9, 44 / this.awpZoom) : 63, 10, dt);
      this.camera.updateProjectionMatrix();
      this.applyCamera(dt);
      this.gunCool -= dt;
      if (this.input.fire && !P.reloading && this.gunCool <= 0) this.fire();
      this.recP = damp(this.recP, 0, 7, dt);
      this.recY = damp(this.recY, 0, 7, dt);
    }

    moveWithCollision(dt) {
      const P = this.P;
      const r = 0.34, stepH = 0.55;
      const prevFeet = P.pos.y;

      P.pos.x += P.vel.x * dt;
      this.collideAxis('x', r, stepH);
      P.pos.z += P.vel.z * dt;
      this.collideAxis('z', r, stepH);

      /* vertical */
      P.vel.y -= 20 * dt;
      if (P.vel.y < -32) P.vel.y = -32;
      P.pos.y += P.vel.y * dt;
      this.resolveGround(dt, prevFeet);
    }

    collideAxis(axis, r, stepH) {
      const P = this.P;
      const cs = this.world.colliders;
      const feet = P.pos.y;
      for (let i = 0; i < cs.length; i++) {
        const c = cs[i];
        if (c.maxY <= feet + stepH + 0.001) continue;    // can step onto
        if (c.minY >= feet + 1.72) continue;             // above head
        if (axis === 'x') {
          if (P.pos.x + r > c.minX && P.pos.x - r < c.maxX && P.pos.z + r > c.minZ && P.pos.z - r < c.maxZ) {
            if (P.pos.x > (c.minX + c.maxX) / 2) P.pos.x = c.maxX + r;
            else P.pos.x = c.minX - r;
            P.vel.x = 0;
          }
        } else {
          if (P.pos.x + r > c.minX && P.pos.x - r < c.maxX && P.pos.z + r > c.minZ && P.pos.z - r < c.maxZ) {
            if (P.pos.z > (c.minZ + c.maxZ) / 2) P.pos.z = c.maxZ + r;
            else P.pos.z = c.minZ - r;
            P.vel.z = 0;
          }
        }
      }
    }

    resolveGround(dt, prevFeet) {
      const P = this.P;
      const cs = this.world.colliders;
      const r = 0.30;
      let top = -Infinity;
      const ref = prevFeet !== undefined ? Math.max(prevFeet, P.pos.y) : P.pos.y;
      for (let i = 0; i < cs.length; i++) {
        const c = cs[i];
        if (P.pos.x + r > c.minX && P.pos.x - r < c.maxX && P.pos.z + r > c.minZ && P.pos.z - r < c.maxZ) {
          if (c.maxY <= ref + 0.56 && c.maxY > top) top = c.maxY;
        }
      }
      if (top === -Infinity) top = 0;
      if (P.pos.y <= top + 0.001) {
        if (P.vel.y <= 0.001) {
          /* 계단을 올라갈 때 몸은 바로 올라가되, 카메라는 부드럽게 따라 올라간다
             — 가만히 서 있어 중력 때문에 1~2cm 내려앉은 것은 계단이 아니다 */
          const stepUp = top - P.pos.y;
          const movingXZ = Math.hypot(P.vel.x, P.vel.z) > 0.3;
          /* 진짜 계단(6cm 이상)만 카메라를 따라 올린다 — 중력으로 1~5cm 내려앉은 것은 제외 */
          if (stepUp > 0.06 && stepUp < 0.7 && movingXZ) {
            this.stepSmooth = Math.max(-0.55, (this.stepSmooth || 0) - stepUp);
          }
          P.pos.y = top;
          P.vel.y = 0;
          if (!P.onGround) this.onLand();
          P.onGround = true;
        }
      } else {
        P.onGround = false;
      }
      if (P.pos.y < -4) { P.pos.set(0, 0.1, 20); P.vel.set(0, 0, 0); }
    }

    onLand() {
      if (this.settings.shake) this.shake = Math.max(this.shake, 0.12);
    }

    applyCamera(dt) {
      const P = this.P;
      /* 계단 오를 때의 시야 보정 — 남은 오차를 부드럽게 풀어 준다 */
      this.stepSmooth = damp(this.stepSmooth || 0, 0, 11, dt);
      if (Math.abs(this.stepSmooth) < 0.001) this.stepSmooth = 0;
      const shakeOn = !!this.settings.shake;
      const bob = (shakeOn && this.vm.moving > 0.02) ? this.vm.moving * Math.sin(this.vm.bobT * 2) * 0.012 : 0;
      this.shake = damp(this.shake, 0, 9, dt);
      if (this.shake < 0.002) this.shake = 0;      /* 남은 티끌은 없애 흔들림이 멎게 */
      const sh = shakeOn ? this.shake : 0;
      const recY = shakeOn ? this.recY : 0;
      const recP = shakeOn ? this.recP : 0;
      if (P.dead) P.eye = damp(P.eye, 0.22, 1.9, dt);
      if (this.vm.setShown) this.vm.setShown(!P.dead); else this.vm.gun.visible = !P.dead;
      /* 몸 기울이기 — 시야를 옆으로 옮기고 화면을 18°(0.314rad)까지 기울인다 */
      const leanSide = P.dead ? 0 : this.leanAmount();
      const rx = Math.cos(P.yaw), rz = -Math.sin(P.yaw);
      this.camera.position.set(
        P.pos.x + rx * leanSide,
        P.pos.y + P.eye + bob * 0.5 - Math.abs(leanSide) * 0.06 + (this.stepSmooth || 0),
        P.pos.z + rz * leanSide
      );
      this.camera.rotation.y = P.yaw + recY + (Math.random() - 0.5) * sh * 0.055;
      this.camera.rotation.x = clamp(P.pitch + recP + (Math.random() - 0.5) * sh * 0.055, -1.55, 1.55);
      const leanRoll = -(P.leanA || 0) * LEAN_ANGLE;
      this.camera.rotation.z = P.dead ? damp(this.camera.rotation.z, Math.PI * 0.5, 1.75, dt) : leanRoll;
    }

    /* ============================================================
       FIRE
       ============================================================ */
    /* ============================================================
       에임 보정 · 자동 발사
       · aimAssist: 조준선 주변 가벼운 원여 안의 적을 "가습~머리"로 부드럽게 끌어당김
       · autoFire : 조준선(화면 중앙 광선)이 장벽에 가리지 않은 적 위에 있으면 자동 사격
       ============================================================ */
    /* 조준 대상 목록 — 적과 (데스매치) 상대 플레이어의 가습·머리 높이 */
    aimTargets() {
      const out = [];
      for (const e of this.enemies.values()) {
        if (!e.alive) continue;
        const sc = e.boss ? 1.8 : 1;
        out.push({ obj: e, isPlayer: false, chest: e.pos.y + 1.26 * sc, head: e.pos.y + 1.58 * sc, x: e.pos.x, z: e.pos.z });
      }
      if (this.mode === 'dm' || this.mode === 'sb') {
        const myT = (this.mode === 'dm' && this.dmTeamMode) ? this.myTeamId() : null;
        for (const [id, r] of this.remotes) {
          if (r.dead) continue;
          if (myT && this.teamOf(id) === myT) continue;
          out.push({ obj: id, isPlayer: true, chest: r.pos.y + 1.26, head: r.pos.y + 1.56, x: r.pos.x, z: r.pos.z });
        }
      }
      return out;
    }

    updateAimAssist(dt) {
      if (!this.settings.aimAssist) return;
      const P = this.P;
      if (P.dead || this.state !== 'playing') return;
      const eye = V3(P.pos.x, P.pos.y + P.eye, P.pos.z);
      const fx = -Math.sin(P.yaw) * Math.cos(P.pitch);
      const fy = Math.sin(P.pitch);
      const fz = -Math.cos(P.yaw) * Math.cos(P.pitch);
      const ads = !!P.ads;
      const cosCone = Math.cos((ads ? 4.4 : 7.0) * Math.PI / 180);
      let best = null, bestDot = cosCone, bx = 0, by = 0, bz = 0;
      for (const t of this.aimTargets()) {
        const dx = t.x - eye.x, dy = (t.chest + (t.head - t.chest) * 0.35) - eye.y, dz = t.z - eye.z;
        const dist = Math.hypot(dx, dy, dz);
        if (dist < 1.4 || dist > 70) continue;
        const dot = (dx * fx + dy * fy + dz * fz) / dist;
        if (dot <= bestDot) continue;
        bestDot = dot; best = t; bx = dx; by = dy; bz = dz;
      }
      if (!best) return;
      const hitPoint = V3(best.x, best.chest, best.z);
      /* 시야 확인은 0.12초에 한 번만 (같은 대상이면 결과 재사용 — 저사양 배려) */
      this._aimLosT = (this._aimLosT || 0) - dt;
      if (!this._aimLos || this._aimLos.id !== best.obj || this._aimLosT <= 0) {
        this._aimLos = { id: best.obj, ok: this.hasLOS(eye, hitPoint) };
        this._aimLosT = 0.12;
      }
      if (!this._aimLos.ok) return;
      /* 조준선에 가까울수록 · 사격 중이거나 방금 화면을 움직였을수록 더 당긴다 */
      const k = (bestDot - cosCone) / Math.max(0.0001, 1 - cosCone);
      const active = this.input.fire ? 1 : (this.lookInputT < 0.22 ? 0.7 : (ads ? 0.5 : 0.22));
      const lambda = (2.0 + 7.0 * k) * active;
      const f = 1 - Math.exp(-lambda * dt);
      const d = Math.hypot(bx, by, bz) || 1;
      const nx = bx / d, ny = by / d, nz = bz / d;
      let dyaw = Math.atan2(-nx, -nz) - P.yaw;
      dyaw = Math.atan2(Math.sin(dyaw), Math.cos(dyaw));
      const maxStep = Math.max(0.12, 2.4 * active) * dt;
      P.yaw += clamp(dyaw * f, -maxStep, maxStep);
      const tp = Math.asin(clamp(ny, -1, 1));
      P.pitch = clamp(P.pitch + clamp((tp - P.pitch) * f, -maxStep, maxStep), -1.45, 1.45);
    }

    /* 조준선이 바로 맞는 살아있는 대상 (장벽에 가리면 null) */
    autoFireTarget(maxDist) {
      const cam = this.camera;
      cam.updateMatrixWorld(true);
      const dir = V3(0, 0, -1).applyQuaternion(cam.quaternion).normalize();
      const origin = cam.position.clone();
      const far = maxDist || 90;
      this.ray.set(origin, dir);
      this.ray.far = far;
      let bestD = far, best = null;
      const wHits = this.ray.intersectObjects(this.world.rayMeshes, false);
      if (wHits.length) bestD = Math.min(bestD, wHits[0].distance);
      for (const e of this.enemies.values()) {
        if (!e.alive) continue;
        if (e.s.group.parent) e.s.group.updateMatrixWorld(true);
        const hits = this.ray.intersectObjects(e.s.hitMeshes, false);
        if (hits.length && hits[0].distance < bestD) { bestD = hits[0].distance; best = e; }
      }
      if (this.mode === 'dm' || this.mode === 'sb') {
        const myT = (this.mode === 'dm' && this.dmTeamMode) ? this.myTeamId() : null;
        for (const [id, r] of this.remotes) {
          if (r.dead) continue;
          if (myT && this.teamOf(id) === myT) continue;
          if (r.s.group.parent) r.s.group.updateMatrixWorld(true);
          const hits = this.ray.intersectObjects(r.s.hitMeshes, false);
          if (hits.length && hits[0].distance < bestD) { bestD = hits[0].distance; best = id; }
        }
      }
      this.ray.far = 170;
      return best;
    }

    fire() {
      const P = this.P;
      const W = this.wpn();
      if (P.reloading || P.dead || this.state !== 'playing') return;
      /* ⚔️ 데스매치 준비 시간에는 쌀 수 없다 */
      if (this.dmPrepBlocking()) return;
      /* 🔒 발사 쿨다운 — 버튼을 연타해도 쿨다운 중에는 절대 나가지 않는다
         (AWP 1.3초 · 스노우볼 건 0.62초 등 단발 무기의 연사 방지) */
      if (this.gunCool > 0) return;
      /* 🔪 근접 무기 — 탄약을 쓰지 않는다 */
      if (W.melee) { this.meleeAttack(W); return; }
      /* 🕷️ 웹 슈터 — 탄약 무한 · 재장전 없음 (거미줄 발사 전용) */
      if (W.web) { this.webShot(W); return; }
      if (P.ammo <= 0) {
        this.audio.empty();
        this.gunCool = 0.25;
        $('ammoBox').classList.add('low');
        if (this.mode === 'sandbox' || P.reserve > 0) this.reload();
        return;
      }
      if (!this.devOn('infAmmo')) P.ammo--;
      if (P.sprint) {
        P.sprint = false;
        if ($('btnSprint')) $('btnSprint').classList.remove('on');
      }
      this.gunCool = W.rate;
      if (W.snow) this.audio.snowShot();
      else if (W.sniper) { this.audio.awpShot(); }   /* 노리쇠 소리·탄피는 노리쇠가 당겨질 때(약 0.55초 뒤) */
      else if (W.pistol) this.audio.deagleShot();    /* 🔫 데저트 이글 .50 AE 총성 */
      else this.audio.shot();
      const tiredPre = P.stamina < 60 ? (60 - P.stamina) / 60 : 0;
      this.vm.shoot(1 + tiredPre * 0.7, (W.sniper || W.pistol) ? (this.devOn('infAmmo') ? 99 : P.ammo) : undefined);
      if (!W.snow && !W.sniper) this.ejectShell(W.pistol ? 'pistol' : 'rifle');
      /* 🎯 저격총 .338 탄피는 발사 순간이 아니라 노리쇠가 끝까지 당겨지는 순간에 나온다
         (viewmodel 이 onAwpBoltPull 로 알려 준다 — 발사 0.25초 뒤 · 당김 최대 지점) */
      this.updateAmmo();
      $('ammoBox').classList.toggle('low', P.ammo <= (W.snow ? 1 : (W.sniper ? 1 : (W.pistol ? 2 : 6))));

      /* stamina drain + fatigue recoil & spread — 에땁은 한 발에 7 */
      if (!this.devOn('infStam')) {
        P.stamina = Math.max(0, P.stamina - (W.sniper ? 7 : (W.pistol ? 2.0 : 1.3)));
      }
      this.stamDelay = 1.6;
      const tired = P.stamina < 60 ? (60 - P.stamina) / 60 : 0;

      /* recoil — 눈덩이는 묵직하게 한 발씩, 저격총은 한 방에 확 */
      const adsK = (P.ads ? 0.55 : 1) * (1 + tired * 1.15);
      this.recP += (W.sniper ? 0.042 : (W.pistol ? 0.030 : (W.snow ? 0.024 : 0.011))) * adsK + Math.random() * 0.004 * (1 + tired);
      this.recY += (Math.random() - 0.5) * ((W.sniper ? 0.016 : (W.pistol ? 0.011 : (W.snow ? 0.012 : 0.008))) + tired * 0.014) * adsK;
      if (this.settings.shake) this.shake = Math.min(0.5, this.shake + (W.sniper ? 0.14 : (W.pistol ? 0.105 : (W.snow ? 0.075 : 0.05))) * adsK);

      /* direction */
      const spd = Math.hypot(P.vel.x, P.vel.z);
      const spread = W.sniper
        ? (P.ads ? 0.0006 + tired * 0.008 : 0.026 + Math.min(0.026, spd * 0.0038) + tired * 0.024)
        : (W.pistol
          ? (P.ads ? 0.0020 + Math.min(0.014, spd * 0.0020) + tired * 0.014
                   : 0.026 + Math.min(0.024, spd * 0.0040) + tired * 0.026)
          : (P.ads
            ? (0.0025 + Math.min(0.015, spd * 0.0022) + tired * 0.016)
            : (0.034 + Math.min(0.032, spd * 0.0045) + tired * 0.030)));
      const yaw = this.camera.rotation.y + (Math.random() - Math.random()) * spread;
      const pitch = clamp(this.camera.rotation.x + (Math.random() - Math.random()) * spread, -1.55, 1.55);
      const dir = V3(-Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), -Math.cos(yaw) * Math.cos(pitch)).normalize();
      const origin = this.camera.position.clone();

      this.ray.set(origin, dir);
      const wHits = this.ray.intersectObjects(this.world.rayMeshes, false);
      const wDist = wHits.length ? wHits[0].distance : 200;
      const wPoint = wHits.length ? wHits[0].point : origin.clone().addScaledVector(dir, 160);
      const wBarrel = (wHits.length && wHits[0].object && wHits[0].object.userData.barrel) || null;

      /* actors */
      let best = null, bestD = wDist, bestPart = null;
      for (const e of this.enemies.values()) {
        if (!e.alive) continue;
        const hits = this.ray.intersectObjects(e.s.hitMeshes, false);
        if (hits.length && hits[0].distance < bestD) {
          bestD = hits[0].distance; best = e; bestPart = hits[0].object.userData.part || 'body';
        }
      }
      const canHurtPlayers = (this.mode === 'dm' || this.mode === 'sb');
      if (canHurtPlayers) {
        /* ⚔️ 팀전 — 아군은 맞지 않는다 (총알이 통과) */
        const myT = (this.mode === 'dm' && this.dmTeamMode) ? this.myTeamId() : null;
        for (const [id, r] of this.remotes) {
          if (r.dead) continue;
          if (myT && this.teamOf(id) === myT) continue;
          const hits = this.ray.intersectObjects(r.s.hitMeshes, false);
          if (hits.length && hits[0].distance < bestD) {
            bestD = hits[0].distance; best = id; bestPart = hits[0].object.userData.part || 'body';
          }
        }
      }

      this.camera.updateMatrixWorld(true);
      const mndc = this.vm.muzzleNDC();
      const mdir = new THREE.Vector3(mndc.x, mndc.y, 0.5).unproject(this.camera).sub(this.camera.position).normalize();
      const hitDist = best ? bestD : (wHits.length ? wDist : 160);
      const muzzle = origin.clone().addScaledVector(mdir, Math.min(1.15, hitDist * 0.6));
      const endPoint = best ? origin.clone().addScaledVector(dir, bestD) : wPoint;

      /* ❄️ 눈덩이는 실제로 날아가는 3D 공, M4A1 은 얇은 예광탄, 🎯 저격총은 굵고 밝은 궤적 */
      const snow = !!W.snow;
      if (snow) this.spawnSnowballShot(muzzle, endPoint);
      else if (W.sniper) {
        if (this.festiveGun('sniper')) {
          /* 🎄 크리스마스 AWP — 빨강·초록·금·눈색 두 겹 예광탄 + 별가루 */
          const c1 = this.festiveColor('sniper'), c2 = this.festiveColor('sniper');
          this.spawnTracer(muzzle, endPoint, c1);
          this.spawnTracer(muzzle, endPoint, 0xffffff);
          this.spawnBulletStreak(muzzle, endPoint, c2, { trail: 2.6, speed: 150, width: 1.9 });
          this.spawnSparkle(muzzle, [c1, c2, 0xffffff]);
        } else {
          this.spawnTracer(muzzle, endPoint, 0xfff2cc);
          this.spawnBulletStreak(muzzle, endPoint, 0xffe6a8, { trail: 2.6, speed: 150, width: 1.9 });
        }
      } else if (this.festiveGun('rifle')) {
        /* 🎄 크리스마스 M4A1 — 축제색 예광탄 (5.56 은 가늘고 짧게) */
        const c1 = this.festiveColor('rifle'), c2 = this.festiveColor('rifle');
        this.spawnTracer(muzzle, endPoint, c1);
        this.spawnTracer(muzzle, endPoint, 0xffffff);
        this.spawnBulletStreak(muzzle, endPoint, c2, { trail: 1.1, speed: 210, width: 0.7 });
        this.spawnSparkle(muzzle, [c1, c2]);
      } else this.spawnTracer(muzzle, endPoint, 0xffd79a);
      /* 다른 플레이어 화면에도 내 탄환이 날아가는 게 보이도록 위치를 같이 보낸다 */
      if (this.netRole === 'host' || this.netRole === 'client') {
        const fm = {
          t: 'fire', i: this.myId, k: snow ? 1 : (W.sniper ? 2 : 0),
          a: [r2(muzzle.x), r2(muzzle.y), r2(muzzle.z)],
          b: [r2(endPoint.x), r2(endPoint.y), r2(endPoint.z)]
        };
        if (this.netRole === 'host') this.net.broadcast(fm);
        else this.net.send(fm);
      }
      this.lastShot = best
        ? { hit: typeof best === 'string' ? 'player' : 'enemy', dist: r2(bestD), part: bestPart }
        : (wHits.length ? { hit: 'world', dist: r2(wDist) } : { hit: 'none' });

      const dmgOf = (part) => (part === 'head' ? W.head : part === 'limb' ? W.limb : W.body);
      const hitFX = (point, part) => (snow ? this.snowBurst(point, part === 'head' ? 16 : 11)
        : this.bloodBurst(point, part === 'head' ? 10 : 6));
      if (best) {
        if (typeof best === 'string') {
          /* remote player hit */
          const dmg = dmgOf(bestPart);
          this.hitFeedback(bestPart === 'head');
          if (this.netRole === 'host') this.damagePlayer(best, dmg, this.myId);
          else this.net.send({ t: 'dmg', i: best, d: dmg, h: bestPart === 'head' ? 1 : 0 });
          this.addEffect(hitFX(endPoint, bestPart));
          if (snow) this.audio.snowHit();
        } else {
          this.hitFeedback(bestPart === 'head');
          if (this.isAuthority) this.damageEnemy(best, bestPart, this.myId, dmgOf(bestPart), snow);
          else this.net.send({ t: 'ehit', i: best.id, part: bestPart, w: this.weapon });
          this.addEffect(snow ? this.snowBurst(endPoint, bestPart === 'head' ? 14 : 9) : this.bloodBurst(endPoint, 5));
          if (snow) this.audio.snowHit();
        }
      } else if (wHits.length) {
        let hitN = V3(0, 1, 0);
        if (wHits[0].face) {
          hitN = wHits[0].face.normal.clone();
          if (wHits[0].object && wHits[0].object.matrixWorld) hitN.transformDirection(wHits[0].object.matrixWorld);
          if (hitN.lengthSq() < 0.0001) hitN.set(0, 1, 0);
          hitN.normalize();
        }
        if (snow) {
          this.addEffect(this.snowBurst(wPoint, 10));
          this.audio.snowHit();
          if (wBarrel && wBarrel.live) this.hitBarrel(wBarrel, wPoint, 2);
        } else {
          this.addEffect(this.sparkBurst(wPoint, hitN, W.sniper ? 12 : 5));
          if (wBarrel && wBarrel.live) this.hitBarrel(wBarrel, wPoint, W.sniper ? 5 : 3);
          else this.addImpact(wPoint, hitN);
        }
      }

      if (P.ammo === 0 && (this.unlimitedReserve() || P.reserve > 0)) {
        /* 🎯 저격총은 5발째 탄피가 나가고 노리쇠가 열린 것을 잠깐 보여 준 다음 장전 */
        this.reload(W.sniper ? 0.45 : (W.pistol ? 0.40 : 0));   /* 🔫 마지막 탄 — 슬라이드가 걸린 모습을 잠깐 보여 준 뒤 장전 */
      }
    }

    /* ============================================================
       🕷️ 웹 슈터 — 흰 거미줄을 쏜다
       · 적/상대 명중 → 데미지 + 거미줄 속박(이동·사격 정지) + 흰 거미줄 감김
       · 벽·건물·지형 명중 → 거미줄이 그 지점에 걸려 플레이어가 그쪽으로 당겨져 날아간다(웹 스윙)
       · 아무것도 없는 허공 → 거미줄만 뻗었다 사라진다
       · 탄약 무한(∞) · 재장전 없음
       ============================================================ */
    webShot(W) {
      const P = this.P;
      this.gunCool = W.rate;
      if (P.sprint) {
        P.sprint = false;
        if ($('btnSprint')) $('btnSprint').classList.remove('on');
      }
      this.audio.webShot();
      if (this.vm && this.vm.shoot) this.vm.shoot(0.9);
      this.recP += 0.006;
      this.recY += (Math.random() - 0.5) * 0.004;

      const yaw = this.camera.rotation.y;
      const pitch = clamp(this.camera.rotation.x, -1.55, 1.55);
      const dir = V3(-Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), -Math.cos(yaw) * Math.cos(pitch)).normalize();
      const origin = this.camera.position.clone();
      const range = W.range || 34;

      /* 벽·건물·지형 */
      this.ray.set(origin, dir);
      const wHits = this.ray.intersectObjects(this.world.rayMeshes, false);
      let wDist = range, wPoint = null, wNormal = null;
      if (wHits.length && wHits[0].distance <= range) {
        wDist = wHits[0].distance;
        wPoint = wHits[0].point.clone();
        if (wHits[0].face) {
          wNormal = wHits[0].face.normal.clone();
          if (wHits[0].object && wHits[0].object.matrixWorld) wNormal.transformDirection(wHits[0].object.matrixWorld);
          if (wNormal.lengthSq() < 0.0001) wNormal.set(0, 1, 0);
          wNormal.normalize();
        }
      }

      /* 적·상대 플레이어 */
      let best = null, bestD = wDist, bestPart = null;
      for (const e of this.enemies.values()) {
        if (!e.alive) continue;
        const hits = this.ray.intersectObjects(e.s.hitMeshes, false);
        if (hits.length && hits[0].distance < bestD) {
          bestD = hits[0].distance; best = e; bestPart = hits[0].object.userData.part || 'body';
        }
      }
      const canHurtPlayers = (this.mode === 'dm' || this.mode === 'sb');
      if (canHurtPlayers) {
        const myT = (this.mode === 'dm' && this.dmTeamMode) ? this.myTeamId() : null;
        for (const [id, r] of this.remotes) {
          if (r.dead) continue;
          if (myT && this.teamOf(id) === myT) continue;      /* 팀전 아군은 거미줄이 그대로 지나간다 */
          const hits = this.ray.intersectObjects(r.s.hitMeshes, false);
          if (hits.length && hits[0].distance < bestD) {
            bestD = hits[0].distance; best = id; bestPart = hits[0].object.userData.part || 'body';
          }
        }
      }

      const endPoint = best ? origin.clone().addScaledVector(dir, bestD)
        : (wPoint || origin.clone().addScaledVector(dir, range));

      /* 손목 장치 위치 (1인칭 뷰모델 노즐) */
      this.camera.updateMatrixWorld(true);
      const mndc = this.vm.muzzleNDC();
      const mdir = new THREE.Vector3(mndc.x, mndc.y, 0.5).unproject(this.camera).sub(this.camera.position).normalize();
      const wrist = origin.clone().addScaledVector(mdir, Math.min(0.9, Math.max(0.25, bestD * 0.5)));

      const dmgOf = (part) => (part === 'head' ? W.head : part === 'limb' ? W.limb : W.body);
      const bindSec = W.bind || 2.6;

      if (best) {
        /* ---- 적/상대 명중 — 거미줄이 감기고 속박 ---- */
        this.spawnWebStrand(wrist, endPoint, { life: 0.55, stick: true });
        if (typeof best === 'string') {
          const dmg = dmgOf(bestPart);
          this.hitFeedback(bestPart === 'head');
          this.applyWebBind(best, bindSec);
          if (this.netRole === 'host') {
            this.damagePlayer(best, dmg, this.myId);
            this.net.broadcast({ t: 'web', i: best, dur: bindSec });
          } else if (this.netRole === 'client') {
            this.net.send({ t: 'web', i: best, d: dmg });
          }
          this.addEffect(this.bloodBurst(endPoint, 5));
        } else {
          this.hitFeedback(bestPart === 'head');
          this.bindEnemy(best, bindSec);
          if (this.isAuthority) this.damageEnemy(best, bestPart, this.myId, dmgOf(bestPart), false);
          else this.net.send({ t: 'ehit', i: best.id, part: bestPart, w: 'webshooter' });
          this.addEffect(this.bloodBurst(endPoint, 4));
        }
        this.audio.webHit();
        this.pushFeed('🕷️ 거미줄 명중 · 상대 속박!', 'wave');
      } else if (wPoint) {
        /* ---- 벽·건물·지형 명중 — 웹 스윙 ---- */
        this.spawnWebStrand(wrist, endPoint, { life: 0.9, stick: true });
        this.addEffect(this.sparkBurst(wPoint, wNormal || V3(0, 1, 0), 5));
        this.startWebSwing(wPoint, wrist);
        this.audio.webSwing();
      } else {
        /* ---- 허공 — 거미줄만 뻗었다 사라진다 ---- */
        this.spawnWebStrand(wrist, endPoint, { life: 0.26, stick: false });
      }

      /* 다른 플레이어 화면에도 내 거미줄이 보이게 */
      if (this.netRole === 'host' || this.netRole === 'client') {
        const fm = {
          t: 'fire', i: this.myId, k: 3,
          a: [r2(wrist.x), r2(wrist.y), r2(wrist.z)],
          b: [r2(endPoint.x), r2(endPoint.y), r2(endPoint.z)]
        };
        if (this.netRole === 'host') this.net.broadcast(fm);
        else this.net.send(fm);
      }

      this.updateAmmo();
      this.lastShot = best
        ? { hit: typeof best === 'string' ? 'player' : 'enemy', dist: r2(bestD), part: bestPart, web: true, bind: bindSec }
        : (wPoint ? { hit: 'world', dist: r2(wDist), web: true, swing: true } : { hit: 'none', web: true });
    }

    /* 🔪 카람빗 근접 공격 — 뒤에서 찌르면 백스탭 즉사, 앞·옆은 20
       · 사거리 2.6m · 좌우 약 70° 콘 안에서 가장 가까운 적/상대
       · 대상의 몸이 보는 방향과 내가 보는 방향의 내적(dot)으로 뒤를 판정
       ============================================================ */
    meleeAttack(W) {
      const P = this.P;
      const range = W.range || 2.6;
      const fx = -Math.sin(P.yaw), fz = -Math.cos(P.yaw);
      let best = null, bestD = range, bestKind = '', bestForwardDot = 0;
      const consider = (pos, yaw, id, kind) => {
        const dx = pos.x - P.pos.x, dz = pos.z - P.pos.z;
        const d = Math.hypot(dx, dz);
        if (!(d > 0.001) || d > range) return;
        if (Math.abs((pos.y || 0) - P.pos.y) > 1.9) return;
        const facing = (dx * fx + dz * fz) / d;      /* 내 시선 기준 좌우/앞뒤 */
        if (facing < 0.34) return;                   /* 앞 ±70° 밖은 휘둘러도 안 맞는다 */
        if (d > bestD) return;
        /* 대상이 보는 방향(몸의 정면) 과 내가 보는 방향이 같으면 → 대상의 뒤통수를 본다 */
        const tfx = Math.sin(yaw), tfz = Math.cos(yaw);
        bestD = d; best = id; bestKind = kind;
        bestForwardDot = tfx * fx + tfz * fz;
      };
      for (const e of this.enemies.values()) {
        if (!e.alive) continue;
        consider(e.pos, e.yaw, e, 'enemy');
      }
      if (this.mode === 'dm') {
        const myT = this.dmTeamMode ? this.myTeamId() : null;
        for (const [id, r] of this.remotes) {
          if (r.dead) continue;
          if (myT && this.teamOf(id) === myT) continue;   /* 팀전 — 아군은 칼이 지나간다 */
          consider(r.pos, r.yaw, id, 'player');
        }
      }
      const backstab = !!best && bestForwardDot > 0.45;
      this.gunCool = W.rate;
      if (P.sprint) {
        P.sprint = false;
        if ($('btnSprint')) $('btnSprint').classList.remove('on');
      }
      /* 괴적 — 역수 찌르기(백스탭) / 대각 베기 */
      if (this.vm && this.vm.melee) this.vm.melee(backstab ? 'stab' : 'slash');
      this.audio.knifeSwing(backstab);
      this.lastShot = best
        ? { hit: bestKind === 'player' ? 'player' : 'enemy', dist: r2(bestD), part: backstab ? 'back' : 'body', melee: true, backstab }
        : { hit: 'none', melee: true };
      if (!best) return;
      if (bestKind === 'enemy') {
        const e = best;
        const dmg = backstab ? Math.max(999, Math.ceil(e.hp) + 1) : W.body;
        const point = e.pos.clone().setY(e.pos.y + 1.15);
        if (this.isAuthority) this.damageEnemy(e, 'body', this.myId, dmg, false);
        else this.net.send({ t: 'ehit', i: e.id, part: 'body', w: this.weapon });
        this.addEffect(this.bloodBurst(point, backstab ? 14 : 7));
        this.audio.knifeHit(backstab);
        this.hitFeedback(backstab);
        if (backstab) this.toast('🔪 백스탭! 뒤에서 급소를 찔렀어요', 1500);
      } else {
        const id = best;
        const dmg = backstab ? 999 : W.body;
        const r = this.remotes.get(id);
        if (r) this.addEffect(this.bloodBurst(r.pos.clone().setY(r.pos.y + 1.15), backstab ? 12 : 6));
        this.hitFeedback(backstab);
        this.audio.knifeHit(backstab);
        if (this.netRole === 'host') this.damagePlayer(id, dmg, this.myId);
        else this.net.send({ t: 'dmg', i: id, d: dmg, k: backstab ? 1 : 0 });
        if (backstab) this.toast('🔪 백스탭! 뒤에서 급소를 찔렀어요', 1500);
      }
    }

    /* ============================================================
       🕷️ 거미줄 속박 · 웹 스윙 도우미
       ============================================================ */
    /* 몸을 감는 하얀 거미줄 덩어리 (적·상대 3D 모델에 붙는다) */
    attachWebWrap(soldier) {
      if (!soldier || !soldier.group) return null;
      const g = new THREE.Group();
      const mat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.88, depthWrite: false });
      const ringGeo = new THREE.TorusGeometry(0.34, 0.022, 5, 18);
      for (let i = 0; i < 4; i++) {
        const r = new THREE.Mesh(ringGeo, mat);
        r.position.y = 0.72 + i * 0.30;
        r.rotation.x = Math.PI / 2 + (i % 2 ? 0.24 : -0.24);
        r.rotation.z = i * 0.7;
        g.add(r);
      }
      for (let i = 0; i < 3; i++) {
        const s2 = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.016, 1.42, 5), mat);
        const ang = (i / 3) * Math.PI * 2;
        s2.position.set(Math.cos(ang) * 0.26, 1.18, Math.sin(ang) * 0.26);
        s2.rotation.z = 0.34 * (i === 1 ? -1 : 1);
        s2.rotation.x = 0.28 * (i === 2 ? 1 : -1);
        g.add(s2);
      }
      g.visible = false;
      soldier.group.add(g);
      return g;
    }
    /* 적을 거미줄로 묶는다 — 이동·사격 정지 + 흰 거미줄 감김 */
    bindEnemy(e, sec) {
      if (!e) return;
      e.webT = Math.max(e.webT || 0, sec);
      if (!e.webWrap) e.webWrap = this.attachWebWrap(e.s);
      if (e.webWrap) e.webWrap.visible = true;
      if (this.netRole === 'host' && this.net && this.net.ready) {
        try { this.net.broadcast({ t: 'web', e: e.id, dur: sec }); } catch (err) {}
      }
    }
    /* 상대 플레이어를 거미줄로 묶는다 (내 화면의 3D 모델 + 그 사람 화면의 이동 정지) */
    applyWebBind(id, sec) {
      sec = Math.max(0.4, Number(sec) || 2.6);
      if (id === this.myId) {
        this.P.webBindT = Math.max(this.P.webBindT || 0, sec);
        return;
      }
      const r = this.remotes.get(id);
      if (!r) return;
      r.webT = Math.max(r.webT || 0, sec);
      if (!r.webWrap) r.webWrap = this.attachWebWrap(r.s);
      if (r.webWrap) r.webWrap.visible = true;
    }
    /* 내 손목(1인칭) 위치 — 거미줄 줄기의 시작점 */
    webWristWorld() {
      const cam = this.camera;
      const fwd = new THREE.Vector3(0, 0, -1).applyQuaternion(cam.quaternion);
      const right = new THREE.Vector3(1, 0, 0).applyQuaternion(cam.quaternion);
      const up = new THREE.Vector3(0, 1, 0).applyQuaternion(cam.quaternion);
      return cam.position.clone().addScaledVector(fwd, 0.55).addScaledVector(right, 0.13).addScaledVector(up, -0.13);
    }
    /* 🕸️ 웹 스윙 시작 — 걸린 지점으로 당겨져 날아간다 */
    startWebSwing(point, wrist) {
      const P = this.P;
      const dx = point.x - P.pos.x, dz = point.z - P.pos.z;
      const dh = Math.hypot(dx, dz) || 0.001;
      /* 벽에 너무 붙어 있으면 당길 거리가 없으니 살짝만 띄운다 */
      this.webSwing = { to: point.clone(), from: P.pos.clone(), t: 0.95, dh0: dh };
      P.onGround = false;
      if (dh > 1.0) {
        P.vel.x += (dx / dh) * 3.2;
        P.vel.z += (dz / dh) * 3.2;
        P.vel.y = Math.max(P.vel.y, 5.0);
      }
      if (this.webRope) this.webRope.visible = true;
      if (this.netRole === 'host' || this.netRole === 'client') {
        try {
          const m = { t: 'swing', a: [r2(P.pos.x), r2(P.pos.y), r2(P.pos.z)], b: [r2(point.x), r2(point.y), r2(point.z)] };
          if (this.netRole === 'host') this.net.broadcast(m); else this.net.send(m);
        } catch (err) {}
      }
    }
    endWebSwing() {
      this.webSwing = null;
      if (this.webRope) this.webRope.visible = false;
    }
    ensureWebRope() {
      if (this.webRope) return this.webRope;
      const geo = new THREE.CylinderGeometry(0.020, 0.013, 1, 6, 1, true);
      const mat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.95, depthWrite: false });
      const m = new THREE.Mesh(geo, mat);
      m.visible = false;
      this.scene.add(m);
      this.webRope = m;
      return m;
    }
    /* 매 프레임 — 거미줄 속박 타이머 · 감김 회전 · 스윙 줄기 */
    updateWebStates(dt) {
      const P = this.P;
      if (P.webBindT > 0) {
        P.webBindT = Math.max(0, P.webBindT - dt);
      }
      for (const e of this.enemies.values()) {
        if (e.webT > 0) {
          e.webT = Math.max(0, e.webT - dt);
          if (e.webWrap) {
            e.webWrap.visible = e.webT > 0;
            e.webWrap.rotation.y += dt * 1.1;
          }
        }
      }
      for (const r of this.remotes.values()) {
        if (r.webT > 0) {
          r.webT = Math.max(0, r.webT - dt);
          if (r.webWrap) {
            r.webWrap.visible = r.webT > 0;
            r.webWrap.rotation.y += dt * 1.1;
          }
        }
      }
      if (this.webSwing) {
        const rope = this.ensureWebRope();
        const a = this.webWristWorld();
        const b = this.webSwing.to;
        const dir = b.clone().sub(a);
        const len = dir.length() || 0.001;
        rope.position.copy(a).addScaledVector(dir, 0.5);
        rope.quaternion.setFromUnitVectors(V3(0, 1, 0), dir.clone().normalize());
        rope.scale.set(1, len, 1);
        rope.visible = true;
      } else if (this.webRope && this.webRope.visible) {
        this.webRope.visible = false;
      }
    }

    reload(delay) {
      const P = this.P;
      const W = this.wpn();
      if (W.melee) return;                                    /* 🔪 근접 무기는 장전이 없다 */
      if (W.web) return;                                      /* 🕷️ 웹 슈터는 장전이 없다 (∞) */
      if (P.reloading || P.dead || this.state !== 'playing') return;
      if (!this.unlimitedReserve() && P.ammo >= W.mag) return;
      if (!this.unlimitedReserve() && P.reserve <= 0) return;
      const d = Math.max(0, Number(delay) || 0);
      P.reloading = true;
      P.reloadT = W.reload + d;
      this._magDropped = false;
      this._reloadDelay = d;
      $('ammoBox').classList.add('reloading');
      $('ammoLab').textContent = '장전 중…';
      this.vm.setADS(false);
      this.input.ads = false;
      /* 🎬 지연 시작(에땁 노리쇠) 중에 무기가 바뀌거나 장전이 취소되면 시작하지 않는다 */
      const rid = (this._reloadId = (this._reloadId || 0) + 1);
      const wid = this.weapon;
      const start = () => {
        if (rid !== this._reloadId) return;
        if (!this.P.reloading || this.weapon !== wid) return;
        this.vm.reload();
        if (W.sniper) this.audio.reloadAwp(W.reload);
        else if (W.pistol) this.audio.reloadDeagle(W.reload, this.P.ammo <= 0);
        else if (W.snow) this.audio.reloadSnow(W.reload);
        else this.audio.reload();
      };
      if (d > 0) this._reloadDelayT = setTimeout(start, d * 1000);
      else start();
    }

    updateAmmo() {
      /* 뷰모델도 탄 수를 안다 — 0 발이면 총구 눈덩이를 감춘다 */
      if (this.vm && this.vm.setAmmo) this.vm.setAmmo(this.devOn('infAmmo') ? 99 : this.P.ammo);
      const WM = this.wpn();
      /* 🕷️ 웹 슈터 — 거미줄 무한, 장전 없음 */
      if (WM.web) {
        $('ammoNum').textContent = '∞';
        $('ammoRes').textContent = '';
        $('ammoBox').classList.remove('low');
        $('ammoBox').classList.remove('empty');
        $('ammoBox').classList.remove('reloading');
        return;
      }
      /* 🔪 근접 무기 — 탄약 칸은 비우고 '∞' 만 남긴다 (장전 없음) */
      if (WM.melee) {
        $('ammoNum').textContent = '∞';
        $('ammoRes').textContent = '';
        $('ammoBox').classList.remove('low');
        $('ammoBox').classList.remove('empty');
        $('ammoBox').classList.remove('reloading');
        return;
      }
      if (this.devOn('infAmmo')) {
        $('ammoNum').textContent = '∞';
        $('ammoRes').textContent = '/∞';
        $('ammoBox').classList.remove('low');
        return;
      }
      $('ammoNum').textContent = this.P.ammo;
      $('ammoRes').textContent = this.unlimitedReserve() ? '/∞' : '/' + this.P.reserve;
      $('ammoBox').classList.toggle('low', this.P.ammo <= (WM.pistol ? 2 : (WM.sniper ? 1 : 6)));
      /* 예비탄까지 다 쓴 상태 (예비탄 무제한인 판에서는 해당 없음) */
      if ($('ammoBox')) $('ammoBox').classList.toggle('empty', !this.unlimitedReserve() && this.P.ammo <= 0 && this.P.reserve <= 0);
    }

    /* ============================================================
       ENEMY AI
       ============================================================ */
    /* 적이 표적보다 아래층(골목)에 있을 때 — 옥상까지 올라갈 계단 경로점을 찾아 준다 */
    enemyRoute(e, tgt) {
      const sn = this.world && this.world.stairNav;
      if (!sn || !sn.length) return null;
      const s0 = e.navStair;
      /* 계단 위에서 올라가는 중인가 (밑변 ~ 꼭대기 조금 너머) */
      let onStair = false, along0 = 0;
      if (s0) {
        const rx = e.pos.x - s0.bx, rz = e.pos.z - s0.bz;
        along0 = rx * s0.dirX + rz * s0.dirZ;
        const sd = Math.abs(rx * -s0.dirZ + rz * s0.dirX);
        onStair = sd < s0.width / 2 + 0.7 && along0 > -1.2 && along0 < s0.len + 0.7;
      }
      /* 같은 높이(옥상)에 서 있고 계단 위가 아니면 계단 경로 끝 — 그냥 표적을 쫓는다 */
      if (tgt.pos.y - e.pos.y < 1.0 && !onStair) { e.navStair = null; return null; }
      /* 표적이 다른 높이로 옮겨 갔으면 계단을 다시 고른다 */
      if (e.navStair && Math.abs(e.navStair.topY - tgt.pos.y) > 1.8) e.navStair = null;
      if (!e.navStair) {
        let best = null, bestScore = 1e9;
        for (const s of sn) {
          if (Math.abs(s.topY - tgt.pos.y) > 1.6) continue;   /* 꼭대기 높이가 표적 높이와 맞는 계단만 */
          const db = Math.hypot(s.bx - e.pos.x, s.bz - e.pos.z);
          const dtTop = Math.hypot(s.tx - tgt.pos.x, s.tz - tgt.pos.z);
          const score = db + dtTop * 0.5;
          if (score < bestScore) { bestScore = score; best = s; }
        }
        e.navStair = best;
      }
      const s = e.navStair;
      if (!s) return null;
      const relx = e.pos.x - s.bx, relz = e.pos.z - s.bz;
      const along = relx * s.dirX + relz * s.dirZ;              /* 밑변에서 계단 축으로 오른 거리 */
      const side = Math.abs(relx * -s.dirZ + relz * s.dirX);    /* 계단 축에서 옆으로 벗어난 거리 */
      /* 계단 위(또는 바로 앞) — 계단 축으로 곧장 올라간다 */
      if (side < 0.95 && along > -1.2 && along < s.len - 0.6) {
        return { x: s.tx + s.dirX * 1.2, z: s.tz + s.dirZ * 1.2, climb: true, dirX: s.dirX, dirZ: s.dirZ, s };
      }
      /* 꼭대기 부근 — 먼저 옥상 출구의 x 로 나란히 선 뒤(랜딩 위), 출구로 들어간다 */
      if (along >= s.len - 0.6 && side < s.width / 2 + 4.5) {
        const ex = this.stairExit(s, tgt);
        const needX = Math.abs(e.pos.x - ex.x) > 0.5;
        return { x: ex.x, z: needX ? e.pos.z : ex.z, climb: false, exit: true, dirX: s.dirX, dirZ: s.dirZ, s };
      }
      /* 아직 계단 밑 — 밑변 살짝 뒤쪽에 붙어서 축을 맞춘다 */
      return { x: s.bx - s.dirX * 0.9, z: s.bz - s.dirZ * 0.9, climb: false, dirX: s.dirX, dirZ: s.dirZ, s };
    }

    /* 계단 꼭대기에서 옥상으로 들어가는 지점 (없으면 옥상 높이의 가까운 바닥을 찾는다) */
    stairExit(s, tgt) {
      if (s.exit) return s.exit;
      if (s.exit0) return s.exit0;
      let best = null, bd = 1e9;
      for (let i = 0; i < 16; i++) {
        const a = (i / 16) * Math.PI * 2;
        for (const r of [1.8, 2.8, 3.8]) {
          const x = s.tx + Math.cos(a) * r, z = s.tz + Math.sin(a) * r;
          if (!this.onHighGround(x, z, s.topY, 0.5)) continue;
          const d = Math.hypot(x - tgt.pos.x, z - tgt.pos.z) + r * 0.2;
          if (d < bd) { bd = d; best = { x, z }; }
        }
      }
      s.exit0 = best || { x: s.tx + s.dirX * 1.2, z: s.tz + s.dirZ * 1.2 };
      return s.exit0;
    }
    /* 그 지점이 높이 y 의 바닥(옥상·랜딩) 위인가 */
    onHighGround(x, z, y, r) {
      const cs = this.world.colliders;
      for (let i = 0; i < cs.length; i++) {
        const c = cs[i];
        if (Math.abs(c.maxY - y) > 0.4) continue;
        if (x + r > c.minX && x - r < c.maxX && z + r > c.minZ && z - r < c.maxZ) return true;
      }
      return false;
    }

    updateEnemies(dt) {
      if (this.devOn('freezeAi')) return;
      if (!this.isAuthority) {
        /* clients: smooth received positions */
        for (const e of this.enemies.values()) {
          e.pos.lerp(e.target, Math.min(1, dt * 12));
          e.s.group.position.copy(e.pos);
          e.s.group.rotation.y = e.yaw;
          const sp = e.pos.distanceTo(e.target) * 12;
          e.s.animate(dt, Math.min(sp, 4), true);
        }
        return;
      }

      const targets = this.allPlayerTargets();
      for (const e of this.enemies.values()) {
        if (!e.alive) {
          e.deadT += dt;
          e.s.animate(dt, 0, false);
          if (e.deadT > 6) { this.scene.remove(e.s.group); this.enemies.delete(e.id); }
          continue;
        }
        let tgt = null, tD = 1e9;
        for (const t of targets) {
          const d = e.pos.distanceTo(t.pos);
          if (d < tD) { tD = d; tgt = t; }
        }
        if (!tgt) continue;
        /* ❄️ 얼어 있는 동안은 아무것도 못 한다 — 제자리에 굳은 채 3초 */
        if (e.frozenT > 0) {
          e.frozenT = Math.max(0, e.frozenT - dt);
          if (e.frost) e.frost.visible = e.frozenT > 0;
          if (e.slowT > 0) e.slowT = Math.max(0, e.slowT - dt);
          e.s.animate(dt, 0, false);
          continue;
        }
        if (e.slowT > 0) e.slowT = Math.max(0, e.slowT - dt);
        /* 🕷️ 거미줄에 묶인 동안 — 제자리에 묶인 채 움직이지도 쏘지도 못한다 */
        if (e.webT > 0) {
          e.s.animate(dt, 0, false);
          continue;
        }
        /* ❄️ 눈덩이에 맞은 직후에는 이동 속도가 절반 */
        const baseSpeed = e.speed;
        if (e.slowT > 0) e.speed = baseSpeed * 0.5;
        const dx = tgt.pos.x - e.pos.x, dz = tgt.pos.z - e.pos.z;
        const dist = Math.hypot(dx, dz) || 0.001;
        /* 표적이 옥상·2층처럼 높은 곳에 있으면 계단 경로점으로, 아니면 표적으로 */
        const route = this.enemyRoute(e, tgt);
        const rvx = route ? route.x : tgt.pos.x;
        const rvz = route ? route.z : tgt.pos.z;
        let wx = rvx - e.pos.x, wz = rvz - e.pos.z;
        const udist = Math.hypot(wx, wz) || 0.001;
        wx /= udist; wz /= udist;
        const wantYaw = route ? Math.atan2(wx, wz) : Math.atan2(dx, dz);
        e.yaw = U.angLerp(e.yaw, wantYaw, Math.min(1, dt * 5));
        e.s.group.rotation.y = e.yaw;

        /* movement: natural advance + brief firing pause + diagonal flank (no robotic sine-strafing) */
        const los = this.hasLOS(e.pos.clone().setY(e.pos.y + 1.5), tgt.pos.clone().setY(tgt.pos.y + 1.4));
        if (e.aiT === undefined) { e.aiT = U.rand(0.4, 1.8); e.aiMode = 'adv'; e.flank = (Math.random() < 0.5 ? 1 : -1); }
        e.aiT -= dt;
        if (e.aiT <= 0) {
          if (los && dist < 16 && e.aiMode !== 'hold') {
            e.aiMode = 'hold';
            e.aiT = U.rand(0.55, 1.25);
          } else {
            e.aiMode = (los && dist < 12 && Math.random() < 0.45) ? 'flank' : 'adv';
            if (Math.random() < 0.35) e.flank *= -1;
            e.aiT = U.rand(1.1, 2.2);
          }
        }
        let mvx = 0, mvz = 0;
        if (route) {
          /* 계단 경로 — 계단 위에서는 계단 축으로 곧장 올라가고, 축에서 벗어나면 가운데로 되돌린다 */
          if (route.climb) {
            const s = route.s;
            const sideRaw = (e.pos.x - s.bx) * (-s.dirZ) + (e.pos.z - s.bz) * s.dirX;
            /* p = (-dirZ, dirX) 가 계단의 옆 방향 — 축에서 벗어난 만큼 반대로 밀어 가운데로 모은다 */
            mvx = route.dirX * e.speed * 1.05 + s.dirZ * sideRaw * 3.0;
            mvz = route.dirZ * e.speed * 1.05 - s.dirX * sideRaw * 3.0;
          } else {
            mvx = wx * e.speed * 1.1;
            mvz = wz * e.speed * 1.1;
          }
        } else if (!los || dist > 11) {
          mvx = (dx / dist) * e.speed;
          mvz = (dz / dist) * e.speed;
        } else if (dist < 2.6) {
          mvx = -(dx / dist) * e.speed * 0.55;
          mvz = -(dz / dist) * e.speed * 0.55;
        } else if (e.aiMode === 'adv') {
          mvx = (dx / dist) * e.speed * 0.85 + (-dz / dist) * e.flank * e.speed * 0.22;
          mvz = (dz / dist) * e.speed * 0.85 + (dx / dist) * e.flank * e.speed * 0.22;
        } else if (e.aiMode === 'flank') {
          mvx = (dx / dist) * e.speed * 0.55 + (-dz / dist) * e.flank * e.speed * 0.45;
          mvz = (dz / dist) * e.speed * 0.55 + (dx / dist) * e.flank * e.speed * 0.45;
        } /* else 'hold': stand steady to aim & shoot */

        /* --- 벽에 막히면 0.5초 뒤 옆으로 미끄러져 돌아간다 (벽에 계속 비비지 않게) ---
           계단 위에는 발판이 바로 앞에 있어 "막힘"으로 잡히므로 이때는 우회하지 않는다 */
        if (e.detourT === undefined) e.detourT = 0;
        const want = Math.hypot(mvx, mvz);
        if (!(route && route.climb) && e.detourT <= 0 && want > 0.2) {
          const mux = mvx / want, muz = mvz / want;
          const blocked = !this.world.pointFree(e.pos.x + mux * 1.6, e.pos.z + muz * 1.6, 0.45, e.pos.y);
          /* 실제로 못 나가고 있으면(막혀서 제자리)도 우회 시작 */
          const stuck = (e.stuckT || 0) > 0.5;
          if (blocked || stuck) {
            const px = -muz, pz = mux;
            const lf = this.world.pointFree(e.pos.x + px * 1.9, e.pos.z + pz * 1.9, 0.5, e.pos.y);
            const rf = this.world.pointFree(e.pos.x - px * 1.9, e.pos.z - pz * 1.9, 0.5, e.pos.y);
            /* 양쪽 다 뚫렸으면 가야 할 방향(계단·표적)과 가까운 쪽으로 꺾는다 */
            const dotL = px * wx + pz * wz;
            e.detourDir = (lf !== rf) ? (lf ? 1 : -1) : (Math.abs(dotL) < 0.02 ? (Math.random() < 0.5 ? 1 : -1) : (dotL > 0 ? 1 : -1));
            e.detourT = U.rand(0.8, 1.3);
            e.stuckT = 0;
          }
        }
        if (e.detourT > 0) {
          e.detourT -= dt;
          /* 벽을 따라 미끄러지면서도 가야 할 쪽(계단·표적)으로 조금씩 전진 */
          const px = -wz, pz = wx;
          mvx = px * e.detourDir * e.speed * 1.05 + wx * e.speed * 0.32;
          mvz = pz * e.detourDir * e.speed * 1.05 + wz * e.speed * 0.32;
        }

        /* separation */
        for (const o of this.enemies.values()) {
          if (o === e || !o.alive) continue;
          const ddx = e.pos.x - o.pos.x, ddz = e.pos.z - o.pos.z;
          const d2 = Math.hypot(ddx, ddz);
          if (d2 < 1.5 && d2 > 0.001) { mvx += (ddx / d2) * 2.2; mvz += (ddz / d2) * 2.2; }
        }

        const bx0 = e.pos.x, bz0 = e.pos.z;
        const climbing = !!(route && route.climb);
        this.moveActor(e, mvx, mvz, dt, climbing ? 0.95 : 0);
        /* 계단 위 — 발판 높이를 따라 부드럽게 올라가 발판 코너에 걸려 멈추지 않는다 */
        if (climbing) {
          const s = route.s;
          const rl = e.pos.x - s.bx, rz = e.pos.z - s.bz;
          const rampH = U.clamp((rl * s.dirX + rz * s.dirZ) / s.len, 0, 1) * s.topY;
          if (rampH > e.pos.y) e.pos.y = Math.min(rampH, e.pos.y + 6.5 * dt);
        }
        /* 제자리 걸음 판정 — 막혀서 거의 못 움직였으면 다음 프레임에 우회 */
        const moved = Math.hypot(e.pos.x - bx0, e.pos.z - bz0);
        const wanted = Math.hypot(mvx, mvz) * dt;
        if (!climbing && wanted > 0.012 && moved < wanted * 0.35) e.stuckT = (e.stuckT || 0) + dt;
        else e.stuckT = 0;
        e.s.group.position.copy(e.pos);
        e.s.animate(dt, Math.hypot(mvx, mvz), true);
        e.speed = baseSpeed;

        /* shooting — 총구에서 실제 탄환이 날아간다 (피할 수 있다) */
        e.fireT -= dt;
        if (los && dist < 40 && e.fireT <= 0) {
          e.fireT = e.boss ? U.rand(0.5, 0.95) : U.rand(1.1, 2.3);
          e.s.muzzle();
          this.audio.enemyShot();
          const mz = this.enemyMuzzle(e, tgt.pos.x, tgt.pos.z);
          const aimY = tgt.isLocal ? this.P.pos.y + this.P.eye * 0.92 : tgt.pos.y + 1.25;
          const aim = V3(tgt.pos.x, aimY, tgt.pos.z);
          /* 조준 오차 — 가까울수록 정확, 멀수록 빗나가기 쉽다 */
          const err = (e.boss ? 0.34 : 0.45) + dist * 0.02;
          const ea = U.rand(0, Math.PI * 2), er = Math.sqrt(Math.random()) * err;
          aim.x += Math.cos(ea) * er;
          aim.z += Math.sin(ea) * er;
          aim.y += U.rand(-0.4, 0.5) * Math.max(0.4, err / 0.6);
          const bcol = e.boss ? 0xff3b2f : 0xff7a3a;
          const dir = aim.clone().sub(mz).normalize();
          this.spawnTracer(mz, aim, bcol);
          this.spawnBulletStreak(mz, aim, bcol, { trail: 2.2, speed: 52 });
          if (this.netRole === 'host' && this.net.peerCount && this.net.peerCount() > 0) {
            this.net.broadcast({ t: 'tracer', a: [r2(mz.x), r2(mz.y), r2(mz.z)], b: [r2(aim.x), r2(aim.y), r2(aim.z)], c: bcol, k: 'b' });
          }
          this.enemyBullets.push({
            p: mz.clone(), d: dir, spd: e.boss ? 55 : 46, life: 2.6,
            dmgB: e.boss ? 8 : U.randInt(4, 5), dmgH: e.boss ? 15 : 7,
            by: e.id, fromX: e.pos.x, fromZ: e.pos.z
          });
        }
      }
    }

    /* ============================================================
       적 탄환 — 날아가는 동안에만 피해를 준다 (엄폐·무빙으로 회피 가능)
       ============================================================ */
    updateEnemyBullets(dt) {
      const list = this.enemyBullets;
      for (let i = list.length - 1; i >= 0; i--) {
        const b = list[i];
        b.life -= dt;
        const A = b.p;
        const step = b.spd * dt;
        const B = A.clone().addScaledVector(b.d, step);
        /* 벽·엄폐물에 막히는지 (충돌체 사각형과 직선 교차) */
        let wallT = 1, wallC = null;
        const cs = this.world.colliders;
        for (let k = 0; k < cs.length; k++) {
          const c = cs[k];
          if (c.maxY < A.y && c.maxY < B.y) continue;
          const t = this.segAabbT(A, B, c);
          if (t !== null && t < wallT) { wallT = t; wallC = c; }
        }
        /* 사람 맞았는지 — 벽보다 가까울 때만 */
        const hit = (wallT < 1) ? null : this.bulletHitTarget(A, B);
        if (hit) {
          this.applyBulletDamage(hit, b);
          list.splice(i, 1);
          continue;
        }
        if (wallT < 1) {
          const pt = A.clone().lerp(B, wallT);
          if (Math.random() < 0.5) this.addImpact(pt, b.d.clone().negate());
          this.smokePuff(pt, 1, 0xb9c3cb);
          list.splice(i, 1);
          continue;
        }
        b.p.copy(B);
        if (b.life <= 0 || b.p.y < -2) list.splice(i, 1);
      }
    }

    /* 직선(A→B)과 사각 충돌체의 교차 t (없으면 null) */
    segAabbT(a, b, c) {
      let t0 = 0, t1 = 1;
      const d = [b.x - a.x, b.y - a.y, b.z - a.z];
      const o = [a.x, a.y, a.z];
      const mn = [c.minX, c.minY, c.minZ], mx = [c.maxX, c.maxY, c.maxZ];
      for (let i = 0; i < 3; i++) {
        if (Math.abs(d[i]) < 1e-6) {
          if (o[i] < mn[i] || o[i] > mx[i]) return null;
          continue;
        }
        let ta = (mn[i] - o[i]) / d[i], tb = (mx[i] - o[i]) / d[i];
        if (ta > tb) { const tmp = ta; ta = tb; tb = tmp; }
        if (ta > t0) t0 = ta;
        if (tb < t1) t1 = tb;
        if (t0 > t1) return null;
      }
      return t0;
    }

    /* 원기둥(플레이어) 교차 t */
    segCylT(ax, az, bx, bz, px, pz, r) {
      const dx = bx - ax, dz = bz - az;
      const fx = ax - px, fz = az - pz;
      const a = dx * dx + dz * dz;
      const c = fx * fx + fz * fz - r * r;
      if (c <= 0) return 0;
      if (a < 1e-9) return null;
      const bq = 2 * (fx * dx + fz * dz);
      const disc = bq * bq - 4 * a * c;
      if (disc < 0) return null;
      const sq = Math.sqrt(disc);
      let t = (-bq - sq) / (2 * a);
      if (t < 0) t = (-bq + sq) / (2 * a);
      if (t < 0 || t > 1) return null;
      return t;
    }

    bulletHitTarget(A, B) {
      /* 나 */
      if (!this.P.dead) {
        const h = this.P.prone ? 0.62 : this.P.crouch ? 1.18 : 1.8;
        const t = this.segCylT(A.x, A.z, B.x, B.z, this.P.pos.x, this.P.pos.z, 0.36);
        if (t !== null) {
          const y = A.y + (B.y - A.y) * t;
          const feet = this.P.pos.y;
          if (y >= feet - 0.02 && y <= feet + h) {
            return { local: true, head: y >= feet + h - 0.30 };
          }
        }
      }
      /* 협동·데스매치 상대 (호스트가 피해를 판정한다) */
      if (this.netRole === 'host') {
        for (const [id, rp] of this.remotes) {
          if (rp.dead) continue;
          const h = rp.prone ? 0.62 : rp.crouch ? 1.18 : 1.8;
          const t = this.segCylT(A.x, A.z, B.x, B.z, rp.pos.x, rp.pos.z, 0.38);
          if (t === null) continue;
          const y = A.y + (B.y - A.y) * t;
          const feet = rp.pos.y;
          if (y >= feet - 0.02 && y <= feet + h) {
            return { id, head: y >= feet + h - 0.30 };
          }
        }
      }
      return null;
    }

    applyBulletDamage(hit, b) {
      const dmg = hit.head ? b.dmgH : b.dmgB;
      const fromPos = V3(b.fromX, this.P.pos.y + 1.2, b.fromZ);
      if (hit.local) {
        if (this.P.dead) return;
        this.hurtLocal(dmg, fromPos);
        if (this.netRole === 'host') this.net.broadcast({ t: 'hp', i: 'H', h: this.P.hp });
      } else if (hit.id) {
        const p = this.players.get(hit.id);
        if (p && !p.dead) {
          p.hp = Math.max(0, p.hp - dmg);
          this.net.broadcast({ t: 'hp', i: hit.id, h: p.hp });
          if (p.hp <= 0) this.playerDied(hit.id, 'H');
        }
      }
    }

    allPlayerTargets() {
      const out = [{ pos: this.P.pos, isLocal: true }];
      if (this.netRole === 'host') {
        for (const [id, p] of this.players) {
          if (id === 'H' || p.dead) continue;
          const st = (this.remoteState || {})[id];
          if (st) out.push({ pos: V3(st.x, st.y, st.z), id });
        }
      }
      return out;
    }

    hasLOS(a, b) {
      const dir = b.clone().sub(a);
      const dist = dir.length();
      if (dist < 0.001) return true;
      dir.normalize();
      this.ray.set(a, dir);
      this.ray.far = dist;
      const hits = this.ray.intersectObjects(this.world.rayMeshes, false);
      this.ray.far = 170;
      if (!hits.length) return true;
      return hits[0].distance > dist - 0.4;
    }

    moveActor(e, vx, vz, dt, stepUp) {
      const r = 0.34, stepH = stepUp || 0.55, groundUp = stepH + 0.01;
      e.pos.x += vx * dt;
      for (const c of this.world.colliders) {
        if (c.maxY <= e.pos.y + stepH || c.minY >= e.pos.y + 1.7) continue;
        if (e.pos.x + r > c.minX && e.pos.x - r < c.maxX && e.pos.z + r > c.minZ && e.pos.z - r < c.maxZ) {
          if (e.pos.x > (c.minX + c.maxX) / 2) e.pos.x = c.maxX + r; else e.pos.x = c.minX - r;
        }
      }
      e.pos.z += vz * dt;
      for (const c of this.world.colliders) {
        if (c.maxY <= e.pos.y + stepH || c.minY >= e.pos.y + 1.7) continue;
        if (e.pos.x + r > c.minX && e.pos.x - r < c.maxX && e.pos.z + r > c.minZ && e.pos.z - r < c.maxZ) {
          if (e.pos.z > (c.minZ + c.maxZ) / 2) e.pos.z = c.maxZ + r; else e.pos.z = c.minZ - r;
        }
      }
      /* ground */
      let top = 0;
      for (const c of this.world.colliders) {
        if (e.pos.x + 0.3 > c.minX && e.pos.x - 0.3 < c.maxX && e.pos.z + 0.3 > c.minZ && e.pos.z - 0.3 < c.maxZ) {
          if (c.maxY <= e.pos.y + groundUp && c.maxY > top) top = c.maxY;
        }
      }
      e.pos.y = damp(e.pos.y, top, 10, dt);
    }

    /* ============================================================
       REMOTE PLAYER UPDATE
       ============================================================ */
    updateRemotes(dt) {
      for (const [id, r] of this.remotes) {
        if (!r.dead) {
          r.pos.lerp(r.target, Math.min(1, dt * 11));
          r.s.group.position.copy(r.pos);
          r.yaw = U.angLerp(r.yaw, r.tyaw, Math.min(1, dt * 12));
          r.s.group.rotation.y = r.yaw;
          const d = r.pos.distanceTo(r.target);
          r.s.animate(dt, Math.min(4.5, d * 11), true);
          /* 앉기·엎드리기 자세를 원격 캐릭터에도 반영 */
          const hipsY = r.prone ? 0.34 : r.crouch ? 0.62 : 0.92;
          r.s.hips.position.y = hipsY + Math.abs(Math.cos(r.s.phase * 2.2)) * 0.02 * Math.min(1, d * 11 / 4.2);
          /* 모델 정면이 +Z라 몸의 오른쪽이 로컬 -X — 기울기·엎드림 부호도 그 기준에 맞춘다 */
          r.s.group.rotation.z = (r.lean || 0) * 0.5;
          if (r.prone) r.s.group.rotation.x = 0.35;
          else if (!r.dead) r.s.group.rotation.x = 0;
        } else {
          r.s.animate(dt, 0, false);
        }
      }
    }

    /* ============================================================
       MEDKITS (random map spawns, 20s lifetime, +30 HP)
       ============================================================ */
    spawnMedkit() {
      this.spawnMedkitAt(this.world.randomSpawn(8, this.P.pos), Math.random() < 0.5 ? 'heal' : 'stam');
    }

    spawnMedkitAt(s, kind = 'heal') {
      const g = new THREE.Group();
      const greenRing = new THREE.Mesh(
        new THREE.RingGeometry(0.32, 0.39, 20),
        new THREE.MeshBasicMaterial({ color: 0x22c55e, side: THREE.DoubleSide })
      );
      greenRing.rotation.x = -Math.PI / 2;
      greenRing.position.y = -0.38;
      g.add(greenRing);
      const outlineMat = new THREE.LineBasicMaterial({ color: 0x22c55e, transparent: true, opacity: 0.95 });

      if (kind === 'stam') {
        const can = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.14, 0.44, 12), new THREE.MeshBasicMaterial({ color: 0x0ea5e9 }));
        const band = new THREE.Mesh(new THREE.CylinderGeometry(0.145, 0.145, 0.16, 12), new THREE.MeshBasicMaterial({ color: 0x0f172a }));
        const top = new THREE.Mesh(new THREE.CylinderGeometry(0.135, 0.142, 0.05, 12), new THREE.MeshBasicMaterial({ color: 0xfacc15 }));
        top.position.y = 0.23;
        /* 초록 테두리 — EdgesGeometry로 원통 위·아래 둘레만 (사선 없음) */
        const rimGeo = new THREE.EdgesGeometry(new THREE.CylinderGeometry(0.168, 0.168, 0.48, 12), 40);
        const rim = new THREE.LineSegments(rimGeo, outlineMat);
        g.add(can, band, top, rim);
      } else {
        const box = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.28, 0.34), U.flat(0xf1f5f9));
        const crossH = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.06, 0.36), new THREE.MeshBasicMaterial({ color: 0xe63946 }));
        const crossV = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.20, 0.36), new THREE.MeshBasicMaterial({ color: 0xe63946 }));
        /* 초록 테두리 — EdgesGeometry로 상자 모서리만 (면 대각선 없음) */
        const rimGeo = new THREE.EdgesGeometry(new THREE.BoxGeometry(0.51, 0.33, 0.39));
        const rim = new THREE.LineSegments(rimGeo, outlineMat);
        g.add(box, crossH, crossV, rim);
      }
      g.position.set(s.x, s.y + 0.48, s.z);
      this.scene.add(g);
      this.medkits.push({ mesh: g, kind, baseY: s.y + 0.48, life: 20.0, t: Math.random() * 6.28 });
    }

    updateMedkits(dt) {
      if (this.wave > 0 || this.mode === 'sandbox') {
        this.medkitSpawnT -= dt;
        if (this.medkitSpawnT <= 0) {
          this.medkitSpawnT = U.rand(3.5, 6.5);
          if (this.medkits.length < 6) this.spawnMedkit();
        }
      }
      for (let i = this.medkits.length - 1; i >= 0; i--) {
        const m = this.medkits[i];
        m.life -= dt;
        m.t += dt;
        m.mesh.rotation.y += dt * 1.8;
        m.mesh.position.y = m.baseY + Math.sin(m.t * 3.0) * 0.09;
        if (m.life < 3.0) {
          const s = Math.max(0.1, (Math.sin(m.t * 16) > 0 ? 1.0 : 0.65) * (m.life / 3.0));
          m.mesh.scale.setScalar(s);
        }
        // pickup check
        const needHeal = m.kind === 'heal' && this.P.hp < MAXHP;
        const needStam = m.kind === 'stam' && this.P.stamina < 100;
        if (!this.P.dead && (needHeal || needStam)) {
          const dx = this.P.pos.x - m.mesh.position.x, dz = this.P.pos.z - m.mesh.position.z;
          if (dx * dx + dz * dz < 2.25 && Math.abs(this.P.pos.y - (m.baseY - 0.48)) < 1.6) {
            if (m.kind === 'stam') {
              this.P.stamina = Math.min(100, this.P.stamina + 35);
              this.pushFeed('에너지 드링크 획득! 기력 +35', 'wave');
            } else {
              this.P.hp = Math.min(MAXHP, this.P.hp + 30);
              this.syncHurtBorder();
              this.pushFeed('힐 템 획득! 체력 +30', 'wave');
            }
            this.audio.kill();
            this.scene.remove(m.mesh);
            this.medkits.splice(i, 1);
            continue;
          }
        }
        if (m.life <= 0) {
          this.scene.remove(m.mesh);
          this.medkits.splice(i, 1);
        }
      }
    }

    /* ============================================================
       떨어지는 탄피 · 탄창 · 탄흔
       ============================================================ */
    ejectShell(kind) {
      const cam = this.camera;
      const sniper = kind === 'sniper';
      const pistol = kind === 'pistol';    /* 🔫 데저트 이글 .50 AE 탄피 */
      const right = V3(1, 0, 0).applyQuaternion(cam.quaternion);
      const up = V3(0, 1, 0).applyQuaternion(cam.quaternion);
      const fwd = V3(0, 0, -1).applyQuaternion(cam.quaternion);
      /* 실제 M4A1 약실 배출구 위치에서 튀어나오게 — 뷰모델 총의 배출구
         좌표(리시버 오른쪽)를 그 총의 현재 자세로 변환해 월드 좌표를 얻는다
         (지향·정조준·반동·장전 모션 모두 그대로 따라간다) */
      const p = sniper
        ? new THREE.Vector3(0.032, 0.042, -0.010)     // 🎯 에땁 오른쪽 배출구 (새 리시버 블록)
        : (pistol
          ? new THREE.Vector3(0.030, 0.075, -0.185)   // 🔫 데저트 이글 오른쪽 배출구 (모델 무게중심 보정 포함)
          : new THREE.Vector3(0.0265, 0.0205, -0.2135)); // 🔫 M4A1 리시버 오른쪽
      const gunGroup = sniper ? this.vm.awp : (pistol ? this.vm.deagle : this.vm.gun);
      if (this.vm && gunGroup) {
        gunGroup.updateMatrixWorld(true);
        p.applyMatrix4(gunGroup.matrixWorld);      // 뷰모델 씨은 = 카메라 공간
      }
      cam.updateMatrixWorld(true);
      p.applyMatrix4(cam.matrixWorld);                // 카메라 공간 → 월드
      /* .338 은 5.56 보다 확실히 굵고 길다 */
      const fest = this.festiveGun(sniper ? 'sniper' : 'rifle');
      if (fest) this._initCandyShellMat();
      if (sniper) {
        if (!this._shellGeoSniper) {
          this._shellGeoSniper = new THREE.CylinderGeometry(0.0155, 0.0145, 0.078, 8);
          this._shellMatSniper = new THREE.MeshLambertMaterial({ color: 0xd9ae52 });
        }
      } else if (pistol) {
        if (!this._shellGeoPistol) {
          this._shellGeoPistol = new THREE.CylinderGeometry(0.0072, 0.0068, 0.030, 6);
          this._shellMatPistol = new THREE.MeshLambertMaterial({ color: 0xe4bb62 });
        }
      } else if (!this._shellGeo) {
        this._shellGeo = new THREE.CylinderGeometry(0.0095, 0.0095, 0.036, 6);
        this._shellMat = new THREE.MeshBasicMaterial({ color: 0xe8c46a });
      }
      const m = new THREE.Mesh(sniper ? this._shellGeoSniper : (pistol ? this._shellGeoPistol : this._shellGeo),
        fest ? (sniper ? this._shellMatCandyA : this._shellMatCandyM)
             : (sniper ? this._shellMatSniper : (pistol ? this._shellMatPistol : this._shellMat)));
      m.position.copy(p);
      const rY = U.rand(0, 6.28);
      m.rotation.set(Math.PI / 2, rY, 0);
      this.scene.add(m);
      /* 💥 탄피가 힘차게 — 오른쪽·위로 세게 튀고 빠르게 돈다 */
      const sp = sniper ? 1.3 : 1;
      const out = U.rand(2.9, 4.3) * sp;      // 오른쪽으로
      const rise = U.rand(1.6, 2.5) * sp;     // 위로
      const ahead = U.rand(0.10, 0.55);       // 살짝 앞으로
      const v = V3(
        right.x * out + up.x * rise + fwd.x * ahead,
        right.y * out + up.y * rise + fwd.y * ahead,
        right.z * out + up.z * rise + fwd.z * ahead
      );
      const spin = [U.rand(-26, -16), U.rand(-14, 14), U.rand(-34, -18)];
      this.shellsW.push({ m, v, spin, life: 5.0, floor: false, half: sniper ? 0.017 : (pistol ? 0.0075 : 0.0105), flat: [Math.PI / 2, rY, 0] });
      while (this.shellsW.length > 40) { const o = this.shellsW.shift(); this.scene.remove(o.m); }
    }

    /* 🍬 크리스마스 탄피 재질 — 지팡이 사탕 줄무늬 텍스처 (한 번만 만든다) */
    _initCandyShellMat() {
      if (this._shellMatCandyM) return;
      const c = document.createElement('canvas');
      c.width = 32; c.height = 8;
      const g2 = c.getContext('2d');
      g2.fillStyle = '#f4f1e8'; g2.fillRect(0, 0, 32, 8);
      g2.fillStyle = '#c9202a';
      for (let i = -8; i < 32; i += 8) { g2.beginPath(); g2.moveTo(i, 0); g2.lineTo(i + 4, 0); g2.lineTo(i + 4 + 6, 8); g2.lineTo(i + 6, 8); g2.closePath(); g2.fill(); }
      const tex = new THREE.CanvasTexture(c);
      tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
      tex.repeat.set(2, 1);
      tex.colorSpace = THREE.SRGBColorSpace;
      this._shellMatCandyM = new THREE.MeshLambertMaterial({ map: tex, color: 0xffffff, emissive: 0x3a0a0a });
      /* .338 은 조금 더 붉고 금색이 도는 사탕 (크기는 그대로 커다랗게) */
      this._shellMatCandyA = new THREE.MeshLambertMaterial({ map: tex, color: 0xffe1a8, emissive: 0x40200a });
    }

    dropMagazine() {
      const cam = this.camera;
      const right = V3(1, 0, 0).applyQuaternion(cam.quaternion);
      const up = V3(0, 1, 0).applyQuaternion(cam.quaternion);
      const fwd = V3(0, 0, -1).applyQuaternion(cam.quaternion);
      const p = cam.position.clone().addScaledVector(fwd, 0.5).addScaledVector(right, 0.04).addScaledVector(up, -0.22);
      if (!this._magGeo) {
        this._magGeo = new THREE.BoxGeometry(0.05, 0.17, 0.08);
        this._magMat = new THREE.MeshLambertMaterial({ color: 0x2e333a });
      }
      const m = new THREE.Mesh(this._magGeo, this._magMat);
      m.position.copy(p);
      const rY = U.rand(0, 6.28);
      m.rotation.set(0, rY, Math.PI / 2);
      this.scene.add(m);
      const v = fwd.clone().multiplyScalar(0.55).addScaledVector(right, -0.5).addScaledVector(up, -0.5);
      this.magDrops.push({ m, v, life: 6.0, floor: false, half: 0.028, flat: [0, rY, Math.PI / 2] });
      while (this.magDrops.length > 5) { const o = this.magDrops.shift(); this.scene.remove(o.m); }
    }

    /* ============================================================
       👣 눈 위 발자국 — 발바닥 모양 텍스처 하나 + 미리 만들어 둔 56개 풀
       · 눈 바닥(y < 0.25)을 걸을 때 좌우 번갈아 약 0.52m 간격으로 찍힌다
       · 7초 동안 서서히 옅어지며 사라진다
       ============================================================ */
    footprintTex() {
      if (this._fpTex) return this._fpTex;
      const c = document.createElement('canvas');
      c.width = 64; c.height = 96;
      const g = c.getContext('2d');
      g.clearRect(0, 0, 64, 96);
      const round = (x, y, w, h, r) => {
        g.beginPath();
        if (g.roundRect) g.roundRect(x, y, w, h, r);
        else g.rect(x, y, w, h);
        g.fill();
      };
      /* 눈을 밟아 눌린 자국 — 눈이 살짝 밀려 오른 테두리 + 진한 회청색 홈 */
      g.shadowColor = 'rgba(255,255,255,.55)';
      g.shadowBlur = 5;
      g.fillStyle = 'rgba(255,255,255,.42)';
      round(12, 5, 40, 58, 18);        /* 밀려 올라온 눈 테두리 */
      round(17, 63, 30, 27, 12);
      g.shadowBlur = 0;
      g.fillStyle = 'rgba(103,121,143,.92)';
      round(16, 8, 32, 52, 14);        /* 앞창 */
      round(20, 65, 24, 21, 9);        /* 뒤꿈치 */
      /* 접지면(밑창) 무늬 — 조금 더 진한 선 */
      g.fillStyle = 'rgba(62,78,97,.92)';
      for (let i = 0; i < 4; i++) round(20, 16 + i * 11, 24, 4, 2);
      round(23, 69, 18, 4, 2);
      round(23, 76, 18, 4, 2);
      const t = new THREE.CanvasTexture(c);
      t.colorSpace = THREE.SRGBColorSpace;
      t.anisotropy = 1;
      this._fpTex = t;
      return t;
    }
    initFootprints() {
      if (this._fpPool) return;
      const geo = new THREE.PlaneGeometry(0.22, 0.36);
      const tex = this.footprintTex();
      this._fpPool = [];
      for (let i = 0; i < 56; i++) {
        const mat = new THREE.MeshBasicMaterial({
          map: tex, transparent: true, opacity: 0, depthWrite: false,
          polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2
        });
        const m = new THREE.Mesh(geo, mat);
        m.rotation.x = -Math.PI / 2;
        m.visible = false;
        m.renderOrder = 1;
        this.scene.add(m);
        this.footprints.push({ m, life: 0 });
      }
      this._fpPool = this.footprints;
      this._fpNext = 0;
    }
    stampFootprint(x, y, z, yaw, left) {
      if (!this._fpPool) this.initFootprints();
      const e = this._fpPool[this._fpNext];
      this._fpNext = (this._fpNext + 1) % this._fpPool.length;
      const m = e.m;
      m.position.set(x, y, z);
      /* 바닥에 눕히고 진행 방향으로 돌린 뒤, 좌우 발은 살짝 벌려 찍는다 */
      m.rotation.set(-Math.PI / 2, 0, yaw + (left ? 0.09 : -0.09));
      m.visible = true;
      m.material.opacity = 0.72;
      e.life = 7.0;
    }
    /* 걸을 때 발자국 찍기 — 내 발과 가까운 적 발 */
    updateFootsteps(dt) {
      const P = this.P;
      if (P.dead || !P.onGround || P.pos.y > 0.25) return;
      const speed = Math.hypot(P.vel.x, P.vel.z);
      if (speed < 0.6) return;
      this.fpDist += speed * dt;
      if (this.fpDist < 0.55) return;
      this.fpDist = 0;
      this.fpSide = -this.fpSide;
      const yaw = P.yaw;
      const rx = Math.cos(yaw), rz = -Math.sin(yaw);      /* 오른쪽 방향 */
      this.stampFootprint(
        P.pos.x + rx * 0.14 * this.fpSide,
        P.pos.y + 0.035,
        P.pos.z + rz * 0.14 * this.fpSide,
        yaw, this.fpSide < 0
      );
      /* 가까이서 지나가는 적 발자국도 남긴다 */
      for (const e of this.enemies.values()) {
        if (!e.alive || e.pos.y > 0.25) continue;
        const dx = e.pos.x - P.pos.x, dz = e.pos.z - P.pos.z;
        if (dx * dx + dz * dz > 400) continue;           /* 20m 밖은 건너뜀 */
        const prev = e._fpPrev;
        if (prev) {
          const d = Math.hypot(e.pos.x - prev.x, e.pos.z - prev.z);
          e._fpD = (e._fpD || 0) + d;
          if (e._fpD > 0.62) {
            e._fpD = 0;
            e._fpSide = -(e._fpSide || 1);
            const myaw = Math.atan2(-(e.pos.x - prev.x), -(e.pos.z - prev.z));
            this.stampFootprint(
              e.pos.x + Math.cos(myaw) * 0.13 * e._fpSide,
              e.pos.y + 0.035,
              e.pos.z - Math.sin(myaw) * 0.13 * e._fpSide,
              myaw, e._fpSide < 0
            );
          }
        }
        e._fpPrev = { x: e.pos.x, z: e.pos.z };
      }
    }
    updateFootprints(dt) {
      if (!this._fpPool) return;
      for (let i = 0; i < this._fpPool.length; i++) {
        const e = this._fpPool[i];
        if (e.life <= 0) continue;
        e.life -= dt;
        if (e.life <= 0) {
          e.life = 0;
          e.m.visible = false;
          e.m.material.opacity = 0;
          continue;
        }
        const k = e.life / 7.0;
        e.m.material.opacity = 0.72 * k * k;              /* 천천히 옅어진다 */
      }
    }

    addImpact(point, normal) {
      if (!this._decalGeo) {
        this._decalGeo = new THREE.PlaneGeometry(0.1, 0.1);
        this._decalMat = new THREE.MeshBasicMaterial({
          map: U.tex.hole(), transparent: true, depthWrite: false, opacity: 0.92,
          polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3
        });
      }
      const m = new THREE.Mesh(this._decalGeo, this._decalMat);
      m.position.copy(point).addScaledVector(normal, 0.015);
      m.lookAt(point.clone().add(normal));
      m.renderOrder = 2;
      this.scene.add(m);
      this.decals.push(m);
      while (this.decals.length > 60) { const o = this.decals.shift(); this.scene.remove(o); }
    }

    _updateDropList(list, dt) {
      for (let i = list.length - 1; i >= 0; i--) {
        const d = list[i], m = d.m;
        if (!d.floor) {
          const half = d.half || 0.011;
          const prevY = m.position.y;
          d.v.y -= 12 * dt;
          m.position.addScaledVector(d.v, dt);
          const sn = d.spin;
          m.rotation.x += dt * (sn ? sn[0] : 14);
          m.rotation.y += dt * (sn ? sn[1] : 0);
          m.rotation.z += dt * (sn ? sn[2] : 9);
          /* 바닥면은 '떨어지기 전 높이'로 찾는다 — 한 프레임에 많이 떨어져도
             상자·모래주머니·지붕처럼 높이 올라앉은 바닥을 건너뛰지 않는다 */
          const top = this.surfaceBelow(m.position.x, Math.max(prevY, m.position.y) + 0.02, m.position.z);
          /* 두께의 절반 이상 내려가지 않게 항상 맞춰 준다 (바닥 관통 방지) */
          if (m.position.y <= top + half) {
            m.position.y = top + half;
            d.v.set(0, 0, 0);
            d.floor = true;
            if (d.flat) m.rotation.set(d.flat[0], d.flat[1], d.flat[2]);
          } else if (m.position.y < half) {
            m.position.y = half;
            d.v.set(0, 0, 0);
            d.floor = true;
            if (d.flat) m.rotation.set(d.flat[0], d.flat[1], d.flat[2]);
          }
        }
        d.life -= dt;
        if (d.life <= 0) { this.scene.remove(m); list.splice(i, 1); }
      }
    }
    updateDrops(dt) {
      this._updateDropList(this.shellsW, dt);
      this._updateDropList(this.magDrops, dt);
    }

    /* 개발 검증 — 맵의 모든 프롭(충돌체가 붙은 물건)이 바닥·지붕에
       제대로 앉았는지 확인한다. 뚝 떠 있거나 박혀 있는 것만 돌려준다. */
    auditGrounding() {
      const bad = [];
      const skip = { building: 1, wall: 1, parapet: 1, landing: 1, floor: 1, step: 1, walk: 1, roof: 1 };
      const cs = this.world ? this.world.colliders : [];
      /* 옆 물건에 붙어 있는 것(문 위 인방, 간판 틀 등)은 떠 있는 게 아니다 */
      const attached = (c) => {
        for (const o of cs) {
          if (o === c) continue;
          if (o.maxY <= c.minY + 0.02 || o.minY >= c.maxY - 0.02) continue;
          const touchX = Math.abs(o.maxX - c.minX) < 0.06 || Math.abs(c.maxX - o.minX) < 0.06;
          const touchZ = Math.abs(o.maxZ - c.minZ) < 0.06 || Math.abs(c.maxZ - o.minZ) < 0.06;
          const overX = o.minX < c.maxX && o.maxX > c.minX;
          const overZ = o.minZ < c.maxZ && o.maxZ > c.minZ;
          if ((touchX && overZ) || (touchZ && overX)) return true;
        }
        return false;
      };
      const check = (o) => {
        const c = o.userData && o.userData.collider;
        if (!c || skip[c.kind]) return;
        const cx = (c.minX + c.maxX) / 2, cz = (c.minZ + c.maxZ) / 2;
        const below = this.surfaceBelow(cx, c.minY + 0.02, cz);
        const gap = c.minY - below;
        if (Math.abs(gap) <= 0.08) return;
        if (attached(c)) return;
        bad.push({ kind: c.kind, x: +cx.toFixed(1), z: +cz.toFixed(1), bottom: +c.minY.toFixed(2), surface: +below.toFixed(2), gap: +gap.toFixed(2) });
      };
      if (this.world && this.world.root) this.world.root.traverse(check);
      return bad;
    }

    /* ============================================================
       EFFECTS
       ============================================================ */
    /* 🎄 축제 별가루 — 총구에서 잠깐 반짝 (가벼운 스프라이트 4개) */
    spawnSparkle(point, colors) {
      const g = new THREE.Group();
      const n = 4;
      for (let i = 0; i < n; i++) {
        const c = colors[i % colors.length];
        const sp = new THREE.Sprite(new THREE.SpriteMaterial({
          color: c, transparent: true, opacity: 0.95, depthWrite: false, blending: THREE.AdditiveBlending
        }));
        sp.position.copy(point);
        sp.scale.setScalar(U.rand(0.035, 0.075));
        sp.userData.v = V3(U.rand(-1.4, 1.4), U.rand(-1.0, 1.4), U.rand(-1.4, 0.6));
        g.add(sp);
      }
      this.scene.add(g);
      this.effects.push({ obj: g, life: 0.26, max: 0.26, kind: 'sparkle' });
    }

    spawnTracer(a, b, color) {
      const geo = new THREE.BufferGeometry().setFromPoints([a, b]);
      const mat = new THREE.LineBasicMaterial({ color: color || 0xffd79a, transparent: true, opacity: 0.85 });
      const line = new THREE.Line(geo, mat);
      this.scene.add(line);
      this.effects.push({ obj: line, life: 0.07, max: 0.07, kind: 'tracer' });
    }

    /* ============================================================
       🕷️ 흰 거미줄 줄기 — 손목 장치에서 목표 지점까지 뻗는 흰 줄
       (life 동안 보이고, stick 이면 맞은 자리에 하얀 거미줄 뭉치가 붙는다)
       ============================================================ */
    spawnWebStrand(a, b, opts) {
      const dir = b.clone().sub(a);
      const len = dir.length();
      if (len < 0.05) return null;
      dir.normalize();
      if (!this._webGeo) this._webGeo = new THREE.CylinderGeometry(0.016, 0.010, 1, 6, 1, true);
      const mat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.96, depthWrite: false });
      const m = new THREE.Mesh(this._webGeo, mat);
      m.quaternion.setFromUnitVectors(V3(0, 1, 0), dir);
      m.position.copy(a).addScaledVector(dir, len * 0.5);
      m.scale.set(1, len, 1);
      this.scene.add(m);
      const g = new THREE.Group();
      g.add(m);
      if (opts && opts.stick) {
        /* 맞은 자리에 붙는 하얀 거미줄 뭉치 */
        const splat = new THREE.Mesh(new THREE.SphereGeometry(0.09, 8, 6),
          new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.95, depthWrite: false }));
        splat.position.copy(b);
        splat.scale.set(1, 0.55, 1);
        g.add(splat);
        for (let i = 0; i < 4; i++) {
          const s = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.004, 0.26, 4),
            new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.8, depthWrite: false }));
          const ang = (i / 4) * Math.PI * 2 + 0.4;
          const d = V3(Math.cos(ang), Math.sin(ang) * 0.6, Math.sin(ang)).normalize();
          s.position.copy(b).addScaledVector(d, 0.12);
          s.quaternion.setFromUnitVectors(V3(0, 1, 0), d);
          g.add(s);
        }
      }
      this.scene.add(g);
      const life = (opts && opts.life) || 0.35;
      this.effects.push({ obj: g, kind: 'web', life: life, max: life, from: a.clone(), to: b.clone(), grow: 0 });
      return g;
    }

    /* 적·상대 플레이어가 쏜 총알이 날아오는 게 보이도록
       굵은 예광탄 조각이 총구에서 목표까지 빠르게 미끄러진다 */
    spawnBulletStreak(a, b, color, opts) {
      const dir = b.clone().sub(a);
      const len = dir.length();
      if (len < 0.5) return null;
      dir.normalize();
      if (!this._streakGeo) this._streakGeo = new THREE.CylinderGeometry(0.020, 0.013, 1, 6, 1, true);
      const mat = new THREE.MeshBasicMaterial({
        color: color === undefined ? 0xff7a3a : color, transparent: true, opacity: 0.95,
        blending: THREE.AdditiveBlending, depthWrite: false
      });
      const m = new THREE.Mesh(this._streakGeo, mat);
      const trail = Math.min(len, (opts && opts.trail) || 1.6);
      const speed = (opts && opts.speed) || Math.max(65, len / 0.16);
      m.quaternion.setFromUnitVectors(V3(0, 1, 0), dir);
      m.position.copy(a).addScaledVector(dir, trail * 0.5);
      m.scale.y = trail;
      const wdt = (opts && opts.width) || 1;
      m.scale.x = wdt; m.scale.z = wdt;
      this.scene.add(m);
      const dur = (len + trail) / speed + 0.02;
      this.effects.push({ obj: m, kind: 'streak', life: dur, max: dur, a: a.clone(), dir, len, trail, speed, travel: 0 });
      return m;
    }

    /* 적 총구 위치 (모델의 소총 끝) */
    enemyMuzzle(e, tx, tz) {
      const dx = tx - e.pos.x, dz = tz - e.pos.z;
      const d = Math.hypot(dx, dz) || 1;
      return V3(e.pos.x + (dx / d) * 0.6, e.pos.y + 1.36, e.pos.z + (dz / d) * 0.6);
    }

    sparkBurst(point, normal, count) {
      const n = normal || V3(0, 1, 0);
      const p = point.clone().addScaledVector(n, 0.03);
      const g = new THREE.Group();
      const cnt = count || 5;
      const big = cnt > 8;
      for (let i = 0; i < cnt; i++) {
        const s = new THREE.Sprite(new THREE.SpriteMaterial({
          map: U.tex.smoke(), color: 0xffd9a0, blending: THREE.AdditiveBlending,
          transparent: true, depthWrite: false, opacity: 0.9
        }));
        s.position.copy(p);
        s.scale.setScalar(U.rand(0.05, 0.12) * (big ? 1.5 : 1));
        s.userData.v = V3(U.rand(-1.6, 1.6) * (big ? 1.9 : 1), U.rand(0.3, 2.2) * (big ? 1.5 : 1), U.rand(-1.6, 1.6) * (big ? 1.9 : 1));
        g.add(s);
      }
      const hole = new THREE.Mesh(new THREE.PlaneGeometry(big ? 0.2 : 0.12, big ? 0.2 : 0.12),
        new THREE.MeshBasicMaterial({ map: U.tex.hole(), transparent: true, depthWrite: false }));
      hole.position.copy(p);
      hole.lookAt(p.clone().add(n));
      g.add(hole);
      this.scene.add(g);
      this.effects.push({ obj: g, life: 0.55, max: 0.55, kind: 'spark' });
      return g;
    }

    /* ❄️ 눈덩이가 날아가는 모습 — 살짝 포물선을 그리며 빠르게 날아간다 */
    spawnSnowballShot(a, b) {
      const dir = b.clone().sub(a);
      const dist = dir.length();
      if (dist < 0.25) return null;
      dir.normalize();
      if (!this._sballGeo) this._sballGeo = new THREE.SphereGeometry(0.105, 12, 10);
      const mat = new THREE.MeshLambertMaterial({ color: 0xf4faff, emissive: 0x8fb4d2 });
      const m = new THREE.Mesh(this._sballGeo, mat);
      m.position.copy(a);
      /* 날아가는 동안 뒤로 눈가루 꼬리를 끌고 간다 (흰 눈밭에서도 잘 보이게) */
      m.quaternion.setFromUnitVectors(V3(0, 0, 1), dir);
      const glow = new THREE.Sprite(new THREE.SpriteMaterial({
        map: U.tex.smoke(), color: 0xcfeaff, transparent: true, depthWrite: false,
        opacity: 0.42, blending: THREE.AdditiveBlending
      }));
      glow.scale.setScalar(0.55);
      m.add(glow);
      for (let i = 0; i < 3; i++) {
        const ts = new THREE.Sprite(new THREE.SpriteMaterial({
          map: U.tex.smoke(), color: 0xffffff, transparent: true, depthWrite: false,
          opacity: 0.5 - i * 0.12
        }));
        ts.position.set(0, 0, -0.30 - i * 0.34);
        ts.scale.setScalar(0.13 - i * 0.028);
        m.add(ts);
      }
      this.scene.add(m);
      const speed = 44;                          /* 눈으로 따라갈 수 있는 눈덩이 속도 */
      const dur = Math.min(1.4, dist / speed + 0.02);
      const e = {
        obj: m, kind: 'sball', life: dur + 0.01, max: dur + 0.01,
        a: a.clone(), dir, dist, speed, t: 0, dur, drop: 3.4, burst: 0
      };
      this.effects.push(e);
      return m;
    }

    /* ❄️ 눈이 터지는 연출 — 흰 눈가루 + 굵은 눈덩이 부스러기 */
    snowBurst(point, n) {
      const g = new THREE.Group();
      const count = n || 10;
      for (let i = 0; i < count; i++) {
        const s = new THREE.Sprite(new THREE.SpriteMaterial({
          map: U.tex.smoke(), color: 0xffffff, transparent: true, depthWrite: false, opacity: 0.95
        }));
        s.position.copy(point);
        s.scale.setScalar(U.rand(0.08, 0.20));
        s.userData.v = V3(U.rand(-2.6, 2.6), U.rand(0.4, 3.0), U.rand(-2.6, 2.6));
        s.userData.g = 9;
        g.add(s);
      }
      /* 뭉치던 눈 덩어리가 툭툭 떨어지는 알갱이 */
      for (let i = 0; i < 7; i++) {
        const ch = new THREE.Mesh(new THREE.IcosahedronGeometry(U.rand(0.022, 0.042), 0),
          new THREE.MeshLambertMaterial({ color: 0xf7fbff, emissive: 0x5b768c }));
        ch.position.copy(point);
        ch.userData.v = V3(U.rand(-1.8, 1.8), U.rand(0.8, 3.2), U.rand(-1.8, 1.8));
        ch.userData.g = 10;
        ch.userData.spin = U.rand(-8, 8);
        g.add(ch);
      }
      this.scene.add(g);
      this.effects.push({ obj: g, life: 0.62, max: 0.62, kind: 'snow' });
      return g;
    }

    bloodBurst(point, n) {
      const g = new THREE.Group();
      for (let i = 0; i < (n || 6); i++) {
        const s = new THREE.Sprite(new THREE.SpriteMaterial({
          map: U.tex.smoke(), color: 0xa01818, transparent: true, depthWrite: false, opacity: 0.85
        }));
        s.position.copy(point);
        s.scale.setScalar(U.rand(0.06, 0.16));
        s.userData.v = V3(U.rand(-1.4, 1.4), U.rand(-0.2, 1.8), U.rand(-1.4, 1.4));
        g.add(s);
      }
      this.scene.add(g);
      this.effects.push({ obj: g, life: 0.42, max: 0.42, kind: 'blood' });
      return g;
    }

    /* ============================================================
       🛢️ 드럼통 피격 · 폭발
       ============================================================ */
    /* 총알·눈덩이가 드럼통에 맞았다 */
    hitBarrel(b, point, dmg) {
      if (!b || !b.live) return;
      const d = clamp(Math.round(Number(dmg) || 1), 1, 3);
      this.audio.metal();
      this.addEffect(this.smokePuff(V3(b.x, b.y + 0.78, b.z), 2, 0x9fb6c6));
      if (this.netRole === 'host' || this.netRole === 'client') {
        if (this.isAuthority) this.damageBarrel(b, d, this.myId);
        else this.net.send({ t: 'bhit', i: b.id, d: d });
      } else {
        this.damageBarrel(b, d, this.myId);
      }
    }

    damageBarrel(b, dmg, byId) {
      if (!b || !b.live) return;
      b.hp -= dmg;
      if (b.hp > 0) {
        if (this.netRole === 'host') this.net.broadcast({ t: 'bhp', i: b.id, h: b.hp });
        return;
      }
      this.explodeBarrel(b, byId, true);
    }

    /* 터뜨린다 — 권한(호스트/싱글)이 상태를 바꾸고 피해·연쇄를 처리한다 */
    explodeBarrel(b, byId, broadcast) {
      if (!b || !b.live) return;
      b.live = false; b.hp = 0;
      const pos = V3(b.x, b.y + 0.45, b.z);
      if (this.world && this.world.removeBarrel) this.world.removeBarrel(b);
      if (this.netRole === 'host' && broadcast !== false) {
        this.net.broadcast({ t: 'bexp', i: b.id, x: r2(pos.x), y: r2(pos.y), z: r2(pos.z) });
      }
      this.explosionFX(pos);
      if (this.isAuthority) this.explosionDamage(pos, byId, b);
    }

    /* 반경 6m 거리 비례 피해 — 적 · 나 · (데스매치) 상대 플레이어, 옆 드럼통 연쇄 */
    explosionDamage(pos, byId, src) {
      const R = 6.0;
      const fall = (d) => Math.round(U.lerp(115, 26, clamp(d / R, 0, 1)));
      for (const e of this.enemies.values()) {
        if (!e.alive) continue;
        const d = Math.max(0, e.pos.distanceTo(pos) - 0.35);
        if (d > R) continue;
        this.damageEnemy(e, 'body', byId, fall(d));
      }
      if (!this.P.dead) {
        const d = Math.max(0, this.P.pos.distanceTo(pos) - 0.9);
        if (d <= R) this.hurtLocal(Math.round(fall(d) * 0.55), pos);
      }
      /* 멀티 — 옆에 있는 다른 플레이어도 거리 비례 피해 (호스트가 권한을 갖고 hp를 방송) */
      if (this.netRole === 'host') {
        for (const [id, p] of this.players) {
          if (id === this.myId || p.dead) continue;
          const st = this.remoteState && this.remoteState[id];
          if (!st) continue;
          const d = Math.hypot(st.x - pos.x, (st.y + 1.0) - pos.y, st.z - pos.z);
          if (d > R) continue;
          this.damagePlayer(id, Math.round(fall(d) * 0.55), byId);
        }
      }
      if (!this.world) return;
      for (const o of this.world.barrels) {
        if (o === src || !o.live) continue;
        if (Math.hypot(o.x - pos.x, o.z - pos.z) > 3.4) continue;
        setTimeout(() => {
          if (!this.world || !o.live) return;
          this.explodeBarrel(o, byId, true);
        }, 120);
      }
    }

    /* 화염구 · 충격파 링 · 연기 · 파편 · 섬광 · 폭발음 · 화면 흔들림 */
    explosionFX(pos) {
      const fire = new THREE.Group();
      for (let i = 0; i < 9; i++) {
        const sp = new THREE.Sprite(new THREE.SpriteMaterial({
          map: U.tex.flash(),
          color: i < 4 ? 0xfff4cf : (i < 7 ? 0xffa233 : 0xff5a1a),
          blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, opacity: 0.95
        }));
        sp.position.copy(pos).add(V3(U.rand(-0.45, 0.45), U.rand(-0.25, 0.5), U.rand(-0.45, 0.45)));
        sp.scale.setScalar(U.rand(0.62, 1.15));
        sp.userData.v = V3(U.rand(-2.2, 2.2), U.rand(1.0, 3.6), U.rand(-2.2, 2.2));
        sp.userData.g = 1.5;
        fire.add(sp);
      }
      this.scene.add(fire);
      this.effects.push({ obj: fire, life: 0.44, max: 0.44, kind: 'fire' });

      /* 바닥으로 퍼지는 충격파 링 */
      const ring = new THREE.Mesh(new THREE.RingGeometry(0.34, 0.55, 26),
        new THREE.MeshBasicMaterial({
          color: 0xffc27a, transparent: true, opacity: 0.5, side: THREE.DoubleSide,
          blending: THREE.AdditiveBlending, depthWrite: false
        }));
      ring.rotation.x = -Math.PI / 2;
      ring.position.set(pos.x, 0.06, pos.z);
      this.scene.add(ring);
      this.effects.push({ obj: ring, life: 0.46, max: 0.46, kind: 'shock', grow: 7 });

      /* 검은 연기 */
      const smoke = new THREE.Group();
      for (let i = 0; i < 7; i++) {
        const sp = new THREE.Sprite(new THREE.SpriteMaterial({
          map: U.tex.smoke(), color: i < 2 ? 0x7c756c : 0x57514a,
          transparent: true, depthWrite: false, opacity: 0.42
        }));
        sp.position.copy(pos).add(V3(U.rand(-0.35, 0.35), U.rand(0.05, 0.55), U.rand(-0.35, 0.35)));
        sp.scale.setScalar(U.rand(0.55, 1.0));
        sp.userData.v = V3(U.rand(-1.0, 1.0), U.rand(0.7, 1.8), U.rand(-1.0, 1.0));
        sp.userData.g = 0.35;
        smoke.add(sp);
      }
      this.scene.add(smoke);
      this.effects.push({ obj: smoke, life: 1.25, max: 1.25, kind: 'smoke' });

      /* 튀는 파란 강철 파편 */
      const debris = new THREE.Group();
      for (let i = 0; i < 7; i++) {
        const d = new THREE.Mesh(
          new THREE.BoxGeometry(U.rand(0.035, 0.10), U.rand(0.018, 0.04), U.rand(0.035, 0.12)),
          U.flat(i % 3 === 0 ? 0x1d3a4f : 0x2a6f9c));
        d.position.copy(pos).add(V3(U.rand(-0.2, 0.2), U.rand(-0.2, 0.3), U.rand(-0.2, 0.2)));
        d.userData.v = V3(U.rand(-4.5, 4.5), U.rand(3.0, 7.5), U.rand(-4.5, 4.5));
        d.userData.g = 16;
        d.userData.spin = U.rand(-14, 14);
        debris.add(d);
      }
      this.scene.add(debris);
      this.effects.push({ obj: debris, life: 1.15, max: 1.15, kind: 'debris' });

      /* 짧은 섬광 */
      const lf = new THREE.PointLight(0xffb066, 0, 15, 2);
      lf.position.set(pos.x, pos.y + 0.35, pos.z);
      this.scene.add(lf);
      this.effects.push({ obj: lf, life: 0.20, max: 0.20, kind: 'flashlight', peak: 3 });

      this.audio.explosion();
      if (this.settings.shake) {
        const d = this.camera.position.distanceTo(pos);
        this.shake = Math.min(0.85, this.shake + Math.max(0.08, 0.75 - d * 0.05));
      }
    }

    /* ============================================================
       ☢️ 데브 핵폭탄 — 하늘에서 폭탄이 떨어져 마을을 지운다
       ============================================================ */
    devNuke() {
      if (this.mode !== 'sandbox') { this.toast('핵폭탄은 개발 샌드박스에서만 쓸 수 있어요'); return; }
      if (this.nukeActive) { this.toast('아직 핵폭탄이 떨어지는 중…'); return; }
      this.audio.init();
      const fwd = V3(-Math.sin(this.P.yaw), 0, -Math.cos(this.P.yaw));
      const pos = this.P.pos.clone().addScaledVector(fwd, 26);
      const b = this.world && this.world.bounds;
      if (b) { pos.x = clamp(pos.x, b.x0 + 3, b.x1 - 3); pos.z = clamp(pos.z, b.z0 + 3, b.z1 - 3); }
      pos.y = this.world && this.world.groundHeightAt ? this.world.groundHeightAt(pos.x, pos.z) : 0;
      /* 손님(클라이언트)은 직접 판정하지 않고 방장에게 요청한다 */
      if (this.netRole === 'client') {
        this.net.send({ t: 'nuke', x: r2(pos.x), z: r2(pos.z) });
        this.toast('☢️ 핵폭탄 투하 요청을 방장에게 보냈어요');
        return;
      }
      this.launchNuke(pos, { authority: true, broadcast: this.netRole === 'host', dir: { x: fwd.x, z: fwd.z } });
    }

    /* 낙하 시작 — 경고 사이렌 · 폭탄 · 착탄하면 nukeBlast 로 */
    launchNuke(pos, opts) {
      opts = opts || {};
      this.nukeActive = true;
      this.audio.init();
      this.audio.nukeSiren();
      this.pushFeed('☢️ 핵폭탄 투하', 'wave');
      /* 멀티 — 방장이 좌표를 방송해 모두가 같은 폭탄을 본다 */
      if (opts.broadcast && this.netRole === 'host') this.net.broadcast({ t: 'nuke', x: r2(pos.x), z: r2(pos.z) });
      const bomb = this.buildNukeBomb();
      /* 화면 위쪽에서 날아와 앞쪽 지면에 곤두박질 — 방향을 모르면 수직 낙하 */
      const dx = (opts.dir && opts.dir.x) || 0, dz = (opts.dir && opts.dir.z) || 0;
      const fx = pos.x + dx * 20, fz = pos.z + dz * 20;
      const fy = pos.y + 14;
      bomb.position.set(fx, fy, fz);
      this.scene.add(bomb);
      this.effects.push({
        obj: bomb, life: 2.6, max: 2.6, kind: 'nukeBomb',
        t: 0, dur: 2.1, fx, fy, fz, tx: pos.x, ty: pos.y + 0.3, tz: pos.z, trailT: 0, opts
      });
    }

    /* 떨어지는 폭탄 3D 모델 — -Y(땅) 쪽이 코, 위가 꼬리날개 */
    buildNukeBomb() {
      const g = new THREE.Group();
      const shell = new THREE.MeshLambertMaterial({ color: 0xdde4ea, emissive: 0x1c2229 });
      const dark = U.flat(0x8b949c);
      const body = new THREE.Mesh(new THREE.CylinderGeometry(0.46, 0.46, 2.4, 16), shell);
      g.add(body);
      const nose = new THREE.Mesh(new THREE.ConeGeometry(0.46, 1.0, 16), shell);
      nose.position.y = -1.7; nose.rotation.x = Math.PI; g.add(nose);
      const stripe = new THREE.Mesh(new THREE.CylinderGeometry(0.468, 0.468, 0.28, 16), U.flat(0xc0392b));
      stripe.position.y = 0.4; g.add(stripe);
      for (let i = 0; i < 4; i++) {
        const fin = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.72, 0.9), dark);
        fin.position.y = 1.0;
        fin.rotation.y = (i / 4) * Math.PI * 2;
        fin.translateZ(0.6);
        g.add(fin);
      }
      const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.13, 8, 6), new THREE.MeshBasicMaterial({ color: 0xff4a3a }));
      lamp.position.y = 1.42; g.add(lamp);
      g.traverse(o => { if (o.isMesh) o.frustumCulled = false; });
      return g;
    }

    /* ☢️ 착탄 — 섬광 · 화염구 · 충격파 링 · 버섯구름 · (권한이면) 전멸 피해 */
    nukeBlast(pos, opts) {
      opts = opts || {};
      this.nukeActive = false;
      this.audio.nukeBoom();
      this.pushFeed('☢️ 핵폭발', 'wave');

      /* 화면을 하얗게 태우는 섬광 (CSS 오버레이) */
      const fl = $('nukeFlash');
      if (fl) { fl.classList.remove('on'); void fl.offsetWidth; fl.classList.add('on'); }

      /* 화염구 — 하얀 중심에서 주황으로 번지는 구체들 */
      const fire = new THREE.Group();
      for (let i = 0; i < 14; i++) {
        const r = i < 5 ? U.rand(0.7, 1.2) : U.rand(1.0, 1.9);
        const c = i < 4 ? 0xfff6d8 : (i < 9 ? 0xffb14a : 0xff6a1e);
        const m = new THREE.Mesh(new THREE.SphereGeometry(r, 12, 9), new THREE.MeshBasicMaterial({
          color: c, transparent: true, opacity: 0.92, depthWrite: false, blending: THREE.AdditiveBlending
        }));
        const a = U.rand(0, Math.PI * 2), rad = U.rand(0, 1.8);
        m.position.set(Math.cos(a) * rad, U.rand(0.2, 2.2), Math.sin(a) * rad);
        m.frustumCulled = false;
        fire.add(m);
      }
      fire.position.copy(pos);
      this.scene.add(fire);
      this.effects.push({ obj: fire, life: 1.35, max: 1.35, kind: 'nukeFire', baseY: pos.y });

      /* 바닥으로 퍼지는 충격파 링 3겹 */
      const rings = [[0.9, 78, 1.5, 0xfff0c8], [1.6, 52, 1.9, 0xffc06a], [2.4, 34, 2.4, 0xff8a3c]];
      rings.forEach(([r0, grow, life, col], i) => {
        const ring = new THREE.Mesh(new THREE.RingGeometry(r0, r0 + 0.35, 44), new THREE.MeshBasicMaterial({
          color: col, transparent: true, opacity: 0.55, side: THREE.DoubleSide,
          blending: THREE.AdditiveBlending, depthWrite: false
        }));
        ring.rotation.x = -Math.PI / 2;
        ring.position.set(pos.x, pos.y + 0.06 + i * 0.02, pos.z);
        ring.frustumCulled = false;
        this.scene.add(ring);
        this.effects.push({ obj: ring, life, max: life, kind: 'shock', grow });
      });

      /* 3D 버섯구름 — 기둥이 솟고 갓이 부푼다 */
      const cloud = new THREE.Group();
      const mats = [];
      const mkMat = (o) => { const m = new THREE.MeshBasicMaterial(o); mats.push({ m, o: o.opacity }); return m; };
      const stem = new THREE.Mesh(new THREE.CylinderGeometry(2.4, 1.5, 11, 16, 1, true),
        mkMat({ color: 0xe8c9a2, transparent: true, opacity: 0.42, depthWrite: false, side: THREE.DoubleSide }));
      stem.position.y = 5.5; stem.frustumCulled = false; cloud.add(stem);
      const cap = new THREE.Group();
      for (let i = 0; i < 14; i++) {
        const ang = (i / 14) * Math.PI * 2, rad = i < 7 ? 3.4 : 6.0;
        const s = new THREE.Mesh(new THREE.SphereGeometry(U.rand(1.0, 1.9), 12, 9), mkMat({
          color: i % 3 === 0 ? 0xffe8c4 : (i % 3 === 1 ? 0xff8a34 : 0xd8481a),
          transparent: true, opacity: 0.82, depthWrite: false
        }));
        s.position.set(Math.cos(ang) * rad, U.rand(-0.7, 0.9), Math.sin(ang) * rad);
        s.frustumCulled = false;
        cap.add(s);
      }
      const dome = new THREE.Mesh(new THREE.SphereGeometry(4.4, 16, 12), mkMat({
        color: 0xfff0cf, transparent: true, opacity: 0.34, depthWrite: false, blending: THREE.AdditiveBlending
      }));
      dome.position.y = 1.5; dome.scale.set(1, 0.55, 1); dome.frustumCulled = false; cap.add(dome);
      cap.position.y = 7.5; cloud.add(cap);
      cloud.position.copy(pos);
      this.scene.add(cloud);
      this.effects.push({ obj: cloud, life: 6.2, max: 6.2, kind: 'nukeCloud', stem, cap, mats });

      /* 하늘을 태우는 큰 빛 + 땅에 남는 그을음 */
      const lf = new THREE.PointLight(0xffd0a0, 0, 95, 2);
      lf.position.set(pos.x, pos.y + 5, pos.z);
      this.scene.add(lf);
      this.effects.push({ obj: lf, life: 0.6, max: 0.6, kind: 'flashlight', peak: 11 });

      const scorch = new THREE.Mesh(new THREE.CircleGeometry(11, 30), new THREE.MeshBasicMaterial({
        color: 0x120b07, transparent: true, opacity: 0.45, depthWrite: false
      }));
      scorch.rotation.x = -Math.PI / 2;
      scorch.position.set(pos.x, pos.y + 0.035, pos.z);
      scorch.frustumCulled = false;
      this.scene.add(scorch);
      this.effects.push({ obj: scorch, life: 9, max: 9, kind: 'scorch' });

      /* 화면 흔들림 — 맞아도 죽지 않고 구경할 수 있게 */
      this.shake = Math.min(1.15, Math.max(this.shake, 1.0));

      /* 피해 — 권한(호스트·싱글·샌드박스)만. 폭탄을 떨군 나는 맞지 않는다 */
      if (opts.authority) {
        const byId = opts.byId || this.myId;
        let n = 0;
        for (const e of this.enemies.values()) {
          if (!e.alive) continue;
          this.damageEnemy(e, 'body', byId, 99999);
          n++;
        }
        if (n) this.pushFeed('☢️ 적 ' + n + '명 소멸', 'kill');
        /* 폭발 반경 안의 플레이어(나·협동 팀원)는 일부로 건드리지 않는다 — 맞고 죽지 않고 구경 */
      }
    }

    smokePuff(point, n, color) {
      const g = new THREE.Group();
      for (let i = 0; i < (n || 3); i++) {
        const s = new THREE.Sprite(new THREE.SpriteMaterial({
          map: U.tex.smoke(), color: color || 0xb9c3cb, transparent: true, depthWrite: false, opacity: 0.55
        }));
        s.position.copy(point);
        s.scale.setScalar(U.rand(0.10, 0.22));
        s.userData.v = V3(U.rand(-0.7, 0.7), U.rand(0.4, 1.4), U.rand(-0.7, 0.7));
        s.userData.g = 0.6;
        g.add(s);
      }
      this.scene.add(g);
      this.effects.push({ obj: g, life: 0.6, max: 0.6, kind: 'smoke' });
      return g;
    }

    addEffect(obj) { return obj; }

    updateEffects(dt) {
      for (let i = this.effects.length - 1; i >= 0; i--) {
        const e = this.effects[i];
        e.life -= dt;
        const k = Math.max(0, e.life / e.max);
        if (e.kind === 'sparkle') {
          e.obj.children.forEach((sp) => {
            sp.position.addScaledVector(sp.userData.v, dt * 0.6);
            sp.userData.v.y -= 2.4 * dt;
            sp.material.opacity = k * 0.95;
          });
        } else if (e.kind === 'web') {
          /* 거미줄이 손목에서 목표로 빠르게 뻗고, 끝에서 사라진다 */
          e.grow = Math.min(1, e.grow + dt * 9);
          const grow = e.grow;
          const p = (e.obj.children[0]);
          if (p && p.material) p.material.opacity = Math.min(0.96, k * 3) * (grow > 0.02 ? 1 : 0);
          e.obj.children.forEach((c, i) => {
            if (i > 0 && c.material) c.material.opacity = Math.min(0.95, k * 3.2) * grow;
          });
        } else if (e.kind === 'tracer') {
          e.obj.material.opacity = k * 0.85;
        } else if (e.kind === 'streak') {
          e.travel += e.speed * dt;
          const head = Math.min(e.travel, e.len);
          const tail = Math.max(0, e.travel - e.trail);
          const vis = Math.max(0.01, head - tail);
          e.obj.scale.y = vis;
          e.obj.position.copy(e.a).addScaledVector(e.dir, (head + tail) * 0.5);
          e.obj.material.opacity = 0.95 * Math.min(1, k * 3);
          if (e.travel - e.trail > e.len) e.life = 0;
        } else if (e.kind === 'sball') {
          /* ❄️ 눈덩이 비행 — 날아가다 살짝 떨어지고, 명중하면 눈이 터진다 */
          e.t += dt;
          const d = Math.min(e.dist, e.speed * e.t);
          e.obj.position.copy(e.a).addScaledVector(e.dir, d);
          e.obj.position.y -= 0.5 * e.drop * e.t * e.t;
          if (e.t >= e.dur) {
            e.life = 0;
            if (!e.burst) { e.burst = 1; this.addEffect(this.snowBurst(e.obj.position.clone(), 11)); }
          }
        } else if (e.kind === 'shock') {
          const p = 1 - k;
          const sc = 1 + p * e.grow;
          e.obj.scale.set(sc, sc, 1);
          e.obj.material.opacity = k * 0.85;
        } else if (e.kind === 'scorch') {
          e.obj.material.opacity = 0.45 * Math.min(1, k * 2.2);
        } else if (e.kind === 'nukeBomb') {
          /* 화면 위에서 점점 빨라지며 날아와 앞쪽 지면에 꽂힌다 · 연기 자욱 */
          e.t += dt;
          const p = Math.min(1, e.t / e.dur);
          const nx = U.lerp(e.fx, e.tx, p), nz = U.lerp(e.fz, e.tz, p);
          const ny = U.lerp(e.fy, e.ty, p * p);
          e.obj.position.set(nx, ny, nz);
          e.obj.rotation.y += dt * 1.1;
          e.trailT -= dt;
          if (e.trailT <= 0 && p < 0.97) {
            e.trailT = 0.05;
            this.smokePuff(V3(nx + U.rand(-0.25, 0.25), ny + 1.5, nz + U.rand(-0.25, 0.25)), 1, 0xdde3e8);
          }
          if (p >= 1) {
            e.life = 0;
            this.scene.remove(e.obj);
            this.nukeBlast(V3(e.tx, e.ty, e.tz), e.opts);
          }
        } else if (e.kind === 'nukeFire') {
          const p = 1 - k;
          e.obj.scale.setScalar(0.8 + p * 1.9);
          e.obj.position.y = e.baseY + p * 3.4;
          const fade = p < 0.45 ? 1 : Math.max(0, 1 - (p - 0.45) / 0.55);
          e.obj.children.forEach(c => { if (c.material) c.material.opacity = 0.92 * fade; });
        } else if (e.kind === 'nukeCloud') {
          const p = 1 - k;
          const rise = Math.min(1, p * 2.2);
          e.cap.position.y = 4.5 + rise * 7.5;
          e.cap.scale.setScalar(0.45 + rise * 1.0);
          e.stem.scale.set(0.4 + rise * 0.9, 0.35 + rise * 0.9, 0.4 + rise * 0.9);
          e.stem.position.y = 2 + rise * 4.0;
          const fade = p < 0.55 ? 1 : Math.max(0, 1 - (p - 0.55) / 0.45);
          for (const it of e.mats) it.m.opacity = it.o * fade;
        } else if (e.kind === 'flashlight') {
          e.obj.intensity = e.peak * k * k;
        } else {
          e.obj.children.forEach(c => {
            if (c.userData.v) {
              c.userData.v.y -= (c.userData.g === undefined ? 6 : c.userData.g) * dt;
              c.position.addScaledVector(c.userData.v, dt);
              if (c.userData.spin) {
                c.rotation.x += c.userData.spin * dt;
                c.rotation.z += c.userData.spin * dt * 0.7;
              }
            }
            if (c.material) c.material.opacity = k;
            if (e.kind !== 'smoke' || c.userData.v === undefined) {
              c.scale.multiplyScalar(1 + dt * (e.kind === 'fire' ? 2.4 : 1.6));
            } else {
              c.scale.multiplyScalar(1 + dt * 1.1);
            }
          });
        }
        if (e.life <= 0) {
          this.scene.remove(e.obj);
          if (e.kind === 'shock' || e.kind === 'debris' || e.kind === 'nukeFire' || e.kind === 'nukeCloud' || e.kind === 'nukeBomb' || e.kind === 'scorch') {
            e.obj.traverse(o => { if (o.geometry) o.geometry.dispose(); });
          }
          e.obj.traverse(o => { if (o.material) o.material.dispose && o.material.dispose(); });
          this.effects.splice(i, 1);
        }
      }
    }

    /* 💀 사망 비명 음량 — 내 위치에서 먼 곳은 작게 (0.12 ~ 0.62) */
    deathScreamAt(pos) {
      let v = 0.55;
      if (pos && this.P && this.P.pos) {
        const d = Math.hypot(pos.x - this.P.pos.x, pos.z - this.P.pos.z);
        v = Math.max(0.12, Math.min(0.62, 0.62 - d * 0.011));
      }
      this.audio.deathScream(v);
    }

    hitFeedback(head) {
      const hm = $('hitmark');
      hm.classList.add('on');
      hm.classList.toggle('head', !!head);
      clearTimeout(this._hitT);
      this._hitT = setTimeout(() => hm.classList.remove('on'), 110);
      if (head) this.audio.headshot(); else this.audio.hit();
    }

    showKillMark() {
      const k = $('killmark');
      k.classList.add('on');
      clearTimeout(this._killT);
      this._killT = setTimeout(() => k.classList.remove('on'), 650);
    }

    pushFeed(txt, cls) {
      if (!txt) return;
      const d = document.createElement('div');
      if (cls) d.className = cls;
      d.innerHTML = txt;
      $('feed').prepend(d);
      setTimeout(() => { d.style.opacity = '0'; setTimeout(() => d.remove(), 400); }, 3600);
      while ($('feed').children.length > 6) $('feed').lastChild.remove();
    }

    hurtBase() {
      if (this.P.dead) return 0.72;
      return this.P.hp < MAXHP * 0.5 ? clamp((MAXHP * 0.5 - this.P.hp) / (MAXHP * 0.5), 0, 1) * 0.68 : 0;
    }

    syncHurtBorder() {
      $('hurt').style.opacity = this.hurtBase();
    }

    hurtLocal(dmg, fromPos) {
      if (this.P.dead) return;
      if (this.devOn('god')) return;
      this.P.hp = Math.max(0, this.P.hp - dmg);
      this.audio.hurt();
      const base = this.hurtBase();
      $('hurt').style.opacity = Math.min(0.92, base + 0.28 + dmg / 40);
      clearTimeout(this._hurtT);
      this._hurtT = setTimeout(() => { $('hurt').style.opacity = this.hurtBase(); }, 200);
      if (this.settings.shake) this.shake = Math.min(0.4, this.shake + 0.16);
      this.updateHP();
      if (fromPos) {
        const dx = fromPos.x - this.P.pos.x, dz = fromPos.z - this.P.pos.z;
        const sy = Math.sin(this.P.yaw), cy = Math.cos(this.P.yaw);
        const fwd = dx * (-sy) + dz * (-cy);
        const right = dx * cy + dz * (-sy);
        const deg = Math.atan2(right, fwd) * (180 / Math.PI);
        const dir = $('dmgdir');
        const ind = document.createElement('div');
        ind.style.cssText = `position:absolute;inset:0;display:grid;place-items:center;pointer-events:none;transform:rotate(${deg.toFixed(1)}deg);transition:opacity .45s ease;opacity:1;`;
        ind.innerHTML = `<div style="width:52px;height:14px;margin-top:-175px;background:linear-gradient(180deg,#ff2a2a,rgba(255,42,42,.35));clip-path:polygon(50% 0%,100% 100%,76% 100%,50% 42%,24% 100%,0% 100%);filter:drop-shadow(0 0 10px rgba(255,35,35,.95));"></div>`;
        dir.appendChild(ind);
        setTimeout(() => { ind.style.opacity = '0'; }, 550);
        setTimeout(() => { ind.remove(); }, 1050);
      }
      if (this.P.hp <= 0) {
        this.localDied();
        if (this.netRole === 'host') this.playerDied('H', null);
      }
    }

    updateHP() {
      $('hpNum').textContent = Math.max(0, Math.round(this.P.hp));
      const f = $('hpFill');
      f.style.width = clamp((this.P.hp / MAXHP) * 100, 0, 100) + '%';
      f.classList.toggle('low', this.P.hp <= MAXHP * 0.4 && this.P.hp > MAXHP * 0.2);
      f.classList.toggle('crit', this.P.hp <= MAXHP * 0.2);
      if ($('stamNum')) $('stamNum').textContent = Math.max(0, Math.round(this.P.stamina));
      const sf = $('stamFill');
      if (sf) {
        sf.style.width = Math.max(0, this.P.stamina) + '%';
        sf.classList.toggle('low', this.P.stamina <= 30);
      }
    }

    /* ============================================================
       SCOREBOARD
       ============================================================ */
    renderScoreboard() {
      const body = $('sbBody');
      body.innerHTML = '';
      const rows = [...this.players.entries()];
      if (!rows.some(r => r[0] === this.myId)) rows.unshift([this.myId, { name: this.P.name, hp: this.P.hp, kills: this.P.kills, deaths: this.P.deaths }]);
      const teamMode = (this.mode === 'dm' && this.dmTeamMode);
      /* 팀전 — 레드 팀부터, 팀 안에서는 킬 순서 */
      if (teamMode) rows.sort((a, b) => {
        const ta = this.teamOf(a[0]) === 'red' ? 0 : 1, tb = this.teamOf(b[0]) === 'red' ? 0 : 1;
        if (ta !== tb) return ta - tb;
        return (b[1].kills || 0) - (a[1].kills || 0);
      });
      else rows.sort((a, b) => (b[1].kills || 0) - (a[1].kills || 0));
      for (const [id, p] of rows) {
        const tr = document.createElement('tr');
        if (id === this.myId) tr.className = 'me';
        tr.innerHTML = '<td>' + (teamMode ? this.teamTagHtml(id) : '') + escapeHtml(p.name || '?') + (id === this.myId ? ' (나)' : '') + '</td>' +
          '<td>' + (p.kills || 0) + '</td><td>' + (p.deaths || 0) + '</td>' +
          '<td>' + (id === this.myId ? Math.max(0, Math.round(this.P.hp)) : (p.dead ? 0 : (p.hp ?? MAXHP))) + '</td>';
        body.appendChild(tr);
      }
      $('sbFoot').textContent = (this.mode === 'dm' && this.dmTeamMode)
        ? ('팀 데스매치 · ' + DM_TEAM_KILLS + '킬 선취 · 아군 오사 없음')
        : this.mode === 'dm' ? '데스매치 · 서로 사격 가능'
        : this.mode === 'sb' ? '눈싸움 · 스노우볼 건 대전'
        : this.mode === 'solo' ? '싱글 웨이브' : '협동 웨이브';
    }
    updateScoreboard(list) {
      list.forEach(p => {
        const r = this.players.get(p.i);
        if (r) { r.kills = p.k; r.deaths = p.d; }
      });
    }

    /* ============================================================
       LOOP
       ============================================================ */
    resize() {
      const w = window.innerWidth, h = window.innerHeight;
      this.renderer.setSize(w, h, false);
      this.camera.aspect = w / h;
      this.camera.updateProjectionMatrix();
      if (this.lobby) {
        this.lobby.camera.aspect = w / h;
        this.lobby.camera.updateProjectionMatrix();
      }
      this.vm.resize(w / h);
      if (U.isTouch() && h > w * 1.15 && (this.state === 'menu' || this.state === 'lobby')) {
        $('rotate').classList.add('on');
      } else {
        $('rotate').classList.remove('on');
      }
    }

    loop() {
      requestAnimationFrame(this.loop);
      const dt = Math.min(0.05, this.clock.getDelta());
      this.update(dt);
      this.render();

      this.frameCount++;
      this.fpsT += dt;
      if (this.fpsT > 0.7) {
        this.lastFps = this.frameCount / this.fpsT;
        this.frameCount = 0; this.fpsT = 0;
        if (this.state === 'playing') {
          $('fpsNum') && ($('fpsNum').textContent = Math.round(this.lastFps));
          if (this.lastFps < 42) {
            this.lowQualityT += 0.7;
            if (this.lowQualityT > 2.5 && this.qualityStep < 2) {
              this.qualityStep++;
              this.lowQualityT = 0;
              this.applyGfx(true);
            }
          } else this.lowQualityT = 0;
        }
      }
    }

    update(dt) {
      if (this.state === 'lobby') { this.updateLobby(dt); return; }
      if (this.state === 'menu') { this.renderMenuScene(dt); return; }
      if (this.state === 'paused') {
        this.vm.update(dt, 0, 0, 0);
        return;
      }
      if (this.state === 'over') { this.updateEffects(dt); return; }

      /* playing */
      this.syncChatVisible();
      this.updatePlayer(dt);
      this.updateWebStates(dt);
      this.updateEnemies(dt);
      this.updateRemotes(dt);
      this.updateWaves(dt);
      this.updateDmPrep(dt);
      this.updateMedkits(dt);
      this.updateEffects(dt);
      this.updateDrops(dt);
      this.updateFootsteps(dt);
      this.updateFootprints(dt);
      this.updateSupplyDrops(dt);
      this.updateEnemyBullets(dt);
      this.updateRevive(dt);
      this.updateShopNpc(dt);
      this.onSnapshotTick(dt);
      this.world.updateSnow(dt, this.P.pos.x, this.P.pos.z);
      this.updateMinimap(dt);
      this.vm.update(dt, Math.min(1, Math.hypot(this.P.vel.x, this.P.vel.z) / 4.0), this.mouseDX || 0, this.mouseDY || 0);
      this.mouseDX = 0; this.mouseDY = 0;

      if (performance.now() - this.lastHud > 100) {
        this.lastHud = performance.now();
        this.updateHP();
        this.updateAmmo();
        const WH = this.wpn();
        if (WH.melee) {
          $('ammoLab').textContent = '근접 무기 · 뒤에서 찌르면 즉사';
        } else if (WH.web) {
          $('ammoLab').textContent = '거미줄 · 무한 (재장전 없음)';
        } else if (this.P.reloading) {
          $('ammoLab').textContent = (WH.snow ? '눈덩이 뭉치는 중… ' : '장전 중… ') + Math.max(0, this.P.reloadT).toFixed(1) + 's';
        } else if (this.P.reserve <= 0 && !this.unlimitedReserve() && this.P.ammo <= (WH.snow ? 2 : (WH.sniper ? 1 : 6))) {
          $('ammoLab').textContent = '예비탄 없음';
        } else if (this.P.ammo <= (WH.snow ? 2 : (WH.sniper ? 1 : 6))) {
          $('ammoLab').textContent = this.P.ammo === 0 ? (WH.snow ? '눈덩이 없음 · R' : '탄창 비었음 · R') : '탄약 부족';
        } else {
          $('ammoLab').textContent = WH.ammo + ' · 장전됨';
        }
        if (this.mode === 'dm' || this.mode === 'sb') {
          this.syncMatchHud();
        }
        /* ⏭ 웨이브 스킵 버튼·찬성 인원 표시 갱신 */
        this.updateSkipUI();
      }
    }

    /* ============================================================
       🗺 미니맵 — 내 주변 벽·건물 + 적(빨강) + 팀원(파랑)
       · 대전(PvP·눈싸움)에서는 적 플레이어 위치를 절대 보여 주지 않는다
       · 설정에서 끄면 HUD 에서 사라진다 (기본 켜짐 · localStorage 저장)
       ============================================================ */
    mmRadius() { return 26; }          // 지도에 보이는 반경(m)
    buildMinimapBase() {
      const w = this.world;
      const cols = (w && w.colliders) ? w.colliders : [];
      let minX = 1e9, maxX = -1e9, minZ = 1e9, maxZ = -1e9;
      const walls = [];
      for (const c of cols) {
        if (!c) continue;
        const hgt = c.maxY - c.minY;
        const fw = c.maxX - c.minX, fd = c.maxZ - c.minZ;
        if (hgt < 0.7 || fw < 0.08 || fd < 0.08) continue;   // 바닥·턱·아주 가는 것 제외
        if (fw > 90 || fd > 90) continue;                    // 거대 지형 판 제외
        if (c.kind === 'medkit' || c.kind === 'pickup') continue;
        walls.push(c);
        if (c.minX < minX) minX = c.minX;
        if (c.maxX > maxX) maxX = c.maxX;
        if (c.minZ < minZ) minZ = c.minZ;
        if (c.maxZ > maxZ) maxZ = c.maxZ;
      }
      if (!walls.length) { minX = -60; maxX = 60; minZ = -60; maxZ = 60; }
      const pad = 8;
      minX -= pad; maxX += pad; minZ -= pad; maxZ += pad;
      const PPM = 3;                                        // 1m = 3px (미리 그려 둔다)
      const cv = document.createElement('canvas');
      cv.width = Math.max(64, Math.ceil((maxX - minX) * PPM));
      cv.height = Math.max(64, Math.ceil((maxZ - minZ) * PPM));
      const g = cv.getContext('2d');
      if (!g) { this._mmBase = null; return; }
      g.fillStyle = '#101922';
      g.fillRect(0, 0, cv.width, cv.height);
      for (const c of walls) {
        const tall = (c.maxY - c.minY) > 1.5;
        g.fillStyle = tall ? 'rgba(186,202,220,.95)' : 'rgba(120,136,154,.8)';
        g.fillRect((c.minX - minX) * PPM, (c.minZ - minZ) * PPM,
          Math.max(1, (c.maxX - c.minX) * PPM), Math.max(1, (c.maxZ - c.minZ) * PPM));
      }
      this._mmBase = { cv: cv, minX: minX, minZ: minZ, PPM: PPM };
    }
    syncMinimapUI() {
      const on = !!this.settings.minimap;
      const el = $('minimap');
      if (el) el.classList.toggle('hidden', !on);
      const b = $('minimapTog');
      if (b) { b.textContent = on ? 'ON' : 'OFF'; b.classList.toggle('on', on); }
    }
    updateMinimap(dt) {
      const el = $('minimap');
      if (!el) return;
      const on = !!this.settings.minimap;
      el.classList.toggle('hidden', !on);
      if (!on) return;
      const now = performance.now();
      if (this._mmT && now - this._mmT < 65) return;    // 약 15fps 면 충분하다
      this._mmT = now;
      const cv = $('minimapCv');
      if (!cv || !this.P) return;
      if (!this._mmBase || this._mmMap !== this.mapId) { this.buildMinimapBase(); this._mmMap = this.mapId; }
      const base = this._mmBase;
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      const sizeCss = cv.clientWidth || 112;
      const px = Math.max(48, Math.round(sizeCss * dpr));
      if (cv.width !== px || cv.height !== px) { cv.width = px; cv.height = px; }
      const g = cv.getContext('2d');
      if (!g) return;
      const R = this.mmRadius();
      g.clearRect(0, 0, px, px);
      g.fillStyle = '#0a0f14';
      g.fillRect(0, 0, px, px);
      if (base) {
        const sx = (this.P.pos.x - base.minX) * base.PPM - R * base.PPM;
        const sz = (this.P.pos.z - base.minZ) * base.PPM - R * base.PPM;
        try { g.drawImage(base.cv, sx, sz, R * 2 * base.PPM, R * 2 * base.PPM, 0, 0, px, px); } catch (e) {}
      }
      const toMap = (x, z) => [(x - this.P.pos.x) / (R * 2) * px + px / 2, (z - this.P.pos.z) / (R * 2) * px + px / 2];
      const dot = (x, z, r, fill, stroke) => {
        const m = toMap(x, z);
        if (m[0] < -r || m[0] > px + r || m[1] < -r || m[1] > px + r) return;
        g.beginPath();
        g.arc(m[0], m[1], r, 0, Math.PI * 2);
        g.fillStyle = fill;
        g.fill();
        if (stroke) { g.lineWidth = Math.max(1, px / 90); g.strokeStyle = stroke; g.stroke(); }
      };
      /* 🔴 AI 적 — 웨이브전(싱글·협동)·샌드박스에서만 */
      if (this.isWaveMode() || this.mode === 'sandbox') {
        for (const e of this.enemies.values()) {
          if (!e || e.alive === false || e.dead) continue;
          dot(e.pos.x, e.pos.z, px * 0.019, '#ff4d4d', 'rgba(0,0,0,.55)');
        }
      }
      /* 🟦 팀원 — 협동에서만 (대전에서는 적이므로 그리지 않는다) */
      if (this.mode === 'coop') {
        for (const r of this.remotes.values()) {
          if (!r || r.dead || !r.pos) continue;
          dot(r.pos.x, r.pos.z, px * 0.019, '#4fd1ff', 'rgba(0,0,0,.55)');
        }
      }
      /* ⚔️ 팀전 — 같은 팀만 팀 색(레드/블루)으로 보여 준다 (적 위치는 숨김) */
      if (this.mode === 'dm' && this.dmTeamMode) {
        const mine = this.myTeamId();
        for (const [id, r] of this.remotes) {
          if (!r || r.dead || !r.pos) continue;
          const tm = this.teamOf(id);
          if (!tm || !mine || tm !== mine) continue;
          dot(r.pos.x, r.pos.z, px * 0.019, tm === 'red' ? '#ff5a5a' : '#4fd1ff', 'rgba(0,0,0,.6)');
        }
      }
      /* ⬆ 내 위치 · 바라보는 방향 (항상 가운데) */
      const yaw = this.P.yaw || 0;
      const ang = Math.atan2(-Math.cos(yaw), -Math.sin(yaw));
      g.save();
      g.translate(px / 2, px / 2);
      g.rotate(ang);
      const s = px * 0.048;
      g.beginPath();
      g.moveTo(s, 0);
      g.lineTo(-s * 0.75, s * 0.7);
      g.lineTo(-s * 0.35, 0);
      g.lineTo(-s * 0.75, -s * 0.7);
      g.closePath();
      g.fillStyle = '#ffd465';
      g.fill();
      g.lineWidth = Math.max(1, px / 90);
      g.strokeStyle = 'rgba(0,0,0,.6)';
      g.stroke();
      g.restore();
      /* 테두리 링 */
      g.beginPath();
      g.arc(px / 2, px / 2, px / 2 - 1, 0, Math.PI * 2);
      g.lineWidth = Math.max(1, px / 70);
      g.strokeStyle = 'rgba(255,194,71,.28)';
      g.stroke();
    }

    renderMenuScene(dt) {
      /* 메뉴 배경 — 고른 맵 위를 부드럽게 도는 카메라 */
      const mc = (this.world && this.world.menuCam) || { r: 24, y: 9.5, tx: 0, tz: 4 };
      const t = performance.now() * 0.00018;
      const r = mc.r;
      this.camera.position.set(mc.tx + Math.sin(t) * r, mc.y + Math.sin(t * 2.3) * 1.4, mc.tz + 8 + Math.cos(t) * r);
      this.camera.lookAt(mc.tx, mc.ty !== undefined ? mc.ty : 2.2, mc.tz);
      this.world.updateSnow(dt, this.camera.position.x, this.camera.position.z);
      this.vm.update(dt, 0, 0, 0);
      this.camera.fov = 60; this.camera.updateProjectionMatrix();
    }

    render() {
      if (this.state === 'lobby' && this.lobby) {
        this.renderer.clear();
        this.renderer.render(this.lobby.scene, this.lobby.camera);
        return;
      }
      this.renderer.clear();
      this.renderer.render(this.scene, this.camera);
      if (this.state === 'playing' || this.state === 'paused' || this.state === 'over') {
        this.renderer.clearDepth();
        this.renderer.render(this.vm.scene, this.vm.camera);
      }
    }
  }

  function r2(n) { return Math.round(n * 100) / 100; }

  /* ============================================================
     🛡 부팅 안전장치
     · bootProgress/hideBoot : 부팅 화면 진행률·닫기 (없는 요소여도 조용히 넘어간다)
     · bootFail : 부팅 화면에 실제 오류 문구 + '다시 시도' 버튼을 띄운다
     · safeInit : 중요하지 않은 초기화를 감싼다 — 실패해도 게임 시작을 막지 않는다
     ============================================================ */
  function bootProgress(pct) {
    try {
      const f = document.getElementById('bootFill');
      if (f) f.style.width = Math.max(0, Math.min(100, pct)) + '%';
    } catch (e) {}
  }
  function hideBoot() {
    try {
      const b = document.getElementById('boot');
      if (!b) return;
      b.classList.remove('boot-error');
      setTimeout(() => { try { b.classList.add('done'); } catch (e) {} }, 160);
    } catch (e) {}
  }
  function bootFail(msg, err) {
    /* 첫 오류만 남긴다 — 뒤따르는 잡음이 진짜 원인을 덮지 않게 */
    if (!window.__lsfBootError) {
      window.__lsfBootError = {
        msg: String(msg || '오류'),
        detail: err ? String(err.stack || err.message || err) : '',
        ua: (navigator && navigator.userAgent) || '',
        at: new Date().toISOString()
      };
    }
    try { console.error('[boot]', msg, err); } catch (e) {}
    try {
      const b = document.getElementById('boot');
      if (b) { b.classList.remove('done'); b.classList.add('boot-error'); }
      const t = document.getElementById('bootTxt');
      if (t) t.textContent = String(window.__lsfBootError.msg || '시작하지 못했어요');
      bootProgress(100);
      const fill = document.getElementById('bootFill');
      if (fill) fill.style.background = '#e0554f';
      let box = document.getElementById('bootRetry');
      if (!box) {
        box = document.createElement('button');
        box.id = 'bootRetry';
        box.type = 'button';
        box.textContent = '다시 시도';
        box.style.cssText = 'display:block;margin:16px auto 0;padding:10px 18px;border-radius:8px;border:0;background:#f59e0b;color:#1a1204;font-weight:700;font-size:14px;cursor:pointer';
        box.onclick = () => { try { location.reload(); } catch (e) {} };
        const host = b && (b.querySelector('.boot-in') || b);
        if (host) host.appendChild(box);
      }
      /* 어디에 붙였든 화면 가운데 보이도록 + 원인 상세를 잘 보이게 */
      const host2 = b && b.querySelector('.boot-in');
      if (host2) {
        host2.style.textAlign = 'center';
        if (t) { t.style.whiteSpace = 'normal'; t.style.fontSize = '12px'; t.style.color = '#ffb4ad'; }
        let md = document.getElementById('bootDetail');
        if (!md) {
          md = document.createElement('div');
          md.id = 'bootDetail';
          md.style.cssText = 'margin-top:8px;font-family:var(--mono);font-size:9.5px;line-height:1.45;color:#9aa7b4;white-space:pre-wrap;word-break:break-word;max-width:82vw;margin-left:auto;margin-right:auto;text-align:left';
          host2.appendChild(md);
        }
        md.textContent = String(window.__lsfBootError.detail || '');
      }
    } catch (e) {}
  }
  function safeInit(label, fn) {
    try { return fn(); } catch (e) {
      try { console.warn('[boot] ' + label + ' 초기화 실패', e); } catch (e2) {}
      return null;
    }
  }
  function escapeHtml(s) {
    return String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }

  /* ============================================================
     BOOT
     ============================================================ */
  function boot() {
    if (!window.THREE) {
      bootFail('Three.js 를 불러오지 못했어요 · 인터넷 연결을 확인해 주세요');
      return;
    }
    let game;
    try {
      game = new Game();
    } catch (err) {
      /* 🛡 어떤 이유로든 게임 초기화가 실패하면 '불러오는 중…' 에 갇히지 않고
         실제 오류 문구를 보여 준다 (사용자가 상황을 알 수 있게) */
      bootFail('게임을 시작하지 못했어요', err);
      return;
    }
    bootProgress(100);
    hideBoot();
    window.__lsf = {
      game,
      state: () => ({
        state: game.state, mode: game.mode, role: game.netRole, myId: game.myId,
        hp: Math.round(game.P.hp), maxHp: MAXHP, ammo: game.P.ammo, reserve: game.P.reserve,
        ads: game.P.ads, pos: [r2(game.P.pos.x), r2(game.P.pos.y), r2(game.P.pos.z)],
        yaw: r2(game.P.yaw), pitch: r2(game.P.pitch), dead: game.P.dead,
        enemies: game.enemies.size, wave: game.wave, score: game.score,
        kills: game.P.kills, deaths: game.P.deaths,
        players: [...game.players.entries()].map(([i, p]) => ({ i, n: p.name, k: p.kills, d: p.deaths })),
        fps: Math.round(game.lastFps), room: game.net.code
      }),
      /* 🌊 웨이브 준비 시간 · ⏭ 스킵 찬성 · ⚔️ 데스매치 준비 상태 (검증용) */
      wave: () => ({
        mode: game.mode, role: game.netRole, wave: game.wave, break: +(game.waveBreak || 0).toFixed(2),
        canSkip: game.canSkipWave(), mine: !!game.skipMine, total: game.skipTotal,
        votes: [...game.skipVotes], view: game.skipVotesView || [], prep: +(game.dmPrep || 0).toFixed(2)
      }),
      skip: () => { game.pressWaveSkip(); return true; },

      /* ⚔️ 팀 데스매치 검증용 — 팀·스폰·합산 킬·HUD·피드 */
      dm: () => ({
        mode: game.mode, role: game.netRole, teamMode: !!game.dmTeamMode, winner: game.dmWinner,
        myId: game.myId, myTeam: game.myTeamId(), goal: DM_TEAM_KILLS,
        players: [...game.players.entries()].map(([i, p]) => ({ i, n: p.name, tm: p.tm || null, k: p.kills || 0, d: p.deaths || 0, hp: Math.round(p.hp || 0) })),
        teamKills: game.dmTeamKills(), teamScore: game.dmTeamScoreNow(),
        hud: {
          shown: $('matchBox') ? !$('matchBox').classList.contains('hidden') : null,
          blue: $('teamB') ? $('teamB').textContent : null, red: $('teamR') ? $('teamR').textContent : null,
          goal: $('matchGoal') ? $('matchGoal').textContent : null
        },
        spawnMap: game.dmSpawnMap || game.pendingDmSpawns || null,
        prep: +(game.dmPrep || 0).toFixed(2),
        pos: [r2(game.P.pos.x), r2(game.P.pos.y), r2(game.P.pos.z)], yaw: r2(game.P.yaw),
        over: { on: game.state === 'over', title: $('overTitle') ? $('overTitle').textContent : null,
          l1: $('ovLbl1') ? $('ovLbl1').textContent : null, v1: $('ovWave') ? $('ovWave').textContent : null,
          l2: $('ovLbl2') ? $('ovLbl2').textContent : null, v2: $('ovKills') ? $('ovKills').textContent : null,
          sub: $('ovSub') ? $('ovSub').textContent : null },
        feed: $('feed') ? $('feed').innerText.replace(/\s+/g, ' ').trim() : '',
        remotes: [...game.remotes.entries()].map(([id, r]) => ({ id, tm: game.teamOf(id), color: r.tagColor || null, dead: !!r.dead,
          pos: r.pos ? [r2(r.pos.x), r2(r.pos.y), r2(r.pos.z)] : null }))
      }),
      /* 🧪 검증용 — 대기실 팀 버튼·팀전 토글을 화면과 같은 경로로 누른다 */
      pressTeamBtn: (t) => {
        const b = document.querySelector('#dmTeamBtns .lb-team-btn[data-team="' + t + '"]');
        if (!b) return null;
        if (!b.disabled) b.click();
        return { disabled: !!b.disabled, on: b.classList.contains('on'), myTeam: game.myTeamId() };
      },
      pressFormatBtn: (f) => {
        const b = document.querySelector('#dmFormatBtns .lb-vis-btn[data-dmformat="' + f + '"]');
        if (!b) return null;
        if (!b.disabled) b.click();
        return { disabled: !!b.disabled, on: b.classList.contains('on'), teamMode: !!game.dmTeamMode };
      },
      teamUi: () => ({
        box: $('dmTeamBox') ? !$('dmTeamBox').classList.contains('hidden') : null,
        format: [...document.querySelectorAll('#dmFormatBtns .lb-vis-btn')].map(b => ({ f: b.getAttribute('data-dmformat'), on: b.classList.contains('on'), dis: !!b.disabled })),
        teams: [...document.querySelectorAll('#dmTeamBtns .lb-team-btn')].map(b => ({ t: b.getAttribute('data-team'), on: b.classList.contains('on'), dis: !!b.disabled })),
        note: $('dmTeamNote') ? $('dmTeamNote').textContent : null,
        list: $('playerList') ? $('playerList').innerText.replace(/\s+/g, ' ').trim() : null
      }),
      ads: (on) => { game.input.ads = !!on; },
      snapADS: (on) => {
        game.input.ads = !!on;
        game.vm.lock = on ? 1 : 0;
        game.vm.ads = on ? 1 : 0; game.vm.adsTarget = on ? 1 : 0;
        const AG = game.vm.activeGun ? game.vm.activeGun() : game.vm.gun;
        AG.position.set(game.vm.adsPos.x, game.vm.adsPos.y, game.vm.adsPos.z);
        AG.rotation.set(0, 0, 0);
        game.camera.fov = on ? 44 : 63; game.camera.updateProjectionMatrix();
        game.P.ads = !!on;
        game.vm.scene.updateMatrixWorld(true);
      },
      fire: () => game.fire(),
      reload: () => game.reload(),
      startSolo: () => game.startSolo(),
      spawnEnemy: (x, y, z) => game.makeEnemy(V3(x, y, z)),
      look: (yaw, pitch) => { game.P.yaw = yaw; game.P.pitch = pitch; },
      teleport: (x, y, z) => { game.P.pos.set(x, y, z); game.P.vel.set(0, 0, 0); },
      dot: () => {
        const w = window.innerWidth, h = window.innerHeight;
        return game.vm.dotScreen(w, h);
      },
      vm: () => game.vm,
      /* 🔎 검증용 — 카메라·플레이어 상태(정지 시 떨림 확인) */
      pose: () => ({
        cam: game.camera.position.toArray().map(v => +v.toFixed(4)),
        rot: [game.camera.rotation.x, game.camera.rotation.y, game.camera.rotation.z].map(v => +v.toFixed(5)),
        eye: +game.P.eye.toFixed(4), y: +game.P.pos.y.toFixed(4),
        step: +(game.stepSmooth || 0).toFixed(4), onGround: !!game.P.onGround,
        vel: [+game.P.vel.x.toFixed(4), +game.P.vel.z.toFixed(4)],
        fps: +game.lastFps.toFixed(1)
      }),
      /* 🔎 검증용 — 살아 있는 발자국 개수 */
      fp: () => (game._fpPool || []).filter(e => e.life > 0).length,
      setQuality: (p) => { game.renderer.setPixelRatio(p); game.resize(); },
      debugEnemy: () => { const e = game.makeEnemy(V3(0, 0, 10)); return e.id; },
      freeze: (on) => { game.freezeAI = !!on; },
      tick: (n, dt) => { n = n || 1; dt = dt || 0.05; for (let i = 0; i < n; i++) game.update(dt); game.render(); },
      lastShot: () => game.lastShot,
      enemies: () => [...game.enemies.values()].map(e => ({ id: e.id, hp: e.hp, alive: e.alive, pos: [r2(e.pos.x), r2(e.pos.y), r2(e.pos.z)], snow: e.snowHits || 0, slow: +(e.slowT || 0).toFixed(2), frozen: +(e.frozenT || 0).toFixed(2), frost: !!(e.frost && e.frost.visible) })),
      /* 🎯 검증용 — AWP 조준 조이스틱이 완전히 사라졌는지 (요소가 없으면 null) */
      aimPad: () => {
        const el = document.getElementById('awpAimPad');
        if (!el) return { gone: true };
        const r = el.getBoundingClientRect();
        return { gone: false, visible: !el.classList.contains('hidden') && r.width > 0,
          rect: [Math.round(r.left), Math.round(r.top), Math.round(r.width), Math.round(r.height)] };
      },
      /* 💬 검증용 — 인게임 채팅 UI 위치·표시 여부 */
      chatUi: () => {
        const box = document.getElementById('gameChat');
        const tg = document.getElementById('gameChatToggle');
        const bar = document.getElementById('gameChatBar');
        const log = document.getElementById('gameChatLog');
        const rect = (e) => { if (!e) return null; const r = e.getBoundingClientRect();
          return [Math.round(r.left), Math.round(r.top), Math.round(r.width), Math.round(r.height)]; };
        let hit = null;
        if (tg) {
          const r = tg.getBoundingClientRect();
          const el = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
          hit = el ? (el.id || el.className || el.tagName) : null;
        }
        return {
          boxHidden: box ? box.classList.contains('hidden') : null, toggleRect: rect(tg), toggleHit: hit,
          barHidden: bar ? bar.classList.contains('hidden') : null, barRect: rect(bar),
          logText: log ? log.innerText.replace(/\s+/g, ' ').trim() : '',
          dot: document.getElementById('gameChatDot') ? !document.getElementById('gameChatDot').classList.contains('hidden') : null,
          vp: [innerWidth, innerHeight]
        };
      },
      invuln: (on) => { game.P.hp = MAXHP; },
      /* ❄️ 무기·눈싸움 확인용 */
      setWeapon: (k) => {
        const id = (k === 'snowball' || k === 'awp' || k === 'ak47' || k === 'karambit' || k === 'deagle' || k === 'webshooter') ? k : 'm4a1';
        game.settings.weapon = id;
        game.applyWeapon();
        return game.weapon;
      },
      /* 🔫🔪 검증용 — 골드 상점 무기 해금 */
      unlockWeapon: (id) => {
        if (id === 'deagle') game.profile.deagleUnlocked = true;
        else if (id === 'ak47') game.profile.ak47Unlocked = true;
        else if (id === 'karambit') game.profile.karambitUnlocked = true;
        else if (id === 'awp') game.profile.awpUnlocked = true;
        else if (id === 'webshooter') game.profile.webshooterUnlocked = true;
        else return false;
        game.settings.weapon = id;
        game.applyWeapon();
        return true;
      },
      /* 🔪 카람빗 연출·판정 확인용 */
      melee: (stab) => { game.vm.melee(stab ? 'stab' : 'slash'); return true; },
      meleeInfo: () => ({
        weapon: game.weapon, slash: game.vm.slash ? game.vm.slash.kind : null,
        slashP: game.vm.slash ? +(game.vm.slash.t / game.vm.slash.dur).toFixed(2) : null,
        lastShot: game.lastShot, cool: +game.gunCool.toFixed(2),
        ammo: game.P.ammo, reserve: game.P.reserve, reloading: game.P.reloading,
        hud: { num: $('ammoNum') ? $('ammoNum').textContent : null, res: $('ammoRes') ? $('ammoRes').textContent : null, lab: $('ammoLab') ? $('ammoLab').textContent : null },
        rule: game.wpn().melee ? { range: game.wpn().range, body: game.wpn().body, backstab: game.wpn().backstab } : null
      }),
      /* 🔫 AK-47 확인용 */
      ak: () => ({
        weapon: game.weapon, ammo: game.P.ammo, mag: game.wpn().mag, reload: game.wpn().reload, rate: game.wpn().rate,
        reloadP: game.vm.reloadT >= 0 ? +(game.vm.reloadT / game.vm.reloadDur).toFixed(2) : null,
        magVis: game.vm.akMag ? game.vm.akMag.visible : null,
        magY: game.vm.akMag ? +game.vm.akMag.position.y.toFixed(3) : null,
        chargeZ: game.vm.akCharge ? +game.vm.akCharge.position.z.toFixed(3) : null,
        rarm: game.vm.akRightArm ? game.vm.akRightArm.position.toArray().map(v => +v.toFixed(3)) : null,
        rot: game.vm.ak ? game.vm.ak.rotation.toArray().slice(0, 3).map(v => +v.toFixed(3)) : null,
        pos: game.vm.ak ? game.vm.ak.position.toArray().map(v => +v.toFixed(3)) : null,
        dot: (() => { const d = game.vm.dotScreen(window.innerWidth, window.innerHeight); return [Math.round(d.x), Math.round(d.y)]; })()
      }),
      /* 🛒 검증용 — 상점 구매(실제 구매 경로 그대로) */
      buyWebSuit: () => game.buyWebSuit(),
      buyGoldWeapon: (id) => game.buyGoldWeapon(id),
      shopCards: () => {
        const body = $('goldShopBody');
        if (!body) return null;
        return [...body.querySelectorAll('.shop-card')].map(c => ({
          name: (c.querySelector('.shop-name') || {}).textContent || '',
          price: (c.querySelector('.go.buy') || {}).textContent || '',
          on: c.classList.contains('on'),
          img: (c.querySelector('img') || {}).getAttribute ? c.querySelector('img').getAttribute('src') : null,
          imgOk: !!(c.querySelector('img') && c.querySelector('img').naturalWidth > 0)
        }));
      },
      openGoldShop: (tab) => { game._goldShopTab = tab === 'skin' ? 'skin' : 'weapon'; game.openGoldShop(); return game.goldShopTab(); },
      closeGoldShop: () => { game.showScreen('lobbyScreen'); return true; },
      /* 🪙 검증용 — 골드 코인 채우기 */
      goldAdd: (n) => { game.addGold(n, true); game.saveSettings(true); return game.goldCoins(); },
      /* 🎁 출석 검증용 */
      attendInfo: () => ({
        tab: game.attendTab(), normalDays: game.normalAttendDays(), normalLast: game.profile.normalLastAttend || '',
        normalReady: game.canClaimNormalToday(), xmasDays: game.claimedDays(), xmasReady: game.canClaimToday(),
        gold: game.goldCoins(), coins: game.coins()
      }),
      unlockSnowball: () => { game.profile.snowballUnlocked = true; game.settings.weapon = 'snowball'; game.applyWeapon(); return game.weapon; },
      /* 🎨 스킨·무기 장착 확인용 */
      equipSkin: (id) => { const ok = game.equipSkin(id); return Object.assign({ ok }, window.__lsf.skinInfo()); },
      equipWeapon: (id) => { const ok = game.equipWeapon(id); return Object.assign({ ok }, window.__lsf.skinInfo()); },
      /* 🎅 캐릭터 스킨 — 'santa' | 'default' */
      equipCharSkin: (id) => { game.equipCharSkin(id); return window.__lsf.charSkinInfo(); },
      charSkinInfo: () => {
        const L = game.lobby;
        const webOf = (soldier) => {
          const w = soldier && soldier._web;
          if (!w) return null;
          return {
            visible: !!(w.legsWrap && w.legsWrap.visible),
            legs: w.legs ? w.legs.length : 0,
            legMeshes: w.meshes ? w.meshes.length : 0,
            eyes: 2, goldEmissive: !!(w.mats && w.mats.gold && w.mats.gold.emissive && w.mats.gold.emissive.getHex() !== 0),
            eyeColor: w.mats ? '#' + w.mats.eye.color.getHexString() : null,
            redMetal: !!(w.mats && w.mats.red && w.mats.red.shininess > 60)
          };
        };
        return {
          charSkin: game.charSkinId(), setting: game.settings.charSkin,
          lobbySelf: L && L.self ? L.self.skin : null,
          lobbySelfMeshes: L && L.self && L.self.group ? L.self.group.children.length : null,
          websuit: webOf(L && L.self),
          lobbyWebLegs: L && L.self && L.self._web && L.self._web.legs ? L.self._web.legs.length : 0,
          mates: L ? [...L.mates.values()].map((m) => ({ id: m.id, name: m.name, skin: m.s.skin })) : [],
          remotes: [...game.remotes.values()].map((r) => r.s.skin)
        };
      },
      /* 벽 찾기 — 웹 스윙 검증용 (현재 위치에서 벽이 있는 방향) */
      findWall: () => {
        if (!game.world) return null;
        const o = game.camera.position.clone();
        for (let i = 0; i < 24; i++) {
          const a = (i / 24) * Math.PI * 2;
          const d = V3(-Math.sin(a), 0, -Math.cos(a));
          game.ray.set(o, d);
          const h = game.ray.intersectObjects(game.world.rayMeshes, false);
          if (h.length && h[0].distance > 4 && h[0].distance < 22) {
            return { yaw: a, dist: +h[0].distance.toFixed(2),
              point: [r2(h[0].point.x), r2(h[0].point.y), r2(h[0].point.z)] };
          }
        }
        return null;
      },
      /* 🕷️ 웹 슈터 · WebSuit 검증용 */
      web: () => ({
        weapon: game.weapon, ammo: game.P.ammo, mag: game.wpn().mag,
        infinite: !!game.wpn().web, bind: game.wpn().bind || null, range: game.wpn().range || null,
        hud: { num: $('ammoNum') ? $('ammoNum').textContent : null, res: $('ammoRes') ? $('ammoRes').textContent : null, lab: $('ammoLab') ? $('ammoLab').textContent : null },
        lastShot: game.lastShot,
        bindT: +(game.P.webBindT || 0).toFixed(2),
        swing: game.webSwing ? { t: +game.webSwing.t.toFixed(2), to: [r2(game.webSwing.to.x), r2(game.webSwing.to.y), r2(game.webSwing.to.z)] } : null,
        rope: !!(game.webRope && game.webRope.visible),
        strands: (game.effects || []).filter(e => e.kind === 'web').length,
        enemiesBound: [...game.enemies.values()].filter(e => (e.webT || 0) > 0).map(e => ({ id: e.id, webT: +e.webT.toFixed(2), wrap: !!(e.webWrap && e.webWrap.visible) })),
        remotesBound: [...game.remotes.values()].filter(r => (r.webT || 0) > 0).map(r => ({ webT: +r.webT.toFixed(2), wrap: !!(r.webWrap && r.webWrap.visible) })),
        vmVisible: game.vm.webShooter ? game.vm.webShooter.visible : null,
        vmParts: game.vm.webShooter ? (() => { let n = 0; game.vm.webShooter.traverse(o => { if (o.isMesh) n++; }); return n; })() : null,
        gesture: { index: game.vm.webIndex ? +game.vm.webIndex.rotation.x.toFixed(2) : null,
          pinky: game.vm.webPinky ? +game.vm.webPinky.rotation.x.toFixed(2) : null,
          middleCurled: game.vm.webMiddle ? +game.vm.webMiddle.base.rotation.x.toFixed(2) : null,
          ringCurled: game.vm.webRing ? +game.vm.webRing.base.rotation.x.toFixed(2) : null },
        thwip: +(game.vm.webThwip || 0).toFixed(2),
        device: !!game.vm.webDevice
      }),
      karambit: () => {
        const v = game.vm;
        let blade = null, mats = [];
        if (v.karambit) v.karambit.traverse(o => {
          if (o.isMesh) mats.push({ c: '#' + (o.material && o.material.color ? o.material.color.getHexString() : '?'), sh: o.material && o.material.shininess });
        });
        return {
          weapon: game.weapon, visible: v.karambit ? v.karambit.visible : null,
          gripMeshes: v.karGrip ? v.karGrip.children.length : 0,
          ring: !!v.karambit && v.karambit.children.some(o => o.geometry && o.geometry.type === 'TorusGeometry'),
          bladeDark: !!(v.karambit && v.karambit.children.some(o => o.isMesh && o.material && o.material.color && o.material.color.getHex() < 0x333333)),
          silver: !!(v.karambit && v.karambit.children.some(o => o.isMesh && o.material && o.material.color && o.material.color.getHex() > 0xa0a0a0)),
          palette: mats.slice(0, 8)
        };
      },
      skinInfo: () => {
        const L = game.lobby;
        return {
          skin: game.settings.skin, vmSkin: game.vm.skin,
          weapon: game.weapon, settingsWeapon: game.settings.weapon, lobbyWeapon: game.lobbyWeapon(),
          xmasUnlocked: !!game.profile.xmasSkinUnlocked, snowballUnlocked: !!game.profile.snowballUnlocked,
          santaUnlocked: !!game.profile.santaUnlocked, awpUnlocked: !!game.profile.awpUnlocked,
          ak47Unlocked: !!game.profile.ak47Unlocked, karambitUnlocked: !!game.profile.karambitUnlocked,
          deagleUnlocked: !!game.profile.deagleUnlocked,
          webshooterUnlocked: !!game.profile.webshooterUnlocked, websuitUnlocked: !!game.profile.websuitUnlocked,
          gold: game.goldCoins(), coins: game.coins(), charSkin: game.charSkinId(), invTab: game._invTab || 'gun',
          vmGun: game.vm.gun ? game.vm.gun.visible : null,
          vmSnow: game.vm.snowGun ? game.vm.snowGun.visible : null,
          vmDeco: game.vm.xmasDeco ? game.vm.xmasDeco.visible : null,
          lobby: (L && L.gunDefault) ? { d: L.gunDefault.visible, x: L.gunXmas.visible, s: L.gunSnow ? L.gunSnow.visible : null } : null
        };
      },
      login: (on) => { game.isLoggedIn = () => !!on; },
      setLobbyMode: (m) => { game.setLobbyMode(m); return { lobby: game.lobbyMode, mode: game.mode, weapon: game.weapon }; },
      nuke: () => game.devNuke(),
      lobbyClean: (on) => game.setPlayPanel(on),
      playPanel: (on) => game.setPlayPanel(on),
      route: (id) => {
        const e = game.enemies.get(id);
        return e ? { y: +e.pos.y.toFixed(2), stair: !!e.navStair, topY: e.navStair ? +e.navStair.topY.toFixed(2) : null, stuck: +(e.stuckT || 0).toFixed(2) } : null;
      },
      routeInfo: () => {
        const e = [...game.enemies.values()][0];
        if (!e) return null;
        const r = game.enemyRoute(e, { pos: game.P.pos, isLocal: true });
        const s = e.navStair;
        let along = null, side = null;
        if (s) {
          along = +((e.pos.x - s.bx) * s.dirX + (e.pos.z - s.bz) * s.dirZ).toFixed(2);
          side = +((e.pos.x - s.bx) * -s.dirZ + (e.pos.z - s.bz) * s.dirX).toFixed(2);
        }
        return { p: [+e.pos.x.toFixed(2), +e.pos.y.toFixed(2), +e.pos.z.toFixed(2)],
          mode: r ? (r.climb ? 'climb' : (r.exit ? 'exit' : 'approach')) : 'none',
          tgt: r ? [+r.x.toFixed(2), +r.z.toFixed(2)] : null, along, side, exit: s && s.exit ? [+s.exit.x, +s.exit.z] : null };
      },
      weaponInfo: () => ({
        mode: game.mode, lobbyMode: game.lobbyMode, weapon: game.weapon,
        lobbyWeapon: game.lobbyWeapon(), ammo: game.P.ammo, mag: game.wpn().mag,
        ball: game.vm.snowBall ? game.vm.snowBall.visible : null,
        ballScale: game.vm.snowBall ? +game.vm.snowBall.scale.x.toFixed(2) : null,
        handBall: game.vm.snowHandBall ? game.vm.snowHandBall.visible : null,
        reloadP: game.vm.reloadT >= 0 ? +(game.vm.reloadT / game.vm.reloadDur).toFixed(2) : null,
        larm: game.vm.snowLeftArm ? game.vm.snowLeftArm.position.toArray().map(v => +v.toFixed(3)) : null,
        pull: game.vm.pullGroup ? +game.vm.pullGroup.position.z.toFixed(3) : null
      }),
      /* 🎯 AWP 검증용 */
      awp: () => ({
        weapon: game.weapon, ammo: game.P.ammo, mag: game.wpn().mag, reload: game.wpn().reload,
        zoom: +game.awpZoom.toFixed(2), scope: !!game.awpScopeOn, fov: +game.camera.fov.toFixed(2),
        skin: game.awpSkinId(), festive: game.festiveGun('sniper'),
        boltT: game.vm.boltT, boltOpen: game.vm.boltOpen, boltHold: game.vm.boltHold,
        boltRot: game.vm.awpBolt ? +game.vm.awpBolt.rotation.z.toFixed(3) : null,
        boltPull: game.vm.awpBolt ? +game.vm.awpBolt.position.z.toFixed(3) : null,
        magVis: game.vm.awpMag ? game.vm.awpMag.visible : null,
        magY: game.vm.awpMag ? +game.vm.awpMag.position.y.toFixed(3) : null,
        rarm: game.vm.awpRightArm ? game.vm.awpRightArm.position.toArray().map(v => +v.toFixed(3)) : null,
        shells: game.shellsW.length,
        dot: (() => { const d = game.vm.dotScreen(window.innerWidth, window.innerHeight); return [Math.round(d.x), Math.round(d.y)]; })()
      }),
      setAwpZoom: (z) => { game.setAwpZoom(z, true); return game.awpZoom; },
      /* 💬 채팅 · 👥 친구 검증용 */
      chat: (t) => { game.chatSend(t); return game.chatName(); },
      chatLog: () => ($('gameChatLog') ? $('gameChatLog').innerText : ''),
      friends: () => game.refreshFriends(true).then((r) => r),
      openFriends: (tab) => { game.openFriends(tab); return true; },
      friendData: () => game._frData || null,
      /* 🛒 인게임 상점 검증용 */
      shopInfo: () => ({
        cash: game.cash, open: game.shopOpen, inRange: game.shopInRange(),
        npc: game.world && game.world.shopSpot ? [game.world.shopSpot.x, game.world.shopSpot.z] : null,
        dist: +game.shopDist().toFixed(2), mapId: game.mapId, mode: game.mode,
        hp: Math.round(game.P.hp), stamina: Math.round(game.P.stamina),
        ammo: game.P.ammo, reserve: game.P.reserve, weapon: game.weapon,
        prices: { med: SHOP_PRICES.med, drink: SHOP_PRICES.drink },
        waveAmmo: WAVE_AMMO, unlimitedReserve: game.unlimitedReserve()
      }),
      toShop: (dx, dz) => {
        const sp = game.world && game.world.shopSpot;
        if (!sp) return null;
        game.P.pos.set(sp.x + (dx === undefined ? 1.7 : dx), 0.02, sp.z + (dz || 0));
        game.P.vel.set(0, 0, 0);
        game.P.eye = 1.62;
        return { dist: +game.shopDist().toFixed(2), inRange: game.shopInRange() };
      },
      openGameShop: () => game.openGameShop(),
      closeGameShop: () => { game.closeGameShop(); return game.shopOpen; },
      buyItem: (k) => game.buyGameItem(k),
      addCash: (n) => { game.addCash(n); return game.cash; },
      shopHTML: () => ($('igsBody') ? $('igsBody').innerText : ''),
      /* 🏃 슬라이드 검증용 — 기력 5 · 끝나고 1.5초 쿨타임 */
      slideInfo: () => ({
        t: +(game.P.slide.t || 0).toFixed(2), cd: +(game.P.slideCd || 0).toFixed(2),
        stamina: Math.round(game.P.stamina), onGround: !!game.P.onGround, infStam: game.devOn('infStam')
      }),
      trySlide: (force) => game.startSlide(force !== false),
    };
    /* 🎵 메인/로비 BGM — 첫 화면부터 준비해 두고, 첫 터치에 맞춰 재생을 시도한다 */
    safeInit('bgm', () => game.updateBgm());
    window.__lsfReady = true;
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
