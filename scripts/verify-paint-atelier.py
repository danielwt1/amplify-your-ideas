"""Check camera distance, independent A/B drafts and decorative scene."""
import os
from playwright.sync_api import sync_playwright
URL=os.getenv('SCULPT_URL','http://127.0.0.1:4196/')
with sync_playwright() as w:
    b=w.chromium.launch(executable_path=os.getenv('SCULPT_BROWSER'),args=['--no-sandbox','--no-proxy-server','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader'])
    for width,height in [(1440,900),(390,844),(320,568)]:
        p=b.new_page(viewport={'width':width,'height':height},is_mobile=width<500,has_touch=width<500)
        errors=[];p.on('pageerror',lambda e:errors.append(str(e)))
        p.goto(URL+'#taller/pintura')
        c=p.locator('#canvas-a');c.wait_for()
        assert not p.locator('#sculpt-tab').count()
        assert p.locator('#studio-mode-label').text_content()=='Pintura local'
        p.wait_for_timeout(300)
        original=c.evaluate('(c)=>c.toDataURL()')
        box=c.bounding_box()
        vp=p.locator('#canvas-a').locator('..')
        full=vp.bounding_box()['width']
        assert full>200
        assert p.evaluate('document.documentElement.scrollWidth <= innerWidth+1')
        if width==1440: p.screenshot(path='/tmp/atelier-full.png')
        p.locator('#paint-zoom-out').click();p.locator('#paint-zoom-out').click()
        assert p.locator('#paint-zoom-reset').text_content()=='50%'
        far=vp.bounding_box()['width']
        assert .48<far/full<.52,(far,full)
        assert c.evaluate('(c)=>c.toDataURL()')==original
        if width==1440:
            p.wait_for_timeout(300);p.screenshot(path='/tmp/atelier-far.png')
        p.locator('#paint-zoom-reset').click();p.locator('#paint-zoom-in').click();p.locator('#paint-zoom-in').click()
        assert p.locator('#paint-zoom-reset').text_content()=='150%'
        assert abs(c.bounding_box()['width']/full-1.5)<.01
        assert c.evaluate('(c)=>c.toDataURL()')==original
        p.locator('#paint-zoom-reset').click();p.locator('#paint-zoom-out').click()
        c.scroll_into_view_if_needed();r=c.bounding_box()
        p.mouse.move(r['x']+r['width']*.35,r['y']+r['height']*.5);p.mouse.down()
        p.mouse.move(r['x']+r['width']*.65,r['y']+r['height']*.5,steps=6);p.mouse.up()
        assert c.evaluate('(c)=>c.getContext("2d").getImageData(256,256,1,1).data[3]') > 0
        after=c.evaluate('(c)=>c.toDataURL()')
        p.locator('#paint-zoom-reset').click();assert c.evaluate('(c)=>c.toDataURL()')==after
        p.locator('#select-b').click();assert p.locator('#paint-zoom-reset').text_content()=='100%'
        p.locator('#select-a').click();assert c.evaluate('(c)=>c.toDataURL()')==after
        if width==390: p.screenshot(path='/tmp/atelier-mobile.png')
        print(width,'full/far',full,far,flush=True)
        assert not errors,errors
        p.close()
    b.close()
print('painting camera OK',flush=True)
