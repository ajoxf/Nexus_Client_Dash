"use client";
import Link from "next/link";
import { requestReset } from "./actions";
import { ActionForm, SubmitButton } from "@/components/forms";
import { inputCls, labelCls } from "@/components/ui";

export function ForgotForm() {
  return (
    <ActionForm action={requestReset} className="flex flex-col gap-4">
      <div>
        <label htmlFor="email" className={labelCls}>Email</label>
        <input id="email" name="email" type="email" autoComplete="username" required className={inputCls} />
      </div>
      <SubmitButton>Email me a reset link</SubmitButton>
      <Link href="/login" className="text-center text-sm text-indigo-700 hover:underline">Back to sign in</Link>
    </ActionForm>
  );
}
