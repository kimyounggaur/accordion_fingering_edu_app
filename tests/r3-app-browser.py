"""Run after npm run build. Requires playwright and installed Chromium.
Usage: CHROMIUM=/path/to/chromium python3 tests/r3-app-browser.py [url]
Start a server with python3 -m http.server --directory dist 8791.
"""
from pathlib import Path
from playwright.sync_api import sync_playwright
import sys,os, tempfile, zipfile
base=sys.argv[1] if len(sys.argv)>1 else 'http://127.0.0.1:8791/'
chromium=os.environ.get('CHROMIUM')
args=['--no-sandbox','--enable-webgl','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-dev-shm-usage']
with sync_playwright() as p:
 b=p.chromium.launch(executable_path=chromium or None,headless=True,args=args)
 errors=[];failed=[];requests=[]
 pg=b.new_page(viewport={'width':1280,'height':820})
 pg.on('pageerror',lambda e:errors.append(str(e)))
 pg.on('request',lambda r:requests.append(r.url))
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
 assert any('accordion_hands_realistic_right.glb' in r for r in requests),requests
 assert pg.locator('#pitch').inner_text()=='C4'
 pg.locator('#digits button').nth(0).click();pg.wait_for_timeout(1250);state('ready')
 # Same physical key via octave register. Digit click follows normal audio controls.
 pg.locator('#oct [data-id="3"]').click();pg.locator('#digits button').nth(0).click();pg.wait_for_timeout(1200);state('ready')
 assert pg.locator('#pitch').inner_text()=='C3'
 assert 'C4' in pg.locator('#physical').inner_text()
 # Switch material, ensure the main SVG fallback is hidden only when model ready.
 pg.locator('#r3-mode [data-id="clay"]').click();state('ready');shot('clay')
 # The plain grey hands are the same model in another material: nothing more is downloaded.
 assert len([r for r in requests if '.glb' in r])==1,requests
 pg.locator('#r3-mode [data-id="svg"]').click();state('disabled')
 pg.locator('#r3-mode [data-id="skin"]').click();state('ready')
 # Previously missing E4 must use the E fundamental, never C-column counterbass.
 pg.locator('#oct [data-id="4"]').click()
 pg.locator('#digits button').nth(2).click();pg.wait_for_timeout(550);state('ready')
 assert pg.locator('#pitch').inner_text()=='E4'
 stage=pg.locator('#r3-stage')
 # A phone may take the WebGL context away in the background. The view must come back by itself.
 pg.wait_for_timeout(900);before=len(stage.screenshot())
 pg.evaluate("window.lose=document.querySelector('#r3-stage canvas').getContext('webgl2').getExtension('WEBGL_lose_context');lose.loseContext()")
 state('error')
 pg.evaluate('lose.restoreContext()');state('ready');pg.wait_for_timeout(1500)
 assert len(stage.screenshot())>.9*before,'the 3D view stayed empty after the context was restored'
 def check_e4():
  assert stage.get_attribute('data-left-node')=='Btn_FB_p04'
  assert stage.get_attribute('data-left-clip')=='R4_Btn_FB_p04_F4'
  assert stage.get_attribute('data-left-finger')=='4'
  assert stage.get_attribute('data-right-node')=='Key_E4'
  assert stage.get_attribute('data-right-finger')=='3'
 check_e4();shot('e4')
 # Check default 8'/16' automatic registers, naturals, sharps and flat spellings.
 for material in ['skin','clay']:
  pg.locator(f'#r3-mode [data-id="{material}"]').click();state('ready')
  actual=pg.evaluate('''() => {
   const $=s=>document.querySelector(s), stage=$('#r3-stage'), rows=[];
   for(const oct of [3,4,5]) {
    $('#oct [data-id="'+oct+'"]').click();
    for(const black of [false,true]) {
     if(black)$('#sharp').click();
     for(const i of (black?[0,1,3,4,5]:[0,1,2,3,4,5,6])) {
       $('#digits').children[i].click();
       rows.push([$('#pitch').textContent.split(' / ')[0],stage.dataset.rightNode,stage.dataset.leftNode,
            stage.dataset.rightFinger,stage.dataset.leftFinger,$('#r3-status').dataset.state,stage.hidden]);
     }
     if(black)$('#sharp').click();
    }
   }
   return rows;
  }''')
  assert len(actual)==36
  for row, (octave,pc) in zip(actual,[(o,p) for o in [3,4,5] for p in [0,2,4,5,7,9,11,1,3,6,8,10]]):
   pitch='C C♯ D D♯ E F F♯ G G♯ A A♯ B'.split()[pc]
   part='Key_'+pitch.replace('♯','s')+str(max(octave,4))
   col=['c00','m05','p02','m03','p04','m01','p06','p01','m04','p03','m02','p05'][pc]
   finger='132331323334'[pc]
   assert row==[pitch+str(octave),part,'Btn_FB_'+col,finger,'4','ready',False],row
  print(material,'36/36 notes in WebGL, exact physical keys and fundamental bass buttons')
 pg.locator('#r3-mode [data-id="skin"]').click();state('ready')
 # Former fallback on B5 must now play in 3D.
 pg.locator('#oct [data-id="5"]').click()
 pg.locator('#digits button').nth(6).click();pg.wait_for_timeout(1200);state('ready')
 assert pg.locator('#pitch').inner_text()=='B5'
 # Melody lesson: exact mapped F4 using fourth finger in C position.
 pg.locator('#mode').select_option('melody');pg.locator('#lesson').select_option('P-C')
 for i in range(3):
  pg.locator('#next').click();pg.wait_for_timeout(1250)
 state('ready');assert pg.locator('#pitch').inner_text()=='F4'
 assert '4번' in pg.locator('#right').inner_text()
 pg.locator('#zoom [data-id="right"]').click();shot('right')
 pg.locator('#zoom [data-id="tip"]').click();state('ready')
 assert pg.locator('#zoom [data-id="tip"]').get_attribute('aria-pressed')=='true'
 pg.locator('#r3-mode [data-id="svg"]').click();state('disabled')
 pg.locator('#zoom [data-id="left"]').click()
 pg.locator('#zoom [data-id="tip"]').click()
 vb=pg.locator('#scene').get_attribute('viewBox').split()
 assert vb[2]=='215' and vb[3]=='133',vb
 pg.locator('#r3-mode [data-id="skin"]').click();state('ready')
 # Mobile layout and 3D study route.
 pg.set_viewport_size({'width':390,'height':844});pg.wait_for_timeout(400);state('ready');shot('mobile')
 assert pg.evaluate('document.documentElement.scrollWidth') <=390
 pg.set_viewport_size({'width':320,'height':640});pg.wait_for_timeout(200);state('ready')
 assert pg.evaluate('document.documentElement.scrollWidth') <=320
 clipped=pg.evaluate('''() => {
  const right=document.querySelector('.stage').getBoundingClientRect().right+1;
  return [...document.querySelectorAll('.strip button')].filter(b=>b.getBoundingClientRect().right>right).map(b=>b.textContent);
 }''')
 assert not clipped,clipped
 pg.set_viewport_size({'width':390,'height':844});pg.wait_for_timeout(200)
 pg.locator('#r3-studio-link').click();pg.wait_for_function('document.body.dataset.ready==="skin"',timeout=60000)
 assert pg.locator('[data-model="skin"]').get_attribute('aria-pressed')=='true'
 shot('studio')
 assert not errors,errors
 assert not failed,failed
 pg.goto(base.rstrip('/')+'/?midi=64',wait_until='domcontentloaded');state('ready')
 check_e4();shot('e4mobile')
 assert pg.locator('#pitch').inner_text()=='E4'
 assert pg.locator('#phase').inner_text()==''
 assert not errors and not failed,(errors,failed)
 assert pg.locator('.bass-guide').is_visible()
 pg.locator('#zoom [data-id="tip"]').click();state('ready')
 assert pg.locator('.bass-guide').is_hidden()
 old_requests=[]
 pg.on('request',lambda r:old_requests.append(r.url))
 pg.goto(base.rstrip('/')+'/?hands=old',wait_until='domcontentloaded');state('ready')
 assert any('accordion_hands_light.glb' in r for r in old_requests),old_requests
 if os.getenv('OFFLINE_KIT'):
  with tempfile.TemporaryDirectory() as directory:
   with zipfile.ZipFile(os.environ['OFFLINE_KIT']) as z:
    for name in ['index.html','r3/index.html']:
     z.extract(name,directory)
   pg.context.set_offline(True)
   pg.goto((Path(directory)/'index.html').as_uri()+'?midi=64',wait_until='load')
   state('ready');check_e4()
   pg.locator('#r3-mode [data-id="clay"]').click()
   state('ready');check_e4()
   pg.locator('#r3-studio-link').click()
   pg.wait_for_function('document.body.dataset.ready==="skin"',timeout=60000)
   assert not errors and not failed,(errors,failed)
   print("Offline E4, skin, clay and studio passed")
 print("R4 main integrated browser test passed",flush=True)
 b.close()
