-- Gacha Charm — Migration 004: P0 E-Commerce Enhancements
-- Additive & idempotent. Run AFTER 001, 002, 003.
-- Does NOT drop any tables or existing data.

-- ============================================================
-- 1. Extend order_status enum with 'refunded'
-- ============================================================
alter type public.order_status add value if not exists 'refunded';

-- ============================================================
-- 2. Additive columns for soft-delete, low stock, account status, express shipping
-- ============================================================
alter table public.products
  add column if not exists deleted_at timestamptz;

create index if not exists idx_products_deleted_at on public.products(deleted_at);

alter table public.inventory
  add column if not exists low_stock_threshold integer not null default 5 check (low_stock_threshold >= 0);

alter table public.profiles
  add column if not exists status text not null default 'active' check (status in ('active', 'disabled'));

alter table public.orders
  add column if not exists shipping_method text not null default 'standard' check (shipping_method in ('standard', 'express'));

alter table public.store_settings
  add column if not exists express_shipping_fee numeric(12, 0) not null default 40000 check (express_shipping_fee >= 0);

-- ============================================================
-- 3. carts header table (pairs cleanly with existing cart_items)
-- ============================================================
create table if not exists public.carts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null unique references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

drop trigger if exists trg_carts_updated_at on public.carts;
create trigger trg_carts_updated_at
  before update on public.carts
  for each row execute function public.set_updated_at();

alter table public.carts enable row level security;

drop policy if exists "carts_all_own" on public.carts;
create policy "carts_all_own" on public.carts
  for all using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

alter table public.cart_items
  add column if not exists cart_id uuid references public.carts(id) on delete cascade;

create index if not exists idx_cart_items_user_id on public.cart_items(user_id);

-- ============================================================
-- 4. inventory_transactions view (aliases inventory_logs without duplicating rows)
-- ============================================================
create or replace view public.inventory_transactions as
  select
    id,
    product_id,
    variant_id,
    order_id,
    change_type,
    quantity_delta,
    quantity_before,
    quantity_after,
    note,
    changed_by,
    created_at
  from public.inventory_logs;

-- ============================================================
-- 5. Update public RLS policies to exclude soft-deleted products
-- ============================================================
drop policy if exists "products_public_read" on public.products;
create policy "products_public_read" on public.products
  for select using ((status = 'active' and deleted_at is null) or public.is_staff_or_above());

drop policy if exists "product_images_public_read" on public.product_images;
create policy "product_images_public_read" on public.product_images
  for select using (
    public.is_staff_or_above()
    or exists (
      select 1 from public.products p
      where p.id = product_id and p.status = 'active' and p.deleted_at is null
    )
  );

drop policy if exists "product_variants_public_read" on public.product_variants;
create policy "product_variants_public_read" on public.product_variants
  for select using (
    public.is_staff_or_above()
    or exists (
      select 1 from public.products p
      where p.id = product_id and p.status = 'active' and p.deleted_at is null
    )
  );

drop policy if exists "inventory_public_read" on public.inventory;
create policy "inventory_public_read" on public.inventory
  for select using (
    public.is_staff_or_above()
    or exists (
      select 1 from public.products p
      where p.id = product_id and p.status = 'active' and p.deleted_at is null
    )
  );

-- ============================================================
-- 6. validate_coupon RPC (read-only server discount preview)
-- ============================================================
create or replace function public.validate_coupon(
  p_code text,
  p_subtotal numeric
)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_coupon record;
  v_discount numeric(12, 0) := 0;
  v_sub numeric(12, 0) := greatest(0, coalesce(p_subtotal, 0));
begin
  if trim(coalesce(p_code, '')) = '' then
    return jsonb_build_object('valid', false, 'message', 'Vui lòng nhập mã giảm giá.');
  end if;

  select * into v_coupon
  from public.coupons
  where upper(code) = upper(trim(p_code))
    and is_active = true
    and (expires_at is null or expires_at > now());

  if not found then
    return jsonb_build_object('valid', false, 'message', 'Mã giảm giá không tồn tại hoặc đã hết hạn.');
  end if;
  if v_coupon.usage_limit is not null and v_coupon.used_count >= v_coupon.usage_limit then
    return jsonb_build_object('valid', false, 'message', 'Mã giảm giá đã hết lượt sử dụng.');
  end if;
  if v_sub < v_coupon.min_order_amount then
    return jsonb_build_object(
      'valid', false,
      'message', 'Đơn tối thiểu ' || to_char(v_coupon.min_order_amount, 'FM999,999,999') || '₫ để dùng mã này.'
    );
  end if;

  if v_coupon.discount_type = 'percent' then
    v_discount := floor(v_sub * v_coupon.discount_value / 100);
    if v_coupon.max_discount_amount is not null then
      v_discount := least(v_discount, v_coupon.max_discount_amount);
    end if;
  else
    v_discount := v_coupon.discount_value;
  end if;
  v_discount := least(v_discount, v_sub);

  return jsonb_build_object(
    'valid', true,
    'code', v_coupon.code,
    'discount_type', v_coupon.discount_type,
    'discount_value', v_coupon.discount_value,
    'discount_amount', v_discount,
    'min_order_amount', v_coupon.min_order_amount
  );
