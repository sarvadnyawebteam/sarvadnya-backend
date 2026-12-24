import clientPromise from './mongodb';
import { ObjectId } from 'mongodb';
// CHANGE: 2026-10-08 — re-added with the news port below. The working-tree port of the
// public repo's mongodb-utils (news helpers, brand-partner reconciliation) landed as a
// wholesale file replacement and dropped these nested-only admin imports, breaking
// updateTssRenewalStatus/updateOrderStatus (nested AGENTS §10/§12).
import type { Document, UpdateFilter } from 'mongodb';
// CHANGE: 2026-10-02 — status-change audit trail (SP-2). Pure helper; supplies the
// atomic $set + $push pair used by updateTssRenewalStatus.
import { statusChangeUpdate } from './status-history';
// CHANGE: 2026-10-03 — SP-3 payments: order-status vocabulary + builder for the
// orders collection (updateOrderStatus below). Extensionless like status-history:
// this file only runs under tsc/Next, never direct Node type-stripping.
import { orderStatusChangeUpdate } from './order-status';
import type { OrderStatus } from './order-status';
import { staticPartners } from './partners';
import { enrichNews } from './news-utils';
// Caching disabled

export async function getDb() {
  const client = await clientPromise;
  return client.db();
}

export async function getCollection(name: string) {
  const db = await getDb();
  return db.collection(name);
}

// Serialization helper for Next.js Client Components
export function serializeData(data: any): any {
  if (data === null || data === undefined) return data;
  
  if (Array.isArray(data)) {
    return data.map(item => serializeData(item));
  }
  
  if (typeof data === 'object') {
    // Recurse through properties
    const plain: any = {};
    for (const key in data) {
      const val = data[key];
      if (val instanceof ObjectId) {
        plain[key] = val.toString();
      } else if (val instanceof Date) {
        plain[key] = val.toISOString();
      } else if (Array.isArray(val)) {
        plain[key] = val.map(item => serializeData(item));
      } else if (val && typeof val === 'object') {
        plain[key] = serializeData(val);
      } else {
        plain[key] = val;
      }
    }
    // Specific check for _id if it wasn't caught by instanceof ObjectId
    if (data._id && typeof data._id !== 'string') {
      plain._id = data._id.toString();
    }
    return plain;
  }
  
  return data;
}

// Settings helpers
async function fetchSettings() {
  const col = await getCollection('settings');
  const settings = await col.find({}).toArray();
  const map = settings.reduce((acc: any, curr: any) => {
    acc[curr.key] = curr.value;
    return acc;
  }, {});
  return serializeData(map);
}

export const getSettings = async () => fetchSettings();

export async function updateSetting(key: string, value: string) {
  const col = await getCollection('settings');
  await col.updateOne(
    { key },
    { $set: { value, updatedAt: new Date() } },
    { upsert: true }
  );
}

// Applications helpers - No caching for submissions/admin views
export async function saveApplication(data: any) {
  const col = await getCollection('job_applications');
  return await col.insertOne({
    ...data,
    createdAt: new Date()
  });
}

export async function getApplications() {
  const col = await getCollection('job_applications');
  const data = await col.find({}).sort({ createdAt: -1 }).toArray();
  return serializeData(data);
}

// Content helpers
async function fetchContent(section: string) {
  const col = await getCollection('site_content');
  const doc = await col.findOne({ section });
  return doc ? serializeData(doc.content) : null;
}

export async function getContent(section: string) {
  return fetchContent(section);
}

export async function updateContent(section: string, content: any) {
  const col = await getCollection('site_content');
  await col.updateOne(
    { section },
    { $set: { content, updatedAt: new Date() } },
    { upsert: true }
  );
}

// Modules helpers
async function fetchModules() {
  const col = await getCollection('modules');
  // Sort by sequence (ascending), then by createdAt (descending) for items without sequence
  const data = await col.find({}).sort({ sequence: 1, createdAt: -1 }).toArray();
  return serializeData(data);
}

