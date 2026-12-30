"""Mobile browser acceptance for real touch navigation without clay edits.

Run against a local or deployed build with WebGL enabled. Requires Playwright.
"""
from playwright.sync_api import sync_playwright
import os

URL=os.environ.get('SCULPT_URL','http://127.0.0.1:4196')
with sync_playwright() as w:
    browser=w.chromium.launch(executable_path=os.environ.get('SCULPT_BROWSER'),args=['--no-sandbox','--no-proxy-server','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader'])
    page=browser.new_page(viewport={'width':390,'height':844},is_mobile=True,has_touch=True)
    errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
    page.goto(URL+'#taller/escultura')
    canvas=page.locator('#viewer canvas');canvas.wait_for()
    def drawer(name):
        tab=page.locator('[data-mobile-panel='+name+']')
        if tab.get_attribute('aria-expanded')!='true':tab.tap()
    def tap(selector,name):
        drawer(name);page.locator(selector).tap()
    tap('[data-shape=cube]','add')
    tap('#sculpt-hands','clay')
    assert not page.locator('#hand-two-finger').is_checked()
    assert page.locator('#sculpt-touch-guide').is_visible()
    assert page.evaluate('document.documentElement.scrollWidth <= innerWidth')
    tap('#front-view','view');canvas.scroll_into_view_if_needed()
    page.wait_for_timeout(200)
    box=canvas.bounding_box()
    assert box['height']>=300
    print('viewport',box,flush=True)
    def center():
        b=canvas.bounding_box();return b['x']+b['width']/2,b['y']+b['height']*.45
    x,y=center()
    cdp=page.context.new_cdp_session(page)
    saved=lambda:page.evaluate("localStorage.getItem('shadowverse-sculptor-A-v1')")
    base=saved()
    assert base
    def touch(kind,points):
        cdp.send('Input.dispatchTouchEvent',{'type':kind,'touchPoints':[{'id':i,'x':a,'y':b} for i,a,b in points]})
    def drag(start,end):
        touch('touchStart',start);page.wait_for_timeout(80)
        for step in range(1,6):
            t=step/5
            touch('touchMove',[(i,a+(c-a)*t,b+(d-b)*t) for (i,a,b),(_,c,d) in zip(start,end)])
            page.wait_for_timeout(25)
        touch('touchEnd',[]);page.wait_for_timeout(350)
    def verify_camera(start,end,label):
        before=canvas.screenshot()
        drag(start,end)
        assert canvas.screenshot()!=before,label+' did not change the rendered camera'
        assert saved()==base,label+' unexpectedly edited sculpture'
        print(label,'OK',flush=True)
    verify_camera([(1,x-15,y),(2,x+15,y)],[(1,x+28,y+20),(2,x+58,y+20)],'hands: two-finger orbit')
    verify_camera([(1,x-22,y),(2,x+22,y)],[(1,x-55,y),(2,x+55,y)],'hands: pinch zoom')
    tap('#front-view','view');canvas.scroll_into_view_if_needed();box=canvas.bounding_box();x,y=center()
    verify_camera([(1,box['x']+22,y)],[(1,box['x']+70,y+28)],'hands: single-finger background orbit')
    tap('#sculpt-add','clay');tap('#front-view','view');canvas.scroll_into_view_if_needed();x,y=center()
    verify_camera([(1,x-15,y),(2,x+15,y)],[(1,x+15,y+22),(2,x+45,y+22)],'precision brush: two-finger orbit')
    # Ensure a real sculpting touch still creates an edit after navigation.
    tap('#front-view','view');canvas.scroll_into_view_if_needed();x,y=center()
    page.touchscreen.tap(x,y);page.wait_for_timeout(400)
    assert saved()!=base,'one-finger brush no longer edits'
    page.locator('#sculpt-undo').tap();page.wait_for_timeout(200);assert saved()==base
    assert not errors,errors
    browser.close()
