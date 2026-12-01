import { createRequire } from 'node:module'; const require=createRequire('/usr/lib/node_modules/'); 
let chromium; try{({chromium}=require('playwright'))}catch{({chromium}=(await import('playwright')))}
import fs from 'node:fs'; import http from 'node:http'; import path from 'node:path';
const root='/home/claude/club-membership-management-system/src';
const srv=http.createServer((q,s)=>{const f=path.join(root,q.url==='/'?'index.html':q.url.split('?')[0]);try{const b=fs.readFileSync(f);s.writeHead(200,{'content-type':f.endsWith('.js')?'text/javascript':f.endsWith('.css')?'text/css':'text/html'});s.end(b)}catch{s.writeHead(404);s.end()}}).listen(5588);
const stub=fs.readFileSync('/tmp/uitest/stub.js','utf8');
const br=await chromium.launch(); const pg=await br.newPage({viewport:{width:1100,height:800}});
const errs=[]; pg.on('pageerror',e=>errs.push('pageerror: '+e.message)); pg.on('console',m=>{if(m.type()==='error')errs.push('console: '+m.text())});
await pg.route('**/supabase.js',r=>r.fulfill({contentType:'text/javascript',body:stub}));
const ok=(n,c)=>{console.log((c?'PASS':'FAIL')+': '+n); if(!c) process.exitCode=1;};
await pg.goto('http://localhost:5588/');
// register
await pg.click('[data-auth=register]'); await pg.fill('#rgName','Test Applicant'); await pg.fill('#rgPhone','01711111111'); await pg.fill('#rgEmail','t@example.test'); await pg.fill('#rgPw','password123'); await pg.click('#regBtn');
await pg.waitForSelector('#app:not([hidden])'); ok('register -> logged in as member', (await pg.textContent('#who')).includes('Test Applicant (member)'));
ok('member nav has no admin tabs', !(await pg.textContent('#nav')).includes('Dashboard'));
// apply without category -> blocked by validation
await pg.click('#apBtn'); ok('apply requires category (native validation blocks submit)', await pg.$eval('#apCat',e=>!e.checkValidity()) && (await pg.$$('.chip.pending')).length===0);
await pg.selectOption('#apCat','2'); await pg.fill('#apWhy','I like it <b>x</b>'); await pg.click('#apBtn');
await pg.waitForSelector('.chip.pending'); ok('application shows Pending', true);
await pg.screenshot({path:'/tmp/uitest/member_pending.png'});
await pg.click('#logout'); await pg.waitForSelector('#auth:not([hidden])');
// admin
await pg.fill('#liEmail','admin@example.test'); await pg.fill('#liPw','wrong'); await pg.click('#loginBtn'); await pg.waitForFunction(()=>document.querySelector('#authMsg').textContent.length>0); ok('wrong password shows error', (await pg.textContent('#authMsg')).includes('Invalid'));
await pg.fill('#liPw','adminpass1'); await pg.click('#loginBtn'); await pg.waitForSelector('.tiles');
ok('admin dashboard: 1 pending', (await pg.textContent('.tile.pending b'))==='1');
await pg.click('[data-view=apps]'); await pg.waitForSelector('button[data-id]'); await pg.click('button[data-id]');
await pg.click('#rej'); ok('reject without remark blocked', (await pg.textContent('#toast')).includes('remark'));
await pg.fill('#rv','Welcome!'); await pg.click('#apr'); await pg.waitForSelector('.chip.approved');
ok('approved + certificate toast', (await pg.textContent('#toast')).includes('CMS-2026-'));
await pg.click('[data-view=members]'); await pg.waitForSelector('button[data-u]'); ok('member listed', (await pg.textContent('#list')).includes('Test Applicant'));
await pg.click('button[data-u]'); await pg.fill('#mfName','Test Applicant Edited'); await pg.click('#mfSave'); await pg.waitForSelector('#list td'); ok('member edit saved', (await pg.textContent('#list')).includes('Edited'));
await pg.click('[data-view=audit]'); await pg.waitForSelector('#view table'); ok('audit has rows', (await pg.$$('#view table tr')).length>=2);
await pg.screenshot({path:'/tmp/uitest/admin_audit.png'});
await pg.click('#logout'); await pg.waitForSelector('#auth:not([hidden])');
// member again
await pg.fill('#liEmail','t@example.test'); await pg.fill('#liPw','password123'); await pg.click('#loginBtn'); await pg.waitForSelector('.chip.approved');
ok('member sees Approved + remark', (await pg.textContent('#view')).includes('Welcome!'));
await pg.click('[data-view=cert]'); await pg.waitForSelector('.cert'); const certText=await pg.textContent('.cert'); ok('certificate rendered', certText.includes('Test Applicant Edited')&&/CMS-2026-/.test(certText));
const no=certText.match(/CMS-2026-\d+/)[0]; await pg.screenshot({path:'/tmp/uitest/cert.png'});
await pg.emulateMedia({media:'print'}); ok('print hides nav', !(await pg.isVisible('.top'))); await pg.emulateMedia({media:'screen'});
await pg.click('#logout'); await pg.waitForSelector('#auth:not([hidden])');
await pg.click('[data-auth=verify]'); await pg.fill('#pvNo',no.toLowerCase()); await pg.click('#pvBtn'); await pg.waitForSelector('.verify.good'); ok('public verify valid', true);
await pg.fill('#pvNo','CMS-2026-99999'); await pg.click('#pvBtn'); await pg.waitForSelector('.verify.bad'); ok('fake number rejected', true);
await pg.setViewportSize({width:380,height:760}); await pg.screenshot({path:'/tmp/uitest/mobile_auth.png'});
ok('no JS errors', errs.length===0); errs.forEach(e=>console.log('  '+e));
await br.close(); srv.close();
