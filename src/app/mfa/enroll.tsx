"use client";
import { useEffect, useRef, useState } from "react";
import { startEnrollment, verifyCode, type Enrollment } from "./actions";
import { ActionForm, FormMessage, SubmitButton } from "@/components/forms";
import { inputCls, labelCls } from "@/components/ui";

export function Enroll() {
  const [enrollment, setEnrollment] = useState<Enrollment | null>(null);
  const started = useRef(false);
  useEffect(() => {
    if (started.current) return; // start exactly once (React may run effects twice in development)
    started.current = true;
    startEnrollment().then(setEnrollment);
  }, []);

  if (!enrollment) return <p className="text-sm text-slate-600">Preparing…</p>;
  if ("error" in enrollment) return <FormMessage state={{ error: enrollment.error }} />;
  return (
    <ActionForm action={verifyCode} className="flex flex-col gap-4">
      <ol className="list-decimal space-y-1 pl-5 text-sm text-slate-600">
        <li>Open an authenticator app (for example Google Authenticator, Microsoft Authenticator or 1Password).</li>
        <li>Scan this code, or type in the key below.</li>
        <li>Enter the 6-digit code the app shows.</li>
      </ol>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={enrollment.qr} alt="QR code to add Nordstar Access to your authenticator app" className="mx-auto h-44 w-44 border border-slate-200 bg-white p-2" />
      <p className="break-all border border-slate-200 bg-slate-50 px-3 py-2 text-center font-mono text-xs tracking-wider text-slate-700">{enrollment.secret}</p>
      <input type="hidden" name="factorId" value={enrollment.factorId} />
      <div>
        <label htmlFor="code" className={labelCls}>6-digit code</label>
        <input id="code" name="code" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9 ]{6,7}" required className={inputCls} />
      </div>
      <SubmitButton>Confirm and continue</SubmitButton>
    </ActionForm>
  );
}
