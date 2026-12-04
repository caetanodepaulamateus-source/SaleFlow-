-- Anotou: teste grátis de 30 dias + lista de leads + disparos automáticos.
-- Rode DEPOIS do assinaturas.sql e do liberar-acesso.sql. Cole este arquivo inteiro no
-- Supabase em "SQL Editor" > "New query" e clique em "Run". Pode rodar mais de uma vez.
--
-- O que muda:
-- 1) Qualquer pessoa cria a conta sem pagar e ganha 30 dias de teste. Quem já pagou continua
--    igual. A trava do cadastro passa a aceitar: quem pagou OU quem ainda não fez o teste.
--    (Funciona junto com o so-quem-pagou.sql, em qualquer ordem.)
-- 1b) Um teste por pessoa: o mesmo WhatsApp ou o mesmo e-mail (inclusive com pontos ou "+algo"
--    no Gmail) não ganha outro teste. E-mails temporários também não.
-- 1c) Pagou na Kiwify com outro e-mail: a conta do teste é liberada sozinha se o WhatsApp da
--    compra for o mesmo do cadastro. Se não for, você libera com um toque no app de disparos.
-- 2) Quem está em teste vira um "lead" (nome, WhatsApp, e-mail, negócio, datas do teste),
--    que você acompanha no app de disparos (endereço do app + /disparos).
-- 3) As mensagens automáticas (e-mail e WhatsApp) ficam em "message_steps" e o que já foi
--    enviado fica em "lead_messages". Quem manda é a função "disparos" (supabase/functions).
-- Nada aqui mexe nas vendas, custos, metas ou relatórios de ninguém.

-- ---------------------------------------------------------------------------
-- 1) Leads: quem fez o teste
-- ---------------------------------------------------------------------------
create table if not exists leads (
  email text primary key,
  user_id uuid unique references auth.users on delete set null,
  name text not null default '',
  phone text not null default '',            -- só números, com DDD
  business text not null default '',
  segment text not null default '',
  consent boolean not null default false,    -- aceitou receber mensagens no cadastro
  trial_start timestamptz not null default now(),
  trial_end timestamptz not null default now() + interval '30 days',
  last_seen timestamptz,
  followup text not null default 'novo'
    check (followup in ('novo', 'mensagem_enviada', 'respondeu', 'vai_assinar', 'nao_quer')),
  next_contact date,
  notes text not null default '',
  paused boolean not null default false,     -- você pausou as mensagens automáticas dessa pessoa
  opted_out boolean not null default false,  -- a pessoa pediu para não receber mais
  opt_out_token uuid not null default gen_random_uuid(),
  created_at timestamptz not null default now()
);

-- Para achar a mesma pessoa com e-mail ou WhatsApp escrito de outro jeito.
-- E-mail: minúsculo, sem "+algo" e, no Gmail, sem pontos (ana.silva+1@gmail.com = anasilva@gmail.com).
create or replace function normalize_email(e text) returns text
language sql
immutable
as $$
  select case
           when d in ('gmail.com', 'googlemail.com') then replace(split_part(l, '+', 1), '.', '') || '@gmail.com'
           else split_part(l, '+', 1) || '@' || d
         end
  from (select split_part(lower(trim(coalesce(e, ''))), '@', 1) as l,
               split_part(lower(trim(coalesce(e, ''))), '@', 2) as d) x;
$$;

-- WhatsApp: DDD + últimos 8 dígitos (assim "+55 (11) 9 8888-7777" e "11 8888-7777" batem).
create or replace function phone_key(p text) returns text
language sql
immutable
as $$
  select case
           when length(d) >= 10 then left(d, 2) || right(d, 8)
           else ''
         end
  from (
    select case when length(x) in (12, 13) and x like '55%' then substr(x, 3) else x end as d
    from (select regexp_replace(coalesce(p, ''), '\D', '', 'g') as x) y
  ) z;
$$;

