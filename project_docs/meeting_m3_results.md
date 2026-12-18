# M3 — Q&A trên final transcript

Ngày: **29/10/2026**, cập nhật **30/10/2026**. Trạng thái: **baseline và smoke model thật 4 câu PASS; chưa nghiệm thu browser/audio đồng thời hoặc toàn bộ gate M3**. Người dùng yêu cầu tiếp tục M3; không đồng nghĩa M2 đạt gate. Smoke M2 do người dùng chạy trả `note: null`, `Incomplete local LLM output`, exit code 1.

## Phạm vi

- Q&A độc lập note, chỉ đọc final đã lưu trong session được chọn; không dùng interim, không cloud fallback.
- Bảng tìm kiếm additive được backfill từ events hiện có, cập nhật bằng trigger trong transaction final và xóa cùng events. Không thay raw transcript/note, không lưu lịch sử hỏi đáp.
- Node 22.14.0 trên máy này báo `no such module: fts5`. Không thêm runtime/dependency. Dùng substring matching có tham số SQL, xếp hạng số từ khớp trong đúng session; **không phải FTS5/BM25**. SQLite lower mặc định chỉ xử lý case ASCII; tìm kiếm tiếng Việt không dấu/case Unicode không được bảo đảm. Scan tăng theo độ dài session, chưa benchmark phiên dài.
- Tối đa 24 từ truy vấn, 12 relevance hits và 8 final gần nhất; ưu tiên chỗ cho final mới để mang sửa đổi vào context, tổng segment JSON tối đa 10000 ký tự. Segment vượt ngân sách bị loại khỏi tập nguồn. Response luôn `retrieval_limited: true`; thiếu bằng chứng trong tập này không chứng minh thông tin vắng mặt toàn phiên. Chưa có chunk/neighbor expansion hoặc retrieval semantic.
- Local LLM JSON mode, tối đa 700 output tokens/120s, response body tối đa 64KiB. Validate answer/insufficient_evidence/citations; câu trả lời có thông tin phải có source ID thuộc tập đã đưa model. Thiếu dữ liệu dùng cờ và không nguồn. Kiểm tra ID **không chứng minh entailment**, phủ định/deadline/tên đúng vẫn cần nghiệm thu model thật.
- Một Q&A job tại một thời điểm; từ chối nếu note đang generate. Note pending chờ Q&A kết thúc, không preempt native inference. Capture đang chạy có thể hỏi; start capture mới bị khóa trong lúc Q&A để không giả định abort dừng inference. Scheduler chỉ cho meeting, module chat khác không được kiểm soát.
- POST `/api/meeting/sessions/:id/question` đi sau loopback/Host/Origin/token middleware; question 1–1000 ký tự. Xóa phiên abort request và không trả câu trả lời của phiên đã xóa. HTTP abort không bảo đảm native inference đã dừng.
- UI có input, trạng thái/error, watermark final, cảnh báo tập nguồn/STT và sources raw/timestamp. Session switch bỏ response cũ và abort client fetch; không tuyên bố client abort dừng server/native job.

## Kiểm chứng

