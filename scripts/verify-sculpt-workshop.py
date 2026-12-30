#!/usr/bin/env python3
"""Browser regressions for the sculpture workshop (serve npm run preview separately).

Requires Python Playwright and Pillow. Set SCULPT_BROWSER to a Chromium binary
when the default Playwright installation is unavailable.
"""
import argparse
import base64
import io
import json
import os
import struct
from pathlib import Path

from PIL import Image
from playwright.sync_api import expect, sync_playwright

ORIGIN = os.environ.get("SCULPT_URL", "http://127.0.0.1:4196/")
ARTIFACTS = os.environ.get("SCULPT_TEST_ARTIFACTS")
CANVAS = "#viewer canvas"


def click(page, selector):
    node = page.locator(selector)
    if not node.is_visible():
        # Open the UI's collapsed native disclosure before driving its controls.
        details = node.locator("xpath=ancestor::details[not(@open)]/summary")
        if details.count():
            for summary in details.all():
                if summary.is_visible():
                    summary.click()
    expect(node).to_be_visible()
    node.click()


def reveal(page, selector):
    node = page.locator(selector)
    if not node.is_visible():
        details = node.locator("xpath=ancestor::details[not(@open)]/summary")
        for summary in details.all():
            if summary.is_visible():
                summary.click()
    expect(node).to_be_visible()
    return node


def pieces(page, participant="A"):
    return page.evaluate(
        """key => JSON.parse(localStorage.getItem(key) || '{"pieces":[]}').pieces""",
        f"shadowverse-sculptor-{participant}-v1",
    )


def piece(page, identifier):
    return next(p for p in pieces(page) if p["id"] == identifier)


def fusion(page):
    return page.evaluate(
        """() => JSON.parse(localStorage.getItem('shadowverse-sculpted-fusion-v1'))?.pieces"""
    )


def set_range(page, selector, value):
    node = reveal(page, selector)
    node.evaluate(
        """(el, value) => {el.value=String(value); el.dispatchEvent(new Event('input',{bubbles:true}));
            el.dispatchEvent(new Event('change',{bubbles:true}));}""",
        value,
    )


def color(page, selector):
    return page.locator(selector).evaluate(
        "c=>[...c.getContext('2d').getImageData(c.width/2,c.height/2,1,1).data]"
    )


def canvas_image(page):
    return Image.open(io.BytesIO(page.locator(CANVAS).screenshot())).convert("RGB")