-- Domínios de e-mail temporário (descartável), que não ganham teste.
create or replace function is_disposable_email(e text) returns boolean
language sql
immutable
as $$
  select split_part(lower(trim(coalesce(e, ''))), '@', 2) in (
    'mailinator.com', 'yopmail.com', 'guerrillamail.com', 'guerrillamail.net', 'sharklasers.com',
    'temp-mail.org', 'tempmail.com', 'tempmail.net', '10minutemail.com', '10minutemail.net',
    'throwawaymail.com', 'getnada.com', 'nada.email', 'trashmail.com', 'maildrop.cc',
    'dispostable.com', 'fakeinbox.com', 'mintemail.com', 'mohmal.com', 'emailondeck.com',
    'tempr.email', 'discard.email', 'spamgourmet.com', 'mailnesia.com', 'mytemp.email'
  );
$$;

alter table leads add column if not exists email_norm text not null default '';
alter table leads add column if not exists phone_key text not null default '';
-- E-mail usado na compra, quando é diferente do e-mail do teste.
alter table leads add column if not exists paid_email text;
update leads set email_norm = normalize_email(email) where email_norm = '';
update leads set phone_key = phone_key(phone) where phone_key = '' and phone <> '';
create index if not exists leads_email_norm on leads (email_norm);
create index if not exists leads_phone_key on leads (phone_key);
create index if not exists leads_paid_email on leads (paid_email);

-- Mensagens automáticas. "day" = dia do teste: 1 é o dia do cadastro, 30 é o último dia,
-- 33 é 3 dias depois de acabar. Só vão para quem ainda não assinou.
create table if not exists message_steps (
  id uuid primary key default gen_random_uuid(),
  day integer not null check (day between 1 and 365),
  channel text not null check (channel in ('email', 'whatsapp')),
  subject text not null default '',
  body text not null,
  only_no_sales boolean not null default false,  -- só para quem ainda não anotou nenhuma venda
  active boolean not null default true,
  created_at timestamptz not null default now()
);

-- O que já foi enviado (ou tentado) para cada pessoa.
create table if not exists lead_messages (
  id uuid primary key default gen_random_uuid(),
  lead_email text not null references leads (email) on delete cascade,
  step_id uuid references message_steps on delete set null,
  channel text not null,
  status text not null default 'enviado' check (status in ('enviado', 'erro')),
  attempts integer not null default 1,
  error text not null default '',
  sent_at timestamptz not null default now(),
  unique (lead_email, step_id)
);
create index if not exists lead_messages_sent on lead_messages (channel, sent_at desc);

-- Configurações do disparo de WhatsApp (uma linha só). Valores baixos = menos risco de bloqueio.
create table if not exists disparos_config (
  id integer primary key default 1 check (id = 1),
  whatsapp_on boolean not null default true,
  email_on boolean not null default true,
  whatsapp_daily_limit integer not null default 30 check (whatsapp_daily_limit between 0 and 300),
  whatsapp_per_run integer not null default 3 check (whatsapp_per_run between 0 and 4),
  start_hour integer not null default 9 check (start_hour between 0 and 23),
  end_hour integer not null default 19 check (end_hour between 1 and 24),
  last_run_at timestamptz,
  last_run_note text not null default ''
);
insert into disparos_config (id) values (1) on conflict do nothing;

alter table leads enable row level security;
alter table message_steps enable row level security;
alter table lead_messages enable row level security;
alter table disparos_config enable row level security;

-- Só você (tabela "admins") lê e muda essas tabelas pelo app.
drop policy if exists "admin leads" on leads;
create policy "admin leads" on leads for all using (is_admin()) with check (is_admin());
drop policy if exists "admin steps" on message_steps;
create policy "admin steps" on message_steps for all using (is_admin()) with check (is_admin());
drop policy if exists "admin lead_messages" on lead_messages;
create policy "admin lead_messages" on lead_messages for select using (is_admin());
drop policy if exists "admin config" on disparos_config;
create policy "admin config" on disparos_config for all using (is_admin()) with check (is_admin());

-- ---------------------------------------------------------------------------
-- 2) Cadastro livre com 30 dias de teste
-- ---------------------------------------------------------------------------
-- Esse e-mail tem compra válida (ou é você)? Igual ao so-quem-pagou.sql.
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
revoke execute on function purchase_ok(text) from public, anon, authenticated;

-- Pode criar a conta? 'ok', ou o motivo:
--   TESTE_JA_USADO   esse e-mail (ou variação dele) ou esse WhatsApp já fez o teste
--   EMAIL_TEMPORARIO e-mail descartável
--   SEM_WHATSAPP     sem WhatsApp com DDD (o teste precisa dele)
-- Quem pagou (ou foi liberado por você) sempre pode.
create or replace function signup_status(p_email text, p_phone text) returns text
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  mail text := lower(trim(coalesce(p_email, '')));
  old_status text;
