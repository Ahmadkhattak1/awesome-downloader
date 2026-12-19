const test=require('node:test');
const assert=require('node:assert/strict');
const vm=require('node:vm');
const fs=require('node:fs');
const path=require('node:path');

function harness({settings,hostname='www.youtube.com'}={}){
  const file='content.js',mode='success';
  const stored={videoButtons:settings},changeListeners=new Set();
  const storage={local:{async get(key){return structuredClone({[key]:stored[key]});},async set(value){Object.assign(stored,structuredClone(value));for(const [key,newValue] of Object.entries(value))for(const fn of changeListeners)fn({[key]:{newValue}},'local');}},onChanged:{addListener(fn){changeListeners.add(fn);},removeListener(fn){changeListeners.delete(fn);}}};
  const events=new Map(),observers=[],intersections=[],hosts=[],callbacks=new Set(),messages=[];
  let calls=0,id='test-extension',removed=0,document;
  const runtime={get id(){return id;},sendMessage(message){calls++;messages.push(message);if(mode==='throw')throw new Error('Extension context invalidated.');if(mode==='reject')return Promise.reject(new Error('Extension context invalidated.'));if(message.action==='listForFrame')return Promise.resolve({ok:true,items:[{url:'https://example.test/video.mp4',quality:'720p',format:'MP4',audioState:'Audio'},{url:'https://example.test/video-low.mp4',quality:'480p',format:'MP4',audioState:'Audio'},{url:'https://example.test/video-private.mp4',quality:'Private',format:'MP4',audioState:'Audio',unsupported:true,reason:'Expired https://cdn.example.test/video?signature=secret'}]});return Promise.resolve({ok:true});},onMessage:{addListener(fn){callbacks.add(fn);},removeListener(fn){callbacks.delete(fn);}}};
  const addEventListener=(name,fn,options={})=>{events.set(name,fn);options.signal?.addEventListener('abort',()=>events.delete(name));};
  class Observer{constructor(fn){this.fn=fn;observers.push(this);}observe(){}unobserve(){}disconnect(){this.disconnected=true;}}
  class Intersection extends Observer{constructor(fn){super(fn);intersections.push(this);}emit(target,intersectionRect,isIntersecting=true){this.fn([{target,intersectionRect,isIntersecting}]);}}
  class Element{
    constructor(tag){this.tagName=tag.toUpperCase();this.style={};this.children=[];this.listeners={};this.attributes={};this.disabled=false;}
    addEventListener(name,fn){this.listeners[name]=fn;}
    setAttribute(name,value){this.attributes[name]=String(value);}
    getAttribute(name){return this.attributes[name];}
    append(...nodes){for(const node of nodes){node.parentNode=this;this.children.push(node);if(node.className==='chooser')this.chooser=node;}}
    remove(){if(this.parentNode?.children)this.parentNode.children=this.parentNode.children.filter(node=>node!==this);if(this.parentNode?.chooser===this)delete this.parentNode.chooser;if(this.isHost)removed++;this.parentNode=null;}
    focus(){document.activeElement=this;}
    trigger(name,event={}){return this.listeners[name]?.({preventDefault(){},stopPropagation(){},...event});}
    getBoundingClientRect(){const top=Number.parseFloat(this.style.top)||0,left=Number.parseFloat(this.style.left)||0;return {top,left,right:left+180,bottom:top+27,width:180,height:27};}
    querySelector(selector){if(selector==='.row:not(:disabled)')return this.children.find(node=>node.className==='row'&&!node.disabled)||null;return null;}
    querySelectorAll(selector){return selector==='.row:not(:disabled)'?this.children.filter(node=>node.className==='row'&&!node.disabled):[];}
    attachShadow(){this.isHost=true;const shadow=new Element('shadow');shadow.download=new Element('button');shadow.dismiss=new Element('button');shadow.querySelector=selector=>selector==='.download'?shadow.download:selector==='.dismiss'?shadow.dismiss:selector==='.chooser'?shadow.chooser||null:null;this.shadow=shadow;return shadow;}
  }
  const video={currentSrc:'https://example.test/video.mp4',src:'',querySelectorAll(){return[];},addEventListener, isConnected:true,getBoundingClientRect(){return {top:50,bottom:400,left:0,right:600,width:600,height:350};}};
  document={title:'Video',activeElement:null,documentElement:{appendChild(host){host.parentNode=this;}},querySelectorAll(selector){return selector==='video'?[video]:[];},addEventListener,
    createElement(tag){const element=new Element(tag);if(tag==='div'&&!hosts.length)hosts.push(element);return element;}};
  const location={href:`https://${hostname}/watch?v=wLdZWyLOJCI`,origin:`https://${hostname}`,hostname};
  const context={awesomeButtonSettings:require('./button-settings.js'),chrome:{runtime,storage},document,location,window:{},get top(){return context;},URL,AbortController,ResizeObserver:Observer,IntersectionObserver:Intersection,MutationObserver:Observer,addEventListener,removeEventListener(name){events.delete(name);},requestAnimationFrame(){return 1;},cancelAnimationFrame(){},setTimeout,clearTimeout,dispatchEvent(){},Event,innerHeight:800,innerWidth:1200,mediaChoices:items=>items,awesomeMenuResult:(response,handlers)=>response?.ok===false?handlers.rejected(response.error):handlers.accepted()};
  vm.runInNewContext(fs.readFileSync(path.join(__dirname,file),'utf8'),context);
  return {storage,changeListeners,context,events,observers,intersections,callbacks,hosts,video,messages,get calls(){return calls;},get removed(){return removed;},invalidate(){id=undefined;}};
}
const settle=()=>new Promise(resolve=>setTimeout(resolve,5));

