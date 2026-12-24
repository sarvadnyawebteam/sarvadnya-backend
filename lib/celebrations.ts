// CHANGE: 2026-12-24 — Hand-ported Celebration Zone / Social Zone type for the admin panel.
// The public site owns the canonical type in lib/celebrations.ts; the two repos drift, so this
// copy is kept intentionally small and only covers what the admin form edits.
export type CelebrationKind = 'award' | 'story' | 'social';
export type CelebrationMediaType = 'none' | 'image' | 'video' | 'audio' | 'embed';

export type CelebrationItem = {
  id?: string;
  _id?: string;
  slug: string;
  title: string;
  kind: CelebrationKind;
  category: string;
  date?: string;
  description: string;
  content: string;
  mediaType: CelebrationMediaType;
  mediaUrl?: string;
  coverImage?: string;
  embedUrl?: string;
  externalUrl?: string;
  platform?: string;
  link?: string;
  linkLabel?: string;
  seoTitle?: string;
  seoDescription?: string;
  keywords?: string[];
  featured?: boolean;
  order?: number;
  createdAt?: string;
  updatedAt?: string;
};

export function slugifyCelebration(input: string): string {
  return String(input || '')
    .toLowerCase()
    .trim()
    .replace(/['"]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80);
}
