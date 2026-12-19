/* Ordinary browser downloads: ask, keep them in the browser, or hand them to the app. */
(root=>{
  const KEY='browserDownloads';
  const SYNC_KEY='browserDownloadsUnsynced';
  const ASK_KEY='browserDownloadAsks';
  const MODES=['ask','browser','app'];
  const normalizeMode=value=>MODES.includes(value)?value:'ask';
  // Only real web downloads that are still running are worth asking about.
  function shouldOffer(item){
    if(!item||item.state==='complete'||item.state==='interrupted'||item.byExtensionId)return false;
    try{return /^https?:$/.test(new URL(item.finalUrl||item.url).protocol);}catch{return false;}
  }
  // Before the browser settles a name, some builds report a temporary GUID; that is no filename.
  function basename(value){const name=String(value||'').split(/[\\/]/).pop()||'';return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}(?:\.crdownload|\.tmp)?$/i.test(name)?'':name;}
  function fileLabel(item){
    const name=basename(item?.filename);
    if(name)return name;
    try{const url=new URL(item.finalUrl||item.url);return decodeURIComponent(url.pathname.split('/').pop()||'')||url.hostname;}catch{return 'this file';}
  }
  function sizeLabel(bytes){
    const n=Number(bytes);if(!Number.isFinite(n)||n<=0)return '';
    const units=['bytes','KB','MB','GB','TB'];let value=n,unit=0;
    while(value>=1024&&unit<units.length-1){value/=1024;unit++;}
    return `${unit?value.toFixed(value<10?1:0):value} ${units[unit]}`;
  }
  // What the desktop app needs to take over the transfer, straight to its progress window.
  function handoff(item){
    const url=item.finalUrl||item.url,filename=basename(item.filename);
    return {url,referer:item.referrer||undefined,filename:filename||undefined,startNow:true};
  }
  const api={KEY,SYNC_KEY,ASK_KEY,MODES,normalizeMode,shouldOffer,fileLabel,sizeLabel,handoff};
  root.awesomeBrowserDownloads=api;
  if(typeof module!=='undefined')module.exports=api;
})(globalThis);
