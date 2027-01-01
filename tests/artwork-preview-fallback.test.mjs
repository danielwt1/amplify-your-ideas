import {test} from 'node:test';
import assert from 'node:assert/strict';
import {previewArtwork} from '../src/gallery/artwork-preview.ts';
import {encodeSurface} from '../src/gallery/artifacts.ts';

test('public exact sculpture falls back once when WebGL cannot initialize; rotation and cleanup remain available',async t=>{
  const original=globalThis.document;
  let filled=0,triangles=0,canvases=0;
  class Element {
    children=[];removed=false;style={};
    setAttribute(){}
    append(...children){this.children.push(...children);}
    replaceChildren(...children){this.children=children;}
    remove(){this.removed=true;}
    addEventListener(){}
    removeEventListener(){}
    getContext(kind){
      if(kind!=='2d')return null;
      return {fillRect(){filled++},beginPath(){},moveTo(){},lineTo(){},closePath(){},fill(){triangles++}};
    }
  }
  globalThis.document={createElement(tag){if(tag==='canvas')canvases++;return new Element();},createElementNS(_ns,tag){return this.createElement(tag);}};
  t.after(()=>{globalThis.document=original;});
  const target=new Element();
  const surface={positions:[0,0,0,1,0,0,0,1,0,0,0,1],indices:[0,2,1,0,1,3,1,2,3,2,0,3]};
  const artifact=encodeSurface(surface);
  const cleanup=await previewArtwork(target,{mode:'sculpture',artifact,presentation:'studio'});
  assert.ok(canvases>=1);
  assert.equal(filled,1,'must rasterize the fallback only once');
  assert.equal(triangles,4);
  const [box]=target.children;
  assert.equal(box.className,'publication-raster');
  const [,controls]=box.children;
  const [turn,front,side]=controls.children;
  turn.onclick();
  assert.equal(filled,2);
  assert.equal(triangles,8);
  front.onclick();side.onclick();
  assert.equal(filled,4);assert.equal(triangles,16);
  cleanup();
  turn.onclick();assert.equal(filled,4);
  assert.equal(box.removed,true);
  assert.equal(artifact,encodeSurface(surface));
});
