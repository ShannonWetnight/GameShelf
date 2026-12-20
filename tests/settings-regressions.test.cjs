const {test}=require('node:test');
const assert=require('node:assert/strict');
const {fullUI}=require('./browser-fixture.cjs');

test('Advanced settings reviews setup defaults, cancels safely and only posts the reviewed revision',()=>{
 const r=fullUI(`
  const previous=window.fetch, launch=$('open-revert-settings'), dialog=$('revert-settings-dialog');
  let posts=0,legacy=true;
  window.fetch=async(url,options)=>{
   if(url!=='/api/server-settings/revert')return previous(url,options);
   if(legacy)return new Response('No saved defaults',{status:409});
   if(options.method==='POST'){
    result.match=options.headers['If-Match'];
    return ++posts===1?new Response('Review again',{status:412}):new Response(null,{status:204});
   }
   return new Response(JSON.stringify({refreshInterval:'48h',health:{enabled:true,intervalSeconds:300},verbose:true,logOptions:{system:true},preferences:{theme:'light'}}),{headers:{ETag:'"setup"'}});
  };
  $('build-info').click();await pause();result.basic=!!launch.getClientRects().length;
  $('settings-advanced').click();await pause();result.advanced=!!launch.getClientRects().length;
  launch.focus();launch.click();await pause();
  result.legacy=$('revert-apply').disabled&&$('revert-status').textContent==='No saved defaults';
  $('revert-cancel').click();await pause();legacy=false;
  launch.click();await pause();
  const review=dialog.querySelector('.gs-revert-review');
  result.scroll=review.scrollHeight>review.clientHeight&&review.scrollWidth<=review.clientWidth;
  result.list=review.querySelectorAll('li').length>10&&review.textContent.includes('48h')&&review.textContent.includes('light');
  result.fits=dialog.getBoundingClientRect().right<=innerWidth&&$('revert-apply').getBoundingClientRect().bottom<=innerHeight;
  $('revert-cancel').click();await pause();result.cancel=!dialog.open&&posts===0&&document.activeElement===launch;
  launch.click();await pause();$('revert-apply').click();await pause();
  result.stale=$('revert-apply').disabled&&$('revert-status').textContent==='Review again';
  $('revert-close').click();await pause();launch.click();await pause();
  localStorage.setItem('gameshelf:cart','["game"]');
  $('revert-apply').click();$('revert-apply').click();await pause();
  result.saved=posts===2&&localStorage.getItem('gameshelf:theme')==='light'&&localStorage.getItem('gameshelf:cart')==='["game"]';
 `,{configured:false,width:320,height:640,live:true});
 assert.deepEqual(r,{basic:false,advanced:true,legacy:true,scroll:true,list:true,fits:true,cancel:true,match:'"setup"',stale:true,saved:true});
});

test('Revert Settings respects disabled actions and keeps the review usable across palettes',()=>{
 const r=fullUI(`
  const launch=$('open-revert-settings'), previous=window.fetch;
  $('build-info').click();await pause();$('settings-advanced').click();await pause();
  result.blocked=launch.inert;
  accessState.policy.rules={};await GameShelfAccess.refresh();
  window.fetch=async(url,options)=>url==='/api/server-settings/revert'
   ?new Response(JSON.stringify({refreshInterval:'0',health:{enabled:false,intervalSeconds:300},verbose:false,logOptions:{}}),{headers:{ETag:'"setup"'}})
   :previous(url,options);
  launch.click();await pause();
  result.failures=[];
  for(const option of $('theme-select').options){
   if(['random','system'].includes(option.value))continue;
   document.body.dataset.theme=document.documentElement.dataset.theme=option.value;
   const dialog=$('revert-settings-dialog'), review=dialog.querySelector('.gs-revert-review');
   if(!dialog.open||review.scrollWidth>review.clientWidth||dialog.scrollWidth>dialog.clientWidth||
      $('revert-apply').disabled||document.activeElement!==$('revert-cancel'))result.failures.push(option.value);
  }
 `,{configured:false,rules:{logging:{mode:'disable'}}});
 assert.deepEqual(r,{blocked:true,failures:[]});
});

