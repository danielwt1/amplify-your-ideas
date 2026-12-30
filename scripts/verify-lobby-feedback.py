"""Verify lobby's UI feedback with mocked RPC responses, NOT an AWS deployment.

Start a local Vite server with AMPLIFY_BACKEND_URL matching SCULPT_URL and a
synthetic publishable key; no connection to a real backend is necessary.
"""
import json
import os
from urllib.parse import urlparse

from playwright.sync_api import expect, sync_playwright

url = os.environ.get('SCULPT_URL', 'http://127.0.0.1:4254/')
assert urlparse(url).hostname in ('localhost', '127.0.0.1', '::1')

ROOM_ID = '00000000-0000-4000-8000-000000000042'
CREDENTIAL = 'a' * 64  # only a mock browser credential, never sent externally
COLORS = {'A': 'rgb(128, 221, 204)', 'B': 'rgb(255, 165, 134)',
          'C': 'rgb(201, 181, 255)', 'D': 'rgb(246, 215, 117)'}


def run(browser, width, height):
    context = browser.new_context(viewport={'width': width, 'height': height}, has_touch=width < 600)
    seat = {'id': ROOM_ID, 'privacy': 'public', 'guestSecret': CREDENTIAL}
    context.add_init_script(f"if (!sessionStorage.getItem('shadowverse-online-room-v1')) sessionStorage.setItem('shadowverse-online-room-v1', {json.dumps(json.dumps(seat))});")
    phase = {'network': 'ok', 'room': 'lobby', 'queries': 0}

    def rpc(route):
        request = route.request
        if request.method == 'OPTIONS':
            route.fulfill(status=204, headers={'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Methods': 'POST', 'Access-Control-Allow-Headers': '*'})
            return
        if request.url.endswith(('/rpc/shadowverse_sculpt_submit','/rpc/shadowverse_sculpt_submit_public')):
            args = request.post_data_json
            assert args['p_room'] == ROOM_ID and args['p_secret'] == CREDENTIAL and args['p_round'] == 1
            assert json.loads(args['p_project'])['version'] == 1
            phase['network'] = 'denied'
            route.fulfill(status=403, json={'code': '42501', 'message': 'room_inaccessible'})
            return
        if not request.url.endswith('/rpc/shadowverse_guest_get'):
            route.fulfill(status=400, json={'code': 'unsupported', 'message': 'Unexpected mock RPC'})
            return
        args = request.post_data_json
        assert args == {'p_room': ROOM_ID, 'p_secret': CREDENTIAL}, args
        phase['queries'] += 1
        if phase['network'] == 'down':
            route.abort('failed')
        elif phase['network'] == 'denied':
            route.fulfill(status=403, json={'code': '42501', 'message': 'room_inaccessible'})
        else:
            route.fulfill(status=200, json={'id': ROOM_ID, 'mode': 'sculpture', 'capacity': 4,
                'phase': phase['room'], 'revision': 2 if phase['room'] == 'creating' else 1, 'round': int(phase['room'] == 'creating'),
                'me': 'A', 'isHost': True, 'sculptOnline': True, 'previousRounds': [],
                'players': [{'slot': slot, 'name': 'Artista', 'ready': False, 'hasDraft': False} for slot in 'ABCD']})

    context.route('**/rpc/shadowverse_*', rpc)
    page = context.new_page()
    page.set_default_timeout(15000)
    page.goto(url + '#sala')
    notice = page.locator('#game-lobby-connectivity')
    expect(notice).to_have_attribute('data-state', 'connected')
    expect(page.locator('#game-lobby-capacity')).to_have_text('4 de 4 plazas ocupadas')
    start = page.get_by_role('button', name='Iniciar partida')
    expect(start).to_be_enabled()
    for slot, color in COLORS.items():
        row = page.locator(f'#game-lobby-seats [data-slot={slot}]')
        expect(row).to_have_text(f'{slot} · Artista' + (' (tú)' if slot == 'A' else ''))
        assert row.evaluate('(node) => getComputedStyle(node).borderInlineStartColor') == color
    assert page.evaluate('document.documentElement.scrollWidth <= innerWidth')

    # True browser offline event: preserve the last confirmed room, disable remote actions.
    context.set_offline(True)
    expect(notice).to_have_attribute('data-state', 'offline')
    expect(start).to_be_disabled()
    expect(page.locator('#game-lobby-seats')).to_have_attribute('aria-label', 'Últimas plazas confirmadas')
    assert page.evaluate("sessionStorage.getItem('shadowverse-online-room-v1')") is not None
    context.set_offline(False)
    expect(notice).to_have_attribute('data-state', 'connected')
    expect(start).to_be_enabled()

    # A transport outage with navigator.onLine still true retries; stale membership never disappears.
    phase['network'] = 'down'
    expect(notice).to_have_attribute('data-state', 'retrying')
    expect(start).to_be_disabled()
    expect(page.locator('#game-lobby-capacity')).to_have_text('4 de 4 plazas ocupadas')
    phase['network'] = 'ok'
    expect(notice).to_have_attribute('data-state', 'connected')
    expect(start).to_be_enabled()

    # Access denied is not classified as an endless connection outage; explicit retry recovers.
    phase['network'] = 'denied'
    expect(notice).to_have_attribute('data-state', 'unavailable')
    expect(start).to_be_disabled()
    queries_before = phase['queries']
    page.wait_for_timeout(2900)
    assert phase['queries'] == queries_before
    phase['network'] = 'ok'
    notice.get_by_role('button', name='Reintentar conexión').click()
    expect(notice).to_have_attribute('data-state', 'connected')

    # A reconnection opening the workshop keeps its own slot identity and doesn't freeze local work.
    phase['room'] = 'creating'
    expect(page.locator('#studio-mode-label')).to_have_text('Escultura online · A')
    expect(page.locator('#studio-mode-label')).to_have_attribute('data-slot', 'A')
    expect(page.locator('#viewer canvas')).to_be_visible()
    page.locator('[data-shape=sphere]').click()
    expect(page.locator('#piece-list option')).to_have_count(1)
    context.set_offline(True)
    studio_notice = page.locator('#studio-lobby-connectivity')
    expect(studio_notice).to_have_attribute('data-state', 'offline')
    expect(studio_notice).to_be_visible()
    expect(page.locator('#online-sculpt-submit')).to_be_disabled()
    page.locator('[data-shape=cube]').click()
    expect(page.locator('#piece-list option')).to_have_count(2)
    context.set_offline(False)
    expect(studio_notice).to_be_hidden()
    expect(page.locator('#online-sculpt-submit')).to_be_enabled()
    expect(page.locator('#piece-list option')).to_have_count(2)
    # A definite permission failure while submitting never traps the local draft
    # behind a frozen editor or erases the last confirmed participant identity.
    page.locator('#online-sculpt-submit').click()
    expect(studio_notice).to_have_attribute('data-state', 'unavailable')
    expect(page.locator('#online-sculpt-submit')).to_be_disabled()
    page.locator('[data-shape=cone]').click()
    expect(page.locator('#piece-list option')).to_have_count(3)
    phase['network'] = 'ok'
    studio_notice.get_by_role('button', name='Reintentar conexión').click()
    expect(page.locator('#online-sculpt-submit')).to_be_enabled()
    expect(page.locator('#piece-list option')).to_have_count(3)
    page.goto(url + '#taller/escultura')
    expect(studio_notice).to_be_hidden()
    expect(page.locator('#studio-mode-label')).not_to_have_attribute('data-slot', 'A')
    context.close()
    print(f'UI feedback locally mocked: {width}x{height}, all four colors, offline, retry, denied, denied submission preserves local editing.', flush=True)


with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path=os.environ.get('SCULPT_BROWSER', '/usr/bin/chromium'),
        args=['--no-sandbox', '--enable-unsafe-swiftshader', '--use-angle=swiftshader'])
    run(browser, 1440, 900)
    run(browser, 390, 844)
    browser.close()
