/* General & admin expenses (overheads): store, office, salaries, machinery… one-off or monthly */
(function (A) {
  'use strict';
  const { esc } = A;
  const QUICK = [['🏬', 'Store / warehouse rent'], ['🏢', 'Office rent (Deira)'], ['👷', 'Salaries & wages'], ['🛂', 'Visas, licences & fees'], ['🏗️', 'Machinery & equipment'], ['⛽', 'Fuel & vehicles'], ['💡', 'Utilities (DEWA, internet, phone)'], ['🔧', 'Maintenance & repairs']];

  A.views.expenses = {
    title: 'Expenses (overheads)',
    render(el) {
      const base = A.base(); const now = new Date();
      let year = now.getFullYear();
      const years = [...new Set([year, ...A.db.expenses.map(e => new Date(e.date).getFullYear()), ...A.db.shipments.map(s => new Date(s.etd).getFullYear())])].sort((a, b) => b - a);
      el.innerHTML = `
        <section class="hero card"><div><h2>🧾 Running costs of the business</h2>
          <p class="muted">Rent, staff, machinery and other costs that aren't tied to one container. They're subtracted from container profits to show your <b>real</b> monthly and yearly profit.</p></div>
          <div class="hero-actions"><button class="btn primary" id="add">＋ Add expense</button></div></section>
        <div class="quick-exp mt">${QUICK.map(([i, c]) => `<button class="chip" data-quick="${esc(c)}">${i} ${esc(c)}</button>`).join('')}</div>
        <div class="toolbar mt"><select id="yr" aria-label="Year">${years.map(y => `<option ${y === year ? 'selected' : ''}>${y}</option>`).join('')}</select><span class="grow"></span><button class="btn ghost" id="xp">⬇ Export (.xlsx)</button></div>
        <div id="body"></div>`;

      const draw = () => {
        const months = Array.from({ length: 12 }, (_, m) => { const cats = {}; const key = year * 12 + m; return { m, key, total: A.overheadForMonth(key, cats), cats }; });
        const yearTotal = months.reduce((a, x) => a + x.total, 0);
        const cats = {}; months.forEach(x => Object.entries(x.cats).forEach(([k, v]) => cats[k] = (cats[k] || 0) + v));
        const monthly = A.db.expenses.filter(e => e.repeat === 'monthly' && (!e.until || new Date(e.until) >= now)).reduce((a, e) => a + A.convert(e.amount, e.currency), 0);
        const passed = months.filter(x => x.key <= A.monthKey(now)).length || 1;
        const list = A.db.expenses.filter(e => e.repeat === 'monthly' ? new Date(e.date).getFullYear() <= year && (!e.until || new Date(e.until).getFullYear() >= year) : new Date(e.date).getFullYear() === year).sort((a, b) => (b.repeat === 'monthly') - (a.repeat === 'monthly') || new Date(b.date) - new Date(a.date));
        A.$('#body', el).innerHTML = `
          <section class="kpis">
            <div class="kpi card"><span class="kpi-ico">📅</span><div><small>Fixed monthly costs (now)</small><b>${A.money(monthly, base, 0)}</b><span>repeat every month</span></div></div>
            <div class="kpi card"><span class="kpi-ico">🧮</span><div><small>Overheads ${year}</small><b>${A.money(yearTotal, base, 0)}</b><span>${passed} month${passed > 1 ? 's' : ''} so far</span></div></div>
            <div class="kpi card"><span class="kpi-ico">📊</span><div><small>Average per month</small><b>${A.money(yearTotal / passed, base, 0)}</b><span>${year}</span></div></div>
            <div class="kpi card"><span class="kpi-ico">🚢</span><div><small>Break-even per container</small><b>${A.money(breakEven(year), base, 0)}</b><span>profit each container must make</span></div></div>
          </section>
          <section class="grid-2 mt">
            <div class="card"><div class="card-h"><h3>Month by month — ${year}</h3></div><div class="chart-box"><canvas id="ex-month"></canvas></div></div>
            <div class="card"><div class="card-h"><h3>By type</h3></div><div class="chart-box"><canvas id="ex-cat"></canvas></div></div>
          </section>
          <section class="card flush mt"><div class="card-h pad"><h3>Expense list</h3><span class="muted small">🔁 = repeats monthly</span></div><div class="table-wrap"><table class="table">
            <thead><tr><th>Date</th><th>Type</th><th>Description</th><th>Repeats</th><th class="r">Amount</th><th class="r">${esc(base)}</th><th></th></tr></thead>
            <tbody>${list.map(e => `<tr><td>${A.fmtDate(e.date)}</td><td>${esc(e.category)}</td><td>${esc(e.desc || '')}</td><td>${e.repeat === 'monthly' ? `🔁 monthly${e.until ? ' until ' + A.fmtDate(e.until) : ''}` : 'once'}</td>
              <td class="r">${A.money(e.amount, e.currency)}</td><td class="r">${A.money(A.convert(e.amount, e.currency), base)}</td>
              <td class="r"><button class="icon-btn" data-edit="${e.id}" aria-label="Edit">✏️</button><button class="icon-btn" data-del="${e.id}" aria-label="Delete">🗑</button></td></tr>`).join('') || `<tr><td colspan="7">${A.empty('🧾', 'No expenses yet. Add your rent, salaries and other running costs.')}</td></tr>`}</tbody></table></div></section>`;
        const ml = months.map(x => new Date(year, x.m, 1).toLocaleDateString(undefined, { month: 'short' }));
        A.chart(A.$('#ex-month', el), { type: 'bar', data: { labels: ml, datasets: Object.keys(cats).map((c, i) => ({ label: c, data: months.map(x => A.round(x.cats[c] || 0)), backgroundColor: A.palette()[i % 8], borderRadius: 4 })) },
          options: { maintainAspectRatio: false, plugins: { legend: { position: 'bottom', labels: { boxWidth: 10 } } }, scales: { x: { stacked: true }, y: { stacked: true, ticks: { callback: v => A.money(v, base, 0) } } } } });
        const ce = Object.entries(cats).sort((a, b) => b[1] - a[1]);
        A.chart(A.$('#ex-cat', el), { type: 'doughnut', data: { labels: ce.map(c => c[0]), datasets: [{ data: ce.map(c => A.round(c[1])), backgroundColor: A.palette(), borderWidth: 0 }] }, options: { maintainAspectRatio: false, cutout: '60%', plugins: { legend: { position: 'right', labels: { boxWidth: 10 } } } } });
      };

      const breakEven = y => { const keys = Array.from({ length: 12 }, (_, m) => y * 12 + m).filter(k => k <= A.monthKey(now)); const oh = keys.reduce((a, k) => a + A.overheadForMonth(k), 0); const n = keys.reduce((a, k) => a + A.containersInMonth(k), 0); return n ? oh / n : oh; };

      const editor = (e = null, cat = '') => {
        const x = e || { date: A.isoDate(new Date(now.getFullYear(), now.getMonth(), 1)), category: cat || A.EXPENSE_CATS[0], desc: '', amount: '', currency: 'AED', repeat: /rent|salar/i.test(cat) ? 'monthly' : 'none', until: '' };
        A.modal({ title: e ? 'Edit expense' : 'Add expense', body: `<div class="form-grid">
          ${A.field('Type', 'category', x.category, { options: A.EXPENSE_CATS, cls: 'span-2' })}${A.field('Description', 'desc', x.desc, { placeholder: 'e.g. Store rent Ras Al Khor', cls: 'span-2' })}
          ${A.field('Amount', 'amount', x.amount, { type: 'number', step: 'any' })}${A.field('Currency', 'currency', x.currency, { options: A.currencyOptions() })}
          ${A.field('Date (or first month)', 'date', x.date, { type: 'date' })}${A.field('Repeats', 'repeat', x.repeat, { options: [['none', 'Once'], ['monthly', 'Every month']] })}
          ${A.field('Stops after (optional, for monthly)', 'until', x.until || '', { type: 'date', cls: 'span-2' })}</div>`,
          actions: [{ label: 'Cancel', cls: 'ghost' }, { label: e ? 'Save' : 'Add', cls: 'primary', onClick: m => {
            const v = k => A.$(`[data-bind=${k}]`, m).value;
            if (!(+v('amount') > 0)) { A.toast('Enter an amount', 'error'); return false; }
            const rec = { id: e?.id || A.uid('x'), category: v('category'), desc: v('desc').trim(), amount: +v('amount'), currency: v('currency'), date: v('date'), repeat: v('repeat'), until: v('repeat') === 'monthly' ? v('until') : '' };
            if (e) Object.assign(e, rec); else A.db.expenses.push(rec);
            A.log(`${e ? 'Updated' : 'Added'} expense: ${rec.category} ${A.money(rec.amount, rec.currency)}`, '🧾'); A.save(); draw();
          } }] });
      };
      A.$('#add', el).onclick = () => editor();
      A.$('.quick-exp', el).onclick = e => { const b = e.target.closest('[data-quick]'); if (b) editor(null, b.dataset.quick); };
      A.$('#yr', el).onchange = e => { year = +e.target.value; draw(); };
      A.$('#body', el).onclick = async e => {
        const d = e.target.closest('[data-del]'); if (d && await A.confirm('Delete this expense?')) { A.db.expenses = A.db.expenses.filter(x => x.id !== d.dataset.del); A.save(); draw(); }
        const ed = e.target.closest('[data-edit]'); if (ed) editor(A.db.expenses.find(x => x.id === ed.dataset.edit));
      };
      A.$('#xp', el).onclick = () => A.exportSheets(`expenses-${year}.xlsx`, {
        'By month': Array.from({ length: 12 }, (_, m) => ({ Month: new Date(year, m, 1).toLocaleDateString(undefined, { month: 'long', year: 'numeric' }), [`Overheads ${base}`]: A.round(A.overheadForMonth(year * 12 + m)) })),
        'Expense list': A.db.expenses.map(e => ({ Date: e.date, Type: e.category, Description: e.desc, Repeats: e.repeat === 'monthly' ? 'Monthly' : 'Once', Until: e.until || '', Amount: e.amount, Currency: e.currency, [base]: A.round(A.convert(e.amount, e.currency)) })),
      });
      draw();
    },
  };
})(window.App);
