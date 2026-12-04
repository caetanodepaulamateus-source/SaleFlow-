"use client";

import { useState } from "react";
import { Button, ErrorNote, Field, Input, PageHeader, Stat } from "@/components/ui";
import { useLoad } from "@/components/use-load";
import { money, moneyInput, monthKey, monthName, parseMoney, shiftMonth } from "@/lib/format";
import { goalProgress, type GoalProgress } from "@/lib/goals";
import { store } from "@/lib/store";
import type { Sale } from "@/lib/types";

const HISTORY = 6;

export default function Metas() {
  const [month, setMonth] = useState(monthKey());
  const [editing, setEditing] = useState(false);
  const { data, error, reload } = useLoad(async () => {
    const [y, m] = month.split("-").map(Number);
    const from = new Date(y, m - HISTORY, 1); // 6 meses até o mês escolhido
    const to = new Date(y, m, 1);
    const [goals, sales] = await Promise.all([store.getGoals(), store.listSales(from, to)]);
    return { goals, sales };
  }, [month]);

  const isFuture = month > monthKey();

  return (
    <div>
      <PageHeader title="Metas" />
      <ErrorNote message={error} />

      <div className="mb-5 flex flex-wrap items-center gap-2">
        <button
          className="grid h-10 w-10 place-items-center rounded-box border border-line bg-card text-lg hover:border-ink"
          onClick={() => (setMonth(shiftMonth(month, -1)), setEditing(false))}
          aria-label="Mês anterior"
        >
          ‹
        </button>
        <div className="min-w-40 text-center text-lg font-bold">{monthName(month)}</div>
        <button
          className="grid h-10 w-10 place-items-center rounded-box border border-line bg-card text-lg hover:border-ink"
          onClick={() => (setMonth(shiftMonth(month, 1)), setEditing(false))}
          aria-label="Próximo mês"
        >
          ›
        </button>
        {month !== monthKey() && (
          <button className="ml-1 whitespace-nowrap text-sm text-muted underline underline-offset-4" onClick={() => setMonth(monthKey())}>
            voltar para este mês
          </button>
        )}
      </div>

      {!data ? (
        <p className="text-muted">Carregando…</p>
      ) : editing || !data.goals[month] ? (
        <GoalForm
          month={month}
          current={data.goals[month] ?? 0}
          lastMonthSold={sumMonth(data.sales, shiftMonth(month, -1))}
          canCancel={!!data.goals[month]}
          onDone={() => {
            setEditing(false);
            reload();
          }}
        />
      ) : (
        <GoalBoard
          month={month}
          goal={data.goals[month]}
          p={goalProgress(month, data.goals[month], data.sales)}
          onEdit={() => setEditing(true)}
        />
      )}

      {data && !isFuture && (
        <History goals={data.goals} sales={data.sales} month={month} onPick={setMonth} />
      )}
    </div>
  );
}

const sumMonth = (sales: Sale[], key: string) =>
  sales
    .filter((s) => s.status === "concluida" && monthKey(new Date(s.createdAt)) === key)
    .reduce((t, s) => t + s.total, 0);

