-- Several warehouses per shop (agent-bridge goal UX-3), part 1: schema, administration functions, privileges, cleanup on
-- shop deletion. Design: agent-bridge/design/03-warehouses.md (sections 1-3). Orders and checkout are NOT touched here
-- (migration 2: create_order_v2, cancellation, order_to_json, DEMO clone).
--
-- Switched off = exactly as before: shops.multi_warehouse defaults to false, the two new tables stay empty and every
-- existing function behaves as it did. product_variants.stock_quantity stays the "total" (the sum over ACTIVE warehouses
-- while the option is on), so the generated stock_status, the storefront filter, admin_variant_stock, the hub summary and
-- the old reports keep working. While the option is on, variant_warehouse_stock.quantity is the source of truth and the
-- total is recomputed ONLY by the functions below, in the same transaction (private.sync_variant_total /
-- private.sync_shop_totals), never by a trigger, so the order of locks stays visible:
--   shops (only where the set of warehouses or the mode changes) -> product_variants by id -> variant_warehouse_stock.
-- The shop row is locked FOR NO KEY UPDATE, never FOR UPDATE: every insert of a row that references `shops` (an order, a
-- journal movement) takes FOR KEY SHARE on it while the writer already holds variant locks, and FOR UPDATE would conflict
-- with that and close a lock cycle (this function holds `shops` and waits for the variants). NO KEY UPDATE still
-- serializes the administration functions with each other and with every FOR UPDATE holder (ownership change, deletion).
--
-- Privileges: the tables are written ONLY through the RPCs below (no insert / update / delete grant to any client role).
-- Buyers read warehouses of a public shop with the option on and the status of a variant at an active warehouse, never the
-- number (no column grant on `quantity`); members of the shop read exact numbers through admin_variant_warehouse_stock.

select set_config('lock_timeout', '5s', true);

-- ---------------------------------------------------------------------------
-- 1. The switch (written only by admin_set_multi_warehouse; NOT in any `grant update (...)`)
-- ---------------------------------------------------------------------------

alter table public.shops add column multi_warehouse boolean not null default false;

comment on column public.shops.multi_warehouse is
  'Stock is kept per warehouse (variant_warehouse_stock). Written only by admin_set_multi_warehouse().';

-- ---------------------------------------------------------------------------
-- 2. Warehouses and per-warehouse stock
-- ---------------------------------------------------------------------------

create table public.shop_warehouses (
  id uuid primary key default gen_random_uuid(),
  shop_id uuid not null references public.shops (id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 1 and 60),
  address text check (address is null or char_length(address) <= 200),
  -- «Часы и как найти».
  description text check (description is null or char_length(description) <= 200),
  sort_order integer not null default 0,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (shop_id, id)
);
-- Two warehouses of a shop never look the same to a buyer (case and edge spaces ignored).
create unique index shop_warehouses_name_uidx on public.shop_warehouses (shop_id, lower(btrim(name)));
create index shop_warehouses_sort_idx on public.shop_warehouses (shop_id, sort_order);

create trigger shop_warehouses_updated_at before update on public.shop_warehouses
  for each row execute function public.set_updated_at();

-- Sparse: no row for (variant, warehouse) means 0. Composite foreign keys keep a row inside one shop, like product_variants.
create table public.variant_warehouse_stock (
  variant_id uuid not null,
  warehouse_id uuid not null,
  shop_id uuid not null,
  quantity integer not null default 0 check (quantity between 0 and 1000000),
  -- The same thresholds as product_variants.stock_status (20261102090100): 0 / 1-2 / >= 3.
  stock_status text generated always as (
    case
      when quantity <= 0 then 'out_of_stock'
      when quantity <= 2 then 'low_stock'
      else 'in_stock'
    end
  ) stored,
  updated_at timestamptz not null default now(),
  primary key (variant_id, warehouse_id),
  foreign key (shop_id, variant_id) references public.product_variants (shop_id, id) on delete cascade,
  foreign key (shop_id, warehouse_id) references public.shop_warehouses (shop_id, id) on delete cascade
);
create index variant_warehouse_stock_warehouse_idx on public.variant_warehouse_stock (shop_id, warehouse_id);

create trigger variant_warehouse_stock_updated_at before update on public.variant_warehouse_stock
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- 3. Journal: where a movement happened, and the new reasons
-- ---------------------------------------------------------------------------

-- on delete set null: the history of a movement outlives a deleted (empty) warehouse.
alter table public.inventory_movements
  add column warehouse_id uuid references public.shop_warehouses (id) on delete set null;
create index inventory_movements_warehouse_idx on public.inventory_movements (warehouse_id) where warehouse_id is not null;

alter table public.inventory_movements drop constraint inventory_movements_reason_check;
alter table public.inventory_movements add constraint inventory_movements_reason_check
  check (reason in ('checkout', 'cancel_restore', 'admin_set', 'seed',
                    'admin_add', 'transfer_out', 'transfer_in', 'warehouse_seed', 'warehouse_collapse'));

