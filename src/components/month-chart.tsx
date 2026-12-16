"use client";
// Monthly charts for the admin dashboard: a single-series line (AUM) or columns (one or two series,
// negative values allowed). Plain SVG, no chart library. Every value shown on hover is also in the
// fund statement table below the charts, so the tooltip never gates information.
// Numbers here are for drawing only; every figure a person reads is a pre-formatted exact string.
import { useLayoutEffect, useRef, useState } from "react";

export type ChartSeries = { name: string; color: string; values: (number | null)[]; display: string[] };
export type ChartMonth = { short: string; long: string; partial?: boolean };

const H = 230;
const PAD = { top: 12, right: 12, bottom: 28, left: 52 };
const AXIS = "#ccc8bf";
const GRID = "#efede8";
const TICK_TEXT = "#77726a";

function niceStep(span: number, target = 4): number {
  const raw = span / target;
  const mag = 10 ** Math.floor(Math.log10(raw || 1));
  for (const m of [1, 2, 2.5, 5, 10]) if (m * mag >= raw) return m * mag;
  return 10 * mag;
}

function compact(v: number): string {
  const a = Math.abs(v);
  const sign = v < 0 ? "−" : "";
  if (a >= 1_000_000) return `${sign}${+(a / 1_000_000).toFixed(2)}M`;
  if (a >= 10_000) return `${sign}${+(a / 1_000).toFixed(1)}K`;
  return `${sign}${a.toLocaleString("en-US")}`;
}

/** Rounded data-end (4px), square at the baseline. Grows up for positive values, down for negative. */
function columnPath(x: number, w: number, y0: number, y1: number): string {
  const h = Math.abs(y1 - y0);
  const r = Math.min(4, w / 2, h);
  if (y1 <= y0) {
    return `M${x},${y0} V${y1 + r} Q${x},${y1} ${x + r},${y1} H${x + w - r} Q${x + w},${y1} ${x + w},${y1 + r} V${y0} Z`;
  }
  return `M${x},${y0} V${y1 - r} Q${x},${y1} ${x + r},${y1} H${x + w - r} Q${x + w},${y1} ${x + w},${y1 - r} V${y0} Z`;
}

