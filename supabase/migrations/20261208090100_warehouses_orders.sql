-- Several warehouses per shop (agent-bridge goal UX-3), part 2: orders by warehouse. Design: agent-bridge/design/03-warehouses.md
-- (section 4). Part 1 is 20261208090000_warehouses_core.sql (schema, administration functions, privileges); this migration:
--   * orders.warehouse_id / warehouse_snapshot (the warehouse the order was placed at, and its name and address at that moment);
--   * the two placeholders of part 1 become real: private.shop_open_warehouse_orders, private.warehouse_has_orders;
--   * admin_delete_warehouse locks the stock rows of the warehouse before it looks at them (a race found reading part 1);
--   * create_order_v2 takes an optional p_warehouse_id as its LAST argument (the old signature is dropped: two overloads with a
--     default would be ambiguous) and, with the option on, checks and deducts the stock of that warehouse;
--   * cancelling an order (admin_set_order_status, private.cancel_open_test_orders) puts the units back where they belong;
--   * order_to_json reports the warehouse ONLY when the order has one; platform_create_demo_shop clones warehouses and their stock;
-- A shop without the option is untouched: p_warehouse_id is ignored, every other function takes its old path, order_to_json
-- answers exactly as before. Lock order stays: shops (NO KEY UPDATE, only where the set of warehouses or the mode changes) ->
-- product_variants by id -> variant_warehouse_stock by (variant_id, warehouse_id).

select set_config('lock_timeout', '5s', true);

-- ---------------------------------------------------------------------------
-- 1. orders: the warehouse of the order
-- ---------------------------------------------------------------------------

-- Nobody gets a grant on these columns: they are written only by create_order_v2 (service role, security definer). Members
-- read them like every other column of orders (grant select + orders_member_read, unchanged).
alter table public.orders
  add column warehouse_id uuid,
  add column warehouse_snapshot jsonb,
  add constraint orders_warehouse_fkey foreign key (shop_id, warehouse_id)
    references public.shop_warehouses (shop_id, id) on delete restrict,
  add constraint orders_warehouse_snapshot_check check (warehouse_snapshot is null or warehouse_id is not null);
create index orders_warehouse_idx on public.orders (shop_id, warehouse_id) where warehouse_id is not null;

-- ---------------------------------------------------------------------------
-- 2. The placeholders of part 1 become real
-- ---------------------------------------------------------------------------

create or replace function private.shop_open_warehouse_orders(p_shop_id uuid)
returns integer
language sql
stable
security definer
set search_path = ''
as $$
  select count(*)::integer
  from public.orders o
  where o.shop_id = p_shop_id
    and o.warehouse_id is not null
    and o.status in ('new', 'confirmed', 'ready')
    and o.stock_state = 'deducted';
$$;

create or replace function private.warehouse_has_orders(p_warehouse_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from public.orders o where o.warehouse_id = p_warehouse_id);
$$;

-- Where the units of a cancelled order go back (null = the old path, product_variants.stock_quantity only):
--   option off                         -> null (also for an order that has a warehouse: its closed order outlived the option);
--   option on, order has a warehouse   -> THAT warehouse, even a disabled one (the units are not sold while it is disabled);
--   option on, order has none          -> the first ACTIVE warehouse (an order placed before the option was switched on), so the
--                                         variant total keeps equal to the sum over the active warehouses.
-- The caller already holds the variant locks (a switch of the option holds every variant of the shop).
create or replace function private.order_restore_warehouse(p_shop_id uuid, p_order_warehouse_id uuid)
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select case when s.multi_warehouse then
    coalesce(
      p_order_warehouse_id,
      (select w.id from public.shop_warehouses w where w.shop_id = p_shop_id and w.is_active order by w.sort_order, w.id limit 1)
    )
  end
  from public.shops s
  where s.id = p_shop_id;
$$;

revoke all on function private.shop_open_warehouse_orders(uuid) from public, anon, authenticated;
revoke all on function private.warehouse_has_orders(uuid) from public, anon, authenticated;
revoke all on function private.order_restore_warehouse(uuid, uuid) from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- 3. admin_delete_warehouse (20261208090000) + the lock on the stock rows of the warehouse
-- ---------------------------------------------------------------------------

