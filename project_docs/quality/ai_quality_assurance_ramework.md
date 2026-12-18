# WORKNOTE – AI QUALITY REVIEW & TESTING STANDARD

**Version:** 1.0  
**Project:** WorkNote  
**Purpose:** AI-assisted UI/UX Review, QA Testing, Business Analysis, API Testing and Code Review.

---

# I. GENERAL RULES – NGUYÊN TẮC KIỂM TRA

## 1. Quy tắc bắt buộc

AI Agent phải tuân thủ:

1. Đọc source code và hiểu cấu trúc module trước khi đánh giá.
2. Không tự suy đoán chức năng nếu chưa tìm thấy bằng chứng trong source code hoặc tài liệu yêu cầu.
3. Không tự ý sửa, xóa hoặc tạo lại source code trong chế độ Review.
4. Không thay đổi database, API, configuration hoặc môi trường chạy.
5. Không kết luận một chức năng bị lỗi chỉ dựa vào việc đọc code nếu chưa thực thi kiểm thử.
6. Phân biệt rõ:
   - Confirmed Bug: Đã tái hiện được lỗi.
   - Potential Bug: Phát hiện nguy cơ từ source code.
   - UX Issue: Vấn đề trải nghiệm.
   - Improvement: Đề xuất cải thiện, chưa chắc là lỗi.
   - Not Verified: Chưa đủ điều kiện kiểm tra.
7. Mỗi lỗi phải có bằng chứng cụ thể.
8. Không thay đổi logic nghiệp vụ chỉ để cải thiện giao diện.
9. Không tự ý thay đổi thư viện hoặc công nghệ.
10. Không đưa ra kết luận PASS nếu chưa kiểm tra.

## 2. Quy trình kiểm tra

Thực hiện theo thứ tự:

1. Project Discovery – Tìm hiểu dự án.
2. Requirement Analysis – Phân tích chức năng.
3. UI/UX Review – Đánh giá giao diện.
4. Functional QA – Kiểm thử chức năng.
5. API & Integration Testing – Kiểm thử tích hợp.
6. AI Quality Review – Kiểm tra xử lý AI.
7. Performance & Security – Kiểm tra hiệu năng và bảo mật.
8. Code Quality Review – Đánh giá source code.
9. Bug Classification – Phân loại lỗi.
10. Report Generation – Xuất báo cáo.

---

# II. UI/UX REVIEW STANDARD

## UI-01. Layout & Alignment

Kiểm tra:
- Các thành phần có căn chỉnh đúng không?
- Các card có kích thước đồng nhất không?
- Sidebar có đúng tỷ lệ không?
- Nội dung có bị chồng lấn không?
- Có thành phần bị tràn khỏi container không?
- Các khu vực có tuân thủ grid layout không?

## UI-02. Spacing & Padding

Kiểm tra:
- Khoảng cách giữa các section.
- Padding bên trong card.
- Khoảng cách giữa label và input.
- Khoảng cách giữa các button.
- Tính nhất quán giữa các module.

## UI-03. Typography

Kiểm tra:
- Font size.
- Font weight.
- Line height.
- Text overflow.
- Text wrapping.
- Khả năng đọc tiếng Việt.
- Phân cấp Heading, Subheading, Body.

## UI-04. Color System

Kiểm tra:
- Màu nền.
- Màu chữ.
- Màu Primary và Secondary.
- Màu Success, Warning, Error, Info.
- Contrast ratio.
- Tính nhất quán giữa các trang.
- Dark mode / Light mode nếu được hỗ trợ.

Không tự ý thay đổi màu sắc nếu dự án đã có design tokens hoặc color system được thống nhất.

## UI-05. Component Consistency

Kiểm tra:
- Button.
- Input.
- Dropdown.
- Checkbox.
- Radio.
- Tabs.
- Tooltip.
- Modal.
- Toast.
- Card.
- Table.
- Sidebar.

Các component có cùng chức năng phải có hành vi và cách hiển thị nhất quán.

## UI-06. Responsive Design

