#!/usr/bin/env node
// create-demo-auth-users.mjs — creates demo Auth users through the Supabase Auth Admin API.
//
// SAFETY
//  * Runs on YOUR computer only. The service_role key is read from an environment variable,
//    is never printed, never written to a file, and must never be committed or put in frontend code.
//  * Default mode is DRY RUN (no network). Add --apply to really create users.
//  * Idempotent: users that already exist are skipped, nothing is overwritten or deleted.
//  * Each user gets a different random password, written ONLY to a local credentials file
//    (outside Git, mode 600). Passwords are never printed.
//  * Users are created with email_confirm=true, so no confirmation e-mail is sent to anyone.
//
// USAGE (Node 18+; no npm install needed)
//   export SUPABASE_URL="https://YOUR-REF.supabase.co"
//   export SUPABASE_SERVICE_ROLE_KEY="...secret key from Dashboard > Settings > API..."
//   node scripts/create-demo-auth-users.mjs                      # dry run: validates the CSV
//   node scripts/create-demo-auth-users.mjs --apply              # create the users
//   node scripts/create-demo-auth-users.mjs --apply --csv other.csv --out local-data/creds.csv
//   node scripts/create-demo-auth-users.mjs --verify             # only count how many of the CSV users exist
//   node scripts/create-demo-auth-users.mjs --apply --sql local-data/<seed>.sql   # also cross-check seed e-mails
import { readFileSync, writeFileSync, existsSync, chmodSync, mkdirSync } from 'node:fs';
import { randomInt } from 'node:crypto';
import { dirname } from 'node:path';

const args = process.argv.slice(2);
const flag = n => args.includes(n);
const opt = (n, d) => { const i = args.indexOf(n); return i >= 0 && args[i + 1] ? args[i + 1] : d; };
const APPLY = flag('--apply'), VERIFY = flag('--verify');
const CSV = opt('--csv', 'local-data/ice_batch_242_demo_auth_users_university_emails.csv');
const OUT = opt('--out', 'local-data/demo_credentials_PRIVATE.csv');
const SQL = opt('--sql', null);
const EXPECTED = Number(opt('--expect', 60));

const die = m => { console.error('ERROR: ' + m); process.exit(1); };

// ---------- 1. read + validate the CSV (no network) ----------
function parseCsvLine(line) {
  const out = []; let cur = '', q = false;
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (q) { if (c === '"' && line[i + 1] === '"') { cur += '"'; i++; } else if (c === '"') q = false; else cur += c; }
    else if (c === '"') q = true; else if (c === ',') { out.push(cur); cur = ''; } else cur += c;
  }
  out.push(cur); return out.map(s => s.trim());
}
if (!existsSync(CSV)) die(`CSV not found: ${CSV}`);
const lines = readFileSync(CSV, 'utf8').replace(/^﻿/, '').split(/\r?\n/).filter(l => l.trim());
const header = parseCsvLine(lines[0]).map(h => h.toLowerCase());
const iE = header.indexOf('email'), iN = header.indexOf('full_name'), iS = header.indexOf('student_id');
if (iE < 0 || iN < 0) die('CSV must have columns: email, full_name (student_id optional)');
const users = lines.slice(1).map(l => parseCsvLine(l)).map(c => ({
  email: (c[iE] || '').toLowerCase(), full_name: c[iN] || '', student_id: iS >= 0 ? c[iS] : '' }));

const problems = [], seen = new Set();
users.forEach((u, k) => {
  const row = k + 2;
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(u.email)) problems.push(`row ${row}: invalid email "${u.email}"`);
  if (seen.has(u.email)) problems.push(`row ${row}: duplicate email ${u.email}`); seen.add(u.email);
  if (u.full_name.replace(/\s/g, '').length < 2) problems.push(`row ${row}: full_name too short for ${u.email}`);
});
if (users.length !== EXPECTED) problems.push(`expected ${EXPECTED} users but CSV has ${users.length}`);
if (SQL) {
  if (!existsSync(SQL)) die(`SQL not found: ${SQL}`);
  const head = readFileSync(SQL, 'utf8').split('as x(email)')[0];
  const sqlMails = new Set([...head.matchAll(/\('([^']+@[^']+)'\)/g)].map(m => m[1].toLowerCase()));
  for (const e of seen) if (!sqlMails.has(e)) problems.push(`in CSV but not in SQL: ${e}`);
  for (const e of sqlMails) if (!seen.has(e)) problems.push(`in SQL but not in CSV: ${e}`);
}
console.log(`CSV: ${users.length} users read from ${CSV}`);
const nonUni = users.filter(u => !u.email.endsWith('@diu.edu.bd')).map(u => u.email);
if (nonUni.length) console.log(`NOTE: non-university address(es): ${nonUni.join(', ')}`);
if (problems.length) { problems.forEach(p => console.error(' - ' + p)); die('CSV validation failed; nothing was created.'); }
console.log('CSV validation: OK');
if (!APPLY && !VERIFY) { console.log('DRY RUN: no network call made. Re-run with --apply to create the users.'); process.exit(0); }

