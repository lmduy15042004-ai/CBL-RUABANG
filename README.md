# Cỏ Ba Lá · Phiên bản GitHub Pages + Supabase (Đăng nhập theo thành viên)

Phiên bản này chạy **100% trên GitHub Pages** và dùng **Supabase Auth + Storage + Realtime** để mỗi thành viên đăng nhập bằng tài khoản riêng, tải tài liệu lên cho cả nhóm cùng xem và chỉ người đăng mới có quyền xóa tệp của mình.

## Bước 1: Thiết lập Supabase (miễn phí, ~3 phút)
1. Đăng nhập [Supabase](https://supabase.com/) và bấm **New project**.
2. Vào **SQL Editor → New query**, dán toàn bộ nội dung file `supabase-setup.sql` và bấm **Run**.
3. *(Khuyên dùng cho nhóm học tập)* Vào **Authentication → Providers → Email**, tắt mục **Confirm email** nếu muốn thành viên đăng ký xong là đăng nhập được ngay mà không cần chờ email xác thực.
4. Vào **Project Settings → API**, sao chép **Project URL** và **anon public key**.

## Bước 2: Điền cấu hình vào website
Mở file `supabase-config.js` và thay thế 2 dòng:
```js
window.CO_BA_LA_SUPABASE = {
  url: 'https://YOUR_PROJECT_ID.supabase.co',
  anonKey: 'YOUR_SUPABASE_ANON_KEY',
  bucket: 'cobala-files'
};
```

## Bước 3: Đẩy lên GitHub Pages
1. Tạo repository mới trên GitHub và tải toàn bộ các file trong thư mục này lên nhánh `main` (để `index.html` ở ngoài cùng).
2. Vào **Settings → Pages → Build and deployment**, chọn **Deploy from a branch**, nhánh `main`, thư mục `/ (root)` → bấm **Save**.

## Bước 4: Cập nhật các phiên bản sau (tự động xóa cache)
Mỗi khi chỉnh sửa code đẩy lên GitHub, tăng số phiên bản trong `version.json` và thẻ `<meta name="app-version">` + `?v=...` trong `index.html` (ví dụ `1.0.0` → `1.0.1`). Trình duyệt đang mở sẽ tự báo **"Đã có phiên bản mới — Cập nhật ngay"**.
