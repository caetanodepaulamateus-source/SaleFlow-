-- Venda de produto sem cadastro (item avulso).
-- Rode uma vez no SQL Editor do Supabase. Pode rodar de novo sem problema.
-- O app já funciona sem isto, mas com isto a venda é gravada de uma vez só,
-- sem risco de ficar pela metade se a internet cair no meio.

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

