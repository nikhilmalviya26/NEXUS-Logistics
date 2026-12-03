/* Parcel Management: list/filter/search/paginate, create, edit, cancel - all via /parcels and /riders. */
(function (global) {
  'use strict';
  const N = global.NEXUS, esc = N.esc;
  const $ = function (id) { return document.getElementById(id); };
  const PAGE_SIZE = 10;
  const PILL_ON = 'px-3 py-1.5 rounded bg-primary text-on-primary font-label text-label-sm transition-colors duration-state-change';
  const PILL_OFF = 'px-3 py-1.5 rounded bg-surface text-on-surface-variant border border-outline-variant hover:bg-surface-container-low font-label text-label-sm transition-colors duration-state-change';
  const STATUS_CLS = {
    'Pending': 'bg-surface-container text-on-surface-variant', 'Assigned': 'bg-info-container text-on-info-container',
    'In Transit': 'bg-warning-container text-on-warning-container', 'Delivered': 'bg-success-container text-on-success-container',
    'Failed': 'bg-error-container text-on-error-container', 'RTO': 'bg-error-container text-on-error-container',
    'Cancelled': 'bg-surface-container-high text-on-surface-variant',
  };
  const PRIORITY_CLS = { Urgent: 'bg-error-container text-on-error-container', High: 'bg-warning-container text-on-warning-container', Standard: 'bg-surface-container text-on-surface-variant' };
  const ZONES = ['MP Nagar & Habibganj', 'Arera Colony & Shahpura', 'Kolar Road', 'Bairagarh & TT Nagar', 'Govindpura'];
  const STATUSES = ['Pending', 'Assigned', 'In Transit', 'Delivered', 'Failed', 'RTO', 'Cancelled'];

  let parcels = [], riders = [], filter = 'All', query = '', page = 1, editingId = null, detailId = null, saving = false;

  const isFailed = function (s) { return s === 'Failed' || s === 'RTO'; };
  const matchesFilter = function (p) { return filter === 'All' || p.status === filter || (filter === 'Failed' && isFailed(p.status)); };
  const prio = function (p) { return PRIORITY_CLS[p] ? p : 'Standard'; };

  function counts() {
    const c = { All: parcels.length, Pending: 0, Assigned: 0, 'In Transit': 0, Delivered: 0, Failed: 0 };
    parcels.forEach(function (p) { if (isFailed(p.status)) c.Failed++; else if (c[p.status] !== undefined) c[p.status]++; });
    return c;
  }

  function renderStats() {
    const c = counts();
    $('stat-total').textContent = N.num(c.All); $('stat-pending').textContent = N.num(c.Pending);
    $('stat-assigned').textContent = N.num(c.Assigned); $('stat-transit').textContent = N.num(c['In Transit']);
    $('stat-delivered').textContent = N.num(c.Delivered); $('stat-failed').textContent = N.num(c.Failed);
    document.querySelectorAll('[data-filter-status]').forEach(function (b) {
      const k = b.getAttribute('data-filter-status');
      b.textContent = (k === 'All' ? 'All' : k) + ' (' + N.num(c[k] || 0) + ')';
      b.className = k === filter ? PILL_ON : PILL_OFF;
      b.setAttribute('aria-pressed', k === filter ? 'true' : 'false');
    });
  }

  function visible() {
    const q = query.trim().toLowerCase();
    return parcels.filter(function (p) {
      if (!matchesFilter(p)) return false;
      if (!q) return true;
      return [p.tracking_number, p.customer_name, p.customer_phone, p.address, p.rider_name, p.zone].join(' ').toLowerCase().indexOf(q) !== -1;
    });
  }

  function row(p) {
    const cancellable = p.status !== 'Delivered' && p.status !== 'Cancelled';
    return '<tr data-status="' + esc(p.status) + '" class="hover:bg-surface-container-low transition-colors duration-state-change">' +
      '<td class="px-4 py-3.5"><span class="font-mono text-mono-sm text-primary">' + esc(p.tracking_number) + '</span></td>' +
      '<td class="px-4 py-3.5"><div class="font-body text-body-md text-on-surface font-medium">' + esc(p.customer_name) + '</div>' +
      '<div class="font-body text-body-sm text-on-surface-variant tabular-nums">' + esc(p.customer_phone || '—') + '</div></td>' +
      '<td class="px-4 py-3.5"><span class="font-body text-body-sm text-on-surface">' + esc(p.address) + '</span></td>' +
      '<td class="px-4 py-3.5"><span class="inline-flex items-center px-2 py-0.5 rounded ' + PRIORITY_CLS[prio(p.priority)] + ' font-label text-label-sm">' + esc(prio(p.priority)) + '</span></td>' +
      '<td class="px-4 py-3.5"><span class="font-body text-body-sm ' + (p.rider_name ? 'text-on-surface' : 'text-outline') + '">' + esc(p.rider_name || 'Unassigned') + '</span></td>' +
      '<td class="px-4 py-3.5"><span class="font-body text-body-sm text-on-surface-variant tabular-nums">—</span></td>' +
      '<td class="px-4 py-3.5"><span class="inline-flex items-center px-2.5 py-0.5 rounded-full ' + (STATUS_CLS[p.status] || STATUS_CLS.Pending) + ' font-label text-label-sm">' + esc(p.status) + '</span></td>' +
      '<td class="px-4 py-3.5 text-right"><div class="inline-flex items-center gap-1.5">' +
      '<button type="button" data-act="detail" data-id="' + esc(p.id) + '" class="px-2.5 py-1 rounded border border-outline-variant bg-surface hover:bg-surface-container-low font-label text-label-sm text-primary">Details</button>' +
      '<button type="button" data-act="edit" data-id="' + esc(p.id) + '" aria-label="Edit parcel ' + esc(p.tracking_number) + '" class="p-1.5 rounded border border-outline-variant bg-surface hover:bg-surface-container-low text-on-surface-variant"><i data-lucide="pencil" class="w-3.5 h-3.5"></i></button>' +
      (cancellable ? '<button type="button" data-act="cancel" data-id="' + esc(p.id) + '" aria-label="Cancel parcel ' + esc(p.tracking_number) + '" class="p-1.5 rounded border border-outline-variant bg-surface hover:bg-error-container text-error"><i data-lucide="x-circle" class="w-3.5 h-3.5"></i></button>' : '') +
      '</div></td></tr>';
  }

  function renderTable() {
    const list = visible();
    const pages = Math.max(1, Math.ceil(list.length / PAGE_SIZE));
    if (page > pages) page = pages;
    const slice = list.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);
    $('parcel-tbody').innerHTML = slice.length ? slice.map(row).join('') :
      '<tr><td colspan="8" class="px-4 py-10 text-center font-body text-body-sm text-on-surface-variant">' +
      (parcels.length ? 'No parcels match your search or filter.' : 'No parcels yet. Click “Add Parcel” to create the first one.') + '</td></tr>';
    const from = list.length ? (page - 1) * PAGE_SIZE + 1 : 0;
    $('page-info').textContent = list.length ? 'Showing ' + from + '–' + (from + slice.length - 1) + ' of ' + N.num(list.length) + ' parcels' : 'No parcels to show';
    $('page-prev').disabled = page <= 1; $('page-next').disabled = page >= pages;
    $('page-prev').style.opacity = page <= 1 ? '.5' : ''; $('page-next').style.opacity = page >= pages ? '.5' : '';
    N.icons();
  }
  function render() { renderStats(); renderTable(); }

  async function load() {
    $('parcel-tbody').innerHTML = '<tr><td colspan="8" class="px-4 py-10 text-center font-body text-body-sm text-on-surface-variant">Loading parcels…</td></tr>';
    try {
      const out = await Promise.all([N.api('/parcels'), N.api('/riders')]);
      parcels = out[0]; riders = out[1];
      N.clearError(); render();
    } catch (e) {
      if (e.status === 401) return;
      $('parcel-tbody').innerHTML = '<tr><td colspan="8" class="px-4 py-10 text-center font-body text-body-sm text-error">Unable to load parcels.</td></tr>';
      N.showError('Could not load parcels. ' + e.message, load);
    }
  }

  // ---- modal (create + edit share one form) ----
  const modal = function () { return $('add-parcel-modal'); };
  function fillSelects(current) {
    const r = $('f-rider');
    r.innerHTML = '<option value="">Unassigned</option>' + riders.map(function (x) {
      const off = x.status === 'Unavailable' && x.id !== current;
      return '<option value="' + esc(x.id) + '"' + (off ? ' disabled' : '') + '>' + esc(x.name) + (x.vehicle_number ? ' (' + esc(x.vehicle_number) + ')' : '') + (off ? ' – unavailable' : '') + '</option>';
    }).join('');
    $('f-status').innerHTML = STATUSES.map(function (s) { return '<option>' + s + '</option>'; }).join('');
  }
  function setFormError(msg) { const e = $('parcel-form-error'); e.textContent = msg || ''; e.style.display = msg ? 'block' : 'none'; }

  function openForm(parcel) {
    editingId = parcel ? parcel.id : null;
    fillSelects(parcel && parcel.rider_id);
    const zoneSel = $('f-zone');
    const zones = ZONES.slice();
    if (parcel && parcel.zone && zones.indexOf(parcel.zone) === -1) zones.push(parcel.zone);
    zoneSel.innerHTML = '<option value="">Not specified</option>' + zones.map(function (z) { return '<option>' + esc(z) + '</option>'; }).join('');
    $('f-customer').value = parcel ? parcel.customer_name : '';
    $('f-phone').value = parcel ? (parcel.customer_phone || '') : '';
    $('f-address').value = parcel ? parcel.address : '';
    $('f-priority').value = parcel ? prio(parcel.priority) : 'Standard';
    $('f-rider').value = parcel && parcel.rider_id ? parcel.rider_id : '';
    zoneSel.value = parcel && parcel.zone ? parcel.zone : '';
    $('f-status').value = parcel ? parcel.status : 'Pending';
    $('add-parcel-title').textContent = parcel ? 'Edit Parcel ' + parcel.tracking_number : 'Add New Parcel';
    $('parcel-submit-btn').textContent = parcel ? 'Save Changes' : 'Create Parcel';
    setFormError('');
    $('parcel-detail-drawer').classList.add('hidden');
    modal().classList.remove('hidden');
    $('f-customer').focus();
  }
  function closeForm() { modal().classList.add('hidden'); editingId = null; }

  async function submitForm(e) {
    e.preventDefault();
    if (saving) return;
    const name = $('f-customer').value.trim(), phone = $('f-phone').value.trim(), addr = $('f-address').value.trim();
    if (!name) return setFormError('Customer name is required.');
    if (addr.length < 3) return setFormError('Enter the delivery address.');
    if (phone && !/^\+?[\d\s-]{7,18}$/.test(phone)) return setFormError('Enter a valid phone number (digits, spaces, + or -).');
    let status = $('f-status').value; const rider = $('f-rider').value || null;
    if (rider && status === 'Pending') status = 'Assigned';          // picking a rider assigns the parcel
    if (!rider && status === 'Assigned') status = 'Pending';
    const body = { customer_name: name, customer_phone: phone || null, address: addr, priority: $('f-priority').value,
      rider_id: rider, zone: $('f-zone').value || null, status: status };
    const btn = $('parcel-submit-btn');
    saving = true; setFormError(''); N.setBusy(btn, true, editingId ? 'Saving…' : 'Creating…');
    try {
      const res = editingId ? await N.api('/parcels/' + encodeURIComponent(editingId), { method: 'PATCH', body: body })
                            : await N.api('/parcels', { method: 'POST', body: body });
      const wasEdit = !!editingId;
      N.setBusy(btn, false); saving = false; closeForm();
      N.toast(wasEdit ? 'Parcel ' + res.tracking_number + ' updated.' : 'Parcel ' + res.tracking_number + ' created.', 'success');
      await load();
    } catch (err) {
      N.setBusy(btn, false); saving = false;
      if (err.status !== 401) setFormError(err.message);
    }
  }

  // ---- drawer ----
  function openDetail(p) {
    detailId = p.id;
    $('detail-id').textContent = p.tracking_number; $('detail-status').textContent = p.status; $('detail-eta').textContent = '—';
    $('detail-customer').textContent = p.customer_name + (p.customer_phone ? ' • ' + p.customer_phone : '');
    $('detail-address').textContent = p.address + (p.zone ? ' (' + p.zone + ')' : '');
    $('detail-rider').textContent = p.rider_name ? p.rider_name + (p.rider_vehicle ? ' (' + p.rider_vehicle + ')' : '') : 'Unassigned';
    $('detail-cancel-btn').style.display = (p.status === 'Delivered' || p.status === 'Cancelled') ? 'none' : '';
    $('parcel-detail-drawer').classList.remove('hidden');
  }

  async function cancelParcel(p) {
    if (!global.confirm('Cancel parcel ' + p.tracking_number + ' for ' + p.customer_name + '? This marks it as Cancelled.')) return;
    try {
      await N.api('/parcels/' + encodeURIComponent(p.id), { method: 'PATCH', body: { status: 'Cancelled' } });
      $('parcel-detail-drawer').classList.add('hidden');
      N.toast('Parcel ' + p.tracking_number + ' cancelled.', 'success');
      await load();
    } catch (err) { if (err.status !== 401) N.toast(err.message, 'error'); }
  }

  const find = function (id) { return parcels.filter(function (p) { return p.id === id; })[0]; };

  document.addEventListener('DOMContentLoaded', function () {
    N.icons();
    load();
    $('parcel-search').addEventListener('input', function (e) { query = e.target.value; page = 1; renderTable(); });
    document.querySelectorAll('[data-filter-status]').forEach(function (b) {
      b.addEventListener('click', function () { filter = b.getAttribute('data-filter-status'); page = 1; render(); });
    });
    $('page-prev').addEventListener('click', function () { if (page > 1) { page--; renderTable(); } });
    $('page-next').addEventListener('click', function () { page++; renderTable(); });
    $('open-add-parcel-btn').addEventListener('click', function () { openForm(null); });
    $('bulk-import-btn').addEventListener('click', function () { N.toast('Bulk import is not available yet. Add parcels one at a time for now.', 'info'); });
    $('parcel-form').addEventListener('submit', submitForm);
    document.querySelectorAll('[data-close-add-modal]').forEach(function (b) { b.addEventListener('click', closeForm); });
    document.querySelectorAll('[data-close-detail]').forEach(function (b) { b.addEventListener('click', function () { $('parcel-detail-drawer').classList.add('hidden'); }); });
    $('parcel-tbody').addEventListener('click', function (e) {
      const b = e.target.closest('[data-act]'); if (!b) return;
      const p = find(b.getAttribute('data-id')); if (!p) return;
      const act = b.getAttribute('data-act');
      if (act === 'detail') openDetail(p); else if (act === 'edit') openForm(p); else if (act === 'cancel') cancelParcel(p);
    });
    $('detail-edit-btn').addEventListener('click', function () { const p = find(detailId); if (p) openForm(p); });
    $('detail-cancel-btn').addEventListener('click', function () { const p = find(detailId); if (p) cancelParcel(p); });
    [modal(), $('parcel-detail-drawer')].forEach(function (el) {   // click on dark backdrop closes
      el.addEventListener('click', function (e) { if (e.target === el) el.classList.add('hidden'); });
    });
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape') { modal().classList.add('hidden'); $('parcel-detail-drawer').classList.add('hidden'); }
    });
  });
})(window);
