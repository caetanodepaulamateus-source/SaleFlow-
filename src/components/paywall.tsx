"use client";

import { useCallback, useEffect, useState } from "react";
import { Logo } from "@/components/brand";
import { Button, Sheet } from "@/components/ui";
import { exportCsv } from "@/lib/export-sales";
import { money } from "@/lib/format";
import { summarize } from "@/lib/stats";
import { store } from "@/lib/store";
import { supabase } from "@/lib/supabase";
import type { Sale } from "@/lib/types";

export const CHECKOUT = {
  semestral: "https://pay.kiwify.com.br/10Kdnes",
  anual: "https://pay.kiwify.com.br/n3Nz5e0",
};

/** Abre o pagamento da Kiwify já com o e-mail da conta preenchido. */
export const withEmail = (url: string, email: string) => (email ? `${url}?email=${encodeURIComponent(email)}` : url);

type Access = "checking" | "ok" | "blocked";

/** Teste grátis: até quando vai e se já acabou. `null` = a pessoa não está em teste. */
export type Trial = { endsAt: Date; daysLeft: number; ended: boolean } | null;

export const daysUntil = (end: Date) => Math.max(0, Math.ceil((end.getTime() - Date.now()) / 864e5));

/** Pergunta ao Supabase se a pessoa logada tem assinatura ativa (ou teste dentro do prazo). */
export function useAccess(enabled: boolean) {
  const [access, setAccess] = useState<Access>("checking");
  const [trial, setTrial] = useState<Trial>(null);
  const check = useCallback(async () => {
    if (!supabase) return setAccess("ok");
    setAccess("checking");
    const [{ data, error }, sub] = await Promise.all([
      supabase.rpc("has_access"),
      supabase.from("subscriptions").select("status, current_period_end").maybeSingle(),
    ]);
    const row = sub.data as { status: string; current_period_end: string | null } | null;
    if (row?.status === "teste" && row.current_period_end) {
      const endsAt = new Date(row.current_period_end);
      setTrial({ endsAt, daysLeft: daysUntil(endsAt), ended: endsAt.getTime() <= Date.now() });
    } else setTrial(null);
    // Enquanto o controle de assinaturas não foi instalado no banco, não bloqueia ninguém.
    if (error) return setAccess(error.code === "PGRST202" ? "ok" : "blocked");
    setAccess(data ? "ok" : "blocked");
  }, []);
  useEffect(() => {
    if (enabled) queueMicrotask(check);
  }, [enabled, check]);
  return { access, trial, check };
}

/** Os dois planos, com o e-mail da conta já preenchido no pagamento. */
export function Plans({ email }: { email: string }) {
  return (
    <div className="grid gap-3">
      <a
        href={withEmail(CHECKOUT.anual, email)}
        target="_blank"
        rel="noreferrer"
        className="relative block rounded-box border-2 border-green bg-card p-4 hover:bg-white"
      >
        <span className="stamp absolute -top-3 right-3 bg-lime px-2 py-0.5 text-[11px] font-bold tracking-widest text-green">
          MAIS ESCOLHIDO
        </span>
        <div className="stamp text-sm font-bold tracking-widest text-green">ANUAL</div>
        <div className="num mt-1 text-2xl font-semibold text-green">R$ 478,80</div>
        <div className="text-sm text-muted">à vista no Pix ou em até 12x no cartão</div>
      </a>
      <a
        href={withEmail(CHECKOUT.semestral, email)}
        target="_blank"
        rel="noreferrer"
        className="block rounded-box border border-line bg-card p-4 hover:border-green"
      >
        <div className="stamp text-sm font-bold tracking-widest text-green">SEMESTRAL</div>
        <div className="num mt-1 text-2xl font-semibold text-green">R$ 299,40</div>
        <div className="text-sm text-muted">à vista no Pix ou em até 6x no cartão</div>
      </a>
    </div>
  );
}

/** Todas as vendas da pessoa (o banco deixa ler mesmo com o teste acabado). */
function useAllSales() {
  const [sales, setSales] = useState<Sale[] | null>(null);
  useEffect(() => {
    store.listSales().then(setSales, () => setSales([]));
  }, []);
  return sales;
}

