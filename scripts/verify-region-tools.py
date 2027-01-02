"""Run with Chromium/WebGL: SCULPT_URL=http://127.0.0.1:4196 SCULPT_BROWSER=/path/chromium python scripts/verify-region-tools.py"""
import json, os
from playwright.sync_api import sync_playwright
URL=os.environ.get('SCULPT_URL','http://127.0.0.1:4196')
with sync_playwright() as p:
    browser=p.chromium.launch(executable_path=os.environ.get('SCULPT_BROWSER'),args=['--no-sandbox','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader'])
    for width,height,mobile in [(1440,980,False),(390,844,True)]:
        page=browser.new_page(viewport={'width':width,'height':height},has_touch=mobile,is_mobile=mobile)
        errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
        page.goto(URL+'#taller/escultura')
        canvas=page.locator('#viewer canvas');canvas.wait_for()
        def click(selector):page.locator(selector).click()
        def saved():return page.evaluate("localStorage.getItem('shadowverse-sculptor-A-v1')")
        click('[data-shape=cube]');click('#front-view');original=saved()
        click('[data-tool=region]');click('#face-editor [data-region-mode=extrude]');canvas.scroll_into_view_if_needed()
        box=canvas.bounding_box();x=box['x']+box['width']/2;y=box['y']+box['height']/2
        (page.touchscreen.tap(x,y) if mobile else page.mouse.click(x,y));page.locator('#region-pull').wait_for()
        assert page.locator('#region-pull').is_enabled()
        assert saved()==original
        hud=page.locator('.region-manipulator')
        assert hud.is_visible()
        plus=hud.locator('[data-region-handle="1"]')
        minus=hud.locator('[data-region-handle="-1"]')
        assert plus.get_attribute('aria-label')=='Extraer' and minus.get_attribute('aria-label')=='Hundir'
        for handle in [plus,minus]:
            h=handle.bounding_box()
            assert h['width']>=44 and h['height']>=44
            assert h['x']>=box['x'] and h['x']+h['width']<=box['x']+box['width']
        if mobile:
            assert page.locator('#region-mobile-actions').is_visible()
            plus.tap()
        else:
            h=plus.bounding_box();px=h['x']+h['width']/2;py=h['y']+h['height']/2
            page.mouse.move(px,py);page.mouse.down()
            assert saved()==original
            assert 'Vista previa' in hud.locator('.region-axis-caption').text_content()
            page.mouse.up()
        assert saved()!=original
        assert not hud.is_visible()

        click('#sculpt-undo');assert saved()==original
        click('#scale-larger');assert saved()!=original
        click('#sculpt-undo');assert saved()==original
        click('[data-shape=sphere]');click('#sculpt-select-all')
        assert page.locator('[data-boolean-action=union]').is_enabled()
        click('[data-boolean-action=union]')
        if page.locator('#boolean-confirm').is_enabled():
            click('#boolean-confirm')
            assert page.locator('#sculpt-selection-count').text_content().strip()=='1 pieza'
        else:
            click('#boolean-cancel')
        assert not errors,errors
        print('OK',width,height,'canvas',box['width'],box['height'],flush=True);page.close()
    browser.close()
