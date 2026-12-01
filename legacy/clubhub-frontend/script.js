// ====== 1. CONFIG: paste your Supabase project values (Settings > API) ======
const SUPABASE_URL = 'https://yiasbukhgpvpnxcxstay.supabase.co';
const SUPABASE_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InlpYXNidWtoZ3B2cG54Y3hzdGF5Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTA1MDY2OTMsImV4cCI6MjEwNjA4MjY5M30.-BoPGg6C20v46MN3DPdbkus2MvwTxx-MG49TpBYfje4';
const sb = supabase.createClient(SUPABASE_URL, SUPABASE_KEY);

const $ = s => document.querySelector(s);
const esc = t => String(t ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
let mode = 'member', me = null, profile = null, clubs = [], mems = [], unread = 0;
let chatChan = null, noteChan = null, memChan = null, pendingMode = null;

const toast = t => { const e = $('#toast'); e.textContent = t; e.hidden = false; setTimeout(() => e.hidden = true, 4000); };
const authMsg = t => $('#authMsg').textContent = t || '';
const isAdmin = () => profile?.role === 'admin';

// ====== AUTH (separate member / admin login) ======
document.querySelectorAll('.seg button').forEach(b => b.onclick = () => {
  mode = b.dataset.mode;
  document.querySelectorAll('.seg button').forEach(x => x.classList.toggle('on', x === b));
  $('#signupBtn').hidden = $('#fullName').hidden = mode === 'admin';
  authMsg();
});

$('#authForm').onsubmit = async e => {
  e.preventDefault(); authMsg();
  pendingMode = mode;
  const { error } = await sb.auth.signInWithPassword({ email: $('#email').value, password: $('#pw').value });
  if (error) { pendingMode = null; authMsg(error.message); }
};

$('#signupBtn').onclick = async () => {
  const email = $('#email').value, password = $('#pw').value;
  if (!email || password.length < 6) return authMsg('Enter an email and a password of 6+ characters.');
  const { data, error } = await sb.auth.signUp({ email, password, options: { data: { full_name: $('#fullName').value || email } } });
  if (error) return authMsg(error.message);
  if (!data.session) authMsg('Account created. Confirm your email, then log in.');
};

$('#logout').onclick = () => sb.auth.signOut();

sb.auth.onAuthStateChange((_ev, session) => {
  if (session) setTimeout(() => enter(session.user), 0); else leave();
});

async function enter(user) {
  me = user;
  const { data } = await sb.from('profiles').select('*').eq('id', user.id).single();
  profile = data;
  if (!profile) { await sb.auth.signOut(); return authMsg('Profile not found.'); }
  if (pendingMode === 'admin' && !isAdmin()) { pendingMode = null; await sb.auth.signOut(); return authMsg('This account is not an admin. Members must use Member login.'); }
  if (pendingMode === 'member' && isAdmin()) { pendingMode = null; await sb.auth.signOut(); return authMsg('Admin accounts must use Admin login.'); }
  pendingMode = null;
  document.body.classList.toggle('is-admin', isAdmin());
  $('#who').textContent = `${profile.full_name} (${profile.role})`;
  $('#auth').hidden = true; $('#app').hidden = false;
  await loadAll(); subscribeNotices(); subscribeMemberships(); showTab('dash');
}

function leave() {
  me = profile = null; unread = 0;
  if (chatChan) sb.removeChannel(chatChan);
  if (noteChan) sb.removeChannel(noteChan);
  if (memChan) sb.removeChannel(memChan);
  document.body.classList.remove('no-club');
  $('#app').hidden = true; $('#auth').hidden = false;
}

// ====== DATA ======
async function loadAll() {
  clubs = (await sb.from('clubs').select('*').order('created_at', { ascending: false })).data || [];
  mems = (await sb.from('memberships').select('*, profiles(full_name,email), clubs(name)').order('created_at', { ascending: false })).data || [];
  renderClubs(); renderApps(); fillSelects(); loadNotices(); loadEvents(); renderStats(); loadProfile(); loadMembers(); renderMyMemberships(); applyGate();
}

const myClubIds = () => isAdmin()
  ? clubs.filter(c => c.admin_id === me.id).map(c => c.id)
  : mems.filter(m => m.user_id === me.id && m.status === 'approved').map(m => m.club_id);
const myClubs = () => clubs.filter(c => myClubIds().includes(c.id));

// ====== TABS ======
document.querySelectorAll('#nav button').forEach(b => b.onclick = () => showTab(b.dataset.tab));
function showTab(t) {
  if (document.body.classList.contains('no-club') && ['dash', 'events', 'members', 'chat'].includes(t)) t = 'clubs';
  document.querySelectorAll('#nav button').forEach(b => b.classList.toggle('on', b.dataset.tab === t));
  document.querySelectorAll('.tab').forEach(x => x.hidden = x.id !== 'tab-' + t);
  if (t === 'dash') { unread = 0; $('#badge').hidden = true; loadNotices(); }
  if (t === 'chat') openChat();
  if (t === 'events') loadEvents();
  if (t === 'members') loadMembers();
  if (t === 'stats') renderStats();
}

// ====== NOTICES (dashboard + realtime notification) ======

function subscribeNotices() {
  noteChan = sb.channel('notices-live').on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'notices' }, p => {
    if (!myClubIds().includes(p.new.club_id) || p.new.author_id === me.id) return;
    toast('New notice: ' + p.new.title);
    unread++; $('#badge').textContent = unread; $('#badge').hidden = false; loadNotices();
  }).subscribe();
}

