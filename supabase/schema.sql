-- Auth contract for the admin/staff portal:
-- Supabase Auth owns passwords and email confirmation. The app checks password
-- confirmation before sign-up; neither password field belongs in this table.
-- Password changes use Supabase Auth. Staff self-register, while the verified
-- server-side admin account-management flow creates admin accounts.
-- Deleting an Auth user cascades to its profile.
-- The login-page background is a static file in public/images, not database data.
create table if not exists public.contact_messages (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(trim(name)) between 2 and 100),
  email text not null check (length(trim(email)) between 3 and 254),
  message text not null check (length(trim(message)) between 10 and 5000),
  created_at timestamptz not null default now(),
  read_at timestamptz
);

alter table public.contact_messages enable row level security;

create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  display_name text,
  role text not null default 'staff' check (role in ('admin', 'staff')),
  created_at timestamptz not null default now()
);

comment on table public.profiles is
  'Public profile for an authenticated portal user; passwords remain in Supabase Auth.';
comment on column public.profiles.id is
  'Auth user ID. Deleting the Auth user cascades to this profile.';
comment on column public.profiles.display_name is
  'Display name captured during email or Google sign-up.';
comment on column public.profiles.role is
  'Portal role. Public registrations are staff; only the verified server-side admin account-management API assigns admin.';

alter table public.profiles enable row level security;

grant select on public.profiles to authenticated;

drop policy if exists "Users can read their own profile" on public.profiles;
create policy "Users can read their own profile"
  on public.profiles
  for select
  to authenticated
  using ((select auth.uid()) = id);

create or replace function public.get_admin_login_audit()
returns table (
  event_id uuid,
  occurred_at timestamptz,
  account_email text,
  user_id text,
  result text
)
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not exists (
    select 1
    from public.profiles
    where id = (select auth.uid())
      and role = 'admin'
  ) then
    raise exception 'Administrator access is required to view login audit records.'
      using errcode = '42501';
  end if;

  return query
  select
    audit.id,
    audit.created_at,
    coalesce(
      nullif(audit.payload ->> 'actor_username', ''),
      nullif(audit.payload ->> 'email', '')
    ),
    coalesce(
      nullif(audit.payload ->> 'actor_id', ''),
      nullif(audit.payload ->> 'user_id', '')
    ),
    case
      when lower(coalesce(
        audit.payload ->> 'result',
        audit.payload ->> 'status',
        audit.payload ->> 'outcome',
        ''
      )) in ('failed', 'failure', 'error')
        or nullif(audit.payload ->> 'error', '') is not null
        then 'Failed'
      when lower(coalesce(
        audit.payload ->> 'result',
        audit.payload ->> 'status',
        audit.payload ->> 'outcome',
        ''
      )) in ('success', 'succeeded', 'successful')
        or audit.payload ->> 'success' = 'true'
        then 'Succeeded'
      else 'Attempt'
    end
  from auth.audit_log_entries as audit
  where audit.payload ->> 'action' = 'login'
  order by audit.created_at desc
  limit 200;
end;
$$;

revoke all on function public.get_admin_login_audit() from public, anon;
grant execute on function public.get_admin_login_audit() to authenticated;
comment on function public.get_admin_login_audit() is
  'Returns recent Supabase Auth login events only to callers with the admin profile role.';

create or replace function public.create_profile_for_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id, display_name, role)
  values (
    new.id,
    coalesce(
      nullif(trim(new.raw_user_meta_data ->> 'display_name'), ''),
      nullif(trim(new.raw_user_meta_data ->> 'full_name'), ''),
      nullif(trim(new.raw_user_meta_data ->> 'name'), '')
    ),
    'staff'
  )
  on conflict (id) do nothing;

  return new;
end;
$$;
comment on function public.create_profile_for_new_user() is
  'Creates a staff profile for each new Supabase Auth user; admin role is assigned only by the protected admin account-management API.';

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute procedure public.create_profile_for_new_user();

create table if not exists public.categories (
  id uuid primary key default gen_random_uuid(),
  name text not null unique check (length(trim(name)) > 0),
  created_at timestamptz not null default now()
);

insert into public.categories (name)
values
  ('Drugs'),
  ('Provisions'),
  ('Body care'),
  ('Drinks'),
  ('Food Items'),
  ('Stationaries'),
  ('Kitchen Utensils'),
  ('Clothings'),
  ('House hold items'),
  ('Electricals')
on conflict (name) do nothing;

