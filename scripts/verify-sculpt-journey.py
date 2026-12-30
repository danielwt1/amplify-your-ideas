#!/usr/bin/env python3
"""End-to-end local sculpting journey: vase, cavity, handle and three copies.

Uses real UI controls and raycast pointer/touch input (no test hooks or writes to
localStorage). Run against a served build with Python Playwright and Pillow:
  SCULPT_URL=http://127.0.0.1:4196/ SCULPT_BROWSER=/usr/bin/chromium \
    python scripts/verify-sculpt-journey.py
"""
import argparse
import base64
from collections import Counter, deque
import importlib.util
import math
import os
from pathlib import Path
import struct

from playwright.sync_api import TimeoutError as PlaywrightTimeout, expect, sync_playwright

spec = importlib.util.spec_from_file_location(
    "workshop_regression", Path(__file__).with_name("verify-sculpt-workshop.py")
)
helpers = importlib.util.module_from_spec(spec)
spec.loader.exec_module(helpers)
click, reveal, pieces = helpers.click, helpers.reveal, helpers.pieces
CANVAS, ORIGIN = helpers.CANVAS, helpers.ORIGIN


def set_number(page, selector, value):
    field = reveal(page, selector)
    field.fill(str(value))
    field.press("Tab")


def base(page, shape, size):
    for axis, value in zip("xyz", size):
        set_number(page, "#base-size-" + axis, value)
    selector = "#free-clay" if shape == "free" else f'[data-shape="{shape}"]'
    before = {p["id"] for p in pieces(page)}
    click(page, selector)
    return next(p for p in pieces(page) if p["id"] not in before)


def get_piece(page, identifier):
    return helpers.piece(page, identifier)


def select(page, identifier):
    helpers.select_one(page, identifier)


def rename(page, identifier, name):
    select(page, identifier)
    field = reveal(page, "#piece-name")
    field.fill(name)
    field.press("Tab")
    assert get_piece(page, identifier)["name"] == name


def ensure_montage(page, selector):
    if not page.locator(selector).is_visible():
        click(page, "#sculpt-assembly-toggle")


def pose(page, identifier, kind, values):
    select(page, identifier)
    button = page.locator(f'[data-tool="{kind}"]')
    if not button.is_visible():
        click(page, "#sculpt-assembly-toggle")
    click(page, f'[data-tool="{kind}"]')
    for axis, value in values.items():
        set_number(page, "#pose-" + axis, value)


def selection(page, primary, rest):
    # Choose the primary last; piece-list assigns the newly selected id as
    # the primary on change (essential for Boolean subtraction).
    select(page, rest[0])
    helpers.select_many(page, [primary, *rest])
    assert page.locator("#piece").input_value() == primary


def drag(page, mobile, at=(.48, .25), delta=(.16, .11)):
    canvas = page.locator(CANVAS)
    canvas.scroll_into_view_if_needed()
    image = helpers.canvas_image(page)
    mask = helpers.clay_mask(image)
    assert len(mask) > 200, "No visible clay for gesture"
    xs, ys = zip(*mask)
    w, h = max(xs) - min(xs), max(ys) - min(ys)
    tx, ty = min(xs) + w * at[0], min(ys) + h * at[1]
    start = min(mask, key=lambda p: (p[0] - tx) ** 2 + (p[1] - ty) ** 2)
    end = min(mask, key=lambda p: (p[0] - start[0] - w * delta[0]) ** 2 +
              (p[1] - start[1] - h * delta[1]) ** 2)
    box = canvas.bounding_box()
    ax = box["x"] + start[0] * box["width"] / image.width
    ay = box["y"] + start[1] * box["height"] / image.height
    bx = box["x"] + end[0] * box["width"] / image.width
    by = box["y"] + end[1] * box["height"] / image.height
    if mobile:
        cdp = page.context.new_cdp_session(page)
        try:
            cdp.send("Input.dispatchTouchEvent", {"type": "touchStart", "touchPoints": [{"x": ax, "y": ay}]})
            for i in range(1, 9):
                cdp.send("Input.dispatchTouchEvent", {"type": "touchMove", "touchPoints": [
                    {"x": ax + (bx - ax) * i / 8, "y": ay + (by - ay) * i / 8}
                ]})
                page.wait_for_timeout(24)
            cdp.send("Input.dispatchTouchEvent", {"type": "touchEnd", "touchPoints": []})
        finally:
            cdp.detach()
    else:
        page.mouse.move(ax, ay)
        page.mouse.down()
        page.mouse.move(bx, by, steps=8)
        page.mouse.up()
    page.wait_for_timeout(200)


