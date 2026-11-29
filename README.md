# SaleFlow

Controle de vendas, produtos e clientes. É um site que pode ser instalado na tela inicial do celular e funciona como um app (PWA).

## O que tem

- **Nova venda:** toque nos produtos, escolha a forma de pagamento (dinheiro, Pix, débito ou crédito), o cliente (opcional) e um desconto. O estoque baixa sozinho.
- **Vendas:** lista por período, com detalhes. Dá para cancelar uma venda, e os itens voltam para o estoque.
- **Produtos:** preço, custo (com a margem calculada) e estoque.
- **Clientes:** cadastro e histórico de compras.
- **Relatórios:** faturamento, lucro estimado, ticket médio, faturamento por dia, mais vendidos, divisão por forma de pagamento e exportação em CSV (abre no Excel).
- **Início:** quanto vendeu hoje, comparação com ontem e alerta de estoque baixo.

## Modo de teste x modo real

Sem configurar nada, o app abre em **modo de teste**: tudo fica guardado só no navegador em que você está usando.

Para guardar os dados na nuvem, com login e acesso de qualquer aparelho, ligue o Supabase (é grátis):

1. Crie uma conta em [supabase.com](https://supabase.com) e clique em **New project**.
2. No projeto, abra **SQL Editor**, clique em **New query**, cole o conteúdo de [`supabase/schema.sql`](supabase/schema.sql) e clique em **Run**.
3. Em **Project Settings > API**, copie a **Project URL** e a chave **anon public**.
4. Coloque esses dois valores nas variáveis `NEXT_PUBLIC_SUPABASE_URL` e `NEXT_PUBLIC_SUPABASE_ANON_KEY`: na Vercel (em Settings > Environment Variables) ou num arquivo `.env.local` para rodar no computador (veja `.env.example`).

## Colocar no ar (Vercel)

1. Entre em [vercel.com](https://vercel.com) com sua conta do GitHub.
2. Clique em **Add New > Project** e escolha este repositório.
3. Se já tiver o Supabase, adicione as duas variáveis acima e clique em **Deploy**.

## Instalar no celular

- **iPhone:** abra o site no Safari, toque em Compartilhar e depois em "Adicionar à Tela de Início".
- **Android:** abra no Chrome, toque no menu ⋮ e depois em "Instalar app".

## Para quem for programar

Next.js 16 (App Router) + TypeScript + Tailwind 4, Supabase (Postgres + Auth) no navegador.

```bash
npm install
npm run dev     # http://localhost:3000
npm run build
```

- `src/lib/store/`: acesso aos dados. `local.ts` (modo de teste, localStorage) e `supabase.ts` seguem a mesma interface (`Store` em `src/lib/types.ts`).
- `supabase/schema.sql`: tabelas, regras de acesso (cada usuário só vê os próprios dados) e as funções `create_sale` e `cancel_sale`, que mexem no estoque.
- `src/app/(app)/`: telas do app. `src/app/entrar/`: login.
