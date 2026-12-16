import type { Viewer } from "@/lib/viewer";

export function staffNav(v: Viewer) {
  const nav = v.role === "admin" ? [{ href: "/admin/dashboard", label: "Dashboard" }, { href: "/admin", label: "Clients" }] : [{ href: "/admin", label: "Clients" }];
  if (v.role === "admin") nav.push({ href: "/admin/staff", label: "Staff logins" }, { href: "/admin/audit", label: "Audit log" }, { href: "/admin/settings", label: "Settings" });
  return nav;
}
export const roleLabel = (v: Viewer) => (v.role === "admin" ? "Admin" : "Accountant");
