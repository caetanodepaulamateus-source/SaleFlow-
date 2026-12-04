// Anotou: manda as mensagens automáticas do teste grátis (e-mail e WhatsApp).
//
// Roda sozinha a cada 10 minutos (veja o README, parte "Disparos automáticos").
// Cada vez que roda, pergunta ao banco o que já chegou no dia (função due_messages)
// e manda. O que foi enviado fica em "lead_messages", então nada sai duas vezes.
//
// No Supabase: Edge Functions > "Deploy a new function" > "Via Editor", nome "disparos",
// cole este arquivo e publique. Em Settings da função, desligue "Verify JWT".
// Em Edge Functions > Secrets, crie:
//   DISPAROS_KEY   uma senha qualquer, longa (vai no link do agendamento)
//   APP_URL        endereço do app, ex.: https://vendeuanotou.com.br/app/
//   RESEND_API_KEY chave da conta grátis do Resend (e-mails)
//   EMAIL_FROM     remetente, ex.: Anotou <oi@vendeuanotou.com.br>
// WhatsApp (não oficial), escolha UM:
//   Z-API:     ZAPI_INSTANCE, ZAPI_TOKEN e ZAPI_CLIENT_TOKEN
//   Evolution: EVOLUTION_URL, EVOLUTION_INSTANCE e EVOLUTION_KEY
//
// Para diminuir o risco de bloqueio do número: manda poucas mensagens de WhatsApp por vez
// (padrão 3), com 20 a 45 segundos entre uma e outra, só em horário comercial e com
// limite por dia (padrão 30). Dá para mudar tudo isso no app de disparos.

import { createClient } from "npm:@supabase/supabase-js@2";

type Due = {
  lead_email: string;
  name: string;
  phone: string;
  business: string;
  step_id: string;
  channel: "email" | "whatsapp";
  subject: string;
  body: string;
  trial_day: number;
  days_left: number;
  trial_end: string;
  sales_count: number;
  revenue: number;
  profit: number;
  opt_out_token: string;
};

type Config = {
  whatsapp_on: boolean;
  email_on: boolean;
  whatsapp_daily_limit: number;
  whatsapp_per_run: number;
  start_hour: number;
  end_hour: number;
};

const env = (k: string) => Deno.env.get(k) ?? "";
const brl = (v: number) => Number(v).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const firstName = (n: string) => n.trim().split(/\s+/)[0] || "tudo bem";
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

// Pagamento na Kiwify, com o e-mail da pessoa já preenchido (o mesmo da conta).
const ANUAL = "https://pay.kiwify.com.br/n3Nz5e0";
const SEMESTRAL = "https://pay.kiwify.com.br/10Kdnes";
const checkout = (url: string, email: string) => `${url}?email=${encodeURIComponent(email)}`;

/** Troca {nome}, {vendas} etc. pelos dados da pessoa. */
export function fill(text: string, d: Due, link: string) {
  const vars: Record<string, string> = {
    nome: firstName(d.name),
    negocio: d.business || "seu negócio",
    dias: String(d.days_left),
    fim: new Date(d.trial_end).toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" }),
    vendas: String(d.sales_count),
    faturamento: brl(d.revenue),
    lucro: brl(d.profit),
    link,
    link_anual: checkout(ANUAL, d.lead_email),
    link_semestral: checkout(SEMESTRAL, d.lead_email),
  };
  return text.replace(/\{(\w+)\}/g, (all, k: string) => vars[k.toLowerCase()] ?? all);
}

/** Hora de agora em Brasília (0 a 23). */
function hourInBrazil() {
  return Number(new Intl.DateTimeFormat("en-US", { hour: "numeric", hour12: false, timeZone: "America/Sao_Paulo" }).format(new Date())) % 24;
}

/** Início do dia de hoje em Brasília, em ISO. */
function startOfTodayInBrazil() {
  const day = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date()); // AAAA-MM-DD
  return new Date(`${day}T00:00:00-03:00`).toISOString();
}

/** Número com 55 na frente (Brasil), só dígitos. */
function waNumber(phone: string) {
  const d = phone.replace(/\D/g, "");
  return d.startsWith("55") && d.length >= 12 ? d : `55${d}`;
}

async function sendEmail(to: string, subject: string, text: string, optOut: string) {
  const key = env("RESEND_API_KEY");
  if (!key) throw new Error("RESEND_API_KEY não configurada");
  const body = `${text}\n\n—\nNão quer mais receber? ${optOut}`;
  const html = body
    .split("\n")
    .map((l) => l.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/(https?:\/\/\S+)/g, '<a href="$1">$1</a>'))
    .join("<br>");
  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      from: env("EMAIL_FROM") || "Anotou <onboarding@resend.dev>",
      to: [to],
      subject,
      text: body,
      html: `<div style="font-family:Arial,sans-serif;font-size:15px;line-height:1.5;color:#123326">${html}</div>`,
      headers: { "List-Unsubscribe": `<${optOut}>` },
    }),
  });
  if (!res.ok) throw new Error(`Resend ${res.status}: ${(await res.text()).slice(0, 200)}`);
}

