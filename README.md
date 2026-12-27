# Gacha Charm — Website Thương Mại Điện Tử Neo-Brutalism (Supabase-Ready)

Cửa hàng móc khóa acrylic sưu tầm (Genshin Impact, Honkai: Star Rail, Kamen Rider, Super Sentai) giữ trọn phong cách **Neo-Brutalism** (`#FFF8E7`, `#D9F93B`, `#B89CF6`, viền đen dày, bóng đổ cứng, `Be Vietnam Pro` + `Inter`).

## Đã hoàn thiện trong bản nâng cấp v2.0
1. **Backend & Database Supabase đầy đủ (`supabase/`)**:
   - `migrations/001_initial_schema.sql`: **17 bảng PostgreSQL** (`profiles`, `user_roles`, `addresses`, `categories`, `products`, `product_images`, `product_variants`, `inventory`, `inventory_logs`, `coupons`, `orders`, `order_items`, `payments`, `order_status_history`, `store_settings`, `audit_logs`, `cart_items`) có FK, unique, CHECK constraint và index.
   - `migrations/002_rls_and_functions.sql`: RBAC (`customer`, `staff`, `manager`, `owner`), **RLS bật trên toàn bộ bảng**, trigger tạo profile, và các **RPC transaction an toàn**:
     - `create_order` (server tự lấy giá/tính ship/giảm giá, khóa tồn kho `FOR UPDATE`, hỗ trợ `idempotency_key` chống đặt trùng).
     - `cancel_order_by_customer`, `admin_update_order_status` (máy trạng thái 7 bước + hoàn kho an toàn), `admin_confirm_payment`, `admin_adjust_inventory`, `admin_set_user_role` (Owner only), `get_admin_dashboard_stats`, `bootstrap_owner_by_email` (SQL-only).
   - `migrations/003_storage_buckets.sql`: bucket `product-media` công khai đọc, chỉ Manager/Owner upload/xóa.
   - `seed.sql`: dữ liệu mẫu 4 sản phẩm (`25.000₫`), danh mục, ảnh gallery, tồn kho `10`, mã giảm giá `GACHA10K`.
   - `functions/vietqr-webhook/index.ts`: Edge Function sẵn sàng cho đối soát ngân hàng tự động.
2. **Bảo mật & Cấu hình biến môi trường**:
   - **Đã gỡ toàn bộ kiểm tra email chủ shop cứng ở frontend** và **tắt đăng nhập giả lập**.
   - **Không có secret nào trong repo** (`scripts/generate-env.mjs` tự chặn build nếu lỡ dán `service_role` JWT hoặc `sb_secret_*`).
   - Hỗ trợ `.env.example`, `env.js.example` (`env.js` nằm trong `.gitignore`), `vercel.json` kèm security headers.
3. **Frontend tích hợp `supabase-client.js` (honest unconfigured mode)**:
   - **Trang chủ (`index.html`)**: Hero, danh mục, Mega Menu `Móc khóa ▾`, khu vực chất liệu & tiêu chuẩn, giỏ hàng khóa nền, **Checkout 3 màn hình / 5 bước** (SĐT VN, địa chỉ 2 cấp tỉnh/xã, **COD / VietQR**, mã giảm giá, kiểm tra đơn, idempotency), theo dõi đơn hàng 7 trạng thái & hủy đơn.
   - **Trang danh mục (`category.html`)**: Giữ giao diện tối giản, thêm **tìm kiếm, lọc series, lọc khoảng giá, chỉ còn hàng**, sắp xếp, giữ nguyên nút `←` mobile.
   - **Trang sản phẩm (`product.html`)**: Gallery 3–5 ảnh + video + zoom lightbox, hiển thị **SKU**, giá khuyến mãi/gốc, tồn kho thật, biến thể màu (ẩn khi `< 2` màu).
   - **Trang quản trị (`admin.html`)**: **7 tab thực tế** (Tổng quan, Sản phẩm + upload Storage, Đơn hàng + xác nhận thanh toán, Kho hàng + lịch sử, Khách hàng & Vai trò Owner-only, Cài đặt VietQR/ship, Audit Log).

## Hướng dẫn cấu hình & triển khai
Xem chi tiết từng bước tại [docs/SETUP_SUPABASE.md](docs/SETUP_SUPABASE.md).

## Chưa thể tự kích hoạt / Giới hạn hiện tại (Trung thực)
- Dự án hiện chưa được gắn `SUPABASE_URL` và `SUPABASE_ANON_KEY` thật của bạn nên chạy ở **chế độ xem mẫu trung thực** (hiển thị thanh thông báo cần cấu hình Supabase; **chưa cho phép đăng nhập giả hoặc tạo đơn giả**).
- Các kịch bản kiểm thử trực tiếp trên database thật (2 khách cùng mua món cuối, token hết hạn thật, Google OAuth redirect, upload ảnh Storage, xác nhận VietQR/COD từ tài khoản Owner) **chỉ có thể hoàn tất sau khi bạn tạo project Supabase và chạy migration**. Do đó **website chưa sẵn sàng bán hàng thật** cho đến khi hoàn thành các bước cấu hình trong `docs/SETUP_SUPABASE.md` và chạy kiểm thử end-to-end trên project Supabase thật.

## Kiểm thử tự động
```powershell
npm test
```
Xem kết quả chạy trực tiếp trong lịch sử bàn giao.
