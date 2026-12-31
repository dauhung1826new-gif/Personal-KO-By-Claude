from web import *
import subprocess,json,re,shutil,tempfile,pathlib
root=pathlib.Path(__file__).resolve().parents[2]
temp=tempfile.TemporaryDirectory()
base=pathlib.Path(temp.name)/'pkotest'
shutil.copytree(root,base,ignore=shutil.ignore_patterns('PHIEN-MON-HOC.json'))
def boot():
 global server,pin,url,lan
 server=subprocess.Popen(['node','server.mjs'],cwd=base,stdin=subprocess.PIPE,stdout=subprocess.PIPE,text=True)
 
 url='http://127.0.0.1:18821/'
 for line in server.stdout:
  if 'Ma ghep' in line:pin=re.search('[0-9]{8}',line)[0]
  if 'iPhone tren' in line:lan=line.split()[-1];break
  if 'Chi mo tren' in line:lan=url;break
 print('started',lan!=url)
def wait(v,expr,t=12):
 end=time.monotonic()+t
 while time.monotonic()<end:
  if v.js('Boolean('+expr+')')=='true':return
  spin(.1)
 raise Exception(expr+' '+v.js('document.body.innerText.slice(0,1200)')+' '+v.js('document.getElementById("readerStatus").textContent'))
def has(v,k,s):wait(v,'document.getElementById("'+k+'").textContent.includes('+json.dumps(s)+')')
def click(v,k):
 wait(v,'!document.getElementById("'+k+'").disabled')
 v.js('document.getElementById("'+k+'").click();true')
def setval(v,k,s):v.js('document.getElementById("'+k+'").value='+json.dumps(s))
def join(v,role):
 has(v,'status','Kho thử nghiệm sẵn sàng')
 wait(v,'!document.getElementById("slJoin").hidden')
 setval(v,'slRole',role);setval(v,'slPin',pin)
 v.js("document.querySelector('#slJoin button').click();true")
 wait(v,'document.getElementById("slJoin").hidden')
def note(v,text):
 setval(v,'studyReaderNote',text);click(v,'studySaveNote')
 has(v,'readerStatus','Đã lưu ghi chú')
 click(v,'closeReader')
def end():
 if server.poll() is None:server.terminate();server.wait()
