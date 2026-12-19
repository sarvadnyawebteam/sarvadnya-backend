// CHANGE: 2026-12-19 — admin credentials are env-driven and fail-closed.
// WHY: lib/admin-auth.ts used to hardcode the admin username/password in source
// (`sarvadnya` / `admin@sarvadnya`). On a public admin subdomain a hardcoded
// credential is a critical risk: anyone reading the repo or an old build knows it,
// and rotating it needs a code deploy. This module is next/*-free so the guard test
// suite can exercise it under plain Node.
//
// Env contract:
//   ADMIN_USERNAME       required (no default username)
//   ADMIN_PASSWORD       required unless ADMIN_PASSWORD_HASH is set
//   ADMIN_PASSWORD_HASH  optional bcrypt hash (preferred in production)
//
// Comparison is timing-safe. Missing configuration always returns false.

import { timingSafeEqual } from 'node:crypto';
import bcrypt from 'bcryptjs';

function safeEqual(a: string, b: string): boolean {
  const left = Buffer.from(a, 'utf-8');
  const right = Buffer.from(b, 'utf-8');
  if (left.length !== right.length) return false;
  try {
    return timingSafeEqual(left, right);
  } catch {
    return false;
  }
}

export function validateAdminCredentials(
  username: unknown,
  password: unknown,
  env: Record<string, string | undefined> = process.env
): boolean {
  const expectedUsername = (env.ADMIN_USERNAME || '').trim();
  const expectedPassword = env.ADMIN_PASSWORD || '';
  const passwordHash = (env.ADMIN_PASSWORD_HASH || '').trim();

  // Fail closed: no username or no password material configured means no login.
  if (!expectedUsername) return false;
  if (!expectedPassword && !passwordHash) return false;

  const user = typeof username === 'string' ? username.trim() : '';
  const pass = typeof password === 'string' ? password : '';
  if (!user || !pass) return false;
  if (!safeEqual(user, expectedUsername)) return false;

  if (passwordHash) {
    try {
      return bcrypt.compareSync(pass, passwordHash);
    } catch {
      return false;
    }
  }
  return safeEqual(pass, expectedPassword);
}
