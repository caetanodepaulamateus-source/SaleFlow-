"use client";

import { useState } from "react";
import { Field, Input, Sheet } from "./ui";
import { useLoad } from "./use-load";
import { money } from "@/lib/format";
import { normalizePhone, receiptText, whatsappLink } from "@/lib/receipt";
import { store } from "@/lib/store";
import { PAYMENT_LABEL, type Sale } from "@/lib/types";

/** Mostra o comprovante da venda e o botão para enviar pelo WhatsApp. */
export function ReceiptSheet({ sale, title, onClose }: { sale: Sale; title?: string; onClose: () => void }) {
  const { data } = useLoad(() => Promise.all([store.getSettings(), store.listCustomers()]), [sale.id]);
  const business = data?.[0].businessName ?? "";
  const customer = data?.[1].find((c) => c.id === sale.customerId) ?? null;

  return (
    <Sheet title={title ?? "Comprovante"} onClose={onClose}>
      {data && <ReceiptBody key={customer?.id ?? "none"} sale={sale} business={business} customerName={customer?.name ?? null} customerPhone={customer?.phone ?? ""} />}
    </Sheet>
  );
}

function ReceiptBody({
  sale,
  business,
  customerName,
  customerPhone,
}: {
  sale: Sale;
  business: string;
  customerName: string | null;
  customerPhone: string;
}) {
  const [phone, setPhone] = useState(customerPhone);
  const text = receiptText(sale, business, customerName);
  const d = new Date(sale.createdAt);
  const valid = normalizePhone(phone) !== "";

  return (
    <div className="space-y-5">
      {/* Prévia do comprovante, com cara de cupom */}
      <div className="mx-auto max-w-xs border-b-4 border-dotted border-line bg-white px-5 pb-6 pt-5 text-ink shadow-[0_1px_0_#dcd6c8,0_8px_24px_-12px_rgba(27,26,23,.35)]">
        <div className="text-center">
          <div className="text-lg font-extrabold leading-tight">{business || "Comprovante de compra"}</div>
          {business && <div className="text-xs uppercase tracking-wide text-muted">Comprovante de compra</div>}
          <div className="num mt-1 text-xs text-muted">
            {d.toLocaleDateString("pt-BR")} · {d.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })}
          </div>
        </div>
        <div className="my-3 border-t border-dashed border-ink/30" />
        <ul className="space-y-1 text-sm">
          {sale.items.map((i, idx) => (
            <li key={idx} className="flex justify-between gap-3">
              <span className="min-w-0">
                <span className="num text-muted">{i.quantity}×</span> {i.productName}
              </span>
              <span className="num shrink-0">{money(i.quantity * i.unitPrice)}</span>
            </li>
          ))}
        </ul>
        <div className="my-3 border-t border-dashed border-ink/30" />
        {sale.discount > 0 && (
          <div className="flex justify-between text-sm text-muted">
            <span>Desconto</span>
            <span className="num">−{money(sale.discount)}</span>
          </div>
        )}
        <div className="flex items-baseline justify-between">
          <span className="font-bold">Total</span>
          <span className="num text-xl font-semibold">{money(sale.total)}</span>
        </div>
        <div className="mt-0.5 text-right text-xs text-muted">{PAYMENT_LABEL[sale.payment]}</div>
        <div className="mt-4 text-center text-sm">
          {customerName ? `Obrigado pela preferência, ${customerName.trim().split(/\s+/)[0]}!` : "Obrigado pela preferência!"}
        </div>
      </div>

      <Field label="WhatsApp do cliente" hint={valid ? undefined : "Se deixar em branco, você escolhe o contato no WhatsApp."}>
        <Input type="tel" inputMode="tel" placeholder="(11) 98888-1234" value={phone} onChange={(e) => setPhone(e.target.value)} />
      </Field>

      <a
        href={whatsappLink(text, phone)}
        target="_blank"
        rel="noopener noreferrer"
        className="flex h-12 w-full items-center justify-center gap-2 rounded-box bg-[#1f7a4d] text-base font-semibold text-white hover:bg-[#17603c]"
      >
        <svg viewBox="0 0 24 24" className="h-5 w-5" fill="currentColor" aria-hidden="true">
          <path d="M12 2a10 10 0 0 0-8.6 15.1L2 22l5-1.3A10 10 0 1 0 12 2zm0 18.2c-1.5 0-3-.4-4.2-1.2l-.3-.2-3 .8.8-2.9-.2-.3A8.2 8.2 0 1 1 12 20.2zm4.5-6.1c-.2-.1-1.5-.7-1.7-.8-.2-.1-.4-.1-.6.1l-.8 1c-.1.2-.3.2-.5.1a6.7 6.7 0 0 1-3.3-2.9c-.3-.4.2-.4.7-1.3.1-.2 0-.3 0-.4l-.8-1.8c-.2-.5-.4-.4-.6-.4h-.5c-.2 0-.4.1-.7.3-.2.3-.9.9-.9 2.1s.9 2.4 1 2.6c.1.2 1.8 2.7 4.3 3.8 1.6.7 2.2.7 3 .6.5-.1 1.5-.6 1.7-1.2.2-.6.2-1.1.2-1.2-.1-.2-.3-.2-.5-.3z" />
        </svg>
        Enviar no WhatsApp
      </a>
    </div>
  );
}
