/* Profit & Loss — per container (gross & net of overheads), month by month, yearly, what-if */
(function (A) {
  'use strict';
  const { esc } = A;

  A.views.pnl = {
    title: 'Profit & Loss',
    render(el) {
      const base = A.base(); const nowKey = A.monthKey(new Date());
      const years = [...new Set([new Date().getFullYear(), ...A.db.shipments.map(s => new Date(s.etd).getFullYear()), ...A.db.expenses.map(e => new Date(e.date).getFullYear())])].sort((a, b) => b - a);
      el.innerHTML = `
        <div class="toolbar">
          <select id="yr" aria-label="Year">${years.map(y => `<option value="${y}">${y}</option>`).join('')}<option value="all">All years</option></select>
          <span class="grow"></span><a class="btn ghost" href="#/expenses">🧾 Overheads</a><button class="btn primary" id="xp">⬇ Export P&amp;L (.xlsx)</button><button class="btn ghost" id="pr">🖨 Print</button>
        </div>
        <div id="pnl-body"></div>`;

      const draw = () => {
        const yv = A.$('#yr', el).value;
        let keys;
        if (yv === 'all') { const ks = [...A.db.shipments.map(s => A.monthKey(s.etd)), ...A.db.expenses.map(e => A.monthKey(e.date))]; const first = Math.min(nowKey, ...ks), last = Math.max(nowKey, ...A.db.shipments.map(s => A.monthKey(s.etd))); keys = []; for (let k = first; k <= last; k++) keys.push(k); }
        else keys = Array.from({ length: 12 }, (_, m) => +yv * 12 + m);
        const inRange = k => keys.includes(k);
        const S = A.db.shipments.filter(s => inRange(A.monthKey(s.etd)));
        const rows = S.map(s => { const t = A.totals(s); const oh = A.overheadShare(s); const goods = A.goodsFor(s).reduce((a, i) => a + A.convert(i.total, i.currency), 0); return { s, t, oh, net: t.profit - oh, goods }; }).sort((a, b) => new Date(b.s.etd) - new Date(a.s.etd));
        const ohCats = {}; const months = keys.map(k => { const ms = S.filter(s => A.monthKey(s.etd) === k).map(s => A.totals(s)); const oh = A.overheadForMonth(k, ohCats); const rev = ms.reduce((a, t) => a + t.revenue, 0), cost = ms.reduce((a, t) => a + t.cost, 0); return { k, label: new Date(Math.floor(k / 12), k % 12, 1).toLocaleDateString(undefined, { month: 'short', year: '2-digit' }), n: ms.length, rev, cost, gross: rev - cost, oh, net: rev - cost - oh }; });
        const T = months.reduce((a, m) => ({ rev: a.rev + m.rev, cost: a.cost + m.cost, oh: a.oh + m.oh, n: a.n + m.n }), { rev: 0, cost: 0, oh: 0, n: 0 });
        const gross = T.rev - T.cost, net = gross - T.oh;
        const goodsTotal = rows.reduce((a, r) => a + r.goods, 0);
        const costCats = {}; S.forEach(s => s.costs.forEach(c => { const k = 'Direct: ' + (c.category || c.label || 'Other'); costCats[k] = (costCats[k] || 0) + A.convert(c.amount, c.currency); }));
        Object.entries(ohCats).forEach(([k, v]) => costCats['Overhead: ' + k] = v);
        const best = [...rows].sort((a, b) => b.net - a.net)[0];
        const pct = (a, b) => b ? A.fmtNum(a / b * 100, 1) + '%' : '—';

        A.$('#pnl-body', el).innerHTML = `
          <section class="kpis">
            <div class="kpi card"><span class="kpi-ico">💵</span><div><small>Services billed</small><b>${A.money(T.rev, base, 0)}</b><span>${T.n} container${T.n === 1 ? '' : 's'} / shipments</span></div></div>
            <div class="kpi card"><span class="kpi-ico">🚢</span><div><small>Gross profit (containers)</small><b class="${gross >= 0 ? 'up' : 'down'}">${A.money(gross, base, 0)}</b><span>after direct costs · ${pct(gross, T.rev)}</span></div></div>
            <div class="kpi card"><span class="kpi-ico">🏢</span><div><small>Overheads</small><b>${A.money(T.oh, base, 0)}</b><span>rent, staff, machinery…</span></div></div>
            <div class="kpi card"><span class="kpi-ico">🏆</span><div><small>Net profit</small><b class="${net >= 0 ? 'up' : 'down'}">${A.money(net, base, 0)}</b><span>${T.n ? A.money(net / T.n, base, 0) + ' per container' : 'no containers yet'}</span></div></div>
          </section>
          <p class="muted small mt">💡 Goods bought for clients (${A.money(goodsTotal, base, 0)} in this period) pass straight through to the client's bill. They aren't counted as your revenue or profit.${best ? ` Best container: <a href="#/shipment/${best.s.id}?tab=money">${esc(best.s.ref)}</a> (${A.money(best.net, base, 0)} net).` : ''}</p>
          <section class="grid-2 mt">
            <div class="card"><div class="card-h"><h3>Month by month</h3></div><div class="chart-box"><canvas id="pl-month"></canvas></div></div>
            <div class="card"><div class="card-h"><h3>Where the money goes</h3></div><div class="chart-box"><canvas id="pl-cost"></canvas></div></div>
          </section>
          <section class="card flush mt"><div class="card-h pad"><h3>📅 Monthly statement</h3></div><div class="table-wrap"><table class="table">
            <thead><tr><th>Month</th><th class="r">Containers</th><th class="r">Services</th><th class="r">Direct costs</th><th class="r">Gross profit</th><th class="r">Overheads</th><th class="r">Net profit</th></tr></thead>
            <tbody>${months.filter(m => m.k <= nowKey || m.n).map(m => `<tr><td>${m.label}</td><td class="r">${m.n || ''}</td><td class="r">${A.money(m.rev, base, 0)}</td><td class="r">${A.money(m.cost, base, 0)}</td><td class="r">${A.money(m.gross, base, 0)}</td><td class="r">${A.money(m.oh, base, 0)}</td><td class="r ${m.net < 0 ? 'neg' : 'pos'}"><b>${A.money(m.net, base, 0)}</b></td></tr>`).join('')}</tbody>
            <tfoot><tr><td>${yv === 'all' ? 'ALL YEARS' : 'YEAR ' + yv}</td><td class="r">${T.n}</td><td class="r">${A.money(T.rev, base, 0)}</td><td class="r">${A.money(T.cost, base, 0)}</td><td class="r">${A.money(gross, base, 0)}</td><td class="r">${A.money(T.oh, base, 0)}</td><td class="r">${A.money(net, base, 0)}</td></tr></tfoot></table></div></section>
          <section class="card flush mt"><div class="card-h pad"><h3>🚢 Profit per container</h3><span class="muted small">overhead share = that month's overheads ÷ containers loaded that month</span></div><div class="table-wrap"><table class="table">
            <thead><tr><th>Shipment</th><th>Client</th><th>Route</th><th>Loaded</th><th class="r">Client goods</th><th class="r">Services</th><th class="r">Direct costs</th><th class="r">Gross</th><th class="r">Overhead share</th><th class="r">Net</th><th>Health</th></tr></thead>
            <tbody>${rows.map(({ s, t, oh, net, goods }) => `<tr data-go="#/shipment/${s.id}?tab=money" tabindex="0"><td><b>${esc(s.ref)}</b><small class="block muted">${esc(s.marks || '')}</small></td><td>${esc(A.userById(s.customerId)?.company || '')}</td><td>${esc(A.portShort(s.origin))} → ${esc(A.portShort(s.destination))}</td><td>${A.fmtDate(s.etd)}</td>
              <td class="r muted">${goods ? A.money(goods, base, 0) : '—'}</td><td class="r">${A.money(t.revenue, base, 0)}</td><td class="r">${A.money(t.cost, base, 0)}</td><td class="r">${A.money(t.profit, base, 0)}</td><td class="r">${A.money(oh, base, 0)}</td>
              <td class="r ${net < 0 ? 'neg' : 'pos'}"><b>${A.money(net, base, 0)}</b></td><td><div class="health"><i style="width:${Math.max(3, Math.min(100, (t.revenue ? net / t.revenue * 100 : 0) * 3))}%;background:${net < 0 ? 'var(--danger)' : t.revenue && net / t.revenue < 0.15 ? 'var(--warn)' : 'var(--ok)'}"></i></div></td></tr>`).join('') || `<tr><td colspan="11">${A.empty('📭', 'No shipments in this period.')}</td></tr>`}</tbody></table></div></section>
          <section class="card mt">
            <div class="card-h"><h3>🔮 What-if simulator</h3><span class="muted small">overheads stay fixed — see what volume and rates do to net profit</span></div>
            <div class="sim">
              <label>Shipping line &amp; other direct costs <output id="o-cost">0%</output><input type="range" id="s-cost" min="-30" max="50" value="0" aria-label="Direct cost change"></label>
              <label>Your service charges <output id="o-rev">0%</output><input type="range" id="s-rev" min="-30" max="50" value="0" aria-label="Service price change"></label>
              <label>Containers per month <output id="o-vol">0%</output><input type="range" id="s-vol" min="-50" max="200" value="0" aria-label="Volume change"></label>
              <div class="sim-out" id="sim-out"></div>
            </div>
          </section>`;

        A.chart(A.$('#pl-month', el), { type: 'bar', data: { labels: months.map(m => m.label), datasets: [
          { label: 'Gross profit', data: months.map(m => A.round(m.gross)), backgroundColor: A.cssVar('--c1'), borderRadius: 5 },
          { label: 'Overheads', data: months.map(m => -A.round(m.oh)), backgroundColor: A.cssVar('--c4'), borderRadius: 5 },
          { label: 'Net profit', data: months.map(m => A.round(m.net)), type: 'line', borderColor: A.cssVar('--c2'), backgroundColor: A.cssVar('--c2'), tension: .35 }] },
          options: { maintainAspectRatio: false, plugins: { legend: { position: 'bottom' } }, scales: { x: { stacked: true }, y: { stacked: true, ticks: { callback: v => A.money(v, base, 0) } } } } });
        const cc = Object.entries(costCats).sort((a, b) => b[1] - a[1]).slice(0, 10);
        A.chart(A.$('#pl-cost', el), { type: 'doughnut', data: { labels: cc.map(c => c[0]), datasets: [{ data: cc.map(c => A.round(c[1])), backgroundColor: A.palette(), borderWidth: 0 }] }, options: { maintainAspectRatio: false, cutout: '60%', plugins: { legend: { position: 'right', labels: { boxWidth: 10 } } } } });

        const sim = () => {
          const c = +A.$('#s-cost', el).value, r = +A.$('#s-rev', el).value, v = +A.$('#s-vol', el).value;
          [['#o-cost', c], ['#o-rev', r], ['#o-vol', v]].forEach(([id, x]) => A.$(id, el).textContent = (x > 0 ? '+' : '') + x + '%');
          const nr = T.rev * (1 + r / 100) * (1 + v / 100), nc = T.cost * (1 + c / 100) * (1 + v / 100), nn = nr - nc - T.oh, d = nn - net;
          const perBox = T.n ? (T.rev - T.cost) / T.n : 0; const need = perBox > 0 ? Math.ceil(T.oh / perBox) : null;
          A.$('#sim-out', el).innerHTML = `<div><small>Projected net profit</small><b class="${nn >= 0 ? 'up' : 'down'}">${A.money(nn, base, 0)}</b></div><div><small>Change</small><b class="${d >= 0 ? 'up' : 'down'}">${d >= 0 ? '▲' : '▼'} ${A.money(Math.abs(d), base, 0)}</b></div><div><small>Break-even</small><b>${need == null ? '—' : need + ' containers'}</b></div>
            <p class="muted small">${need != null ? `At today's average gross profit per container (${A.money(perBox, base, 0)}), you need <b>${need}</b> container${need === 1 ? '' : 's'} in this period just to cover overheads.` : 'Add service charges and direct costs to your containers to see break-even.'}</p>`;
        };
        A.$$('.sim input', el).forEach(i => i.oninput = sim); sim();
        A.$('#pnl-body', el).onclick = e => { const r = e.target.closest('[data-go]'); if (r) location.hash = r.dataset.go; };

        A.$('#xp', el).onclick = () => {
          const lines = []; S.forEach(s => { s.revenue.forEach(r => lines.push({ Shipment: s.ref, Type: 'Service (revenue)', Label: r.label, Amount: r.amount, Currency: r.currency, [base]: A.round(A.convert(r.amount, r.currency)) })); s.costs.forEach(c => lines.push({ Shipment: s.ref, Type: 'Direct cost', Label: c.label, Amount: c.amount, Currency: c.currency, [base]: -A.round(A.convert(c.amount, c.currency)) })); });
          A.exportSheets(`profit-and-loss-${yv}-${A.isoDate()}.xlsx`, {
            'P&L Summary': [{ Item: 'Services billed to clients', [base]: A.round(T.rev) }, { Item: 'Direct container costs', [base]: -A.round(T.cost) }, { Item: 'GROSS PROFIT', [base]: A.round(gross) }, ...Object.entries(ohCats).map(([k, v]) => ({ Item: '  Overhead: ' + k, [base]: -A.round(v) })), { Item: 'Total overheads', [base]: -A.round(T.oh) }, { Item: 'NET PROFIT', [base]: A.round(net) }, { Item: 'Containers', [base]: T.n }, { Item: 'Net profit per container', [base]: T.n ? A.round(net / T.n) : 0 }, { Item: '(Client goods passed through — not revenue)', [base]: A.round(goodsTotal) }],
            'By month': months.map(m => ({ Month: m.label, Containers: m.n, Services: A.round(m.rev), 'Direct costs': A.round(m.cost), 'Gross profit': A.round(m.gross), Overheads: A.round(m.oh), 'Net profit': A.round(m.net) })),
            'By container': rows.map(({ s, t, oh, net, goods }) => ({ Shipment: s.ref, Marks: s.marks || '', Client: A.userById(s.customerId)?.company || '', Loaded: s.etd, Route: `${A.portShort(s.origin)} → ${A.portShort(s.destination)}`, 'Client goods': A.round(goods), Services: A.round(t.revenue), 'Direct costs': A.round(t.cost), 'Gross profit': A.round(t.profit), 'Overhead share': A.round(oh), 'Net profit': A.round(net) })),
            'Ledger lines': lines,
          });
        };
      };
      A.$('#yr', el).onchange = draw;
      A.$('#pr', el).onclick = () => A.printHTML(`<article class="doc"><h1>Profit &amp; Loss — ${esc(A.db.settings.company.name)}</h1><p>${esc(A.$('#yr', el).selectedOptions[0].text)} · ${esc(base)} · printed ${new Date().toLocaleString()}</p>${A.$('.kpis', el).outerHTML}${A.$$('#pnl-body .table-wrap', el).map(t => t.outerHTML).join('')}</article>`);
      draw();
    },
  };
})(window.App);
