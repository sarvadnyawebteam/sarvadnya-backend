'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { Sparkles, TrendingUp } from 'lucide-react';
import { toDateMs } from '@/lib/date-coerce';

// CHANGE: 2026-11-13 — dashboard remade (owner: "remake dashboard with better ui and
// more clear information"). The old screen was three grids of bare numbers: no context,
// no prioritisation and no recent activity. The rebuild keeps the same data source but
//   * opens with four headline KPIs that answer "how is the business doing?",
//   * adds a "Needs attention" queue so nothing waits silently,
//   * keeps every lifetime total in labelled groups with a one-line context under each,
//   * adds recent orders + recent leads, and
//   * shows system health as a readable panel instead of tiny chips.
// The API change that feeds it is app/api/admin/stats/route.ts (parallel queries +
// 24h/7d flow, pending counts, revenue and the two recent-activity feeds).
//
// CHANGE: 2026-11-14 — layout rebalanced after owner feedback ("all important stats
// are below, too much scrolling, too many unwanted modules, the weaker stats come
// first"). WHAT:
//   * ONE dense six-tile KPI row is now the first thing on the page (revenue, leads
//     24h, orders today, TSS pending, visitors 24h, chats 24h) — no duplicate numbers.
//   * Recent orders / recent leads move straight below it, so activity is on screen
//     one instead of three.
//   * The three 5-card "lifetime totals" groups (15 tiles, most of them repeats of the
//     headline numbers) collapse into a single compact "Payments & careers" list.
//   * The System-health card is deleted — the header chip already carries service,
//     database and version, and the timestamp moved under the header.
//   * The Quick-links footer is deleted — the sidebar is the navigation.
//   * "Needs attention" lost its per-row description line and only shows items that
//     actually have a count, so it stops being a wall of zeros.
// Net effect: the whole dashboard fits in roughly one desktop screen instead of four.
//
// CHANGE: 2026-11-14 (follow-up) — owner: "i dontt want payment or candidate on top,
// else ensure all stats are smaller on top without scroll on desktop" + "have a last
// updated tag on refresh button". WHAT:
//   * The headline row is no longer four/six big cards. It is a 14-tile MINI grid
//     (value + label, no icon, no hint) in `grid-cols-2 sm:3 md:4 xl:7`, so every
//     non-financial stat is on screen without scrolling on a desktop.
//   * Payments (orders / awaiting / paid / revenue) and careers (applications /
//     candidate accounts) are removed from that row and live in the "Payments &
//     careers" card at the bottom, next to recent leads.
//   * TSS pending, bug reports 24h and leads 24h go amber when non-zero.
//   * The last-updated timestamp is a caption under the Refresh button.
//
// CHANGE: 2026-11-16 — owner: "admin panel is too complex, reduce unwanted things and
// remove transaction logs as they are test". The whole Payments module (/admin/payments
// ledger + summary, its API route and sidebar entry) is gone because every order in it
// is a demo/test order. This dashboard therefore drops every payment surface too: the
// "Recent orders" panel, the "Orders awaiting payment" attention row, the four payment
// totals and their now-dead types/helpers. Careers (applications + candidate accounts)
// stays as a compact card at the bottom — no other screen was removed.
//
// CHANGE: 2026-11-25 — engaging redesign, hand-adapted from the SmartIQ "command center"
// the owner asked for on 2026-11-24 (that build landed in the Smart Tutor app, never here).
// WHAT: a compact teal gradient hero (greeting + date + the existing system chip/Refresh),
// polished tiles and panels, and an "Activity pulse" strip driven by REAL data — a 7-day
// lead sparkline (`leadTrend`). CHANGE: 2026-12-02 — the TSS-renewals progress ring was
// removed: TSS renewal totals are an unwanted metric per the owner; the graph now runs
// full width. Brand stays teal;
// the navy sidebar / role hero / quick-actions / schedule / notices modules are NOT ported.
// WHAT IS DELIBERATELY UNCHANGED: the page order and every rule set on 2026-11-14/16 —
// the 14 non-financial mini tiles stay first and above the fold, no payment or candidate
// figure appears above them, Careers stays last, and no admin screen was added or removed.

// 2026-11-25 — the activity pulse needs the real 7-day series returned by /api/admin/stats.
// `leadTrend` is additive; the API keeps every previous key.
// CHANGE: 2026-12-02 — leadTrend includes date labels; UTM ranking added for campaign tracking.
type LeadTrendPoint = { date: string; label: string; count: number };
type UtmRank = { source: string; medium: string; campaign: string; leads: number; lastSeen: string | null };

