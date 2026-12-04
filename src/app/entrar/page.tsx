"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { useAuth } from "@/components/auth";
import { AuthShell, fieldClass, Label, Notice, PasswordInput, SubmitButton, translate } from "@/components/auth-ui";
import { supabase } from "@/lib/supabase";
import { formatPhone } from "@/lib/receipt";
import { forgetPurchase, readPurchase, wantsTrial } from "@/lib/purchase";
import { CHECKOUT, withEmail } from "@/components/paywall";

type Mode = "entrar" | "criar" | "esqueci";

const SEGMENTS = ["Loja", "Roupas", "Joias e semijoias", "Comida", "Revenda", "Eletrônicos", "Veículos", "Serviços", "Outro"];

/** Link que volta para o app depois de confirmar o e-mail ou trocar a senha. */
const backUrl = () => location.origin + location.pathname.replace(/entrar\/?$/, "");


function strength(p: string) {
  let s = 0;
  if (p.length >= 6) s++;
  if (p.length >= 10) s++;
  if (/\d/.test(p) && /[a-z]/i.test(p)) s++;
  if (/[^a-z0-9]/i.test(p) || /[A-Z]/.test(p)) s++;
  return s; // 0..4
}

export default function EntrarPage() {
  const router = useRouter();
  const { ready, user } = useAuth();
  const [mode, setMode] = useState<Mode>("entrar");
  const [step, setStep] = useState<1 | 2>(1);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);

  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [business, setBusiness] = useState("");
  const [segment, setSegment] = useState("");
  const [consent, setConsent] = useState(false);
  /** Veio da Kiwify depois de pagar. "buscando": esperando o aviso da compra chegar. */
  const [purchase, setPurchase] = useState<null | "buscando" | "achou" | "sem-email">(null);

  useEffect(() => {
    if (!supabase || (ready && user)) router.replace("/");
  }, [ready, user, router]);

  // Depois de pagar, a Kiwify abre o app com o pedido no link: já abre em "Criar conta"
  // com o e-mail da compra preenchido e travado.
  useEffect(() => {
    const p = readPurchase();
    // Veio do botão "Testar 30 dias grátis" da página de vendas: abre em "Criar conta".
    if (!p) {
      if (wantsTrial()) queueMicrotask(() => setMode("criar"));
      return;
    }
    let stop = false;
    const found = (mail: string) => {
      setEmail(mail);
      setPurchase("achou");
    };
    queueMicrotask(() => {
      setMode("criar");
      if (p.email) return found(p.email);
      if (!p.order || !supabase) return setPurchase("sem-email");
      setPurchase("buscando");
      // O aviso da Kiwify pode chegar uns segundos depois da pessoa cair aqui.
      const order = p.order;
      (async () => {
        for (let i = 0; i < 10 && !stop; i++) {
          const { data } = await supabase!.rpc("purchase_email", { order_code: order });
          if (stop) return;
          if (typeof data === "string" && data) return found(data);
          await new Promise((r) => setTimeout(r, 2500));
        }
        if (!stop) setPurchase("sem-email");
      })();
    });
    return () => {
      stop = true;
    };
  }, []);
  const locked = purchase === "achou";
  /** E-mail sem compra: o cadastro é só para quem já pagou. */
  const [noPurchase, setNoPurchase] = useState<string | null>(null);
  /** Esse e-mail ou WhatsApp já fez o teste grátis. */
  const [trialUsed, setTrialUsed] = useState<string | null>(null);

  const go = (m: Mode) => {
    setMode(m);
    setStep(1);
    setError(null);
    setInfo(null);
    setNoPurchase(null);
    setTrialUsed(null);
  };

  async function login(e: React.FormEvent) {
    e.preventDefault();
    if (!supabase) return;
    setBusy(true);
    setError(null);
    const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
    setBusy(false);
    if (error) setError(translate(error.message));
  }

  async function forgot(e: React.FormEvent) {
    e.preventDefault();
    if (!supabase) return;
    setBusy(true);
    setError(null);
    const { error } = await supabase.auth.resetPasswordForEmail(email.trim(), { redirectTo: backUrl() });
    setBusy(false);
    if (error) return setError(translate(error.message));
    setInfo("Pronto! Mandamos um link para o seu e-mail. Abra ele para criar uma senha nova.");
  }

  async function next(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setNoPurchase(null);
    setTrialUsed(null);
    if (password.length < 6) return setError("A senha precisa ter pelo menos 6 caracteres.");
    if (phone.replace(/\D/g, "").length < 10) return setError("Coloque seu WhatsApp com DDD.");
    // Pergunta ao banco se dá para começar o teste (um teste por e-mail e por WhatsApp).
    // A resposta não diz se o e-mail comprou: isso fica só na trava do cadastro.
    if (supabase) {
      setBusy(true);
      const { data, error } = await supabase.rpc("signup_check", { p_email: email.trim(), p_phone: phone });
      setBusy(false);
      // Sem o teste-gratis.sql instalado a função não existe: segue como antes.
      if (!error) {
        if (data === "TESTE_JA_USADO") return setTrialUsed(email.trim().toLowerCase());
        if (data === "EMAIL_TEMPORARIO") return setError("Esse tipo de e-mail temporário não vale para o teste. Use o seu e-mail de sempre.");
        if (data === "SEM_WHATSAPP") return setError("Coloque seu WhatsApp com DDD.");
      }
    }
    setStep(2);
  }

  async function signup(e: React.FormEvent) {
    e.preventDefault();
    if (!supabase) return;
    if (!consent) return setError("Para criar a conta, marque que você aceita os termos e os avisos da sua conta.");
    setBusy(true);
    setError(null);
    const { data, error } = await supabase.auth.signUp({
      email: email.trim(),
      password,
      options: {
        emailRedirectTo: backUrl(),
        data: { name: name.trim(), phone: phone.replace(/\D/g, ""), business_name: business.trim(), segment, consent },
      },
    });
    setBusy(false);
    if (error) {
      setStep(1);
      // Já tem conta com esse e-mail: leva para "Entrar" com ele preenchido.
      if (/already registered|already been registered/i.test(error.message)) {
        setMode("entrar");
        setPassword("");
        return setInfo("Você já tem conta com esse e-mail. É só entrar com sua senha.");
      }
      // O banco recusou: não há compra com esse e-mail.
      if (/TESTE_JA_USADO/.test(error.message)) return setTrialUsed(email.trim().toLowerCase());
      if (/database error saving new user|SEM_COMPRA/i.test(error.message)) {
        return setNoPurchase(email.trim().toLowerCase());
      }
      return setError(translate(error.message));
    }
    forgetPurchase();
    if (!data.session) {
      setMode("entrar");
      setStep(1);
      setInfo(`Conta criada! Mandamos um link para ${email.trim()}. Abra ele para confirmar e depois entre aqui.`);
    }
  }

  const subtitle =
    mode === "criar" && purchase
      ? "Compra confirmada! Agora é só criar sua senha."
      : mode === "criar"
        ? "Teste grátis por 30 dias, com tudo liberado. Sem cartão."
        : mode === "esqueci" ? "Vamos criar uma senha nova." : "Entre para registrar suas vendas de hoje.";
  const st = strength(password);

  return (
    <AuthShell subtitle={subtitle}>
      {mode !== "esqueci" && (
        <div className="mb-6 grid grid-cols-2 rounded-xl bg-[#ece6d7] p-1">
          {(["entrar", "criar"] as const).map((m) => (
            <button
              key={m}
              type="button"
              onClick={() => go(m)}
              className={`rounded-[9px] py-2.5 font-semibold ${mode === m ? "bg-white text-green shadow-sm" : "text-muted"}`}
            >
              {m === "entrar" ? "Entrar" : "Criar conta"}
            </button>
          ))}
        </div>
      )}

      {error && <Notice kind="erro">{error}</Notice>}
      {info && <Notice kind="ok">{info}</Notice>}
      {mode === "criar" && noPurchase && <NoPurchase email={noPurchase} />}
      {mode === "criar" && trialUsed && <TrialUsed email={trialUsed} onLogin={() => go("entrar")} />}

      {mode === "entrar" && (
        <form onSubmit={login} className="space-y-4">
          <label className="block">
            <Label>E-mail</Label>
            <input className={fieldClass} type="email" required autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} />
          </label>
          <label className="block">
            <Label>Senha</Label>
            <PasswordInput required autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} />
          </label>
          <div className="-mt-1 text-right">
            <button type="button" onClick={() => go("esqueci")} className="text-sm font-semibold text-green">
              Esqueci minha senha
            </button>
          </div>
          <SubmitButton busy={busy}>Entrar</SubmitButton>
        </form>
      )}

      {mode === "esqueci" && (
        <form onSubmit={forgot} className="space-y-4">
          <h2 className="text-xl font-bold text-green">Esqueceu a senha?</h2>
          <p className="-mt-2 text-sm text-muted">Digite seu e-mail. Vamos mandar um link para você criar uma senha nova.</p>
          <label className="block">
            <Label>E-mail</Label>
            <input className={fieldClass} type="email" required autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} />
          </label>
          <SubmitButton busy={busy}>Mandar link</SubmitButton>
          <button type="button" onClick={() => go("entrar")} className="w-full text-center text-sm font-semibold text-green">
            Voltar para entrar
          </button>
        </form>
      )}

      {mode === "criar" && (
        <>
          <div className="mb-5 flex gap-2">
            {["Sua conta", "Seu negócio"].map((t, i) => (
              <span
                key={t}
                className={`stamp flex-1 border-b-[3px] px-1 py-2 text-center text-[12px] font-bold uppercase tracking-widest ${
                  step === i + 1 ? "border-green text-green" : "border-line text-muted"
                }`}
              >
                {i + 1} · {t}
              </span>
            ))}
          </div>

          {step === 1 ? (
            <form onSubmit={next} className="space-y-4">
              <label className="block">
                <Label>Seu nome</Label>
                <input className={fieldClass} required autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} />
              </label>
              <label className="block">
                <Label>WhatsApp</Label>
                <input
                  className={fieldClass}
                  required
                  inputMode="tel"
                  autoComplete="tel"
                  placeholder="(11) 91234-5678"
                  value={phone}
                  onChange={(e) => setPhone(formatPhone(e.target.value))}
                />
              </label>
              <label className="block">
                <Label>E-mail</Label>
                <input
                  className={`${fieldClass} ${locked ? "cursor-not-allowed bg-[#f3efe4] text-ink/80" : ""}`}
                  type="email"
                  required
                  autoComplete="email"
                  readOnly={locked || purchase === "buscando"}
                  placeholder={purchase === "buscando" ? "Buscando o e-mail da sua compra…" : undefined}
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                />
                {locked ? (
                  <span className="mt-1.5 block text-[13px] font-semibold text-leaf">
                    ✓ É o e-mail da sua compra. Sua conta já sai liberada.
                  </span>
                ) : purchase === "buscando" ? (
                  <span className="mt-1.5 block text-[13px] text-muted">Só um instante, estamos achando sua compra.</span>
                ) : purchase ? (
                  <span className="mt-2 block rounded-[8px] bg-lime/40 px-3 py-2 text-[13.5px] text-green">
                    Use o <b>mesmo e-mail</b> que você usou para pagar. Se for diferente, não dá para criar a conta.
                  </span>
                ) : (
                  <span className="mt-1.5 block text-[13px] text-muted">
                    Já pagou? Use o mesmo e-mail da compra. Se não, seus 30 dias grátis começam hoje.
                  </span>
                )}
              </label>
              <label className="block">
                <Label>Crie uma senha</Label>
                <PasswordInput required minLength={6} autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} />
                <span className="mt-2 block h-[5px] overflow-hidden rounded bg-line">
                  <span
                    className={`block h-full transition-all ${st <= 1 ? "bg-brick" : st === 2 ? "bg-amber" : "bg-green"}`}
                    style={{ width: `${password ? Math.max(st, 1) * 25 : 0}%` }}
                  />
                </span>
                <span className="mt-1.5 block text-[13px] text-muted">
                  {!password
                    ? "Use pelo menos 6 letras ou números."
                    : st <= 1
                      ? "Senha fraca. Que tal misturar letras e números?"
                      : st === 2
                        ? "Boa! Dá para deixar ainda mais forte."
                        : "Ótima senha!"}
                </span>
              </label>
              <SubmitButton busy={busy}>Continuar</SubmitButton>
            </form>
          ) : (
            <form onSubmit={signup} className="space-y-4">
              <label className="block">
                <Label>Nome do seu negócio</Label>
                <input
                  className={fieldClass}
                  required
                  placeholder="Ex.: Loja da Ana"
                  value={business}
                  onChange={(e) => setBusiness(e.target.value)}
                />
                <span className="mt-1.5 block text-[13px] text-muted">Aparece no comprovante que seu cliente recebe.</span>
              </label>
              <div>
                <Label>O que você vende?</Label>
                <div className="flex flex-wrap gap-2">
                  {SEGMENTS.map((s) => (
                    <button
                      key={s}
                      type="button"
                      onClick={() => setSegment(s)}
                      className={`rounded-full border-[1.5px] px-3.5 py-2 text-sm font-semibold ${
                        segment === s ? "border-green bg-green text-lime" : "border-line bg-white text-ink"
                      }`}
                    >
                      {s}
                    </button>
                  ))}
                </div>
              </div>
              <label className="flex items-start gap-2.5 rounded-[10px] border-[1.5px] border-line bg-white p-3 text-[13.5px] text-ink/85">
                <input
                  type="checkbox"
                  checked={consent}
                  onChange={(e) => setConsent(e.target.checked)}
                  className="mt-0.5 h-5 w-5 shrink-0 accent-[#17402f]"
                />
                <span>Aceito os termos de uso e receber avisos sobre minha conta e meu teste por WhatsApp e e-mail.</span>
              </label>
              <SubmitButton busy={busy}>{purchase ? "Criar minha conta" : "Começar meus 30 dias grátis"}</SubmitButton>
              <button type="button" onClick={() => setStep(1)} className="w-full text-center text-sm font-semibold text-green">
                Voltar
              </button>
              <p className="text-center text-[12.5px] text-muted">Pode parar de receber quando quiser.</p>
            </form>
          )}
        </>
      )}
    </AuthShell>
  );
}

