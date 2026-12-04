import type { CashClosing, Customer, Goals, NewSale, Product, Sale, Settings, Store } from "../types";
import { addDays, dayKey, monthKey } from "../format";
import { saleTotals, stockChanges } from "../sale-edit";

/**
 * Modo de teste: guarda tudo no próprio navegador (localStorage).
 * Usado quando o Supabase ainda não foi configurado.
 */

type Data = {
  products: Product[];
  customers: Customer[];
  sales: Sale[];
  settings: Settings;
  goals: Goals;
  closings: CashClosing[];
};

const KEY = "saleflow:v1";

function load(): Data {
  const empty: Data = { products: [], customers: [], sales: [], settings: { businessName: "" }, goals: {}, closings: [] };
  if (typeof window === "undefined") return empty;
  try {
    const raw = localStorage.getItem(KEY);
    return raw ? { ...empty, ...JSON.parse(raw) } : empty;
  } catch {
    return empty;
  }
}

function save(d: Data) {
  localStorage.setItem(KEY, JSON.stringify(d));
}

const id = () => crypto.randomUUID();
/** Vendas salvas antes do fiado existir não têm esses campos. */
const withFiadoFields = (s: Sale): Sale => ({ ...s, dueDate: s.dueDate ?? null, paidAt: s.paidAt ?? null, paidWith: s.paidWith ?? null });
const now = () => new Date().toISOString();
const byName = <T extends { name: string }>(a: T, b: T) => a.name.localeCompare(b.name, "pt-BR");

export const localStore: Store = {
  mode: "local",

  async listProducts() {
    return load().products.sort(byName);
  },
  async saveProduct(input, pid) {
    const d = load();
    const saved = pid ?? id();
    if (pid) d.products = d.products.map((p) => (p.id === pid ? { ...p, ...input } : p));
    else d.products.push({ ...input, id: saved, createdAt: now() });
    save(d);
    return saved;
  },
  async deleteProduct(pid) {
    const d = load();
    d.products = d.products.filter((p) => p.id !== pid);
    for (const s of d.sales) for (const i of s.items) if (i.productId === pid) i.productId = null;
    save(d);
  },

  async listCustomers() {
    return load().customers.sort(byName);
  },
  async saveCustomer(input, cid) {
    const d = load();
    const newId = cid ?? id();
    if (cid) d.customers = d.customers.map((c) => (c.id === cid ? { ...c, ...input } : c));
    else d.customers.push({ ...input, id: newId, createdAt: now() });
    save(d);
    return newId;
  },
  async deleteCustomer(cid) {
    const d = load();
    d.customers = d.customers.filter((c) => c.id !== cid);
    for (const s of d.sales) if (s.customerId === cid) s.customerId = null;
    save(d);
  },

  async listSales(from, to) {
    const d = load();
    const names = new Map(d.customers.map((c) => [c.id, c.name]));
    return d.sales
      .map(withFiadoFields)
      .filter((s) => {
        const t = new Date(s.createdAt).getTime();
        return (!from || t >= from.getTime()) && (!to || t < to.getTime());
      })
      .map((s) => ({ ...s, customerName: s.customerId ? names.get(s.customerId) ?? null : null }))
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  },

  async createSale(input: NewSale) {
    const d = load();
    const items = input.items.map((it) => {
      if (!it.productId) {
        // Item avulso: vende sem cadastro e não mexe no estoque.
        return { productId: null, productName: it.productName, quantity: it.quantity, unitPrice: it.unitPrice, unitCost: it.unitCost ?? 0 };
      }
      const p = d.products.find((x) => x.id === it.productId);
      if (!p) throw new Error("Produto não encontrado");
      p.stock -= it.quantity;
      return {
        productId: p.id,
        productName: p.name,
        quantity: it.quantity,
        unitPrice: it.unitPrice,
        unitCost: p.cost,
      };
    });
    const subtotal = items.reduce((s, i) => s + i.quantity * i.unitPrice, 0);
    const discount = Math.min(Math.max(input.discount, 0), subtotal);
    const sale: Sale = {
      id: id(),
      customerId: input.customerId,
      customerName: null,
      payment: input.payment,
      subtotal,
      discount,
      total: subtotal - discount,
      status: "concluida",
      createdAt: now(),
      items,
      dueDate: input.payment === "fiado" ? input.dueDate ?? null : null,
      paidAt: null,
      paidWith: null,
    };
    d.sales.push(sale);
    save(d);
    return sale.id;
  },

  async cancelSale(sid) {
    const d = load();
    const s = d.sales.find((x) => x.id === sid);
    if (!s || s.status === "cancelada") return;
    s.status = "cancelada";
    for (const i of s.items) {
      const p = d.products.find((x) => x.id === i.productId);
      if (p) p.stock += i.quantity;
    }
    save(d);
  },

  async updateSale(sid, edit) {
    const d = load();
    const s = d.sales.find((x) => x.id === sid);
    if (!s) throw new Error("Venda não encontrada");
    if (s.status === "cancelada") throw new Error("Venda cancelada não pode ser editada");
    if (!edit.items.length) throw new Error("A venda precisa de pelo menos um item");
    for (const [pid, qty] of stockChanges(s.items, edit.items)) {
      const p = d.products.find((x) => x.id === pid);
      if (p) p.stock -= qty;
    }
    const wasFiado = s.payment === "fiado";
    Object.assign(s, {
      ...saleTotals(edit.items, edit.discount),
      customerId: edit.customerId,
      payment: edit.payment,
      createdAt: edit.createdAt,
      items: edit.items.map((i) => ({ ...i, productName: i.productName.trim() })),
      dueDate: edit.payment === "fiado" ? edit.dueDate : null,
      paidAt: edit.payment === "fiado" && wasFiado ? s.paidAt ?? null : null,
      paidWith: edit.payment === "fiado" && wasFiado ? s.paidWith ?? null : null,
    });
    save(d);
  },
  async deleteSale(sid, restock) {
    const d = load();
    const s = d.sales.find((x) => x.id === sid);
    if (!s) return;
    if (restock && s.status === "concluida") {
      for (const i of s.items) {
        const p = d.products.find((x) => x.id === i.productId);
        if (p) p.stock += i.quantity;
      }
    }
    d.sales = d.sales.filter((x) => x.id !== sid);
    save(d);
  },

  async listFiado() {
    return (await localStore.listSales()).filter((s) => s.payment === "fiado");
  },
  async setFiadoPaid(sid, method) {
    const d = load();
    const s = d.sales.find((x) => x.id === sid);
    if (!s || s.payment !== "fiado") return;
    s.paidAt = method ? now() : null;
    s.paidWith = method;
    save(d);
  },

  async listClosings() {
    return [...load().closings].sort((a, b) => b.day.localeCompare(a.day));
  },
  async saveClosing(c) {
    const d = load();
    d.closings = [...d.closings.filter((x) => x.day !== c.day), c];
    save(d);
  },
  async deleteClosing(day) {
    const d = load();
    d.closings = d.closings.filter((x) => x.day !== day);
    save(d);
  },

  async getGoals() {
    return load().goals;
  },
  async saveGoal(month, amount) {
    const d = load();
    if (amount > 0) d.goals[month] = amount;
    else delete d.goals[month];
    save(d);
  },

  async getSettings() {
    return load().settings;
  },
  async saveSettings(settings) {
    const d = load();
    d.settings = settings;
    save(d);
  },

  async importSales(list) {
    const d = load();
    for (const s of list) {
      const subtotal = s.items.reduce((t, i) => t + i.quantity * i.unitPrice, 0);
      const discount = Math.min(Math.max(s.discount, 0), subtotal);
      d.sales.push({
        id: id(),
        customerId: s.customerId,
        customerName: null,
        payment: s.payment,
        subtotal,
        discount,
        total: subtotal - discount,
        status: "concluida",
        createdAt: s.createdAt,
        items: s.items,
      } as Sale);
    }
    save(d);
  },
};

