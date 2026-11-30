/* Cargo imaging: capture, enhance, document-scan, stamp, annotate, attach to shipments, gallery */
(function (A) {
  'use strict';
  const { esc } = A;
  const TAGS = ['Loading', 'Seal', 'Damage', 'Delivery', 'Document', 'Inspection', 'Other'];

  // grayscale + contrast stretch + light threshold — helps OCR on phone photos
  A.enhanceForOCR = async src => {
    const img = await A.loadImage(src); const s = Math.min(1, 2200 / Math.max(img.width, img.height));
    const c = document.createElement('canvas'); c.width = img.width * s; c.height = img.height * s; const x = c.getContext('2d');
    x.drawImage(img, 0, 0, c.width, c.height); applyFilter(c, 'scan'); return c.toDataURL('image/png');
  };

  function applyFilter(c, kind) {
    if (kind === 'original') return;
    const x = c.getContext('2d'); const d = x.getImageData(0, 0, c.width, c.height); const p = d.data;
    let min = 255, max = 0;
    for (let i = 0; i < p.length; i += 4) { const g = 0.299 * p[i] + 0.587 * p[i + 1] + 0.114 * p[i + 2]; if (g < min) min = g; if (g > max) max = g; }
    const span = Math.max(1, max - min);
    for (let i = 0; i < p.length; i += 4) {
      if (kind === 'scan') { let g = (0.299 * p[i] + 0.587 * p[i + 1] + 0.114 * p[i + 2] - min) / span * 255; g = g > 165 ? 255 : g < 70 ? 0 : (g - 70) * 2.68; p[i] = p[i + 1] = p[i + 2] = g; }
      else if (kind === 'enhance') { for (let k = 0; k < 3; k++) p[i + k] = Math.max(0, Math.min(255, (p[i + k] - min) / span * 255 * 1.05 + 4)); }
      else if (kind === 'bw') { const g = 0.299 * p[i] + 0.587 * p[i + 1] + 0.114 * p[i + 2]; p[i] = p[i + 1] = p[i + 2] = g; }
      else if (kind === 'warm') { p[i] = Math.min(255, p[i] * 1.08 + 6); p[i + 2] *= 0.9; }
    }
    x.putImageData(d, 0, 0);
  }

  A.views.imaging = {
    title: 'Cargo imaging',
    render(el, params, query) {
      const pre = query.get('shipment') || '';
      el.innerHTML = `
        <div class="card">
          <div class="card-h"><h3>📸 Capture &amp; edit</h3><span class="muted small">evidence photos · seals · damage · documents</span></div>
          <div class="img-editor">
            <div class="img-stage" id="stage">
              <label class="drop big" id="idrop" tabindex="0"><input type="file" id="ifile" accept="image/*" multiple hidden>
                <div class="drop-ico">🖼️</div><b>Drop photos here</b><span>or click to choose — or use your camera</span></label>
              <canvas id="cv" hidden></canvas>
            </div>
            <aside class="img-tools">
              <label class="btn ghost" for="icam">📷 Use camera<input type="file" id="icam" accept="image/*" capture="environment" hidden></label>
              <h5>Look</h5><div class="seg wrap" id="filters">${[['original', 'Original'], ['enhance', 'Enhance'], ['scan', 'Doc scan'], ['bw', 'B&W'], ['warm', 'Warm']].map(([k, l], i) => `<button data-f="${k}" class="${i ? '' : 'active'}">${l}</button>`).join('')}</div>
              <h5>Turn</h5><div class="row"><button class="btn ghost sm" id="rotl">⟲</button><button class="btn ghost sm" id="rotr">⟳</button></div>
              <h5>Stamp</h5><div class="seg wrap" id="stamps">${['✓ OK', '⚠ DAMAGED', 'INSPECTED', 'SEAL INTACT'].map(s => `<button data-s="${s}">${s}</button>`).join('')}</div>
              <h5>Draw</h5><div class="row"><button class="btn ghost sm" id="pen" aria-pressed="false">✏️ Pen</button><input type="color" id="pcol" value="#ff3b30" aria-label="Pen colour"><button class="btn ghost sm" id="undo">↶ Undo</button></div>
              <label class="check"><input type="checkbox" id="wm" checked> date/time watermark</label>
              <h5>Save to</h5>
              <select id="ship" aria-label="Shipment"><option value="">— no shipment —</option>${A.db.shipments.map(s => `<option value="${s.id}" ${s.id === pre ? 'selected' : ''}>${esc(s.ref)} · ${esc(A.portShort(s.origin))}→${esc(A.portShort(s.destination))}</option>`).join('')}</select>
              <select id="tag" aria-label="Tag">${TAGS.map(t => `<option>${t}</option>`).join('')}</select>
              <input id="cap" placeholder="Caption (optional)" aria-label="Caption">
              <div class="row"><button class="btn primary" id="isave" disabled>💾 Save photo</button><button class="btn ghost" id="iocr" disabled title="Send to invoice reader">🔎 Read text</button></div>
              <p class="muted small" id="queue"></p>
            </aside>
          </div>
        </div>
        <div class="card mt" id="gal"></div>`;

      const cv = A.$('#cv', el), ctx = cv.getContext('2d');
      let srcImg = null, filter = 'original', rot = 0, stamp = '', strokes = [], drawing = false, pen = false, queue = [];

      const render = () => {
        if (!srcImg) return;
        const r = rot % 180 !== 0; const w = r ? srcImg.height : srcImg.width, h = r ? srcImg.width : srcImg.height;
        cv.width = w; cv.height = h;
        ctx.save(); ctx.translate(w / 2, h / 2); ctx.rotate(rot * Math.PI / 180); ctx.drawImage(srcImg, -srcImg.width / 2, -srcImg.height / 2); ctx.restore();
        applyFilter(cv, filter);
        const u = Math.max(w, h) / 100;
        strokes.forEach(s => { ctx.strokeStyle = s.c; ctx.lineWidth = u * 0.6; ctx.lineCap = ctx.lineJoin = 'round'; ctx.beginPath(); s.p.forEach(([x, y], i) => i ? ctx.lineTo(x * w, y * h) : ctx.moveTo(x * w, y * h)); ctx.stroke(); });
        if (stamp) {
          const col = stamp.includes('DAMAGED') ? '#e11d48' : stamp.includes('OK') || stamp.includes('INTACT') ? '#16a34a' : '#2563eb';
          ctx.save(); ctx.translate(w * 0.72, h * 0.18); ctx.rotate(-0.22); ctx.font = `900 ${u * 6}px system-ui, sans-serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
          const tw = ctx.measureText(stamp).width; ctx.globalAlpha = 0.85; ctx.strokeStyle = col; ctx.lineWidth = u * 0.8; ctx.strokeRect(-tw / 2 - u * 2, -u * 4.4, tw + u * 4, u * 8.8);
          ctx.fillStyle = col; ctx.fillText(stamp, 0, 0); ctx.restore();
        }
        if (A.$('#wm', el).checked) {
          const sh = A.shipment(A.$('#ship', el).value);
          const txt = `${new Date().toLocaleString()}${sh ? ' · ' + sh.ref : ''} · ${A.db.settings.company.name}`;
          ctx.font = `600 ${u * 2.2}px system-ui, sans-serif`; const tw = ctx.measureText(txt).width;
          ctx.fillStyle = 'rgba(0,0,0,.55)'; ctx.fillRect(w - tw - u * 3, h - u * 5, tw + u * 2, u * 3.6); ctx.fillStyle = '#fff'; ctx.textBaseline = 'middle'; ctx.fillText(txt, w - tw - u * 2, h - u * 3.2);
        }
      };

      const open = async file => {
        const url = await A.fileToDataURL(file); const c = await A.compressImage(url, 1600, .9);
        srcImg = await A.loadImage(c.url); rot = 0; stamp = ''; strokes = [];
        A.$('#idrop', el).hidden = true; cv.hidden = false; A.$('#isave', el).disabled = false; A.$('#iocr', el).disabled = false; render();
        A.$('#queue', el).textContent = queue.length ? `${queue.length} more photo(s) waiting after this one` : '';
      };
      const take = files => { queue = [...files].filter(f => f.type.startsWith('image/')); if (queue.length) open(queue.shift()); };
      A.$('#ifile', el).onchange = e => take(e.target.files); A.$('#icam', el).onchange = e => take(e.target.files);
      const drop = A.$('#idrop', el);
      drop.addEventListener('dragover', e => { e.preventDefault(); drop.classList.add('over'); }); drop.addEventListener('dragleave', () => drop.classList.remove('over'));
      drop.addEventListener('drop', e => { e.preventDefault(); drop.classList.remove('over'); take(e.dataTransfer.files); });
      drop.addEventListener('keydown', e => { if (e.key === 'Enter') A.$('#ifile', el).click(); });

      A.$('#filters', el).onclick = e => { const b = e.target.closest('[data-f]'); if (!b) return; filter = b.dataset.f; A.$$('#filters button', el).forEach(x => x.classList.toggle('active', x === b)); render(); };
      A.$('#stamps', el).onclick = e => { const b = e.target.closest('[data-s]'); if (!b) return; stamp = stamp === b.dataset.s ? '' : b.dataset.s; A.$$('#stamps button', el).forEach(x => x.classList.toggle('active', x.dataset.s === stamp)); if (stamp.includes('DAMAGED')) A.$('#tag', el).value = 'Damage'; render(); };
      A.$('#rotl', el).onclick = () => { rot = (rot + 270) % 360; strokes = []; render(); };
      A.$('#rotr', el).onclick = () => { rot = (rot + 90) % 360; strokes = []; render(); };
      A.$('#wm', el).onchange = render; A.$('#ship', el).onchange = render;
      A.$('#pen', el).onclick = e => { pen = !pen; e.target.setAttribute('aria-pressed', pen); e.target.classList.toggle('active', pen); cv.style.cursor = pen ? 'crosshair' : ''; cv.style.touchAction = pen ? 'none' : ''; };
      A.$('#undo', el).onclick = () => { strokes.pop(); render(); };
      const pt = e => { const r = cv.getBoundingClientRect(); return [(e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height]; };
      cv.addEventListener('pointerdown', e => { if (!pen) return; drawing = true; strokes.push({ c: A.$('#pcol', el).value, p: [pt(e)] }); cv.setPointerCapture(e.pointerId); });
      cv.addEventListener('pointermove', e => { if (!drawing) return; strokes[strokes.length - 1].p.push(pt(e)); render(); });
      cv.addEventListener('pointerup', () => drawing = false);

      A.$('#isave', el).onclick = async () => {
        render(); const full = cv.toDataURL('image/jpeg', 0.85);
        const thumb = (await A.compressImage(full, 360, .7)).url;
        const meta = { id: A.uid('p'), shipmentId: A.$('#ship', el).value, tag: A.$('#tag', el).value, caption: A.$('#cap', el).value.trim(), stamp, at: new Date().toISOString(), by: A.user()?.id, thumb, w: cv.width, h: cv.height };
        try { await A.photoStore.put(meta.id, full); } catch (e) { return A.toast('Could not store photo: ' + e.message, 'error'); }
        A.db.photos.unshift(meta); A.log(`Photo (${meta.tag}) saved${meta.shipmentId ? ' to ' + A.shipment(meta.shipmentId)?.ref : ''}`, '📷'); A.save();
        A.toast('Photo saved', 'ok'); A.$('#cap', el).value = '';
        if (queue.length) open(queue.shift()); else { srcImg = null; cv.hidden = true; A.$('#idrop', el).hidden = false; A.$('#isave', el).disabled = true; A.$('#iocr', el).disabled = true; A.$('#queue', el).textContent = ''; }
        A.photoGallery(A.$('#gal', el), { shipmentId: '', allowAdd: false, filter: true });
      };
      A.$('#iocr', el).onclick = () => {
        cv.toBlob(b => { sessionStorage.setItem('cp.pendingOCR', '1'); A.pendingOCRFile = new File([b], 'photo.png', { type: 'image/png' }); location.hash = '#/invoices'; }, 'image/png');
      };
      A.photoGallery(A.$('#gal', el), { shipmentId: '', allowAdd: false, filter: true });
    },
  };

  /* Reusable gallery (used here and in shipment + portal) */
  A.photoGallery = (el, { shipmentId = '', allowAdd = false, filter = false } = {}) => {
    let tag = '';
    const draw = () => {
      const list = A.db.photos.filter(p => (!shipmentId || p.shipmentId === shipmentId) && (!tag || p.tag === tag));
      el.innerHTML = `<div class="card-h"><h3>🖼️ ${shipmentId ? 'Photos' : 'Gallery'} <small class="muted">${list.length}</small></h3>
          <div class="row">${filter || shipmentId ? `<select class="gtag" aria-label="Filter tag"><option value="">All tags</option>${TAGS.map(t => `<option ${t === tag ? 'selected' : ''}>${t}</option>`).join('')}</select>` : ''}
          ${allowAdd ? `<a class="btn primary sm" href="#/imaging?shipment=${shipmentId}">＋ Add photos</a>` : ''}</div></div>
        ${list.length ? `<div class="gallery">${list.map(p => `<figure data-id="${p.id}" tabindex="0"><img src="${p.thumb}" alt="${esc(p.caption || p.tag)}" loading="lazy"><figcaption><span class="chip ${p.tag === 'Damage' ? 'bad' : ''}">${esc(p.tag)}</span> ${esc(p.caption || '')}<small>${A.fmtDate(p.at)}${!shipmentId && p.shipmentId ? ' · ' + esc(A.shipment(p.shipmentId)?.ref || '') : ''}</small></figcaption></figure>`).join('')}</div>` : A.empty('📷', 'No photos yet.' + (allowAdd ? ' Add loading, seal and delivery photos as proof.' : ''))}`;
      const sel = A.$('.gtag', el); if (sel) sel.onchange = e => { tag = e.target.value; draw(); };
    };
    el.onclick = async e => { const f = e.target.closest('figure[data-id]'); if (f) lightbox(f.dataset.id, draw); };
    el.onkeydown = e => { const f = e.target.closest('figure[data-id]'); if (f && e.key === 'Enter') lightbox(f.dataset.id, draw); };
    draw();
  };

  async function lightbox(id, redraw) {
    const p = A.db.photos.find(x => x.id === id); if (!p) return;
    const full = (await A.photoStore.get(id).catch(() => null)) || p.thumb;
    const canEdit = !A.can('customer');
    A.modal({ title: `${p.tag}${p.caption ? ' — ' + p.caption : ''}`, wide: true, body: `<img class="lightbox-img" src="${full}" alt="${esc(p.caption || p.tag)}"><p class="muted small">${new Date(p.at).toLocaleString()} · ${esc(A.userById(p.by)?.name || '')}${p.shipmentId ? ' · ' + esc(A.shipment(p.shipmentId)?.ref || '') : ''}</p>`,
      actions: [
        ...(canEdit ? [{ label: '🗑 Delete', cls: 'ghost danger-text', onClick: async () => { if (!(await A.confirm('Delete this photo?'))) return false; await A.photoStore.del(id); A.db.photos = A.db.photos.filter(x => x.id !== id); A.save(); redraw(); } }] : []),
        { label: '⬇ Download', cls: 'primary', onClick: () => { const a = document.createElement('a'); a.href = full; a.download = `${p.tag}-${p.id}.jpg`; a.click(); return false; } },
      ] });
  }
})(window.App);
