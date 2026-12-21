#!/usr/bin/env python3
"""Verify expressive brushes, alpha, zoom/pan and persistence in Chromium."""
import os
from pathlib import Path
from playwright.sync_api import sync_playwright, expect

ORIGIN = os.getenv('SCULPT_URL', 'http://127.0.0.1:4196/')
ARTIFACTS = os.getenv('SCULPT_TEST_ARTIFACTS')

def pixels(page, selector='#canvas-a'):
    return page.locator(selector).evaluate('c=>c.toDataURL()')

def pixel(page, x, y, selector='#canvas-a'):
    return page.locator(selector).evaluate('(c,[x,y])=>[...c.getContext("2d").getImageData(x,y,1,1).data]',[x,y])

def range_value(page, selector, value):
    page.locator(selector).evaluate('(el,v)=>{el.value=v;el.dispatchEvent(new Event("input",{bubbles:true}));el.dispatchEvent(new Event("change",{bubbles:true}))}',str(value))

def draw(page, x, y, dx=0, dy=0, selector='#canvas-a', touch=False):
    canvas=page.locator(selector)
    canvas.scroll_into_view_if_needed()
    box=canvas.bounding_box()
    start=(box['x']+box['width']*x,box['y']+box['height']*y)
    if touch:
        page.touchscreen.tap(*start)
        return
    page.mouse.move(*start)
    page.mouse.down()
    if dx or dy: page.mouse.move(start[0]+box['width']*dx,start[1]+box['height']*dy,steps=12)
    page.mouse.up()

