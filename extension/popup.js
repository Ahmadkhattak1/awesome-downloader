(async()=>{
  const api=globalThis.browser||chrome;
  const rules=globalThis.awesomeButtonSettings;
  const $=id=>document.getElementById(id);
  const globalToggle=$('global-toggle'),siteToggle=$('site-toggle'),siteRow=$('site-row');
  const styleInputs=[...document.querySelectorAll('input[name=style]')];
  let settings=rules.normalize(undefined),site='';
  try{
    const [tab]=await api.tabs.query({active:true,currentWindow:true});
    const url=new URL(tab?.url||'');
    if(/^https?:$/.test(url.protocol))site=url.hostname;
  }catch{}
  function render(){
    globalToggle.checked=settings.enabled;
    for(const input of styleInputs)input.checked=input.value===settings.style;
    siteRow.hidden=!site;
    const on=site?rules.enabledFor(settings,site):settings.enabled;
    document.body.classList.toggle('off',!on);
    if(!site)return;
    const key=rules.siteKey(site);
    siteToggle.checked=on;
    siteToggle.setAttribute('aria-label',`Show download buttons on ${key}`);
    $('site-name').textContent=key;
    siteRow.title=Object.hasOwn(settings.sites,key)?(on?'On here, even though the main switch is off':'Off on this site only'):'';
  }
  async function save(next){
    settings=rules.normalize(next);render();
    await api.storage.local.set({[rules.KEY]:settings});
  }
  try{settings=rules.normalize((await api.storage.local.get(rules.KEY))[rules.KEY]);}catch{}
  render();
  globalToggle.addEventListener('change',()=>save(rules.withEnabled(settings,globalToggle.checked)));
  siteToggle.addEventListener('change',()=>save(rules.withSite(settings,site,siteToggle.checked)));
  for(const input of styleInputs)input.addEventListener('change',()=>{if(input.checked)save(rules.withStyle(settings,input.value));});
  // Show the shortcut the person actually has; hide it if they cleared it.
  try{
    const command=(await api.commands.getAll()).find(item=>item.name==='toggle-video-buttons');
    const note=$('shortcut-note');
    note.title='Turn download buttons on or off';
    if(command&&!command.shortcut)note.hidden=true;
    else if(command?.shortcut)note.replaceChildren(...command.shortcut.split('+').flatMap((key,index)=>{const kbd=document.createElement('kbd');kbd.textContent=key;return index?['+',kbd]:[kbd];}));
  }catch{}
})();
