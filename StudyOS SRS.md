# SYSTEM SPECIFICATION (v3 — v1.1 Nursing Edition): StudyOS — Trợ lý Học tập & Phòng thi Cá nhân (PWA)

> **Mục đích tài liệu:** Đặc tả kiến trúc, nghiệp vụ, cơ sở dữ liệu, giao diện và các tính năng đã triển khai hoàn chỉnh cho **StudyOS v1.1 (Bản Hồng · Low-tech · May đo cho Sinh viên Điều dưỡng)**.
> **Mục tiêu chi phí vận hành:** **0 USD/tháng, không cần thẻ tín dụng** (Vercel Hobby + Supabase Free DB + Google Drive cá nhân 15 GB+ + Dual-Mode Free AI).

## 1. Tổng quan sản phẩm & Ràng buộc cốt lõi

### 1.1. Bối cảnh người dùng

* **Đối tượng:** Nữ sinh viên ngành Điều dưỡng (trải nghiệm thân thiện cho người không rành công nghệ / Low-tech; hỗ trợ đồng bộ tài khoản cá nhân lẫn **Chế độ dùng thử cục bộ** không cần tài khoản).
* **Thiết bị mục tiêu:**
  1. **Laptop (Desktop Web >= 1024px):** Quản lý giáo trình, tìm kiếm nhanh (`Cmd/Ctrl + K`), soạn ghi chú, thi thử có phím tắt.
  2. **iPad Mini 7 (Màn hình 8.3", ~744px dọc / ~1133px ngang, cài dưới dạng PWA qua Safari "Thêm vào Màn hình chính"):** Đọc PDF, highlight, vẽ/viết tay & che nhãn giải phẫu bằng Apple Pencil, chụp bảng/mô hình 1 chạm, điều hướng theo cử chỉ quay lại và thanh header/footer tự ẩn/hiện khi cuộn.

* **Nguyên tắc kiến trúc & Trải nghiệm Low-tech bắt buộc:**
  * **Ngôn ngữ đời thường, không lộ thuật ngữ kỹ thuật:** Xóa các thuật ngữ khó hiểu (*Ebbinghaus, LaTeX, KaTeX, Smart Prompt Bridge, BYOK, JSON, Zod, Dexie/LRU, Focus Lock, Scratchpad, Workspace, Canvas*) khỏi nhãn hiển thị; giữ nguyên các cụm quen thuộc (*Đăng nhập Google*, *Kết nối Google Drive*, *Lấy Gemini API Key*) và giữ nguyên tên model Gemini (`gemini-2.5-flash`, `gemini-2.5-pro`, `gemini-2.0-flash`).
  * **Lược bỏ mã học phần khỏi giao diện hiển thị:** Không hiển thị `course.code` trên thẻ môn/lịch học/dashboard; giữ cột nullable trong DB để tương thích ngược.
  * **Chapter-Centric Knowledge Graph:** Mọi thực thể (Giáo trình PDF, Ghi chú, Trang viết tay Apple Pencil, Cần hỏi lại, Lịch nhắc ôn định kỳ, Đề cương, Câu hỏi ôn tập, Mốc thi/đi viện) đều liên kết tới `course_id` và (khuyến nghị) `chapter_id`.
  * **Tách Metadata và Binary File (0 đồng, không giới hạn 1 GB):**
    * **Supabase PostgreSQL (500 MB Free):** Chỉ lưu dữ liệu văn bản/JSON siêu nhẹ (thời khóa biểu, ghi chú, bảng vẽ không nhúng base64 `dataURL`, câu hỏi, `drive_file_id`).
    * **Google Drive cá nhân (15 GB+ Free):** Lưu toàn bộ file PDF giáo trình và ảnh cắt/chụp nhanh trong 1 thư mục riêng `StudyOS_Library` qua scope tối thiểu `drive.file`. Upload PDF lớn dùng **Google Drive Resumable Upload** trực tiếp từ trình duyệt để vượt giới hạn 4.5 MB của Vercel Hobby.
  * **Offline-First & Đồng bộ nền:** File PDF lưu vào IndexedDB (`Dexie.js`, giới hạn LRU ~300 MB); ghi chú và trang viết tay hỗ trợ hàng đợi lưu offline và tự đồng bộ khi có mạng.
  * **Focus Mode trên iPad Mini 7 (`< 1024px`):** Chuyển tức thì 1 chạm `[PDF]` | `[Ghi chú]` | `[Trang viết tay]` (giữ nguyên trang PDF đang đọc), thanh Header + Footer tự ẩn khi cuộn đọc xuống và hiện lại khi vuốt ngược lên (kiểu Facebook), nút Quay lại & nút Back hệ thống trên mobile tự đóng hộp thoại/giấy nháp trước khi thoát trang.

## 2. Tech Stack mục tiêu (Tối ưu cho Antigravity & 0 đồng vận hành)

| Lớp hệ thống | Công nghệ bắt buộc | Lý do lựa chọn & Ràng buộc triển khai |
| :--- | :--- | :--- |
| **Framework & BFF** | **Next.js 15 (App Router) + TypeScript** | Có sẵn API Routes làm Proxy an toàn cho Google Drive API (tránh lỗi CORS trên `react-pdf`), gọi Gemini API, gửi Web Push (VAPID), và chạy Vercel Cron Keep-Alive. Deploy miễn phí trên Vercel Hobby. |
| **UI & Styling** | **Tailwind CSS + Shadcn/UI + Lucide Icons + Framer Motion** | Code sạch, chuẩn Responsive, dễ xây hệ thống thẻ Soft-Bento. |
| **PWA & Offline** | **`@serwist/next` + `Dexie.js` (IndexedDB)** | Hỗ trợ cài đặt PWA trên iPadOS/Desktop, cache shell UI và lưu binary PDF trong IndexedDB. |
| **Database & Auth** | **Supabase (PostgreSQL + Google OAuth + RLS)** | Free Tier: 500 MB DB. Bắt buộc bật Row Level Security (`auth.uid() = user_id`) trên mọi bảng. Dùng Google OAuth để đăng nhập và xin quyền Google Drive trong 1 luồng (hoặc nút "Kết nối Google Drive" riêng trong Cài đặt). |
| **File Storage (15 GB+)** | **Google Drive API v3 (`googleapis` / `fetch`)** | Scope tối thiểu: `https://www.googleapis.com/auth/drive.file` (chỉ đọc/ghi file do chính StudyOS tạo ra). Không dùng Supabase Storage hay Cloudflare R2. |
| **PDF Viewer** | **`react-pdf` (`pdfjs-dist`)** | Render PDF sắc nét phía client (`ssr: false`). Tích hợp lớp phủ chọn text highlight, ghim pin note theo tọa độ %, và công cụ cắt vùng ảnh (Region Snapshot). |
| **Apple Pencil Canvas** | **`@excalidraw/excalidraw`** | Mã nguồn mở MIT (miễn phí vĩnh viễn), hỗ trợ tốt Pointer Events / Apple Pencil, lưu scene dạng JSON siêu nhẹ vào PostgreSQL, hỗ trợ dán ảnh cắt từ PDF. Bắt buộc load bằng `next/dynamic(..., { ssr: false })`. |
| **Rich Text & Công thức Y khoa** | **TipTap (`@tiptap/react`) + `mathlive` + KaTeX** | Bỏ hoàn toàn Code/Code Block. Nút **`fx Công thức`** mở khung soạn thảo trực quan `mathlive` (Casio/Word-like + phím tắt y khoa `□/□`, `O₂`, `Na⁺`, `°C`, `mmHg`), không lộ mã LaTeX; thêm nút 1 chạm **`+ Bảng kiểm quy trình`** (OSCE). |
| **AI Engine (Dual-Mode)** | **`@google/genai` (Mode 1) + Prompt/JSON Bridge (Mode 2)** | Mode 1 dùng Free API Key từ Google AI Studio (tăng tốc 1 bấm). Mode 2 không cần API Key (giải pháp 0 đồng bền vững vĩnh viễn). |
| **Validation & State** | **Zod + Zustand + TanStack Query (v5)** | Validate chặt dữ liệu JSON import từ AI/User; đồng bộ cache trạng thái client mượt mà. |
| **Push Notification** | **`web-push` (VAPID) + Vercel Cron Jobs** | Gửi thông báo nhắc chuẩn bị bài / ôn tập Ebbinghaus cho PWA đã cài trên iPadOS/Desktop; đồng thời ping nhẹ Supabase định kỳ chống pause 7 ngày. |

## 3. Phân rã Module Nghiệp vụ chi tiết

### Module 1: Quản trị Học kỳ, Môn học & Cây Chương (Academic Core)

* **Học kỳ (`semesters`):** Tên học kỳ (VD: `HK1 2026-2027`), ngày bắt đầu, ngày kết thúc, cờ `is_active` (mặc định hiển thị học kỳ đang học).
* **Môn học (`courses`):**
  * Thuộc tính: `name` (VD: `Giải phẫu học`, `Điều dưỡng cơ bản`), `code` (nullable trong DB, ẩn khỏi UI hiển thị), `credits`, `category`, `color_token` (mặc định `rose` — Hồng cánh hoa), `emoji` (bộ Y khoa `🩺, 💉, 💊, 🫀, 🧬, 🧪, 🏥...`), `instructor_name`, `target_grade` (tùy chọn).
  * Tổng quan môn học: Hiển thị tiến độ hoàn thành các Chương, số mục "Cần hỏi lại" đang mở, mốc thi/đi viện, điểm thi thử gần nhất, danh sách tài liệu PDF.
* **Cây Chương / Chủ đề (`chapters`):**
  * Danh sách sắp xếp được thứ tự (`order_index`), hỗ trợ đánh dấu trạng thái học: `not_started` (Chưa học) | `in_progress` (Đang học) | `completed` (Đã học xong).
  * **Trigger nghiệp vụ quan trọng:** Khi người dùng chuyển trạng thái một Chương sang `completed`, hệ thống hỏi xác nhận: *"Kích hoạt lịch ôn tập Ebbinghaus cho chương này?"* -> Nếu đồng ý, tự động tạo chuỗi nhắc ôn ở `+1, +3, +7, +14, +30 ngày`.

### Module 2: Thời khóa biểu Tín chỉ & Trợ lý Chuẩn bị bài (Credit Timetable)

* **Lịch học định kỳ (`class_schedules`) chuẩn Y – Điều dưỡng:**
  * Liên kết `course_id`, `session_type` ánh xạ nhãn ngành Y: `lecture` = `Lý thuyết` | `lab` = `Thực hành (Tiền lâm sàng)` | `seminar` = `Đi lâm sàng (Bệnh viện)`.
  * `day_of_week` (1 = Thứ 2 ... 7 = CN), `start_time`, `end_time`, `room` (`Phòng học / Khoa phòng`), `instructor`.
  * **Chu kỳ tuần thực tế (UTC+7):** `start_week`, `end_week`, kèm `week_parity` (`all` | `odd` | `even`).
* **Mốc Lịch thi, Đi viện & Deadline (`course_milestones` — v1.1):**
  * 4 phân loại: `theory_exam` (`Thi lý thuyết`), `practical_exam` (`Thi thực hành`), `clinical_rotation` (`Đi lâm sàng / Trực viện`), `assignment_deadline` (`Nộp bệnh án / Bài tập`).
  * Hiển thị đếm ngược trên Dashboard & trang Môn học, ghép vào thông báo nhắc học 18:00 hàng ngày và danh sách chuẩn bị bài ngày mai.
* **Chụp nhanh bài giảng / mô hình 1 chạm trên iPad (`QuickCaptureModal` — v1.1):**
  * Tự đối chiếu giờ hiện tại với `class_schedules` (`findCurrentOrNextCourseForCapture`) để chọn sẵn Môn & Chương đang học; nén WebP và 1 chạm đẩy vào **Trang viết tay (Apple Pencil)** hoặc **Cần hỏi lại**.
* **Ngoại lệ lịch (`schedule_exceptions`):**
  * Cho phép ghi đè 1 buổi cụ thể theo ngày (`exception_date`): `cancelled` (Nghỉ học/Lễ), `rescheduled` (Học bù sang ngày/giờ/phòng khác), `room_changed` (Đổi phòng). Không làm hỏng quy tắc lặp của `class_schedules`.
* **Trợ lý Chuẩn bị bài trước buổi học (`prep_checklists`):**
  * Hàng ngày (18:00), hệ thống quét các buổi học của **ngày mai** và tự động tạo Card "Chuẩn bị bài cho ngày mai" trên Dashboard (kèm Push Notification nếu đã bật):
    1. Gợi ý đọc trước Chương tiếp theo (`not_started` hoặc `in_progress` đầu tiên của môn đó) + link mở nhanh file PDF.
    2. **Tự động kéo toàn bộ `clarify_items` đang ở trạng thái `open` / `in_progress` của môn đó** vào danh sách *"Câu hỏi cần hỏi giảng viên ngày mai"*.
    3. Cho phép người dùng tự thêm đầu việc chuẩn bị (VD: *"In phiếu bài tập tuần 4"*, *"Mang máy tính cầm tay"*).

### Module 3: Thư viện Giáo trình (Google Drive + Offline Cache) & Không gian Ghi chú Hybrid

* **Kiến trúc Kết nối Google Drive (`drive.file`):**
  * Khi người dùng bấm "Kết nối Google Drive" trong Cài đặt, thực hiện OAuth2 với `access_type=offline&prompt=consent` và scope `https://www.googleapis.com/auth/drive.file`.
  * `refresh_token` được mã hóa AES-256-GCM phía server (`APP_ENCRYPTION_SECRET`) trước khi lưu vào bảng `user_settings`.
  * Tự động tạo 1 thư mục gốc `StudyOS_Library` trên Google Drive của người dùng (lưu `google_drive_folder_id`) để mọi file giáo trình gọn gàng, không làm rác Drive cá nhân.
  * **Lưu ý cấu hình Google Cloud Console (ghi rõ trong `README.md`):** Chọn trạng thái ứng dụng **In Production** (hoặc Personal) và chỉ dùng scope `drive.file` để tránh bị Google tự hủy `refresh_token` sau 7 ngày.
  * **Stream Proxy API:** Trình duyệt không giữ `refresh_token`. Khi tải lên hoặc đọc file, Client gọi `/api/drive/upload` (hoặc xin Resumable Upload URL) và `/api/drive/file/[driveFileId]`. Server tự đổi `refresh_token` lấy `access_token` ngắn hạn và stream binary file về trình duyệt (triệt tiêu hoàn toàn lỗi CORS của `react-pdf`).

* **Quy định đầu vào Thư viện (`documents`):**
  * Chỉ chấp nhận `.pdf`, `.png`, `.jpg`, `.jpeg`, `.webp`. Từ chối `.pptx`/`.docx` với thông báo hướng dẫn ngắn gọn: *"Hãy xuất Slide sang PDF để xem chuẩn font tiếng Việt và gắn ghi chú theo trang"*.
  * Hiển thị trạng thái kết nối Google Drive + dung lượng bộ nhớ đệm IndexedDB cục bộ trên thiết bị hiện tại kèm nút *"Dọn bộ nhớ đệm PDF trên máy này"*.

* **Trình xem PDF thông minh (`PDFViewerWorkspace`):**
  * Khi mở file: Kiểm tra `IndexedDB (Dexie)` theo `document_id + updated_at` -> nếu có thì render tức thì (dùng được offline); nếu chưa có thì tải qua `/api/drive/file/[driveFileId]` và lưu ngầm vào IndexedDB (tự động xóa file cũ nhất nếu tổng cache vượt ngưỡng cấu hình, mặc định 300 MB để bảo vệ Safari iPadOS).
  * **Highlight Text (`pdf_annotations`, type = `highlight`):** Bôi đen đoạn text trên lớp text layer của PDF -> chọn 3 màu ngữ nghĩa:
    * Vàng (`#FEF08A`): Ý chính / Trọng tâm.
    * Xanh dương (`#BAE6FD`): Định nghĩa / Công thức.
    * Hồng đỏ (`#FECDD3`): Chưa hiểu -> hiện nhanh nút **"Đẩy vào Kiến thức cần làm rõ"** (tự động điền trích dẫn + số trang).
  * **Pin Note (`pdf_annotations`, type = `pin`):** Chạm vào bất kỳ vị trí `(page_number, x_percent, y_percent)` nào trên trang PDF để ghim ghi chú nhanh dạng popover.
  * **Region Snapshot (Cắt vùng PDF -> Canvas):** Chế độ kéo khung chữ nhật trên trang PDF -> cắt thành ảnh WebP nén (`maxWidth: 1200px`, chất lượng 0.8) -> upload lên thư mục `StudyOS_Library` trên Google Drive -> chèn thẳng vào **Bảng vẽ Apple Pencil** hoặc **Ghi chú Rich Text** của chương hiện tại (tự động gắn nhãn nguồn `Nguồn: [Tên file] - Trang X`).

* **Không gian Ghi chú Song song (Hybrid Notes):**
  * Mỗi Chương (`chapter_id`) mở mặc định 1 ghi chú chính & 1 trang viết tay chính (cho phép tạo thêm ghi chú/trang phụ nếu cần):
    1. **Ghi chú (`notes` - TipTap + MathLive):** Hỗ trợ tiêu đề, danh sách, bảng, khung ghi nhớ, nút **`+ Bảng kiểm quy trình`** (OSCE 4 bước), và nút **`fx Công thức`** dùng `mathlive` trực quan (tuyệt đối không bắt người dùng nhập mã LaTeX; bỏ hẳn Code/Code Block).
    2. **Trang viết tay Apple Pencil (`canvas_boards` - Excalidraw):** Tách ảnh `dataURL` khỏi PostgreSQL (chỉ lưu `fileMap` trỏ tới Drive/IndexedDB); thêm nút 1 chạm **`Thêm ô che nhãn`** màu hồng phấn để tự kiểm tra kiến thức giải phẫu ngay trên hình chụp mô hình/PDF.
    * **Tối ưu đặc biệt cho iPad Mini 7 + Apple Pencil trên Safari WebKit:**
      * Bật mặc định nút chuyển nhanh **"Chế độ chỉ vẽ bằng bút" (Pencil-Only / Lock Finger Scroll)** trong toolbar Excalidraw để hạn chế lỗi tì tay (palm rejection) của Safari.
      * Nút **Auto-save Status Indicator** rõ ràng (`Đã đồng bộ Cloud` / `Đang lưu Offline`) để tránh mất dữ liệu khi Safari iPadOS tự reload tab do thiếu RAM.

* **Bố cục Responsive cho Học liệu:**
  * **Laptop (`>= 1024px`):** Split-pane kéo chỉnh tỷ lệ (mặc định 55% PDF trái | 45% Tab Note / Canvas phải).
  * **iPad Mini 7 (`< 1024px`):** Không chia đôi cố định. Hiển thị thanh **Floating Switcher** góc trên/dưới để chuyển tức thì 1 chạm giữa 3 góc nhìn toàn màn hình: `[PDF]` | `[Ghi chú]` | `[Bảng vẽ Pencil]`, giữ nguyên vị trí trang đang đọc.

### Module 4: Nhắc ôn tập Ebbinghaus & Trình theo dõi "Kiến thức cần làm rõ"

* **Lịch ôn tập định kỳ & Tự nén trước kỳ thi (`review_schedules`):**
  * Các mốc mặc định sau khi học xong Chương: `[1, 3, 7, 14, 30]` ngày.
  * **Tự nén theo lịch thi (`compressReviewsForUpcomingExams` — v1.1):** Khi môn học có kỳ thi trong vòng `<= 14 ngày`, tự động ưu tiên nhắc ôn trước ngày thi.
  * **Giãn lịch ôn (`calculateCatchUpSpread` — v1.1):** Khi có `>= 5` bài quá hạn, hiển thị nút 1 chạm **"Giãn lịch ôn sang 3 ngày tới"** để chia đều tải ôn tập.
  * Sau khi ôn xong (đọc lại ghi chú hoặc làm **Mini-Quiz 5 câu**), người dùng đánh giá mức độ nhớ (`Quên` / `Khó` / `Tốt` / `Thuộc làu`).
* **Kiến thức cần làm rõ (`clarify_items` - Academic Issue Tracker):**
  * Thuộc tính: `title` (Câu hỏi/Khái niệm khúc mắc), `detail_markdown` (hỗ trợ LaTeX), `course_id`, `chapter_id`, `document_id`, `page_number` (Deep-link mở thẳng đúng trang PDF), `snapshot_drive_file_id` (tùy chọn), `priority` (`urgent` | `normal`), `status` (`open` = Chưa hiểu | `in_progress` = Đang tra cứu / Chờ hỏi GV | `resolved` = Đã thông), `resolution_note` (lời giải đáp sau khi đã hiểu).
  * Khi chuyển sang `resolved`, cung cấp nút 1 chạm: *"Chuyển lời giải đáp này thành Ghi chú trong Chương X"*.

### Module 5: Đề cương Ôn luyện, Ngân hàng Câu hỏi & Dual-Mode Free AI Engine

* **Đề cương ôn luyện (`study_guides`):**
  * Phân cấp theo `Môn học -> Chương -> Chủ đề con`. Hiển thị dạng Accordion / Notion-style Outline có thanh tiến độ `% đã nắm vững` của từng mục.
* **Ngân hàng câu hỏi (`questions`):**
  * Hỗ trợ **4 định dạng**: `single_choice` (1 đáp án đúng), `multi_choice` (nhiều đáp án đúng — chấm **all-or-nothing**), `true_false` (Đúng/Sai), và **`open_ended` (Tự luận / Tình huống ca lâm sàng — v1.1)** kèm barêm chấm điểm.
  * Form nhập liệu sử dụng nút **`fx Công thức`** (`VisualMathModal` dùng `mathlive`), không lộ mã LaTeX.
* **Tạo câu hỏi & Đề cương AI tối giản cho Low-tech:**
  * Tự chọn sẵn tab phù hợp (nếu đã nhập Gemini API Key -> mở tab tạo 1 chạm; chưa có Key -> mở tab miễn phí qua web Gemini).
  * Ẩn khung lệnh dài sau nút hồng **`Sao chép yêu cầu & Mở Gemini`** (có nút nhỏ *"Xem nội dung câu lệnh"*); AI đóng vai **giảng viên Điều dưỡng / Y khoa Việt Nam**.
  * Giữ nguyên tên model Gemini (`gemini-2.5-flash`, `gemini-2.5-pro`, `gemini-2.0-flash`); tự động lưu Key mã hóa lên Cloud nếu đã đăng nhập hoặc trên máy nếu đang dùng thử.
* **Tìm kiếm toàn cục (`#1 Global Search` — v1.1):**
  * Phím tắt `Cmd/Ctrl + K` (Laptop) và nút kính lúp trên đầu trang (iPad) quét xuyên suốt Ghi chú, Highlight PDF, Cần hỏi lại, Đề cương và Câu hỏi.

### Module 6: Phòng thi Giả lập & Phân tích Điểm yếu (Exam Simulator)

* **Khởi tạo bài thi (`ExamBuilderModal`):**
  * Chọn Môn học -> Chọn phạm vi (Toàn môn / Chọn nhiều Chương / Chỉ lấy từ **"Sổ tay Câu sai"**).
  * Thiết lập: Số lượng câu hỏi, phân bổ độ khó, đảo thứ tự câu & đáp án, thời gian làm bài (phút).
  * Chọn 1 trong 2 chế độ:
    * **Chế độ Thi thật (`exam`):**
      * Đồng hồ đếm ngược hiển thị cố định (`font-mono tabular-nums`), lưu `started_at` + `expires_at` để chống gian lận thời gian khi F5.
      * Khóa hoàn toàn đáp án & giải thích cho đến khi nộp bài.
      * **Focus Lock:** Đề nghị bật Fullscreen API; lắng nghe sự kiện `document.visibilitychange` và `window.blur` -> tăng `tab_switch_count` + hiện Toast cảnh báo nhẹ (*"Phát hiện rời màn hình thi lần thứ X"*).
      * Tự động nộp bài khi đồng hồ về `00:00`.
    * **Chế độ Ôn luyện (`practice`):**
      * Bấm "Kiểm tra" sau từng câu -> hiện ngay đáp án đúng, giải thích chi tiết (LaTeX), số trang giáo trình tham khảo, và nút **"Ghim vào Kiến thức cần làm rõ"** nếu vẫn chưa hiểu giải thích.
* **Trải nghiệm làm bài:**
  * Bảng lưới điều hướng câu hỏi (Question Navigator): Trắng = Chưa làm, Xanh = Đã chọn, Cam (icon Cờ) = Đánh dấu phân vân.
  * Phím tắt trên Laptop: `1, 2, 3, 4` chọn đáp án, `← / →` chuyển câu, `F` gắn cờ phân vân.
  * **Hỗ trợ Tự luận / Ca lâm sàng (`open_ended` — v1.1):** Sinh viên giải nháp trên **Giấy nháp viết tay** (`ScratchpadDrawer`), bấm *"Xem đáp án & Barêm điểm"*, rồi tự chấm 3 mức: `Đúng hết` (`1.0` điểm), `Thiếu ý` (`0.5` điểm), `Chưa nhớ` (`0` điểm).
  * Nút mở nhanh **Bảng nháp Apple Pencil mini (Scratchpad Drawer)** ngay trong phòng thi, đồng bộ đóng mở với nút Back trên mobile.
* **Màn hình Báo cáo & Phân tích Điểm yếu sau khi nộp bài:**
  * Tổng điểm (thang 10 & tỷ lệ %), số câu đúng/sai/bỏ trống, tổng thời gian, thời gian trung bình/câu, số lần rời tab (Exam Mode).
  * **Phân tích theo từng Chương (Chapter Mastery Breakdown):** Bảng & biểu đồ thanh hiển thị `% đúng` của từng Chương trong đề thi.
    * Tự động gắn nhãn **Cảnh báo đỏ (`Cần ôn gấp`)** cho mọi Chương có tỷ lệ đúng `< 60%`.
    * Nút hành động 1 chạm: **"Đưa các chương yếu vào lịch ôn ngày mai"** (cập nhật `review_schedules`).
  * Tự động cập nhật `wrong_count` cho các câu trả lời sai (và gỡ khỏi Sổ tay Câu sai khi người dùng làm đúng lại 2 lần liên tiếp).

## 4. Thiết kế Cơ sở Dữ liệu (Supabase PostgreSQL Schema)

> **Cập nhật Migration v1.1:** Ngoài `supabase/migrations/0001_initial_schema.sql`, chạy thêm `supabase/migrations/0002_v1_1_nursing_milestones.sql` để bổ sung `open_ended`, bảng `course_milestones` (có RLS), và mặc định môn học (`rose` / `🩺`).

```sql
-- 1. User Settings & Preferences (bao gồm cấu hình Google Drive & AI)
CREATE TABLE user_settings (
  user_id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  display_name TEXT,
  theme TEXT DEFAULT 'system' CHECK (theme IN ('light', 'dark', 'system')),
  ai_model TEXT DEFAULT 'gemini-2.5-flash',
  encrypted_gemini_key TEXT,              -- Optional synced key (AES-256-GCM server-side)
  encrypted_google_refresh_token TEXT,    -- OAuth refresh token cho Google Drive API (AES-256-GCM)
  google_drive_folder_id TEXT,            -- ID thư mục StudyOS_Library trên Google Drive
  push_enabled BOOLEAN DEFAULT false,
  prep_reminder_time TIME DEFAULT '18:00:00',
  updated_at TIMESTAMPTZ DEFAULT now()
);

-- 2. Push Subscriptions (Web Push VAPID cho Laptop & iPad Mini 7)
CREATE TABLE push_subscriptions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  endpoint TEXT NOT NULL UNIQUE,
  p256dh TEXT NOT NULL,
  auth TEXT NOT NULL,
  device_label TEXT,
  created_at TIMESTAMPTZ DEFAULT now()
);

-- 3. Học kỳ (Semesters)
CREATE TABLE semesters (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  start_date DATE NOT NULL,
  end_date DATE NOT NULL,
  is_active BOOLEAN DEFAULT false,
  created_at TIMESTAMPTZ DEFAULT now()
);

-- 4. Môn học (Courses)
CREATE TABLE courses (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  semester_id UUID NOT NULL REFERENCES semesters(id) ON DELETE CASCADE,
  code TEXT,
  name TEXT NOT NULL,
  credits SMALLINT DEFAULT 3,
  category TEXT NOT NULL CHECK (category IN ('general', 'foundation', 'major', 'elective', 'other')),
  color_token TEXT NOT NULL DEFAULT 'rose',
  emoji TEXT DEFAULT '🩺',
  instructor_name TEXT,
  target_grade TEXT,
  created_at TIMESTAMPTZ DEFAULT now()
);

-- 5. Chương / Chủ đề môn học (Chapters - Xương sống kết nối mọi module)
CREATE TABLE chapters (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  course_id UUID NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  description TEXT,
  order_index INT NOT NULL DEFAULT 0,
  status TEXT DEFAULT 'not_started' CHECK (status IN ('not_started', 'in_progress', 'completed')),
  completed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ DEFAULT now()
);

-- 6. Thời khóa biểu định kỳ (Class Schedules)
CREATE TABLE class_schedules (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  course_id UUID NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
  session_type TEXT NOT NULL CHECK (session_type IN ('lecture', 'lab', 'seminar')),
  day_of_week SMALLINT NOT NULL CHECK (day_of_week BETWEEN 1 AND 7),
  start_time TIME NOT NULL,
  end_time TIME NOT NULL,
  room TEXT,
  instructor TEXT,
  start_week SMALLINT NOT NULL DEFAULT 1,
  end_week SMALLINT NOT NULL DEFAULT 15,
  week_parity TEXT DEFAULT 'all' CHECK (week_parity IN ('all', 'odd', 'even')),
  created_at TIMESTAMPTZ DEFAULT now()
);

-- 7. Ngoại lệ lịch học (Nghỉ / Học bù / Đổi phòng)
CREATE TABLE schedule_exceptions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  schedule_id UUID NOT NULL REFERENCES class_schedules(id) ON DELETE CASCADE,
  exception_date DATE NOT NULL,
  exception_type TEXT NOT NULL CHECK (exception_type IN ('cancelled', 'rescheduled', 'room_changed')),
  new_date DATE,
  new_start_time TIME,
  new_end_time TIME,
  new_room TEXT,
  note TEXT,
  created_at TIMESTAMPTZ DEFAULT now()
);

-- 8. Checklist chuẩn bị bài trước buổi học
CREATE TABLE prep_checklists (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  course_id UUID NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
  target_date DATE NOT NULL,
  items JSONB NOT NULL DEFAULT '[]', -- [{id, text, done, linked_chapter_id?, linked_doc_id?}]
  created_at TIMESTAMPTZ DEFAULT now(),
  UNIQUE(user_id, course_id, target_date)
);

-- 9. Thư viện Giáo trình (Metadata lưu ở Supabase, Binary File lưu trên Google Drive)
CREATE TABLE documents (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  course_id UUID NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
  chapter_id UUID REFERENCES chapters(id) ON DELETE SET NULL,
  title TEXT NOT NULL,
  file_type TEXT NOT NULL CHECK (file_type IN ('pdf', 'image')),
  mime_type TEXT NOT NULL,
  drive_file_id TEXT NOT NULL,            -- File ID trên Google Drive cá nhân
  file_size_bytes BIGINT NOT NULL,
  page_count INT,
  last_read_page INT DEFAULT 1,
  created_at TIMESTAMPTZ DEFAULT now(),
  updated_at TIMESTAMPTZ DEFAULT now()
);

-- 10. Highlight & Pin Note trên PDF
CREATE TABLE pdf_annotations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  document_id UUID NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
  page_number INT NOT NULL,
  annotation_type TEXT NOT NULL CHECK (annotation_type IN ('highlight', 'pin')),
  color TEXT NOT NULL DEFAULT 'yellow',
  selected_text TEXT,
  note_content TEXT,
  position_data JSONB NOT NULL, -- rects[] cho highlight hoặc {x_pct, y_pct} cho pin
  created_at TIMESTAMPTZ DEFAULT now()
);

-- 11. Ghi chú Rich-Text (TipTap + LaTeX + Code)
CREATE TABLE notes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  course_id UUID NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
  chapter_id UUID REFERENCES chapters(id) ON DELETE SET NULL,
  title TEXT NOT NULL,
  content_json JSONB NOT NULL DEFAULT '{}', -- TipTap JSON
  content_text TEXT, -- Plain text phục vụ tìm kiếm full-text
  updated_at TIMESTAMPTZ DEFAULT now(),
  created_at TIMESTAMPTZ DEFAULT now()
);

-- 12. Bảng vẽ Apple Pencil (Excalidraw JSON Scenes)
CREATE TABLE canvas_boards (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  course_id UUID NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
  chapter_id UUID REFERENCES chapters(id) ON DELETE SET NULL,
  title TEXT NOT NULL,
  scene_json JSONB NOT NULL DEFAULT '{"elements": [], "appState": {}}',
  updated_at TIMESTAMPTZ DEFAULT now(),
  created_at TIMESTAMPTZ DEFAULT now()
);

-- 13. Kiến thức cần làm rõ (Clarify Issue Tracker)
CREATE TABLE clarify_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  course_id UUID NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
  chapter_id UUID REFERENCES chapters(id) ON DELETE SET NULL,
  document_id UUID REFERENCES documents(id) ON DELETE SET NULL,
  page_number INT,
  snapshot_drive_file_id TEXT,            -- Ảnh cắt lưu trên Google Drive (nếu có)
  title TEXT NOT NULL,
  detail_markdown TEXT,
  priority TEXT DEFAULT 'normal' CHECK (priority IN ('normal', 'urgent')),
  status TEXT DEFAULT 'open' CHECK (status IN ('open', 'in_progress', 'resolved')),
  resolution_note TEXT,
  created_at TIMESTAMPTZ DEFAULT now(),
  resolved_at TIMESTAMPTZ
);

-- 14. Lịch ôn tập Spaced Repetition (Ebbinghaus)
CREATE TABLE review_schedules (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  course_id UUID NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
  chapter_id UUID NOT NULL REFERENCES chapters(id) ON DELETE CASCADE,
  stage_index SMALLINT DEFAULT 0, -- 0: +1d, 1: +3d, 2: +7d, 3: +14d, 4: +30d
  next_review_date DATE NOT NULL,
  last_reviewed_at TIMESTAMPTZ,
  is_mastered BOOLEAN DEFAULT false,
  UNIQUE(user_id, chapter_id)
);

-- 15. Đề cương ôn luyện (Study Guides)
CREATE TABLE study_guides (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  course_id UUID NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
  chapter_id UUID REFERENCES chapters(id) ON DELETE SET NULL,
  title TEXT NOT NULL,
  outline_json JSONB NOT NULL DEFAULT '[]', -- [{id, topic, summary_md, key_formulas[], mastered: bool}]
  source TEXT DEFAULT 'manual' CHECK (source IN ('manual', 'ai_api', 'ai_bridge')),
  updated_at TIMESTAMPTZ DEFAULT now(),
  created_at TIMESTAMPTZ DEFAULT now()
);

-- 16. Ngân hàng câu hỏi (Question Bank)
CREATE TABLE questions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  course_id UUID NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
  chapter_id UUID REFERENCES chapters(id) ON DELETE SET NULL,
  question_type TEXT NOT NULL CHECK (question_type IN ('single_choice', 'multi_choice', 'true_false', 'open_ended')),
  difficulty TEXT DEFAULT 'medium' CHECK (difficulty IN ('easy', 'medium', 'hard')),
  prompt_md TEXT NOT NULL, -- Hỗ trợ Markdown + LaTeX
  options JSONB NOT NULL, -- [{id: "A", text_md: "..."}]
  correct_option_ids TEXT[] NOT NULL, -- ["A"] hoặc ["A", "C"]
  explanation_md TEXT,
  source_page TEXT,
  wrong_count INT DEFAULT 0,
  consecutive_correct INT DEFAULT 0, -- >= 2 tự gỡ khỏi Sổ tay Câu sai
  created_at TIMESTAMPTZ DEFAULT now()
);

-- 17. Phiên thi giả lập & Kết quả (Exam Sessions)
CREATE TABLE exam_sessions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  course_id UUID NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  mode TEXT NOT NULL CHECK (mode IN ('exam', 'practice')),
  chapter_ids UUID[] NOT NULL DEFAULT '{}',
  duration_minutes INT,
  started_at TIMESTAMPTZ DEFAULT now(),
  submitted_at TIMESTAMPTZ,
  tab_switch_count INT DEFAULT 0,
  total_questions INT NOT NULL,
  correct_count INT DEFAULT 0,
  score_10 NUMERIC(4,2),
  chapter_breakdown JSONB DEFAULT '{}', -- {chapter_id: {total, correct, accuracy_pct}}
  expires_at TIMESTAMPTZ,
  question_order JSONB DEFAULT '[]',
  answers_json JSONB DEFAULT '[]' -- [{question_id, selected_ids[], is_correct, flagged, self_grade?, open_answer_text?}]
);

-- 18. Mốc Lịch thi, Đi viện & Deadline (Course Milestones - v1.1)
CREATE TABLE course_milestones (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  course_id UUID NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  milestone_type TEXT NOT NULL CHECK (milestone_type IN ('theory_exam', 'practical_exam', 'clinical_rotation', 'assignment_deadline')),
  due_at TIMESTAMPTZ NOT NULL,
  location TEXT,
  note TEXT,
  is_done BOOLEAN DEFAULT false,
  created_at TIMESTAMPTZ DEFAULT now()
);

CREATE INDEX idx_milestones_user_due ON course_milestones(user_id, due_at) WHERE is_done = false;

-- Indexes tối ưu truy vấn phổ biến
CREATE INDEX idx_courses_semester ON courses(user_id, semester_id);
CREATE INDEX idx_chapters_course ON chapters(course_id, order_index);
CREATE INDEX idx_documents_course ON documents(user_id, course_id);
CREATE INDEX idx_clarify_status ON clarify_items(user_id, status, course_id);
CREATE INDEX idx_review_due ON review_schedules(user_id, next_review_date) WHERE is_mastered = false;
CREATE INDEX idx_questions_bank ON questions(user_id, course_id, chapter_id);
CREATE INDEX idx_questions_mistakes ON questions(user_id, course_id) WHERE wrong_count > 0 AND consecutive_correct < 2;
```

## 5. Chuẩn JSON Schema cho Dual-Mode Free AI Engine

Cả **Mode 1 (Gemini API Structured Output)** lẫn **Mode 2 (Smart Prompt Bridge Import)** đều phải đi qua cùng một bộ validator **Zod** đặt tại `src/lib/schemas/ai-import.ts`.

### 5.1. Schema nhập Câu hỏi trắc nghiệm (`QuizImportPayload`)

```json
{
  "version": "1.0",
  "type": "quiz_batch",
  "questions": [
    {
      "question_type": "single_choice",
      "difficulty": "medium",
      "prompt_md": "Tính giới hạn $\\lim_{x \\to 0} \\frac{\\sin x}{x}$:",
      "options": [
        { "id": "A", "text_md": "$0$" },
        { "id": "B", "text_md": "$1$" },
        { "id": "C", "text_md": "$\\infty$" },
        { "id": "D", "text_md": "Không tồn tại" }
      ],
      "correct_option_ids": ["B"],
      "explanation_md": "Áp dụng giới hạn cơ bản hoặc quy tắc L'Hôpital: $\\lim_{x \\to 0} \\frac{\\cos x}{1} = 1$.",
      "source_page": "Trang 18"
    }
  ]
}
```

### 5.2. Schema nhập Đề cương ôn luyện (`StudyGuideImportPayload`)

```json
{
  "version": "1.0",
  "type": "study_guide",
  "title": "Đề cương Chương 2: Đạo hàm và Vi phân",
  "topics": [
    {
      "topic": "Quy tắc tính đạo hàm hàm hợp",
      "summary_md": "Nếu $y = f(u)$ và $u = g(x)$ khả vi thì $(f(g(x)))' = f'(g(x)) \\cdot g'(x)$.",
      "key_formulas": ["$(u^n)' = n \\cdot u^{n-1} \\cdot u'$", "$(e^u)' = e^u \\cdot u'$"],
      "common_traps": "Hay quên nhân thêm $u'$ ở cuối khi đạo hàm hàm hợp."
    }
  ]
}
```

### 5.3. Quy tắc sinh Master Prompt cho Mode 2 (Zero-API-Key Bridge)

Hàm `buildSmartPrompt(options)` phải tự động chèn:
1. Yêu cầu đóng vai giảng viên đại học Việt Nam, ra đề bám sát đúng tài liệu PDF đính kèm, không bịa kiến thức ngoài giáo trình.
2. Ép định dạng công thức toán học bằng LaTeX (`$...$` cho inline, `$$...$$` cho display) và escape dấu `\` hợp lệ trong JSON (`\\frac`, `\\sin`).
3. Ép đầu ra **chỉ trả về 1 khối JSON duy nhất** khớp đúng cấu trúc 5.1 hoặc 5.2, không kèm lời bình giải thừa bên ngoài khối code.

## 6. Hệ thống Thiết kế Giao diện (Design System: Soft Blossom Rose)

### 6.1. Bảng màu Hồng dịu mắt (Đạt chuẩn tương phản WCAG AA >= 4.5:1)

* **Light Mode (Mặc định ban ngày — Hồng kem dịu):**
  * Background Canvas: `#FFF8FA`
  * Card Surface: `#FFFFFF` với viền mảnh `1px solid #F3E1E7`, nền phụ `#FCEFF3`
  * Primary Text: `#2B1B22` | Secondary Text: `#6E525E`
  * Brand Primary Accent: `#BE3463` (chữ trắng `#FFFFFF`, nổi bật mà dịu mắt) | Accent nhẹ: `#FDE8EF` / `#9D174D`
* **Dark Mode (Ôn thi ban đêm — Mận nhung êm mắt):**
  * Background Canvas: `#141013`
  * Card Surface: `#1E171C` với viền `1px solid #33262E`, nền phụ `#292026`
  * Primary Text: `#FAF2F5` | Secondary Text: `#C4AEBA`
  * Brand Primary Accent: `#F4729B` (chữ `#1F0D14`) | Accent nhẹ: `#45212E` / `#FBC4D6`
* **8 Mã màu Pastel phân biệt Môn học (`color_token`, mặc định `rose`):**
  `rose` (Hồng cánh hoa `#FCE7F0`/`#9D174D`), `lavender`, `peach`, `butter`, `mint`, `sky`, `sage`, `slate` (Khói ấm `#F5EFEF`/`#4A3B40`).

### 6.2. Typography tối ưu tiếng Việt & Cỡ chữ thoáng (`next/font/google`)

* **Tiêu đề (`--font-nunito`):** `Nunito` (`subsets: ['vietnamese']`, weights `600, 700, 800`).
* **Nội dung & Điều khiển (`--font-nunito-sans`):** `Nunito Sans` (`subsets: ['vietnamese']`, weights `400, 500, 600, 700`).
* **Đồng hồ phòng thi & Số liệu (`--font-jetbrains-mono`):** `JetBrains Mono` (`tabular-nums`).
* **Thang cỡ chữ:** `h1` `26px–32px`, tiêu đề thẻ `18px–20px`, nội dung chính `15px–16px`, ô nhập liệu `>= 16px` trên iPad (tránh Safari zoom), nhãn phụ `>= 13px–14px` (loại bỏ chữ `10px–11px` khó đọc).

### 6.3. Hình học, Điều hướng Mobile & Cơ chế Cuộn kiểu Facebook

* **Bo góc (Border Radius):** Bento Card `rounded-2xl` (16px), Input/Button `rounded-xl` (12px), Badge/Chip `rounded-full`.
* **Desktop (`>= 1024px`):** Sidebar trái cố định (`256px`, thu gọn được còn `76px`) kèm nút Tìm kiếm (`Cmd/Ctrl + K`) và Chụp nhanh.
* **iPad Mini 7 & Mobile (`< 1024px`):**
  * **Nút Quay lại & Back hệ thống:** Thanh Header cố định tự hiện nút Quay lại trên trang con; toàn bộ Dialog & Giấy nháp phòng thi đồng bộ `popstate` để nút Back trên mobile đóng overlay trước khi rời trang.
  * **Cuộn ẩn/hiện kiểu Facebook:** Cuộn xuống để đọc nhiều hơn -> tự động ẩn mượt Header trên + Footer dưới; vuốt ngược xuống (cuộn lên) -> hiện lại ngay tức thì.
  * **Bottom Tab Bar (5 nút lớn >= 44px, `env(safe-area-inset-bottom)`):** `Hôm nay` | `Lịch học` | `Học liệu` | `Phòng thi` | `Chưa hiểu`.

## 7. Cấu trúc Thư mục Dự án (Project Structure)

```text
studyos/
├── public/
│   ├── manifest.json                 # PWA manifest (display: standalone, icons)
│   └── icons/                        # 192x192, 512x512, apple-touch-icon.png
├── supabase/
│   └── migrations/
│       └── 0001_initial_schema.sql
├── src/
│   ├── app/
│   │   ├── (auth)/login/page.tsx
│   │   ├── (dashboard)/
│   │   │   ├── layout.tsx            # Responsive Shell (Sidebar Desktop / BottomNav iPad)
│   │   │   ├── page.tsx              # Today Bento Dashboard
│   │   │   ├── timetable/page.tsx
│   │   │   ├── courses/
│   │   │   │   ├── page.tsx          # Danh sách môn theo Học kỳ & Phân loại
│   │   │   │   └── [courseId]/
│   │   │   │       ├── page.tsx      # Course Hub (Chapters, Docs, Clarify, Stats)
│   │   │   │       └── workspace/[chapterId]/page.tsx # Hybrid PDF + TipTap + Excalidraw
│   │   │   ├── clarify/page.tsx      # Academic Issue Tracker toàn cục
│   │   │   ├── exams/
│   │   │   │   ├── page.tsx          # Đề cương + Ngân hàng + Sổ tay Câu sai + Lịch sử thi
│   │   │   │   ├── generate/page.tsx # Dual-Mode Free AI Generator + Draft Review
│   │   │   │   └── session/[sessionId]/page.tsx # Phòng thi giả lập + Báo cáo điểm yếu
│   │   │   └── settings/page.tsx     # Google Drive Connect, AI Model/Key, Push, Cache Manager
│   │   ├── api/
│   │   │   ├── drive/
│   │   │   │   ├── auth/route.ts         # Khởi tạo OAuth2 Google Drive (drive.file)
│   │   │   │   ├── callback/route.ts     # Nhận & mã hóa refresh_token, tạo StudyOS_Library
│   │   │   │   ├── upload/route.ts       # Upload PDF/Ảnh lên Google Drive
│   │   │   │   └── file/[fileId]/route.ts # Stream PDF/Ảnh từ Google Drive (chống CORS)
│   │   │   ├── ai/generate/route.ts      # Proxy Gemini Free API (Mode 1)
│   │   │   ├── push/subscribe/route.ts   # Lưu Push Subscription
│   │   │   └── cron/daily-notify/route.ts # Vercel Cron: gửi nhắc học + keep-alive Supabase
│   │   ├── sw.ts                     # Serwist Service Worker
│   │   └── layout.tsx                # Fonts (Plus Jakarta Sans, Be Vietnam Pro, JetBrains Mono)
│   ├── components/
│   │   ├── ui/                       # Shadcn/UI primitives
│   │   ├── pdf/                      # PDFViewer, HighlightLayer, PinLayer, RegionCropper
│   │   ├── editor/                   # TipTapMathEditor (KaTeX + Lowlight)
│   │   ├── canvas/                   # ExcalidrawWrapper (ssr:false, Pencil-only toggle)
│   │   ├── exam/                     # ExamRunner, FocusLockGuard, ScratchpadDrawer, ChapterAnalytics
│   │   └── ai/                       # SmartPromptBridgeModal, JsonDraftReviewer
│   └── lib/
│       ├── supabase/                 # client.ts, server.ts, middleware.ts
│       ├── drive/client.ts           # Helper refresh access_token & gọi Google Drive API v3
│       ├── crypto.ts                 # AES-256-GCM encrypt/decrypt cho tokens & keys
│       ├── db/dexie.ts               # IndexedDB PDF binary cache (LRU 300MB cap)
│       ├── schemas/ai-import.ts      # Zod schemas cho Quiz & Study Guide
│       ├── ebbinghaus.ts             # Thuật toán tính mốc ôn tập lặp lại ngắt quãng
│       └── timetable.ts              # Thuật toán trải lịch tuần + ghép schedule_exceptions
├── vercel.json                       # Cấu hình Cron Job hàng ngày (keep-alive + notify)
└── .env.example
```

## 8. Biến môi trường cần chuẩn bị (`.env.example`)

```env
# Supabase (Database & Auth - Free Tier)
NEXT_PUBLIC_SUPABASE_URL=
NEXT_PUBLIC_SUPABASE_ANON_KEY=
SUPABASE_SERVICE_ROLE_KEY=              # Chỉ dùng ở Cron API server-side

# Google Drive API (OAuth2 - Scope: drive.file)
GOOGLE_CLIENT_ID=
GOOGLE_CLIENT_SECRET=
GOOGLE_REDIRECT_URI=http://localhost:3000/api/drive/callback

# Security & Encryption
APP_ENCRYPTION_SECRET=                  # 32-byte hex để mã hóa refresh_token & optional Gemini Key

# Web Push Notification (VAPID) & Cron
NEXT_PUBLIC_VAPID_PUBLIC_KEY=           # Sinh bằng: npx web-push generate-vapid-keys
VAPID_PRIVATE_KEY=
VAPID_SUBJECT=mailto:your-email@example.com
CRON_SECRET=                            # Bảo vệ endpoint /api/cron/daily-notify
```

## 9. Lộ trình thực thi từng Phase cho Antigravity (Execution Roadmap)

> **Chỉ thị bắt buộc cho Antigravity:** Thực hiện tuần tự từng Phase. Sau mỗi Phase, chạy `npm run typecheck` và `npm run build` đảm bảo 0 lỗi TypeScript/SSR trước khi chuyển sang Phase tiếp theo. Tuyệt đối không gom tất cả vào một lần sinh code khổng lồ.

### Phase 1: Khởi tạo nền móng, Design System, Auth & PWA Shell

* Khởi tạo Next.js 15 + TypeScript + Tailwind CSS + Shadcn/UI + `@serwist/next`.
* Cấu hình 3 font tiếng Việt (`Plus Jakarta Sans`, `Be Vietnam Pro`, `JetBrains Mono`) và hệ màu Light/Dark Soft-Bento.
* Tạo file `supabase/migrations/0001_initial_schema.sql` kèm đầy đủ RLS policies.
* Xây dựng luồng đăng nhập/đăng ký (Email/Password hoặc Google OAuth) + Responsive Shell (Sidebar Laptop / Bottom Tab Bar iPad Mini 7) + `manifest.json` chuẩn PWA iPadOS.
* Viết `src/lib/crypto.ts` (AES-256-GCM) và chuẩn bị trang Cài đặt có nút "Kết nối Google Drive".
* **Tiêu chí nghiệm thu Phase 1:** Build sạch, đăng nhập được, giao diện đổi Light/Dark mượt, hiển thị tốt trên viewport `744x1133` (iPad Mini 7) và `1440x900` (Laptop).

### Phase 2: Học kỳ, Môn học, Cây Chương & Thời khóa biểu Tín chỉ

* CRUD Học kỳ, Môn học (đủ phân loại, màu pastel, emoji), Cây Chương (sắp xếp thứ tự, đánh dấu trạng thái).
* Xây dựng màn hình Thời khóa biểu tuần/ngày xử lý chuẩn: tuần bắt đầu–kết thúc, tuần chẵn/lẻ, Lý thuyết/Thực hành, và ngoại lệ nghỉ/bù/đổi phòng (`schedule_exceptions`).
* Xây dựng Dashboard Bento `Hôm nay` hiển thị lịch hôm nay + tự động tạo `prep_checklists` cho các buổi học ngày mai.
* **Tiêu chí nghiệm thu Phase 2:** Tạo được môn học có lịch tuần 1–15, thêm 1 ngoại lệ đổi phòng vào Thứ 4 tuần này chỉ ảnh hưởng đúng ngày đó, Checklist ngày mai tự hiện trên Dashboard.

### Phase 3: Thư viện PDF (Google Drive API + Offline Cache) & Ghi chú Hybrid (TipTap + Apple Pencil)

* Hoàn thiện luồng OAuth2 Google Drive (`/api/drive/auth`, `/api/drive/callback`) tự tạo thư mục `StudyOS_Library`, mã hóa lưu `refresh_token`.
* Xây dựng `/api/drive/upload` và `/api/drive/file/[fileId]` (stream binary an toàn, hỗ trợ range/cache headers).
* Tích hợp `Dexie.js` để cache binary PDF sau lần tải đầu tiên (giới hạn LRU 300 MB) + quản lý xóa cache trong Cài đặt.
* Xây dựng `PDFViewerWorkspace`: đọc PDF mượt, highlight 3 màu ngữ nghĩa, pin note theo tọa độ %, và công cụ **Region Snapshot** cắt vùng ảnh từ PDF đẩy lên Google Drive.
* Tích hợp **TipTap + KaTeX + Lowlight** (Rich Text + Công thức toán + Code) và **Excalidraw** (`ssr: false`, nút Pencil-Only mode, nhận ảnh cắt từ PDF).
* Áp dụng bố cục Split-pane trên Laptop và **Focus Mode Toggle** 1 chạm trên iPad Mini 7.
* **Tiêu chí nghiệm thu Phase 3:** Upload thành công 1 file PDF lên thư mục `StudyOS_Library` trên Google Drive; mở lại file khi tắt mạng (Offline mode) vẫn hiển thị bình thường; viết được công thức `$$\int_0^1 x^2 dx$$` trong Note; vẽ được bằng chuột/bút trên Excalidraw và tải lại trang không mất nét vẽ.

### Phase 4: Spaced Repetition (Ebbinghaus) & Trình theo dõi "Kiến thức cần làm rõ"

* Xây dựng toàn bộ trang `Kiến thức cần làm rõ` (lọc theo Môn/Trạng thái/Ưu tiên, gắn Deep-link mở thẳng đúng trang PDF gốc, chuyển `resolved` thành Note).
* Kết nối Trigger: Đánh dấu Chương `completed` -> tự tạo lịch ôn `+1, +3, +7, +14, +30 ngày`.
* Hiển thị hàng đợi ôn tập trên Dashboard Bento với 4 nút đánh giá trí nhớ (`Quên` / `Khó` / `Tốt` / `Thuộc làu`).
* Liên kết tự động các mục `clarify_items` đang mở vào Checklist chuẩn bị bài của môn tương ứng.
* **Tiêu chí nghiệm thu Phase 4:** Đánh dấu xong Chương 1 -> xuất hiện lịch ôn vào ngày mai; tạo 1 mục "Chưa hiểu" từ Highlight đỏ trên PDF -> bấm vào link nhảy thẳng lại đúng trang PDF đó.

### Phase 5: Đề cương, Ngân hàng Câu hỏi & Dual-Mode Free AI Engine

* Xây dựng CRUD Đề cương ôn luyện (`study_guides`) và Ngân hàng Câu hỏi (`questions`) hỗ trợ render LaTeX/Code.
* Xây dựng **Mode 2 (Zero-API-Key Smart Prompt Bridge)**: sinh Master Prompt tiếng Việt -> Copy -> Dán JSON -> Validate bằng Zod -> Mở màn hình **Draft Review** chỉnh sửa -> Lưu vào DB.
* Xây dựng **Mode 1 (BYOK Free Gemini API)**: nhập API Key trong Cài đặt, chọn khoảng trang PDF (dùng `pdf-lib` tách trang phía client) hoặc chọn Note -> gọi `/api/ai/generate` -> xử lý lỗi `429` tự động gợi ý chuyển sang Mode 2 -> Mở **Draft Review** -> Lưu vào DB.
* **Tiêu chí nghiệm thu Phase 5:** Import thành công 10 câu trắc nghiệm chứa công thức LaTeX qua Mode 2 không cần API Key; gọi được Mode 1 khi nhập Gemini Free API Key và hiển thị lỗi thân thiện khi nhập sai key hoặc gặp 429.

### Phase 6: Phòng thi Giả lập, Báo cáo Điểm yếu & Web Push Notifications

* Xây dựng `ExamBuilderModal` (lọc theo Môn, nhiều Chương, hoặc Sổ tay Câu sai; chọn `exam` hoặc `practice`).
* Xây dựng `ExamRunner`:
  * Exam Mode: Đồng hồ đếm ngược bền vững, khóa đáp án, Focus Lock (đếm rời tab), tự nộp khi hết giờ, phím tắt Laptop, **Scratchpad Apple Pencil mini**.
  * Practice Mode: Hiện đáp án & giải thích tức thì + nút đẩy vào "Cần làm rõ".
* Xây dựng màn hình Báo cáo sau thi: Biểu đồ `% đúng` theo từng Chương, cảnh báo đỏ Chương `< 60%`, nút 1 chạm đẩy Chương yếu vào lịch ôn gấp, tự động cập nhật `wrong_count` cho Sổ tay Câu sai.
* Thiết lập Web Push Notification (VAPID) + Vercel Cron (`/api/cron/daily-notify` trong `vercel.json`) vừa gửi thông báo nhắc học hàng ngày vừa giữ Supabase Free không bị pause sau 7 ngày.
* **Tiêu chí nghiệm thu Phase 6:** Hoàn thành 1 bài thi Exam Mode -> rời tab 1 lần được ghi nhận -> hết giờ tự nộp -> báo cáo chỉ rõ Chương sai nhiều và câu sai xuất hiện trong Sổ tay Câu sai; chạy kiểm thử endpoint cron trả `200 OK`.