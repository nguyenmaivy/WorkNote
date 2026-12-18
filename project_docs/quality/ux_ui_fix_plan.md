# Kế Hoạch Kiểm Tra & Chỉnh Sửa Lỗi UX/UI — WorkNote (VietLearn AI Lab)

> **Ngày lập:** 2026-12-18  
> **Phương pháp kiểm tra:** Kiểm tra trực quan thực tế trên ứng dụng đang chạy tại `http://localhost:3000` (ảnh chụp màn hình + đo đạc DOM/CSS/Accessibility/Console/Network) trên 3 viewport: **Desktop (`1440×900`)**, **Tablet (`768×1024`)**, và **Mobile (`390×844`)**. Không kết luận lỗi hiển thị chỉ dựa trên source code.  
> **Trạng thái runtime khi kiểm tra:** `0` console errors | `0` failed network requests (`50/50`) | `0` horizontal overflow trên cả 3 viewport.

---

## Quyết Định Đã Chốt

1. **Mục `Meeting` trên sidebar:** Đã nối lại đúng màn hình Meeting đang có sẵn trong dự án.
2. **Đa ngôn ngữ (Bilingual EN / VI):** Đã xây dựng hệ thống chuyển đổi ngôn ngữ đầy đủ — chuyển qua lại giữa giao diện **100% tiếng Việt** và **100% tiếng Anh** bằng nút `VI | EN` trên thanh điều hướng (lưu vào `localStorage`, đồng bộ `<html lang>` và `<title>`).
3. **Tinh giản & loại bỏ phần dư thừa (Prune & Critique):**
   - Xóa nút **`Phiên học mới` (`New Study Session`)** ở sidebar; bấm trực tiếp vào logo **`VietLearn AI Lab`** để về Thư viện.
   - Xóa toàn bộ **Voice Settings**, tính năng **đọc to (TTS)** và chip **"Phát âm 3 miền"** trong **AI ChatBot**.
   - Xóa **`RPG Quest`** (và thư mục `src/components/game/rpg/`) trong **RPG Games**, giữ lại Nông trại (`Farm Game`) và Trắc nghiệm (`Classic Quiz`).
   - Xóa hoàn toàn chức năng **`Spending`** (`StudentBudgetTracker.tsx`) và gỡ thư viện `recharts`.
   - Xóa hoàn toàn chức năng **`Knowledge`** (`FullstackKnowledgeBase.tsx` và `src/data/techTopics.ts`).
   - Sidebar hiện gọn còn **6 mục chính:** Thư viện, Trợ lý AI, NotebookLM, Sơ đồ tư duy, Game RPG, Họp & Ghi âm.

---

## 1. Bảng Tổng Hợp Kết Quả Kiểm Tra Theo 11 Hạng Mục

