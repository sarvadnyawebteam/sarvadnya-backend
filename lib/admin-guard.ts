// CHANGE: 2026-10-06 — SP-4: admin-guard primitives extracted from proxy.ts so the LIVE
// middleware.ts can enforce them. proxy.ts was DORMANT on Next 15 (Next only reads
// middleware.ts; frontend AGENTS §10) — every /api/admin/* route here ran with ZERO auth.
// next/*-FREE on purpose (the lib/status-history.ts house pattern) so
// scripts/admin-guard-test.mjs exercises the real logic under plain `node` type
// stripping — middleware.ts itself cannot be imported by Node (its bare `next/server`
// import has no package "exports" for ESM resolution).
//
// Deliberate deltas vs proxy.ts (full rulings in the SP-4 ledger):
//  1. FAIL-CLOSED: proxy's isAdminRequest returned TRUE when ADMIN_ACCESS_KEY was unset —
//     a deployment missing the env var was wide open. This mirrors isRequestAuthorized()
//     in lib/admin-auth.ts, which was already fail-closed.
//  2. ADMIN_GUARD_EXEMPT: proxy would have 401'd POST /api/admin/login (no cookie exists
//     yet) and /api/admin/email/process (schedulers send `Authorization: Bearer`, not
//     admin cookies). Both flows never ran while proxy was dormant, so nobody noticed.
//     The set is pinned at exactly 2 entries by the test — additions are security decisions.
//  3. /api/admin/login is now behind the rate limiter (credential-stuffing brake); proxy
//     excluded the whole /api/admin/* prefix from limiting.
//  4. isAdminPath is segment-exact; proxy used startsWith('/admin'), which over-matched
//     public-looking paths such as '/administrator'.

const RATE_LIMIT = 60;
const RATE_WINDOW = 60_000;

// Paths the middleware guard must NOT block. Reasons documented above (delta 2).
export const ADMIN_GUARD_EXEMPT: ReadonlySet<string> = new Set([
  '/api/admin/login',        // the login POST carries no cookie yet
  '/api/admin/email/process' // route re-verifies admin session OR scheduler signature
]);

// Segment-exact (delta 4): '/administrator' and '/api/administrator' are public paths.
export function isAdminPath(pathname: string): boolean {
  return (
    pathname === '/admin' ||
    pathname.startsWith('/admin/') ||
    pathname === '/api/admin' ||
    pathname.startsWith('/api/admin/')
  );
}

// CHANGE: 2026-12-19 — token hardening. The old token embedded the master key in
// reversible base64url(JSON { s: ADMIN_ACCESS_KEY, t }) — anyone who obtained the
// cookie could decode the admin master key. The token is now an HMAC-SHA256-signed
// payload (base64url({t}) + '.' + hex signature) using ADMIN_ACCESS_KEY as the
// secret. The key never leaves the server. Legacy tokens (no dot) are rejected.
// SHA-256/HMAC are implemented in pure JS so this file stays sync, zero-dep and
// Edge-middleware-safe (no node:crypto import).
const SHA256_K = new Uint32Array([
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
  0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
  0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
  0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
  0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
  0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
]);

function utf8Bytes(input: string): Uint8Array {
  if (typeof TextEncoder !== 'undefined') return new TextEncoder().encode(input);
  // Fallback for old environments without TextEncoder.
  const encoded = unescape(encodeURIComponent(input));
  const out = new Uint8Array(encoded.length);
  for (let i = 0; i < encoded.length; i += 1) out[i] = encoded.charCodeAt(i);
  return out;
}

