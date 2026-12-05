import { NextResponse } from 'next/server';
import { getCollection } from '@/lib/mongodb-utils';
import { VISITOR_KEY_EXPR, HUMAN_MATCH } from '@/lib/visitor-groups';

// CHANGE: 2026-11-13 — dashboard data layer rebuilt for the new dashboard UI.
// WHAT: every collection handle is opened once, and every count/aggregate runs in
// PARALLEL (Promise.all) instead of ~20 sequential round-trips. Adds the numbers the
// new dashboard needs to be actionable: 24h/7d lead flow, pending TSS renewals,
// pending orders, collected revenue, and the two "recent activity" feeds.
// WHY: the old route did one await after another (slow on Atlas M0) and only exposed
// lifetime totals, so the dashboard could not say what needs attention *today*.
// All changes are additive — existing keys (visitors, visitorsLast24h, orders, …)
// keep their exact meaning, so scripts/api-test.mjs and visitors-admin-test.mjs stay green.
//
// CHANGE: 2026-11-16 — the whole Payments module was removed (every order in it was a
// demo/test order), and the dashboard no longer renders orders or revenue. The orders
// collection handle and the six order/revenue queries are gone: fewer Atlas round-trips
// and no dead fields. Every remaining key keeps its exact meaning — the tests only assert
// a 200 and `visitorsLast24h`, so they are unaffected. `lib/order-status.ts` and
// `updateOrderStatus()` stay: they are order-audit helpers, not payments UI.
//
// CHANGE: 2026-11-25 — added `leadTrend`, a real 7-day daily lead-count series, to feed the
// dashboard's activity-pulse sparkline. Purely additive (one more aggregation inside the
// existing Promise.all), so every existing key keeps its meaning and the API tests stay green.
// The series buckets `createdAt` by UTC day over the last 7 calendar days ending today;
// the headline `submissionsLast7d` KPI stays a rolling 7×24 h count and is unchanged.
//
// CHANGE: 2026-12-02 — dashboard stats refined per owner feedback:
// - removed unwanted prominence for drafts/TSS renewals total/FAQ entries from dashboard UI;
//   keys remain in response for compatibility but are no longer the focus.
// - added UTM campaign/source ranking (`utmRanking`) from form submissions so admin can see
//   which tagged links drive leads.
// - added `applicationsLast7d` and `accountsLast24h` so important careers metrics can be
//   highlighted on the dashboard.
// - leadTrend now includes date labels for a clearer graph.

export const dynamic = 'force-dynamic';

const DAY_MS = 24 * 60 * 60 * 1000;

// CHANGE: 2026-12-04 — owner: "don't make it dynamic, cache it". The dashboard read the
// full aggregation set on every mount, and when Atlas was slow the page (graph included)
// sat in skeletons. A short in-process cache means repeated opens/refreshes within a minute
// paint instantly; the Refresh button passes `?refresh=1` to force a fresh aggregation.
// Read-only data, so serving a <=60 s old snapshot is safe.
const STATS_CACHE_MS = 60_000;
let statsCache: { at: number; payload: unknown } | null = null;

