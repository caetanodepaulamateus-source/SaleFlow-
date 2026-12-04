import { addDays, dayKey, fromDayKey } from "./format";
import { emptyTotals, type CashClosing, type Sale, type SaleItem } from "./types";

const round = (v: number) => Math.round(v * 100) / 100;

/** Subtotal, desconto (entre 0 e o subtotal) e total de uma lista de itens. */
export function saleTotals(items: SaleItem[], discount: number) {
  const subtotal = round(items.reduce((t, i) => t + i.quantity * i.unitPrice, 0));
  const d = round(Math.min(Math.max(discount, 0), subtotal));
  return { subtotal, discount: d, total: round(subtotal - d) };
}

/** Custo e lucro de uma venda (o lucro já desconta o desconto dado). */
export function saleProfit(items: SaleItem[], discount: number) {
  const { total } = saleTotals(items, discount);
  const cost = round(items.reduce((t, i) => t + i.quantity * i.unitCost, 0));
  return { total, cost, profit: round(total - cost) };
}

/**
 * Quanto sai do estoque de cada produto ao trocar os itens de uma venda:
 * positivo baixa o estoque, negativo devolve. Itens sem cadastro não contam.
 */
export function stockChanges(before: SaleItem[], after: SaleItem[]) {
  const out = new Map<string, number>();
  for (const i of before) if (i.productId) out.set(i.productId, (out.get(i.productId) ?? 0) - i.quantity);
  for (const i of after) if (i.productId) out.set(i.productId, (out.get(i.productId) ?? 0) + i.quantity);
  for (const [k, v] of out) if (v === 0) out.delete(k);
  return out;
}

/** Totais do caixa de um dia: por forma de pagamento, vendas e canceladas. */
export function cashTotals(sales: Sale[]) {
  const totals = emptyTotals();
  let count = 0;
  let cancelled = 0;
  for (const s of sales) {
    if (s.status === "cancelada") {
      cancelled++;
      continue;
    }
    totals[s.payment] += s.total;
    count++;
  }
  return { totals, count, cancelled, total: Object.values(totals).reduce((a, b) => a + b, 0) };
}

/** Dia ("2026-11-29") de uma venda, no fuso do aparelho. */
export const saleDay = (iso: string) => dayKey(new Date(iso));

type ClosingStore = {
  listClosings(): Promise<CashClosing[]>;
  saveClosing(c: CashClosing): Promise<void>;
  listSales(from?: Date, to?: Date): Promise<Sale[]>;
};

/**
 * Depois de corrigir ou apagar uma venda: se o caixa daquele dia já tinha sido
 * fechado, refaz as contas do fechamento para ele bater com as vendas.
 * O dinheiro contado acompanha a diferença, para manter uma sobra ou falta anotada.
 */
export async function refreshClosings(db: ClosingStore, days: string[]) {
  const closings = await db.listClosings();
  for (const day of new Set(days)) {
    const c = closings.find((x) => x.day === day);
    if (!c) continue;
    const from = fromDayKey(day);
    const t = cashTotals(await db.listSales(from, addDays(from, 1)));
    const expected = round(c.opening + t.totals.dinheiro);
    await db.saveClosing({
      ...c,
      totals: t.totals,
      salesCount: t.count,
      cancelledCount: t.cancelled,
      expected,
      counted: round(c.counted + (expected - c.expected)),
    });
  }
}
