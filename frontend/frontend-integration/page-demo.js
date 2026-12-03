/* Pages with no backend API yet (Routes, AI Predictions, Analytics): keep the sample UI, but say so plainly. */
(function (global) {
  'use strict';
  const N = global.NEXUS;
  document.addEventListener('DOMContentLoaded', function () {
    const main = document.querySelector('main');
    if (!main || document.getElementById('nx-sample-notice')) return;
    const n = document.createElement('div');
    n.id = 'nx-sample-notice';
    n.setAttribute('role', 'note');
    n.style.cssText = 'background:#DBEAFE;color:#1E40AF;border:1px solid #2563EB;border-radius:8px;padding:8px 14px;margin-bottom:16px;font:500 13px/18px Inter,system-ui,sans-serif;';
    n.textContent = 'Sample data — this module is not connected to a backend API yet. Parcels, riders and disruptions elsewhere in the app use live data.';
    main.prepend(n);
  });
})(window);
