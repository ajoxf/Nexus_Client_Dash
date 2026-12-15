import { redirect } from "next/navigation";
import { AuthCard } from "@/components/ui";
import { createClient } from "@/lib/supabase/server";
import { SetPasswordForm } from "./form";

export default async function SetPasswordPage() {
  const supabase = await createClient();
  const { data } = await supabase.auth.getUser();
  if (!data.user) redirect("/login");
  // With an authenticator already set up, its code comes first (the password cannot change before).
  const { data: aal } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
  if (aal?.nextLevel === "aal2" && aal.currentLevel !== "aal2") redirect("/mfa?then=password");
  return (
    <AuthCard title="Choose your password">
      <SetPasswordForm />
    </AuthCard>
  );
}
