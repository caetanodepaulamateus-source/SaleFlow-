import { addDays, startOfDay } from "./format";
import type { Payment, Sale } from "./types";

export function summarize(sales: Sale[]) {
  const done = sales.filter((s) => s.status === "concluida");
  const revenue = done.reduce((t, s) => t + s.total, 0);
  const cost = done.reduce(
    (t, s) => t + s.items.reduce((c, i) => c + i.unitCost * i.quantity, 0),
    0,
  );
  const items = done.reduce((t, s) => t + s.items.reduce((c, i) => c + i.quantity, 0), 0);
  return {
    count: done.length,
    revenue,
    profit: revenue - cost,
    items,
    ticket: done.length ? revenue / done.length : 0,
  };
}

export function byDay(sales: Sale[], from: Date, days: number) {
  const rows = Array.from({ length: days }, (_, i) => ({ day: addDays(from, i), total: 0 }));
  for (const s of sales) {
    if (s.status !== "concluida") continue;
    const idx = Math.round((startOfDay(new Date(s.createdAt)).getTime() - from.getTime()) / 864e5);
    if (rows[idx]) rows[idx].total += s.total;
  }
  return rows;
}

export function topProducts(sales: Sale[], limit = 8) {
  const map = new Map<string, { name: string; qty: number; total: number }>();
  for (const s of sales) {
    if (s.status !== "concluida") continue;
    // Rateia o desconto da venda proporcionalmente entre os itens.
    const factor = s.subtotal ? s.total / s.subtotal : 1;
    for (const i of s.items) {
      const key = i.productId ?? i.productName;
      const row = map.get(key) ?? { name: i.productName, qty: 0, total: 0 };
      row.qty += i.quantity;
      row.total += i.quantity * i.unitPrice * factor;
      map.set(key, row);
    }
  }
  return [...map.values()].sort((a, b) => b.total - a.total).slice(0, limit);
}

export function byPayment(sales: Sale[]) {
  const out: Record<Payment, number> = { dinheiro: 0, pix: 0, debito: 0, credito: 0 };
  for (const s of sales) if (s.status === "concluida") out[s.payment] += s.total;
  return out;
}
