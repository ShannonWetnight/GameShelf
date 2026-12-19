const {test}=require('node:test'),assert=require('node:assert/strict');
const {fullUI}=require('./browser-fixture.cjs');
const wait=`const until=async check=>{for(let i=0;i<80;i++){if(check())return;await pause(25);}throw Error('Timed out');};`;
test('health history opens at the latest check on every visit and allows scrolling back',()=>{
 const r=fullUI(`${wait}
 $('open-library-health').click();await until(()=>$('health-sources').children.length);
 const original=window.fetch,history=$('health-history');
 const events=Array.from({length:100},(_,i)=>({name:'Library',state:'healthy',message:'Check '+i}));
 window.fetch=(url,options)=>url==='/api/health'?Promise.resolve(new Response(JSON.stringify({events}))):original(url,options);
 result.visits=[];
 for(let i=0;i<2;i++){
  $('health-view-logs').click();await until(()=>history.textContent.endsWith('Check 99'));await pause();
  const bottom=history.scrollHeight-history.clientHeight-history.scrollTop;
  const scrolled=history.scrollTop>0;
  history.scrollTop=0;await pause();
  result.visits.push(scrolled&&bottom<=1&&history.scrollTop===0);
  await new Promise(resolve=>{$('health-logs-dialog').addEventListener('close',resolve,{once:true});$('health-logs-close').click();});
 }
 `,{configured:false,live:true});
 assert.deepEqual(r.visits,[true,true]);
});
test('health history clears old exports while loading and ignores dismissed failures',()=>{
 const r=fullUI(`${wait}
 $('open-library-health').click();await until(()=>$('health-sources').children.length);
 const closeHistory=()=>new Promise(resolve=>{$('health-logs-dialog').addEventListener('close',resolve,{once:true});$('health-logs-close').click();});
 $('health-view-logs').click();await until(()=>$('health-history').textContent);await closeHistory();
 const original=window.fetch;let rejectOld,resolveNew;
 window.fetch=(url,options)=>url==='/api/health'?new Promise((resolve,reject)=>{rejectOld=reject;}):original(url,options);
 $('health-view-logs').click();await until(()=>typeof rejectOld==='function');result.loading=[$('health-history').textContent,$('health-logs-copy').disabled,$('health-logs-download').disabled];
 await closeHistory();
 window.fetch=(url,options)=>url==='/api/health'?new Promise(resolve=>resolveNew=resolve):original(url,options);
 $('health-view-logs').click();await until(()=>typeof resolveNew==='function');resolveNew(new Response(JSON.stringify({events:[]})));await until(()=>$('health-logs-status').textContent==='No health checks yet.');
 rejectOld(Error('offline'));await pause();result.status=$('health-logs-status').textContent;
 `,{configured:false,live:true});
 assert.deepEqual(r.loading,['',true,true]);assert.equal(r.status,'No health checks yet.');
});
test('health retry clears error after recovery and retains last-known sources',()=>{
 const r=fullUI(`${wait}const original=window.fetch;let failing=true;window.fetch=(url,options)=>url==='/api/health'&&failing?Promise.reject(Error('Offline')):original(url,options);
 $('open-library-health').click();await until(()=>$('health-status').textContent);result.failure=$('health-status').textContent;
 failing=false;$('health-check').click();await until(()=>$('health-sources').children.length);result.recovered=$('health-status').textContent;$('health-close').click();await pause(60);failing=true;$('open-library-health').click();await until(()=>$('health-status').textContent);result.cached=$('health-sources').children.length;result.stale=$('health-status').textContent;
 `,{configured:false,live:true});
 assert.match(r.failure,/health|Offline/);assert.equal(r.recovered,'');assert.equal(r.cached,2);assert.match(r.stale,/out of date/);
});
test('application log filters cannot resurrect previous logs after a failed reload',()=>{
 const r=fullUI(`${wait}const original=window.fetch;let failing=false;window.fetch=(url,options)=>url==='/api/logs'?(failing?Promise.reject(Error('Offline')):Promise.resolve(new Response('2026 [system] Previous snapshot'))):original(url,options);
 $('view-logs').click();await until(()=>$('logs-content').textContent);$('logs-close').click();await pause(60);failing=true;$('view-logs').click();await until(()=>$('logs-status').textContent.includes('Could not'));$('logs-filter-system').click();$('logs-filter-system').click();result.content=$('logs-content').textContent;result.disabled=[$('logs-copy').disabled,$('logs-download').disabled];
 `,{configured:false,live:true});
 assert.equal(r.content,'');assert.deepEqual(r.disabled,[true,true]);
});
test('export requests one Guardian approval for the selection and preserves the draft on cancellation',()=>{
 const r=fullUI(`
  profileState.hasProfileData=true;
  $('build-info').click();await pause(80);$('export-library-data').click();await pause(80);
  $('backup-key-generate').click();$('export-confirm').click();await pause(40);
  result.prompt=[$('pin-dialog').open,$('pin-entry').getAttribute('aria-label'),$('pin-action-label').textContent];
  $('pin-cancel').click();await pause(40);
  result.kept=[$('export-dialog').open,!!$('export-profile-key').value,$('export-confirm').disabled];
  $('export-profiles').click();$('export-confirm').click();await pause(40);
  result.library=[$('pin-dialog').open,$('pin-action-label').textContent];
  result.sent=requests.some(x=>x.url.startsWith('/api/library-backup'));
 `,{configured:true,withProfiles:true,profilesEnabled:true,rules:{export:{mode:'guardian'}},live:true});
 assert.deepEqual(r.prompt.slice(0,2),[true,'4-digit Guardian PIN']);assert.match(r.prompt[2],/Family Controls/);
 assert.deepEqual(r.kept,[true,true,false]);assert.equal(r.library[0],true);assert.doesNotMatch(r.library[1],/Family Controls/);
 assert.equal(r.sent,false);
});

