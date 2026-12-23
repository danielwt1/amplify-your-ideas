import test from 'node:test';
import assert from 'node:assert/strict';
import {mountRenderRecovery, rendererUnavailable} from '../src/render-recovery.ts';

test('renderer failure exposes retry and restores controls on success without changing saved art', () => {
  const original = globalThis.document;
  const create = () => ({dataset:{}, children:[], hidden:false, append(...items){this.children.push(...items)}, prepend(item){this.children.unshift(item)}, setAttribute(k,v){this[k]=v}});
  globalThis.document = {createElement:create};
  try {
    const host = create();
    const art = create();
    host.append(art);
    let attempts = 0;
    const recovery = mountRenderRecovery(host, () => attempts++, rendererUnavailable);
    const [panel, saved] = host.children;
    assert.equal(panel.hidden,true);
    recovery.setFailed(true);
    assert.equal(host.dataset.renderFailed,'true');
    assert.equal(panel.hidden,false);
    assert.equal(panel.children[0].role,'status');
    panel.children[1].onclick();
    assert.equal(attempts,1);
    recovery.setFailed(false);
    assert.equal(host.dataset.renderFailed,'false');
    assert.equal(panel.hidden,true);
    assert.equal(saved,art);
  } finally { globalThis.document=original; }
});
