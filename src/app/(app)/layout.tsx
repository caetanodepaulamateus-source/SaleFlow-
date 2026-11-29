"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect } from "react";
import { useAuth } from "@/components/auth";
import {
  IconBox,
  IconCash,
  IconChart,
  IconGear,
  IconHome,
  IconMenu,
  IconPeople,
  IconPlus,
  IconReceipt,
  IconTarget,
} from "@/components/icons";
import { store } from "@/lib/store";

const NAV = [
  { href: "/", label: "Início", icon: IconHome },
  { href: "/vender", label: "Nova venda", icon: IconPlus },
  { href: "/vendas", label: "Vendas", icon: IconReceipt },
  { href: "/produtos", label: "Produtos", icon: IconBox },
  { href: "/clientes", label: "Clientes", icon: IconPeople },
  { href: "/caixa", label: "Caixa", icon: IconCash },
  { href: "/metas", label: "Metas", icon: IconTarget },
  { href: "/relatorios", label: "Relatórios", icon: IconChart },
  { href: "/ajustes", label: "Ajustes", icon: IconGear },
];

const isActive = (path: string, href: string) => (href === "/" ? path === "/" : path.startsWith(href));

export default function AppLayout({ children }: { children: React.ReactNode }) {
  const path = usePathname();
  const router = useRouter();
  const { ready, needsLogin } = useAuth();

  useEffect(() => {
    if (needsLogin) router.replace("/entrar");
  }, [needsLogin, router]);

  if (!ready || needsLogin) {
    return <div className="grid min-h-dvh place-items-center text-muted">Carregando…</div>;
  }

  return (
    <div className="md:flex">
      {/* Computador: barra lateral */}
      <aside className="sticky top-0 hidden h-dvh w-56 shrink-0 flex-col border-r border-line bg-card px-3 py-5 md:flex">
        <Wordmark />
        <nav className="mt-6 flex flex-col gap-0.5">
          {NAV.map(({ href, label, icon: Icon }) => {
            const active = isActive(path, href);
            const isSell = href === "/vender";
            return (
              <Link
                key={href}
                href={href}
                className={`flex h-10 items-center gap-3 rounded-box px-3 text-[15px] font-medium ${
                  isSell
                    ? "my-2 bg-brick font-semibold text-white hover:bg-brick-dark"
                    : active
                      ? "bg-ink text-paper"
                      : "text-ink/80 hover:bg-paper"
                }`}
              >
                <Icon className="h-[19px] w-[19px]" />
                {label}
              </Link>
            );
          })}
        </nav>
        {store.mode === "local" && (
          <p className="mt-auto border-t border-line pt-3 text-xs leading-snug text-muted">
            Modo de teste: os dados ficam só neste navegador.
          </p>
        )}
      </aside>

      {/* Celular: topo */}
      <header className="sticky top-0 z-30 flex h-14 items-center justify-between border-b border-line bg-paper/95 px-4 pt-[env(safe-area-inset-top)] backdrop-blur md:hidden">
        <Wordmark />
        {store.mode === "local" && (
          <span className="rounded-box border border-amber/40 px-2 py-0.5 text-[11px] font-semibold uppercase tracking-wide text-amber">
            Teste
          </span>
        )}
      </header>

      <main className="pb-nav mx-auto w-full min-w-0 max-w-5xl px-4 pt-5 md:px-8 md:pt-8">{children}</main>

      {/* Celular: barra de baixo */}
      <nav className="fixed inset-x-0 bottom-0 z-40 grid grid-cols-5 border-t border-line bg-card pb-[env(safe-area-inset-bottom)] md:hidden">
        <Tab href="/" label="Início" icon={IconHome} active={isActive(path, "/")} />
        <Tab href="/vendas" label="Vendas" icon={IconReceipt} active={isActive(path, "/vendas")} />
        <Link
          href="/vender"
          className="-mt-5 mx-auto flex h-16 w-16 flex-col items-center justify-center rounded-full border-4 border-paper bg-brick text-white"
          aria-label="Nova venda"
        >
          <IconPlus className="h-7 w-7" />
        </Link>
        <Tab href="/produtos" label="Produtos" icon={IconBox} active={isActive(path, "/produtos")} />
        <Tab
          href="/mais"
          label="Mais"
          icon={IconMenu}
          active={["/mais", "/clientes", "/caixa", "/metas", "/relatorios", "/ajustes"].some((h) => path.startsWith(h))}
        />
      </nav>
    </div>
  );
}

function Tab({
  href,
  label,
  icon: Icon,
  active,
}: {
  href: string;
  label: string;
  icon: (p: { className?: string }) => React.ReactNode;
  active: boolean;
}) {
  return (
    <Link
      href={href}
      className={`flex h-16 flex-col items-center justify-center gap-0.5 text-[11px] font-semibold ${
        active ? "text-ink" : "text-muted"
      }`}
    >
      <Icon className="h-[22px] w-[22px]" />
      {label}
    </Link>
  );
}

function Wordmark() {
  return (
    <Link href="/" className="flex items-center gap-2 px-1">
      <span className="grid h-7 w-7 place-items-center bg-ink">
        <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="#c2410c" strokeWidth="3.2">
          <path d="M3 17l6-6 4 3 8-8" strokeLinecap="square" />
        </svg>
      </span>
      <span className="text-[19px] font-extrabold tracking-tight">SaleFlow</span>
    </Link>
  );
}
