# M2 — Smart note có nguồn

Ngày: **27/10/2026**. Trạng thái: **đã triển khai nền tảng và UI, tests mock PASS; chưa nghiệm thu local LLM thật**. M1 được người dùng chấp nhận chuyển giai đoạn cùng các giới hạn STT đã ghi, không có nghĩa mọi quality gate kỹ thuật đã đóng.

## Đã triển khai

- Contract note: summary, key points, decisions, action items, open questions; mỗi item có source_segment_ids. Action assignee/deadline bắt buộc string hoặc null; không thiếu trường.
- SQLite schema v2 thêm notes revision/watermark, migration giữ events/segments M1; transaction, watermark final cùng session, unique retry và cascade delete. Đã test close/reopen giữ note.
- Local-only LLM qua loopback, không redirect/cloud fallback. Input transcript là dữ liệu không tin cậy, yêu cầu không thực hiện chỉ dẫn trong transcript. Validate JSON, kích thước, source ID thuộc batch/ghi chú trước và item trùng trước lưu. Kiểm tra ID không chứng minh entailment nội dung: người dùng vẫn cần đọc nguồn.
- Batch tối đa 30 finals/3500 ký tự segment JSON; note tối đa 6000 ký tự JSON, tổng input tối đa 11000 ký tự, output 1200 tokens. Không cắt âm thầm segment lớn: báo lỗi context và giữ note/watermark cũ. Ngân sách ký tự chưa phải token count chính xác của model.
- Một note job tại một thời điểm, coalesce pending theo session (tối đa 32). Không gọi LLM từ audio callback/final persist. Bản đầu **hoãn note đến sau Stop**; yêu cầu khi recording hiển thị pending. Worker close tự yêu cầu note (trừ môi trường unit test). Khi note job đang chạy, API start capture từ chối rõ ràng thay vì giả định abort HTTP có thể dừng inference native.
- Chưa có live smart note trong lúc recording, full-session second-pass consolidation, priority với Q&A hoặc job scheduler chung toàn app. Các module chat khác vẫn có thể gửi request local LLM; không tuyên bố một job toàn ứng dụng.
- API GET/POST `/api/meeting/sessions/:id/note` đi sau middleware loopback/token/Host/Origin. Delete hủy pending/job và không tạo lại session đã xóa. GET trả last good note + status/error.
- UI Smart note dưới transcript: yêu cầu cập nhật/retry, polling 3s không chồng các GET, bỏ response session cũ, revision/watermark và nguồn dạng details có timestamp/raw text. Hiển thị cảnh báo STT và last-good khi lỗi. Chưa gộp note vào Markdown export M1.
- Python local server forward `response_format: {type: 'json_object'}` chỉ khi client yêu cầu đúng giá trị; chat cũ không có trường này giữ nguyên. Server đang chạy cần restart có kiểm soát để nhận code mới; chưa dừng server người dùng.

## Kiểm chứng

- `corepack pnpm run check`: **PASS**, lint/typecheck, **46 backend tests**, **22 frontend tests**, build, production smoke. Smoke production hiện không nghiệm thu M2 LLM.
- Tests M2: schema/source/duplicate/null, hoãn recording, coalesce/idempotency, lỗi giữ note/final, tuần tự jobs/delete, storage reopen, HTTP note auth và UI sources/error/session-switch.
- Local model smoke trong SQLite memory với transcript tổng hợp: lần 1 timeout 45s; lần 2 timeout 120s/output 1200 trả **Incomplete local LLM output**, không lưu note. Sau đó bổ sung JSON mode server/client; **chưa chạy được smoke bản JSON mode** vì auto-mode classifier chặn lệnh isolated server. Không ghi nhận model thật PASS.
- `scripts/smoke-meeting-note.mts --isolated-server`: script kiểm chứng server tạm cổng 11435, tự cleanup child, cần đặt LOCAL_LLM_BASE_URL tương ứng; chưa thực thi thành công. Không tải model, không dùng DB thật.
- `scripts/test_local_llm_json.py`: test AST mock forward JSON mode không tải model/bind port; đã viết nhưng chưa chạy vì tool bị chặn. Node quality gates không bao gồm Python test này.