async function sendWhatsapp(phone: string, text: string) {
  const number = waNumber(phone);
  if (env("ZAPI_INSTANCE")) {
    const url = `https://api.z-api.io/instances/${env("ZAPI_INSTANCE")}/token/${env("ZAPI_TOKEN")}/send-text`;
    const res = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json", "Client-Token": env("ZAPI_CLIENT_TOKEN") },
      body: JSON.stringify({ phone: number, message: text, delayTyping: 3 }),
    });
    if (!res.ok) throw new Error(`Z-API ${res.status}: ${(await res.text()).slice(0, 200)}`);
    return;
  }
  if (env("EVOLUTION_URL")) {
    const url = `${env("EVOLUTION_URL").replace(/\/$/, "")}/message/sendText/${env("EVOLUTION_INSTANCE")}`;
    const res = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json", apikey: env("EVOLUTION_KEY") },
      body: JSON.stringify({ number, text, delay: 3000 }),
    });
    if (!res.ok) throw new Error(`Evolution ${res.status}: ${(await res.text()).slice(0, 200)}`);
    return;
  }
  throw new Error("WhatsApp não configurado (Z-API ou Evolution)");
}

Deno.serve(async (req) => {
  const key = new URL(req.url).searchParams.get("key");
  if (!key || key !== env("DISPAROS_KEY")) return new Response("chave inválida", { status: 401 });

  const db = createClient(env("SUPABASE_URL"), env("SUPABASE_SERVICE_ROLE_KEY"));
  const appUrl = env("APP_URL") || "https://vendeuanotou.com.br/app/";
  const { data: cfgRow } = await db.from("disparos_config").select("*").eq("id", 1).maybeSingle();
  const cfg: Config = {
    whatsapp_on: true,
    email_on: true,
    whatsapp_daily_limit: 30,
    whatsapp_per_run: 3,
    start_hour: 9,
    end_hour: 19,
    ...(cfgRow ?? {}),
  };

  const { data, error } = await db.rpc("due_messages");
  if (error) return new Response(error.message, { status: 500 });
  const due = (data ?? []) as Due[];

  const log = (d: Due, ok: boolean, err = "") =>
    db.rpc("log_message", { p_email: d.lead_email, p_step: d.step_id, p_channel: d.channel, p_ok: ok, p_error: err });

  let emails = 0;
  let whats = 0;
  const notes: string[] = [];

  // E-mails: manda todos os que chegaram no dia.
  // Sem RESEND_API_KEY o e-mail fica desligado (nada é tentado nem marcado como erro).
  if (cfg.email_on && env("RESEND_API_KEY")) {
    for (const d of due.filter((x) => x.channel === "email")) {
      const link = `${appUrl}?utm_source=email&utm_campaign=teste-dia-${d.trial_day}`;
      const optOut = `${appUrl}?sair=${d.opt_out_token}`;
      try {
        await sendEmail(d.lead_email, fill(d.subject || "Anotou", d, link), fill(d.body, d, link), optOut);
        await log(d, true);
        emails++;
      } catch (e) {
        await log(d, false, String((e as Error).message ?? e));
        notes.push(`e-mail ${d.lead_email}: ${(e as Error).message}`);
      }
      await sleep(600); // o plano grátis do Resend aceita poucas mensagens por segundo
    }
  }

  // WhatsApp: poucas por vez, com intervalo, só em horário comercial e com limite diário.
  const hour = hourInBrazil();
  const inHours = hour >= cfg.start_hour && hour < cfg.end_hour;
  const pending = due.filter((x) => x.channel === "whatsapp");
  // Sem Z-API nem Evolution configuradas, o WhatsApp fica no modo manual: as mensagens
  // aparecem em "Enviar hoje" no app de disparos e você manda com um toque, do seu WhatsApp.
  const waAuto = !!(env("ZAPI_INSTANCE") || env("EVOLUTION_URL"));
  if (!waAuto) {
    if (pending.length) notes.push(`WhatsApp: ${pending.length} na lista "Enviar hoje"`);
  } else if (cfg.whatsapp_on && inHours && pending.length) {
    const { count } = await db
      .from("lead_messages")
      .select("id", { count: "exact", head: true })
      .eq("channel", "whatsapp")
      .eq("status", "enviado")
      .gte("sent_at", startOfTodayInBrazil());
    const room = Math.max(0, Math.min(cfg.whatsapp_per_run, cfg.whatsapp_daily_limit - (count ?? 0)));
    for (const d of pending.slice(0, room)) {
      if (whats > 0) await sleep(20000 + Math.floor(Math.random() * 25000));
      const link = `${appUrl}?utm_source=whatsapp&utm_campaign=teste-dia-${d.trial_day}`;
      try {
        await sendWhatsapp(d.phone, fill(d.body, d, link));
        await log(d, true);
        whats++;
      } catch (e) {
        await log(d, false, String((e as Error).message ?? e));
        notes.push(`WhatsApp ${d.lead_email}: ${(e as Error).message}`);
      }
    }
    if (room === 0) notes.push("WhatsApp: limite do dia atingido");
  } else if (pending.length && cfg.whatsapp_on && !inHours) {
    notes.push("WhatsApp: fora do horário, fica para depois");
  }

  const note = `${emails} e-mail(s), ${whats} WhatsApp${notes.length ? " · " + notes.join(" · ") : ""}`;
  await db.from("disparos_config").update({ last_run_at: new Date().toISOString(), last_run_note: note.slice(0, 500) }).eq("id", 1);
  return new Response(note);
});