/** Preenche o modo de teste com uma lanchonete de exemplo (cerca de 3 meses de vendas). */
export function loadSampleData() {
  const t0 = new Date().toISOString();
  const products: Product[] = (
    [
      ["Café coado 300ml", 6, 1.8, 40],
      ["Pão de queijo", 4.5, 1.2, 2],
      ["Bolo de cenoura (fatia)", 8, 2.5, 12],
      ["Suco de laranja", 9, 3, 0],
      ["Misto quente", 12, 4, 18],
      ["Água sem gás", 3.5, 1, 30],
    ] as const
  ).map(([name, price, cost, stock]) => ({ id: id(), name, price, cost, stock, createdAt: t0 }));
  const customers: Customer[] = [
    { id: id(), name: "Ana Souza", phone: "(11) 98888-1234", email: "", notes: "", createdAt: t0 },
    { id: id(), name: "Carlos Lima", phone: "(11) 97777-4321", email: "", notes: "Prefere Pix", createdAt: t0 },
  ];
  const pays = ["pix", "dinheiro", "debito", "credito"] as const;
  const sales: Sale[] = [];
  for (let d = 0; d < 90; d++) {
    for (let k = 0; k < 3 + ((d * 7) % 5); k++) {
      const t = new Date();
      t.setDate(t.getDate() - d);
      t.setHours(8 + k, (k * 17) % 60);
      if (t > new Date()) t.setTime(Date.now() - (k + 1) * 600000);
      const items = [products[(d + k) % 6], products[(d * 2 + k + 1) % 6]].map((p, i) => ({
        productId: p.id,
        productName: p.name,
        quantity: 1 + ((k + i) % 3),
        unitPrice: p.price,
        unitCost: p.cost,
      }));
      const subtotal = items.reduce((s, i) => s + i.quantity * i.unitPrice, 0);
      sales.push({
        id: id(),
        customerId: k % 3 === 0 ? customers[k % 2].id : null,
        customerName: null,
        payment: pays[(d + k) % 4],
        subtotal,
        discount: 0,
        total: subtotal,
        status: "concluida",
        createdAt: t.toISOString(),
        items,
        dueDate: null,
        paidAt: null,
        paidWith: null,
      });
    }
  }
  // Alguns fiados de exemplo: um vencido, um em dia e um já pago.
  const fiado = (n: number, customer: Customer, due: number, paid: boolean) => {
    const s = sales[n];
    s.payment = "fiado";
    s.customerId = customer.id;
    s.dueDate = dayKey(addDays(new Date(), due));
    if (paid) {
      s.paidAt = new Date().toISOString();
      s.paidWith = "pix";
    }
  };
  fiado(4, customers[0], -3, false);
  fiado(9, customers[1], 12, false);
  fiado(20, customers[0], -10, true);
  const now = new Date();
  const month = (n: number) => monthKey(new Date(now.getFullYear(), now.getMonth() - n, 1));
  const goals = { [month(0)]: 4500, [month(1)]: 4000, [month(2)]: 3500 };
  save({ products, customers, sales, settings: { businessName: "Lanchonete de exemplo" }, goals, closings: [] });
}

/** Apaga tudo o que está guardado no modo de teste. */
export function clearLocalData() {
  localStorage.removeItem(KEY);
}
