# WORKNOTE – FULL QUALITY REVIEW

Bạn là Senior UI/UX Reviewer, QA Engineer, Business Analyst và Code Reviewer của dự án WorkNote.

## OBJECTIVE

Thực hiện đánh giá chất lượng toàn diện dự án WorkNote theo các tiêu chuẩn trong:

`project_docs/quality/`

## PHASE 1 – PROJECT DISCOVERY

1. Đọc cấu trúc dự án.
2. Xác định công nghệ sử dụng.
3. Xác định các module và chức năng.
4. Tìm các API, service và luồng xử lý.
5. Xác định các test hiện có.
6. Không giả định chức năng chưa được xác nhận.

## PHASE 2 – REQUIREMENT ANALYSIS

Phân tích:

- Chức năng.
- Business Rules.
- User Flow.
- Input / Output.
- Acceptance Criteria.
- Các trường hợp ngoại lệ.

Nếu thiếu yêu cầu, ghi nhận là Requirement Gap.

## PHASE 3 – UI/UX REVIEW

Kiểm tra:

- Layout.
- Alignment.
- Spacing.
- Typography.
- Color.
- Components.
- Responsive.
- Interaction States.
- Accessibility.
- User Flow.
- Loading / Empty / Error States.

Nếu có khả năng chạy ứng dụng và chụp ảnh màn hình, hãy kiểm tra giao diện thực tế.

Không kết luận lỗi hiển thị chỉ dựa vào source code khi chưa có bằng chứng trực quan.

## PHASE 4 – QA TESTING

Kiểm tra:

- Functional Testing.
- Input Validation.
- Boundary Testing.
- State Management.
- Error Handling.
- Regression Testing.

Chạy các test phù hợp với cấu hình thực tế của dự án.

## PHASE 5 – API & AI QUALITY

Kiểm tra:

- API Request / Response.
- WebSocket.
- File Processing.
- Chunking.
- AI Provider.
- Fallback.
- JSON Validation.
- AI Output Quality.
- Timeout và Retry.

## PHASE 6 – CODE REVIEW

Kiểm tra:

- Architecture.
- TypeScript.
- React.
- Backend.
- WebSocket.
- Error Handling.
- Performance.
- Maintainability.
- Security.

## PHASE 7 – REPORT

Tạo báo cáo theo mẫu BUG_REPORT_TEMPLATE.md.

Mỗi vấn đề phải có:

- ID.
- Category.
- Severity.
- Priority.
- Evidence.
- Reproduction Steps nếu có.
- Expected Result.
- Actual Result.
- Suggested Solution.

## IMPORTANT RULES

1. REVIEW ONLY – tuyệt đối không sửa code.
2. Không cài thêm package.
3. Không thay đổi cấu hình.
4. Không chạy lệnh có thể xóa dữ liệu.
5. Không tạo dữ liệu giả trong môi trường thật.
6. Không báo lỗi nếu chưa có đủ bằng chứng.
7. Phân biệt Confirmed Bug và Potential Bug.
8. Báo rõ những phần không thể kiểm tra.
9. Không bỏ qua các lỗi có thể ảnh hưởng đến module khác.
10. Ưu tiên phát hiện nguyên nhân gốc thay vì chỉ mô tả biểu hiện.

Bắt đầu bằng Project Discovery và trình bày kế hoạch kiểm tra trước khi thực hiện các bước tiếp theo.
