# H-Study — Mascot & Gamification Asset Pack

Gói tài liệu và tài nguyên hoàn chỉnh cho module **Linh vật Mèo Đần Tiến Hóa** và bộ **Favicon / PWA App Icon**.

## Cấu trúc thư mục

- `GAMIFICATION_MASCOT_SPEC.md` — File đặc tả chi tiết toàn diện (nghiệp vụ, SQL Supabase, RPC chống spam 3 lớp, Proof-of-Study Check-in, 5 bậc Streak, UI/UX Laptop & iPad Mini 7) để bàn giao trực tiếp cho **Antigravity**.
- `PREVIEW_LINEUP.png` — Bảng xem trước toàn bộ 6 giai đoạn trên nền Light/Dark và bộ Icon PWA.
- `public/mascots/stage-1.png` → `stage-6.png` — 6 ảnh linh vật chuẩn 2D Indie **nền trong suốt (1024×1024px)**, đồng nhất nhân vật & tỷ lệ khung hình, dùng trực tiếp cho cả Light Mode và Dark Mode.
- `public/mascots/mascot-config.json` — File cấu hình JSON chuẩn (ngưỡng cấp độ, danh hiệu, câu thoại, animation) để frontend import thẳng.
- `public/icons/` — Đầy đủ 8 file Favicon & PWA Icon (bao gồm `favicon.ico`, `apple-touch-icon.png` 180×180 không alpha cho iPad Mini 7, `icon-maskable-512.png` vùng an toàn 78%, `icon-192.png`, `icon-512.png`, `logo-original-1024.png`).
- `assets-source/mascots-cream/` — 6 ảnh linh vật nền kem phẳng `#FAF9F6` (dùng cho slide, tài liệu hoặc chia sẻ).

## 3 bước tích hợp vào dự án Next.js

1. Giải nén và copy toàn bộ thư mục `public/` đè vào thư mục `public/` ở gốc dự án Next.js.
2. Đặt file `GAMIFICATION_MASCOT_SPEC.md` vào thư mục gốc dự án (hoặc thư mục `docs/`).
3. Ra lệnh cho Antigravity: *"Đọc kỹ `GAMIFICATION_MASCOT_SPEC.md` và cấu hình tại `public/mascots/mascot-config.json`. Chạy migration SQL tạo bảng + RPC trên Supabase, sau đó triển khai Mascot Bento Card, Mini Mascot Pill, Evolution Modal và cấu hình manifest/icons theo đúng đặc tả."*
