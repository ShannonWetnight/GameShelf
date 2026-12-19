const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),{spawnSync}=require('node:child_process'),{pathToFileURL}=require('node:url');
const root=path.resolve(__dirname,'..'),chrome=process.env.CHROME_BIN||(process.platform==='win32'?'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe':'google-chrome');
const {fullUI}=require('./browser-fixture.cjs');
test('family policy greys actions, explains disabled controls with themed tooltips, hides settings, and unlocks the intended cover action only',()=>{
 const r=fullUI(`
 result.loaded=document.querySelectorAll('.gs-card').length;const favorite=document.querySelector('.gs-favorite-star'),favoriteRect=favorite.getBoundingClientRect();result.disabled=favorite.inert||favorite.disabled;
 document.dispatchEvent(new PointerEvent('pointermove',{bubbles:true,clientX:favoriteRect.left+favoriteRect.width/2,clientY:favoriteRect.top+favoriteRect.height/2}));await pause(220);result.tooltipVisible=$('app-tooltip').matches(':popover-open');result.tooltipText=$('app-tooltip').textContent;document.dispatchEvent(new PointerEvent('pointermove',{bubbles:true,clientX:0,clientY:0}));
 result.hidden=$('open-server-settings').closest('.gs-settings-backup').classList.contains('gs-access-hidden');
 document.querySelector('.gs-card-info').click();$('edit-game-cover').click();await pause();result.prompt=$('pin-dialog').open;result.editorClosed=!$('cover-editor-dialog').open;
 $('pin-entry').value='0000';$('pin-form').dispatchEvent(new Event('submit',{cancelable:true}));await pause();result.wrong=$('notification-text').textContent;result.errorBanner=$('notification-banner').classList.contains('gs-notification-error');
 $('pin-entry').value='7392';$('pin-remember').checked=true;$('pin-form').dispatchEvent(new Event('submit',{cancelable:true}));await pause(120);result.editor=$('cover-editor-dialog').open;result.parent=$('game-details-dialog').open;result.scopes=Object.keys(accessState.grants);result.stretchMoved=$('cover-editor-dialog').contains($('game-cover-stretch'));
 $('game-cover-stretch').click();await pause();result.enabled=$('game-cover-stretch').getAttribute('aria-pressed');result.slash=$('game-cover-stretch').querySelector('.gs-stretch-slash')!==null;
 `,{rules:{favoriteAdd:{mode:'disable',hidden:false},sources:{mode:'allow',hidden:true},covers:{mode:'pin',hidden:false}}});
 assert.equal(r.loaded,1);assert.equal(r.disabled,true);assert.equal(r.tooltipVisible,true);assert.match(r.tooltipText,/disabled by a GameShelf Guardian/);assert.equal(r.hidden,true);assert.equal(r.prompt,true);assert.equal(r.editorClosed,true);assert.match(r.wrong,/did not match/);assert.equal(r.errorBanner,true);assert.equal(r.editor,true);assert.equal(r.parent,true);assert.deepEqual(r.scopes,['covers']);assert.equal(r.stretchMoved,true);assert.equal(r.enabled,'true');assert.equal(r.slash,false);
});
test('family hub enables profiles through guided Guardian creation, exposes focused submenus, saves granular modes, and requires PIN to reopen management',()=>{
 const r=fullUI(`
  await GameShelfAccess.openFamily();result.hub=$('family-controls-dialog').open;result.hubDisabled=$('family-open-profiles').disabled&&$('family-configure').disabled;
  $('profiles-enabled').click();await waitForUI(()=>$('profile-wizard-dialog').open,'first Guardian walkthrough');result.wizard=$('profile-wizard-dialog').open;
  $('wizard-nickname').value='Pat';$('wizard-next').click();$('wizard-next').click();$('wizard-next').click();
  $('wizard-new-pin').value='7392';$('wizard-confirm-pin').value='7392';$('wizard-create').click();await waitForUI(()=>!$('profile-wizard-dialog').open&&profileState.enabled&&!$('profiles-enabled').disabled,'first Guardian created');
  result.enabled=profileState.enabled;result.checked=$('profiles-enabled').checked;result.available=!$('family-open-profiles').disabled&&!$('family-configure').disabled;
  result.guardianCreated=profileState.profiles.some(p=>p.nickname==='Pat'&&p.usesGuardianPIN);
  $('family-configure').click();await waitForUI(()=>$('family-dialog').open,'Family Controls rules dialog');result.beforeCancel=$('family-dialog').open;$('family-cancel').click();await waitForUI(()=>!$('family-dialog').open,'cancelled rules dialog');result.cancelled=!$('family-dialog').open;
  $('family-open-profiles').click();await waitForUI(()=>$('profiles-dialog').open,'Profile Manager');result.manager=$('profiles-dialog').open;result.noToggle=!$('profiles-dialog').contains($('profiles-enabled'));
  $('profiles-close').click();await waitForUI(()=>!$('profiles-dialog').open,'closed Profile Manager');
  $('family-configure').click();await waitForUI(()=>$('family-dialog').open,'reopened rules dialog');result.open=$('family-dialog').open;result.hint=document.querySelector('.gs-family-access:not(:disabled)').dataset.tooltip||'';
  const row=document.querySelector('[data-action="theme"]');row.querySelector('select').value='disable';row.querySelector('input').checked=false;$('family-save').click();await waitForUI(()=>!$('family-dialog').open&&accessState.policy.rules.theme?.mode==='disable','saved family rules');
  result.saved=accessState.configured;result.rule=accessState.policy.rules.theme;result.disabled=$('theme-select').inert||$('theme-select').disabled;
  $('family-controls-close').click();await waitForUI(()=>!$('family-controls-dialog').open,'closed Family Controls hub');accessState.grants={};await GameShelfAccess.refresh();
  const priorFetch=window.fetch;window.fetch=async(url,options)=>{if(url==='/api/access/enter')await pause(120);return priorFetch(url,options);};
  $('open-family-controls').click();await waitForUI(()=>$('pin-dialog').open,'reopen PIN prompt');result.asked=$('pin-dialog').open;$('pin-cancel').click();await waitForUI(()=>!$('pin-dialog').open,'cancelled reopen PIN');await pause(40);result.notReopened=!$('family-controls-dialog').open;
 `,{configured:false,withProfiles:true,profilesEnabled:false,live:true});
 assert.equal(r.hub,true);assert.equal(r.hubDisabled,true);assert.equal(r.wizard,true);assert.equal(r.enabled,true);assert.equal(r.checked,true);assert.equal(r.available,true);assert.equal(r.guardianCreated,true);assert.equal(r.beforeCancel,true);assert.equal(r.cancelled,true);assert.equal(r.manager,true);assert.equal(r.noToggle,true);assert.equal(r.open,true);assert.equal(r.hint,'');assert.equal(r.saved,true);assert.deepEqual(r.rule,{mode:'disable',hidden:true,level:'basic'});assert.equal(r.disabled,true);assert.equal(r.asked,true);assert.equal(r.notReopened,true);
});

test('health shows themed statuses and saves monitoring separately from viewing status',()=>{
 const r=fullUI(`
 $('build-info').click();$('open-library-health').click();await pause();result.open=$('health-dialog').open;result.badges=[...document.querySelectorAll('.gs-health-badge')].map(el=>el.dataset.state);$('health-view-logs').click();await pause();result.history=$('health-history').textContent;
 const copyRect=$('health-logs-copy').getBoundingClientRect(),dlRect=$('health-logs-download').getBoundingClientRect(),closeRect=$('health-logs-close').getBoundingClientRect();
 result.logsCloseInline={pos:getComputedStyle($('health-logs-close')).position,sameGroup:$('health-logs-close').parentElement===$('health-logs-download').parentElement&&$('health-logs-download').parentElement===$('health-logs-copy').parentElement,ordered:copyRect.right<=dlRect.left&&dlRect.right<=closeRect.left,aligned:Math.abs((copyRect.top+copyRect.height/2)-(closeRect.top+closeRect.height/2))<=1&&Math.abs((dlRect.top+dlRect.height/2)-(closeRect.top+closeRect.height/2))<=1};
 $('health-logs-close').click();await pause();
 $('health-check').click();await pause(300);result.checked=checks;$('health-configure').click();await pause();$('health-interval').value=60;$('health-interval').dispatchEvent(new Event('input'));result.saveSize=[$('health-save').offsetWidth,$('health-save').offsetHeight];$('health-save').click();await pause();result.saved=config.health;result.banner=$('notification-text').textContent;
 `);assert.equal(r.open,true);assert.deepEqual(r.badges,['healthy','degraded']);assert.match(r.history,/Home NAS/);assert.deepEqual(r.logsCloseInline,{pos:'static',sameGroup:true,ordered:true,aligned:true});assert.equal(r.checked,1);assert.deepEqual(r.saved,{enabled:true,intervalSeconds:60});assert.match(r.banner,/monitoring saved/);assert.deepEqual(r.saveSize,[38,38]);
});
test('one themed tooltip replaces native titles, follows changes, and closes on leaving',()=>{
 const r=fullUI(`
 // Keep application startup updates from overwriting the title under test.
 const button=$('random-game').cloneNode(true);button.removeAttribute('id');document.body.appendChild(button);button.title='One shared tooltip';await pause();button.dispatchEvent(new PointerEvent('pointerover',{bubbles:true}));await pause(210);result.native=document.querySelectorAll('[title]').length;result.visible=$('app-tooltip').matches(':popover-open');result.text=$('app-tooltip').textContent;result.legacy=getComputedStyle(button,'::after').content;
 button.title='Updated hint';await pause();result.updated=$('app-tooltip').textContent;button.dispatchEvent(new PointerEvent('pointerout',{bubbles:true,relatedTarget:document.body}));result.closed=$('app-tooltip').hidden;result.single=document.querySelectorAll('#app-tooltip').length;
 `);assert.equal(r.native,0);assert.equal(r.visible,true);assert.equal(r.text,'One shared tooltip');assert.equal(r.legacy,'none');assert.equal(r.updated,'Updated hint');assert.equal(r.closed,true);assert.equal(r.single,1);
});
test('all themes use the same rounded card clip, folder action widths, and borderless return icon',()=>{
 const r=fullUI(`
 result.radii=[];for(const theme of ['classic','light','dark','retro','neon','cartridge','cosmos','ion','rose','midnight','lattice','rain','storm','autumn','spring','summer','winter']){document.documentElement.dataset.theme=theme;const card=document.querySelector('.gs-card');result.radii.push([theme,getComputedStyle(card).borderRadius,getComputedStyle(card.querySelector('img')).borderRadius]);}
 document.documentElement.dataset.theme='cartridge';result.returnBackground=getComputedStyle($('return-library')).backgroundColor;result.returnColor=getComputedStyle($('return-library')).color;
 openModal($('source-folder-dialog'));result.folder=[$('source-folder-use').offsetWidth,$('source-folder-cancel').offsetWidth];$('source-folder-dialog').close();await pause();openModal($('export-dialog'));result.metadataBorder=getComputedStyle($('reset-game-metadata')).borderColor;result.exportFont=getComputedStyle($('export-confirm')).font;result.cancelFont=getComputedStyle($('export-cancel')).font;result.exportBase=getComputedStyle($('export-confirm')).color;result.cancelBase=getComputedStyle($('export-cancel')).color;
 `);for(const [theme,radius,image]of r.radii){assert.equal(radius,'18px',theme);assert.equal(image,'0px',theme);}assert.equal(r.returnBackground,'rgba(0, 0, 0, 0)');assert.equal(r.returnColor,'rgb(102, 97, 100)');assert.equal(r.folder[0],r.folder[1]);assert.equal(r.exportFont,r.cancelFont);assert.equal(r.exportBase,r.cancelBase);assert.equal(r.metadataBorder,'rgb(202, 89, 100)');
});
test('skipped setup resumes in Basic and ten tilted setup cases stay below the header',()=>{
 const r=fullUI(`
 $('build-info').click();result.basic=$('resume-setup-option').dataset.settingLevel;result.visible=!$('resume-setup-option').hidden&&getComputedStyle($('resume-setup-option')).display!=='none';$('settings-close').click();await pause(200);
 result.cases=document.querySelectorAll('.gs-onboarding-ambient i').length;result.slogan=$('setup-title').textContent;
 `);assert.equal(r.basic,undefined);assert.equal(r.visible,true);assert.equal(r.cases,10);assert.equal(r.slogan,'Your games. Ready to share.');
});

