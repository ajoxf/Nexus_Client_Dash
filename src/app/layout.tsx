import type { Metadata } from "next";
import { Inter, Source_Serif_4 } from "next/font/google";
import "./globals.css";
import { getTimezone } from "@/lib/settings";
import { tzLabel, tzOffset } from "@/lib/dates";
import { Brand } from "@/components/ui";

const inter = Inter({ subsets: ["latin"], variable: "--font-inter", display: "swap" });
const serif = Source_Serif_4({ subsets: ["latin"], variable: "--font-serif-display", display: "swap" });

export const metadata: Metadata = {
  title: "Nexus",
  description: "Nexus client account",
  robots: { index: false, follow: false },
};

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const tz = await getTimezone();
  return (
    <html lang="en" className={`h-full antialiased ${inter.variable} ${serif.variable}`}>
      <body className="flex min-h-full flex-col bg-slate-50 text-slate-900">
        <div className="flex-1">{children}</div>
        <footer className="border-t border-slate-200 bg-white">
          <div className="mx-auto grid max-w-6xl gap-4 px-4 py-6 text-xs text-slate-500 sm:grid-cols-[auto_1fr] sm:gap-10 sm:px-6">
            <Brand size="sm" />
            <div className="space-y-1.5">
              {/* COMPLIANCE PLACEHOLDER: replace with wording confirmed by your compliance adviser. */}
              <p className="font-medium text-amber-700">[Disclaimer placeholder: wording to be confirmed by a compliance adviser before go-live.]</p>
              <p>Times are shown in {tzLabel(tz)} ({tz.replace("_", " ")}, {tzOffset(tz)}). Amounts in US dollars (USD).</p>
            </div>
          </div>
        </footer>
      </body>
    </html>
  );
}
