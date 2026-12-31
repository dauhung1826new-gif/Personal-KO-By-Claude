import {fold, readCatalog, reference, noteHashes} from './archive-records.js';

const byId = id => document.getElementById(id);
const file = byId('noteCatalog'), query = byId('archiveQuery'), rows = byId('archiveMatches');
const status = byId('archiveStatus'), field = byId('studyReaderNote');
let catalog, generation = 0;
function render() {
  rows.replaceChildren();
  if (!catalog) return;
  const term = fold(query.value.trim());
  const matches = catalog.entries.filter(r => fold(r.name + ' ' + r.hash).includes(term));
  status.textContent = matches.length + ' kết quả · ' + catalog.issues.length + ' cảnh báo danh mục.';
  for (const row of matches.slice(0, 30)) {
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = 'Gắn ' + row.name;
    button.addEventListener('click', () => {
      if (noteHashes(field.value).has(row.hash)) {
        status.textContent = 'Ghi chú đã có tham chiếu này.';
        return;
      }
      const next = field.value + (field.value && !field.value.endsWith('\n') ? '\n' : '') + reference(row);
      if (next.length > field.maxLength) {
        status.textContent = 'Ghi chú đã chạm giới hạn độ dài.';
        return;
      }
      field.value = next;
      field.dispatchEvent(new Event('input', {bubbles:true}));
      status.textContent = 'Đã gắn vào bản nháp. Bấm Lưu ghi chú để giữ lại.';
    });
    rows.append(button);
  }
  if (matches.length > 30) status.textContent += ' Hiện 30 mục đầu. Nhập thêm từ khóa để thu hẹp.';
}
file.addEventListener('change', async () => {
  const token = ++generation;
  catalog = null;
  rows.replaceChildren();
  status.textContent = '';
  if (!file.files.length) return;
  try {
    const loaded = await readCatalog(file.files[0]);
    if (token !== generation) return;
    catalog = loaded;
    render();
  } catch (error) {
    if (token === generation) status.textContent = error.message;
  }
});
query.addEventListener('input', render);
byId('checkArchiveRefs').addEventListener('click', () => {
  if (!catalog) { status.textContent = 'Chọn danh mục JSON để đối chiếu.'; return; }
  const refs = noteHashes(field.value);
  const found = new Set(catalog.entries.map(row => row.hash));
  const missing = [...refs].filter(hash => !found.has(hash));
  status.textContent = refs.size ? (refs.size - missing.length) + '/' + refs.size +
    ' tham chiếu có trong danh mục.' + (missing.length ? ' Thiếu: ' + missing.join(', ') : '') :
    'Ghi chú chưa có tham chiếu kho ngoài.';
});
