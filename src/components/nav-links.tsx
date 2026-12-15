"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";

/** Header navigation; the current section is underlined in brass. */
export function NavLinks({ items }: { items: { href: string; label: string }[] }) {
  const path = usePathname();
  const active = (href: string) =>
    href === "/admin" ? path === "/admin" || path.startsWith("/admin/clients") || path === "/admin/new" : path.startsWith(href);
  return (
    <nav className="flex flex-wrap gap-x-7 self-end text-sm">
      {items.map((n) => (
        <Link
          key={n.href}
          href={n.href}
          aria-current={active(n.href) ? "page" : undefined}
          className={`border-b-2 pb-[14px] transition-colors ${active(n.href) ? "border-brass-300 text-white" : "border-transparent text-white/65 hover:text-white"}`}
        >
          {n.label}
        </Link>
      ))}
    </nav>
  );
}
