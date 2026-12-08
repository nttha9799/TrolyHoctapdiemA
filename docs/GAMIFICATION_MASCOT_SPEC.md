# GAMIFICATION_MASCOT_SPEC.md — Đặc tả Chi tiết Module Linh vật "Mèo Đần Tiến Hóa"

> **Mục đích tài liệu:** File đặc tả độc lập, sẵn sàng bàn giao trực tiếp cho **Antigravity** để lập trình và tích hợp module Gamification + Linh vật + Bộ Icon PWA vào hệ thống trợ lý học tập cá nhân (Next.js App Router + TypeScript + Tailwind CSS + Supabase).
> **Phiên bản:** 2.0 (Chốt cơ chế tối giản, chống spam 3 lớp, Proof-of-Study Check-in, 5 bậc Streak Multiplier, mốc ngày 03:00 sáng, Streak Freeze tự động & đồng bộ đầy đủ 6 hình minh họa + bộ Favicon/PWA Icon).

---

## 1. Triết lý Thiết kế & Phạm vi Module

* **Học thật là trung tâm, Gamification là động lực nền:** Không xây cửa hàng (Shop), không tiền ảo, không Daily Quests ngẫu nhiên rườm rà, không bảng xếp hạng gây quá tải.
* **Chỉn chu và luôn trong tầm mắt:** Linh vật xuất hiện nổi bật tại **Dashboard (Mascot Bento Card)** và gọn gàng tại **Sidebar / Top Bar (Mini Mascot Pill)**, luôn cho người dùng biết chính xác **còn thiếu bao nhiêu EXP (và tương đương bao nhiêu bài học/đề thi)** để lên cấp và tiến hóa sang giai đoạn kế tiếp.
* **Chống tự gian lận triệt để:** Toàn bộ tính toán EXP, kiểm tra điều kiện hợp lệ, tính ngày học (`study_date`) và nâng cấp Linh vật phải chạy **server-side (PostgreSQL RPC / Route Handler)** — tuyệt đối không tin tưởng thời gian thiết bị hay giá trị EXP gửi từ trình duyệt.
* **Hệ nhận diện thống nhất:**
  * Màu chủ đạo: **Berry Pink `#BC3461`**
  * Màu điểm nhấn: **Warm Gold `#FFD166`**
  * Nền giao diện: Light Mode **`#FAF9F6`** / Dark Mode **`#121214`**
  * Font tiếng Việt: **Plus Jakarta Sans** (Tiêu đề) + **Be Vietnam Pro** (Nội dung)

---

## 2. Lộ trình Tiến hóa Linh vật (6 Giai đoạn — Mèo Cam-Trắng Đần Độn)

### 2.1. Quy chuẩn Mỹ thuật (Art Direction)
* **Nhân vật xuyên suốt:** Mèo mướp lông cam–trắng thân hình mũm mĩm, phong cách vẽ tay 2D Indie (*Hand-drawn 2D Indie Illustration*), nét viền mực nâu trầm hữu cơ (`#3D231D`), tô màu mảng phẳng sạch, không viền sticker, không bóng nhựa 3D.
* **Điểm nhận diện đồng nhất ở cả 6 Stage:** Đôi mắt tròn to hơi lé/ngơ đặc trưng, mũ tốt nghiệp trắng có tua vàng `#FFD166`, điểm nhấn hồng berry `#BC3461`, và huy hiệu chữ **H** màu vàng trên trang phục.
* **Định dạng Asset sẵn sàng trong gói:** Toàn bộ 6 ảnh tại `public/mascots/stage-{1..6}.png` đã được xử lý **nền trong suốt (Transparent PNG 1024×1024px)**, khử viền sáng để hiển thị mượt trên cả Light Mode (`#FAF9F6`) lẫn Dark Mode (`#121214`), căn giữa đồng đều với khoảng đệm an toàn ~10%. Bản nền kem phẳng `#FAF9F6` đi kèm trong thư mục `assets-source/mascots-cream/`.

### 2.2. Bảng 6 Giai đoạn Tiến hóa & Mốc Cấp độ

Công thức EXP cần để lên từ cấp $L$ sang cấp $L+1$:

$$\text{xpToNextLevel}(L) = 80 + (L - 1) \times 15$$

Tổng EXP tích lũy tối thiểu để đạt cấp $L$:

$$\text{totalXpForLevel}(L) = \sum_{i=1}^{L-1} (80 + (i - 1) \times 15) = (L - 1) \times 80 + 15 \times \frac{(L - 1)(L - 2)}{2}$$