export function MonthChart({
  kind, months, series, extra, label,
}: {
  kind: "line" | "columns";
  months: ChartMonth[];
  series: ChartSeries[];
  extra?: { name: string; display: string[] }; // an extra tooltip row, e.g. net flow
  label: string; // accessible name
}) {
  const box = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(560);
  const [hover, setHover] = useState<number | null>(null);
  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setWidth(Math.max(280, Math.floor(e.contentRect.width))));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const all = series.flatMap((s) => s.values.filter((v): v is number => v !== null));
  const max = Math.max(0, ...all);
  const min = Math.min(0, ...all);
  const step = niceStep(max - min || 1);
  const top = Math.ceil(max / step) * step || step;
  const bottom = Math.floor(min / step) * step;
  const ticks: number[] = [];
  for (let t = bottom; t <= top + step / 2; t += step) ticks.push(Math.round(t * 100) / 100);

  const plotW = width - PAD.left - PAD.right;
  const plotH = H - PAD.top - PAD.bottom;
  const y = (v: number) => PAD.top + ((top - v) / (top - bottom)) * plotH;
  const band = plotW / Math.max(1, months.length);
  const cx = (i: number) => PAD.left + band * i + band / 2;

  const n = series.length;
  const barW = Math.min(24, Math.max(6, (band * 0.6 - (n - 1) * 2) / n));
  const groupW = n * barW + (n - 1) * 2;

  const line = kind === "line" ? series[0] : null;
  const pts = line ? line.values.map((v, i) => (v === null ? null : ([cx(i), y(v)] as const))) : [];
  const drawn = pts.filter((p): p is readonly [number, number] => p !== null);
  const linePath = drawn.map((p, i) => `${i ? "L" : "M"}${p[0]},${p[1]}`).join(" ");
  const areaPath = drawn.length ? `${linePath} L${drawn[drawn.length - 1][0]},${y(0)} L${drawn[0][0]},${y(0)} Z` : "";

  const tipLeft = hover === null ? 0 : Math.min(Math.max(cx(hover) - 90, 0), width - 190);

  return (
    <div>
      {/* A legend on every chart (one series too), so charts side by side start their plots at the same height. */}
      <div className="mb-2 flex h-5 items-center gap-5 text-xs text-slate-600" aria-hidden>
        {series.map((s) => (
          <span key={s.name} className="inline-flex items-center gap-1.5">
            {kind === "line"
              ? <span className="inline-block h-0.5 w-3.5 rounded-full" style={{ background: s.color }} />
              : <span className="inline-block h-2.5 w-2.5 rounded-[2px]" style={{ background: s.color }} />}
            {s.name}
          </span>
        ))}
      </div>
      <div ref={box} className="relative" onMouseLeave={() => setHover(null)}>
        <svg width={width} height={H} role="img" aria-label={label} className="block">
          {ticks.map((t) => (
            <g key={t}>
              <line x1={PAD.left} x2={width - PAD.right} y1={y(t)} y2={y(t)} stroke={t === 0 ? AXIS : GRID} strokeWidth={1} />
              <text x={PAD.left - 8} y={y(t) + 4} textAnchor="end" fontSize={11} fill={TICK_TEXT} className="num">{compact(t)}</text>
            </g>
          ))}
          {months.map((m, i) => (
            <text key={m.long} x={cx(i)} y={H - 8} textAnchor="middle" fontSize={11} fill={TICK_TEXT}>
              {m.short}{m.partial ? "*" : ""}
            </text>
          ))}

          {line && (
            <>
              <path d={areaPath} fill={line.color} opacity={0.1} />
              <path d={linePath} fill="none" stroke={line.color} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
              {hover !== null && <line x1={cx(hover)} x2={cx(hover)} y1={PAD.top} y2={y(bottom)} stroke={AXIS} strokeWidth={1} />}
              {drawn.length > 0 && (() => {
                const i = hover ?? pts.map((p, k) => (p ? k : -1)).filter((k) => k >= 0).pop()!;
                const p = pts[i];
                return p ? <circle cx={p[0]} cy={p[1]} r={4} fill={line.color} stroke="#fff" strokeWidth={2} /> : null;
              })()}
            </>
          )}

          {kind === "columns" &&
            months.map((m, i) =>
              series.map((s, k) => {
                const v = s.values[i];
                if (v === null || v === 0) return null;
                const x = cx(i) - groupW / 2 + k * (barW + 2);
                return (
                  <path key={`${m.long}-${s.name}`} d={columnPath(x, barW, y(0), y(v))} fill={s.color}
                    opacity={m.partial ? 0.5 : hover === null || hover === i ? 1 : 0.75} />
                );
              }),
            )}

          {/* Hit targets: the whole month band, bigger than any mark. Focusable for keyboard users. */}
          {months.map((m, i) => (
            <rect key={`hit-${m.long}`} x={PAD.left + band * i} y={PAD.top} width={band} height={plotH} fill="transparent"
              tabIndex={0} aria-label={`${m.long}: ${series.map((s) => `${s.name} ${s.display[i]}`).join(", ")}${extra ? `, ${extra.name} ${extra.display[i]}` : ""}`}
              onMouseEnter={() => setHover(i)} onMouseMove={() => setHover(i)} onFocus={() => setHover(i)} onBlur={() => setHover(null)}
              className="outline-none" />
          ))}
        </svg>

        {hover !== null && (
          <div className="pointer-events-none absolute z-10 w-[180px] border border-slate-200 bg-white px-3 py-2 text-xs shadow-sm"
            style={{ left: tipLeft, top: 0 }}>
            <div className="mb-1 text-slate-500">{months[hover].long}{months[hover].partial ? " (to date)" : ""}</div>
            {series.map((s) => (
              <div key={s.name} className="flex items-center justify-between gap-3">
                <span className="inline-flex items-center gap-1.5 text-slate-500">
                  <span className="inline-block h-0.5 w-3" style={{ background: s.color }} />
                  {s.name}
                </span>
                <span className="num font-semibold text-slate-900">{s.display[hover]}</span>
              </div>
            ))}
            {extra && (
              <div className="mt-1 flex justify-between gap-3 border-t border-slate-100 pt-1">
                <span className="text-slate-500">{extra.name}</span>
                <span className="num font-semibold text-slate-900">{extra.display[hover]}</span>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
