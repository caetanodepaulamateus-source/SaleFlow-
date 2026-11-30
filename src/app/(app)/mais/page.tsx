import Link from "next/link";
import { IconCash, IconFiado, IconChart, IconGear, IconPeople, IconTarget } from "@/components/icons";
import { PageHeader } from "@/components/ui";

const LINKS = [
  { href: "/fiado", label: "Fiado", desc: "Quem está devendo, quanto e até quando", icon: IconFiado },
  { href: "/clientes", label: "Clientes", desc: "Cadastro e histórico de compras", icon: IconPeople },
  { href: "/caixa", label: "Fechar caixa", desc: "Fechar o dia e gerar o relatório completo", icon: IconCash },
  { href: "/metas", label: "Metas", desc: "Meta de vendas do mês e quanto falta", icon: IconTarget },
  { href: "/relatorios", label: "Relatórios", desc: "Faturamento, lucro e mais vendidos", icon: IconChart },
  { href: "/ajustes", label: "Ajustes", desc: "Nome do negócio, conta e instalação", icon: IconGear },
];

export default function Mais() {
  return (
    <div>
      <PageHeader title="Mais" />
      <ul className="divide-y divide-line border-y border-line">
        {LINKS.map(({ href, label, desc, icon: Icon }) => (
          <li key={href}>
            <Link href={href} className="flex items-center gap-4 py-4">
              <Icon className="h-6 w-6 shrink-0" />
              <div>
                <div className="font-semibold">{label}</div>
                <div className="text-sm text-muted">{desc}</div>
              </div>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
