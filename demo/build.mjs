// Gera demo/dist/index.html: o app inteiro num único arquivo, sem servidor.
// Uso: npm run demo
// Com NEXT_PUBLIC_SUPABASE_URL e NEXT_PUBLIC_SUPABASE_ANON_KEY no ambiente, sai a
// versão de verdade (com login). OUT_DIR muda a pasta de saída.
// APP=disparos gera o app de disparos (leads do teste grátis) em vez do Anotou.
import { build } from "esbuild";
import { execSync } from "node:child_process";
import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const out = path.resolve(root, process.env.OUT_DIR || "demo/dist");
const sbUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
const sbKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
const isDisparos = process.env.APP === "disparos";
mkdirSync(out, { recursive: true });

const js = await build({
  entryPoints: [path.join(root, isDisparos ? "demo/disparos.tsx" : "demo/main.tsx")],
  bundle: true,
  minify: !process.env.DEBUG,
  sourcemap: process.env.DEBUG ? "inline" : false,
  write: false,
  format: "iife",
  jsx: "automatic",
  target: "es2020",
  logLevel: "warning",
  alias: {
    "next/link": path.join(root, "demo/shims/link.tsx"),
    "next/navigation": path.join(root, "demo/shims/navigation.ts"),
    "@": path.join(root, "src"),
  },
  define: {
    "process.env.NODE_ENV": '"production"',
    "process.env.NEXT_PUBLIC_SUPABASE_URL": sbUrl ? JSON.stringify(sbUrl) : "undefined",
    "process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY": sbKey ? JSON.stringify(sbKey) : "undefined",
  },
});

execSync(`npx @tailwindcss/cli -i src/app/globals.css -o "${path.join(out, "app.css")}" --minify`, {
  cwd: root,
  stdio: "inherit",
});
const css = readFileSync(path.join(out, "app.css"), "utf8");
const script = js.outputFiles[0].text.replace(/<\/script/gi, "<\\/script");

const html = `<!DOCTYPE html>
<html lang="pt-BR">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>${isDisparos ? "Anotou Disparos" : "Anotou"}</title>
<meta name="theme-color" content="#17402f">
<meta name="apple-mobile-web-app-capable" content="yes">
<meta name="mobile-web-app-capable" content="yes">
<meta name="apple-mobile-web-app-title" content="Anotou">
<link rel="manifest" href="manifest.webmanifest">
<link rel="icon" href="icon-192.png">
<link rel="apple-touch-icon" href="apple-touch-icon.png">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Instrument+Sans:wght@400;500;600;700&family=JetBrains+Mono:wght@400;500;600&family=Courier+Prime:wght@400;700&display=swap" rel="stylesheet">
<style>:root{color-scheme:light;--font-instrument:"Instrument Sans";--font-jetbrains:"JetBrains Mono";--font-courier:"Courier Prime"}</style>
<style>${css}</style>
</head>
<body class="min-h-dvh antialiased">
<div id="root"></div>
<script>${script}</script>
</body>
</html>
`;
writeFileSync(path.join(out, "index.html"), html);

// Ícone e manifesto para "Adicionar à tela de início" mostrar a logo.
for (const f of ["icon-192.png", "icon-512.png", "apple-touch-icon.png"]) {
  copyFileSync(path.join(root, "public", f), path.join(out, f));
}
const appName = isDisparos ? "Anotou Disparos" : sbUrl ? "Anotou" : "Anotou (exemplo)";
writeFileSync(
  path.join(out, "manifest.webmanifest"),
  JSON.stringify(
    {
      name: appName,
      short_name: isDisparos ? "Disparos" : "Anotou",
      description: "Controle de vendas, produtos e clientes.",
      start_url: "./",
      scope: "./",
      display: "standalone",
      background_color: "#f7f3ea",
      theme_color: "#17402f",
      lang: "pt-BR",
      icons: [
        { src: "icon-192.png", sizes: "192x192", type: "image/png" },
        { src: "icon-512.png", sizes: "512x512", type: "image/png" },
        { src: "icon-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
      ],
    },
    null,
    2,
  ),
);
console.log(`demo/dist/index.html (${Math.round(html.length / 1024)} KB)`);
