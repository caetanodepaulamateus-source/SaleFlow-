// Anotou: manda as mensagens automáticas do teste grátis (e-mail e WhatsApp).
//
// Roda sozinha a cada 10 minutos (veja o README, parte "Disparos automáticos").
// Cada vez que roda, pergunta ao banco o que já chegou no dia (função due_messages)
// e manda. O que foi enviado fica em "lead_messages", então nada sai duas vezes.
// Também atende a aba "Disparo agora" do app de disparos (envio na hora, com o login do dono).
//
// No Supabase: Edge Functions > "Deploy a new function" > "Via Editor", nome "disparos",
// cole este arquivo e publique. Em Settings da função, desligue "Verify JWT".
// Em Edge Functions > Secrets, crie:
//   DISPAROS_KEY   opcional: o agendamento do README usa uma chave que o banco gera sozinho
//   APP_URL        endereço do app, ex.: https://vendeuanotou.com.br/app/
//   RESEND_API_KEY chave da conta grátis do Resend (e-mails)
//   EMAIL_FROM     remetente, ex.: Anotou <oi@vendeuanotou.com.br>
// WhatsApp (não oficial), escolha UM:
//   Z-API:     ZAPI_INSTANCE, ZAPI_TOKEN e ZAPI_CLIENT_TOKEN
//   Evolution: EVOLUTION_URL e EVOLUTION_KEY (EVOLUTION_INSTANCE opcional, padrão "anotou").
//              Grátis: veja "Conectar o WhatsApp de graça" no README; o QR Code se lê no app de disparos.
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

/* ---------------- Evolution API (conexão por QR Code) ---------------- */

const evoInstance = () => env("EVOLUTION_INSTANCE") || "anotou";

/** Chama a Evolution API. No plano grátis do Render o servidor pode estar dormindo: espera até 70 s. */
async function evo(path: string, init: RequestInit = {}) {
  const res = await fetch(`${env("EVOLUTION_URL").replace(/\/$/, "")}${path}`, {
    ...init,
    headers: { "Content-Type": "application/json", apikey: env("EVOLUTION_KEY"), ...(init.headers ?? {}) },
    signal: AbortSignal.timeout(70000),
  });
  const text = await res.text();
  let body: Record<string, unknown> = {};
  try {
    body = JSON.parse(text);
  } catch {
    /* resposta sem JSON */
  }
  return { ok: res.ok, status: res.status, body, text };
}

type WaState = "open" | "connecting" | "close" | "none";

/** Situação da conexão: open = conectado, none = instância ainda não criada. */
async function evoState(): Promise<WaState> {
  const r = await evo(`/instance/connectionState/${evoInstance()}`);
  if (r.status === 404) return "none";
  if (!r.ok) throw new Error(`Evolution ${r.status}: ${r.text.slice(0, 200)}`);
  const st = (r.body.instance as { state?: string } | undefined)?.state ?? (r.body.state as string | undefined);
  return st === "open" || st === "connecting" ? st : "close";
}

/** Pede o QR Code (cria a instância na primeira vez). Com número, devolve também o código de pareamento. */
async function evoConnect(number?: string) {
  let state = await evoState();
  if (state === "open") return { state };
  if (state === "none") {
    const c = await evo("/instance/create", {
      method: "POST",
      body: JSON.stringify({ instanceName: evoInstance(), integration: "WHATSAPP-BAILEYS", qrcode: !number }),
    });
    if (!c.ok) throw new Error(`Evolution ${c.status}: ${c.text.slice(0, 200)}`);
    state = "connecting";
  }
  const q = await evo(`/instance/connect/${evoInstance()}${number ? `?number=55${number.replace(/\D/g, "").replace(/^55(?=\d{10,11}$)/, "")}` : ""}`);
  if (!q.ok) throw new Error(`Evolution ${q.status}: ${q.text.slice(0, 200)}`);
  const b = q.body as { base64?: string; pairingCode?: string; qrcode?: { base64?: string }; instance?: { state?: string } };
  if (b.instance?.state === "open") return { state: "open" as WaState };
  return { state: "connecting" as WaState, qr: b.base64 ?? b.qrcode?.base64 ?? null, pairingCode: b.pairingCode ?? null };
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
    const url = `${env("EVOLUTION_URL").replace(/\/$/, "")}/message/sendText/${evoInstance()}`;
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

// O app de disparos chama esta função direto do navegador (aba "Disparo agora").
const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...CORS, "Content-Type": "application/json" } });

/** Chave pública do projeto (a antiga "anon" ou a nova "publishable"). */
function publicKey() {
  if (env("SUPABASE_ANON_KEY")) return env("SUPABASE_ANON_KEY");
  try {
    return Object.values(JSON.parse(env("SUPABASE_PUBLISHABLE_KEYS") || "{}"))[0] as string;
  } catch {
    return "";
  }
}

