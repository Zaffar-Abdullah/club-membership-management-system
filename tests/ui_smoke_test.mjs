// UI smoke test for the 6 core features (register -> apply -> admin approves -> certificate -> verify).
// Runs in headless Chromium against tests/ui_stub_supabase.js (an in-memory stand-in for Supabase).
// Usage:  node tests/ui_smoke_test.mjs      (needs the "playwright" package: npm i -D playwright && npx playwright install chromium)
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
const br = await chromium.launch(); const pg = await br.newPage({ viewport: { width: 1100, height: 800 } });
const errs = [];
pg.on('pageerror', e => errs.push('pageerror: ' + e.message));
pg.on('console', m => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errs.push('console: ' + m.text()); });
await pg.route('**/supabase.js', r => r.fulfill({ contentType: 'text/javascript', body: stub }));
let failed = 0; const ok = (n, c) => { console.log((c ? 'PASS' : 'FAIL') + ': ' + n); if (!c) failed++; };
await pg.goto(`http://localhost:${port}/`);

// member registers and applies
await pg.click('[data-auth=register]'); await pg.fill('#rgName', 'Test Applicant'); await pg.fill('#rgPhone', '01711111111');
await pg.fill('#rgEmail', 't@example.test'); await pg.fill('#rgPw', 'password123'); await pg.click('#regBtn');
await pg.waitForSelector('#app:not([hidden])');
ok('register -> logged in as member', (await pg.textContent('#who')).includes('Test Applicant (member)'));
ok('member menu has no admin tabs', !(await pg.textContent('#nav')).includes('Dashboard'));
await pg.click('#apBtn');
ok('apply requires a category (browser validation blocks submit)', await pg.$eval('#apCat', e => !e.checkValidity()) && (await pg.$$('.chip.pending')).length === 0);
await pg.selectOption('#apCat', '2'); await pg.fill('#apWhy', 'I like it <b>x</b>'); await pg.click('#apBtn');
await pg.waitForSelector('.chip.pending'); ok('application shows Pending', true);
await pg.click('#logout'); await pg.waitForSelector('#auth:not([hidden])');

// admin logs in (wrong password first)
await pg.fill('#liEmail', 'admin@example.test'); await pg.fill('#liPw', 'wrong'); await pg.click('#loginBtn');
await pg.waitForFunction(() => document.querySelector('#authMsg').textContent.length > 0);
ok('wrong password shows an error', (await pg.textContent('#authMsg')).includes('Invalid'));
await pg.fill('#liPw', 'adminpass1'); await pg.click('#loginBtn'); await pg.waitForSelector('.tiles');
ok('admin dashboard: 1 pending', (await pg.textContent('.tile.pending b')) === '1');
await pg.click('[data-view=apps]'); await pg.waitForSelector('button[data-id]'); await pg.click('button[data-id]');
await pg.click('#rej'); ok('reject without remark is blocked', (await pg.textContent('#toast')).includes('remark'));
await pg.fill('#rv', 'Welcome!'); await pg.click('#apr'); await pg.waitForSelector('.chip.approved');
ok('approve shows certificate number', (await pg.textContent('#toast')).includes('CMS-2026-'));
await pg.click('[data-view=members]'); await pg.waitForSelector('button[data-u]');
ok('approved member is listed', (await pg.textContent('#list')).includes('Test Applicant'));
await pg.click('button[data-u]'); await pg.fill('#mfName', 'Test Applicant Edited'); await pg.click('#mfSave');
await pg.waitForSelector('#list td'); ok('member edit is saved', (await pg.textContent('#list')).includes('Edited'));
await pg.click('[data-view=audit]'); await pg.waitForSelector('#view table');
ok('audit log has rows', (await pg.$$('#view table tr')).length >= 2);
await pg.click('#logout'); await pg.waitForSelector('#auth:not([hidden])');

// member sees the result
await pg.fill('#liEmail', 't@example.test'); await pg.fill('#liPw', 'password123'); await pg.click('#loginBtn'); await pg.waitForSelector('.chip.approved');
ok('member sees Approved and the admin remark', (await pg.textContent('#view')).includes('Welcome!'));
await pg.click('[data-view=cert]'); await pg.waitForSelector('.cert');
const certText = await pg.textContent('.cert');
ok('certificate is drawn with name and number', certText.includes('Test Applicant Edited') && /CMS-2026-/.test(certText));
const no = certText.match(/CMS-2026-\d+/)[0];
await pg.click('#logout'); await pg.waitForSelector('#auth:not([hidden])');
await pg.click('[data-auth=verify]'); await pg.fill('#pvNo', no.toLowerCase()); await pg.click('#pvBtn'); await pg.waitForSelector('.verify.good');
ok('public verification: real certificate is valid', true);
await pg.fill('#pvNo', 'CMS-2026-99999'); await pg.click('#pvBtn'); await pg.waitForSelector('.verify.bad');
ok('public verification: fake number is rejected', true);
ok('no JavaScript errors', errs.length === 0); errs.forEach(e => console.log('  ' + e));
await br.close(); srv.close();
console.log(failed ? `\n${failed} check(s) FAILED` : '\nAll checks passed');
process.exit(failed ? 1 : 0);
