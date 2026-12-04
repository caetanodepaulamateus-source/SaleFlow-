"use client";

import { useState } from "react";
import { ShareImageSheet } from "@/components/share-image";
import { Button, ConfirmButton, ErrorNote, PageHeader } from "@/components/ui";
import { useLoad } from "@/components/use-load";
import { addDays, dayKey, fromDayKey, money, startOfDay } from "@/lib/format";
import { reportImage } from "@/lib/report-image";
import { summarize } from "@/lib/stats";
import { store } from "@/lib/store";
import { emptyTotals, PAID_METHODS, PAYMENT_LABEL, type CashClosing, type Payment, type Sale } from "@/lib/types";

/**
 * Fechar o caixa: registra o fim do dia e gera a imagem do relatório
 * completo daquele dia (faturamento, lucro, pagamentos, mais vendidos).
 */
export default function Caixa() {
  const today = dayKey();
  const { data, error, reload } = useLoad(async () => {
    const from = startOfDay();
    const [sales, closings, settings, fiado] = await Promise.all([
      store.listSales(from, addDays(from, 1)),
      store.listClosings(),
      store.getSettings(),
      store.listFiado(),
    ]);
    const paidToday = fiado.filter((f) => f.status === "concluida" && f.paidAt && new Date(f.paidAt) >= from);
    return { sales, closings, settings, paidToday };
  }, []);
  const [sharing, setSharing] = useState<string | null>(null); // dia
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  const label = new Date().toLocaleDateString("pt-BR", { weekday: "long", day: "numeric", month: "long" });

  if (!data) return <><PageHeader title="Caixa" /><ErrorNote message={error} /><p className="text-muted">Carregando…</p></>;

  const closedToday = data.closings.find((c) => c.day === today) ?? null;
  const past = data.closings.filter((c) => c.day !== today);
  const t = totalsOf(data.sales);
  const s = summarize(data.sales);

  async function close() {
    setBusy(true);
    setActionError(null);
    const c: CashClosing = {
      day: today,
      opening: 0,
      expected: t.totals.dinheiro,
      counted: t.totals.dinheiro,
      totals: t.totals,
      salesCount: t.count,
      cancelledCount: t.cancelled,
      note: "",
      closedAt: new Date().toISOString(),
    };
    try {
      await store.saveClosing(c);
      reload();
      setSharing(today);
    } catch (e) {
      setActionError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="max-w-2xl">
      <PageHeader title="Caixa" />
      <ErrorNote message={error ?? actionError} />
      <p className="-mt-2 mb-5 text-muted first-letter:uppercase">{label}</p>

      <section className="rounded-box border-2 border-green bg-card p-5">
        <div className="text-[12px] font-semibold uppercase tracking-wide text-muted">
          {closedToday
            ? `Caixa fechado às ${new Date(closedToday.closedAt).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })}`
            : "Vendido hoje"}
        </div>
        <div className="num mt-1 text-[40px] font-semibold leading-none">{money(t.total)}</div>
        <div className="mt-1 text-sm text-muted">
          {t.count} {t.count === 1 ? "venda" : "vendas"}
          {t.cancelled > 0 && ` · ${t.cancelled} cancelada${t.cancelled > 1 ? "s" : ""}`} · lucro estimado{" "}
          <span className="num">{money(s.profit)}</span>
        </div>
        <ul className="mt-4 divide-y divide-line border-t border-line">
          {(Object.keys(PAYMENT_LABEL) as Payment[]).map((k) => (
            <li key={k} className="flex justify-between py-2.5">
              <span>{PAYMENT_LABEL[k]}</span>
              <span className="num font-semibold">{money(t.totals[k])}</span>
            </li>
          ))}
        </ul>
        {data.paidToday.length > 0 && (
          <p className="mt-3 text-sm text-muted">
            Fiado recebido hoje (de vendas anteriores):{" "}
            <b className="num text-ink">{money(data.paidToday.reduce((a, f) => a + f.total, 0))}</b>
            {" · "}
            {PAID_METHODS.filter((m) => data.paidToday.some((f) => f.paidWith === m))
              .map((m) => `${PAYMENT_LABEL[m]} ${money(data.paidToday.filter((f) => f.paidWith === m).reduce((a, f) => a + f.total, 0))}`)
              .join(" · ")}
          </p>
        )}

        <div className="mt-5 flex flex-wrap gap-2">
          {closedToday ? (
            <>
              <Button onClick={() => setSharing(today)}>Ver relatório do dia</Button>
              <ConfirmButton
                confirmLabel="Toque de novo para reabrir"
                onConfirm={async () => {
                  await store.deleteClosing(today);
                  reload();
                }}
              >
                Reabrir caixa
              </ConfirmButton>
            </>
          ) : (
            <Button variant="primary" className="h-12 w-full text-base" disabled={busy} onClick={close}>
              Fechar caixa e gerar relatório
            </Button>
          )}
        </div>
        {closedToday && (
          <p className="mt-3 text-xs text-muted">Se vender mais depois de fechar, reabra o caixa e feche de novo.</p>
        )}
      </section>

      {past.length > 0 && (
        <section className="mt-10">
          <h2 className="mb-3 font-bold">Fechamentos anteriores</h2>
          <ul className="divide-y divide-line border-y border-line">
            {past.slice(0, 30).map((c) => (
              <li key={c.day}>
                <button onClick={() => setSharing(c.day)} className="flex w-full items-center justify-between gap-3 py-3 text-left hover:bg-card">
                  <div>
                    <div className="font-medium first-letter:uppercase">
                      {fromDayKey(c.day).toLocaleDateString("pt-BR", { weekday: "short", day: "2-digit", month: "2-digit" })}
                    </div>
                    <div className="text-sm text-muted">
                      {c.salesCount} {c.salesCount === 1 ? "venda" : "vendas"}
                    </div>
                  </div>
                  <div className="num font-semibold">{money(Object.values(c.totals).reduce((a, b) => a + b, 0))}</div>
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}

      {sharing && (
        <ShareImageSheet
          title="Relatório do dia"
          make={async () => {
            const from = fromDayKey(sharing);
            const sales = await store.listSales(from, addDays(from, 1));
            return reportImage({
              business: data.settings.businessName,
              periodName: "Dia",
              title: "Fechamento de caixa",
              stampWord: "CAIXA FECHADO",
              from,
              days: 1,
              sales,
            });
          }}
          filename={`fechamento-caixa-${sharing.split("-").reverse().join("-")}.png`}
          message={`Fechamento de caixa · ${sharing.split("-").reverse().join("/")}`}
          onClose={() => setSharing(null)}
        />
      )}
    </div>
  );
}

function totalsOf(sales: Sale[]) {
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