function GoalForm({
  month,
  current,
  lastMonthSold,
  canCancel,
  onDone,
}: {
  month: string;
  current: number;
  lastMonthSold: number;
  canCancel: boolean;
  onDone: () => void;
}) {
  const [text, setText] = useState(moneyInput(current));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const suggestions = lastMonthSold > 0 ? [1, 1.1, 1.2].map((f) => Math.ceil((lastMonthSold * f) / 50) * 50) : [];

  async function save(amount: number) {
    setBusy(true);
    setError(null);
    try {
      await store.saveGoal(month, amount);
      onDone();
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  }

  return (
    <section className="max-w-lg rounded-box border-2 border-green bg-card p-5">
      <h2 className="text-lg font-bold">Quanto você quer vender em {monthName(month, false).toLowerCase()}?</h2>
      <p className="mt-1 text-sm text-muted">
        {lastMonthSold > 0
          ? `No mês anterior você vendeu ${money(lastMonthSold)}.`
          : "Escolha um valor de faturamento para o mês. Dá para mudar depois."}
      </p>
      <ErrorNote message={error} />
      <form
        className="mt-4 space-y-3"
        onSubmit={(e) => {
          e.preventDefault();
          const v = parseMoney(text);
          if (v > 0) save(v);
        }}
      >
        <Field label="Meta do mês (R$)">
          <Input inputMode="decimal" placeholder="Ex.: 5.000,00" autoFocus value={text} onChange={(e) => setText(e.target.value)} />
        </Field>
        {suggestions.length > 0 && (
          <div className="flex flex-wrap gap-2">
            {suggestions.map((v, i) => (
              <button
                key={v}
                type="button"
                onClick={() => setText(moneyInput(v))}
                className="rounded-box border border-line bg-paper px-3 py-1.5 text-sm hover:border-ink"
              >
                <span className="num font-semibold">{money(v)}</span>
                <span className="ml-1 text-muted">{["igual", "+10%", "+20%"][i]}</span>
              </button>
            ))}
          </div>
        )}
        <div className="flex flex-wrap gap-2 pt-1">
          <Button variant="primary" disabled={busy || parseMoney(text) <= 0}>
            Salvar meta
          </Button>
          {canCancel && (
            <>
              <Button type="button" variant="ghost" onClick={onDone}>
                Voltar
              </Button>
              <Button type="button" variant="danger" disabled={busy} onClick={() => save(0)}>
                Remover meta
              </Button>
            </>
          )}
        </div>
      </form>
    </section>
  );
}

function GoalBoard({ month, goal, p, onEdit }: { month: string; goal: number; p: GoalProgress; onEdit: () => void }) {
  const hit = p.sold >= goal;
  const fill = Math.min(p.pct, 100);
  // Mesmo tamanho de letra nos 4 números, pelo maior deles (ex.: R$ 1.000.000,00).
  const fit = Math.max(...[p.remaining, p.perDay, p.forecast, p.elapsed ? p.sold / p.elapsed : 0].map((v) => money(v).length));
  const marker = p.status === "atual" ? (p.elapsed / p.daysInMonth) * 100 : null;

  let headline: string;
  if (hit) headline = p.status === "atual" ? "Meta batida! Tudo o que vier agora é extra." : "Meta batida.";
  else if (p.status === "passado") headline = `Faltaram ${money(p.remaining)} para a meta.`;
  else if (p.status === "futuro") headline = "Este mês ainda não começou.";
  else if (p.pace >= 0) headline = `Você está ${money(p.pace)} à frente do ritmo da meta.`;
  else headline = `Você está ${money(-p.pace)} atrás do ritmo da meta.`;

  return (
    <div className="space-y-6">
      <section className="rounded-box border-2 border-green bg-card p-5">
        <div className="flex items-start justify-between gap-3">
          <div className="text-[12px] font-semibold uppercase tracking-wide text-muted">
            Meta de {monthName(month, false).toLowerCase()}
          </div>
          <button onClick={onEdit} className="text-sm text-muted underline underline-offset-4 hover:text-ink">
            mudar meta
          </button>
        </div>

        <div className="mt-1 flex flex-wrap items-baseline gap-x-3 gap-y-1">
          <span className={`num text-[44px] font-semibold leading-none md:text-[56px] ${hit ? "text-leaf" : ""}`}>
            {p.pct.toFixed(0)}%
          </span>
          <span className="num text-muted">
            <b className="text-ink">{money(p.sold)}</b> de {money(goal)}
          </span>
        </div>

        <div className="relative mt-4 h-4 bg-line">
          <div className={`h-full ${hit ? "bg-leaf" : "bg-green"}`} style={{ width: `${fill}%` }} />
          {marker !== null && !hit && (
            <div className="absolute -top-1.5 h-7 w-0.5 bg-ink" style={{ left: `${marker}%` }} title="Onde você deveria estar hoje" />
          )}
        </div>
        {marker !== null && !hit && (
          <div className="mt-1.5 flex items-center gap-1.5 text-xs text-muted">
            <span className="inline-block h-3 w-0.5 bg-ink" /> onde você deveria estar hoje ({money(p.expectedToday)})
          </div>
        )}

        <p className={`mt-4 font-semibold ${hit ? "text-leaf" : p.status === "atual" && p.pace < 0 ? "text-brick" : ""}`}>{headline}</p>

        {p.status === "atual" && !hit && (
          <div className="mt-5 grid gap-2.5 border-t border-line pt-5 sm:grid-cols-2 sm:gap-5 xl:grid-cols-4">
            <Stat fit={fit} label="Falta" value={money(p.remaining)} />
            <Stat fit={fit} label="Por dia" value={money(p.perDay)} note={`${p.daysLeft} ${p.daysLeft === 1 ? "dia restante" : "dias restantes"}`} />
            {p.sold > 0 ? (
              <>
                <Stat fit={fit} label="Previsão do mês" value={money(p.forecast)} note="no ritmo atual" />
                <Stat fit={fit} label="Média por dia" value={money(p.sold / p.elapsed)} note={`em ${p.elapsed} ${p.elapsed === 1 ? "dia" : "dias"}`} />
              </>
            ) : (
              <>
                {/* Sem venda no mês ainda: R$ 0,00 aqui parecia erro. */}
                <Stat fit={fit} label="Previsão do mês" value="—" note="aparece com a 1ª venda" />
                <Stat fit={fit} label="Média por dia" value="—" note="nenhuma venda no mês" />
              </>
            )}
          </div>
        )}
      </section>

      {p.status !== "futuro" && <PaceChart goal={goal} p={p} />}
    </div>
  );
}

/** Linha do acumulado do mês contra a linha do ritmo ideal da meta. */
function PaceChart({ goal, p }: { goal: number; p: GoalProgress }) {
  const n = p.daysInMonth;
  const shown = p.cumulative.slice(0, p.elapsed);
  const top = Math.max(goal, ...shown, 1) * 1.08;
  const x = (i: number) => (i / (n - 1)) * 100;
  const y = (v: number) => 100 - (v / top) * 100;
  const line = shown.map((v, i) => `${i ? "L" : "M"}${x(i)},${y(v)}`).join(" ");
  const area = shown.length ? `${line} L${x(shown.length - 1)},100 L0,100 Z` : "";
  const goalY = y(goal);

  return (
    <section>
      <h2 className="mb-1 font-bold">Acumulado do mês</h2>
      <div className="mb-3 flex flex-wrap gap-4 text-xs text-muted">
        <span className="flex items-center gap-1.5"><span className="inline-block h-0.5 w-5 bg-green" /> vendido</span>
        <span className="flex items-center gap-1.5"><span className="inline-block w-5 border-t-2 border-dashed border-ink/50" /> ritmo da meta</span>
      </div>
      <div className="relative h-56 border-b border-l border-ink">
        <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="absolute inset-0 h-full w-full overflow-visible">
          <line x1="0" y1={goalY} x2="100" y2={goalY} stroke="#2a2a26" strokeOpacity=".15" vectorEffect="non-scaling-stroke" />
          <line x1="0" y1="100" x2="100" y2={goalY} stroke="#2a2a26" strokeOpacity=".5" strokeDasharray="5 4" strokeWidth="1.5" vectorEffect="non-scaling-stroke" />
          {area && <path d={area} fill="#17402f" fillOpacity=".1" />}
          {line && <path d={line} fill="none" stroke="#17402f" strokeWidth="2.5" vectorEffect="non-scaling-stroke" strokeLinejoin="round" />}
        </svg>
        <div className="num absolute right-1 -translate-y-full pb-0.5 text-xs text-muted" style={{ top: `${goalY}%` }}>
          meta {money(goal)}
        </div>
      </div>
      <div className="num mt-1 flex justify-between text-xs text-muted">
        <span>dia 1</span>
        <span>dia {n}</span>
      </div>
    </section>
  );
}

function History({
  goals,
  sales,
  month,
  onPick,
}: {
  goals: Record<string, number>;
  sales: Sale[];
  month: string;
  onPick: (m: string) => void;
}) {
  const months = Array.from({ length: HISTORY }, (_, i) => shiftMonth(month, -i));
  const rows = months.map((m) => ({ m, goal: goals[m] ?? 0, sold: sumMonth(sales, m) })).filter((r) => r.goal || r.sold);
  if (rows.length < 2) return null;

  return (
    <section className="mt-10">
      <h2 className="mb-3 font-bold">Últimos meses</h2>
      <ul className="divide-y divide-line border-y border-line">
        {rows.map((r) => {
          const pct = r.goal ? (r.sold / r.goal) * 100 : 0;
          return (
            <li key={r.m}>
              <button onClick={() => onPick(r.m)} className="w-full py-3 text-left hover:bg-card">
                <div className="flex items-baseline justify-between gap-3">
                  <span className="shrink-0 font-medium">{monthName(r.m)}</span>
                  <span className="num text-right text-sm">
                    <b>{money(r.sold)}</b>
                    {r.goal > 0 && <span className="text-muted"> / {money(r.goal)}</span>}
                  </span>
                </div>
                {r.goal > 0 ? (
                  <div className="mt-1.5 flex items-center gap-3">
                    <div className="h-1.5 flex-1 bg-line">
                      <div className={`h-full ${pct >= 100 ? "bg-leaf" : "bg-green"}`} style={{ width: `${Math.min(pct, 100)}%` }} />
                    </div>
                    <span className={`num w-12 text-right text-xs font-semibold ${pct >= 100 ? "text-leaf" : "text-muted"}`}>
                      {pct.toFixed(0)}%
                    </span>
                  </div>
                ) : (
                  <div className="mt-0.5 text-xs text-muted">Sem meta definida</div>
                )}
              </button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
