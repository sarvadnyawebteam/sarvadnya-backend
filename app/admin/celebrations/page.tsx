'use client';

import React, { useState, useEffect } from 'react';
import { uploadFileChunked } from '@/lib/uploadClient';
import type { CelebrationItem, CelebrationKind, CelebrationMediaType } from '@/lib/celebrations';

// CHANGE: 2026-12-24 — Admin screen for the Celebration Zone + Social Zone shown inside the
// public /about page and at /celebrations/<slug>. Mirrors the News admin pattern (GET/POST/DELETE
// /api/admin/celebrations) and reuses the chunked Vercel Blob uploader for photos, videos and
// audio. The public site caches this data for 24 hours (long TTL only), so a note tells the
// operator edits appear after the cache expires.

const inputClass =
  'w-full p-3.5 bg-slate-50 rounded-2xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-[#006569] text-sm';
const labelClass = 'block text-[10px] font-black uppercase tracking-widest text-slate-500 mb-1.5';

const EMPTY_ITEM: Partial<CelebrationItem> = {
  title: '',
  slug: '',
  kind: 'story',
  category: 'Story',
  date: new Date().toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' }),
  description: '',
  content: '',
  mediaType: 'image',
  mediaUrl: '',
  coverImage: '',
  embedUrl: '',
  externalUrl: '',
  platform: '',
  seoTitle: '',
  seoDescription: '',
  featured: false,
  order: 10,
};

