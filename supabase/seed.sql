-- Gacha Charm — Seed Data (idempotent)
-- Safe to run once after migrations 001, 002, 003.

-- Store settings (single row id = 1)
insert into public.store_settings (
  id, announcement, shipping_fee, free_ship_threshold,
  vietqr_bank_id, vietqr_bank_name, vietqr_account_no, vietqr_account_name,
  shipping_policy, contact_email
) values (
  1,
  'BỘ SƯU TẬP MÓC KHÓA GACHA & SIÊU NHÂN',
  25000,
  250000,
  '', -- Điền mã ngân hàng VietQR (vd: MB, VCB, TCB, ACB) trong Admin -> Cài đặt
  '',
  '', -- Điền số tài khoản ngân hàng thật
  '', -- Điền tên chủ tài khoản không dấu in hoa
  'Giao hàng toàn quốc 2-5 ngày làm việc. Miễn phí vận chuyển cho đơn từ 250.000₫. Đổi mới miễn phí trong 7 ngày nếu lỗi in ấn hoặc nứt vỡ (cần video mở hộp).',
  'support@gachacharm.example'
)
on conflict (id) do nothing;

-- Categories
insert into public.categories (name, slug, description, sort_order, is_active) values
  ('Game Gacha', 'gacha', 'Móc khóa acrylic từ Genshin Impact, Honkai: Star Rail và các tựa game gacha.', 1, true),
  ('Siêu nhân / Tokusatsu', 'hero', 'Móc khóa Kamen Rider, Super Sentai sắc nét.', 2, true)
on conflict (slug) do nothing;

-- Products (4 Gacha Charm defaults priced at 25,000 VND)
with cat_gacha as (select id from public.categories where slug = 'gacha'),
     cat_hero  as (select id from public.categories where slug = 'hero')
insert into public.products (
  sku, name, slug, description, specs, price, sale_price,
  category_id, series, badge, bg_color, tags, is_featured, status
) values
  (
    'GC-FUR-01',
    'Móc khóa Furina',
    'furina',
    'Móc khóa chibi Furina phong cách acrylic trong suốt với mũ chóp lễ phục và viền cắt sắc nét.',
    array['Chất liệu: Acrylic trong suốt dày 3mm, in 2 mặt', 'Kích thước charm: khoảng 6 × 4.5 cm', 'Khoen tròn hợp kim mạ bạc chắc chắn'],
    25000, null,
    (select id from cat_gacha), 'Genshin Impact', 'MỚI', '#CAC4FA',
    array['moc-cap', 'moc-dien-thoai', 'qua-tang'], true, 'active'
  ),
  (
    'GC-KAF-01',
    'Móc khóa Kafka',
    'kafka',
    'Phiên bản Kafka sắc sảo trong tà áo khoác đỏ rượu và kính râm đặc trưng, phù hợp treo balo hoặc chìa khóa.',
    array['Chất liệu: Acrylic trong suốt dày 3mm, chống xước', 'Kích thước charm: khoảng 6.5 × 4.2 cm', 'Màu sắc bám sát minh họa chibi gốc'],
    25000, null,
    (select id from cat_gacha), 'Honkai: Star Rail', null, '#F8C9DC',
    array['moc-cap', 'moc-chia-khoa', 'qua-tang'], true, 'active'
  ),
  (
    'GC-KRW-01',
    'Móc khóa Kamen Rider W',
    'kamen-rider-w',
    'CycloneJoker với tông xanh đen đối xứng, khăn choàng bay và mắt kép đỏ nổi bật trong lớp cắt acrylic dày.',
    array['Chất liệu: Acrylic cao cấp dày 3mm, ép viền mịn', 'Kích thước charm: khoảng 6.2 × 4.8 cm', 'Móc khóa vòng kép hạn chế tuột khi di chuyển'],
    25000, null,
    (select id from cat_hero), 'Kamen Rider', 'BÁN CHẠY', '#C9EBCD',
    array['moc-chia-khoa', 'moc-cap'], true, 'active'
  ),
  (
    'GC-GKR-01',
    'Móc khóa Gokai Red',
    'gokai-red',
    'Đội trưởng hải tặc đỏ rực từ Kaizoku Sentai Gokaiger với dáng đứng tự tin và chi tiết mũ hải tặc rõ nét.',
    array['Chất liệu: Acrylic trong suốt dày 3mm, in UV bền màu', 'Kích thước charm: khoảng 6 × 4.5 cm', 'Phù hợp sưu tầm theo bộ hoặc làm quà tặng fan Tokusatsu'],
    25000, null,
    (select id from cat_hero), 'Super Sentai', null, '#F6D2B9',
    array['moc-chia-khoa', 'moc-dien-thoai', 'qua-tang'], true, 'active'
  )
on conflict (slug) do nothing;

-- Product Gallery Images (using existing SVG assets; replace with uploaded Storage URLs in Admin)
do $$
declare
  v_rec record;
  v_img text;
begin
  for v_rec in
    select id, slug from public.products where slug in ('furina', 'kafka', 'kamen-rider-w', 'gokai-red')
  loop
    if not exists (select 1 from public.product_images where product_id = v_rec.id) then
      v_img := 'assets/illustrations/' || v_rec.slug || '.svg';
      insert into public.product_images (product_id, image_url, sort_order, media_type) values
        (v_rec.id, v_img, 0, 'image'),
        (v_rec.id, 'assets/illustrations/gallery/spec-acrylic.svg', 1, 'image'),
        (v_rec.id, 'assets/illustrations/gallery/spec-clasp.svg', 2, 'image'),
        (v_rec.id, 'assets/illustrations/gallery/spec-pack.svg', 3, 'image');
    end if;
  end loop;
end $$;

-- Initial Inventory (10 each, no variants yet — admin can add optional color variants anytime)
insert into public.inventory (product_id, variant_id, quantity, reserved_quantity)
select p.id, null, 10, 0
from public.products p
where p.slug in ('furina', 'kafka', 'kamen-rider-w', 'gokai-red')
  and not exists (select 1 from public.inventory i where i.product_id = p.id and i.variant_id is null);

-- Sample Coupon (optional for testing checkout discounts)
insert into public.coupons (code, discount_type, discount_value, min_order_amount, usage_limit, is_active)
values ('GACHA10K', 'fixed', 10000, 50000, 100, true)
on conflict (code) do nothing;
