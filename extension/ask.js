(async()=>{
  const api=globalThis.browser||chrome;
  const rules=globalThis.awesomeBrowserDownloads;
  const $=id=>document.getElementById(id);
  const id=Number(new URLSearchParams(location.search).get('id'));
  const buttons=[$('use-app'),$('use-browser')];
  try{
    const [item]=await api.downloads.search({id});
    if(item){
      $('file').textContent=rules.fileLabel(item);
      $('file').title=rules.fileLabel(item);
      let host='';try{host=new URL(item.finalUrl||item.url).hostname;}catch{}
      $('detail').textContent=[rules.sizeLabel(item.totalBytes||item.fileSize),host].filter(Boolean).join(' · ');
    }else $('file').textContent='This download is no longer available.';
  }catch{$('file').textContent='A website started a download.';}
  // The browser often settles the real filename a moment after the download starts.
  api.downloads.onChanged?.addListener(delta=>{
    if(delta.id!==id||!delta.filename?.current)return;
    const label=rules.fileLabel({filename:delta.filename.current});
    if(label){$('file').textContent=label;$('file').title=label;}
  });
  $('remember').addEventListener('change',()=>{$('hint').textContent=$('remember').checked?'Saved for every download. Change it anytime in Awesome Downloader → Options.':'You can change this later in Awesome Downloader → Options.';});
  async function choose(choice){
    buttons.forEach(button=>button.disabled=true);$('error').hidden=true;
    try{
      const result=await api.runtime.sendMessage({action:'browserDownloadChoice',id,choice,remember:$('remember').checked});
      if(!result?.ok)throw new Error(result?.error||'Could not apply your choice.');
      window.close();
    }catch(error){$('error').textContent=error.message;$('error').hidden=false;buttons.forEach(button=>button.disabled=false);}
  }
  $('use-app').addEventListener('click',()=>choose('app'));
  $('use-browser').addEventListener('click',()=>choose('browser'));
  document.addEventListener('keydown',event=>{if(event.key==='Escape')choose('browser');});
  $('use-app').focus();
})();
