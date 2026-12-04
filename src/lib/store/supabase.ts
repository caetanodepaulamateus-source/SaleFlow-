import type { SupabaseClient } from "@supabase/supabase-js";
import type { Customer, NewSale, PaidMethod, Payment, Product, Sale, SaleEdit, Store } from "../types";
import { saleTotals, stockChanges } from "../sale-edit";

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
      if (id) {
        check(await db.from("products").update(row).eq("id", id));
        return id;
      }
      return (check(await db.from("products").insert(row).select("id").single()) as any).id as string;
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
          product_name: i.productName,
          quantity: i.quantity,
          unit_price: i.unitPrice,
          unit_cost: i.productId ? undefined : (i.unitCost ?? 0),
        })),
      });
      if (res.error && /sales_payment_check/.test(res.error.message)) throw new Error(FIADO_HELP);
      let id: string;
      if (!res.error) {
        id = res.data as string;
        // Se o banco ainda tem a versão da função que grava custo 0 no item avulso, corrige aqui.
        for (const i of s.items) {
          if (i.productId || !i.unitCost) continue;
          await db
            .from("sale_items")
            .update({ unit_cost: i.unitCost })
            .eq("sale_id", id)
            .is("product_id", null)
            .eq("product_name", i.productName.trim())
            .eq("unit_cost", 0);
        }
      }
      // Banco ainda com a função antiga (sem item avulso): grava a venda direto nas tabelas.
      else if (s.items.some((i) => !i.productId)) id = await createSaleDirect(db, s);
      else throw new Error(res.error.message);
      if (s.payment === "fiado" && s.dueDate) {
        check(await db.from("sales").update({ due_date: s.dueDate }).eq("id", id));
      }
      return id;
    },
    async cancelSale(id) {
      check(await db.rpc("cancel_sale", { p_sale_id: id }));
    },

    async updateSale(id, edit) {
      if (!edit.items.length) throw new Error("A venda precisa de pelo menos um item");
      const res = await db.rpc("update_sale", {
        p_sale_id: id,
        p_customer_id: edit.customerId,
        p_payment: edit.payment,
        p_discount: edit.discount,
        p_created_at: edit.createdAt,
        p_due_date: edit.payment === "fiado" ? edit.dueDate : null,
        p_items: edit.items.map((i) => ({
          product_id: i.productId,
          product_name: i.productName.trim(),
          quantity: i.quantity,
          unit_price: i.unitPrice,
          unit_cost: i.unitCost,
        })),
      });
      if (!res.error) return;
      if (/sales_payment_check/.test(res.error.message)) throw new Error(FIADO_HELP);
      // Banco ainda sem a função (supabase/editar-venda.sql): faz o mesmo em passos.
      if (missingFunction(res.error)) return updateSaleDirect(db, id, edit);
      throw new Error(res.error.message);
    },
    async deleteSale(id, restock) {
      const res = await db.rpc("delete_sale", { p_sale_id: id, p_restock: restock });
      if (!res.error) return;
      if (!missingFunction(res.error)) throw new Error(res.error.message);
      const sale = toSale(check(await db.from("sales").select("*, sale_items(*)").eq("id", id).single()));
      check(await db.from("sales").delete().eq("id", id));
      if (restock && sale.status === "concluida") {
        await moveStock(db, stockChanges(sale.items, []));
      }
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
        const inserted = await db.from("sales").insert(saleRows).select("id");
        if (inserted.error && /sales_payment_check/.test(inserted.error.message)) throw new Error(FIADO_HELP);
        const ids = (check(inserted) as any[]).map((r) => r.id as string);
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

/**
 * Venda com item avulso quando o banco ainda não tem a função nova
 * (supabase/venda-avulsa.sql). Faz o mesmo que create_sale, em passos.
 */
async function createSaleDirect(db: SupabaseClient, s: NewSale): Promise<string> {
  const ids = s.items.flatMap((i) => (i.productId ? [i.productId] : []));
  const products = ids.length ? rows(await db.from("products").select("id, name, cost, stock").in("id", ids)) : [];
  const byId = new Map(products.map((p) => [p.id as string, p]));
  if (ids.some((id) => !byId.has(id))) throw new Error("Produto não encontrado");

  const subtotal = round(s.items.reduce((t, i) => t + i.quantity * i.unitPrice, 0));
  const discount = round(Math.min(Math.max(s.discount, 0), subtotal));
  const sale = check(
    await db
      .from("sales")
      .insert({ customer_id: s.customerId, payment: s.payment, subtotal, discount, total: round(subtotal - discount) })
      .select("id")
      .single(),
  ) as any;
  const saleId = sale.id as string;

  const res = await db.from("sale_items").insert(
    s.items.map((i) => {
      const p = i.productId ? byId.get(i.productId) : null;
      return {
        sale_id: saleId,
        product_id: p ? p.id : null,
        product_name: p ? p.name : i.productName,
        quantity: i.quantity,
        unit_price: i.unitPrice,
        unit_cost: p ? Number(p.cost) : (i.unitCost ?? 0),
      };
    }),
  );
  if (res.error) {
    await db.from("sales").delete().eq("id", saleId);
    throw new Error(res.error.message);
  }

  for (const i of s.items) {
    const p = i.productId ? byId.get(i.productId) : null;
    if (!p) continue;
    p.stock -= i.quantity;
    await db.from("products").update({ stock: p.stock }).eq("id", p.id);
  }
  return saleId;
}

/** O banco ainda não tem a função chamada (arquivo .sql não rodado). */
const missingFunction = (e: { message: string; code?: string }) =>
  e.code === "PGRST202" || /could not find the function/i.test(e.message);

/** Baixa (positivo) ou devolve (negativo) estoque dos produtos. */
async function moveStock(db: SupabaseClient, changes: Map<string, number>) {
  if (!changes.size) return;
  const products = rows(await db.from("products").select("id, stock").in("id", [...changes.keys()]));
  for (const p of products) {
    check(await db.from("products").update({ stock: p.stock - (changes.get(p.id) ?? 0) }).eq("id", p.id));
  }
}

/**
 * Correção de venda quando o banco ainda não tem a função update_sale
 * (supabase/editar-venda.sql). Faz o mesmo, em passos.
 */
async function updateSaleDirect(db: SupabaseClient, id: string, edit: SaleEdit) {
  const before = toSale(check(await db.from("sales").select("*, sale_items(*)").eq("id", id).single()));
  if (before.status !== "concluida") throw new Error("Venda cancelada não pode ser editada");

  const row: Record<string, unknown> = {
    ...saleTotals(edit.items, edit.discount),
    customer_id: edit.customerId,
    payment: edit.payment,
    created_at: edit.createdAt,
  };
  // Só mexe nos campos do fiado quando a venda é ou era fiado (o banco pode ainda não ter esses campos).
  if (edit.payment === "fiado" || before.payment === "fiado") {
    const keep = edit.payment === "fiado" && before.payment === "fiado";
    row.due_date = edit.payment === "fiado" ? edit.dueDate : null;
    row.paid_at = keep ? before.paidAt : null;
    row.paid_with = keep ? before.paidWith : null;
  }
  const upd = await db.from("sales").update(row).eq("id", id);
  if (upd.error && /sales_payment_check|due_date|paid_(at|with)/.test(upd.error.message)) throw new Error(FIADO_HELP);
  check(upd);

  const toRow = (i: Sale["items"][number]) => ({
    sale_id: id,
    product_id: i.productId,
    product_name: i.productName.trim(),
    quantity: i.quantity,
    unit_price: i.unitPrice,
    unit_cost: i.unitCost,
  });
  check(await db.from("sale_items").delete().eq("sale_id", id));
  const ins = await db.from("sale_items").insert(edit.items.map(toRow));
  if (ins.error) {
    // Volta a venda como estava.
    await db.from("sale_items").insert(before.items.map(toRow));
    await db
      .from("sales")
      .update({ subtotal: before.subtotal, discount: before.discount, total: before.total, customer_id: before.customerId, payment: before.payment, created_at: before.createdAt })
      .eq("id", id);
    throw new Error(ins.error.message);
  }
  await moveStock(db, stockChanges(before.items, edit.items));
}
