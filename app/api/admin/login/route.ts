import { NextResponse } from 'next/server';
import { validateCredentials, createToken, setSessionCookie } from '@/lib/admin-auth';

export async function POST(request: Request) {
  try {
    const { username, password } = await request.json();

    if (!validateCredentials(username, password)) {
      return NextResponse.json({ error: 'Invalid username or password' }, { status: 401 });
    }

    const token = createToken();
    // CHANGE: 2026-12-19 — fail closed when ADMIN_ACCESS_KEY is missing: createToken()
    // returns '' and setting an empty session cookie would look like a successful login.
    if (!token) {
      return NextResponse.json({ error: 'Admin access is not configured' }, { status: 503 });
    }
    await setSessionCookie(token);
    return NextResponse.json({ success: true, message: 'Logged in' });
  } catch {
    return NextResponse.json({ error: 'Invalid request' }, { status: 400 });
  }
}
