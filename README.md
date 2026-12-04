# Anotou

Controle de vendas, produtos e clientes. É um site que pode ser instalado na tela inicial do celular e funciona como um app (PWA).

## O que tem

- **Nova venda:** toque nos produtos, escolha a forma de pagamento (dinheiro, Pix, débito ou crédito), o cliente (opcional) e um desconto. O estoque baixa sozinho. Produto que não está cadastrado também vende: em **Item sem cadastro** (ou quando a busca não acha nada) é só digitar nome e valor, e dá para marcar **Salvar nos meus produtos** para cadastrar ali mesmo.
- **Vendas:** lista por período (ou um dia escolhido no calendário), com detalhes. Dá para cancelar uma venda, e os itens voltam para o estoque.
- **Editar venda já feita:** em Vendas, abra a venda e toque em **Editar venda** (no Fiado, em **Editar**). Dá para corrigir itens, quantidade, valor, custo, forma de pagamento, data e hora, cliente e desconto, ou apagar a venda de vez. A tela mostra o total, o custo e o lucro de antes e de agora. O estoque acompanha a diferença, os relatórios, as metas e o fiado já mostram o valor novo, e se o caixa daquele dia já foi fechado, o fechamento é refeito.
- **Produtos:** preço, custo (com a margem calculada) e estoque.
- **Clientes:** cadastro e histórico de compras.
- **Relatórios:** faturamento, lucro estimado, ticket médio, faturamento por dia, mais vendidos, divisão por forma de pagamento e exportação em CSV (abre no Excel).
- **Importar vendas** (Mais > Importar vendas, por enquanto só na conta do dono): traz vendas antigas de uma planilha Excel (.xlsx) ou CSV, com modelo para baixar e prévia antes de salvar. Grava o custo de cada item (coluna da planilha, custo do produto cadastrado ou digitado na prévia), para o lucro e as metas ficarem certos. Não mexe no estoque.
- **Início:** quanto vendeu hoje, comparação com ontem e alerta de estoque baixo.
- **Teste grátis de 30 dias:** cadastro sem pagar, faixa com os dias que faltam e tela de assinar ao fim, sem apagar nada. Os leads ficam no app de disparos (veja abaixo).

## Modo de teste x modo real

Sem configurar nada, o app abre em **modo de teste**: tudo fica guardado só no navegador em que você está usando.

Para guardar os dados na nuvem, com login e acesso de qualquer aparelho, ligue o Supabase (é grátis):