-- ---------------------------------------------------------------------------
-- 4. RLS and grants
-- ---------------------------------------------------------------------------

alter table public.shop_warehouses enable row level security;
alter table public.variant_warehouse_stock enable row level security;
revoke all on public.shop_warehouses from public, anon, authenticated;
revoke all on public.variant_warehouse_stock from public, anon, authenticated;
grant all on public.shop_warehouses to service_role;
grant all on public.variant_warehouse_stock to service_role;

-- Warehouses: ONE column list for both roles (a member and a signed-in buyer are the same PostgreSQL role, so the columns
-- cannot differ; the ROWS do, through the two policies below): buyers see the ACTIVE warehouses of a live shop whose option
-- is on, members also the disabled ones of their shop. `is_active` is in the list because the admin screen shows it and the
-- policies refer to it; the rows a buyer sees are active by definition. No timestamps are exposed.
grant select (id, shop_id, name, address, description, sort_order, is_active) on public.shop_warehouses to anon, authenticated;

create policy shop_warehouses_public_read on public.shop_warehouses
  for select to anon, authenticated
  using (
    is_active
    and exists (
      select 1 from public.shops s
      where s.id = shop_warehouses.shop_id and s.multi_warehouse and s.status = 'active' and s.mode = 'live'
    )
  );

create policy shop_warehouses_member_read on public.shop_warehouses
  for select to authenticated
  using (public.is_shop_member(shop_id));

-- Stock: the status only, never the number. A row is visible when its warehouse is visible (active, live shop, option on)
-- and its variant is publicly sold (active variant of a published product), like variants_public_read.
grant select (variant_id, warehouse_id, shop_id, stock_status) on public.variant_warehouse_stock to anon, authenticated;

create policy variant_warehouse_stock_public_read on public.variant_warehouse_stock
  for select to anon, authenticated
  using (
    exists (
      select 1 from public.shop_warehouses w
      where w.id = variant_warehouse_stock.warehouse_id and w.is_active
    )
    and exists (
      select 1 from public.product_variants v
      where v.id = variant_warehouse_stock.variant_id and v.is_active and public.product_is_public(v.product_id)
    )
  );

-- ---------------------------------------------------------------------------
-- 5. Private helpers
-- ---------------------------------------------------------------------------

-- Total of one variant = sum over its ACTIVE warehouses. The caller already holds the variant row lock.
create or replace function private.sync_variant_total(p_variant_id uuid)
returns void
language sql
volatile
security definer
set search_path = ''
as $$
  update public.product_variants v
     set stock_quantity = t.total
    from (
      select coalesce((
        select sum(s.quantity)::integer
        from public.variant_warehouse_stock s
        join public.shop_warehouses w on w.id = s.warehouse_id
        where s.variant_id = p_variant_id and w.is_active
      ), 0) as total
    ) t
   where v.id = p_variant_id and v.stock_quantity <> t.total;
$$;

-- Totals of every variant of a shop. Rows are locked in id order first (checkout locks variants in id order too).
create or replace function private.sync_shop_totals(p_shop_id uuid)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
begin
  perform 1 from public.product_variants where shop_id = p_shop_id order by id for update;
  with t as (
    select v.id,
           coalesce((
             select sum(s.quantity)::integer
             from public.variant_warehouse_stock s
             join public.shop_warehouses w on w.id = s.warehouse_id
             where s.variant_id = v.id and w.is_active
           ), 0) as total
    from public.product_variants v
    where v.shop_id = p_shop_id
  )
  update public.product_variants v
     set stock_quantity = t.total
    from t
   where v.id = t.id and v.stock_quantity <> t.total;
end;
$$;

-- Open orders (new / confirmed / ready, stock deducted) that were placed AT a warehouse of the shop. No order has a
-- warehouse yet, so this is 0; redefined in the migration that adds orders.warehouse_id (…_warehouses_orders.sql).
create or replace function private.shop_open_warehouse_orders(p_shop_id uuid)
returns integer
language sql
stable
security definer
set search_path = ''
as $$ select 0 $$;

