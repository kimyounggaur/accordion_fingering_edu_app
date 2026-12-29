"""Check the studio against a built local web app.
Run: python3 src/r3-studio/browser-test.py http://127.0.0.1:8000/r3/ [browser executable] [offline file]
Requires playwright and a Chromium executable supporting WebGL 2.
"""
from pathlib import Path
import sys, json
from urllib.parse import urlparse
from playwright.sync_api import sync_playwright

url = sys.argv[1]
executable = sys.argv[2] if len(sys.argv) > 2 else None
offline = sys.argv[3] if len(sys.argv) > 3 else None
args = ['--no-sandbox','--enable-webgl','--use-gl=angle','--use-angle=swiftshader',
        '--enable-unsafe-swiftshader','--disable-dev-shm-usage','--disable-background-timer-throttling','--disable-gpu-sandbox']
def wait_model(page, model):
    page.wait_for_function("model=>document.body.dataset.ready===model",arg=model,timeout=60000)
    assert page.locator('#load').is_hidden()
    assert page.locator(f'[data-model={model}]').get_attribute('aria-pressed')=='true'
def exercise_test(page):
    return page.evaluate("""()=>{
        let total=0, lessons=0;
        for (const h of ['left','right']) {
            document.querySelector('[data-hand='+h+']').click();
            const select=document.querySelector('#exercise');
            for(const opt of [...select.options]){
                select.value=opt.value;select.dispatchEvent(new Event('change'));
                for(const b of document.querySelectorAll('#steps button')){
                    b.click();
                    if(b.getAttribute('aria-pressed')!=='true')throw Error(opt.value+b.dataset.n);
                    total++;
                }
                lessons++;
            }
        }return [lessons,total];
    }""")
def singles_test(page):
    return page.evaluate("""()=>{
        const $=selector=>document.querySelector(selector);
        const targets=new Set(),seen=new Set();
        $('[data-mode=single]').click();
        for (const h of ['right','left']) {
            $('[data-hand='+h+']').click();
            const select=$('#exercise');
            for(const opt of [...select.options]){
                if(!opt.value.startsWith('R4_') || seen.has(opt.value))throw Error(opt.value);
                seen.add(opt.value);
                targets.add(opt.value.split('_F').slice(0,-1).join('_F'));
                select.value=opt.value;select.dispatchEvent(new Event('change'));
                if($('#phase').innerText!=='유지'||$('#time').innerText!=='0.50'||$('#duration').innerText!=='1.00초')throw Error(opt.value);
                if($('#finger').innerText[0]!==opt.value.at(-1)||opt.text.includes('undefined'))throw Error(opt.text);
                const buttons=document.querySelectorAll('#steps button');
                if(buttons.length!==5)throw Error(opt.value);
                for (const b of buttons) {
                    b.click();
                    if(b.getAttribute('aria-pressed')!=='true'||b.firstChild.innerText!==$('#phase').innerText)throw Error(opt.value+b.dataset.n);
                }
            }
        }
        $('[data-mode=lesson]').click();
        $('[data-hand=right]').click();
        return [seen.size,targets.size];
    }""")
def collect_state(page):
    return page.evaluate("""()=> [...document.querySelectorAll('[data-cam][aria-pressed=true],[data-hand][aria-pressed=true]')].map(e=>e.dataset.cam||e.dataset.hand).concat(['exercise','time','amount','note','finger','pitch'].map(id=>{const e=document.getElementById(id);return e.tagName==='SELECT'?e.value:e.innerText;}))""")

