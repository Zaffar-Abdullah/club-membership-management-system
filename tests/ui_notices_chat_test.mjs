// UI test for Notices and Club Chat (admin-only publishing, approved-members-only chat, polling stops when you leave).
// Runs in headless Chromium against tests/ui_stub_supabase.js. The REAL permission rules are tested in
// supabase/tests/03_notices_chat_test.sql; this test checks that the screens react correctly.
// Usage:  node tests/ui_notices_chat_test.mjs
import { createRequire } from 'node:module';
import fs from 'node:fs'; import http from 'node:http'; import path from 'node:path';
import { fileURLToPath } from 'node:url';
const { chromium } = createRequire(import.meta.url)('playwright');
const root = fileURLToPath(new URL('../src', import.meta.url));
const stub = fs.readFileSync(fileURLToPath(new URL('./ui_stub_supabase.js', import.meta.url)), 'utf8');
const types = { '.js': 'text/javascript', '.css': 'text/css', '.html': 'text/html' };
const srv = http.createServer((q, s) => {
  const f = path.join(root, q.url === '/' ? 'index.html' : q.url.split('?')[0]);
  try { const b = fs.readFileSync(f); s.writeHead(200, { 'content-type': types[path.extname(f)] || 'text/plain' }); s.end(b); } catch { s.writeHead(404); s.end(); }
}).listen(0);
const port = srv.address().port;
const br = await chromium.launch(); const pg = await br.newPage({ viewport: { width: 1100, height: 900 } });
const errs = [];
pg.on('pageerror', e => errs.push('pageerror: ' + e.message));
pg.on('console', m => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errs.push('console: ' + m.text()); });
let dialogs = 0; pg.on('dialog', d => { dialogs++; d.accept(); });
await pg.route('**/supabase.js', r => r.fulfill({ contentType: 'text/javascript', body: stub }));
let failed = 0; const ok = (n, c) => { console.log((c ? 'PASS' : 'FAIL') + ': ' + n); if (!c) failed++; };
const text = sel => pg.textContent(sel);
const login = async (email, pw, wait) => { await pg.fill('#liEmail', email); await pg.fill('#liPw', pw); await pg.click('#loginBtn'); await pg.waitForSelector(wait); };
const logout = async () => { await pg.click('#logout'); await pg.waitForSelector('#auth:not([hidden])'); };
const open = async v => { await pg.click(`[data-view=${v}]`); };
await pg.goto(`http://localhost:${port}/`);

// ---------- a new member who is NOT approved ----------
await pg.click('[data-auth=register]'); await pg.fill('#rgName', 'Nadia Member'); await pg.fill('#rgEmail', 'nadia@example.test'); await pg.fill('#rgPw', 'password123'); await pg.click('#regBtn');
await pg.waitForSelector('#app:not([hidden])');
const nav = await text('#nav');
ok('member menu shows Notices and Chat', nav.includes('Notices') && nav.includes('Chat'));
await open('notices'); await pg.waitForSelector('#nsList');
ok('member sees NO publish form', (await pg.$('#nsForm')) === null);
ok('empty notice list message', (await text('#nsList')).includes('No notices have been published'));
await open('chat'); await pg.waitForSelector('#view .panel');
ok('not-approved member: chat is locked with an explanation', (await text('#view')).includes('approved members') && (await pg.$('#chatForm')) === null);
await pg.click('[data-view=apply]'); await pg.waitForSelector('#apCat'); await pg.selectOption('#apCat', '1'); await pg.click('#apBtn'); await pg.waitForSelector('.chip.pending');
await logout();

// ---------- admin: publish, pin, edit, delete notices ----------
await login('admin@example.test', 'adminpass1', '.tiles');
await open('notices'); await pg.waitForSelector('#nsForm');
ok('admin sees the publish form', true);
await pg.fill('#nsTitle', 'ab'); await pg.fill('#nsBody', 'text'); await pg.evaluate(() => document.getElementById('nsForm').requestSubmit());
ok('title shorter than 3 characters is refused', (await pg.$$('.notice')).length === 0);
await pg.fill('#nsTitle', 'General meeting'); await pg.fill('#nsBody', 'Sunday 5 pm in room 301.\nBring your ID card.'); await pg.click('#nsBtn');
await pg.waitForSelector('.notice'); ok('admin published a notice', (await text('#nsList')).includes('General meeting'));
await pg.fill('#nsTitle', 'Safety rules <img src=x onerror=alert(1)>'); await pg.fill('#nsBody', 'Read carefully <script>alert(2)</script>'); await pg.check('#nsPin'); await pg.click('#nsBtn');
await pg.waitForFunction(() => document.querySelectorAll('.notice').length === 2);
ok('pinned notice is listed first', (await text('.notice:first-child h3')).includes('Safety rules'));
ok('notice text is shown as text (no HTML injection)', (await pg.$('#nsList img')) === null && (await pg.$('#nsList script')) === null);
await pg.fill('#nsQ', 'meeting'); ok('search filters the list', (await pg.$$('.notice')).length === 1); await pg.fill('#nsQ', '');
await pg.click('.notice:nth-child(2) [data-act=edit]'); await pg.fill('#neTitle', 'General meeting (moved)'); await pg.click('#neSave');
await pg.waitForFunction(() => document.body.textContent.includes('(moved)'));
ok('edit is saved and marked edited', (await text('#nsList')).includes('General meeting (moved)') && (await text('#nsList')).includes('edited'));
await pg.click('.notice:nth-child(1) [data-act=pin]'); await pg.waitForFunction(() => !document.querySelector('.notice.pinned'));
ok('unpin works', (await pg.$('.notice.pinned')) === null);
await logout();

