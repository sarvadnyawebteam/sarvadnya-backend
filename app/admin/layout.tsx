'use client';

import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import { useRouter, usePathname } from 'next/navigation';
import AdminSidebar from './AdminSidebar';

// CHANGE: 2026-12-19 — professional admin shell: skip link, a compact top bar with
// the current section + secure-session badge, clearer loading state and a main
// landmark. The middleware now also redirects unauthenticated /admin pages; this
// client-side session check stays as a defence-in-depth fallback for client nav.
const PAGE_TITLES: Record<string, string> = {
  '/admin': 'Dashboard',
  '/admin/submissions': 'Submissions',
  '/admin/blocklist': 'Blocklist & Blocked leads',
  '/admin/visitors': 'Visitors',
  '/admin/chats': 'Chats',
  '/admin/drafts': 'Drafts',
  '/admin/email-config': 'Email Config',
  '/admin/prices': 'Prices',
  '/admin/problem-reports': 'Problem Reports',
  '/admin/tss-renewals': 'TSS Renewals',
  '/admin/careers': 'Careers',
  '/admin/modules': 'Modules',
  '/admin/learning': 'Learning',
  '/admin/faq': 'FAQ',
  '/admin/reviews': 'Reviews',
  '/admin/news': 'News',
  // CHANGE: 2026-12-24 — Celebration Zone + Social Zone admin screen.
  '/admin/celebrations': 'Celebrations',
  '/admin/pages': 'Page Images',
  '/admin/partners': 'Assets & Partners',
  '/admin/settings': 'Settings',
  '/admin/palette': 'Theme Palette',
};

function pageTitleFor(pathname: string): string {
  if (PAGE_TITLES[pathname]) return PAGE_TITLES[pathname];
  const match = Object.keys(PAGE_TITLES)
    .filter((key) => key !== '/admin')
    .sort((a, b) => b.length - a.length)
    .find((key) => pathname.startsWith(`${key}/`));
  return match ? PAGE_TITLES[match] : 'Admin';
}

export default function AdminLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const [isSidebarOpen, setIsSidebarOpen] = useState(false);
  const [checking, setChecking] = useState(true);

  useEffect(() => {
    if (pathname === '/admin/login') {
      setChecking(false);
      return;
    }

    const checkSession = async () => {
      try {
        const res = await fetch('/api/admin/session', { cache: 'no-store' });
        if (!res.ok) {
          router.replace('/admin/login');
        }
      } catch {
        router.replace('/admin/login');
      } finally {
        setChecking(false);
      }
    };

    checkSession();
  }, [pathname, router]);

  if (pathname === '/admin/login') {
    return <>{children}</>;
  }

  if (checking) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-950">
        <div className="text-center">
          <div
            className="mx-auto mb-4 h-8 w-8 animate-spin rounded-full border-2 border-white/20 border-t-[#2dd4bf]"
            aria-hidden="true"
          />
          <h1 className="text-2xl font-black tracking-tighter text-white">
            ADMIN<span className="text-[#2dd4bf]">PANEL</span>
          </h1>
          <p className="mt-2 text-xs font-bold uppercase tracking-widest text-slate-400">
            Checking secure session…
          </p>
        </div>
      </div>
    );
  }

  const title = pageTitleFor(pathname);

  return (
    <div className="relative flex min-h-screen overflow-hidden bg-slate-50">
      <a
        href="#admin-main"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-[2000] focus:rounded-lg focus:bg-white focus:px-4 focus:py-2 focus:text-sm focus:font-bold focus:text-[#006569] focus:shadow-lg"
      >
        Skip to main content
      </a>

      {/* Mobile header with toggle */}
      <div className="fixed left-0 right-0 top-0 z-[100] flex h-16 items-center justify-between border-b border-white/5 bg-slate-950 px-5 text-white shadow-xl lg:hidden">
        <h2 className="text-xl font-black tracking-tighter">
          ADMIN<span className="text-[#2dd4bf]">PANEL</span>
        </h2>
        <button
          type="button"
          onClick={() => setIsSidebarOpen(true)}
          className="rounded-xl p-2 transition-all hover:bg-[#006569]/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2dd4bf]"
          aria-label="Open navigation"
        >
          <svg className="h-6 w-6" fill="none" viewBox="0 0 24 24" stroke="currentColor" aria-hidden="true">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.5" d="M4 6h16M4 12h16m-7 6h7" />
          </svg>
        </button>
      </div>

      <AdminSidebar isOpen={isSidebarOpen} onClose={() => setIsSidebarOpen(false)} />

      <div className="flex min-w-0 flex-1 flex-col">
        {/* Desktop top bar: section context + security/status links. */}
        <header className="hidden h-14 items-center justify-between border-b border-slate-200 bg-white/80 px-8 backdrop-blur lg:flex">
          <div className="min-w-0">
            <p className="text-[10px] font-bold uppercase tracking-[0.18em] text-slate-400">Admin</p>
            <h1 className="truncate text-sm font-black text-slate-800">{title}</h1>
          </div>
          <div className="flex items-center gap-3">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-teal-100 bg-teal-50 px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider text-[#006569]">
              <span className="h-1.5 w-1.5 rounded-full bg-[#006569]" aria-hidden="true" />
              Secure session
            </span>
            <Link
              href="/"
              className="rounded-lg px-2.5 py-1.5 text-[11px] font-bold text-slate-500 transition-colors hover:bg-slate-100 hover:text-[#006569] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-400"
            >
              View website ↗
            </Link>
          </div>
        </header>

        <main id="admin-main" className="w-full flex-grow overflow-x-hidden p-4 pt-20 md:p-8 lg:pt-8">
          <div className="mx-auto max-w-6xl">{children}</div>
        </main>
      </div>
    </div>
  );
}
