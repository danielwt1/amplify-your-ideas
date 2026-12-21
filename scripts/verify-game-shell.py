"""Browser regression for the menu and both independent local drafts."""
import os
from playwright.sync_api import sync_playwright
URL = os.getenv('SCULPT_URL','http://127.0.0.1:4196/')
with sync_playwright() as w:
    browser=w.chromium.launch(executable_path=os.getenv('SCULPT_BROWSER'),args=['--no-sandbox','--no-proxy-server','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader'])
    page=browser.new_page(viewport={'width':1440,'height':900})
    errors=[]
    page.on('pageerror', lambda e: errors.append(str(e)))
    page.goto(URL)
    page.locator('#game-new').wait_for()
    assert not page.locator('#game-continue').is_visible()
    page.wait_for_timeout(250)
    page.screenshot(path='/tmp/shadowverse-menu.png')
    page.locator('#game-free').click()
    page.locator('[data-game-mode=paint]').click()
    canvas=page.locator('#canvas-a')
    canvas.wait_for()
    box=canvas.bounding_box()
    print('desktop paint',box,flush=True)
    page.mouse.move(box['x']+box['width']*.35, box['y']+box['height']*.35);page.mouse.down()
    page.mouse.move(box['x']+box['width']*.65, box['y']+box['height']*.65,steps=12);page.mouse.up()
    key='shadowverse-painting-draft-v1'
    page.wait_for_function(f'localStorage.getItem("{key}")!==null')
    original=page.evaluate(f'localStorage.getItem("{key}")')
    page.locator('#game-menu-button').click();page.locator('#game-continue').click()
    canvas.wait_for()
    assert page.evaluate(f'localStorage.getItem("{key}")')==original
    page.locator('#game-menu-button').click();page.locator('#game-free').click();page.locator('[data-game-mode=sculpt]').click()
    page.locator('#viewer canvas').wait_for()
    page.wait_for_function("!document.querySelector('#sculpt').inert")
    page.locator('[data-shape=cylinder]').click()
    key3='shadowverse-sculptor-A-v1'
    page.wait_for_function(f'localStorage.getItem("{key3}")!==null')
    original3=page.evaluate(f'localStorage.getItem("{key3}")')
    page.locator('#game-menu-button').click();page.locator('#game-continue').click()
    page.locator('#viewer canvas').wait_for()
    assert page.evaluate(f'localStorage.getItem("{key3}")')==original3
    page.locator('#game-menu-button').click();page.locator('#game-settings').click()
    page.locator('#game-reduce-motion').check();page.locator('#game-high-contrast').check()
    page.reload();page.locator('#game-high-contrast').wait_for()
    assert page.locator('#game-high-contrast').is_checked() and page.locator('#game-reduce-motion').is_checked()
    page.keyboard.press('Escape');page.locator('#game-new').wait_for()
    assert not errors,errors
    for width,height in [(390,844),(320,568)]:
        mobile=browser.new_page(viewport={'width':width,'height':height},is_mobile=True,has_touch=True)
        mobile.goto(URL);mobile.locator('#game-new').wait_for()
        assert mobile.evaluate('document.querySelector(".game-shell").scrollWidth <= innerWidth')
        mobile.wait_for_timeout(250)
        mobile.screenshot(path=f'/tmp/shadowverse-menu-{width}.png')
        mobile.locator('#game-free').tap();mobile.locator('[data-game-mode=paint]').tap()
        mobile.locator('#canvas-a').wait_for()
        print('mobile paint',width,mobile.locator('#canvas-a').bounding_box(),flush=True)
        mobile.close()
    browser.close()
print('game shell OK',flush=True)
