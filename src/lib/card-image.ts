/**
 * Base para as imagens que o app manda pelo WhatsApp (comprovante,
 * relatório, fechamento de caixa): um cartão branco com faixa
 * vermelha em cima, sobre fundo de papel, com borda serrilhada embaixo.
 */

export const INK = "#1b1a17";
export const MUTED = "#6e695f";
export const BRICK = "#c2410c";
export const LEAF = "#2f6b3a";
export const LINE = "#dcd6c8";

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
  const sans = (css.getPropertyValue("--font-archivo").trim() || "Archivo") + ", system-ui, sans-serif";
  const mono = (css.getPropertyValue("--font-plex-mono").trim() || "IBM Plex Mono") + ", ui-monospace, monospace";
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
          ctx.strokeStyle = "rgba(27,26,23,.3)";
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

  const measure = pen(false);
  draw(measure);
  const bottom = measure.y;
  const H = bottom + PAD + 6;
  canvas.width = W * S;
  canvas.height = H * S;
  ctx.scale(S, S);

  ctx.fillStyle = "#f3f0e8";
  ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = "#ffffff";
  ctx.shadowColor = "rgba(27,26,23,.18)";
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
  ctx.fillStyle = BRICK;
  ctx.fillRect(PAD, PAD, W - PAD * 2, 5);

  draw(pen(true));

  return new Promise((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("Não foi possível gerar a imagem"))), "image/png"),
  );
}

/** Cabeçalho padrão: nome da loja, subtítulo em caixa alta e uma linha de data. */
export function header(p: Pen, business: string, subtitle: string, when: string) {
  p.font(800, 22);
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
