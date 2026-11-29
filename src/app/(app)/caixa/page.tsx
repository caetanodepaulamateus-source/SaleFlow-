"use client";

import { useState } from "react";
import { ShareImageSheet } from "@/components/share-image";
import { Button, ConfirmButton, ErrorNote, Field, Input, inputClass, PageHeader } from "@/components/ui";
import { useLoad } from "@/components/use-load";
import { closingDiff, closingFilename, closingImage } from "@/lib/closing-image";
import { addDays, dayKey, fromDayKey, money, moneyInput, parseMoney, startOfDay } from "@/lib/format";
import { store } from "@/lib/store";
import { PAYMENT_LABEL, type CashClosing, type Payment, type Sale } from "@/lib/types";

const TONE = {
  ok: "border-leaf bg-leaf/10 text-leaf",
  over: "border-amber bg-amber/10 text-amber",
  short: "border-brick bg-brick/10 text-brick",
};

export default function Caixa() {
  const today = dayKey();
  const { data, error, reload } = useLoad(async () => {
    const from = startOfDay();
    const [sales, closings, settings] = await Promise.all([
      store.listSales(from, addDays(from, 1)),
      store.listClosings(),
      store.getSettings(),
    ]);
    return { sales, closings, settings };
  }, []);
  const [sharing, setSharing] = useState<CashClosing | null>(null);

  const label = new Date().toLocaleDateString("pt-BR", { weekday: "long", day: "numeric", month: "long" });

  if (!data) return <><PageHeader title="Caixa" /><ErrorNote message={error} /><p className="text-muted">Carregando…</p></>;

  const closedToday = data.closings.find((c) => c.day === today) ?? null;
  const past = data.closings.filter((c) => c.day !== today);

  return (
    <div className="max-w-2xl">
      <PageHeader title="Caixa" />
      <ErrorNote message={error} />
      <p className="-mt-2 mb-5 text-muted first-letter:uppercase">{label}</p>

      {closedToday ? (
        <ClosedCard
          c={closedToday}
          onShare={() => setSharing(closedToday)}
          onReopen={async () => {
            await store.deleteClosing(today);
            reload();
          }}
        />
      ) : (
        <CloseForm
          sales={data.sales}
          lastOpening={data.closings[0]?.opening ?? 0}
          onClosed={(c) => {
            reload();
            setSharing(c);
          }}
        />
      )}

      {past.length > 0 && (
        <section className="mt-10">
          <h2 className="mb-3 font-bold">Fechamentos anteriores</h2>
          <ul className="divide-y divide-line border-y border-line">
            {past.slice(0, 30).map((c) => {
              const d = closingDiff(c);
              const total = Object.values(c.totals).reduce((a, b) => a + b, 0);
              return (
                <li key={c.day}>
                  <button onClick={() => setSharing(c)} className="flex w-full items-center justify-between gap-3 py-3 text-left hover:bg-card">
                    <div>
                      <div className="font-medium first-letter:uppercase">
                        {fromDayKey(c.day).toLocaleDateString("pt-BR", { weekday: "short", day: "2-digit", month: "2-digit" })}
                      </div>
                      <div className={`text-sm ${d.tone === "ok" ? "text-leaf" : d.tone === "over" ? "text-amber" : "text-brick"}`}>{d.label}</div>
                    </div>
                    <div className="num font-semibold">{money(total)}</div>
                  </button>
                </li>
              );
            })}
          </ul>
        </section>
      )}

      {sharing && (
        <ShareImageSheet
          title="Fechamento de caixa"
          make={() => closingImage(sharing, data.settings.businessName)}
          filename={closingFilename(sharing)}
          message={`Fechamento de caixa · ${sharing.day.split("-").reverse().join("/")}`}
          onClose={() => setSharing(null)}
        />
      )}
    </div>
  );
}