test('rain draws visible splashes on a separate bottom-edge layer and removes both layers',()=>{
 const vm=require('node:vm'),frames=new Map(),canvases=[];let next=0,now=0;
 function host(){return {isConnected:true,children:[],getBoundingClientRect:()=>({width:240,height:360}),appendChild(child){this.children.push(child);child.parentElement=this;}};}
 const cover=host(),ambience=host();ambience.parentElement=cover;
 const document={body:host(),createElement(){const canvas={className:'',strokes:0,setAttribute(){},remove(){this.removed=true;},getContext(){const self=this;return {scale(){},clearRect(){},beginPath(){},moveTo(){},lineTo(){},stroke(){self.strokes++;},ellipse(){},fill(){}};}};canvases.push(canvas);return canvas;}};
 const window={devicePixelRatio:1,addEventListener(){},removeEventListener(){}};
 vm.runInNewContext(fs.readFileSync(path.join(root,'web/rain.js'),'utf8'),{document,window,innerWidth:240,innerHeight:360,performance:{now:()=>now},Math,matchMedia:()=>({matches:false,addEventListener(){},removeEventListener(){}}),requestAnimationFrame:callback=>{frames.set(++next,callback);return next;},cancelAnimationFrame:id=>frames.delete(id)});
 const effect=window.GameShelfRain.start(ambience,'storm',()=>1);
 for(let i=0;i<100;i++){now+=16;const callbacks=[...frames.values()];frames.clear();for(const callback of callbacks)callback(now);}
 const splashes=canvases.find(canvas=>canvas.className==='gs-rain-splash-canvas');assert.ok(splashes.strokes>0,'splash arcs must be drawn');assert.equal(splashes.parentElement,cover,'splashes must sit above the title tray, outside the dim ambience');assert.equal(splashes.height,70);effect.stop();assert.ok(canvases.every(canvas=>canvas.removed));assert.equal(frames.size,0);
});

test('seasonal previews keep one background behind controls and frost only the active grid cover',()=>{
 const r=fullUI(`
  const card=document.querySelector('.gs-card'), layer=card.querySelector('.gs-card-ambience');
  const canvas=()=>document.querySelector('.gs-season-canvas');
  const speed=value=>{$('animation-speed').value=value;$('animation-speed').dispatchEvent(new Event('input'));};
  result.seasons=[];result.edges=[];
  card.querySelector('.gs-card-info').focus();
  for(const theme of ['spring','summer','winter']){
   await GameShelfTheme.commit(theme);
   const sky=canvas(),style=getComputedStyle(sky);
   result.seasons.push({theme:document.body.dataset.theme,saved:capturePreferences().theme,
    count:document.querySelectorAll('.gs-season-canvas').length,hidden:sky.ariaHidden,
    events:style.pointerEvents,z:style.zIndex,static:!GameShelfSeasons.moving,
    painted:sky.getContext('2d').getImageData(0,0,sky.width,sky.height).data.some(v=>v>0)});
   const edge=getComputedStyle(layer,'::after');
   const still=edge.animationName;
   speed(1);
   if(theme==='spring'){
    card.dispatchEvent(new PointerEvent('pointermove',{clientX:60,clientY:200}));
    result.tracking=!!card.querySelector('.gs-card-cover').style.getPropertyValue('--pointer-x');
    card.querySelector('.gs-card-cover').style.removeProperty('--pointer-x');
    card.querySelector('.gs-card-cover').style.removeProperty('--pointer-y');
   }
   result.edges.push({effect:edge.animationName,still,visible:edge.backgroundImage!=='none'});
   speed(0);
  }
  result.mask=getComputedStyle(layer,'::after').maskImage;
  const lip=getComputedStyle(card,'::after');
  result.lip={events:lip.pointerEvents,radius:lip.borderRadius,mask:lip.maskImage};
  result.hits=Array.from(card.querySelectorAll('.gs-card-actions > *, .gs-favorite-star'),button=>{
    const b=button.getBoundingClientRect();
    return button.contains(document.elementFromPoint(b.left+b.width/2,b.top+b.height/2));
  });
  result.frost={visible:getComputedStyle(layer).opacity,hidden:layer.ariaHidden,events:getComputedStyle(layer).pointerEvents,
   edge:getComputedStyle(layer,'::before').boxShadow,still:getComputedStyle(layer,'::before').animationName};
  speed(1);
  result.sheen=getComputedStyle(layer,'::before').animationName;
  card.dispatchEvent(new PointerEvent('pointermove',{clientX:60,clientY:200}));
  result.winterTracking=!!card.querySelector('.gs-card-cover').style.getPropertyValue('--pointer-x');
  $('games-container').classList.add('list-view');
  result.list=getComputedStyle(layer,'::before').animationName;
  // Present rows reuse ::after for the bow, never for the grid's icy lip.
  result.listLip=[lip.maskImage,lip.boxShadow];
  speed(0);
  result.still=!GameShelfSeasons.moving;
  await GameShelfTheme.commit('classic');
  result.removed=!canvas();
 `,{width:390});
 assert.deepEqual(r.seasons,['spring','summer','winter'].map(theme=>({theme,saved:theme,count:1,hidden:'true',events:'none',z:'-1',static:true,painted:true})));
 assert.deepEqual(r.edges,['gs-petal-fall','gs-fireflies','gs-rime-grow'].map(effect=>({effect,still:'none',visible:true})));
 assert.equal(r.lip.events,'none');assert.equal(r.lip.radius,'18px');assert.match(r.lip.mask,/linear-gradient/);
 assert.deepEqual(r.hits,[true,true,true,true]);assert.deepEqual(r.listLip,['none','none']);
 assert.match(r.mask,/linear-gradient/);assert.match(r.mask,/radial-gradient/);
 assert.equal(r.frost.visible,'1');assert.equal(r.frost.hidden,'true');assert.equal(r.frost.events,'none');
 assert.match(r.frost.edge,/inset/);assert.equal(r.frost.still,'none');
 assert.equal(r.sheen,'none');assert.equal(r.winterTracking,false);assert.ok(r.tracking);assert.equal(r.list,'none');
 assert.ok(r.still&&r.removed);
});

