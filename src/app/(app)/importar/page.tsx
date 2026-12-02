"use client";

import Link from "next/link";
import { useMemo, useRef, useState } from "react";
import { Button, ErrorNote, PageHeader } from "@/components/ui";
import { IconUpload } from "@/components/icons";
import { useIsAdmin } from "@/components/use-admin";
import { money } from "@/lib/format";
import { norm, parseNumber, parseSales, readTable, templateCsv, type ParsedSale } from "@/lib/import-sales";
import { saveFile } from "@/lib/save-file";
import { store } from "@/lib/store";
import { PAYMENT_LABEL, type Customer, type ImportedSale, type Payment, type Product, type Sale } from "@/lib/types";

type Row = ParsedSale & {
  /** Itens com preço resolvido (da planilha ou do cadastro). */
  /** unitCost null: nem a planilha nem o cadastro dizem o custo (pergunta na tela). */
  priced: { productId: string | null; productName: string; quantity: number; unitPrice: number; unitCost: number | null }[];
  total: number;
  /** Produtos que não estão no cadastro. */
  unknown: string[];
  /** Produtos desta venda sem custo conhecido. */
  needCost: string[];
  duplicate: boolean;
  ok: boolean;
};

type Loaded = { fileName: string; rows: Row[]; products: Product[]; customers: Customer[] };

const short = (d: Date) =>
  d.toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", year: "2-digit", hour: "2-digit", minute: "2-digit" });

export default function Importar() {
  const admin = useIsAdmin();
  if (admin === null) return <p className="text-muted">Carregando…</p>;
  if (!admin) {
    return (
      <div>
        <PageHeader title="Importar vendas" />
        <p className="text-muted">Esta função ainda não está disponível na sua conta.</p>
      </div>
    );
  }
  return <ImportarTela />;
}

