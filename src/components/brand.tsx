import { useId } from "react";

/** Traço do "S" com a seta: o mesmo desenho do carimbo e do ícone. */
export const S_PATH = "M4.6 25.6c3.6 1 9.6 1.5 13.5-.4 4.4-2.1 3.6-8.4-1.4-9.1-5.3-.7-7.2-6.3-3.3-9 3-2 7.9-1.6 12-.8";
export const ARROW_PATH = "M21.7 2.6l4.1 3.6-3.6 4.4";

/** A marca: círculo de carimbo com o S, com uma textura leve de tinta. */
export function Mark({ className = "h-8 w-8", color = "#17402f" }: { className?: string; color?: string }) {
  const id = useId().replace(/:/g, "");
  return (
    <svg viewBox="0 0 32 32" className={className} aria-hidden>
      <defs>
        <filter id={id} x="-5%" y="-5%" width="110%" height="110%">
          <feTurbulence type="fractalNoise" baseFrequency="2.2" numOctaves="2" seed="7" result="n" />
          <feColorMatrix in="n" type="matrix" values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 -1.5 1.75" result="h" />
          <feComposite in="SourceGraphic" in2="h" operator="in" />
        </filter>
      </defs>
      <g filter={`url(#${id})`}>
        <circle cx="16" cy="16" r="13.6" fill="none" stroke={color} strokeWidth="1.9" />
        <g transform="translate(7.2 7.2) scale(.55)" stroke={color} fill="none" strokeLinecap="round" strokeLinejoin="round">
          <path d={S_PATH} strokeWidth="4.2" />
          <path d={ARROW_PATH} strokeWidth="4" />
        </g>
      </g>
    </svg>
  );
}

/** Marca + nome, como no cabeçalho. */
export function Logo({ size = "md", light = false }: { size?: "md" | "lg"; light?: boolean }) {
  const lg = size === "lg";
  return (
    <span className={`inline-flex items-center gap-2 ${light ? "text-paper" : "text-green"}`}>
      <Mark className={lg ? "h-12 w-12" : "h-8 w-8"} color={light ? "#d2ec5c" : "#17402f"} />
      <span className={`stamp font-bold uppercase ${lg ? "text-[30px] tracking-[0.12em]" : "text-[19px] tracking-[0.1em]"}`}>
        SaleFlow
      </span>
    </span>
  );
}

/** Carimbo completo: dois círculos, "SALEFLOW · VENDEU · ANOTOU" em volta e o S no meio. */
export function Seal({ className = "h-36 w-36", color = "#d2ec5c" }: { className?: string; color?: string }) {
  const id = useId().replace(/:/g, "");
  const ring = "SALEFLOW · VENDEU · ANOTOU · ";
  return (
    <svg viewBox="0 0 240 240" className={className} aria-hidden>
      <defs>
        <path id={`r${id}`} d="M120 120 m-80 0 a80 80 0 1 1 160 0 a80 80 0 1 1 -160 0" />
        <filter id={`f${id}`} x="-5%" y="-5%" width="110%" height="110%">
          <feTurbulence type="fractalNoise" baseFrequency="1.3" numOctaves="3" seed="7" result="n" />
          <feColorMatrix in="n" type="matrix" values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 -1.5 1.7" result="h" />
          <feComposite in="SourceGraphic" in2="h" operator="in" />
        </filter>
      </defs>
      <g filter={`url(#f${id})`} fill="none" stroke={color}>
        <circle cx="120" cy="120" r="108" strokeWidth="7" />
        <circle cx="120" cy="120" r="62" strokeWidth="3" />
        <text fill={color} stroke="none" fontFamily="var(--font-courier), 'Courier Prime', monospace" fontWeight="700" fontSize="21" letterSpacing="2.2">
          <textPath href={`#r${id}`} textLength="497" lengthAdjust="spacing">
            {ring + ring}
          </textPath>
        </text>
        <g transform="translate(78 78) scale(2.6)" strokeLinecap="round" strokeLinejoin="round">
          <path d={S_PATH} strokeWidth="3.4" />
          <path d={ARROW_PATH} strokeWidth="3.2" />
        </g>
      </g>
    </svg>
  );
}
