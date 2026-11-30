/* Invoice reader: OCR (images / scanned PDFs), text PDFs, parse → review → sort into spreadsheet sheets */
(function (A) {
  'use strict';
  const { esc } = A;

  const TESSERACT = 'https://cdn.jsdelivr.net/npm/tesseract.js@5.1.1/dist/tesseract.min.js';
  const PDFJS = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js';
  const PDFJS_WORKER = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js';

  // Goods types first (so 'coffee table' is Furniture, not Food), then freight & logistics charges.
  A.GOODS_CATEGORIES = {
    'Furniture': /\bchairs?\b|\btables?\b|sofa|\bbed\b|wardrobe|cabinet|shelf|tv\s*stand|furniture|mattress/i,
    'Electronics & Appliances': /washing\s*machine|fridge|refrigerat|television|blender|microwave|electronic|appliance|air\s*cooler/i,
    'Footwear': /shoe(?!\s*rack)|sandal|slipper|footwear|\bboots?\b/i,
    'Textiles': /fabric|textile|bedsheet|blanket|cloth|garment|shirt|dress|towel|sharsh/i,
    'Household & Cleaning': /detergent|bleach|cleaner|dishwash|tissue/i,
    'Soap & Personal care': /soap|shampoo|lotion|perfume|toothpaste|diaper|cosmetic/i,
    'Household & Kitchen': /bucket|basin|kettle|flask|dinner\s*set|plates?\b|cups?\b|\bpots?\b|\bpans?\b|knife|knives|spoon|rack|stove|cookware|kitchen/i,
    'Home Décor': /wallpaper|carpet|\brugs?\b|vase|photo\s*frame|d[ée]cor|curtain/i,
    'Tools & Hardware': /\btools?\b|drill|hammer|screw|spanner|hardware/i,
    'Food & Grocery': /food|grocery|\brice\b|sugar|flour|tomato|beans|honey|peanut|chocolate|\bjam\b|candy|\bgum\b|milk|ketchup|oats|popcorn|\bdates\b|temri|juice|drink|biscuit|spice|\btea\b|coffee(?!\s*table)/i,
  };
  A.INV_CATEGORIES = {
    ...A.GOODS_CATEGORIES,
    'Ocean Freight': /ocean|sea\s*freight|\bfreight\b|bunker|\bbaf\b|\bcaf\b|\blss\b|\bebs\b|surcharge|\bpss\b|\bgri\b/i,
    'Air Freight': /\bair\b|awb|airline|chargeable/i,
    'Customs & Duties': /custom|duty|duties|\bvat\b|\bgst\b|tariff|clearance|broker|excise|import\s*tax/i,
    'Trucking & Haulage': /truck|haul|transport|delivery|cartage|drayage|inland|pick\s*-?up|trailer|lorry/i,
    'Port & Terminal': /\bthc\b|terminal|\bport\b|wharf|stevedor|demurrage|detention|quay|lift\s*on|lift\s*off|handling/i,
    'Warehousing': /warehouse|storage|\bcfs\b|stuffing|unstuffing|devanning|pallet|palletis|shrink|labell?ing/i,
    'Insurance': /insur|premium|cover\b|policy/i,
    'Documentation': /\bdoc|bill of lading|b\/l|\bbl\s*fee|telex|certificate|\bcoo\b|courier|seal\s*fee|admin/i,
  };
  A.categorize = text => Object.keys(A.INV_CATEGORIES).find(k => A.INV_CATEGORIES[k].test(text)) || 'Goods & Other';

  const SYMBOLS = { '$': 'USD', '€': 'EUR', '£': 'GBP', '¥': 'CNY', '₹': 'INR', '৳': 'BDT', 'Br': 'ETB', 'AED': 'AED', 'SAR': 'SAR' };
  const MONEY = '[$€£¥₹৳]?\\s?-?\\d{1,3}(?:[,\\s]\\d{3})*(?:\\.\\d{1,2})?|[$€£¥₹৳]?\\s?-?\\d+(?:\\.\\d{1,2})?';
  const money = s => A.num(String(s).replace(/\s/g, ''));

  A.parseInvoice = text => {
    const lines = text.split(/\r?\n/).map(l => l.replace(/[|]/g, ' ').replace(/\s{2,}/g, '  ').trim()).filter(Boolean);
    const all = lines.join('\n');
    const inv = { vendor: '', number: '', date: '', currency: '', total: 0, lines: [] };
    inv.vendor = (lines.find(l => /[A-Za-z]{3,}/.test(l) && !/invoice|tax|bill to|date|page/i.test(l)) || '').slice(0, 80);
    const no = all.match(/(?:invoice|inv|bill)[ \t]*(?:no\.?|number|num|#|ref)?[ \t]*[:#.\-]?[ \t]*((?=[A-Z\-\/]*\d)[A-Z0-9][A-Z0-9\-\/]{2,})/i); if (no) inv.number = no[1];
    const dt = all.match(/(\d{4}-\d{2}-\d{2}|\d{1,2}[\/.\-]\d{1,2}[\/.\-]\d{2,4}|\d{1,2}\s+(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.?\s+\d{4}|(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.?\s+\d{1,2},?\s+\d{4})/i);
    if (dt) { const d = new Date(dt[1].replace(/(\d{1,2})[\/.](\d{1,2})[\/.](\d{4})/, '$3-$2-$1')); inv.date = isNaN(d) ? dt[1] : A.isoDate(d); }
    const code = all.match(new RegExp(`\\b(${A.CURRENCIES.join('|')})\\b`)); if (code) inv.currency = code[1];
    if (!inv.currency) { const sym = Object.keys(SYMBOLS).find(k => all.includes(k)); inv.currency = sym ? SYMBOLS[sym] : A.base(); }

    const skip = /sub\s*-?total|total|balance|amount\s*due|vat\s*\d|tax\s*\d|paid|tel|phone|fax|iban|swift|account|bank|page\s*\d|invoice\s*(no|date|#)|due\s*date|p\.?o\.? box/i;
    const full = new RegExp(`^(.*?[A-Za-z].*?)\\s+(\\d+(?:\\.\\d+)?)\\s*(?:x|@|pcs|units?|nos?|kg|cbm|cntr|ctns?)?\\s+(${MONEY})\\s+(${MONEY})$`, 'i');
    const short = new RegExp(`^(.*?[A-Za-z].{2,}?)\\s+(${MONEY})$`, 'i');
    for (const l of lines) {
      if (skip.test(l)) continue;
      let m = l.match(full);
      if (m) { const qty = +m[2], up = money(m[3]), amt = money(m[4]); if (amt) { inv.lines.push({ desc: m[1].trim(), qty, unitPrice: up, amount: amt, category: A.categorize(m[1]) }); continue; } }
      m = l.match(short);
      if (m && /\d[.,]\d{2}$/.test(m[2]) && money(m[2]) !== 0) inv.lines.push({ desc: m[1].trim(), qty: 1, unitPrice: money(m[2]), amount: money(m[2]), category: A.categorize(m[1]) });
    }
    const totalRe = new RegExp(`(grand\\s*total|total\\s*(?:amount\\s*)?due|amount\\s*due|balance\\s*due|invoice\\s*total|total\\s*(?:${A.CURRENCIES.join('|')})?)\\s*[:\\-]?\\s*(?:${A.CURRENCIES.join('|')})?\\s*(${MONEY})`, 'gi');
    let best = null, mm; while ((mm = totalRe.exec(all))) { const pri = /grand|due|balance|invoice/i.test(mm[1]) ? 2 : 1; const v = money(mm[2]); if (v && (!best || pri >= best.pri)) best = { v, pri }; }
    const sum = inv.lines.reduce((a, l) => a + l.amount, 0);
    inv.total = best ? best.v : A.round(sum);
    inv.check = best && inv.lines.length ? Math.abs(sum - best.v) < 0.02 * best.v + 0.01 ? 'ok' : 'mismatch' : 'unknown';
    return inv;
  };

  const SAMPLE = `RED SEA LOGISTICS FZE
Jebel Ali Free Zone, Dubai, UAE
TAX INVOICE
Invoice No: RSL-INV-40871
Invoice Date: 14 Nov 2026
Bill To: CargoPilot Logistics
Currency: USD
Description                     Qty   Unit Price    Amount
Ocean freight DJIBOUTI-HAMBURG 20GP   1   1,950.00   1,950.00
Bunker adjustment factor (BAF)   1   310.00   310.00
Terminal handling charge THC origin   1   185.00   185.00
Bill of Lading documentation fee   1   65.00   65.00
Customs clearance & broker fee   1   120.00   120.00
Trucking Modjo dry port to Djibouti   2   310.00   620.00
Cargo insurance premium   1   88.50   88.50
Warehouse storage 3 days   3   25.00   75.00
Subtotal   3,413.50
VAT 0%   0.00
Grand Total USD 3,413.50
Bank: Example Bank · IBAN AE00 0000 0000 0000`;

  A.views.invoices = {
    title: 'Invoice reader',
    render(el) {
      el.innerHTML = `
        <div class="grid-2 top">
          <div class="card">
            <div class="card-h"><h3>📄 Read an invoice</h3><span class="muted small">photo · scan · PDF · text</span></div>
            <label class="drop" id="drop" tabindex="0">
              <input type="file" id="file" accept="image/*,application/pdf,.txt,.csv" hidden>
              <div class="drop-ico">📥</div><b>Drop an invoice here</b><span>or click to choose · JPG, PNG, PDF, TXT</span>
            </label>
            <div class="row mt"><label class="btn ghost" for="cam">📷 Take photo<input type="file" id="cam" accept="image/*" capture="environment" hidden></label>
              <button class="btn ghost" id="sample">✨ Try a sample</button><button class="btn ghost" id="paste">📋 Paste text</button>
              <label class="check"><input type="checkbox" id="enh" checked> Auto-enhance scans</label></div>
            <div id="ocr-status" class="ocr-status" hidden><div class="spinner"></div><span>Reading…</span><div class="meter"><i></i></div></div>
            <div id="preview" class="inv-preview"></div>
          </div>
          <div class="card" id="review">${A.empty('🧠', 'Upload an invoice and I\'ll pull out the vendor, number, date, currency, total and every line — then sort each charge into a category sheet.')}</div>
        </div>
        <div class="card mt">
          <div class="card-h"><h3>🗂️ Invoice register</h3>
            <div class="row"><select id="inv-sort" class="sort-sel" aria-label="Sort register"><option value="new">Newest first</option><option value="old">Oldest first</option><option value="vendor">Supplier A–Z</option><option value="amt">Largest amount</option></select><select id="cat-filter" aria-label="Filter category"><option value="">All categories</option>${[...Object.keys(A.INV_CATEGORIES), 'Goods & Other'].map(c => `<option>${c}</option>`).join('')}</select>
            <button class="btn primary" id="xlsx">⬇ Export sorted sheets (.xlsx)</button><button class="btn ghost" id="csv">CSV</button><label class="btn ghost" title="Load a consignment file (.json) with many invoices and shipping marks">📥 Import consignment<input type="file" id="imp" accept=".json,application/json" hidden></label></div></div>
          <div id="register"></div>
          <div class="grid-2 mt"><div><h4>Spend by category (${esc(A.base())})</h4><div class="chart-box sm"><canvas id="cat-chart"></canvas></div></div><div id="cat-table"></div></div>
        </div>`;

      const status = A.$('#ocr-status', el);
      const setStatus = (txt, pct) => { status.hidden = !txt; if (txt) { A.$('span', status).textContent = txt; A.$('.meter i', status).style.width = (pct ?? 0) + '%'; } };

      const handle = async file => {
        if (!file) return;
        try {
          let text = '', thumb = '';
          if (file.type === 'application/pdf' || /\.pdf$/i.test(file.name)) {
            setStatus('Opening PDF…', 5);
            await A.loadScript(PDFJS); pdfjsLib.GlobalWorkerOptions.workerSrc = PDFJS_WORKER;
            const pdf = await pdfjsLib.getDocument({ data: await file.arrayBuffer() }).promise;
            for (let p = 1; p <= Math.min(pdf.numPages, 5); p++) {
              const page = await pdf.getPage(p); const tc = await page.getTextContent();
              text += groupLines(tc.items) + '\n';
              if (p === 1) { const c = await renderPage(page, 2); thumb = c.toDataURL('image/jpeg', .7); if (text.trim().length < 20) { setStatus('Scanned PDF — running OCR…', 10); text = await ocr(c, setStatus); } }
            }
          } else if (file.type.startsWith('image/')) {
            const url = await A.fileToDataURL(file); thumb = (await A.compressImage(url, 900, .7)).url;
            const src = A.$('#enh', el).checked ? await A.enhanceForOCR(url) : url;
            text = await ocr(src, setStatus);
          } else { text = await file.text(); }
          setStatus('');
          showReview(A.parseInvoice(text), text, thumb);
        } catch (e) { setStatus(''); A.toast(e.message || 'Could not read that file', 'error'); console.error(e); }
      };

      const drop = A.$('#drop', el);
      A.$('#file', el).onchange = e => handle(e.target.files[0]);
      A.$('#cam', el).onchange = e => handle(e.target.files[0]);
      drop.addEventListener('dragover', e => { e.preventDefault(); drop.classList.add('over'); });
      drop.addEventListener('dragleave', () => drop.classList.remove('over'));
      drop.addEventListener('drop', e => { e.preventDefault(); drop.classList.remove('over'); handle(e.dataTransfer.files[0]); });
      drop.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') A.$('#file', el).click(); });
      A.$('#sample', el).onclick = () => showReview(A.parseInvoice(SAMPLE), SAMPLE, '');
      A.$('#paste', el).onclick = () => A.modal({ title: 'Paste invoice text', body: '<textarea id="pt" rows="12" style="width:100%" placeholder="Paste the text of an invoice or email…"></textarea>', actions: [{ label: 'Cancel', cls: 'ghost' }, { label: 'Read it', cls: 'primary', onClick: m => { const t = A.$('#pt', m).value; if (t.trim()) showReview(A.parseInvoice(t), t, ''); } }] });

      function showReview(inv, raw, thumb) {
        const rv = A.$('#review', el);
        A.$('#preview', el).innerHTML = thumb ? `<img src="${thumb}" alt="Invoice preview">` : '';
        inv.lines = inv.lines.length ? inv.lines : [{ desc: '', qty: 1, unitPrice: 0, amount: inv.total, category: 'Goods & Other' }];
        const cats = [...Object.keys(A.INV_CATEGORIES), 'Goods & Other'];
        const draw = () => {
          const sum = inv.lines.reduce((a, l) => a + (+l.amount || 0), 0);
          rv.innerHTML = `<div class="card-h"><h3>🧠 What I found</h3>${inv.check === 'ok' ? '<span class="badge ok">✓ lines add up to total</span>' : inv.check === 'mismatch' ? '<span class="badge warn">⚠ lines ≠ total, please check</span>' : ''}</div>
            <div class="form-grid">${A.field('Vendor', 'vendor', inv.vendor)}${A.field('Invoice no.', 'number', inv.number)}${A.field('Date', 'date', inv.date, { type: 'date' })}
              ${A.field('Currency', 'currency', inv.currency, { options: A.currencyOptions() })}${A.field('Total', 'total', inv.total, { type: 'number', step: 'any' })}
              ${A.field('Link to shipment', 'shipmentId', inv.shipmentId || '', { options: [['', '— none —'], ...A.db.shipments.map(s => [s.id, `${s.ref} · ${A.portShort(s.origin)}→${A.portShort(s.destination)}`])] })}</div>
            <div class="table-wrap mt"><table class="table edit"><thead><tr><th>Line</th><th class="r">Qty</th><th class="r">Amount</th><th>Sheet / category</th><th></th></tr></thead><tbody>
            ${inv.lines.map((l, i) => `<tr data-i="${i}"><td><input data-f="desc" class="w-l" value="${esc(l.desc)}" aria-label="Description"></td><td><input data-f="qty" type="number" step="any" class="w-s r" value="${l.qty}" aria-label="Qty"></td><td><input data-f="amount" type="number" step="any" class="w-m r" value="${l.amount}" aria-label="Amount"></td>
              <td><select data-f="category" aria-label="Category">${cats.map(c => `<option ${c === l.category ? 'selected' : ''}>${c}</option>`).join('')}</select></td><td><button class="icon-btn" data-rm="${i}" aria-label="Remove">✕</button></td></tr>`).join('')}
            </tbody><tfoot><tr><td><button class="btn ghost sm" id="addl">＋ line</button></td><td></td><td class="r"><b>${A.fmtNum(sum)}</b></td><td colspan="2" class="muted small">${A.round(sum) !== A.round(inv.total) ? `differs from total by ${A.fmtNum(inv.total - sum)}` : 'matches total ✓'}</td></tr></tfoot></table></div>
            <details class="mt"><summary>Raw text read from the document</summary><pre class="raw">${esc(raw)}</pre></details>
            <div class="row mt"><button class="btn primary" id="save-inv">💾 Save to register</button><label class="check"><input type="checkbox" id="post" ${inv.shipmentId ? 'checked' : ''}> also post as costs on the linked shipment</label></div>`;
          A.bind(rv, inv, (p) => { if (p === 'shipmentId') A.$('#post', rv).checked = !!inv.shipmentId; });
        };
        draw();
        rv.oninput = rv.onchange = e => { const tr = e.target.closest('[data-i]'); if (!tr) return; const l = inv.lines[+tr.dataset.i]; const f = e.target.dataset.f; l[f] = ['qty', 'amount'].includes(f) ? +e.target.value : e.target.value; if (f === 'desc' && e.type === 'change') { l.category = A.categorize(l.desc); draw(); } };
        rv.onclick = e => {
          if (e.target.id === 'addl') { inv.lines.push({ desc: '', qty: 1, unitPrice: 0, amount: 0, category: 'Goods & Other' }); draw(); }
          const rm = e.target.closest('[data-rm]'); if (rm) { inv.lines.splice(+rm.dataset.rm, 1); draw(); }
          if (e.target.id === 'save-inv') {
            inv.total = +inv.total || inv.lines.reduce((a, l) => a + (+l.amount || 0), 0);
            const rec = { id: A.uid('i'), vendor: inv.vendor, number: inv.number, date: inv.date, currency: inv.currency, total: inv.total, shipmentId: inv.shipmentId || '', lines: inv.lines.filter(l => l.desc || l.amount), createdAt: new Date().toISOString(), thumb: thumb ? thumb.slice(0, 120000) : '' };
            A.db.invoices.unshift(rec);
            const s = A.shipment(rec.shipmentId);
            if (s && A.$('#post', rv).checked) { rec.lines.forEach(l => s.costs.push({ label: `${rec.vendor}: ${l.desc}`.slice(0, 90), amount: l.amount, currency: rec.currency, invoiceId: rec.id, category: l.category })); A.toast(`Posted ${rec.lines.length} cost line(s) to ${s.ref}`, 'ok'); }
            A.log(`Read invoice ${rec.number || ''} from ${rec.vendor}`, '📄'); A.save();
            rv.innerHTML = A.empty('✅', `Saved <b>${esc(rec.vendor)}</b> — ${A.money(rec.total, rec.currency)}. Charges sorted into ${new Set(rec.lines.map(l => l.category)).size} sheet(s).`);
            A.$('#preview', el).innerHTML = ''; register();
          }
        };
      }

      const allLines = cat => A.db.invoices.flatMap(inv => inv.lines.filter(l => !cat || l.category === cat).map(l => ({ inv, l })));
      const register = () => {
        const cat = A.$('#cat-filter', el).value;
        const sort = A.$('#inv-sort', el).value;
        const cmp = { new: (a, b) => (b.date || '').localeCompare(a.date || ''), old: (a, b) => (a.date || '9999').localeCompare(b.date || '9999'), vendor: (a, b) => a.vendor.localeCompare(b.vendor) || (a.date || '').localeCompare(b.date || ''), amt: (a, b) => A.convert(b.total, b.currency) - A.convert(a.total, a.currency) }[sort];
        const invs = A.db.invoices.filter(i => !cat || i.lines.some(l => l.category === cat)).sort(cmp);
        A.$('#register', el).innerHTML = invs.length ? `<div class="table-wrap"><table class="table"><thead><tr><th></th><th>Vendor</th><th>No.</th><th>Date</th><th>Shipment</th><th>Sheets</th><th class="r">Total</th><th class="r">${esc(A.base())}</th><th></th></tr></thead><tbody>
          ${invs.map(i => `<tr><td>${i.thumb ? `<img class="thumb" src="${i.thumb}" alt="">` : '📄'}</td><td><b>${esc(i.vendor)}</b></td><td>${esc(i.number)}</td><td>${A.fmtDate(i.date)}</td><td>${i.shipmentId ? `<a href="#/shipment/${i.shipmentId}">${esc(A.shipment(i.shipmentId)?.ref || '')}</a>` : '—'}</td>
            <td>${[...new Set(i.lines.map(l => l.category))].map(c => `<span class="chip">${esc(c)}</span>`).join(' ')}</td><td class="r">${A.money(i.total, i.currency)}</td><td class="r">${A.money(A.convert(i.total, i.currency))}</td><td><button class="icon-btn" data-del="${i.id}" aria-label="Delete invoice">🗑</button></td></tr>`).join('')}</tbody></table></div>` : A.empty('🗃️', 'No invoices yet.');
        const byCat = {}; allLines('').forEach(({ inv, l }) => byCat[l.category] = (byCat[l.category] || 0) + A.convert(l.amount, inv.currency));
        const ents = Object.entries(byCat).sort((a, b) => b[1] - a[1]); const tot = ents.reduce((a, [, v]) => a + v, 0);
        A.$('#cat-table', el).innerHTML = `<table class="table"><tbody>${ents.map(([k, v], i) => `<tr><td><i class="sw" style="background:${A.palette()[i % 8]}"></i> ${esc(k)}</td><td class="r">${A.money(v)}</td><td class="r muted">${A.fmtNum(v / tot * 100, 1)}%</td></tr>`).join('')}</tbody><tfoot><tr><td>Total</td><td class="r">${A.money(tot)}</td><td></td></tr></tfoot></table>`;
        A.chart(A.$('#cat-chart', el), { type: 'doughnut', data: { labels: ents.map(e => e[0]), datasets: [{ data: ents.map(e => A.round(e[1])), backgroundColor: A.palette(), borderWidth: 0 }] }, options: { maintainAspectRatio: false, cutout: '62%', plugins: { legend: { display: false } } } });
      };
      register();
      A.$('#cat-filter', el).onchange = register; A.$('#inv-sort', el).onchange = register;
      A.$('#imp', el).onchange = async e => { const f = e.target.files[0]; e.target.value = ''; if (f) try { A.importConsignment(JSON.parse(await f.text()), register); } catch (err) { A.toast('Could not read that file: ' + err.message, 'error'); } };
      A.$('#register', el).onclick = async e => { const d = e.target.closest('[data-del]'); if (d && await A.confirm('Delete this invoice from the register? (Costs already posted to a shipment stay there.)')) { A.db.invoices = A.db.invoices.filter(i => i.id !== d.dataset.del); A.save(); register(); } };

      const rowsFor = cat => allLines(cat).map(({ inv, l }) => ({ Vendor: inv.vendor, 'Invoice no': inv.number, Date: inv.date, Shipment: A.shipment(inv.shipmentId)?.ref || '', Description: l.desc, Qty: l.qty, Amount: l.amount, Currency: inv.currency, [`Amount ${A.base()}`]: A.round(A.convert(l.amount, inv.currency)), Category: l.category }));
      A.$('#xlsx', el).onclick = () => {
        const sheets = {};
        const cats = [...new Set(allLines('').map(x => x.l.category))];
        sheets['Summary'] = cats.map(c => { const r = rowsFor(c); return { Category: c, Lines: r.length, [`Total ${A.base()}`]: A.round(r.reduce((a, x) => a + x[`Amount ${A.base()}`], 0)) }; });
        sheets['Invoices'] = [...A.db.invoices].sort((a, b) => (a.date || '9999').localeCompare(b.date || '9999') || a.vendor.localeCompare(b.vendor)).map(i => ({ Vendor: i.vendor, 'Invoice no': i.number, Date: i.date, Currency: i.currency, Total: i.total, [`Total ${A.base()}`]: A.round(A.convert(i.total, i.currency)), Shipment: A.shipment(i.shipmentId)?.ref || '', Lines: i.lines.length }));
        sheets['All lines'] = rowsFor('');
        cats.forEach(c => sheets[c] = rowsFor(c));
        A.exportSheets(`invoices-sorted-${A.isoDate()}.xlsx`, sheets);
      };
      if (A.pendingOCRFile) { const f = A.pendingOCRFile; A.pendingOCRFile = null; handle(f); }
      A.$('#csv', el).onclick = () => A.download(`invoice-lines-${A.isoDate()}.csv`, A.toCSV(rowsFor(A.$('#cat-filter', el).value)), 'text/csv');
    },
  };

  /* Import a consignment file: { marks:[..], currency, invoices:[{vendor, number, date, total, lines:[{desc, qty, unit, rate, amount, type, netKg, alloc}]}] } */
  A.importConsignment = (data, done) => {
    if (!Array.isArray(data.invoices)) throw new Error('No "invoices" list in this file');
    const cur = data.currency || 'AED'; const marks = data.marks || [];
    const fresh = data.invoices.filter(i => !A.db.invoices.some(x => x.vendor === i.vendor && x.number === i.number && x.date === (i.date || '')));
    const lines = data.invoices.reduce((n, i) => n + i.lines.length, 0);
    A.modal({ title: `Import ${data.consignment || 'consignment'}`, body: `<p><b>${data.invoices.length}</b> supplier documents, <b>${lines}</b> lines${marks.length ? `, marks <b>${esc(marks[0])}–${esc(marks[marks.length - 1])}</b>` : ''}. ${fresh.length < data.invoices.length ? `${data.invoices.length - fresh.length} already in your register will be skipped.` : ''}</p>
      <label class="check"><input type="checkbox" id="mk-ship" checked> Also create a shipment with a packing list split by mark</label>
      <div class="form-grid mt" id="ship-opts">${A.field('From', 'origin', data.route?.origin || 'AEJEA', { options: A.portOptions() })}${A.field('To', 'destination', data.route?.destination || 'ERMSW', { options: A.portOptions() })}${A.field('Client (owner of the goods)', 'client', data.client || '', { cls: 'span-2' })}${A.field('Loading / sailing date', 'etd', data.route?.loadDate || data.invoices.map(i => i.date).filter(Boolean).sort().at(-1) || A.isoDate(), { type: 'date' })}${A.field('Customer', 'customerId', A.customers()[0]?.id || '', { options: A.customers().map(c => [c.id, c.company]) })}${A.field('Mode', 'mode', 'Sea', { options: ['Sea', 'Air', 'Road'] })}</div>`,
      actions: [{ label: 'Cancel', cls: 'ghost' }, { label: 'Import', cls: 'primary', onClick: m => {
        const v = k => A.$(`[data-bind=${k}]`, m).value;
        let ship = null;
        if (A.$('#mk-ship', m).checked) {
          const PKG = { CTN: 'Cartons', CTNS: 'Cartons', BAG: 'Bags', ROLL: 'Rolls', ROL: 'Rolls', SET: 'Pieces', EA: 'Pieces', PCS: 'Pieces' };
          const items = [];
          data.invoices.forEach(inv => inv.lines.forEach(l => {
            const base = { desc: l.desc, hs: l.hs || '', pkg: PKG[String(l.unit).toUpperCase()] || 'Pieces', netKg: l.netKg || 0, grossKg: l.grossKg || 0, l: 0, w: 0, h: 0, unitValue: A.round(A.convert(l.rate, inv.currency || cur, 'USD')), supplier: `${inv.vendor} ${inv.number}` };
            let alloc = l.alloc; if (!alloc && marks.length && l.qty % marks.length === 0) alloc = Object.fromEntries(marks.map(mk => [mk, l.qty / marks.length]));
            if (alloc) Object.entries(alloc).forEach(([mk, q]) => items.push({ ...base, qty: q, mark: mk })); else items.push({ ...base, qty: l.qty, mark: '' });
          }));
          ship = { id: A.uid('s'), ref: A.nextRef(), customerId: v('customerId'), mode: v('mode'), status: 'Booked', origin: v('origin'), destination: v('destination'), vessel: '', voyage: '', containerType: data.route?.container || '20GP', containerNo: '', sealNo: '', incoterm: 'EXW', billCurrency: cur,
            etd: v('etd'), eta: A.isoDate(A.addDays(v('etd'), 14)), shipper: { name: A.db.settings.company.name, address: data.deliverTo || '' }, consignee: { name: v('client'), address: '' }, notify: { name: 'Same as consignee', address: '' },
            goods: data.consignment || 'General merchandise', marks: marks.length ? `${marks[0]}–${marks[marks.length - 1]}` : '', freightTerms: 'Prepaid', items,
            revenue: (data.services || []).map(x => ({ label: x.label, amount: +x.amount || 0, currency: x.currency || cur })), costs: (data.directCosts || []).map(x => ({ label: x.label, amount: +x.amount || 0, currency: x.currency || cur })), payments: (data.payments || []).map(x => ({ note: x.note || '', date: x.date || '', amount: +x.amount || 0, currency: x.currency || cur })),
            events: [{ id: A.uid('e'), status: 'Booked', at: new Date().toISOString(), location: A.portShort(v('origin')), note: 'Created from consignment import' }], messages: [], createdAt: new Date().toISOString() };
          A.db.shipments.push(ship);
        }
        fresh.forEach(inv => A.db.invoices.unshift({ id: A.uid('i'), vendor: inv.vendor, number: inv.number, date: inv.date || '', currency: inv.currency || cur, total: inv.total, shipmentId: ship?.id || '', doc: inv.doc, createdAt: new Date().toISOString(),
          lines: inv.lines.map(l => ({ desc: l.desc, qty: l.qty, unitPrice: l.rate, amount: l.amount, category: l.type && A.INV_CATEGORIES[l.type] ? l.type : A.categorize(l.desc) })) }));
        A.log(`Imported ${fresh.length} invoice(s)${ship ? ' → ' + ship.ref : ''}`, '📥'); A.save(); done && done();
        A.toast(`Imported ${fresh.length} invoice(s)${ship ? ` and created ${ship.ref} — open it for per-mark packing lists` : ''}`, 'ok', 5000);
        if (ship) setTimeout(() => location.hash = `#/shipment/${ship.id}?tab=money`, 600);
      } }] });
    const cb = A.$('#mk-ship'); cb.onchange = () => A.$('#ship-opts').hidden = !cb.checked;
  };

  async function ocr(src, setStatus) {
    setStatus('Loading OCR engine (first time takes a moment)…', 3);
    await A.loadScript(TESSERACT);
    const { data } = await Tesseract.recognize(src, 'eng', { logger: m => { if (m.status) setStatus(m.status.replace(/^\w/, c => c.toUpperCase()) + '…', Math.round((m.progress || 0) * 100)); } });
    return data.text;
  }
  async function renderPage(page, scale) {
    const vp = page.getViewport({ scale }); const c = document.createElement('canvas'); c.width = vp.width; c.height = vp.height;
    await page.render({ canvasContext: c.getContext('2d'), viewport: vp }).promise; return c;
  }
  function groupLines(items) { // rebuild visual lines from PDF text runs
    const rows = [];
    items.forEach(it => { const y = Math.round(it.transform[5]); let r = rows.find(r => Math.abs(r.y - y) < 3); if (!r) rows.push(r = { y, parts: [] }); r.parts.push({ x: it.transform[4], s: it.str }); });
    return rows.sort((a, b) => b.y - a.y).map(r => r.parts.sort((a, b) => a.x - b.x).map(p => p.s).join('  ')).join('\n');
  }

  /* spreadsheet export (SheetJS) with CSV fallback */
  A.toCSV = rows => { if (!rows.length) return ''; const k = Object.keys(rows[0]); const q = v => `"${String(v ?? '').replace(/"/g, '""')}"`; return [k.map(q).join(','), ...rows.map(r => k.map(x => q(r[x])).join(','))].join('\n'); };
  A.exportSheets = (filename, sheets) => {
    if (!window.XLSX) { A.toast('Spreadsheet library unavailable offline — downloading CSV instead', 'error'); const first = Object.values(sheets)[0] || []; return A.download(filename.replace(/\.xlsx$/, '.csv'), A.toCSV(first), 'text/csv'); }
    const wb = XLSX.utils.book_new();
    Object.entries(sheets).forEach(([name, rows]) => {
      const ws = XLSX.utils.json_to_sheet(rows.length ? rows : [{ Note: 'No data' }]);
      ws['!cols'] = Object.keys(rows[0] || { Note: 1 }).map(k => ({ wch: Math.min(48, Math.max(k.length, ...rows.map(r => String(r[k] ?? '').length)) + 2) }));
      XLSX.utils.book_append_sheet(wb, ws, name.replace(/[\\/?*[\]:]/g, '-').slice(0, 31));
    });
    XLSX.writeFile(wb, filename); A.toast(`Exported ${Object.keys(sheets).length} sheet(s) → ${filename}`, 'ok');
  };
})(window.App);