function ImportarTela() {
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [skip, setSkip] = useState<Set<number>>(new Set());
  const [fallback, setFallback] = useState<Payment>("dinheiro");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<{ count: number; total: number } | null>(null);
  const input = useRef<HTMLInputElement>(null);

  async function downloadTemplate() {
    try {
      const products = await store.listProducts().catch(() => []);
      await saveFile("modelo-vendas-anotou.csv", new Blob([templateCsv(products)], { type: "text/csv;charset=utf-8" }));
    } catch (e) {
      setError((e as Error).message);
    }
  }

  async function pick(file: File) {
    setError(null);
    setDone(null);
    setBusy(true);
    try {
      const table = await readTable(file);
      const { sales } = parseSales(table);
      if (!sales.length) throw new Error("Não achei nenhuma venda nesse arquivo.");
      const [products, customers] = await Promise.all([store.listProducts(), store.listCustomers()]);
      const rows = buildRows(sales, products);

      // Vendas que já estão no app (mesmo dia, mesmo valor, mesmo produto) ficam desmarcadas.
      const dates = rows.filter((r) => r.date).map((r) => r.date!.getTime());
      if (dates.length) {
        const from = new Date(Math.min(...dates));
        from.setHours(0, 0, 0, 0);
        const to = new Date(Math.max(...dates));
        to.setHours(24, 0, 0, 0);
        markDuplicates(rows, await store.listSales(from, to));
      }
      setSkip(new Set(rows.filter((r) => r.duplicate || r.cancelled).map((r) => r.line)));
      setLoaded({ fileName: file.name, rows, products, customers });
    } catch (e) {
      setError((e as Error).message);
      setLoaded(null);
    } finally {
      setBusy(false);
      if (input.current) input.current.value = "";
    }
  }

  const chosen = useMemo(() => (loaded ? loaded.rows.filter((r) => r.ok && !skip.has(r.line)) : []), [loaded, skip]);
  const chosenTotal = chosen.reduce((t, r) => t + r.total, 0);
  const [costs, setCosts] = useState<Record<string, string>>({});
  // Produtos das vendas marcadas que ainda estão sem custo.
  const needCost = useMemo(() => {
    const names = new Map<string, string>();
    for (const r of chosen) for (const n of r.needCost) if (!names.has(norm(n))) names.set(norm(n), n);
    return [...names.values()];
  }, [chosen]);
  const costOf = (name: string) => {
    const t = (costs[norm(name)] ?? "").trim();
    return t ? parseNumber(t) : null;
  };
  const missingCost = needCost.filter((n) => costOf(n) === null || costOf(n)! < 0);

  async function run() {
    if (!loaded || !chosen.length || missingCost.length) return;
    setBusy(true);
    setError(null);
    try {
      // Clientes que ainda não existem são cadastrados com o nome da planilha.
      const byName = new Map(loaded.customers.map((c) => [norm(c.name), c.id]));
      for (const r of chosen) {
        const key = norm(r.customer);
        if (key && !byName.has(key)) {
          byName.set(key, await store.saveCustomer({ name: r.customer, phone: "", email: "", notes: "Veio da importação" }));
        }
      }
      const list: ImportedSale[] = chosen.map((r) => ({
        createdAt: r.date!.toISOString(),
        customerId: r.customer ? byName.get(norm(r.customer)) ?? null : null,
        payment: r.payment ?? fallback,
        discount: r.discount,
        items: r.priced.map((i) => ({ ...i, unitCost: i.unitCost ?? costOf(i.productName) ?? 0 })),
      }));
      await store.importSales(list);
      setDone({ count: list.length, total: chosenTotal });
      setLoaded(null);
    } catch (e) {
      setError(friendly((e as Error).message));
    } finally {
      setBusy(false);
    }
  }

  const fileInput = (
    <input
      ref={input}
      type="file"
      accept=".csv,.xlsx,.txt,.pdf,.xls,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
      className="hidden"
      onChange={(e) => e.target.files?.[0] && pick(e.target.files[0])}
    />
  );

  return (
    <div className="max-w-3xl">
      <PageHeader title="Importar vendas" />
      <ErrorNote message={error} />
      {fileInput}

      {done && (
        <div className="mb-6 rounded-box border-2 border-green bg-lime/30 p-5">
          <p className="text-lg font-bold text-green">
            Pronto! {done.count} {done.count === 1 ? "venda entrou" : "vendas entraram"} ({money(done.total)}).
          </p>
          <p className="mt-1 text-sm text-muted">Elas já aparecem em Vendas, Relatórios e Metas, cada uma no dia em que aconteceu.</p>
          <div className="mt-4 flex flex-wrap gap-2">
            <Link href="/vendas">
              <Button variant="primary">Ver vendas</Button>
            </Link>
            <Link href="/relatorios">
              <Button variant="ghost">Ver relatórios</Button>
            </Link>
          </div>
        </div>
      )}

      {!loaded ? (
        <Start busy={busy} onPick={() => input.current?.click()} onTemplate={downloadTemplate} />
      ) : (
        <Preview
          loaded={loaded}
          skip={skip}
          setSkip={setSkip}
          fallback={fallback}
          setFallback={setFallback}
          chosenCount={chosen.length}
          needCost={needCost}
          missingCost={missingCost.length}
          costs={costs}
          setCost={(name, v) => setCosts((c) => ({ ...c, [norm(name)]: v }))}
          chosenTotal={chosenTotal}
          busy={busy}
          onRun={run}
          onOther={() => input.current?.click()}
        />
      )}
    </div>
  );
}

