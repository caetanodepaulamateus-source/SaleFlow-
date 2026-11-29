import { money } from "./format";
import { PAYMENT_LABEL, type Sale } from "./types";

/** Texto do comprovante, com a formatação do WhatsApp (*negrito*, _itálico_). */
export function receiptText(sale: Sale, businessName: string, customerName?: string | null) {
  const d = new Date(sale.createdAt);
  const when = `${d.toLocaleDateString("pt-BR")} às ${d.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })}`;
  const lines = [
    `*${businessName || "Comprovante de compra"}*`,
    businessName ? "Comprovante de compra" : "",
    when,
    "",
    ...sale.items.map((i) => `${i.quantity}x ${i.productName}  ${money(i.quantity * i.unitPrice)}`),
    "",
  ];
  if (sale.discount > 0) {
    lines.push(`Subtotal: ${money(sale.subtotal)}`, `Desconto: -${money(sale.discount)}`);
  }
  lines.push(`*Total: ${money(sale.total)}*`, `Pagamento: ${PAYMENT_LABEL[sale.payment]}`, "");
  const first = customerName?.trim().split(/\s+/)[0];
  lines.push(first ? `Obrigado pela preferência, ${first}!` : "Obrigado pela preferência!");
  return lines.filter((l, i, a) => !(l === "" && a[i - 1] === "")).join("\n").replace(/^\n+/, "");
}

/** Deixa só os números e coloca o 55 do Brasil quando faltar. Vazio se não parecer um telefone. */
export function normalizePhone(raw: string) {
  const digits = raw.replace(/\D/g, "").replace(/^0+/, "");
  if (digits.length === 10 || digits.length === 11) return "55" + digits;
  if (digits.length >= 12 && digits.length <= 13) return digits;
  return "";
}

/** Link que abre o WhatsApp com a mensagem pronta (para o número, ou para escolher o contato). */
export function whatsappLink(text: string, phone = "") {
  const n = normalizePhone(phone);
  return `https://wa.me/${n}?text=${encodeURIComponent(text)}`;
}

/** Deixa o telefone no formato (11) 91234-5678 quando for um número brasileiro. */
export function formatPhone(raw: string) {
  let d = raw.replace(/\D/g, "");
  if (d.length === 13 && d.startsWith("55")) d = d.slice(2);
  if (d.length === 11) return `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}`;
  if (d.length === 10) return `(${d.slice(0, 2)}) ${d.slice(2, 6)}-${d.slice(6)}`;
  return raw.trim();
}
