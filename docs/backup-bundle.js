import {inspectBackup,inspectSet} from './backup-check.js';
export const BUNDLE_LIMIT=180*1048576;
export const TYPES=['knowledge','attachments','workspace','study','courses','research'];
export const NAMES={knowledge:'01-knowledge.json',attachments:'02-attachments.json',workspace:'03-workspace.json',study:'04-study.json',courses:'05-courses.json',research:'06-research.json'};
const encoder=new TextEncoder();
export async function hashText(text){return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',encoder.encode(text))),b=>b.toString(16).padStart(2,'0')).join('');}
export async function buildBundle(parts,now=Date.now()){
 const entries=[];for(const type of TYPES){const raw=JSON.stringify(parts[type]);if(typeof raw!=='string')throw Error('Thiếu dữ liệu '+type);const r=await inspectBackup(raw);if(r.type!==type)throw Error('Loại backup không khớp: '+type);entries.push({type,sha256:await hashText(raw),raw});}
 const raw=JSON.stringify({format:'PKO-DAILY-BUNDLE',version:1,createdAt:now,entries});if(new Blob([raw]).size>BUNDLE_LIMIT)throw Error('Bộ sao lưu vượt 180 MiB. Xuất riêng từng loại.');return raw;
}
export async function readBundle(raw){if(typeof raw!=='string'||new Blob([raw]).size>BUNDLE_LIMIT)throw Error('Bộ sao lưu vượt giới hạn.');const data=JSON.parse(raw);if(data?.format!=='PKO-DAILY-BUNDLE'||data.version!==1||!Number.isSafeInteger(data.createdAt)||data.createdAt<0||!Array.isArray(data.entries)||data.entries.length!==TYPES.length)throw Error('Không phải bộ sao lưu PKO hợp lệ.');const seen=new Set(),valid=[];for(const entry of data.entries){if(!entry||!TYPES.includes(entry.type)||seen.has(entry.type)||typeof entry.raw!=='string'||await hashText(entry.raw)!==entry.sha256)throw Error('Loại tệp trùng hoặc checksum không khớp.');seen.add(entry.type);const v=await inspectBackup(entry.raw);if(v.type!==entry.type)throw Error('Loại backup bên trong không khớp.');valid.push(v);}const report=await inspectSet(valid);return {entries:data.entries,missing:report.missing,active:!!valid.find(v=>v.type==='study').data.active};}