/** Resumo com os números da pessoa, iguais aos dos Relatórios (só vendas concluídas; lucro = total - custo). */
function TrialSummary({ sales }: { sales: Sale[] }) {
  const s = summarize(sales);
  if (!s.count) return null;
  return (
    <div className="rounded-box border border-line bg-card p-4">
      <div className="text-[12px] font-semibold uppercase tracking-wide text-muted">O que você anotou no Anotou</div>
      <dl className="mt-2 divide-y divide-line">
        {[
          ["Vendas anotadas", String(s.count)],
          ["Faturamento", money(s.revenue)],
          ["Lucro", money(s.profit)],
        ].map(([k, v]) => (
          <div key={k} className="flex items-baseline justify-between gap-3 py-1.5">
            <dt className="text-sm text-muted">{k}</dt>
            <dd className="num text-lg font-semibold text-green">{v}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}

export function Paywall({ email, trial, onRetry }: { email: string; trial: Trial; onRetry: () => void }) {
  const sales = useAllSales();
  const ended = !!trial?.ended;
  return (
    <div className="grid min-h-dvh place-items-center px-5 py-10">
      <div className="w-full max-w-md">
        <div className="mb-6 border-b-2 border-green pb-4">
          <Logo size="lg" />
        </div>
        {ended ? (
          <>
            <h1 className="text-2xl font-bold text-green">Seu teste grátis acabou</h1>
            <p className="mt-2 text-muted">
              Seus dados ficam guardados. Assinou, volta tudo como estava: vendas, produtos, clientes e metas. Na compra, use este mesmo e-mail:{" "}
              <b className="text-ink">{email}</b>
            </p>
          </>
        ) : (
          <>
            <h1 className="text-2xl font-bold text-green">Falta ativar sua assinatura</h1>
            <p className="mt-2 text-muted">
              Sua conta foi criada. Para começar a usar o Anotou, escolha um plano. Na compra, use este mesmo e-mail (ele já vai preenchido):{" "}
              <b className="text-ink">{email}</b>
            </p>
          </>
        )}

        {sales && sales.length > 0 && (
          <div className="mt-5">
            <TrialSummary sales={sales} />
          </div>
        )}

        <div className="mt-6">
          <Plans email={email} />
        </div>

        <p className="mt-6 text-sm text-muted">Já pagou? A liberação leva alguns minutos depois que o pagamento é aprovado.</p>
        <div className="mt-3 flex flex-wrap gap-2">
          <Button variant="primary" onClick={onRetry}>
            Já paguei, verificar
          </Button>
          {sales && sales.length > 0 && (
            <Button variant="ghost" onClick={() => exportCsv(sales)}>
              Baixar minhas vendas (planilha)
            </Button>
          )}
          <Button variant="ghost" onClick={() => supabase?.auth.signOut()}>
            Sair
          </Button>
        </div>
      </div>
    </div>
  );
}

const PROMPT_KEY = "anotou-aviso-teste";

/**
 * Faixa no topo durante o teste grátis: discreta nas primeiras semanas,
 * em destaque na última. Nos dias 7, 3 e 1 antes do fim, abre uma janela uma vez por dia.
 */
export function TrialBanner({ trial, email }: { trial: NonNullable<Trial>; email: string }) {
  const [open, setOpen] = useState(false);
  const last = trial.daysLeft <= 7;
  const d = trial.daysLeft;
  const label = d <= 1 ? "Seu teste grátis acaba hoje" : `Seu teste grátis: faltam ${d} dias`;

  useEffect(() => {
    if (!(d === 7 || d === 3 || d <= 1)) return;
    const today = new Date().toDateString();
    try {
      if (localStorage.getItem(PROMPT_KEY) === today) return;
      localStorage.setItem(PROMPT_KEY, today);
    } catch {
      /* sem armazenamento: mostra mesmo assim */
    }
    queueMicrotask(() => setOpen(true));
  }, [d]);

  return (
    <>
      <div
        className={`flex items-center justify-between gap-3 px-4 py-2 text-[13.5px] md:px-8 ${
          last ? "bg-lime font-semibold text-green" : "border-b border-line bg-card text-muted"
        }`}
      >
        <span>
          {label}
          {last && <span className="hidden font-normal sm:inline"> · suas vendas ficam guardadas quando você assina</span>}
        </span>
        <button
          type="button"
          onClick={() => setOpen(true)}
          className={`shrink-0 rounded-full px-3 py-1 text-[13px] font-bold ${last ? "bg-green text-lime" : "border border-green text-green"}`}
        >
          Assinar
        </button>
      </div>
      {open && <TrialSheet email={email} trial={trial} onClose={() => setOpen(false)} />}
    </>
  );
}

function TrialSheet({ email, trial, onClose }: { email: string; trial: NonNullable<Trial>; onClose: () => void }) {
  const sales = useAllSales();
  const end = trial.endsAt.toLocaleDateString("pt-BR");
  return (
    <Sheet title={trial.daysLeft <= 1 ? "Seu teste acaba hoje" : `Faltam ${trial.daysLeft} dias do seu teste`} onClose={onClose}>
      <p className="mb-4 text-sm text-muted">
        Seu teste grátis vai até {end}. Assinando, nada muda: suas vendas, produtos e metas continuam aqui.
      </p>
      {sales && sales.length > 0 && (
        <div className="mb-4">
          <TrialSummary sales={sales} />
        </div>
      )}
      <Plans email={email} />
    </Sheet>
  );
}