test('snow falls and builds up, petals tumble and fireflies rise with motion and cleanup controls',()=>{
 const r=fullUI(`
  const frames=new Map(),media=new EventTarget(),original=window.matchMedia;
  const nativeFrame=window.requestAnimationFrame,nativeCancel=window.cancelAnimationFrame;
  const seasonalFrames=new Set();
  let starting=false,next=0,now=performance.now(),rate=1;
  window.matchMedia=q=>q.includes('reduced-motion')?media:original(q);
  window.requestAnimationFrame=callback=>{
   if(starting)seasonalFrames.add(callback);
   if(!seasonalFrames.has(callback))return nativeFrame(callback);
   frames.set(--next,callback);return next;
  };
  window.cancelAnimationFrame=id=>id<0?frames.delete(id):nativeCancel(id);
  const step=(ms=50)=>{now+=ms;const callbacks=[...frames.values()];frames.clear();for(const callback of callbacks)callback(now);};
  const start=theme=>{
   // Keep particles in the middle of the field so that no wrap occurs during sampling.
   const random=Math.random;let n=0;
   Math.random=()=>[.5,.5,.95,.25][n++%4];
   try{starting=true;GameShelfSeasons.setTheme(theme,()=>rate);}finally{starting=false;Math.random=random;}
   return document.querySelector('.gs-season-canvas');
  };
  document.body.classList.remove('gs-no-animations');
  result.samples=[];
  for(const theme of ['spring','summer','winter']){
   const sky=start(theme),ctx=sky.getContext('2d'),translate=ctx.translate.bind(ctx);
   let position;
   ctx.translate=(x,y)=>{position={x,y};translate(x,y);};
   step();const a=position;step();const b=position;rate=2;step();const c=position;rate=1;
   result.samples.push({theme,frames:frames.size,dy:b.y-a.y,dx:b.x-a.x,fast:c.y-b.y});
  }
  const sky=document.querySelector('.gs-season-canvas'),ctx=sky.getContext('2d');
  // The bottom 35px are now covered even at startup. Measure the full hillside
  // and distinguish warm bulbs from the blue terrain and the falling flakes.
  const depth=Math.floor(sky.height*.35),strand=document.querySelector('.gs-winter-strand');
  const sample=(canvas,top,height)=>{
   // Sample the open hillside to the left of the large foreground tree.
   const width=canvas===sky?Math.floor(canvas.width*.48):canvas.width;
   const pixels=canvas.getContext('2d').getImageData(0,top,width,height).data;
   let snow=0,lights=0,spruce=0;
   for(let i=0;i<pixels.length;i+=4){
    const [red,green,blue,alpha]=[pixels[i],pixels[i+1],pixels[i+2],pixels[i+3]];
    if(alpha>240&&blue>red+15)snow++;
    if(red>180&&red>blue+40)lights+=alpha*red;
    if(alpha>240&&green>red+30&&blue<100)spruce++;
   }
   return {snow,lights,spruce};
  };
  const scene=()=>({hill:sample(sky,sky.height-depth,depth),strand:sample(strand,0,strand.height).lights});
  result.before=scene();
  for(let i=0;i<12;i++)step();
  result.twinkle=scene();rate=3;
  const random=Math.random;
  Math.random=()=>.99;
  try{for(let i=0;i<310;i++)step();}finally{Math.random=random;}
  result.after=scene();
  const reduce=value=>{media.matches=value;media.dispatchEvent(new Event('change'));};
  result.frames=[];
  reduce(true);result.frames.push(frames.size);
  result.reduced=scene();step();result.paused=scene();
  reduce(false);result.frames.push(frames.size);
  document.body.classList.add('gs-no-animations');await Promise.resolve();result.frames.push(frames.size);
  document.body.classList.remove('gs-no-animations');await Promise.resolve();result.frames.push(frames.size);
  rate=0;GameShelfSeasons.refresh();result.frames.push(frames.size);result.off=scene();
  result.offLaunch=GameShelfSeasons.triggerSantaFlyby();
  sky.remove();await Promise.resolve();rate=1;reduce(false);window.dispatchEvent(new Event('resize'));
  result.frames.push(frames.size);
  now=performance.now();
  const sky2=start('winter'),ink=sky2.getContext('2d');
  const state=()=>GameShelfSeasons.winterState;
  const pixel=(x,y)=>Array.from(ink.getImageData(x*sky2.width/innerWidth,y*sky2.height/innerHeight,1,1).data);
  const teamPixel=(x,y)=>{
   const canvas=document.querySelector('.gs-winter-team'),rect=canvas.getBoundingClientRect();
   return Array.from(canvas.getContext('2d').getImageData(
    (x-rect.left)*canvas.width/rect.width,(y-rect.top)*canvas.height/rect.height,1,1).data);
  };
  const {tree,gifts}=state();
  result.tree=tree;
  result.star=pixel(tree.x,tree.base-.98*tree.size);
  result.boxes=gifts.map(p=>pixel(p.x-p.size*.25,p.y-p.size*.2));
  Math.random=()=>0;
  result.started=GameShelfSeasons.triggerSantaFlyby();
  Math.random=random;
  result.duplicate=GameShelfSeasons.triggerSantaFlyby();
  rate=3;
  result.viewport=innerWidth;
  for(let i=0;i<39;i++)step();
  result.flight=state();
  const {x,y,width}=result.flight.santa;
  result.nose=teamPixel(x-234*width/284,y-8*width/284);
  // While the first parcel makes contact, track actual box draw positions.
  const translate=ink.translate.bind(ink),clear=ink.clearRect.bind(ink);
  result.depth=[];result.paints=0;result.positions=[];
  ink.translate=(x,y)=>{
   if(Math.abs(x-(tree.x-.24*tree.size))<.001&&y>tree.base-10)result.depth.push(y);
   translate(x,y);
  };
  ink.clearRect=(...args)=>{result.paints++;clear(...args);};
  rate=1;
  for(let i=0;i<120;i++){
   step(1000/60);
   result.positions.push(document.querySelector('.gs-winter-team').getBoundingClientRect().x);
  }
  ink.translate=translate;ink.clearRect=clear;
  rate=3;
  for(let i=0;i<65;i++)step();
  result.landed=state();
  result.snow=state().gifts.map(p=>pixel(p.x-p.size*.25,p.y-p.size*.04));
  result.finished=!document.querySelector('.gs-winter-team');
  window.dispatchEvent(new Event('resize'));
  GameShelfSeasons.triggerSantaFlyby();
  for(let i=0;i<55;i++)step();
  result.capped=state().gifts.length;
  reduce(true);result.noTeam=!document.querySelector('.gs-winter-team');result.stopped=state();result.reducedLaunch=GameShelfSeasons.triggerSantaFlyby();
  reduce(false);GameShelfSeasons.triggerSantaFlyby();
  // No manual launch, slowest supported rate, and a roll that used to skip every visit.
  rate=.05;
  now=performance.now();
  start('winter');
  Math.random=()=>.99;
  try{
   for(let i=0;i<96;i++)step(250);
   result.reverse=state().santa;
   const team=result.reverse;
   if(team){
    const scale=team.width/284;
    result.reverseNose=teamPixel(team.x+234*scale,team.y-8*scale);
   }
   rate=3;
   for(let i=0;i<39;i++)step();
   result.reverseDrop=state();
   for(let i=0;i<20;i++)step();
   result.reverseLanded=state();
   for(let i=0;i<156;i++)step(250);
   result.returnTrip=state().santa;
  }finally{Math.random=random;}
  start('spring');result.cleared=!sky2.isConnected&&!document.querySelector('.gs-winter-strand')&&!state();
  GameShelfSeasons.setTheme('classic',()=>1);reduce(false);
  result.frames.push(frames.size);
 `,{width:390,height:640});
 for(const sample of r.samples){
  assert.equal(sample.frames,1);assert.ok(sample.dx!==0);
  assert.ok(sample.theme==='summer'?sample.dy<0:sample.dy>0,JSON.stringify(sample));
  if(sample.theme!=='summer')assert.ok(Math.abs(sample.fast/sample.dy-2)<.001);
 }
 assert.ok(r.before.hill.snow>0&&r.after.hill.snow>r.before.hill.snow*1.2,JSON.stringify(r));
 for(const scene of [r.before,r.after,r.reduced,r.off]){
  assert.ok(scene.hill.spruce>100&&scene.hill.lights>0&&scene.strand>0,JSON.stringify(scene));
 }
 assert.notEqual(r.twinkle.hill.lights,r.before.hill.lights);
 assert.notEqual(r.twinkle.strand,r.before.strand);
 assert.deepEqual(r.paused,r.reduced);
 assert.deepEqual(r.reduced,r.after);
 assert.deepEqual(r.off,r.after);
 assert.deepEqual(r.frames,[0,1,0,1,0,0,0]);
 assert.ok(r.tree.size>220&&r.star[0]>215&&r.star[1]>190,JSON.stringify(r.star));
 assert.equal(r.boxes.length,5);assert.ok(r.boxes.every(p=>p[3]===255));
 assert.equal(new Set(r.boxes.map(p=>p.join(','))).size,5,'five distinct wrapping colors');
 assert.ok(r.started&&!r.duplicate&&!r.offLaunch&&!r.reducedLaunch&&r.cleared);
 assert.equal(r.flight.santa.direction,-1);
 assert.ok(r.finished&&r.noTeam);
 assert.ok(r.paints<=61&&r.paints>=59);
 const steps=r.positions.slice(1).map((x,i)=>r.positions[i]-x);
 assert.ok(Math.min(...steps)>0&&Math.max(...steps)-Math.min(...steps)<.05,JSON.stringify(steps));
 assert.ok(r.depth.length>3&&r.depth[0]+1<r.depth.at(-1)&&r.depth.some(y=>y>r.depth[0]&&y<r.depth.at(-1)),JSON.stringify(r.depth));
 assert.ok(r.snow.every(([r,g,b])=>r>200&&g>220&&b>240),JSON.stringify(r.snow));
 assert.equal(r.reverse.direction,1);assert.ok(r.reverse.x>0&&r.reverse.x<r.viewport);
 assert.ok(r.reverseNose[0]>210&&r.reverseNose[1]<140,JSON.stringify(r.reverseNose));
 assert.ok(r.reverseDrop.santa.x>r.reverse.x&&r.reverseDrop.falling>0);
 assert.equal(r.reverseLanded.gifts.length,8);assert.equal(r.reverseLanded.santa,null);
 assert.equal(r.returnTrip.direction,-1);
 assert.equal(r.flight.santa.reindeer,9);assert.ok(r.flight.santa.rudolph);
 assert.ok(r.flight.santa.width<=r.viewport/3&&r.flight.santa.width>=r.viewport/4);
 assert.ok(r.nose[0]>210&&r.nose[1]<140,JSON.stringify(r.nose));
 assert.ok(r.flight.falling>=2);assert.equal(r.landed.falling,0);
 assert.equal(r.landed.santa,null);assert.equal(r.landed.gifts.length,8);
 assert.equal(r.capped,8);assert.equal(r.stopped.santa,null);
 for(const gift of r.landed.gifts)assert.ok(Math.abs(gift.x-r.tree.x)<r.tree.size*.4&&Math.abs(gift.y-r.tree.base)<10);
});

