import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "SaleFlow",
    short_name: "SaleFlow",
    description: "Controle de vendas, produtos e clientes.",
    start_url: "/",
    display: "standalone",
    background_color: "#f7f3ea",
    theme_color: "#17402f",
    lang: "pt-BR",
    icons: [
      { src: "/icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/icon-512.png", sizes: "512x512", type: "image/png" },
      { src: "/icon-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
