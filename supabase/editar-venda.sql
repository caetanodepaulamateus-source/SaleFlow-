-- Anotou: editar e apagar vendas já feitas.
-- Rode uma vez no Supabase em "SQL Editor" > "New query" > cole tudo > "Run".
-- Pode rodar de novo sem problema.
-- O app já funciona sem isto, mas com isto a correção é gravada de uma vez só,
-- sem risco de ficar pela metade se a internet cair no meio.

-- Campos do fiado (se o fiado.sql ainda não foi rodado).
alter table sales add column if not exists due_date date;
alter table sales add column if not exists paid_at timestamptz;
alter table sales add column if not exists paid_with text;

-- Corrige uma venda já feita: itens, quantidades, preços, custos, pagamento,
-- data, cliente e desconto, numa única operação. O estoque acompanha:
-- devolve o que estava na venda e baixa o que ficou.
create or replace function update_sale(
  p_sale_id uuid,
  p_customer_id uuid,
  p_payment text,
  p_discount numeric,
  p_created_at timestamptz,
  p_due_date date,
  p_items jsonb
) returns void
language plpgsql
security invoker
as $$
declare
  v_sale sales%rowtype;
  v_subtotal numeric(12,2) := 0;
  v_discount numeric(12,2) := 0;
  v_item jsonb;
  v_product_id uuid;
begin
  if jsonb_array_length(p_items) = 0 then
    raise exception 'A venda precisa de pelo menos um item';
  end if;

  select * into v_sale from sales
    where id = p_sale_id and user_id = auth.uid()
    for update;
  if not found then
    raise exception 'Venda não encontrada';
  end if;
  if v_sale.status <> 'concluida' then
    raise exception 'Venda cancelada não pode ser editada';
  end if;

  -- Devolve ao estoque os itens como estavam.
  update products p set stock = p.stock + x.qty
    from (
      select product_id, sum(quantity) as qty from sale_items
        where sale_id = p_sale_id and product_id is not null
        group by product_id
    ) x
    where p.id = x.product_id and p.user_id = auth.uid();
  delete from sale_items where sale_id = p_sale_id;

  select coalesce(sum((i->>'quantity')::int * (i->>'unit_price')::numeric), 0)
    into v_subtotal
    from jsonb_array_elements(p_items) i;
  v_discount := least(greatest(coalesce(p_discount, 0), 0), v_subtotal);

  update sales set
    customer_id = p_customer_id,
    payment = p_payment,
    subtotal = v_subtotal,
    discount = v_discount,
    total = v_subtotal - v_discount,
    created_at = coalesce(p_created_at, v_sale.created_at),
    -- Fiado: mantém o "já pago" se continuou no fiado; fora do fiado, limpa.
    due_date = case when p_payment = 'fiado' then p_due_date end,
    paid_at = case when p_payment = 'fiado' and v_sale.payment = 'fiado' then v_sale.paid_at end,
    paid_with = case when p_payment = 'fiado' and v_sale.payment = 'fiado' then v_sale.paid_with end
  where id = p_sale_id;

  for v_item in select * from jsonb_array_elements(p_items) loop
    if coalesce(trim(v_item->>'product_name'), '') = '' then
      raise exception 'Item sem nome';
    end if;
    if (v_item->>'quantity')::int <= 0 then
      raise exception 'Quantidade precisa ser maior que zero';
    end if;
    -- Produto apagado depois da venda vira item sem cadastro.
    select id into v_product_id from products
      where id = nullif(v_item->>'product_id', '')::uuid and user_id = auth.uid()
      for update;

    insert into sale_items (sale_id, product_id, product_name, quantity, unit_price, unit_cost)
    values (
      p_sale_id,
      v_product_id,
      trim(v_item->>'product_name'),
      (v_item->>'quantity')::int,
      (v_item->>'unit_price')::numeric,
      greatest(coalesce(nullif(v_item->>'unit_cost', '')::numeric, 0), 0)
    );

    if v_product_id is not null then
      update products set stock = stock - (v_item->>'quantity')::int where id = v_product_id;
    end if;
  end loop;
end;
$$;

-- Apaga uma venda de vez. p_restock: devolve os itens ao estoque
-- (só se a venda não estava cancelada, porque o cancelamento já devolveu).
create or replace function delete_sale(p_sale_id uuid, p_restock boolean) returns void
language plpgsql
security invoker
as $$
declare
  v_status text;
begin
  select status into v_status from sales
    where id = p_sale_id and user_id = auth.uid()
    for update;
  if not found then
    return;
  end if;

  if p_restock and v_status = 'concluida' then
    update products p set stock = p.stock + x.qty
      from (
        select product_id, sum(quantity) as qty from sale_items
          where sale_id = p_sale_id and product_id is not null
          group by product_id
      ) x
      where p.id = x.product_id and p.user_id = auth.uid();
  end if;

  delete from sales where id = p_sale_id;
end;
$$;