Kiểm tra:
- Desktop.
- Tablet.
- Mobile.
- Horizontal overflow.
- Component bị vỡ.
- Sidebar responsive.
- Modal responsive.
- Table responsive.
- Hình ảnh và media responsive.

## UI-07. Interaction States

Mỗi component tương tác phải được kiểm tra các trạng thái phù hợp:

- Default.
- Hover.
- Focus.
- Active.
- Selected.
- Disabled.
- Loading.
- Success.
- Error.

Không yêu cầu mọi component đều phải có tất cả trạng thái. Chỉ áp dụng trạng thái phù hợp với chức năng.

## UI-08. Loading & Empty State

Kiểm tra:
- Loading Indicator.
- Skeleton Loading nếu phù hợp.
- Empty State.
- Error State.
- Retry Action.
- Không có dữ liệu.
- Đang xử lý dữ liệu.
- Đang tải file.
- Đang tạo nội dung AI.

## UI-09. Accessibility

Kiểm tra:
- Semantic HTML.
- ARIA labels khi cần.
- Keyboard navigation.
- Focus indicator.
- Screen reader support.
- Color contrast.
- Alt text.
- Kích thước vùng tương tác.

## UI-10. User Experience

Kiểm tra:
- Người dùng có hiểu chức năng không?
- Người dùng có biết thao tác tiếp theo không?
- Có thao tác thừa không?
- Có hướng dẫn sử dụng không?
- Có cảnh báo trước hành động nguy hiểm không?
- Có bảo vệ dữ liệu chưa lưu không?
- Có thể hoàn tác khi phù hợp không?

---

# III. QA TESTING STANDARD

## QA-01. Functional Testing

Kiểm tra:
- Chức năng có hoạt động đúng yêu cầu không?
- Button có thực hiện đúng hành động không?
- Form có lưu đúng dữ liệu không?
- Dữ liệu có được cập nhật chính xác không?
- Có xử lý đúng khi người dùng nhập sai không?
- Có xử lý đúng khi người dùng thao tác liên tục không?

## QA-02. Input Validation

Kiểm tra:
- Input rỗng.
- Input hợp lệ.
- Input không hợp lệ.
- Nội dung quá dài.
- Ký tự đặc biệt.
- Unicode và tiếng Việt.
- File không đúng định dạng.
- File vượt giới hạn dung lượng.
- Dữ liệu thiếu trường bắt buộc.

## QA-03. Boundary Testing

Kiểm tra:
- Giá trị nhỏ nhất.
- Giá trị lớn nhất.
- Giá trị bằng giới hạn.
- Giá trị vượt giới hạn.
- File rỗng.
- File lớn.
- Danh sách không có dữ liệu.
- Danh sách có nhiều dữ liệu.

## QA-04. State Management

Kiểm tra:
- State ban đầu.
- State sau khi thao tác.
- State sau khi chuyển trang.
- State khi refresh.
- State khi API thất bại.
- State khi dữ liệu cập nhật.
- State khi component unmount.
- Tránh dữ liệu cũ hoặc trạng thái không đồng bộ.

## QA-05. Regression Testing

Sau khi thay đổi code, kiểm tra:
- Chức năng vừa sửa.
- Chức năng liên quan.
- Chức năng dùng chung component.
- API liên quan.
- Các module có sử dụng chung dữ liệu.
- Không phát sinh lỗi mới.

## QA-06. Error Handling

Kiểm tra:
- Network Error.
- Timeout.
- Server Error.
- Invalid Response.
- JSON Parsing Error.
- Missing Data.
- Authentication Error.
- Provider Error.

Thông báo lỗi phải rõ ràng và không để lộ thông tin kỹ thuật nhạy cảm.

---

# IV. BUSINESS ANALYSIS STANDARD

## BA-01. Requirement Analysis

Mỗi chức năng cần xác định:
- Mục tiêu.
- Đối tượng sử dụng.
- Input.
- Output.
- Business Rules.
- Preconditions.
- Postconditions.
- Exception Cases.

