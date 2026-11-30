/* Downloads require extension UI messages; page player metadata is bounded and sanitized. */
if(typeof importScripts==='function') importScripts('hls.js','youtube-media.js');
const api = globalThis.browser || chrome;
const HOST = 'com.awesome.downloader';
const CACHE_KEY = 'mediaByTab';
const SABR_KEY = 'sabrByTab';
let serial = Promise.resolve();
// Credentials stay in worker memory and are used only for the selected observed URL.
const requestContext = new Map();
const youtubePlayers=new Map(), youtubeObserved=new Map(), youtubeSabrObserved=new Map(), youtubeSabrSeed=new Map();
// An installed PWA runs its page in a window that webRequest reports as tabId -1,
// while its content script still messages as a real tab. Pair the tab and document
// identifiers so a capture made in a PWA window lands in the same slot the menu reads.
const tabByDocument=new Map(), documentByTab=new Map();
function canonicalScope(tabId, documentId){
  const document=typeof documentId==='string'&&documentId?documentId:null;
  if(Number.isInteger(tabId)&&tabId>=0){
    if(document&&documentByTab.get(tabId)!==document){
      const previous=documentByTab.get(tabId);
      if(previous)tabByDocument.delete(previous);
      documentByTab.set(tabId,document);tabByDocument.set(document,tabId);
      if(documentByTab.size>100){const oldest=documentByTab.keys().next().value;tabByDocument.delete(documentByTab.get(oldest));documentByTab.delete(oldest);}
    }
    return `tab:${tabId}`;
  }
  const alias=document?tabByDocument.get(document):undefined;
  if(Number.isInteger(alias))return `tab:${alias}`;
  return document?`doc:${document}`:null;
}
const requestScope=details=>canonicalScope(details.tabId,details.documentId);
const messageScope=sender=>canonicalScope(sender.tab?.id,sender.documentId);
function dropScope(scope){
  if(!scope)return;
  youtubePlayers.delete(scope);youtubeObserved.delete(scope);requestContext.delete(scope);hlsSeen.delete(scope);clearSabrCapture(scope);
}
function rememberSabrCapture(scope,seed){
  if(!scope)return;
  youtubeSabrObserved.set(scope,seed);
  if(youtubeSabrObserved.size>50)youtubeSabrObserved.delete(youtubeSabrObserved.keys().next().value);
  updateSession(SABR_KEY,map=>{map[scope]={url:seed.url,requestBody:seed.requestBody};}).catch(()=>{});
}
async function sabrCapture(scope){
  if(!scope)return undefined;
  const live=youtubeSabrObserved.get(scope);
  if(live)return live;
  await serial;
  try{
    const data=await api.storage.session.get(SABR_KEY),stored=data[SABR_KEY]?.[scope];
    if(stored&&typeof stored.url==='string'&&typeof stored.requestBody==='string'){
      const capture={...stored,scope};youtubeSabrObserved.set(scope,capture);return capture;
    }
  }catch{}
}
function clearSabrCapture(scope){
  if(!scope)return;
  youtubeSabrObserved.delete(scope);
  for(const [id,seed] of youtubeSabrSeed)if(seed.scope===scope)youtubeSabrSeed.delete(id);
  updateSession(SABR_KEY,map=>{delete map[scope];}).catch(()=>{});
}
function bytesBase64(bytes){let binary='';const view=new Uint8Array(bytes);for(let i=0;i<view.length;i+=8192)binary+=String.fromCharCode(...view.subarray(i,i+8192));return btoa(binary);}
api.webRequest.onBeforeRequest?.addListener(details=>{
  const url=globalThis.youtubeMedia?.sabrUrl(details.url), raw=details.requestBody?.raw, scope=requestScope(details);
  if(!url||!scope||!Array.isArray(raw)||!raw.length)return;
  let size=0;for(const part of raw){if(!part.bytes)return;size+=part.bytes.byteLength;}if(!size||size>262144)return;
  const bytes=new Uint8Array(size);let offset=0;for(const part of raw){bytes.set(new Uint8Array(part.bytes),offset);offset+=part.bytes.byteLength;}
  youtubeSabrSeed.set(details.requestId,{scope,url,requestBody:bytesBase64(bytes)});
  if(youtubeSabrSeed.size>100)youtubeSabrSeed.delete(youtubeSabrSeed.keys().next().value);
},{urls:['https://*.googlevideo.com/videoplayback*','https://googlevideo.com/videoplayback*']},['requestBody']);
function rememberRequest(details) {
  const scope=requestScope(details);
  if(!scope || !httpUrl(details.url))return;
  let tab=requestContext.get(scope);
  if(!tab){tab=new Map();requestContext.set(scope,tab);if(requestContext.size>50)requestContext.delete(requestContext.keys().next().value);}
  const headers={};
  for(const h of details.requestHeaders||[]) {
    const name=h.name.toLowerCase();
    if(['cookie','authorization','user-agent','referer','origin'].includes(name)&&typeof h.value==='string'&&h.value.length<=16384&&!/[\r\n]/.test(h.value))headers[name]=h.value;
  }
  tab.set(details.url,headers);if(tab.size>100)tab.delete(tab.keys().next().value);
}
// Chromium (which now also defines `browser`) withholds Cookie and Referer unless extraHeaders is requested; Firefox has no such option.
api.webRequest.onBeforeSendHeaders?.addListener(rememberRequest,{urls:['http://*/*','https://*/*']},['requestHeaders',...(api.webRequest.OnBeforeSendHeadersOptions?.EXTRA_HEADERS?['extraHeaders']:[])]);
function httpUrl(value) {
  try { const u = new URL(value); return ['http:', 'https:'].includes(u.protocol) && !u.username && !u.password ? u.href : null; } catch { return null; }
}
// A magnet link has no HTTP origin; the desktop resolves it through BitTorrent.
function magnetUrl(value) {
  if (typeof value !== 'string') return null;
  const uri = value.trim();
  if (!/^magnet:\?/i.test(uri) || uri.length > 8192) return null;
  try {
    const hashes = new URLSearchParams(uri.slice(uri.indexOf('?') + 1)).getAll('xt');
    return hashes.some(entry => /^urn:btih:(?:[a-f0-9]{40}|[a-z2-7]{32})$/i.test(entry)) ? uri : null;
  } catch { return null; }
}
function unsupported(url, mime = '') { return /\.mpd(?:[?#]|$)/i.test(url) || /dash\+xml/i.test(mime); }
function isFragment(url) { return /\.(m4s|ts|aac)(?:[?#]|$)/i.test(url) || /\/init[^/]*\.mp4(?:[?#]|$)/i.test(url); }
const hlsSeen=new Map(); let hlsActive=0;
async function discoverHls(scope,url) {
  if(!scope || hlsActive>=8)return;
  let seen=hlsSeen.get(scope);if(!seen){seen=new Set();hlsSeen.set(scope,seen);if(hlsSeen.size>50)hlsSeen.delete(hlsSeen.keys().next().value);}
  if(seen.has(url)||seen.size>=20)return;seen.add(url);hlsActive++;
  const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),10000);
  try {
    const response=await fetch(url,{signal:controller.signal,credentials:'omit'});
    if(!response.ok)throw new Error('Manifest fetch failed.');
    const reader=response.body.getReader();let size=0;const chunks=[];
    while(true){const {done,value}=await reader.read();if(done)break;size+=value.length;if(size>1048576){await reader.cancel();throw new Error('Manifest too large.');}chunks.push(value);}
    const bytes=new Uint8Array(size);let offset=0;for(const chunk of chunks){bytes.set(chunk,offset);offset+=chunk.length;}
    const variants=globalThis.parseHlsMaster(new TextDecoder().decode(bytes),response.url||url);
    const tabId=Number(/^tab:(\d+)$/.exec(scope)?.[1]);
    let title='';if(Number.isInteger(tabId))try{title=(await api.tabs.get(tabId)).title||'';}catch{}
    if(hlsSeen.get(scope)===seen)await remember(scope,variants.map(item=>({...item,title})));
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
async function enqueue(item, scope) {
  let sabr;
  if(item.sabrSelection){
    const player=youtubePlayers.get(scope), selection=item.sabrSelection;
    const videoItag=selection.videoItag===undefined?undefined:Number(selection.videoItag), audioItag=Number(selection.audioItag);
    if(!player||!Number.isSafeInteger(audioItag)||audioItag<=0||videoItag!==undefined&&(!Number.isSafeInteger(videoItag)||videoItag<=0))throw new Error('The captured YouTube session expired. Reopen the menu.');
    const audio=player.formats.find(f=>f.itag===audioItag&&/^audio\/mp4/i.test(f.mimeType));
    const video=videoItag===undefined?undefined:player.formats.find(f=>f.itag===videoItag&&/^video\/mp4/i.test(f.mimeType));
    const captured=await sabrCapture(scope);
    if(!captured)throw new Error('Play this YouTube video briefly so its streaming session can be captured, then try again.');
    const serverAbrStreamingUrl=captured.url;
    if(!audio||videoItag!==undefined&&!video||!globalThis.youtubeMedia.sabrUrl(serverAbrStreamingUrl)||!player.ustreamerConfig)throw new Error('The captured YouTube SABR session is incomplete. Play the video briefly and reopen the menu.');
    // Native messaging is limited to 1 MiB. The desktop only needs the two
    // selected tracks, not every format advertised by YouTube's player.
    sabr={videoId:player.videoId,serverAbrStreamingUrl,videoPlaybackUstreamerConfig:player.ustreamerConfig,clientInfo:{clientName:player.clientName,clientVersion:player.clientVersion},formats:[video,audio].filter(Boolean),videoItag,audioItag,requestBody:captured.requestBody};
  }
  const source = sabr?.serverAbrStreamingUrl||item.url;
  const url = magnetUrl(source) || httpUrl(source);
  if (!url) throw new Error('Only HTTP, HTTPS and magnet links are supported.');
  if (unsupported(url, item.mime) || item.unsupported) throw new Error(item.reason || 'DASH streams are unsupported.');
  const requestHeaders=requestContext.get(scope)?.get(url);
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
async function remember(scope, items) {
  if (!scope) return;
  await updateCache(map => {
    const prior = map[scope] || [];
    for (const item of items.slice(0, 100)) {
      const magnet = magnetUrl(item.url);
      const url = magnet || httpUrl(item.url);
      if (!url || isFragment(url)) continue;
      // A link to a .torrent file is handed over unchanged; the desktop fetches
      // the metadata file and downloads the torrent's contents from it.
      const torrent = magnet || /\.torrent(?:[?#]|$)/i.test(url);
      const value={url, mime: String(item.mime || '').slice(0, 100), title: String(item.title || '').slice(0, 180), quality:String(item.quality||'').slice(0,40),bitrate:Number(item.bitrate)||0,format:torrent?'Torrent':String(item.format||'').slice(0,20),separateAudio:!!item.separateAudio,reason:String(item.reason||'').slice(0,180),unsupported: unsupported(url, item.mime)||!!item.unsupported};
      value.audioUrl=httpUrl(item.audioUrl)||undefined;
      value.codecs=String(item.codecs||'').slice(0,200);
      value.masterUrl=httpUrl(item.masterUrl)||undefined;
      const existing=prior.findIndex(v=>v.url===url);
      if(existing>=0){const previous=prior[existing];if(previous.format==='HLS'&&!item.format){if(value.title)previous.title=value.title;continue;}prior[existing]={...previous,...value,audioUrl:value.audioUrl||previous.audioUrl,codecs:value.codecs||previous.codecs,masterUrl:value.masterUrl||previous.masterUrl,title:value.title||previous.title,quality:value.quality||previous.quality,bitrate:value.bitrate||previous.bitrate,format:value.format||previous.format,separateAudio:value.separateAudio||previous.separateAudio,unsupported:value.unsupported||previous.unsupported,reason:value.reason||previous.reason};continue;}
      prior.push(value);
    }
    map[scope] = prior.slice(-100);
  });
}
api.webRequest.onHeadersReceived.addListener(details => {
  const mime = details.responseHeaders?.find(h => h.name.toLowerCase() === 'content-type')?.value || '';
  const captured=globalThis.youtubeMedia?.mediaUrl(details.url);
  const capturedSabr=globalThis.youtubeMedia?.sabrUrl(details.url);
  const scope=requestScope(details);
  if(capturedSabr && scope && [200,206].includes(details.statusCode)){
    const seed=youtubeSabrSeed.get(details.requestId);
    if(seed?.scope===scope&&seed.url===capturedSabr)rememberSabrCapture(scope,seed);
    youtubeSabrSeed.delete(details.requestId);
  }
  if(captured && scope && [200,206].includes(details.statusCode) && /^(video|audio)\//i.test(mime)) {
    const urls=youtubeObserved.get(scope)||[];
    if(!urls.includes(captured))urls.unshift(captured);
    youtubeObserved.set(scope,urls.slice(0,100));
    if(youtubeObserved.size>50)youtubeObserved.delete(youtubeObserved.keys().next().value);
  }
  if (details.type === 'media' || /^(video|audio)\//i.test(mime) || unsupported(details.url, mime)) {
    remember(scope, [{url: details.url, mime}]).catch(() => {});
  }
  if(/\.m3u8(?:[?#]|$)/i.test(details.url)||/mpegurl/i.test(mime))discoverHls(scope,details.url);
}, {urls: ['http://*/*', 'https://*/*']}, ['responseHeaders']);
function forgetTab(tabId){
  const scope=`tab:${tabId}`, document=documentByTab.get(tabId);
  if(document)tabByDocument.delete(document);
  documentByTab.delete(tabId);
  dropScope(scope);
  updateCache(map => { delete map[scope]; }).catch(() => {});
}
api.tabs.onRemoved.addListener(forgetTab);
api.tabs.onUpdated.addListener((tabId, change) => { if (change.status === 'loading') forgetTab(tabId); });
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
    await enqueue({url: info.linkUrl || info.srcUrl, referer: tab?.url},canonicalScope(tab?.id));
    await api.action.setBadgeText({tabId: tab.id, text: 'OK'});
  } catch (e) {
    await api.storage.local.set({lastError: e.message});
    if (tab?.id) await api.action.setBadgeText({tabId: tab.id, text: '!'});
  }
});
api.runtime.onMessage.addListener((message, sender, respond) => {
  if (sender.id !== api.runtime.id) return false;
  const task = async () => {
    if(message.action==='playerResponse' && (sender.tab || sender.documentId)) {
      const page=new URL(sender.url || sender.tab?.url || 'https://invalid.local');
      if(!['www.youtube.com','youtube.com','m.youtube.com'].includes(page.hostname))throw new Error('Invalid player source.');
      const data=message.data, scope=messageScope(sender);
      if(!scope)throw new Error('Invalid player source.');
      if(!data || !Array.isArray(data.formats) || data.formats.length>150)throw new Error('Invalid player data.');
      const clean=globalThis.youtubeMedia.sanitizePlayer(data);
      if(clean){
        const previous=youtubePlayers.get(scope);
        if(previous&&previous.videoId!==clean.videoId){clearSabrCapture(scope);youtubeObserved.delete(scope);}
        youtubePlayers.set(scope,clean);if(youtubePlayers.size>50)youtubePlayers.delete(youtubePlayers.keys().next().value);
      }
      return {ok:true};
    }
    if (message.action === 'remember') { await remember(messageScope(sender), message.items || []); return {ok: true}; }
    if (message.action === 'download') {
      const scope=messageScope(sender) || (message.tabId!==undefined?canonicalScope(message.tabId):null);
      return enqueue({...message.item, referer: sender.url || sender.tab?.url || message.item?.referer},scope);
    }
    if (message.action === 'list' && !sender.tab) {
      const scope=canonicalScope(message.tabId);
      await serial;
      const data = await api.storage.session.get(CACHE_KEY);
      return {ok: true, items: (scope && data[CACHE_KEY]?.[scope]) || []};
    }
    if (message.action === 'listForFrame' && (sender.tab || sender.documentId)) {
      const page=new URL(sender.url || sender.tab?.url || 'https://invalid.local');
      const scope=messageScope(sender);
      if(['www.youtube.com','youtube.com','m.youtube.com'].includes(page.hostname)) {
        const id=page.searchParams.get('v')||/^\/shorts\/([\w-]{11})/.exec(page.pathname)?.[1];
        if(!/^[\w-]{11}$/.test(id||''))return {ok:true,items:[]};
        if(Number.isInteger(sender.tab?.id)&&sender.tab.id>=0)await api.tabs.sendMessage(sender.tab.id,{action:'refreshPlayer'}).catch(()=>{});
        const player=youtubePlayers.get(scope);
        if(player?.videoId!==id)return {ok:true,items:[]};
        const capture=player.sabr?await sabrCapture(scope):undefined;
        const active={...player,sabrUrl:capture?.url||player.sabrUrl};
        let items=globalThis.youtubeMedia.choices(active,youtubeObserved.get(scope)||[]);
        if(!capture&&items.some(item=>item.sabrSelection)){
          items=items.filter(item=>!item.sabrSelection);
          if(!items.length)return {ok:true,items,notice:'Play this video for a few seconds so its streaming session can be captured, then reopen this menu.'};
        }
        return {ok:true,items};
      }
      await serial;
      const data = await api.storage.session.get(CACHE_KEY);
      return {ok:true, items:(scope && data[CACHE_KEY]?.[scope] || []).filter(item => item.unsupported || item.format==='HLS' || item.format==='Torrent' || /^(video|audio)\//i.test(item.mime) || /\.(m3u8|mp4|webm|mov|m4v|mp3|m4a|ogg|wav)(?:[?#]|$)/i.test(item.url))};
    }
    throw new Error('Unsupported extension request.');
  };
  task().then(respond, error => respond({ok: false, error: error.message}));
  return true;
});
