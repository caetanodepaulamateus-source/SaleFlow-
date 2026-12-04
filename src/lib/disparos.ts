// App de disparos: leads do teste grátis, mensagens automáticas e follow-up.
// Com Supabase lê e grava no banco (só a conta do dono consegue). Sem Supabase
// usa dados de exemplo, para ver como fica.

import { saveFile } from "./save-file";
import { supabase } from "./supabase";

export type Followup = "novo" | "mensagem_enviada" | "respondeu" | "vai_assinar" | "nao_quer";

export const FOLLOWUP_LABEL: Record<Followup, string> = {
  novo: "Não contatado",
  mensagem_enviada: "Mensagem enviada",
  respondeu: "Respondeu",
  vai_assinar: "Vai assinar",
  nao_quer: "Não quer",
};

export type Lead = {
  email: string;
  name: string;
  phone: string;
  business: string;
  segment: string;
  consent: boolean;
  trial_start: string;
  trial_end: string;
  last_seen: string | null;
  followup: Followup;
  next_contact: string | null; // AAAA-MM-DD
  notes: string;
  paused: boolean;
  opted_out: boolean;
  created_at: string;
  sub_status: string | null;
  sub_plan: string | null;
  sales_count: number;
  days_used: number;
  products_count: number;
  last_sale_at: string | null;
  messages_sent: number;
  last_message_at: string | null;
  /** E-mail usado na compra, quando é diferente do e-mail do teste (ligado pelo WhatsApp). */
  paid_email?: string | null;
};

export type Step = {
  id: string;
  day: number;
  channel: "email" | "whatsapp";
  subject: string;
  body: string;
  only_no_sales: boolean;
  active: boolean;
};

export type Config = {
  whatsapp_on: boolean;
  email_on: boolean;
  whatsapp_daily_limit: number;
  whatsapp_per_run: number;
  start_hour: number;
  end_hour: number;
  last_run_at: string | null;
  last_run_note: string;
};

/** Mensagem de WhatsApp que já chegou no dia e ainda não foi enviada ("Enviar hoje"). */
export type Due = {
  lead_email: string;
  name: string;
  phone: string;
  business: string;
  step_id: string;
  body: string;
  trial_day: number;
  days_left: number;
  trial_end: string;
  sales_count: number;
  revenue: number;
  profit: number;
};

export type LeadPatch = Partial<Pick<Lead, "followup" | "next_contact" | "notes" | "paused">>;

/** Situação da pessoa: em teste, teste acabou ou já assinou. */
export type Situation =
  | { kind: "testando"; daysLeft: number }
  | { kind: "acabou"; daysAgo: number }
  | { kind: "assinou"; plan: string }
  | { kind: "reembolsou" };

const DAY = 864e5;

export function situation(l: Lead, now = Date.now()): Situation {
  if (l.sub_status === "reembolsada") return { kind: "reembolsou" };
  if (l.sub_status && l.sub_status !== "teste") return { kind: "assinou", plan: l.sub_plan ?? "" };
  const end = new Date(l.trial_end).getTime();
  if (end > now) return { kind: "testando", daysLeft: Math.max(1, Math.ceil((end - now) / DAY)) };
  return { kind: "acabou", daysAgo: Math.floor((now - end) / DAY) };
}

export function situationLabel(s: Situation) {
  switch (s.kind) {
    case "testando":
      return s.daysLeft === 1 ? "Teste acaba hoje" : `Teste: faltam ${s.daysLeft} dias`;
    case "acabou":
      return s.daysAgo === 0 ? "Teste acabou hoje" : `Teste acabou há ${s.daysAgo} ${s.daysAgo === 1 ? "dia" : "dias"}`;
    case "assinou":
      return `Assinou${s.plan ? ` (${s.plan})` : ""}`;
    case "reembolsou":
      return "Pediu reembolso";
  }
}