function sha256Bytes(bytes: Uint8Array): Uint8Array {
  const bitLen = bytes.length * 8;
  const paddedLen = (((bytes.length + 9) + 63) >> 6) << 6;
  const padded = new Uint8Array(paddedLen);
  padded.set(bytes);
  padded[bytes.length] = 0x80;
  const view = new DataView(padded.buffer);
  view.setUint32(paddedLen - 8, Math.floor(bitLen / 0x100000000), false);
  view.setUint32(paddedLen - 4, bitLen >>> 0, false);

  const h = new Uint32Array([
    0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19,
  ]);
  const w = new Uint32Array(64);

  for (let off = 0; off < paddedLen; off += 64) {
    for (let i = 0; i < 16; i += 1) w[i] = view.getUint32(off + i * 4, false);
    for (let i = 16; i < 64; i += 1) {
      const s0 = ((w[i - 15] >>> 7) | (w[i - 15] << 25)) ^ ((w[i - 15] >>> 18) | (w[i - 15] << 14)) ^ (w[i - 15] >>> 3);
      const s1 = ((w[i - 2] >>> 17) | (w[i - 2] << 15)) ^ ((w[i - 2] >>> 19) | (w[i - 2] << 13)) ^ (w[i - 2] >>> 10);
      w[i] = (w[i - 16] + s0 + w[i - 7] + s1) >>> 0;
    }
    let a = h[0], b = h[1], c = h[2], d = h[3], e = h[4], f = h[5], g = h[6], hh = h[7];
    for (let i = 0; i < 64; i += 1) {
      const S1 = ((e >>> 6) | (e << 26)) ^ ((e >>> 11) | (e << 21)) ^ ((e >>> 25) | (e << 7));
      const ch = (e & f) ^ (~e & g);
      const temp1 = (hh + S1 + ch + SHA256_K[i] + w[i]) >>> 0;
      const S0 = ((a >>> 2) | (a << 30)) ^ ((a >>> 13) | (a << 19)) ^ ((a >>> 22) | (a << 10));
      const maj = (a & b) ^ (a & c) ^ (b & c);
      const temp2 = (S0 + maj) >>> 0;
      hh = g; g = f; f = e; e = (d + temp1) >>> 0;
      d = c; c = b; b = a; a = (temp1 + temp2) >>> 0;
    }
    h[0] = (h[0] + a) >>> 0; h[1] = (h[1] + b) >>> 0; h[2] = (h[2] + c) >>> 0; h[3] = (h[3] + d) >>> 0;
    h[4] = (h[4] + e) >>> 0; h[5] = (h[5] + f) >>> 0; h[6] = (h[6] + g) >>> 0; h[7] = (h[7] + hh) >>> 0;
  }
  const out = new Uint8Array(32);
  const outView = new DataView(out.buffer);
  for (let i = 0; i < 8; i += 1) outView.setUint32(i * 4, h[i], false);
  return out;
}

function hmacSha256Hex(message: string, key: string): string {
  let keyBytes = utf8Bytes(key);
  if (keyBytes.length > 64) keyBytes = sha256Bytes(keyBytes);
  const ipad = new Uint8Array(64);
  const opad = new Uint8Array(64);
  for (let i = 0; i < 64; i += 1) {
    const b = i < keyBytes.length ? keyBytes[i] : 0;
    ipad[i] = b ^ 0x36;
    opad[i] = b ^ 0x5c;
  }
  const msg = utf8Bytes(message);
  const innerInput = new Uint8Array(64 + msg.length);
  innerInput.set(ipad);
  innerInput.set(msg, 64);
  const inner = sha256Bytes(innerInput);
  const outerInput = new Uint8Array(64 + 32);
  outerInput.set(opad);
  outerInput.set(inner, 64);
  const outer = sha256Bytes(outerInput);
  let hex = '';
  for (let i = 0; i < outer.length; i += 1) hex += outer[i].toString(16).padStart(2, '0');
  return hex;
}

export const ADMIN_TOKEN_MAX_AGE_MS = 86_400_000;

/** Create an HMAC-signed admin token (valid 24h). Returns '' when no key is configured. */
export function createAdminToken(now: number = Date.now()): string {
  const masterKey = process.env.ADMIN_ACCESS_KEY;
  if (!masterKey) return '';
  const payload = Buffer.from(JSON.stringify({ t: now }), 'utf-8').toString('base64url');
  return `${payload}.${hmacSha256Hex(payload, masterKey)}`;
}

