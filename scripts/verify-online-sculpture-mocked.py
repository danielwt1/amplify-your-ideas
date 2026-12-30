"""Exercise independent clients with mocked room RPCs, not a deployed Amplify backend."""
import json
import os
from urllib.parse import urlparse

from playwright.sync_api import expect, sync_playwright

url = os.environ.get('SCULPT_URL', 'http://127.0.0.1:4256/')
assert urlparse(url).hostname in ('localhost', '127.0.0.1', '::1')
room_id = '00000000-0000-4000-8000-000000000042'
secrets = {slot: slot.lower() * 64 for slot in 'AB'}
drafts = {}
working = {}
submissions = []
result_requests = []
fail_next = True


def room(slot):
    return {'id': room_id, 'mode': 'sculpture', 'capacity': 2,
            'phase': 'revealed' if len(drafts) == 2 else 'creating',
            'revision': 2 + len(drafts), 'round': 1, 'me': slot,
            'isHost': slot == 'A', 'sculptOnline': True, 'previousRounds': [],
            'players': [{'slot': s, 'name': 'Artista ' + s, 'ready': s in drafts,
                         'hasDraft': s in drafts or s in working} for s in 'AB']}


def rpc(route):
    global fail_next
    req = route.request
    if req.method == 'OPTIONS':
        route.fulfill(status=204, headers={'Access-Control-Allow-Origin': '*',
            'Access-Control-Allow-Methods': 'POST', 'Access-Control-Allow-Headers': '*'})
        return
    args = req.post_data_json
    slot = next(s for s, secret in secrets.items() if secret == args['p_secret'])
    assert args['p_room'] == room_id
    path = req.url.rsplit('/', 1)[1]
    if path == 'shadowverse_guest_get':
        route.fulfill(status=200, json=room(slot))
    elif path == 'shadowverse_draft_get':
        route.fulfill(status=200,json=working.get(slot,{'version':0,'payload':None}))
    elif path == 'shadowverse_draft_put':
        previous=working.get(slot,{'version':0,'payload':None})
        if previous['payload']==args['p_payload']:
            route.fulfill(status=200,json={'version':previous['version']})
        elif previous['version']==args['p_expected']:
            working[slot]={'version':previous['version']+1,'payload':args['p_payload']}
            route.fulfill(status=200,json={'version':working[slot]['version']})
        else:
            route.fulfill(status=400,json={'message':'draft_conflict','code':'55000'})
    elif path in ('shadowverse_sculpt_submit','shadowverse_sculpt_submit_public'):
        assert args['p_round'] == 1
        project = args['p_project']
        assert json.loads(project)['pieces']
        submissions.append((slot, project))
        if slot == 'A' and fail_next:
            fail_next = False
            route.abort('failed')
        else:
            assert slot not in drafts or drafts[slot] == project
            drafts[slot] = project
            route.fulfill(status=200, json=room(slot))
    elif path == 'shadowverse_placement_get':
        route.fulfill(status=200,json={'version':0,'positions':None})
    elif path == 'shadowverse_sculpt_result':
        assert args['p_round'] == 1
        assert len(drafts) == 2
        result_requests.append(slot)
        route.fulfill(status=200, json=[{'slot': s, 'name': 'Artista ' + s,
                       'project': drafts[s]} for s in 'AB'])
    else:
        route.fulfill(status=400, json={'message': 'unexpected RPC'})


