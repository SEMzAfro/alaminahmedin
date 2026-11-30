/* Conversion toolkit: currency (live), units, CBM & chargeable weight, container fit, Incoterms cheat-sheet */
(function (A) {
  'use strict';
  const { esc } = A;
  const UNITS = {
    Weight: { kg: 1, t: 1000, lb: 0.45359237, oz: 0.0283495, 'short ton': 907.185, 'long ton': 1016.05 },
    Volume: { 'm³ (CBM)': 1, 'ft³': 0.0283168, L: 0.001, 'US gal': 0.00378541, 'in³': 1.6387e-5 },
    Length: { cm: 1, m: 100, mm: 0.1, in: 2.54, ft: 30.48, yd: 91.44, km: 1e5, mi: 160934, nmi: 185200 },
  };
  const INCO = {
    EXW: ['Ex Works', 'Buyer handles almost everything from seller\'s door.', 'Any'], FCA: ['Free Carrier', 'Seller clears export & hands to buyer\'s carrier.', 'Any'],
    FAS: ['Free Alongside Ship', 'Seller delivers alongside the vessel at origin port.', 'Sea'], FOB: ['Free On Board', 'Risk passes once goods are on board at origin.', 'Sea'],
    CFR: ['Cost & Freight', 'Seller pays freight to destination; risk passes at loading.', 'Sea'], CIF: ['Cost, Insurance & Freight', 'Like CFR plus seller buys minimum insurance.', 'Sea'],
    CPT: ['Carriage Paid To', 'Seller pays carriage to named place; risk passes at first carrier.', 'Any'], CIP: ['Carriage & Insurance Paid', 'CPT plus seller insures (higher cover).', 'Any'],
    DAP: ['Delivered At Place', 'Seller delivers ready for unloading; buyer pays import duties.', 'Any'], DPU: ['Delivered at Place Unloaded', 'Seller delivers and unloads at destination.', 'Any'],
    DDP: ['Delivered Duty Paid', 'Seller covers everything including import duties.', 'Any'],
  };

  A.views.convert = {
    title: 'Convert & calculate',
    render(el) {
      const cur = A.currencyOptions();
      el.innerHTML = `
        <div class="grid-2 top">
          <div class="card">
            <div class="card-h"><h3>💱 Currency</h3><button class="btn ghost sm" id="live">↻ Live rates</button></div>
            <div class="conv">
              <input type="number" id="c-amt" value="1000" step="any" aria-label="Amount">
              <select id="c-from" aria-label="From currency">${cur.map(c => `<option ${c === 'USD' ? 'selected' : ''}>${c}</option>`).join('')}</select>
              <button class="icon-btn swap" id="c-swap" aria-label="Swap currencies">⇄</button>
              <select id="c-to" aria-label="To currency">${cur.map(c => `<option ${c === 'ETB' ? 'selected' : ''}>${c}</option>`).join('')}</select>
            </div>
            <div class="big-out" id="c-out"></div>
            <p class="muted small" id="c-src"></p>
            <div class="quick" id="c-quick"></div>
            <label class="field mt"><span>Base currency for P&amp;L and dashboards</span><select id="basecur">${cur.map(c => `<option ${c === A.base() ? 'selected' : ''}>${c}</option>`).join('')}</select></label>
          </div>
          <div class="card">
            <div class="card-h"><h3>📏 Units</h3></div>
            <div class="seg" id="u-kind">${Object.keys(UNITS).map((k, i) => `<button class="${i ? '' : 'active'}" data-k="${k}">${k}</button>`).join('')}</div>
            <div class="conv mt"><input type="number" id="u-amt" value="1" step="any" aria-label="Value"><select id="u-from" aria-label="From unit"></select><button class="icon-btn swap" id="u-swap" aria-label="Swap units">⇄</button><select id="u-to" aria-label="To unit"></select></div>
            <div class="big-out" id="u-out"></div>
            <div class="unit-grid" id="u-all"></div>
          </div>
        </div>
        <div class="grid-2 top mt">
          <div class="card">
            <div class="card-h"><h3>📦 CBM &amp; chargeable weight</h3></div>
            <div class="form-grid four">
              <label class="field"><span>Length cm</span><input type="number" id="k-l" value="120"></label><label class="field"><span>Width cm</span><input type="number" id="k-w" value="80"></label>
              <label class="field"><span>Height cm</span><input type="number" id="k-h" value="100"></label><label class="field"><span>Pieces</span><input type="number" id="k-n" value="10"></label>
              <label class="field"><span>Gross kg / piece</span><input type="number" id="k-kg" value="180"></label>
            </div>
            <div class="calc-out" id="k-out"></div>
          </div>
          <div class="card">
            <div class="card-h"><h3>🧮 How many fit in a container?</h3></div>
            <div class="form-grid four">
              <label class="field"><span>Carton L cm</span><input type="number" id="f-l" value="60"></label><label class="field"><span>W cm</span><input type="number" id="f-w" value="40"></label>
              <label class="field"><span>H cm</span><input type="number" id="f-h" value="40"></label><label class="field"><span>kg / carton</span><input type="number" id="f-kg" value="12"></label>
            </div>
            <label class="check"><input type="checkbox" id="f-rot" checked> allow rotating cartons</label>
            <div class="table-wrap"><table class="table mt" id="f-out"></table></div>
          </div>
        </div>
        <div class="card mt"><div class="card-h"><h3>📘 Incoterms® 2020 cheat-sheet</h3><span class="muted small">tap a term</span></div>
          <div class="inco">${Object.entries(INCO).map(([k, [n, d, m]]) => `<button class="inco-card" data-k="${k}"><b>${k}</b><span>${n}</span><small>${m === 'Sea' ? '🚢 sea only' : '🌐 any mode'}</small></button>`).join('')}</div>
          <p id="inco-info" class="inco-info">Pick a term to see who pays and who carries the risk.</p></div>`;

      /* currency */
      const cv = () => {
        const a = A.num(A.$('#c-amt', el).value), f = A.$('#c-from', el).value, t = A.$('#c-to', el).value;
        const r = A.convert(a, f, t);
        A.$('#c-out', el).innerHTML = `${A.money(a, f)} = <b>${A.money(r, t)}</b><small>1 ${f} = ${A.fmtNum(A.convert(1, f, t), 6)} ${t} · 1 ${t} = ${A.fmtNum(A.convert(1, t, f), 6)} ${f}</small>`;
        A.$('#c-src', el).textContent = A.db.settings.ratesLive ? `Live mid-market rates · updated ${new Date(A.db.settings.ratesAt).toLocaleString()} · source: open.er-api.com` : 'Using approximate built-in rates. Press "Live rates" for today\'s numbers.';
        A.$('#c-quick', el).innerHTML = ['USD', 'EUR', 'GBP', 'AED', 'CNY', 'ETB', 'BDT', 'INR'].filter(c => c !== f).map(c => `<div><small>${c}</small><b>${A.fmtNum(A.convert(a, f, c), 2)}</b></div>`).join('');
      };
      ['#c-amt', '#c-from', '#c-to'].forEach(s => A.$(s, el).oninput = cv);
      A.$('#c-swap', el).onclick = () => { const f = A.$('#c-from', el), t = A.$('#c-to', el); [f.value, t.value] = [t.value, f.value]; cv(); };
      A.$('#live', el).onclick = async e => { e.target.disabled = true; try { await A.fetchRates(); A.toast('Live exchange rates updated', 'ok'); cv(); } catch (err) { A.toast('Could not fetch live rates: ' + err.message, 'error'); } e.target.disabled = false; };
      A.$('#basecur', el).onchange = e => { A.db.settings.baseCurrency = e.target.value; A.save(); A.toast(`Base currency set to ${e.target.value}`, 'ok'); A.refreshChrome && A.refreshChrome(); };
      cv();

      /* units */
      let kind = 'Weight';
      const fillUnits = () => {
        const opts = Object.keys(UNITS[kind]).map(u => `<option>${u}</option>`).join('');
        A.$('#u-from', el).innerHTML = opts; A.$('#u-to', el).innerHTML = opts; A.$('#u-to', el).selectedIndex = Math.min(2, Object.keys(UNITS[kind]).length - 1); uv();
      };
      const uv = () => {
        const a = A.num(A.$('#u-amt', el).value), f = A.$('#u-from', el).value, t = A.$('#u-to', el).value, U = UNITS[kind];
        A.$('#u-out', el).innerHTML = `${A.fmtNum(a, 4)} ${esc(f)} = <b>${A.fmtNum(a * U[f] / U[t], 6)} ${esc(t)}</b>`;
        A.$('#u-all', el).innerHTML = Object.keys(U).filter(u => u !== f).map(u => `<div><small>${esc(u)}</small><b>${A.fmtNum(a * U[f] / U[u], 4)}</b></div>`).join('');
      };
      A.$('#u-kind', el).onclick = e => { const b = e.target.closest('[data-k]'); if (!b) return; kind = b.dataset.k; A.$$('#u-kind button', el).forEach(x => x.classList.toggle('active', x === b)); fillUnits(); };
      ['#u-amt', '#u-from', '#u-to'].forEach(s => A.$(s, el).oninput = uv);
      A.$('#u-swap', el).onclick = () => { const f = A.$('#u-from', el), t = A.$('#u-to', el); [f.value, t.value] = [t.value, f.value]; uv(); };
      fillUnits();

      /* cbm */
      const kv = () => {
        const g = id => A.num(A.$(id, el).value);
        const n = g('#k-n'), cbm = g('#k-l') * g('#k-w') * g('#k-h') / 1e6 * n, kg = g('#k-kg') * n;
        const air = cbm * 1e6 / 6000, courier = cbm * 1e6 / 5000, sea = Math.max(cbm, kg / 1000);
        A.$('#k-out', el).innerHTML = `
          <div><small>Total volume</small><b>${A.fmtNum(cbm, 3)} m³</b><span>${A.fmtNum(cbm * 35.3147, 1)} ft³</span></div>
          <div><small>Gross weight</small><b>${A.fmtNum(kg, 1)} kg</b><span>${A.fmtNum(kg * 2.20462, 1)} lb</span></div>
          <div><small>✈️ Air chargeable (÷6000)</small><b>${A.fmtNum(Math.max(kg, air), 1)} kg</b><span>${air > kg ? 'volumetric applies' : 'actual weight applies'}</span></div>
          <div><small>📮 Courier chargeable (÷5000)</small><b>${A.fmtNum(Math.max(kg, courier), 1)} kg</b></div>
          <div><small>🚢 LCL freight tons (W/M)</small><b>${A.fmtNum(sea, 3)}</b><span>bill on ${cbm >= kg / 1000 ? 'volume' : 'weight'}</span></div>
          <div><small>Density</small><b>${A.fmtNum(cbm ? kg / cbm : 0, 0)} kg/m³</b><span>${cbm && kg / cbm < 167 ? 'light/bulky cargo' : 'dense cargo'}</span></div>`;
      };
      A.$$('[id^=k-]', el).forEach(i => i.oninput = kv); kv();

      /* fit */
      const fv = () => {
        const g = id => A.num(A.$(id, el).value);
        const l = g('#f-l'), w = g('#f-w'), h = g('#f-h'), kg = g('#f-kg'), rot = A.$('#f-rot', el).checked;
        if (!l || !w || !h) { A.$('#f-out', el).innerHTML = ''; return; }
        const orients = rot ? [[l, w, h], [w, l, h], [l, h, w], [h, l, w], [w, h, l], [h, w, l]] : [[l, w, h], [w, l, h]];
        A.$('#f-out', el).innerHTML = `<thead><tr><th>Equipment</th><th class="r">Cartons</th><th class="r">Weight</th><th>Limit</th></tr></thead><tbody>${Object.entries(A.CONTAINERS).filter(([k]) => k !== 'LCL').map(([k, C]) => {
          const best = Math.max(...orients.map(([a, b, c]) => Math.floor(C.l / a) * Math.floor(C.w / b) * Math.floor(C.h / c)));
          const byKg = kg ? Math.floor(C.kg / kg) : Infinity; const n = Math.min(best, byKg);
          return `<tr><td><b>${k}</b> <small class="muted">${esc(C.label)}</small></td><td class="r"><b>${A.fmtNum(n, 0)}</b></td><td class="r">${A.fmtNum(n * kg, 0)} kg</td><td>${byKg < best ? '<span class="badge warn">weight</span>' : '<span class="badge">space</span>'}</td></tr>`;
        }).join('')}</tbody>`;
      };
      A.$$('[id^=f-]', el).forEach(i => i.oninput = fv); fv();

      A.$('.inco', el).onclick = e => {
        const b = e.target.closest('[data-k]'); if (!b) return; const k = b.dataset.k, [n, d] = INCO[k]; const i = Object.keys(INCO).indexOf(k);
        A.$$('.inco-card', el).forEach(x => x.classList.toggle('active', x === b));
        const steps = ['Export clearance', 'Main carriage', 'Insurance', 'Import clearance & duty'];
        const seller = [i >= 1, i >= 4, ['CIF', 'CIP'].includes(k) || i >= 8, k === 'DDP'];
        A.$('#inco-info', el).innerHTML = `<b>${k} — ${n}.</b> ${d}<div class="who">${steps.map((s, j) => `<span class="${seller[j] ? 'seller' : 'buyer'}">${s}: <b>${seller[j] ? 'Seller' : 'Buyer'}</b></span>`).join('')}</div>`;
      };
    },
  };
})(window.App);
