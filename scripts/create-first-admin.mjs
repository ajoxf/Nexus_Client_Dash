// One-time bootstrap: invite the first admin to a real Supabase project.
// Usage (keys come from your environment, never from the command line or the repo):
//   NEXT_PUBLIC_SUPABASE_URL=... SUPABASE_SERVICE_ROLE_KEY=... node scripts/create-first-admin.mjs
// It asks for the email interactively so the address does not end up in shell history.
import { createClient } from "@supabase/supabase-js";
import readline from "node:readline/promises";

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!url || !key) {
  console.error("Set NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY in the environment first.");
  process.exit(1);
}
const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
const email = (await rl.question("Admin email: ")).trim().toLowerCase();
rl.close();
const svc = createClient(url, key, { auth: { persistSession: false } });
const { count } = await svc.from("profiles").select("*", { count: "exact", head: true }).eq("role", "admin");
if (count) {
  console.error("An admin already exists. Invite further staff from the Staff logins page.");
  process.exit(1);
}
const { data, error } = await svc.auth.admin.inviteUserByEmail(email);
if (error || !data.user) {
  console.error("Invitation failed."); // no details: they could contain the address
  process.exit(1);
}
const p = await svc.from("profiles").insert({ user_id: data.user.id, role: "admin" });
if (p.error) {
  await svc.auth.admin.deleteUser(data.user.id);
  console.error("Could not create the admin profile; invitation withdrawn.");
  process.exit(1);
}
await svc.from("audit_log").insert({ actor: null, action: "bootstrap_admin", row_id: data.user.id });
console.log("Invitation sent. Open the email, set a password, then set up your authenticator app.");
