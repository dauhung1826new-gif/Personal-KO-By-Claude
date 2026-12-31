import {simulateSync,REVISION_LIMIT} from './sync-revisions.js';
const $=id=>document.getElementById(id);
const line=(value)=>{const p=document.createElement('p');p.textContent=value;return p;};
const reasons={DELETION_REQUIRES_POLICY:'Có mục bị xóa; cần chính sách xóa riêng',METADATA_CHANGED:'Metadata đã đổi; chưa hỗ trợ hợp nhất',CONCURRENT_ID_COLLISION:'Hai mục mới trùng ID nhưng khác nội dung',CONCURRENT_EDIT:'Hai phía sửa cùng bản ghi',OUTPUT_INVALID:'Bản ứng viên không đạt kiểm tra tham chiếu/cấu trúc'};
export function setupRevisionSync(){let busy=false,result=null;const inputIds=['revBase','revLaptop','revPhone'];const out=$('revReport');
 function controls(){for(const id of inputIds)$(id).disabled=busy;$('revRun').disabled=busy;$('revExport').disabled=busy||!result?.candidate;}
 for(const id of inputIds)$(id).addEventListener('change',()=>{result=null;out.replaceChildren();controls();});
 $('revRun').addEventListener('click',async()=>{if(busy)return;busy=true;result=null;controls();out.replaceChildren(line('Đang kiểm tra ba gói trong bộ nhớ…'));try{
  const files=inputIds.map(id=>$(id).files[0]);if(files.some(f=>!f||f.size>REVISION_LIMIT))throw Error('Chọn đủ ba gói JSON, tối đa 16 MiB mỗi gói.');
  if(!confirm('Ba gói phải xuất phát từ cùng bản chung do bạn chọn. Đây là mô phỏng, không xác minh lịch sử thực tế. Tiếp tục?')){out.replaceChildren(line('Đã hủy.'));return;}
  result=await simulateSync(...await Promise.all(files.map(f=>f.text())));const r=result;out.replaceChildren(line('Máy chủ giả lập trong RAM · revision cuối: '+r.finalRevision),line(r.staleRejected?'Đã từ chối yêu cầu ghi dựa trên revision cũ.':'Chưa thực hiện phép thử ghi cũ.'));
  if(r.remoteBlocked)out.append(line('Bản điện thoại bị chặn: '+r.remoteBlocked));
  const totals=r.plan.groups.reduce((s,g)=>{for(const k of ['unchanged','local','remote','both','blocked'])s[k]+=g[k];return s;},{unchanged:0,local:0,remote:0,both:0,blocked:0});out.append(line(`Không đổi: ${totals.unchanged} · Laptop: ${totals.local} · Điện thoại: ${totals.remote} · Cùng thay đổi: ${totals.both} · Chặn: ${totals.blocked}`));
  for(const g of r.plan.groups)if(g.local||g.remote||g.both||g.blocked)out.append(line(`${g.type}/${g.table}: laptop ${g.local}, điện thoại ${g.remote}, cả hai ${g.both}, chặn ${g.blocked}`));
  for(const i of r.plan.issues.slice(0,50))out.append(line(`${i.type}/${i.table} · ${i.id}: ${reasons[i.reason]??i.reason}${i.detail?' · '+i.detail:''}`));if(r.plan.issues.length>50)out.append(line('Chỉ hiển thị 50 vấn đề đầu.'));
  out.append(line(r.candidate?'Có thể xuất bản ứng viên đã đối chiếu. Chưa ghi vào kho.':'Không xuất bản ứng viên. Không có thay đổi kho đang dùng.'));
 }catch(e){result=null;out.replaceChildren(line(e.message||'Không xử lý được.'));}finally{busy=false;controls();}});
 $('revExport').addEventListener('click',()=>{if(busy||!result?.candidate)return;const u=URL.createObjectURL(new Blob([result.candidate],{type:'application/json'})),a=document.createElement('a');a.href=u;a.download='PKO-RECONCILED-CANDIDATE-v1.json';a.click();setTimeout(()=>URL.revokeObjectURL(u),60000);});controls();
}
