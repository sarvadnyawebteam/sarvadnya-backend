'use client';

// CHANGE: 2026-12-04 — contact blocklist manager. Numbers added here are read by the public
// form routes: a matching submission is accepted visually, saved for audit, never emailed to
// the team, and the submitter gets one generic rejection email.
import { useEffect, useState } from 'react';

type BlockedContact = {
  _id: string;
  contact: string;
  reason?: string;
  source?: string;
  createdAt?: string;
};

export default function AdminBlocklistPage() {
  const [contacts, setContacts] = useState<BlockedContact[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [contact, setContact] = useState('');
  const [reason, setReason] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const fetchData = async () => {
    setLoading(true);
    try {
      const res = await fetch('/api/admin/blocklist', { cache: 'no-store' });
      const data = await res.json();
      if (Array.isArray(data.contacts)) setContacts(data.contacts);
    } catch (err) {
      console.error('Error fetching blocklist:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchData();
  }, []);

  const handleAdd = async (event: React.FormEvent) => {
    event.preventDefault();
    setError(null);
    setNotice(null);
    setSaving(true);
    try {
      const res = await fetch('/api/admin/blocklist', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ contact, reason }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data?.error || 'Could not add that number.');
        return;
      }
      setNotice(data.created === false ? 'That number was already blocked.' : 'Number blocked.');
      setContact('');
      setReason('');
      await fetchData();
    } catch (err) {
      console.error('Error adding blocked contact:', err);
      setError('Could not add that number.');
    } finally {
      setSaving(false);
    }
  };

  const handleRemove = async (entry: BlockedContact) => {
    if (!confirm(`Remove ${entry.contact} from the blocklist?`)) return;
    setError(null);
    setNotice(null);
    try {
      const res = await fetch(`/api/admin/blocklist?id=${encodeURIComponent(entry._id)}`, {
        method: 'DELETE',
      });
      if (!res.ok && res.status !== 404) {
        const data = await res.json().catch(() => ({}));
        setError(data?.error || 'Could not remove that number.');
        return;
      }
      setContacts((prev) => prev.filter((row) => row._id !== entry._id));
      setNotice('Number removed.');
    } catch (err) {
      console.error('Error removing blocked contact:', err);
      setError('Could not remove that number.');
    }
  };

  return (
    <div className="mx-auto max-w-5xl space-y-4">
      <header className="rounded-2xl border border-teal-100 bg-gradient-to-br from-[#006569] via-[#045A57] to-[#033B38] px-4 py-4 text-white shadow-sm">
        <h1 className="text-2xl font-black leading-tight tracking-tight">Contact blocklist</h1>
        <p className="mt-1 text-xs font-medium text-teal-50/90">
          Blocked numbers still submit successfully, but no lead email reaches the team. The
          submitter receives one generic &ldquo;could not be submitted&rdquo; reply.
        </p>
      </header>

      <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
        <h2 className="text-sm font-black text-slate-800">Block a number</h2>
        <form onSubmit={handleAdd} className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-[1fr_2fr_auto]">
          <label className="block">
            <span className="mb-1 block text-[10px] font-bold uppercase tracking-widest text-slate-500">
              Phone number
            </span>
            <input
              value={contact}
              onChange={(event) => setContact(event.target.value)}
              inputMode="tel"
              required
              placeholder="e.g. 6312969962"
              className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm font-semibold text-slate-800 outline-none focus:border-teal-400 focus:ring-2 focus:ring-teal-100"
            />
          </label>
          <label className="block">
            <span className="mb-1 block text-[10px] font-bold uppercase tracking-widest text-slate-500">
              Reason (optional)
            </span>
            <input
              value={reason}
              onChange={(event) => setReason(event.target.value)}
              placeholder="e.g. marketing spam"
              className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm font-semibold text-slate-800 outline-none focus:border-teal-400 focus:ring-2 focus:ring-teal-100"
            />
          </label>
          <button
            type="submit"
            disabled={saving}
            className="mt-auto inline-flex h-[38px] items-center justify-center rounded-lg bg-[#006569] px-4 text-xs font-bold uppercase tracking-widest text-white transition-colors hover:bg-[#045A57] disabled:cursor-not-allowed disabled:opacity-60"
          >
            {saving ? 'Adding…' : 'Block'}
          </button>
        </form>
        <p className="mt-2 text-[11px] font-medium text-slate-500">
          Matches on the last 10 digits, so country codes and formatting do not matter.
        </p>
        {error && <p className="mt-2 text-xs font-bold text-rose-600">{error}</p>}
        {notice && <p className="mt-2 text-xs font-bold text-teal-700">{notice}</p>}
      </section>

      <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
        <div className="flex items-center justify-between gap-3 border-b border-slate-100 px-4 py-3">
          <h2 className="text-sm font-black text-slate-800">Blocked numbers</h2>
          <span className="rounded-md bg-teal-50 px-2 py-0.5 text-xs font-black tabular-nums text-teal-700">
            {contacts.length}
          </span>
        </div>
        {loading ? (
          <div className="space-y-2 p-4" aria-busy="true">
            <div className="h-8 animate-pulse rounded bg-slate-100" />
            <div className="h-8 animate-pulse rounded bg-slate-100" />
          </div>
        ) : contacts.length === 0 ? (
          <p className="px-4 py-6 text-xs font-semibold text-slate-500">
            No numbers are blocked yet.
          </p>
        ) : (
          <ul className="divide-y divide-slate-100">
            {contacts.map((entry) => (
              <li key={entry._id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
                <div className="min-w-0">
                  <p className="font-mono text-sm font-bold text-slate-800">{entry.contact}</p>
                  <p className="truncate text-[11px] text-slate-500">
                    {entry.reason || 'Blocked submission contact'}
                    {entry.source ? ` · ${entry.source}` : ''}
                  </p>
                </div>
                <div className="flex items-center gap-3">
                  <span className="text-[11px] font-semibold text-slate-400">
                    {entry.createdAt ? new Date(entry.createdAt).toLocaleDateString('en-IN') : '—'}
                  </span>
                  <button
                    onClick={() => handleRemove(entry)}
                    className="rounded-lg border border-rose-200 px-3 py-1.5 text-[10px] font-bold uppercase tracking-widest text-rose-600 transition-colors hover:bg-rose-50"
                  >
                    Remove
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