| Hạng mục | Mức độ | Tóm tắt lỗi xác minh trực quan |
| :--- | :---: | :--- |
| **1. Layout** | **P0** | AI Chatbot bị hộp nhập liệu che mất hàng nút gợi ý và để trống khoảng trắng lớn phía dưới; Library Empty State chỉ chiếm ~65% bề rộng lệch trái; Knowledge & Spending bị lặp tiêu đề 2 lần liên tiếp. |
| **2. Alignment** | **P1** | Ô `<select>` ở Mind Maps căn chữ lệch lên trên thay vì căn giữa dọc; dropdown chọn giọng ở header AI Chatbot xuống dòng làm mũi tên `▼` rơi lẻ loi sang dòng 2; nút `"Thêm Quỹ Mới"` xuống dòng gãy chữ (`Thêm Quỹ` / `Mới`). |
| **3. Spacing** | **P1** | Ô nhập `SỐ TIỀN (VND)` ở Spending bị ký hiệu `₫` đè trực tiếp lên placeholder `VD: 20 → 20k...`; khoảng trống thừa quá lớn dưới khung AI Chatbot và quanh thanh chọn nguồn Mind Maps. |
| **4. Typography** | **P1** | Dùng cỡ chữ quá nhỏ `8px–11px` ở Spending, Library, AI Chatbot; lặp `<h1>` trên AI Chatbot; nhảy cấp heading (`h1 → h3`, `h2 → h4`); `<title>` vẫn là `"My Google AI Studio App"`. |
| **5. Color** | **P0** | **Lỗi tương phản nghiêm trọng** ở modal `"Thông Tin Người Dùng"`: chữ tiêu đề màu đen đặt trực tiếp trên nền gradient tím đậm; nút disabled `"Tạo sơ đồ"` chữ trắng trên nền tím nhạt rất khó đọc. |
| **6. Components** | **P1** | Trùng lặp dropdown chọn giọng đọc (vừa ở header khung chat vừa ở cột `VOICE SETTINGS`); tab danh mục gợi ý Spending bị lặp đôi emoji (`📚📚`, `🍲🍲`); Donut chart ở Spending có nhãn giữa nhỏ và chật. |
| **7. Responsive** | **P0** | Drawer menu trên Tablet/Mobile **không có lớp nền tối (backdrop scrim)**; trên Mobile (`390px`), RPG Games bị nút `Người chơi` và `SẴN SÀNG` đè lên khung chat và nút `RPG Quest` bị cắt viền phải; Knowledge Hub bị cắt chữ placeholder (`"Search documentatio"`) và cắt tab thứ 2 (`"8 Chuyên Đề Hỏi & Đá"`); header Mobile bị gãy dòng `"VietLearn AI / Lab"` và mất hẳn ô tìm kiếm. |
| **8. Interaction States** | **P0** | Nút sidebar **`Meeting` bấm không có phản hồi (dead nav)**; nút top-bar `Gemini Active` và biểu tượng Chuông có `cursor-pointer` nhưng bấm không làm gì; nút `+ New Study Session` chỉ quay về Library mà không mở luồng tạo mới. |
| **9. Accessibility** | **P1** | 3 nút chỉ có icon thiếu `aria-label` (Chuông, đóng Profile Modal `×`, đóng Mobile Drawer `×`); hơn 20 ô input/select thiếu `<label>`/`aria-label` (riêng Spending có 13 ô); 6–37 nút nhỏ hơn chuẩn chạm `44×44px` trên Mobile/Tablet (`Delete chat` chỉ `18×18px`, `Xóa mục tiêu` `20×20px`). |
| **10. User Flow** | **P1** | Vào `RPG Games` tự gắn `?room=EQXWJ` lên URL và giữ nguyên khi chuyển sang các trang khác; trộn ngôn ngữ Anh–Việt thiếu nhất quán trên mọi màn hình; lỗi chính tả copy (`"System Plant"`, `"Khạn chót"`). |
| **11. Loading / Empty / Error States** | **P2** | Form Library (nhập URL sai) và Spending (gửi form trống) chỉ hiện tooltip mặc định tiếng Anh của trình duyệt thay vì thông báo lỗi inline đồng bộ ngôn ngữ; màn hình Empty State ở Mind Maps/NotebookLM còn nhiều khoảng trống dọc. |

---

## 2. Hệ Thống Thiết Kế Mục Tiêu (`ui-ux-pro-max` — AI-Native UI)

Toàn bộ 8 chức năng sẽ được chuẩn hóa theo bộ **Design System (`ui-ux-pro-max`, Density `6/10` — Standard, Stack React + Tailwind CSS)** để giữ trải nghiệm thống nhất:

- **Phong cách (Style):** `AI-Native UI` — gọn gàng, tối giản khung viền thừa, phân cấp nội dung rõ, phản hồi AI tức thì (typing indicator / streaming / context cards), tôn trọng `prefers-reduced-motion`.
- **Token màu ngữ nghĩa (Semantic Tokens — không hardcode hex rời rạc trong component):**
  - `--color-primary`: `#7C3AED` | `--color-on-primary`: `#FFFFFF`
  - `--color-secondary`: `#A78BFA` | `--color-on-secondary`: `#0F172A`
  - `--color-accent`: `#0891B2` (tương tác phụ / highlight)
  - `--color-background`: `#FAF5FF` | `--color-card`: `#FFFFFF`
  - `--color-foreground`: `#1E1B4B` | `--color-muted`: `#ECEEF9` | `--color-muted-foreground`: `#475569`
  - `--color-border`: `#DDD6FE` | `--color-destructive`: `#DC2626` | `--color-ring`: `#7C3AED`
- **Typography:** `Inter` (`300/400/500/600/700`), cỡ chữ body cơ sở `14–16px`, `line-height: 1.5`, **không dùng chữ `< 12px`** cho nhãn phụ hay trục biểu đồ, thứ tự heading liền mạch `h1 → h2 → h3` (mỗi màn hình đúng 1 `<h1>`).
- **Quy tắc bắt buộc (`ui-ux-pro-max` Pre-Delivery Checklist):**
  - Không dùng emoji thô làm icon UI (thay bằng SVG từ `lucide-react`).
  - Tương phản chữ tối thiểu **4.5:1** (WCAG AA) trên nền sáng, nền gradient và trạng thái disabled.
  - Vùng chạm tối thiểu **`44×44px`** trên Mobile/Tablet (`≥ 36×36px` trên Desktop), khoảng cách giữa các nút `≥ 8px`.
  - Mọi phần tử tương tác có `cursor-pointer`, transition `150–300ms`, và vòng `focus-visible` rõ ràng khi điều hướng bàn phím.
  - Validation hiển thị inline cạnh ô nhập theo `onBlur` (khi đã nhập) và `onSubmit` (không báo lỗi sớm khi mới focus, không dùng tooltip tiếng Anh mặc định của browser).

