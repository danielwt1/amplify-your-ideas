#!/usr/bin/env python3
"""Real WebGL shadows with a workshop-created sculpture; verify immutable STL."""
import os,io,hashlib,math
from PIL import Image,ImageChops
from playwright.sync_api import sync_playwright,expect
def change(p,id,v):
    p.locator(id).evaluate('(e,v)=>{e.value=v;e.dispatchEvent(new Event("input",{bubbles:true}));e.dispatchEvent(new Event("change",{bubbles:true}));}',str(v))
def shot(p):
    return Image.open(io.BytesIO(p.locator('#light-viewer canvas').screenshot())).convert('RGB')
def diff(a,b):
    return sum(px!=(0,0,0) for px in ImageChops.difference(a,b).getdata())
def stl(p):
    with p.expect_download() as dl:p.locator('#assembly-stl').click()
    return hashlib.sha256(dl.value.path().read_bytes()).hexdigest()
def click(p,selector):
    node=p.locator(selector)
    if not node.is_visible():
        for s in node.locator('xpath=ancestor::details[not(@open)]/summary').all():
            if s.is_visible():s.click()
    node.click()
def run(p):
    p.goto(os.getenv('SCULPT_URL','http://127.0.0.1:4196/') + "#taller/pintura")
    p.evaluate("location.hash='#taller/escultura'");p.locator("#viewer canvas").wait_for();click(p,'[data-shape=cylinder]');click(p,'#work-b');click(p,'[data-shape=cone]');click(p,'#combine')
    expect(p.locator('#assembly-stl')).to_be_enabled(timeout=30000)
    before=stl(p)
    click(p,'#light-open');expect(p.locator('#light-viewer canvas')).to_be_visible(timeout=20000)
    p.locator('#light-view').select_option('shadow')
    a=shot(p)
    change(p,'#light-azimuth-1',180);b=shot(p);assert diff(a,b)>200,'moving light changes shadow'
    # The receiver lies outside the work's projected central footprint;
    # changing azimuth at fixed elevation must move actual shadow pixels,
    # not just recolor the sculpture. Top camera has a fixed orientation.
    w,h=a.size
    outer=sum(max(abs(x-w/2),abs(y-h/2))>h*.17 and
              max(abs(u-v) for u,v in zip(a.getpixel((x,y)),b.getpixel((x,y))))>12
              for y in range(0,h,2) for x in range(0,w,2))
    assert outer>20, f'No moving projected shadow outside the sculpture: {outer}' 
    p.locator('#light-enabled-2').check();c=shot(p);assert diff(b,c)>200,'second light changes shadow'
    p.locator('#light-material').select_option('sources');d=shot(p);assert diff(c,d)>200
    p.locator('#light-receiver').select_option('wall');e=shot(p);assert diff(d,e)>200
    p.locator('#light-close').click();assert stl(p)==before
    p.reload();p.evaluate("location.hash='#taller/escultura'");p.locator("#viewer canvas").wait_for();click(p,'#combine');click(p,'#light-open')
    expect(p.locator('#light-azimuth-1')).to_have_value('180')
    expect(p.locator('#light-enabled-2')).to_be_checked()
    expect(p.locator('#light-material')).to_have_value('sources')
    p.locator('#light-close').click();assert stl(p)==before
    assert p.evaluate('document.documentElement.scrollWidth<=innerWidth')
    print('OK lighting',p.viewport_size,'shadow changes; both lights; receiver; material; reload; STL immutable',flush=True)
with sync_playwright() as pw:
    opts={'args':['--no-sandbox','--no-proxy-server','--enable-unsafe-swiftshader','--use-gl=angle','--use-angle=swiftshader']}
    if os.getenv('SCULPT_BROWSER'):opts['executable_path']=os.environ['SCULPT_BROWSER']
    browser=pw.chromium.launch(**opts)
    for mobile in [False,True]:
        p=browser.new_page(viewport={'width':390 if mobile else 1440,'height':844 if mobile else 980},has_touch=mobile,is_mobile=mobile,accept_downloads=True)
        errors=[];p.on('pageerror',lambda e:errors.append(str(e)));run(p);assert not errors,errors;p.close()
    browser.close()
