const {test}=require('node:test'),assert=require('node:assert/strict');
const {fullUI}=require('./browser-fixture.cjs');
const wait=`const until=async check=>{for(let i=0;i<80;i++){if(check())return;await pause(25);}throw Error('Timed out');};`;
test('health history clears old exports while loading and ignores dismissed failures',()=>{
 const r=fullUI(`${wait}
 $('open-library-health').click();await until(()=>$('health-sources').children.length);
 $('health-view-logs').click();await until(()=>$('health-history').textContent);$('health-logs-close').click();await pause(60);
 const original=window.fetch;let rejectOld,resolveNew;
 window.fetch=(url,options)=>url==='/api/health'?new Promise((resolve,reject)=>{rejectOld=reject;}):original(url,options);
 $('health-view-logs').click();await pause();result.loading=[$('health-history').textContent,$('health-logs-copy').disabled,$('health-logs-download').disabled];
 $('health-logs-close').click();await pause(60);
 window.fetch=(url,options)=>url==='/api/health'?new Promise(resolve=>resolveNew=resolve):original(url,options);
 $('health-view-logs').click();await pause();resolveNew(new Response(JSON.stringify({events:[]})));await until(()=>$('health-logs-status').textContent==='No health checks yet.');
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
