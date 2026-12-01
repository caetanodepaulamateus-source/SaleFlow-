"use client";

import { useEffect, useState } from "react";
import { useAuth } from "@/components/auth";
import { GrantAccess } from "@/components/grant-access";
import { Button, ConfirmButton, ErrorNote, Field, Input, PageHeader } from "@/components/ui";
import { store } from "@/lib/store";
import { clearLocalData } from "@/lib/store/local";
import { supabase } from "@/lib/supabase";

export default function Ajustes() {
  const { user } = useAuth();
  const [name, setName] = useState("");
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    store.getSettings().then((s) => setName(s.businessName)).catch((e) => setError(e.message));
  }, []);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    try {
      await store.saveSettings({ businessName: name.trim() });
      setSaved(true);
      setTimeout(() => setSaved(false), 2000);
    } catch (err) {
      setError((err as Error).message);
    }
  }

  return (
    <div className="max-w-md">
      <PageHeader title="Ajustes" />
      <ErrorNote message={error} />
      <form onSubmit={save} className="space-y-4">
        <Field label="Nome do negócio" hint="Aparece no topo da tela inicial.">
          <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="Ex.: Loja da Ana" />
        </Field>
        <Button>{saved ? "Salvo" : "Salvar"}</Button>
      </form>

      <section className="mt-10 border-t border-line pt-5">
        <h2 className="mb-2 font-bold">Conta</h2>
        {store.mode === "local" ? (
          <>
          <p className="text-sm text-muted">
            O app está em modo de teste: tudo fica guardado só neste navegador. Depois de ligar o banco de dados
            (Supabase), você passa a entrar com e-mail e senha e os dados aparecem em qualquer aparelho.
          </p>
          <ConfirmButton
            className="mt-4"
            confirmLabel="Toque de novo para apagar tudo"
            onConfirm={() => {
              clearLocalData();
              setName("");
            }}
          >
            Apagar todos os dados
          </ConfirmButton>
          </>
        ) : (
          <>
            <p className="mb-3 text-sm text-muted">Conectado como {user?.email}</p>
            <Button variant="ghost" onClick={() => supabase?.auth.signOut()}>
              Sair
            </Button>
          </>
        )}
      </section>

      {store.mode !== "local" && <GrantAccess />}

      <section className="mt-10 border-t border-line pt-5">
        <h2 className="mb-2 font-bold">Instalar no celular</h2>
        <p className="text-sm leading-relaxed text-muted">
          <b className="text-ink">iPhone:</b> abra no Safari, toque em Compartilhar e depois em “Adicionar à Tela de
          Início”.
          <br />
          <b className="text-ink">Android:</b> abra no Chrome, toque no menu ⋮ e depois em “Instalar app” ou
          “Adicionar à tela inicial”.
        </p>
      </section>
    </div>
  );
}