| Stage | Khoảng Level | Tổng EXP đạt mốc | Thời gian ước tính *(~100 XP/ngày)* | Tên Giai đoạn & Danh hiệu | Ngoại hình & Biểu cảm | Idle Animation | Asset Path |
| :---: | :---: | :---: | :---: | :--- | :--- | :---: | :--- |
| **1** | **Lv. 1 – 5** | `0 XP` | Ngày 1 | **Mèo Mầm Non Đần Độn**<br>*(Kẻ Vô Tri Học Đường)* | Nằm bẹp dáng ổ bánh mì (*loaf*), cổ đeo yếm kem viền `#BC3461` có chữ **H**, đội mũ tốt nghiệp trắng nghiêng, thè lưỡi (*blep*), mắt vô định. | `squish-breathe` (3s) | `/mascots/stage-1.png` |
| **2** | **Lv. 6 – 12** | `550 XP` | ~6 ngày | **Mèo Tập Đi Học**<br>*(Mèo Học Sinh 2 Chân)* | **Đứng bằng 2 chân**, mặc áo len gile kem chữ **H**, đeo balo hồng berry `#BC3461`, tay gặm bút chì vàng, tay ôm vở ghi chép. | `squish-breathe` (3s) | `/mascots/stage-2.png` |
| **3** | **Lv. 13 – 20** | `1,950 XP` | ~20 ngày | **Mèo Chiến Binh Cày Đêm**<br>*(Chiến Thần Thức Đêm)* | Đứng tấn chiến binh 2 chân, quấn băng đô `#BC3461` dưới mũ tốt nghiệp, mắt có quầng thâm thiếu ngủ, vung kiếm bút chì, ôm khiên giáo trình, cài cốc cà phê nóng ngang hông. | `subtle-sway` (2.5s) | `/mascots/stage-3.png` |
| **4** | **Lv. 21 – 30** | `4,450 XP` | ~45 ngày | **Mèo Cử Nhân Tri Thức**<br>*(Cử Nhân Biết Đọc)* | Đứng thẳng tự hào, mặc áo thụng cử nhân xám than phối khăn choàng `#BC3461` + chữ **H**, đeo kính cận gọng tròn ngố, cầm cuộn bằng tốt nghiệp buộc ruy-băng. | `subtle-sway` (2.5s) | `/mascots/stage-4.png` |
| **5** | **Lv. 31 – 45** | `8,925 XP` | ~3 tháng | **Mèo Cyborg Học Máy**<br>*(Người Máy 4.0)* | Lơ lửng bằng giày phản lực, mặc giáp cơ khí trắng–xám viền `#BC3461` + chữ **H**, kính đơn tròng quét dữ liệu, cầm máy tính bảng, đỉnh mũ gắn anten Wi-Fi, tai xì khói quá tải. | `float-hover` (3s, ±6px) | `/mascots/stage-5.png` |
| **6** | **Lv. 46+** | `18,450 XP` | ~6 tháng | **Mèo Thiên Thần Thủ Khoa**<br>*(Thánh Học Đại Học)* | Bay thiền định phía trên chồng giáo trình, mặc áo choàng trắng viền `#BC3461` khóa chữ **H**, đôi cánh lông vũ trắng, mũ tốt nghiệp lơ lửng cùng vòng hào quang vàng `#FFD166`, cầm quyền trượng bút chì. | `float-hover` (3s, ±6px) | `/mascots/stage-6.png` |

> Dữ liệu cấu hình chi tiết (danh sách câu thoại theo ngữ cảnh từng Stage, ngưỡng cấp độ, tên animation) đã được đóng gói sẵn tại `public/mascots/mascot-config.json` để frontend import trực tiếp.

---

## 3. Cơ chế Điểm danh bằng Học thật (Proof-of-Study), Hệ số Streak & Bảo hiểm Chuỗi

### 3.1. Quy tắc "Không nút bấm — Học thật mới điểm danh"
* Hệ thống **không tạo nút bấm "Điểm danh"** thủ công để loại bỏ tình trạng mở app bấm lấy chuỗi rồi thoát.
* Trong mỗi ngày học (`study_date`), khi người dùng tích lũy đạt tối thiểu **`15 Base EXP` hợp lệ**, server tự động:
  1. Bật trạng thái **Đã điểm danh hôm nay (`checked_in = true`)**.
  2. Tăng `current_streak` lên `+1` (nếu hôm qua đã điểm danh hoặc đã được đóng băng bởi Streak Freeze; ngược lại đặt `current_streak = 1`).
  3. Cộng thêm **`+5 Base EXP`** thưởng duy trì kỷ luật ngày (chỉ 1 lần duy nhất mỗi ngày qua khóa `daily_checkin:<YYYY-MM-DD>`).

