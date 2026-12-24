"""Local Vite + synthetic public publications; no writes to Amplify."""
import os
from playwright.sync_api import sync_playwright, expect

origin=os.environ.get("SCULPT_URL","http://127.0.0.1:4196/").rstrip("/")
with sync_playwright() as p:
    browser=p.chromium.launch(executable_path=os.environ.get("SCULPT_BROWSER"),args=["--use-gl=angle","--use-angle=swiftshader","--enable-unsafe-swiftshader"])
    try:
        for w,h in [(1440,900),(390,844)]:
            page=browser.new_page(viewport={"width":w,"height":h},has_touch=w<500)
            errors=[];page.on("pageerror",lambda e:errors.append(str(e)))
            page.goto(origin+"/#menu")
            page.locator("#game-home").wait_for()
            page.evaluate("""async()=>{
              const {mountMuseum}=await import('/src/gallery/museum.ts');
              const {encodeSurface,sanitizePng}=await import('/src/gallery/artifacts.ts');
              const png=side=>{const c=document.createElement('canvas');c.width=c.height=side;const x=c.getContext('2d');x.fillStyle='#b87850';x.fillRect(0,0,side,side);x.fillStyle='#8acbbb';x.fillRect(side/3,side/5,side/3,side*.6);return sanitizePng(c.toDataURL().split(',')[1],side,side===128?100000:1500000,true);};
              const surface=encodeSurface({positions:[0,0,0,1,0,0,0,1,0,0,0,1],indices:[0,2,1,0,1,3,1,2,3,2,0,3]});
              const base={authors:[{slot:'A',name:'A'},{slot:'B',name:'B'}],thumbnail:png(128),publishedAt:'2026-12-24T00:00:00Z'};
              const items=[{...base,id:'00000000-0000-0000-0000-000000000001',title:'Mar de colores',mode:'painting',artifact:png(512)},{...base,id:'00000000-0000-0000-0000-000000000002',title:'Pieza de arcilla',mode:'sculpture',artifact:surface}];
              const summary=items.map(({artifact,...v})=>v);
              const rpc=async(name,args)=>({error:null,data:name.endsWith('_list')?{items:summary,next:null}:name.endsWith('_get')?items.find(x=>x.id===args.p_id)??null:null});
              document.getElementById('game-home').hidden=true;document.getElementById('game-museum').hidden=false;
              const museum=mountMuseum(rpc,()=>undefined,hash=>window.__visited=hash);
              window.__testMuseum=museum;museum.render('museum');
            }""")
            canvas=page.locator("#museum-room canvas")
            expect(canvas).to_be_visible(timeout=10000)
            page.get_by_role("button",name="Obra →",exact=True).click()
            expect(page.locator(".museum-room-info strong")).to_have_text("Mar de colores")
            expect(page.locator(".museum-room-info small").last).to_have_text("Obra original",timeout=10000)
            page.get_by_role("button",name="Obra →",exact=True).click()
            expect(page.locator(".museum-room-info strong")).to_have_text("Pieza de arcilla")
            expect(page.locator(".museum-room-info small").last).to_have_text("Obra original",timeout=10000)
            page.get_by_role("button",name="Ver obra",exact=True).click()
            assert page.evaluate("window.__visited")=="#obra/00000000-0000-0000-0000-000000000002"
            page.get_by_role("button",name="Entrada",exact=True).click()
            canvas.focus()
            before=canvas.screenshot()
            page.keyboard.down("w");page.wait_for_timeout(450);page.keyboard.up("w")
            assert before!=canvas.screenshot(),"camera did not move"
            assert page.evaluate("document.documentElement.scrollWidth<=innerWidth+1")
            page.get_by_role("button",name="Galería",exact=True).click()
            expect(page.locator("#museum-grid .museum-card")).to_have_count(2)
            expect(canvas).to_have_count(0)
            assert not errors,errors
            print(w,h,"OK museum room, painting, exact sculpture, navigation, list fallback")
            page.close()
    finally:browser.close()
