"""Exercise the two room types with separate browsers against the local Gen 3 stack."""
import os
from urllib.parse import urlparse

from playwright.sync_api import expect, sync_playwright

url = os.environ.get('SCULPT_URL', 'http://localhost:5173/')
assert urlparse(url).hostname in ('localhost', '127.0.0.1', '::1'), 'Use the local Amplify stack.'


def enter_as_guest(page, name, creating=False):
    dialog = page.get_by_role('dialog', name='Crear sala como invitado' if creating else 'Entrar como invitado')
    expect(dialog).to_be_visible()
    expect(dialog.get_by_label('Correo')).to_have_count(0)
    dialog.get_by_label('Tu apodo').fill(name)
    dialog.get_by_role('button', name='Crear sin cuenta' if creating else 'Entrar sin cuenta').click()
    expect(dialog).to_be_hidden()


def create(page, privacy, capacity):
    page.goto(url + '#nueva-partida')
    assert page.locator('input[name=match-mode]').count()==0
    page.locator(f'input[name=match-capacity][value="{capacity}"]').check()
    page.locator(f'input[name=match-privacy][value={privacy}]').check()
    page.get_by_role('button', name='Crear sala', exact=True).click()
    enter_as_guest(page, 'Anfitrion', creating=True)


with sync_playwright() as playwright:
    browser = playwright.chromium.launch(executable_path=os.environ.get('SCULPT_BROWSER'), args=['--enable-unsafe-swiftshader','--use-angle=swiftshader'])
    host = browser.new_page(viewport={'width': 1440, 'height': 900})
    guest = browser.new_page(viewport={'width': 390, 'height': 844}, is_mobile=True, has_touch=True)
    third = browser.new_page(viewport={'width': 390, 'height': 844})
    for page in (host, guest, third):
        page.set_default_timeout(18000)

    # An existing local project must stay separate when the same editor opens online.
    host.goto(url + '#taller/escultura')
    expect(host.locator('#viewer canvas')).to_be_visible(timeout=20000)
    host.locator('[data-shape="cube"]').click()
    expect(host.locator('#piece-list option')).to_have_count(1)
    local_model = host.evaluate("localStorage.getItem('shadowverse-sculptor-A-v1')")

    create(host, 'private', 4)
    expect(host.locator('#game-lobby-capacity')).to_have_text('1 de 4 plazas ocupadas')
    expect(host.get_by_role('button', name='Iniciar partida')).to_be_disabled()
    expect(host.locator('#game-lobby-free')).to_be_hidden()
    old_link = host.locator('#game-invite-link').input_value()
    host.context.grant_permissions(['clipboard-read', 'clipboard-write'])
    host.get_by_role('button', name='Copiar', exact=True).click()
    expect(host.locator('#game-invite-note')).to_have_text('Enlace copiado.')
    assert host.evaluate('navigator.clipboard.readText()') == old_link
    host.reload()
    expect(host.locator('#game-lobby-seats')).to_contain_text('Anfitrion (tú)')
    expect(host.locator('#game-invite-link')).to_have_value(old_link)
    host.get_by_role('button', name='Renovar enlace').click()
    expect(host.locator('#game-invite-link')).not_to_have_value(old_link)
    link = host.locator('#game-invite-link').input_value()
    assert '#unirse?codigo=' in link and old_link != link

    for index, page in enumerate((guest, third)):
        page.goto(link)
        enter_as_guest(page, f"Escultor {index+1}")
        expect(page).to_have_url(url + '#sala', timeout=12000)
        expect(page.get_by_role('dialog')).to_have_count(0)
        expect(page.get_by_role('button', name='Iniciar partida')).to_have_count(0)
    expect(host.locator('#game-lobby-capacity')).to_have_text('3 de 4 plazas ocupadas', timeout=12000)
    host.get_by_role('button', name='Iniciar partida').click()
    for page, slot in ((host, 'A'), (guest, 'B'), (third, 'C')):
        expect(page.locator('#studio-mode-label')).to_have_text(f'Escultura online · {slot}', timeout=18000)
        expect(page.locator('#viewer canvas')).to_be_visible(timeout=18000)
        expect(page.locator('#piece-list option')).to_have_count(0)
        expect(page.get_by_role('button', name='Escultor B')).to_have_count(0)
    for page, shape in ((host, 'sphere'), (guest, 'cylinder'), (third, 'cone')):
        page.locator(f'[data-shape="{shape}"]').click()
        expect(page.locator('#piece-list option')).to_have_count(1)
        expect(page.locator('#sculpt-hands')).to_be_enabled()
    guest.reload()
    expect(guest.locator('#studio-mode-label')).to_have_text('Escultura online · B', timeout=18000)
    expect(guest.locator('#piece-list option')).to_have_count(1)
    host.goto(url + '#taller/escultura')
    expect(host.locator('#studio-mode-label')).to_have_text('Escultura local')
    expect(host.locator('#piece-list option')).to_have_count(1)
    assert host.evaluate("localStorage.getItem('shadowverse-sculptor-A-v1')") == local_model
    guest.close()
    third.close()
    print('Private sculpture: started 3/4, original tools, isolated drafts and reload.', flush=True)

    visitor = browser.new_page(viewport={'width': 390, 'height': 844}, is_mobile=True, has_touch=True)
    with host.expect_response(lambda response: '/rpc/shadowverse_guest_create' in response.url) as created:
        create(host, 'public', 2)
    room_id = created.value.json()['room']['id']
    expect(host.locator('#game-lobby-state')).to_have_text('Sala pública')
    expect(host.locator('#game-lobby-invitation')).to_be_hidden()
    visitor.goto(url + '#unirse')
    visitor.get_by_role('button', name='Buscar salas públicas').click()
    visitor.locator(f'[data-room-id="{room_id}"]').click()
    enter_as_guest(visitor, 'Invitado')
    for page in (host, visitor):
        expect(page.locator('#studio-mode-label')).to_contain_text('Escultura online', timeout=18000)
        expect(page.locator('#viewer canvas')).to_be_visible(timeout=18000)
    print('Public sculpture: started automatically at capacity.', flush=True)
    browser.close()