/** Dia do teste hoje (1 = dia do cadastro). */
export const trialDay = (l: Lead, now = Date.now()) => Math.floor((now - new Date(l.trial_start).getTime()) / DAY) + 1;

export function ago(iso: string | null, now = Date.now()) {
  if (!iso) return "nunca";
  const d = Math.floor((now - new Date(iso).getTime()) / DAY);
  if (d <= 0) return "hoje";
  if (d === 1) return "ontem";
  return `há ${d} dias`;
}

export const todayKey = () => new Date().toLocaleDateString("en-CA");

/** Usou "bastante" o app: pelo menos 5 vendas anotadas. */
export const usedALot = (l: Lead) => l.sales_count >= 5;

export function phoneLabel(p: string) {
  const d = p.replace(/\D/g, "").replace(/^55(?=\d{10,11}$)/, "");
  if (d.length === 11) return `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}`;
  if (d.length === 10) return `(${d.slice(0, 2)}) ${d.slice(2, 6)}-${d.slice(6)}`;
  return p;
}

/** Abre a conversa no WhatsApp (o seu, no celular ou no computador) com a mensagem pronta. */
export function whatsappLink(l: Lead, text: string) {
  const d = l.phone.replace(/\D/g, "");
  const number = d.startsWith("55") && d.length >= 12 ? d : `55${d}`;
  return `https://wa.me/${number}?text=${encodeURIComponent(text)}`;
}

/** Mensagem pronta para o contato manual, de acordo com a situação. */
export function manualMessage(l: Lead) {
  const nome = l.name.trim().split(/\s+/)[0] || "tudo bem";
  const s = situation(l);
  const vendas = l.sales_count ? ` Vi que você já anotou ${l.sales_count} vendas.` : "";
  if (s.kind === "testando")
    return `Oi, ${nome}! Aqui é o Mateus, do Anotou.${vendas} Como está sendo o teste? Posso te ajudar em alguma coisa?`;
  if (s.kind === "acabou")
    return `Oi, ${nome}! Aqui é o Mateus, do Anotou. Seu teste acabou, mas suas vendas continuam guardadas.${vendas} Quer continuar? Posso te ajudar a escolher o plano.`;
  return `Oi, ${nome}! Aqui é o Mateus, do Anotou. Tudo certo com o app?`;
}

const APP_URL = "https://vendeuanotou.com.br/app/";
const CHECKOUT_ANUAL = "https://pay.kiwify.com.br/n3Nz5e0";
const CHECKOUT_SEMESTRAL = "https://pay.kiwify.com.br/10Kdnes";
const brl = (v: number) => Number(v).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

/** Troca {nome}, {vendas} etc. pelos dados da pessoa (igual ao envio automático). */
export function fillMessage(d: Due) {
  const withEmail = (url: string) => `${url}?email=${encodeURIComponent(d.lead_email)}`;
  const vars: Record<string, string> = {
    nome: d.name.trim().split(/\s+/)[0] || "tudo bem",
    negocio: d.business || "seu negócio",
    dias: String(d.days_left),
    fim: new Date(d.trial_end).toLocaleDateString("pt-BR"),
    vendas: String(d.sales_count),
    faturamento: brl(d.revenue),
    lucro: brl(d.profit),
    link: APP_URL,
    link_anual: withEmail(CHECKOUT_ANUAL),
    link_semestral: withEmail(CHECKOUT_SEMESTRAL),
  };
  return d.body.replace(/\{(\w+)\}/g, (all, k: string) => vars[k.toLowerCase()] ?? all);
}

