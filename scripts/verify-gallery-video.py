"""Run against Vite dev. Verify media capture, actual rendering and cancellation."""
import os, base64, json, subprocess, tempfile
from playwright.sync_api import sync_playwright
origin=os.getenv('SCULPT_URL','http://127.0.0.1:4196/')
with sync_playwright() as p:
    browser=p.chromium.launch(executable_path=os.getenv('SCULPT_BROWSER'),args=['--no-sandbox','--no-proxy-server','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader'])
    for width,height in [(1440,900),(390,844)]:
        page=browser.new_page(viewport={'width':width,'height':height})
        page.goto(origin+'#museo')
        assert page.locator('#museum-exhibition').is_visible()
        assert page.evaluate('document.documentElement.scrollWidth<=innerWidth+1')
        result=page.evaluate("""async ()=>{
          const {recordArtworkVideo}=await import('/src/gallery/artwork-video.ts');
          const {encodeSurface,sanitizePng}=await import('/src/gallery/artifacts.ts');
          const c=document.createElement('canvas');c.width=c.height=512;
          const ctx=c.getContext('2d');ctx.fillStyle='#ca7644';ctx.fillRect(50,50,200,200);
          const png=sanitizePng(c.toDataURL('image/png').split(',')[1],512,1500000,true);
          const mesh=encodeSurface({positions:[0,0,0,1,0,0,0,1,0,0,0,1],indices:[0,2,1,0,1,3,1,2,3,2,0,3]});
          const base={title:'Obra de prueba',authors:[{slot:'A',name:'A'},{slot:'B',name:'B'}]};
          const output=[];
          for(const [mode,artifact] of [['painting',png],['sculpture',mesh]]){
            const result=await recordArtworkVideo({...base,mode,artifact},new AbortController().signal,()=>{});
            const video=document.createElement('video');const url=URL.createObjectURL(result.blob);
            try{video.src=url;await new Promise((resolve,reject)=>{video.onloadeddata=resolve;video.onerror=reject;setTimeout(()=>reject(Error('decode timeout')),10000);});
              const file=await new Promise((resolve,reject)=>{const r=new FileReader();r.onload=()=>resolve(r.result.split(',')[1]);r.onerror=reject;r.readAsDataURL(result.blob);});
              output.push({mode,bytes:result.blob.size,width:video.videoWidth,height:video.videoHeight,file});}
            finally{URL.revokeObjectURL(url);}
          }
          const stop=new AbortController();setTimeout(()=>stop.abort(),500);
          try{await recordArtworkVideo({...base,mode:'painting',artifact:png},stop.signal,()=>{});throw Error('Not cancelled');}
          catch(e){if(e.name!=='AbortError')throw e;}
          return output;
        }""")
        assert len(result)==2 and all(v['bytes']>1024 and v['width']==720 and v['height']==720 for v in result),result
        for item in result:
            # A decodable first frame is insufficient: inspect the actual
            # encoded timestamps and verify the full file decodes.
            with tempfile.NamedTemporaryFile() as f:
                f.write(base64.b64decode(item.pop('file'))); f.flush()
                info=json.loads(subprocess.check_output(['ffprobe','-v','error','-show_frames','-show_streams','-of','json',f.name]))
                assert len(info['streams'])==1 and info['streams'][0]['codec_type']=='video',info['streams']
                frames=[float(frame['best_effort_timestamp_time']) for frame in info['frames'] if frame['media_type']=='video']
                assert len(frames)>=116 and frames[-1]-frames[0]>=5.5, (item, len(frames), frames[-1:])
                assert max(b-a for a,b in zip(frames,frames[1:]))<=0.30, (item,frames)
                subprocess.run(['ffmpeg','-v','error','-xerror','-i',f.name,'-f','null','-'],check=True)
                item.update(frames=len(frames),span=round(frames[-1]-frames[0],3))
        print(width,height,result,flush=True)
        page.close()
    browser.close()
