import { PAYMENT_LABEL, type Payment } from "./types";

/**
 * Importar vendas de uma planilha (CSV ou Excel .xlsx).
 * Lê o arquivo, acha as colunas pelo nome e transforma cada linha em venda.
 * Não usa nenhuma biblioteca: o .xlsx é um zip de XML e o navegador sabe abrir.
 */

export type ParsedItem = {
  productName: string;
  quantity: number;
  unitPrice: number | null;
  /** Custo de uma unidade, quando a planilha informa. */
  unitCost: number | null;
};

export type ParsedSale = {
  /** Linha da planilha (para mostrar ao usuário). */
  line: number;
  date: Date | null;
  customer: string;
  /** null = a planilha não diz (usa a forma padrão escolhida na tela). */
  payment: Payment | null;
  paymentRaw: string;
  discount: number;
  items: ParsedItem[];
  /** Total informado na planilha (quando houver), para conferir. */
  givenTotal: number | null;
  cancelled: boolean;
  problems: string[];
};

export type ParseResult = { sales: ParsedSale[]; columns: string[] };

/* ------------------------------------------------------------ leitura */

export async function readTable(file: File): Promise<string[][]> {
  const name = file.name.toLowerCase();
  if (name.endsWith(".pdf")) {
    throw new Error(
      "Ainda não dá para ler PDF. Se o PDF veio de algum sistema, veja se ele tem a opção de baixar em Excel ou CSV. Ou use a planilha modelo.",
    );
  }
  if (name.endsWith(".xls") && !name.endsWith(".xlsx")) {
    throw new Error("Esse é um Excel antigo (.xls). Abra no Excel e use Salvar como > Pasta de Trabalho do Excel (.xlsx).");
  }
  if (name.endsWith(".numbers") || name.endsWith(".ods")) {
    throw new Error("Exporte a planilha como Excel (.xlsx) ou CSV e tente de novo.");
  }
  const buf = new Uint8Array(await file.arrayBuffer());
  const isZip = buf[0] === 0x50 && buf[1] === 0x4b;
  if (isZip) return readXlsx(buf);
  return parseCsv(decodeText(buf));
}

function decodeText(buf: Uint8Array): string {
  const utf8 = new TextDecoder("utf-8").decode(buf);
  // Excel no Windows costuma salvar CSV em Windows-1252 (acentos viram �).
  if (utf8.includes("�")) return new TextDecoder("windows-1252").decode(buf);
  return utf8.replace(/^﻿/, "");
}

export function parseCsv(text: string): string[][] {
  const firstLine = text.split(/\r?\n/, 1)[0] ?? "";
  const count = (ch: string) => firstLine.split(ch).length - 1;
  const sep = [";", "\t", ","].reduce((best, ch) => (count(ch) > count(best) ? ch : best), ";");
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (quoted) {
      if (ch === '"' && text[i + 1] === '"') {
        cell += '"';
        i++;
      }
      else if (ch === '"') quoted = false;
      else cell += ch;
    } else if (ch === '"' && cell === "") quoted = true;
    else if (ch === sep) {
      row.push(cell);
      cell = "";
    }
    else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && text[i + 1] === "\n") i++;
      row.push(cell);
      rows.push(row);
      row = [];
      cell = "";
    } else cell += ch;
  }
  if (cell || row.length) {
    row.push(cell);
    rows.push(row);
  }
  return rows.filter((r) => r.some((c) => c.trim()));
}

