"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useAuth } from "@/components/auth";
import { fieldClass, Label, Notice, PasswordInput, SubmitButton, translate } from "@/components/auth-ui";
import { Logo } from "@/components/brand";
import { Button, Empty, ErrorNote, inputClass } from "@/components/ui";
import { useIsAdmin } from "@/components/use-admin";
import {
  ago,
  disparos,
  exportLeads,
  FOLLOWUP_LABEL,
  manualMessage,
  phoneLabel,
  situation,
  situationLabel,
  todayKey,
  trialDay,
  usedALot,
  VARIABLES,
  whatsappLink,
  fillMessage,
  type Config,
  type Due,
  type Followup,
  type Lead,
  type LeadPatch,
  type Step,
  type WaInfo,
} from "@/lib/disparos";
import { supabase } from "@/lib/supabase";

type Tab = "hoje" | "agora" | "whatsapp" | "leads" | "mensagens" | "numeros" | "configurar";
const TABS: { id: Tab; label: string }[] = [
  { id: "hoje", label: "Enviar hoje" },
  { id: "agora", label: "Disparo agora" },
  { id: "whatsapp", label: "Conectar WhatsApp" },
  { id: "leads", label: "Leads" },
  { id: "mensagens", label: "Mensagens automáticas" },
  { id: "numeros", label: "Números" },
  { id: "configurar", label: "Configurar" },
];

/** App de disparos: só a conta do dono do Anotou entra. */
export function DisparosApp() {
  const { ready, user } = useAuth();
  const admin = useIsAdmin();
  if (!ready) return <Loading />;
  if (supabase && !user) return <Login />;
  if (admin === null) return <Loading />;
  if (!admin) {
    return (
      <div className="grid min-h-dvh place-items-center px-5">
        <div className="max-w-sm text-center">
          <Logo size="lg" />
          <p className="mt-4 text-muted">Esta área é só para o dono do Anotou.</p>
          <Button variant="ghost" className="mt-4" onClick={() => supabase?.auth.signOut()}>
            Sair
          </Button>
        </div>
      </div>
    );
  }
  return <Panel />;
}

function Loading() {
  return <div className="grid min-h-dvh place-items-center text-muted">Carregando…</div>;
}

function Login() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  async function login(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    const { error } = await supabase!.auth.signInWithPassword({ email: email.trim(), password });
    setBusy(false);
    if (error) setError(translate(error.message));
  }
  return (
    <div className="grid min-h-dvh place-items-center bg-green px-5">
      <form onSubmit={login} className="w-full max-w-sm space-y-4 rounded-[18px] bg-card p-6">
        <div>
          <Logo size="lg" />
          <p className="mt-2 text-sm text-muted">Disparos e leads do teste grátis. Entre com a sua conta do Anotou.</p>
        </div>
        {error && <Notice kind="erro">{error}</Notice>}
        <label className="block">
          <Label>E-mail</Label>
          <input className={fieldClass} type="email" required autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} />
        </label>
        <label className="block">
          <Label>Senha</Label>
          <PasswordInput required autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} />
        </label>
        <SubmitButton busy={busy}>Entrar</SubmitButton>
      </form>
    </div>
  );
}