test('only an explicit, acknowledged opt-out sends a plaintext profile export',()=>{
 const r=fullUI(`
  profileState.hasProfileData=true;
  profileState.backupRequiresPassphrase=false;
  $('build-info').click();await pause(80);$('export-library-data').click();await pause(80);
  // When Family Profiles are disabled, export-profiles starts unchecked by default (#249).
  result.defaultUnchecked=$('export-profiles').checked;
  $('export-profiles').click();
  const skip=$('export-skip-key'),ack=$('export-unprotected-ack'),warning=$('export-unprotected-option');
  result.initial=[skip.checked,$('export-skip-option').hidden,warning.hidden,$('export-profile-key-field').hidden];
  const original=window.fetch, exports=[];
  window.fetch=(url,options)=>{if(!url.startsWith('/api/library-backup'))return original(url,options);exports.push([url,!!options.headers['X-GameShelf-Backup-Key']]);return Promise.resolve(new Response('fixture',{status:400}));};
  $('export-confirm').click();await pause(20);
  result.blank=[exports.length,document.activeElement.id];
  skip.click();
  result.skipped=[warning.hidden,$('export-profile-key-field').hidden,ack.checked];
  $('export-confirm').click();await pause(20);
  result.unconfirmed=[exports.length,document.activeElement.id];
  ack.click();$('export-confirm').click();await pause(30);
  skip.click();result.reset=[warning.hidden,ack.checked];
  $('backup-key-generate').click();$('export-confirm').click();await pause(30);
  result.exports=exports;
 `,{configured:false,withProfiles:true,profilesEnabled:false,live:true});
 assert.equal(r.defaultUnchecked,false);
 assert.deepEqual(r.initial,[false,false,true,false]);
 assert.deepEqual(r.blank,[0,'export-profile-key']);
 assert.deepEqual(r.skipped,[false,true,false]);
 assert.deepEqual(r.unconfirmed,[0,'export-unprotected-ack']);
 assert.deepEqual(r.reset,[true,false]);
 assert.equal(r.exports.length,2);
 assert.match(r.exports[0][0],/unprotected=1/);assert.equal(r.exports[0][1],false);
 assert.doesNotMatch(r.exports[1][0],/unprotected/);assert.equal(r.exports[1][1],true);
});

test('restore submits an unencrypted profile backup without requiring a passphrase',()=>{
 const r=fullUI(`${wait}const original=window.fetch;let applies=0;window.fetch=(url,options)=>url.startsWith('/api/library-restore')?(url.includes('apply=1')?(applies++,Promise.resolve(new Response('Intentional fixture rejection',{status:400}))):Promise.resolve(new Response(JSON.stringify({sha256:'fixture',state:false,settings:false,covers:0,profiles:true})))):original(url,options);
 $('open-library-restore').click();const files=new DataTransfer();files.items.add(new File(['fixture'],'backup.zip',{type:'application/zip'}));$('restore-file').files=files.files;$('restore-file').dispatchEvent(new Event('change'));await until(()=>!$('restore-preview').hidden);$('restore-ack').click();$('restore-apply').click();await until(()=>$('notification-text').textContent.includes('Intentional fixture rejection'));result.applies=applies;result.inline=!!$('restore-status');result.status=$('notification-text').textContent;result.popover=$('notification-banner').matches(':popover-open');result.errorToast=$('notification-banner').classList.contains('gs-notification-error');
 `,{configured:false,live:true});
 assert.equal(r.applies,1);assert.equal(r.inline,false);assert.match(r.status,/Intentional fixture rejection/);assert.equal(r.popover,true);assert.equal(r.errorToast,true);
});

test('restore file control stays clipped and has visible keyboard focus at narrow widths',()=>{
 const r=fullUI(`$('open-library-restore').click();await pause();result.palettes=[];
 for(const theme of ['classic','light','dark','retro','neon','cartridge','cosmos','ion','rose','midnight','lattice','rain','storm','autumn','spring','summer','winter']){
 document.documentElement.dataset.theme=theme;const d=$('restore-dialog'),input=$('restore-file');input.focus();result.palettes.push({theme,overflow:d.scrollWidth>d.clientWidth+1,width:input.getBoundingClientRect().width,outline:getComputedStyle(input.parentElement).outlineWidth});
 }`,{configured:false,width:320,live:true});
 for(const row of r.palettes){assert.equal(row.overflow,false,JSON.stringify(row));assert.equal(row.width,1);assert.equal(row.outline,'2px');}
});