## Cách dùng bản hiện tại

Sau khi backend/UI và local LLM đã restart có kiểm soát: vào Meeting, chọn phiên có final, dùng **Tạo / cập nhật note**. Phiên cũ cần yêu cầu thủ công; đang ghi thì pending đến Stop. Mở **Nguồn** để đọc bằng chứng. Khi lỗi JSON/timeout, note tốt gần nhất vẫn còn và có thể retry; không tự sửa transcript.

## Kiểm tra STT bằng clip đối chiếu — 28/10/2026

Đã chạy 3 clip tiếng Anh/Việt/Việt–Anh qua hai engine trực tiếp (cửa sổ 5s và 15s), rồi phát cùng WAV qua WASAPI thật với worker production. Chi tiết và giới hạn: [controlled clips](../artifacts/meeting-m2/controlled-clips-20261028/README.md); script: `scripts/evaluate_meeting_clips.py`.

- Sáu lượt WASAPI đều exit 0, có final; không thấy backlog/overflow error. Vẫn có gap đầu/cuối, chưa khẳng định không mất từ.
- Sherpa tốt hơn Whisper base trên hai clip chủ yếu tiếng Việt; Whisper tốt hơn Sherpa trên clip tiếng Anh. Whisper mixed cải thiện khi tăng context 5s → 15s ở bài trực tiếp, nhưng chưa đổi cửa sổ production vì tăng thời gian chờ audio.
- Chưa nghe/hiệu đính ground truth; text tham chiếu và biên cắt chỉ tạm thời. Nguồn Việt có cảnh báo Opus khi chuyển đổi. Các tỷ lệ trong báo cáo là disagreement với caption chưa sửa, **không phải accuracy/WER đã nghiệm thu**.
- 3 self-check của script và 13 worker regression tests PASS. Không thay đổi pipeline production, không nghiệm thu M2 smart note từ kết quả này.

## Chia đoạn theo giọng nói — 28/10/2026

- Thêm `meeting_segmentation.py`, tái sử dụng Silero ONNX trong faster-whisper; khai báo onnxruntime trong requirements. Giữ pre-roll 320ms, chờ im lặng 640ms (padding 160ms), kiểm tra khoảng 512ms, giới hạn đoạn 10s. Đây là endpointing offline-context, không phải ASR streaming nguyên bản; thông số cần hiệu chỉnh thêm bằng mic/giọng nhỏ.
- Supervisor truyền `--segmentation speech`; CLI vẫn giữ chế độ fixed mặc định cho benchmark/caller cũ. Stop và capture gap flush phần speech còn lại, không nối qua audio mất. Silence không được gửi vào ASR khi VAD không thấy speech; false negative vẫn có nguy cơ bỏ giọng nhỏ. Không thay engine mặc định, schema/events/UI.
- 5 segmentation tests và 15 worker tests PASS; 46 backend tests và 22 frontend tests PASS, riêng 7 supervisor tests PASS. Typecheck bị chặn bởi `vitest.config.ts:13` (`minWorkers` không thuộc InlineConfig); ESLint bị lỗi dependency `TypeError: expand is not a function` trong minimatch. Không sửa dependency/config ngoài phạm vi. Lệnh build đã gọi nhưng tool chỉ trả cảnh báo `__dirname` tại `vite.config.ts:14`, không có log hoàn tất/exit xác nhận; không ghi nhận build PASS.
- Sáu lượt WASAPI speech-mode exit 0, không lỗi backlog/overflow; vẫn giữ gap đầu/cuối. Với Sherpa, disagreement caption Việt giảm 17.7% → 16.7%, mixed 26.4% → 20.8%; final age p95 khoảng 1.06/1.12s (từ cuối segment, chưa tính chờ đầu câu). Whisper mixed giảm 48.1% → 42.5% trong WASAPI nhưng bài trực tiếp speech lại tăng 42.5% → 59.4%: chưa đủ chứng minh cải thiện ổn định.
- Bằng chứng: `artifacts/meeting-m2/controlled-clips-20261028/direct-speech.json` và `live-speech.json`. Text chưa kiểm duyệt/nguồn còn cảnh báo Opus như bài trước; không gọi các tỷ lệ này là accuracy/WER chuẩn. Chưa nghiệm thu họp dài, UI hay tải LLM đồng thời.