create table if not exists public.products (
  id uuid primary key default gen_random_uuid(),
  category_id uuid references public.categories (id) on delete set null,
  sku text unique,
  barcode text unique,
  name text not null check (length(trim(name)) > 0),
  description text,
  unit text not null default 'each' check (length(trim(unit)) > 0),
  cost_price numeric(14, 2) not null default 0 check (cost_price >= 0),
  selling_price numeric(14, 2) not null check (selling_price >= 0),
  reorder_level numeric(14, 3) not null default 0 check (reorder_level >= 0),
  image_path text,
  is_active boolean not null default true,
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

update public.products as product
set category_id = target.id
from public.categories as old_category
cross join public.categories as target
where product.category_id = old_category.id
  and target.name = case old_category.name
    when 'Bakery' then 'Food Items'
    when 'Baby' then 'Body care'
    when 'Beverages' then 'Drinks'
    when 'Dairy & Eggs' then 'Food Items'
    when 'Frozen Foods' then 'Food Items'
    when 'Household' then 'House hold items'
    when 'Meat & Seafood' then 'Food Items'
    when 'Other' then 'Provisions'
    when 'Pantry & Grocery' then 'Provisions'
    when 'Personal Care' then 'Body care'
    when 'Pet Supplies' then 'Provisions'
    when 'Produce' then 'Food Items'
    when 'Snacks & Confectionery' then 'Food Items'
    else 'Provisions'
  end
  and old_category.name not in (
    'Drugs', 'Provisions', 'Body care', 'Drinks', 'Food Items',
    'Stationaries', 'Kitchen Utensils', 'Clothings',
    'House hold items', 'Electricals'
  );

delete from public.categories
where name not in (
  'Drugs', 'Provisions', 'Body care', 'Drinks', 'Food Items',
  'Stationaries', 'Kitchen Utensils', 'Clothings',
  'House hold items', 'Electricals'
);

alter table public.categories
  drop constraint if exists categories_allowed_names;
alter table public.categories
  add constraint categories_allowed_names
  check (name in (
    'Drugs', 'Provisions', 'Body care', 'Drinks', 'Food Items',
    'Stationaries', 'Kitchen Utensils', 'Clothings',
    'House hold items', 'Electricals'
  ));

comment on column public.products.image_path is
  'Optional path in the product-images Storage bucket; product creation does not require an image.';

create table if not exists public.sales (
  id uuid primary key default gen_random_uuid(),
  sale_number bigint generated always as identity unique,
  recorded_by uuid references public.profiles (id) on delete set null,
  payment_method text not null default 'cash'
    check (payment_method in ('cash', 'card', 'mobile_money', 'other')),
  notes text,
  total_amount numeric(14, 2) not null default 0 check (total_amount >= 0),
  cost_total numeric(14, 2) not null default 0 check (cost_total >= 0),
  created_at timestamptz not null default now()
);

create table if not exists public.sale_items (
  id uuid primary key default gen_random_uuid(),
  sale_id uuid not null references public.sales (id) on delete restrict,
  product_id uuid not null references public.products (id) on delete restrict,
  product_name text not null,
  quantity numeric(14, 3) not null check (quantity > 0),
  unit_price numeric(14, 2) not null check (unit_price >= 0),
  line_total numeric(14, 2) generated always as
    (round(quantity * unit_price, 2)) stored,
  cost_total numeric(14, 2) not null default 0 check (cost_total >= 0),
  created_at timestamptz not null default now()
);

alter table public.sale_items
  alter column product_id drop not null;

create table if not exists public.inventory_batches (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.products (id) on delete restrict,
  expires_on date,
  unit_cost numeric(14, 2) not null check (unit_cost >= 0),
  received_by uuid references public.profiles (id) on delete set null,
  received_at timestamptz not null default now()
);

create table if not exists public.inventory_ledger (
  id bigint generated always as identity primary key,
  product_id uuid not null references public.products (id) on delete restrict,
  batch_id uuid not null references public.inventory_batches (id) on delete restrict,
  sale_item_id uuid references public.sale_items (id) on delete restrict,
  movement_type text not null
    check (movement_type in ('stock_in', 'sale', 'adjustment', 'return')),
  quantity_delta numeric(14, 3) not null check (quantity_delta <> 0),
  unit_cost numeric(14, 2) not null check (unit_cost >= 0),
  actor_user_id uuid references public.profiles (id) on delete set null,
  notes text,
  created_at timestamptz not null default now(),
  check (movement_type <> 'stock_in' or quantity_delta > 0),
  check (movement_type <> 'sale' or quantity_delta < 0)
);

create index if not exists products_category_id_idx
  on public.products (category_id);
create index if not exists inventory_batches_product_expiry_idx
  on public.inventory_batches (product_id, expires_on);
create index if not exists inventory_ledger_product_created_idx
  on public.inventory_ledger (product_id, created_at desc);
create index if not exists inventory_ledger_batch_idx
  on public.inventory_ledger (batch_id);
create index if not exists sales_created_at_idx
  on public.sales (created_at desc);
create index if not exists sale_items_sale_id_idx
  on public.sale_items (sale_id);

alter table public.categories enable row level security;
alter table public.products enable row level security;
alter table public.inventory_batches enable row level security;
alter table public.inventory_ledger enable row level security;
alter table public.sales enable row level security;
alter table public.sale_items enable row level security;

grant select on public.categories, public.products,
  public.inventory_batches, public.inventory_ledger,
  public.sales, public.sale_items to authenticated;
grant insert, update, delete on public.categories, public.products to authenticated;

drop policy if exists "Portal users can view categories" on public.categories;
create policy "Portal users can view categories"
  on public.categories for select to authenticated
  using (exists (
    select 1 from public.profiles p
    where p.id = (select auth.uid()) and p.role in ('admin', 'staff')
  ));

drop policy if exists "Admins can manage categories" on public.categories;
create policy "Admins can manage categories"
  on public.categories for all to authenticated
  using (exists (
    select 1 from public.profiles p
    where p.id = (select auth.uid()) and p.role = 'admin'
  ))
  with check (exists (
    select 1 from public.profiles p
    where p.id = (select auth.uid()) and p.role = 'admin'
  ));

drop policy if exists "Portal users can view products" on public.products;
create policy "Portal users can view products"
  on public.products for select to authenticated
  using (exists (
    select 1 from public.profiles p
    where p.id = (select auth.uid()) and p.role in ('admin', 'staff')
  ));

drop policy if exists "Admins can manage products" on public.products;
create policy "Admins can manage products"
  on public.products for all to authenticated
  using (exists (
    select 1 from public.profiles p
    where p.id = (select auth.uid()) and p.role = 'admin'
  ))
  with check (exists (
    select 1 from public.profiles p
    where p.id = (select auth.uid()) and p.role = 'admin'
  ));

drop policy if exists "Portal users can view inventory batches" on public.inventory_batches;
create policy "Portal users can view inventory batches"
  on public.inventory_batches for select to authenticated
  using (exists (
    select 1 from public.profiles p
    where p.id = (select auth.uid()) and p.role in ('admin', 'staff')
  ));

drop policy if exists "Portal users can view inventory ledger" on public.inventory_ledger;
create policy "Portal users can view inventory ledger"
  on public.inventory_ledger for select to authenticated
  using (exists (
    select 1 from public.profiles p
    where p.id = (select auth.uid()) and p.role in ('admin', 'staff')
  ));

drop policy if exists "Admins can view sales" on public.sales;
drop policy if exists "Portal users can view sales" on public.sales;
create policy "Portal users can view sales"
  on public.sales for select to authenticated
  using (exists (
    select 1 from public.profiles p
    where p.id = (select auth.uid()) and p.role in ('admin', 'staff')
  ));

drop policy if exists "Admins can view sale items" on public.sale_items;
drop policy if exists "Portal users can view sale items" on public.sale_items;
create policy "Portal users can view sale items"
  on public.sale_items for select to authenticated
  using (exists (
    select 1 from public.profiles p
    where p.id = (select auth.uid()) and p.role in ('admin', 'staff')
  ));

create or replace function public.record_stock_receipt(
  p_product_id uuid,
  p_quantity numeric,
  p_unit_cost numeric,
  p_expires_on date default null,
  p_notes text default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor uuid := (select auth.uid());
  v_batch_id uuid;
begin
  if v_actor is null or not exists (
    select 1 from public.profiles
    where id = v_actor and role = 'admin'
  ) then
    raise exception 'Administrator access is required to receive stock.'
      using errcode = '42501';
  end if;

  if p_quantity is null or p_quantity <= 0 or p_quantity <> round(p_quantity, 3) then
    raise exception 'Stock quantity must be greater than zero and use at most three decimal places.';
  end if;

  if p_unit_cost is null or p_unit_cost < 0 then
    raise exception 'Unit cost must be zero or greater.';
  end if;

  perform 1
  from public.products
  where id = p_product_id and is_active
  for update;

  if not found then
    raise exception 'Active product was not found.';
  end if;

  insert into public.inventory_batches (
    product_id, expires_on, unit_cost, received_by
  )
  values (p_product_id, p_expires_on, p_unit_cost, v_actor)
  returning id into v_batch_id;

  insert into public.inventory_ledger (
    product_id, batch_id, movement_type, quantity_delta,
    unit_cost, actor_user_id, notes
  )
  values (
    p_product_id, v_batch_id, 'stock_in', p_quantity,
    p_unit_cost, v_actor, p_notes
  );

  return v_batch_id;
end;
$$;

revoke all on function public.record_stock_receipt(uuid, numeric, numeric, date, text)
  from public, anon;
grant execute on function public.record_stock_receipt(uuid, numeric, numeric, date, text)
  to authenticated;

drop function if exists public.record_sale(jsonb, text, text);

create or replace function public.record_sale(
  p_items jsonb,
  p_payment_method text default 'cash',
  p_notes text default null,
  p_other_items jsonb default '[]'::jsonb
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor uuid := (select auth.uid());
  v_sale_id uuid := gen_random_uuid();
  v_item record;
  v_product record;
  v_batch record;
  v_sale_item_id uuid;
  v_available numeric;
  v_remaining numeric;
  v_take numeric;
  v_cost_total numeric;
begin
  if v_actor is null or not exists (
    select 1 from public.profiles
    where id = v_actor and role in ('admin', 'staff')
  ) then
    raise exception 'A signed-in staff or administrator account is required to record sales.'
      using errcode = '42501';
  end if;

  if p_items is null or jsonb_typeof(p_items) is distinct from 'array' then
    raise exception 'Catalog sale items must be provided as an array.';
  end if;
  if p_other_items is null
    or jsonb_typeof(p_other_items) is distinct from 'array' then
    raise exception 'Manual sale items must be provided as an array.';
  end if;
  if jsonb_array_length(p_items) + jsonb_array_length(p_other_items) = 0 then
    raise exception 'A sale must contain at least one item.';
  end if;

  if p_payment_method is null
    or p_payment_method not in ('cash', 'card', 'mobile_money', 'other') then
    raise exception 'Unsupported payment method.';
  end if;

  insert into public.sales (id, recorded_by, payment_method, notes)
  values (v_sale_id, v_actor, p_payment_method, p_notes);

  for v_item in
    select item.product_id, sum(item.quantity)::numeric as quantity
    from jsonb_to_recordset(p_items) as item(
      product_id uuid,
      quantity numeric
    )
    group by item.product_id
    order by item.product_id
  loop
    if v_item.product_id is null
      or v_item.quantity is null
      or v_item.quantity <= 0
      or v_item.quantity <> round(v_item.quantity, 3) then
      raise exception 'Each sale item needs a product and a positive quantity with at most three decimal places.';
    end if;

    select p.id, p.name, p.selling_price
    into v_product
    from public.products p
    where p.id = v_item.product_id and p.is_active
    for update;

    if not found then
      raise exception 'An active product in this sale was not found.';
    end if;

    select coalesce(sum(ledger.quantity_delta), 0)
    into v_available
    from public.inventory_batches batch
    left join public.inventory_ledger ledger on ledger.batch_id = batch.id
    where batch.product_id = v_product.id
      and (batch.expires_on is null or batch.expires_on >= current_date);

    if v_available < v_item.quantity then
      raise exception 'Insufficient non-expired stock for product "%".',
        v_product.name;
    end if;

    insert into public.sale_items (
      sale_id, product_id, product_name, quantity, unit_price
    )
    values (
      v_sale_id, v_product.id, v_product.name,
      v_item.quantity, v_product.selling_price
    )
    returning id into v_sale_item_id;

    v_remaining := v_item.quantity;
    v_cost_total := 0;

    for v_batch in
      select
        batch.id,
        batch.unit_cost,
        coalesce(sum(ledger.quantity_delta), 0) as available_quantity
      from public.inventory_batches batch
      left join public.inventory_ledger ledger on ledger.batch_id = batch.id
      where batch.product_id = v_product.id
        and (batch.expires_on is null or batch.expires_on >= current_date)
      group by batch.id
      having coalesce(sum(ledger.quantity_delta), 0) > 0
      order by batch.expires_on asc nulls last, batch.received_at, batch.id
    loop
      exit when v_remaining <= 0;
      v_take := least(v_remaining, v_batch.available_quantity);

      insert into public.inventory_ledger (
        product_id, batch_id, sale_item_id, movement_type,
        quantity_delta, unit_cost, actor_user_id
      )
      values (
        v_product.id, v_batch.id, v_sale_item_id, 'sale',
        -v_take, v_batch.unit_cost, v_actor
      );

      v_cost_total := v_cost_total + (v_take * v_batch.unit_cost);
      v_remaining := v_remaining - v_take;
    end loop;

    if v_remaining > 0 then
      raise exception 'Stock changed while recording the sale; no sale was saved. Please try again.';
    end if;

    update public.sale_items
    set cost_total = round(v_cost_total, 2)
    where id = v_sale_item_id;

    update public.sales
    set total_amount = total_amount + round(v_item.quantity * v_product.selling_price, 2),
        cost_total = cost_total + round(v_cost_total, 2)
    where id = v_sale_id;
  end loop;

  for v_item in
    select
      item.product_name,
      item.quantity,
      item.unit_price
    from jsonb_to_recordset(p_other_items) as item(
      product_name text,
      quantity numeric,
      unit_price numeric
    )
  loop
    if v_item.product_name is null
      or length(trim(v_item.product_name)) < 2
      or length(trim(v_item.product_name)) > 120 then
      raise exception 'Manual sale item names must contain between 2 and 120 characters.';
    end if;
    if v_item.quantity is null
      or v_item.quantity <= 0
      or v_item.quantity <> round(v_item.quantity, 3) then
      raise exception 'Manual sale quantities must be positive and use at most three decimal places.';
    end if;
    if v_item.unit_price is null
      or v_item.unit_price < 0
      or v_item.unit_price <> round(v_item.unit_price, 2) then
      raise exception 'Manual sale prices must be zero or greater and use at most two decimal places.';
    end if;

    insert into public.sale_items (
      sale_id, product_id, product_name, quantity, unit_price, cost_total
    )
    values (
      v_sale_id, null, trim(v_item.product_name),
      v_item.quantity, v_item.unit_price, 0
    );

    update public.sales
    set total_amount = total_amount
      + round(v_item.quantity * v_item.unit_price, 2)
    where id = v_sale_id;
  end loop;

  return v_sale_id;
end;
$$;

revoke all on function public.record_sale(jsonb, text, text, jsonb)
  from public, anon;
grant execute on function public.record_sale(jsonb, text, text, jsonb)
  to authenticated;
comment on function public.record_sale(jsonb, text, text, jsonb) is
  'Records catalog and manual sale lines atomically. Catalog sales consume eligible stock FEFO; manual lines contribute revenue without changing inventory and have no cost recorded.';

create or replace view public.product_inventory
with (security_invoker = true)
as
with batch_stock as (
  select
    batch.id,
    batch.product_id,
    batch.expires_on,
    batch.unit_cost,
    batch.received_at,
    coalesce(sum(ledger.quantity_delta), 0)::numeric(14, 3) as quantity
  from public.inventory_batches batch
  left join public.inventory_ledger ledger on ledger.batch_id = batch.id
  group by batch.id
),
movement_totals as (
  select
    product_id,
    coalesce(sum(quantity_delta) filter (where movement_type = 'stock_in'), 0) as total_added,
    coalesce(sum(-quantity_delta) filter (where movement_type = 'sale'), 0) as total_sold
  from public.inventory_ledger
  group by product_id
)
select
  product.id as product_id,
  product.name,
  product.sku,
  product.barcode,
  product.category_id,
  product.unit,
  product.cost_price,
  product.selling_price,
  product.reorder_level,
  product.image_path,
  product.is_active,
  coalesce(sum(batch_stock.quantity), 0)::numeric(14, 3) as available_quantity,
  coalesce(sum(batch_stock.quantity) filter (
    where batch_stock.expires_on is null or batch_stock.expires_on >= current_date
  ), 0)::numeric(14, 3) as sellable_quantity,
  coalesce(sum(batch_stock.quantity) filter (
    where batch_stock.expires_on < current_date
  ), 0)::numeric(14, 3) as expired_quantity,
  coalesce(sum(batch_stock.quantity * batch_stock.unit_cost), 0)::numeric(14, 2)
    as stock_cost_value,
  coalesce(sum(batch_stock.quantity * product.selling_price), 0)::numeric(14, 2)
    as stock_retail_value,
  coalesce(movement_totals.total_added, 0)::numeric(14, 3) as total_added,
  coalesce(movement_totals.total_sold, 0)::numeric(14, 3) as total_sold,
  min(batch_stock.expires_on) filter (
    where batch_stock.quantity > 0 and batch_stock.expires_on >= current_date
  ) as next_expiry_date
from public.products product
left join batch_stock on batch_stock.product_id = product.id
left join movement_totals on movement_totals.product_id = product.id
group by product.id, movement_totals.total_added, movement_totals.total_sold;

create or replace view public.expiring_inventory
with (security_invoker = true)
as
select
  batch.id as batch_id,
  product.id as product_id,
  product.name as product_name,
  product.sku,
  batch.expires_on,
  coalesce(sum(ledger.quantity_delta), 0)::numeric(14, 3) as remaining_quantity,
  batch.unit_cost,
  (coalesce(sum(ledger.quantity_delta), 0) * batch.unit_cost)::numeric(14, 2)
    as remaining_cost_value
from public.inventory_batches batch
join public.products product on product.id = batch.product_id
left join public.inventory_ledger ledger on ledger.batch_id = batch.id
where batch.expires_on is not null
  and batch.expires_on <= current_date + 30
group by batch.id, product.id
having coalesce(sum(ledger.quantity_delta), 0) > 0;

create or replace view public.inventory_notifications
with (security_invoker = true)
as
select
  ('expired:' || batch_id::text) as notification_key,
  'expired'::text as notification_type,
  'critical'::text as severity,
  product_id,
  product_name,
  expires_on as event_date,
  remaining_quantity as quantity,
  format(
    '%s has %s units from a batch that expired on %s.',
    product_name,
    remaining_quantity,
    expires_on
  ) as message
from public.expiring_inventory
where expires_on < current_date
union all
select
  ('expiring:' || batch_id::text) as notification_key,
  'expiring'::text as notification_type,
  case
    when expires_on <= current_date + 7 then 'warning'
    else 'notice'
  end as severity,
  product_id,
  product_name,
  expires_on as event_date,
  remaining_quantity as quantity,
  format(
    '%s has %s units expiring on %s.',
    product_name,
    remaining_quantity,
    expires_on
  ) as message
from public.expiring_inventory
where expires_on between current_date and current_date + 30
union all
select
  ('low-stock:' || product_id::text) as notification_key,
  'low_stock'::text as notification_type,
  'warning'::text as severity,
  product_id,
  name as product_name,
  current_date as event_date,
  sellable_quantity as quantity,
  format(
    '%s has %s sellable units remaining; the reorder level is %s.',
    name,
    sellable_quantity,
    reorder_level
  ) as message
from public.product_inventory
where is_active
  and (sellable_quantity = 0 or (
    reorder_level > 0 and sellable_quantity <= reorder_level
  ));

create or replace view public.daily_sales_summary
with (security_invoker = true)
as
with calendar as (
  select generate_series(
    (select coalesce(min(created_at::date), current_date) from public.sales),
    current_date,
    interval '1 day'
  )::date as sales_date
),
daily_sales as (
  select
    calendar.sales_date,
    count(sale.id)::bigint as transaction_count,
    coalesce(sum(sale.total_amount), 0)::numeric(14, 2) as total_sales,
    coalesce(sum(sale.cost_total), 0)::numeric(14, 2) as cost_of_goods
  from calendar
  left join public.sales sale
    on sale.created_at >= calendar.sales_date::timestamptz
    and sale.created_at < (calendar.sales_date + 1)::timestamptz
  group by calendar.sales_date
),
daily_items as (
  select
    sale.created_at::date as sales_date,
    coalesce(sum(item.quantity), 0)::numeric(14, 3) as units_sold
  from public.sales sale
  join public.sale_items item on item.sale_id = sale.id
  group by sale.created_at::date
),
compared as (
  select
    daily_sales.*,
    lag(daily_sales.total_sales) over (order by daily_sales.sales_date)
      as previous_day_sales
  from daily_sales
)
select
  compared.sales_date,
  compared.transaction_count,
  coalesce(daily_items.units_sold, 0)::numeric(14, 3) as units_sold,
  compared.total_sales,
  compared.cost_of_goods,
  (compared.total_sales - compared.cost_of_goods)::numeric(14, 2) as gross_profit,
  compared.previous_day_sales,
  case
    when compared.previous_day_sales is null or compared.previous_day_sales = 0
      then null
    else round(
      ((compared.total_sales - compared.previous_day_sales)
        / compared.previous_day_sales) * 100,
      2
    )
  end as sales_change_percent,
  case
    when compared.previous_day_sales is null then 'no_previous_day'
    when compared.total_sales > compared.previous_day_sales then 'up'
    when compared.total_sales < compared.previous_day_sales then 'down'
    else 'unchanged'
  end as sales_trend
from compared
left join daily_items using (sales_date);

create or replace view public.monthly_sales_summary
with (security_invoker = true)
as
with calendar as (
  select generate_series(
    date_trunc(
      'month',
      (select coalesce(min(created_at), now()) from public.sales)
    ),
    date_trunc('month', current_date::timestamptz),
    interval '1 month'
  )::date as sales_month
),
monthly_sales as (
  select
    calendar.sales_month,
    count(sale.id)::bigint as transaction_count,
    coalesce(sum(sale.total_amount), 0)::numeric(14, 2) as total_sales,
    coalesce(sum(sale.cost_total), 0)::numeric(14, 2) as cost_of_goods
  from calendar
  left join public.sales sale
    on sale.created_at >= calendar.sales_month::timestamptz
    and sale.created_at < (calendar.sales_month + interval '1 month')::timestamptz
  group by calendar.sales_month
),
monthly_items as (
  select
    date_trunc('month', sale.created_at)::date as sales_month,
    coalesce(sum(item.quantity), 0)::numeric(14, 3) as units_sold
  from public.sales sale
  join public.sale_items item on item.sale_id = sale.id
  group by date_trunc('month', sale.created_at)::date
),
compared as (
  select
    monthly_sales.*,
    lag(monthly_sales.total_sales) over (order by monthly_sales.sales_month)
      as previous_month_sales
  from monthly_sales
)
select
  compared.sales_month,
  compared.transaction_count,
  coalesce(monthly_items.units_sold, 0)::numeric(14, 3) as units_sold,
  compared.total_sales,
  compared.cost_of_goods,
  (compared.total_sales - compared.cost_of_goods)::numeric(14, 2) as gross_profit,
  compared.previous_month_sales,
  case
    when compared.previous_month_sales is null or compared.previous_month_sales = 0
      then null
    else round(
      ((compared.total_sales - compared.previous_month_sales)
        / compared.previous_month_sales) * 100,
      2
    )
  end as sales_change_percent,
  case
    when compared.previous_month_sales is null then 'no_previous_month'
    when compared.total_sales > compared.previous_month_sales then 'up'
    when compared.total_sales < compared.previous_month_sales then 'down'
    else 'unchanged'
  end as sales_trend
from compared
left join monthly_items using (sales_month);

create or replace view public.frequently_purchased_products
with (security_invoker = true)
as
with product_sales as (
  select
    item.product_id,
    item.product_name,
    coalesce(sum(item.quantity), 0)::numeric(14, 3) as units_sold_30d,
    coalesce(count(distinct sale.id), 0)::bigint as purchase_count_30d,
    coalesce(sum(item.line_total), 0)::numeric(14, 2) as sales_revenue_30d,
    coalesce(sum(item.cost_total), 0)::numeric(14, 2) as cost_of_goods_30d,
    max(sale.created_at) as last_sold_at
  from public.sale_items item
  join public.sales sale on sale.id = item.sale_id
  where sale.created_at >= now() - interval '30 days'
  group by item.product_id, item.product_name
)
select
  row_number() over (
    order by units_sold_30d desc, purchase_count_30d desc, product_name
  ) as rank,
  product_id,
  product_name,
  units_sold_30d,
  purchase_count_30d,
  sales_revenue_30d,
  cost_of_goods_30d,
  (sales_revenue_30d - cost_of_goods_30d)::numeric(14, 2) as gross_profit_30d,
  last_sold_at
from product_sales;

grant select on public.product_inventory, public.expiring_inventory,
  public.inventory_notifications, public.daily_sales_summary,
  public.monthly_sales_summary, public.frequently_purchased_products
  to authenticated;

insert into storage.buckets (
  id, name, public, file_size_limit, allowed_mime_types
)
values (
  'product-images',
  'product-images',
  false,
  5242880,
  array['image/jpeg', 'image/png', 'image/webp']
)
on conflict (id) do nothing;

drop policy if exists "Portal users can view product images" on storage.objects;
create policy "Portal users can view product images"
  on storage.objects for select to authenticated
  using (
    bucket_id = 'product-images'
    and exists (
      select 1 from public.profiles p
      where p.id = (select auth.uid()) and p.role in ('admin', 'staff')
    )
  );

drop policy if exists "Admins can upload product images" on storage.objects;
create policy "Admins can upload product images"
  on storage.objects for insert to authenticated
  with check (
    bucket_id = 'product-images'
    and exists (
      select 1 from public.profiles p
      where p.id = (select auth.uid()) and p.role = 'admin'
    )
  );

drop policy if exists "Admins can update product images" on storage.objects;
create policy "Admins can update product images"
  on storage.objects for update to authenticated
  using (
    bucket_id = 'product-images'
    and exists (
      select 1 from public.profiles p
      where p.id = (select auth.uid()) and p.role = 'admin'
    )
  )
  with check (
    bucket_id = 'product-images'
    and exists (
      select 1 from public.profiles p
      where p.id = (select auth.uid()) and p.role = 'admin'
    )
  );

drop policy if exists "Admins can delete product images" on storage.objects;
create policy "Admins can delete product images"
  on storage.objects for delete to authenticated
  using (
    bucket_id = 'product-images'
    and exists (
      select 1 from public.profiles p
      where p.id = (select auth.uid()) and p.role = 'admin'
    )
  );

-- Run in the Supabase SQL Editor to enable an administrator account.
-- Replace the email with the address of an existing Supabase Auth user.
-- update public.profiles
-- set role = 'admin'
-- where id = (
--   select id
--   from auth.users
--   where lower(email) = lower('admin@example.com')
-- );

create table if not exists public.public_announcements (
  id uuid primary key default gen_random_uuid(),
  title text not null check (length(trim(title)) between 5 and 120),
  body text not null check (length(trim(body)) between 10 and 5000),
  is_published boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.public_announcements enable row level security;
grant select on public.public_announcements to anon, authenticated;
grant insert, update, delete on public.public_announcements to authenticated;

drop policy if exists "Anyone can read published announcements"
  on public.public_announcements;
create policy "Anyone can read published announcements"
  on public.public_announcements for select to anon, authenticated
  using (is_published);

drop policy if exists "Admins can manage public announcements"
  on public.public_announcements;
create policy "Admins can manage public announcements"
  on public.public_announcements for all to authenticated
  using (exists (
    select 1
    from public.profiles p
    where p.id = (select auth.uid())
      and p.role = 'admin'
  ))
  with check (exists (
    select 1
    from public.profiles p
    where p.id = (select auth.uid())
      and p.role = 'admin'
  ));

create or replace function public.update_public_announcement_timestamp()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists set_public_announcement_updated_at
  on public.public_announcements;
create trigger set_public_announcement_updated_at
  before update on public.public_announcements
  for each row execute function public.update_public_announcement_timestamp();

comment on table public.public_announcements is
  'Admin-managed public announcements shown on the Yahweh landing page.';

create table if not exists public.service_pages (
  slug text primary key check (slug in ('projects', 'international-services')),
  title text not null,
  eyebrow text not null,
  intro text not null,
  sections jsonb not null default '[]'::jsonb
    check (jsonb_typeof(sections) = 'array'),
  carousel_images jsonb not null default '[]'::jsonb,
  commitment_title text not null,
  commitment text not null,
  highlights_title text not null,
  highlights jsonb not null default '[]'::jsonb
    check (jsonb_typeof(highlights) = 'array'),
  tagline text not null,
  cta_title text not null,
  cta text not null,
  image_path text not null,
  image_alt text not null,
  image_credit text not null,
  image_license text not null,
  image_source_url text not null,
  updated_at timestamptz not null default now()
);

alter table public.service_pages
  add column if not exists carousel_images jsonb not null default '[]'::jsonb;

alter table public.service_pages enable row level security;
grant select on public.service_pages to anon, authenticated;

drop policy if exists "Anyone can read service pages" on public.service_pages;
create policy "Anyone can read service pages"
  on public.service_pages for select to anon, authenticated
  using (true);

insert into public.service_pages (
  slug, title, eyebrow, intro, sections, carousel_images, commitment_title,
  commitment, highlights_title, highlights, tagline, cta_title, cta,
  image_path, image_alt, image_credit, image_license, image_source_url
)
values
(
  'projects',
  'Yahweh Project Services',
  'Yahweh Consolidated Services Limited',
  'Welcome to Yahweh Project Services. We provide comprehensive project services designed to transform ideas into successful, sustainable and measurable outcomes. We combine professional expertise, technical knowledge, innovative technology and practical industry experience to deliver projects across surveying, engineering, construction, marine operations, infrastructure development and related sectors. Our approach is built on quality, accuracy, safety, efficiency and client satisfaction. From initial project conceptualisation and feasibility studies to planning, execution, supervision and final delivery, we work closely with our clients to ensure every project meets its objectives, specifications and expectations.',
  jsonb_build_array(
    jsonb_build_object(
      'heading', 'Surveying and Geomatics Services',
      'intro', 'We provide professional land and geospatial data acquisition, mapping and surveying solutions to support infrastructure development, property management, engineering and construction projects.',
      'image', jsonb_build_object(
        'path', '/images/services/project-surveying.jpg',
        'alt', 'Surveying students using a total station in a field training exercise.',
        'credit', 'LouisvilleUSACE, “Students learn survey techniques”',
        'license', 'CC BY 2.0',
        'license_url', 'https://creativecommons.org/licenses/by/2.0/',
        'source_url', 'https://www.flickr.com/photos/37721397@N06/20352316756'
      ),
      'items', jsonb_build_array(
        'Land and cadastral surveying.',
        'Topographic and engineering surveys.',
        'Hydrographic and bathymetric surveys.',
        'Geospatial mapping and GIS solutions.',
        'Setting-out and construction surveys.',
        'Boundary demarcation and verification.',
        'As-built surveys and documentation.',
        'Drone and aerial mapping solutions.'
      )
    ),
    jsonb_build_object(
      'heading', 'Engineering and Construction Services',
      'intro', 'We deliver engineering and construction solutions that support the development of residential, commercial, industrial and public infrastructure.',
      'image', jsonb_build_object(
        'path', '/images/services/project-construction-worker.jpg',
        'alt', 'Construction workers placing reinforcement on a building project.',
        'credit', 'billjacobus1, “Construction Worker Houston Texas 1”',
        'license', 'CC BY 2.0',
        'license_url', 'https://creativecommons.org/licenses/by/2.0/',
        'source_url', 'https://www.flickr.com/photos/67513462@N00/122497422'
      ),
      'items', jsonb_build_array(
        'Civil and structural engineering.',
        'Building construction and development.',
        'Roads, drainage and infrastructure works.',
        'Rehabilitation and renovation projects.',
        'Engineering design and consultancy.',
        'Construction supervision and project monitoring.',
        'Procurement and supply of construction materials.'
      )
    ),
    jsonb_build_object(
      'heading', 'Marine and Offshore Project Services',
      'intro', 'We provide technical and operational support for marine, coastal, inland waterway and offshore-related projects.',
      'image', jsonb_build_object(
        'path', '/images/services/project-marine-survey-vessel.jpg',
        'alt', 'NOAA survey vessel Thomas Jefferson underway at sea.',
        'credit', 'NOAA''s National Ocean Service, “NOAA Ship Thomas Jefferson”',
        'license', 'CC BY 2.0',
        'license_url', 'https://creativecommons.org/licenses/by/2.0/',
        'source_url', 'https://www.flickr.com/photos/40322276@N04/4505637567'
      ),
      'items', jsonb_build_array(
        'Hydrographic and bathymetric surveys.',
        'Seabed mapping and investigation.',
        'Marine route and channel surveys.',
        'Dredging survey support.',
        'Inland waterway assessment.',
        'Marine engineering support.',
        'Environmental and geospatial data acquisition.'
      )
    ),
    jsonb_build_object(
      'heading', 'Project Management and Consultancy',
      'intro', 'We provide professional project management and consultancy services to help clients plan, coordinate, execute and successfully deliver projects within agreed specifications, budgets and timelines.',
      'image', jsonb_build_object(
        'path', '/images/services/project-surveying-noaa.jpg',
        'alt', 'A surveyor works with a total station near the Lincoln Memorial.',
        'credit', 'NOAA''s National Ocean Service, “Surveying at the Lincoln Memorial”',
        'license', 'CC BY 2.0',
        'license_url', 'https://creativecommons.org/licenses/by/2.0/',
        'source_url', 'https://www.flickr.com/photos/40322276@N04/13266228925'
      ),
      'items', jsonb_build_array(
        'Project planning and development.',
        'Feasibility studies and technical assessments.',
        'Project coordination and supervision.',
        'Cost estimation and budget monitoring.',
        'Contract administration support.',
        'Quality assurance and project reporting.',
        'Technical advisory and consultancy.'
      )
    ),
    jsonb_build_object(
      'heading', 'Procurement, Equipment and Technical Support',
      'intro', 'We facilitate the sourcing, procurement and supply of quality equipment, machinery, tools and technical materials required for project execution.',
      'image', jsonb_build_object(
        'path', '/images/services/project-construction-machinery.jpg',
        'alt', 'Construction machinery at a work site.',
        'credit', 'Klearchos Kapoutsis, “Construction Machinery”',
        'license', 'CC BY 2.0',
        'license_url', 'https://creativecommons.org/licenses/by/2.0/',
        'source_url', 'https://www.flickr.com/photos/8383084@N06/5857999492'
      ),
      'items', jsonb_build_array(
        'Heavy-duty equipment and machinery sourcing.',
        'Construction equipment procurement.',
        'Surveying and geospatial instruments.',
        'Industrial tools and technical supplies.',
        'Equipment leasing and logistics coordination.',
        'Technical support and equipment solutions.'
      )
    )
  ),
  jsonb_build_array(
    jsonb_build_object(
      'path', '/images/services/project-surveying.jpg',
      'alt', 'Surveying students using a total station in a field training exercise.',
      'credit', 'LouisvilleUSACE, “Students learn survey techniques”',
      'license', 'CC BY 2.0',
      'license_url', 'https://creativecommons.org/licenses/by/2.0/',
      'source_url', 'https://www.flickr.com/photos/37721397@N06/20352316756'
    ),
    jsonb_build_object(
      'path', '/images/services/project-surveying-noaa.jpg',
      'alt', 'A surveyor works with a total station near the Lincoln Memorial.',
      'credit', 'NOAA''s National Ocean Service, “Surveying at the Lincoln Memorial”',
      'license', 'CC BY 2.0',
      'license_url', 'https://creativecommons.org/licenses/by/2.0/',
      'source_url', 'https://www.flickr.com/photos/40322276@N04/13266228925'
    ),
    jsonb_build_object(
      'path', '/images/services/project-construction-machinery.jpg',
      'alt', 'Construction machinery at a work site.',
      'credit', 'Klearchos Kapoutsis, “Construction Machinery”',
      'license', 'CC BY 2.0',
      'license_url', 'https://creativecommons.org/licenses/by/2.0/',
      'source_url', 'https://www.flickr.com/photos/8383084@N06/5857999492'
    ),
    jsonb_build_object(
      'path', '/images/services/project-construction-worker.jpg',
      'alt', 'Construction workers placing reinforcement on a building project.',
      'credit', 'billjacobus1, “Construction Worker Houston Texas 1”',
      'license', 'CC BY 2.0',
      'license_url', 'https://creativecommons.org/licenses/by/2.0/',
      'source_url', 'https://www.flickr.com/photos/67513462@N00/122497422'
    ),
    jsonb_build_object(
      'path', '/images/services/project-marine-survey-vessel.jpg',
      'alt', 'NOAA survey vessel Thomas Jefferson underway at sea.',
      'credit', 'NOAA''s National Ocean Service, “NOAA Ship Thomas Jefferson”',
      'license', 'CC BY 2.0',
      'license_url', 'https://creativecommons.org/licenses/by/2.0/',
      'source_url', 'https://www.flickr.com/photos/40322276@N04/4505637567'
    )
  ),
  'Our Commitment',
  'At Yahweh Consolidated Services Limited, we understand that every project represents an investment, a vision and an opportunity to create lasting value. We are committed to providing dependable professional services, innovative solutions and efficient project delivery through integrity, competence and attention to detail.',
  'Why Choose Yahweh Consolidated Services Limited?',
  jsonb_build_array(
    'Professional and multidisciplinary expertise.',
    'Commitment to quality and international best practices.',
    'Technology-driven solutions.',
    'Cost-effective project delivery.',
    'Strong focus on safety and reliability.',
    'Client-focused service delivery.',
    'Commitment to long-term partnerships.'
  ),
  'We Plan. We Survey. We Engineer. We Build. We Deliver.',
  'Let''s Build Something Great Together',
  'Whether you are planning a surveying assignment, engineering development, construction project, marine operation or infrastructure investment, Yahweh Consolidated Services Limited is ready to partner with you. Contact us today to discuss your project requirements and discover how we can turn your vision into reality.',
  '/images/services/project-surveying.jpg',
  'Surveying students using a total station in a field training exercise.',
  'LouisvilleUSACE, “Students learn survey techniques”',
  'Creative Commons Attribution 2.0 (CC BY 2.0)',
  'https://www.flickr.com/photos/37721397@N06/20352316756'
),
(
  'international-services',
  'Yahweh International Services',
  'Global trade, sourcing, import and export',
  'Welcome to Yahweh International Services, your trusted partner in global trade, sourcing, import and export solutions. We are committed to connecting businesses, suppliers, manufacturers and customers across international borders. We bridge geographical boundaries through reliable global sourcing, product procurement, supply, import and export solutions, helping businesses and individuals access quality products and profitable markets around the world. Whether you are looking to source products, supply goods such as automobiles, heavy-duty plants and equipment, agricultural products and other commodities, import from international markets or export your products to destinations across the globe, we are your dependable trade partner. Our mission is to make international trade simpler, smarter, more reliable and accessible to everyone by creating seamless connections between global markets and local opportunities.',
  jsonb_build_array(
    jsonb_build_object(
      'heading', 'What We Do',
      'intro', 'We connect businesses and customers to dependable global sourcing and trade opportunities.',
      'image', jsonb_build_object(
        'path', '/images/services/international-port-cranes-containers.jpg',
        'alt', 'Ships, cranes and cargo containers at a port.',
        'credit', 'JAXPORT, “Ships, Cranes, Containers”',
        'license', 'CC BY 2.0',
        'license_url', 'https://creativecommons.org/licenses/by/2.0/',
        'source_url', 'https://www.flickr.com/photos/24847875@N05/2573736910'
      ),
      'items', jsonb_build_array(
        'Global Sourcing and Procurement.',
        'Import and Export Services.',
        'Automobile Supply.',
        'Heavy-Duty Plants and Equipment Supply.',
        'Agricultural Products and Commodities.',
        'General Merchandise and Product Supply.',
        'International Trade Facilitation.'
      )
    )
  ),
  jsonb_build_array(
    jsonb_build_object(
      'path', '/images/services/international-trade-port.jpg',
      'alt', 'Cargo containers and port operations representing international trade.',
      'credit', 'USDAgov, “20141002-OC-RBN-0718”',
      'license', 'CC BY 2.0',
      'license_url', 'https://creativecommons.org/licenses/by/2.0/',
      'source_url', 'https://www.flickr.com/photos/41284017@N08/15274588099'
    ),
    jsonb_build_object(
      'path', '/images/services/international-container-port-oakland.jpg',
      'alt', 'Container ships docked at the Port of Oakland.',
      'credit', 'jdnx, “Container Ships @ Port of Oakland”',
      'license', 'CC BY 2.0',
      'license_url', 'https://creativecommons.org/licenses/by/2.0/',
      'source_url', 'https://www.flickr.com/photos/21442511@N08/3464243881'
    ),
    jsonb_build_object(
      'path', '/images/services/international-container-terminal.jpg',
      'alt', 'Shipping containers and cranes at the Port of Houston terminal.',
      'credit', 'roy.luck, “Bayport container terminal, Port of Houston”',
      'license', 'CC BY 2.0',
      'license_url', 'https://creativecommons.org/licenses/by/2.0/',
      'source_url', 'https://www.flickr.com/photos/21550937@N03/5647691362'
    ),
    jsonb_build_object(
      'path', '/images/services/international-container-ship.jpg',
      'alt', 'Container ship at the Thamesport shipping terminal.',
      'credit', 'suvodeb, “Container ship at Thamesport”',
      'license', 'CC BY 2.0',
      'license_url', 'https://creativecommons.org/licenses/by/2.0/',
      'source_url', 'https://www.flickr.com/photos/8706370@N02/6614272657'
    ),
    jsonb_build_object(
      'path', '/images/services/international-port-cranes-containers.jpg',
      'alt', 'Ships, cranes and cargo containers at a port.',
      'credit', 'JAXPORT, “Ships, Cranes, Containers”',
      'license', 'CC BY 2.0',
      'license_url', 'https://creativecommons.org/licenses/by/2.0/',
      'source_url', 'https://www.flickr.com/photos/24847875@N05/2573736910'
    )
  ),
  'Our Promise',
  'We are committed to delivering reliability, quality, efficiency and customer satisfaction in every transaction. From identifying the right suppliers to delivering products across international borders, we work to make global trade easier and more accessible.',
  'What We Deliver',
  '[]'::jsonb,
  'We Source. We Supply. We Import. We Export. We Connect the World.',
  'Take Your Business Beyond Borders',
  'Let us take your business beyond borders. Contact us today. We bring the world to your doorstep!',
  '/images/services/international-trade-port.jpg',
  'Cargo containers and port operations representing international trade.',
  'USDAgov, “20141002-OC-RBN-0718”',
  'Creative Commons Attribution 2.0 (CC BY 2.0)',
  'https://www.flickr.com/photos/41284017@N08/15274588099'
)
on conflict (slug) do update set
  title = excluded.title,
  eyebrow = excluded.eyebrow,
  intro = excluded.intro,
  sections = excluded.sections,
  carousel_images = excluded.carousel_images,
  commitment_title = excluded.commitment_title,
  commitment = excluded.commitment,
  highlights_title = excluded.highlights_title,
  highlights = excluded.highlights,
  tagline = excluded.tagline,
  cta_title = excluded.cta_title,
  cta = excluded.cta,
  image_path = excluded.image_path,
  image_alt = excluded.image_alt,
  image_credit = excluded.image_credit,
  image_license = excluded.image_license,
  image_source_url = excluded.image_source_url,
  updated_at = now()
where (
  public.service_pages.title,
  public.service_pages.eyebrow,
  public.service_pages.intro,
  public.service_pages.sections,
  public.service_pages.carousel_images,
  public.service_pages.commitment_title,
  public.service_pages.commitment,
  public.service_pages.highlights_title,
  public.service_pages.highlights,
  public.service_pages.tagline,
  public.service_pages.cta_title,
  public.service_pages.cta,
  public.service_pages.image_path,
  public.service_pages.image_alt,
  public.service_pages.image_credit,
  public.service_pages.image_license,
  public.service_pages.image_source_url
) is distinct from (
  excluded.title,
  excluded.eyebrow,
  excluded.intro,
  excluded.sections,
  excluded.carousel_images,
  excluded.commitment_title,
  excluded.commitment,
  excluded.highlights_title,
  excluded.highlights,
  excluded.tagline,
  excluded.cta_title,
  excluded.cta,
  excluded.image_path,
  excluded.image_alt,
  excluded.image_credit,
  excluded.image_license,
  excluded.image_source_url
);

alter table public.service_pages
  drop constraint if exists service_pages_exactly_five_images;
alter table public.service_pages
  add constraint service_pages_exactly_five_images
  check (
    jsonb_typeof(carousel_images) = 'array'
    and jsonb_array_length(carousel_images) = 5
  );

comment on table public.service_pages is
  'Public, read-only copy and image attribution for Yahweh International and Project Services pages.';