test('Winter hangs divider lights and keeps festive card variants stable in grid and list',()=>{
 const r=fullUI(`
  const host=$('games-container'),header=document.querySelector('.gs-header');
  const divider=()=>getComputedStyle(header).borderBottomColor;
  const games=Array.from({length:12},(_,i)=>({...gamesCache[0],id:'winter-'+i}));
  const build=()=>{
   const cards=games.map(game=>createGameCard(game));
   host.replaceChildren(...cards);
   return cards;
  };
  const evergreen=cards=>cards.filter(card=>card.classList.contains('gs-evergreen'));
  const decorated=cards=>cards.filter(card=>getComputedStyle(card,'::before').backgroundImage!=='none');
  const ids=cards=>cards.map(card=>card.dataset.id).sort();
  await GameShelfTheme.commit('winter');
  const strand=document.querySelector('.gs-winter-strand');
  const bounds=strand.getBoundingClientRect(),line=header.getBoundingClientRect().bottom;
  result.strand={across:bounds.top<line&&bounds.bottom>line,events:getComputedStyle(strand).pointerEvents,hidden:strand.ariaHidden};
  const context=strand.getContext('2d'),inset=Math.round(3*strand.width/innerWidth);
  const center=(bounds.top+bounds.bottom)/2;
  result.anchored=Math.abs(center-line)<=2&&[inset,strand.width-inset].every(x=>
    context.getImageData(x,strand.height/2,1,1).data[3]===255);
  result.divider=divider();
  $('search-input').focus();
  result.focusLine=divider();result.search=getComputedStyle($('search-input')).borderBottomColor;
  $('search-input').blur();
  const variants=cards=>Object.fromEntries(cards.map(c=>[c.dataset.id,c.className]));
  const dimensions=cards=>cards.map(c=>[c.offsetWidth,c.offsetHeight]);
  const firstCards=build();
  result.variants=variants(firstCards);
  result.first=ids(evergreen(firstCards));
  result.firstVisible=ids(decorated(firstCards));
  games.reverse();
  const cards=build(),card=evergreen(cards)[0];
  result.rebuilt=variants(cards);
  result.sizes=dimensions(cards);
  result.styles=['gs-evergreen','gs-gingerbread','gs-present'].map(name=>
    getComputedStyle(cards.find(c=>c.classList.contains(name)),'::before').backgroundImage);
  result.sorted=ids(evergreen(cards));
  result.sortedVisible=ids(decorated(cards));
  result.events=getComputedStyle(card,'::before').pointerEvents;
  result.outer=cards.some(c=>parseFloat(getComputedStyle(c).borderImageOutset)>0);
  const sample=Array.from({length:160},(_,i)=>createGameCard({...gamesCache[0],id:'trim-'+i}));
  host.append(...sample);
  const trim=()=> {
   const styles=name=>sample.filter(c=>c.classList.contains(name)).map(c=>getComputedStyle(c,'::before'));
   const pine=styles('gs-evergreen'),bows=styles('gs-present'),cookie=styles('gs-gingerbread')[0];
   return {
    pine:new Set(pine.map(s=>s.backgroundImage)).size,
    solid:pine.every(s=>s.maskImage==='none'&&s.opacity==='1'&&s.animationName==='none'),
    colors:new Set(bows.map(s=>s.getPropertyValue('--silk'))).size,
    knots:new Set(sample.filter(c=>c.classList.contains('gs-present')).map(c=>
     getComputedStyle(c,host.classList.contains('list-view')?'::after':'::before').backgroundImage)).size,
    positions:new Set(bows.map(s=>s.backgroundPosition)).size,
    icing:cookie.backgroundImage.includes('%23df203a')&&cookie.backgroundImage.includes('radial-gradient')
   };
  };
  result.gridTrim=trim();
  // Check actual artwork as well as the mask on the composited card.
  const boughs=new Set(evergreen(sample).map(c=>getComputedStyle(c,'::before').getPropertyValue('--pine').trim()));
  const ink=document.createElement('canvas').getContext('2d');
  result.gaps=0;
  for(const url of boughs){
   const image=new Image();
   image.src=url.slice(5,-2);
   await image.decode();
   ink.clearRect(0,0,264,20);
   ink.drawImage(image,0,0,264,20);
   const pixels=ink.getImageData(0,0,264,20).data;
   for(let x=0;x<264;x++){
    let opaque=0;
    for(let y=0;y<20;y++)if(pixels[(y*264+x)*4+3]>240)opaque++;
    if(opaque<5)result.gaps++;
   }
  }
  card.querySelector('.gs-card-info').focus();
  result.focus=decorated([card]).length;
  host.classList.add('list-view');await Promise.resolve();result.list=decorated(cards).length;
  result.listSizes=dimensions(cards);
  result.safe=decorated(cards).every(c=>getComputedStyle(c,'::before').pointerEvents==='none');
  result.listTrim=trim();sample.forEach(c=>c.remove());
  document.documentElement.style.setProperty('--list-opacity-factor','0');
  result.opacity=[document.querySelector('.gs-season-canvas'),strand].map(el=>Number(getComputedStyle(el).opacity));
  await GameShelfTheme.commit('spring');
  result.springList=dimensions(cards);host.classList.remove('list-view');result.springGrid=dimensions(cards);
  result.removed=!strand.isConnected&&!getComputedStyle(card,'::before').getPropertyValue('--pine');result.spring=decorated(cards).length;
 `,{width:1280,live:true});
 assert.deepEqual(r.strand,{across:true,events:'none',hidden:'true'});assert.ok(r.removed);
 assert.ok(r.anchored,'both ends of the string must meet the header border');
 assert.notEqual(r.divider,'rgba(0, 0, 0, 0)');assert.notEqual(r.focusLine,r.divider);assert.equal(r.focusLine,r.search);
 assert.deepEqual(r.opacity,[.2,1]);
 assert.ok(r.first.length>0&&r.first.length<12);assert.deepEqual(r.sorted,r.first);
 assert.deepEqual(r.variants,r.rebuilt);assert.deepEqual(r.firstVisible,r.sortedVisible);
 assert.ok(r.firstVisible.length<12&&r.first.every(id=>r.firstVisible.includes(id)));
 assert.equal(new Set(r.styles).size,3);assert.ok(!r.styles.includes('none'));
 assert.equal(r.events,'none');assert.ok(!r.outer&&r.safe);
 for(const trim of [r.gridTrim,r.listTrim]){
  assert.ok(trim.pine>=10&&trim.solid,JSON.stringify(trim));
  assert.ok(trim.colors>=5&&trim.knots>=10&&trim.icing,JSON.stringify(trim));
 }
 assert.equal(r.gaps,0);assert.ok(r.gridTrim.positions>=8);
 assert.equal(r.focus,1);assert.equal(r.list,r.firstVisible.length);assert.equal(r.spring,0);
 assert.deepEqual(r.sizes,r.springGrid);assert.deepEqual(r.listSizes,r.springList);
});

test('Winter trim leaves the title and all four actions accessible on narrow and desktop cards',()=>{
 for(const width of [320,390,1280]){
  const r=fullUI(`
   await GameShelfTheme.commit('winter');
   document.body.classList.add('gs-show-game-titles','gs-show-list-images');
   const host=$('games-container');
   result.missed=[];result.bows=0;
   for(const list of [false,true]){
    host.classList.toggle('list-view',list);
    for(let i=0;i<3;i++){
     const card=createGameCard({...gamesCache[0],id:'winter-'+i});
     host.replaceChildren(card);
     card.querySelector('.gs-card-info').focus();
     card.scrollIntoView({block:'center'});
     const controls=card.querySelectorAll('.gs-favorite-star,.gs-card-info,.gs-card-download,.gs-card-cart');
     if(list&&card.classList.contains('gs-present')){
      const bow=getComputedStyle(card,'::after'),clip=getComputedStyle(card).overflowClipMargin;
      if(bow.pointerEvents!=='none'||parseFloat(bow.width)<36||parseFloat(bow.top)>=0||
       !clip.includes('10px')||bow.backgroundImage==='none')result.missed.push([bow.width,bow.top,clip]);
      result.bows++;
     }
     if(controls.length!==4)result.missed.push(controls.length);
     for(const el of controls){
      const box=el.getBoundingClientRect();
      const hit=document.elementFromPoint(box.x+box.width/2,box.y+box.height/2);
      if(!el.contains(hit))result.missed.push([list,i,el.className,hit?.className]);
     }
     const title=card.querySelector('.gs-card-title');
     if(!title.offsetHeight||getComputedStyle(card,'::before').pointerEvents!=='none')result.missed.push([list,i,'title or trim']);
    }
   }
  `,{width,live:true});
  assert.deepEqual(r.missed,[],String(width));assert.ok(r.bows>0);
 }
});

test('Winter cracks follow scaled pointer clicks without consuming card actions or keyboard activation',()=>{
 const r=fullUI(`
  await GameShelfTheme.commit('winter');
  const host=$('games-container'),card=host.querySelector('.gs-card'),info=card.querySelector('.gs-card-info');
  const marks=()=>[...host.querySelectorAll('.gs-frost-crack')];
  result.samples=[];
  for(const list of [false,true]){
   host.classList.toggle('list-view',list);
   for(const scale of [.75,1.25,1.5]){
    document.documentElement.style.setProperty('--ui-scale',scale);
    const b=card.getBoundingClientRect(),x=b.left+b.width*.7,y=b.top+b.height*.38;
    card.dispatchEvent(new MouseEvent('click',{bubbles:true,clientX:x,clientY:y,detail:1}));
    const mark=marks().at(-1),style=getComputedStyle(mark,'::before'),rect=mark.getBoundingClientRect();
    result.samples.push({dx:Math.abs(rect.x+parseFloat(style.left)*scale-x),
     dy:Math.abs(rect.y+parseFloat(style.top)*scale-y),count:marks().length,
     inert:mark.ariaHidden==='true'&&getComputedStyle(mark).pointerEvents==='none'&&style.animationName==='none'});
   }
  }
  const last=marks().at(-1);
  info.focus();info.click();
  result.keyboard=$('game-details-dialog').open&&marks().at(-1)===last;
  $('game-details-dialog').close();
  const b=info.getBoundingClientRect();
  info.dispatchEvent(new MouseEvent('click',{bubbles:true,clientX:b.x+b.width/2,clientY:b.y+b.height/2,detail:1}));
  result.action=$('game-details-dialog').open&&marks().at(-1)!==last;
  await GameShelfTheme.commit('spring');
  card.dispatchEvent(new MouseEvent('click',{bubbles:true,detail:1}));
  result.cleared=marks().length===0;
 `,{width:1280,live:true});
 assert.deepEqual(r.samples.map(s=>s.count),[1,2,3,3,3,3]);
 assert.ok(r.samples.every(s=>s.dx<2&&s.dy<2&&s.inert),JSON.stringify(r));
 assert.ok(r.keyboard&&r.action&&r.cleared,JSON.stringify(r));
});

