import { NextResponse } from 'next/server';
import { serializeData } from '@/lib/mongodb-utils';
import {
  blockSubmissionContact,
  listBlockedContacts,
  normalizeSubmissionContact,
  unblockSubmissionContact,
} from '@/lib/submission-blocklist';

// CHANGE: 2026-12-04 — admin management for the contact blocklist. Blocked numbers are
// still accepted by the public form (saved for audit) but never forwarded to the team; the
// submitter receives a generic rejection email. Auth is the deployment-wide middleware
// guard, so no per-route auth is added (nested convention).
export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    const rows = await listBlockedContacts();
    return NextResponse.json({ contacts: serializeData(rows) });
  } catch (error) {
    console.error('Admin Blocklist GET Error:', error);
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const body = await request.json().catch(() => ({}));
    const rawContact = String((body as any)?.contact || '').trim();
    const reason = String((body as any)?.reason || '').trim();
    const normalized = normalizeSubmissionContact(rawContact);
    if (normalized.length < 6) {
      return NextResponse.json(
        { error: 'Enter a valid phone number (at least 6 digits).' },
        { status: 400 }
      );
    }
    const result = await blockSubmissionContact(normalized, {
      reason: reason || 'Blocked from admin panel',
      source: 'admin',
    });
    return NextResponse.json({ ok: true, ...result }, { status: result.created ? 201 : 200 });
  } catch (error) {
    console.error('Admin Blocklist POST Error:', error);
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
  }
}

export async function DELETE(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const id = searchParams.get('id') || searchParams.get('contact');
    if (!id) {
      return NextResponse.json({ error: 'id or contact is required' }, { status: 400 });
    }
    const result = await unblockSubmissionContact(id);
    if (result.removed === 0) {
      return NextResponse.json({ error: 'Not found' }, { status: 404 });
    }
    return NextResponse.json({ ok: true, removed: result.removed });
  } catch (error) {
    console.error('Admin Blocklist DELETE Error:', error);
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
  }
}
