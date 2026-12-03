/*
 NEXUS API client + session helpers (loaded on EVERY page, before any other NEXUS script).

 - Same-origin when the page is served by the backend (http://127.0.0.1:8000/app/...).
 - Otherwise (e.g. VS Code Live Server on :5500) it calls http://<same host>:8000/api.
 - Override anywhere with:  <script>window.NEXUS_API_BASE = "https://api.example.com/api";</script>
*/
(function (global) {
  'use strict';

  const TOKEN_KEY = 'nexus_access_token';
  const USER_KEY = 'nexus_user';

  // Folder names of every page, so redirects can be validated (no open redirects).
  const PAGES = {
    login: 'nexus_logistics_login',
    register: 'nexus_logistics_create_account',
    verify: 'nexus_logistics_email_verification',
    forgot: 'nexus_logistics_forgot_password',
    reset: 'nexus_logistics_reset_password',
    dashboard: 'nexus_logistics_dashboard_desktop',
    parcels: 'nexus_logistics_parcel_management_desktop',
    riders: 'nexus_logistics_riders_management_desktop',
    routes: 'nexus_logistics_routes_optimization_desktop',
    disruptions: 'nexus_logistics_disruptions_management_desktop',
    ai: 'nexus_logistics_ai_predictions_desktop',
    analytics: 'nexus_logistics_analytics_management_desktop',
  };
  const APP_PAGE_FOLDERS = [PAGES.dashboard, PAGES.parcels, PAGES.riders, PAGES.routes,
    PAGES.disruptions, PAGES.ai, PAGES.analytics];

  function apiBase() {
    if (global.NEXUS_API_BASE) return String(global.NEXUS_API_BASE).replace(/\/$/, '');
    const loc = global.location;
    const http = loc.protocol === 'http:' || loc.protocol === 'https:';
    if (http && loc.pathname.indexOf('/app/') === 0) return loc.origin + '/api'; // served by FastAPI
    const host = http && loc.hostname ? loc.hostname : '127.0.0.1';
    return 'http://' + host + ':8000/api';
  }

  function pageUrl(key) {
    const folder = PAGES[key] || key;
    return '../' + folder + '/code.html';
  }

  class ApiError extends Error {
    constructor(message, status, data) {
      super(message);
      this.name = 'ApiError';
      this.status = status || 0;
      this.data = data || null;
    }
  }

  // FastAPI returns either {detail: "text"} or {detail: [{loc, msg}, ...]} (422).
  function formatDetail(data) {
    if (!data) return '';
    const d = data.detail !== undefined ? data.detail : data.message;
    if (typeof d === 'string') return d;
    if (Array.isArray(d)) {
      return d.map(function (e) {
        const field = Array.isArray(e.loc) ? e.loc.filter(function (x) { return x !== 'body'; }).join('.') : '';
        const msg = String(e.msg || 'Invalid value').replace(/^Value error, /, '');
        return field ? field + ': ' + msg : msg;
      }).join('; ');
    }
    return '';
  }

  // ---- session ----
  function safeGet(key) { try { return global.localStorage.getItem(key); } catch (e) { return null; } }
  function safeSet(key, v) { try { global.localStorage.setItem(key, v); } catch (e) { /* storage blocked */ } }
  function safeDel(key) { try { global.localStorage.removeItem(key); } catch (e) { /* ignore */ } }

  function tokenExpiry(token) {
    try {
      const part = token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/');
      const payload = JSON.parse(global.atob(part + '==='.slice((part.length + 3) % 4)));
      return payload.exp ? payload.exp * 1000 : null;
    } catch (e) { return null; }
  }

  const auth = {
    getToken: function () { return safeGet(TOKEN_KEY); },
    getUser: function () { try { return JSON.parse(safeGet(USER_KEY) || 'null'); } catch (e) { return null; } },
    setUser: function (u) { if (u) safeSet(USER_KEY, JSON.stringify(u)); },
    save: function (data) {
      if (data && data.access_token) safeSet(TOKEN_KEY, data.access_token);
      if (data && data.user) safeSet(USER_KEY, JSON.stringify(data.user));
    },
    clear: function () { safeDel(TOKEN_KEY); safeDel(USER_KEY); },
    isAuthenticated: function () {
      const t = auth.getToken();
      if (!t) return false;
      const exp = tokenExpiry(t);
      return !(exp && exp <= Date.now());
    },
    // Clears the session and goes to the login page. reason: 'expired' | 'loggedout' | 'login_required'
    logout: function (reason, next) {
      auth.clear();
      let url = pageUrl('login') + (reason ? '?reason=' + encodeURIComponent(reason) : '');
      if (next) url += (reason ? '&' : '?') + 'next=' + encodeURIComponent(next);
      global.location.replace(url);
    },
  };

  let redirecting = false;

  /*
   api('/parcels')                                  GET
   api('/parcels', {method:'POST', body:{...}})     JSON body is stringified for you
   api('/auth/login', {method:'POST', body, auth:false})   public endpoint: a 401 is just "wrong credentials"
  */
  async function api(path, options) {
    options = options || {};
    const useAuth = options.auth !== false;
    const init = { method: options.method || 'GET', headers: Object.assign({ Accept: 'application/json' }, options.headers || {}) };
    if (options.body !== undefined) {
      init.headers['Content-Type'] = 'application/json';
      init.body = typeof options.body === 'string' ? options.body : JSON.stringify(options.body);
    }
    const token = auth.getToken();
    if (useAuth && token) init.headers.Authorization = 'Bearer ' + token;

    let res;
    try {
      res = await global.fetch(apiBase() + path, init);
    } catch (e) {
      throw new ApiError('Cannot reach the NEXUS server. Check that the backend is running (see README) and try again.', 0);
    }
    let data = null;
    const text = await res.text();
    if (text) { try { data = JSON.parse(text); } catch (e) { data = { detail: text.slice(0, 200) }; } }

    if (res.status === 401 && useAuth) {
      if (!redirecting) {
        redirecting = true;
        const here = global.location.pathname.split('/').filter(Boolean).slice(-2, -1)[0];
        auth.logout('expired', APP_PAGE_FOLDERS.indexOf(here) !== -1 ? here : null);
      }
      throw new ApiError('Your session has expired. Please log in again.', 401, data);
    }
    if (!res.ok) throw new ApiError(formatDetail(data) || ('Request failed (' + res.status + ')'), res.status, data);
    return data;
  }

  global.NEXUS = global.NEXUS || {};
  Object.assign(global.NEXUS, { api: api, auth: auth, ApiError: ApiError, pageUrl: pageUrl, PAGES: PAGES,
    APP_PAGE_FOLDERS: APP_PAGE_FOLDERS, apiBase: apiBase, formatDetail: formatDetail });

  // Backwards-compatible helper from the starter kit.
  global.nexusFetch = function (path, options) {
    options = options || {};
    return api(path, { method: options.method, body: options.body, headers: options.headers });
  };
})(window);