def brush(page, identifier, tool, mobile, at=(.48, .25), delta=(.16, .11)):
    select(page, identifier)
    click(page, "#front-view")
    click(page, f"#sculpt-{tool}")
    before = pieces(page)
    drag(page, mobile, at, delta)
    after = pieces(page)
    assert before != after, f"{tool} made no change"
    assert all(get_piece(page, p["id"]) == p for p in before if p["id"] != identifier)
    click(page, "#sculpt-undo")
    assert pieces(page) == before
    click(page, "#sculpt-redo")
    assert pieces(page) == after


def occupied(piece, world):
    """Sample a world point in a non-rotated, unit-scale persisted voxel piece."""
    assert piece["rotation"] == [0, 0, 0] and piece["scale"] == [1, 1, 1]
    grid = piece["grid"]
    p = [math.floor((w - pos - origin) / grid["pitch"])
         for w, pos, origin in zip(world, piece["position"], grid["origin"])]
    x, y, z = p
    nx, ny, nz = grid["dimensions"]
    if not (0 <= x < nx and 0 <= y < ny and 0 <= z < nz):
        return 0
    i = (y * nz + z) * nx + x
    return (base64.b64decode(piece["clay"])[i // 8] >> (i % 8)) & 1


def count_clay(piece):
    return sum(b.bit_count() for b in base64.b64decode(piece["clay"]))


def local_components(piece):
    """Count face-connected components of persisted local clay."""
    nx, ny, nz = piece["grid"]["dimensions"]
    clay = base64.b64decode(piece["clay"])
    remaining = {i for i in range(nx * ny * nz) if (clay[i // 8] >> (i % 8)) & 1}
    count = 0
    while remaining:
        count += 1
        queue = deque([remaining.pop()])
        while queue:
            i = queue.popleft()
            x, y, z = i % nx, i // (nx * nz), (i // nx) % nz
            for a, b, c in ((x-1,y,z), (x+1,y,z), (x,y-1,z), (x,y+1,z), (x,y,z-1), (x,y,z+1)):
                if 0 <= a < nx and 0 <= b < ny and 0 <= c < nz:
                    neighbor = (b * nz + c) * nx + a
                    if neighbor in remaining:
                        remaining.remove(neighbor)
                        queue.append(neighbor)
    return count


def boolean(page, mode, primary, others, keep_cutters=False):
    selection(page, primary, others)
    reveal(page, "#boolean-mode").select_option(mode)
    if mode == "difference":
        reveal(page, "#keep-cutters").set_checked(keep_cutters)
    before = pieces(page)
    click(page, "#boolean-preview")
    assert pieces(page) == before
    expect(page.locator("#boolean-confirm")).to_be_enabled(timeout=30000)
    click(page, "#boolean-cancel")
    assert pieces(page) == before
    click(page, "#boolean-preview")
    expect(page.locator("#boolean-confirm")).to_be_enabled(timeout=30000)
    click(page, "#boolean-confirm")
    after = pieces(page)
    assert before != after, page.locator("#sculpt-status").text_content()
    click(page, "#sculpt-undo")
    assert pieces(page) == before
    click(page, "#sculpt-redo")
    assert pieces(page) == after
    ids_before = {p["id"] for p in before}
    return next(p for p in after if p["id"] not in ids_before)


def stl_closed(page):
    # Check the binary artifact emitted by the real export action: triangle
    # count, finite vertices, nondegenerate faces and edge manifoldness.
    try:
        with page.expect_download(timeout=30000) as download:
            click(page, "#export-selection-stl")
    except PlaywrightTimeout as exc:
        raise AssertionError("STL export rejected: " + page.locator("#sculpt-status").text_content()) from exc
    result = download.value.path().read_bytes()
    n = struct.unpack_from("<I", result, 80)[0]
    assert n > 0 and len(result) == 84 + 50 * n
    edges = Counter()
    directed = Counter()
    for j in range(n):
        data = struct.unpack_from("<12f", result, 84 + j * 50)
        tri = tuple(tuple(data[i:i + 3]) for i in (3, 6, 9))
        assert all(math.isfinite(x) for v in tri for x in v)
        assert len(set(tri)) == 3
        u, v = (tuple(b - a for a, b in zip(tri[0], point)) for point in tri[1:])
        assert any(a != 0 for a in (u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2],
                                     u[0] * v[1] - u[1] * v[0]))
        for a, b in zip(tri, tri[1:] + tri[:1]):
            edges[tuple(sorted((a, b)))] += 1
            directed[(a, b)] += 1
    assert all(n == 2 for n in edges.values()), "STL has boundary or non-manifold edges"
    assert all(directed[(b, a)] == count for (a, b), count in directed.items()), "STL has inconsistent winding"
    return n, result


def copy_piece(page, identifier):
    before = pieces(page)
    select(page, identifier)
    ensure_montage(page, "#copy-piece")
    click(page, "#copy-piece")
    assert pieces(page) == before
    click(page, "#paste-piece")
    after = pieces(page)
    assert all(p in after for p in before)
    new = next(p for p in after if p["id"] not in {q["id"] for q in before})
    assert new["clay"] == get_piece(page, identifier)["clay"]
    assert new["position"] != get_piece(page, identifier)["position"]
    click(page, "#sculpt-undo")
    assert pieces(page) == before
    click(page, "#sculpt-redo")
    assert pieces(page) == after
    return new["id"]


def free_clay_trial(page, mobile):
    """Start independently from a free clay base and check manual placement."""
    page.goto(ORIGIN + "?sculptControls=full#taller/escultura")
    page.locator(CANVAS).wait_for()
    assert not pieces(page)
    for axis, value in zip("xyz", (1.4, 1.2, 1.4)):
        set_number(page, "#base-size-" + axis, value)
    reveal(page, "#place-base").check()
    click(page, "#free-clay")
    assert not pieces(page), "pending base prematurely changed the draft"
    canvas = page.locator(CANVAS)
    canvas.scroll_into_view_if_needed()
    bounds = canvas.bounding_box()
    position = {"x": bounds["width"] * .62, "y": bounds["height"] * .67}
    if mobile:
        canvas.tap(position=position)
    else:
        canvas.click(position=position)
    expect(page.locator('#piece option:not([value=""])')).to_have_count(1)
    clay, = pieces(page)
    assert clay["name"].startswith("Arcilla") and clay["baseSize"] == [1.4, 1.2, 1.4]
    assert abs(clay["position"][0]) + abs(clay["position"][2]) > .01
    for tool, at, delta in [
        ("add", (.3, .3), (.25, .1)), ("flatten", (.45, .45), (.2, .1)),
        ("pull", (.5, .25), (.12, -.08)),
    ]:
        brush(page, clay["id"], tool, mobile, at=at, delta=delta)
    edited = pieces(page)
    assert edited != [clay]
    page.reload()
    page.locator(CANVAS).wait_for()
    assert pieces(page) == edited and not pieces(page, "B")
    helpers.screenshot(page, f"journey-free-clay-{mobile}")
    print(f"OK free clay placement and three brushes: {'touch' if mobile else 'mouse'}", flush=True)


def handle_variant(page, jar, original, mobile):
    handled = copy_piece(page, jar)
    rename(page, handled, "Jarrón con asa")
    position = get_piece(page, handled)["position"]
    handle = base(page, "torus", (1.0, .6, 1.4))
    pose(page, handle["id"], "rotate", {"x": 90})
    pose(page, handle["id"], "translate", {
        "x": position[0] + .85, "y": position[1], "z": position[2]
    })
    select(page, handled)
    selection(page, handled, [handle["id"]])
    ungrouped = pieces(page)
    ensure_montage(page, "#group-pieces")
    click(page, "#group-pieces")
    grouped = pieces(page)
    assert all(get_piece(page, i).get("group") for i in (handled, handle["id"]))
    click(page, "#sculpt-undo")
    assert pieces(page) == ungrouped
    click(page, "#sculpt-redo")
    assert pieces(page) == grouped
    click(page, "#ungroup-pieces")
    assert pieces(page) == ungrouped
    # A disconnected preview must remain recoverable and must not remove the sources.
    pose(page, handle["id"], "translate", {"x": position[0] + 3})
    selection(page, handled, [handle["id"]])
    disconnected = pieces(page)
    reveal(page, "#boolean-mode").select_option("union")
    click(page, "#boolean-preview")
    expect(page.locator("#boolean-confirm")).to_be_disabled()
    assert pieces(page) == disconnected
    click(page, "#boolean-cancel")
    assert pieces(page) == disconnected
    pose(page, handle["id"], "translate", {"x": position[0] + .85})
    joined = boolean(page, "union", handled, [handle["id"]])
    select(page, joined["id"])
    rename(page, joined["id"], "Jarrón con asa unida")
    assert get_piece(page, jar) == original
    select(page, joined["id"])
    click(page, "#isolate")
    click(page, "#frame")
    click(page, "#front-view")
    helpers.assert_clay_visible(page)
    helpers.screenshot(page, f"journey-handle-{mobile}")
    _, final_stl = stl_closed(page)
    final_project = pieces(page)
    page.reload()
    page.locator(CANVAS).wait_for()
    assert pieces(page) == final_project
    select(page, joined["id"])
    _, restored_stl = stl_closed(page)
    assert restored_stl == final_stl
    assert get_piece(page, jar) == original
    assert not pieces(page, "B")
    return final_project


def handle_trial(page, mobile):
    page.goto(ORIGIN + "?sculptControls=full#taller/escultura")
    page.locator(CANVAS).wait_for()
    assert not pieces(page)
    body = base(page, "cylinder", (1.6, 2.2, 1.6))
    cutter = base(page, "cylinder", (1.0, 1.9, 1.0))
    pose(page, cutter["id"], "translate", {"x": 0, "y": 1.55, "z": 0})
    jar = boolean(page, "difference", body["id"], [cutter["id"]])["id"]
    rename(page, jar, "Jarrón original")
    original = get_piece(page, jar)
    project = handle_variant(page, jar, original, mobile)
    print(f"OK independent handle variant: {len(project)} pieces, {'mobile' if mobile else 'desktop'}", flush=True)


def journey(page, mobile):
    page.goto(ORIGIN + "?sculptControls=full#taller/escultura")
    page.locator(CANVAS).wait_for()
    assert not pieces(page)
    body = base(page, "cylinder", (1.6, 2.2, 1.6))
    rename(page, body["id"], "Jarrón - cuerpo")
    # Start from a real editable cylinder, shape its shoulder and carve a
    # decorative stripe; the cavity is made separately with a cylinder tool.
    brush(page, body["id"], "pinch", mobile, at=(.5, .28), delta=(.12, .04))
    brush(page, body["id"], "carve", mobile, at=(.2, .53), delta=(.28, .03))
    brush(page, body["id"], "pull", mobile, at=(.45, .3), delta=(.15, -.06))
    brush(page, body["id"], "smooth", mobile, at=(.22, .53), delta=(.25, .01))
    print("Body shaped", flush=True)
    cutter = base(page, "cylinder", (1.0, 1.9, 1.0))
    pose(page, cutter["id"], "translate", {"x": 0, "y": 1.55, "z": 0})
    cavity = boolean(page, "difference", body["id"], [cutter["id"]])
    assert len(pieces(page)) == 1
    assert occupied(cavity, [0, .2, 0]) == 1, "vase floor lost"
    assert occupied(cavity, [0, 1.7, 0]) == 0, "vase cavity blocked"
    assert occupied(cavity, [.66, 1.7, 0]) == 1, "vase wall lost"
    jar = cavity["id"]
    rename(page, jar, "Jarrón original")
    original = get_piece(page, jar)
    click(page, "#frame")
    click(page, "#top-view")
    helpers.assert_clay_visible(page)
    helpers.screenshot(page, f"journey-cavity-{mobile}")
    select(page, jar)
    triangles, _ = stl_closed(page)
    print("Cavity STL:", triangles, "triangles", flush=True)

    # Three independent variants: a polished surface, a transformed and cut
    # copy, and a copy with a joined handle. The original must stay byte-equal.
    polished = copy_piece(page, jar)
    rename(page, polished, "Jarrón pulido")
    select(page, polished)
    click(page, "#isolate")
    # First make a distinct relief before smoothing it.
    brush(page, polished, "add", mobile, at=(.32, .53), delta=(.23, .07))
    brush(page, polished, "smooth", mobile, at=(.32, .53), delta=(.23, .07))
    click(page, "#isolate")
    assert get_piece(page, jar) == original

    cut_copy = copy_piece(page, jar)
    rename(page, cut_copy, "Jarrón seccionado")
    pose(page, cut_copy, "rotate", {"z": 15})
    pose(page, cut_copy, "scale", {"x": 1.1, "y": .9, "z": 1})
    select(page, cut_copy)
    before = pieces(page)
    cut_source = get_piece(page, cut_copy)
    reveal(page, "#cut-axis").select_option("xy")
    helpers.set_range(page, "#cut-position", .5)
    reveal(page, "#cut-keep").select_option("both")
    click(page, "#cut-preview")
    assert pieces(page) == before
    click(page, "#cut-cancel")
    assert pieces(page) == before
    click(page, "#cut-preview")
    click(page, "#cut-confirm")
    fragments = pieces(page)
    fragment_ids = {p["id"] for p in fragments} - {p["id"] for p in before}
    assert len(fragment_ids) >= 2 and cut_copy not in {p["id"] for p in fragments}
    assert sum(count_clay(p) for p in fragments if p["id"] in fragment_ids) == count_clay(cut_source)
    for fragment_id in fragment_ids:
        fragment = get_piece(page, fragment_id)
        assert fragment["rotation"] == cut_source["rotation"] and fragment["scale"] == cut_source["scale"]
    click(page, "#sculpt-undo")
    assert pieces(page) == before
    click(page, "#sculpt-redo")
    assert pieces(page) == fragments
    cut_exports = []
    for fragment in sorted((p for p in fragments if p["id"] in fragment_ids), key=lambda p: p["name"]):
        assert local_components(fragment) == 1, "cut created a locally disconnected fragment"
        select(page, fragment["id"])
        try:
            stl_closed(page)
        except AssertionError as error:
            cut_exports.append(f"{fragment['name']}: {error}")
            print("CUT EXPORT FAILED:", cut_exports[-1], flush=True)
    assert get_piece(page, jar) == original
    print("Independent transformed fragments:", len(fragment_ids), flush=True)

    final_project = handle_variant(page, jar, original, mobile)
    layout = page.locator(CANVAS).bounding_box()
    assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
    assert not cut_exports, cut_exports
    print(f"OK vase journey: {'touch' if mobile else 'mouse'}; "
          f"{layout['width']:.0f} x {layout['height']:.0f} viewer; {len(final_project)} pieces", flush=True)


def main():
    parser = argparse.ArgumentParser()
    phase = parser.add_mutually_exclusive_group()
    phase.add_argument("--free-clay-only", action="store_true")
    phase.add_argument("--handle-only", action="store_true")
    parser.add_argument("--viewport", choices=["desktop", "mobile", "both"], default="both")
    args = parser.parse_args()
    launch = {"args": ["--no-sandbox", "--no-proxy-server", "--enable-unsafe-swiftshader",
                       "--use-gl=angle", "--use-angle=swiftshader"]}
    if os.environ.get("SCULPT_BROWSER"):
        launch["executable_path"] = os.environ["SCULPT_BROWSER"]
    with sync_playwright() as playwright:
        browser = playwright.chromium.launch(**launch)
        for mobile in (False, True):
            if args.viewport != "both" and mobile != (args.viewport == "mobile"):
                continue
            page = browser.new_page(viewport={"width": 390 if mobile else 1440,
                                              "height": 844 if mobile else 980},
                                    is_mobile=mobile, has_touch=mobile, accept_downloads=True)
            page.set_default_timeout(12000)
            errors = []
            page.on("pageerror", lambda error: errors.append(str(error)))
            try:
                if args.free_clay_only:
                    free_clay_trial(page, mobile)
                elif args.handle_only:
                    handle_trial(page, mobile)
                else:
                    journey(page, mobile)
                assert not errors, errors
            except Exception:
                helpers.screenshot(page, f"journey-failed-{mobile}")
                print("Status:", page.locator("#sculpt-status").text_content(), "errors:", errors, flush=True)
                raise
            finally:
                page.close()
        browser.close()


if __name__ == "__main__":
    main()
