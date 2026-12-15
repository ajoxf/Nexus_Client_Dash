"use client";
import { useState } from "react";
import { formatDate, formatMonth } from "@/lib/dates";
import { inputCls } from "./ui";

/** Native date/month picker plus an unambiguous read-back (e.g. "15 Dec 2026"), since the
 *  picker itself follows the browser's locale (which may show 12/15/2026). */
export function DateInput({ id, name, type = "date", defaultValue = "", max, required }: {
  id: string; name: string; type?: "date" | "month"; defaultValue?: string; max?: string; required?: boolean;
}) {
  const [v, setV] = useState(defaultValue);
  return (
    <>
      <input id={id} name={name} type={type} defaultValue={defaultValue} max={max} required={required}
        onChange={(e) => setV(e.target.value)} className={inputCls} />
      <p className="mt-1 text-xs text-slate-600" aria-live="polite">{v ? (type === "month" ? formatMonth(v) : formatDate(v)) : " "}</p>
    </>
  );
}
