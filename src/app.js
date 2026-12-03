// Club Membership Management System — frontend (vanilla JS + Supabase JS client).
// Every action below reads/writes the real PostgreSQL database; authorization is enforced by RLS + functions.
const sb = window.supabase.createClient(window.CMS_CONFIG.url, window.CMS_CONFIG.key);

const $ = (s, r = document) => r.querySelector(s);
const esc = t => String(t ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fmt = d => d ? new Date(d).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }) : '—';
const must = res => { if (res.error) throw res.error; return res.data; };
const PHONE_RE = /^[0-9+() -]{7,20}$/;

let user = null, profile = null, current = null;
let leaveHook = null;   // a module (e.g. chat) can register a clean-up function that runs when the user leaves its page
const isAdmin = () => profile?.role === 'admin';

let toastTimer;
function toast(msg, type = 'ok') {
  const t = $('#toast'); t.textContent = msg; t.className = 'toast ' + type; t.hidden = false;
  clearTimeout(toastTimer); toastTimer = setTimeout(() => t.hidden = true, 4500);
}
const friendly = e => {
  const m = e?.message || String(e);
  if (e?.code === '23505') return 'You already have an open application (pending or approved).';
  if (e?.code === '42501') return 'You do not have permission to do this.';
  return m;
};
async function guard(btn, fn) {
  if (btn) btn.disabled = true;
  try { await fn(); } catch (e) { toast(friendly(e), 'err'); } finally { if (btn) btn.disabled = false; }
}
const authMsg = (t, ok) => { const m = $('#authMsg'); m.textContent = t || ''; m.className = 'msg' + (ok ? ' ok' : ''); };
const chip = s => `<span class="chip ${esc(s)}">${esc(s)}</span>`;

// ================= AUTH =================
document.querySelectorAll('[data-auth]').forEach(b => b.onclick = () => {
  document.querySelectorAll('[data-auth]').forEach(x => x.classList.toggle('on', x === b));
  document.querySelectorAll('[data-pane]').forEach(p => p.hidden = p.dataset.pane !== b.dataset.auth);
  authMsg();
});

$('#loginForm').onsubmit = e => {
  e.preventDefault(); authMsg();
  guard($('#loginBtn'), async () => {
    const { error } = await sb.auth.signInWithPassword({ email: $('#liEmail').value.trim(), password: $('#liPw').value });
    if (error) authMsg(error.message);
  });
};

$('#regForm').onsubmit = e => {
  e.preventDefault(); authMsg();
  const full_name = $('#rgName').value.trim(), phone = $('#rgPhone').value.trim();
  if (full_name.length < 2) return authMsg('Please enter your full name.');
  if (phone && !PHONE_RE.test(phone)) return authMsg('Phone must be 7-20 digits (digits, +, -, spaces allowed).');
  guard($('#regBtn'), async () => {
    const { data, error } = await sb.auth.signUp({ email: $('#rgEmail').value.trim(), password: $('#rgPw').value,
      options: { data: { full_name, phone: phone || null } } });
    if (error) return authMsg(error.message);
    if (!data.session) authMsg('Account created. Check your email to confirm, then log in.', true);
  });
};

async function verifyCertificate(no) {
  const rows = must(await sb.rpc('verify_certificate', { p_certificate_no: no }));
  if (!rows.length) return `<div class="verify bad"><b>Not found.</b> No certificate with this number exists.</div>`;
  const c = rows[0];
  return `<div class="verify ${c.is_valid ? 'good' : 'bad'}"><b>${c.is_valid ? 'Valid certificate' : 'Certificate no longer valid'}</b>
    <div>${esc(c.member_name)} — ${esc(c.category_name)}</div><div class="muted">No. ${esc(c.certificate_no)} · issued ${fmt(c.issue_date)}</div></div>`;
}
$('#pubVerifyForm').onsubmit = e => {
  e.preventDefault();
  guard($('#pvBtn'), async () => { $('#pvResult').innerHTML = await verifyCertificate($('#pvNo').value.trim()); });
};

$('#logout').onclick = () => sb.auth.signOut();

sb.auth.onAuthStateChange((event, session) => {
  if (event === 'TOKEN_REFRESHED') return;
  if (session) setTimeout(() => enter(session.user), 0); else leave();
});

