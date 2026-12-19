import { cookies } from 'next/headers';
// CHANGE: 2026-12-19 — security hardening: env-driven credentials (no hardcoded
// username/password), timing-safe compare, HMAC-signed token (no master key embedded).
// The token logic lives in lib/admin-guard.ts so middleware and routes verify the exact
// same format; this module only handles the Next cookie/session surface.
import { createAdminToken, verifyAdminToken, ADMIN_TOKEN_MAX_AGE_MS } from './admin-guard.ts';
import { validateAdminCredentials } from './admin-credentials.ts';

const TOKEN_COOKIE = '__admin_token';
const TOKEN_MAX_AGE = Math.floor(ADMIN_TOKEN_MAX_AGE_MS / 1000);

export function validateCredentials(username: string, password: string): boolean {
  return validateAdminCredentials(username, password);
}

export function createToken(): string {
  return createAdminToken();
}

export function verifyToken(token: string): boolean {
  return verifyAdminToken(token);
}

export async function setSessionCookie(token: string) {
  const cookieStore = await cookies();
  cookieStore.set(TOKEN_COOKIE, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'strict',
    path: '/',
    maxAge: TOKEN_MAX_AGE,
    priority: 'high',
  });
}

export async function clearSessionCookie() {
  const cookieStore = await cookies();
  cookieStore.delete(TOKEN_COOKIE);
}

export async function verifySessionFromCookie(): Promise<boolean> {
  const cookieStore = await cookies();
  const token = cookieStore.get(TOKEN_COOKIE)?.value;
  if (!token) return false;
  return verifyToken(token);
}

// Route-level authorization (defense-in-depth on top of the proxy). Accepts the
// x-admin-key header (cron/tests), the admin_key cookie, or the session token
// cookie. Used by the email queue endpoints so a bypassed/misconfigured proxy
// can never expose email sends.
export function isRequestAuthorized(request: Request): boolean {
  const masterKey = process.env.ADMIN_ACCESS_KEY;
  if (!masterKey) return false;

  const headerKey = request.headers.get('x-admin-key');
  if (headerKey && headerKey === masterKey) return true;

  const cookieHeader = request.headers.get('cookie') || '';
  for (const part of cookieHeader.split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const key = part.slice(0, idx).trim();
    if (key === 'admin_key' && part.slice(idx + 1).trim() === masterKey) return true;
    if (key === TOKEN_COOKIE) {
      const token = decodeURIComponent(part.slice(idx + 1).trim());
      if (verifyToken(token)) return true;
    }
  }

  return false;
}

export async function verifyAdmin(req: Request): Promise<boolean> {
  if (isRequestAuthorized(req)) return true
  return await verifySessionFromCookie()
}
