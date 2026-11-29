"use client";

import { addDays, startOfDay } from "@/lib/format";

export type Period = "hoje" | "7d" | "30d" | "mes";

export const PERIOD_LABEL: Record<Period, string> = {
  hoje: "Hoje",
  "7d": "7 dias",
  "30d": "30 dias",
  mes: "Este mês",
};

export function periodRange(p: Period) {
  const today = startOfDay();
  const to = addDays(today, 1);
  if (p === "hoje") return { from: today, to, days: 1 };
  if (p === "7d") return { from: addDays(today, -6), to, days: 7 };
  if (p === "30d") return { from: addDays(today, -29), to, days: 30 };
  const from = new Date(today.getFullYear(), today.getMonth(), 1);
  return { from, to, days: today.getDate() };
}

export function PeriodPicker({ value, onChange }: { value: Period; onChange: (p: Period) => void }) {
  return (
    <div className="mb-5 inline-flex rounded-box border border-line bg-card p-0.5">
      {(Object.keys(PERIOD_LABEL) as Period[]).map((p) => (
        <button
          key={p}
          onClick={() => onChange(p)}
          className={`h-9 rounded-[4px] px-3 text-sm font-semibold ${value === p ? "bg-green text-lime" : "text-muted"}`}
        >
          {PERIOD_LABEL[p]}
        </button>
      ))}
    </div>
  );
}