test('permission changes preserve offline downloads and completed native loading states',()=>{
 const r=fullUI(`
 const link=document.querySelector('.gs-card-download');link.dataset.unavailable='true';link.setAttribute('aria-disabled','true');link.removeAttribute('href');
 accessState.policy.rules={downloads:{mode:'disable',hidden:false},logs:{mode:'disable',hidden:false}};await GameShelfAccess.refresh();result.inert=link.inert;result.blockedCopy=$('logs-copy').disabled;
 $('logs-copy').disabled=false;accessState.policy.rules={};await GameShelfAccess.refresh();result.stillOffline=link.getAttribute('aria-disabled');result.noHref=!link.hasAttribute('href');result.inertCleared=!link.inert;result.readyCopy=!$('logs-copy').disabled;
 `);assert.equal(r.inert,true);assert.equal(r.blockedCopy,true);assert.equal(r.stillOffline,'true');assert.equal(r.noHref,true);assert.equal(r.inertCleared,true);assert.equal(r.readyCopy,true);
});

test('Library Manager replaces separate library settings and stacks health submenus',()=>{
 const r=fullUI(`$('build-info').click();await pause();result.basic=getComputedStyle($('open-library-manager')).display;result.basicRow=getComputedStyle($('open-library-manager').closest('.gs-settings-backup')).display;$('settings-advanced').click();await pause();$('open-library-manager').click();await pause();result.manager=$('library-manager-dialog').open;result.sources=$('library-manager-dialog').contains($('open-server-settings'));result.interval=$('open-refresh-settings').closest('.gs-settings-backup').textContent;$('open-library-health').click();await pause();result.healthyMessage=document.querySelector('.gs-health-source').textContent.includes('Location is readable');$('health-configure').click();await pause();result.child=$('health-config-dialog').open&&$('health-dialog').open;$('health-enabled').checked=false;$('health-enabled').dispatchEvent(new Event('change'));result.disabled=$('health-interval').disabled;result.opacity=Number(getComputedStyle($('health-interval')).opacity);result.default=$('health-interval').value;$('health-config-cancel').click();await pause();result.returned=$('health-dialog').open;`);
 assert.equal(r.basicRow,'none');assert.equal(r.manager,true);assert.equal(r.sources,true);assert.match(r.interval,/Refresh Interval/);assert.equal(r.healthyMessage,false);assert.equal(r.child,true);assert.equal(r.disabled,true);assert.ok(r.opacity<1);assert.equal(r.default,'300');assert.equal(r.returned,true);
});
test('themes use Classic by default, fixed initial order, alphabetical extras, and real System modes',()=>{
 for(const darkSystem of [false,true]){const r=fullUI(`result.default=themePreference;result.order=[...$('theme-select').options].map(option=>option.textContent);$('theme-select').value='system';$('theme-select').dispatchEvent(new Event('change'));result.system=document.documentElement.dataset.theme;`,{darkSystem});assert.equal(r.default,'classic');assert.deepEqual(r.order.slice(0,5),['System','Light','Dark','GameShelf Classic','Randomize']);assert.deepEqual(r.order.slice(5),[...r.order.slice(5)].sort((a,b)=>a.localeCompare(b)));assert.equal(r.system,darkSystem?'dark':'light');}
});
test('custom dropdowns join the parent, overlay the page, clear selection focus and support keyboard',()=>{
 const r=fullUI(`$('build-info').click();await pause();const select=$('theme-select');select.dispatchEvent(new PointerEvent('pointerdown',{bubbles:true,cancelable:true}));await pause();const menu=$('gs-select-menu'),parent=select.getBoundingClientRect(),box=menu.getBoundingClientRect();result.open=menu.matches(':popover-open');result.join=Math.abs(box.top-parent.bottom)<2;result.width=Math.abs(box.width-parent.width)<1;[...menu.children].find(item=>item.dataset.value==='rain').click();result.value=select.value;result.closed=!menu.matches(':popover-open');result.blur=document.activeElement!==select;select.focus();select.dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowDown',bubbles:true,cancelable:true}));menu.dispatchEvent(new KeyboardEvent('keydown',{key:'Home',bubbles:true,cancelable:true}));menu.dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',bubbles:true,cancelable:true}));result.keyboard=select.value;`);
 assert.equal(r.open,true);assert.equal(r.join,true);assert.equal(r.width,true);assert.equal(r.value,'rain');assert.equal(r.closed,true);assert.equal(r.blur,true);assert.equal(r.keyboard,'system');
});
test('PIN errors use an alert banner, caret stays hidden, and menu entry honors the PIN gate',()=>{
 const r=fullUI(`$('build-info').click();await pause();result.locked=$('pin-dialog').open&&!$('settings-dialog').open;result.caret=getComputedStyle($('pin-entry')).caretColor;$('pin-entry').value='0000';$('pin-form').dispatchEvent(new Event('submit',{cancelable:true}));await pause();result.errorRole=$('notification-banner').getAttribute('role');result.errorLive=$('notification-banner').getAttribute('aria-live');result.visibleError=getComputedStyle($('notification-banner')).opacity;result.message=$('notification-text').textContent;result.srOnly=$('pin-status').classList.contains('gs-sr-only');result.srStatus=$('pin-status').textContent;result.pinInvalid=$('pin-entry').getAttribute('aria-invalid');result.pinDesc=$('pin-entry').getAttribute('aria-describedby');$('pin-entry').value='7392';$('pin-remember').checked=true;$('pin-form').dispatchEvent(new Event('submit',{cancelable:true}));await pause();result.open=$('settings-dialog').open;`,{rules:{settings:{mode:'pin',hidden:false}}});
 assert.equal(r.locked,true);assert.match(r.caret,/0\)$/);assert.equal(r.errorRole,'alert');assert.equal(r.errorLive,'assertive');assert.equal(r.visibleError,'1');assert.match(r.message,/did not match/);assert.equal(r.srOnly,true);assert.match(r.srStatus,/did not match/);assert.equal(r.pinInvalid,'true');assert.equal(r.pinDesc,'pin-status');assert.equal(r.open,true);
});
test('family controls group settings, move categories, explain visibility and sign out on PIN change',()=>{
 const r=fullUI(`$('build-info').click();await pause();$('settings-advanced').click();await pause();$('open-family-controls').click();await pause();$('pin-entry').value='7392';$('pin-remember').checked=true;$('pin-form').dispatchEvent(new Event('submit',{cancelable:true}));await pause();result.groups=[...document.querySelectorAll('.gs-family-group-title')].map(element=>element.textContent);const row=document.querySelector('[data-action="theme"]');row.querySelector('.gs-family-level').value='advanced';$('family-new-pin').value='6248';$('family-confirm-pin').value='6248';$('family-save').click();await pause();result.level=accessState.policy.rules.theme.level;result.sessions=Object.keys(accessState.grants);result.advanced=$('theme-select').closest('[data-access-setting]').dataset.settingLevel;result.explainer=document.querySelector('.gs-family-table-head strong:last-child').dataset.tooltip;`);
 assert.ok(r.groups.includes('Appearance'));assert.equal(r.level,'advanced');assert.deepEqual(r.sessions,[]);assert.equal(r.advanced,'advanced');assert.match(r.explainer,/hide a control/);
});
test('folder selection waits for edits and invalid repeated submissions stay disabled',()=>{
 const r=fullUI(`$('setup-add-folder').click();result.empty=$('source-folder-use').disabled;$('source-folder-path').value='/bad/folder';$('source-folder-path').dispatchEvent(new Event('input'));result.edited=!$('source-folder-use').disabled;$('source-folder-use').click();await pause();result.validationMessage=$('source-folder-status').textContent;result.unchanged=$('source-folder-use').disabled;$('source-folder-path').value='/library/Other';$('source-folder-path').dispatchEvent(new Event('input'));result.newEdit=!$('source-folder-use').disabled;`,{setup:true});assert.equal(r.empty,true);assert.equal(r.edited,true);assert.match(r.validationMessage,/mounted library/);assert.equal(r.unchanged,true);assert.equal(r.newEdit,true);
});
test('Playlist controls use standard text heights, borderless large info icons, and synchronized accessible details actions',()=>{
 const r=fullUI(`document.querySelector('.gs-card-cart').click();$('open-cart').click();await pause();const remove=document.querySelector('#cart-items button');result.removeHeight=remove.offsetHeight;result.font=getComputedStyle(remove).fontSize;$('cart-close').click();await pause();result.beforeLabel=$('game-details-cart').getAttribute('aria-label');document.querySelector('.gs-card-info').click();await pause();const icon=$('game-details-cart');result.label=icon.getAttribute('aria-label');icon.focus();result.border=getComputedStyle(icon).borderWidth;result.outline=getComputedStyle(icon).outlineWidth;result.iconSize=getComputedStyle(icon).fontSize;`);assert.equal(r.removeHeight,40);assert.equal(r.beforeLabel,'Add to Playlist');assert.equal(r.label,'Remove from Playlist');assert.equal(r.border,'0px');assert.equal(r.outline,'2px');assert.equal(r.iconSize,'24px');
});

