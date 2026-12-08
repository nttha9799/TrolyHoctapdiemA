# StudyOS — Trợ lý Học tập & Phòng thi Cá nhân cho Sinh viên Điều dưỡng (PWA)

> **StudyOS** là ứng dụng web cá nhân (Progressive Web App — PWA) giao diện **Hồng dịu mắt (Soft Blossom Rose)**, tối ưu cho **nữ sinh viên ngành Điều dưỡng** trên **Laptop** và **iPad Mini 7 (Apple Pencil)** với **chi phí vận hành 0 USD/tháng**.

---

## 1. Tổng quan & Điểm nổi bật (v1.1 Nursing Edition)

StudyOS kết nối chặt chẽ mọi học liệu theo cấu trúc **Môn học → Chương (`chapter_id`)** với ngôn ngữ đơn giản, thân thiện cho người không rành công nghệ:

- **Lịch học, Đi viện & Mốc Kỳ thi (`course_milestones`):** Hỗ trợ buổi *Lý thuyết*, *Thực hành (Tiền lâm sàng)*, *Đi lâm sàng (Bệnh viện)*; ngoại lệ đổi phòng/học bù/nghỉ; tự động nén lịch ôn khi sát ngày thi (`<= 14 ngày`) và nút **"Giãn lịch ôn"** 1 chạm khi quá hạn.
- **Thư viện Giáo trình PDF Offline-First & Góc học bài:**
  - Trình xem PDF (`react-pdf` / `pdfjs-dist`) hỗ trợ highlight 3 màu, ghim ghi chú và cắt vùng ảnh.
  - Tự động lưu PDF ngoại tuyến vào **IndexedDB** (tối đa ~300 MB) để mở tức thì khi mất mạng.
  - Sổ ghi chú **TipTap** tích hợp **bộ gõ công thức trực quan `MathLive`** (`fx Công thức` với nút mẫu y khoa `□/□`, `O₂`, `Na⁺`, `°C`, `mmHg` — không lộ mã kỹ thuật) và nút 1 chạm **`+ Bảng kiểm quy trình`** (OSCE); **Trang viết tay Apple Pencil (Excalidraw)** có chế độ chỉ vẽ bằng bút và nút **`Thêm ô che nhãn`** giải phẫu.
- **Tìm kiếm toàn cục (`Cmd/Ctrl + K`) & Chụp nhanh bài giảng 1 chạm:** Quét xuyên suốt Ghi chú, Highlight PDF, Cần hỏi lại, Đề cương, Câu hỏi; chụp ảnh trên iPad tự nhận đúng môn đang học để dán vào trang viết tay hoặc lưu Cần hỏi lại.
- **Phòng thi Giả lập & Ca lâm sàng Tự luận (`open_ended`):** Hỗ trợ trắc nghiệm + câu hỏi Tự luận / Tình huống ca bệnh giải nháp bằng Apple Pencil và tự chấm (`Đúng hết` / `Thiếu ý` / `Chưa nhớ`), thống kê chương yếu `< 60%` và Sổ tay Câu sai.
- **Điều hướng kiểu Mobile:** Nút Quay lại + đồng bộ nút Back đóng hộp thoại/giấy nháp; thanh Header & Footer tự ẩn khi cuộn đọc xuống và hiện lại khi vuốt ngược lên (kiểu Facebook).

### Kiến trúc hạ tầng 0 đồng