### 3.2. Biên ngày học `03:00 AM` Server-Side
* Mọi mốc ngày học (`study_date`) được tính duy nhất trên **Server PostgreSQL** theo múi giờ Việt Nam (`Asia/Ho_Chi_Minh`) dịch lùi 3 giờ:
  ```sql
  ((NOW() AT TIME ZONE 'Asia/Ho_Chi_Minh') - INTERVAL '3 hours')::DATE
  ```
* **Ý nghĩa nghiệp vụ:** Hoạt động học từ `03:00` hôm nay đến `02:59` sáng hôm sau thuộc cùng 1 `study_date`. Sinh viên thức cày bài đến 1–2 giờ sáng vẫn nối mạch chuỗi liên tục và không thể chỉnh đồng hồ trên Laptop/iPad để gian lận.

### 3.3. Bảng 5 Bậc Hệ số Nhân Streak & Tách biệt Trần Ngày (Base Cap)
* **Nguyên tắc chống xung đột trần:** Trần ngày **`150 Base EXP / study_date`** được áp dụng **TRƯỚC khi nhân hệ số Streak**. Sau khi cắt trần Base EXP, hệ thống mới nhân với `streak_multiplier` đang hoạt động để tính EXP thực nhận (`awarded_xp = ROUND(eligible_base_xp * streak_multiplier)`).
* Nhờ đó, người duy trì chuỗi dài luôn nhận được lợi thế thực sự ngay cả vào những ngày ôn thi cường độ cao.

| Độ dài Streak hợp lệ (`current_streak`) | Hệ số nhân (`streak_multiplier`) | Trần Base EXP / ngày | Tổng EXP thực nhận tối đa / ngày |
| :--- | :---: | :---: | :---: |
| **Ngày đơn lẻ (1 – 2 ngày)** | `x1.0` | `150 Base XP` | **`150 XP`** |
| **3 – 6 ngày liên tiếp** | `x1.1` | `150 Base XP` | **`165 XP`** |
| **7 – 13 ngày liên tiếp** | `x1.2` | `150 Base XP` | **`180 XP`** |
| **14 – 29 ngày liên tiếp** | `x1.3` | `150 Base XP` | **`195 XP`** |
| **30+ ngày liên tiếp** | `x1.5` *(Trần cứng)* | `150 Base XP` | **`225 XP`** |

### 3.4. Bảo hiểm Chuỗi Tự động (Streak Freeze)
* **Cách nhận:** Mỗi khi `current_streak` chạm bội số của **7 ngày** (`7, 14, 21, 28...`), hệ thống tự động cộng `+1` lá chắn vào `streak_freezes` (tối đa lưu trữ **`2` lá chắn** trong kho — không cộng dồn quá 2).
* **Cách kích hoạt:** Khi người dùng quay lại học sau khi bỏ trống đúng `gap_days` ngày học (`gap_days = current_study_date - last_checkin_date - 1`):
  * Nếu `gap_days > 0` và `gap_days <= streak_freezes`: hệ thống tự trừ `gap_days` lá chắn, **giữ nguyên `current_streak` và hệ số nhân** (không cộng thêm ngày cho ngày nghỉ), sau đó cộng `+1` khi hoàn tất mốc `15 Base EXP` hôm nay, và hiển thị thông báo nhẹ trên Mascot Card.
  * Nếu `gap_days > streak_freezes`: chuỗi reset về `0` (sẽ thành `1` khi đủ 15 Base EXP hôm nay), giữ nguyên `longest_streak` kỷ lục.

---

## 4. Nguồn Kiếm EXP & Kiến trúc 3 Lớp Khóa Chống Spam

### 4.1. Bảng Nguồn EXP Hợp lệ