function Start({ busy, onPick, onTemplate }: { busy: boolean; onPick: () => void; onTemplate: () => void }) {
  return (
    <div className="space-y-5">
      <p className="text-[15px]">
        Já vendeu antes de usar o Anotou? Mande uma planilha com essas vendas e o app preenche tudo sozinho, cada venda no dia em
        que aconteceu.
      </p>

      <button
        onClick={onPick}
        disabled={busy}
        className="flex w-full flex-col items-center gap-2 rounded-box border-2 border-dashed border-green/50 bg-card px-4 py-10 text-center hover:border-green disabled:opacity-50"
      >
        <IconUpload className="h-8 w-8 text-green" />
        <span className="text-lg font-bold text-green">{busy ? "Lendo o arquivo…" : "Escolher arquivo"}</span>
        <span className="text-sm text-muted">Excel (.xlsx) ou CSV</span>
      </button>

      <div className="rounded-box border border-line bg-card p-4">
        <h2 className="font-bold">Não tem uma planilha pronta?</h2>
        <p className="mt-1 text-sm text-muted">
          Baixe o modelo, abra no Excel ou no Google Planilhas, troque os exemplos pelas suas vendas e mande de volta aqui.
        </p>
        <Button variant="ghost" className="mt-3" onClick={onTemplate}>
          Baixar planilha modelo
        </Button>
      </div>

      <div className="text-sm text-muted">
        <p className="mb-1 font-semibold text-ink">Como a planilha precisa estar</p>
        <ul className="list-disc space-y-1 pl-5">
          <li>
            Na primeira linha, o nome das colunas: <b>Data</b>, <b>Produto</b>, <b>Quantidade</b>, <b>Valor unitário</b>,{" "}
            <b>Custo unitário</b>, <b>Pagamento</b> e <b>Cliente</b>. Só a Data e o valor (ou o produto) são obrigatórios.
          </li>
          <li>
            O custo serve para o lucro e as metas ficarem certos. Sem a coluna, o app usa o custo do produto cadastrado e, se não tiver,
            pergunta antes de importar.
          </li>
          <li>Uma venda por linha. Se não tiver hora, a venda entra ao meio-dia.</li>
          <li>Planilha baixada de outro sistema também serve: o app procura as colunas pelo nome.</li>
          <li>O estoque não muda, porque essas vendas já aconteceram.</li>
          <li>PDF ainda não. Se o PDF veio de um sistema, veja se ele deixa baixar em Excel ou CSV.</li>
        </ul>
      </div>
    </div>
  );
}

