// Quem acabou de pagar na Kiwify volta para o app com informações da compra no link
// (configurado como "página de obrigado" na Kiwify). Aqui lemos esse link para o
// cadastro já abrir em "Criar conta" com o e-mail da compra preenchido e travado.

const KEY = "saleflow-compra";
const ORDER_PARAMS = ["order_ref", "order_code", "order_id", "order"];

export type Purchase = { email?: string; order?: string };

/** Guarda o link da compra antes de trocar de tela (a troca pode apagar o "?..."). */
export function rememberPurchase() {
  try {
    if (location.search) sessionStorage.setItem(KEY, location.search);
  } catch {
    /* navegador sem sessionStorage: segue sem */
  }
}

/** `null` quando a pessoa não veio da página de obrigado da Kiwify. */
export function readPurchase(): Purchase | null {
  let search = location.search;
  try {
    search ||= sessionStorage.getItem(KEY) ?? "";
  } catch {
    /* idem */
  }
  // Se a Kiwify juntar os dados dela com outro "?", trata como "&".
  const q = new URLSearchParams(search.replace(/^\?/, "").replace(/\?/g, "&"));
  const email = (q.get("email") ?? "").trim().toLowerCase();
  const order = ORDER_PARAMS.map((p) => q.get(p)?.trim()).find(Boolean);
  if (!q.has("compra") && !email && !order) return null;
  return { email: /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email) ? email : undefined, order };
}

export function forgetPurchase() {
  try {
    sessionStorage.removeItem(KEY);
  } catch {
    /* idem */
  }
}

/** Veio do botão "Testar 30 dias grátis" (link com ?teste=1). */
export function wantsTrial() {
  let search = location.search;
  try {
    search ||= sessionStorage.getItem(KEY) ?? "";
  } catch {
    /* idem */
  }
  return new URLSearchParams(search.replace(/^\?/, "")).has("teste");
}
