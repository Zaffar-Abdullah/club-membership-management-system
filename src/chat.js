// chat.js — Central Club Chat module for the Club Membership Management System.
// Loaded by index.html AFTER app.js; registers one view ("chat") in the CMS module registry.
//   * only APPROVED members and admins can read or send messages
//   * a user can delete only their own message, an admin can delete any message
// These rules are enforced by the database (supabase/migrations/004_notices_chat.sql: Row Level Security
// and the get_chat_messages() function). This file only draws the page.
// Messages refresh every few seconds (simple polling) and also immediately after you send one.
(function () {
  if (!window.CMS) { console.warn('chat.js: app.js (window.CMS) was not loaded first'); return; }
  const { sb, esc, must, toast, friendly, view } = window.CMS;
  const byId = id => document.getElementById(id);
  const POLL_MS = 4000;
  const MAX_LEN = 1000;

  let timer = null, alive = false, busy = false, rerun = false, lastSig = '';

  const hhmm = d => new Date(d).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
  const dm = d => new Date(d).toLocaleDateString('en-GB', { day: '2-digit', month: 'short' });

  function stop() {
    alive = false;
    if (timer) { clearInterval(timer); timer = null; }
  }

  function lockedPage() {
    stop();
    view(`<div class="panel"><h2>Club chat</h2>
      <p>The club chat is open to <b>approved members</b> and club admins.</p>
      <p class="muted">Apply for membership under <i>My application</i>. When an admin approves it, the chat unlocks automatically.</p></div>`);
  }

  function bubble(m, meId, admin) {
    const mine = m.user_id === meId;
    const del = (mine || admin)
      ? `<button class="chat-del" data-id="${m.message_id}" title="Delete this message" aria-label="Delete this message">🗑</button>` : '';
    return `<div class="bubble${mine ? ' mine' : ''}">
      <div class="bubble-head"><b>${esc(m.sender_name)}</b>${m.sender_role === 'admin' ? ' <span class="badge-admin">admin</span>' : ''}
        <small class="muted">${dm(m.created_at)} ${hhmm(m.created_at)}</small>${del}</div>
      <div class="bubble-text">${esc(m.content)}</div></div>`;
  }

  function render(rows, force) {
    const box = byId('chatBox');
    if (!box) return;
    const sig = rows.map(m => m.message_id).join(',');
    if (!force && sig === lastSig) return;                 // nothing new: do not redraw (keeps scroll position)
    lastSig = sig;
    const nearBottom = box.scrollHeight - box.scrollTop - box.clientHeight < 80;
    const meId = window.CMS.user()?.id, admin = window.CMS.isAdmin();
    box.innerHTML = rows.length ? rows.map(m => bubble(m, meId, admin)).join('')
      : '<p class="muted pad">No messages yet. Say hello 👋</p>';
    box.querySelectorAll('.chat-del').forEach(b => b.onclick = () => removeMessage(Number(b.dataset.id)));
    if (nearBottom || force) box.scrollTop = box.scrollHeight;
  }

  async function refresh(force) {
    if (!alive) return;
    if (busy) { rerun = rerun || !!force; return; }       // a request is already running: remember to run once more
    busy = true;
    try {
      const { data, error } = await sb.rpc('get_chat_messages', { p_limit: 100 });
      if (!alive) return;
      if (error) {
        if (error.code === '42501') return lockedPage();   // lost access (e.g. membership changed)
        byId('chatNote') && (byId('chatNote').textContent = 'Could not refresh messages. Retrying…');
        return;
      }
      byId('chatNote') && (byId('chatNote').textContent = '');
      render(data, !!force);
    } finally {
      busy = false;
      if (rerun) { rerun = false; refresh(true); }
    }
  }

  async function removeMessage(id) {
    if (!confirm('Delete this message?')) return;
    try {
      const rows = must(await sb.from('chat_messages').delete().eq('message_id', id).select());
      if (!rows.length) throw new Error('You can only delete your own messages.');
      await refresh(true);
    } catch (e) { toast(friendly(e), 'err'); }
  }

  async function vChat() {
    stop();
    const first = await sb.rpc('get_chat_messages', { p_limit: 100 });
    if (first.error) {
      if (first.error.code === '42501') return lockedPage();
      throw first.error;
    }
    alive = true; busy = false; rerun = false; lastSig = '';
    view(`<div class="row"><h2>Club chat</h2><span class="muted">One shared room for all approved members and admins.</span></div>
      <div class="panel chat">
        <div id="chatBox" class="chat-box" role="log" aria-live="polite"></div>
        <p id="chatNote" class="muted chat-note"></p>
        <form id="chatForm" class="chat-form">
          <input id="chatInput" maxlength="${MAX_LEN}" placeholder="Write a message…" autocomplete="off" aria-label="Message">
          <button class="btn" id="chatSend">Send</button>
        </form>
      </div>`);
    render(first.data, true);
    window.CMS.onLeave(stop);
    timer = setInterval(() => refresh(false), POLL_MS);
    byId('chatForm').onsubmit = async e => {
      e.preventDefault();
      const input = byId('chatInput'), btn = byId('chatSend'), content = input.value.trim();
      if (!content) return;
      if (content.length > MAX_LEN) return toast(`A message can have at most ${MAX_LEN} characters.`, 'err');
      btn.disabled = true;
      try {
        must(await sb.from('chat_messages').insert({ content }));
        input.value = '';
        await refresh(true);
      } catch (err) { toast(friendly(err), 'err'); }
      finally { btn.disabled = false; input.focus(); }
    };
  }

  window.CMS.register('chat', vChat);
})();