async function enter(u) {
  if (user?.id === u.id && profile) return;           // already inside (INITIAL_SESSION + SIGNED_IN both fire)
  user = u;
  const { data, error } = await sb.from('profiles').select('*').eq('id', u.id).maybeSingle();
  if (error || !data) { await sb.auth.signOut(); user = profile = null; return authMsg(error ? error.message : 'Profile not found. Contact the administrator.'); }
  profile = data;
  $('#auth').hidden = true; $('#app').hidden = false;
  $('#who').textContent = `${profile.full_name} (${profile.role})`;
  buildNav(); show(isAdmin() ? 'dash' : 'apply');
}
function leave() {
  runLeaveHook();
  user = profile = current = null;
  $('#app').hidden = true; $('#auth').hidden = false; $('#view').innerHTML = ''; authMsg();
  $('[data-auth=login]').click();                                   // always come back to the Log in form
  ['#liPw', '#rgPw'].forEach(id => { $(id).value = ''; });          // never leave a typed password on the screen
}

// ================= NAV / ROUTER =================
const NAV = {
  member: [['apply', 'My application'], ['cert', 'My certificate'], ['notices', 'Notices'], ['chat', 'Chat'], ['profile', 'Profile'], ['verify', 'Verify certificate']],
  admin: [['dash', 'Dashboard'], ['apps', 'Applications'], ['members', 'Members'], ['notices', 'Notices'], ['chat', 'Chat'], ['audit', 'Audit log'], ['verify', 'Verify certificate']]
};
const VIEWS = { apply: vApply, cert: vCert, profile: vProfile, verify: vVerify, dash: vDash, apps: vApps, members: vMembers, audit: vAudit };

// ---- module registry: notices.js and chat.js plug their pages in here (see window.CMS at the bottom) ----
const moduleViews = {};
const viewFor = name => VIEWS[name] || moduleViews[name];
function runLeaveHook() { if (leaveHook) { try { leaveHook(); } catch (e) { console.warn(e); } leaveHook = null; } }

function buildNav() {
  // a tab only appears when its page exists, so a module that is not installed never shows a dead button
  const items = NAV[isAdmin() ? 'admin' : 'member'].filter(([k]) => viewFor(k));
  $('#nav').innerHTML = items.map(([k, l]) => `<button data-view="${k}">${l}</button>`).join('');
  $('#nav').querySelectorAll('button').forEach(b => b.onclick = () => show(b.dataset.view));
}
async function show(name) {
  runLeaveHook();
  current = name;
  document.querySelectorAll('#nav button').forEach(b => b.classList.toggle('on', b.dataset.view === name));
  $('#view').innerHTML = '<p class="muted pad">Loading…</p>';
  try { await viewFor(name)(); }
  catch (e) { if (current === name) $('#view').innerHTML = `<div class="panel err"><b>Could not load data.</b><p>${esc(friendly(e))}</p><button class="btn small" id="retry">Retry</button></div>`; $('#retry') && ($('#retry').onclick = () => show(name)); }
}
const view = html => { $('#view').innerHTML = html; };
const loadApps = async () => must(await sb.from('v_application_details').select('*').order('submitted_at', { ascending: false }));

// ================= APPLICANT =================
async function vApply() {
  const [apps, cats] = await Promise.all([loadApps(),
    sb.from('membership_categories').select('*').eq('is_active', true).order('category_name').then(must)]);
  const open = apps.find(a => a.status === 'pending' || a.status === 'approved');
  const history = apps.filter(a => a !== open);
  let top;
  if (open) {
    top = `<div class="panel"><div class="row"><h2>Your application</h2>${chip(open.status)}</div>
      <dl><dt>Category</dt><dd>${esc(open.category_name)}</dd><dt>Submitted</dt><dd>${fmt(open.submitted_at)}</dd>
      <dt>Admin remark</dt><dd>${esc(open.admin_remark) || '<span class="muted">No remark yet</span>'}</dd>
      ${open.certificate_no ? `<dt>Certificate</dt><dd><b>${esc(open.certificate_no)}</b> · <a href="#" data-go="cert">View / download</a></dd>` : ''}</dl>
      ${open.status === 'pending' ? '<p class="muted">Your application is waiting for admin review.</p>' : ''}</div>`;
  } else if (!cats.length) {
    top = '<div class="panel"><p class="muted">No membership categories are open right now.</p></div>';
  } else {
    top = `<form id="applyForm" class="panel stack"><h2>${history.length ? 'Apply again' : 'Apply for membership'}</h2>
      <label>Membership category<select id="apCat" required><option value="">Select a category…</option>
        ${cats.map(c => `<option value="${c.category_id}">${esc(c.category_name)}${c.description ? ' — ' + esc(c.description) : ''}</option>`).join('')}</select></label>
      <label>Why do you want to join? (optional, max 1000)<textarea id="apWhy" rows="4" maxlength="1000"></textarea></label>
      <button class="btn" id="apBtn">Submit application</button></form>`;
  }
  const hist = history.length ? `<div class="panel"><h3>Previous applications</h3><div class="scroll"><table><tr><th>Category</th><th>Submitted</th><th>Status</th><th>Remark</th></tr>
    ${history.map(a => `<tr><td>${esc(a.category_name)}</td><td>${fmt(a.submitted_at)}</td><td>${chip(a.status)}</td><td>${esc(a.admin_remark)}</td></tr>`).join('')}</table></div></div>` : '';
  view(top + hist);
  document.querySelectorAll('[data-go]').forEach(a => a.onclick = e => { e.preventDefault(); show(a.dataset.go); });
  const f = $('#applyForm');
  if (f) f.onsubmit = e => {
    e.preventDefault();
    if (!$('#apCat').value) return toast('Please choose a category.', 'err');
    guard($('#apBtn'), async () => {
      must(await sb.from('applications').insert({ category_id: Number($('#apCat').value), motivation: $('#apWhy').value.trim() || null }));
      toast('Application submitted. Status: pending.'); await show('apply');
    });
  };
}

