"use client";

import { useState } from "react";
import { IconMinus, IconPlus, IconX } from "./icons";
import { Button, ConfirmButton, ErrorNote, Field, Input, inputClass, Sheet } from "./ui";
import { useLoad } from "./use-load";
import { money, moneyInput, parseMoney } from "@/lib/format";
import { refreshClosings, saleDay, saleProfit } from "@/lib/sale-edit";
import { store } from "@/lib/store";
import { PAYMENT_LABEL, shortDay, type Payment, type Sale, type SaleItem } from "@/lib/types";

/** Um item na tela de edição (valores como texto, do jeito que a pessoa digita). */
type Line = {
  key: string;
  productId: string | null;
  name: string;
  qty: number;
  price: string;
  cost: string;
};

const pad = (n: number) => String(n).padStart(2, "0");
/** "2026-12-04T15:30" no fuso do aparelho, para o campo de data e hora. */
const toLocalInput = (d: Date) =>
  `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;

let seq = 0;
const newKey = () => `l${++seq}`;

const toLine = (i: SaleItem): Line => ({
  key: newKey(),
  productId: i.productId,
  name: i.productName,
  qty: i.quantity,
  price: moneyInput(i.unitPrice),
  cost: moneyInput(i.unitCost),
});

const toItem = (l: Line): SaleItem => ({
  productId: l.productId,
  productName: l.name.trim(),
  quantity: l.qty,
  unitPrice: parseMoney(l.price),
  unitCost: parseMoney(l.cost),
});

/**
 * Corrigir uma venda já feita: itens, quantidade, preço, custo, pagamento,
 * data, cliente e desconto. Ou apagar a venda de vez.
 * O lucro, as metas e os relatórios saem das vendas, então já mostram o valor novo.
 * Se o caixa daquele dia já foi fechado, o fechamento é refeito.
 */
export function EditSaleSheet({ sale, onClose, onSaved }: { sale: Sale; onClose: () => void; onSaved: (msg: string) => void }) {
  const { data } = useLoad(() => Promise.all([store.listProducts(), store.listCustomers(), store.listClosings()]), [sale.id]);
  const [lines, setLines] = useState<Line[]>(() => sale.items.map(toLine));
  const [when, setWhen] = useState(() => toLocalInput(new Date(sale.createdAt)));
  const [payment, setPayment] = useState<Payment>(sale.payment);
  const [dueDate, setDueDate] = useState(sale.dueDate ?? "");
  const [customerId, setCustomerId] = useState(sale.customerId ?? "");
  const [discountText, setDiscountText] = useState(moneyInput(sale.discount));
  const [restock, setRestock] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const products = data?.[0] ?? [];
  const customers = data?.[1] ?? [];
  const items = lines.map(toItem);
  const discount = parseMoney(discountText);
  const before = saleProfit(sale.items, sale.discount);
  const after = saleProfit(items, discount);
  const whenDate = new Date(when);
  const validWhen = when !== "" && !Number.isNaN(whenDate.getTime());
  const newDay = validWhen ? saleDay(whenDate.toISOString()) : saleDay(sale.createdAt);
  const oldDay = saleDay(sale.createdAt);
  const closedDays = [...new Set([oldDay, newDay])].filter((d) => data?.[2].some((c) => c.day === d));
  const hasStockItems = sale.items.some((i) => i.productId);
  const cancelled = sale.status === "cancelada";

  const problem = !lines.length
    ? "A venda precisa de pelo menos um item."
    : lines.some((l) => !l.name.trim())
      ? "Dê um nome para o item sem cadastro."
      : items.some((i) => i.unitPrice <= 0)
        ? "Todo item precisa ter um valor."
        : !validWhen
          ? "Escolha a data e a hora da venda."
          : null;

  const update = (key: string, patch: Partial<Line>) => setLines((ls) => ls.map((l) => (l.key === key ? { ...l, ...patch } : l)));
  const remove = (key: string) => setLines((ls) => ls.filter((l) => l.key !== key));

  function addProduct(id: string) {
    const p = products.find((x) => x.id === id);
    if (!p) return;
    const found = lines.find((l) => l.productId === p.id);
    if (found) update(found.key, { qty: found.qty + 1 });
    else setLines((ls) => [...ls, { key: newKey(), productId: p.id, name: p.name, qty: 1, price: moneyInput(p.price), cost: moneyInput(p.cost) }]);
  }

  async function save() {
    if (problem) return setError(problem);
    if (whenDate.getTime() > new Date().getTime() + 60_000) return setError("A data não pode ser no futuro.");
    setBusy(true);
    setError(null);
    try {
      await store.updateSale(sale.id, {
        createdAt: whenDate.toISOString(),
        customerId: customerId || null,
        payment,
        discount,
        dueDate: payment === "fiado" ? dueDate || null : null,
        items,
      });
      await refreshClosings(store, [oldDay, newDay]);
      onSaved("Venda corrigida. Lucro, metas e relatórios já estão com os valores novos.");
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  }

  async function del() {
    setBusy(true);
    setError(null);
    try {
      await store.deleteSale(sale.id, restock);
      await refreshClosings(store, [oldDay]);
      onSaved("Venda apagada.");
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  }

  const deleteBlock = (
    <div className="space-y-3 rounded-box border border-brick/30 p-3">
      <div className="text-[13px] font-semibold uppercase tracking-wide text-muted">Apagar venda</div>
      <p className="text-sm text-muted">
        Some de vez das vendas, dos relatórios e das metas. {cancelled ? "" : "Para guardar o registro, use Cancelar venda."}
      </p>
      {hasStockItems && !cancelled && (
        <label className="flex cursor-pointer items-center gap-2 text-sm">
          <input type="checkbox" className="h-5 w-5 accent-[var(--color-green)]" checked={restock} onChange={(e) => setRestock(e.target.checked)} />
          Devolver os itens ao estoque
        </label>
      )}
      <ConfirmButton className="w-full" confirmLabel="Toque de novo para apagar" disabled={busy} onConfirm={del}>
        Apagar venda
      </ConfirmButton>
    </div>
  );

  if (cancelled) {
    return (
      <Sheet title="Venda cancelada" onClose={onClose}>
        <div className="space-y-4">
          <ErrorNote message={error} />
          <p className="text-sm text-muted">Venda cancelada não pode ser editada, só apagada.</p>
          {deleteBlock}
        </div>
      </Sheet>
    );
  }

  return (
    <Sheet title="Editar venda" onClose={onClose}>
      <div className="space-y-4">
        <ErrorNote message={error} />

        <div>
          <div className="mb-1 text-[13px] font-semibold uppercase tracking-wide text-muted">Itens</div>
          <ul className="space-y-2">
            {lines.map((l) => {
              const it = toItem(l);
              return (
                <li key={l.key} className="rounded-box border border-line bg-card p-3">
                  <div className="flex items-center gap-2">
                    {l.productId ? (
                      <div className="min-w-0 flex-1 truncate font-medium">{l.name}</div>
                    ) : (
                      <Input
                        aria-label="Nome do item"
                        placeholder="Nome do item"
                        value={l.name}
                        onChange={(e) => update(l.key, { name: e.target.value })}
                        className="h-9 flex-1"
                      />
                    )}
                    <button className="-mr-1 p-1.5 text-muted hover:text-brick" onClick={() => remove(l.key)} aria-label={`Tirar ${l.name || "item"}`}>
                      <IconX className="h-5 w-5" />
                    </button>
                  </div>
                  <div className="mt-2 grid grid-cols-[auto_1fr_1fr] items-end gap-2">
                    <div>
                      <span className="mb-1 block text-[11px] font-semibold uppercase tracking-wide text-muted">Qtd.</span>
                      <div className="flex h-9 items-center rounded-box border border-line bg-paper">
                        <button className="grid h-9 w-8 place-items-center" onClick={() => update(l.key, { qty: Math.max(1, l.qty - 1) })} aria-label="Menos">
                          <IconMinus className="h-4 w-4" />
                        </button>
                        <span className="num w-7 text-center font-semibold">{l.qty}</span>
                        <button className="grid h-9 w-8 place-items-center" onClick={() => update(l.key, { qty: l.qty + 1 })} aria-label="Mais">
                          <IconPlus className="h-4 w-4" />
                        </button>
                      </div>
                    </div>
                    <label>
                      <span className="mb-1 block text-[11px] font-semibold uppercase tracking-wide text-muted">Valor un. (R$)</span>
                      <Input inputMode="decimal" placeholder="0,00" value={l.price} onChange={(e) => update(l.key, { price: e.target.value })} className="h-9" />
                    </label>
                    <label>
                      <span className="mb-1 block text-[11px] font-semibold uppercase tracking-wide text-muted">Custo un. (R$)</span>
                      <Input inputMode="decimal" placeholder="0,00" value={l.cost} onChange={(e) => update(l.key, { cost: e.target.value })} className="h-9" />
                    </label>
                  </div>
                  <div className="mt-1.5 flex justify-between text-sm">
                    <span className="text-muted">
                      {l.productId ? "" : "Sem cadastro · "}
                      {it.unitCost > 0 ? (
                        <>
                          Lucro: <b className="num text-ink">{money((it.unitPrice - it.unitCost) * it.quantity)}</b>
                        </>
                      ) : (
                        <span className="text-brick">Sem custo: conta tudo como lucro</span>
                      )}
                    </span>
                    <b className="num">{money(it.unitPrice * it.quantity)}</b>
                  </div>
                </li>
              );
            })}
          </ul>
          <div className="mt-2 grid grid-cols-[1fr_auto] gap-2">
            <select className={inputClass} value="" onChange={(e) => addProduct(e.target.value)} aria-label="Adicionar produto">
              <option value="">+ Adicionar produto</option>
              {products.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name} · {money(p.price)}
                </option>
              ))}
            </select>
            <Button
              type="button"
              variant="ghost"
              onClick={() => setLines((ls) => [...ls, { key: newKey(), productId: null, name: "", qty: 1, price: "", cost: "" }])}
            >
              + Sem cadastro
            </Button>
          </div>
        </div>

        <Field label="Data e hora">
          <Input type="datetime-local" value={when} max={toLocalInput(new Date())} onChange={(e) => setWhen(e.target.value)} />
        </Field>

        <Field label="Pagamento">
          <div className="grid grid-cols-3 gap-1.5 sm:grid-cols-5">
            {(Object.keys(PAYMENT_LABEL) as Payment[]).map((p) => (
              <button
                key={p}
                type="button"
                onClick={() => setPayment(p)}
                className={`h-10 rounded-box border text-sm font-semibold ${payment === p ? "border-green bg-green text-lime" : "border-line bg-card"}`}
              >
                {PAYMENT_LABEL[p]}
              </button>
            ))}
          </div>
        </Field>

        {payment === "fiado" && (
          <Field label="Vai pagar até" hint={sale.payment === "fiado" && sale.paidAt ? "Este fiado já está marcado como pago e continua assim." : undefined}>
            <Input type="date" value={dueDate} onChange={(e) => setDueDate(e.target.value)} />
          </Field>
        )}
        {sale.payment === "fiado" && payment !== "fiado" && (
          <p className="-mt-2 text-sm text-muted">A venda sai da lista do fiado e passa a contar como paga em {PAYMENT_LABEL[payment]}.</p>
        )}

        <Field label="Cliente">
          <select className={inputClass} value={customerId} onChange={(e) => setCustomerId(e.target.value)}>
            <option value="">Sem cliente</option>
            {customers.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </Field>

        <Field label="Desconto (R$)">
          <Input inputMode="decimal" placeholder="0,00" value={discountText} onChange={(e) => setDiscountText(e.target.value)} />
        </Field>

        <div className="rounded-box border-2 border-ink bg-card p-3 text-sm">
          <div className="grid grid-cols-[1fr_auto_auto] gap-x-4 gap-y-1">
            <span />
            <span className="text-right text-muted">Antes</span>
            <span className="text-right font-semibold">Agora</span>
            <span className="text-muted">Total</span>
            <span className="num text-right text-muted">{money(before.total)}</span>
            <span className="num text-right font-semibold">{money(after.total)}</span>
            <span className="text-muted">Custo</span>
            <span className="num text-right text-muted">{money(before.cost)}</span>
            <span className="num text-right font-semibold">{money(after.cost)}</span>
            <span className="text-muted">Lucro</span>
            <span className="num text-right text-muted">{money(before.profit)}</span>
            <span className={`num text-right font-semibold ${after.profit < 0 ? "text-brick" : "text-green"}`}>{money(after.profit)}</span>
          </div>
        </div>

        {closedDays.length > 0 && (
          <p className="rounded-box border border-line bg-paper px-3 py-2 text-sm text-muted">
            O caixa de {closedDays.map(shortDay).join(" e ")} já foi fechado. Ao salvar, o fechamento desse dia é refeito com os valores novos.
          </p>
        )}

        <Button variant="primary" className="h-12 w-full text-base" disabled={busy || !data} onClick={save}>
          {busy ? "Salvando…" : "Salvar alterações"}
        </Button>

        {deleteBlock}
      </div>
    </Sheet>
  );
}
