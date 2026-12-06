// Creates one login per team (from teams.txt) plus one admin login, on your Convex deployment.
// Run from the project folder:   npm run create-teams
// For the live (production) site: npm run create-teams -- --prod
// Writes credentials.csv: print it and hand each team its row.
import { execFileSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

const prod = process.argv.includes('--prod');
const ALPHA = 'abcdefghjkmnpqrstuvwxyz23456789'; // no look-alike characters
const pw = (n = 10) => Array.from(crypto.randomBytes(n), (b) => ALPHA[b % ALPHA.length]).join('');
const slug = (x) => x.toLowerCase().replace(/[^a-z0-9]+/g, '');

const names = fs.readFileSync('teams.txt', 'utf8').split(/\r?\n/).map((s) => s.trim()).filter((s) => s && !s.startsWith('#'));
if (names.length === 0) { console.error('teams.txt has no team names yet. Add one per line and run again.'); process.exit(1); }

const accounts = [{ username: 'admin', password: pw(12), role: 'admin' }];
const used = new Set(['admin']);
for (const name of names) {
  const username = slug(name);
  if (!username || used.has(username)) { console.log('Skipped', name, '- name is empty or too similar to another team'); continue; }
  used.add(username);
  accounts.push({ username, password: pw(), role: 'team', teamName: name });
}

// Runs the internal Convex function setup:createAccounts through the Convex CLI,
// which uses the deployment that `npx convex dev` set up (or --prod).
const cli = path.join('node_modules', 'convex', 'bin', 'main.js');
let out;
try {
  out = execFileSync(process.execPath,
    [cli, 'run', ...(prod ? ['--prod'] : []), 'setup:createAccounts', JSON.stringify({ accounts })],
    { encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'] });
} catch {
  console.error('\nCould not reach Convex. Run `npx convex dev` once first (it links this folder to your Convex project), then try again.');
  process.exit(1);
}
const results = JSON.parse(out.slice(out.indexOf('[')));

const rows = [['role', 'name_to_type_at_login', 'password']];
for (const a of accounts) {
  const r = results.find((x) => x.username === a.username);
  const label = a.role === 'admin' ? 'admin' : a.teamName;
  if (r?.ok) { rows.push([a.role, label, a.password]); console.log('Created', label); }
  else console.log(a.role === 'admin' ? 'Admin skipped:' : `Skipped ${label} -`, r?.error ?? 'unknown error');
}

if (rows.length === 1) { console.log('\nNothing new was created, so credentials.csv was left as it was.'); process.exit(0); }
// Never overwrite earlier passwords: a later run adds a new file next to the old one.
let file = 'credentials.csv';
for (let i = 2; fs.existsSync(file); i++) file = `credentials-${i}.csv`;
fs.writeFileSync(file, rows.map((r) => r.map((c) => `"${c}"`).join(',')).join('\n'));
console.log(`\nSaved ${file}. Keep it private.`);
