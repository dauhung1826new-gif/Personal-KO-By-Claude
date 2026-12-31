# PKO PWA.1 — học cục bộ khi server tắt (ứng viên)

## Nâng cấp từ UX.2
1. Kết thúc phiên đang chạy. Trong UX.2 chọn **Dữ liệu & sao lưu → Xuất bộ sao lưu**. Kiểm tra lại file; giữ thư mục cũ và bản sao lưu. Không reset kho.
2. Đóng mọi tab/cửa sổ PKO tại 18746 và dừng server cũ (Ctrl+C). Giải nén PWA.1 vào thư mục mới. Đọc rồi chạy START-PREVIEW.cmd. OCR tự tìm UX.2 hoặc các bản cũ đã chuẩn bị; nếu thiếu chạy REUSE-OCR.cmd, không tự tải Internet.
3. Mở đúng `http://127.0.0.1:18746/` trong cùng Chrome/Edge và profile. Xác nhận dòng PWA.1 và tài liệu cũ. Cùng origin nghĩa là cùng kho; bản sao mã nguồn không cô lập dữ liệu trình duyệt. Nếu dữ liệu không thấy, dừng và kiểm tra, không nhập đè.

## Bật offline (không tự bật)
- Sao lưu trước. Mở **Dữ liệu & sao lưu → Ứng dụng & học offline**. Kiểm tra dung lượng và trạng thái engine. Bấm Bật offline và xác nhận. Giữ server chạy trong lúc tải và kiểm tra tài nguyên từ localhost. Nếu OCR đã được chuẩn bị, toàn bộ danh sách engine/model hợp lệ cũng được cache; nếu chưa, chỉ cache giao diện. Gói có thể lớn; xem dung lượng trước khi đồng ý.
- Không có auto takeover. Khi đã đăng ký, đóng mọi tab/cửa sổ PKO, mở lại cùng địa chỉ khi server còn chạy. Bấm Kiểm tra trạng thái. Chỉ khi có dòng "Offline đã kiểm tra đủ ... tài nguyên" mới thử tắt server. Kiểm tra số lượng hiện diện, không phải kiểm tra lại hash của mọi file mỗi lần. Hash được xác minh lúc cài cache.
- Tắt cửa sổ CMD. Mở lại địa chỉ bằng cùng profile, kiểm tra đọc tài liệu, thêm một nhiệm vụ giả lập và tải lại trang. Thử xem ảnh, PDF/OCR nếu cache có engine. Tất cả các bước trên là nghiệm thu cần thực hiện, chưa được xác minh trong trình duyệt tại môi trường phát triển.
- Cài ứng dụng bằng nút Cài ứng dụng nếu trình duyệt phát sự kiện hỗ trợ, hoặc menu Chrome/Edge (tùy phiên bản). Chưa xác nhận có biểu tượng hay cài đặt thành công. Không tự cài.
- Yêu cầu lưu trữ bền vững là tùy chọn của trình duyệt, không bảo đảm dữ liệu an toàn nếu xóa profile, reset, thiếu đĩa hoặc mất máy. Không thay thế sao lưu.

## QUAN TRỌNG — tắt offline trước mọi nâng cấp/hạ cấp
Cache offline ghim đúng bản phát hành, không tự chuyển phiên bản ngay cả khi đổi server. Không chạy hai phiên bản đồng thời.
1. Mở lại server **PWA.1**, kết thúc phiên và xuất bộ backup. Đóng mọi tab PKO khác (kể cả cửa sổ app đã cài).
2. Trong Dữ liệu & sao lưu bấm Tắt offline, xác nhận. Đóng luôn tab này và mọi cửa sổ PKO. Mở lại cùng địa chỉ khi server còn chạy, kiểm tra trạng thái chưa bật offline. Có thể bấm Dọn cache giao diện cũ nếu muốn (chỉ xóa cache tên `pko-offline-v1-<sha256>`, không xóa IndexedDB/localStorage). Đừng bật offline lại nếu sắp nâng cấp.
3. Đóng tab và dừng server PWA.1 rồi mới chạy phiên bản mới/cũ. Việc quay lại server cũ không hoàn tác dữ liệu đã học.
4. Nếu cache bị thiếu khiến trang không mở, chạy lại server PWA.1, mở DevTools → Application → Service Workers → Unregister chỉ worker có tên `pko-offline-sw.<sha256>.js` tại origin 127.0.0.1:18746. Đóng mọi cửa sổ PKO và mở lại. **Không dùng Clear site data / Clear storage, không xóa IndexedDB hoặc Local Storage.** Sau khi trang hoạt động, có thể dọn riêng cache qua giao diện. Nếu không chắc, gửi ảnh để kiểm tra.

## Phạm vi và giới hạn
- Không cache nội dung cá nhân qua CacheStorage. Tri thức/tệp/ghi chú vẫn lưu IndexedDB/localStorage như UX.2. Không background sync, push, API AI, URL fetch, cloud, LAN, billing, package mới, schema mới hay backup mới. Không tự mở cổng trên mạng. Không gửi tài liệu lên server ngoài.
- Tài nguyên OCR offline chỉ có nếu đã chuẩn bị trước và được cache đủ; thư viện runtime thực tế và PDF/ảnh phức tạp chưa được kiểm thử offline. Cache có thể bị trình duyệt thu hồi; lưu bộ backup riêng ngoài trình duyệt.
- 127.0.0.1 trên điện thoại là điện thoại, không phải laptop. PWA local không tự đồng bộ và không cung cấp đường truy cập từ điện thoại. Chuyển backup thủ công chỉ là chuyển bản chụp, không phải sync.
- Giữ nguyên sáu định dạng backup và bundle UX.2. Chỉ phục hồi vào kho thử nghiệm trống; không dùng Merge cũ. Backup chưa mã hóa và không nguyên tử với các writer ngoài giao thức khóa.

## Kiểm thử
Dừng server trước khi chạy RUN-CHECKS.cmd. 175 ca Node (161 cũ + 14 mới) và ba checkpoint Storage đã đạt trên Linux. Các test worker dùng VM và cache/fetch giả lập; HTTP thật chỉ kiểm tra loopback. Chromium bị ERR_BLOCKED_BY_ADMINISTRATOR ngay khi mở trang. Không cài thêm package. Không coi kiểm thử mô phỏng là nghiệm thu PWA, offline thực, IndexedDB thật hoặc thiết bị di động.
