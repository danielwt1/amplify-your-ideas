/** Prototype limit on generated occupied cells / hard union of source cells.
 * This is a discretized material metric, not exact triangle-mesh volume. */
export const integratedMaterialBudget=.009;

/** For exterior distances da, db >= 0, polynomial smooth-min changes sign
 * exactly when k > (sqrt(da) + sqrt(db))². Thus a candidate's seam width can
 * be chosen from activation thresholds without repeated remeshing. */
export function activationWidth(da:number,db:number){
  if(da<0||db<0)return 0;
  return (Math.sqrt(da)+Math.sqrt(db))**2;
}
export function budgetedSeamWidth(maxWidth:number,thresholds:number[],unionCells:number,ratio:number){
  if(!Number.isFinite(maxWidth)||maxWidth<0||!Number.isSafeInteger(unionCells)||unionCells<1||
      !Number.isFinite(ratio)||ratio<0||ratio>integratedMaterialBudget)throw Error('Presupuesto de transición inválido.');
  const permitted=Math.floor(unionCells*ratio);
  if(thresholds.length<=permitted)return maxWidth;
  // The (permitted+1)-th exterior activation is the upper bound. Leave
  // a small numerical margin, including ties at that threshold.
  thresholds.sort((a,b)=>a-b);
  return Math.max(0,Math.min(maxWidth,thresholds[permitted]*.995));
}
