// Optional integration journey against a real Go httptest server, without API mocks.
const assert=require('node:assert/strict'),{spawn}=require('node:child_process'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
(async()=>{
 const origin=process.argv[2],chrome=process.env.CHROME_BIN||(process.platform==='win32'?'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe':'google-chrome');
 const profile=fs.mkdtempSync(path.join(os.tmpdir(),'gs-profile-live-'));
 const browser=spawn(chrome,['--headless','--no-sandbox','--disable-gpu','--disable-dev-shm-usage','--remote-debugging-pipe','--user-data-dir='+profile,'about:blank'],{windowsHide:true,stdio:['ignore','ignore','pipe','pipe','pipe']});
 const pending=new Map();let id=0,buffer='',session;const pause=ms=>new Promise(resolve=>setTimeout(resolve,ms));
 browser.stdio[4].on('data',data=>{buffer+=data;let end;while((end=buffer.indexOf('\0'))>=0){const raw=buffer.slice(0,end);buffer=buffer.slice(end+1);if(!raw)continue;const value=JSON.parse(raw),request=pending.get(value.id);if(request){pending.delete(value.id);value.error?request.reject(new Error(JSON.stringify(value.error))):request.resolve(value.result);}}});
 const command=(method,params={},sessionId=session)=>new Promise((resolve,reject)=>{const current=++id;pending.set(current,{resolve,reject});browser.stdio[3].write(JSON.stringify({id:current,method,params,sessionId})+'\0');});
 const evaluate=async expression=>{const result=await command('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true});if(result.exceptionDetails)throw new Error(JSON.stringify(result.exceptionDetails));return result.result.value;};
 async function waitFor(expression){for(let i=0;i<160;i++){if(await evaluate(expression))return;await pause(50);}const state=await evaluate("({dialogs:[...document.querySelectorAll('dialog[open]')].map(d=>({id:d.id,closing:!!d.dataset.closing})),notice:document.querySelector('#notification-text')?.textContent,submitDisabled:document.querySelector('#pin-submit')?.disabled})");throw new Error('Timed out waiting for '+expression+'; state='+JSON.stringify(state));}
 async function saveProfileAndWaitForClose(action){
  await evaluate("window.liveProfileEditorClosed=false;document.querySelector('#profile-editor-dialog').addEventListener('close',()=>{window.liveProfileEditorClosed=true},{once:true});"+action);
  await waitFor("window.liveProfileEditorClosed===true");
 }
 const deadline=setTimeout(()=>{browser.kill();process.stderr.write('Profile integration timed out');process.exitCode=1;},30000);deadline.unref();
 try{
  const {targetId}=await command('Target.createTarget',{url:'about:blank'},undefined);session=(await command('Target.attachToTarget',{targetId,flatten:true},undefined)).sessionId;
  await command('Page.navigate',{url:origin});await waitFor("document.querySelector('#profile-picker')?.open");
  assert.equal(await evaluate("document.querySelectorAll('.gs-card').length"),0,'catalog exposed before profile login');
  await evaluate("document.querySelector('.gs-profile-tile[aria-label=\"Jamie\"]').click();document.querySelector('#pin-entry').value='0000';document.querySelector('#pin-form').requestSubmit()");
  await waitFor("document.querySelector('#notification-banner').classList.contains('gs-notification-error')&&!document.querySelector('#pin-submit').disabled");
  assert.equal(await evaluate("document.querySelector('#pin-dialog').open&&document.querySelector('#profile-picker').open"),true,'failed sign-in lost the picker');
  await evaluate("document.querySelector('#pin-entry').value='2468';document.querySelector('#pin-form').requestSubmit()");
  await waitFor("document.querySelectorAll('.gs-card').length===1&&!document.body.classList.contains('gs-booting')");
  assert.deepEqual(await evaluate("gamesCache.map(game=>game.name)"),['Allowed']);
  assert.equal(await evaluate("fetch('/api/libraries').then(r=>r.json()).then(libraries=>libraries.length)"),1);
  assert.equal(await evaluate("fetch('/download/hidden').then(r=>r.status)"),404);
  assert.equal(await evaluate("fetch('/covers/hidden').then(r=>r.status)"),404);
  await evaluate("document.querySelector('.gs-favorite-star').click()");await waitFor("gamesCache[0].favorite===true&&document.querySelector('#favorite-order-dialog').open");
  await evaluate("document.querySelector('#favorite-order-keep').click()");await waitFor("!document.querySelector('#favorite-order-dialog').open");
  assert.equal(await evaluate("favoritesFirst"),false,'first favorite changed ordering without consent');
  await evaluate("document.querySelector('#profile-switcher').click()");await waitFor("!document.querySelector('#profile-menu').classList.contains('hidden')&&!document.querySelector('#profile-self-dialog').open");
  await evaluate("document.querySelector('#profile-menu-preferences').click()");await waitFor("document.querySelector('#profile-self-dialog').open&&!document.querySelector('#profile-picker').open");
  assert.equal(await evaluate("document.querySelector('#profile-self-title').textContent"),'My Profile');
  assert.equal(await evaluate("document.querySelector('#profile-self-identity').hidden"),false,'personal preferences identity hidden');
  assert.equal(await evaluate("document.querySelector('#profile-self-pin-section').hidden"),true,'configured PIN section should start collapsed');
  assert.equal(await evaluate("document.querySelector('#profile-self-dialog').querySelectorAll('select').length"),1,'unexpected extra selects in personal preferences');
  // Update name, photo, and theme atomically via active session without PIN prompt.
  await evaluate("document.querySelector('#profile-self-photo').click()");await waitFor("document.querySelector('#avatar-dialog').open");
  await waitFor("document.querySelector('[data-avatar=\"builtin:star-pilot\"] img').naturalWidth===256");
  await evaluate("document.querySelector('[data-avatar=\"builtin:star-pilot\"]').click()");
  await waitFor("!document.querySelector('#avatar-select').disabled");
  await evaluate("document.querySelector('#avatar-select').click()");
  await waitFor("!document.querySelector('#avatar-dialog').open&&document.querySelector('#profile-self-image').src.includes('star-pilot')");
  await evaluate("document.querySelector('#profile-self-name').value='Jamie Personal';document.querySelector('#profile-self-theme').value='rose';document.querySelector('#profile-self-theme').dispatchEvent(new Event('change'));document.querySelector('#profile-self-save').click()");
  await waitFor("!document.querySelector('#profile-self-dialog').open&&document.documentElement.dataset.theme==='rose'");
  assert.equal(await evaluate("fetch('/api/profiles').then(r=>r.json()).then(r=>r.active.nickname+'|'+r.active.avatar+'|'+(r.active.preferences?.theme||''))"),'Jamie Personal|builtin:star-pilot|rose');
  assert.equal(await evaluate("document.querySelector('#profile-switcher img')?.src.includes('star-pilot')"),true,'header avatar did not update');
  // A preview must not persist until Save. Exercise the embedded script and real preference validator.
  let previousTheme='rose';
  for(const season of ['spring','summer','winter']){
   await evaluate("document.querySelector('#profile-switcher').click()");
   await waitFor("!document.querySelector('#profile-menu').classList.contains('hidden')");
   await evaluate("document.querySelector('#profile-menu-preferences').click()");
   await waitFor("document.querySelector('#profile-self-dialog').open");
   assert.equal(await evaluate("document.querySelector('#profile-self-theme').value"),previousTheme);
   await evaluate(`document.querySelector('#profile-self-theme').value='${season}';document.querySelector('#profile-self-theme').dispatchEvent(new Event('change'))`);
   await waitFor(`document.body.dataset.theme==='${season}'&&document.querySelectorAll('.gs-season-canvas').length===1`);
   const stored="fetch('/api/profiles').then(r=>r.json()).then(r=>r.active.preferences.theme)";
   assert.equal(await evaluate(stored),previousTheme);
   await evaluate("document.querySelector('#profile-self-save').click()");
   await waitFor("!document.querySelector('#profile-self-dialog').open");
   assert.equal(await evaluate(stored),season);
   previousTheme=season;
  }
  // Wrong current PIN on PIN change is rejected (401) and preserves drafts.
  await evaluate("document.querySelector('#profile-switcher').click()");await waitFor("!document.querySelector('#profile-menu').classList.contains('hidden')");
  await evaluate("document.querySelector('#profile-menu-preferences').click()");await waitFor("document.querySelector('#profile-self-dialog').open");
  await evaluate("document.querySelector('#profile-self-toggle-pin').click();document.querySelector('#profile-self-name').value='Jamie Draft';document.querySelector('#profile-self-current-pin').value='0000';document.querySelector('#profile-self-pin').value='1357';document.querySelector('#profile-self-confirm').value='1357';document.querySelector('#profile-self-save').click()");
  await waitFor("document.querySelector('#notification-banner').classList.contains('gs-notification-error')&&!document.querySelector('#profile-self-save').disabled");
  assert.equal(await evaluate("document.querySelector('#profile-self-dialog').open&&document.querySelector('#profile-self-name').value==='Jamie Draft'"),true,'failed PIN reauth lost personal preferences draft');
  assert.equal(await evaluate("fetch('/api/profiles').then(r=>r.json()).then(r=>r.active.nickname)"),'Jamie Personal','failed PIN reauth leaked nickname write');
  assert.equal(await evaluate("fetch('/api/profiles/self',{method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify({nickname:'Jamie Personal',newPIN:'1357',confirmPIN:'1357'})}).then(r=>r.status)"),401,'PIN change without current PIN was allowed');
  // Explicit Switch Profile button opens Whose shelf? without edit controls.
  await evaluate("document.querySelector('#profile-self-cancel').click()");await waitFor("!document.querySelector('#profile-self-dialog').open");
  await evaluate("document.querySelector('#profile-switcher').click()");await waitFor("!document.querySelector('#profile-menu').classList.contains('hidden')");
  await evaluate("document.querySelector('#profile-menu-switch').click()");await waitFor("document.querySelector('#profile-picker').open&&!document.querySelector('#profile-self-dialog').open");
  assert.equal(await evaluate("document.querySelectorAll('#profile-picker .gs-profile-edit-dots, #profile-picker [aria-label*=\"Edit\"]').length"),0,'selector exposed profile edit controls');
  assert.equal(await evaluate("fetch('/api/profiles/self/open',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({id:'other-profile',pin:''})}).then(r=>r.status)"),403,'cross-profile self edit open was allowed');
  assert.equal(await evaluate("document.querySelector('#family-dialog').open"),false,'personal editor opened shared controls');
  await evaluate("document.querySelector('#profile-guardian').click()");await waitFor("document.querySelector('#pin-dialog').open");
  assert.equal(await evaluate("document.querySelector('#pin-title').textContent"),'Guardian PIN Required');
  await evaluate("document.querySelector('#pin-entry').value='7392';document.querySelector('#pin-form').requestSubmit()");
  await waitFor("document.querySelector('#family-controls-dialog').open&&!document.querySelector('#pin-dialog').open");
  assert.equal(await evaluate("document.querySelector('#profiles-enabled').checked&&!document.querySelector('#family-open-profiles').disabled"),true,'enabled profiles did not expose management');
  await evaluate("document.querySelector('#family-open-profiles').click()");
  await waitFor("document.querySelector('#profiles-dialog').open&&!document.querySelector('#pin-dialog').open&&document.querySelector('#profiles-list').textContent.includes('Jamie Personal')");
  assert.equal(await evaluate("document.querySelector('#family-dialog').open"),false,'enabled profiles opened legacy Family Controls');
  assert.equal(await evaluate("document.querySelector('#pin-dialog').open"),false,'Guardian lease prompted twice');
  assert.equal(await evaluate("!document.querySelector('#profiles-pin')&&!document.querySelector('#guardians-dialog')"),true,'separate Manage Guardians UI remained present');
  // Legacy standalone guardian-1 appears in Standalone Guardian PINs panel without eager mutation.
  assert.equal(await evaluate("!document.querySelector('#unlinked-guardians').hidden&&document.querySelector('#unlinked-guardians-list').textContent.includes('Guardian 1')"),true,'standalone Guardian not surfaced in Profile Manager');
  // Guided Add Profile walkthrough creates a second Guardian profile atomically against the real Go server.
  await evaluate("document.querySelector('#profile-add').click()");
  await waitFor("document.querySelector('#profile-wizard-dialog').open");
  await evaluate("document.querySelector('#wizard-nickname').value='Sam Second';document.querySelector('#wizard-theme').value='cosmos';document.querySelector('#wizard-theme').dispatchEvent(new Event('change'));document.querySelector('#wizard-next').click()");
  await waitFor("!document.querySelector('#wizard-step-1').hidden");
  await evaluate("document.querySelector('#wizard-role-choices input[value=\"administrator\"]').click();document.querySelector('#wizard-next').click()");
  await waitFor("!document.querySelector('#wizard-step-2').hidden&&!document.querySelector('#wizard-pin-fields').hidden");
  await evaluate("document.querySelector('#wizard-new-pin').value='8642';document.querySelector('#wizard-confirm-pin').value='8642';document.querySelector('#wizard-create').click()");
  await waitFor("!document.querySelector('#profile-wizard-dialog').open&&document.querySelector('#profiles-list').textContent.includes('Sam Second')");
  // Remove Sam Second (guardian-2 -> delete profile); real server revokes Guardian approvals so Profile Manager closes cleanly without stale tiles or error banner, and re-entering with guardian-1 PIN confirms Sam Second is gone.
  await evaluate("document.querySelector('#profiles-list [aria-label=\"Remove Sam Second\"]').click()");
  await waitFor("document.querySelector('#guardian-unlink-dialog').open");
  await evaluate("document.querySelector('#guardian-replacement-role').value='delete';document.querySelector('#guardian-replacement-role').dispatchEvent(new Event('change'));document.querySelector('#guardian-unlink-ack').click();document.querySelector('#guardian-unlink-confirm').click()");
  await waitFor("!document.querySelector('#guardian-unlink-dialog').open&&!document.querySelector('#profiles-dialog').open&&!document.querySelector('#notification-banner').classList.contains('gs-notification-error')");
  assert.match(await evaluate("document.querySelector('#notification-text').textContent"),/Guardian PIN and linked Guardian profile deleted/);
  await evaluate("document.querySelector('#family-open-profiles').click()");
  await waitFor("document.querySelector('#pin-dialog').open");
  await evaluate("document.querySelector('#pin-entry').value='7392';document.querySelector('#pin-form').requestSubmit()");
  await waitFor("document.querySelector('#profiles-dialog').open&&!document.querySelector('#pin-dialog').open&&!document.querySelector('#profiles-list').textContent.includes('Sam Second')&&document.querySelector('#profiles-list').textContent.includes('Jamie Personal')");
  assert.equal(await evaluate("fetch('/api/profiles?manage=1').then(r=>r.json()).then(r=>r.profiles.find(p=>p.nickname==='Jamie Personal').favorites.allowed)"),true);
  await evaluate("document.querySelector('#profiles-list [aria-label=\"Edit Jamie Personal\"]').click()");await waitFor("document.querySelector('#profile-editor-dialog').open&&!document.querySelector('#profile-editor-dialog').dataset.closing&&!document.querySelector('#profile-editor-save').disabled");
  await evaluate("document.querySelector('#profile-photo').click()");await waitFor("document.querySelector('#avatar-dialog').open");
  await waitFor("document.querySelector('[data-avatar=\"builtin:cosmic-fox\"] img').naturalWidth===256");
  await evaluate("document.querySelector('[data-avatar=\"builtin:cosmic-fox\"]').click()");
  await waitFor("!document.querySelector('#avatar-select').disabled");
  await evaluate("document.querySelector('#avatar-select').click()");
  await waitFor("!document.querySelector('#avatar-dialog').open&&document.querySelector('#profile-photo-image').src.includes('cosmic-fox')");
  await saveProfileAndWaitForClose("document.querySelector('#profile-nickname').value='Jamie Updated';document.querySelector('#profile-editor-save').click()");
  await waitFor("document.querySelector('#profiles-list').textContent.includes('Jamie Updated')&&!document.querySelector('#profile-editor-dialog').open");
  assert.equal(await evaluate("document.querySelector('#pin-dialog').open"),false,'save repeated Guardian PIN prompt');
  assert.equal(await evaluate("fetch('/api/profiles').then(r=>r.json()).then(r=>r.needsProfile)"),true,'profile edit failed to revoke login');
  assert.equal(await evaluate("fetch('/api/profiles').then(r=>r.json()).then(r=>r.profiles.find(p=>p.nickname==='Jamie Updated').avatar)"),'builtin:cosmic-fox');
  // Change individual library grants through the profile editor and exercise fresh sessions.
  await evaluate("document.querySelector('#profiles-list [aria-label=\"Edit Jamie Updated\"]').click()");
  await waitFor("document.querySelector('#profile-editor-dialog').open&&!document.querySelector('#profile-editor-dialog').dataset.closing&&!document.querySelector('#profile-editor-save').disabled");
  assert.equal(await evaluate("document.querySelector('#profile-all-libraries').checked"),false);
  await evaluate("{const input=document.querySelector('#profile-library-choices input');input.checked=false;input.dispatchEvent(new Event('change'));document.querySelector('#profile-editor-save').click()}");
  await waitFor("document.querySelector('#profile-no-library-dialog').open");
  await saveProfileAndWaitForClose("document.querySelector('#profile-no-library-save').click()");
  const savedLimits=await evaluate("fetch('/api/profiles?manage=1').then(r=>r.json()).then(data=>{const p=data.profiles.find(p=>p.nickname==='Jamie Updated');return {allLibraries:p.allLibraries,libraries:p.libraries||[]}})");
  assert.deepEqual(savedLimits,{allLibraries:false,libraries:[]},'library removal did not persist');
  const signIn="fetch('/api/profiles?manage=1').then(r=>r.json()).then(data=>fetch('/api/profiles/login',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({id:data.profiles.find(p=>p.nickname==='Jamie Updated').id,pin:'2468'})})).then(r=>r.status)";
  assert.equal(await evaluate(signIn),200);
  assert.deepEqual(await evaluate("fetch('/api/games').then(r=>r.json())"),[]);
  assert.deepEqual(await evaluate("fetch('/api/libraries').then(r=>r.json())"),[]);
  assert.equal(await evaluate("fetch('/download/allowed').then(r=>r.status)"),404);
  // Signing in clears prior Guardian approvals; approve management again.
  assert.equal(await evaluate("fetch('/api/access/unlock',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({pin:'7392',actions:['admin'],remember:true})}).then(r=>r.status)"),200);
  await evaluate("document.querySelector('#profiles-list [aria-label=\"Edit Jamie Updated\"]').click()");
  await waitFor("document.querySelector('#profile-editor-dialog').open&&!document.querySelector('#profile-editor-dialog').dataset.closing&&!document.querySelector('#profile-editor-save').disabled");
  await saveProfileAndWaitForClose("{const input=document.querySelector('#profile-library-choices input');input.checked=true;input.dispatchEvent(new Event('change'));document.querySelector('#profile-editor-save').click()}");
  assert.equal(await evaluate("fetch('/api/profiles').then(r=>r.json()).then(r=>r.needsProfile)"),true,'profile library edit failed to revoke login');
  assert.equal(await evaluate(signIn),200);
  assert.deepEqual(await evaluate("fetch('/api/games').then(r=>r.json()).then(games=>games.map(g=>g.name))"),['Allowed']);
  assert.equal(await evaluate("fetch('/download/hidden').then(r=>r.status)"),404);
  // Turning profiles off must immediately restore a usable shared shelf.
  assert.equal(await evaluate("fetch('/api/access/unlock',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({pin:'7392',actions:['admin'],remember:true})}).then(r=>r.status)"),200);
  await evaluate("GameShelfAccess.refresh().then(()=>GameShelfAccess.enter('admin'))");
  await evaluate("document.querySelector('#profiles-enabled').click()");
  await waitFor("document.querySelector('#profiles-disable-dialog').open");
  await evaluate("document.querySelector('#profiles-disable-confirm').click()");
  await waitFor("document.querySelector('#pin-dialog').open");
  await evaluate("document.querySelector('#pin-entry').value='7392';document.querySelector('#pin-form').requestSubmit()");
  await waitFor("!document.querySelector('#profiles-enabled').checked&&!document.querySelector('#profiles-enabled').disabled");
  assert.equal(await evaluate("fetch('/api/profiles').then(r=>r.json()).then(r=>r.enabled||r.needsProfile||!!r.active)"),false);
  await waitFor("!document.querySelector('#profile-picker').open&&!document.body.classList.contains('gs-profile-required')");
  await waitFor("document.querySelectorAll('.gs-card').length===2");
  // Delete the last Guardian through the actual form, then verify the reloaded home.
  assert.equal(await evaluate("fetch('/api/access/unlock',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({pin:'7392',actions:['admin'],remember:true})}).then(r=>r.status)"),200);
  assert.equal(await evaluate("fetch('/api/profiles',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({operation:'linkGuardian',profile:{nickname:'Pat Guardian',usesGuardianPIN:true,guardianID:'guardian-1',allLibraries:true,allGames:true},acknowledgeAdmin:true})}).then(r=>r.status)"),200);
  await evaluate("GameShelfAccess.refresh().then(()=>GameShelfProfiles.open()).then(()=>GameShelfProfiles.removeGuardian('guardian-1'))");
  await waitFor("document.querySelector('#guardian-unlink-dialog').open");
  await evaluate("document.querySelector('#guardian-replacement-role').value='delete';document.querySelector('#guardian-replacement-role').dispatchEvent(new Event('change'));document.querySelector('#guardian-unlink-ack').click();localStorage.setItem('gameshelf:theme','neon');document.querySelector('#guardian-unlink-confirm').click()");
  await waitFor("document.querySelector('#guardian-last-dialog').open");
  const beforeRemovalNavigation=await evaluate('performance.timeOrigin');
  await evaluate("document.querySelector('#guardian-last-confirm').click()");
  await waitFor("performance.timeOrigin!=="+beforeRemovalNavigation+"&&document.readyState==='complete'&&document.querySelector('#guardian-unlink-dialog')?.open===false&&document.querySelector('#guardian-last-dialog')?.open===false&&document.querySelectorAll('.gs-card').length===2");
  assert.equal(await evaluate("fetch('/api/access').then(r=>r.json()).then(r=>r.configured)"),false);
  assert.equal(await evaluate("fetch('/api/profiles').then(r=>r.json()).then(r=>r.profiles.some(p=>p.nickname==='Pat Guardian'))"),false);
  assert.equal(await evaluate("fetch('/api/profiles').then(r=>r.json()).then(r=>r.profiles.some(p=>p.nickname==='Jamie Updated'))"),true);
  assert.equal(await evaluate("localStorage.getItem('gameshelf:theme')"),null);
  process.stdout.write('Live profile login, direct library edits, restricted routes, session revocation, disable recovery, and last-Guardian deletion/reset passed.\n');
 }finally{clearTimeout(deadline);command('Browser.close').catch(()=>{});await pause(100);browser.kill();await pause(150);const resolved=path.resolve(profile);if(resolved.startsWith(path.resolve(os.tmpdir())+path.sep)&&path.basename(resolved).startsWith('gs-profile-live-')){try{fs.rmSync(resolved,{recursive:true,force:true});}catch{}}}
})().catch(error=>{process.stderr.write(error.stack);process.exitCode=1;});
