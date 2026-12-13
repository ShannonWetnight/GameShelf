// Requires the disposable local three-game fixture in docs/ui-library-flow-review.md. Edits app data.
const assert=require('node:assert/strict'),{spawn}=require('node:child_process'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
(async()=>{
 const origin=process.argv[2],chrome=process.env.CHROME_BIN||(process.platform==='win32'?'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe':'google-chrome');
 const profile=fs.mkdtempSync(path.join(os.tmpdir(),'gs-library-flows-'));
 const browser=spawn(chrome,['--headless','--no-sandbox','--disable-gpu','--disable-dev-shm-usage','--remote-debugging-pipe','--user-data-dir='+profile,'about:blank'],{windowsHide:true,stdio:['ignore','ignore','pipe','pipe','pipe']});
 const pending=new Map();let id=0,buffer='',session;const pause=ms=>new Promise(resolve=>setTimeout(resolve,ms));
 browser.stdio[4].on('data',data=>{buffer+=data;let end;while((end=buffer.indexOf('\0'))>=0){const raw=buffer.slice(0,end);buffer=buffer.slice(end+1);if(!raw)continue;const value=JSON.parse(raw),request=pending.get(value.id);if(request){pending.delete(value.id);value.error?request.reject(new Error(JSON.stringify(value.error))):request.resolve(value.result);}}});
 const command=(method,params={},sessionId=session)=>new Promise((resolve,reject)=>{const current=++id;pending.set(current,{resolve,reject});browser.stdio[3].write(JSON.stringify({id:current,method,params,sessionId})+'\0');});
 const evaluate=async expression=>{const result=await command('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true});if(result.exceptionDetails)throw new Error(JSON.stringify(result.exceptionDetails));return result.result.value;};
 async function waitFor(expression){for(let i=0;i<160;i++){if(await evaluate(expression))return;await pause(50);}throw new Error('Timed out waiting for '+expression);}
 const deadline=setTimeout(()=>{browser.kill();process.stderr.write('Library UI integration timed out');process.exitCode=1;},120000);deadline.unref();
 try{
  const {targetId}=await command('Target.createTarget',{url:'about:blank'},undefined);session=(await command('Target.attachToTarget',{targetId,flatten:true},undefined)).sessionId;

  assert.ok(origin&&new URL(origin).hostname.match(/^(127\.0\.0\.1|localhost)$/),'Use the disposable local fixture described in docs/ui-library-flow-review.md');
  const catalog=await (await fetch(new URL('/api/games',origin))).json();
  assert.equal(catalog.length,3,'Expected the three-game disposable fixture');
  assert.ok(catalog.some(g=>g.id==='aurora-circuit')&&catalog.some(g=>g.id==='no-artwork-empty-library-entry'),'Wrong fixture; refusing to edit');
  await command('Page.setDownloadBehavior',{behavior:'allow',downloadPath:profile});
  await command('Page.addScriptToEvaluateOnNewDocument',{source:"localStorage.setItem('gameshelf:dynamic-scale','false');localStorage.setItem('gameshelf:ui-scale','1');localStorage.setItem('gameshelf:animation-speed','0');"});
  await command('Emulation.setDeviceMetricsOverride',{width:1280,height:900,deviceScaleFactor:1,mobile:false});
  await command('Page.navigate',{url:origin});
  await waitFor("document.querySelectorAll('.gs-card[data-id]').length===3&&!document.body.classList.contains('gs-booting')");
  await evaluate("document.querySelectorAll('dialog[open]').forEach(d=>d.close())");await pause(400);
  const click=async selector=>{
   if(selector.includes('.gs-card-')){await evaluate(`document.querySelector(${JSON.stringify(selector)}).focus()`);await key('Enter','Enter',13);return;}
   await evaluate(`document.querySelector(${JSON.stringify(selector)}).scrollIntoView({block:'center'})`);
   const box=await evaluate(`(()=>{const r=document.querySelector(${JSON.stringify(selector)}).getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2}})()`);
   await command('Input.dispatchMouseEvent',{type:'mouseMoved',...box});await pause(80);
   await command('Input.dispatchMouseEvent',{type:'mousePressed',...box,button:'left',clickCount:1});
   await command('Input.dispatchMouseEvent',{type:'mouseReleased',...box,button:'left',clickCount:1});await pause(400);
  };
  const key=async(key,code=key,vk=key==='Escape'?27:9,modifiers=0)=>{for(const type of ['keyDown','keyUp'])await command('Input.dispatchKeyEvent',{type,key,code,windowsVirtualKeyCode:vk,modifiers,...(key==='Enter'&&type==='keyDown'?{text:'\r',unmodifiedText:'\r'}:{})});await pause(400);};
  const shot=async name=>{if(!process.env.GAMESHELF_UI_SCREENSHOTS)return;const {data}=await command('Page.captureScreenshot',{format:'png'});fs.mkdirSync(process.env.GAMESHELF_UI_SCREENSHOTS,{recursive:true});fs.writeFileSync(path.join(process.env.GAMESHELF_UI_SCREENSHOTS,name+'.png'),Buffer.from(data,'base64'));};
  const close=async selector=>{await click(selector);await waitFor("!document.querySelectorAll('dialog[data-closing]').length");};
  const palettes=['classic','light','dark','retro','neon','cartridge','cosmos','ion','rose','midnight','lattice','rain','storm','autumn','spring','summer','winter'];
  async function matrix(dialogID,surface){
   assert.equal(await evaluate(`document.getElementById('${dialogID}').open`),true,surface+' must be open');
   for(const width of [320,390,768,1280]){
    await command('Emulation.setDeviceMetricsOverride',{width,height:width<700?844:900,deviceScaleFactor:1,mobile:false});await pause(80);
    for(const theme of palettes){
     await evaluate(`document.documentElement.dataset.theme=${JSON.stringify(theme)}`);
     const bounds=await evaluate(`(()=>{const d=document.getElementById('${dialogID}'),r=d.getBoundingClientRect();return {overflow:d.scrollWidth>d.clientWidth+1,left:r.left,right:r.right,bottom:r.bottom,top:r.top}})()`);
     assert.equal(bounds.overflow,false,JSON.stringify({surface,width,theme,...bounds}));assert.ok(bounds.left>=-1&&bounds.right<=width+1,JSON.stringify({surface,width,theme,...bounds}));
     if([390,1280].includes(width)&&['classic','light','neon'].includes(theme))await shot(`${surface}-${width}-${theme}`);
    }
   }
   await evaluate("document.documentElement.dataset.theme='classic'");
  }
  await click('[data-id=aurora-circuit] .gs-card-info');await matrix('game-details-dialog','details');
  await key('Tab');assert.equal(await evaluate("document.activeElement.closest('dialog')?.id"),'game-details-dialog');
  await key('Escape');await waitFor("!document.querySelector('#game-details-dialog').open");assert.equal(await evaluate("document.activeElement.matches('[data-id=aurora-circuit] .gs-card-info')"),true);
  await click('[data-id=aurora-circuit] .gs-card-cart');await click('[data-id=aurora-circuit] .gs-card-info');
  assert.equal(await evaluate("document.querySelector('#game-details-cart').getAttribute('aria-label')"),'Remove from Playlist');
  await click('#game-details-download-summary');await waitFor("document.querySelectorAll('#game-files-list li').length===4");await matrix('game-files-dialog','files');
  await click('#game-files-list a[download="setup.txt"]');
  await waitFor("true");for(let i=0;i<60&&!fs.existsSync(path.join(profile,'setup.txt'));i++)await pause(100);
  assert.match(fs.readFileSync(path.join(profile,'setup.txt'),'utf8'),/Disposable GameShelf installer fixture/);
  await key('Escape');await waitFor("!document.querySelector('#game-files-dialog').open");assert.equal(await evaluate("document.activeElement.id"),'game-details-download-summary');
  await click('#edit-game-cover');await waitFor("!document.querySelector('#cover-editor-save').disabled");await matrix('cover-editor-dialog','editor');
  await click('#cover-source-trigger');await waitFor("!document.querySelector('#cover-source-menu').hidden");
  await evaluate("document.querySelector('#cover-editor-upload').focus()");
  assert.equal(await evaluate("document.activeElement.id"),'cover-editor-upload');
  assert.equal(await evaluate("getComputedStyle(document.querySelector('.gs-cover-preview-upload')).outlineStyle"),'solid');await shot('editor-upload-focus');
  await click('#cover-editor-folder');await waitFor("document.querySelectorAll('#cover-folder-list input').length===2");
  await click('#cover-folder-list input[value="alternate.png"]');await click('#cover-folder-save');await waitFor("!document.querySelector('#cover-folder-dialog').open");
  await click('#cover-mirror');await click('#cover-rotate-left');
  await close('#cover-editor-cancel');assert.equal(await evaluate("document.querySelector('#game-details-cover').textContent"),'Available');
  await click('#edit-game-cover');await waitFor("!document.querySelector('#cover-editor-save').disabled");
  // Exercise the real upload handler with bytes read from the real read-only game folder.
  await evaluate(`(async()=>{const blob=await(await fetch('/api/cover-source/aurora-circuit?path=alternate.png')).blob();const transfer=new DataTransfer();transfer.items.add(new File([blob],'upload.png',{type:'image/png'}));const input=document.querySelector('#cover-editor-file');input.files=transfer.files;input.dispatchEvent(new Event('change',{bubbles:true}));})()`);
  await pause(300);await click('#cover-mirror');await click('#cover-rotate-left');await click('#cover-editor-save');
  await waitFor("!document.querySelector('#cover-editor-dialog').open");await pause(200);
  assert.equal(await evaluate("document.querySelector('#game-details-cover').textContent"),'Uploaded');
  assert.equal((await(await fetch(new URL('/api/games',origin))).json()).find(g=>g.id==='aurora-circuit').coverSource,'uploaded');
  await close('#game-details-close');assert.equal(await evaluate("document.activeElement.matches('[data-id=aurora-circuit] .gs-card-info')"),true);await click('[data-id=no-artwork-empty-library-entry] .gs-card-info');await click('#game-details-download-summary');
  await waitFor("document.querySelector('#game-files-status').textContent==='No files found.'");await close('#game-files-close');await close('#game-details-close');
  const longID=catalog.find(g=>g.id.startsWith('the-extremely')).id;await click(`[data-id="${longID}"] .gs-card-cart`);await click('#open-cart');await matrix('cart-dialog','playlist');
  await click('#cart-items button');await click('#playlist-confirm-cancel');assert.equal(await evaluate("document.querySelectorAll('#cart-items li').length"),2);
  await click('#cart-items button');await click('#playlist-confirm-accept');assert.equal(await evaluate("document.querySelectorAll('#cart-items li').length"),1);
  await click('#cart-clear');await click('#playlist-confirm-accept');assert.equal(await evaluate("document.querySelector('#cart-checkout').disabled"),true);await matrix('cart-dialog','playlist-empty');
  await close('#cart-close');await click('[data-id=aurora-circuit] .gs-card-cart');await click('#open-cart');await click('#cart-checkout');
  const zip=path.join(profile,'gameshelf-playlist.zip');for(let i=0;i<100&&!fs.existsSync(zip);i++)await pause(100);
  assert.equal(fs.readFileSync(zip).subarray(0,2).toString(),'PK');
  await command('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:true});
  await command('Emulation.setTouchEmulationEnabled',{enabled:true,maxTouchPoints:1});
  await pause(300);
  const mobile=await evaluate("({body:document.body.getBoundingClientRect().width,width:innerWidth,bar:getComputedStyle(document.documentElement).scrollbarWidth,overflow:document.documentElement.scrollWidth>innerWidth})");
  assert.equal(mobile.body,mobile.width);assert.equal(mobile.bar,'none');assert.equal(mobile.overflow,false);
  await evaluate('window.scrollTo(0,0)');
  // Headless synthesized touch gestures are not a physical-device check.
  await evaluate('window.scrollTo(0,350)');await pause(300);
  assert.ok(await evaluate('window.scrollY>0'),'Mobile remains vertically scrollable');await shot('mobile-shelf-no-scrollbar');
  console.log('PASS: real-server details/files, nested focus, 17 palettes x 4 widths x 5 surfaces, upload focus, cover selection/cancel/upload/transforms/save, empty files, Playlist cancel/remove/clear/ZIP, mobile no gutter and vertical scrolling');
 }finally{clearTimeout(deadline);command('Browser.close').catch(()=>{});await pause(100);browser.kill();await pause(150);const resolved=path.resolve(profile);if(resolved.startsWith(path.resolve(os.tmpdir())+path.sep)&&path.basename(resolved).startsWith('gs-library-flows-')){try{fs.rmSync(resolved,{recursive:true,force:true});}catch{}}}
})().catch(error=>{process.stderr.write(error.stack);process.exitCode=1;});
