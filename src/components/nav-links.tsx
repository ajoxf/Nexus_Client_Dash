"use client";
import Link, { useLinkStatus } from "next/link";
import { usePathname } from "next/navigation";

/** Shows at once that a click registered: the brass underline appears and pulses while the page loads. */
function Underline({ active }: { active: boolean }) {
  const { pending } = useLinkStatus();
  return (
    <span aria-hidden className={`absolute inset-x-0 bottom-0 h-0.5 ${
      pending ? "animate-pulse bg-brass-300" : active ? "bg-brass-300" : "bg-transparent"}`} />
  );
}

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
          className={`relative pb-[16px] transition-colors ${active(n.href) ? "text-white" : "text-white/65 hover:text-white"}`}
        >
          {n.label}
          <Underline active={active(n.href)} />
        </Link>
      ))}
    </nav>
  );
}
