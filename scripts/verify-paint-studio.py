#!/usr/bin/env python3
"""Browser coverage of new creative tools; run against npm run preview."""
import os,struct
from pathlib import Path
from playwright.sync_api import sync_playwright,expect

def pixel(page,sel,x,y):
    return page.locator(sel).evaluate('(c,p)=>[...c.getContext("2d").getImageData(p[0],p[1],1,1).data]',[x,y])
def image(page,sel):
    return page.locator(sel).evaluate('c=>c.toDataURL()')
def draw(page,sel,coords):
    c=page.locator(sel);c.scroll_into_view_if_needed();b=c.bounding_box()
    pts=[(b['x']+b['width']*x,b['y']+b['height']*y) for x,y in coords]
    page.mouse.move(*pts[0]);page.mouse.down()
    for p in pts[1:]:page.mouse.move(*p,steps=6)
    page.mouse.up()
def change(page,sel,value):
    page.locator(sel).evaluate('(e,v)=>{e.value=v;e.dispatchEvent(new Event("input",{bubbles:true}));e.dispatchEvent(new Event("change",{bubbles:true}));}',str(value))
def run(page,mobile):
    page.goto(os.getenv('SCULPT_URL','http://127.0.0.1:4196/') + "#taller/pintura")
    page.locator('#paint-advanced summary').click()
    expect(page.locator('#paint-swatches button')).to_have_count(36)
    change(page,'#paint-hex','#aabbcc')
    expect(page.locator('#color')).to_have_value('#aabbcc')
    page.locator('#paint-favorite').click()
    expect(page.locator('#paint-favorites button')).to_have_count(1)
    change(page,'#paint-symmetry','horizontal')
    page.locator('#paint-advanced summary').click()
    change(page,'#width',24)
    draw(page,'#canvas-a',[(.25,.25)])
    assert pixel(page,'#canvas-a',128,128)[3]>200
    assert pixel(page,'#canvas-a',384,128)[3]>200
    for i,style in enumerate(['watercolor','oil','charcoal','airbrush','pastel','ink']):
        page.locator('#paint-style').select_option(style)
        draw(page,'#canvas-a',[(.2,.35+i*.08),(.4,.35+i*.08)])
    a=image(page,'#canvas-a')
    page.reload()
    assert image(page,'#canvas-a')==a
    page.locator('#select-b').click()
    page.locator('#shape-picker').click()
    page.locator('[data-paint-tool=gradient]').click()
    draw(page,'#canvas-b',[(.1,.1),(.9,.9)])
    assert pixel(page,'#canvas-b',10,10)!=pixel(page,'#canvas-b',500,500)
    b=image(page,'#canvas-b')
    page.locator('#join').click()
    before=image(page,'#mixed-painting')
    page.locator('#paint-retouch').click()
    draw(page,'#retouch-canvas',[(.48,.55),(.57,.55)])
    page.locator('#retouch-finish').click()
    after=image(page,'#mixed-painting')
    assert before!=after and image(page,'#canvas-a')==a and image(page,'#canvas-b')==b
    page.locator('#paint-provenance').check()
    assert pixel(page,'#paint-provenance-canvas',264,282)[:3]==[228,184,72]
    page.locator('#paint-export-size').select_option('1024')
    with page.expect_download() as download:page.locator('#paint-export').click()
    png=download.value.path().read_bytes()
    assert png[:8]==b'\x89PNG\r\n\x1a\n' and struct.unpack('>II',png[16:24])==(1024,1024)
    page.reload()
    page.locator('#paint-provenance').uncheck()
    assert image(page,'#mixed-painting')==after
    page.locator('#show-relief').click()
    expect(page.locator('#relief-viewer canvas')).to_be_visible(timeout=20000)
    with page.expect_download() as stl:page.locator('#relief-export').click()
    raw=stl.value.path().read_bytes();assert len(raw)==84+struct.unpack('<I',raw[80:84])[0]*50
    page.locator('#show-relief').click()
    assert page.evaluate('document.documentElement.scrollWidth<=innerWidth')
    if os.getenv('SCULPT_TEST_ARTIFACTS'):
        dest=Path(os.environ['SCULPT_TEST_ARTIFACTS']);dest.mkdir(parents=True,exist_ok=True);page.screenshot(path=str(dest/f'paint-studio-{page.viewport_size["width"]}.png'),full_page=True)
    print('OK',page.viewport_size,'palette, six textures, symmetry, gradient, retouch, provenance, PNG, reload',flush=True)

with sync_playwright() as p:
    opts={'args':['--no-sandbox','--no-proxy-server','--enable-unsafe-swiftshader','--use-gl=angle','--use-angle=swiftshader','--disable-accelerated-2d-canvas']}
    if os.getenv('SCULPT_BROWSER'):opts['executable_path']=os.environ['SCULPT_BROWSER']
    browser=p.chromium.launch(**opts)
    for mobile in [False,True]:
        page=browser.new_page(viewport={'width':390 if mobile else 1440,'height':844 if mobile else 980},has_touch=mobile,is_mobile=mobile,accept_downloads=True)
        errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
        run(page,mobile);assert not errors,errors;page.close()
    browser.close()
