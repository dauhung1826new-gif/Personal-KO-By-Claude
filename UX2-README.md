# PKO UX.2 — Học tập mỗi ngày

## Nâng cấp an toàn
1. Trong ST.3, kết thúc phiên đang chạy và xuất đủ sáu backup cũ (JSON v1.0, tệp, Workspace, học tập, môn học, nghiên cứu). Giữ cả thư mục ST.3.
2. Đóng mọi tab PKO 18746, dừng server ST.3 bằng Ctrl+C. Giải nén UX.2 vào thư mục mới. Đọc START-PREVIEW.cmd rồi chạy.
3. Mở http://127.0.0.1:18746/ bằng cùng trình duyệt và profile. Kiểm tra nhãn Learning Workspace · UX.2. Nếu không thấy dữ liệu cũ, dừng; không reset/nhập đè. Cùng origin chia sẻ kho, không phải sandbox dữ liệu riêng. Không chạy song song. Quay lại ST.3 bằng cách dừng server mới, chạy lại server cũ; không hoàn tác dữ liệu.
4. OCR tự tìm tài nguyên ST.3 hoặc phiên bản trước gần thư mục mới, xác minh trước khi sao chép. Nếu thiếu, chạy REUSE-OCR.cmd, chọn thư mục bản cũ đã hoạt động. Không tự tải Internet. PREPARE-OCR.cmd là bước chủ động riêng nếu thực sự thiếu.

## Dùng hàng ngày
- Trang Học hôm nay → Bắt đầu từ đây: phiên đang chạy, việc chưa làm, thẻ đến hạn, bài sai, tài liệu mở gần nhất, bài báo chờ đọc. Gợi ý theo dữ liệu hiện có, không AI. Không tự tạo nhiệm vụ.
- Tập trung: ẩn thanh điều hướng; bấm lại để thoát. Trong trình đọc, Mở rộng/Thu gọn. Đọc tiếp mở lại tài liệu gần nhất, chưa lưu vị trí cuộn/trang PDF. Thời gian phiên học vẫn tính theo đồng hồ như ST.3, không phải thời gian hoạt động được đo.
- Dữ liệu & sao lưu → Xuất bộ sao lưu: một JSON bao gồm sáu backup cũ, checksum từng phần. Kết thúc phiên trước khi xuất. Chỉ đọc các kho dưới Web Lock hợp tác, không bảo đảm snapshot nguyên tử với tác nhân ngoài giao thức. Không mã hóa. Giới hạn 180 MiB; nếu vượt, xuất riêng.
- Kiểm tra / tách bộ sao lưu: chọn gói, kiểm tra định dạng và checksum, xem tham chiếu thiếu, tách các tệp 01–06. Không tự ghi vào kho. Khi cần phục hồi, dùng kho thử nghiệm trống, nhập theo thứ tự, không dùng Merge cũ. Không phục hồi đè lên kho đang có dữ liệu.
- PWA: đã có manifest, biểu tượng, cấu hình standalone. Chưa có service worker, chưa bảo đảm cài đặt hoặc offline khi server tắt; điện thoại không thể truy cập loopback laptop. Không mở LAN, không triển khai cloud.

## Kiểm thử trên máy
Chạy RUN-CHECKS.cmd khi đã dừng server. 161 ca Node và ba checkpoint Storage đã chạy trên Linux; trình duyệt bị chính sách chặn localhost. Các kiểm thử GUI, lưu thực, cài PWA trên Windows vẫn chờ. Chỉ thử dữ liệu giả lập trước.
1. Mở UX.2, kiểm tra kho cũ, OCR.
2. Thêm việc, bắt đầu phiên, tải lại, xác nhận gợi ý phiên và nhiệm vụ. Kết thúc phiên.
3. Mở tài liệu, đóng rồi chọn Đọc tiếp; thử Tập trung và Mở rộng.
4. Xuất một bộ backup, chọn lại kiểm tra, tách sáu file. Không nhập lại vào kho đang dùng.
5. Thu nhỏ cửa sổ, kiểm tra thanh điều hướng và bố cục. Thử tùy chọn cài ứng dụng của trình duyệt nếu có.

## Giới hạn
Không AI, cloud, billing, đồng bộ thiết bị, package mới hoặc thay đổi schema. Metadata mở gần nhất lưu localStorage riêng, không thuộc sáu backup. Không chỉnh PKO chính. Bản mẫu chưa nghiệm thu production.
