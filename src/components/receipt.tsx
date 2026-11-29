"use client";

import { ShareImageSheet } from "./share-image";
import { Sheet } from "./ui";
import { useLoad } from "./use-load";
import { receiptFilename, receiptImage } from "@/lib/receipt-image";
import { store } from "@/lib/store";
import type { Sale } from "@/lib/types";

/** Comprovante da venda em imagem, pronto para mandar ao cliente. */
export function ReceiptSheet({ sale, title = "Comprovante", onClose }: { sale: Sale; title?: string; onClose: () => void }) {
  const { data } = useLoad(() => Promise.all([store.getSettings(), store.listCustomers()]), [sale.id]);
  if (!data) {
    return (
      <Sheet title={title} onClose={onClose}>
        <p className="py-10 text-center text-muted">Preparando o comprovante…</p>
      </Sheet>
    );
  }
  const business = data[0].businessName;
  const customer = data[1].find((c) => c.id === sale.customerId) ?? null;
  const first = customer?.name.trim().split(/\s+/)[0];
  return (
    <ShareImageSheet
      title={title}
      make={() => receiptImage(sale, business, customer?.name)}
      filename={receiptFilename(sale)}
      message={first ? `Olá, ${first}! Segue o comprovante da sua compra.` : "Olá! Segue o comprovante da sua compra."}
      contactName={customer?.name}
      phone={customer?.phone ?? ""}
      askPhone
      onClose={onClose}
    />
  );
}
