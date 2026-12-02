"use client";

import { useCallback, useEffect, useState } from "react";
import { Logo } from "@/components/brand";
import { Button } from "@/components/ui";
import { supabase } from "@/lib/supabase";

export const CHECKOUT = {
  semestral: "https://pay.kiwify.com.br/10Kdnes",
  anual: "https://pay.kiwify.com.br/n3Nz5e0",
};

/** Abre o pagamento da Kiwify já com o e-mail da conta preenchido. */
export const withEmail = (url: string, email: string) => (email ? `${url}?email=${encodeURIComponent(email)}` : url);

type Access = "checking" | "ok" | "blocked";

/** Pergunta ao Supabase se a pessoa logada tem assinatura ativa. */
export function useAccess(enabled: boolean) {
  const [access, setAccess] = useState<Access>("checking");
  const check = useCallback(async () => {
    if (!supabase) return setAccess("ok");
    setAccess("checking");
    const { data, error } = await supabase.rpc("has_access");
    // Enquanto o controle de assinaturas não foi instalado no banco, não bloqueia ninguém.
    if (error) return setAccess(error.code === "PGRST202" ? "ok" : "blocked");
    setAccess(data ? "ok" : "blocked");
  }, []);
  useEffect(() => {
    if (enabled) queueMicrotask(check);
  }, [enabled, check]);
  return { access, check };
}

export function Paywall({ email, onRetry }: { email: string; onRetry: () => void }) {
  return (
    <div className="grid min-h-dvh place-items-center px-5 py-10">
      <div className="w-full max-w-md">
        <div className="mb-6 border-b-2 border-green pb-4">
          <Logo size="lg" />
        </div>
        <h1 className="text-2xl font-bold text-green">Falta ativar sua assinatura</h1>
        <p className="mt-2 text-muted">
          Sua conta foi criada. Para começar a usar o Anotou, escolha um plano. Na compra, use este mesmo e-mail (ele já vai preenchido):{" "}
          <b className="text-ink">{email}</b>
        </p>

        <div className="mt-6 grid gap-3">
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

        <p className="mt-6 text-sm text-muted">Já pagou? A liberação leva alguns minutos depois que o pagamento é aprovado.</p>
        <div className="mt-3 flex flex-wrap gap-2">
          <Button variant="primary" onClick={onRetry}>
            Já paguei, verificar
          </Button>
          <Button variant="ghost" onClick={() => supabase?.auth.signOut()}>
            Sair
          </Button>
        </div>
      </div>
    </div>
  );
}
