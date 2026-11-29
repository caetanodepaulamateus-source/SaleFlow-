// Substitui next/navigation na versão de demonstração (rotas por #âncora).
import { useSyncExternalStore } from "react";

export const toHash = (path: string) => (path === "/" ? "#inicio" : "#" + path.replace(/^\//, ""));

const current = () => {
  const h = location.hash.replace(/^#/, "");
  return !h || h === "inicio" ? "/" : "/" + h;
};

const subscribe = (cb: () => void) => {
  window.addEventListener("hashchange", cb);
  return () => window.removeEventListener("hashchange", cb);
};

export function usePathname() {
  return useSyncExternalStore(subscribe, current, () => "/");
}

export function useRouter() {
  const go = (p: string) => {
    location.hash = toHash(p);
  };
  return { push: go, replace: go, back: () => history.back() };
}
