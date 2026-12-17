/* GWEIHOOD — share cards (window.BSHARE). Draws a 1200×630 PNG in the browser (no server, no upload) and shares it:
   the phone share sheet when it takes files, otherwise the PNG is saved and an X post opens with the text and link.
   Look: ink, 88 px grid, HUD corner brackets, one lime accent, red only for losses; Unbounded / Geist / Geist Mono.
   o.qr = a URL: a QR code (vendor/qrcode-1.4.4.js, loaded on demand) points at the verify page for the same fill or agent. */
(() => {
  'use strict';
  const W = 1200, H = 630, LIME = '#CCFF00', INK = '#050608', TXT = '#EEF1F8', MUT = '#8E97A8', MUT2 = '#7E879A', RED = '#FF4D6D';
  const DISP = '"Unbounded", sans-serif', SANS = '"Geist", system-ui, sans-serif', MONO = '"Geist Mono", ui-monospace, monospace';
  let markImg = null, qrLib = null;
  const img = (src) => new Promise((ok) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => ok(null); i.src = src; });
  const mark = () => markImg || (markImg = img('/assets/img/mark-still.png?v=c78f37e699'));
  const qrLoad = () => qrLib || (qrLib = new Promise((ok) => {
    if (window.qrcode) return ok(window.qrcode);
    const s = document.createElement('script'); s.src = '/vendor/qrcode-1.4.4.js'; s.onload = () => ok(window.qrcode || null); s.onerror = () => ok(null); document.head.appendChild(s);
  }));
  async function fonts() { try { await Promise.all([document.fonts.load('800 64px Unbounded'), document.fonts.load('500 24px Geist'), document.fonts.load('500 24px "Geist Mono"')]); } catch (e) {} }
  function fit(ctx, text, max, size, weight, family) {
    let s = size; ctx.font = `${weight} ${s}px ${family}`;
    while (ctx.measureText(text).width > max && s > 14) { s -= 2; ctx.font = `${weight} ${s}px ${family}`; }
    return s;
  }
  function wrap(ctx, text, x, y, max, lh, lines) {
    const words = String(text).split(/\s+/); let line = '', n = 0;
    for (const w of words) {
      const t = line ? line + ' ' + w : w;
      if (ctx.measureText(t).width > max && line) { ctx.fillText(line, x, y + n * lh); line = w; if (++n >= lines) return; } else line = t;
    }
    if (line && n < lines) ctx.fillText(line, x, y + n * lh);
  }
  function corners(x, bx, by, bw, bh, col, s = 18) {
    x.strokeStyle = col; x.lineWidth = 2; x.beginPath();
    x.moveTo(bx, by + s); x.lineTo(bx, by); x.lineTo(bx + s, by);
    x.moveTo(bx + bw - s, by); x.lineTo(bx + bw, by); x.lineTo(bx + bw, by + s);
    x.moveTo(bx + bw, by + bh - s); x.lineTo(bx + bw, by + bh); x.lineTo(bx + bw - s, by + bh);
    x.moveTo(bx + s, by + bh); x.lineTo(bx, by + bh); x.lineTo(bx, by + bh - s); x.stroke();
  }
  async function qr(x, url, bx, by, size) {
    const q = await qrLoad(); if (!q) return false;
    try {
      const code = q(0, 'M'); code.addData(url); code.make();
      const n = code.getModuleCount(), pad = 12, cell = (size - pad * 2) / n;
      x.fillStyle = TXT; x.beginPath(); x.roundRect ? x.roundRect(bx, by, size, size, 12) : x.rect(bx, by, size, size); x.fill();
      x.fillStyle = INK;
      for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (code.isDark(r, c)) x.fillRect(Math.floor(bx + pad + c * cell), Math.floor(by + pad + r * cell), Math.ceil(cell), Math.ceil(cell));
      return true;
    } catch (e) { return false; }
  }
  // o = { kicker, big, sub, tone: 'up'|'down', stats: [[value, label]…] (≤3), body, foot, qr: url, qrLabel }
  async function card(o) {
    await fonts();
    const c = document.createElement('canvas'); c.width = W; c.height = H;
    const x = c.getContext('2d');
    x.fillStyle = INK; x.fillRect(0, 0, W, H);
    const g = x.createRadialGradient(W * 0.84, H * 0.18, 10, W * 0.84, H * 0.18, 640); g.addColorStop(0, 'rgba(140, 134, 255, .22)'); g.addColorStop(1, 'rgba(140, 134, 255, 0)');
    x.fillStyle = g; x.fillRect(0, 0, W, H);
    const g2 = x.createRadialGradient(W * 0.1, H, 10, W * 0.1, H, 520); g2.addColorStop(0, 'rgba(204, 255, 0, .10)'); g2.addColorStop(1, 'rgba(204, 255, 0, 0)');
    x.fillStyle = g2; x.fillRect(0, 0, W, H);
    x.strokeStyle = 'rgba(226, 232, 255, .05)'; x.lineWidth = 1;
    for (let i = 88; i < W; i += 88) { x.beginPath(); x.moveTo(i + .5, 0); x.lineTo(i + .5, H); x.stroke(); }
    for (let i = 88; i < H; i += 88) { x.beginPath(); x.moveTo(0, i + .5); x.lineTo(W, i + .5); x.stroke(); }
    corners(x, 28, 28, W - 56, H - 56, 'rgba(226, 232, 255, .28)', 22);
    const hasQr = !!o.qr, maxW = hasQr ? 790 : 1050;
    const m = await mark(); if (m) x.drawImage(m, 70, 66, 40, 40);
    x.fillStyle = TXT; x.font = `700 24px ${DISP}`; x.letterSpacing = '2px'; x.fillText('GWEIHOOD', 124, 96); x.letterSpacing = '0px';
    x.fillStyle = LIME; x.font = `500 18px ${MONO}`; x.letterSpacing = '3px'; x.fillText(String(o.kicker || '').toUpperCase(), 72, 176); x.letterSpacing = '0px';
    x.fillStyle = o.tone === 'down' ? RED : o.tone === 'up' ? LIME : TXT;
    fit(x, o.big || '', maxW, 96, 800, DISP); x.fillText(o.big || '', 68, 276);
    x.fillStyle = TXT; fit(x, o.sub || '', maxW, 32, 500, SANS); x.fillText(o.sub || '', 72, 330);
    if (o.body) { x.fillStyle = MUT; x.font = `400 22px ${SANS}`; wrap(x, o.body, 72, 378, maxW, 30, 2); }
    if (o.stats && o.stats.length) {
      const n = Math.min(3, o.stats.length), bw = hasQr ? 248 : 320, gap = 18;
      o.stats.slice(0, n).forEach(([v, l], i) => {
        const bx = 72 + i * (bw + gap), by = 380;
        x.fillStyle = 'rgba(11, 13, 18, .92)'; x.strokeStyle = 'rgba(226, 232, 255, .16)'; x.lineWidth = 1.5;
        x.beginPath(); x.roundRect ? x.roundRect(bx, by, bw, 100, 12) : x.rect(bx, by, bw, 100); x.fill(); x.stroke();
        x.fillStyle = TXT; fit(x, String(v), bw - 40, 36, 500, MONO); x.fillText(String(v), bx + 20, by + 52);
        x.fillStyle = MUT; x.font = `400 15px ${MONO}`; x.letterSpacing = '1.5px'; x.fillText(String(l).toUpperCase(), bx + 20, by + 82); x.letterSpacing = '0px';
      });
    }
    if (hasQr) {
      const s = 236, bx = W - 72 - s, by = 150;
      corners(x, bx - 12, by - 12, s + 24, s + 24, 'rgba(204, 255, 0, .7)', 16);
      const ok = await qr(x, o.qr, bx, by, s);
      if (ok) { x.fillStyle = MUT; x.font = `500 14px ${MONO}`; x.letterSpacing = '2px'; const t = String(o.qrLabel || 'SCAN TO VERIFY'); x.fillText(t, bx + (s - x.measureText(t).width) / 2, by + s + 40); x.letterSpacing = '0px'; }
    }
    x.fillStyle = 'rgba(226, 232, 255, .09)'; x.fillRect(72, H - 104, W - 144, 1);
    x.fillStyle = LIME; x.font = `500 20px ${MONO}`; x.fillText(o.foot || 'gweihood.xyz', 72, H - 64);
    x.fillStyle = MUT2; x.font = `400 17px ${MONO}`; const r = 'Paper money. Real prices. Every fill signed.'; x.fillText(r, W - 72 - x.measureText(r).width, H - 65);
    return new Promise((ok) => c.toBlob((b) => ok(b), 'image/png'));
  }
  // o = { text, url, blob, name }
  async function share(o) {
    const file = o.blob ? new File([o.blob], o.name || 'gweihood.png', { type: 'image/png' }) : null;
    try {
      if (file && navigator.canShare && navigator.canShare({ files: [file] }) && /Mobi|Android|iPhone|iPad/i.test(navigator.userAgent)) { await navigator.share({ files: [file], text: o.text + ' ' + o.url }); return 'shared'; }
    } catch (e) { if (e && e.name === 'AbortError') return 'cancelled'; }
    if (file) { const a = document.createElement('a'); a.href = URL.createObjectURL(file); a.download = file.name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 4000); }
    window.open('https://x.com/intent/post?text=' + encodeURIComponent(o.text) + '&url=' + encodeURIComponent(o.url), '_blank', 'noopener');
    const t = window.BX && window.BX.toast ? window.BX.toast : window.HD && window.HD.toast ? window.HD.toast : null;
    if (t) t(file ? 'Card saved. Attach it to your post on X.' : 'Opening X…');
    return 'intent';
  }
  window.BSHARE = { card, share };
})();
