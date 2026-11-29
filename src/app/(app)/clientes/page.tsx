"use client";

import { useState } from "react";
import { IconSearch } from "@/components/icons";
import { Button, ConfirmButton, Empty, ErrorNote, Field, Input, inputClass, PageHeader, Sheet } from "@/components/ui";
import { useLoad } from "@/components/use-load";
import { dateTime, money } from "@/lib/format";
import { formatPhone } from "@/lib/receipt";
import { store } from "@/lib/store";
import type { Customer, Sale } from "@/lib/types";

export default function Clientes() {
  const { data, error, reload } = useLoad(
    () => Promise.all([store.listCustomers(), store.listSales()]),
    [],
  );
  const [editing, setEditing] = useState<Customer | "novo" | null>(null);
  const [query, setQuery] = useState("");

  const customers = data?.[0] ?? [];
  const sales = (data?.[1] ?? []).filter((s) => s.status === "concluida");
  const totals = new Map<string, { total: number; count: number; last: string }>();
  for (const s of sales) {
    if (!s.customerId) continue;
    const t = totals.get(s.customerId) ?? { total: 0, count: 0, last: s.createdAt };
    t.total += s.total;
    t.count += 1;
    if (s.createdAt > t.last) t.last = s.createdAt;
    totals.set(s.customerId, t);
  }
  const q = query.trim().toLowerCase();
  const list = customers.filter((c) => c.name.toLowerCase().includes(q) || c.phone.includes(q));

  return (
    <div>
      <PageHeader title="Clientes" action={<Button onClick={() => setEditing("novo")}>Novo cliente</Button>} />
      <ErrorNote message={error} />

      {customers.length > 0 && (
        <div className="relative mb-4">
          <IconSearch className="pointer-events-none absolute left-3 top-1/2 h-5 w-5 -translate-y-1/2 text-muted" />
          <Input placeholder="Buscar por nome ou telefone" value={query} onChange={(e) => setQuery(e.target.value)} className="pl-10" />
        </div>
      )}

      {!data ? (
        <p className="text-muted">Carregando…</p>
      ) : customers.length === 0 ? (
        <Empty>Nenhum cliente cadastrado ainda.</Empty>
      ) : (
        <ul className="divide-y divide-line border-y border-line">
          {list.map((c) => {
            const t = totals.get(c.id);
            return (
              <li key={c.id}>
                <button onClick={() => setEditing(c)} className="flex w-full items-center justify-between gap-3 py-3 text-left hover:bg-card">
                  <div className="min-w-0">
                    <div className="truncate font-medium">{c.name}</div>
                    <div className="text-sm text-muted">{c.phone || c.email || "Sem contato"}</div>
                  </div>
                  <div className="shrink-0 text-right">
                    <div className="num font-semibold">{money(t?.total ?? 0)}</div>
                    <div className="text-xs text-muted">
                      {t ? `${t.count} ${t.count === 1 ? "compra" : "compras"}` : "Nenhuma compra"}
                    </div>
                  </div>
                </button>
              </li>
            );
          })}
        </ul>
      )}

      {editing && (
        <CustomerForm
          customer={editing === "novo" ? null : editing}
          history={editing === "novo" ? [] : sales.filter((s) => s.customerId === editing.id)}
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

function CustomerForm({
  customer,
  history,
  onClose,
  onSaved,
}: {
  customer: Customer | null;
  history: Sale[];
  onClose: () => void;
  onSaved: () => void;
}) {
  const [form, setForm] = useState({
    name: customer?.name ?? "",
    phone: customer?.phone ?? "",
    email: customer?.email ?? "",
    notes: customer?.notes ?? "",
  });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
    setForm({ ...form, [k]: e.target.value });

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
    <Sheet title={customer ? customer.name : "Novo cliente"} onClose={onClose}>
      <form
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          run(async () => {
            await store.saveCustomer({ ...form, name: form.name.trim(), phone: formatPhone(form.phone) }, customer?.id);
          });
        }}
      >
        <ErrorNote message={error} />
        <Field label="Nome">
          <Input required autoFocus={!customer} value={form.name} onChange={set("name")} />
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="WhatsApp">
            <Input type="tel" inputMode="tel" placeholder="(11) 98888-1234" value={form.phone} onChange={set("phone")} />
          </Field>
          <Field label="E-mail">
            <Input type="email" value={form.email} onChange={set("email")} />
          </Field>
        </div>
        <Field label="Observações">
          <textarea className={`${inputClass} h-20 py-2`} value={form.notes} onChange={set("notes")} />
        </Field>
        <div className="flex gap-2">
          <Button className="flex-1" disabled={busy}>
            Salvar
          </Button>
          {customer && (
            <ConfirmButton disabled={busy} confirmLabel="Confirmar exclusão" onConfirm={() => run(() => store.deleteCustomer(customer.id))}>
              Excluir
            </ConfirmButton>
          )}
        </div>
      </form>

      {customer && (
        <div className="mt-6">
          <h3 className="mb-2 text-[13px] font-semibold uppercase tracking-wide text-muted">Histórico de compras</h3>
          {history.length === 0 ? (
            <p className="text-sm text-muted">Nenhuma compra registrada.</p>
          ) : (
            <ul className="divide-y divide-line border-y border-line text-sm">
              {history.map((s) => (
                <li key={s.id} className="flex justify-between gap-3 py-2">
                  <span className="min-w-0 truncate">
                    <span className="num text-muted">{dateTime(s.createdAt)}</span>{" "}
                    {s.items.map((i) => `${i.quantity}× ${i.productName}`).join(", ")}
                  </span>
                  <span className="num shrink-0 font-semibold">{money(s.total)}</span>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </Sheet>
  );
}
