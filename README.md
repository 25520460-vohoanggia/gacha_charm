# Gacha Charm

Website cửa hàng móc khóa acrylic sưu tầm (Genshin Impact, Honkai: Star Rail, Kamen Rider, Super Sentai) thiết kế theo phong cách **Neo-Brutalism**.

## Tính năng chính
- **Trang chủ (`index.html`)**: Hero banner, danh mục nổi bật, Mega Menu `Móc khóa ▾` kiểu Nike (chữ thuần, không ảnh), tìm kiếm, yêu thích, giỏ hàng khóa nền mờ, theo dõi đơn hàng (`Đã đặt hàng` → `Đang vận chuyển` → `Đang được trả lại kho` / `Đã giao`), đăng nhập Google OAuth 2.0 & sổ địa chỉ 2 cấp tỉnh/xã Việt Nam (có tìm kiếm không dấu).
- **Trang danh mục (`category.html`)**: Hiển thị riêng theo từng chủ đề (`Móc cặp / Balo`, `Móc điện thoại`, `Móc chìa khóa`, `Quà tặng`, `Game Gacha`, `Siêu nhân`, series...), ưu tiên 4 sản phẩm nổi bật (`BÁN CHẠY` / `MỚI`) và xếp mới nhất bên dưới, thanh chip đổi nhanh & sắp xếp.
- **Trang sản phẩm (`product.html`)**: Carousel 3–5 ảnh bấm sang trang + hỗ trợ chèn video (YouTube/Shorts/MP4/WebM), phóng to lightbox, tùy chọn màu sắc móc khóa (chỉ hiển thị khi có `>= 2` màu), chọn số lượng có kiểm soát tồn kho (`Số lượng không đủ`, làm xám + `Hết hàng` khi `= 0`).
- **Trang quản lý cửa hàng (`admin.html`)**: Chỉ mở cho tài khoản Google quản lý chính mặc định (`vogia0302@gmail.com`) hoặc quản lý phụ; CRUD sản phẩm (tồn kho, gallery tối đa 5 ảnh, video, màu sắc, tag chủ đề), thanh cảnh báo đỏ sản phẩm hết hàng, quản lý đơn hàng và cài đặt cửa hàng.

## Lưu ý khi triển khai lên GitHub Pages / Hosting
1. Vào **Google Cloud Console → Credentials → OAuth 2.0 Client ID** và thêm domain deploy (vd: `https://25520460-vohoanggia.github.io`) vào mục **Authorized JavaScript origins** để đăng nhập Google hoạt động.
2. Dự án hiện chạy thuần frontend (`localStorage`) để xem mẫu. Khi vận hành bán hàng thật cho nhiều khách, nên chuyển dữ liệu sản phẩm, đơn hàng và xác thực quyền quản lý sang backend (Supabase, Firebase hoặc Node.js API).
