/**
 * Base para as imagens que o app manda pelo WhatsApp (comprovante,
 * relatório, fechamento de caixa): um cartão branco com faixa
 * verde em cima, sobre fundo de papel, com borda serrilhada embaixo e
 * a marca do SaleFlow no rodapé.
 */

import { ARROW_PATH, S_PATH } from "@/components/brand";

export const INK = "#2a2a26";
export const MUTED = "#6b675d";
export const BRICK = "#b4321f";
export const GREEN = "#17402f";
export const LIME = "#d2ec5c";
export const LEAF = "#2f6b3a";
export const LINE = "#ddd6c6";

export type Pen = {
  /** Linha de base atual; avance com `gap`. */
  y: number;
  L: number;
  R: number;
  W: number;
  inner: number;
  ctx: CanvasRenderingContext2D;
  drawing: boolean;
  font(weight: number, size: number, mono?: boolean): void;
  text(t: string, x: number, align?: CanvasTextAlign, color?: string): void;
  gap(n: number): void;
  dashed(): void;
  wrap(t: string, max: number): string[];
  /** Linha com rótulo à esquerda e valor (mono) à direita. */
  row(label: string, value: string, o?: { size?: number; bold?: boolean; color?: string; valueColor?: string }): void;
  /** Título em caixa alta, pequeno. */
  caps(t: string, align?: "left" | "center"): void;
  /** Barra horizontal de 0 a 1. */
  bar(x: number, w: number, frac: number, color?: string): void;
};

export async function cardImage(draw: (p: Pen) => void, width = 400): Promise<Blob> {
  const css = getComputedStyle(document.documentElement);
  const sans = (css.getPropertyValue("--font-instrument").trim() || "Instrument Sans") + ", system-ui, sans-serif";
  const mono = (css.getPropertyValue("--font-courier").trim() || "Courier Prime") + ", ui-monospace, monospace";
  await document.fonts?.ready;

  const S = 2;
  const PAD = 24;
  const IN = 28;
  const W = width;
  const canvas = document.createElement("canvas");
  const ctx = canvas.getContext("2d")!;

  const pen = (drawing: boolean): Pen => {
    const p: Pen = {
      y: PAD + 30,
      L: PAD + IN,
      R: W - PAD - IN,
      W,
      inner: W - PAD * 2 - IN * 2,
      ctx,
      drawing,
      font: (w, size, m = false) => (ctx.font = `${w} ${size}px ${m ? mono : sans}`),
      text: (t, x, align = "left", color = INK) => {
        if (!drawing) return;
        ctx.fillStyle = color;
        ctx.textAlign = align;
        ctx.fillText(t, x, p.y);
      },
      gap: (n) => (p.y += n),
      dashed: () => {
        p.y += 18;
        if (drawing) {
          ctx.strokeStyle = "rgba(42,42,38,.3)";
          ctx.setLineDash([5, 4]);
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.moveTo(p.L, p.y);
          ctx.lineTo(p.R, p.y);
          ctx.stroke();
          ctx.setLineDash([]);
        }
        p.y += 26;
      },
      wrap: (t, max) => {
        const lines: string[] = [];
        let cur = "";
        for (const w of t.split(/\s+/)) {
          const next = cur ? cur + " " + w : w;
          if (ctx.measureText(next).width > max && cur) {
            lines.push(cur);
            cur = w;
          } else cur = next;
        }
        if (cur) lines.push(cur);
        return lines;
      },
      row: (label, value, o = {}) => {
        const size = o.size ?? 14;
        p.font(o.bold ? 700 : 400, size);
        p.text(label, p.L, "left", o.color ?? (o.bold ? INK : MUTED));
        p.font(o.bold ? 600 : 500, o.bold ? size + 4 : size, true);
        p.text(value, p.R, "right", o.valueColor ?? INK);
      },
      caps: (t, align = "left") => {
        p.font(600, 11);
        if (drawing) ctx.letterSpacing = "1.5px";
        p.text(t.toUpperCase(), align === "center" ? W / 2 : p.L, align, MUTED);
        if (drawing) ctx.letterSpacing = "0px";
      },
      bar: (x, w, frac, color = INK) => {
        if (!drawing) return;
        ctx.fillStyle = LINE;
        ctx.fillRect(x, p.y, w, 6);
        ctx.fillStyle = color;
        ctx.fillRect(x, p.y, Math.max(0, Math.min(1, frac)) * w, 6);
      },
    };
    return p;
  };

  const FOOT = 34;
  const measure = pen(false);
  draw(measure);
  const bottom = measure.y + FOOT;
  const H = bottom + PAD + 6;
  canvas.width = W * S;
  canvas.height = H * S;
  ctx.scale(S, S);

  ctx.fillStyle = "#f7f3ea";
  ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = "#ffffff";
  ctx.shadowColor = "rgba(23,64,47,.18)";
  ctx.shadowBlur = 14;
  ctx.shadowOffsetY = 4;
  ctx.beginPath();
  ctx.moveTo(PAD, PAD);
  ctx.lineTo(W - PAD, PAD);
  ctx.lineTo(W - PAD, bottom);
  const teeth = Math.round((W - PAD * 2) / 22);
  const tw = (W - PAD * 2) / teeth;
  for (let k = teeth; k > 0; k--) {
    ctx.lineTo(PAD + tw * (k - 0.5), bottom + 6);
    ctx.lineTo(PAD + tw * (k - 1), bottom);
  }
  ctx.closePath();
  ctx.fill();
  ctx.shadowColor = "transparent";
  ctx.fillStyle = GREEN;
  ctx.fillRect(PAD, PAD, W - PAD * 2, 6);

  const final = pen(true);
  draw(final);

  // Rodapé com a marca.
  ctx.save();
  ctx.font = `700 11px ${mono}`;
  ctx.letterSpacing = "2px";
  const label = "SALEFLOW";
  const lw = ctx.measureText(label).width;
  const m = 16;
  const x0 = (W - (m + 6 + lw)) / 2;
  const y0 = final.y + 6;
  drawMark(ctx, x0, y0, m, GREEN);
  ctx.globalAlpha = 0.85;
  ctx.fillStyle = GREEN;
  ctx.textAlign = "left";
  ctx.fillText(label, x0 + m + 6, y0 + m / 2 + 4);
  ctx.restore();

  return new Promise((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("Não foi possível gerar a imagem"))), "image/png"),
  );
}

