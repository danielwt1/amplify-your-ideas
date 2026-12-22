import { Matrix4, Quaternion, Vector3 } from 'three';
import type { XYZ } from './sculpture.ts';

/** Pointer samples live in piece-local coordinates, just like the brush. */
export type BrushContact = { point: XYZ; normal: XYZ; pressure: number };
export type BrushStamp = BrushContact & { direction: XYZ };

const epsilon = 1e-8;
const length = (v: XYZ) => Math.hypot(...v);
const normalize = (v: XYZ, fallback: XYZ): XYZ => {
  const size = length(v);
  return size < epsilon ? [...fallback] : v.map(n => n / size) as XYZ;
};
const lerp = (a: XYZ,b: XYZ,t:number) => a.map((n,i) => n+(b[i]-n)*t) as XYZ;
const dot = (a: XYZ,b: XYZ) => a.reduce((sum,n,i)=>sum+n*b[i],0);

/** A pen's pointerup reports zero pressure. Never turn that into a full-strength
 * stamp. Reuse its last real sample; mouse/touch retain configured strength. */
export function strokePressure(pointerType: string, pressure: number, previous = 1): number {
  if (pointerType !== 'pen') return 1;
  if (!Number.isFinite(pressure) || pressure <= 0) return Math.max(0,Math.min(1,previous));
  return Math.min(1,pressure);
}

/** Resample each continuous contact segment at a fixed local arc length.
 * Unlike rounding the number of samples in each pointermove, residual distance
 * survives event boundaries, so event rate does not dictate accumulation.
 * A miss/occlusion starts a new trail instead of drawing through free space.
 *
 * The capped span bounds synchronous work after a very long discontinuity.
 * Opposing normals indicate a jump across the silhouette; neither case should
 * carve an invisible chord through the piece. The final point optionally gets
 * a stamp only when at least half a step remains. */
export class BrushTrail {
  readonly spacing: number;
  private previous?: BrushContact;
  private direction?: XYZ;
  private residual=0;
  private readonly maxSpanSteps:number;

  constructor(radius: number, maxSpanSteps=48) {
    if (!Number.isFinite(radius) || radius <= 0) throw new Error('Radio del pincel inválido.');
    this.spacing=Math.max(.025,radius*.32);
    this.maxSpanSteps=maxSpanSteps;
  }

  // A pressure-only coalesced sample changes interpolation toward the next
  // contact but must not deposit geometry while the pointer is stationary.
  updatePressure(pressure:number) {
    if (this.previous) this.previous={...this.previous,pressure};
  }

  break() { this.previous=undefined;this.direction=undefined;this.residual=0; }

  push(next: BrushContact, settle=false): BrushStamp[] {
    const previous=this.previous;
    if (!previous) return this.start(next);
    const delta=next.point.map((n,i)=>n-previous.point[i]) as XYZ;
    const distance=length(delta);
    if (distance>this.spacing*this.maxSpanSteps+epsilon ||
        (distance>this.spacing && dot(previous.normal,next.normal)<-.5)) {
      return this.start(next);
    }
    const result: BrushStamp[]=[];
    if(distance>epsilon){
      const direction=normalize(delta,next.normal);
      this.direction=direction;
      let along=this.spacing-this.residual;
      while(along<=distance+epsilon){
        const t=Math.min(1,along/distance);
        const normal=normalize(lerp(previous.normal,next.normal,t),next.normal);
        result.push({point:lerp(previous.point,next.point,t),normal,
          pressure:previous.pressure+(next.pressure-previous.pressure)*t,direction:[...direction]});
        along+=this.spacing;
      }
      this.residual=Math.max(0,Math.min(this.spacing, distance-(along-this.spacing)));
    }
    this.previous=next;
    if(settle) result.push(...this.settle());
    return result;
  }

  settle(): BrushStamp[] {
    if(!this.previous||this.residual<this.spacing*.5-epsilon)return [];
    const sample={...this.previous,direction:[...(this.direction??this.previous.normal)] as XYZ};
    this.residual=0;
    return [sample];
  }

  private start(contact: BrushContact): BrushStamp[] {
    this.previous=contact;this.residual=0;this.direction=undefined;
    return [{...contact,direction:[...contact.normal]}];
  }
}

/** Draw the same local circle as the brush, including the piece's nonuniform
 * scale and rotation in its world transform. */
export function brushCursorMatrix(point:Vector3,normal:Vector3,radius:number,world?:Matrix4,lift=.006): Matrix4 {
  const orientation=new Quaternion().setFromUnitVectors(new Vector3(0,0,1),normal);
  const matrix=new Matrix4().compose(point.clone().addScaledVector(normal,lift),orientation,new Vector3(radius,radius,radius));
  return world?matrix.premultiply(world):matrix;
}
