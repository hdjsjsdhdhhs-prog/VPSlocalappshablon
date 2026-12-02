-- Personal marks of platform administrators on shops (agent-bridge goal 3).
--
-- A mark ("interested", "declined", "ready_to_ship") is the administrators' own bookkeeping: it is stored in schema
-- `private` (not exposed through the Data API, no grants for client roles, RLS on without policies), never in
-- `public.shops` or in any other table a shop member can read. It is written and read ONLY through service-role
-- functions that call private.assert_platform_admin (platform admin in an aal2 session):
--   * public.platform_set_shop_mark   sets, changes or clears (p_mark = null) the mark of one shop;
--   * public.platform_list_shops      returns it as `mark` (null = no mark).
-- One mark per shop, shared by all platform administrators. It affects nothing else: no trigger or dependency ties it
-- to the shop; deleting a shop (DEMO or live) removes it: explicitly in the first step of the deletion (section 4) and,
-- as the safety net, through the foreign key (on delete cascade). Clearing a mark deletes the row, so the table never
-- holds a "no mark" value.

-- ---------------------------------------------------------------------------
-- 1. Private table
-- ---------------------------------------------------------------------------

create table private.platform_shop_marks (
  shop_id uuid primary key references public.shops (id) on delete cascade,
  mark text not null check (mark in ('interested', 'declined', 'ready_to_ship')),
  set_by uuid references auth.users (id) on delete set null,
  updated_at timestamptz not null default now()
);

-- RLS without any policy: even a role that somehow got a table grant would see no row.
alter table private.platform_shop_marks enable row level security;
revoke all on private.platform_shop_marks from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- 2. Set / change / clear the mark of one shop
-- ---------------------------------------------------------------------------

-- forbidden / mfa_required: from private.assert_platform_admin (before anything about the shop is revealed).
-- invalid_mark: p_mark is neither null (clear) nor one of the three values. shop_not_found: no such shop.
create or replace function public.platform_set_shop_mark(p_actor uuid, p_shop_id uuid, p_mark text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform private.assert_platform_admin(p_actor);
  if p_mark is not null and p_mark not in ('interested', 'declined', 'ready_to_ship') then
    raise exception 'invalid_mark' using errcode = 'P0001';
  end if;
  -- Key-share lock: the shop cannot be deleted between this check and the insert below.
  perform 1 from public.shops s where s.id = p_shop_id for key share;
  if not found then
    raise exception 'shop_not_found' using errcode = 'P0001';
  end if;

  if p_mark is null then
    delete from private.platform_shop_marks where shop_id = p_shop_id;
  else
    insert into private.platform_shop_marks (shop_id, mark, set_by, updated_at)
    values (p_shop_id, p_mark, p_actor, now())
    on conflict (shop_id) do update
      set mark = excluded.mark, set_by = excluded.set_by, updated_at = excluded.updated_at;
  end if;
  return jsonb_build_object('shop_id', p_shop_id, 'mark', p_mark);
end;
$$;

-- ---------------------------------------------------------------------------
-- 3. platform_list_shops: unchanged from 20261102090200 except the `mark` key (null when the shop has no mark)
-- ---------------------------------------------------------------------------

create or replace function public.platform_list_shops(p_actor uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform private.assert_platform_admin(p_actor);
  return (
    select coalesce(jsonb_agg(jsonb_build_object(
      'id', s.id,
      'slug', s.slug,
      'name', s.name,
      'mode', s.mode,
      'status', s.status,
      'is_demo', s.is_demo,
      'logo_path', s.logo_path,
      'delivery_enabled', s.delivery_enabled,
      'pickup_enabled', s.pickup_enabled,
      'created_at', s.created_at,
      'published_at', s.published_at,
      'last_transfer_at', (select max(t.created_at) from private.shop_transfers t where t.shop_id = s.id),
      'last_handover_at', (select max(t.created_at) from private.shop_transfers t where t.shop_id = s.id and t.kind = 'handover'),
      'members', private.shop_members_json(s.id),
      'notifications', (
        select jsonb_build_object('enabled', n.enabled, 'status', n.status)
        from private.shop_notification_settings n where n.shop_id = s.id
      ),
      'pending_handover', private.pending_handover_json(s.id),
      'deletion', private.shop_deletion_json(s.id),
      'mark', (select m.mark from private.platform_shop_marks m where m.shop_id = s.id)
    ) order by s.created_at desc, s.slug), '[]'::jsonb)
    from public.shops s
  );
end;
$$;

-- ---------------------------------------------------------------------------
-- 4. Deleting a shop (DEMO or live) removes its mark
-- ---------------------------------------------------------------------------

-- Same as 20261113090000 plus ONE line: the mark is deleted with the rest of the shop's data. The foreign key cascade
-- alone is not enough here: step 1 of a deletion keeps the `shops` row (status 'deleting') until finalize and then
-- private.shop_leftover_rows refuses to go on while ANY table with a shop_id column still has a row for the shop
-- (deletion_verification_failed), so every private table of a shop must be purged in this step. The cascade stays as the
-- safety net (the row of the shop itself is deleted in finalize).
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
-- 5. EXECUTE: service_role only (Edge Function platform-admin)
-- ---------------------------------------------------------------------------

revoke all on function private.shop_delete_begin(uuid, public.shops, timestamptz) from public, anon, authenticated;
revoke all on function public.platform_set_shop_mark(uuid, uuid, text) from public, anon, authenticated;
revoke all on function public.platform_list_shops(uuid) from public, anon, authenticated;

grant execute on function public.platform_set_shop_mark(uuid, uuid, text) to service_role;
grant execute on function public.platform_list_shops(uuid) to service_role;
