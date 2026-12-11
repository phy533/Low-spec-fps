/* ============================================================
   저사양 FPS · 계정/우편함/공개방 클라이언트 (ALPHA v1.8.3)
   Supabase REST(RPC) 를 fetch 로만 부른다 — SDK 없음, 모바일에서 가볍게.
   여기 들어가는 키는 공개용 publishable(anon) 키뿐이야.
   ============================================================ */
(function () {
  'use strict';

  var URL_BASE = 'https://dnjgkkyntapevjbelfsz.supabase.co';
  var PUB_KEY = 'sb_publishable_eU92-4grcSarWXZ1D4fbOg_PYuQJyi8';
  var SKEY = 'lsfps_web_account';
  var TIMEOUT = 12000;

  var session = null;
  try {
    var raw = localStorage.getItem(SKEY);
    session = raw ? JSON.parse(raw) : null;
    if (!session || !session.username || !session.token) session = null;
  } catch (e) { session = null; }

  function saveSession(s) {
    session = s || null;
    try {
      if (session) localStorage.setItem(SKEY, JSON.stringify(session));
      else localStorage.removeItem(SKEY);
    } catch (e) {}
  }

  /* RPC 한 번 호출. 네트워크/서버 오류는 모두 {ok:false,error} 로 돌려준다. */
  function rpc(name, body, extra) {
    var ctrl = null, timer = null;
    try { ctrl = new AbortController(); } catch (e) {}
    var opts = {
      method: 'POST',
      headers: {
        'apikey': PUB_KEY,
        'Authorization': 'Bearer ' + PUB_KEY,
        'Content-Type': 'application/json',
        'Accept': 'application/json'
      },
      body: JSON.stringify(body || {})
    };
    /* 창을 닫거나 나가는 중에도 요청이 살아남게 (방 행 삭제용) */
    if (extra && extra.keepalive) opts.keepalive = true;
    if (ctrl) {
      opts.signal = ctrl.signal;
      timer = setTimeout(function () { try { ctrl.abort(); } catch (e) {} }, (extra && extra.keepalive) ? 4000 : TIMEOUT);
    }
    return fetch(URL_BASE + '/rest/v1/rpc/' + name, opts)
      .then(function (r) {
        return r.text().then(function (txt) {
          var data = null;
          try { data = txt ? JSON.parse(txt) : null; } catch (e) { data = null; }
          if (!r.ok) {
            var msg = (data && (data.message || data.error || data.hint)) || ('서버 오류 ' + r.status);
            return { ok: false, error: String(msg), status: r.status };
          }
          if (!data || typeof data !== 'object') return { ok: false, error: '서버 응답이 비어 있어요' };
          return data;
        });
      })
      .catch(function (err) {
        var offline = err && (err.name === 'AbortError' || err.name === 'TypeError');
        return { ok: false, error: offline ? '서버에 연결하지 못했어요. 잠시 뒤 다시 시도해 주세요' : '알 수 없는 오류예요' };
      })
      .then(function (res) {
        if (timer) clearTimeout(timer);
        return res;
      });
  }

  function clean(u) { return String(u || '').trim().toLowerCase(); }

  var DB = {
    url: URL_BASE,
    session: function () { return session; },
    signedIn: function () { return !!(session && session.username && session.token); },
    isLoggedIn: function () { return DB.signedIn(); },
    username: function () { return session ? session.username : ''; },
    clear: function () { saveSession(null); },

    /* 로그인 상태에서만 토큰이 붙는다 */
    register: function (user, pass, nick, initState) {
      return rpc('fps_register', {
        p_username: clean(user),
        p_password: String(pass || ''),
        p_display_name: nick ? String(nick).slice(0, 12) : null,
        p_init_state: initState || {}
      }).then(function (res) {
        if (res && res.ok && res.token) saveSession({ username: res.username || clean(user), token: res.token });
        return res;
      });
    },

    login: function (user, pass) {
      return rpc('fps_login', { p_username: clean(user), p_password: String(pass || '') })
        .then(function (res) {
          if (res && res.ok && res.token) saveSession({ username: res.username || clean(user), token: res.token });
          return res;
        });
    },

    sync: function (state) {
      if (!session) return Promise.resolve({ ok: false, error: '로그인하지 않았어요', needLogin: true });
      return rpc('fps_sync', { p_username: session.username, p_token: session.token, p_state: state || {} });
    },

    getMail: function () {
      if (!session) return Promise.resolve({ ok: false, error: '로그인하지 않았어요', needLogin: true });
      return rpc('fps_get_mail', { p_username: session.username, p_token: session.token });
    },

    claimMail: function (id) {
      if (!session) return Promise.resolve({ ok: false, error: '로그인하지 않았어요', needLogin: true });
      return rpc('fps_claim_mail', { p_username: session.username, p_token: session.token, p_mail_id: Number(id) || 0 });
    },

    /* 개발자 모드 전용 — 관리자 우편 비번을 서버에서 확인만 한다(비번은 코드에 두지 않음) */
    verifyAdminMailPin: function (pin) {
      return rpc('fps_admin_verify_mail_pin', { p_pin: String(pin || '') });
    },

    /* 개발자 모드 전용 — 관리자 PIN이 서버에서 검증된다 (코인 · 골드 · 무기/스킨) */
    adminSendMail: function (pin, target, title, body, coins, gold, skin) {
      return rpc('fps_admin_send_mail', {
        p_pin: String(pin || ''),
        p_target_username: String(target || ''),
        p_title: String(title || ''),
        p_body: String(body || ''),
        p_coins: Math.max(0, Math.floor(Number(coins) || 0)),
        p_gold: Math.max(0, Math.floor(Number(gold) || 0)),
        p_skin: skin ? String(skin) : null
      });
    },

    /* ============================================================
       🚪 공개 방 목록 — 방장이 10초마다 heartbeat, 35초 지나면 목록에서 빠짐
       ============================================================ */
    roomHeartbeat: function (code, mode, mapId, host, players, isPublic, username) {
      return rpc('fps_room_heartbeat', {
        p_code: String(code || ''), p_mode: String(mode || 'coop'), p_map: String(mapId || 'arena'),
        p_host: String(host || '플레이어').slice(0, 12), p_players: Math.max(1, Math.min(8, Math.floor(Number(players) || 1))),
        p_public: isPublic !== false, p_username: username ? String(username) : null
      });
    },

    roomLeave: function (code, keepalive) {
      return rpc('fps_room_leave', { p_code: String(code || '') }, keepalive ? { keepalive: true } : null);
    },

    roomsList: function (mode) {
      return rpc('fps_rooms_list', { p_mode: mode ? String(mode) : null });
    },

    /* ============================================================
       👥 친구 · 가입자 목록 · 1:1 쪽지 (ALPHA v1.8.5)
       토큰은 로그인 세션에서만 붙고, 서버는 비번 해시·토큰을 돌려주지 않는다.
       ============================================================ */
    usersSearch: function (query) {
      if (!session) return Promise.resolve({ ok: false, error: '로그인하지 않았어요', needLogin: true });
      return rpc('fps_users_search', {
        p_username: session.username, p_token: session.token, p_query: String(query || '')
      });
    },

    friendRequest: function (target) {
      if (!session) return Promise.resolve({ ok: false, error: '로그인하지 않았어요', needLogin: true });
      return rpc('fps_friend_request', {
        p_username: session.username, p_token: session.token, p_target: String(target || '')
      });
    },

    friendRespond: function (target, accept) {
      if (!session) return Promise.resolve({ ok: false, error: '로그인하지 않았어요', needLogin: true });
      return rpc('fps_friend_respond', {
        p_username: session.username, p_token: session.token, p_target: String(target || ''),
        p_accept: accept !== false
      });
    },

    friendsList: function () {
      if (!session) return Promise.resolve({ ok: false, error: '로그인하지 않았어요', needLogin: true });
      return rpc('fps_friends_list', { p_username: session.username, p_token: session.token });
    },

    dmSend: function (to, body) {
      if (!session) return Promise.resolve({ ok: false, error: '로그인하지 않았어요', needLogin: true });
      return rpc('fps_dm_send', {
        p_username: session.username, p_token: session.token,
        p_to: String(to || ''), p_body: String(body || '')
      });
    },

    dmList: function (withUser) {
      if (!session) return Promise.resolve({ ok: false, error: '로그인하지 않았어요', needLogin: true });
      return rpc('fps_dm_list', {
        p_username: session.username, p_token: session.token, p_with: String(withUser || '')
      });
    },

    dmUnread: function () {
      if (!session) return Promise.resolve({ ok: false, error: '로그인하지 않았어요', needLogin: true });
      return rpc('fps_dm_unread', { p_username: session.username, p_token: session.token });
    }
  };

  window.LSF = window.LSF || {};
  window.LSF.DB = DB;
})();