function Preview({
  loaded,
  skip,
  setSkip,
  fallback,
  setFallback,
  chosenCount,
  chosenTotal,
  needCost,
  missingCost,
  costs,
  setCost,
  busy,
  onRun,
  onOther,
}: {
  loaded: Loaded;
  skip: Set<number>;
  setSkip: (s: Set<number>) => void;
  fallback: Payment;
  setFallback: (p: Payment) => void;
  chosenCount: number;
  chosenTotal: number;
  needCost: string[];
  missingCost: number;
  costs: Record<string, string>;
  setCost: (name: string, value: string) => void;
  busy: boolean;
  onRun: () => void;
  onOther: () => void;
}) {
  const { rows } = loaded;
  const bad = rows.filter((r) => !r.ok);
  const dups = rows.filter((r) => r.ok && r.duplicate);
  const noPayment = rows.some((r) => r.ok && !r.payment);
  const unknown = [...new Set(rows.flatMap((r) => r.unknown))];
  const dates = rows.filter((r) => r.ok).map((r) => r.date!.getTime());
  const toggle = (line: number) => {
    const next = new Set(skip);
    if (next.has(line)) next.delete(line);
    else next.add(line);
    setSkip(next);
  };

  return (
    <div>
      <div className="mb-4 rounded-box border border-line bg-card p-4">
        <div className="text-sm text-muted">{loaded.fileName}</div>
        <div className="mt-1 text-xl font-bold">
          {rows.length - bad.length} {rows.length - bad.length === 1 ? "venda encontrada" : "vendas encontradas"}
        </div>
        {dates.length > 0 && (
          <div className="text-sm text-muted">
            de {new Date(Math.min(...dates)).toLocaleDateString("pt-BR")} a {new Date(Math.max(...dates)).toLocaleDateString("pt-BR")}
          </div>
        )}
      </div>

      <div className="mb-4 space-y-2 text-sm">
        {bad.length > 0 && (
          <Note tone="brick">
            {bad.length === 1 ? "1 linha tem problema e não vai entrar" : `${bad.length} linhas têm problema e não vão entrar`} (estão em
            vermelho na lista). Se quiser, corrija na planilha e mande de novo.
          </Note>
        )}
        {dups.length > 0 && (
          <Note tone="amber">
            {dups.length === 1 ? "1 venda parece já estar" : `${dups.length} vendas parecem já estar`} no app (mesmo dia, produto e
            valor). Deixei desmarcada para não contar duas vezes. Se for outra venda, é só marcar.
          </Note>
        )}
        {unknown.length > 0 && (
          <Note tone="muted">
            {unknown.length === 1 ? "1 produto não está" : `${unknown.length} produtos não estão`} no seu cadastro ({unknown.slice(0, 4).join(", ")}
            {unknown.length > 4 ? "…" : ""}). Eles entram com o nome da planilha.
          </Note>
        )}
        {needCost.length > 0 && (
          <div className="rounded-box border-2 border-amber/50 bg-card p-3">
            <p className="font-semibold text-ink">Quanto custou cada unidade?</p>
            <p className="mb-3 text-muted">
              A planilha não diz o custo destes produtos. Preencha para o lucro e as metas ficarem certos (se não teve custo, coloque 0).
            </p>
            <div className="space-y-2">
              {needCost.map((name) => {
                const v = costs[norm(name)] ?? "";
                return (
                  <label key={name} className="flex items-center justify-between gap-3">
                    <span className="min-w-0 flex-1 truncate">{name}</span>
                    <span className="flex items-center gap-1">
                      <span className="text-muted">R$</span>
                      <input
                        inputMode="decimal"
                        placeholder="0,00"
                        value={v}
                        onChange={(e) => setCost(name, e.target.value)}
                        className={`h-10 w-28 rounded-box border bg-paper px-2 text-right text-[16px] outline-none focus:border-ink ${v.trim() ? "border-line" : "border-amber"}`}
                        aria-label={`Custo de ${name}`}
                      />
                    </span>
                  </label>
                );
              })}
            </div>
            <p className="mt-3 text-xs text-muted">Dica: coloque uma coluna &quot;Custo unitário&quot; na planilha e o app já pega sozinho.</p>
          </div>
        )}
        {noPayment && (
          <label className="flex flex-wrap items-center gap-2 rounded-box border border-line bg-card px-3 py-2">
            <span>Vendas sem forma de pagamento na planilha entram como</span>
            <select
              value={fallback}
              onChange={(e) => setFallback(e.target.value as Payment)}
              className="h-9 rounded-box border border-line bg-paper px-2 font-semibold"
            >
              {(Object.keys(PAYMENT_LABEL) as Payment[]).map((p) => (
                <option key={p} value={p}>
                  {PAYMENT_LABEL[p]}
                </option>
              ))}
            </select>
          </label>
        )}
      </div>

      <ul className="mb-28 divide-y divide-line border-y border-line md:mb-6">
        {rows.map((r) => {
          const on = r.ok && !skip.has(r.line);
          return (
            <li key={r.line} className={`flex gap-3 py-3 ${r.ok ? "" : "text-brick"}`}>
              <input
                type="checkbox"
                checked={on}
                disabled={!r.ok}
                onChange={() => toggle(r.line)}
                className="mt-1 h-5 w-5 shrink-0 accent-[var(--color-green)]"
                aria-label={`Importar a venda da linha ${r.line}`}
              />
              <div className={`min-w-0 flex-1 ${on || !r.ok ? "" : "opacity-50"}`}>
                <div className="flex items-baseline justify-between gap-3">
                  <div className="truncate font-semibold">
                    {r.items.map((i) => `${i.quantity}× ${i.productName}`).join(", ")}
                  </div>
                  <div className="num shrink-0 font-semibold">{r.ok ? money(r.total) : ""}</div>
                </div>
                <div className="text-sm text-muted">
                  {r.date ? short(r.date) : "sem data"}
                  {" · "}
                  {r.payment ? PAYMENT_LABEL[r.payment] : <i>{PAYMENT_LABEL[fallback]} (padrão)</i>}
                  {r.customer && ` · ${r.customer}`}
                  {r.discount > 0 && ` · desconto ${money(r.discount)}`}
                </div>
                {!r.ok && <div className="text-sm font-semibold">Linha {r.line}: {r.problems.join(", ")}</div>}
                {r.ok && r.duplicate && <div className="text-sm text-amber">Parece que já está no app</div>}
                {r.ok && r.cancelled && <div className="text-sm text-amber">Estava como cancelada na planilha</div>}
              </div>
            </li>
          );
        })}
      </ul>

      <div className="fixed inset-x-0 bottom-[calc(4rem+env(safe-area-inset-bottom))] z-20 border-t border-line bg-paper/95 px-4 py-3 backdrop-blur md:static md:border-0 md:bg-transparent md:p-0">
        <div className="mx-auto flex max-w-3xl flex-wrap items-center gap-2">
          <Button variant="primary" disabled={busy || !chosenCount || missingCost > 0} onClick={onRun} className="flex-1 md:flex-none">
            {busy
              ? "Importando…"
              : missingCost > 0
                ? `Falta o custo de ${missingCost} ${missingCost === 1 ? "produto" : "produtos"}`
                : `Importar ${chosenCount} ${chosenCount === 1 ? "venda" : "vendas"} · ${money(chosenTotal)}`}
          </Button>
          <Button variant="ghost" disabled={busy} onClick={onOther}>
            Outro arquivo
          </Button>
        </div>
      </div>
    </div>
  );
}

