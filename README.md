# ⚓ CargoPilot: cargo shipment manager

One web app for a freight forwarder or exporter. It covers packing lists, bills of lading, owner and customer portals, invoice reading sorted into spreadsheets, profit & loss, conversions and cargo photos. It also has a few surprises.

There's nothing to install. Open `index.html` in a browser, or publish the repo with **GitHub Pages** (Settings → Pages → Deploy from branch → `/root`).

## Demo logins

| Role | Username | Password | Sees |
|---|---|---|---|
| 👑 Owner | `owner` | `owner123` | Everything, including P&L and users |
| 🧑‍💼 Staff | `staff` | `staff123` | Operations: shipments, invoices, imaging |
| 🧳 Customer | `customer` | `customer123` | Their own shipments, documents, photos and chat |

Change these passwords (Users & settings) before real use.

## Features

- **Shipments**: shipper/consignee/notify details, ports, vessel, ETD/ETA and Incoterms. The container number is checked against its ISO 6346 check digit.
- **Packing list**: editable lines (HS code, quantity, dimensions, weights, value) with live totals for CBM, net/gross weight and chargeable weight. You can paste rows straight from Excel.
- **Documents**: Packing List, Bill of Lading (or House AWB for air) and Commercial Invoice. Each can be printed, saved as PDF or downloaded as HTML, and each carries a **tracking QR code**.
- **Invoice reader**: photograph, scan or drop in a PDF or text invoice. OCR (Tesseract.js) or PDF text extraction finds the vendor, number, date, currency, total and line items. It checks that the lines add up and sorts every charge into a category (Ocean Freight, Customs & Duties, Port & Terminal, Trucking, Warehousing, Insurance, Documentation…). **Export sorted sheets** produces an `.xlsx` with a Summary sheet, a Register sheet and one sheet per category. You can also post the charges as costs on a shipment.
- **Profit & Loss**: figures per shipment, per customer and per month, with a cost breakdown chart, an Excel export and a printout. A **what-if simulator** shows the effect of rate changes.
- **Convert**: live currency rates (open.er-api.com) for 160+ currencies, including ETB, BDT and AED. Also unit conversion, CBM and air/courier/LCL chargeable weight, a "how many cartons fit in a 20'/40'/40HC" calculator and an Incoterms® 2020 cheat-sheet.
- **Imaging**: camera or upload, with Enhance, Document-scan and B&W filters. You can rotate photos, stamp them (OK / DAMAGED / INSPECTED / SEAL INTACT), draw on them, add a date/time watermark and attach them to a shipment. Includes a gallery with a lightbox.
- **Portals**: the owner manages users and company details. Customers see their cargo on a map, open their documents, request bookings and chat with your team. The **public tracking page** (`#/track/CP-2026-0001`) needs no login.

## Consolidated cargo with shipping marks (e.g. AH1–AH8)

When you buy from many suppliers and split the goods into marked lots:

1. **Invoice reader → 📥 Import consignment** loads a consignment file (`.json`, format below). It adds every invoice to the register and can create a shipment whose packing list is already split by mark.
2. Or work by hand. In a shipment's **Packing list**, fill in the **Mark** column, or press **🏷️ Split across marks…** and type `AH1-AH8`. Every unmarked line whose quantity divides evenly is split into one line per mark.
3. **Documents → Packing list per shipping mark** opens or prints one list per mark, or all of them at once.
4. The register can be sorted by date, supplier or amount. Lines are sorted into goods types (Food & Grocery, Furniture, Textiles, Footwear…) as well as freight charges, and **Export sorted sheets** produces one Excel sheet per type.

Outside the app, `node tools/build-consignment.js <file.json> <outDir>` builds the same register and per-mark packing lists as an Excel workbook plus a printable HTML file. The workbook needs `npm i xlsx@0.18.5`.

Consignment file format: `{ "consignment", "marks": ["AH1",…], "currency": "AED", "invoices": [{ "vendor", "number", "date", "subtotal", "vat", "total", "lines": [{ "desc", "qty", "unit", "rate", "amount", "type", "netKg", "alloc": {"AH1": 1} }] }] }`. A line that has `alloc` is placed exactly as given. A line whose quantity divides evenly by the number of marks is split evenly. Any other line stays unassigned so you can decide.

Keep real invoice data in `private/`. That folder is git-ignored, so it never reaches a public GitHub Pages site.

## Middleman / consolidator money: client bill, profit per container, overheads

CargoPilot is set up for a cargo middleman, such as a Dubai consolidator loading containers for Massawa:

- **Client goods are pass-through.** Supplier invoices linked to a shipment go on the client's bill at cost. They're never counted as your revenue or profit.
- **Container profit = your services − direct costs.** Services are freight, handling, collection, commission and so on. Direct costs are the shipping line, trucking, labour and so on. You enter both on the shipment's **Money** tab, along with **payments received**, so the bill shows the balance due.
- **Client bill / client pack.** The **📑 Client bill** lists every supplier invoice plus your services, minus payments, giving the balance due. **Client pack** prints the bill plus every mark's packing list as one PDF to send to the owner.
- **Expenses (overheads).** Store, Deira office, salaries, machinery and so on, entered once or as repeating monthly costs.
- **Profit & Loss.** For each month and year: gross profit from containers, minus overheads, equals **net profit**. Each container also gets a fair share of its month's overheads, so you see its true net profit and how many containers you need to break even.

## Surprises 🎁

- 🛰️ **Voyage radar**: an animated world map that shows ships moving along their routes.
- 🧊 **3D container load planner**: drag to rotate and watch the cartons drop into a 20'/40'/HC box. It shows % filled, what won't fit and the weight check.
- 🎉 Confetti and a ship's horn when a shipment is marked **Delivered**.
- 🔊 "Brief me" and "Read status" read the information aloud.
- ⌨️ `Ctrl+K` opens the command palette. `g` then `d/s/i/p/c` jumps between pages. `n` starts a new shipment. `?` shows help.
- 🌓 Dark mode. Try ↑ ↑ ↓ ↓ ← → ← → B A for… Captain mode.

## Good to know

- **Data lives in your browser** (localStorage, with photos in IndexedDB). Use *Users & settings → Download backup* regularly. Because of this, the public tracking link and the customer portal only show live data in a browser that holds the workspace. To share data across devices and people, the next step is a small backend (for example Supabase or Firebase) behind `js/core.js`.
- Logins are demo-grade (a hashed password stored client-side), not real security. Don't put sensitive data in it until a backend with proper auth is added.
- Charts, Excel export and QR codes load pinned libraries from cdnjs. OCR (Tesseract.js) and the PDF reader (pdf.js) download on first use, so the first OCR needs an internet connection. Offline exchange rates are approximate built-ins.

## Code map

```
index.html            app shell + pinned libraries
css/styles.css        light/dark theme, layout, documents, print, 3D
js/core.js            utilities, data store, auth, ports, currencies, demo data
js/ui.js              toasts, modals, forms, charts
js/fx.js              radar map, 3D container, confetti, horn, voice, captain mode
js/documents.js       packing list, bill of lading, commercial invoice, QR, print
js/views/*.js         dashboard, shipments, invoices, pnl, convert, imaging, portal
js/app.js             router, login, navigation, command palette, shortcuts
```