| Thành phần | Dịch vụ miễn phí | Vai trò trong StudyOS |
| :--- | :--- | :--- |
| **Hosting, BFF & Cron** | **Vercel Hobby** (0 USD) | Chạy Next.js 15 App Router, API Proxy cho Google Drive (tránh CORS), proxy Gemini API, gửi Web Push và chạy Cron Job lúc **18:00 hàng ngày (UTC+7)**. |
| **Database & Auth** | **Supabase Free** (500 MB DB) | Lưu metadata siêu nhẹ (lịch học, ghi chú, Excalidraw JSON, câu hỏi, lịch sử thi) và xác thực người dùng với **Row Level Security (RLS)** trên toàn bộ 17 bảng. |
| **Lưu trữ PDF & Ảnh** | **Google Drive cá nhân** (15 GB+) | Lưu toàn bộ file PDF giáo trình và ảnh cắt Snapshot trong thư mục riêng `StudyOS_Library` qua scope tối thiểu `drive.file`. |
| **AI tạo đề & đề cương** | **Dual-Mode Free AI** (0 USD) | **Mode 1:** Dùng Free API Key từ Google AI Studio (`@google/genai`).<br>**Mode 2 (Smart Prompt Bridge):** Không cần API key — sinh Master Prompt chuẩn xác để copy sang `gemini.google.com` hoặc bất kỳ web AI miễn phí nào, sau đó dán JSON kết quả vào StudyOS (validate chặt bằng Zod + duyệt bản nháp). |

---

## 2. Chạy nhanh Local với Demo Mode (Không cần API Key)

Bạn có thể trải nghiệm toàn bộ giao diện StudyOS ngay lập tức với dữ liệu mẫu đại học Việt Nam mà **không cần cấu hình Supabase, Google Cloud hay Gemini API Key**.

### Yêu cầu môi trường

- **Node.js** `>= 20.x` (khuyên dùng bản LTS mới nhất)
- **npm** đi kèm Node.js

### Các bước chạy nhanh

1. **Cài đặt dependencies** (lệnh `postinstall` sẽ tự động chạy `scripts/copy-pdf-worker.mjs` để copy `pdf.worker.min.mjs` vào `public/`):

   ```bash
   npm install
   ```

2. **Tạo file `.env.local` từ `.env.example` và bật Demo Mode:**

   - Trên **Windows PowerShell**:
     ```powershell
     Copy-Item .env.example .env.local
     ```
   - Trên **macOS / Linux**:
     ```bash
     cp .env.example .env.local
     ```

   Mở `.env.local` và đặt:

   ```env
   NEXT_PUBLIC_DEMO_MODE=true
   ```

3. **Khởi động server phát triển:**

   ```bash
   npm run dev
   ```