/** Lê a primeira aba de um arquivo .xlsx. */
async function readXlsx(buf: Uint8Array): Promise<string[][]> {
  const files = await unzip(buf);
  const xml = (path: string) => {
    const text = files.get(path);
    return text ? new DOMParser().parseFromString(text, "application/xml") : null;
  };
  const all = (doc: Document | Element, tag: string) => Array.from(doc.getElementsByTagNameNS("*", tag));

  if (!files.has("xl/workbook.xml")) throw new Error("Não consegui abrir esse arquivo. Salve como Excel (.xlsx) ou CSV.");

  // Primeira aba: workbook.xml diz o id, o .rels diz o arquivo.
  let sheetPath = "xl/worksheets/sheet1.xml";
  const wb = xml("xl/workbook.xml");
  const rels = xml("xl/_rels/workbook.xml.rels");
  const first = wb ? all(wb, "sheet")[0] : undefined;
  if (first && rels) {
    const rid = first.getAttribute("r:id") ?? first.getAttributeNS("http://schemas.openxmlformats.org/officeDocument/2006/relationships", "id");
    const target = all(rels, "Relationship").find((r) => r.getAttribute("Id") === rid)?.getAttribute("Target");
    if (target) sheetPath = target.startsWith("/") ? target.slice(1) : "xl/" + target.replace(/^\.\//, "");
  }

  const ss = xml("xl/sharedStrings.xml");
  const shared = ss ? all(ss, "si").map((si) => all(si, "t").map((t) => t.textContent ?? "").join("")) : [];

  const sheet = xml(sheetPath);
  if (!sheet) throw new Error("Não achei a planilha dentro do arquivo.");

  const rows: string[][] = [];
  for (const r of all(sheet, "row")) {
    const row: string[] = [];
    for (const c of all(r, "c")) {
      const ref = c.getAttribute("r") ?? "";
      const col = colIndex(ref.replace(/\d+/g, ""));
      const type = c.getAttribute("t");
      const v = all(c, "v")[0]?.textContent ?? "";
      let value = v;
      if (type === "s") value = shared[Number(v)] ?? "";
      else if (type === "inlineStr") value = all(c, "t").map((t) => t.textContent ?? "").join("");
      else if (type === "b") value = v === "1" ? "VERDADEIRO" : "FALSO";
      row[col >= 0 ? col : row.length] = value;
    }
    rows.push(Array.from(row, (x) => x ?? ""));
  }
  return rows.filter((r) => r.some((c) => c.trim()));
}

function colIndex(letters: string) {
  if (!letters) return -1;
  let n = 0;
  for (const ch of letters.toUpperCase()) n = n * 26 + (ch.charCodeAt(0) - 64);
  return n - 1;
}

/** Abre um zip (só os arquivos .xml/.rels, que é o que o Excel usa). */
async function unzip(buf: Uint8Array): Promise<Map<string, string>> {
  const view = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
  let eocd = -1;
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 66000); i--) {
    if (view.getUint32(i, true) === 0x06054b50) {
      eocd = i;
      break;
    }
  }
  if (eocd < 0) throw new Error("Não consegui abrir esse arquivo. Salve como Excel (.xlsx) ou CSV.");
  const total = view.getUint16(eocd + 10, true);
  let p = view.getUint32(eocd + 16, true);
  const out = new Map<string, string>();
  const dec = new TextDecoder("utf-8");
  for (let k = 0; k < total; k++) {
    if (view.getUint32(p, true) !== 0x02014b50) break;
    const method = view.getUint16(p + 10, true);
    const size = view.getUint32(p + 20, true);
    const nameLen = view.getUint16(p + 28, true);
    const extraLen = view.getUint16(p + 30, true);
    const commentLen = view.getUint16(p + 32, true);
    const local = view.getUint32(p + 42, true);
    const name = dec.decode(buf.subarray(p + 46, p + 46 + nameLen));
    p += 46 + nameLen + extraLen + commentLen;
    if (!/\.(xml|rels)$/.test(name)) continue;
    const start = local + 30 + view.getUint16(local + 26, true) + view.getUint16(local + 28, true);
    const data = buf.subarray(start, start + size);
    if (method === 0) out.set(name, dec.decode(data));
    else if (method === 8) out.set(name, dec.decode(await inflate(data)));
  }
  return out;
}