begin
  if purchase_ok(mail) then
    return 'ok';
  end if;
  select status into old_status from subscriptions where email = mail;
  if old_status = 'teste' then
    return 'TESTE_JA_USADO';         -- já fez o teste com esse e-mail (e apagou a conta)
  elsif old_status is not null then
    return 'ok';                     -- ex-cliente voltando: cria a conta e vê a tela de assinar
  end if;
  if is_disposable_email(mail) then
    return 'EMAIL_TEMPORARIO';
  end if;
  if phone_key(p_phone) = '' then
    return 'SEM_WHATSAPP';
  end if;
  if exists (select 1 from leads where email_norm = normalize_email(mail) or phone_key = phone_key(p_phone)) then
    return 'TESTE_JA_USADO';
  end if;
  return 'ok';
end;
$$;
revoke execute on function signup_status(text, text) from public, anon, authenticated;

-- O app pergunta antes de criar a conta, para mostrar o aviso certo.
-- Só responde "pode" ou o motivo do teste; não diz se o e-mail comprou.
create or replace function signup_check(p_email text, p_phone text) returns text
language sql
stable
security definer
set search_path = public
as $$
  select signup_status(p_email, p_phone);
$$;
grant execute on function signup_check(text, text) to anon, authenticated;

-- A trava de verdade, no banco (mesmo nome e mesma regra do so-quem-pagou.sql).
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

create or replace function start_trial() returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  meta jsonb := coalesce(new.raw_user_meta_data, '{}'::jsonb);
  mail text := lower(trim(new.email));
begin
  if mail is null or mail = '' then
    return new;
  end if;
  -- Um teste por e-mail: se já existe assinatura (paga ou teste antigo), não mexe.
  insert into subscriptions (email, status, plan, current_period_end, kiwify_order_id, updated_at)
  values (mail, 'teste', 'teste', now() + interval '30 days', 'teste', now())
  on conflict (email) do nothing;

  insert into leads (email, user_id, name, phone, business, segment, consent, trial_start, trial_end, email_norm, phone_key)
  select mail, new.id,
         coalesce(meta->>'name', ''),
         regexp_replace(coalesce(meta->>'phone', ''), '\D', '', 'g'),
         coalesce(meta->>'business_name', ''),
         coalesce(meta->>'segment', ''),
         coalesce(meta->>'consent', '') in ('true', '1'),
         now(),
         s.current_period_end,
         normalize_email(mail),
         phone_key(meta->>'phone')
  from subscriptions s
  where s.email = mail and s.status = 'teste'
  on conflict (email) do update set user_id = excluded.user_id;
  return new;
exception when others then
  -- Nunca impede o cadastro por causa do teste. Sem assinatura, a pessoa vê a tela de assinar.
  return new;
end;
$$;

drop trigger if exists comeca_teste on auth.users;
create trigger comeca_teste
  after insert on auth.users
  for each row execute function start_trial();

-- "Essa pessoa pode usar?" agora inclui o teste dentro dos 30 dias.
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
        or (status = 'teste' and current_period_end > now())
      )
  );
$$;
grant execute on function has_access() to authenticated;

-- Quem já tinha criado conta e estava parado na tela de assinar ganha 30 dias a partir de agora.
insert into subscriptions (email, status, plan, current_period_end, kiwify_order_id, updated_at)
select lower(u.email), 'teste', 'teste', now() + interval '30 days', 'teste', now()
from auth.users u
where u.email is not null
  and not exists (select 1 from subscriptions s where s.email = lower(u.email))
  and not exists (select 1 from admins a where a.email = lower(u.email))
on conflict (email) do nothing;

insert into leads (email, user_id, name, phone, business, segment, consent, trial_start, trial_end, email_norm, phone_key)
select lower(u.email), u.id,
       coalesce(u.raw_user_meta_data->>'name', ''),
       regexp_replace(coalesce(u.raw_user_meta_data->>'phone', ''), '\D', '', 'g'),
       coalesce(u.raw_user_meta_data->>'business_name', ''),
       coalesce(u.raw_user_meta_data->>'segment', ''),
       coalesce(u.raw_user_meta_data->>'consent', '') in ('true', '1'),
       s.updated_at, s.current_period_end,
       normalize_email(u.email), phone_key(u.raw_user_meta_data->>'phone')
