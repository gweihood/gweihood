/* GWEIHOOD boot (sync, in <head>): marks JS on, so reveal states apply only when scripts run. Nothing else. */
(function () { var d = document.documentElement; d.classList.add('js'); if (window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches) d.classList.add('rm'); })();
