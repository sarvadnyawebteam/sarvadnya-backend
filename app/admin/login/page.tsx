'use client';

import React, { useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';

// CHANGE: 2026-12-19 — professional, secure admin sign-in screen.
// Adds accessibility (labels, autocomplete, aria-invalid, role=alert), a password
// visibility toggle, required fields, loading state, and a trust panel explaining
// the restricted/same-origin access model. No credentials are hinted anywhere.

export default function AdminLogin() {
  const router = useRouter();
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (loading) return;
    setError('');
    setLoading(true);

    try {
      const res = await fetch('/api/admin/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username, password }),
      });

      const data = await res.json().catch(() => ({}));

      if (!res.ok) {
        setError(data.error || 'Login failed');
        return;
      }

      router.replace('/admin');
      router.refresh();
    } catch {
      setError('Network error. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <main className="min-h-screen bg-slate-950 text-white">
      <div className="mx-auto grid min-h-screen max-w-6xl lg:grid-cols-2">
        {/* Brand / trust panel */}
        <section
          className="relative hidden overflow-hidden bg-gradient-to-br from-[#006569] via-[#045A57] to-[#033B38] p-10 lg:flex lg:flex-col lg:justify-between"
          aria-label="Admin access information"
        >
          <div
            className="pointer-events-none absolute -right-24 -top-24 h-72 w-72 rounded-full bg-white/10 blur-3xl"
            aria-hidden="true"
          />
          <div
            className="pointer-events-none absolute -bottom-28 -left-16 h-64 w-64 rounded-full border border-white/10"
            aria-hidden="true"
          />
          <div className="relative z-10">
            <p className="text-[11px] font-black uppercase tracking-[0.22em] text-teal-100/90">
              Sarvadnya Infotech LLP
            </p>
            <h1 className="mt-4 text-4xl font-black leading-tight tracking-tight">
              Admin
              <span className="text-teal-200">Panel</span>
            </h1>
            <p className="mt-4 max-w-sm text-sm leading-relaxed text-teal-50/90">
              Restricted workspace for managing leads, content, prices, careers and site
              operations. Access is limited to authorised team members.
            </p>
          </div>

          <ul className="relative z-10 space-y-4 text-sm text-teal-50/90">
            <li className="flex items-start gap-3">
              <span className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-white/15 text-xs font-black">1</span>
              <span><strong className="font-bold text-white">Secure session.</strong> HTTP-only, same-site cookie with a signed, expiring token.</span>
            </li>
            <li className="flex items-start gap-3">
              <span className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-white/15 text-xs font-black">2</span>
              <span><strong className="font-bold text-white">Protected routes.</strong> Admin pages and APIs reject requests without a valid session.</span>
            </li>
            <li className="flex items-start gap-3">
              <span className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-white/15 text-xs font-black">3</span>
              <span><strong className="font-bold text-white">Audit-friendly.</strong> Status changes, lead routing and sends stay traceable in the panel.</span>
            </li>
          </ul>

          <p className="relative z-10 text-[11px] font-semibold uppercase tracking-widest text-teal-100/70">
            Tally Certified Partner · Since 2008
          </p>
        </section>

        {/* Login form */}
        <section className="flex items-center justify-center p-5 sm:p-10" aria-label="Admin sign in">
          <div className="w-full max-w-sm">
            <div className="mb-8 lg:hidden">
              <h1 className="text-3xl font-black tracking-tight">
                Admin<span className="text-[#2dd4bf]">Panel</span>
              </h1>
              <p className="mt-2 text-xs font-bold uppercase tracking-widest text-slate-400">
                Restricted access
              </p>
            </div>

            <div className="rounded-2xl border border-slate-800 bg-slate-900/70 p-6 shadow-2xl shadow-black/20 sm:p-7">
              <div className="mb-6">
                <h2 className="text-lg font-black tracking-tight">Sign in to continue</h2>
                <p className="mt-1 text-xs font-medium text-slate-400">
                  Enter your authorised admin credentials.
                </p>
              </div>

              <form onSubmit={handleSubmit} className="space-y-5" noValidate={false}>
                <div>
                  <label
                    htmlFor="admin-username"
                    className="mb-2 block text-[11px] font-black uppercase tracking-widest text-slate-400"
                  >
                    Username
                  </label>
                  <input
                    id="admin-username"
                    name="username"
                    type="text"
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    className="w-full rounded-xl border border-slate-800 bg-slate-950 px-4 py-3 text-sm text-white placeholder-slate-600 transition-all focus:border-[#2dd4bf] focus:outline-none focus:ring-2 focus:ring-[#2dd4bf]/25"
                    placeholder="Enter username"
                    autoComplete="username"
                    autoCapitalize="none"
                    autoCorrect="off"
                    spellCheck={false}
                    required
                    autoFocus
                    aria-invalid={!!error}
                    aria-describedby={error ? 'admin-login-error' : undefined}
                  />
                </div>

                <div>
                  <label
                    htmlFor="admin-password"
                    className="mb-2 block text-[11px] font-black uppercase tracking-widest text-slate-400"
                  >
                    Password
                  </label>
                  <div className="relative">
                    <input
                      id="admin-password"
                      name="password"
                      type={showPassword ? 'text' : 'password'}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      className="w-full rounded-xl border border-slate-800 bg-slate-950 px-4 py-3 pr-12 text-sm text-white placeholder-slate-600 transition-all focus:border-[#2dd4bf] focus:outline-none focus:ring-2 focus:ring-[#2dd4bf]/25"
                      placeholder="Enter password"
                      autoComplete="current-password"
                      required
                      aria-invalid={!!error}
                      aria-describedby={error ? 'admin-login-error' : undefined}
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((v) => !v)}
                      className="absolute inset-y-0 right-0 flex w-11 items-center justify-center rounded-r-xl text-slate-400 transition-colors hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#2dd4bf]"
                      aria-label={showPassword ? 'Hide password' : 'Show password'}
                      aria-pressed={showPassword}
                    >
                      {showPassword ? (
                        <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2" aria-hidden="true">
                          <path strokeLinecap="round" strokeLinejoin="round" d="M3 3l18 18M10.58 10.58a2 2 0 002.83 2.83M9.88 5.09A10.4 10.4 0 0112 5c5 0 8.5 4.5 9.5 7-.4 1-1.2 2.3-2.4 3.5M6.3 6.3C4.4 7.6 3 9.6 2.5 12c1 2.5 4.5 7 9.5 7 1.3 0 2.5-.3 3.6-.8" />
                        </svg>
                      ) : (
                        <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2" aria-hidden="true">
                          <path strokeLinecap="round" strokeLinejoin="round" d="M2.5 12C3.5 9.5 7 5 12 5s8.5 4.5 9.5 7c-1 2.5-4.5 7-9.5 7s-8.5-4.5-9.5-7z" />
                          <circle cx="12" cy="12" r="2.5" />
                        </svg>
                      )}
                    </button>
                  </div>
                </div>

                {error && (
                  <div
                    id="admin-login-error"
                    role="alert"
                    className="rounded-xl border border-red-500/25 bg-red-500/10 p-3"
                  >
                    <p className="text-center text-xs font-bold text-red-300">{error}</p>
                  </div>
                )}

                <button
                  type="submit"
                  disabled={loading}
                  className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-[#006569] px-4 py-3 text-sm font-black tracking-wide text-white transition-all hover:bg-[#045A57] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2dd4bf] focus-visible:ring-offset-2 focus-visible:ring-offset-slate-900 disabled:cursor-not-allowed disabled:opacity-60"
                >
                  {loading && (
                    <span
                      className="h-4 w-4 animate-spin rounded-full border-2 border-white/30 border-t-white"
                      aria-hidden="true"
                    />
                  )}
                  {loading ? 'Signing in…' : 'Sign In'}
                </button>
              </form>
            </div>

            <div className="mt-6 flex items-center justify-between text-[11px] font-semibold text-slate-500">
              <span>Protected admin area</span>
              <Link href="/" className="text-slate-400 transition-colors hover:text-teal-300">
                ← Back to website
              </Link>
            </div>
          </div>
        </section>
      </div>
    </main>
  );
}