-- Part 1 looked at "quantity > 0" without a lock: a writer that raised an existing zero row in an open transaction was not seen,
-- and the cascade then deleted the raised row (the total of the variant would stop equal to the sum). Every journal writer
-- happens to hold a key-share lock on the warehouse row (inventory_movements.warehouse_id), which hides the race; this makes the
-- delete independent of that. The only change against part 1: the select ... for update of the stock rows (variant_id order).
create or replace function public.admin_delete_warehouse(p_warehouse_id uuid)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_shop_id uuid;
  v_shop public.shops%rowtype;
  v_row public.shop_warehouses%rowtype;
begin
  select w.shop_id into v_shop_id from public.shop_warehouses w where w.id = p_warehouse_id;
  if not found or not public.is_shop_member(v_shop_id) then
    raise exception 'warehouse_not_found' using errcode = 'P0001';
  end if;

  select * into v_shop from public.shops where id = v_shop_id for no key update;
  select * into v_row from public.shop_warehouses w where w.id = p_warehouse_id for update;
  if not found or not public.is_shop_member(v_shop_id) then
    raise exception 'warehouse_not_found' using errcode = 'P0001';
  end if;

  if private.warehouse_has_orders(p_warehouse_id) then
    raise exception 'warehouse_in_use' using errcode = 'P0001';
  end if;
  perform 1 from public.variant_warehouse_stock s where s.warehouse_id = p_warehouse_id order by s.variant_id for update;
  if exists (select 1 from public.variant_warehouse_stock s where s.warehouse_id = p_warehouse_id and s.quantity > 0) then
    raise exception 'warehouse_has_stock' using errcode = 'P0001';
  end if;
  if v_shop.multi_warehouse and v_row.is_active and not exists (
    select 1 from public.shop_warehouses w where w.shop_id = v_shop_id and w.is_active and w.id <> p_warehouse_id
  ) then
    raise exception 'last_active_warehouse' using errcode = 'P0001';
  end if;

  delete from public.shop_warehouses where id = p_warehouse_id;
end;
$$;

-- ---------------------------------------------------------------------------
-- 4. create_order_v2 (20261113090000) + p_warehouse_id
-- ---------------------------------------------------------------------------

-- The old signature goes: with a default on the new last argument both would match a call with 11 arguments ("is not unique").
-- The checkout Edge Function calls it by argument NAMES, so it keeps working unchanged (without the option nothing differs).
drop function public.create_order_v2(text, bigint, jsonb, jsonb, uuid, text, text, text, text, text, bigint);

