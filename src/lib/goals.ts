import { monthKey } from "./format";
import type { Sale } from "./types";

/** Situação da meta de um mês, a partir das vendas daquele mês. */
export function goalProgress(key: string, goal: number, sales: Sale[], now = new Date()) {
  const [y, m] = key.split("-").map(Number);
  const daysInMonth = new Date(y, m, 0).getDate();
  const current = monthKey(now);
  const status: "passado" | "atual" | "futuro" = key < current ? "passado" : key > current ? "futuro" : "atual";
  // Dias já "vividos" no mês, contando hoje.
  const elapsed = status === "passado" ? daysInMonth : status === "futuro" ? 0 : now.getDate();

  const daily = Array.from({ length: daysInMonth }, () => 0);
  for (const s of sales) {
    if (s.status !== "concluida") continue;
    const d = new Date(s.createdAt);
    if (monthKey(d) === key) daily[d.getDate() - 1] += s.total;
  }
  const cumulative: number[] = [];
  daily.reduce((acc, v, i) => (cumulative[i] = acc + v), 0);

  const sold = cumulative[daysInMonth - 1] ?? 0;
  const pct = goal ? (sold / goal) * 100 : 0;
  const remaining = Math.max(goal - sold, 0);
  const daysLeft = daysInMonth - elapsed + (status === "atual" ? 1 : 0); // inclui hoje
  const expectedToday = goal * (elapsed / daysInMonth);
  const pace = sold - expectedToday; // + à frente, − atrás
  const forecast = elapsed ? (sold / elapsed) * daysInMonth : 0;
  const perDay = daysLeft > 0 ? remaining / daysLeft : 0;

  return { daysInMonth, elapsed, status, daily, cumulative, sold, pct, remaining, daysLeft, expectedToday, pace, forecast, perDay };
}

export type GoalProgress = ReturnType<typeof goalProgress>;