def run(page,mobile):
    page.goto(ORIGIN + "#taller/pintura")
    canvas=page.locator('#canvas-a')
    expect(canvas).to_be_visible()
    canvas_box=canvas.bounding_box()
    print('Canvas',page.viewport_size,canvas_box,flush=True)
    assert canvas_box['width'] >= (350 if mobile else 540)
    page.locator('#paint-style').select_option('round')
    range_value(page,'#width',64)
    page.locator('#color').evaluate('(el)=>{el.value="#ff3300";el.dispatchEvent(new Event("change",{bubbles:true}))}')
    page.locator('#paint-advanced summary').click()
    range_value(page,'#paint-opacity',50)
    page.locator('#paint-advanced summary').click()
    draw(page,.25,.25,.15,0,touch=mobile)
    assert 126<=pixel(page,128,128)[3]<=129
    if not mobile:
        assert 126<=pixel(page,180,128)[3]<=129, 'stroke overlap must not compound opacity'
    normal=pixels(page)
    page.locator('#paint-style').select_option('soft')
    draw(page,.65,.25,touch=mobile)
    assert 0 < pixel(page,350,128)[3] < pixel(page,332,128)[3]
    soft=pixels(page)
    page.locator('#undo').click()
    assert pixels(page)==normal
    page.locator('#redo').click()
    assert pixels(page)==soft
    page.locator('#paint-style').select_option('pencil')
    draw(page,.25,.55,touch=mobile)
    assert pixel(page,128,282)[3]>0 and pixel(page,145,282)[3]==0
    page.locator('#paint-style').select_option('marker')
    draw(page,.65,.55,touch=mobile)
    assert pixel(page,332,282)[3]>0
    assert pixel(page,332,306)[3]==0
    # Pan never writes paint or history; zoom only changes the CSS view.
    # The stroke save is debounced by 250 ms; compare only committed drafts.
    page.wait_for_timeout(350)
    before=pixels(page)
    draft=page.evaluate('localStorage.getItem("shadowverse-painting-draft-v1")')
    page.locator('#paint-zoom-in').click()
    page.locator('#paint-zoom-in').click()
    page.locator('#paint-pan').click()
    node=page.locator('.paint-viewport').first
    box=node.bounding_box()
    assert node.evaluate('el=>el.scrollWidth>el.clientWidth')
    node.scroll_into_view_if_needed()
    box=node.bounding_box()
    initial=node.evaluate('el=>el.scrollLeft')
    page.mouse.move(box['x']+box['width']*.65,box['y']+box['height']*.5)
    page.mouse.down();page.mouse.move(box['x']+box['width']*.25,box['y']+box['height']*.5,steps=8);page.mouse.up()
    assert node.evaluate('el=>el.scrollLeft') > initial
    assert pixels(page)==before
    assert page.evaluate('localStorage.getItem("shadowverse-painting-draft-v1")')==draft
    page.locator('#paint-zoom-reset').click()
    page.locator('#brush').click()
    if not mobile:
        # Chromium pen emulation exercises actual pointer capture and pressure.
        page.locator('#paint-style').select_option('round')
        canvas.scroll_into_view_if_needed(); box=canvas.bounding_box()
        cdp=page.context.new_cdp_session(page)
        for x,force in [(.2,.2),(.8,.9)]:
            args={'x':box['x']+box['width']*x,'y':box['y']+box['height']*.8,'button':'left','pointerType':'pen','clickCount':1}
            cdp.send('Input.dispatchMouseEvent',{'type':'mousePressed',**args,'buttons':1,'force':force})
            cdp.send('Input.dispatchMouseEvent',{'type':'mouseReleased',**args,'buttons':0,'force':0})
        assert pixel(page,120,410)[3]==0 and pixel(page,428,410)[3]>0
        page.locator('#undo').click();page.locator('#undo').click()
        assert pixels(page)==before
        page.locator('#paint-style').select_option('marker')
    page.locator('#select-b').click()
    draw(page,.5,.5,selector='#canvas-b',touch=mobile)
    assert pixels(page)==before
    page.locator('#join').click()
    expect(page.locator('#mixed-painting')).to_be_visible()
    merged=pixels(page,'#mixed-painting')
    page.reload()
    assert pixels(page)==before
    assert pixels(page,'#mixed-painting')==merged
    expect(page.locator('#paint-style')).to_have_value('marker')
    expect(page.locator('#paint-opacity')).to_have_value('50')
    page.locator('#paint-advanced summary').click()
    assert page.locator('#paint-palette button').count()>=5
    assert page.evaluate('document.documentElement.scrollWidth<=innerWidth')
    if ARTIFACTS:
        Path(ARTIFACTS).mkdir(parents=True,exist_ok=True)
        page.screenshot(path=str(Path(ARTIFACTS)/f'paint-{page.viewport_size["width"]}.png'),full_page=True)
    page.locator('#paint-advanced summary').click()
    # Fill on source B only, with configurable tolerance.
    page.locator('#select-b').click()
    page.locator('[data-paint-tool=fill]').click()
    page.locator('#paint-advanced summary').click()
    range_value(page,'#paint-tolerance',0)
    range_value(page,'#paint-opacity',25)
    page.locator('#paint-advanced summary').click()
    draw(page,.1,.1,selector='#canvas-b',touch=mobile)
    assert 63<=pixel(page,50,50,'#canvas-b')[3]<=65
    assert pixels(page)==before
    print('OK', 'mobile' if mobile else 'desktop', 'styles, alpha, undo/redo, pan, zoom, A/B, merge, reload, palette, tolerance',flush=True)

with sync_playwright() as p:
    opts={'args':['--no-sandbox','--no-proxy-server','--enable-unsafe-swiftshader','--use-gl=angle','--use-angle=swiftshader']}
    if os.getenv('SCULPT_BROWSER'):opts['executable_path']=os.environ['SCULPT_BROWSER']
    browser=p.chromium.launch(**opts)
    for mobile in [False,True]:
        page=browser.new_page(viewport={'width':390 if mobile else 1440,'height':844 if mobile else 980},has_touch=mobile,is_mobile=mobile)
        errors=[]
        page.on('pageerror',lambda err:errors.append(str(err)))
        run(page,mobile)
        assert not errors,errors
        page.close()
    browser.close()

