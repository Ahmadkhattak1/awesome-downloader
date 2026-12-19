/* Downloads require extension UI messages; page player metadata is bounded and sanitized. */
if(typeof importScripts==='function') importScripts('hls.js','youtube-media.js','fbcdn.js','button-settings.js','browser-downloads.js');
const api = globalThis.browser || chrome;
const HOST = 'com.awesome.downloader';
const CACHE_KEY = 'mediaByTab';
const SABR_KEY = 'sabrByTab';
const BROWSER_DOWNLOAD_ACTIONS = ['browserDownloadChoice', 'browserDownloadMode', 'setBrowserDownloadMode'];
let serial = Promise.resolve();
// Credentials stay in worker memory and are used only for the selected observed URL.
const requestContext = new Map();
const youtubePlayers=new Map(), youtubeObserved=new Map(), youtubeSabrObserved=new Map(), youtubeSabrSeed=new Map();
function rememberSabrCapture(tabId,seed){
  youtubeSabrObserved.set(tabId,seed);
  if(youtubeSabrObserved.size>50)youtubeSabrObserved.delete(youtubeSabrObserved.keys().next().value);
  updateSession(SABR_KEY,map=>{map[tabId]={url:seed.url,requestBody:seed.requestBody};}).catch(()=>{});
}
async function sabrCapture(tabId){
  const live=youtubeSabrObserved.get(tabId);
  if(live)return live;
  await serial;
  try{
    const data=await api.storage.session.get(SABR_KEY),stored=data[SABR_KEY]?.[tabId];
    if(stored&&typeof stored.url==='string'&&typeof stored.requestBody==='string'){
      const capture={...stored,tabId};youtubeSabrObserved.set(tabId,capture);return capture;
    }
  }catch{}
}
function clearSabrCapture(tabId){
  youtubeSabrObserved.delete(tabId);
  for(const [id,seed] of youtubeSabrSeed)if(seed.tabId===tabId)youtubeSabrSeed.delete(id);
  updateSession(SABR_KEY,map=>{delete map[tabId];}).catch(()=>{});
}
function bytesBase64(bytes){let binary='';const view=new Uint8Array(bytes);for(let i=0;i<view.length;i+=8192)binary+=String.fromCharCode(...view.subarray(i,i+8192));return btoa(binary);}
api.webRequest.onBeforeRequest?.addListener(details=>{
  const url=globalThis.youtubeMedia?.sabrUrl(details.url), raw=details.requestBody?.raw;
  if(!url||details.tabId<0||!Array.isArray(raw)||!raw.length)return;
  let size=0;for(const part of raw){if(!part.bytes)return;size+=part.bytes.byteLength;}if(!size||size>262144)return;
  const bytes=new Uint8Array(size);let offset=0;for(const part of raw){bytes.set(new Uint8Array(part.bytes),offset);offset+=part.bytes.byteLength;}
  youtubeSabrSeed.set(details.requestId,{tabId:details.tabId,url,requestBody:bytesBase64(bytes)});
  if(youtubeSabrSeed.size>100)youtubeSabrSeed.delete(youtubeSabrSeed.keys().next().value);
},{urls:['https://*.googlevideo.com/videoplayback*','https://googlevideo.com/videoplayback*']},['requestBody']);
function rememberRequest(details) {
  if(details.tabId<0 || !httpUrl(details.url))return;
  let tab=requestContext.get(details.tabId);
  if(!tab){tab=new Map();requestContext.set(details.tabId,tab);if(requestContext.size>50)requestContext.delete(requestContext.keys().next().value);}
  const headers={};
  for(const h of details.requestHeaders||[]) {
    const name=h.name.toLowerCase();
    if(['cookie','authorization','user-agent','referer','origin'].includes(name)&&typeof h.value==='string'&&h.value.length<=16384&&!/[\r\n]/.test(h.value))headers[name]=h.value;
  }
  // Sliced Instagram/Facebook requests are offered as their whole-track URL.
  tab.set(globalThis.fbcdnTrack?.(details.url)?.url||details.url,headers);if(tab.size>100)tab.delete(tab.keys().next().value);
}
// Chromium (which now also defines `browser`) withholds Cookie and Referer unless extraHeaders is requested; Firefox has no such option.
api.webRequest.onBeforeSendHeaders?.addListener(rememberRequest,{urls:['http://*/*','https://*/*']},['requestHeaders',...(api.webRequest.OnBeforeSendHeadersOptions?.EXTRA_HEADERS?['extraHeaders']:[])]);
function httpUrl(value) {
  try { const u = new URL(value); return ['http:', 'https:'].includes(u.protocol) && !u.username && !u.password ? u.href : null; } catch { return null; }
}
function unsupported(url, mime = '') { return /\.mpd(?:[?#]|$)/i.test(url) || /dash\+xml/i.test(mime); }
function isFragment(url) { return /\.(m4s|ts|aac)(?:[?#]|$)/i.test(url) || /\/init[^/]*\.mp4(?:[?#]|$)/i.test(url); }
const hlsSeen=new Map(); let hlsActive=0;
async function discoverHls(tabId,url) {
  if(tabId<0 || hlsActive>=8)return;
  let seen=hlsSeen.get(tabId);if(!seen){seen=new Set();hlsSeen.set(tabId,seen);if(hlsSeen.size>50)hlsSeen.delete(hlsSeen.keys().next().value);}
  if(seen.has(url)||seen.size>=20)return;seen.add(url);hlsActive++;
  const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),10000);
  try {
    const response=await fetch(url,{signal:controller.signal,credentials:'omit'});
    if(!response.ok)throw new Error('Manifest fetch failed.');
    const reader=response.body.getReader();let size=0;const chunks=[];
    while(true){const {done,value}=await reader.read();if(done)break;size+=value.length;if(size>1048576){await reader.cancel();throw new Error('Manifest too large.');}chunks.push(value);}
    const bytes=new Uint8Array(size);let offset=0;for(const chunk of chunks){bytes.set(chunk,offset);offset+=chunk.length;}
    const variants=globalThis.parseHlsMaster(new TextDecoder().decode(bytes),response.url||url);
    let title='';try{title=(await api.tabs.get(tabId)).title||'';}catch{}
    if(hlsSeen.get(tabId)===seen)await remember(tabId,variants.map(item=>({...item,title})));
  } catch {} finally {clearTimeout(timer);hlsActive--;}
}
function nativeSend(payload) {
  return new Promise((resolve, reject) => {
    // Chrome callbacks retain useful runtime.lastError diagnostics.
    if (!globalThis.browser) chrome.runtime.sendNativeMessage(HOST, payload, result => {
      if (chrome.runtime.lastError) reject(new Error(chrome.runtime.lastError.message));
      else if (!result?.ok) reject(new Error(result?.error || 'The desktop app did not accept this download.'));
      else resolve(result);
    });
    else browser.runtime.sendNativeMessage(HOST, payload).then(result => result?.ok ? resolve(result) : reject(new Error(result?.error || 'Desktop rejected download.')), reject);
  });
}
async function enqueue(item, tabId) {
  let sabr;
  if(item.sabrSelection){
    const player=youtubePlayers.get(tabId), selection=item.sabrSelection;
    const videoItag=selection.videoItag===undefined?undefined:Number(selection.videoItag), audioItag=Number(selection.audioItag);
    if(!player||!Number.isSafeInteger(audioItag)||audioItag<=0||videoItag!==undefined&&(!Number.isSafeInteger(videoItag)||videoItag<=0))throw new Error('The captured YouTube session expired. Reopen the menu.');
    const audio=player.formats.find(f=>f.itag===audioItag&&/^audio\/mp4/i.test(f.mimeType));
    const video=videoItag===undefined?undefined:player.formats.find(f=>f.itag===videoItag&&/^video\/mp4/i.test(f.mimeType));
    const captured=await sabrCapture(tabId);
    if(!captured)throw new Error('Play this YouTube video briefly so its streaming session can be captured, then try again.');
    const serverAbrStreamingUrl=captured.url;
    if(!audio||videoItag!==undefined&&!video||!globalThis.youtubeMedia.sabrUrl(serverAbrStreamingUrl)||!player.ustreamerConfig)throw new Error('The captured YouTube SABR session is incomplete. Play the video briefly and reopen the menu.');
    // Native messaging is limited to 1 MiB. The desktop only needs the two
    // selected tracks, not every format advertised by YouTube's player.
    sabr={videoId:player.videoId,serverAbrStreamingUrl,videoPlaybackUstreamerConfig:player.ustreamerConfig,clientInfo:{clientName:player.clientName,clientVersion:player.clientVersion},formats:[video,audio].filter(Boolean),videoItag,audioItag,requestBody:captured.requestBody};
  }
  const url = httpUrl(sabr?.serverAbrStreamingUrl||item.url);
  if (!url) throw new Error('Only direct HTTP and HTTPS links are supported.');
  if (unsupported(url, item.mime) || item.unsupported) throw new Error(item.reason || 'DASH streams are unsupported.');
  const requestHeaders=requestContext.get(tabId)?.get(url);
  return nativeSend({action: 'download', url, youtubeFormat:item.youtubeFormat, sabr, startNow:item.startNow===true, audioUrl:httpUrl(item.audioUrl)||undefined, outputFormat:item.outputFormat, filename: item.filename, referer: httpUrl(requestHeaders?.referer || item.referer) || undefined,requestHeaders});
}
function updateSession(key,change) {
  const next = serial.then(async () => {
    const data = await api.storage.session.get(key);
    const map = data[key] || {};
    await change(map);
    // Bound total tracked tabs as well as each tab's results.
    const keys = Object.keys(map);
    keys.slice(0, Math.max(0, keys.length - 50)).forEach(entry => delete map[entry]);
    await api.storage.session.set({[key]: map});
  });
  serial = next.catch(() => {});
  return next;
}
const updateCache=change=>updateSession(CACHE_KEY,change);
async function remember(tabId, items) {
  if (tabId < 0) return;
  await updateCache(map => {
    const prior = map[tabId] || [];
    for (let item of items.slice(0, 100)) {
      const track=globalThis.fbcdnTrack?.(item.url);
      const url = httpUrl(track?.url||item.url);
      if (!url || isFragment(url)) continue;
      if (track) item={...item,format:item.format||'MP4',quality:item.quality||track.quality,bitrate:item.bitrate||track.bitrate,trackKind:track.kind,assetId:track.assetId,duration:track.duration};
      const value={url, mime: String(item.mime || '').slice(0, 100), title: String(item.title || '').slice(0, 180), quality:String(item.quality||'').slice(0,40),bitrate:Number(item.bitrate)||0,format:String(item.format||'').slice(0,20),separateAudio:!!item.separateAudio,reason:String(item.reason||'').slice(0,180),unsupported: unsupported(url, item.mime)||!!item.unsupported};
      value.audioUrl=httpUrl(item.audioUrl)||undefined;
      value.codecs=String(item.codecs||'').slice(0,200);
      value.masterUrl=httpUrl(item.masterUrl)||undefined;
      if(item.trackKind)value.trackKind=item.trackKind==='audio'?'audio':'video';
      if(item.assetId)value.assetId=String(item.assetId).slice(0,40);
      if(Number(item.duration)>0)value.duration=Number(item.duration);
      const existing=prior.findIndex(v=>v.url===url);
      if(existing>=0){const previous=prior[existing];if(previous.format==='HLS'&&!item.format){if(value.title)previous.title=value.title;continue;}prior[existing]={...previous,...value,audioUrl:value.audioUrl||previous.audioUrl,codecs:value.codecs||previous.codecs,masterUrl:value.masterUrl||previous.masterUrl,title:value.title||previous.title,quality:value.quality||previous.quality,bitrate:value.bitrate||previous.bitrate,format:value.format||previous.format,separateAudio:value.separateAudio||previous.separateAudio,unsupported:value.unsupported||previous.unsupported,reason:value.reason||previous.reason};continue;}
      prior.push(value);
    }
    map[tabId] = prior.slice(-100);
  });
}
api.webRequest.onHeadersReceived.addListener(details => {
  const mime = details.responseHeaders?.find(h => h.name.toLowerCase() === 'content-type')?.value || '';
  const captured=globalThis.youtubeMedia?.mediaUrl(details.url);
  const capturedSabr=globalThis.youtubeMedia?.sabrUrl(details.url);
  if(capturedSabr && details.tabId>=0 && [200,206].includes(details.statusCode)){
    const seed=youtubeSabrSeed.get(details.requestId);
    if(seed?.tabId===details.tabId&&seed.url===capturedSabr)rememberSabrCapture(details.tabId,seed);
    youtubeSabrSeed.delete(details.requestId);
  }
  if(captured && details.tabId>=0 && [200,206].includes(details.statusCode) && /^(video|audio)\//i.test(mime)) {
    const urls=youtubeObserved.get(details.tabId)||[];
    if(!urls.includes(captured))urls.unshift(captured);
    youtubeObserved.set(details.tabId,urls.slice(0,100));
    if(youtubeObserved.size>50)youtubeObserved.delete(youtubeObserved.keys().next().value);
  }
  if (details.type === 'media' || /^(video|audio)\//i.test(mime) || unsupported(details.url, mime)) {
    remember(details.tabId, [{url: details.url, mime}]).catch(() => {});
  }
  if(/\.m3u8(?:[?#]|$)/i.test(details.url)||/mpegurl/i.test(mime))discoverHls(details.tabId,details.url);
}, {urls: ['http://*/*', 'https://*/*']}, ['responseHeaders']);
api.tabs.onRemoved.addListener(tabId => {youtubePlayers.delete(tabId);youtubeObserved.delete(tabId);clearSabrCapture(tabId);requestContext.delete(tabId);hlsSeen.delete(tabId);updateCache(map => { delete map[tabId]; }).catch(() => {});});
api.tabs.onUpdated.addListener((tabId, change) => { if (change.status === 'loading') {youtubePlayers.delete(tabId);youtubeObserved.delete(tabId);clearSabrCapture(tabId);requestContext.delete(tabId);hlsSeen.delete(tabId);updateCache(map => { delete map[tabId]; }).catch(() => {});} });
api.runtime.onInstalled.addListener(async () => {
  try {
    await api.contextMenus.removeAll();
    api.contextMenus.create({id: 'awesome-link', title: 'Download with Awesome Downloader', contexts: ['link', 'video', 'audio']});
    api.contextMenus.create({id: 'awesome-page', title: 'Find downloadable links on this page', contexts: ['page']});
  } catch (error) { await api.storage.local.set({lastError: error.message}); }
});
api.contextMenus.onClicked.addListener(async (info, tab) => {
  try {
    if (info.menuItemId === 'awesome-page') { await api.tabs.sendMessage(tab.id, {action: 'collectLinks'}); await api.action.setBadgeText({tabId: tab.id, text: 'LINK'}); return; }
    await enqueue({url: info.linkUrl || info.srcUrl, referer: tab?.url},tab?.id);
    await api.action.setBadgeText({tabId: tab.id, text: 'OK'});
  } catch (e) {
    await api.storage.local.set({lastError: e.message});
    if (tab?.id) await api.action.setBadgeText({tabId: tab.id, text: '!'});
  }
});
api.runtime.onMessage.addListener((message, sender, respond) => {
  if (sender.id !== api.runtime.id) return false;
  if (BROWSER_DOWNLOAD_ACTIONS.includes(message?.action)) return false; // Answered by the browser-download listener below.
  const task = async () => {
    if(message.action==='playerResponse' && sender.tab) {
      const page=new URL(sender.url || sender.tab.url || 'https://invalid.local');
      if(!['www.youtube.com','youtube.com','m.youtube.com'].includes(page.hostname))throw new Error('Invalid player source.');
      const data=message.data;
      if(!data || !Array.isArray(data.formats) || data.formats.length>150)throw new Error('Invalid player data.');
      const clean=globalThis.youtubeMedia.sanitizePlayer(data);
      if(clean){
        const previous=youtubePlayers.get(sender.tab.id);
        if(previous&&previous.videoId!==clean.videoId){clearSabrCapture(sender.tab.id);youtubeObserved.delete(sender.tab.id);}
        youtubePlayers.set(sender.tab.id,clean);if(youtubePlayers.size>50)youtubePlayers.delete(youtubePlayers.keys().next().value);
      }
      return {ok:true};
    }
    if (message.action === 'remember' && sender.tab) { await remember(sender.tab.id, message.items || []); return {ok: true}; }
    if (message.action === 'download') {
      const tabId=sender.tab?.id ?? message.tabId;
      return enqueue({...message.item, referer: sender.tab?.url || message.item?.referer},tabId);
    }
    if (message.action === 'list' && !sender.tab) {
      await serial;
      const data = await api.storage.session.get(CACHE_KEY);
      return {ok: true, items: data[CACHE_KEY]?.[message.tabId] || []};
    }
    if (message.action === 'listForFrame' && sender.tab) {
      const page=new URL(sender.tab.url||'https://invalid.local');
      if(['www.youtube.com','youtube.com','m.youtube.com'].includes(page.hostname)) {
        const id=page.searchParams.get('v')||/^\/shorts\/([\w-]{11})/.exec(page.pathname)?.[1];
        if(!/^[\w-]{11}$/.test(id||''))return {ok:true,items:[]};
        await api.tabs.sendMessage(sender.tab.id,{action:'refreshPlayer'}).catch(()=>{});
        const player=youtubePlayers.get(sender.tab.id);
        if(player?.videoId!==id)return {ok:true,items:[]};
        const capture=player.sabr?await sabrCapture(sender.tab.id):undefined;
        const active={...player,sabrUrl:capture?.url||player.sabrUrl};
        let items=globalThis.youtubeMedia.choices(active,youtubeObserved.get(sender.tab.id)||[]);
        if(!capture&&items.some(item=>item.sabrSelection)){
          items=items.filter(item=>!item.sabrSelection);
          if(!items.length)return {ok:true,items,notice:'Play this video for a few seconds so its streaming session can be captured, then reopen this menu.'};
        }
        return {ok:true,items};
      }
      await serial;
      const data = await api.storage.session.get(CACHE_KEY);
      return {ok:true, items:(data[CACHE_KEY]?.[sender.tab.id] || []).filter(item => item.unsupported || item.format==='HLS' || /^(video|audio)\//i.test(item.mime) || /\.(m3u8|mp4|webm|mov|m4v|mp3|m4a|ogg|wav)(?:[?#]|$)/i.test(item.url))};
    }
    throw new Error('Unsupported extension request.');
  };
  task().then(respond, error => respond({ok: false, error: error.message}));
  return true;
});
// Video button switch: a keyboard shortcut flips it everywhere, and the toolbar
// badge says OFF so a hidden button never looks like a detection failure.
const buttonRules=globalThis.awesomeButtonSettings;
async function showButtonState(raw){
  if(!buttonRules)return;
  const on=buttonRules.normalize(raw).enabled;
  try{await api.action.setBadgeText({text:on?'':'OFF'});if(!on)await api.action.setBadgeBackgroundColor?.({color:'#6b7570'});}catch{}
}
async function toggleVideoButtons(){
  const data=await api.storage.local.get(buttonRules.KEY);
  const next=buttonRules.withEnabled(data[buttonRules.KEY],!buttonRules.normalize(data[buttonRules.KEY]).enabled);
  await api.storage.local.set({[buttonRules.KEY]:next});
  return next;
}
if(buttonRules){
  api.commands?.onCommand?.addListener(command=>{if(command==='toggle-video-buttons')toggleVideoButtons().catch(()=>{});});
  api.storage.onChanged?.addListener((changes,area)=>{if(area==='local'&&changes[buttonRules.KEY])showButtonState(changes[buttonRules.KEY].newValue);});
  api.storage.local.get(buttonRules.KEY).then(data=>showButtonState(data[buttonRules.KEY]),()=>{});
}
// Ordinary browser downloads. The person chooses, once or for good, whether a
// website's own download button saves through the browser or Awesome Downloader.
// The desktop app owns the saved choice; this extension keeps a copy for when
// the app is closed.
const downloadRules=globalThis.awesomeBrowserDownloads;
async function cachedDownloadMode(){
  const data=await api.storage.local.get(downloadRules.KEY);
  return downloadRules.normalizeMode(data[downloadRules.KEY]);
}
async function saveDownloadMode(mode){
  mode=downloadRules.normalizeMode(mode);
  await api.storage.local.set({[downloadRules.KEY]:mode,[downloadRules.SYNC_KEY]:true});
  try{await nativeSend({action:'setPreferences',browserDownloads:mode});await api.storage.local.set({[downloadRules.SYNC_KEY]:false});}catch{}
  return mode;
}
async function currentDownloadMode(){
  const cached=await cachedDownloadMode();
  try{
    const data=await api.storage.local.get(downloadRules.SYNC_KEY);
    // A choice made while the app was closed is sent once it is reachable.
    if(data[downloadRules.SYNC_KEY]){await nativeSend({action:'setPreferences',browserDownloads:cached});await api.storage.local.set({[downloadRules.SYNC_KEY]:false});return cached;}
    const result=await Promise.race([nativeSend({action:'getPreferences'}),new Promise((_,reject)=>setTimeout(()=>reject(new Error('timeout')),2000))]);
    const mode=downloadRules.normalizeMode(result.browserDownloads);
    if(mode!==cached)await api.storage.local.set({[downloadRules.KEY]:mode});
    return mode;
  }catch{return cached;}
}
function tabForUrl(url){
  for(const [tabId,urls] of requestContext)if(urls.has(url))return tabId;
  return undefined;
}
async function sendBrowserDownloadToApp(item){
  const request=downloadRules.handoff(item);
  try{
    await enqueue(request,tabForUrl(request.url));
  }catch(error){
    await api.downloads.resume(item.id).catch(()=>{});
    await api.storage.local.set({lastError:`Browser download was kept: ${error.message}`});
    return false;
  }
  try{await api.downloads.cancel(item.id);await api.downloads.erase?.({id:item.id});}
  catch(error){await api.storage.local.set({lastError:`The browser download could not be canceled; Awesome Downloader continues the transfer: ${error.message}`});}
  return true;
}
async function updateAsks(change){
  const data=await api.storage.session.get(downloadRules.ASK_KEY);
  const asks=data[downloadRules.ASK_KEY]||{};change(asks);
  await api.storage.session.set({[downloadRules.ASK_KEY]:asks});
  return asks;
}
async function askAboutDownload(item){
  const window=await api.windows.create({url:api.runtime.getURL(`ask.html?id=${encodeURIComponent(item.id)}`),type:'popup',width:440,height:268,focused:true});
  await updateAsks(asks=>{asks[window.id]=item.id;});
}
async function resolveDownloadChoice({id,choice,remember}){
  const [item]=await api.downloads.search({id:Number(id)});
  if(!item)throw new Error('This download is no longer available.');
  let windowId;
  await updateAsks(asks=>{for(const [key,value] of Object.entries(asks))if(value===item.id){windowId=Number(key);delete asks[key];}});
  if(remember)await saveDownloadMode(choice==='app'?'app':'browser');
  if(choice==='app')await sendBrowserDownloadToApp(item);
  else await api.downloads.resume(item.id).catch(()=>{});
  if(windowId!==undefined)await api.windows.remove(windowId).catch(()=>{});
  return {ok:true};
}
if(downloadRules&&api.downloads){
  api.downloads.onCreated.addListener(async item=>{
    if(!downloadRules.shouldOffer(item))return;
    try{
      // Pause first, so a quick file can't finish before the person chooses.
      if(await cachedDownloadMode()==='browser'&&await currentDownloadMode()==='browser')return;
      await api.downloads.pause(item.id);
      const mode=await currentDownloadMode();
      if(mode==='browser')await api.downloads.resume(item.id);
      else if(mode==='app')await sendBrowserDownloadToApp(item);
      else await askAboutDownload(item);
    }catch(error){
      await api.downloads.resume(item.id).catch(()=>{});
      await api.storage.local.set({lastError:`Browser download was kept: ${error.message}`}).catch(()=>{});
    }
  });
  // Closing the question without choosing keeps the download in the browser.
  api.windows?.onRemoved?.addListener(async windowId=>{
    let downloadId;
    await updateAsks(asks=>{downloadId=asks[windowId];delete asks[windowId];});
    if(downloadId!==undefined)await api.downloads.resume(downloadId).catch(()=>{});
  });
  api.runtime.onMessage.addListener((message,sender,respond)=>{
    // Only the extension's own pages (the question window), never a web page's content script.
    if(sender.id!==api.runtime.id||!String(sender.url||'').startsWith(api.runtime.getURL(''))||!BROWSER_DOWNLOAD_ACTIONS.includes(message?.action))return false;
    const task=message.action==='browserDownloadChoice'?resolveDownloadChoice(message)
      :message.action==='setBrowserDownloadMode'?saveDownloadMode(message.mode).then(mode=>({ok:true,mode}))
      :currentDownloadMode().then(mode=>({ok:true,mode}));
    task.then(respond,error=>respond({ok:false,error:error.message}));
    return true;
  });
}