$('#noticeForm').onsubmit = async e => {
  e.preventDefault();
  const { error } = await sb.from('notices').insert({ club_id: $('#noticeClub').value, title: $('#noticeTitle').value, body: $('#noticeBody').value });
  if (error) return toast(error.message);
  e.target.reset(); toast('Notice posted'); loadNotices();
};

// ====== CLUBS + MEMBERSHIP APPLY ======
function renderClubs() {
  $('#clubList').innerHTML = clubs.map(c => {
    const m = mems.find(x => x.club_id === c.id && x.user_id === me.id);
    const act = isAdmin()
      ? (c.admin_id === me.id ? `<button class="btn small danger" onclick="delClub('${c.id}')">Delete</button>` : '')
      : m ? `<div style="text-align:right"><span class="tag ${m.status}">${m.status}</span>${m.member_code ? `<br><span class="mid">${esc(m.member_code)}</span>` : ''}</div>` : `<button class="btn small" onclick="applyClub('${c.id}')">Apply to join</button>`;
    return `<div class="item"><div class="row"><div><h3>${esc(c.name)}</h3><span class="muted">${esc(c.description)}</span></div>${act}</div></div>`;
  }).join('') || '<p class="muted">No clubs yet.</p>';
}

window.applyClub = async id => {
  const { error } = await sb.from('memberships').insert({ club_id: id });
  toast(error ? error.message : 'Application sent'); loadAll();
};
window.delClub = async id => { if (confirm('Delete this club and all its data?')) { await sb.from('clubs').delete().eq('id', id); loadAll(); } };

$('#clubForm').onsubmit = async e => {
  e.preventDefault();
  const { error } = await sb.from('clubs').insert({ name: $('#clubName').value, description: $('#clubDesc').value });
  if (error) return toast(error.message);
  e.target.reset(); toast('Club created'); loadAll();
};

// ====== ADMIN: APPLICATIONS ======
function renderApps() {
  if (!isAdmin()) return;
  const np = mems.filter(m => m.status === 'pending').length;
  document.querySelector('[data-tab="apps"]').textContent = np ? `Applications (${np})` : 'Applications';
  $('#appList').innerHTML = mems.map(m => `
    <div class="item"><div class="row"><div><h3>${esc(m.profiles?.full_name)}</h3>
    <span class="muted">${esc(m.profiles?.email)} · ${esc(m.clubs?.name)}</span></div>
    <div>${m.status === 'pending'
      ? `<button class="btn small" onclick="setStatus('${m.id}','approved')">Approve</button>
         <button class="btn small danger" onclick="setStatus('${m.id}','rejected')">Reject</button>`
      : `<span class="tag ${m.status}">${m.status}</span>${m.member_code ? ` <b class="mid">${esc(m.member_code)}</b>` : ''}
         <button class="btn small ghost" onclick="setStatus('${m.id}','rejected')">Remove</button>`}</div></div></div>`).join('')
    || '<p class="muted">No applications yet.</p>';
}
window.setStatus = async (id, status) => {
  const { error } = await sb.from('memberships').update({ status }).eq('id', id);
  toast(error ? error.message : status === 'approved' ? 'Approved – Membership ID issued' : 'Updated'); loadAll();
};

