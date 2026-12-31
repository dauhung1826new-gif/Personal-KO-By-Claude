# Synthetic browser acceptance only; no real profile, cloud or installation.
from pathlib import Path
import subprocess,time,urllib.request
from playwright.sync_api import sync_playwright
root=Path(__file__).resolve().parents[1]; base='http://127.0.0.1:18821/'
s=subprocess.Popen(['node','server.mjs','--static-test'],cwd=root,stdout=subprocess.PIPE,stderr=subprocess.STDOUT,text=True)
try:
 for _ in range(60):
  if s.poll() is not None: raise RuntimeError(s.stdout.read())
  try: urllib.request.urlopen(base,timeout=.2).close();break
  except OSError: time.sleep(.1)
 else: raise RuntimeError('Server unavailable')
 with sync_playwright() as p:
  browser=p.chromium.launch(executable_path='/usr/bin/chromium',headless=True,args=['--disable-background-networking']);ctx=browser.new_context(accept_downloads=True);page=ctx.new_page();errors=[];external=[]
  page.on('pageerror',lambda e:errors.append(str(e)));ctx.on('request',lambda r:external.append(r.url) if not r.url.startswith(base) and not r.url.startswith('blob:') else None);page.on('dialog',lambda d:d.accept())
  page.goto(base,timeout=10000);page.get_by_text('Kho RC2 thử nghiệm sẵn sàng.',exact=False).wait_for(timeout=10000)
  page.locator('.nav [data-view="settings"]').click();fixture=root/'fixtures'/'revision-demo'
  for field,name in [('revBase','base'),('revLaptop','laptop'),('revPhone','phone')]:page.locator('#'+field).set_input_files(fixture/(name+'.json'))
  page.locator('#revRun').click();page.locator('#revReport').get_by_text('Có thể xuất bản ứng viên',exact=False).wait_for()
  with page.expect_download() as d:page.locator('#revExport').click()
  assert d.value.suggested_filename=='PKO-RECONCILED-CANDIDATE-v1.json'
  for name in ['phone-conflict','phone-delete']:
   page.locator('#revPhone').set_input_files(fixture/(name+'.json'));page.locator('#revRun').click();page.locator('#revReport').get_by_text('Không xuất bản ứng viên',exact=False).wait_for();assert page.locator('#revExport').is_disabled()
  assert not errors,errors;assert not external,external;print('PASS synthetic browser revision flow; candidate export, conflict/delete blocking and no external requests');browser.close()
finally:
 if s.poll() is None:s.terminate();s.wait(timeout=5)