with sync_playwright() as p:
    browser=p.chromium.launch(executable_path=executable, headless=True,args=args)
    page=browser.new_page(viewport={'width':1100,'height':740})
    errors=[];requests=[];bad=[]
    page.on('pageerror',lambda e: errors.append(str(e)))
    page.on('request',lambda r: requests.append(r.url))
    page.on('response',lambda r: bad.append((r.status,r.url)) if r.status>=400 else None)
    page.goto(url,wait_until='load')
    wait_model(page,'skin')
    skin_url=[r for r in requests if 'accordion_hands_realistic_right.glb' in r]
    assert len(skin_url)==1
    assert not any('accordion_hands_light_clay.glb' in r for r in requests)
    assert exercise_test(page)==[13,68]
    print('Skin: all 13 exercises and 68 steps')
    page.locator('[data-mode=single]').click()
    assert page.locator('#exercise').input_value()=='R4_Key_E4_F3'
    assert page.locator('#pitch').inner_text()=='E4'
    page.locator('[data-hand=left]').click()
    assert page.locator('#exercise').input_value()=='R4_Btn_FB_p04_F4'
    assert page.locator('#pitch').inner_text()=='E'
    assert '기본 베이스' in page.locator('#stepCount').inner_text()
    page.locator('#next').click()
    assert page.locator('#exercise').input_value()!='R4_Btn_FB_p04_F4'
    page.locator('#prev').click()
    assert page.locator('#exercise').input_value()=='R4_Btn_FB_p04_F4'
    skin_singles=singles_test(page)
    catalogue=json.loads((Path(__file__).resolve().parents[1]/'r4-clips.json').read_text())
    assert skin_singles==[len(catalogue),len(set(s['node'] for s in catalogue))]
    print('R4 skin singles and physical targets',skin_singles)
    page.locator('[data-hand=left]').click()
    page.locator('#steps button').first.click()
    page.locator('#bellows').evaluate("e=>{e.value=.72;e.dispatchEvent(new Event('input'))}")
    page.locator('[data-cam=strap]').click()
    before=collect_state(page)
    page.locator('[data-model=clay]').click()
    wait_model(page,'clay')
    assert before==collect_state(page)
    # The plain grey hands are the same model in another material: nothing more is downloaded.
    assert not any('accordion_hands_light_clay.glb' in r for r in requests)
    assert len([r for r in requests if '.glb' in r])==1
    assert exercise_test(page)==[13,68]
    assert singles_test(page)==skin_singles
    print('Clay: all 13 exercises and 68 steps, all R4 targets, phase preserved')
    page.locator('[data-model=skin]').click()
    wait_model(page,'skin')
    assert len([r for r in requests if 'accordion_hands_realistic_right.glb' in r])==1
    page.locator('[data-cam=tip]').click()
    page.locator('#speed').select_option('.25')
    page.locator('#start').click()
    page.wait_for_function("Number(document.querySelector('#time').textContent)>.04")
    page.keyboard.press('k')
    assert float(page.locator('#time').inner_text())<2.0
    page.keyboard.press('2')
    assert page.locator('#time').inner_text()=='2.50'
    page.keyboard.press('ArrowRight')
    assert page.locator('#time').inner_text()=='3.50'
    for width,height in [(390,844),(320,640)]:
        page.set_viewport_size({'width':width,'height':height})
        assert page.evaluate('document.documentElement.scrollWidth')==width
        assert page.locator('.back').is_visible()
        page.locator('[data-mode=single]').click()
        assert page.evaluate('document.documentElement.scrollWidth')==width
        page.locator('[data-mode=lesson]').click()
    print('Playback, keyboard, camera and mobile widths passed')
    page.goto(url+'?clip=R4_Btn_FB_p04_F4',wait_until='load')
    wait_model(page,'skin')
    assert page.locator('#exercise').input_value()=='R4_Btn_FB_p04_F4'
    assert page.locator('#time').inner_text()=='0.50'
    page.locator('#steps button').nth(1).click()
    before=collect_state(page)
    page.locator('[data-model=clay]').click()
    wait_model(page,'clay')
    assert collect_state(page)==before
    page.goto(url+'?clip=Ex_LH_alt_bass_C_major&step=2',wait_until='load')
    wait_model(page,'skin')
    assert page.locator('#exercise').input_value()=='Ex_LH_alt_bass_C_major'
    assert page.locator('#time').inner_text()=='2.50'
    page.locator('.back').click()
    assert '/r3/' not in urlparse(page.url).path
    assert not errors and not bad, (errors,bad)
    assert all(urlparse(r).netloc==urlparse(url).netloc or r.startswith(('data:','blob:')) for r in requests)
    print('Same origin assets, deep links and return navigation passed')
    if offline:
        q=browser.new_page(viewport={'width':390,'height':844})
        q.goto(Path(offline).resolve().as_uri(),wait_until='load')
        wait_model(q,'skin')
        q.locator('[data-model=clay]').click()
        wait_model(q,'clay')
        assert exercise_test(q)==[13,68]
        assert singles_test(q)==skin_singles
        print('Offline file opens the embedded R4 model in both materials, 68 steps, and individual presses')
    browser.close()
