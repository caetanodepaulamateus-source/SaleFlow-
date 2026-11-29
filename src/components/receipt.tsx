"use client";

import { useEffect, useState } from "react";
import { ErrorNote, Field, Input, Sheet, Button } from "./ui";
import { useLoad } from "./use-load";
import { normalizePhone, whatsappLink } from "@/lib/receipt";
import { receiptFilename, receiptImage } from "@/lib/receipt-image";
import { saveFile } from "@/lib/save-file";
import { store } from "@/lib/store";
import type { Sale } from "@/lib/types";

/** Mostra a imagem do comprovante e os botões para mandar ao cliente. */
export function ReceiptSheet({ sale, title, onClose }: { sale: Sale; title?: string; onClose: () => void }) {
  const { data } = useLoad(() => Promise.all([store.getSettings(), store.listCustomers()]), [sale.id]);
  const customer = data?.[1].find((c) => c.id === sale.customerId) ?? null;

  return (
    <Sheet title={title ?? "Comprovante"} onClose={onClose}>
      {data ? (
        <ReceiptBody
          sale={sale}
          business={data[0].businessName}
          customerName={customer?.name ?? null}
          customerPhone={customer?.phone ?? ""}
        />
      ) : (
        <p className="py-10 text-center text-muted">Preparando o comprovante…</p>
      )}
    </Sheet>
  );
}

const WhatsIcon = () => (
  <svg viewBox="0 0 24 24" className="h-5 w-5 shrink-0" fill="currentColor" aria-hidden="true">
    <path d="M12 2a10 10 0 0 0-8.6 15.1L2 22l5-1.3A10 10 0 1 0 12 2zm0 18.2c-1.5 0-3-.4-4.2-1.2l-.3-.2-3 .8.8-2.9-.2-.3A8.2 8.2 0 1 1 12 20.2zm4.5-6.1c-.2-.1-1.5-.7-1.7-.8-.2-.1-.4-.1-.6.1l-.8 1c-.1.2-.3.2-.5.1a6.7 6.7 0 0 1-3.3-2.9c-.3-.4.2-.4.7-1.3.1-.2 0-.3 0-.4l-.8-1.8c-.2-.5-.4-.4-.6-.4h-.5c-.2 0-.4.1-.7.3-.2.3-.9.9-.9 2.1s.9 2.4 1 2.6c.1.2 1.8 2.7 4.3 3.8 1.6.7 2.2.7 3 .6.5-.1 1.5-.6 1.7-1.2.2-.6.2-1.1.2-1.2-.1-.2-.3-.2-.5-.3z" />
  </svg>
);

const green = "flex h-12 w-full items-center justify-center gap-2 rounded-box bg-[#1f7a4d] px-4 text-base font-semibold text-white hover:bg-[#17603c] disabled:opacity-50";

function ReceiptBody({
  sale,
  business,
  customerName,
  customerPhone,
}: {
  sale: Sale;
  business: string;
  customerName: string | null;
  customerPhone: string;
}) {
  const [blob, setBlob] = useState<Blob | null>(null);
  const [url, setUrl] = useState<string | null>(null);
  const [phone, setPhone] = useState(customerPhone);
  // "share": o celular abre a lista de apps com a imagem (app instalado).
  // "steps": salvar a imagem e depois abrir a conversa (quando o compartilhamento não está disponível).
  const [mode, setMode] = useState<"share" | "steps">("steps");
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let objectUrl: string | null = null;
    receiptImage(sale, business, customerName)
      .then((b) => {
        objectUrl = URL.createObjectURL(b);
        setBlob(b);
        setUrl(objectUrl);
        const file = new File([b], receiptFilename(sale), { type: "image/png" });
        if (navigator.canShare?.({ files: [file] })) setMode("share");
      })
      .catch((e: Error) => setError(e.message));
    return () => {
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [sale, business, customerName]);

  const first = customerName?.trim().split(/\s+/)[0];
  const hello = first ? `Olá, ${first}! Segue o comprovante da sua compra.` : "Olá! Segue o comprovante da sua compra.";
  const chat = whatsappLink(hello, phone);
  const hasPhone = normalizePhone(phone) !== "";

  async function share() {
    if (!blob) return;
    setError(null);
    try {
      const file = new File([blob], receiptFilename(sale), { type: "image/png" });
      await navigator.share({ files: [file] });
    } catch (e) {
      if ((e as Error).name === "AbortError") return; // a pessoa fechou a lista
      setMode("steps"); // o aparelho não deixou compartilhar: usa o caminho em 2 passos
    }
  }

  async function save() {
    if (!blob) return;
    setError(null);
    try {
      await saveFile(receiptFilename(sale), blob);
      setSaved(true);
    } catch (e) {
      const code = (e as { code?: string }).code;
      if (code === "declined") return;
      setError((e as { message?: string }).message ?? "Não foi possível salvar a imagem.");
    }
  }

  return (
    <div className="space-y-5">
      <ErrorNote message={error} />
      <div className="mx-auto max-w-[320px]">
        {url ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={url} alt="Comprovante da compra" className="w-full rounded-box border border-line" />
        ) : (
          <div className="grid h-80 place-items-center rounded-box border border-line text-muted">Gerando imagem…</div>
        )}
      </div>

      <Field label="WhatsApp do cliente" hint={hasPhone ? undefined : "Opcional. Sem número, você escolhe o contato no WhatsApp."}>
        <Input type="tel" inputMode="tel" placeholder="(11) 98888-1234" value={phone} onChange={(e) => setPhone(e.target.value)} />
      </Field>

      {mode === "share" ? (
        <div className="space-y-2">
          <button className={green} disabled={!blob} onClick={share}>
            <WhatsIcon /> Enviar imagem do comprovante
          </button>
          <p className="text-center text-xs text-muted">Escolha o WhatsApp na lista e depois o contato do cliente.</p>
          {hasPhone && (
            <a href={chat} target="_blank" rel="noopener noreferrer" className="block text-center text-sm text-muted underline underline-offset-4">
              ou abrir a conversa com {first ?? "o cliente"}
            </a>
          )}
        </div>
      ) : (
        <ol className="space-y-3">
          <li className="flex items-center gap-3">
            <span className="num grid h-7 w-7 shrink-0 place-items-center rounded-full bg-ink text-sm text-paper">1</span>
            <Button variant={saved ? "ghost" : "dark"} className="flex-1" disabled={!blob} onClick={save}>
              {saved ? "Imagem salva ✓" : "Salvar imagem do comprovante"}
            </Button>
          </li>
          <li className="flex items-center gap-3">
            <span className="num grid h-7 w-7 shrink-0 place-items-center rounded-full bg-ink text-sm text-paper">2</span>
            <a href={chat} target="_blank" rel="noopener noreferrer" className={green + " flex-1"}>
              <WhatsIcon /> {hasPhone ? `Abrir conversa com ${first ?? "o cliente"}` : "Abrir o WhatsApp"}
            </a>
          </li>
          <li className="pl-10 text-xs text-muted">
            Na conversa, toque no clipe (ou no +), escolha Galeria e mande a imagem salva.
          </li>
        </ol>
      )}
    </div>
  );
}
