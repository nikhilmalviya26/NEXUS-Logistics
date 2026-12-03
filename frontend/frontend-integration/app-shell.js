/*
 Protected-page shell. Load in <head> of every app page, after api-client.js and ui.js.
  1. No/expired token  -> redirect to Login immediately (page content is never shown).
  2. Validates the JWT with GET /auth/me (a rejected token logs the user out).
  3. Fills the header profile, adds a Logout button, sets the Disruptions badge + bell.
*/
(function (global) {
  'use strict';
  const N = global.NEXUS;
  const html = document.documentElement;

  if (global.location.protocol === 'file:') {
    document.addEventListener('DOMContentLoaded', function () {
      const b = document.createElement('div');
      b.style.cssText = 'background:#FEF3C7;color:#92400E;padding:8px 16px;font:500 13px Inter,system-ui,sans-serif;text-align:center;';
      b.textContent = 'This file was opened directly from disk. Start the backend and open http://127.0.0.1:8000 instead (see README).';
      document.body.prepend(b);
    });
  }

  if (!N.auth.isAuthenticated()) {
    const here = global.location.pathname.split('/').filter(Boolean).slice(-2, -1)[0];
    N.auth.logout(N.auth.getToken() ? 'expired' : 'login_required', N.APP_PAGE_FOLDERS.indexOf(here) !== -1 ? here : null);
    return;
  }

  // Hide until the session is confirmed (failsafe reveal after 6s).
  html.style.visibility = 'hidden';
  const reveal = function () { html.style.visibility = ''; };
  const failsafe = setTimeout(reveal, 6000);

  function fillProfile(user) {
    const name = user.full_name || user.email || 'User';
    const set = function (id, text) { const el = document.getElementById(id); if (el) el.textContent = text; };
    set('nx-user-avatar', N.initials(name));
    set('nx-user-name', name);
    set('nx-user-role', user.company_name || user.email || '');
    const box = document.getElementById('nx-user-box');
    if (box) box.title = user.email || '';
  }

  function addLogoutButton() {
    const box = document.getElementById('nx-user-box');
    if (!box || document.getElementById('nx-logout-btn')) return;
    const btn = document.createElement('button');
    btn.id = 'nx-logout-btn';
    btn.type = 'button';
    btn.setAttribute('aria-label', 'Log out');
    btn.title = 'Log out';
    const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><polyline points="16 17 21 12 16 7"/><line x1="21" x2="9" y1="12" y2="12"/></svg>';
    if (document.querySelector('.topbar')) { // plain-CSS Routes page
      btn.style.cssText = 'margin-left:10px;width:32px;height:32px;border:1px solid #e5eaf2;background:#fff;border-radius:8px;cursor:pointer;display:inline-flex;align-items:center;justify-content:center;color:#718096;';
    } else { // Tailwind pages: same classes as the notification button
      btn.className = 'inline-flex items-center justify-center w-9 h-9 rounded bg-surface text-on-surface-variant border border-outline-variant hover:bg-surface-container-low hover:text-on-surface transition-colors duration-state-change';
    }
    btn.innerHTML = svg;
    btn.addEventListener('click', function () { N.auth.logout('loggedout'); });
    box.insertAdjacentElement('afterend', btn);
  }

  function applyBadges(openCount) {
    const badge = document.getElementById('nx-disruption-badge');
    if (badge) { badge.textContent = openCount; badge.style.display = openCount > 0 ? '' : 'none'; }
    const dot = document.getElementById('nx-notif-dot');
    if (dot) dot.style.display = openCount > 0 ? '' : 'none';
    const bell = document.getElementById('nx-notif-btn');
    if (bell) bell.setAttribute('aria-label', 'Notifications (' + openCount + ' open disruption' + (openCount === 1 ? '' : 's') + ')');
  }
  N.shell = { applyBadges: applyBadges };

  document.addEventListener('DOMContentLoaded', async function () {
    addLogoutButton();
    const cached = N.auth.getUser();
    if (cached) fillProfile(cached);
    const bell = document.getElementById('nx-notif-btn');
    if (bell) bell.addEventListener('click', function () { N.go('disruptions'); });
    try {
      const user = await N.api('/auth/me');
      N.auth.setUser(user);
      fillProfile(user);
      reveal();
      N.api('/dashboard/summary').then(function (s) { applyBadges(s.open_disruptions || 0); }).catch(function () { /* badge is optional */ });
    } catch (e) {
      reveal();
      if (e.status !== 401) N.showError(e.message, function () { global.location.reload(); });
    } finally {
      clearTimeout(failsafe);
    }
  });
})(window);
