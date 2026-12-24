export const museumPageSize=12;
export type MuseumSlot={x:number;z:number;side:-1|1;kind:'painting'|'sculpture'};
export type MuseumPlan={slots:MuseumSlot[];length:number};
export function museumPlan(kinds: readonly ('painting'|'sculpture')[]):MuseumPlan{
  const slots=kinds.slice(0,museumPageSize).map((kind,i):MuseumSlot=>{
    const side=i%2===0?-1:1;
    return {side,x:side*(kind==='painting'?4.18:2.15),z:-3-Math.floor(i/2)*4.8,kind};
  });
  return {slots,length:Math.max(11,Math.ceil(slots.length/2)*4.8+5)};
}
export function museumPosition(plan:MuseumPlan,x:number,z:number){
  const nx=Math.max(-3.75,Math.min(3.75,x)),nz=Math.max(-plan.length+1.4,Math.min(1.6,z));
  if(plan.slots.some(s=>s.kind==='sculpture'&&Math.abs(nx-s.x)<1.04&&Math.abs(nz-s.z)<1.04))return undefined;
  return {x:nx,z:nz};
}
