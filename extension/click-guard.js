(()=>{
  // Loaded at document_start so these window capture listeners run before the
  // page's own. Many players and sites cancel clicks in the capture phase, or
  // lay transparent overlays over the video; either made the download button
  // impossible to click. An event that lands on one of our controls is handled
  // here and never reaches the page.
  if(globalThis.awesomeClickGuard)return;
  const owners=new Map();
  const point=event=>{
    const touch=event.changedTouches?.[0]||event.touches?.[0];
    return touch?{x:touch.clientX,y:touch.clientY}:{x:event.clientX,y:event.clientY};
  };
  globalThis.awesomeClickGuard={
    register(host,claim){owners.set(host,claim);},
    unregister(host){owners.delete(host);}
  };
  const types=['pointerdown','pointerup','mousedown','mouseup','click','dblclick','auxclick','contextmenu','touchstart','touchend'];
  const guard=event=>{
    if(!event.isTrusted||!owners.size)return;
    const at=point(event);
    for(const [host,claim] of owners){
      if(!host.isConnected){owners.delete(host);continue;}
      let handled=false;
      try{handled=claim(event,at);}catch{}
      if(!handled)continue;
      event.stopImmediatePropagation();
      if(['click','dblclick','auxclick','contextmenu'].includes(event.type)&&event.cancelable)event.preventDefault();
      return;
    }
  };
  for(const type of types)addEventListener(type,guard,{capture:true,passive:false});
})();
