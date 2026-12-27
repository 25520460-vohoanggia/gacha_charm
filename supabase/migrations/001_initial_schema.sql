-- Gacha Charm — Migration 001: Core E-Commerce Schema
-- Safe to run on a fresh Supabase PostgreSQL project.

create extension if not exists "pgcrypto";

-- ============================================================
-- Enums / Domain checks
-- ============================================================
do $$ begin
  create type public.app_role as enum ('customer', 'staff', 'manager', 'owner');
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.order_status as enum (
    'pending',
    'confirmed',
    'processing',
    'shipping',
    'delivered',
    'cancelled',
    'returned'
  );
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.payment_status as enum (
    'unpaid',
    'pending',
    'paid',
    'failed',
    'refunded'
  );
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.payment_method as enum ('cod', 'vietqr');
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.media_type as enum ('image', 'video', 'youtube');
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.inventory_change_type as enum (
    'initial',
    'restock',
    'adjustment',
    'order_reserve',
    'order_release',
    'order_deduct',
    'order_return'
  );
exception when duplicate_object then null; end $$;

-- Shared updated_at trigger
create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

-- ============================================================
-- 1. profiles
-- ============================================================
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  full_name text not null default '',
  email text not null unique,
  phone text not null default '',
  avatar_url text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

drop trigger if exists trg_profiles_updated_at on public.profiles;
create trigger trg_profiles_updated_at
  before update on public.profiles
  for each row execute function public.set_updated_at();

-- ============================================================
-- 2. user_roles (NEVER writable directly by clients)
-- ============================================================
create table if not exists public.user_roles (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  role public.app_role not null default 'customer',
  created_at timestamptz not null default now(),
  unique (user_id, role)
);

create index if not exists idx_user_roles_user_id on public.user_roles(user_id);

-- ============================================================
-- 3. addresses
-- ============================================================
create table if not exists public.addresses (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  label text not null default 'Nhà riêng',
  recipient_name text not null,
  phone text not null,
  province text not null,
  ward text not null,
  detail text not null,
  is_default boolean not null default false,
  created_at timestamptz not null default now(),
  constraint addresses_recipient_len check (char_length(trim(recipient_name)) >= 2),
  constraint addresses_phone_len check (char_length(trim(phone)) >= 9)
);

create index if not exists idx_addresses_user_id on public.addresses(user_id);

-- ============================================================
-- 4. categories
-- ============================================================
create table if not exists public.categories (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  slug text not null unique,
  description text not null default '',
  image_url text not null default '',
  sort_order integer not null default 0,
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);

