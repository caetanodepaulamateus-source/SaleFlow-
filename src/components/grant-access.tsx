"use client";

import { useEffect, useState } from "react";
import { Button, Field, Input } from "@/components/ui";
import { supabase } from "@/lib/supabase";

/**
 * Só aparece para o dono do Anotou (e-mails na tabela "admins").
 * Libera um cliente na hora pelo e-mail, para quem pagou com um e-mail e criou a conta com outro.
 */
export function GrantAccess() {
  const [admin, setAdmin] = useState(false);
  const [email, setEmail] = useState("");
  const [months, setMonths] = useState<12 | 6>(12);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  useEffect(() => {
    supabase?.rpc("is_admin").then(({ data }) => setAdmin(data === true));
  }, []);

  if (!admin || !supabase) return null;

  async function grant(e: React.FormEvent) {
    e.preventDefault();
    const mail = email.trim().toLowerCase();
    setBusy(true);
    setMsg(null);
    const { data, error } = await supabase!.rpc("grant_access", { customer_email: mail, months });
    setBusy(false);
    if (error) {
      return setMsg({ ok: false, text: /inválido/.test(error.message) ? "Confira o e-mail digitado." : error.message });
    }
    const until = new Date(data as string).toLocaleDateString("pt-BR");
    setMsg({ ok: true, text: `Pronto! ${mail} está liberado até ${until}. A pessoa já pode criar a conta (ou tocar em “Já paguei, verificar”, se já tiver uma).` });
    setEmail("");
  }

  return (
    <section className="mt-10 border-t border-line pt-5">
      <h2 className="mb-1 font-bold">Liberar um cliente</h2>
      <p className="mb-4 text-sm text-muted">
        Só você vê isto. Use quando alguém pagou com um e-mail e quer usar outro no app: digite o e-mail que ele vai usar. Depois disso ele já consegue criar a conta.
      </p>
      <form onSubmit={grant} className="space-y-4">
        <Field label="E-mail que o cliente vai usar no app">
          <Input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} placeholder="cliente@gmail.com" />
        </Field>
        <div className="flex gap-2">
          {([12, 6] as const).map((m) => (
            <button
              key={m}
              type="button"
              onClick={() => setMonths(m)}
              className={`rounded-full border-[1.5px] px-3.5 py-2 text-sm font-semibold ${
                months === m ? "border-green bg-green text-lime" : "border-line bg-white text-ink"
              }`}
            >
              {m === 12 ? "Anual (12 meses)" : "Semestral (6 meses)"}
            </button>
          ))}
        </div>
        {msg && <p className={`text-sm ${msg.ok ? "text-leaf" : "text-brick"}`}>{msg.text}</p>}
        <Button variant="primary" disabled={busy}>
          {busy ? "Liberando…" : "Liberar acesso"}
        </Button>
      </form>
    </section>
  );
}
