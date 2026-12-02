import type { SupabaseClient } from "@supabase/supabase-js";
import type { Customer, PaidMethod, Payment, Product, Sale, Store } from "../types";

/* eslint-disable @typescript-eslint/no-explicit-any */

function check<T>(res: { data: T; error: { message: string } | null }): T {
  if (res.error) throw new Error(res.error.message);
  return res.data;
}

const round = (v: number) => Math.round(v * 100) / 100;

const rows = (res: { data: any[] | null; error: { message: string } | null }) => check(res) ?? [];

const toProduct = (r: any): Product => ({
  id: r.id,
  name: r.name,
  price: Number(r.price),
  cost: Number(r.cost),
  stock: r.stock,
  createdAt: r.created_at,
});

const toCustomer = (r: any): Customer => ({
  id: r.id,
  name: r.name,
  phone: r.phone ?? "",
  email: r.email ?? "",
  notes: r.notes ?? "",
  createdAt: r.created_at,
});

const toSale = (r: any): Sale => ({
  id: r.id,
  customerId: r.customer_id,
  customerName: r.customers?.name ?? null,
  payment: r.payment as Payment,
  subtotal: Number(r.subtotal),
  discount: Number(r.discount),
  total: Number(r.total),
  status: r.status,
  createdAt: r.created_at,
  items: (r.sale_items ?? []).map((i: any) => ({
    productId: i.product_id,
    productName: i.product_name,
    quantity: i.quantity,
    unitPrice: Number(i.unit_price),
    unitCost: Number(i.unit_cost),
  })),
  dueDate: r.due_date ?? null,
  paidAt: r.paid_at ?? null,
  paidWith: (r.paid_with as PaidMethod) ?? null,
});

const FIADO_HELP =
  "O fiado ainda não foi ligado no banco de dados. No Supabase, rode o arquivo supabase/fiado.sql no SQL Editor.";

