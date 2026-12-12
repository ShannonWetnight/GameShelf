// Only use a disposable local three-game server (docs/ui-admin-flow-review.md). Edits app data and policies.
const assert=require('node:assert/strict'),{spawn}=require('node:child_process'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
(async()=>{
 const origin=process.argv[2],chrome=process.env.CHROME_BIN||(process.platform==='win32'?'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe':'google-chrome');
 const profile=fs.mkdtempSync(path.join(os.tmpdir(),'gs-admin-flows-'));
 const browser=spawn(chrome,['--headless','--no-sandbox','--disable-gpu','--disable-dev-shm-usage','--remote-debugging-pipe','--user-data-dir='+profile,'about:blank'],{windowsHide:true,stdio:['ignore','ignore','pipe','pipe','pipe']});
 const pending=new Map();let id=0,buffer='',session;const pause=ms=>new Promise(resolve=>setTimeout(resolve,ms));
 browser.stdio[4].on('data',data=>{buffer+=data;let end;while((end=buffer.indexOf('\0'))>=0){const raw=buffer.slice(0,end);buffer=buffer.slice(end+1);if(!raw)continue;const value=JSON.parse(raw),request=pending.get(value.id);if(request){pending.delete(value.id);value.error?request.reject(new Error(JSON.stringify(value.error))):request.resolve(value.result);}}});
 const command=(method,params={},sessionId=session)=>new Promise((resolve,reject)=>{const current=++id;pending.set(current,{resolve,reject});browser.stdio[3].write(JSON.stringify({id:current,method,params,sessionId})+'\0');});
 const evaluate=async expression=>{const result=await command('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true});if(result.exceptionDetails)throw new Error(JSON.stringify(result.exceptionDetails));return result.result.value;};
 async function waitFor(expression){for(let i=0;i<160;i++){if(await evaluate(expression))return;await pause(50);}throw new Error('Timed out waiting for '+expression);}
 const deadline=setTimeout(()=>{browser.kill();process.stderr.write('Library UI integration timed out');process.exitCode=1;},240000);deadline.unref();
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

  await click('#build-info');await click('#settings-advanced');await click('#open-library-manager');await matrix('library-manager-dialog','manager');
  await click('#open-server-settings');await matrix('server-settings-dialog','sources');
  await click('#server-source-list .gs-source-remove');await matrix('source-remove-dialog','remove-source');await close('#source-remove-cancel');assert.equal(await evaluate("document.querySelectorAll('#server-source-list article').length"),1);await close('#server-settings-cancel');
  await click('#open-refresh-settings');await matrix('refresh-settings-dialog','refresh');await close('#refresh-settings-cancel');
  await click('#open-library-health');await waitFor("document.querySelectorAll('#health-sources article').length>0");await matrix('health-dialog','health');
  await command('Network.enable');await command('Network.emulateNetworkConditions',{offline:true,latency:0,downloadThroughput:0,uploadThroughput:0});
  await close('#health-close');await click('#open-library-health');await waitFor("document.querySelector('#health-status').textContent.includes('Could not')");
  await command('Network.emulateNetworkConditions',{offline:false,latency:0,downloadThroughput:-1,uploadThroughput:-1});await click('#health-check');await waitFor("document.querySelectorAll('#health-sources article').length>0&&document.querySelector('#health-status').textContent===''");
  await key('Tab');assert.equal(await evaluate("document.activeElement.closest('dialog')?.id"),'health-dialog');
  await click('#health-view-logs');await waitFor("document.querySelector('#health-history').textContent.includes('[health]')");await matrix('health-logs-dialog','history');await click('#health-logs-download');
  await waitFor("document.querySelector('#health-history').textContent.includes('[health]')");await close('#health-logs-close');assert.equal(await evaluate('document.activeElement.id'),'health-view-logs');
  await click('#health-configure');await matrix('health-config-dialog','monitoring');
  await evaluate("document.querySelector('#health-interval').value='29'");await click('#health-save');assert.match(await evaluate("document.querySelector('#health-config-status').textContent"),/30/);await close('#health-config-cancel');await close('#health-close');await close('#library-manager-close');
  await click('#view-logs');await waitFor("document.querySelector('#logs-status').textContent!==''||document.querySelector('#logs-content').textContent!==''");await matrix('logs-dialog','logs');await click('#logs-download');await close('#logs-close');
  await command('Network.emulateNetworkConditions',{offline:true,latency:0,downloadThroughput:0,uploadThroughput:0});await click('#view-logs');await waitFor("document.querySelector('#logs-status').textContent.includes('Could not')");
  await click('#logs-filter-system');await click('#logs-filter-system');assert.equal(await evaluate("document.querySelector('#logs-content').textContent"),'');assert.equal(await evaluate("document.querySelector('#logs-download').disabled"),true);await close('#logs-close');
  await command('Network.emulateNetworkConditions',{offline:false,latency:0,downloadThroughput:-1,uploadThroughput:-1});
  await click('#export-library-data');await matrix('export-dialog','export');await click('#export-confirm');await waitFor("!document.querySelector('#export-dialog').open");
  const backupPath=path.join(profile,'gameshelf-library-backup.zip');for(let i=0;i<100&&!fs.existsSync(backupPath);i++)await pause(50);assert.equal(fs.readFileSync(backupPath).subarray(0,2).toString(),'PK');
  await click('#open-library-restore');await matrix('restore-dialog','restore');
  const setFile=async filename=>{const {root}=await command('DOM.getDocument');const {nodeId}=await command('DOM.querySelector',{nodeId:root.nodeId,selector:'#restore-file'});await command('DOM.setFileInputFiles',{nodeId,files:[filename]});};
  const invalidPath=path.join(profile,'invalid.zip');fs.writeFileSync(invalidPath,'not a zip');await setFile(invalidPath);await waitFor("document.querySelector('#notification-text').textContent.includes('Could not preview')");assert.equal(await evaluate("document.querySelector('#restore-apply').disabled"),true);
  await setFile(backupPath);await waitFor("!document.querySelector('#restore-preview').hidden");await matrix('restore-dialog','restore-preview');assert.equal(await evaluate("document.querySelector('#restore-apply').disabled"),true);
  await evaluate("for(const id of ['restore-settings','restore-health','restore-covers']){document.getElementById(id).checked=false;document.getElementById(id).dispatchEvent(new Event('change'));}");await click('#restore-ack');await click('#restore-apply');await waitFor("!document.querySelector('#restore-dialog').open");
  assert.equal((await (await fetch(new URL('/api/games',origin))).json()).length,3);
  await click('#open-reset-settings');await matrix('reset-settings-dialog','wipe-reminder');await click('#wipe-backup-ack');await click('#wipe-continue');await matrix('wipe-final-dialog','wipe-final');await close('#wipe-final-cancel');await close('#reset-settings-cancel');
  assert.equal((await (await fetch(new URL('/api/games',origin))).json()).length,3,'Cancelled wipe preserved catalog');
  const restricted=await evaluate(`(async()=>{const response=await fetch('/api/access',{method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify({policy:{rules:{healthView:{mode:'disable'},logs:{mode:'disable'},export:{mode:'disable'},restore:{mode:'disable'}}}})});if(!response.ok)throw Error(await response.text());await GameShelfAccess.refresh();const statuses=[];for(const [url,options] of [['/api/health',{}],['/api/logs',{}],['/api/library-backup',{}],['/api/library-restore',{method:'POST',body:'invalid'}]])statuses.push((await fetch(url,options)).status);return statuses;})()`);
  assert.deepEqual(restricted,[403,403,403,403]);
  assert.equal(await evaluate(`fetch('/api/access',{method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify({policy:{rules:{}}})}).then(r=>r.ok)`),true);

  // Exercise the optional-passphrase fix with a real profile archive, not a mocked response.
  assert.equal(await evaluate(`fetch('/api/profiles',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({operation:'profile',profile:{nickname:'Disposable Backup Profile',roles:['child'],allLibraries:true,allGames:true,pinRequired:false}})}).then(r=>r.ok)`),true);
  await evaluate(`document.querySelector('#open-library-restore').click()`);
  await waitFor("document.querySelector('#restore-dialog').open");
  await evaluate(`(async()=>{const response=await fetch('/api/library-backup?select=1&profiles=1&unprotected=1');if(!response.ok)throw Error(await response.text());const files=new DataTransfer();files.items.add(new File([await response.blob()],'profiles.zip',{type:'application/zip'}));const input=document.querySelector('#restore-file');input.files=files.files;input.dispatchEvent(new Event('change'));})()`);
  await waitFor("!document.querySelector('#restore-preview').hidden&&document.querySelector('#restore-profiles').checked");
  assert.equal(await evaluate("document.querySelector('#restore-profile-key').value"),'');
  await click('#restore-ack');await click('#restore-apply');
  await waitFor("!document.querySelector('#restore-dialog').open&&!document.body.classList.contains('gs-booting')");
  assert.equal(await evaluate(`fetch('/api/profiles').then(r=>r.json()).then(state=>state.profiles.some(profile=>profile.nickname==='Disposable Backup Profile'))`),true);
  console.log('PASS: live administration arrival/cancellation; 17 palettes x 4 widths x 13 surfaces; real backup/restore, validation, offline/recovery, log downloads, nested focus, cancellation and server-enforced denials');
 }finally{clearTimeout(deadline);command('Browser.close').catch(()=>{});await pause(100);browser.kill();await pause(150);const resolved=path.resolve(profile);if(resolved.startsWith(path.resolve(os.tmpdir())+path.sep)&&path.basename(resolved).startsWith('gs-admin-flows-')){try{fs.rmSync(resolved,{recursive:true,force:true});}catch{}}}
})().catch(error=>{process.stderr.write(error.stack);process.exitCode=1;});
