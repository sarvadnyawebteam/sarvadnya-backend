'use client';

// CHANGE: 2026-12-05 — the sidebar's two blocking screens were merged into this ONE screen.
// Owner: "merge both blocking based sidebar options into one." Tab 1 manages the numbers that
// suppress team mail; tab 2 is the read-only audit list of submissions those numbers filtered.
// The old /admin/blocked-submissions URL redirects here with ?tab=blocked.
import { useEffect, useState } from 'react';
import BlocklistTab from './blocklist-tab';
import BlockedLeadsTab from './blocked-leads-tab';

type Tab = 'blocklist' | 'blocked';

export default function AdminBlocklistPage() {
  const [tab, setTab] = useState<Tab>('blocklist');

  // Deep link support (?tab=blocked) without useSearchParams: that hook would force a Suspense
  // boundary and turn this page dynamic for no benefit. Reading it after mount keeps SSR stable.
  useEffect(() => {
    const requested = new URLSearchParams(window.location.search).get('tab');
    if (requested === 'blocked') setTab('blocked');
  }, []);

  const changeTab = (next: Tab) => {
    setTab(next);
    const url = new URL(window.location.href);
    if (next === 'blocked') url.searchParams.set('tab', 'blocked');
    else url.searchParams.delete('tab');
    window.history.replaceState(null, '', url.toString());
  };

  return (
    <div className="mx-auto max-w-6xl space-y-4">
      <header className="rounded-2xl border border-teal-100 bg-gradient-to-br from-[#006569] via-[#045A57] to-[#033B38] px-4 py-4 text-white shadow-sm">
        <h1 className="text-2xl font-black leading-tight tracking-tight">Blocklist</h1>
        <p className="mt-1 max-w-3xl text-xs font-medium text-teal-50/90">
          Blocked numbers still submit successfully, but no lead email reaches the team. Each blocked
          submission is saved on the <strong>Blocked leads</strong> tab for audit, and the submitter
          receives one generic &ldquo;could not be submitted&rdquo; reply.
        </p>
      </header>

      <div role="tablist" aria-label="Blocking" className="flex gap-1 rounded-xl bg-slate-100 p-1">
        <button
          type="button"
          role="tab"
          id="tab-blocklist"
          aria-selected={tab === 'blocklist'}
          aria-controls="panel-blocklist"
          onClick={() => changeTab('blocklist')}
          className={`flex-1 rounded-lg px-4 py-2 text-xs font-bold uppercase tracking-widest transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-300 ${
            tab === 'blocklist'
              ? 'bg-white text-[#006569] shadow-sm'
              : 'text-slate-500 hover:text-slate-700'
          }`}
        >
          Blocklist
        </button>
        <button
          type="button"
          role="tab"
          id="tab-blocked"
          aria-selected={tab === 'blocked'}
          aria-controls="panel-blocked"
          onClick={() => changeTab('blocked')}
          className={`flex-1 rounded-lg px-4 py-2 text-xs font-bold uppercase tracking-widest transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-300 ${
            tab === 'blocked'
              ? 'bg-white text-[#006569] shadow-sm'
              : 'text-slate-500 hover:text-slate-700'
          }`}
        >
          Blocked leads
        </button>
      </div>

      {tab === 'blocklist' ? (
        <div role="tabpanel" id="panel-blocklist" aria-labelledby="tab-blocklist">
          <BlocklistTab />
        </div>
      ) : (
        <div role="tabpanel" id="panel-blocked" aria-labelledby="tab-blocked">
          <BlockedLeadsTab />
        </div>
      )}
    </div>
  );
}
