"use client";

import { useEffect, useState, type CSSProperties } from "react";
import { IconX } from "./icons";

type BtnProps = React.ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: "primary" | "dark" | "ghost" | "danger";
};

export function Button({ variant = "dark", className = "", ...rest }: BtnProps) {
  const styles = {
    primary: "bg-green text-lime hover:bg-green-dark",
    dark: "bg-ink text-paper hover:bg-black",
    ghost: "border border-line bg-card hover:border-ink",
    danger: "border border-brick/40 text-brick hover:bg-brick hover:text-white",
  }[variant];
  return (
    <button
      className={`inline-flex h-11 items-center justify-center gap-2 rounded-box px-4 text-[15px] font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-40 ${styles} ${className}`}
      {...rest}
    />
  );
}

export function Field({
  label,
  hint,
  children,
}: {
  label: string;
  hint?: string;
  children: React.ReactNode;
}) {
  return (
    <label className="block">
      <span className="mb-1 block text-[13px] font-semibold uppercase tracking-wide text-muted">
        {label}
      </span>
      {children}
      {hint && <span className="mt-1 block text-xs text-muted">{hint}</span>}
    </label>
  );
}

export const inputClass =
  "h-11 w-full rounded-box border border-line bg-card px-3 text-[16px] outline-none focus:border-ink";

export function Input(props: React.InputHTMLAttributes<HTMLInputElement>) {
  return <input {...props} className={`${inputClass} ${props.className ?? ""}`} />;
}

/** Painel que sobe de baixo no celular e aparece centralizado no computador. */
export function Sheet({
  title,
  onClose,
  children,
}: {
  title: string;
  onClose: () => void;
  children: React.ReactNode;
}) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = "";
    };
  }, [onClose]);

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-ink/40 md:items-center" onClick={onClose}>
      <div
        className="max-h-[92dvh] w-full overflow-y-auto rounded-t-xl border-t-4 border-green bg-paper p-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))] md:max-w-lg md:rounded-box md:border md:border-t-4"
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-label={title}
      >
        <div className="mb-4 flex items-center justify-between">
          <h2 className="text-lg font-bold">{title}</h2>
          <button onClick={onClose} className="-mr-2 p-2 text-muted hover:text-ink" aria-label="Fechar">
            <IconX />
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}

export function PageHeader({ title, action }: { title: string; action?: React.ReactNode }) {
  return (
    <div className="mb-5 flex items-end justify-between gap-3 border-b-2 border-green pb-3">
      <h1 className="text-2xl font-extrabold tracking-tight text-green md:text-3xl">{title}</h1>
      {action}
    </div>
  );
}

export function Empty({ children }: { children: React.ReactNode }) {
  return (
    <div className="rounded-box border border-dashed border-line px-4 py-10 text-center text-muted">
      {children}
    </div>
  );
}

export function ErrorNote({ message }: { message: string | null }) {
  if (!message) return null;
  return (
    <p className="mb-4 rounded-box border border-brick/40 bg-brick/5 px-3 py-2 text-sm text-brick">
      {message}
    </p>
  );
}

export function Stat({ label, value, note, fit }: { label: string; value: string; note?: string; fit?: number }) {
  // Celular: uma linha (rótulo à esquerda, valor à direita). Telas maiores: coluna.
  // O valor encolhe para caber na coluna (ex.: R$ 1.000.000,00 numa grade de 4),
  // sem passar do tamanho normal de cada tela. 160cqi / nº de letras ≈ largura da coluna.
  // `fit`: nº de letras do maior valor da grade, para todos ficarem do mesmo tamanho.
  return (
    <div
      className="@container flex min-w-0 items-baseline justify-between gap-3 border-l-2 border-current/40 pl-2.5 sm:block md:pl-3"
      style={{ "--len": Math.max(fit ?? value.length, 1) } as CSSProperties}
    >
      <div className="min-w-0 text-[12px] font-semibold uppercase tracking-wide opacity-70">
        {label}
        {note && <span className="block text-xs font-normal normal-case tracking-normal sm:hidden">{note}</span>}
      </div>
      <div className="num shrink-0 whitespace-nowrap text-lg font-semibold sm:mt-0.5 sm:text-[min(20px,calc(160cqi/var(--len)))] md:text-[min(18px,calc(160cqi/var(--len)))] lg:text-[min(24px,calc(160cqi/var(--len)))] xl:text-[min(28px,calc(160cqi/var(--len)))]">
        {value}
      </div>
      {note && <div className="hidden text-xs opacity-70 sm:block">{note}</div>}
    </div>
  );
}

/**
 * Botão de ação perigosa: o primeiro toque pede confirmação,
 * o segundo (em até 4 segundos) executa.
 */
export function ConfirmButton({
  children,
  confirmLabel = "Toque de novo para confirmar",
  onConfirm,
  className = "",
  disabled,
}: {
  children: React.ReactNode;
  confirmLabel?: string;
  onConfirm: () => void;
  className?: string;
  disabled?: boolean;
}) {
  const [armed, setArmed] = useState(false);
  useEffect(() => {
    if (!armed) return;
    const t = setTimeout(() => setArmed(false), 4000);
    return () => clearTimeout(t);
  }, [armed]);
  return (
    <Button
      type="button"
      variant={armed ? "primary" : "danger"}
      className={className}
      disabled={disabled}
      onClick={() => {
        if (armed) {
          setArmed(false);
          onConfirm();
        } else setArmed(true);
      }}
    >
      {armed ? confirmLabel : children}
    </Button>
  );
}
