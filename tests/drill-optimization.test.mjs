import assert from 'node:assert/strict';
import {test} from 'node:test';
import {makeClayBase,applyClayBrush,brushFootprintRadius} from '../src/sculpture.ts';

function brute(piece,point,normal,radius,strength,falloff,symmetry){
  const {grid,clay}=piece,r=brushFootprintRadius('drill',radius,strength,falloff),n=normal.map(v=>v/Math.hypot(...normal));
  const points=[[point,n]];
  if(symmetry>=0)points.push([point.map((v,i)=>i===symmetry?-v:v),n.map((v,i)=>i===symmetry?-v:v)]);
  const expected=clay.slice(),len=Math.hypot(...grid.dimensions)*grid.pitch;
  const [w,h,d]=grid.dimensions;
  for(let y=0;y<h;y++)for(let z=0;z<d;z++)for(let x=0;x<w;x++){
    const index=(y*d+z)*w+x;if(!clay[index])continue;
    const p=[x,y,z].map((v,i)=>grid.origin[i]+(v+.5)*grid.pitch);
    for(const [s,normal] of points){
      const delta=p.map((v,i)=>v-s[i]);
      const axial=delta.reduce((sum,v,i)=>sum+v*normal[i],0);
      if(axial>1.5*grid.pitch||axial< -len)continue;
      const squared=Math.max(0,delta.reduce((sum,v)=>sum+v*v,0)-axial*axial);
      if(squared<r*r){expected[index]=0;break;}
    }
  }
  return expected;
}
test('narrow bore traversal exactly matches the exhaustive occupancy result for axial, oblique and symmetric bores',()=>{
  for(const [shape,point,normal,sym] of [
    ['cube',[0,1,0],[0,1,0],-1],
    ['sphere',[.57,.57,.57],[1,1,1],-1],
    ['cylinder',[.65,.2,0],[1,.3,.2],2],
    ['cube',[-1,.2,.3],[-1,.8,-.4],1],
  ]){
    const piece=makeClayBase(shape,0,[2,2,2]);
    const options={tool:'drill',radius:.23,strength:.83,falloff:.4,normal,symmetry:['x','y','z'][sym]??'none'};
    const expected=brute(piece,point,normal,options.radius,options.strength,options.falloff,sym);
    assert.ok(applyClayBrush(piece,point,options));
    assert.deepEqual(piece.clay,expected);
  }
});