---

## 3. Kiểm Tra UX/UI & Thiết Kế Chi Tiết Cho Từng Chức Năng (8/8)

### A. Library (`Document Library`)
- **Bằng chứng trực quan đã xác minh (Desktop `1440×900`, Tablet `768×1024`, Mobile `390×844`):**
  - Card Empty State `"Recent Documents"` chỉ chiếm ~65% bề rộng lệch trái, để khoảng trắng bất đối xứng bên phải dưới vùng Drag & Drop toàn chiều rộng.
  - Thứ tự heading nhảy cấp: `h1 ("Document Library")` → `h3 ("Drag & Drop files here")` → `h2 ("Recent Documents")`.
  - Ô tìm kiếm `Search...` ở header và ô dán link `Paste a YouTube / PDF / MP3 link here...` đều thiếu `<label>`/`aria-label`; nút mũi tên `Fetch & analyze link` kích thước `30×30px` nhỏ hơn chuẩn chạm.
  - Nhập URL không hợp lệ (`not-a-valid-url`) chỉ hiện tooltip mặc định tiếng Anh của trình duyệt (`"Please enter a URL."`).
  - Dùng nhãn phụ `11px` (`"Academic Level 1"`); Mobile (`390px`) mất hẳn ô tìm kiếm và không có nút kính lúp thay thế.
- **Định hướng sửa theo `ui-ux-pro-max`:**
  - Cho vùng Empty State `"Recent Documents"` giãn `w-full` đồng bộ grid với Drag & Drop, kèm CTA dẫn trực tiếp (tải file mẫu hoặc chọn file).
  - Sửa heading thành `h1` → `h2` (Upload Zone / Recent Documents) → `h3` (card con).
  - Thay validation mặc định bằng inline error dưới ô nhập URL (song ngữ VI/EN), nâng nút submit link lên `≥ 36px` (Desktop) / `44px` (Mobile), gắn `aria-label` đầy đủ.

---

### B. AI ChatBot (`Gemini AI Assistant`)
- **Bằng chứng trực quan đã xác minh (Desktop `1440×900`, Tablet `768×1024`, Mobile `390×844`):**
  - **Lỗi nghiêm trọng (P0):** Hàng chip gợi ý thứ 2 (`🎤 3-region pronunciation`, `🧙‍♂️ Generate quiz`) bị hộp composer (`Ask Gemini about your materials...`) **che khuất/cắt ngang** trên cả Desktop và Tablet.
  - Chiều cao khung chat bị cố định quá thấp (~350px), để lại khoảng trắng trống lớn (~220px) phía trên footer.
  - Trùng lặp dropdown chọn giọng đọc (`Northern (Hanoi)`): xuất hiện cả ở header khung chat lẫn cột `VOICE SETTINGS` bên phải; dropdown ở header bị xuống dòng làm mũi tên `▼` rơi sang dòng 2.
  - Lặp **2 thẻ `<h1>`** cùng nội dung `"Gemini AI Assistant"` (banner trang + header card chat) và nhảy cấp sang `h3`.
  - 6 nút nhỏ hơn `32px` trên Desktop (`New chat` `26×26px`, `Delete chat` `18×18px`, 4 chip gợi ý cao `28px`) và 13 nút `< 44px` trên Mobile; textarea thiếu `aria-label`; chip gợi ý dùng emoji thô (`📝`, `🌐`, `🎤`, `🧙‍♂️`).
- **Định hướng sửa theo `ui-ux-pro-max`:**
  - Bố cục 3 cột dạng `flex/grid` full-height (`min-h-[calc(100vh-...)]`), danh sách tin nhắn có `overflow-y-auto flex-1` và composer nằm cố định ở chân cột (`shrink-0`), chấm dứt hoàn toàn việc đè chip gợi ý và khoảng trắng thừa.
  - Giữ đúng 1 `<h1>` ở đầu trang (đổi tiêu đề trong card chat thành `<h2>`); xóa dropdown giọng đọc bị trùng ở header trên Desktop (chỉ hiện gọn trong drawer/popover trên Mobile).
  - Thay emoji trên các chip gợi ý bằng icon `lucide-react`; nâng vùng chạm nút `New chat`, `Delete chat` và các chip đạt chuẩn; giữ nhãn AI disclaimer rõ ràng và bổ sung phản hồi thao tác (copy / regenerate) cho câu trả lời AI.

---

