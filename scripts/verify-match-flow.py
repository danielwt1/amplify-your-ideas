"""Validate the local room setup and truthful online-unavailable states."""
import os
from playwright.sync_api import sync_playwright
URL=os.getenv('SCULPT_URL','http://127.0.0.1:4196/')
with sync_playwright() as w:
    b=w.chromium.launch(executable_path=os.getenv('SCULPT_BROWSER'),args=['--no-sandbox','--no-proxy-server','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader'])
    for width,height in [(1440,900),(390,844),(320,568)]:
        p=b.new_page(viewport={'width':width,'height':height},is_mobile=width<500,has_touch=width<500)
        errors=[];p.on('pageerror',lambda e:errors.append(str(e)))
        p.goto(URL)
        p.locator('#game-new').wait_for()
        p.evaluate("localStorage.setItem('shadowverse-painting-draft-v1','{\"test\":true}')")
        p.wait_for_timeout(220)
        if width==1440:p.screenshot(path='/tmp/match-home.png')
        p.locator('#game-new').click()
        p.locator('input[name=match-mode][value=sculpt]').check()
        p.locator('input[name=match-capacity][value="4"]').check()
        p.locator('input[name=match-privacy][value=public]').check()
        p.locator('#game-match-blind').uncheck()
        p.reload()
        assert p.locator('input[name=match-mode][value=sculpt]').is_checked()
        assert p.locator('input[name=match-capacity][value="4"]').is_checked()
        assert not p.locator('#game-match-blind').is_checked()
        assert p.evaluate('document.querySelector(".game-shell").scrollWidth <= innerWidth+1')
        p.wait_for_timeout(220)
        if width in [1440,390]:p.screenshot(path=f'/tmp/match-setup-{width}.png')
        p.locator('#game-match-form button[type=submit]').click()
        p.locator('#game-lobby').wait_for()
        assert p.locator('.game-lobby-seat').count()==4
        assert p.locator('#game-lobby-mode').text_content()=='Escultura'
        assert p.locator('#game-lobby-privacy').text_content()=='Pública'
        assert p.locator('#game-lobby-blind').text_content()=='Aportes visibles'
        assert p.locator('#game-invite-link').input_value()==''
        assert p.get_by_role('button',name='Copiar',exact=True).is_disabled()
        assert p.get_by_role('button',name='Iniciar partida',exact=True).is_disabled()
        assert p.evaluate('document.querySelector(".game-shell").scrollWidth<=innerWidth+1')
        p.wait_for_timeout(220)
        if width in [1440,390]:p.screenshot(path=f'/tmp/match-lobby-{width}.png')
        p.locator('#game-lobby-back').click()
        assert p.locator('input[name=match-capacity][value="4"]').is_checked()
        p.locator('#game-match [data-game-back]').click();p.locator('#game-join').click()
        p.locator('#game-join-code').fill('invalid !')
        p.locator('#game-join-form button').click()
        assert p.locator('#game-join-code').get_attribute('aria-invalid')=='true'
        p.locator('#game-join-code').fill(URL+'#unirse?codigo=abc123')
        p.locator('#game-join-form button').click()
        assert p.locator('#game-join-code').input_value()=='ABC123'
        assert 'No se puede verificar' in p.locator('#game-join-status').text_content()
        p.goto(URL+'#unirse?codigo=abc123')
        assert p.locator('#game-join-code').input_value()=='ABC123'
        assert p.evaluate("localStorage.getItem('shadowverse-painting-draft-v1')")=='{"test":true}'
        assert not errors,errors
        print(width,'setup, lobby, invite and persistence OK',flush=True)
        p.close()
    b.close()