export const getModules = async () => fetchModules();

export async function addModule(data: any) {
  const col = await getCollection('modules');
  
  // Find the highest sequence number
  const lastModule = await col.find({}).sort({ sequence: -1 }).limit(1).toArray();
  const nextSequence = lastModule.length > 0 ? (lastModule[0].sequence || 0) + 1 : 0;

  const result = await col.insertOne({
    ...data,
    sequence: nextSequence,
    createdAt: new Date(),
    updatedAt: new Date()
  });
  return result;
}

export async function updateModule(id: string, data: any) {
  const col = await getCollection('modules');
  const { _id, ...updateData } = data;
  const query = ObjectId.isValid(id) ? { _id: new ObjectId(id) } : { id };
  const result = await col.updateOne(
    query,
    { $set: { ...updateData, updatedAt: new Date() } },
    { upsert: true }
  );
  return result;
}

export async function reorderModules(orders: { id: string; sequence: number }[]) {
  const col = await getCollection('modules');
  const bulkOps = orders.map(order => ({
    updateOne: {
      filter: { _id: new ObjectId(order.id) },
      update: { $set: { sequence: order.sequence, updatedAt: new Date() } }
    }
  }));
  const result = await col.bulkWrite(bulkOps);
  return result;
}

export async function deleteModule(id: string) {
  const col = await getCollection('modules');
  const query = ObjectId.isValid(id) ? { _id: new ObjectId(id) } : { id };
  const result = await col.deleteOne(query);
  return result;
}

// Tutorials/Learning helpers
async function fetchTutorials() {
  const col = await getCollection('learning_content');
  const data = await col.find({}).sort({ createdAt: -1 }).toArray();
  return serializeData(data);
}

export const getTutorials = async () => fetchTutorials();

export async function addTutorial(data: any) {
  const col = await getCollection('learning_content');
  const result = await col.insertOne({
    ...data,
    createdAt: new Date(),
    updatedAt: new Date()
  });
  return result;
}

export async function updateTutorial(id: string, data: any) {
  const col = await getCollection('learning_content');
  const { _id, ...updateData } = data;
  const result = await col.updateOne(
    { _id: new ObjectId(id) },
    { $set: { ...updateData, updatedAt: new Date() } }
  );
  return result;
}

export async function deleteTutorial(id: string) {
  const col = await getCollection('learning_content');
  const result = await col.deleteOne({ _id: new ObjectId(id) });
  return result;
}

// Reviews helpers
// CHANGE: 2026-10-23 — 4 → 12 (frontend parity, AGENTS §21-style hand port). The public
// homepage wall shows TEN curated reviews; the old cap silently truncated the read AND
// refused any 5th row from this admin panel.
export const MAX_REVIEWS = 12;

async function fetchReviews() {
  const col = await getCollection('reviews');
  const data = await col.find({}).sort({ createdAt: -1 }).limit(MAX_REVIEWS).toArray();
  return serializeData(data);
}

export const getReviews = async () => fetchReviews();

export async function addReview(data: any) {
  const col = await getCollection('reviews');
  const count = await col.countDocuments();
  if (count >= MAX_REVIEWS) {
    throw new Error(`Maximum of ${MAX_REVIEWS} reviews reached. Please remove one before adding a new one.`);
  }
  const result = await col.insertOne({
    ...data,
    createdAt: new Date()
  });
  return result;
}

export async function deleteReview(id: string) {
  const col = await getCollection('reviews');
  const result = await col.deleteOne({ _id: new ObjectId(id) });
  return result;
}

export async function updateReview(id: string, data: any) {
  const col = await getCollection('reviews');
  const { _id, ...updateData } = data;
  const result = await col.updateOne(
    { _id: new ObjectId(id) },
    { $set: { ...updateData, updatedAt: new Date() } }
  );
  return result;
}

