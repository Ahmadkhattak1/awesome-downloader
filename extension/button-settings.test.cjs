const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const rules=require('./button-settings.js');

test('buttons default to on with the classic style',()=>{
  assert.deepEqual(rules.normalize(undefined),{enabled:true,style:'classic',sites:{}});
  assert.deepEqual(rules.normalize({enabled:'no',style:'huge',sites:{'':true,'a.com':'yes'}}),{enabled:true,style:'classic',sites:{}});
  assert.equal(rules.enabledFor(undefined,'example.com'),true);
});

test('turning buttons off everywhere still allows chosen sites',()=>{
  let settings=rules.withEnabled(undefined,false);
  assert.equal(rules.enabledFor(settings,'news.example'),false);
  settings=rules.withSite(settings,'www.YouTube.com',true);
  assert.equal(rules.enabledFor(settings,'youtube.com'),true);
  assert.equal(rules.enabledFor(settings,'m.youtube.com'),true);
  assert.equal(rules.enabledFor(settings,'news.example'),false);
  // The allow-list survives flipping the global switch back and forth.
  settings=rules.withEnabled(rules.withEnabled(settings,true),false);
  assert.equal(rules.enabledFor(settings,'youtube.com'),true);
});

test('a site can be hidden while buttons stay on elsewhere, and matching the global choice clears the exception',()=>{
  let settings=rules.withSite(undefined,'busy.example',false);
  assert.equal(rules.enabledFor(settings,'busy.example'),false);
  assert.equal(rules.enabledFor(settings,'other.example'),true);
  settings=rules.withSite(settings,'busy.example',true);
  assert.deepEqual(settings.sites,{});
});

test('style choice accepts only known styles',()=>{
  assert.equal(rules.withStyle(undefined,'minimal').style,'minimal');
  assert.equal(rules.withStyle({style:'minimal'},'neon').style,'classic');
});

test('embedded players use the page the person is on',()=>{
  const blocked={get location(){throw new Error('cross-origin');}};
  assert.equal(rules.topHostname({top:blocked,location:{hostname:'player.example',ancestorOrigins:['https://blog.example']}}),'blog.example');
  const frame={location:{hostname:'player.example'},document:{referrer:'https://site.example/post'}};frame.top=blocked;
  assert.equal(rules.topHostname(frame),'site.example');
  const page={location:{hostname:'www.example.com'}};page.top=page;
  assert.equal(rules.topHostname(page),'www.example.com');
});

test('the shortcut flips buttons everywhere and the badge shows OFF',async()=>{
  const listeners={},badges=[],data={};
  const event=name=>({addListener(fn){listeners[name]=fn;}});
  const storage={async get(key){return structuredClone({[key]:data[key]});},async set(value){Object.assign(data,structuredClone(value));for(const [key,newValue] of Object.entries(value))listeners.storage?.({[key]:{newValue}},'local');},async remove(){}};
  const browser={runtime:{id:'x',onMessage:event('message'),onInstalled:event('installed'),async sendNativeMessage(){return {ok:true};}},storage:{session:storage,local:storage,onChanged:event('storage')},commands:{onCommand:event('command')},webRequest:{onHeadersReceived:event('h'),onBeforeRequest:event('b'),onBeforeSendHeaders:event('s')},tabs:{onRemoved:event('r'),onUpdated:event('u')},contextMenus:{onClicked:event('c'),async removeAll(){},create(){}},action:{async setBadgeText(value){badges.push(value.text);},async setBadgeBackgroundColor(){}}};
  vm.runInNewContext(fs.readFileSync(path.join(__dirname,'background.js'),'utf8'),{browser,URL,URLSearchParams,Uint8Array,btoa:()=>'',youtubeMedia:require('./youtube-media.js'),awesomeButtonSettings:rules});
  const settle=()=>new Promise(resolve=>setTimeout(resolve,5));
  await settle();assert.equal(badges.at(-1),'');
  listeners.command('toggle-video-buttons');await settle();
  assert.equal(data.videoButtons.enabled,false);assert.equal(badges.at(-1),'OFF');
  listeners.command('toggle-video-buttons');await settle();
  assert.equal(data.videoButtons.enabled,true);assert.equal(badges.at(-1),'');
});
