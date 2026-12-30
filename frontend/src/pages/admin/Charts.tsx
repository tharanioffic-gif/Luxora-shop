import React, { useLayoutEffect, useRef, useState } from "react";

export interface Point {
  label: string;
  full?: string;
  value: number;
}
interface ChartProps {
  title: string;
  data: Point[];
  format: (n: number) => string;
  /** Shorter form for the axis, where space is tight. */
  axis?: (n: number) => string;
  valueName: string;
}

const INK = "#9A6B12";
const HEIGHT = 220;
const PAD = { top: 16, right: 12, bottom: 26, left: 52 };

function useWidth() {
  const ref = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const observer = new ResizeObserver(([entry]) => setWidth(entry.contentRect.width));
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
  return { ref, width };
}

/** Three or four round numbers from zero to just above the largest value. */
export function ticksFor(max: number): number[] {
  if (max <= 0) return [0, 1];
  const rough = max / 3;
  const power = 10 ** Math.floor(Math.log10(rough));
  const step = Math.max(Number.isInteger(max) ? 1 : 0, [1, 2, 2.5, 5, 10].map((m) => m * power).find((s) => s >= rough)!);
  return Array.from({ length: Math.ceil(max / step - 1e-9) + 1 }, (_, i) => i * step);
}

const Frame: React.FC<{ title: string; valueName: string; data: Point[]; format: (n: number) => string; children: React.ReactNode }> = ({ title, valueName, data, format, children }) => {
  const [table, setTable] = useState(false);
  return (
    <figure className="min-w-0 border border-beige bg-white p-5">
      <figcaption className="mb-3 flex items-center justify-between gap-4">
        <span className="font-medium">{title}</span>
        {data.length > 0 && (
          <button onClick={() => setTable(!table)} className="text-sm text-taupe underline underline-offset-4">{table ? "Show chart" : "Show table"}</button>
        )}
      </figcaption>
      {!data.length ? (
        <p className="py-16 text-center text-taupe">No sales to show yet.</p>
      ) : table ? (
        <div className="max-h-[220px] overflow-y-auto">
          <table className="w-full text-[14.5px]">
            <thead className="sr-only"><tr><th>Period</th><th>{valueName}</th></tr></thead>
            <tbody>
              {data.map((d) => (
                <tr key={d.full ?? d.label} className="border-b border-beige/60">
                  <th scope="row" className="py-1.5 text-left font-normal text-taupe">{d.full ?? d.label}</th>
                  <td className="py-1.5 text-right tabular-nums">{format(d.value)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        children
      )}
    </figure>
  );
};

/** One measure over time: columns for a few periods, a line for many. */
export const TimeChart: React.FC<ChartProps & { kind: "line" | "column" }> = ({ kind, title, data, format, axis = format, valueName }) => {
  const { ref, width } = useWidth();
  const [active, setActive] = useState<number | null>(null);
  const plotW = Math.max(0, width - PAD.left - PAD.right);
  const plotH = HEIGHT - PAD.top - PAD.bottom;
  const ticks = ticksFor(Math.max(...data.map((d) => d.value), 0));
  const top = ticks[ticks.length - 1];
  const slot = plotW / Math.max(1, data.length);
  const x = (i: number) => PAD.left + slot * (i + 0.5);
  const y = (v: number) => PAD.top + plotH * (1 - v / top);
  const every = Math.max(1, Math.ceil(data.length / Math.max(1, Math.floor(plotW / 56))));
  const barW = Math.min(28, Math.max(3, slot - 2));
  const point = active != null ? data[active] : null;
  const line = data.map((d, i) => `${i ? "L" : "M"}${x(i)},${y(d.value)}`).join("");

  const move = (clientX: number, box: DOMRect) => setActive(Math.min(data.length - 1, Math.max(0, Math.floor((clientX - box.left - PAD.left) / slot))));

  return (
    <Frame {...{ title, valueName, data, format }}>
      <div ref={ref} className="relative">
        {width > 0 && (
          <svg
            width={width}
            height={HEIGHT}
            role="img"
            aria-label={`${title}. Highest value ${format(Math.max(...data.map((d) => d.value)))}. Use the table for every figure.`}
            tabIndex={0}
            onPointerMove={(e) => move(e.clientX, e.currentTarget.getBoundingClientRect())}
            onPointerLeave={() => setActive(null)}
            onBlur={() => setActive(null)}
            onKeyDown={(e) => {
              const by = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
              if (!by) return;
              e.preventDefault();
              setActive((a) => Math.min(data.length - 1, Math.max(0, (a ?? (by > 0 ? -1 : data.length)) + by)));
            }}
          >
            {ticks.map((t) => (
              <g key={t}>
                <line x1={PAD.left} x2={width - PAD.right} y1={y(t)} y2={y(t)} stroke={t ? "#EFE8DC" : "#CBB89D"} />
                <text x={PAD.left - 8} y={y(t) + 4} textAnchor="end" fontSize="12" fill="#655A4F">{axis(t)}</text>
              </g>
            ))}
            {data.map((d, i) => i % every === 0 && <text key={i} x={x(i)} y={HEIGHT - 8} textAnchor="middle" fontSize="12" fill="#655A4F">{d.label}</text>)}
            {kind === "column" ? (
              data.map((d, i) => {
                const h = plotH * (d.value / top);
                const r = Math.min(4, h, barW / 2);
                const [l, t, b] = [x(i) - barW / 2, y(d.value), PAD.top + plotH];
                return h > 0 && <path key={i} d={`M${l},${b}V${t + r}Q${l},${t} ${l + r},${t}H${l + barW - r}Q${l + barW},${t} ${l + barW},${t + r}V${b}Z`} fill={INK} opacity={active == null || active === i ? 1 : 0.45} />;
              })
            ) : (
              <>
                <path d={`${line}L${x(data.length - 1)},${PAD.top + plotH}L${x(0)},${PAD.top + plotH}Z`} fill={INK} opacity={0.08} />
                <path d={line} fill="none" stroke={INK} strokeWidth={2} strokeLinejoin="round" />
                {active != null && (
                  <>
                    <line x1={x(active)} x2={x(active)} y1={PAD.top} y2={PAD.top + plotH} stroke="#655A4F" strokeWidth={1} />
                    <circle cx={x(active)} cy={y(data[active].value)} r={5} fill={INK} stroke="#fff" strokeWidth={2} />
                  </>
                )}
              </>
            )}
          </svg>
        )}
        {point && active != null && (
          <div role="status" className="pointer-events-none absolute top-0 z-10 whitespace-nowrap bg-obsidian px-3 py-2 text-sm text-ivory" style={x(active) > width / 2 ? { right: width - x(active) + 10 } : { left: x(active) + 10 }}>
            <span className="block font-medium tabular-nums">{format(point.value)}</span>
            <span className="text-ivory/70">{point.full ?? point.label}</span>
          </div>
        )}
      </div>
    </Frame>
  );
};

/** Ranked bars with the value written at the end of each, so there is nothing to hover for. */
export const RankChart: React.FC<ChartProps> = ({ title, data, format, valueName }) => {
  const max = Math.max(...data.map((d) => d.value), 1);
  return (
    <Frame {...{ title, valueName, data, format }}>
      <ul className="space-y-3">
        {data.map((d) => (
          <li key={d.label} title={`${d.label}: ${format(d.value)}`} className="grid grid-cols-[minmax(6rem,9rem)_1fr] items-center gap-3 text-[14.5px]">
            <span className="truncate">{d.label}</span>
            <span className="flex items-center gap-2">
              <span className="h-4 rounded-r" style={{ width: `calc((100% - 6rem) * ${d.value / max})`, minWidth: 2, background: INK }} />
              <span className="tabular-nums">{format(d.value)}</span>
            </span>
          </li>
        ))}
      </ul>
    </Frame>
  );
};

const compact = new Intl.NumberFormat("en-IN", { notation: "compact", maximumFractionDigits: 1 });
export const compactINR = (n: number) => `₹${compact.format(n)}`;

/** Turns the server's period keys (2026-03-14, 2026-03 or 2026) into labels. */
export function periodPoint(period: string, value: number, weekly = false): Point {
  const parts = period.split("-").map(Number);
  if (parts.length === 1) return { label: period, value };
  const date = new Date(parts[0], parts[1] - 1, parts[2] ?? 1);
  const month = date.toLocaleDateString("en-IN", { month: "short" });
  if (parts.length === 2) return { label: month, full: `${month} ${parts[0]}`, value };
  return { label: `${parts[2]} ${month}`, full: `${weekly ? "Week of " : ""}${parts[2]} ${month} ${parts[0]}`, value };
}
