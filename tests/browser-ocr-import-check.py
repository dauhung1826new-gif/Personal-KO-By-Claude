"""Fresh browser profiles only; no user data, no internet."""
from pathlib import Path
import subprocess,time,urllib.request,json,copy,os
from playwright.sync_api import sync_playwright,expect
root=Path(__file__).resolve().parents[1]
base='http://127.0.0.1:18821/'
sample=root/'samples-ocr-2.1/PKO-COURSES-v1.json'
d=json.loads(sample.read_text())
key='pkos_courses_v1'
old={'format':'PKO-COURSES','version':1,'courses':[{'id':'old-c','name':'Hóa lý mẫu','goal':'','exam':''}],'chapters':[{'id':'old-h','courseId':'old-c','name':'Động học','goal':'','confidence':2,'sources':[]}],'exercises':[{'id':'old-e','chapterId':'old-h','question':'Ký hiệu tốc độ?','answer':'k','source':None}],'attempts':[{'id':'old-a','exerciseId':'old-e','response':'x','rating':'wrong','correction':'k','at':1}]}
s=subprocess.Popen(['node','server.mjs','--static-test'],cwd=root,stdout=subprocess.PIPE,stderr=subprocess.STDOUT,text=True)
try:
 for _ in range(50):
  if s.poll() is not None:raise RuntimeError(s.stdout.read())
  try:urllib.request.urlopen(base,timeout=.2).close();break
  except OSError:time.sleep(.1)
 else:raise RuntimeError('Server unavailable')
 with sync_playwright() as p:
  b=p.chromium.launch(executable_path=os.environ.get('CHROME_PATH','/usr/bin/chromium'),headless=True,args=['--disable-background-networking'])
  ctx=b.new_context(viewport={'width':1366,'height':768},accept_downloads=True)
  errors=[];external=[]
  def route(r):
   if r.request.url.startswith(base):r.continue_()
   else:external.append(r.request.url);r.abort()
  ctx.route('**/*',route)
  page=ctx.new_page();page.on('pageerror',lambda e:errors.append(str(e)))
  def ready(pg):pg.get_by_text('Kho RC2 thử nghiệm sẵn sàng.',exact=False).wait_for(timeout=10000)
  def open_panel(pg):
   pg.locator('.nav [data-view="courses"]').click()
   if not pg.locator('#ocrImportPanel').evaluate('(e)=>e.open'):pg.locator('#ocrImportPanel summary').click()
  def state(pg):return pg.evaluate(f'JSON.parse(localStorage.getItem({json.dumps(key)}))')
  def set_state(pg,st):pg.evaluate('(x)=>localStorage.setItem(x.key,JSON.stringify(x.data))',{'key':key,'data':st})
  def preview(pg,file=sample):pg.locator('#ocrImportFile').set_input_files(str(file))
  def check_ready(pg):expect(pg.locator('#ocrImportStatus')).to_contain_text('Chưa ghi dữ liệu.')
  def commit(pg):pg.locator('#ocrImportConfirm').check();pg.locator('#ocrImportApply').click()
  page.goto(base);ready(page);set_state(page,old);page.reload();ready(page);open_panel(page)
  preview(page);check_ready(page);assert state(page)==old
  expect(page.locator('#ocrImportApply')).to_be_disabled()
  commit(page);expect(page.locator('#ocrImportStatus')).to_contain_text('Đã nhập 5 bài')
  st=state(page)
  for table in ['courses','chapters','exercises','attempts']:assert st[table][:len(old[table])]==old[table],table
  assert len(st['exercises'])==6
  print('PASS desktop preview no write, confirm required, import into nonempty store retains old rows/history')
  page.locator('#chapterPractice').click();page.locator('#practiceExercise').select_option(value=d['exercises'][0]['id']);page.locator('#practiceResponse').fill('Sai thử');page.locator('#practiceReveal').click();page.locator('#practiceRating').select_option('wrong');page.locator('#practiceCorrection').fill('Đ');page.locator('#practiceSubmit').click();page.get_by_text('Đã ghi kết quả. Chọn bài tiếp theo.',exact=True).wait_for()
  assert len(state(page)['attempts'])==2
  page.locator('#practiceExercise').select_option(value=d['exercises'][0]['id']);page.locator('#practiceResponse').fill('Đ');page.locator('#practiceReveal').click();page.locator('#practiceRating').select_option('correct');page.locator('#practiceSubmit').click();page.get_by_text('Đã ghi kết quả. Chọn bài tiếp theo.',exact=True).wait_for()
  after=state(page);assert len(after['attempts'])==3
  page.reload();ready(page);open_panel(page);preview(page);expect(page.locator('#ocrImportStatus')).to_contain_text('Đã nhập trước đó');expect(page.locator('#ocrImportApply')).to_be_disabled();assert state(page)==after
  print('PASS wrong/correct, reload and duplicate import no-op, 3 attempts retained')
  page.locator('.nav [data-view="settings"]').click()
  with page.expect_download() as download:page.locator('#courseExport').click()
  backup=json.loads(Path(download.value.path()).read_text());assert backup==after
  print('PASS actual native course backup export matches stored snapshot')
  # New independent profile for stale preview via second tab, then mobile import.
  ctx2=b.new_context(viewport={'width':390,'height':844});ctx2.route('**/*',route)
  a=ctx2.new_page();a.on('pageerror',lambda e:errors.append(str(e)));a.goto(base);ready(a);set_state(a,old);a.reload();ready(a);open_panel(a);preview(a);check_ready(a)
  other=ctx2.new_page();other.on('pageerror',lambda e:errors.append(str(e)));other.goto(base);ready(other)
  changed=copy.deepcopy(old);changed['courses'][0]['goal']='Edited in second tab';set_state(other,changed)
  commit(a);expect(a.locator('#ocrImportStatus')).to_contain_text('Kho đã đổi');assert state(a)==changed
  preview(a);check_ready(a);commit(a);expect(a.locator('#ocrImportStatus')).to_contain_text('Đã nhập 5 bài');assert state(a)['courses'][0]['goal']=='Edited in second tab'
  assert a.evaluate('document.documentElement.scrollWidth <= innerWidth+1')
  print('PASS two tabs stale preview blocked; re-preview works, mobile 390px no horizontal overflow')
  # Invalid JSON via memory upload and candidate changed revision.
  a.locator('#ocrImportFile').set_input_files({'name':'bad.json','mimeType':'application/json','buffer':b'{}'})
  expect(a.locator('#ocrImportStatus')).to_contain_text('Chỉ nhận tệp')
  bad=copy.deepcopy(d);bad['exercises'][0]['answer']='changed'
  a.locator('#ocrImportFile').set_input_files({'name':'changed.json','mimeType':'application/json','buffer':json.dumps(bad).encode()})
  expect(a.locator('#ocrImportStatus')).to_contain_text('khác');expect(a.locator('#ocrImportApply')).to_be_disabled()
  assert len(state(a)['exercises'])==6
  assert not errors,errors;assert not external,external
  print('PASS invalid/collision blocked; no page errors or external requests')
  b.close()
finally:
 s.terminate();s.wait(timeout=5)
