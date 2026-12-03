/* Dashboard: KPI cards, alerts, zone progress and activity are rendered from GET /dashboard/summary (+ /riders for the map legend). */
(function (global) {
  'use strict';
  const N = global.NEXUS, esc = N.esc;
  const $ = function (id) { return document.getElementById(id); };

  const TYPE_LABEL = { Breakdown: 'Vehicle Breakdown', Unavailable: 'Rider Unavailable', Urgent: 'New Urgent Order', Cancellation: 'Customer Cancellation', Delay: 'Delivery Delay' };
  const SEV = { High: 'bg-error-container text-on-error-container', Medium: 'bg-warning-container text-on-warning-container', Low: 'bg-surface-container text-on-surface-variant' };
  const LEGEND_DOTS = ['bg-secondary', 'bg-success', 'bg-warning'];

  function trunc(s, n) { s = String(s || ''); return s.length > n ? s.slice(0, n - 1) + '…' : s; }
  function firstName(n) { return String(n || '').split(' ')[0]; }

  function renderKpis(s) {
    const live = Math.max(0, s.total_parcels - s.cancelled_parcels);   // cancelled parcels don't count towards completion
    $('kpi-total').textContent = N.num(s.total_parcels);
    $('kpi-total-sub').textContent = N.num(s.pending_parcels) + ' pending • ' + N.num(s.assigned_parcels) + ' assigned';
    $('kpi-delivered').textContent = N.num(s.delivered_parcels);
    $('kpi-delivered-sub').textContent = N.pct(s.delivered_parcels, live) + '% completion';
    $('kpi-transit').textContent = N.num(s.in_transit_parcels);
    $('kpi-transit-sub').textContent = s.zones.length + (s.zones.length === 1 ? ' zone' : ' zones') + ' with parcels';
    $('kpi-failed').textContent = N.num(s.failed_parcels);
    $('kpi-failed-sub').textContent = N.pct(s.failed_parcels, live) + '% RTO rate';
    $('kpi-riders').innerHTML = N.num(s.active_riders) + ' <span class="text-body-sm text-on-surface-variant font-normal">/ ' + N.num(s.total_riders) + '</span>';
    $('kpi-riders-sub').textContent = N.num(s.unavailable_riders) + ' unavailable';
    $('kpi-distance').textContent = '—';
    $('kpi-distance-sub').textContent = 'Not tracked yet';
  }

  function renderMap(s, riders) {
    const legend = $('map-legend');
    if (legend) {
      const pick = riders.filter(function (r) { return r.status !== 'Unavailable'; })
        .sort(function (a, b) { return b.assigned_parcels - a.assigned_parcels; }).slice(0, 3);
      legend.innerHTML = pick.map(function (r, i) {
        return '<span class="inline-flex items-center gap-1.5 text-on-surface"><span class="w-2.5 h-2.5 rounded-full ' + LEGEND_DOTS[i] + '"></span>R' + (i + 1) + ': ' +
          esc(firstName(r.name)) + (r.zone ? ' (' + esc(trunc(r.zone, 18)) + ')' : '') + '</span>';
      }).join('') +
        '<span class="inline-flex items-center gap-1.5 text-on-surface"><span class="w-2.5 h-2.5 rounded-full bg-error"></span>Disruption</span>';
    }
    const dep = $('map-depot-text');
    if (dep) dep.textContent = 'MP Nagar Zone-II Depot • ' + N.num(s.active_riders) + ' Active Riders';
  }

  function renderAlerts(s) {
    $('alerts-count').textContent = N.num(s.open_disruptions) + ' Open';
    const list = $('alerts-list');
    if (!s.open_disruption_items.length) {
      list.innerHTML = '<p class="font-body text-body-sm text-on-surface-variant py-2">No open disruptions. Operations are running normally.</p>';
      return;
    }
    list.innerHTML = s.open_disruption_items.map(function (d) {
      const title = (TYPE_LABEL[d.disruption_type] || d.disruption_type) + (d.rider_vehicle ? ' • ' + d.rider_vehicle : (d.rider_name ? ' • ' + d.rider_name : ''));
      const canReassign = d.disruption_type === 'Breakdown' || d.disruption_type === 'Unavailable';
      return '<div class="p-3 rounded bg-surface-container-low border border-outline-variant flex flex-col gap-2">' +
        '<div class="flex items-start justify-between gap-2"><div>' +
        '<p class="font-label text-label-sm text-on-surface">' + esc(title) + '</p>' +
        '<p class="font-body text-body-sm text-on-surface-variant">' + esc(trunc(d.description, 80)) + '</p></div>' +
        '<span class="px-2 py-0.5 rounded-full ' + (SEV[d.severity] || SEV.Low) + ' font-label text-label-sm">' + esc(d.severity) + '</span></div>' +
        '<div class="flex items-center gap-2">' +
        (canReassign ? '<button type="button" data-go="riders" class="px-3 py-1.5 rounded bg-secondary text-on-secondary hover:bg-primary font-label text-label-sm transition-colors duration-state-change">Reassign Rider</button>' : '') +
        '<button type="button" data-go="disruptions" class="px-3 py-1.5 rounded bg-surface text-on-surface border border-outline-variant hover:bg-surface-container font-label text-label-sm transition-colors duration-state-change">Details</button>' +
        '</div></div>';
    }).join('');
  }

  function renderProgress(s) {
    const live = Math.max(0, s.total_parcels - s.cancelled_parcels);
    $('progress-total').textContent = N.pct(s.delivered_parcels, live) + '%';
    const list = $('progress-list');
    if (!s.zones.length) {
      list.innerHTML = '<p class="font-body text-body-sm text-on-surface-variant">No parcels yet. Add parcels to see zone-wise progress.</p>';
      return;
    }
    list.innerHTML = s.zones.slice(0, 6).map(function (z) {
      const p = N.pct(z.delivered, z.total);
      const bar = p >= 80 ? 'bg-success' : (p >= 50 ? 'bg-secondary' : 'bg-warning');
      return '<div class="flex flex-col gap-1.5"><div class="flex items-center justify-between text-body-sm">' +
        '<span class="font-label text-on-surface">' + esc(z.zone) + '</span>' +
        '<span class="font-body text-on-surface-variant tabular-nums">' + N.num(z.delivered) + ' / ' + N.num(z.total) + ' (' + p.toFixed(1) + '%)</span></div>' +
        '<div class="w-full h-2 rounded-full bg-surface-container overflow-hidden"><div class="h-full ' + bar + ' rounded-full" style="width: ' + p + '%;"></div></div></div>';
    }).join('');
  }

  function renderActivity(s) {
    const list = $('activity-list');
    if (!s.recent_activity.length) {
      list.innerHTML = '<p class="font-body text-body-sm text-on-surface-variant py-2.5">No activity yet.</p>';
      return;
    }
    list.innerHTML = s.recent_activity.map(function (a) {
      let dot, main, sub;
      if (a.kind === 'parcel') {
        dot = a.status === 'Delivered' ? 'bg-success' : (a.status === 'Failed' || a.status === 'RTO' ? 'bg-warning' : (a.status === 'Cancelled' ? 'bg-outline' : 'bg-secondary'));
        main = 'Parcel <span class="font-mono text-mono-sm text-primary">' + esc(a.tracking_number) + '</span> added for ' + esc(a.customer_name);
        sub = esc(a.status) + ' • ' + esc(trunc(a.address, 60)) + (a.rider_name ? ' • ' + esc(a.rider_name) : '');
      } else {
        dot = 'bg-error';
        main = 'Disruption logged: ' + esc(TYPE_LABEL[a.disruption_type] || a.disruption_type) +
          (a.rider_vehicle ? ' (<span class="font-mono text-mono-sm text-primary">' + esc(a.rider_vehicle) + '</span>)' : '');
        sub = esc(trunc(a.description, 80));
      }
      return '<div class="py-2.5 flex items-center justify-between gap-4"><div class="flex items-center gap-3">' +
        '<span class="w-2 h-2 rounded-full ' + dot + ' shrink-0"></span><div>' +
        '<p class="font-body text-body-md text-on-surface">' + main + '</p>' +
        '<p class="font-body text-body-sm text-on-surface-variant">' + sub + '</p></div></div>' +
        '<span class="font-label text-label-sm text-on-surface-variant tabular-nums shrink-0">' + esc(N.timeAgo(a.created_at)) + '</span></div>';
    }).join('');
  }

  async function load() {
    try {
      const out = await Promise.all([N.api('/dashboard/summary'), N.api('/riders')]);
      const s = out[0], riders = out[1];
      N.clearError();
      renderKpis(s); renderMap(s, riders); renderAlerts(s); renderProgress(s); renderActivity(s);
      if (N.shell) N.shell.applyBadges(s.open_disruptions);
      const u = $('dash-updated');
      if (u) u.textContent = 'Updated ' + new Date().toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' });
      N.icons();
      return true;
    } catch (e) {
      if (e.status === 401) return false;
      N.showError('Could not load dashboard data. ' + e.message, load);
      ['alerts-list', 'progress-list', 'activity-list'].forEach(function (id) {
        const el = $(id); if (el && /Loading/.test(el.textContent)) el.innerHTML = '<p class="font-body text-body-sm text-on-surface-variant">Unable to load.</p>';
      });
      return false;
    }
  }

  document.addEventListener('DOMContentLoaded', function () {
    N.icons();
    load();
    const sync = $('sync-btn');
    if (sync) sync.addEventListener('click', async function () {
      N.setBusy(sync, true);
      const ok = await load();
      N.setBusy(sync, false);
      if (ok) N.toast('Dispatch data synced.', 'success');
    });
    const opt = $('optimize-btn');
    if (opt) opt.addEventListener('click', function () { N.go('routes'); });
    document.addEventListener('click', function (e) {
      const t = e.target.closest('[data-go]');
      if (t) N.go(t.getAttribute('data-go'));
    });
    const ai = $('ai-suggestions');
    if (ai) ai.addEventListener('click', function (e) {
      if (e.target.closest('button')) N.toast('Route optimization (OR-Tools) is not connected to the backend yet.', 'info');
    });
    setInterval(function () { if (!document.hidden) load(); }, 60000);
  });
})(window);
