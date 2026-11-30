/* CargoPilot — shipping documents: Packing List, Bill of Lading, Commercial Invoice (printable + QR) */
(function (A) {
  'use strict';
  const { esc } = A;

  A.trackUrl = s => `${location.origin}${location.pathname}#/track/${encodeURIComponent(s.ref)}`;

  A.qrSvg = (text, cell = 3) => {
    if (!window.qrcode) return `<div class="qr-fallback">${esc(text)}</div>`;
    try { const q = qrcode(0, 'M'); q.addData(text); q.make(); return q.createSvgTag({ cellSize: cell, margin: 0, scalable: true }); }
    catch { return ''; }
  };

  const blank = (n, d = 2) => n ? A.fmtNum(n, d) : '';
  const party = (title, p) => `<div class="doc-box"><h5>${title}</h5><b>${esc(p?.name || '')}</b><div>${esc(p?.address || '').replace(/\n/g, '<br>')}</div></div>`;
  const company = () => A.db.settings.company || {};
  const head = (title, s, extra = '') => {
    const c = company();
    return `<header class="doc-head">
      <div class="doc-brand"><div class="doc-logo">⚓</div><div><b>${esc(c.name)}</b><small>${esc(c.address)}<br>${esc(c.phone)} · ${esc(c.email)}</small></div></div>
      <div class="doc-title"><h1>${title}</h1><div>No. <b>${esc(extra || s.ref)}</b></div><div>Date: ${A.fmtDate(new Date())}</div></div>
      <div class="doc-qr">${A.qrSvg(A.trackUrl(s))}<small>Scan to track</small></div>
    </header>`;
  };

  A.docPackingList = (s, mark) => {
    const items = mark == null ? (s.items || []) : (s.items || []).filter(i => (i.mark || '') === mark);
    const t = A.totals({ ...s, items });
    const marks = A.marksOf ? A.marksOf(s) : [];
    const rows = items.map((i, n) => {
      const q = +i.qty || 0; const cbm = q * (+i.l || 0) * (+i.w || 0) * (+i.h || 0) / 1e6;
      return `<tr><td>${n + 1}</td><td>${esc(i.desc)}</td><td>${esc(i.hs)}</td><td class="r">${A.fmtNum(q, 0)} ${esc(i.pkg || '')}</td>
        <td class="r">${+i.l && +i.w && +i.h ? `${A.fmtNum(i.l, 0)}×${A.fmtNum(i.w, 0)}×${A.fmtNum(i.h, 0)}` : ''}</td><td class="r">${blank(q * (+i.netKg || 0))}</td><td class="r">${blank(q * (+i.grossKg || 0))}</td><td class="r">${blank(cbm, 3)}</td></tr>`;
    }).join('');
    return `<article class="doc">${head('PACKING LIST', s, 'PL-' + s.ref + (mark ? '-' + mark : ''))}
      ${mark ? `<div class="doc-mark"><span>Shipping mark</span><b>${esc(mark)}</b><small>${marks.length > 1 ? `package lot ${marks.indexOf(mark) + 1} of ${marks.length}` : ''}</small></div>` : ''}
      <section class="doc-grid">${party('Shipper / Exporter', s.shipper)}${party('Consignee', s.consignee)}
        <div class="doc-box"><h5>Shipment</h5><table class="kv">
          <tr><td>Reference</td><td>${esc(s.ref)}</td></tr><tr><td>Mode</td><td>${esc(s.mode)} · ${esc(s.containerType)}</td></tr>
          <tr><td>From</td><td>${esc(A.portName(s.origin))}</td></tr><tr><td>To</td><td>${esc(A.portName(s.destination))}</td></tr>
          <tr><td>Vessel/Flight</td><td>${esc(s.vessel)} ${esc(s.voyage)}</td></tr><tr><td>Container</td><td>${esc(s.containerNo || 'TBA')} · Seal ${esc(s.sealNo || 'TBA')}</td></tr>
          <tr><td>Incoterm</td><td>${esc(s.incoterm)}</td></tr></table></div>
        <div class="doc-box"><h5>Marks &amp; Numbers</h5><div class="marks">${esc(mark || s.marks || 'N/M')}</div></div></section>
      <table class="doc-table"><thead><tr><th>#</th><th>Description of goods</th><th>HS code</th><th class="r">Packages</th><th class="r">Dims (cm)</th><th class="r">Net kg</th><th class="r">Gross kg</th><th class="r">CBM</th></tr></thead>
        <tbody>${rows || '<tr><td colspan="8">No items</td></tr>'}</tbody>
        <tfoot><tr><td colspan="3">TOTAL</td><td class="r">${A.fmtNum(t.pkgs, 0)}</td><td></td><td class="r">${A.fmtNum(t.net)}</td><td class="r">${A.fmtNum(t.gross)}</td><td class="r">${A.fmtNum(t.cbm, 3)}</td></tr></tfoot></table>
      <p class="doc-words">Total: ${A.fmtNum(t.pkgs, 0)} packages only. Gross weight ${A.fmtNum(t.gross)} kg, measurement ${A.fmtNum(t.cbm, 3)} m³.</p>
      <footer class="doc-sign"><div>Prepared by<br><span></span></div><div>Authorised signature &amp; stamp<br><span></span></div></footer></article>`;
  };

  A.docBillOfLading = s => {
    const t = A.totals(s); const air = s.mode === 'Air';
    const title = air ? 'AIR WAYBILL (HOUSE)' : 'BILL OF LADING';
    const blNo = (air ? 'HAWB-' : 'BL-') + s.ref;
    const goods = (s.items || []).map(i => `${A.fmtNum(i.qty, 0)} ${esc(i.pkg || 'PKGS')} — ${esc(i.desc)} (HS ${esc(i.hs)})`).join('<br>');
    return `<article class="doc">${head(title, s, blNo)}
      <p class="doc-sub">${air ? 'Not negotiable' : 'For combined transport or port-to-port shipment · ORIGINAL'}</p>
      <section class="doc-grid">${party('Shipper', s.shipper)}${party('Consignee', s.consignee)}${party('Notify party', s.notify)}
        <div class="doc-box"><h5>Carriage</h5><table class="kv">
          <tr><td>${air ? 'Flight' : 'Vessel / Voyage'}</td><td>${esc(s.vessel)} ${esc(s.voyage)}</td></tr>
          <tr><td>Port of loading</td><td>${esc(A.portName(s.origin))}</td></tr><tr><td>Port of discharge</td><td>${esc(A.portName(s.destination))}</td></tr>
          <tr><td>Shipped on board</td><td>${A.fmtDate(s.etd)}</td></tr><tr><td>Freight</td><td>${esc(s.freightTerms || 'Prepaid')} · ${esc(s.incoterm)}</td></tr>
          <tr><td>Originals</td><td>${air ? '—' : 'THREE (3)'}</td></tr></table></div></section>
      <table class="doc-table"><thead><tr><th>Container / Seal</th><th>Marks &amp; numbers</th><th>No. &amp; kind of packages · Description of goods</th><th class="r">Gross kg</th><th class="r">CBM</th></tr></thead>
        <tbody><tr><td>${esc(s.containerNo || 'TBA')}<br>${esc(s.sealNo || '')}<br>${esc(s.containerType)}</td><td>${esc(s.marks || 'N/M')}</td>
        <td><b>SHIPPER'S LOAD, STOW AND COUNT — SAID TO CONTAIN:</b><br>${goods || esc(s.goods)}</td><td class="r">${A.fmtNum(t.gross)}</td><td class="r">${A.fmtNum(t.cbm, 3)}</td></tr></tbody>
        <tfoot><tr><td colspan="2">TOTAL</td><td>${A.fmtNum(t.pkgs, 0)} packages</td><td class="r">${A.fmtNum(t.gross)}</td><td class="r">${A.fmtNum(t.cbm, 3)}</td></tr></tfoot></table>
      <p class="small">RECEIVED by the Carrier in apparent good order and condition unless otherwise stated, the goods described above for carriage subject to the terms and conditions of the carrier's standard ${air ? 'air waybill' : 'bill of lading'}. In witness whereof the undersigned has signed the number of originals stated above.</p>
      <footer class="doc-sign"><div>Place &amp; date of issue<br><b>${esc(A.portShort(s.origin))}, ${A.fmtDate(s.etd)}</b></div><div>Signed as agent for the carrier<br><span></span></div></footer></article>`;
  };

  A.docCommercialInvoice = s => {
    const t = A.totals(s);
    const rows = (s.items || []).map((i, n) => `<tr><td>${n + 1}</td><td>${esc(i.desc)}</td><td>${esc(i.hs)}</td><td class="r">${A.fmtNum(i.qty, 0)} ${esc(i.pkg)}</td><td class="r">${A.money(i.unitValue, 'USD')}</td><td class="r">${A.money((+i.qty || 0) * (+i.unitValue || 0), 'USD')}</td></tr>`).join('');
    return `<article class="doc">${head('COMMERCIAL INVOICE', s, 'CI-' + s.ref)}
      <section class="doc-grid">${party('Seller / Exporter', s.shipper)}${party('Buyer / Consignee', s.consignee)}
        <div class="doc-box"><h5>Terms</h5><table class="kv"><tr><td>Incoterm</td><td>${esc(s.incoterm)} ${esc(A.portShort(s.incoterm?.startsWith('F') || s.incoterm === 'EXW' ? s.origin : s.destination))}</td></tr><tr><td>Route</td><td>${esc(A.portShort(s.origin))} → ${esc(A.portShort(s.destination))}</td></tr><tr><td>Currency</td><td>USD</td></tr></table></div></section>
      <table class="doc-table"><thead><tr><th>#</th><th>Description</th><th>HS</th><th class="r">Qty</th><th class="r">Unit value</th><th class="r">Amount</th></tr></thead><tbody>${rows}</tbody>
      <tfoot><tr><td colspan="5">TOTAL VALUE</td><td class="r">${A.money(t.value, 'USD')}</td></tr></tfoot></table>
      <p class="small">We certify that this invoice is true and correct and that the origin of the goods is ${esc(A.PORTS[s.origin]?.[1] || '')}.</p>
      <footer class="doc-sign"><div>Exporter signature<br><span></span></div><div>Date<br><span></span></div></footer></article>`;
  };

  A.DOCS = { packing: ['Packing List', A.docPackingList], bl: ['Bill of Lading', A.docBillOfLading], ci: ['Commercial Invoice', A.docCommercialInvoice] };

  A.showDoc = (s, kind, mark) => {
    const [name, f] = A.DOCS[kind]; const fn = x => f(x, mark); const tag = mark ? `-${mark}` : '';
    A.modal({ title: `${name}${mark != null ? ` — mark ${mark || '(none)'}` : ''} — ${s.ref}`, wide: true, body: `<div class="doc-preview">${fn(s)}</div>`, actions: [
      { label: '⬇ Download HTML', cls: 'ghost', onClick: () => { A.download(`${kind}-${s.ref}${tag}.html`, standalone(name, fn(s)), 'text/html'); return false; } },
      { label: '🖨 Print / Save PDF', cls: 'primary', onClick: () => { A.printHTML(fn(s)); return false; } },
    ] });
  };

  A.printHTML = html => {
    const root = A.$('#print-root'); root.innerHTML = html;
    document.body.classList.add('printing');
    const done = () => { document.body.classList.remove('printing'); root.innerHTML = ''; window.removeEventListener('afterprint', done); };
    window.addEventListener('afterprint', done);
    setTimeout(() => window.print(), 50);
  };

  function standalone(title, html) {
    const css = [...document.styleSheets].map(ss => { try { return [...ss.cssRules].map(r => r.cssText).join('\n'); } catch { return ''; } }).join('\n');
    return `<!doctype html><html><head><meta charset="utf-8"><title>${esc(title)}</title><style>${css}</style></head><body class="standalone">${html}</body></html>`;
  }
})(window.App);