function Note({ tone, children }: { tone: "brick" | "amber" | "muted"; children: React.ReactNode }) {
  const style = {
    brick: "border-brick/40 bg-brick/5 text-brick",
    amber: "border-amber/40 bg-amber/5 text-amber",
    muted: "border-line bg-card text-muted",
  }[tone];
  return <p className={`rounded-box border px-3 py-2 ${style}`}>{children}</p>;
}

/** Acha o preço de cada item (planilha ou cadastro) e confere se a linha pode entrar. */
function buildRows(sales: ParsedSale[], products: Product[]): Row[] {
  const byName = new Map(products.map((p) => [norm(p.name), p]));
  return sales.map((s) => {
    const problems = [...s.problems];
    const unknown: string[] = [];
    const needCost: string[] = [];
    const priced = s.items.map((i) => {
      const p = byName.get(norm(i.productName));
      if (!p && i.productName !== "Venda") unknown.push(i.productName);
      const unitPrice = i.unitPrice ?? p?.price ?? null;
      if (unitPrice === null) problems.push(`sem valor para "${i.productName}"`);
      // Custo: o da planilha (custo da época) vem primeiro; depois o do cadastro.
      const unitCost = i.unitCost ?? (p && p.cost > 0 ? p.cost : null);
      if (unitCost === null) needCost.push(p?.name ?? i.productName);
      return {
        productId: p?.id ?? null,
        productName: p?.name ?? i.productName,
        quantity: i.quantity,
        unitPrice: unitPrice ?? 0,
        unitCost,
      };
    });
    const subtotal = priced.reduce((t, i) => t + i.quantity * i.unitPrice, 0);
    const discount = Math.min(s.discount, subtotal);
    const ok = problems.length === 0 && subtotal > 0;
    if (problems.length === 0 && subtotal <= 0) problems.push("valor zerado");
    return {
      ...s,
      problems,
      discount,
      priced,
      total: Math.round((subtotal - discount) * 100) / 100,
      unknown: ok ? unknown : [],
      needCost: ok ? needCost : [],
      duplicate: false,
      ok,
    };
  });
}

function markDuplicates(rows: Row[], existing: Sale[]) {
  const sig = (day: string, total: number, first: string) => `${day}|${total.toFixed(2)}|${norm(first)}`;
  const dayOf = (d: Date) => d.toLocaleDateString("pt-BR");
  const pool = new Map<string, number>();
  for (const s of existing) {
    if (s.status !== "concluida") continue;
    const k = sig(dayOf(new Date(s.createdAt)), s.total, s.items[0]?.productName ?? "");
    pool.set(k, (pool.get(k) ?? 0) + 1);
  }
  for (const r of rows) {
    if (!r.ok) continue;
    const k = sig(dayOf(r.date!), r.total, r.priced[0]?.productName ?? "");
    const n = pool.get(k) ?? 0;
    if (n > 0) {
      r.duplicate = true;
      pool.set(k, n - 1);
    }
  }
}

function friendly(msg: string) {
  if (/sales_payment_check/.test(msg)) return "Uma das formas de pagamento da planilha ainda não está ligada no banco de dados.";
  return msg;
}