test('health monitoring accepts blank and zero as off and saves while unchecked',()=>{
 const r=fullUI(`
  GameShelfAccess.enter=async()=>true;$('open-library-health').click();await pause();result.saved=[];
  for(const [checked,value] of [[true,''],[true,'0'],[false,''],[false,'12'],[true,'29'],[true,'60']]){
   $('health-configure').click();$('health-enabled').checked=checked;$('health-interval').value=value;
   $('health-save').click();await pause();result.saved.push({open:$('health-config-dialog').open,options:config.health,status:$('health-config-status').textContent});
   $('health-config-dialog').close();await pause();
  }
 `);
 for(const x of r.saved.slice(0,4)){assert.equal(x.open,false);assert.equal(x.options.enabled,false);assert.equal(x.options.intervalSeconds,300);}
 assert.equal(r.saved[4].open,true);assert.match(r.saved[4].status,/30/);assert.deepEqual(r.saved[5].options,{enabled:true,intervalSeconds:60});
});

test('sort trigger hint stays hidden for the whole open menu lifetime',()=>{
 const r=fullUI(`$('sort-button').click();$('sort-button').dispatchEvent(new PointerEvent('pointerover',{bubbles:true}));await pause(220);result.openHint=$('app-tooltip').matches(':popover-open');$('sort-button').click();$('sort-button').dispatchEvent(new PointerEvent('pointerover',{bubbles:true}));await pause(220);result.closedHint=$('app-tooltip').matches(':popover-open');`,{live:true});
 assert.equal(r.openHint,false);assert.equal(r.closedHint,true);
});

test('cancelling required Guardian walkthrough leaves family profiles disabled',()=>{
 const r=fullUI(`await GameShelfAccess.openFamily();$('profiles-enabled').click();await waitForUI(()=>$('profile-wizard-dialog').open,'required Guardian walkthrough');result.wizardOpen=$('profile-wizard-dialog').open;$('wizard-cancel').click();await waitForUI(()=>!$('profile-wizard-dialog').open&&!$('profiles-enabled').disabled,'cancelled Guardian walkthrough');result.enabled=profileState.enabled;result.checked=$('profiles-enabled').checked;result.disabled=$('family-open-profiles').disabled&&$('family-configure').disabled;`,{withProfiles:true,configured:false,profilesEnabled:false,live:true});
 assert.deepEqual(r,{wizardOpen:true,enabled:false,checked:false,disabled:true});
});

test('stored Guardian PIN leaves shared-shelf revert open but still protects re-enabled profiles',()=>{
 const r=fullUI(`
  $('build-info').click();await waitForUI(()=>$('settings-dialog').open,'settings');
  $('settings-advanced').click();await pause();
  const review=$('open-revert-settings'),row=review.closest('[data-access-action]');
  result.locked=row.classList.contains('gs-access-locked');
  review.click();await waitForUI(()=>$('revert-settings-dialog').open,'unlocked review');
  result.pin=$('pin-dialog').open;
  $('revert-cancel').click();await pause();
  await GameShelfAccess.openFamily();window.forceProfileNeeded=true;
  $('profiles-enabled').click();await waitForUI(()=>$('pin-dialog').open,'re-enable Guardian PIN prompt');
  $('pin-entry').value='7392';$('pin-form').dispatchEvent(new Event('submit',{cancelable:true}));
  await waitForUI(()=>profileState.enabled&&!$('profiles-enabled').disabled,'re-enable');
  result.hub=$('family-controls-dialog').open&&!$('profile-picker').open;
  $('family-controls-close').click();await waitForUI(()=>!$('family-controls-dialog').open,'back to settings');
  await waitForUI(()=>!$('profile-switcher').hidden,'profile state refreshed');
  await GameShelfAccess.refresh();
  result.relocked=row.classList.contains('gs-access-locked');
  result.settings=$('settings-dialog').open&&!$('profile-picker').open;
  result.hidden=document.body.classList.contains('gs-profile-required')&&!document.querySelector('.gs-card');
  $('settings-close').click();await waitForUI(()=>$('profile-picker').open,'required picker');
  result.required=$('profile-picker-close').hidden;
 `,{withProfiles:true,configured:true,profilesEnabled:false,live:true,rules:{logging:{mode:'pin'}}});
 assert.deepEqual(r,{locked:false,pin:false,hub:true,relocked:true,settings:true,hidden:true,required:true});
});