export function exportLeads(leads: Lead[]) {
  const head = ["nome", "whatsapp", "email", "negocio", "o_que_vende", "situacao", "inicio_teste", "fim_teste", "vendas_anotadas", "dias_com_venda", "produtos", "ultimo_acesso", "contato", "proximo_contato", "anotacoes", "aceitou_mensagens"];
  const rows = leads.map((l) => [
    l.name,
    phoneLabel(l.phone),
    l.email,
    l.business,
    l.segment,
    situationLabel(situation(l)),
    new Date(l.trial_start).toLocaleDateString("pt-BR"),
    new Date(l.trial_end).toLocaleDateString("pt-BR"),
    String(l.sales_count),
    String(l.days_used),
    String(l.products_count),
    l.last_seen ? new Date(l.last_seen).toLocaleDateString("pt-BR") : "",
    FOLLOWUP_LABEL[l.followup],
    l.next_contact ? l.next_contact.split("-").reverse().join("/") : "",
    l.notes,
    l.consent && !l.opted_out ? "sim" : "não",
  ]);
  const csv = "﻿" + [head, ...rows].map((r) => r.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(";")).join("\n");
  return saveFile(`leads-anotou-${todayKey()}.csv`, new Blob([csv], { type: "text/csv;charset=utf-8" }));
}

export const VARIABLES = [
  ["{nome}", "primeiro nome"],
  ["{negocio}", "nome do negócio"],
  ["{dias}", "dias que faltam"],
  ["{fim}", "data do fim do teste"],
  ["{vendas}", "vendas anotadas"],
  ["{faturamento}", "faturamento (como nos Relatórios)"],
  ["{lucro}", "lucro (faturamento menos custo)"],
  ["{link}", "link do app"],
  ["{link_anual}", "pagamento do plano anual (e-mail já preenchido)"],
  ["{link_semestral}", "pagamento do plano semestral (e-mail já preenchido)"],
] as const;

/* ------------------------------------------------------------------ */

export type DisparosApi = {
  demo: boolean;
  leads(): Promise<Lead[]>;
  updateLead(email: string, patch: LeadPatch): Promise<void>;
  steps(): Promise<Step[]>;
  saveStep(step: Omit<Step, "id"> & { id?: string }): Promise<Step>;
  deleteStep(id: string): Promise<void>;
  /** WhatsApp que já chegou no dia e ainda não saiu. */
  dueWhatsapp(): Promise<Due[]>;
  /** Marca como enviada (você mandou do seu WhatsApp). */
  markSent(email: string, stepId: string): Promise<void>;
  /** Libera (ou renova) o acesso da conta do teste: para quem pagou com outro e-mail. Devolve até quando. */
  grantAccess(email: string, months: 12 | 6): Promise<string>;
  config(): Promise<Config>;
  saveConfig(c: Partial<Config>): Promise<void>;
  /** Qual WhatsApp automático está ligado ("" = nenhum; null = função "disparos" não publicada). */
  sendStatus(): Promise<string | null>;
  /** "Disparo agora": manda o WhatsApp na hora, pelo mesmo caminho das automáticas. */
  sendNow(phone: string, text: string, leadEmail?: string): Promise<void>;
  /** Conexão do WhatsApp (Evolution API, por QR Code). */
  waState(): Promise<WaInfo>;
  /** Pede o QR Code (ou o código de pareamento, se passar o número). */
  waConnect(number?: string): Promise<WaInfo>;
  waLogout(): Promise<void>;
};

/** open = conectado; none = ainda não conectou nenhuma vez; configured = servidor da Evolution ligado. */
export type WaInfo = {
  configured: boolean;
  state: "open" | "connecting" | "close" | "none";
  qr?: string | null;
  pairingCode?: string | null;
};

/** Lê a mensagem de erro que a função "disparos" devolveu. */
async function functionError(error: unknown): Promise<Error> {
  const ctx = (error as { context?: Response }).context;
  if (ctx && typeof ctx.json === "function") {
    try {
      const body = await ctx.json();
      if (body?.error) return new Error(body.error);
    } catch {
      /* resposta sem JSON */
    }
  }
  return new Error((error as Error).message || "Não foi possível falar com a função de disparos.");
}

function check<T>(res: { data: T; error: { message: string } | null }): T {
  if (res.error) throw new Error(res.error.message);
  return res.data;
}

const STEP_FIELDS = "id, day, channel, subject, body, only_no_sales, active";