function Panel() {
  const [tab, setTab] = useState<Tab>("hoje");
  const [leads, setLeads] = useState<Lead[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(() => {
    disparos.leads().then(setLeads, (e: Error) => setError(e.message));
  }, []);
  useEffect(() => {
    queueMicrotask(load);
  }, [load]);

  async function update(email: string, patch: LeadPatch) {
    setLeads((ls) => ls?.map((l) => (l.email === email ? { ...l, ...patch } : l)) ?? ls);
    try {
      await disparos.updateLead(email, patch);
    } catch (e) {
      setError((e as Error).message);
      load();
    }
  }

  return (
    <div className="min-h-dvh">
      <header className="bg-green text-paper">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-4 pb-0 pt-4 md:px-8">
          <div className="flex items-center gap-3">
            <Logo light />
            <span className="stamp rounded-box border border-lime/60 px-2 py-0.5 text-[12px] font-bold uppercase tracking-widest text-lime">
              Disparos
            </span>
          </div>
          {disparos.demo && <span className="text-xs text-paper/70">Exemplo: dados fictícios (sem Supabase)</span>}
        </div>
        <nav className="mx-auto mt-3 flex max-w-6xl gap-1 overflow-x-auto px-2 md:px-6">
          {TABS.map((t) => (
            <button
              key={t.id}
              onClick={() => setTab(t.id)}
              className={`whitespace-nowrap rounded-t-box px-3.5 py-2.5 text-[14.5px] font-semibold ${
                tab === t.id ? "bg-paper text-green" : "text-paper/75 hover:text-paper"
              }`}
            >
              {t.label}
            </button>
          ))}
        </nav>
      </header>
      <main className="mx-auto max-w-6xl px-4 py-6 md:px-8">
        <ErrorNote message={error} />
        {tab === "hoje" && <SendToday onSent={load} />}
        {tab === "agora" && <SendNow leads={leads ?? []} onSent={load} />}
        {tab === "whatsapp" && <ConnectWhatsapp />}
        {tab === "leads" && (leads ? <Leads leads={leads} onUpdate={update} onReload={load} /> : <p className="text-muted">Carregando…</p>)}
        {tab === "mensagens" && <Messages />}
        {tab === "numeros" && (leads ? <Numbers leads={leads} /> : <p className="text-muted">Carregando…</p>)}
        {tab === "configurar" && <Settings />}
      </main>
    </div>
  );
}

/* --------------------------- Enviar hoje --------------------------- */

/**
 * WhatsApp grátis, com um toque: as mensagens automáticas que chegaram no dia aparecem aqui
 * com o texto pronto. Tocar em "Enviar" abre o seu WhatsApp e tira a mensagem da lista.
 */
function SendToday({ onSent }: { onSent: () => void }) {
  const [list, setList] = useState<Due[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const load = useCallback(() => {
    disparos.dueWhatsapp().then(setList, (e: Error) => setError(e.message));
  }, []);
  useEffect(() => {
    queueMicrotask(load);
  }, [load]);

  async function done(d: Due) {
    setList((l) => l?.filter((x) => !(x.lead_email === d.lead_email && x.step_id === d.step_id)) ?? l);
    try {
      await disparos.markSent(d.lead_email, d.step_id);
      onSent();
    } catch (e) {
      setError((e as Error).message);
      load();
    }
  }

  return (
    <div className="max-w-3xl">
      <ErrorNote message={error} />
      <p className="mb-4 text-sm text-muted">
        As mensagens de WhatsApp do dia aparecem aqui sozinhas, para quem está perto do fim do teste (ou já terminou) e ainda não assinou. Toque em{" "}
        <b className="text-ink">Enviar no WhatsApp</b>: abre o seu WhatsApp com o texto pronto, é só apertar enviar. Os textos e os dias você muda em Mensagens automáticas.
      </p>
      {!list ? (
        <p className="text-muted">Carregando…</p>
      ) : list.length === 0 ? (
        <Empty>Nada para enviar agora. Volte amanhã.</Empty>
      ) : (
        <ul className="space-y-3">
          {list.map((d) => {
            const text = fillMessage(d);
            const lead = { phone: d.phone } as Lead;
            return (
              <li key={d.lead_email + d.step_id} className="rounded-box border border-line bg-card p-4">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <div>
                    <span className="text-[16px] font-bold">{d.name || d.lead_email}</span>{" "}
                    <span className="text-sm text-muted">
                      {d.business && `${d.business} · `}
                      {phoneLabel(d.phone)}
                    </span>
                  </div>
                  <span className={`rounded-full border px-2.5 py-0.5 text-[12.5px] font-bold ${d.trial_day > 30 ? "border-brick/30 bg-brick/5 text-brick" : "border-lime-dark bg-lime text-green"}`}>
                    {d.trial_day > 30 ? "Teste acabou" : d.days_left <= 1 ? "Último dia" : `Faltam ${d.days_left} dias`}
                  </span>
                </div>
                <p className="mt-2 whitespace-pre-line rounded-box bg-[#e7f6e9] p-3 text-[14.5px] leading-relaxed text-ink">{text}</p>
                <div className="mt-3 flex flex-wrap gap-2">
                  <a
                    href={whatsappLink(lead, text)}
                    target="_blank"
                    rel="noreferrer"
                    onClick={() => done(d)}
                    className="inline-flex h-10 items-center gap-1.5 rounded-box bg-[#1f8f4e] px-4 text-sm font-bold text-white hover:bg-[#187540]"
                  >
                    <WhatsIcon /> Enviar no WhatsApp
                  </a>
                  <Button variant="ghost" className="h-10" onClick={() => done(d)}>
                    Já enviei / pular
                  </Button>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

/* -------------------------- Disparo agora -------------------------- */

type Sent = { at: string; to: string; ok: boolean; note: string };

/**
 * Manda um WhatsApp na hora, para qualquer número ou para um lead (follow-up).
 * Usa o mesmo envio das mensagens automáticas: se o teste chega no seu celular,
 * as automáticas também chegam.
 */
function SendNow({ leads, onSent }: { leads: Lead[]; onSent: () => void }) {
  const [status, setStatus] = useState<string | null | undefined>(undefined); // undefined = conferindo
  const [leadEmail, setLeadEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [text, setText] = useState("Oi! Aqui é o Mateus, do Anotou. Esta é uma mensagem de teste do disparo.");
  const [busy, setBusy] = useState(false);
  const [history, setHistory] = useState<Sent[]>([]);

  useEffect(() => {
    disparos.sendStatus().then(setStatus, () => setStatus(null));
  }, []);

  const withPhone = useMemo(() => leads.filter((l) => l.phone).sort((a, b) => (a.name || a.email).localeCompare(b.name || b.email)), [leads]);
  const digits = phone.replace(/\D/g, "");
  const validPhone = digits.length >= 10;
  const ready = !!status;

  function pickLead(email: string) {
    setLeadEmail(email);
    const l = leads.find((x) => x.email === email);
    if (l) {
      setPhone(l.phone);
      setText(manualMessage(l));
    }
  }

  async function send() {
    if (!validPhone || !text.trim()) return;
    setBusy(true);
    const to = phoneLabel(digits);
    try {
      await disparos.sendNow(digits, text, leadEmail || undefined);
      setHistory((h) => [{ at: new Date().toLocaleTimeString("pt-BR"), to, ok: true, note: `Enviado pela ${status}. Confira no celular.` }, ...h]);
      if (leadEmail) {
        const l = leads.find((x) => x.email === leadEmail);
        if (l?.followup === "novo") await disparos.updateLead(leadEmail, { followup: "mensagem_enviada" }).catch(() => {});
        onSent();
      }
    } catch (e) {
      setHistory((h) => [{ at: new Date().toLocaleTimeString("pt-BR"), to, ok: false, note: (e as Error).message }, ...h]);
    }
    setBusy(false);
  }

  return (
    <div className="max-w-2xl space-y-5">
      <p className="text-sm text-muted">
        Manda um WhatsApp na hora, para qualquer número ou para um lead. Use o <b className="text-ink">seu número</b> para testar: se chegar no seu celular, as mensagens
        automáticas programadas também vão chegar, porque saem pelo mesmo caminho.
      </p>

      {status === undefined ? (
        <p className="text-sm text-muted">Conferindo o envio automático…</p>
      ) : status ? (
        <Notice kind="ok">WhatsApp automático ligado ({status}).</Notice>
      ) : (
        <Notice kind="erro">
          {status === null
            ? "A função “disparos” ainda não está publicada no Supabase, então o disparo automático não funciona ainda. Veja o passo a passo no README (Envio sozinho). Enquanto isso, use “Abrir no meu WhatsApp”."
            : "A função “disparos” está no ar, mas nenhum WhatsApp está conectado (falta a Z-API ou a Evolution nos segredos da função). Enquanto isso, use “Abrir no meu WhatsApp”."}
        </Notice>
      )}

      <div className="space-y-4 rounded-box border border-line bg-card p-4">
        <label className="block">
          <span className="mb-1 block text-[12px] font-semibold uppercase tracking-wide text-muted">Para quem</span>
          <select className={inputClass} value={leadEmail} onChange={(e) => pickLead(e.target.value)}>
            <option value="">Número avulso (digite abaixo)</option>
            {withPhone.map((l) => (
              <option key={l.email} value={l.email}>
                {(l.name || l.email) + (l.business ? ` · ${l.business}` : "")} · {phoneLabel(l.phone)}
              </option>
            ))}
          </select>
        </label>
        <label className="block">
          <span className="mb-1 block text-[12px] font-semibold uppercase tracking-wide text-muted">WhatsApp (com DDD)</span>
          <input
            className={`${inputClass} max-w-xs`}
            type="tel"
            inputMode="tel"
            placeholder="(11) 98888-7777"
            value={phone}
            onChange={(e) => {
              setPhone(e.target.value);
              setLeadEmail("");
            }}
          />
          {phone && !validPhone && <span className="mt-1 block text-[13px] text-brick">Coloque o número com DDD.</span>}
        </label>
        <label className="block">
          <span className="mb-1 block text-[12px] font-semibold uppercase tracking-wide text-muted">Mensagem</span>
          <textarea
            className="min-h-32 w-full rounded-box border border-line bg-white p-3 text-[15px] leading-relaxed outline-none focus:border-ink"
            value={text}
            onChange={(e) => setText(e.target.value)}
          />
        </label>
        <div className="flex flex-wrap gap-2">
          <Button variant="primary" className="h-10" disabled={!ready || busy || !validPhone || !text.trim()} onClick={send}>
            {busy ? "Disparando…" : "Disparar agora"}
          </Button>
          <a
            href={validPhone && text.trim() ? whatsappLink({ phone: digits } as Lead, text) : undefined}
            target="_blank"
            rel="noreferrer"
            aria-disabled={!validPhone || !text.trim()}
            className={`inline-flex h-10 items-center gap-1.5 rounded-box bg-[#1f8f4e] px-4 text-sm font-bold text-white hover:bg-[#187540] ${
              validPhone && text.trim() ? "" : "pointer-events-none opacity-50"
            }`}
          >
            <WhatsIcon /> Abrir no meu WhatsApp
          </a>
        </div>
        {leadEmail && <p className="text-[13px] text-muted">Enviando para um lead: o disparo entra no histórico dele.</p>}
      </div>

      {history.length > 0 && (
        <section>
          <h2 className="mb-2 font-bold text-green">Disparos de agora</h2>
          <ul className="space-y-2">
            {history.map((h, i) => (
              <li key={i} className={`rounded-box border p-3 text-sm ${h.ok ? "border-leaf/30 bg-leaf/5" : "border-brick/30 bg-brick/5"}`}>
                <b>{h.at}</b> · {h.to} · <span className={h.ok ? "text-leaf" : "text-brick"}>{h.ok ? "Enviado" : "Não foi"}</span>
                <div className="text-muted">{h.note}</div>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}

/* ------------------------ Conectar WhatsApp ------------------------ */

/**
 * Conecta o número do Anotou na Evolution API, igual ao WhatsApp Web: mostra o QR Code,
 * você escaneia em "Aparelhos conectados" e as mensagens passam a sair por esse número.
 */
function ConnectWhatsapp() {
  const [info, setInfo] = useState<WaInfo | null>(null);
  const [slow, setSlow] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [qr, setQr] = useState<string | null>(null);
  const [code, setCode] = useState<string | null>(null);
  const [mode, setMode] = useState<"qr" | "codigo">("qr");
  const [number, setNumber] = useState("");
  const [confirmOut, setConfirmOut] = useState(false);
  const waiting = !!(qr || code) && info?.state !== "open";

  const refresh = useCallback(async () => {
    const t = setTimeout(() => setSlow(true), 3000);
    try {
      const i = await disparos.waState();
      setInfo(i);
      setError(null);
      if (i.state === "open") {
        setQr(null);
        setCode(null);
      }
    } catch (e) {
      setError((e as Error).message);
      setInfo((old) => old ?? { configured: true, state: "close" });
    }
    clearTimeout(t);
    setSlow(false);
  }, []);

  useEffect(() => {
    queueMicrotask(refresh);
  }, [refresh]);

  const connect = useCallback(async () => {
    setBusy(true);
    setError(null);
    try {
      const num = mode === "codigo" ? number.replace(/\D/g, "") : undefined;
      let i = await disparos.waConnect(num);
      // Na primeira vez o servidor costuma responder antes de ter o QR pronto: tenta de novo sozinho.
      for (let n = 0; n < 4 && i.state === "connecting" && !i.qr && !i.pairingCode; n++) {
        await new Promise((r) => setTimeout(r, 3000));
        i = await disparos.waConnect(num);
      }
      setInfo(i);
      setQr(i.qr ?? null);
      setCode(i.pairingCode ?? null);
      if (i.state === "connecting" && !i.qr && !i.pairingCode) setError("O servidor não mandou o QR Code. Toque em “Gerar de novo”.");
    } catch (e) {
      setError((e as Error).message);
    }
    setBusy(false);
  }, [mode, number]);

  // Enquanto o QR está na tela: confere a cada 4 s se conectou e troca o QR a cada 40 s (ele expira).
  useEffect(() => {
    if (!waiting) return;
    const poll = setInterval(refresh, 4000);
    const renew = mode === "qr" ? setInterval(connect, 40000) : undefined;
    return () => {
      clearInterval(poll);
      if (renew) clearInterval(renew);
    };
  }, [waiting, refresh, connect, mode]);

  async function logout() {
    setBusy(true);
    try {
      await disparos.waLogout();
      setConfirmOut(false);
      await refresh();
    } catch (e) {
      setError((e as Error).message);
    }
    setBusy(false);
  }

  if (!info) {
    return (
      <p className="text-muted">
        Conferindo a conexão…{slow && " O servidor do WhatsApp estava dormindo e pode levar até 1 minuto para acordar."}
      </p>
    );
  }

  if (!info.configured) {
    return (
      <div className="max-w-2xl space-y-3">
        <Notice kind="erro">O servidor do WhatsApp (Evolution API) ainda não está ligado.</Notice>
        <p className="text-sm text-muted">
          Siga o passo a passo do README em <b className="text-ink">Conectar o WhatsApp de graça</b>: liga o servidor grátis e coloca os segredos{" "}
          <code>EVOLUTION_URL</code> e <code>EVOLUTION_KEY</code> na função “disparos”. Depois volte aqui para ler o QR Code.
        </p>
      </div>
    );
  }

  return (
    <div className="max-w-2xl space-y-5">
      <ErrorNote message={error} />
      {info.state === "open" ? (
        <div className="space-y-3 rounded-box border border-leaf/40 bg-leaf/5 p-4">
          <div className="text-[17px] font-bold text-leaf">WhatsApp conectado</div>
          <p className="text-sm text-ink/80">
            As mensagens automáticas e o <b>Disparo agora</b> saem por este número. Teste em Disparo agora mandando para o seu celular.
          </p>
          {confirmOut ? (
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-sm font-semibold">Desconectar o número? As automáticas param até conectar de novo.</span>
              <Button variant="danger" className="h-9" disabled={busy} onClick={logout}>
                {busy ? "Desconectando…" : "Sim, desconectar"}
              </Button>
              <Button variant="ghost" className="h-9" onClick={() => setConfirmOut(false)}>
                Cancelar
              </Button>
            </div>
          ) : (
            <Button variant="ghost" className="h-9" onClick={() => setConfirmOut(true)}>
              Desconectar
            </Button>
          )}
        </div>
      ) : (
        <div className="space-y-4 rounded-box border border-line bg-card p-4">
          <div>
            <div className="text-[17px] font-bold text-green">Conectar o número do Anotou</div>
            <p className="mt-1 text-sm text-muted">
              Funciona igual ao WhatsApp Web. Use um número só do Anotou, nunca o seu pessoal: o WhatsApp pode bloquear números que mandam mensagem automática.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            {(["qr", "codigo"] as const).map((m) => (
              <button
                key={m}
                onClick={() => {
                  setMode(m);
                  setQr(null);
                  setCode(null);
                }}
                className={`rounded-full border-[1.5px] px-3.5 py-1.5 text-sm font-semibold ${
                  mode === m ? "border-green bg-green text-lime" : "border-line bg-card text-ink hover:border-green"
                }`}
              >
                {m === "qr" ? "QR Code" : "Código pelo número"}
              </button>
            ))}
          </div>
          {mode === "codigo" && (
            <label className="block">
              <span className="mb-1 block text-[12px] font-semibold uppercase tracking-wide text-muted">Número do Anotou (com DDD)</span>
              <input className={`${inputClass} max-w-xs`} type="tel" inputMode="tel" placeholder="(11) 98888-7777" value={number} onChange={(e) => setNumber(e.target.value)} />
            </label>
          )}

          {qr && (
            <div className="flex flex-col items-start gap-2">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={qr} alt="QR Code para conectar o WhatsApp" className="h-64 w-64 rounded-box border border-line bg-white p-2 [image-rendering:pixelated]" />
              <span className="text-[13px] text-muted">Esperando você escanear… o QR Code se renova sozinho.</span>
            </div>
          )}
          {code && (
            <div>
              <div className="num rounded-box border border-line bg-white px-4 py-3 text-center text-[28px] font-bold tracking-[0.25em] text-green">{code}</div>
              <span className="mt-1 block text-[13px] text-muted">Esperando você digitar o código no celular…</span>
            </div>
          )}

          <ol className="list-decimal space-y-1 pl-5 text-sm text-ink/80">
            <li>No celular do número do Anotou, abra o WhatsApp.</li>
            <li>
              Toque em <b>⋮</b> (Android) ou <b>Configurações</b> (iPhone) e depois em <b>Aparelhos conectados</b> &gt; <b>Conectar um aparelho</b>.
            </li>
            <li>{mode === "qr" ? "Aponte a câmera para o QR Code acima." : "Toque em “Conectar com número de telefone” e digite o código acima."}</li>
          </ol>

          <Button variant="primary" className="h-10" disabled={busy || (mode === "codigo" && number.replace(/\D/g, "").length < 10)} onClick={connect}>
            {busy ? "Gerando…" : qr || code ? "Gerar de novo" : mode === "qr" ? "Mostrar QR Code" : "Gerar código"}
          </Button>
        </div>
      )}
    </div>
  );
}

/* ------------------------------ Leads ------------------------------ */

type Filter = "todos" | "testando" | "semana" | "acabou" | "quentes" | "hoje" | "assinou";

const FILTERS: { id: Filter; label: string; test: (l: Lead) => boolean }[] = [
  { id: "todos", label: "Todos", test: () => true },
  { id: "testando", label: "Em teste", test: (l) => situation(l).kind === "testando" },
  {
    id: "semana",
    label: "Acaba esta semana",
    test: (l) => {
      const s = situation(l);
      return s.kind === "testando" && s.daysLeft <= 7;
    },
  },
  { id: "acabou", label: "Acabou e não assinou", test: (l) => situation(l).kind === "acabou" },
  {
    id: "quentes",
    label: "Usou muito e não assinou",
    test: (l) => situation(l).kind !== "assinou" && situation(l).kind !== "reembolsou" && usedALot(l) && l.followup !== "nao_quer",
  },
  { id: "hoje", label: "Contato para hoje", test: (l) => !!l.next_contact && l.next_contact <= todayKey() },
  { id: "assinou", label: "Assinaram", test: (l) => situation(l).kind === "assinou" },
];

/** Ordem: contato marcado para hoje, depois quem está mais perto do fim do teste. */
function urgency(l: Lead) {
  const s = situation(l);
  const contact = l.next_contact && l.next_contact <= todayKey() ? -1000 : 0;
  if (s.kind === "testando") return contact + s.daysLeft;
  if (s.kind === "acabou") return contact + 30 + s.daysAgo;
  return contact + 10000;
}

function Leads({ leads, onUpdate, onReload }: { leads: Lead[]; onUpdate: (email: string, p: LeadPatch) => void; onReload: () => void }) {
  const [filter, setFilter] = useState<Filter>("todos");
  const [q, setQ] = useState("");
  const counts = useMemo(() => Object.fromEntries(FILTERS.map((f) => [f.id, leads.filter(f.test).length])), [leads]);
  const shown = useMemo(() => {
    const f = FILTERS.find((x) => x.id === filter)!;
    const term = q.trim().toLowerCase();
    const digits = term.replace(/\D/g, "");
    return leads
      .filter(f.test)
      .filter(
        (l) =>
          !term ||
          [l.name, l.email, l.business, l.segment].some((v) => v.toLowerCase().includes(term)) ||
          (digits.length >= 3 && l.phone.includes(digits)),
      )
      .sort((a, b) => urgency(a) - urgency(b));
  }, [leads, filter, q]);

  return (
    <div>
      <div className="mb-4 flex flex-wrap gap-2">
        {FILTERS.map((f) => (
          <button
            key={f.id}
            onClick={() => setFilter(f.id)}
            className={`rounded-full border-[1.5px] px-3.5 py-1.5 text-sm font-semibold ${
              filter === f.id ? "border-green bg-green text-lime" : "border-line bg-card text-ink hover:border-green"
            }`}
          >
            {f.label} <span className={filter === f.id ? "text-lime/80" : "text-muted"}>{counts[f.id]}</span>
          </button>
        ))}
      </div>
      <div className="mb-4 flex flex-wrap gap-2">
        <input
          className={`${inputClass} max-w-sm flex-1`}
          placeholder="Buscar por nome, e-mail, WhatsApp ou negócio"
          value={q}
          onChange={(e) => setQ(e.target.value)}
        />
        <Button variant="ghost" onClick={() => exportLeads(shown).catch(() => {})}>
          Baixar planilha ({shown.length})
        </Button>
      </div>
      {shown.length === 0 ? (
        <Empty>{leads.length ? "Ninguém nesse filtro." : "Ainda ninguém começou o teste grátis."}</Empty>
      ) : (
        <ul className="space-y-3">
          {shown.map((l) => (
            <LeadCard key={l.email} lead={l} onUpdate={(p) => onUpdate(l.email, p)} onReload={onReload} />
          ))}
        </ul>
      )}
    </div>
  );
}

function badgeClass(kind: ReturnType<typeof situation>["kind"], urgent: boolean) {
  if (kind === "assinou") return "bg-leaf/10 text-leaf border-leaf/30";
  if (kind === "acabou" || kind === "reembolsou") return "bg-brick/5 text-brick border-brick/30";
  return urgent ? "bg-lime text-green border-lime-dark" : "bg-card text-green border-line";
}

function LeadCard({ lead: l, onUpdate, onReload }: { lead: Lead; onUpdate: (p: LeadPatch) => void; onReload: () => void }) {
  const [open, setOpen] = useState(false);
  const [notes, setNotes] = useState(l.notes);
  const s = situation(l);
  const urgent = s.kind === "testando" && s.daysLeft <= 7;
  const contactDue = !!l.next_contact && l.next_contact <= todayKey();
  const day = trialDay(l);

  return (
    <li className={`rounded-box border bg-card ${contactDue ? "border-green" : "border-line"}`}>
      <div className="grid gap-3 p-4 md:grid-cols-[1.3fr_1.2fr_auto] md:items-center">
        <div className="min-w-0">
          <div className="flex flex-wrap items-baseline gap-x-2">
            <span className="text-[16px] font-bold">{l.name || l.email}</span>
            <span className="text-sm text-muted">
              {[l.business, l.segment].filter(Boolean).join(" · ")}
            </span>
          </div>
          <div className="mt-0.5 truncate text-sm text-muted">
            {l.phone ? phoneLabel(l.phone) : "sem WhatsApp"} · {l.email}
          </div>
        </div>

        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <span className={`rounded-full border px-2.5 py-0.5 text-[12.5px] font-bold ${badgeClass(s.kind, urgent)}`}>{situationLabel(s)}</span>
            {s.kind === "testando" && <span className="text-[12.5px] text-muted">dia {day} de 30</span>}
            {contactDue && <span className="rounded-full bg-green px-2.5 py-0.5 text-[12.5px] font-bold text-lime">Contato hoje</span>}
          </div>
          <div className="mt-1 text-sm text-ink/80">
            <b className="num">{l.sales_count}</b> {l.sales_count === 1 ? "venda anotada" : "vendas anotadas"} · <b className="num">{l.days_used}</b>{" "}
            {l.days_used === 1 ? "dia" : "dias"} com venda · último acesso {ago(l.last_seen)}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 md:justify-end">
          <select
            aria-label="Situação do contato"
            className="h-10 rounded-box border border-line bg-white px-2 text-sm font-semibold"
            value={l.followup}
            onChange={(e) => onUpdate({ followup: e.target.value as Followup })}
          >
            {(Object.keys(FOLLOWUP_LABEL) as Followup[]).map((k) => (
              <option key={k} value={k}>
                {FOLLOWUP_LABEL[k]}
              </option>
            ))}
          </select>
          {l.phone && (
            <a
              href={whatsappLink(l, manualMessage(l))}
              target="_blank"
              rel="noreferrer"
              onClick={() => l.followup === "novo" && onUpdate({ followup: "mensagem_enviada" })}
              className="inline-flex h-10 items-center gap-1.5 rounded-box bg-[#1f8f4e] px-3 text-sm font-bold text-white hover:bg-[#187540]"
            >
              <WhatsIcon /> WhatsApp
            </a>
          )}
          <button
            onClick={() => setOpen(!open)}
            className="h-10 rounded-box border border-line px-3 text-sm font-semibold text-green hover:border-green"
            aria-expanded={open}
          >
            {open ? "Fechar" : "Detalhes"}
          </button>
        </div>
      </div>

      {open && (
        <div className="grid gap-4 border-t border-line p-4 md:grid-cols-2">
          <div className="space-y-3">
            <label className="block">
              <span className="mb-1 block text-[12px] font-semibold uppercase tracking-wide text-muted">Anotações</span>
              <textarea
                className="min-h-24 w-full rounded-box border border-line bg-white p-3 text-[15px] outline-none focus:border-ink"
                value={notes}
                placeholder="Ex.: achou caro, voltar a falar em janeiro"
                onChange={(e) => setNotes(e.target.value)}
                onBlur={() => notes !== l.notes && onUpdate({ notes })}
              />
            </label>
            <label className="block">
              <span className="mb-1 block text-[12px] font-semibold uppercase tracking-wide text-muted">Próximo contato</span>
              <input
                type="date"
                className={`${inputClass} max-w-[200px]`}
                value={l.next_contact ?? ""}
                onChange={(e) => onUpdate({ next_contact: e.target.value || null })}
              />
            </label>
          </div>
          <div className="space-y-2 text-sm">
            <Info label="Teste">
              {new Date(l.trial_start).toLocaleDateString("pt-BR")} a {new Date(l.trial_end).toLocaleDateString("pt-BR")}
            </Info>
            <Info label="Uso">
              {l.sales_count} vendas, {l.days_used} dias com venda, {l.products_count} produtos, última venda {ago(l.last_sale_at)}
            </Info>
            <Info label="Automáticas">
              {l.opted_out
                ? "Pediu para não receber mais"
                : !l.consent
                  ? "Não aceitou mensagens automáticas no cadastro (só contato manual)"
                  : `${l.messages_sent} enviadas${l.last_message_at ? `, última ${ago(l.last_message_at)}` : ""}`}
            </Info>
            {l.paid_email && <Info label="Pagou com o e-mail">{l.paid_email} (ligado pelo WhatsApp)</Info>}
            {s.kind !== "assinou" && <GrantButtons email={l.email} onDone={onReload} />}
            {l.consent && !l.opted_out && s.kind !== "assinou" && (
              <label className="flex items-center gap-2 pt-1 font-semibold">
                <input type="checkbox" className="h-4 w-4 accent-[#17402f]" checked={l.paused} onChange={(e) => onUpdate({ paused: e.target.checked })} />
                Pausar as mensagens automáticas desta pessoa
              </label>
            )}
          </div>
        </div>
      )}
    </li>
  );
}

/** Para quem pagou com outro e-mail (ou combinou com você): libera a conta do teste na hora. */
function GrantButtons({ email, onDone }: { email: string; onDone: () => void }) {
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [confirm, setConfirm] = useState<12 | 6 | null>(null);
  async function grant(months: 12 | 6) {
    setBusy(true);
    setMsg(null);
    try {
      const until = await disparos.grantAccess(email, months);
      setMsg({ ok: true, text: `Liberado até ${new Date(until).toLocaleDateString("pt-BR")}. A pessoa já pode usar.` });
      onDone();
    } catch (e) {
      setMsg({ ok: false, text: (e as Error).message });
    }
    setBusy(false);
    setConfirm(null);
  }
  return (
    <div className="rounded-box border border-dashed border-line p-3">
      <div className="text-[12px] font-semibold uppercase tracking-wide text-muted">Pagou com outro e-mail?</div>
      <p className="mt-0.5 text-[13px] text-muted">Confira o pagamento na Kiwify e libere esta conta:</p>
      {confirm ? (
        <div className="mt-2 flex flex-wrap items-center gap-2">
          <span className="text-sm font-semibold">Liberar {confirm === 12 ? "12 meses" : "6 meses"}?</span>
          <Button variant="primary" disabled={busy} onClick={() => grant(confirm)} className="h-9">
            {busy ? "Liberando…" : "Sim, liberar"}
          </Button>
          <Button variant="ghost" onClick={() => setConfirm(null)} className="h-9">
            Cancelar
          </Button>
        </div>
      ) : (
        <div className="mt-2 flex flex-wrap gap-2">
          <Button variant="ghost" className="h-9" onClick={() => setConfirm(12)}>
            Liberar anual (12 meses)
          </Button>
          <Button variant="ghost" className="h-9" onClick={() => setConfirm(6)}>
            Liberar semestral (6 meses)
          </Button>
        </div>
      )}
      {msg && <p className={`mt-2 text-sm ${msg.ok ? "text-leaf" : "text-brick"}`}>{msg.text}</p>}
    </div>
  );
}

function Info({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <span className="text-[12px] font-semibold uppercase tracking-wide text-muted">{label}: </span>
      {children}
    </div>
  );
}

function WhatsIcon() {
  return (
    <svg viewBox="0 0 24 24" className="h-4 w-4" fill="currentColor" aria-hidden>
      <path d="M12 2a10 10 0 0 0-8.6 15.1L2 22l5-1.3A10 10 0 1 0 12 2Zm0 18.2a8.2 8.2 0 0 1-4.2-1.2l-.3-.2-3 .8.8-2.9-.2-.3A8.2 8.2 0 1 1 12 20.2Zm4.5-6.1c-.2-.1-1.5-.7-1.7-.8s-.4-.1-.6.1-.7.8-.8 1-.3.2-.5.1a6.7 6.7 0 0 1-3.3-2.9c-.3-.4.3-.4.7-1.3.1-.2 0-.3 0-.4l-.8-1.8c-.2-.5-.4-.4-.6-.4h-.5a1 1 0 0 0-.7.3 3 3 0 0 0-.9 2.2 5.2 5.2 0 0 0 1.1 2.7 11.8 11.8 0 0 0 4.5 4c1.7.7 2.3.8 3.2.6a2.7 2.7 0 0 0 1.8-1.2 2.2 2.2 0 0 0 .2-1.2c-.1-.1-.3-.2-.5-.3Z" />
    </svg>
  );
}

/* --------------------------- Mensagens ---------------------------- */

function Messages() {
  const [steps, setSteps] = useState<Step[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  useEffect(() => {
    disparos.steps().then(setSteps, (e: Error) => setError(e.message));
  }, []);

  async function save(s: Omit<Step, "id"> & { id?: string }) {
    setError(null);
    try {
      const saved = await disparos.saveStep(s);
      setSteps((list) => {
        const rest = (list ?? []).filter((x) => x.id !== saved.id);
        return [...rest, saved].sort((a, b) => a.day - b.day || a.channel.localeCompare(b.channel));
      });
      return true;
    } catch (e) {
      setError((e as Error).message);
      return false;
    }
  }
  async function remove(id: string) {
    try {
      await disparos.deleteStep(id);
      setSteps((list) => list?.filter((s) => s.id !== id) ?? null);
    } catch (e) {
      setError((e as Error).message);
    }
  }

  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_300px]">
      <div>
        <ErrorNote message={error} />
        <p className="mb-4 text-sm text-muted">
          Cada mensagem sai sozinha no dia marcado. <b className="text-ink">Dia 1</b> é o dia do cadastro, <b className="text-ink">dia 30</b> é o último dia do teste e{" "}
          <b className="text-ink">dia 33</b> é 3 dias depois de acabar. Só vão para quem ainda não assinou e aceitou receber. Quem assina para de receber na hora.
        </p>
        {!steps ? (
          <p className="text-muted">Carregando…</p>
        ) : (
          <ol className="space-y-3">
            {steps.map((s) => (
              <StepCard key={s.id} step={s} onSave={save} onDelete={() => remove(s.id)} />
            ))}
          </ol>
        )}
        <div className="mt-4">
          {adding ? (
            <StepCard
              step={{ day: 35, channel: "whatsapp", subject: "", body: "", only_no_sales: false, active: true }}
              onSave={async (s) => {
                const ok = await save(s);
                if (ok) setAdding(false);
                return ok;
              }}
              onDelete={() => setAdding(false)}
              startOpen
            />
          ) : (
            <Button variant="primary" onClick={() => setAdding(true)}>
              + Nova mensagem
            </Button>
          )}
        </div>
      </div>
      <aside className="h-fit rounded-box border border-line bg-card p-4 text-sm lg:sticky lg:top-4">
        <h3 className="mb-2 font-bold text-green">Use no texto</h3>
        <ul className="space-y-1.5">
          {VARIABLES.map(([v, d]) => (
            <li key={v}>
              <code className="rounded bg-lime/40 px-1 font-mono text-[13px] text-green">{v}</code> <span className="text-muted">{d}</span>
            </li>
          ))}
        </ul>
        <p className="mt-3 text-muted">Os valores de faturamento e lucro saem iguais aos Relatórios da pessoa (lucro = faturamento menos o custo dos itens).</p>
      </aside>
    </div>
  );
}

function StepCard({
  step,
  onSave,
  onDelete,
  startOpen = false,
}: {
  step: Omit<Step, "id"> & { id?: string };
  onSave: (s: Omit<Step, "id"> & { id?: string }) => Promise<boolean>;
  onDelete: () => void;
  startOpen?: boolean;
}) {
  const [open, setOpen] = useState(startOpen);
  const [draft, setDraft] = useState(step);
  const [busy, setBusy] = useState(false);
  const dirty = JSON.stringify(draft) !== JSON.stringify(step);
  const set = (p: Partial<Step>) => setDraft((d) => ({ ...d, ...p }));
  const when =
    draft.day < 30 ? `${30 - draft.day} dias antes do fim` : draft.day === 30 ? "último dia do teste" : `${draft.day - 30} dias depois do fim`;

  return (
    <li className={`list-none rounded-box border bg-card ${draft.active ? "border-line" : "border-dashed border-line opacity-70"}`}>
      <button type="button" onClick={() => setOpen(!open)} className="flex w-full items-center gap-3 p-3.5 text-left">
        <span className="num grid h-11 w-11 shrink-0 place-items-center rounded-box bg-green text-[15px] font-bold text-lime">{draft.day}</span>
        <span className="min-w-0 flex-1">
          <span className="flex flex-wrap items-center gap-2">
            <span className={`rounded-full px-2 py-0.5 text-[12px] font-bold ${draft.channel === "whatsapp" ? "bg-[#1f8f4e]/10 text-[#1f8f4e]" : "bg-green/10 text-green"}`}>
              {draft.channel === "whatsapp" ? "WhatsApp" : "E-mail"}
            </span>
            <span className="text-[12.5px] text-muted">dia {draft.day} · {when}</span>
            {draft.only_no_sales && <span className="text-[12.5px] text-muted">· só quem não anotou venda</span>}
            {!draft.active && <span className="text-[12.5px] font-semibold text-brick">desligada</span>}
          </span>
          <span className="mt-0.5 block truncate text-[14.5px] font-semibold">{draft.channel === "email" ? draft.subject || "(sem assunto)" : draft.body.split("\n")[0] || "(vazia)"}</span>
        </span>
        <span className="text-sm font-semibold text-green">{open ? "Fechar" : "Editar"}</span>
      </button>
      {open && (
        <div className="space-y-3 border-t border-line p-3.5">
          <div className="flex flex-wrap gap-3">
            <label className="block">
              <span className="mb-1 block text-[12px] font-semibold uppercase tracking-wide text-muted">Dia</span>
              <input
                type="number"
                min={1}
                max={365}
                className={`${inputClass} w-24`}
                value={draft.day}
                onChange={(e) => set({ day: Math.max(1, Math.min(365, Number(e.target.value) || 1)) })}
              />
            </label>
            <label className="block">
              <span className="mb-1 block text-[12px] font-semibold uppercase tracking-wide text-muted">Canal</span>
              <select className={`${inputClass} w-40`} value={draft.channel} onChange={(e) => set({ channel: e.target.value as Step["channel"] })}>
                <option value="whatsapp">WhatsApp</option>
                <option value="email">E-mail</option>
              </select>
            </label>
          </div>
          {draft.channel === "email" && (
            <label className="block">
              <span className="mb-1 block text-[12px] font-semibold uppercase tracking-wide text-muted">Assunto</span>
              <input className={inputClass} value={draft.subject} onChange={(e) => set({ subject: e.target.value })} />
            </label>
          )}
          <label className="block">
            <span className="mb-1 block text-[12px] font-semibold uppercase tracking-wide text-muted">Mensagem</span>
            <textarea
              className="min-h-32 w-full rounded-box border border-line bg-white p-3 text-[15px] outline-none focus:border-ink"
              value={draft.body}
              onChange={(e) => set({ body: e.target.value })}
            />
          </label>
          <div className="flex flex-wrap gap-4 text-sm font-semibold">
            <label className="flex items-center gap-2">
              <input type="checkbox" className="h-4 w-4 accent-[#17402f]" checked={draft.only_no_sales} onChange={(e) => set({ only_no_sales: e.target.checked })} />
              Só para quem ainda não anotou nenhuma venda
            </label>
            <label className="flex items-center gap-2">
              <input type="checkbox" className="h-4 w-4 accent-[#17402f]" checked={draft.active} onChange={(e) => set({ active: e.target.checked })} />
              Ligada
            </label>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button
              variant="primary"
              disabled={busy || !draft.body.trim() || (!dirty && !!step.id)}
              onClick={async () => {
                setBusy(true);
                const ok = await onSave(draft);
                setBusy(false);
                if (ok && step.id) setOpen(false);
              }}
            >
              {busy ? "Salvando…" : "Salvar"}
            </Button>
            {step.id ? (
              <Button variant="danger" onClick={onDelete}>
                Apagar
              </Button>
            ) : (
              <Button variant="ghost" onClick={onDelete}>
                Cancelar
              </Button>
            )}
          </div>
        </div>
      )}
    </li>
  );
}

/* ---------------------------- Números ----------------------------- */

const pct = (a: number, b: number) => (b ? `${Math.round((a / b) * 100)}%` : "–");

function Numbers({ leads }: { leads: Lead[] }) {
  const kinds = leads.map((l) => situation(l).kind);
  const testing = kinds.filter((k) => k === "testando").length;
  const paid = kinds.filter((k) => k === "assinou").length;
  const ended = kinds.filter((k) => k === "acabou" || k === "reembolsou").length;
  const used = leads.filter((l) => l.sales_count > 0).length;

  const months = useMemo(() => {
    const map = new Map<string, { started: number; used: number; paid: number; closed: number }>();
    for (const l of leads) {
      const key = l.trial_start.slice(0, 7);
      const row = map.get(key) ?? { started: 0, used: 0, paid: 0, closed: 0 };
      const k = situation(l).kind;
      row.started++;
      if (l.sales_count > 0) row.used++;
      if (k === "assinou") row.paid++;
      if (k !== "testando") row.closed++;
      map.set(key, row);
    }
    return [...map.entries()].sort((a, b) => b[0].localeCompare(a[0]));
  }, [leads]);

  const cards = [
    { label: "Começaram o teste", value: String(leads.length) },
    { label: "Em teste agora", value: String(testing) },
    { label: "Usaram de verdade", value: String(used), note: `${pct(used, leads.length)} anotaram pelo menos 1 venda` },
    { label: "Assinaram", value: String(paid) },
    { label: "Conversão", value: pct(paid, paid + ended), note: "de quem já terminou o teste" },
  ];

  return (
    <div>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-5">
        {cards.map((c) => (
          <div key={c.label} className="rounded-box border border-line bg-card p-4">
            <div className="text-[12px] font-semibold uppercase tracking-wide text-muted">{c.label}</div>
            <div className="num mt-1 text-3xl font-semibold text-green">{c.value}</div>
            {c.note && <div className="mt-0.5 text-xs text-muted">{c.note}</div>}
          </div>
        ))}
      </div>
      <h2 className="mb-2 mt-8 font-bold text-green">Por mês em que começou o teste</h2>
      <div className="overflow-x-auto rounded-box border border-line bg-card">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-line text-left text-[12px] uppercase tracking-wide text-muted">
              <th className="p-3">Mês</th>
              <th className="p-3 text-right">Começaram</th>
              <th className="p-3 text-right">Usaram</th>
              <th className="p-3 text-right">Assinaram</th>
              <th className="p-3 text-right">Conversão</th>
            </tr>
          </thead>
          <tbody>
            {months.map(([key, r]) => (
              <tr key={key} className="border-b border-line last:border-0">
                <td className="p-3 font-semibold">{new Date(`${key}-15`).toLocaleDateString("pt-BR", { month: "long", year: "numeric" })}</td>
                <td className="num p-3 text-right">{r.started}</td>
                <td className="num p-3 text-right">{r.used}</td>
                <td className="num p-3 text-right">{r.paid}</td>
                <td className="num p-3 text-right font-semibold">{pct(r.paid, r.closed)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="mt-2 text-xs text-muted">Conversão = quem assinou, dividido por quem já terminou o teste (assinou ou não).</p>
    </div>
  );
}

/* --------------------------- Configurar --------------------------- */

function Settings() {
  const [cfg, setCfg] = useState<Config | null>(null);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    disparos.config().then(setCfg, (e: Error) => setError(e.message));
  }, []);
  if (!cfg) return error ? <ErrorNote message={error} /> : <p className="text-muted">Carregando…</p>;
  const set = (p: Partial<Config>) => {
    setSaved(false);
    setCfg({ ...cfg, ...p });
  };
  async function save() {
    setError(null);
    try {
      const { whatsapp_on, email_on, whatsapp_daily_limit, whatsapp_per_run, start_hour, end_hour } = cfg!;
      await disparos.saveConfig({ whatsapp_on, email_on, whatsapp_daily_limit, whatsapp_per_run, start_hour, end_hour });
      setSaved(true);
    } catch (e) {
      setError((e as Error).message);
    }
  }
  const num = (v: string, min: number, max: number) => Math.max(min, Math.min(max, Number(v) || 0));

  return (
    <div className="max-w-2xl space-y-6">
      <ErrorNote message={error} />
      <div className="rounded-box border border-line bg-card p-4 text-sm">
        <div className="text-[12px] font-semibold uppercase tracking-wide text-muted">Último envio automático</div>
        <div className="mt-1 font-semibold">
          {cfg.last_run_at ? new Date(cfg.last_run_at).toLocaleString("pt-BR") : "Ainda não rodou. Veja o passo a passo no README."}
        </div>
        {cfg.last_run_note && <div className="mt-0.5 text-muted">{cfg.last_run_note}</div>}
      </div>

      <section className="space-y-3">
        <h2 className="font-bold text-green">E-mail</h2>
        <label className="flex items-center gap-2 font-semibold">
          <input type="checkbox" className="h-4 w-4 accent-[#17402f]" checked={cfg.email_on} onChange={(e) => set({ email_on: e.target.checked })} />
          Mandar e-mails automáticos
        </label>
      </section>

      <section className="space-y-3">
        <h2 className="font-bold text-green">WhatsApp</h2>
        <p className="text-sm text-muted">
          Hoje o WhatsApp funciona com um toque, de graça: as mensagens do dia aparecem em <b className="text-ink">Enviar hoje</b>. Se um dia você ligar o envio sozinho
          (Z-API ou Evolution), estes limites valem: use um número só do Anotou, poucas por vez e só em horário comercial.
        </p>
        <label className="flex items-center gap-2 font-semibold">
          <input type="checkbox" className="h-4 w-4 accent-[#17402f]" checked={cfg.whatsapp_on} onChange={(e) => set({ whatsapp_on: e.target.checked })} />
          Mandar WhatsApp automático
        </label>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <NumField label="Máximo por dia" value={cfg.whatsapp_daily_limit} onChange={(v) => set({ whatsapp_daily_limit: num(v, 0, 300) })} />
          <NumField label="Por vez (a cada 10 min)" value={cfg.whatsapp_per_run} onChange={(v) => set({ whatsapp_per_run: num(v, 0, 4) })} />
          <NumField label="Começa às (h)" value={cfg.start_hour} onChange={(v) => set({ start_hour: num(v, 0, 23) })} />
          <NumField label="Para às (h)" value={cfg.end_hour} onChange={(v) => set({ end_hour: num(v, 1, 24) })} />
        </div>
      </section>

      <div className="flex items-center gap-3">
        <Button variant="primary" onClick={save}>
          Salvar
        </Button>
        {saved && <span className="text-sm font-semibold text-leaf">Salvo!</span>}
      </div>
    </div>
  );
}

function NumField({ label, value, onChange }: { label: string; value: number; onChange: (v: string) => void }) {
  return (
    <label className="block">
      <span className="mb-1 block text-[12px] font-semibold uppercase tracking-wide text-muted">{label}</span>
      <input type="number" className={inputClass} value={value} onChange={(e) => onChange(e.target.value)} />
    </label>
  );
}