/** Aviso para quem já fez o teste grátis (mesmo e-mail ou mesmo WhatsApp), com os planos. */
function TrialUsed({ email, onLogin }: { email: string; onLogin: () => void }) {
  return (
    <div className="mb-5 rounded-[12px] border-[1.5px] border-green/40 bg-lime/15 p-4">
      <p className="font-bold text-green">Você já usou o teste grátis</p>
      <p className="mt-1 text-sm text-ink/80">
        Este e-mail ou este WhatsApp já fez os 30 dias grátis. Suas vendas continuam guardadas na conta do teste.
      </p>
      <ul className="mt-3 space-y-1 text-sm text-ink/80">
        <li>
          • Já tem conta?{" "}
          <button type="button" onClick={onLogin} className="font-semibold text-green underline">
            Entre com ela
          </button>{" "}
          e escolha um plano para continuar.
        </li>
        <li>• Já pagou? Crie a conta com o mesmo e-mail da compra.</li>
      </ul>
      <p className="mt-3 text-sm font-semibold text-green">Para continuar usando, escolha um plano:</p>
      <div className="mt-2 grid grid-cols-2 gap-2">
        <a
          href={withEmail(CHECKOUT.anual, email)}
          target="_blank"
          rel="noreferrer"
          className="rounded-[10px] bg-green px-3 py-2.5 text-center text-sm font-bold text-lime"
        >
          Anual
          <span className="block text-[12px] font-medium text-paper/80">R$ 478,80</span>
        </a>
        <a
          href={withEmail(CHECKOUT.semestral, email)}
          target="_blank"
          rel="noreferrer"
          className="rounded-[10px] border-[1.5px] border-green px-3 py-2.5 text-center text-sm font-bold text-green"
        >
          Semestral
          <span className="block text-[12px] font-medium text-muted">R$ 299,40</span>
        </a>
      </div>
    </div>
  );
}

