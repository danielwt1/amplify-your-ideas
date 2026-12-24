#!/usr/bin/env python3
"""UI regression: settings and unchanged meshes do not trigger scene extraction.
Run against local preview with WebGL; this is not an FPS acceptance benchmark."""
import importlib.util
import os
from pathlib import Path
from playwright.sync_api import sync_playwright

spec = importlib.util.spec_from_file_location("qa", Path(__file__).with_name("verify-sculpt-workshop.py"))
qa = importlib.util.module_from_spec(spec)
spec.loader.exec_module(qa)

def run(page):
    page.goto(qa.ORIGIN.rstrip("/") + "/?benchmark=1#taller/escultura")
    page.locator(qa.CANVAS).wait_for()
    qa.click(page, '[data-shape="cylinder"]')
    assert len(qa.pieces(page)) == 1
    before = qa.pieces(page)
    count = lambda: page.evaluate("performance.getEntriesByName('shadowverse.scene-extraction','measure').length")
    initial = count()
    assert initial >= 1
    for value in (.7, 1.1, 1.5, 2.5, 1.5):
        qa.set_range(page, "#hand-sensitivity", value)
    qa.set_range(page, "#hand-radius", .9)
    qa.reveal(page, "#sculpt-hand-mode").select_option("stretch")
    assert count() == initial, "Changing settings extracted the scene"
    assert qa.pieces(page) == before, "Settings changed geometry"
    qa.click(page, '[data-shape="cone"]')
    assert len(qa.pieces(page)) == 2
    assert count() == initial + 1, "Adding a shape rebuilt unchanged geometry"
    qa.click(page, "#sculpt-carve")
    assert count() == initial + 1, "Changing tool rebuilt unchanged geometry"
    assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
    qa.screenshot(page, "sculpt-interaction")
    print("OK: brush settings and selection do not extract; one new mesh on add", flush=True)

if __name__ == "__main__":
    opts = {"args":["--enable-unsafe-swiftshader","--use-gl=angle","--use-angle=swiftshader"]}
    if os.environ.get("SCULPT_BROWSER"):
        opts["executable_path"]=os.environ["SCULPT_BROWSER"]
    with sync_playwright() as p:
        browser=p.chromium.launch(**opts)
        try:
            page=browser.new_page(viewport={"width":1440,"height":980})
            errors=[]
            page.on("pageerror",lambda e:errors.append(str(e)))
            run(page)
            assert not errors,errors
        finally:
            browser.close()