-- Whether any order refers to the warehouse. Redefined together with the function above.
create or replace function private.warehouse_has_orders(p_warehouse_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$ select false $$;

revoke all on function private.sync_variant_total(uuid) from public, anon, authenticated;
revoke all on function private.sync_shop_totals(uuid) from public, anon, authenticated;
revoke all on function private.shop_open_warehouse_orders(uuid) from public, anon, authenticated;
revoke all on function private.warehouse_has_orders(uuid) from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- 6. Switching the option on and off
-- ---------------------------------------------------------------------------

-- On: «Основной склад» is created when the shop has no warehouse yet, and the whole stock of every variant is put on the
-- first ACTIVE warehouse (the total does not change). Off: refused while orders placed at a warehouse are open
-- (open_warehouse_orders, detail {"count": N}); otherwise totals are recomputed, ALL per-warehouse rows are deleted (the
-- distribution is not kept), warehouses stay (hidden). Repeating the current state is a no-op ("changed": false).
-- Journal: one warehouse_seed / warehouse_collapse movement per (variant, warehouse) row with a non-zero quantity.
create or replace function public.admin_set_multi_warehouse(p_shop_id uuid, p_enabled boolean)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_shop public.shops%rowtype;
  v_open integer;
  v_first uuid;
  v_var record;
  v_wh record;
  v_left integer;
  v_put integer;
begin
  if p_shop_id is null or not public.is_shop_member(p_shop_id) then
    raise exception 'shop_not_found' using errcode = 'P0001';
  end if;
  if p_enabled is null then
    raise exception 'invalid_argument' using errcode = 'P0001';
  end if;

  select * into v_shop from public.shops where id = p_shop_id for no key update;
  if not found or not public.is_shop_member(p_shop_id) then
    raise exception 'shop_not_found' using errcode = 'P0001';
  end if;

  if v_shop.multi_warehouse = p_enabled then
    return jsonb_build_object('shop_id', p_shop_id, 'multi_warehouse', p_enabled, 'changed', false);
  end if;

  if p_enabled then
    perform 1 from public.product_variants where shop_id = p_shop_id order by id for update;

    select w.id into v_first from public.shop_warehouses w
      where w.shop_id = p_shop_id and w.is_active order by w.sort_order, w.id limit 1;
    if v_first is null then
      select w.id into v_first from public.shop_warehouses w
        where w.shop_id = p_shop_id order by w.sort_order, w.id limit 1;
      if v_first is null then
        insert into public.shop_warehouses (shop_id, name, sort_order)
        values (p_shop_id, 'Основной склад', 0)
        returning id into v_first;
      else
        update public.shop_warehouses set is_active = true where id = v_first;
      end if;
    end if;

    -- First warehouse first; a total above the per-warehouse cap (only possible after a collapse of several warehouses)
    -- continues on the next active ones, so the total never changes.
    for v_var in
      select v.id, v.stock_quantity from public.product_variants v
      where v.shop_id = p_shop_id and v.stock_quantity > 0 order by v.id
    loop
      v_left := v_var.stock_quantity;
      for v_wh in
        select w.id from public.shop_warehouses w where w.shop_id = p_shop_id and w.is_active order by w.sort_order, w.id
      loop
        exit when v_left <= 0;
        v_put := least(v_left, 1000000);
        insert into public.variant_warehouse_stock (variant_id, warehouse_id, shop_id, quantity)
        values (v_var.id, v_wh.id, p_shop_id, v_put)
        on conflict (variant_id, warehouse_id) do update set quantity = excluded.quantity;
        insert into public.inventory_movements (shop_id, variant_id, delta, reason, operation_key, actor_user_id, warehouse_id)
        values (p_shop_id, v_var.id, v_put, 'warehouse_seed',
                'wh-on:' || p_shop_id::text || ':' || v_var.id::text || ':' || gen_random_uuid()::text,
                (select auth.uid()), v_wh.id);
        v_left := v_left - v_put;
      end loop;
      if v_left > 0 then
        raise exception 'invalid_quantity' using errcode = 'P0001', detail = v_var.id::text;
      end if;
    end loop;

    update public.shops set multi_warehouse = true where id = p_shop_id;
  else
    v_open := private.shop_open_warehouse_orders(p_shop_id);
    if v_open > 0 then
      raise exception 'open_warehouse_orders' using errcode = 'P0001',
        detail = jsonb_build_object('count', v_open)::text;
    end if;

    perform 1 from public.product_variants where shop_id = p_shop_id order by id for update;
    perform private.sync_shop_totals(p_shop_id);

    insert into public.inventory_movements (shop_id, variant_id, delta, reason, operation_key, actor_user_id, warehouse_id)
    select s.shop_id, s.variant_id, -s.quantity, 'warehouse_collapse',
           'wh-off:' || s.shop_id::text || ':' || s.variant_id::text || ':' || gen_random_uuid()::text,
           (select auth.uid()), s.warehouse_id
    from public.variant_warehouse_stock s
    where s.shop_id = p_shop_id and s.quantity > 0;

    delete from public.variant_warehouse_stock where shop_id = p_shop_id;
    update public.shops set multi_warehouse = false where id = p_shop_id;
  end if;

  return jsonb_build_object('shop_id', p_shop_id, 'multi_warehouse', p_enabled, 'changed', true);
end;
$$;

-- ---------------------------------------------------------------------------
-- 7. Warehouses: create / change, switch on and off, delete, reorder
-- ---------------------------------------------------------------------------

-- p_warehouse_id null = create (sort_order = max + 1), otherwise change. Text is trimmed, empty address / hours become null.
-- At most 5 warehouses per shop, disabled ones included.
create or replace function public.admin_upsert_warehouse(
  p_shop_id uuid, p_warehouse_id uuid, p_name text, p_address text, p_description text
)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_shop public.shops%rowtype;
  v_name text := btrim(coalesce(p_name, ''));
  v_address text := nullif(btrim(coalesce(p_address, '')), '');
  v_description text := nullif(btrim(coalesce(p_description, '')), '');
  v_row public.shop_warehouses%rowtype;
begin
  if p_shop_id is null or not public.is_shop_member(p_shop_id) then
    raise exception 'shop_not_found' using errcode = 'P0001';
  end if;

  select * into v_shop from public.shops where id = p_shop_id for no key update;
  if not found or not public.is_shop_member(p_shop_id) then
    raise exception 'shop_not_found' using errcode = 'P0001';
  end if;
  if not v_shop.multi_warehouse then
    raise exception 'multi_warehouse_disabled' using errcode = 'P0001';
  end if;

  if char_length(v_name) < 1 or char_length(v_name) > 60 then
    raise exception 'invalid_name' using errcode = 'P0001';
  end if;
  if char_length(coalesce(v_address, '')) > 200 then
    raise exception 'invalid_address' using errcode = 'P0001';
  end if;
  if char_length(coalesce(v_description, '')) > 200 then
    raise exception 'invalid_description' using errcode = 'P0001';
  end if;

  if p_warehouse_id is null then
    if (select count(*) from public.shop_warehouses w where w.shop_id = p_shop_id) >= 5 then
      raise exception 'warehouse_limit' using errcode = 'P0001', detail = jsonb_build_object('max', 5)::text;
    end if;
    if exists (select 1 from public.shop_warehouses w where w.shop_id = p_shop_id and lower(btrim(w.name)) = lower(v_name)) then
      raise exception 'warehouse_name_taken' using errcode = 'P0001';
    end if;
    insert into public.shop_warehouses (shop_id, name, address, description, sort_order)
    values (p_shop_id, v_name, v_address, v_description,
            coalesce((select max(w.sort_order) from public.shop_warehouses w where w.shop_id = p_shop_id), -1) + 1)
    returning * into v_row;
  else
    select * into v_row from public.shop_warehouses w where w.id = p_warehouse_id and w.shop_id = p_shop_id for no key update;
    if not found then
      raise exception 'warehouse_not_found' using errcode = 'P0001';
    end if;
    if exists (
      select 1 from public.shop_warehouses w
      where w.shop_id = p_shop_id and w.id <> p_warehouse_id and lower(btrim(w.name)) = lower(v_name)
    ) then
      raise exception 'warehouse_name_taken' using errcode = 'P0001';
    end if;
    update public.shop_warehouses
       set name = v_name, address = v_address, description = v_description
     where id = p_warehouse_id
    returning * into v_row;
  end if;

  return jsonb_build_object(
    'id', v_row.id, 'shop_id', v_row.shop_id, 'name', v_row.name, 'address', v_row.address,
    'description', v_row.description, 'sort_order', v_row.sort_order, 'is_active', v_row.is_active
  );
end;
$$;

-- A disabled warehouse keeps its stock but stops being sold: totals are recomputed. The last active warehouse cannot be disabled.
create or replace function public.admin_set_warehouse_active(p_warehouse_id uuid, p_active boolean)
returns jsonb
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
  if p_active is null then
    raise exception 'invalid_argument' using errcode = 'P0001';
  end if;

  select * into v_shop from public.shops where id = v_shop_id for no key update;
  -- NO KEY UPDATE, not UPDATE: a concurrent stock write (admin_set_variant_warehouse_stock, ...) holds a variant lock and
  -- takes FOR KEY SHARE on this row through the foreign key; FOR UPDATE would conflict with it while this function waits
  -- for the variant locks in sync_shop_totals below (a lock-order cycle).
  select * into v_row from public.shop_warehouses w where w.id = p_warehouse_id for no key update;
  if not found or not public.is_shop_member(v_shop_id) then
    raise exception 'warehouse_not_found' using errcode = 'P0001';
  end if;
  if not v_shop.multi_warehouse then
    raise exception 'multi_warehouse_disabled' using errcode = 'P0001';
  end if;

  if v_row.is_active <> p_active then
    if not p_active and not exists (
      select 1 from public.shop_warehouses w where w.shop_id = v_shop_id and w.is_active and w.id <> p_warehouse_id
    ) then
      raise exception 'last_active_warehouse' using errcode = 'P0001';
    end if;
    update public.shop_warehouses set is_active = p_active where id = p_warehouse_id;
    perform private.sync_shop_totals(v_shop_id);
  end if;

  return jsonb_build_object('id', p_warehouse_id, 'is_active', p_active);
end;
$$;

-- Only an empty warehouse without orders can be deleted (disable it otherwise); while the option is on the last active
-- warehouse stays.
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

-- The array must be a permutation of ALL warehouses of the shop; sort_order becomes the index.
create or replace function public.admin_reorder_warehouses(p_shop_id uuid, p_warehouse_ids uuid[])
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_total integer;
begin
  if p_shop_id is null or not public.is_shop_member(p_shop_id) then
    raise exception 'shop_not_found' using errcode = 'P0001';
  end if;
  perform 1 from public.shops where id = p_shop_id for no key update;
  if not found or not public.is_shop_member(p_shop_id) then
    raise exception 'shop_not_found' using errcode = 'P0001';
  end if;

  select count(*) into v_total from public.shop_warehouses w where w.shop_id = p_shop_id;
  if p_warehouse_ids is null
     or coalesce(cardinality(p_warehouse_ids), 0) <> v_total
     or exists (select 1 from unnest(p_warehouse_ids) as x(id) where x.id is null)
     or (select count(distinct x.id) from unnest(p_warehouse_ids) as x(id)) <> v_total
     or exists (
       select 1 from unnest(p_warehouse_ids) as x(id)
       where not exists (select 1 from public.shop_warehouses w where w.id = x.id and w.shop_id = p_shop_id)
     ) then
    raise exception 'invalid_order' using errcode = 'P0001';
  end if;

  update public.shop_warehouses w
     set sort_order = o.pos - 1
    from unnest(p_warehouse_ids) with ordinality as o(id, pos)
   where w.id = o.id and w.shop_id = p_shop_id and w.sort_order <> o.pos - 1;
end;
$$;

-- ---------------------------------------------------------------------------
-- 8. Stock per warehouse: set (batch), add, transfer, read
-- ---------------------------------------------------------------------------

-- {"<warehouse_id>": quantity, ...}: all keys are validated first (warehouses of this shop, integers 0..1 000 000), then
-- applied together; keys that are absent are not touched. Journal: admin_set with the warehouse.
create or replace function public.admin_set_variant_warehouse_stock(p_variant_id uuid, p_quantities jsonb)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_shop_id uuid;
  v_variant public.product_variants%rowtype;
  v_pair record;
  v_wh uuid;
  v_new numeric;
  v_old integer;
begin
  select v.shop_id into v_shop_id from public.product_variants v where v.id = p_variant_id;
  if not found or not public.is_shop_member(v_shop_id) then
    raise exception 'variant_not_found' using errcode = 'P0001';
  end if;
  select * into v_variant from public.product_variants v where v.id = p_variant_id for update;
  if not found or not public.is_shop_member(v_variant.shop_id) then
    raise exception 'variant_not_found' using errcode = 'P0001';
  end if;
  if not exists (select 1 from public.shops s where s.id = v_variant.shop_id and s.multi_warehouse) then
    raise exception 'multi_warehouse_disabled' using errcode = 'P0001';
  end if;
  if p_quantities is null or jsonb_typeof(p_quantities) <> 'object' or p_quantities = '{}'::jsonb then
    raise exception 'invalid_quantity' using errcode = 'P0001';
  end if;

  for v_pair in select e.key, e.value from jsonb_each(p_quantities) e order by e.key loop
    begin
      v_wh := v_pair.key::uuid;
    exception when invalid_text_representation then
      raise exception 'warehouse_not_found' using errcode = 'P0001';
    end;
    if not exists (select 1 from public.shop_warehouses w where w.id = v_wh and w.shop_id = v_variant.shop_id) then
      raise exception 'warehouse_not_found' using errcode = 'P0001';
    end if;
    if jsonb_typeof(v_pair.value) <> 'number' then
      raise exception 'invalid_quantity' using errcode = 'P0001';
    end if;
    v_new := (v_pair.value #>> '{}')::numeric;
    if v_new <> trunc(v_new) or v_new < 0 or v_new > 1000000 then
      raise exception 'invalid_quantity' using errcode = 'P0001';
    end if;
  end loop;

  for v_pair in select e.key, e.value from jsonb_each(p_quantities) e order by e.key loop
    v_wh := v_pair.key::uuid;
    v_new := (v_pair.value #>> '{}')::numeric;
    select s.quantity into v_old from public.variant_warehouse_stock s where s.variant_id = p_variant_id and s.warehouse_id = v_wh;
    v_old := coalesce(v_old, 0);
    insert into public.variant_warehouse_stock (variant_id, warehouse_id, shop_id, quantity)
    values (p_variant_id, v_wh, v_variant.shop_id, v_new::integer)
    on conflict (variant_id, warehouse_id) do update set quantity = excluded.quantity;
    if v_new::integer <> v_old then
      insert into public.inventory_movements (shop_id, variant_id, delta, reason, operation_key, actor_user_id, warehouse_id)
      values (v_variant.shop_id, p_variant_id, v_new::integer - v_old, 'admin_set',
              'admin:' || gen_random_uuid()::text, (select auth.uid()), v_wh);
    end if;
  end loop;

  perform private.sync_variant_total(p_variant_id);

  return jsonb_build_object(
    'id', p_variant_id,
    'stock_quantity', (select v.stock_quantity from public.product_variants v where v.id = p_variant_id),
    'quantities', (
      select coalesce(jsonb_object_agg(s.warehouse_id::text, s.quantity), '{}'::jsonb)
      from public.variant_warehouse_stock s where s.variant_id = p_variant_id
    )
  );
end;
$$;

-- Adds 1..1 000 000 to one warehouse; the result must stay within 1 000 000. Journal: admin_add.
create or replace function public.admin_add_variant_warehouse_stock(p_variant_id uuid, p_warehouse_id uuid, p_delta integer)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_shop_id uuid;
  v_variant public.product_variants%rowtype;
  v_old integer;
  v_new bigint;
begin
  select v.shop_id into v_shop_id from public.product_variants v where v.id = p_variant_id;
  if not found or not public.is_shop_member(v_shop_id) then
    raise exception 'variant_not_found' using errcode = 'P0001';
  end if;
  select * into v_variant from public.product_variants v where v.id = p_variant_id for update;
  if not found or not public.is_shop_member(v_variant.shop_id) then
    raise exception 'variant_not_found' using errcode = 'P0001';
  end if;
  if not exists (select 1 from public.shops s where s.id = v_variant.shop_id and s.multi_warehouse) then
    raise exception 'multi_warehouse_disabled' using errcode = 'P0001';
  end if;
  if p_warehouse_id is null
     or not exists (select 1 from public.shop_warehouses w where w.id = p_warehouse_id and w.shop_id = v_variant.shop_id) then
    raise exception 'warehouse_not_found' using errcode = 'P0001';
  end if;
  if p_delta is null or p_delta < 1 or p_delta > 1000000 then
    raise exception 'invalid_quantity' using errcode = 'P0001';
  end if;

  select s.quantity into v_old from public.variant_warehouse_stock s where s.variant_id = p_variant_id and s.warehouse_id = p_warehouse_id for update;
  v_old := coalesce(v_old, 0);
  v_new := v_old::bigint + p_delta;
  if v_new > 1000000 then
    raise exception 'invalid_quantity' using errcode = 'P0001';
  end if;

  insert into public.variant_warehouse_stock (variant_id, warehouse_id, shop_id, quantity)
  values (p_variant_id, p_warehouse_id, v_variant.shop_id, v_new::integer)
  on conflict (variant_id, warehouse_id) do update set quantity = excluded.quantity;
  insert into public.inventory_movements (shop_id, variant_id, delta, reason, operation_key, actor_user_id, warehouse_id)
  values (v_variant.shop_id, p_variant_id, p_delta, 'admin_add', 'admin:' || gen_random_uuid()::text, (select auth.uid()), p_warehouse_id);

  perform private.sync_variant_total(p_variant_id);

  return jsonb_build_object(
    'id', p_variant_id,
    'warehouse_id', p_warehouse_id,
    'quantity', v_new::integer,
    'stock_quantity', (select v.stock_quantity from public.product_variants v where v.id = p_variant_id)
  );
end;
$$;

-- Moves 1..source stock between two warehouses of the variant's shop (also from / to a disabled one). Two movements,
-- transfer_out and transfer_in, share the prefix of their operation_key. The total changes only when exactly one of the two
-- warehouses is disabled (stock becomes sellable or stops being sellable).
create or replace function public.admin_transfer_variant_stock(p_variant_id uuid, p_from uuid, p_to uuid, p_quantity integer)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_shop_id uuid;
  v_variant public.product_variants%rowtype;
  v_available integer;
  v_target integer;
  v_key text := 'transfer:' || gen_random_uuid()::text;
begin
  select v.shop_id into v_shop_id from public.product_variants v where v.id = p_variant_id;
  if not found or not public.is_shop_member(v_shop_id) then
    raise exception 'variant_not_found' using errcode = 'P0001';
  end if;
  select * into v_variant from public.product_variants v where v.id = p_variant_id for update;
  if not found or not public.is_shop_member(v_variant.shop_id) then
    raise exception 'variant_not_found' using errcode = 'P0001';
  end if;
  if not exists (select 1 from public.shops s where s.id = v_variant.shop_id and s.multi_warehouse) then
    raise exception 'multi_warehouse_disabled' using errcode = 'P0001';
  end if;
  if p_from is null or p_to is null or p_from = p_to or p_quantity is null or p_quantity < 1 then
    raise exception 'invalid_transfer' using errcode = 'P0001';
  end if;
  if (select count(*) from public.shop_warehouses w where w.id in (p_from, p_to) and w.shop_id = v_variant.shop_id) <> 2 then
    raise exception 'warehouse_not_found' using errcode = 'P0001';
  end if;

  -- Both rows in warehouse_id order (the variant row lock already serializes every writer of this variant's stock).
  perform 1 from public.variant_warehouse_stock s
    where s.variant_id = p_variant_id and s.warehouse_id in (p_from, p_to) order by s.warehouse_id for update;
  select s.quantity into v_available from public.variant_warehouse_stock s where s.variant_id = p_variant_id and s.warehouse_id = p_from;
  v_available := coalesce(v_available, 0);
  if p_quantity > v_available then
    raise exception 'insufficient_stock' using errcode = 'P0001', detail = jsonb_build_object('available', v_available)::text;
  end if;
  select s.quantity into v_target from public.variant_warehouse_stock s where s.variant_id = p_variant_id and s.warehouse_id = p_to;
  if coalesce(v_target, 0) + p_quantity > 1000000 then
    raise exception 'invalid_quantity' using errcode = 'P0001';
  end if;

  update public.variant_warehouse_stock set quantity = quantity - p_quantity
    where variant_id = p_variant_id and warehouse_id = p_from;
  insert into public.variant_warehouse_stock (variant_id, warehouse_id, shop_id, quantity)
  values (p_variant_id, p_to, v_variant.shop_id, p_quantity)
  on conflict (variant_id, warehouse_id) do update set quantity = public.variant_warehouse_stock.quantity + excluded.quantity;

  insert into public.inventory_movements (shop_id, variant_id, delta, reason, operation_key, actor_user_id, warehouse_id)
  values (v_variant.shop_id, p_variant_id, -p_quantity, 'transfer_out', v_key || ':out', (select auth.uid()), p_from),
         (v_variant.shop_id, p_variant_id, p_quantity, 'transfer_in', v_key || ':in', (select auth.uid()), p_to);

  perform private.sync_variant_total(p_variant_id);

  return jsonb_build_object(
    'id', p_variant_id,
    'from', jsonb_build_object('warehouse_id', p_from, 'quantity', v_available - p_quantity),
    'to', jsonb_build_object('warehouse_id', p_to, 'quantity', coalesce(v_target, 0) + p_quantity),
    'stock_quantity', (select v.stock_quantity from public.product_variants v where v.id = p_variant_id)
  );
end;
$$;

-- Exact numbers for the shop's own admins (rows only; no row = 0), like admin_variant_stock.
create or replace function public.admin_variant_warehouse_stock(p_shop_id uuid)
returns table (variant_id uuid, warehouse_id uuid, quantity integer)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if p_shop_id is null or not public.is_shop_member(p_shop_id) then
    raise exception 'shop_not_found' using errcode = 'P0001';
  end if;
  return query
    select s.variant_id, s.warehouse_id, s.quantity
    from public.variant_warehouse_stock s
    where s.shop_id = p_shop_id
    order by s.variant_id, s.warehouse_id;
end;
$$;

-- ---------------------------------------------------------------------------
-- 9. admin_set_variant_stock (20261014090200): the same function plus ONE branch. With the option on the old single number
-- would diverge from the warehouses, so it refuses (use_warehouses). The branch stands after the membership check
-- (a stranger learns nothing) and after the row lock (the flag is read when no switch can run in between).
-- ---------------------------------------------------------------------------

create or replace function public.admin_set_variant_stock(p_variant_id uuid, p_quantity integer)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_variant public.product_variants%rowtype;
begin
  if p_quantity is null or p_quantity < 0 or p_quantity > 1000000 then
    raise exception 'invalid_quantity' using errcode = 'P0001';
  end if;

  select * into v_variant from public.product_variants where id = p_variant_id for update;
  if not found or not public.is_shop_member(v_variant.shop_id) then
    raise exception 'variant_not_found' using errcode = 'P0001';
  end if;

  if exists (select 1 from public.shops s where s.id = v_variant.shop_id and s.multi_warehouse) then
    raise exception 'use_warehouses' using errcode = 'P0001';
  end if;

  if v_variant.stock_quantity <> p_quantity then
    update public.product_variants set stock_quantity = p_quantity where id = v_variant.id;
    insert into public.inventory_movements (shop_id, variant_id, delta, reason, operation_key, actor_user_id)
    values (v_variant.shop_id, v_variant.id, p_quantity - v_variant.stock_quantity, 'admin_set',
            'admin:' || gen_random_uuid()::text, (select auth.uid()));
  end if;

  return jsonb_build_object('id', v_variant.id, 'stock_quantity', p_quantity);
end;
$$;

-- ---------------------------------------------------------------------------
-- 10. Deleting a shop (DEMO or live) removes its warehouses and their stock
-- ---------------------------------------------------------------------------

-- Same as 20261202090000 plus TWO lines: the per-warehouse stock and the warehouses are deleted with the rest of the shop's
-- data, after the orders and the journal and before the variants. The foreign key cascade alone is not enough here: step 1 of
-- a deletion keeps the `shops` row (status 'deleting') until finalize and then private.shop_leftover_rows refuses to go on
-- while ANY table with a shop_id column still has a row for the shop (deletion_verification_failed).
create or replace function private.shop_delete_begin(p_actor uuid, p_shop public.shops, p_step_up_at timestamptz)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_left jsonb;
begin
  -- A hand-over request inside Supabase Auth right now: let it finish (or expire) first.
  perform private.assert_no_live_handover_reservation(p_shop.id);

  insert into private.shop_deletions (shop_id, slug, requested_by, was_demo, step_up_at)
  values (p_shop.id, p_shop.slug, p_actor, p_shop.is_demo, p_step_up_at);

  perform private.purge_shop_notifications(p_shop.id);
  perform private.purge_shop_bot(p_shop.id);

  -- Orders first: their items keep RESTRICT references to products / variants (20261026100000).
  delete from public.orders where shop_id = p_shop.id;
  delete from public.inventory_movements where shop_id = p_shop.id;
  delete from public.variant_warehouse_stock where shop_id = p_shop.id;
  delete from public.shop_warehouses where shop_id = p_shop.id;
  delete from public.product_images where shop_id = p_shop.id;
  delete from public.product_variants where shop_id = p_shop.id;
  delete from public.products where shop_id = p_shop.id;
  delete from public.categories where shop_id = p_shop.id;
  delete from public.shop_order_counters where shop_id = p_shop.id;
  delete from public.shop_memberships where shop_id = p_shop.id;
  delete from private.shop_pending_handovers where shop_id = p_shop.id;
  delete from private.shop_handover_reservations where shop_id = p_shop.id;
  delete from private.handover_invitation_sends where shop_id = p_shop.id;
  delete from private.checkout_limits where shop_id = p_shop.id;
  delete from private.checkout_stock_refusals where shop_id = p_shop.id;
  delete from private.shop_transfers where shop_id = p_shop.id;
  delete from private.shop_lifecycle_events where shop_id = p_shop.id;
  delete from private.shop_delete_challenges where shop_id = p_shop.id;
  delete from private.platform_shop_marks where shop_id = p_shop.id;

  update public.shops
    set status = 'deleting', mode = 'preview', logo_path = null, cover_path = null, published_at = null
    where id = p_shop.id;

  v_left := private.shop_leftover_rows(p_shop.id);
  if v_left <> '{}'::jsonb then
    raise exception 'deletion_verification_failed' using errcode = 'P0001', detail = v_left::text;
  end if;

  return jsonb_build_object(
    'status', 'pending',
    'shop', jsonb_build_object('id', p_shop.id, 'slug', p_shop.slug, 'name', p_shop.name),
    'deletion', private.shop_deletion_json(p_shop.id)
  );
end;
$$;

-- ---------------------------------------------------------------------------
-- 11. EXECUTE: members through PostgREST (membership is checked inside) and the service role; nothing for anon
-- ---------------------------------------------------------------------------

revoke all on function private.shop_delete_begin(uuid, public.shops, timestamptz) from public, anon, authenticated;
revoke all on function public.admin_set_multi_warehouse(uuid, boolean) from public, anon, authenticated;
revoke all on function public.admin_upsert_warehouse(uuid, uuid, text, text, text) from public, anon, authenticated;
revoke all on function public.admin_set_warehouse_active(uuid, boolean) from public, anon, authenticated;
revoke all on function public.admin_delete_warehouse(uuid) from public, anon, authenticated;
revoke all on function public.admin_reorder_warehouses(uuid, uuid[]) from public, anon, authenticated;
revoke all on function public.admin_set_variant_warehouse_stock(uuid, jsonb) from public, anon, authenticated;
revoke all on function public.admin_add_variant_warehouse_stock(uuid, uuid, integer) from public, anon, authenticated;
revoke all on function public.admin_transfer_variant_stock(uuid, uuid, uuid, integer) from public, anon, authenticated;
revoke all on function public.admin_variant_warehouse_stock(uuid) from public, anon, authenticated;
revoke all on function public.admin_set_variant_stock(uuid, integer) from public, anon, authenticated;

grant execute on function public.admin_set_multi_warehouse(uuid, boolean) to authenticated, service_role;
grant execute on function public.admin_upsert_warehouse(uuid, uuid, text, text, text) to authenticated, service_role;
grant execute on function public.admin_set_warehouse_active(uuid, boolean) to authenticated, service_role;
grant execute on function public.admin_delete_warehouse(uuid) to authenticated, service_role;
grant execute on function public.admin_reorder_warehouses(uuid, uuid[]) to authenticated, service_role;
grant execute on function public.admin_set_variant_warehouse_stock(uuid, jsonb) to authenticated, service_role;
grant execute on function public.admin_add_variant_warehouse_stock(uuid, uuid, integer) to authenticated, service_role;
grant execute on function public.admin_transfer_variant_stock(uuid, uuid, uuid, integer) to authenticated, service_role;
grant execute on function public.admin_variant_warehouse_stock(uuid) to authenticated, service_role;
grant execute on function public.admin_set_variant_stock(uuid, integer) to authenticated, service_role;
