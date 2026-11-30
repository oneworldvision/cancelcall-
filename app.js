/* Dashboard for ESA, SDE, BM and Super Admin */
const T = store.get();
const RN = { esa: 'ESA', sde: 'SDE', bm: 'BM', admin: 'Super Admin' };
const STATUS = ['Pending', 'Approved', 'Rejected'];
let me, O = {}, tab = '', F = {}, page = 0, rows = [], picked = new Set(), path = [], groups = [], notes = [], lastNote = null, view = 0;
let adminTab = 'staff', dirTab = 'companies_lcodes', adminStaffQ = '', adminStaffRole = '', adminStaffStatus = '', adminCoQ = '', adminLcQ = '', adminLcCo = '', adminLcStatus = '', adminLcPage = 0, adminMapQ = '';

const call = (fn, args = {}, quiet) => api(fn, { t: T, ...args }, quiet);
const admin = (action, d = {}) => call('api_admin', { p_action: action, d });
const fd = d => d ? new Date(d + (d.length === 10 ? 'T00:00:00' : '')).toLocaleDateString('en-GB') : '';
const ft = d => d ? new Date(d).toLocaleString('en-GB', { dateStyle: 'short', timeStyle: 'short' }) : '';
const badge = x => `<span class="bd ${x.status}">${x.status}</span>`;
const age = x => { const d = Math.floor((Date.now() - new Date(x.submitted_at)) / 864e5); return d < 1 ? 'today' : d + (d === 1 ? ' day' : ' days') + ' ago'; };
const empty = m => `<p class="mu">${m}</p>`;
const options = (list, value, selected, label) => list.map(x => `<option value="${esc(value(x))}" ${value(x) === selected ? 'selected' : ''}>${esc(label(x))}</option>`).join('');
const table = (heads, body) => `<div class="tw"><table><thead><tr>${heads.map(h => `<th>${h}</th>`).join('')}</tr></thead><tbody>${body}</tbody></table></div>`;
const btn = (act, label, id = '', cls = '') => `<button type="button" class="btn sm ${cls}" data-act="${act}" data-id="${esc(id)}">${label}</button>`;

/* ---------- dialogs ---------- */
function modal(html, cls = '') {
  const o = document.createElement('div');
  o.className = 'ov';
  o.innerHTML = `<div class="nu card md ${cls}" role="dialog" aria-modal="true">${html}<div class="row"><button type="button" class="btn" data-act="close">Close</button></div></div>`;
  document.body.append(o);
}
function ask(title, { input, type, value = '', ok = 'Confirm' } = {}) {
  return new Promise(done => {
    const o = document.createElement('div');
    o.className = 'ov';
    const control = !input ? '' : type === 'password'
      ? '<input id="ai" type="password" autocomplete="new-password">'
      : `<textarea id="ai" rows="3" maxlength="500">${esc(value)}</textarea>`;
    o.innerHTML = `<div class="nu card md" role="dialog" aria-modal="true"><h2>${esc(title)}</h2>${control}<div class="row"><button type="button" class="btn" id="no">Cancel</button><button type="button" class="btn pri" id="yes">${ok}</button></div></div>`;
    document.body.append(o);
    const end = v => { o.remove(); done(v); };
    o.querySelector('#no').onclick = () => end(null);
    o.querySelector('#yes').onclick = () => {
      if (!input) return end(true);
      const v = o.querySelector('#ai').value.trim();
      if (!v) return toast('This field is required', true);
      end(v);
    };
    o.querySelector('#ai')?.focus();
  });
}

/* ---------- layout ---------- */
function tabsFor() {
  if (me.role === 'esa') return [['home', 'New Cancel Call'], ['mycalls', 'My Cancel Calls'], ['profile', 'Profile']];
  if (me.role === 'sde') return [
    ['calls', 'Cancel Calls'],
    ['sde_analytics', 'Analytics & Call Performance'],
    ['sde_export', 'Export Cancel Calls'],
    ['sde_companies', 'My Selected Companies & Assigned L-Codes'],
    ['sde_profile', 'SDE Profile']
  ];
  if (me.role === 'admin') return [['manage', 'Manage'], ['records', 'Records'], ['dir', 'Companies & L-Codes']];
  return [['records', 'Records'], ['dir', 'Companies & L-Codes']];
}
function shell() {
  const label = me.role === 'esa' ? `${me.company} · ${me.lcode}` : `${me.name} (${RN[me.role]})`;
  $('#app').innerHTML = `<div class="wrap">
    <header class="nu bar"><div class="brand"><img src="icon.svg" alt=""><h1>Cancel Call Management</h1></div>
    <div class="acts"><span class="chip">${esc(label)}</span><button class="btn sm bell" data-act="notes" id="bell">🔔 Alerts</button>${btn('logout', 'Logout')}</div></header>
    <nav class="tabs">${tabsFor().map(([k, l]) => `<button class="btn ${k === tab ? 'on' : ''}" data-act="tab" data-id="${k}">${l}</button>`).join('')}</nav>
    <main id="main"></main></div>`;
  drawBell();
}
async function go(next) {
  tab = next; page = 0; F = {}; path = []; picked.clear(); view++;
  history.replaceState(null, '', '#' + tab);
  shell();
  await VIEWS[tab]();
}

/* ---------- shared: filters, list, pager ---------- */
const sel = (id, label, inner) => `<div><label class="l" for="f_${id}">${label}</label><select id="f_${id}" data-f="${id}"><option value="">All</option>${inner}</select></div>`;
const inp = (id, label, type = 'text') => `<div><label class="l" for="f_${id}">${label}</label><input id="f_${id}" data-f="${id}" type="${type}" value="${esc(F[id])}"></div>`;
function filterCard() {
  return `<form class="nu card" id="filters"><h2>Filters</h2><div class="frm">
    ${inp('q', 'Search ticket, company, L-Code, remarks')}${inp('from', 'Created from', 'date')}${inp('to', 'Created to', 'date')}
    ${sel('company', 'Company', options(O.companies, x => x.id, F.company, x => x.name))}
    ${sel('esa', 'ESA (L-Code)', options(O.lcodes, x => x.id, F.esa, x => x.lcode + ' · ' + x.company))}
    ${sel('sde', 'SDE', options(O.staff.filter(s => s.role === 'sde'), x => x.id, F.sde, x => x.user_id))}
    ${sel('status', 'Status', options(STATUS, x => x, F.status, x => x))}
  </div><button class="btn pri">Apply Filters</button> ${btn('reset', 'Reset')}</form>`;
}
const readFilters = () => document.querySelectorAll('[data-f]').forEach(e => F[e.dataset.f] = e.value.trim());
const pager = (total, size) => {
  const n = Math.max(1, Math.ceil(total / size));
  return `<div class="row" style="margin:14px 0 0"><button class="btn sm" data-act="page" data-id="${page - 1}" ${page ? '' : 'disabled'}>Previous</button><span class="mu">Page ${page + 1} of ${n} · ${total} records</span><button class="btn sm" data-act="page" data-id="${page + 1}" ${page + 1 < n ? '' : 'disabled'}>Next</button></div>`;
};
const statCards = (c, clickable) => [['', 'Total Calls', c.all], ...STATUS.map(s => [s, s + ' Calls', c[s]])]
  .map(([k, l, n]) => clickable
    ? `<button class="nu stat ${k} ${(F.status || '') === k ? 'sel' : ''}" data-act="status" data-id="${k}"><b>${n}</b>${l}</button>`
    : `<div class="nu stat ${k}"><b>${n}</b>${l}</div>`).join('');

/* Reload the current list (after paging, filtering or new data) */
async function load() {
  if (!['mycalls', 'calls', 'records'].includes(tab)) return;
  const v = view, size = tab === 'calls' ? 20 : 25;
  const r = await call('api_calls', { f: F, p_limit: size, p_offset: page * size });
  if (!r || v !== view || !$('#list')) return;
  if (!r.rows.length && page) { page--; return load(); }
  rows = r.rows;
  picked = new Set([...picked].filter(id => rows.some(x => x.id === id && x.status === 'Pending')));
  if ($('#stats')) $('#stats').innerHTML = statCards(r.counts, tab !== 'records');
  if ($('#list')) $('#list').innerHTML = (rows.length ? (LISTS[tab] ? LISTS[tab]() : LISTS.home()) : empty(tab === 'calls' && !O.mine.length ? 'Select companies first. Their Cancel Calls will appear here.' : 'No calls found.')) + pager(r.total, size);
  drawBulk();
}

const LISTS = {
  home: () => table(['Ticket', 'Customer', 'Created', 'Remarks', 'Status', 'SDE Response', ''], rows.map(x => `<tr><td>${esc(x.ticket_no)}</td><td>${esc(x.customer_name || '—')}</td><td>${fd(x.created_date)}<div class="mu small">sent ${age(x)}</div></td><td>${esc(x.remarks)}</td><td>${badge(x)}</td><td>${esc(x.response_remark || '—')}<div class="mu small">${ft(x.responded_at)}</div></td><td>${x.status === 'Pending' ? btn('withdraw', 'Withdraw', x.id, 'no') : x.status === 'Rejected' ? btn('resubmit', 'Resubmit', x.id) : ''}</td></tr>`).join('')),
  mycalls: () => LISTS.home(),
  calls: () => rows.map(x => `<div class="cc"><div class="row">
    <label class="acts">${x.status === 'Pending' ? `<input type="checkbox" data-pick="${x.id}" ${picked.has(x.id) ? 'checked' : ''} aria-label="Select ${esc(x.ticket_no)}">` : ''}<b>${esc(x.ticket_no)}</b></label><span>${badge(x)}</span></div>
    <div class="kv"><span>Company</span><span>${esc(x.company)}${x.account_deleted ? ' <b style="color:var(--er)">(Deleted Account)</b>' : ''} (${esc(x.lcode)})</span><span>Customer</span><span>${esc(x.customer_name || '—')}</span><span>Created Date</span><span>${fd(x.created_date)}</span><span>Submitted</span><span>${ft(x.submitted_at)} · ${age(x)}</span><span>ESA Remarks</span><span>${esc(x.remarks)}</span>${x.response_remark ? `<span>Response</span><span>${esc(x.response_remark)} — ${esc(x.sde)}</span>` : ''}</div>
    ${x.status === 'Pending' ? btn('approve', 'Approve', x.id, 'ok') + ' ' + btn('reject', 'Reject', x.id, 'no') : ''}</div>`).join(''),
  records: () => table(['Ticket', 'Customer', 'Created', 'Company', 'L-Code', 'SDE', 'Status', 'Remarks'], rows.map(x => `<tr class="cl" tabindex="0" data-act="detail" data-id="${x.id}"><td>${esc(x.ticket_no)}</td><td>${esc(x.customer_name || '—')}</td><td>${fd(x.created_date)}</td><td>${esc(x.company)}${x.account_deleted ? ' <span class="chip" style="font-size:0.7rem;color:var(--er)">Deleted Account</span>' : ''}</td><td>${esc(x.lcode)}</td><td>${esc(x.sde || '—')}</td><td>${badge(x)}</td><td>${esc(x.remarks)}</td></tr>`).join(''))
};
function detail(id) {
  const x = rows.find(r => r.id === id);
  if (!x) return;
  const kv = [['Customer', x.customer_name || '—'], ['Company', x.company + (x.account_deleted ? ' (Deleted Account)' : '')], ['L-Code', x.lcode], ['Account Status', x.account_deleted ? 'Deleted Account' : 'Active'], ['Created Date', fd(x.created_date)], ['Submitted At', ft(x.submitted_at)], ['ESA Remarks', x.remarks], ['SDE', x.sde || '—'], ['SDE Response', x.response_remark || '—'], ['Responded At', ft(x.responded_at) || '—']];
  modal(`<h2>Ticket ${esc(x.ticket_no)}</h2><div class="kv"><span>Status</span><span>${badge(x)}</span>${kv.map(([k, v]) => `<span>${k}</span><span>${esc(v)}</span>`).join('')}</div>`);
}

/* ---------- export & import helpers ---------- */
async function ensureXLSX() {
  if (window.XLSX) return true;
  await new Promise(res => {
    const s = document.createElement('script');
    s.src = 'https://cdnjs.cloudflare.com/ajax/libs/xlsx/0.18.5/xlsx.full.min.js';
    s.onload = s.onerror = res;
    document.head.append(s);
  });
  return !!window.XLSX;
}

const debounce = (fn, ms) => {
  let timer;
  return (...args) => {
    clearTimeout(timer);
    timer = setTimeout(() => fn(...args), ms);
  };
};

/* ---------- sample template download ---------- */
async function downloadSampleTemplate() {
  if (!await ensureXLSX()) return toast('Could not load Excel library', true);
  const data = [
    ['Ticket Number', 'Customer Name', 'Created Date', 'Remarks'],
    ['B26112638193397', 'Ahmad Khan', '26/11/2026', 'Customer requested cancellation'],
    ['I25081512345678', 'Priya Sharma', '', 'Wrong product ordered'],
    ['S24030512345678', 'Ravi Kumar', '05/03/2024', 'Customer rescheduled service']
  ];
  const ws = XLSX.utils.aoa_to_sheet(data);
  ws['!cols'] = [{ wch: 20 }, { wch: 20 }, { wch: 15 }, { wch: 40 }];
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Sample Template');
  XLSX.writeFile(wb, 'sample_cancel_calls_template.xlsx');
  toast('Sample template downloaded');
}

