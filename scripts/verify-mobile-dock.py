"""Exercise the mobile workspace with real touch events and persisted geometry.
Run against a Vite build with Chromium and WebGL enabled.
SCULPT_URL=http://127.0.0.1:4196 SCULPT_BROWSER=/path/to/chromium python scripts/verify-mobile-dock.py
"""
import os, json
from playwright.sync_api import sync_playwright
URL=os.environ.get('SCULPT_URL','http://127.0.0.1:4196')
with sync_playwright() as w:
    browser=w.chromium.launch(executable_path=os.environ.get('SCULPT_BROWSER'),args=['--no-sandbox','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader'])
    for width,height in [(360,800),(390,844),(430,932),(844,390)]:
        page=browser.new_page(viewport={'width':width,'height':height},has_touch=True,is_mobile=True)
        errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
        page.goto(URL+'#taller/escultura')
        canvas=page.locator('#viewer canvas');canvas.wait_for()
        dock=page.locator('#sculpt-mobile-dock');dock.wait_for()
        def drawer(name):
            tab=dock.locator('[data-mobile-panel="'+name+'"]')
            if tab.get_attribute('aria-expanded')!='true':tab.tap()
        def tap(selector,name):
            drawer(name);page.locator(selector).tap()
        assert page.evaluate('document.documentElement.scrollWidth <= innerWidth')
        page.wait_for_function("document.querySelector('#sculpt-live-pane').style.getPropertyValue('--sculpt-viewport-height') !== ''")
        if height>=800:
            assert canvas.bounding_box()['y']+canvas.bounding_box()['height'] <= dock.bounding_box()['y']+2

        for ctrl in dock.locator('button:visible').all():
            box=ctrl.bounding_box();assert box['width']>=44 and box['height']>=44
        tap('[data-shape=cube]','add');tap('#front-view','view')
        drawer('objects')
        dock.get_by_role('button',name='Mover',exact=True).tap()
        assert page.locator('[data-tool=translate]').get_attribute('aria-pressed')=='true'
        saved=lambda:json.loads(page.evaluate("localStorage.getItem('shadowverse-sculptor-A-v1')"))
        original=saved()
        canvas.scroll_into_view_if_needed()
        cdp=page.context.new_cdp_session(page)
        def event(kind,points):
            cdp.send('Input.dispatchTouchEvent',{'type':kind,'touchPoints':[{'id':i,'x':x,'y':y}for i,x,y in points]})
        rect=canvas.bounding_box();cx=rect['x']+rect['width']/2;cy=rect['y']+rect['height']/2
        # Offset from the central gizmo to drag the solid itself.
        for dx,dy in [(25,25),(-25,25),(30,-30),(-30,-30)]:
            x,y=cx+dx,cy+dy
            event('touchStart',[(1,x,y)])
            for step in range(1,7):
                event('touchMove',[(1,x+step*5,y+step*2)]);page.wait_for_timeout(25)
            event('touchEnd',[]);page.wait_for_timeout(100)
            if saved()!=original:break
        assert saved()!=original,'direct translation did not change persisted pose'
        dock.locator('[data-mobile-command="#sculpt-undo"]').tap()
        assert saved()==original,'undo must restore the full pre-gesture project'
        drawer('objects')
        obj=page.locator('#sculpt-object-panel .object-row').first
        obj.locator('[data-object-flag=locked]').tap()
        assert obj.locator('.object-select').is_disabled()
        assert saved()==original,'locking must not change geometry'
        obj.locator('[data-object-flag=hidden]').tap()
        assert obj.get_attribute('data-hidden')=='true'
        assert saved()==original,'hiding must not change geometry'
        page.locator('[data-clear-flag=hidden]').tap()
        page.locator('[data-clear-flag=locked]').tap()
        assert obj.locator('.object-select').is_enabled()
        obj.locator('.object-select').tap()
        assert saved()==original,'selecting must not change geometry'

        drawer('clay')
        dock.get_by_role('button',name='Tallar',exact=True).tap()
        page.locator('#mobile-brush-toggle').tap()
        slider=page.locator('[data-brush-source=clay-strength]')
        slider.fill('0.55')
        assert page.locator('#clay-strength').input_value()=='0.55'
        assert saved()==original,'brush settings must not edit geometry'
        page.locator('#mobile-brush-toggle').tap()
        assert page.locator('#sculpt-toolbar').is_hidden()
        drawer('clay')
        assert page.locator('#clay-radius').is_visible()
        dock.locator('#mobile-full-tools').tap()
        assert dock.is_hidden()
        assert page.locator('#sculpt-toolbar').is_visible()
        page.locator('#mobile-compact-tools').tap()
        assert dock.is_visible()
        assert not errors,errors
        print('OK',width,height,flush=True)
        page.close()
    browser.close()
