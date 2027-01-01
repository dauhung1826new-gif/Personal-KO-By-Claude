// Đọc cho dễ chịu: nối dòng ngắt theo trang thành đoạn văn, chỉnh cỡ chữ, nhớ chỗ đọc dở.
const HEADER=/^\[[^\]\n]* · (?:OCR|PDF text) — chưa xác minh\]$/;
const LIST=/^(?:[-–—•*+▪●]\s|\d{1,3}[.)]\s|[a-zA-ZđĐ][.)]\s)/u;
const END=/[.!?…:]["”’)\]]*$/;

export function tidyText(text){
  const rows=[];let gap=false;
  for(const raw of String(text??'').split('\n')){
    const line=raw.trim();
    if(!line||HEADER.test(line)){gap=rows.length>0;continue;}
    rows.push({line,gap});gap=false;
  }
  if(!rows.length)return '';
  // "Dòng đầy" là dòng chạm lề phải của trang: câu còn chạy tiếp xuống dưới.
  const lengths=rows.map(r=>r.line.length).sort((a,b)=>a-b),wide=lengths[Math.floor(lengths.length*.8)],full=s=>wide>=35&&s.length>=wide*.75;
  const out=[rows[0].line];
  for(let i=1;i<rows.length;i++){
    const {line,gap}=rows[i],before=rows[i-1].line,ended=END.test(before);
    const join=!LIST.test(line)&&(ended?!gap&&full(before):full(before)||/^\p{Ll}/u.test(line));
    if(join)out[out.length-1]+=' '+line;else out.push(line);
  }
  return out.join('\n\n');
}

// Ghép chữ nhiều trang: câu còn dở ở cuối trang này và chạy sang trang sau thì nối liền.
export function joinPages(texts){let out='';for(const raw of texts){const t=String(raw??'').trim();if(!t)continue;if(!out)out=t;else out+=(!END.test(out)&&/^\p{Ll}/u.test(t)?' ':'\n\n')+t;}return out;}
// Đổi chỗ một trang lên (-1) hoặc xuống (+1); không đổi mảng cũ.
export function movePage(list,from,step){const to=from+step,next=[...list];if(from<0||from>=next.length||to<0||to>=next.length)return next;[next[from],next[to]]=[next[to],next[from]];return next;}
export const pageName=(i,total,name)=>total>1?`Trang ${String(i+1).padStart(2,'0')} - ${name}`.slice(0,240):name;

export const SIZES=5,LEADINGS=3,KEEP=200;
export function cleanPref(v){const n=(x,max,d)=>Number.isInteger(x)&&x>=0&&x<max?x:d;return {size:n(v?.size,SIZES,1),leading:n(v?.leading,LEADINGS,1)};}
// Giữ chỗ đọc dở của tối đa KEEP bài gần nhất; đọc từ đầu hoặc đã đọc hết thì bỏ.
export function remember(list,key,at){const rest=(Array.isArray(list)?list:[]).filter(e=>Array.isArray(e)&&e[0]!==key);if(at>.02&&at<.98)rest.push([key,Math.round(at*1000)/1000]);return rest.slice(-KEEP);}

export function setupReading(){
  const $=id=>document.getElementById(id),body=$('readerContent'),note=$('readResume');
  const read=(k,d)=>{try{return JSON.parse(localStorage.getItem(k))??d;}catch{return d;}};
  const write=(k,v)=>{try{localStorage.setItem(k,JSON.stringify(v));}catch{}};
  let pref=cleanPref(read('stt_read_pref',null)),key='',timer=0;
  const paint=()=>{body.dataset.size=pref.size;body.dataset.leading=pref.leading;$('readSmaller').disabled=pref.size===0;$('readBigger').disabled=pref.size===SIZES-1;};
  const change=next=>{pref=cleanPref(next);paint();write('stt_read_pref',pref);};
  $('readSmaller').addEventListener('click',()=>change({...pref,size:pref.size-1}));
  $('readBigger').addEventListener('click',()=>change({...pref,size:pref.size+1}));
  $('readLeading').addEventListener('click',()=>change({...pref,leading:(pref.leading+1)%LEADINGS}));
  $('readTop').addEventListener('click',()=>{body.scrollTop=0;note.hidden=true;});
  const save=()=>{clearTimeout(timer);timer=0;const room=body.scrollHeight-body.clientHeight;if(key&&$('reader').open&&room>40)write('stt_read_pos',remember(read('stt_read_pos',[]),key,body.scrollTop/room));};
  body.addEventListener('scroll',()=>{if(!timer)timer=setTimeout(save,300);},{passive:true});
  paint();
  return {
    // Gọi sau khi bài đã hiện. jump=false khi đang mở từ kết quả tìm kiếm.
    open(id,jump=true){
      if(id===key)return;
      clearTimeout(timer);timer=0;key=id;note.hidden=true;
      const list=read('stt_read_pos',[]),found=Array.isArray(list)&&list.find(e=>e?.[0]===id);
      body.scrollTop=0;
      if(!jump||!found)return;
      requestAnimationFrame(()=>{if(key!==id)return;const room=body.scrollHeight-body.clientHeight;if(room>40){body.scrollTop=found[1]*room;note.hidden=false;}});
    },
    close(){key='';clearTimeout(timer);timer=0;},
  };
}