// ---------- 2. connect settings ----------
const URL_ = (process.env.SUPABASE_URL || '').replace(/\/+$/, '');
const KEY = process.env.SUPABASE_SERVICE_ROLE_KEY || '';
if (!/^https:\/\/[a-z0-9-]+\.supabase\.co$/.test(URL_) && !process.env.ALLOW_CUSTOM_URL)
  die('SUPABASE_URL must look like https://<project-ref>.supabase.co');
if (!KEY) die('Set SUPABASE_SERVICE_ROLE_KEY in your shell (never in a file that goes to Git).');
const H = { apikey: KEY, Authorization: `Bearer ${KEY}`, 'Content-Type': 'application/json' };

async function listAllEmails() {
  const emails = new Set();
  for (let page = 1; page < 50; page++) {
    const r = await fetch(`${URL_}/auth/v1/admin/users?page=${page}&per_page=200`, { headers: H });
    if (!r.ok) die(`Cannot list users (HTTP ${r.status}). Is the service_role key correct?`);
    const j = await r.json(); const arr = Array.isArray(j) ? j : j.users || [];
    arr.forEach(u => u.email && emails.add(u.email.toLowerCase()));
    if (arr.length < 200) break;
  }
  return emails;
}

if (VERIFY) {
  const have = await listAllEmails();
  const present = users.filter(u => have.has(u.email)).length;
  console.log(`VERIFY: ${present}/${users.length} CSV users exist in Auth.`);
  process.exit(present === users.length ? 0 : 2);
}

// ---------- 3. create users ----------
const ALPHA = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789';
const SYMB = '!@#$%&*?';
const pick = s => s[randomInt(s.length)];
function genPassword() {
  let p = ''; for (let i = 0; i < 14; i++) p += pick(ALPHA);
  return p.slice(0, 7) + pick(SYMB) + pick('23456789') + p.slice(7);
}
const sleep = ms => new Promise(r => setTimeout(r, ms));

const existing = await listAllEmails();
const created = [], skipped = [], failed = [];
for (const u of users) {
  if (existing.has(u.email)) { skipped.push(u.email); continue; }
  const password = genPassword();
  let r;
  try {
    r = await fetch(`${URL_}/auth/v1/admin/users`, { method: 'POST', headers: H,
      body: JSON.stringify({ email: u.email, password, email_confirm: true, user_metadata: { full_name: u.full_name } }) });
  } catch (e) { failed.push(`${u.email}: network error ${e.message}`); continue; }
  if (r.ok) created.push({ ...u, password });
  else {
    const t = await r.text();
    if (r.status === 422 && /already|exists|registered/i.test(t)) skipped.push(u.email);
    else failed.push(`${u.email}: HTTP ${r.status} ${t.slice(0, 120)}`);
  }
  await sleep(150);            // stay well below Auth rate limits
}

// credentials are saved BEFORE the summary, so a crash can never lose passwords of created users
if (created.length) {
  mkdirSync(dirname(OUT), { recursive: true });
  const esc = s => `"${String(s).replace(/"/g, '""')}"`;
  const body = ['email,full_name,student_id,password',
    ...created.map(c => [c.email, c.full_name, c.student_id, c.password].map(esc).join(','))].join('\n') + '\n';
  writeFileSync(OUT, body, { mode: 0o600 }); try { chmodSync(OUT, 0o600); } catch {}
  console.log(`Passwords for NEW users saved to ${OUT} (keep private, never commit).`);
}
console.log(`Created: ${created.length} | Already existed (skipped): ${skipped.length} | Failed: ${failed.length}`);
failed.forEach(f => console.error(' - ' + f));
const final = await listAllEmails();
const present = users.filter(u => final.has(u.email)).length;
console.log(`Auth now contains ${present}/${users.length} of the CSV users.`);
if (present === users.length) console.log('NEXT: create the admin (docs/ADMIN_BOOTSTRAP.md), then run the seed SQL in the SQL Editor.');
process.exit(failed.length || present !== users.length ? 2 : 0);