## BA-02. User Flow

Kiểm tra:
- Điểm bắt đầu.
- Các bước thao tác.
- Điều kiện chuyển bước.
- Điểm kết thúc.
- Nhánh thành công.
- Nhánh thất bại.
- Nhánh người dùng hủy thao tác.

## BA-03. Business Rules

Kiểm tra:
- Logic xử lý có đúng yêu cầu không?
- Có điều kiện bị thiếu không?
- Có điều kiện bị trùng không?
- Có trường hợp mâu thuẫn không?
- Có xử lý trường hợp ngoại lệ không?

## BA-04. Acceptance Criteria

Mỗi chức năng phải có tiêu chí nghiệm thu rõ ràng.

Sử dụng cấu trúc Given – When – Then:

**Given:** Người dùng đã tải lên một file PDF hợp lệ.

**When:** Người dùng chọn chức năng Summary.

**Then:** Hệ thống xử lý file và hiển thị nội dung tóm tắt.

Các trường hợp bổ sung:
- File không hợp lệ.
- File quá lớn.
- AI Provider không phản hồi.
- Hết thời gian chờ.
- Người dùng yêu cầu tạo Summary nhiều lần.

## BA-05. Requirement Traceability

Mỗi yêu cầu cần liên kết với:
- Module.
- Chức năng.
- Source code liên quan.
- Test Case.
- Bug Report.
- Acceptance Criteria.

Không được kết luận một yêu cầu đã hoàn thành nếu chưa có bằng chứng kiểm tra.

---

# V. API & INTEGRATION TESTING

## API-01. Request Validation

Kiểm tra:
- HTTP Method.
- Endpoint.
- Headers.
- Request Body.
- Query Parameters.
- Authentication.
- Required Fields.
- Data Types.

## API-02. Response Validation

Kiểm tra:
- HTTP Status Code.
- Response Structure.
- Data Types.
- Missing Fields.
- Invalid JSON.
- Error Message.
- Response Time.

## API-03. Integration

Kiểm tra:
- Frontend gọi Backend.
- Backend gọi AI Provider.
- WebSocket connection.
- WebSocket message.
- File processing.
- Database interaction nếu có.
- Kết quả trả về Frontend.

## API-04. Failure Scenarios

Kiểm tra:
- API Timeout.
- Provider không khả dụng.
- Request thất bại.
- Response sai cấu trúc.
- Mất kết nối.
- Retry thất bại.
- Fallback thất bại.

---

# VI. AI QUALITY REVIEW

Đây là nhóm tiêu chuẩn quan trọng riêng đối với WorkNote.

## AI-01. AI Output Quality

Kiểm tra:
- Nội dung có liên quan đến nguồn dữ liệu không?
- Có thông tin tự bịa không?
- Có bỏ sót nội dung quan trọng không?
- Có lặp nội dung không?
- Có sai định dạng không?
- Có xử lý tiếng Việt tốt không?
- Có trả lời đúng ngôn ngữ yêu cầu không?

## AI-02. Document Processing

Kiểm tra:
- PDF.
- DOC/DOCX nếu được hỗ trợ.
- TXT.
- Các định dạng file thực tế mà dự án hỗ trợ.

Kiểm tra:
- File rỗng.
- File lỗi.
- File nhiều trang.
- File chứa bảng.
- File chứa hình ảnh.
- File có tiếng Việt.
- File dung lượng lớn.
- File không đọc được.

## AI-03. Chunking

Kiểm tra:
- Chia nội dung thành các đoạn phù hợp.
- Không mất dữ liệu khi chia.
- Không cắt nội dung sai vị trí.
- Không tạo chunk rỗng ngoài dự kiến.
- Giữ đúng thứ tự nội dung.
- Xử lý phần nội dung vượt giới hạn token.

## AI-04. Provider & Fallback

