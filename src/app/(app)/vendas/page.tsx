"use client";

import Link from "next/link";
import { useState } from "react";
import { PeriodPicker, periodRange, type Period } from "@/components/period";
import { Button, ConfirmButton, Empty, ErrorNote, PageHeader } from "@/components/ui";
import { useLoad } from "@/components/use-load";
import { useIsAdmin } from "@/components/use-admin";
import { dateTime, money } from "@/lib/format";
import { summarize } from "@/lib/stats";
import { store } from "@/lib/store";
import { PAYMENT_LABEL, type Sale } from "@/lib/types";
import { ReceiptSheet } from "@/components/receipt";

export default function Vendas() {
  const [period, setPeriod] = useState<Period>("hoje");
  const [open, setOpen] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [receipt, setReceipt] = useState<Sale | null>(null);
  const { data, error, reload } = useLoad(() => {
    const { from, to } = periodRange(period);
    return store.listSales(from, to);
  }, [period]);

  async function cancel(id: string) {
    try {
      await store.cancelSale(id);
      reload();
    } catch (e) {
      setActionError((e as Error).message);
    }
  }

  const s = data ? summarize(data) : null;
  const admin = useIsAdmin();

  return (
    <div>
      <PageHeader
        title="Vendas"
        action={
          <div className="flex gap-2">
            {admin && (
              <Link href="/importar">
                <Button variant="ghost">Importar planilha</Button>
              </Link>
            )}
            <Link href="/vender" className="hidden md:block">
              <Button variant="primary">Nova venda</Button>
            </Link>
          </div>
        }
      />
      <ErrorNote message={error ?? actionError} />
      <PeriodPicker value={period} onChange={setPeriod} />

      {s && (
        <p className="mb-4 text-muted">
          <b className="text-ink">{s.count}</b> {s.count === 1 ? "venda" : "vendas"} ·{" "}
          <b className="num text-ink">{money(s.revenue)}</b>
        </p>
      )}

      {!data ? (
        <p className="text-muted">Carregando…</p>
      ) : data.length === 0 ? (
        <Empty>Nenhuma venda neste período.</Empty>
      ) : (
        <ul className="divide-y divide-line border-y border-line">
          {data.map((sale) => {
            const cancelled = sale.status === "cancelada";
            const expanded = open === sale.id;
            return (
              <li key={sale.id}>
                <button
                  onClick={() => setOpen(expanded ? null : sale.id)}
                  className="flex w-full items-center justify-between gap-3 py-3 text-left"
                >
                  <div className="min-w-0">
                    <div className={`truncate font-medium ${cancelled ? "text-muted" : ""}`}>
                      {sale.items.map((i) => `${i.quantity}× ${i.productName}`).join(", ")}
                    </div>
                    <div className="text-sm text-muted">
                      <span className="num">{dateTime(sale.createdAt)}</span> · {PAYMENT_LABEL[sale.payment]}
                      {sale.customerName && ` · ${sale.customerName}`}
                      {cancelled && <span className="ml-1 font-semibold text-brick">· Cancelada</span>}
                    </div>
                  </div>
                  <div className={`num shrink-0 font-semibold ${cancelled ? "text-muted line-through" : ""}`}>
                    {money(sale.total)}
                  </div>
                </button>

                {expanded && (
                  <div className="mb-3 rounded-box border border-line bg-card p-3 text-sm">
                    <table className="w-full">
                      <tbody>
                        {sale.items.map((i, idx) => (
                          <tr key={idx}>
                            <td className="py-0.5">
                              {i.quantity}× {i.productName}
                            </td>
                            <td className="num text-right text-muted">{money(i.unitPrice)}</td>
                            <td className="num w-28 text-right">{money(i.unitPrice * i.quantity)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                    <div className="mt-2 space-y-0.5 border-t border-line pt-2">
                      {sale.discount > 0 && (
                        <div className="flex justify-between text-muted">
                          <span>Desconto</span>
                          <span className="num">−{money(sale.discount)}</span>
                        </div>
                      )}
                      <div className="flex justify-between font-semibold">
                        <span>Total</span>
                        <span className="num">{money(sale.total)}</span>
                      </div>
                    </div>
                    {!cancelled && (
                      <div className="mt-3 flex flex-wrap items-center gap-3">
                        <Button variant="ghost" className="h-9 text-sm" onClick={() => setReceipt(sale)}>
                          Enviar comprovante
                        </Button>
                        <ConfirmButton className="h-9 text-sm" confirmLabel="Confirmar cancelamento" onConfirm={() => cancel(sale.id)}>
                          Cancelar venda
                        </ConfirmButton>
                      </div>
                    )}
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
      {receipt && <ReceiptSheet sale={receipt} onClose={() => setReceipt(null)} />}
    </div>
  );
}