// Partners helpers
async function fetchPartners(type?: string) {
  const col = await getCollection('partners');

  // CHANGE: 2026-08-26 — The home "Certified Industry Partners" showcase (type=brand) is owned by the
  // FRONTEND canonical list in lib/partners.ts (AWS → Biz Analyst → TallyPrime → OTU → NoSky). Every read
  // reconciles the DB to that list (delete stale entries, upsert missing, enforce order) so the sequence and
  // logos stay correct even if the DB still holds old seed data (e.g. CredFlow / "Tally Software").
  // Admin-managed types (about / team) are left untouched.
  if (type === 'brand') {
    const canonical = staticPartners.map(({ _id, ...p }) => ({
      name: p.name,
      imageUrl: p.imageUrl,
      type: 'brand' as const,
    }));

    const existing = await col.find({ type: 'brand' }).toArray();
    const canonicalNames = new Set(canonical.map(p => p.name));

    const stale = existing.filter((doc: any) => !canonicalNames.has(doc.name)).map((doc: any) => doc._id);
    if (stale.length) await col.deleteMany({ _id: { $in: stale } });

    for (const p of canonical) {
      await col.updateOne(
        { type: 'brand', name: p.name },
        { $set: { imageUrl: p.imageUrl }, $setOnInsert: { name: p.name, type: 'brand', createdAt: new Date() } },
        { upsert: true }
      );
    }

    const data = await col.find({ type: 'brand' }).toArray();
    const order = new Map(canonical.map((p, i) => [p.name, i]));
    data.sort((a: any, b: any) => (order.get(a.name) ?? 999) - (order.get(b.name) ?? 999));
    return serializeData(data);
  }

  const query = type ? { type } : {};
  const data = await col.find(query).sort({ createdAt: 1 }).toArray();
  return serializeData(data);
}

export async function getPartners(type?: string) {
  return fetchPartners(type);
}

export async function addPartner(data: any) {
  const col = await getCollection('partners');
  const result = await col.insertOne({
    ...data,
    createdAt: new Date()
  });
  return result;
}

export async function updatePartner(id: string, data: any) {
  if (!ObjectId.isValid(id)) {
    throw new Error('Invalid ID format');
  }
  const col = await getCollection('partners');
  const { _id, ...updateData } = data;
  const result = await col.updateOne(
    { _id: new ObjectId(id) },
    { $set: { ...updateData, updatedAt: new Date() } }
  );
  return result;
}

export async function deletePartner(id: string) {
  if (!ObjectId.isValid(id)) {
    throw new Error('Invalid ID format');
  }
  const col = await getCollection('partners');
  const result = await col.deleteOne({ _id: new ObjectId(id) });
  return result;
}

// News helpers
// CHANGE: 2026-08-31 — Sort news so the latest item appears first (newest `date` on top).
// Falls back to insertion order (_id) for entries without a parseable date.
// CHANGE: 2026-08-31 — Enriched to the blog shape via enrichNews() so every consumer (news listing,
// /api/news, search, sitemap, article pages) gets slug/excerpt/readingTime/tags/author/dateIso
// auto-derived from the legacy admin fields. Explicit values win when present.
async function fetchNews() {
  const col = await getCollection('news');
  const data = await col.find({}).toArray();
  data.sort((a, b) => {
    const ta = new Date(a.date).getTime();
    const tb = new Date(b.date).getTime();
    const va = Number.isNaN(ta) ? 0 : ta;
    const vb = Number.isNaN(tb) ? 0 : tb;
    if (va !== vb) return vb - va;
    return String(b._id).localeCompare(String(a._id));
  });
  return serializeData(data.map((d) => enrichNews(d)));
}

export const getNews = async () => fetchNews();

// CHANGE: 2026-08-31 — Single-article lookup by slug (used by /news/[slug]).
// Matches the exact final slug from enrichNews() (explicit doc.slug OR auto-derived), so both
// admin-crafted slugs and auto-generated ones resolve. Returns null when not found.
export async function getNewsBySlug(slug: string) {
  if (!slug) return null;
  const col = await getCollection('news');
  const data = await col.find({}).toArray();
  for (const d of data) {
    if (enrichNews(d).slug === slug) {
      return serializeData(enrichNews(d));
    }
  }
  return null;
}

