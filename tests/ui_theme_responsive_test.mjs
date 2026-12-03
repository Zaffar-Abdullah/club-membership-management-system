// UI test for the page layout: one section at a time, Light/Dark theme toggle, and responsive layout.
// Runs in headless Chromium against tests/ui_stub_supabase.js.
// Usage:  node tests/ui_theme_responsive_test.mjs
// Optional: SHOTS=some/folder node tests/ui_theme_responsive_test.mjs   (also saves screenshots there)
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
const url = `http://localhost:${srv.address().port}/`;
const SHOTS = process.env.SHOTS; if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });
const br = await chromium.launch();
let failed = 0; const ok = (n, c) => { console.log((c ? 'PASS' : 'FAIL') + ': ' + n); if (!c) failed++; };
const errs = [];
async function newPage(opts = {}) {
  const ctx = await br.newContext({ viewport: { width: 1100, height: 800 }, ...opts });
  const pg = await ctx.newPage();
  pg.on('pageerror', e => errs.push('pageerror: ' + e.message));
  pg.on('console', m => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errs.push('console: ' + m.text()); });
  await pg.route('**/supabase.js', r => r.fulfill({ contentType: 'text/javascript', body: stub }));
  await pg.goto(url); return pg;
}
const bg = pg => pg.evaluate(() => getComputedStyle(document.body).backgroundColor);
const visible = (pg, sel) => pg.isVisible(sel);
const shot = (pg, name) => SHOTS ? pg.screenshot({ path: path.join(SHOTS, name + '.png') }) : null;

// ---------- 1. one section at a time (before login) ----------
let pg = await newPage();
ok('login tab: only the login form is visible', await visible(pg, '#loginForm') && !await visible(pg, '#regForm') && !await visible(pg, '#pubVerifyForm'));
await pg.click('[data-auth=register]');
ok('create-account tab: only the register form is visible', !await visible(pg, '#loginForm') && await visible(pg, '#regForm') && !await visible(pg, '#pubVerifyForm'));
await pg.click('[data-auth=verify]');
ok('verify tab: only the verify form is visible', !await visible(pg, '#loginForm') && !await visible(pg, '#regForm') && await visible(pg, '#pubVerifyForm'));
await pg.click('[data-auth=login]');

// ---------- 2. theme toggle ----------
const lightBg = 'rgb(246, 244, 238)', darkBg = 'rgb(18, 23, 20)';
await pg.close();
pg = await newPage({ colorScheme: 'light' });
ok('device prefers light -> light theme', await bg(pg) === lightBg);
ok('toggle button exists on the login card', (await pg.$('.auth-card .theme-toggle')) !== null);
await pg.click('.auth-card .theme-toggle');
ok('click -> dark theme', await bg(pg) === darkBg && await pg.getAttribute('html', 'data-theme') === 'dark');
await shot(pg, 'login_dark');
await pg.reload();
ok('choice is remembered after reload', await bg(pg) === darkBg);
await pg.click('.auth-card .theme-toggle');
ok('click again -> light theme', await bg(pg) === lightBg);
await pg.close();
pg = await newPage({ colorScheme: 'dark' });
ok('device prefers dark and nothing saved -> dark theme', await bg(pg) === darkBg);
await pg.click('.auth-card .theme-toggle');
ok('person can override the device: dark -> light', await bg(pg) === lightBg);
await pg.close();

