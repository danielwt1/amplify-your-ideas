"""Run against a Vite server, with SCULPT_BROWSER pointing at Chromium if needed."""
import os
from playwright.sync_api import sync_playwright, expect

def pixels(page, selector):
    return page.locator(selector).evaluate('c=>c.toDataURL()')

def models(page, author):
    return page.evaluate("a=>JSON.parse(localStorage.getItem('shadowverse-sculptor-'+a+'-v1')).pieces",author)

def verify(page):
    page.goto(os.getenv('SCULPT_URL','http://127.0.0.1:4205/')+'#taller/pintura')
    page.locator('#canvas-a').wait_for()
    def click(selector):
        page.locator(selector).click()
    blank=pixels(page,'#canvas-a')
    click('#select-b')
    click('#canvas-b')
    other=pixels(page,'#canvas-b')
    click('#select-a')
    click('#canvas-a')
    base=pixels(page,'#canvas-a')
    assert base!=blank
    click('[data-paint-tool=smudge]')
    canvas=page.locator('#canvas-a')
    canvas.scroll_into_view_if_needed()
    bounds=canvas.bounding_box()
    page.mouse.move(bounds['x']+bounds['width']*.35,bounds['y']+bounds['height']*.5)
    page.mouse.down()
    page.mouse.move(bounds['x']+bounds['width']*.65,bounds['y']+bounds['height']*.5)
    page.mouse.up()
    softened=pixels(page,'#canvas-a')
    assert softened!=base
    page.keyboard.press('Control+z')
    assert pixels(page,'#canvas-a')==base
    page.keyboard.press('Control+Shift+z')
    assert pixels(page,'#canvas-a')==softened
    click('#paint-layers summary')
    click('#paint-layer-add')
    click('#paint-layers summary')
    page.once('dialog',lambda d:d.dismiss())
    click('#paint-clear-all')
    assert pixels(page,'#canvas-a')==softened
    page.once('dialog',lambda d:d.accept())
    click('#paint-clear-all')
    assert pixels(page,'#canvas-a')==blank and pixels(page,'#canvas-b')==other
    click('#undo')
    expect(page.locator('#paint-layer-count')).to_have_text('2')
    assert pixels(page,'#canvas-a')==softened
    click('#redo')
    assert pixels(page,'#canvas-a')==blank
    click('#undo')
    page.wait_for_timeout(350)
    page.reload()
    page.locator('#canvas-a').wait_for()
    assert pixels(page,'#canvas-a')==softened
    assert page.evaluate('document.documentElement.scrollWidth<=innerWidth')
    page.evaluate("location.hash='#taller/escultura'")
    page.locator('#viewer canvas').wait_for()
    click('[data-shape=sphere]')
    click('[data-shape=cylinder]')
    original=models(page,'A')
    click('#work-b')
    click('[data-shape=cube]')
    other=models(page,'B')
    click('#work-a')
    page.once('dialog',lambda d:d.dismiss())
    click('#sculpt-clear-all')
    assert models(page,'A')==original
    page.once('dialog',lambda d:d.accept())
    click('#sculpt-clear-all')
    assert models(page,'A')==[] and models(page,'B')==other
    click('#sculpt-undo')
    assert models(page,'A')==original
    click('#sculpt-redo')
    assert models(page,'A')==[]
    assert page.evaluate('document.documentElement.scrollWidth<=innerWidth')
    print(page.viewport_size,'OK',bounds['width'],page.locator('#viewer canvas').bounding_box())

with sync_playwright() as pw:
    browser=pw.chromium.launch(executable_path=os.getenv('SCULPT_BROWSER'),args=['--enable-unsafe-swiftshader','--use-angle=swiftshader'])
    for w,h in [(1440,980),(390,844)]:
        page=browser.new_page(viewport={'width':w,'height':h},has_touch=w<500,is_mobile=w<500)
        page.set_default_timeout(6000)
        errors=[]
        page.on('pageerror',lambda e:errors.append(str(e)))
        verify(page)
        assert not errors,errors
        page.close()
    browser.close()