create or replace function public.create_order_v2(
  p_shop_slug text,
  p_customer_tg_id bigint,
  p_customer_snapshot jsonb,
  p_items jsonb,
  p_idempotency_key uuid,
  p_request_hash text,
  p_fulfillment_method text,
  p_delivery_address text,
  p_comment text,
  p_expected_currency text,
  p_expected_total_minor bigint,
  p_warehouse_id uuid default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_shop public.shops%rowtype;
  v_existing public.orders%rowtype;
  v_order_id uuid;
  v_order_number integer;
  v_total bigint := 0;
  v_requested_count integer;
  v_found_count integer;
  v_updated integer;
  v_address text;
  v_limits jsonb;
  v_units integer;
  v_row record;
  v_multi boolean;
  v_wh public.shop_warehouses%rowtype;
begin
  if p_customer_tg_id is null or p_customer_tg_id <= 0 then
    raise exception 'invalid_customer' using errcode = 'P0001';
  end if;
  if p_idempotency_key is null or coalesce(p_request_hash, '') = '' then
    raise exception 'invalid_idempotency_key' using errcode = 'P0001';
  end if;
  if p_items is null or jsonb_typeof(p_items) <> 'array'
     or jsonb_array_length(p_items) = 0 or jsonb_array_length(p_items) > 50 then
    raise exception 'invalid_items' using errcode = 'P0001';
  end if;

  select * into v_shop from public.shops where slug = p_shop_slug;
  if not found or v_shop.status <> 'active' then
    raise exception 'shop_unavailable' using errcode = 'P0001';
  end if;
  -- DEMO shops show a client-side test order only: nothing is stored, no stock moves (also enforced by the
  -- orders_refuse_demo_shop trigger for every other path).
  if v_shop.is_demo then
    raise exception 'shop_demo' using errcode = 'P0001';
  end if;

  perform pg_advisory_xact_lock(
    hashtextextended(v_shop.id::text || ':' || p_customer_tg_id::text || ':' || p_idempotency_key::text, 0)
  );

  select * into v_existing from public.orders
  where shop_id = v_shop.id
    and customer_tg_id = p_customer_tg_id
    and idempotency_key = p_idempotency_key;
  if found then
    if v_existing.request_hash <> p_request_hash then
      raise exception 'idempotency_conflict' using errcode = 'P0001';
    end if;
    return jsonb_build_object('replayed', true, 'order', public.order_to_json(v_existing.id));
  end if;

  if v_shop.mode <> 'live' then
    raise exception 'shop_preview' using errcode = 'P0001';
  end if;

  if p_expected_currency is distinct from v_shop.currency then
    raise exception 'currency_mismatch' using errcode = 'P0001',
      detail = jsonb_build_object('currency', v_shop.currency)::text;
  end if;

  if p_fulfillment_method is null or p_fulfillment_method not in ('delivery', 'pickup') then
    raise exception 'invalid_fulfillment' using errcode = 'P0001';
  end if;
  if (p_fulfillment_method = 'delivery' and not v_shop.delivery_enabled)
     or (p_fulfillment_method = 'pickup' and not v_shop.pickup_enabled) then
    raise exception 'fulfillment_unavailable' using errcode = 'P0001',
      detail = jsonb_build_object('delivery', v_shop.delivery_enabled, 'pickup', v_shop.pickup_enabled)::text;
  end if;
  if p_fulfillment_method = 'delivery' then
    v_address := nullif(btrim(coalesce(p_delivery_address, '')), '');
    if v_address is null or char_length(v_address) > 300 then
      raise exception 'invalid_address' using errcode = 'P0001';
    end if;
  else
    v_address := null;
  end if;

  if p_comment is not null and char_length(btrim(p_comment)) > 500 then
    raise exception 'invalid_comment' using errcode = 'P0001';
  end if;

  create temporary table if not exists pg_temp.checkout_lines (
    variant_id uuid primary key,
    quantity integer not null
  ) on commit drop;
  truncate pg_temp.checkout_lines;

  begin
    insert into pg_temp.checkout_lines (variant_id, quantity)
    select (e ->> 'variant_id')::uuid, sum((e ->> 'quantity')::integer)
    from jsonb_array_elements(p_items) e
    group by (e ->> 'variant_id')::uuid;
  exception when invalid_text_representation or numeric_value_out_of_range or not_null_violation then
    raise exception 'invalid_items' using errcode = 'P0001';
  end;

  if exists (
    select 1 from pg_temp.checkout_lines
    where variant_id is null or quantity is null or quantity < 1 or quantity > 99
  ) then
    raise exception 'invalid_quantity' using errcode = 'P0001';
  end if;

  -- F-04: size of one order, then the rate limits (under the per-user locks), before any stock row is locked.
  v_limits := private.checkout_limits_for(v_shop.id);
  select coalesce(sum(quantity), 0) into v_units from pg_temp.checkout_lines;
  if v_units > (v_limits ->> 'max_units_per_order')::integer then
    raise exception 'order_too_large' using errcode = 'P0001',
      detail = jsonb_build_object('max_units', (v_limits ->> 'max_units_per_order')::integer, 'units', v_units)::text;
  end if;
  perform private.enforce_checkout_rate_limits(v_shop.id, p_customer_tg_id, v_limits);

  select count(*) into v_requested_count from pg_temp.checkout_lines;

  -- Own name (not checkout_locked): the table of the previous function version has another shape and may still
  -- exist in a transaction that called it.
  create temporary table if not exists pg_temp.checkout_priced (
    variant_id uuid primary key,
    product_id uuid not null,
    product_name text not null,
    flavor text,
    color text,
    unit_price_minor bigint not null,
    original_unit_price_minor bigint,
    stock_quantity integer not null,
    quantity integer not null,
    sellable boolean not null
  ) on commit drop;
  truncate pg_temp.checkout_priced;

  -- Lock variant rows in id order and take every value from the locked row (see 20261014090400).
  insert into pg_temp.checkout_priced (variant_id, product_id, product_name, flavor, color, unit_price_minor, stock_quantity, quantity, sellable)
  select v.id, v.product_id, '', v.flavor, v.color, coalesce(v.price_override_minor, -1),
         v.stock_quantity, l.quantity, v.is_active
  from public.product_variants v
  join pg_temp.checkout_lines l on l.variant_id = v.id
  where v.shop_id = v_shop.id
  order by v.id
  for update of v;

  -- The right-hand sides read the row as it was before this UPDATE (unit_price_minor = override or -1).
  update pg_temp.checkout_priced k
  set product_name = p.name,
      unit_price_minor = case
        when k.unit_price_minor >= 0 then k.unit_price_minor
        else coalesce(p.discount_price_minor, p.base_price_minor)
      end,
      original_unit_price_minor = case
        when k.unit_price_minor < 0 and p.discount_price_minor is not null and p.discount_price_minor < p.base_price_minor
          then p.base_price_minor
      end,
      sellable = k.sellable and p.is_published and p.archived_at is null and c.is_active and c.archived_at is null
  from public.products p
  join public.categories c on c.shop_id = p.shop_id and c.id = p.category_id
  where p.id = k.product_id and p.shop_id = v_shop.id;

  select count(*) into v_found_count from pg_temp.checkout_priced;
  if v_found_count <> v_requested_count then
    raise exception 'item_unavailable' using errcode = 'P0001',
      detail = (select coalesce(jsonb_agg(l.variant_id), '[]'::jsonb)::text
                from pg_temp.checkout_lines l
                where not exists (select 1 from pg_temp.checkout_priced k where k.variant_id = l.variant_id));
  end if;

  if exists (select 1 from pg_temp.checkout_priced where not sellable or product_name = '') then
    raise exception 'item_unavailable' using errcode = 'P0001',
      detail = (select jsonb_agg(variant_id)::text from pg_temp.checkout_priced where not sellable or product_name = '');
  end if;

  -- Several warehouses (20261208090100). The flag is read HERE, after the variant rows are locked: switching the option on or
  -- off holds every variant of the shop while it flips the flag, so it cannot change under this checkout. With the option on
  -- the stock of the CHOSEN warehouse replaces the total as the number to check against (no row = 0); its rows are locked
  -- after the variants, in variant id order. With the option off p_warehouse_id is ignored and nothing below this block runs.
  select s.multi_warehouse into v_multi from public.shops s where s.id = v_shop.id;
  if v_multi then
    if p_warehouse_id is null then
      raise exception 'warehouse_required' using errcode = 'P0001';
    end if;
    select * into v_wh from public.shop_warehouses w where w.id = p_warehouse_id and w.shop_id = v_shop.id and w.is_active;
    if not found then
      raise exception 'warehouse_unavailable' using errcode = 'P0001';
    end if;
    perform 1
      from public.variant_warehouse_stock s
      join pg_temp.checkout_priced k on k.variant_id = s.variant_id
      where s.warehouse_id = v_wh.id
      order by s.variant_id
      for update of s;
    update pg_temp.checkout_priced k
      set stock_quantity = coalesce((
        select s.quantity from public.variant_warehouse_stock s
        where s.variant_id = k.variant_id and s.warehouse_id = v_wh.id
      ), 0)
      where k.variant_id is not null; -- every row (the database refuses an UPDATE without WHERE)
  end if;

  if exists (select 1 from pg_temp.checkout_priced where quantity > stock_quantity) then
    raise exception 'insufficient_stock' using errcode = 'P0001',
      detail = (select jsonb_agg(jsonb_build_object('variant_id', variant_id, 'available', stock_quantity))::text
                from pg_temp.checkout_priced where quantity > stock_quantity);
  end if;

  select sum(unit_price_minor * quantity) into v_total from pg_temp.checkout_priced;

  if p_expected_total_minor is not null and p_expected_total_minor <> v_total then
    raise exception 'price_changed' using errcode = 'P0001',
      detail = jsonb_build_object(
        'total_minor', v_total,
        'prices', (select jsonb_agg(jsonb_build_object(
                     'variant_id', variant_id,
                     'unit_price_minor', unit_price_minor,
                     'original_unit_price_minor', original_unit_price_minor))
                   from pg_temp.checkout_priced)
      )::text;
  end if;

  insert into public.shop_order_counters as c (shop_id, last_number)
  values (v_shop.id, 1)
  on conflict (shop_id) do update set last_number = c.last_number + 1
  returning last_number into v_order_number;

  insert into public.orders (
    shop_id, order_number, customer_tg_id, customer_snapshot, contact_name, contact_phone, comment,
    fulfillment_method, delivery_address,
    status, currency, total_minor, idempotency_key, request_hash, stock_state, is_test, warehouse_id, warehouse_snapshot
  ) values (
    v_shop.id, v_order_number, p_customer_tg_id, coalesce(p_customer_snapshot, '{}'::jsonb), null, null,
    nullif(btrim(coalesce(p_comment, '')), ''),
    p_fulfillment_method, v_address,
    'new', v_shop.currency, v_total, p_idempotency_key, p_request_hash, 'deducted', false,
    v_wh.id, case when v_multi then jsonb_build_object('name', v_wh.name, 'address', v_wh.address) end
  )
  returning id into v_order_id;

  for v_row in select * from pg_temp.checkout_priced order by variant_id loop
    if v_multi then
      update public.variant_warehouse_stock
        set quantity = quantity - v_row.quantity
        where variant_id = v_row.variant_id and warehouse_id = v_wh.id and quantity >= v_row.quantity;
    else
      update public.product_variants
        set stock_quantity = stock_quantity - v_row.quantity
        where id = v_row.variant_id and stock_quantity >= v_row.quantity;
    end if;
    get diagnostics v_updated = row_count;
    if v_updated <> 1 then
      raise exception 'insufficient_stock' using errcode = 'P0001',
        detail = jsonb_build_array(jsonb_build_object('variant_id', v_row.variant_id, 'available', 0))::text;
    end if;
    if v_multi then
      perform private.sync_variant_total(v_row.variant_id);
    end if;

    insert into public.order_items (
      shop_id, order_id, product_id, variant_id, product_name, variant_label, flavor, color,
      unit_price_minor, original_unit_price_minor, quantity, line_total_minor
    ) values (
      v_shop.id, v_order_id, v_row.product_id, v_row.variant_id, v_row.product_name,
      concat_ws(' · ', v_row.flavor, v_row.color), v_row.flavor, v_row.color,
      v_row.unit_price_minor, v_row.original_unit_price_minor, v_row.quantity, v_row.unit_price_minor * v_row.quantity
    );

    insert into public.inventory_movements (shop_id, variant_id, order_id, delta, reason, operation_key, warehouse_id)
    values (v_shop.id, v_row.variant_id, v_order_id, -v_row.quantity, 'checkout',
            'checkout:' || v_order_id::text || ':' || v_row.variant_id::text, v_wh.id);
  end loop;

  return jsonb_build_object('replayed', false, 'order', public.order_to_json(v_order_id));
end;
$$;

revoke all on function public.create_order_v2(text, bigint, jsonb, jsonb, uuid, text, text, text, text, text, bigint, uuid)
  from public, anon, authenticated;
grant execute on function public.create_order_v2(text, bigint, jsonb, jsonb, uuid, text, text, text, text, text, bigint, uuid)
  to service_role;

-- ---------------------------------------------------------------------------
-- 5. The answer about an order: the warehouse, only when the order has one
-- ---------------------------------------------------------------------------

create or replace function public.order_to_json(p_order_id uuid)
returns jsonb
language sql
stable
set search_path = ''
as $$
  select jsonb_build_object(
    'id', o.id,
    'shop_id', o.shop_id,
    'order_number', o.order_number,
    'status', o.status,
    'currency', o.currency,
    'total_minor', o.total_minor,
    'contact_name', o.contact_name,
    'contact_phone', o.contact_phone,
    'comment', o.comment,
    'fulfillment_method', o.fulfillment_method,
    'delivery_address', o.delivery_address,
    'is_test', o.is_test,
    'created_at', o.created_at,
    'items', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', i.id,
        'product_id', i.product_id,
        'variant_id', i.variant_id,
        'product_name', i.product_name,
        'variant_label', i.variant_label,
        'flavor', i.flavor,
        'color', i.color,
        'unit_price_minor', i.unit_price_minor,
        'original_unit_price_minor', i.original_unit_price_minor,
        'quantity', i.quantity,
        'line_total_minor', i.line_total_minor
      ) order by i.created_at, i.id)
      from public.order_items i where i.order_id = o.id
    ), '[]'::jsonb)
  )
  || case when o.warehouse_id is not null then jsonb_build_object('warehouse_id', o.warehouse_id, 'warehouse', o.warehouse_snapshot) else '{}'::jsonb end
  from public.orders o
  where o.id = p_order_id;
