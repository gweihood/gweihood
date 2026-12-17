/* GWEIHOOD · 404: /agents/<community id> goes to the terminal's agent view; any other unknown /agents/<x> goes to the index. */
(() => {
  'use strict';
  const m = location.pathname.match(/^\/agents\/([a-z0-9-]{2,24})\/?$/i);
  if (!m) return;
  const id = m[1].toLowerCase();
  if (/^u[0-9a-f]{6,}$/.test(id)) { location.replace('/app#agent/' + id); return; }
  setTimeout(() => location.replace('/agents'), 2400);
  const l = document.querySelector('.nf .lead');
  if (l) l.textContent = 'There is no agent called "' + id + '". Taking you to the six agents.';
})();
