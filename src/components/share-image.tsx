"use client";

import { useEffect, useState } from "react";
import { Button, ErrorNote, Field, Input, Sheet } from "./ui";
import { normalizePhone, whatsappLink } from "@/lib/receipt";
import { saveFile } from "@/lib/save-file";

const WhatsIcon = () => (
  <svg viewBox="0 0 24 24" className="h-5 w-5 shrink-0" fill="currentColor" aria-hidden="true">
    <path d="M12 2a10 10 0 0 0-8.6 15.1L2 22l5-1.3A10 10 0 1 0 12 2zm0 18.2c-1.5 0-3-.4-4.2-1.2l-.3-.2-3 .8.8-2.9-.2-.3A8.2 8.2 0 1 1 12 20.2zm4.5-6.1c-.2-.1-1.5-.7-1.7-.8-.2-.1-.4-.1-.6.1l-.8 1c-.1.2-.3.2-.5.1a6.7 6.7 0 0 1-3.3-2.9c-.3-.4.2-.4.7-1.3.1-.2 0-.3 0-.4l-.8-1.8c-.2-.5-.4-.4-.6-.4h-.5c-.2 0-.4.1-.7.3-.2.3-.9.9-.9 2.1s.9 2.4 1 2.6c.1.2 1.8 2.7 4.3 3.8 1.6.7 2.2.7 3 .6.5-.1 1.5-.6 1.7-1.2.2-.6.2-1.1.2-1.2-.1-.2-.3-.2-.5-.3z" />
  </svg>
);

const green =
  "flex h-12 w-full items-center justify-center gap-2 rounded-box bg-[#1f7a4d] px-4 text-base font-semibold text-white hover:bg-[#17603c] disabled:opacity-50";

/**
 * Mostra uma imagem gerada pelo app e os botões para mandar pelo WhatsApp.
 * No app instalado: um toque abre a lista de compartilhamento do celular.
 * Onde isso não existe: salvar a imagem e abrir a conversa.
 */
export function ShareImageSheet({
  title,
  make,
  filename,
  message,
  contactName,
  phone: initialPhone = "",
  askPhone = false,
  onClose,
  children,
}: {
  title: string;
  /** Gera a imagem. Chamado uma vez ao abrir. */
  make: () => Promise<Blob>;
  filename: string;
  /** Texto que vai junto ao abrir a conversa. */
  message: string;
  contactName?: string | null;
  phone?: string;
  /** Mostra o campo de WhatsApp (comprovante para cliente). */
  askPhone?: boolean;
  onClose: () => void;
  children?: React.ReactNode;
}) {
  const [blob, setBlob] = useState<Blob | null>(null);
  const [url, setUrl] = useState<string | null>(null);
  const [phone, setPhone] = useState(initialPhone);
  const [mode, setMode] = useState<"share" | "steps">("steps");
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let objectUrl: string | null = null;
    let alive = true;
    make()
      .then((b) => {
        if (!alive) return;
        objectUrl = URL.createObjectURL(b);
        setBlob(b);
        setUrl(objectUrl);
        const file = new File([b], filename, { type: "image/png" });
        if (navigator.canShare?.({ files: [file] })) setMode("share");
      })
      .catch((e: Error) => alive && setError(e.message));
    return () => {
      alive = false;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
    // Gera uma vez por abertura.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const first = contactName?.trim().split(/\s+/)[0];
  const hasPhone = normalizePhone(phone) !== "";
  const chat = whatsappLink(message, phone);

  async function share() {
    if (!blob) return;
    setError(null);
    try {
      await navigator.share({ files: [new File([blob], filename, { type: "image/png" })] });
    } catch (e) {
      if ((e as Error).name === "AbortError") return;
      setMode("steps");
    }
  }

  async function save() {
    if (!blob) return;
    setError(null);
    try {
      await saveFile(filename, blob);
      setSaved(true);
    } catch (e) {
      if ((e as { code?: string }).code === "declined") return;
      setError((e as { message?: string }).message ?? "Não foi possível salvar a imagem.");
    }
  }

  return (
    <Sheet title={title} onClose={onClose}>
      <div className="space-y-5">
        <ErrorNote message={error} />
        {children}
        <div className="mx-auto max-w-[320px]">
          {url ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={url} alt={title} className="w-full rounded-box border border-line" />
          ) : (
            <div className="grid h-80 place-items-center rounded-box border border-line text-muted">Gerando imagem…</div>
          )}
        </div>

        {askPhone && (
          <Field label="WhatsApp do cliente" hint={hasPhone ? undefined : "Opcional. Sem número, você escolhe o contato no WhatsApp."}>
            <Input type="tel" inputMode="tel" placeholder="(11) 98888-1234" value={phone} onChange={(e) => setPhone(e.target.value)} />
          </Field>
        )}

        {mode === "share" ? (
          <div className="space-y-2">
            <button className={green} disabled={!blob} onClick={share}>
              <WhatsIcon /> Enviar imagem
            </button>
            <p className="text-center text-xs text-muted">Escolha o WhatsApp na lista e depois o contato.</p>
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
                {saved ? "Imagem salva ✓" : "Salvar imagem"}
              </Button>
            </li>
            <li className="flex items-center gap-3">
              <span className="num grid h-7 w-7 shrink-0 place-items-center rounded-full bg-ink text-sm text-paper">2</span>
              <a href={chat} target="_blank" rel="noopener noreferrer" className={green + " flex-1"}>
                <WhatsIcon /> {hasPhone ? `Abrir conversa com ${first ?? "o cliente"}` : "Abrir o WhatsApp"}
              </a>
            </li>
            <li className="pl-10 text-xs text-muted">Na conversa, toque no clipe (ou no +), escolha Galeria e mande a imagem salva.</li>
          </ol>
        )}
      </div>
    </Sheet>
  );
}
