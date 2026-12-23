export type PenTilt={tiltX?:number;tiltY?:number};
export function validTilt(p:Record<string,unknown>){
  return (p.tiltX===undefined&&p.tiltY===undefined)||[p.tiltX,p.tiltY].every(v=>typeof v==='number'&&Number.isFinite(v)&&Math.abs(v)<=90);
}
export function penTilt(e:{pointerType:string;tiltX:number;tiltY:number}):PenTilt {
  return e.pointerType==='pen'&&validTilt(e)&&!!(e.tiltX||e.tiltY)?{tiltX:e.tiltX,tiltY:e.tiltY}:{};
}
export function interpolateTilt(a:PenTilt,b:PenTilt,t:number):PenTilt {
  return a.tiltX===undefined&&b.tiltX===undefined?{}:{tiltX:(a.tiltX??0)*(1-t)+(b.tiltX??0)*t,tiltY:(a.tiltY??0)*(1-t)+(b.tiltY??0)*t};
}
export function tiltFootprint(p:PenTilt){
  const x=p.tiltX??0,y=p.tiltY??0,amount=Math.min(1,Math.hypot(x,y)/75);
  return {angle:Math.atan2(y,x),amount,stretch:1+amount*.8,compression:1-amount*.45};
}
