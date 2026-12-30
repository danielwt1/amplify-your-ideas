"""Live Amplify acceptance: independent browser contexts, two/three/four sculptors.
Run the local Amplify stack with all migrations and Vite before this script."""
import os, hashlib
from urllib.parse import urlparse
from playwright.sync_api import expect, sync_playwright

url = os.environ.get('SCULPT_URL', 'http://localhost:5173/')
host_name=urlparse(url).hostname
# Explicit opt-in to create disposable QA rooms on a deployed Amplify preview.
assert host_name in ('localhost', '127.0.0.1', '::1') or (
    os.getenv('SHADOWVERSE_QA_ALLOW_REMOTE')=='1' and
    urlparse(url).scheme=='https' and host_name=='preview-brky--shadowverse.amplify.app')
url=url.rstrip('/')+'/'
def key(page, mode):
    return page.evaluate("""mode => {
        const s = JSON.parse(sessionStorage.getItem('shadowverse-online-room-v1'));
        const slot = document.querySelector('#studio-mode-label').dataset.slot;
        return 'shadowverse-'+mode+'-round:'+s.id+':1:'+slot;
    }""", mode)

def local(page, mode):
    return page.evaluate("k => localStorage.getItem(k)", key(page, mode))

def add(page, mode, i, extra=False):
    if mode == 'paint':
        canvas = page.get_by_label('Mi lienzo de pintura')
        box = canvas.bounding_box()
        page.locator('#color').fill(['#dd2222','#2266dd','#339944','#8844cc'][i])
        canvas.click(position={'x': box['width']*(80+i*100)/512,
                               'y': box['height']*(300 if extra else 100)/512})
    else:
        shape = 'torus' if extra else ['sphere','cube','cone','cylinder'][i]
        page.locator(f'[data-shape={shape}]').click()

def confirmed(page, mode):
    expect(page.locator(f'#online-{mode}-draft-sync')).to_contain_text('Borrador sincronizado', timeout=30000)
    expect(page.locator('#game-local')).to_have_text('Sala online conectada', timeout=30000)

def reveal_digest(page, mode, capacity):
    page.locator(f'#game-online-{mode}-mix').click(timeout=60000)
    expect(page.locator(f'#game-online-{mode}-gallery')).to_be_visible(timeout=90000)
    expect(page.locator(f'#game-online-{mode}-views button')).to_have_count(capacity+1, timeout=90000)
    if mode=='paint':
        return hashlib.sha256(page.locator('#game-online-paint-result').evaluate('c => c.toDataURL()').encode()).hexdigest()
    expect(page.locator('#game-online-sculpt-viewer canvas')).to_be_visible(timeout=30000)
    export=page.locator('#game-online-sculpt-export')
    expect(export).to_be_visible(timeout=90000)
    with page.expect_download() as event:
        export.click()
    return hashlib.sha256(event.value.path().read_bytes()).hexdigest()

with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path=os.environ.get('SCULPT_BROWSER'),
        args=['--no-sandbox','--enable-unsafe-swiftshader','--use-angle=swiftshader'])
    for mode in ('sculpt',):
        for capacity in (2,3,4):
            contexts = [browser.new_context(viewport={'width':1440,'height':900}) for _ in range(capacity)]
            pages = [context.new_page() for context in contexts]
            host = pages[0]
            host.goto(url+'#nueva-partida')
            assert host.locator('input[name=match-mode]').count()==0
            host.locator(f'input[name=match-capacity][value="{capacity}"]').check()
            host.get_by_role('button',name='Crear sala',exact=True).click()
            host.get_by_label('Tu apodo').fill('Host draft test')
            host.get_by_role('button',name='Crear sin cuenta').click()
            expect(host.locator('#game-invite-link')).not_to_have_value('')
            invite = host.locator('#game-invite-link').input_value()
            for index,page in enumerate(pages[1:]):
                page.goto(invite)
                page.get_by_label("Tu apodo").fill(f"Escultor {index+1}")
                page.get_by_role("button",name="Entrar sin cuenta").click()
                expect(page).to_have_url(url+'#sala',timeout=15000)
            for i,page in enumerate(pages):
                expect(page.locator(f'#online-{mode}-submit')).to_be_visible(timeout=30000)
                if mode=='sculpt': expect(page.locator('#viewer canvas')).to_be_visible(timeout=20000)
                add(page,mode,i)
                confirmed(page,mode)
            distinct = [local(page,mode) for page in pages]
            assert len(set(distinct))==capacity
            # Disconnected edit must remain local and be uploaded after reconnection.
            contexts[0].set_offline(True)
            expect(host.locator('#studio-lobby-connectivity')).to_have_attribute('data-state','offline',timeout=20000)
            expect(host.locator(f'#online-{mode}-submit')).to_be_disabled()
            add(host,mode,0,True)
            expect(host.locator(f'#online-{mode}-draft-sync')).to_contain_text('pendiente',timeout=20000)
            pending=local(host,mode)
            assert pending!=distinct[0]
            contexts[0].set_offline(False)
            confirmed(host,mode)
            assert local(host,mode)==pending
            # Simulate missing browser draft, retaining only the participant's
            # session identity. Server must restore the full editable project.
            for i,page in enumerate(pages):
                stored = pending if i==0 else distinct[i]
                draft_key=key(page,mode)
                page.evaluate("""key => { localStorage.removeItem(key);
                    localStorage.removeItem(key+':sync-v1'); }""", draft_key)
                page.reload()
                expect(page.locator(f'#online-{mode}-draft-sync')).to_contain_text('Borrador recuperado',timeout=30000)
                assert local(page,mode)==stored
                confirmed(page,mode)
            # Other participants still cannot see originals; sealing reveals
            # the room only after everyone has actually delivered.
            for page in pages:
                assert page.locator(f'#game-online-{mode}-gallery').is_hidden()
                page.locator(f'#online-{mode}-submit').click()
            for page in pages:
                expect(page.locator(f'#game-online-{mode}-mix')).to_be_visible(timeout=30000)
            hashes=[reveal_digest(page,mode,capacity) for page in pages]
            assert len(set(hashes))==1, hashes
            host.locator('#game-next-round').click()
            for page in pages:
                expect(page.locator(f'#online-{mode}-submit')).to_be_visible(timeout=45000)
                expect(page.locator('#studio-mode-label')).to_contain_text('Ronda 2')
                expect(page.locator(f'#online-{mode}-actions')).to_contain_text(f'0/{capacity}')
                page.locator(f'#online-{mode}-history').click()
                expect(page.locator('#game-round-history')).to_have_value('1')
                assert reveal_digest(page,mode,capacity)==hashes[0]
                page.locator('#game-round-history').select_option('2')
                expect(page.locator(f'#online-{mode}-submit')).to_be_visible(timeout=30000)
            for context in contexts: context.close()
            print(f'{mode} {capacity}: private drafts, offline recovery, sealed identical result, fresh round and immutable history',flush=True)
    browser.close()
