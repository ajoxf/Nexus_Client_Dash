import type { Metadata } from "next";
import { Inter } from "next/font/google";
import "./globals.css";
import { Brand } from "@/components/ui";

const inter = Inter({ subsets: ["latin"], variable: "--font-inter", display: "swap" });

export const metadata: Metadata = {
  title: "Nordstar Access",
  description: "Nordstar Access: your capital account",
  robots: { index: false, follow: false },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`h-full antialiased ${inter.variable}`}>
      <body className="flex min-h-full flex-col bg-slate-50 text-slate-900">
        <div className="flex-1">{children}</div>
        <footer className="border-t border-slate-200 bg-white">
          <div className="mx-auto max-w-6xl px-4 py-6 text-xs text-slate-500 sm:px-6">
            <Brand size="sm" />
          </div>
        </footer>
      </body>
    </html>
  );
}