end;
$$;

grant execute on function public.validate_coupon(text, numeric) to anon, authenticated;

-- ============================================================
-- 7. Upgraded create_order RPC (adds shipping_method + soft-delete check)
--    Drop old 8-arg signature to prevent PostgREST overload ambiguity.
-- ============================================================
drop function if exists public.create_order(jsonb, text, text, text, public.payment_method, text, text, text);

create or replace function public.create_order(
  p_items jsonb,
  p_recipient_name text,
  p_recipient_phone text,
  p_shipping_address text,
  p_payment_method public.payment_method default 'cod',
  p_coupon_code text default null,
  p_note text default '',
  p_idempotency_key text default null,
  p_shipping_method text default 'standard'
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
  v_ship_method text := case when p_shipping_method = 'express' then 'express' else 'standard' end;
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
  if v_user_id is null then
    raise exception 'AUTH_REQUIRED: Vui lòng đăng nhập để đặt hàng.';
  end if;

  if p_idempotency_key is not null and trim(p_idempotency_key) <> '' then
    select id, order_code, subtotal, shipping_fee, discount_amount, total_amount, payment_method, payment_status, order_status, shipping_method
    into v_existing
    from public.orders
    where idempotency_key = trim(p_idempotency_key)
      and user_id = v_user_id;
    if found then
      return jsonb_build_object(
        'id', v_existing.id,
        'order_code', v_existing.order_code,
        'subtotal', v_existing.subtotal,
        'shipping_fee', v_existing.shipping_fee,
        'discount_amount', v_existing.discount_amount,
        'total_amount', v_existing.total_amount,
        'shipping_method', v_existing.shipping_method,
        'payment_method', v_existing.payment_method,
        'payment_status', v_existing.payment_status,
        'order_status', v_existing.order_status,
        'deduplicated', true
      );
    end if;
  end if;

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
    v_shipping_fee := case when v_ship_method = 'express' then 40000 else 25000 end;
  else
    v_shipping_fee := case when v_ship_method = 'express' then coalesce(v_settings.express_shipping_fee, 40000) else v_settings.shipping_fee end;
  end if;

  v_order_code := 'GC-' || to_char(now(), 'YYYYMMDD') || '-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 5));

  insert into public.orders (
    order_code, idempotency_key, user_id,
    recipient_name, recipient_phone, shipping_address,
    subtotal, shipping_fee, discount_amount, total_amount,
    shipping_method, payment_method, payment_status, order_status, note
  ) values (
    v_order_code,
    nullif(trim(coalesce(p_idempotency_key, '')), ''),
    v_user_id,
    trim(p_recipient_name),
    v_normalized_phone,
    trim(p_shipping_address),
    0, 0, 0, 0,
    v_ship_method,
    p_payment_method,
    case when p_payment_method = 'vietqr' then 'pending'::public.payment_status else 'unpaid'::public.payment_status end,
    'pending'::public.order_status,
    trim(coalesce(p_note, ''))
  )
  returning id into v_order_id;

  for v_item in select * from jsonb_array_elements(p_items)
  loop
    v_product_id := (v_item ->> 'product_id')::uuid;
    v_variant_id := nullif(v_item ->> 'variant_id', '')::uuid;
    v_qty := (v_item ->> 'quantity')::integer;

    if v_qty is null or v_qty <= 0 or v_qty > 99 then
      raise exception 'VALIDATION_ERROR: Số lượng sản phẩm không hợp lệ.';
    end if;

    select * into v_prod
    from public.products
    where id = v_product_id and status = 'active' and deleted_at is null;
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

  -- Free shipping threshold applies to standard delivery
  if v_ship_method = 'standard' and v_settings is not null and v_subtotal >= v_settings.free_ship_threshold then
    v_shipping_fee := 0;
  end if;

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

  insert into public.payments (order_id, payment_method, amount, status)
  values (
    v_order_id,
    p_payment_method,
    v_total,
    case when p_payment_method = 'vietqr' then 'pending'::public.payment_status else 'unpaid'::public.payment_status end
  );

  insert into public.order_status_history (order_id, old_status, new_status, note, changed_by)
  values (
    v_order_id, null, 'pending',
    case when p_payment_method = 'vietqr'
      then 'Đơn hàng đã tạo (' || case when v_ship_method = 'express' then 'Giao nhanh' else 'Giao tiêu chuẩn' end || '), đang chờ xác nhận chuyển khoản VietQR.'
      else 'Đơn hàng COD đã được tạo (' || case when v_ship_method = 'express' then 'Giao nhanh' else 'Giao tiêu chuẩn' end || '), đang chờ cửa hàng xác nhận.'
    end,
    v_user_id
  );

  delete from public.cart_items where user_id = v_user_id;

  return jsonb_build_object(
    'id', v_order_id,
    'order_code', v_order_code,
    'subtotal', v_subtotal,
    'shipping_fee', v_shipping_fee,
    'shipping_method', v_ship_method,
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
-- 8. Soft-delete & visibility toggle RPCs (manager+)
-- ============================================================
create or replace function public.admin_soft_delete_product(p_product_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_name text;
begin
  if not public.is_manager_or_above() then
    raise exception 'FORBIDDEN: Chỉ Quản lý / Owner mới có quyền xóa sản phẩm.';
  end if;

  update public.products
  set deleted_at = now(),
      status = 'archived'
  where id = p_product_id
  returning name into v_name;

  if not found then
    raise exception 'NOT_FOUND: Không tìm thấy sản phẩm.';
  end if;

  perform public.write_audit_log(
    'product.soft_delete', 'product', p_product_id::text,
    jsonb_build_object('name', v_name)
  );

  return jsonb_build_object('id', p_product_id, 'deleted', true);
end;
$$;

create or replace function public.admin_toggle_product_visibility(
  p_product_id uuid,
  p_status text
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_clean text := case when p_status in ('active', 'draft', 'archived') then p_status else 'draft' end;
begin
  if not public.is_manager_or_above() then
    raise exception 'FORBIDDEN: Chỉ Quản lý / Owner mới có quyền thay đổi trạng thái sản phẩm.';
  end if;

  update public.products
  set status = v_clean,
      deleted_at = case when v_clean = 'active' then null else deleted_at end
  where id = p_product_id;

  if not found then
    raise exception 'NOT_FOUND: Không tìm thấy sản phẩm.';
  end if;

  perform public.write_audit_log(
    'product.visibility', 'product', p_product_id::text,
    jsonb_build_object('status', v_clean)
  );

  return jsonb_build_object('id', p_product_id, 'status', v_clean);
end;
$$;

-- ============================================================
-- 9. Updated order status transition (adds 'refunded')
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

  v_valid := case v_order.order_status::text
    when 'pending' then p_new_status::text in ('confirmed', 'cancelled')
    when 'confirmed' then p_new_status::text in ('processing', 'shipping', 'cancelled')
    when 'processing' then p_new_status::text in ('shipping', 'cancelled')
    when 'shipping' then p_new_status::text in ('delivered', 'returned')
    when 'returned' then p_new_status::text in ('shipping', 'cancelled', 'refunded')
    when 'cancelled' then p_new_status::text in ('refunded')
    else false
  end;

  if not v_valid then
    raise exception 'INVALID_TRANSITION: Không thể chuyển trạng thái từ % sang %.', v_order.order_status, p_new_status;
  end if;

  if p_new_status::text = 'refunded' and not public.is_manager_or_above() then
    raise exception 'FORBIDDEN: Chỉ Quản lý / Owner mới được ghi nhận hoàn tiền.';
  end if;

  v_restore := (p_new_status::text in ('cancelled', 'returned')) and (v_order.order_status::text <> 'delivered') and (not v_order.stock_restored);

  update public.orders
  set order_status = p_new_status,
      payment_status = case when p_new_status::text = 'refunded' then 'refunded'::public.payment_status else payment_status end,
      stock_restored = case when v_restore then true else stock_restored end
  where id = v_order.id;

  if p_new_status::text = 'refunded' then
    insert into public.payments (order_id, payment_method, amount, status, paid_at)
    values (v_order.id, v_order.payment_method, v_order.total_amount, 'refunded'::public.payment_status, now());
  end if;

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
          case when p_new_status::text = 'returned' then 'order_return'::public.inventory_change_type else 'order_release'::public.inventory_change_type end,
          v_oi.quantity, v_inv.quantity, v_inv.quantity + v_oi.quantity,
          'Hoàn kho (' || p_new_status::text || ') #' || v_order.order_code, auth.uid()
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
-- 10. Payment status update RPC (paid / failed / refunded — manager+)
-- ============================================================
create or replace function public.admin_update_payment_status(
  p_order_id uuid,
  p_status public.payment_status,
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
    raise exception 'FORBIDDEN: Chỉ Quản lý / Owner mới được cập nhật thanh toán.';
  end if;

  select * into v_order from public.orders where id = p_order_id for update;
  if not found then
    raise exception 'NOT_FOUND: Không tìm thấy đơn hàng.';
  end if;

  update public.orders
  set payment_status = p_status
  where id = v_order.id;

  insert into public.payments (order_id, payment_method, transaction_code, amount, status, paid_at)
  values (
    v_order.id,
    v_order.payment_method,
    nullif(trim(coalesce(p_transaction_code, '')), ''),
    v_order.total_amount,
    p_status,
    case when p_status in ('paid', 'refunded') then now() else null end
  );

  insert into public.order_status_history (order_id, old_status, new_status, note, changed_by)
  values (
    v_order.id,
    v_order.order_status,
    v_order.order_status,
    'Thanh toán → ' || p_status::text
      || case when trim(coalesce(p_transaction_code, '')) <> '' then ' (' || trim(p_transaction_code) || ')' else '' end
      || case when trim(coalesce(p_note, '')) <> '' then ' — ' || trim(p_note) else '' end,
    auth.uid()
  );

  perform public.write_audit_log(
    'payment.update', 'order', v_order.id::text,
    jsonb_build_object('order_code', v_order.order_code, 'payment_status', p_status, 'transaction_code', p_transaction_code, 'note', p_note)
  );

  return jsonb_build_object('id', v_order.id, 'payment_status', p_status);
end;
$$;

-- ============================================================
-- 11. Enhanced Dashboard KPIs + Revenue Time Series RPC (staff+)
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
  v_processing_orders integer;
  v_delivered_orders integer;
  v_gross_revenue numeric(12, 0);
  v_collected_revenue numeric(12, 0);
  v_out_of_stock integer;
  v_low_stock integer;
  v_top_products jsonb;
begin
  if not public.is_staff_or_above() then
    raise exception 'FORBIDDEN: Bạn không có quyền xem thống kê.';
  end if;

  select count(*) into v_total_orders from public.orders;
  select count(*) into v_pending_orders from public.orders where order_status::text = 'pending';
  select count(*) into v_processing_orders from public.orders where order_status::text in ('confirmed', 'processing', 'shipping');
  select count(*) into v_delivered_orders from public.orders where order_status::text = 'delivered';

  select coalesce(sum(total_amount), 0) into v_gross_revenue
  from public.orders where order_status::text not in ('cancelled', 'returned', 'refunded');

  select coalesce(sum(total_amount), 0) into v_collected_revenue
  from public.orders where payment_status::text = 'paid';

  select count(distinct i.product_id) into v_out_of_stock
  from public.inventory i
  join public.products p on p.id = i.product_id
  where p.deleted_at is null and (i.quantity - i.reserved_quantity) <= 0;

  select count(distinct i.product_id) into v_low_stock
  from public.inventory i
  join public.products p on p.id = i.product_id
  where p.deleted_at is null
    and (i.quantity - i.reserved_quantity) > 0
    and (i.quantity - i.reserved_quantity) <= coalesce(i.low_stock_threshold, 5);

  select coalesce(jsonb_agg(t), '[]'::jsonb) into v_top_products
  from (
    select oi.product_id, oi.product_name_snapshot as name, sum(oi.quantity)::integer as sold_qty, sum(oi.line_total)::numeric as revenue
    from public.order_items oi
    join public.orders o on o.id = oi.order_id
    where o.order_status::text not in ('cancelled', 'returned', 'refunded')
    group by oi.product_id, oi.product_name_snapshot
    order by sold_qty desc
    limit 5
  ) t;

  return jsonb_build_object(
    'total_orders', v_total_orders,
    'pending_orders', v_pending_orders,
    'processing_orders', v_processing_orders,
    'delivered_orders', v_delivered_orders,
    'revenue', v_gross_revenue,
    'gross_revenue', v_gross_revenue,
    'collected_revenue', v_collected_revenue,
    'out_of_stock_count', v_out_of_stock,
    'low_stock_count', v_low_stock,
    'top_products', v_top_products
  );
end;
$$;

create or replace function public.admin_get_revenue_series(p_days integer default 14)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_days integer := greatest(7, least(coalesce(p_days, 14), 60));
  v_rows jsonb;
begin
  if not public.is_staff_or_above() then
    raise exception 'FORBIDDEN: Bạn không có quyền xem biểu đồ doanh thu.';
  end if;

  select coalesce(jsonb_agg(r order by r.day), '[]'::jsonb) into v_rows
  from (
    select
      gs::date as day,
      count(o.id)::integer as orders_count,
      coalesce(sum(case when o.order_status::text not in ('cancelled', 'returned', 'refunded') then o.total_amount else 0 end), 0)::numeric as gross_revenue,
      coalesce(sum(case when o.payment_status::text = 'paid' then o.total_amount else 0 end), 0)::numeric as collected_revenue
    from generate_series(current_date - (v_days - 1), current_date, interval '1 day') as gs
    left join public.orders o
      on (o.created_at at time zone 'Asia/Ho_Chi_Minh')::date = gs::date
    group by gs::date
  ) r;

  return v_rows;
end;
$$;
