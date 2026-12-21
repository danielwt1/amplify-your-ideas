#!/usr/bin/env python3
"""Layer separation, visibility, order, opacity, locking, history and reload."""
import os
from pathlib import Path
from playwright.sync_api import sync_playwright, expect
ORIGIN=os.getenv('SCULPT_URL','http://127.0.0.1:4196/')
def pixel(page,selector='#canvas-a'):
    return page.locator(selector).evaluate('c=>[...c.getContext("2d").getImageData(256,256,1,1).data]')
def paint(page,color,selector='#canvas-a',mobile=False):
    page.locator('#color').evaluate('(el,v)=>{el.value=v;el.dispatchEvent(new Event("change",{bubbles:true}))}',color)
    canvas=page.locator(selector);canvas.scroll_into_view_if_needed();box=canvas.bounding_box()
    x,y=box['x']+box['width']/2,box['y']+box['height']/2
    if mobile:page.touchscreen.tap(x,y)
    else:page.mouse.click(x,y)
def panel(page,open=True):
    if page.locator('#paint-layers').evaluate('el=>el.open')!=open: page.locator('#paint-layers summary').click()
def run(page,mobile):
    page.goto(ORIGIN + "#taller/pintura")
    paint(page,'#0000ff',mobile=mobile)
    assert pixel(page)==[0,0,255,255]
    panel(page)
    page.locator('#paint-layer-add').click()
    page.locator('#paint-layer-name').fill('Detalle')
    page.locator('#paint-layer-name').press('Tab')
    panel(page,False)
    paint(page,'#ff0000',mobile=mobile)
    assert pixel(page)==[255,0,0,255]
    panel(page)
    page.get_by_role('button',name='Ocultar Detalle').click()
    assert pixel(page)==[0,0,255,255]
    page.get_by_role('button',name='Mostrar Detalle').click()
    page.locator('#paint-layer-opacity').evaluate('(el)=>{el.value=50;el.dispatchEvent(new Event("change",{bubbles:true}))}')
    assert pixel(page)==[128,0,127,255]
    page.locator('#paint-layer-down').click()
    assert pixel(page)==[0,0,255,255]
    panel(page,False)
    page.locator('#undo').click()
    assert pixel(page)==[128,0,127,255]
    page.locator('#redo').click()
    assert pixel(page)==[0,0,255,255]
    panel(page)
    page.locator('#paint-layer-up').click()
    page.get_by_role('button',name='Bloquear Detalle').click()
    panel(page,False)
    paint(page,'#00ff00',mobile=mobile)
    assert pixel(page)==[128,0,127,255]
    page.locator('#select-b').click()
    paint(page,'#00ff00','#canvas-b',mobile=mobile)
    assert pixel(page,'#canvas-b')==[0,255,0,255]
    page.locator('#join').click()
    result=page.locator('#mixed-painting').evaluate('c=>c.toDataURL()')
    page.reload()
    assert pixel(page)==[128,0,127,255] and pixel(page,'#canvas-b')==[0,255,0,255]
    assert page.locator('#mixed-painting').evaluate('c=>c.toDataURL()')==result
    panel(page)
    expect(page.get_by_role('button',name='Desbloquear Detalle')).to_be_visible()
    expect(page.locator('#paint-layer-name')).to_have_value('Detalle')
    assert page.evaluate('document.documentElement.scrollWidth<=innerWidth')
    if os.getenv('SCULPT_TEST_ARTIFACTS'):
        path=Path(os.environ['SCULPT_TEST_ARTIFACTS']);path.mkdir(parents=True,exist_ok=True)
        page.screenshot(path=str(path/f'layers-{page.viewport_size["width"]}.png'),full_page=True)
    page.locator('#paint-layer-delete').click()
    assert pixel(page)==[0,0,255,255]
    panel(page,False)
    page.locator('#undo').click()
    assert pixel(page)==[128,0,127,255]
    print('OK layers', 'mobile' if mobile else 'desktop',flush=True)
with sync_playwright() as p:
    opts={'args':['--no-sandbox','--no-proxy-server','--enable-unsafe-swiftshader','--use-gl=angle','--use-angle=swiftshader']}
    if os.getenv('SCULPT_BROWSER'):opts['executable_path']=os.environ['SCULPT_BROWSER']
    browser=p.chromium.launch(**opts)
    for mobile in [False,True]:
        page=browser.new_page(viewport={'width':390 if mobile else 1440,'height':844 if mobile else 980},has_touch=mobile,is_mobile=mobile)
        errors=[];page.on('pageerror',lambda err:errors.append(str(err)))
        run(page,mobile);assert not errors,errors
        page.close()
    browser.close()