// ---------- admin approves the member (direct data change; approval itself is covered by ui_smoke_test) ----------
await login('nadia@example.test', 'password123', '#apCat, .chip');
await pg.evaluate(() => window.__db.applications.forEach(a => { a.status = 'approved'; a.reviewed_at = new Date().toISOString(); }));
await logout();

// ---------- approved member: read notices, chat ----------
await login('nadia@example.test', 'password123', '.chip.approved, #view');
await open('notices'); await pg.waitForSelector('#nsList .notice');
ok('member reads published notices with author name', (await text('#nsList')).includes('Posted by Club Admin'));
ok('member sees no Pin/Edit/Delete buttons', (await pg.$('[data-act]')) === null);
await open('chat'); await pg.waitForSelector('#chatForm');
ok('approved member: chat is open', true);
await pg.fill('#chatInput', 'Hello <b>everyone</b>'); await pg.click('#chatSend');
await pg.waitForSelector('.bubble.mine');
ok('sent message appears as mine, text is escaped', (await text('.bubble.mine')).includes('Hello <b>everyone</b>') && (await pg.$('.bubble b')) !== null && (await pg.$$('.bubble-text b')).length === 0);
await pg.fill('#chatInput', '   '); await pg.click('#chatSend');
ok('blank message is not sent', (await pg.$$('.bubble')).length === 1);
ok('member sees delete only on own message', (await pg.$$('.chat-del')).length === 1);

// polling: an admin message written in the background shows up without reloading
await pg.evaluate(() => window.__db.chat_messages.push({ message_id: 999, user_id: 'a1', content: 'Welcome from admin', created_at: new Date().toISOString() }));
await pg.waitForFunction(() => document.body.textContent.includes('Welcome from admin'), null, { timeout: 8000 });
ok('new message from someone else appears automatically (polling)', true);
ok('admin message shows an admin badge', (await pg.$('.badge-admin')) !== null);
ok('member cannot delete the admin message (only own delete button)', (await pg.$$('.chat-del')).length === 1);
const before = await pg.evaluate(() => window.__rpc.get_chat_messages);
await pg.waitForTimeout(4500);
const during = await pg.evaluate(() => window.__rpc.get_chat_messages);
ok('chat page keeps refreshing while open', during > before);
await open('notices'); await pg.waitForSelector('#nsList');
const left = await pg.evaluate(() => window.__rpc.get_chat_messages);
await pg.waitForTimeout(4800);
ok('refreshing STOPS after leaving the chat page', (await pg.evaluate(() => window.__rpc.get_chat_messages)) === left);
await open('chat'); await pg.waitForSelector('.chat-del');
await pg.click('.bubble.mine .chat-del'); await pg.waitForFunction(() => !document.querySelector('.bubble.mine'));
ok('member deleted own message (confirm dialog accepted)', dialogs >= 1);
await logout();

// ---------- admin moderation ----------
await login('admin@example.test', 'adminpass1', '.tiles');
await pg.evaluate(() => window.__db.chat_messages.push({ message_id: 1000, user_id: 'u2', content: 'Please delete me', created_at: new Date().toISOString() }));
await open('chat'); await pg.waitForSelector('#chatForm');
ok('admin sees delete on every message', (await pg.$$('.chat-del')).length === (await pg.$$('.bubble')).length);
await pg.click('.bubble:has-text("Please delete me") .chat-del'); await pg.waitForFunction(() => !document.body.textContent.includes('Please delete me'));
ok('admin deleted another user\'s message', true);
await open('notices'); await pg.waitForSelector('[data-act=del]'); const count0 = (await pg.$$('.notice')).length;
await pg.click('.notice:first-child [data-act=del]'); await pg.waitForFunction(n => document.querySelectorAll('.notice').length === n - 1, count0);
ok('admin deleted a notice', true);
ok('no JavaScript errors', errs.length === 0); errs.forEach(e => console.log('  ' + e));
await br.close(); srv.close();
console.log(failed ? `\n${failed} check(s) FAILED` : '\nAll checks passed');
process.exit(failed ? 1 : 0);