### C. NotebookLM (`NotebookLM Workspace`)
- **Bằng chứng trực quan đã xác minh (Desktop `1440×900`, Tablet `768×1024`, Mobile `390×844`):**
  - Thứ tự heading nhảy cấp: `h1 ("NotebookLM Workspace")` → `h3` (bỏ qua `h2`).
  - Nút `+` (`Tạo notebook`) ở đầu cột trái chỉ có kích thước `27×27px` (quá nhỏ trên cả Desktop lẫn Mobile).
  - Ô nhập URL `https://...` ở cột `Nguồn tài liệu` thiếu `<label>`/`aria-label`.
  - Khi chưa có notebook, 3 cột hiển thị 3 khung trống dài nối tiếp nhau trên Mobile (`390px`), tạo cảm giác loãng và lặp thông điệp (`Chưa có notebook nào` → `Tạo notebook để bắt đầu` → `Chọn hoặc tạo notebook để bắt đầu hỏi đáp`).
  - Trộn ngôn ngữ: tiêu đề tiếng Anh (`NotebookLM Workspace`) nhưng toàn bộ mô tả/nút bấm là tiếng Việt.
- **Định hướng sửa theo `ui-ux-pro-max`:**
  - Khi chưa có notebook nào, gộp trạng thái rỗng thành 1 **Focused Empty State** rõ ràng với 1 CTA chính (`+ Tạo notebook`) và chỉ mở bố cục 3 cột (Danh sách Notebook | Khung hỏi đáp | Nguồn tài liệu) sau khi đã có notebook hoặc thu gọn 2 cột phụ gọn gàng hơn trên Mobile.
  - Chuẩn hóa heading `h1 → h2 → h3`, nâng nút `+` lên `≥ 36×36px` (`44×44px` Mobile), gắn `aria-label` cho ô nhập URL và đồng bộ song ngữ VI/EN.

---

### D. Mind Maps (`AI-Powered Mind Map Editor`)
- **Bằng chứng trực quan đã xác minh (Desktop `1440×900`, Tablet `768×1024`, Mobile `390×844`):**
  - Ô `<select>` chọn nguồn (`"Chưa có file đã phân tích"`) có chiều cao dư thừa và chữ bị **căn lệch lên trên** thay vì căn giữa theo chiều dọc (thấy rõ trên cả Desktop và Mobile).
  - Nút disabled `"Tạo sơ đồ"` dùng chữ trắng trên nền tím nhạt, độ tương phản thấp khó đọc.
  - Ô `<select>` thiếu `<label>`/`aria-label`.
  - Khung canvas trống phía dưới chiếm chiều cao rất lớn khi chưa có nguồn nhưng không có nút CTA điều hướng nhanh sang `Library` hoặc `NotebookLM` để thêm tài liệu.
  - Trộn ngôn ngữ: tiêu đề/phụ đề tiếng Anh (`AI-Powered Mind Map Editor`), thanh chọn nguồn & empty state tiếng Việt.
- **Định hướng sửa theo `ui-ux-pro-max`:**
  - Chuẩn hóa thanh toolbar chọn nguồn gọn 1 hàng trên Desktop (`h-10`, `flex items-center`), căn giữa dọc chữ trong `<select>` và gắn `aria-label`.
  - Cải thiện tương phản nút disabled (ví dụ nền `bg-slate-200 text-slate-600` hoặc `bg-violet-100 text-violet-700/80` đạt độ rõ cao hơn).
  - Biến Empty State thành **Actionable Empty State**: thêm 2 nút hành động nhanh (`Đi tới Library` / `Mở NotebookLM`) ngay dưới dòng hướng dẫn.

---

### E. RPG Games (`Academic RPG Lobby`)
- **Bằng chứng trực quan đã xác minh (Desktop `1440×900`, Tablet `768×1024`, Mobile `390×844`):**
  - **Lỗi nghiêm trọng trên Mobile (`390px`):**
    - Trong card `Play & Learn`, nút `RPG Quest` bị **cắt viền bên phải** và nút thứ 3 (`Classic Quiz`) không hiển thị đủ trong khung.
    - Trong khung bản đồ game, nút tròn `Người chơi` (`👤+`) và nút tím `▶ SẴN SÀNG` **đè trực tiếp lên thanh tiêu đề khung chat** (`"PH..."`), khiến tiêu đề bị che khuất hoàn toàn.
  - **Lỗi User Flow:** Truy cập `RPG Games` tự gắn `?room=EQXWJ` lên URL và không xóa khi rời sang các màn hình khác.
  - Thứ tự heading nhảy cấp: `h1 ("Academic RPG Lobby")` → `h2 ("Play & Learn")` → `h4 ("Interactive Farm Simulator")` (bỏ qua `h3`).
  - Ô chat `Ấn để nhập chữ...` thiếu `aria-label`; các pill lọc chat (`Tất cả`, `Đồng đội`, `Môn học`) chỉ cao `26px` (quá nhỏ để chạm trên Mobile).