// ====== MEMBER GATE + MY MEMBERSHIPS (profile) ======
function applyGate() {
  const locked = !isAdmin() && myClubIds().length === 0;
  document.body.classList.toggle('no-club', locked);
  $('#lockNote').hidden = !locked;
}
function renderMyMemberships() {
  if (isAdmin()) return;
  const mine = mems.filter(m => m.user_id === me.id);
  const card = m => `<div class="mcard" data-id="${m.id}">
      <div class="mc-top"><b>ClubHub</b><span>MEMBERSHIP CARD</span></div>
      <div class="mc-club">${esc(m.clubs?.name)}</div>
      <div class="mc-name">${esc(profile.full_name)}</div>
      <div class="mc-bot">
        <div><small>MEMBER ID</small><div class="mc-id">${esc(m.member_code)}</div></div>
        <div><small>MEMBER SINCE</small><div>${new Date(m.approved_at || m.created_at).toLocaleDateString()}</div></div>
        <button class="btn small mc-print" onclick="printCard('${m.id}')">Print</button>
      </div></div>`;
  const pend = m => `<div class="item"><div class="row">
      <div><h3>${esc(m.clubs?.name)}</h3><span class="muted">Applied ${new Date(m.created_at).toLocaleDateString()}</span></div>
      <span class="tag ${m.status}">${m.status}</span></div></div>`;
  $('#myClubsList').innerHTML = mine.map(m => m.status === 'approved' && m.member_code ? card(m) : pend(m)).join('')
    || '<p class="muted">You have not applied to any club yet. Open the Clubs tab and apply.</p>';
}
window.printCard = id => {
  document.querySelectorAll('.mcard').forEach(c => c.classList.toggle('printing', c.dataset.id === id));
  window.print();
};

// live: admin sees new applications, member sees approval instantly
function subscribeMemberships() {
  memChan = isAdmin()
    ? sb.channel('mem-admin').on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'memberships' }, () => {
      toast('New membership application'); loadAll();
    }).subscribe()
    : sb.channel('mem-user').on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'memberships', filter: 'user_id=eq.' + me.id }, p => {
      if (p.new.status === 'approved') toast('Application approved! Your Membership ID: ' + p.new.member_code);
      else if (p.new.status === 'rejected') toast('Your application was not approved.');
      loadAll();
    }).subscribe();
}

function fillSelects() {
  const opts = myClubs().map(c => `<option value="${c.id}">${esc(c.name)}</option>`).join('');
  $('#noticeClub').innerHTML = opts; $('#chatClub').innerHTML = opts; $('#eventClub').innerHTML = opts; $('#memClub').innerHTML = opts;
}

// ====== CLUB CHAT (realtime) ======
$('#chatClub').onchange = openChat;

async function openChat() {
  const id = $('#chatClub').value, box = $('#chatBox');
  if (chatChan) { await sb.removeChannel(chatChan); chatChan = null; }
  if (!id) { box.innerHTML = '<p class="muted">Join a club to use its chat.</p>'; return; }
  const { data } = await sb.from('messages').select('*').eq('club_id', id).order('created_at').limit(100);
  box.innerHTML = ''; (data || []).forEach(addMsg);
  chatChan = sb.channel('chat-' + id).on('postgres_changes',
    { event: 'INSERT', schema: 'public', table: 'messages', filter: 'club_id=eq.' + id }, p => addMsg(p.new))
    .on('postgres_changes', { event: 'DELETE', schema: 'public', table: 'messages' }, p => document.querySelector(`[data-id="${p.old.id}"]`)?.remove()).subscribe();
}



// ====== START ======
$('#fullName').hidden = false;
sb.auth.getSession();

// ====================== UPDATE v2 ======================

// ---- Notices: pin / edit / delete ----
let noticeCache = [];
async function loadNotices() {
  const { data } = await sb.from('notices').select('*, clubs(name,admin_id)')
    .order('pinned', { ascending: false }).order('created_at', { ascending: false });
  noticeCache = data || [];
  $('#notices').innerHTML = noticeCache.map(n => {
    const ctl = n.clubs?.admin_id === me.id ? `<div>
      <button class="btn small ghost" onclick="pinNotice('${n.id}',${!n.pinned})">${n.pinned ? 'Unpin' : 'Pin'}</button>
      <button class="btn small ghost" onclick="editNotice('${n.id}')">Edit</button>
      <button class="btn small danger" onclick="delNotice('${n.id}')">Delete</button></div>` : '';
    return `<div class="item ${n.pinned ? 'pinned' : ''}"><div class="row"><h3>${n.pinned ? '📌 ' : ''}${esc(n.title)}</h3><span class="tag">${esc(n.clubs?.name)}</span></div>
      <p>${esc(n.body)}</p><div class="row"><small class="muted">${new Date(n.created_at).toLocaleString()}${n.updated_at ? ' (edited)' : ''}</small>${ctl}</div></div>`;
  }).join('') || '<p class="muted">No notices yet. Join a club from the Clubs tab to see its updates here.</p>';
}
window.pinNotice = async (id, pinned) => { await sb.from('notices').update({ pinned }).eq('id', id); loadNotices(); };
window.delNotice = async id => { if (confirm('Delete this notice?')) { await sb.from('notices').delete().eq('id', id); loadNotices(); renderStats(); } };
window.editNotice = async id => {
  const n = noticeCache.find(x => x.id === id);
  const title = prompt('Title', n.title); if (title === null) return;
  const body = prompt('Details', n.body); if (body === null) return;
  const { error } = await sb.from('notices').update({ title, body, updated_at: new Date().toISOString() }).eq('id', id);
  toast(error ? error.message : 'Notice updated'); loadNotices();
};

