-- Anotou: liga o envio automático. Roda a função "disparos" a cada 10 minutos.
-- Cole este arquivo inteiro no Supabase em "SQL Editor" e clique em "Run". Pode rodar mais de uma vez.
-- Não precisa digitar senha: o banco gera uma chave secreta sozinho e o agendamento usa essa chave.
-- (Se o endereço do seu projeto for outro, troque "gkjvacziashfskirjfhj" lá embaixo.)

create extension if not exists pg_cron;
create extension if not exists pg_net;

-- Chave do agendamento. Só o banco e a função leem (sem política de acesso = ninguém pelo app).
create table if not exists disparos_cron (
  id integer primary key default 1 check (id = 1),
  key uuid not null default gen_random_uuid()
);
alter table disparos_cron enable row level security;
insert into disparos_cron (id) values (1) on conflict do nothing;

select cron.unschedule('disparos') where exists (select 1 from cron.job where jobname = 'disparos');

select cron.schedule('disparos', '*/10 * * * *', $$
  select net.http_post(
    url := 'https://gkjvacziashfskirjfhj.supabase.co/functions/v1/disparos?key=' || (select key from public.disparos_cron where id = 1)
  )
$$);