- **Định hướng sửa theo `ui-ux-pro-max`:**
  - Cho nhóm nút chọn chế độ (`Farm Game`, `RPG Quest`, `Classic Quiz`) dùng `flex-wrap gap-2` (hoặc segmented control cuộn ngang có padding) để hiển thị đủ 3 nút mà không cắt viền trên `390px`.
  - Trên Mobile, tách thanh điều khiển sảnh (`Mời bạn`, `SẴN SÀNG`) lên thanh top riêng phía trên canvas hoặc cho khung chat thu gọn thành drawer/sheet có nút bật-tắt để không đè lên bản đồ và nút hành động.
  - Dọn `?room=...` khỏi URL khi chuyển tab khác; sửa heading `h4 → h3`; nâng chiều cao các pill lọc lên `≥ 36px` (`44px` trên Mobile).

---

### F. Meeting (`MeetingHub` / `MeetingWorkspace`)
- **Bằng chứng trực quan đã xác minh:**
  - **Lỗi nghiêm trọng (P0):** Mục `Meeting` trên sidebar hiện là **nút chết (no-op)** — bấm từ bất kỳ trang nào đều không chuyển màn hình (xác minh ở cả Desktop & Mobile).
  - **Ghi chú tuân thủ nguyên tắc kiểm chứng:** Do màn hình Meeting hiện **chưa thể truy cập trên giao diện thực tế**, kế hoạch này **không kết luận lỗi hiển thị từ source code** (các component có sẵn trong repo gồm `MeetingHub.tsx`, `MeetingWorkspace.tsx`, `MeetingQuestions.tsx`, `MeetingSmartNote.tsx`).
- **Định hướng nối & chuẩn thiết kế `ui-ux-pro-max` cần áp dụng + kiểm chứng trực quan ngay sau khi nối:**
  - **Bước 1 (Phase 1):** Nối đúng route/tab `Meeting` vào `MeetingHub` / `MeetingWorkspace` đang có sẵn.
  - **Bước 2 (Kiểm tra trực quan bắt buộc bằng Chrome DevTools):** Chụp ảnh Desktop (`1440×900`), Tablet (`768×1024`), Mobile (`390×844`) và rà soát 11 hạng mục giống 7 chức năng còn lại.
  - **Bước 3 (Chuẩn `ui-ux-pro-max` cho giao diện audio/meeting):**
    - Nút điều khiển ghi âm / tạm dừng / dừng (`Record / Pause / Stop`) rõ trạng thái hoạt động, kích thước `≥ 44×44px`, có `aria-label` và vòng `focus-visible`.
    - Hiển thị trạng thái micro / kết nối / tiến trình chép lời (Loading / Recording / Empty / Error) rõ ràng, tôn trọng `prefers-reduced-motion` cho sóng âm / hiệu ứng nhấp nháy.
    - Bố cục chia cột gọn (Transcript trực tiếp | Smart Notes / Câu hỏi gợi ý) chuyển thành tab hoặc xếp dọc sạch sẽ trên Mobile (`390px`), đồng bộ song ngữ VI/EN.

---

### G. Knowledge (`Knowledge Hub`)
- **Bằng chứng trực quan đã xác minh (Desktop `1440×900`, Tablet `768×1024`, Mobile `390×844`):**
  - **Lặp tiêu đề 2 lần liên tiếp:** Banner trang hiển thị `h1 ("Knowledge Hub")` + `"Welcome back, Scholar..."`, ngay bên dưới là hero card lặp lại y hệt `h2 ("Knowledge Hub")` + cùng đoạn mô tả.
  - **Lỗi tương phản nghiêm trọng ở Tab 2 (`8 Chuyên Đề Hỏi & Đáp`):** Card màu xanh dương đậm bên trái đặt tiêu đề `"Học Viện Kỹ Thuật VietLearn"` bằng **chữ màu đen/xanh đen trên nền xanh dương gắt**, rất khó đọc (tương tự lỗi ở Profile Modal).
  - **Lỗi Mobile (`390px`):** Placeholder ô tìm kiếm bị cắt giữa từ (`"Search documentatio"`); thanh 2 tab bị cắt cụt cả 2 mép trái/phải (`"...Sơ đồ Hệ Thống (System Plant)"` và `"8 Chuyên Đề Hỏi & Đá"`).
  - **Lỗi copy & icon:** Sai chính tả `"System Plant"` (đúng là `"System Plan"` / `"Sơ đồ Hệ thống"`); hộp callout màu vàng dùng emoji thô `🔥` thay vì icon SVG; ô tìm kiếm thiếu `aria-label`.
- **Định hướng sửa theo `ui-ux-pro-max`:**
  - Gộp banner và hero card thành 1 header duy nhất (giữ 1 `<h1>`, bỏ khối lặp thừa để nội dung chính lộ ra sớm hơn).
  - Đổi màu chữ tiêu đề card `"Học Viện Kỹ Thuật VietLearn"` sang `text-white` (đạt tương phản ≥ 4.5:1).
  - Thay emoji `🔥` bằng icon `lucide-react` (`HelpCircle` hoặc `Flame` SVG); sửa `"System Plant"` → `"System Plan"`; thiết kế thanh tab dạng `grid-cols-2` hoặc có padding + chỉ báo cuộn rõ ràng trên Mobile; rút gọn placeholder tìm kiếm trên màn hình nhỏ.

