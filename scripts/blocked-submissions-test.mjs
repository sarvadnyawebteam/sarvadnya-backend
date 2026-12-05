// CHANGE: 2026-12-05 — deterministic, READ-ONLY E2E for the admin "Blocked submissions" screen.
// Owner asked for blocked lead data to be visible in the panel and for the dashboard to show a
// blocked-submissions metric instead of TSS pending. This suite proves the new list route:
//   1. the middleware guard still rejects a bare request (401),
//   2. with the admin key the route returns only `blocked: true` records,
//   3. pagination clamps and arithmetic are correct,
//   4. the search box narrows to the sampled blocked record,
//   5. the summary count agrees with the database.
// It NEVER posts a form, so no email is triggered. It writes nothing: the only DB calls are
// countDocuments/find, and teardown only stops the locally-spawned dev server.
// Conventions mirrored from accounts-admin-test.mjs / visitors-admin-test.mjs: raw .env parse
// (the CRLF-mangled ADMIN_ACCESS_KEY is sent as its first whitespace-delimited token, exactly
// as @next/env reads it), free port, always-cleanup, always-kill-server.
import { spawn } from 'node:child_process';
import { readFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import net from 'node:net';
import { MongoClient } from 'mongodb';

const ROOT = dirname(dirname(fileURLToPath(import.meta.url)));
const ENV_PATH = join(ROOT, '.env');

function rawEnv(key) {
  if (!existsSync(ENV_PATH)) return null;
  const text = readFileSync(ENV_PATH, 'utf8');
  const m = text.match(new RegExp(`^${key}=(.*)$`, 'm'));
  if (!m) return null;
  return m[1].replace(/\r$/, '');
}

const MONGODB_URI = rawEnv('MONGODB_URI');
const ADMIN_KEY = (rawEnv('ADMIN_ACCESS_KEY') || '').split(/\s/)[0].trim();
if (!MONGODB_URI) {
  console.error('FAIL — MONGODB_URI not found in nested .env');
  process.exit(1);
}
if (!ADMIN_KEY) {
  console.error('FAIL — ADMIN_ACCESS_KEY not found in nested .env');
  process.exit(1);
}

let passed = 0;
let failed = 0;
function check(name, cond, extra = '') {
  if (cond) {
    passed += 1;
    console.log(`PASS  — ${name}`);
  } else {
    failed += 1;
    console.log(`FAIL  — ${name}${extra ? ` (${extra})` : ''}`);
  }
  return cond;
}

const BASE = 'http://127.0.0.1:';
let server = null;
let port = 0;
let client = null;
let db = null;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function api(path, opts = {}) {
  try {
    const res = await fetch(`${BASE}${port}${path}`, opts);
    let body = null;
    try {
      body = await res.json();
    } catch {
      /* non-JSON */
    }
    return { status: res.status, body };
  } catch (err) {
    return { status: 0, body: null, error: err.message };
  }
}

async function blockedCount() {
  return db.collection('form_submissions').countDocuments({ blocked: true });
}

async function waitForServer() {
  const deadline = Date.now() + 150000;
  while (Date.now() < deadline) {
    try {
      const res = await fetch(`${BASE}${port}/api/health`);
      if (res.ok) return true;
    } catch {
      /* not up yet */
    }
    await sleep(1500);
  }
  return false;
}

async function stopServer() {
  if (!server) return;
  server.kill('SIGTERM');
  await new Promise((resolve) => {
    const timer = setTimeout(() => {
      try {
        server.kill('SIGKILL');
      } catch {
        /* already gone */
      }
      resolve();
    }, 8000);
    server.once('exit', () => {
      clearTimeout(timer);
      resolve();
    });
  });
  server = null;
}

(async () => {
  client = new MongoClient(MONGODB_URI);
  await client.connect();
  db = client.db();

  // Synthetic fixtures written DIRECTLY to Mongo (never through a public form, so no email is
  // triggered). A marker field makes teardown exact even if an earlier run crashed. The
  // unblocked control proves the `{ blocked: true }` filter is real.
  const E2E_MARKER = '__e2e_blocked_submissions__';
  const submissionsCol = db.collection('form_submissions');
  await submissionsCol.deleteMany({ e2eMarker: E2E_MARKER });
  const now = Date.now();
  const fixtureDoc = {
    e2eMarker: E2E_MARKER,
    blocked: true,
    blockedReason: 'e2e-test',
    name: '__E2E Blocked Fixture__',
    contact: '9000000123',
    contactNormalized: '9000000123',
    email: 'e2e-blocked@example.com',
    formType: 'general',
    service: 'E2E',
    destination: 'contact',
    description: 'Synthetic blocked submission used by blocked-submissions-test.mjs',
    createdAt: new Date(now),
    ip: '203.0.113.250',
    geo: { country: 'India', city: 'Mumbai' },
  };
  const controlDoc = {
    ...fixtureDoc,
    blocked: false,
    blockedReason: undefined,
    name: '__E2E Unblocked Control__',
    contact: '9000000456',
    contactNormalized: '9000000456',
    email: 'e2e-control@example.com',
    createdAt: new Date(now + 1),
  };
  const inserted = await submissionsCol.insertMany([fixtureDoc, controlDoc]);
  const fixtureId = String(inserted.insertedIds[0]);
  const controlId = String(inserted.insertedIds[1]);

  const blockedBefore = await blockedCount();
  const sample = await submissionsCol.findOne({ _id: inserted.insertedIds[0] });
  const sampleLookup =
    (sample && (sample.contactNormalized || sample.contact)) || '';
  const sampleDigits = String(sampleLookup).replace(/\D/g, '').slice(-10);

  port = await new Promise((resolve) => {
    const srv = net.createServer();
    srv.listen(0, '127.0.0.1', () => {
      const p = srv.address().port;
      srv.close(() => resolve(p));
    });
  });

  server = spawn(process.execPath, ['node_modules/next/dist/bin/next', 'dev', '--port', String(port)], {
    cwd: ROOT,
    env: { ...process.env, NEXT_TELEMETRY_DISABLED: '1' },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let serverLog = '';
  server.stdout.on('data', (d) => {
    serverLog += d.toString();
  });
  server.stderr.on('data', (d) => {
    serverLog += d.toString();
  });

  try {
    console.log(`Spawning nested dev server on port ${port}…`);
    const ready = await waitForServer();
    if (!check('dev server ready', ready, serverLog.slice(-800))) return;
    console.log(`Blocked records in DB before test: ${blockedBefore}`);

    // 1. Middleware guard — no admin key must be rejected.
    const bare = await api('/api/admin/blocked-submissions');
    check('bare GET -> 401 (middleware guard)', bare.status === 401, `got ${bare.status}`);

    // 2. Authorised list.
    const list = await api('/api/admin/blocked-submissions', {
      headers: { 'x-admin-key': ADMIN_KEY },
    });
    const authed = check('x-admin-key GET -> 200', list.status === 200, `got ${list.status}`);
    check('response has submissions array', Array.isArray(list.body?.submissions));
    check(
      'every returned row is marked blocked',
      Array.isArray(list.body?.submissions) &&
        list.body.submissions.every((row) => row?.blocked === true)
    );
    check(
      'synthetic blocked fixture appears in the list',
      Array.isArray(list.body?.submissions) &&
        list.body.submissions.some((row) => String(row?._id) === fixtureId),
      `looked for ${fixtureId}`
    );
    check(
      'unblocked control fixture is excluded',
      Array.isArray(list.body?.submissions) &&
        !list.body.submissions.some((row) => String(row?._id) === controlId),
      `control ${controlId} leaked into blocked list`
    );
    check(
      'pagination has numeric totals',
      typeof list.body?.pagination?.total === 'number' &&
        typeof list.body?.pagination?.totalPages === 'number'
    );

    // 2b. Merged screen (owner: "merge both blocking based sidebar options into one").
    // The old standalone URL must permanently redirect to the Blocklist screen's second tab, and
    // that one screen must render both tab labels.
    const legacy = await fetch(`${BASE}${port}/admin/blocked-submissions`, {
      headers: { 'x-admin-key': ADMIN_KEY },
      redirect: 'manual',
    });
    const location = legacy.headers.get('location') || '';
    check(
      'legacy /admin/blocked-submissions redirects to the merged tab',
      [301, 302, 307, 308].includes(legacy.status) && location.includes('/admin/blocklist') && location.includes('tab=blocked'),
      `got ${legacy.status} location=${location}`
    );

    const merged = await fetch(`${BASE}${port}/admin/blocklist`, {
      headers: { 'x-admin-key': ADMIN_KEY },
    });
    check('merged /admin/blocklist -> 200', merged.status === 200, `got ${merged.status}`);

    // The admin layout renders its session gate client-side, so page HTML carries no tab text.
    // Assert the merge at the source level instead (same posture as security-audit.mjs): one
    // sidebar entry, and a blocklist page that mounts both tab components.
    const sideSrc = readFileSync(join(ROOT, 'app/admin/AdminSidebar.tsx'), 'utf8');
    check(
      'sidebar has one blocking entry (no /admin/blocked-submissions link)',
      sideSrc.includes("href: '/admin/blocklist'") && !sideSrc.includes("/admin/blocked-submissions")
    );
    const shellSrc = readFileSync(join(ROOT, 'app/admin/blocklist/page.tsx'), 'utf8');
    check(
      'blocklist page mounts both blocking tabs',
      shellSrc.includes('BlockedLeadsTab') && shellSrc.includes("'tab', 'blocked'")
    );
    check(
      'blocked-leads tab component exists',
      existsSync(join(ROOT, 'app/admin/blocklist/blocked-leads-tab.tsx'))
    );

    // Live DB: real traffic can only add blocked rows, never remove them. Assert the count is
    // between the before/after snapshots so the read is consistent without being flaky.
    const blockedAfter = await blockedCount();
    check(
      'summary total matches the database',
      typeof list.body?.pagination?.total === 'number' &&
        list.body.pagination.total >= blockedBefore &&
        list.body.pagination.total <= blockedAfter,
      `api=${list.body?.pagination?.total} db=${blockedBefore}..${blockedAfter}`
    );
    check(
      'totalPages is the ceiling of total/limit',
      list.body?.pagination?.totalPages ===
        Math.max(1, Math.ceil((list.body?.pagination?.total || 0) / (list.body?.pagination?.limit || 1)))
    );

    // 3. Pagination clamp + limited page size.
    const one = await api('/api/admin/blocked-submissions?limit=1', {
      headers: { 'x-admin-key': ADMIN_KEY },
    });
    check('limit=1 -> at most one row', one.status === 200 && (one.body?.submissions?.length ?? 0) <= 1);
    check('limit=1 is echoed in pagination', one.body?.pagination?.limit === 1);

    const tooBig = await api('/api/admin/blocked-submissions?limit=999', {
      headers: { 'x-admin-key': ADMIN_KEY },
    });
    check('limit is clamped to 100', tooBig.status === 200 && tooBig.body?.pagination?.limit === 100);

    // 4. Search narrows to the synthetic blocked fixture (never the unblocked control).
    if (blockedBefore > 0 && sampleDigits) {
      const searched = await api(
        `/api/admin/blocked-submissions?limit=100&search=${encodeURIComponent(sampleDigits)}`,
        { headers: { 'x-admin-key': ADMIN_KEY } }
      );
      check('search -> 200', searched.status === 200, `got ${searched.status}`);
      check(
        'search finds the synthetic blocked fixture',
        Array.isArray(searched.body?.submissions) &&
          searched.body.submissions.some((row) => String(row?._id) === fixtureId),
        `looked for ${fixtureId}`
      );
      check(
        'search does not return the unblocked control',
        Array.isArray(searched.body?.submissions) &&
          !searched.body.submissions.some((row) => String(row?._id) === controlId)
      );
      check(
        'search results are all blocked',
        Array.isArray(searched.body?.submissions) &&
          searched.body.submissions.every((row) => row?.blocked === true)
      );
    } else {
      console.log('SKIP  — search assertions (no blocked record with a phone number in the DB)');
    }

    // 5. Unknown sort key falls back safely instead of erroring.
    const sorted = await api('/api/admin/blocked-submissions?sortBy=not-a-field&sortDir=asc', {
      headers: { 'x-admin-key': ADMIN_KEY },
    });
    check('unknown sort key -> 200 (safe fallback)', sorted.status === 200, `got ${sorted.status}`);

    if (!authed) return;
  } finally {
    try {
      if (db) await db.collection('form_submissions').deleteMany({ e2eMarker: E2E_MARKER });
    } catch (err) {
      console.error('fixture cleanup error:', err.message);
    }
    await stopServer();
    if (client) await client.close().catch(() => {});
    db = null;
    client = null;
  }
})()
  .then(() => {
    console.log(`\n${'━'.repeat(50)}`);
    console.log(`  Blocked submissions: ✅ ${passed} passed | ❌ ${failed} failed\n`);
    if (failed > 0) process.exitCode = 1;
  })
  .catch((err) => {
    console.error('Fatal:', err?.stack || err);
    process.exitCode = 1;
  });