1. Crie uma conta em [supabase.com](https://supabase.com) e clique em **New project**.
2. No projeto, abra **SQL Editor**, clique em **New query**, cole o conteúdo de [`supabase/schema.sql`](supabase/schema.sql) e clique em **Run**.
3. Em **Project Settings > API**, copie a **Project URL** e a chave **anon public**.
4. Coloque esses dois valores nas variáveis `NEXT_PUBLIC_SUPABASE_URL` e `NEXT_PUBLIC_SUPABASE_ANON_KEY`: na Vercel (em Settings > Environment Variables) ou num arquivo `.env.local` para rodar no computador (veja `.env.example`).

## Venda de produto sem cadastro

Já funciona sem fazer nada. Para a venda com item avulso ser gravada de uma vez só (sem risco de ficar pela metade se a internet cair no meio), rode [`supabase/venda-avulsa.sql`](supabase/venda-avulsa.sql) uma vez no SQL Editor do Supabase.

## Editar e apagar vendas

Já funciona sem fazer nada. Para a correção ser gravada de uma vez só (sem risco de ficar pela metade se a internet cair no meio), rode [`supabase/editar-venda.sql`](supabase/editar-venda.sql) uma vez no SQL Editor do Supabase.

## Cadastro com o e-mail da compra (Kiwify)

1. No Supabase, rode [`supabase/liberar-acesso.sql`](supabase/liberar-acesso.sql) no SQL Editor (troque `SEU-EMAIL-AQUI` pelo seu e-mail antes).
2. Na Kiwify, em cada produto, em **Página de obrigado**, coloque o endereço do app com `?compra=1` no fim, por exemplo `https://vendeuanotou.com.br/app/?compra=1`.
3. Depois de pagar, o cliente cai no cadastro já em **Criar conta**. Se a Kiwify mandar o número do pedido no link, o e-mail da compra aparece preenchido e travado. Se não mandar, aparece um aviso bem visível para usar o mesmo e-mail.
4. **Só cria conta quem pagou:** rode também [`supabase/so-quem-pagou.sql`](supabase/so-quem-pagou.sql). O cadastro passa a aceitar só e-mails com compra aprovada (ou liberados por você). Quem já tem conta continua entrando. Com o teste grátis (abaixo) instalado, a mesma trava passa a aceitar também quem ainda não fez o teste; os dois arquivos podem ser rodados em qualquer ordem.
5. Em **Ajustes > Liberar um cliente** (só aparece para você), dá para liberar alguém na hora pelo e-mail.

## Teste grátis de 30 dias e app de disparos

1. **Ligar o teste grátis:** no Supabase, rode [`supabase/teste-gratis.sql`](supabase/teste-gratis.sql) no SQL Editor. A partir daí qualquer pessoa cria a conta sem pagar e usa tudo por 30 dias Quem já pagou não muda nada, e quem estava parado na tela de assinar ganha 30 dias a partir desse momento. Ao acabar, o app mostra a tela de assinar com o resumo das vendas, e nada é apagado.
   - **Um teste por pessoa:** o mesmo WhatsApp (com ou sem 55, com ou sem o 9) ou o mesmo e-mail (no Gmail, com pontos ou "+algo") não ganha outro teste, e e-mails temporários não valem. Quem tenta vê o aviso "Você já usou o teste grátis" com os planos.
   - **Pagou com outro e-mail:** depois de rodar o `teste-gratis.sql`, publique de novo a função `kiwify-webhook` (o arquivo mudou). Se o WhatsApp da compra for o mesmo do cadastro, a conta do teste é liberada sozinha. Se não for, abra a pessoa no app de disparos e toque em **Liberar anual** ou **Liberar semestral**.
2. **App de disparos:** fica em `vendeuanotou.com.br/disparos/` (só a sua conta entra). Lá você vê todos os leads do teste (nome, WhatsApp, e-mail, negócio, quanto usaram o app, dias que faltam), marca o follow-up, abre o WhatsApp com mensagem pronta, edita as mensagens automáticas e vê a conversão.
3. **WhatsApp do dia, grátis (já funciona, sem configurar nada):** na aba **Enviar hoje** do app de disparos aparecem, todo dia, as pessoas que chegaram no dia de uma mensagem (dia 23, dia 30, depois do fim etc.), com o texto pronto e os números delas. Toque em **Enviar no WhatsApp**: abre o seu WhatsApp com a mensagem, é só apertar enviar, e a pessoa sai da lista. Os textos e os dias se mudam em **Mensagens automáticas**. Quem assina sai da lista sozinho.
4. **Envio sozinho** (opcional, para depois; sem isto vale o item 3):
   1. **E-mail:** crie uma conta grátis no [Resend](https://resend.com), confirme o domínio `vendeuanotou.com.br` (eles mostram os registros para colocar no seu provedor de domínio) e copie a chave da API.
   2. **WhatsApp (não oficial):** use um número só do Anotou, nunca o seu pessoal. Conecte esse número na Z-API (paga, mensalidade fixa) ou numa Evolution API (grátis, precisa de um servidor). Há risco de o WhatsApp bloquear o número; por isso o envio é lento, em horário comercial e com limite por dia (ajustável em Disparos > Configurar).
   3. No Supabase, em **Edge Functions**, publique [`supabase/functions/disparos/index.ts`](supabase/functions/disparos/index.ts) com o nome `disparos` (desligue "Verify JWT") e crie os segredos listados no topo do arquivo.
   4. Para rodar a cada 10 minutos: em **Database > Extensions** ligue `pg_cron` e `pg_net`, e rode no SQL Editor (troque o projeto e a chave):
      ```sql
      select cron.schedule('disparos', '*/10 * * * *', $$
        select net.http_post(url := 'https://SEU-PROJETO.supabase.co/functions/v1/disparos?key=SUA-DISPAROS_KEY')
      $$);
      ```
   As mensagens só vão para quem marcou no cadastro que aceita receber avisos, e param quando a pessoa assina. Nos e-mails vai um link para sair da lista.
5. **Testar antes de divulgar** (com um e-mail seu que ainda não tem conta e o seu WhatsApp):
   1. Crie a conta no app pelo botão "Testar 30 dias grátis", marcando a caixinha de avisos. Ela aparece no app de disparos.
   2. Para pular para o **dia 30**, rode no SQL Editor (troque o e-mail):
      ```sql
      update leads set trial_start = now() - interval '29 days', trial_end = now() + interval '12 hours'
        where email = 'seu-teste@gmail.com';
      update subscriptions set current_period_end = now() + interval '12 hours'
        where email = 'seu-teste@gmail.com';
      ```
   3. Abra o app de disparos, aba **Enviar hoje**: a mensagem do dia 30 aparece lá. Toque em **Enviar no WhatsApp** e veja como chega no seu celular. (Se ligou o envio sozinho do item 4, ela sai no próximo envio, dentro do horário configurado.)
   4. Para ver a tela de **teste acabado**, troque `+ interval '12 hours'` por `- interval '1 hour'` nas duas linhas e abra o app.
   5. Para receber de novo: `delete from lead_messages where lead_email = 'seu-teste@gmail.com';`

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
- `supabase/schema.sql`: tabelas, regras de acesso (cada usuário só vê os próprios dados) e as funções `create_sale`, `cancel_sale`, `update_sale` e `delete_sale`, que mexem no estoque.
- `src/app/(app)/`: telas do app. `src/app/entrar/`: login.
