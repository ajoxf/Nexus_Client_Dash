import { AuthCard } from "@/components/ui";
import { ActionForm, SubmitButton } from "@/components/forms";
import { confirmLink } from "./actions";

// Landing page for invite / password-reset links. The one-time token is only used when the
// person presses Continue, so email security scanners that pre-open links cannot use it up.
export default async function ConfirmPage({ searchParams }: { searchParams: Promise<{ token_hash?: string; type?: string }> }) {
  const { token_hash = "", type = "" } = await searchParams;
  const title = type === "recovery" ? "Reset your password" : "Welcome to Nordstar Access";
  return (
    <AuthCard title={title}>
      <ActionForm action={confirmLink} className="flex flex-col gap-4">
        <p className="text-sm text-slate-600">
          {type === "recovery" ? "Continue to choose a new password." : "Continue to choose your password and set up two-step verification."}
        </p>
        <input type="hidden" name="token_hash" value={token_hash} />
        <input type="hidden" name="type" value={type} />
        <SubmitButton>Continue</SubmitButton>
      </ActionForm>
    </AuthCard>
  );
}
