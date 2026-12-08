/* ============================================================
   net.js — PeerJS 방 코드 실시간 멀티플레이
   ============================================================ */
(function () {
  const PREFIX = 'lsfps-w1-';
  const BC_MODE = /(?:\?|&)net=bc(?:&|$)/.test(location.search);
  const ICE_CONFIG = {
    iceServers: [
      { urls: 'stun:stun.l.google.com:19302' },
      { urls: 'stun:stun.cloudflare.com:3478' },
      { urls: 'stun:stun.relay.metered.ca:80' },
      { urls: 'turn:global.relay.metered.ca:80', username: 'e854a0b4031689883bda9107', credential: '0ZnEghBcZeijKk/w' },
      { urls: 'turn:global.relay.metered.ca:80?transport=tcp', username: 'e854a0b4031689883bda9107', credential: '0ZnEghBcZeijKk/w' },
      { urls: 'turn:global.relay.metered.ca:443', username: 'e854a0b4031689883bda9107', credential: '0ZnEghBcZeijKk/w' },
      { urls: 'turns:global.relay.metered.ca:443?transport=tcp', username: 'e854a0b4031689883bda9107', credential: '0ZnEghBcZeijKk/w' }
    ]
  };

  /* local test transport (two tabs, same browser) — only with ?net=bc */
  class FakeConn {
    constructor(peer, sendFn) { this.peer = peer; this.open = true; this._send = sendFn; }
    send(d) { if (this.open) try { this._send(d); } catch (e) {} }
    close() { this.open = false; }
  }

  class Net {
    constructor(handlers) {
      this.h = handlers || {};
      this.peer = null;
      this.conns = new Map();   // host: id -> DataConnection
      this.hostConn = null;     // client: connection to host
      this.isHost = false;
      this.code = null;
      this.ready = false;
      this.closedByUs = false;
    }

    host(code) {
      this.close(true);
      this.isHost = true;
      this.code = code;
      if (BC_MODE) {
        this.ch = new BroadcastChannel('lsfps-bc-' + code);
        this.ch.onmessage = (ev) => {
          const m = ev.data;
          if (!m || m.to !== 'host') return;
          let c = this.conns.get(m.from);
          if (!c) {
            c = new FakeConn(m.from, (d) => this.ch && this.ch.postMessage({ to: m.from, from: 'host', d }));
            this.conns.set(m.from, c);
            this.h.onPeerOpen && this.h.onPeerOpen(m.from);
          }
          this.h.onData && this.h.onData(m.from, m.d);
        };
        setTimeout(() => {
          if (this.code !== code) return;
          this.ready = true;
          this.h.onHostReady && this.h.onHostReady(code);
        }, 60);
        return;
      }
      let peer;
      try {
        peer = new Peer(PREFIX + code, { debug: window.__LSF_PEER_DEBUG || 0, config: ICE_CONFIG });
      } catch (e) { this._err({ type: 'init', message: String(e) }); return; }
      this.peer = peer;
      peer.on('open', () => { this.ready = true; this.h.onHostReady && this.h.onHostReady(code); });
      peer.on('connection', (conn) => {
        if (this.conns.size >= 7) { try { conn.close(); } catch (e) {} return; }
        this.conns.set(conn.peer, conn);
        conn.on('open', () => { this.h.onPeerOpen && this.h.onPeerOpen(conn.peer); });
        conn.on('data', (d) => { this.h.onData && this.h.onData(conn.peer, d); });
        conn.on('close', () => { this.conns.delete(conn.peer); this.h.onPeerClose && this.h.onPeerClose(conn.peer); });
        conn.on('error', () => { this.conns.delete(conn.peer); this.h.onPeerClose && this.h.onPeerClose(conn.peer); });
      });
      peer.on('error', (e) => {
        if (e && e.type === 'unavailable-id') this._err(e);
        else if (e && e.type === 'peer-unavailable') { /* transient */ }
        else this._err(e);
      });
      peer.on('disconnected', () => {
        if (this.closedByUs) return;
        setTimeout(() => { if (!this.closedByUs && this.peer && !this.peer.destroyed) { try { this.peer.reconnect(); } catch (err) {} } }, 1200);
      });
    }

    join(code) {
      this.close(true);
      this.isHost = false;
      this.code = code;
      if (BC_MODE) {
        this.myFakeId = 'c' + Math.random().toString(36).slice(2, 8);
        this.fakePeer = { id: this.myFakeId, open: true, destroyed: false };
        this.ch = new BroadcastChannel('lsfps-bc-' + code);
        this.ch.onmessage = (ev) => {
          const m = ev.data;
          if (!m || m.to !== this.myFakeId) return;
          this.h.onData && this.h.onData('host', m.d);
        };
        this.hostConn = new FakeConn('host', (d) => this.ch && this.ch.postMessage({ to: 'host', from: this.myFakeId, d }));
        setTimeout(() => {
          if (this.code !== code) return;
          this.ready = true;
          this.h.onJoined && this.h.onJoined(code);
        }, 80);
        return;
      }
      let peer;
      try {
        peer = new Peer(undefined, { debug: window.__LSF_PEER_DEBUG || 0, config: ICE_CONFIG });
      } catch (e) { this._err({ type: 'init', message: String(e) }); return; }
      this.peer = peer;
      let opened = false;
      peer.on('open', () => {
        const conn = peer.connect(PREFIX + code, { reliable: true, serialization: 'json' });
        this.hostConn = conn;
        conn.on('open', () => {
          opened = true;
          this.ready = true;
          this.h.onJoined && this.h.onJoined(code);
        });
        conn.on('data', (d) => { this.h.onData && this.h.onData('host', d); });
        conn.on('close', () => { this.h.onPeerClose && this.h.onPeerClose('host'); });
        conn.on('error', () => { this.h.onError && this.h.onError({ type: 'conn' }); });
        setTimeout(() => {
          if (!opened) this._err({ type: 'timeout' });
        }, 12000);
      });
      peer.on('error', (e) => this._err(e));
      peer.on('disconnected', () => {
        if (this.closedByUs) return;
        setTimeout(() => { if (!this.closedByUs && this.peer && !this.peer.destroyed) { try { this.peer.reconnect(); } catch (err) {} } }, 1200);
      });
    }

    _err(e) {
      this.h.onError && this.h.onError(e || {});
    }

    send(msg) {
      if (this.hostConn && this.hostConn.open) {
        try { this.hostConn.send(msg); } catch (e) {}
      }
    }
    sendTo(id, msg) {
      const c = this.conns.get(id);
      if (c && c.open) { try { c.send(msg); } catch (e) {} }
    }
    broadcast(msg) {
      for (const c of this.conns.values()) if (c.open) { try { c.send(msg); } catch (e) {} }
    }
    peerCount() { return this.conns.size; }
    get peerId() { return this.peer ? this.peer.id : (this.fakePeer ? this.fakePeer.id : null); }

    close(silent) {
      this.closedByUs = true;
      if (this.ch) { try { this.ch.close(); } catch (e) {} this.ch = null; }
      if (this.fakePeer) { this.fakePeer.destroyed = true; this.fakePeer = null; }
      try { if (this.hostConn) this.hostConn.close(); } catch (e) {}
      for (const c of this.conns.values()) { try { c.close(); } catch (e) {} }
      this.conns.clear(); this.hostConn = null;
      try { if (this.peer) this.peer.destroy(); } catch (e) {}
      this.peer = null; this.ready = false;
      if (!silent) { this.isHost = false; this.code = null; }
      setTimeout(() => { this.closedByUs = false; }, 400);
    }
  }

  LSF.Net = Net;
  LSF.NET_PREFIX = PREFIX;
})();
