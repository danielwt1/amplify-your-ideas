#!/usr/bin/env python3
"""WebGL regression for delayed add/carve previews and gesture cancellation."""
import importlib.util
import os
from pathlib import Path
from playwright.sync_api import sync_playwright

spec=importlib.util.spec_from_file_location("qa",Path(__file__).with_name("verify-sculpt-workshop.py"))
qa=importlib.util.module_from_spec(spec)
spec.loader.exec_module(qa)

def run(page):
    # Delay delivery even if the worker has already computed a result. A stale
    # callback after terminate cannot overwrite undo, cancellation or another piece.
    page.add_init_script("""(() => {
      const Original=window.Worker;
      window.Worker=class extends Original {
        constructor(url,opts){
          super(url,opts);
          if(!String(url).includes('brush-preview-worker'))return;
          Object.defineProperty(this,'onmessage',{set(fn){
            this.addEventListener('message',e=>setTimeout(()=>fn.call(this,e),350));
          }});
        }
      };
    })()""")
    page.goto(qa.ORIGIN.rstrip("/")+"/#taller/escultura")
    page.locator(qa.CANVAS).wait_for()
    qa.click(page,'[data-shape="cylinder"]')
    qa.click(page,"#front-view")
    before=qa.pieces(page)
    for tool in ("carve","add"):
        qa.click(page,"#sculpt-"+tool)
        qa.draw_brush(page)
        edited=qa.pieces(page)
        assert edited!=before,tool
        qa.click(page,"#sculpt-undo")
        assert qa.pieces(page)==before
        page.wait_for_timeout(700)
        qa.assert_clay_visible(page)
        qa.click(page,"#sculpt-redo")
        assert qa.pieces(page)==edited
        page.wait_for_timeout(700)
        qa.assert_clay_visible(page)
        before=edited
    # Dense motion with the left button held. The queued samples must end
    # up as a single undo entry, even if intermediate mesh updates are delayed.
    qa.click(page,"#sculpt-carve")
    qa.draw_brush(page,2,steps=96)
    stretched=qa.pieces(page)
    assert stretched!=before
    qa.click(page,"#sculpt-undo")
    assert qa.pieces(page)==before
    qa.click(page,"#sculpt-redo")
    assert qa.pieces(page)==stretched
    before=stretched
    qa.click(page,"#sculpt-add")
    # Start a fresh visible stroke, then cancel before releasing the mouse.
    canvas=page.locator(qa.CANVAS)
    img=qa.canvas_image(page)
    points=qa.clay_mask(img)
    assert points
    x,y=min(points,key=lambda p:(p[0]-img.width/2)**2+(p[1]-img.height/2)**2)
    box=canvas.bounding_box()
    page.mouse.move(box["x"]+x*box["width"]/img.width,box["y"]+y*box["height"]/img.height)
    baseline=qa.pieces(page)
    page.mouse.down()
    page.mouse.move(box["x"]+(x+12)*box["width"]/img.width,box["y"]+y*box["height"]/img.height,steps=3)
    page.keyboard.press("Escape")
    page.mouse.up()
    page.wait_for_timeout(700)
    assert qa.pieces(page)==baseline
    qa.assert_clay_visible(page)
    page.reload()
    page.locator(qa.CANVAS).wait_for()
    assert qa.pieces(page)==baseline
    qa.assert_clay_visible(page)
    print("OK asynchronous brush preview, undo/redo, cancellation, reload",flush=True)

if __name__=="__main__":
    opts={"args":["--enable-unsafe-swiftshader","--use-gl=angle","--use-angle=swiftshader"]}
    if os.environ.get("SCULPT_BROWSER"):opts["executable_path"]=os.environ["SCULPT_BROWSER"]
    with sync_playwright() as p:
        browser=p.chromium.launch(**opts)
        try:
            page=browser.new_page(viewport={"width":1440,"height":900})
            errors=[]
            page.on("pageerror",lambda e:errors.append(str(e)))
            run(page)
            assert not errors,errors
        finally:browser.close()