/* ---------- bulk import ---------- */
let importRows = [], importErrors = [];

function openBulkImport() {
  importRows = [];
  importErrors = [];
  const html = `
    <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:12px;flex-wrap:wrap;gap:8px">
      <h2>Bulk Import Cancel Calls</h2>
      <button type="button" class="btn sm" data-act="sample_template">📄 Download Sample Template</button>
    </div>
    <p class="mu small">Upload Excel (.xlsx, .xls) or CSV. Ticket Number and Remarks are mandatory. Created Date is optional (automatically extracted from Ticket Number if empty).</p>
    <div class="dropzone" id="dz">
      <input type="file" id="import_file" accept=".xlsx,.xls,.csv" style="display:none">
      <p style="margin:0;pointer-events:none">📁 <b>Click to select</b> or drag & drop Excel / CSV file here</p>
    </div>
    <div id="import_view"></div>
  `;
  modal(html, 'lg');

  const dz = $('#dz');
  const fileInput = $('#import_file');
  if (dz && fileInput) {
    dz.onclick = () => fileInput.click();
    dz.ondragover = e => { e.preventDefault(); dz.classList.add('dragover'); };
    dz.ondragleave = () => dz.classList.remove('dragover');
    dz.ondrop = e => {
      e.preventDefault();
      dz.classList.remove('dragover');
      if (e.dataTransfer.files?.length) handleImportFile(e.dataTransfer.files[0]);
    };
    fileInput.onchange = e => {
      if (e.target.files?.length) handleImportFile(e.target.files[0]);
    };
  }
}

async function handleImportFile(file) {
  if (!await ensureXLSX()) return toast('Could not load Excel library', true);
  toast('Reading ' + file.name + '…');

  const reader = new FileReader();
  reader.onload = async e => {
    try {
      const data = new Uint8Array(e.target.result);
      const wb = XLSX.read(data, { type: 'array' });
      const firstSheet = wb.Sheets[wb.SheetNames[0]];
      const rawRows = XLSX.utils.sheet_to_json(firstSheet, { defval: '', raw: false });
      if (!rawRows.length) return toast('Uploaded file has no data rows', true);

      const tickets = rawRows.map(r => String(Object.entries(r).find(([k]) => k.toLowerCase().includes('ticket'))?.[1] || '').trim().toUpperCase()).filter(Boolean);
      const found = await call('api_check_tickets', { p_tickets: tickets });
      if (!found) return;
      const existingTickets = new Set(Array.isArray(found) ? found : []);

      importRows = [];
      importErrors = [];
      const seenInFile = new Map();

      rawRows.forEach((r, idx) => {
        const rowNum = idx + 2;
        const findVal = (keys) => {
          for (const k of Object.keys(r)) {
            const clean = k.toLowerCase().replace(/[^a-z0-9]/g, '');
            if (keys.some(key => clean.includes(key))) return String(r[k] || '').trim();
          }
          return '';
        };

        const ticket = findVal(['ticket']).toUpperCase();
        const customer = findVal(['customer', 'client']);
        const rawDate = findVal(['createddate', 'calldate', 'date']);
        const remarks = findVal(['remark', 'reason', 'note', 'desc']);

        if (!ticket && !remarks && !customer && !rawDate) return;

        let error = '';
        if (!ticket || ticket.length < 7) {
          error = 'Ticket Number is required (min 7 characters)';
        } else if (!remarks) {
          error = 'Remarks are required';
        } else if (seenInFile.has(ticket)) {
          error = `Duplicate in file (same as Row ${seenInFile.get(ticket)})`;
        } else if (existingTickets.has(ticket)) {
          error = 'Duplicate: Ticket already submitted in database';
        } else {
          const dateStr = extractDate(ticket, rawDate);
          if (!dateStr) {
            error = 'Could not extract valid date from Ticket Number or Created Date';
          } else {
            const iso = toIsoDate(dateStr);
            if (!iso) error = 'Invalid date format (must be DD/MM/YYYY or YYYY-MM-DD)';
            else {
              seenInFile.set(ticket, rowNum);
              importRows.push({ rowNum, ticket, customer, dateStr, isoDate: iso, remarks });
              return;
            }
          }
        }

        importErrors.push({ rowNum, ticket: ticket || '—', customer: customer || '—', rawDate: rawDate || '—', remarks: remarks || '—', error });
      });

      renderImportPreview();
    } catch (err) {
      console.error(err);
      toast('Failed to parse file: ' + err.message, true);
    }
  };
  reader.readAsArrayBuffer(file);
}

function renderImportPreview() {
  const total = importRows.length + importErrors.length;
  const valid = importRows.length;
  const failed = importErrors.length;

  const summary = `
    <div class="summary-bar">
      <div>Total Records: <span>${total}</span></div>
      <div style="color:var(--ok)">✓ Valid / Ready: <span>${valid}</span></div>
      <div style="color:var(--er)">✗ Errors / Duplicates: <span>${failed}</span></div>
    </div>
  `;

  const allRows = [
    ...importErrors.map(e => ({ ...e, isValid: false })),
    ...importRows.map(r => ({ ...r, isValid: true, error: '' }))
  ].sort((a, b) => a.rowNum - b.rowNum);

  const previewTable = `
    <div class="tw" style="max-height:280px;overflow-y:auto;margin:10px 0">
      <table>
        <thead><tr><th>Row</th><th>Ticket</th><th>Customer</th><th>Created Date</th><th>Remarks</th><th>Status</th></tr></thead>
        <tbody>
          ${allRows.slice(0, 100).map(r => `
            <tr style="${r.isValid ? '' : 'background:#ffebee'}">
              <td>${r.rowNum}</td>
              <td><b>${esc(r.ticket)}</b></td>
              <td>${esc(r.customer || '—')}</td>
              <td>${esc(r.isValid ? r.dateStr : r.rawDate)}</td>
              <td>${esc(r.remarks)}</td>
              <td>${r.isValid ? '<span class="pill ok">✓ Valid</span>' : `<span class="pill er" title="${esc(r.error)}">✗ ${esc(r.error)}</span>`}</td>
            </tr>
          `).join('')}
        </tbody>
      </table>
    </div>
    ${allRows.length > 100 ? `<p class="mu small">Showing first 100 of ${allRows.length} records.</p>` : ''}
  `;

  const actions = `
    <div class="row" style="margin-top:14px;justify-content:space-between">
      <div>
        ${failed > 0 ? `<button type="button" class="btn sm" id="dl_errors">📥 Download ${failed} Error Rows</button>` : ''}
      </div>
      <div>
        <button type="button" class="btn" data-act="close">Cancel</button>
        <button type="button" class="btn pri" id="submit_import" ${valid === 0 ? 'disabled' : ''}>
          Submit ${valid} Valid Calls
        </button>
      </div>
    </div>
  `;

  $('#import_view').innerHTML = summary + previewTable + actions;
  if ($('#dl_errors')) $('#dl_errors').onclick = downloadErrorRows;
  if ($('#submit_import')) $('#submit_import').onclick = submitBulkImport;
}

function downloadErrorRows() {
  if (!importErrors.length) return toast('No error rows to download');
  const data = [
    ['Excel Row', 'Ticket Number', 'Customer Name', 'Created Date', 'Remarks', 'Error Reason'],
    ...importErrors.map(e => [e.rowNum, e.ticket, e.customer, e.rawDate, e.remarks, e.error])
  ];
  const ws = XLSX.utils.aoa_to_sheet(data);
  ws['!cols'] = [{ wch: 10 }, { wch: 20 }, { wch: 20 }, { wch: 15 }, { wch: 30 }, { wch: 45 }];
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Rejected Rows');
  XLSX.writeFile(wb, 'import_rejected_rows_' + new Date().toISOString().slice(0, 10) + '.xlsx');
  toast('Downloaded ' + importErrors.length + ' rejected rows');
}

async function submitBulkImport() {
  if (!importRows.length) return;
  const btn = $('#submit_import');
  if (btn) btn.disabled = true;
  toast('Importing ' + importRows.length + ' calls…');

  const payload = importRows.map(r => ({
    ticket: r.ticket,
    date: r.isoDate,
    customer: r.customer,
    remarks: r.remarks
  }));

  const result = { total: payload.length, inserted: 0, duplicates: 0, failed: 0, dup_tickets: [] };
  for (let n = 0; n < payload.length; n += 500) {
    const r = await call('api_bulk_submit', { p_calls: payload.slice(n, n + 500) });
    if (!r) { result.failed += payload.length - n; break; } // safe to import the same file again
    ['inserted', 'duplicates', 'failed'].forEach(k => result[k] += r[k]);
    result.dup_tickets.push(...r.dup_tickets);
  }

  $('.ov')?.remove();
  modal(`
    <h2>Import Summary</h2>
    <div class="summary-bar" style="flex-direction:column;gap:8px">
      <div>Total Records: <b>${result.total}</b></div>
      <div style="color:var(--ok)">✓ Successfully Imported: <b>${result.inserted}</b></div>
      <div style="color:var(--wn)">⚠ Duplicate Records Skipped: <b>${result.duplicates}</b></div>
      <div style="color:var(--er)">✗ Failed Records: <b>${result.failed}</b></div>
      ${result.dup_tickets?.length ? `<div class="mu small">Duplicate tickets: ${esc(result.dup_tickets.slice(0, 5).join(', '))}${result.dup_tickets.length > 5 ? '…' : ''}</div>` : ''}
    </div>
  `);

  if (tab !== 'mycalls') await go('mycalls'); else await load();
}

/* ---------- ESA export modal with filters ---------- */
function openEsaExport() {
  const expF = {
    from: F.from || '',
    to: F.to || '',
    ticket: '',
    customer: '',
    status: F.status || '',
    q: F.q || ''
  };

  const html = `
    <h2>Export Cancel Calls</h2>
    <p class="mu small">Select filters to export your cancel calls. Data is exported directly matching your selected criteria.</p>
    <div class="frm">
      <div><label class="l" for="ef_from">From Date</label><input type="date" id="ef_from" value="${esc(expF.from)}"></div>
      <div><label class="l" for="ef_to">To Date</label><input type="date" id="ef_to" value="${esc(expF.to)}"></div>
      <div><label class="l" for="ef_status">Status</label><select id="ef_status">
        <option value="">All Statuses</option>
        <option value="Pending" ${expF.status === 'Pending' ? 'selected' : ''}>Pending</option>
        <option value="Approved" ${expF.status === 'Approved' ? 'selected' : ''}>Approved</option>
        <option value="Rejected" ${expF.status === 'Rejected' ? 'selected' : ''}>Rejected</option>
      </select></div>
      <div><label class="l" for="ef_tk">Ticket Number</label><input id="ef_tk" placeholder="Filter by Ticket #"></div>
      <div><label class="l" for="ef_cn">Customer Name</label><input id="ef_cn" placeholder="Filter by Customer"></div>
      <div><label class="l" for="ef_q">Search Remarks / Any</label><input id="ef_q" value="${esc(expF.q)}" placeholder="Search keywords…"></div>
    </div>
    <div class="summary-bar" style="align-items:center;justify-content:space-between">
      <div>Total Matching Records: <b id="exp_count">Loading…</b></div>
      <div class="acts">
        <button type="button" class="btn sm pri" id="btn_exp_xlsx">📊 Export to Excel (.xlsx)</button>
        <button type="button" class="btn sm" id="btn_exp_csv">📄 Export to CSV</button>
      </div>
    </div>
  `;
  modal(html, 'lg');

  const updateCount = async () => {
    if (!$('#exp_count')) return;
    $('#exp_count').textContent = 'Calculating…';
    expF.from = $('#ef_from').value;
    expF.to = $('#ef_to').value;
    expF.status = $('#ef_status').value;
    expF.ticket = $('#ef_tk').value.trim();
    expF.customer = $('#ef_cn').value.trim();
    expF.q = $('#ef_q').value.trim();

    const r = await call('api_calls', { f: expF, p_limit: 1, p_offset: 0 }, true);
    if ($('#exp_count')) $('#exp_count').textContent = (r?.total ?? 0) + ' records';
  };

  ['ef_from', 'ef_to', 'ef_status', 'ef_tk', 'ef_cn', 'ef_q'].forEach(id => {
    const el = $('#' + id);
    if (el) {
      el.oninput = debounce(updateCount, 300);
      el.onchange = updateCount;
    }
  });

  updateCount();

  $('#btn_exp_xlsx').onclick = () => doEsaExport('xlsx', expF);
  $('#btn_exp_csv').onclick = () => doEsaExport('csv', expF);
}

