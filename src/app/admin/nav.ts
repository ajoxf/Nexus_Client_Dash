import type { Viewer } from "@/lib/viewer";

export function staffNav(v: Viewer) {
  const nav = [{ href: "/admin", label: "Clients" }];
  if (v.role === "admin") nav.push({ href: "/admin/staff", label: "Staff logins" }, { href: "/admin/audit", label: "Audit log" }, { href: "/admin/settings", label: "Settings" });
  return nav;
}
export const roleLabel = (v: Viewer) => (v.role === "admin" ? "Admin" : "Accountant");