| Mã hành động (`action_type`) | Mô tả nghiệp vụ | Base EXP | Khóa duy nhất (`source_key`) | Quality Gate (Điều kiện hợp lệ bắt buộc) | Giới hạn ngày |
| :--- | :--- | :---: | :--- | :--- | :---: |
| `exam_mode_submit` | Nộp bài Phòng thi giả lập (Exam Mode bấm giờ) | `+40` | `exam_attempt:<attempt_id>` | Đề có `>= 5` câu hỏi, thời gian làm thực tế `>= questions * 5 giây`, nộp hợp lệ (không bấm nộp tức thì). | Tối đa 2 đề/ngày |
| `exam_high_score_bonus` | Bonus điểm giỏi `>= 8.0/10` trong Exam Mode | `+15` | `exam_bonus:<attempt_id>` | Gắn kèm 1 `exam_mode_submit` hợp lệ đạt điểm `>= 80%`. | Tối đa 2 lần/ngày |
| `practice_mode_complete` | Hoàn thành 1 phiên Ôn luyện (Practice Mode) | `+20` | `practice_session:<session_id>` | Hoàn thành tối thiểu `>= 5` câu hỏi mới trong phiên. | Tối đa 3 phiên/ngày |
| `spaced_review_done` | Ôn lại bài cũ theo lịch nhắc Ebbinghaus (+1/+3/+7/+14) | `+20` | `ebbinghaus:<review_item_id>` | Chỉ tính khi đã đến hoặc qua `due_date`, có mở tài liệu/ghi chú liên kết tối thiểu `>= 60 giây`. | Tối đa 3 bài/ngày |
| `clarify_resolved` | Chuyển 1 mục "Kiến thức cần làm rõ" sang "Đã thông" | `+20` | `clarify_resolved:<clarify_id>` | Mục này đã được tạo trước đó **tối thiểu 30 phút** (`NOW() - created_at >= 30m`) **VÀ** có nội dung giải đáp `resolution_note` dài **>= 20 ký tự có nghĩa** (đã trim khoảng trắng). | Tối đa 3 mục/ngày |
| `wrong_book_retry` | Làm đúng lại câu trong "Sổ tay câu sai" | `+15` | `wrong_retry:<retry_batch_id>` | Batch chứa tối thiểu `>= 5` câu từng làm sai và trả lời đúng lại `>= 80%`. | Tối đa 2 batch/ngày |
| `lesson_prep_done` | Hoàn thành checklist "Chuẩn bị bài trước buổi học" | `+10` | `lesson_prep:<session_id>` | Thực hiện trước giờ bắt đầu tiết học trên Thời khóa biểu, mở giáo trình/ghi chú tối thiểu `>= 3 phút`. | Tối đa 3 buổi/ngày |
| `daily_checkin_bonus` | Tự động thưởng khi cán mốc Điểm danh học thật | `+5` | `daily_checkin:<YYYY-MM-DD>` | Tự động kích hoạt 1 lần/ngày khi tổng `daily_base_xp` trong `study_date` đạt `>= 15`. | 1 lần/ngày |

### 4.2. Tóm tắt 3 Lớp Khóa Chống Gian Lận
1. **Lớp 1 — Khóa duy nhất tầng CSDL (Idempotency):** Cột `UNIQUE (user_id, source_key)` trên bảng `xp_transactions`. Chuyển trạng thái *Chưa hiểu ↔ Đã thông* nhiều lần trên cùng 1 mục, hoặc gửi lặp request bấm nút nộp bài sẽ bị từ chối ở tầng DB (`ON CONFLICT DO NOTHING`) và không cộng thêm 1 điểm nào.
2. **Lớp 2 — Cổng chất lượng (Quality Gate):** Mọi Route Handler / Server Action trước khi gọi RPC cộng XP phải truy vấn bản ghi gốc trong DB (ví dụ bảng `clarifications`, `exam_attempts`, `review_schedules`) để xác minh mốc thời gian tạo, độ dài ghi chép, số lượng câu hỏi và thời lượng làm bài thực tế.
3. **Lớp 3 — Trần Ngày & Định mức hành động (Daily Base Cap):** Giới hạn cứng `150 Base EXP / study_date` cộng với định mức số lần/ngày theo từng `action_type`. Nếu người dùng tiếp tục học thêm sau khi chạm trần, mọi tính năng học tập vẫn lưu tiến độ bình thường, chỉ hiển thị nhãn nhẹ *"Hôm nay mèo đã no kiến thức (150/150 Base XP), giữ sức mai học tiếp nhé!"*.

---

## 5. Thiết kế Cơ sở Dữ liệu (Supabase PostgreSQL + RLS + Atomic RPC)

Chỉ dùng đúng **2 bảng gọn nhẹ** để không làm phình hệ thống. Chạy trực tiếp đoạn migration SQL dưới đây trong Supabase SQL Editor:

```sql
-- 1. Bảng hồ sơ Linh vật (1 dòng / user)
CREATE TABLE IF NOT EXISTS public.mascot_profiles (
  user_id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  total_xp INTEGER NOT NULL DEFAULT 0 CHECK (total_xp >= 0),
  current_level INTEGER NOT NULL DEFAULT 1 CHECK (current_level >= 1),
  current_stage SMALLINT NOT NULL DEFAULT 1 CHECK (current_stage BETWEEN 1 AND 6),
  current_streak INTEGER NOT NULL DEFAULT 0 CHECK (current_streak >= 0),
  longest_streak INTEGER NOT NULL DEFAULT 0 CHECK (longest_streak >= 0),
  streak_freezes SMALLINT NOT NULL DEFAULT 0 CHECK (streak_freezes BETWEEN 0 AND 2),
  last_checkin_date DATE NULL,
  last_freeze_used_date DATE NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 2. Nhật ký giao dịch EXP (chống spam tuyệt đối bằng UNIQUE source_key)
CREATE TABLE IF NOT EXISTS public.xp_transactions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  action_type TEXT NOT NULL,
  source_key TEXT NOT NULL,
  study_date DATE NOT NULL,
  base_xp INTEGER NOT NULL CHECK (base_xp > 0),
  multiplier NUMERIC(3,2) NOT NULL DEFAULT 1.00,
  awarded_xp INTEGER NOT NULL CHECK (awarded_xp > 0),
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT uq_xp_user_source_key UNIQUE (user_id, source_key)
);

CREATE INDEX IF NOT EXISTS idx_xp_tx_user_study_date
  ON public.xp_transactions (user_id, study_date);

CREATE INDEX IF NOT EXISTS idx_xp_tx_user_action_date
  ON public.xp_transactions (user_id, action_type, study_date);

-- Bật Row Level Security (chỉ user tự đọc hồ sơ của mình; ghi bắt buộc qua RPC SECURITY DEFINER)
ALTER TABLE public.mascot_profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.xp_transactions ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users view own mascot_profile"
  ON public.mascot_profiles FOR SELECT
  USING (auth.uid() = user_id);

CREATE POLICY "Users view own xp_transactions"
  ON public.xp_transactions FOR SELECT
  USING (auth.uid() = user_id);

-- Helper: tính hệ số Streak theo 5 bậc
CREATE OR REPLACE FUNCTION public.get_streak_multiplier(p_streak INTEGER)
RETURNS NUMERIC(3,2)
LANGUAGE sql IMMUTABLE AS $$
  SELECT CASE
    WHEN p_streak >= 30 THEN 1.50
    WHEN p_streak >= 14 THEN 1.30
    WHEN p_streak >= 7  THEN 1.20
    WHEN p_streak >= 3  THEN 1.10
    ELSE 1.00
  END;
$$;

-- Helper: tính Level và Stage từ total_xp theo công thức xp(L->L+1) = 80 + (L-1)*15
CREATE OR REPLACE FUNCTION public.compute_level_and_stage(p_total_xp INTEGER)
RETURNS TABLE(level INTEGER, stage SMALLINT, level_floor_xp INTEGER, next_level_xp INTEGER)
LANGUAGE plpgsql IMMUTABLE AS $$
DECLARE
  v_lv INTEGER := 1;
  v_acc INTEGER := 0;
  v_req INTEGER := 80;
BEGIN
  WHILE p_total_xp >= v_acc + v_req LOOP
    v_acc := v_acc + v_req;
    v_lv := v_lv + 1;
    v_req := 80 + (v_lv - 1) * 15;
  END LOOP;

  level := v_lv;
  level_floor_xp := v_acc;
  next_level_xp := v_acc + v_req;
  stage := CASE
    WHEN v_lv >= 46 THEN 6
    WHEN v_lv >= 31 THEN 5
    WHEN v_lv >= 21 THEN 4
    WHEN v_lv >= 13 THEN 3
    WHEN v_lv >= 6  THEN 2
    ELSE 1
  END;
  RETURN NEXT;
END;
$$;

-- RPC nguyên tử: Cộng EXP + Kiểm tra Daily Cap + Proof-of-Study Check-in + Streak Freeze
CREATE OR REPLACE FUNCTION public.award_study_xp(
  p_user_id UUID,
  p_action_type TEXT,
  p_source_key TEXT,
  p_requested_base_xp INTEGER,
  p_action_daily_limit INTEGER DEFAULT 10,
  p_metadata JSONB DEFAULT '{}'::jsonb
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_study_date DATE := ((NOW() AT TIME ZONE 'Asia/Ho_Chi_Minh') - INTERVAL '3 hours')::DATE;
  v_profile public.mascot_profiles%ROWTYPE;
  v_daily_base_used INTEGER;
  v_action_count INTEGER;
  v_remaining_base INTEGER;
  v_eligible_base INTEGER;
  v_new_daily_base INTEGER;
  v_streak INTEGER;
  v_freezes SMALLINT;
  v_gap_days INTEGER;
  v_freeze_consumed BOOLEAN := FALSE;
  v_checked_in_now BOOLEAN := FALSE;
  v_multiplier NUMERIC(3,2);
  v_awarded_xp INTEGER := 0;
  v_checkin_bonus_awarded INTEGER := 0;
  v_old_level INTEGER;
  v_old_stage SMALLINT;
  v_new_total_xp INTEGER;
  v_calc RECORD;
BEGIN
  IF p_requested_base_xp <= 0 THEN
    RETURN jsonb_build_object('status', 'invalid_xp');
  END IF;

  -- Đảm bảo profile tồn tại và khóa dòng để tránh race condition
  INSERT INTO public.mascot_profiles (user_id)
  VALUES (p_user_id)
  ON CONFLICT (user_id) DO NOTHING;

  SELECT * INTO v_profile
  FROM public.mascot_profiles
  WHERE user_id = p_user_id
  FOR UPDATE;

  -- Lớp 1: Idempotency check
  IF EXISTS (
    SELECT 1 FROM public.xp_transactions
    WHERE user_id = p_user_id AND source_key = p_source_key
  ) THEN
    RETURN jsonb_build_object('status', 'duplicate_ignored', 'awarded_xp', 0);
  END IF;

  -- Kiểm tra định mức hành động trong ngày
  SELECT COUNT(*) INTO v_action_count
  FROM public.xp_transactions
  WHERE user_id = p_user_id
    AND action_type = p_action_type
    AND study_date = v_study_date;

  IF v_action_count >= p_action_daily_limit THEN
    RETURN jsonb_build_object('status', 'action_limit_reached', 'awarded_xp', 0);
  END IF;

  -- Lớp 3: Trần 150 Base EXP / ngày (trước khi nhân Streak)
  SELECT COALESCE(SUM(base_xp), 0) INTO v_daily_base_used
  FROM public.xp_transactions
  WHERE user_id = p_user_id AND study_date = v_study_date;

  v_remaining_base := GREATEST(0, 150 - v_daily_base_used);
  IF v_remaining_base <= 0 THEN
    RETURN jsonb_build_object('status', 'daily_cap_reached', 'awarded_xp', 0);
  END IF;

  v_eligible_base := LEAST(p_requested_base_xp, v_remaining_base);
  v_new_daily_base := v_daily_base_used + v_eligible_base;

  v_streak := v_profile.current_streak;
  v_freezes := v_profile.streak_freezes;
  v_old_level := v_profile.current_level;
  v_old_stage := v_profile.current_stage;

  -- Xử lý Proof-of-Study Check-in nếu hôm nay chưa điểm danh và vừa cán mốc >= 15 Base EXP
  IF (v_profile.last_checkin_date IS NULL OR v_profile.last_checkin_date < v_study_date)
     AND v_new_daily_base >= 15 THEN
    v_checked_in_now := TRUE;

    IF v_profile.last_checkin_date IS NULL THEN
      v_streak := 1;
    ELSE
      v_gap_days := (v_study_date - v_profile.last_checkin_date) - 1;
      IF v_gap_days = 0 THEN
        v_streak := v_streak + 1;
      ELSIF v_gap_days > 0 AND v_gap_days <= v_freezes THEN
        v_freezes := v_freezes - v_gap_days;
        v_streak := v_streak + 1;
        v_freeze_consumed := TRUE;
      ELSE
        v_streak := 1;
      END IF;
    END IF;

    -- Thưởng Streak Freeze tại mỗi mốc bội số 7 ngày (tối đa 2)
    IF v_streak > 0 AND (v_streak % 7 = 0) AND v_freezes < 2 THEN
      v_freezes := LEAST(2, v_freezes + 1);
    END IF;
  END IF;

  v_multiplier := public.get_streak_multiplier(GREATEST(v_streak, 1));
  v_awarded_xp := ROUND(v_eligible_base * v_multiplier)::INTEGER;

  INSERT INTO public.xp_transactions (
    user_id, action_type, source_key, study_date, base_xp, multiplier, awarded_xp, metadata
  ) VALUES (
    p_user_id, p_action_type, p_source_key, v_study_date, v_eligible_base, v_multiplier, v_awarded_xp, p_metadata
  );

  -- Tự động ghi nhận +5 Base EXP thưởng Check-in nếu còn chỗ trong trần 150 Base EXP
  IF v_checked_in_now THEN
    IF v_new_daily_base < 150 THEN
      v_checkin_bonus_awarded := ROUND(LEAST(5, 150 - v_new_daily_base) * v_multiplier)::INTEGER;
      INSERT INTO public.xp_transactions (
        user_id, action_type, source_key, study_date, base_xp, multiplier, awarded_xp, metadata
      ) VALUES (
        p_user_id,
        'daily_checkin_bonus',
        'daily_checkin:' || v_study_date::TEXT,
        v_study_date,
        LEAST(5, 150 - v_new_daily_base),
        v_multiplier,
        v_checkin_bonus_awarded,
        jsonb_build_object('streak', v_streak, 'freeze_consumed', v_freeze_consumed)
      ) ON CONFLICT (user_id, source_key) DO NOTHING;
    END IF;
  END IF;

  v_new_total_xp := v_profile.total_xp + v_awarded_xp + v_checkin_bonus_awarded;
  SELECT * INTO v_calc FROM public.compute_level_and_stage(v_new_total_xp);

  UPDATE public.mascot_profiles
  SET
    total_xp = v_new_total_xp,
    current_level = v_calc.level,
    current_stage = v_calc.stage,
    current_streak = v_streak,
    longest_streak = GREATEST(longest_streak, v_streak),
    streak_freezes = v_freezes,
    last_checkin_date = CASE WHEN v_checked_in_now THEN v_study_date ELSE last_checkin_date END,
    last_freeze_used_date = CASE WHEN v_freeze_consumed THEN v_study_date ELSE last_freeze_used_date END,
    updated_at = NOW()
  WHERE user_id = p_user_id;

  RETURN jsonb_build_object(
    'status', 'awarded',
    'study_date', v_study_date,
    'base_xp', v_eligible_base,
    'multiplier', v_multiplier,
    'awarded_xp', v_awarded_xp + v_checkin_bonus_awarded,
    'total_xp', v_new_total_xp,
    'level', v_calc.level,
    'stage', v_calc.stage,
    'leveled_up', v_calc.level > v_old_level,
    'evolved', v_calc.stage > v_old_stage,
    'checked_in_now', v_checked_in_now,
    'freeze_consumed', v_freeze_consumed,
    'current_streak', v_streak,
    'streak_freezes', v_freezes
  );
END;
$$;
```