test('family toggle confirms export/restore/wipe warning and restores saved state after cancellation or denied configuration',()=>{
 const r=fullUI(`
  accessState.grants.admin=new Date(Date.now()+60000).toISOString();await GameShelfAccess.refresh();GameShelfAccess.enter=async()=>true;GameShelfAccess.fresh=async()=>false;await GameShelfAccess.openFamily();
  $('profiles-enabled').click();await waitForUI(()=>$('profiles-disable-dialog').open,'disable profiles confirmation');
  result.warning=$('profiles-disable-dialog').textContent;
  $('profiles-disable-cancel').click();await waitForUI(()=>!$('profiles-disable-dialog').open&&!$('profiles-enabled').disabled,'restored after cancelled confirmation');
  result.cancelledConfirm=profileState.enabled&&$('profiles-enabled').checked&&!$('profiles-enabled').disabled;
  $('profiles-enabled').click();await waitForUI(()=>$('profiles-disable-dialog').open,'disable confirmation before PIN');
  $('profiles-disable-confirm').click();await waitForUI(()=>!$('profiles-enabled').disabled,'restored after cancelled approval');result.cancelled=profileState.enabled&&$('profiles-enabled').checked&&!$('profiles-enabled').disabled;
  GameShelfAccess.fresh=async()=>true;const previous=window.fetch;window.fetch=async(url,options)=>url==='/api/profiles'&&options?.method==='POST'?new Response('Configuration denied',{status:403}):previous(url,options);
  $('profiles-enabled').click();await waitForUI(()=>$('profiles-disable-dialog').open,'disable confirmation before denied save');
  $('profiles-disable-confirm').click();await waitForUI(()=>!$('profiles-enabled').disabled&&$('notification-text').textContent.includes('Configuration denied'),'restored after denied configuration');result.failed=profileState.enabled&&$('profiles-enabled').checked&&!$('profiles-enabled').disabled;result.message=$('notification-text').textContent;
 `,{withProfiles:true,configured:true,live:true});
 assert.match(r.warning,/export or restore[\s\S]*Wipe GameShelf/i);assert.equal(r.cancelledConfirm,true);assert.equal(r.cancelled,true);assert.equal(r.failed,true);assert.match(r.message,/Configuration denied/);
});

test('log checklist filters immediately, clears, and closes with Escape',()=>{
 const r=fullUI(`
  $('view-logs').click();await pause();result.initial=$('logs-clear-filters').hidden;
  $('logs-filter-dropdown').querySelector('summary').click();await pause();result.open=$('logs-filter-dropdown').open;
  $('logs-filter-system').click();result.changed=!$('logs-clear-filters').hidden;result.count=$('logs-filter-count').textContent;
  $('logs-filter-library').focus();$('logs-filter-library').dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true,cancelable:true}));result.closed=!$('logs-filter-dropdown').open;result.dialog=$('logs-dialog').open;result.focus=document.activeElement.tagName;
  $('logs-clear-filters').click();result.clear=$('logs-clear-filters').hidden&&[...document.querySelectorAll('#logs-filters input')].every(n=>n.checked);
 `, {live:true});
 assert.deepEqual(r,{initial:true,open:true,changed:true,count:'7 of 8',closed:true,dialog:true,focus:'SUMMARY',clear:true});
});

test('log sources summary hides triangle, attaches flush across UI scales, and centers Clear filters',()=>{
 const r=fullUI(`
  $('view-logs').click();await pause();
  const dropdown=$('logs-filter-dropdown'),summary=dropdown.querySelector('summary'),menu=$('logs-filter-options'),clear=$('logs-clear-filters');
  const beforeStyle=getComputedStyle(summary,'::before');
  result.noTriangle=beforeStyle.display==='none'||beforeStyle.content==='none';
  result.scales=[];
  for(const scale of [1,1.35]){
   uiScale=scale;applyUIScale();await pause();
   summary.click();await pause();
   $('logs-filter-system').click();await pause();
   const s=summary.getBoundingClientRect(),m=menu.getBoundingClientRect(),c=clear.getBoundingClientRect();
   result.scales.push({
    scale,
    leftDiff:Math.abs(m.left-s.left),
    widthDiff:Math.abs(m.width-s.width),
    gap:m.top-s.bottom,
    centerDiff:Math.abs((c.top+c.height/2)-(s.top+s.height/2))
   });
   $('logs-clear-filters').click();
   if(dropdown.open){summary.click();await pause();}
  }
 `,{width:1280,live:true});
 assert.equal(r.noTriangle,true);
 for(const x of r.scales){
  assert.ok(x.leftDiff<=1.5,JSON.stringify(x));
  assert.ok(x.widthDiff<=1.5,JSON.stringify(x));
  assert.ok(x.gap>=-2.5&&x.gap<=0.5,JSON.stringify(x));
  assert.ok(x.centerDiff<=2,JSON.stringify(x));
 }
});

