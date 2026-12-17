// Gweihood live mark: a tiny 3D particle ETH crystal drawn on a 2D canvas.
// mountMark(canvas, {inverse, density, pulseEvery, speed}) -> {pulse(), destroy()}
// Same geometry as the 3D hero. Rotates slowly, twinkles, pulses top→bottom,
// leaks a little "gas" from the top, and tilts toward the pointer.
// Site copy: skips drawing while off screen, small instances (<80 px) draw at ~30 fps, opts.still draws one frame only (icons/og).
export function mountMark(canvas, opts = {}) {
  const inverse = !!opts.inverse;
  const density = opts.density ?? 1;
  const pulseEvery = opts.pulseEvery ?? 2.2;
  const speed = opts.speed ?? 0.55;
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const ctx = canvas.getContext('2d');
  const DPR = Math.min(devicePixelRatio || 1, 2);

  // geometry (hero units)
  const T = [0, 1.9, 0], B = [0, -1.62, 0];
  const ring = (y, r) => [0, 1, 2, 3].map(i => [Math.cos(i * Math.PI / 2) * r, y, Math.sin(i * Math.PI / 2) * r]);
  const U = ring(0.12, 1.14), L = ring(-0.2, 1.05);
  const edges = [], tris = [];
  for (let i = 0; i < 4; i++) { const j = (i + 1) % 4;
    edges.push([T, U[i]], [U[i], U[j]], [B, L[i]], [L[i], L[j]]);
    tris.push([T, U[i], U[j]], [B, L[i], L[j]]); }
  let seed = 11; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const lerp = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
  const P = []; // [x,y,z, kind(1 edge / 0 face / 2 core), phase, size]
  const nE = Math.round(420 * density), nF = Math.round(760 * density), nC = Math.round(46 * density);
  for (let i = 0; i < nE; i++) { const e = edges[(rnd() * edges.length) | 0]; const p = lerp(e[0], e[1], rnd()); P.push([...p, 1, rnd() * 6.28, 0.62 + rnd() * 0.32]); }
  for (let i = 0; i < nF; i++) { const t = tris[(rnd() * tris.length) | 0]; let u = rnd(), v = rnd(); if (u + v > 1) { u = 1 - u; v = 1 - v; }
    const p = [t[0][0] + (t[1][0] - t[0][0]) * u + (t[2][0] - t[0][0]) * v, t[0][1] + (t[1][1] - t[0][1]) * u + (t[2][1] - t[0][1]) * v, t[0][2] + (t[1][2] - t[0][2]) * u + (t[2][2] - t[0][2]) * v];
    P.push([...p, 0, rnd() * 6.28, 0.34 + rnd() * 0.3]); }
  for (let i = 0; i < nC; i++) { const a = rnd() * 6.28, b = rnd() * 3.14, r = Math.pow(rnd(), 2) * 0.32; P.push([Math.cos(a) * Math.sin(b) * r, Math.cos(b) * r * 1.4, Math.sin(a) * Math.sin(b) * r, 2, rnd() * 6.28, 0.8]); }
  const V = Array.from({ length: Math.round(26 * density) }, () => { const t = tris[(rnd() * 8 | 0) * 2 % 8]; let u = rnd(), v = rnd(); if (u + v > 1) { u = 1 - u; v = 1 - v; }
    return { b: [t[0][0] + (t[1][0] - t[0][0]) * u + (t[2][0] - t[0][0]) * v, t[0][1] + (t[1][1] - t[0][1]) * u + (t[2][1] - t[0][1]) * v, t[0][2] + (t[1][2] - t[0][2]) * u + (t[2][2] - t[0][2]) * v], o: rnd(), s: 0.05 + rnd() * 0.08, w: rnd() * 6.28 }; });

  const C = inverse
    ? { edge: [5, 6, 8], face: [5, 6, 8], core: [5, 6, 8], hot: [5, 6, 8], comp: 'source-over' }
    : { edge: [204, 255, 0], face: [150, 145, 255], core: [235, 255, 150], hot: [240, 255, 170], comp: 'lighter' };

  let W = 0, H = 0;
  // resizing a canvas clears it: only touch width/height when they change, and redraw a still frame afterwards
  const size = () => { const r = canvas.getBoundingClientRect(); W = Math.max(1, r.width); H = Math.max(1, r.height);
    const cw = Math.round(W * DPR), ch = Math.round(H * DPR);
    if (canvas.width !== cw || canvas.height !== ch) { canvas.width = cw; canvas.height = ch; if (opts.still) requestAnimationFrame(frame); } };
  size(); const ro = new ResizeObserver(size); ro.observe(canvas);
  let onScreen = true;
  const io = 'IntersectionObserver' in window ? new IntersectionObserver((es) => { onScreen = es[es.length - 1].isIntersecting; }) : null;
  if (io) io.observe(canvas);
  let flip = 0;

  let mx = 0, my = 0, tx = 0, ty = 0;
  const onMove = e => { const r = canvas.getBoundingClientRect(); tx = Math.max(-1, Math.min(1, (e.clientX - (r.left + r.width / 2)) / 400)); ty = Math.max(-1, Math.min(1, (e.clientY - (r.top + r.height / 2)) / 400)); };
  addEventListener('pointermove', onMove);

  let t0 = performance.now(), pulseAt = -10, nextPulse = 0.6, raf = 0, last = t0;
  const api = { pulse() { pulseAt = (performance.now() - t0) / 1000 * (reduce ? 0.12 : 1); }, destroy() { cancelAnimationFrame(raf); ro.disconnect(); if (io) io.disconnect(); removeEventListener('pointermove', onMove); } };

  function frame(now) {
    if (!opts.still) raf = requestAnimationFrame(frame);
    if (document.hidden || !onScreen) { last = now; return; }
    if (Math.min(W, H) < 80 && !opts.still && (flip = flip ^ 1)) return;
    const dt = Math.min(0.05, (now - last) / 1000); last = now;
    const t = opts.still ? (opts.at ?? 2.4) : (now - t0) / 1000 * (reduce ? 0.12 : 1);
    if (!reduce && pulseEvery && t > nextPulse) { pulseAt = t; nextPulse = t + pulseEvery; }
    mx += (tx - mx) * Math.min(1, dt * 3); my += (ty - my) * Math.min(1, dt * 3);
    const ay = t * speed + mx * 0.6, ax = 0.18 + my * 0.25;
    const cy = Math.cos(ay), sy = Math.sin(ay), cx = Math.cos(ax), sx = Math.sin(ax);
    const S = Math.min(W, H) / 4.3 * DPR, ox = canvas.width / 2, oy = canvas.height / 2 + 0.1 * S, d = 7;
    const small = Math.min(W, H) < 80;
    const mn = Math.min(W, H), mid = mn >= 80 && mn < 200;
    const dotR = (small ? Math.max(0.7, mn / 60) : mid ? mn / 92 : Math.max(0.6, mn / 170)) * DPR;
    ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.globalCompositeOperation = C.comp;
    const age = t - pulseAt, wy = 2.1 - age * 3.4, fade = Math.max(0, 1 - age / 1.6);
    const F = small ? 0.95 : mid ? 0.92 : 0.86;
    const proj = (x, y, z) => { const X = x * cy + z * sy, Z0 = -x * sy + z * cy; const Y = y * cx - Z0 * sx, Z = y * sx + Z0 * cx; const k = d / (d - Z); return [ox + X * S * k * F, oy - Y * S * k * F, Z, k]; };
    if (!inverse) { const g = ctx.createRadialGradient(ox, oy - 0.05 * S, 0, ox, oy, S * 1.6); const pa = 0.10 + 0.16 * fade;
      g.addColorStop(0, `rgba(204,255,0,${(pa * 0.6).toFixed(3)})`); g.addColorStop(0.35, `rgba(140,134,255,${(pa * 0.7).toFixed(3)})`); g.addColorStop(1, 'rgba(140,134,255,0)');
      ctx.fillStyle = g; ctx.fillRect(0, 0, canvas.width, canvas.height); }
    for (const p of P) {
      const band = Math.exp(-Math.pow((p[1] - wy) * 2.4, 2)) * fade;
      const sc = 1 + band * 0.08;
      const [X, Y, Z, k] = proj(p[0] * sc, p[1], p[2] * sc);
      const depth = 0.55 + 0.45 * Math.max(-1, Math.min(1, (Z + 1.1) / 1.6));
      const tw = 0.72 + 0.28 * Math.sin(t * 3.1 + p[4]);
      let col = p[3] === 1 ? C.edge : p[3] === 2 ? C.core : C.face;
      let a = (p[3] === 1 ? 0.95 : p[3] === 2 ? 0.8 + 0.2 * Math.sin(t * 2 + p[4]) : 0.55) * depth * tw;
      let r = dotR * p[5] * k;
      if (p[3] === 2) { const b2 = Math.exp(-age * 2.4); r *= 1 + b2 * 0.8; a = Math.min(1, a + b2 * 0.5); }
      if (band > 0.02) { col = C.hot; a = Math.min(1, a + band * 0.7); r *= 1 + band * 0.6; }
      if (inverse) a = Math.min(1, a * (p[3] === 0 ? 0.55 : 1.1));
      ctx.fillStyle = `rgba(${col[0]},${col[1]},${col[2]},${a.toFixed(3)})`;
      ctx.beginPath(); ctx.arc(X, Y, r, 0, 6.283); ctx.fill();
    }
    // gas vapour leaking from the top
    for (const v of V) {
      const life = (t * v.s * 3 + v.o) % 1;
      if (small) continue;
      const p = [v.b[0] + Math.sin(life * 5 + v.w) * 0.22 * life, v.b[1] + life * 1.25, v.b[2] + Math.cos(life * 4 + v.w) * 0.22 * life];
      const [X, Y, , k] = proj(...p);
      const a = (1 - life) * Math.min(1, life * 8) * (inverse ? 0.5 : 0.6);
      ctx.fillStyle = `rgba(${C.edge[0]},${C.edge[1]},${C.edge[2]},${a.toFixed(3)})`;
      ctx.beginPath(); ctx.arc(X, Y, dotR * 0.8 * k, 0, 6.283); ctx.fill();
    }
  }
  raf = requestAnimationFrame(frame);
  return api;
}