function supabaseApi(): DisparosApi {
  const db = supabase!;
  return {
    demo: false,
    async leads() {
      const rows = check(await db.rpc("admin_leads")) as Lead[];
      return rows.map((r) => ({
        ...r,
        sales_count: Number(r.sales_count),
        days_used: Number(r.days_used),
        products_count: Number(r.products_count),
        messages_sent: Number(r.messages_sent),
      }));
    },
    async updateLead(email, patch) {
      check(await db.from("leads").update(patch).eq("email", email));
    },
    async steps() {
      return check(await db.from("message_steps").select(STEP_FIELDS).order("day").order("channel")) as Step[];
    },
    async saveStep({ id, ...row }) {
      if (id) return check(await db.from("message_steps").update(row).eq("id", id).select(STEP_FIELDS).single()) as Step;
      return check(await db.from("message_steps").insert(row).select(STEP_FIELDS).single()) as Step;
    },
    async deleteStep(id) {
      check(await db.from("message_steps").delete().eq("id", id));
    },
    async dueWhatsapp() {
      const rows = check(await db.rpc("admin_due_whatsapp_list")) as Due[];
      return rows.map((r) => ({ ...r, sales_count: Number(r.sales_count), revenue: Number(r.revenue), profit: Number(r.profit) }));
    },
    async markSent(email, stepId) {
      check(await db.rpc("admin_mark_sent", { p_email: email, p_step: stepId }));
    },
    async grantAccess(email, months) {
      return check(await db.rpc("grant_access", { customer_email: email, months })) as string;
    },
    async config() {
      return check(await db.from("disparos_config").select("*").eq("id", 1).single()) as Config;
    },
    async saveConfig(c) {
      check(await db.from("disparos_config").update(c).eq("id", 1));
    },
    async sendStatus() {
      const { data, error } = await db.functions.invoke("disparos", { body: { action: "status" } });
      if (error) return null;
      return (data?.whatsapp as string) ?? "";
    },
    async sendNow(phone, text, leadEmail) {
      const { error } = await db.functions.invoke("disparos", { body: { action: "send", phone, text, lead_email: leadEmail } });
      if (error) throw await functionError(error);
    },
    async waState() {
      const { data, error } = await db.functions.invoke("disparos", { body: { action: "wa_state" } });
      if (error) throw await functionError(error);
      return data as WaInfo;
    },
    async waConnect(number) {
      const { data, error } = await db.functions.invoke("disparos", { body: { action: "wa_connect", number } });
      if (error) throw await functionError(error);
      return data as WaInfo;
    },
    async waLogout() {
      const { error } = await db.functions.invoke("disparos", { body: { action: "wa_logout" } });
      if (error) throw await functionError(error);
    },
  };
}

/* Dados de exemplo (sem Supabase). */

const iso = (daysFromNow: number) => new Date(Date.now() + daysFromNow * DAY).toISOString();
const dayKeyFromNow = (n: number) => new Date(Date.now() + n * DAY).toLocaleDateString("en-CA");

function sampleLead(p: Partial<Lead> & { start: number }): Lead {
  return {
    email: "",
    name: "",
    phone: "",
    business: "",
    segment: "",
    consent: true,
    trial_start: iso(p.start),
    trial_end: iso(p.start + 30),
    last_seen: null,
    followup: "novo",
    next_contact: null,
    notes: "",
    paused: false,
    opted_out: false,
    created_at: iso(p.start),
    sub_status: "teste",
    sub_plan: "teste",
    sales_count: 0,
    days_used: 0,
    products_count: 0,
    last_sale_at: null,
    messages_sent: 0,
    last_message_at: null,
    ...p,
  };
}

