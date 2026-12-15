import Link from "next/link";
import { NavLinks } from "./nav-links";

/** The Nexus mark: an N inside a fine diamond, in champagne gold. */
export function Mark({ className = "h-7 w-7" }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" aria-hidden className={className} fill="none" stroke="currentColor" strokeLinecap="square">
      <path d="M16 1.5 30.5 16 16 30.5 1.5 16Z" strokeWidth="1" />
      <path d="M11.5 21.5v-11l9 11v-11" strokeWidth="1.6" />
    </svg>
  );
}

/** Logo: the mark and a letter-spaced wordmark. */
export function Brand({ size = "md" }: { size?: "sm" | "md" | "lg" }) {
  const mark = size === "lg" ? "h-9 w-9" : size === "sm" ? "h-5 w-5" : "h-7 w-7";
  const word = size === "lg" ? "text-xl tracking-[0.42em]" : size === "sm" ? "text-xs tracking-[0.38em]" : "text-base tracking-[0.4em]";
  return (
    <span className="inline-flex items-center gap-3 leading-none">
      <span className="text-brass-500"><Mark className={mark} /></span>
      <span className={`font-medium text-indigo-950 ${word}`}>NEXUS</span>
    </span>
  );
}

type NavItem = { href: string; label: string };

export function Shell({ nav, roleLabel, children }: { nav: NavItem[]; roleLabel: string; children: React.ReactNode }) {
  return (
    <>
      <header className="bg-ink text-white">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-x-10 gap-y-3 px-4 pt-4 sm:px-6">
          <Link href="/" className="pb-4"><Brand /></Link>
          <NavLinks items={nav} />
          <div className="ml-auto flex items-center gap-4 pb-4 text-sm">
            <span className="border border-brass-500/50 px-2 py-0.5 label text-brass-300">{roleLabel}</span>
            <a href="/logout" className="text-slate-600 hover:text-brass-300">Sign out</a>
          </div>
        </div>
        <div aria-hidden className="h-px bg-gradient-to-r from-transparent via-brass-500/70 to-transparent" />
      </header>
      <main className="mx-auto max-w-6xl px-4 py-8 sm:px-6 sm:py-10">{children}</main>
    </>
  );
}

/** Page title block: small eyebrow, title, "as of" line, optional actions on the right. */
export function PageHeader({ eyebrow, title, asOf, actions, badge }: {
  eyebrow?: string; title: React.ReactNode; asOf?: string; actions?: React.ReactNode; badge?: React.ReactNode;
}) {
  return (
    <div className="mb-8 flex flex-wrap items-end justify-between gap-4 border-b border-slate-200 pb-5">
      <div>
        {eyebrow && <div className="mb-1.5 label text-brass-700">{eyebrow}</div>}
        <h1 className="text-2xl font-semibold text-indigo-950">
          {title}
          {badge}
        </h1>
        {asOf && <p className="mt-1.5 text-sm text-slate-500">As of {asOf}</p>}
      </div>
      {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
    </div>
  );
}

export function AuthCard({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <main className="grid min-h-[calc(100vh-7rem)] lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
      <aside className="relative hidden flex-col justify-between overflow-hidden border-r border-slate-200 bg-ink p-12 text-white lg:flex">
        <Brand size="lg" />
        <div className="max-w-sm">
          <div className="mb-5 h-px w-12 bg-brass-500" />
          <p className="text-2xl font-light leading-snug text-indigo-950">Client accounts</p>
          <p className="mt-3 text-sm leading-relaxed text-slate-500">
            View your capital balance, interest and account activity. Sign-in requires your password and a code from your authenticator app.
          </p>
        </div>
        <div aria-hidden className="absolute -right-24 -bottom-24 h-80 w-80 rotate-45 border border-brass-500/15" />
        <div aria-hidden className="absolute -right-6 -bottom-44 h-80 w-80 rotate-45 border border-brass-500/10" />
      </aside>
      <div className="flex flex-col items-center justify-center px-4 py-14 sm:px-8">
        <div className="w-full max-w-sm">
          <div className="mb-12 lg:hidden"><Brand size="lg" /></div>
          <h1 className="text-2xl font-semibold text-indigo-950">{title}</h1>
          <div className="mt-3 mb-8 h-px w-10 bg-brass-500" />
          {children}
        </div>
      </div>
    </main>
  );
}

export function Card({ title, children, className = "", actions }: { title?: string; children: React.ReactNode; className?: string; actions?: React.ReactNode }) {
  return (
    <section className={`border border-slate-200 bg-surface ${className}`}>
      {title && (
        <div className="flex items-center justify-between gap-3 border-b border-slate-200 px-4 py-3 sm:px-6">
          <h2 className="label text-brass-500">{title}</h2>
          {actions}
        </div>
      )}
      <div className="p-4 sm:px-6 sm:py-5">{children}</div>
    </section>
  );
}

/** A row of figures sharing one frame, separated by hairlines. */
export function StatGrid({ children, className = "" }: { children: React.ReactNode; className?: string }) {
  return <div className={`grid gap-px border border-slate-200 bg-slate-200 ${className}`}>{children}</div>;
}

export function Stat({ label, value, sub, emphasis = false, className = "" }: { label: string; value: string; sub?: string; emphasis?: boolean; className?: string }) {
  return (
    <div className={`bg-surface px-5 py-5 ${emphasis ? "border-l-2 border-l-brass-500" : ""} ${className}`}>
      <div className="label text-slate-500">{label}</div>
      <div className={`num mt-2 whitespace-nowrap text-indigo-950 text-2xl font-semibold leading-tight`}>{value}</div>
      {sub && <div className="mt-1.5 text-xs text-slate-500">{sub}</div>}
    </div>
  );
}

export function Badge({ children, tone = "neutral" }: { children: React.ReactNode; tone?: "neutral" | "muted" }) {
  return (
    <span className={`ml-3 inline-block border px-2 py-0.5 align-middle font-sans label ${tone === "muted" ? "border-slate-300 text-slate-500" : "border-indigo-200 text-indigo-700"}`}>
      {children}
    </span>
  );
}

/** Column heading for amounts: the name, with its currency on a second line, so rows show plain figures. */
export function MoneyTh({ children, currency, className = "" }: { children: React.ReactNode; currency: string | null; className?: string }) {
  return (
    <th className={`whitespace-nowrap px-2 py-2 text-right ${className}`}>
      {children}
      {currency && <span className="block text-slate-400">{currency}</span>}
    </th>
  );
}

export const inputCls =
  "w-full rounded-sm border border-slate-300 bg-slate-50 px-3 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-brass-500 focus:outline-none focus:ring-1 focus:ring-brass-500";
export const labelCls = "mb-1.5 block label text-slate-600";
export const buttonCls =
  "inline-flex items-center justify-center rounded-sm bg-brass-500 px-5 py-2.5 text-sm font-semibold tracking-wide text-ink transition-colors hover:bg-brass-300 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brass-300 disabled:opacity-60";
export const secondaryButtonCls =
  "inline-flex items-center justify-center rounded-sm border border-slate-300 bg-transparent px-4 py-2 text-sm font-medium text-slate-700 transition-colors hover:border-brass-500 hover:text-brass-300";

export const ENTRY_LABEL: Record<string, string> = {
  capital_in: "Capital paid in",
  capital_out: "Withdrawal",
  interest_payout: "Interest payout",
  reversal: "Correction",
};