test('validation rejects decimal recent-days, blank refresh interval, and unblocks disabled log size while hiding export unencrypted consent when profiles are excluded',()=>{
 const r=fullUI(`
  await loadGames();await pause(60);
  $('build-info').click();await pause(30);$('settings-advanced').click();await pause(30);
  $('open-recent-settings').click();await pause(20);
  $('recent-days').value='3.5';$('recent-settings-save').click();
  result.recentDecimalOpen=$('recent-settings-dialog').open;result.recentDecimalStatus=$('recent-settings-status').textContent;
  $('recent-days').value='14';$('recent-settings-save').click();
  result.recentValidClosed=!$('recent-settings-dialog').open;result.recentStored=localStorage.getItem('gameshelf:recent-days');
  $('open-library-manager').click();await pause(20);$('open-refresh-settings').click();await pause(20);
  const putsBefore=requests.filter(x=>x.url==='/api/server-settings'&&x.method==='PUT').length;
  $('server-refresh-interval').value='';$('refresh-settings-save').click();await pause(40);
  result.refreshBlankOpen=$('refresh-settings-dialog').open;
  result.refreshBlankStatus=$('refresh-settings-status').textContent;
  result.refreshBlankPuts=requests.filter(x=>x.url==='/api/server-settings'&&x.method==='PUT').length-putsBefore;
  $('refresh-settings-close').click();$('library-manager-dialog').close();await pause(20);
  $('configure-logs').click();await pause(30);
  $('log-override-size').checked=true;$('log-override-size').dispatchEvent(new Event('change'));
  $('log-size').value='0';
  $('log-override-size').checked=false;$('log-override-size').dispatchEvent(new Event('change'));
  $('log-config-save').click();await pause(60);
  result.disabledSizeSaved=!$('log-config-dialog').open;
  result.disabledSizeMB=config.logOptions?.sizeMB;
  profileState.profiles=[{id:'p1',nickname:'Alex',roles:['adult']}];
  $('export-library-data').click();await pause(60);
  result.skipHidden=$('export-skip-option').hidden;
  result.unprotectedShownWithProfiles=!$('export-unprotected-option').hidden&&getComputedStyle($('export-unprotected-option')).display!=='none';
  $('export-profiles').checked=false;$('export-profiles').dispatchEvent(new Event('change'));
  result.unprotectedHiddenWithoutProfiles=$('export-unprotected-option').hidden&&getComputedStyle($('export-unprotected-option')).display==='none';
 `,{configured:false,withProfiles:true,profilesEnabled:true,live:true});
 assert.equal(r.recentDecimalOpen,true);assert.match(r.recentDecimalStatus,/1–3650/);
 assert.equal(r.recentValidClosed,true);assert.equal(r.recentStored,'14');
 assert.equal(r.refreshBlankOpen,true);assert.match(r.refreshBlankStatus,/0–8760/);assert.equal(r.refreshBlankPuts,0);
 assert.equal(r.disabledSizeSaved,true);assert.equal(r.disabledSizeMB,10);
 assert.equal(r.skipHidden,true);assert.equal(r.unprotectedShownWithProfiles,false);assert.equal(r.unprotectedHiddenWithoutProfiles,true);
});

test('focus outlines, tour focus transitions/return, uppercase protocol detection, source-status focus preservation, log empty-filter message, and link rel hold',()=>{
 for(const motion of [0,1.1]){
  const tour=fullUI(`
   await loadGames();await pause(60);
   $('build-info').click();await pause(40);$('show-tour').click();await pause(${motion?450:60});
   result.openFocus=document.activeElement?.id;
   $('tour-next').click();await pause(${motion?450:60});
   result.stepFocus=document.activeElement?.id;
   let guard=20;while($('tour-dialog').open&&guard-->0){$('tour-next').click();await pause(${motion?350:30});}
   await pause(${motion?250:40});
   result.endFocus=document.activeElement?.id;
  `,{configured:false,live:true,motion});
  assert.equal(tour.openFocus,'tour-next',`motion=${motion}`);
  assert.equal(tour.stepFocus,'tour-next',`motion=${motion}`);
  assert.equal(tour.endFocus,'build-info',`motion=${motion}`);
 }
 const r=fullUI(`
  const origFetch=window.fetch;
  window.fetch=async(input,opts)=>{
   const url=typeof input==='string'?input:input?.url||'';
   if(url==='/api/logs')return new Response('2026-12-10 [system] Started',{status:200});
   if(url==='/api/source-status')return new Response(JSON.stringify({busy:false,sources:[{id:'s1',state:'healthy'}]}),{status:200,headers:{'Content-Type':'application/json'}});
   return origFetch(input,opts);
  };
  await loadGames();await pause(60);
  result.badLinks=[...document.querySelectorAll('a[target="_blank"]')].filter(a=>!((a.rel||'').includes('noopener')&&(a.rel||'').includes('noreferrer'))).length;
  result.deadMobileControls=[Boolean($('game-details-favorite-mobile')),Boolean($('game-details-files-mobile'))];
  $('build-info').click();await pause(30);$('settings-advanced').click();await pause(30);
  $('view-logs').click();await pause(60);
  $('logs-copy').focus();result.logIconOutline=getComputedStyle($('logs-copy')).outlineWidth;
  for(const inp of document.querySelectorAll('#logs-filters input')){inp.checked=false;inp.dispatchEvent(new Event('change'));}
  result.allUncheckedStatus=$('logs-status').textContent;
  $('logs-close').click();await pause(30);
  $('open-family-controls').click();await pause(30);$('family-configure').disabled=false;$('family-configure').click();await pause(40);
  const famSel=document.querySelector('#family-rules select');famSel.focus();result.familySelectOutline=getComputedStyle(famSel).outlineWidth;
  $('family-close').click();$('family-controls-close').click();await pause(30);
  $('open-library-manager').click();await pause(30);$('open-server-settings').click();await pause(30);
  const editBtn=document.querySelector('#server-source-list .gs-source-icon');editBtn.focus();
  await window.GameShelfSetup.watchScan();await pause(40);
  result.sourceFocusKept=editBtn.isConnected&&document.activeElement===editBtn;
  $('server-add-network').click();await pause(30);
  $('network-protocol').value='smb';$('network-url').value='HTTPS://nas.local/webdav/games';$('network-url').dispatchEvent(new Event('input',{bubbles:true}));
  result.upperProtocol=$('network-protocol').value;
 `,{configured:false,live:true});
 assert.equal(r.badLinks,0);
 assert.deepEqual(r.deadMobileControls,[false,false]);
 assert.equal(r.logIconOutline,'2px');
 assert.match(r.allUncheckedStatus,/unchecked|select at least one/i);
 assert.equal(r.familySelectOutline,'2px');
 assert.equal(r.sourceFocusKept,true);
 assert.equal(r.upperProtocol,'webdav');
});

