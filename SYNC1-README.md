# PKO SYNC.1 — Chuyển và đối chiếu dữ liệu riêng tư (ứng viên)

## Nâng cấp an toàn từ PWA.1
1. Mở server của PWA.1, xuất bộ sao lưu đầy đủ. Kết thúc phiên học đang chạy. Nếu đã bật offline, vào Dữ liệu & sao lưu > Ứng dụng & học offline > Tắt offline, xác nhận; đóng tất cả cửa sổ PKO, kể cả cửa sổ ứng dụng đã cài. Xem PWA1-README.md nếu bị kẹt cache. Không xóa site data.
2. Dừng CMD cũ. Giải nén SYNC.1 riêng, chạy START-PREVIEW.cmd. Không chạy đồng thời hai server. Mở đúng http://127.0.0.1:18746/ bằng trình duyệt/profile cũ. Xác nhận dòng SYNC.1 và dữ liệu. Không nhập lại backup nếu dữ liệu vẫn xuất hiện. Nếu thiếu dữ liệu, dừng và kiểm tra origin/profile, không xóa kho.
3. OCR tìm tài nguyên PWA.1 hoặc phiên bản trước, hoặc dùng REUSE-OCR.cmd chọn thư mục cũ. Không tự tải Internet. Offline phải được bật lại thủ công trên SYNC.1 nếu muốn. Trước mọi nâng cấp tiếp theo, tắt offline từ phiên bản đang chạy, đóng tất cả cửa sổ. Giữ backup ngoài trình duyệt.

## Thử bằng dữ liệu mẫu (không ghi kho thật)
- Dữ liệu & sao lưu > Chuyển dữ liệu riêng tư (SYNC.1). Chọn fixtures/sync-demo/A.json và B.json. Bấm So sánh hai bản. Mỗi phía có một nhiệm vụ khác ID; các mục tri thức và tệp gốc giống nhau. Cần đánh dấu xác nhận giữ cả bản ghi chỉ có ở một phía, sau đó bấm Xuất bản hợp nhất thử nghiệm. Kết quả là PKO-MERGED-CANDIDATE-v1.json, chưa nhập vào kho.
- Đổi B thành conflict.json. So sánh phải báo xung đột nhiệm vụ sync-a; không thể xuất hợp nhất.
- Chọn A.json ở ô gói cần mã hóa, nhập cụm mật khẩu thử nghiệm dài (ít nhất 12 ký tự), nhập xác nhận giống nhau; bấm Tạo file mã hóa. File .pkoenc tải về máy. Chọn file đó trong ô giải mã, nhập mật khẩu, bấm Giải mã và xác nhận tải JSON không mã hóa. Có thể kiểm tra JSON qua mục kiểm tra bộ sao lưu hiện có. Thử mật khẩu sai phải từ chối. Không gửi mật khẩu hoặc backup thật vào chat.
- Muốn thử phục hồi bản hợp nhất: dùng một profile trình duyệt riêng trống, không dùng profile có dữ liệu thật. Kiểm tra/tách gói thành 6 file, nhập theo thứ tự 01 tri thức, 02 tệp, 03 workspace, 04 học, 05 môn, 06 nghiên cứu. Đây là quy trình thủ công, không nguyên tử. Không nhập đè kho đang dùng. Không có nút tự áp dụng merge.

## Giới hạn
- Chưa kết nối điện thoại, chưa có giao thức sync mạng, đăng nhập, revision/tombstone hoặc xử lý xung đột tương tác. Chỉ đối chiếu hai snapshot theo ID; không suy diễn bản mới hơn từ timestamp. Các mục vắng có thể là mục đã xóa; hợp nhất chỉ xuất bản sao sau khi người dùng đồng ý giữ tất cả. Cùng ID khác giá trị chặn toàn bộ; không tự đổi ID, không chọn winner. Ràng buộc liên bảng và giới hạn được kiểm tra lại khi xuất. Có thể xuất thất bại dù preview không báo cùng-ID conflict. Không bảo đảm không có xung đột ngữ nghĩa khác ID. Không dùng merge cũ theo tiêu đề. Không có snapshot nguyên tử đa kho.
- So sánh tối đa 64 MiB mỗi file và bản hợp nhất; mã hóa tối đa 32 MiB plaintext. Backup đầy đủ cũ vẫn tối đa 180 MiB. Chưa stress test giới hạn bộ nhớ trên điện thoại.
- Mã hóa chỉ bao file, không mã hóa IndexedDB, cache, localStorage, JSON gốc hay file đã giải mã. AES-256-GCM 128-bit tag, salt ngẫu nhiên 16 byte, IV ngẫu nhiên 12 byte, PBKDF2-HMAC-SHA256 600000 vòng. Header PKOSYNC1 + salt + IV làm AAD. Không tự gửi file hoặc mật khẩu. Không lưu mật khẩu có chủ đích; không bảo đảm xóa khỏi RAM, clipboard, browser manager hay hệ điều hành. Không khôi phục được mật khẩu. Mật khẩu yếu vẫn có nguy cơ đoán offline. Không xác thực danh tính gửi, không ngăn replay/rollback bản cũ hợp lệ; không phải E2EE sync. Chưa audit mật mã độc lập. Không dùng với tài liệu nhạy cảm cho đến khi nghiệm thu.
- Node v22.16.0 Linux đã kiểm thử logic và Web Crypto thật. Trình duyệt Chromium bị ERR_BLOCKED_BY_ADMINISTRATOR ngay khi mở loopback; Windows/PWA/mobile vẫn cần nghiệm thu riêng.

## Kiểm thử
Dừng server trước RUN-CHECKS.cmd. Không cần quyền admin hoặc cài package. Tất cả test dùng dữ liệu tổng hợp. Xem evidence/SYNC1-TEST-OUTPUT.txt và SYNC1-BASELINE.txt. Không chạy các script bên trong baseline.