with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path=os.environ.get('SCULPT_BROWSER', '/usr/bin/chromium'),
        args=['--no-sandbox', '--enable-unsafe-swiftshader', '--use-angle=swiftshader'])
    contexts = [browser.new_context(viewport={'width': 1440, 'height': 900}) for _ in 'AB']
    pages = []
    for slot, ctx in zip('AB', contexts):
        seat = {'id': room_id, 'privacy': 'public', 'guestSecret': secrets[slot]}
        ctx.add_init_script(f"if (!sessionStorage.getItem('shadowverse-online-room-v1')) sessionStorage.setItem('shadowverse-online-room-v1', {json.dumps(json.dumps(seat))});")
        ctx.route('**/rpc/shadowverse_*', rpc)
        page = ctx.new_page()
        page.set_default_timeout(20000)
        pages.append(page)

    a, b = pages
    # First create a separate local sculpture, then verify no leakage in the room.
    a.goto(url + '#taller/escultura')
    expect(a.locator('#viewer canvas')).to_be_visible()
    a.locator('[data-shape=torus]').click()
    expect(a.locator('#piece-list option')).to_have_count(1)
    local = a.evaluate("localStorage.getItem('shadowverse-sculptor-A-v1')")
    assert json.loads(local)['pieces'][0]['shape'] == 'torus'
    for slot, page in zip('AB', pages):
        page.goto(url + '#sala')
        expect(page.locator('#studio-mode-label')).to_contain_text('Escultura online · ' + slot)
        expect(page.locator('#viewer canvas')).to_be_visible()
        expect(page.locator('#piece-list option')).to_have_count(0)
        expect(page.locator('#online-sculpt-submit')).to_be_enabled()
        expect(page.locator('#game-online-sculpt-gallery')).to_be_hidden()
    submit = a.locator('#online-sculpt-submit')
    submit.click()
    expect(a.locator('#online-sculpt-progress')).to_contain_text('al menos una pieza')
    assert not submissions
    a.locator('[data-shape=sphere]').click()
    b.locator('[data-shape=cube]').click()
    expect(a.locator('#piece-list option')).to_have_count(1)
    expect(b.locator('#piece-list option')).to_have_count(1)
    # Pending placement must never be implicitly accepted or lost during delivery.
    a.locator('#base-setup summary').click()
    a.locator('#place-base').check()
    a.locator('[data-shape=cone]').click()
    submit.click()
    expect(a.locator('#online-sculpt-progress')).to_contain_text('herramienta pendiente')
    assert not submissions
    a.keyboard.press('Escape')
    a.locator('#place-base').uncheck()
    a.reload()
    expect(a.locator('#studio-mode-label')).to_contain_text('Escultura online · A')
    expect(a.locator('#piece-list option')).to_have_count(1)
    submit.click()
    expect(submit).to_have_text('Reintentar entrega')
    assert a.locator('#sculpt').evaluate('el => el.inert')
    assert len(submissions) == 1
    submit.click()
    expect(a.locator('#game-online-sculpt-status')).to_have_text('Esperando a los demás.')
    assert len(submissions) == 2 and submissions[0] == submissions[1]
    expect(b.locator('#online-sculpt-progress')).to_contain_text('1/2 entregaron')
    expect(a.locator('#game-online-sculpt-mix')).to_be_hidden()
    expect(b.locator('#game-online-sculpt-gallery')).to_be_hidden()
    assert not result_requests
    assert json.loads(drafts['A'])['pieces'][0]['shape'] == 'sphere'
    b.locator('#online-sculpt-submit').click()
    for page in pages:
        expect(page.locator('#game-online-sculpt-title')).to_have_text('Esculturas listas', timeout=20000)
        expect(page.locator('#game-online-sculpt-gallery')).to_be_hidden()
    assert not result_requests
    assert json.loads(drafts['B'])['pieces'][0]['shape'] == 'cube'
    models = []
    for page in pages:
        page.locator('#game-online-sculpt-mix').click()
        expect(page.locator('#game-online-sculpt-title')).to_have_text('Revelación', timeout=90000)
        expect(page.locator('#game-online-sculpt-viewer canvas')).to_be_visible()
        expect(page.locator('#game-online-sculpt-export')).to_be_visible()
        with page.expect_download() as downloaded:
            page.locator('#game-online-sculpt-export').click()
        with open(downloaded.value.path(), 'rb') as file:
            models.append(file.read())
        page.get_by_role('button', name='A · Artista A').click()
        expect(page.locator('#game-online-sculpt-original')).to_be_visible()
        expect(page.locator('#game-online-sculpt-export')).to_be_hidden()
        with page.expect_download() as downloaded:
            page.locator('#game-online-sculpt-original').click()
        with open(downloaded.value.path(), 'rb') as file:
            assert file.read().decode() == drafts['A']
    assert len(models[0]) > 84 and models[0] == models[1]
    assert result_requests == ['A', 'B']
    a.goto(url + '#taller/escultura')
    expect(a.locator('#studio-mode-label')).to_have_text('Escultura local')
    expect(a.locator('#piece-list option')).to_have_count(1)
    assert a.evaluate("localStorage.getItem('shadowverse-sculptor-A-v1')") == local
    print('Two independent clients: local isolation, reconnect, immutable retry, blind reveal, original download, deterministic STL.', flush=True)
    browser.close()