from auth.users u
join subscriptions s on s.email = lower(u.email) and s.status = 'teste'
on conflict (email) do nothing;

-- O app avisa quando a pessoa abre (para o "último acesso" do painel).
create or replace function touch_lead() returns void
language sql
security definer
set search_path = public
as $$
  update leads set last_seen = now() where user_id = auth.uid();
$$;
grant execute on function touch_lead() to authenticated;

-- Link "não quero mais receber" dos e-mails.
create or replace function lead_opt_out(token uuid) returns boolean
language plpgsql
security definer
set search_path = public
as $$
begin
  update leads set opted_out = true where opt_out_token = token;
  return found;
end;
$$;
grant execute on function lead_opt_out(uuid) to anon, authenticated;

-- ---------------------------------------------------------------------------
-- 3) Painel (só você): leads com quanto usaram o app
-- ---------------------------------------------------------------------------
-- Mostra só QUANTO a pessoa usou (vendas anotadas, dias com venda, produtos), nunca valores.
drop function if exists admin_leads();
create or replace function admin_leads()
returns table (
  email text, name text, phone text, business text, segment text, consent boolean,
  trial_start timestamptz, trial_end timestamptz, last_seen timestamptz,
  followup text, next_contact date, notes text, paused boolean, opted_out boolean,
  created_at timestamptz, sub_status text, sub_plan text,
  sales_count bigint, days_used bigint, products_count bigint, last_sale_at timestamptz,
  messages_sent bigint, last_message_at timestamptz, paid_email text
)
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if not is_admin() then
    raise exception 'sem permissão';
  end if;
  return query
  select l.email, l.name, l.phone, l.business, l.segment, l.consent,
         l.trial_start, l.trial_end, l.last_seen,
         l.followup, l.next_contact, l.notes, l.paused, l.opted_out,
         l.created_at, s.status, s.plan,
         coalesce(st.n, 0), coalesce(st.days, 0), coalesce(pr.n, 0), st.last_sale,
         coalesce(lm.n, 0), lm.last_at, l.paid_email
  from leads l
  left join subscriptions s on s.email = l.email
  left join lateral (
    select count(*) as n,
           count(distinct (x.created_at at time zone 'America/Sao_Paulo')::date) as days,
           max(x.created_at) as last_sale
    from sales x where x.user_id = l.user_id and x.status = 'concluida'
  ) st on true
  left join lateral (select count(*) as n from products p where p.user_id = l.user_id) pr on true
  left join lateral (
    select count(*) filter (where m.status = 'enviado') as n, max(m.sent_at) filter (where m.status = 'enviado') as last_at
    from lead_messages m where m.lead_email = l.email
  ) lm on true
  order by l.created_at desc;
end;
$$;
grant execute on function admin_leads() to authenticated;

-- ---------------------------------------------------------------------------
-- 3b) Pagou com outro e-mail: liga a compra à conta do teste
-- ---------------------------------------------------------------------------
-- Chamada pelo kiwify-webhook depois de cada aviso da Kiwify. Liga a compra ao teste quando
-- o WhatsApp da compra é o mesmo do cadastro (ou o e-mail é o mesmo escrito de outro jeito)
-- e copia a assinatura (ativa, atrasada, cancelada, reembolsada) para o e-mail do teste.
create or replace function link_purchase_to_trial(p_buyer text, p_phone text) returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  s subscriptions%rowtype;
  k text := phone_key(p_phone);
  n integer;
begin
  select * into s from subscriptions where email = lower(trim(p_buyer));
  if not found then
    return 0;
  end if;
  if s.status = 'ativa' then
    update leads set paid_email = s.email
    where paid_email is null and email <> s.email
      and ((k <> '' and phone_key = k) or email_norm = normalize_email(s.email));
  end if;
  update subscriptions t
     set status = s.status, plan = s.plan, current_period_end = s.current_period_end,
         kiwify_order_id = s.kiwify_order_id, updated_at = now()
    from leads l
   where l.paid_email = s.email and t.email = l.email;
  get diagnostics n = row_count;
  return n;