test('overriding unlimited log days does not autofill 7 while retaining validation and saved values',()=>{
 const r=fullUI(`
  $('build-info').click();$('settings-advanced').click();$('configure-logs').click();await pause();
  result.initial={checked:$('log-override-days').checked,disabled:$('log-days').disabled,value:$('log-days').value,placeholder:$('log-days').placeholder};
  $('log-override-days').click();await pause();
  result.overridden={disabled:$('log-days').disabled,value:$('log-days').value};
  $('log-config-save').click();await pause();
  result.emptyValidation={open:$('log-config-dialog').open,status:$('log-config-status').textContent};
  $('log-days').value='14';$('log-config-save').click();await pause();
  result.saved={open:$('log-config-dialog').open,overrideDays:config.logOptions.overrideDays,days:config.logOptions.days};
  $('configure-logs').click();await pause();
  result.reopened={checked:$('log-override-days').checked,value:$('log-days').value};
  $('log-override-days').click();$('log-config-save').click();await pause();
  result.unlimited={overrideDays:config.logOptions.overrideDays,days:config.logOptions.days};
 `,{configured:false,live:true});
 assert.deepEqual(r.initial,{checked:false,disabled:true,value:'',placeholder:'∞'});
 assert.deepEqual(r.overridden,{disabled:false,value:''});
 assert.equal(r.emptyValidation.open,true);
 assert.match(r.emptyValidation.status,/1–3650/);
 assert.deepEqual(r.saved,{open:false,overrideDays:true,days:14});
 assert.deepEqual(r.reopened,{checked:true,value:'14'});
 assert.deepEqual(r.unlimited,{overrideDays:false,days:0});
});

test('changed dialogs and log dropdown fit every palette on mobile and desktop',()=>{
 for(const width of [390,1280]){
  const r=fullUI(`
   await GameShelfAccess.openFamily();result.checks=[];
   for(const theme of ['classic','light','dark','retro','neon','cartridge','cosmos','ion','rose','midnight','lattice','rain','storm','autumn','spring','summer','winter']){
    document.documentElement.dataset.theme=theme;await pause(10);
    const hub=$('family-controls-dialog'),box=hub.getBoundingClientRect();result.checks.push({theme,surface:'family',inside:box.top>=0&&box.bottom<=innerHeight+1&&box.left>=0&&box.right<=innerWidth+1,overflow:hub.scrollWidth>hub.clientWidth+1});
   }
   $('family-controls-close').click();await pause(220);$('open-library-health').click();await pause(350);
   const health=$('health-dialog');result.positions=[];health.close();await pause(200);
   openModal(health);const first=health.getBoundingClientRect();result.positions.push(first.top+first.height/2);await pause(220);const last=health.getBoundingClientRect();result.positions.push(last.top+last.height/2);health.close();await pause(200);
   $('view-logs').click();await pause();$('logs-filter-dropdown').querySelector('summary').click();await pause();
   for(const theme of ['classic','light','dark','retro','neon','cartridge','cosmos','ion','rose','midnight','lattice','rain','storm','autumn','spring','summer','winter']){
    document.documentElement.dataset.theme=theme;const menu=document.querySelector('.gs-log-filter-options').getBoundingClientRect();result.checks.push({theme,surface:'logs',inside:menu.top>=0&&menu.bottom<=innerHeight+1&&menu.left>=0&&menu.right<=innerWidth+1,overflow:$('logs-dialog').scrollWidth>$('logs-dialog').clientWidth+1});
   }
  `,{width,withProfiles:true,configured:false,profilesEnabled:false,motion:1,live:true});
  for(const x of r.checks){assert.equal(x.inside,true,JSON.stringify({width,x}));assert.equal(x.overflow,false,JSON.stringify({width,x}));}
  assert.ok(Math.abs(r.positions[0]-r.positions[1])<12,JSON.stringify({width,positions:r.positions}));
 }
});

