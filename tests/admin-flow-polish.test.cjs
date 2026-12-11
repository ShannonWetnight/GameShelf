const {test}=require('node:test'),assert=require('node:assert/strict');
const {fullUI}=require('./browser-fixture.cjs');
const wait=`const until=async check=>{for(let i=0;i<80;i++){if(check())return;await pause(25);}throw Error('Timed out');};`;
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
 failing=false;$('health-check').click();await until(()=>$('health-sources').children.length);result.recovered=$('health-status').textContent;$('health-close').click();await pause(60);failing=true;$('open-library-health').click();await until(()=>$('health-status').textContent);result.cached=$('health-sources').children.length;result.stale=$('health-summary').textContent;
 `,{configured:false,live:true});
 assert.match(r.failure,/health|Offline/);assert.equal(r.recovered,'');assert.equal(r.cached,2);assert.match(r.stale,/out of date/);
});
test('application log filters cannot resurrect previous logs after a failed reload',()=>{
 const r=fullUI(`${wait}const original=window.fetch;let failing=false;window.fetch=(url,options)=>url==='/api/logs'?(failing?Promise.reject(Error('Offline')):Promise.resolve(new Response('2026 [system] Previous snapshot'))):original(url,options);
 $('view-logs').click();await until(()=>$('logs-content').textContent);$('logs-close').click();await pause(60);failing=true;$('view-logs').click();await until(()=>$('logs-status').textContent.includes('Could not'));$('logs-filter-system').click();$('logs-filter-system').click();result.content=$('logs-content').textContent;result.disabled=[$('logs-copy').disabled,$('logs-download').disabled];
 `,{configured:false,live:true});
 assert.equal(r.content,'');assert.deepEqual(r.disabled,[true,true]);
});
test('restore submits an unencrypted profile backup without requiring a passphrase',()=>{
 const r=fullUI(`${wait}const original=window.fetch;let applies=0;window.fetch=(url,options)=>url.startsWith('/api/library-restore')?(url.includes('apply=1')?(applies++,Promise.resolve(new Response('Intentional fixture rejection',{status:400}))):Promise.resolve(new Response(JSON.stringify({sha256:'fixture',state:false,settings:false,covers:0,profiles:true})))):original(url,options);
 $('open-library-restore').click();const files=new DataTransfer();files.items.add(new File(['fixture'],'backup.zip',{type:'application/zip'}));$('restore-file').files=files.files;$('restore-file').dispatchEvent(new Event('change'));await until(()=>!$('restore-preview').hidden);$('restore-ack').click();$('restore-apply').click();await pause(100);result.applies=applies;result.status=$('restore-status').textContent;
 `,{configured:false,live:true});
 assert.equal(r.applies,1);assert.match(r.status,/Intentional fixture rejection/);
});

test('restore file control stays clipped and has visible keyboard focus at narrow widths',()=>{
 const r=fullUI(`$('open-library-restore').click();await pause();result.palettes=[];
 for(const theme of ['classic','light','dark','retro','neon','cartridge','cosmos','ion','rose','midnight','lattice','rain','storm','autumn']){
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
  result.unprotectedShownWithProfiles=!$('export-unprotected-option').hidden&&getComputedStyle($('export-unprotected-option')).display!=='none';
  $('export-profiles').checked=false;$('export-profiles').dispatchEvent(new Event('change'));
  result.unprotectedHiddenWithoutProfiles=$('export-unprotected-option').hidden&&getComputedStyle($('export-unprotected-option')).display==='none';
 `,{configured:false,withProfiles:true,profilesEnabled:true,live:true});
 assert.equal(r.recentDecimalOpen,true);assert.match(r.recentDecimalStatus,/1–3650/);
 assert.equal(r.recentValidClosed,true);assert.equal(r.recentStored,'14');
 assert.equal(r.refreshBlankOpen,true);assert.match(r.refreshBlankStatus,/0–8760/);assert.equal(r.refreshBlankPuts,0);
 assert.equal(r.disabledSizeSaved,true);assert.equal(r.disabledSizeMB,10);
 assert.equal(r.unprotectedShownWithProfiles,true);assert.equal(r.unprotectedHiddenWithoutProfiles,true);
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
