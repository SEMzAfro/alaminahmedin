/* Shipments list + shipment workspace (details, packing list, money, tracking, photos, docs, 3D load, messages) */
(function (A) {
  'use strict';
  const { esc } = A;

  A.views.shipments = {
    title: 'Shipments',
    render(el, params, query) {
      if (params[0] === 'new') return newShipment();
      const isCust = A.can('customer');
      let status = query.get('status') || '', q = '';
      el.innerHTML = `
        <div class="toolbar">
          <input type="search" id="sq" placeholder="Search ref, customer, goods, port, container…" aria-label="Search shipments">
          <select id="sst" aria-label="Filter by status"><option value="">All statuses</option>${A.STATUSES.map(s => `<option ${s === status ? 'selected' : ''}>${s}</option>`).join('')}</select>
          ${isCust ? '' : '<button class="btn ghost" id="sx">⬇ Export sheet</button><a class="btn primary" href="#/shipments/new">＋ New shipment</a>'}
        </div>
        <div class="card flush"><div class="table-wrap"><table class="table" id="stable"></table></div></div>`;
      const list = () => A.db.shipments.filter(s => !isCust || s.customerId === A.user().id)
        .filter(s => !status || s.status === status)
        .filter(s => !q || JSON.stringify([s.ref, s.goods, s.shipper, s.consignee, s.containerNo, A.portName(s.origin), A.portName(s.destination), A.userById(s.customerId)?.company]).toLowerCase().includes(q))
        .sort((a, b) => new Date(b.etd) - new Date(a.etd));
      const draw = () => {
        const rows = list();
        A.$('#stable', el).innerHTML = `<thead><tr><th>Ref</th><th>Customer</th><th>Route</th><th>Mode</th><th>Status</th><th>ETD → ETA</th><th class="r">Gross kg</th>${isCust ? '' : '<th class="r">Profit</th>'}</tr></thead>
          <tbody>${rows.map(s => { const t = A.totals(s); return `<tr data-go="#/shipment/${s.id}" tabindex="0">
            <td><b>${esc(s.ref)}</b><small class="block muted">${esc(s.goods)}</small></td><td>${esc(A.userById(s.customerId)?.company || '—')}</td>
            <td>${esc(A.portShort(s.origin))} → ${esc(A.portShort(s.destination))}</td><td>${s.mode === 'Air' ? '✈️' : s.mode === 'Road' ? '🚛' : '🚢'} ${esc(s.containerType)}</td>
            <td>${A.statusBadge(s.status)}<div class="mini-prog"><i style="width:${A.progress(s) * 100}%"></i></div></td><td>${A.fmtDate(s.etd)} → ${A.fmtDate(s.eta)}</td>
            <td class="r">${A.fmtNum(t.gross, 0)}</td>${isCust ? '' : `<td class="r ${t.profit < 0 ? 'neg' : 'pos'}">${A.money(t.profit, A.base(), 0)}</td>`}</tr>`; }).join('') ||
            `<tr><td colspan="8">${A.empty('🔍', 'No shipments match.')}</td></tr>`}</tbody>`;
      };
      draw();
      A.$('#sq', el).oninput = e => { q = e.target.value.toLowerCase(); draw(); };
      A.$('#sst', el).onchange = e => { status = e.target.value; draw(); };
      el.addEventListener('click', e => { const r = e.target.closest('[data-go]'); if (r) location.hash = r.dataset.go; });
      el.addEventListener('keydown', e => { const r = e.target.closest('[data-go]'); if (r && e.key === 'Enter') location.hash = r.dataset.go; });
      const sx = A.$('#sx', el); if (sx) sx.onclick = () => A.exportSheets(`shipments-${A.isoDate()}.xlsx`, { Shipments: list().map(shipRow) });
    },
  };

  const shipRow = s => { const t = A.totals(s); return { Ref: s.ref, Customer: A.userById(s.customerId)?.company || '', Status: s.status, Mode: s.mode, Equipment: s.containerType, Origin: A.portName(s.origin), Destination: A.portName(s.destination), ETD: s.etd, ETA: s.eta, Vessel: s.vessel, Voyage: s.voyage, Container: s.containerNo, Packages: t.pkgs, 'Gross kg': A.round(t.gross), CBM: A.round(t.cbm, 3), [`Revenue ${A.base()}`]: A.round(t.revenue), [`Cost ${A.base()}`]: A.round(t.cost), [`Profit ${A.base()}`]: A.round(t.profit), 'Margin %': A.round(t.margin, 1) }; };
  A.shipRow = shipRow;

  function newShipment() {
    const cust = A.customers()[0];
    const s = {
      id: A.uid('s'), ref: A.nextRef(), customerId: cust?.id || '', mode: 'Sea', status: 'Booked', origin: 'DJJIB', destination: 'NLRTM',
      vessel: '', voyage: '', containerType: '40HC', containerNo: '', sealNo: '', incoterm: 'FOB', etd: A.isoDate(A.addDays(new Date(), 7)), eta: A.isoDate(A.addDays(new Date(), 35)),
      shipper: { name: cust?.company || '', address: '' }, consignee: { name: '', address: '' }, notify: { name: 'Same as consignee', address: '' },
      goods: '', marks: '', freightTerms: 'Prepaid', items: [{ desc: '', hs: '', qty: 1, pkg: 'Cartons', netKg: 0, grossKg: 0, l: 60, w: 40, h: 40, unitValue: 0 }],
      revenue: [{ label: 'Ocean freight', amount: 0, currency: 'USD' }], costs: [{ label: 'Carrier freight', amount: 0, currency: 'USD' }],
      events: [{ id: A.uid('e'), status: 'Booked', at: new Date().toISOString(), location: A.portShort('DJJIB'), note: 'Booking created' }], messages: [], createdAt: new Date().toISOString(),
    };
    A.db.shipments.push(s); A.log(`Created shipment ${s.ref}`, '📝'); A.saveNow();
    location.replace('#/shipment/' + s.id);
  }

  /* ================= Shipment workspace ================= */
  A.views.shipment = {
    title: 'Shipment',
    render(el, [id], query) {
      const s = A.shipment(id);
      if (!s || (A.can('customer') && s.customerId !== A.user().id)) { el.innerHTML = A.empty('🧭', 'Shipment not found.', '<a class="btn" href="#/shipments">Back to shipments</a>'); return; }
      const cust = A.can('customer');
      const tabs = cust ? ['overview', 'tracking', 'documents', 'photos', 'messages'] : ['overview', 'packing', 'money', 'tracking', 'load3d', 'photos', 'documents', 'messages'];
      const names = { overview: '🧾 Details', packing: '📦 Packing list', money: '💰 Money', tracking: '🛰️ Tracking', load3d: '🧊 3D load', photos: '📷 Photos', documents: '📑 Documents', messages: '💬 Messages' };
      let tab = query.get('tab') && tabs.includes(query.get('tab')) ? query.get('tab') : 'overview';
      el.innerHTML = `
        <div class="ship-head card">
          <div><a href="#/${cust ? 'portal' : 'shipments'}" class="small">← ${cust ? 'My portal' : 'Shipments'}</a>
            <h2>${esc(s.ref)} <span id="hdr-badge">${A.statusBadge(s.status)}</span></h2>
            <p class="muted">${esc(A.portName(s.origin))} → ${esc(A.portName(s.destination))} · ${esc(s.mode)} · ${esc(A.userById(s.customerId)?.company || '')}</p>
            <div class="prog"><i style="width:${A.progress(s) * 100}%"></i><span class="prog-ship" style="left:${A.progress(s) * 100}%">${s.mode === 'Air' ? '✈️' : '🚢'}</span></div></div>
          <div class="hero-actions">
            <button class="btn ghost" id="say">🔊 Read status</button>
            ${cust ? '' : `<button class="btn ghost" id="dup">⧉ Duplicate</button><button class="btn ghost danger-text" id="del">🗑 Delete</button>`}
          </div>
        </div>
        <nav class="tabs" role="tablist">${tabs.map(t => `<button role="tab" data-tab="${t}" class="${t === tab ? 'active' : ''}">${names[t]}</button>`).join('')}</nav>
        <div id="tabbody"></div>`;
      const show = t => {
        tab = t; history.replaceState(null, '', `#/shipment/${s.id}?tab=${t}`);
        const old = A.$('#tabbody', el), body = old.cloneNode(false); old.replaceWith(body); // fresh node = no stale listeners
        TABS[t](body, s, cust);
      };
      A.tabs(A.$('.tabs', el), show); show(tab);
      A.$('#say', el).onclick = () => A.speakShipment(s);
      if (!cust) {
        A.$('#del', el).onclick = async () => { if (await A.confirm(`Delete shipment <b>${esc(s.ref)}</b>? This cannot be undone.`)) { A.db.shipments = A.db.shipments.filter(x => x !== s); A.log(`Deleted shipment ${s.ref}`, '🗑'); A.save(); location.hash = '#/shipments'; } };
        A.$('#dup', el).onclick = () => { const c = JSON.parse(JSON.stringify(s)); Object.assign(c, { id: A.uid('s'), ref: A.nextRef(), status: 'Booked', containerNo: '', sealNo: '', events: [{ id: A.uid('e'), status: 'Booked', at: new Date().toISOString(), location: A.portShort(s.origin), note: 'Duplicated from ' + s.ref }], messages: [], createdAt: new Date().toISOString() }); A.db.shipments.push(c); A.log(`Duplicated ${s.ref} → ${c.ref}`, '⧉'); A.saveNow(); location.hash = '#/shipment/' + c.id; A.toast(`Created ${c.ref}`, 'ok'); };
      }
    },
  };

  const TABS = {
    overview(el, s, ro) {
      const f = (l, p, o = {}) => A.field(l, p, A.getPath(s, p), { ...o, disabled: ro });
      el.innerHTML = `<div class="card"><div class="form-grid">
        ${f('Customer', 'customerId', { options: A.customers().map(c => [c.id, `${c.company} (${c.name})`]) })}
        ${f('Mode', 'mode', { options: ['Sea', 'Air', 'Road'] })}
        ${f('Equipment', 'containerType', { options: Object.entries(A.CONTAINERS).map(([k, v]) => [k, `${k} — ${v.label}`]) })}
        ${f('Incoterm', 'incoterm', { options: A.INCOTERMS })}
        ${f('Origin', 'origin', { options: A.portOptions() })}${f('Destination', 'destination', { options: A.portOptions() })}
        ${f('ETD', 'etd', { type: 'date' })}${f('ETA', 'eta', { type: 'date' })}
        ${f('Vessel / flight', 'vessel')}${f('Voyage / AWB', 'voyage')}${f('Container no.', 'containerNo', { placeholder: 'ABCU 123456-7' })}${f('Seal no.', 'sealNo')}
        ${f('Goods (summary)', 'goods', { cls: 'span-2' })}${f('Freight terms', 'freightTerms', { options: ['Prepaid', 'Collect'] })}${f('Marks & numbers', 'marks')}
      </div>
      <div class="form-grid three mt">
        <fieldset><legend>Shipper</legend>${f('Name', 'shipper.name')}${f('Address', 'shipper.address', { textarea: true })}</fieldset>
        <fieldset><legend>Consignee</legend>${f('Name', 'consignee.name')}${f('Address', 'consignee.address', { textarea: true })}</fieldset>
        <fieldset><legend>Notify party</legend>${f('Name', 'notify.name')}${f('Address', 'notify.address', { textarea: true })}</fieldset>
      </div>${ro ? '' : '<p class="muted small mt">✓ Changes save automatically.</p>'}</div>`;
      if (!ro) A.bind(el, s, path => { if (path === 'containerNo') checkContainer(el, s.containerNo); });
      checkContainer(el, s.containerNo);
    },

    packing(el, s) {
      let draw = () => {
        el.innerHTML = `<div class="card flush"><div class="table-wrap"><table class="table edit" id="items">
          <thead><tr><th>Mark</th><th>Description</th><th>HS code</th><th class="r">Qty</th><th>Type</th><th class="r">L cm</th><th class="r">W cm</th><th class="r">H cm</th><th class="r">Net kg/pkg</th><th class="r">Gross kg/pkg</th><th class="r">Value/pkg USD</th><th></th></tr></thead>
          <tbody>${s.items.map((i, n) => `<tr data-i="${n}">
            <td><input data-k="mark" value="${esc(i.mark || '')}" class="w-xs" placeholder="—" aria-label="Shipping mark" list="marklist"></td>
            <td><input data-k="desc" value="${esc(i.desc)}" placeholder="Description" aria-label="Description"></td><td><input data-k="hs" value="${esc(i.hs)}" class="w-s" aria-label="HS code"></td>
            ${['qty'].map(k => `<td><input data-k="${k}" type="number" min="0" value="${esc(i[k])}" class="w-s r" aria-label="${k}"></td>`).join('')}
            <td><select data-k="pkg" aria-label="Package type">${A.PKG_TYPES.map(p => `<option ${p === i.pkg ? 'selected' : ''}>${p}</option>`).join('')}</select></td>
            ${['l', 'w', 'h', 'netKg', 'grossKg', 'unitValue'].map(k => `<td><input data-k="${k}" type="number" min="0" step="any" value="${esc(i[k])}" class="w-s r" aria-label="${k}"></td>`).join('')}
            <td><button class="icon-btn" data-rm="${n}" aria-label="Remove line">✕</button></td></tr>`).join('')}</tbody>
          <tfoot><tr><td colspan="12"><button class="btn ghost sm" id="add">＋ Add line</button> <button class="btn ghost sm" id="paste">📋 Paste from Excel</button> <button class="btn ghost sm" id="split">🏷️ Split across marks…</button></td></tr></tfoot>
          </table></div></div><datalist id="marklist">${A.marksOf(s).map(m => `<option value="${esc(m)}">`).join('')}</datalist>
          <div class="kpis mt" id="pl-sum"></div>
          <div class="row mt"><button class="btn" data-doc="packing">📄 Open packing list</button>${A.marksOf(s).length > 1 ? `<a class="btn ghost" href="#/shipment/${s.id}?tab=documents">🏷️ Packing list per mark (${A.marksOf(s).length})</a>` : ''}<a class="btn ghost" href="#/shipment/${s.id}?tab=load3d">🧊 See it in 3D</a></div>`;
      };
      const sum = () => {
        const t = A.totals(s);
        A.$('#pl-sum', el).innerHTML = [['Packages', A.fmtNum(t.pkgs, 0)], ['Volume', A.fmtNum(t.cbm, 3) + ' m³'], ['Net / gross', `${A.fmtNum(t.net, 0)} / ${A.fmtNum(t.gross, 0)} kg`], [s.mode === 'Air' ? 'Chargeable wt' : 'Freight tons (W/M)', A.fmtNum(t.chargeable, 2) + (s.mode === 'Air' ? ' kg' : ' t')], ['Goods value', A.money(t.value, 'USD', 0)]].map(([a, b]) => `<div class="kpi card"><div><small>${a}</small><b>${b}</b></div></div>`).join('');
      };
      const _draw = draw; draw = () => { _draw(); sum(); };
      draw();
      el.oninput = el.onchange = e => { const tr = e.target.closest('[data-i]'); if (!tr) return; const k = e.target.dataset.k; s.items[+tr.dataset.i][k] = e.target.type === 'number' ? +e.target.value : e.target.value; A.save(); sum(); };
      el.onclick = e => {
        if (e.target.id === 'add') { s.items.push({ desc: '', hs: '', qty: 1, pkg: 'Cartons', netKg: 0, grossKg: 0, l: 60, w: 40, h: 40, unitValue: 0 }); A.save(); draw(); A.$$('[data-k=desc]', el).pop().focus(); }
        const rm = e.target.closest('[data-rm]'); if (rm) { s.items.splice(+rm.dataset.rm, 1); A.save(); draw(); }
        const d = e.target.closest('[data-doc]'); if (d) A.showDoc(s, d.dataset.doc);
        if (e.target.id === 'paste') pasteDialog(s, draw);
        if (e.target.id === 'split') splitDialog(s, draw);
      };
    },

    money(el, s) {
      const base = A.base(); s.payments ??= [];
      const SVC = ["Freight Dubai → Massawa (20')", 'Loading & handling', 'Collection from shops', 'Documentation & customs', 'Purchasing commission', 'Storage'];
      const DIR = ['Shipping line freight', 'Trucking to port', 'Loading labour', 'Packing materials', 'Export docs / customs', 'Port & THC'];
      const draw = () => {
        const goods = A.goodsFor(s); const cur = s.billCurrency || base;
        const block = (key, title, hint, chips) => `<div class="card"><div class="card-h"><h3>${title}</h3><button class="btn ghost sm" data-add="${key}">＋ Add</button></div><p class="muted small">${hint}</p>
          ${chips ? `<div class="row chips">${chips.map(c => `<button class="chip" data-chip="${key}" data-label="${esc(c)}">＋ ${esc(c)}</button>`).join('')}</div>` : ''}
          <div class="table-wrap"><table class="table edit"><tbody>${s[key].map((r, n) => `<tr data-k="${key}" data-i="${n}"><td><input class="w-l" data-f="${key === 'payments' ? 'note' : 'label'}" value="${esc(key === 'payments' ? r.note || '' : r.label)}" aria-label="Label" ${key === 'payments' ? 'placeholder="e.g. cash advance"' : ''}></td>
          ${key === 'payments' ? `<td><input data-f="date" type="date" value="${esc(r.date || '')}" aria-label="Date"></td>` : ''}
          <td><input data-f="amount" type="number" step="any" value="${esc(r.amount)}" class="w-m r" aria-label="Amount"></td>
          <td><select data-f="currency" aria-label="Currency">${A.currencyOptions().map(c => `<option ${c === r.currency ? 'selected' : ''}>${c}</option>`).join('')}</select></td>
          <td class="r muted small">${r.currency !== base ? '≈ ' + A.money(A.convert(r.amount, r.currency), base) : ''}${r.invoiceId ? ' 📄' : ''}</td>
          <td><button class="icon-btn" data-rm aria-label="Remove">✕</button></td></tr>`).join('') || `<tr><td class="muted small">Nothing yet</td></tr>`}</tbody></table></div></div>`;
        el.innerHTML = `<div class="kpis" id="m-kpi"></div>
          <div class="card mt"><div class="card-h"><h3>🛍️ Goods bought for the client <small class="muted">— passed through at cost, not your profit</small></h3><a class="btn ghost sm" href="#/invoices">📄 Invoice reader</a></div>
            ${goods.length ? `<div class="table-wrap"><table class="table"><thead><tr><th>Date</th><th>Supplier</th><th>Invoice</th><th class="r">Lines</th><th class="r">Amount</th><th class="r">${esc(cur)}</th></tr></thead><tbody>
            ${goods.map(i => `<tr><td>${A.fmtDate(i.date)}</td><td>${esc(i.vendor)}</td><td>${esc(i.number)}</td><td class="r">${i.lines.length}</td><td class="r">${A.money(i.total, i.currency)}</td><td class="r">${A.money(A.convert(i.total, i.currency, cur), cur)}</td></tr>`).join('')}</tbody>
            <tfoot><tr><td colspan="4">${goods.length} supplier invoices</td><td></td><td class="r">${A.money(goods.reduce((a, i) => a + A.convert(i.total, i.currency, cur), 0), cur)}</td></tr></tfoot></table></div>`
            : `<p class="muted">No supplier invoices linked yet. In the Invoice reader, set <b>Link to shipment</b> to ${esc(s.ref)}, or import a consignment file.</p>`}</div>
          <div class="grid-2 mt">${block('revenue', '💵 Your services (billed to client)', 'What you charge: freight, handling, collection, commission…', SVC)}${block('costs', '🧾 Direct costs (you pay)', 'What this container costs you: shipping line, trucking, labour…', DIR)}</div>
          <div class="grid-2 mt">${block('payments', '💳 Payments received from client', 'Advances and payments — the bill shows the balance due.')}
            <div class="card"><div class="card-h"><h3>📑 Client bill</h3></div><p class="muted small">One document for the owner: every supplier invoice + your services − payments = balance due. The packing lists per mark can go in the same PDF.</p>
              <label class="field"><span>Bill currency</span><select id="billcur">${A.currencyOptions().map(c => `<option ${c === cur ? 'selected' : ''}>${c}</option>`).join('')}</select></label>
              <div class="row"><button class="btn primary" data-doc="bill">📑 Open client bill</button><button class="btn ghost" id="pack">🖨 Bill + all packing lists</button></div></div></div>
          <p class="muted small mt">Profit = services − direct costs. Overheads (rent, staff…) are shared across containers in <a href="#/pnl">Profit &amp; Loss</a>.</p>`;
        kpis();
      };
      const kpis = () => {
        const t = A.totals(s); const oh = A.overheadShare(s); const cur = s.billCurrency || base;
        const goods = A.goodsFor(s).reduce((a, i) => a + A.convert(i.total, i.currency, cur), 0);
        const svc = s.revenue.reduce((a, r) => a + A.convert(r.amount, r.currency, cur), 0), paid = s.payments.reduce((a, r) => a + A.convert(r.amount, r.currency, cur), 0);
        A.$('#m-kpi', el).innerHTML = [['Client owes (total)', A.money(goods + svc, cur, 0), `goods ${A.money(goods, cur, 0)} + services ${A.money(svc, cur, 0)}`], ['Balance due', A.money(goods + svc - paid, cur, 0), paid ? `after ${A.money(paid, cur, 0)} paid` : 'nothing paid yet', goods + svc - paid > 0.5 ? 'down' : 'up'], ['Gross profit', A.money(t.profit, base, 0), `services − direct costs · ${A.fmtNum(t.margin, 1)}%`, t.profit >= 0 ? 'up' : 'down'], ['Net after overheads', A.money(t.profit - oh, base, 0), `overhead share ${A.money(oh, base, 0)}`, t.profit - oh >= 0 ? 'up' : 'down']]
          .map(([a, b, c, d]) => `<div class="kpi card"><div><small>${a}</small><b class="${d || ''}">${b}</b><span>${c}</span></div></div>`).join('');
      };
      draw();
      el.oninput = el.onchange = e => {
        if (e.target.id === 'billcur') { s.billCurrency = e.target.value; A.save(); return draw(); }
        const tr = e.target.closest('[data-i]'); if (!tr) return; const r = s[tr.dataset.k][+tr.dataset.i]; const f = e.target.dataset.f; r[f] = f === 'amount' ? +e.target.value : e.target.value; A.save(); kpis(); if (e.type === 'change' && e.target.tagName === 'SELECT') draw();
      };
      el.onclick = e => {
        const cur = s.billCurrency || base;
        const a = e.target.closest('[data-add]'); if (a) { s[a.dataset.add].push(a.dataset.add === 'payments' ? { note: '', date: A.isoDate(), amount: 0, currency: cur } : { label: '', amount: 0, currency: cur }); A.save(); draw(); }
        const c = e.target.closest('[data-chip]'); if (c) {
          const label = c.dataset.label;
          if (/commission/i.test(label)) {
            const goods = A.goodsFor(s).reduce((x, i) => x + A.convert(i.total, i.currency, cur), 0);
            const pct = parseFloat(prompt(`Commission % on client goods (${A.money(goods, cur, 0)})`, '5')); if (!(pct > 0)) return;
            s.revenue.push({ label: `Purchasing commission ${pct}%`, amount: A.round(goods * pct / 100), currency: cur });
          } else s[c.dataset.chip].push({ label, amount: 0, currency: cur });
          A.save(); draw(); const ins = A.$$(`[data-k="${c.dataset.chip}"] [data-f=amount]`, el); ins.at(-1)?.focus(); ins.at(-1)?.select();
        }
        if (e.target.closest('[data-rm]')) { const tr = e.target.closest('[data-i]'); s[tr.dataset.k].splice(+tr.dataset.i, 1); A.save(); draw(); }
        const d = e.target.closest('[data-doc]'); if (d) A.showDoc(s, d.dataset.doc);
        if (e.target.id === 'pack') A.printClientPack(s);
      };
    },

    tracking(el, s, ro) {
      const idx = A.STATUSES.indexOf(s.status);
      el.innerHTML = `<div class="grid-2">
        <div class="card"><div class="card-h"><h3>Journey</h3>${ro ? '' : '<span class="muted small">click a step to update status</span>'}</div>
          <ol class="steps">${A.STATUSES.map((st, i) => { const ev = [...s.events].reverse().find(e => e.status === st); return `<li class="${i < idx ? 'done' : i === idx ? 'now' : ''}" ${ro ? '' : `data-st="${esc(st)}" tabindex="0" role="button"`}>
            <span class="step-ico">${A.STATUS_ICON[st]}</span><div><b>${esc(st)}</b>${ev ? `<small>${A.fmtDate(ev.at)} · ${esc(ev.location || '')}${ev.note ? ' — ' + esc(ev.note) : ''}</small>` : ''}</div></li>`; }).join('')}</ol></div>
        <div class="card"><div class="card-h"><h3>🛰️ Where is it?</h3><span class="muted small">${Math.round(A.progress(s) * 100)}% of voyage</span></div>${A.radar([s], { height: 260 })}
          <div class="row mt"><button class="btn ghost" id="share">🔗 Copy public tracking link</button></div>
          <h4 class="mt">Event log</h4><ul class="feed">${[...s.events].reverse().map(e => `<li><span class="feed-ico">${A.STATUS_ICON[e.status] || '•'}</span><div>${esc(e.status)} — ${esc(e.location)}${e.note ? `<br><span class="muted">${esc(e.note)}</span>` : ''}<small>${new Date(e.at).toLocaleString()}</small></div></li>`).join('')}</ul></div></div>`;
      A.$('#share', el).onclick = () => { navigator.clipboard?.writeText(A.trackUrl(s)).then(() => A.toast('Tracking link copied', 'ok'), () => A.toast(A.trackUrl(s))); };
      if (ro) return;
      el.onclick = e => {
        const li = e.target.closest('[data-st]'); if (!li) return;
        const st = li.dataset.st;
        A.modal({ title: `Update status → ${st}`, body: `<div class="form-grid">${A.field('Location', 'location', st === 'Booked' || A.STATUSES.indexOf(st) < 4 ? A.portShort(s.origin) : A.portShort(s.destination))}${A.field('Date & time', 'at', new Date(Date.now() - new Date().getTimezoneOffset() * 6e4).toISOString().slice(0, 16), { type: 'datetime-local' })}${A.field('Note (customer can see it)', 'note', '', { textarea: true, cls: 'span-2' })}</div>`,
          actions: [{ label: 'Cancel', cls: 'ghost' }, { label: 'Save update', cls: 'primary', onClick: m => {
            const v = k => A.$(`[data-bind=${k}]`, m).value;
            s.status = st; s.events.push({ id: A.uid('e'), status: st, at: new Date(v('at')).toISOString(), location: v('location'), note: v('note') });
            A.log(`${s.ref} → ${st}`, A.STATUS_ICON[st]); A.save();
            if (st === 'Delivered') { A.confetti(); A.horn(); A.toast(`${s.ref} delivered! 🎉`, 'fun'); }
            TABS.tracking(el, s, ro); A.$('#hdr-badge').innerHTML = A.statusBadge(st);
          } }] });
      };
    },

    load3d(el, s) {
      el.innerHTML = `<div class="card"><div class="card-h"><h3>🧊 Container load planner</h3>
        <select id="ct" aria-label="Equipment">${Object.entries(A.CONTAINERS).map(([k, v]) => `<option value="${k}" ${k === s.containerType ? 'selected' : ''}>${k} — ${v.label}</option>`).join('')}</select></div>
        <div id="c3d"></div><div id="wt" class="mt"></div></div>`;
      const draw = () => {
        const ct = A.$('#ct', el).value; const r = A.container3D(A.$('#c3d', el), s.items, ct); const t = A.totals(s);
        const over = t.gross > r.C.kg;
        A.$('#wt', el).innerHTML = `<p class="${over ? 'warn' : 'muted'}">⚖️ Cargo weight ${A.fmtNum(t.gross, 0)} kg of ${A.fmtNum(r.C.kg, 0)} kg max payload (${A.fmtNum(t.gross / r.C.kg * 100, 1)}%).${over ? ' Overweight — split the load or choose bigger equipment.' : ''}
          ${r.skipped ? (fits => ` <b>Tip:</b> ${fits.length ? `${fits.join(' or ')} fits everything.` : 'split this across more than one container.'}`)(Object.keys(A.CONTAINERS).filter(k => k !== ct && k !== 'AIR' && A.packContainer(s.items, k).skipped === 0).slice(0, 2)) : ''}</p>`;
      };
      A.$('#ct', el).onchange = draw; draw();
    },

    photos(el, s, ro) { A.photoGallery(el, { shipmentId: s.id, allowAdd: !ro }); },

    documents(el, s) {
      const marks = A.marksOf(s);
      el.innerHTML = `<div class="doc-cards">${Object.entries(A.DOCS).map(([k, [name]]) => `<button class="doc-card card" data-doc="${k}"><span>${{ packing: '📦', bl: '📜', ci: '🧾', bill: '📑' }[k]}</span><b>${name}</b><small>${k === 'bl' && s.mode === 'Air' ? 'House air waybill' : k === 'bill' ? 'All invoices + services for the owner' : marks.length > 1 && k === 'packing' ? 'All marks together' : 'Preview · print · PDF'}</small></button>`).join('')}</div>
        ${marks.length > 1 ? `<div class="card mt"><div class="card-h"><h3>🏷️ Packing list per shipping mark</h3><div class="row"><button class="btn ghost sm" id="print-marks">🖨 Packing lists only</button><button class="btn primary sm" id="print-pack">📑 Client pack: bill + ${marks.length} packing lists</button></div></div>
          <div class="mark-grid">${marks.map(m => { const it = s.items.filter(i => (i.mark || '') === m); return `<button class="mark-card" data-mark="${esc(m)}"><b>${esc(m)}</b><small>${it.length} lines · ${A.fmtNum(it.reduce((a, i) => a + (+i.qty || 0), 0), 0)} pcs</small></button>`; }).join('')}
          ${s.items.some(i => !i.mark) ? `<button class="mark-card warn" data-mark=""><b>No mark</b><small>${s.items.filter(i => !i.mark).length} lines to assign</small></button>` : ''}</div></div>` : ''}
        <div class="card mt"><h3>Track this shipment</h3><div class="share-qr">${A.qrSvg(A.trackUrl(s), 4)}<div><p>Every document carries this QR code. Scanning it opens the public tracking page for <b>${esc(s.ref)}</b>.</p><code class="small">${esc(A.trackUrl(s))}</code><p class="muted small">Note: data lives in this browser, so the public page shows live data on devices that share this workspace (see README to connect a server).</p></div></div></div>`;
      const pp = A.$('#print-pack', el); if (pp) pp.onclick = () => A.printClientPack(s);
      const pm = A.$('#print-marks', el); if (pm) pm.onclick = () => A.printHTML(marks.map(m => A.docPackingList(s, m)).join('<div class="page-break"></div>'));
      el.addEventListener('click', e => { const m = e.target.closest('[data-mark]'); if (m) A.showDoc(s, 'packing', m.dataset.mark); });
      el.onclick = e => { const d = e.target.closest('[data-doc]'); if (d) A.showDoc(s, d.dataset.doc); };
    },

    messages(el, s) {
      const me = A.user();
      (s.messages || []).forEach(m => { if (m.from !== me.id) m.read = true; }); A.save();
      const draw = () => {
        el.innerHTML = `<div class="card chat"><div class="chat-list">${(s.messages || []).map(m => { const u = A.userById(m.from); return `<div class="msg ${m.from === me.id ? 'me' : ''}"><b>${esc(u?.name || 'Unknown')} <small>${esc(u?.role || '')}</small></b><p>${esc(m.text)}</p><small>${new Date(m.at).toLocaleString()}</small></div>`; }).join('') || A.empty('💬', 'No messages yet. Say hello!')}</div>
          <form class="chat-form"><input name="t" placeholder="Write a message…" autocomplete="off" aria-label="Message"><button class="btn primary">Send</button></form></div>`;
        const list = A.$('.chat-list', el); list.scrollTop = list.scrollHeight;
        A.$('form', el).onsubmit = e => { e.preventDefault(); const t = e.target.t.value.trim(); if (!t) return; s.messages.push({ id: A.uid('m'), from: me.id, text: t, at: new Date().toISOString() }); A.log(`Message on ${s.ref}`, '💬'); A.save(); draw(); A.$('input', el).focus(); };
      };
      draw();
    },
  };

  // ISO 6346 container number check digit
  A.checkContainerNo = raw => {
    const c = String(raw || '').toUpperCase().replace(/[^A-Z0-9]/g, ''); if (!/^[A-Z]{4}\d{7}$/.test(c)) return null;
    const val = ch => { if (/\d/.test(ch)) return +ch; let v = ch.charCodeAt(0) - 55; return v + Math.floor((v - 1) / 10); };
    const sum = [...c.slice(0, 10)].reduce((a, ch, i) => a + val(ch) * 2 ** i, 0);
    return (sum % 11) % 10 === +c[10];
  };
  function checkContainer(el, v) {
    const inp = A.$('[data-bind=containerNo]', el); if (!inp) return;
    const ok = A.checkContainerNo(v); inp.classList.toggle('valid', ok === true); inp.classList.toggle('invalid', ok === false);
    inp.title = ok === true ? 'Valid ISO 6346 check digit ✓' : ok === false ? 'Check digit does not match — please verify' : '';
  }

  A.marksOf = s => [...new Set((s.items || []).map(i => (i.mark || '').trim()).filter(Boolean))].sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));

  // Split every unmarked line evenly across a list of marks (e.g. AH1–AH8). Lines that don't divide evenly stay unmarked.
  function splitDialog(s, done) {
    const guess = A.marksOf(s).length ? A.marksOf(s).join(', ') : (s.marks || '').match(/[A-Z]+\d+/g)?.length ? s.marks : 'AH1-AH8';
    A.modal({ title: 'Split lines across shipping marks', body: `<p class="muted small">Every line <b>without a mark</b> whose quantity divides evenly is split into one line per mark. Others stay unmarked so you can decide.</p>${A.field('Marks (e.g. AH1-AH8 or A, B, C)', 'marks', guess)}`,
      actions: [{ label: 'Cancel', cls: 'ghost' }, { label: 'Split', cls: 'primary', onClick: m => {
        const marks = A.expandMarks(A.$('[data-bind=marks]', m).value); if (marks.length < 2) { A.toast('Give at least two marks', 'error'); return false; }
        let split = 0, kept = 0; const out = [];
        s.items.forEach(i => { if (i.mark) return out.push(i); if ((+i.qty || 0) % marks.length === 0 && i.qty) { marks.forEach(mk => out.push({ ...i, qty: i.qty / marks.length, mark: mk })); split++; } else { out.push(i); kept++; } });
        s.items = out; A.save(); done(); A.toast(`Split ${split} line(s) across ${marks.length} marks${kept ? ` · ${kept} left unmarked to decide` : ''}`, 'ok');
      } }] });
  }
  A.expandMarks = txt => String(txt).split(/[,;\s]+/).flatMap(part => { const r = part.match(/^([A-Za-z]*)(\d+)-(?:\1)?(\d+)$/); if (!r) return part ? [part] : []; const out = []; for (let n = +r[2]; n <= +r[3] && out.length < 200; n++) out.push(r[1] + n); return out; });

  function pasteDialog(s, done) {
    A.modal({ title: 'Paste packing lines from Excel / Sheets', body: `<p class="muted small">Copy rows with columns in this order: <b>Description · HS · Qty · Type · L · W · H · Net kg · Gross kg · Value</b> (extra columns are ignored).</p><textarea id="pl" rows="8" style="width:100%" placeholder="Cotton T-shirts\t6109.10\t120\tCartons\t60\t40\t40\t11\t12\t96"></textarea>`,
      actions: [{ label: 'Cancel', cls: 'ghost' }, { label: 'Add lines', cls: 'primary', onClick: m => {
        const rows = A.$('#pl', m).value.split(/\r?\n/).map(r => r.split(/\t|;|,(?=\s*\d)/)).filter(r => r[0]?.trim());
        rows.forEach(r => s.items.push({ desc: r[0].trim(), hs: (r[1] || '').trim(), qty: A.num(r[2]) || 1, pkg: A.PKG_TYPES.find(p => p.toLowerCase().startsWith(String(r[3] || '').trim().toLowerCase().slice(0, 3))) || 'Cartons', l: A.num(r[4]), w: A.num(r[5]), h: A.num(r[6]), netKg: A.num(r[7]), grossKg: A.num(r[8]), unitValue: A.num(r[9]) }));
        s.items = s.items.filter(i => i.desc || i.qty > 1); A.save(); done(); A.toast(`Added ${rows.length} line(s)`, 'ok');
      } }] });
  }
})(window.App);
