"use client";
import { useActionState, useState } from "react";
import { FormMessage, type FormState } from "./forms";
import { inputCls, labelCls } from "./ui";

type Action = (prev: FormState, formData: FormData) => Promise<FormState>;

/**
 * A guarded action: the button only works once the client's name is typed exactly.
 * The database checks the typed name again, so this is not only a screen-level guard.
 */
export function ConfirmByName({ action, clientId, name, button, explain }: {
  action: Action; clientId: string; name: string; button: string; explain: React.ReactNode;
}) {
  const [state, formAction, pending] = useActionState(action, undefined);
  const [typed, setTyped] = useState("");
  const ok = typed === name;
  const id = `confirm-${button.replace(/\W+/g, "-").toLowerCase()}`;
  return (
    <form action={formAction} className="space-y-3">
      <input type="hidden" name="client_id" value={clientId} />
      <div className="text-sm text-slate-600">{explain}</div>
      <div className="sm:max-w-sm">
        <label htmlFor={id} className={labelCls}>Type the client&apos;s name to confirm</label>
        <input id={id} name="confirm_name" autoComplete="off" value={typed} onChange={(e) => setTyped(e.target.value)}
          placeholder={name} className={inputCls} />
      </div>
      <button type="submit" disabled={!ok || pending}
        className="inline-flex items-center justify-center rounded-lg bg-red-700 px-5 py-2.5 text-sm font-medium text-white transition-colors hover:bg-red-800 disabled:cursor-not-allowed disabled:opacity-40">
        {pending ? "Please wait…" : button}
      </button>
      <FormMessage state={state} />
    </form>
  );
}
