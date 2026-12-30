import type { XYZ } from './sculpture.ts';

/** Translation relative to the initial pose. Clamp the whole selection by
 * the same delta so multi-piece layout stays intact even at the boundary. */
export function constrainedMove(initial: readonly XYZ[], raw: XYZ, snap: boolean): XYZ {
  return raw.map((value,axis)=>{
    const v=snap?Math.round(value*4)/4:value;
    const coordinates=initial.map(p=>p[axis]);
    return Math.max(-30-Math.min(...coordinates),Math.min(30-Math.max(...coordinates),v));
  }) as XYZ;
}
