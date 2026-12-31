# Optional synthetic browser test, no install, no access to user profile.
from pathlib import Path
import subprocess,time,urllib.request
from playwright.sync_api import sync_playwright
root=Path(__file__).resolve().parents[1];base='http://127.0.0.1:18821/'
s=subprocess.Popen(['node','server.mjs','--static-test'],cwd=root,stdout=subprocess.PIPE,stderr=subprocess.STDOUT,text=True)
try:
 for _ in range(50):
  if s.poll() is not None: raise RuntimeError(s.stdout.read())
  try: urllib.request.urlopen(base,timeout=.2).close();break
  except OSError:time.sleep(.1)
 else:raise RuntimeError('Server unavailable')
 with sync_playwright() as p:
  b=p.chromium.launch(executable_path='/usr/bin/chromium',headless=True,args=['--disable-background-networking']);ctx=b.new_context();external=[];errors=[]
  def route(r):
   if r.request.url.startswith(base):r.continue_()
   else:external.append(r.request.url);r.abort()
  ctx.route('**/*',route);page=ctx.new_page();page.on('pageerror',lambda e:errors.append(str(e)));page.goto(base,timeout=10000)
  page.get_by_text('Kho RC2 thử nghiệm sẵn sàng.',exact=False).wait_for(timeout=10000)
  page.locator('.nav [data-view="courses"]').click();page.locator('#coursesView summary').first.click();page.locator('#courseName').fill('Hóa lý 2 test');page.locator('#courseAdd').click();page.locator('#courseTitle').wait_for();page.locator('#courseDetail summary').nth(1).click();page.locator('#chapterName').fill('Động học');page.locator('#chapterAdd').click();page.locator('#chapterTitle').wait_for();page.locator('#exerciseQuestion').fill('Câu hỏi thử');page.locator('#exerciseAnswer').fill('Đáp án thử');page.locator('#exerciseAdd').click();page.get_by_text('Đã thêm bài luyện.',exact=True).wait_for();page.locator('#chapterPractice').click();page.locator('#practiceExercise').select_option(label='Câu hỏi thử');assert page.locator('#practiceGrade').is_hidden();page.locator('#practiceResponse').fill('chưa biết');page.locator('#practiceReveal').click();page.locator('#practiceRating').select_option('wrong');page.locator('#practiceCorrection').fill('Đọc lại định nghĩa');page.locator('#practiceSubmit').click();page.get_by_text('Đã ghi kết quả. Chọn bài tiếp theo.',exact=True).wait_for();assert 'Đọc lại định nghĩa' in page.locator('#errorList').inner_text();page.reload();page.locator('.nav [data-view="practice"]').click();assert 'Đọc lại định nghĩa' in page.locator('#errorList').inner_text();page.set_viewport_size({'width':390,'height':844});assert page.evaluate('document.documentElement.scrollWidth <= innerWidth+1');assert not errors,errors;assert not external,external;print('PASS synthetic browser course/practice/persistence/mobile smoke.');b.close()
finally:
 s.terminate();s.wait(timeout=5)