type HealthStatus = {
  status: string;
  mongodb: string;
  timestamp: string;
  version: string;
  mongodb_error?: string;
};

type RecentLead = {
  name: string;
  email: string;
  formType: string;
  service: string;
  createdAt: string | null;
};

type AdminStats = {
  submissions: number;
  problemReports: number;
  tssRenewals: number;
  applications: number;
  visitors: number;
  accounts: number;
  chats: number;
  drafts: number;
  faq: number;
  submissionsLast24h: number;
  submissionsLast7d: number;
  problemReportsLast24h: number;
  tssPending: number;
  applicationsLast24h: number;
  applicationsLast7d?: number;
  accountsLast24h?: number;
  visitorsLast24h: number;
  chatsLast24h: number;
  draftsLast24h: number;
  // CHANGE: 2026-12-05 — count of submissions the blocklist filtered (kept for audit).
  blockedSubmissions?: number;
  recentLeads: RecentLead[];
  leadTrend?: LeadTrendPoint[];
  utmRanking?: UtmRank[];
};

function formatRelative(value: string | null | undefined): string {
  const ms = toDateMs(value);
  if (!Number.isFinite(ms)) return '—';
  const diff = Date.now() - ms;
  const mins = Math.round(diff / 60000);
  if (mins < 1) return 'just now';
  if (mins < 60) return `${mins}m ago`;
  const hours = Math.round(mins / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.round(hours / 24);
  return `${days}d ago`;
}

// CHANGE: 2026-11-14 (follow-up) — the KPI tiles no longer carry icons, so only the two
// glyphs still in use remain: the Refresh spinner and the error-banner warning.
const ICONS = {
  bugs: 'M12 9v2m0 4h.01M4.75 20h14.5a2.25 2.25 0 001.95-3.38L14.2 4.62a2.25 2.25 0 00-3.9 0L2.8 16.62A2.25 2.25 0 004.75 20z',
  refresh: 'M21 12a9 9 0 1 1-9-9c2.52 0 4.93 1 6.74 2.74L21 8M21 3v5h-5',
} as const;

function Icon({ path, className = 'w-4 h-4' }: { path: string; className?: string }) {
  return (
    <svg
      className={className}
      fill="none"
      viewBox="0 0 24 24"
      stroke="currentColor"
      strokeWidth={2.2}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d={path} />
    </svg>
  );
}

type StatTileProps = {
  label: string;
  value: React.ReactNode;
  href: string;
  warn?: boolean;
};

// CHANGE: 2026-11-14 (follow-up) — the headline tiles are now MINI tiles: one value and
// one label, no icon, no hint. Fourteen of them fit in two rows on a desktop, so every
// non-financial stat is above the fold instead of half of them being below it. Payment
// and careers numbers were moved out of this row entirely (owner's ask); payments were
// then removed with the whole Payments module on 2026-11-16, leaving only the small
// Careers card at the bottom.
function StatTile({ label, value, href, warn }: StatTileProps) {
  return (
    <Link
      href={href}
      title={label}
      className="rounded-lg border border-slate-200 bg-white px-2.5 py-2 shadow-sm transition-[box-shadow,border-color,background-color] hover:border-teal-200 hover:bg-teal-50/40 hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-400 focus-visible:ring-offset-1"
    >
      <span
        className={`block truncate text-base font-black leading-none tabular-nums ${
          warn ? 'text-amber-700' : 'text-slate-900'
        }`}
      >
        {value}
      </span>
      <span className="mt-1 block truncate text-[10px] font-bold uppercase tracking-[0.1em] text-slate-500">
        {label}
      </span>
    </Link>
  );
}

function Skeleton({ className }: { className: string }) {
  return <div className={`animate-pulse rounded-lg bg-slate-200/70 ${className}`} aria-hidden="true" />;
}

// CHANGE: 2026-11-25 — compact area sparkline adapted from the SmartIQ command center.
// CHANGE: 2026-12-02 — accepts labeled points so the graph is readable (date labels/tooltips),
// and fixes "graph not looking good" by adding grid, points, and min-height-aware rendering.
// CHANGE: 2026-12-02 (follow-up) — the graph felt stretched. The old SVG used
// preserveAspectRatio="none" over a fixed 320-wide viewBox, so on a wide dashboard card the
// line was stretched horizontally and the dots rendered as ellipses. It now measures its
// container with ResizeObserver and draws 1:1 at that pixel width, with a height that grows
// gently with width, an axis label for the peak/zero, and perfectly round points.
//
// CHANGE: 2026-12-04 — owner: "graph is broken and stuck in constant loading state". Root
// cause: the empty-state early return rendered a div WITHOUT `wrapRef`, so the mount-only
// measuring effect found `wrapRef.current === null`, returned, and never re-ran when the
// stats finally arrived — width stayed 0 and the placeholder showed forever. The ref'd
// wrapper now always renders and the empty state lives INSIDE it, so measurement attaches
// on the first pass and the chart paints as soon as `leadTrend` lands.
function Sparkline({ points }: { points: LeadTrendPoint[] }) {
  const gradientId = `lead-spark-${React.useId().replace(/:/g, '')}`;
  const wrapRef = React.useRef<HTMLDivElement | null>(null);
  const [width, setWidth] = React.useState(0);
  const values = points.map((p) => p.count);
  const hasSeries = values.length >= 2;

  React.useEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    const measure = () => setWidth(Math.max(0, Math.round(el.clientWidth)));
    measure();
    if (typeof ResizeObserver === 'undefined') {
      window.addEventListener('resize', measure);
      return () => window.removeEventListener('resize', measure);
    }
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  // Height follows width a little so a wide card gets a taller chart instead of a flat line,
  // capped so the panel never dominates the dashboard.
  const height = Math.round(Math.min(160, Math.max(96, width * 0.2)));
  const padL = 8;
  const padR = 30;
  const padT = 12;
  const padB = 22;
  const plotW = Math.max(1, width - padL - padR);
  const plotH = Math.max(1, height - padT - padB);
  const peak = Math.max(...values);
  const scaleMax = Math.max(1, peak);
  const baseline = padT + plotH;
  const coords = hasSeries
    ? values.map((value, index) => ({
        x: padL + (index / (values.length - 1)) * plotW,
        y: padT + (1 - value / scaleMax) * plotH,
        value,
        label: points[index]?.label || '',
      }))
    : [];
  const line = coords.map((c) => `${c.x},${c.y}`).join(' ');
  const area = hasSeries
    ? `${line} ${coords[coords.length - 1].x},${baseline} ${coords[0].x},${baseline}`
    : '';

  return (
    <div ref={wrapRef} className="w-full">
      {!hasSeries || width < 1 ? (
        <div className="h-24 w-full rounded-lg bg-slate-100/70" aria-hidden="true" />
      ) : (
        <svg
          width={width}
          height={height}
          viewBox={`0 0 ${width} ${height}`}
          className="block w-full"
          role="img"
          aria-label={`New leads over the last seven days: ${coords.map((c) => `${c.label} ${c.value}`).join(', ')}`}
        >
          <defs>
            <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#006569" stopOpacity="0.22" />
              <stop offset="100%" stopColor="#006569" stopOpacity="0" />
            </linearGradient>
          </defs>
          {[0, 1, 2, 3, 4].map((i) => {
            const y = padT + (i / 4) * plotH;
            return (
              <line
                key={i}
                x1={padL}
                x2={padL + plotW}
                y1={y}
                y2={y}
                stroke={i === 4 ? '#C5E3E3' : '#DDEFEF'}
                strokeWidth="1"
                strokeDasharray={i === 4 ? undefined : '3 5'}
              />
            );
          })}
          <polygon points={area} fill={`url(#${gradientId})`} />
          <polyline
            points={line}
            fill="none"
            stroke="#006569"
            strokeWidth="2.5"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          {coords.map((c, i) => {
            const isLast = i === coords.length - 1;
            return (
              <g key={i}>
                <circle
                  cx={c.x}
                  cy={c.y}
                  r={isLast ? 4 : 3.25}
                  fill={isLast ? '#006569' : '#fff'}
                  stroke={isLast ? '#fff' : '#006569'}
                  strokeWidth="2"
                >
                  <title>{`${c.label}: ${c.value} leads`}</title>
                </circle>
              </g>
            );
          })}
          <text x={width - 2} y={padT + 3} textAnchor="end" fontSize="9" fontWeight="700" fill="#94a3b8">
            {scaleMax}
          </text>
          <text x={width - 2} y={baseline + 3} textAnchor="end" fontSize="9" fontWeight="700" fill="#94a3b8">
            0
          </text>
          {coords.map((c, i) => (
            <text
              key={`label-${i}`}
              x={c.x}
              y={height - 5}
              textAnchor={i === 0 ? 'start' : i === coords.length - 1 ? 'end' : 'middle'}
              fontSize="9"
              fontWeight="600"
              fill="#94a3b8"
            >
              {c.label}
            </text>
          ))}
        </svg>
      )}
    </div>
  );
}

export default function AdminDashboard() {
  const [health, setHealth] = useState<HealthStatus | null>(null);
  const [stats, setStats] = useState<AdminStats | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [lastUpdated, setLastUpdated] = useState<Date | null>(null);
  // CHANGE: 2026-11-25 — the hero greeting/date are set in an effect, never computed during
  // render: this is a client component prerendered on the server, so Date.now() there would
  // differ at hydration. The defaults are stable, so first paint matches on both sides.
  const [greeting, setGreeting] = useState('Welcome');
  const [dateLabel, setDateLabel] = useState('');

  // CHANGE: 2026-12-04 — owner: "graph is broken and stuck in constant loading state ...
  // don't make it dynamic, cache it". Two fixes:
  //  1. `/api/admin/stats` is now cached server-side for 60 s (see the route), so a dashboard
  //     open paints from cache instead of re-aggregating Atlas on every mount.
  //  2. Each request gets its own timeout. Before this, `Promise.all` waited on BOTH the
  //     health ping and the stats call, so a slow Mongo health check could keep `loading`
  //     true indefinitely and leave the whole page (graph included) in skeletons.
  // `force=true` (the Refresh button) bypasses the cache with `?refresh=1`.
  const fetchData = async (force = false) => {
    setRefreshing(true);
    setError(null);

    const fetchJson = async (url: string, timeoutMs: number) => {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), timeoutMs);
      try {
        const res = await fetch(url, { cache: 'no-store', signal: controller.signal });
        const body = await res.json().catch(() => null);
        return { res, body };
      } finally {
        clearTimeout(timer);
      }
    };

    try {
      const [healthResult, statsResult] = await Promise.allSettled([
        fetchJson('/api/health', 8_000),
        fetchJson(`/api/admin/stats${force ? '?refresh=1' : ''}`, 20_000),
      ]);

      if (healthResult.status === 'fulfilled' && healthResult.value.body) {
        setHealth(healthResult.value.body);
      }

      if (statsResult.status === 'rejected') throw statsResult.reason;
      const { res: statsRes, body: statsData } = statsResult.value;
      if (!statsRes.ok) throw new Error(`Stats request failed (${statsRes.status})`);
      if (statsData?.error) throw new Error(String(statsData.error));
      setStats(statsData);
      setLastUpdated(new Date());
    } catch (err) {
      console.error('Failed to fetch dashboard data:', err);
      setError(err instanceof Error ? err.message : 'Could not load dashboard data.');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useEffect(() => {
    const hour = new Date().getHours();
    setGreeting(hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening');
    setDateLabel(
      new Date().toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long' })
    );
    fetchData();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const healthy = health?.status === 'ok';
  const dbConnected = health?.mongodb === 'connected';
  const s = stats;

  // CHANGE: 2026-11-14 — only rows that actually have a count are rendered, and the
  // per-row description line is gone. The queue is a short action list now, not a
  // 4-row block of zeros with prose.
  const attention = (
    [
      {
        label: 'TSS renewals waiting',
        count: s?.tssPending ?? 0,
        href: '/admin/tss-renewals',
      },
      {
        label: 'Bug reports · last 24h',
        count: s?.problemReportsLast24h ?? 0,
        href: '/admin/problem-reports',
      },
      {
        label: 'New leads · last 24h',
        count: s?.submissionsLast24h ?? 0,
        href: '/admin/submissions',
      },
    ] as { label: string; count: number; href: string }[]
  ).filter((item) => item.count > 0);

  // CHANGE: 2026-11-16 — the four payment rows were removed with the whole Payments
  // module (all orders in it were test orders). Careers stays: it is a real screen and
  // the owner asked to keep every other admin screen. Same compact label · value · hint
  // rows, now in a full-width card at the bottom of the page.
  const ready = !loading && !!s;
  const num = (n: number | undefined) => (ready ? n ?? 0 : '—');

  return (
    <div className="mx-auto max-w-7xl space-y-4">
      {/* CHANGE: 2026-11-25 — compact teal gradient hero adapted from the SmartIQ design the
          owner pasted. Kept deliberately shallow so the 14 stat tiles still fit above the fold
          on a desktop. The system chip, inline "Updated" caption and Refresh button keep the
          exact 2026-11-15 alignment and behaviour — only their colours change for the dark band. */}
      <header className="relative isolate overflow-hidden rounded-2xl border border-[#033B38]/20 bg-gradient-to-br from-[#006569] via-[#045A57] to-[#033B38] px-4 py-4 text-white shadow-sm shadow-teal-900/10 sm:px-5">
        <div
          className="pointer-events-none absolute -right-12 -top-16 h-40 w-40 rounded-full bg-white/10 blur-2xl"
          aria-hidden="true"
        />
        <div
          className="pointer-events-none absolute -bottom-20 right-1/3 h-36 w-36 rounded-full border border-white/10"
          aria-hidden="true"
        />
        <div className="relative z-10 flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0">
            <p className="flex items-center gap-1.5 text-[10px] font-black uppercase tracking-[0.18em] text-teal-50/90">
              <Sparkles className="h-3 w-3 shrink-0" aria-hidden="true" />
              Sarvadnya Infotech
            </p>
            <h1 className="mt-1.5 text-2xl font-black leading-tight tracking-tight text-white">
              {greeting}, Admin
            </h1>
            <p className="mt-0.5 text-[11px] font-medium text-teal-50/90">{dateLabel}</p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div
              className="flex items-center gap-2 rounded-xl border border-white/20 bg-white/10 px-3 py-2 backdrop-blur-sm"
              role="status"
              aria-live="polite"
            >
              <span
                className={`h-2 w-2 rounded-full ${
                  loading ? 'bg-white/40' : healthy ? 'bg-teal-200' : 'bg-rose-300'
                } ${!loading && healthy ? 'animate-pulse' : ''}`}
                aria-hidden="true"
              />
              <span className="text-xs font-bold text-white">
                {loading ? 'Checking system…' : healthy ? 'System operational' : 'System error'}
              </span>
              <span className="hidden h-4 w-px bg-white/20 sm:block" aria-hidden="true" />
              <span
                className={`hidden text-xs font-bold sm:block ${
                  dbConnected ? 'text-teal-100' : 'text-rose-200'
                }`}
              >
                DB {dbConnected ? 'connected' : 'disconnected'}
              </span>
              <span className="hidden h-4 w-px bg-white/20 md:block" aria-hidden="true" />
              <span className="hidden text-xs font-bold text-teal-100 md:block">
                {health?.version || 'v1.1.391'}
              </span>
            </div>

            {/* CHANGE: 2026-11-15 — owner: "last refresh time takes refresh button out of
                line". The caption used to be stacked UNDER the button, so that column grew
                taller than the system chip and `items-center` pushed the button up off the
                chip's centre line. It is now INLINE beside the button: the row wrapper keeps
                the timestamp glued to the button (it can never wrap away from it) and adds no
                height, so everything on the header line shares one centre. The caption sits
                BEFORE the button so a changing timestamp grows leftwards and never nudges the
                button. Button padding py-2.5 → py-2 so its height (32 px) matches the chip's.
                The caption stays outside the <button> — not clickable, plain status text. */}
            <div className="flex items-center gap-2">
              <span className="whitespace-nowrap text-[10px] font-semibold text-teal-50/90">
                {lastUpdated
                  ? `Updated ${lastUpdated.toLocaleTimeString('en-IN', {
                      hour: '2-digit',
                      minute: '2-digit',
                    })}`
                  : 'Not updated yet'}
              </span>
              <button
                onClick={() => fetchData(true)}
                disabled={refreshing}
                className="inline-flex shrink-0 items-center gap-2 rounded-xl bg-white px-4 py-2 text-xs font-bold text-[#006569] shadow-sm transition-all hover:bg-teal-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white focus-visible:ring-offset-2 focus-visible:ring-offset-[#006569] active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-60"
              >
                <Icon
                  path={ICONS.refresh}
                  className={`h-4 w-4 ${refreshing ? 'animate-spin' : ''}`}
                />
                {refreshing ? 'Refreshing…' : 'Refresh'}
              </button>
            </div>
          </div>
        </div>
      </header>

      {error && (
        <div
          role="alert"
          className="flex items-start gap-3 rounded-2xl border border-rose-100 bg-rose-50 p-4"
        >
          <span className="mt-0.5 text-rose-500">
            <Icon path={ICONS.bugs} />
          </span>
          <div>
            <p className="text-sm font-bold text-rose-900">Dashboard data could not be loaded</p>
            <p className="mt-0.5 text-xs font-medium text-rose-700">{error}</p>
            <p className="mt-1 text-xs text-rose-600">
              Check the database connection, then press Refresh.
            </p>
          </div>
        </div>
      )}

      {health?.mongodb_error && (
        <div className="rounded-2xl border border-rose-100 bg-rose-50 p-4">
          <p className="text-sm font-bold text-rose-900">Database connection error</p>
          <p className="mt-1 break-all font-mono text-xs text-rose-700">{health.mongodb_error}</p>
        </div>
      )}

      {/* 1 · Key stats — CHANGE: 2026-12-02 — owner asked to remove unwanted metrics
          (draft, TSS renewal total, FAQ entries) and highlight important ones
          (accounts registered, job applications). Tiles reordered by importance. */}
      <section aria-label="Key site statistics">
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-6">
          {loading || !s ? (
            Array.from({ length: 12 }).map((_, i) => (
              <div key={i} className="rounded-lg border border-slate-200 bg-white px-2.5 py-2">
                <Skeleton className="h-4 w-10" />
                <Skeleton className="mt-2 h-2.5 w-16" />
              </div>
            ))
          ) : (
            <>
              <StatTile label="Leads · 24h" value={s.submissionsLast24h} href="/admin/submissions" warn={s.submissionsLast24h > 0} />
              <StatTile label="Leads · 7d" value={s.submissionsLast7d} href="/admin/submissions" />
              <StatTile label="Total leads" value={s.submissions} href="/admin/submissions" />
              <StatTile label="Visitors · 24h" value={s.visitorsLast24h} href="/admin/visitors" />
              <StatTile label="Unique visitors" value={s.visitors} href="/admin/visitors" />
              <StatTile label="Job apps · 24h" value={s.applicationsLast24h} href="/admin/careers" warn={s.applicationsLast24h > 0} />
              <StatTile label="Job applications" value={s.applications} href="/admin/careers" />
              <StatTile label="Accounts · 24h" value={s.accountsLast24h ?? 0} href="/admin/careers" />
              <StatTile label="Accounts registered" value={s.accounts} href="/admin/careers" />
              <StatTile label="Chats · 24h" value={s.chatsLast24h} href="/admin/chats" />
              <StatTile label="Bug reports · 24h" value={s.problemReportsLast24h} href="/admin/problem-reports" warn={s.problemReportsLast24h > 0} />
              {/* CHANGE: 2026-12-05 — owner: the TSS-pending tile is replaced by the
                  blocked-submission count, so the tile links to the new audit screen. */}
              <StatTile label="Blocked leads" value={s.blockedSubmissions ?? 0} href="/admin/blocklist?tab=blocked" warn={(s.blockedSubmissions ?? 0) > 0} />
            </>
          )}
        </div>
      </section>

      {/* 2 · Activity pulse + UTM ranking — CHANGE: 2026-12-02 — fixed graph (labeled points,
          grid, tooltip) and added UTM campaign/source ranking for tracking. */}
      <div className="grid grid-cols-1 gap-3 xl:grid-cols-3">
        <section
          className="xl:col-span-2 overflow-hidden rounded-2xl border border-teal-100 bg-gradient-to-r from-[#E5F4F4] via-white to-white shadow-sm"
          aria-label="Activity pulse"
        >
          {/* CHANGE: 2026-12-02 — TSS renewal ring removed: TSS renewal totals are an
              unwanted metric per the owner; the trend graph now uses the full width. */}
          <div className="px-4 py-3">
            <p className="flex items-center gap-1.5 text-[10px] font-black uppercase tracking-[0.16em] text-teal-700">
              <TrendingUp className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              Leads trend (7 days)
              <span className="h-1.5 w-1.5 rounded-full bg-teal-500 motion-safe:animate-pulse" aria-hidden="true" />
            </p>
            <p className="mt-1 flex items-baseline gap-2">
              <span className="text-xl font-black leading-none tabular-nums text-slate-900">{num(s?.submissionsLast7d)}</span>
              <span className="text-[11px] font-semibold text-slate-600">new leads this week</span>
            </p>
            <div className="mt-2 w-full">
              <Sparkline points={ready ? s?.leadTrend ?? [] : []} />
            </div>
            <p className="mt-1.5 text-[10px] font-semibold text-slate-500">
              Loaded from a 60-second cache · press Refresh for live data
            </p>
          </div>
        </section>

        <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm" aria-label="UTM campaign ranking">
          <div className="flex items-center justify-between gap-3 border-b border-slate-100 px-3 py-2.5">
            <h2 className="text-sm font-black text-slate-800">UTM ranking</h2>
            <Link href="/admin/submissions" className="text-[10px] font-bold uppercase tracking-widest text-teal-700 hover:text-[#045A57]">Submissions</Link>
          </div>
          {loading || !s ? (
            <div className="space-y-2 p-3"><Skeleton className="h-7 w-full" /><Skeleton className="h-7 w-full" /><Skeleton className="h-7 w-full" /></div>
          ) : (s.utmRanking?.length ?? 0) === 0 ? (
            <p className="px-3 py-4 text-xs font-semibold text-slate-500">No UTM-tagged leads yet. Add <code className="rounded bg-slate-100 px-1">utm_source</code>, <code className="rounded bg-slate-100 px-1">utm_medium</code>, <code className="rounded bg-slate-100 px-1">utm_campaign</code> to links.</p>
          ) : (
            <ul className="divide-y divide-slate-100">
              {s.utmRanking!.map((u, i) => {
                const max = Math.max(...s.utmRanking!.map((r) => r.leads), 1);
                return (
                  <li key={`${u.source}-${u.medium}-${u.campaign}-${i}`} className="px-3 py-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <div className="min-w-0">
                        <p className="truncate text-xs font-bold text-slate-800">{u.campaign !== '(none)' ? u.campaign : u.source}</p>
                        <p className="truncate text-[10px] text-slate-400">{u.source} / {u.medium}</p>
                      </div>
                      <span className="shrink-0 rounded-md bg-teal-50 px-2 py-0.5 text-xs font-black tabular-nums text-teal-700">{u.leads}</span>
                    </div>
                    <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-slate-100">
                      <div className="h-full rounded-full bg-[#006569]" style={{ width: `${(u.leads / max) * 100}%` }} />
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      </div>

      {/* 3 · Recent leads (2/3) + Needs attention (1/3).
          CHANGE: 2026-11-14 — activity moved up from the bottom of a four-screen
          page; the System-health card is gone (the header chip already shows
          service, database and version).
          CHANGE: 2026-11-14 (follow-up) — leads come before activity: the owner does
          not want payment content high on the page. CHANGE: 2026-11-16 — the orders
          panel below was removed with the Payments module, so leads are now the only
          recent-activity feed on the page. */}
      <div className="grid grid-cols-1 gap-3 lg:grid-cols-3">
        <div className="lg:col-span-2">
          <RecentPanel
            title="Recent leads"
            href="/admin/submissions"
            hrefLabel="Open submissions"
            loading={loading}
            empty={!loading && (s?.recentLeads?.length ?? 0) === 0}
            emptyText="No form submissions yet."
          >
            {(s?.recentLeads ?? []).map((lead, i) => (
              <li
                key={`${lead.email}-${lead.createdAt}-${i}`}
                className="flex items-center justify-between gap-3 px-3 py-2.5"
              >
                <span className="min-w-0">
                  <span className="block truncate text-sm font-bold text-slate-800">
                    {lead.name || lead.email || 'Anonymous lead'}
                  </span>
                  <span className="block truncate text-[11px] text-slate-400">
                    {[lead.formType, lead.service].filter(Boolean).join(' · ') || 'General enquiry'}
                  </span>
                </span>
                <span className="shrink-0 text-[11px] font-semibold text-slate-400">
                  {formatRelative(lead.createdAt)}
                </span>
              </li>
            ))}
          </RecentPanel>
        </div>

        <section
          className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm"
          aria-label="Needs attention"
        >
          <div className="flex items-center justify-between gap-3 border-b border-slate-100 px-3 py-2.5">
            <h2 className="text-sm font-black text-slate-800">Needs attention</h2>
            {attention.length > 0 && (
              <span className="rounded-md bg-amber-50 px-2 py-0.5 text-[10px] font-black tabular-nums text-amber-700">
                {attention.length}
              </span>
            )}
          </div>
          {loading || !s ? (
            <div className="space-y-2 p-3">
              <Skeleton className="h-7 w-full" />
              <Skeleton className="h-7 w-full" />
            </div>
          ) : attention.length === 0 ? (
            <p className="px-3 py-4 text-xs font-semibold text-slate-500">
              Nothing needs attention right now.
            </p>
          ) : (
            <ul className="divide-y divide-slate-100">
              {attention.map((item) => (
                <li key={item.label}>
                  <Link
                    href={item.href}
                    className="flex items-center justify-between gap-3 px-3 py-2.5 transition-colors hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-teal-400"
                  >
                    <span className="min-w-0 truncate text-xs font-bold text-slate-700">
                      {item.label}
                    </span>
                    <span className="shrink-0 rounded-md bg-amber-50 px-2 py-0.5 text-xs font-black tabular-nums text-amber-700">
                      {item.count}
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>

      {/* 4 · Careers — CHANGE: 2026-12-02 — promoted to important (owner feedback).
          Shows accounts registered and job applications prominently. */}
      <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm" aria-label="Careers">
        <div className="flex items-center justify-between gap-3 border-b border-slate-100 px-3 py-2.5">
          <h2 className="text-sm font-black text-slate-800">Careers</h2>
          <Link href="/admin/careers" className="text-[10px] font-bold uppercase tracking-widest text-teal-700 hover:text-[#045A57]">Open careers</Link>
        </div>
        <div className="grid grid-cols-1 gap-3 p-3 sm:grid-cols-2 lg:grid-cols-4">
          <Link href="/admin/careers" className="rounded-xl border border-teal-100 bg-teal-50/40 p-3 hover:border-teal-200">
            <p className="text-[10px] font-bold uppercase tracking-widest text-slate-500">Accounts registered</p>
            <p className="mt-1 text-2xl font-black tabular-nums text-slate-900">{num(s?.accounts)}</p>
            <p className="text-[11px] text-slate-500">{ready ? `${s?.accountsLast24h ?? 0} in last 24h` : '—'}</p>
          </Link>
          <Link href="/admin/careers" className="rounded-xl border border-teal-100 bg-teal-50/40 p-3 hover:border-teal-200">
            <p className="text-[10px] font-bold uppercase tracking-widest text-slate-500">Job applications</p>
            <p className="mt-1 text-2xl font-black tabular-nums text-slate-900">{num(s?.applications)}</p>
            <p className="text-[11px] text-slate-500">{ready ? `${s?.applicationsLast24h ?? 0} / 24h · ${s?.applicationsLast7d ?? 0} / 7d` : '—'}</p>
          </Link>
          <Link href="/admin/submissions" className="rounded-xl border border-slate-200 bg-white p-3 hover:border-teal-200">
            <p className="text-[10px] font-bold uppercase tracking-widest text-slate-500">Total leads</p>
            <p className="mt-1 text-2xl font-black tabular-nums text-slate-900">{num(s?.submissions)}</p>
            <p className="text-[11px] text-slate-500">{ready ? `${s?.submissionsLast24h ?? 0} / 24h` : '—'}</p>
          </Link>
          <Link href="/admin/visitors" className="rounded-xl border border-slate-200 bg-white p-3 hover:border-teal-200">
            <p className="text-[10px] font-bold uppercase tracking-widest text-slate-500">Unique visitors</p>
            <p className="mt-1 text-2xl font-black tabular-nums text-slate-900">{num(s?.visitors)}</p>
            <p className="text-[11px] text-slate-500">{ready ? `${s?.visitorsLast24h ?? 0} / 24h` : '—'}</p>
          </Link>
        </div>
      </section>
    </div>
  );
}

function RecentPanel({
  title,
  href,
  hrefLabel,
  loading,
  empty,
  emptyText,
  children,
}: {
  title: string;
  href: string;
  hrefLabel: string;
  loading: boolean;
  empty: boolean;
  emptyText: string;
  children: React.ReactNode;
}) {
  return (
    <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
      <div className="flex items-center justify-between gap-3 border-b border-slate-100 px-4 py-3">
        <h2 className="text-sm font-black text-slate-800">{title}</h2>
        <Link
          href={href}
          className="text-[11px] font-bold uppercase tracking-widest text-teal-700 transition-colors hover:text-[#045A57]"
        >
          {hrefLabel}
        </Link>
      </div>
      {loading ? (
        <div className="space-y-2 p-4">
          <Skeleton className="h-9 w-full" />
          <Skeleton className="h-9 w-full" />
          <Skeleton className="h-9 w-full" />
        </div>
      ) : empty ? (
        <p className="p-6 text-center text-sm font-medium text-slate-400">{emptyText}</p>
      ) : (
        <ul className="divide-y divide-slate-100">{children}</ul>
      )}
    </section>
  );
}
