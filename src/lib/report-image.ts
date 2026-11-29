import { cardImage, GREEN, header, INK, LINE, MUTED, rubberStamp, stamp } from "./card-image";
import { dayLabel, money } from "./format";
import { fileStamp } from "./receipt-image";
import { byDay, byPayment, summarize, topProducts } from "./stats";
import { PAYMENT_LABEL, type Payment, type Sale } from "./types";

/** Resumo do período em PNG, para mandar pelo WhatsApp. */
export function reportImage(o: { business: string; periodName: string; from: Date; days: number; sales: Sale[]; title?: string; stampWord?: string }) {
  const s = summarize(o.sales);
  const daily = byDay(o.sales, o.from, o.days);
  const pay = byPayment(o.sales);
  const top = topProducts(o.sales, 5);
  const last = daily[daily.length - 1].day;
  const range =
    o.days === 1
      ? o.from.toLocaleDateString("pt-BR")
      : `${dayLabel(o.from)} a ${last.toLocaleDateString("pt-BR")}`;

  return cardImage((p) => {
    header(p, o.business, o.title ?? `Relatório · ${o.periodName}`, range);
    p.dashed();

    p.caps("Faturamento", "center");
    p.gap(40);
    p.font(600, 38, true);
    p.text(money(s.revenue), p.W / 2, "center");
    p.gap(34);

    const margin = s.revenue ? Math.round((s.profit / s.revenue) * 100) : 0;
    p.row("Lucro estimado", `${money(s.profit)}`);
    p.gap(18);
    p.font(400, 12);
    p.text(s.revenue ? `margem de ${margin}%` : "", p.R, "right", MUTED);
    p.gap(24);
    p.row("Vendas", String(s.count));
    p.gap(24);
    p.row("Itens vendidos", String(s.items));
    p.gap(24);
    p.row("Ticket médio", money(s.ticket));

    if (o.days > 1) {
      p.dashed();
      p.caps("Faturamento por dia");
      p.gap(14);
      const h = 80;
      const max = Math.max(...daily.map((d) => d.total), 1);
      const gapW = o.days > 15 ? 2 : 4;
      const bw = (p.inner - gapW * (o.days - 1)) / o.days;
      if (p.drawing) {
        daily.forEach((d, i) => {
          const bh = (d.total / max) * h;
          p.ctx.fillStyle = GREEN;
          p.ctx.globalAlpha = i === daily.length - 1 ? 1 : 0.55;
          p.ctx.fillRect(p.L + i * (bw + gapW), p.y + h - bh, bw, Math.max(bh, d.total ? 1.5 : 0));
        });
        p.ctx.globalAlpha = 1;
        p.ctx.fillStyle = INK;
        p.ctx.fillRect(p.L, p.y + h, p.inner, 1);
      }
      p.gap(h + 18);
      p.font(400, 11, true);
      p.text(dayLabel(o.from), p.L, "left", MUTED);
      p.text(dayLabel(last), p.R, "right", MUTED);
    }

    p.dashed();
    p.caps("Formas de pagamento");
    p.gap(24);
    (Object.keys(PAYMENT_LABEL) as Payment[]).forEach((k, i) => {
      if (i) p.gap(34);
      const pct = s.revenue ? pay[k] / s.revenue : 0;
      p.font(500, 14);
      p.text(PAYMENT_LABEL[k], p.L);
      p.font(500, 13, true);
      p.text(`${money(pay[k])}  ${Math.round(pct * 100)}%`, p.R, "right");
      p.gap(9);
      p.bar(p.L, p.inner, pct, GREEN);
    });
    p.gap(6);

    p.dashed();
    p.caps("Mais vendidos");
    p.gap(24);
    if (!top.length) {
      p.font(400, 14);
      p.text("Sem vendas no período.", p.L, "left", MUTED);
    }
    top.forEach((t, i) => {
      if (i) p.gap(26);
      p.font(400, 12, true);
      p.text(String(i + 1).padStart(2, "0"), p.L, "left", MUTED);
      p.font(500, 14, true);
      const v = money(t.total);
      const vw = p.ctx.measureText(v).width;
      p.text(v, p.R, "right");
      p.font(400, 12, true);
      const q = `${t.qty} un.`;
      const qw = p.ctx.measureText(q).width;
      p.text(q, p.R - vw - 12, "right", MUTED);
      p.font(500, 14);
      let name = t.name;
      const max = p.inner - 26 - vw - qw - 24;
      while (p.ctx.measureText(name).width > max && name.length > 3) name = name.slice(0, -2) + "…";
      p.text(name, p.L + 26);
    });

    if (o.stampWord) {
      p.gap(22);
      rubberStamp(p, o.stampWord, p.W / 2);
      p.gap(80);
    }
    p.gap(36);
    if (p.drawing) {
      p.ctx.fillStyle = LINE;
      p.ctx.fillRect(p.L, p.y - 22, p.inner, 1);
    }
    p.font(400, 11);
    p.text(`Gerado em ${stamp(new Date())}`, p.W / 2, "center", MUTED);
    p.gap(16);
  });
}

export const reportFilename = (periodName: string) =>
  `relatorio-${periodName.toLowerCase().replace(/\s+/g, "-").normalize("NFD").replace(/[̀-ͯ]/g, "")}-${fileStamp(new Date())}.png`;
