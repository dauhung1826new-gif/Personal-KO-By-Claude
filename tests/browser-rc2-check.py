"""Optional RC2 real-browser smoke. Uses fresh profiles and synthetic backup only.
Requires a locally installed Playwright + Chrome/Chromium. Never installs anything.
"""
import os, subprocess, time, urllib.request
from pathlib import Path
from playwright.sync_api import sync_playwright, expect
root=Path(__file__).resolve().parents[1]
base='http://127.0.0.1:18821/'
server=subprocess.Popen(['node','server.mjs','--static-test'],cwd=root,stdout=subprocess.PIPE,stderr=subprocess.STDOUT,text=True)
try:
    for _ in range(50):
        if server.poll() is not None: raise RuntimeError(server.stdout.read())
        try:
            urllib.request.urlopen(base,timeout=.2).close()
            break
        except OSError: time.sleep(.1)
    else: raise RuntimeError('Local server unavailable')
    with sync_playwright() as p:
        opts={'headless':True,'args':['--disable-background-networking']}
        if os.environ.get('CHROME_PATH'): opts['executable_path']=os.environ['CHROME_PATH']
        elif Path('/usr/lib/chromium/chromium').is_file(): opts['executable_path']='/usr/lib/chromium/chromium'
        browser=p.chromium.launch(**opts)
        ctx=browser.new_context(viewport={'width':1366,'height':768})
        external=[];errors=[]
        def route(r):
            if r.request.url.startswith(base): r.continue_()
            else: external.append(r.request.url);r.abort()
        ctx.route('**/*',route)
        page=ctx.new_page();page.on('pageerror',lambda e:errors.append(str(e)))
        page.goto(base)
        page.get_by_text('Kho RC5 thử nghiệm sẵn sàng.',exact=False).wait_for()
        page.locator('.nav [data-view="settings"]').click()
        page.locator('#bundleImport').set_input_files(str(root/'samples-ocr-2.1/PKO-FULL-BACKUP-MAU-RC1.json'))
        page.locator('#bundleRestoreControls').wait_for()
        page.locator('#bundleRestoreConfirm').check();page.locator('#bundleRestoreApply').click()
        expect(page.locator('#bundleRestoreStatus')).to_contain_text('6/6')
        page.locator('.nav [data-view="search"]').click()
        page.locator('#knowledgeQuery').fill('learning and memory')
        page.locator('#knowledgeScope').select_option('document')
        expect(page.locator('#knowledgeSearchStatus')).to_contain_text('kết quả')
        page.locator('#knowledgeSearchResults').get_by_role('button',name='Mở tài liệu').first.click()
        expect(page.locator('#reader')).to_be_visible()
        expect(page.locator('#readerContent')).to_contain_text('Learning and memory')
        source=page.locator('#readerContent').inner_text()
        page.locator('#readerFindInput').fill('memory');page.locator('#readerFindForm button[type=submit]').click()
        expect(page.locator('#readerContent mark.current-match')).to_have_text('memory')
        assert page.locator('#readerContent').inner_text()==source
        page.evaluate("""()=>{const pre=document.getElementById('readerContent');const range=document.createRange();range.selectNodeContents(pre);const sel=getSelection();sel.removeAllRanges();sel.addRange(range);document.dispatchEvent(new Event('selectionchange'));}""")
        expect(page.locator('#readerQuoteActions')).to_be_visible();page.locator('#readerQuoteAppend').click()
        assert 'Learning and memory' in page.locator('#studyReaderNote').input_value()
        page.locator('#studySaveNote').click()
        expect(page.locator('#readerStatus')).to_contain_text('Đã lưu')
        page.locator('#closeReader').click();page.reload()
        page.get_by_text('Kho RC5 thử nghiệm sẵn sàng.',exact=False).wait_for()
        page.locator('.nav [data-view="search"]').click();page.locator('#knowledgeQuery').fill('Learning and memory')
        page.locator('#knowledgeScope').select_option('study')
        expect(page.locator('#knowledgeSearchResults')).to_contain_text('Ghi chú')
        page.set_viewport_size({'width':390,'height':844})
        assert page.evaluate('document.documentElement.scrollWidth <= innerWidth+1')
        assert not errors,errors
        assert not external,external
        print('PASS RC2: sample restore, global search, exact reader, selection draft, explicit save, reload, responsive width.');browser.close()
finally:
    if server.poll() is None: server.terminate()
    server.wait(timeout=5)
