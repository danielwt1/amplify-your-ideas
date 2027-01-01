import {test} from 'node:test';
import assert from 'node:assert/strict';
import {activationWidth,budgetedSeamWidth,integratedMaterialBudget} from '../src/fusion-seam-budget.ts';
test('activation threshold matches the polynomial smooth minimum sign crossing',()=>{
  for(const [a,b] of [[.001,.2],[.1,.1],[0,.2],[.03,.06]]){
    const threshold=activationWidth(a,b);
    const smooth=k=>Math.min(a,b)-Math.max(k-Math.abs(a-b),0)**2/(4*k);
    assert.ok(smooth(threshold*.99)>=-1e-12);
    assert.ok(smooth(threshold*1.01)<0);
  }
});
test('budget selects a continuous width rather than clipping generated cells, including tied thresholds',()=>{
  const thresholds=Array.from({length:40},(_,i)=>.02*(Math.floor(i/4)+1));
  const width=budgetedSeamWidth(.2,[...thresholds],1000,integratedMaterialBudget);
  assert.ok(width>0&&width<.2);
  assert.ok(thresholds.filter(t=>t<width).length<=9);
  assert.equal(budgetedSeamWidth(.2,[.1,.1],10,0),.0995);
  assert.equal(budgetedSeamWidth(.2,[],1000,integratedMaterialBudget),.2);
  assert.throws(()=>budgetedSeamWidth(.2,[],1000,.02),/inválido/);
});