4. Truy cập [http://localhost:3000](http://localhost:3000) (hoặc bấm nút **Dùng thử Demo Mode** tại `/login`). Dữ liệu Demo được lưu tạm trên trình duyệt (`localStorage` / `IndexedDB`) và có sẵn giáo trình mẫu `/sample-textbook.pdf`.

---

## 3. Cấu hình Supabase (Database & Auth)

Để đồng bộ dữ liệu thật giữa Laptop và iPad Mini 7, hãy tạo một project miễn phí trên [Supabase](https://supabase.com/).

### 3.1. Chạy Migration tạo Schema & RLS

1. Vào **Supabase Dashboard** → chọn project của bạn → mở **SQL Editor**.
2. Chạy lần lượt 2 file migration:
   - `supabase/migrations/0001_initial_schema.sql` (17 bảng gốc + RLS).
   - `supabase/migrations/0002_v1_1_nursing_milestones.sql` (thêm `open_ended` cho câu hỏi tự luận, bảng `course_milestones` + RLS, và mặc định màu hồng `rose` / `🩺`).
3. Kiểm tra lại trong **Table Editor** xem đã có đủ **18 bảng** và toàn bộ bảng đều đã bật **RLS Enabled**.

### 3.2. Lấy thông tin kết nối API

Vào **Project Settings → API** và điền vào `.env.local`:

- `NEXT_PUBLIC_SUPABASE_URL` ← **Project URL**
- `NEXT_PUBLIC_SUPABASE_ANON_KEY` ← **Project API keys → `anon` (`public`)**
- `SUPABASE_SERVICE_ROLE_KEY` ← **Project API keys → `service_role` (`secret`)** *(chỉ dùng phía server cho Vercel Cron `/api/cron/daily-notify`, tuyệt đối không gắn tiền tố `NEXT_PUBLIC_` hay để lộ ra client)*.

Đặt lại `NEXT_PUBLIC_DEMO_MODE=false` khi muốn dùng tài khoản thật.

### 3.3. Bật Email/Password & Google OAuth trong Supabase Auth

1. Vào **Authentication → Sign In / Providers**:
   - **Email:** Đảm bảo **Enable Email provider** đang bật. *(Khi test cá nhân, bạn có thể tắt tạm "Confirm email" nếu muốn đăng nhập ngay không cần chờ email xác thực, hoặc giữ bật cho an toàn).*
   - **Google:** Bật **Google provider**, dán **Client ID** và **Client Secret** từ Google Cloud Console (xem Mục 4).
2. Vào **Authentication → URL Configuration**:
   - **Site URL:**
     - Khi chạy local: `http://localhost:3000`
     - Khi deploy Vercel: `https://<ten-project>.vercel.app`
   - **Redirect URLs:** Thêm cả hai URL để đăng nhập mượt trên cả máy cá nhân và bản production:
     - `http://localhost:3000/**`
     - `https://<ten-project>.vercel.app/**`

---

## 4. Cấu hình Google Cloud Console (Google Drive `drive.file` & OAuth)

StudyOS sử dụng Google OAuth ở **hai luồng độc lập**:
1. **Đăng nhập ứng dụng (qua Supabase Auth)** — callback về Supabase (`https://<project-ref>.supabase.co/auth/v1/callback`).
2. **Kết nối Google Drive trong Cài đặt StudyOS** — callback về chính Next.js (`/api/drive/callback`) để lưu `refresh_token` đã mã hóa AES-256-GCM và tự tạo thư mục `StudyOS_Library`.

### Các bước thiết lập trên [Google Cloud Console](https://console.cloud.google.com/)

1. **Tạo Project & Bật Google Drive API:**
   - Tạo project mới (VD: `StudyOS Personal`).
   - Vào **APIs & Services → Library** → tìm **Google Drive API** → bấm **Enable**.

2. **Cấu hình OAuth Consent Screen (Rất quan trọng để không mất token sau 7 ngày):**
   - Vào **APIs & Services → OAuth consent screen** (hoặc **Google Auth Platform → Branding / Audience**).
   - Chọn **User Type**: **External** (nếu dùng tài khoản Gmail cá nhân `@gmail.com`), điền tên ứng dụng (`StudyOS`) và email hỗ trợ.
   - **Scopes:** Chỉ thêm duy nhất scope tối thiểu:
     ```text
     https://www.googleapis.com/auth/drive.file
     ```
     *(Scope `drive.file` chỉ cho phép StudyOS đọc/ghi các file và thư mục `StudyOS_Library` do chính StudyOS tạo ra, không đụng tới các file cá nhân khác trên Drive và **không yêu cầu Google xét duyệt phức tạp**).*
   - **Publishing status (Trạng thái xuất bản):**
     - Bấm **Publish App** để chuyển sang trạng thái **In Production** (hoặc dùng chế độ Personal / Workspace Internal nếu có tài khoản Google Workspace).
     - > **Cảnh báo quan trọng:** Nếu để ở trạng thái **Testing**, Google sẽ **tự động thu hồi `refresh_token` sau mỗi 7 ngày**, khiến bạn phải kết nối lại Google Drive hàng tuần. Chuyển sang **In Production** và chỉ giữ scope `https://www.googleapis.com/auth/drive.file` giúp kết nối Drive hoạt động ổn định lâu dài.

3. **Tạo OAuth 2.0 Client ID:**
   - Vào **APIs & Services → Credentials → Create Credentials → OAuth client ID → Web application**.
   - Trong **Authorized redirect URIs**, thêm đủ các URI sau:
     - Cho Google Drive trên local:
       `http://localhost:3000/api/drive/callback`
     - Cho Google Drive trên Vercel production:
       `https://<ten-project>.vercel.app/api/drive/callback`
     - *(Nếu dùng Google OAuth để đăng nhập Supabase Auth)* thêm thêm callback URL của Supabase:
       `https://<supabase-project-ref>.supabase.co/auth/v1/callback`
   - Copy **Client ID** và **Client Secret** điền vào `.env.local`:
     ```env
     GOOGLE_CLIENT_ID=your-client-id.apps.googleusercontent.com
     GOOGLE_CLIENT_SECRET=your-client-secret
     GOOGLE_REDIRECT_URI=http://localhost:3000/api/drive/callback
     ```
   - *(Khi lên Vercel production, nhớ đổi `GOOGLE_REDIRECT_URI` thành `https://<ten-project>.vercel.app/api/drive/callback`).*

---

## 5. Sinh Khóa Mã hóa, Web Push VAPID & Cron Secret

### 5.1. Sinh `APP_ENCRYPTION_SECRET` (32-byte hex)

Biến này dùng để mã hóa **AES-256-GCM** cho `refresh_token` Google Drive và Gemini API Key (nếu bật đồng bộ) trước khi lưu vào bảng `user_settings`.

Chạy lệnh sau trong terminal (Windows PowerShell hoặc macOS/Linux):

```bash
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

Dán chuỗi hex 64 ký tự thu được vào `APP_ENCRYPTION_SECRET`.

### 5.2. Sinh Web Push VAPID Keys (`web-push`)

Dùng để gửi thông báo nhắc học/ôn tập về iPad Mini 7 và Desktop qua Service Worker (`src/app/sw.ts`):

```bash
npx web-push generate-vapid-keys
```

Điền kết quả vào `.env.local`:

```env
NEXT_PUBLIC_VAPID_PUBLIC_KEY=<Public Key vừa sinh>
VAPID_PRIVATE_KEY=<Private Key vừa sinh>
VAPID_SUBJECT=mailto:email-cua-ban@gmail.com
```

> **Lưu ý:** Ở môi trường `development` (`npm run dev`), `next.config.ts` tắt Service Worker (`disable: process.env.NODE_ENV === "development"`). Để kiểm thử Web Push và chế độ Offline PWA ở local, hãy chạy bản build production: `npm run build` rồi `npm run start`.

### 5.3. Sinh `CRON_SECRET`

Biến này bảo vệ endpoint `/api/cron/daily-notify` bằng header `Authorization: Bearer <CRON_SECRET>`. Bạn nên sinh một chuỗi ngẫu nhiên đủ mạnh:

```bash
node -e "console.log(require('crypto').randomBytes(24).toString('hex'))"
```

Dán vào biến `CRON_SECRET` (cả ở `.env.local` nếu test local và trên **Vercel Environment Variables**).

---

## 6. Deploy lên Vercel Hobby & Cấu hình Cron Keep-Alive

### 6.1. Deploy lên Vercel

1. Push mã nguồn lên GitHub/GitLab/Bitbucket (đảm bảo **không commit** file `.env.local`).
2. Đăng nhập [Vercel](https://vercel.com/) bằng tài khoản miễn phí (**Hobby Plan**) → **Add New Project** → chọn repository `StudyOS`.
3. Trong phần **Environment Variables**, khai báo đầy đủ toàn bộ các biến từ `.env.example`:
   - `NEXT_PUBLIC_SUPABASE_URL`
   - `NEXT_PUBLIC_SUPABASE_ANON_KEY`
   - `SUPABASE_SERVICE_ROLE_KEY`
   - `NEXT_PUBLIC_DEMO_MODE` (`false`)
   - `GOOGLE_CLIENT_ID`
   - `GOOGLE_CLIENT_SECRET`
   - `GOOGLE_REDIRECT_URI` (`https://<ten-project>.vercel.app/api/drive/callback`)
   - `APP_ENCRYPTION_SECRET`
   - `NEXT_PUBLIC_VAPID_PUBLIC_KEY`
   - `VAPID_PRIVATE_KEY`
   - `VAPID_SUBJECT`
   - `CRON_SECRET`
4. Bấm **Deploy**. Vercel sẽ tự chạy `npm install` (`postinstall` copy `pdf.worker.min.mjs`) và `npm run build`.
5. Sau khi deploy xong, nhớ cập nhật lại **Site URL** trong Supabase Auth và **Authorized redirect URIs** trên Google Cloud Console khớp với domain `.vercel.app` thực tế của bạn.

### 6.2. Vercel Cron 18:00 VN & Tự động Keep-Alive Supabase

File `vercel.json` đã cấu hình sẵn lịch chạy tự động cho Vercel Hobby:

```json
{
  "crons": [
    {
      "path": "/api/cron/daily-notify",
      "schedule": "0 11 * * *"
    }
  ]
}
```

- **Thời gian chạy:** `0 11 * * *` (11:00 UTC) tương ứng **18:00 hàng ngày theo giờ Việt Nam (UTC+7)** — đúng ngưỡng 1 lần/ngày của gói Vercel Hobby.
- **Tác vụ tự động của `/api/cron/daily-notify`:**
  1. **Keep-Alive Supabase Free:** Thực hiện truy vấn nhẹ lên bảng `user_settings`, giúp project Supabase Free luôn có hoạt động mỗi ngày và **tránh bị tự động pause sau 7 ngày không truy cập**.
  2. **Chuẩn bị bài cho ngày mai:** Quét thời khóa biểu ngày hôm sau (tính cả tuần chẵn/lẻ và ngoại lệ) để tạo/cập nhật `prep_checklists`.
  3. **Gửi Web Push Notification:** Gửi nhắc nhở về các buổi học ngày mai và các chương đến hạn ôn tập Ebbinghaus hôm nay tới các thiết bị đã đăng ký Push.
- Khi biến `CRON_SECRET` được thiết lập trên Vercel, Vercel Cron sẽ tự động đính kèm header `Authorization: Bearer <CRON_SECRET>` khi gọi endpoint này.

---

## 7. Cài đặt PWA & Dùng với Apple Pencil trên iPad Mini 7

Safari trên iPadOS hỗ trợ cài StudyOS như một ứng dụng độc lập (`display: "standalone"` trong `public/manifest.json`) và hỗ trợ Web Push Notification khi đã thêm vào Màn hình chính:

1. Mở trình duyệt **Safari** trên **iPad Mini 7** và truy cập domain Vercel của StudyOS (bắt buộc là HTTPS).
2. Đăng nhập tài khoản của bạn.
3. Chạm vào biểu tượng **Chia sẻ (Share)** trên thanh địa chỉ Safari → chọn **Thêm vào MH chính (Add to Home Screen)** → bấm **Thêm (Add)**.
4. Đóng Safari và mở **StudyOS** từ biểu tượng trên Màn hình chính (ứng dụng sẽ chạy toàn màn hình không còn thanh địa chỉ trình duyệt).
5. Vào mục **Cài đặt** trong app để:
   - Bấm **Kết nối Google Drive** (cấp quyền `drive.file` để lưu/đọc giáo trình PDF).
   - Bật **Thông báo đẩy (Web Push)** để nhận nhắc học lúc 18:00 hàng ngày ngay trên iPadOS.
   - Khi mở không gian học liệu `< 1024px`, sử dụng thanh chuyển nhanh `[PDF]` | `[Ghi chú]` | `[Bảng vẽ Pencil]` và bật chế độ **Chỉ vẽ bằng bút (Pencil-Only)** trên Excalidraw để chống tì tay khi viết bằng Apple Pencil.

---

## 8. Lệnh kiểm tra & phát triển thường dùng

| Lệnh | Mục đích |
| :--- | :--- |
| `npm run dev` | Chạy local development server (`http://localhost:3000`) |
| `npm run typecheck` | Kiểm tra lỗi TypeScript (`tsc --noEmit`) |
| `npm run lint` | Kiểm tra ESLint (`next lint`) |
| `npm run test` | Chạy unit test bằng Vitest (`vitest run`) |
| `npm run build` | Copy PDF worker và build bản production Next.js + Serwist SW |
| `npm run start` | Chạy bản production vừa build để test PWA/Service Worker local |
