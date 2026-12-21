#!/usr/bin/env python3
"""Browser regression for affine selection, pen, clone, merge and export."""
import os,io
from PIL import Image
from playwright.sync_api import sync_playwright,expect
def image(p,s='#canvas-a'):return p.locator(s).evaluate('c=>c.toDataURL()')
def pixel(p,x,y):return p.locator('#canvas-a').evaluate('(c,p)=>[...c.getContext("2d").getImageData(...p,1,1).data]',[x,y])
def coords(p,x,y):
    c=p.locator('#canvas-a');c.scroll_into_view_if_needed();b=c.bounding_box();return b['x']+b['width']*x,b['y']+b['height']*y
def tap(p,x,y):p.mouse.click(*coords(p,x,y))
def drag(p,points):
    xy=[coords(p,x,y) for x,y in points];p.mouse.move(*xy[0]);p.mouse.down()
    for q in xy[1:]:p.mouse.move(*q,steps=8)
    p.mouse.up()
def select(p,q,v):p.locator(q).select_option(v)
def change(p,q,v):
    p.locator(q).evaluate('(e,v)=>{e.value=v;e.dispatchEvent(new Event("input",{bubbles:true}));e.dispatchEvent(new Event("change",{bubbles:true}));}',str(v))
def run(p):
    p.goto(os.getenv('SCULPT_URL','http://127.0.0.1:4196/') + "#taller/pintura")
    change(p,'#width',35);tap(p,.25,.25)
    original=image(p);p.locator('[data-paint-tool=clone]').click();tap(p,.25,.25)
    assert image(p)==original
    tap(p,.7,.25);assert pixel(p,358,128)[3]>180
    clone=image(p);p.locator('#undo').click();assert image(p)==original
    p.locator('#redo').click();assert image(p)==clone
    p.locator('#shape-picker').click();p.locator('[data-paint-tool=pen]').click()
    for q in [(.2,.5),(.3,.15),(.7,.15),(.8,.5)]:tap(p,*q)
    assert image(p)==clone
    drag(p,[(.3,.15),(.32,.35)])
    p.locator('#paint-curve-apply').click();curve=image(p);assert curve!=clone
    p.locator('#paint-select').click();select(p,'#paint-region-kind','lasso')
    drag(p,[(.12,.12),(.40,.12),(.40,.4),(.12,.4),(.12,.12)])
    expect(p.locator('#paint-region-copy')).to_be_enabled()
    change(p,'#paint-region-stretch',150);change(p,'#paint-region-shear',40)
    before_flip=image(p);assert before_flip!=curve
    p.locator('#paint-region-flip-x').click();affine=image(p);assert affine!=before_flip
    p.locator('#undo').click();assert image(p)==before_flip
    p.locator('#redo').click();assert image(p)==affine
    p.locator('#paint-layers summary').click();p.locator('#paint-layer-add').click()
    p.locator('#paint-layers summary').click();p.locator('#brush').click();tap(p,.65,.8)
    layered=image(p);p.locator('#paint-layers summary').click();p.locator('#paint-layer-merge').click()
    expect(p.locator('#paint-layer-count')).to_have_text('1');assert image(p)==layered
    p.reload();assert image(p)==layered
    p.locator('#undo').click();expect(p.locator('#paint-layer-count')).to_have_text('2')
    p.locator('#redo').click();assert image(p)==layered
    # B only vector, resolution is rebuilt, not merely resized.
    p.locator('#select-b').click();p.locator('#brush').click()
    c=p.locator('#canvas-b');c.scroll_into_view_if_needed();b=c.bounding_box();c.click(position={'x':b['width']*.5,'y':b['height']*.5})
    assert c.evaluate('c=>c.getContext("2d").getImageData(256,256,1,1).data[3]')>0
    p.locator('#join').click();select(p,'#paint-export-source','b');select(p,'#paint-export-size','2048')
    with p.expect_download() as dl:p.locator('#paint-export').click()
    out=Image.open(io.BytesIO(dl.value.path().read_bytes())).convert('RGBA')
    assert out.size==(2048,2048) and out.getpixel((0,0))[3]==0 and out.getpixel((1024,1024))[3]>0
    select(p,'#paint-export-background','paper')
    with p.expect_download() as dl:p.locator('#paint-export').click()
    out=Image.open(io.BytesIO(dl.value.path().read_bytes())).convert('RGBA');assert out.getpixel((0,0))==(255,253,248,255)
    assert p.evaluate('document.documentElement.scrollWidth<=innerWidth')
    print('OK advanced',p.viewport_size,flush=True)
with sync_playwright() as pw:
    opts={'args':['--no-sandbox','--no-proxy-server','--enable-unsafe-swiftshader','--use-gl=angle','--use-angle=swiftshader','--disable-accelerated-2d-canvas']}
    if os.getenv('SCULPT_BROWSER'):opts['executable_path']=os.environ['SCULPT_BROWSER']
    browser=pw.chromium.launch(**opts)
    for mobile in [False,True]:
        p=browser.new_page(viewport={'width':390 if mobile else 1440,'height':844 if mobile else 980},has_touch=mobile,is_mobile=mobile,accept_downloads=True)
        errors=[];p.on('pageerror',lambda e:errors.append(str(e)));run(p);assert not errors,errors;p.close()
    browser.close()
