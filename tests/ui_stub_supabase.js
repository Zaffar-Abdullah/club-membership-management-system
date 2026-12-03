// In-memory stand-in for supabase-js, ONLY for UI smoke tests (tests/*.mjs).
// It lets the browser tests run without a real Supabase project. It mimics the permission rules that the real
// database enforces (admin-only notices, approved-members-only chat), but the REAL rules are proven by the SQL tests
// in supabase/tests/ — this file only proves that the screens behave correctly when the database answers.
(function () {
  const db = {
    profiles: [{ id: 'a1', full_name: 'Club Admin', email: 'admin@example.test', phone: null, role: 'admin', created_at: 'x' }],
    membership_categories: [
      { category_id: 1, category_name: 'Regular Member', description: 'Standard', is_active: true },
      { category_id: 2, category_name: 'Student Member', description: null, is_active: true }],
    applications: [], certificates: [], admin_actions: [], notices: [], chat_messages: []
  };
  const pw = { 'admin@example.test': 'adminpass1' };
  let session = null; const listeners = []; let seq = 1000, aid = 0, nid = 0, mid = 0;
  const emit = ev => listeners.forEach(f => f(ev, session));
  const me = () => db.profiles.find(p => p.id === session?.user.id);
  const isAdmin = () => me()?.role === 'admin';
  const isMember = () => isAdmin() || db.applications.some(a => a.user_id === session?.user.id && a.status === 'approved');
  const denied = (m = 'permission denied') => ({ data: null, error: { code: '42501', message: m } });

  const view = () => db.applications.map(a => {
    const p = db.profiles.find(x => x.id === a.user_id), c = db.membership_categories.find(x => x.category_id === a.category_id),
      ct = db.certificates.find(x => x.application_id === a.application_id);
    return { application_id: a.application_id, user_id: a.user_id, full_name: p.full_name, email: p.email, phone: p.phone, category_id: c.category_id,
      category_name: c.category_name, status: a.status, motivation: a.motivation, admin_remark: a.admin_remark, submitted_at: a.submitted_at,
      reviewed_at: a.reviewed_at, certificate_no: ct?.certificate_no ?? null, issue_date: ct?.issue_date ?? null };
  });
  function rows(t) {
    if (t === 'v_application_details') { const v = view(); return isAdmin() ? v : v.filter(a => a.user_id === session.user.id); }
    if (t === 'applications') return isAdmin() ? db.applications : db.applications.filter(a => a.user_id === session.user.id);
    if (t === 'profiles') return isAdmin() ? db.profiles : db.profiles.filter(p => p.id === session.user.id);
    if (t === 'admin_actions') return isAdmin() ? db.admin_actions.map(a => ({ ...a, admin: { full_name: db.profiles.find(p => p.id === a.admin_user_id).full_name } })) : [];
    if (t === 'notices') return db.notices;
    if (t === 'chat_messages') return isMember() ? db.chat_messages : [];
    return db[t];
  }

  function doInsert(t, p) {
    if (t === 'applications') {
      if (db.applications.some(a => a.user_id === session.user.id && ['pending', 'approved'].includes(a.status))) return { data: null, error: { code: '23505', message: 'duplicate' } };
      db.applications.push({ application_id: ++aid, user_id: session.user.id, category_id: p.category_id, motivation: p.motivation, status: 'pending', admin_remark: null, submitted_at: new Date().toISOString(), reviewed_at: null });
      return { data: null, error: null };
    }
    if (t === 'notices') {
      if (!isAdmin()) return denied('new row violates row-level security policy for table "notices"');
      const title = String(p.title || '').trim(), body = String(p.body || '').trim();
      if (title.length < 3 || title.length > 150 || !body || body.length > 4000) return { data: null, error: { code: '23514', message: 'check constraint violated' } };
      db.notices.push({ notice_id: ++nid, title, body, is_pinned: !!p.is_pinned, author_id: session.user.id, created_at: new Date(Date.now() + nid).toISOString(), updated_at: null });
      return { data: null, error: null };
    }
    if (t === 'chat_messages') {
      if (!isMember()) return denied('new row violates row-level security policy for table "chat_messages"');
      const c = String(p.content || '').trim();
      if (!c || c.length > 1000) return { data: null, error: { code: '23514', message: 'check constraint violated' } };
      db.chat_messages.push({ message_id: ++mid, user_id: session.user.id, content: c, created_at: new Date().toISOString() });
      return { data: null, error: null };
    }
    return denied();
  }
  function doUpdate(t, r, q) {
    if (t === 'notices') {
      if (!isAdmin()) return { data: [], error: null };                  // RLS: 0 rows change, no error
      r.forEach(x => { Object.assign(x, q.payload); x.updated_at = new Date().toISOString(); });
    } else r.forEach(x => Object.assign(x, q.payload));
    return { data: q.one ? r[0] : r, error: null };
  }
  function doDelete(t, r) {
    if (t === 'notices') { if (!isAdmin()) return { data: [], error: null }; db.notices = db.notices.filter(x => !r.includes(x)); return { data: r, error: null }; }
    if (t === 'chat_messages') {
      const own = r.filter(x => x.user_id === session.user.id || isAdmin());
      db.chat_messages = db.chat_messages.filter(x => !own.includes(x)); return { data: own, error: null };
    }
    return { data: [], error: null };
  }

  function qb(t) {
    const q = { f: [], ord: null, lim: null, op: 'select', payload: null, one: false };
    const b = {
      select() { return b }, eq(k, v) { q.f.push([k, v]); return b }, order(k, o) { q.ord = [k, o]; return b }, limit(n) { q.lim = n; return b },
      insert(p) { q.op = 'insert'; q.payload = p; return b }, update(p) { q.op = 'update'; q.payload = p; return b }, delete() { q.op = 'delete'; return b },
      maybeSingle() { q.one = 'maybe'; return b }, single() { q.one = 'single'; return b },
      then(res, rej) {
        return Promise.resolve().then(() => {
          if (!session) return denied();
          if (q.op === 'insert') return doInsert(t, q.payload);
          let r = rows(t).filter(x => q.f.every(([k, v]) => String(x[k]) === String(v)));
          if (q.op === 'update') return doUpdate(t, r, q);
          if (q.op === 'delete') return doDelete(t, r);
          if (q.ord) r = [...r].sort((a, c) => String(a[q.ord[0]]) < String(c[q.ord[0]]) ? 1 : -1);
          if (q.lim) r = r.slice(0, q.lim);
          if (q.one) return { data: r[0] ?? null, error: null };
          return { data: r, error: null };
        }).then(res, rej);
      }
    };
    return b;
  }

  const rpc = async (name, a = {}) => {
    (window.__rpc = window.__rpc || {})[name] = (window.__rpc[name] || 0) + 1;   // call counter (tests check that polling stops)
    if (name === 'verify_certificate') {
      const c = db.certificates.find(x => x.certificate_no === a.p_certificate_no.toUpperCase()); if (!c) return { data: [], error: null };
      const ap = db.applications.find(x => x.application_id === c.application_id);
      return { data: [{ certificate_no: c.certificate_no, issue_date: c.issue_date, member_name: db.profiles.find(p => p.id === ap.user_id).full_name,
        category_name: db.membership_categories.find(x => x.category_id === ap.category_id).category_name, is_valid: ap.status === 'approved' }], error: null };
    }
    if (!session) return denied('Please log in');
    if (name === 'get_notices') {
      const out = db.notices.map(n => ({ ...n, author_name: db.profiles.find(p => p.id === n.author_id).full_name }))
        .sort((x, y) => (y.is_pinned - x.is_pinned) || (String(y.created_at) < String(x.created_at) ? -1 : 1));
      return { data: out, error: null };
    }
    if (name === 'get_chat_messages') {
      if (!isMember()) return denied('Chat is available to approved members only');
      const all = db.chat_messages.map(m => { const p = db.profiles.find(x => x.id === m.user_id); return { ...m, sender_name: p.full_name, sender_role: p.role }; });
      return { data: all.slice(-(a.p_limit || 100)), error: null };
    }
    if (!isAdmin()) return denied('Only an admin can do this');
    if (name === 'admin_dashboard_counts') {
      const s = x => db.applications.filter(a => a.status === x).length;
      return { data: [{ pending: s('pending'), approved: s('approved'), rejected: s('rejected'), total: db.applications.length, certificates: db.certificates.length }], error: null };
    }
    if (name === 'review_application') {
      const ap = db.applications.find(x => x.application_id === a.p_application_id);
      if (ap.status !== 'pending') return { data: null, error: { message: 'already reviewed' } };
      ap.status = a.p_status; ap.admin_remark = a.p_remark; ap.reviewed_at = new Date().toISOString();
      db.admin_actions.push({ action_id: db.admin_actions.length + 1, admin_user_id: session.user.id, application_id: ap.application_id, action: a.p_status, remarks: a.p_remark, action_date: new Date().toISOString() });
      let no = null; if (a.p_status === 'approved') { no = 'CMS-2026-0' + (++seq); db.certificates.push({ application_id: ap.application_id, certificate_no: no, issue_date: '2026-12-01' }); }
      return { data: no, error: null };
    }
    if (name === 'update_application_remark') { db.applications.find(x => x.application_id === a.p_application_id).admin_remark = a.p_remark; return { data: null, error: null }; }
    if (name === 'admin_update_member') { const p = db.profiles.find(x => x.id === a.p_user_id); p.full_name = a.p_full_name; p.phone = a.p_phone; return { data: null, error: null }; }
    return { data: null, error: { message: 'unknown rpc ' + name } };
  };

  const auth = {
    async signInWithPassword({ email, password }) {
      const p = db.profiles.find(x => x.email === email); if (!p || pw[email] !== password) return { data: {}, error: { message: 'Invalid login credentials' } };
      session = { user: { id: p.id } }; emit('SIGNED_IN'); return { data: { session }, error: null };
    },
    async signUp({ email, password, options }) {
      if (db.profiles.some(p => p.email === email)) return { data: {}, error: { message: 'User already registered' } };
      const id = 'u' + (db.profiles.length + 1);
      db.profiles.push({ id, full_name: options.data.full_name, email, phone: options.data.phone, role: 'member', created_at: 'x' }); pw[email] = password;
      session = { user: { id } }; emit('SIGNED_IN'); return { data: { session }, error: null };
    },
    async signOut() { session = null; emit('SIGNED_OUT'); return { error: null }; },
    onAuthStateChange(f) { listeners.push(f); return { data: { subscription: {} } }; },
    async getSession() { return { data: { session } }; }
  };
  window.__db = db;   // lets a test approve a member directly when it needs to
  window.supabase = { createClient: () => ({ auth, from: qb, rpc }) };
})();
