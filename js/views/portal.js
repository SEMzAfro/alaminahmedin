/* Customer portal, public tracking page, user management (owner portal) and settings */
(function (A) {
  'use strict';
  const { esc } = A;

  /* ---------- Customer portal ---------- */
  A.views.portal = {
    title: 'My portal',
    render(el) {
      const me = A.user();
      const mine = A.db.shipments.filter(s => s.customerId === me.id).sort((a, b) => new Date(b.etd) - new Date(a.etd));
      const active = mine.filter(s => s.status !== 'Delivered');
      const value = mine.reduce((a, s) => a + A.totals(s).value, 0);
      el.innerHTML = `
        <section class="hero card portal-hero">
          <div><h2>Welcome, ${esc(me.name.split(' ')[0])} 👋</h2><p>${esc(me.company)} · <b>${active.length}</b> shipment${active.length === 1 ? '' : 's'} on the move, ${mine.length - active.length} delivered.</p></div>
          <div class="hero-actions"><a class="btn ghost" href="#/convert">💱 Converter</a><button class="btn primary" id="req">＋ Request a booking</button></div>
        </section>
        <section class="kpis">
          <div class="kpi card"><span class="kpi-ico">🚢</span><div><small>Active</small><b>${active.length}</b></div></div>
          <div class="kpi card"><span class="kpi-ico">✅</span><div><small>Delivered</small><b>${mine.length - active.length}</b></div></div>
          <div class="kpi card"><span class="kpi-ico">📦</span><div><small>Packages shipped</small><b>${A.fmtNum(mine.reduce((a, s) => a + A.totals(s).pkgs, 0), 0)}</b></div></div>
          <div class="kpi card"><span class="kpi-ico">💎</span><div><small>Cargo value</small><b>${A.money(value, 'USD', 0)}</b></div></div>
        </section>
        ${active.length ? `<div class="card mt"><div class="card-h"><h3>🛰️ Your cargo right now</h3></div>${A.radar(active, { height: 280 })}</div>` : ''}
        <div class="ship-cards mt">${mine.map(s => { const p = A.progress(s); const unread = (s.messages || []).filter(m => m.from !== me.id && !m.read).length; return `
          <a class="ship-card card" href="#/shipment/${s.id}">
            <div class="row between"><b>${esc(s.ref)}</b>${A.statusBadge(s.status)}</div>
            <p class="route"><span>${esc(A.portShort(s.origin))}</span><i class="route-line"><em style="left:${p * 100}%">${s.mode === 'Air' ? '✈️' : '🚢'}</em></i><span>${esc(A.portShort(s.destination))}</span></p>
            <p class="muted small">${esc(s.goods)} · ${esc(s.vessel)} ${esc(s.voyage)}</p>
            <div class="row between small"><span>ETD ${A.fmtDate(s.etd)}</span><span>ETA <b>${A.fmtDate(s.eta)}</b></span></div>
            ${unread ? `<span class="pill">💬 ${unread} new</span>` : ''}
          </a>`; }).join('') || A.empty('📭', 'No shipments yet — request your first booking!')}</div>`;
      A.$('#req', el).onclick = () => requestBooking(me);
    },
  };

  function requestBooking(me) {
    A.modal({ title: 'Request a booking', body: `<div class="form-grid">
      ${A.field('From', 'origin', 'DJJIB', { options: A.portOptions() })}${A.field('To', 'destination', 'NLRTM', { options: A.portOptions() })}
      ${A.field('Mode', 'mode', 'Sea', { options: ['Sea', 'Air', 'Road'] })}${A.field('Equipment', 'containerType', '20GP', { options: Object.keys(A.CONTAINERS) })}
      ${A.field('Ready date', 'etd', A.isoDate(A.addDays(new Date(), 10)), { type: 'date' })}${A.field('Goods', 'goods', '', { placeholder: 'e.g. green coffee, 320 bags' })}
      ${A.field('Notes for our team', 'note', '', { textarea: true, cls: 'span-2' })}</div>`,
      actions: [{ label: 'Cancel', cls: 'ghost' }, { label: 'Send request', cls: 'primary', onClick: m => {
        const v = k => A.$(`[data-bind=${k}]`, m).value;
        const s = { id: A.uid('s'), ref: A.nextRef(), customerId: me.id, mode: v('mode'), status: 'Booked', origin: v('origin'), destination: v('destination'), vessel: 'TBA', voyage: '', containerType: v('containerType'), containerNo: '', sealNo: '', incoterm: 'FOB', etd: v('etd'), eta: A.isoDate(A.addDays(v('etd'), v('mode') === 'Air' ? 3 : 28)),
          shipper: { name: me.company, address: '' }, consignee: { name: '', address: '' }, notify: { name: 'Same as consignee', address: '' }, goods: v('goods'), marks: '', freightTerms: 'Prepaid', items: [], revenue: [], costs: [],
          events: [{ id: A.uid('e'), status: 'Booked', at: new Date().toISOString(), location: A.portShort(v('origin')), note: 'Requested via customer portal' }],
          messages: v('note') ? [{ id: A.uid('m'), from: me.id, text: v('note'), at: new Date().toISOString() }] : [], createdAt: new Date().toISOString() };
        A.db.shipments.push(s); A.log(`${me.company} requested booking ${s.ref}`, '🆕'); A.save(); A.toast(`Request ${s.ref} sent — our team will confirm shortly`, 'ok'); A.route();
      } }] });
  }

  /* ---------- Public tracking (no login) ---------- */
  A.views.track = {
    title: 'Track a shipment', public: true,
    render(el, [ref]) {
      ref = decodeURIComponent(ref || '');
      const s = ref && A.db.shipments.find(x => x.ref.toLowerCase() === ref.toLowerCase());
      el.innerHTML = `<div class="track-page">
        <div class="track-brand"><span class="logo">⚓</span><b>${esc(A.db.settings.company.name)}</b></div>
        <form class="track-search card" id="tf"><input name="r" placeholder="Enter tracking number, e.g. CP-${new Date().getFullYear()}-0001" value="${esc(ref)}" aria-label="Tracking number"><button class="btn primary">Track</button></form>
        ${!ref ? '' : !s ? A.empty('🔍', `No shipment found for <b>${esc(ref)}</b>. Check the number and try again.`) : `
          <div class="card"><div class="row between"><h2>${esc(s.ref)}</h2>${A.statusBadge(s.status)}</div>
            <p class="route big"><span>${esc(A.portName(s.origin))}</span><i class="route-line"><em style="left:${A.progress(s) * 100}%">${s.mode === 'Air' ? '✈️' : '🚢'}</em></i><span>${esc(A.portName(s.destination))}</span></p>
            <div class="row between small"><span>Departed ${A.fmtDate(s.etd)}</span><span>ETA <b>${A.fmtDate(s.eta)}</b></span></div></div>
          <div class="grid-2 mt"><div class="card">${A.radar([s], { height: 240 })}</div>
          <div class="card"><ol class="steps">${A.STATUSES.map((st, i) => { const idx = A.STATUSES.indexOf(s.status); const ev = [...s.events].reverse().find(e => e.status === st); return `<li class="${i < idx ? 'done' : i === idx ? 'now' : ''}"><span class="step-ico">${A.STATUS_ICON[st]}</span><div><b>${esc(st)}</b>${ev ? `<small>${A.fmtDate(ev.at)} · ${esc(ev.location)}${ev.note ? ' — ' + esc(ev.note) : ''}</small>` : ''}</div></li>`; }).join('')}</ol></div></div>`}
        <p class="center mt"><a href="#/login">Staff &amp; customer login →</a></p></div>`;
      A.$('#tf', el).onsubmit = e => { e.preventDefault(); const r = e.target.r.value.trim(); if (r) location.hash = '#/track/' + encodeURIComponent(r); };
    },
  };

  /* ---------- Owner portal: users & settings ---------- */
  A.views.users = {
    title: 'Users & settings',
    render(el) {
      const draw = () => {
        const c = A.db.settings.company;
        el.innerHTML = `
          <div class="card flush"><div class="card-h pad"><h3>👥 People with access</h3><button class="btn primary" id="add">＋ Add user</button></div>
          <div class="table-wrap"><table class="table"><thead><tr><th>Name</th><th>Username</th><th>Role</th><th>Company</th><th class="r">Shipments</th><th></th></tr></thead><tbody>
          ${A.db.users.map(u => `<tr><td><span class="avatar sm">${esc(initials(u.name))}</span> <b>${esc(u.name)}</b></td><td>${esc(u.username)}</td>
            <td><span class="badge role-${u.role}">${{ owner: '👑 Owner', staff: '🧑‍💼 Staff', customer: '🧳 Customer' }[u.role]}</span></td><td>${esc(u.company || '')}</td>
            <td class="r">${A.db.shipments.filter(s => s.customerId === u.id).length || ''}</td>
            <td class="r"><button class="btn ghost sm" data-pw="${u.id}">🔑 Password</button> ${u.id !== A.user().id ? `<button class="icon-btn" data-del="${u.id}" aria-label="Remove user">🗑</button>` : ''}</td></tr>`).join('')}</tbody></table></div></div>
          <div class="grid-2 top mt">
            <div class="card" id="co"><div class="card-h"><h3>🏢 Company on documents</h3></div>
              ${A.field('Company name', 'name', c.name)}${A.field('Address', 'address', c.address, { textarea: true })}${A.field('Phone', 'phone', c.phone)}${A.field('Email', 'email', c.email)}</div>
            <div class="card"><div class="card-h"><h3>💾 Data</h3></div>
              <p class="muted">Everything is stored in this browser. Make a backup before clearing browser data or moving to another computer.</p>
              <div class="row"><button class="btn" id="bk">⬇ Download backup</button><label class="btn ghost">⬆ Restore backup<input type="file" id="rs" accept="application/json" hidden></label></div>
              <div class="row mt"><button class="btn ghost" id="xall">⬇ Export everything to Excel</button></div>
              <hr><button class="btn ghost danger-text" id="reset">↺ Reset to demo data</button></div>
          </div>`;
        A.bind(A.$('#co', el), A.db.settings.company);
        A.$('#add', el).onclick = addUser;
        A.$('#bk', el).onclick = A.exportBackup;
        A.$('#rs', el).onchange = async e => { try { A.importBackup(await e.target.files[0].text()); A.toast('Backup restored', 'ok'); setTimeout(() => location.reload(), 600); } catch (err) { A.toast(err.message, 'error'); } };
        A.$('#reset', el).onclick = async () => { if (await A.confirm('Erase all data in this browser and reload the demo workspace?', 'Reset')) A.resetDemo(); };
        A.$('#xall', el).onclick = () => A.exportSheets(`cargopilot-all-${A.isoDate()}.xlsx`, {
          Shipments: A.db.shipments.map(A.shipRow),
          'Packing lines': A.db.shipments.flatMap(s => s.items.map(i => ({ Shipment: s.ref, Description: i.desc, HS: i.hs, Qty: i.qty, Type: i.pkg, 'L cm': i.l, 'W cm': i.w, 'H cm': i.h, 'Net kg/pkg': i.netKg, 'Gross kg/pkg': i.grossKg, 'Value/pkg USD': i.unitValue }))),
          Invoices: A.db.invoices.map(i => ({ Vendor: i.vendor, No: i.number, Date: i.date, Currency: i.currency, Total: i.total, Shipment: A.shipment(i.shipmentId)?.ref || '' })),
          Users: A.db.users.map(u => ({ Name: u.name, Username: u.username, Role: u.role, Company: u.company })),
        });
        el.onclick = async e => {
          const d = e.target.closest('[data-del]');
          if (d) { const u = A.userById(d.dataset.del); if (await A.confirm(`Remove <b>${esc(u.name)}</b>? Their shipments stay.`, 'Remove')) { A.db.users = A.db.users.filter(x => x !== u); A.log(`Removed user ${u.name}`, '👤'); A.save(); draw(); } }
          const p = e.target.closest('[data-pw]');
          if (p) { const u = A.userById(p.dataset.pw); A.modal({ title: `New password for ${u.name}`, body: A.field('New password', 'pw', '', { type: 'password' }), actions: [{ label: 'Cancel', cls: 'ghost' }, { label: 'Set password', cls: 'primary', onClick: m => { const v = A.$('[data-bind=pw]', m).value; if (v.length < 6) { A.toast('Use at least 6 characters', 'error'); return false; } u.pass = A.hash(v + ':' + u.id); A.save(); A.toast('Password updated', 'ok'); } }] }); }
        };
      };
      const addUser = () => A.modal({ title: 'Add a user', body: `<div class="form-grid">${A.field('Full name', 'name', '')}${A.field('Username', 'username', '')}${A.field('Password', 'password', '', { type: 'password' })}${A.field('Role', 'role', 'customer', { options: [['customer', 'Customer — sees own shipments'], ['staff', 'Staff — operations'], ['owner', 'Owner — everything']] })}${A.field('Company', 'company', '', { cls: 'span-2' })}</div>`,
        actions: [{ label: 'Cancel', cls: 'ghost' }, { label: 'Create user', cls: 'primary', onClick: m => {
          const v = k => A.$(`[data-bind=${k}]`, m).value.trim();
          if (!v('name') || !v('username') || v('password').length < 6) { A.toast('Name, username and a 6+ character password are required', 'error'); return false; }
          if (A.db.users.some(u => u.username.toLowerCase() === v('username').toLowerCase())) { A.toast('That username is taken', 'error'); return false; }
          A.db.users.push(A.makeUser({ name: v('name'), username: v('username'), role: v('role'), company: v('company') }, v('password')));
          A.log(`Added ${v('role')} ${v('name')}`, '👤'); A.save(); draw(); A.toast('User created', 'ok');
        } }] });
      draw();
    },
  };

  const initials = n => String(n).split(/\s+/).map(w => w[0]).slice(0, 2).join('').toUpperCase();
  A.initials = initials;
})(window.App);
