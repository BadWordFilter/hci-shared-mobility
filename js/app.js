/* HCI 2조 공용 모빌리티 허브 프로토타입
 * 기획서 기준: p.10 통합 허브, p.12 반납 불가 구역, p.11·17 보행자 제보·처리 현황, p.19·21 이용자 흐름
 * 해시 라우터 + 화면별 render 함수. 상태는 localStorage에 저장한다.
 */
(function () {
  'use strict';

  /* ================= 데이터 ================= */
  const BRANDS = [
    { id: 'gcoo', name: '지쿠', en: 'Gcoo', type: 'kick', color: '#19b36b', logo: '지쿠', dist: 40, count: 3 },
    { id: 'kakao', name: '카카오 T 바이크', en: '', type: 'bike', color: '#f7c600', ink: '#16181d', logo: 'T', dist: 60, count: 4 },
    { id: 'dear', name: '디어', en: 'Dear', type: 'kick', color: '#222630', logo: '디어', dist: 90, count: 2 },
    { id: 'beam', name: '빔', en: 'Beam', type: 'kick', color: '#7b4dff', logo: 'beam', dist: 110, count: 2 },
    { id: 'swing', name: '스윙', en: 'Swing', type: 'kick', color: '#ff4f5e', logo: '스윙', dist: 150, count: 3 },
    { id: 'alpaca', name: '알파카', en: 'Alpaca', type: 'kick', color: '#5b6372', logo: '알파카', dist: 180, count: 1 },
    { id: 'tashu', name: '타슈', en: '공공', type: 'bike', color: '#1a8de0', logo: '타슈', dist: 210, count: 5 },
    { id: 'dart', name: '다트', en: 'Dart', type: 'kick', color: '#ff7a00', logo: '다트', dist: 260, count: 1 },
    { id: 'tasilla', name: '타실라', en: '', type: 'bike', color: '#0e9f9a', logo: '타실라', dist: 320, count: 2 },
  ];
  const brandById = id => BRANDS.find(b => b.id === id) || BRANDS[1];

  // 지도 좌표: OpenStreetMap 줌15 픽셀 기준(1단위 ≈ 3m), 순천향대·읍내리·신창역 주변 실제 위치
  // 지도 위 기기 위치
  const DEVICES = [
    { b: 'gcoo', x: 205, y: 130 }, { b: 'kakao', x: 150, y: 90 }, { b: 'kakao', x: 270, y: 115 },
    { b: 'dear', x: 230, y: 200 }, { b: 'beam', x: 100, y: 110 }, { b: 'swing', x: 290, y: 250 },
    { b: 'alpaca', x: 220, y: 40 }, { b: 'tashu', x: 410, y: 280 }, { b: 'dart', x: 270, y: 255 },
    { b: 'tasilla', x: 370, y: 140 }, { b: 'gcoo', x: 320, y: 200 }, { b: 'swing', x: 80, y: 150 },
  ];

  // 목적지 후보. restricted = 반납 불가 구역
  const PLACES = {
    apt: {
      id: 'apt', name: '읍내리 아파트 단지', addr: '단지 내 보행로', x: 340, y: 232,
      restricted: { reason: '통행 방해', detail: '통행로를 막는 구역이라 추가 요금을 내도 반납할 수 없어요.', r: 30 },
      parking: { name: '단지 입구 주차존', x: 345, y: 282, walk: '도보 1분 · 60m' },
    },
    campus: {
      id: 'campus', name: '순천향대학교 공학관', addr: '캠퍼스 안', x: 130, y: 230,
      restricted: { reason: '캠퍼스 내 반납 금지', detail: '캠퍼스 안은 전체가 반납 금지 구역이에요. 정문 주차존에 반납해 주세요.', r: 100 },
      parking: { name: '정문 주차존', x: 26, y: 266, walk: '도보 5분 · 350m' },
    },
    mall: {
      id: 'mall', name: '순천향대 삼거리 상가', addr: '상가 1층 출입구', x: 140, y: 92,
      parking: { name: '삼거리 상가 앞 주차존', x: 140, y: 92, walk: '바로 앞' },
    },
    station: {
      id: 'station', name: '신창(순천향대)역', addr: '역 광장', x: 570, y: 257,
      parking: { name: '신창역 광장 주차존', x: 570, y: 257, walk: '바로 앞' },
    },
  };
  const PARKING_ON_MAP = [PLACES.mall.parking, PLACES.apt.parking, PLACES.station.parking, PLACES.campus.parking];
  const START = { x: 215, y: 125 };
  const ME_HOME = { x: 215, y: 120 };
  // 점들이 다 보이도록 지도 범위를 잡는다(가로:세로 = w:h, 최소 가로 minW)
  function fitView(pts, minW, ratio, pad) {
    pad = pad || 50;
    const xs = pts.map(p => p[0]), ys = pts.map(p => p[1]);
    let x0 = Math.min(...xs) - pad, x1 = Math.max(...xs) + pad, y0 = Math.min(...ys) - pad, y1 = Math.max(...ys) + pad;
    let w = Math.max(minW, x1 - x0, (y1 - y0) / ratio), h = w * ratio;
    return [(x0 + x1 - w) / 2, (y0 + y1 - h) / 2, w, h];
  }

  const SITUATIONS = ['통행 방해', '쓰러져 있음', '좁은 길 막음', '횡단보도 근처', '어두운 곳'];
  const URGENT = ['통행 방해', '좁은 길 막음', '횡단보도 근처'];
  const APPEAL_REASONS = ['반납 후 다른 사람이 옮겼어요', '바람 등으로 쓰러졌어요', '제가 놓은 위치가 아니에요'];
  const REPORT_DEVICE = { brand: 'kakao', id: 'KB-3318', place: '읍내리 아파트 단지 앞 인도' };
  // 처리 현황 시연용 단계 전환 시점(ms)
  const STAGE_AT = [0, 3000, 8000, 14000];
  const ALERT_MS = 10 * 60 * 1000;
  const REWARD_PARK = 200;
  const REWARD_MOVE = 50;

  /* ================= 상태 ================= */
  const KEY = 'hci2-mobility-proto-v1';
  const fresh = () => ({
    vehicle: 'all', dest: null, ride: null, rides: [], points: 1250,
    alerts: [], reports: [], seq: 1,
  });
  let S;
  try { S = Object.assign(fresh(), JSON.parse(localStorage.getItem(KEY) || '{}')); } catch (e) { S = fresh(); }
  function save() {
    try { localStorage.setItem(KEY, JSON.stringify(S)); }
    catch (e) { // 사진이 너무 크면 오래된 사진부터 버린다
      S.rides.forEach(r => { if (r.photo && r.photo.startsWith('data:')) r.photo = 'ok'; });
      try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e2) { /* 무시 */ }
    }
  }
  const nextId = () => S.seq++;

  // 화면에만 쓰는 임시 상태(저장 안 함)
  let tmp = {};

  /* ================= 아이콘 ================= */
  const I = {
    back: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M15 5l-7 7 7 7"/></svg>',
    close: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg>',
    bell: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M6 16V11a6 6 0 1 1 12 0v5l1.5 2h-15z"/><path d="M10 20a2 2 0 0 0 4 0"/></svg>',
    dots: '<svg viewBox="0 0 24 24" fill="currentColor"><circle cx="5" cy="12" r="2"/><circle cx="12" cy="12" r="2"/><circle cx="19" cy="12" r="2"/></svg>',
    qr: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M4 8V5a1 1 0 0 1 1-1h3M16 4h3a1 1 0 0 1 1 1v3M20 16v3a1 1 0 0 1-1 1h-3M8 20H5a1 1 0 0 1-1-1v-3M4 12h16"/></svg>',
    search: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><circle cx="11" cy="11" r="6.5"/><path d="M16 16l4 4"/></svg>',
    chev: '<svg class="chev" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 5l7 7-7 7"/></svg>',
    check: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>',
    camera: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"><path d="M4 8h3l2-3h6l2 3h3v11H4z"/><circle cx="12" cy="13" r="3.5"/></svg>',
    plus: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M12 5v14M5 12h14"/></svg>',
    kick: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="5" cy="18" r="2.5"/><circle cx="19" cy="18" r="2.5"/><path d="M5 18h11l-3-13h-3M13 5h3"/></svg>',
    bike: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="5.5" cy="16" r="3.5"/><circle cx="18.5" cy="16" r="3.5"/><path d="M5.5 16L10 8h6l2.5 8M10 8l2.5 8L16 8M8 6h3"/></svg>',
    list: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M8 6h12M8 12h12M8 18h12M4 6h.01M4 12h.01M4 18h.01"/></svg>',
    inbox: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"><path d="M4 13l2.5-8h11L20 13v6H4z"/><path d="M4 13h5l1 2h4l1-2h5"/></svg>',
    coin: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="8"/><path d="M12 8v8M9.5 10h4a1.5 1.5 0 0 1 0 3h-3a1.5 1.5 0 0 0 0 3h4"/></svg>',
    play: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M8 5v14l11-7z"/></svg>',
    reset: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M4 12a8 8 0 1 0 3-6.2M4 4v4h4"/></svg>',
    flag: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"><path d="M6 21V4M6 4h11l-2 4 2 4H6"/></svg>',
    share: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 15V4M8 8l4-4 4 4M5 13v6h14v-6"/></svg>',
    down: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 4v11M8 11l4 4 4-4M5 19h14"/></svg>',
  };

  /* ================= 유틸 ================= */
  const $ = s => document.querySelector(s);
  const app = $('#app');
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const won = n => n.toLocaleString('ko-KR') + '원';
  const pts = n => n.toLocaleString('ko-KR') + 'P';
  function hm(ts) {
    const d = new Date(ts); let h = d.getHours(); const m = String(d.getMinutes()).padStart(2, '0');
    const ap = h < 12 ? '오전' : '오후'; h = h % 12 || 12; return `${ap} ${h}:${m}`;
  }
  function md(ts) { const d = new Date(ts); return `${d.getMonth() + 1}월 ${d.getDate()}일`; }
  function mmss(ms) { ms = Math.max(0, ms); const s = Math.ceil(ms / 1000); return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`; }

  function photoHTML(p) {
    if (p && p.startsWith('data:')) return `<img src="${p}" alt="촬영한 사진">`;
    return window.renderPhoto(p || 'ok');
  }

  function logo(b, size) {
    const st = size ? `width:${size}px;height:${size}px;border-radius:${size / 4}px;` : '';
    const fs = b.logo.length > 2 ? 'font-size:10px;' : '';
    return `<span class="brand-logo" style="background:${b.color};color:${b.ink || '#fff'};${st}${fs}">${b.logo}</span>`;
  }

  /* 사진 촬영: 휴대폰에서는 카메라가 바로 열린다 */
  function pickPhoto(cb) {
    const inp = document.createElement('input');
    inp.type = 'file'; inp.accept = 'image/*'; inp.setAttribute('capture', 'environment');
    inp.onchange = () => {
      const f = inp.files && inp.files[0]; if (!f) return;
      const img = new Image(); const url = URL.createObjectURL(f);
      img.onload = () => {
        const max = 640; const k = Math.min(1, max / Math.max(img.width, img.height));
        const c = document.createElement('canvas'); c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
        c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
        URL.revokeObjectURL(url); cb(c.toDataURL('image/jpeg', 0.72));
      };
      img.onerror = () => toast('사진을 불러오지 못했어요');
      img.src = url;
    };
    inp.click();
  }

  /* ================= 토스트 · 푸시 · 모달 ================= */
  let toastT;
  function toast(msg) {
    const t = $('#toast'); t.textContent = msg; t.classList.add('show');
    clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('show'), 2200);
  }
  let pushT;
  function push(title, body, route, meta) {
    const el = $('#push');
    el.innerHTML = `<button class="push-card" data-action="push-go" data-arg="${route}">
      <img class="app-ico" src="icon.svg" alt="">
      <div style="flex:1;min-width:0"><div class="meta"><span>${meta || '모빌리티 허브'}</span><span>지금</span></div>
      <div class="t">${title}</div><div class="s">${body}</div></div></button>`;
    el.classList.add('show');
    if (navigator.vibrate) { try { navigator.vibrate(60); } catch (e) { /* 무시 */ } }
    clearTimeout(pushT); pushT = setTimeout(() => el.classList.remove('show'), 6000);
  }
  function modal(html) {
    $('#sheet-root').innerHTML = `<div class="backdrop" data-action="modal-close"></div><div class="modal" role="dialog"><div class="grabber"></div>${html}</div>`;
  }
  function closeModal() { $('#sheet-root').innerHTML = ''; }

  /* ================= 라우터 ================= */
  let stack = [];
  let dir = '';
  const timers = [];
  let cleanup = [];
  const every = (fn, ms) => { const id = setInterval(fn, ms); timers.push(() => clearInterval(id)); return id; };
  const later = (fn, ms) => { const id = setTimeout(fn, ms); timers.push(() => clearTimeout(id)); return id; };

  function go(path, opts) {
    opts = opts || {};
    if (opts.replace) { stack.pop(); location.replace('#' + path); }
    else location.hash = path;
  }
  function back() {
    if (stack.length > 1) history.back(); else go('/', { replace: true });
  }
  function home() { stack = []; location.hash = '/'; }

  window.addEventListener('hashchange', onRoute);
  function onRoute() {
    const h = location.hash.slice(1) || '/';
    if (stack.length > 1 && stack[stack.length - 2] === h) { stack.pop(); dir = 'back'; }
    else { if (stack[stack.length - 1] !== h) stack.push(h); dir = ''; }
    render(h);
  }

  function render(h) {
    timers.splice(0).forEach(f => f());
    cleanup.splice(0).forEach(f => f());
    closeModal();
    const parts = h.split('/').filter(Boolean);
    const name = parts[0] || 'home';
    const fn = SCREENS[name] || SCREENS.home;
    const out = fn(...parts.slice(1));
    app.innerHTML = `<section class="screen ${dir}">${out.html}</section>`;
    if (out.after) out.after();
  }
  function rerender() { const h = location.hash.slice(1) || '/'; const d = dir; dir = 'none'; render(h); dir = d; }

  function topbar(title, opts) {
    opts = opts || {};
    const left = opts.close
      ? `<button class="icon-btn" data-action="${opts.closeAction || 'home'}" aria-label="닫기">${I.close}</button>`
      : opts.noBack ? '<span class="spacer"></span>' : `<button class="icon-btn" data-action="back" aria-label="뒤로">${I.back}</button>`;
    const right = opts.right || '<span class="spacer"></span>';
    return `<header class="topbar">${left}<h1>${title}</h1>${right}</header>`;
  }

  /* ================= 도우미 ================= */
  const openAlert = () => S.alerts.find(a => a.status === 'open');
  function reportStage(r) {
    const el = Date.now() - r.createdAt; let s = 0;
    STAGE_AT.forEach((t, i) => { if (el >= t) s = i; });
    return s;
  }
  function destPoint() {
    if (!S.dest) return null;
    const p = PLACES[S.dest.id];
    return S.dest.changed ? { x: p.parking.x, y: p.parking.y, name: p.parking.name, ok: true, p } : { x: p.x, y: p.y, name: p.name, ok: !p.restricted, p };
  }
  function ridePath(d) {
    const e = d || { x: PLACES.mall.x, y: PLACES.mall.y };
    return [[START.x, START.y], [e.x, START.y], [e.x, e.y]];
  }
  function along(path, f) {
    const segs = []; let total = 0;
    for (let i = 1; i < path.length; i++) {
      const l = Math.hypot(path[i][0] - path[i - 1][0], path[i][1] - path[i - 1][1]); segs.push(l); total += l;
    }
    let d = total * Math.min(1, Math.max(0, f));
    for (let i = 0; i < segs.length; i++) {
      if (d <= segs[i] || i === segs.length - 1) {
        const k = segs[i] ? Math.min(1, d / segs[i]) : 1;
        return { x: path[i][0] + (path[i + 1][0] - path[i][0]) * k, y: path[i][1] + (path[i + 1][1] - path[i][1]) * k };
      }
      d -= segs[i];
    }
    return { x: path[0][0], y: path[0][1] };
  }
  function rideFare(ms) { const min = Math.max(1, Math.ceil(ms / 60000)); return 1000 + 150 * min; }
  function rideKm(ms) { return Math.max(0.1, 0.2 + ms / 1000 * 0.012); }

  function sampleRide() {
    const end = Date.now() - 1000 * 60 * 40;
    const r = {
      id: nextId(), brand: 'kakao', device: 'KB-3318', start: end - 1000 * 60 * 12, end,
      from: '읍내리', to: PLACES.apt.parking.name, ms: 1000 * 60 * 12, km: 2.1, fare: rideFare(1000 * 60 * 12),
      photo: 'ok', inZone: true, points: REWARD_PARK,
    };
    S.rides.unshift(r); return r;
  }
  function makeAlert() {
    const r = S.rides[0] || sampleRide();
    const a = {
      id: nextId(), rideId: r.id, createdAt: Date.now(), deadline: Date.now() + ALERT_MS,
      status: 'open', place: REPORT_DEVICE.place, kind: '통행 방해',
    };
    S.alerts.unshift(a); save();
    return a;
  }

  /* ================= 화면 ================= */
  const SCREENS = {};

  /* ---------- 홈: 통합 허브 (p.10) ---------- */
  SCREENS.home = function () {
    const types = { all: '전체', kick: '킥보드', bike: '바이크' };
    const list = BRANDS.filter(b => S.vehicle === 'all' || b.type === S.vehicle);
    const pins = DEVICES.filter(d => S.vehicle === 'all' || brandById(d.b).type === S.vehicle)
      .map(d => ({ x: d.x, y: d.y, type: brandById(d.b).type, color: brandById(d.b).color, action: 'go', arg: '/scan/rent/' + d.b }));
    const dp = destPoint();
    const restricted = [PLACES.apt, PLACES.campus].map(p => ({ x: p.x, y: p.y, r: p.restricted.r }));
    const map = window.renderMap({ view: [20, -40, 400, 340], pins, parking: PARKING_ON_MAP, restricted, me: ME_HOME, dest: dp ? { x: dp.x, y: dp.y, color: dp.ok ? '#18a058' : '#e5484d' } : null });
    const al = openAlert();
    const destLabel = S.dest ? `<span style="color:var(--ink);font-weight:600">${esc(dp.name)}</span>` : '어디로 가세요? 목적지 설정';
    const rideBanner = S.ride ? `<button class="notice blue" data-action="go" data-arg="/ride" style="width:100%;text-align:left;margin-bottom:8px"><span class="ico">▶</span><span style="flex:1"><span class="title">${esc(brandById(S.ride.brand).name)} 이용 중</span><br><span class="small">주행 화면으로 돌아가기</span></span>${I.chev}</button>` : '';
    return {
      html: `<div class="home">
        <div class="home-top">
          <button class="search" data-action="go" data-arg="/dest">${I.search}<span style="flex:1;overflow:hidden;white-space:nowrap;text-overflow:ellipsis">${destLabel}</span></button>
          <button class="float-btn" data-action="go" data-arg="/alerts" aria-label="알림">${I.bell}${al ? '<span class="dot"></span>' : ''}</button>
          <button class="float-btn" data-action="menu" aria-label="메뉴">${I.dots}</button>
        </div>
        <div class="chips-float" role="tablist" aria-label="기기 종류">
          ${Object.keys(types).map(k => `<button class="chip ${S.vehicle === k ? 'on' : ''}" data-action="vehicle" data-arg="${k}">${types[k]}</button>`).join('')}
        </div>
        <div class="map">${map}</div>
        <div class="sheet">
          <div class="sheet-grip" aria-label="목록 펼치기·접기">
            <div class="grabber"></div>
            <div class="sheet-head"><h2>이용 가능한 모빌리티 (${list.length}개)</h2><span class="muted small">내 주변 브랜드</span><button class="sheet-close" data-action="sheet-close">지도 보기</button></div>
          </div>
          ${rideBanner}
          <div class="brand-list">
            ${list.map(b => `<div class="brand">${logo(b)}
              <div class="brand-name">${b.name}${b.en ? ` (${b.en})` : ''}<small>${b.dist}m · ${b.count}대</small></div>
              <span class="brand-type">${b.type === 'bike' ? I.bike : I.kick}</span>
              <button class="btn sm" data-action="go" data-arg="/scan/rent/${b.id}">대여하기</button></div>`).join('')}
          </div>
          <button class="btn" data-action="go" data-arg="/scan/rent">${I.qr}통합 이용하기</button>
          <button class="link-btn" data-action="go" data-arg="/scan/report">방치된 기기를 봤나요? QR 찍고 제보하기</button>
        </div>
      </div>`,
      after: homeSheet,
    };
  };

  /* 홈 시트 드래그: 손잡이를 위로 끌면 목록이 전체 화면, 아래로 끌면 다시 지도 */
  let sheetSet = null;
  function homeSheet() {
    const homeEl = $('.home'), sheet = $('.sheet'), grip = $('.sheet-grip');
    if (!homeEl || !sheet || !grip) return;
    tmp.map = tmp.map || {};
    window.enableMapPan($('.home .map'), tmp.map);
    // 세 단계: mini(지도 크게) · mid(기본) · full(목록 전체)
    const mid = sheet.offsetHeight, full = homeEl.clientHeight;
    const mini = grip.offsetTop + grip.offsetHeight + 8;
    const H = { mini, mid, full };
    const set = (st, anim) => {
      if (st === true) st = 'full'; else if (st === false) st = 'mid';
      tmp.sheetState = st;
      sheet.classList.add('sized'); sheet.classList.toggle('anim', !!anim);
      sheet.style.height = H[st] + 'px';
      sheet.classList.toggle('open', st === 'full'); homeEl.classList.toggle('sheet-open', st === 'full');
      sheet.classList.toggle('mini', st === 'mini');
    };
    sheetSet = set;
    if (tmp.sheetState && tmp.sheetState !== 'mid') set(tmp.sheetState, false);
    let y0 = null, h0 = 0, moved = false, t0 = 0;
    grip.addEventListener('pointerdown', e => {
      if (e.target.closest('[data-action]')) return;
      y0 = e.clientY; h0 = sheet.offsetHeight; moved = false; t0 = Date.now();
      grip.setPointerCapture(e.pointerId);
      sheet.classList.add('sized'); sheet.classList.remove('anim');
    });
    grip.addEventListener('pointermove', e => {
      if (y0 === null) return;
      const dy = e.clientY - y0; if (Math.abs(dy) > 4) moved = true;
      const h = Math.max(mini, Math.min(full, h0 - dy));
      sheet.style.height = h + 'px';
      const r = (h - mid) / (full - mid);
      sheet.classList.toggle('open', r > .85); homeEl.classList.toggle('sheet-open', r > .35);
    });
    const order = ['mini', 'mid', 'full'];
    const end = e => {
      if (y0 === null) return;
      const dy = e.clientY - y0, fast = Math.abs(dy) / Math.max(1, Date.now() - t0) > .5;
      y0 = null;
      const cur = tmp.sheetState || 'mid';
      if (!moved) return set(cur === 'full' ? 'mid' : cur === 'mini' ? 'mid' : 'full', true);
      const h = sheet.offsetHeight;
      let st;
      if (fast) { const i = order.indexOf(cur) + (dy < 0 ? 1 : -1); st = order[Math.max(0, Math.min(2, i))]; }
      else {
        st = order.reduce((a, k) => Math.abs(H[k] - h) < Math.abs(H[a] - h) ? k : a, 'mid');
        if (st === cur && Math.abs(dy) > 60) st = order[Math.max(0, Math.min(2, order.indexOf(cur) + (dy < 0 ? 1 : -1)))];
      }
      set(st, true);
    };
    grip.addEventListener('pointerup', end);
    grip.addEventListener('pointercancel', end);
    cleanup.push(() => { if (location.hash.slice(1) !== '/' && location.hash !== '') { tmp.sheetState = 'mid'; tmp.map = null; } });
  }

  /* ---------- 목적지 설정 ---------- */
  SCREENS.dest = function () {
    const items = Object.values(PLACES);
    return {
      html: `${topbar('목적지 설정')}
        <div class="body">
          <div class="search" style="box-shadow:none;background:var(--bg)">${I.search}<span>도착지를 검색하세요</span></div>
          <div class="section-title mt16">최근 · 추천 목적지</div>
          ${items.map(p => `<button class="list-row" data-action="pick-dest" data-arg="${p.id}">
            <span class="ico-circle" style="color:${p.restricted ? 'var(--red)' : 'var(--green)'}">${I.flag}</span>
            <span class="grow"><div class="t">${p.name}</div><div class="s">${p.addr}</div></span>${I.chev}</button>`).join('')}
          ${S.dest ? '<button class="link-btn mt16" data-action="clear-dest">목적지 지우기</button>' : ''}
        </div>`,
    };
  };

  /* ---------- 목적지 결과: 반납 불가 구역 (p.12) ---------- */
  SCREENS['dest-result'] = function (id) {
    const p = PLACES[id] || PLACES.apt;
    const changed = S.dest && S.dest.id === p.id && S.dest.changed;
    const r = p.restricted ? p.restricted.r : 40;
    const opts = { view: fitView([[p.x - r, p.y - r - 45], [p.x + r, p.y + r], [p.parking.x - 40, p.parking.y + 20], [p.parking.x + 40, p.parking.y]], 210, 1, 15), parking: [Object.assign({}, p.parking, { label: p.restricted ? `+${REWARD_PARK}P` : '', highlight: changed })], me: null };
    if (p.restricted) {
      opts.restricted = [{ x: p.x, y: p.y, r: p.restricted.r, flag: !changed }];
      opts.walk = [[p.x, p.y], [p.parking.x, p.parking.y - 14]];
      opts.dest = changed ? { x: p.parking.x, y: p.parking.y - 12, color: '#18a058' } : { x: p.x, y: p.y };
    } else {
      opts.dest = { x: p.x, y: p.y - 12, color: '#18a058' };
    }
    let panel;
    if (p.restricted && !changed) {
      panel = `
        <div class="notice red"><span class="ico">!</span><div><div class="title">반납 불가 구역 (${p.restricted.reason})</div>${p.restricted.detail}</div></div>
        <div class="notice green"><span class="ico">P</span><div><div class="title">${p.parking.walk} 앞 주차존</div>반납하면 <span class="coin">P</span> <b>+${REWARD_PARK}P</b> 포인트 적립!</div></div>`;
    } else if (p.restricted && changed) {
      panel = `<div class="notice green"><span class="ico">✓</span><div><div class="title">목적지를 ${p.parking.name}으로 바꿨어요</div>여기에 반납하면 <b>+${REWARD_PARK}P</b>가 적립돼요.</div></div>`;
    } else {
      panel = `<div class="notice green"><span class="ico">P</span><div><div class="title">반납 가능 주차존이에요</div>주차존에 반납하면 <b>+${REWARD_PARK}P</b>가 적립돼요.</div></div>`;
    }
    const actions = (p.restricted && !changed)
      ? `<button class="btn" data-action="change-dest" data-arg="${p.id}">추천 위치로 변경</button>
         <button class="btn line" data-action="go" data-arg="/scan/rent">QR 스캔하기</button>`
      : `<button class="btn" data-action="go" data-arg="/scan/rent">${I.qr}QR 스캔하고 대여하기</button>`;
    return {
      html: `${topbar('목적지')}
        <div class="map dest-map">${window.renderMap(opts)}</div>
        <div class="dest-panel">
          <h2>${changed ? p.parking.name : p.name}</h2>
          <div class="muted small" style="margin-top:-6px">${changed ? `원래 목적지: ${p.name}` : p.addr}</div>
          ${panel}
        </div>
        <div class="footer">${actions}</div>`,
    };
  };

  /* ---------- QR 스캔 (대여 / 제보) ---------- */
  SCREENS.scan = function (mode, brandId) {
    mode = mode === 'report' ? 'report' : 'rent';
    const b = brandId ? brandById(brandId) : null;
    const hint = mode === 'rent'
      ? (b ? `${b.name} 기기의 QR 코드를 맞춰 주세요` : '어느 브랜드든 기기의 QR 코드를 맞춰 주세요<br><span class="small" style="opacity:.75">브랜드는 자동으로 인식돼요</span>')
      : '방치된 기기의 QR을 찍으면<br>기기와 위치가 자동으로 입력돼요';
    const qr = (() => { // 장식용 QR 무늬
      let s = ''; const cells = [1,1,1,0,1,0,1,1,1, 1,0,1,0,0,1,1,0,1, 1,1,1,0,1,0,1,1,1, 0,0,0,1,1,0,0,1,0, 1,0,1,1,0,1,1,0,0, 0,1,0,0,1,1,0,1,1, 1,1,1,0,0,1,0,0,1, 1,0,1,1,0,0,1,1,0, 1,1,1,0,1,1,0,1,1];
      cells.forEach((c, i) => { if (c) s += `<rect x="${(i % 9) * 10}" y="${Math.floor(i / 9) * 10}" width="10" height="10"/>`; });
      return `<svg class="fake-qr" viewBox="0 0 90 90" fill="#fff">${s}</svg>`;
    })();
    return {
      html: `<div class="scanner">
        <header class="topbar"><button class="icon-btn" data-action="back" aria-label="뒤로">${I.close}</button><h1>${mode === 'rent' ? (b ? b.name + ' 대여' : '통합 이용하기') : '방치 기기 제보'}</h1><button class="icon-btn" data-action="camera" aria-label="카메라 켜기">${I.camera}</button></header>
        <div class="scan-view">
          <video id="cam" playsinline muted autoplay></video>
          <div class="scan-frame">${qr}<span></span><div class="scan-line"></div></div>
          <div class="scan-hint">${hint}</div>
        </div>
        <div class="scan-foot">
          <div class="mode-toggle">
            <button class="${mode === 'rent' ? 'on' : ''}" data-action="scan-mode" data-arg="rent">대여하기</button>
            <button class="${mode === 'report' ? 'on' : ''}" data-action="scan-mode" data-arg="report">방치 제보</button>
          </div>
          <button class="btn" data-action="scan-ok" data-arg="${mode}/${brandId || ''}">QR 인식하기 (시연)</button>
        </div>
      </div>`,
    };
  };

  /* ---------- 주행 중 ---------- */
  SCREENS.ride = function () {
    if (!S.ride) return SCREENS.home();
    const b = brandById(S.ride.brand);
    const dp = destPoint();
    const path = ridePath(dp);
    const html = `${topbar('주행 중', { noBack: true, right: `<button class="icon-btn" data-action="home" aria-label="홈">${I.close}</button>` })}
      <div class="map ride-map" id="ride-map"></div>
      <div class="body">
        <div class="row" style="margin-bottom:12px">${logo(b, 34)}<div style="flex:1"><div class="bold">${b.name}</div><div class="muted small">기기 ${S.ride.device}</div></div><span class="badge blue">이용 중</span></div>
        <div class="ride-stats">
          <div class="stat"><span>이용 시간</span><b id="r-time">00:00</b></div>
          <div class="stat"><span>이동 거리</span><b id="r-km">0.2km</b></div>
          <div class="stat"><span>현재 요금</span><b id="r-fare">1,150</b></div>
        </div>
        <div class="mt12">${dp ? (dp.ok
          ? `<div class="notice green"><span class="ico">P</span><div><div class="title">${esc(dp.name)}</div>반납 가능 주차존이에요 · 반납하면 +${REWARD_PARK}P</div></div>`
          : `<div class="notice red"><span class="ico">!</span><div><div class="title">목적지가 반납 불가 구역이에요</div>${esc(dp.name)} · ${dp.p.restricted.reason}<br><button class="btn sm red mt8" data-action="change-dest-ride">추천 주차존으로 변경</button></div></div>`)
          : `<div class="notice"><span class="ico">P</span><div>목적지를 정하면 근처 주차존을 미리 알려 드려요.<br><button class="btn sm soft mt8" data-action="go" data-arg="/dest">목적지 설정</button></div></div>`}</div>
      </div>
      <div class="footer"><button class="btn" data-action="go" data-arg="/return">이용 종료</button></div>`;
    return {
      html,
      after() {
        const tick = () => {
          const el = Date.now() - S.ride.start;
          const f = Math.min(1, el / 40000);
          const pos = along(path, f);
          const m = $('#ride-map'); if (!m) return;
          m.innerHTML = window.renderMap({ view: fitView(path.concat(PARKING_ON_MAP.filter(z => Math.abs(z.x - path[path.length - 1][0]) < 120).map(z => [z.x, z.y])), 400, 0.8), route: path, parking: PARKING_ON_MAP, restricted: dp && !dp.ok ? [{ x: dp.x, y: dp.y, r: dp.p.restricted.r }] : [], dest: dp ? { x: dp.x, y: dp.y, color: dp.ok ? '#18a058' : '#e5484d' } : null, me: pos });
          $('#r-time').textContent = mmss(el);
          $('#r-km').textContent = rideKm(el).toFixed(1) + 'km';
          $('#r-fare').textContent = rideFare(el).toLocaleString('ko-KR');
        };
        tick(); every(tick, 1000);
      },
    };
  };

  /* ---------- 이용 종료 · 반납 (위치 판정 → 사진 → 판정) ---------- */
  SCREENS.return = function () {
    if (!S.ride) return SCREENS.home();
    const dp = destPoint() || { x: PLACES.mall.x, y: PLACES.mall.y, name: PLACES.mall.parking.name, ok: true, p: PLACES.mall };
    const blocked = !dp.ok && !tmp.movedToZone;
    const zone = dp.ok ? dp.name : dp.p.parking.name;
    if (blocked) {
      const p = dp.p;
      return {
        html: `${topbar('이용 종료')}
          <div class="map" style="height:38%;flex:none">${window.renderMap({ view: fitView([[p.x - p.restricted.r, p.y - p.restricted.r - 30], [p.x + p.restricted.r, p.y + p.restricted.r], [p.parking.x, p.parking.y]], 200, 1, 20), restricted: [{ x: p.x, y: p.y, r: p.restricted.r, flag: true }], parking: [Object.assign({}, p.parking, { label: '+' + REWARD_PARK + 'P', highlight: true })], walk: [[p.x, p.y], [p.parking.x, p.parking.y - 14]], me: { x: p.x, y: p.y } })}</div>
          <div class="body">
            <h2 style="margin:0 0 10px;font-size:20px">여기는 반납할 수 없어요</h2>
            <div class="notice red"><span class="ico">!</span><div><div class="title">반납 불가 구역 (${p.restricted.reason})</div>${p.restricted.detail}</div></div>
            <div class="notice green mt8"><span class="ico">P</span><div><div class="title">${p.parking.walk} · ${p.parking.name}</div>여기로 옮겨서 반납하면 +${REWARD_PARK}P가 적립돼요.</div></div>
          </div>
          <div class="footer"><button class="btn" data-action="moved-zone">주차존으로 옮겼어요</button></div>`,
      };
    }
    const photo = tmp.returnPhoto;
    const checking = tmp.returnCheck; // undefined | 'run' | 'done'
    return {
      html: `${topbar('반납 사진 촬영')}
        <div class="body">
          <div class="notice green"><span class="ico">P</span><div><div class="title">${esc(zone)}</div>반납 가능 주차존이에요 · 반납하면 +${REWARD_PARK}P</div></div>
          <div class="photo-box mt12" ${photo ? '' : 'data-action="return-photo"'}>
            ${photo ? photoHTML(photo) : `<div class="center" style="opacity:.8">${I.camera.replace('<svg', '<svg style="width:40px;height:40px;margin:0 auto 6px"')}<div class="small">눌러서 촬영</div></div>`}
            ${photo ? '' : '<div class="photo-guide"><span>기기 전체와 주변 바닥이 보이게</span></div>'}
          </div>
          <p class="small muted mt8">반납 사진은 이용 기록의 <b>주차 결과</b>로 저장돼요. 나중에 방치 제보가 들어오면 책임을 판단하는 기준이 돼요.</p>
          ${photo ? `<ul class="check-list mt12" id="checks">
            ${['주차존 안 위치 확인', '기기 전체가 보임', '통행로를 막지 않음'].map((t, i) => `<li class="${checking === 'done' ? 'ok' : 'wait'}" data-i="${i}"><span class="c">${I.check}</span>${t}</li>`).join('')}
          </ul>` : ''}
        </div>
        <div class="footer">
          ${photo
            ? `<button class="btn" id="finish" data-action="finish-ride" ${checking === 'done' ? '' : 'disabled'}>반납 완료</button><button class="link-btn" data-action="retake">다시 찍기</button>`
            : `<button class="btn" data-action="return-photo">${I.camera}사진 촬영</button><button class="link-btn" data-action="return-sample">예시 사진으로 진행 (시연)</button>`}
        </div>`,
      after() {
        if (photo && checking !== 'done') {
          const lis = document.querySelectorAll('#checks li');
          lis.forEach((li, i) => later(() => { li.className = 'ok'; if (i === lis.length - 1) { tmp.returnCheck = 'done'; const f = $('#finish'); if (f) f.disabled = false; } }, 600 + i * 550));
        }
      },
    };
  };

  /* ---------- 반납 완료 ---------- */
  SCREENS['return-done'] = function (id) {
    const r = S.rides.find(x => String(x.id) === id) || S.rides[0];
    if (!r) return SCREENS.home();
    const b = brandById(r.brand);
    return {
      html: `${topbar('반납 완료', { close: true })}
        <div class="body">
          <div class="result"><div class="big-ico green">${I.check}</div><h2>반납이 완료됐어요</h2><p>지정 주차존에 바르게 반납해 주셔서 감사해요.</p>
            <div class="point-pop"><span class="coin">P</span>+${r.points}P 적립</div></div>
          <div class="card bordered mt16">
            <div class="kv"><span>기기</span><span>${b.name} · ${r.device}</span></div>
            <div class="kv"><span>이용 시간</span><span>${Math.max(1, Math.round(r.ms / 60000))}분</span></div>
            <div class="kv"><span>이동 거리</span><span>${r.km.toFixed(1)}km</span></div>
            <div class="hr"></div>
            <div class="kv"><span>결제 금액</span><span class="blue">${won(r.fare)}</span></div>
          </div>
          <p class="small muted center mt12">주차 결과(반납 사진)는 이용 기록에 저장됐어요.</p>
        </div>
        <div class="footer"><button class="btn line" data-action="go" data-arg="/ride-detail/${r.id}">주차 결과 보기</button><button class="btn" data-action="home">홈으로</button></div>`,
    };
  };

  /* ---------- 이용 기록 ---------- */
  SCREENS.history = function () {
    return {
      html: `${topbar('이용 기록')}
        <div class="body gray">
          <div class="point-head"><div><span>내 포인트</span><br><b>${pts(S.points)}</b></div>${I.coin.replace('<svg', '<svg style="width:40px;height:40px;opacity:.8"')}</div>
          <div class="section-title mt16">최근 이용</div>
          ${S.rides.length ? `<div class="card">${S.rides.map(r => {
            const b = brandById(r.brand);
            return `<button class="list-row" data-action="go" data-arg="/ride-detail/${r.id}">${logo(b, 40)}
              <span class="grow"><div class="t">${md(r.end)} · ${b.name}</div><div class="s">${esc(r.to)} · ${won(r.fare)}</div></span>
              <span class="badge ${r.inZone ? 'green' : 'red'}">${r.inZone ? '정상 반납' : '확인 필요'}</span></button>`;
          }).join('')}</div>` : '<div class="empty">아직 이용 기록이 없어요.<br>홈에서 기기를 대여해 보세요.</div>'}
        </div>`,
    };
  };

  /* ---------- 바이크 이용 상세 + 주차 결과 (p.19) ---------- */
  SCREENS['ride-detail'] = function (id) {
    const r = S.rides.find(x => String(x.id) === id);
    if (!r) return SCREENS.history();
    const b = brandById(r.brand);
    return {
      html: `${topbar('이용 상세')}
        <div class="body gray">
          <div class="card"><div class="row">${logo(b, 40)}<div><div class="bold">${b.name}</div><div class="muted small">기기 ${r.device}</div></div></div></div>
          <div class="section-title">운행 정보</div>
          <div class="card">
            <div class="kv"><span>출발</span><span>${esc(r.from)} · ${hm(r.start)}</span></div>
            <div class="kv"><span>도착</span><span>${esc(r.to)} · ${hm(r.end)}</span></div>
            <div class="kv"><span>운행 시간</span><span>${Math.max(1, Math.round(r.ms / 60000))}분</span></div>
            <div class="kv"><span>운행 거리</span><span>${r.km.toFixed(1)}km</span></div>
          </div>
          <div class="section-title">주차 결과 <span class="badge blue" style="margin-left:4px">NEW</span></div>
          <div class="card">
            <div class="photo-box" data-action="zoom-photo" data-arg="${r.id}"><span class="photo-label badge">반납 사진 · 크게 보기</span>${photoHTML(r.photo)}</div>
            <div class="kv mt12"><span>반납 판정</span><span class="${r.inZone ? 'greentext' : 'redtext'}">${r.inZone ? '정상 반납 (주차존 안)' : '확인 필요'}</span></div>
            <div class="kv"><span>반납 위치</span><span>${esc(r.to)}</span></div>
            <div class="kv"><span>적립 포인트</span><span>+${r.points}P</span></div>
          </div>
          <div class="section-title">요금 정보</div>
          <div class="card">
            <div class="kv"><span>기본 요금</span><span>${won(1000)}</span></div>
            <div class="kv"><span>주행 요금</span><span>${won(r.fare - 1000)}</span></div>
            <div class="kv"><span>추가 요금</span><span>0원</span></div>
            <div class="hr"></div>
            <div class="kv"><span>결제 금액</span><span class="blue">${won(r.fare)}</span></div>
          </div>
          <div class="row mt16" style="gap:8px"><button class="btn line" data-action="share-ride" data-arg="${r.id}">${I.share}공유하기</button><button class="btn line" data-action="save-photo" data-arg="${r.id}">${I.down}저장하기</button></div>
        </div>`,
    };
  };

  /* ---------- 알림 목록 ---------- */
  SCREENS.alerts = function () {
    const label = { open: ['이동 요청', 'red'], moved: ['이동 완료', 'green'], appeal: ['이의제기 검토', 'amber'], cleared: ['조치 해제', 'green'], expired: ['업체 수거', 'red'] };
    const repLabel = ['제보 접수', '이용자 알림', '수거 중', '처리 완료'];
    const items = [];
    S.alerts.forEach(a => items.push({ t: a.createdAt, html: `<button class="list-row" data-action="go" data-arg="/alert/${a.id}"><span class="ico-circle" style="color:var(--red)">${I.bell}</span><span class="grow"><div class="t">반납하신 기기 방치 알림</div><div class="s">${esc(a.place)} · ${hm(a.createdAt)}</div></span><span class="badge ${label[a.status][1]}">${label[a.status][0]}</span></button>` }));
    S.reports.forEach(r => items.push({ t: r.createdAt, html: `<button class="list-row" data-action="go" data-arg="/report-status/${r.id}"><span class="ico-circle" style="color:var(--blue)">${I.flag}</span><span class="grow"><div class="t">내 제보 처리 상태</div><div class="s">${esc(r.place)} · ${hm(r.createdAt)}</div></span><span class="badge ${reportStage(r) === 3 ? 'green' : 'blue'}">${repLabel[reportStage(r)]}</span></button>` }));
    items.sort((a, b) => b.t - a.t);
    return {
      html: `${topbar('알림')}
        <div class="body">${items.length ? items.map(i => i.html).join('') : '<div class="empty">받은 알림이 없어요.<br>오른쪽 위 ⋯ 메뉴의 시연 시나리오로<br>방치 알림을 받아 볼 수 있어요.</div>'}</div>`,
    };
  };

  /* ---------- 방치 알림 상세 (p.19·21) ---------- */
  SCREENS.alert = function (id) {
    const a = S.alerts.find(x => String(x.id) === id);
    if (!a) return SCREENS.alerts();
    if (a.status === 'open' && Date.now() > a.deadline) { a.status = 'expired'; save(); }
    const r = S.rides.find(x => x.id === a.rideId) || S.rides[0];
    const p = PLACES.apt;
    const statusBox = {
      moved: `<div class="notice green"><span class="ico">✓</span><div><div class="title">이동 조치 완료</div>방치 상태가 해제됐고 +${REWARD_MOVE}P가 적립됐어요.</div></div>`,
      appeal: `<div class="notice blue"><span class="ico">i</span><div><div class="title">이의제기 검토 중</div>반납 사진과 제보 사진을 비교하고 있어요. 검토 중에는 타이머가 멈춰요.<br><button class="btn sm soft mt8" data-action="go" data-arg="/appeal-done/${a.id}">진행 상황 보기</button></div></div>`,
      cleared: `<div class="notice green"><span class="ico">✓</span><div><div class="title">조치 해제</div>이의제기가 받아들여져 수거비가 부과되지 않아요.</div></div>`,
      expired: `<div class="notice red"><span class="ico">!</span><div><div class="title">업체 수거 진행</div>10분 안에 옮기지 않아 업체가 수거해요. 수거비가 부과돼요.</div></div>`,
    }[a.status];
    return {
      html: `${topbar('방치 알림')}
        <div class="body">
          <h2 style="margin:0 0 4px;font-size:20px">반납하신 기기가<br>통행을 방해하고 있어요</h2>
          <p class="muted small" style="margin:0 0 14px">${brandById(r.brand).name} · ${r.device} · ${md(r.end)} ${hm(r.end)} 반납</p>
          ${a.status === 'open' ? `<div class="timer"><div class="left">남은 시간<br><span class="small" style="font-weight:500">10분 안에 옮겨 주세요</span></div><b id="a-timer">${mmss(a.deadline - Date.now())}</b></div>
            <div class="timer-bar"><i id="a-bar" style="width:${Math.max(0, (a.deadline - Date.now()) / ALERT_MS * 100)}%"></i></div>` : statusBox}
          <div class="section-title mt16">사진 비교</div>
          <div class="photo-pair">
            <figure><div class="photo-box">${photoHTML(r.photo)}</div><figcaption>반납 당시 (${hm(r.end)})</figcaption></figure>
            <figure><div class="photo-box">${window.renderPhoto('bad')}</div><figcaption>제보 사진 (${hm(a.createdAt)})</figcaption></figure>
          </div>
          ${a.status === 'open' ? `<div class="notice green mt16"><span class="ico">P</span><div><div class="title">${p.parking.walk} 앞 주차존</div>옮기고 인증하면 <b>+${REWARD_MOVE}P</b> · 벌금·수거비 없음</div></div>` : ''}
          <div class="card bordered mt12">
            <div class="kv"><span>제보 위치</span><span>${esc(a.place)}</span></div>
            <div class="kv"><span>제보 시각</span><span>${hm(a.createdAt)}</span></div>
            <div class="kv"><span>제보 상황</span><span>${esc(a.kind)}</span></div>
            <p class="tiny muted" style="margin:6px 0 0">제보자 정보는 공개되지 않아요.</p>
          </div>
          ${a.status === 'open' ? '<p class="small muted mt12">10분 안에 옮기지 않으면 업체가 수거하고 수거비가 부과돼요.</p>' : ''}
        </div>
        ${a.status === 'open' ? `<div class="footer"><button class="btn" data-action="go" data-arg="/move/${a.id}">옮기고 인증하기</button><button class="btn line" data-action="go" data-arg="/appeal/${a.id}">이의제기</button></div>` : `<div class="footer"><button class="btn" data-action="home">홈으로</button></div>`}`,
      after() {
        if (a.status !== 'open') return;
        every(() => {
          const left = a.deadline - Date.now();
          const t = $('#a-timer'); const bar = $('#a-bar');
          if (t) t.textContent = mmss(left);
          if (bar) bar.style.width = Math.max(0, left / ALERT_MS * 100) + '%';
          if (left <= 0) { a.status = 'expired'; save(); rerender(); }
        }, 1000);
      },
    };
  };

  /* ---------- 옮기고 인증하기 ---------- */
  SCREENS.move = function (id) {
    const a = S.alerts.find(x => String(x.id) === id);
    if (!a) return SCREENS.alerts();
    const p = PLACES.apt;
    const m = tmp.move && tmp.move.id === a.id ? tmp.move : (tmp.move = { id: a.id, moved: false, photo: null, state: null });
    const dev = m.moved ? { x: p.parking.x, y: p.parking.y } : { x: p.x, y: p.y };
    const pins = [{ x: dev.x, y: dev.y - 4, type: 'bike', color: '#f7c600', highlight: true }];
    return {
      html: `${topbar('옮기고 인증하기')}
        <div class="map" style="height:34%;flex:none">${window.renderMap({ view: [p.x - 90, p.y - 70, 180, 180], restricted: [{ x: p.x, y: p.y, r: p.restricted.r }], parking: [Object.assign({}, p.parking, { label: '+' + REWARD_MOVE + 'P', highlight: !m.moved })], walk: m.moved ? null : [[p.x, p.y], [p.parking.x, p.parking.y - 14]], pins, me: { x: dev.x - 14, y: dev.y + 10 } })}</div>
        <div class="body">
          <div class="field">
            <div class="label"><span class="step">1</span>기기를 주차존으로 옮겨 주세요</div>
            ${m.moved ? `<div class="notice green"><span class="ico">✓</span><div>${p.parking.name}에 도착했어요.</div></div>`
              : `<div class="notice"><span class="ico">P</span><div>${p.parking.walk} 앞 <b>${p.parking.name}</b>로 옮겨 주세요.<br><button class="btn sm soft mt8" data-action="move-device">주차존으로 옮겼어요 (시연)</button></div></div>`}
          </div>
          <div class="field">
            <div class="label"><span class="step">2</span>주차 사진 · 위치 인증</div>
            <div class="photo-box" ${m.photo ? '' : 'data-action="move-photo"'}>
              ${m.photo ? photoHTML(m.photo) : `<div class="center" style="opacity:.8">${I.camera.replace('<svg', '<svg style="width:36px;height:36px;margin:0 auto 6px"')}<div class="small">눌러서 촬영</div></div><div class="photo-guide"><span>기기 전체와 주변 바닥이 보이게</span></div>`}
            </div>
            ${m.photo ? '' : '<button class="link-btn mt8" data-action="move-sample" style="display:block">예시 사진으로 진행 (시연)</button>'}
          </div>
          ${m.state === 'fail' ? `<div class="notice red mt16"><span class="ico">!</span><div><div class="title">인증되지 않았어요</div>아직 주차존 밖이에요 (약 30m). 주차존 안으로 옮긴 뒤 다시 인증해 주세요.</div></div>` : ''}
          ${m.state === 'run' ? `<ul class="check-list mt16"><li class="wait"><span class="c"></span>GPS 위치 확인 중</li><li class="wait"><span class="c"></span>사진 확인 중</li></ul>` : ''}
        </div>
        <div class="footer"><button class="btn" data-action="move-verify" ${m.photo && m.state !== 'run' ? '' : 'disabled'}>인증하기</button></div>`,
      after() {
        if (m.state === 'run') later(() => {
          if (!m.moved) { m.state = 'fail'; m.photo = null; rerender(); return; }
          a.status = 'moved'; S.points += REWARD_MOVE; save(); tmp.move = null;
          go('/move-done/' + a.id, { replace: true });
        }, 1500);
      },
    };
  };

  SCREENS['move-done'] = function (id) {
    return {
      html: `${topbar('인증 완료', { close: true })}
        <div class="body">
          <div class="result"><div class="big-ico green">${I.check}</div><h2>이동 조치 완료</h2>
            <p>방치 상태가 해제됐어요.<br>벌금과 수거비는 부과되지 않아요.</p>
            <div class="point-pop"><span class="coin">P</span>+${REWARD_MOVE}P 적립</div></div>
          <div class="notice blue mt24"><span class="ico">i</span><div>제보자에게는 <b>처리 완료</b>로 안내돼요. 이용자 정보는 제보자에게 공개되지 않아요.</div></div>
        </div>
        <div class="footer"><button class="btn line" data-action="go" data-arg="/alert/${id}">알림 다시 보기</button><button class="btn" data-action="home">홈으로</button></div>`,
    };
  };

  /* ---------- 이의제기 ---------- */
  SCREENS.appeal = function (id) {
    const a = S.alerts.find(x => String(x.id) === id);
    if (!a) return SCREENS.alerts();
    const f = tmp.appeal && tmp.appeal.id === a.id ? tmp.appeal : (tmp.appeal = { id: a.id, reason: null, text: '', photos: [] });
    return {
      html: `${topbar('이의제기')}
        <div class="body">
          <div class="field"><div class="label">어떤 상황인가요?</div>
            <div class="radio-list">${APPEAL_REASONS.map((t, i) => `<button class="radio ${f.reason === i ? 'on' : ''}" data-action="appeal-reason" data-arg="${i}"><span class="r"></span>${t}</button>`).join('')}</div></div>
          <div class="field"><label for="ap-text">추가 설명 <span class="opt">(선택)</span></label>
            <textarea id="ap-text" placeholder="예: 반납할 때는 주차존 안에 세워 두었어요.">${esc(f.text)}</textarea></div>
          <div class="field"><div class="label">사진 첨부 <span class="opt">(선택)</span></div>
            <div class="thumbs">${f.photos.map(p => `<div class="thumb">${photoHTML(p)}</div>`).join('')}
              ${f.photos.length < 3 ? `<button class="thumb add" data-action="appeal-photo">${I.camera}<span>${f.photos.length}/3</span></button>` : ''}</div></div>
          <div class="notice mt16"><span class="ico">i</span><div>반납 당시 사진과 제보 사진을 비교해서 판단해요. 이의제기 중에는 10분 타이머가 멈추고, 결과는 문자와 앱 알림으로 안내돼요.</div></div>
        </div>
        <div class="footer"><button class="btn" data-action="appeal-submit" ${f.reason == null ? 'disabled' : ''}>제출하기</button></div>`,
      after() {
        const ta = $('#ap-text'); if (ta) ta.addEventListener('input', () => { f.text = ta.value; });
      },
    };
  };

  SCREENS['appeal-done'] = function (id) {
    const a = S.alerts.find(x => String(x.id) === id);
    if (!a) return SCREENS.alerts();
    const done = a.status === 'cleared';
    const steps = [
      { t: '이의제기 접수', s: hm(a.appealAt || Date.now()) },
      { t: '사진 비교 검토', s: done ? '반납 당시 사진에서 정상 주차 확인' : '반납 사진과 제보 사진을 비교하고 있어요' },
      { t: '검토 결과 안내', s: done ? '승인 · 조치 해제, 수거비 없음' : '결과는 문자와 앱 알림으로 안내돼요' },
    ];
    return {
      html: `${topbar('이의제기 접수', { close: true })}
        <div class="body">
          <div class="result"><div class="big-ico ${done ? 'green' : 'amber'}">${I.check}</div><h2>${done ? '조치가 해제됐어요' : '이의제기를 접수했어요'}</h2>
            <p>${done ? '반납 당시 정상 주차가 확인되어<br>수거비가 부과되지 않아요.' : '검토하는 동안 타이머가 멈춰요.'}</p></div>
          <div class="card bordered mt16"><ul class="timeline" id="ap-tl">
            ${steps.map((s, i) => `<li class="${done || i === 0 ? 'done' : i === 1 ? 'now' : 'todo'}"><span class="node">${done || i === 0 ? I.check : ''}</span><div><div class="t">${s.t}</div><div class="s">${s.s}</div></div></li>`).join('')}
          </ul></div>
        </div>
        <div class="footer"><button class="btn" data-action="home">홈으로</button></div>`,
      after() {
        if (!done) later(() => {
          a.status = 'cleared'; save();
          if (location.hash.indexOf('/appeal-done/') >= 0) rerender();
          push('이의제기 검토 결과', '반납 당시 정상 주차가 확인되어 조치가 해제됐어요.', '/appeal-done/' + a.id);
        }, 4500);
      },
    };
  };

  /* ---------- 보행자: 방치 제보 작성 (p.15·17) ---------- */
  SCREENS.report = function (re, prevId) {
    const prev = re === 're' ? S.reports.find(x => String(x.id) === prevId) : null;
    const key = prev ? 're' + prev.id : 'new';
    const f = tmp.report && tmp.report.key === key ? tmp.report
      : (tmp.report = { key, chips: prev ? prev.chips.slice() : [], text: '', photos: [], prev: prev ? prev.id : null });
    const urgent = f.chips.some(c => URGENT.includes(c));
    const b = brandById(REPORT_DEVICE.brand);
    return {
      html: `${topbar(prev ? '재제보' : '방치 제보')}
        <div class="body">
          ${prev ? `<div class="notice blue" style="margin-bottom:16px"><span class="ico">i</span><div>이전 제보(${hm(prev.createdAt)})에 이어서 접수돼요. 담당자에게 우선 전달돼요.</div></div>` : ''}
          <div class="field"><div class="label">제보 기기</div>
            <div class="auto-box">${logo(b, 30)}<span class="grow">${b.name} · ${REPORT_DEVICE.id}</span><span class="auto-tag">QR 자동 입력</span></div></div>
          <div class="field"><div class="label"><span class="step">1</span>기기 위치</div>
            <div class="auto-box"><span class="grow">${REPORT_DEVICE.place}</span><span class="auto-tag">자동 입력</span></div></div>
          <div class="field"><div class="label"><span class="step">2</span>어떤 상황인가요? <span class="opt">여러 개 선택 가능</span></div>
            <div class="chip-grid">${SITUATIONS.map(c => `<button class="chip ${f.chips.includes(c) ? 'on' : ''}" data-action="report-chip" data-arg="${c}">${c}</button>`).join('')}</div>
            ${f.chips.length ? `<div class="urgency"><span class="badge ${urgent ? 'red' : 'amber'}">${urgent ? '긴급 · 1시간 내 처리 예정' : '일반 · 3시간 내 처리 예정'}</span></div>` : ''}</div>
          <div class="field"><label for="rp-text"><span class="step">3</span>제보 내용 <span class="opt">(선택)</span></label>
            <textarea id="rp-text" placeholder="더 알려 줄 내용이 있으면 적어 주세요.">${esc(f.text)}</textarea></div>
          <div class="field"><div class="label"><span class="step">4</span>사진 첨부 <span class="opt">(최대 3장)</span></div>
            <div class="thumbs">${f.photos.map(p => `<div class="thumb">${photoHTML(p)}</div>`).join('')}
              ${f.photos.length < 3 ? `<button class="thumb add" data-action="report-photo">${I.camera}<span>${f.photos.length}/3</span></button>` : ''}</div>
            ${f.photos.length ? '' : '<button class="link-btn" data-action="report-sample" style="display:block;margin-top:6px">예시 사진 넣기 (시연)</button>'}</div>
          <div class="notice blue mt24"><span class="ico">i</span><div>제보하면 <b>마지막 이용자에게 먼저 알림</b>이 가요. 10분 안에 옮기지 않으면 업체가 수거해요. 제보자 정보는 이용자에게 공개되지 않아요.</div></div>
        </div>
        <div class="footer"><button class="btn" data-action="report-submit" ${f.chips.length ? '' : 'disabled'}>제보하기</button></div>`,
      after() {
        const ta = $('#rp-text'); if (ta) ta.addEventListener('input', () => { f.text = ta.value; });
      },
    };
  };

  /* ---------- 보행자: 방치 제보 처리 현황 (p.11·17) ---------- */
  SCREENS['report-status'] = function (id) {
    const r = S.reports.find(x => String(x.id) === id);
    if (!r) return SCREENS.inquiries();
    const due = r.createdAt + (r.urgent ? 1 : 3) * 3600 * 1000;
    const tl = () => {
      const st = reportStage(r);
      const t = i => hm(r.createdAt + STAGE_AT[i]);
      const steps = [
        { t: '제보 접수', s: t(0) },
        { t: '이전 이용자에게 알림', s: st >= 1 ? `${t(1)} · 10분 내 이동 요청` : '마지막 이용자에게 이동을 요청해요' },
        { t: '수거 중', s: st >= 2 ? '담당자 배정됨 · 예상 30분' : '이용자가 옮기지 않으면 담당자가 수거해요' },
        { t: '처리 완료', s: st >= 3 ? `${t(3)} · 처리 후 사진` : '완료되면 처리 사진을 보내드려요' },
      ];
      return steps.map((s, i) => {
        const cls = i < st || (i === 3 && st === 3) ? 'done' : i === st ? 'now' : 'todo';
        const icon = cls === 'done' || (i === 0) ? I.check : '';
        const photo = i === 3 && st === 3 ? `<div class="after-photo">${window.renderPhoto('after')}</div>` : '';
        return `<li class="${i === 0 && st === 0 ? 'done' : cls}"><span class="node">${icon}</span><div><div class="t">${s.t}</div><div class="s">${s.s}</div>${photo}</div></li>`;
      }).join('');
    };
    const ask = () => reportStage(r) === 3 && !r.resolved ? `<div class="card bordered mt12 center" id="ask"><div class="bold">해결됐나요?</div><p class="small muted" style="margin:6px 0 12px">현장이 아직 그대로라면 재제보해 주세요.</p>
      <div class="row" style="gap:8px"><button class="btn line" data-action="go" data-arg="/report/re/${r.id}">아니요 · 재제보</button><button class="btn green" data-action="report-resolved" data-arg="${r.id}">예, 해결됐어요</button></div></div>` : '';
    return {
      html: `${topbar('방치 제보 처리 현황', { close: true })}
        <div class="body">
          <div class="result" style="padding-top:12px"><div class="big-ico">${I.check}</div><h2>접수완료</h2>
            <span class="badge ${r.urgent ? 'red' : 'amber'}">${r.urgent ? '긴급' : '일반'} · ${hm(due)}까지 처리 예정</span></div>
          <div class="card bordered mt16"><ul class="timeline" id="tl">${tl()}</ul></div>
          <div id="ask-wrap">${ask()}</div>
          <div class="notice mt12"><span class="ico">i</span><div>안내는 앱 알림과 나의 문의내역에서 확인하실 수 있어요.</div></div>
          <p class="tiny muted center mt12">시연용: 처리 단계가 몇 초마다 자동으로 넘어가요.</p>
        </div>
        <div class="footer"><button class="btn line" data-action="go" data-arg="/report/re/${r.id}">해결 안 됐어요 · 재제보</button><button class="btn" data-action="home">홈으로 가기</button></div>`,
      after() {
        let last = reportStage(r);
        every(() => {
          const st = reportStage(r);
          if (st !== last) {
            last = st; r.notified = st; save();
            const el = $('#tl'); if (el) el.innerHTML = tl();
            const w = $('#ask-wrap'); if (w) w.innerHTML = ask();
          }
        }, 500);
      },
    };
  };

  /* ---------- 나의 문의내역 ---------- */
  SCREENS.inquiries = function () {
    const label = ['제보 접수', '이용자 알림', '수거 중', '처리 완료'];
    return {
      html: `${topbar('나의 문의내역')}
        <div class="body">${S.reports.length ? S.reports.map(r => {
          const st = reportStage(r);
          return `<button class="list-row" data-action="go" data-arg="/report-status/${r.id}"><span class="ico-circle" style="color:var(--blue)">${I.flag}</span>
            <span class="grow"><div class="t">방치 제보 · ${esc(r.chips.join(', '))}</div><div class="s">${esc(r.place)} · ${md(r.createdAt)} ${hm(r.createdAt)}${r.prev ? ' · 재제보' : ''}</div></span>
            <span class="badge ${st === 3 ? 'green' : 'blue'}">${r.resolved ? '해결됨' : label[st]}</span></button>`;
        }).join('') : '<div class="empty">아직 제보한 내역이 없어요.<br>방치된 기기의 QR을 찍어 제보할 수 있어요.</div>'}</div>
        <div class="footer"><button class="btn" data-action="go" data-arg="/scan/report">${I.qr}방치 기기 제보하기</button></div>`,
    };
  };

  /* ================= 액션 ================= */
  const A = {
    back, home,
    go: arg => go(arg),
    'push-go': arg => { $('#push').classList.remove('show'); go(arg); },
    'modal-close': closeModal,
    'sheet-close': () => { if (sheetSet) sheetSet('mid', true); },
    vehicle: arg => { S.vehicle = arg; save(); rerender(); },
    menu: () => modal(`<h3>메뉴</h3>
      <button class="list-row" data-action="go" data-arg="/history"><span class="ico-circle">${I.list}</span><span class="grow"><div class="t">이용 기록 · 주차 결과</div><div class="s">내 포인트 ${pts(S.points)}</div></span>${I.chev}</button>
      <button class="list-row" data-action="go" data-arg="/inquiries"><span class="ico-circle">${I.inbox}</span><span class="grow"><div class="t">나의 문의내역</div><div class="s">방치 제보 처리 현황</div></span>${I.chev}</button>
      <div class="section-title mt16">시연 시나리오</div>
      <button class="list-row" data-action="demo" data-arg="return"><span class="ico-circle" style="color:var(--blue)">${I.play}</span><span class="grow"><div class="t">① 이용자 · 반납 불가 구역</div><div class="s">목적지가 반납 불가 구역일 때 → 추천 주차존 → 반납</div></span>${I.chev}</button>
      <button class="list-row" data-action="demo" data-arg="alert"><span class="ico-circle" style="color:var(--red)">${I.play}</span><span class="grow"><div class="t">② 이용자 · 방치 알림 받기</div><div class="s">알림 → 옮기고 인증 / 이의제기</div></span>${I.chev}</button>
      <button class="list-row" data-action="demo" data-arg="report"><span class="ico-circle" style="color:var(--green)">${I.play}</span><span class="grow"><div class="t">③ 보행자 · 방치 기기 제보</div><div class="s">QR 스캔 → 상황 칩 → 처리 현황 타임라인</div></span>${I.chev}</button>
      <button class="list-row" data-action="reset"><span class="ico-circle">${I.reset}</span><span class="grow"><div class="t">시연 데이터 초기화</div><div class="s">기록 · 포인트 · 알림을 처음 상태로</div></span></button>`),
    demo: arg => {
      closeModal(); tmp = {};
      if (arg === 'return') { S.ride = null; S.dest = null; save(); stack = []; location.hash = '/'; setTimeout(() => go('/dest'), 60); }
      if (arg === 'alert') {
        const a = makeAlert(); stack = []; location.hash = '/';
        setTimeout(() => push('반납하신 기기가 통행을 방해 중이에요', '10분 안에 주차존으로 옮겨 주세요. 옮기고 인증하면 +50P', '/alert/' + a.id), 900);
      }
      if (arg === 'report') { stack = []; location.hash = '/'; setTimeout(() => go('/scan/report'), 60); }
    },
    reset: () => {
      if (!confirm('시연 데이터를 처음 상태로 되돌릴까요?')) return;
      S = fresh(); save(); tmp = {}; closeModal(); toast('처음 상태로 되돌렸어요'); home(); rerender();
    },

    'pick-dest': id => { S.dest = { id, changed: false }; save(); go('/dest-result/' + id, { replace: true }); },
    'clear-dest': () => { S.dest = null; save(); back(); },
    'change-dest': id => { S.dest = { id, changed: true }; save(); toast('목적지를 추천 주차존으로 바꿨어요'); rerender(); },
    'change-dest-ride': () => { if (S.dest) { S.dest.changed = true; save(); toast('목적지를 추천 주차존으로 바꿨어요'); rerender(); } },

    'scan-mode': m => { const parts = location.hash.split('/'); go(`/scan/${m}${parts[3] && m === 'rent' ? '/' + parts[3] : ''}`, { replace: true }); },
    camera: () => {
      const v = $('#cam');
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) { toast('이 브라우저에서는 카메라를 쓸 수 없어요'); return; }
      navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' }, audio: false }).then(stream => {
        if (!v || !document.body.contains(v)) { stream.getTracks().forEach(t => t.stop()); return; }
        v.srcObject = stream; cleanup.push(() => stream.getTracks().forEach(t => t.stop()));
      }).catch(() => toast('카메라 권한이 없어 시연 화면으로 보여 드려요'));
    },
    'scan-ok': arg => {
      const [mode, brandId] = arg.split('/');
      if (mode === 'report') { tmp.report = null; go('/report', { replace: true }); return; }
      if (S.ride) { toast('이미 이용 중인 기기가 있어요'); go('/ride', { replace: true }); return; }
      const b = brandId ? brandById(brandId) : brandById('kakao');
      S.ride = { brand: b.id, device: (b.type === 'bike' ? 'KB-' : 'KS-') + (2000 + Math.floor(Math.random() * 8000)), start: Date.now() };
      save(); tmp = {};
      toast(`${b.name} 대여를 시작했어요`);
      go('/ride', { replace: true });
    },

    'moved-zone': () => { tmp.movedToZone = true; toast('주차존에 도착했어요'); rerender(); },
    'return-photo': () => pickPhoto(d => { tmp.returnPhoto = d; tmp.returnCheck = 'run'; rerender(); }),
    'return-sample': () => { tmp.returnPhoto = 'ok'; tmp.returnCheck = 'run'; rerender(); },
    retake: () => { tmp.returnPhoto = null; tmp.returnCheck = null; rerender(); },
    'finish-ride': () => {
      const dp = destPoint();
      const zone = dp ? (dp.ok ? dp.name : dp.p.parking.name) : PLACES.mall.parking.name;
      const ms = Date.now() - S.ride.start;
      const r = {
        id: nextId(), brand: S.ride.brand, device: S.ride.device, start: S.ride.start, end: Date.now(),
        from: '읍내리', to: zone, ms, km: rideKm(ms), fare: rideFare(ms), photo: tmp.returnPhoto, inZone: true, points: REWARD_PARK,
      };
      S.rides.unshift(r); S.points += REWARD_PARK; S.ride = null; S.dest = null; save(); tmp = {};
      stack = ['/']; go('/return-done/' + r.id, { replace: true });
    },
    'zoom-photo': id => {
      const r = S.rides.find(x => String(x.id) === id); if (!r) return;
      modal(`<h3>반납 사진</h3><p class="desc">${md(r.end)} ${hm(r.end)} · ${esc(r.to)}</p><div class="photo-box">${photoHTML(r.photo)}</div><button class="btn mt16" data-action="modal-close">닫기</button>`);
    },
    'share-ride': id => {
      const r = S.rides.find(x => String(x.id) === id); if (!r) return;
      const text = `${md(r.end)} ${brandById(r.brand).name} 이용 · ${r.to}에 정상 반납 (+${r.points}P)`;
      if (navigator.share) navigator.share({ title: '주차 결과', text }).catch(() => {});
      else toast('공유 기능은 휴대폰에서 열려요');
    },
    'save-photo': id => {
      const r = S.rides.find(x => String(x.id) === id);
      if (r && r.photo && r.photo.startsWith('data:')) {
        const a = document.createElement('a'); a.href = r.photo; a.download = `반납사진_${r.id}.jpg`; a.click();
      } else toast('주차 결과를 저장했어요');
    },

    'move-device': () => { tmp.move.moved = true; if (tmp.move.state === 'fail') tmp.move.state = null; toast('주차존으로 옮겼어요'); rerender(); },
    'move-photo': () => pickPhoto(d => { tmp.move.photo = d; if (tmp.move.state === 'fail') tmp.move.state = null; rerender(); }),
    'move-sample': () => { tmp.move.photo = 'ok'; if (tmp.move.state === 'fail') tmp.move.state = null; rerender(); },
    'move-verify': () => { tmp.move.state = 'run'; rerender(); },

    'appeal-reason': i => { tmp.appeal.reason = Number(i); rerender(); },
    'appeal-photo': () => pickPhoto(d => { tmp.appeal.photos.push(d); rerender(); }),
    'appeal-submit': () => {
      const a = S.alerts.find(x => x.id === tmp.appeal.id); if (!a) return;
      a.status = 'appeal'; a.appealAt = Date.now(); a.appealReason = APPEAL_REASONS[tmp.appeal.reason]; save(); tmp.appeal = null;
      go('/appeal-done/' + a.id, { replace: true });
    },

    'report-chip': c => {
      const f = tmp.report; const i = f.chips.indexOf(c);
      if (i >= 0) f.chips.splice(i, 1); else f.chips.push(c);
      const sc = $('.body').scrollTop; rerender(); const b = $('.body'); if (b) b.scrollTop = sc;
    },
    'report-photo': () => pickPhoto(d => { tmp.report.photos.push(d); const sc = $('.body').scrollTop; rerender(); $('.body').scrollTop = sc; }),
    'report-sample': () => { tmp.report.photos.push('bad'); const sc = $('.body').scrollTop; rerender(); $('.body').scrollTop = sc; },
    'report-submit': () => {
      const f = tmp.report; if (!f || !f.chips.length) return;
      const r = {
        id: nextId(), createdAt: Date.now(), chips: f.chips.slice(), urgent: f.chips.some(c => URGENT.includes(c)),
        text: f.text, place: REPORT_DEVICE.place, device: REPORT_DEVICE.id, prev: f.prev, notified: 0,
        photoCount: f.photos.length,
      };
      S.reports.unshift(r); save(); tmp.report = null;
      stack = ['/']; go('/report-status/' + r.id, { replace: true });
    },
    'report-resolved': id => {
      const r = S.reports.find(x => String(x.id) === id); if (r) { r.resolved = true; save(); }
      toast('알려 주셔서 감사해요'); home();
    },
  };

  function onAction(e) {
    const el = e.target.closest('[data-action]');
    if (!el || el.disabled) return;
    const fn = A[el.dataset.action];
    if (fn) { e.preventDefault(); fn(el.dataset.arg, el); }
  }
  document.addEventListener('click', onAction);

  /* 제보 처리 단계가 바뀌면 다른 화면에 있어도 앱 알림으로 안내 (p.17 '앱 알림으로도 안내') */
  setInterval(() => {
    const msgs = ['', '마지막 이용자에게 이동을 요청했어요', '담당자가 배정돼 수거하러 가고 있어요', '처리가 끝났어요. 처리 후 사진을 확인해 보세요'];
    S.reports.forEach(r => {
      const st = reportStage(r);
      if (st > (r.notified || 0)) {
        r.notified = st; save();
        if (location.hash !== '#/report-status/' + r.id) push('제보 처리 현황', msgs[st], '/report-status/' + r.id);
      }
    });
  }, 1000);

  // 시작
  if (!location.hash || location.hash === '#') location.replace('#/');
  onRoute();
})();
