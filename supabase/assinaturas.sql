-- SaleFlow: controle de assinaturas (Kiwify).
-- Cole este arquivo inteiro no Supabase em "SQL Editor" > "New query" e clique em "Run".
-- A Kiwify avisa cada compra/renovação/cancelamento pela função "kiwify-webhook",
-- que grava aqui. O app só libera o uso para quem tem assinatura ativa.

create table if not exists subscriptions (
  email text primary key,
  status text not null default 'ativa',      -- ativa | atrasada | cancelada | reembolsada
  plan text not null default '',             -- semestral | anual | nome do plano na Kiwify
  current_period_end timestamptz,            -- até quando está pago (null = sem data)
  kiwify_order_id text,
  updated_at timestamptz not null default now()
);

alter table subscriptions enable row level security;

-- Cada pessoa só consegue ler a própria assinatura (pelo e-mail do login).
drop policy if exists "ver a propria assinatura" on subscriptions;
create policy "ver a propria assinatura" on subscriptions
  for select using (email = lower(auth.jwt() ->> 'email'));

-- O app pergunta: "essa pessoa pode usar?"
-- Ativa/atrasada dentro do prazo (com 3 dias de tolerância para o pagamento cair),
-- ou cancelada mas ainda dentro do período que já foi pago.
create or replace function has_access() returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from subscriptions
    where email = lower(auth.jwt() ->> 'email')
      and (
        (status in ('ativa', 'atrasada')
          and (current_period_end is null or current_period_end + interval '3 days' > now()))
        or (status = 'cancelada' and current_period_end > now())
      )
  );
$$;

grant execute on function has_access() to authenticated;
