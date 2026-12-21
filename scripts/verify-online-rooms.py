"""Exercise the two room types with separate browsers against the local Gen 3 stack."""
import os
from urllib.parse import urlparse

from playwright.sync_api import expect, sync_playwright

url = os.environ.get('SCULPT_URL', 'http://localhost:5174/')
assert urlparse(url).hostname in ('localhost', '127.0.0.1', '::1'), 'Use the local Amplify stack.'


def enter_as_guest(page, name, creating=False):
    dialog = page.get_by_role('dialog', name='Crear sala como invitado' if creating else 'Entrar como invitado')
    expect(dialog).to_be_visible()
    expect(dialog.get_by_label('Correo')).to_have_count(0)
    dialog.get_by_label('Tu apodo').fill(name)
    dialog.get_by_role('button', name='Crear sin cuenta' if creating else 'Entrar sin cuenta').click()
    expect(dialog).to_be_hidden()


def create(page, privacy):
    page.goto(url + '#nueva-partida')
    page.locator('input[name=match-mode][value=sculpt]').check()
    page.locator(f'input[name=match-privacy][value={privacy}]').check()
    page.get_by_role('button', name='Crear sala', exact=True).click()
    enter_as_guest(page, 'Anfitrion', creating=True)


with sync_playwright() as playwright:
    browser = playwright.chromium.launch(executable_path=os.environ.get('SCULPT_BROWSER'))
    host = browser.new_page(viewport={'width': 1440, 'height': 900})
    guest = browser.new_page(viewport={'width': 390, 'height': 844}, is_mobile=True, has_touch=True)
    for page in (host, guest):
        page.set_default_timeout(18000)
    create(host, 'private')
    expect(host.locator('#game-lobby-capacity')).to_have_text('1 de 2 plazas ocupadas')
    expect(host.locator('#game-lobby-free')).to_be_hidden()
    expect(host.locator('#game-lobby-message')).to_have_text('El taller online de Escultura sigue pendiente.')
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
    guest.goto(url + '#unirse')
    with guest.expect_response(lambda response: '/rpc/shadowverse_guest_list' in response.url) as listing:
        guest.get_by_role('button', name='Buscar salas públicas').click()
    assert listing.value.ok
    guest.goto(link)
    expect(guest.get_by_role('dialog')).to_have_count(0)
    expect(guest.locator('#game-lobby-capacity')).to_have_text('2 de 2 plazas ocupadas')
    expect(guest.locator('#game-lobby-seats')).to_contain_text('(tú)')
    expect(guest.locator('#game-lobby-invitation')).to_be_hidden()
    expect(host.locator('#game-lobby-capacity')).to_have_text('2 de 2 plazas ocupadas', timeout=18000)
    guest.reload()
    expect(guest.locator('#game-lobby-seats')).to_contain_text('(tú)')
    guest.get_by_role('button', name='Salir de la sala').click()
    expect(guest.get_by_role('heading', name='Unirse a partida')).to_be_visible()

    with host.expect_response(lambda response: '/rpc/shadowverse_guest_create' in response.url) as created:
        create(host, 'public')
    room_id = created.value.json()['room']['id']
    expect(host.locator('#game-lobby-state')).to_have_text('Sala pública')
    expect(host.locator('#game-lobby-invitation')).to_be_hidden()
    guest.get_by_role('button', name='Buscar salas públicas').click()
    guest.locator(f'[data-room-id="{room_id}"]').click()
    enter_as_guest(guest, 'Invitado')
    expect(guest.locator('#game-lobby-state')).to_have_text('Sala pública')
    expect(guest.locator('#game-lobby-capacity')).to_have_text('2 de 2 plazas ocupadas')
    for page in (host, guest):
        assert page.locator('#game-lobby').evaluate('(el) => el.scrollWidth <= el.clientWidth + 1')
    print('Guest hosts and participants created and joined public and private rooms without accounts on desktop and mobile.')
    browser.close()
