/* 가짜 지도(SVG). 실제 지도 API 없이 기획서 시안처럼 보이게 그린다. */
(function () {

  const SCOOTER = '<path d="M-6 4 a2.2 2.2 0 1 0 0.01 0 M6 4 a2.2 2.2 0 1 0 0.01 0 M-6 4 H4 L1 -6 H-2 M1 -6 H3" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>';
  const BIKE = '<path d="M-5.5 3 a3.2 3.2 0 1 0 0.01 0 M5.5 3 a3.2 3.2 0 1 0 0.01 0 M-5.5 3 L-1.5 -4 H3 L5.5 3 M-1.5 -4 L0.5 3 L3 -4 M-3 -5.5 H0" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/>';

  // 실제 지도: OpenStreetMap 타일(줌15)을 이어 붙인 이미지. 1단위 = 지도 1픽셀
  // 범위 x -300~900, y -250~750 (순천향대 · 읍내리 · 신창역)
  const MX0 = -300, MY0 = -250, MW = 1200, MH = 1000;

  function base() {
    return `<image href="img/map-sch.jpg" x="${MX0}" y="${MY0}" width="${MW}" height="${MH}" preserveAspectRatio="none"/>`;
  }

  /* 지도 끌어서 이동 + 휠/두 손가락 확대. 끌었을 때는 핀 클릭을 막는다. */
  window.enableMapPan = function (box, store) {
    const svg = box && box.querySelector('svg');
    if (!svg) return;
    // 중심(cx, cy)과 배율 s(화면 1px당 지도 단위)로 관리 → 지도 칸 크기가 바뀌어도 축척 유지
    const size = () => [box.clientWidth || 1, box.clientHeight || 1];
    if (!store.s) {
      const v = svg.getAttribute('viewBox').split(' ').map(Number), [w, h] = size();
      store.s = Math.min(v[2] / w, v[3] / h); store.cx = v[0] + v[2] / 2; store.cy = v[1] + v[3] / 2;
    }
    const apply = () => {
      const [w, h] = size();
      store.s = Math.max(0.4, Math.min(2, store.s));
      const vw = w * store.s, vh = h * store.s;
      store.cx = Math.max(MX0 + vw / 2, Math.min(MX0 + MW - vw / 2, store.cx));
      store.cy = Math.max(MY0 + vh / 2, Math.min(MY0 + MH - vh / 2, store.cy));
      svg.setAttribute('viewBox', [store.cx - vw / 2, store.cy - vh / 2, vw, vh].join(' '));
    };
    apply();
    if (window.ResizeObserver) { const ro = new ResizeObserver(apply); ro.observe(box); }
    const pts = new Map(); let dragged = false, last = null, dist0 = 0, s0 = 0;
    const center = () => { const a = [...pts.values()]; return { x: a.reduce((t, p) => t + p.x, 0) / a.length, y: a.reduce((t, p) => t + p.y, 0) / a.length }; };
    const zoomAt = (px, py, ns) => {
      const r = box.getBoundingClientRect(), ox = px - r.left - r.width / 2, oy = py - r.top - r.height / 2;
      const ux = store.cx + ox * store.s, uy = store.cy + oy * store.s;
      store.s = Math.max(0.4, Math.min(2, ns));
      store.cx = ux - ox * store.s; store.cy = uy - oy * store.s; apply();
    };
    box.addEventListener('pointerdown', e => {
      pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (pts.size === 1) dragged = false;
      last = center();
      if (pts.size === 2) { const [a, b] = [...pts.values()]; dist0 = Math.hypot(a.x - b.x, a.y - b.y); s0 = store.s; }
    });
    box.addEventListener('pointermove', e => {
      if (!pts.has(e.pointerId)) return;
      pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
      const c = center(), dx = c.x - last.x, dy = c.y - last.y;
      if (!dragged && Math.hypot(dx, dy) < 5 && pts.size === 1) return;
      if (!dragged) { dragged = true; try { box.setPointerCapture(e.pointerId); } catch (_) {} }
      store.cx -= dx * store.s; store.cy -= dy * store.s; apply(); last = c;
      if (pts.size === 2) { const [a, b] = [...pts.values()]; const d = Math.hypot(a.x - b.x, a.y - b.y); if (dist0 && d) zoomAt(c.x, c.y, s0 * dist0 / d); }
    });
    const up = e => { pts.delete(e.pointerId); if (pts.size) last = center(); };
    box.addEventListener('pointerup', up); box.addEventListener('pointercancel', up);
    box.addEventListener('click', e => { if (dragged) { e.stopPropagation(); e.preventDefault(); dragged = false; } }, true);
    box.addEventListener('wheel', e => { e.preventDefault(); zoomAt(e.clientX, e.clientY, store.s * (e.deltaY > 0 ? 1.12 : 1 / 1.12)); }, { passive: false });
  };


  function pin(p) {
    const icon = p.type === 'bike' ? BIKE : SCOOTER;
    const ring = p.highlight ? `<circle r="20" fill="${p.color}" opacity=".18"/>` : '';
    return `<g class="pin" transform="translate(${p.x} ${p.y})" ${p.action ? `data-action="${p.action}" data-arg="${p.arg || ''}"` : ''}>
      ${ring}
      <path d="M0 14 L-5 7 H5Z" fill="#fff"/>
      <circle r="12" fill="#fff" stroke="${p.color}" stroke-width="2.5"/>
      <g color="${p.color}">${icon}</g>
    </g>`;
  }

  function parking(z) {
    return `<g transform="translate(${z.x} ${z.y})">
      ${z.highlight ? '<rect x="-34" y="-18" width="68" height="36" rx="10" fill="#18a058" opacity=".18"><animate attributeName="opacity" values=".1;.35;.1" dur="1.6s" repeatCount="indefinite"/></rect>' : ''}
      <rect x="-32" y="-13" width="64" height="26" rx="7" fill="#e7f6ee" stroke="#18a058" stroke-width="2"/>
      <rect x="-28" y="-8" width="16" height="16" rx="4" fill="#1664f5"/>
      <text x="-20" y="4.5" font-size="11" font-weight="800" fill="#fff" text-anchor="middle">P</text>
      <text x="-7" y="${z.label ? 0 : 4}" font-size="9" font-weight="700" fill="#0f6b3b">주차존</text>
      ${z.label ? `<text x="-7" y="9" font-size="8" font-weight="700" fill="#0f6b3b">${z.label}</text>` : ''}
    </g>`;
  }

  function restricted(r) {
    return `<g>
      <circle cx="${r.x}" cy="${r.y}" r="${r.r}" fill="#e5484d" opacity=".2"/>
      <circle cx="${r.x}" cy="${r.y}" r="${r.r}" fill="none" stroke="#e5484d" stroke-width="2.5"/>
      ${r.flag ? `<g transform="translate(${r.x} ${r.y - r.r - 22})">
        <rect x="-52" y="-13" width="104" height="26" rx="7" fill="#fff" stroke="#e5484d" stroke-width="1.5"/>
        <rect x="-52" y="-13" width="26" height="26" rx="7" fill="#e5484d"/>
        <text x="-39" y="4.5" font-size="13" font-weight="900" fill="#fff" text-anchor="middle">!</text>
        <text x="13" y="4.5" font-size="11" font-weight="800" fill="#16181d" text-anchor="middle">반납 불가 구역</text>
        <line x1="0" y1="13" x2="0" y2="${r.r + 22 - 2}" stroke="#16181d" stroke-width="2"/>
      </g>` : ''}
    </g>`;
  }

  function me(m) {
    return `<g transform="translate(${m.x} ${m.y})">
      <circle r="18" fill="#1664f5" opacity=".15"><animate attributeName="r" values="12;22;12" dur="2s" repeatCount="indefinite"/></circle>
      <circle r="8" fill="#1664f5" stroke="#fff" stroke-width="3"/>
    </g>`;
  }

  function route(pts, color, dash) {
    const d = pts.map((p, i) => (i ? 'L' : 'M') + p[0] + ' ' + p[1]).join(' ');
    return `<path d="${d}" fill="none" stroke="${color || '#1664f5'}" stroke-width="${dash ? 3 : 5}" stroke-linecap="round" stroke-linejoin="round" ${dash ? 'stroke-dasharray="4 6"' : ''}/>`;
  }

  function dest(d) {
    return `<g transform="translate(${d.x} ${d.y})">
      <path d="M0 0 C-10 -12 -12 -18 -12 -22 a12 12 0 1 1 24 0 C12 -18 10 -12 0 0Z" fill="${d.color || '#e5484d'}"/>
      <circle cy="-22" r="4.5" fill="#fff"/>
    </g>`;
  }

  /**
   * opts: { view: [x, y, w, h], pins, parking, restricted, me, route, walk, dest }
   */
  window.renderMap = function (opts) {
    opts = opts || {};
    const v = opts.view || [0, 0, 400, 400];
    let s = base();
    (opts.parking || []).forEach(z => { s += parking(z); });
    (opts.restricted || []).forEach(r => { s += restricted(r); });
    if (opts.route) s += route(opts.route);
    if (opts.walk) s += route(opts.walk, '#18a058', true);
    (opts.pins || []).forEach(p => { s += pin(p); });
    if (opts.dest) s += dest(opts.dest);
    if (opts.me) s += me(opts.me);
    return `<svg viewBox="${v.join(' ')}" preserveAspectRatio="xMidYMid slice" aria-label="지도">${s}</svg>`;
  };

  /* 사진 자리표시(실제 사진을 안 찍었을 때 쓰는 그림) */
  window.renderPhoto = function (kind) {
    // kind: 'ok' 정상 주차, 'bad' 통행 방해, 'fallen' 쓰러짐, 'after' 처리 후
    const ground = '<rect width="160" height="120" fill="#9aa3ad"/><rect y="70" width="160" height="50" fill="#b9bfc6"/><path d="M0 70 H160" stroke="#8b939c" stroke-width="2"/>';
    let body = '';
    if (kind === 'ok' || kind === 'after') {
      body = '<rect x="18" y="62" width="124" height="46" rx="4" fill="none" stroke="#fff" stroke-width="2" stroke-dasharray="6 4"/>' +
        '<text x="80" y="104" font-size="9" fill="#fff" text-anchor="middle" font-weight="700">P 주차존</text>' +
        '<g transform="translate(80 78)" stroke="#16181d" stroke-width="4" stroke-linecap="round" fill="none"><circle cx="-24" cy="10" r="7"/><circle cx="22" cy="10" r="7"/><path d="M-24 10 H14 L6 -30 H-2"/></g>';
      if (kind === 'after') body += '<rect x="112" y="8" width="42" height="18" rx="9" fill="#18a058"/><text x="133" y="20.5" font-size="9" fill="#fff" text-anchor="middle" font-weight="700">처리 완료</text>';
    } else if (kind === 'bad') {
      body = '<rect x="60" y="0" width="40" height="120" fill="#d2d6db"/><path d="M80 0 V120" stroke="#f2c94c" stroke-width="3" stroke-dasharray="8 6"/>' +
        '<g transform="translate(80 80) rotate(-15)" stroke="#16181d" stroke-width="4" stroke-linecap="round" fill="none"><circle cx="-22" cy="10" r="7"/><circle cx="20" cy="10" r="7"/><path d="M-22 10 H12 L5 -28 H-3"/></g>' +
        '<circle cx="134" cy="22" r="12" fill="#e5484d"/><text x="134" y="27" font-size="15" fill="#fff" text-anchor="middle" font-weight="900">!</text>';
    } else if (kind === 'fallen') {
      body = '<g transform="translate(80 92) rotate(80)" stroke="#16181d" stroke-width="4" stroke-linecap="round" fill="none"><circle cx="-22" cy="10" r="7"/><circle cx="20" cy="10" r="7"/><path d="M-22 10 H12 L5 -28 H-3"/></g>' +
        '<circle cx="134" cy="22" r="12" fill="#e5484d"/><text x="134" y="27" font-size="15" fill="#fff" text-anchor="middle" font-weight="900">!</text>';
    }
    return `<svg class="ph" viewBox="0 0 160 120" preserveAspectRatio="xMidYMid slice">${ground}${body}</svg>`;
  };
})();
