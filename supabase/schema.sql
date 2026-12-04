-- SaleFlow: estrutura do banco de dados.
-- Cole este arquivo inteiro no Supabase em "SQL Editor" > "New query" e clique em "Run".
-- Cada usuário só enxerga os próprios dados (Row Level Security).

create table if not exists profiles (
  user_id uuid primary key default auth.uid() references auth.users on delete cascade,
  business_name text not null default ''
);

create table if not exists products (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  name text not null,
  price numeric(12,2) not null default 0 check (price >= 0),
  cost numeric(12,2) not null default 0 check (cost >= 0),
  stock integer not null default 0,
  created_at timestamptz not null default now()
);

create table if not exists customers (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  name text not null,
  phone text not null default '',
  email text not null default '',
  notes text not null default '',
  created_at timestamptz not null default now()
);

create table if not exists sales (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  customer_id uuid references customers on delete set null,
  payment text not null check (payment in ('dinheiro', 'pix', 'debito', 'credito', 'fiado')),
  subtotal numeric(12,2) not null,
  discount numeric(12,2) not null default 0,
  total numeric(12,2) not null,
  status text not null default 'concluida' check (status in ('concluida', 'cancelada')),
  created_at timestamptz not null default now(),
  -- Fiado: até quando vai pagar, quando pagou e como.
  due_date date,
  paid_at timestamptz,
  paid_with text check (paid_with is null or paid_with in ('dinheiro', 'pix', 'debito', 'credito'))
);

create table if not exists sale_items (
  id uuid primary key default gen_random_uuid(),
  sale_id uuid not null references sales on delete cascade,
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  product_id uuid references products on delete set null,
  product_name text not null,
  quantity integer not null check (quantity > 0),
  unit_price numeric(12,2) not null,
  unit_cost numeric(12,2) not null default 0
);

create table if not exists goals (
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  month text not null check (month ~ '^\d{4}-\d{2}$'),
  amount numeric(12,2) not null check (amount > 0),
  primary key (user_id, month)
);

create table if not exists cash_closings (
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  day date not null,
  opening numeric(12,2) not null default 0,
  expected numeric(12,2) not null default 0,
  counted numeric(12,2) not null default 0,
  totals jsonb not null default '{}',
  sales_count integer not null default 0,
  cancelled_count integer not null default 0,
  note text not null default '',
  closed_at timestamptz not null default now(),
  primary key (user_id, day)
);

create index if not exists sales_user_created on sales (user_id, created_at desc);
create index if not exists sale_items_sale on sale_items (sale_id);

alter table profiles enable row level security;
alter table products enable row level security;
alter table customers enable row level security;
alter table sales enable row level security;
alter table sale_items enable row level security;
alter table goals enable row level security;
alter table cash_closings enable row level security;

drop policy if exists "own profiles" on profiles;
create policy "own profiles" on profiles for all
  using (user_id = auth.uid()) with check (user_id = auth.uid());
drop policy if exists "own products" on products;
create policy "own products" on products for all
  using (user_id = auth.uid()) with check (user_id = auth.uid());
drop policy if exists "own customers" on customers;
create policy "own customers" on customers for all
  using (user_id = auth.uid()) with check (user_id = auth.uid());
drop policy if exists "own sales" on sales;
create policy "own sales" on sales for all
  using (user_id = auth.uid()) with check (user_id = auth.uid());
drop policy if exists "own sale_items" on sale_items;
create policy "own sale_items" on sale_items for all
  using (user_id = auth.uid()) with check (user_id = auth.uid());

drop policy if exists "own goals" on goals;
create policy "own goals" on goals for all
  using (user_id = auth.uid()) with check (user_id = auth.uid());

drop policy if exists "own cash_closings" on cash_closings;
create policy "own cash_closings" on cash_closings for all
  using (user_id = auth.uid()) with check (user_id = auth.uid());

-- Registra uma venda e baixa o estoque numa única operação.
-- Item sem product_id é avulso: vendido sem cadastro, com o nome que veio
-- em product_name e o custo em unit_cost, e não mexe no estoque.
create or replace function create_sale(
  p_customer_id uuid,
  p_payment text,
  p_discount numeric,
  p_items jsonb
) returns uuid
language plpgsql
security invoker
as $$
declare
  v_sale_id uuid;
  v_subtotal numeric(12,2) := 0;
  v_item jsonb;
  v_product products%rowtype;
begin
  if jsonb_array_length(p_items) = 0 then
    raise exception 'A venda precisa de pelo menos um item';
  end if;

  select coalesce(sum((i->>'quantity')::int * (i->>'unit_price')::numeric), 0)
    into v_subtotal
    from jsonb_array_elements(p_items) i;

  insert into sales (customer_id, payment, subtotal, discount, total)
  values (
    p_customer_id,
    p_payment,
    v_subtotal,
    least(greatest(p_discount, 0), v_subtotal),
    v_subtotal - least(greatest(p_discount, 0), v_subtotal)
  )
  returning id into v_sale_id;

  for v_item in select * from jsonb_array_elements(p_items) loop
    if nullif(v_item->>'product_id', '') is null then
      if coalesce(trim(v_item->>'product_name'), '') = '' then
        raise exception 'Item sem nome';
      end if;
      insert into sale_items (sale_id, product_id, product_name, quantity, unit_price, unit_cost)
      values (
        v_sale_id,
        null,
        trim(v_item->>'product_name'),
        (v_item->>'quantity')::int,
        (v_item->>'unit_price')::numeric,
        coalesce(nullif(v_item->>'unit_cost', '')::numeric, 0)
      );
      continue;
    end if;

    select * into v_product from products
      where id = (v_item->>'product_id')::uuid and user_id = auth.uid()
      for update;
    if not found then
      raise exception 'Produto não encontrado';
    end if;

    insert into sale_items (sale_id, product_id, product_name, quantity, unit_price, unit_cost)
    values (
      v_sale_id,
      v_product.id,
      v_product.name,
      (v_item->>'quantity')::int,
      (v_item->>'unit_price')::numeric,
      v_product.cost
    );

    update products set stock = stock - (v_item->>'quantity')::int where id = v_product.id;
  end loop;

  return v_sale_id;
end;
$$;

-- Cancela uma venda e devolve os itens ao estoque.
create or replace function cancel_sale(p_sale_id uuid) returns void
language plpgsql
security invoker
as $$
begin
  update sales set status = 'cancelada'
    where id = p_sale_id and user_id = auth.uid() and status = 'concluida';
  if not found then
    return;
  end if;

  update products p set stock = p.stock + i.quantity
    from sale_items i
    where i.sale_id = p_sale_id and i.product_id = p.id;
end;
$$;
