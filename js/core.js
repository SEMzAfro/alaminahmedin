/* CargoPilot — core: utilities, data store, auth, money & ports */
window.App = window.App || {};
(function (A) {
  'use strict';

  /* ---------- tiny DOM + format helpers ---------- */
  A.$ = (s, r = document) => r.querySelector(s);
  A.$$ = (s, r = document) => [...r.querySelectorAll(s)];
  A.esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  A.uid = (p = 'id') => p + '_' + Math.random().toString(36).slice(2, 8) + Date.now().toString(36).slice(-4);
  A.num = v => { const n = parseFloat(String(v ?? '').replace(/,/g, '').replace(/[^0-9.\-]/g, '')); return isFinite(n) ? n : 0; };
  A.round = (n, d = 2) => Math.round((+n || 0) * 10 ** d) / 10 ** d;
  A.fmtNum = (n, d = 2) => (+n || 0).toLocaleString(undefined, { minimumFractionDigits: 0, maximumFractionDigits: d });
  A.fmtDate = d => d ? new Date(d).toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' }) : '—';
  A.isoDate = (d = new Date()) => new Date(d).toISOString().slice(0, 10);
  A.addDays = (d, n) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };
  A.debounce = (fn, ms = 300) => { let t; return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); }; };
  A.getPath = (o, p) => p.split('.').reduce((a, k) => (a == null ? a : a[k]), o);
  A.setPath = (o, p, v) => { const ks = p.split('.'); const last = ks.pop(); const t = ks.reduce((a, k) => (a[k] ??= {}), o); t[last] = v; };

  // cyrb53 — small, fast, non-cryptographic hash. Demo-grade only (see README).
  A.hash = (str, seed = 1337) => {
    let h1 = 0xdeadbeef ^ seed, h2 = 0x41c6ce57 ^ seed;
    for (let i = 0, ch; i < str.length; i++) { ch = str.charCodeAt(i); h1 = Math.imul(h1 ^ ch, 2654435761); h2 = Math.imul(h2 ^ ch, 1597334677); }
    h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
    h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
    return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(36);
  };

  A.loadScript = (() => {
    const cache = {};
    return url => cache[url] ??= new Promise((res, rej) => {
      const s = document.createElement('script'); s.src = url; s.async = true;
      s.onload = res; s.onerror = () => { delete cache[url]; rej(new Error('Could not load ' + url + ' (are you offline?)')); };
      document.head.appendChild(s);
    });
  })();

  A.download = (filename, content, type = 'text/plain') => {
    const blob = content instanceof Blob ? content : new Blob([content], { type });
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = filename;
    document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  };

  /* ---------- reference data ---------- */
  A.STATUSES = ['Booked', 'Picked Up', 'Loaded', 'In Transit', 'At Destination Port', 'Customs Clearance', 'Out for Delivery', 'Delivered'];
  A.STATUS_ICON = { 'Booked': '📝', 'Picked Up': '🚚', 'Loaded': '🏗️', 'In Transit': '🚢', 'At Destination Port': '⚓', 'Customs Clearance': '🛃', 'Out for Delivery': '📦', 'Delivered': '✅' };
  A.CONTAINERS = { // internal dims cm, max payload kg
    '20GP': { l: 589, w: 235, h: 239, kg: 28200, label: "20' Standard" },
    '40GP': { l: 1203, w: 235, h: 239, kg: 26700, label: "40' Standard" },
    '40HC': { l: 1203, w: 235, h: 269, kg: 26500, label: "40' High Cube" },
    '45HC': { l: 1350, w: 235, h: 269, kg: 27700, label: "45' High Cube" },
    'LCL': { l: 400, w: 235, h: 220, kg: 10000, label: 'LCL (shared)' },
    'AIR': { l: 317, w: 223, h: 160, kg: 4600, label: 'Air ULD (PMC)' },
  };
  A.PKG_TYPES = ['Cartons', 'Pallets', 'Crates', 'Bags', 'Drums', 'Bales', 'Rolls', 'Pieces'];
  A.INCOTERMS = ['EXW', 'FCA', 'FAS', 'FOB', 'CFR', 'CIF', 'CPT', 'CIP', 'DAP', 'DPU', 'DDP'];
  A.PORTS = {
    CNSHA: ['Shanghai', 'China', 121.5, 31.2], CNNGB: ['Ningbo', 'China', 121.9, 29.9], CNSZX: ['Shenzhen', 'China', 114.1, 22.5],
    HKHKG: ['Hong Kong', 'Hong Kong', 114.2, 22.3], SGSIN: ['Singapore', 'Singapore', 103.8, 1.3], KRPUS: ['Busan', 'South Korea', 129.0, 35.1],
    JPTYO: ['Tokyo', 'Japan', 139.8, 35.6], AEJEA: ['Jebel Ali', 'UAE', 55.0, 25.0], SAJED: ['Jeddah', 'Saudi Arabia', 39.2, 21.5],
    DJJIB: ['Djibouti', 'Djibouti', 43.1, 11.6], ERMSW: ['Massawa', 'Eritrea', 39.45, 15.61], ERASA: ['Assab', 'Eritrea', 42.74, 13.0], ETADD: ['Addis Ababa (Modjo dry port)', 'Ethiopia', 39.1, 8.6], KEMBA: ['Mombasa', 'Kenya', 39.7, -4.0],
    TZDAR: ['Dar es Salaam', 'Tanzania', 39.3, -6.8], ZADUR: ['Durban', 'South Africa', 31.0, -29.9], NGLOS: ['Lagos', 'Nigeria', 3.4, 6.4],
    EGPSD: ['Port Said', 'Egypt', 32.3, 31.3], TRIST: ['Istanbul', 'Turkey', 29.0, 41.0], NLRTM: ['Rotterdam', 'Netherlands', 4.4, 51.9],
    BEANR: ['Antwerp', 'Belgium', 4.4, 51.2], DEHAM: ['Hamburg', 'Germany', 9.9, 53.5], GBFXT: ['Felixstowe', 'United Kingdom', 1.3, 51.96],
    ESVLC: ['Valencia', 'Spain', -0.3, 39.4], USNYC: ['New York', 'USA', -74.0, 40.7], USLAX: ['Los Angeles', 'USA', -118.3, 33.7],
    USHOU: ['Houston', 'USA', -95.3, 29.7], CAVAN: ['Vancouver', 'Canada', -123.1, 49.3], BRSSZ: ['Santos', 'Brazil', -46.3, -23.9],
    INNSA: ['Nhava Sheva (Mumbai)', 'India', 72.9, 18.9], BDCGP: ['Chittagong', 'Bangladesh', 91.8, 22.3], LKCMB: ['Colombo', 'Sri Lanka', 79.8, 6.9],
    PKKHI: ['Karachi', 'Pakistan', 67.0, 24.8], AUSYD: ['Sydney', 'Australia', 151.2, -33.9], MYPKG: ['Port Klang', 'Malaysia', 101.4, 3.0],
  };
  A.portName = code => A.PORTS[code] ? `${A.PORTS[code][0]}, ${A.PORTS[code][1]}` : (code || '—');
  A.portShort = code => A.PORTS[code] ? A.PORTS[code][0] : (code || '—');

  // Approximate offline fallback rates (units per 1 USD). Live rates are fetched when online.
  A.FALLBACK_RATES = { USD: 1, EUR: 0.92, GBP: 0.79, CNY: 7.2, AED: 3.6725, SAR: 3.75, ETB: 130, ERN: 15, KES: 129, BDT: 120, INR: 84, PKR: 280, JPY: 150, KRW: 1380, SGD: 1.34, HKD: 7.8, TRY: 34, CAD: 1.37, AUD: 1.52, ZAR: 18.2, NGN: 1550, EGP: 49, BRL: 5.6 };
  A.CURRENCIES = Object.keys(A.FALLBACK_RATES);

  /* ---------- store (localStorage) + photo store (IndexedDB) ---------- */
  const KEY = 'cargopilot.db.v1';
  const SESSION = 'cargopilot.session';

  A.save = A.debounce(() => {
    try { localStorage.setItem(KEY, JSON.stringify(A.db)); }
    catch (e) { A.toast && A.toast('Browser storage is full — export a backup and remove old data.', 'error'); }
  }, 150);
  A.saveNow = () => { try { localStorage.setItem(KEY, JSON.stringify(A.db)); } catch (e) {} };

  A.rates = () => A.db.settings.rates || A.FALLBACK_RATES;
  A.base = () => A.db.settings.baseCurrency || 'USD';
  A.convert = (amt, from = 'USD', to = A.base()) => {
    const r = A.rates(); const f = r[from] || 1, t = r[to] || 1; return (+amt || 0) / f * t;
  };
  A.money = (amt, cur = A.base(), digits = 2) => {
    try { return new Intl.NumberFormat(undefined, { style: 'currency', currency: cur, maximumFractionDigits: digits }).format(+amt || 0); }
    catch { return `${cur} ${A.fmtNum(amt, digits)}`; }
  };

  A.fetchRates = async () => {
    const res = await fetch('https://open.er-api.com/v6/latest/USD');
    if (!res.ok) throw new Error('Rate service returned ' + res.status);
    const j = await res.json();
    if (!j.rates) throw new Error('Unexpected rate response');
    A.db.settings.rates = j.rates; A.db.settings.ratesAt = new Date().toISOString(); A.db.settings.ratesLive = true; A.save();
    return j.rates;
  };

  const idb = () => new Promise((res, rej) => {
    const r = indexedDB.open('cargopilot-photos', 1);
    r.onupgradeneeded = () => r.result.createObjectStore('photos');
    r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error);
  });
  A.photoStore = {
    async put(id, dataUrl) { const d = await idb(); return new Promise((res, rej) => { const t = d.transaction('photos', 'readwrite'); t.objectStore('photos').put(dataUrl, id); t.oncomplete = res; t.onerror = () => rej(t.error); }); },
    async get(id) { const d = await idb(); return new Promise((res, rej) => { const q = d.transaction('photos').objectStore('photos').get(id); q.onsuccess = () => res(q.result); q.onerror = () => rej(q.error); }); },
    async del(id) { const d = await idb(); return new Promise(res => { const t = d.transaction('photos', 'readwrite'); t.objectStore('photos').delete(id); t.oncomplete = res; }); },
  };

  /* ---------- domain helpers ---------- */
  A.shipment = id => A.db.shipments.find(s => s.id === id || s.ref === id);
  A.userById = id => A.db.users.find(u => u.id === id);
  A.customers = () => A.db.users.filter(u => u.role === 'customer');

  A.totals = s => {
    const t = { pkgs: 0, net: 0, gross: 0, cbm: 0, value: 0, revenue: 0, cost: 0 };
    (s.items || []).forEach(i => {
      const q = +i.qty || 0;
      t.pkgs += q; t.net += q * (+i.netKg || 0); t.gross += q * (+i.grossKg || 0);
      t.cbm += q * (+i.l || 0) * (+i.w || 0) * (+i.h || 0) / 1e6; t.value += q * (+i.unitValue || 0);
    });
    (s.revenue || []).forEach(r => t.revenue += A.convert(r.amount, r.currency));
    (s.costs || []).forEach(c => t.cost += A.convert(c.amount, c.currency));
    t.profit = t.revenue - t.cost; t.margin = t.revenue ? t.profit / t.revenue * 100 : 0;
    t.chargeable = s.mode === 'Air' ? Math.max(t.gross, t.cbm * 167) : Math.max(t.gross / 1000, t.cbm); // kg for air, W/M for sea
    return t;
  };

  A.progress = s => {
    const i = A.STATUSES.indexOf(s.status);
    if (s.status === 'Delivered') return 1;
    if (i < 2) return 0;
    if (i >= 4) return 0.98;
    const a = +new Date(s.etd), b = +new Date(s.eta), now = Date.now();
    if (!a || !b || b <= a) return 0.5;
    return Math.min(0.95, Math.max(0.05, (now - a) / (b - a)));
  };

  A.nextRef = () => {
    const y = new Date().getFullYear();
    const n = A.db.shipments.filter(s => s.ref.includes('-' + y + '-')).length + 1;
    return `CP-${y}-${String(n).padStart(4, '0')}`;
  };

  A.log = (text, icon = '•') => {
    A.db.activity.unshift({ id: A.uid('a'), text, icon, at: new Date().toISOString(), by: A.user()?.name || 'System' });
    A.db.activity = A.db.activity.slice(0, 60); A.save();
  };

  /* ---------- overheads (general & admin expenses) ---------- */
  A.EXPENSE_CATS = ['Store / warehouse rent', 'Office rent (Deira)', 'Salaries & wages', 'Visas, licences & fees', 'Machinery & equipment', 'Fuel & vehicles', 'Utilities (DEWA, internet, phone)', 'Maintenance & repairs', 'Packing materials (general)', 'Bank charges', 'Marketing & gifts', 'Other'];
  A.monthKey = d => { const x = new Date(d); return x.getFullYear() * 12 + x.getMonth(); };
  // Overheads that fall in a calendar month: one-off items dated in it + monthly items running in it (never future months).
  A.overheadForMonth = (key, cats) => {
    const nowKey = A.monthKey(new Date()); if (key > nowKey) return 0;
    return (A.db.expenses || []).reduce((sum, e) => {
      const start = A.monthKey(e.date), end = e.until ? A.monthKey(e.until) : Infinity;
      const hit = e.repeat === 'monthly' ? key >= start && key <= end : key === start;
      if (hit && cats) cats[e.category] = (cats[e.category] || 0) + A.convert(e.amount, e.currency);
      return hit ? sum + A.convert(e.amount, e.currency) : sum;
    }, 0);
  };
  A.containersInMonth = key => A.db.shipments.filter(s => A.monthKey(s.etd) === key).length;
  // A shipment's fair share of its loading month's overheads (split equally across that month's containers).
  A.overheadShare = s => { const k = A.monthKey(s.etd); const n = A.containersInMonth(k); return n ? A.overheadForMonth(k) / n : 0; };
  A.goodsFor = s => A.db.invoices.filter(i => i.shipmentId === s.id);

  /* ---------- auth ---------- */
  A.user = () => { const id = localStorage.getItem(SESSION); return id ? A.userById(id) : null; };
  A.login = (username, password) => {
    const u = A.db.users.find(x => x.username.toLowerCase() === String(username).trim().toLowerCase());
    if (!u || u.pass !== A.hash(password + ':' + u.id)) return null;
    localStorage.setItem(SESSION, u.id); return u;
  };
  A.logout = () => { localStorage.removeItem(SESSION); location.hash = '#/login'; location.reload(); };
  A.can = (...roles) => { const u = A.user(); return !!u && roles.includes(u.role); };
  A.makeUser = (data, password) => { const u = { id: A.uid('u'), createdAt: new Date().toISOString(), ...data }; u.pass = A.hash(password + ':' + u.id); return u; };

  /* ---------- seed demo data ---------- */
  function seed() {
    const db = { version: 1, users: [], shipments: [], invoices: [], photos: [], activity: [], settings: { baseCurrency: 'USD', rates: { ...A.FALLBACK_RATES }, company: { name: 'CargoPilot Logistics', address: 'Bole Road, Addis Ababa, Ethiopia', phone: '+251 11 000 0000', email: 'ops@cargopilot.example' } } };
    const owner = A.makeUser({ name: 'Alamin Ahmed', username: 'owner', role: 'owner', company: 'CargoPilot Logistics' }, 'owner123');
    const staff = A.makeUser({ name: 'Sara Operations', username: 'staff', role: 'staff', company: 'CargoPilot Logistics' }, 'staff123');
    const c1 = A.makeUser({ name: 'Hana Tesfaye', username: 'customer', role: 'customer', company: 'Abyssinia Coffee Exporters' }, 'customer123');
    const c2 = A.makeUser({ name: 'Omar Rahman', username: 'omar', role: 'customer', company: 'Dhaka Garments Ltd' }, 'omar123');
    db.users.push(owner, staff, c1, c2);

    const today = new Date();
    const mk = (n, o) => {
      const etd = A.addDays(today, o.etdOff), eta = A.addDays(etd, o.days);
      const s = {
        id: A.uid('s'), ref: `CP-${today.getFullYear()}-${String(n).padStart(4, '0')}`, customerId: o.cust.id, mode: o.mode || 'Sea',
        status: o.status, origin: o.from, destination: o.to, vessel: o.vessel || '', voyage: o.voy || '', containerType: o.ct || '40HC',
        containerNo: o.cno || '', sealNo: o.seal || '', incoterm: o.inc || 'FOB', etd: A.isoDate(etd), eta: A.isoDate(eta),
        shipper: { name: o.shipper, address: o.shipperAddr }, consignee: { name: o.consignee, address: o.consigneeAddr }, notify: { name: 'Same as consignee', address: '' },
        goods: o.goods, marks: o.marks || 'N/M', freightTerms: o.ft || 'Prepaid', items: o.items, revenue: o.revenue, costs: o.costs,
        events: [], messages: [], createdAt: A.addDays(etd, -10).toISOString(),
      };
      const idx = A.STATUSES.indexOf(o.status);
      for (let i = 0; i <= idx; i++) {
        const at = i === 0 ? A.addDays(etd, -10) : i < 4 ? A.addDays(etd, i - 3) : A.addDays(eta, i - 4);
        const loc = i < 4 ? A.portShort(o.from) : A.portShort(o.to);
        s.events.push({ id: A.uid('e'), status: A.STATUSES[i], at: at.toISOString(), location: loc, note: '' });
      }
      return s;
    };
    const coffee = [{ desc: 'Green coffee beans, Yirgacheffe Grade 1', hs: '0901.11', qty: 320, pkg: 'Bags', netKg: 60, grossKg: 60.5, l: 90, w: 55, h: 20, unitValue: 410 }];
    db.shipments.push(
      mk(1, { cust: c1, status: 'In Transit', from: 'DJJIB', to: 'DEHAM', etdOff: -9, days: 24, vessel: 'MSC Amani', voy: 'AE114W', ct: '20GP', cno: 'MSCU 482190-3', seal: 'ML-7731902', inc: 'FOB', shipper: 'Abyssinia Coffee Exporters PLC', shipperAddr: 'Bole Sub-city, Addis Ababa, Ethiopia', consignee: 'Hanseatic Roasters GmbH', consigneeAddr: 'Am Sandtorkai 12, 20457 Hamburg, Germany', goods: 'Ethiopian green coffee beans', marks: 'ACE/HR-2611', items: [coffee[0]], revenue: [{ label: 'Ocean freight', amount: 3200, currency: 'USD' }, { label: 'Origin handling & docs', amount: 450, currency: 'USD' }], costs: [{ label: 'Carrier freight', amount: 2350, currency: 'USD' }, { label: 'Inland trucking Modjo→Djibouti', amount: 620, currency: 'USD' }, { label: 'Port & THC', amount: 180, currency: 'USD' }] }),
      mk(2, { cust: c2, status: 'Customs Clearance', from: 'BDCGP', to: 'NLRTM', etdOff: -32, days: 28, vessel: 'Maersk Kalmar', voy: '247W', ct: '40HC', cno: 'MRKU 901233-7', seal: 'MK-1182290', inc: 'FOB', shipper: 'Dhaka Garments Ltd', shipperAddr: 'Gazipur, Dhaka, Bangladesh', consignee: 'Nordwear B.V.', consigneeAddr: 'Waalhaven 4, Rotterdam, Netherlands', goods: 'Knitted cotton garments', marks: 'NW/DG/01-850', items: [{ desc: "Men's cotton T-shirts", hs: '6109.10', qty: 520, pkg: 'Cartons', netKg: 11, grossKg: 12, l: 60, w: 40, h: 40, unitValue: 96 }, { desc: "Women's knit dresses", hs: '6104.42', qty: 330, pkg: 'Cartons', netKg: 9, grossKg: 10, l: 60, w: 40, h: 35, unitValue: 140 }], revenue: [{ label: 'Ocean freight', amount: 4100, currency: 'USD' }, { label: 'Customs brokerage', amount: 380, currency: 'EUR' }], costs: [{ label: 'Carrier freight', amount: 3050, currency: 'USD' }, { label: 'Rotterdam THC', amount: 290, currency: 'EUR' }, { label: 'Broker fee', amount: 150, currency: 'EUR' }] }),
      mk(3, { cust: c1, status: 'Delivered', from: 'DJJIB', to: 'SAJED', etdOff: -60, days: 6, vessel: 'CMA CGM Tage', voy: '0RD7E', ct: '20GP', cno: 'CMAU 330918-1', seal: 'CM-55120', inc: 'CFR', shipper: 'Abyssinia Coffee Exporters PLC', shipperAddr: 'Addis Ababa, Ethiopia', consignee: 'Al-Haramain Trading Co.', consigneeAddr: 'Al Balad, Jeddah, Saudi Arabia', goods: 'Sesame seeds, hulled', items: [{ desc: 'White hulled sesame seeds 99.9%', hs: '1207.40', qty: 400, pkg: 'Bags', netKg: 50, grossKg: 50.3, l: 80, w: 50, h: 20, unitValue: 82 }], revenue: [{ label: 'Freight + handling', amount: 2100, currency: 'USD' }], costs: [{ label: 'Carrier freight', amount: 1350, currency: 'USD' }, { label: 'Trucking', amount: 600, currency: 'USD' }] }),
      mk(4, { cust: c2, status: 'Booked', from: 'BDCGP', to: 'USNYC', etdOff: 6, days: 35, vessel: 'ONE Harmony', voy: '061E', ct: '40GP', inc: 'FCA', shipper: 'Dhaka Garments Ltd', shipperAddr: 'Gazipur, Dhaka, Bangladesh', consignee: 'Hudson Apparel Inc.', consigneeAddr: '450 7th Ave, New York, NY, USA', goods: 'Denim jeans', items: [{ desc: 'Denim jeans, 5-pocket', hs: '6203.42', qty: 610, pkg: 'Cartons', netKg: 14, grossKg: 15, l: 60, w: 40, h: 30, unitValue: 210 }], revenue: [{ label: 'Ocean freight', amount: 5200, currency: 'USD' }], costs: [{ label: 'Carrier freight (quoted)', amount: 4300, currency: 'USD' }] }),
      mk(5, { cust: c1, status: 'Delivered', from: 'ETADD', to: 'AEJEA', mode: 'Air', etdOff: -95, days: 2, vessel: 'ET 3602', voy: 'AWB 071-55312290', ct: 'AIR', inc: 'CPT', shipper: 'Abyssinia Coffee Exporters PLC', shipperAddr: 'Addis Ababa, Ethiopia', consignee: 'Dubai Specialty Beans LLC', consigneeAddr: 'Al Quoz, Dubai, UAE', goods: 'Roasted coffee samples', items: [{ desc: 'Roasted coffee, 1kg retail packs', hs: '0901.21', qty: 40, pkg: 'Cartons', netKg: 12, grossKg: 13.2, l: 50, w: 40, h: 30, unitValue: 260 }], revenue: [{ label: 'Air freight', amount: 1650, currency: 'USD' }], costs: [{ label: 'Airline charges', amount: 1120, currency: 'USD' }, { label: 'Screening & docs', amount: 95, currency: 'USD' }] }),
      mk(6, { cust: c2, status: 'Delivered', from: 'BDCGP', to: 'DEHAM', etdOff: -140, days: 30, vessel: 'Hapag Lisbon', voy: '018W', ct: '40HC', inc: 'FOB', shipper: 'Dhaka Garments Ltd', shipperAddr: 'Gazipur, Dhaka, Bangladesh', consignee: 'Elbe Moden KG', consigneeAddr: 'Hamburg, Germany', goods: 'Woven shirts', items: [{ desc: "Men's woven shirts", hs: '6205.20', qty: 780, pkg: 'Cartons', netKg: 10, grossKg: 11, l: 60, w: 40, h: 35, unitValue: 120 }], revenue: [{ label: 'Ocean freight', amount: 4600, currency: 'USD' }], costs: [{ label: 'Carrier freight', amount: 3900, currency: 'USD' }, { label: 'Demurrage (3 days)', amount: 420, currency: 'EUR' }] }),
      mk(7, { cust: c1, status: 'Loaded', from: 'DJJIB', to: 'CNSHA', etdOff: -1, days: 22, vessel: 'COSCO Pride', voy: '125E', ct: '20GP', cno: 'CSNU 771020-4', seal: 'CS-918820', inc: 'CIF', shipper: 'Abyssinia Coffee Exporters PLC', shipperAddr: 'Addis Ababa, Ethiopia', consignee: 'Shanghai Bean House Co.', consigneeAddr: 'Pudong, Shanghai, China', goods: 'Green coffee beans', items: [{ desc: 'Green coffee, Guji natural', hs: '0901.11', qty: 300, pkg: 'Bags', netKg: 60, grossKg: 60.5, l: 90, w: 55, h: 20, unitValue: 430 }], revenue: [{ label: 'Freight + insurance', amount: 3900, currency: 'USD' }], costs: [{ label: 'Carrier freight', amount: 2700, currency: 'USD' }, { label: 'Cargo insurance', amount: 160, currency: 'USD' }, { label: 'Trucking', amount: 600, currency: 'USD' }] }),
      mk(8, { cust: c2, status: 'Delivered', from: 'BDCGP', to: 'GBFXT', etdOff: -200, days: 33, vessel: 'Evergreen Ever Gentle', voy: '1022-W', ct: '40HC', inc: 'FOB', shipper: 'Dhaka Garments Ltd', shipperAddr: 'Dhaka, Bangladesh', consignee: 'Thames Retail Ltd', consigneeAddr: 'London, UK', goods: 'Knitwear', items: [{ desc: 'Knitted sweaters', hs: '6110.20', qty: 690, pkg: 'Cartons', netKg: 12, grossKg: 13, l: 60, w: 40, h: 40, unitValue: 150 }], revenue: [{ label: 'Ocean freight', amount: 4400, currency: 'USD' }], costs: [{ label: 'Carrier freight', amount: 3350, currency: 'USD' }, { label: 'UK THC', amount: 260, currency: 'GBP' }] }),
    );
    db.shipments[1].messages.push({ id: A.uid('m'), from: c2.id, text: 'Hi, any update on customs release? Our warehouse is ready.', at: A.addDays(today, -1).toISOString() });
    db.invoices.push({ id: A.uid('i'), vendor: 'Red Sea Haulage PLC', number: 'RSH-2291', date: A.isoDate(A.addDays(today, -8)), currency: 'USD', total: 620, shipmentId: db.shipments[0].id, lines: [{ desc: 'Trucking Modjo to Djibouti port, 1x20GP', qty: 1, unitPrice: 620, amount: 620, category: 'Trucking & Haulage' }], createdAt: new Date().toISOString() });
    const m6 = A.isoDate(new Date(today.getFullYear(), today.getMonth() - 6, 1));
    db.expenses = [
      { id: A.uid('x'), date: m6, category: 'Store / warehouse rent', desc: 'Ras Al Khor store (demo)', amount: 3500, currency: 'AED', repeat: 'monthly' },
      { id: A.uid('x'), date: m6, category: 'Office rent (Deira)', desc: 'Deira office (demo)', amount: 2500, currency: 'AED', repeat: 'monthly' },
      { id: A.uid('x'), date: m6, category: 'Salaries & wages', desc: '2 staff (demo)', amount: 6000, currency: 'AED', repeat: 'monthly' },
      { id: A.uid('x'), date: A.isoDate(A.addDays(today, -40)), category: 'Machinery & equipment', desc: 'Pallet jack (demo)', amount: 1800, currency: 'AED', repeat: 'none' },
    ];
    db.activity.push({ id: A.uid('a'), text: 'Demo workspace created with sample shipments', icon: '🎉', at: new Date().toISOString(), by: 'System' });
    return db;
  }

  function load() {
    try { const raw = localStorage.getItem(KEY); if (raw) { const d = JSON.parse(raw); if (d && d.users) return d; } } catch (e) {}
    const d = seed(); localStorage.setItem(KEY, JSON.stringify(d)); return d;
  }
  A.db = load();
  A.db.expenses ??= []; // upgrade older workspaces
  A.resetDemo = () => { localStorage.removeItem(KEY); localStorage.removeItem(SESSION); location.hash = '#/login'; location.reload(); };
  A.exportBackup = () => A.download(`cargopilot-backup-${A.isoDate()}.json`, JSON.stringify(A.db, null, 2), 'application/json');
  A.importBackup = text => { const d = JSON.parse(text); if (!d.users || !d.shipments) throw new Error('Not a CargoPilot backup'); A.db = d; A.saveNow(); };
})(window.App);