test('invalid Recently Added and Refresh Interval saves focus the invalid field with associated error feedback and recover cleanly',()=>{
 const r=fullUI(`${wait}
  const waitClose=dlg=>dlg.open?new Promise(resolve=>dlg.addEventListener('close',resolve,{once:true})):Promise.resolve();
  await loadGames();
  await until(()=>$('build-info'));
  $('build-info').click();await until(()=>$('settings-dialog').open);
  $('settings-advanced').click();
  await until(()=>$('open-recent-settings').getClientRects().length>0);
  $('open-recent-settings').focus();$('open-recent-settings').click();
  await until(()=>$('recent-settings-dialog').open);

  $('recent-days').value='3.5';
  $('recent-settings-save').dispatchEvent(new PointerEvent('pointerdown',{bubbles:true}));
  $('recent-settings-save').click();
  result.recentPointer={
   activeId:document.activeElement?.id,
   focusVisible:$('recent-days').matches(':focus-visible'),
   outline:getComputedStyle($('recent-days')).outlineWidth,
   ariaInvalid:$('recent-days').getAttribute('aria-invalid'),
   ariaDescribedby:$('recent-days').getAttribute('aria-describedby'),
   ariaErrormessage:$('recent-days').getAttribute('aria-errormessage'),
   role:$('recent-settings-status').getAttribute('role'),
   status:$('recent-settings-status').textContent,
   open:$('recent-settings-dialog').open
  };

  $('recent-days').value='0';
  $('recent-days').dispatchEvent(new Event('input',{bubbles:true}));
  result.recentCleared={invalid:$('recent-days').getAttribute('aria-invalid'),describedBy:$('recent-days').getAttribute('aria-describedby'),status:$('recent-settings-status').textContent};
  $('recent-settings-save').focus();
  $('recent-settings-save').dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',bubbles:true}));
  $('recent-settings-save').click();
  result.recentKeyboardZero={activeId:document.activeElement?.id,invalid:$('recent-days').getAttribute('aria-invalid'),status:$('recent-settings-status').textContent};

  $('recent-days').value='3651';
  $('recent-days').dispatchEvent(new Event('input',{bubbles:true}));
  $('recent-days').dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',bubbles:true}));
  result.recentOverMax={activeId:document.activeElement?.id,invalid:$('recent-days').getAttribute('aria-invalid'),open:$('recent-settings-dialog').open};

  const recentClosed=waitClose($('recent-settings-dialog'));
  $('recent-days').value='14';
  $('recent-days').dispatchEvent(new Event('input',{bubbles:true}));
  $('recent-days').dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',bubbles:true}));
  await recentClosed;
  result.recentRecovered={stored:localStorage.getItem('gameshelf:recent-days'),returnFocus:document.activeElement?.id,invalid:$('recent-days').getAttribute('aria-invalid')};

  $('open-library-manager').click();await until(()=>$('library-manager-dialog').open);
  $('open-refresh-settings').focus();$('open-refresh-settings').click();
  await until(()=>$('refresh-settings-dialog').open);
  const putsBefore=requests.filter(x=>x.url==='/api/server-settings'&&x.method==='PUT').length;

  $('server-refresh-interval').value='';
  $('refresh-settings-save').dispatchEvent(new PointerEvent('pointerdown',{bubbles:true}));
  $('refresh-settings-save').click();
  result.refreshPointer={
   activeId:document.activeElement?.id,
   focusVisible:$('server-refresh-interval').matches(':focus-visible'),
   outline:getComputedStyle($('server-refresh-interval')).outlineWidth,
   ariaInvalid:$('server-refresh-interval').getAttribute('aria-invalid'),
   ariaDescribedby:$('server-refresh-interval').getAttribute('aria-describedby'),
   ariaErrormessage:$('server-refresh-interval').getAttribute('aria-errormessage'),
   role:$('refresh-settings-status').getAttribute('role'),
   status:$('refresh-settings-status').textContent,
   nested:[$('settings-dialog').open,$('library-manager-dialog').open,$('refresh-settings-dialog').open]
  };

  $('server-refresh-interval').value='8761';
  $('server-refresh-interval').dispatchEvent(new Event('input',{bubbles:true}));
  result.refreshCleared={invalid:$('server-refresh-interval').getAttribute('aria-invalid'),describedBy:$('server-refresh-interval').getAttribute('aria-describedby'),status:$('refresh-settings-status').textContent};
  $('refresh-settings-save').focus();
  $('refresh-settings-save').dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',bubbles:true}));
  $('refresh-settings-save').click();
  result.refreshKeyboardOverMax={activeId:document.activeElement?.id,invalid:$('server-refresh-interval').getAttribute('aria-invalid'),puts:requests.filter(x=>x.url==='/api/server-settings'&&x.method==='PUT').length-putsBefore};

  const origFetch=window.fetch;
  let rejectOnce=true;
  window.fetch=async(url,opts)=>{
   if(url==='/api/server-settings'&&opts?.method==='PUT'&&rejectOnce){
    rejectOnce=false;
    return new Response('refresh interval must be a positive number of hours or 0',{status:400});
   }
   return origFetch(url,opts);
  };
  $('server-refresh-interval').value='24';
  $('server-refresh-interval').dispatchEvent(new Event('input',{bubbles:true}));
  $('refresh-settings-save').focus();$('refresh-settings-save').click();
  await until(()=>$('refresh-settings-status').textContent.includes('Could not save')&&!$('refresh-settings-save').disabled);
  result.refreshServerError={activeId:document.activeElement?.id,invalid:$('server-refresh-interval').getAttribute('aria-invalid'),describedBy:$('server-refresh-interval').getAttribute('aria-describedby'),status:$('refresh-settings-status').textContent};

  const refreshClosed=waitClose($('refresh-settings-dialog'));
  $('server-refresh-interval').value='0';
  $('server-refresh-interval').dispatchEvent(new Event('input',{bubbles:true}));
  $('refresh-settings-save').click();
  await refreshClosed;
  result.refreshZeroSaved={interval:config.refreshInterval,returnFocus:document.activeElement?.id,invalid:$('server-refresh-interval').getAttribute('aria-invalid'),describedBy:$('server-refresh-interval').getAttribute('aria-describedby')};
  $('open-refresh-settings').click();await until(()=>$('refresh-settings-dialog').open);
  result.refreshZeroReopened=$('server-refresh-interval').value;
 `,{configured:false,live:true});
 assert.equal(r.recentPointer.activeId,'recent-days');
 assert.equal(r.recentPointer.focusVisible,true);
 assert.equal(r.recentPointer.outline,'2px');
 assert.equal(r.recentPointer.ariaInvalid,'true');
 assert.equal(r.recentPointer.ariaDescribedby,'recent-settings-status');
 assert.equal(r.recentPointer.ariaErrormessage,'recent-settings-status');
 assert.equal(r.recentPointer.role,'alert');
 assert.match(r.recentPointer.status,/1–3650/);
 assert.equal(r.recentPointer.open,true);
 assert.deepEqual(r.recentCleared,{invalid:null,describedBy:null,status:''});
 assert.equal(r.recentKeyboardZero.activeId,'recent-days');
 assert.equal(r.recentKeyboardZero.invalid,'true');
 assert.match(r.recentKeyboardZero.status,/1–3650/);
 assert.equal(r.recentOverMax.activeId,'recent-days');
 assert.equal(r.recentOverMax.invalid,'true');
 assert.equal(r.recentOverMax.open,true);
 assert.deepEqual(r.recentRecovered,{stored:'14',returnFocus:'open-recent-settings',invalid:null});
 assert.equal(r.refreshPointer.activeId,'server-refresh-interval');
 assert.equal(r.refreshPointer.focusVisible,true);
 assert.equal(r.refreshPointer.outline,'2px');
 assert.equal(r.refreshPointer.ariaInvalid,'true');
 assert.equal(r.refreshPointer.ariaDescribedby,'refresh-settings-status refresh-settings-help');
 assert.equal(r.refreshPointer.ariaErrormessage,'refresh-settings-status');
 assert.equal(r.refreshPointer.role,'alert');
 assert.match(r.refreshPointer.status,/0–8760/);
 assert.deepEqual(r.refreshPointer.nested,[true,true,true]);
 assert.deepEqual(r.refreshCleared,{invalid:null,describedBy:'refresh-settings-help',status:''});
 assert.deepEqual(r.refreshKeyboardOverMax,{activeId:'server-refresh-interval',invalid:'true',puts:0});
 assert.equal(r.refreshServerError.activeId,'server-refresh-interval');
 assert.equal(r.refreshServerError.invalid,'true');
 assert.equal(r.refreshServerError.describedBy,'refresh-settings-status refresh-settings-help');
 assert.match(r.refreshServerError.status,/Could not save interval/);
 assert.deepEqual(r.refreshZeroSaved,{interval:'0',returnFocus:'open-refresh-settings',invalid:null,describedBy:'refresh-settings-help'});
 assert.equal(r.refreshZeroReopened,'0');

 for(const motion of [0,1.1]){
  const nested=fullUI(`${wait}
   const waitClose=dlg=>dlg.open?new Promise(resolve=>dlg.addEventListener('close',resolve,{once:true})):Promise.resolve();
   await loadGames();
   await until(()=>$('build-info'));
   $('build-info').click();await until(()=>$('settings-dialog').open);
   $('settings-advanced').click();
   await until(()=>$('open-library-manager').getClientRects().length>0);
   $('open-library-manager').click();await until(()=>$('library-manager-dialog').open);
   $('open-refresh-settings').focus();$('open-refresh-settings').click();
   await until(()=>$('pin-dialog').open);
   const pinDone=waitClose($('pin-dialog'));
   $('pin-entry').value='7392';$('pin-form').requestSubmit();
   await pinDone;
   await until(()=>$('refresh-settings-dialog').open);

   const origFetch=window.fetch;
   let mode='cancel',rejectLate;
   window.fetch=async(url,opts)=>{
    if(url==='/api/server-settings'&&opts?.method==='PUT'){
     if(mode==='cancel'){openModal($('favorite-dialog'));$('favorite-dialog').close();return new Response('Action cancelled.',{status:403});}
     if(mode==='reject'){openModal($('favorite-dialog'));$('favorite-dialog').close();return new Response('refresh interval must be a positive number of hours or 0',{status:400});}
     if(mode==='late'){return new Promise((_,reject)=>{rejectLate=reject;});}
    }
    return origFetch(url,opts);
   };

   $('server-refresh-interval').value='48';
   $('refresh-settings-save').focus();$('refresh-settings-save').click();
   await until(()=>!$('favorite-dialog').open&&!$('refresh-settings-save').disabled&&document.activeElement?.id==='refresh-settings-save');
   result.cancelled={activeId:document.activeElement?.id,invalid:$('server-refresh-interval').getAttribute('aria-invalid'),status:$('refresh-settings-status').textContent,open:$('refresh-settings-dialog').open};

   mode='reject';
   $('refresh-settings-save').focus();$('refresh-settings-save').click();
   await until(()=>!$('favorite-dialog').open&&$('refresh-settings-status').textContent.includes('Could not save')&&document.activeElement?.id==='server-refresh-interval');
   result.rejected={activeId:document.activeElement?.id,invalid:$('server-refresh-interval').getAttribute('aria-invalid')};

   mode='late';
   $('server-refresh-interval').value='24';
   $('server-refresh-interval').dispatchEvent(new Event('input',{bubbles:true}));
   $('refresh-settings-save').click();
   await until(()=>typeof rejectLate==='function');
   const refreshClosed=waitClose($('refresh-settings-dialog'));
   $('refresh-settings-cancel').click();
   await refreshClosed;
   $('open-server-settings').focus();
   rejectLate(new Error('Offline'));
   await Promise.resolve();await Promise.resolve();
   result.late={open:$('refresh-settings-dialog').open,activeId:document.activeElement?.id,invalid:$('server-refresh-interval').getAttribute('aria-invalid'),status:$('refresh-settings-status').textContent};
  `,{configured:true,rules:{refresh:{mode:'pin',hidden:false}},motion,live:true});
  assert.deepEqual(nested.cancelled,{activeId:'refresh-settings-save',invalid:null,status:'',open:true},`motion=${motion}`);
  assert.deepEqual(nested.rejected,{activeId:'server-refresh-interval',invalid:'true'},`motion=${motion}`);
  assert.deepEqual(nested.late,{open:false,activeId:'open-server-settings',invalid:null,status:''},`motion=${motion}`);
 }
});

