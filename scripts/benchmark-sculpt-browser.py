#!/usr/bin/env python3
"""Measure an actual 10-second brush workload per case on local Vite.
Requires Playwright/Pillow and Chromium; SCULPT_BROWSER selects the binary.
Headed GPU by default; --software is a functional smoke test only.
FPS counts animation callbacks, not GPU-presented frames; remesh rate is separate.
"""
import argparse
import importlib.util
import json
import math
import os
import platform
import time
from pathlib import Path
from playwright.sync_api import sync_playwright

spec = importlib.util.spec_from_file_location("qa", Path(__file__).with_name("verify-sculpt-workshop.py"))
qa = importlib.util.module_from_spec(spec)
spec.loader.exec_module(qa)

def renderer_info(page):
    return page.locator(qa.CANVAS).evaluate("""canvas => {
      const gl=canvas.getContext('webgl2');
      if(!gl || gl.isContextLost()) return null;
      const debug=gl.getExtension('WEBGL_debug_renderer_info');
      return {vendor:debug?gl.getParameter(debug.UNMASKED_VENDOR_WEBGL):null,
        renderer:debug?gl.getParameter(debug.UNMASKED_RENDERER_WEBGL):null,
        glVersion:gl.getParameter(gl.VERSION),pixelRatio:devicePixelRatio,
        viewport:[innerWidth,innerHeight],drawingBuffer:[gl.drawingBufferWidth,gl.drawingBufferHeight]};
    }""")


def measure(page, union, software, tool):
    page.goto(qa.ORIGIN.rstrip("/") + "/?benchmark=1#taller/escultura")
    page.locator(qa.CANVAS).wait_for()
    page.bring_to_front()
    gpu=renderer_info(page)
    assert gpu and gpu["renderer"], "WebGL2 renderer unavailable; cannot identify benchmark hardware"
    fallback=any(x in gpu["renderer"].lower() for x in ("swiftshader","llvmpipe","softpipe","software","disabled","basic render"))
    if not software:
        assert not fallback, f"Software renderer detected: {gpu}; rerun with --software only for smoke tests"
    qa.click(page, '[data-shape="cylinder"]' if not union else '[data-shape="sphere"]')
    if union:
        qa.click(page, "#work-b")
        qa.click(page, '[data-shape="cylinder"]')
        qa.click(page, "#combine")
        qa.click(page, "#edit-fusion")
    qa.click(page, "#front-view")
    qa.click(page, "#sculpt-"+tool)
    canvas = page.locator(qa.CANVAS)
    canvas.scroll_into_view_if_needed()
    image = qa.canvas_image(page)
    mask = qa.clay_mask(image)
    assert len(mask)>200, "No visible clay"
    xs,ys=zip(*mask)
    cx=(max(xs)+min(xs))/2; cy=(max(ys)+min(ys))/2
    radius=min(max(xs)-min(xs),max(ys)-min(ys))*.10
    box=canvas.bounding_box()
    points=[]
    for i in range(32):
        x,y=min(mask,key=lambda p:(p[0]-cx-radius*math.cos(i*math.tau/32))**2+(p[1]-cy-radius*math.sin(i*math.tau/32))**2)
        points.append((box["x"]+x*box["width"]/image.width,box["y"]+y*box["height"]/image.height))
    before=qa.fusion(page) if union else qa.pieces(page)
    page.mouse.move(*points[0])
    page.evaluate("""() => {
      performance.clearMeasures();
      window.svBench={start:performance.now(),frames:[],memoryStart:performance.memory?.usedJSHeapSize??null,active:true};
      function tick(t){if(!svBench.active)return;svBench.frames.push(t);requestAnimationFrame(tick);}
      requestAnimationFrame(tick);
    }""")
    page.mouse.down()
    started=time.monotonic()
    i=0
    try:
        while time.monotonic()-started<10:
            page.mouse.move(*points[i%len(points)])
            i+=1
            page.wait_for_timeout(16)
    finally:
        page.mouse.up()
    page.evaluate("() => {svBench.active=false;svBench.end=performance.now();}")
    # The final surface may be in flight after pointerup. Allow the latest
    # preview to settle before reading the worker timings.
    page.wait_for_timeout(500)
    result=page.evaluate("""() => {
      const elapsed=svBench.end-svBench.start;
      function stats(a){a.sort((x,y)=>x-y);return {n:a.length,p50:a.length?a[Math.floor((a.length-1)*.5)]:null,p95:a.length?a[Math.floor((a.length-1)*.95)]:null};}
      const samples=name=>stats(performance.getEntriesByName(name,'measure').map(e=>e.duration));
      return {elapsedMs:elapsed,fps:svBench.frames.length*1000/elapsed,
        frameIntervalMs:stats(svBench.frames.slice(1).map((t,i)=>t-svBench.frames[i])),
        remeshMs:samples('shadowverse.remesh'),brushToRenderMs:samples('shadowverse.brush-to-render'),
        previewMainThreadMs:samples('shadowverse.preview-main-thread'),stampMainThreadMs:samples('shadowverse.brush-stamp-main-thread'),inputMainThreadMs:samples('shadowverse.brush-input-main-thread'),renderSubmitMs:samples('shadowverse.brush-render-submit'),
        heapBefore:svBench.memoryStart,heapAfter:performance.memory?.usedJSHeapSize??null,
        userAgent:navigator.userAgent,hardwareConcurrency:navigator.hardwareConcurrency};
    }""")
    after=qa.fusion(page) if union else qa.pieces(page)
    assert before!=after, "Brush did not change geometry"
    assert result["remeshMs"]["n"]>0 and result["brushToRenderMs"]["n"]>0, "No updates recorded"
    return {"case":"union" if union else "cylinder","tool":tool,"pointerMoves":i,
            "softwareRequested":software,"rendererLooksSoftware":fallback,
            "gpu":gpu,"remeshUpdatesPerSecond":result["remeshMs"]["n"]*1000/result["elapsedMs"],
            **result}

if __name__=="__main__":
    parser=argparse.ArgumentParser()
    parser.add_argument("--software",action="store_true",help="Software WebGL smoke test; not hardware acceptance")
    parser.add_argument("--tool",choices=["add","carve","both"],default="both")
    args=parser.parse_args()
    # Headed by default, using the system GPU. Only request software explicitly.
    opts={"headless":args.software}
    if args.software:
        opts["args"]=["--use-gl=angle","--use-angle=swiftshader","--enable-unsafe-swiftshader"]
    if os.environ.get("SCULPT_BROWSER"):opts["executable_path"]=os.environ["SCULPT_BROWSER"]
    with sync_playwright() as p:
        browser=p.chromium.launch(**opts)
        try:
            for tool in (["add","carve"] if args.tool=="both" else [args.tool]):
                for union in [False,True]:
                    context=browser.new_context(viewport={"width":1440,"height":900})
                    try:
                        print(json.dumps({"machine":platform.platform(),"processor":platform.processor(),"browser":browser.version,**measure(context.new_page(),union,args.software,tool)}),flush=True)
                    finally:context.close()
        finally:browser.close()
