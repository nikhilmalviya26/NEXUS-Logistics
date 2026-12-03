/* Small UI helpers shared by all NEXUS pages: toasts, escaping, formatting, busy buttons, error banner. */
(function (global) {
  'use strict';
  const N = global.NEXUS = global.NEXUS || {};

  const COLORS = { // design-system tokens only
    success: ['#DCFCE7', '#166534', '#15803D'],
    error: ['#FEE2E2', '#991B1B', '#B91C1C'],
    info: ['#DBEAFE', '#1E40AF', '#2563EB'],
  };

  function esc(v) {
    return String(v == null ? '' : v).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  function toast(message, type) {
    type = COLORS[type] ? type : 'success';
    let host = document.getElementById('nx-toasts');
    if (!host) {
      host = document.createElement('div');
      host.id = 'nx-toasts';
      host.setAttribute('aria-live', 'polite');
      host.style.cssText = 'position:fixed;top:76px;right:16px;z-index:100;display:flex;flex-direction:column;gap:8px;max-width:360px;';
      document.body.appendChild(host);
    }
    const c = COLORS[type];
    const el = document.createElement('div');
    el.setAttribute('role', type === 'error' ? 'alert' : 'status');
    el.style.cssText = 'background:' + c[0] + ';color:' + c[1] + ';border:1px solid ' + c[2] +
      ';border-radius:8px;padding:10px 14px;font:500 13px/18px Inter,system-ui,sans-serif;box-shadow:0 1px 2px rgba(15,23,42,.05);';
    el.textContent = message;
    host.appendChild(el);
    setTimeout(function () { el.remove(); }, type === 'error' ? 6000 : 3500);
  }

  function timeAgo(iso) {
    if (!iso) return '';
    const t = new Date(iso).getTime();
    if (isNaN(t)) return '';
    const s = Math.max(0, Math.round((Date.now() - t) / 1000));
    if (s < 45) return 'just now';
    const m = Math.round(s / 60);
    if (m < 60) return m + (m === 1 ? ' min ago' : ' mins ago');
    const h = Math.round(m / 60);
    if (h < 24) return h + (h === 1 ? ' hr ago' : ' hrs ago');
    const d = Math.round(h / 24);
    return d + (d === 1 ? ' day ago' : ' days ago');
  }

  function initials(name) {
    const parts = String(name || '').trim().split(/\s+/).filter(Boolean);
    if (!parts.length) return '?';
    return ((parts[0][0] || '') + (parts.length > 1 ? parts[parts.length - 1][0] : '')).toUpperCase();
  }

  function num(n) { return Number(n || 0).toLocaleString('en-IN'); }
  function pct(a, b) { return b ? Math.round((a / b) * 1000) / 10 : 0; }

  // Disable a button and swap its label while a request is running.
  function setBusy(btn, busy, busyLabel) {
    if (!btn) return;
    if (busy) {
      btn.dataset.nxLabel = btn.innerHTML;
      btn.disabled = true;
      btn.style.opacity = '0.7';
      btn.style.cursor = 'wait';
      if (busyLabel) btn.textContent = busyLabel;
    } else {
      if (btn.dataset.nxLabel !== undefined) btn.innerHTML = btn.dataset.nxLabel;
      btn.disabled = false;
      btn.style.opacity = '';
      btn.style.cursor = '';
    }
  }

  // Inline error banner at the top of <main> with an optional Retry button.
  function showError(message, retry) {
    clearError();
    const main = document.querySelector('main');
    if (!main) { toast(message, 'error'); return; }
    const box = document.createElement('div');
    box.id = 'nx-page-error';
    box.setAttribute('role', 'alert');
    box.style.cssText = 'background:#FEE2E2;color:#991B1B;border:1px solid #B91C1C;border-radius:8px;padding:10px 14px;' +
      'font:500 13px/18px Inter,system-ui,sans-serif;display:flex;align-items:center;justify-content:space-between;gap:12px;';
    const span = document.createElement('span');
    span.textContent = message;
    box.appendChild(span);
    if (retry) {
      const b = document.createElement('button');
      b.type = 'button';
      b.textContent = 'Retry';
      b.style.cssText = 'background:#FFFFFF;color:#991B1B;border:1px solid #B91C1C;border-radius:6px;padding:4px 12px;font:500 12px Inter,system-ui,sans-serif;cursor:pointer;';
      b.addEventListener('click', retry);
      box.appendChild(b);
    }
    main.prepend(box);
  }
  function clearError() { const e = document.getElementById('nx-page-error'); if (e) e.remove(); }

  function icons() { if (global.lucide && global.lucide.createIcons) { try { global.lucide.createIcons(); } catch (e) { /* ignore */ } } }

  function go(pageKey) { global.location.href = N.pageUrl(pageKey); }

  Object.assign(N, { esc: esc, toast: toast, timeAgo: timeAgo, initials: initials, num: num, pct: pct,
    setBusy: setBusy, showError: showError, clearError: clearError, icons: icons, go: go });
})(window);