/** Aviso para quem tentou criar conta sem ter comprado, com os botões dos planos. */
function NoPurchase({ email }: { email: string }) {
  return (
    <div className="mb-5 rounded-[12px] border-[1.5px] border-brick/40 bg-brick/5 p-4">
      <p className="font-bold text-brick">Não deu para criar a conta com este e-mail</p>
      <p className="mt-1 text-sm text-ink/80">
        <b className="break-all">{email}</b>
      </p>
      <ul className="mt-3 space-y-1 text-sm text-ink/80">
        <li>• Este e-mail ou WhatsApp pode já ter usado o teste grátis.</li>
        <li>• Acabou de pagar? Espere 1 minuto e tente de novo.</li>
        <li>• Pagou com outro e-mail? Use aquele e-mail aqui.</li>
      </ul>
      <p className="mt-3 text-sm font-semibold text-green">Ainda não comprou? Escolha um plano:</p>
      <div className="mt-2 grid grid-cols-2 gap-2">
        <a
          href={withEmail(CHECKOUT.anual, email)}
          target="_blank"
          rel="noreferrer"
          className="rounded-[10px] bg-green px-3 py-2.5 text-center text-sm font-bold text-lime"
        >
          Anual
          <span className="block text-[12px] font-medium text-paper/80">R$ 478,80</span>
        </a>
        <a
          href={withEmail(CHECKOUT.semestral, email)}
          target="_blank"
          rel="noreferrer"
          className="rounded-[10px] border-[1.5px] border-green px-3 py-2.5 text-center text-sm font-bold text-green"
        >
          Semestral
          <span className="block text-[12px] font-medium text-muted">R$ 299,40</span>
        </a>
      </div>
    </div>
  );
}
