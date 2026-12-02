"use client";

import { useRef } from "react";
import { addDays, dayKey, fromDayKey, startOfDay } from "@/lib/format";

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

export function PeriodPicker({ value, onChange }: { value: Period | null; onChange: (p: Period) => void }) {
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

/** Intervalo de um dia só ("2026-11-29"). */
export function dayRange(key: string) {
  const from = fromDayKey(key);
  return { from, to: addDays(from, 1), days: 1 };
}

/** Botão "Escolher dia": abre o calendário do celular e devolve "2026-11-29". */
export function DayPicker({ value, onChange }: { value: string | null; onChange: (day: string) => void }) {
  const input = useRef<HTMLInputElement>(null);
  const active = value !== null;
  const label = active ? `Dia ${fromDayKey(value).toLocaleDateString("pt-BR")}` : "Escolher dia";
  return (
    <div className="mb-5 inline-flex rounded-box border border-line bg-card p-0.5">
      <label
        className={`relative flex h-9 cursor-pointer items-center gap-1.5 rounded-[4px] px-3 text-sm font-semibold ${
          active ? "bg-green text-lime" : "text-muted"
        }`}
        onClick={() => {
          // No computador o calendário só abre clicando no ícone; showPicker abre direto.
          try {
            input.current?.showPicker();
          } catch {}
        }}
      >
        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" aria-hidden>
          <rect x="3" y="5" width="18" height="16" rx="2" />
          <path d="M3 10h18M8 3v4M16 3v4" />
        </svg>
        {label}
        <input
          ref={input}
          type="date"
          aria-label="Escolher um dia"
          max={dayKey()}
          value={value ?? ""}
          onChange={(e) => e.target.value && onChange(e.target.value)}
          className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
        />
      </label>
    </div>
  );
}
