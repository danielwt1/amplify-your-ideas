#!/usr/bin/env python3
"""Actual browser regression for selection-local delete, history and keyboard."""
import importlib.util
import os
from pathlib import Path
from playwright.sync_api import expect, sync_playwright

spec = importlib.util.spec_from_file_location("qa", Path(__file__).with_name("verify-sculpt-workshop.py"))
qa = importlib.util.module_from_spec(spec)
spec.loader.exec_module(qa)

def run(page, mobile):
    page.goto(qa.ORIGIN.rstrip("/") + "/?sculptControls=full#taller/escultura")
    page.locator(qa.CANVAS).wait_for()
    remove = page.locator("#remove-piece")
    expect(remove).to_be_disabled()
    qa.click(page, '[data-shape="sphere"]')
    qa.click(page, '[data-shape="cube"]')
    qa.click(page, "#work-b")
    qa.click(page, '[data-shape="cone"]')
    other = qa.pieces(page,"B")
    qa.click(page, "#work-a")
    original = qa.pieces(page)
    victim = original[-1]["id"]
    qa.select_one(page,victim)
    expect(remove).to_be_visible()
    expect(remove).to_be_enabled()
    qa.screenshot(page,"delete-selected-"+str(mobile))
    qa.click(page,"#remove-piece")
    expected = [p for p in original if p["id"] != victim]
    assert qa.pieces(page) == expected
    assert qa.pieces(page,"B") == other
    expect(remove).to_be_disabled()
    qa.click(page,"#sculpt-undo")
    assert qa.pieces(page) == original
    expect(remove).to_be_enabled()
    qa.click(page,"#sculpt-redo")
    assert qa.pieces(page) == expected
    qa.click(page,"#sculpt-undo")
    if not mobile:
        qa.select_one(page,victim)
        page.locator(qa.CANVAS).focus()
        page.keyboard.press("Delete")
        assert qa.pieces(page) == expected
        qa.click(page,"#sculpt-undo")
        assert qa.pieces(page) == original
    qa.click(page,"#sculpt-select-all")
    expect(remove).to_have_text("Eliminar 2")
    qa.click(page,"#remove-piece")
    assert qa.pieces(page) == []
    assert qa.pieces(page,"B") == other
    expect(remove).to_be_disabled()
    qa.click(page,"#sculpt-undo")
    assert qa.pieces(page) == original
    page.reload()
    page.locator(qa.CANVAS).wait_for()
    assert qa.pieces(page) == original and qa.pieces(page,"B") == other
    assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
    print("OK delete selection, undo/redo, independent B, reload:", "mobile" if mobile else "desktop",flush=True)

if __name__=="__main__":
    opts={"args":["--enable-unsafe-swiftshader","--use-gl=angle","--use-angle=swiftshader"]}
    if os.environ.get("SCULPT_BROWSER"):opts["executable_path"]=os.environ["SCULPT_BROWSER"]
    with sync_playwright() as p:
        browser=p.chromium.launch(**opts)
        try:
            for mobile in (False,True):
                context=browser.new_context(viewport={"width":390 if mobile else 1440,"height":844 if mobile else 980},has_touch=mobile,is_mobile=mobile)
                try:
                    page=context.new_page()
                    errors=[]
                    page.on("pageerror",lambda e:errors.append(str(e)))
                    run(page,mobile)
                    assert not errors,errors
                finally:context.close()
        finally:browser.close()
