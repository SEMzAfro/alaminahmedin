/* CargoPilot — shell: router, login, navigation, theme, command palette, shortcuts */
(function (A) {
  'use strict';
  const { esc } = A;

  const NAV = [
    { r: 'dashboard', icon: '🏠', label: 'Dashboard', roles: ['owner', 'staff'] },
    { r: 'portal', icon: '🧳', label: 'My portal', roles: ['customer'] },
    { r: 'shipments', icon: '🚢', label: 'Shipments', roles: ['owner', 'staff', 'customer'] },
    { r: 'invoices', icon: '📄', label: 'Invoice reader', roles: ['owner', 'staff'] },
    { r: 'pnl', icon: '📈', label: 'Profit & Loss', roles: ['owner'] },
    { r: 'expenses', icon: '🧾', label: 'Expenses', roles: ['owner'] },
    { r: 'convert', icon: '💱', label: 'Convert', roles: ['owner', 'staff', 'customer'] },
    { r: 'imaging', icon: '📷', label: 'Imaging', roles: ['owner', 'staff'] },
    { r: 'users', icon: '👥', label: 'Users & settings', roles: ['owner'] },
  ];
  const ROUTE_ROLES = { shipment: ['owner', 'staff', 'customer'] };

  const home = () => A.can('customer') ? '#/portal' : '#/dashboard';

  A.route = () => {
    const raw = location.hash.slice(2) || '';
    const [path, qs] = raw.split('?');
    const [name, ...params] = path.split('/');
    const query = new URLSearchParams(qs || '');
    const view = A.views[name];
    const user = A.user();
    document.body.classList.toggle('public', !user);

    if (name === 'login' || (!user && !view?.public)) return renderLogin();
    if (!view) { location.replace(user ? home() : '#/login'); return; }
    if (!user) { // public page, no app chrome
      A.$('#app').innerHTML = '<main id="view" class="view public-view"></main>';
      document.title = `${view.title} · CargoPilot`; view.render(A.$('#view'), params, query); return;
    }
    if (!view.public) {
      const roles = NAV.find(n => n.r === name)?.roles || ROUTE_ROLES[name] || ['owner', 'staff'];
      if (!roles.includes(user.role)) { A.toast('That page is not available for your role', 'error'); location.replace(home()); return; }
    }
    renderShell();
    A.$$('.nav a').forEach(a => a.classList.toggle('active', a.dataset.r === name || (name === 'shipment' && a.dataset.r === 'shipments')));
    A.$('#page-title').textContent = view.title;
    document.title = `${view.title} · CargoPilot`;
    const main = A.$('#view'); main.innerHTML = ''; main.className = 'view view-' + name;
    try { view.render(main, params, query); } catch (e) { console.error(e); main.innerHTML = A.empty('💥', 'Something went wrong rendering this page: ' + esc(e.message)); }
    main.focus({ preventScroll: true }); window.scrollTo(0, 0);
    document.body.classList.remove('nav-open');
  };

  function renderShell() {
    if (A.$('#app .shell')) return A.refreshChrome();
    const u = A.user();
    A.$('#app').innerHTML = `<div class="shell">
      <aside class="sidebar">
        <a class="brand" href="${home()}"><span class="logo">⚓</span><span>Cargo<b>Pilot</b></span></a>
        <nav class="nav">${NAV.filter(n => n.roles.includes(u.role)).map(n => `<a href="#/${n.r}" data-r="${n.r}"><span>${n.icon}</span>${n.label}<em class="nav-badge" data-badge="${n.r}"></em></a>`).join('')}</nav>
        <div class="side-foot"><a href="#/track" target="_blank" rel="noopener">🌐 Public tracking page</a><button class="linkish" id="kbd-help">⌨️ Shortcuts</button></div>
      </aside>
      <div class="main">
        <header class="topbar">
          <button class="icon-btn only-mobile" id="burger" aria-label="Menu">☰</button>
          <h1 id="page-title"></h1>
          <button class="search-btn" id="cmd" aria-label="Command palette"><span>🔎 Search or jump to…</span><kbd>Ctrl K</kbd></button>
          <span class="base-cur" id="base-cur" title="Base currency"></span>
          <button class="icon-btn" id="theme" aria-label="Toggle dark mode">🌓</button>
          <div class="user-menu"><button class="avatar" id="me" aria-label="Account">${esc(A.initials(u.name))}</button>
            <div class="menu" id="menu" hidden><div class="menu-h"><b>${esc(u.name)}</b><small>${esc(u.company || '')} · ${esc(u.role)}</small></div><button id="logout">↩ Sign out</button></div></div>
        </header>
        <main id="view" class="view" tabindex="-1"></main>
      </div></div>`;
    A.$('#burger').onclick = () => document.body.classList.toggle('nav-open');
    A.$('#theme').onclick = toggleTheme;
    A.$('#cmd').onclick = palette;
    A.$('#kbd-help').onclick = shortcuts;
    A.$('#me').onclick = e => { e.stopPropagation(); A.$('#menu').hidden = !A.$('#menu').hidden; };
    document.addEventListener('click', () => { const m = A.$('#menu'); if (m) m.hidden = true; });
    A.$('#logout').onclick = A.logout;
    A.refreshChrome();
  }

  A.refreshChrome = () => {
    const bc = A.$('#base-cur'); if (bc) bc.textContent = A.base();
    const me = A.user(); if (!me) return;
    const unread = A.db.shipments.filter(s => me.role !== 'customer' || s.customerId === me.id).reduce((n, s) => n + (s.messages || []).filter(m => m.from !== me.id && !m.read && (me.role === 'customer' ? true : A.userById(m.from)?.role === 'customer')).length, 0);
    A.$$('[data-badge]').forEach(b => { const v = (b.dataset.badge === 'shipments' || b.dataset.badge === 'portal') && unread ? unread : ''; b.textContent = v; b.hidden = !v; });
  };

  function renderLogin() {
    document.body.classList.add('public');
    A.$('#app').innerHTML = `<div class="login">
      <div class="login-art" aria-hidden="true"><div class="waves"><i></i><i></i><i></i></div><div class="login-ship">🚢</div>
        <h2>Every box. Every port.<br>Every penny.</h2><p>Packing lists, bills of lading, invoice reading, profit &amp; loss and live tracking — in one place.</p></div>
      <form class="login-card card" id="lf">
        <div class="brand"><span class="logo">⚓</span><span>Cargo<b>Pilot</b></span></div>
        <h3>Sign in</h3>
        ${A.field('Username', 'u', '', { placeholder: 'owner' })}${A.field('Password', 'p', '', { type: 'password', placeholder: '••••••' })}
        <button class="btn primary block">Sign in</button>
        <div class="demo"><small>Try a demo account:</small>
          <div class="row"><button type="button" class="chip" data-demo="owner:owner123">👑 Owner</button><button type="button" class="chip" data-demo="staff:staff123">🧑‍💼 Staff</button><button type="button" class="chip" data-demo="customer:customer123">🧳 Customer</button></div></div>
        <a href="#/track" class="small">📦 Track a shipment without signing in →</a>
      </form></div>`;
    const f = A.$('#lf');
    const go = (u, p) => { const user = A.login(u, p); if (!user) { A.toast('Wrong username or password', 'error'); f.classList.add('shake'); setTimeout(() => f.classList.remove('shake'), 500); return; } A.log(`${user.name} signed in`, '🔐'); A.toast(`Welcome aboard, ${esc(user.name.split(' ')[0])}!`, 'ok'); A.$('#app').innerHTML = ''; location.hash = home(); A.route(); };
    f.onsubmit = e => { e.preventDefault(); go(A.$('[data-bind=u]', f).value, A.$('[data-bind=p]', f).value); };
    f.onclick = e => { const d = e.target.closest('[data-demo]'); if (d) { const [u, p] = d.dataset.demo.split(':'); A.$('[data-bind=u]', f).value = u; A.$('[data-bind=p]', f).value = p; go(u, p); } };
  }

  /* theme */
  const THEME = 'cargopilot.theme';
  const applyTheme = t => { if (t) document.documentElement.dataset.theme = t; else delete document.documentElement.dataset.theme; };
  function toggleTheme() {
    const cur = document.documentElement.dataset.theme || (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light');
    const next = cur === 'dark' ? 'light' : 'dark'; applyTheme(next); try { localStorage.setItem(THEME, next); } catch {}
    A.route();
  }
  try { applyTheme(localStorage.getItem(THEME)); } catch {}

  /* command palette */
  function palette() {
    if (!A.user() || A.$('.palette')) return;
    const u = A.user();
    const items = [
      ...NAV.filter(n => n.roles.includes(u.role)).map(n => ({ icon: n.icon, label: 'Go to ' + n.label, run: () => location.hash = '#/' + n.r })),
      ...(u.role !== 'customer' ? [{ icon: '＋', label: 'New shipment', run: () => location.hash = '#/shipments/new' }, { icon: '✨', label: 'Read a sample invoice', run: () => { location.hash = '#/invoices'; setTimeout(() => A.$('#sample')?.click(), 120); } }] : []),
      { icon: '🌓', label: 'Toggle dark mode', run: toggleTheme },
      { icon: '⚓', label: 'Captain mode (secret)', run: A.captainMode },
      { icon: '🔊', label: 'Read the latest shipment aloud', run: () => { const s = A.db.shipments.filter(s => u.role !== 'customer' || s.customerId === u.id).sort((a, b) => new Date(b.etd) - new Date(a.etd))[0]; s && A.speakShipment(s); } },
      ...A.db.shipments.filter(s => u.role !== 'customer' || s.customerId === u.id).map(s => ({ icon: A.STATUS_ICON[s.status], label: `${s.ref} — ${A.portShort(s.origin)} → ${A.portShort(s.destination)}`, hint: `${s.goods} ${s.containerNo} ${A.userById(s.customerId)?.company || ''}`, run: () => location.hash = '#/shipment/' + s.id })),
      { icon: '↩', label: 'Sign out', run: A.logout },
    ];
    const wrap = document.createElement('div'); wrap.className = 'modal-backdrop palette in';
    wrap.innerHTML = `<div class="modal palette-box" role="dialog" aria-label="Command palette"><input placeholder="Type a command, shipment ref, port, container…" aria-label="Search commands"><ul></ul></div>`;
    document.body.appendChild(wrap);
    const inp = A.$('input', wrap), ul = A.$('ul', wrap); let sel = 0, shown = [];
    const draw = () => {
      const q = inp.value.toLowerCase().trim();
      shown = items.filter(i => !q || q.split(/\s+/).every(w => (i.label + ' ' + (i.hint || '')).toLowerCase().includes(w))).slice(0, 9);
      sel = Math.min(sel, Math.max(0, shown.length - 1));
      ul.innerHTML = shown.map((i, n) => `<li class="${n === sel ? 'sel' : ''}" data-n="${n}"><span>${i.icon}</span>${esc(i.label)}</li>`).join('') || '<li class="muted">No matches</li>';
    };
    const close = () => wrap.remove();
    const run = n => { const i = shown[n]; close(); i && i.run(); };
    inp.oninput = () => { sel = 0; draw(); };
    inp.onkeydown = e => {
      if (e.key === 'ArrowDown') { sel = Math.min(shown.length - 1, sel + 1); draw(); e.preventDefault(); }
      else if (e.key === 'ArrowUp') { sel = Math.max(0, sel - 1); draw(); e.preventDefault(); }
      else if (e.key === 'Enter') run(sel); else if (e.key === 'Escape') close();
    };
    ul.onclick = e => { const li = e.target.closest('[data-n]'); if (li) run(+li.dataset.n); };
    wrap.onclick = e => { if (e.target === wrap) close(); };
    draw(); inp.focus();
  }

  function shortcuts() {
    A.modal({ title: 'Keyboard shortcuts', body: `<table class="table"><tbody>
      <tr><td><kbd>Ctrl</kbd> + <kbd>K</kbd></td><td>Command palette — jump anywhere</td></tr>
      <tr><td><kbd>g</kbd> then <kbd>d</kbd> / <kbd>s</kbd> / <kbd>i</kbd> / <kbd>p</kbd> / <kbd>c</kbd></td><td>Go to dashboard / shipments / invoices / P&amp;L / convert</td></tr>
      <tr><td><kbd>n</kbd></td><td>New shipment</td></tr><tr><td><kbd>?</kbd></td><td>This help</td></tr>
      <tr><td>↑ ↑ ↓ ↓ ← → ← → B A</td><td>🤫 Try it.</td></tr></tbody></table>` });
  }

  let gPressed = 0;
  document.addEventListener('keydown', e => {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); palette(); return; }
    if (e.target.matches('input,textarea,select,[contenteditable]') || e.ctrlKey || e.metaKey || e.altKey || !A.user()) return;
    if (e.key === '?') return shortcuts();
    if (e.key === 'g') { gPressed = Date.now(); return; }
    if (Date.now() - gPressed < 1000) { const m = { d: 'dashboard', s: 'shipments', i: 'invoices', p: 'pnl', e: 'expenses', c: 'convert', m: 'imaging', u: 'users' }[e.key]; gPressed = 0; if (m) location.hash = '#/' + m; return; }
    if (e.key === 'n' && !A.can('customer')) location.hash = '#/shipments/new';
  });

  window.addEventListener('hashchange', A.route);
  window.addEventListener('storage', e => { if (e.key === 'cargopilot.db.v1' && e.newValue) { try { A.db = JSON.parse(e.newValue); A.route(); } catch {} } });
  document.addEventListener('DOMContentLoaded', () => {
    A.route();
    // Refresh exchange rates quietly once a day when online.
    const at = A.db.settings.ratesAt; if (navigator.onLine && (!at || Date.now() - new Date(at) > 864e5)) A.fetchRates().then(() => A.refreshChrome()).catch(() => {});
  });
})(window.App);
