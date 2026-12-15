"use client";
import { verifyCode } from "./actions";
import { ActionForm, SubmitButton } from "@/components/forms";
import { inputCls, labelCls } from "@/components/ui";

export function Verify({ factorId }: { factorId: string }) {
  return (
    <ActionForm action={verifyCode} className="flex flex-col gap-4">
      <p className="text-sm text-slate-600">Enter the 6-digit code from your authenticator app.</p>
      <input type="hidden" name="factorId" value={factorId} />
      <div>
        <label htmlFor="code" className={labelCls}>6-digit code</label>
        <input id="code" name="code" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9 ]{6,7}" required autoFocus className={inputCls} />
      </div>
      <SubmitButton>Verify</SubmitButton>
      <a href="/logout" className="text-center text-sm text-slate-500 hover:underline">Use a different account</a>
    </ActionForm>
  );
}
