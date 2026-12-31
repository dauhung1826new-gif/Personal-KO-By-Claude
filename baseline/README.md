# Personal Knowledge OS — Hướng dẫn Khôi phục & Tái tạo Môi trường

Tài liệu này mô tả quy trình sao lưu, khôi phục mã nguồn, bảo vệ dữ liệu người dùng và tái tạo môi trường chạy cho dự án **Personal Knowledge OS** dựa trên cấu hình thực tế đã kiểm chứng ở **Phase 1C.3**.

---

## 1. Sao lưu mã nguồn (Source Backup)

### Cách xuất mã nguồn
- **Từ Google AI Studio**: Sử dụng chức năng **Download / Export project** để tải toàn bộ thư mục dự án về máy cá nhân dưới dạng tệp ZIP.
- **Từ môi trường cục bộ / Git**: Sao lưu toàn bộ thư mục dự án (có thể loại trừ `node_modules/` và `dist/` vì có thể tái tạo bằng cài đặt và build).

### Nơi lưu trữ & Nguyên tắc tối thiểu 2 bản độc lập
> **Lưu ý quan trọng:** Container môi trường phát triển trên AI Studio không bảo toàn thư mục `.git` một cách bền vững giữa các phiên/snapshot. Không dựa vào `.git` bên trong container làm nơi lưu trữ lịch sử duy nhất.

Luôn duy trì **tối thiểu 2 bản sao lưu độc lập**:
1. **Bản 1 (Git Remote riêng tư)**: Một repository GitHub/GitLab riêng tư được quản lý và đẩy code từ máy cá nhân.
2. **Bản 2 (Lưu trữ ngoại tuyến / Đám mây cá nhân)**: Tệp ZIP mã nguồn đã tải về lưu trên ổ đĩa cá nhân hoặc lưu trữ đám mây riêng, đặt tên kèm ngày và mốc phase (ví dụ: `pkos-source-phase1c3-YYYY-MM-DD.zip`).

---

## 2. Khôi phục Git (Git Recovery)

### Kiểm tra trạng thái Git hiện tại
Trước mọi thao tác Git trên máy cá nhân hoặc workspace:
```bash
git status --short
git remote -v
git branch -a
git log --oneline --decorate -n 10
```

### Trường hợp A — Đã có repository GitHub/Git trước đó
1. Clone repository cũ về một thư mục sạch trên máy cá nhân (tuyệt đối giữ nguyên lịch sử gốc):
   ```bash
   git clone <REPO_URL> pkos-recovery
   cd pkos-recovery
   ```
2. Giải nén Source ZIP vào một thư mục riêng (ví dụ `../pkos-zip`) và đối chiếu thay đổi trước khi hợp nhất:
   ```bash
   diff -ru --exclude=node_modules --exclude=dist --exclude=.git . ../pkos-zip
   ```
3. Sao chép các tệp nguồn đã xác minh từ thư mục giải nén vào working tree của `pkos-recovery`, kiểm tra lại `.gitignore` và chạy `git status` / `git diff`.
4. Tạo commit đồng bộ trên đầu lịch sử hiện có và đẩy bình thường:
   ```bash
   git add .
   git commit -m "chore: sync verified source state"
   git push origin main
   ```

### Trường hợp B — Chưa có lịch sử hoặc không tìm thấy remote cũ
1. Chỉ thực hiện trên bản mã nguồn đã sao lưu về máy cá nhân (sau khi đã xác nhận không còn bản clone/remote nào khác):
   ```bash
   git init -b main
   git status --short
   ```
2. Kiểm tra `.gitignore` chắc chắn đã chặn `node_modules/`, `dist/`, `.env*` (trừ `.env.example`), `*.backup.json`, `personal-knowledge-os-*.json`, `personal-knowledge-os-*.md`.
3. Tạo commit nền (baseline):
   ```bash
   git add .
   git commit -m "chore: establish verified recovery baseline"
   ```

### Quy tắc an toàn & Rollback commit
- **TUYỆT ĐỐI KHÔNG** chạy `git push --force`, `git reset --hard`, `git clean -fd`, `git rebase` hoặc `git filter-branch` trên nhánh chung.
- **Rollback an toàn commit đã commit**:
  - Nếu commit đã được push hoặc chia sẻ, dùng `git revert` để tạo commit đảo ngược an toàn:
    ```bash
    git revert <commit_hash>
    ```
  - Nếu cần kiểm tra lại một trạng thái cũ mà không phá lịch sử hiện tại, tạo nhánh kiểm tra riêng:
    ```bash
    git switch -c check/recovery-state <commit_hash>
    ```

