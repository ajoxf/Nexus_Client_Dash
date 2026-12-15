"use client";
import Link from "next/link";
import { signIn } from "./actions";
import { ActionForm, SubmitButton } from "@/components/forms";
import { inputCls, labelCls } from "@/components/ui";

export function LoginForm({ notice }: { notice?: string }) {
  return (
    <ActionForm action={signIn} className="flex flex-col gap-4">
      {notice && <p className="border-l-2 border-indigo-700 bg-indigo-50 px-3 py-2 text-sm text-slate-700">{notice}</p>}
      <div>
        <label htmlFor="email" className={labelCls}>Email</label>
        <input id="email" name="email" type="email" autoComplete="username" required className={inputCls} />
      </div>
      <div>
        <label htmlFor="password" className={labelCls}>Password</label>
        <input id="password" name="password" type="password" autoComplete="current-password" required className={inputCls} />
      </div>
      <SubmitButton>Sign in</SubmitButton>
      <Link href="/forgot-password" className="text-sm text-indigo-800 underline-offset-4 hover:underline">Forgot your password?</Link>
    </ActionForm>
  );
}