export default function AdminCelebrations() {
  const [items, setItems] = useState<CelebrationItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [editingItem, setEditingItem] = useState<Partial<CelebrationItem> | null>(null);
  const [keywordsText, setKeywordsText] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [uploadingField, setUploadingField] = useState<string | null>(null);

  useEffect(() => {
    fetchItems();
  }, []);

  const fetchItems = async () => {
    try {
      const res = await fetch('/api/admin/celebrations');
      const data = await res.json();
      setItems(Array.isArray(data) ? data : []);
    } catch (err) {
      console.error(err);
      setError('Could not load celebrations.');
    } finally {
      setLoading(false);
    }
  };

  const openEditor = (item: Partial<CelebrationItem>) => {
    setError(null);
    setEditingItem(item);
    setKeywordsText(Array.isArray(item.keywords) ? item.keywords.join(', ') : '');
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingItem) return;
    setSaving(true);
    setError(null);
    try {
      const payload = {
        ...editingItem,
        keywords: keywordsText.split(',').map((k) => k.trim()).filter(Boolean),
      };
      const res = await fetch('/api/admin/celebrations', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Failed to save celebration');
      setEditingItem(null);
      await fetchItems();
    } catch (err: any) {
      setError(err?.message || 'Failed to save celebration');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (id: string) => {
    if (!confirm('Delete this celebration item? The public page will drop it after the cache expires.')) return;
    setError(null);
    try {
      const res = await fetch(`/api/admin/celebrations?id=${id}`, { method: 'DELETE' });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.error || 'Failed to delete celebration');
      }
      await fetchItems();
    } catch (err: any) {
      setError(err?.message || 'Failed to delete celebration');
    }
  };

  const handleUpload = async (field: 'mediaUrl' | 'coverImage', file: File | null) => {
    if (!file || !editingItem) return;
    setUploadingField(field);
    setError(null);
    try {
      const data = await uploadFileChunked({
        file,
        type: 'celebration',
        name: `${field}-${editingItem.slug || editingItem.title || 'media'}`,
        oldUrl: editingItem[field],
      });
      setEditingItem((prev) => (prev ? { ...prev, [field]: data.url } : prev));
    } catch (err: any) {
      setError(err?.message || 'Upload failed');
    } finally {
      setUploadingField(null);
    }
  };

  if (loading) return <div className="text-center py-10 text-slate-500">Loading celebrations...</div>;

  const mediaAccept =
    editingItem?.mediaType === 'video'
      ? 'video/*'
      : editingItem?.mediaType === 'audio'
        ? 'audio/*'
        : 'image/*';
  const needsUpload = editingItem?.mediaType === 'image' || editingItem?.mediaType === 'video' || editingItem?.mediaType === 'audio';

  return (
    <div>
      <header className="flex flex-wrap justify-between items-start gap-4 mb-8">
        <div>
          <h1 className="text-3xl font-black text-[#0f172a]">Celebrations &amp; Social</h1>
          <p className="text-slate-500 text-sm mt-1 max-w-2xl">
            Awards, stories and social media posts shown in the Celebration Zone inside the public
            About page. Every item gets its own SEO page at <code>/celebrations/&lt;slug&gt;</code>.
          </p>
          <p className="text-[11px] text-amber-700 bg-amber-50 border border-amber-200 rounded-lg px-3 py-1.5 mt-3 inline-block">
            Public site cache: 24 hours (long TTL only). Edits appear after the cache expires.
          </p>
        </div>
        <button
          onClick={() => openEditor({ ...EMPTY_ITEM, date: new Date().toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' }) })}
          className="bg-[#006569] text-white px-6 py-3 rounded-2xl font-bold hover:shadow-lg transition-all text-sm"
        >
          Add Celebration
        </button>
      </header>

      {error && (
        <div role="alert" className="mb-6 rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          {error}
        </div>
      )}

      {editingItem ? (
        <div className="bg-white p-6 sm:p-8 rounded-3xl border border-slate-100 shadow-sm mb-10">
          <h2 className="text-xl font-bold text-[#0f172a] mb-6">
            {editingItem._id ? 'Edit Celebration' : 'Add Celebration'}
          </h2>
          <form onSubmit={handleSave} className="space-y-6">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
              <div>
                <label className={labelClass} htmlFor="ce-title">Title *</label>
                <input
                  id="ce-title"
                  type="text"
                  className={inputClass}
                  value={editingItem.title || ''}
                  onChange={(e) => setEditingItem({ ...editingItem, title: e.target.value })}
                  required
                />
              </div>
              <div>
                <label className={labelClass} htmlFor="ce-slug">Slug (leave blank to auto-generate)</label>
                <input
                  id="ce-slug"
                  type="text"
                  className={inputClass}
                  placeholder="tally-excellence-award-2026"
                  value={editingItem.slug || ''}
                  onChange={(e) => setEditingItem({ ...editingItem, slug: e.target.value })}
                />
              </div>
              <div>
                <label className={labelClass} htmlFor="ce-kind">Zone / Kind *</label>
                <select
                  id="ce-kind"
                  className={inputClass}
                  value={editingItem.kind || 'story'}
                  onChange={(e) => setEditingItem({ ...editingItem, kind: e.target.value as CelebrationKind })}
                >
                  <option value="award">Award &amp; Recognition</option>
                  <option value="story">Story</option>
                  <option value="social">Social post</option>
                </select>
              </div>
              <div>
                <label className={labelClass} htmlFor="ce-category">Category label</label>
                <input
                  id="ce-category"
                  type="text"
                  className={inputClass}
                  placeholder="Award, Video, Audio, Social"
                  value={editingItem.category || ''}
                  onChange={(e) => setEditingItem({ ...editingItem, category: e.target.value })}
                />
              </div>
              <div>
                <label className={labelClass} htmlFor="ce-date">Display date</label>
                <input
                  id="ce-date"
                  type="text"
                  className={inputClass}
                  placeholder="December 24, 2026"
                  value={editingItem.date || ''}
                  onChange={(e) => setEditingItem({ ...editingItem, date: e.target.value })}
                />
              </div>
              <div>
                <label className={labelClass} htmlFor="ce-platform">Platform (for social embeds)</label>
                <input
                  id="ce-platform"
                  type="text"
                  className={inputClass}
                  placeholder="YouTube, Instagram, LinkedIn, Facebook"
                  value={editingItem.platform || ''}
                  onChange={(e) => setEditingItem({ ...editingItem, platform: e.target.value })}
                />
              </div>
            </div>

            <div>
              <label className={labelClass} htmlFor="ce-description">Short description *</label>
              <textarea
                id="ce-description"
                className={`${inputClass} h-24`}
                value={editingItem.description || ''}
                onChange={(e) => setEditingItem({ ...editingItem, description: e.target.value })}
                required
              />
            </div>

            <div>
              <label className={labelClass} htmlFor="ce-content">Full story content *</label>
              <textarea
                id="ce-content"
                className={`${inputClass} h-48`}
                placeholder="Paragraphs separated by blank lines. Lines starting with - become bullets."
                value={editingItem.content || ''}
                onChange={(e) => setEditingItem({ ...editingItem, content: e.target.value })}
                required
              />
            </div>

            <div className="rounded-2xl border border-slate-200 p-5 space-y-4">
              <h3 className="text-sm font-black uppercase tracking-widest text-[#006569]">Media</h3>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                <div>
                  <label className={labelClass} htmlFor="ce-media-type">Media type</label>
                  <select
                    id="ce-media-type"
                    className={inputClass}
                    value={editingItem.mediaType || 'none'}
                    onChange={(e) => setEditingItem({ ...editingItem, mediaType: e.target.value as CelebrationMediaType })}
                  >
                    <option value="none">None (text only)</option>
                    <option value="image">Image</option>
                    <option value="video">Video (uploaded file)</option>
                    <option value="audio">Audio (uploaded file)</option>
                    <option value="embed">Social / YouTube embed</option>
                  </select>
                </div>
                <div>
                  <label className={labelClass} htmlFor="ce-order">Display order (lower = earlier)</label>
                  <input
                    id="ce-order"
                    type="number"
                    className={inputClass}
                    value={editingItem.order ?? 10}
                    onChange={(e) => setEditingItem({ ...editingItem, order: Number(e.target.value) })}
                  />
                </div>
              </div>

              {needsUpload && (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                  <div>
                    <label className={labelClass} htmlFor="ce-media-upload">
                      {editingItem.mediaType === 'image' ? 'Image file' : editingItem.mediaType === 'video' ? 'Video file' : 'Audio file'}
                    </label>
                    <input
                      id="ce-media-upload"
                      type="file"
                      accept={mediaAccept}
                      disabled={uploadingField !== null}
                      onChange={(e) => handleUpload('mediaUrl', e.target.files?.[0] || null)}
                      className="w-full text-xs text-slate-600 file:mr-3 file:py-2.5 file:px-4 file:rounded-xl file:border-0 file:bg-[#E5F4F4] file:text-[#006569] file:font-bold"
                    />
                    {uploadingField === 'mediaUrl' && <p className="text-xs text-[#006569] mt-1">Uploading...</p>}
                    <input
                      type="text"
                      className={`${inputClass} mt-2`}
                      placeholder="or paste media URL"
                      value={editingItem.mediaUrl || ''}
                      onChange={(e) => setEditingItem({ ...editingItem, mediaUrl: e.target.value })}
                    />
                  </div>
                  <div>
                    <label className={labelClass} htmlFor="ce-cover-upload">Cover / poster image (optional)</label>
                    <input
                      id="ce-cover-upload"
                      type="file"
                      accept="image/*"
                      disabled={uploadingField !== null}
                      onChange={(e) => handleUpload('coverImage', e.target.files?.[0] || null)}
                      className="w-full text-xs text-slate-600 file:mr-3 file:py-2.5 file:px-4 file:rounded-xl file:border-0 file:bg-[#E5F4F4] file:text-[#006569] file:font-bold"
                    />
                    {uploadingField === 'coverImage' && <p className="text-xs text-[#006569] mt-1">Uploading...</p>}
                    <input
                      type="text"
                      className={`${inputClass} mt-2`}
                      placeholder="or paste cover image URL"
                      value={editingItem.coverImage || ''}
                      onChange={(e) => setEditingItem({ ...editingItem, coverImage: e.target.value })}
                    />
                  </div>
                </div>
              )}

              {editingItem.mediaType === 'embed' && (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                  <div>
                    <label className={labelClass} htmlFor="ce-embed">YouTube or social post URL</label>
                    <input
                      id="ce-embed"
                      type="text"
                      className={inputClass}
                      placeholder="https://www.youtube.com/watch?v=..."
                      value={editingItem.embedUrl || ''}
                      onChange={(e) => setEditingItem({ ...editingItem, embedUrl: e.target.value })}
                    />
                  </div>
                  <div>
                    <label className={labelClass} htmlFor="ce-external">Original post link (optional)</label>
                    <input
                      id="ce-external"
                      type="text"
                      className={inputClass}
                      placeholder="https://www.instagram.com/p/..."
                      value={editingItem.externalUrl || ''}
                      onChange={(e) => setEditingItem({ ...editingItem, externalUrl: e.target.value })}
                    />
                  </div>
                </div>
              )}
            </div>

            <div className="rounded-2xl border border-slate-200 p-5 space-y-4">
              <h3 className="text-sm font-black uppercase tracking-widest text-[#006569]">SEO</h3>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                <div>
                  <label className={labelClass} htmlFor="ce-seo-title">SEO title (short, &lt;= 35 chars)</label>
                  <input
                    id="ce-seo-title"
                    type="text"
                    className={inputClass}
                    value={editingItem.seoTitle || ''}
                    onChange={(e) => setEditingItem({ ...editingItem, seoTitle: e.target.value })}
                  />
                </div>
                <div>
                  <label className={labelClass} htmlFor="ce-keywords">Keywords (comma separated)</label>
                  <input
                    id="ce-keywords"
                    type="text"
                    className={inputClass}
                    value={keywordsText}
                    onChange={(e) => setKeywordsText(e.target.value)}
                  />
                </div>
              </div>
              <div>
                <label className={labelClass} htmlFor="ce-seo-description">SEO description</label>
                <textarea
                  id="ce-seo-description"
                  className={`${inputClass} h-20`}
                  value={editingItem.seoDescription || ''}
                  onChange={(e) => setEditingItem({ ...editingItem, seoDescription: e.target.value })}
                />
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                <div>
                  <label className={labelClass} htmlFor="ce-link">Internal CTA link (optional, e.g. /services/mobile-app-biz)</label>
                  <input
                    id="ce-link"
                    type="text"
                    className={inputClass}
                    value={editingItem.link || ''}
                    onChange={(e) => setEditingItem({ ...editingItem, link: e.target.value })}
                  />
                </div>
                <div>
                  <label className={labelClass} htmlFor="ce-link-label">CTA button label</label>
                  <input
                    id="ce-link-label"
                    type="text"
                    className={inputClass}
                    placeholder="Explore Tally on Mobile"
                    value={editingItem.linkLabel || ''}
                    onChange={(e) => setEditingItem({ ...editingItem, linkLabel: e.target.value })}
                  />
                </div>
              </div>
              <label className="inline-flex items-center gap-2 text-sm font-semibold text-slate-700">
                <input
                  type="checkbox"
                  checked={Boolean(editingItem.featured)}
                  onChange={(e) => setEditingItem({ ...editingItem, featured: e.target.checked })}
                  className="h-4 w-4 accent-[#006569]"
                />
                Featured (large card in the Celebration Zone)
              </label>
            </div>

            <div className="flex flex-wrap gap-3">
              <button type="submit" disabled={saving || uploadingField !== null} className="bg-[#006569] text-white px-8 py-3 rounded-2xl font-bold disabled:opacity-60">
                {saving ? 'Saving...' : 'Save Celebration'}
              </button>
              <button type="button" onClick={() => setEditingItem(null)} className="bg-slate-100 text-slate-600 px-8 py-3 rounded-2xl font-bold">
                Cancel
              </button>
            </div>
          </form>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4">
          {items.map((item) => (
            <div
              key={item._id || item.slug}
              className="bg-white p-5 sm:p-6 rounded-3xl border border-slate-100 shadow-sm flex flex-col sm:flex-row sm:justify-between sm:items-center gap-4 hover:border-[#006569]/30 transition-all"
            >
              <div className="min-w-0">
                <div className="flex items-center gap-2 flex-wrap mb-1">
                  <span className="px-2.5 py-0.5 rounded-full bg-[#E5F4F4] text-[#006569] text-[9px] font-black uppercase tracking-widest">
                    {item.kind === 'award' ? 'Award' : item.kind === 'social' ? 'Social' : 'Story'}
                  </span>
                  <span className="text-[10px] text-slate-500 font-bold uppercase tracking-widest">{item.category}</span>
                  {item.featured && (
                    <span className="px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 text-[9px] font-black uppercase tracking-widest">Featured</span>
                  )}
                  {item.mediaType !== 'none' && (
                    <span className="text-[10px] text-slate-400 font-bold uppercase tracking-widest">{item.mediaType}</span>
                  )}
                </div>
                <h3 className="font-bold text-[#0f172a] break-words">{item.title}</h3>
                <p className="text-xs text-slate-500 break-all">
                  /celebrations/{item.slug}{item.date ? ` • ${item.date}` : ''}
                </p>
              </div>
              <div className="flex gap-2 shrink-0">
                <button
                  onClick={() => openEditor(item)}
                  className="px-3 py-1.5 text-xs font-bold text-[#006569] hover:bg-teal-50 rounded-lg transition-colors border border-[#D4EAEA]"
                  title="Edit"
                >
                  Edit
                </button>
                <button
                  onClick={() => handleDelete(String(item._id || ''))}
                  className="px-3 py-1.5 text-xs font-bold text-red-600 hover:bg-red-50 rounded-lg transition-colors border border-red-100"
                  title="Delete"
                >
                  Delete
                </button>
              </div>
            </div>
          ))}
          {items.length === 0 && (
            <div className="text-center py-12 rounded-3xl border border-dashed border-slate-200 text-slate-500 text-sm">
              No celebration items yet. Add the first award or social post above.
            </div>
          )}
        </div>
      )}
    </div>
  );
}