async function inflate(data: Uint8Array): Promise<Uint8Array> {
  const stream = new Blob([data as BlobPart]).stream().pipeThrough(new DecompressionStream("deflate-raw"));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

/* ------------------------------------------------------------ colunas */

export const norm = (s: string) =>
  s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();

type Field = "date" | "time" | "product" | "qty" | "unit" | "cost" | "total" | "saleTotal" | "discount" | "payment" | "customer" | "status";

const HEADERS: Record<Field, string[]> = {
  date: ["data", "dia", "data da venda", "data venda", "data hora", "data e hora", "date", "data do pedido", "data da compra"],
  time: ["hora", "horario", "hora da venda"],
  product: ["produto", "produtos", "item", "itens", "descricao", "descricao do produto", "nome do produto", "servico", "produto servico", "mercadoria"],
  qty: ["quantidade", "qtd", "qtde", "quant", "qt", "qtd vendida", "unidades"],
  unit: ["valor unitario", "preco unitario", "preco", "valor", "unitario", "vl unitario", "preco de venda", "valor unit"],
  cost: ["custo", "custo unitario", "preco de custo", "valor de custo", "custo unit", "vl custo", "custo do produto"],
  total: ["total", "valor total", "total item", "subtotal", "vl total", "valor da venda", "total da venda", "valor vendido"],
  saleTotal: ["total venda"],
  discount: ["desconto", "desconto venda", "descontos"],
  payment: ["pagamento", "forma de pagamento", "forma pagamento", "meio de pagamento", "forma", "tipo de pagamento", "metodo de pagamento"],
  customer: ["cliente", "nome do cliente", "comprador", "nome"],
  status: ["status", "situacao"],
};

function findHeader(rows: string[][]): { at: number; cols: Partial<Record<Field, number>> } | null {
  for (let at = 0; at < Math.min(rows.length, 15); at++) {
    const cols: Partial<Record<Field, number>> = {};
    rows[at].forEach((cell, i) => {
      const n = norm(cell);
      for (const f of Object.keys(HEADERS) as Field[]) {
        if (cols[f] === undefined && HEADERS[f].includes(n)) {
          cols[f] = i;
          break;
        }
      }
    });
    if (cols.date !== undefined && Object.keys(cols).length >= 2) return { at, cols };
  }
  return null;
}

/* ------------------------------------------------------------ valores */

/** "12,50", "R$ 1.234,56", "12.5" (Excel) → número. */
export function parseNumber(text: string): number | null {
  const t = text.trim();
  if (!t) return null;
  const neg = /^-|\(.*\)$/.test(t);
  let clean = t.replace(/[^\d,.]/g, "");
  if (!clean) return null;
  if (clean.includes(",")) clean = clean.replace(/\./g, "").replace(",", ".");
  else if (/^\d{1,3}(\.\d{3})+$/.test(clean)) clean = clean.replace(/\./g, ""); // 1.234 = mil
  const n = Number(clean);
  if (!Number.isFinite(n)) return null;
  return Math.round((neg ? -n : n) * 100) / 100;
}

/** Datas de planilha brasileira: 05/11/2026, 05/11/26 14:30, 2026-11-05, 05/11, número do Excel. */
export function parseDate(text: string, timeText = "", now = new Date()): Date | null {
  const t = text.trim();
  if (!t) return null;
  let y: number, m: number, d: number;
  let hh = 12,
    mm = 0;

  const serial = /^\d+(\.\d+)?$/.test(t) ? Number(t) : NaN;
  let match: RegExpMatchArray | null;
  let rest = "";
  if (serial > 20000 && serial < 80000) {
    // Data do Excel: dias desde 30/12/1899 (a parte decimal é a hora).
    const ms = Math.round((serial - 25569) * 86400000);
    const u = new Date(ms);
    y = u.getUTCFullYear();
    m = u.getUTCMonth() + 1;
    d = u.getUTCDate();
    if (serial % 1) {
      hh = u.getUTCHours();
      mm = u.getUTCMinutes();
    }
  } else if ((match = t.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/))) {
    [y, m, d] = [Number(match[1]), Number(match[2]), Number(match[3])];
    rest = t.slice(match[0].length);
  } else if ((match = t.match(/^(\d{1,2})[/.-](\d{1,2})(?:[/.-](\d{2,4}))?/))) {
    d = Number(match[1]);
    m = Number(match[2]);
    if (match[3]) y = Number(match[3]) < 100 ? 2000 + Number(match[3]) : Number(match[3]);
    else {
      y = now.getFullYear();
      if (new Date(y, m - 1, d) > now) y--; // "05/12" em janeiro = ano passado
    }
    rest = t.slice(match[0].length);
  } else return null;

  const clock = (timeText || rest).match(/(\d{1,2})[:h](\d{2})/);
  if (clock) {
    hh = Number(clock[1]);
    mm = Number(clock[2]);
  }
  else if (timeText) {
    const ts = Number(timeText);
    if (ts > 0 && ts < 1) {
      hh = Math.floor(ts * 24);
      mm = Math.round((ts * 24 - hh) * 60) % 60;
    }
  }

  if (m < 1 || m > 12 || d < 1 || d > 31 || hh > 23 || mm > 59) return null;
  const date = new Date(y, m - 1, d, hh, mm);
  if (date.getMonth() !== m - 1) return null; // 31/02
  return date;
}

const PAY_WORDS: [RegExp, string][] = [
  [/pix/, "pix"],
  [/dinheiro|especie|cash|moeda/, "dinheiro"],
  [/debito/, "debito"],
  [/credito|cartao|card|parcel/, "credito"],
  [/fiado|a prazo|caderneta|pendura/, "fiado"],
];

export function parsePayment(text: string): Payment | null {
  const n = norm(text);
  if (!n) return null;
  const valid = Object.keys(PAYMENT_LABEL) as Payment[];
  for (const p of valid) if (norm(PAYMENT_LABEL[p]) === n) return p;
  for (const [re, p] of PAY_WORDS) if (re.test(n) && valid.includes(p as Payment)) return p as Payment;
  return null;
}

/* ------------------------------------------------------------ montagem */