test('dynamic help and menu options animate height in both directions and honor motion off',()=>{
 const r=fullUI(`const recordings=[];const native=Element.prototype.animate;Element.prototype.animate=function(frames,options){if(frames?.[0]?.height)recordings.push({id:this.id,from:parseFloat(frames[0].height),to:parseFloat(frames.at(-1).height)});return native.call(this,frames,options);};
 const frame=()=>new Promise(requestAnimationFrame);
 const settled=async(element,label='motion settled')=>{await Promise.race([Promise.all(element.getAnimations().map(animation=>animation.finished.catch(()=>{}))),new Promise((_,reject)=>setTimeout(()=>reject(Error('Timed out waiting for '+label)),2000))]);await waitForUI(()=>!element.classList.contains('gs-resizing')&&!element.getAnimations().some(animation=>animation.id==='gs-window-resize'),label);};
 const waitResize=async(element,action,label)=>{const before=recordings.length;action();await waitForUI(()=>recordings.slice(before).some(entry=>entry.id===element.id),label+' started');await settled(element,label+' settled');await frame();};
 $('setup-add-network').click();await waitForUI(()=>$('network-editor-dialog').open,'network editor opened');await settled($('network-editor-dialog'),'network editor opening');await frame();
 await waitResize($('network-editor-dialog'),()=>{$('network-advanced').open=true;},'network editor expand');
 await waitResize($('network-editor-dialog'),()=>{$('network-advanced').open=false;},'network editor collapse');
 await waitForClose($('network-editor-dialog'),()=>$('network-editor-cancel').click(),'network editor closed');
 await waitForUI(()=>!$('setup-form').hidden&&$('setup-form').getBoundingClientRect().height>0,'setup form visible');await settled($('setup-form'),'setup form settled');await frame();
 await waitResize($('setup-form'),()=>{document.querySelector('.gs-setup-help').open=true;},'setup form expand');
 await waitResize($('setup-form'),()=>{document.querySelector('.gs-setup-help').open=false;},'setup form collapse');
 $('setup-add-folder').click();await waitForUI(()=>$('source-folder-dialog').open,'source folder opened');await settled($('source-folder-dialog'),'source folder opening');await frame();
 await waitResize($('source-folder-dialog'),()=>{$('source-folder-status').textContent='Choose a folder inside a mounted library directory. This explanatory message needs more space in the menu.';},'source folder expand');
 await waitResize($('source-folder-dialog'),()=>{$('source-folder-status').textContent='';},'source folder collapse');
 await waitForClose($('source-folder-dialog'),()=>$('source-folder-cancel').click(),'source folder closed');
 const count=recordings.length;document.body.classList.add('gs-no-animations');document.querySelector('.gs-setup-help').open=true;await frame();await frame();await pause(120);result.off=recordings.length===count;result.recordings=recordings;`,{setup:true,motion:1.1,live:true});
 assert.equal(r.off,true);for(const id of ['network-editor-dialog','setup-form','source-folder-dialog']){assert.ok(r.recordings.some(value=>value.id===id&&value.to>value.from),JSON.stringify(r));assert.ok(r.recordings.some(value=>value.id===id&&value.to<value.from),JSON.stringify(r));}
});

test('application log actions inherit accent text feedback across all themes and paths clamp to two lines',()=>{
 const r=fullUI(`$('build-info').click();await pause();$('settings-advanced').click();await pause();result.colors=[];for(const theme of ['classic','light','dark','retro','neon','cartridge','cosmos','ion','rose','midnight','lattice','rain','storm','autumn','spring','summer','winter']){document.documentElement.dataset.theme=theme;for(const id of ['configure-logs','view-logs']){const button=$(id);button.focus();const sample=document.createElement('span');sample.style.color='var(--accent)';document.body.append(sample);result.colors.push(getComputedStyle(button).color===getComputedStyle(sample).color);sample.remove();}}$('settings-close').click();await pause();gamesCache[0].location='smb://server/'+('Long library path '.repeat(40));document.querySelector('.gs-card-info').click();result.clamp=getComputedStyle($('game-details-path')).webkitLineClamp;result.text=$('game-details-path').textContent;result.hint=$('game-details-path').dataset.tooltip;`);assert.ok(r.colors.every(Boolean));assert.equal(r.clamp,'2');assert.equal(r.hint,r.text);
});

test('setup requires a source, shows network test banners, and puts health before its nickname',()=>{
 const r=fullUI(`window.setupMounts=[];config.rootDir='';config.rootDirs=[];await GameShelfSetup.boot();result.disabled=$('setup-next').disabled;result.hint=$('setup-next').dataset.tooltip;$('setup-next').click();result.status=$('setup-status').textContent;
 $('setup-add-network').click();$('network-url').value='smb://nas/games';$('network-url').dispatchEvent(new Event('input'));window.networkDelay=100;$('network-test').click();result.testingInline=!!$('network-editor-status');result.busy=$('network-test').getAttribute('aria-busy');await pause(150);result.success=$('notification-text').textContent;result.successStyle=$('notification-banner').classList.contains('gs-notification-error');$('network-use').click();await pause();result.enabled=!$('setup-next').disabled;result.dot=document.querySelector('#setup-source-list strong>i')?.dataset.state;
 $('setup-add-network').click();$('network-url').value='smb://bad/games';$('network-url').dispatchEvent(new Event('input'));window.networkFailure=true;$('network-test').click();await pause(150);result.errorBanner=$('notification-banner').classList.contains('gs-notification-error');result.message=$('notification-text').textContent;`,{setup:true});
 assert.equal(r.disabled,true);assert.equal(r.hint,undefined);assert.equal(r.status,'');assert.equal(r.testingInline,false);assert.equal(r.busy,'true');assert.match(r.success,/Connected/);assert.equal(r.successStyle,false);assert.equal(r.enabled,true);assert.equal(r.dot,'healthy');assert.equal(r.errorBanner,true);assert.match(r.message,/Could not connect/);
});
test('PIN prompt offers optional five-minute remembrance and Guardian can hide and bound it',()=>{
 const r=fullUI(`$('build-info').click();await pause();result.title=$('pin-title').textContent;result.action=$('pin-action-label').textContent;result.defaultRemember=$('pin-remember').checked;result.label=$('pin-remember-label').textContent;$('pin-cancel').click();await pause();accessState.policy.remember={enabled:false,minutes:60};await GameShelfAccess.refresh();$('build-info').click();await pause();result.hidden=$('pin-remember-option').hidden;result.disabled=$('pin-remember').disabled;`,{rules:{settings:{mode:'pin',hidden:false}}});
 assert.equal(r.title,'Guardian PIN Required');assert.equal(r.action,'Settings menu');assert.equal(r.defaultRemember,false);assert.match(r.label,/5 minutes/);assert.equal(r.hidden,true);assert.equal(r.disabled,true);
});
test('UI scaling is bounded, saved on release, exported, and preserves normal wheel scrolling',()=>{
 const r=fullUI(`result.initial=uiScale;result.exported=capturePreferences()['ui-scale'];$('dynamic-scale').checked=false;$('dynamic-scale').dispatchEvent(new Event('change'));await pause();$('ui-scale').value='.75';$('ui-scale').dispatchEvent(new Event('input'));result.beforeRelease=uiScale;$('ui-scale').dispatchEvent(new Event('change'));await pause();result.low=uiScale;$('ui-scale').value='1.5';$('ui-scale').dispatchEvent(new Event('change'));await pause();result.high=uiScale;result.saved=localStorage.getItem('gameshelf:ui-scale');result.output=$('ui-scale-value').textContent;const zoom=new WheelEvent('wheel',{ctrlKey:true,cancelable:true}),scroll=new WheelEvent('wheel',{cancelable:true});document.dispatchEvent(zoom);document.dispatchEvent(scroll);result.zoomPrevented=zoom.defaultPrevented;result.scrollPrevented=scroll.defaultPrevented;`);
 assert.equal(r.initial,1);assert.equal(r.beforeRelease,1);assert.equal(r.exported,'1');assert.equal(r.low,.75);assert.equal(r.high,1.5);assert.equal(r.saved,'1.5');assert.equal(r.output,'150%');assert.equal(r.zoomPrevented,false);assert.equal(r.scrollPrevented,false);
});

test('browser zoom shortcuts stay native and pixel density cannot amplify automatic UI scaling',()=>{
 const r=fullUI(`
  result.shortcuts=[];
  for(const modifier of ['ctrlKey','metaKey'])for(const key of ['+','=','-','0']){
   const event=new KeyboardEvent('keydown',{key,[modifier]:true,cancelable:true,bubbles:true});document.dispatchEvent(event);result.shortcuts.push(event.defaultPrevented);
  }
  result.scales=[];
  for(const [width,height,expected]of [[1920,1080,1],[2560,1440,1.25],[3840,2160,1.5]]){
   Object.defineProperty(screen,'width',{configurable:true,value:width});Object.defineProperty(screen,'height',{configurable:true,value:height});
   for(const ratio of [1,1.5,2,3]){Object.defineProperty(window,'devicePixelRatio',{configurable:true,value:ratio});result.scales.push({expected,actual:detectedUIScale()});}
  }
 `);
 assert.ok(r.shortcuts.every(prevented=>!prevented),JSON.stringify(r.shortcuts));
 assert.ok(r.scales.every(({actual,expected})=>actual===expected),JSON.stringify(r.scales));
});

