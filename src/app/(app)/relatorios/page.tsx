"use client";

import { useState } from "react";
import { DayPicker, PERIOD_LABEL, PeriodPicker, dayRange, periodRange, type Period } from "@/components/period";
import { ShareImageSheet } from "@/components/share-image";
import { reportFilename, reportImage } from "@/lib/report-image";
import { Button, Empty, ErrorNote, PageHeader, Stat } from "@/components/ui";
import { useLoad } from "@/components/use-load";
import { dayLabel, money } from "@/lib/format";
import { byDay, byPayment, summarize, topProducts } from "@/lib/stats";
import { saveFile } from "@/lib/save-file";
import { store } from "@/lib/store";
import { PAYMENT_LABEL, type Payment, type Sale } from "@/lib/types";

export default function Relatorios() {
  const [period, setPeriod] = useState<Period>("7d");
  // Dia escolhido no calendário ("2026-11-29"). Quando tem, vale no lugar do período.
  const [day, setDay] = useState<string | null>(null);
  const range = day ? dayRange(day) : periodRange(period);
  const [sharing, setSharing] = useState(false);
  const { data, error } = useLoad(() => {
    const r = day ? dayRange(day) : periodRange(period);
    return store.listSales(r.from, r.to);
  }, [period, day]);
  const periodName = day ? range.from.toLocaleDateString("pt-BR") : PERIOD_LABEL[period];

  return (
    <div>
      <PageHeader title="Relatórios" />
      <ErrorNote message={error} />
      <div className="flex flex-wrap items-start justify-between gap-x-3">
        <div className="flex flex-wrap gap-x-2">
          <PeriodPicker
            value={day ? null : period}
            onChange={(p) => {
              setDay(null);
              setPeriod(p);
            }}
          />
          <DayPicker value={day} onChange={setDay} />
        </div>
        {data && data.length > 0 && (
          <div className="mb-5 flex gap-2">
            <Button onClick={() => setSharing(true)}>Enviar como imagem</Button>
            <Button variant="ghost" onClick={() => exportCsv(data)}>
              CSV
            </Button>
          </div>
        )}
      </div>

      {!data ? (
        <p className="text-muted">Carregando…</p>
      ) : (
        <Report sales={data} from={range.from} days={range.days} />
      )}

      {sharing && data && (
        <ShareImageSheet
          title={`Relatório · ${periodName}`}
          make={async () => {
            const { businessName } = await store.getSettings();
            return reportImage({
              business: businessName,
              periodName,
              from: range.from,
              days: range.days,
              sales: data,
              title: day ? "Relatório do dia" : undefined,
            });
          }}
          filename={reportFilename(day ? `dia ${day}` : periodName)}
          message={`Relatório de vendas · ${periodName}`}
          onClose={() => setSharing(false)}
        />
      )}
    </div>
  );
}

function Report({ sales, from, days }: { sales: Sale[]; from: Date; days: number }) {
  const s = summarize(sales);
  const daily = byDay(sales, from, days);
  const top = topProducts(sales);
  const pay = byPayment(sales);
  const max = Math.max(...daily.map((d) => d.total), 1);
  const margin = s.revenue ? (s.profit / s.revenue) * 100 : 0;

  return (
    <div className="space-y-8">
      <div className="grid gap-2.5 rounded-box border-2 border-green bg-card p-5 sm:grid-cols-2 sm:gap-5 xl:grid-cols-4">
        <Stat label="Faturamento" value={money(s.revenue)} />
        <Stat label="Lucro estimado" value={money(s.profit)} note={s.revenue ? `Margem de ${margin.toFixed(0)}%` : undefined} />
        <Stat label="Vendas" value={String(s.count)} note={`${s.items} itens`} />
        <Stat label="Ticket médio" value={money(s.ticket)} />
      </div>

      {days > 1 && (
        <section>
          <h2 className="mb-3 font-bold">Faturamento por dia</h2>
          <div className="flex h-44 items-end gap-[3px] border-b border-ink" role="img" aria-label="Faturamento por dia">
            {daily.map((d) => (
              <div key={d.day.toISOString()} className="group relative flex h-full flex-1 flex-col justify-end">
                <div
                  className="w-full bg-green group-hover:bg-green-dark"
                  style={{ height: `${(d.total / max) * 100}%`, minHeight: d.total ? 2 : 0 }}
                />
                <div className="num pointer-events-none absolute bottom-full left-1/2 z-10 mb-1 hidden -translate-x-1/2 whitespace-nowrap rounded-box bg-ink px-2 py-1 text-xs text-paper group-hover:block">
                  {dayLabel(d.day)} · {money(d.total)}
                </div>
              </div>
            ))}
          </div>
          <div className="num mt-1 flex justify-between text-xs text-muted">
            <span>{dayLabel(daily[0].day)}</span>
            <span>{dayLabel(daily[daily.length - 1].day)}</span>
          </div>
        </section>
      )}

      <div className="grid gap-8 md:grid-cols-[1.4fr_1fr] [&>*]:min-w-0">
        <section>
          <h2 className="mb-3 font-bold">Mais vendidos</h2>
          {top.length === 0 ? (
            <Empty>Sem vendas no período.</Empty>
          ) : (
            <table className="w-full border-y border-line text-left">
              <thead className="text-[12px] uppercase tracking-wide text-muted">
                <tr className="border-b border-line">
                  <th className="py-2 font-semibold">Produto</th>
                  <th className="py-2 text-right font-semibold">Qtd.</th>
                  <th className="py-2 text-right font-semibold">Total</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {top.map((p, i) => (
                  <tr key={p.name + i}>
                    <td className="py-2.5">
                      <span className="num mr-2 text-muted">{String(i + 1).padStart(2, "0")}</span>
                      {p.name}
                    </td>
                    <td className="num py-2.5 text-right">{p.qty}</td>
                    <td className="num py-2.5 text-right font-semibold">{money(p.total)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </section>

        <section>
          <h2 className="mb-3 font-bold">Por forma de pagamento</h2>
          <ul className="space-y-3">
            {(Object.keys(PAYMENT_LABEL) as Payment[]).map((p) => {
              const pct = s.revenue ? (pay[p] / s.revenue) * 100 : 0;
              return (
                <li key={p}>
                  <div className="mb-1 flex justify-between text-sm">
                    <span className="font-medium">{PAYMENT_LABEL[p]}</span>
                    <span className="num">
                      {money(pay[p])} <span className="text-muted">· {pct.toFixed(0)}%</span>
                    </span>
                  </div>
                  <div className="h-2 bg-line">
                    <div className="h-full bg-green" style={{ width: `${pct}%` }} />
                  </div>
                </li>
              );
            })}
          </ul>
        </section>
      </div>
    </div>
  );
}

function exportCsv(sales: Sale[]) {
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
