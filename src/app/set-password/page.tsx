import { redirect } from "next/navigation";
import { AuthCard } from "@/components/ui";
import { createClient } from "@/lib/supabase/server";
import { SetPasswordForm } from "./form";

export default async function SetPasswordPage() {
  const supabase = await createClient();
  const { data } = await supabase.auth.getUser();
  if (!data.user) redirect("/login");
  return (
    <AuthCard title="Choose your password">
      <SetPasswordForm />
    </AuthCard>
  );
}
