"use client";
import { setPassword } from "./actions";
import { ActionForm, SubmitButton } from "@/components/forms";
import { inputCls, labelCls } from "@/components/ui";

export function SetPasswordForm() {
  return (
    <ActionForm action={setPassword} className="flex flex-col gap-4">
      <p className="text-sm text-slate-600">At least 12 characters, with upper- and lower-case letters and a number.</p>
      <div>
        <label htmlFor="password" className={labelCls}>New password</label>
        <input id="password" name="password" type="password" autoComplete="new-password" required minLength={12} className={inputCls} />
      </div>
      <div>
        <label htmlFor="confirm" className={labelCls}>Repeat new password</label>
        <input id="confirm" name="confirm" type="password" autoComplete="new-password" required minLength={12} className={inputCls} />
      </div>
      <SubmitButton>Save password</SubmitButton>
    </ActionForm>
  );
}