function formatExportRow(x) {
  const autoExtracted = extractDate(x.ticket_no, '') ? 'Yes' : 'No';
  const approverName = x.status === 'Pending' ? 'Pending' : (x.sde_name || x.sde || '—');
  const approverEmail = x.status === 'Pending' ? '—' : (x.sde || '—');
  return {
    'Created Date': fd(x.created_date) || x.created_date,
    'Ticket Number': x.ticket_no,
    'Company Name': x.account_deleted ? `${x.company || 'Deleted'} (Deleted Account)` : x.company,
    'L-Code': x.lcode,
    'Customer Name': x.customer_name || '—',
    'Remarks': x.remarks || '',
    'Status': x.status,
    'Approved / Rejected By': approverName,
    'SDE Response': x.response_remark || '—',
    'Submitted At': ft(x.submitted_at) || '—',
    'Approval/Rejected Date': ft(x.responded_at) || '—',
    'Approver Email ID': approverEmail,
    '(date auto-extracted)': autoExtracted
  };
}

async function doEsaExport(type, filter) {
  toast('Preparing export…');
  let all = [];
  for (let offset = 0; ; offset += 1000) {
    const r = await call('api_calls', { f: filter, p_limit: 1000, p_offset: offset });
    if (!r) return;
    all = all.concat(r.rows);
    if (r.rows.length < 1000) break;
  }
  if (!all.length) return toast('No records match the selected filters', true);

  const out = all.map(formatExportRow);

  const name = 'cancel_calls_' + me.lcode + '_' + new Date().toISOString().slice(0, 10);

  if (type === 'xlsx') {
    if (!await ensureXLSX()) return toast('Could not load Excel library', true);
    const wb = XLSX.utils.book_new();
    const ws = XLSX.utils.json_to_sheet(out);
    XLSX.utils.book_append_sheet(wb, ws, 'Cancel Calls');
    XLSX.writeFile(wb, name + '.xlsx');
  } else {
    const keys = Object.keys(out[0]);
    const cell = v => '"' + String(v ?? '').replace(/^([=+\-@\t\r])/, "'$1").replace(/"/g, '""') + '"';
    const csv = [keys.map(cell).join(','), ...out.map(r => keys.map(k => cell(r[k])).join(','))].join('\r\n');
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob(['\ufeff' + csv], { type: 'text/csv' }));
    a.download = name + '.csv';
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }
  toast(`Export complete: ${all.length} records downloaded`);
}

/* ---------- admin/staff general export ---------- */
async function exportData(type) {
  toast('Preparing export…');
  let all = [];
  for (let offset = 0; ; offset += 1000) {
    const r = await call('api_calls', { f: F, p_limit: 1000, p_offset: offset });
    if (!r) return;
    all = all.concat(r.rows);
    if (r.rows.length < 1000) break;
  }
  if (!all.length) return toast('No records to export', true);
  const out = all.map(formatExportRow);
  const name = 'cancel_calls_' + new Date().toLocaleDateString('en-CA');
  if (type === 'xlsx') {
    if (!await ensureXLSX()) return toast('Could not load Excel export. Use CSV.', true);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(out), 'Cancel Calls');
    XLSX.writeFile(wb, name + '.xlsx');
  } else {
    const keys = Object.keys(out[0]);
    const cell = v => '"' + String(v ?? '').replace(/^([=+\-@\t\r])/, "'$1").replace(/"/g, '""') + '"';
    const csv = [keys.map(cell).join(','), ...out.map(r => keys.map(k => cell(r[k])).join(','))].join('\r\n');
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob(['\ufeff' + csv], { type: 'text/csv' }));
    a.download = name + '.csv';
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }
  toast('Export complete: ' + all.length + ' records');
}

/* ---------- SDE profile export ---------- */
async function doSdeExport(type) {
  toast('Preparing SDE export…');
  const filter = {
    from: $('#sx_from')?.value || '',
    to: $('#sx_to')?.value || '',
    status: $('#sx_status')?.value || '',
    company: $('#sx_co')?.value || '',
    q: $('#sx_q')?.value.trim() || ''
  };
  let all = [];
  for (let offset = 0; ; offset += 1000) {
    const r = await call('api_calls', { f: filter, p_limit: 1000, p_offset: offset });
    if (!r) return;
    all = all.concat(r.rows);
    if (r.rows.length < 1000) break;
  }
  if (!all.length) return toast('No records match the selected export filters', true);

  const out = all.map(formatExportRow);

  const name = 'cancel_calls_sde_' + (me.user_id || 'export') + '_' + new Date().toISOString().slice(0, 10);

  if (type === 'xlsx') {
    if (!await ensureXLSX()) return toast('Could not load Excel library. Try CSV.', true);
    const wb = XLSX.utils.book_new();
    const ws = XLSX.utils.json_to_sheet(out);
    XLSX.utils.book_append_sheet(wb, ws, 'Cancel Calls');
    XLSX.writeFile(wb, name + '.xlsx');
  } else {
    const keys = Object.keys(out[0]);
    const cell = v => '"' + String(v ?? '').replace(/^([=+\-@\t\r])/, "'$1").replace(/"/g, '""') + '"';
    const csv = [keys.map(cell).join(','), ...out.map(r => keys.map(k => cell(r[k])).join(','))].join('\r\n');
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob(['\ufeff' + csv], { type: 'text/csv' }));
    a.download = name + '.csv';
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }
  toast(`Export complete: ${all.length} records downloaded`);
}

/* ---------- ticket date ---------- */
function extractDate(ticketNumber, createdDate) {
  // User already entered Created Date
  if (createdDate && createdDate.trim() !== "") {
    return createdDate;
  }

  // If Created Date is empty, extract from Ticket Number
  if (!ticketNumber || ticketNumber.length < 7) {
    return "";
  }

  const year = "20" + ticketNumber.substring(1, 3);
  const month = ticketNumber.substring(3, 5);
  const day = ticketNumber.substring(5, 7);

  // Validate date
  const date = new Date(`${year}-${month}-${day}T00:00:00`);

  if (
    date.getFullYear() !== Number(year) ||
    date.getMonth() + 1 !== Number(month) ||
    date.getDate() !== Number(day)
  ) {
    return "";
  }

  return `${day}/${month}/${year}`;
}

function toIsoDate(d) {
  const m = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(d || '') || /^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/.exec(d || '');
  if (!m) return null;
  const [y, mo, day] = m[1].length === 4 ? [m[1], m[2], m[3]] : [m[3], m[2], m[1]];
  const x = new Date(Date.UTC(+y, mo - 1, +day));
  if (x.getUTCMonth() !== mo - 1 || x.getUTCDate() !== +day) return null;
  return `${y}-${mo.padStart(2, '0')}-${day.padStart(2, '0')}`;
}

