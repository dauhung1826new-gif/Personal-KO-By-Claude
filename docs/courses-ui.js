import {uuid} from './study-lock.js';
import {COURSE_KEY,readCourses,createCourse,editCourse,createChapter,updateChapter,setSource,addExercise,recordAttempt,latestAttempts,practiceQueue,chapterStats,missingSources,restoreCoursesEmpty} from './courses.js';
import {planOCRImport,commitOCRImport,MAX_OCR_IMPORT_BYTES} from './course-import.js';
import {sameRef,searchItems} from './workspace.js';
const $=id=>document.getElementById(id),el=(tag,text='',cls='')=>{const n=document.createElement(tag);n.textContent=text;if(cls)n.className=cls;return n;};
const button=(text,fn)=>{const b=el('button',text);b.type='button';b.addEventListener('click',fn);return b;};
const confidence=['Chưa học','Chưa chắc','Hiểu cơ bản','Tự tin'];
function options(id,values,placeholder,label=x=>x.name){const s=$(id),old=s.value;s.replaceChildren();if(placeholder!==null){const o=el('option',placeholder);o.value='';s.append(o);}for(const x of values){const o=el('option',label(x));o.value=x.id;s.append(o);}if([...s.options].some(o=>o.value===old))s.value=old;}
export function setupCourses({link,getSnapshot,openReader,lock,notify,download,isReady,setView}){
 let state=null,courseId='',chapterId='',exerciseId='',submitted=null,saving=false,selectedReader=null,editCourseId='',editChapterId='',courseBase=null,chapterBase=null;
 const status=(t,err=false)=>{$('courseStatus').textContent=t;$('courseStatus').classList.toggle('error',err);};
 function read(){try{return state=readCourses(localStorage);}catch(e){state=null;status(e.message,true);return null;}}
 async function change(fn,report=status,origin,baseAttempt){if(!isReady()||saving){report('Kho chưa sẵn sàng hoặc đang lưu.',true);return false;}saving=true;try{await lock(()=>{const prev=readCourses(localStorage),next=fn(prev);link.writeCourses(prev,next,origin,baseAttempt);});render();window.dispatchEvent(new Event('pko-daily-change'));return true;}catch(e){report(e.message,true);return false;}finally{saving=false;}}
 function chooseCourse(id){courseId=id;chapterId='';editCourseId=editChapterId='';render();}
 function chooseChapter(id){chapterId=id;editChapterId='';render();}
 function renderCourses(){const list=$('courseList');list.replaceChildren();for(const c of state.courses){const row=el('div','','course-row');const ch=state.chapters.filter(h=>h.courseId===c.id),stats=ch.map(h=>chapterStats(state,h));const desc=el('div');desc.append(el('strong',c.name),el('small',`${ch.length} chương · ${stats.reduce((n,x)=>n+x.errors,0)} bài cần ôn${c.exam?' · thi '+c.exam:''}`));const b=button(c.id===courseId?'Đang mở':'Mở',()=>chooseCourse(c.id));b.disabled=c.id===courseId;row.append(desc,b);list.append(row);}if(!state.courses.length)list.append(el('p','Chưa có môn học. Tạo môn đầu tiên.','hint'));
 const c=state.courses.find(c=>c.id===courseId);$('courseDetail').hidden=!c;if(!c)return;$('courseTitle').textContent=c.name;$('courseGoalText').textContent=c.goal||'Chưa đặt mục tiêu.';
 if(editCourseId!==c.id||courseBase&&$('courseEditName').value===courseBase.name&&$('courseEditGoal').value===courseBase.goal&&$('courseEditExam').value===courseBase.exam){$('courseEditName').value=c.name;$('courseEditGoal').value=c.goal;$('courseEditExam').value=c.exam;editCourseId=c.id;courseBase=c;}
 const chapters=state.chapters.filter(h=>h.courseId===c.id);const out=$('chapterList');out.replaceChildren();for(const h of chapters){const v=chapterStats(state,h),row=el('div','','course-row'),d=el('div');d.append(el('strong',h.name),el('small',`${confidence[h.confidence]} · đã làm ${v.attempted}/${v.total} · đúng lần cuối ${v.correct} · cần ôn ${v.errors}`));const b=button(h.id===chapterId?'Đang mở':'Mở chương',()=>chooseChapter(h.id));b.disabled=h.id===chapterId;row.append(d,b);out.append(row);}if(!chapters.length)out.append(el('p','Thêm chương hoặc chủ đề.','hint'));
 const h=chapters.find(h=>h.id===chapterId);$('chapterDetail').hidden=!h;if(!h)return;$('chapterTitle').textContent=h.name;const v=chapterStats(state,h);$('chapterProgress').textContent=`Đã thử ${v.attempted}/${v.total} bài · đúng lần cuối ${v.correct} · cần ôn ${v.errors}. Đây là dữ liệu luyện tập, không phải điểm nắm vững toàn chương.`;
 if(editChapterId!==h.id||chapterBase&&$('chapterEditName').value===chapterBase.name&&$('chapterEditGoal').value===chapterBase.goal&&Number($('chapterConfidence').value)===chapterBase.confidence){$('chapterEditName').value=h.name;$('chapterEditGoal').value=h.goal;$('chapterConfidence').value=String(h.confidence);editChapterId=h.id;chapterBase=h;}
 const items=getSnapshot().items;const src=$('chapterSources');src.replaceChildren();for(const r of h.sources){const item=items.find(i=>sameRef(r,i)),row=el('div','','course-row');row.append(el('span',item?.title||'Nguồn không khớp: '+r.id));if(item)row.append(button('Đọc',()=>openReader(item.id)),button('Bỏ khỏi chương',()=>change(s=>setSource(s,h.id,item,false))));src.append(row);}renderSourceOptions();options('exerciseSource',h.sources.map(r=>items.find(i=>sameRef(r,i))).filter(Boolean),'Không gắn nguồn',x=>x.title);
 }
 function renderSourceOptions(){const h=state?.chapters.find(h=>h.id===chapterId);if(!h)return;options('chapterSource',searchItems(getSnapshot().items,$('chapterSourceSearch').value).filter(i=>!h.sources.some(r=>r.id===i.id)).slice(0,100),'Chọn tài liệu',x=>x.title);}
 function renderPractice(){if(!state)return;const ch=$('practiceChapter').value,mode=$('practiceMode').value;const list=practiceQueue(state,ch,mode);options('practiceExercise',list,'Chọn bài',x=>x.question.slice(0,100));if(exerciseId&&!list.some(e=>e.id===exerciseId)&&!submitted&&!$('practiceResponse').value.trim())exerciseId='';const e=state.exercises.find(x=>x.id===exerciseId);$('practiceExercise').value=list.some(x=>x.id===exerciseId)?exerciseId:'';$('practicePanel').hidden=!e;$('practiceEmpty').textContent=list.length?`${list.length} bài phù hợp`:'Không có bài phù hợp. Thêm bài ở Môn học.';
 if(e){$('practiceQuestion').textContent=e.question;$('practiceReference').textContent=submitted?e.answer:'';$('practiceGrade').hidden=!submitted;$('practiceResponse').readOnly=Boolean(submitted);$('practiceReveal').disabled=Boolean(submitted);$('practiceSource').hidden=!e.source||!getSnapshot().items.some(i=>sameRef(e.source,i));}
 const latest=latestAttempts(state),errors=state.exercises.filter(e=>latest.has(e.id)&&latest.get(e.id).rating!=='correct');$('errorList').replaceChildren();for(const e of errors){const a=latest.get(e.id),row=el('div','','study-note-row');row.append(el('strong',e.question),el('p',`Bài làm: ${a.response}`),el('p',`Cách sửa: ${a.correction}`),button('Luyện lại',()=>{$('practiceChapter').value='';$('practiceMode').value='all';selectExercise(e.id);render();}));$('errorList').append(row);}if(!errors.length)$('errorList').append(el('p','Không có bài sai/chưa đủ đang chờ luyện lại.','hint'));$('practiceHistory').replaceChildren(...state.attempts.slice(-20).reverse().map(a=>el('p',`${new Date(a.at).toLocaleString('vi-VN')} · ${a.rating==='correct'?'Đúng':a.rating==='partial'?'Chưa đủ':'Sai'} · ${state.exercises.find(e=>e.id===a.exerciseId).question.slice(0,120)}${a.correction?' · '+a.correction:''}`,'hint')));
 }
 function selectExercise(id){if((submitted||$('practiceResponse').value.trim())&&!confirm('Bỏ bài đang làm? Chưa ghi kết quả.')){renderPractice();return;}exerciseId=id;submitted=null;$('practiceResponse').value='';$('practiceCorrection').value='';$('practiceRating').value='';renderPractice();}
 function render(){if(!read())return;const items=getSnapshot().items;const stats=state.chapters.map(h=>chapterStats(state,h));$('courseHomeSummary').textContent=`${state.courses.length} môn · ${state.chapters.length} chương · ${stats.reduce((n,x)=>n+x.errors,0)} bài cần luyện lại`;$('courseOrphans').textContent=missingSources(state,items).length+' tham chiếu nguồn không khớp (giữ nguyên).';options('practiceChapter',state.chapters,'Mọi chương',h=>`${state.courses.find(c=>c.id===h.courseId).name} / ${h.name}`);options('readerChapter',state.chapters,'Chọn chương',h=>`${state.courses.find(c=>c.id===h.courseId).name} / ${h.name}`);renderCourses();renderPractice();}
 function reader(i){selectedReader=i;}
 $('courseAdd').addEventListener('click',async()=>{const id=uuid();if(await change(s=>createCourse(s,id,$('courseName').value,$('courseGoal').value,$('courseExam').value))){for(const k of ['courseName','courseGoal','courseExam'])$(k).value='';chooseCourse(id);status('Đã tạo môn học.');}});
 $('courseEditSave').addEventListener('click',async()=>{if(await change(s=>editCourse(s,courseId,$('courseEditName').value,$('courseEditGoal').value,$('courseEditExam').value),status,courseBase)){editCourseId='';render();status('Đã lưu môn học.');}});
 $('chapterAdd').addEventListener('click',async()=>{const id=uuid();if(await change(s=>createChapter(s,id,courseId,$('chapterName').value,$('chapterGoal').value))){$('chapterName').value=$('chapterGoal').value='';chooseChapter(id);}});
 $('chapterEditSave').addEventListener('click',async()=>{if(await change(s=>updateChapter({...s,chapters:s.chapters.map(h=>h.id===chapterId?chapterBase:h)},chapterId,$('chapterEditName').value,$('chapterEditGoal').value,Number($('chapterConfidence').value)),status,chapterBase)){editChapterId='';render();status('Đã lưu chương.');}});
 $('chapterSourceSearch').addEventListener('input',renderSourceOptions);$('chapterAttach').addEventListener('click',()=>{const i=getSnapshot().items.find(i=>i.id===$('chapterSource').value);if(i)void change(s=>setSource(s,chapterId,i));else status('Chọn tài liệu.',true);});
 $('readerAttachChapter').addEventListener('click',async()=>{const item=selectedReader,h=$('readerChapter').value;const report=(t,e)=>notify(t,e,'readerStatus');if(!item||!h)return report('Chọn chương.',true);if(await change(s=>setSource(s,h,item),report))report('Đã gắn tài liệu vào chương.');});
 $('exerciseAdd').addEventListener('click',async()=>{const source=getSnapshot().items.find(i=>i.id===$('exerciseSource').value)||null;if(await change(s=>addExercise(s,uuid(),chapterId,$('exerciseQuestion').value,$('exerciseAnswer').value,source))){$('exerciseQuestion').value=$('exerciseAnswer').value='';status('Đã thêm bài luyện.');}});
 $('chapterPractice').addEventListener('click',()=>{if((submitted||$('practiceResponse').value.trim())&&!confirm('Bỏ bài đang làm?'))return;submitted=null;exerciseId='';$('practiceResponse').value='';$('practiceCorrection').value='';$('practiceRating').value='';$('practiceChapter').value=chapterId;$('practiceMode').value='all';setView('practice');});
 for(const id of ['practiceChapter','practiceMode'])$(id).addEventListener('change',()=>{if(submitted||$('practiceResponse').value.trim()){ $('practiceStatus').textContent='Bài đang làm vẫn được giữ; lưu hoặc bỏ qua trước khi chọn bài khác.';renderPractice();}else selectExercise('');});
 $('practiceExercise').addEventListener('change',()=>{const id=$('practiceExercise').value;selectExercise(id);});$('practiceSource').addEventListener('click',()=>{const e=state?.exercises.find(x=>x.id===exerciseId);if(e?.source&&getSnapshot().items.some(i=>sameRef(e.source,i)))openReader(e.source.id);});
 $('practiceReveal').addEventListener('click',()=>{if(!exerciseId||submitted)return;const response=$('practiceResponse').value.trim();if(!response){$('practiceStatus').textContent='Nhập bài làm (hoặc ghi chưa biết) trước khi xem đáp án.';return;}submitted={id:uuid(),exerciseId,response,baseAttempt:latestAttempts(state).get(exerciseId)?.id??null};$('practiceStatus').textContent='So sánh với đáp án do bạn nhập, rồi tự đánh giá.';renderPractice();});
 $('practiceSubmit').addEventListener('click',async()=>{const p=submitted;if(!p)return;const rating=$('practiceRating').value,correction=$('practiceCorrection').value;const report=(t,e)=>{$('practiceStatus').textContent=t;};if(await change(s=>recordAttempt(s,p.id,p.exerciseId,p.response,rating,correction,Date.now()),report,undefined,p.baseAttempt)){submitted=null;exerciseId='';$('practiceResponse').value=$('practiceCorrection').value=$('practiceRating').value='';$('practiceStatus').textContent='Đã ghi kết quả. Chọn bài tiếp theo.';render();}});
 $('practiceSkip').addEventListener('click',()=>selectExercise(''));
 // A separate preview/commit path: restore remains unchanged.
 let pendingOCR=null,ocrEpoch=0,ocrBusy=false;
 const importStatus=(t,err=false)=>{$('ocrImportStatus').textContent=t;$('ocrImportStatus').classList.toggle('error',err);};
 const importControls=()=>{$('ocrImportFile').disabled=ocrBusy;$('ocrImportConfirm').disabled=ocrBusy||!pendingOCR;$('ocrImportApply').disabled=ocrBusy||!pendingOCR||!$('ocrImportConfirm').checked;};
 function resetImport(){pendingOCR=null;$('ocrImportConfirm').checked=false;$('ocrImportDetails').replaceChildren();importControls();}
 $('ocrImportConfirm').addEventListener('change',importControls);
 $('ocrImportFile').addEventListener('change',async()=>{
  const epoch=++ocrEpoch,f=$('ocrImportFile').files[0];resetImport();importStatus('');
  if(!f)return;
  try{
   if(!isReady())throw Error('Kho chưa sẵn sàng.');
   if(link.linked())throw Error('Kho đã ghép máy. Chỉ nhập kho thử chưa ghép.');
   if(f.size>MAX_OCR_IMPORT_BYTES)throw Error('Tệp vượt 8 MiB.');
   const raw=await f.text();if(epoch!==ocrEpoch)return;
   const current=readCourses(localStorage),plan=planOCRImport(current,raw),info=plan.summary;
   $('ocrImportDetails').append(el('strong',info.course),el('p',info.exerciseCount+' bài luyện · '+(plan.status==='READY'?'Thêm 1 môn, 1 chương.':'Đã có đủ nội dung.')),el('small','Revision: '+info.revision));
   const list=el('ul');for(const q of info.examples)list.append(el('li',q.slice(0,350)+(q.length>350?'…':'')));$('ocrImportDetails').append(list);
   if(plan.status==='ALREADY_IMPORTED'){importStatus('Đã nhập trước đó. Không tạo trùng hoặc đổi tiến độ.');return;}
   pendingOCR={raw,snapshot:JSON.stringify(current),info};importStatus('Đã kiểm tra cấu trúc. Chưa ghi dữ liệu.');importControls();
  }catch(e){if(epoch===ocrEpoch){resetImport();importStatus(e.message,true);}}
 });
 $('ocrImportApply').addEventListener('click',async()=>{
  if(!pendingOCR||ocrBusy||!$('ocrImportConfirm').checked)return;
  const p=pendingOCR;ocrBusy=true;importControls();
  try{
   const success=await change(s=>{
    const plan=commitOCRImport(s,p.raw,p.snapshot,link.linked());
    if(plan.status!=='READY')throw Error('Đã có học liệu. Hãy xem trước lại.');
    return plan.next;
   },importStatus);
   if(success){chooseCourse(p.info.courseId);chooseChapter(p.info.chapterId);resetImport();$('ocrImportFile').value='';importStatus('Đã nhập '+p.info.exerciseCount+' bài. Giữ nguyên bài cũ và lịch sử.');}
   else{resetImport();$('ocrImportFile').value='';}
  }finally{ocrBusy=false;importControls();}
 });
 $('courseExport').addEventListener('click',()=>{try{const s=readCourses(localStorage);download(new Blob([JSON.stringify(s,null,2)],{type:'application/json'}),'PKO-COURSES-v1.json');notify('Đã xuất dữ liệu môn học.');}catch(e){notify(e.message,true);}});
 $('courseRestore').addEventListener('change',async()=>{const input=$('courseRestore'),f=input.files[0];try{if(!f)return;if(link.linked())throw Error('Chỉ phục hồi kho môn học trống chưa ghép máy.');if(f.size>32*1048576)throw Error('Backup quá lớn.');const raw=await f.text();if(await change(s=>{if(link.linked())throw Error('Chỉ phục hồi kho chưa ghép máy.');return restoreCoursesEmpty(s,raw,getSnapshot().items);},(t,e)=>notify(t,e)))notify('Đã phục hồi môn học.');}catch(e){notify(e.message,true);}finally{input.value='';}});
 function openSearchTarget(target){
  if(saving||!isReady()||!read())return false;
  if(target.kind==='exercise'){
   if(!state.exercises.some(e=>e.id===target.id))return status('Bài luyện không còn tồn tại.',true),false;
   if(exerciseId!==target.id){
    if((submitted||$('practiceResponse').value.trim())&&!confirm('Bỏ bài đang làm? Chưa ghi kết quả.'))return false;
    submitted=null;$('practiceResponse').value='';$('practiceCorrection').value='';$('practiceRating').value='';
   }
   $('practiceChapter').value='';$('practiceMode').value='all';
   if(exerciseId!==target.id)selectExercise(target.id);else renderPractice();
   return true;
  }
  const h=target.chapterId?state.chapters.find(h=>h.id===target.chapterId&&h.courseId===target.courseId):null;
  if(!state.courses.some(c=>c.id===target.courseId)||(target.chapterId&&!h))return status('Môn/chương không còn tồn tại.',true),false;
  const switching=courseId!==target.courseId||Boolean(h&&chapterId!==h.id);
  if(switching){
   const courseDirty=courseBase&&editCourseId===courseId&&($('courseEditName').value!==courseBase.name||$('courseEditGoal').value!==courseBase.goal||$('courseEditExam').value!==courseBase.exam);
   const chapterDirty=chapterBase&&editChapterId===chapterId&&($('chapterEditName').value!==chapterBase.name||$('chapterEditGoal').value!==chapterBase.goal||Number($('chapterConfidence').value)!==chapterBase.confidence);
   if((courseDirty||chapterDirty||$('exerciseQuestion').value.trim()||$('exerciseAnswer').value.trim())&&!confirm('Bỏ bản nháp môn/chương/bài luyện chưa lưu?'))return false;
   $('exerciseQuestion').value=$('exerciseAnswer').value='';
   if(courseId!==target.courseId)chooseCourse(target.courseId);
   if(h&&chapterId!==h.id)chooseChapter(h.id);
  }
  return true;
 }
 window.addEventListener('storage',e=>{if(e.key===COURSE_KEY)render();});return {render,reader,openSearchTarget};}
