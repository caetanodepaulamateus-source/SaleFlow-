import { saveFile } from "./save-file";
import { PAYMENT_LABEL, type Sale } from "./types";

/** Planilha (CSV) com as vendas, item por item. Abre no Excel. */
export function exportCsv(sales: Sale[]) {
  const rows = [["data", "cliente", "pagamento", "status", "produto", "quantidade", "preco_unitario", "desconto_venda", "total_venda"]];
  for (const s of sales) {
    for (const i of s.items) {
      rows.push([
        new Date(s.createdAt).toLocaleString("pt-BR"),
        s.customerName ?? "",
        PAYMENT_LABEL[s.payment],
        s.status,
        i.productName,
        String(i.quantity),
        i.unitPrice.toFixed(2).replace(".", ","),
        s.discount.toFixed(2).replace(".", ","),
        s.total.toFixed(2).replace(".", ","),
      ]);
    }
  }
  // Ponto e vírgula + BOM para abrir certinho no Excel em português.
  const csv = "﻿" + rows.map((r) => r.map((c) => `"${c.replace(/"/g, '""')}"`).join(";")).join("\n");
  saveFile(`vendas-${new Date().toISOString().slice(0, 10)}.csv`, new Blob([csv], { type: "text/csv;charset=utf-8" })).catch(
    () => {},
  );
}