test('signed-in Adult opens Settings on Basic without repeat PIN even when Advanced was last selected, while Guardian actions still prompt',()=>{
 const r=fullUI(`
  accessState.personalPIN=true;accessState.sessionPIN=true;
  await GameShelfAccess.refresh();
  settingsLevel='advanced';
  $('build-info').click();
  await waitForUI(()=>$('settings-dialog').open,'Basic Settings shell');
  result.opened=$('settings-dialog').open;
  result.level=settingsLevel;
  result.promptOnOpen=$('pin-dialog').open;
  $('show-game-titles').click();await pause();
  result.promptOnBasicPref=$('pin-dialog').open;
  $('settings-advanced').click();
  await waitForUI(()=>$('pin-dialog').open,'Guardian PIN for Advanced');
  result.advancedPrompt=$('pin-dialog').open;
  result.advancedRememberDefault=$('pin-remember').checked;
  result.advancedAria=$('pin-entry').getAttribute('aria-label');
  $('pin-cancel').click();
  await waitForUI(()=>!$('pin-dialog').open,'cancelled Advanced prompt');
  result.stillOpenBasic=$('settings-dialog').open&&settingsLevel==='basic';
  $('view-logs').click();
  await waitForUI(()=>$('pin-dialog').open,'Guardian PIN for Logs');
  result.logsPrompt=$('pin-dialog').open;
  result.logsRememberDefault=$('pin-remember').checked;
  $('pin-cancel').click();
  result.unlocks=requests.filter(x=>x.url==='/api/access/unlock').length;
 `,{rules:{settings:{mode:'allow'},advanced:{mode:'guardian'},logs:{mode:'guardian'},staticTitles:{mode:'allow'}},live:true});
 assert.equal(r.opened,true);
 assert.equal(r.level,'basic');
 assert.equal(r.promptOnOpen,false);
 assert.equal(r.promptOnBasicPref,false);
 assert.equal(r.advancedPrompt,true);
 assert.equal(r.advancedRememberDefault,false);
 assert.match(r.advancedAria,/Guardian PIN/);
 assert.equal(r.stillOpenBasic,true);
 assert.equal(r.logsPrompt,true);
 assert.equal(r.logsRememberDefault,false);
 assert.equal(r.unlocks,0);
});

test('PIN-authenticated session opens settings:pin shell without repeat PIN, defaults remembrance for personal non-destructive PIN actions, and enforces disable and explicit guardian rules',()=>{
 const r=fullUI(`
  accessState.personalPIN=true;accessState.sessionPIN=true;
  await GameShelfAccess.refresh();
  settingsLevel='advanced';
  $('build-info').click();
  await waitForUI(()=>$('settings-dialog').open,'settings:pin shell');
  result.pinShellOpen=$('settings-dialog').open&&!$('pin-dialog').open&&settingsLevel==='basic';
  $('settings-close').click();await waitForUI(()=>!$('settings-dialog').open,'closed settings');
  document.querySelector('.gs-card-info').click();
  $('edit-game-cover').click();
  await waitForUI(()=>$('pin-dialog').open,'personal covers:pin prompt');
  result.personalRememberVisible=!$('pin-remember-option').hidden;
  result.personalRememberDefault=$('pin-remember').checked;
  $('pin-remember').checked=false;
  $('pin-entry').value='7392';$('pin-form').requestSubmit();
  await waitForUI(()=>$('cover-editor-dialog').open,'cover editor unlocked one-use');
  result.userCouldUncheck=Object.keys(accessState.grants).length===0;
  $('cover-editor-close').click();$('game-details-close').click();
  await waitForUI(()=>!$('cover-editor-dialog').open&&!$('game-details-dialog').open,'closed cover/details');
  accessState.policy.rules.settings={mode:'guardian',hidden:false};
  await GameShelfAccess.refresh();
  $('build-info').click();
  await waitForUI(()=>$('pin-dialog').open,'explicit settings:guardian prompt');
  result.guardianShellPrompt=$('pin-dialog').open&&!$('settings-dialog').open;
  result.guardianShellRemember=$('pin-remember').checked;
  $('pin-cancel').click();
  await waitForUI(()=>!$('pin-dialog').open,'cancelled guardian shell');
  accessState.policy.rules.settings={mode:'disable',hidden:true};
  await GameShelfAccess.refresh();
  result.childHidden=$('build-info').classList.contains('gs-access-hidden');
  result.childInert=$('build-info').inert===true;
  result.childEnter=await GameShelfAccess.enter('settings');
  result.childOpen=$('settings-dialog').open;
 `,{rules:{settings:{mode:'pin'},advanced:{mode:'guardian'},covers:{mode:'pin'}},live:true});
 assert.equal(r.pinShellOpen,true);
 assert.equal(r.personalRememberVisible,true);
 assert.equal(r.personalRememberDefault,true);
 assert.equal(r.userCouldUncheck,true);
 assert.equal(r.guardianShellPrompt,true);
 assert.equal(r.guardianShellRemember,false);
 assert.equal(r.childHidden,true);
 assert.equal(r.childInert,true);
 assert.equal(r.childEnter,false);
 assert.equal(r.childOpen,false);
});