/** Qual WhatsApp está ligado ("" = nenhum). */
const waProvider = () => (env("ZAPI_INSTANCE") ? "Z-API" : env("EVOLUTION_URL") ? "Evolution" : "");

/**
 * "Disparo agora": envio na hora, pelo app de disparos, com o login do dono.
 * Usa o mesmo sendWhatsapp das mensagens automáticas: se o teste chega, as automáticas chegam.
 *   { action: "status" }                          -> { whatsapp: "Z-API" | "Evolution" | "" }
 *   { action: "send", phone, text, lead_email? }  -> { ok: true } ou { error }
 * Aba "Conectar WhatsApp" (Evolution API):
 *   { action: "wa_state" }            -> { configured, state }
 *   { action: "wa_connect", number? } -> { state, qr?, pairingCode? }
 *   { action: "wa_logout" }           -> { ok: true }
 */
async function manual(req: Request) {
  const auth = req.headers.get("Authorization") ?? "";
  const user = createClient(env("SUPABASE_URL"), publicKey(), { global: { headers: { Authorization: auth } } });
  const { data: admin } = await user.rpc("is_admin");
  if (admin !== true) return json({ error: "Só a conta do dono do Anotou pode disparar." }, 403);

  let input: { action?: string; phone?: string; text?: string; lead_email?: string; number?: string };
  try {
    input = await req.json();
  } catch {
    return json({ error: "Pedido inválido." }, 400);
  }
  if (input.action === "status") return json({ whatsapp: waProvider() });
  if (input.action?.startsWith("wa_")) {
    if (!env("EVOLUTION_URL")) return json({ configured: false, state: "none" });
    try {
      if (input.action === "wa_state") return json({ configured: true, state: await evoState() });
      if (input.action === "wa_connect") return json({ configured: true, ...(await evoConnect(input.number)) });
      if (input.action === "wa_logout") {
        await evo(`/instance/logout/${evoInstance()}`, { method: "DELETE" });
        return json({ ok: true });
      }
    } catch (e) {
      const msg = String((e as Error).message ?? e);
      return json({ error: /timed? ?out|abort/i.test(msg) ? "O servidor do WhatsApp não respondeu. Tente de novo em 1 minuto (ele pode estar acordando)." : msg }, 502);
    }
  }
  if (input.action !== "send") return json({ error: "Ação desconhecida." }, 400);

  const phone = String(input.phone ?? "").replace(/\D/g, "");
  const text = String(input.text ?? "").trim();
  if (phone.length < 10) return json({ error: "Número inválido: coloque com DDD." }, 400);
  if (!text) return json({ error: "Escreva a mensagem." }, 400);
  if (!waProvider()) return json({ error: "WhatsApp automático ainda não está ligado (falta a Z-API ou a Evolution)." }, 400);

  try {
    await sendWhatsapp(phone, text);
  } catch (e) {
    return json({ error: String((e as Error).message ?? e) }, 502);
  }
  // Se foi para um lead, entra no histórico dele (e conta no limite do dia).
  if (input.lead_email) {
    const db = createClient(env("SUPABASE_URL"), env("SUPABASE_SERVICE_ROLE_KEY"));
    await db.from("lead_messages").insert({ lead_email: input.lead_email, channel: "whatsapp", status: "enviado", error: "manual" });
  }
  return json({ ok: true });
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  if (req.method === "POST" && req.headers.get("Authorization")?.startsWith("Bearer ") && !new URL(req.url).searchParams.get("key")) {
    return manual(req);
  }
  const key = new URL(req.url).searchParams.get("key");
  const db = createClient(env("SUPABASE_URL"), env("SUPABASE_SERVICE_ROLE_KEY"));
  // Vale a DISPAROS_KEY ou a chave que o próprio banco gerou (tabela disparos_cron, veja o README).
  let allowed = !!key && !!env("DISPAROS_KEY") && key === env("DISPAROS_KEY");
  if (!allowed && key) {
    const { data } = await db.from("disparos_cron").select("key").eq("id", 1).maybeSingle();
    allowed = !!data && String(data.key) === key;
  }
  if (!allowed) return new Response("chave inválida", { status: 401 });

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

  // Mantém o servidor da Evolution acordado (plano grátis do Render dorme sem visitas) e avisa se caiu.
  if (env("EVOLUTION_URL")) {
    try {
      const st = await evoState();
      if (st !== "open") notes.push("WhatsApp desconectado: conecte de novo em Disparos > Conectar WhatsApp");
    } catch {
      notes.push("servidor do WhatsApp não respondeu");
    }
  }

  const note = `${emails} e-mail(s), ${whats} WhatsApp${notes.length ? " · " + notes.join(" · ") : ""}`;
  await db.from("disparos_config").update({ last_run_at: new Date().toISOString(), last_run_note: note.slice(0, 500) }).eq("id", 1);
  return new Response(note);
});
