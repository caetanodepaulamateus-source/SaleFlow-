"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { IconMinus, IconPlus, IconSearch, IconX } from "@/components/icons";
import { Button, ErrorNote, Field, Input, inputClass, PageHeader, Sheet } from "@/components/ui";
import { useLoad } from "@/components/use-load";
import { addDays, dayKey, money, parseMoney, startOfDay } from "@/lib/format";
import { store } from "@/lib/store";
import { PAYMENT_LABEL, type Customer, type Payment, type Product, type Sale } from "@/lib/types";
import { ReceiptSheet } from "@/components/receipt";
import { formatPhone } from "@/lib/receipt";

/** Um item do carrinho. productId null: vendido sem cadastro (avulso). */
type Line = { key: string; productId: string | null; name: string; price: number; cost: number; quantity: number };

/** O que veio do painel "sem cadastro": item avulso ou produto recém-cadastrado. */
type Extra = { productId: string | null; name: string; price: number; cost: number; quantity: number };

export default function Vender() {
  const { data, error, reload } = useLoad(
    () => Promise.all([store.listProducts(), store.listCustomers()]),
    [],
  );
  const [query, setQuery] = useState("");
  const [cart, setCart] = useState<Line[]>([]);
  const [sheet, setSheet] = useState(false);
  const [done, setDone] = useState<number | null>(null);
  const [receipt, setReceipt] = useState<Sale | null>(null);
  // Painel para vender algo que não está cadastrado (nome já preenchido com a busca).
  const [extra, setExtra] = useState<{ name: string; save: boolean } | null>(null);

  const products = useMemo(() => data?.[0] ?? [], [data]);
  const customers = data?.[1] ?? [];
  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return q ? products.filter((p) => p.name.toLowerCase().includes(q)) : products;
  }, [products, query]);

  const add = (product: Product) =>
    setCart((c) => {
      const found = c.find((l) => l.productId === product.id);
      return found
        ? c.map((l) => (l === found ? { ...l, quantity: l.quantity + 1 } : l))
        : [...c, { key: product.id, productId: product.id, name: product.name, price: product.price, cost: product.cost, quantity: 1 }];
    });

  function addExtra(item: Extra) {
    const key = item.productId ?? `avulso-${Date.now()}`;
    setCart((c) => [...c, { ...item, key }]);
    setExtra(null);
    setQuery("");
    if (item.productId) reload();
  }

  const setQty = (key: string, quantity: number) =>
    setCart((c) =>
      quantity <= 0 ? c.filter((l) => l.key !== key) : c.map((l) => (l.key === key ? { ...l, quantity } : l)),
    );

  const subtotal = cart.reduce((t, l) => t + l.quantity * l.price, 0);
  const typed = query.trim();
  const count = cart.reduce((t, l) => t + l.quantity, 0);

  async function finished(total: number, saleId: string) {
    setCart([]);
    setSheet(false);
    setDone(total);
    reload();
    const today = await store.listSales(startOfDay());
    setReceipt(today.find((s) => s.id === saleId) ?? null);
  }

  return (
    <div className="xl:grid xl:grid-cols-[minmax(0,1fr)_360px] xl:gap-8">
      <div className={cart.length ? "pb-20 xl:pb-0" : ""}>
        <PageHeader title="Nova venda" />
        <ErrorNote message={error} />

        {done !== null && (
          <div className="mb-5 flex items-center justify-between gap-3 rounded-box border border-leaf bg-leaf/10 px-4 py-3">
            <span>
              Venda de <b className="num">{money(done)}</b> registrada.
            </span>
            <button onClick={() => setDone(null)} className="text-muted" aria-label="Fechar">
              <IconX className="h-5 w-5" />
            </button>
          </div>
        )}

        <div className="relative mb-4">
          <IconSearch className="pointer-events-none absolute left-3 top-1/2 h-5 w-5 -translate-y-1/2 text-muted" />
          <Input
            placeholder="Buscar produto"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            className="pl-10"
          />
        </div>

        {data && typed && filtered.length === 0 && (
          <div className="mb-3 rounded-box border border-dashed border-ink/40 bg-card p-4">
            <p className="mb-3">
              Nenhum produto chamado <b>“{typed}”</b>. Quer vender assim mesmo?
            </p>
            <div className="grid gap-2 sm:grid-cols-2">
              <Button variant="primary" onClick={() => setExtra({ name: typed, save: false })}>
                Vender sem cadastrar
              </Button>
              <Button variant="ghost" onClick={() => setExtra({ name: typed, save: true })}>
                Cadastrar e vender
              </Button>
            </div>
          </div>
        )}

        {data && products.length === 0 && !typed && (
          <p className="mb-3 text-sm text-muted">
            Você ainda não tem produtos. Dá para vender assim mesmo, ou{" "}
            <Link href="/produtos" className="font-semibold text-ink underline underline-offset-4">
              cadastrar seus produtos
            </Link>
            .
          </p>
        )}

        <ul className="grid grid-cols-[repeat(auto-fill,minmax(150px,1fr))] gap-2">
          {data && !(typed && filtered.length === 0) && (
            <li>
              <button
                onClick={() => setExtra({ name: typed, save: false })}
                className="flex h-full min-h-[96px] w-full flex-col items-start justify-center rounded-box border border-dashed border-ink/40 bg-card p-3 text-left transition-colors hover:border-ink active:bg-paper"
              >
                <span className="flex items-center gap-1.5 font-semibold text-green">
                  <IconPlus className="h-4 w-4" /> Item sem cadastro
                </span>
                <span className="mt-1 text-xs text-muted">Digite o nome e o valor na hora</span>
              </button>
            </li>
          )}
          {filtered.map((p) => {
            const inCart = cart.find((l) => l.productId === p.id)?.quantity ?? 0;
            return (
              <li key={p.id}>
                <button
                  onClick={() => add(p)}
                  className={`relative flex h-full w-full flex-col items-start rounded-box border bg-card p-3 text-left transition-colors active:bg-paper ${
                    inCart ? "border-green ring-1 ring-green" : "border-line hover:border-ink/50"
                  }`}
                >
                  {inCart > 0 && (
                    <span className="num absolute right-2 top-2 grid h-6 min-w-6 place-items-center rounded-full bg-green px-1.5 text-xs font-semibold text-lime">
                      {inCart}
                    </span>
                  )}
                  <span className="w-full break-words pr-7 font-medium leading-snug">{p.name}</span>
                  <span className="num mt-2 whitespace-nowrap font-semibold">{money(p.price)}</span>
                  <span className={`text-xs ${p.stock <= 0 ? "text-brick" : "text-muted"}`}>
                    {p.stock} em estoque
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      </div>

      {/* Computador: carrinho ao lado */}
      <aside className="hidden xl:block">
        <div className="sticky top-8 rounded-box border-2 border-green bg-card p-4">
          <Checkout
            cart={cart}
            customers={customers}
            subtotal={subtotal}
            setQty={setQty}
            onDone={finished}
            onCustomersChanged={reload}
          />
        </div>
      </aside>

      {/* Celular: barra fixa com o total */}
      {cart.length > 0 && (
        <div className="fixed inset-x-0 bottom-[calc(4rem+env(safe-area-inset-bottom))] z-30 border-t border-ink bg-card p-3 md:bottom-0 md:left-56 xl:hidden">
          <button
            className="flex h-12 w-full items-center justify-between rounded-box bg-green px-4 font-semibold text-lime"
            onClick={() => setSheet(true)}
          >
            <span>
              Fechar venda <span className="font-normal opacity-80">· {count} {count === 1 ? "item" : "itens"}</span>
            </span>
            <span className="num text-lg">{money(subtotal)}</span>
          </button>
        </div>
      )}
      {extra && (
        <ExtraSheet
          initialName={extra.name}
          initialSave={extra.save}
          onAdd={addExtra}
          onClose={() => setExtra(null)}
        />
      )}
      {receipt && <ReceiptSheet sale={receipt} title="Venda registrada" onClose={() => setReceipt(null)} />}
      {sheet && (
        <Sheet title="Fechar venda" onClose={() => setSheet(false)}>
          <Checkout cart={cart} customers={customers} subtotal={subtotal} setQty={setQty} onDone={finished} onCustomersChanged={reload} />
        </Sheet>
      )}
    </div>
  );
}

function Checkout({
  cart,
  customers,
  subtotal,
  setQty,
  onDone,
  onCustomersChanged,
}: {
  cart: Line[];
  customers: Customer[];
  subtotal: number;
  setQty: (key: string, q: number) => void;
  onDone: (total: number, saleId: string) => void;
  onCustomersChanged: () => void;
}) {
  const [payment, setPayment] = useState<Payment>("pix");
  const [customerId, setCustomerId] = useState("");
  const [discountText, setDiscountText] = useState("");
  const [dueDate, setDueDate] = useState(() => dayKey(addDays(new Date(), 30)));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const discount = Math.min(parseMoney(discountText), subtotal);
  const total = subtotal - discount;

  async function submit() {
    if (payment === "fiado" && !customerId) {
      setError("No fiado, escolha quem está levando. Assim você sabe quem deve.");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const saleId = await store.createSale({
        customerId: customerId || null,
        payment,
        discount,
        items: cart.map((l) => ({
          productId: l.productId,
          productName: l.name,
          quantity: l.quantity,
          unitPrice: l.price,
          unitCost: l.cost,
        })),
        dueDate: payment === "fiado" ? dueDate || null : null,
      });
      setDiscountText("");
      setCustomerId("");
      onDone(total, saleId);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  if (cart.length === 0) {
    return (
      <p className="py-6 text-center text-muted">
        Toque nos produtos para adicionar à venda, ou em “Item sem cadastro” para vender qualquer coisa.
      </p>
    );
  }

  return (
    <div className="space-y-4">
      <ErrorNote message={error} />
      <ul className="divide-y divide-line border-y border-line">
        {cart.map((l) => (
          <li key={l.key} className="flex items-center gap-2 py-2">
            <div className="min-w-0 flex-1">
              <div className="truncate font-medium">{l.name}</div>
              <div className="num text-sm text-muted">
                {money(l.price * l.quantity)}
                {!l.productId && <span className="ml-1.5 font-sans text-xs">· sem cadastro</span>}
              </div>
            </div>
            <div className="flex items-center rounded-box border border-line">
              <button className="grid h-9 w-9 place-items-center" onClick={() => setQty(l.key, l.quantity - 1)} aria-label="Menos">
                <IconMinus className="h-4 w-4" />
              </button>
              <span className="num w-7 text-center font-semibold">{l.quantity}</span>
              <button className="grid h-9 w-9 place-items-center" onClick={() => setQty(l.key, l.quantity + 1)} aria-label="Mais">
                <IconPlus className="h-4 w-4" />
              </button>
            </div>
          </li>
        ))}
      </ul>

      <Field label="Pagamento">
        <div className="grid grid-cols-3 gap-1.5 sm:grid-cols-5">
          {(Object.keys(PAYMENT_LABEL) as Payment[]).map((p) => (
            <button
              key={p}
              type="button"
              onClick={() => setPayment(p)}
              className={`h-10 rounded-box border text-sm font-semibold ${
                payment === p ? "border-green bg-green text-lime" : "border-line bg-card"
              }`}
            >
              {PAYMENT_LABEL[p]}
            </button>
          ))}
        </div>
      </Field>

      {payment === "fiado" && (
        <Field label="Vai pagar até">
          <Input type="date" value={dueDate} min={dayKey()} onChange={(e) => setDueDate(e.target.value)} />
          <span className="mt-1 block text-xs text-muted">A venda fica em Fiado até você marcar que recebeu.</span>
        </Field>
      )}

      <CustomerPicker
        customers={customers}
        value={customerId}
        onChange={setCustomerId}
        onSaved={onCustomersChanged}
      />

      <Field label="Desconto (R$)">
        <Input inputMode="decimal" placeholder="0,00" value={discountText} onChange={(e) => setDiscountText(e.target.value)} />
      </Field>

      <div className="border-t-2 border-ink pt-3">
        {discount > 0 && (
          <div className="flex justify-between text-sm text-muted">
            <span>Subtotal</span>
            <span className="num">{money(subtotal)}</span>
          </div>
        )}
        <div className="flex items-baseline justify-between">
          <span className="font-semibold">Total</span>
          <span className="num text-3xl font-semibold">{money(total)}</span>
        </div>
      </div>

      <Button variant="primary" className="h-12 w-full text-base" disabled={busy} onClick={submit}>
        {busy ? "Registrando…" : payment === "fiado" ? "Anotar no fiado" : "Concluir venda"}
      </Button>
    </div>
  );
}

/**
 * Vende algo que não está cadastrado: só nome e valor. Se marcar "Salvar nos
 * meus produtos", cadastra o produto ali mesmo e ele já entra na venda.
 */
function ExtraSheet({
  initialName,
  initialSave,
  onAdd,
  onClose,
}: {
  initialName: string;
  initialSave: boolean;
  onAdd: (item: Extra) => void;
  onClose: () => void;
}) {
  const [name, setName] = useState(initialName);
  const [priceText, setPriceText] = useState("");
  const [qtyText, setQtyText] = useState("1");
  const [save, setSave] = useState(initialSave);
  const [costText, setCostText] = useState("");
  const [leftText, setLeftText] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const price = parseMoney(priceText);
  const cost = parseMoney(costText);
  const quantity = Math.max(1, parseInt(qtyText) || 1);
  const ok = name.trim() !== "" && price > 0;

  async function submit() {
    if (!ok) return;
    setBusy(true);
    setError(null);
    try {
      let productId: string | null = null;
      if (save) {
        // O estoque informado é o que sobra depois desta venda.
        const left = Math.max(0, parseInt(leftText) || 0);
        productId = await store.saveProduct({ name: name.trim(), price, cost, stock: left + quantity });
      }
      onAdd({ productId, name: name.trim(), price, cost, quantity });
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  }

  return (
    <Sheet title="Item sem cadastro" onClose={onClose}>
      <form
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          submit();
        }}
      >
        <ErrorNote message={error} />
        <Field label="O que vendeu">
          <Input
            placeholder="Ex.: Bolo de pote"
            value={name}
            onChange={(e) => setName(e.target.value)}
            autoFocus={!initialName}
          />
        </Field>
        <div className="grid grid-cols-[1fr_1fr_90px] gap-3">
          <Field label="Valor (R$)">
            <Input
              inputMode="decimal"
              placeholder="0,00"
              value={priceText}
              onChange={(e) => setPriceText(e.target.value)}
              autoFocus={!!initialName}
            />
          </Field>
          <Field label="Custo (R$)">
            <Input inputMode="decimal" placeholder="0,00" value={costText} onChange={(e) => setCostText(e.target.value)} />
          </Field>
          <Field label="Qtd.">
            <Input inputMode="numeric" value={qtyText} onChange={(e) => setQtyText(e.target.value.replace(/\D/g, ""))} />
          </Field>
        </div>
        {price > 0 && (
          <p className={`-mt-2 text-sm ${cost > 0 ? "text-muted" : "text-brick"}`}>
            {cost > 0 ? (
              <>
                Lucro neste item: <b className="num">{money((price - cost) * quantity)}</b>
              </>
            ) : (
              "Sem o custo, o lucro do relatório conta o valor inteiro como lucro."
            )}
          </p>
        )}

        <label className="flex cursor-pointer items-start gap-3 rounded-box border border-line bg-card p-3">
          <input
            type="checkbox"
            className="mt-0.5 h-5 w-5 accent-[var(--color-green)]"
            checked={save}
            onChange={(e) => setSave(e.target.checked)}
          />
          <span>
            <span className="block font-semibold">Salvar nos meus produtos</span>
            <span className="block text-sm text-muted">Na próxima venda ele já aparece na lista. Se não marcar, vende só desta vez.</span>
          </span>
        </label>

        {save && (
          <div className="grid grid-cols-2 gap-3">
            <Field label="Sobram no estoque" hint="Depois desta venda. Opcional.">
              <Input inputMode="numeric" placeholder="0" value={leftText} onChange={(e) => setLeftText(e.target.value.replace(/\D/g, ""))} />
            </Field>
          </div>
        )}

        <Button type="submit" variant="primary" className="h-12 w-full text-base" disabled={!ok || busy}>
          {busy ? "Salvando…" : `Adicionar à venda${price > 0 ? ` · ${money(price * quantity)}` : ""}`}
        </Button>
      </form>
    </Sheet>
  );
}

/** Escolhe o cliente da venda, ou cadastra um novo (nome + WhatsApp) ali mesmo. */
function CustomerPicker({
  customers,
  value,
  onChange,
  onSaved,
}: {
  customers: Customer[];
  value: string;
  onChange: (id: string) => void;
  onSaved: () => void;
}) {
  const selected = customers.find((c) => c.id === value) ?? null;
  // null: fechado · "novo": cadastrar · Customer: completar o WhatsApp de quem já existe
  const [form, setForm] = useState<"novo" | Customer | null>(null);
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function open(target: "novo" | Customer) {
    setForm(target);
    setName(target === "novo" ? "" : target.name);
    setPhone(target === "novo" ? "" : target.phone);
    setError(null);
  }

  async function save() {
    if (!form || !name.trim()) return;
    setBusy(true);
    setError(null);
    try {
      const base = form === "novo" ? { email: "", notes: "" } : { email: form.email, notes: form.notes };
      const id = await store.saveCustomer({ ...base, name: name.trim(), phone: formatPhone(phone) }, form === "novo" ? undefined : form.id);
      onSaved();
      onChange(id);
      setForm(null);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  if (form) {
    return (
      <div className="space-y-3 rounded-box border border-ink bg-paper p-3">
        <div className="text-[13px] font-semibold uppercase tracking-wide text-muted">
          {form === "novo" ? "Novo cliente" : "WhatsApp do cliente"}
        </div>
        <ErrorNote message={error} />
        <Input placeholder="Nome do cliente" value={name} onChange={(e) => setName(e.target.value)} autoFocus={form === "novo"} />
        <Input
          type="tel"
          inputMode="tel"
          placeholder="WhatsApp: (11) 98888-1234"
          value={phone}
          onChange={(e) => setPhone(e.target.value)}
          autoFocus={form !== "novo"}
        />
        <div className="flex gap-2">
          <Button type="button" className="flex-1" disabled={busy || !name.trim()} onClick={save}>
            Salvar cliente
          </Button>
          <Button type="button" variant="ghost" onClick={() => setForm(null)}>
            Cancelar
          </Button>
        </div>
      </div>
    );
  }

  return (
    <Field label="Cliente">
      <div className="flex gap-2">
        <select className={inputClass} value={value} onChange={(e) => onChange(e.target.value)}>
          <option value="">Sem cliente</option>
          {customers.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>
        <Button type="button" variant="ghost" className="shrink-0" onClick={() => open("novo")}>
          + Novo
        </Button>
      </div>
      {selected && (
        <span className="mt-1 block text-xs text-muted">
          {selected.phone ? (
            <>WhatsApp: <span className="num">{selected.phone}</span> · o comprovante já vai para este número</>
          ) : (
            <>
              Sem WhatsApp cadastrado.{" "}
              <button type="button" className="font-semibold text-ink underline underline-offset-2" onClick={() => open(selected)}>
                Adicionar
              </button>
            </>
          )}
        </span>
      )}
    </Field>
  );
}