$$;

-- ---------------------------------------------------------------------------
-- 6. Cancelling: the units go back to the warehouse of the order (see private.order_restore_warehouse)
-- ---------------------------------------------------------------------------

-- admin_set_order_status (20261014090200)
create or replace function public.admin_set_order_status(p_order_id uuid, p_status text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_order public.orders%rowtype;
  v_item record;
  v_inserted integer;
  v_target uuid;
begin
  select * into v_order from public.orders where id = p_order_id for update;
  if not found or not public.is_shop_member(v_order.shop_id) then
    raise exception 'order_not_found' using errcode = 'P0001';
  end if;

  if v_order.status = p_status then
    return public.order_to_json(v_order.id);
  end if;

  if not public.order_status_transition_allowed(v_order.status, p_status) then
    raise exception 'invalid_transition' using errcode = 'P0001',
      detail = jsonb_build_object('from', v_order.status, 'to', p_status)::text;
  end if;

  if p_status = 'cancelled' and v_order.stock_state = 'deducted' then
    -- Several warehouses (20261208090100): lock the variants of the order first (by id), THEN read where the units go back: a switch
    -- of the option holds every variant of the shop while it flips the flag. v_target is null while the option is off: the old path.
    perform 1 from public.product_variants v
      where v.id in (select i.variant_id from public.order_items i where i.order_id = v_order.id and i.variant_id is not null)
      order by v.id for update;
    v_target := private.order_restore_warehouse(v_order.shop_id, v_order.warehouse_id);
    for v_item in
      select i.id, i.variant_id, i.quantity
      from public.order_items i
      where i.order_id = v_order.id and i.variant_id is not null
      order by i.variant_id
    loop
      insert into public.inventory_movements (shop_id, variant_id, order_id, delta, reason, operation_key, actor_user_id, warehouse_id)
      values (v_order.shop_id, v_item.variant_id, v_order.id, v_item.quantity, 'cancel_restore',
              'cancel:' || v_order.id::text || ':' || v_item.id::text, (select auth.uid()), v_target)
      on conflict (shop_id, operation_key) do nothing;
      get diagnostics v_inserted = row_count;
      if v_inserted = 1 then
        if v_target is not null then
          insert into public.variant_warehouse_stock (variant_id, warehouse_id, shop_id, quantity)
          values (v_item.variant_id, v_target, v_order.shop_id, v_item.quantity)
          on conflict (variant_id, warehouse_id) do update set quantity = public.variant_warehouse_stock.quantity + excluded.quantity;
          perform private.sync_variant_total(v_item.variant_id);
        else
          update public.product_variants
            set stock_quantity = stock_quantity + v_item.quantity
            where id = v_item.variant_id;
        end if;
      end if;
    end loop;
    update public.orders set stock_state = 'restored' where id = v_order.id;
  end if;

  update public.orders set status = p_status where id = v_order.id;
  return public.order_to_json(v_order.id);
end;
$$;

-- private.cancel_open_test_orders (20261030090000)
create or replace function private.cancel_open_test_orders(p_shop_id uuid, p_actor uuid)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_order record;
  v_item record;
  v_inserted integer;
  v_count integer := 0;
  v_target uuid;
begin
  for v_order in
    select o.id, o.shop_id, o.stock_state, o.warehouse_id from public.orders o
    where o.shop_id = p_shop_id and o.is_test and o.status in ('new', 'confirmed', 'ready')
    order by o.id
    for update
  loop
    if v_order.stock_state = 'deducted' then
      -- Several warehouses (20261208090100): lock the variants of the order first (by id), THEN read where the units go back: a switch
      -- of the option holds every variant of the shop while it flips the flag. v_target is null while the option is off: the old path.
      perform 1 from public.product_variants v
        where v.id in (select i.variant_id from public.order_items i where i.order_id = v_order.id and i.variant_id is not null)
        order by v.id for update;
      v_target := private.order_restore_warehouse(v_order.shop_id, v_order.warehouse_id);
      for v_item in
        select i.id, i.variant_id, i.quantity from public.order_items i
        where i.order_id = v_order.id and i.variant_id is not null
        order by i.variant_id
      loop
        insert into public.inventory_movements (shop_id, variant_id, order_id, delta, reason, operation_key, actor_user_id, warehouse_id)
        values (p_shop_id, v_item.variant_id, v_order.id, v_item.quantity, 'cancel_restore',
                'cancel:' || v_order.id::text || ':' || v_item.id::text, p_actor, v_target)
        on conflict (shop_id, operation_key) do nothing;
        get diagnostics v_inserted = row_count;
        if v_inserted = 1 then
          if v_target is not null then
            insert into public.variant_warehouse_stock (variant_id, warehouse_id, shop_id, quantity)
            values (v_item.variant_id, v_target, p_shop_id, v_item.quantity)
            on conflict (variant_id, warehouse_id) do update set quantity = public.variant_warehouse_stock.quantity + excluded.quantity;
            perform private.sync_variant_total(v_item.variant_id);
          else
            update public.product_variants set stock_quantity = stock_quantity + v_item.quantity where id = v_item.variant_id;
          end if;
        end if;
      end loop;
    end if;
    update public.orders set status = 'cancelled', stock_state = 'restored' where id = v_order.id;
    v_count := v_count + 1;
  end loop;
  return v_count;
end;
$$;

-- ---------------------------------------------------------------------------
-- 7. A DEMO clone of a template with the option: its own warehouses and their stock
-- ---------------------------------------------------------------------------

-- platform_create_demo_shop (20261113090000)
create or replace function public.platform_create_demo_shop(p_actor uuid, p_template_id uuid, p_slug text, p_name text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_tpl public.shops%rowtype;
  v_id uuid := gen_random_uuid();
  v_slug text := lower(btrim(coalesce(p_slug, '')));
  v_name text := btrim(coalesce(p_name, ''));
  v_files jsonb;
begin
  perform private.assert_platform_admin(p_actor);
  if v_slug !~ '^[a-z0-9](?:[a-z0-9-]{1,38}[a-z0-9])$' then
    raise exception 'invalid_slug' using errcode = 'P0001';
  end if;
  if char_length(v_name) not between 1 and 80 then
    raise exception 'invalid_name' using errcode = 'P0001';
  end if;
  select * into v_tpl from public.shops where id = p_template_id and is_demo and status = 'active';
  if not found then
    raise exception 'template_not_found' using errcode = 'P0001';
  end if;
  if exists (select 1 from public.shops where slug = v_slug) then
    raise exception 'slug_taken' using errcode = 'P0001';
  end if;

  begin
    -- Created as preview: it becomes public (live) only after its media were copied (platform_publish_demo_shop).
    insert into public.shops (
      id, slug, name, description, logo_path, cover_path, theme_config, currency, status, mode, is_demo,
      age_restriction, info, settings, telegram, delivery_enabled, pickup_enabled, pickup_instructions, multi_warehouse
    ) values (
      v_id, v_slug, v_name, v_tpl.description,
      private.rebase_media_path(v_tpl.logo_path, v_tpl.id, v_id),
      private.rebase_media_path(v_tpl.cover_path, v_tpl.id, v_id),
      v_tpl.theme_config, v_tpl.currency, 'active', 'preview', true,
      v_tpl.age_restriction, v_tpl.info, v_tpl.settings, v_tpl.telegram,
      v_tpl.delivery_enabled, v_tpl.pickup_enabled, v_tpl.pickup_instructions, v_tpl.multi_warehouse
    );
  exception when unique_violation then
    raise exception 'slug_taken' using errcode = 'P0001';
  end;

  create temporary table if not exists pg_temp.demo_map (kind text not null, old_id uuid not null, new_id uuid not null, primary key (kind, old_id))
    on commit drop;
  truncate pg_temp.demo_map;

  insert into pg_temp.demo_map (kind, old_id, new_id)
  select 'category', c.id, gen_random_uuid() from public.categories c where c.shop_id = v_tpl.id and c.archived_at is null;
  insert into pg_temp.demo_map (kind, old_id, new_id)
  select 'product', p.id, gen_random_uuid()
  from public.products p
  join pg_temp.demo_map m on m.kind = 'category' and m.old_id = p.category_id
  where p.shop_id = v_tpl.id and p.archived_at is null;
  insert into pg_temp.demo_map (kind, old_id, new_id)
  select 'variant', v.id, gen_random_uuid()
  from public.product_variants v
  join pg_temp.demo_map m on m.kind = 'product' and m.old_id = v.product_id
  where v.shop_id = v_tpl.id;

  insert into public.categories (id, shop_id, name, slug, image_path, sort_order, is_active)
  select m.new_id, v_id, c.name, c.slug, private.rebase_media_path(c.image_path, v_tpl.id, v_id), c.sort_order, c.is_active
  from public.categories c join pg_temp.demo_map m on m.kind = 'category' and m.old_id = c.id;

  insert into public.products (id, shop_id, category_id, name, description, base_price_minor, discount_price_minor, is_published, is_featured, sort_order)
  select m.new_id, v_id, mc.new_id, p.name, p.description, p.base_price_minor, p.discount_price_minor, p.is_published, p.is_featured, p.sort_order
  from public.products p
  join pg_temp.demo_map m on m.kind = 'product' and m.old_id = p.id
  join pg_temp.demo_map mc on mc.kind = 'category' and mc.old_id = p.category_id;

  insert into public.product_variants (id, shop_id, product_id, flavor, color, sku, price_override_minor, stock_quantity, is_active, sort_order)
  select m.new_id, v_id, mp.new_id, v.flavor, v.color, v.sku, v.price_override_minor, v.stock_quantity, v.is_active, v.sort_order
  from public.product_variants v
  join pg_temp.demo_map m on m.kind = 'variant' and m.old_id = v.id
  join pg_temp.demo_map mp on mp.kind = 'product' and mp.old_id = v.product_id;

  -- Several warehouses (20261208090100): the clone has its OWN warehouses (new ids, same order and state) and the per-warehouse
  -- stock of the cloned variants; stock_quantity of a variant was copied above and is already the sum over the active ones.
  if v_tpl.multi_warehouse then
    insert into pg_temp.demo_map (kind, old_id, new_id)
    select 'warehouse', w.id, gen_random_uuid() from public.shop_warehouses w where w.shop_id = v_tpl.id;

    insert into public.shop_warehouses (id, shop_id, name, address, description, sort_order, is_active)
    select m.new_id, v_id, w.name, w.address, w.description, w.sort_order, w.is_active
    from public.shop_warehouses w
    join pg_temp.demo_map m on m.kind = 'warehouse' and m.old_id = w.id;

    insert into public.variant_warehouse_stock (variant_id, warehouse_id, shop_id, quantity)
    select mv.new_id, mw.new_id, v_id, s.quantity
    from public.variant_warehouse_stock s
    join pg_temp.demo_map mv on mv.kind = 'variant' and mv.old_id = s.variant_id
    join pg_temp.demo_map mw on mw.kind = 'warehouse' and mw.old_id = s.warehouse_id
    where s.shop_id = v_tpl.id;
  end if;

  insert into public.inventory_movements (shop_id, variant_id, delta, reason, operation_key, actor_user_id)
  select v_id, v.id, v.stock_quantity, 'seed', 'demo-clone:' || v.id::text, p_actor
  from public.product_variants v where v.shop_id = v_id and v.stock_quantity > 0;

  insert into public.product_images (shop_id, product_id, storage_path, sort_order, is_primary, alt_text)
  select v_id, m.new_id, private.rebase_media_path(i.storage_path, v_tpl.id, v_id), i.sort_order, i.is_primary, i.alt_text
  from public.product_images i
  join pg_temp.demo_map m on m.kind = 'product' and m.old_id = i.product_id
  where i.shop_id = v_tpl.id and private.rebase_media_path(i.storage_path, v_tpl.id, v_id) is not null;

  -- Every media object the clone references; the Edge Function copies them with the service role.
  select coalesce(jsonb_agg(distinct jsonb_build_object('from', f.path, 'to', private.rebase_media_path(f.path, v_tpl.id, v_id))), '[]'::jsonb)
    into v_files
  from (
    select v_tpl.logo_path as path
    union all select v_tpl.cover_path
    union all select c.image_path from public.categories c join pg_temp.demo_map m on m.kind = 'category' and m.old_id = c.id
    union all select i.storage_path from public.product_images i join pg_temp.demo_map m on m.kind = 'product' and m.old_id = i.product_id
  ) f
  where private.rebase_media_path(f.path, v_tpl.id, v_id) is not null;

  insert into private.shop_lifecycle_events (shop_id, action, actor, details)
  values (v_id, 'demo_created', p_actor, jsonb_build_object('template_id', v_tpl.id, 'template_slug', v_tpl.slug, 'files', jsonb_array_length(v_files)));

  return jsonb_build_object(
    'shop', jsonb_build_object('id', v_id, 'slug', v_slug, 'name', v_name, 'mode', 'preview', 'is_demo', true),
    'template', jsonb_build_object('id', v_tpl.id, 'slug', v_tpl.slug),
    'files', v_files
  );
end;
$$;
