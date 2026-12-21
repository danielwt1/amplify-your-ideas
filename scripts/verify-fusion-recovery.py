#!/usr/bin/env python3
"""Regression: a failed automatic union must keep both sources visible."""
import json, os, subprocess
from playwright.sync_api import sync_playwright, expect
from pathlib import Path
import sys
sys.path.insert(0,str(Path(__file__).parent))
from importlib import import_module
helpers=import_module("verify-sculpt-workshop")
fixture=subprocess.check_output(["node","--input-type=module","-e", """
import {makeClayBase,encodePieces} from './src/sculpture.ts';
const a=makeClayBase('cylinder',0,[2.5,.26,.95]),d=makeClayBase('sphere',0,[1.2,.25,.7]);
const b=makeClayBase('cone',0,[1.1,1.15,1.1]),c=makeClayBase('cone',0,[1.3,1.2,1.3]);
a.rotation=[0,.2,0];d.position=[4.5,0,.1];b.position=[0,1.1,0];c.position=[0,0,0];
console.log(JSON.stringify([encodePieces([a,d]),encodePieces([b,c])]));
"""],text=True)
a,b=json.loads(fixture)
with sync_playwright() as p:
    opts={"args":["--no-sandbox","--no-proxy-server","--enable-unsafe-swiftshader","--use-gl=angle","--use-angle=swiftshader"]}
    if os.getenv("SCULPT_BROWSER"): opts["executable_path"]=os.environ["SCULPT_BROWSER"]
    browser=p.chromium.launch(**opts)
    for width,height in [(1440,980),(390,844)]:
        page=browser.new_page(viewport={"width":width,"height":height},has_touch=width<500,is_mobile=width<500)
        errors=[]
        page.on("pageerror",lambda error: errors.append(str(error)))
        page.goto(helpers.ORIGIN + "#taller/pintura")
        for owner,value in [("A",a),("B",b)]:
            page.evaluate("([k,v])=>localStorage.setItem(k,v)",[f"shadowverse-sculptor-{owner}-v1",value])
        page.reload()
        page.evaluate("location.hash='#taller/escultura'");page.locator("#viewer canvas").wait_for()
        helpers.click(page,"#combine")
        expect(page.locator("#fusion-recovery")).to_be_visible(timeout=30000)
        expect(page.locator("#fusion-recovery-reason")).to_contain_text("puente demasiado largo")
        expect(page.locator("#assembly-stl")).to_be_disabled()
        expect(page.locator("#sculpt-provenance")).to_be_disabled()
        img=helpers.canvas_image(page)
        colors=list(img.getdata())
        assert sum(r>g+12 and r>b+16 and r>65 for r,g,b in colors)>100
        assert sum(g>r+25 and b>r+18 and g>75 for r,g,b in colors)>100
        assert helpers.pieces(page)==json.loads(a)["pieces"]
        assert helpers.pieces(page,"B")==json.loads(b)["pieces"]
        helpers.click(page,"#fusion-retry-manual")
        expect(page.locator("#fusion-recovery")).to_be_visible()
        expect(page.locator("#assembly-stl")).to_be_disabled()
        # Correct the excessively distant fragment in a fresh persisted draft.
        saved=json.loads(a);saved["pieces"][1]["position"][0]=2.15
        page.evaluate("v=>localStorage.setItem('shadowverse-sculptor-A-v1',JSON.stringify(v))",saved)
        page.reload()
        page.evaluate("location.hash='#taller/escultura'");page.locator("#viewer canvas").wait_for()
        helpers.click(page,"#combine")
        helpers.reveal(page,"#sculpt-fusion-mode").select_option("hybrid")
        expect(page.locator("#assembly-stl")).to_be_enabled(timeout=30000)
        expect(page.locator("#fusion-recovery")).to_be_hidden()
        expect(page.locator("#sculpt-provenance")).to_be_enabled()
        helpers.assert_clay_visible(page)
        assert not errors,errors
        print("OK recovery",width,height,flush=True)
        page.close()
    browser.close()
