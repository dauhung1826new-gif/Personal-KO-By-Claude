# PKO P3-ST.0 — Study Workspace: báo cáo bàn giao

## Quyết định
Chuyển trang chủ thành màn hình học hằng ngày: kế hoạch nhỏ, phiên tập trung, ghi chú theo tài liệu, thẻ tự kiểm tra, tra cứu toàn văn. Kế thừa capture, OCR, tài liệu gốc, KnowledgeLink, đồ thị, bộ sưu tập và đọc lại. Không gọi AI, không cài package, không kết nối cloud, không billing, không sửa PKO chính. Phạm vi là bản sao của ZIP KGUX, không phải tích hợp React production.

## Dữ liệu và nâng cấp
- Giữ nguyên origin http://127.0.0.1:18746/ để người dùng không phải nhập lại dữ liệu vừa phục hồi. Đây là quyết định thiết kế có điều kiện: xuất ba backup cũ trước, đóng tab cũ, dừng server cũ, chạy bản Study trong thư mục khác bằng đúng profile trình duyệt. Hai bản cùng origin chia sẻ dữ liệu; không phải sandbox dữ liệu tách biệt với KGUX. Không có truy cập dữ liệu laptop trong lượt triển khai này. Không xác nhận kho thật đã được bảo toàn cho đến khi người dùng đối chiếu.
- `pkos_db_v1`, `pkos_sc03_attachments_v1`, `pkos_kgux_workspace_v1`, định dạng Backup JSON v1.0 không đổi. Mã repository và vendor không đổi.
- `pkos_study_workspace_v1` là khóa localStorage bổ sung, format `PKO-STUDY` version 1. Ghi dưới Web Locks hiện có, xác thực cấu trúc, báo lỗi thay vì reset khi dữ liệu hỏng. Ghi chú và thẻ tham chiếu ID + dateAdded; không sửa rawContent. Kho học độc lập với backup tri thức, cần xuất file thứ tư. Xung đột ghi chú khác tab được từ chối nếu nội dung gốc khi chỉnh đã thay đổi.
- Phiên học lưu thời điểm bắt đầu, mục tiêu, kết thúc; thời gian ghi nhận giới hạn thời lượng mục tiêu. Không phải phép đo hành vi học thật. Thẻ do người dùng tự soạn và tự đánh giá; khoảng 10 phút / 1 ngày / 1–3–7–14–30 ngày. Không phải SM-2 hoặc đánh giá kiến thức tự động. 
- Backup preflight nhận diện bốn loại theo nội dung, kiểm tra cấu trúc, checksum tệp gốc và tham chiếu. Không ghi dữ liệu; không phải trình nhập hợp nhất, không cam kết tất cả xung đột được phát hiện. Các luồng import cũ giữ nguyên; restore study chỉ vào kho học trống. Không snapshot nguyên tử, không mã hóa.

## Bằng chứng
- `node --test tests/*.test.mjs`: 115 tests, 115 pass, 0 fail, gồm 103 ca KGUX và 12 ca mới. Các ca mới kiểm tra dữ liệu hỏng, công việc, ghi chú độc lập, thẻ đến hạn, khoảng ôn, rating cũ, timer qua reload, hủy phiên, restore study, preflight fixture, hỏng checksum, ID giao diện. Test HTTP kế thừa đã mở rộng xác minh 3 route module mới, vẫn chặn API/host lạ/secret/traversal. `evidence/STUDY-TESTS.txt`.
- Ba nhóm hồi quy Storage vendor chạy thành công, xem `evidence/STUDY-BASELINE-REGRESSION.txt`.
- Browser smoke: BLOCKED `ERR_BLOCKED_BY_ADMINISTRATOR` tại localhost. Không tuyên bố đã xác nhận UI, timer thực tế, IndexedDB trên Windows, mobile, engine OCR tái sử dụng hoặc dữ liệu thật. `evidence/STUDY-BROWSER.txt`.
- So sánh ZIP KGUX: 148 file, 139 giống từng byte, 9 file chỉnh sửa có chủ đích, không thiếu; 48 baseline, 13 vendor, 3 mô hình OCR và toàn bộ evidence cũ giống từng byte. `evidence/STUDY-INTEGRITY.json`.

## Nghiệm thu đề xuất
Đối chiếu số lượng mục/tệp/bộ sưu tập trước và sau; tạo nhiệm vụ, kiểm tra phiên học ngắn, ghi chú/thẻ và tải lại, kiểm tra backup theo loại và thử OCR. Không nhập đè hoặc xóa dữ liệu. Xem README. Nếu lỗi, dùng lại KGUX ở cùng origin sau khi tắt Study; những ghi mới cùng origin sẽ vẫn còn, đây không phải undo. 

## Chưa thực hiện
Chưa PWA/đồng bộ/AI thật, chưa sửa lỗi Merge cũ, chưa có sửa/xóa thẻ hoặc lịch sử tác vụ, thông báo nền, đo học thật, tích hợp lịch trường hay bộ đề chuyên môn. Responsive chưa nghiệm thu thiết bị thật. Giới hạn quota localStorage/IndexedDB, backup chưa mã hóa và nguy cơ rollback thiết bị vẫn còn. Không phát triển thêm các chức năng ngoài phạm vi trên trong lượt này.