test('reverting settings shows a confirmation toast immediately and persists a one-shot post-reload toast',()=>{
 const r=fullUI(`
  const previous=window.fetch;
  window.fetch=async(url,options)=>{
   if(url!=='/api/server-settings/revert')return previous(url,options);
   if(options?.method==='POST')return new Response(null,{status:204});
   return new Response(JSON.stringify({refreshInterval:'168h',health:{enabled:true,intervalSeconds:300},verbose:false,logOptions:{system:true},preferences:{theme:'classic'}}),{headers:{ETag:'"rev1"'}});
  };
  $('build-info').click();await pause();
  $('settings-advanced').click();await pause();
  $('open-revert-settings').click();await pause();
  $('revert-apply').click();await pause();
  result.dialogClosed=!$('revert-settings-dialog').open;
  result.immediateToast=$('notification-text').textContent;
  result.immediatePopover=$('notification-banner').matches(':popover-open');
  result.storedNotice=sessionStorage.getItem('gameshelf:revert-notice');
  // Simulate post-reload boot consuming the one-shot sessionStorage notice.
  $('notification-text').textContent='';
  await GameShelfSetup.boot();
  result.postReloadToast=$('notification-text').textContent;
  result.postReloadPopover=$('notification-banner').matches(':popover-open');
  result.clearedAfterBoot=sessionStorage.getItem('gameshelf:revert-notice');
 `,{configured:false,live:true});
 assert.equal(r.dialogClosed,true);
 assert.match(r.immediateToast,/reverted/i);
 assert.equal(r.immediatePopover,true);
 assert.equal(r.storedNotice,r.immediateToast);
 assert.equal(r.postReloadToast,r.immediateToast);
 assert.equal(r.postReloadPopover,true);
 assert.equal(r.clearedAfterBoot,null);
});

test('rapidly reducing the animation speed slider down to off and back never hides Settings controls',()=>{
 const r=fullUI(`
  $('build-info').click();await pause(40);
  $('settings-advanced').click();await pause(320);
  const speed=$('animation-speed');
  const controls=[...document.querySelectorAll('#settings-dialog [data-setting-level="advanced"]')];
  const checkAll=label=>{
   const bad=[];
   for(const el of controls){
    const cs=getComputedStyle(el),rect=el.getBoundingClientRect();
    if(cs.display==='none'||cs.visibility==='hidden'||parseFloat(cs.opacity)<0.99||rect.width<=0||rect.height<=0){
     bad.push({label,text:(el.textContent||'').trim().slice(0,30),display:cs.display,visibility:cs.visibility,opacity:cs.opacity,w:rect.width,h:rect.height});
    }
   }
   return bad;
  };
  result.count=controls.length;
  result.bad=[];
  // Rapid drag downward from 1.10 to 0.05 without hitting 0.
  for(const v of ['1.05','0.9','0.75','0.6','0.45','0.3','0.15','0.05']){
   speed.value=v;speed.dispatchEvent(new Event('input',{bubbles:true}));await pause(5);
  }
  await pause(40);
  result.bad.push(...checkAll('down-to-0.05'));
  // Rapid drag all the way down to 0 (Off).
  speed.value='0';speed.dispatchEvent(new Event('input',{bubbles:true}));await pause(40);
  result.bad.push(...checkAll('at-0'));
  // Rapid bounce up to 0.05, back to 0, up to 0.15, and back to 0.
  for(const v of ['0.05','0','0.15','0.05','0']){
   speed.value=v;speed.dispatchEvent(new Event('input',{bubbles:true}));await pause(10);
   result.bad.push(...checkAll('bounce-'+v));
  }
  // Drag back up to 1.10 and rapidly down to 0 again.
  speed.value='1.1';speed.dispatchEvent(new Event('input',{bubbles:true}));await pause(30);
  for(const v of ['0.8','0.4','0.1','0.05','0']){
   speed.value=v;speed.dispatchEvent(new Event('input',{bubbles:true}));await pause(5);
  }
  await pause(40);
  result.bad.push(...checkAll('second-drop-to-0'));
  result.offLabel=$('animation-speed-value').textContent;
 `,{configured:false,motion:1.1,live:true});
 assert.ok(r.count>=12,JSON.stringify(r));
 assert.deepEqual(r.bad,[]);
 assert.equal(r.offLabel,'Off');
});
