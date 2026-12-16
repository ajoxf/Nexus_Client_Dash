import { ActionForm, SubmitButton } from "./forms";
import { inputCls, labelCls, secondaryButtonCls } from "./ui";
import { LOGIN_STATUS, type LoginInfo } from "@/lib/logins";
import { formatDateTime } from "@/lib/dates";
import { changeLoginEmail, resetTwoFactor, sendPasswordReset, setLoginActive } from "@/app/admin/actions";

export function LoginRow({ l, selfId, tz }: { l: LoginInfo; selfId: string; tz: string }) {
  return (
    <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 py-3 last:border-0">
      <div className="text-sm">
        <div className="font-medium">{l.email}</div>
        <div className="text-slate-500">
          {l.isActive ? LOGIN_STATUS[l.status] : "Disabled"} · Last sign-in {formatDateTime(l.lastSignIn, tz)}
        </div>
      </div>
      {l.userId !== selfId && (
        <div className="flex flex-wrap gap-2">
          <ActionForm action={setLoginActive} confirmText={l.isActive ? "Disable this login?" : "Enable this login?"}>
            <input type="hidden" name="user_id" value={l.userId} />
            <input type="hidden" name="active" value={l.isActive ? "false" : "true"} />
            <SubmitButton className={secondaryButtonCls}>{l.isActive ? "Disable login" : "Enable login"}</SubmitButton>
          </ActionForm>
          {l.isActive && (
            <ActionForm action={sendPasswordReset} confirmText="Email this login a link to choose a new password?">
              <input type="hidden" name="user_id" value={l.userId} />
              <SubmitButton className={secondaryButtonCls}>Send password reset email</SubmitButton>
            </ActionForm>
          )}
          {l.status === "ready" && (
            <ActionForm action={resetTwoFactor} confirmText="Remove their authenticator? They will set up a new one at next sign-in.">
              <input type="hidden" name="user_id" value={l.userId} />
              <SubmitButton className={secondaryButtonCls}>Reset authenticator</SubmitButton>
            </ActionForm>
          )}
        </div>
      )}
      <details className="w-full">
        <summary className="cursor-pointer text-xs text-indigo-700 underline">Change email</summary>
        <ActionForm action={changeLoginEmail} className="mt-2 flex flex-col gap-3 sm:max-w-md"
          confirmText="Change the sign-in email? They will sign in with the new address from now on.">
          <input type="hidden" name="user_id" value={l.userId} />
          <div>
            <label htmlFor={`email-${l.userId}`} className={labelCls}>New email</label>
            <input id={`email-${l.userId}`} name="email" type="email" required className={inputCls} />
          </div>
          <div><SubmitButton className={secondaryButtonCls}>Save email</SubmitButton></div>
        </ActionForm>
      </details>
    </div>
  );
}
