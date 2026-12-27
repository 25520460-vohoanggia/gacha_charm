-- Gacha Charm — Migration 002: RBAC Helpers, RLS Policies & Secure Transactional RPCs
-- Run AFTER 001_initial_schema.sql

-- ============================================================
-- 1. Auth -> profiles & default 'customer' role trigger
-- ============================================================
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (id, full_name, email, avatar_url)
  values (
    new.id,
    coalesce(new.raw_user_meta_data ->> 'full_name', new.raw_user_meta_data ->> 'name', split_part(coalesce(new.email, ''), '@', 1)),
    lower(coalesce(new.email, '')),
    coalesce(new.raw_user_meta_data ->> 'avatar_url', new.raw_user_meta_data ->> 'picture', '')
  )
  on conflict (id) do update set
    full_name = case when excluded.full_name <> '' then excluded.full_name else public.profiles.full_name end,
    avatar_url = case when excluded.avatar_url <> '' then excluded.avatar_url else public.profiles.avatar_url end,
    email = case when excluded.email <> '' then excluded.email else public.profiles.email end;

  insert into public.user_roles (user_id, role)
  values (new.id, 'customer')
  on conflict (user_id, role) do nothing;

  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- ============================================================
-- 2. Role Helper Functions (SECURITY DEFINER, read-only)
-- ============================================================
create or replace function public.has_role(p_user_id uuid, p_role public.app_role)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.user_roles
    where user_id = p_user_id and role = p_role
  );
$$;

create or replace function public.is_staff_or_above(p_user_id uuid default auth.uid())
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.user_roles
    where user_id = p_user_id and role in ('staff', 'manager', 'owner')
  );
$$;

create or replace function public.is_manager_or_above(p_user_id uuid default auth.uid())
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.user_roles
    where user_id = p_user_id and role in ('manager', 'owner')
  );
$$;

create or replace function public.is_owner(p_user_id uuid default auth.uid())
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.user_roles
    where user_id = p_user_id and role = 'owner'
  );
$$;