export function parseSales(rows: string[][], now = new Date()): ParseResult {
  const header = findHeader(rows);
  if (!header) {
    throw new Error(
      'Não achei a coluna "Data" no arquivo. A primeira linha precisa ter os nomes das colunas (Data, Produto, Quantidade, Valor...). Baixe a planilha modelo para ver como fica.',
    );
  }
  const { at, cols } = header;
  if (cols.product === undefined && cols.unit === undefined && cols.total === undefined && cols.saleTotal === undefined) {
    throw new Error('Achei a coluna "Data", mas não achei o produto nem o valor da venda. Baixe a planilha modelo para ver como fica.');
  }
  const get = (r: string[], f: Field) => (cols[f] === undefined ? "" : (r[cols[f]!] ?? "").trim());

  const sales: ParsedSale[] = [];
  // Arquivo exportado pelo próprio app: várias linhas (itens) da mesma venda
  // ficam seguidas, com o mesmo total da venda. Junta numa venda só.
  let groupKey = "";

  rows.slice(at + 1).forEach((r, idx) => {
    const line = at + idx + 2;
    const productName = get(r, "product");
    const qtyRaw = parseNumber(get(r, "qty"));
    const quantity = qtyRaw === null ? 1 : qtyRaw;
    let unitPrice = parseNumber(get(r, "unit"));
    const total = parseNumber(get(r, "total"));
    const saleTotal = parseNumber(get(r, "saleTotal"));
    if (unitPrice === null && total !== null) unitPrice = quantity ? Math.round((total / quantity) * 100) / 100 : total;
    if (unitPrice === null && saleTotal !== null && cols.product === undefined) unitPrice = saleTotal;

    // Linha de "Total geral" no fim da planilha: ignora.
    if (!get(r, "date") && /total/.test(norm(r.join(" ")))) return;

    const dateText = get(r, "date");
    const date = parseDate(dateText, get(r, "time"), now);
    const paymentRaw = get(r, "payment");
    const customer = get(r, "customer");
    const status = norm(get(r, "status"));

    const key = cols.saleTotal !== undefined ? [dateText, get(r, "time"), customer, paymentRaw, get(r, "saleTotal")].join("|") : "";
    const prev = sales[sales.length - 1];
    const unitCost = parseNumber(get(r, "cost"));
    const item: ParsedItem = { productName: productName || "Venda", quantity, unitPrice, unitCost };
    if (key && key === groupKey && prev) {
      prev.items.push(item);
      checkItem(prev, item);
      return;
    }
    groupKey = key;

    const sale: ParsedSale = {
      line,
      date,
      customer,
      payment: parsePayment(paymentRaw),
      paymentRaw,
      discount: Math.max(parseNumber(get(r, "discount")) ?? 0, 0),
      items: [item],
      givenTotal: saleTotal,
      cancelled: /cancel/.test(status),
      problems: [],
    };
    if (!dateText) sale.problems.push("sem data");
    else if (!date) sale.problems.push(`data "${dateText}" não entendida`);
    else if (date.getTime() > now.getTime() + 60000) sale.problems.push("data no futuro");
    checkItem(sale, item);
    sales.push(sale);
  });

  return { sales, columns: (Object.keys(cols) as Field[]).map((f) => rows[at][cols[f]!]) };
}

function checkItem(sale: ParsedSale, item: ParsedItem) {
  if (!Number.isInteger(item.quantity) || item.quantity <= 0) sale.problems.push(`quantidade "${item.quantity}" inválida`);
  if (item.unitPrice !== null && item.unitPrice < 0) sale.problems.push("valor negativo");
  if (item.unitCost !== null && item.unitCost < 0) sale.problems.push("custo negativo");
}

/* ------------------------------------------------------------ modelo */

export function templateCsv(products: { name: string; price: number; cost: number }[], now = new Date()): string {
  const day = (back: number, h: string) => {
    const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() - back);
    return `${String(d.getDate()).padStart(2, "0")}/${String(d.getMonth() + 1).padStart(2, "0")}/${d.getFullYear()} ${h}`;
  };
  const brl = (v: number) => v.toFixed(2).replace(".", ",");
  const p1 = products[0] ?? { name: "Bolo de pote", price: 12, cost: 5 };
  const p2 = products[1] ?? { name: "Brigadeiro", price: 3.5, cost: 1.2 };
  const rows = [
    ["Data", "Produto", "Quantidade", "Valor unitário", "Custo unitário", "Pagamento", "Cliente"],
    [day(2, "10:30"), p1.name, "2", brl(p1.price), brl(p1.cost), "Pix", "Ana Souza"],
    [day(2, "15:00"), p2.name, "5", brl(p2.price), brl(p2.cost), "Dinheiro", ""],
    [day(1, "09:15"), p1.name, "1", brl(p1.price), brl(p1.cost), "Crédito", ""],
  ];
  // Ponto e vírgula + BOM: abre certinho no Excel em português.
  return "\uFEFF" + rows.map((r) => r.map((c) => `"${c.replace(/"/g, '""')}"`).join(";")).join("\r\n") + "\r\n";
}
