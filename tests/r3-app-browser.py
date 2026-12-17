"""Run after npm run build. Requires playwright and installed Chromium.
Usage: CHROMIUM=/path/to/chromium python3 tests/r3-app-browser.py [url]
Start a server with python3 -m http.server --directory dist 8791.
"""
from pathlib import Path
from playwright.sync_api import sync_playwright
import sys,os, tempfile
base=sys.argv[1] if len(sys.argv)>1 else 'http://127.0.0.1:8791/'
chromium=os.environ.get('CHROMIUM')
args=['--no-sandbox','--enable-webgl','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-dev-shm-usage']
with sync_playwright() as p:
 b=p.chromium.launch(executable_path=chromium or None,headless=True,args=args)
 errors=[];failed=[]
 pg=b.new_page(viewport={'width':1280,'height':820})
 pg.on('pageerror',lambda e:errors.append(str(e)))
 pg.on('requestfailed',lambda r:failed.append((r.url,r.failure)))
 pg.on('console',lambda m:print(m.type,m.text[:400],flush=True) if m.type in ['error','warning'] else None)
 def state(want):
  pg.wait_for_function('(v)=>document.querySelector("#r3-status")?.dataset.state===v',arg=want,timeout=60000)
  assert pg.locator('#r3-stage').is_visible()==(want=='ready')
  assert pg.locator('#scene').evaluate('e=>getComputedStyle(e).visibility')==('hidden' if want=='ready' else 'visible')
  print('display',want,pg.locator('#pitch').inner_text(),pg.locator('#r3-status').inner_text(),flush=True)
 def shot(name):
  if os.getenv('R3_SCREENSHOTS'):
   pg.screenshot(path=str(Path(os.environ['R3_SCREENSHOTS'])/(name+'.png')))
 pg.goto(base,wait_until='domcontentloaded');state('ready');shot('desktop')
 assert pg.locator('#pitch').inner_text()=='C4'
 pg.locator('#digits button').nth(0).click();pg.wait_for_timeout(1250);state('ready')
 # Same physical key via octave register. Digit click follows normal audio controls.
 pg.locator('#oct [data-id="3"]').click();pg.locator('#digits button').nth(0).click();pg.wait_for_timeout(1200);state('ready')
 assert pg.locator('#pitch').inner_text()=='C3'
 assert 'C4' in pg.locator('#physical').inner_text()
 # Switch material, ensure the main SVG fallback is hidden only when model ready.
 pg.locator('#r3-mode [data-id="clay"]').click();state('ready');shot('clay')
 pg.locator('#r3-mode [data-id="svg"]').click();state('disabled')
 pg.locator('#r3-mode [data-id="skin"]').click();state('ready')
 # Unsupported single-note matching pair retains exact notation and SVG.
 pg.locator('#oct [data-id="5"]').click()
 pg.locator('#digits button').nth(6).click();pg.wait_for_timeout(1200);state('unsupported')
 assert pg.locator('#pitch').inner_text()=='B5'
 # Melody lesson: exact mapped F4 using fourth finger in C position.
 pg.locator('#mode').select_option('melody');pg.locator('#lesson').select_option('P-C')
 for i in range(3):
  pg.locator('#next').click();pg.wait_for_timeout(1250)
 state('ready');assert pg.locator('#pitch').inner_text()=='F4'
 assert '4번' in pg.locator('#right').inner_text()
 pg.locator('#zoom [data-id="right"]').click();shot('right')
 # Mobile layout and 3D study route.
 pg.set_viewport_size({'width':390,'height':844});pg.wait_for_timeout(400);state('ready');shot('mobile')
 assert pg.evaluate('document.documentElement.scrollWidth') <=390
 pg.locator('#r3-studio-link').click();pg.wait_for_function('document.body.dataset.ready==="skin"',timeout=60000)
 assert pg.locator('[data-model="skin"]').get_attribute('aria-pressed')=='true'
 shot('studio')
 assert not errors,errors
 assert not failed,failed
 print("R3 main integrated browser test passed",flush=True)
 b.close()