## FunASR MLT trial — chuẩn bị 28/10/2026

- Môi trường riêng `.venv-funasr-trial` (Python 3.11), không thay môi trường meeting. Script `scripts/trial_funasr_meeting.py` dùng CPU 2 threads, weights cố định revision `2c088f535108689beff7e11cdc3d792af7d56552`, mã nguồn Fun-ASR revision `c0a20e2bb698bbad11d143bdccd6c0760e9d6e5b` đã đọc trước chạy.
- Đã tải model.pt 1,971,090,564 bytes, SHA256 `36e34a56990559c948af0624b59b1d27fcc091c2df43412ab7fd648f3951d6ba`, khớp Hugging Face LFS. Chỉ nạp module theo đường dẫn tường minh, không thêm thư mục tải về vào sys.path; bắt buộc weights-only load và offline Hugging Face khi inference.
- Lần inference đầu thiếu Torch; sau khi cài Torch/torchaudio 2.10.0+cpu, FunASR 1.4.1 + Transformers 4.57.6 đã chạy thành công cả ba clip. Tải model 55.39s; decode nguyên clip Anh/Việt/mixed lần lượt 21.36/18.45/20.08s; disagreement caption 17.5%/16.7%/12.3%. Đây là ngữ cảnh nguyên clip, không so ngang với cửa sổ baseline 5s. Bằng chứng `funasr-trial.json`.
- Model cảnh báo thiếu weights CTC timestamps, tự tắt timestamps CTC; text vẫn được tạo. Chưa đưa vào UI/production, chưa chứng minh realtime, RAM hoặc chạy chung LLM. Bài ngang cửa sổ 5s đã hoàn tất: disagreement Anh/Việt/mixed 23.7%/19.8%/16.0%, RTF 0.71/0.69/0.62, load 56.17s (`funasr-5s.json`). So cùng 5s, mixed tốt hơn Sherpa 24.5% và Whisper base 42.5%, nhưng tiếng Việt hơi kém Sherpa 18.8%, tiếng Anh bằng Whisper 23.7%. Không kết luận mạnh hơn mọi ngôn ngữ. Model load vượt timeout supervisor 30s nên chưa tích hợp trực tiếp.

## FunASR trong UI — 28/10/2026

- Thêm lựa chọn thử nghiệm `funasr` xuyên UI → API allowlist → supervisor → Python worker. Sherpa mặc định và preview giữ nguyên. Supervisor dùng `.venv-funasr-trial`, chờ ready tối đa 180s và Stop tối đa 60s riêng FunASR; không nới timeout engine cũ.
- Loader dùng weights đã kiểm hash, source đã review theo đường dẫn cố định trong artifacts; Hugging Face offline, weights-only, không import-search thư mục tải. Model diagnostics chuyển stderr, JSONL events giữ output riêng để không lỗi protocol khi generate đang chạy.
- WAV tạm được tạo trong thư mục temp và xóa sau decode bằng context manager; UI thông báo rõ. Crash/kill hệ điều hành có thể để lại file temp, không bảo đảm xóa an toàn dữ liệu khỏi đĩa. Không gửi audio lên cloud. Bản thử phụ thuộc assets/môi trường local này, chưa phải gói cài di động.
- 47 backend tests, 23 frontend tests, 16 worker tests PASS. Smoke loader FunASR thật trên WAV đã lưu PASS, có text và không làm bẩn stdout. Capture/Sherpa/VAD imports trong môi trường FunASR PASS. Đã mở UI thật và chọn FunASR, chưa tự bật mic/checkbox consent hay tạo phiên thu thay người dùng. Chưa nghiệm thu realtime full-stack/họp dài.

## Độ trễ FunASR qua WASAPI thật — 28/10/2026