export function supabaseStore(db: SupabaseClient): Store {
  return {
    mode: "supabase",

    async listProducts() {
      return rows(await db.from("products").select("*").order("name")).map(toProduct);
    },
    async saveProduct(p, id) {
      const row = { name: p.name, price: p.price, cost: p.cost, stock: p.stock };
      check(id ? await db.from("products").update(row).eq("id", id) : await db.from("products").insert(row));
    },
    async deleteProduct(id) {
      check(await db.from("products").delete().eq("id", id));
    },

    async listCustomers() {
      return rows(await db.from("customers").select("*").order("name")).map(toCustomer);
    },
    async saveCustomer(c, id) {
      const row = { name: c.name, phone: c.phone, email: c.email, notes: c.notes };
      if (id) {
        check(await db.from("customers").update(row).eq("id", id));
        return id;
      }
      return (check(await db.from("customers").insert(row).select("id").single()) as any).id as string;
    },
    async deleteCustomer(id) {
      check(await db.from("customers").delete().eq("id", id));
    },

    async listSales(from, to) {
      let q = db
        .from("sales")
        .select("*, customers(name), sale_items(*)")
        .order("created_at", { ascending: false });
      if (from) q = q.gte("created_at", from.toISOString());
      if (to) q = q.lt("created_at", to.toISOString());
      return rows(await q).map(toSale);
    },
    async createSale(s) {
      const res = await db.rpc("create_sale", {
        p_customer_id: s.customerId,
        p_payment: s.payment,
        p_discount: s.discount,
        p_items: s.items.map((i) => ({
          product_id: i.productId,
          quantity: i.quantity,
          unit_price: i.unitPrice,
        })),
      });
      if (res.error && /sales_payment_check/.test(res.error.message)) throw new Error(FIADO_HELP);
      const id = check(res) as string;
      if (s.payment === "fiado" && s.dueDate) {
        check(await db.from("sales").update({ due_date: s.dueDate }).eq("id", id));
      }
      return id;
    },
    async cancelSale(id) {
      check(await db.rpc("cancel_sale", { p_sale_id: id }));
    },

    async listFiado() {
      return rows(
        await db
          .from("sales")
          .select("*, customers(name), sale_items(*)")
          .eq("payment", "fiado")
          .order("created_at", { ascending: false }),
      ).map(toSale);
    },
    async setFiadoPaid(id, method) {
      const res = await db
        .from("sales")
        .update({ paid_at: method ? new Date().toISOString() : null, paid_with: method })
        .eq("id", id)
        .eq("payment", "fiado");
      if (res.error && /paid_(at|with)/.test(res.error.message)) throw new Error(FIADO_HELP);
      check(res);
    },

    async listClosings() {
      return rows(await db.from("cash_closings").select("*").order("day", { ascending: false })).map((r) => ({
        day: r.day,
        opening: Number(r.opening),
        expected: Number(r.expected),
        counted: Number(r.counted),
        totals: r.totals,
        salesCount: r.sales_count,
        cancelledCount: r.cancelled_count,
        note: r.note ?? "",
        closedAt: r.closed_at,
      }));
    },
    async saveClosing(c) {
      check(
        await db.from("cash_closings").upsert(
          {
            day: c.day,
            opening: c.opening,
            expected: c.expected,
            counted: c.counted,
            totals: c.totals,
            sales_count: c.salesCount,
            cancelled_count: c.cancelledCount,
            note: c.note,
            closed_at: c.closedAt,
          },
          { onConflict: "user_id,day" },
        ),
      );
    },
    async deleteClosing(day) {
      check(await db.from("cash_closings").delete().eq("day", day));
    },

    async getGoals() {
      const out: Record<string, number> = {};
      for (const r of rows(await db.from("goals").select("month, amount"))) out[r.month] = Number(r.amount);
      return out;
    },
    async saveGoal(month, amount) {
      check(
        amount > 0
          ? await db.from("goals").upsert({ month, amount }, { onConflict: "user_id,month" })
          : await db.from("goals").delete().eq("month", month),
      );
    },

    async getSettings() {
      const row = check(await db.from("profiles").select("business_name").maybeSingle()) as any;
      if (row?.business_name) return { businessName: row.business_name };
      // Primeiro acesso: usa o nome do negócio informado no cadastro.
      const { data } = await db.auth.getUser();
      return { businessName: String(data.user?.user_metadata?.business_name ?? "") };
    },
    async saveSettings(s) {
      const { data } = await db.auth.getUser();
      check(
        await db.from("profiles").upsert({ user_id: data.user?.id, business_name: s.businessName }),
      );
    },

    async importSales(list) {
      // Em lotes, para não estourar o tamanho de uma requisição.
      for (let k = 0; k < list.length; k += 200) {
        const batch = list.slice(k, k + 200);
        const saleRows = batch.map((s) => {
          const subtotal = round(s.items.reduce((t, i) => t + i.quantity * i.unitPrice, 0));
          const discount = round(Math.min(Math.max(s.discount, 0), subtotal));
          return {
            customer_id: s.customerId,
            payment: s.payment,
            subtotal,
            discount,
            total: round(subtotal - discount),
            created_at: s.createdAt,
          };
        });
        const ids = (check(await db.from("sales").insert(saleRows).select("id")) as any[]).map((r) => r.id as string);
        const itemRows = batch.flatMap((s, n) =>
          s.items.map((i) => ({
            sale_id: ids[n],
            product_id: i.productId,
            product_name: i.productName,
            quantity: i.quantity,
            unit_price: i.unitPrice,
            unit_cost: i.unitCost,
          })),
        );
        const res = await db.from("sale_items").insert(itemRows);
        if (res.error) {
          // Não deixa venda sem itens para trás.
          await db.from("sales").delete().in("id", ids);
          throw new Error(res.error.message);
        }
      }
    },
  };
}