end;
$$;
revoke execute on function link_purchase_to_trial(text, text) from public, anon, authenticated;
grant execute on function link_purchase_to_trial(text, text) to service_role;

-- ---------------------------------------------------------------------------
-- 4) Para a função "disparos": o que precisa ser enviado agora
-- ---------------------------------------------------------------------------
-- Uma linha por (pessoa, mensagem) que já chegou no dia e ainda não foi enviada.
-- Só para quem: aceitou receber, não pausou, não pediu para sair e ainda não assinou.
-- A mensagem vale até 2 dias depois do dia marcado (não manda coisa velha).
-- Vendas, faturamento e lucro saem do mesmo jeito que nos Relatórios do app:
-- só vendas concluídas; lucro = total - custo dos itens.
create or replace function due_messages()
returns table (
  lead_email text, name text, phone text, business text, step_id uuid, channel text,
  subject text, body text, trial_day integer, days_left integer, trial_end timestamptz,
  sales_count bigint, revenue numeric, profit numeric, opt_out_token uuid
)
language sql
stable
security definer
set search_path = public
as $$
  with base as (
    select l.*, (floor(extract(epoch from (now() - l.trial_start)) / 86400))::int + 1 as tday
    from leads l
    join subscriptions s on s.email = l.email and s.status = 'teste'
    where l.consent and not l.paused and not l.opted_out
  ),
  money as (
    select b.email,
           count(x.id) as n,
           coalesce(sum(x.total), 0) as revenue,
           coalesce(sum(x.total), 0) - coalesce(sum(ic.cost), 0) as profit
    from base b
    left join sales x on x.user_id = b.user_id and x.status = 'concluida'
    left join lateral (
      select sum(i.unit_cost * i.quantity) as cost from sale_items i where i.sale_id = x.id
    ) ic on true
    group by b.email
  )
  select b.email, b.name, b.phone, b.business, st.id, st.channel, st.subject, st.body, b.tday,
         greatest(0, ceil(extract(epoch from (b.trial_end - now())) / 86400))::int,
         b.trial_end, m.n, m.revenue, m.profit, b.opt_out_token
  from base b
  join money m on m.email = b.email
  join message_steps st on st.active and b.tday between st.day and st.day + 2
  where (not st.only_no_sales or m.n = 0)
    and (st.channel <> 'whatsapp' or length(b.phone) >= 10)
    and not exists (
      select 1 from lead_messages lm
      where lm.lead_email = b.email and lm.step_id = st.id
        and (lm.status = 'enviado' or lm.attempts >= 3)
    )
  order by st.day, b.trial_start;
$$;
revoke execute on function due_messages() from public, anon, authenticated;
grant execute on function due_messages() to service_role;

-- Registra um envio (ou erro). Erro tenta de novo até 3 vezes.
create or replace function log_message(p_email text, p_step uuid, p_channel text, p_ok boolean, p_error text default '')
returns void
language sql
security definer
set search_path = public
as $$
  insert into lead_messages (lead_email, step_id, channel, status, error)
  values (p_email, p_step, p_channel, case when p_ok then 'enviado' else 'erro' end, coalesce(p_error, ''))
  on conflict (lead_email, step_id) do update
    set status = excluded.status,
        error = excluded.error,
        attempts = lead_messages.attempts + 1,
        sent_at = now();
$$;
revoke execute on function log_message(text, uuid, text, boolean, text) from public, anon, authenticated;
grant execute on function log_message(text, uuid, text, boolean, text) to service_role;