- Đã chạy `scripts/measure_funasr_realtime.py` trong môi trường FunASR, phát WAV mixed 33s ra thiết bị mặc định và thu loopback thật qua worker production + Silero + Sherpa preview. Không thu mic; không đi qua Node/SQLite/WebSocket/UI, không chạy LLM đồng thời.
- Exit 0, 5 final, không error/backlog/overflow. Startup xấp xỉ 58.28s (có teardown nhỏ trong cách tính); final đầu xuất hiện 17.00s sau ready. Độ trễ từ cuối segment đến final: 3.45–6.86s, p95 6.42s trên chỉ 5 mẫu.
- Các đoạn dài 10.00/5.568/4.544/6.304/5.4s; decode lần lượt 6.844/3.360/2.484/2.812/2.906s. Đầu đoạn đầu phải đợi tích lũy 10s cộng decode, không phải phụ đề final gần tức thì. Stop drain xấp xỉ 3.14s sau khoảng playback + 1s idle của harness.
- Vẫn có startup gap 140ms và trailing no-frames khoảng 1.038s trùng idle tail. Không khẳng định không mất từ. Chưa đủ kết luận giữ kịp họp dài. Bằng chứng đầy đủ `artifacts/meeting-m2/controlled-clips-20261028/funasr-realtime-mixed.json`.
- Kiểm tra tính toán report bằng mock PASS, 5 segmentation tests PASS; không đổi tuning/model từ kết quả này.

## Tối ưu độ trễ FunASR — 28/10/2026

- Giảm giới hạn gom audio riêng FunASR từ 10s xuống 5s; giữ Silero/pre-roll/flush/validation/backlog và giới hạn 10s của Sherpa/Whisper. UI cập nhật giới hạn kèm thời gian decode, không hứa final xuất hiện trong 5s.
- Đo 2/4/6/2 CPU threads trên cùng PCM: 3.719/3.609/3.469/3.188s, text giống nhau. Chưa chứng minh tăng threads nhanh hơn sau warmup, giữ 2 threads, không đổi weights/precision/token limit.
- WASAPI cùng mixed 33s: final đầu 17.00 → 8.906s (~48% nhanh hơn), final age p95 6.415 → 3.315s (~48% giảm), max 6.86 → 3.767s, Stop drain xấp xỉ 3.141 → 1.797s. Exit 0, 9 final, không error/backlog/overflow. Startup không cải thiện: 58.28 → 59.91s. Chỉ một lượt mỗi cấu hình, chưa bao gồm Node/UI/LLM.
- Đánh đổi: disagreement với caption chưa hiệu đính tăng 16/106 (15.1%) → 20/106 (18.9%), không phải WER chuẩn. Đoạn ngắn hơn giảm ngữ cảnh và tăng số lần decode; không khẳng định chất lượng không đổi. Vẫn có gap đầu/cuối, chưa nghe kiểm chứng audio.
- Bằng chứng: `funasr-thread-tuning.json`, `funasr-realtime-mixed-5s.json` tại thư mục controlled-clips. 6 segmentation tests, 17 worker tests, 47 backend tests và 23 frontend tests PASS; diff whitespace PASS. Không sửa lỗi lint/typecheck ngoài phạm vi, chưa nghiệm thu họp dài.

## Gate còn lại

1. Chạy Python JSON forwarding test, smoke JSON mode với local model thật; chỉnh schema/prompt/ngân sách theo output thực, không nới validation để biến lỗi thành PASS.
2. Browser E2E note generation/source/reload/error trên phiên thử; kiểm tra migration v1→v2 trên DB fixture và batch dài/timeout/restart.
3. Đánh giá nội dung có nguồn với tên/số/phủ định/deadline thay đổi; note không được chắc chắn hơn STT.
4. Sau khi baseline after-stop ổn, mới cân nhắc note trong lúc ghi với load/backlog đo thực. Queue pending hiện ở memory: backend restart mất yêu cầu đang chờ, note đã lưu giữ nguyên; dùng nút cập nhật để tiếp tục.
