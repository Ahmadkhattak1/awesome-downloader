import test from 'node:test';
import assert from 'node:assert/strict';
import windows from '../desktop/progress-window.cjs';
test('opening a minimized transfer restores it before showing and focusing',()=>{
  const calls=[];
  const window={isDestroyed:()=>false,isMinimized:()=>true,restore:()=>calls.push('restore'),show:()=>calls.push('show'),setAlwaysOnTop:value=>calls.push(`top:${value}`),moveTop:()=>calls.push('moveTop'),focus:()=>calls.push('focus')};
  windows.showProgress(window);assert.deepEqual(calls,['restore','show','top:true','moveTop','focus','top:false']);
});
test('cancel closes progress, but completion keeps its completion actions visible',()=>{
  let closed=0;const window={isDestroyed:()=>false,close:()=>closed++};
  assert.equal(windows.closeCancelledProgress(window,{status:'complete'}),false);
  assert.equal(windows.closeCancelledProgress(window,{status:'downloading'}),false);
  assert.equal(windows.closeCancelledProgress(window,{status:'cancelled'}),true);
  assert.equal(closed,1);
});
test('only running downloads ask what to do on window close',()=>{
  assert.equal(windows.needsCloseChoice({status:'downloading'}),true);
  assert.equal(windows.needsCloseChoice({status:'connecting'}),true);
  assert.equal(windows.needsCloseChoice({status:'assembling'}),true);
  assert.equal(windows.needsCloseChoice({status:'paused'}),false);
  assert.equal(windows.needsCloseChoice({status:'queued'}),false);
  assert.equal(windows.needsCloseChoice({status:'scheduled'}),false);
  assert.equal(windows.needsCloseChoice({status:'error'}),false);
  assert.equal(windows.needsCloseChoice({status:'paused',needsReview:true}),false);
  assert.equal(windows.needsCloseChoice({status:'complete'}),false);
  assert.equal(windows.needsCloseChoice({status:'cancelled'}),false);
  assert.equal(windows.needsCloseChoice(null),false);
});
test('an unstarted confirmation cancels directly when its native close button is used',()=>{
  assert.equal(windows.shouldCancelReviewOnClose({status:'paused',needsReview:true}),true);
  assert.equal(windows.shouldCancelReviewOnClose({status:'downloading'}),false);
  assert.equal(windows.shouldCancelReviewOnClose(null),false);
});
test('the close prompt keeps downloading by default and offers pause before cancel',()=>{
  assert.deepEqual(windows.CLOSE_CHOICES.map(choice=>choice.action),[null,'pause','cancel']);
});
