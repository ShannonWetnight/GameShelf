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

test('family hub enables profiles through required PIN creation and exposes focused submenus',()=>{
 const r=fullUI(`
  await GameShelfAccess.openFamily();result.hub=$('family-controls-dialog').open;result.disabled=$('family-open-profiles').disabled&&$('family-configure').disabled;
  $('profiles-enabled').click();await pause(100);result.pin=$('family-pin-dialog').open;
  $('family-new-pin').value='7392';$('family-confirm-pin').value='7392';$('family-pin-save').click();await pause(300);
  result.enabled=profileState.enabled;result.checked=$('profiles-enabled').checked;result.available=!$('family-open-profiles').disabled&&!$('family-configure').disabled;
  $('family-configure').click();await pause(100);result.rules=$('family-dialog').open;result.hint=document.querySelector('.gs-family-access:not(:disabled)').dataset.tooltip||'';
  $('family-cancel').click();await pause(200);$('family-open-profiles').click();await pause(100);result.manager=$('profiles-dialog').open;result.noToggle=!$('profiles-dialog').contains($('profiles-enabled'));
 `,{withProfiles:true,configured:false,profilesEnabled:false,live:true});
 assert.equal(r.hub,true);assert.equal(r.disabled,true);assert.equal(r.pin,true);assert.equal(r.enabled,true);assert.equal(r.checked,true);assert.equal(r.available,true);assert.equal(r.rules,true);assert.equal(r.hint,'');assert.equal(r.manager,true);assert.equal(r.noToggle,true);
});

test('cancelling required PIN setup leaves family profiles disabled',()=>{
 const r=fullUI(`await GameShelfAccess.openFamily();$('profiles-enabled').click();await pause(100);$('family-pin-cancel').click();await pause(250);result.enabled=profileState.enabled;result.checked=$('profiles-enabled').checked;result.disabled=$('family-open-profiles').disabled&&$('family-configure').disabled;`,{withProfiles:true,configured:false,profilesEnabled:false,live:true});
 assert.deepEqual(r,{enabled:false,checked:false,disabled:true});
});

test('family toggle restores saved state after denied configuration and cancellation of Guardian approval',()=>{
 const r=fullUI(`
  accessState.grants.admin=new Date(Date.now()+60000).toISOString();await GameShelfAccess.refresh();GameShelfAccess.enter=async()=>true;GameShelfAccess.fresh=async()=>false;await GameShelfAccess.openFamily();
  $('profiles-enabled').click();await pause(100);result.cancelled=profileState.enabled&&$('profiles-enabled').checked&&!$('profiles-enabled').disabled;
  GameShelfAccess.fresh=async()=>true;const previous=window.fetch;window.fetch=async(url,options)=>url==='/api/profiles'&&options?.method==='POST'?new Response('Configuration denied',{status:403}):previous(url,options);
  $('profiles-enabled').click();await pause(100);result.failed=profileState.enabled&&$('profiles-enabled').checked&&!$('profiles-enabled').disabled;result.message=$('notification-text').textContent;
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

test('all settings descriptions have a help mark',()=>{
 const r=fullUI(`$('build-info').click();$('settings-advanced').click();await pause();result.missing=[...document.querySelectorAll('#settings-dialog strong[data-tooltip]')].filter(n=>!n.querySelector('.gs-help-mark')).map(n=>n.textContent);`);
 assert.deepEqual(r.missing,[]);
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