-- ---------------------------------------------------------------------------
-- 5) Mensagens prontas (só entram se a lista estiver vazia; edite no app de disparos)
-- ---------------------------------------------------------------------------
-- Variáveis: {nome} {negocio} {dias} {fim} {vendas} {faturamento} {lucro} {link} {link_anual} {link_semestral}
insert into message_steps (day, channel, subject, body, only_no_sales)
select * from (values
  (1, 'email', 'Bem-vindo ao Anotou, {nome}!',
   E'Oi, {nome}!\n\nSeu teste grátis do Anotou está ativo até {fim}. São 30 dias com tudo liberado.\n\nPara começar bem: cadastre 5 produtos que você mais vende e anote a primeira venda de hoje. Leva menos de 2 minutos.\n\nAbrir o Anotou: {link}', false),
  (3, 'whatsapp', '',
   E'Oi, {nome}! Aqui é do Anotou. Vi que você ainda não anotou nenhuma venda. Quer ajuda para começar? É só tocar no + e escolher o produto. Qualquer dúvida, responde aqui.', true),
  (23, 'email', 'Faltam 7 dias do seu teste',
   E'Oi, {nome}!\n\nSeu teste grátis acaba em {fim}. Até agora você anotou {vendas} vendas, com {faturamento} de faturamento e {lucro} de lucro.\n\nPara continuar com tudo isso, escolha um plano: {link}', false),
  (23, 'whatsapp', '',
   E'Oi, {nome}! Faltam 7 dias do seu teste do Anotou. Você já anotou {vendas} vendas e {faturamento} de faturamento. Para continuar depois do teste: {link}', false),
  (27, 'email', 'Faltam 3 dias do seu teste',
   E'Oi, {nome}!\n\nFaltam 3 dias. Você já anotou {vendas} vendas e teve {lucro} de lucro no Anotou.\n\nAssinando, nada muda: suas vendas, produtos e metas continuam lá. {link}', false),
  (30, 'email', 'Seu teste acaba hoje: escolha seu plano',
   E'Oi, {nome}!

Hoje é o último dia do seu teste grátis do Anotou. No mês você anotou {vendas} vendas, {faturamento} de faturamento e {lucro} de lucro.

Para continuar usando, escolha um plano:

• Anual: R$ 478,80 à vista no Pix ou em até 12x no cartão (só R$ 1,31 por dia): {link_anual}
• Semestral: R$ 299,40 à vista no Pix ou em até 6x no cartão: {link_semestral}

Assinando, nada muda: suas vendas, produtos e metas continuam lá. E você tem 7 dias de garantia.', false),
  (30, 'whatsapp', '',
   E'Oi, {nome}! Hoje é o último dia do seu teste grátis do Anotou. Você anotou {vendas} vendas e {lucro} de lucro no mês. Para continuar:

• Anual: R$ 478,80 (até 12x) → {link_anual}
• Semestral: R$ 299,40 (até 6x) → {link_semestral}

Suas vendas ficam guardadas e você tem 7 dias de garantia.', false),
  (33, 'email', 'Suas vendas continuam guardadas',
   E'Oi, {nome}!\n\nSeu teste acabou, mas nada foi apagado: suas {vendas} vendas, produtos e clientes continuam no Anotou.\n\nÉ só assinar para voltar de onde parou: {link}', false),
  (33, 'whatsapp', '',
   E'Oi, {nome}! Seu teste do Anotou acabou, mas suas vendas continuam guardadas. Quer continuar? {link}', false),
  (40, 'whatsapp', '',
   E'Oi, {nome}! Passando para saber: o que faltou para você continuar com o Anotou? Sua resposta me ajuda muito.', false)
) as v(day, channel, subject, body, only_no_sales)
where not exists (select 1 from message_steps);

-- ---------------------------------------------------------------------------
-- 6) "Enviar hoje" no app de disparos (WhatsApp com um toque, grátis)
-- ---------------------------------------------------------------------------
-- As mensagens de WhatsApp que já chegaram no dia e ainda não saíram. Você abre cada uma
-- no seu WhatsApp com o texto pronto e, ao enviar, ela sai da lista (e não sai de novo
-- pelo envio automático, se um dia ele for ligado).
create or replace function admin_due_whatsapp_list()
returns table (
  lead_email text, name text, phone text, business text, step_id uuid, channel text,
  subject text, body text, trial_day integer, days_left integer, trial_end timestamptz,
  sales_count bigint, revenue numeric, profit numeric, opt_out_token uuid
)
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if not is_admin() then
    raise exception 'sem permissão';
  end if;
  return query select * from due_messages() d where d.channel = 'whatsapp';
end;
$$;
grant execute on function admin_due_whatsapp_list() to authenticated;

-- Marca como enviada uma mensagem que você mandou do seu WhatsApp.
create or replace function admin_mark_sent(p_email text, p_step uuid) returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not is_admin() then
    raise exception 'sem permissão';
  end if;
  perform log_message(p_email, p_step, 'whatsapp', true, 'manual');
end;
$$;
grant execute on function admin_mark_sent(text, uuid) to authenticated;

