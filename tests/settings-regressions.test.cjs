const {test}=require('node:test');
const assert=require('node:assert/strict');
const {fullUI}=require('./browser-fixture.cjs');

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
 const r=fullUI(`$('sort-button').click();$('sort-button').dispatchEvent(new PointerEvent('pointerover',{bubbles:true}));await pause(220);result.openHint=$('app-tooltip').matches(':popover-open');$('sort-button').click();$('sort-button').dispatchEvent(new PointerEvent('pointerover',{bubbles:true}));await pause(220);result.closedHint=$('app-tooltip').matches(':popover-open');`);
 assert.equal(r.openHint,false);assert.equal(r.closedHint,true);
});

test('cancelling required Guardian walkthrough leaves family profiles disabled',()=>{
 const r=fullUI(`await GameShelfAccess.openFamily();$('profiles-enabled').click();await waitForUI(()=>$('profile-wizard-dialog').open,'required Guardian walkthrough');result.wizardOpen=$('profile-wizard-dialog').open;$('wizard-cancel').click();await waitForUI(()=>!$('profile-wizard-dialog').open&&!$('profiles-enabled').disabled,'cancelled Guardian walkthrough');result.enabled=profileState.enabled;result.checked=$('profiles-enabled').checked;result.disabled=$('family-open-profiles').disabled&&$('family-configure').disabled;`,{withProfiles:true,configured:false,profilesEnabled:false,live:true});
 assert.deepEqual(r,{wizardOpen:true,enabled:false,checked:false,disabled:true});
});

test('family toggle restores saved state after denied configuration and cancellation of Guardian approval',()=>{
 const r=fullUI(`
  accessState.grants.admin=new Date(Date.now()+60000).toISOString();await GameShelfAccess.refresh();GameShelfAccess.enter=async()=>true;GameShelfAccess.fresh=async()=>false;await GameShelfAccess.openFamily();
  $('profiles-enabled').click();await waitForUI(()=>!$('profiles-enabled').disabled,'restored after cancelled approval');result.cancelled=profileState.enabled&&$('profiles-enabled').checked&&!$('profiles-enabled').disabled;
  GameShelfAccess.fresh=async()=>true;const previous=window.fetch;window.fetch=async(url,options)=>url==='/api/profiles'&&options?.method==='POST'?new Response('Configuration denied',{status:403}):previous(url,options);
  $('profiles-enabled').click();await waitForUI(()=>!$('profiles-enabled').disabled&&$('notification-text').textContent.includes('Configuration denied'),'restored after denied configuration');result.failed=profileState.enabled&&$('profiles-enabled').checked&&!$('profiles-enabled').disabled;result.message=$('notification-text').textContent;
 `,{withProfiles:true,configured:true,live:true});
 assert.equal(r.cancelled,true);assert.equal(r.failed,true);assert.match(r.message,/Configuration denied/);
});

test('log checklist filters immediately, clears, and closes with Escape',()=>{
 const r=fullUI(`
  $('view-logs').click();await pause();result.initial=$('logs-clear-filters').hidden;
  $('logs-filter-dropdown').querySelector('summary').click();await pause();result.open=$('logs-filter-dropdown').open;
  $('logs-filter-system').click();result.changed=!$('logs-clear-filters').hidden;result.count=$('logs-filter-count').textContent;
  $('logs-filter-library').focus();$('logs-filter-library').dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true,cancelable:true}));result.closed=!$('logs-filter-dropdown').open;result.dialog=$('logs-dialog').open;result.focus=document.activeElement.tagName;
  $('logs-clear-filters').click();result.clear=$('logs-clear-filters').hidden&&[...document.querySelectorAll('#logs-filters input')].every(n=>n.checked);
 `,{live:true});
 assert.deepEqual(r,{initial:true,open:true,changed:true,count:'7 of 8',closed:true,dialog:true,focus:'SUMMARY',clear:true});
});

test('changed dialogs and log dropdown fit every palette on mobile and desktop',()=>{
 for(const width of [390,1280]){
  const r=fullUI(`
   await GameShelfAccess.openFamily();result.checks=[];
   for(const theme of ['classic','light','dark','retro','neon','cartridge','cosmos','ion','rose','midnight','lattice','rain','storm','autumn']){
    document.documentElement.dataset.theme=theme;await pause(10);
    const hub=$('family-controls-dialog'),box=hub.getBoundingClientRect();result.checks.push({theme,surface:'family',inside:box.top>=0&&box.bottom<=innerHeight+1&&box.left>=0&&box.right<=innerWidth+1,overflow:hub.scrollWidth>hub.clientWidth+1});
   }
   $('family-controls-close').click();await pause(220);$('open-library-health').click();await pause(350);
   const health=$('health-dialog');result.positions=[];health.close();await pause(200);
   openModal(health);const first=health.getBoundingClientRect();result.positions.push(first.top+first.height/2);await pause(220);const last=health.getBoundingClientRect();result.positions.push(last.top+last.height/2);health.close();await pause(200);
   $('view-logs').click();await pause();$('logs-filter-dropdown').querySelector('summary').click();await pause();
   for(const theme of ['classic','light','dark','retro','neon','cartridge','cosmos','ion','rose','midnight','lattice','rain','storm','autumn']){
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