// ---- Events + RSVP + calendar ----
let evCache = [], calM = new Date(); calM.setDate(1);
async function loadEvents() {
  const ev = (await sb.from('events').select('*, clubs(name,admin_id)').order('starts_at')).data || [];
  const rs = (await sb.from('event_rsvps').select('*')).data || [];
  evCache = ev; renderCal(ev);
  $('#eventList').innerHTML = ev.filter(e => new Date(e.starts_at) > Date.now() - 864e5).map(e => {
    const r = rs.filter(x => x.event_id === e.id), mine = r.find(x => x.user_id === me.id)?.status;
    const btns = isAdmin() ? (e.clubs.admin_id === me.id ? `<button class="btn small danger" onclick="delEvent('${e.id}')">Delete</button>` : '')
      : ['going', 'maybe', 'no'].map(s => `<button class="btn small ${mine === s ? '' : 'ghost'}" onclick="rsvp('${e.id}','${s}')">${{ going: 'Going', maybe: 'Maybe', no: 'Can’t go' }[s]}</button>`).join(' ');
    return `<div class="item"><div class="row"><h3>${esc(e.title)}</h3><span class="tag">${esc(e.clubs.name)}</span></div>
      <p class="muted">${new Date(e.starts_at).toLocaleString()}${e.location ? ' · ' + esc(e.location) : ''}</p>
      <p>${esc(e.description)}</p><div class="row"><small class="muted">${r.filter(x => x.status === 'going').length} going</small><div>${btns}</div></div></div>`;
  }).join('') || '<p class="muted">No upcoming events.</p>';
}
function renderCal(ev) {
  const y = calM.getFullYear(), m = calM.getMonth(), first = new Date(y, m, 1).getDay(), days = new Date(y, m + 1, 0).getDate();
  const has = new Set(ev.filter(e => { const d = new Date(e.starts_at); return d.getFullYear() === y && d.getMonth() === m; }).map(e => new Date(e.starts_at).getDate()));
  let h = `<div class="row"><button class="btn small ghost" onclick="calGo(-1)">‹</button><strong>${calM.toLocaleString([], { month: 'long', year: 'numeric' })}</strong><button class="btn small ghost" onclick="calGo(1)">›</button></div><div class="cal">`;
  ['S', 'M', 'T', 'W', 'T', 'F', 'S'].forEach(d => h += `<b>${d}</b>`);
  for (let i = 0; i < first; i++) h += '<i></i>';
  for (let d = 1; d <= days; d++) h += `<span class="${has.has(d) ? 'ev' : ''}">${d}</span>`;
  $('#cal').innerHTML = h + '</div>';
}
window.calGo = n => { calM.setMonth(calM.getMonth() + n); renderCal(evCache); };
window.rsvp = async (event_id, status) => {
  const { error } = await sb.from('event_rsvps').upsert({ event_id, user_id: me.id, status }, { onConflict: 'event_id,user_id' });
  toast(error ? error.message : 'RSVP saved'); loadEvents();
};
window.delEvent = async id => { if (confirm('Delete this event?')) { await sb.from('events').delete().eq('id', id); loadEvents(); } };
$('#eventForm').onsubmit = async e => {
  e.preventDefault();
  const { error } = await sb.from('events').insert({
    club_id: $('#eventClub').value, title: $('#eventTitle').value,
    starts_at: new Date($('#eventWhen').value).toISOString(), location: $('#eventWhere').value, description: $('#eventDesc').value
  });
  if (error) return toast(error.message);
  e.target.reset(); toast('Event created'); loadEvents(); renderStats();
};

