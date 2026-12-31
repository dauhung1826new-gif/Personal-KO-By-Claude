# PKO P3-ST.1–ST.2 — Môn học, luyện tập & sổ lỗi sai

## Phạm vi và quyết định
Phát triển từ ZIP ST.0 được xác minh SHA-256 `68197c71da8d3f7c1076f3b9ae1f6460d956a0868a8e6901d841fd11bddcdbed`. Chọn triển khai ST.1 và ST.2 trong cùng một bản vì môn/chương và luyện tập cần liên kết. Đây là bản sao mã nguồn độc lập, dùng lại origin 18746 khi người dùng chủ động tắt server cũ và mở server mới. Không phải kho dữ liệu độc lập với ST.0. Không truy cập kho trên laptop. Giữ nguyên chức năng cũ, không cài package, không gọi AI thật, không kết nối cloud hoặc billing, không sửa PKO chính.

## Chức năng
- Môn học: tạo và sửa tên, mục tiêu, ngày thi tùy chọn; không trùng tên sau chuẩn hóa. Chương thuộc môn, mục tiêu và mức độ hiểu do người dùng tự đánh giá (4 mức). Tài liệu gắn theo ID + dateAdded; cho phép tham chiếu cùng nguồn từ nhiều chương, bỏ khỏi chương không xóa nguồn. Tìm toàn văn trong kho hiện có.
- Luyện tập: nhập đề và đáp án tham khảo bằng tay; nguồn tùy chọn. Lọc tất cả/chưa làm/sai-chưa đủ theo chương. Viết bài làm hoặc ghi chưa biết trước khi hiện đáp án; sau đó tự đánh giá đúng/chưa đủ/sai, ghi cách sửa bắt buộc nếu chưa đủ hoặc sai. Ghi mỗi lượt với ID riêng; từ chối ID trùng. Sổ lỗi sai phản ánh kết quả mới nhất theo thứ tự ghi; lượt cũ vẫn giữ. Không tự chấm và không suy ra mức độ nắm vững từ số bài đúng. Hiện 20 lượt gần nhất, giữ tất cả trong giới hạn.
- Trang chủ có lối vào môn học/luyện tập và số bài cần luyện lại. Responsive bổ sung cho màn hình hẹp, chưa kiểm chứng trực tiếp. Nguồn gốc không sửa khi gắn bài hoặc tự học.
- OCR: thêm ST.0 vào danh sách thư mục engine có thể tái sử dụng; cơ chế kiểm tra hash cũ không đổi, không tự tải mạng. Chưa thử tài nguyên engine thật trên laptop.

## Dữ liệu
`pkos_courses_v1` lưu metadata riêng trong localStorage, format `PKO-COURSES` version 1; khóa ghi dùng Web Locks hiện có, xác thực trước khi ghi. Giới hạn logic: 100 môn, 1.000 chương, 2.000 bài, 5.000 lượt; quota thực tế có thể thấp hơn. Dữ liệu hỏng báo lỗi, không tự reset. Chưa hỗ trợ sửa/xóa bài hoặc lịch sử. Bản nháp luyện tập chưa ghi có thể mất khi tải lại. Các khóa và schema trước đó, Backup JSON v1.0, tệp gốc, rawContent, KnowledgeItem/Link không thay đổi. Xuất backup thứ năm riêng; nhập chỉ vào kho môn học trống và có đủ tham chiếu nguồn. Preflight nhận diện 5 loại, không tự nhập hoặc gộp. Không snapshot nguyên tử, không mã hóa, lỗi Merge cũ chưa sửa. Dữ liệu mới cùng origin tồn tại cả khi chạy lại bản cũ nhưng bản cũ không hiển thị metadata môn học.

## Kiểm thử
- Node.js v22.16.0: 129/129 PASS, 115 hồi quy ST.0 (mở rộng một test HTTP để xác minh module mới) + 14 ca ST.1/ST.2. `evidence/ST12-TEST-OUTPUT.txt`. Các ca mới: lỗi JSON, trùng tên, ngày thi, sửa môn, chương và tự đánh giá, tham chiếu nguồn, bài tập, ID lượt trùng, yêu cầu chữa lỗi, hàng luyện lại, thứ tự ghi bất chấp đồng hồ lùi, backup/phục hồi, preflight, kiểm tra ID HTML và đăng ký view. Các test logic không chứng minh thao tác browser thành công.
- 3 nhóm hồi quy Storage vendor đều chạy đạt: `evidence/ST12-BASELINE.txt`.
- Browser synthetic smoke: BLOCKED `ERR_BLOCKED_BY_ADMINISTRATOR` ở bước truy cập localhost, chưa kiểm thử được UI, lưu thực tế, responsive hay thao tác luyện tập. `evidence/ST12-BROWSER.txt`; có script thử với dữ liệu giả lập `tests/browser-study-check.py`.
- Đối chiếu ST.0: 158 file, 147 giống từng byte, 11 chỉnh có chủ đích, 0 thiếu; 108 file được bảo vệ nguyên vẹn gồm 48 baseline, 13 vendor, 3 mô hình OCR và evidence lịch sử. `evidence/ST12-INTEGRITY.json`.

## Nghiệm thu và tiếp theo
Xem README. Xuất 4 file backup cũ trước khi nâng cấp, kiểm tra đúng profile/địa chỉ, thử tạo môn/chương và gắn tài liệu, luyện một bài sai rồi đúng, tải lại kiểm tra, xuất backup thứ năm. Không nhập đè kho thật. Nếu có lỗi, chạy lại server cũ sau khi tắt server mới; không phải undo dữ liệu. Chưa PWA, sync, AI, tự tạo/chấm đề, SRS cho bài tập, nghiên cứu chuyên dụng. Đề xuất ưu tiên hoàn thiện UX hằng ngày, rồi PWA/sync; không mở AI nếu chưa có cổng kiểm soát chi phí.