test('cover tools and sliders are compact, evenly sized, draggable beyond snapping, and give live hints',()=>{
 const r=fullUI(`document.querySelector('.gs-card-info').click();$('edit-game-cover').click();await pause();result.order=[...document.querySelectorAll('.gs-cover-tool-row>button')].map(el=>el.id);const a=$('cover-zoom').getBoundingClientRect(),b=$('cover-tilt').getBoundingClientRect();result.widths=[a.width,b.width];$('cover-zoom').value='1.5';$('cover-zoom').dispatchEvent(new Event('input'));result.zoomHint=$('cover-zoom').dataset.tooltip;$('cover-zoom').dispatchEvent(new PointerEvent('pointerdown',{bubbles:true}));await pause();result.live=$('app-tooltip').textContent;$('cover-zoom').value='2';$('cover-zoom').dispatchEvent(new Event('input',{bubbles:true}));await pause();result.updated=$('app-tooltip').textContent;document.dispatchEvent(new PointerEvent('pointerup'));$('cover-snap').click();result.snap=$('cover-snap').getAttribute('aria-pressed');result.cancel=getComputedStyle($('cover-editor-cancel')).alignItems;`);
 assert.deepEqual(r.order,['game-cover-stretch','cover-mirror','cover-snap','cover-rotate-left']);assert.ok(Math.abs(r.widths[0]-r.widths[1])<1);assert.match(r.zoomHint,/150%/);assert.match(r.live,/150%/);assert.match(r.updated,/200%/);assert.equal(r.snap,'false');assert.equal(r.cancel,'center');
});
test('dropdowns animate on opening and selection, keep their caret, and align at each scale',()=>{
 const r=fullUI(`const records=[],native=Element.prototype.animate;Element.prototype.animate=function(frames,options){const motion=native.call(this,frames,options);if(this.id==='gs-select-menu')records.push(frames);return motion;};$('build-info').click();await pause(220);$('settings-advanced').click();await pause(400);result.carets=[];result.edges=[];result.rects=[];for(const scale of [.75,1.25,1.5]){uiScale=scale;applyUIScale();await pause(250);for(const id of ['theme-select','expand-list-image']){const select=$(id);select.scrollIntoView({block:'center',behavior:'instant'});await pause(80);GameShelfSelect.open(select);await pause(180);const rect=select.getBoundingClientRect(),menu=$('gs-select-menu').getBoundingClientRect();result.rects.push({scale,id,rect:rect.toJSON(),menu:menu.toJSON(),open:$('gs-select-menu').matches(':popover-open')});result.edges.push(Math.abs(rect.left-menu.left)<2&&Math.abs(rect.width-menu.width)<2);result.carets.push(getComputedStyle(select).backgroundImage!=='none');document.querySelector('#gs-select-menu [role="option"]').click();await pause(180);}}result.animations=records.length;`,{motion:1.1,live:true});
 assert.ok(r.edges.every(Boolean),JSON.stringify(r));assert.ok(r.carets.every(Boolean));assert.ok(r.animations>=12,r.animations);
});

test('manual refresh cooldown warns and pulses red without starting another request',()=>{
 const r=fullUI(`$('gs-refresh-trigger').click();await pause();const before=requests.filter(item=>item.url==='/api/games?forceRefresh=1').length;$('gs-refresh-trigger').click();await pause();result.before=before;result.after=requests.filter(item=>item.url==='/api/games?forceRefresh=1').length;result.warning=$('notification-banner').classList.contains('gs-notification-warning');result.icon=document.querySelector('.gs-notification-check svg path').getAttribute('d');result.red=$('gs-refresh-trigger').classList.contains('gs-refresh-limited');result.busy=$('library-stage').classList.contains('gs-refreshing');`);
 assert.equal(r.before,1);assert.equal(r.after,1);assert.equal(r.warning,true);assert.equal(r.icon,'M10 4v7m0 4h.01');assert.equal(r.red,true);assert.equal(r.busy,false);
});

test('unchecked remembrance authorizes the open cover editor without another prompt',()=>{
 const r=fullUI(`document.querySelector('.gs-card-info').click();$('edit-game-cover').click();await pause();$('pin-entry').value='7392';$('pin-remember').checked=false;$('pin-form').dispatchEvent(new Event('submit',{cancelable:true}));await pause(150);result.editor=$('cover-editor-dialog').open;result.scopes=Object.keys(accessState.grants);result.used=requests.filter(item=>item.url==='/api/access/enter').map(item=>JSON.parse(item.body).action);$('game-cover-stretch').click();await pause();result.again=$('pin-dialog').open;result.action=$('pin-action-label').textContent;result.requests=requests;result.dialogs=[...document.querySelectorAll('dialog[open]')].map(el=>el.id);`,{rules:{covers:{mode:'pin',hidden:false}}});
 assert.equal(r.editor,true,JSON.stringify(r));assert.deepEqual(r.scopes,[]);assert.deepEqual(r.used,['covers']);assert.equal(r.again,false);assert.match(r.action,/covers/i);
});

test('cover edge snapping attracts nearby edges without trapping a continuous drag',()=>{
 const r=fullUI(`document.querySelector('.gs-card-info').click();$('edit-game-cover').click();await pause();const art=document.createElement('canvas');art.width=art.height=1200;editorImage=new Image();const loaded=new Promise(resolve=>editorImage.onload=resolve);editorImage.src=art.toDataURL();await loaded;const canvas=$('cover-editor-canvas');canvas.setPointerCapture=()=>{};const rect=canvas.getBoundingClientRect(),x=rect.left+rect.width/2,y=rect.top+rect.height/2;canvas.dispatchEvent(new PointerEvent('pointerdown',{clientX:x,clientY:y,pointerId:1}));canvas.dispatchEvent(new PointerEvent('pointermove',{clientX:x+3,clientY:y,pointerId:1}));result.near=editorPan.x;canvas.dispatchEvent(new PointerEvent('pointermove',{clientX:x+40,clientY:y,pointerId:1}));result.escape=editorPan.x;const edge=150*rect.width/canvas.width;canvas.dispatchEvent(new PointerEvent('pointermove',{clientX:x+edge+2,clientY:y,pointerId:1}));result.edge=editorPan.x;canvas.dispatchEvent(new PointerEvent('pointerup',{pointerId:1}));$('cover-snap').click();editorPan={x:0,y:0};canvas.dispatchEvent(new PointerEvent('pointerdown',{clientX:x,clientY:y,pointerId:1}));canvas.dispatchEvent(new PointerEvent('pointermove',{clientX:x+3,clientY:y,pointerId:1}));result.free=editorPan.x;`);
 assert.equal(r.near,0);assert.ok(r.escape>40);assert.equal(r.edge,150);assert.ok(r.free>0);
});

test('setup background art remains viewport-sized independently of the UI scale',()=>{
 const r=fullUI(`result.bounds=[];for(const scale of [.75,1.25,1.5]){uiScale=scale;applyUIScale();dispatchEvent(new Event('resize'));await pause();const rect=document.querySelector('.gs-onboarding-ambient').getBoundingClientRect();result.bounds.push({scale,width:rect.width,height:rect.height,viewport:[innerWidth,innerHeight]});}`,{setup:true});
 for(const rect of r.bounds){assert.ok(Math.abs(rect.width-rect.viewport[0])<2,JSON.stringify(r));assert.ok(Math.abs(rect.height-rect.viewport[1])<2,JSON.stringify(r));}
});

for (const setup of [true, false]) {
 test(`network credential guidance stays accessible when adding and editing in ${setup ? 'setup' : 'Library Sources'} across mobile and desktop`,()=>{
  for (const width of [320, 390, 1280]) {
   const r=fullUI(`
    if(!${setup}){
     config.sources=[{id:'saved-nas',protocol:'smb',url:'smb://nas/games',name:'Saved NAS',username:'reader',hasPassword:true}];
     await loadServerSettings();$('build-info').click();$('settings-advanced').click();await pause();$('open-library-manager').click();await pause();$('open-server-settings').click();await pause();
    }
    $('${setup ? 'setup' : 'server'}-add-network').click();await pause();
    const dialog=$('network-editor-dialog'),note=$('network-permissions-note');
    result.single=document.querySelectorAll('#network-permissions-note').length;
    result.description=dialog.ariaDescribedByElements?.map(el=>el.textContent).join(' ');
    result.text=note.textContent;result.static=!note.hasAttribute('role')&&!note.hasAttribute('aria-live')&&note.tabIndex===-1;
    result.beforeFields=!!(note.compareDocumentPosition($('network-protocol'))&Node.DOCUMENT_POSITION_FOLLOWING);
    result.layouts=[];
    for(const scale of [.75,1,1.5]){
     document.documentElement.style.setProperty('--ui-scale',scale);await pause();
     const box=note.getBoundingClientRect(),menu=dialog.getBoundingClientRect();
     result.layouts.push({visible:box.width>0&&box.height>0&&box.top>=menu.top&&box.bottom<=menu.bottom,
      fits:dialog.scrollWidth<=dialog.clientWidth+1&&note.scrollWidth<=note.clientWidth+1&&menu.left>=0&&menu.right<=innerWidth});
    }
    document.documentElement.style.setProperty('--ui-scale',1);
    result.protocols=[];
    for(const protocol of ['smb','nfs','sftp','webdav','ftp','ftps']){
     $('network-protocol').value=protocol;$('network-protocol').dispatchEvent(new Event('change'));
     result.protocols.push(!note.hidden&&getComputedStyle(note).display!=='none'&&note.textContent===result.text);
    }
    $('network-protocol').value='smb';$('network-protocol').dispatchEvent(new Event('change'));
    $('network-url').value='smb://nas/new-games';$('network-url').dispatchEvent(new Event('input'));
    $('network-username').value='read-only-user';$('network-password').value='test-secret';
    result.requiresBoundary=!!dialog.querySelector('#network-boundary-confirmed');
    $('network-use').click();await pause(150);result.added=!dialog.open;
    result.credentials=JSON.parse(requests.filter(r=>r.url==='/api/network-test').at(-1).body);
    document.querySelector('#${setup ? 'setup' : 'server'}-source-list [aria-label="Edit Family NAS"]').click();await pause();
    result.edit=dialog.open&&$('network-editor-title').textContent==='Edit Network Location'&&note.getBoundingClientRect().height>0;
    result.editDescription=dialog.ariaDescribedByElements?.includes(note);
    $('network-editor-cancel').click();await pause();result.cancelled=!dialog.open;result.cleared=$('network-password').value==='';
    ${setup ? '' : `document.querySelector('#server-source-list [aria-label="Edit Saved NAS"]').click();await pause();result.savedWarning=dialog.open&&dialog.ariaDescribedByElements?.includes(note)&&note.getBoundingClientRect().height>0;result.savedPassword=$('network-password').value;result.savedPlaceholder=$('network-password').placeholder;`}
   `,{setup,width,live:width<600});
   assert.equal(r.single,1);assert.equal(r.description,r.text);
   assert.match(r.text,/performs read operations/);assert.match(r.text,/cannot revoke write permissions/);
   assert.match(r.text,/dedicated read-only account/);assert.match(r.text,/share configured as read-only on your server/);
   assert.equal(r.static,true);assert.equal(r.beforeFields,true);
   assert.ok(r.layouts.every(layout=>layout.visible&&layout.fits),JSON.stringify({width,layouts:r.layouts}));
   assert.deepEqual(r.protocols,[true,true,true,true,true,true]);assert.equal(r.requiresBoundary,false);
   assert.equal(r.added,true);assert.equal(r.credentials.username,'read-only-user');assert.equal(r.credentials.password,'test-secret');
   assert.equal(r.edit,true);assert.equal(r.editDescription,true);assert.equal(r.cancelled,true);assert.equal(r.cleared,true);
   if(!setup){assert.equal(r.savedWarning,true);assert.equal(r.savedPassword,'');assert.equal(r.savedPlaceholder,'••••••••');}
  }
 });
}


