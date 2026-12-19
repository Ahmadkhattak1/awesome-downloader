(async()=>{
  const api=globalThis.browser||chrome;
  const rules=globalThis.awesomeButtonSettings;
  const $=id=>document.getElementById(id);
  const globalToggle=$('global-toggle'),siteToggle=$('site-toggle'),siteRow=$('site-row'),siteNote=$('site-note');
  const styleInputs=[...document.querySelectorAll('input[name=style]')];
  let settings=rules.normalize(undefined),site='';
  try{
    const [tab]=await api.tabs.query({active:true,currentWindow:true});
    const url=new URL(tab?.url||'');
    if(/^https?:$/.test(url.protocol))site=url.hostname;
  }catch{}
  function render(){
    globalToggle.checked=settings.enabled;
    $('global-hint').textContent=settings.enabled?'Showing on videos everywhere':'Off, except sites you turn on below';
    for(const input of styleInputs)input.checked=input.value===settings.style;
    siteRow.hidden=!site;
    if(!site)return;
    const key=rules.siteKey(site),on=rules.enabledFor(settings,site);
    siteToggle.checked=on;
    $('site-name').textContent=key;
    const exception=Object.hasOwn(settings.sites,key);
    siteNote.hidden=!exception;
    siteNote.textContent=exception?(on?`Buttons stay on for ${key} even though they are off everywhere else.`:`Buttons are hidden on ${key} only.`):'';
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
  // Show the shortcut the person actually has; they may have changed or cleared it.
  try{
    const command=(await api.commands.getAll()).find(item=>item.name==='toggle-video-buttons');
    const note=$('shortcut-note');
    if(command&&!command.shortcut)note.textContent='Tip: set a keyboard shortcut for turning buttons on or off in your browser’s extension shortcuts page.';
    else if(command?.shortcut)note.replaceChildren('Press ',...command.shortcut.split('+').flatMap((key,index)=>{const kbd=document.createElement('kbd');kbd.textContent=key;return index?['+',kbd]:[kbd];}),' to turn buttons on or off everywhere.');
  }catch{}
})();