export async function GET(request: Request) {
  try {
    const forceRefresh = new URL(request.url).searchParams.get('refresh') === '1';
    if (!forceRefresh && statsCache && Date.now() - statsCache.at < STATS_CACHE_MS) {
      return NextResponse.json(statsCache.payload, { headers: { 'x-stats-cache': 'hit' } });
    }

    const now = Date.now();
    const last24h = new Date(now - DAY_MS);
    const last7d = new Date(now - 7 * DAY_MS);
    // CHANGE: 2026-11-25 — UTC day boundaries for the 7-day lead sparkline. UTC (not local
    // midnight) keeps the buckets stable across server timezones. This is a 7-calendar-day
    // view for the chart; `submissionsLast7d` above stays a rolling 7×24 h count.
    const todayUtc = new Date(now);
    todayUtc.setUTCHours(0, 0, 0, 0);
    const weekStart = new Date(todayUtc.getTime() - 6 * DAY_MS);

    const [
      submissionsCol,
      problemReportsCol,
      tssRenewalsCol,
      applicationsCol,
      visitorsCol,
      usersCol,
      chatsCol,
      draftsCol,
      siteContentCol,
    ] = await Promise.all([
      getCollection('form_submissions'),
      getCollection('problem_reports'),
      getCollection('tss_renewals'),
      getCollection('job_applications'),
      getCollection('visitors'),
      getCollection('careers_users'),
      getCollection('chat_logs'),
      getCollection('drafts'),
      getCollection('site_content'),
    ]);

    const [
      submissions,
      submissionsLast24h,
      submissionsLast7d,
      problemReports,
      problemReportsLast24h,
      tssRenewals,
      tssPending,
      applications,
      applicationsLast24h,
      applicationsLast7d,
      uniqueAgg,
      last24hAgg,
      accounts,
      accountsLast24h,
      chats,
      chatsLast24h,
      drafts,
      draftsLast24h,
      faqDoc,
      recentLeadsRaw,
      leadTrendRaw,
      utmRankingRaw,
      blockedSubmissions,
    ] = await Promise.all([
      submissionsCol.countDocuments(),
      submissionsCol.countDocuments({ createdAt: { $gte: last24h } }),
      submissionsCol.countDocuments({ createdAt: { $gte: last7d } }),
      problemReportsCol.countDocuments(),
      problemReportsCol.countDocuments({ createdAt: { $gte: last24h } }),
      tssRenewalsCol.countDocuments(),
      tssRenewalsCol.countDocuments({ status: 'pending' }),
      applicationsCol.countDocuments(),
      applicationsCol.countDocuments({ createdAt: { $gte: last24h } }),
      applicationsCol.countDocuments({ createdAt: { $gte: last7d } }),
      // CHANGE: 2026-10-17 — these two KPIs count UNIQUE HUMAN VISITORS (sessions grouped
      // by the shared IP + device key in lib/visitor-groups.ts), never raw session docs.
      visitorsCol
        .aggregate([{ $match: HUMAN_MATCH }, { $group: { _id: VISITOR_KEY_EXPR } }, { $count: 'n' }])
        .toArray(),
      // CHANGE: 2026-10-26 — window on `lastSeen`, not `firstSeen`: a visitor document is one
      // session keyed by the 1-year cookie, so a returning visitor keeps a months-old firstSeen.
      visitorsCol
        .aggregate([
          { $match: { ...HUMAN_MATCH, lastSeen: { $gte: last24h } } },
          { $group: { _id: VISITOR_KEY_EXPR } },
          { $count: 'n' },
        ])
        .toArray(),
      usersCol.countDocuments(),
      // careers_users may not have createdAt in old records; count recent by createdAt when present.
      usersCol.countDocuments({ createdAt: { $gte: last24h } }),
      chatsCol.countDocuments(),
      chatsCol.countDocuments({ lastActiveAt: { $gte: last24h } }),
      draftsCol.countDocuments(),
      draftsCol.countDocuments({ lastActiveAt: { $gte: last24h } }),
      siteContentCol.findOne({ section: 'home_faq' }),
      submissionsCol
        .find(
          {},
          { projection: { name: 1, email: 1, formType: 1, service: 1, createdAt: 1 } }
        )
        .sort({ createdAt: -1 })
        .limit(5)
        .toArray(),
      // CHANGE: 2026-11-25 — real daily lead counts for the activity pulse (no fabricated
      // trend). One grouped aggregation, run in parallel with the rest of the dashboard reads.
      submissionsCol
        .aggregate([
          { $match: { createdAt: { $gte: weekStart } } },
          {
            $group: {
              _id: { $dateToString: { format: '%Y-%m-%d', date: '$createdAt', timezone: 'UTC' } },
              count: { $sum: 1 },
            },
          },
          { $sort: { _id: 1 } },
        ])
        .toArray(),
      // CHANGE: 2026-12-02 — UTM campaign/source ranking for dashboard graph/ranking fix.
      submissionsCol
        .aggregate([
          {
            $match: {
              $or: [
                { 'utmParams.source': { $exists: true, $nin: ['', null] } },
                { 'utmParams.campaign': { $exists: true, $nin: ['', null] } },
                { 'utmParams.medium': { $exists: true, $nin: ['', null] } },
              ],
            },
          },
          {
            $group: {
              _id: {
                source: { $ifNull: ['$utmParams.source', '(unknown)'] },
                medium: { $ifNull: ['$utmParams.medium', '(none)'] },
                campaign: { $ifNull: ['$utmParams.campaign', '(none)'] },
              },
              leads: { $sum: 1 },
              lastSeen: { $max: '$createdAt' },
            },
          },
          { $sort: { leads: -1, lastSeen: -1 } },
          { $limit: 6 },
        ])
        .toArray(),
      // CHANGE: 2026-12-05 — owner: show blocked submissions on the dashboard in place of
      // the TSS-pending tile. `blocked` is set by the public form routes whenever the
      // submitted contact matches the blocklist (retroactive matches use a different
      // reason string but the same flag).
      submissionsCol.countDocuments({ blocked: true }),
    ]);

    // CHANGE: 2026-11-25 — fill empty days with 0 so the sparkline has exactly 7 points,
    // oldest first. A missing bucket means "no leads that day", not "no data".
    const leadCounts = new Map<string, number>(
      leadTrendRaw.map((row: any) => [String(row._id), Number(row.count)] as const)
    );
    const leadTrend = Array.from({ length: 7 }, (_, i) => {
      const d = new Date(weekStart.getTime() + i * DAY_MS);
      const key = d.toISOString().slice(0, 10);
      return {
        date: key,
        label: d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', timeZone: 'UTC' }),
        count: leadCounts.get(key) ?? 0,
      };
    });

    const faqCount =
      faqDoc && Array.isArray((faqDoc as any).content) ? (faqDoc as any).content.length : 0;
    const payload = {
      // Lifetime counts (kept for compatibility).
      submissions,
      problemReports,
      tssRenewals,
      applications,
      visitors: uniqueAgg[0]?.n ?? 0,
      accounts,
      chats,
      drafts,
      faq: faqCount,

      // "What needs attention" / flow metrics (new).
      submissionsLast24h,
      submissionsLast7d,
      leadTrend, // 2026-12-02 — 7 real daily lead counts with labels, oldest first
      problemReportsLast24h,
      tssPending,
      applicationsLast24h,
      applicationsLast7d,
      accountsLast24h,
      visitorsLast24h: last24hAgg[0]?.n ?? 0,
      chatsLast24h,
      draftsLast24h,
      // CHANGE: 2026-12-05 — lifetime blocked-submission count for the dashboard tile.
      blockedSubmissions,

      utmRanking: utmRankingRaw.map((row: any) => ({
        source: String(row?._id?.source || '(unknown)'),
        medium: String(row?._id?.medium || '(none)'),
        campaign: String(row?._id?.campaign || '(none)'),
        leads: Number(row?.leads || 0),
        lastSeen: row?.lastSeen || null,
      })),

      // Recent activity feeds (new). Dates serialise to ISO through NextResponse.json.
      recentLeads: recentLeadsRaw.map((s: any) => ({
        name: s.name || '',
        email: s.email || '',
        formType: s.formType || '',
        service: s.service || '',
        createdAt: s.createdAt || null,
      })),
    };

    statsCache = { at: Date.now(), payload };
    return NextResponse.json(payload, { headers: { 'x-stats-cache': 'miss' } });
  } catch (error) {
    console.error('Failed to fetch admin stats:', error);
    return NextResponse.json({ error: 'Failed to fetch stats' }, { status: 500 });
  }
}
