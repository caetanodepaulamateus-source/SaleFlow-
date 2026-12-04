"use client";

import Link from "next/link";
import { Logo } from "@/components/brand";
import { usePathname, useRouter } from "next/navigation";
import { useEffect } from "react";
import { useAuth } from "@/components/auth";
import { Paywall, TrialBanner, useAccess } from "@/components/paywall";
import { NewPassword } from "@/components/auth-ui";
import {
  IconBox,
  IconCash,
  IconFiado,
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
import { rememberPurchase } from "@/lib/purchase";
import { supabase } from "@/lib/supabase";

const NAV = [
  { href: "/", label: "Início", icon: IconHome },
  { href: "/vender", label: "Nova venda", icon: IconPlus },
  { href: "/vendas", label: "Vendas", icon: IconReceipt },
  { href: "/produtos", label: "Produtos", icon: IconBox },
  { href: "/clientes", label: "Clientes", icon: IconPeople },
  { href: "/fiado", label: "Fiado", icon: IconFiado },
  { href: "/caixa", label: "Caixa", icon: IconCash },
  { href: "/metas", label: "Metas", icon: IconTarget },
  { href: "/relatorios", label: "Relatórios", icon: IconChart },
  { href: "/ajustes", label: "Ajustes", icon: IconGear },
];

const isActive = (path: string, href: string) => (href === "/" ? path === "/" : path.startsWith(href));

export default function AppLayout({ children }: { children: React.ReactNode }) {
  const path = usePathname();
  const router = useRouter();
  const { ready, needsLogin, user, recovery } = useAuth();
  const { access, trial, check } = useAccess(ready && !!user);

  // "Último acesso" no app de disparos (só quem está em teste aparece lá).
  const userId = user?.id;
  useEffect(() => {
    if (userId) supabase?.rpc("touch_lead").then(() => {}, () => {});
  }, [userId]);

  useEffect(() => {
    if (!needsLogin) return;
    rememberPurchase();
    router.replace("/entrar");
  }, [needsLogin, router]);

  if (!ready || needsLogin || (user && access === "checking")) {
    return <div className="grid min-h-dvh place-items-center text-muted">Carregando…</div>;
  }
  if (user && recovery) return <NewPassword />;
  if (user && access === "blocked") {
    return <Paywall email={user.email ?? ""} trial={trial} onRetry={check} />;
  }

  return (
    <div className="md:flex">
      {/* Computador: barra lateral */}
      <aside className="sticky top-0 hidden h-dvh w-56 shrink-0 flex-col bg-green px-3 py-5 text-paper md:flex">
        <Wordmark light />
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
                    ? "my-2 bg-lime font-semibold text-green hover:bg-lime-dark"
                    : active
                      ? "bg-white/10 font-semibold text-lime"
                      : "text-paper/80 hover:bg-white/5 hover:text-paper"
                }`}
              >
                <Icon className="h-[19px] w-[19px]" />
                {label}
              </Link>
            );
          })}
        </nav>
        {store.mode === "local" && (
          <p className="mt-auto border-t border-white/15 pt-3 text-xs leading-snug text-paper/60">
            Modo de teste: os dados ficam só neste navegador.
          </p>
        )}
      </aside>

      {/* Celular: topo */}
      <header className="sticky top-0 z-30 flex h-14 items-center justify-between bg-green px-4 pt-[env(safe-area-inset-top)] md:hidden">
        <Wordmark light />
        {store.mode === "local" && (
          <span className="rounded-box border border-lime/50 px-2 py-0.5 text-[11px] font-semibold uppercase tracking-wide text-lime">
            Teste
          </span>
        )}
      </header>

      <div className="min-w-0 flex-1">
      {user && trial && !trial.ended && <TrialBanner trial={trial} email={user.email ?? ""} />}
      <main className="pb-nav mx-auto w-full min-w-0 max-w-5xl px-4 pt-5 md:px-8 md:pt-8">{children}</main>
      </div>

      {/* Celular: barra de baixo */}
      <nav className="fixed inset-x-0 bottom-0 z-40 grid grid-cols-5 border-t border-line bg-card pb-[env(safe-area-inset-bottom)] md:hidden">
        <Tab href="/" label="Início" icon={IconHome} active={isActive(path, "/")} />
        <Tab href="/vendas" label="Vendas" icon={IconReceipt} active={isActive(path, "/vendas")} />
        <Link
          href="/vender"
          className="-mt-5 mx-auto flex h-16 w-16 flex-col items-center justify-center rounded-full border-4 border-card bg-lime text-green shadow-md"
          aria-label="Nova venda"
        >
          <IconPlus className="h-7 w-7" />
        </Link>
        <Tab href="/produtos" label="Produtos" icon={IconBox} active={isActive(path, "/produtos")} />
        <Tab
          href="/mais"
          label="Mais"
          icon={IconMenu}
          active={["/mais", "/fiado", "/clientes", "/caixa", "/metas", "/relatorios", "/ajustes"].some((h) => path.startsWith(h))}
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
      className={`relative flex h-16 flex-col items-center justify-center gap-0.5 text-[11px] font-semibold ${
        active ? "text-green" : "text-muted"
      }`}
    >
      {active && <span className="absolute inset-x-5 top-0 h-[3px] rounded-b bg-green" />}
      <Icon className="h-[22px] w-[22px]" />
      {label}
    </Link>
  );
}

function Wordmark({ light = false }: { light?: boolean }) {
  return (
    <Link href="/" className="flex items-center px-1">
      <Logo light={light} />
    </Link>
  );
}
