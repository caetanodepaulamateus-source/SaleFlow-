// App de disparos (só para o dono do Anotou): publicado em /disparos/.
import { createRoot } from "react-dom/client";
import { AuthProvider } from "@/components/auth";
import { DisparosApp } from "@/components/disparos-app";

createRoot(document.getElementById("root")!).render(
  <AuthProvider>
    <DisparosApp />
  </AuthProvider>,
);
