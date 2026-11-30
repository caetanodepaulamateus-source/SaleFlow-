-- SaleFlow: fiado (venda para pagar depois).
-- Cole este arquivo inteiro no Supabase em "SQL Editor" > "New query" e clique em "Run".
-- Pode rodar mais de uma vez sem problema.

-- Aceita "fiado" como forma de pagamento.
alter table sales drop constraint if exists sales_payment_check;
alter table sales add constraint sales_payment_check
  check (payment in ('dinheiro', 'pix', 'debito', 'credito', 'fiado'));

-- Até quando a pessoa vai pagar, quando pagou e como pagou.
alter table sales add column if not exists due_date date;
alter table sales add column if not exists paid_at timestamptz;
alter table sales add column if not exists paid_with text;
alter table sales drop constraint if exists sales_paid_with_check;
alter table sales add constraint sales_paid_with_check
  check (paid_with is null or paid_with in ('dinheiro', 'pix', 'debito', 'credito'));

create index if not exists sales_user_fiado on sales (user_id) where payment = 'fiado';
