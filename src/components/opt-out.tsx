"use client";

import { useEffect, useState } from "react";
import { Logo } from "@/components/brand";
import { supabase } from "@/lib/supabase";

/** Link "não quero mais receber" dos e-mails do teste grátis (?sair=código). */
export function OptOut({ token }: { token: string }) {
  const [state, setState] = useState<"saindo" | "ok" | "erro">("saindo");
  useEffect(() => {
    if (!supabase) return queueMicrotask(() => setState("ok"));
    supabase.rpc("lead_opt_out", { token }).then(
      ({ data, error }) => setState(!error && data ? "ok" : "erro"),
      () => setState("erro"),
    );
  }, [token]);
  return (
    <div className="grid min-h-dvh place-items-center px-5">
      <div className="w-full max-w-md">
        <div className="mb-6 border-b-2 border-green pb-4">
          <Logo size="lg" />
        </div>
        {state === "saindo" && <p className="text-muted">Só um instante…</p>}
        {state === "ok" && (
          <>
            <h1 className="text-2xl font-bold text-green">Pronto, você não vai mais receber nossas mensagens.</h1>
            <p className="mt-2 text-muted">Sua conta e suas vendas continuam do mesmo jeito.</p>
          </>
        )}
        {state === "erro" && (
          <>
            <h1 className="text-2xl font-bold text-green">Não conseguimos confirmar</h1>
            <p className="mt-2 text-muted">O link pode estar incompleto. Responda o e-mail com a palavra SAIR que a gente tira você da lista.</p>
          </>
        )}
      </div>
    </div>
  );
}

/** Código do link de sair, se a página foi aberta por ele. */
export const optOutToken = () => new URLSearchParams(location.search).get("sair");