test('invalid Recently Added and Refresh Interval fields stay visible in scrolled narrow and scaled dialogs across themes',()=>{
 for(const [width,height] of [[320,240],[390,280],[1280,1000]]){
  const r=fullUI(`${wait}
   const waitClose=dlg=>dlg.open?new Promise(resolve=>dlg.addEventListener('close',resolve,{once:true})):Promise.resolve();
   const check=(input,dlg)=>{
    const ir=input.getBoundingClientRect(),dr=dlg.getBoundingClientRect();
    return {
     activeId:document.activeElement?.id,
     scrollable:dlg.scrollHeight>dlg.clientHeight,
     inDialog:ir.top>=dr.top-1&&ir.bottom<=dr.bottom+1&&ir.left>=dr.left-1&&ir.right<=dr.right+1,
     inViewport:ir.top>=-1&&ir.bottom<=window.innerHeight+1&&ir.left>=-1&&ir.right<=window.innerWidth+1,
     noHorizOverflow:dlg.scrollWidth<=dlg.clientWidth+1,
     outlineStyle:getComputedStyle(input).outlineStyle,
     outlineWidth:parseFloat(getComputedStyle(input).outlineWidth),
     outlineOffset:parseFloat(getComputedStyle(input).outlineOffset)
    };
   };
   await loadGames();await until(()=>$('build-info'));
   $('build-info').click();await until(()=>$('settings-dialog').open);
   $('settings-advanced').click();
   await until(()=>$('open-recent-settings').getClientRects().length>0);
   result.scales=[];
   for(const scale of ['0.75','1','1.25','1.5']){
    document.documentElement.style.setProperty('--ui-scale',scale);
    $('open-recent-settings').click();await until(()=>$('recent-settings-dialog').open);
    const rd=$('recent-settings-dialog'),ri=$('recent-days');
    ri.value='0';rd.scrollTop=rd.scrollHeight;
    $('recent-settings-save').focus({preventScroll:true});$('recent-settings-save').click();
    const recent=check(ri,rd);
    const rdClosed=waitClose(rd);$('recent-settings-close').click();await rdClosed;

    $('open-library-manager').click();await until(()=>$('library-manager-dialog').open);
    $('open-refresh-settings').click();await until(()=>$('refresh-settings-dialog').open);
    const fd=$('refresh-settings-dialog'),fi=$('server-refresh-interval');
    fi.value='-1';fd.scrollTop=fd.scrollHeight;
    $('refresh-settings-save').focus({preventScroll:true});$('refresh-settings-save').click();
    const refresh=check(fi,fd);
    const fdClosed=waitClose(fd);$('refresh-settings-close').click();await fdClosed;
    const lmClosed=waitClose($('library-manager-dialog'));$('library-manager-close').click();await lmClosed;
    result.scales.push({scale,recent,refresh});
   }
  `,{configured:false,width,height,live:true});
  for(const row of r.scales){
   assert.equal(row.recent.activeId,'recent-days',`${width}x${height} scale=${row.scale}`);
   assert.equal(row.recent.inDialog,true,`${width}x${height} scale=${row.scale}`);
   assert.equal(row.recent.inViewport,true,`${width}x${height} scale=${row.scale}`);
   assert.equal(row.recent.noHorizOverflow,true,`${width}x${height} scale=${row.scale}`);
   assert.equal(row.recent.outlineStyle,'solid',`${width}x${height} scale=${row.scale}`);
   assert.ok(row.recent.outlineWidth>=1,`${width}x${height} scale=${row.scale} outline=${row.recent.outlineWidth}`);
   assert.ok(row.recent.outlineOffset<=-1,`${width}x${height} scale=${row.scale} offset=${row.recent.outlineOffset}`);
   assert.equal(row.refresh.activeId,'server-refresh-interval',`${width}x${height} scale=${row.scale}`);
   assert.equal(row.refresh.inDialog,true,`${width}x${height} scale=${row.scale}`);
   assert.equal(row.refresh.inViewport,true,`${width}x${height} scale=${row.scale}`);
   assert.equal(row.refresh.noHorizOverflow,true,`${width}x${height} scale=${row.scale}`);
   assert.equal(row.refresh.outlineStyle,'solid',`${width}x${height} scale=${row.scale}`);
   assert.ok(row.refresh.outlineWidth>=1,`${width}x${height} scale=${row.scale} outline=${row.refresh.outlineWidth}`);
   assert.ok(row.refresh.outlineOffset<=-1,`${width}x${height} scale=${row.scale} offset=${row.refresh.outlineOffset}`);
  }
  if(width<=390){
   assert.ok(r.scales.some(row=>row.refresh.scrollable),`expected scrollable short dialog at ${width}x${height}`);
  }
 }

 const themes=fullUI(`${wait}
  const waitClose=dlg=>dlg.open?new Promise(resolve=>dlg.addEventListener('close',resolve,{once:true})):Promise.resolve();
  await loadGames();await until(()=>$('build-info'));
  $('build-info').click();await until(()=>$('settings-dialog').open);
  $('settings-advanced').click();
  await until(()=>$('open-recent-settings').getClientRects().length>0);
  const palettes=['classic','light','dark','retro','neon','cartridge','cosmos','ion','rose','midnight','lattice','rain','storm','autumn','spring','summer','winter'];
  result.palettes=[];
  $('open-recent-settings').click();await until(()=>$('recent-settings-dialog').open);
  $('recent-days').value='0';$('recent-settings-save').click();
  for(const theme of palettes){
   document.documentElement.dataset.theme=theme;
   result.palettes.push({dialog:'recent',theme,active:document.activeElement?.id==='recent-days',outline:getComputedStyle($('recent-days')).outlineWidth,offset:getComputedStyle($('recent-days')).outlineOffset,overflow:$('recent-settings-dialog').scrollWidth>$('recent-settings-dialog').clientWidth+1});
  }
  const rdClosed=waitClose($('recent-settings-dialog'));$('recent-settings-close').click();await rdClosed;
  $('open-library-manager').click();await until(()=>$('library-manager-dialog').open);
  $('open-refresh-settings').click();await until(()=>$('refresh-settings-dialog').open);
  $('server-refresh-interval').value='';$('refresh-settings-save').click();
  for(const theme of palettes){
   document.documentElement.dataset.theme=theme;
   result.palettes.push({dialog:'refresh',theme,active:document.activeElement?.id==='server-refresh-interval',outline:getComputedStyle($('server-refresh-interval')).outlineWidth,offset:getComputedStyle($('server-refresh-interval')).outlineOffset,overflow:$('refresh-settings-dialog').scrollWidth>$('refresh-settings-dialog').clientWidth+1});
  }
 `,{configured:false,width:320,live:true});
 for(const row of themes.palettes){
  assert.equal(row.active,true,JSON.stringify(row));
  assert.equal(row.outline,'2px',JSON.stringify(row));
  assert.equal(row.offset,'-2px',JSON.stringify(row));
  assert.equal(row.overflow,false,JSON.stringify(row));
 }
});

