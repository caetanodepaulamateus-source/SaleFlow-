"use client";

import { useState } from "react";
import { IconSearch } from "@/components/icons";
import { Button, Empty, ErrorNote, Field, Input, PageHeader, Sheet } from "@/components/ui";
import { useLoad } from "@/components/use-load";
import { money, moneyInput, parseMoney } from "@/lib/format";
import { store } from "@/lib/store";
import type { Product } from "@/lib/types";

export default function Produtos() {
  const { data, error, reload } = useLoad(() => store.listProducts(), []);
  const [editing, setEditing] = useState<Product | "novo" | null>(null);
  const [query, setQuery] = useState("");

  const list = (data ?? []).filter((p) => p.name.toLowerCase().includes(query.trim().toLowerCase()));

  return (
    <div>
      <PageHeader title="Produtos" action={<Button onClick={() => setEditing("novo")}>Novo produto</Button>} />
      <ErrorNote message={error} />

      {data && data.length > 0 && (
        <div className="relative mb-4">
          <IconSearch className="pointer-events-none absolute left-3 top-1/2 h-5 w-5 -translate-y-1/2 text-muted" />
          <Input placeholder="Buscar produto" value={query} onChange={(e) => setQuery(e.target.value)} className="pl-10" />
        </div>
      )}

      {!data ? (
        <p className="text-muted">Carregando…</p>
      ) : data.length === 0 ? (
        <Empty>Nenhum produto cadastrado. Comece pelo botão “Novo produto”.</Empty>
      ) : (
        <table className="w-full border-y border-line text-left">
          <thead className="text-[12px] uppercase tracking-wide text-muted">
            <tr className="border-b border-line">
              <th className="py-2 font-semibold">Produto</th>
              <th className="hidden py-2 text-right font-semibold sm:table-cell">Custo</th>
              <th className="py-2 text-right font-semibold">Preço</th>
              <th className="py-2 text-right font-semibold">Estoque</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {list.map((p) => (
              <tr key={p.id} onClick={() => setEditing(p)} className="cursor-pointer hover:bg-card">
                <td className="py-3 pr-2 font-medium">{p.name}</td>
                <td className="num hidden py-3 text-right text-muted sm:table-cell">{money(p.cost)}</td>
                <td className="num py-3 text-right">{money(p.price)}</td>
                <td
                  className={`num py-3 text-right font-semibold ${
                    p.stock <= 0 ? "text-brick" : p.stock <= 3 ? "text-amber" : ""
                  }`}
                >
                  {p.stock}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}

      {editing && (
        <ProductForm
          product={editing === "novo" ? null : editing}
          onClose={() => setEditing(null)}
          onSaved={() => {
            setEditing(null);
            reload();
          }}
        />
      )}
    </div>
  );
}

function ProductForm({
  product,
  onClose,
  onSaved,
}: {
  product: Product | null;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [name, setName] = useState(product?.name ?? "");
  const [price, setPrice] = useState(moneyInput(product?.price ?? 0));
  const [cost, setCost] = useState(moneyInput(product?.cost ?? 0));
  const [stock, setStock] = useState(String(product?.stock ?? ""));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const p = parseMoney(price);
  const c = parseMoney(cost);
  const margin = p > 0 && c > 0 ? ((p - c) / p) * 100 : null;

  async function run(fn: () => Promise<void>) {
    setBusy(true);
    setError(null);
    try {
      await fn();
      onSaved();
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  }

  return (
    <Sheet title={product ? "Editar produto" : "Novo produto"} onClose={onClose}>
      <form
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          run(() =>
            store.saveProduct({ name: name.trim(), price: p, cost: c, stock: parseInt(stock) || 0 }, product?.id),
          );
        }}
      >
        <ErrorNote message={error} />
        <Field label="Nome">
          <Input required autoFocus value={name} onChange={(e) => setName(e.target.value)} />
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Preço de venda (R$)">
            <Input required inputMode="decimal" placeholder="0,00" value={price} onChange={(e) => setPrice(e.target.value)} />
          </Field>
          <Field label="Custo (R$)" hint={margin !== null ? `Margem de ${margin.toFixed(0)}%` : "Quanto você paga."}>
            <Input inputMode="decimal" placeholder="0,00" value={cost} onChange={(e) => setCost(e.target.value)} />
          </Field>
        </div>
        <Field label="Estoque (unidades)">
          <Input inputMode="numeric" placeholder="0" value={stock} onChange={(e) => setStock(e.target.value.replace(/[^\d-]/g, ""))} />
        </Field>
        <div className="flex gap-2 pt-2">
          <Button className="flex-1" disabled={busy}>
            Salvar
          </Button>
          {product && (
            <Button
              type="button"
              variant="danger"
              disabled={busy}
              onClick={() => confirm(`Excluir “${product.name}”?`) && run(() => store.deleteProduct(product.id))}
            >
              Excluir
            </Button>
          )}
        </div>
      </form>
    </Sheet>
  );
}
