# Sổ Thông Thái RC9
## Đưa lên để dùng trên điện thoại và laptop
1. Mã đã nằm trong repo Personal-KO-By-Claude. Repo đang riêng tư: GitHub Pages cho repo riêng tư cần gói trả phí; gói miễn phí thì phải chuyển repo sang công khai (Settings → General → Change visibility).
2. Settings → Pages → Deploy from a branch → main, thư mục /docs.
3. Mở địa chỉ https://<tên>.github.io/<repo>/ trên từng máy rồi cài: iPhone dùng Safari → Chia sẻ → Thêm vào MH chính; Android/laptop dùng Chrome hoặc Edge → Cài đặt ứng dụng.
Chỉ mã giao diện được đăng công khai. Ghi chú và tài liệu nằm trong trình duyệt của từng máy.
## Đồng bộ hai máy
Đồng bộ & sao lưu → Gửi dữ liệu máy này → chuyển tệp → ở máy kia chọn tệp → Gộp. Làm chiều ngược lại để hai máy giống nhau.
Mục đã xóa ở một máy sẽ bị xóa ở máy kia khi gộp (có báo trước). Mục đã sửa lấy bản sửa sau cùng; ghi chú khác nhau được nối cả hai.
## Đã thử (Chromium trên Linux, khung máy tính và điện thoại)
308 kiểm thử Node; gộp qua lại giữa hai hồ sơ; gộp tệp đính kèm; mở và ghi khi mất mạng; đọc PDF mẫu. Chưa thử trên iPhone/Safari, Android thật, Windows.

## Lưu nhanh và cập nhật
Trang đầu: dán link hoặc chữ rồi bấm Lưu. Android: sau khi cài app, dùng nút Chia sẻ của app khác và chọn Sổ Thông Thái. Khi có bản mới: Đồng bộ & sao lưu → Cập nhật bản mới.

## Đồng bộ tự động (làm một lần)
1. Tạo repo mới tên So-Thong-Thai-Data, chọn **Private**: https://github.com/new
2. Tạo mã truy cập: https://github.com/settings/personal-access-tokens/new
   - Token name: so-thong-thai. Expiration: chọn hạn dài nhất bạn thấy yên tâm.
   - Repository access: Only select repositories → So-Thong-Thai-Data.
   - Permissions → Repository permissions → Contents → Read and write.
   - Bấm Generate token và chép mã (chỉ hiện một lần).
3. Trên app, mỗi máy: Đồng bộ & sao lưu → điền tên-tài-khoản/So-Thong-Thai-Data, mã, mật khẩu đồng bộ → Bật đồng bộ. Máy đầu tiên nhập mật khẩu hai lần.
Không gửi mã hay mật khẩu vào khung chat nào. Mất máy thì xóa mã trên GitHub.
Mỗi lần đồng bộ có thay đổi, GitHub giữ thêm một bản của tệp dữ liệu; nhiều ảnh, PDF sẽ làm repo dữ liệu lớn dần.

## Mới ở RC9

- Giao diện sáng/tối tự đổi theo cài đặt của máy.
- Biểu tượng mới. Trên iPhone, biểu tượng ở màn hình chính chỉ đổi khi thêm lại; xóa biểu tượng cũ sẽ xóa dữ liệu trên iPhone, nên chỉ làm khi đã thấy "Đã đồng bộ" và còn giữ mã + mật khẩu.
- Gõ `#chủ-đề` trong ô Lưu nhanh để phân loại; lọc theo chủ đề ở "Sổ của mình".
- Nút ☆ Yêu thích khi đang đọc một mục.
- "Hôm nay đọc lại": mục cũ lâu chưa xem, bấm "Đã nhớ" để ẩn trong 3 ngày.
- Các mục ít dùng nằm trong "Khác" ở menu.

## Mới ở RC12

- Ôn cách quãng: "Nhớ" thì mục quay lại sau 3, 7, 14, 30 rồi 60 ngày; "Chưa nhớ" thì mai nhắc lại.
- Việc áp dụng: khi đang đọc một mục, bấm "+ Việc áp dụng". Việc hiện ở trang đầu.
- Nhìn lại 7 ngày ở cuối trang đầu.
- Cập nhật cả điện thoại và laptop trước khi dùng "Việc áp dụng", vì bản cũ không hiểu dữ liệu mới.

## Mới ở RC13

- Đầu trang có chấm trạng thái đồng bộ: xanh (đã khớp), vàng (đang gửi), xám (chờ mạng), đỏ (lỗi).
- Lưu xong vài giây là gửi đi. Quá 3 ngày chưa đồng bộ được thì sổ nhắc.

- Trong Đồng bộ & sao lưu, mở "Thay mã / ghi ngày hết hạn" và ghi ngày mã GitHub hết hạn (làm trên mỗi máy). Sổ nhắc trước 14 ngày.
- Thay mã tại chỗ đó, không cần tắt đồng bộ hay nhập lại mật khẩu.

## Mới ở RC14

- Xuất ghi chú để đọc: Đồng bộ & sao lưu → "Xuất ghi chú để đọc".
- Kho trích dẫn: khi đọc, bôi đen câu hay rồi bấm "+ Trích dẫn". Xem ở menu "Trích dẫn".
- Chụp trang sách: nút trên trang đầu và trong hộp Thu thập. Chữ đọc được tự điền, bạn kiểm tra rồi bấm "Lưu vào sổ".
- Cập nhật cả hai máy trước khi dùng trích dẫn.
