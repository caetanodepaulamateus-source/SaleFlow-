"use client";

import { useState } from "react";
import { useAuth } from "@/components/auth";
import { Seal } from "@/components/brand";
import { supabase } from "@/lib/supabase";

export function translate(msg: string) {
  if (/invalid login/i.test(msg)) return "E-mail ou senha incorretos.";
  if (/email not confirmed/i.test(msg)) return "Falta confirmar o e-mail. Abra o link que mandamos para você.";
  if (/already registered|already been registered/i.test(msg)) return "Esse e-mail já tem conta. Toque em Entrar.";
  if (/password should be at least/i.test(msg)) return "A senha precisa ter pelo menos 6 caracteres.";
  if (/rate limit|too many/i.test(msg)) return "Muitas tentativas. Espere um minuto e tente de novo.";
  if (/invalid email|valid email/i.test(msg)) return "Confira o e-mail digitado.";
  return msg;
}

export function AuthShell({ subtitle, children }: { subtitle: string; children: React.ReactNode }) {
  return (
    <div className="min-h-dvh">
      <div className="bg-green px-6 pb-24 pt-[calc(2.5rem+env(safe-area-inset-top))] text-center text-paper">
        <Seal className="mx-auto h-32 w-32 -rotate-[10deg] md:h-36 md:w-36" />
        <h1 className="mt-4 text-[38px] font-bold leading-none tracking-tight">
          Vendeu,
          <br />
          <span className="text-lime">anotou.</span>
        </h1>
        <p className="mx-auto mt-3 max-w-[30ch] text-paper/75">{subtitle}</p>
      </div>
      <div className="relative mx-4 -mt-16 mb-10 max-w-[440px] rounded-[18px] bg-card px-5 py-6 shadow-[0_20px_40px_-18px_rgba(15,46,33,.45)] sm:mx-auto sm:px-7">
        {children}
        <p className="mt-5 flex items-center justify-center gap-1.5 text-[12.5px] text-muted">
          <svg viewBox="0 0 24 24" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth="2.2">
            <rect x="5" y="11" width="14" height="10" rx="2" />
            <path d="M8 11V8a4 4 0 0 1 8 0v3" />
          </svg>
          Seus dados ficam guardados com segurança
        </p>
      </div>
    </div>
  );
}

export function Label({ children }: { children: React.ReactNode }) {
  return <span className="mb-1.5 block text-[12px] font-semibold uppercase tracking-wide text-muted">{children}</span>;
}

export const fieldClass =
  "h-[50px] w-full rounded-[10px] border-[1.5px] border-line bg-white px-3.5 text-[16px] outline-none focus:border-green focus:shadow-[0_0_0_3px_rgba(210,236,92,.6)]";

export function PasswordInput(props: React.InputHTMLAttributes<HTMLInputElement>) {
  const [show, setShow] = useState(false);
  return (
    <div className="relative">
      <input {...props} type={show ? "text" : "password"} className={`${fieldClass} pr-20`} />
      <button
        type="button"
        onClick={() => setShow(!show)}
        className="absolute right-2 top-1/2 -translate-y-1/2 px-2 py-1 text-[13px] font-semibold text-green"
      >
        {show ? "Esconder" : "Mostrar"}
      </button>
    </div>
  );
}

export function SubmitButton({ busy, children }: { busy: boolean; children: React.ReactNode }) {
  return (
    <button
      disabled={busy}
      className="flex h-[52px] w-full items-center justify-center rounded-[10px] bg-green text-[17px] font-bold text-lime hover:bg-green-dark disabled:opacity-60"
    >
      {busy ? "Aguarde…" : children}
    </button>
  );
}

export function Notice({ kind, children }: { kind: "erro" | "ok"; children: React.ReactNode }) {
  return (
    <p
      className={`mb-4 rounded-[10px] border px-3 py-2.5 text-sm ${
        kind === "erro" ? "border-brick/40 bg-brick/5 text-brick" : "border-leaf/40 bg-leaf/5 text-leaf"
      }`}
    >
      {children}
    </p>
  );
}


/** Tela de senha nova, quando a pessoa abre o link de "esqueci minha senha". */
export function NewPassword() {
  const { endRecovery } = useAuth();
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (!supabase) return;
    if (password.length < 6) return setError("A senha precisa ter pelo menos 6 caracteres.");
    setBusy(true);
    const { error } = await supabase.auth.updateUser({ password });
    setBusy(false);
    if (error) return setError(translate(error.message));
    endRecovery();
  }

  return (
    <AuthShell subtitle="Vamos criar uma senha nova.">
      {error && <Notice kind="erro">{error}</Notice>}
      <form onSubmit={save} className="space-y-4">
        <h2 className="text-xl font-bold text-green">Crie sua senha nova</h2>
        <label className="block">
          <Label>Senha nova</Label>
          <PasswordInput required minLength={6} autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} />
        </label>
        <SubmitButton busy={busy}>Salvar e entrar</SubmitButton>
      </form>
    </AuthShell>
  );
}
