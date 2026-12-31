# Optional synthetic browser smoke. No installation; clean browser context.
from pathlib import Path
import subprocess,time,urllib.request
from playwright.sync_api import sync_playwright
root=Path(__file__).resolve().parents[1];base='http://127.0.0.1:18821/'
s=subprocess.Popen(['node','server.mjs','--static-test'],cwd=root,stdout=subprocess.PIPE,stderr=subprocess.STDOUT,text=True)
try:
 for _ in range(50):
  if s.poll() is not None: raise RuntimeError(s.stdout.read())
  try: urllib.request.urlopen(base,timeout=.2).close();break
  except OSError: time.sleep(.1)
 else: raise RuntimeError('Server unavailable')
 with sync_playwright() as p:
  b=p.chromium.launch(executable_path='/usr/bin/chromium',headless=True,args=['--disable-background-networking']);ctx=b.new_context();external=[];errors=[]
  def route(r):
   if r.request.url.startswith(base):r.continue_()
   else:external.append(r.request.url);r.abort()
  ctx.route('**/*',route);page=ctx.new_page();page.on('pageerror',lambda e:errors.append(str(e)));page.goto(base,timeout=10000)
  page.get_by_text('Kho RC2 thử nghiệm sẵn sàng.',exact=False).wait_for(timeout=10000)
  page.locator('.nav [data-view="research"]').click();page.locator('#rsProjectName').fill('Synthetic project');page.locator('#rsProjectAdd').click();page.locator('#rsProjectTitle').wait_for();page.locator('#rsPaperTitle').fill('Synthetic paper');page.locator('#rsPaperDoi').fill('10.1234/example');page.locator('#rsPaperSave').click();page.get_by_text('Đã lưu bài báo.',exact=True).wait_for();page.locator('#rsEvidencePaper').select_option(label='Synthetic paper');page.locator('#rsTopic').fill('Nồng độ');page.locator('#rsValue').fill('<0.1');page.locator('#rsUnit').fill('µg/L');page.locator('#rsLocator').fill('Table 2');page.locator('#rsEvidenceAdd').click();page.get_by_text('Đã lưu dòng bằng chứng chưa đối chiếu.',exact=True).wait_for();assert '<0.1' in page.locator('#rsEvidenceList').inner_text();page.locator('#rsLogKind').select_option('question');page.locator('#rsLogTitle').fill('Synthetic question');page.locator('#rsLogBody').fill('Check source');page.locator('#rsLogAdd').click();page.get_by_text('Đã ghi nhật ký.',exact=True).wait_for();page.reload();page.locator('.nav [data-view="research"]').click();page.locator('#rsProjects button').first.click();assert '<0.1' in page.locator('#rsEvidenceList').inner_text();assert 'Synthetic question' in page.locator('#rsLogs').inner_text();page.set_viewport_size({'width':390,'height':844});assert page.evaluate('document.documentElement.scrollWidth <= innerWidth+1');assert not errors,errors;assert not external,external;print('PASS synthetic browser research/persistence/mobile smoke.');b.close()
finally:
 s.terminate();s.wait(timeout=5)