// ---- Member list per club ----
$('#memClub').onchange = loadMembers;
async function loadMembers() {
  const cid = $('#memClub').value;
  if (!cid) { $('#memList').innerHTML = '<p class="muted">Join a club to see its members.</p>'; return; }
  const { data } = await sb.rpc('club_members', { cid });
  $('#memList').innerHTML = (data || []).map(m => `<div class="item"><h3>${esc(m.full_name)}</h3>
    ${m.member_code ? `<span class="mid">${esc(m.member_code)}</span> ` : ''}${m.email ? `<span class="muted">${esc(m.email)}</span>` : ''}<p>${esc(m.bio)}</p></div>`).join('') || '<p class="muted">No approved members yet.</p>';
}

// ---- Admin stats ----
async function renderStats() {
  if (!isAdmin()) return;
  const ids = myClubIds(); if (!ids.length) { $('#stats').innerHTML = '<p class="muted">Create a club to see statistics.</p>'; return; }
  const count = async t => (await sb.from(t).select('*', { count: 'exact', head: true }).in('club_id', ids)).count || 0;
  const [n, e, m] = [await count('notices'), await count('events'), await count('messages')];
  const ok = mems.filter(x => x.status === 'approved'), pend = mems.filter(x => x.status === 'pending');
  const max = Math.max(1, ...ids.map(id => ok.filter(x => x.club_id === id).length));
  const card = (v, l) => `<div class="stat"><b>${v}</b><span>${l}</span></div>`;
  $('#stats').innerHTML = `<div class="stats">${card(ids.length, 'Clubs')}${card(ok.length, 'Members')}${card(pend.length, 'Pending applications')}${card(n, 'Notices')}${card(e, 'Events')}${card(m, 'Chat messages')}</div>
    <div class="panel"><h3>Members per club</h3>${myClubs().map(c => {
    const k = ok.filter(x => x.club_id === c.id).length;
    return `<div class="bar"><span>${esc(c.name)}</span><div><i style="width:${k / max * 100}%"></i></div><b>${k}</b></div>`;
  }).join('')}</div>`;
}

// ---- Profile ----
function loadProfile() { $('#pEmail').value = profile.email || ''; $('#pName').value = profile.full_name || ''; $('#pBio').value = profile.bio || ''; }
$('#profileForm').onsubmit = async e => {
  e.preventDefault();
  const { error } = await sb.from('profiles').update({ full_name: $('#pName').value, bio: $('#pBio').value }).eq('id', me.id);
  if (error) return toast(error.message);
  profile.full_name = $('#pName').value; profile.bio = $('#pBio').value;
  $('#who').textContent = `${profile.full_name} (${profile.role})`; toast('Profile saved');
};

// ---- Chat: images/files + delete ----
function addMsg(m) {
  const mine = m.user_id === me.id, d = document.createElement('div');
  d.className = 'bubble' + (mine ? ' mine' : ''); d.dataset.id = m.id;
  const file = m.file_url ? (/\.(png|jpe?g|gif|webp)$/i.test(m.file_name || '')
    ? `<a href="${esc(m.file_url)}" target="_blank" rel="noopener"><img src="${esc(m.file_url)}" alt="${esc(m.file_name)}"></a>`
    : `<a href="${esc(m.file_url)}" target="_blank" rel="noopener">📄 ${esc(m.file_name)}</a>`) : '';
  d.innerHTML = `<small>${esc(m.user_name)} · ${new Date(m.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
    ${mine || isAdmin() ? `<a class="del" onclick="delMsg('${m.id}')" title="Delete">🗑</a>` : ''}</small>${esc(m.content)}${file}`;
  $('#chatBox').append(d); $('#chatBox').scrollTop = 1e9;
}
window.delMsg = async id => { await sb.from('messages').delete().eq('id', id); document.querySelector(`[data-id="${id}"]`)?.remove(); };
$('#chatFile').onchange = e => e.target.files[0] && toast('Attached: ' + e.target.files[0].name);
$('#chatForm').onsubmit = async e => {
  e.preventDefault();
  const club_id = $('#chatClub').value, f = $('#chatFile').files[0], content = $('#chatInput').value.trim();
  if (!club_id || (!content && !f)) return;
  const row = { club_id, content, user_name: profile.full_name };
  if (f) {
    if (f.size > 10 * 1024 * 1024) return toast('File must be under 10 MB');
    const path = `${club_id}/${Date.now()}_${f.name.replace(/[^\w.-]/g, '_')}`;
    const up = await sb.storage.from('chat-files').upload(path, f);
    if (up.error) return toast(up.error.message);
    row.file_url = sb.storage.from('chat-files').getPublicUrl(path).data.publicUrl; row.file_name = f.name;
  }
  $('#chatInput').value = ''; $('#chatFile').value = '';
  const { error } = await sb.from('messages').insert(row); if (error) toast(error.message);
};