/** Desenha a marca (círculo + S) num quadrado de lado `size`. */
export function drawMark(ctx: CanvasRenderingContext2D, x: number, y: number, size: number, color: string) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(size / 32, size / 32);
  ctx.strokeStyle = color;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.lineWidth = 1.9;
  ctx.beginPath();
  ctx.arc(16, 16, 13.6, 0, Math.PI * 2);
  ctx.stroke();
  ctx.translate(7.2, 7.2);
  ctx.scale(0.55, 0.55);
  ctx.lineWidth = 4.2;
  ctx.stroke(new Path2D(S_PATH));
  ctx.lineWidth = 4;
  ctx.stroke(new Path2D(ARROW_PATH));
  ctx.restore();
}

/**
 * Carimbo inclinado ("PAGO", "CAIXA FECHADO"…) centralizado em `cx`.
 * Ocupa `h` de altura a partir da linha atual; avance o Pen depois.
 */
export function rubberStamp(p: Pen, word: string, cx: number, h = 58) {
  if (!p.drawing) return;
  const { ctx } = p;
  ctx.save();
  ctx.font = `700 ${word.length > 6 ? 19 : 26}px ${getComputedStyle(document.documentElement).getPropertyValue("--font-courier").trim() || "Courier Prime"}, monospace`;
  ctx.letterSpacing = word.length > 6 ? "3px" : "5px";
  const tw = ctx.measureText(word).width;
  const bw = tw + 34;
  const bh = h - 12;
  ctx.translate(cx, p.y + h / 2);
  ctx.rotate(-0.12);
  ctx.globalAlpha = 0.82;
  ctx.strokeStyle = GREEN;
  ctx.fillStyle = GREEN;
  ctx.lineWidth = 3;
  ctx.strokeRect(-bw / 2, -bh / 2, bw, bh);
  ctx.lineWidth = 1.2;
  ctx.strokeRect(-bw / 2 + 5, -bh / 2 + 5, bw - 10, bh - 10);
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(word, 2.5, 1);
  // Falhas de tinta: pontinhos brancos para parecer carimbo de verdade.
  ctx.fillStyle = "#ffffff";
  let seed = word.length * 97;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  for (let i = 0; i < 90; i++) {
    ctx.globalAlpha = 0.25 + rnd() * 0.5;
    ctx.beginPath();
    ctx.arc((rnd() - 0.5) * bw, (rnd() - 0.5) * bh, 0.6 + rnd() * 1.6, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

/** Cabeçalho padrão: nome da loja, subtítulo em caixa alta e uma linha de data. */
export function header(p: Pen, business: string, subtitle: string, when: string) {
  p.font(700, 22);
  for (const line of p.wrap(business || subtitle, p.inner)) {
    p.text(line, p.W / 2, "center");
    p.gap(26);
  }
  p.gap(-4);
  if (business) {
    p.caps(subtitle, "center");
    p.gap(20);
  }
  p.font(400, 13, true);
  p.text(when, p.W / 2, "center", MUTED);
}

export const stamp = (d: Date) =>
  `${d.toLocaleDateString("pt-BR")}  ·  ${d.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })}`;
