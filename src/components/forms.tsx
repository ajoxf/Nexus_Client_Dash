"use client";
import { createContext, startTransition, useActionState, useContext, useEffect, useRef } from "react";
import { useFormStatus } from "react-dom";
import { buttonCls } from "./ui";

export type FormState = { error?: string; ok?: string } | undefined;
type Action = (prev: FormState, formData: FormData) => Promise<FormState>;

const PendingContext = createContext<boolean | null>(null);

export function SubmitButton({ children, className = buttonCls }: { children: React.ReactNode; className?: string }) {
  const status = useFormStatus();
  const ctx = useContext(PendingContext);
  const pending = ctx ?? status.pending;
  return (
    <button type="submit" disabled={pending} className={className}>
      {pending ? "Please wait…" : children}
    </button>
  );
}

export function FormMessage({ state }: { state: FormState }) {
  if (state?.error) return <p role="alert" className="border-l-2 border-red-700 bg-red-50 px-3 py-2 text-sm text-red-700">{state.error}</p>;
  if (state?.ok) return <p role="status" className="border-l-2 border-emerald-700 bg-emerald-50 px-3 py-2 text-sm text-emerald-700">{state.ok}</p>;
  return null;
}

/**
 * A form bound to a server action. Keeps what was typed if the action returns an error,
 * clears it only after success (when resetOnSuccess), and can ask for confirmation first.
 */
export function ActionForm({
  action, children, className, confirmText, resetOnSuccess = false,
}: { action: Action; children: React.ReactNode; className?: string; confirmText?: string; resetOnSuccess?: boolean }) {
  const [state, formAction, pending] = useActionState(action, undefined);
  const ref = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (resetOnSuccess && state?.ok) ref.current?.reset();
  }, [state, resetOnSuccess]);
  return (
    <PendingContext value={pending}>
      <form
        ref={ref}
        action={formAction} /* works before JavaScript loads (progressive enhancement) */
        className={className}
        onSubmit={(e) => {
          e.preventDefault();
          if (confirmText && !window.confirm(confirmText)) return;
          const fd = new FormData(e.currentTarget);
          startTransition(() => formAction(fd));
        }}
      >
        {children}
        <FormMessage state={state} />
      </form>
    </PendingContext>
  );
}