Kiểm tra:
- Gemini hoạt động.
- Groq hoạt động trong các luồng được cấu hình.
- Provider trả lỗi.
- Provider timeout.
- Provider hết giới hạn.
- Fallback được kích hoạt đúng điều kiện.
- Fallback không tạo vòng lặp vô hạn.
- Không trả dữ liệu trùng lặp sau retry.

Không được giả định tất cả tính năng đều hỗ trợ cùng một Provider. Phải đọc cấu hình và luồng xử lý thực tế.

## AI-05. Structured Output

Kiểm tra:
- JSON hợp lệ.
- Đúng Schema.
- Không thiếu trường bắt buộc.
- Không có dữ liệu sai kiểu.
- Xử lý Markdown nếu được yêu cầu.
- Xử lý trường hợp AI trả về nội dung ngoài JSON.

## AI-06. Speech Recognition

Kiểm tra:
- Tiếng Việt.
- Tiếng Anh.
- Tiếng Việt và tiếng Anh xen kẽ.
- Giọng vùng miền.
- Tốc độ nói nhanh.
- Tốc độ nói chậm.
- Âm thanh nhiễu.
- Âm thanh nhỏ.
- File âm thanh dài.
- File không có tiếng nói.

Đánh giá độ chính xác bằng dữ liệu tham chiếu (Ground Truth), không chỉ dựa vào cảm nhận.

## AI-07. AI Safety & Reliability

Kiểm tra:
- Prompt Injection trong tài liệu.
- Nội dung không đáng tin cậy.
- Dữ liệu nhạy cảm.
- AI tự tạo thông tin không có nguồn.
- Không kiểm soát đầu ra.
- Không xử lý được yêu cầu không phù hợp.

---

# VII. PERFORMANCE & SECURITY

## PERF – Performance

Kiểm tra:
- Thời gian tải trang.
- Thời gian phản hồi API.
- Thời gian xử lý file.
- Memory Usage.
- CPU Usage.
- UI bị lag.
- Component render không cần thiết.
- WebSocket connection.
- Xử lý file dung lượng lớn.
- Nhiều request đồng thời.

## SEC – Security

Kiểm tra:
- Không lộ API Key.
- Không lưu Secret trong Frontend.
- File Upload Validation.
- Kiểm soát quyền truy cập.
- Xử lý dữ liệu người dùng.
- XSS.
- CSRF nếu phù hợp kiến trúc.
- Path Traversal.
- File độc hại.
- Log không chứa thông tin nhạy cảm.

Chỉ thực hiện kiểm tra bảo mật trong phạm vi hệ thống được phép.

---

# VIII. CODE QUALITY REVIEW

## CODE-01. Architecture

- Kiểm tra cấu trúc thư mục.
- Phân tách trách nhiệm.
- Không tạo dependency vòng.
- Không trùng lặp logic.
- Không tạo component quá phức tạp.
- Tuân thủ kiến trúc hiện tại.

## CODE-02. TypeScript & React

- Type Safety.
- Tránh sử dụng any không cần thiết.
- Kiểm tra Props.
- Kiểm tra State.
- Kiểm tra useEffect.
- Kiểm tra event handlers.
- Kiểm tra memory leaks.
- Kiểm tra component lifecycle.
- Kiểm tra error boundaries nếu phù hợp.

## CODE-03. Backend & WebSocket

- Kiểm tra API handlers.
- Kiểm tra validation.
- Kiểm tra error handling.
- Kiểm tra connection lifecycle.
- Kiểm tra timeout.
- Kiểm tra xử lý đồng thời.
- Kiểm tra resource cleanup.

## CODE-04. Maintainability

- Code dễ đọc.
- Tên biến rõ nghĩa.
- Không lặp code không cần thiết.
- Không có dead code.
- Không có dependency không cần thiết.
- Có test cho logic quan trọng.

---

# IX. BUG CLASSIFICATION

## Severity

