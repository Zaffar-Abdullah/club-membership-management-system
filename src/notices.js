// notices.js — Notices module for the Club Membership Management System.
// Loaded by index.html AFTER app.js. It registers one view ("notices") in the CMS module registry.
//   * every logged-in user can READ notices
//   * only an admin sees the publish form and the Pin / Edit / Delete buttons
// The buttons are only a convenience: the real permission check is Row Level Security in the
// database (supabase/migrations/004_notices_chat.sql), so a member cannot publish even by calling the API.
(function () {
  if (!window.CMS) { console.warn('notices.js: app.js (window.CMS) was not loaded first'); return; }
  const { sb, esc, must, guard, toast, view } = window.CMS;
  const byId = id => document.getElementById(id);
  const when = d => new Date(d).toLocaleString('en-GB', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });

  let notices = [];

  // ---------- validation shared by publish and edit ----------
  function check(title, body) {
    if (title.length < 3 || title.length > 150) return 'Title must be 3 to 150 characters.';
    if (!body) return 'Please write the notice details.';
    if (body.length > 4000) return 'Details must be at most 4000 characters.';
    return '';
  }

  // ---------- list ----------
  function card(n, admin) {
    const actions = admin ? `<div class="notice-actions">
        <button class="btn small ghost" data-act="pin" data-id="${n.notice_id}">${n.is_pinned ? 'Unpin' : 'Pin'}</button>
        <button class="btn small ghost" data-act="edit" data-id="${n.notice_id}">Edit</button>
        <button class="btn small danger" data-act="del" data-id="${n.notice_id}">Delete</button></div>` : '';
    return `<article class="notice${n.is_pinned ? ' pinned' : ''}">
      <div class="notice-head"><h3>${n.is_pinned ? '<span title="Pinned">📌</span> ' : ''}${esc(n.title)}</h3>
        <small class="muted">${when(n.created_at)}</small></div>
      <p class="notice-body">${esc(n.body)}</p>
      <div class="notice-meta"><small class="muted">Posted by ${esc(n.author_name)}${n.updated_at ? ' · edited ' + when(n.updated_at) : ''}</small>${actions}</div>
    </article>`;
  }

  function draw() {
    const admin = window.CMS.isAdmin();
    const q = byId('nsQ').value.trim().toLowerCase();
    const rows = notices.filter(n => !q || n.title.toLowerCase().includes(q) || n.body.toLowerCase().includes(q));
    byId('nsList').innerHTML = rows.length
      ? rows.map(n => card(n, admin)).join('')
      : `<p class="muted pad">${notices.length ? 'No notice matches your search.' : 'No notices have been published yet.'}</p>`;
    byId('nsList').querySelectorAll('button[data-act]').forEach(b => b.onclick = () => act(b.dataset.act, Number(b.dataset.id), b));
  }

  // ---------- admin actions ----------
  function act(kind, id, btn) {
    const n = notices.find(x => x.notice_id === id);
    if (!n) return;
    if (kind === 'pin') {
      return guard(btn, async () => {
        const rows = must(await sb.from('notices').update({ is_pinned: !n.is_pinned }).eq('notice_id', id).select());
        if (!rows.length) throw new Error('You do not have permission to change this notice.');
        toast(n.is_pinned ? 'Notice unpinned.' : 'Notice pinned.'); await vNotices();
      });
    }
    if (kind === 'del') {
      if (!confirm('Delete this notice permanently?')) return;
      return guard(btn, async () => {
        const rows = must(await sb.from('notices').delete().eq('notice_id', id).select());
        if (!rows.length) throw new Error('You do not have permission to delete this notice.');
        toast('Notice deleted.'); await vNotices();
      });
    }
    if (kind === 'edit') openEdit(n);
  }

  function openEdit(n) {
    const d = byId('dlg');
    d.innerHTML = `<form class="stack" id="neForm"><h3>Edit notice</h3>
      <label>Title<input id="neTitle" value="${esc(n.title)}" required minlength="3" maxlength="150"></label>
      <label>Details<textarea id="neBody" rows="6" required maxlength="4000">${esc(n.body)}</textarea></label>
      <div class="row end"><button class="btn" id="neSave">Save changes</button><button type="button" class="btn ghost" id="neCancel">Cancel</button></div></form>`;
    d.showModal();
    byId('neCancel').onclick = () => d.close();
    byId('neForm').onsubmit = e => {
      e.preventDefault();
      const title = byId('neTitle').value.trim(), body = byId('neBody').value.trim(), problem = check(title, body);
      if (problem) return toast(problem, 'err');
      guard(byId('neSave'), async () => {
        const rows = must(await sb.from('notices').update({ title, body }).eq('notice_id', n.notice_id).select());
        if (!rows.length) throw new Error('You do not have permission to edit this notice.');
        d.close(); toast('Notice updated.'); await vNotices();
      });
    };
  }

  // ---------- the view ----------
  async function vNotices() {
    const admin = window.CMS.isAdmin();
    notices = must(await sb.rpc('get_notices'));
    const form = admin ? `<form id="nsForm" class="panel stack"><h3>Publish a notice</h3>
        <label>Title<input id="nsTitle" required minlength="3" maxlength="150" placeholder="e.g. General meeting on Sunday"></label>
        <label>Details<textarea id="nsBody" rows="4" required maxlength="4000"></textarea></label>
        <label class="check"><input type="checkbox" id="nsPin"> Pin this notice to the top</label>
        <button class="btn" id="nsBtn">Publish notice</button></form>` : '';
    view(`<div class="row"><h2>Notices</h2><span class="muted">${admin ? 'You can publish and manage notices.' : 'Only club admins can publish notices.'}</span></div>
      ${form}
      <div class="toolbar"><input id="nsQ" placeholder="Search notices…"></div>
      <div id="nsList"></div>`);
    byId('nsQ').oninput = draw;
    draw();
    const f = byId('nsForm');
    if (f) f.onsubmit = e => {
      e.preventDefault();
      const title = byId('nsTitle').value.trim(), body = byId('nsBody').value.trim(), problem = check(title, body);
      if (problem) return toast(problem, 'err');
      guard(byId('nsBtn'), async () => {
        must(await sb.from('notices').insert({ title, body, is_pinned: byId('nsPin').checked }));
        toast('Notice published.'); await vNotices();
      });
    };
  }

  window.CMS.register('notices', vNotices);
})();
