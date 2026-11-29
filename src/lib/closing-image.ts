import { BRICK, cardImage, header, LEAF, MUTED } from "./card-image";
import { fromDayKey, money } from "./format";
import { PAYMENT_LABEL, type CashClosing, type Payment } from "./types";

export function closingDiff(c: Pick<CashClosing, "counted" | "expected">) {
  const diff = Math.round((c.counted - c.expected) * 100) / 100;
  return {
    diff,
    label: diff === 0 ? "Certinho" : diff > 0 ? `Sobrando ${money(diff)}` : `Faltando ${money(-diff)}`,
    tone: diff === 0 ? ("ok" as const) : diff > 0 ? ("over" as const) : ("short" as const),
  };
}

/** Resumo do fechamento de caixa em PNG. */
export function closingImage(c: CashClosing, business: string) {
  const total = Object.values(c.totals).reduce((a, b) => a + b, 0);
  const { label, tone } = closingDiff(c);
  const day = fromDayKey(c.day).toLocaleDateString("pt-BR", { weekday: "long", day: "2-digit", month: "2-digit", year: "numeric" });
  const closed = new Date(c.closedAt).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });

  return cardImage((p) => {
    header(p, business, "Fechamento de caixa", day.charAt(0).toUpperCase() + day.slice(1));
    p.dashed();

    p.caps("Vendido no dia", "center");
    p.gap(40);
    p.font(600, 38, true);
    p.text(money(total), p.W / 2, "center");
    p.gap(22);
    p.font(400, 13);
    p.text(
      `${c.salesCount} ${c.salesCount === 1 ? "venda" : "vendas"}${c.cancelledCount ? ` · ${c.cancelledCount} cancelada${c.cancelledCount > 1 ? "s" : ""}` : ""}`,
      p.W / 2,
      "center",
      MUTED,
    );
    p.gap(14);
    p.dashed();

    (Object.keys(PAYMENT_LABEL) as Payment[]).forEach((k, i) => {
      if (i) p.gap(24);
      p.row(PAYMENT_LABEL[k], money(c.totals[k] ?? 0));
    });
    p.dashed();

    p.caps("Dinheiro na gaveta");
    p.gap(26);
    p.row("Troco do início", money(c.opening));
    p.gap(24);
    p.row("Vendas em dinheiro", `+ ${money(c.totals.dinheiro ?? 0)}`);
    p.gap(24);
    p.row("Deveria ter", money(c.expected), { bold: true, size: 15 });
    p.gap(26);
    p.row("Contado", money(c.counted), { bold: true, size: 15 });
    p.gap(32);

    const color = tone === "ok" ? LEAF : tone === "over" ? "#a16207" : BRICK;
    if (p.drawing) {
      p.ctx.fillStyle = color + "1a";
      p.ctx.fillRect(p.L, p.y - 22, p.inner, 34);
    }
    p.font(700, 16);
    p.text(label, p.W / 2, "center", color);
    p.gap(30);

    if (c.note.trim()) {
      p.font(400, 13);
      for (const line of p.wrap(`Obs.: ${c.note.trim()}`, p.inner)) {
        p.text(line, p.L, "left", MUTED);
        p.gap(18);
      }
      p.gap(6);
    }
    p.font(400, 11);
    p.text(`Caixa fechado às ${closed}`, p.W / 2, "center", MUTED);
    p.gap(16);
  });
}

export const closingFilename = (c: CashClosing) => `fechamento-caixa-${c.day.split("-").reverse().join("-")}.png`;
