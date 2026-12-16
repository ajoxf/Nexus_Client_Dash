import type { Metadata } from "next";
import { Inter } from "next/font/google";
import "./globals.css";
import Link from "next/link";
import { Brand } from "@/components/ui";
import { DISCLAIMER_SHORT, DISCLAIMER_STATUS } from "@/content/disclaimer";

const inter = Inter({ subsets: ["latin"], variable: "--font-inter", display: "swap" });

export const metadata: Metadata = {
  title: "Nexus",
  description: "Nexus client account",
  robots: { index: false, follow: false },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`h-full antialiased ${inter.variable}`}>
      <body className="flex min-h-full flex-col bg-slate-50 text-slate-900">
        <div className="flex-1">{children}</div>
        <footer className="border-t border-slate-200 bg-white">
          <div className="mx-auto grid max-w-6xl gap-4 px-4 py-6 text-xs text-slate-500 sm:grid-cols-[auto_1fr] sm:gap-10 sm:px-6">
            <Brand size="sm" />
            <div className="space-y-1.5">
              {DISCLAIMER_STATUS === "draft" && (
                <p className="font-medium text-amber-700">DRAFT disclaimer, to be approved by a compliance adviser before go-live.</p>
              )}
              <p className="max-w-3xl leading-relaxed">
                {DISCLAIMER_SHORT}{" "}
                <Link href="/disclaimer" className="font-medium text-indigo-800 underline underline-offset-2">Full disclaimer</Link>
              </p>
            </div>
          </div>
        </footer>
      </body>
    </html>
  );
}
