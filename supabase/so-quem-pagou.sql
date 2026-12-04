-- Só cria conta quem pagou: o cadastro só funciona com um e-mail que tem compra aprovada
-- na Kiwify (ou que você liberou em Ajustes > "Liberar um cliente").
-- Rode DEPOIS do assinaturas.sql e do liberar-acesso.sql. Cole este arquivo inteiro no
-- Supabase em "SQL Editor" > "New query" e clique em "Run". Pode rodar mais de uma vez.
-- Quem já tem conta continua entrando normalmente.

-- 1) Esse e-mail pode criar conta? (compra válida ou é você)
create or replace function purchase_ok(check_email text) returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from subscriptions
    where email = lower(trim(check_email))
      and (
        (status in ('ativa', 'atrasada')
          and (current_period_end is null or current_period_end + interval '3 days' > now()))
        or (status = 'cancelada' and current_period_end > now())
      )
  ) or exists (select 1 from admins where email = lower(trim(check_email)));
$$;

-- Só o banco usa essa checagem (na trava abaixo). Ninguém de fora consegue chamá-la,
-- para não dar para descobrir quais e-mails compraram.
revoke execute on function purchase_ok(text) from public, anon, authenticated;

-- 2) A trava de verdade: o banco recusa criar o usuário se não houver compra.
--    Com o teste grátis instalado (teste-gratis.sql), aceita também quem ainda não fez o teste.
--    Os dois arquivos usam a mesma regra, então a ordem em que forem rodados não importa.
create or replace function block_signup_without_purchase() returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  r text;
begin
  if purchase_ok(new.email) then
    return new;
  end if;
  if to_regprocedure('public.signup_status(text, text)') is not null then
    execute 'select public.signup_status($1, $2)' into r using new.email, new.raw_user_meta_data ->> 'phone';
    if r = 'ok' then
      return new;
    end if;
    raise exception '%: cadastro recusado', r;
  end if;
  raise exception 'SEM_COMPRA: nenhuma compra aprovada para este e-mail';
end;
$$;

drop trigger if exists so_quem_pagou on auth.users;
create trigger so_quem_pagou
  before insert on auth.users
  for each row execute function block_signup_without_purchase();
