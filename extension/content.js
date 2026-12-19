(() => {
  const api = globalThis.browser || chrome;
  // Button visibility and look come from the popup. Until the saved choice is
  // read, keep buttons hidden so a site the person switched off never flashes one.
  const buttonRules = globalThis.awesomeButtonSettings;
  const site = buttonRules ? buttonRules.topHostname(globalThis) : '';
  let buttonSettings = buttonRules && api.storage?.local ? null : {enabled:true,style:'classic',sites:{}};
  const buttonsAllowed = () => !!buttonSettings && (!buttonRules || buttonRules.enabledFor(buttonSettings, site));
  const buttonStyle = () => buttonSettings?.style === 'minimal' ? 'minimal' : 'classic';
  function applySettings(raw) {
    buttonSettings = buttonRules.normalize(raw);
    for (const record of records) applyStyle(record);
    if (!buttonsAllowed()) closeChoosers(); else position();
  }
  function onSettingsChanged(changes, area) {
    if (area === 'local' && buttonRules && changes[buttonRules.KEY]) applySettings(changes[buttonRules.KEY].newValue);
  }
  function applyStyle(record) {
    const style = buttonStyle();
    if (record.style === style) return;
    record.style = style;
    record.shadow.querySelector('.bar')?.classList.toggle('minimal', style === 'minimal');
    if (style === 'minimal') {
      record.button.innerHTML = '<svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true"><path d="M8 2v8.2M4.3 6.8 8 10.5l3.7-3.7M3 13.5h10" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>';
      record.button.title = 'Download this video';
      record.button.setAttribute('aria-label', 'Download this video');
    } else {
      record.button.textContent = '↓ Download this video ▾';
      record.button.title = '';
      record.button.removeAttribute?.('aria-label');
    }
  }
  const seen = new WeakSet();
  const records = new Set();
  let pending = false;
  let stopped = false, scanFrame, mutationObserver, scrollTimer, scrolling=false;
  const listeners = new AbortController();
  const resizeObserver = new ResizeObserver(() => position());
  const intersectionObserver = new IntersectionObserver(entries => {
    for(const entry of entries){
      const record=[...records].find(value=>value.video===entry.target);
      if(record)record.intersection=entry;
    }
    position();
  },{threshold:[0,0.01]});
  const direct = value => { try { const u = new URL(value, location.href); return /^https?:$/.test(u.protocol) ? u.href : null; } catch { return null; } };
  const mediaIdentity = video => JSON.stringify([location.href,video.currentSrc||'',video.src||'',video.poster||'']);
  function shutdown() {
    if(stopped)return;
    stopped=true;
    listeners.abort();
    clearTimeout(scrollTimer);
    mutationObserver?.disconnect();resizeObserver.disconnect();intersectionObserver.disconnect();
    if(scanFrame!==undefined)cancelAnimationFrame(scanFrame);
    for(const record of records){record.sourceObserver?.disconnect();globalThis.awesomeClickGuard?.unregister(record.host);record.host.remove();}
    records.clear();
    try{api.runtime.onMessage.removeListener(onMessage);}catch{}
    try{api.storage?.onChanged?.removeListener(onSettingsChanged);}catch{}
  }
  function connected() {
    if(stopped)return false;
    try{if(api.runtime.id)return true;}catch{}
    shutdown();return false;
  }
  // sendMessage can throw synchronously after an extension reload, before a
  // caller's .catch exists. Always expose a promise and retire the stale script.
  async function send(message) {
    if(!connected())throw new Error('The extension was reloaded. Refresh this page to reconnect.');
    try{return await api.runtime.sendMessage(message);}
    catch(error){if(/extension context invalidated/i.test(error?.message||''))shutdown();throw error;}
  }
  function scan() {
    pending = false;
    if(!connected())return;
    for (const video of document.querySelectorAll('video')) {
      if (seen.has(video)) continue;
      seen.add(video);
      const host = document.createElement('div');
      host.style.cssText = 'position:fixed;z-index:2147483647;display:none;pointer-events:auto';
      const shadow = host.attachShadow({mode:'closed'});
      shadow.innerHTML = '<style>:host{font:12px "Segoe UI",Tahoma,sans-serif;color:#17364b}.bar{display:flex;justify-content:flex-end;align-items:stretch}.download,.dismiss{font:12px "Segoe UI",Tahoma,sans-serif;background:linear-gradient(#f7fcff,#c6e2f5);color:#17364b;border:1px solid #719ab7;cursor:default;box-shadow:0 1px 3px #0003;height:27px}.download{border-radius:3px 0 0 3px;padding:3px 9px}.dismiss{width:24px;padding:0;border-left:0;border-radius:0 3px 3px 0;font-size:16px;line-height:20px}.download:hover,.dismiss:hover{background:linear-gradient(#fff,#acd4ef)}.dismiss:hover{color:#8d1c18}.download:disabled{opacity:.65}.chooser{position:fixed;background:#fafafa;color:#222;padding:5px;border:1px solid #8b8b8b;border-radius:2px;width:min(410px,calc(100vw - 10px));box-shadow:2px 3px 8px #0005;max-height:min(330px,55vh);overflow:auto}.chooser p{margin:4px 6px 7px;line-height:1.4}.row{display:block;width:100%;text-align:left;background:transparent;border:0;border-radius:0;box-shadow:none;padding:5px 7px;font:12px "Segoe UI",Tahoma,sans-serif;color:#001845;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.row:hover:not(:disabled),.row:focus-visible{background:#dceeff;outline:1px dotted #315b75;outline-offset:-2px}.row:disabled{color:#8a8a8a}.bar.minimal .dismiss{display:none}.bar.minimal .download{display:flex;align-items:center;justify-content:center;width:30px;height:30px;padding:0;border-radius:50%;border:1px solid #ffffff70;background:#101418b3;color:#fff;box-shadow:0 1px 4px #0006;opacity:.82;cursor:pointer;transition:opacity .12s,background .12s}.bar.minimal .download:hover,.bar.minimal .download:focus-visible{opacity:1;background:#101418e6;outline:none}.bar.minimal .download:focus-visible{box-shadow:0 0 0 2px #fff,0 0 0 4px #2f7dd1}</style><div class="bar"><button class="download" type="button">↓ Download this video ▾</button><button class="dismiss" type="button" title="Hide this download panel" aria-label="Hide this download panel">×</button></div>';
      const button = shadow.querySelector('.download');
      const dismiss = shadow.querySelector('.dismiss');
      const record = {video, host, shadow, button, dismissed:false, identity:mediaIdentity(video)}; records.add(record);
      applyStyle(record);
      resizeObserver.observe(video);
      intersectionObserver.observe(video);
      document.documentElement.appendChild(host);
      button.setAttribute('aria-haspopup','menu');button.setAttribute('aria-expanded','false');
      const syncIdentity=()=>{
        const identity=mediaIdentity(video);if(identity===record.identity)return false;
        record.identity=identity;record.dismissed=false;closeChooser(record);return true;
      };
      const report = () => {
        syncIdentity();
        const urls = [video.currentSrc, video.src, ...Array.from(video.querySelectorAll('source'), source => source.src)].map(direct).filter(Boolean);
        if (urls.length) send({action:'remember', items: urls.map(url => ({url, title:document.title}))}).catch(() => {});
      };
      video.addEventListener('loadedmetadata', report, {signal:listeners.signal});
      record.sourceObserver=new MutationObserver(report);
      record.sourceObserver.observe(video,{attributes:true,attributeFilter:['src'],subtree:true,childList:true});
      report();if(stopped)return;
      globalThis.awesomeClickGuard?.register(host,(event,at)=>claim(record,event,at));
      onActivate(dismiss,event=>{
        event.preventDefault();event.stopPropagation();
        record.dismissed=true;
        closeChooser(record);
        host.style.display='none';
      });
      onActivate(button, async event => {
        event.preventDefault(); event.stopPropagation();
        const url = direct(video.currentSrc || video.src || video.querySelector('source')?.src);
        {
          const old = shadow.querySelector('.chooser'); if(old) { closeChooser(record); position(); return; }
          closeChoosers(record);
          const chooser=document.createElement('div'); chooser.className='chooser';chooser.setAttribute('role','menu');
          const hint=document.createElement('p'); hint.textContent='Checking available video formats…';
          chooser.append(hint); shadow.append(chooser);button.setAttribute('aria-expanded','true'); position();
          try {
            const result=await send({action:'listForFrame'});
            if(!result?.ok)throw new Error(result?.error||'Could not list video formats.');
            hint.textContent='Choose a format to download';
            const candidates=result?.items||[];
            const youtube=/(^|\.)youtube\.com$/.test(location.hostname);
            if(!youtube&&url&&!candidates.some(item=>item.url===url)) candidates.unshift({url,title:document.title});
            if (!candidates.length) { hint.textContent=result.notice || (youtube?'Play the video briefly, then reopen this menu. No complete video with audio has been captured yet.':'No direct media links detected. Play the video and try again.'); return; }
            const choices=globalThis.mediaChoices(candidates,{url,poster:video.poster,duration:video.duration});
            if(!choices.length){hint.textContent='No complete formats detected for this video yet. Play it briefly, then try again.';return;}
            choices.forEach((item,index)=>{
              const row=document.createElement('button');row.className='row';row.type='button';row.disabled=item.unsupported;row.setAttribute('role','menuitem');
              row.title=/https?:\/\//i.test(item.reason||'')?'':item.reason||'';
              const format=item.format||(/\.m3u8(?:[?#]|$)/i.test(item.url)?'HLS':/\.(mp4|webm|mp3|m4a|mov)(?:[?#]|$)/i.exec(item.url)?.[1]?.toUpperCase()||'Media');
              const title = item.asset ? `Video ${item.asset}` : item.title || document.title || 'Video';
              row.textContent = `${index+1}. ${item.quality || format} · ${format} · ${item.audioState}${item.bitrate ? ' · '+Math.round(item.bitrate/1000)+' kbps' : ''} — ${title}`;
              onActivate(row,async event=>{
                event.preventDefault();event.stopPropagation();row.disabled=true;
                hint.textContent='Opening download options…';
                try{
                  const response=await send({action:'download',item:{...item,startNow:false}});
                  globalThis.awesomeMenuResult(response,{
                    accepted:()=>{closeChooser(record);position();},
                    rejected:message=>{hint.textContent=friendlyError(message);}
                  });
                }catch(error){hint.textContent=friendlyError(error.message);}
                row.disabled=!!item.unsupported;
              });chooser.append(row);
            });
            chooser.addEventListener('keydown',event=>{
              const rows=[...chooser.querySelectorAll('.row:not(:disabled)')];if(!rows.length)return;
              const current=rows.indexOf(shadow.activeElement||document.activeElement),last=rows.length-1;
              let next;if(event.key==='ArrowDown')next=current<0?0:(current+1)%rows.length;
              else if(event.key==='ArrowUp')next=current<0?last:(current-1+rows.length)%rows.length;
              else if(event.key==='Home')next=0;else if(event.key==='End')next=last;else return;
              event.preventDefault();event.stopPropagation();rows[next].focus();
            });
            chooser.querySelector('.row:not(:disabled)')?.focus();position();
          } catch(error) {hint.textContent=error.message;}
          return;
        }
      });
    }
    position();
  }
  // A control is activated by a normal click, or by the click guard when the
  // page would otherwise swallow or cover that click.
  function onActivate(control,handler){
    control.addEventListener('click',handler);
    control.addEventListener('awesome-activate',handler);
  }
  const inside=(rect,at)=>rect.width>0&&at.x>=rect.left&&at.x<=rect.right&&at.y>=rect.top&&at.y<=rect.bottom;
  function claim(record,event,at){
    if(record.host.style.display==='none')return false;
    const shadow=record.shadow, path=event.composedPath();
    let control=null, ours=path.includes(record.host);
    if(event.type==='click'&&event.detail===0&&ours){
      control=shadow.activeElement?.closest?.('button')||null; // keyboard activation
    } else {
      control=[...shadow.querySelectorAll('button')].find(b=>inside(b.getBoundingClientRect(),at))||null;
      const chooser=shadow.querySelector('.chooser');
      ours=ours||!!control||!!chooser&&inside(chooser.getBoundingClientRect(),at)||inside(record.host.getBoundingClientRect(),at);
    }
    if(!ours)return false;
    if(event.type==='click'&&control&&!control.disabled)control.dispatchEvent(new CustomEvent('awesome-activate'));
    return true;
  }
  function friendlyError(message) { return /native messaging host not found/i.test(message || '') ? 'Chrome cannot find the desktop connector. Open Awesome Downloader → Browser Integration → Refresh browsers, then reload this extension and page. Details: '+message : message; }
  function closeChooser(record,restoreFocus=false){
    const chooser=record.shadow.querySelector('.chooser');if(!chooser)return false;
    chooser.remove();record.button.setAttribute('aria-expanded','false');if(restoreFocus)record.button.focus();return true;
  }
  function closeChoosers(except,restoreFocus=false) {
    for(const record of records){
      if(record===except)continue;
      closeChooser(record,restoreFocus);
    }
    position();
  }
  // A video in a modal dialog or an open popover sits in the browser's top
  // layer, above any z-index, and a modal makes the rest of the page inert.
  // The button must live in that same layer to be seen and clicked.
  function topLayerAncestor(video){
    for(let node=video.parentElement;node;node=node.parentElement){
      try{if(node.matches('dialog:modal,[popover]:popover-open'))return node;}catch{return null;}
    }
    return null;
  }
  function position() {
    if(!connected())return;
    for (const record of records) {
      if (!record.video.isConnected) { resizeObserver.unobserve(record.video); intersectionObserver.unobserve(record.video); record.sourceObserver.disconnect(); globalThis.awesomeClickGuard?.unregister(record.host); record.host.remove(); records.delete(record); continue; }
      const identity=mediaIdentity(record.video);if(identity!==record.identity){record.identity=identity;record.dismissed=false;closeChooser(record);}
      const fullscreen=document.fullscreenElement;
      const parent=fullscreen && fullscreen !== record.video && fullscreen.contains(record.video) ? fullscreen : topLayerAncestor(record.video) || document.documentElement;
      if(record.host.parentNode !== parent) parent.appendChild(record.host);
      const rect = record.video.getBoundingClientRect(),intersection=record.intersection;
      const clipped=intersection?.intersectionRect;
      const visibleRect=clipped&&intersection.isIntersecting?clipped:rect;
      const visible = buttonsAllowed() && !scrolling && !record.dismissed && (!intersection||intersection.isIntersecting) && visibleRect.width > 100 && visibleRect.height > 60 && visibleRect.bottom > 0 && visibleRect.top < innerHeight && visibleRect.right > 0 && visibleRect.left < innerWidth;
      record.host.style.display = visible ? 'block' : 'none';
      if(!visible){closeChooser(record);continue;}
      const width = record.host.offsetWidth || 180, height = record.host.offsetHeight || 27;
      // Inside a dialog or fullscreen element the bar would be clipped above the video.
      // The minimal button always sits inside the player's corner.
      const minimal = record.style === 'minimal';
      const above = !minimal && parent === document.documentElement && visibleRect.top >= height + 6;
      const top=Math.max(5, Math.min(innerHeight - height - 5,above ? visibleRect.top-height-4 : visibleRect.top+(minimal?8:4)));
      const left=Math.max(5, Math.min(innerWidth - width - 5, visibleRect.right - width - 8));
      // Inside a transformed dialog, fixed positions are relative to the
      // dialog, not the viewport. Measure that offset and compensate.
      record.host.style.top=`${top}px`;record.host.style.left=`${left}px`;
      const placed=record.host.getBoundingClientRect(), dx=placed.left-left, dy=placed.top-top;
      if(Math.abs(dx)>0.5||Math.abs(dy)>0.5){record.host.style.top=`${top-dy}px`;record.host.style.left=`${left-dx}px`;}
      const chooser=record.shadow.querySelector('.chooser');
      if(chooser){
        const chooserWidth=Math.min(410,innerWidth-10), chooserHeight=Math.min(chooser.scrollHeight||330,Math.min(330,innerHeight*.55));
        const hostRect=record.host.getBoundingClientRect();
        chooser.style.left=`${Math.max(5,Math.min(innerWidth-chooserWidth-5,hostRect.right-chooserWidth))-dx}px`;
        const below=hostRect.bottom+4, aboveMenu=hostRect.top-chooserHeight-4;
        chooser.style.top=`${(below+chooserHeight<=innerHeight-5?below:Math.max(5,aboveMenu))-dy}px`;
      }
    }
  }
  mutationObserver=new MutationObserver(() => { if (!stopped && !pending) { pending = true; scanFrame=requestAnimationFrame(scan); } });
  mutationObserver.observe(document.documentElement, {subtree:true, childList:true});
  document.addEventListener('pointerdown',event=>{
    const path=event.composedPath();
    const inside=[...records].find(record=>path.includes(record.host));
    if(!inside)closeChoosers();
  },{capture:true,signal:listeners.signal});
  document.addEventListener('keydown',event=>{if(event.key==='Escape')closeChoosers(undefined,true);},{capture:true,signal:listeners.signal});
  function onScroll(event) {
    // Scrolling the quality list itself must remain usable.
    if(event?.composedPath?.().some(node=>[...records].some(record=>node===record.host)))return;
    scrolling=true;closeChoosers();clearTimeout(scrollTimer);
    scrollTimer=setTimeout(()=>{scrolling=false;position();},140);
  }
  addEventListener('scroll', onScroll, {capture:true,signal:listeners.signal}); addEventListener('resize', position, {signal:listeners.signal});addEventListener('popstate',position,{signal:listeners.signal});addEventListener('hashchange',position,{signal:listeners.signal}); document.addEventListener('fullscreenchange',position,{signal:listeners.signal});document.addEventListener('yt-navigate-finish',position,{signal:listeners.signal});
  function onMessage(message, sender, respond) {
    if (!connected() || sender.id !== api.runtime.id || message.action !== 'collectLinks') return;
    const items = Array.from(document.querySelectorAll('a[href]')).slice(0, 1000).map(a => ({url:direct(a.href), title:a.textContent.trim()})).filter(item => item.url);
    send({action:'remember', items:items.slice(0, 100)}).then(respond,error=>{try{respond({ok:false,error:error.message});}catch{}}).catch(()=>{});
    return true;
  }
  api.runtime.onMessage.addListener(onMessage);
  if (buttonRules && api.storage?.local) {
    try { api.storage.onChanged?.addListener(onSettingsChanged); } catch {}
    Promise.resolve().then(() => api.storage.local.get(buttonRules.KEY)).then(data => { if (!stopped) applySettings(data?.[buttonRules.KEY]); }, () => { if (!stopped) applySettings(undefined); });
  }
  scan();
})();