test('buttons stay hidden until saved settings load, then follow the global switch',async()=>{
  const h=harness({settings:{enabled:false}}),host=h.hosts[0];
  assert.equal(host.style.display,'none');
  await settle();h.events.get('resize')();
  assert.equal(host.style.display,'none');
  await h.storage.local.set({videoButtons:{enabled:true}});
  assert.equal(host.style.display,'block');
});

test('a site turned on stays visible while buttons are off everywhere else',async()=>{
  const h=harness({settings:{enabled:false,sites:{'youtube.com':true}}}),host=h.hosts[0];
  await settle();h.events.get('resize')();
  assert.equal(host.style.display,'block');
  const other=harness({settings:{enabled:false,sites:{'youtube.com':true}},hostname:'video.example'});
  await settle();other.events.get('resize')();
  assert.equal(other.hosts[0].style.display,'none');
});

test('turning buttons off closes an open format menu',async()=>{
  const h=harness({settings:{enabled:true}}),host=h.hosts[0];
  await settle();
  await host.shadow.download.trigger('click');
  assert.ok(host.shadow.chooser);
  await h.storage.local.set({videoButtons:{enabled:false}});
  assert.equal(host.shadow.chooser,undefined);assert.equal(host.style.display,'none');
});

test('minimal style swaps the label for an icon and sits inside the player corner',async()=>{
  const h=harness({settings:{style:'minimal'}}),host=h.hosts[0],button=host.shadow.download;
  await settle();h.events.get('resize')();
  assert.equal(button.getAttribute('aria-label'),'Download this video');
  assert.equal(host.style.top,'58px');
  await h.storage.local.set({videoButtons:{style:'classic'}});
  assert.equal(button.textContent,'↓ Download this video ▾');
  assert.equal(host.style.top,'19px');
});

test('retiring the content script stops listening for settings changes',async()=>{
  const h=harness({settings:{enabled:true}});
  await settle();assert.equal(h.changeListeners.size,1);
  h.invalidate();h.events.get('resize')();
  assert.equal(h.changeListeners.size,0);
});
