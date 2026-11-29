"use client";

import { useRouter } from "next/navigation";
import { Logo } from "@/components/brand";
import { useEffect, useState } from "react";
import { useAuth } from "@/components/auth";
import { Button, ErrorNote, Field, Input } from "@/components/ui";
import { supabase } from "@/lib/supabase";

export default function EntrarPage() {
  const router = useRouter();
  const { ready, user } = useAuth();
  const [mode, setMode] = useState<"entrar" | "criar">("entrar");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);

  useEffect(() => {
    if (!supabase || (ready && user)) router.replace("/");
  }, [ready, user, router]);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!supabase) return;
    setBusy(true);
    setError(null);
    setInfo(null);
    const res =
      mode === "entrar"
        ? await supabase.auth.signInWithPassword({ email, password })
        : await supabase.auth.signUp({
            email,
            password,
            options: { emailRedirectTo: location.origin + location.pathname.replace(/entrar\/?$/, "") },
          });
    setBusy(false);
    if (res.error) {
      setError(
        res.error.message.includes("Invalid login")
          ? "E-mail ou senha incorretos."
          : res.error.message,
      );
      return;
    }
    if (mode === "criar" && !res.data.session) {
      setInfo("Conta criada. Confirme pelo link que mandamos no seu e-mail e depois entre.");
      setMode("entrar");
    }
  }

  return (
    <div className="grid min-h-dvh place-items-center px-5">
      <div className="w-full max-w-sm">
        <div className="mb-8 border-b-2 border-green pb-4">
          <Logo size="lg" />
          <p className="mt-1 text-muted">Controle de vendas do seu negócio.</p>
        </div>

        <form onSubmit={submit} className="space-y-4">
          <ErrorNote message={error} />
          {info && <p className="rounded-box border border-leaf/40 px-3 py-2 text-sm text-leaf">{info}</p>}
          <Field label="E-mail">
            <Input type="email" required autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} />
          </Field>
          <Field label="Senha" hint={mode === "criar" ? "Mínimo de 6 caracteres." : undefined}>
            <Input
              type="password"
              required
              minLength={6}
              autoComplete={mode === "entrar" ? "current-password" : "new-password"}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
          </Field>
          <Button variant="primary" className="w-full" disabled={busy}>
            {busy ? "Aguarde…" : mode === "entrar" ? "Entrar" : "Criar conta"}
          </Button>
        </form>

        <button
          className="mt-5 w-full text-center text-sm text-muted underline underline-offset-4 hover:text-ink"
          onClick={() => setMode(mode === "entrar" ? "criar" : "entrar")}
        >
          {mode === "entrar" ? "Ainda não tem conta? Criar agora" : "Já tenho conta. Entrar"}
        </button>
      </div>
    </div>
  );
}
