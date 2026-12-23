"""Run against npm run dev; SCULPT_URL and SCULPT_BROWSER are optional."""
import os
from playwright.sync_api import sync_playwright, expect
origin=os.getenv('SCULPT_URL','http://127.0.0.1:4196/')
with sync_playwright() as p:
    browser=p.chromium.launch(executable_path=os.getenv('SCULPT_BROWSER'),args=['--no-sandbox','--no-proxy-server'])
    for width,height in [(1440,900),(390,844)]:
        page=browser.new_page(viewport={'width':width,'height':height},is_mobile=width<500,has_touch=width<500)
        errors=[];page.on('pageerror',lambda error:errors.append(str(error)))
        page.goto(origin+'#taller/pintura')
        page.locator('.project-menu summary').click()
        page.locator('#paint-native-size').select_option('1024')
        for ident in ['canvas-a','canvas-b','retouch-canvas']:
            assert page.locator('#'+ident).evaluate('c=>c.width')==1024
        page.locator('.project-menu summary').click()
        page.locator('#example').click()
        page.locator('#join').click()
        expect(page.locator('#mixed-painting')).to_be_visible()
        assert page.locator('#mixed-painting').evaluate('c=>c.width')==1024
        before=page.locator('#canvas-a').evaluate('c=>c.toDataURL()')
        page.reload()
        expect(page.locator('#mixed-painting')).to_be_visible()
        assert page.locator('#canvas-a').evaluate('c=>c.toDataURL()')==before
        assert page.evaluate('document.documentElement.scrollWidth <= innerWidth+1')
        # Actual Canvas2D methods, independent of UI tool choice.
        result=page.evaluate("""async ()=>{
          const {Painting}=await import('/src/painting.ts');
          const {encodeBlock}=await import('/src/paint-region.ts');
          const {writeLargePaintDraft,readLargePaintDraft}=await import('/src/paint-draft-storage.ts');
          const canvas=document.createElement('canvas');
          const paint=new Painting(canvas,()=>({}),()=>{},()=>{});
          paint.restoreResolution(1024);
          const pixel=(x,y)=>Array.from(canvas.getContext('2d').getImageData(x,y,1,1).data);
          const source={x:10,y:10,width:2,height:2};
          const pixels=new Uint8ClampedArray(64);
          for(let i=0;i<16;i++)pixels.set([i*16,0,0,255],i*4);
          const block=encodeBlock(4,4,pixels);
          if(!paint.applyRegion({tool:'region',source,placement:{x:11,y:11,scale:1,angle:0},mode:'paste',pixels:block}))throw Error('paste failed');
          const exact=JSON.stringify(pixel(21,20))===JSON.stringify([16,0,0,255]);
          const detail=paint.readRegion(source);
          const copied=JSON.stringify([...detail.data])===JSON.stringify([...pixels]);
          const original=canvas.toDataURL();
          paint.applyRegion({tool:'region',source,placement:{x:31,y:31,scale:1,angle:0},mode:'move'});
          const moved=pixel(61,60)[0]===16&&pixel(21,20)[3]===0;
          paint.undo();const undone=canvas.toDataURL()===original;paint.redo();
          const saved=canvas.toDataURL(),layers=paint.exportLayers();
          paint.restoreLayers(layers,1024);const reloaded=canvas.toDataURL()===saved;
          const native=paint.renderForExport(1024)===canvas;
          const large='x'.repeat(6*1024*1024);
          await writeLargePaintDraft(large);
          const stored=(await readLargePaintDraft())===large;
          return {exact,copied,moved,undone,reloaded,native,stored};
        }""")
        assert all(result.values()),result
        assert not errors,errors
        print(width,height,'canvas',page.locator('#canvas-a').bounding_box(),result,flush=True)
        page.close()
    browser.close()
