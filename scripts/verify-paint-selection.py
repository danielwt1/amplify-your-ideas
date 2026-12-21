#!/usr/bin/env python3
import os
from pathlib import Path
from playwright.sync_api import sync_playwright,expect
ORIGIN=os.getenv('SCULPT_URL','http://127.0.0.1:4196/')
def pixels(page,selector='#canvas-a'):
    return page.locator(selector).evaluate('c=>c.toDataURL()')
def pixel(page,x,y,selector='#canvas-a'):
    return page.locator(selector).evaluate('(c,[x,y])=>[...c.getContext("2d").getImageData(x,y,1,1).data]',[x,y])
def drag(page,x1,y1,x2,y2,selector='#canvas-a',mobile=False):
    canvas=page.locator(selector);canvas.scroll_into_view_if_needed();b=canvas.bounding_box()
    a=(b['x']+b['width']*x1/512,b['y']+b['height']*y1/512)
    z=(b['x']+b['width']*x2/512,b['y']+b['height']*y2/512)
    if mobile:
        cdp=page.context.new_cdp_session(page)
        cdp.send('Input.dispatchTouchEvent',{'type':'touchStart','touchPoints':[{'x':a[0],'y':a[1],'id':1}]})
        for i in range(1,9):
            cdp.send('Input.dispatchTouchEvent',{'type':'touchMove','touchPoints':[{'x':a[0]+(z[0]-a[0])*i/8,'y':a[1]+(z[1]-a[1])*i/8,'id':1}]})
        cdp.send('Input.dispatchTouchEvent',{'type':'touchEnd','touchPoints':[]})
        cdp.detach()
    else:
        page.mouse.move(*a);page.mouse.down();page.mouse.move(*z,steps=10);page.mouse.up()
def select(page,coords,mobile):
    page.locator('#paint-select').click();drag(page,*coords,mobile=mobile)
    expect(page.locator('#paint-region-copy')).to_be_enabled()
def set_range(page,selector,value):
    page.locator(selector).evaluate('(el,v)=>{el.value=v;el.dispatchEvent(new Event("input",{bubbles:true}));el.dispatchEvent(new Event("change",{bubbles:true}))}',str(value))
def run(page,mobile):
    page.goto(ORIGIN + "#taller/pintura")
    page.locator('#shape-picker').click();page.locator('[data-paint-tool=rectangle]').click()
    page.locator('#solid-shapes').check()
    page.locator('#color').evaluate('(el)=>{el.value="#e44b22";el.dispatchEvent(new Event("change",{bubbles:true}))}')
    drag(page,70,85,155,130,mobile=mobile)
    assert pixel(page,110,100)==[228,75,34,255]
    before=pixels(page)
    select(page,(60,75,165,140),mobile)
    page.locator('#paint-region-duplicate').click()
    assert pixels(page)==before,'floating duplicate must not export'
    page.locator('#paint-region-cancel').click();assert pixels(page)==before
    select(page,(60,75,165,140),mobile)
    page.locator('#paint-region-copy').click()
    drag(page,110,100,280,240,mobile=mobile)
    moved=pixels(page)
    assert pixel(page,110,100)[3]==0 and pixel(page,280,240)[3]>0 and moved!=before
    expect(page.locator('#paint-region-copy')).to_be_enabled()
    page.locator('#undo').click();assert pixels(page)==before
    page.locator('#redo').click();assert pixels(page)==moved
    # Paste and duplicate both allow explicit placement directly on the canvas.
    page.locator('#paint-region-paste').click();assert pixels(page)==moved
    drag(page,125,115,122,112,mobile=mobile)
    pasted=pixels(page)
    assert pixel(page,122,112)[3]>0 and pixel(page,280,240)[3]>0 and pasted!=moved
    page.locator('#paint-region-duplicate').click();assert pixels(page)==pasted
    drag(page,420,360,420,360,mobile=mobile)
    duplicated=pixels(page)
    assert pixel(page,420,360)[3]>0 and pixel(page,122,112)[3]>0 and duplicated!=pasted
    # Copied region remains selected and can be adjusted until deselected.
    set_range(page,'#paint-region-scale',150);scaled=pixels(page);assert scaled!=duplicated
    set_range(page,'#paint-region-angle',90);rotated=pixels(page);assert rotated!=scaled
    page.locator('#undo').click();assert pixels(page)==scaled
    page.locator('#redo').click();assert pixels(page)==rotated
    # Rectangular resize handle also commits when released.
    page.locator('#paint-region-cancel').click() if page.locator('#paint-region-cancel').is_enabled() else None
    select(page,(65,65,185,155),mobile)
    drag(page,185,155,207,173,mobile=mobile)
    resized=pixels(page);assert resized!=rotated
    page.locator('#undo').click();assert pixels(page)==rotated
    page.locator('#redo').click();assert pixels(page)==resized
    if os.getenv('SCULPT_TEST_ARTIFACTS'):
        path=Path(os.environ['SCULPT_TEST_ARTIFACTS']);path.mkdir(parents=True,exist_ok=True)
        page.screenshot(path=str(path/f'selection-{page.viewport_size["width"]}.png'),full_page=True)
    print('canvas',page.locator('#canvas-a').bounding_box(),flush=True)
    page.locator('#select-b').click()
    expect(page.locator('#paint-region-paste')).to_be_disabled()
    page.locator('#brush').click();drag(page,260,260,265,265,selector='#canvas-b',mobile=mobile)
    other=pixels(page,'#canvas-b')
    page.locator('#join').click();expect(page.locator('#mixed-painting')).to_be_visible()
    merged=pixels(page,'#mixed-painting')
    page.reload();assert pixels(page)==resized and pixels(page,'#canvas-b')==other
    assert pixels(page,'#mixed-painting')==merged
    page.locator('#select-a').click();page.locator('#undo').click();assert pixels(page)==rotated
    page.locator('#redo').click();assert pixels(page)==resized
    assert pixels(page,'#canvas-b')==other
    assert page.evaluate('document.documentElement.scrollWidth<=innerWidth')
    print('OK selection', 'mobile' if mobile else 'desktop',flush=True)
with sync_playwright() as p:
    opts={'args':['--no-sandbox','--no-proxy-server','--enable-unsafe-swiftshader','--use-gl=angle','--use-angle=swiftshader']}
    if os.getenv('SCULPT_BROWSER'):opts['executable_path']=os.environ['SCULPT_BROWSER']
    browser=p.chromium.launch(**opts)
    for mobile in [False,True]:
        page=browser.new_page(viewport={'width':390 if mobile else 1440,'height':844 if mobile else 980},has_touch=mobile,is_mobile=mobile)
        errors=[];page.on('pageerror',lambda err:errors.append(str(err)))
        run(page,mobile);assert not errors,errors; page.close()
    browser.close()

