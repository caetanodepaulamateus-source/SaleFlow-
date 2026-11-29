// Substitui next/link na versão de demonstração: navega por #âncora.
import { toHash } from "./navigation";

export default function Link({
  href,
  children,
  ...rest
}: React.AnchorHTMLAttributes<HTMLAnchorElement> & { href: string }) {
  return (
    <a href={toHash(href)} {...rest}>
      {children}
    </a>
  );
}