export async function addNews(data: any) {
  const col = await getCollection('news');
  const result = await col.insertOne({
    ...data,
    createdAt: new Date()
  });
  return result;
}

export async function updateNews(id: string, data: any) {
  const col = await getCollection('news');
  const { _id, ...updateData } = data;
  const result = await col.updateOne(
    { _id: new ObjectId(id) },
    { $set: { ...updateData, updatedAt: new Date() } }
  );
  return result;
}

export async function deleteNews(id: string) {
  const col = await getCollection('news');
  const result = await col.deleteOne({ _id: new ObjectId(id) });
  return result;
}

// Celebration Zone / Social Zone helpers
// CHANGE: 2026-12-24 — admin CRUD for the shared `celebrations` collection. Reads are uncached
// (the admin must see its own writes immediately); the PUBLIC site keeps its own 24h cache.
export async function getCelebrationsAdmin() {
  const col = await getCollection('celebrations');
  const data = await col.find({}).sort({ featured: -1, order: 1, createdAt: -1 }).toArray();
  return serializeData(data);
}

export async function addCelebration(data: any) {
  const col = await getCollection('celebrations');
  return await col.insertOne({
    ...data,
    createdAt: new Date(),
    updatedAt: new Date(),
  });
}

export async function updateCelebration(id: string, data: any) {
  const col = await getCollection('celebrations');
  const { _id, ...updateData } = data;
  return await col.updateOne(
    { _id: new ObjectId(id) },
    { $set: { ...updateData, updatedAt: new Date() } }
  );
}

export async function deleteCelebration(id: string) {
  const col = await getCollection('celebrations');
  return await col.deleteOne({ _id: new ObjectId(id) });
}

// Submission helpers (Forms)
export async function saveSubmission(data: any) {
  const col = await getCollection('form_submissions');
  return await col.insertOne({
    ...data,
    createdAt: new Date()
  });
}

// CHANGE: 2026-08-18 — Extended submissions: text search across name/email/ip/service,
// new sort keys (ip, geo.country, createdAt with _id tiebreak), and exportAllSubmissions().
const SUBMISSION_SORT_KEYS = ['createdAt', 'name', 'contact', 'formType', 'service', 'ip'];

export type SubmissionQuery = {
  page: number;
  limit: number;
  formType?: string;
  sortBy: string;
  sortDir: 'asc' | 'desc';
  search?: string;
  // CHANGE: 2026-12-02 — UTM tracking filters for admin submissions.
  utmSource?: string;
  utmMedium?: string;
  utmCampaign?: string;
  hasUtm?: boolean;
};