test('export passphrase copy shows checkmark and toast feedback, handles clipboard fallback/failure, and centers balanced requirements',()=>{
 for(const width of [320,390,1280]){
  const r=fullUI(`${wait}
   profileState.hasProfileData=true;
   $('build-info').click();await until(()=>$('settings-dialog').open);
   $('export-library-data').click();await until(()=>$('export-dialog').open&&!$('export-profile-key-field').hidden);
   const copy=$('backup-key-copy'),field=$('export-profile-key'),reqs=$('backup-key-requirements');
   // Empty passphrase produces error toast and no copied checkmark.
   copy.click();await until(()=>$('notification-text').textContent.includes('Enter or generate'));
   result.empty={copied:copy.classList.contains('is-copied'),error:$('notification-banner').classList.contains('gs-notification-error'),popover:$('notification-banner').matches(':popover-open')};
   // Generate passphrase and copy via navigator.clipboard.writeText.
   $('backup-key-generate').click();
   let written='';
   Object.defineProperty(navigator,'clipboard',{configurable:true,value:{writeText:async text=>{written=text;}}});
   copy.click();await until(()=>copy.classList.contains('is-copied')&&$('notification-text').textContent==='Backup Passphrase copied.');
   result.copied={written:written===field.value,isCopied:copy.classList.contains('is-copied'),ariaLabel:copy.getAttribute('aria-label'),checkOpacity:getComputedStyle(copy.querySelector('.gs-copy-check')).opacity,popover:$('notification-banner').matches(':popover-open')};
   // Editing clears copied state; total clipboard failure shows error toast without checkmark.
   field.value=field.value+'1';field.dispatchEvent(new Event('input'));
   result.clearedAfterEdit=!copy.classList.contains('is-copied');
   Object.defineProperty(navigator,'clipboard',{configurable:true,value:{writeText:async()=>{throw new Error('denied');}}});
   const origExec=document.execCommand;document.execCommand=()=>false;
   copy.click();await until(()=>$('notification-text').textContent.includes('Clipboard is unavailable'));
   result.failed={isCopied:copy.classList.contains('is-copied'),error:$('notification-banner').classList.contains('gs-notification-error'),popover:$('notification-banner').matches(':popover-open')};
   document.execCommand=origExec;
   // Check balanced centered requirements geometry.
   const inputRect=field.getBoundingClientRect(),items=[...reqs.children].map(li=>li.getBoundingClientRect());
   result.overflow=$('export-dialog').scrollWidth>$('export-dialog').clientWidth+1;
   result.fontSize=parseFloat(getComputedStyle(reqs).fontSize);
   result.items=items.map(b=>({left:b.left,right:b.right,top:b.top,bottom:b.bottom}));
   result.inputRect={left:inputRect.left,right:inputRect.right};
  `,{withProfiles:true,configured:false,width,live:true});
  assert.deepEqual(r.empty,{copied:false,error:true,popover:true},`width=${width}`);
  assert.equal(r.copied.written,true,`width=${width}`);
  assert.equal(r.copied.isCopied,true,`width=${width}`);
  assert.equal(r.copied.ariaLabel,'Passphrase copied',`width=${width}`);
  assert.equal(r.copied.checkOpacity,'1',`width=${width}`);
  assert.equal(r.copied.popover,true,`width=${width}`);
  assert.equal(r.clearedAfterEdit,true,`width=${width}`);
  assert.deepEqual(r.failed,{isCopied:false,error:true,popover:true},`width=${width}`);
  assert.equal(r.overflow,false,`width=${width}`);
  assert.equal(r.fontSize,12,`width=${width}`);
  if(width===1280){
   // Desktop: 3 items on row 1, 2 centered items on row 2, scrunched inward from the input edges.
   assert.ok(Math.abs(r.items[0].top-r.items[1].top)<1&&Math.abs(r.items[0].top-r.items[2].top)<1,JSON.stringify(r.items));
   assert.ok(Math.abs(r.items[3].top-r.items[4].top)<1&&r.items[3].top>r.items[0].top,JSON.stringify(r.items));
   const row1Mid=(r.items[0].left+r.items[2].right)/2;
   const row2Mid=(r.items[3].left+r.items[4].right)/2;
   const inputMid=(r.inputRect.left+r.inputRect.right)/2;
   assert.ok(Math.abs(row1Mid-inputMid)<4,JSON.stringify({row1Mid,inputMid}));
   assert.ok(Math.abs(row2Mid-inputMid)<4,JSON.stringify({row2Mid,inputMid}));
   assert.ok(r.items[0].left>r.inputRect.left+20&&r.items[2].right<r.inputRect.right-20,JSON.stringify({items:r.items,inputRect:r.inputRect}));
   assert.ok(r.items[3].left>r.items[0].left+20,JSON.stringify(r.items));
  }
 }
});

