"""Check private invitations and blind painting across independent browser contexts."""
import os
from urllib.parse import urlparse

from playwright.sync_api import expect, sync_playwright

url = os.environ.get('SCULPT_URL', 'http://localhost:5173/')
assert urlparse(url).hostname in ('localhost', '127.0.0.1', '::1'), 'Use the local Amplify stack.'


def create(host, capacity):
    host.goto(url + '#nueva-partida')
    host.locator(f'input[name=match-capacity][value="{capacity}"]').check()
    host.get_by_role('button', name='Crear sala', exact=True).click()
    host.get_by_label('Tu apodo').fill('Anfitrión')
    host.get_by_role('button', name='Crear sin cuenta').click()
    expect(host.locator('#game-invite-link')).not_to_have_value('')
    expect(host.locator('#game-lobby-free')).to_be_hidden()
    host.get_by_role('button', name='← Menú').click()
    host.get_by_role('button', name='Volver a mi partida').click()
    expect(host.locator('#game-invite-link')).not_to_have_value('')
    return host.locator('#game-invite-link').input_value()


def rgba(canvas, x, y):
    return canvas.evaluate('(canvas, [x,y]) => Array.from(canvas.getContext("2d").getImageData(x,y,1,1).data)', [x, y])


def mark(page, x, y, color):
    page.locator('#color').fill(color)
    canvas = page.get_by_label('Mi lienzo de pintura')
    width = canvas.bounding_box()['width']
    canvas.click(position={'x': width*x/512, 'y': width*y/512})
    assert rgba(canvas, x,y)[3] > 0


with sync_playwright() as playwright:
    browser = playwright.chromium.launch(executable_path=os.environ.get('SCULPT_BROWSER'), args=['--enable-unsafe-swiftshader','--use-angle=swiftshader'])
    for target, capacity in ((2, 2), (4, 4), (4, 3)):
        pages = [browser.new_page(viewport={'width': 1440 if i == 0 else 390, 'height': 900},
                                  is_mobile=i != 0, has_touch=i != 0) for i in range(capacity)]
        host, *guests = pages
        result_requests = []
        for page in pages:
            page.on('request', lambda request: result_requests.append(request.url) if '/rpc/shadowverse_paint_result' in request.url else None)
        local = None
        if capacity == 2:
            host.goto(url + '#taller/pintura')
            local_canvas = host.locator('#canvas-a')
            local_canvas.click()
            assert rgba(local_canvas, 256, 256)[3] > 0
            local = local_canvas.evaluate('(canvas) => canvas.toDataURL()')
        link = create(host, target)
        for index,guest in enumerate(guests):
            guest.goto(link)
            guest.get_by_label("Tu apodo").fill(f"Artista {index+1}")
            guest.get_by_role("button",name="Entrar sin cuenta").click()
            expect(guest).to_have_url(url + '#sala', timeout=15000)
            expect(guest.get_by_role('dialog')).to_have_count(0)
        if capacity < target:
            expect(host.locator('#game-lobby-capacity')).to_have_text(f'{capacity} de {target} plazas ocupadas', timeout=12000)
            host.get_by_role('button', name='Iniciar partida').click()
        for page in pages:
            expect(page.locator('#studio-mode-label')).to_contain_text('Pintura online', timeout=12000)
            expect(page.locator('.paint-atelier-room')).to_be_visible()
            expect(page.locator('#paint-style')).to_be_visible()
            expect(page.locator('#canvas-b')).to_be_hidden()
            expect(page.get_by_label('Mi lienzo de pintura')).to_have_count(1)
            expect(page.get_by_role('button', name='Pintura B', exact=True)).to_have_count(0)
            expect(page.locator('#game-online-paint-gallery')).to_be_hidden()

        assert rgba(host.get_by_label('Mi lienzo de pintura'), 256, 256)[3] == 0
        colors = ['#cc2233', '#3355ee', '#117744', '#882299']
        for i, page in enumerate(pages):
            mark(page, 85 + i * 100, 100, colors[i])
            if i:
                assert rgba(page.get_by_label('Mi lienzo de pintura'), 85, 100)[3] == 0
        host.locator('#paint-layers summary').click()
        host.locator('#paint-layer-add').click()
        host.locator('#paint-layers summary').click()
        mark(host, 85, 220, '#407721')
        host.reload()
        expect(host.get_by_label('Mi lienzo de pintura')).to_be_visible(timeout=12000)
        assert rgba(host.get_by_label('Mi lienzo de pintura'), 85, 100)[0] > 0
        assert rgba(host.get_by_label('Mi lienzo de pintura'), 85, 220)[3] > 0
        expect(host.locator('#paint-layer-count')).to_have_text('2')
        host.get_by_role('button', name='Entregar mi pintura').click()
        expect(host.locator('#game-online-paint-status')).to_contain_text('Esperando a los demás')
        expect(guests[0].locator('#online-paint-progress')).to_contain_text(f'1/{capacity} entregaron', timeout=10000)
        expect(guests[0].locator('#game-online-paint-gallery')).to_be_hidden()
        expect(host.locator('#game-online-paint-mix')).to_be_hidden()
        mark(guests[0], 185, 300, colors[1])
        for guest in guests:
            guest.get_by_role('button', name='Entregar mi pintura').click()
        for page in pages:
            expect(page.get_by_role('heading', name='Pinturas listas')).to_be_visible(timeout=12000)
            expect(page.locator('#game-online-paint-gallery')).to_be_hidden()
        assert not result_requests
        snapshots = []
        for page in pages:
            page.locator('#game-online-paint-mix').click()
            expect(page.get_by_role('heading', name='Revelación')).to_be_visible(timeout=12000)
            canvas = page.get_by_label('Obra conjunta', exact=True)
            expect(canvas).to_be_visible()
            snapshots.append(canvas.evaluate('(canvas) => canvas.toDataURL()'))
            assert canvas.evaluate('(canvas) => canvas.getBoundingClientRect().width <= innerWidth')
        assert len(set(snapshots)) == 1
        assert len(result_requests) == capacity
        assert rgba(host.get_by_label('Obra conjunta', exact=True), 185, 300)[3] > 0
        if capacity == 2:
            host.get_by_role('button', name='Ver relieve 3D').click()
            expect(host.locator('#game-online-paint-relief-viewer canvas')).to_be_visible(timeout=20000)
            host.get_by_role('button', name='Frontal', exact=True).click()
            expect(host.locator('#game-online-paint-relief-status')).to_have_text('')
            host.get_by_role('button', name='Ocultar relieve 3D').click()
            expect(host.locator('#game-online-paint-relief')).to_be_hidden()
        host.get_by_role('button', name='A · Anfitrión').click()
        assert rgba(host.get_by_label('A · Anfitrión'), 185, 300)[3] == 0
        if local:
            host.goto(url + '#taller/pintura')
            expect(host.locator('#studio-mode-label')).to_have_text('Pintura local')
            assert host.locator('#canvas-a').evaluate('(canvas) => canvas.toDataURL()') == local
        print(f'{capacity}/{target} players: direct join, independent edits, reconnect and synchronized blind reveal.', flush=True)
        for page in pages:
            page.close()
    browser.close()
