# Synthetic, fresh context only. No real profile or data.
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
  page.on('pageerror',lambda e:errors.append(str(e)));ctx.on('request',lambda r:external.append(r.url) if not r.url.startswith(base) and not r.url.startswith('blob:') else None)
  page.goto(base,timeout=10000);page.get_by_text('Kho OCR 2.1 thử nghiệm sẵn sàng.',exact=False).wait_for(timeout=10000)
  page.locator('.nav [data-view="settings"]').click();fixture=root/'fixtures'/'sync-demo';page.locator('#syncA').set_input_files(fixture/'A.json');page.locator('#syncB').set_input_files(fixture/'B.json');page.locator('#syncCompare').click();page.locator('#syncReport').get_by_text('Có thể thử tạo',exact=False).wait_for();page.locator('#syncAck').check()
  with page.expect_download() as d: page.locator('#syncUnion').click()
  assert d.value.suggested_filename=='PKO-MERGED-CANDIDATE-v1.json';page.locator('#syncB').set_input_files(fixture/'conflict.json');page.locator('#syncCompare').click();page.locator('#syncReport').get_by_text('Không tạo bản hợp nhất',exact=False).wait_for();assert page.locator('#syncUnion').is_disabled();assert not errors,errors;assert not external,external;print('PASS synthetic UI compare, export, conflict and no external requests');browser.close()
finally:
 if s.poll() is None:s.terminate();s.wait(timeout=5)
