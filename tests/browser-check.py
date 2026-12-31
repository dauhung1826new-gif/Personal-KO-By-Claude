# Optional development smoke, no package install. Does not test OCR without assets.
from pathlib import Path
import subprocess,time,urllib.request
from playwright.sync_api import sync_playwright
root=Path(__file__).resolve().parents[1]; base='http://127.0.0.1:18821/'
s=subprocess.Popen(['node','server.mjs','--static-test'],cwd=root,stdout=subprocess.PIPE,stderr=subprocess.STDOUT,text=True)
try:
 for _ in range(50):
  if s.poll() is not None: raise RuntimeError(s.stdout.read())
  try:
   urllib.request.urlopen(base,timeout=.2).close();break
  except OSError:time.sleep(.1)
 else:raise RuntimeError('Server unavailable')
 with sync_playwright() as p:
  b=p.chromium.launch(executable_path='/usr/bin/chromium',headless=True,args=['--disable-background-networking']);ctx=b.new_context();external=[]
  def route(r):
   if r.request.url.startswith(base):r.continue_()
   else:external.append(r.request.url);r.abort()
  ctx.route('**/*',route);page=ctx.new_page();page.goto(base,timeout=10000);page.get_by_text('Kho RC2 thử nghiệm sẵn sàng.',exact=False).wait_for(timeout=10000);page.locator('[data-kind="attachment"]').click();page.locator('#attachmentFile').set_input_files(str(root/'fixtures/eng.png'));page.wait_for_function("document.querySelector('#ocrCancel').disabled",timeout=20000);assert not external;print('PASS browser startup and local-file flow. Real OCR accuracy requires installed assets and separate check.');b.close()
finally:
 s.terminate();s.wait(timeout=5)
