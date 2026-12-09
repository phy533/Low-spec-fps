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
  };

  /* ---------- shared materials ---------- */
  U.matCache = {};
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

  /* ---------- audio ---------- */
  U.Audio = class {
    constructor() { this.ctx = null; this.on = true; this.noiseBuf = null; }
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
    }
    resume() { if (this.ctx && this.ctx.state === 'suspended') this.ctx.resume(); }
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
      this._noise(0.18, 0.72, 'bandpass', 1800, 0.7, 260);
      this._noise(0.055, 0.55, 'highpass', 2400, 0.9, 900);
      this._tone(135, 38, 0.11, 0.34, 'sawtooth');
    }
    enemyShot() { this._noise(0.14, 0.24, 'bandpass', 1700, 1.1, 280); }
    hit() { this._tone(1400, 1000, 0.05, 0.12, 'square'); }
    headshot() { this._tone(2200, 1500, 0.09, 0.16, 'sawtooth'); }
    kill() { this._tone(700, 1400, 0.12, 0.13, 'triangle'); }
    reload() {
      // 1) 320ms (p=0.11): mag release click & pull out
      setTimeout(() => { this._tone(480, 220, 0.05, 0.18, 'triangle'); this._noise(0.11, 0.18, 'bandpass', 1400, 1.4, 700); }, 320);
      // 2) 1620ms (p=0.55): insert & lock fresh mag (solid clack-thump)
      setTimeout(() => { this._tone(210, 90, 0.09, 0.34, 'triangle'); this._noise(0.07, 0.34, 'bandpass', 2200, 1.5, 1150); }, 1620);
      // 3) 2160ms (p=0.73): bolt catch slap + bolt slam forward
      setTimeout(() => { this._tone(540, 195, 0.065, 0.24, 'square'); this._noise(0.08, 0.32, 'highpass', 1900, 1.2, 850); }, 2160);
    }
    hurt() { this._noise(0.22, 0.3, 'lowpass', 700, 1, 120); }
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
    ui() { this._tone(600, 900, 0.05, 0.06, 'triangle'); }
    wave() { this._tone(300, 700, 0.5, 0.10, 'triangle'); }
  };

  /* ---------- misc ---------- */
  U.el = (id) => document.getElementById(id);
  U.isTouch = () => ('ontouchstart' in window) || navigator.maxTouchPoints > 0;

  LSF.U = U;
})();