// ---------- 3. after login only the chosen page is drawn ----------
pg = await newPage({ colorScheme: 'light' });
await pg.click('[data-auth=register]'); await pg.fill('#rgName', 'Layout Tester'); await pg.fill('#rgEmail', 'layout@example.test'); await pg.fill('#rgPw', 'password123'); await pg.click('#regBtn');
await pg.waitForSelector('#app:not([hidden])');
ok('after login the login screen is gone', !await visible(pg, '#auth') && await visible(pg, '#app'));
ok('theme toggle is also in the top bar after login', (await pg.$('header.top .theme-toggle')) !== null && await visible(pg, 'header.top .theme-toggle'));
await pg.selectOption('#apCat', '1'); await pg.click('#apBtn'); await pg.waitForSelector('.chip.pending');
for (const v of ['profile', 'cert']) {
  await pg.click(`[data-view=${v}]`); await pg.waitForTimeout(150);
  const t = await pg.textContent('#view');
  ok(`menu page "${v}" shows only its own content`, !t.includes('Log in') && !t.includes('Create account') && (await pg.$$('#view h2, #view h3')).length > 0);
}
await pg.click('#logout'); await pg.waitForSelector('#auth:not([hidden])');
ok('after logout the login form is shown again', await visible(pg, '#loginForm') && !await visible(pg, '#app'));
await pg.fill('#liEmail', 'admin@example.test'); await pg.fill('#liPw', 'adminpass1'); await pg.click('#loginBtn'); await pg.waitForSelector('.tiles');
await pg.click('[data-view=apps]'); await pg.waitForSelector('button[data-id]'); await pg.click('button[data-id]'); await pg.fill('#rv', 'ok'); await pg.click('#apr'); await pg.waitForSelector('.chip.approved');

// ---------- 4. responsive: no sideways page scroll on any size ----------
const sizes = [[360, 740], [414, 800], [768, 1024], [1024, 768], [1440, 900]];
const adminViews = ['dash', 'apps', 'members', 'audit'];
for (const [w, h] of sizes) {
  await pg.setViewportSize({ width: w, height: h });
  const bad = [];
  for (const v of adminViews) {
    await pg.click(`[data-view=${v}]`); await pg.waitForTimeout(120);
    const over = await pg.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    if (over > 1) bad.push(`${v}(+${over}px)`);
    if (w === 360) await shot(pg, `admin_${v}_360`);
  }
  ok(`${w}px wide: admin pages fit the screen${bad.length ? ' — overflow: ' + bad.join(', ') : ''}`, bad.length === 0);
}
await pg.setViewportSize({ width: 360, height: 740 });
await pg.click('[data-view=apps]'); await pg.waitForSelector('button[data-id]'); await pg.click('button[data-id]');
const dlg = await pg.evaluate(() => { const r = document.getElementById('dlg').getBoundingClientRect(); return r.left >= 0 && r.right <= window.innerWidth; });
ok('360px: review dialog stays inside the screen', dlg); await pg.click('#cls');
ok('360px: the menu can be scrolled sideways instead of breaking the layout', await pg.evaluate(() => { const n = document.getElementById('nav'); return getComputedStyle(n).overflowX === 'auto' || n.scrollWidth <= n.clientWidth; }));
await pg.click('#logout'); await pg.waitForSelector('#auth:not([hidden])');
await pg.fill('#liEmail', 'layout@example.test'); await pg.fill('#liPw', 'password123'); await pg.click('#loginBtn'); await pg.waitForSelector('.chip.approved');
for (const [w, h] of [[360, 740], [768, 1024]]) {
  await pg.setViewportSize({ width: w, height: h });
  const bad = [];
  for (const v of ['apply', 'cert', 'profile', 'verify']) {
    await pg.click(`[data-view=${v}]`); await pg.waitForTimeout(120);
    const over = await pg.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    if (over > 1) bad.push(`${v}(+${over}px)`);
  }
  ok(`${w}px wide: member pages fit the screen${bad.length ? ' — overflow: ' + bad.join(', ') : ''}`, bad.length === 0);
}
await pg.click('[data-view=cert]'); await shot(pg, 'certificate_360');
await pg.emulateMedia({ media: 'print' });
ok('print: menu and buttons are hidden, certificate is visible', !await visible(pg, 'header.top') && await visible(pg, '.cert'));
ok('no JavaScript errors', errs.length === 0); errs.forEach(e => console.log('  ' + e));
await br.close(); srv.close();
console.log(failed ? `\n${failed} check(s) FAILED` : '\nAll checks passed');
process.exit(failed ? 1 : 0);