const SAMPLE_LEADS: Lead[] = [
  sampleLead({ start: -27, email: "ana.doces@gmail.com", name: "Ana Paula", phone: "21999991111", business: "Doces da Ana", segment: "Comida", last_seen: iso(0), sales_count: 64, days_used: 19, products_count: 14, messages_sent: 3, last_message_at: iso(-4) }),
  sampleLead({ start: -24, email: "joao.roupas@hotmail.com", name: "João Silva", phone: "11988887777", business: "JS Modas", segment: "Roupas", last_seen: iso(-1), sales_count: 31, days_used: 12, products_count: 40, messages_sent: 2, last_message_at: iso(-1), followup: "mensagem_enviada", next_contact: dayKeyFromNow(0) }),
  sampleLead({ start: -35, email: "carla.semijoias@gmail.com", name: "Carla Mendes", phone: "31977776666", business: "Brilho da Carla", segment: "Joias e semijoias", last_seen: iso(-5), sales_count: 48, days_used: 17, products_count: 52, messages_sent: 5, last_message_at: iso(-2), followup: "respondeu", notes: "Achou o anual caro. Ofereci o semestral, vai pensar até sexta.", next_contact: dayKeyFromNow(2) }),
  sampleLead({ start: -38, email: "pedro.lanches@gmail.com", name: "Pedro Rocha", phone: "41966665555", business: "Lanche do Pedro", segment: "Comida", last_seen: iso(-12), sales_count: 3, days_used: 2, products_count: 6, messages_sent: 6, last_message_at: iso(-5) }),
  sampleLead({ start: -10, email: "bia.cosmeticos@gmail.com", name: "Beatriz Lima", phone: "85955554444", business: "Bia Cosméticos", segment: "Revenda", last_seen: iso(0), sales_count: 22, days_used: 8, products_count: 30, messages_sent: 1, last_message_at: iso(-9) }),
  sampleLead({ start: -4, email: "marcos.cel@gmail.com", name: "Marcos Souza", phone: "11944443333", business: "MS Celulares", segment: "Eletrônicos", last_seen: iso(-3), sales_count: 0, days_used: 0, products_count: 2, messages_sent: 2, last_message_at: iso(-1) }),
  sampleLead({ start: -1, email: "luiza.boutique@gmail.com", name: "Luiza Ferreira", phone: "51933332222", business: "Boutique Luiza", segment: "Roupas", last_seen: iso(0), sales_count: 4, days_used: 1, products_count: 18, messages_sent: 1, last_message_at: iso(-1) }),
  sampleLead({ start: -45, email: "rafa.acai@gmail.com", name: "Rafael Costa", phone: "71922221111", business: "Açaí do Rafa", segment: "Comida", last_seen: iso(-2), sales_count: 120, days_used: 26, products_count: 9, messages_sent: 4, last_message_at: iso(-16), sub_status: "ativa", sub_plan: "anual", followup: "vai_assinar" }),
  sampleLead({ start: -60, email: "tania.presentes@gmail.com", name: "Tânia Alves", phone: "62911110000", business: "Tânia Presentes", segment: "Loja", last_seen: iso(-20), sales_count: 57, days_used: 21, products_count: 70, messages_sent: 5, last_message_at: iso(-25), sub_status: "ativa", sub_plan: "semestral" }),
  sampleLead({ start: -33, email: "gui.pet@gmail.com", name: "Guilherme Dias", phone: "19900009999", business: "Pet do Gui", segment: "Loja", last_seen: iso(-6), sales_count: 15, days_used: 7, products_count: 25, messages_sent: 4, last_message_at: iso(0), followup: "nao_quer", notes: "Vai voltar para o caderno. Tentar de novo em março.", paused: true }),
];