def clay_mask(image):
    """Terracotta or saturated teal clay, distinct from the ground grid."""
    width, height = image.size
    return [
        (i % width, i // width)
        for i, (r, g, b) in enumerate(image.getdata())
        if (r > g + 12 and r > b + 16 and r > 65) or (g > r + 25 and b > r + 18 and g > 75)
    ]


def assert_clay_visible(page):
    image = canvas_image(page)
    count = len(clay_mask(image))
    assert count > 200, f"3D viewport looks empty ({count} clay-colored pixels)"
    return count


def draw_brush(page, variant=0, steps=6):
    # Derive gesture coordinates from projected clay (not a hard-coded viewport
    # location), allowing for responsive controls and different camera framing.
    canvas = page.locator(CANVAS)
    canvas.scroll_into_view_if_needed()
    img = canvas_image(page)
    points = clay_mask(img)
    assert len(points) > 200, "Cannot find clay to paint"
    xs, ys = zip(*points)
    min_x, max_x, min_y, max_y = min(xs), max(xs), min(ys), max(ys)
    width, height = max_x - min_x, max_y - min_y
    img_w, img_h = img.size
    box = canvas.bounding_box()
    fx = box["width"] / img_w
    fy = box["height"] / img_h
    # Pick the actual visible surface closest to the desired start point.
    want_x = min_x + width * (.39 + .08 * (variant % 3))
    want_y = min_y + height * (.43 + .07 * (variant % 2))
    sx, sy = min(points, key=lambda p: (p[0] - want_x) ** 2 + (p[1] - want_y) ** 2)
    ex, ey = min(points, key=lambda p: (p[0] - sx - width * .18) ** 2 + (p[1] - sy - height * .09) ** 2)
    page.mouse.move(box["x"] + sx * fx, box["y"] + sy * fy)
    page.mouse.down()
    page.mouse.move(box["x"] + ex * fx, box["y"] + ey * fy, steps=steps)
    page.mouse.up()
    page.wait_for_timeout(150)


def select_one(page, identifier):
    page.locator("#piece").select_option(identifier)


def select_many(page, identifiers):
    reveal(page, "#piece-list").select_option(identifiers)


def check_stl(download):
    assert download.suggested_filename.endswith(".stl")
    data = download.path().read_bytes()
    assert len(data) > 84
    triangles = struct.unpack_from("<I", data, 80)[0]
    assert triangles > 0 and len(data) == 84 + 50 * triangles
    return triangles


def screenshot(page, name):
    if ARTIFACTS:
        path = Path(ARTIFACTS)
        path.mkdir(exist_ok=True, parents=True)
        page.screenshot(path=str(path / (name + ".png")), full_page=True)


def regression(page, mobile=False):
    page.goto(ORIGIN + "?sculptControls=full#taller/pintura")
    click(page, ".project-menu summary")
    click(page, "#example")
    click(page, "#join")
    expect(page.locator("#mixed-painting")).to_be_visible()
    assert color(page, "#canvas-a") == color(page, "#paint-preview-a")
    assert color(page, "#canvas-b") == color(page, "#paint-preview-b")
    assert color(page, "#mixed-painting")[3] == 255
    if mobile:
        click(page, "#composition [data-reveal-tab=a]")
        expect(page.locator("#paint-preview-a")).to_be_visible()
        expect(page.locator("#mixed-painting")).to_be_hidden()
        click(page, "#composition [data-reveal-tab=result]")
    click(page, "#show-relief")
    expect(page.locator("#relief-viewer canvas")).to_be_visible()
    click(page, "#show-relief")
    page.evaluate("location.hash='#taller/escultura'");page.locator("#viewer canvas").wait_for()
    expect(page.locator(CANVAS)).to_be_visible()
    click(page, '[data-shape="cylinder"]')
    a = pieces(page)
    assert len(a) == 1 and a[0]["shape"] == "cylinder"
    click(page, "#work-b")
    click(page, '[data-shape="sphere"]')
    b = pieces(page, "B")
    assert len(b) == 1 and b[0]["shape"] == "sphere"
    click(page, "#combine")
    expect(page.locator("#sculpt-result-title")).to_be_visible()
    expect(page.locator("#assembly-stl")).to_be_enabled(timeout=30000)
    assert color(page, "#sculpt-preview-a") != [34, 54, 51, 255]
    assert color(page, "#sculpt-preview-b") != [51, 40, 37, 255]
    assert_clay_visible(page)
    # Reproduction of #25 applies to the explicit manual placement mode.
    reveal(page, "#sculpt-fusion-mode").select_option("manual")
    # Disjoint sources must remain visible, STL must not.
    set_range(page, "#gap", 6)
    expect(page.locator("#assembly-stl")).to_be_disabled()
    invalid_pixels = assert_clay_visible(page)
    assert pieces(page) == a and pieces(page, "B") == b
    screenshot(page, f"fusion-invalid-{mobile}")
    set_range(page, "#gap", 0)
    expect(page.locator("#assembly-stl")).to_be_enabled(timeout=30000)
    assert_clay_visible(page)
    with page.expect_download() as capture:
        click(page, "#assembly-stl")
    triangles = check_stl(capture.value)
    original_stl = capture.value.path().read_bytes()
    reveal(page, "#assembly-b-y").fill("4")
    reveal(page, "#assembly-b-y").press("Tab")
    expect(page.locator("#assembly-stl")).to_be_disabled(timeout=30000)
    assert_clay_visible(page)
    assert pieces(page) == a and pieces(page, "B") == b
    page.reload()
    page.evaluate("location.hash='#taller/escultura'");page.locator("#viewer canvas").wait_for()
    click(page, "#combine")
    expect(page.locator("#assembly-stl")).to_be_disabled(timeout=30000)
    assert float(reveal(page, "#assembly-b-y").input_value()) == 4
    assert_clay_visible(page)
    click(page, "#assembly-reset-placement")
    expect(page.locator("#assembly-stl")).to_be_enabled(timeout=30000)
    with page.expect_download() as restored:
        click(page, "#assembly-stl")
    assert restored.value.path().read_bytes() == original_stl
    assert pieces(page) == a and pieces(page, "B") == b
    if mobile:
        click(page, "#sculpt-work [data-reveal-tab=b]")
        expect(page.locator("#sculpt-preview-b")).to_be_visible()
        expect(page.locator("#viewer")).to_be_hidden()
        click(page, "#sculpt-work [data-reveal-tab=result]")
    assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
    screenshot(page, f"fusion-valid-{mobile}")
    print(f"OK {'touch/390' if mobile else 'desktop'}: paint, relief, A/B, invalid sources ({invalid_pixels} px), valid STL ({triangles} triangles)", flush=True)


def artistic_composition(page):
    page.goto(ORIGIN + "?sculptControls=full#taller/pintura")
    click(page, ".project-menu summary")
    click(page, "#example")
    click(page, "#join")
    raw = page.locator("#mixed-painting").evaluate("c=>c.toDataURL()")
    assert page.locator("#paint-fusion-mode").input_value() == "creative"
    reveal(page, "#paint-fusion-mode").select_option("original")
    assert page.locator("#mixed-painting").evaluate("c=>c.toDataURL()") != raw
    reveal(page, "#paint-fusion-mode").select_option("creative")
    assert page.locator("#mixed-painting").evaluate("c=>c.toDataURL()") == raw
    page.evaluate("location.hash='#taller/escultura'");page.locator("#viewer canvas").wait_for()
    click(page, '[data-shape="cube"]')
    a=pieces(page)
    click(page, "#work-b")
    click(page, '[data-shape="sphere"]')
    # Make the source positions intentionally far apart. Artistic mode aligns
    # each contribution independently, unlike the manual positioning mode.
    reveal(page, "#pose-x").fill("8")
    reveal(page, "#pose-x").press("Tab")
    b=pieces(page, "B")
    assert b[0]["position"][0] == 8
    click(page, "#combine")
    assert page.locator("#sculpt-fusion-mode").input_value() == "hybrid"
    expect(page.locator("#assembly-stl")).to_be_enabled(timeout=30000)
    expect(page.locator("#sculpt-status")).to_contain_text("híbrida")
    assert_clay_visible(page)
    with page.expect_download() as first:
        click(page, "#assembly-stl")
    assert check_stl(first.value)>0
    first_bytes=first.value.path().read_bytes()
    screenshot(page, "hybrid-50")
    set_range(page, "#fusion-balance", .8)
    expect(page.locator("#assembly-stl")).to_be_enabled(timeout=30000)
    with page.expect_download() as second:
        click(page, "#assembly-stl")
    assert check_stl(second.value)>0 and second.value.path().read_bytes()!=first_bytes
    screenshot(page, "hybrid-80")
    reveal(page, "#sculpt-fusion-mode").select_option("organic")
    expect(page.locator("#assembly-stl")).to_be_enabled(timeout=30000)
    with page.expect_download() as organic:
        click(page, "#assembly-stl")
    assert check_stl(organic.value)>0 and organic.value.path().read_bytes()!=first_bytes
    screenshot(page, "organic")
    assert pieces(page)==a and pieces(page,"B")==b
    click(page, "#edit-fusion")
    assert not fusion(page), "Opening the editor must not persist a remodeled fusion"
    assert pieces(page)==a and pieces(page,"B")==b
    click(page, "#finish-fusion")
    expect(page.locator("#assembly-stl")).to_be_enabled(timeout=30000)
    assert not fusion(page)
    with page.expect_download() as unchanged:
        click(page,"#assembly-stl")
    assert unchanged.value.path().read_bytes()==organic.value.path().read_bytes()
    expect(page.locator("#reset-fusion")).to_be_hidden()
    page.reload()
    page.evaluate("location.hash='#taller/escultura'");page.locator("#viewer canvas").wait_for()
    click(page, "#combine")
    assert page.locator("#sculpt-fusion-mode").input_value()=="organic"
    expect(page.locator("#assembly-stl")).to_be_enabled(timeout=30000)
    print("OK artistic fusion: reframe painting, remote inputs, hybrid balance, organic material, STL, edit and reload",flush=True)


def selection_groups(page, mobile=False):
    page.goto(ORIGIN + "?sculptControls=full#taller/pintura")
    page.evaluate("location.hash='#taller/escultura'");page.locator("#viewer canvas").wait_for()
    click(page, '[data-shape="sphere"]')
    click(page, "#sculpt-assembly-toggle")
    click(page, '[data-tool="translate"]')
    reveal(page, "#pose-x").fill("-1.5")
    reveal(page, "#pose-x").press("Tab")
    click(page, '[data-shape="cube"]')
    click(page, "#sculpt-assembly-toggle")
    click(page, '[data-tool="translate"]')
    reveal(page, "#pose-x").fill("1.5")
    reveal(page, "#pose-x").press("Tab")
    originals = pieces(page)
    click(page, "#sculpt-clear-selection")
    expect(page.locator("#sculpt-selection-count")).to_have_text("0 piezas")
    click(page, "#sculpt-select")
    click(page, "#front-view")
    canvas = page.locator(CANVAS)
    canvas.scroll_into_view_if_needed()
    img = canvas_image(page)
    pts = clay_mask(img)
    box = canvas.bounding_box()
    def tap_piece(side, modifiers=None):
        half = [p for p in pts if (p[0] < img.width/2) == (side == "left")]
        assert half, "source missing"
        x = box["x"] + box["width"] * sum(p[0] for p in half)/len(half)/img.width
        y = box["y"] + box["height"] * sum(p[1] for p in half)/len(half)/img.height
        if mobile: page.touchscreen.tap(x,y)
        else:
            if modifiers: page.keyboard.down(modifiers)
            page.mouse.click(x,y)
            if modifiers: page.keyboard.up(modifiers)
    # Actual raycast and multiple selection in the viewport, not the list.
    tap_piece("left")
    expect(page.locator("#sculpt-selection-count")).to_have_text("1 pieza")
    if mobile:
        click(page, "#sculpt-multi")
        canvas.scroll_into_view_if_needed()
        box = canvas.bounding_box()
    tap_piece("right", "Shift")
    expect(page.locator("#sculpt-selection-count")).to_have_text("2 piezas")
    assert pieces(page) == originals
    click(page, "#group-pieces")
    grouped = pieces(page)
    assert grouped[0]["group"] == grouped[1]["group"]
    assert [{k:v for k,v in p.items() if k!="group"} for p in grouped] == originals
    click(page, "#sculpt-clear-selection")
    # Click a member selects the whole group; tap toggles when Varias is active.
    click(page, "#front-view")
    canvas.scroll_into_view_if_needed()
    box = canvas.bounding_box()
    tap_piece("left")
    expect(page.locator("#sculpt-selection-count")).to_have_text("2 piezas")
    click(page, '[data-tool="translate"]')
    reveal(page, "#pose-y").fill("2")
    reveal(page, "#pose-y").press("Tab")
    moved = pieces(page)
    assert all(abs(p["position"][1]-2)<.001 for p in moved)
    assert all(p["position"][0]==q["position"][0] for p,q in zip(moved,grouped))
    click(page, "#duplicate-piece")
    duplicated = pieces(page)
    assert len(duplicated)==4 and duplicated[:2]==moved
    copies=duplicated[2:]
    assert copies[0]["group"]==copies[1]["group"]!=moved[0]["group"]
    for c,o in zip(sorted(copies,key=lambda p:p["shape"]),sorted(moved,key=lambda p:p["shape"])):
        assert c["id"]!=o["id"] and c["clay"]==o["clay"]
        assert c["position"][0]-o["position"][0] > 4
        assert abs((c["position"][0]-o["position"][0])-(copies[0]["position"][0]-next(p["position"][0] for p in moved if p["shape"]==copies[0]["shape"])))<.0001
    expect(page.locator("#sculpt-selection-count")).to_have_text("2 piezas")
    click(page, "#sculpt-undo")
    assert pieces(page)==moved
    click(page, "#sculpt-redo")
    assert pieces(page)==duplicated
    click(page, "#ungroup-pieces")
    assert pieces(page)[:2]==moved and all("group" not in p for p in pieces(page)[2:])
    click(page, "#sculpt-select-all")
    expect(page.locator("#sculpt-selection-count")).to_have_text("4 piezas")
    click(page, "#sculpt-clear-selection")
    expect(page.locator("#sculpt-selection-count")).to_have_text("0 piezas")
    page.reload()
    page.evaluate("location.hash='#taller/escultura'");page.locator("#viewer canvas").wait_for()
    click(page, "#sculpt-select-all")
    expect(page.locator("#sculpt-selection-count")).to_have_text("4 piezas")
    assert pieces(page)[:2]==moved
    click(page, "#front-view")
    assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
    screenshot(page,"selection-groups-"+str(mobile))
    print("OK groups: viewport multiple selection, group, move center, clone independent, undo, ungroup, all, reload", "touch" if mobile else "mouse",flush=True)


def paste_in_place(page, mobile=False):
    page.goto(ORIGIN + "?sculptControls=full#taller/escultura")
    page.locator(CANVAS).wait_for()
    click(page, '[data-shape="cylinder"]')
    click(page, "#sculpt-assembly-toggle")
    click(page, '[data-tool="translate"]')
    reveal(page, "#pose-x").fill("1.25")
    reveal(page, "#pose-x").press("Tab")
    original = pieces(page)[0]
    click(page, "#copy-piece")
    assert pieces(page) == [original]
    for method in (["button"] if mobile else ["button", "keyboard"]):
        if method == "button":
            click(page, "#paste-piece-in-place")
        else:
            page.locator("#copy-piece").focus()
            page.keyboard.press("Control+Shift+V")
        current = pieces(page)
        assert len(current) == 2 and current[0] == original
        copy = current[1]
        assert copy["id"] != original["id"]
        assert {k:v for k,v in copy.items() if k!="id"} == {k:v for k,v in original.items() if k!="id"}
        click(page, "#sculpt-undo")
        assert pieces(page) == [original]
        click(page, "#sculpt-redo")
        assert pieces(page) == current
        click(page, "#sculpt-undo")
    click(page, "#paste-piece")
    current = pieces(page)
    assert len(current) == 2 and current[0] == original
    assert abs(current[1]["position"][0] - original["position"][0]) > 1
    assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
    print("OK clipboard: in-place paste, original intact, undo/redo, separated paste", "touch" if mobile else "mouse", flush=True)


def ring_base(page):
    page.goto(ORIGIN + "?sculptControls=full#taller/pintura")
    page.evaluate("location.hash='#taller/escultura'");page.locator("#viewer canvas").wait_for()
    reveal(page, "#base-size-x").fill("2")
    reveal(page, "#base-size-y").fill(".8")
    reveal(page, "#base-size-z").fill("2")
    click(page, '[data-shape="torus"]')
    original = pieces(page)
    assert original[0]["shape"] == "torus" and original[0]["baseSize"] == [2,.8,2]
    assert_clay_visible(page)
    click(page, "#front-view")
    click(page, "#sculpt-carve")
    draw_brush(page)
    edited = pieces(page)
    assert edited != original
    click(page, "#sculpt-undo")
    assert pieces(page) == original
    click(page, "#sculpt-redo")
    assert pieces(page) == edited
    page.reload()
    page.evaluate("location.hash='#taller/escultura'");page.locator("#viewer canvas").wait_for()
    assert pieces(page) == edited
    assert_clay_visible(page)
    print("OK torus: custom dimensions, editable surface, undo/redo and reload",flush=True)


def advanced(page):
    page.goto(ORIGIN + "?sculptControls=full#taller/pintura")
    page.evaluate("location.hash='#taller/escultura'");page.locator("#viewer canvas").wait_for()
    expect(page.locator(CANVAS)).to_be_visible()
    click(page, "#free-clay")
    assert len(pieces(page)) == 1 and pieces(page)[0].get("clay")
    first_id = pieces(page)[0]["id"]
    initial = pieces(page)
    # All brushes operate on the same editable geometry. Work on a roughened surface.
    for i, tool in enumerate(["add", "carve", "smooth", "pull", "pinch", "flatten"]):
        select_one(page, first_id)
        click(page, "#frame")
        click(page, "#front-view")
        click(page, "#sculpt-" + tool)
        expect(page.locator("#sculpt-" + tool)).to_have_attribute("aria-pressed", "true")
        old = pieces(page)
        draw_brush(page, i)
        assert pieces(page) != old, f"{tool} did not change the saved geometry"
    assert initial != pieces(page)
    # Camera motion must not write geometry even while a brush is selected.
    sculpted = pieces(page)
    before_frame = canvas_image(page).tobytes()
    click(page, "#navigate")
    draw_brush(page)
    assert pieces(page) == sculpted, "Camera navigation mutated the piece"
    assert canvas_image(page).tobytes() != before_frame, "Camera gesture did not change view"
    click(page, "#navigate")
    click(page, "#frame")
    click(page, "#sculpt-add")
    reveal(page, "#clay-symmetry").select_option("x")
    draw_brush(page, 2)
    symmetric = pieces(page)
    assert symmetric != sculpted, "Symmetry gesture did not produce material"
    click(page, "#sculpt-undo")
    assert pieces(page) == sculpted
    click(page, "#sculpt-redo")
    assert pieces(page) == symmetric
    reveal(page, "#clay-symmetry").select_option("none")

    # Copy/paste independent ids and mutable clay data, selecting the new copy.
    original = piece(page, first_id)
    click(page, "#copy-piece")
    click(page, "#paste-piece")
    assert len(pieces(page)) == 2
    copied = next(p for p in pieces(page) if p["id"] != first_id)
    clone_id = copied["id"]
    assert copied.get("clay") == original.get("clay")
    assert copied.get("grid") == original.get("grid")
    assert copied["position"] != original["position"]
    click(page, "#sculpt-undo")
    assert len(pieces(page)) == 1
    click(page, "#sculpt-redo")
    assert {p["id"] for p in pieces(page)} == {first_id, clone_id}
    select_one(page, clone_id)
    click(page, "#isolate")
    click(page, "#frame")
    click(page, "#front-view")
    click(page, "#sculpt-carve")
    draw_brush(page)
    assert piece(page, clone_id)["clay"] != copied["clay"]
    assert piece(page, first_id) == original
    click(page, "#isolate")
    screenshot(page, "independent-copy")
    select_many(page, [first_id, clone_id])
    click(page, "#group-pieces")
    grouped = pieces(page)
    assert grouped[0].get("group") and grouped[0]["group"] == grouped[1]["group"]
    click(page, "#sculpt-undo")
    assert all(not p.get("group") for p in pieces(page))
    click(page, "#sculpt-redo")
    assert pieces(page) == grouped
    select_many(page, [first_id, clone_id])
    click(page, "#ungroup-pieces")
    assert all(not p.get("group") for p in pieces(page))
    select_one(page, clone_id)

    # Cutting preview/cancel must not mutate original, confirm creates independent fragments.
    prior_cut = pieces(page)
    reveal(page, "#cut-axis").select_option("x")
    set_range(page, "#cut-position", .5)
    reveal(page, "#cut-keep").select_option("both")
    click(page, "#cut-preview")
    assert pieces(page) == prior_cut
    screenshot(page, "cut-preview")
    click(page, "#cut-cancel")
    assert pieces(page) == prior_cut
    click(page, "#cut-preview")
    click(page, "#cut-confirm")
    fragments = pieces(page)
    new_parts = [p for p in fragments if p["id"] != first_id]
    assert len(new_parts) >= 2 and clone_id not in {p["id"] for p in fragments}
    assert len({p["id"] for p in fragments}) == len(fragments)
    occupied = lambda p: sum(b.bit_count() for b in base64.b64decode(p["clay"]))
    assert sum(occupied(p) for p in new_parts) == occupied(next(p for p in prior_cut if p["id"] == clone_id))
    print(f"Cut preserved material in {len(new_parts)} connected fragments", flush=True)
    assert piece(page, first_id) == original
    click(page, "#sculpt-undo")
    assert pieces(page) == prior_cut
    click(page, "#sculpt-redo")
    assert pieces(page) == fragments
    page.reload()
    page.evaluate("location.hash='#taller/escultura'");page.locator("#viewer canvas").wait_for()
    assert pieces(page) == fragments

    # A clean separate project for robust overlapping boolean preview.
    click(page, "#work-b")
    click(page, '[data-shape="sphere"]')
    click(page, '[data-shape="sphere"]')
    overlap = pieces(page, "B")
    assert len(overlap) == 2
    select_many(page, [p["id"] for p in overlap])
    reveal(page, "#boolean-mode").select_option("union")
    click(page, "#boolean-preview")
    assert pieces(page, "B") == overlap
    click(page, "#boolean-cancel")
    assert pieces(page, "B") == overlap
    click(page, "#boolean-preview")
    click(page, "#boolean-confirm")
    joined = pieces(page, "B")
    assert len(joined) == 1 and joined[0].get("clay")
    click(page, "#sculpt-undo")
    assert pieces(page, "B") == overlap
    click(page, "#sculpt-redo")
    assert pieces(page, "B") == joined
    with page.expect_download() as capture:
        click(page, "#export-selection-stl")
    assert check_stl(capture.value) > 0
    click(page, "#sculpt-undo")
    select_many(page, [p["id"] for p in overlap])
    reveal(page, "#boolean-mode").select_option("difference")
    reveal(page, "#keep-cutters").check()
    click(page, "#boolean-preview")
    click(page, "#boolean-confirm")
    cut_result = pieces(page, "B")
    assert len(cut_result) == 2 and sum(p["id"] in {o["id"] for o in overlap} for p in cut_result) == 1
    click(page, "#sculpt-undo")
    assert pieces(page, "B") == overlap
    select_many(page, [p["id"] for p in overlap])
    reveal(page, "#boolean-mode").select_option("union")
    click(page, "#boolean-preview")
    click(page, "#boolean-confirm")
    joined = pieces(page, "B")
    click(page, "#combine")
    expect(page.locator("#sculpt-result-title")).to_be_visible()
    # Original contribution stays unchanged through preview/edit/invalid combinations.
    assert pieces(page) == fragments and pieces(page, "B") == joined
    print("OK advanced workshop: six brushes, camera/symmetry, undo/redo, independent copy, groups, cuts, boolean preview, storage", flush=True)


def quick_tools(page):
    page.goto(ORIGIN + "?sculptControls=full#taller/pintura")
    page.evaluate("location.hash='#taller/escultura'");page.locator("#viewer canvas").wait_for()
    click(page, "#free-clay")
    click(page, "#front-view")
    canvas = page.locator(CANVAS)
    canvas.scroll_into_view_if_needed()
    box = canvas.bounding_box()
    x, y = box["x"] + box["width"]*.5, box["y"] + box["height"]*.5
    original = pieces(page)
    page.mouse.click(x, y, button="right")
    expect(page.locator("#quick-tools")).to_be_visible()
    if ARTIFACTS:
        Path(ARTIFACTS).mkdir(exist_ok=True, parents=True)
        page.screenshot(path=str(Path(ARTIFACTS) / "quick-tools.png"))
    assert pieces(page) == original
    click(page, '#quick-tools [data-command="#sculpt-carve"]')
    expect(page.locator("#sculpt-carve")).to_have_attribute("aria-pressed", "true")
    expect(page.locator("#quick-tools")).to_be_hidden()
    assert pieces(page) == original
    page.mouse.move(x, y)
    page.mouse.down(button="right")
    page.mouse.move(x + 48, y + 20, steps=6)
    page.mouse.up(button="right")
    expect(page.locator("#quick-tools")).to_be_hidden()
    assert pieces(page) == original
    page.keyboard.down("Space")
    expect(page.locator("#navigate")).to_have_attribute("aria-pressed", "true")
    page.mouse.move(x, y)
    page.mouse.down()
    page.mouse.move(x+35, y+10, steps=5)
    page.mouse.up()
    page.keyboard.up("Space")
    expect(page.locator("#sculpt-carve")).to_have_attribute("aria-pressed", "true")
    assert pieces(page) == original
    for key, brush in zip("123456", ["add","carve","smooth","pull","pinch","flatten"]):
        page.keyboard.press(key)
        expect(page.locator("#sculpt-" + brush)).to_have_attribute("aria-pressed", "true")
    page.keyboard.press("q")
    expect(page.locator("#quick-tools")).to_be_visible()
    page.keyboard.press("Escape")
    expect(page.locator("#quick-tools")).to_be_hidden()
    page.keyboard.press("1")
    page.mouse.click(x, y, button="right")
    expect(page.locator("#quick-tools")).to_be_visible()
    # Click outside the palette on the viewport; dismiss without sculpting.
    menu = page.locator("#quick-tools").bounding_box()
    dismiss_x = box["x"] + 15 if menu["x"] > box["x"] + 25 else box["x"] + box["width"] - 15
    page.mouse.click(dismiss_x, box["y"] + box["height"]*.5)
    expect(page.locator("#quick-tools")).to_be_hidden()
    assert pieces(page) == original
    click(page, "#front-view")
    draw_brush(page)
    assert pieces(page) != original
    page.keyboard.press("Control+z")
    assert pieces(page) == original
    print("OK quick tools: right click vs drag, keyboard, space navigation, dismiss, sculpt and undo", flush=True)


def mobile_workshop(page):
    page.goto(ORIGIN + "?sculptControls=full#taller/pintura")
    page.evaluate("location.hash='#taller/escultura'");page.locator("#viewer canvas").wait_for()
    click(page, "#free-clay")
    assert len(pieces(page)) == 1
    click(page, "#quick-tools-trigger")
    expect(page.locator("#quick-tools")).to_be_visible()
    click(page, '#quick-tools [data-command="#sculpt-add"]')
    expect(page.locator("#quick-tools")).to_be_hidden()
    expect(page.locator("#sculpt-add")).to_have_attribute("aria-pressed", "true")
    assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
    canvas = page.locator(CANVAS)
    canvas.scroll_into_view_if_needed()
    click(page, "#frame")
    click(page, "#front-view")
    canvas.scroll_into_view_if_needed()
    box = canvas.bounding_box()
    old = pieces(page)
    page.touchscreen.tap(box["x"] + box["width"] * .5, box["y"] + box["height"] * .5)
    page.wait_for_timeout(100)
    assert pieces(page) != old, "Touch on clay did not write geometry"
    click(page, "#navigate")
    assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
    before = pieces(page)
    click(page, "#zoom-in")
    click(page, "#top-view")
    assert pieces(page) == before
    screenshot(page, "workshop-mobile")
    print("OK touch: sculpt tap, camera/zoom/top view, no horizontal overflow", flush=True)



def provenance(page):
    page.goto(ORIGIN + "?sculptControls=full#taller/pintura")
    click(page, ".project-menu summary")
    click(page, "#example")
    click(page, "#join")
    original = page.locator("#mixed-painting").evaluate("c=>c.toDataURL()")
    click(page, "#paint-provenance")
    expect(page.locator("#paint-provenance-canvas")).to_be_visible()
    expect(page.locator("#mixed-painting")).to_be_hidden()
    expect(page.locator("#paint-provenance-legend")).to_be_visible()
    assert page.locator("#mixed-painting").evaluate("c=>c.toDataURL()") == original
    distinct = page.locator("#paint-provenance-canvas").evaluate("""c=>{
      const d=c.getContext('2d').getImageData(0,0,c.width,c.height).data;
      const tags = new Set();
      for(let i=0;i<d.length;i+=4) if(d[i+3]===255) tags.add(d.slice(i,i+3).join(','));
      return [...tags];
    }""")
    assert all(c in distinct for c in ["55,154,137","219,117,83","145,112,203"]), distinct
    screenshot(page,"provenance-paint")
    click(page, "#show-relief")
    expect(page.locator("#relief-viewer canvas")).to_be_visible()
    click(page, "#show-relief")
    reveal(page, "#paint-fusion-mode").select_option("original")
    reveal(page, "#paint-fusion-mode").select_option("creative")
    click(page, "#paint-provenance")
    assert page.locator("#mixed-painting").evaluate("c=>c.toDataURL()") == original
    click(page,"#paint-provenance")
    page.reload()
    expect(page.locator("#paint-provenance-canvas")).to_be_visible()
    page.evaluate("location.hash='#taller/escultura'");page.locator("#viewer canvas").wait_for()
    click(page, '[data-shape="cube"]')
    a = pieces(page)
    click(page, "#work-b")
    click(page, '[data-shape="sphere"]')
    b = pieces(page,"B")
    click(page, "#combine")
    expect(page.locator("#sculpt-provenance")).to_be_enabled(timeout=30000)
    reveal(page,"#sculpt-fusion-mode").select_option("organic")
    with page.expect_download() as first:
        click(page,"#assembly-stl")
    first_bytes = first.value.path().read_bytes()
    click(page,"#sculpt-provenance")
    expect(page.locator("#sculpt-provenance-legend")).to_be_visible()
    screenshot(page,"provenance-organic")
    with page.expect_download() as second:
        click(page,"#assembly-stl")
    assert second.value.path().read_bytes()==first_bytes
    reveal(page,"#sculpt-fusion-mode").select_option("manual")
    expect(page.locator("#sculpt-provenance")).to_be_enabled()
    reveal(page,"#sculpt-fusion-mode").select_option("hybrid")
    set_range(page,"#fusion-balance",.2)
    before=canvas_image(page).tobytes()
    set_range(page,"#fusion-balance",.8)
    assert canvas_image(page).tobytes()!=before
    expect(page.locator("#sculpt-provenance-hint")).to_contain_text("No es autoría exacta")
    click(page,"#edit-fusion")
    expect(page.locator("#sculpt-provenance-legend")).to_be_visible()
    assert not fusion(page)
    click(page,"#front-view")
    # Carve within the existing bounded volume, without requesting grid growth.
    click(page,"#sculpt-carve")
    set_range(page,"#fusion-radius",.15)
    draw_brush(page)
    assert fusion(page) and len(fusion(page))==1
    expect(page.locator("#sculpt-provenance")).to_be_disabled()
    click(page,"#sculpt-undo")
    assert not fusion(page)
    expect(page.locator("#sculpt-provenance-legend")).to_be_visible()
    click(page,"#sculpt-redo")
    assert fusion(page)
    click(page,"#finish-fusion")
    expect(page.locator("#sculpt-provenance")).to_be_enabled()
    expect(page.locator("#sculpt-provenance-legend")).to_be_visible()
    expect(page.locator("#sculpt-provenance-hint")).to_contain_text("material de la unión original")
    assert fusion(page)[0].get("surfaceReference")
    click(page,"#reset-fusion")
    expect(page.locator("#sculpt-provenance")).to_be_enabled()
    expect(page.locator("#sculpt-provenance-legend")).to_be_visible()
    assert pieces(page)==a and pieces(page,"B")==b
    page.reload()
    page.evaluate("location.hash='#taller/escultura'");page.locator("#viewer canvas").wait_for()
    click(page,"#combine")
    expect(page.locator("#sculpt-provenance")).to_be_checked()
    expect(page.locator("#sculpt-provenance-legend")).to_be_visible()
    assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
    print("OK provenance: A/B/shared, relief, unchanged PNG/STL, balance, edit/reset, reload and layout",flush=True)


def recognizable_fusion(page):
    page.goto(ORIGIN + "?sculptControls=full#taller/pintura")
    page.evaluate("location.hash='#taller/escultura'");page.locator("#viewer canvas").wait_for()
    def base(shape, dimensions):
        for axis, value in zip("xyz", dimensions):
            reveal(page, "#base-size-"+axis).fill(str(value))
        click(page, f'[data-shape="{shape}"]')
    base("cylinder", [2.1,.4,1.3])
    a=pieces(page)
    click(page,"#work-b")
    base("cone",[1.3,1.2,1.3])
    reveal(page,"#pose-x").fill("0")
    reveal(page,"#pose-x").press("Tab")
    reveal(page,"#pose-y").fill("0")
    reveal(page,"#pose-y").press("Tab")
    base("cone",[1,1.1,1])
    for axis,value in [("x",0),("y",1.1),("z",0)]:
        reveal(page,"#pose-"+axis).fill(str(value))
        reveal(page,"#pose-"+axis).press("Tab")
    b=pieces(page,"B")
    assert len(a)==1 and len(b)==2
    click(page,"#combine")
    expect(page.locator("#assembly-stl")).to_be_enabled(timeout=30000)
    click(page,"#front-view")
    click(page,"#check-print")
    expect(page.locator("#print-report")).to_be_visible()
    def palette_mask(image, author):
        w,h=image.size
        return [(i%w,i//w) for i,(r,g,b) in enumerate(image.getdata())
                if ((g>r+25 and b>r+18 and g>75) if author=="A" else (r>g+15 and r>b+22 and r>80))]
    # Miniatures must have the same participant hues as the fused map.
    for owner in ["A","B"]:
        preview=page.locator("#sculpt-preview-"+owner.lower())
        image=Image.open(io.BytesIO(base64.b64decode(preview.evaluate("c=>c.toDataURL()").split(",")[1]))).convert("RGB")
        assert len(palette_mask(image,owner))>80, "Wrong miniature color: "+owner
    with page.expect_download() as first:
        click(page,"#assembly-stl")
    click(page,"#sculpt-provenance")
    image=canvas_image(page)
    mask_a,mask_b=palette_mask(image,"A"),palette_mask(image,"B")
    assert len(mask_a)>150 and len(mask_b)>150,(len(mask_a),len(mask_b))
    assert sum(y for x,y in mask_b)/len(mask_b) < sum(y for x,y in mask_a)/len(mask_a), "Cones must be above the cylinder"
    screenshot(page,"recognizable-fusion-"+str(page.viewport_size["width"]))
    with page.expect_download() as second:
        click(page,"#assembly-stl")
    original_stl=first.value.path().read_bytes()
    assert check_stl(second.value)>0 and second.value.path().read_bytes()==original_stl
    click(page,"#edit-fusion")
    expect(page.locator("#sculpt-provenance-legend")).to_be_visible()
    expect(page.locator("#sculpt-provenance")).to_be_enabled()
    assert not fusion(page)
    click(page,"#navigate")
    click(page,"#zoom-in")
    click(page,"#front-view")
    click(page,"#finish-fusion")
    expect(page.locator("#sculpt-provenance-legend")).to_be_visible()
    expect(page.locator("#sculpt-provenance")).to_be_checked()
    expect(page.locator("#reset-fusion")).to_be_hidden()
    assert not fusion(page)
    with page.expect_download() as no_edit:
        click(page,"#assembly-stl")
    assert no_edit.value.path().read_bytes()==original_stl
    # Reload both after Finalizar and directly during an untouched edit session.
    for during in [False,True]:
        if during:
            click(page,"#edit-fusion")
        page.reload()
        page.evaluate("location.hash='#taller/escultura'");page.locator("#viewer canvas").wait_for()
        click(page,"#combine")
        expect(page.locator("#sculpt-provenance-legend")).to_be_visible()
        assert not fusion(page)
        with page.expect_download() as restored:
            click(page,"#assembly-stl")
        assert restored.value.path().read_bytes()==original_stl
    set_range(page,"#fusion-strength",.2)
    with page.expect_download() as low:
        click(page,"#assembly-stl")
    set_range(page,"#fusion-strength",1)
    with page.expect_download() as high:
        click(page,"#assembly-stl")
    assert low.value.path().read_bytes()!=high.value.path().read_bytes()
    assert pieces(page)==a and pieces(page,"B")==b
    assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
    print("OK recognizable fusion: cones above cylinder, correct colors, no-op edit/reload unchanged STL and provenance",flush=True)

def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--suite", choices=["all", "baseline", "advanced", "mobile", "quick", "artistic", "provenance", "recognizable", "ring", "groups", "clipboard"], default="all")
    args = parser.parse_args()
    launch = {
        "args": ["--no-sandbox", "--no-proxy-server", "--enable-unsafe-swiftshader", "--use-gl=angle", "--use-angle=swiftshader"]
    }
    if os.environ.get("SCULPT_BROWSER"):
        launch["executable_path"] = os.environ["SCULPT_BROWSER"]
    with sync_playwright() as playwright:
        browser = playwright.chromium.launch(**launch)
        suites = []
        if args.suite in ["all", "baseline"]:
            suites.extend([("desktop A/B", lambda page: regression(page, False), False),
                           ("mobile A/B", lambda page: regression(page, True), True)])
        if args.suite in ["all", "artistic"]:
            suites.append(("artistic fusion", artistic_composition, False))
        if args.suite in ["all", "advanced"]:
            suites.append(("advanced", advanced, False))
        if args.suite in ["all", "quick"]:
            suites.append(("quick tools", quick_tools, False))
        if args.suite in ["all", "mobile"]:
            suites.append(("mobile workshop", mobile_workshop, True))
        if args.suite in ["all", "provenance"]:
            suites.extend([("provenance desktop", provenance, False), ("provenance mobile", provenance, True)])
        if args.suite in ["all", "recognizable"]:
            suites.extend([("recognizable desktop", recognizable_fusion, False), ("recognizable mobile", recognizable_fusion, True)])
        if args.suite in ["all", "ring"]:
            suites.append(("torus base", ring_base, False))
        if args.suite in ["all", "groups"]:
            suites.extend([("groups desktop", lambda page: selection_groups(page), False), ("groups mobile", lambda page: selection_groups(page, True), True)])
        if args.suite in ["all", "clipboard"]:
            suites.extend([("clipboard desktop", paste_in_place, False), ("clipboard mobile", lambda page: paste_in_place(page, True), True)])
        failures = []
        for name, test, mobile in suites:
            page = browser.new_page(
                viewport={"width": 390 if mobile else 1440, "height": 844 if mobile else 980},
                has_touch=mobile, is_mobile=mobile, accept_downloads=True,
            )
            page.set_default_timeout(12000)
            errors = []
            page.on("pageerror", lambda error: errors.append(str(error)))
            try:
                test(page)
                assert not errors, errors
            except Exception as error:
                screenshot(page, "failed-" + name.replace(" ", "-").replace("/", "-"))
                status = page.locator("#sculpt-status").text_content()
                failures.append((name, str(error), status, errors))
                print("FAILED", name, repr(error), "status:", status, "page errors:", errors, flush=True)
                import traceback
                traceback.print_exc()
            finally:
                page.close()
        browser.close()
        if failures:
            raise SystemExit(1)


if __name__ == "__main__":
    main()

