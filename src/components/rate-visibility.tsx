"use client";
import { useState } from "react";
import { inputCls, labelCls } from "./ui";

type Choice = "default" | "show" | "hide";

/**
 * The per-client "show the rate" dropdown. The note follows the dropdown as it is changed, and says when the
 * choice is not saved yet, so it never contradicts what is selected.
 */
export function RateVisibilitySelect({ saved, defaultShow }: { saved: Choice; defaultShow: boolean }) {
  const [choice, setChoice] = useState<Choice>(saved);
  const sees = choice === "default" ? defaultShow : choice === "show";
  return (
    <div>
      <label htmlFor="show_rate" className={labelCls}>Show the rate on this client&rsquo;s page</label>
      <select id="show_rate" name="show_rate" value={choice} onChange={(e) => setChoice(e.target.value as Choice)} className={inputCls}>
        <option value="default">Use the default in Settings (now: {defaultShow ? "Show" : "Hide"})</option>
        <option value="show">Show</option>
        <option value="hide">Hide</option>
      </select>
      <p className="mt-1 text-xs text-slate-500">
        {sees
          ? "The client sees their rate: the “Your interest rate” figure and the Rate column in “How it’s worked out”."
          : "The client does not see their rate. They still see interest accrued, paid out and the return."}
        {choice !== saved && <span className="font-medium text-amber-800"> Not saved yet: click Save.</span>}
      </p>
    </div>
  );
}
