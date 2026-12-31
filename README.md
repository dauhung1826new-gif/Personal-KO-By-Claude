# Sổ Thông Thái (RC7)
Sổ tự học cá nhân, dùng được trên laptop và điện thoại, mở được khi mất mạng sau lần tải đầu.

## Thư mục
- `docs/` bản web để đăng (GitHub Pages: nhánh `main`, thư mục `/docs`). Được tạo tự động, không sửa tay.
- `preview/` mã giao diện. `web-src/` service worker cho bản web.
- `tests/` kiểm thử (`node --test tests/*.test.mjs`).

## Sửa rồi đóng gói lại
    node prepare-engines.mjs   # một lần, tải bộ đọc ảnh/PDF
    node build-web.mjs         # tạo lại docs/

Cách cài lên máy và đồng bộ hai máy: xem `HUONG-DAN-RC6.md`.
