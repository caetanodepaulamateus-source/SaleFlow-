import type { Customer, NewSale, Product, Sale, Settings, Store } from "../types";

/**
 * Modo de teste: guarda tudo no próprio navegador (localStorage).
 * Usado quando o Supabase ainda não foi configurado.
 */

type Data = {
  products: Product[];
  customers: Customer[];
  sales: Sale[];
  settings: Settings;
};

const KEY = "saleflow:v1";

function load(): Data {
  const empty: Data = { products: [], customers: [], sales: [], settings: { businessName: "" } };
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
const now = () => new Date().toISOString();
const byName = <T extends { name: string }>(a: T, b: T) => a.name.localeCompare(b.name, "pt-BR");

export const localStore: Store = {
  mode: "local",

  async listProducts() {
    return load().products.sort(byName);
  },
  async saveProduct(input, pid) {
    const d = load();
    if (pid) d.products = d.products.map((p) => (p.id === pid ? { ...p, ...input } : p));
    else d.products.push({ ...input, id: id(), createdAt: now() });
    save(d);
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
    if (cid) d.customers = d.customers.map((c) => (c.id === cid ? { ...c, ...input } : c));
    else d.customers.push({ ...input, id: id(), createdAt: now() });
    save(d);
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

  async getSettings() {
    return load().settings;
  },
  async saveSettings(settings) {
    const d = load();
    d.settings = settings;
    save(d);
  },
};
