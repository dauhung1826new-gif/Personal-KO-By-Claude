# Optional synthetic browser acceptance. No real PKO profile, no remote services.
from pathlib import Path
import subprocess,time,urllib.request
from playwright.sync_api import sync_playwright
root=Path(__file__).resolve().parents[1];base='http://127.0.0.1:18821/'
def start():
 s=subprocess.Popen(['node','server.mjs','--static-test'],cwd=root,stdout=subprocess.PIPE,stderr=subprocess.STDOUT,text=True)
 for _ in range(70):
  if s.poll() is not None: raise RuntimeError(s.stdout.read())
  try: urllib.request.urlopen(base,timeout=.2).close();return s
  except OSError: time.sleep(.1)
 s.terminate();s.wait(timeout=5);raise RuntimeError('Server unavailable')
def stop(s):
 if s and s.poll() is None:s.terminate();s.wait(timeout=5)
s=start()
try:
 with sync_playwright() as p:
  browser=p.chromium.launch(executable_path='/usr/bin/chromium',headless=True,args=['--disable-background-networking']);ctx=browser.new_context();page=ctx.new_page();errors=[];external=[]
  ctx.on('request',lambda r:external.append(r.url) if not r.url.startswith(base) and not r.url.startswith('blob:') else None)
  page.on('pageerror',lambda e:errors.append(str(e)));page.on('dialog',lambda d:d.accept());page.goto(base,timeout=10000)
  page.get_by_text('Kho RC2 thử nghiệm sẵn sàng.',exact=False).wait_for(timeout=10000)
  page.locator('#studyTaskInput').fill('Synthetic offline task');page.locator('#studyAddTask').click();page.locator('#dailyActions').get_by_text('Synthetic offline task').wait_for()
  page.locator('.nav [data-view="settings"]').click();page.locator('#pwaEnable').click();page.wait_for_function("navigator.serviceWorker.getRegistration('/').then(r=>!!r?.active)",timeout=30000);page.close()
  page=ctx.new_page();page.on('dialog',lambda d:d.accept());page.goto(base);page.wait_for_function('!!navigator.serviceWorker.controller');page.locator('.nav [data-view="settings"]').click();page.locator('#pwaStatus').get_by_text('Offline đã kiểm tra đủ',exact=False).wait_for(timeout=15000)
  stop(s);s=None;page.close();page=ctx.new_page();page.on('dialog',lambda d:d.accept());page.goto(base);page.locator('#dailyActions').get_by_text('Synthetic offline task').wait_for(timeout=10000)
  page.locator('#studyTaskInput').fill('Added with server off');page.locator('#studyAddTask').click();page.reload();page.locator('#dailyActions').get_by_text('Added with server off').wait_for(timeout=10000)
  s=start();page.locator('.nav [data-view="settings"]').click();page.locator('#pwaRefresh').click();page.locator('#pwaDisable').click();page.locator('#pwaStatus').get_by_text('Đã yêu cầu tắt offline',exact=False).wait_for();page.close()
  page=ctx.new_page();page.on('dialog',lambda d:d.accept());page.goto(base);assert not page.evaluate('!!navigator.serviceWorker.controller');page.locator('#dailyActions').get_by_text('Added with server off').wait_for();page.locator('.nav [data-view="settings"]').click();page.locator('#pwaClean').click();page.locator('#pwaStatus').get_by_text('Đã dọn',exact=False).wait_for();assert not errors,errors;assert not external,external;print('PASS synthetic browser offline reopen, write, reload, disable and cache cleanup');browser.close()
finally:stop(s)