function certHtml(c) {
  return `<div class="cert"><div class="cert-in">
    <div class="cert-kicker">Club Membership Management System</div>
    <h1>Certificate of Membership</h1><p>This is to certify that</p>
    <div class="cert-name">${esc(c.full_name)}</div>
    <p>is an approved <b>${esc(c.category_name)}</b> of the club.</p>
    <div class="cert-meta"><div><small>Certificate No.</small><b>${esc(c.certificate_no)}</b></div><div><small>Issue date</small><b>${fmt(c.issue_date)}</b></div></div>
    <small class="muted">Verify this certificate on the website using the certificate number.</small></div></div>`;
}
async function vCert() {
  const c = (await loadApps()).find(a => a.certificate_no);
  if (!c) return view('<div class="panel"><h2>My certificate</h2><p class="muted">You do not have a certificate yet. It is issued automatically when an admin approves your application.</p></div>');
  view(`<div class="row noprint"><h2>My certificate</h2><button class="btn" id="printCert">Print / Save as PDF</button></div>${certHtml(c)}`);
  $('#printCert').onclick = () => window.print();
}
async function vProfile() {
  view(`<form id="pf" class="panel stack narrow"><h2>My profile</h2>
    <label>Email<input value="${esc(profile.email)}" disabled></label>
    <label>Full name<input id="pfName" value="${esc(profile.full_name)}" required minlength="2" maxlength="80"></label>
    <label>Phone<input id="pfPhone" value="${esc(profile.phone)}" placeholder="01XXXXXXXXX"></label>
    <button class="btn" id="pfBtn">Save profile</button></form>`);
  $('#pf').onsubmit = e => {
    e.preventDefault();
    const full_name = $('#pfName').value.trim(), phone = $('#pfPhone').value.trim();
    if (full_name.length < 2) return toast('Name is too short.', 'err');
    if (phone && !PHONE_RE.test(phone)) return toast('Invalid phone number.', 'err');
    guard($('#pfBtn'), async () => {
      const row = must(await sb.from('profiles').update({ full_name, phone: phone || null }).eq('id', user.id).select().single());
      profile = row; $('#who').textContent = `${profile.full_name} (${profile.role})`; toast('Profile saved.');
    });
  };
}
async function vVerify() {
  view(`<form id="vf" class="panel stack narrow"><h2>Verify a certificate</h2>
    <label>Certificate number<input id="vfNo" placeholder="CMS-2026-01001" required></label><button class="btn" id="vfBtn">Verify</button><div id="vfOut"></div></form>`);
  $('#vf').onsubmit = e => { e.preventDefault(); guard($('#vfBtn'), async () => { $('#vfOut').innerHTML = await verifyCertificate($('#vfNo').value.trim()); }); };
}

