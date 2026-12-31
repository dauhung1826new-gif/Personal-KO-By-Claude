const hashPattern = /^[a-f0-9]{64}$/;
export const fold = text => text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/đ/g, 'd');

export async function readCatalog(file) {
  if (file.size > 20 * 1048576) throw Error('Danh mục vượt 20 MiB.');
  let data;
  try { data = JSON.parse(await file.text()); }
  catch { throw Error('Không đọc được JSON danh mục.'); }
  if (data?.format !== 'PKO-EXTERNAL-CATALOG' || data.version !== 1 ||
      !Array.isArray(data.entries) || data.entries.length > 50000 || !Array.isArray(data.issues)) {
    throw Error('Danh mục không hợp lệ.');
  }
  const ids = new Set();
  for (const row of data.entries) {
    if (!row || row.version !== 1 || typeof row.id !== 'string' || !hashPattern.test(row.id) ||
        typeof row.hash !== 'string' || !hashPattern.test(row.hash) || ids.has(row.id) ||
        typeof row.name !== 'string' || !row.name || row.name.length > 255 ||
        /[\\/\u0000-\u001f\u007f]/.test(row.name) || !Number.isSafeInteger(row.size) || row.size < 1) {
      throw Error('Bản ghi danh mục không hợp lệ.');
    }
    ids.add(row.id);
  }
  return data;
}
export const reference = row => 'PKO-ARCHIVE SHA256:' + row.hash + ' | ' + row.name;
export function noteHashes(text) {
  return new Set(Array.from(text.matchAll(/^PKO-ARCHIVE SHA256:([a-f0-9]{64})(?= \| |\s*$)/gm), match => match[1]));
}