export async function getSubmissionsPaginated(query: SubmissionQuery) {
  const col = await getCollection('form_submissions');
  const filter: any = {};
  if (query.formType && query.formType !== 'all') {
    filter.formType = query.formType;
  }
  // Text search across multiple fields (case-insensitive partial match).
  if (query.search && query.search.trim()) {
    const term = query.search.trim();
    const regex = new RegExp(term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
    filter.$or = [
      { name: regex },
      { email: regex },
      { ip: regex },
      { service: regex },
      { contact: regex },
      { description: regex },
      { 'reverseDns': regex },
      { 'geo.country': regex },
      { 'geo.city': regex },
      { 'geo.isp': regex },
      { 'utmParams.source': regex },
      { 'utmParams.medium': regex },
      { 'utmParams.campaign': regex },
      { 'utmParams.term': regex },
      { 'utmParams.content': regex },
    ];
  }
  // CHANGE: 2026-12-02 — exact UTM filters for campaign tracking.
  const esc = (v: string) => new RegExp(`^${v.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, 'i');
  if (query.utmSource?.trim()) filter['utmParams.source'] = esc(query.utmSource.trim());
  if (query.utmMedium?.trim()) filter['utmParams.medium'] = esc(query.utmMedium.trim());
  if (query.utmCampaign?.trim()) filter['utmParams.campaign'] = esc(query.utmCampaign.trim());
  if (query.hasUtm) {
    filter.$and = [
      ...(filter.$and || []),
      { $or: [
        { 'utmParams.source': { $exists: true, $nin: ['', null] } },
        { 'utmParams.medium': { $exists: true, $nin: ['', null] } },
        { 'utmParams.campaign': { $exists: true, $nin: ['', null] } },
        { 'utmParams.term': { $exists: true, $nin: ['', null] } },
        { 'utmParams.content': { $exists: true, $nin: ['', null] } },
      ] },
    ];
  }
  const sortKey = SUBMISSION_SORT_KEYS.includes(query.sortBy) ? query.sortBy : 'createdAt';
  const sortDir = query.sortDir === 'asc' ? 1 : -1;
  const [total, data] = await Promise.all([
    col.countDocuments(filter),
    col
      .find(filter)
      .sort({ [sortKey]: sortDir, _id: -1 } as any)
      .skip((query.page - 1) * query.limit)
      .limit(query.limit)
      .toArray(),
  ]);
  return { data: serializeData(data), total };
}

// CHANGE: 2026-08-18 — Export all matching submissions (no pagination) for Excel download.
// CHANGE: 2026-12-02 — UTM filters included for campaign export.
export async function exportAllSubmissions(query: { formType?: string; search?: string; sortBy?: string; sortDir?: 'asc' | 'desc'; utmSource?: string; utmMedium?: string; utmCampaign?: string; hasUtm?: boolean }) {
  const col = await getCollection('form_submissions');
  const filter: any = {};
  if (query.formType && query.formType !== 'all') {
    filter.formType = query.formType;
  }
  if (query.search && query.search.trim()) {
    const term = query.search.trim();
    const regex = new RegExp(term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
    filter.$or = [
      { name: regex },
      { email: regex },
      { ip: regex },
      { service: regex },
      { contact: regex },
      { description: regex },
      { 'reverseDns': regex },
      { 'geo.country': regex },
      { 'geo.city': regex },
      { 'geo.isp': regex },
      { 'utmParams.source': regex },
      { 'utmParams.medium': regex },
      { 'utmParams.campaign': regex },
      { 'utmParams.term': regex },
      { 'utmParams.content': regex },
    ];
  }
  const esc = (v: string) => new RegExp(`^${v.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, 'i');
  if (query.utmSource?.trim()) filter['utmParams.source'] = esc(query.utmSource.trim());
  if (query.utmMedium?.trim()) filter['utmParams.medium'] = esc(query.utmMedium.trim());
  if (query.utmCampaign?.trim()) filter['utmParams.campaign'] = esc(query.utmCampaign.trim());
  if (query.hasUtm) {
    filter.$and = [
      ...(filter.$and || []),
      { $or: [
        { 'utmParams.source': { $exists: true, $nin: ['', null] } },
        { 'utmParams.medium': { $exists: true, $nin: ['', null] } },
        { 'utmParams.campaign': { $exists: true, $nin: ['', null] } },
        { 'utmParams.term': { $exists: true, $nin: ['', null] } },
        { 'utmParams.content': { $exists: true, $nin: ['', null] } },
      ] },
    ];
  }
  const sortKey = SUBMISSION_SORT_KEYS.includes(query.sortBy || '') ? query.sortBy! : 'createdAt';
  const sortDir = query.sortDir === 'asc' ? 1 : -1;
  const data = await col.find(filter).sort({ [sortKey]: sortDir, _id: -1 } as any).toArray();
  return serializeData(data);
}

export function isValidObjectId(id: string): boolean {
  return /^[a-fA-F0-9]{24}$/.test(id) && ObjectId.isValid(id);
}

export async function deleteSubmission(id: string) {
  const col = await getCollection('form_submissions');
  return await col.deleteOne({ _id: new ObjectId(id) });
}

// Problem report helpers
export async function saveProblemReport(data: any) {
  const col = await getCollection('problem_reports');
  return await col.insertOne({
    ...data,
    status: data.status || 'open',
    createdAt: new Date()
  });
}

export async function getProblemReports() {
  const col = await getCollection('problem_reports');
  const data = await col.find({}).sort({ createdAt: -1 }).toArray();
  return serializeData(data);
}

export async function deleteProblemReport(id: string) {
  const col = await getCollection('problem_reports');
  return await col.deleteOne({ _id: new ObjectId(id) });
}

// TSS Renewal helpers
export async function saveTssRenewal(data: any) {
  const col = await getCollection('tss_renewals');
  return await col.insertOne({
    ...data,
    status: 'pending',
    createdAt: new Date()
  });
}

export async function getTssRenewals() {
  const col = await getCollection('tss_renewals');
  const data = await col.find({}).sort({ createdAt: -1 }).toArray();
  return serializeData(data);
}

// CHANGE: 2026-10-08 — restored to its nested AGENTS §10 shape. The news port replaced
// this with the public repo's 2-arg updateOne variant, which (a) dropped the SP-2 audit
// trail — no statusHistory push — and (b) returned UpdateResult, so the admin PATCH
// route's `updated.status` read a field that does not exist (TS2339 + TS2554).
export async function updateTssRenewalStatus(id: string, status: string, note?: string) {
  // CHANGE: 2026-10-02 — status changes now append an audit event (SP-2).
  // Delegates to statusChangeUpdate so the status write and the history push are
  // ONE atomic update. findOneAndUpdate(returnDocument:'after') hands back the
  // already-updated document, so the route can return the new status and history
  // without a second query — the same pattern lib/visitors.ts and lib/email-queue.ts
  // already use. A malformed id would otherwise make `new ObjectId(id)` throw into
  // the route's catch-all and surface as a 500, so guard it the way this file's
  // other lookup helpers already do. Returns null when no record matched (404).
  if (!ObjectId.isValid(id)) {
    return null;
  }
  const col = await getCollection('tss_renewals');
  const updated = await col.findOneAndUpdate(
    { _id: new ObjectId(id) },
    // CHANGE: 2026-10-02 — cast at the driver boundary. Mongo's UpdateFilter
    // constrains $push via NotAcceptedFields against a bare `Document`, which
    // reduces the accepted value type to `never`, so StatusEvent is "not
    // comparable" and a single `as` is rejected. The update shape itself is
    // valid; only the generic driver constraint stands in the way.
    statusChangeUpdate(status, { note }) as unknown as UpdateFilter<Document>,
    { returnDocument: 'after' }
  );
  return updated ? serializeData(updated) : null;
}

// CHANGE: 2026-10-03 — SP-3 payments: status-update helper for the `orders`
// collection (shared DB — the public repo writes it at checkout, this repo edits
// status + note from the ledger). Mirrors updateTssRenewalStatus exactly: the
// atomic $set + $push pair comes from orderStatusChangeUpdate (which reuses the
// SP-2 builder per AGENTS.md §10), findOneAndUpdate(returnDocument:'after')
// hands back the updated doc, invalid ObjectId → null (route maps it to 404).
// Restored 2026-10-08 by the same news-port fix as above (the payments route
// imports it — TS2305 without this).
export async function updateOrderStatus(id: string, status: OrderStatus, note?: string) {
  if (!ObjectId.isValid(id)) {
    return null;
  }
  const col = await getCollection('orders');
  const updated = await col.findOneAndUpdate(
    { _id: new ObjectId(id) },
    orderStatusChangeUpdate(status, { note }) as unknown as UpdateFilter<Document>,
    { returnDocument: 'after' }
  );
  return updated ? serializeData(updated) : null;
}

export async function deleteTssRenewal(id: string) {
  const col = await getCollection('tss_renewals');
  return await col.deleteOne({ _id: new ObjectId(id) });
}