function totalsOf(sales: Sale[]) {
  const totals: Record<Payment, number> = { dinheiro: 0, pix: 0, debito: 0, credito: 0 };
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

function CloseForm({ sales, lastOpening, onClosed }: { sales: Sale[]; lastOpening: number; onClosed: (c: CashClosing) => void }) {
  const t = totalsOf(sales);
  const [openingText, setOpeningText] = useState(moneyInput(lastOpening));
  const [countedText, setCountedText] = useState("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const opening = parseMoney(openingText);
  const expected = Math.round((opening + t.totals.dinheiro) * 100) / 100;
  const counted = parseMoney(countedText);
  const typed = countedText.trim() !== "";
  const d = closingDiff({ counted, expected });

  async function close() {
    setBusy(true);
    setError(null);
    const c: CashClosing = {
      day: dayKey(),
      opening,
      expected,
      counted,
      totals: t.totals,
      salesCount: t.count,
      cancelledCount: t.cancelled,
      note: note.trim(),
      closedAt: new Date().toISOString(),
    };
    try {
      await store.saveClosing(c);
      onClosed(c);
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  }

  return (
    <div className="space-y-6">
      <ErrorNote message={error} />
      <section className="rounded-box border border-ink bg-card p-5">
        <div className="text-[12px] font-semibold uppercase tracking-wide text-muted">Vendido hoje</div>
        <div className="num mt-1 text-[40px] font-semibold leading-none">{money(t.total)}</div>
        <div className="mt-1 text-sm text-muted">
          {t.count} {t.count === 1 ? "venda" : "vendas"}
          {t.cancelled > 0 && ` · ${t.cancelled} cancelada${t.cancelled > 1 ? "s" : ""}`}
        </div>
        <ul className="mt-4 divide-y divide-line border-t border-line">
          {(Object.keys(PAYMENT_LABEL) as Payment[]).map((k) => (
            <li key={k} className="flex justify-between py-2.5">
              <span>{PAYMENT_LABEL[k]}</span>
              <span className="num font-semibold">{money(t.totals[k])}</span>
            </li>
          ))}
        </ul>
      </section>

      <section className="rounded-box border border-ink bg-card p-5">
        <h2 className="text-lg font-bold">Dinheiro na gaveta</h2>
        <p className="mb-4 text-sm text-muted">Conte as notas e moedas e veja se bate.</p>

        <Field label="Troco no início do dia (R$)" hint="O dinheiro que já estava na gaveta antes da primeira venda.">
          <Input inputMode="decimal" placeholder="0,00" value={openingText} onChange={(e) => setOpeningText(e.target.value)} />
        </Field>

        <div className="my-4 space-y-1.5 border-y border-line py-3">
          <div className="flex justify-between text-muted">
            <span>Troco do início</span>
            <span className="num">{money(opening)}</span>
          </div>
          <div className="flex justify-between text-muted">
            <span>+ Vendas em dinheiro</span>
            <span className="num">{money(t.totals.dinheiro)}</span>
          </div>
          <div className="flex items-baseline justify-between pt-1">
            <span className="font-semibold">Deveria ter</span>
            <span className="num text-2xl font-semibold">{money(expected)}</span>
          </div>
        </div>

        <Field label="Quanto você contou? (R$)">
          <Input inputMode="decimal" placeholder="0,00" value={countedText} onChange={(e) => setCountedText(e.target.value)} />
        </Field>

        {typed && (
          <div className={`mt-3 rounded-box border px-4 py-3 text-center text-lg font-bold ${TONE[d.tone]}`}>{d.label}</div>
        )}

        <div className="mt-4">
          <Field label="Observação (opcional)">
            <textarea
              className={`${inputClass} h-16 py-2`}
              placeholder="Ex.: tirei R$ 50 para pagar o motoboy"
              value={note}
              onChange={(e) => setNote(e.target.value)}
            />
          </Field>
        </div>
      </section>

      <Button variant="primary" className="h-12 w-full text-base" disabled={busy || !typed} onClick={close}>
        {typed ? "Fechar caixa" : "Digite quanto você contou para fechar"}
      </Button>
    </div>
  );
}

function ClosedCard({ c, onShare, onReopen }: { c: CashClosing; onShare: () => void; onReopen: () => void }) {
  const d = closingDiff(c);
  const total = Object.values(c.totals).reduce((a, b) => a + b, 0);
  const at = new Date(c.closedAt).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
  return (
    <section className="rounded-box border border-ink bg-card p-5">
      <div className="text-[12px] font-semibold uppercase tracking-wide text-muted">Caixa fechado às {at}</div>
      <div className="num mt-1 text-[40px] font-semibold leading-none">{money(total)}</div>
      <div className="mt-1 text-sm text-muted">
        {c.salesCount} {c.salesCount === 1 ? "venda" : "vendas"} · na gaveta <span className="num">{money(c.counted)}</span> de{" "}
        <span className="num">{money(c.expected)}</span>
      </div>
      <div className={`mt-4 rounded-box border px-4 py-3 text-center text-lg font-bold ${TONE[d.tone]}`}>{d.label}</div>
      {c.note && <p className="mt-3 text-sm text-muted">Obs.: {c.note}</p>}
      <div className="mt-5 flex flex-wrap gap-2">
        <Button onClick={onShare}>Enviar resumo como imagem</Button>
        <ConfirmButton confirmLabel="Toque de novo para reabrir" onConfirm={onReopen}>
          Reabrir caixa
        </ConfirmButton>
      </div>
      <p className="mt-3 text-xs text-muted">Se vender mais depois de fechar, reabra o caixa e feche de novo.</p>
    </section>
  );
}
