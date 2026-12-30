import React, { useEffect, useState } from "react";

/** Counts down to a scheduled launch. Calls onDone once when the moment arrives. */
export const CountdownTimer: React.FC<{ targetDate: string; onDone?: () => void }> = ({ targetDate, onDone }) => {
  const [left, setLeft] = useState(() => new Date(targetDate).getTime() - Date.now());

  useEffect(() => {
    let fired = new Date(targetDate).getTime() <= Date.now();
    const tick = () => {
      const remaining = new Date(targetDate).getTime() - Date.now();
      setLeft(remaining);
      if (remaining <= 0 && !fired) {
        fired = true;
        onDone?.();
      }
    };
    tick();
    const id = setInterval(tick, 1000);
    return () => clearInterval(id);
  }, [targetDate, onDone]);

  if (left <= 0) return <p className="font-medium">Now available</p>;

  const seconds = Math.floor(left / 1000);
  const units: [number, string][] = [
    [Math.floor(seconds / 86400), "days"],
    [Math.floor(seconds / 3600) % 24, "hours"],
    [Math.floor(seconds / 60) % 60, "minutes"],
    [seconds % 60, "seconds"],
  ];
  return (
    <div role="timer" aria-label={`${units[0][0]} days, ${units[1][0]} hours and ${units[2][0]} minutes to launch`} className="flex gap-6 sm:gap-9">
      {units.map(([value, label]) => (
        <div key={label} aria-hidden>
          <div className="font-serif text-4xl tabular-nums sm:text-5xl">{String(value).padStart(2, "0")}</div>
          <div className="mt-1 text-[13px] opacity-75">{label}</div>
        </div>
      ))}
    </div>
  );
};