const SAMPLE_STEPS: Step[] = [
  { id: "s1", day: 1, channel: "email", subject: "Bem-vindo ao Anotou, {nome}!", body: "Oi, {nome}!\n\nSeu teste grátis do Anotou está ativo até {fim}. São 30 dias com tudo liberado.\n\nPara começar bem: cadastre 5 produtos que você mais vende e anote a primeira venda de hoje.\n\nAbrir o Anotou: {link}", only_no_sales: false, active: true },
  { id: "s2", day: 3, channel: "whatsapp", subject: "", body: "Oi, {nome}! Aqui é do Anotou. Vi que você ainda não anotou nenhuma venda. Quer ajuda para começar? É só tocar no + e escolher o produto.", only_no_sales: true, active: true },
  { id: "s3", day: 23, channel: "email", subject: "Faltam 7 dias do seu teste", body: "Oi, {nome}!\n\nSeu teste grátis acaba em {fim}. Até agora você anotou {vendas} vendas, com {faturamento} de faturamento e {lucro} de lucro.\n\nPara continuar com tudo isso, escolha um plano: {link}", only_no_sales: false, active: true },
  { id: "s4", day: 23, channel: "whatsapp", subject: "", body: "Oi, {nome}! Faltam 7 dias do seu teste do Anotou. Você já anotou {vendas} vendas e {faturamento} de faturamento. Para continuar depois do teste: {link}", only_no_sales: false, active: true },
  { id: "s5", day: 27, channel: "email", subject: "Faltam 3 dias do seu teste", body: "Oi, {nome}!\n\nFaltam 3 dias. Você já anotou {vendas} vendas e teve {lucro} de lucro no Anotou.\n\nAssinando, nada muda: suas vendas, produtos e metas continuam lá. {link}", only_no_sales: false, active: true },
  { id: "s6", day: 30, channel: "email", subject: "Seu teste acaba hoje: escolha seu plano", body: "Oi, {nome}!\n\nHoje é o último dia do seu teste grátis do Anotou. No mês você anotou {vendas} vendas, {faturamento} de faturamento e {lucro} de lucro.\n\nPara continuar usando, escolha um plano:\n\n• Anual: R$ 478,80 à vista no Pix ou em até 12x no cartão (só R$ 1,31 por dia): {link_anual}\n• Semestral: R$ 299,40 à vista no Pix ou em até 6x no cartão: {link_semestral}\n\nAssinando, nada muda: suas vendas, produtos e metas continuam lá. E você tem 7 dias de garantia.", only_no_sales: false, active: true },
  { id: "s7", day: 30, channel: "whatsapp", subject: "", body: "Oi, {nome}! Hoje é o último dia do seu teste grátis do Anotou. Você anotou {vendas} vendas e {lucro} de lucro no mês. Para continuar:\n\n• Anual: R$ 478,80 (até 12x) → {link_anual}\n• Semestral: R$ 299,40 (até 6x) → {link_semestral}\n\nSuas vendas ficam guardadas e você tem 7 dias de garantia.", only_no_sales: false, active: true },
  { id: "s8", day: 33, channel: "email", subject: "Suas vendas continuam guardadas", body: "Oi, {nome}!\n\nSeu teste acabou, mas nada foi apagado: suas {vendas} vendas, produtos e clientes continuam no Anotou.\n\nÉ só assinar para voltar de onde parou: {link}", only_no_sales: false, active: true },
  { id: "s9", day: 33, channel: "whatsapp", subject: "", body: "Oi, {nome}! Seu teste do Anotou acabou, mas suas vendas continuam guardadas. Quer continuar? {link}", only_no_sales: false, active: true },
  { id: "s10", day: 40, channel: "whatsapp", subject: "", body: "Oi, {nome}! Passando para saber: o que faltou para você continuar com o Anotou? Sua resposta me ajuda muito.", only_no_sales: false, active: true },
];

// QR de exemplo (um quadradinho), só para ver o layout no modo sem Supabase.
const SAMPLE_QR =
  "data:image/svg+xml;utf8," +
  encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 7 7" shape-rendering="crispEdges"><rect width="7" height="7" fill="#fff"/><path d="M0 0h3v3H0zM4 0h3v3H4zM0 4h3v3H0zM4 4h1v1H4zM6 5h1v2H6zM4 6h1v1H4z" fill="#123326"/></svg>');

