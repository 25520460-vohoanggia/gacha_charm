# Hướng dẫn thiết lập Supabase, Google OAuth, Owner & Deploy Vercel

## 1. Tạo Supabase project
1. Đăng nhập https://supabase.com → **New project**.
2. Chọn Region gần Việt Nam (ví dụ: **Singapore** `ap-southeast-1`).
3. Lưu database password ở nơi an toàn (không đưa vào code hoặc prompt).
4. Vào **Project Settings → API** và ghi lại 2 giá trị **công khai**:
   - `Project URL` (`SUPABASE_URL`)
   - `anon` / `publishable` key (`SUPABASE_ANON_KEY`)
   - **Tuyệt đối không** sao chép `service_role` key vào frontend!

## 2. Chạy SQL Migration & Seed Data
Mở **SQL Editor** trong Supabase Dashboard và chạy lần lượt theo đúng thứ tự:
1. `supabase/migrations/001_initial_schema.sql`
2. `supabase/migrations/002_rls_and_functions.sql`
3. `supabase/migrations/003_storage_buckets.sql`
4. `supabase/seed.sql`

## 3. Cấu hình Google OAuth
1. Vào **Google Cloud Console → Credentials → OAuth 2.0 Client ID**:
   - Thêm Authorized Redirect URI từ Supabase (hiển thị tại **Supabase → Authentication → Providers → Google**, dạng `https://<project-ref>.supabase.co/auth/v1/callback`).
2. Vào **Supabase → Authentication → Providers → Google**:
   - Bật **Enable Sign in with Google**.
   - Dán `Client ID` và `Client Secret` **trực tiếp vào Supabase Dashboard** (không đặt secret trong code frontend).
   - *(Lưu ý: nếu Client Secret cũ từng xuất hiện trong ảnh chụp màn hình trước đây, hãy bấm **Reset Secret** trên Google Cloud Console trước khi dán.)*
3. Vào **Supabase → Authentication → URL Configuration**:
   - Site URL: domain deploy (vd: `https://gacha-charm.vercel.app`)
   - Redirect URLs: thêm `http://localhost:4173/**` và `https://your-domain.vercel.app/**`.

## 4. Thiết lập tài khoản Owner an toàn (KHÔNG hardcode trong frontend)
1. Mở website và bấm **Đăng nhập bằng Google** bằng email chủ shop (một lần để trigger `on_auth_user_created` tạo bản ghi trong `public.profiles`).
2. Mở **Supabase → SQL Editor** và chạy:
   ```sql
   select public.bootstrap_owner_by_email('email-chu-shop@gmail.com');
   ```
   *(Hàm này đã bị `revoke` khỏi `anon` và `authenticated`, chỉ chạy được trong SQL Editor / `service_role`.)*
3. Tải lại `admin.html` → tài khoản đó sẽ vào được đầy đủ 7 tab quản trị với vai trò **`owner`**.

## 5. Chạy thử local với Supabase thật
```powershell
Copy-Item env.js.example env.js
```
Mở `env.js` (đã nằm trong `.gitignore`) và điền `SUPABASE_URL` cùng `SUPABASE_ANON_KEY` công khai.

## 6. Triển khai lên Vercel
1. Đưa nhánh code lên GitHub và import repo vào **Vercel**.
2. Trong **Vercel → Project Settings → Environment Variables**, thêm:
   - `SUPABASE_URL` = Project URL của bạn
   - `SUPABASE_ANON_KEY` = public anon/publishable key
3. Vercel tự chạy `buildCommand`: `node scripts/generate-env.mjs` để tạo `env.js` lúc build (có bộ kiểm tra tự chặn nếu lỡ dán `service_role` key!).

## 7. Cấu hình VietQR & Edge Function webhook (tùy chọn tự động hóa)
- **Thủ công (dùng được ngay)**: Vào `admin.html` → tab **Cài đặt** → điền `Mã ngân hàng VietQR` (vd: `MB`, `VCB`, `ACB`, `TCB`), `Số tài khoản`, `Tên chủ tài khoản`. Sau khi nhận tiền, vào **Đơn hàng** → bấm **✓ Xác nhận đã thanh toán**.
- **Tự động qua webhook (nâng cao)**:
  ```powershell
  supabase functions deploy vietqr-webhook
  supabase secrets set VIETQR_WEBHOOK_SECRET=chuoi-bi-mat-ngau-nhien
  ```
  Trỏ dịch vụ đối soát (SePay / Casso / PayOS) về endpoint function kèm header `x-webhook-secret`.
