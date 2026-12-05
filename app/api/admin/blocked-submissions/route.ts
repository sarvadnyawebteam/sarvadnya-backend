import { NextResponse } from 'next/server';
import { getCollection, serializeData } from '@/lib/mongodb-utils';

// CHANGE: 2026-12-05 — read-only audit list of submissions the contact blocklist filtered.
// The public form routes always save a blocked submission first (so no enquiry is lost) and
// set `blocked: true`; they never email the team. This route exposes those records to the
// admin panel. Auth is the deployment-wide middleware guard (nested convention).
export const dynamic = 'force-dynamic';

const DEFAULT_LIMIT = 20;
const MAX_LIMIT = 100;
const SORT_KEYS = ['createdAt', 'name', 'contact'];

function clampInt(raw: string | null, fallback: number, min: number, max: number): number {
  const parsed = Number(raw);
  if (!Number.isFinite(parsed)) return fallback;
  return Math.min(Math.max(Math.floor(parsed), min), max);
}

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);

    const page = clampInt(searchParams.get('page'), 1, 1, Number.MAX_SAFE_INTEGER);
    const limit = clampInt(searchParams.get('limit'), DEFAULT_LIMIT, 1, MAX_LIMIT);
    const search = (searchParams.get('search') || '').trim();
    const sortBy = SORT_KEYS.includes(searchParams.get('sortBy') || '')
      ? (searchParams.get('sortBy') as string)
      : 'createdAt';
    const sortDir = searchParams.get('sortDir') === 'asc' ? 1 : -1;

    const col = await getCollection('form_submissions');
    const filter: any = { blocked: true };

    // Same case-insensitive partial-match search as the submissions screen.
    if (search) {
      const term = search.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const regex = new RegExp(term, 'i');
      filter.$or = [
        { name: regex },
        { email: regex },
        { contact: regex },
        { contactNormalized: regex },
        { ip: regex },
        { service: regex },
        { description: regex },
        { destination: regex },
        { 'geo.country': regex },
        { 'geo.city': regex },
      ];
    }

    const [total, rows] = await Promise.all([
      col.countDocuments(filter),
      col
        .find(filter)
        .sort({ [sortBy]: sortDir, _id: -1 } as any)
        .skip((page - 1) * limit)
        .limit(limit)
        .toArray(),
    ]);

    return NextResponse.json({
      submissions: serializeData(rows),
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.max(1, Math.ceil(total / limit)),
      },
    });
  } catch (error) {
    console.error('Admin Blocked Submissions GET Error:', error);
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
  }
}
