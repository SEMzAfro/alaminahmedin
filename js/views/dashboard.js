/* Owner/staff dashboard */
(function (A) {
  'use strict';
  const { esc } = A;
  A.views = A.views || {};

  A.views.dashboard = {
    title: 'Dashboard',
    render(el) {
      const S = A.db.shipments; const base = A.base();
      const active = S.filter(s => s.status !== 'Delivered');
      const transit = S.filter(s => ['Loaded', 'In Transit'].includes(s.status));
      const tot = S.reduce((a, s) => { const t = A.totals(s); a.rev += t.revenue; a.cost += t.cost; return a; }, { rev: 0, cost: 0 });
      const margin = tot.rev ? (tot.rev - tot.cost) / tot.rev * 100 : 0;
      const week = S.filter(s => s.status !== 'Delivered' && (new Date(s.eta) - Date.now()) / 864e5 <= 7 && (new Date(s.eta) - Date.now()) > -864e5 * 3);
      const best = [...S].sort((a, b) => A.totals(b).margin - A.totals(a).margin)[0];
      const unread = S.reduce((n, s) => n + (s.messages || []).filter(m => A.userById(m.from)?.role === 'customer' && !m.read).length, 0);
      const hour = new Date().getHours();
      const hello = hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening';

      el.innerHTML = `
        <section class="hero card">
          <div><h2>${hello}, ${esc(A.user().name.split(' ')[0])} 👋</h2>
          <p class="briefing">${[
            `<b>${active.length}</b> active shipment${active.length === 1 ? '' : 's'}, <b>${transit.length}</b> on the water or in the air.`,
            week.length ? `<b>${week.length}</b> arriving within 7 days (${week.map(s => esc(s.ref)).join(', ')}).` : 'No arrivals in the next 7 days.',
            best ? `Best margin: <a href="#/shipment/${best.id}">${esc(best.ref)}</a> at <b>${A.fmtNum(A.totals(best).margin, 1)}%</b>.` : '',
            unread ? `📨 <b>${unread}</b> customer message${unread > 1 ? 's' : ''} waiting.` : '',
          ].filter(Boolean).join(' ')}</p></div>
          <div class="hero-actions">
            <a class="btn primary" href="#/shipments/new">＋ New shipment</a>
            <a class="btn ghost" href="#/invoices">📄 Read an invoice</a>
            <button class="btn ghost" id="brief-voice" title="Read the briefing aloud">🔊 Brief me</button>
          </div>
        </section>
        <section class="kpis">
          ${kpi('📦', 'Active shipments', active.length, `${S.length} total`)}
          ${kpi('💰', 'Revenue', A.money(tot.rev, base, 0), 'all shipments')}
          ${kpi('📈', 'Gross profit', A.money(tot.rev - tot.cost, base, 0), `${A.fmtNum(margin, 1)}% margin`, tot.rev - tot.cost >= 0 ? 'up' : 'down')}
          ${kpi('📄', 'Invoices read', A.db.invoices.length, `${A.db.photos.length} cargo photos`)}
        </section>
        <section class="grid-2">
          <div class="card"><div class="card-h"><h3>🛰️ Voyage radar</h3><span class="muted small">live position estimated from ETD/ETA</span></div>${A.radar(S.filter(s => s.status !== 'Delivered'))}</div>
          <div class="card"><div class="card-h"><h3>Pipeline</h3><a href="#/shipments" class="small">All shipments →</a></div>
            <div class="pipeline">${A.STATUSES.map((st, i) => { const n = S.filter(s => s.status === st).length; return `<a class="pipe st-${i}" href="#/shipments?status=${encodeURIComponent(st)}"><span>${A.STATUS_ICON[st]}</span><b>${n}</b><small>${esc(st)}</small></a>`; }).join('')}</div>
            <h4 class="mt">Arriving next</h4>
            <ul class="list">${active.sort((a, b) => new Date(a.eta) - new Date(b.eta)).slice(0, 4).map(s => `<li><a href="#/shipment/${s.id}"><b>${esc(s.ref)}</b> ${esc(A.portShort(s.origin))} → ${esc(A.portShort(s.destination))}</a><span>${A.statusBadge(s.status)} <small class="muted">ETA ${A.fmtDate(s.eta)}</small></span></li>`).join('') || '<li class="muted">Nothing active</li>'}</ul>
          </div>
        </section>
        <section class="grid-2">
          <div class="card"><div class="card-h"><h3>Profit by month</h3><span class="muted small">${esc(base)}</span></div><div class="chart-box"><canvas id="dash-chart"></canvas></div></div>
          <div class="card"><div class="card-h"><h3>Recent activity</h3></div>
            <ul class="feed">${A.db.activity.slice(0, 8).map(a => `<li><span class="feed-ico">${a.icon}</span><div>${esc(a.text)}<small>${esc(a.by)} · ${timeAgo(a.at)}</small></div></li>`).join('')}</ul></div>
        </section>`;

      A.$('#brief-voice', el).onclick = () => A.speak(A.$('.briefing', el).textContent);
      const months = A.monthlyPnl(6);
      A.chart(A.$('#dash-chart', el), {
        type: 'bar',
        data: { labels: months.map(m => m.label), datasets: [
          { label: 'Revenue', data: months.map(m => m.rev), backgroundColor: A.cssVar('--c1'), borderRadius: 6 },
          { label: 'Cost', data: months.map(m => m.cost), backgroundColor: A.cssVar('--c4'), borderRadius: 6 },
          { label: 'Profit', data: months.map(m => m.rev - m.cost), type: 'line', borderColor: A.cssVar('--c2'), backgroundColor: A.cssVar('--c2'), tension: .35 },
        ] },
        options: { maintainAspectRatio: false, plugins: { legend: { position: 'bottom' } }, scales: { y: { ticks: { callback: v => A.money(v, base, 0) } } } },
      });
    },
  };

  function kpi(icon, label, value, sub, trend = '') {
    return `<div class="kpi card"><span class="kpi-ico">${icon}</span><div><small>${label}</small><b>${value}</b><span class="${trend}">${sub}</span></div></div>`;
  }
  function timeAgo(d) {
    const s = (Date.now() - new Date(d)) / 1000;
    if (s < 60) return 'just now'; if (s < 3600) return Math.floor(s / 60) + ' min ago'; if (s < 86400) return Math.floor(s / 3600) + ' h ago';
    return A.fmtDate(d);
  }
  A.timeAgo = timeAgo;

  A.monthlyPnl = (n = 12) => {
    const out = []; const now = new Date();
    for (let i = n - 1; i >= 0; i--) { const d = new Date(now.getFullYear(), now.getMonth() - i, 1); out.push({ key: `${d.getFullYear()}-${d.getMonth()}`, label: d.toLocaleDateString(undefined, { month: 'short', year: '2-digit' }), rev: 0, cost: 0 }); }
    A.db.shipments.forEach(s => { const d = new Date(s.etd); const m = out.find(o => o.key === `${d.getFullYear()}-${d.getMonth()}`); if (m) { const t = A.totals(s); m.rev += t.revenue; m.cost += t.cost; } });
    return out;
  };
})(window.App);
