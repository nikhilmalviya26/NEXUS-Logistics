/* Riders Management: list/filter/search, add, edit, remove, workload - via /riders. */
(function (global) {
  'use strict';
  const N = global.NEXUS, esc = N.esc;
  const $ = function (id) { return document.getElementById(id); };
  const PILL_ON = 'px-3 py-1.5 rounded bg-primary text-on-primary font-label text-label-sm transition-colors duration-state-change';
  const PILL_OFF = 'px-3 py-1.5 rounded bg-surface text-on-surface-variant border border-outline-variant hover:bg-surface-container-low font-label text-label-sm transition-colors duration-state-change';
  const STATUS_CLS = { Available: 'bg-success-container text-on-success-container', 'On Delivery': 'bg-info-container text-on-info-container', Unavailable: 'bg-error-container text-on-error-container' };
  const ZONES = ['MP Nagar & Habibganj', 'Arera Colony & Shahpura', 'Kolar Road', 'Bairagarh & TT Nagar', 'Govindpura'];
  const VEHICLES = ['2-Wheeler', '3-Wheeler', 'Cargo Van'];

  let riders = [], filter = 'All', query = '', editingId = null, detailId = null, saving = false;

  function metrics(r) {
    const cap = r.capacity || 1, a = r.assigned_parcels, d = r.delivered_parcels;
    const capPct = Math.round(a / cap * 100), donePct = a ? Math.round(d / a * 100) : 0;
    return { capPct: capPct, donePct: donePct, a: a, d: d };
  }

  function renderStats() {
    const c = { Available: 0, 'On Delivery': 0, Unavailable: 0 };
    riders.forEach(function (r) { if (c[r.status] !== undefined) c[r.status]++; });
    const zones = {}; riders.forEach(function (r) { if (r.status === 'On Delivery' && r.zone) zones[r.zone] = 1; });
    const nz = Object.keys(zones).length;
    $('r-total').textContent = N.num(riders.length); $('r-total-sub').textContent = 'Registered fleet';
    $('r-available').textContent = N.num(c.Available); $('r-available-sub').textContent = 'Ready for dispatch';
    $('r-ondelivery').textContent = N.num(c['On Delivery']); $('r-ondelivery-sub').textContent = nz ? 'Active across ' + nz + (nz === 1 ? ' zone' : ' zones') : 'No active deliveries';
    $('r-unavailable').textContent = N.num(c.Unavailable); $('r-unavailable-sub').textContent = 'Off duty or out of service';
    const label = { All: 'All Riders', Available: 'Available', 'On Delivery': 'On Delivery', Unavailable: 'Unavailable' };
    const count = { All: riders.length, Available: c.Available, 'On Delivery': c['On Delivery'], Unavailable: c.Unavailable };
    document.querySelectorAll('[data-filter-availability]').forEach(function (b) {
      const k = b.getAttribute('data-filter-availability');
      b.textContent = label[k] + ' (' + count[k] + ')';
      b.className = k === filter ? PILL_ON : PILL_OFF; b.setAttribute('aria-pressed', k === filter ? 'true' : 'false');
    });
  }

  function visible() {
    const q = query.trim().toLowerCase();
    return riders.filter(function (r) {
      if (filter !== 'All' && r.status !== filter) return false;
      return !q || [r.name, r.phone, r.vehicle_number, r.zone].join(' ').toLowerCase().indexOf(q) !== -1;
    });
  }

  function row(r) {
    const m = metrics(r);
    const bar = r.status === 'Unavailable' ? 'bg-error' : (m.capPct >= 90 ? 'bg-warning' : (r.status === 'Available' ? 'bg-success' : 'bg-secondary'));
    const capNote = !m.a ? '100% free capacity' : (m.capPct >= 90 ? m.capPct + '% high load' : m.capPct + '% capacity');
    const reassign = r.status === 'Unavailable' && r.active_parcels > 0;
    return '<tr data-availability="' + esc(r.status) + '" class="hover:bg-surface-container-low transition-colors duration-state-change">' +
      '<td class="px-4 py-3.5"><div class="flex items-center gap-3"><div class="w-8 h-8 rounded-full bg-primary-container text-primary flex items-center justify-center font-label text-label-sm">' + esc(N.initials(r.name)) + '</div><div>' +
      '<div class="font-body text-body-md text-on-surface font-medium">' + esc(r.name) + '</div>' +
      '<div class="font-body text-body-sm text-on-surface-variant tabular-nums">' + esc(r.phone || '—') + '</div></div></div></td>' +
      '<td class="px-4 py-3.5"><span class="font-mono text-mono-sm text-primary">' + esc(r.vehicle_number || '—') + '</span></td>' +
      '<td class="px-4 py-3.5"><div class="font-body text-body-sm text-on-surface tabular-nums">' + m.a + ' / ' + r.capacity + ' parcels</div>' +
      '<div class="font-body text-label-sm text-on-surface-variant">' + (reassign ? r.active_parcels + ' pending • needs reassignment' : capNote) + '</div></td>' +
      '<td class="px-4 py-3.5 min-w-[160px]"><div class="flex items-center justify-between text-label-sm font-label mb-1"><span class="text-on-surface tabular-nums">' + m.d + ' / ' + m.a + '</span>' +
      '<span class="text-secondary tabular-nums">' + (m.a ? m.donePct + '%' : 'Standby') + '</span></div>' +
      '<div class="w-full h-1.5 rounded-full bg-surface-container overflow-hidden"><div class="h-full ' + bar + ' rounded-full" style="width: ' + m.donePct + '%;"></div></div></td>' +
      '<td class="px-4 py-3.5"><span class="font-body text-body-sm text-on-surface">' + esc(r.zone || '—') + '</span></td>' +
      '<td class="px-4 py-3.5"><span class="inline-flex items-center px-2.5 py-0.5 rounded-full ' + (STATUS_CLS[r.status] || STATUS_CLS.Available) + ' font-label text-label-sm">' + esc(r.status) + '</span></td>' +
      '<td class="px-4 py-3.5 text-right"><button type="button" data-open-rider-detail data-id="' + esc(r.id) + '" class="px-3 py-1.5 rounded border border-outline-variant bg-surface hover:bg-surface-container-low font-label text-label-sm text-primary">' + (reassign ? 'Reassign' : 'View Details') + '</button></td></tr>';
  }

  function render() {
    renderStats();
    const list = visible();
    $('rider-tbody').innerHTML = list.length ? list.map(row).join('') :
      '<tr><td colspan="7" class="px-4 py-10 text-center font-body text-body-sm text-on-surface-variant">' +
      (riders.length ? 'No riders match your search or filter.' : 'No riders yet. Click “Add Rider” to register the first one.') + '</td></tr>';
    N.icons();
  }

  async function load() {
    $('rider-tbody').innerHTML = '<tr><td colspan="7" class="px-4 py-10 text-center font-body text-body-sm text-on-surface-variant">Loading riders…</td></tr>';
    try { riders = await N.api('/riders'); N.clearError(); render(); }
    catch (e) {
      if (e.status === 401) return;
      $('rider-tbody').innerHTML = '<tr><td colspan="7" class="px-4 py-10 text-center font-body text-body-sm text-error">Unable to load riders.</td></tr>';
      N.showError('Could not load riders. ' + e.message, load);
    }
  }

  // ---- drawer ----
  const find = function (id) { return riders.filter(function (r) { return r.id === id; })[0]; };
  function openDetail(r) {
    detailId = r.id; const m = metrics(r);
    $('rider-detail-name').textContent = r.name; $('rider-detail-status').textContent = r.status;
    $('rider-detail-location').textContent = r.zone || 'Not specified';
    $('rider-detail-vehicle').textContent = (r.vehicle_number || 'No vehicle number') + ' • ' + r.vehicle_type;
    $('rider-detail-workload').textContent = m.a + ' / ' + r.capacity + ' parcels (' + m.capPct + '% capacity)' + (r.active_parcels ? ', ' + r.active_parcels + ' pending' : '');
    $('rider-detail-progress').textContent = m.a ? m.d + ' of ' + m.a + ' delivered (' + m.donePct + '%)' : 'No parcels assigned yet';
    $('rider-detail-drawer').classList.remove('hidden');
  }
  const closeDetail = function () { $('rider-detail-drawer').classList.add('hidden'); };

  // ---- add / edit modal ----
  const modal = function () { return $('add-rider-modal'); };
  function setFormError(msg) { const e = $('rider-form-error'); e.textContent = msg || ''; e.style.display = msg ? 'block' : 'none'; }
  function openForm(r) {
    editingId = r ? r.id : null;
    const zones = ZONES.slice(); if (r && r.zone && zones.indexOf(r.zone) === -1) zones.push(r.zone);
    $('rf-zone').innerHTML = '<option value="">Not specified</option>' + zones.map(function (z) { return '<option>' + esc(z) + '</option>'; }).join('');
    const vt = VEHICLES.slice(); if (r && vt.indexOf(r.vehicle_type) === -1) vt.push(r.vehicle_type);
    $('rf-vtype').innerHTML = vt.map(function (v) { return '<option>' + esc(v) + '</option>'; }).join('');
    $('rf-name').value = r ? r.name : ''; $('rf-phone').value = r ? (r.phone || '') : '';
    $('rf-vehicle').value = r ? (r.vehicle_number || '') : ''; $('rf-capacity').value = r ? r.capacity : 45;
    $('rf-zone').value = r && r.zone ? r.zone : ZONES[0]; $('rf-vtype').value = r ? r.vehicle_type : '2-Wheeler';
    $('rf-status').value = r ? r.status : 'Available';
    $('add-rider-title').textContent = r ? 'Edit Rider' : 'Add New Rider';
    $('rider-submit-btn').textContent = r ? 'Save Changes' : 'Register Rider';
    setFormError(''); closeDetail(); modal().classList.remove('hidden'); $('rf-name').focus();
  }
  function closeForm() { modal().classList.add('hidden'); editingId = null; }

  async function submitForm(e) {
    e.preventDefault(); if (saving) return;
    const name = $('rf-name').value.trim(), phone = $('rf-phone').value.trim(), cap = parseInt($('rf-capacity').value, 10);
    if (name.length < 2) return setFormError('Enter the rider’s full name.');
    if (phone && !/^\+?[\d\s-]{7,18}$/.test(phone)) return setFormError('Enter a valid phone number (digits, spaces, + or -).');
    if (!(cap >= 1 && cap <= 500)) return setFormError('Capacity must be between 1 and 500 parcels.');
    const body = { name: name, phone: phone || null, vehicle_number: $('rf-vehicle').value.trim().toUpperCase() || null,
      vehicle_type: $('rf-vtype').value, capacity: cap, status: $('rf-status').value, zone: $('rf-zone').value || null };
    const btn = $('rider-submit-btn'); saving = true; setFormError(''); N.setBusy(btn, true, editingId ? 'Saving…' : 'Registering…');
    try {
      const res = editingId ? await N.api('/riders/' + encodeURIComponent(editingId), { method: 'PATCH', body: body })
                            : await N.api('/riders', { method: 'POST', body: body });
      const wasEdit = !!editingId; N.setBusy(btn, false); saving = false; closeForm();
      N.toast(wasEdit ? res.name + ' updated.' : res.name + ' registered.', 'success');
      await load();
    } catch (err) { N.setBusy(btn, false); saving = false; if (err.status !== 401) setFormError(err.message); }
  }

  async function removeRider(r) {
    if (!global.confirm('Remove ' + r.name + '? Their parcels will be unassigned. This cannot be undone.')) return;
    try {
      await N.api('/riders/' + encodeURIComponent(r.id), { method: 'DELETE' });
      closeDetail(); N.toast(r.name + ' removed.', 'success'); await load();
    } catch (err) { if (err.status !== 401) N.toast(err.message, 'error'); }
  }

  document.addEventListener('DOMContentLoaded', function () {
    N.icons(); load();
    $('rider-search').addEventListener('input', function (e) { query = e.target.value; render(); });
    document.querySelectorAll('[data-filter-availability]').forEach(function (b) {
      b.addEventListener('click', function () { filter = b.getAttribute('data-filter-availability'); render(); });
    });
    $('open-add-rider-btn').addEventListener('click', function () { openForm(null); });
    $('balance-btn').addEventListener('click', function () { N.toast('Workload balancing needs the route optimization service, which is not connected yet.', 'info'); });
    $('rider-form').addEventListener('submit', submitForm);
    document.querySelectorAll('[data-close-add-rider]').forEach(function (b) { b.addEventListener('click', closeForm); });
    document.querySelectorAll('[data-close-rider-detail]').forEach(function (b) { b.addEventListener('click', closeDetail); });
    $('rider-tbody').addEventListener('click', function (e) {
      const b = e.target.closest('[data-open-rider-detail]'); if (!b) return;
      const r = find(b.getAttribute('data-id')); if (r) openDetail(r);
    });
    $('rider-assign-btn').addEventListener('click', function () { N.go('parcels'); });
    $('rider-edit-btn').addEventListener('click', function () { const r = find(detailId); if (r) openForm(r); });
    $('rider-remove-btn').addEventListener('click', function () { const r = find(detailId); if (r) removeRider(r); });
    [modal(), $('rider-detail-drawer')].forEach(function (el) { el.addEventListener('click', function (e) { if (e.target === el) el.classList.add('hidden'); }); });
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape') { modal().classList.add('hidden'); closeDetail(); } });
  });
})(window);
