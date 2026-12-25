(() => {
  const api = globalThis.browser || chrome;
  const seen = new WeakSet();
  const records = new Set();
  let pending = false;
  let stopped = false, scanFrame, mutationObserver, scrollTimer, scrolling=false;
  const listeners = new AbortController();
  const resizeObserver = new ResizeObserver(() => position());
  const direct = value => { try { const u = new URL(value, location.href); return /^https?:$/.test(u.protocol) ? u.href : null; } catch { return null; } };
  function shutdown() {
    if(stopped)return;
    stopped=true;
    listeners.abort();
    clearTimeout(scrollTimer);
    mutationObserver?.disconnect();resizeObserver.disconnect();
    if(scanFrame!==undefined)cancelAnimationFrame(scanFrame);
    for(const record of records){record.sourceObserver?.disconnect();record.host.remove();}
    records.clear();
    try{api.runtime.onMessage.removeListener(onMessage);}catch{}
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
      shadow.innerHTML = `
        <style>
          :host {
            --surface: #102b34;
            --raised: #173941;
            --hover: #20525a;
            --text: #f1faf9;
            --muted: #bfd9db;
            --accent: #a8efed;
            --border: #527c83;
            --badge: #23565e;
            --brand: #2b858c;
            font: 13px/1.45 "Segoe UI", system-ui, sans-serif;
            color: var(--text);
          }
          button { font: inherit; color: inherit; cursor: pointer; }
          button:focus-visible { outline: 2px solid var(--accent); outline-offset: -3px; }
          .bar { display: flex; justify-content: flex-end; gap: 4px; }
          .download, .dismiss {
            background: var(--surface); border: 1px solid var(--border);
            border-radius: 8px; min-height: 34px; padding: 4px 10px;
          }
          .dismiss { min-width: 34px; font-size: 18px; }
          .download:hover, .dismiss:hover, .download[aria-expanded="true"] { background: var(--hover); }
          .chooser {
            position: fixed; box-sizing: border-box; width: min(410px, calc(100vw - 10px));
            max-height: min(330px, 55vh); overflow: auto; overscroll-behavior: contain;
            padding: 12px; background: var(--surface); border: 1px solid var(--border);
            border-top: 3px solid var(--brand);
            border-radius: 12px; box-shadow: 0 12px 32px #0008;
          }
          .chooser h2 { margin: 0; font-size: 15px; }
          .chooser p { margin: 5px 0; color: var(--muted); overflow-wrap: anywhere; }
          .chooser p:empty { margin: 0; }
          .chooser p[data-state="error"] { color: #ffb9b5; }
          .row {
            box-sizing: border-box; display: grid; grid-template-columns: auto minmax(0, 1fr);
            align-items: center; gap: 10px; width: 100%; min-height: 48px;
            margin-top: 6px; padding: 7px 9px; text-align: left;
            background: var(--raised); border: 1px solid transparent; border-radius: 8px;
          }
          .row:hover:not(:disabled), .row:focus-visible { background: var(--hover); }
          .row:disabled { opacity: .72; cursor: default; }
          .quality { border-radius: 5px; padding: 3px 6px; background: var(--badge); color: var(--accent); font-weight: 700; }
          .row-title { display: block; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
          .row-meta { display: block; color: var(--muted); font-size: 12px; overflow-wrap: anywhere; }
        </style>
        <div class="bar">
          <button class="download" type="button" aria-expanded="false" aria-controls="format-picker">Download this video ▾</button>
          <button class="dismiss" type="button" aria-label="Hide this download panel">×</button>
        </div>`;
      const button = shadow.querySelector('.download');
      const dismiss = shadow.querySelector('.dismiss');
      const record = {video, host, shadow, button, dismissed:false}; records.add(record);
      resizeObserver.observe(video);
      document.documentElement.appendChild(host);
      const report = () => {
        const urls = [video.currentSrc, video.src, ...Array.from(video.querySelectorAll('source'), source => source.src)].map(direct).filter(Boolean);
        if (urls.length) send({action:'remember', items: urls.map(url => ({url, title:document.title}))}).catch(() => {});
      };
      video.addEventListener('loadedmetadata', report, {signal:listeners.signal});
      record.sourceObserver=new MutationObserver(report);
      record.sourceObserver.observe(video,{attributes:true,attributeFilter:['src'],subtree:true,childList:true});
      report();if(stopped)return;
      dismiss.addEventListener('click',event=>{
        event.preventDefault();event.stopPropagation();
        record.dismissed=true;
        closePicker(record);
        host.style.display='none';
      });
      button.addEventListener('click', async event => {
        event.preventDefault(); event.stopPropagation();
        const url = direct(video.currentSrc || video.src || video.querySelector('source')?.src);
        {
          if (shadow.querySelector('.chooser')) { closePicker(record); position(); return; }
          closeChoosers(record);
          const chooser=document.createElement('div'); chooser.className='chooser';
          chooser.id = 'format-picker';
          chooser.setAttribute('role', 'region');
          chooser.setAttribute('aria-labelledby', 'format-heading');
          const heading = document.createElement('h2');
          heading.id = 'format-heading';
          heading.textContent = 'Download formats';
          const hint=document.createElement('p'); hint.textContent='Checking available video formats…';
          hint.setAttribute('role', 'status');
          chooser.append(heading, hint); shadow.append(chooser);
          button.setAttribute('aria-expanded', 'true');
          position();
          try {
            const result=await send({action:'listForFrame'});
            if(!result?.ok)throw new Error(result?.error||'Could not list video formats.');
            hint.textContent='';
            const candidates=result?.items||[];
            const youtube=/(^|\.)youtube\.com$/.test(location.hostname);
            if(!youtube&&url&&!candidates.some(item=>item.url===url)) candidates.unshift({url,title:document.title});
            if (!candidates.length) { hint.textContent=result.notice || (youtube?'Play the video briefly, then reopen this menu. No complete video with audio has been captured yet.':'No direct media links detected. Play the video and try again.'); return; }
            const choices=globalThis.mediaChoices(candidates,{url,poster:video.poster});
            if(!choices.length){hint.textContent='No complete formats detected for this video yet. Play it briefly, then try again.';return;}
            choices.forEach(item=>{
              const row=document.createElement('button');row.className='row';row.type='button';row.disabled=item.unsupported;
              const format=item.format||(/\.m3u8(?:[?#]|$)/i.test(item.url)?'HLS':/\.(mp4|webm|mp3|m4a|mov)(?:[?#]|$)/i.exec(item.url)?.[1]?.toUpperCase()||'Media');
              const title = item.asset ? `Video ${item.asset}` : item.title || document.title || 'Video';
              const quality = document.createElement('span');
              quality.className = 'quality';
              quality.textContent = item.quality || format;
              const details = document.createElement('span');
              const name = document.createElement('span');
              name.className = 'row-title';
              name.textContent = title;
              name.title = title;
              const meta = document.createElement('span');
              meta.className = 'row-meta';
              meta.textContent = [format, item.audioState, item.bitrate ? Math.round(item.bitrate / 1000) + ' kbps' : '', item.unsupported ? item.reason || 'Unavailable' : ''].filter(Boolean).join(' · ');
              details.append(name, meta);
              row.append(quality, details);
              row.onclick=async event=>{
                event.preventDefault();event.stopPropagation();row.disabled=true;
                delete hint.dataset.state;
                hint.textContent='Opening download options…';
                try{
                  const response=await send({action:'download',item:{...item,startNow:false}});
                  globalThis.awesomeMenuResult(response,{
                    accepted:()=>{if (chooser.isConnected) closePicker(record, true);position();},
                    rejected:message=>{hint.dataset.state='error';hint.textContent=friendlyError(message);}
                  });
                }catch(error){hint.dataset.state='error';hint.textContent=friendlyError(error.message);}
                row.disabled=!!item.unsupported;
                position();
              };chooser.append(row);
            }); position();
          } catch(error) {hint.dataset.state='error';hint.textContent=error.message;}
          return;
        }
      });
    }
    position();
  }
  function closePicker(record, restoreFocus = false) {
    const chooser = record.shadow.querySelector('.chooser');
    if (!chooser) return;
    chooser.remove();
    record.button.setAttribute('aria-expanded', 'false');
    if (restoreFocus) record.button.focus();
  }
  function friendlyError(message) { return /native messaging host not found/i.test(message || '') ? 'Chrome cannot find the desktop connector. Open Awesome Downloader → Browser Integration → Refresh browsers, then reload this extension and page. Details: '+message : message; }
  function closeChoosers(except) {
    for(const record of records){
      if(record===except)continue;
      closePicker(record);
    }
    position();
  }
  function position() {
    if(!connected())return;
    for (const record of records) {
      if (!record.video.isConnected) { resizeObserver.unobserve(record.video); record.sourceObserver.disconnect(); record.host.remove(); records.delete(record); continue; }
      const fullscreen=document.fullscreenElement;
      const parent=fullscreen && fullscreen !== record.video && fullscreen.contains(record.video) ? fullscreen : document.documentElement;
      if(record.host.parentNode !== parent) parent.appendChild(record.host);
      const rect = record.video.getBoundingClientRect();
      const visible = !scrolling && !record.dismissed && rect.width > 100 && rect.height > 60 && rect.top >= 0 && rect.top < innerHeight-30 && rect.right > 0 && rect.left < innerWidth;
      record.host.style.display = visible ? 'block' : 'none';
      if(!visible)continue;
      const width = record.host.offsetWidth || 180, height = record.host.offsetHeight || 27;
      const above = rect.top >= height + 6;
      record.host.style.top = `${Math.max(5, Math.min(innerHeight - height - 5,above ? rect.top-height-4 : rect.top+4))}px`;
      record.host.style.left = `${Math.max(5, Math.min(innerWidth - width - 5, rect.right - width - 8))}px`;
      const chooser=record.shadow.querySelector('.chooser');
      if(chooser){
        const chooserWidth=Math.min(410,innerWidth-10), chooserHeight=Math.min(chooser.scrollHeight||330,Math.min(330,innerHeight*.55));
        const hostRect=record.host.getBoundingClientRect();
        chooser.style.left=`${Math.max(5,Math.min(innerWidth-chooserWidth-5,hostRect.right-chooserWidth))}px`;
        const below = hostRect.bottom + 4;
        const aboveMenu = hostRect.top - chooserHeight - 4;
        chooser.style.top = `${below + chooserHeight <= innerHeight - 5 ? below : Math.max(5, aboveMenu)}px`;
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
  document.addEventListener('keydown', event => {
    if (event.key !== 'Escape') return;
    for (const record of records) closePicker(record, document.activeElement === record.host);
  }, {capture:true,signal:listeners.signal});
  function onScroll(event) {
    // Scrolling the quality list itself must remain usable.
    if(event?.composedPath?.().some(node=>[...records].some(record=>node===record.host)))return;
    scrolling=true;closeChoosers();clearTimeout(scrollTimer);
    scrollTimer=setTimeout(()=>{scrolling=false;position();},140);
  }
  addEventListener('scroll', onScroll, {capture:true,signal:listeners.signal}); addEventListener('resize', position, {signal:listeners.signal}); document.addEventListener('fullscreenchange',position,{signal:listeners.signal});
  function onMessage(message, sender, respond) {
    if (!connected() || sender.id !== api.runtime.id || message.action !== 'collectLinks') return;
    const items = Array.from(document.querySelectorAll('a[href]')).slice(0, 1000).map(a => ({url:direct(a.href), title:a.textContent.trim()})).filter(item => item.url);
    send({action:'remember', items:items.slice(0, 100)}).then(respond,error=>{try{respond({ok:false,error:error.message});}catch{}}).catch(()=>{});
    return true;
  }
  api.runtime.onMessage.addListener(onMessage);
  scan();
})();
