import Link from "next/link";
import { NavLinks } from "./nav-links";

/**
 * Wordmark: "NORDSTAR" in bold, widely spaced capitals with a thin brass rule under it, then a hairline divider and
 * "Access" in brass, normal case and spacing, so the product name reads as its own word.
 */
export function Brand({ tone = "dark", size = "md" }: { tone?: "dark" | "light"; size?: "sm" | "md" | "lg" }) {
  const light = tone === "light";
  const main = size === "lg" ? "text-2xl tracking-[0.32em]" : size === "sm" ? "text-sm tracking-[0.28em]" : "text-lg tracking-[0.3em]";
  const sub = size === "lg" ? "text-[1.6rem]" : size === "sm" ? "text-[0.95rem]" : "text-xl";
  return (
    <span className="inline-flex items-baseline gap-3 whitespace-nowrap leading-none">
      <span className={`inline-flex flex-col items-start gap-1 font-semibold ${light ? "text-white" : "text-indigo-900"} ${main}`}>
        NORDSTAR
        <span aria-hidden className={`h-px w-8 ${light ? "bg-brass-300" : "bg-brass-500"}`} />
      </span>
      <span className={`border-l pl-3 font-normal tracking-wide ${light ? "border-white/35 text-brass-300" : "border-slate-300 text-brass-700"} ${sub}`}>
        Access
      </span>
    </span>
  );
}

type NavItem = { href: string; label: string };

export function Shell({ nav, roleLabel, children }: { nav: NavItem[]; roleLabel: string; children: React.ReactNode }) {
  return (
    <>
      <header className="bg-indigo-900 text-white">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-x-10 gap-y-3 px-4 pt-4 sm:px-6">
          <Link href="/" className="pb-4"><Brand tone="light" /></Link>
          <NavLinks items={nav} />
          <div className="ml-auto flex items-center gap-4 pb-4 text-sm">
            <span className="border border-white/25 px-2 py-0.5 label text-white/80">{roleLabel}</span>
            <a href="/logout" className="text-white/75 hover:text-white">Sign out</a>
          </div>
        </div>
        <div aria-hidden className="h-[3px] bg-brass-500" />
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
      <aside className="relative hidden flex-col justify-between overflow-hidden bg-indigo-900 p-12 text-white lg:flex">
        <Brand tone="light" size="lg" />
        <div className="max-w-sm">
          <div className="mb-4 h-px w-12 bg-brass-300" />
          <p className="text-2xl leading-snug text-white/95">Client Portal</p>
        </div>
        <div aria-hidden className="absolute -right-24 -bottom-24 h-72 w-72 rounded-full border border-white/10" />
        <div aria-hidden className="absolute -right-8 -bottom-40 h-72 w-72 rounded-full border border-white/5" />
      </aside>
      <div className="flex flex-col items-center justify-center px-4 py-14 sm:px-8">
        <div className="w-full max-w-sm">
          <div className="mb-10 lg:hidden"><Brand size="lg" /></div>
          <h1 className="text-2xl font-semibold text-indigo-950">{title}</h1>
          <div className="mt-2 mb-7 h-px w-10 bg-brass-500" />
          {children}
        </div>
      </div>
    </main>
  );
}

/** fill: the body stretches to the card's height (cards side by side), so a note with mt-auto sits at the bottom. */
export function Card({ title, children, className = "", actions, fill = false }: { title?: string; children: React.ReactNode; className?: string; actions?: React.ReactNode; fill?: boolean }) {
  return (
    <section className={`${fill ? "flex flex-col " : ""}border border-slate-200 bg-white ${className}`}>
      {title && (
        <div className="flex items-center justify-between gap-3 border-b border-slate-200 px-4 py-3 sm:px-6">
          <h2 className="label text-slate-700">{title}</h2>
          {actions}
        </div>
      )}
      <div className={`${fill ? "flex flex-1 flex-col " : ""}p-4 sm:px-6 sm:py-5`}>{children}</div>
    </section>
  );
}

/** A row of figures sharing one frame, separated by hairlines. */
export function StatGrid({ children, className = "" }: { children: React.ReactNode; className?: string }) {
  return <div className={`grid gap-px border border-slate-200 bg-slate-200 ${className}`}>{children}</div>;
}

/**
 * A figure with its label and a note. The tiles in one row share three row lines (CSS subgrid), so labels, figures
 * and notes line up across the row even when one label wraps onto two lines. The emphasis bar is an inset shadow,
 * not a border, so it does not push the text out of line with the tiles below.
 */
export function Stat({ label, value, sub, emphasis = false, className = "" }: { label: string; value: string; sub?: string; emphasis?: boolean; className?: string }) {
  return (
    <div
      className={`row-span-3 grid grid-rows-subgrid gap-y-0 bg-white px-5 py-5 ${emphasis ? "shadow-[inset_3px_0_0_var(--color-indigo-800)]" : ""} ${className}`}
    >
      <div className="label self-start text-slate-500">{label}</div>
      <div className="num mt-2 self-start whitespace-nowrap text-2xl font-semibold leading-tight text-indigo-950">{value}</div>
      <div className="mt-1.5 self-start text-xs text-slate-500">{sub}</div>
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
    <th className={`px-2 py-2 text-right sm:min-w-28 ${className}`}>
      <span className="ml-auto block max-w-[8.5rem] text-balance">{children}</span>
      {currency && <span className="block text-slate-400">{currency}</span>}
    </th>
  );
}

/** Column heading for a right-aligned figure that is not money (e.g. a %): long names wrap onto two lines. */
export function NumTh({ children, className = "" }: { children: React.ReactNode; className?: string }) {
  return (
    <th className={`px-2 py-2 text-right ${className}`}>
      <span className="ml-auto block max-w-[7rem] text-balance">{children}</span>
    </th>
  );
}

export const inputCls =
  "w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-indigo-700 focus:outline-none focus:ring-1 focus:ring-indigo-700";
export const labelCls = "mb-1.5 block label text-slate-600";
export const buttonCls =
  "inline-flex items-center justify-center rounded-lg bg-indigo-800 px-5 py-2.5 text-sm font-medium tracking-wide text-white transition-colors hover:bg-indigo-950 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-700 disabled:opacity-60";
export const secondaryButtonCls =
  "inline-flex items-center justify-center rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 transition-colors hover:border-indigo-700 hover:text-indigo-800";

export const ENTRY_LABEL: Record<string, string> = {
  capital_in: "Deposit",
  capital_out: "Withdrawal",
  interest_payout: "Interest paid",
  reversal: "Correction",
  interest_accrued: "Interest accrued",
};
