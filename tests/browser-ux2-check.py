# Optional browser smoke; synthetic isolated context; no network except loopback.
from pathlib import Path
import subprocess,time,urllib.request,json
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
  b=p.chromium.launch(executable_path='/usr/bin/chromium',headless=True,args=['--disable-background-networking']);ctx=b.new_context(accept_downloads=True);external=[];errors=[]
  def route(r):
   if r.request.url.startswith(base):r.continue_()
   else:external.append(r.request.url);r.abort()
  ctx.route('**/*',route);page=ctx.new_page();page.on('pageerror',lambda e:errors.append(str(e)));page.goto(base,timeout=10000)
  page.get_by_text('Kho RC2 thử nghiệm sẵn sàng.',exact=False).wait_for(timeout=10000)
  page.locator('#studyTaskInput').fill('Synthetic task');page.locator('#studyAddTask').click();page.locator('#dailyActions').get_by_text('Synthetic task').wait_for()
  page.locator('#focusMode').click();assert not page.locator('.nav').is_visible();page.locator('#focusMode').click();assert page.locator('.nav').is_visible()
  page.locator('.nav [data-view="settings"]').click()
  with page.expect_download() as event: page.locator('#bundleExport').click()
  download=event.value;file=download.path();assert len(json.loads(file.read_text())['entries'])==6
  page.locator('#bundleImport').set_input_files(str(file));page.locator('#bundleReport').get_by_text('Checksum và cấu trúc',exact=False).wait_for();assert page.locator('#bundleReport button').count()==6
  page.locator('.nav [data-view="home"]').click();page.reload();page.locator('#dailyActions').get_by_text('Synthetic task').wait_for();page.set_viewport_size({'width':390,'height':844});assert page.evaluate('document.documentElement.scrollWidth <= innerWidth+1');assert not errors,errors;assert not external,external;print('PASS synthetic daily actions, focus, bundle roundtrip and mobile smoke.');b.close()
finally:
 s.terminate();s.wait(timeout=5)
