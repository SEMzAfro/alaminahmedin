#!/usr/bin/env node
/*
 * Build a sorted invoice register + one packing list per shipping mark from a consignment JSON.
 *   node tools/build-consignment.js private/evergate-feb-2025.json private/out
 * Needs the `xlsx` package (npm i xlsx@0.18.5) for the Excel workbook; the HTML packing lists need nothing.
 *
 * Allocation rules per invoice line:
 *   1. line.alloc = { MARK: qty, ... }  → used as given
 *   2. qty divisible by the number of marks → split evenly
 *   3. otherwise → listed under "Needs a decision" and left off the mark packing lists
 */
'use strict';
const fs = require('fs');
const path = require('path');

const [, , input, outDir = 'private/out'] = process.argv;
if (!input) { console.error('usage: build-consignment.js <consignment.json> [outDir]'); process.exit(1); }
const data = JSON.parse(fs.readFileSync(input, 'utf8'));
const MARKS = data.marks; const CUR = data.currency || 'AED';
fs.mkdirSync(outDir, { recursive: true });

const r2 = n => Math.round((+n || 0) * 100) / 100;
const fmt = n => (+n || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

/* ---- flatten + allocate ---- */
const lines = []; const perMark = Object.fromEntries(MARKS.map(m => [m, []])); const unallocated = [];
data.invoices.forEach(inv => inv.lines.forEach((l, i) => {
  const row = { inv, l, n: i + 1 };
  lines.push(row);
  let alloc = l.alloc;
  if (!alloc && l.qty % MARKS.length === 0) alloc = Object.fromEntries(MARKS.map(m => [m, l.qty / MARKS.length]));
  if (!alloc) { unallocated.push(row); return; }
  Object.entries(alloc).forEach(([m, q]) => perMark[m] && perMark[m].push({ ...row, q, value: l.amount * q / l.qty }));
}));
const sum = (a, f) => a.reduce((s, x) => s + f(x), 0);
const byDate = [...data.invoices].sort((a, b) => (a.date || '9999').localeCompare(b.date || '9999') || a.vendor.localeCompare(b.vendor));
const types = [...new Set(lines.map(x => x.l.type))].sort();
const checks = [
  ...data.invoices.filter(i => i.check).map(i => ({ where: `${i.vendor} ${i.number}`, what: i.check })),
  ...lines.filter(x => x.l.check).map(x => ({ where: `${x.inv.vendor} ${x.inv.number} · line ${x.n}: ${x.l.desc}`, what: x.l.check })),
  ...data.invoices.filter(i => Math.abs(sum(i.lines, l => l.amount) - i.subtotal) > 0.5 && Math.abs(sum(i.lines, l => l.amount) - i.total) > 0.5)
    .map(i => ({ where: `${i.vendor} ${i.number}`, what: `Lines add to ${fmt(sum(i.lines, l => l.amount))} but invoice says ${fmt(i.total)}` })),
];

/* ---- Excel workbook ---- */
let XLSX = null; try { XLSX = require('xlsx'); } catch { console.warn('xlsx not installed — skipping .xlsx (HTML still built)'); }
if (XLSX) {
  const wb = XLSX.utils.book_new();
  const add = (name, rows) => {
    const ws = XLSX.utils.json_to_sheet(rows.length ? rows : [{ Note: 'Nothing here' }]);
    const keys = Object.keys(rows[0] || { Note: 1 });
    ws['!cols'] = keys.map(k => ({ wch: Math.min(60, Math.max(k.length, ...rows.map(r => String(r[k] ?? '').length)) + 2) }));
    XLSX.utils.book_append_sheet(wb, ws, name.replace(/[\\/?*[\]:]/g, '-').slice(0, 31));
  };
  const invRow = i => ({ Date: i.date || '(no date)', Supplier: i.vendor, 'Doc type': i.doc, 'Invoice no': i.number, Buyer: i.buyer, Lines: i.lines.length,
    [`Subtotal ${CUR}`]: r2(i.subtotal), [`VAT ${CUR}`]: r2(i.vat), [`Total ${CUR}`]: r2(i.total), Paid: i.paid === true ? 'Yes' : i.paid === false ? 'No / proforma' : '?', 'Mark on invoice': i.markOnInvoice, Photos: (i.photos || []).join(', ') });
  const totals = { sub: sum(data.invoices, i => i.subtotal), vat: sum(data.invoices, i => i.vat), tot: sum(data.invoices, i => i.total) };

  add('Summary', [
    { Item: 'Consignment', Value: data.consignment }, { Item: 'Marks', Value: MARKS.join(', ') }, { Item: 'Deliver to', Value: data.deliverTo },
    { Item: 'Supplier documents', Value: data.invoices.length }, { Item: 'Invoice lines', Value: lines.length },
    { Item: `Goods value excl. VAT (${CUR})`, Value: r2(totals.sub) }, { Item: `VAT (${CUR})`, Value: r2(totals.vat) }, { Item: `Grand total (${CUR})`, Value: r2(totals.tot) },
    { Item: 'Lines needing a decision', Value: unallocated.length }, { Item: 'Items to double-check', Value: checks.length },
    ...types.map(t => ({ Item: `  ${t} (${CUR}, excl. VAT)`, Value: r2(sum(lines.filter(x => x.l.type === t), x => x.l.amount)) })),
  ]);
  add('Register by date', [...byDate.map(invRow), { Date: 'TOTAL', [`Subtotal ${CUR}`]: r2(totals.sub), [`VAT ${CUR}`]: r2(totals.vat), [`Total ${CUR}`]: r2(totals.tot) }]);
  add('Register by supplier', [...data.invoices].sort((a, b) => a.vendor.localeCompare(b.vendor) || (a.date || '').localeCompare(b.date || '')).map(invRow));
  const lineRow = x => ({ Date: x.inv.date, Supplier: x.inv.vendor, 'Invoice no': x.inv.number, '#': x.n, Description: x.l.desc, 'Goods type': x.l.type, Qty: x.l.qty, Unit: x.l.unit, [`Rate ${CUR}`]: x.l.rate, [`Amount ${CUR}`]: r2(x.l.amount), 'Check': x.l.check || '' });
  add('All lines', lines.map(lineRow));
  types.forEach(t => add(t, lines.filter(x => x.l.type === t).map(lineRow)));
  MARKS.forEach(m => {
    const rows = perMark[m];
    add(`Packing ${m}`, [...rows.map((x, i) => ({ '#': i + 1, Description: x.l.desc, Qty: x.q, Unit: x.l.unit, 'Net kg': x.l.netKg ? r2(x.l.netKg * x.q) : '', 'Gross kg': x.l.grossKg ? r2(x.l.grossKg * x.q) : '', Supplier: x.inv.vendor, 'Invoice no': x.inv.number, [`Value ${CUR}`]: r2(x.value) })),
      { Description: 'TOTAL', Qty: sum(rows, x => x.q), 'Net kg': r2(sum(rows, x => (x.l.netKg || 0) * x.q)), [`Value ${CUR}`]: r2(sum(rows, x => x.value)) }]);
  });
  add('Needs a decision', unallocated.map(x => ({ Supplier: x.inv.vendor, 'Invoice no': x.inv.number, Description: x.l.desc, Qty: x.l.qty, Unit: x.l.unit, [`Amount ${CUR}`]: x.l.amount, Why: x.l.check || `Qty ${x.l.qty} does not divide evenly over ${MARKS.length} marks` })));
  add('Double-check', checks.map(c => ({ Where: c.where, 'What to check': c.what })));
  const xf = path.join(outDir, 'register-and-packing-lists.xlsx'); XLSX.writeFile(wb, xf); console.log('wrote', xf);
}

/* ---- printable HTML: one packing list per mark (page break between) ---- */
const page = m => {
  const rows = perMark[m]; const net = sum(rows, x => (x.l.netKg || 0) * x.q);
  return `<section class="pl"><header><div><h1>PACKING LIST</h1><p>${esc(data.consignment)}</p></div><div class="mark">${esc(m)}</div></header>
  <table class="kv"><tr><td>Shipping mark</td><td><b>${esc(m)}</b> (one of ${MARKS.length}: ${esc(MARKS.join(', '))})</td></tr><tr><td>Deliver to</td><td>${esc(data.deliverTo)}</td></tr><tr><td>Date</td><td>${new Date().toISOString().slice(0, 10)}</td></tr></table>
  <table class="t"><thead><tr><th>#</th><th>Description of goods</th><th class="r">Qty</th><th>Unit</th><th class="r">Net kg</th><th>Supplier · invoice</th><th class="r">Value ${CUR}</th></tr></thead>
  <tbody>${rows.map((x, i) => `<tr><td>${i + 1}</td><td>${esc(x.l.desc)}</td><td class="r">${x.q}</td><td>${esc(x.l.unit)}</td><td class="r">${x.l.netKg ? fmt(x.l.netKg * x.q) : ''}</td><td class="s">${esc(x.inv.vendor)} · ${esc(x.inv.number)}</td><td class="r">${fmt(x.value)}</td></tr>`).join('')}</tbody>
  <tfoot><tr><td></td><td>TOTAL — ${rows.length} lines</td><td class="r">${sum(rows, x => x.q)}</td><td></td><td class="r">${net ? fmt(net) : ''}</td><td></td><td class="r">${fmt(sum(rows, x => x.value))}</td></tr></tfoot></table>
  <p class="note">Net kg shown only where the pack size states it. Weigh each package and add gross weight before handing over.</p>
  <footer><div>Packed by<span></span></div><div>Checked by<span></span></div></footer></section>`;
};
const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Packing lists ${esc(MARKS[0])}–${esc(MARKS[MARKS.length - 1])}</title>
<style>body{font:13px/1.45 system-ui,sans-serif;color:#111;background:#eef2f3;margin:0;padding:16px}.pl{background:#fff;max-width:900px;margin:0 auto 24px;padding:28px 32px;box-shadow:0 2px 12px rgba(0,0,0,.1)}
header{display:flex;justify-content:space-between;align-items:center;border-bottom:3px solid #0b6e79;padding-bottom:10px;margin-bottom:12px}h1{margin:0;font-size:22px;letter-spacing:.05em}header p{margin:2px 0 0;color:#555}
.mark{font-size:40px;font-weight:900;border:4px solid #111;padding:2px 18px;border-radius:8px}.kv td{padding:2px 12px 2px 0;vertical-align:top}.kv td:first-child{color:#555}
.t{width:100%;border-collapse:collapse;margin-top:12px}.t th,.t td{border:1px solid #333;padding:5px 7px;vertical-align:top}.t th{background:#eef4f5;font-size:11px;text-transform:uppercase;text-align:left}.t tfoot td{font-weight:700;background:#f5f5f5}
.r{text-align:right}.s{font-size:11px;color:#444}.note{font-size:11px;color:#555}footer{display:grid;grid-template-columns:1fr 1fr;gap:40px;margin-top:30px;font-size:11px;color:#444}footer span{display:block;border-bottom:1px solid #111;height:34px}
.todo{max-width:900px;margin:0 auto 24px;background:#fff8e6;border:1px solid #f0c36d;padding:16px 20px}.todo h2{margin:0 0 8px;font-size:16px}
@media(max-width:640px){.pl{padding:16px}.t{font-size:11px}.s{display:none}}@media print{body{background:#fff;padding:0}.pl{box-shadow:none;margin:0;padding:0;page-break-after:always}.todo{display:none}}</style></head><body>
${unallocated.length || checks.length ? `<div class="todo"><h2>⚠ Before printing — ${unallocated.length} line(s) not yet on any mark, ${checks.length} item(s) to double-check</h2><ul>${unallocated.map(x => `<li><b>${esc(x.l.desc)}</b> — ${x.l.qty} ${esc(x.l.unit)} (${esc(x.inv.vendor)} ${esc(x.inv.number)})</li>`).join('')}</ul><p>Full list in the Excel workbook, sheets “Needs a decision” and “Double-check”. This box doesn't print.</p></div>` : ''}
${MARKS.map(page).join('\n')}</body></html>`;
const hf = path.join(outDir, `packing-lists-${MARKS[0]}-${MARKS[MARKS.length - 1]}.html`); fs.writeFileSync(hf, html); console.log('wrote', hf);

console.log(`\n${data.invoices.length} documents · ${lines.length} lines · total ${CUR} ${fmt(sum(data.invoices, i => i.total))}`);
MARKS.forEach(m => console.log(`  ${m}: ${perMark[m].length} lines, ${sum(perMark[m], x => x.q)} units, ${CUR} ${fmt(sum(perMark[m], x => x.value))}`));
console.log(`  not allocated: ${unallocated.length} lines (${CUR} ${fmt(sum(unallocated, x => x.l.amount))})`);
console.log(`  to double-check: ${checks.length}`);
