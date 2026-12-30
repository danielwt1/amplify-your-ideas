import {makeClayBase, type Piece, type XYZ} from './sculpture.ts';
export const templates = {vase:'Jarrón', bowl:'Cuenco', bust:'Busto', human:'Figura humana', pedestal:'Pedestal'} as const;
export type Template = keyof typeof templates;

/** Everyday editable clay starting points, using existing project primitives and grids. */
export function makeTemplate(kind:Template, existing:number):Piece[] {
  const offset = existing ? (existing%5)*.42 : 0;
  if(kind==='vase'||kind==='bowl'){
    const size:XYZ=kind==='vase'?[1.6,2,1.6]:[2,.85,2];
    const p=makeClayBase('cylinder',existing,size);
    const grid=p.grid!, cells=p.clay!, [w,h,d]=grid.dimensions;
    let i=0;
    for(let y=0;y<h;y++)for(let z=0;z<d;z++)for(let x=0;x<w;x++,i++){
      const py=grid.origin[1]+(y+.5)*grid.pitch;
      const t=py/size[1]+.5;
      const r=Math.hypot(grid.origin[0]+(x+.5)*grid.pitch,grid.origin[2]+(z+.5)*grid.pitch);
      const outer=kind==='vase'?.43+.32*Math.exp(-((t-.35)**2)/.065)+.12*Math.exp(-((t-1)**2)/.018):.38+.59*Math.sqrt(Math.max(0,t));
      const wall=Math.max(.13,grid.pitch*2.5);
      cells[i]=Number(t>=0&&t<=1&&r<=outer&&(t*size[1]<wall||r>=outer-wall));
    }
    delete p.baseSize;p.name=templates[kind];return [p];
  }
  const group=crypto.randomUUID();
  function part(name:string,shape:Piece['shape'],size:XYZ,pos:XYZ,angle=0){
    const p=makeClayBase(shape,0,size);p.name=name;p.position=[pos[0]+offset,pos[1],pos[2]];p.rotation[2]=angle;p.group=group;return p;
  }
  if(kind==='pedestal')return [part('Base','cylinder',[1.8,.28,1.8],[0,.14,0]),part('Soporte','cylinder',[1.15,.58,1.15],[0,.54,0]),part('Plataforma','cylinder',[1.6,.25,1.6],[0,.92,0])];
  if(kind==='bust')return [part('Hombros','sphere',[1.65,.65,.85],[0,.34,0]),part('Cuello','cylinder',[.48,.65,.48],[0,.77,0]),part('Cabeza','sphere',[.9,1.12,.78],[0,1.49,0])];
  return [part('Pelvis','sphere',[.8,.56,.55],[0,1.22,0]),part('Torso','sphere',[1,1.05,.6],[0,1.84,0]),part('Cuello','cylinder',[.33,.35,.33],[0,2.33,0]),part('Cabeza','sphere',[.65,.78,.64],[0,2.74,0]),
    ...[-1,1].flatMap(s=>[part('Brazo '+(s<0?'izquierdo':'derecho'),'sphere',[.39,1.04,.39],[s*.56,1.67,0],s*.28),part('Pierna '+(s<0?'izquierda':'derecha'),'sphere',[.4,1.37,.43],[s*.22,.66,0])])];
}