function demoApi(): DisparosApi {
  let waAsked = 0;
  let waOpen = false;
  let leads = SAMPLE_LEADS.map((l) => ({ ...l }));
  let steps = SAMPLE_STEPS.map((s) => ({ ...s }));
  const sent = new Set<string>();
  let cfg: Config = {
    whatsapp_on: true,
    email_on: true,
    whatsapp_daily_limit: 30,
    whatsapp_per_run: 3,
    start_hour: 9,
    end_hour: 19,
    last_run_at: iso(-0.006),
    last_run_note: "2 e-mail(s), 1 WhatsApp",
  };
  return {
    demo: true,
    async leads() {
      return leads.map((l) => ({ ...l }));
    },
    async updateLead(email, patch) {
      leads = leads.map((l) => (l.email === email ? { ...l, ...patch } : l));
    },
    async steps() {
      return [...steps].sort((a, b) => a.day - b.day);
    },
    async saveStep(s) {
      const saved = { ...s, id: s.id ?? `s${Date.now()}` } as Step;
      steps = s.id ? steps.map((x) => (x.id === s.id ? saved : x)) : [...steps, saved];
      return saved;
    },
    async deleteStep(id) {
      steps = steps.filter((s) => s.id !== id);
    },
    async dueWhatsapp() {
      const pick = (email: string, stepId: string, revenue: number, profit: number): Due => {
        const l = leads.find((x) => x.email === email)!;
        const st = steps.find((x) => x.id === stepId)!;
        const now = Date.now();
        return {
          lead_email: l.email,
          name: l.name,
          phone: l.phone,
          business: l.business,
          step_id: st.id,
          body: st.body,
          // No exemplo, a pessoa está exatamente no dia da mensagem.
          trial_day: st.day,
          days_left: Math.max(0, 30 - st.day),
          trial_end: new Date(now + (30 - st.day) * DAY).toISOString(),
          sales_count: l.sales_count,
          revenue,
          profit,
        };
      };
      return [
        pick("ana.doces@gmail.com", "s7", 3180, 1844.4),
        pick("carla.semijoias@gmail.com", "s9", 2410, 1350),
        pick("joao.roupas@hotmail.com", "s4", 1520, 760),
        pick("marcos.cel@gmail.com", "s2", 0, 0),
      ].filter((d) => !sent.has(`${d.lead_email}|${d.step_id}`));
    },
    async markSent(email, stepId) {
      sent.add(`${email}|${stepId}`);
    },
    async grantAccess(email, months) {
      const until = iso(months * 30.4);
      leads = leads.map((l) => (l.email === email ? { ...l, sub_status: "ativa", sub_plan: months === 12 ? "anual" : "semestral" } : l));
      return until;
    },
    async config() {
      return { ...cfg };
    },
    async saveConfig(c) {
      cfg = { ...cfg, ...c };
    },
    async sendStatus() {
      return "Z-API";
    },
    async sendNow(phone, text) {
      if (phone.replace(/\D/g, "").length < 10) throw new Error("Número inválido: coloque com DDD.");
      if (!text.trim()) throw new Error("Escreva a mensagem.");
      await new Promise((r) => setTimeout(r, 700));
    },
    async waState() {
      // No exemplo, "escaneia" sozinho 6 segundos depois de pedir o QR Code.
      if (waAsked && Date.now() - waAsked > 6000) waOpen = true;
      return { configured: true, state: waOpen ? "open" : waAsked ? "connecting" : "none" };
    },
    async waConnect(number) {
      waAsked = Date.now();
      await new Promise((r) => setTimeout(r, 600));
      return number
        ? { configured: true, state: "connecting", pairingCode: "WZYE-H1YY" }
        : { configured: true, state: "connecting", qr: SAMPLE_QR };
    },
    async waLogout() {
      waOpen = false;
      waAsked = 0;
    },
  };
}

export const disparos: DisparosApi = supabase ? supabaseApi() : demoApi();
