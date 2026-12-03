/* Disruptions Management: list/filter/select, log, resolve - via /disruptions (+ /riders, /parcels for context). */
(function (global) {
  'use strict';
  const N = global.NEXUS, esc = N.esc;
  const $ = function (id) { return document.getElementById(id); };
  const PILL_ON = 'px-3 py-1.5 rounded bg-primary text-on-primary font-label text-label-sm transition-colors duration-state-change whitespace-nowrap';
  const PILL_OFF = 'px-3 py-1.5 rounded bg-surface text-on-surface-variant border border-outline-variant hover:bg-surface-container-low font-label text-label-sm transition-colors duration-state-change whitespace-nowrap';
  const CARD_SEL = 'bg-surface border border-secondary ring-1 ring-secondary rounded-md p-gutter-md shadow-sm cursor-pointer flex flex-col gap-3';
  const CARD_OFF = 'bg-surface border border-outline-variant hover:border-secondary rounded-md p-gutter-md shadow-sm cursor-pointer flex flex-col gap-3 transition-colors duration-state-change';
  const LABEL = { Breakdown: 'Vehicle Breakdown', Unavailable: 'Rider Unavailable', Urgent: 'New Urgent Order', Cancellation: 'Customer Cancellation', Delay: 'Delivery Delay' };
  const ICON = { Breakdown: 'wrench', Unavailable: 'user-x', Urgent: 'zap', Cancellation: 'ban', Delay: 'clock' };
  const SEV = { High: 'bg-error-container text-on-error-container', Medium: 'bg-warning-container text-on-warning-container', Low: 'bg-surface-container text-on-surface-variant' };
  const FINAL = ['Delivered', 'Cancelled', 'Failed', 'RTO'];

  let items = [], riders = [], parcels = [], filter = 'All', selectedId = null, saving = false;

  const title = function (d) {
    const who = d.disruption_type === 'Breakdown' ? (d.rider_vehicle || d.rider_name) : d.rider_name;
    return (LABEL[d.disruption_type] || d.disruption_type) + (who ? ' — ' + who : '');
  };
  const affected = function (d) {
    return d.rider_id ? parcels.filter(function (p) { return p.rider_id === d.rider_id && FINAL.indexOf(p.status) === -1; }) : [];
  };
  const open = function () { return items.filter(function (d) { return d.status === 'Open'; }); };
  const sorted = function () {
    return items.slice().sort(function (a, b) {
      if (a.status !== b.status) return a.status === 'Open' ? -1 : 1;
      return String(b.created_at).localeCompare(String(a.created_at));
    });
  };

  function renderSummary() {
    const o = open();
    const ofType = function (t) { return o.filter(function (d) { return d.disruption_type === t; }); };
    const riderIds = {}; o.forEach(function (d) { if (d.rider_id) riderIds[d.rider_id] = 1; });
    const impacted = parcels.filter(function (p) { return riderIds[p.rider_id] && FINAL.indexOf(p.status) === -1; }).length;
    $('d-active').textContent = o.length; $('d-active-sub').textContent = N.num(impacted) + ' parcels impacted';
    const b = ofType('Breakdown'); $('d-breakdown').textContent = b.length;
    $('d-breakdown-sub').textContent = b.filter(function (d) { return d.severity === 'High'; }).length + ' high severity';
    const u = ofType('Unavailable'); $('d-unavail').textContent = u.length; $('d-unavail-sub').textContent = u.length ? 'Cover needed' : 'None open';
    const uc = ofType('Urgent').length + ofType('Cancellation').length; $('d-urgent').textContent = uc; $('d-urgent-sub').textContent = uc ? 'Route update needed' : 'None open';
    const dl = ofType('Delay'); $('d-delay').textContent = dl.length; $('d-delay-sub').textContent = dl.length ? 'Monitor ETAs' : 'None open';
    document.querySelectorAll('[data-disruption-filter]').forEach(function (btn) {
      const k = btn.getAttribute('data-disruption-filter');
      if (k === 'All') btn.textContent = 'All Incidents (' + items.length + ')';
      btn.className = k === filter ? PILL_ON : PILL_OFF; btn.setAttribute('aria-pressed', k === filter ? 'true' : 'false');
    });
  }

  function card(d) {
    const n = affected(d).length;
    return '<article data-disruption-card data-id="' + esc(d.id) + '" data-type="' + esc(d.disruption_type) + '" class="' + (d.id === selectedId ? CARD_SEL : CARD_OFF) + (d.status === 'Resolved' ? ' opacity-70' : '') + '">' +
      '<div class="flex items-start justify-between gap-3"><div class="flex items-start gap-3">' +
      '<div class="w-9 h-9 rounded bg-error-container text-on-error-container flex items-center justify-center shrink-0"><i data-lucide="' + (ICON[d.disruption_type] || 'alert-triangle') + '" class="w-4 h-4"></i></div>' +
      '<div><h2 class="font-headline text-title-sm text-on-surface">' + esc(title(d)) + '</h2>' +
      '<p class="font-body text-body-sm text-on-surface-variant">' + esc((d.rider_name || 'No rider linked') + (d.rider_zone ? ' • ' + d.rider_zone : '') + ' • Reported ' + N.timeAgo(d.created_at)) + '</p></div></div>' +
      '<div class="flex items-center gap-2 shrink-0"><span class="px-2.5 py-0.5 rounded-full ' + (SEV[d.severity] || SEV.Low) + ' font-label text-label-sm">' + esc(d.severity) + '</span>' +
      '<span class="px-2.5 py-0.5 rounded-full ' + (d.status === 'Resolved' ? 'bg-success-container text-on-success-container' : 'bg-surface-container text-on-surface') + ' font-label text-label-sm">' + esc(d.status) + '</span></div></div>' +
      '<div class="flex flex-wrap items-center gap-4 text-body-sm text-on-surface-variant pt-2 border-t border-outline-variant">' +
      (d.rider_id ? '<span><strong class="text-on-surface">' + n + '</strong> pending parcels</span>' : '') +
      '<span>' + esc(d.description.length > 90 ? d.description.slice(0, 89) + '…' : d.description) + '</span></div></article>';
  }

  function renderList() {
    const list = sorted().filter(function (d) { return filter === 'All' || d.disruption_type === filter; });
    $('disruption-list').innerHTML = list.length ? list.map(card).join('') :
      '<div class="bg-surface border border-outline-variant rounded-md p-gutter-lg text-center font-body text-body-sm text-on-surface-variant">' +
      (items.length ? 'No incidents in this category.' : 'No disruptions logged. Use “Log Disruption” to record one.') + '</div>';
  }

  function renderPanel() {
    const d = items.filter(function (x) { return x.id === selectedId; })[0];
    const btn = $('resolve-disruption-btn');
    if (!d) {
      $('panel-title').textContent = 'No incident selected'; $('panel-meta').textContent = 'Select an incident from the list.';
      $('panel-status').textContent = '—'; $('panel-status').className = 'inline-flex items-center px-2.5 py-0.5 rounded-full bg-surface-container text-on-surface-variant font-label text-label-sm shrink-0';
      $('panel-action').textContent = '—'; $('panel-parcels-title').textContent = 'Affected Parcels (0)';
      $('panel-parcels').innerHTML = ''; btn.disabled = true; btn.style.opacity = '.5'; return;
    }
    const list = affected(d);
    $('panel-title').textContent = title(d);
    $('panel-meta').textContent = (d.rider_name ? 'Rider: ' + d.rider_name + ' • ' : '') + (d.rider_zone ? d.rider_zone + ' • ' : '') + d.severity + ' severity • Reported ' + N.timeAgo(d.created_at);
    const resolved = d.status === 'Resolved';
    $('panel-status').textContent = d.status;
    $('panel-status').className = 'inline-flex items-center px-2.5 py-0.5 rounded-full ' + (resolved ? 'bg-success-container text-on-success-container' : 'bg-error-container text-on-error-container') + ' font-label text-label-sm shrink-0';
    $('panel-action').textContent = d.description;
    $('panel-parcels-title').textContent = 'Affected Parcels (' + list.length + ')';
    $('panel-parcels').innerHTML = list.length ? list.slice(0, 6).map(function (p) {
      return '<div class="px-3.5 py-2.5 flex items-center justify-between"><div><span class="font-mono text-mono-sm text-primary">' + esc(p.tracking_number) + '</span>' +
        '<p class="font-body text-body-sm text-on-surface-variant">' + esc(p.address) + ' • ' + esc(p.priority) + '</p></div>' +
        '<span class="font-label text-label-sm text-secondary">' + esc(p.status) + '</span></div>';
    }).join('') : '<div class="px-3.5 py-3 font-body text-body-sm text-on-surface-variant">' + (d.rider_id ? 'No pending parcels for this rider.' : 'No rider linked to this incident.') + '</div>';
    btn.disabled = resolved; btn.style.opacity = resolved ? '.5' : '';
    btn.querySelector('span').textContent = resolved ? 'Resolved' : 'Resolve Disruption';
  }

  function render() {
    if (!items.some(function (d) { return d.id === selectedId; })) selectedId = sorted().length ? sorted()[0].id : null;
    renderSummary(); renderList(); renderPanel(); N.icons();
  }

  async function load() {
    $('disruption-list').innerHTML = '<div class="bg-surface border border-outline-variant rounded-md p-gutter-lg text-center font-body text-body-sm text-on-surface-variant">Loading incidents…</div>';
    try {
      const out = await Promise.all([N.api('/disruptions'), N.api('/riders'), N.api('/parcels')]);
      items = out[0]; riders = out[1]; parcels = out[2];
      N.clearError(); render();
      if (N.shell) N.shell.applyBadges(open().length);
    } catch (e) {
      if (e.status === 401) return;
      $('disruption-list').innerHTML = '<div class="bg-surface border border-outline-variant rounded-md p-gutter-lg text-center font-body text-body-sm text-error">Unable to load incidents.</div>';
      N.showError('Could not load disruptions. ' + e.message, load);
    }
  }

  async function resolveSelected() {
    const btn = $('resolve-disruption-btn'); if (!selectedId) return;
    N.setBusy(btn, true, 'Resolving…');
    try {
      await N.api('/disruptions/' + encodeURIComponent(selectedId) + '/resolve', { method: 'PATCH' });
      N.setBusy(btn, false); N.toast('Disruption resolved.', 'success'); await load();
    } catch (e) { N.setBusy(btn, false); if (e.status !== 401) N.toast(e.message, 'error'); }
  }

  // ---- log modal ----
  const modal = function () { return $('log-disruption-modal'); };
  function setFormError(m) { const e = $('dform-error'); e.textContent = m || ''; e.style.display = m ? 'block' : 'none'; }
  function openForm() {
    $('df-type').value = 'Breakdown'; $('df-severity').value = 'Medium'; $('df-desc').value = '';
    $('df-rider').innerHTML = '<option value="">No specific rider</option>' + riders.map(function (r) {
      return '<option value="' + esc(r.id) + '">' + esc(r.name) + (r.vehicle_number ? ' (' + esc(r.vehicle_number) + ')' : '') + '</option>';
    }).join('');
    setFormError(''); modal().classList.remove('hidden'); $('df-desc').focus();
  }
  async function submitForm(e) {
    e.preventDefault(); if (saving) return;
    const desc = $('df-desc').value.trim();
    if (desc.length < 3) return setFormError('Describe what happened (at least 3 characters).');
    const btn = $('dform-submit'); saving = true; setFormError(''); N.setBusy(btn, true, 'Logging…');
    try {
      const d = await N.api('/disruptions', { method: 'POST', body: { disruption_type: $('df-type').value, severity: $('df-severity').value, description: desc, rider_id: $('df-rider').value || null } });
      N.setBusy(btn, false); saving = false; modal().classList.add('hidden');
      selectedId = d.id; N.toast('Disruption logged.', 'success'); await load();
    } catch (err) { N.setBusy(btn, false); saving = false; if (err.status !== 401) setFormError(err.message); }
  }

  document.addEventListener('DOMContentLoaded', function () {
    N.icons(); load();
    document.querySelectorAll('[data-disruption-filter]').forEach(function (b) {
      b.addEventListener('click', function () { filter = b.getAttribute('data-disruption-filter'); renderSummary(); renderList(); N.icons(); });
    });
    $('disruption-list').addEventListener('click', function (e) {
      const c = e.target.closest('[data-disruption-card]'); if (!c) return;
      selectedId = c.getAttribute('data-id'); renderList(); renderPanel(); N.icons();
    });
    $('resolve-disruption-btn').addEventListener('click', resolveSelected);
    $('reassign-btn').addEventListener('click', function () { N.go('riders'); });
    $('refresh-btn').addEventListener('click', async function () { const b = $('refresh-btn'); N.setBusy(b, true); await load(); N.setBusy(b, false); });
    $('log-btn').addEventListener('click', openForm);
    $('dform').addEventListener('submit', submitForm);
    document.querySelectorAll('[data-close-log]').forEach(function (b) { b.addEventListener('click', function () { modal().classList.add('hidden'); }); });
    modal().addEventListener('click', function (e) { if (e.target === modal()) modal().classList.add('hidden'); });
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape') modal().classList.add('hidden'); });
  });
})(window);
