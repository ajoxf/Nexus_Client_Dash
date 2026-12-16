import Link from "next/link";
import { Brand } from "@/components/ui";
import { formatDate } from "@/lib/dates";
import { DISCLAIMER_SECTIONS, DISCLAIMER_STATUS, DISCLAIMER_UPDATED } from "@/content/disclaimer";

export const metadata = { title: "Disclaimer · Nexus" };

/** Public page (readable before signing in): the full disclaimer. */
export default function DisclaimerPage() {
  return (
    <div>
      <header className="border-b-[3px] border-brass-500 bg-indigo-900">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-4 sm:px-6">
          <Link href="/" aria-label="Nexus home"><Brand tone="light" /></Link>
          <Link href="/" className="text-sm text-white/70 hover:text-white">Back to the portal</Link>
        </div>
      </header>
      <main className="mx-auto max-w-3xl px-4 py-10 sm:px-6">
        <div className="mb-1.5 label text-brass-700">Legal</div>
        <h1 className="text-2xl font-semibold text-indigo-950">Disclaimer</h1>
        <p className="mt-1.5 text-sm text-slate-500">Last updated {formatDate(DISCLAIMER_UPDATED)}</p>
        {DISCLAIMER_STATUS === "draft" && (
          <p className="mt-6 border border-amber-700/40 bg-amber-50 px-4 py-3 text-sm text-amber-800">
            DRAFT: this wording has not yet been approved by a compliance adviser and may change.
          </p>
        )}
        <div className="mt-8 space-y-8">
          {DISCLAIMER_SECTIONS.map((s, i) => (
            <section key={s.title} className="border-t border-slate-200 pt-6">
              <h2 className="label text-slate-600">{i + 1}. {s.title}</h2>
              <div className="mt-3 space-y-3 text-[15px] leading-relaxed text-slate-700">
                {s.body.map((p) => <p key={p.slice(0, 40)}>{p}</p>)}
              </div>
            </section>
          ))}
        </div>
      </main>
    </div>
  );
}
