"""Browser regression for two-contact sculpting and pen pressure (CDP simulation)."""
from playwright.sync_api import sync_playwright
import os,json
URL=os.environ.get('SCULPT_URL','http://127.0.0.1:4196')
with sync_playwright() as w:
 b=w.chromium.launch(executable_path=os.environ.get('SCULPT_BROWSER'),args=['--no-sandbox','--no-proxy-server','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader'])
 m=b.new_page(viewport={'width':390,'height':844},is_mobile=True,has_touch=True)
 errors=[];m.on('pageerror',lambda e:errors.append(str(e)))
 m.goto(URL + "?sculptControls=full#taller/pintura");m.evaluate("location.hash='#taller/escultura'");m.locator("#viewer canvas").wait_for();m.locator('[data-shape=cube]').tap();m.locator('#front-view').tap();m.locator('#viewer canvas').scroll_into_view_if_needed();m.wait_for_timeout(400)
 assert m.locator('#hand-multi-hint').is_visible()
 m.locator('#hand-two-finger').check()
 m.locator('#viewer canvas').scroll_into_view_if_needed()
 m.locator('#hand-radius').evaluate("el=>{el.value='1.15';el.dispatchEvent(new Event('input',{bubbles:true}))}")
 r=m.locator('#viewer canvas').bounding_box(); print('mobile viewport',r,flush=True)
 cdp=m.context.new_cdp_session(m)
 saved=lambda:m.evaluate("localStorage.getItem('shadowverse-sculptor-A-v1')")
 base=saved();x=r['x']+r['width']/2;y=r['y']+r['height']*.45
 start=[(x-22,y),(x+22,y)]
 def touch(kind,pts):
  cdp.send('Input.dispatchTouchEvent',{'type':kind,'touchPoints':[{'x':xx,'y':yy,'id':i} for i,(xx,yy) in enumerate(pts)]})
 def drag(end,reverse=False,cancel=False):
  touch('touchStart',start);m.wait_for_timeout(80)
  touch('touchMove',end);m.wait_for_timeout(350)
  if reverse:touch('touchMove',start);m.wait_for_timeout(350)
  touch('touchCancel' if cancel else 'touchEnd',[]);m.wait_for_timeout(550)
 for name,end in [('pinch',[(x-8,y),(x+8,y)]),('spread',[(x-45,y),(x+45,y)]),('turn',[(x-12,y-25),(x+12,y+25)])]:
  drag(end);edited=saved();assert edited!=base,name+' unchanged'
  m.locator('#sculpt-undo').tap();m.wait_for_timeout(180);assert saved()==base,name+' undo'
  m.locator('#sculpt-redo').tap();m.wait_for_timeout(180);assert saved()==edited,name+' redo'
  m.locator('#sculpt-undo').tap();m.wait_for_timeout(180);assert saved()==base,name+' undo2'
  print(name,'undo/redo exact',flush=True)
 end=[(x-42,y-12),(x+45,y+12)]
 drag(end,reverse=True);assert saved()==base,'two finger reversal'
 drag(end,cancel=True);assert saved()==base,'two finger cancel'
 # A first contact can move before the second arrives. One undo restores all.
 touch('touchStart',[start[0]]);touch('touchMove',[(x-30,y-12)]);m.wait_for_timeout(300)
 touch('touchStart',[(x-30,y-12),start[1]]);touch('touchMove',end);m.wait_for_timeout(350);touch('touchEnd',[]);m.wait_for_timeout(500)
 assert saved()!=base,'progressive second contact';m.locator('#sculpt-undo').tap();assert saved()==base,'one undo after progressive contact'
 # Entering navigation explicitly restores two-finger camera controls.
 m.locator('#navigate').tap();drag(end);assert saved()==base,'camera changed sculpture';m.locator('#navigate').tap()
 m.locator('#front-view').tap();m.locator('#viewer canvas').scroll_into_view_if_needed();m.wait_for_timeout(300)
 print('reversal, cancel, progressive contact and navigation passed',flush=True)
 assert not errors,errors
 p=b.new_page(viewport={'width':1440,'height':980});p.goto(URL + "?sculptControls=full#taller/pintura");p.evaluate("location.hash='#taller/escultura'");p.locator("#viewer canvas").wait_for();p.locator('[data-shape=cylinder]').click();p.locator('#front-view').click();p.wait_for_timeout(300)
 r=p.locator('#viewer canvas').bounding_box();x=r['x']+r['width']*.5;y=r['y']+r['height']*.43
 c=p.context.new_cdp_session(p);snap=lambda:p.evaluate("localStorage.getItem('shadowverse-sculptor-A-v1')");before=snap()
 def pen(force,up_force):
  c.send('Input.dispatchMouseEvent',{'type':'mousePressed','x':x,'y':y,'button':'left','buttons':1,'clickCount':1,'pointerType':'pen','force':force})
  c.send('Input.dispatchMouseEvent',{'type':'mouseMoved','x':x+100,'y':y+70,'button':'left','buttons':1,'pointerType':'pen','force':force})
  p.wait_for_timeout(300)
  c.send('Input.dispatchMouseEvent',{'type':'mouseReleased','x':x+100,'y':y+70,'button':'left','buttons':0,'clickCount':1,'pointerType':'pen','force':up_force})
  p.wait_for_timeout(350)
 pen(.2,0);low=snap();assert low!=before,'pen low no change'
 p.locator('#sculpt-undo').click();p.wait_for_timeout(250);assert snap()==before
 pen(.2,.2);assert json.loads(snap())==json.loads(low),'release zero pressure changed geometry'
 p.locator('#sculpt-undo').click();p.wait_for_timeout(250);pen(1,0);assert json.loads(snap())!=json.loads(low),'pressure ignored'
 print('simulated pen pressure and lift passed',flush=True)
 b.close()