test('closing log configuration releases its logging menu lease and requires PIN again on reopen',()=>{
 const r=fullUI(`
  $('build-info').click();await pause();$('settings-advanced').click();await pause();
  const before=requests.filter(x=>x.url==='/api/access/leave').length;
  $('configure-logs').click();await pause();
  result.firstPrompt=$('pin-dialog').open;
  $('pin-entry').value='7392';$('pin-form').requestSubmit();await pause(120);
  result.opened=$('log-config-dialog').open;
  $('log-config-close').click();await pause(80);
  result.leaves=requests.filter(x=>x.url==='/api/access/leave').slice(before).map(x=>JSON.parse(x.body).scope);
  $('configure-logs').click();await pause();
  result.secondPrompt=$('pin-dialog').open;result.reopenedDirectly=$('log-config-dialog').open;
 `,{configured:true,live:true,rules:{logging:{mode:'pin'}}});
 assert.equal(r.firstPrompt,true);assert.equal(r.opened,true);assert.ok(r.leaves.includes('logging'),JSON.stringify(r.leaves));
 assert.equal(r.secondPrompt,true);assert.equal(r.reopenedDirectly,false);
});

test('health dialog supports drag-safe backdrop dismissal, semantic status badges, contextual Configure name, and valid section aria-labelledby targets',()=>{
 const r=fullUI(`
  const dangling=[];
  for(const el of document.querySelectorAll('[aria-labelledby]')){
   for(const id of el.getAttribute('aria-labelledby').split(/\\s+/).filter(Boolean)){
    if(!document.getElementById(id))dangling.push({tag:el.tagName,id:el.id||el.className,missing:id});
   }
  }
  result.dangling=dangling;
  $('open-library-health').click();await pause(120);
  const dialog=$('health-dialog'),rect=dialog.getBoundingClientRect();
  const badge=dialog.querySelector('.gs-health-indicator');
  badge.focus();
  result.badgeRole=badge.getAttribute('role');result.badgeLabel=badge.getAttribute('aria-label');result.badgeOutline=getComputedStyle(badge).outlineWidth;
  result.configureLabel=$('health-configure').getAttribute('aria-label');
  const outsideX=Math.max(1,rect.left-20),outsideY=Math.max(1,rect.top-20);
  dialog.dispatchEvent(new PointerEvent('pointerdown',{bubbles:true,button:0,clientX:rect.left+20,clientY:rect.top+20}));
  dialog.dispatchEvent(new PointerEvent('pointerup',{bubbles:true,button:0,clientX:outsideX,clientY:outsideY}));
  dialog.dispatchEvent(new MouseEvent('click',{bubbles:true,clientX:outsideX,clientY:outsideY}));
  result.retainedAfterDrag=dialog.open;
  dialog.dispatchEvent(new PointerEvent('pointerdown',{bubbles:true,button:0,clientX:outsideX,clientY:outsideY}));
  dialog.dispatchEvent(new PointerEvent('pointerup',{bubbles:true,button:0,clientX:outsideX,clientY:outsideY}));
  dialog.dispatchEvent(new MouseEvent('click',{bubbles:true,clientX:outsideX,clientY:outsideY}));
  await pause(40);result.closedOnBackdrop=!dialog.open;
 `,{configured:false,live:true});
 assert.deepEqual(r.dangling,[]);
 assert.equal(r.badgeRole,'img');assert.match(r.badgeLabel,/Healthy|Degraded/);assert.equal(r.badgeOutline,'2px');
 assert.equal(r.configureLabel,'Configure monitoring options');
 assert.equal(r.retainedAfterDrag,true);assert.equal(r.closedOnBackdrop,true);
});


test('Settings uses one readable column in a narrow landscape browser viewport',()=>{
 const r=fullUI(`$('build-info').click();await pause(250);const dialog=$('settings-dialog'),box=dialog.getBoundingClientRect();result.columns=getComputedStyle(dialog).gridTemplateColumns.split(' ').length;result.bounds=box.left>=0&&box.right<=innerWidth+1&&box.top>=0&&box.bottom<=innerHeight+1;result.overflow=document.documentElement.scrollWidth>innerWidth;`,{width:632,height:452,live:true});
 assert.equal(r.columns,1);assert.equal(r.bounds,true);assert.equal(r.overflow,false);
});


test('browser fixture honors explicitly requested narrow and short viewport heights',()=>{
 const r=fullUI(`result.width=innerWidth;result.height=innerHeight;`,{width:390,height:520,live:true});
 assert.equal(r.width,390);assert.equal(r.height,520);
});


test('mocked Adult Advanced defaults remove preference prompts while retaining administration prompts',()=>{
 for(const mode of ['guardian','allow']){
  const r=fullUI(`
   const until=async check=>{for(let n=0;n<100;n++){if(check())return;await pause(20);}throw Error('Adult workflow did not settle');};
   accessState.sessionPIN=true;accessState.personalPIN=true;await GameShelfAccess.refresh();
   let challenges=0;const observer=new MutationObserver(()=>{if($('pin-dialog').open)challenges++;});observer.observe($('pin-dialog'),{attributes:true,attributeFilter:['open']});
   $('build-info').click();await until(()=>$('settings-dialog').open);$('settings-advanced').click();
   if(${JSON.stringify(mode)}==='guardian'){
    await until(()=>$('pin-dialog').open);result.preferences=challenges;
    const closed=new Promise(resolve=>$('pin-dialog').addEventListener('close',resolve,{once:true}));$('pin-cancel').click();await closed;
    result.cancelled=$('settings-advanced').getAttribute('aria-pressed')==='false';
   }else{
    await until(()=>$('settings-advanced').getAttribute('aria-pressed')==='true');
    $('dynamic-scale').checked=false;$('dynamic-scale').dispatchEvent(new Event('change'));
    await until(()=>!$('ui-scale').disabled);$('ui-scale').value='1.25';$('ui-scale').dispatchEvent(new Event('change'));
    await until(()=>requests.some(r=>r.url==='/api/settings-events'&&JSON.parse(r.body||'{}')['ui-scale']==='1.25'));
    result.preferences=challenges;result.scale=localStorage.getItem('gameshelf:ui-scale');
    $('open-family-controls').click();await until(()=>$('pin-dialog').open);result.admin=challenges;
   }
   observer.disconnect();
  `,{configured:true,rules:{settings:{mode:'allow'},advanced:{mode},admin:{mode:'guardian'}},live:true});
  assert.equal(r.preferences,mode==='guardian'?1:0,JSON.stringify({mode,r}));
  if(mode==='guardian')assert.equal(r.cancelled,true);else {assert.equal(r.scale,'1.25');assert.equal(r.admin,1);}
 }
});

test('high-refresh viewport canvases throttle 240Hz ticks and repaint immediately on resize',()=>{
 const runThrottle=(file,runScript)=>{
  const vm=require('node:vm');
  let now=0,next=0,clears=0,resizeHandler=null;
  const frames=new Map();
  const ctx={scale(){},clearRect(){clears++;},beginPath(){},moveTo(){},lineTo(){},stroke(){},arc(){},fill(){},ellipse(){}};
  const canvas={className:'',width:0,height:0,setAttribute(){},getContext:()=>ctx,remove(){}};
  const body={isConnected:true,appendChild(){},getBoundingClientRect(){throw new Error('viewport resize should not force body layout');}};
  const document={body,documentElement:{style:{setProperty(){}}},createElement:()=>canvas};
  const window={document,innerWidth:2560,innerHeight:1440,devicePixelRatio:2,addEventListener:(e,fn)=>{if(e==='resize')resizeHandler=fn;},removeEventListener(){}};
  vm.runInNewContext(fs.readFileSync(path.join(root,file),'utf8'),{document,window,innerWidth:2560,innerHeight:1440,devicePixelRatio:2,performance:{now:()=>now},Math,matchMedia:()=>({matches:false,addEventListener(){},removeEventListener(){}}),requestAnimationFrame:cb=>{frames.set(++next,cb);return next;},cancelAnimationFrame:id=>frames.delete(id)});
  const step=ms=>{now+=ms;const cbs=[...frames.values()];frames.clear();for(const cb of cbs)cb(now);};
  runScript(window);
  const initial=clears;
  for(let i=0;i<6;i++)step(4.17);
  const after240Hz=clears;
  resizeHandler();
  const afterResize=clears;
  return {initial,after240Hz,afterResize,pending:frames.size,width:canvas.width};
 };
 const rain=runThrottle('web/rain.js',w=>w.GameShelfRain.setTheme('rain',()=>1));
 assert.equal(rain.initial,1);
 assert.equal(rain.after240Hz,2,'rain should skip sub-14ms 240Hz frames');
 assert.equal(rain.afterResize,3,'rain resize must repaint immediately');
 assert.equal(rain.pending,1);
 const cosmos=runThrottle('web/ambience.js',w=>w.GameShelfAmbience.setTheme('cosmos',()=>1));
 assert.equal(cosmos.initial,1);
 assert.equal(cosmos.after240Hz,1,'cosmos viewport should skip sub-32ms 240Hz frames');
 assert.equal(cosmos.afterResize,2,'cosmos resize must repaint immediately');
 assert.equal(cosmos.pending,1);
 assert.equal(cosmos.width,2560*1.25);
});