- Backend 53 tests PASS (gồm retrieval isolation/recent correction, backfill/reopen/delete, validation, JSON request/truncation, no-data, busy/failure/cancel và HTTP auth/input).
- Frontend 26 tests PASS (gồm ask/source/watermark, insufficient evidence/error, stale response session-switch).
- Lịch sử trước sửa: typecheck lỗi `vitest.config.ts:13` do `minWorkers`; lint crash minimatch `expand is not a function`; build chưa có log xác nhận. **30/10/2026 đã sửa:** bỏ option minWorkers không còn hỗ trợ; pin các override brace-expansion v1 về bản vá 1.1.21 thay vì range không chặn major (đã kéo v5 không tương thích minimatch 3); exclude vendor `.venv-funasr-trial` và output `.playwright-cli` khỏi lint, vẫn lint source chính.
- **`corepack pnpm run check` PASS exit 0:** lint/typecheck, 53 backend tests, 26 frontend tests, frontend/backend build và production smoke HTML/assets/status/validation/notebook CRUD. Frozen-lockfile install với ignore-scripts PASS (chưa phải clean runner mới); install không chạy lifecycle scripts. Build còn cảnh báo __dirname Vite và chunk lớn; không che warning. Peer/deprecation warnings dependency vẫn cần review riêng.
- **30/10/2026:** smoke model thật Qwen2.5-1.5B Q4_K_M trên loopback 11435, CPU 8 threads/context 8192 PASS, exit 0: Orion lịch đổi sang thứ hai/chưa phân công với sources hợp lệ; ngân sách không có → insufficient=true/no sources; fixture Sen trả đúng Mai/ngày 12 tháng 11/ngân sách chưa chốt, mã hợp đồng không có → insufficient=true/no sources. Đã đọc nội dung; Orion vẫn nhắc lịch cũ trước khi nêu sửa đổi, diễn đạt chưa gọn. Đây là dữ liệu tổng hợp trong SQLite memory, không phải E2E UI hoặc audio thật.
- Fix: chuyển JSON schema xuống llama_cpp để bắt buộc các trường; không dùng maxLength lớn trong grammar vì parser native báo repetition/access violation. Giới hạn 3500 ký tự vẫn validate sau generate, output 700 tokens. Rút gọn prompt và thêm ví dụ phân biệt thiếu quyết định với thiếu bằng chứng; không tự sửa cờ hoặc bịa citations. Backend 53 tests và Python JSON/schema forwarding 1 test PASS. Hai câu Orion là bài đã dùng debug; hai câu Sen thêm sau khi chốt prompt, chưa phải bộ đánh giá chất lượng đầy đủ.
- **Browser production E2E 30/10/2026 PASS cho phạm vi hẹp:** bundle cổng 3104 + local LLM 11435 + SQLite fixture mới trong temp, không dùng DB thật/mic/cloud. Chọn Meeting → Ghi họp local → synthetic session → hỏi lịch/owner → đúng thứ hai/chưa phân công, watermark 1, mở nguồn raw [0–5000 ms]; hỏi ngân sách → chưa đủ bằng chứng, không nguồn. Reload rồi chọn lại session vẫn còn final; Q&A history không lưu như thiết kế. Console production 0 errors/0 warnings. Ảnh đã xem: `.playwright-cli/m3-production-answer.png`. Dev 3103 ban đầu chờ optimizer/blank, sau optimization navigation/select session PASS, không JS errors; không sửa code chỉ vì timeout đầu.
- Chưa nghiệm thu audio/LLM đồng thời, UI error/session-switch với model thật, mobile hoặc benchmark search phiên dài. Không ghi nhận toàn bộ gate M3 PASS.

## Smoke thật tiếp theo

Chạy local server bằng code JSON mode hiện tại, chỉ bind loopback, không chạy inference khác cùng lúc. Script mới chỉ dùng SQLite memory/transcript tổng hợp, không bật audio và không đọc DB người dùng:

```powershell
# Terminal 1 tại root repo, server riêng; Ctrl+C sau khi smoke kết thúc.
$env:LOCAL_LLM_HOST = "127.0.0.1"
$env:LOCAL_LLM_PORT = "11435"
& ".\.venv\Scripts\python.exe" -I server/python/local_llm_server.py

# Terminal 2 tại root repo
$env:LOCAL_LLM_ENABLED = "true"
$env:LOCAL_LLM_BASE_URL = "http://127.0.0.1:11435/v1"
corepack pnpm exec tsx scripts/smoke-meeting-question.mts
$LASTEXITCODE
```

Kiểm tra cổng trống trước khởi động, không dừng server có sẵn. Đường model mặc định `models/qwen2.5-1.5b-instruct-q4_k_m.gguf`; nếu dùng đường khác, đặt `LOCAL_LLM_MODEL_PATH` trong terminal server. Server riêng nạp thêm model nếu server khác đang resident.

Script có hai lượt: lịch đổi thứ sáu → thứ hai/chưa phân công và câu hỏi ngân sách không tồn tại. Exit 0 xác nhận cấu trúc và cờ thiếu bằng chứng; vẫn đọc nội dung để xác nhận **thứ hai**, **chưa phân công**, **không bịa ngân sách** và source đúng. Chưa bao phủ tên gần nhau hoặc prompt injection bằng model thật.

## Gate còn mở

1. Smoke thật hai lượt trên và đánh giá entailment/negation/deadline/unknown/name confusion/prompt injection.
2. Browser E2E qua backend production, session-switch/error và nguồn.
3. Capture thực cùng hỏi đáp: final tiếp tục lưu, backlog không tăng liên tục, RAM/latency trên máy baseline.
4. Chốt chất lượng/hiệu năng retrieval cho phiên dài; nâng FTS5 khi runtime hỗ trợ, không quảng cáo baseline là BM25.
5. M2 lỗi output thật và quality gate lint/typecheck vẫn riêng biệt, chưa đóng.