-- Safe audit log helper
create or replace function public.write_audit_log(
  p_action text,
  p_entity_type text,
  p_entity_id text,
  p_changes jsonb default '{}'::jsonb
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_email text;
begin
  select email into v_email from public.profiles where id = auth.uid();
  insert into public.audit_logs (actor_id, actor_email, action, entity_type, entity_id, changes)
  values (auth.uid(), coalesce(v_email, ''), p_action, p_entity_type, coalesce(p_entity_id, ''), coalesce(p_changes, '{}'::jsonb));
end;
$$;

-- Owner bootstrap helper: ONLY callable by SQL editor / service_role (NOT frontend clients!)
create or replace function public.bootstrap_owner_by_email(p_email text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid;
begin
  select id into v_uid from public.profiles where lower(email) = lower(trim(p_email));
  if v_uid is null then
    raise exception 'User with email % not found in public.profiles. Sign in once with Google first.', p_email;
  end if;
  insert into public.user_roles (user_id, role)
  values (v_uid, 'owner')
  on conflict (user_id, role) do nothing;
end;
$$;

revoke execute on function public.bootstrap_owner_by_email(text) from public, anon, authenticated;

-- ============================================================
-- 3. Enable RLS on EVERY table
-- ============================================================
alter table public.profiles enable row level security;
alter table public.user_roles enable row level security;
alter table public.addresses enable row level security;
alter table public.categories enable row level security;
alter table public.products enable row level security;
alter table public.product_images enable row level security;
alter table public.product_variants enable row level security;
alter table public.inventory enable row level security;
alter table public.inventory_logs enable row level security;
alter table public.coupons enable row level security;
alter table public.orders enable row level security;
alter table public.order_items enable row level security;
alter table public.payments enable row level security;
alter table public.order_status_history enable row level security;
alter table public.store_settings enable row level security;
alter table public.audit_logs enable row level security;
alter table public.cart_items enable row level security;

-- ============================================================
-- 4. RLS Policies
-- ============================================================

-- profiles
drop policy if exists "profiles_select_own_or_staff" on public.profiles;
create policy "profiles_select_own_or_staff" on public.profiles
  for select using (auth.uid() = id or public.is_staff_or_above());

drop policy if exists "profiles_update_own" on public.profiles;
create policy "profiles_update_own" on public.profiles
  for update using (auth.uid() = id)
  with check (auth.uid() = id);

-- user_roles (read own or staff+; NEVER insert/update/delete directly from client — use admin_set_user_role RPC)
drop policy if exists "user_roles_select_own_or_staff" on public.user_roles;
create policy "user_roles_select_own_or_staff" on public.user_roles
  for select using (auth.uid() = user_id or public.is_staff_or_above());

-- addresses (strictly scoped to owner user)
drop policy if exists "addresses_all_own" on public.addresses;
create policy "addresses_all_own" on public.addresses
  for all using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

-- categories (public read active; manager+ manage)
drop policy if exists "categories_public_read" on public.categories;
create policy "categories_public_read" on public.categories
  for select using (is_active = true or public.is_staff_or_above());

drop policy if exists "categories_manager_write" on public.categories;
create policy "categories_manager_write" on public.categories
  for all using (public.is_manager_or_above())
  with check (public.is_manager_or_above());

-- products (public read active; staff+ read all; manager+ write)
drop policy if exists "products_public_read" on public.products;
create policy "products_public_read" on public.products
  for select using (status = 'active' or public.is_staff_or_above());

drop policy if exists "products_manager_write" on public.products;
create policy "products_manager_write" on public.products
  for all using (public.is_manager_or_above())
  with check (public.is_manager_or_above());

-- product_images
drop policy if exists "product_images_public_read" on public.product_images;
create policy "product_images_public_read" on public.product_images
  for select using (
    public.is_staff_or_above()
    or exists (select 1 from public.products p where p.id = product_id and p.status = 'active')
  );

drop policy if exists "product_images_manager_write" on public.product_images;
create policy "product_images_manager_write" on public.product_images
  for all using (public.is_manager_or_above())
  with check (public.is_manager_or_above());

-- product_variants
drop policy if exists "product_variants_public_read" on public.product_variants;
create policy "product_variants_public_read" on public.product_variants
  for select using (
    public.is_staff_or_above()
    or exists (select 1 from public.products p where p.id = product_id and p.status = 'active')
  );

drop policy if exists "product_variants_manager_write" on public.product_variants;
create policy "product_variants_manager_write" on public.product_variants
  for all using (public.is_manager_or_above())
  with check (public.is_manager_or_above());

-- inventory (public read stock for active products; writes MUST go through RPCs or manager+!)
drop policy if exists "inventory_public_read" on public.inventory;
create policy "inventory_public_read" on public.inventory
  for select using (
    public.is_staff_or_above()
    or exists (select 1 from public.products p where p.id = product_id and p.status = 'active')
  );

-- inventory_logs (staff+ read only; written by SECURITY DEFINER RPCs)
drop policy if exists "inventory_logs_staff_read" on public.inventory_logs;
create policy "inventory_logs_staff_read" on public.inventory_logs
  for select using (public.is_staff_or_above());

-- coupons (manager+ manage; customers validate inside create_order RPC)
drop policy if exists "coupons_manager_all" on public.coupons;
create policy "coupons_manager_all" on public.coupons
  for all using (public.is_manager_or_above())
  with check (public.is_manager_or_above());

-- orders (read strictly own OR staff+; NEVER direct client INSERT/UPDATE/DELETE — use RPCs!)
drop policy if exists "orders_select_own_or_staff" on public.orders;
create policy "orders_select_own_or_staff" on public.orders
  for select using (auth.uid() = user_id or public.is_staff_or_above());

-- order_items (read strictly if parent order belongs to user OR staff+)
drop policy if exists "order_items_select_own_or_staff" on public.order_items;
create policy "order_items_select_own_or_staff" on public.order_items
  for select using (
    public.is_staff_or_above()
    or exists (select 1 from public.orders o where o.id = order_id and o.user_id = auth.uid())
  );

-- payments (read strictly if parent order belongs to user OR staff+; writes via RPC/webhook only!)
drop policy if exists "payments_select_own_or_staff" on public.payments;
create policy "payments_select_own_or_staff" on public.payments
  for select using (
    public.is_staff_or_above()
    or exists (select 1 from public.orders o where o.id = order_id and o.user_id = auth.uid())
  );

-- order_status_history
drop policy if exists "order_history_select_own_or_staff" on public.order_status_history;
create policy "order_history_select_own_or_staff" on public.order_status_history
  for select using (
    public.is_staff_or_above()
    or exists (select 1 from public.orders o where o.id = order_id and o.user_id = auth.uid())
  );

-- store_settings (public read for shipping/bank display; manager+/owner write)
drop policy if exists "store_settings_public_read" on public.store_settings;
create policy "store_settings_public_read" on public.store_settings
  for select using (true);

drop policy if exists "store_settings_owner_manager_write" on public.store_settings;
create policy "store_settings_owner_manager_write" on public.store_settings
  for update using (public.is_manager_or_above())
  with check (public.is_manager_or_above());

-- audit_logs (manager+ read only; written by SECURITY DEFINER RPCs)
drop policy if exists "audit_logs_manager_read" on public.audit_logs;
create policy "audit_logs_manager_read" on public.audit_logs
  for select using (public.is_manager_or_above());

-- cart_items (strictly scoped to owner user)
drop policy if exists "cart_items_all_own" on public.cart_items;
create policy "cart_items_all_own" on public.cart_items
  for all using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

-- ============================================================
-- 5. Transactional Order Creation RPC (server computes ALL prices & checks stock)
-- ============================================================
create or replace function public.create_order(
  p_items jsonb,
  p_recipient_name text,
  p_recipient_phone text,
  p_shipping_address text,
  p_payment_method public.payment_method default 'cod',
  p_coupon_code text default null,
  p_note text default '',
  p_idempotency_key text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user_id uuid := auth.uid();
  v_existing record;
  v_item jsonb;
  v_product_id uuid;
  v_variant_id uuid;
  v_qty integer;
  v_prod record;
  v_var record;
  v_inv record;
  v_available integer;
  v_unit_price numeric(12, 0);
  v_line_total numeric(12, 0);
  v_subtotal numeric(12, 0) := 0;
  v_shipping_fee numeric(12, 0) := 0;
  v_discount numeric(12, 0) := 0;
  v_total numeric(12, 0) := 0;
  v_settings record;
  v_coupon record;
  v_order_id uuid;
  v_order_code text;
  v_normalized_phone text;
  v_applied_coupon text := null;
  v_cover_image text;
begin
  -- Validate auth (allow guests? Prompt §IV: "Không để tài khoản chưa xác thực thực hiện các thao tác cần đăng nhập")
  if v_user_id is null then
    raise exception 'AUTH_REQUIRED: Vui lòng đăng nhập để đặt hàng.';
  end if;

  -- Idempotency check (prevents duplicate orders on double-click / network retry)
  if p_idempotency_key is not null and trim(p_idempotency_key) <> '' then
    select id, order_code, total_amount, payment_method, payment_status, order_status
    into v_existing
    from public.orders
    where idempotency_key = trim(p_idempotency_key)
      and user_id = v_user_id;
    if found then
      return jsonb_build_object(
        'id', v_existing.id,
        'order_code', v_existing.order_code,
        'total_amount', v_existing.total_amount,
        'payment_method', v_existing.payment_method,
        'payment_status', v_existing.payment_status,
        'order_status', v_existing.order_status,
        'deduplicated', true
      );
    end if;
  end if;

  -- Validate recipient inputs
  if char_length(trim(coalesce(p_recipient_name, ''))) < 2 then
    raise exception 'VALIDATION_ERROR: Vui lòng nhập họ và tên người nhận hợp lệ.';
  end if;
  v_normalized_phone := regexp_replace(coalesce(p_recipient_phone, ''), '[^0-9+]', '', 'g');
  if not (v_normalized_phone ~ '^(\+84|84|0)[35789][0-9]{8}$') then
    raise exception 'VALIDATION_ERROR: Số điện thoại Việt Nam không hợp lệ.';
  end if;
  if char_length(trim(coalesce(p_shipping_address, ''))) < 8 then
    raise exception 'VALIDATION_ERROR: Địa chỉ giao hàng chưa đầy đủ.';
  end if;
  if p_items is null or jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then
    raise exception 'VALIDATION_ERROR: Giỏ hàng trống.';
  end if;

  select * into v_settings from public.store_settings where id = 1;
  if not found then
    v_shipping_fee := 25000;
  else
    v_shipping_fee := v_settings.shipping_fee;
  end if;

  -- Generate unique order code
  v_order_code := 'GC-' || to_char(now(), 'YYYYMMDD') || '-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 5));

  -- Insert order shell first (totals updated after locking & verifying every item)
  insert into public.orders (
    order_code, idempotency_key, user_id,
    recipient_name, recipient_phone, shipping_address,
    subtotal, shipping_fee, discount_amount, total_amount,
    payment_method, payment_status, order_status, note
  ) values (
    v_order_code,
    nullif(trim(coalesce(p_idempotency_key, '')), ''),
    v_user_id,
    trim(p_recipient_name),
    v_normalized_phone,
    trim(p_shipping_address),
    0, 0, 0, 0,
    p_payment_method,
    case when p_payment_method = 'vietqr' then 'pending'::public.payment_status else 'unpaid'::public.payment_status end,
    'pending'::public.order_status,
    trim(coalesce(p_note, ''))
  )
  returning id into v_order_id;

  -- Loop every item, lock inventory FOR UPDATE, compute authoritative server price
  for v_item in select * from jsonb_array_elements(p_items)
  loop
    v_product_id := (v_item ->> 'product_id')::uuid;
    v_variant_id := nullif(v_item ->> 'variant_id', '')::uuid;
    v_qty := (v_item ->> 'quantity')::integer;

    if v_qty is null or v_qty <= 0 or v_qty > 99 then
      raise exception 'VALIDATION_ERROR: Số lượng sản phẩm không hợp lệ.';
    end if;

    select * into v_prod from public.products where id = v_product_id and status = 'active';
    if not found then
      raise exception 'PRODUCT_UNAVAILABLE: Một sản phẩm trong giỏ không còn kinh doanh.';
    end if;

    v_unit_price := coalesce(v_prod.sale_price, v_prod.price);
    v_var := null;
    if v_variant_id is not null then
      select * into v_var
      from public.product_variants
      where id = v_variant_id and product_id = v_product_id and is_active = true;
      if not found then
        raise exception 'VARIANT_UNAVAILABLE: Biến thể sản phẩm không hợp lệ hoặc đã ngưng bán.';
      end if;
      v_unit_price := greatest(0, v_unit_price + v_var.price_adjustment);
    end if;

    -- Lock inventory row to prevent race conditions (2 customers buying last item!)
    if v_variant_id is not null then
      select * into v_inv
      from public.inventory
      where product_id = v_product_id and variant_id = v_variant_id
      for update;
    else
      select * into v_inv
      from public.inventory
      where product_id = v_product_id and variant_id is null
      for update;
    end if;

    if not found then
      raise exception 'OUT_OF_STOCK: Sản phẩm "%" chưa có dữ liệu tồn kho.', v_prod.name;
    end if;

    v_available := v_inv.quantity - v_inv.reserved_quantity;
    if v_available < v_qty then
      raise exception 'INSUFFICIENT_STOCK: Sản phẩm "%" chỉ còn % sản phẩm khả dụng.', v_prod.name, v_available;
    end if;

    -- Deduct stock immediately inside transaction
    update public.inventory
    set quantity = quantity - v_qty
    where id = v_inv.id;

    insert into public.inventory_logs (
      product_id, variant_id, order_id, change_type,
      quantity_delta, quantity_before, quantity_after, note, changed_by
    ) values (
      v_product_id, v_variant_id, v_order_id, 'order_deduct',
      -v_qty, v_inv.quantity, v_inv.quantity - v_qty,
      'Trừ tồn kho cho đơn #' || v_order_code, v_user_id
    );

    select image_url into v_cover_image
    from public.product_images
    where product_id = v_product_id and media_type = 'image'
    order by sort_order asc
    limit 1;

    v_line_total := v_unit_price * v_qty;
    v_subtotal := v_subtotal + v_line_total;

    insert into public.order_items (
      order_id, product_id, variant_id,
      product_name_snapshot, variant_snapshot, sku_snapshot, image_snapshot,
      unit_price, quantity, line_total
    ) values (
      v_order_id, v_product_id, v_variant_id,
      v_prod.name,
      case when v_var is not null then v_var.variant_name || ': ' || v_var.variant_value else '' end,
      coalesce(v_var.sku, v_prod.sku),
      coalesce(v_cover_image, ''),
      v_unit_price, v_qty, v_line_total
    );
  end loop;

  -- Compute shipping fee from store_settings
  if v_settings is not null and v_subtotal >= v_settings.free_ship_threshold then
    v_shipping_fee := 0;
  end if;

  -- Optional coupon verification
  if p_coupon_code is not null and trim(p_coupon_code) <> '' then
    select * into v_coupon
    from public.coupons
    where upper(code) = upper(trim(p_coupon_code))
      and is_active = true
      and (expires_at is null or expires_at > now())
    for update;

    if not found then
      raise exception 'COUPON_INVALID: Mã giảm giá không tồn tại hoặc đã hết hạn.';
    end if;
    if v_coupon.usage_limit is not null and v_coupon.used_count >= v_coupon.usage_limit then
      raise exception 'COUPON_EXHAUSTED: Mã giảm giá đã hết lượt sử dụng.';
    end if;
    if v_subtotal < v_coupon.min_order_amount then
      raise exception 'COUPON_MIN_ORDER: Đơn hàng chưa đạt giá trị tối thiểu để dùng mã này.';
    end if;

    if v_coupon.discount_type = 'percent' then
      v_discount := floor(v_subtotal * v_coupon.discount_value / 100);
      if v_coupon.max_discount_amount is not null then
        v_discount := least(v_discount, v_coupon.max_discount_amount);
      end if;
    else
      v_discount := v_coupon.discount_value;
    end if;
    v_discount := least(v_discount, v_subtotal);
    v_applied_coupon := v_coupon.code;

    update public.coupons set used_count = used_count + 1 where id = v_coupon.id;
  end if;

  v_total := greatest(0, v_subtotal + v_shipping_fee - v_discount);

  update public.orders
  set subtotal = v_subtotal,
      shipping_fee = v_shipping_fee,
      discount_amount = v_discount,
      total_amount = v_total,
      coupon_code = v_applied_coupon
  where id = v_order_id;

  -- Initial payment record (never marked 'paid' from frontend!)
  insert into public.payments (order_id, payment_method, amount, status)
  values (
    v_order_id,
    p_payment_method,
    v_total,
    case when p_payment_method = 'vietqr' then 'pending'::public.payment_status else 'unpaid'::public.payment_status end
  );

  -- Initial status history
  insert into public.order_status_history (order_id, old_status, new_status, note, changed_by)
  values (
    v_order_id, null, 'pending',
    case when p_payment_method = 'vietqr'
      then 'Đơn hàng đã tạo, đang chờ xác nhận chuyển khoản VietQR.'
      else 'Đơn hàng COD đã được tạo, đang chờ cửa hàng xác nhận.'
    end,
    v_user_id
  );

  -- Clear user's synced cart
  delete from public.cart_items where user_id = v_user_id;

  return jsonb_build_object(
    'id', v_order_id,
    'order_code', v_order_code,
    'subtotal', v_subtotal,
    'shipping_fee', v_shipping_fee,
    'discount_amount', v_discount,
    'total_amount', v_total,
    'coupon_code', v_applied_coupon,
    'payment_method', p_payment_method,
    'payment_status', case when p_payment_method = 'vietqr' then 'pending' else 'unpaid' end,
    'order_status', 'pending',
    'deduplicated', false
  );
end;
$$;

-- ============================================================
-- 6. Customer Cancel Order RPC (only own pending/confirmed orders)
-- ============================================================
create or replace function public.cancel_order_by_customer(
  p_order_id uuid,
  p_reason text default 'Khách hàng yêu cầu hủy đơn'
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user_id uuid := auth.uid();
  v_order record;
  v_oi record;
  v_inv record;
begin
  if v_user_id is null then
    raise exception 'AUTH_REQUIRED: Vui lòng đăng nhập.';
  end if;

  select * into v_order from public.orders where id = p_order_id and user_id = v_user_id for update;
  if not found then
    raise exception 'NOT_FOUND: Không tìm thấy đơn hàng.';
  end if;
  if v_order.order_status not in ('pending', 'confirmed') then
    raise exception 'INVALID_STATE: Không thể hủy đơn khi đã bàn giao vận chuyển hoặc hoàn tất.';
  end if;

  update public.orders
  set order_status = 'cancelled',
      stock_restored = true
  where id = v_order.id;

  if not v_order.stock_restored then
    for v_oi in select * from public.order_items where order_id = v_order.id and product_id is not null
    loop
      if v_oi.variant_id is not null then
        select * into v_inv from public.inventory where product_id = v_oi.product_id and variant_id = v_oi.variant_id for update;
      else
        select * into v_inv from public.inventory where product_id = v_oi.product_id and variant_id is null for update;
      end if;
      if found then
        update public.inventory set quantity = quantity + v_oi.quantity where id = v_inv.id;
        insert into public.inventory_logs (product_id, variant_id, order_id, change_type, quantity_delta, quantity_before, quantity_after, note, changed_by)
        values (v_oi.product_id, v_oi.variant_id, v_order.id, 'order_release', v_oi.quantity, v_inv.quantity, v_inv.quantity + v_oi.quantity, 'Hoàn kho do khách hủy #' || v_order.order_code, v_user_id);
      end if;
    end loop;
  end if;

  insert into public.order_status_history (order_id, old_status, new_status, note, changed_by)
  values (v_order.id, v_order.order_status, 'cancelled', trim(coalesce(p_reason, 'Khách hủy đơn')), v_user_id);

  return jsonb_build_object('id', v_order.id, 'order_status', 'cancelled', 'stock_restored', true);
end;
$$;

-- ============================================================
-- 7. Admin Order Status Transition RPC (enforces valid workflow & stock rules)
-- ============================================================
create or replace function public.admin_update_order_status(
  p_order_id uuid,
  p_new_status public.order_status,
  p_note text default ''
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_order record;
  v_oi record;
  v_inv record;
  v_valid boolean := false;
  v_restore boolean := false;
begin
  if not public.is_staff_or_above() then
    raise exception 'FORBIDDEN: Bạn không có quyền cập nhật đơn hàng.';
  end if;

  select * into v_order from public.orders where id = p_order_id for update;
  if not found then
    raise exception 'NOT_FOUND: Không tìm thấy đơn hàng.';
  end if;

  -- Valid state transitions
  v_valid := case v_order.order_status
    when 'pending' then p_new_status in ('confirmed', 'cancelled')
    when 'confirmed' then p_new_status in ('processing', 'shipping', 'cancelled')
    when 'processing' then p_new_status in ('shipping', 'cancelled')
    when 'shipping' then p_new_status in ('delivered', 'returned')
    when 'returned' then p_new_status in ('shipping', 'cancelled')
    else false
  end;

  if not v_valid then
    raise exception 'INVALID_TRANSITION: Không thể chuyển trạng thái từ % sang %.', v_order.order_status, p_new_status;
  end if;

  -- Only restore stock on cancel/return when order was NOT delivered and NOT already restored
  v_restore := (p_new_status in ('cancelled', 'returned')) and (v_order.order_status <> 'delivered') and (not v_order.stock_restored);

  update public.orders
  set order_status = p_new_status,
      stock_restored = case when v_restore then true else stock_restored end
  where id = v_order.id;

  if v_restore then
    for v_oi in select * from public.order_items where order_id = v_order.id and product_id is not null
    loop
      if v_oi.variant_id is not null then
        select * into v_inv from public.inventory where product_id = v_oi.product_id and variant_id = v_oi.variant_id for update;
      else
        select * into v_inv from public.inventory where product_id = v_oi.product_id and variant_id is null for update;
      end if;
      if found then
        update public.inventory set quantity = quantity + v_oi.quantity where id = v_inv.id;
        insert into public.inventory_logs (product_id, variant_id, order_id, change_type, quantity_delta, quantity_before, quantity_after, note, changed_by)
        values (
          v_oi.product_id, v_oi.variant_id, v_order.id,
          case when p_new_status = 'returned' then 'order_return'::public.inventory_change_type else 'order_release'::public.inventory_change_type end,
          v_oi.quantity, v_inv.quantity, v_inv.quantity + v_oi.quantity,
          'Hoàn kho (' || p_new_status || ') #' || v_order.order_code, auth.uid()
        );
      end if;
    end loop;
  end if;

  insert into public.order_status_history (order_id, old_status, new_status, note, changed_by)
  values (v_order.id, v_order.order_status, p_new_status, trim(coalesce(p_note, '')), auth.uid());

  perform public.write_audit_log(
    'order.status_update', 'order', v_order.id::text,
    jsonb_build_object('order_code', v_order.order_code, 'old_status', v_order.order_status, 'new_status', p_new_status, 'note', p_note, 'stock_restored', v_restore)
  );

  return jsonb_build_object('id', v_order.id, 'order_status', p_new_status, 'stock_restored', v_restore);
end;
$$;

-- ============================================================
-- 8. Admin Confirm Payment RPC (manager+ only)
-- ============================================================
create or replace function public.admin_confirm_payment(
  p_order_id uuid,
  p_transaction_code text default '',
  p_note text default ''
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_order record;
begin
  if not public.is_manager_or_above() then
    raise exception 'FORBIDDEN: Chỉ Manager hoặc Owner mới có quyền xác nhận thanh toán.';
  end if;

  select * into v_order from public.orders where id = p_order_id for update;
  if not found then
    raise exception 'NOT_FOUND: Không tìm thấy đơn hàng.';
  end if;

  update public.orders
  set payment_status = 'paid'
  where id = v_order.id;

  insert into public.payments (order_id, payment_method, transaction_code, amount, status, paid_at)
  values (v_order.id, v_order.payment_method, nullif(trim(coalesce(p_transaction_code, '')), ''), v_order.total_amount, 'paid', now());

  insert into public.order_status_history (order_id, old_status, new_status, note, changed_by)
  values (v_order.id, v_order.order_status, v_order.order_status, 'Đã xác nhận thanh toán ' || coalesce(nullif(trim(p_transaction_code), ''), '(thủ công)') || case when trim(coalesce(p_note, '')) <> '' then ' — ' || trim(p_note) else '' end, auth.uid());

  perform public.write_audit_log(
    'payment.confirm', 'order', v_order.id::text,
    jsonb_build_object('order_code', v_order.order_code, 'amount', v_order.total_amount, 'transaction_code', p_transaction_code)
  );

  return jsonb_build_object('id', v_order.id, 'payment_status', 'paid');
end;
$$;

-- ============================================================
-- 9. Admin Inventory Adjustment RPC (manager+ only)
-- ============================================================
create or replace function public.admin_adjust_inventory(
  p_product_id uuid,
  p_variant_id uuid,
  p_delta integer,
  p_change_type public.inventory_change_type default 'restock',
  p_note text default ''
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_inv record;
  v_new_qty integer;
begin
  if not public.is_manager_or_above() then
    raise exception 'FORBIDDEN: Chỉ Manager hoặc Owner mới có quyền điều chỉnh tồn kho.';
  end if;
  if p_delta = 0 then
    raise exception 'VALIDATION_ERROR: Số lượng điều chỉnh phải khác 0.';
  end if;

  if p_variant_id is not null then
    select * into v_inv from public.inventory where product_id = p_product_id and variant_id = p_variant_id for update;
  else
    select * into v_inv from public.inventory where product_id = p_product_id and variant_id is null for update;
  end if;

  if not found then
    if p_delta < 0 then
      raise exception 'VALIDATION_ERROR: Không thể trừ tồn kho khi sản phẩm chưa có tồn kho.';
    end if;
    insert into public.inventory (product_id, variant_id, quantity, reserved_quantity)
    values (p_product_id, p_variant_id, p_delta, 0)
    returning * into v_inv;
    insert into public.inventory_logs (product_id, variant_id, change_type, quantity_delta, quantity_before, quantity_after, note, changed_by)
    values (p_product_id, p_variant_id, p_change_type, p_delta, 0, p_delta, trim(coalesce(p_note, '')), auth.uid());
    v_new_qty := p_delta;
  else
    v_new_qty := v_inv.quantity + p_delta;
    if v_new_qty < v_inv.reserved_quantity then
      raise exception 'INVALID_STOCK: Tồn kho mới (%) không thể nhỏ hơn số lượng đang giữ (%).', v_new_qty, v_inv.reserved_quantity;
    end if;
    update public.inventory set quantity = v_new_qty where id = v_inv.id;
    insert into public.inventory_logs (product_id, variant_id, change_type, quantity_delta, quantity_before, quantity_after, note, changed_by)
    values (p_product_id, p_variant_id, p_change_type, p_delta, v_inv.quantity, v_new_qty, trim(coalesce(p_note, '')), auth.uid());
  end if;

  perform public.write_audit_log(
    'inventory.adjust', 'product', p_product_id::text,
    jsonb_build_object('variant_id', p_variant_id, 'delta', p_delta, 'new_quantity', v_new_qty, 'note', p_note)
  );

  return jsonb_build_object('product_id', p_product_id, 'variant_id', p_variant_id, 'quantity', v_new_qty);
end;
$$;

-- ============================================================
-- 10. Admin Set User Role RPC (OWNER ONLY)
-- ============================================================
create or replace function public.admin_set_user_role(
  p_target_user_id uuid,
  p_role public.app_role
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_owner_count integer;
begin
  if not public.is_owner() then
    raise exception 'FORBIDDEN: Chỉ Owner mới được phép thay đổi vai trò.';
  end if;

  if p_role <> 'owner' and public.has_role(p_target_user_id, 'owner') then
    select count(*) into v_owner_count from public.user_roles where role = 'owner';
    if v_owner_count <= 1 then
      raise exception 'INVALID_OPERATION: Không thể hạ quyền Owner duy nhất còn lại.';
    end if;
  end if;

  delete from public.user_roles where user_id = p_target_user_id;
  insert into public.user_roles (user_id, role) values (p_target_user_id, p_role);

  perform public.write_audit_log(
    'role.update', 'profile', p_target_user_id::text,
    jsonb_build_object('new_role', p_role)
  );

  return jsonb_build_object('user_id', p_target_user_id, 'role', p_role);
end;
$$;

-- ============================================================
-- 11. Admin Dashboard Stats RPC (staff+ only)
-- ============================================================
create or replace function public.get_admin_dashboard_stats()
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_total_orders integer;
  v_pending_orders integer;
  v_delivered_orders integer;
  v_revenue numeric(12, 0);
  v_out_of_stock integer;
  v_top_products jsonb;
begin
  if not public.is_staff_or_above() then
    raise exception 'FORBIDDEN: Bạn không có quyền xem thống kê.';
  end if;

  select count(*) into v_total_orders from public.orders;
  select count(*) into v_pending_orders from public.orders where order_status = 'pending';
  select count(*) into v_delivered_orders from public.orders where order_status = 'delivered';
  select coalesce(sum(total_amount), 0) into v_revenue
  from public.orders where payment_status = 'paid' or order_status = 'delivered';
  select count(distinct product_id) into v_out_of_stock
  from public.inventory where (quantity - reserved_quantity) <= 0;

  select coalesce(jsonb_agg(t), '[]'::jsonb) into v_top_products
  from (
    select oi.product_id, oi.product_name_snapshot as name, sum(oi.quantity)::integer as sold_qty, sum(oi.line_total)::numeric as revenue
    from public.order_items oi
    join public.orders o on o.id = oi.order_id
    where o.order_status not in ('cancelled', 'returned')
    group by oi.product_id, oi.product_name_snapshot
    order by sold_qty desc
    limit 5
  ) t;

  return jsonb_build_object(
    'total_orders', v_total_orders,
    'pending_orders', v_pending_orders,
    'delivered_orders', v_delivered_orders,
    'revenue', v_revenue,
    'out_of_stock_count', v_out_of_stock,
    'top_products', v_top_products
  );
end;
$$;
