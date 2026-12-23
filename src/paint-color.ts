export const swatches=['#ffffff','#d1d5db','#9ca3af','#4b5563','#1f2937','#000000','#fecaca','#f87171','#dc2626','#991b1b','#fda4af','#db2777','#fed7aa','#fb923c','#c2410c','#fde047','#eab308','#a16207','#d9f99d','#84cc16','#22c55e','#15803d','#14b8a6','#115e59','#bae6fd','#38bdf8','#2563eb','#1e3a8a','#a5b4fc','#6366f1','#e9d5ff','#c084fc','#9333ea','#581c87','#a78b71','#78350f'];
export const validHex=(v:unknown):v is string=>typeof v==='string'&&/^#[0-9a-f]{6}$/i.test(v);
export function rgbOf(hex:string):[number,number,number]{if(!validHex(hex))throw Error('Color inválido');return [1,3,5].map(i=>parseInt(hex.slice(i,i+2),16)) as [number,number,number];}
export function hexOf(rgb:number[]){if(rgb.length!==3||rgb.some(n=>!Number.isFinite(n)||n<0||n>255))throw Error('RGB inválido');return '#'+rgb.map(n=>Math.round(n).toString(16).padStart(2,'0')).join('');}
export function hslOf(hex:string){const [r,g,b]=rgbOf(hex).map(n=>n/255),max=Math.max(r,g,b),min=Math.min(r,g,b),d=max-min,l=(max+min)/2;
let h=0;if(d)h=60*(max===r?(g-b)/d+(g<b?6:0):max===g?(b-r)/d+2:(r-g)/d+4);
return [h,d?d/(1-Math.abs(2*l-1))*100:0,l*100];}
export function hexFromHsl([h,s,l]:number[]){if(![h,s,l].every(Number.isFinite)||h<0||h>360||s<0||s>100||l<0||l>100)throw Error('HSL inválido');
const a=s/100*Math.min(l/100,1-l/100);return hexOf([0,8,4].map(n=>{const k=(n+h/30)%12;return 255*(l/100-a*Math.max(-1,Math.min(k-3,9-k,1)));}));}
export type Symmetry='none'|'horizontal'|'vertical'|'both'|'radial';
export function mirrored<T extends {x:number;y:number;tiltX?:number;tiltY?:number}>(p:T,mode:Symmetry,size=512):T[]{
 const x=p.x-size/2,y=p.y-size/2;
 const transforms=mode==='horizontal'?[[1,0,0,1],[-1,0,0,1]]:mode==='vertical'?[[1,0,0,1],[1,0,0,-1]]:mode==='both'?[[1,0,0,1],[-1,0,0,1],[1,0,0,-1],[-1,0,0,-1]]:mode==='radial'?[[1,0,0,1],[0,-1,1,0],[-1,0,0,-1],[0,1,-1,0]]:[[1,0,0,1]];
 const offsets=transforms.map(([a,b,c,d])=>({x:a*x+b*y,y:c*x+d*y,...(p.tiltX!==undefined&&p.tiltY!==undefined?{tiltX:a*p.tiltX+b*p.tiltY,tiltY:c*p.tiltX+d*p.tiltY}:{})}));
 return offsets.filter((q,i)=>offsets.findIndex(r=>Math.abs(r.x-q.x)<1e-6&&Math.abs(r.y-q.y)<1e-6)===i).map(q=>({...p,...q,x:q.x+size/2,y:q.y+size/2}));
}