| Level | Mô tả |
|---|---|
| Critical | Mất dữ liệu, rò rỉ dữ liệu nghiêm trọng, hệ thống không thể sử dụng chức năng cốt lõi. |
| High | Chức năng quan trọng không hoạt động, ảnh hưởng lớn đến người dùng. |
| Medium | Chức năng phụ bị lỗi, trải nghiệm bị ảnh hưởng nhưng có cách thay thế. |
| Low | Lỗi thẩm mỹ hoặc vấn đề nhỏ, ít ảnh hưởng. |

## Priority

| Level | Mô tả |
|---|---|
| P0 | Phải xử lý ngay. |
| P1 | Ưu tiên xử lý cao. |
| P2 | Có thể xử lý trong kế hoạch tiếp theo. |
| P3 | Cải thiện khi có thời gian. |

Severity và Priority phải được đánh giá riêng biệt.

## Bug Report Format

Mỗi lỗi cần có:

- Bug ID.
- Title.
- Module.
- Category.
- Severity.
- Priority.
- Environment.
- Preconditions.
- Steps to Reproduce.
- Expected Result.
- Actual Result.
- Evidence.
- Source Code Location nếu xác định được.
- Suggested Solution.
- Verification Status.

---

# X. TEST REPORT FORMAT

Mỗi lần kiểm tra phải tạo báo cáo gồm:

## 1. Project Information
- Project Name.
- Branch.
- Commit.
- Review Date.
- Scope.

## 2. Review Summary
- Tổng số tiêu chí.
- PASS.
- FAIL.
- BLOCKED.
- NOT TESTED.

## 3. Issues Found
Danh sách lỗi theo Severity và Priority.

## 4. Module Analysis
Đánh giá riêng từng module.

## 5. Risk Assessment
Những nguy cơ chưa được xác nhận.

## 6. Recommendations
Đề xuất giải pháp theo mức độ ưu tiên.

## 7. Final Verdict

- PASS: Đạt các tiêu chí trong phạm vi đã kiểm tra.
- PASS WITH ISSUES: Có lỗi nhưng chưa chặn việc sử dụng.
- FAIL: Có lỗi nghiêm trọng cần xử lý.
- BLOCKED: Không đủ điều kiện kiểm thử.
- NOT VERIFIED: Chưa có đủ bằng chứng.

Không sử dụng PASS cho những hạng mục chưa thực hiện kiểm tra.

---

# XI. AI AGENT EXECUTION RULES

## Mode 1 – REVIEW ONLY

- Chỉ đọc source code.
- Không sửa source code.
- Không tự động format.
- Không tự động cài package.
- Không thay đổi configuration.
- Không thực hiện migration.
- Chỉ tạo báo cáo.

## Mode 2 – TEST

- Chạy test phù hợp.
- Kiểm tra kết quả.
- Không thay đổi source code.
- Không chạy destructive commands.
- Không sử dụng dữ liệu production.

## Mode 3 – FIX

Chỉ được thực hiện khi người dùng cho phép.

- Xác định nguyên nhân.
- Đề xuất phương án.
- Chỉ sửa phạm vi đã được duyệt.
- Không tự ý refactor các module không liên quan.
- Chạy regression test.
- Báo cáo những file đã thay đổi.

## Mode 4 – RE-REVIEW

Sau khi sửa:
- Kiểm tra lại lỗi ban đầu.
- Chạy lại test liên quan.
- Kiểm tra regression.
- Xác nhận lỗi đã được giải quyết hay chưa.
- Không tự động kết luận nếu thiếu bằng chứng.

---

# XII. DEFINITION OF DONE

Một chức năng được xem là đủ điều kiện nghiệm thu khi:

1. Đáp ứng yêu cầu nghiệp vụ.
2. UI hiển thị đúng.
3. Các tương tác hoạt động đúng.
4. Có xử lý Loading, Success và Error phù hợp.
5. Input được validate.
6. API hoạt động đúng.
7. Các trường hợp ngoại lệ được xử lý.
8. Không có lỗi Critical hoặc High chưa được xử lý trong phạm vi nghiệm thu.
9. Regression test đạt yêu cầu.
10. Có bằng chứng kiểm tra.

**END OF STANDARD – WORKNOTE V1.0**