/* ---------- views ---------- */
const VIEWS = {
  async home() {
    $('#main').innerHTML = `
      <form class="nu card" id="newcall">
        <div class="row">
          <h2>New Cancel Call</h2>
          <button type="button" class="btn sm" data-act="bulk_import">📥 Bulk Import</button>
        </div>
        <div class="frm">
          <div><label class="l">Company Name</label><input value="${esc(me.company)}" readonly></div>
          <div><label class="l" for="tk">Ticket Number *</label><input id="tk" required maxlength="40" autocomplete="off" placeholder="e.g. B26112638193397"></div>
          <div><label class="l" for="cd">Created Date</label><input id="cd" placeholder="DD/MM/YYYY" maxlength="10"></div>
          <div><label class="l" for="cn">Customer Name</label><input id="cn" maxlength="100" autocomplete="off" placeholder="Customer Name"></div>
          <div class="full"><label class="l" for="rm">Remarks *</label><textarea id="rm" rows="3" required maxlength="500" placeholder="Enter reason for cancellation…"></textarea></div>
        </div>
        <div class="row" style="justify-content:flex-start;gap:12px;margin:16px 0 0">
          <button class="btn pri">Submit Cancel Call</button>
          <button type="button" class="btn sm" data-act="tab" data-id="mycalls">View My Cancel Calls →</button>
        </div>
      </form>`;
  },
  async mycalls() {
    function isoToday() { return new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' }); }
    function isoYesterday() { const d = new Date(isoToday()); d.setDate(d.getDate() - 1); return d.toISOString().slice(0, 10); }
    function isoMonthStart() { const d = new Date(isoToday()); return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-01`; }

    const df = F._dayFilter || '';
    const sf = F.status || '';

    const dayBtns = [
      ['today', 'Today'],
      ['yesterday', 'Yesterday'],
      ['thismonth', 'This Month'],
    ].map(([k, label]) =>
      `<button type="button" class="btn sm${df === k ? ' on' : ''}" data-act="esa_day" data-id="${k}">${label}</button>`
    ).join('');

    const statusBtns = ['', 'Pending', 'Approved', 'Rejected'].map(s =>
      `<button type="button" class="btn sm${sf === s ? ' on' : ''}" data-act="esa_status" data-id="${s}">${s || 'All'}</button>`
    ).join('');

    $('#main').innerHTML = `
      <div id="stats" class="grid"></div>
      <div class="nu card">
        <div class="row">
          <h2>My Cancel Calls</h2>
          <div class="acts">
            <button type="button" class="btn sm" data-act="esa_export">📤 Export</button>
            <input id="search" placeholder="Search calls…" aria-label="Search" style="max-width:200px">
          </div>
        </div>
        <div class="row" style="gap:6px;flex-wrap:wrap;margin-bottom:10px">
          <span style="font-size:0.82rem;color:var(--mu);align-self:center">Status:</span>
          ${statusBtns}
          <span style="font-size:0.82rem;color:var(--mu);align-self:center;margin-left:8px">Period:</span>
          ${dayBtns}
          ${df ? `<button type="button" class="btn sm" data-act="esa_day" data-id="">✕ Clear</button>` : ''}
        </div>
        <div id="list"></div>
      </div>`;
    await load();
  },
  async profile() {
    const f = (id, label, value, attrs = '') => `<div><label class="l" for="${id}">${label}</label><input id="${id}" value="${esc(value)}" ${attrs}></div>`;
    $('#main').innerHTML = `<form class="nu card" id="profile"><h2>My Profile</h2><p class="mu">Your primary L-Code is your login. After changing it, login with the new L-Code.</p><div class="frm">
      ${f('p_lcode', 'Primary L-Code', me.lcode, 'required maxlength="30"')}${f('p_company', 'Company Name', me.company, 'required maxlength="100"')}
      </div><button class="btn pri">Save Changes</button></form>`;
  },
  async calls() {
    // Company-grouped card view for SDE — only companies with pending calls are shown
    if (me.role === 'sde') {
      await VIEWS._sdeCallsGrouped();
      return;
    }
    // BM / Admin fall-through: original list view
    $('#main').innerHTML = `<div id="stats" class="grid"></div><div class="nu card"><div class="row"><h2>Cancel Calls</h2><input id="search" placeholder="Search…" aria-label="Search" style="max-width:260px"></div>
      <div class="row" id="bulk"></div><div id="list"></div></div>`;
    await load();
  },

  /* ── SDE: company card overview (pending-only) ─────────────────────────── */
  async _sdeCallsGrouped() {
    const v = view;
    // Fetch pending calls for all my companies (large limit, only Pending)
    const r = await call('api_calls', { f: { status: 'Pending' }, p_limit: 500, p_offset: 0 });
    if (!r || v !== view) return;

    // Group by company name
    const groups = new Map(); // company -> { name, count, latest }
    (r.rows || []).forEach(x => {
      const key = x.company || '—';
      if (!groups.has(key)) groups.set(key, { name: key, count: 0, latest: null });
      const g = groups.get(key);
      g.count++;
      const ts = new Date(x.submitted_at);
      if (!g.latest || ts > g.latest) g.latest = ts;
    });

    const relTime = d => {
      if (!d) return 'Unknown';
      const diff = Math.floor((Date.now() - d) / 1000);
      if (diff < 60) return 'Just now';
      if (diff < 3600) return Math.floor(diff / 60) + ' min ago';
      if (diff < 86400) return Math.floor(diff / 3600) + ' hr ago';
      return Math.floor(diff / 86400) + ' day(s) ago';
    };

    const totalPending = r.counts?.Pending || [...groups.values()].reduce((s, g) => s + g.count, 0);

    if (!groups.size) {
      $('#main').innerHTML = `
        <div class="nu stat grid" style="margin-bottom:16px">
          <div class="nu stat"><b>${r.counts?.all || 0}</b>Total Calls</div>
          <div class="nu stat Pending"><b>0</b>Pending Calls</div>
          <div class="nu stat Approved"><b>${r.counts?.Approved || 0}</b>Approved Calls</div>
          <div class="nu stat Rejected"><b>${r.counts?.Rejected || 0}</b>Rejected Calls</div>
        </div>
        <div class="nu card"><h2>Cancel Calls</h2><p class="mu">✅ No pending calls at the moment. All calls have been processed.</p></div>`;
      return;
    }

    const sorted = [...groups.values()].sort((a, b) => b.latest - a.latest);

    const cards = sorted.map(g => `
      <div class="nu card sde-co-card" data-act="sde_co_drilldown" data-id="${esc(g.name)}"
           style="cursor:pointer;padding:18px 20px;margin-bottom:14px;position:relative;transition:box-shadow .15s">
        <div class="row" style="align-items:flex-start;gap:12px">
          <div style="flex:1;min-width:0">
            <div style="font-size:1.05rem;font-weight:700;color:var(--pri,#0b6bcb);margin-bottom:6px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">
              🏢 ${esc(g.name)}
            </div>
            <div class="mu small" style="margin-bottom:4px">⏱ Latest: ${relTime(g.latest)}</div>
          </div>
          <div style="text-align:center;min-width:64px">
            <div style="background:var(--pri,#0b6bcb);color:#fff;border-radius:50px;padding:6px 16px;font-weight:700;font-size:1.1rem;display:inline-block">${g.count}</div>
            <div class="mu small" style="margin-top:4px">Pending</div>
          </div>
        </div>
        <div style="margin-top:10px;font-size:0.82rem;color:var(--mu)">Click to view &amp; process calls →</div>
      </div>`).join('');

    $('#main').innerHTML = `
      <div class="grid" style="margin-bottom:16px">
        <div class="nu stat"><b>${r.counts?.all || 0}</b>Total Calls</div>
        <div class="nu stat Pending"><b>${totalPending}</b>Pending Calls</div>
        <div class="nu stat Approved"><b>${r.counts?.Approved || 0}</b>Approved Calls</div>
        <div class="nu stat Rejected"><b>${r.counts?.Rejected || 0}</b>Rejected Calls</div>
      </div>
      <div class="nu card" style="margin-bottom:16px">
        <div class="row"><h2>Cancel Calls</h2><span class="chip">${groups.size} Compan${groups.size === 1 ? 'y' : 'ies'} · ${totalPending} Pending</span></div>
        <p class="mu small" style="margin-top:-4px;margin-bottom:16px">Companies with pending calls assigned to you. Click a company to view and process its calls.</p>
        ${cards}
      </div>`;
  },

  /* ── SDE: drilldown – one company's pending calls ──────────────────────── */
  async _sdeCallsDrilldown(companyName) {
    const v = view;
    const r = await call('api_calls', { f: { status: 'Pending', q: companyName }, p_limit: 100, p_offset: 0 });
    if (!r || v !== view) return;

    // Filter strictly to this company (q may match other fields)
    const compRows = (r.rows || []).filter(x => x.company === companyName);
    rows = compRows; // keep global rows for approve/reject

    const callCards = compRows.length
      ? compRows.map(x => `
          <div class="cc">
            <div class="row">
              <div class="acts"><b>${esc(x.ticket_no)}</b></div>
              <span>${badge(x)}</span>
            </div>
            <div class="kv">
              <span>Customer</span><span>${esc(x.customer_name || '—')}</span>
              <span>Created Date</span><span>${fd(x.created_date)}</span>
              <span>Submitted</span><span>${ft(x.submitted_at)} · ${age(x)}</span>
              <span>ESA Remarks</span><span>${esc(x.remarks)}</span>
              ${x.response_remark ? `<span>Response</span><span>${esc(x.response_remark)}</span>` : ''}
            </div>
            ${x.status === 'Pending' ? btn('approve', 'Approve', x.id, 'ok') + ' ' + btn('reject', 'Reject', x.id, 'no') : ''}
          </div>`)
        .join('')
      : `<p class="mu">✅ No pending calls for this company.</p>`;

    $('#main').innerHTML = `
      <div class="nu card" style="margin-bottom:12px">
        <div class="row">
          <div>
            <button type="button" class="btn sm" data-act="sde_co_back" style="margin-right:10px">← Back</button>
            <span style="font-weight:700;font-size:1.05rem">🏢 ${esc(companyName)}</span>
          </div>
          <span class="chip Pending">${compRows.length} Pending</span>
        </div>
      </div>
      <div id="sde_drill_list">${callCards}</div>`;
  },
  async records() {
    $('#main').innerHTML = filterCard() + `<div id="stats" class="grid"></div><div class="nu card"><h2>Last 14 days (submitted)</h2><div id="trend" class="chart"></div></div>
      <div class="nu card"><div class="row"><h2>Cancel Call Records</h2><div>${btn('export', 'Export CSV', 'csv')} ${btn('export', 'Export Excel', 'xlsx')}</div></div><div id="list"></div></div>`;
    await Promise.all([load(), drawTrend()]);
  },
  async dir() {
    if (me.role !== 'admin') {
      $('#main').innerHTML = `<div class="nu card"><h2>Company Names and L-Codes</h2>${table(['Company Name', 'L-Codes', 'Count'], O.companies.map(c => {
        const l = O.lcodes.filter(x => x.company_id === c.id);
        return `<tr><td>${esc(c.name)}</td><td>${l.map(x => esc(x.lcode + (x.active ? '' : ' (inactive)'))).join('<br>') || '—'}</td><td>${l.length}</td></tr>`;
      }).join(''))}</div>`;
      return;
    }

    if (dirTab !== 'companies_lcodes' && dirTab !== 'mapping') dirTab = 'companies_lcodes';

    const subTabs = [
      ['companies_lcodes', `🏢 Companies & L-Codes (${O.companies.length})`],
      ['mapping', `🔗 L-Code Mapping`]
    ];

    let contentHtml = '';
    if (dirTab === 'companies_lcodes') {
      contentHtml = renderCompaniesLcodes();
    } else if (dirTab === 'mapping') {
      contentHtml = renderMapping();
    }

    $('#main').innerHTML = `
      <div class="tabs" style="margin-bottom:18px">
        ${subTabs.map(([k, label]) => `<button type="button" class="btn ${dirTab === k ? 'on' : ''}" data-act="dir_tab" data-id="${k}">${label}</button>`).join('')}
      </div>
      <div id="dir_view">${contentHtml}</div>
    `;

    if (dirTab === 'companies_lcodes') {
      if ($('#adm_co_q')) $('#adm_co_q').oninput = e => { adminCoQ = e.target.value.trim(); VIEWS.dir(); };
    } else if (dirTab === 'mapping') {
      if ($('#adm_map_q')) $('#adm_map_q').oninput = e => { adminMapQ = e.target.value.trim(); VIEWS.dir(); };
    }
  },
  async sde_analytics() {
    if (me.role !== 'sde') return;
    const report = await call('api_report', {}) || { groups: [], trend: [] };
    const myCallsRep = await call('api_calls', { p_limit: 1, p_offset: 0 }) || { counts: { all: 0, Pending: 0, Approved: 0, Rejected: 0 }, total: 0 };
    const c = myCallsRep.counts || { all: 0, Pending: 0, Approved: 0, Rejected: 0 };
    const resolved = (c.Approved || 0) + (c.Rejected || 0);
    const appRate = resolved ? Math.round((c.Approved / resolved) * 100) : 0;

    $('#main').innerHTML = `
      <div class="nu card">
        <div class="row">
          <h2>Analytics & Call Performance</h2>
          <span class="mu small">Aggregated for all your selected companies</span>
        </div>
        <div class="grid" style="margin-bottom:18px">
          <div class="nu stat"><b>${c.all || 0}</b>Total Calls</div>
          <div class="nu stat Pending"><b>${c.Pending || 0}</b>Pending Calls</div>
          <div class="nu stat Approved"><b>${c.Approved || 0}</b>Approved Calls</div>
          <div class="nu stat Rejected"><b>${c.Rejected || 0}</b>Rejected Calls</div>
          <div class="nu stat"><b>${appRate}%</b>Approval Rate</div>
        </div>

        <h3 style="font-size:0.95rem;margin:18px 0 10px;color:var(--mu)">Last 14 Days Activity Trend</h3>
        <div id="sde_trend" class="chart" style="margin-bottom:20px"></div>

        <h3 style="font-size:0.95rem;margin:18px 0 10px;color:var(--mu)">Breakdown by Company & L-Code</h3>
        <div id="sde_breakdown" class="tw"></div>
      </div>
    `;

    if ($('#sde_trend') && report.trend?.length) {
      const max = Math.max(1, ...report.trend.map(x => x.n));
      $('#sde_trend').innerHTML = report.trend.map(x => `<div title="${fd(x.d)}: ${x.n}">${x.n || ''}<i style="height:${x.n / max * 70}%"></i><small>${x.d.slice(8)}/${x.d.slice(5, 7)}</small></div>`).join('');
    } else if ($('#sde_trend')) {
      $('#sde_trend').innerHTML = empty('No activity recorded in the last 14 days.');
    }

    const drawBreakdown = () => {
      if (!$('#sde_breakdown')) return;
      if (!report.groups?.length) {
        $('#sde_breakdown').innerHTML = empty('No calls found for selected companies.');
        return;
      }
      $('#sde_breakdown').innerHTML = table(
        ['Company Name', 'L-Code', 'Total Calls', 'Pending', 'Approved', 'Rejected', 'Approval Rate'],
        report.groups.map(g => {
          const res = (g.Approved || 0) + (g.Rejected || 0);
          const rate = res ? Math.round((g.Approved / res) * 100) + '%' : '—';
          return `<tr>
            <td><b>${esc(g.company)}</b></td>
            <td>${esc(g.lcode)}</td>
            <td><b>${g.total}</b></td>
            <td><span class="bd Pending">${g.Pending}</span></td>
            <td><span class="bd Approved">${g.Approved}</span></td>
            <td><span class="bd Rejected">${g.Rejected}</span></td>
            <td><b>${rate}</b></td>
          </tr>`;
        }).join('')
      );
    };
    drawBreakdown();
  },
  async sde_export() {
    if (me.role !== 'sde') return;
    const mineIds = new Set(O.mine || []);
    const myCompanies = (O.companies || []).filter(c => mineIds.has(c.id));

    let sdeExpPage = 0, sdeExpSize = 25, sdeExpTotal = 0, sdeExpRows = [];

    $('#main').innerHTML = `
      <div class="nu card">
        <div class="row">
          <h2>Export Cancel Calls</h2>
          <span class="mu small">Preview matching records before downloading</span>
        </div>
        <div class="frm" style="margin-bottom:12px">
          <div><label class="l" for="sx_from">From Date</label><input type="date" id="sx_from"></div>
          <div><label class="l" for="sx_to">To Date</label><input type="date" id="sx_to"></div>
          <div><label class="l" for="sx_status">Status</label><select id="sx_status">
            <option value="">All Statuses</option>
            <option value="Pending">Pending</option>
            <option value="Approved">Approved</option>
            <option value="Rejected">Rejected</option>
          </select></div>
          <div><label class="l" for="sx_co">Company</label><select id="sx_co">
            <option value="">All My Companies</option>
            ${myCompanies.map(co => `<option value="${co.id}">${esc(co.name)}</option>`).join('')}
          </select></div>
          <div><label class="l" for="sx_q">Search Ticket / Remarks / Customer</label><input id="sx_q" placeholder="Keywords or Ticket #"></div>
          <div><label class="l" for="sx_pgsize">Records Per Page</label><select id="sx_pgsize">
            <option value="25">25</option><option value="50">50</option><option value="100">100</option>
          </select></div>
        </div>
        <div class="row" style="gap:8px;flex-wrap:wrap;margin-bottom:4px">
          <button type="button" class="btn sm pri" id="sx_export_btn">📥 Export</button>
          <button type="button" class="btn sm" id="sx_clear_btn">✕ Clear Filters</button>
          <span class="mu small" style="align-self:center">Matching Records: <b id="sde_exp_count">Loading…</b></span>
        </div>
      </div>
      <div class="nu card" id="sde_exp_preview_card">
        <div class="row" style="margin-bottom:10px">
          <h3 style="margin:0;font-size:1rem">Preview</h3>
          <span class="mu small" id="sde_exp_pager_label"></span>
        </div>
        <div id="sde_exp_preview" style="overflow-x:auto"></div>
        <div class="row" style="margin-top:12px;gap:8px" id="sde_exp_pager"></div>
      </div>`;

    const getSxFilter = () => ({
      from: $('#sx_from')?.value || '',
      to: $('#sx_to')?.value || '',
      status: $('#sx_status')?.value || '',
      company: $('#sx_co')?.value || '',
      q: $('#sx_q')?.value.trim() || ''
    });

    const renderPreview = () => {
      const preview = $('#sde_exp_preview');
      if (!preview) return;
      if (!sdeExpRows.length) {
        preview.innerHTML = `<p class="mu" style="padding:16px 0">No records found matching the selected filters.</p>`;
        if ($('#sde_exp_pager')) $('#sde_exp_pager').innerHTML = '';
        if ($('#sde_exp_pager_label')) $('#sde_exp_pager_label').textContent = '';
        return;
      }
      const heads = ['S.No', 'Ticket Number', 'Company Name', 'Customer Name', 'Created Date', 'Submitted Date', 'Remarks', 'Status', 'SDE Response'];
      const offset = sdeExpPage * sdeExpSize;
      const bodyHtml = sdeExpRows.map((x, i) => `<tr>
        <td>${offset + i + 1}</td>
        <td>${esc(x.ticket_no)}</td>
        <td>${esc(x.company)}${x.account_deleted ? ' <em class="mu">(Deleted)</em>' : ''}</td>
        <td>${esc(x.customer_name || '—')}</td>
        <td>${fd(x.created_date)}</td>
        <td>${ft(x.submitted_at)}</td>
        <td style="max-width:220px;white-space:normal">${esc(x.remarks)}</td>
        <td>${badge(x)}</td>
        <td>${esc(x.response_remark || '—')}</td>
      </tr>`).join('');
      preview.innerHTML = table(heads, bodyHtml);
      const totalPages = Math.max(1, Math.ceil(sdeExpTotal / sdeExpSize));
      if ($('#sde_exp_pager_label')) $('#sde_exp_pager_label').textContent =
        `Page ${sdeExpPage + 1} of ${totalPages} · ${sdeExpTotal} records`;
      if ($('#sde_exp_pager')) $('#sde_exp_pager').innerHTML = `
        <button class="btn sm" id="sx_prev" ${sdeExpPage > 0 ? '' : 'disabled'}>Previous</button>
        <button class="btn sm" id="sx_next" ${sdeExpPage + 1 < totalPages ? '' : 'disabled'}>Next</button>`;
      $('#sx_prev')?.addEventListener('click', () => { if (sdeExpPage > 0) { sdeExpPage--; loadSxPage(); } });
      $('#sx_next')?.addEventListener('click', () => { if (sdeExpPage + 1 < totalPages) { sdeExpPage++; loadSxPage(); } });
    };

    const loadSxPage = async () => {
      const preview = $('#sde_exp_preview');
      if (preview) preview.innerHTML = `<p class="mu" style="padding:12px 0">Loading…</p>`;
      const f = getSxFilter();
      const r = await call('api_calls', { f, p_limit: sdeExpSize, p_offset: sdeExpPage * sdeExpSize }, true);
      if (!$('#sde_exp_count')) return;
      sdeExpTotal = r?.total ?? 0;
      sdeExpRows = r?.rows ?? [];
      if ($('#sde_exp_count')) $('#sde_exp_count').textContent = sdeExpTotal + ' records';
      renderPreview();
    };

    const resetAndLoad = () => { sdeExpPage = 0; loadSxPage(); };

    ['sx_from', 'sx_to', 'sx_status', 'sx_co', 'sx_q'].forEach(id => {
      const el = $('#' + id);
      if (el) {
        el.oninput = debounce(resetAndLoad, 350);
        el.onchange = resetAndLoad;
      }
    });

    $('#sx_pgsize')?.addEventListener('change', e => {
      sdeExpSize = +e.target.value; sdeExpPage = 0; loadSxPage();
    });

    $('#sx_clear_btn')?.addEventListener('click', () => {
      ['sx_from', 'sx_to', 'sx_q'].forEach(id => { if ($('#' + id)) $('#' + id).value = ''; });
      ['sx_status', 'sx_co'].forEach(id => { if ($('#' + id)) $('#' + id).value = ''; });
      resetAndLoad();
    });

    $('#sx_export_btn')?.addEventListener('click', () => {
      const overlay = document.createElement('div');
      overlay.className = 'ov';
      overlay.innerHTML = `<div class="nu card md" role="dialog" aria-modal="true" style="max-width:320px;text-align:center">
        <h2 style="margin-bottom:8px">Export Format</h2>
        <p class="mu small" style="margin-bottom:20px">Download <b>${sdeExpTotal}</b> matching records.</p>
        <div style="display:flex;gap:12px;justify-content:center;flex-wrap:wrap">
          <button class="btn pri" id="sx_do_xlsx">📊 Excel (.xlsx)</button>
          <button class="btn" id="sx_do_csv">📄 CSV (.csv)</button>
          <button class="btn" id="sx_do_cancel">Cancel</button>
        </div>
      </div>`;
      document.body.append(overlay);
      overlay.querySelector('#sx_do_xlsx').onclick = () => { overlay.remove(); doSdeExport('xlsx'); };
      overlay.querySelector('#sx_do_csv').onclick  = () => { overlay.remove(); doSdeExport('csv');  };
      overlay.querySelector('#sx_do_cancel').onclick = () => overlay.remove();
      overlay.addEventListener('click', e => { if (e.target === overlay) overlay.remove(); });
    });

    loadSxPage();
  },
  async sde_companies() {
    if (me.role !== 'sde') return;
    const mineIds = new Set(O.mine || []);
    const myCompanies = (O.companies || []).filter(c => mineIds.has(c.id));
    const allLcodes = O.lcodes || [];

    const lcodesByCompany = new Map();
    allLcodes.forEach(l => {
      if (!lcodesByCompany.has(l.company_id)) lcodesByCompany.set(l.company_id, []);
      lcodesByCompany.get(l.company_id).push(l);
    });

    $('#main').innerHTML = `
      <div class="nu card">
        <div class="row">
          <h2>My Selected Companies & Assigned L-Codes</h2>
          <div class="acts">
            <span class="chip">${myCompanies.length} of ${O.companies.length} Companies Selected</span>
            <button type="button" class="btn sm pri" data-act="open_select_companies">⚙️ Select / Modify Companies</button>
          </div>
        </div>
        <p class="mu small" style="margin-top:-6px">Companies you monitor and handle cancel calls for. Click "Select / Modify Companies" to change your selection.</p>
        <div class="row" style="margin:16px 0 14px 0">
          <input id="sde_co_q" placeholder="Filter selected companies or L-Codes…" style="max-width:320px">
        </div>
        <div id="sde_companies_list"></div>
      </div>
    `;

    const drawCompanyCards = () => {
      const q = ($('#sde_co_q')?.value || '').toLowerCase().trim();
      const filtered = myCompanies.filter(co => {
        if (!q) return true;
        if (co.name.toLowerCase().includes(q)) return true;
        const lcs = lcodesByCompany.get(co.id) || [];
        return lcs.some(l => l.lcode.toLowerCase().includes(q));
      });

      if (!filtered.length) {
        $('#sde_companies_list').innerHTML = myCompanies.length
          ? empty('No matching companies or L-Codes found.')
          : empty('You have not selected any companies yet. Click "Select / Modify Companies" to choose companies.');
        return;
      }

      const rowsHtml = filtered.map(co => {
        const lcs = lcodesByCompany.get(co.id) || [];
        const lcsList = lcs.length
          ? lcs.map(l => `<span class="chip" style="margin:2px 4px 2px 0;display:inline-block"><b>${esc(l.lcode)}</b>${l.active ? '' : ' <em class="mu">(inactive)</em>'}</span>`).join(' ')
          : '<span class="mu">No L-Codes registered yet</span>';

        return `<tr>
          <td style="vertical-align:top"><b>${esc(co.name)}</b></td>
          <td style="vertical-align:top">${lcsList}</td>
          <td style="vertical-align:top"><b>${lcs.length}</b></td>
        </tr>`;
      }).join('');

      $('#sde_companies_list').innerHTML = table(['Company Name', 'Associated L-Codes', 'L-Codes Count'], rowsHtml);
    };
    drawCompanyCards();

    if ($('#sde_co_q')) $('#sde_co_q').oninput = drawCompanyCards;
  },
  async sde_profile() {
    if (me.role !== 'sde') return;
    const mineIds = new Set(O.mine || []);
    const myCompanies = (O.companies || []).filter(c => mineIds.has(c.id));

    $('#main').innerHTML = `
      <div class="nu card" style="max-width:600px;margin-bottom:20px">
        <div class="row">
          <h2>SDE Profile</h2>
          <span class="chip">Role: Service Delivery Executive</span>
        </div>
        <form id="sde_profile_form" class="frm" style="align-items:flex-end">
          <div><label class="l" for="sde_uid">SDE ID</label><input id="sde_uid" value="${esc(me.user_id || me.name)}" readonly></div>
          <div><label class="l" for="sde_name">Full Name</label><input id="sde_name" value="${esc(me.full_name || (me.name !== me.user_id ? me.name : ''))}" placeholder="Enter your full name" maxlength="60"></div>
          <div><label class="l">Selected Companies</label><input value="${myCompanies.length} companies selected" readonly></div>
          <div><button class="btn pri" style="margin-bottom:0">Save Name</button></div>
        </form>
      </div>

      <form class="nu card" id="pwform" style="max-width:600px">
        <div class="row">
          <h2>Change Password</h2>
          <span class="chip">Security</span>
        </div>
        <p class="mu small" style="margin-bottom:14px">Enter your current password OR the Registration Secret Key to set a new password.</p>
        <div style="margin-bottom:14px">
          <label class="l" for="old">Current password or Secret Key</label>
          <input id="old" type="password" required autocomplete="current-password" placeholder="Enter current password or Secret Key">
        </div>
        <div style="margin-bottom:14px">
          <label class="l" for="new">New password (6+ characters)</label>
          <input id="new" type="password" required autocomplete="new-password" placeholder="At least 6 characters">
        </div>
        <div style="margin-bottom:18px">
          <label class="l" for="new2">Confirm new password</label>
          <input id="new2" type="password" required autocomplete="new-password" placeholder="Re-enter new password">
        </div>
        <button class="btn pri">Update Password</button>
      </form>
    `;
  },
  async companies() {
    $('#main').innerHTML = `<div class="nu card"><div class="row"><h2>Select Companies</h2><span class="chip" id="cnt"></span></div><input id="cq" placeholder="Search company…" aria-label="Search company"><div id="list"></div></div>`;
    drawCompanies();
    if ($('#cq')) $('#cq').oninput = drawCompanies;
  },
  async password() {
    if (me.role === 'sde') {
      await VIEWS.sde_profile();
      return;
    }
    $('#main').innerHTML = `<form class="nu card" id="pwform" style="max-width:480px"><h2>Change Password</h2>
      <p class="mu small" style="margin-bottom:14px">Enter your current password OR the Secret Key.</p>
      ${[['old', 'Current password or Secret Key', 'current-password'], ['new', 'New password (6+ characters)', 'new-password'], ['new2', 'Confirm new password', 'new-password']].map(([i, l, a]) => `<label class="l" for="${i}">${l}</label><input id="${i}" type="password" required autocomplete="${a}" style="margin-bottom:14px">`).join('')}
      <button class="btn pri">Update Password</button></form>`;
  },
  async manage() {
    if (me.role !== 'admin') return;
    if (adminTab !== 'staff' && adminTab !== 'announce' && adminTab !== 'system') adminTab = 'staff';

    const subTabs = [
      ['staff', `👥 Staff Accounts (${O.staff.length})`],
      ['announce', `📢 Broadcast`],
      ['system', `⚙️ Storage & System`]
    ];

    let contentHtml = '';

    if (adminTab === 'staff') {
      const q = adminStaffQ.toLowerCase();
      const filteredStaff = (O.staff || []).filter(s => {
        if (adminStaffRole && s.role !== adminStaffRole) return false;
        if (adminStaffStatus === 'active' && !s.active) return false;
        if (adminStaffStatus === 'inactive' && s.active) return false;
        if (q && !((s.name || '').toLowerCase().includes(q) || s.user_id.toLowerCase().includes(q))) return false;
        return true;
      });

      contentHtml = `
        <div class="nu card">
          <div class="row">
            <h2>Staff Accounts (SDE, BM, Super Admin)</h2>
            <div class="acts">
              <span class="chip">${filteredStaff.length} of ${O.staff.length} Accounts</span>
              <button type="button" class="btn sm pri" data-act="open_add_staff">+ Create Staff Account</button>
            </div>
          </div>
          <div class="row" style="margin:12px 0 14px 0;background:var(--card-bg,#f4f7fb);padding:10px 14px;border-radius:10px;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:8px">
            <div>
              <b>🔑 Registration Secret Key:</b> <code style="font-size:0.95rem;background:rgba(0,0,0,0.06);padding:2px 8px;border-radius:6px;font-weight:700">${esc(O.staff_secret || 'BLUESTAR2026')}</code>
              <span class="mu small" style="margin-left:8px">(Share this with new SDE/BM users to register)</span>
            </div>
            <button type="button" class="btn sm" data-act="edit_staff_secret">✏️ Change Secret Key</button>
          </div>
          <div class="row" style="margin-bottom:14px;gap:10px">
            <input id="adm_st_q" value="${esc(adminStaffQ)}" placeholder="Search by name or ID…" style="max-width:260px">
            <select id="adm_st_role" style="max-width:180px">
              <option value="">All Roles</option>
              <option value="sde" ${adminStaffRole === 'sde' ? 'selected' : ''}>SDE Only</option>
              <option value="bm" ${adminStaffRole === 'bm' ? 'selected' : ''}>BM Only</option>
              <option value="admin" ${adminStaffRole === 'admin' ? 'selected' : ''}>Super Admin Only</option>
            </select>
            <select id="adm_st_status" style="max-width:200px">
              <option value="">All Statuses</option>
              <option value="active" ${adminStaffStatus === 'active' ? 'selected' : ''}>Active Only</option>
              <option value="inactive" ${adminStaffStatus === 'inactive' ? 'selected' : ''}>Inactive Only</option>
            </select>
          </div>
          <div class="tw">
            <table>
              <thead>
                <tr>
                  <th>Full Name</th>
                  <th>Login ID</th>
                  <th>Role</th>
                  <th>Assigned Companies</th>
                  <th>Status</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                ${filteredStaff.length ? filteredStaff.map(s => {
        const statusBadge = s.active ? '<span class="bd Approved">Active</span>' : '<span class="bd Rejected">Inactive</span>';
        const roleBadge = `<span class="chip">${RN[s.role] || s.role}</span>`;
        const assigned = s.role === 'sde' ? `${s.companies_count || 0} companies` : '<span class="mu">—</span>';
        const actions = `
                    <div class="acts">
                      <button class="btn sm ${s.active ? 'ok' : 'no'}" data-act="staff_active" data-id="${s.id}" ${s.id === me.id ? 'disabled title="Cannot disable yourself"' : ''}>${s.active ? 'Active' : 'Inactive'}</button>
                      ${btn('open_edit_staff', 'Edit', s.id)}
                      ${btn('staff_reset', 'Reset Password', s.id)}
                      ${s.id !== me.id ? btn('staff_delete', 'Delete', s.id, 'no') : ''}
                    </div>`;
        return `<tr>
                    <td><b>${esc(s.name || '—')}</b></td>
                    <td>${esc(s.user_id)}</td>
                    <td>${roleBadge}</td>
                    <td>${assigned}</td>
                    <td>${statusBadge}</td>
                    <td>${actions}</td>
                  </tr>`;
      }).join('') : `<tr><td colspan="6" class="mu" style="text-align:center;padding:24px">No staff accounts match your filters.</td></tr>`}
              </tbody>
            </table>
          </div>
        </div>`;
    } else if (adminTab === 'announce') {
      contentHtml = `
        <div class="nu card" style="max-width:700px">
          <h2>Send Announcement Broadcast</h2>
          <p class="mu small">Broadcast an instant alert to users. Notifications appear immediately in the notification bell and on devices with desktop alerts enabled.</p>
          <form data-form="announce" style="margin-top:16px">
            <div style="margin-bottom:14px">
              <label class="l">Target Audience</label>
              <div class="acts" style="gap:16px">
                <label class="ck plain" style="margin:0"><input type="radio" name="target" value="all" checked> Everyone (All ESAs and Staff)</label>
                <label class="ck plain" style="margin:0"><input type="radio" name="target" value="staff"> Staff Only (SDEs, BMs, Admins)</label>
                <label class="ck plain" style="margin:0"><input type="radio" name="target" value="admin"> Super Admins Only</label>
              </div>
            </div>
            <div style="margin-bottom:14px">
              <label class="l" for="ann_msg">Announcement Message (max 300 characters)</label>
              <textarea id="ann_msg" name="value" rows="3" required maxlength="300" placeholder="Type your broadcast message here…"></textarea>
              <div style="display:flex;justify-content:flex-end;margin-top:4px"><span id="ann_chars" class="mu small">300 characters remaining</span></div>
            </div>
            <button class="btn pri">📢 Send Broadcast Announcement</button>
          </form>
        </div>`;
    } else if (adminTab === 'system') {
      contentHtml = `
        <div class="nu card">
          <div class="row">
            <h2>System Health & Database Metrics</h2>
            <button type="button" class="btn sm" data-act="adm_refresh_storage">🔄 Refresh Stats</button>
          </div>
          <div class="grid" id="adm_storage_grid" style="margin-bottom:20px">
            <div class="nu stat"><b>…</b>Database Size</div>
            <div class="nu stat"><b>…</b>Total Calls</div>
            <div class="nu stat"><b>…</b>Notifications</div>
            <div class="nu stat"><b>…</b>Active Sessions</div>
          </div>
        </div>
        <div class="nu card" style="max-width:680px">
          <h2>Database Retention & Cleanup</h2>
          <p class="mu small">Cleanup permanently deletes resolved (Approved or Rejected) Cancel Calls older than your chosen period to save database storage. Active Pending calls are always preserved.</p>
          <div class="row" style="margin-top:16px;gap:12px">
            <select id="months" aria-label="Retention Period" style="max-width:240px">
              <option value="12">Older than 12 months</option>
              <option value="6">Older than 6 months</option>
              <option value="3">Older than 3 months</option>
            </select>
            ${btn('cleanup', '🗑️ Delete Old Resolved Records', '', 'no')}
          </div>
        </div>`;
    }

    $('#main').innerHTML = `
      <div class="nu card" style="padding:16px 22px;margin-bottom:18px">
        <div class="row" style="margin:0">
          <h2>Super Admin Center</h2>
          <span class="chip">System Administration</span>
        </div>
      </div>
      <div class="tabs" style="margin-bottom:18px">
        ${subTabs.map(([k, label]) => `<button type="button" class="btn ${adminTab === k ? 'on' : ''}" data-act="adm_tab" data-id="${k}">${label}</button>`).join('')}
      </div>
      <div id="adm_view">${contentHtml}</div>
    `;

    if (adminTab === 'staff') {
      if ($('#adm_st_q')) $('#adm_st_q').oninput = e => { adminStaffQ = e.target.value.trim(); VIEWS.manage(); };
      if ($('#adm_st_role')) $('#adm_st_role').onchange = e => { adminStaffRole = e.target.value; VIEWS.manage(); };
      if ($('#adm_st_status')) $('#adm_st_status').onchange = e => { adminStaffStatus = e.target.value; VIEWS.manage(); };
    } else if (adminTab === 'announce') {
      if ($('#ann_msg')) $('#ann_msg').oninput = e => {
        const rem = 300 - e.target.value.length;
        if ($('#ann_chars')) $('#ann_chars').textContent = rem + ' characters remaining';
      };
    } else if (adminTab === 'system') {
      loadStorageStats();
    }
  }
};

async function loadStorageStats() {
  const s = await admin('storage');
  if (s && $('#adm_storage_grid')) {
    const mb = typeof s.db_bytes === 'number' ? (s.db_bytes / 1048576).toFixed(1) : (s.db_bytes ? (Number(s.db_bytes) / 1048576).toFixed(1) : '—');
    $('#adm_storage_grid').innerHTML = `
      <div class="nu stat"><b>${mb} <small style="font-size:1rem">MB</small></b>Database Size</div>
      <div class="nu stat"><b>${s.calls ?? '—'}</b>Total Calls</div>
      <div class="nu stat"><b>${s.notes ?? '—'}</b>Notifications</div>
      <div class="nu stat"><b>${s.sessions ?? '—'}</b>Active Sessions</div>
    `;
  }
}

async function drawTrend() {
  const r = await call('api_report', { f: F });
  if (!r || !$('#trend')) return;
  const max = Math.max(1, ...r.trend.map(x => x.n));
  $('#trend').innerHTML = r.trend.map(x => `<div title="${fd(x.d)}: ${x.n}">${x.n || ''}<i style="height:${x.n / max * 70}%"></i><small>${x.d.slice(8)}/${x.d.slice(5, 7)}</small></div>`).join('');
}

function drawCompanies() {
  const q = $('#cq').value.toLowerCase();
  $('#cnt').textContent = O.mine.length + ' selected';
  $('#list').innerHTML = O.companies.filter(c => c.name.toLowerCase().includes(q)).map(c => `<label class="ck"><input type="checkbox" data-co="${c.id}" ${O.mine.includes(c.id) ? 'checked' : ''}><span>${esc(c.name)}</span></label>`).join('') || empty('No companies yet.');
}
function drawBulk() {
  if (!$('#bulk')) return;
  $('#bulk').innerHTML = picked.size ? `<span class="chip">${picked.size} selected</span><span>${btn('bulkApprove', 'Approve selected', '', 'ok')} ${btn('bulkReject', 'Reject selected', '', 'no')}</span>` : '';
}
async function respond(ids, approve) {
  let remark = '';
  if (approve) { if (!await ask(`Approve ${ids.length > 1 ? ids.length + ' Cancel Calls' : 'this Cancel Call'}?`)) return; }
  else if (!(remark = await ask('Reject: enter your remark', { input: true }))) return;
  const r = await call('api_respond', { p_ids: ids, p_approve: approve, p_remark: remark });
  if (!r) return;
  toast(r.done ? `${r.done} updated and ESA notified` : 'Already handled or withdrawn', !r.done);
  picked.clear();
  // SDE drilldown: after approve/reject, re-render the drilldown (or grouped if none left)
  if (tab === 'calls' && me?.role === 'sde' && $('#sde_drill_list')) {
    // find which company was being viewed — read from heading
    const heading = document.querySelector('#main .nu.card span[style*="font-weight:700"]');
    const companyName = heading ? heading.textContent.replace(/^🏢\s*/, '').trim() : null;
    if (companyName) await VIEWS._sdeCallsDrilldown(companyName);
    else await VIEWS._sdeCallsGrouped();
  } else {
    load();
  }
}

/* ---------- notifications ---------- */
const unread = () => notes.filter(n => n.unread).length;
function drawBell() {
  const b = $('#bell');
  if (b) b.innerHTML = '🔔 Alerts' + (unread() ? `<em>${unread()}</em>` : '');
}
async function fetchNotes() {
  const r = await call('api_notes', {}, true);
  if (!Array.isArray(r)) return;
  notes = r;
  const fresh = lastNote === null ? [] : r.filter(n => n.id > lastNote);
  lastNote = Math.max(r[0]?.id || 0, lastNote || 0);
  drawBell();
  if (!fresh.length) return;
  fresh.slice(0, 3).forEach(n => {
    toast(n.msg);
    // when push is on, the service worker shows the system notification instead
    try { if (!pushOn && document.hidden && Notification.permission === 'granted') new Notification('Cancel Call Management', { body: n.msg, icon: 'icon.svg', tag: 'cc-' + n.id }); } catch { /* not supported on this device */ }
  });
  beep();
}

/* Refresh only lists, so typing in a form is never lost */
async function refreshCalls() {
  if (tab === 'records') await Promise.all([load(), drawTrend()]);
  // SDE grouped card view: re-render company cards on realtime ping
  else if (tab === 'calls' && me?.role === 'sde' && $('#sde_drill_list') === null) {
    await VIEWS._sdeCallsGrouped();
  }
  else await load();
}

/* Many pings close together become one refresh, and refreshes never overlap */
const want = { notes: false, calls: false };
let queued = null, running = false;
function queue(...what) {
  what.forEach(k => want[k] = true);
  if (!queued && !running) queued = setTimeout(runQueue, 250);
}
async function runQueue() {
  queued = null; running = true;
  const { notes: n, calls: c } = want;
  want.notes = want.calls = false;
  try {
    if (n) await fetchNotes();
    if (c) await refreshCalls();
  } finally {
    running = false;
    if (want.notes || want.calls) queue();
  }
}

/* ---------- Supabase Realtime (WebSocket) ---------- */
let realtime = null;
const joined = new Set();
const isLive = () => !!realtime && joined.size === me.topics.length;
const loadScript = src => new Promise(done => {
  const s = document.createElement('script');
  s.src = src; s.onload = s.onerror = done;
  document.head.append(s);
});
async function connectRealtime() {
  if (realtime || !me.topics) return;
  if (!window.supabase) await loadScript('https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.45.4/dist/umd/supabase.min.js');
  if (!window.supabase || realtime) return; // the 20s fallback keeps working
  realtime = window.supabase.createClient(CONFIG.SUPABASE_URL, CONFIG.SUPABASE_KEY, { auth: { persistSession: false, autoRefreshToken: false } });
  // Pings carry no data. Data is always fetched through the signed-in functions.
  me.topics.forEach(topic => realtime.channel(topic)
    .on('broadcast', { event: 'note' }, () => queue('notes'))
    .on('broadcast', { event: 'calls' }, () => queue('calls'))
    .subscribe(status => {
      // the library reconnects by itself; on every (re)join, catch up on anything missed
      if (status === 'SUBSCRIBED') { joined.add(topic); queue('notes', 'calls'); }
      else joined.delete(topic);
    }));
}

/* ---------- Web Push (works with the tab closed) ---------- */
let pushOn = false;
const pushSupported = () => location.protocol.startsWith('http') && 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
async function enablePush(ask) {
  if (!pushSupported() || !me.vapid) return false;
  try {
    if (ask && await Notification.requestPermission() !== 'granted') return false;
    if (Notification.permission !== 'granted') return false;
    const reg = await navigator.serviceWorker.register('sw.js');
    await navigator.serviceWorker.ready;
    const key = Uint8Array.from(atob(me.vapid.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));
    const sub = await reg.pushManager.getSubscription() || await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key });
    pushOn = !!await call('api_push', { p_sub: sub.toJSON(), p_on: true }, true);
  } catch { pushOn = false; }
  return pushOn;
}
async function disablePush() {
  try {
    const sub = await (await navigator.serviceWorker?.getRegistration())?.pushManager.getSubscription();
    if (sub) { await call('api_push', { p_sub: sub.toJSON(), p_on: false }, true); await sub.unsubscribe(); }
  } catch { /* nothing to remove */ }
}

function beep() {
  try {
    const c = new AudioContext(), o = c.createOscillator(), g = c.createGain();
    o.frequency.value = 880; g.gain.value = 0.05; o.connect(g).connect(c.destination);
    o.start(); o.stop(c.currentTime + 0.15); o.onended = () => c.close();
  } catch { /* sound blocked */ }
}
function showNotes() {
  const canAsk = 'Notification' in window && Notification.permission !== 'denied' && (Notification.permission === 'default' || (me.vapid && pushSupported() && !pushOn));
  modal(`<h2>Notifications</h2>${canAsk ? btn('allow', 'Turn on desktop alerts') : ''}${notes.length ? notes.map(n => `<div class="note ${n.unread ? 'new' : ''}">${esc(n.msg)}<div class="mu small">${ft(n.at)}</div></div>`).join('') : empty('No notifications yet.')}`);
  if (unread()) call('api_notes_seen', { p_id: notes[0].id }, true);
  notes.forEach(n => n.unread = false);
  drawBell();
}

/* ---------- admin actions ---------- */
function refreshAdminView() {
  if (tab === 'manage') VIEWS.manage();
  else if (tab === 'dir') VIEWS.dir();
}

async function manage(action, d, done = 'Saved') {
  const r = await admin(action, d);
  if (!r) return false;
  document.querySelectorAll('.ov').forEach(el => el.remove());
  toast(action === 'cleanup' ? r.deleted + ' old records deleted' : done);
  O = await call('api_options') || O;
  refreshAdminView();
  return true;
}

/* ---------- events ---------- */
const ACTIONS = {
  tab: id => go(id),
  logout: async () => { await disablePush(); await call('api_logout', {}, true); store.clear(); location.href = me.role === 'esa' ? 'index.html' : 'staff.html'; },
  close: (id, el) => el.closest('.ov').remove(),
  notes: showNotes,
  allow: async (id, el) => {
    el.remove();
    if (me.vapid && pushSupported()) toast(await enablePush(true) ? 'Alerts are on, even when this tab is closed' : 'Could not turn on push alerts', !pushOn);
    else await Notification.requestPermission();
  },
  status: id => { F.status = id; page = 0; load(); },
  esa_status: id => {
    F.status = id; page = 0;
    VIEWS.mycalls();
  },
  esa_day: id => {
    function isoToday2() { return new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' }); }
    function isoYesterday2() { const d = new Date(isoToday2()); d.setDate(d.getDate() - 1); return d.toISOString().slice(0, 10); }
    function isoMonthStart2() { const d = new Date(isoToday2()); return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-01`; }
    if (!id) { F.from = ''; F.to = ''; F._dayFilter = ''; }
    else if (id === 'today') { F.from = isoToday2(); F.to = isoToday2(); F._dayFilter = 'today'; }
    else if (id === 'yesterday') { const y = isoYesterday2(); F.from = y; F.to = y; F._dayFilter = 'yesterday'; }
    else if (id === 'thismonth') { F.from = isoMonthStart2(); F.to = isoToday2(); F._dayFilter = 'thismonth'; }
    page = 0;
    VIEWS.mycalls();
  },
  page: id => { page = +id; picked.clear(); load(); },
  reset: () => go(tab),
  detail,
  export: exportData,
  bulk_import: openBulkImport,
  esa_export: openEsaExport,
  sample_template: downloadSampleTemplate,
  sde_exp_xlsx: () => doSdeExport('xlsx'),
  sde_exp_csv: () => doSdeExport('csv'),
  sde_co_drilldown: id => { VIEWS._sdeCallsDrilldown(id); },
  sde_co_back: () => { VIEWS._sdeCallsGrouped(); },
  dir_tab: id => { dirTab = id; VIEWS.dir(); },
  open_select_companies: () => {
    modal(`
      <h2>Select Companies</h2>
      <p class="mu small">Check the companies you want to monitor and manage cancel calls for.</p>
      <div class="row" style="margin:12px 0"><input id="cq" placeholder="Search company…" aria-label="Search company" style="width:100%"></div>
      <div id="cnt" class="chip" style="margin-bottom:12px"></div>
      <div id="list" style="max-height:360px;overflow-y:auto"></div>
      <div class="row" style="justify-content:flex-end;margin-top:16px">
        <button type="button" class="btn pri" onclick="document.querySelectorAll('.ov').forEach(el=>el.remove());if(tab==='sde_companies')VIEWS.sde_companies();">Done</button>
      </div>
    `);
    drawCompanies();
    if ($('#cq')) $('#cq').oninput = drawCompanies;
  },
  adm_tab: id => { adminTab = id; VIEWS.manage(); },
  adm_filter_pending: () => { adminStaffStatus = 'pending'; adminTab = 'staff'; VIEWS.manage(); },
  adm_lc_prev: () => { if (adminLcPage > 0) { adminLcPage--; VIEWS.manage(); } },
  adm_lc_next: () => { adminLcPage++; VIEWS.manage(); },
  adm_refresh_storage: () => loadStorageStats(),
  open_add_staff: () => {
    modal(`<h2>Create Staff Account</h2>
      <form class="frm" data-form="staff_add">
        <div><label class="l" for="st_name">Full Name</label><input id="st_name" name="name" placeholder="e.g. Rahul Sharma" maxlength="60"></div>
        <div><label class="l" for="st_id">Login ID *</label><input id="st_id" name="value" placeholder="e.g. sde_rahul" required maxlength="40"></div>
        <div><label class="l" for="st_pass">Password *</label><input id="st_pass" name="pass" type="password" placeholder="6+ characters" required minlength="6" autocomplete="new-password"></div>
        <div><label class="l" for="st_role">Role *</label><select id="st_role" name="role">
          <option value="sde">SDE (Service Delivery Executive)</option>
          <option value="bm">BM (Branch Manager)</option>
          <option value="admin">Super Admin</option>
        </select></div>
        <div class="full row" style="margin-top:16px;justify-content:flex-end;gap:10px">
          <button type="button" class="btn" data-act="close">Cancel</button>
          <button class="btn pri">Create Account</button>
        </div>
      </form>`);
  },
  open_edit_staff: id => {
    const s = O.staff.find(x => x.id === id);
    if (!s) return;
    const isSelf = s.id === me.id;
    modal(`<h2>Edit Staff Account (${esc(s.user_id)})</h2>
      <form class="frm" data-form="staff_edit">
        <input type="hidden" name="id" value="${s.id}">
        <div><label class="l" for="ed_uid">Login ID</label><input id="ed_uid" value="${esc(s.user_id)}" readonly></div>
        <div><label class="l" for="ed_name">Full Name</label><input id="ed_name" name="name" value="${esc(s.name || '')}" placeholder="Full Name" maxlength="60"></div>
        <div><label class="l" for="ed_role">Role</label>
          <select id="ed_role" name="role" ${isSelf ? 'disabled' : ''}>
            <option value="sde" ${s.role === 'sde' ? 'selected' : ''}>SDE</option>
            <option value="bm" ${s.role === 'bm' ? 'selected' : ''}>BM</option>
            <option value="admin" ${s.role === 'admin' ? 'selected' : ''}>Super Admin</option>
          </select>
          ${isSelf ? '<input type="hidden" name="role" value="admin">' : ''}
        </div>
        <div class="full row" style="margin-top:16px;justify-content:flex-end;gap:10px">
          <button type="button" class="btn" data-act="close">Cancel</button>
          <button class="btn pri">Save Changes</button>
        </div>
      </form>`);
  },
  staff_delete: async id => {
    const s = O.staff.find(x => x.id === id);
    if (!s) return;
    const msg = `Permanently delete staff account "${s.name ? s.name + ' (' + s.user_id + ')' : s.user_id}"?`;
    if (await ask(msg, { ok: 'Delete' })) {
      manage('staff_delete', { id }, 'Staff account deleted');
    }
  },
  edit_staff_secret: async () => {
    const cur = O.staff_secret || 'BLUESTAR2026';
    const k = await ask('Set new Staff Registration Secret Key (Security Code)', { input: true, value: cur, ok: 'Update Key' });
    if (k && k.trim()) {
      const r = await admin('set_staff_secret', { value: k.trim() });
      if (!r || r.error) return;
      toast('Staff registration Secret Key updated');
      O = await call('api_options') || O;
      if (tab === 'manage') VIEWS.manage();
    }
  },
  open_map_sde: id => {
    const s = O.staff.find(x => x.id === id);
    if (!s) return;
    const assignedIds = new Set(Array.isArray(s.companies) ? s.companies.map(String) : (s.id === me.id && O.mine ? O.mine.map(String) : []));

    const getUniqueLcodes = () => {
      const seen = new Set();
      const list = [];
      (O.lcodes || []).forEach(l => {
        if (!seen.has(l.company_id)) {
          seen.add(l.company_id);
          list.push(l);
        }
      });
      return list;
    };

    const updateCount = () => {
      const uniqueLcodes = getUniqueLcodes();
      const cnt = uniqueLcodes.filter(l => assignedIds.has(String(l.company_id))).length;
      const b = $('#map_count_badge');
      if (b) b.textContent = `${cnt} of ${uniqueLcodes.length} selected`;
    };

    const renderList = (filter = '') => {
      const q = filter.toLowerCase();
      const listEl = $('#map_lc_list');
      if (!listEl) return;
      const uniqueLcodes = getUniqueLcodes();
      const filtered = uniqueLcodes.filter(l => {
        if (!q) return true;
        return l.lcode.toLowerCase().includes(q) || (l.company || '').toLowerCase().includes(q);
      });
      listEl.innerHTML = filtered.length ? filtered.map(l => {
        const isChecked = assignedIds.has(String(l.company_id));
        return `
          <label class="ck plain map-lc-row" data-cid="${l.company_id}" style="display:flex;align-items:center;justify-content:space-between;padding:12px 14px;margin:8px 0;background:var(--card-bg,#f4f7fb);border-radius:10px;cursor:pointer;border:1px solid rgba(0,0,0,0.06);gap:12px">
            <span style="display:flex;align-items:center;gap:12px;flex:1">
              <input type="checkbox" class="map-lc-chk" value="${l.company_id}" ${isChecked ? 'checked' : ''} style="width:18px;height:18px;cursor:pointer">
              <div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap">
                <b style="font-size:1.05rem;color:var(--tx)">${esc(l.company || 'Unknown Company')}</b>
                <span class="chip" style="font-size:0.8rem;font-weight:700;padding:2px 8px">${esc(l.lcode)}</span>
              </div>
            </span>
            <span class="bd ${l.active ? 'Approved' : 'Rejected'}" style="font-size:0.75rem">${l.active ? 'Active' : 'Inactive'}</span>
          </label>
        `;
      }).join('') : '<div class="mu" style="text-align:center;padding:24px">No L-Codes match your search.</div>';
      updateCount();
    };

    modal(`
      <div style="max-width:640px;width:100%">
        <h2>Map L-Codes for SDE</h2>
        <div style="margin-bottom:14px">
          <div style="font-size:1.05rem"><b>${esc(s.name ? s.name + ' (' + s.user_id + ')' : s.user_id)}</b></div>
          <p class="mu small" style="margin:4px 0 0 0">Select the L-Codes this SDE should manage. Cancel Calls submitted under selected L-Codes will appear in this SDE's dashboard.</p>
        </div>
        <div class="row" style="margin-bottom:12px;gap:8px;align-items:center">
          <input id="map_lc_filter" placeholder="Search L-Code or Company name…" style="flex:1">
          <button type="button" class="btn sm" id="btn_map_all">Select All</button>
          <button type="button" class="btn sm" id="btn_map_none">Deselect All</button>
          <span id="map_count_badge" class="chip"></span>
        </div>
        <div id="map_lc_list" style="max-height:360px;overflow-y:auto;padding-right:4px"></div>
        <div class="row" style="margin-top:20px;justify-content:flex-end;gap:10px">
          <button type="button" class="btn" data-act="close">Cancel</button>
          <button type="button" class="btn pri" id="btn_save_mapping">Save Mapping</button>
        </div>
      </div>
    `);

    renderList();

    const filterInput = $('#map_lc_filter');
    if (filterInput) filterInput.oninput = e => renderList(e.target.value.trim());

    const allBtn = $('#btn_map_all');
    if (allBtn) allBtn.onclick = () => {
      getUniqueLcodes().forEach(l => assignedIds.add(String(l.company_id)));
      document.querySelectorAll('.map-lc-chk').forEach(ck => ck.checked = true);
      updateCount();
    };

    const noneBtn = $('#btn_map_none');
    if (noneBtn) noneBtn.onclick = () => {
      assignedIds.clear();
      document.querySelectorAll('.map-lc-chk').forEach(ck => ck.checked = false);
      updateCount();
    };

    const listDiv = $('#map_lc_list');
    if (listDiv) listDiv.onchange = e => {
      if (e.target.classList.contains('map-lc-chk')) {
        const val = String(e.target.value);
        if (e.target.checked) assignedIds.add(val);
        else assignedIds.delete(val);
        updateCount();
      }
    };

    const saveBtn = $('#btn_save_mapping');
    if (saveBtn) saveBtn.onclick = async () => {
      saveBtn.disabled = true;
      saveBtn.textContent = 'Saving…';
      const selected = Array.from(assignedIds);
      const ok = await manage('sde_companies_map', { id: s.id, companies: selected }, 'L-Code mapping updated for ' + (s.name || s.user_id));
      if (ok) {
        s.companies = selected;
        s.companies_count = selected.length;
        if (s.id === me.id) O.mine = selected;
        document.querySelectorAll('.ov').forEach(el => el.remove());
        refreshAdminView();
      } else {
        saveBtn.disabled = false;
        saveBtn.textContent = 'Save Mapping';
      }
    };
  },
  open_edit_company: id => {
    const c = O.companies.find(x => x.id === id);
    if (!c) return;
    const lcs = (O.lcodes || []).filter(x => x.company_id === c.id);
    const primaryLc = lcs[0]?.lcode || c.lcode || '';
    const dupNotice = lcs.length > 1
      ? `<div class="nu card" style="padding:10px 14px;margin-bottom:14px;border-left:4px solid var(--wn)">
          <b style="color:var(--er)">⚠️ Multiple L-Codes exist for this company: ${lcs.map(x => x.lcode).join(', ')}.</b><br>
          <small class="mu">Saving will keep only the L-Code entered below and automatically remove duplicates.</small>
        </div>`
      : '';
    modal(`<h2>Edit Company & L-Code</h2>
      ${dupNotice}
      <form class="frm" data-form="company_edit">
        <input type="hidden" name="id" value="${c.id}">
        <div><label class="l" for="ed_co_name">Company Name *</label><input id="ed_co_name" name="name" value="${esc(c.name)}" required maxlength="100"></div>
        <div><label class="l" for="ed_co_lc">L-Code *</label><input id="ed_co_lc" name="lcode" value="${esc(primaryLc)}" required maxlength="30" autocapitalize="characters"></div>
        <div class="full row" style="margin-top:16px;justify-content:flex-end;gap:10px">
          <button type="button" class="btn" data-act="close">Cancel</button>
          <button class="btn pri">Save Changes</button>
        </div>
      </form>`);
  },
  open_add_lcode: () => {
    modal(`<h2>Add New L-Code (ESA Account)</h2>
      <form class="frm" data-form="lcode_add">
        <div><label class="l" for="lc_code">L-Code *</label><input id="lc_code" name="value" placeholder="e.g. L12345" required maxlength="30" autocapitalize="characters"></div>
        <div><label class="l" for="lc_co">Company *</label><select id="lc_co" name="company" required>
          ${options(O.companies, x => x.id, '', x => x.name)}
        </select></div>
        <div class="full row" style="margin-top:16px;justify-content:flex-end;gap:10px">
          <button type="button" class="btn" data-act="close">Cancel</button>
          <button class="btn pri">Add L-Code</button>
        </div>
      </form>`);
  },
  open_edit_lcode: id => {
    const l = O.lcodes.find(x => x.id === id);
    if (!l) return;
    modal(`<h2>Edit L-Code (${esc(l.lcode)})</h2>
      <form class="frm" data-form="lcode_edit">
        <input type="hidden" name="id" value="${l.id}">
        <div><label class="l" for="ed_lc_code">L-Code *</label><input id="ed_lc_code" name="lcode" value="${esc(l.lcode)}" required maxlength="30" autocapitalize="characters"></div>
        <div><label class="l" for="ed_lc_co">Company *</label><select id="ed_lc_co" name="company" required>
          ${options(O.companies, x => x.id, l.company_id, x => x.name)}
        </select></div>
        <div class="full row" style="margin-top:16px;justify-content:flex-end;gap:10px">
          <button type="button" class="btn" data-act="close">Cancel</button>
          <button class="btn pri">Save Changes</button>
        </div>
      </form>`);
  },
  lcode_delete: async id => {
    const l = O.lcodes.find(x => x.id === id);
    if (!l) return;
    if (await ask(`Delete L-Code "${l.lcode}"?\n\nNOTE: Historical Cancel Calls will NOT be deleted. They will remain saved and labeled as "(Deleted Account)" in reports and exports.`, { ok: 'Delete' })) {
      manage('lcode_delete', { id }, 'L-Code deleted (historical calls preserved)');
    }
  },
  withdraw: async id => {
    if (await ask('Withdraw this Cancel Call? It will be removed.') && await call('api_esa_action', { p_id: id, p_action: 'withdraw' })) { toast('Call withdrawn'); load(); }
  },
  resubmit: async id => {
    const m = await ask('Resubmit with new remarks', { input: true, value: rows.find(x => x.id === id)?.remarks, ok: 'Resubmit' });
    if (m && await call('api_esa_action', { p_id: id, p_action: 'resubmit', p_remarks: m })) { toast('Call resubmitted'); load(); }
  },
  approve: id => respond([id], true),
  reject: id => respond([id], false),
  bulkApprove: () => respond([...picked], true),
  bulkReject: () => respond([...picked], false),
  staff_active: id => { const s = O.staff.find(x => x.id === id); manage('staff_active', { id, value: String(!s.active) }, 'Account updated'); },
  staff_reset: async id => {
    const p = await ask('New password for ' + O.staff.find(x => x.id === id).user_id, { input: true, type: 'password' });
    if (p) manage('staff_reset', { id, value: p }, 'Password reset');
  },
  company_rename: async id => {
    const n = await ask('Rename company', { input: true, value: O.companies.find(x => x.id === id).name });
    if (n) manage('company_rename', { id, value: n }, 'Company renamed');
  },
  company_delete: async id => {
    const c = O.companies.find(x => x.id === id);
    if (!c) return;
    const l = (O.lcodes || []).find(x => x.company_id === c.id);
    const label = `${c.name}${l ? ' (' + l.lcode + ')' : ''}`;
    if (!await ask(`Delete company "${label}" and its associated L-Code?\n\nNOTE: Historical Cancel Calls will NOT be deleted. They will remain saved and labeled as "(Deleted Account)" in reports and exports.`, { ok: 'Delete' })) return;

    // Try deleting company
    let res = await admin('company_delete', { id });

    // If older backend requires moving/deleting L-Codes first, delete the L-Codes and retry
    if (res?.error && (res.error.includes('L-Code') || res.error.includes('lcode'))) {
      const lcodes = (O.lcodes || []).filter(x => x.company_id === id);
      for (const lc of lcodes) {
        const delLc = await admin('lcode_delete', { id: lc.id });
        if (delLc?.error) {
          toast(delLc.error, true);
          return;
        }
      }
      res = await admin('company_delete', { id });
    }

    if (res?.error) {
      toast(res.error, true);
      return;
    }

    document.querySelectorAll('.ov').forEach(el => el.remove());
    toast('Company & L-Code deleted (historical calls preserved)');
    O = await call('api_options') || O;
    if (tab === 'manage') VIEWS.manage();
  },
  lcode_active: id => manage('lcode_active', { id, value: String(!O.lcodes.find(x => x.id === id).active) }, 'L-Code updated'),
  cleanup: async () => {
    const months = $('#months').value;
    if (await ask(`Permanently delete resolved calls older than ${months} months?`, { ok: 'Delete' })) manage('cleanup', { value: months });
  }
};

document.addEventListener('click', e => {
  const el = e.target.closest('[data-act]');
  if (el) ACTIONS[el.dataset.act]?.(el.dataset.id, el);
});
document.addEventListener('keydown', e => {
  if (e.key === 'Escape') document.querySelector('.ov #no, .ov [data-act=close]')?.click();
  if (e.key === 'Enter' && e.target.matches('tr[data-act]')) e.target.click();
});

let typing;
document.addEventListener('input', e => {
  const id = e.target.id;
  if (id === 'tk') {
    if (!$('#cd')?.dataset.manual) {
      $('#cd').value = extractDate(e.target.value.trim().toUpperCase(), '');
    }
  }
  if (id === 'cd') {
    if (e.target.value.trim()) e.target.dataset.manual = 'true';
    else delete e.target.dataset.manual;
  }
  if (id === 'cq') drawCompanies();
  if (id === 'search') { clearTimeout(typing); typing = setTimeout(() => { F.q = e.target.value.trim(); page = 0; load(); }, 300); }
});

document.addEventListener('change', async e => {
  const el = e.target;
  if (el.dataset.pick) { el.checked ? picked.add(el.dataset.pick) : picked.delete(el.dataset.pick); drawBulk(); }
  if (el.dataset.map && !await manage('lcode_map', { id: el.dataset.map, value: el.value }, 'Mapping updated')) VIEWS.manage();
  if (el.dataset.co) {
    const id = el.dataset.co, on = el.checked;
    if (await call('api_sde_company', { p_company: id, p_on: on })) O.mine = on ? [...O.mine, id] : O.mine.filter(x => x !== id);
    drawCompanies();
    queue('notes');
  }
});

document.addEventListener('submit', async e => {
  e.preventDefault();
  const form = e.target, button = form.querySelector('button:not([type=button])');
  if (button.disabled) return;
  button.disabled = true;
  try {
    if (form.id === 'newcall') {
      const ticket = $('#tk').value.trim().toUpperCase();
      const customer = $('#cn').value.trim();
      const dateStr = extractDate(ticket, $('#cd').value.trim());
      if (!dateStr) return toast('No date found. Please check Ticket Number or enter Created Date (DD/MM/YYYY)', true);
      const isoDate = toIsoDate(dateStr);
      if (!isoDate) return toast('Invalid date format. Use DD/MM/YYYY', true);
      const payload = { p_ticket: ticket, p_date: isoDate, p_remarks: $('#rm').value };
      if (customer) payload.p_customer = customer;
      let ok = await call('api_submit', payload);
      if (ok) {
        toast('Cancel Call submitted successfully');
        form.reset(); $('#cd').value = ''; delete $('#cd')?.dataset.manual;
        await go('mycalls');
      }
    } else if (form.id === 'filters') {
      readFilters(); page = 0; path = [];
      await Promise.all([load(), drawTrend()]);
    } else if (form.id === 'profile') {
      const v = id => $('#p_' + id).value;
      const ok = await call('api_esa_profile', { p_lcode: v('lcode'), p_company: v('company') });
      if (ok) {
        me = await call('api_me') || me;
        shell(); await VIEWS.profile();
        toast('Profile saved');
      }
    } else if (form.id === 'sde_profile_form') {
      const name = $('#sde_name').value.trim();
      let ok = await call('api_sde_profile', { p_name: name });
      if (ok) {
        me.full_name = name;
        me.name = name || me.user_id;
        shell();
        await VIEWS.sde_profile();
        toast('Profile updated');
      }
    } else if (form.id === 'pwform') {
      if ($('#new').value !== $('#new2').value) return toast('New passwords do not match', true);
      if (await call('api_password', { p_old: $('#old').value, p_new: $('#new').value })) {
        toast('Password updated');
        if (me.mustChange) { me.mustChange = false; await start(); } else form.reset();
      }
    } else if (form.dataset.form === 'company_add') {
      const data = Object.fromEntries(new FormData(form));
      const name = (data.name || '').trim();
      const lcode = (data.lcode || '').trim().toUpperCase();
      if (!name || !lcode) return toast('Please enter both Company Name and L-Code', true);
      const r = await admin('company_add', { name, lcode, value: name });
      if (r?.error) return toast(r.error, true);
      toast('Company & L-Code added');
      form.reset();
      O = await call('api_options') || O;
      const createdCo = (O.companies || []).find(c => c.name.toLowerCase() === name.toLowerCase());
      if (createdCo && !(O.lcodes || []).some(l => l.company_id === createdCo.id)) {
        await admin('lcode_add', { value: lcode, company: createdCo.id });
        O = await call('api_options') || O;
      }
      refreshAdminView();
    } else if (form.dataset.form === 'company_edit') {
      const data = Object.fromEntries(new FormData(form));
      const id = data.id;
      const name = (data.name || '').trim();
      const lcode = (data.lcode || '').trim().toUpperCase();
      if (!name || !lcode) return toast('Please enter both Company Name and L-Code', true);
      let r = await admin('company_edit', { id, name, lcode });
      if (r?.error) {
        await admin('company_rename', { id, value: name });
        const existingL = (O.lcodes || []).find(l => l.company_id === id);
        if (existingL) await admin('lcode_edit', { id: existingL.id, lcode, company: id });
        else await admin('lcode_add', { value: lcode, company: id });
      }
      // If company had multiple duplicate L-Codes, delete any extras so only 1 remains
      const extras = (O.lcodes || []).filter(l => l.company_id === id && l.lcode.toUpperCase() !== lcode);
      for (const ex of extras) {
        await admin('lcode_delete', { id: ex.id });
      }
      document.querySelectorAll('.ov').forEach(el => el.remove());
      toast('Company & L-Code updated');
      O = await call('api_options') || O;
      refreshAdminView();
    } else if (form.dataset.form) {
      await manage(form.dataset.form, Object.fromEntries(new FormData(form)), form.dataset.form === 'announce' ? 'Announcement sent' : 'Added');
    }
  } finally { button.disabled = false; }
});

/* ---------- start ---------- */
async function start() {
  me = await call('api_me');
  if (!me) { $('#app').innerHTML = '<div class="auth"><div class="nu login"><p>Could not connect.</p><button class="btn pri" onclick="location.reload()">Try again</button> <button class="btn" onclick="store.clear();location.href=\'index.html\'">Logout</button></div></div>'; return; }
  if (me.role !== 'esa') O = await call('api_options') || { companies: [], lcodes: [], staff: [], mine: [] };
  if (location.hash === '#must') {
    history.replaceState(null, '', 'dashboard.html');
  }
  const wanted = location.hash.slice(1), tabs = tabsFor().map(t => t[0]);
  await go(tabs.includes(wanted) ? wanted : tabs[0]);
  await fetchNotes();
  connectRealtime();
  enablePush(false);
}

if (!T) location.replace('index.html');
else {
  start();
  let ticks = 0;
  const catchUp = () => { if (me && !me.mustChange) queue('notes', 'calls'); };
  // Realtime does the work. Poll every 20s only while it is down, plus a safety check every 5 minutes.
  setInterval(() => { ticks++; if (me && (ticks % 15 === 0 || (!isLive() && !document.hidden))) catchUp(); }, 20000);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) catchUp(); });
  window.addEventListener('online', catchUp);
}
