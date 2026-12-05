'use client';

// CHANGE: 2026-12-05 — owner: blocked lead data must be visible in the admin panel.
// This screen is read-only on purpose: a blocked submission is kept for audit, never
// emailed to the team, and the submitter already received the one generic rejection reply.
// Manually removing a number from the blocklist stays on /admin/blocklist.
import { useCallback, useEffect, useState } from 'react';

type BlockedSubmission = {
  _id: string;
  createdAt?: string;
  name?: string;
  email?: string;
  contact?: string;
  contactNormalized?: string;
  formType?: string;
  service?: string;
  description?: string;
  destination?: string;
  blockedReason?: string;
  ip?: string;
  userAgent?: string;
  geo?: {
    country?: string;
    region?: string;
    city?: string;
    isp?: string;
    proxy?: boolean;
    hosting?: boolean;
  } | null;
  utmParams?: {
    source?: string;
    medium?: string;
    campaign?: string;
  } | null;
};

type Pagination = {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
};

const PAGE_SIZE = 20;

function formatDateTime(value?: string) {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function locationOf(entry: BlockedSubmission) {
  const geo = entry.geo;
  if (!geo) return '—';
  return [geo.city, geo.region, geo.country].filter(Boolean).join(', ') || '—';
}

export default function AdminBlockedSubmissionsPage() {
  const [submissions, setSubmissions] = useState<BlockedSubmission[]>([]);
  const [pagination, setPagination] = useState<Pagination>({
    page: 1,
    limit: PAGE_SIZE,
    total: 0,
    totalPages: 1,
  });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [searchInput, setSearchInput] = useState('');
  const [search, setSearch] = useState('');
  const [expanded, setExpanded] = useState<string | null>(null);

  const fetchData = useCallback(
    async (page = 1, term = search) => {
      setLoading(true);
      setError(null);
      try {
        const params = new URLSearchParams({
          page: String(page),
          limit: String(PAGE_SIZE),
          sortBy: 'createdAt',
          sortDir: 'desc',
        });
        if (term.trim()) params.set('search', term.trim());

        const res = await fetch(`/api/admin/blocked-submissions?${params.toString()}`, {
          cache: 'no-store',
        });
        if (!res.ok) throw new Error(`Request failed (${res.status})`);
        const data = await res.json();
        setSubmissions(Array.isArray(data?.submissions) ? data.submissions : []);
        if (data?.pagination) setPagination(data.pagination);
      } catch (err) {
        console.error('Error fetching blocked submissions:', err);
        setError('Could not load blocked submissions.');
        setSubmissions([]);
      } finally {
        setLoading(false);
      }
    },
    [search]
  );

  useEffect(() => {
    fetchData(1, '');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const submitSearch = (event: React.FormEvent) => {
    event.preventDefault();
    setSearch(searchInput);
    setExpanded(null);
    fetchData(1, searchInput);
  };

  const clearSearch = () => {
    setSearchInput('');
    setSearch('');
    setExpanded(null);
    fetchData(1, '');
  };

  const goToPage = (page: number) => {
    if (page < 1 || page > pagination.totalPages || page === pagination.page) return;
    setExpanded(null);
    fetchData(page);
  };

  return (
    <div className="mx-auto max-w-6xl space-y-4">
      <header className="rounded-2xl border border-teal-100 bg-gradient-to-br from-[#006569] via-[#045A57] to-[#033B38] px-4 py-4 text-white shadow-sm">
        <h1 className="text-2xl font-black leading-tight tracking-tight">Blocked submissions</h1>
        <p className="mt-1 max-w-3xl text-xs font-medium text-teal-50/90">
          Every submission whose contact number matched the blocklist. They are saved here for
          audit but were never emailed to the team; the submitter received one generic rejection
          reply.
        </p>
      </header>

      <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
        <div className="flex flex-wrap items-end justify-between gap-3 border-b border-slate-100 px-4 py-3">
          <div className="flex items-center gap-2">
            <h2 className="text-sm font-black text-slate-800">Blocked leads</h2>
            <span className="rounded-md bg-rose-50 px-2 py-0.5 text-xs font-black tabular-nums text-rose-600">
              {pagination.total}
            </span>
          </div>

          <form onSubmit={submitSearch} className="flex items-center gap-2">
            <label htmlFor="blocked-search" className="sr-only">
              Search blocked submissions
            </label>
            <input
              id="blocked-search"
              value={searchInput}
              onChange={(event) => setSearchInput(event.target.value)}
              placeholder="Name, phone, email, IP…"
              className="w-52 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-800 outline-none focus:border-teal-400 focus:ring-2 focus:ring-teal-100 sm:w-64"
            />
            <button
              type="submit"
              className="rounded-lg bg-[#006569] px-3 py-1.5 text-[10px] font-bold uppercase tracking-widest text-white transition-colors hover:bg-[#045A57] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-300"
            >
              Search
            </button>
            {search && (
              <button
                type="button"
                onClick={clearSearch}
                className="rounded-lg border border-slate-200 px-3 py-1.5 text-[10px] font-bold uppercase tracking-widest text-slate-600 transition-colors hover:bg-slate-50"
              >
                Clear
              </button>
            )}
          </form>
        </div>

        {error && (
          <div className="border-b border-rose-100 bg-rose-50 px-4 py-3">
            <p className="text-xs font-bold text-rose-700">{error}</p>
          </div>
        )}

        {loading ? (
          <div className="space-y-2 p-4" aria-busy="true" aria-label="Loading blocked submissions">
            {Array.from({ length: 4 }).map((_, i) => (
              <div key={i} className="h-14 animate-pulse rounded bg-slate-100" />
            ))}
          </div>
        ) : submissions.length === 0 ? (
          <p className="px-4 py-8 text-center text-xs font-semibold text-slate-500">
            {search
              ? `No blocked submissions match “${search}”.`
              : 'No blocked submissions yet. When a blocklisted number submits a form, it appears here.'}
          </p>
        ) : (
          <ul className="divide-y divide-slate-100">
            {submissions.map((entry) => {
              const isOpen = expanded === entry._id;
              return (
                <li key={entry._id} className="px-4 py-3">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-bold text-slate-900">
                          {entry.name || 'Unnamed'}
                        </span>
                        <span className="rounded-full border border-rose-100 bg-rose-50 px-2 py-0.5 text-[9px] font-bold uppercase tracking-widest text-rose-600">
                          {entry.formType || 'form'}
                        </span>
                        {entry.service && (
                          <span className="text-[11px] font-semibold text-slate-500">
                            {entry.service}
                          </span>
                        )}
                      </p>
                      <p className="mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[11px] text-slate-500">
                        <span className="font-mono font-semibold text-slate-700">
                          {entry.contact || entry.contactNormalized || 'no phone'}
                        </span>
                        {entry.email && <span className="truncate">{entry.email}</span>}
                        <span>{locationOf(entry)}</span>
                      </p>
                      {entry.description && (
                        <p className={`mt-1 text-xs text-slate-600 ${isOpen ? '' : 'line-clamp-2'}`}>
                          {entry.description}
                        </p>
                      )}
                    </div>

                    <div className="flex shrink-0 items-center gap-3">
                      <span className="whitespace-nowrap text-[11px] font-semibold text-slate-400">
                        {formatDateTime(entry.createdAt)}
                      </span>
                      <button
                        type="button"
                        onClick={() => setExpanded(isOpen ? null : entry._id)}
                        aria-expanded={isOpen}
                        className="rounded-lg border border-slate-200 px-3 py-1.5 text-[10px] font-bold uppercase tracking-widest text-slate-600 transition-colors hover:bg-slate-50"
                      >
                        {isOpen ? 'Hide' : 'Details'}
                      </button>
                    </div>
                  </div>

                  <div className="mt-1 flex flex-wrap gap-x-4 gap-y-0.5 text-[10px] font-semibold uppercase tracking-widest text-slate-400">
                    <span>Blocked: {entry.blockedReason || 'blocked-contact'}</span>
                    <span>Page: {entry.destination || '—'}</span>
                    {entry.ip && <span>IP: {entry.ip}</span>}
                  </div>

                  {isOpen && (
                    <dl className="mt-2 grid grid-cols-1 gap-x-6 gap-y-1 rounded-lg bg-slate-50 px-3 py-2 text-[11px] sm:grid-cols-2">
                      <div className="flex gap-2">
                        <dt className="font-bold text-slate-500">Phone</dt>
                        <dd className="font-mono text-slate-800">
                          {entry.contact || entry.contactNormalized || '—'}
                        </dd>
                      </div>
                      <div className="flex gap-2">
                        <dt className="font-bold text-slate-500">Normalized</dt>
                        <dd className="font-mono text-slate-800">
                          {entry.contactNormalized || '—'}
                        </dd>
                      </div>
                      <div className="flex gap-2">
                        <dt className="font-bold text-slate-500">Email</dt>
                        <dd className="break-all text-slate-800">{entry.email || '—'}</dd>
                      </div>
                      <div className="flex gap-2">
                        <dt className="font-bold text-slate-500">Destination</dt>
                        <dd className="text-slate-800">{entry.destination || '—'}</dd>
                      </div>
                      <div className="flex gap-2">
                        <dt className="font-bold text-slate-500">Location</dt>
                        <dd className="text-slate-800">{locationOf(entry)}</dd>
                      </div>
                      <div className="flex gap-2">
                        <dt className="font-bold text-slate-500">IP</dt>
                        <dd className="font-mono text-slate-800">{entry.ip || '—'}</dd>
                      </div>
                      <div className="flex gap-2">
                        <dt className="font-bold text-slate-500">ISP</dt>
                        <dd className="text-slate-800">{entry.geo?.isp || '—'}</dd>
                      </div>
                      <div className="flex gap-2">
                        <dt className="font-bold text-slate-500">Flags</dt>
                        <dd className="text-slate-800">
                          {[entry.geo?.proxy && 'proxy', entry.geo?.hosting && 'hosting']
                            .filter(Boolean)
                            .join(', ') || 'none'}
                        </dd>
                      </div>
                      <div className="flex gap-2">
                        <dt className="font-bold text-slate-500">UTM</dt>
                        <dd className="text-slate-800">
                          {[entry.utmParams?.source, entry.utmParams?.medium, entry.utmParams?.campaign]
                            .filter(Boolean)
                            .join(' / ') || '—'}
                        </dd>
                      </div>
                      <div className="flex gap-2 sm:col-span-2">
                        <dt className="font-bold text-slate-500">User agent</dt>
                        <dd className="break-all text-slate-600">{entry.userAgent || '—'}</dd>
                      </div>
                    </dl>
                  )}
                </li>
              );
            })}
          </ul>
        )}

        {!loading && pagination.totalPages > 1 && (
          <div className="flex items-center justify-between gap-3 border-t border-slate-100 px-4 py-3">
            <p className="text-[11px] font-semibold text-slate-500">
              Page {pagination.page} of {pagination.totalPages} · {pagination.total} blocked
            </p>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => goToPage(pagination.page - 1)}
                disabled={pagination.page <= 1}
                className="rounded-lg border border-slate-200 px-3 py-1.5 text-[10px] font-bold uppercase tracking-widest text-slate-600 transition-colors hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40"
              >
                Previous
              </button>
              <button
                type="button"
                onClick={() => goToPage(pagination.page + 1)}
                disabled={pagination.page >= pagination.totalPages}
                className="rounded-lg border border-slate-200 px-3 py-1.5 text-[10px] font-bold uppercase tracking-widest text-slate-600 transition-colors hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40"
              >
                Next
              </button>
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
