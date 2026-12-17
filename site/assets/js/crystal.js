/* GWEIHOOD hero: the particle ETH crystal (Three.js, points only, additive). Lime edges, violet faces, an inner crystal and a core.
   Gas vapour rises at a rate set by live gas; each new block sends a pulse down the crystal and a ripple across the floor; the six
   agents orbit and fire BUY / SELL beams (home.js fires them from the desk's REAL latest fills).
   mountCrystal(root, {mode:'hero'|'center', avoid?:Element, agents?:[names], quality?:'high'|'low'}) →
     { pulse(), fire(i, side, text), setHeat(gwei), setAgents(names), pause(), resume(), destroy(), ok }
   root holds: canvas[data-gl], [data-labels], optional [data-hud]. Pauses when off screen or the tab is hidden; DPR ≤ 1.75. */
import * as THREE from '/vendor/three.module.min.js';

export function mountCrystal(root, opts = {}) {
  const canvas = root.querySelector('canvas[data-gl]');
  const labelsEl = root.querySelector('[data-labels]');
  const hud = root.querySelector('[data-hud]');
  const mode = opts.mode || 'hero';
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  let renderer;
  try { renderer = new THREE.WebGLRenderer({ canvas, antialias: false, alpha: true, powerPreference: 'high-performance' }); }
  catch (e) { root.classList.add('no-gl'); return { ok: false, pulse() {}, fire() {}, setHeat() {}, setAgents() {}, pause() {}, resume() {}, destroy() {} }; }
  const PR = Math.min(devicePixelRatio || 1, 1.75);
  renderer.setPixelRatio(PR);
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(32, 1, 0.1, 100);
  camera.position.set(0, 0.35, 9.4);
  const rootG = new THREE.Group(); scene.add(rootG);
  const spin = new THREE.Group(); rootG.add(spin);
  const innerSpin = new THREE.Group(); rootG.add(innerSpin);

  /* ---------- crystal geometry ---------- */
  const T = new THREE.Vector3(0, 1.9, 0), B = new THREE.Vector3(0, -1.62, 0);
  const ring = (y, r) => [0, 1, 2, 3].map((i) => new THREE.Vector3(Math.cos(i * Math.PI / 2) * r, y, Math.sin(i * Math.PI / 2) * r));
  const U = ring(0.12, 1.14), L = ring(-0.2, 1.05);
  const tris = [], edges = [], caps = [];
  for (let i = 0; i < 4; i++) { const j = (i + 1) % 4; tris.push([T, U[i], U[j]], [B, L[i], L[j]]); edges.push([T, U[i]], [U[i], U[j]], [B, L[i]], [L[i], L[j]]); }
  caps.push([U[0], U[1], U[2]], [U[0], U[2], U[3]], [L[0], L[1], L[2]], [L[0], L[2], L[3]]);
  const triArea = (t) => new THREE.Vector3().subVectors(t[1], t[0]).cross(new THREE.Vector3().subVectors(t[2], t[0])).length() / 2;
  const areas = tris.map(triArea), areaSum = areas.reduce((x, y) => x + y);
  function sampleTri(t) { let a = Math.random(), b = Math.random(); if (a + b > 1) { a = 1 - a; b = 1 - b; }
    return new THREE.Vector3().copy(t[0]).addScaledVector(new THREE.Vector3().subVectors(t[1], t[0]), a).addScaledVector(new THREE.Vector3().subVectors(t[2], t[0]), b); }
  function pickTri() { let r = Math.random() * areaSum; for (let i = 0; i < tris.length; i++) { r -= areas[i]; if (r <= 0) return tris[i]; } return tris[tris.length - 1]; }

  const small = root.clientWidth < 900 || mode === 'center';
  const low = (opts.quality || 'high') === 'low';
  const k = (small ? 0.44 : 1) * (low ? 0.75 : 1) * (opts.density || 1);
  const N = { face: 36000 * k, edge: 15000 * Math.max(k, 0.47), cap: 5000 * k, vapor: 5200 * k, core: 1500 * Math.max(k, 0.47), inner: 6000 * k };
  Object.keys(N).forEach((key) => { N[key] = Math.round(N[key]); });

  function buildPoints(spec) {
    const total = spec.reduce((s, x) => s + x.n, 0);
    const pos = new Float32Array(total * 3), rnd = new Float32Array(total * 4), typ = new Float32Array(total);
    let q = 0;
    for (const s of spec) for (let i = 0; i < s.n; i++, q++) { const p = s.gen(); pos[q * 3] = p.x; pos[q * 3 + 1] = p.y; pos[q * 3 + 2] = p.z; rnd[q * 4] = Math.random(); rnd[q * 4 + 1] = Math.random(); rnd[q * 4 + 2] = Math.random(); rnd[q * 4 + 3] = Math.random(); typ[q] = s.t; }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('aRnd', new THREE.BufferAttribute(rnd, 4)); g.setAttribute('aType', new THREE.BufferAttribute(typ, 1));
    return g;
  }
  const onEdge = () => { const e = edges[(Math.random() * edges.length) | 0]; const t = Math.random(), j = 0.012; return new THREE.Vector3().lerpVectors(e[0], e[1], t).add(new THREE.Vector3((Math.random() - .5) * j, (Math.random() - .5) * j, (Math.random() - .5) * j)); };
  const onFace = () => sampleTri(pickTri());
  const inCore = () => { const v = new THREE.Vector3().randomDirection().multiplyScalar(Math.pow(Math.random(), 2.2) * 0.38); v.y = v.y * 1.4 - 0.04; return v; };

  const uniforms = { uTime: { value: 0 }, uPulse: { value: -10 }, uHeat: { value: 0.45 }, uPR: { value: PR }, uScale: { value: 1 } };
  const vert = `
uniform float uTime,uPulse,uHeat,uPR,uScale;
attribute vec4 aRnd; attribute float aType;
varying vec3 vCol; varying float vA;
void main(){
  vec3 p = position; float t = uTime;
  p += (aRnd.xyz-.5)*.02*sin(t*1.6+aRnd.w*6.2832);
  float age = t-uPulse;
  float wy = 2.1-age*3.4;
  float band = exp(-pow((p.y-wy)*2.4,2.))*smoothstep(1.5,0.,age);
  vec3 col; float size; float a;
  if(aType<.5){ float h=(p.y+1.6)/3.5; col=mix(vec3(.36,.38,1.),vec3(.86,.9,1.),clamp(aRnd.x*.55+h*.45,0.,1.)); size=1.5+aRnd.y*1.5; a=.30; p.xz*=1.+band*.07; }
  else if(aType<1.5){ col=mix(vec3(.82,1.,.25),vec3(1.),aRnd.x*.55); size=2.3+aRnd.y*1.8; a=.78; p.xz*=1.+band*.07; }
  else if(aType<2.5){ col=vec3(.5,.55,1.); size=1.3; a=.14; }
  else if(aType<3.5){ float life=fract(t*(.045+aRnd.x*.06)*(.6+uHeat)+aRnd.y);
     p.y+=life*2.4; p.x+=sin(life*5.+aRnd.z*6.2832)*.28*life; p.z+=cos(life*4.+aRnd.w*6.2832)*.28*life;
     col=vec3(.82,1.,.18); size=1.8+aRnd.z*2.2; a=(1.-life)*smoothstep(0.,.12,life)*(.2+.55*uHeat); }
  else if(aType<4.5){ col=vec3(.92,1.,.55); size=2.4+aRnd.y; a=.55+.4*sin(t*2.+aRnd.w*6.);
     float b2=exp(-age*2.2); p*=1.+b2*.35; a+=b2*.6; }
  else { float h=(p.y+1.6)/3.5; col=mix(vec3(.55,.5,1.),vec3(.8,.85,1.),h); size=1.2; a=.2; }
  col=mix(col,vec3(.82,1.,0.),band*.92); a+=band*.65;
  vec4 mv=modelViewMatrix*vec4(p,1.);
  gl_Position=projectionMatrix*mv;
  gl_PointSize=size*uPR*uScale*(9.4/-mv.z);
  vCol=col; vA=a;
}`;
  const frag = `varying vec3 vCol; varying float vA;
void main(){ vec2 c=gl_PointCoord-.5; float d=length(c); float s=smoothstep(.5,0.,d); s*=s; gl_FragColor=vec4(vCol, s*vA); }`;
  const mat = new THREE.ShaderMaterial({ uniforms, vertexShader: vert, fragmentShader: frag, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
  const crystal = new THREE.Points(buildPoints([{ n: N.face, t: 0, gen: onFace }, { n: N.edge, t: 1, gen: onEdge }, { n: N.cap, t: 2, gen: () => sampleTri(caps[(Math.random() * 4) | 0]) }, { n: N.core, t: 4, gen: inCore }]), mat);
  spin.add(crystal);
  spin.add(new THREE.Points(buildPoints([{ n: N.vapor, t: 3, gen: onFace }]), mat));
  innerSpin.add(new THREE.Points(buildPoints([{ n: N.inner, t: 5, gen: () => onFace().multiplyScalar(0.52) }]), mat));

  /* ---------- floor: dot grid with the block ripple ---------- */
  const fN = small ? 60 : 96, fS = 0.13;
  const fpos = new Float32Array(fN * fN * 3); let q = 0;
  for (let i = 0; i < fN; i++) for (let j = 0; j < fN; j++) { fpos[q++] = (i - fN / 2) * fS; fpos[q++] = 0; fpos[q++] = (j - fN / 2) * fS; }
  const fg = new THREE.BufferGeometry(); fg.setAttribute('position', new THREE.BufferAttribute(fpos, 3));
  const floorMat = new THREE.ShaderMaterial({ uniforms, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: `uniform float uTime,uPulse,uPR,uScale; varying float vA; varying float vR;
  void main(){ vec3 p=position; float r=length(p.xz); float age=uTime-uPulse; float rr=age*2.6;
   float w=exp(-pow((r-rr)*3.2,2.))*smoothstep(2.2,0.,age); p.y+=w*.09;
   vA=smoothstep(6.,1.2,r)*(.16+w*1.1); vR=w;
   vec4 mv=modelViewMatrix*vec4(p,1.); gl_Position=projectionMatrix*mv; gl_PointSize=(1.6+w*2.2)*uPR*uScale*(9.4/-mv.z); }`,
    fragmentShader: `varying float vA; varying float vR; void main(){ float d=length(gl_PointCoord-.5); float s=smoothstep(.5,.1,d);
   gl_FragColor=vec4(mix(vec3(.55,.6,.9),vec3(.82,1.,.0),clamp(vR*1.4,0.,1.)), s*vA); }` });
  const floor = new THREE.Points(fg, floorMat); floor.position.y = -2.35; rootG.add(floor);

  /* ---------- orbit ring with ticks ---------- */
  const R = 2.45, ticks = 240;
  const rp = new Float32Array(ticks * 3), rs = new Float32Array(ticks);
  for (let i = 0; i < ticks; i++) { const a = i / ticks * Math.PI * 2; rp[i * 3] = Math.cos(a) * R; rp[i * 3 + 1] = 0; rp[i * 3 + 2] = Math.sin(a) * R; rs[i] = i % 10 === 0 ? 3.2 : 1.4; }
  const rg = new THREE.BufferGeometry(); rg.setAttribute('position', new THREE.BufferAttribute(rp, 3)); rg.setAttribute('aS', new THREE.BufferAttribute(rs, 1));
  const ringMat = new THREE.ShaderMaterial({ uniforms, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: `attribute float aS; uniform float uPR,uScale; varying float vS; void main(){ vec4 mv=modelViewMatrix*vec4(position,1.); gl_Position=projectionMatrix*mv; gl_PointSize=aS*uPR*uScale*(9.4/-mv.z); vS=aS; }`,
    fragmentShader: `varying float vS; void main(){ float d=length(gl_PointCoord-.5); float s=smoothstep(.5,.05,d); gl_FragColor=vec4(vec3(.78,.82,1.), s*(vS>2.?.55:.28)); }` });
  const orbit = new THREE.Group(); orbit.rotation.x = 1.28; orbit.rotation.z = -0.12; rootG.add(orbit);
  orbit.add(new THREE.Points(rg, ringMat));

  /* ---------- agents on the ring ---------- */
  let names = (opts.agents && opts.agents.length ? opts.agents : ['WHALE', 'SNIPER', 'SCALPER', 'DEGEN', 'HODLER', 'ALPHA']).slice(0, 8);
  const agMat = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { uPR: uniforms.uPR, uScale: uniforms.uScale },
    vertexShader: `attribute vec3 aC; uniform float uPR,uScale; varying vec3 vC; void main(){ vec4 mv=modelViewMatrix*vec4(position,1.); gl_Position=projectionMatrix*mv; gl_PointSize=26.*uPR*uScale*(9.4/-mv.z); vC=aC; }`,
    fragmentShader: `varying vec3 vC; void main(){ float d=length(gl_PointCoord-.5); float core=smoothstep(.12,.0,d); float halo=smoothstep(.5,.0,d)*.35; gl_FragColor=vec4(vC*(core+halo)+core*.6, core+halo); }` });
  let agPos, agCol, agGeo, agPts, agents = [];
  function buildAgents() {
    if (agPts) { orbit.remove(agPts); agGeo.dispose(); }
    if (labelsEl) labelsEl.innerHTML = '';
    agPos = new Float32Array(names.length * 3); agCol = new Float32Array(names.length * 3).fill(0.85);
    names.forEach((n, i) => { if (n === 'ALPHA') { agCol[i * 3] = 0.62; agCol[i * 3 + 1] = 0.6; agCol[i * 3 + 2] = 1; } });
    agGeo = new THREE.BufferGeometry(); agGeo.setAttribute('position', new THREE.BufferAttribute(agPos, 3)); agGeo.setAttribute('aC', new THREE.BufferAttribute(agCol, 3));
    agPts = new THREE.Points(agGeo, agMat); orbit.add(agPts);
    agents = names.map((name, i) => {
      let el = null, act = null;
      if (labelsEl) { el = document.createElement('div'); el.className = 'ag'; el.innerHTML = '<div class="a"></div><div class="n"><i></i></div>'; el.querySelector('.n').appendChild(document.createTextNode(name)); labelsEl.appendChild(el); act = el.querySelector('.a'); }
      return { name, el, act, base: i / names.length * Math.PI * 2, world: new THREE.Vector3(), until: 0 };
    });
  }
  buildAgents();

  /* ---------- beams: a bright packet from an agent into the crystal ---------- */
  const beams = [];
  const beamMat = (c) => new THREE.LineBasicMaterial({ color: c, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false });
  let t = 0;
  function fire(i, side, text) {
    const a = agents[((i % agents.length) + agents.length) % agents.length]; if (!a) return;
    const buy = side !== 'sell';
    const target = onFace().multiplyScalar(0.95); spin.localToWorld(target);
    const start = a.world.clone();
    const g = new THREE.BufferGeometry().setFromPoints([start, start.clone()]);
    const line = new THREE.Line(g, beamMat(buy ? 0xCCFF00 : 0xFF4D6D)); scene.add(line);
    beams.push({ line, start, target, t0: t });
    if (a.el) { a.el.classList.remove('buy', 'sell'); a.el.classList.add(buy ? 'buy' : 'sell', 'fire'); a.act.textContent = text || (buy ? 'BUY' : 'SELL'); }
    a.until = t + 1.9;
  }

  /* ---------- layout (relative to root) ---------- */
  let W = 1, H = 1, avoidRight = 0;
  function layout() {
    const r = root.getBoundingClientRect(); W = Math.max(1, r.width); H = Math.max(1, r.height);
    renderer.setSize(W, H, false); camera.aspect = W / H; camera.updateProjectionMatrix();
    const halfW = Math.tan(THREE.MathUtils.degToRad(16)) * 9.4 * camera.aspect;
    floor.visible = W >= 900 && mode === 'hero';
    if (mode === 'center') { rootG.position.set(0, 0.2, 0); const s = Math.min(1, camera.aspect / 1.1) * (opts.scale || 0.8); rootG.scale.setScalar(s); uniforms.uScale.value = opts.pointScale || 1; }
    else if (W < 900) { rootG.position.set(0, opts.mobileY != null ? opts.mobileY : 1.72, 0); rootG.scale.setScalar(opts.mobileScale || 0.5); uniforms.uScale.value = 0.75; }
    else { rootG.position.set(halfW * 0.42, 0.16, 0); rootG.scale.setScalar(0.94 * Math.min(1, camera.aspect / 1.45)); uniforms.uScale.value = 1; }
    camera.updateMatrixWorld(); rootG.updateMatrixWorld(true);
    avoidRight = opts.avoid && W >= 900 ? opts.avoid.getBoundingClientRect().right - r.left + 24 : 0;
    if (hud) {
      if (W >= 900 && mode === 'hero') {
        const c = new THREE.Vector3(0, 0.14, 0); rootG.localToWorld(c); c.project(camera);
        const cx = (c.x + 1) / 2 * W, cy = (1 - c.y) / 2 * H;
        const ppu = H / (2 * Math.tan(THREE.MathUtils.degToRad(16)) * 9.4) * rootG.scale.x; const hh = 4.3 * ppu, ww = hh * 0.82;
        Object.assign(hud.style, { left: (cx - ww / 2) + 'px', top: (cy - hh / 2) + 'px', width: ww + 'px', height: hh + 'px', display: '' });
      } else hud.style.display = 'none';
    }
  }
  const ro = new ResizeObserver(() => layout()); ro.observe(root);
  layout();

  const mouse = { x: 0, y: 0, tx: 0, ty: 0 };
  const onMove = (e) => { mouse.tx = (e.clientX / innerWidth - .5) * 2; mouse.ty = (e.clientY / innerHeight - .5) * 2; };
  addEventListener('pointermove', onMove, { passive: true });

  /* ---------- loop (paused off screen / hidden tab) ---------- */
  const clock = new THREE.Clock();
  let raf = 0, running = false, visible = true, paused = false;
  const v3 = new THREE.Vector3();
  function frame() {
    raf = 0;
    if (!running) return;
    const dt = Math.min(clock.getDelta(), 0.05); t += reduce ? dt * 0.15 : dt;
    uniforms.uTime.value = t;
    mouse.x += (mouse.tx - mouse.x) * 0.04; mouse.y += (mouse.ty - mouse.y) * 0.04;
    spin.rotation.y = t * 0.2 + mouse.x * 0.35;
    innerSpin.rotation.y = -t * 0.35;
    rootG.rotation.x = mouse.y * 0.08; rootG.rotation.z = -mouse.x * 0.03;
    for (let i = 0; i < agents.length; i++) { const ang = agents[i].base + t * 0.12; agPos[i * 3] = Math.cos(ang) * R; agPos[i * 3 + 1] = 0; agPos[i * 3 + 2] = Math.sin(ang) * R; }
    agGeo.attributes.position.needsUpdate = true;
    scene.updateMatrixWorld();
    for (let i = 0; i < agents.length; i++) {
      const a = agents[i];
      a.world.set(agPos[i * 3], agPos[i * 3 + 1], agPos[i * 3 + 2]); orbit.localToWorld(a.world);
      if (a.el) {
        v3.copy(a.world).project(camera); const x = (v3.x + 1) / 2 * W, y = (1 - v3.y) / 2 * H;
        const back = a.world.z < rootG.position.z - 0.3;
        a.el.style.transform = `translate(${x.toFixed(1)}px,${y.toFixed(1)}px) translate(-50%,-150%)`;
        a.el.style.opacity = (x < avoidRight || y < 84 || x > W - 30 || y > H - 20) ? 0 : back ? 0.32 : 1;
        if (a.until && t > a.until) { a.el.classList.remove('fire'); a.until = 0; }
      }
    }
    for (let i = beams.length - 1; i >= 0; i--) {
      const b = beams[i]; const kk = (t - b.t0) / (reduce ? 0.2 : 0.55);
      const head = new THREE.Vector3().lerpVectors(b.start, b.target, Math.min(kk, 1));
      const tail = new THREE.Vector3().lerpVectors(b.start, b.target, Math.max(0, Math.min(1, kk - 0.35)));
      b.line.geometry.setFromPoints([tail, head]);
      b.line.material.opacity = kk < 1 ? 0.95 : Math.max(0, 1 - (kk - 1) * 2.2);
      if (kk > 1.5) { scene.remove(b.line); b.line.geometry.dispose(); b.line.material.dispose(); beams.splice(i, 1); }
    }
    renderer.render(scene, camera);
    raf = requestAnimationFrame(frame);
  }
  function setRun() {
    const want = visible && !paused && !document.hidden;
    if (want && !running) { running = true; clock.getDelta(); raf = requestAnimationFrame(frame); }
    else if (!want && running) { running = false; if (raf) cancelAnimationFrame(raf); raf = 0; }
  }
  const io = new IntersectionObserver((es) => { visible = es[es.length - 1].isIntersecting; setRun(); }, { rootMargin: '80px 0px' });
  io.observe(root);
  const onVis = () => setRun();
  document.addEventListener('visibilitychange', onVis);
  setRun();
  root.classList.add('is-gl');

  return {
    ok: true,
    pulse() { uniforms.uPulse.value = t; },
    fire,
    setHeat(gwei) { if (gwei > 0) uniforms.uHeat.value = THREE.MathUtils.clamp(Math.log10(gwei / 0.004) / Math.log10(40), 0.08, 1); },
    setAgents(list) { if (list && list.length && list.join() !== names.join()) { names = list.slice(0, 8); buildAgents(); } },
    agentIndex(name) { return names.indexOf(String(name || '').toUpperCase()); },
    pause() { paused = true; setRun(); }, resume() { paused = false; setRun(); },
    destroy() { running = false; if (raf) cancelAnimationFrame(raf); io.disconnect(); ro.disconnect(); removeEventListener('pointermove', onMove); document.removeEventListener('visibilitychange', onVis); renderer.dispose(); },
  };
}
