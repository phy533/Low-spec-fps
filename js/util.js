/* ============================================================
   util.js — math, procedural textures, audio
   ============================================================ */
window.LSF = window.LSF || {};
(function () {
  const U = {};

  /* ---------- math ---------- */
  U.clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  U.lerp = (a, b, t) => a + (b - a) * t;
  U.damp = (a, b, l, dt) => U.lerp(a, b, 1 - Math.exp(-l * dt));
  U.rand = (a, b) => a + Math.random() * (b - a);
  U.randInt = (a, b) => Math.floor(a + Math.random() * (b - a + 1));
  U.pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
  U.angLerp = (a, b, t) => {
    let d = ((b - a + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
    return a + d * t;
  };
  U.fmt = (n, d = 0) => n.toFixed(d);

  /* ---------- procedural textures ---------- */
  const texCache = {};
  function canvasTex(key, size, draw, repeat) {
    if (texCache[key]) return texCache[key];
    const c = document.createElement('canvas');
    c.width = c.height = size;
    const g = c.getContext('2d');
    draw(g, size);
    const t = new THREE.CanvasTexture(c);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 2;
    if (repeat) t.repeat.set(repeat[0], repeat[1]);
    texCache[key] = t;
    return t;
  }
  function noise(g, s, amount, dark) {
    const img = g.getImageData(0, 0, s, s), d = img.data;
    for (let i = 0; i < d.length; i += 4) {
      const n = (Math.random() - 0.5) * amount;
      d[i] += n; d[i + 1] += n; d[i + 2] += n;
      if (dark && Math.random() < 0.02) { d[i] -= 24; d[i + 1] -= 24; d[i + 2] -= 24; }
    }
    g.putImageData(img, 0, 0);
  }
  function base(g, s, col) { g.fillStyle = col; g.fillRect(0, 0, s, s); }
  function hexCol(n) { return '#' + ('000000' + n.toString(16)).slice(-6); }

  /* 건물 위층 외벽 — 창틀·에어컨 실외기·층 띠가 반복되는 한 층 타일 */
  function drawFacade(g, s, wall, frame, glass, trim) {
    base(g, s, wall);
    noise(g, s, 16, false);
    /* 층 구분 띠 */
    g.fillStyle = trim; g.globalAlpha = .55;
    g.fillRect(0, 0, s, 7); g.globalAlpha = 1;
    g.fillStyle = 'rgba(60,56,50,.35)'; g.fillRect(0, s - 5, s, 5);
    /* 창 3개 */
    const cols = 3, ww = 54, wh = 96;
    for (let i = 0; i < cols; i++) {
      const x = (s / cols) * i + (s / cols - ww) / 2;
      const y = 44;
      g.fillStyle = frame; g.fillRect(x - 5, y - 5, ww + 10, wh + 10);
      const gr = g.createLinearGradient(x, y, x + ww, y + wh);
      gr.addColorStop(0, glass);
      gr.addColorStop(.45, '#7d97a5');
      gr.addColorStop(.55, glass);
      gr.addColorStop(1, '#202a32');
      g.fillStyle = gr; g.fillRect(x, y, ww, wh);
      g.fillStyle = 'rgba(235,242,248,.22)';
      g.beginPath(); g.moveTo(x + 6, y + wh - 8); g.lineTo(x + ww - 12, y + 8);
      g.lineTo(x + ww - 4, y + 8); g.lineTo(x + 12, y + wh - 8); g.fill();
      g.fillStyle = frame;
      g.fillRect(x + ww / 2 - 2, y, 4, wh);
      g.fillRect(x, y + wh * 0.42, ww, 3);
      /* 창 아래 실외기 */
      if ((i + Math.floor(Math.random() * 3)) % 2 === 0) {
        g.fillStyle = 'rgba(90,94,98,.9)';
        g.fillRect(x + ww - 26, y + wh + 12, 24, 20);
        g.strokeStyle = 'rgba(40,44,48,.8)'; g.lineWidth = 1;
        for (let k = 0; k < 3; k++) g.strokeRect(x + ww - 24, y + wh + 14 + k * 6, 20, 4);
      }
    }
    /* 창턱 */
    g.fillStyle = trim; g.globalAlpha = .8;
    g.fillRect(0, 145, s, 6); g.globalAlpha = 1;
    g.fillStyle = 'rgba(0,0,0,.10)';
    for (let i = 0; i < 6; i++) g.fillRect(Math.random() * s, 150 + Math.random() * 100, Math.random() * 18 + 4, 2);
  }

  /* 1층 상가 — 유리 쇼윈도·간판 띠·차양 */
  function drawShopfront(g, s, wallHex, signHex, litHex) {
    base(g, s, hexCol(wallHex));
    noise(g, s, 14, false);
    const wall = hexCol(wallHex), sign = hexCol(signHex), lit = hexCol(litHex);
    /* 상단 간판 띠 */
    g.fillStyle = sign; g.fillRect(0, 0, s, 58);
    g.fillStyle = 'rgba(255,255,255,.75)';
    for (let i = 0; i < 5; i++) {
      const x = 14 + i * 46, y = 14;
      g.fillRect(x, y, 26, 5);
      g.fillRect(x + 4, y + 9, 18, 4);
      g.fillRect(x + 8, y + 17, 10, 4);
    }
    g.fillStyle = 'rgba(0,0,0,.35)'; g.fillRect(0, 56, s, 4);
    /* 쇼윈도 */
    const wy = 74, wh = 150;
    for (let i = 0; i < 2; i++) {
      const x = 10 + i * 122;
      g.fillStyle = '#2c2a26'; g.fillRect(x - 4, wy - 4, 114, wh + 8);
      const gr = g.createLinearGradient(x, wy, x + 110, wy + wh);
      gr.addColorStop(0, '#33454f');
      gr.addColorStop(.5, '#8899a2');
      gr.addColorStop(1, '#1d262c');
      g.fillStyle = gr; g.fillRect(x, wy, 110, wh);
      /* 실내 불빛 */
      g.fillStyle = lit; g.globalAlpha = .5;
      g.fillRect(x + 6, wy + 92, 98, 52);
      g.globalAlpha = 1;
      g.fillStyle = 'rgba(240,248,255,.16)';
      g.beginPath(); g.moveTo(x + 4, wy + wh - 6); g.lineTo(x + 92, wy + 6);
      g.lineTo(x + 106, wy + 6); g.lineTo(x + 18, wy + wh - 6); g.fill();
      g.fillStyle = '#2c2a26'; g.fillRect(x + 52, wy, 5, wh);
    }
    /* 하단 벽 */
    g.fillStyle = wall; g.fillRect(0, 224, s, 32);
    g.fillStyle = 'rgba(30,28,26,.45)'; g.fillRect(0, 224, s, 4);
  }

  U.tex = {
    asphalt: () => canvasTex('asphalt', 256, (g, s) => {
      base(g, s, '#3a3d41'); noise(g, s, 30, true);
      g.globalAlpha = 0.16;
      for (let i = 0; i < 26; i++) {
        g.strokeStyle = '#22252a'; g.lineWidth = Math.random() * 1.6 + 0.4;
        g.beginPath(); let x = Math.random() * s, y = Math.random() * s;
        g.moveTo(x, y);
        for (let k = 0; k < 4; k++) { x += (Math.random() - 0.5) * 40; y += (Math.random() - 0.5) * 40; g.lineTo(x, y); }
        g.stroke();
      }
      g.globalAlpha = 1;
    }),
    concrete: () => canvasTex('concrete', 256, (g, s) => {
      base(g, s, '#9a9b96'); noise(g, s, 22, true);
      g.globalAlpha = 0.08; g.fillStyle = '#3a3a34';
      for (let i = 0; i < 20; i++) {
        const x = Math.random() * s, w = Math.random() * 30 + 6;
        g.fillRect(x, 0, w, s);
      }
      g.globalAlpha = 0.14; g.fillStyle = '#5b5c56';
      for (let i = 0; i < 8; i++) g.fillRect(0, Math.random() * s, s, Math.random() * 3 + 1);
      g.globalAlpha = 1;
    }),
    concreteDark: () => canvasTex('concreteDark', 256, (g, s) => {
      base(g, s, '#6f716d'); noise(g, s, 20, true);
      g.globalAlpha = 0.12; g.fillStyle = '#2b2c29';
      for (let i = 0; i < 14; i++) g.fillRect(0, Math.random() * s, s, Math.random() * 4 + 1);
      g.globalAlpha = 1;
    }),
    bricks: () => canvasTex('bricks', 256, (g, s) => {
      base(g, s, '#8d8478'); noise(g, s, 14, false);
      const bh = 16, bw = 42;
      for (let y = 0, r = 0; y < s; y += bh, r++) {
        for (let x = -bw; x < s; x += bw) {
          const ox = (r % 2) * bw * 0.5;
          g.fillStyle = `rgba(${120 + Math.random() * 26 | 0},${90 + Math.random() * 20 | 0},${76 + Math.random() * 18 | 0},.55)`;
          g.fillRect(x + ox + 1, y + 1, bw - 2, bh - 2);
        }
      }
      g.strokeStyle = 'rgba(70,66,60,.45)'; g.lineWidth = 1;
      for (let y = 0; y < s; y += bh) { g.beginPath(); g.moveTo(0, y); g.lineTo(s, y); g.stroke(); }
    }),
    sandbag: () => canvasTex('sandbag', 256, (g, s) => {
      base(g, s, '#a1936a'); noise(g, s, 18, false);
      g.strokeStyle = 'rgba(80,72,48,.4)'; g.lineWidth = 2;
      for (let y = 0; y < s; y += 32) {
        g.beginPath(); g.moveTo(0, y); g.lineTo(s, y); g.stroke();
        for (let x = ((y / 32) % 2) * 22; x < s; x += 44) {
          g.beginPath(); g.moveTo(x, y); g.lineTo(x, y + 32); g.stroke();
        }
      }
    }),
    wood: () => canvasTex('wood', 256, (g, s) => {
      base(g, s, '#8a6136'); noise(g, s, 16, false);
      g.strokeStyle = 'rgba(50,32,14,.4)'; g.lineWidth = 2;
      for (let i = 0; i < 12; i++) {
        const y = i * (s / 12);
        g.beginPath(); g.moveTo(0, y); g.lineTo(s, y); g.stroke();
        g.globalAlpha = 0.18; g.beginPath();
        for (let x = 0; x <= s; x += 8) g.lineTo(x, y + 5 + Math.sin(x * 0.06 + i) * 2.2);
        g.stroke(); g.globalAlpha = 1;
      }
      g.strokeStyle = 'rgba(30,18,8,.5)'; g.lineWidth = 3;
      g.strokeRect(1.5, 1.5, s - 3, s - 3);
    }),
    metal: () => canvasTex('metal', 256, (g, s) => {
      base(g, s, '#5d646c'); noise(g, s, 16, true);
      g.strokeStyle = 'rgba(30,34,38,.5)'; g.lineWidth = 2;
      for (let x = 0; x < s; x += 64) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x, s); g.stroke(); }
      g.fillStyle = 'rgba(180,190,200,.10)';
      for (let i = 0; i < 5; i++) g.fillRect(0, Math.random() * s, s, 3);
    }),
    rustMetal: () => canvasTex('rustMetal', 256, (g, s) => {
      base(g, s, '#6a5a4c'); noise(g, s, 22, true);
      g.globalAlpha = .3;
      for (let i = 0; i < 30; i++) {
        g.fillStyle = `rgba(${120 + Math.random() * 40 | 0},${60 + Math.random() * 30 | 0},30,.5)`;
        g.beginPath(); g.arc(Math.random() * s, Math.random() * s, Math.random() * 12, 0, 7); g.fill();
      }
      g.globalAlpha = 1;
    }),
    ground: () => canvasTex('ground', 512, (g, s) => {
      base(g, s, '#43463f'); noise(g, s, 26, true);
      g.globalAlpha = .22;
      for (let i = 0; i < 70; i++) {
        g.fillStyle = Math.random() < .5 ? '#2e332b' : '#565a4b';
        g.beginPath(); g.arc(Math.random() * s, Math.random() * s, Math.random() * 26 + 4, 0, 7); g.fill();
      }
      g.globalAlpha = 1;
    }),
    snow: () => canvasTex('snow', 512, (g, s) => {
      base(g, s, '#e7eef5'); noise(g, s, 9, false);
      g.globalAlpha = .55;
      for (let i = 0; i < 54; i++) {
        g.fillStyle = Math.random() < .5 ? '#f8fcff' : '#cdd9e4';
        g.beginPath(); g.arc(Math.random() * s, Math.random() * s, Math.random() * 58 + 10, 0, 7); g.fill();
      }
      g.globalAlpha = .18; g.strokeStyle = '#b9c8d6'; g.lineWidth = 2;
      for (let i = 0; i < 16; i++) {
        g.beginPath(); let x = Math.random() * s, y = Math.random() * s;
        g.moveTo(x, y);
        for (let k = 0; k < 3; k++) { x += (Math.random() - .5) * 90; y += (Math.random() - .5) * 90; g.lineTo(x, y); }
        g.stroke();
      }
      g.globalAlpha = 1;
    }),
    snowRoad: () => canvasTex('snowRoad', 256, (g, s) => {
      base(g, s, '#b6bfc7'); noise(g, s, 14, false);
      g.globalAlpha = .55;
      for (let i = 0; i < 34; i++) {
        g.fillStyle = Math.random() < .55 ? '#f3f8fc' : '#dbe4ec';
        g.beginPath(); g.arc(Math.random() * s, Math.random() * s, Math.random() * 26 + 6, 0, 7); g.fill();
      }
      g.globalAlpha = .22; g.fillStyle = '#5f666d';
      for (let i = 0; i < 3; i++) g.fillRect(Math.random() * s, 0, Math.random() * 12 + 5, s);
      g.globalAlpha = .3; g.fillStyle = '#8b949c';
      for (let i = 0; i < 5; i++) g.fillRect(0, Math.random() * s, s, Math.random() * 3 + 1);
      g.globalAlpha = 1;
    }),
    /* ---- 안양역 건물 외벽 (층 단위로 반복되는 파사드) ---- */
    facade0: () => canvasTex('facade0', 256, (g, s) => drawFacade(g, s, '#b3a795', '#5f5a52', '#3c4a54', '#d7cbb6')),
    facade1: () => canvasTex('facade1', 256, (g, s) => drawFacade(g, s, '#9a7c69', '#4a3b31', '#37464f', '#c6a992')),
    facade2: () => canvasTex('facade2', 256, (g, s) => drawFacade(g, s, '#8e9aa4', '#3d4854', '#2b3b46', '#c3d2dc')),
    shopfront0: () => canvasTex('shopfront0', 256, (g, s) => drawShopfront(g, s, 0xd8cdb8, 0x2f6f73, 0xffd98a)),
    shopfront1: () => canvasTex('shopfront1', 256, (g, s) => drawShopfront(g, s, 0xcdb79c, 0x8a3a34, 0xfff0c0)),
    shopfront2: () => canvasTex('shopfront2', 256, (g, s) => drawShopfront(g, s, 0xc0c6cc, 0x2f4a63, 0xffe6a8)),
    window: () => canvasTex('window', 128, (g, s) => {
      g.fillStyle = '#2a2d31'; g.fillRect(0, 0, s, s);
      const gr = g.createLinearGradient(0, 0, s, s);
      gr.addColorStop(0, '#1d2b34'); gr.addColorStop(.35, '#41606e'); gr.addColorStop(.46, '#8fb0bd');
      gr.addColorStop(.55, '#2b414d'); gr.addColorStop(1, '#131c22');
      g.fillStyle = gr; g.fillRect(7, 7, s - 14, s - 14);
      g.fillStyle = 'rgba(20,24,28,.9)';
      g.fillRect(s / 2 - 3, 7, 6, s - 14); g.fillRect(7, s / 2 - 3, s - 14, 6);
      g.strokeStyle = 'rgba(180,200,210,.18)'; g.lineWidth = 3;
      g.beginPath(); g.moveTo(14, s - 20); g.lineTo(s - 24, 14); g.stroke();
      g.strokeStyle = '#16181b'; g.lineWidth = 8; g.strokeRect(3, 3, s - 6, s - 6);
    }),
    rail: () => canvasTex('rail', 128, (g, s) => {
      base(g, s, '#6a7683'); noise(g, s, 10, false);
      for (let i = 0; i < 8; i++) {
        g.fillStyle = 'rgba(26,31,37,.55)';
        g.fillRect(0, i * 16 + 5, s, 6);
        g.fillStyle = 'rgba(190,205,220,.22)';
        g.fillRect(0, i * 16 + 3, s, 2);
      }
    }),
    grip: () => canvasTex('grip', 128, (g, s) => {
      base(g, s, '#2c3238'); noise(g, s, 16, true);
      g.fillStyle = 'rgba(10,12,14,.6)';
      for (let y = 0; y < s; y += 10) for (let x = 0; x < s; x += 10) {
        if (((x + y) / 10) % 2 === 0) g.fillRect(x, y, 5, 5);
      }
    }),
    glass: () => canvasTex('glass', 128, (g, s) => {
      const gr = g.createLinearGradient(0, 0, s, s);
      gr.addColorStop(0, '#25333d'); gr.addColorStop(.45, '#4a6472'); gr.addColorStop(.5, '#8fa8b4');
      gr.addColorStop(.62, '#2b3d47'); gr.addColorStop(1, '#151f26');
      g.fillStyle = gr; g.fillRect(0, 0, s, s);
    }),
    /* ---- 안양역 랜드마크용 (카카오 로드뷰 참고) ---- */
    /* 역 유리 커튼월 — 흰 창틀 격자 + 하늘 반사 */
    stationGlass: () => canvasTex('stationGlass', 512, (g, s) => {
      const gr = g.createLinearGradient(0, 0, s, s);
      gr.addColorStop(0, '#6ea3c2'); gr.addColorStop(.42, '#3f7093');
      gr.addColorStop(.52, '#5f9cbc'); gr.addColorStop(1, '#24455c');
      g.fillStyle = gr; g.fillRect(0, 0, s, s);
      const cw = s / 8, ch = s / 6;
      for (let i = 0; i < 8; i++) for (let j = 0; j < 6; j++) {
        const x = i * cw, y = j * ch;
        g.fillStyle = 'rgba(' + (150 + Math.random() * 70 | 0) + ',' + (200 + Math.random() * 45 | 0) + ',' + (228 + Math.random() * 27 | 0) + ',' + (0.04 + Math.random() * 0.14).toFixed(2) + ')';
        g.fillRect(x + 2, y + 2, cw - 4, ch - 4);
        g.fillStyle = 'rgba(255,255,255,.09)'; g.fillRect(x + 2, y + 2, cw - 4, 3);
      }
      g.strokeStyle = 'rgba(233,241,247,.9)'; g.lineWidth = 4;
      for (let i = 0; i <= 8; i++) { g.beginPath(); g.moveTo(i * cw, 0); g.lineTo(i * cw, s); g.stroke(); }
      for (let j = 0; j <= 6; j++) { g.beginPath(); g.moveTo(0, j * ch); g.lineTo(s, j * ch); g.stroke(); }
      g.fillStyle = 'rgba(255,255,255,.12)';
      g.beginPath(); g.moveTo(0, s * .72); g.lineTo(s * .54, 0); g.lineTo(s * .72, 0); g.lineTo(0, s * .92); g.fill();
    }),
    /* 역 앞 낡은 목재 슬랫 벽 (곳곳에 이끼) */
    slatWall: () => canvasTex('slatWall', 256, (g, s) => {
      base(g, s, '#9aa0a0'); noise(g, s, 18, false);
      g.fillStyle = 'rgba(122,126,122,.55)'; g.fillRect(0, s * .74, s, s * .26);
      for (let x = 0; x < s; x += 8) {
        const d = 40 + (Math.random() * 60 | 0);
        g.fillStyle = 'rgba(' + (95 + d * .4 | 0) + ',' + (88 + d * .35 | 0) + ',' + (72 + d * .3 | 0) + ',.88)';
        g.fillRect(x, 0, 6, s * .8);
        g.fillStyle = 'rgba(255,255,255,.10)'; g.fillRect(x, 0, 1.5, s * .8);
      }
      g.globalAlpha = .5;
      for (let i = 0; i < 44; i++) {
        g.fillStyle = 'rgba(' + (70 + Math.random() * 50 | 0) + ',' + (105 + Math.random() * 60 | 0) + ',' + (40 + Math.random() * 40 | 0) + ',.5)';
        g.fillRect(Math.random() * s, 0, 2 + Math.random() * 7, s * (.15 + Math.random() * .6));
      }
      g.globalAlpha = 1;
      g.fillStyle = 'rgba(178,184,180,.85)';
      for (let y = 0; y < s * .8; y += s * .26) g.fillRect(0, y, s, 6);
      g.fillStyle = 'rgba(60,62,58,.35)'; g.fillRect(0, s * .79, s, 4);
    }),
    /* 엔터식스 — 어두운 화강암 + 짙은 유리 */
    stoneDark: () => canvasTex('stoneDark', 256, (g, s) => {
      base(g, s, '#43474b'); noise(g, s, 22, true);
      g.strokeStyle = 'rgba(24,26,28,.5)'; g.lineWidth = 2;
      for (let y = 0, r = 0; y < s; y += 32, r++) {
        g.beginPath(); g.moveTo(0, y); g.lineTo(s, y); g.stroke();
        for (let x = (r % 2) * 32; x < s; x += 64) { g.beginPath(); g.moveTo(x, y); g.lineTo(x, y + 32); g.stroke(); }
      }
      g.fillStyle = 'rgba(206,214,220,.05)';
      for (let i = 0; i < 12; i++) g.fillRect(0, Math.random() * s, s, 2 + Math.random() * 3);
    }),
    towerGlass: () => canvasTex('towerGlass', 256, (g, s) => {
      const gr = g.createLinearGradient(0, 0, s * .6, s);
      gr.addColorStop(0, '#38525f'); gr.addColorStop(.5, '#22333c'); gr.addColorStop(1, '#16232a');
      g.fillStyle = gr; g.fillRect(0, 0, s, s);
      const cw = s / 4, ch = s / 8;
      for (let i = 0; i < 4; i++) for (let j = 0; j < 8; j++) {
        g.fillStyle = 'rgba(' + (140 + Math.random() * 60 | 0) + ',' + (180 + Math.random() * 50 | 0) + ',' + (200 + Math.random() * 40 | 0) + ',' + (0.03 + Math.random() * 0.10).toFixed(2) + ')';
        g.fillRect(i * cw + 2, j * ch + 2, cw - 4, ch - 4);
      }
      g.strokeStyle = 'rgba(190,202,210,.5)'; g.lineWidth = 2.5;
      for (let i = 0; i <= 4; i++) { g.beginPath(); g.moveTo(i * cw, 0); g.lineTo(i * cw, s); g.stroke(); }
      for (let j = 0; j <= 8; j++) { g.beginPath(); g.moveTo(0, j * ch); g.lineTo(s, j * ch); g.stroke(); }
    }),
    dot: () => canvasTex('dot', 64, (g, s) => {
      const gr = g.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
      gr.addColorStop(0, 'rgba(255,80,60,1)');
      gr.addColorStop(.25, 'rgba(255,40,30,.95)');
      gr.addColorStop(.55, 'rgba(255,20,20,.28)');
      gr.addColorStop(1, 'rgba(255,0,0,0)');
      g.fillStyle = gr; g.fillRect(0, 0, s, s);
    }),
    flash: () => canvasTex('flash', 128, (g, s) => {
      const c = s / 2;
      g.translate(c, c);
      const gr = g.createRadialGradient(0, 0, 0, 0, 0, c);
      gr.addColorStop(0, 'rgba(255,255,230,1)');
      gr.addColorStop(.2, 'rgba(255,220,130,.95)');
      gr.addColorStop(.55, 'rgba(255,150,40,.35)');
      gr.addColorStop(1, 'rgba(255,120,0,0)');
      g.fillStyle = gr; g.beginPath(); g.arc(0, 0, c, 0, 7); g.fill();
      g.globalCompositeOperation = 'lighter';
      g.fillStyle = 'rgba(255,240,200,.85)';
      for (let i = 0; i < 6; i++) {
        g.rotate(Math.PI / 3); g.beginPath();
        g.moveTo(0, -4); g.lineTo(c * 0.95, 0); g.lineTo(0, 4); g.closePath(); g.fill();
      }
    }),
    smoke: () => canvasTex('smoke', 128, (g, s) => {
      const gr = g.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
      gr.addColorStop(0, 'rgba(220,220,220,.75)'); gr.addColorStop(.5, 'rgba(180,180,180,.25)');
      gr.addColorStop(1, 'rgba(160,160,160,0)');
      g.fillStyle = gr; g.fillRect(0, 0, s, s);
    }),
    shadow: () => canvasTex('shadow', 64, (g, s) => {
      const gr = g.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
      gr.addColorStop(0, 'rgba(0,0,0,.78)');
      gr.addColorStop(.55, 'rgba(0,0,0,.42)');
      gr.addColorStop(1, 'rgba(0,0,0,0)');
      g.fillStyle = gr; g.fillRect(0, 0, s, s);
    }),
    hole: () => canvasTex('hole', 64, (g, s) => {
      const gr = g.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
      gr.addColorStop(0, 'rgba(8,8,8,.95)'); gr.addColorStop(.42, 'rgba(18,18,18,.8)');
      gr.addColorStop(.62, 'rgba(90,86,80,.35)'); gr.addColorStop(1, 'rgba(90,86,80,0)');
      g.fillStyle = gr; g.fillRect(0, 0, s, s);
    }),

    /* ---- 🛢️ 파란 강철 드럼통 (닳은 도장 · 리브 · 녹) ---- */
    barrelBlue: () => canvasTex('barrelBlue', 512, (g, s) => {
      const Y = (v) => s * (1 - v);            // 드럼 높이 0(바닥)~1(위) → 캔버스 y
      /* 파란 도장 (위쪽이 살짝 밝게) */
      const grd = g.createLinearGradient(0, 0, s * 0.4, s);
      grd.addColorStop(0, '#4095cf');
      grd.addColorStop(.32, '#2f80bb');
      grd.addColorStop(.68, '#2a72ab');
      grd.addColorStop(1, '#23639a');
      g.fillStyle = grd; g.fillRect(0, 0, s, s);
      /* 세로 도장 결 */
      g.globalAlpha = .10;
      for (let i = 0; i < 110; i++) {
        g.fillStyle = Math.random() < .5 ? '#9ed0ee' : '#164468';
        g.fillRect(Math.random() * s, 0, Math.random() * 3 + 0.6, s);
      }
      g.globalAlpha = 1;
      noise(g, s, 14, false);
      /* 리브 골 — 위쪽 하이라이트 · 아래쪽 그림자 (지오메트리 리브와 같은 위치) */
      const band = (y0, y1) => {
        const n = 3, span = (y1 - y0) / n;
        for (let i = 0; i < n; i++) {
          const a = y0 + i * span;
          const top = a + span * 0.26, bot = a + span * 0.74;
          /* 골 안쪽은 어둡게 */
          g.fillStyle = 'rgba(4,20,34,.34)';
          g.fillRect(0, Y(a + span * 0.10), s, Math.max(1, Y(a) - Y(a + span * 0.10)));
          const hg = g.createLinearGradient(0, Y(bot), 0, Y(top));
          hg.addColorStop(0, 'rgba(196,232,252,.62)');
          hg.addColorStop(.20, 'rgba(158,210,240,.22)');
          hg.addColorStop(.62, 'rgba(8,32,54,.22)');
          hg.addColorStop(.94, 'rgba(4,20,36,.62)');
          g.fillStyle = hg; g.fillRect(0, Y(bot), s, Math.max(1, Y(top) - Y(bot)));
          g.fillStyle = 'rgba(3,16,30,.55)';
          g.fillRect(0, Y(a + span * 0.86), s, Math.max(1.5, s * 0.007));
          g.fillStyle = 'rgba(210,240,255,.26)';
          g.fillRect(0, Y(a + span * 0.24), s, Math.max(1, s * 0.005));
        }
      };
      band(0.108, 0.338); band(0.548, 0.778);
      /* 녹 · 때 — 위 테두리와 아래 테두리에 몰려 있다 */
      const rust = (vC, spread, count, size, alpha) => {
        for (let i = 0; i < count; i++) {
          const x = Math.random() * s;
          const y = Y(U.clamp(vC + (Math.random() - .5) * spread, 0, 1));
          const r = size * (.4 + Math.random());
          const a = (alpha || .26) * (.4 + Math.random());
          const rg = g.createRadialGradient(x, y, 0, x, y, r);
          rg.addColorStop(0, 'rgba(40,26,17,' + a.toFixed(3) + ')');
          rg.addColorStop(.55, 'rgba(72,49,31,' + (a * .55).toFixed(3) + ')');
          rg.addColorStop(1, 'rgba(72,49,31,0)');
          g.fillStyle = rg; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill();
        }
      };
      rust(0.95, 0.12, 34, 30, .42);
      rust(0.03, 0.11, 38, 28, .46);
      rust(0.36, 0.06, 12, 18, .22);
      rust(0.78, 0.06, 10, 16, .22);
      /* 큰 검댕 자국 */
      for (let k = 0; k < 5; k++) {
        const x = Math.random() * s, y = Y(.58 + Math.random() * .28);
        const r = 22 + Math.random() * 44;
        const rg = g.createRadialGradient(x, y, 0, x, y, r);
        rg.addColorStop(0, 'rgba(22,25,28,.34)');
        rg.addColorStop(1, 'rgba(22,25,28,0)');
        g.fillStyle = rg; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill();
      }
      /* 위 테두리에서 흘러내린 녹물 */
      g.globalAlpha = .20;
      for (let i = 0; i < 20; i++) {
        g.fillStyle = '#43301e';
        g.fillRect(Math.random() * s, Y(.94), 1 + Math.random() * 2.4, 12 + Math.random() * 52);
      }
      g.globalAlpha = 1;
      /* 위·아래 어두운 테두리 띠 (붉은 기가 도는 녹슨 쇠) */
      g.fillStyle = 'rgba(38,24,15,.66)'; g.fillRect(0, 0, s, Y(.884));
      g.fillStyle = 'rgba(38,24,15,.62)'; g.fillRect(0, Y(.058), s, s - Y(.058));
      g.globalAlpha = .5;
      for (let i = 0; i < 26; i++) {
        const up = Math.random() < .5;
        const y = up ? Math.random() * Y(.884) : Y(.058) + Math.random() * (s - Y(.058));
        g.fillStyle = 'rgba(122,74,38,1)';
        g.beginPath(); g.arc(Math.random() * s, y, 2 + Math.random() * 9, 0, 7); g.fill();
      }
      g.globalAlpha = 1;
      /* 테두리 안쪽 얇은 하이라이트 */
      g.fillStyle = 'rgba(210,175,140,.20)'; g.fillRect(0, Y(.884), s, 2);
      g.fillStyle = 'rgba(180,150,120,.16)'; g.fillRect(0, Y(.058) - 2, s, 2);
    }),
  };

  /* ---------- shared materials ---------- */
  U.matCache = {};
  U.snowMat = function () {
    if (!U.matCache.snow) {
      U.matCache.snow = new THREE.MeshLambertMaterial({ color: 0xffffff, emissive: 0x2b3540 });
    }
    return U.matCache.snow;
  };
  U.mat = function (kind, rx, ry) {
    const key = kind + '|' + (rx || 0) + '|' + (ry || 0);
    if (U.matCache[key]) return U.matCache[key];
    const map = U.tex[kind]();
    const t = map.clone();
    t.needsUpdate = true;
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(rx || 1, ry || 1);
    const m = new THREE.MeshLambertMaterial({ map: t, color: 0xffffff });
    U.matCache[key] = m;
    return m;
  };
  U.flat = function (hex, opts) {
    const key = 'flat' + hex + JSON.stringify(opts || {});
    if (U.matCache[key]) return U.matCache[key];
    const m = new THREE.MeshLambertMaterial(Object.assign({ color: hex }, opts || {}));
    U.matCache[key] = m;
    return m;
  };
  U.glow = function (hex) {
    const key = 'glow' + hex;
    if (U.matCache[key]) return U.matCache[key];
    U.matCache[key] = new THREE.MeshBasicMaterial({ color: hex });
    return U.matCache[key];
  };

  /* ---------- 공유 지오메트리 (저사양: 상자·판은 1개를 늘려 쓴다) ---------- */
  U.unitBox = function () {
    if (!U._unitBox) {
      U._unitBox = new THREE.BoxGeometry(1, 1, 1);
      U._unitBox.userData.shared = true;
    }
    return U._unitBox;
  };
  U.planeGeo = function () {
    if (!U._planeGeo) {
      U._planeGeo = new THREE.PlaneGeometry(1, 1);
      U._planeGeo.userData.shared = true;
    }
    return U._planeGeo;
  };

  /* ---------- 쌓인 눈 (부드러운 눈더미 판) ----------
     바닥은 물건 위에 딱 붙고, 가장자리는 살짝 밖으로 부풀었다가(overhang)
     위로 갈수록 둥글게 줄어드는 8각 고리 4단. 단위 크기 = 가로·세로 1, 높이 1
     (밑면이 y=0). 저사양을 위해 한 번 만들어 함께 쓴다. */
  U.snowGeo = function (variant) {
    const key = 'snow' + (variant | 0);
    if (!U._snowGeo) U._snowGeo = {};
    if (U._snowGeo[key]) return U._snowGeo[key];
    const profiles = [
      /* [y, half-size] — 살짝 부푼 뒤 처마처럼 내려앉는 단면 */
      [[0.00, 0.455], [0.30, 0.500], [0.58, 0.492], [0.80, 0.430], [1.00, 0.255]],
      [[0.00, 0.470], [0.22, 0.500], [0.50, 0.496], [0.76, 0.440], [1.00, 0.225]],
      [[0.00, 0.440], [0.34, 0.498], [0.64, 0.486], [0.86, 0.395], [1.00, 0.200]]
    ];
    const prof = profiles[Math.abs(variant | 0) % profiles.length];
    /* 8각 고리 (모서리를 조금 죽인 네모) */
    const corner = 0.72;
    const ring = (s) => [[s, s * corner], [s * corner, s], [-s * corner, s], [-s, s * corner],
                         [-s, -s * corner], [-s * corner, -s], [s * corner, -s], [s, -s * corner]];
    const pos = [];
    const push = (x, y, z) => { pos.push(x, y, z); };
    const rings = prof.map(r => ({ y: r[0], pts: ring(r[1]) }));
    for (let i = 0; i < rings.length - 1; i++) {
      const a = rings[i], b = rings[i + 1];
      for (let k = 0; k < 8; k++) {
        const k2 = (k + 1) % 8;
        const a0 = a.pts[k], a1 = a.pts[k2], b0 = b.pts[k], b1 = b.pts[k2];
        push(a0[0], a.y, a0[1]); push(b0[0], b.y, b0[1]); push(b1[0], b.y, b1[1]);
        push(a0[0], a.y, a0[1]); push(b1[0], b.y, b1[1]); push(a1[0], a.y, a1[1]);
      }
    }
    /* 꼭대기 — 납작한 뚜껑 */
    const top = rings[rings.length - 1];
    for (let k = 0; k < 8; k++) {
      const k2 = (k + 1) % 8;
      push(0, top.y, 0);
      push(top.pts[k2][0], top.y, top.pts[k2][1]);
      push(top.pts[k][0], top.y, top.pts[k][1]);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.computeVertexNormals();
    g.computeBoundingSphere();
    g.userData.shared = true;
    U._snowGeo[key] = g;
    return g;
  };

  /* ---------- 한글 간판 텍스처 ---------- */
  const KFONT = '"Malgun Gothic","Apple SD Gothic Neo","Noto Sans KR","NanumGothic",sans-serif';
  function pixTex(key, W, H, draw) {
    const k = 'px:' + key;
    if (texCache[k]) return texCache[k];
    const c = document.createElement('canvas');
    c.width = W; c.height = H;
    draw(c.getContext('2d'), W, H);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 2;
    texCache[k] = t;
    return t;
  }
  U.pixTex = pixTex;

  /* 글자 한 줄/세로쓰기 간판 — 같은 글자는 한 번만 만든다 */
  U.signTex = function (text, o) {
    o = o || {};
    const key = 'tx:' + text + '|' + (o.sub || '') + '|' + (o.bg || '#14161a') + '|' +
      (o.fg || '#fff') + '|' + (o.vert ? 1 : 0) + '|' + (o.accent || '') + '|' + (o.scale || 1);
    if (texCache[key]) return texCache[key];
    const vertical = !!o.vert;
    const W = vertical ? 128 : (o.w || 512);
    const H = vertical ? 512 : (o.h || 128);
    const c = document.createElement('canvas'); c.width = W; c.height = H;
    const g = c.getContext('2d');
    g.fillStyle = o.bg || '#14161a'; g.fillRect(0, 0, W, H);
    if (o.accent) { g.fillStyle = o.accent; g.fillRect(0, 0, W, Math.max(5, H * 0.08)); }
    g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillStyle = o.fg || '#ffffff';
    if (vertical) {
      const chars = Array.from(text);
      const rows = chars.length + (o.sub ? 1.3 : 0.3);
      const cell = H / rows;
      const fs = Math.min(W * 0.74, cell * 0.84) * (o.scale || 1);
      g.font = 'bold ' + Math.max(10, fs).toFixed(0) + 'px ' + KFONT;
      chars.forEach((ch, i) => g.fillText(ch, W / 2, cell * (i + 0.6)));
      if (o.sub) {
        g.font = 'bold ' + Math.max(8, fs * 0.42).toFixed(0) + 'px ' + KFONT;
        g.fillText(o.sub, W / 2, cell * (chars.length + 0.8));
      }
    } else {
      let fs = H * 0.56 * (o.scale || 1);
      g.font = 'bold ' + fs.toFixed(0) + 'px ' + KFONT;
      while (fs > 8 && g.measureText(text).width > W * 0.9) {
        fs *= 0.92;
        g.font = 'bold ' + fs.toFixed(0) + 'px ' + KFONT;
      }
      g.fillText(text, W / 2, o.sub ? H * 0.42 : H * 0.52);
      if (o.sub) {
        g.font = 'bold ' + Math.max(8, fs * 0.44).toFixed(0) + 'px ' + KFONT;
        g.fillStyle = o.subFg || 'rgba(255,255,255,.82)';
        g.fillText(o.sub, W / 2, H * 0.78);
      }
    }
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 2;
    texCache[key] = t;
    return t;
  };
  /* 간판 재질 — 불 켜진 간판처럼 밝게 (MeshBasic) */
  U.signMat = function (text, o) {
    o = o || {};
    const key = 'sign|' + text + '|' + JSON.stringify(o);
    if (U.matCache[key]) return U.matCache[key];
    U.matCache[key] = new THREE.MeshBasicMaterial({
      map: U.signTex(text, o), transparent: !!o.transparent,
      alphaTest: o.transparent ? 0.35 : 0, toneMapped: false
    });
    return U.matCache[key];
  };
  /* 픽셀 텍스처 재질 (버스 도색·공사 가림막 등) */
  U.pixMat = function (texKey, alloc) {
    const key = 'pix|' + texKey;
    if (U.matCache[key]) return U.matCache[key];
    U.matCache[key] = new THREE.MeshLambertMaterial({ map: alloc(), color: 0xffffff });
    return U.matCache[key];
  };

  /* ---- 버스 측면 도색 (경기도 적색·시내 파랑·시외 보라) ---- */
  U.busTex = function (kind) {
    return pixTex('bus:' + kind, 512, 128, (g, W, H) => {
      const P = {
        red333: { body: '#f6f7f9', band: '#c8332f', num: '333', name: '경기고속', sub: '안양역' },
        gyeonggi: { body: '#f8f3f5', band: '#d34a63', num: '9700', name: '경기도 GYEONGGIDO', sub: 'G BUS' },
        blue2: { body: '#eef4fa', band: '#1f57a8', num: '2', name: '안양시내버스', sub: '범계 · 안양역' },
        purple: { body: '#7d6a96', band: '#4b3a66', num: '5188', name: '한양고속', sub: '시외버스' }
      }[kind] || { body: '#f6f7f9', band: '#c8332f', num: '333', name: '', sub: '' };
      g.fillStyle = P.body; g.fillRect(0, 0, W, H);
      g.fillStyle = P.band; g.fillRect(0, H * 0.72, W, H * 0.28);
      g.fillRect(0, H * 0.05, W, H * 0.06);
      for (let i = 0; i < 7; i++) {
        const x = 18 + i * 70;
        g.fillStyle = '#1b2730'; g.fillRect(x, H * 0.17, 64, H * 0.44);
        g.fillStyle = 'rgba(150,190,215,.13)'; g.fillRect(x + 3, H * 0.19, 58, H * 0.16);
      }
      g.fillStyle = 'rgba(0,0,0,.16)'; g.fillRect(0, H * 0.63, W, 3);
      /* 뒷문 */
      g.fillStyle = 'rgba(20,28,34,.85)'; g.fillRect(W * 0.72, H * 0.17, 26, H * 0.55);
      /* 노선 번호 */
      g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillStyle = kind === 'blue2' ? '#ffd75e' : '#ffffff';
      g.font = 'bold ' + (kind === 'blue2' ? 52 : 44) + 'px ' + KFONT;
      g.fillText(P.num, W * 0.18, H * 0.87);
      g.fillStyle = 'rgba(255,255,255,.92)';
      g.font = 'bold 20px ' + KFONT;
      g.textAlign = 'left';
      g.fillText(P.name, W * 0.34, H * 0.87);
      g.fillStyle = 'rgba(255,255,255,.7)'; g.font = 'bold 15px ' + KFONT;
      g.fillText(P.sub, W * 0.34, H * 0.96);
    });
  };

  /* ---- 자전거 거치대 줄 (투명 배경 실루엣) ---- */
  U.bikeTex = function () {
    return pixTex('bikeRow', 512, 128, (g, W, H) => {
      g.clearRect(0, 0, W, H);
      for (let i = 0; i < 11; i++) {
        const x = 24 + i * 45, y = H * 0.66;
        g.strokeStyle = i % 3 === 0 ? 'rgba(38,44,50,.95)' : 'rgba(26,30,34,.92)';
        g.lineWidth = 3.4;
        g.beginPath(); g.arc(x - 13, y, 12, 0, 7); g.stroke();
        g.beginPath(); g.arc(x + 14, y, 12, 0, 7); g.stroke();
        g.beginPath(); g.moveTo(x - 13, y); g.lineTo(x - 2, y - 17); g.lineTo(x + 7, y - 17); g.lineTo(x + 14, y); g.stroke();
        g.beginPath(); g.moveTo(x - 2, y - 17); g.lineTo(x + 3, y); g.stroke();
        g.beginPath(); g.moveTo(x + 7, y - 17); g.lineTo(x + 2, y - 26); g.stroke();
        g.beginPath(); g.moveTo(x - 7, y - 19); g.lineTo(x + 1, y - 19); g.stroke();
      }
    });
  };

  /* ---- 공사 가림막 · 정류장 광고판 ---- */
  U.hoardingTex = function () {
    return pixTex('hoarding', 512, 128, (g, W, H) => {
      g.fillStyle = '#f4f8fb'; g.fillRect(0, 0, W, H);
      g.fillStyle = '#1d4f92'; g.fillRect(0, 0, W, 16);
      g.fillStyle = '#dfe8f1';
      for (let x = 0; x < W; x += 128) g.fillRect(x, 16, 3, H - 16);
      g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillStyle = '#1d4f92'; g.font = 'bold 30px ' + KFONT;
      g.fillText('안양역 푸르지오 더샵 신축공사', W * 0.5, H * 0.42);
      g.fillStyle = '#c8332f'; g.font = 'bold 20px ' + KFONT;
      g.fillText('공사중 · 안전제일 · 출입금지', W * 0.5, H * 0.72);
    });
  };
  U.busAdTex = function () {
    return pixTex('busAd', 128, 128, (g, W, H) => {
      const gr = g.createLinearGradient(0, 0, W, H);
      gr.addColorStop(0, '#ffd35c'); gr.addColorStop(1, '#f08a3c');
      g.fillStyle = gr; g.fillRect(0, 0, W, H);
      g.fillStyle = '#20303a'; g.font = 'bold 26px ' + KFONT;
      g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillText('버스', W / 2, H * 0.28);
      g.fillText('노선', W / 2, H * 0.5);
      g.fillStyle = '#fff8e6'; g.font = 'bold 15px ' + KFONT;
      g.fillText('09145', W / 2, H * 0.72);
      g.fillStyle = '#1d4f92'; g.fillRect(0, H * 0.86, W, H * 0.14);
    });
  };

  /* ---- 롯데하이마트 현수막 (엔터식스 타워) ---- */
  U.himartTex = function () {
    return pixTex('himart', 384, 512, (g, W, H) => {
      g.fillStyle = '#d6246e'; g.fillRect(0, 0, W, H);
      g.fillStyle = 'rgba(255,255,255,.12)'; g.fillRect(0, 0, W, H * 0.06);
      g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillStyle = '#ffffff';
      g.font = 'bold 40px ' + KFONT;
      g.fillText('가전이 쉬워지는 곳', W / 2, H * 0.2);
      g.font = 'bold 76px ' + KFONT;
      g.fillText('롯데하이마트', W / 2, H * 0.42);
      g.font = 'bold 26px ' + KFONT;
      g.fillText('엔터식스 안양역점 6F', W / 2, H * 0.58);
      /* 로고 원 */
      g.fillStyle = '#ffffff';
      g.beginPath(); g.arc(W / 2, H * 0.78, 46, 0, 7); g.fill();
      g.fillStyle = '#d6246e'; g.font = 'bold 44px ' + KFONT;
      g.fillText('L', W / 2, H * 0.78 + 2);
      g.fillStyle = 'rgba(255,255,255,.9)'; g.font = 'bold 20px ' + KFONT;
      g.fillText('LOTTE Hi-MART', W / 2, H * 0.92);
    });
  };

  /* 공유 바퀴 지오메트리 */
  U.wheelGeo = function () {
    if (!U._wheelGeo) {
      U._wheelGeo = new THREE.CylinderGeometry(0.52, 0.52, 0.34, 10);
      U._wheelGeo.userData.shared = true;
    }
    return U._wheelGeo;
  };

  /* ---------- 🛢️ 파란 강철 드럼통 (공유 지오메트리 1개) ----------
     몸통은 Lathe로 리브(골)까지 한 덩어리, 뚜껑·마개를 합쳐 메시 1개로 만든다.
     어두운 테두리는 정점 색(vertexColor)으로 칠해 재질은 하나만 쓴다. */
  function mergeParts(parts) {
    let total = 0;
    const geos = parts.map((p) => {
      const g = p.geo.index ? p.geo.toNonIndexed() : p.geo;
      total += g.attributes.position.count;
      return { g, color: p.color, pos: g.attributes.position };
    });
    const pos = new Float32Array(total * 3), nor = new Float32Array(total * 3);
    const uv = new Float32Array(total * 2), col = new Float32Array(total * 3);
    let o = 0;
    for (const it of geos) {
      const n = it.pos.count;
      pos.set(it.pos.array, o * 3);
      if (it.g.attributes.normal) nor.set(it.g.attributes.normal.array, o * 3);
      if (it.g.attributes.uv) uv.set(it.g.attributes.uv.array, o * 2);
      for (let i = 0; i < n; i++) {
        const c = typeof it.color === 'function'
          ? it.color(it.pos.getX(i), it.pos.getY(i), it.pos.getZ(i)) : it.color;
        col[(o + i) * 3] = c[0]; col[(o + i) * 3 + 1] = c[1]; col[(o + i) * 3 + 2] = c[2];
      }
      o += n;
    }
    const out = new THREE.BufferGeometry();
    out.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    out.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
    out.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    out.setAttribute('color', new THREE.BufferAttribute(col, 3));
    out.computeBoundingSphere();
    return out;
  }

  U.barrelGeo = function () {
    if (U._barrelGeo) return U._barrelGeo;
    const H = 0.90;
    const pt = [];
    const P = (y, r) => pt.push(new THREE.Vector2(r, y));
    /* 바닥에 말린 테두리 */
    P(0.000, 0.246); P(0.009, 0.272); P(0.021, 0.288);
    P(0.039, 0.292); P(0.053, 0.284); P(0.072, 0.279);
    /* 골(리브) 밴드 — 안쪽 골과 바깥 능선을 또렷하게 */
    const band = (y0, y1, rib) => {
      const n = 3, span = (y1 - y0) / n;
      P(y0, 0.276);
      for (let i = 0; i < n; i++) {
        const a = y0 + i * span;
        P(a + span * 0.10, 0.276);
        P(a + span * 0.26, rib);
        P(a + span * 0.74, rib);
        P(a + span * 0.90, 0.276);
      }
      P(y1, 0.276);
    };
    band(0.108, 0.338, 0.301);
    P(0.430, 0.281); P(0.505, 0.283);
    band(0.548, 0.778, 0.300);
    P(0.816, 0.279);
    /* 위에 말린 테두리 */
    P(0.840, 0.285); P(0.853, 0.294); P(0.866, 0.297); P(0.877, 0.290); P(0.882, 0.277);
    const body = new THREE.LatheGeometry(pt, 20);
    /* v 좌표를 실제 높이에 맞춰 텍스처의 리브 선과 지오메트리 리브를 일치시킨다 */
    const bp = body.attributes.position, buv = body.attributes.uv;
    for (let i = 0; i < bp.count; i++) buv.setY(i, U.clamp(bp.getY(i) / H, 0, 1));
    buv.needsUpdate = true;

    /* 뚜껑 (테두리 안쪽으로 살짝 들어가게) */
    const lid = new THREE.CircleGeometry(0.270, 20);
    lid.rotateX(-Math.PI / 2);
    lid.translate(0, 0.856, 0);
    const luv = lid.attributes.uv;
    for (let i = 0; i < luv.count; i++) {
      luv.setXY(i, 0.06 + luv.getX(i) * 0.20, 0.40 + luv.getY(i) * 0.14);
    }
    luv.needsUpdate = true;

    /* 위쪽 마개 */
    const bung = new THREE.CylinderGeometry(0.044, 0.046, 0.030, 10);
    bung.translate(0.098, 0.868, -0.082);
    const uuv = bung.attributes.uv;
    for (let i = 0; i < uuv.count; i++) uuv.setXY(i, 0.30 + uuv.getX(i) * 0.10, 0.40 + uuv.getY(i) * 0.10);
    uuv.needsUpdate = true;

    const rimDark = [0.86, 0.78, 0.72];
    const geo = mergeParts([
      { geo: body, color: (x, y) => (y < 0.058 || y > 0.838 ? rimDark : [1, 1, 1]) },
      { geo: lid, color: [0.92, 0.94, 0.96] },
      { geo: bung, color: [0.34, 0.29, 0.26] }
    ]);
    body.dispose(); lid.dispose(); bung.dispose();
    U._barrelGeo = geo;
    return geo;
  };

  U.barrelMat = function () {
    const key = 'barrelSteel';
    if (U.matCache[key]) return U.matCache[key];
    const m = new THREE.MeshLambertMaterial({ map: U.tex.barrelBlue(), vertexColors: true });
    U.matCache[key] = m;
    return m;
  };

  /* ---------- audio ---------- */
  U.Audio = class {
    constructor() { this.ctx = null; this.on = true; this.noiseBuf = null; this.gunBuf = null; this.gunTrying = false;
      /* 🎯 카스 AWP 효과음 세트 — 이름 → 디코드된 AudioBuffer */
      this.sfx = {}; this.sfxTrying = {}; }
    init() {
      if (this.ctx) return;
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      this.ctx = new AC();
      const len = this.ctx.sampleRate * 0.5;
      const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      const d = buf.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 0.4);
      this.noiseBuf = buf;
      this.master = this.ctx.createGain();
      this.master.gain.value = 0.5;
      this.master.connect(this.ctx.destination);
      this.loadGunSample();
      this.loadSfx();
    }
    /* 🎯 카스 AWP 효과음 세트 — 총성 · 노리쇠 · 탄창 빼기/끼우기 (audio/awp_*.mp3)
       lmg_fire01.mp3 와 같이 한 번만 디코드해 두고, 재생할 때마다 새 소스로 얹는다 */
    loadSfx() {
      this.loadSfxOne('awpShot', 'audio/awp_shot.mp3');
      this.loadSfxOne('awpBolt', 'audio/awp_bolt.mp3');
      this.loadSfxOne('awpClipOut', 'audio/awp_clipout.mp3');
      this.loadSfxOne('awpClipIn', 'audio/awp_clipin.mp3');
      this.loadSfxOne('hitFlesh', 'audio/hit_flesh.mp3');
      this.loadSfxOne('scream', 'audio/scream_2.mp3');
      this.loadSfxOne('m4ClipOut', 'audio/m4a1_clipout.mp3');
      this.loadSfxOne('m4ClipIn', 'audio/m4a1_clipin.mp3');
      this.loadSfxOne('m4Bolt', 'audio/m4a1_bolt_release.mp3');
      /* 🔫 데저트 이글 — 총성 · 탄창 빼기/끼우기 · 슬라이드 스톱 레버(슬라이드 해제) */
      this.loadSfxOne('deagleShot', 'audio/deagle_shot.mp3');
      this.loadSfxOne('deagleClipOut', 'audio/deagle_clipout.mp3');
      this.loadSfxOne('deagleClipIn', 'audio/deagle_clipin.mp3');
      this.loadSfxOne('deagleSlide', 'audio/deagle_sliderelease.mp3');
    }
    loadSfxOne(name, url) {
      if (!this.ctx || this.sfx[name] || this.sfxTrying[name]) return;
      if (!window.fetch) return;
      this.sfxTrying[name] = true;
      const ctx = this.ctx;
      fetch(url, { cache: 'force-cache' })
        .then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(new Error('sfx ' + r.status))))
        .then((ab) => new Promise((res, rej) => {
          let settled = false;
          const ok = (b) => { if (!settled) { settled = true; res(b); } };
          const bad = (e) => { if (!settled) { settled = true; rej(e || new Error('decode')); } };
          try {
            const p = ctx.decodeAudioData(ab, ok, bad);
            if (p && p.then) p.then(ok).catch(bad);
          } catch (e) { bad(e); }
        }))
        .then((b) => { this.sfx[name] = b; this.sfxTrying[name] = false; })
        .catch(() => { this.sfxTrying[name] = false; });
    }
    /* 샘플 한 조각 — delay(초) 뒤에 vol 로, rate 로 피치를 살짝 바꿔 재생
       · 끝에 20ms 페이드를 넣어 잘린 소리의 '딸깍'을 막는다
       · 버퍼가 아직 없으면 false — 부르는 쪽이 합성음으로 대신한다 */
    playSfx(name, o) {
      o = o || {};
      if (!this.on || !this.ctx) return false;
      const b = this.sfx[name];
      if (!b) return false;
      const rate = o.rate || 1;
      const dur = (b.duration || 0.2) / rate;
      const t = this.ctx.currentTime + Math.max(0, o.delay || 0);
      const src = this.ctx.createBufferSource();
      src.buffer = b;
      src.playbackRate.value = rate;
      const g = this.ctx.createGain();
      const v = o.vol == null ? 1 : o.vol;
      g.gain.setValueAtTime(v, t);
      if (dur > 0.06) {
        g.gain.setValueAtTime(v, t + dur - 0.02);
        g.gain.linearRampToValueAtTime(0.0001, t + dur);
      }
      const p = this._panNode(o.pan);
      src.connect(g);
      if (p) { g.connect(p); p.connect(this.master); } else g.connect(this.master);
      src.start(t); src.stop(t + dur + 0.02);
      return true;
    }
    /* 🎯 M4A1 진짜 총성 — audio/lmg_fire01.mp3 를 한 번만 디코드해 두고 매 발마다 새 소스로 겹쳐 재생 */
    loadGunSample() {
      if (!this.ctx || this.gunBuf || this.gunTrying) return;
      if (!window.fetch) return;
      this.gunTrying = true;
      const ctx = this.ctx;
      fetch('audio/lmg_fire01.mp3', { cache: 'force-cache' })
        .then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(new Error('sfx ' + r.status))))
        .then((ab) => new Promise((res, rej) => {
          let settled = false;
          const ok = (b) => { if (!settled) { settled = true; res(b); } };
          const bad = (e) => { if (!settled) { settled = true; rej(e || new Error('decode')); } };
          try {
            const p = ctx.decodeAudioData(ab, ok, bad);
            if (p && p.then) p.then(ok).catch(bad);
          } catch (e) { bad(e); }
        }))
        .then((b) => { this.gunBuf = b; this.gunTrying = false; })
        .catch(() => { this.gunTrying = false; });
    }
    /* 샘플 한 발 — 겹쳐 재생해도 서로 끊기지 않는다 (빠른 연사 대응) */
    playGun(vol, rate) {
      if (!this.on || !this.ctx || !this.gunBuf) return false;
      const t = this.ctx.currentTime;
      const src = this.ctx.createBufferSource();
      src.buffer = this.gunBuf;
      src.playbackRate.value = rate || 1;
      const dur = Math.min(0.34, (this.gunBuf.duration || 0.3));
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(vol == null ? 0.85 : vol, t);
      g.gain.exponentialRampToValueAtTime(0.0008, t + dur);
      src.connect(g); g.connect(this.master);
      src.start(t); src.stop(t + dur + 0.03);
      return true;
    }
    resume() { if (this.ctx && this.ctx.state === 'suspended') this.ctx.resume(); }
    /* ---- 예약 재생 도우미 — 지연(초)·패닝까지 지정해 소리를 겹쳐 쌓는다 ---- */
    _panNode(pan) {
      if (pan && this.ctx && this.ctx.createStereoPanner) {
        const p = this.ctx.createStereoPanner();
        p.pan.value = Math.max(-1, Math.min(1, pan));
        return p;
      }
      return null;
    }
    /* 잡음 한 조각 — delay 초 뒤에 dur 만큼 (빠른 어택 → 지수 감쇠) */
    _nzAt(delay, dur, vol, type, freq, q, sweep, pan) {
      if (!this.on || !this.ctx || !this.noiseBuf) return;
      const t = this.ctx.currentTime + Math.max(0, delay || 0);
      const src = this.ctx.createBufferSource(); src.buffer = this.noiseBuf; src.loop = true;
      const f = this.ctx.createBiquadFilter(); f.type = type || 'bandpass';
      f.frequency.setValueAtTime(freq, t); f.Q.value = q || 1;
      if (sweep) f.frequency.exponentialRampToValueAtTime(Math.max(60, sweep), t + dur);
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.0008, t);
      g.gain.exponentialRampToValueAtTime(Math.max(0.001, vol), t + 0.004);
      g.gain.exponentialRampToValueAtTime(0.0008, t + dur);
      const p = this._panNode(pan);
      src.connect(f); f.connect(g);
      if (p) { g.connect(p); p.connect(this.master); } else g.connect(this.master);
      src.start(t); src.stop(t + dur + 0.05);
    }
    /* 톤 한 조각 — delay 초 뒤에 f0 → f1 로 미끄러지는 소리 */
    _tnAt(delay, f0, f1, dur, vol, type, pan) {
      if (!this.on || !this.ctx) return;
      const t = this.ctx.currentTime + Math.max(0, delay || 0);
      const o = this.ctx.createOscillator(); o.type = type || 'square';
      o.frequency.setValueAtTime(Math.max(20, f0), t);
      o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.0008, t);
      g.gain.exponentialRampToValueAtTime(Math.max(0.001, vol), t + 0.003);
      g.gain.exponentialRampToValueAtTime(0.0006, t + dur);
      const p = this._panNode(pan);
      o.connect(g);
      if (p) { g.connect(p); p.connect(this.master); } else g.connect(this.master);
      o.start(t); o.stop(t + dur + 0.05);
    }
    _noise(dur, vol, type, freq, q, sweep) {
      if (!this.on || !this.ctx) return;
      const t = this.ctx.currentTime;
      const src = this.ctx.createBufferSource(); src.buffer = this.noiseBuf;
      const f = this.ctx.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q || 1;
      if (sweep) { f.frequency.setValueAtTime(freq, t); f.frequency.exponentialRampToValueAtTime(Math.max(80, sweep), t + dur); }
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0008, t + dur);
      src.connect(f); f.connect(g); g.connect(this.master);
      src.start(t); src.stop(t + dur + 0.02);
    }
    _tone(f0, f1, dur, vol, type) {
      if (!this.on || !this.ctx) return;
      const t = this.ctx.currentTime;
      const o = this.ctx.createOscillator(); o.type = type || 'square';
      o.frequency.setValueAtTime(f0, t);
      o.frequency.exponentialRampToValueAtTime(Math.max(30, f1), t + dur);
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0006, t + dur);
      o.connect(g); g.connect(this.master); o.start(t); o.stop(t + dur + 0.02);
    }
    shot() {
      /* 실제 총성 샘플(폴리포닉·랜덤 피치) — 아직 안 받았거나 실패하면 합성음으로 대체 */
      if (this.playGun(0.85, 0.965 + Math.random() * 0.07)) {
        this._tone(120, 42, 0.085, 0.15, 'sawtooth');
        return;
      }
      this._noise(0.18, 0.72, 'bandpass', 1800, 0.7, 260);
      this._noise(0.055, 0.55, 'highpass', 2400, 0.9, 900);
      this._tone(135, 38, 0.11, 0.34, 'sawtooth');
    }
    enemyShot() { this._noise(0.14, 0.24, 'bandpass', 1700, 1.1, 280); }
    /* 🎯 AWP 저격총 — 카스 AWP 총성 샘플 (audio/awp_shot.mp3)
       · 샘플을 아직 못 받았거나 디코드가 실패하면 아래 합성음으로 대신한다
       · 음량: lmg_fire01.mp3(0.85)보다 살짝 크게, 다른 소리를 덮지 않을 만큼만 (0.45) */
    awpShot() {
      if (!this.on) return;
      this.init();
      if (!this.ctx) return;
      /* 0) 카스 AWP 총성 — 매 발 피치를 아주 조금 흔들어 반복감을 없앤다 */
      if (this.playSfx('awpShot', { vol: 0.45, rate: 0.99 + Math.random() * 0.02 })) return;
      /* --- 폴백: 샘플이 없을 때의 합성음 (저음 크랙 + 넓은 폭발 + 서브 베이스 + 메아리) --- */
      /* 0) 방아쇠가 끊기는 순간의 날카로운 크랙 */
      this._nzAt(0, 0.030, 0.60, 'highpass', 3400, 0.7, 1500, 0);
      this._nzAt(0.004, 0.045, 0.34, 'bandpass', 2600, 1.1, 1200, 0);
      /* 1) 총구 폭발 본체 — 넓은 대역이 빠르게 깎이며 터진다 */
      this._nzAt(0.006, 0.26, 0.72, 'bandpass', 1450, 0.5, 170, 0);
      this._nzAt(0.012, 0.13, 0.30, 'lowpass', 900, 0.7, 240, 0);
      /* 2) 가슴을 때리는 서브 베이스 — 빠른 어택, 길게 꺼지는 저음 */
      this._tnAt(0, 88, 34, 0.42, 0.50, 'sine', 0);
      this._tnAt(0.008, 150, 46, 0.16, 0.18, 'triangle', 0);
      /* 3) 약실·볼트가 함께 울리는 짧은 금속 잔향 */
      this._tnAt(0.02, 2400, 1500, 0.06, 0.06, 'square', 0);
      /* 4) 벌판 메아리 — 좌우로 번지며 세 번 돌아온다 */
      this._nzAt(0.16, 0.30, 0.24, 'lowpass', 1100, 0.8, 220, -0.55);
      this._tnAt(0.16, 74, 33, 0.30, 0.12, 'sine', -0.40);
      this._nzAt(0.36, 0.42, 0.15, 'lowpass', 760, 0.9, 150, 0.55);
      this._nzAt(0.62, 0.55, 0.08, 'lowpass', 560, 0.9, 110, -0.35);
    }
    /* 🎯 볼트 노리쇠 — 뷰모델 동작과 같은 박자로
       ① 끝까지 당겨진 '철컥' ② 앞으로 미는 쇠 마찰 ③ 약실에 물리는 '착' ④ 손잡이 잠금
       opts.push / opts.lock = 지금부터 그 동작까지 걸리는 시간(초) — 장전·사격 뒤 사이클이 서로 다르다 */
    awpBolt(opts) {
      if (!this.on) return;
      this.init();
      if (!this.ctx) return;
      opts = opts || {};
      const push = Math.max(0, opts.push == null ? 0.07 : opts.push);
      const lock = Math.max(push + 0.05, opts.lock == null ? 0.30 : opts.lock);
      /* 카스 AWP 노리쇠 샘플이 있으면 그것으로 — 당기는 순간과 미는 순간 두 번 */
      if (this.sfx.awpBolt) {
        /* ① 노리쇠를 끝까지 당겨 손잡이가 걸리는 '철컥' — 지금 이 순간 */
        if (!opts.noDraw) this.playSfx('awpBolt', { vol: 0.58, rate: 0.98 + Math.random() * 0.04 });
        /* ② 미는 소리 — 당길 때와 **똑같은 소리**(같은 샘플 · 같은 피치 · 같은 음량)로 낸다.
           (예전에는 1.10 배속 + 쇠 마찰음을 덧입혀 당김과 다른 소리로 들렸다) */
        if (!opts.hold) {
          this.playSfx('awpBolt', { delay: push, vol: 0.58, rate: 0.98 + Math.random() * 0.04 });
        }
        return;
      }
      /* --- 폴백: 샘플이 없을 때의 합성음 (당길 때·밀 때 같은 소리) --- */
      /* ① 노리쇠가 끝까지 당겨져 손잡이가 걸리는 단단한 금속음 + 탄피 배출 딸깍 */
      this._tnAt(0, 1500, 780, 0.045, 0.15, 'square');
      this._nzAt(0, 0.05, 0.22, 'bandpass', 3000, 1.6, 1400);
      this._tnAt(0.012, 620, 300, 0.05, 0.11, 'triangle');
      if (opts.hold) return;
      /* ② 밀 때도 똑같은 금속음 한 번 (피치·음량 그대로) */
      this._tnAt(push, 1500, 780, 0.045, 0.15, 'square');
      this._nzAt(push, 0.05, 0.22, 'bandpass', 3000, 1.6, 1400);
      this._tnAt(push + 0.012, 620, 300, 0.05, 0.11, 'triangle');
    }
    /* 🎯 에땁 장전 — ① 노리쇠를 먼저 끝까지 당긴다(당김 소리는 awpBolt) ② 탄창 멈치·빈 탄창 빠짐
       ③ 새 탄창이 올라와 자리 물리는 '착' ④ 새 탄창이 물린 뒤 노리쇠를 앞으로 밀고 잠근다(미는 소리는 awpBolt)
       — 뷰모델 박자(노리쇠 0.04~0.18 → 탄창 0.18~0.72 → 노리쇠 밀기 0.80~0.91)에 맞춘다 */
    reloadAwp(dur) {
      dur = dur || 3.4;
      const at = (p) => Math.max(0, p * dur);
      /* 카스 AWP 탄창 샘플 — 뷰모델 박자에 맞춰 배치한다
         · 노리쇠 당김(0~20%)이 끝나고 왼손이 탄창으로 내려가기 시작하는 p=0.24,
           탄창이 실제로 내려가는 p=0.34 에 맞춰 빼기 샘플
         · 끼우기: p=0.60 에 시작 → 0.42초 뒤 '착' 이 탄창이 끝까지 물리는 p≈0.72 에 맞는다
         · 노리쇠 미는 소리는 p=0.86 — reloadAwp 가 아니라 awpBolt 가 맡는다 */
      if (this.sfx.awpClipOut && this.sfx.awpClipIn) {
        this.playSfx('awpClipOut', { delay: at(0.34), vol: 0.45 });
        this.playSfx('awpClipIn', { delay: at(0.60), vol: 0.50 });
        return;
      }
      /* --- 폴백: 샘플이 없을 때의 합성음 --- */
      /* ① 탄창 멈치를 누르고 빈 탄창이 툭 빠진다 */
      this._tnAt(at(0.34), 560, 260, 0.04, 0.17, 'square');
      this._nzAt(at(0.34), 0.05, 0.19, 'bandpass', 1800, 1.5, 800);
      this._nzAt(at(0.40), 0.10, 0.13, 'lowpass', 700, 0.9, 260);
      /* ② 새 탄창을 끌어올려 밀어 넣고, 자리 물리는 묵직한 '착' */
      this._nzAt(at(0.63), 0.07, 0.12, 'bandpass', 2200, 1.2, 900);
      this._tnAt(at(0.72), 240, 110, 0.07, 0.30, 'triangle');
      this._nzAt(at(0.72), 0.06, 0.30, 'bandpass', 2400, 1.6, 1100);
      this._tnAt(at(0.725), 1900, 1400, 0.05, 0.06, 'square');
      /* ③ 손바닥으로 탄창을 한 번 쳐 넣는다 */
      this._nzAt(at(0.76), 0.06, 0.16, 'bandpass', 1500, 1.1, 700);
    }
    /* ============================================================
       🔫 데저트 이글 총성 — .50 AE 한 발의 크고 묵직한 폭음
       · 고른 샘플(audio/deagle_shot.mp3)을 매 발 아주 살짝 다른 피치로
       · 샘플을 아직 못 받았으면 합성음으로 대신한다
       ============================================================ */
    deagleShot() {
      if (!this.on) return;
      this.init();
      if (!this.ctx) return;
      if (this.playSfx('deagleShot', { vol: 0.60, rate: 0.99 + Math.random() * 0.02 })) return;
      /* 폴백 합성음 — 큰 크랙 + 낮게 깔리는 폭발 + 금속 잔향 */
      this._nzAt(0, 0.030, 0.55, 'highpass', 3200, 0.8, 1500, 0);
      this._nzAt(0.005, 0.22, 0.62, 'bandpass', 1250, 0.55, 180, 0);
      this._tnAt(0, 105, 38, 0.30, 0.34, 'sine', 0);
      this._tnAt(0.008, 180, 62, 0.12, 0.14, 'triangle', 0);
      this._tnAt(0.02, 2200, 1400, 0.05, 0.05, 'square', 0);
      this._nzAt(0.17, 0.28, 0.16, 'lowpass', 900, 0.8, 200, -0.45);
    }
    /* 🔫 데저트 이글 장전 — ① 빈 탄창 빼기 ② 새 탄창 끼우기
       (+ 빈 탄창이었으면 ③ 슬라이드 스톱 레버를 눌러 슬라이드가 앞으로 튀는 소리)
       뷰모델 박자: 빼기 0.10~0.22 · 끼우기 0.34~0.56 · 레버/슬라이드 0.735 */
    reloadDeagle(dur, empty) {
      if (!this.on) return;
      this.init();
      if (!this.ctx) return;
      dur = dur || 2.2;
      const at = (p) => Math.max(0, p * dur);
      const out = empty ? 0.13 : 0.16;
      const inn = empty ? 0.46 : 0.60;
      const gotOut = this.playSfx('deagleClipOut', { delay: at(out), vol: 0.50 });
      const gotIn = this.playSfx('deagleClipIn', { delay: at(inn), vol: 0.55 });
      if (!gotOut) {
        this._tnAt(at(out), 520, 240, 0.045, 0.16, 'square');
        this._nzAt(at(out), 0.06, 0.18, 'bandpass', 1700, 1.4, 760);
      }
      if (!gotIn) {
        this._nzAt(at(inn) + 0.10, 0.06, 0.10, 'bandpass', 2100, 1.2, 860);
        this._tnAt(at(inn) + 0.16, 230, 105, 0.07, 0.26, 'triangle');
        this._nzAt(at(inn) + 0.16, 0.06, 0.24, 'bandpass', 2300, 1.5, 1000);
      }
      /* ③ 빈 탄창 장전 — 왼쪽 엄지가 슬라이드 스톱 레버를 눌러 슬라이드가 '촤악' 앞으로 */
      if (empty) {
        if (!this.playSfx('deagleSlide', { delay: at(0.735), vol: 0.55 })) {
          this._tnAt(at(0.735), 1400, 700, 0.05, 0.16, 'square');
          this._nzAt(at(0.735), 0.06, 0.22, 'bandpass', 2600, 1.5, 1100);
          this._tnAt(at(0.775), 900, 380, 0.06, 0.18, 'square');
          this._nzAt(at(0.775), 0.05, 0.16, 'highpass', 2200, 1.1, 1200);
        }
      }
    }
    /* ============================================================
       🔫 AK-47 총성 — 7.62×39mm 다운 묵직하고 터지는 소리
       · M4A1 샘플(lmg_fire01)을 더 낮은 피치로 겹쳐 AK 특유의 둥근 저음 + 거친 크랙
       · 샘플이 없으면 합성음으로 대신한다
       ============================================================ */
    akShot() {
      if (!this.on) return;
      this.init();
      if (!this.ctx) return;
      const gotSample = this.playGun(0.90, 0.84 + Math.random() * 0.04);
      /* ① 날카로운 크랙 */
      this._nzAt(0, 0.028, 0.46, 'highpass', 3100, 0.8, 1400, 0.05);
      /* ② 총구 폭발 본체 — M4A1 보다 낮고 넓다 */
      this._nzAt(0.004, 0.20, 0.52, 'bandpass', 1150, 0.55, 190, 0);
      this._nzAt(0.010, 0.11, 0.26, 'lowpass', 720, 0.7, 210, 0);
      /* ③ 가슴을 치는 저음 */
      this._tnAt(0, 96, 40, 0.34, 0.30, 'sine', 0);
      this._tnAt(0.006, 168, 58, 0.13, 0.13, 'triangle', 0);
      /* ④ 약실·가스튜브가 같이 울리는 금속 잔향 */
      this._tnAt(0.016, 2100, 1300, 0.05, 0.05, 'square', 0);
      if (!gotSample) {
        /* 샘플이 없을 때만 합성음으로 본체를 한 겹 더 채운다 */
        this._nzAt(0.006, 0.24, 0.34, 'bandpass', 1700, 0.6, 260, 0);
      }
      /* ⑤ 벌판 메아리 */
      this._nzAt(0.15, 0.26, 0.18, 'lowpass', 980, 0.8, 210, -0.45);
      this._tnAt(0.15, 78, 36, 0.22, 0.10, 'sine', -0.35);
    }
    /* 🔫 AK-47 장전 — ① 탄창 빼기 ② 새 탄창 끼우기 ③ 오른쪽을 위로 틸트해 노리쇠 당기기/놓기
       (뷰모델 박자: 탄창 빼기 0.10~0.22 · 끼우기 0.32~0.58 · 노리쇠 0.50~0.86) */
    reloadAk(dur) {
      dur = dur || 2.75;
      const at = (p) => Math.max(0, p * dur);
      /* 탄창 멈치 → 빈 탄창이 툭 빠진다 */
      this._tnAt(at(0.11), 540, 250, 0.045, 0.16, 'square');
      this._nzAt(at(0.11), 0.05, 0.20, 'bandpass', 1750, 1.4, 780);
      this._nzAt(at(0.17), 0.10, 0.12, 'lowpass', 680, 0.9, 240);
      /* 새 탄창을 올려 밀어 넣고 자리 물리는 '찰칵' (묵직한 AK 탄창) */
      this._nzAt(at(0.46), 0.07, 0.11, 'bandpass', 2100, 1.2, 860);
      this._tnAt(at(0.55), 220, 100, 0.075, 0.26, 'triangle');
      this._nzAt(at(0.55), 0.06, 0.26, 'bandpass', 2300, 1.6, 1050);
      this._tnAt(at(0.556), 1800, 1300, 0.05, 0.06, 'square');
      /* 손바닥으로 한 번 쳐 넣는다 */
      this._nzAt(at(0.60), 0.05, 0.14, 'bandpass', 1450, 1.1, 700);
    }
    /* 🔫 AK-47 노리쇠 손잡이 — 당길 때 '철커덕', 놓으면 '착' 하고 앞으로 튄다 */
    akBolt(kind) {
      if (!this.on) return;
      this.init();
      if (!this.ctx) return;
      const pull = kind !== 'release';
      /* M4A1 노리쇠 샘플을 낮은 피치로 — AK 의 묵직한 쇠 소리 */
      const got = this.playSfx('m4Bolt', { vol: pull ? 0.52 : 0.60, rate: pull ? 0.82 : 0.94 });
      this._tnAt(0, pull ? 1250 : 980, pull ? 620 : 430, 0.05, pull ? 0.13 : 0.17, 'square');
      this._nzAt(0, 0.06, 0.24, 'bandpass', pull ? 2600 : 2200, 1.5, 1100);
      if (!pull) {
        /* 놓는 순간 — 앞으로 튀며 약실에 물리는 소리 */
        if (!got) this._nzAt(0.02, 0.08, 0.14, 'bandpass', 2400, 1.2, 900);
        this._tnAt(0.036, 620, 320, 0.05, 0.12, 'square');
      }
    }
    /* 🔪 칼 휘두르는 소리 — 공기를 가르는 짧은 휙 (베기/찌르기 강도 차이) */
    knifeSwing(heavy) {
      if (!this.on) return;
      this.init();
      if (!this.ctx) return;
      this._nzAt(0, heavy ? 0.17 : 0.14, heavy ? 0.30 : 0.22, 'bandpass', 2100, 2.2, 620, 0.12);
      this._nzAt(0.012, 0.10, 0.13, 'highpass', 3400, 1.0, 1800, 0.18);
    }
    /* 🔪 칼이 살에 닿는 소리 — hit_flesh 샘플 + 짧은 타격음 (백스탭은 더 묵직하게) */
    knifeHit(backstab) {
      if (!this.on) return;
      this.init();
      if (!this.ctx) return;
      this.playSfx('hitFlesh', { vol: backstab ? 0.62 : 0.5, rate: backstab ? 0.92 : 1.02 });
      this._tnAt(0, backstab ? 150 : 210, backstab ? 70 : 110, 0.05, backstab ? 0.22 : 0.15, 'triangle');
      this._nzAt(0, 0.06, backstab ? 0.22 : 0.15, 'bandpass', backstab ? 1200 : 1600, 1.1, 500);
    }
    /* ============================================================
       🕷️ 웹 슈터 — 손목 장치에서 거미줄이 '탁' 튀어나가는 소리 (thwip)
       ============================================================ */
    webShot() {
      if (!this.on) return;
      this.init();
      if (!this.ctx) return;
      /* ① 공기를 가르는 짧은 휙 (장치 노즐 → 앞으로) */
      this._nzAt(0, 0.055, 0.22, 'bandpass', 3200, 1.4, 1100, 0.06);
      /* ② 압축 공기가 빠지는 '툭' — 장치 안 실린더가 밀리는 느낌 */
      this._tnAt(0, 520, 180, 0.055, 0.16, 'triangle', 0);
      this._nzAt(0.004, 0.09, 0.16, 'lowpass', 1400, 0.9, 380, 0);
      /* ③ 줄이 팽팽해지는 가는 금속 울림 */
      this._tnAt(0.03, 1600, 2400, 0.10, 0.035, 'sine', 0.05);
    }
    /* 🕷️ 거미줄이 끈적하게 달라붙는 소리 */
    webHit() {
      if (!this.on) return;
      this.init();
      if (!this.ctx) return;
      this._nzAt(0, 0.12, 0.26, 'lowpass', 900, 0.8, 240, 0);
      this._tnAt(0, 210, 90, 0.09, 0.12, 'triangle', 0);
      this._nzAt(0.05, 0.14, 0.10, 'bandpass', 1800, 1.1, 600, 0);
    }
    /* 🕸️ 웹 스윙 — 줄이 감기며 몸이 끌려가는 휙 (낮게 깔리는 바람) */
    webSwing() {
      if (!this.on) return;
      this.init();
      if (!this.ctx) return;
      this._nzAt(0, 0.30, 0.20, 'bandpass', 700, 0.7, 2200, -0.1);
      this._tnAt(0, 140, 420, 0.26, 0.10, 'sine', 0);
      this._nzAt(0.06, 0.20, 0.10, 'highpass', 2600, 1.0, 4200, 0.12);
    }
    /* ❄️ 스노우볼 건 — 공기를 가르는 휙 + 묵직한 퍽 */
    snowShot() {
      this._noise(0.16, 0.44, 'bandpass', 900, 0.8, 380);
      this._noise(0.09, 0.28, 'highpass', 2600, 0.9, 1400);
      this._tone(180, 70, 0.10, 0.22, 'triangle');
      this._tone(92, 48, 0.16, 0.16, 'sine');
    }
    enemySnowShot() { this._noise(0.14, 0.17, 'bandpass', 820, 0.9, 340); }
    /* 눈덩이가 맞으며 부서지는 소리 */
    snowHit() {
      this._noise(0.15, 0.34, 'bandpass', 1500, 0.6, 500);
      this._noise(0.06, 0.20, 'highpass', 3200, 0.8, 2200);
      this._tone(150, 92, 0.06, 0.11, 'triangle');
    }
    /* 눈덩이 장전 — ① 뒤 T 핸들 당기기, ② 눈덩이 3개 톡톡, ③ 핸들 복귀
       (탄창 3발 · 뷰모델 3단 장전 연출과 같은 박자 — 예전 8발 시절 소리가 남아 있지 않게) */
    reloadSnow(dur) {
      dur = dur || 2.4;
      const at = (p) => Math.max(0, p * dur);
      /* ① 왼손이 뒤 T 핸들을 잡아 뒤로 땡긴다 */
      this._tnAt(at(0.24), 430, 200, 0.05, 0.13, 'triangle');
      this._nzAt(at(0.24), 0.09, 0.16, 'bandpass', 1500, 1.3, 780);
      /* ② 눈덩이 3개를 하나씩 총구에 밀어 넣는 '톡' — 0.34~0.88 구간의 3박자 */
      const PR = 0.34, NLOAD = 3, bw = (0.88 - PR) / NLOAD;
      for (let i = 0; i < NLOAD; i++) {
        const t0 = at(PR + (i + 0.62) * bw);
        this._tnAt(t0, 320 + i * 12, 205, 0.035, 0.085, 'sine');
        this._nzAt(t0, 0.045, 0.10, 'bandpass', 1750, 1.2, 900);
      }
      /* ③ 핸들이 앞으로 '착' 복귀 */
      this._tnAt(at(0.90), 250, 150, 0.06, 0.16, 'square');
      this._nzAt(at(0.90), 0.07, 0.15, 'highpass', 2100, 1.1, 1200);
    }
    /* 🩸 적(봇·멀티 상대)을 맞힌 소리 — 고기 타격 샘플(hit_flesh)이 있으면 그것으로,
       아직 버퍼가 없으면 예전 합성음으로 대신한다 */
    hit() {
      if (this.playSfx('hitFlesh', { vol: 0.55, rate: 0.97 + Math.random() * 0.06 })) return;
      this._tone(1400, 1000, 0.05, 0.12, 'square');
    }
    headshot() {
      if (this.playSfx('hitFlesh', { vol: 0.62, rate: 0.90 + Math.random() * 0.06 })) {
        this._tnAt(0, 2400, 1600, 0.05, 0.07, 'sawtooth');   /* 헤드샷은 살짝 높은 틱을 겹친다 */
        return;
      }
      this._tone(2200, 1500, 0.09, 0.16, 'sawtooth');
    }
    kill() { this._tone(700, 1400, 0.12, 0.13, 'triangle'); }
    /* 💀 사망 비명 — 플레이어·적이 죽을 때 (거리에 따라 작아진다) */
    deathScream(vol) {
      const v = Math.max(0.10, Math.min(0.70, vol === undefined ? 0.55 : Number(vol)));
      if (this.playSfx('scream', { vol: v, rate: 0.96 + Math.random() * 0.07 })) return;
      /* 샘플이 없을 때의 합성 폴백 */
      this._tnAt(0, 430, 205, 0.18, 0.10, 'sawtooth');
      this._nzAt(0, 0.16, 0.07, 'bandpass', 1200, 1.4, 520);
    }
    reload() {
      /* 🎯 M4A1 장전 — 카스 M4A1 탄창·노리쇠 샘플이 있으면 그걸로 3단계를 뷰모델 박자에 맞춘다
         · 빼기: 0.30초(p≈0.10) 탄창이 내려오기 시작 → 0.18초 뒤 '툭' 빠지는 소리
         · 끼우기: 1.18초(p≈0.40) 새 탄창이 올라오기 시작 → 0.44초 뒤 '착' = p≈0.55 자리 물림
         · 노리쇠: 2.21초(p≈0.75) 손바닥으로 멈치를 친다 */
      if (this.sfx.m4ClipOut && this.sfx.m4ClipIn && this.sfx.m4Bolt) {
        this.playSfx('m4ClipOut', { delay: 0.30, vol: 0.45 });
        this.playSfx('m4ClipIn', { delay: 1.18, vol: 0.50 });
        this.playSfx('m4Bolt', { delay: 2.21, vol: 0.50 });
        return;
      }
      /* --- 폴백: 샘플이 없을 때의 합성음 --- */
      // 1) 320ms (p=0.11): mag release click & pull out
      setTimeout(() => { this._tone(480, 220, 0.05, 0.18, 'triangle'); this._noise(0.11, 0.18, 'bandpass', 1400, 1.4, 700); }, 320);
      // 2) 1620ms (p=0.55): insert & lock fresh mag (solid clack-thump)
      setTimeout(() => { this._tone(210, 90, 0.09, 0.34, 'triangle'); this._noise(0.07, 0.34, 'bandpass', 2200, 1.5, 1150); }, 1620);
      // 3) 2160ms (p=0.73): bolt catch slap + bolt slam forward
      setTimeout(() => { this._tone(540, 195, 0.065, 0.24, 'square'); this._noise(0.08, 0.32, 'highpass', 1900, 1.2, 850); }, 2160);
    }
    hurt() { this._noise(0.22, 0.3, 'lowpass', 700, 1, 120); }
    /* 보급 상자 착지 둔탁한 소리 */
    thud() {
      this._tone(96, 42, 0.24, 0.42, 'triangle');
      this._noise(0.3, 0.34, 'lowpass', 300, 0.9, 90);
    }
    pant() {
      if (!this.on) return;
      this.init();
      const ctx = this.ctx;
      if (!ctx || !this.noiseBuf) return;
      const breath = (delay, dur, freq, peak) => {
        const t = ctx.currentTime + delay;
        const s = ctx.createBufferSource();
        s.buffer = this.noiseBuf;
        s.loop = true;
        const f = ctx.createBiquadFilter();
        f.type = 'bandpass'; f.frequency.setValueAtTime(freq, t); f.Q.setValueAtTime(0.85, t);
        const g = ctx.createGain();
        g.gain.setValueAtTime(0.0005, t);
        g.gain.linearRampToValueAtTime(peak, t + dur * 0.35);
        g.gain.exponentialRampToValueAtTime(0.0005, t + dur);
        s.connect(f); f.connect(g); g.connect(this.master);
        s.start(t); s.stop(t + dur + 0.02);
      };
      breath(0, 0.34, 920, 0.14);
      breath(0.36, 0.42, 640, 0.16);
    }
    empty() { this._tone(900, 500, 0.03, 0.08, 'square'); }
    metal() {
      this._tone(1180, 720, 0.075, 0.13, 'triangle');
      this._noise(0.05, 0.16, 'bandpass', 2800, 1.6, 1500);
    }
    explosion() {
      this._noise(1.0, 0.88, 'lowpass', 520, 0.8, 55);
      this._noise(0.30, 0.55, 'bandpass', 1600, 0.7, 220);
      this._tone(96, 26, 0.62, 0.44, 'sawtooth');
      this._tone(240, 44, 0.20, 0.22, 'square');
    }
    /* ☢️ 핵폭탄 투하 경고 — 올라갔다 내려오는 공습 사이렌 + 낙하 휘슬 */
    nukeSiren() {
      if (!this.on) return;
      this.init();
      const ctx = this.ctx;
      if (!ctx) return;
      const t0 = ctx.currentTime;
      const o = ctx.createOscillator(); o.type = 'sawtooth';
      const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 2400; f.Q.value = 0.7;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0006, t0);
      g.gain.linearRampToValueAtTime(0.17, t0 + 0.22);
      for (let i = 0; i < 3; i++) {
        const t = t0 + 0.1 + i * 0.52;
        o.frequency.setValueAtTime(340, t);
        o.frequency.linearRampToValueAtTime(760, t + 0.26);
        o.frequency.linearRampToValueAtTime(340, t + 0.52);
      }
      g.gain.setValueAtTime(0.17, t0 + 1.4);
      g.gain.linearRampToValueAtTime(0.0006, t0 + 1.7);
      o.connect(f); f.connect(g); g.connect(this.master);
      o.start(t0); o.stop(t0 + 1.75);
      /* 떨어지는 동안 공기를 갈라내는 휘슬 */
      this._noise(1.55, 0.26, 'bandpass', 900, 0.9, 2600);
    }
    /* ☢️ 핵폭발 — 땅을 울리는 저음 폭음 + 밀려오는 굉음 */
    nukeBoom() {
      this._noise(3.4, 1.0, 'lowpass', 460, 0.7, 30);
      this._noise(0.5, 0.7, 'bandpass', 2100, 0.6, 160);
      this._tone(62, 16, 2.4, 0.55, 'sine');
      this._tone(180, 28, 0.5, 0.28, 'sawtooth');
      setTimeout(() => this._noise(1.8, 0.34, 'lowpass', 240, 0.9, 36), 430);
      setTimeout(() => this._tone(44, 20, 1.4, 0.26, 'sine'), 900);
    }
    ui() { this._tone(600, 900, 0.05, 0.06, 'triangle'); }
    wave() { this._tone(300, 700, 0.5, 0.10, 'triangle'); }
  };

  /* ---------- misc ---------- */
  U.el = (id) => document.getElementById(id);
  U.isTouch = () => ('ontouchstart' in window) || navigator.maxTouchPoints > 0;

  LSF.U = U;
})();