def run():
 boot()
 a=View(url,1100);b=View(lan,375);spin(2)
 for v in [a,b]:print(v.js('[document.title,innerWidth,isSecureContext,!!navigator.locks,document.getElementById("status").textContent].join(" / ")'))
 join(a,'laptop');join(b,'phone')
 for v in [a,b]:
  has(v,'slInfo','Đã ghép hai máy');click(v,'slSample');wait(v,'document.getElementById("reader").open')
 print('paired, article open')
 click(b,'closeReader');click(b,'slPause');click(b,'slSample');wait(b,'document.getElementById("reader").open')
 note(b,'Ghi chú điện thoại');has(b,'slState','Chờ gửi')
 b.js('location.reload();true');spin(1);has(b,'slState','Chờ gửi');has(b,'studyNoteList','điện thoại')
 note(a,'Ghi chú laptop')
 setval(a,'studyTaskInput','Việc A');click(a,'studyAddTask');has(a,'studyTasks','Việc A')
 setval(b,'studyTaskInput','Việc B');click(b,'studyAddTask');has(b,'studyTasks','Việc B')
 has(a,'slState','Đã đồng bộ')
 click(b,'slPause')
 for v in [a,b]:
  has(v,'slState','Xung đột');has(v,'slConflicts','Ghi chú điện thoại');has(v,'slConflicts','Ghi chú laptop')
  has(v,'studyTasks','Việc A');has(v,'studyTasks','Việc B')
 print('PASS pending across reload, both tasks and conflict')
 # Hold the poll in flight when the user chooses. The decision must survive
 # the response from that older poll and a missing acknowledgement.
 b.js("""window.normalFetch=window.fetch;window.droppedDecision=false;
 window.fetch=async(...args)=>{
  const res=await normalFetch(...args);
  if(args[0]==='/study/state'&&!window.holdPoll){
   await new Promise(resolve=>window.holdPoll=resolve);
  }else if(args[0]==='/study/write'&&!window.droppedDecision){
   window.droppedDecision=true;throw new TypeError('decision response lost');
  }
  return res;
 };true""")
 wait(b,'window.holdPoll')
 b.js("window.confirm=()=>true;document.querySelectorAll('#slConflicts button')[1].click();true")
 has(b,'slConflicts','Đã chọn · Chờ gửi')
 b.js('window.holdPoll();true')
 wait(b,'window.droppedDecision');has(b,'slState','Đã đồng bộ')
 b.js("window.fetch=window.normalFetch;true")
 for v in [a,b]:has(v,'studyNoteList','điện thoại');has(v,'slConflicts','Xem lại cả hai')
 print('PASS choice during active poll, lost decision acknowledgement and retry')
 end();spin(.4)
 setval(a,'studyTaskInput','Mất mạng');click(a,'studyAddTask');has(a,'slState','Chờ gửi')
 boot();join(a,'laptop');join(b,'phone')
 for v in [a,b]:
  has(v,'studyTasks','Mất mạng');has(v,'slConflicts','Ghi chú laptop')
  has(v,'studyNoteList','điện thoại')
  print('width',v.js('[innerWidth,document.documentElement.scrollWidth].join("/")'))
  assert v.js("document.querySelectorAll('.sl-task').length")=='3'
 print('PASS server offline and restart, 3 unique tasks')
 setval(a,'studyTopic','Hóa lý');click(a,'studyStart');wait(a,'!document.getElementById("studyFinish").disabled')
 b.js("document.querySelector('#studyTasks input').click();true")
 has(a,'studyTaskStat','1/3');has(a,'studySessionStatus','Hóa lý');click(a,'studyFinish');has(a,'studyHistory','Hóa lý')
 click(a,'slSample');wait(a,'document.getElementById("reader").open')
 setval(a,'studyQuestion','Câu hỏi');setval(a,'studyAnswer','Trả lời');click(a,'studyAddCard');has(a,'readerStatus','Đã tạo thẻ')
 click(a,'closeReader');has(a,'studyReview','Câu hỏi')
 a.js("document.querySelector('#studyReview button').click();true")
 has(a,'studyReview','Trả lời');a.js("document.querySelector('#studyReview .study-actions button:last-child').click();true")
 has(a,'studyStatus','Đã lên lịch');has(b,'studyDueStat','0')
 print('PASS timer + remote change, cards and review')
 def add(v,title):
  click(v,'slMakeCard');wait(v,'document.getElementById("reader").open')
  setval(v,'studyQuestion',title);setval(v,'studyAnswer','Đáp án '+title)
  click(v,'studyAddCard');wait(v,'document.getElementById("studyQuestion").value===""')
  click(v,'closeReader');has(v,'studyReview',title)
 def grade(v,title,index):
  has(v,'studyReview',title)
  v.js("document.querySelector('#studyReview button').click();true")
  has(v,'studyReview','Đáp án '+title)
  v.js("document.querySelectorAll('#studyReview .study-actions button')["+str(index)+"].click();true")
  has(v,'reviewFeedback','Đã chấm')
 def cards(v):
  return json.loads(v.js("localStorage.getItem('pkos_study_workspace_v1')"))['cards']
 def settled(v,n):
  wait(v,"JSON.parse(localStorage.getItem('pkos_study_workspace_v1')).cards.length==="+str(n))
  has(v,'slState','Đã đồng bộ')
 for v in (a,b):
  settled(v,1);has(v,'cardList','Mức 1/5')
 assert cards(a)==cards(b)
 # Create on laptop. Lose phone acknowledgement of its first rating.
 add(a,'Bậc một');has(b,'studyReview','Bậc một')
 b.js("""window.lostReview=false;window.savedFetch=window.fetch;window.fetch=async(...args)=>{
 const res=await savedFetch(...args);
 if(args[0]==='/study/write'&&res.ok&&!window.lostReview){window.lostReview=true;throw new TypeError('no response')}
 return res};true""")
 grade(b,'Bậc một',2);wait(b,'window.lostReview');has(b,'slState','Chờ gửi')
 for v in (a,b):
  settled(v,2);has(v,'studyDueStat','0')
 assert cards(a)==cards(b) and cards(a)[1]['level']==1
 print('PASS phone grades laptop card, dropped HTTP response retried once in effect')
 # Offline coalescing of a new card and its grade, then reload.
 click(b,'slPause');add(b,'Thẻ ngoại tuyến');grade(b,'Thẻ ngoại tuyến',0)
 has(b,'slState','Chờ gửi');pending=cards(b)[2]
 b.js('location.reload();true');spin(1);has(b,'slState','Chờ gửi')
 assert cards(b)[2]==pending and len(cards(a))==2
 click(b,'slPause')
 for v in (a,b):settled(v,3)
 assert cards(a)==cards(b) and cards(a)[2]==pending
 print('PASS offline create and grade, reload queue, same ID and next review time')
 add(a,'Thẻ tranh chấp');has(b,'studyReview','Thẻ tranh chấp')
 click(b,'slPause');grade(b,'Thẻ tranh chấp',0);has(b,'slState','Chờ gửi')
 phone=cards(b)[3];grade(a,'Thẻ tranh chấp',2);has(a,'slState','Đã đồng bộ')
 laptop=cards(a)[3];assert phone['level']==0 and laptop['level']==1
 click(b,'slPause')
 for v in (a,b):
  has(v,'slState','Xung đột');has(v,'slConflicts','Thẻ tranh chấp')
  has(v,'slConflicts','Chưa nhớ · Mức 0/5');has(v,'slConflicts','Nhớ · Mức 1/5')
  assert v.js('document.documentElement.scrollWidth<=innerWidth')=='true'
 a.js("window.confirm=()=>true;document.querySelectorAll('#slConflicts section button')[1].click();true")
 for v in (a,b):
  settled(v,4);has(v,'slConflicts','Xem lại cả hai bản')
  assert cards(v)[3]==phone
 end();spin(.4);boot();join(a,'laptop');join(b,'phone')
 for v in (a,b):
  settled(v,4);has(v,'slConflicts','Chưa nhớ · Mức 0/5');has(v,'slConflicts','Nhớ · Mức 1/5')
  assert cards(v)[3]==phone
 print('PASS both schedules, conflict and phone choice survive restart; widths 375/1100')
 # Both readers open the same note. Preserve the editor's original baseline
 # while a remote update arrives, then save and explicitly resolve.
 for v in (a,b):
  click(v,'slSample');wait(v,'document.getElementById("reader").open')
 setval(b,'studyReaderNote','Bản nháp B')
 note(a,'Bản mới A');has(b,'studyNoteList','Bản mới A')
 assert b.js("document.getElementById('studyReaderNote').value")=='Bản nháp B'
 note(b,'Bản nháp B')
 for v in (a,b):has(v,'slState','Xung đột');has(v,'slConflicts','Bản nháp B')
 a.js("window.confirm=()=>true;document.querySelector('#slConflicts section button').click();true")
 for v in (a,b):has(v,'slState','Đã đồng bộ');has(v,'studyNoteList','Bản mới A')
 print('PASS simultaneous open editors, preserved draft and choice A')
 # Suppress only one response after the server has actually sent it.
 a.js("""window.lost=false;window.savedFetch=window.fetch;window.fetch=async(...args)=>{
 const res=await savedFetch(...args);
 if(args[0]==='/study/write'&&!window.lost){window.lost=true;throw new TypeError('no response')}
 return res};true""")
 setval(a,'studyTaskInput','Gửi lại một lần');click(a,'studyAddTask')
 wait(a,'window.lost');has(a,'slState','Chờ gửi');has(a,'slState','Đã đồng bộ')
 has(b,'studyTasks','Gửi lại một lần')
 for v in (a,b):assert v.js("document.querySelectorAll('.sl-task').length")=='4'
 print('PASS lost reply after commit, exactly 4 total tasks')
 a.js("document.querySelector('.nav [data-view=courses]').click();true")
 setval(a,'courseName','Môn hóa thử');click(a,'courseAdd');has(a,'courseTitle','Môn hóa thử')
 setval(a,'chapterName','Động học');click(a,'chapterAdd');has(a,'chapterTitle','Động học')
 setval(a,'exerciseQuestion','Câu hỏi thử');setval(a,'exerciseAnswer','Đáp án thử');click(a,'exerciseAdd')
 wait(a,"document.body.textContent.includes('Đã thêm bài luyện')")
 click(a,'chapterPractice');a.js("var sel=document.querySelector('#practiceExercise');sel.selectedIndex=sel.options.length-1;sel.dispatchEvent(new Event('change'));true")
 setval(a,'practiceResponse','chưa biết');click(a,'practiceReveal');setval(a,'practiceRating','wrong')
 setval(a,'practiceCorrection','Kiểm tra lại đơn vị');click(a,'practiceSubmit');has(a,'errorList','Kiểm tra lại đơn vị')
 a.js("document.querySelector('.nav [data-view=research]').click();true")
 setval(a,'rsProjectName','Nghiên cứu mẫu');click(a,'rsProjectAdd');has(a,'rsProjectTitle','Nghiên cứu mẫu')
 setval(a,'rsPaperTitle','Bài báo mẫu');click(a,'rsPaperSave');has(a,'rsPapers','Bài báo mẫu')
 setval(a,'rsLogKind','question');setval(a,'rsLogTitle','Câu hỏi mẫu');setval(a,'rsLogBody','Bằng chứng?');click(a,'rsLogAdd');has(a,'rsLogs','Câu hỏi mẫu')
 a.js('location.reload();true');spin(1.1);has(a,'status','Kho thử nghiệm sẵn sàng')
 a.js("document.querySelector('.nav [data-view=practice]').click();true");has(a,'errorList','Kiểm tra lại đơn vị')
 a.js("document.querySelector('.nav [data-view=research]').click();document.querySelector('#rsProjects button').click();true");has(a,'rsLogs','Câu hỏi mẫu')
 print('PASS course, chapter, exercise, error log, research and reload')
 # Backup via original UI and restore in a fresh third context.
 a.js("""window.blobs=[];const original=URL.createObjectURL;
 URL.createObjectURL=function(blob){window.blobs.push(blob);return original.call(URL,blob)};
 document.querySelector('.nav [data-view=settings]').click();true""")
 click(a,'bundleExport')
 wait(a,"window.blobs.length>0")
 a.js("window.blobs[0].text().then(s=>window.bundle=JSON.parse(s));true")
 wait(a,'window.bundle?.entries?.length===6')
 entries=json.loads(a.js("JSON.stringify(window.bundle.entries)"))
 parts={v['type']:v['raw'] for v in entries}
 assert json.loads(parts['study'])==json.loads(a.js("localStorage.getItem('pkos_study_workspace_v1')"))
 assert 'pko.sync2.study.link' not in parts['study']
 assert json.loads(parts['study'])['cards'][0]['level']==1
 assert len(json.loads(parts['study'])['sessions'])==1
 c=View(url,780);has(c,'status','Kho thử nghiệm sẵn sàng')
 c.js("""window.confirm=()=>true;document.querySelector('.nav [data-view=settings]').click();
 window.restoreTest=(id,raw)=>{const box=new DataTransfer();box.items.add(new File([raw],'sample.json',{type:'application/json'}));const f=document.getElementById(id);f.files=box.files;f.dispatchEvent(new Event('change'))};true""")
 c.js("window.restoreTest('knowledgeRestore',"+json.dumps(parts['knowledge'])+");true")
 has(c,'status','Đã phục hồi JSON')
 c.js("window.restoreTest('studyRestore',"+json.dumps(parts['study'])+");true")
 has(c,'status','Đã phục hồi dữ liệu học')
 assert json.loads(c.js("localStorage.getItem('pkos_study_workspace_v1')"))==json.loads(parts['study'])
 print('PASS 6-group export and exact study restore in fresh profile')
 # Fresh device without the source: preserved and hidden from the due queue.
 add(b,'Chưa có nguồn');has(b,'slState','Đã đồng bộ')
 d=View(url,375);join(d,'laptop');has(d,'studyReview','5 thẻ chưa có nguồn')
 assert len(cards(d))==5 and d.js("document.getElementById('studyDueStat').textContent")=='0'
 d.js("document.querySelector('#studyReview button').click();true")
 wait(d,'document.getElementById("reader").open');click(d,'closeReader')
 click(d,'slReview');has(d,'studyReview','Chưa có nguồn')
 assert cards(d)==cards(b)
 print('PASS fresh device reattaches sample source, no silent loss of cards')

try:run()
finally:end()