/** Verify an HMAC-signed admin token. Legacy key-embedding tokens are rejected. */
export function verifyAdminToken(token: string): boolean {
  try {
    const masterKey = process.env.ADMIN_ACCESS_KEY;
    if (!masterKey || typeof token !== 'string') return false;
    const parts = token.split('.');
    if (parts.length !== 2) return false;
    const [payload, signature] = parts;
    if (!payload || !signature) return false;
    const expected = hmacSha256Hex(payload, masterKey);
    if (signature.length !== expected.length) return false;
    let diff = 0;
    for (let i = 0; i < signature.length; i += 1) {
      diff |= signature.charCodeAt(i) ^ expected.charCodeAt(i);
    }
    if (diff !== 0) return false;
    const parsed = JSON.parse(Buffer.from(payload, 'base64url').toString('utf-8'));
    const issuedAt = Number(parsed?.t);
    if (!Number.isFinite(issuedAt) || issuedAt <= 0) return false;
    const age = Date.now() - issuedAt;
    return age >= -60_000 && age < ADMIN_TOKEN_MAX_AGE_MS;
  } catch {
    return false;
  }
}

// Credential check over a plain Headers-like object (works with NextRequest.headers and
// the Headers tests construct). Cookie parsing mirrors isRequestAuthorized():
// `admin_key` compared raw; `__admin_token` URI-decoded then verified. FAIL-CLOSED
// (delta 1): no master key in env means NO request is trusted.
export function isAdminRequest(headers: { get(name: string): string | null }): boolean {
  const masterKey = process.env.ADMIN_ACCESS_KEY;
  if (!masterKey) return false;

  const headerKey = headers.get('x-admin-key');
  if (headerKey && headerKey === masterKey) return true;

  const cookieHeader = headers.get('cookie') || '';
  for (const part of cookieHeader.split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const key = part.slice(0, idx).trim();
    const value = part.slice(idx + 1).trim();
    if (key === 'admin_key' && value === masterKey) return true;
    if (key === '__admin_token' && verifyAdminToken(decodeURIComponent(value))) return true;
  }

  return false;
}

// 60 req / 60 s per IP (proxy port). Injectable `now` keeps the suite deterministic.
// retryAfterSec feeds the 429 Retry-After header. The Map is per-isolate, exactly as
// proxy.ts designed it (Vercel does not share middleware memory).
const rateLimitMap = new Map<string, { count: number; resetAt: number }>();

export function checkRateLimit(
  ip: string,
  now: number = Date.now()
): { limited: boolean; retryAfterSec: number } {
  let entry = rateLimitMap.get(ip);
  if (!entry || entry.resetAt <= now) {
    entry = { count: 0, resetAt: now + RATE_WINDOW };
    rateLimitMap.set(ip, entry);
  }
  entry.count += 1;

  if (entry.count > RATE_LIMIT) {
    return { limited: true, retryAfterSec: Math.max(1, Math.ceil((entry.resetAt - now) / 1000)) };
  }

  // Bound memory: purge expired entries once the map grows (proxy port).
  if (rateLimitMap.size > 1000) {
    const threshold = Date.now();
    for (const [key, val] of rateLimitMap) {
      if (val.resetAt < threshold) rateLimitMap.delete(key);
    }
  }

  return { limited: false, retryAfterSec: 0 };
}

// Content-Type gate for writes (proxy port): POST/PUT/PATCH must be JSON or multipart.
export function isUnsupportedWrite(method: string, contentType: string | null): boolean {
  if (!['POST', 'PUT', 'PATCH'].includes(method)) return false;
  const ct = contentType || '';
  return !ct.includes('multipart/form-data') && !ct.includes('application/json');
}