function showProgress(window) {
  if(window.isDestroyed())return;
  if(window.isMinimized())window.restore();
  window.show();
  // moveTop changes z-order even when Windows declines an ordinary focus
  // request. The temporary topmost pulse avoids leaving progress windows
  // permanently above every application.
  window.setAlwaysOnTop?.(true);
  window.moveTop?.();
  window.focus();
  window.setAlwaysOnTop?.(false);
}
function closeCancelledProgress(window,download){
  if(!download || download.status==='cancelled'){
    if(!window.isDestroyed())window.close();
    return true;
  }
  return false;
}
// Only a transfer that is running needs a choice. A paused, queued, failed or
// scheduled download stays in the list and can be resumed from there.
const RUNNING=new Set(['downloading','connecting','assembling','probing','active','running']);
function needsCloseChoice(download){
  return Boolean(download && !download.needsReview && RUNNING.has(String(download.status||'').toLowerCase()));
}
// Buttons of the close prompt, in order. The first is the default and Esc.
const CLOSE_CHOICES=[
  {label:'Keep downloading',action:null},
  {label:'Pause',action:'pause'},
  {label:'Cancel download',action:'cancel'}
];
function shouldCancelReviewOnClose(download){return download?.needsReview===true;}
module.exports={showProgress,closeCancelledProgress,needsCloseChoice,shouldCancelReviewOnClose,CLOSE_CHOICES};
