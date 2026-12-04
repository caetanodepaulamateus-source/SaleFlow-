"use client";

import Link from "next/link";
import { useAuth } from "@/components/auth";
import { IconCash, IconFiado } from "@/components/icons";
import { useLoad } from "@/components/use-load";
import { Button, Empty, ErrorNote, Stat } from "@/components/ui";
import { addDays, dayKey, money, monthKey, monthName, startOfDay, time } from "@/lib/format";
import { goalProgress } from "@/lib/goals";
import { summarize } from "@/lib/stats";
import { store } from "@/lib/store";
import { loadSampleData } from "@/lib/store/local";
import { isOpenFiado, paymentText, type Sale } from "@/lib/types";

export default function Inicio() {
  const { user } = useAuth();
  const { data, error, reload } = useLoad(async () => {
    const today = startOfDay();
    const monthStart = new Date(today.getFullYear(), today.getMonth(), 1);
    const [sales, yesterday, products, settings, goals, monthSales, closings, fiado] = await Promise.all([
      store.listSales(today),
      store.listSales(addDays(today, -1), today),
      store.listProducts(),
      store.getSettings(),
      store.getGoals(),
      store.listSales(monthStart),
      store.listClosings(),
      store.listFiado(),
    ]);
    return { sales, yesterday, products, settings, goals, monthSales, closings, fiado: fiado.filter(isOpenFiado) };
  }, [user?.id]);

  const today = new Date().toLocaleDateString("pt-BR", { weekday: "long", day: "numeric", month: "long" });

  if (!data) return <><ErrorNote message={error} /><p className="text-muted">Carregando…</p></>;

  const s = summarize(data.sales);
  const y = summarize(data.yesterday);
  const lowStock = data.products.filter((p) => p.stock <= 3);
  const diff = y.revenue ? ((s.revenue - y.revenue) / y.revenue) * 100 : null;

  return (
    <div>
      <ErrorNote message={error} />
      <p className="text-sm text-muted first-letter:uppercase">{today}</p>
      <h1 className="mb-6 text-2xl font-extrabold tracking-tight md:text-3xl">
        {data.settings.businessName || "Seu caixa de hoje"}
      </h1>

      {store.mode === "local" && data.products.length === 0 && (
        <section className="mb-6 rounded-box border-2 border-dashed border-ink/40 p-5">
          <h2 className="text-lg font-bold">Primeira vez aqui?</h2>
          <p className="mt-1 text-muted">
            Veja como o app funciona com uma lanchonete de exemplo. Depois você apaga tudo em Ajustes e começa com os
            seus produtos.
          </p>
          <div className="mt-4 flex flex-wrap gap-2">
            <Button
              variant="primary"
              onClick={() => {
                loadSampleData();
                reload();
              }}
            >
              Ver com exemplos
            </Button>
            <Link href="/produtos">
              <Button variant="ghost">Cadastrar meus produtos</Button>
            </Link>
          </div>
        </section>
      )}

      <section className="mb-6 rounded-box bg-green p-5 text-paper">
        <div className="text-[12px] font-semibold uppercase tracking-wide text-paper/70">Vendeu hoje</div>
        <div className="num mt-1 text-[44px] font-semibold leading-none text-lime md:text-[56px]">{money(s.revenue)}</div>
        <div className="mt-2 text-sm text-paper/70">
          {diff === null
            ? "Sem vendas ontem para comparar."
            : `${diff >= 0 ? "+" : ""}${diff.toFixed(0)}% em relação a ontem (${money(y.revenue)})`}
        </div>
        <div className="mt-5 grid gap-2.5 sm:grid-cols-3 sm:gap-4">
          <Stat label="Vendas" value={String(s.count)} />
          <Stat label="Ticket médio" value={money(s.ticket)} />
          <Stat label="Lucro" value={money(s.profit)} />
        </div>
      </section>

      <GoalCard goal={data.goals[monthKey()] ?? 0} sales={data.monthSales} />

      <FiadoLink open={data.fiado} />

      <CashLink closedAt={data.closings.find((c) => c.day === dayKey())?.closedAt ?? null} hasSales={data.sales.length > 0} />

      <Link
        href="/vender"
        className="mb-8 flex h-14 items-center justify-center rounded-box bg-green text-lg font-bold text-lime hover:bg-green-dark md:hidden"
      >
        Registrar venda
      </Link>

      <div className="grid gap-8 md:grid-cols-[1.4fr_1fr] [&>*]:min-w-0">
        <section>
          <h2 className="mb-3 flex items-baseline justify-between font-bold">
            Últimas vendas de hoje
            <Link href="/vendas" className="text-sm font-medium text-muted underline underline-offset-4">
              ver todas
            </Link>
          </h2>
          {data.sales.length === 0 ? (
            <Empty>Nenhuma venda hoje ainda.</Empty>
          ) : (
            <ul className="divide-y divide-line border-y border-line">
              {data.sales.slice(0, 8).map((sale) => (
                <li key={sale.id} className="flex items-center justify-between gap-3 py-3">
                  <div className="min-w-0">
                    <div className="truncate font-medium">
                      {sale.items.map((i) => `${i.quantity}× ${i.productName}`).join(", ")}
                    </div>
                    <div className="text-sm text-muted">
                      <span className="num">{time(sale.createdAt)}</span> · {paymentText(sale)}
                      {sale.customerName && ` · ${sale.customerName}`}
                    </div>
                  </div>
                  <div className={`num shrink-0 font-semibold ${sale.status === "cancelada" ? "text-muted line-through" : ""}`}>
                    {money(sale.total)}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section>
          <h2 className="mb-3 font-bold">Estoque baixo</h2>
          {lowStock.length === 0 ? (
            <Empty>{data.products.length ? "Tudo certo com o estoque." : "Cadastre seus produtos para acompanhar o estoque."}</Empty>
          ) : (
            <ul className="divide-y divide-line border-y border-line">
              {lowStock.map((p) => (
                <li key={p.id} className="flex justify-between py-2.5">
                  <span>{p.name}</span>
                  <span className={`num font-semibold ${p.stock <= 0 ? "text-brick" : "text-amber"}`}>
                    {p.stock} un.
                  </span>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
}

function GoalCard({ goal, sales }: { goal: number; sales: Sale[] }) {
  const key = monthKey();
  const month = monthName(key, false).toLowerCase();
  if (!goal) {
    return (
      <Link
        href="/metas"
        className="mb-6 flex items-center justify-between rounded-box border border-dashed border-ink/40 px-5 py-4 hover:border-ink"
      >
        <span>
          <b>Defina sua meta de {month}</b>
          <span className="block text-sm text-muted">Acompanhe quanto falta para chegar lá.</span>
        </span>
        <span className="text-xl">›</span>
      </Link>
    );
  }
  const p = goalProgress(key, goal, sales);
  const hit = p.sold >= goal;
  return (
    <Link href="/metas" className="mb-6 block rounded-box border border-line bg-card px-5 py-4 hover:border-ink">
      <div className="flex items-baseline justify-between gap-3">
        <span className="text-[12px] font-semibold uppercase tracking-wide text-muted">Meta de {month}</span>
        <span className={`num text-xl font-semibold ${hit ? "text-leaf" : ""}`}>{p.pct.toFixed(0)}%</span>
      </div>
      <div className="relative mt-2 h-2.5 bg-line">
        <div className={`h-full ${hit ? "bg-leaf" : "bg-green"}`} style={{ width: `${Math.min(p.pct, 100)}%` }} />
        {!hit && <div className="absolute -top-1 h-[18px] w-0.5 bg-ink" style={{ left: `${(p.elapsed / p.daysInMonth) * 100}%` }} />}
      </div>
      <div className="mt-2 text-sm text-muted">
        {hit ? (
          <span className="font-semibold text-leaf">Meta batida! {money(p.sold)} de {money(goal)}.</span>
        ) : (
          <>
            Faltam <b className="num text-ink">{money(p.remaining)}</b> · <span className="num">{money(p.perDay)}</span> por dia
            {p.pace >= 0 ? " · no ritmo" : " · abaixo do ritmo"}
          </>
        )}
      </div>
    </Link>
  );
}

function CashLink({ closedAt, hasSales }: { closedAt: string | null; hasSales: boolean }) {
  if (!closedAt && !hasSales) return null;
  return (
    <Link
      href="/caixa"
      className="mb-6 flex items-center justify-between rounded-box border border-line bg-card px-5 py-3.5 hover:border-ink"
    >
      <span className="flex items-center gap-3">
        <IconCash className="h-5 w-5" />
        {closedAt ? (
          <span>
            Caixa fechado às{" "}
            <span className="num">{new Date(closedAt).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })}</span>
          </span>
        ) : (
          <b>Fechar o caixa de hoje</b>
        )}
      </span>
      <span className="text-xl">›</span>
    </Link>
  );
}

function FiadoLink({ open }: { open: Sale[] }) {
  if (open.length === 0) return null;
  const today = dayKey();
  const late = open.filter((s) => s.dueDate && s.dueDate < today);
  const total = open.reduce((a, s) => a + s.total, 0);
  return (
    <Link
      href="/fiado"
      className="mb-6 flex items-center justify-between rounded-box border border-line bg-card px-5 py-3.5 hover:border-ink"
    >
      <span className="flex items-center gap-3">
        <IconFiado className="h-5 w-5" />
        <span>
          <b>
            Fiado a receber: <span className="num">{money(total)}</span>
          </b>
          {late.length > 0 && (
            <span className="block text-sm font-semibold text-brick">
              {late.length} {late.length === 1 ? "conta vencida" : "contas vencidas"}
            </span>
          )}
        </span>
      </span>
      <span className="text-xl">›</span>
    </Link>
  );
}