test('restore workflow routes rate-limit, invalid-backup, failure, and success notifications to top-layer toasts above the modal',()=>{
 const r=fullUI(`${wait}
  const origFetch=window.fetch;
  let previewMode='invalid',applyMode='ratelimit';
  window.fetch=async(url,options)=>{
   if(!url.startsWith('/api/library-restore'))return origFetch(url,options);
   if(!url.includes('apply=1')){
    if(previewMode==='invalid')return new Response('invalid ZIP archive',{status:400});
    return new Response(JSON.stringify({sha256:'sha-test',state:true,settings:false,covers:0,folderCoversSkipped:0,logsSkipped:false,profiles:true}),{status:200,headers:{'Content-Type':'application/json'}});
   }
   if(applyMode==='ratelimit')return new Response('Too many restore attempts. Wait one minute.',{status:429});
   if(applyMode==='passphrase')return new Response('Incorrect Backup Passphrase.',{status:400});
   return new Response(JSON.stringify({restored:true,restartRequired:false,requiresLogin:false}),{status:200,headers:{'Content-Type':'application/json'}});
  };
  $('open-library-restore').click();await until(()=>$('restore-dialog').open);
  result.inlineStatus=!!$('restore-status');
  const pickFile=name=>{const dt=new DataTransfer();dt.items.add(new File(['zip'],name,{type:'application/zip'}));$('restore-file').files=dt.files;$('restore-file').dispatchEvent(new Event('change'));};
  const snapToast=()=>{
   const b=$('notification-banner'),br=b.getBoundingClientRect(),dr=$('restore-dialog').getBoundingClientRect();
   return {
    text:$('notification-text').textContent,
    popover:b.matches(':popover-open'),
    role:b.getAttribute('role'),
    warning:b.classList.contains('gs-notification-warning'),
    error:b.classList.contains('gs-notification-error'),
    opacity:getComputedStyle(b).opacity,
    atTop:br.top>=0&&br.top<80&&br.width>0&&br.height>0,
    aboveDialog:br.top<dr.top||b.matches(':popover-open')
   };
  };
  // 1. Invalid backup preview error toast
  pickFile('broken.zip');
  await until(()=>$('notification-text').textContent.includes('invalid ZIP archive'));
  result.previewError=snapToast();
  // 2. Valid preview -> 429 rate-limit warning toast
  previewMode='valid';
  pickFile('valid.zip');
  await until(()=>!$('restore-preview').hidden);
  $('restore-ack').click();
  $('restore-apply').click();
  await until(()=>$('notification-text').textContent.includes('Too many restore attempts'));
  result.rateLimit=snapToast();
  // 3. Wrong passphrase error toast
  applyMode='passphrase';
  $('restore-profile-key').value='WrongPass1!';
  $('restore-apply').click();
  await until(()=>$('notification-text').textContent.includes('Incorrect Backup Passphrase'));
  result.wrongPassphrase=snapToast();
  // 4. Successful restore closes dialog and shows success toast
  applyMode='ok';
  $('restore-profiles').checked=false;$('restore-profiles').dispatchEvent(new Event('change'));
  $('restore-apply').click();
  await until(()=>!$('restore-dialog').open&&$('notification-text').textContent==='Library data restored.');
  result.success=snapToast();
 `,{configured:false,live:true});
 assert.equal(r.inlineStatus,false);
 assert.equal(r.previewError.popover,true);assert.equal(r.previewError.error,true);assert.equal(r.previewError.role,'alert');assert.equal(r.previewError.opacity,'1');assert.equal(r.previewError.atTop,true);
 assert.equal(r.rateLimit.popover,true);assert.equal(r.rateLimit.warning,true);assert.equal(r.rateLimit.role,'alert');assert.equal(r.rateLimit.opacity,'1');assert.equal(r.rateLimit.atTop,true);
 assert.equal(r.wrongPassphrase.popover,true);assert.equal(r.wrongPassphrase.error,true);assert.equal(r.wrongPassphrase.role,'alert');assert.equal(r.wrongPassphrase.opacity,'1');
 assert.equal(r.success.popover,true);assert.equal(r.success.error,false);assert.equal(r.success.warning,false);assert.equal(r.success.role,'status');assert.equal(r.success.opacity,'1');
});
