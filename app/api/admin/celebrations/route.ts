import { NextResponse } from 'next/server';
import { ObjectId } from 'mongodb';
import {
  getCelebrationsAdmin,
  addCelebration,
  updateCelebration,
  deleteCelebration,
} from '@/lib/mongodb-utils';
import { slugifyCelebration } from '@/lib/celebrations';

// CHANGE: 2026-12-24 — Admin CRUD for the Celebration Zone + Social Zone (awards, stories,
// social/video/audio posts) shown inside the public /about page and at /celebrations/<slug>.
// Auth is the deployment-wide middleware guard (same as /api/admin/news). Writes go to the shared
// `celebrations` collection; the public site reads it through its own 24h cache (long TTL only).

const KINDS = ['award', 'story', 'social'];
const MEDIA_TYPES = ['none', 'image', 'video', 'audio', 'embed'];

function sanitizeBody(body: any) {
  const title = String(body.title || '').trim();
  const slug = slugifyCelebration(body.slug || title);
  const kind = KINDS.includes(body.kind) ? body.kind : 'story';
  const mediaType = MEDIA_TYPES.includes(body.mediaType) ? body.mediaType : 'none';
  const keywords = Array.isArray(body.keywords)
    ? body.keywords.map((k: any) => String(k).trim()).filter(Boolean)
    : typeof body.keywords === 'string'
      ? body.keywords.split(',').map((k) => k.trim()).filter(Boolean)
      : [];

  return {
    title,
    slug,
    kind,
    category: String(body.category || (kind === 'award' ? 'Award' : kind === 'social' ? 'Social' : 'Story')).trim(),
    date: String(body.date || '').trim(),
    description: String(body.description || '').trim(),
    content: String(body.content || '').trim(),
    mediaType,
    mediaUrl: String(body.mediaUrl || '').trim(),
    coverImage: String(body.coverImage || '').trim(),
    embedUrl: String(body.embedUrl || '').trim(),
    externalUrl: String(body.externalUrl || '').trim(),
    platform: String(body.platform || '').trim(),
    link: String(body.link || '').trim(),
    linkLabel: String(body.linkLabel || '').trim(),
    seoTitle: String(body.seoTitle || '').trim(),
    seoDescription: String(body.seoDescription || '').trim(),
    keywords,
    featured: Boolean(body.featured),
    order: Number.isFinite(Number(body.order)) ? Number(body.order) : undefined,
  };
}

export async function GET() {
  try {
    const celebrations = await getCelebrationsAdmin();
    return NextResponse.json(celebrations);
  } catch (error) {
    console.error('Failed to fetch celebrations:', error);
    return NextResponse.json({ error: 'Failed to fetch celebrations' }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const data = sanitizeBody(body);
    if (!data.title) {
      return NextResponse.json({ error: 'Title is required' }, { status: 400 });
    }
    if (!data.slug) {
      return NextResponse.json({ error: 'A valid slug could not be generated from the title' }, { status: 400 });
    }

    if (body._id) {
      if (!ObjectId.isValid(String(body._id))) {
        return NextResponse.json({ error: 'Invalid ID format' }, { status: 400 });
      }
      await updateCelebration(String(body._id), data);
      return NextResponse.json({ message: 'Celebration updated successfully' });
    }

    const result = await addCelebration(data);
    return NextResponse.json({ message: 'Celebration created successfully', id: result.insertedId }, { status: 201 });
  } catch (error) {
    console.error('Failed to save celebration:', error);
    return NextResponse.json({ error: 'Failed to save celebration' }, { status: 500 });
  }
}

export async function DELETE(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const id = searchParams.get('id');
    if (!id) return NextResponse.json({ error: 'ID required' }, { status: 400 });
    if (!ObjectId.isValid(id)) return NextResponse.json({ error: 'Invalid ID format' }, { status: 400 });

    const result = await deleteCelebration(id);
    if (!result.deletedCount) return NextResponse.json({ error: 'Celebration not found' }, { status: 404 });
    return NextResponse.json({ message: 'Celebration deleted successfully' });
  } catch (error) {
    console.error('Failed to delete celebration:', error);
    return NextResponse.json({ error: 'Failed to delete celebration' }, { status: 500 });
  }
}
