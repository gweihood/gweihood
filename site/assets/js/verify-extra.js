/* GWEIHOOD · /verify extras: the receipt signer from /api/proof/key (else config.receiptSigner), and the npx line once npm is live. */
(() => {
  'use strict';
  const D = document, CFG = window.GWEIHOOD || {};
  const s = D.querySelector('[data-cfg-signer]');
  const show = (a) => { if (s && /^0x[0-9a-fA-F]{40}$/.test(a || '')) s.textContent = a; };
  show(CFG.receiptSigner);
  fetch('/api/proof/key', { cache: 'no-store' }).then((r) => (r.ok ? r.json() : null)).then((j) => { if (j && j.address) show(j.address); }).catch(() => {});
  const npm = CFG.links && CFG.links.npm, n = D.querySelector('[data-npx-note]');
  if (npm && n) n.innerHTML = 'Same checks, offline, from the <a class="link" href="' + npm.replace(/"/g, '') + '" target="_blank" rel="noopener">npm package</a>.';
})();