---

## 3. Sao lưu dữ liệu người dùng (User Data Backup)

### Tách biệt giữa dữ liệu người dùng và mã nguồn
- Dữ liệu tri thức cá nhân được lưu cục bộ trên trình duyệt trong **IndexedDB (`pkos_db_v1`)** với đúng 3 object stores: `items`, `links`, và `migration_meta`.
- Việc tải Source ZIP hoặc cập nhật mã nguồn **KHÔNG** sao lưu hay đồng bộ dữ liệu IndexedDB của trình duyệt. Dữ liệu người dùng phải được sao lưu riêng.

### Cách xuất Backup JSON v1.0 từ ứng dụng
1. Mở ứng dụng trên trình duyệt.
2. Nhấn nút **Sao lưu & Xuất dữ liệu** trên thanh điều hướng trên cùng.
3. Chọn **Tệp JSON sao lưu** để tải xuống tệp `personal-knowledge-os-backup-YYYY-MM-DD.json`.
   *(Trong tình huống sự cố lưu trữ / Safe Recovery Mode, có thể xuất tệp khẩn cấp `personal-knowledge-os-emergency-backup-YYYY-MM-DD.json`.)*

### Cách kiểm tra tệp backup trước khi lưu trữ
- Mở tệp `.json` bằng trình đọc văn bản hoặc kiểm tra bằng lệnh đọc chỉ đọc:
  - Tệp phải là JSON hợp lệ.
  - Có `"app": "Personal Knowledge OS"` và `"version": "1.0"`.
  - Có mảng `items` và `links` khớp với `itemCount` và `linkCount`.
  - Không chứa API key hay biến môi trường bí mật.
- **Không tự động khôi phục hoặc ghi đè dữ liệu:** Chỉ thực hiện thao tác nhập/khôi phục trong ứng dụng khi bạn chủ động cần khôi phục và đã giữ nguyên bản sao lưu dự phòng hiện tại.

---

## 4. Tái tạo môi trường (Environment Recovery)

### Phiên bản Runtime & Package Manager đã xác minh
- **Node.js**: `v22.23.5` (npm `10.9.9`)
- **Bun**: `1.4.4`
- **Lockfile duy nhất trong workspace**: `bun.lock` (`lockfileVersion: 2`)

### Cài đặt phụ thuộc
- **Nếu thư mục dự án có `bun.lock` (khuyến nghị với Bun `1.4.4`)**:
  ```bash
  bun install --frozen-lockfile
  ```
- **Nếu khôi phục từ Source ZIP không kèm `bun.lock`**:
  - Có thể cài đặt bằng `bun install` hoặc `npm install`.
  - Lưu ý: Khi không có `bun.lock` gốc, trình quản lý gói sẽ giải quyết phiên bản theo dải semver trong `package.json`, nên không đảm bảo trùng khớp tuyệt đối từng patch version của môi trường cũ. Sau khi cài xong, chạy kiểm tra `npm run lint` và `npm run build` để xác minh tương thích.

### Lệnh kiểm tra, Build và Chạy ứng dụng
```bash
# Kiểm tra TypeScript (không phát sinh file build)
npm run lint

# Build production bundle (xuất ra thư mục dist/)
npm run build

# Chạy môi trường phát triển (cổng 3000)
npm run dev

# Chạy server production sau khi build (dùng server.ts trên cổng 3000 hoặc PORT)
npm run start

# Xem trước bản build Vite
npm run preview
```

### Biến môi trường & Bảo mật `.env`
Tham khảo tệp mẫu `.env.example` (không chứa khóa thật):
- `GEMINI_API_KEY`: Khóa API Gemini chạy **hoàn toàn ở phía server** (`server/geminiService.ts`), không bao giờ đưa vào frontend (`VITE_*`), client bundle hay commit vào Git.
- `APP_URL`: URL ứng dụng khi triển khai (tự động cung cấp trong môi trường AI Studio / Cloud Run).

Khi thiết lập ở môi trường local:
```bash
cp .env.example .env
# Mở tệp .env và điền giá trị thật cho GEMINI_API_KEY
```
Tệp `.env*` đã được `.gitignore` loại trừ để tránh rò rỉ bí mật khi commit.
