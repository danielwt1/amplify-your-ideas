"""Exercise the two room types with separate browsers against the local Gen 3 stack."""
import os
from urllib.parse import urlparse
from uuid import uuid4

from playwright.sync_api import expect, sync_playwright

url = os.environ.get('SCULPT_URL', 'http://localhost:5174/')
assert urlparse(url).hostname in ('localhost', '127.0.0.1', '::1'), 'Use the local Amplify stack.'
run = uuid4().hex


def sign_up(page, name):
    dialog = page.get_by_role('dialog')
    expect(dialog).to_be_visible()
    dialog.get_by_label('Correo').fill(f'{name.lower()}-{run}@example.com')
    dialog.get_by_label('Contraseña').fill(f'Aa1!{run}')
    dialog.get_by_label('Nombre para una cuenta nueva').fill(name)
    dialog.get_by_role('button', name='Crear cuenta').click()
    expect(dialog).to_be_hidden(timeout=12000)


def create(page, privacy):
    page.goto(url + '#nueva-partida')
    page.locator(f'input[name=match-privacy][value={privacy}]').check()
    page.get_by_role('button', name='Crear sala', exact=True).click()


with sync_playwright() as playwright:
    browser = playwright.chromium.launch(executable_path=os.environ.get('SCULPT_BROWSER'))
    host = browser.new_page(viewport={'width': 1440, 'height': 900})
    guest = browser.new_page(viewport={'width': 390, 'height': 844}, is_mobile=True, has_touch=True)
    for page in (host, guest):
        page.set_default_timeout(18000)
    create(host, 'private')
    sign_up(host, 'Anfitrion')
    expect(host.locator('#game-lobby-capacity')).to_have_text('1 de 2 plazas ocupadas')
    link = host.locator('#game-invite-link').input_value()
    assert '#unirse?codigo=' in link
    guest.goto(url + '#unirse')
    guest.get_by_role('button', name='Buscar salas públicas').click()
    with guest.expect_response(lambda response: '/rpc/shadowverse_list_public_rooms' in response.url) as listing:
        sign_up(guest, 'Invitado')
    assert listing.value.ok
    guest.goto(link)
    guest.get_by_role('button', name='Entrar con invitación').click()
    expect(guest.locator('#game-lobby-capacity')).to_have_text('2 de 2 plazas ocupadas')
    expect(guest.locator('#game-lobby-seats')).to_contain_text('Invitado (tú)')
    expect(guest.locator('#game-lobby-invitation')).to_be_hidden()
    expect(host.locator('#game-lobby-capacity')).to_have_text('2 de 2 plazas ocupadas', timeout=18000)
    guest.reload()
    expect(guest.locator('#game-lobby-seats')).to_contain_text('Invitado (tú)')
    guest.get_by_role('button', name='Salir de la sala').click()
    expect(guest.get_by_role('heading', name='Unirse a partida')).to_be_visible()

    with host.expect_response(lambda response: '/rpc/shadowverse_create_public_room' in response.url) as created:
        create(host, 'public')
    room_id = created.value.json()['id']
    expect(host.locator('#game-lobby-state')).to_have_text('Sala pública')
    expect(host.locator('#game-lobby-invitation')).to_be_hidden()
    guest.get_by_role('button', name='Buscar salas públicas').click()
    guest.locator(f'[data-room-id="{room_id}"]').click()
    expect(guest.locator('#game-lobby-state')).to_have_text('Sala pública')
    expect(guest.locator('#game-lobby-capacity')).to_have_text('2 de 2 plazas ocupadas')
    for page in (host, guest):
        assert page.locator('#game-lobby').evaluate('(el) => el.scrollWidth <= el.clientWidth + 1')
    print('Public directory, private link, onboarding, presence and reload verified in desktop and mobile.')
    browser.close()