---

### H. Spending (`Student Spending Diary`)
- **Bằng chứng trực quan đã xác minh (Desktop `1440×900`, Tablet `768×1024`, Mobile `390×844`):**
  - **Lỗi đè chữ (P0):** Ký hiệu `₫` trong ô `SỐ TIỀN (VND)` **đè trực tiếp lên placeholder** `"VD: 20 → 20k | 1k | 1tr | 250000"`.
  - **Lặp tiêu đề & phân cấp rối:** Hiển thị `"Student Spending Diary"` (EN), rồi thanh `< Tháng này >` lơ lửng ở giữa, rồi lại `"VietLearn Finance Lab — Spending Diary"` (VI) ngay bên dưới.
  - **Lỗi Component & Copy:**
    - 4 tab danh mục gợi ý bị **lặp đôi emoji** (`📚📚 Học Tập`, `🍲🍲 Sinh Hoạt`, `🔌🔌 Nhà Cửa & Di Chuyển`, `🎮🎮 Giải Trí & Cá Nhân`) và 2 tab cuối gãy xuống 2 dòng chật chội.
    - Nút `"Thêm Quỹ Mới"` gãy thành 2 dòng (`Thêm Quỹ` / `Mới`) ngay cả trên Desktop `1440px`.
    - Sai chính tả `"Khạn chót: 2026-09-30"` (đúng là `"Hạn chót"`).
    - Donut chart (`CƠ CẤU CÁC KHOẢN CHI TIÊU HỌC ĐƯỜNG`) có nhãn tâm `TỔNG / 1.220.000 ₫` nhỏ, chật và vòng cung bị cắt sát mép dưới.
  - **Lỗi Accessibility & Typography nặng nhất toàn app:**
    - **13 ô input/select/color-picker thiếu `<label>`/`aria-label`**.
    - **23 nút `< 32px` trên Desktop** và **34–37 nút `< 44px` trên Mobile/Tablet** (`Mặc định` `40×14px`, preset màu cao `18px`, `Xóa mục tiêu` `20×20px`, `Xóa giao dịch` `21×21px`, chip tiền nhanh cao `23px`).
    - Dùng cỡ chữ cực nhỏ `8px–11px` trên nhãn Color Labs, chip tiền nhanh và trục biểu đồ.
    - Gửi form trống chỉ hiện tooltip tiếng Anh mặc định của trình duyệt.
- **Định hướng sửa theo `ui-ux-pro-max`:**
  - Tăng `pl-8`/`pl-9` cho ô `SỐ TIỀN (VND)` để tách hẳn tiền tố `₫` khỏi text/placeholder.
  - Gộp header thành 1 dòng gọn gồm tiêu đề + bộ chọn `< Tháng này >` căn phải; thêm `whitespace-nowrap` cho nút `"Thêm Quỹ Mới"`.
  - Bỏ hoàn toàn emoji lặp (thay bằng icon `lucide-react` đồng nhất); sửa `"Khạn chót"` → `"Hạn chót"`.
  - **Chuẩn Chart (`ui-ux-pro-max`):** Giữ Donut chart tối đa 5–6 nhóm, đủ khoảng thở chiều cao để không cắt vòng cung, hiển thị trực tiếp `%` và số tiền rõ ràng (không chỉ dựa vào màu sắc), cỡ chữ trục biểu đồ `≥ 12px`, bổ sung bảng/tóm tắt số liệu rõ cho screen reader.
  - Gắn `label`/`aria-label` đầy đủ cho cả 13 ô nhập; nâng cỡ chữ tối thiểu lên `12px` và vùng chạm lên `≥ 36px` (Desktop) / `44px` (Mobile); thay validation mặc định bằng inline error song ngữ VI/EN.

---

## 4. Lộ Trình Chỉnh Sửa Chi Tiết (Phase 1 → Phase 4)

### Phase 1 — P0: Sửa Lỗi Nghiêm Trọng (Chức năng chết, Đè chữ, Tương phản, Mobile vỡ)

- [ ] **1.1 Nối lại màn hình `Meeting` trên sidebar**
  - Kiểm tra routing/state khi bấm mục `Meeting` để render đúng component màn hình Meeting đang có sẵn trong dự án.
  - Sau khi nối xong, kiểm tra trực quan màn hình Meeting trên cả 3 viewport (`1440×900`, `768×1024`, `390×844`) để bổ sung lỗi UX/UI (nếu có).
