"use client";

import { useState } from "react";
import { Button, Empty, ErrorNote, PageHeader, Sheet } from "@/components/ui";
import { useLoad } from "@/components/use-load";
import { EditSaleSheet } from "@/components/edit-sale";
import { dateTime, dayKey, money } from "@/lib/format";
import { whatsappLink } from "@/lib/receipt";
import { store } from "@/lib/store";
import { isOpenFiado, PAID_METHODS, PAYMENT_LABEL, shortDay, type PaidMethod, type Sale } from "@/lib/types";

/** Fiado: quem está devendo, quanto, até quando, e marcar como recebido. */
export default function Fiado() {
  const { data, error, reload } = useLoad(async () => {
    const [fiado, customers, settings] = await Promise.all([store.listFiado(), store.listCustomers(), store.getSettings()]);
    return { fiado, phones: new Map(customers.map((c) => [c.id, c.phone])), business: settings.businessName };
  }, []);
  const [paying, setPaying] = useState<Sale | null>(null);
  const [editing, setEditing] = useState<Sale | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  async function setPaid(sale: Sale, method: PaidMethod | null) {
    setActionError(null);
    try {
      await store.setFiadoPaid(sale.id, method);
      setPaying(null);
      reload();
    } catch (e) {
      setActionError((e as Error).message);
    }
  }

  if (!data) return <><PageHeader title="Fiado" /><ErrorNote message={error} /><p className="text-muted">Carregando…</p></>;

  const today = dayKey();
  const open = data.fiado
    .filter(isOpenFiado)
    .sort((a, b) => (a.dueDate ?? "9999").localeCompare(b.dueDate ?? "9999") || a.createdAt.localeCompare(b.createdAt));
  const late = open.filter((s) => s.dueDate && s.dueDate < today);
  const paid = data.fiado.filter((s) => s.status === "concluida" && s.paidAt).sort((a, b) => b.paidAt!.localeCompare(a.paidAt!));
  const sum = (list: Sale[]) => list.reduce((a, s) => a + s.total, 0);

  function reminder(sale: Sale) {
    const first = sale.customerName?.trim().split(/\s+/)[0];
    const when = new Date(sale.createdAt).toLocaleDateString("pt-BR");
    const items = sale.items.map((i) => `${i.quantity}x ${i.productName}`).join(", ");
    const due = sale.dueDate
      ? sale.dueDate < today
        ? `, que venceu em ${shortDay(sale.dueDate)}`
        : `, que vence em ${shortDay(sale.dueDate)}`
      : "";
    const text =
      `Oi${first ? `, ${first}` : ""}! Tudo bem? Passando para lembrar da compra de ${when} (${items}), ` +
      `no valor de *${money(sale.total)}*${due}. Pode pagar no Pix ou como preferir. Obrigado!` +
      (data!.business ? `\n\n${data!.business}` : "");
    return whatsappLink(text, sale.customerId ? data!.phones.get(sale.customerId) ?? "" : "");
  }

  return (
    <div className="max-w-2xl">
      <PageHeader title="Fiado" />
      <ErrorNote message={error ?? actionError} />

      <section className="mb-6 rounded-box bg-green p-5 text-paper">
        <div className="text-[12px] font-semibold uppercase tracking-wide text-paper/70">A receber</div>
        <div className="num mt-1 text-[40px] font-semibold leading-none text-lime">{money(sum(open))}</div>
        <div className="mt-2 text-sm text-paper/70">
          {open.length === 0
            ? "Ninguém devendo."
            : `${open.length} ${open.length === 1 ? "conta aberta" : "contas abertas"}`}
          {late.length > 0 && (
            <>
              {" · "}
              <b className="text-paper">
                {late.length} {late.length === 1 ? "vencida" : "vencidas"} ({money(sum(late))})
              </b>
            </>
          )}
        </div>
      </section>

      {open.length === 0 ? (
        <Empty>
          Quando alguém levar para pagar depois, escolha &quot;Fiado&quot; na hora da venda. A conta aparece aqui até você marcar que recebeu.
        </Empty>
      ) : (
        <ul className="divide-y divide-line border-y border-line">
          {open.map((sale) => {
            const isLate = !!sale.dueDate && sale.dueDate < today;
            const phone = sale.customerId ? data.phones.get(sale.customerId) : "";
            return (
              <li key={sale.id} className="py-3.5">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="truncate font-semibold">{sale.customerName ?? "Sem cliente"}</div>
                    <div className="truncate text-sm text-muted">
                      {sale.items.map((i) => `${i.quantity}× ${i.productName}`).join(", ")}
                    </div>
                    <div className="text-sm text-muted">
                      Comprou <span className="num">{dateTime(sale.createdAt)}</span>
                      {sale.dueDate && (
                        <>
                          {" · "}
                          <span className={isLate ? "font-semibold text-brick" : ""}>
                            {isLate ? "venceu" : sale.dueDate === today ? "vence hoje" : "vence"}{" "}
                            {sale.dueDate !== today && <span className="num">{shortDay(sale.dueDate)}</span>}
                          </span>
                        </>
                      )}
                    </div>
                  </div>
                  <div className={`num shrink-0 text-lg font-semibold ${isLate ? "text-brick" : ""}`}>{money(sale.total)}</div>
                </div>
                <div className="mt-2.5 flex flex-wrap gap-2">
                  <Button variant="primary" className="h-9 text-sm" onClick={() => setPaying(sale)}>
                    Recebi
                  </Button>
                  <a href={reminder(sale)} target="_blank" rel="noreferrer">
                    <Button variant="ghost" className="h-9 text-sm">
                      {phone ? "Cobrar no WhatsApp" : "Mandar lembrete"}
                    </Button>
                  </a>
                  <Button variant="ghost" className="h-9 text-sm" onClick={() => setEditing(sale)}>
                    Editar
                  </Button>
                </div>
              </li>
            );
          })}
        </ul>
      )}

      {paid.length > 0 && (
        <section className="mt-10">
          <h2 className="mb-3 font-bold">Recebidos</h2>
          <ul className="divide-y divide-line border-y border-line">
            {paid.slice(0, 20).map((sale) => (
              <li key={sale.id} className="flex items-center justify-between gap-3 py-3">
                <div className="min-w-0">
                  <div className="truncate font-medium">{sale.customerName ?? "Sem cliente"}</div>
                  <div className="text-sm text-muted">
                    Recebido <span className="num">{dateTime(sale.paidAt!)}</span>
                    {sale.paidWith && ` · ${PAYMENT_LABEL[sale.paidWith]}`}
                    {" · "}
                    <button className="underline underline-offset-2" onClick={() => setPaid(sale, null)}>
                      desfazer
                    </button>
                  </div>
                </div>
                <div className="num shrink-0 font-semibold">{money(sale.total)}</div>
              </li>
            ))}
          </ul>
        </section>
      )}

      {paying && (
        <Sheet title="Como recebeu?" onClose={() => setPaying(null)}>
          <p className="mb-4 text-muted">
            {paying.customerName ?? "Cliente"} pagou <b className="num text-ink">{money(paying.total)}</b>.
          </p>
          <div className="grid grid-cols-2 gap-2">
            {PAID_METHODS.map((m) => (
              <Button key={m} variant="ghost" className="h-12" onClick={() => setPaid(paying, m)}>
                {PAYMENT_LABEL[m]}
              </Button>
            ))}
          </div>
        </Sheet>
      )}
      {editing && (
        <EditSaleSheet
          sale={editing}
          onClose={() => setEditing(null)}
          onSaved={() => {
            setEditing(null);
            reload();
          }}
        />
      )}
    </div>
  );
}
