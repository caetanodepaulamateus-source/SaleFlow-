-- SaleFlow: cadastro com o e-mail da compra + botão para liberar cliente na mão.
-- Rode DEPOIS do assinaturas.sql. Cole este arquivo inteiro no Supabase em
-- "SQL Editor" > "New query", troque SEU-EMAIL-AQUI (lá no fim) pelo e-mail
-- com que você entra no app e clique em "Run".

-- 1) Guarda também o código curto do pedido da Kiwify (além do id).
alter table subscriptions add column if not exists kiwify_order_ref text;

-- 2) Depois de pagar, a Kiwify manda o cliente para o app com o número do pedido
--    no link. O app pergunta aqui qual e-mail foi usado nesse pedido, para já
--    deixar o cadastro preenchido. Só responde para pedidos dos últimos 3 dias.
create or replace function purchase_email(order_code text) returns text
language sql
stable
security definer
set search_path = public
as $$
  select email from subscriptions
  where coalesce(order_code, '') <> ''
    and (kiwify_order_id = order_code or kiwify_order_ref = order_code)
    and updated_at > now() - interval '3 days'
  limit 1;
$$;

grant execute on function purchase_email(text) to anon, authenticated;

-- 3) Quem pode liberar clientes na mão (só você).
create table if not exists admins (
  email text primary key
);
alter table admins enable row level security;
-- Sem regras de acesso: ninguém lê nem muda essa tabela pelo app.

create or replace function is_admin() returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (select 1 from admins where email = lower(auth.jwt() ->> 'email'));
$$;

grant execute on function is_admin() to authenticated;

-- Libera (ou renova) um cliente pelo e-mail. Só funciona para quem está em "admins".
create or replace function grant_access(customer_email text, months int default 12) returns timestamptz
language plpgsql
security definer
set search_path = public
as $$
declare
  clean text := lower(trim(customer_email));
  period_end timestamptz := now() + make_interval(months => greatest(1, least(months, 36)));
begin
  if not is_admin() then
    raise exception 'sem permissão';
  end if;
  if clean !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then
    raise exception 'e-mail inválido';
  end if;
  insert into subscriptions (email, status, plan, current_period_end, kiwify_order_id, updated_at)
  values (clean, 'ativa', case when months >= 12 then 'anual' else 'semestral' end, period_end, 'manual', now())
  on conflict (email) do update
    set status = 'ativa',
        plan = excluded.plan,
        current_period_end = greatest(coalesce(subscriptions.current_period_end, now()), excluded.current_period_end),
        updated_at = now()
  returning current_period_end into period_end;
  return period_end;
end;
$$;

grant execute on function grant_access(text, int) to authenticated;

-- 4) Troque pelo SEU e-mail (o mesmo com que você entra no app).
insert into admins (email) values (lower('SEU-EMAIL-AQUI')) on conflict do nothing;
