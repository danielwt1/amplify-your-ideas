from playwright.sync_api import sync_playwright
from pathlib import Path
import hashlib, struct, os
with sync_playwright() as w:
 b=w.chromium.launch(executable_path=os.environ.get('SCULPT_BROWSER'),args=['--no-sandbox','--no-proxy-server','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader'])
 p=b.new_page(viewport={'width':1440,'height':980},accept_downloads=True);p.set_default_timeout(10000)
 errors=[];p.on('pageerror',lambda e:errors.append(e.stack))
 p.goto(os.environ.get('SCULPT_URL','http://127.0.0.1:4196') + "?sculptControls=full#taller/pintura");p.evaluate("location.hash='#taller/escultura'");p.locator("#viewer canvas").wait_for();p.locator('[data-shape=cylinder]').click()
 v=p.locator('#viewer canvas');v.wait_for();p.locator('#front-view').click();p.wait_for_timeout(450)
 assert p.locator('#sculpt-hands').get_attribute('aria-pressed')=='true'
 assert p.locator('#sculpt-precision').get_attribute('open') is None
 saved=lambda: p.evaluate("localStorage.getItem('shadowverse-sculptor-A-v1')")
 base=saved();print('created',len(base),v.bounding_box(),flush=True)
 r=v.bounding_box();x=r['x']+r['width']*.5;y=r['y']+r['height']*.43
 p.mouse.click(x,y);p.wait_for_timeout(200);assert saved()==base,'click changed'
 for mode in ['grab','press','stretch','bend','squeeze','twist']:
  p.locator('#sculpt-hand-mode').select_option(mode);p.wait_for_timeout(150);r=v.bounding_box();x=r['x']+r['width']*.5;y=r['y']+r['height']*.43
  p.mouse.move(x,y);p.mouse.down();p.mouse.move(x+125,y+80,steps=10);p.wait_for_timeout(250);p.mouse.up();p.wait_for_timeout(300)
  assert saved()!=base, mode+' no change'
  edited=saved()
  if mode=='grab' and os.environ.get('SCULPT_SCREENSHOTS'):p.screenshot(path=os.path.join(os.environ['SCULPT_SCREENSHOTS'],'hands-desktop.png'))
  p.locator('#sculpt-undo').click();p.wait_for_timeout(150);assert saved()==base,mode+' undo'
  p.locator('#sculpt-redo').click();p.wait_for_timeout(150);assert saved()==edited,mode+' redo'
  p.locator('#sculpt-undo').click();p.wait_for_timeout(150);assert saved()==base,mode+' undo2'
  print(mode,'changed, undo+redo exact',flush=True)
 p.locator('#sculpt-hand-mode').select_option('grab');p.mouse.move(x,y);p.mouse.down();p.mouse.move(x+130,y+80,steps=6);p.wait_for_timeout(200);p.mouse.move(x,y,steps=6);p.wait_for_timeout(200);p.mouse.up();p.wait_for_timeout(200);assert saved()==base,'reversal'
 p.mouse.move(x,y);p.mouse.down();p.mouse.move(x+100,y+60,steps=6);p.wait_for_timeout(200);p.mouse.up();p.wait_for_timeout(250);changed=saved();assert changed!=base
 p.reload();p.evaluate("location.hash='#taller/escultura'");p.locator("#viewer canvas").wait_for();v.wait_for();p.wait_for_timeout(400);assert saved()==changed,'reload'
 p.locator('#sculpt-precision summary').click();assert p.locator('#sculpt-carve').is_visible()
 p.locator('#sculpt-carve').click();assert p.locator('#sculpt-carve').get_attribute('aria-pressed')=='true'
 p.locator('#sculpt-edit details').filter(has_text='Archivos del taller').locator('summary').click()
 with p.expect_download() as download:p.locator('#export-selection-stl').click()
 data=Path(download.value.path()).read_bytes();triangles=struct.unpack_from('<I',data,80)[0];assert len(data)==84+50*triangles;print('STL',triangles,hashlib.sha256(data).hexdigest()[:12],flush=True)
 print('errors',errors,flush=True);assert not errors
 m=b.new_page(viewport={'width':390,'height':844},is_mobile=True,has_touch=True);m.goto(os.environ.get('SCULPT_URL','http://127.0.0.1:4196') + "?sculptControls=full#taller/pintura");m.evaluate("location.hash='#taller/escultura'");m.locator("#viewer canvas").wait_for();m.locator('[data-shape=sphere]').tap();m.locator('#front-view').tap();m.locator('#viewer canvas').scroll_into_view_if_needed();m.wait_for_timeout(400);r=m.locator('#viewer canvas').bounding_box();print('mobile',r,flush=True)
 cdp=m.context.new_cdp_session(m)
 def touch(type,pts):cdp.send('Input.dispatchTouchEvent',{'type':type,'touchPoints':[{'x':x,'y':y,'id':i} for i,(x,y) in enumerate(pts)]})
 x=r['x']+r['width']*.5;y=r['y']+r['height']*.5
 old=m.evaluate("localStorage.getItem('shadowverse-sculptor-A-v1')")
 touch('touchStart',[(x,y)]);touch('touchMove',[(x+50,y+30)]);m.wait_for_timeout(400);touch('touchEnd',[]);m.wait_for_timeout(400)
 assert m.evaluate("localStorage.getItem('shadowverse-sculptor-A-v1')")!=old,'mobile gesture unchanged';print('mobile touch gesture OK',flush=True)
 b.close()