---

## 6. Thiết kế Giao diện (UI/UX Soft-Bento cho Laptop & iPad Mini 7)

### 6.1. Hai vị trí xuất hiện bắt buộc của Linh vật
1. **Dashboard — Mascot Bento Card (Chính diện đầu trang):**
   * **Bố cục Laptop (`>= 1024px`) & iPad Mini 7 ngang (`1133px`):** Thẻ bo góc `24px`, nền `#FFFFFF` (Light) / `#1A1A1F` (Dark), viền mảnh `1px`. Trái: Ảnh linh vật `136×136px` kèm hiệu ứng Idle Animation + bong bóng câu thoại nhỏ. Phải:
     * Dòng 1: Tên giai đoạn + Badge `Lv. X` nền `#BC3461` chữ trắng + Pill Streak (`🔥 14 ngày · x1.3`) + Biểu tượng lá chắn Freeze (`🛡️ 2/2`).
     * Dòng 2: **Thanh tiến độ lên cấp hiện tại** (màu `#BC3461` chuyển nhẹ sang `#FFD166` ở đầu thanh): ghi rõ `120 / 155 XP (Còn 35 XP nữa lên Lv. 7)`.
     * Dòng 3: **Bộ đếm tiến hóa kế tiếp (Evolution ETA):** Ghi rõ `Còn 1,180 XP để tiến hóa thành Mèo Chiến Binh Cày Đêm (Lv. 13) ≈ 12 ngày giữ Streak`.
     * Dòng 4: Trạng thái điểm danh hôm nay (`Đã điểm danh hôm nay ✓` màu xanh dịu, hoặc `Còn 15/15 Base XP để điểm danh hôm nay` kèm nút lối tắt 1 chạm sang bài ôn gần nhất).
   * **Bố cục iPad Mini 7 dọc (`744px`) & Mobile:** Thu gọn thành thẻ ngang gọn (`96×96px` ảnh mèo bên trái, thông tin cấp độ + thanh EXP + ETA bên phải) để không chiếm quá 25% chiều cao màn hình đầu tiên.
