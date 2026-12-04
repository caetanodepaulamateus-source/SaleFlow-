// SaleFlow: recebe os avisos da Kiwify e atualiza a tabela "subscriptions".
//
// No Supabase: Edge Functions > "Deploy a new function" > "Via Editor",
// nome "kiwify-webhook", cole este arquivo e publique. Em Settings da função,
// desligue "Verify JWT" (a Kiwify não manda login). Em Edge Functions > Secrets,
// crie KIWIFY_KEY com uma senha qualquer, longa.
//
// Na Kiwify: Apps > Webhooks > URL:
//   https://<projeto>.supabase.co/functions/v1/kiwify-webhook?key=<KIWIFY_KEY>
// e marque os eventos de compra aprovada, assinatura renovada, atrasada,
// cancelada, reembolso e chargeback.

import { createClient } from "npm:@supabase/supabase-js@2";

type Json = Record<string, unknown>;
const get = (o: unknown, ...path: string[]): unknown =>
  path.reduce<unknown>((v, k) => (v && typeof v === "object" ? (v as Json)[k] : undefined), o);
const str = (v: unknown) => (typeof v === "string" ? v : v == null ? "" : String(v));

function addMonths(months: number) {
  const d = new Date();
  d.setMonth(d.getMonth() + months);
  return d.toISOString();
}

Deno.serve(async (req) => {
  if (req.method !== "POST") return new Response("ok");

  const key = new URL(req.url).searchParams.get("key");
  if (!key || key !== Deno.env.get("KIWIFY_KEY")) {
    return new Response("chave inválida", { status: 401 });
  }

  let body: Json;
  try {
    body = await req.json();
  } catch {
    return new Response("corpo inválido", { status: 400 });
  }
  // Algumas integrações mandam o pedido dentro de "order".
  const order = (get(body, "order") as Json) ?? body;

  const email = str(get(order, "Customer", "email") ?? get(order, "customer", "email")).trim().toLowerCase();
  if (!email) return new Response("sem e-mail", { status: 200 });

  const event = str(get(order, "webhook_event_type")).toLowerCase();
  const orderStatus = str(get(order, "order_status")).toLowerCase();
  const subStatus = str(get(order, "Subscription", "status")).toLowerCase();

  let status: string;
  if (event.includes("refund") || event.includes("chargeback") || ["refunded", "chargedback"].includes(orderStatus)) {
    status = "reembolsada";
  } else if (event.includes("canceled") || event.includes("cancelled") || subStatus === "canceled") {
    status = "cancelada";
  } else if (event.includes("late") || subStatus === "waiting_payment" || subStatus === "past_due") {
    status = "atrasada";
  } else if (event.includes("approved") || event.includes("renewed") || orderStatus === "paid" || subStatus === "active") {
    status = "ativa";
  } else {
    // Boleto/Pix gerado e ainda não pago, etc.: não muda nada.
    return new Response("ignorado", { status: 200 });
  }

  const planText = [
    get(order, "Subscription", "plan", "name"),
    get(order, "Subscription", "plan", "frequency"),
    get(order, "Product", "product_offer_name"),
    get(order, "Product", "product_name"),
  ]
    .map(str)
    .join(" ")
    .toLowerCase();
  const plan = /anual|annual|year/.test(planText) ? "anual" : /semest|semian|6/.test(planText) ? "semestral" : planText.trim();

  const next = str(get(order, "Subscription", "next_payment"));
  const periodEnd = next ? new Date(next).toISOString() : plan === "anual" ? addMonths(12) : addMonths(6);

  const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
  const row: Json = {
    email,
    status,
    plan,
    kiwify_order_id: str(get(order, "order_id")),
    updated_at: new Date().toISOString(),
  };
  // Só mexe no prazo quando entrou dinheiro (ou quando a Kiwify informa a próxima cobrança).
  if (status === "ativa" || next) row.current_period_end = periodEnd;

  // Código curto do pedido: o app usa para achar o e-mail da compra no cadastro.
  const ref = str(get(order, "order_ref"));
  if (ref) row.kiwify_order_ref = ref;

  let { error } = await db.from("subscriptions").upsert(row, { onConflict: "email" });
  // Se o liberar-acesso.sql ainda não foi rodado, a coluna não existe: grava sem ela.
  if (error && ref && /kiwify_order_ref/.test(error.message)) {
    delete row.kiwify_order_ref;
    ({ error } = await db.from("subscriptions").upsert(row, { onConflict: "email" }));
  }
  if (error) return new Response(error.message, { status: 500 });

  // Teste grátis: se a pessoa pagou com outro e-mail, libera a conta do teste quando o
  // WhatsApp da compra é o mesmo do cadastro. Sem o teste-gratis.sql, a função não existe e nada muda.
  const phone = str(get(order, "Customer", "mobile") ?? get(order, "Customer", "phone"));
  await db.rpc("link_purchase_to_trial", { p_buyer: email, p_phone: phone });

  return new Response("ok");
});
