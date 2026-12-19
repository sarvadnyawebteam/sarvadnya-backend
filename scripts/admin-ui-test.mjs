// CHANGE: 2026-12-19 — deterministic UI regression suite for the admin panel shell.
// Covers the professional login screen, admin layout shell, sidebar accessibility and
// dashboard information density. Source-level only: no server, no DB, no browser.
import { readFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
let passed = 0;
let failed = 0;

function test(name, fn) {
  try {
    fn();
    console.log(`  ${name} ... PASS`);
    passed += 1;
  } catch (err) {
    console.log(`  ${name} ... FAIL — ${err.message}`);
    failed += 1;
  }
}
function assert(cond, msg) {
  if (!cond) throw new Error(msg || 'assertion failed');
}
function read(rel) {
  const p = join(ROOT, rel);
  assert(existsSync(p), `missing file: ${rel}`);
  return readFileSync(p, 'utf8');
}

console.log('\n🖥️  Admin UI regression (deterministic, source-level)\n');

const login = read('app/admin/login/page.tsx');
const layout = read('app/admin/layout.tsx');
const sidebar = read('app/admin/AdminSidebar.tsx');
const dashboard = read('app/admin/page.tsx');

console.log('🔐 Login screen');
test('login has accessible labels + autocomplete + required fields', () => {
  assert(/htmlFor="admin-username"/.test(login) && /id="admin-username"/.test(login));
  assert(/htmlFor="admin-password"/.test(login) && /id="admin-password"/.test(login));
  assert(/autoComplete="username"/.test(login) && /autoComplete="current-password"/.test(login));
  assert((login.match(/\brequired\b/g) || []).length >= 2);
});
test('login has password visibility toggle with aria-pressed', () => {
  assert(/showPassword/.test(login) && /aria-pressed=\{showPassword\}/.test(login));
  assert(/aria-label=\{showPassword \? 'Hide password' : 'Show password'\}/.test(login));
});
test('login error uses role=alert and aria-invalid wiring', () => {
  assert(/role="alert"/.test(login));
  assert(/aria-invalid=\{!!error\}/.test(login));
});
test('login has no hardcoded credentials or credential hints', () => {
  assert(!/admin@sarvadnya/.test(login));
  assert(!/value="sarvadnya"/.test(login));
});
test('login has loading state and back-to-site link', () => {
  assert(/Signing in/.test(login));
  assert(/href="\/"/.test(login) && /Back to website/.test(login));
});

console.log('🧭 Admin shell layout');
test('layout has skip link and main landmark', () => {
  assert(/href="#admin-main"/.test(layout));
  assert(/id="admin-main"/.test(layout));
});
test('layout maps page titles for every sidebar destination', () => {
  const sidebarHrefs = [...sidebar.matchAll(/href:\s*'(\/admin[^']*)'/g)].map((m) => m[1]);
  for (const href of sidebarHrefs) {
    if (href === '/admin/login') continue;
    assert(layout.includes(`'${href}'`), `layout PAGE_TITLES missing ${href}`);
  }
});
test('layout keeps client session check + secure badge + website link', () => {
  assert(/fetch\('\/api\/admin\/session'/.test(layout));
  assert(/Secure session/.test(layout));
  assert(/View website/.test(layout));
});

console.log('🧱 Sidebar');
test('sidebar has accessible nav + active state + focus styles', () => {
  assert(/aria-label="Admin navigation"/.test(sidebar));
  assert(/aria-current=\{active \? 'page' : undefined\}/.test(sidebar));
  assert(/focus-visible:ring/.test(sidebar));
});
test('sidebar has close aria-label, view-website link and sign out', () => {
  assert(/aria-label="Close navigation"/.test(sidebar));
  assert(/View Website/.test(sidebar));
  assert(/Sign Out/.test(sidebar) && /\/api\/admin\/logout/.test(sidebar));
});
test('sidebar keeps one blocking entry (merged blocklist)', () => {
  assert(sidebar.includes("href: '/admin/blocklist'"));
  assert(!sidebar.includes('/admin/blocked-submissions'));
});

console.log('📊 Dashboard');
test('dashboard has key tiles, refresh, activity pulse and UTM ranking', () => {
  assert(/Leads · 24h/.test(dashboard) && /Blocked leads/.test(dashboard));
  assert(/Refresh/.test(dashboard));
  assert(/Leads trend \(7 days\)/.test(dashboard));
  assert(/UTM ranking/.test(dashboard));
});
test('dashboard keeps recent leads, needs-attention and careers panels', () => {
  assert(/Recent leads/.test(dashboard));
  assert(/Needs attention/.test(dashboard));
  assert(/Careers/.test(dashboard));
});
test('dashboard shows cache freshness note and 60s cache copy', () => {
  assert(/60-second cache/.test(dashboard));
});
test('dashboard has no dead payments surfaces', () => {
  const code = dashboard.replace(/^\s*\/\/.*$/gm, '');
  assert(!/\/admin\/payments/.test(code));
  assert(!/recentOrders/.test(code));
});

console.log(`\n${failed === 0 ? '✅' : '❌'} Admin UI: ${passed} passed, ${failed} failed\n`);
if (failed > 0) process.exit(1);