-- ============================================================
-- 5. products
-- ============================================================
create table if not exists public.products (
  id uuid primary key default gen_random_uuid(),
  sku text not null unique,
  name text not null,
  slug text not null unique,
  description text not null default '',
  specs text[] not null default '{}',
  price numeric(12, 0) not null check (price >= 0),
  sale_price numeric(12, 0) check (sale_price is null or (sale_price >= 0 and sale_price <= price)),
  category_id uuid references public.categories(id) on delete set null,
  series text not null default '',
  badge text,
  bg_color text not null default '#CAC4FA',
  tags text[] not null default '{}',
  is_featured boolean not null default false,
  status text not null default 'active' check (status in ('active', 'draft', 'archived')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_products_category_id on public.products(category_id);
create index if not exists idx_products_status on public.products(status);
create index if not exists idx_products_series on public.products(series);
create index if not exists idx_products_tags on public.products using gin (tags);
create index if not exists idx_products_created_at on public.products(created_at desc);

drop trigger if exists trg_products_updated_at on public.products;
create trigger trg_products_updated_at
  before update on public.products
  for each row execute function public.set_updated_at();

-- ============================================================
-- 6. product_images (images + optional video/youtube)
-- ============================================================
create table if not exists public.product_images (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.products(id) on delete cascade,
  image_url text not null,
  sort_order integer not null default 0,
  media_type public.media_type not null default 'image',
  created_at timestamptz not null default now()
);

create index if not exists idx_product_images_product_id on public.product_images(product_id, sort_order);

-- ============================================================
-- 7. product_variants (optional keychain colors / styles)
-- ============================================================
create table if not exists public.product_variants (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.products(id) on delete cascade,
  sku text not null unique,
  variant_name text not null default 'Màu sắc',
  variant_value text not null,
  color_hex text not null default '#CBD5E1',
  price_adjustment numeric(12, 0) not null default 0,
  image_sort_order integer,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  unique (product_id, variant_name, variant_value)
);

create index if not exists idx_product_variants_product_id on public.product_variants(product_id);

-- ============================================================
-- 8. inventory (one row per product OR per variant)
-- ============================================================
create table if not exists public.inventory (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.products(id) on delete cascade,
  variant_id uuid references public.product_variants(id) on delete cascade,
  quantity integer not null default 0 check (quantity >= 0),
  reserved_quantity integer not null default 0 check (reserved_quantity >= 0),
  updated_at timestamptz not null default now(),
  constraint inventory_reserved_lte_qty check (reserved_quantity <= quantity)
);

create unique index if not exists uq_inventory_product_no_variant
  on public.inventory(product_id) where variant_id is null;
create unique index if not exists uq_inventory_product_variant
  on public.inventory(product_id, variant_id) where variant_id is not null;

drop trigger if exists trg_inventory_updated_at on public.inventory;
create trigger trg_inventory_updated_at
  before update on public.inventory
  for each row execute function public.set_updated_at();

-- Extra: inventory_logs (full audit trail for stock movements)
create table if not exists public.inventory_logs (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.products(id) on delete cascade,
  variant_id uuid references public.product_variants(id) on delete set null,
  order_id uuid,
  change_type public.inventory_change_type not null,
  quantity_delta integer not null,
  quantity_before integer not null,
  quantity_after integer not null,
  note text not null default '',
  changed_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now()
);

create index if not exists idx_inventory_logs_product_id on public.inventory_logs(product_id, created_at desc);

-- Extra: coupons (server-side discount verification)
create table if not exists public.coupons (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  discount_type text not null check (discount_type in ('fixed', 'percent')),
  discount_value numeric(12, 0) not null check (discount_value > 0),
  min_order_amount numeric(12, 0) not null default 0 check (min_order_amount >= 0),
  max_discount_amount numeric(12, 0) check (max_discount_amount is null or max_discount_amount >= 0),
  usage_limit integer check (usage_limit is null or usage_limit > 0),
  used_count integer not null default 0 check (used_count >= 0),
  expires_at timestamptz,
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);

-- ============================================================
-- 9. orders
-- ============================================================
create table if not exists public.orders (
  id uuid primary key default gen_random_uuid(),
  order_code text not null unique,
  idempotency_key text unique,
  user_id uuid references public.profiles(id) on delete set null,
  recipient_name text not null,
  recipient_phone text not null,
  shipping_address text not null,
  subtotal numeric(12, 0) not null check (subtotal >= 0),
  shipping_fee numeric(12, 0) not null default 0 check (shipping_fee >= 0),
  discount_amount numeric(12, 0) not null default 0 check (discount_amount >= 0),
  total_amount numeric(12, 0) not null check (total_amount >= 0),
  coupon_code text,
  payment_method public.payment_method not null default 'cod',
  payment_status public.payment_status not null default 'unpaid',
  order_status public.order_status not null default 'pending',
  stock_restored boolean not null default false,
  note text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_orders_user_id on public.orders(user_id, created_at desc);
create index if not exists idx_orders_status on public.orders(order_status, created_at desc);
create index if not exists idx_orders_code on public.orders(order_code);

drop trigger if exists trg_orders_updated_at on public.orders;
create trigger trg_orders_updated_at
  before update on public.orders
  for each row execute function public.set_updated_at();

-- ============================================================
-- 10. order_items
-- ============================================================
create table if not exists public.order_items (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders(id) on delete cascade,
  product_id uuid references public.products(id) on delete set null,
  variant_id uuid references public.product_variants(id) on delete set null,
  product_name_snapshot text not null,
  variant_snapshot text not null default '',
  sku_snapshot text not null,
  image_snapshot text not null default '',
  unit_price numeric(12, 0) not null check (unit_price >= 0),
  quantity integer not null check (quantity > 0),
  line_total numeric(12, 0) not null check (line_total >= 0)
);

create index if not exists idx_order_items_order_id on public.order_items(order_id);

-- ============================================================
-- 11. payments
-- ============================================================
create table if not exists public.payments (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders(id) on delete cascade,
  payment_method public.payment_method not null,
  transaction_code text,
  amount numeric(12, 0) not null check (amount >= 0),
  status public.payment_status not null default 'unpaid',
  provider_payload jsonb,
  paid_at timestamptz,
  created_at timestamptz not null default now()
);

create index if not exists idx_payments_order_id on public.payments(order_id);
create unique index if not exists uq_payments_transaction_code
  on public.payments(transaction_code) where transaction_code is not null and transaction_code <> '';

-- ============================================================
-- 12. order_status_history
-- ============================================================
create table if not exists public.order_status_history (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders(id) on delete cascade,
  old_status public.order_status,
  new_status public.order_status not null,
  note text not null default '',
  changed_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now()
);

create index if not exists idx_order_status_history_order_id on public.order_status_history(order_id, created_at desc);

-- ============================================================
-- Extra: store_settings (single row id = 1)
-- ============================================================
create table if not exists public.store_settings (
  id integer primary key check (id = 1),
  announcement text not null default 'BỘ SƯU TẬP MÓC KHÓA GACHA & SIÊU NHÂN',
  shipping_fee numeric(12, 0) not null default 25000 check (shipping_fee >= 0),
  free_ship_threshold numeric(12, 0) not null default 250000 check (free_ship_threshold >= 0),
  vietqr_bank_id text not null default '',
  vietqr_bank_name text not null default '',
  vietqr_account_no text not null default '',
  vietqr_account_name text not null default '',
  shipping_policy text not null default 'Giao hàng toàn quốc 2-5 ngày. Đổi mới miễn phí trong 7 ngày nếu lỗi in ấn hoặc nứt vỡ (cần video mở hộp).',
  contact_email text not null default '',
  updated_at timestamptz not null default now()
);

drop trigger if exists trg_store_settings_updated_at on public.store_settings;
create trigger trg_store_settings_updated_at
  before update on public.store_settings
  for each row execute function public.set_updated_at();

-- ============================================================
-- Extra: audit_logs (admin actions)
-- ============================================================
create table if not exists public.audit_logs (
  id uuid primary key default gen_random_uuid(),
  actor_id uuid references public.profiles(id) on delete set null,
  actor_email text not null default '',
  action text not null,
  entity_type text not null,
  entity_id text not null default '',
  changes jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists idx_audit_logs_created_at on public.audit_logs(created_at desc);

-- Extra: cart_items (synced cart for logged-in users)
create table if not exists public.cart_items (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  product_id uuid not null references public.products(id) on delete cascade,
  variant_id uuid references public.product_variants(id) on delete cascade,
  quantity integer not null check (quantity > 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index if not exists uq_cart_user_product_no_variant
  on public.cart_items(user_id, product_id) where variant_id is null;
create unique index if not exists uq_cart_user_product_variant
  on public.cart_items(user_id, product_id, variant_id) where variant_id is not null;
