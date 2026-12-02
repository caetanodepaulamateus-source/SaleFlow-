// Service worker da página de vendas: permite instalar o Anotou pelo botão "Baixar app".
// Não guarda nada: só repassa os pedidos para a internet.
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) => e.waitUntil(self.clients.claim()));
self.addEventListener("fetch", (event) => {
  if (event.request.mode !== "navigate") return;
  event.respondWith(fetch(event.request));
});
