/* CargoPilot — UI kit: toasts, modals, form helpers, badges, charts */
(function (A) {
  'use strict';
  const { esc } = A;

  A.toast = (msg, type = 'info', ms = 3200) => {
    const box = A.$('#toasts');
    const t = document.createElement('div');
    t.className = `toast toast-${type}`; t.setAttribute('role', 'status');
    t.innerHTML = `<span>${{ info: 'ℹ️', ok: '✅', error: '⚠️', fun: '🎉' }[type] || 'ℹ️'}</span><div>${msg}</div>`;
    box.appendChild(t); requestAnimationFrame(() => t.classList.add('in'));
    setTimeout(() => { t.classList.remove('in'); setTimeout(() => t.remove(), 300); }, ms);
  };

  A.modal = ({ title, body, actions = [], wide = false, onOpen } = {}) => {
    const wrap = document.createElement('div');
    wrap.className = 'modal-backdrop';
    wrap.innerHTML = `<div class="modal ${wide ? 'wide' : ''}" role="dialog" aria-modal="true" aria-label="${esc(title)}">
      <header><h3>${esc(title)}</h3><button class="icon-btn" data-close aria-label="Close">✕</button></header>
      <div class="modal-body">${body}</div>
      ${actions.length ? `<footer>${actions.map((a, i) => `<button class="btn ${a.cls || ''}" data-act="${i}">${a.label}</button>`).join('')}</footer>` : ''}
    </div>`;
    const close = () => { wrap.classList.remove('in'); setTimeout(() => wrap.remove(), 200); document.removeEventListener('keydown', onKey); };
    const onKey = e => { if (e.key === 'Escape') close(); };
    wrap.addEventListener('click', async e => {
      if (e.target === wrap || e.target.closest('[data-close]')) return close();
      const b = e.target.closest('[data-act]');
      if (b) { const a = actions[+b.dataset.act]; const r = a.onClick ? await a.onClick(wrap) : true; if (r !== false) close(); }
    });
    document.addEventListener('keydown', onKey);
    A.$('#modals').appendChild(wrap);
    requestAnimationFrame(() => wrap.classList.add('in'));
    onOpen && onOpen(wrap, close);
    const first = wrap.querySelector('input,select,textarea'); first && setTimeout(() => first.focus(), 60);
    return { el: wrap, close };
  };

  A.confirm = (text, okLabel = 'Delete') => new Promise(res => {
    let done = false;
    const m = A.modal({ title: 'Please confirm', body: `<p>${text}</p>`, actions: [
      { label: 'Cancel', cls: 'ghost', onClick: () => { done = true; res(false); } },
      { label: okLabel, cls: 'danger', onClick: () => { done = true; res(true); } },
    ] });
    const obs = new MutationObserver(() => { if (!document.body.contains(m.el)) { obs.disconnect(); if (!done) res(false); } });
    obs.observe(A.$('#modals'), { childList: true });
  });

  /* form field builders */
  A.field = (label, path, value, opts = {}) => {
    const id = 'f_' + path.replace(/\W/g, '_') + '_' + Math.random().toString(36).slice(2, 6);
    const attrs = `id="${id}" data-bind="${esc(path)}" ${opts.disabled ? 'disabled' : ''} ${opts.required ? 'required' : ''}`;
    let input;
    if (opts.options) {
      input = `<select ${attrs}>${opts.options.map(o => { const [v, l] = Array.isArray(o) ? o : [o, o]; return `<option value="${esc(v)}" ${String(v) === String(value) ? 'selected' : ''}>${esc(l)}</option>`; }).join('')}</select>`;
    } else if (opts.textarea) {
      input = `<textarea ${attrs} rows="${opts.rows || 2}" placeholder="${esc(opts.placeholder || '')}">${esc(value)}</textarea>`;
    } else {
      input = `<input ${attrs} type="${opts.type || 'text'}" value="${esc(value)}" placeholder="${esc(opts.placeholder || '')}" ${opts.step ? `step="${opts.step}"` : ''} ${opts.list ? `list="${opts.list}"` : ''}>`;
    }
    return `<label class="field ${opts.cls || ''}" for="${id}"><span>${esc(label)}</span>${input}</label>`;
  };

  // Two-way bind inputs with [data-bind] in `root` onto object `obj`.
  A.bind = (root, obj, onChange) => {
    const handler = e => {
      const el = e.target.closest('[data-bind]'); if (!el || !root.contains(el)) return;
      let v = el.value; if (el.type === 'number') v = el.value === '' ? '' : +el.value;
      A.setPath(obj, el.dataset.bind, v); A.save(); onChange && onChange(el.dataset.bind, v, el);
    };
    root.addEventListener('input', handler); root.addEventListener('change', handler);
  };

  A.statusBadge = st => `<span class="badge st-${A.STATUSES.indexOf(st)}">${A.STATUS_ICON[st] || ''} ${esc(st)}</span>`;
  A.empty = (icon, text, cta = '') => `<div class="empty"><div class="empty-ico">${icon}</div><p>${text}</p>${cta}</div>`;

  A.portOptions = sel => Object.entries(A.PORTS).map(([c, p]) => [c, `${p[0]} (${c})`]);
  A.currencyOptions = () => {
    const r = A.rates(); const pref = A.CURRENCIES; const extra = Object.keys(r).filter(c => !pref.includes(c)).sort();
    return [...pref, ...extra];
  };

  /* charts — Chart.js wrapper that cleans up old instances and follows the theme */
  const charts = new Map();
  A.chart = (canvas, cfg) => {
    if (!window.Chart) { canvas.replaceWith(Object.assign(document.createElement('p'), { className: 'muted', textContent: 'Charts need an internet connection (Chart.js).' })); return; }
    if (charts.get(canvas.id)) charts.get(canvas.id).destroy();
    const css = getComputedStyle(document.documentElement);
    Chart.defaults.color = css.getPropertyValue('--muted').trim();
    Chart.defaults.borderColor = css.getPropertyValue('--border').trim();
    Chart.defaults.font.family = css.getPropertyValue('--font').trim();
    const c = new Chart(canvas, cfg); charts.set(canvas.id, c); return c;
  };
  A.cssVar = n => getComputedStyle(document.documentElement).getPropertyValue(n).trim();
  A.palette = () => ['--c1', '--c2', '--c3', '--c4', '--c5', '--c6', '--c7', '--c8'].map(A.cssVar);

  A.tabs = (root, onSwitch) => {
    root.addEventListener('click', e => {
      const t = e.target.closest('[data-tab]'); if (!t) return;
      A.$$('[data-tab]', root).forEach(x => x.classList.toggle('active', x === t));
      onSwitch(t.dataset.tab);
    });
  };

  A.fileToDataURL = file => new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = rej; r.readAsDataURL(file); });
  A.loadImage = src => new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = src; });

  // Downscale an image to a JPEG data URL.
  A.compressImage = async (src, max = 1600, q = 0.82) => {
    const img = await A.loadImage(src);
    const s = Math.min(1, max / Math.max(img.width, img.height));
    const c = document.createElement('canvas'); c.width = Math.round(img.width * s); c.height = Math.round(img.height * s);
    c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
    return { url: c.toDataURL('image/jpeg', q), w: c.width, h: c.height };
  };
})(window.App);
