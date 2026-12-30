#!/usr/bin/env python3
"""Validate precision UI and non-destructive camera controls in Chromium.
Run against a Vite dev or preview server; uses software WebGL on CI.
"""
import importlib.util
import os
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

spec = importlib.util.spec_from_file_location("workshop_regression", Path(__file__).with_name("verify-sculpt-workshop.py"))
qa = importlib.util.module_from_spec(spec)
spec.loader.exec_module(qa)


def saved(page):
    return page.evaluate("localStorage.getItem('shadowverse-sculptor-A-v1')")


def field(page, selector, value):
    node = qa.reveal(page, selector)
    node.fill(str(value))
    node.press("Tab")


def coordinates(page, x, y):
    rect = page.locator(qa.CANVAS).bounding_box()
    return rect["x"] + rect["width"] * x, rect["y"] + rect["height"] * y


def run(page, mobile):
    page.goto(qa.ORIGIN + "?sculptControls=full#taller/escultura")
    expect(page.locator(qa.CANVAS)).to_be_visible(timeout=20000)
    qa.click(page, '[data-shape="cylinder"]')
    qa.click(page, "#front-view")
    original = saved(page)
    qa.click(page, "#sculpt-projection")
    expect(page.locator("#sculpt-projection")).to_have_attribute("aria-pressed", "true")
    page.locator(qa.CANVAS).scroll_into_view_if_needed()
    before = qa.assert_clay_visible(page)
    qa.click(page, "#zoom-in")
    page.locator(qa.CANVAS).scroll_into_view_if_needed()
    assert qa.assert_clay_visible(page) > before * 1.2, "orthographic zoom did not enlarge projected clay"
    qa.click(page, "#zoom-out")
    qa.click(page, "#side-view")
    qa.click(page, "#top-view")
    qa.click(page, "#front-view")
    assert saved(page) == original, "camera mutated the draft"
    # Changing the projection alone should preserve the size at the orbit target.
    before = qa.assert_clay_visible(page)
    qa.click(page, "#sculpt-projection")
    projected = qa.assert_clay_visible(page)
    assert .65 < projected / before < 1.45, (projected, before)

    qa.click(page, "#sculpt-projection")
    qa.click(page, "#sculpt-assembly-toggle")
    qa.click(page, "#sculpt-snap")
    expect(page.locator("#sculpt-snap")).to_have_attribute("aria-pressed", "true")
    qa.click(page, '[data-tool="translate"]')
    qa.click(page, "#front-view")
    page.locator(qa.CANVAS).scroll_into_view_if_needed()
    # Use the red X handle of Three.js' transform gizmo rather than guessing
    # its pixel position, which depends on the viewport size.
    image = qa.canvas_image(page)
    red = [(i % image.width, i // image.width) for i, (r, g, b) in enumerate(image.getdata())
           if r > 180 and r > 2*g and r > 1.7*b and i % image.width > image.width/2]
    assert red, "no X transform handle"
    x, y = max(red, key=lambda point: point[0])
    px, py = coordinates(page, (x-3)/image.width, y/image.height)
    page.mouse.move(px, py)
    page.mouse.down()
    page.mouse.move(px + image.height*.15, py, steps=10)
    page.mouse.up()
    expect(page.locator("#sculpt-undo")).to_be_enabled()
    position = qa.pieces(page)[0]["position"][0]
    assert abs(position) > .01 and abs(position*4-round(position*4)) < 1e-6, ("unsnapped move", position)
    qa.click(page, "#sculpt-undo")
    assert saved(page) == original

    # Mount and sculpt in different coordinate systems. Numeric inputs retain
    # free precision even while the gizmo's optional snap is enabled.
    qa.click(page, '[data-tool="translate"]')
    field(page, "#pose-x", 2.13)
    qa.click(page, '[data-tool="rotate"]')
    field(page, "#pose-z", 30)
    qa.click(page, '[data-tool="scale"]')
    field(page, "#pose-x", 1.4)
    field(page, "#pose-z", .65)
    qa.click(page, "#center-selection")
    pose = qa.pieces(page)[0]
    assert pose["position"][0] == 2.13
    assert abs(pose["rotation"][2] - .5235987755982988) < 1e-6
    assert pose["scale"][0] == 1.4 and pose["scale"][2] == .65
    transformed = saved(page)

    qa.click(page, "#sculpt-precision summary")
    qa.click(page, "#sculpt-add")
    qa.reveal(page, "#clay-symmetry").select_option("none")
    qa.click(page, "#front-view")
    page.locator(qa.CANVAS).scroll_into_view_if_needed()
    plain = qa.canvas_image(page).tobytes()
    qa.reveal(page, "#clay-symmetry").select_option("x")
    page.locator(qa.CANVAS).scroll_into_view_if_needed()
    assert qa.canvas_image(page).tobytes() != plain, "symmetry guide is not visible"
    assert saved(page) == transformed

    # Navigate with active brush; no stamp must be created.
    qa.click(page, "#navigate")
    page.locator(qa.CANVAS).scroll_into_view_if_needed()
    px, py = coordinates(page, .5, .5)
    if mobile:
        cdp = page.context.new_cdp_session(page)
        cdp.send("Input.dispatchTouchEvent", {"type":"touchStart","touchPoints":[{"x":px,"y":py,"id":1}]})
        cdp.send("Input.dispatchTouchEvent", {"type":"touchMove","touchPoints":[{"x":px+20,"y":py+15,"id":1}]})
        cdp.send("Input.dispatchTouchEvent", {"type":"touchEnd","touchPoints":[]})
    else:
        page.mouse.move(px,py)
        page.mouse.down()
        page.mouse.move(px+35,py+25,steps=8)
        page.mouse.up()
        page.mouse.wheel(0,200)
        page.mouse.move(px,py)
        page.mouse.down(button="middle")
        page.mouse.move(px+30,py,steps=5)
        page.mouse.up(button="middle")
    assert saved(page) == transformed
    qa.click(page, "#navigate")
    qa.click(page, "#front-view")
    qa.draw_brush(page)
    edited = saved(page)
    assert edited != transformed, "transformed surface not editable in orthographic camera"
    next_pose = qa.pieces(page)[0]
    for key in ("position","rotation","scale"):
        assert next_pose[key] == pose[key], "brush mutated pose"
    qa.click(page, "#sculpt-undo")
    assert saved(page) == transformed, "undo failed after symmetrical gesture"
    qa.click(page, "#sculpt-redo")
    assert saved(page) == edited
    qa.click(page, "#sculpt-undo")

    # Placement is a UI-only preview. Canceling must preserve both draft and
    # history; reopening another workshop does not inherit A's view settings.
    qa.reveal(page, "#place-base").check()
    qa.click(page, '[data-shape="cone"]')
    page.locator(qa.CANVAS).scroll_into_view_if_needed()
    px,py=coordinates(page,.72,.68)
    page.mouse.move(px,py)
    ghost = qa.canvas_image(page).tobytes()
    assert saved(page) == transformed
    page.locator(qa.CANVAS).focus()
    page.keyboard.press("Escape")
    assert saved(page) == transformed
    assert qa.canvas_image(page).tobytes() != ghost, "placement preview persisted after cancel"
    qa.click(page, "#work-b")
    expect(page.locator("#sculpt-projection")).to_have_attribute("aria-pressed","false")
    qa.click(page, "#work-a")
    expect(page.locator("#sculpt-projection")).to_have_attribute("aria-pressed","true")
    page.reload()
    page.evaluate("location.hash='#taller/escultura'")
    expect(page.locator("#sculpt-projection")).to_have_attribute("aria-pressed","true")
    assert saved(page) == transformed
    assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
    print("precision", "mobile" if mobile else "desktop", "OK", page.locator(qa.CANVAS).bounding_box(), flush=True)


if __name__ == "__main__":
    launch = {"args":["--no-sandbox","--no-proxy-server","--use-gl=angle","--use-angle=swiftshader","--enable-unsafe-swiftshader"]}
    if os.environ.get("SCULPT_BROWSER"):
        launch["executable_path"]=os.environ["SCULPT_BROWSER"]
    with sync_playwright() as pw:
        browser=pw.chromium.launch(**launch)
        for mobile in (False,True):
            page=browser.new_page(viewport={"width":390 if mobile else 1440,"height":844 if mobile else 980},
                                  has_touch=mobile,is_mobile=mobile)
            page.set_default_timeout(15000)
            errors=[]
            page.on("pageerror", lambda e:errors.append(str(e)))
            try:
                run(page,mobile)
                assert not errors, errors
            except Exception:
                qa.screenshot(page,"precision-failed-"+str(mobile))
                print("page errors",errors,flush=True)
                raise
            finally:
                page.close()
        browser.close()
