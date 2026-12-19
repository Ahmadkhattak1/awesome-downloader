const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
function load(){
  const win=new EventTarget();
  const context={addEventListener:win.addEventListener.bind(win),EventTarget};
  context.globalThis=context;
  vm.runInNewContext(fs.readFileSync(path.join(__dirname,'click-guard.js'),'utf8'),context);
  return {win,guard:context.awesomeClickGuard};
}
const click=(x,y)=>{const e=new Event('click',{cancelable:true});Object.defineProperties(e,{isTrusted:{value:true},clientX:{value:x},clientY:{value:y}});return e;};

test('a click on our control is handled before page capture listeners can cancel it',()=>{
  const {win,guard}=load();
  let pageSaw=0,claimed=null;
  win.addEventListener('click',()=>pageSaw++,{capture:true}); // page listener registered later
  guard.register({isConnected:true},(event,at)=>{claimed=at;return at.x<100;});
  const ours=click(50,10);win.dispatchEvent(ours);
  assert.equal(claimed.x,50);assert.equal(claimed.y,10);assert.equal(pageSaw,0);assert.equal(ours.defaultPrevented,true);
  const theirs=click(500,10);win.dispatchEvent(theirs);
  assert.equal(pageSaw,1);assert.equal(theirs.defaultPrevented,false);
});

test('synthetic events and removed controls are left to the page',()=>{
  const {win,guard}=load();
  let pageSaw=0,claims=0;
  win.addEventListener('click',()=>pageSaw++,{capture:true});
  const host={isConnected:true};
  guard.register(host,()=>{claims++;return true;});
  win.dispatchEvent(new Event('click'));            // not trusted
  host.isConnected=false;win.dispatchEvent(click(1,1)); // host gone
  assert.equal(claims,0);assert.equal(pageSaw,2);
});
