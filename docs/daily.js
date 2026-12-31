import {sameRef} from './workspace.js';
import {dueCards,localDay,elapsed} from './study.js';
import {practiceQueue} from './courses.js';
export const RESUME_KEY='pkos_ux2_last_reader_v1';
export function lastReader(storage,items){try{const r=JSON.parse(storage.getItem(RESUME_KEY));return r&&items.find(i=>sameRef(r,i))||null;}catch{return null;}}
export function rememberReader(storage,item){storage.setItem(RESUME_KEY,JSON.stringify({id:item.id,dateAdded:item.dateAdded}));}
export function dailyActions({study,courses,research,items,last,now}){
 const out=[];if(study.active)out.push({kind:'session',label:'Tiếp tục phiên tập trung',detail:study.active.topic+' · '+Math.ceil((study.active.minutes*60-elapsed(study.active,now))/60)+' phút còn lại (theo đồng hồ)',view:'home'});
 const tasks=study.tasks.filter(t=>!t.done&&t.day<=localDay(now));if(tasks.length)out.push({kind:'task',label:'Việc cần làm',detail:tasks[0].text,view:'home'});
 const due=dueCards(study,items,now).length;if(due)out.push({kind:'review',label:'Ôn thẻ đến hạn',detail:due+' thẻ',view:'home'});
 const errors=practiceQueue(courses,'','errors').length;if(errors)out.push({kind:'practice',label:'Luyện lại bài chưa đạt',detail:errors+' bài',view:'practice'});
 if(last)out.push({kind:'reader',label:'Đọc tiếp tài liệu',detail:last.title,id:last.id});
 const papers=research.papers.filter(p=>p.status==='queued'||p.status==='reading');if(papers.length)out.push({kind:'research',label:'Tiếp tục đọc bài báo',detail:papers.length+' bài chờ đọc hoặc đang đọc',view:'research'});
 if(!out.length)out.push({kind:'capture',label:'Bắt đầu một buổi học',detail:'Chọn tài liệu hoặc lưu một nguồn mới.',view:'all'});return out;
}
