/* Profit & Loss — per shipment, per customer, per month, cost breakdown, what-if simulator */
(function (A) {
  'use strict';
  const { esc } = A;

  A.views.pnl = {
    title: 'Profit & Loss',
    render(el) {
      const base = A.base();
      el.innerHTML = `
        <div class="toolbar">
          <select id="period" aria-label="Period"><option value="all">All time</option><option value="30">Last 30 days</option><option value="90">Last 90 days</option><option value="365">Last 12 months</option><option value="ytd">Year to date</option></select>
          <select id="cust" aria-label="Customer"><option value="">All customers</option>${A.customers().map(c => `<option value="${c.id}">${esc(c.company)}</option>`).join('')}</select>
          <span class="grow"></span><button class="btn primary" id="xp">⬇ Export P&amp;L (.xlsx)</button><button class="btn ghost" id="pr">🖨 Print</button>
        </div>
        <div id="pnl-body"></div>`;
      const draw = () => {
        const p = A.$('#period', el).value, cust = A.$('#cust', el).value, now = Date.now();
        const from = p === 'all' ? 0 : p === 'ytd' ? +new Date(new Date().getFullYear(), 0, 1) : now - (+p) * 864e5;
        const S = A.db.shipments.filter(s => +new Date(s.etd) >= from && (!cust || s.customerId === cust));
        const rows = S.map(s => ({ s, t: A.totals(s) })).sort((a, b) => b.t.profit - a.t.profit);
        const T = rows.reduce((a, { t }) => ({ rev: a.rev + t.revenue, cost: a.cost + t.cost }), { rev: 0, cost: 0 });
        const profit = T.rev - T.cost, margin = T.rev ? profit / T.rev * 100 : 0;
        const costCats = {}; S.forEach(s => s.costs.forEach(c => { const k = c.category || A.categorize(c.label); costCats[k] = (costCats[k] || 0) + A.convert(c.amount, c.currency); }));
        const byCust = {}; rows.forEach(({ s, t }) => { const k = A.userById(s.customerId)?.company || '—'; byCust[k] ??= { rev: 0, profit: 0, n: 0 }; byCust[k].rev += t.revenue; byCust[k].profit += t.profit; byCust[k].n++; });
        const losers = rows.filter(r => r.t.profit < 0);

        A.$('#pnl-body', el).innerHTML = `
          <section class="kpis">
            <div class="kpi card"><span class="kpi-ico">💵</span><div><small>Revenue</small><b>${A.money(T.rev, base)}</b><span>${rows.length} shipments</span></div></div>
            <div class="kpi card"><span class="kpi-ico">🧾</span><div><small>Direct costs</small><b>${A.money(T.cost, base)}</b><span>${A.fmtNum(T.rev ? T.cost / T.rev * 100 : 0, 1)}% of revenue</span></div></div>
            <div class="kpi card"><span class="kpi-ico">📈</span><div><small>Gross profit</small><b class="${profit >= 0 ? 'up' : 'down'}">${A.money(profit, base)}</b><span>${A.fmtNum(margin, 1)}% margin</span></div></div>
            <div class="kpi card"><span class="kpi-ico">🏅</span><div><small>Avg profit / shipment</small><b>${A.money(rows.length ? profit / rows.length : 0, base)}</b><span>${losers.length ? `⚠ ${losers.length} loss-making` : 'no loss-makers 🎯'}</span></div></div>
          </section>
          <section class="grid-2 mt">
            <div class="card"><div class="card-h"><h3>Monthly trend</h3></div><div class="chart-box"><canvas id="pl-month"></canvas></div></div>
            <div class="card"><div class="card-h"><h3>Where the money goes</h3></div><div class="chart-box"><canvas id="pl-cost"></canvas></div></div>
          </section>
          <section class="card mt">
            <div class="card-h"><h3>🔮 What-if simulator</h3><span class="muted small">see how rate changes hit your bottom line</span></div>
            <div class="sim">
              <label>Carrier/vendor costs <output id="o-cost">0%</output><input type="range" id="s-cost" min="-30" max="50" value="0" aria-label="Cost change"></label>
              <label>Your selling rates <output id="o-rev">0%</output><input type="range" id="s-rev" min="-30" max="50" value="0" aria-label="Revenue change"></label>
              <label>Shipment volume <output id="o-vol">0%</output><input type="range" id="s-vol" min="-50" max="100" value="0" aria-label="Volume change"></label>
              <div class="sim-out" id="sim-out"></div>
            </div>
          </section>
          <section class="card flush mt"><div class="card-h pad"><h3>Statement by shipment</h3></div><div class="table-wrap"><table class="table">
            <thead><tr><th>Shipment</th><th>Customer</th><th>Route</th><th>Status</th><th class="r">Revenue</th><th class="r">Costs</th><th class="r">Profit</th><th class="r">Margin</th><th>Health</th></tr></thead>
            <tbody>${rows.map(({ s, t }) => `<tr data-go="#/shipment/${s.id}?tab=money" tabindex="0"><td><b>${esc(s.ref)}</b></td><td>${esc(A.userById(s.customerId)?.company || '')}</td><td>${esc(A.portShort(s.origin))} → ${esc(A.portShort(s.destination))}</td><td>${A.statusBadge(s.status)}</td>
              <td class="r">${A.money(t.revenue, base, 0)}</td><td class="r">${A.money(t.cost, base, 0)}</td><td class="r ${t.profit < 0 ? 'neg' : 'pos'}">${A.money(t.profit, base, 0)}</td><td class="r">${A.fmtNum(t.margin, 1)}%</td>
              <td><div class="health"><i style="width:${Math.max(3, Math.min(100, t.margin * 3))}%;background:${t.margin < 0 ? 'var(--danger)' : t.margin < 15 ? 'var(--warn)' : 'var(--ok)'}"></i></div></td></tr>`).join('') || `<tr><td colspan="9">${A.empty('📭', 'No shipments in this period.')}</td></tr>`}</tbody>
            <tfoot><tr><td colspan="4">TOTAL</td><td class="r">${A.money(T.rev, base, 0)}</td><td class="r">${A.money(T.cost, base, 0)}</td><td class="r">${A.money(profit, base, 0)}</td><td class="r">${A.fmtNum(margin, 1)}%</td><td></td></tr></tfoot></table></div></section>
          <section class="card mt"><div class="card-h"><h3>By customer</h3></div><div class="table-wrap"><table class="table"><thead><tr><th>Customer</th><th class="r">Shipments</th><th class="r">Revenue</th><th class="r">Profit</th><th class="r">Margin</th></tr></thead>
            <tbody>${Object.entries(byCust).sort((a, b) => b[1].profit - a[1].profit).map(([k, v]) => `<tr><td>${esc(k)}</td><td class="r">${v.n}</td><td class="r">${A.money(v.rev, base, 0)}</td><td class="r">${A.money(v.profit, base, 0)}</td><td class="r">${A.fmtNum(v.rev ? v.profit / v.rev * 100 : 0, 1)}%</td></tr>`).join('')}</tbody></table></div></section>`;

        const months = A.monthlyPnl(12);
        A.chart(A.$('#pl-month', el), { type: 'line', data: { labels: months.map(m => m.label), datasets: [
          { label: 'Revenue', data: months.map(m => A.round(m.rev)), borderColor: A.cssVar('--c1'), backgroundColor: A.cssVar('--c1') + '33', fill: true, tension: .35 },
          { label: 'Cost', data: months.map(m => A.round(m.cost)), borderColor: A.cssVar('--c4'), tension: .35 },
          { label: 'Profit', data: months.map(m => A.round(m.rev - m.cost)), borderColor: A.cssVar('--c2'), borderDash: [5, 4], tension: .35 }] },
          options: { maintainAspectRatio: false, plugins: { legend: { position: 'bottom' } }, scales: { y: { ticks: { callback: v => A.money(v, base, 0) } } } } });
        const cc = Object.entries(costCats).sort((a, b) => b[1] - a[1]);
        A.chart(A.$('#pl-cost', el), { type: 'doughnut', data: { labels: cc.map(c => c[0]), datasets: [{ data: cc.map(c => A.round(c[1])), backgroundColor: A.palette(), borderWidth: 0 }] }, options: { maintainAspectRatio: false, cutout: '60%', plugins: { legend: { position: 'right' } } } });

        const sim = () => {
          const c = +A.$('#s-cost', el).value, r = +A.$('#s-rev', el).value, v = +A.$('#s-vol', el).value;
          A.$('#o-cost', el).textContent = (c > 0 ? '+' : '') + c + '%'; A.$('#o-rev', el).textContent = (r > 0 ? '+' : '') + r + '%'; A.$('#o-vol', el).textContent = (v > 0 ? '+' : '') + v + '%';
          const nr = T.rev * (1 + r / 100) * (1 + v / 100), nc = T.cost * (1 + c / 100) * (1 + v / 100), np = nr - nc, d = np - profit;
          A.$('#sim-out', el).innerHTML = `<div><small>Projected profit</small><b class="${np >= 0 ? 'up' : 'down'}">${A.money(np, base, 0)}</b></div><div><small>Change</small><b class="${d >= 0 ? 'up' : 'down'}">${d >= 0 ? '▲' : '▼'} ${A.money(Math.abs(d), base, 0)}</b></div><div><small>Margin</small><b>${A.fmtNum(nr ? np / nr * 100 : 0, 1)}%</b></div>
            <p class="muted small">${np < 0 ? '🚨 You would be losing money — renegotiate carrier rates or raise prices.' : r < c ? '⚠️ Costs rising faster than your prices — margin is shrinking.' : d > 0 ? '🚀 Nice — that scenario grows profit.' : 'Move the sliders to explore scenarios.'}</p>`;
        };
        A.$$('.sim input', el).forEach(i => i.oninput = sim); sim();
        A.$('#pnl-body', el).onclick = e => { const r = e.target.closest('[data-go]'); if (r) location.hash = r.dataset.go; };

        A.$('#xp', el).onclick = () => {
          const lines = []; S.forEach(s => { s.revenue.forEach(r => lines.push({ Shipment: s.ref, Type: 'Revenue', Label: r.label, Amount: r.amount, Currency: r.currency, [base]: A.round(A.convert(r.amount, r.currency)) })); s.costs.forEach(c => lines.push({ Shipment: s.ref, Type: 'Cost', Label: c.label, Category: c.category || A.categorize(c.label), Amount: c.amount, Currency: c.currency, [base]: -A.round(A.convert(c.amount, c.currency)) })); });
          A.exportSheets(`profit-and-loss-${A.isoDate()}.xlsx`, {
            'P&L Summary': [{ Item: 'Revenue', [base]: A.round(T.rev) }, { Item: 'Direct costs', [base]: -A.round(T.cost) }, { Item: 'Gross profit', [base]: A.round(profit) }, { Item: 'Margin %', [base]: A.round(margin, 1) }, ...cc.map(([k, v]) => ({ Item: '  Cost: ' + k, [base]: -A.round(v) }))],
            'By shipment': rows.map(({ s }) => A.shipRow(s)),
            'By month': A.monthlyPnl(12).map(m => ({ Month: m.label, Revenue: A.round(m.rev), Cost: A.round(m.cost), Profit: A.round(m.rev - m.cost) })),
            'By customer': Object.entries(byCust).map(([k, v]) => ({ Customer: k, Shipments: v.n, Revenue: A.round(v.rev), Profit: A.round(v.profit) })),
            'Ledger lines': lines,
          });
        };
      };
      A.$('#period', el).onchange = draw; A.$('#cust', el).onchange = draw;
      A.$('#pr', el).onclick = () => A.printHTML(`<article class="doc"><h1>Profit &amp; Loss — ${esc(A.db.settings.company.name)}</h1><p>${A.$('#period', el).selectedOptions[0].text} · ${esc(A.$('#cust', el).selectedOptions[0].text)} · ${esc(base)} · printed ${new Date().toLocaleString()}</p>${A.$('.kpis', el).outerHTML}${A.$$('#pnl-body .table-wrap', el).map(t => t.outerHTML).join('')}</article>`);
      draw();
    },
  };
})(window.App);
