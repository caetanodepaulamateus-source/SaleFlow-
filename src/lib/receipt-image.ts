import { cardImage, header, MUTED, rubberStamp, stamp } from "./card-image";
import { money } from "./format";
import { isOpenFiado, paymentText, type Sale } from "./types";

/** Comprovante da venda em PNG: data, hora, itens, desconto, total e pagamento. */
export function receiptImage(sale: Sale, businessName: string, customerName?: string | null): Promise<Blob> {
  const first = customerName?.trim().split(/\s+/)[0];
  return cardImage((p) => {
    header(p, businessName, "Comprovante de compra", stamp(new Date(sale.createdAt)));
    if (first) {
      p.gap(20);
      p.font(500, 13);
      p.text(`Cliente: ${customerName!.trim()}`, p.W / 2, "center", MUTED);
    }
    p.dashed();

    sale.items.forEach((i, idx) => {
      if (idx) p.gap(26);
      p.font(500, 14, true);
      const price = money(i.quantity * i.unitPrice);
      const pw = p.ctx.measureText(price).width;
      p.text(price, p.R, "right");
      p.font(400, 13, true);
      const q = `${i.quantity}×`;
      const qw = p.ctx.measureText(q).width + 6;
      p.text(q, p.L, "left", MUTED);
      p.font(500, 15);
      const lines = p.wrap(i.productName, p.inner - qw - pw - 12);
      lines.forEach((line, k) => {
        p.text(line, p.L + qw);
        if (k < lines.length - 1) p.gap(19);
      });
      if (i.quantity > 1) {
        p.gap(17);
        p.font(400, 12, true);
        p.text(`${money(i.unitPrice)} cada`, p.L + qw, "left", MUTED);
      }
    });
    p.dashed();

    if (sale.discount > 0) {
      p.row("Subtotal", money(sale.subtotal), { valueColor: MUTED });
      p.gap(22);
      p.row("Desconto", `− ${money(sale.discount)}`, { valueColor: MUTED });
      p.gap(30);
    }
    p.font(700, 17);
    p.text("Total", p.L);
    p.font(600, 26, true);
    p.text(money(sale.total), p.R, "right");
    p.gap(24);
    p.font(400, 13);
    p.text("Pagamento", p.L, "left", MUTED);
    p.font(600, 13);
    p.text(paymentText(sale), p.R, "right");
    p.gap(22);
    if (sale.status !== "cancelada") {
      rubberStamp(p, isOpenFiado(sale) ? "FIADO" : "PAGO", p.W / 2);
      p.gap(92);
    } else p.gap(18);
    p.font(500, 15);
    p.text(first ? `Obrigado pela preferência, ${first}!` : "Obrigado pela preferência!", p.W / 2, "center");
    p.gap(32);
  });
}

export function receiptFilename(sale: Sale) {
  return `comprovante-${fileStamp(new Date(sale.createdAt))}.png`;
}

export function fileStamp(d: Date) {
  const z = (n: number) => String(n).padStart(2, "0");
  return `${z(d.getDate())}-${z(d.getMonth() + 1)}-${d.getFullYear()}-${z(d.getHours())}${z(d.getMinutes())}`;
}