- [ ] **1.2 Sửa lỗi tương phản tiêu đề nghiêm trọng (Profile Modal & Knowledge Tab 2)**
  - **Profile Modal (`Thông Tin Người Dùng`):** Đổi màu chữ tiêu đề và icon người dùng trong header nền gradient tím sang `text-white` (WCAG AA ≥ 4.5:1), đồng bộ với phụ đề và nút `×`.
  - **Knowledge Hub — Tab 2 (`Học Viện Kỹ Thuật VietLearn`):** Đổi màu chữ tiêu đề đang bị tối/đen trên nền xanh dương gắt sang `text-white` (WCAG AA ≥ 4.5:1).
- [ ] **1.3 Sửa lỗi AI Chatbot bị che khuất nút gợi ý & thừa khoảng trắng**
  - Chuyển khung chat sang bố cục flex cột chiếm chiều cao hợp lý, đặt thanh composer không đè lên danh sách tin nhắn/chip gợi ý (bỏ chồng lấn hoặc thêm đủ `padding-bottom`).
  - Gỡ bỏ dropdown chọn giọng đọc bị trùng ở header khung chat (giữ lại 1 nơi duy nhất ở cột `VOICE SETTINGS`, hoặc hiển thị gọn trên Mobile khi cột phải ẩn).
- [ ] **1.4 Sửa lỗi đè chữ trong ô `SỐ TIỀN (VND)` ở trang Spending**
  - Tăng `padding-left` cho `<input>` để tách biệt hoàn toàn khỏi ký hiệu `₫`, đảm bảo placeholder `VD: 20 → 20k...` hiển thị rõ ràng.
- [ ] **1.5 Xử lý các nút top-bar & CTA chưa có phản hồi rõ ràng**
  - Nút **`Gemini Active`**: mở popover hiển thị trạng thái kết nối AI (Local LLM / Cloud Gemini) hoặc chuyển thành status badge không bấm được (`cursor-default`) nếu chỉ dùng để hiển thị trạng thái.
  - Nút **Chuông thông báo**: mở popover thông báo (có trạng thái empty state rõ ràng khi chưa có thông báo).
  - Nút **`+ New Study Session`**: chuyển về Library kèm focus thẳng vào vùng tải tài liệu / mở luồng tạo phiên học mới rõ ràng.
- [ ] **1.6 Sửa lỗi Responsive trên Mobile (`390×844`) & Tablet (`768×1024`)**
  - **Mobile/Tablet Sidebar Drawer:** Thêm lớp phủ nền tối bán trong suốt (`bg-black/40 backdrop-blur-xs`), hỗ trợ bấm ra ngoài hoặc nhấn `Esc` để đóng.
  - **RPG Games (Mobile):** Sửa nút `RPG Quest` không bị cắt viền phải; tách riêng thanh nút `Người chơi` / `SẴN SÀNG` khỏi vùng tiêu đề khung chat để không đè lên chữ `"PH..."`.
  - **Knowledge Hub (Mobile):** Điều chỉnh placeholder tìm kiếm phù hợp màn hình hẹp; sửa thanh tab ngang (`overflow-x-auto` có padding 2 đầu và gợi ý cuộn) để không cắt cụt 2 đầu tab.
  - **Top Header (Mobile):** Thêm `whitespace-nowrap` hoặc thu gọn cỡ chữ logo `"VietLearn AI Lab"` để không gãy xuống 2 dòng; bổ sung nút icon tìm kiếm trên Mobile.

---

### Phase 2 — P1: Cân Đối Layout, Alignment, Spacing & Typography

- [ ] **2.1 Loại bỏ tiêu đề bị lặp 2 lần**
  - **Knowledge Hub:** Gộp banner trên cùng và hero card để không lặp 2 lần `"Knowledge Hub"` + phụ đề.
  - **AI Chatbot:** Giữ duy nhất 1 thẻ `<h1>` ở đầu trang; đổi tiêu đề trong card chat sang `<h2>`.
  - **Spending:** Gộp `"Student Spending Diary"` và `"VietLearn Finance Lab — Spending Diary"` thành 1 header gọn, đặt bộ chọn `< Tháng này >` ngang hàng với tiêu đề.
- [ ] **2.2 Căn chỉnh lại các control bị lệch / xuống dòng**
  - **Library:** Cho card Empty State `"Recent Documents"` giãn toàn chiều rộng (`w-full`) cân xứng với vùng Drag & Drop phía trên.
  - **Mind Maps:** Căn giữa theo chiều dọc cho ô `<select>` chọn nguồn; tăng độ tương phản cho nút disabled `"Tạo sơ đồ"`.
  - **Spending:** Thêm `whitespace-nowrap` cho nút `"Thêm Quỹ Mới"`; xóa emoji bị lặp đôi ở 4 tab danh mục gợi ý (`📚 Học Tập`, `🍲 Sinh Hoạt`, `🔌 Nhà Cửa & Di Chuyển`, `🎮 Giải Trí & Cá Nhân`); cân chỉnh Donut chart để nhãn `TỔNG` ở tâm dễ đọc và không bị cắt vòng cung.
