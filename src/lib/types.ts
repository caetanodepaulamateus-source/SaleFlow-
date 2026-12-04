export type Payment = "dinheiro" | "pix" | "debito" | "credito" | "fiado";

/** Formas de receber de verdade (o fiado é pago depois com uma delas). */
export type PaidMethod = Exclude<Payment, "fiado">;

export const PAYMENT_LABEL: Record<Payment, string> = {
  dinheiro: "Dinheiro",
  pix: "Pix",
  debito: "Débito",
  credito: "Crédito",
  fiado: "Fiado",
};

export const PAID_METHODS: PaidMethod[] = ["dinheiro", "pix", "debito", "credito"];

export const emptyTotals = (): Record<Payment, number> => ({ dinheiro: 0, pix: 0, debito: 0, credito: 0, fiado: 0 });

export type Product = {
  id: string;
  name: string;
  price: number;
  cost: number;
  stock: number;
  createdAt: string;
};

export type ProductInput = Omit<Product, "id" | "createdAt">;

export type Customer = {
  id: string;
  name: string;
  phone: string;
  email: string;
  notes: string;
  createdAt: string;
};

export type CustomerInput = Omit<Customer, "id" | "createdAt">;

export type SaleItem = {
  productId: string | null;
  productName: string;
  quantity: number;
  unitPrice: number;
  unitCost: number;
};

export type Sale = {
  id: string;
  customerId: string | null;
  customerName: string | null;
  payment: Payment;
  subtotal: number;
  discount: number;
  total: number;
  status: "concluida" | "cancelada";
  createdAt: string;
  items: SaleItem[];
  /** Fiado: dia combinado para pagar ("2026-12-30"), ou null. */
  dueDate: string | null;
  /** Fiado: quando foi pago (null = ainda devendo). */
  paidAt: string | null;
  /** Fiado: como foi pago. */
  paidWith: PaidMethod | null;
};

/** Fiado que ainda não foi pago. */
export const isOpenFiado = (s: Sale) => s.payment === "fiado" && s.status === "concluida" && !s.paidAt;

export type NewSale = {
  customerId: string | null;
  payment: Payment;
  discount: number;
  /**
   * productId null: item avulso, vendido sem estar cadastrado (não mexe no estoque).
   * unitCost só vale para o item avulso; o cadastrado usa o custo do produto.
   */
  items: { productId: string | null; productName: string; quantity: number; unitPrice: number; unitCost?: number }[];
  /** Só no fiado: dia combinado para pagar. */
  dueDate?: string | null;
};

/**
 * Correção de uma venda já feita. Os itens trazem o custo de cada um,
 * que é o que vale para o lucro e para os relatórios.
 */
export type SaleEdit = {
  createdAt: string;
  customerId: string | null;
  payment: Payment;
  discount: number;
  /** Só no fiado: dia combinado para pagar. */
  dueDate: string | null;
  items: SaleItem[];
};

/** Venda que já aconteceu, vinda de uma planilha. Não mexe no estoque. */
export type ImportedSale = {
  createdAt: string;
  customerId: string | null;
  payment: Payment;
  discount: number;
  items: SaleItem[];
};

export type Settings = { businessName: string };

/** Fechamento do caixa de um dia. */
export type CashClosing = {
  /** Dia no formato "2026-11-29". */
  day: string;
  /** Troco que estava na gaveta no começo do dia. */
  opening: number;
  /** Dinheiro que deveria ter na gaveta: troco + vendas em dinheiro. */
  expected: number;
  /** Dinheiro contado no fechamento. */
  counted: number;
  totals: Record<Payment, number>;
  salesCount: number;
  cancelledCount: number;
  note: string;
  closedAt: string;
};

/** Meta de faturamento por mês. Chave: "2026-11". */
export type Goals = Record<string, number>;

export interface Store {
  mode: "local" | "supabase";
  listProducts(): Promise<Product[]>;
  /** Devolve o id do produto salvo. */
  saveProduct(input: ProductInput, id?: string): Promise<string>;
  deleteProduct(id: string): Promise<void>;
  listCustomers(): Promise<Customer[]>;
  /** Devolve o id do cliente salvo. */
  saveCustomer(input: CustomerInput, id?: string): Promise<string>;
  deleteCustomer(id: string): Promise<void>;
  /** Vendas entre `from` (inclusive) e `to` (exclusive), mais recentes primeiro. */
  listSales(from?: Date, to?: Date): Promise<Sale[]>;
  createSale(sale: NewSale): Promise<string>;
  cancelSale(id: string): Promise<void>;
  /**
   * Corrige uma venda concluída (itens, quantidades, preços, custos, pagamento,
   * data, cliente, desconto). O estoque acompanha a diferença das quantidades.
   */
  updateSale(id: string, edit: SaleEdit): Promise<void>;
  /** Apaga a venda de vez. restock: devolve os itens ao estoque (se a venda não estava cancelada). */
  deleteSale(id: string, restock: boolean): Promise<void>;
  listClosings(): Promise<CashClosing[]>;
  saveClosing(c: CashClosing): Promise<void>;
  /** Reabre o caixa do dia (apaga o fechamento). */
  deleteClosing(day: string): Promise<void>;
  getGoals(): Promise<Goals>;
  /** amount 0 remove a meta do mês. */
  saveGoal(month: string, amount: number): Promise<void>;
  /** Todas as vendas no fiado (pagas ou não), mais recentes primeiro. */
  listFiado(): Promise<Sale[]>;
  /** Marca o fiado como pago (ou desfaz, com null). */
  setFiadoPaid(id: string, method: PaidMethod | null): Promise<void>;
  getSettings(): Promise<Settings>;
  saveSettings(s: Settings): Promise<void>;
  /** Grava vendas antigas (importadas de planilha) sem mexer no estoque. */
  importSales(sales: ImportedSale[]): Promise<void>;
}

/** "30/12" a partir de "2026-12-30". */
export const shortDay = (key: string) => key.split("-").reverse().slice(0, 2).join("/");

/** Forma de pagamento para mostrar na tela e no comprovante (no fiado, com o vencimento ou como foi pago). */
export function paymentText(s: Sale) {
  if (s.payment !== "fiado") return PAYMENT_LABEL[s.payment];
  if (s.paidAt) return `Fiado · pago${s.paidWith ? ` (${PAYMENT_LABEL[s.paidWith]})` : ""}`;
  return s.dueDate ? `Fiado · vence ${shortDay(s.dueDate)}` : "Fiado";
}