// ================= ADMIN =================
async function vDash() {
  const [counts, apps] = await Promise.all([sb.rpc('admin_dashboard_counts').then(must), loadApps()]);
  const c = counts[0] || { pending: 0, approved: 0, rejected: 0, total: 0, certificates: 0 };
  const byCat = {}; apps.forEach(a => byCat[a.category_name] = (byCat[a.category_name] || 0) + 1);
  const tile = (n, l, k) => `<div class="tile ${k}"><b>${n}</b><span>${l}</span></div>`;
  view(`<h2>Dashboard</h2><div class="tiles">${tile(c.pending, 'Pending', 'pending')}${tile(c.approved, 'Approved', 'approved')}${tile(c.rejected, 'Rejected', 'rejected')}${tile(c.total, 'Total applications', '')}${tile(c.certificates, 'Certificates issued', '')}</div>
    <div class="panel"><div class="row"><h3>Recent applications</h3><button class="btn small ghost" id="goApps">View all</button></div>
    ${apps.length ? `<div class="scroll"><table><tr><th>Applicant</th><th>Category</th><th>Submitted</th><th>Status</th></tr>${apps.slice(0, 6).map(a =>
      `<tr><td>${esc(a.full_name)}</td><td>${esc(a.category_name)}</td><td>${fmt(a.submitted_at)}</td><td>${chip(a.status)}</td></tr>`).join('')}</table></div>` : '<p class="muted">No applications yet.</p>'}</div>
    <div class="panel"><h3>Applications per category</h3>${Object.entries(byCat).map(([k, v]) => `<div class="bar"><span>${esc(k)}</span><i style="width:${v / Math.max(...Object.values(byCat)) * 100}%"></i><b>${v}</b></div>`).join('') || '<p class="muted">No data.</p>'}</div>`);
  $('#goApps').onclick = () => show('apps');
}

let appsCache = [];
async function vApps() {
  appsCache = await loadApps();
  view(`<h2>Applications</h2><div class="toolbar"><input id="q" placeholder="Search name, email, category, certificate…">
    <select id="st"><option value="">All statuses</option><option>pending</option><option>approved</option><option>rejected</option></select></div><div id="list"></div>`);
  const draw = () => {
    const q = $('#q').value.trim().toLowerCase(), st = $('#st').value;
    const rows = appsCache.filter(a => (!st || a.status === st) &&
      (!q || [a.full_name, a.email, a.category_name, a.certificate_no].some(x => String(x ?? '').toLowerCase().includes(q))));
    $('#list').innerHTML = rows.length ? `<div class="scroll"><table><tr><th>#</th><th>Applicant</th><th>Category</th><th>Submitted</th><th>Status</th><th></th></tr>${rows.map(a =>
      `<tr><td>${a.application_id}</td><td>${esc(a.full_name)}<br><small class="muted">${esc(a.email)}</small></td><td>${esc(a.category_name)}</td><td>${fmt(a.submitted_at)}</td><td>${chip(a.status)}</td>
      <td><button class="btn small ${a.status === 'pending' ? '' : 'ghost'}" data-id="${a.application_id}">${a.status === 'pending' ? 'Review' : 'View'}</button></td></tr>`).join('')}</table></div>`
      : '<p class="muted pad">No applications match.</p>';
    $('#list').querySelectorAll('button[data-id]').forEach(b => b.onclick = () => openReview(Number(b.dataset.id)));
  };
  $('#q').oninput = draw; $('#st').onchange = draw; draw();
}

function openReview(id) {
  const a = appsCache.find(x => x.application_id === id); const d = $('#dlg');
  const pending = a.status === 'pending';
  d.innerHTML = `<form method="dialog" class="stack" id="rf"><div class="row"><h3>Application #${a.application_id}</h3>${chip(a.status)}</div>
    <dl><dt>Applicant</dt><dd>${esc(a.full_name)}</dd><dt>Email</dt><dd>${esc(a.email)}</dd><dt>Phone</dt><dd>${esc(a.phone) || '—'}</dd>
    <dt>Category</dt><dd>${esc(a.category_name)}</dd><dt>Submitted</dt><dd>${fmt(a.submitted_at)}</dd>
    <dt>Motivation</dt><dd>${esc(a.motivation) || '—'}</dd>${a.certificate_no ? `<dt>Certificate</dt><dd>${esc(a.certificate_no)}</dd>` : ''}</dl>
    <label>Admin remark${pending ? ' (required when rejecting)' : ''}<textarea id="rv" rows="3" maxlength="1000">${esc(a.admin_remark)}</textarea></label>
    <div class="row end">${pending ? '<button type="button" class="btn danger" id="rej">Reject</button><button type="button" class="btn" id="apr">Approve</button>'
      : '<button type="button" class="btn" id="svr">Save remark</button>'}<button type="button" class="btn ghost" id="cls">Close</button></div></form>`;
  d.showModal();
  $('#cls').onclick = () => d.close();
  const decide = (status, btn) => guard(btn, async () => {
    const remark = $('#rv').value.trim();
    if (status === 'rejected' && !remark) return toast('Please write a remark before rejecting.', 'err');
    const no = must(await sb.rpc('review_application', { p_application_id: id, p_status: status, p_remark: remark || null }));
    d.close(); toast(status === 'approved' ? `Approved. Certificate ${no} issued.` : 'Application rejected.'); show('apps');
  });
  if (pending) { $('#apr').onclick = e => decide('approved', e.target); $('#rej').onclick = e => decide('rejected', e.target); }
  else $('#svr').onclick = e => guard(e.target, async () => {
    must(await sb.rpc('update_application_remark', { p_application_id: id, p_remark: $('#rv').value.trim() || null }));
    d.close(); toast('Remark updated.'); show('apps');
  });
}

