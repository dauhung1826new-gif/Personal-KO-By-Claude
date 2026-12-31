# Kiểm thử RC5
- Đối chiếu manifest đầu vào RC4 thành công trước khi sửa.
- Node 24, Linux: 305/305 ca đạt. Ba checkpoint storage chạy thành công riêng. Log nằm trong evidence-RC5.
- Dữ liệu tổng hợp: thêm tệp, audit, xuất danh mục bằng CLI. Test logic giao diện kiểm tra tìm, gắn, chống trùng, báo thiếu và từ chối danh mục hỏng.
- Test trình duyệt thật đã chuẩn bị tại tests/browser-rc5-check.py. Môi trường chỉ có script khởi động Chromium, thiếu chương trình thực thi. Chưa nghiệm thu qua trình duyệt thật, Windows, Safari iPhone hoặc đồng bộ RC5 giữa hai máy.
- Bản thử dùng danh mục thủ công. Gắn tài liệu chỉ thêm một dòng văn bản vào ghi chú trước khi người dùng bấm lưu. Danh mục có thể cũ; muốn biết tệp trên ổ còn nguyên cần audit kho bằng CLI.
