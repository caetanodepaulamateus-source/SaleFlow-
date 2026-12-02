export type Payment = "dinheiro" | "pix" | "debito" | "credito";

export const PAYMENT_LABEL: Record<Payment, string> = {
  dinheiro: "Dinheiro",
  pix: "Pix",
  debito: "Débito",
  credito: "Crédito",
};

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
};

export type NewSale = {
  customerId: string | null;
  payment: Payment;
  discount: number;
  /**
   * productId null: item avulso, vendido sem estar cadastrado (não mexe no estoque).
   * unitCost só vale para o item avulso; o cadastrado usa o custo do produto.
   */
  items: { productId: string | null; productName: string; quantity: number; unitPrice: number; unitCost?: number }[];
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
  listClosings(): Promise<CashClosing[]>;
  saveClosing(c: CashClosing): Promise<void>;
  /** Reabre o caixa do dia (apaga o fechamento). */
  deleteClosing(day: string): Promise<void>;
  getGoals(): Promise<Goals>;
  /** amount 0 remove a meta do mês. */
  saveGoal(month: string, amount: number): Promise<void>;
  getSettings(): Promise<Settings>;
  saveSettings(s: Settings): Promise<void>;
  /** Grava vendas antigas (importadas de planilha) sem mexer no estoque. */
  importSales(sales: ImportedSale[]): Promise<void>;
}
