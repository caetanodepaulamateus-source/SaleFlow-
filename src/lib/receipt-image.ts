import { money } from "./format";
import { PAYMENT_LABEL, type Sale } from "./types";

/**
 * Desenha o comprovante como imagem PNG (cupom branco sobre fundo de papel).
 * Usa as mesmas fontes do app, lidas das variáveis CSS.
 */
export async function receiptImage(sale: Sale, businessName: string, customerName?: string | null): Promise<Blob> {
  const css = getComputedStyle(document.documentElement);
  const sans = (css.getPropertyValue("--font-archivo").trim() || "Archivo") + ", system-ui, sans-serif";
  const mono = (css.getPropertyValue("--font-plex-mono").trim() || "IBM Plex Mono") + ", ui-monospace, monospace";
  await document.fonts?.ready;

  const S = 2; // resolução dobrada para ficar nítido no celular
  const W = 400;
  const PAD = 24; // borda de papel em volta do cupom
  const IN = 28; // margem interna do cupom
  const inner = W - PAD * 2 - IN * 2;
  const ink = "#1b1a17";
  const muted = "#6e695f";

  const canvas = document.createElement("canvas");
  const ctx = canvas.getContext("2d")!;
  const font = (w: number, size: number, fam = sans) => (ctx.font = `${w} ${size}px ${fam}`);

  // Quebra o nome do produto em linhas que cabem na largura.
  const wrap = (text: string, max: number) => {
    const words = text.split(/\s+/);
    const lines: string[] = [];
    let cur = "";
    for (const w of words) {
      const t = cur ? cur + " " + w : w;
      if (ctx.measureText(t).width > max && cur) {
        lines.push(cur);
        cur = w;
      } else cur = t;
    }
    if (cur) lines.push(cur);
    return lines;
  };

  const d = new Date(sale.createdAt);
  const date = d.toLocaleDateString("pt-BR");
  const hour = d.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
  const first = customerName?.trim().split(/\s+/)[0];

  // Duas passagens: a primeira mede a altura, a segunda desenha.
  const render = (draw: boolean) => {
    let y = PAD + 30;
    const L = PAD + IN;
    const R = W - PAD - IN;
    const text = (t: string, x: number, align: CanvasTextAlign = "left", color = ink) => {
      if (!draw) return;
      ctx.fillStyle = color;
      ctx.textAlign = align;
      ctx.fillText(t, x, y);
    };
    const dashed = () => {
      y += 18;
      if (draw) {
        ctx.strokeStyle = "rgba(27,26,23,.3)";
        ctx.setLineDash([5, 4]);
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(L, y);
        ctx.lineTo(R, y);
        ctx.stroke();
        ctx.setLineDash([]);
      }
      y += 26;
    };

    font(800, 22);
    for (const line of wrap(businessName || "Comprovante de compra", inner)) {
      text(line, W / 2, "center");
      y += 26;
    }
    y -= 4;
    if (businessName) {
      font(600, 11);
      if (draw) ctx.letterSpacing = "1.5px";
      text("COMPROVANTE DE COMPRA", W / 2, "center", muted);
      if (draw) ctx.letterSpacing = "0px";
      y += 20;
    }
    font(400, 13, mono);
    text(`${date}  ·  ${hour}`, W / 2, "center", muted);
    if (first) {
      y += 20;
      font(500, 13);
      text(`Cliente: ${customerName!.trim()}`, W / 2, "center", muted);
    }
    dashed();

    for (const i of sale.items) {
      font(500, 14, mono);
      const price = money(i.quantity * i.unitPrice);
      const pw = ctx.measureText(price).width;
      text(price, R, "right");
      font(400, 13, mono);
      const q = `${i.quantity}×`;
      const qw = ctx.measureText(q).width + 6;
      text(q, L, "left", muted);
      font(500, 15);
      const lines = wrap(i.productName, inner - qw - pw - 12);
      lines.forEach((line, k) => {
        text(line, L + qw);
        if (k < lines.length - 1) y += 19;
      });
      if (i.quantity > 1) {
        y += 17;
        font(400, 12, mono);
        text(`${money(i.unitPrice)} cada`, L + qw, "left", muted);
      }
      y += 26;
    }
    y -= 26;
    dashed();

    if (sale.discount > 0) {
      font(400, 14);
      text("Subtotal", L, "left", muted);
      font(400, 14, mono);
      text(money(sale.subtotal), R, "right", muted);
      y += 22;
      font(400, 14);
      text("Desconto", L, "left", muted);
      font(400, 14, mono);
      text(`− ${money(sale.discount)}`, R, "right", muted);
      y += 30;
    }
    font(700, 17);
    text("Total", L);
    font(600, 26, mono);
    text(money(sale.total), R, "right");
    y += 24;
    font(400, 13);
    text("Pagamento", L, "left", muted);
    font(600, 13);
    text(PAYMENT_LABEL[sale.payment], R, "right");
    y += 40;
    font(500, 15);
    text(first ? `Obrigado pela preferência, ${first}!` : "Obrigado pela preferência!", W / 2, "center");
    y += 32;
    return y;
  };

  const receiptBottom = render(false);
  const H = receiptBottom + PAD + 6;
  canvas.width = W * S;
  canvas.height = H * S;
  ctx.scale(S, S);

  // Fundo de papel e cupom branco com borda serrilhada embaixo.
  ctx.fillStyle = "#f3f0e8";
  ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = "#ffffff";
  ctx.shadowColor = "rgba(27,26,23,.18)";
  ctx.shadowBlur = 14;
  ctx.shadowOffsetY = 4;
  ctx.beginPath();
  ctx.moveTo(PAD, PAD);
  ctx.lineTo(W - PAD, PAD);
  ctx.lineTo(W - PAD, receiptBottom);
  const teeth = 16;
  const tw = (W - PAD * 2) / teeth;
  for (let k = teeth; k > 0; k--) {
    ctx.lineTo(PAD + tw * (k - 0.5), receiptBottom + 6);
    ctx.lineTo(PAD + tw * (k - 1), receiptBottom);
  }
  ctx.closePath();
  ctx.fill();
  ctx.shadowColor = "transparent";
  ctx.fillStyle = "#c2410c";
  ctx.fillRect(PAD, PAD, W - PAD * 2, 5);

  render(true);

  return new Promise((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("Não foi possível gerar a imagem"))), "image/png"),
  );
}

/** Nome de arquivo do comprovante, ex.: comprovante-29-11-2026-1434.png */
export function receiptFilename(sale: Sale) {
  const d = new Date(sale.createdAt);
  const p = (n: number) => String(n).padStart(2, "0");
  return `comprovante-${p(d.getDate())}-${p(d.getMonth() + 1)}-${d.getFullYear()}-${p(d.getHours())}${p(d.getMinutes())}.png`;
}