2. **Global Navigation — Mini Mascot Pill (Luôn hiển thị):**
   * Đặt ở đáy Sidebar (Laptop) hoặc góc phải Top Bar (iPad Mini 7): Avatar tròn nhỏ `36×36px` của Stage hiện tại + số `Lv. X` + vòng tròn tiến độ mỏng màu `#BC3461` quanh viền avatar + chấm trạng thái điểm danh hôm nay. Bấm vào mở nhanh **Mascot Evolution Drawer** xem lộ trình 6 Stage (Stage đã mở hiện sắc nét, Stage chưa mở hiện bóng đen silhouette + điều kiện cấp độ để tạo tò mò).

### 6.2. Phản hồi Vi tương tác (Micro-interactions)
* **Toast cộng EXP:** Khi hoàn thành bài thi/ôn bài, hiện toast gọn ở góc dưới: `+52 XP (40 Base × 1.3 Streak)`.
* **Evolution Celebration Modal:** Chỉ bật toàn màn hình khi `evolved === true` (5 lần trong suốt hành trình Stage 1 → 6), hiệu ứng pháo giấy tối giản (`canvas-confetti` theo bảng màu `#BC3461` & `#FFD166`), so sánh nhanh Stage cũ → Stage mới. Không bật popup làm phiền ở các lần lên cấp thường.

