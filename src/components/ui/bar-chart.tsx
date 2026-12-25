"use client";

import { useState } from "react";
import { formatKobo } from "@/lib/format";

export type Bar = { label: string; kobo: number; count: number };

const step = (max: number) => {
  const rough = max / 3;
  const power = 10 ** Math.floor(Math.log10(rough));
  return ([1, 2, 2.5, 5, 10].find((n) => n * power >= rough) ?? 10) * power;
};
const short = (kobo: number) => {
  const naira = kobo / 100;
  if (naira >= 1_000_000) return `₦${+(naira / 1_000_000).toFixed(1)}m`;
  return naira >= 1000 ? `₦${+(naira / 1000).toFixed(1)}k` : `₦${naira}`;
};

/** Daily sales. Point at, tap or tab to a day for its exact figures; a table holds the same data for screen readers. */
export function BarChart({ label, bars }: { label: string; bars: Bar[] }) {
  const [active, setActive] = useState<number | null>(null);
  const unit = step(Math.max(...bars.map((bar) => bar.kobo), 100));
  const ticks = [0, 1, 2, 3].map((n) => n * unit);
  const height = (kobo: number) => `${(kobo / ticks[3]) * 100}%`;
  return (
    <figure>
      <div aria-hidden className="relative h-56 pl-12">
        {ticks.map((tick) => (
          <div key={tick} className="absolute right-0 left-12 border-t border-line" style={{ bottom: height(tick) }}>
            <span className="absolute -top-2.5 right-full pr-2 text-sm whitespace-nowrap text-muted tabular-nums">{short(tick)}</span>
          </div>
        ))}
        <div className="relative flex h-full" onPointerLeave={() => setActive(null)}>
          {bars.map((bar, index) => (
            <div
              key={bar.label}
              onPointerEnter={() => setActive(index)}
              onPointerDown={() => setActive(index)}
              className="group relative flex flex-1 items-end justify-center px-[2px]"
            >
              <div
                className={`w-full max-w-6 rounded-t ${active === null || active === index ? "bg-brand" : "bg-brand/45"}`}
                style={{ height: height(bar.kobo) }}
              />
              {active === index && (
                <div
                  className={`pointer-events-none absolute bottom-full z-10 -mb-14 rounded-md bg-forest px-3 py-2 text-sm whitespace-nowrap text-white ${index > bars.length / 2 ? "right-1/2" : "left-1/2"}`}
                >
                  <p className="font-semibold tabular-nums">{formatKobo(bar.kobo)}</p>
                  <p className="text-forest-text">
                    {bar.label}, {bar.count} {bar.count === 1 ? "order" : "orders"}
                  </p>
                </div>
              )}
            </div>
          ))}
        </div>
      </div>
      <div aria-hidden className="mt-2 flex pl-12 text-sm text-muted">
        {bars.map((bar, index) => (
          <span key={bar.label} className="relative h-5 flex-1">
            {index % 3 === 1 && <span className="absolute left-1/2 -translate-x-1/2 whitespace-nowrap">{bar.label}</span>}
          </span>
        ))}
      </div>
      <table className="sr-only">
        <caption>{label}</caption>
        <tbody>
          {bars.map((bar) => (
            <tr key={bar.label}>
              <th scope="row">{bar.label}</th>
              <td>{formatKobo(bar.kobo)}</td>
              <td>{bar.count} orders</td>
            </tr>
          ))}
        </tbody>
      </table>
    </figure>
  );
}
