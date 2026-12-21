import Link from "next/link";
import type { ReactNode } from "react";

const LEGAL_LINKS = [
  { href: "/license", label: "Royalty-Free License" },
  { href: "/terms", label: "Terms of Service" },
  { href: "/privacy", label: "Privacy Policy" },
  { href: "/refunds", label: "Refund Policy" },
];

export function LegalPageLayout({
  title,
  activeHref,
  children,
}: {
  title: string;
  activeHref: string;
  children: ReactNode;
}) {
  return (
    <div className="min-h-screen bg-[#09090b] text-zinc-100 relative overflow-hidden flex flex-col">
      <div className="pointer-events-none fixed inset-x-0 top-0 h-[420px] bg-gradient-to-b from-blue-600/12 via-cyan-500/[0.04] to-transparent blur-2xl" />

      <div className="relative z-10 w-full max-w-3xl mx-auto px-5 sm:px-8 py-10 sm:py-16 flex-1 flex flex-col justify-between gap-12">
        <div className="space-y-8">
          <div className="flex items-center justify-between gap-4">
            <Link
              href="/"
              className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl border border-white/[0.08] bg-white/[0.03] hover:bg-white/[0.07] hover:border-blue-500/40 text-xs font-semibold text-zinc-200 hover:text-white transition-all"
            >
              <span aria-hidden="true">←</span>
              <span>Back to Virtual Presets</span>
            </Link>

            <span className="text-[10px] font-mono uppercase tracking-widest text-zinc-500">
              Virtual Presets Legal
            </span>
          </div>

          <article className="rounded-2xl border border-white/[0.08] bg-white/[0.02] p-6 sm:p-9 shadow-2xl space-y-6">
            <header className="space-y-2 border-b border-white/[0.08] pb-5">
              <div className="text-[10px] font-mono uppercase tracking-widest text-cyan-400 font-semibold">
                Policy Document
              </div>
              <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-white">
                {title}
              </h1>
            </header>

            <div className="space-y-4 text-sm text-zinc-300 leading-relaxed">
              {children}
            </div>
          </article>
        </div>

        <footer className="pt-6 border-t border-white/[0.07] flex flex-col sm:flex-row items-center justify-between gap-3 text-[11px] text-zinc-500">
          <div>© {new Date().getFullYear()} Virtual Presets. All rights reserved.</div>
          <nav className="flex flex-wrap items-center justify-center gap-4">
            {LEGAL_LINKS.map((item) => (
              <Link
                key={item.href}
                href={item.href}
                className={
                  item.href === activeHref
                    ? "text-zinc-200 font-semibold"
                    : "hover:text-zinc-200 transition-colors"
                }
              >
                {item.label}
              </Link>
            ))}
            <a
              href="mailto:support@virtualpresets.com"
              className="hover:text-zinc-200 transition-colors"
            >
              support@virtualpresets.com
            </a>
          </nav>
        </footer>
      </div>
    </div>
  );
}