---

## 7. Tích hợp Bộ Favicon & PWA App Icon (Mèo Siêu Đần Độn Level 1)

Bộ 8 file icon chuẩn hóa trên nền đặc **`#BC3461`** đã nằm sẵn tại thư mục `public/icons/` trong gói ZIP này:

| File | Kích thước | Mục đích |
| :--- | :---: | :--- |
| `public/icons/logo-original-1024.png` | `1024×1024` | Ảnh gốc độ phân giải cao (dùng cho màn hình Login / About / Splash) |
| `public/icons/icon-512.png` | `512×512` | Manifest PWA độ phân giải cao |
| `public/icons/icon-192.png` | `192×192` | Manifest PWA tiêu chuẩn |
| `public/icons/icon-maskable-512.png` | `512×512` | Bản Maskable đã co cụm mặt mèo vào vùng an toàn 78% trên nền `#BC3461` |
| `public/icons/apple-touch-icon.png` | `180×180` | Icon màn hình chính iPad Mini 7 (nền đặc không alpha để iPadOS tự bo Squircle) |
| `public/icons/favicon-32x32.png` | `32×32` | Tab trình duyệt Retina |
| `public/icons/favicon-16x16.png` | `16×16` | Tab trình duyệt chuẩn |
| `public/icons/favicon.ico` | `16/32/48` | Favicon đa kích thước tương thích mọi trình duyệt |

### Cấu hình Next.js mẫu (`app/manifest.ts` & `app/layout.tsx`)

```ts
// app/manifest.ts
import type { MetadataRoute } from 'next';

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'H-Study — Trợ lý Học tập Cá nhân',
    short_name: 'H-Study',
    description: 'Trợ lý học tập đại học kèm Linh vật Mèo Đần Tiến Hóa',
    start_url: '/',
    display: 'standalone',
    background_color: '#FAF9F6',
    theme_color: '#BC3461',
    icons: [
      { src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png' },
      { src: '/icons/icon-512.png', sizes: '512x512', type: 'image/png' },
      { src: '/icons/icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
    ],
  };
}
```

```ts
// Trích đoạn metadata trong app/layout.tsx
export const metadata = {
  title: 'H-Study — Trợ lý Học tập',
  icons: {
    icon: [
      { url: '/icons/favicon.ico', sizes: 'any' },
      { url: '/icons/favicon-16x16.png', sizes: '16x16', type: 'image/png' },
      { url: '/icons/favicon-32x32.png', sizes: '32x32', type: 'image/png' },
    ],
    apple: [{ url: '/icons/apple-touch-icon.png', sizes: '180x180', type: 'image/png' }],
  },
  appleWebApp: {
    capable: true,
    statusBarStyle: 'default',
    title: 'H-Study',
  },
};
```

---

## 8. Tiêu chí Nghiệm thu (Acceptance Criteria cho Antigravity)

1. **Test chống spam Idempotency:** Chuyển 1 mục *Kiến thức cần làm rõ* từ `Chưa hiểu` → `Đã thông` → `Chưa hiểu` → `Đã thông`: chỉ cộng EXP đúng lần đầu hợp lệ, lần 2 trả về `duplicate_ignored`.
2. **Test Quality Gate:** Tạo 1 mục *Kiến thức cần làm rõ* mới rồi bấm `Đã thông` ngay sau 1 phút (hoặc ghi chú dưới 20 ký tự) → đổi trạng thái thành công nhưng **cộng `0 XP`** kèm giải thích nhẹ.
3. **Test biên ngày 03:00 AM:** Hoàn thành 1 bài ôn lúc `01:30 AM` giờ Việt Nam → `study_date` trong `xp_transactions` phải ghi nhận là ngày hôm trước, không làm đứt chuỗi.
4. **Test tách trần Base Cap vs Multiplier:** Tài khoản ở Streak 30 ngày (`x1.5`) thực hiện các tác vụ tổng `160 Base XP` trong ngày → chỉ tính tối đa `150 Base XP`, nhân hệ số thành **`225 XP`** thực nhận.
5. **Test Streak Freeze:** User có `current_streak = 7`, `streak_freezes = 1`, bỏ trống 1 ngày rồi học đủ `15 Base EXP` vào ngày kế tiếp → `streak_freezes` giảm về `0`, `current_streak` tăng thành `8` (không bị reset về 1).
6. **Test hiển thị đa thiết bị:** Kiểm tra ảnh `/mascots/stage-1.png` → `stage-6.png` hiển thị sắc nét không viền trắng trên cả Light Mode (`#FAF9F6`) và Dark Mode (`#121214`), và icon màn hình chính trên iPad Mini 7 bo góc Squircle sạch không dính viền đen.
