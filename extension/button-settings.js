/* Shared rules for the on-page video download button: whether it shows, and how it looks. */
(root=>{
  const KEY='videoButtons';
  const STYLES=['classic','minimal'];
  const DEFAULTS=Object.freeze({enabled:true,style:'classic',sites:Object.freeze({})});
  // "www.example.com" and "example.com" are the same site to a person.
  function siteKey(hostname){
    const host=String(hostname||'').trim().toLowerCase().replace(/\.$/,'');
    return host.replace(/^(www|m)\./,'');
  }
  function normalize(raw){
    const value=raw&&typeof raw==='object'?raw:{};
    const sites={};
    if(value.sites&&typeof value.sites==='object'){
      for(const [site,on] of Object.entries(value.sites).slice(0,500)){
        const key=siteKey(site);
        if(key&&typeof on==='boolean')sites[key]=on;
      }
    }
    return {
      enabled:typeof value.enabled==='boolean'?value.enabled:DEFAULTS.enabled,
      style:STYLES.includes(value.style)?value.style:DEFAULTS.style,
      sites,
    };
  }
  // A site choice wins over the global switch, so people can turn buttons off
  // everywhere and back on for the few sites they actually download from.
  function enabledFor(settings,hostname){
    const value=normalize(settings),key=siteKey(hostname);
    return key&&Object.hasOwn(value.sites,key)?value.sites[key]:value.enabled;
  }
  function withSite(settings,hostname,on){
    const value=normalize(settings),key=siteKey(hostname);
    if(!key)return value;
    const sites={...value.sites};
    if(on===value.enabled)delete sites[key];else sites[key]=!!on;
    return {...value,sites};
  }
  // Site choices survive the global switch: someone who turns buttons off
  // everywhere keeps the sites they explicitly turned back on.
  function withEnabled(settings,on){
    return {...normalize(settings),enabled:!!on};
  }
  function withStyle(settings,style){
    return {...normalize(settings),style:STYLES.includes(style)?style:DEFAULTS.style};
  }
  // The page a person sees, even from inside an embedded player frame.
  function topHostname(win){
    try{const host=win.top.location.hostname;if(host)return host;}catch{}
    try{const origins=win.location.ancestorOrigins;if(origins?.length)return new URL(origins[origins.length-1]).hostname;}catch{}
    try{if(win.document?.referrer&&win.top!==win)return new URL(win.document.referrer).hostname;}catch{}
    return win.location?.hostname||'';
  }
  const api={KEY,STYLES,DEFAULTS,siteKey,normalize,enabledFor,withSite,withEnabled,withStyle,topHostname};
  root.awesomeButtonSettings=api;
  if(typeof module!=='undefined')module.exports=api;
})(globalThis);