- [ ] **2.3 Chuẩn hóa Typography & Heading Hierarchy**
  - Nâng toàn bộ cỡ chữ `8px–11px` lên tối thiểu `12px` (`text-xs`) cho nhãn phụ/trục biểu đồ và `14px+` cho nội dung chính.
  - Sửa thứ tự heading liền mạch (`h1 → h2 → h3`) trên Library, AI Chatbot, NotebookLM và RPG Games.
  - Cập nhật `<title>` trong `index.html` thay cho `"My Google AI Studio App"`.

---

### Phase 3 — P1/P2: Accessibility (WCAG) & Kích Thước Vùng Chạm

- [ ] **3.1 Bổ sung `aria-label` cho toàn bộ nút chỉ có icon**
  - Top-bar Bell button, Profile Modal Close (`×`), Mobile Drawer Close (`×`).
- [ ] **3.2 Gắn `<label>` hoặc `aria-label` cho toàn bộ ô nhập liệu**
  - Ô `Search...` ở header, ô dán link ở Library, ô nhập chat AI Chatbot, ô nhập URL NotebookLM, `<select>` Mind Maps, ô chat RPG Lobby, ô tìm kiếm Knowledge, và 13 ô input/select/color-picker ở Spending.
- [ ] **3.3 Mở rộng vùng chạm (Touch Target)**
  - Nâng kích thước tối thiểu lên `36×36px` trên Desktop và `44×44px` trên Mobile/Tablet cho: `Open menu`, `Profile`, `Drawer Close`, `New chat`, `Delete chat` (`18×18px` hiện tại), nút xóa giao dịch/mục tiêu ở Spending, và các chip chọn nhanh.

---

### Phase 4 — P2/P3: Song Ngữ Toàn Diện (VI / EN), User Flow & Validation

- [ ] **4.1 Xây dựng hệ thống đa ngôn ngữ (100% Tiếng Việt & 100% Tiếng Anh)**
  - Tạo cơ chế i18n tập trung (Context/Hook + từ điển `vi` và `en`), lưu lựa chọn vào `localStorage`.
  - Thêm nút chuyển đổi ngôn ngữ **`VI | EN`** trên thanh Top Header (dễ tiếp cận trên cả Desktop, Tablet và Mobile).
  - Đồng bộ thuộc tính `<html lang="vi|en">` và `<title>` theo ngôn ngữ đang chọn.
  - Bao phủ toàn bộ chuỗi hiển thị: Sidebar, Top Header, Library, AI Chatbot, NotebookLM, Mind Maps, RPG Games, Meeting, Knowledge Hub, Spending, Profile Modal, Footer, Empty States và thông báo lỗi.
- [ ] **4.2 Sửa lỗi chính tả copy**
  - `"System Plant"` → `"System Plan"` (bản EN) / `"Sơ đồ Hệ thống"` (bản VI).
  - `"Khạn chót"` → `"Hạn chót"` (bản VI) / `"Deadline"` (bản EN).
- [ ] **4.3 Dọn dẹp URL Query khi rời `RPG Games`**
  - Xóa tham số `?room=...` khỏi URL khi người dùng chuyển sang các màn hình khác.
- [ ] **4.4 Thay thế Validation mặc định của trình duyệt bằng Inline Error**
  - Ở form nhập link (Library) và form thêm giao dịch (Spending): dùng `noValidate` kết hợp hiển thị lỗi inline ngay dưới ô nhập (viền đỏ + thông báo rõ ràng theo đúng ngôn ngữ VI/EN đang chọn).

---

## 5. Kế Hoạch Xác Minh Sau Khi Triển Khai

Sau khi hoàn thành từng phase:
1. Chạy lại dev server tại `http://localhost:3000`.
2. Dùng Chrome DevTools chụp ảnh đối chiếu (Before/After) trên cả 3 kích thước `1440×900`, `768×1024`, `390×844` ở cả **2 chế độ ngôn ngữ (`VI` và `EN`)**, bao gồm cả màn hình **Meeting** sau khi nối lại.
3. Chạy kiểm tra tự động: `0` horizontal overflow, `0` nút icon thiếu `aria-label`, `0` input thiếu label, `0` lỗi console/network, và xác minh độ tương phản trên Profile Modal + nút disabled.

---

## 6. Ghi Chú Bổ Sung (Dành Cho Người Dùng)

- *(Bạn có thể bổ sung thêm yêu cầu chi tiết hoặc ưu tiên riêng cho từng màn hình tại đây trước khi bắt đầu triển khai.)*
