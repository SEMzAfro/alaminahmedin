/* CargoPilot — the surprises: voyage radar, 3D container loader, confetti, voice, ship horn, captain mode */
(function (A) {
  'use strict';
  const { esc } = A;

  /* ===== Voyage radar: stylised world map with live ship positions ===== */
  const LAND = [
    [[-168, 66], [-140, 70], [-95, 72], [-62, 66], [-60, 55], [-55, 50], [-66, 45], [-70, 42], [-76, 35], [-81, 31], [-80, 25], [-82, 29], [-90, 30], [-97, 27], [-97, 21], [-91, 18], [-87, 21], [-88, 16], [-83, 10], [-79, 8], [-86, 11], [-92, 14], [-105, 20], [-110, 23], [-115, 30], [-120, 34], [-124, 40], [-124, 48], [-135, 57], [-150, 60], [-165, 60]],
    [[-55, 60], [-43, 60], [-20, 70], [-18, 80], [-40, 83], [-65, 80], [-72, 77], [-55, 68]],
    [[-79, 8], [-72, 12], [-62, 10], [-50, 0], [-35, -5], [-39, -15], [-48, -26], [-58, -38], [-65, -42], [-68, -55], [-75, -50], [-73, -37], [-71, -18], [-81, -5], [-80, 0], [-77, 7]],
    [[-10, 36], [-9, 43], [-1, 46], [-5, 48], [2, 51], [8, 54], [8, 57], [5, 62], [15, 69], [28, 71], [45, 68], [70, 73], [100, 78], [140, 72], [180, 68], [180, 64], [160, 60], [142, 55], [140, 48], [130, 42], [127, 35], [121, 31], [122, 25], [110, 20], [108, 12], [105, 9], [100, 13], [98, 8], [103, 1], [98, 16], [92, 22], [80, 15], [77, 8], [72, 20], [67, 24], [57, 25], [56, 27], [50, 30], [48, 29], [51, 25], [56, 26], [59, 22], [52, 16], [43, 13], [39, 21], [35, 28], [32, 31], [35, 36], [27, 37], [23, 36], [20, 40], [13, 45], [16, 41], [12, 38], [8, 44], [3, 43], [0, 39], [-5, 36]],
    [[-17, 21], [-10, 30], [-6, 35], [10, 37], [20, 32], [32, 31], [34, 28], [43, 12], [51, 12], [40, -5], [40, -15], [35, -25], [20, -35], [18, -30], [12, -15], [13, -5], [9, 4], [-8, 4], [-17, 14]],
    [[114, -22], [122, -18], [130, -12], [137, -12], [142, -11], [146, -19], [153, -26], [150, -37], [140, -38], [132, -32], [115, -34]],
    [[130, 31], [136, 34], [141, 38], [142, 45], [140, 42], [135, 36]],
    [[-5, 50], [1, 51], [-2, 57], [-5, 58], [-6, 55]],
    [[95, 5], [105, -6], [115, -8], [120, -9], [110, -7], [98, 2]],
    [[109, 1], [117, 7], [119, 1], [116, -4], [110, -3]],
    [[44, -25], [50, -15], [48, -25]],
    [[172, -34], [178, -38], [167, -46]],
  ];
  const P = (lon, lat) => [lon + 180, 90 - lat];
  const portXY = code => { const p = A.PORTS[code]; return p ? P(p[2], p[3]) : null; };
  const curve = (a, b) => { const mx = (a[0] + b[0]) / 2, my = (a[1] + b[1]) / 2; const d = Math.hypot(b[0] - a[0], b[1] - a[1]); return [mx, my - d * 0.28]; };
  const bez = (a, c, b, t) => [(1 - t) ** 2 * a[0] + 2 * (1 - t) * t * c[0] + t * t * b[0], (1 - t) ** 2 * a[1] + 2 * (1 - t) * t * c[1] + t * t * b[1]];

  A.radar = (shipments, { height = 300, labels = true } = {}) => {
    const land = LAND.map(poly => `<path d="M${poly.map(([x, y]) => P(x, y).map(v => v.toFixed(1)).join(',')).join('L')}Z"/>`).join('');
    let grid = '';
    for (let lon = -180; lon <= 180; lon += 30) grid += `<line x1="${lon + 180}" y1="0" x2="${lon + 180}" y2="180"/>`;
    for (let lat = -60; lat <= 80; lat += 20) grid += `<line x1="0" y1="${90 - lat}" x2="360" y2="${90 - lat}"/>`;
    const usedPorts = new Set();
    const routes = shipments.map((s, i) => {
      const a = portXY(s.origin), b = portXY(s.destination); if (!a || !b) return '';
      usedPorts.add(s.origin); usedPorts.add(s.destination);
      const c = curve(a, b), t = A.progress(s), pos = bez(a, c, b, t);
      const done = s.status === 'Delivered';
      return `<g class="route ${done ? 'done' : ''}" data-ref="${esc(s.ref)}">
        <path class="trail" d="M${a}Q${c} ${b}"/>
        <g class="ship" transform="translate(${pos[0].toFixed(2)},${pos[1].toFixed(2)})">
          <circle r="4" class="pulse" style="animation-delay:${i * 0.3}s"/><circle r="1.8" class="dot"/>
          <title>${esc(s.ref)} · ${esc(s.status)} · ${esc(A.portShort(s.origin))} → ${esc(A.portShort(s.destination))} · ${Math.round(t * 100)}%</title>
        </g></g>`;
    }).join('');
    const ports = [...usedPorts].map(code => { const [x, y] = portXY(code); return `<g class="port"><circle cx="${x}" cy="${y}" r="1.2"/>${labels ? `<text x="${x + 2}" y="${y - 1.5}">${esc(A.portShort(code).split(' ')[0])}</text>` : ''}</g>`; }).join('');
    return `<div class="radar" style="max-width:${Math.round(height * 360 / 142)}px"><svg viewBox="0 8 360 142" preserveAspectRatio="xMidYMid slice" role="img" aria-label="Map of active voyages">
      <defs><radialGradient id="sea" cx="50%" cy="45%" r="70%"><stop offset="0" class="sea1"/><stop offset="1" class="sea2"/></radialGradient></defs>
      <rect x="0" y="0" width="360" height="180" fill="url(#sea)"/><g class="grid">${grid}</g><g class="land">${land}</g>${routes}${ports}
      <g class="sweep"><path d="M180,79 L180,-120 A200,200 0 0 1 320,-60 Z"/></g>
    </svg></div>`;
  };

  /* ===== 3D container load planner ===== */
  // Greedy layer packer: rows across the width, stacked to height, then advancing along the length.
  A.packContainer = (items, ct) => {
    const C = A.CONTAINERS[ct] || A.CONTAINERS['40HC'];
    const boxes = []; let placed = 0, skipped = 0, vol = 0;
    let x = 0, y = 0, z = 0, rowDepth = 0, colH = 0, sliceLen = 0;
    const MAX_RENDER = 600;
    items.forEach((it, idx) => {
      let l = +it.l || 0, w = +it.w || 0, h = +it.h || 0; const q = +it.qty || 0;
      if (!l || !w || !h || !q) return;
      if (w > C.w && l <= C.w) [l, w] = [w, l];
      for (let n = 0; n < q; n++) {
        if (z + h > C.h) { z = 0; y += rowDepth; rowDepth = 0; }
        if (y + w > C.w) { y = 0; z = 0; x += sliceLen; sliceLen = 0; rowDepth = 0; }
        if (x + l > C.l || w > C.w || h > C.h) { skipped += q - n; break; }
        const b = { x, y, z, l, w, h, idx };
        z += h; rowDepth = Math.max(rowDepth, w); sliceLen = Math.max(sliceLen, l);
        placed++; vol += l * w * h; if (boxes.length < MAX_RENDER) boxes.push(b);
      }
    });
    return { C, boxes, placed, skipped, fill: vol / (C.l * C.w * C.h) * 100, usedLen: x + sliceLen };
  };

  A.container3D = (el, items, ct) => {
    const r = A.packContainer(items, ct); const C = r.C;
    const scale = Math.min(560 / C.l, 0.9);
    const px = v => (v * scale).toFixed(1) + 'px';
    const cube = (b, cls, style = '') => {
      const L = px(b.l), W = px(b.w), H = px(b.h);
      return `<div class="cube ${cls}" style="transform:translate3d(${px(b.x)},${px(-(b.z + b.h))},${px(b.y)});width:${L};height:${H};${style}">
        <i class="f front" style="width:${L};height:${H};transform:translateZ(${W})"></i>
        <i class="f back" style="width:${L};height:${H}"></i>
        <i class="f left" style="width:${W};height:${H};transform:rotateY(-90deg)"></i>
        <i class="f right" style="width:${W};height:${H};transform:translateX(${L}) rotateY(-90deg)"></i>
        <i class="f top" style="width:${L};height:${W};transform:rotateX(90deg)"></i>
        <i class="f bottom" style="width:${L};height:${W};transform:translateY(${H}) rotateX(90deg)"></i></div>`;
    };
    const pal = A.palette();
    const boxes = r.boxes.map((b, i) => cube(b, 'box', `--bc:${pal[b.idx % pal.length]};animation-delay:${Math.min(i * 6, 2400)}ms`)).join('');
    el.innerHTML = `<div class="c3d-stage" tabindex="0" aria-label="3D container view. Drag to rotate.">
        <div class="c3d-world" style="--tx:${px(-C.l / 2)};--ty:${px(C.h / 2)};--tz:${px(-C.w / 2)}">
          ${cube({ x: 0, y: 0, z: 0, l: C.l, w: C.w, h: C.h }, 'cshell')}${boxes}
        </div></div>
      <div class="c3d-stats">
        <div><b>${esc(C.label)}</b><span>${C.l}×${C.w}×${C.h} cm</span></div>
        <div><b>${A.fmtNum(r.fill, 1)}%</b><span>volume used</span></div>
        <div><b>${r.placed}</b><span>packages loaded</span></div>
        <div class="${r.skipped ? 'warn' : ''}"><b>${r.skipped}</b><span>${r.skipped ? "won't fit" : 'left behind'}</span></div>
      </div>
      <div class="meter"><i style="width:${Math.min(100, r.fill)}%"></i></div>
      <p class="muted small">Drag to rotate · double-click to reset. A quick greedy plan for estimating — your stuffing crew still has the final say.</p>`;
    const stage = A.$('.c3d-stage', el), world = A.$('.c3d-world', el);
    let rx = -22, ry = 32, drag = null;
    const apply = () => world.style.setProperty('--rot', `rotateX(${rx}deg) rotateY(${ry}deg)`);
    apply();
    stage.addEventListener('pointerdown', e => { drag = [e.clientX, e.clientY, rx, ry]; stage.setPointerCapture(e.pointerId); });
    stage.addEventListener('pointermove', e => { if (!drag) return; ry = drag[3] + (e.clientX - drag[0]) * 0.4; rx = Math.max(-80, Math.min(10, drag[2] - (e.clientY - drag[1]) * 0.3)); apply(); });
    stage.addEventListener('pointerup', () => drag = null);
    stage.addEventListener('dblclick', () => { rx = -22; ry = 32; apply(); });
    stage.addEventListener('keydown', e => { if (e.key === 'ArrowLeft') ry -= 8; if (e.key === 'ArrowRight') ry += 8; if (e.key === 'ArrowUp') rx -= 6; if (e.key === 'ArrowDown') rx += 6; apply(); });
    return r;
  };

  /* ===== Confetti ===== */
  A.confetti = (n = 160) => {
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const c = document.createElement('canvas'); c.className = 'confetti'; document.body.appendChild(c);
    const ctx = c.getContext('2d'); const W = c.width = innerWidth, H = c.height = innerHeight;
    const cols = A.palette();
    const ps = Array.from({ length: n }, () => ({ x: W / 2 + (Math.random() - .5) * 200, y: H * 0.35, vx: (Math.random() - .5) * 16, vy: -Math.random() * 14 - 4, s: 5 + Math.random() * 6, r: Math.random() * 6, vr: (Math.random() - .5) * .4, c: cols[Math.floor(Math.random() * cols.length)] }));
    let f = 0;
    (function tick() {
      ctx.clearRect(0, 0, W, H);
      ps.forEach(p => { p.vy += 0.35; p.vx *= 0.99; p.x += p.vx; p.y += p.vy; p.r += p.vr; ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.r); ctx.fillStyle = p.c; ctx.fillRect(-p.s / 2, -p.s / 4, p.s, p.s / 2); ctx.restore(); });
      if (++f < 200) requestAnimationFrame(tick); else c.remove();
    })();
  };

  /* ===== Ship horn (WebAudio) ===== */
  A.horn = () => {
    try {
      const ac = new (window.AudioContext || window.webkitAudioContext)();
      const g = ac.createGain(); g.gain.setValueAtTime(0, ac.currentTime); g.gain.linearRampToValueAtTime(0.18, ac.currentTime + 0.15); g.gain.setValueAtTime(0.18, ac.currentTime + 1.3); g.gain.linearRampToValueAtTime(0, ac.currentTime + 1.8);
      const lp = ac.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 600;
      [98, 123.5, 147].forEach(f => { const o = ac.createOscillator(); o.type = 'sawtooth'; o.frequency.value = f; o.connect(lp); o.start(); o.stop(ac.currentTime + 1.9); });
      lp.connect(g); g.connect(ac.destination);
    } catch (e) {}
  };

  /* ===== Voice status readout ===== */
  A.speak = text => {
    if (!('speechSynthesis' in window)) return A.toast('Your browser cannot speak 😶', 'error');
    speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(text); u.rate = 1; u.pitch = 1; speechSynthesis.speak(u);
  };
  A.speakShipment = s => {
    const t = A.progress(s);
    A.speak(`Shipment ${s.ref.split('').join(' ')}. ${s.goods || ''}. Status: ${s.status}. From ${A.portShort(s.origin)} to ${A.portShort(s.destination)}. ` +
      (s.status === 'Delivered' ? 'Delivered. Great job.' : `About ${Math.round(t * 100)} percent of the voyage complete. Estimated arrival ${A.fmtDate(s.eta)}.`));
  };

  /* ===== Captain mode (Konami code) ===== */
  const code = ['ArrowUp', 'ArrowUp', 'ArrowDown', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'ArrowLeft', 'ArrowRight', 'b', 'a'];
  let pos = 0;
  document.addEventListener('keydown', e => {
    if (e.target.matches('input,textarea,select')) return;
    pos = (e.key === code[pos] || e.key.toLowerCase() === code[pos]) ? pos + 1 : (e.key === code[0] ? 1 : 0);
    if (pos === code.length) { pos = 0; A.captainMode(); }
  });
  A.captainMode = () => {
    const on = document.body.classList.toggle('captain');
    if (on) { A.horn(); A.confetti(80); A.toast('⚓ Captain on the bridge! Captain mode engaged.', 'fun', 4500); }
    else A.toast('Captain mode off. Back to port.', 'info');
  };
})(window.App);
