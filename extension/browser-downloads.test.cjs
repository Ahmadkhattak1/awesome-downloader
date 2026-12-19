const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const rules=require('./browser-downloads.js');

function harness({mode,appMode,appRunning=true,item={id:5,url:'https://files.example/setup.exe',filename:'C:\\Users\\a\\Downloads\\setup.exe',referrer:'https://files.example/',state:'in_progress',totalBytes:5242880}}={}){
  const listeners={},messageListeners=[],native=[],calls=[],windows=[];
  const event=name=>({addListener(fn){listeners[name]=fn;}});
  const store=(initial={})=>{const data=structuredClone(initial);return {data,async get(key){return structuredClone({[key]:data[key]});},async set(value){Object.assign(data,structuredClone(value));},async remove(key){delete data[key];}};};
  const local=store(mode?{browserDownloads:mode}:{}),session=store();
  let app=appMode||'ask';
  const browser={
    runtime:{id:'ext',getURL:value=>'chrome-extension://ext/'+value,onMessage:{addListener(fn){messageListeners.push(fn);}},onInstalled:event('installed'),
      async sendNativeMessage(host,payload){native.push(payload);if(!appRunning)return {ok:false,error:'Start Awesome Downloader before sending downloads.'};
        if(payload.action==='getPreferences')return {ok:true,browserDownloads:app};
        if(payload.action==='setPreferences'){app=payload.browserDownloads;return {ok:true,browserDownloads:app};}
        return {ok:true,id:'d1'};}},
    storage:{local,session,onChanged:event('storage')},
    downloads:{onCreated:event('created'),async pause(id){calls.push(['pause',id]);},async resume(id){calls.push(['resume',id]);},async cancel(id){calls.push(['cancel',id]);},async erase(query){calls.push(['erase',query.id]);},async search(query){return query.id===item.id?[item]:[];}},
    windows:{onRemoved:event('windowRemoved'),async create(options){windows.push(options);return {id:90+windows.length};},async remove(id){calls.push(['closeWindow',id]);listeners.windowRemoved?.(id);}},
    commands:{onCommand:event('command')},
    webRequest:{onHeadersReceived:event('h'),onBeforeRequest:event('b'),onBeforeSendHeaders:event('s')},tabs:{onRemoved:event('r'),onUpdated:event('u')},contextMenus:{onClicked:event('c'),async removeAll(){},create(){}},action:{async setBadgeText(){},async setBadgeBackgroundColor(){}}};
  vm.runInNewContext(fs.readFileSync(path.join(__dirname,'background.js'),'utf8'),{browser,URL,URLSearchParams,Uint8Array,setTimeout,btoa:()=>'',youtubeMedia:require('./youtube-media.js'),awesomeButtonSettings:require('./button-settings.js'),awesomeBrowserDownloads:rules});
  const send=(message,sender={id:'ext',url:'chrome-extension://ext/ask.html?id=5'})=>new Promise(resolve=>{let handled=false;for(const fn of messageListeners){if(fn(message,sender,resolve)===true)handled=true;}if(!handled)resolve(undefined);});
  return {listeners,native,calls,windows,local,session,item,send,created:()=>listeners.created(item),get app(){return app;}};
}
const settle=()=>new Promise(resolve=>setTimeout(resolve,10));

test('a new browser download is paused and the person is asked by default',async()=>{
  const h=harness();
  await h.created();await settle();
  assert.deepEqual(h.calls,[['pause',5]]);
  assert.equal(h.windows.length,1);assert.match(h.windows[0].url,/ask\.html\?id=5$/);assert.equal(h.windows[0].type,'popup');
});

test('choosing Awesome Downloader goes straight to the download, not the review prompt',async()=>{
  const h=harness();
  await h.created();await settle();
  const result=await h.send({action:'browserDownloadChoice',id:5,choice:'app',remember:false});
  assert.equal(result.ok,true);
  const download=h.native.find(message=>message.action==='download');
  assert.equal(download.url,'https://files.example/setup.exe');assert.equal(download.filename,'setup.exe');assert.equal(download.startNow,true);
  assert.deepEqual(h.calls.filter(([name])=>['cancel','erase','resume'].includes(name)),[['cancel',5],['erase',5]]);
  assert.equal(h.app,'ask');
});

test('choosing the browser resumes it, and "Don\'t ask again" is saved in the app',async()=>{
  const h=harness();
  await h.created();await settle();
  await h.send({action:'browserDownloadChoice',id:5,choice:'browser',remember:true});
  assert.ok(h.calls.some(([name,id])=>name==='resume'&&id===5));
  assert.equal(h.app,'browser');assert.equal(h.local.data.browserDownloads,'browser');
  // Next time the browser keeps it without pausing or asking.
  h.calls.length=0;await h.created();await settle();
  assert.deepEqual(h.calls,[]);assert.equal(h.windows.length,1);
});

test('closing the question without choosing keeps the download in the browser',async()=>{
  const h=harness();
  await h.created();await settle();
  await h.listeners.windowRemoved(91);await settle();
  assert.deepEqual(h.calls,[['pause',5],['resume',5]]);
});

test('the app setting wins, and "always use Awesome Downloader" skips the question',async()=>{
  const h=harness({mode:'browser',appMode:'app'});
  await h.created();await settle();
  assert.equal(h.windows.length,0);
  assert.equal(h.native.find(message=>message.action==='download').startNow,true);
  assert.equal(h.local.data.browserDownloads,'app');
});

test('a choice made while the app is closed is kept and used',async()=>{
  const h=harness({mode:'browser',appRunning:false});
  await h.created();await settle();
  assert.deepEqual(h.calls,[]);
  assert.equal(h.local.data.browserDownloads,'browser');
});

test('a failed handoff leaves the download running in the browser',async()=>{
  const h=harness({appMode:'app'});
  h.native.push=function(payload){Array.prototype.push.call(this,payload);if(payload.action==='download')throw new Error('Desktop offline');};
  await h.created();await settle();
  assert.ok(h.calls.some(([name])=>name==='resume'));assert.ok(!h.calls.some(([name])=>name==='cancel'));
});

test('web pages cannot answer the question for the person',async()=>{
  const h=harness();
  await h.created();await settle();
  const result=await h.send({action:'browserDownloadChoice',id:5,choice:'app'},{id:'ext',url:'https://evil.example/',tab:{id:1}});
  assert.notEqual(result?.ok,true);
  assert.ok(!h.native.some(message=>message.action==='download'));
});

test('only running web downloads are offered',()=>{
  assert.equal(rules.shouldOffer({url:'https://a.example/f.zip',state:'in_progress'}),true);
  assert.equal(rules.shouldOffer({url:'blob:https://a.example/1',state:'in_progress'}),false);
  assert.equal(rules.shouldOffer({url:'https://a.example/f.zip',state:'complete'}),false);
  assert.equal(rules.shouldOffer({url:'https://a.example/f.zip',state:'in_progress',byExtensionId:'other'}),false);
  assert.equal(rules.sizeLabel(5242880),'5.0 MB');assert.equal(rules.fileLabel({filename:'/tmp/f5c562b1-370e-43f8-bb31-2648d5d6b778',url:'https://a.example/app.exe'}),'app.exe');assert.equal(rules.fileLabel({url:'https://a.example/dir/My%20File.zip'}),'My File.zip');
});
