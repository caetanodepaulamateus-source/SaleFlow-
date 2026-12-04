// Versão de demonstração: o app inteiro numa página só, em modo de teste.
import { createRoot } from "react-dom/client";
import { useEffect } from "react";
import { usePathname } from "next/navigation";
import AppLayout from "@/app/(app)/layout";
import Inicio from "@/app/(app)/page";
import Vender from "@/app/(app)/vender/page";
import Vendas from "@/app/(app)/vendas/page";
import Produtos from "@/app/(app)/produtos/page";
import Clientes from "@/app/(app)/clientes/page";
import Relatorios from "@/app/(app)/relatorios/page";
import Ajustes from "@/app/(app)/ajustes/page";
import Mais from "@/app/(app)/mais/page";
import Metas from "@/app/(app)/metas/page";
import Caixa from "@/app/(app)/caixa/page";
import Fiado from "@/app/(app)/fiado/page";
import Importar from "@/app/(app)/importar/page";
import { AuthProvider } from "@/components/auth";
import Entrar from "@/app/entrar/page";
import { OptOut, optOutToken } from "@/components/opt-out";

const PAGES: Record<string, () => React.ReactNode> = {
  "/": Inicio,
  "/vender": Vender,
  "/vendas": Vendas,
  "/produtos": Produtos,
  "/clientes": Clientes,
  "/relatorios": Relatorios,
  "/ajustes": Ajustes,
  "/mais": Mais,
  "/metas": Metas,
  "/caixa": Caixa,
  "/fiado": Fiado,
  "/importar": Importar,
};

function App() {
  const path = usePathname();
  const sair = optOutToken();
  const Page = PAGES[path] ?? Inicio;
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [path]);
  if (sair) return <OptOut token={sair} />;
  if (path === "/entrar") {
    return (
      <AuthProvider>
        <Entrar />
      </AuthProvider>
    );
  }
  return (
    <AuthProvider>
      <AppLayout>
        <Page key={path} />
      </AppLayout>
    </AuthProvider>
  );
}

createRoot(document.getElementById("root")!).render(<App />);
