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
        click('[data-tool=region]');click('[data-region-mode=extrude]');canvas.scroll_into_view_if_needed()
        box=canvas.bounding_box();x=box['x']+box['width']/2;y=box['y']+box['height']/2
        page.mouse.click(x,y);page.locator('#region-pull').wait_for()
        assert page.locator('#region-pull').is_enabled()
        assert saved()==original
        click('#region-pull');assert saved()!=original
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
        print('OK',width,height,flush=True);page.close()
    browser.close()