async function vMembers() {
  const all = (await loadApps()).filter(a => a.status === 'approved');
  view(`<h2>Approved members</h2><div class="toolbar"><input id="q" placeholder="Search name, email, certificate…"><span class="muted" id="cnt"></span></div><div id="list"></div>`);
  const draw = () => {
    const q = $('#q').value.trim().toLowerCase();
    const rows = all.filter(a => !q || [a.full_name, a.email, a.certificate_no, a.category_name].some(x => String(x ?? '').toLowerCase().includes(q)));
    $('#cnt').textContent = `${rows.length} of ${all.length}`;
    $('#list').innerHTML = rows.length ? `<div class="scroll"><table><tr><th>Name</th><th>Email</th><th>Phone</th><th>Category</th><th>Certificate</th><th></th></tr>${rows.map(a =>
      `<tr><td>${esc(a.full_name)}</td><td>${esc(a.email)}</td><td>${esc(a.phone) || '—'}</td><td>${esc(a.category_name)}</td><td>${esc(a.certificate_no)}</td>
      <td><button class="btn small ghost" data-u="${esc(a.user_id)}">Edit</button></td></tr>`).join('')}</table></div>` : '<p class="muted pad">No approved members found.</p>';
    $('#list').querySelectorAll('button[data-u]').forEach(b => b.onclick = () => editMember(all.find(x => x.user_id === b.dataset.u)));
  };
  $('#q').oninput = draw; draw();
}
function editMember(m) {
  const d = $('#dlg');
  d.innerHTML = `<form class="stack" id="mf"><h3>Edit member</h3><label>Email<input value="${esc(m.email)}" disabled></label>
    <label>Full name<input id="mfName" value="${esc(m.full_name)}" required minlength="2" maxlength="80"></label>
    <label>Phone<input id="mfPhone" value="${esc(m.phone)}"></label>
    <div class="row end"><button class="btn" id="mfSave">Save</button><button type="button" class="btn ghost" id="mfCls">Cancel</button></div></form>`;
  d.showModal(); $('#mfCls').onclick = () => d.close();
  $('#mf').onsubmit = e => {
    e.preventDefault();
    const name = $('#mfName').value.trim(), phone = $('#mfPhone').value.trim();
    if (phone && !PHONE_RE.test(phone)) return toast('Invalid phone number.', 'err');
    guard($('#mfSave'), async () => {
      must(await sb.rpc('admin_update_member', { p_user_id: m.user_id, p_full_name: name, p_phone: phone || null }));
      d.close(); toast('Member updated.'); show('members');
    });
  };
}

async function vAudit() {
  const [acts, apps] = await Promise.all([
    sb.from('admin_actions').select('*, admin:profiles!admin_user_id(full_name)').order('action_date', { ascending: false }).limit(200).then(must), loadApps()]);
  const who = Object.fromEntries(apps.map(a => [a.application_id, a.full_name]));
  view(`<h2>Audit log</h2><p class="muted">Every decision is recorded automatically by the database.</p>${acts.length ?
    `<div class="scroll"><table><tr><th>When</th><th>Admin</th><th>Application</th><th>Action</th><th>Remarks</th></tr>${acts.map(a =>
      `<tr><td>${new Date(a.action_date).toLocaleString('en-GB')}</td><td>${esc(a.admin?.full_name)}</td><td>#${a.application_id} ${esc(who[a.application_id])}</td><td>${chip(a.action.replace('_', ' '))}</td><td>${esc(a.remarks)}</td></tr>`).join('')}</table></div>`
    : '<p class="muted pad">No admin actions yet.</p>'}`);
}

// ================= MODULE API =================
// notices.js and chat.js use these helpers and register their own pages with CMS.register(name, viewFunction).
window.CMS = {
  sb, esc, fmt, must, guard, toast, friendly, view, chip, isAdmin, show,
  user: () => user,
  profile: () => profile,
  register(name, fn) { moduleViews[name] = fn; },
  onLeave(fn) { leaveHook = fn; }     // run fn when the user opens another page or logs out
};

sb.auth.getSession();

