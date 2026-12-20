const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {fullUI}=require('./browser-fixture.cjs');

test('fresh setup configures profiles and creates the first Guardian profile without stacked Controls or another unlock',()=>{
 const r=fullUI(`$('setup-next').click();$('setup-family-profiles').click();await waitForUI(()=>$('profile-wizard-dialog').open,'first Guardian walkthrough');result.manager=$('family-controls-dialog').open;result.prompt=$('pin-dialog').open;result.creation=$('profile-wizard-dialog').open;result.controls=$('family-dialog').open;$('wizard-nickname').value='Pat';$('wizard-next').click();$('wizard-next').click();$('wizard-new-pin').value='7392';$('wizard-confirm-pin').value='7392';$('wizard-create').click();await waitForUI(()=>$('guardian-second-dialog').open&&profileState.enabled&&!$('profiles-enabled').disabled,'first Guardian profile creation');result.staged=$('profiles-enabled').checked;result.pending=$('profiles-enabled').disabled;result.enabled=profileState.enabled;result.noRepeat=!$('pin-dialog').open;result.unlocks=requests.filter(r=>r.url==='/api/access/unlock').length;result.linked=profileState.profiles.some(p=>p.nickname==='Pat'&&p.usesGuardianPIN);`,{configured:false,setup:true,withProfiles:true,profilesEnabled:false,live:true});
 assert.equal(r.manager,false);assert.equal(r.prompt,false);assert.equal(r.creation,true);assert.equal(r.controls,false);assert.equal(r.enabled,true);assert.equal(r.staged,true);assert.equal(r.pending,false);assert.equal(r.noRepeat,true);assert.equal(r.unlocks,0);assert.equal(r.linked,true);
});
for(const second of [false,true])test('setup offers regular profiles repeatedly after second Guardian '+(second?'creation':'declined'),()=>{
 const r=fullUI(`
  const opened=id=>waitForUI(()=>$(id+'-dialog').open,id);
  const create=async (name,guardian)=>{
   await opened('profile-wizard');
   $('wizard-nickname').value=name;$('wizard-next').click();
   if(!guardian&&$('wizard-role-choices').querySelector('[value="administrator"]'))throw Error('Guardian offered');
   $('wizard-next').click();
   $('wizard-new-pin').value=$('wizard-confirm-pin').value=name==='Sam'?'2578':'7392';
   $('wizard-create').click();
  };
  $('setup-next').click();$('setup-tour').nextElementSibling.click();
  $('setup-family-profiles').click();await opened('profile-wizard');
  $('wizard-cancel').click();
  await waitForUI(()=>!$('profile-wizard-dialog').open&&!$('setup-family-profiles').disabled,'cancelled setup');
  result.cancelled=!profileState.enabled&&!$('setup-finish-panel').hidden;
  $('setup-family-profiles').click();await create('Pat',true);
  await opened('guardian-second');$('guardian-second-${second?'yes':'no'}').click();
  if(${second})await create('Sam',true);
  for(const name of ['Alex','Jordan']){
   await opened('setup-profile');$('setup-profile-yes').click();await create(name,false);
  }
  await opened('setup-profile');$('setup-profile-no').click();
  await waitForUI(()=>!$('setup-family-profiles').disabled,'setup resumed');
  result.finish=!$('setup-finish-panel').hidden&&!$('setup-tour').checked&&!document.querySelector('dialog[open]');
  result.focus=document.activeElement.id;
  result.saved=profileState.profiles.map(p=>[p.nickname,!!p.usesGuardianPIN]);
 `,{configured:false,setup:true,withProfiles:true,profilesEnabled:false,live:true,motion:second?1:0});
 assert.equal(r.cancelled,true);assert.equal(r.finish,true);assert.equal(r.focus,'setup-family-profiles');
 assert.deepEqual(r.saved,[['Pat',true],...(second?[['Sam',true]]:[]),['Alex',false],['Jordan',false]]);
});
test('setup tour shows checked state and the PIN toggle stays centered through wizard motion',()=>{
 for(const [width,renderDelay] of [[320,0],[390,0],[1280,0],[1280,350]]){
  const r=fullUI(`
   $('setup-next').click();await pause(300);
   const tour=$('setup-tour'),label=tour.nextElementSibling;
   const fill=getComputedStyle(tour).backgroundColor;
   label.click();await pause(250);
   result.tour=!tour.checked&&getComputedStyle(tour).backgroundColor!==fill;
   GameShelfProfiles.openWizard();
   await waitForUI(()=>$('profile-wizard-dialog').open,'wizard');
   await pause(300);
   $('wizard-nickname').value='Alex';
   const moving=id=>$(id).getAnimations().some(a=>a.effect.getKeyframes().some(f=>f.transform));
   $('wizard-next').click();result.next=moving('wizard-step-1');
   $('wizard-back').click();result.back=moving('wizard-step-0');
   $('wizard-next').click();$('wizard-next').click();await pause(300);
   const pin=$('wizard-require-pin'),fields=$('wizard-pin-fields');
   const center=e=>{const b=e.getBoundingClientRect();return b.y+b.height/2;};
   const y=center(pin);result.center=Math.abs(y-center(pin.nextElementSibling));
   pin.click();
   if(${renderDelay}){
    // Reproduce a busy renderer outlasting the former fixed 300ms sample.
    const sampledAfter=pause(300);
    const blockedUntil=performance.now()+${renderDelay};
    while(performance.now()<blockedUntil){}
    await sampledAfter;
   }
   await waitForUI(()=>fields.getAnimations().length===0,'PIN hide animation completion');
   result.off=getComputedStyle(fields).visibility==='hidden'&&$('wizard-new-pin').disabled;
   result.shift=Math.abs(y-center(pin));
   pin.click();result.reveal=moving('wizard-pin-fields');
   await pause(300);result.shift=Math.max(result.shift,Math.abs(y-center(pin)));
   const media=window.matchMedia;
   window.matchMedia=q=>q.includes('prefers-reduced-motion')?{matches:true}:media(q);
   pin.click();result.reduced=moving('wizard-pin-fields');$('wizard-back').click();result.reducedBack=moving('wizard-step-1');
  `,{width,configured:false,setup:true,withProfiles:true,live:true,motion:1});
  assert.ok(r.tour&&r.off&&r.center<1&&r.shift<1,JSON.stringify({width,renderDelay,...r}));
  assert.ok(r.next&&r.back&&r.reveal&&!r.reduced&&!r.reducedBack,JSON.stringify({width,renderDelay,...r}));
 }
});
test('setup Finish preserves validation and skips transient progress and welcome notices',()=>{
 const r=fullUI(`
  $('setup-next').click();$('setup-tour').click();
  const submit=()=>$('setup-form').dispatchEvent(new Event('submit',{cancelable:true}));
  $('setup-refresh').value='';submit();result.validation=$('setup-status').textContent;
  $('setup-refresh').value='0';submit();result.progress=$('setup-status').textContent;
  await waitForUI(()=>$('setup-page').hidden&&!$('setup-save').disabled,'completed setup');
  result.notice=$('notification-text').textContent;
 `,{configured:false,setup:true,withProfiles:true,profilesEnabled:false,live:true});
 assert.match(r.validation,/whole hours/);assert.equal(r.progress,'');assert.doesNotMatch(r.notice,/Welcome to GameShelf/);
});
test('resumed setup still requires an existing Guardian PIN to manage profiles',()=>{
 const r=fullUI(`$('setup-next').click();$('setup-family-profiles').click();await waitForUI(()=>$('pin-dialog').open,'Guardian PIN prompt');result.prompt=$('pin-dialog').open;result.manager=$('profiles-dialog').open;`,{configured:true,setup:true,withProfiles:true});
 assert.equal(r.prompt,true);assert.equal(r.manager,false);
});
test('Guardian PIN entry from a Guardian profile opens only the PIN Settings submenu',()=>{
 const r=fullUI(`accessState.guardians=[{id:'guardian-1',name:'Pat'}];profileState.guardians=accessState.guardians;profileState.profiles=[{id:'g1',nickname:'Pat',roles:['administrator'],usesGuardianPIN:true,guardianID:'guardian-1',pinRequired:true}];await GameShelfProfiles.open();$('profiles-list').querySelector('[aria-label="Edit Pat"]').click();await waitForUI(()=>$('profile-editor-dialog').open,'Guardian profile editor');$('profile-change-guardian-pin').click();await waitForUI(()=>$('family-pin-dialog').open,'PIN Settings submenu');result.pin=$('family-pin-dialog').open;result.controls=$('family-dialog').open;result.minutes=getComputedStyle($('family-remember-minutes')).textAlign;result.currentField=!$('family-current-pin-field').hidden;`,{configured:false,withProfiles:true});
 assert.equal(r.pin,true);assert.equal(r.controls,false);assert.equal(r.minutes,'center');assert.equal(r.currentField,true);
});
test('profile tiles are square and selection uses the shared PIN dialog with cancellation back to the picker',()=>{
 const r=fullUI(`profileState.enabled=true;profileState.profiles=[{id:'a',nickname:'Jamie',roles:['child'],avatar:'builtin:star-pilot'},{id:'b',nickname:'Riley',roles:['adult'],avatar:'builtin:cosmic-fox'}];await GameShelfProfiles.initialize();await waitForUI(()=>$('profile-picker').open&&$('profile-picker-list').children.length===2,'profile picker tiles');const tile=$('profile-picker-list').querySelector('button'),rect=tile.getBoundingClientRect(),list=$('profile-picker-list').getBoundingClientRect(),header=$('profile-picker-title').parentElement.getBoundingClientRect(),shield=$('profile-guardian').getBoundingClientRect();
 result.compact=shield.bottom<=list.top&&Math.abs(shield.right-list.right)<2&&$('profile-picker').getBoundingClientRect().bottom-list.bottom<32;
 result.square=Math.abs(rect.width-rect.height)<2;result.edges=Math.abs(rect.left-header.left)<2&&Math.abs($('profile-picker-list').lastElementChild.getBoundingClientRect().right-header.right)<2;result.photo=tile.querySelector('img').src.includes('star-pilot');tile.click();await waitForUI(()=>$('pin-dialog').open,'profile PIN dialog');result.title=$('pin-title').textContent;result.label=$('pin-entry').getAttribute('aria-label');result.picker=$('profile-picker').open;result.search=!!$('profile-search');$('pin-cancel').click();await waitForUI(()=>!$('pin-dialog').open&&$('profile-picker').open,'cancelled PIN dialog');result.cancelled=!$('pin-dialog').open&&$('profile-picker').open;`,{withProfiles:true,configured:false,profileNeeded:true});
 assert.equal(r.square,true);assert.equal(r.edges,true);assert.equal(r.compact,true);assert.equal(r.photo,true);assert.equal(r.title,'Profile PIN Required');assert.equal(r.label,'PIN for Jamie');assert.equal(r.picker,true);assert.equal(r.search,false);assert.equal(r.cancelled,true);
});
test('all 50 built-ins are selectable and saved as a profile photo',()=>{
 const r=fullUI(`await GameShelfProfiles.open();$('profile-add').click();await waitForUI(()=>$('profile-wizard-dialog').open,'Add Profile walkthrough');$('wizard-photo').click();await waitForUI(()=>$('avatar-dialog').open&&$('avatar-options').children.length===50,'built-in avatar options from photo edit button');result.count=$('avatar-options').children.length;const option=$('avatar-options').querySelector('[data-avatar="builtin:cosmic-fox"]');const save=$('avatar-select'),box=save.getBoundingClientRect();
 result.saveIcon=!!save.querySelector('.gs-save-icon')&&save.getAttribute('aria-label')==='Save profile photo';
 option.click();
 result.stable=save.disabled&&getComputedStyle(save).opacity==='1'&&save.getBoundingClientRect().top===box.top;
 await waitForUI(()=>!$('avatar-canvas').hidden&&!$('avatar-select').disabled,'built-in avatar preview');$('avatar-select').click();await waitForUI(()=>!$('avatar-dialog').open&&$('wizard-photo-image').src.includes('cosmic-fox'),'built-in avatar applied');result.preview=$('wizard-photo-image').src.includes('cosmic-fox');result.editLabel=$('wizard-photo').getAttribute('aria-label');$('wizard-nickname').value='Fox';$('wizard-next').click();$('wizard-next').click();await waitForUI(()=>!!$('wizard-summary-avatar').querySelector('img'),'wizard summary avatar');result.summaryPhoto=$('wizard-summary-avatar').querySelector('img').src.includes('cosmic-fox');$('wizard-new-pin').value='2468';$('wizard-confirm-pin').value='2468';$('wizard-create').click();await waitForUI(()=>!$('profile-wizard-dialog').open&&profileState.profiles.length===1,'profile saved with built-in photo');result.avatar=profileState.profiles[0].avatar;`,{withProfiles:true,configured:false,live:true});
 assert.equal(r.count,50);assert.equal(r.saveIcon,true);assert.equal(r.stable,true);assert.equal(r.preview,true);assert.equal(r.editLabel,'Change profile photo');assert.equal(r.summaryPhoto,true);assert.equal(r.avatar,'builtin:cosmic-fox');
});
test('uploading a rectangular photo provides a square crop and cancellation preserves the profile',()=>{
 const r=fullUI(`await GameShelfProfiles.open();$('profile-add').click();await waitForUI(()=>$('profile-wizard-dialog').open,'Add Profile walkthrough');$('wizard-photo').click();await waitForUI(()=>$('avatar-dialog').open,'avatar picker');const source=document.createElement('canvas');source.width=400;source.height=200;source.getContext('2d').fillRect(0,0,400,200);const blob=await new Promise(resolve=>source.toBlob(resolve,'image/png')),files=new DataTransfer();files.items.add(new File([blob],'photo.png',{type:'image/png'}));$('avatar-file').files=files.files;$('avatar-file').dispatchEvent(new Event('change'));await waitForUI(()=>!$('avatar-canvas').hidden&&!$('avatar-select').disabled,'uploaded avatar preview');result.crop=!$('avatar-canvas').hidden;result.width=$('avatar-canvas').width;result.height=$('avatar-canvas').height;$('avatar-zoom').value='2';$('avatar-zoom').dispatchEvent(new Event('input'));$('avatar-select').click();await waitForUI(()=>!$('avatar-dialog').open&&$('wizard-photo-image').src.startsWith('data:image/jpeg;base64,'),'uploaded avatar applied');result.upload=$('wizard-photo-image').src.startsWith('data:image/jpeg;base64,');const selected=$('wizard-photo-image').src;$('wizard-photo').click();await waitForUI(()=>$('avatar-dialog').open&&$('avatar-options').children.length>0,'reopened avatar picker');$('avatar-options').firstElementChild.click();await waitForUI(()=>$('avatar-options').firstElementChild.getAttribute('aria-pressed')==='true'&&!$('avatar-select').disabled,'replacement avatar preview');$('avatar-cancel').click();await waitForUI(()=>!$('avatar-dialog').open,'cancelled avatar picker');await pause(20);result.preserved=selected===$('wizard-photo-image').src;`,{withProfiles:true,configured:false,live:true});
 assert.equal(r.crop,true);assert.equal(r.width,256);assert.equal(r.height,256);assert.equal(r.upload,true);assert.equal(r.preserved,true);
});
test('role labels offer specific help without selecting their dropdowns and selections center',()=>{
 const r=fullUI(`await GameShelfProfiles.open();$('role-add').click();await waitForUI(()=>$('role-editor-dialog').open,'role editor');const row=$('role-rules').querySelector('[data-action="downloads"]'),name=row.querySelector('span'),select=row.querySelector('select');name.click();result.hint=name.dataset.tooltip;result.unfocused=document.activeElement!==select;result.noMenu=!$('gs-select-menu').matches(':popover-open');result.align=getComputedStyle(select).textAlignLast;result.template=getComputedStyle($('role-template')).textAlignLast;`,{withProfiles:true,configured:false,live:true});
 assert.match(r.hint,/download|ZIP/i);assert.equal(r.unfocused,true);assert.equal(r.noMenu,true);assert.equal(r.align,'center');assert.equal(r.template,'center');
});
test('setup expansion stays within the viewport at desktop and mobile scales',()=>{
 for(const [width,height,screenSize]of [[1920,1080,[1920,1080]],[2560,1440,[2560,1440]],[390,844,[390,844]]]){
 const r=fullUI(`$('setup-next').click();await pause(280);document.querySelector('#setup-finish-panel details').open=true;await pause(380);for(let n=0;n<40&&$('setup-form').classList.contains('gs-resizing');n++)await pause(40);const stage=$('setup-page').getBoundingClientRect(),form=$('setup-form').getBoundingClientRect();result.viewport=innerHeight;result.bottom=stage.bottom;result.formBottom=form.bottom;result.outer=document.documentElement.scrollHeight<=innerHeight+2;result.inner=getComputedStyle($('setup-form')).overflowY;document.querySelector('#setup-finish-panel details').open=false;await pause(380);result.after=document.documentElement.scrollHeight<=innerHeight+2;`,{setup:true,configured:false,width,height,screenSize,motion:1.1,live:true});
 assert.equal(r.outer,true,JSON.stringify({width,r}));assert.equal(r.after,true,JSON.stringify({width,r}));assert.ok(r.bottom<=r.viewport+2,JSON.stringify({width,r}));assert.ok(['auto','hidden'].includes(r.inner));
 }
});
test('dropdown animation timing stays stable, ends in whole rows and hides smoothly after a choice',()=>{
 const r=fullUI(`$('setup-next').click();await pause(300);GameShelfSelect.open($('setup-theme'));await pause(40);const menu=$('gs-select-menu'),animation=menu.getAnimations().find(a=>a.id==='gs-dropdown');result.start=animation.effect.getTiming().duration;applyMotionSpeed();result.end=animation.effect.getTiming().duration;await pause(250);const row=menu.firstElementChild.getBoundingClientRect().height,rect=menu.getBoundingClientRect();result.rows=(rect.height-uiScale)/row;menu.children[2].click();await pause(50);result.closing=menu.matches(':popover-open');await pause(250);result.closed=!menu.matches(':popover-open');result.rounded=getComputedStyle($('setup-theme')).borderBottomLeftRadius;`,{setup:true,configured:false,motion:1.1,live:true});
 assert.equal(r.start,r.end);assert.ok(Math.abs(r.rows-Math.round(r.rows))<.02,JSON.stringify(r));assert.equal(r.closing,true);assert.equal(r.closed,true);assert.notEqual(r.rounded,'0px');
});
test('ordinary password placeholders retain normal spacing and error symbols are centered SVGs',()=>{
 const r=fullUI(`$('setup-add-network').click();await pause();result.spacing=getComputedStyle($('network-password'),'::placeholder').letterSpacing;showNotification('An error message spanning multiple lines to verify the marker remains centered with the message.','error');const box=document.querySelector('.gs-notification-check').getBoundingClientRect(),svg=document.querySelector('.gs-notification-check svg').getBoundingClientRect();result.x=Math.abs(box.left+box.width/2-svg.left-svg.width/2);result.y=Math.abs(box.top+box.height/2-svg.top-svg.height/2);`,{setup:true,configured:false});
 assert.equal(r.spacing,'normal');assert.ok(r.x<.1&&r.y<.1,JSON.stringify(r));
});
test('built-in profile artwork ships as 50 ordinary and one exclusive compact square WebP assets',()=>{
 const dir=path.join(__dirname,'../web/profile-avatars'),files=fs.readdirSync(dir).filter(n=>n.endsWith('.webp'));assert.equal(files.length,51);assert.ok(files.reduce((sum,name)=>sum+fs.statSync(path.join(dir,name)).size,0)<2*1024*1024);
});

test('Require PIN remains optional and selecting a new role replaces the previous role',()=>{
 const r=fullUI(`profileState.profiles=[{id:'p1',nickname:'Jamie',roles:['child'],pinRequired:true,hasSavedPIN:true,allLibraries:true,allGames:true}];await GameShelfProfiles.open();$('profiles-list').querySelector('[aria-label="Edit Jamie"]').click();await waitForUI(()=>$('profile-editor-dialog').open,'Edit Jamie dialog');const checkbox=$('profile-require-pin');checkbox.click();await waitForUI(()=>$('profile-pin-fields').getBoundingClientRect().height<2,'PIN fields collapse');result.collapsed=$('profile-pin-fields').getBoundingClientRect().height<2;result.inert=$('profile-pin-fields').inert;$('profile-role-choices').querySelector('[value="adult"]').click();await waitForUI(()=>$('profile-role-choices').querySelector('[value="adult"]').checked&&$('profile-role-choices').querySelectorAll('input:checked').length===1,'Adult role selection');result.optional=!checkbox.checked&&!checkbox.disabled;result.noInlineWaiver=!$('profile-admin-waiver');result.one=$('profile-role-choices').querySelectorAll('input:checked').length;result.deselected=!$('profile-role-choices').querySelector('[value="administrator"]');`,{withProfiles:true,configured:false,motion:1.1,live:true});
 assert.equal(r.collapsed,true);assert.equal(r.inert,true);assert.equal(r.optional,true);assert.equal(r.noInlineWaiver,true);assert.equal(r.one,1);assert.equal(r.deselected,true);
});
test('a non-administrative profile can be saved without creating a PIN',()=>{
 const r=fullUI(`await GameShelfProfiles.open();$('profile-add').click();await waitForUI(()=>$('profile-wizard-dialog').open,'Add Profile walkthrough');$('wizard-nickname').value='Open Shelf';$('wizard-next').click();$('wizard-next').click();$('wizard-require-pin').click();$('wizard-create').click();await waitForUI(()=>!$('profile-wizard-dialog').open&&profileState.profiles.length===1,'open profile creation');result.profile=profileState.profiles[0];result.body=JSON.parse(requests.filter(r=>r.url==='/api/profiles'&&r.method==='POST').at(-1).body);`,{withProfiles:true,configured:false,live:true});
 assert.equal(r.profile.pinRequired,false);assert.equal(r.body.pin,'');assert.equal(r.body.confirmPIN,'');
});
test('an open profile starts its session directly without showing the PIN prompt',()=>{
 const r=fullUI(`profileState.enabled=true;profileState.profiles=[{id:'open',nickname:'Open Shelf',roles:['child'],pinRequired:false}];await GameShelfProfiles.initialize();const previous=window.fetch;window.fetch=(url,options)=>{if(url==='/api/profiles/login'){window.loginAttempt=JSON.parse(options.body);return new Promise(()=>{});}return previous(url,options);};$('profile-picker-list').querySelector('button').click();await waitForUI(()=>!!window.loginAttempt,'open profile login request');result.login=window.loginAttempt;result.prompt=$('pin-dialog').open;`,{withProfiles:true,configured:false,profileNeeded:true});
 assert.deepEqual(r.login,{id:'open',pin:''});assert.equal(r.prompt,false);
});
test('narrow profile tiles keep square photos and visible nicknames at every UI scale',()=>{
 const r=fullUI(`profileState.enabled=true;profileState.profiles=[{id:'a',nickname:'Jamie',roles:['child']},{id:'b',nickname:'Riley',roles:['adult']}];await GameShelfProfiles.initialize();result.sizes=[];for(const scale of [.75,1,1.5]){uiScale=scale;applyUIScale();await pause(280);const tile=$('profile-picker-list').querySelector('button'),box=tile.getBoundingClientRect(),photo=tile.querySelector('.gs-profile-placeholder').getBoundingClientRect(),name=tile.querySelector('.gs-profile-name').getBoundingClientRect();result.sizes.push({scale,square:Math.abs(photo.width-photo.height)<1,visible:name.height>10&&name.top>=box.top&&name.bottom<=box.bottom,card:Math.abs(box.width-box.height)<1});}`,{withProfiles:true,configured:false,profileNeeded:true,width:390,live:true});
 assert.ok(r.sizes.every(s=>s.square&&s.visible&&s.card),JSON.stringify(r));
});

test('profile controls hide Remove PIN until a saved verifier exists and align identity fields',()=>{
 const r=fullUI(`profileState.profiles=[{id:'open',nickname:'Open Kid',roles:['child'],pinRequired:false,hasSavedPIN:false,allLibraries:true,allGames:true}];await GameShelfProfiles.open();$('profiles-list').querySelector('[aria-label="Edit Open Kid"]').click();await waitForUI(()=>$('profile-editor-dialog').open,'Edit Open Kid dialog');result.hidden=$('profile-remove-pin').hidden;const image=$('profile-photo').getBoundingClientRect(),nickname=$('profile-nickname').closest('label').getBoundingClientRect(),theme=$('profile-theme').getBoundingClientRect();result.top=Math.abs(image.top-nickname.top);result.bottom=Math.abs(image.bottom-theme.bottom);$('profile-require-pin').click();$('profile-require-pin').click();result.stillHidden=$('profile-remove-pin').hidden;result.hint=$('profile-photo').dataset.tooltip;`,{configured:false,withProfiles:true,live:true});
 assert.equal(r.hidden,true);assert.equal(r.stillHidden,true);assert.ok(r.top<5&&r.bottom<3,JSON.stringify(r));assert.doesNotMatch(r.hint,/square/);
});
test('creating the first Guardian profile atomically links it, offers a second Guardian, leaves the manager open on No, and locks Guardian permissions in Edit Profile without another PIN',()=>{
 const r=fullUI(`await GameShelfProfiles.open();$('profiles-enabled').click();await waitForUI(()=>$('profile-wizard-dialog').open,'first Guardian walkthrough');result.wizard=$('profile-wizard-dialog').open&&!$('guardian-second-dialog').open;result.parent=$('profiles-dialog').open;$('wizard-nickname').value='Pat';$('wizard-next').click();result.guardianLocked=[...$('wizard-role-choices').querySelectorAll('input:not([value="administrator"])')].every(n=>n.disabled);$('wizard-next').click();result.requireHidden=$('wizard-require-pin-option').hidden;$('wizard-new-pin').value='7392';$('wizard-confirm-pin').value='7392';$('wizard-create').click();await waitForUI(()=>!$('profile-wizard-dialog').open&&$('guardian-second-dialog').open&&profileState.profiles.some(p=>p.nickname==='Pat'),'first Guardian created and second Guardian offered');result.offerAfter=$('guardian-second-dialog').open;result.noPrompt=!$('pin-dialog').open;result.notice=$('notification-text').textContent;result.saved=profileState.profiles.find(p=>p.nickname==='Pat');$('guardian-second-no').click();await waitForUI(()=>$('setup-profile-dialog').open,'regular profile offer');$('setup-profile-no').click();await waitForUI(()=>!$('setup-profile-dialog').open&&!$('profile-wizard-dialog').open,'dismissed profile offer');result.no=!$('guardian-second-dialog').open&&!$('profile-wizard-dialog').open&&$('profiles-dialog').open;result.noUnlock=!requests.some(x=>x.url==='/api/access/unlock');$('profiles-list').querySelector('[aria-label="Edit Pat"]').click();await waitForUI(()=>$('profile-editor-dialog').open,'Edit Pat dialog');result.linked=$('profile-guardian-pin').checked;result.readOnly=[...$('profile-role-choices').querySelectorAll('input')].every(n=>n.disabled);result.reason=$('profile-guardian-slot-note').textContent;result.editorRequireHidden=$('profile-require-pin-option').hidden;result.forceHidden=$('profile-force-pin').closest('label').hidden;result.manageVisible=!$('profile-guardian-manage').hidden;`,{configured:false,withProfiles:true,profilesEnabled:false,setup:true,motion:1.1,live:true});
 assert.equal(r.wizard,true);assert.equal(r.parent,true);assert.equal(r.guardianLocked,true);assert.equal(r.requireHidden,true);assert.equal(r.offerAfter,true);assert.equal(r.noPrompt,true);assert.match(r.notice,/Guardian profile created/);assert.equal(r.saved.usesGuardianPIN,true);assert.equal(r.no,true);assert.equal(r.noUnlock,true);assert.equal(r.linked,true);assert.equal(r.readOnly,true);assert.match(r.reason,/Keeps full administrative access/);assert.equal(r.editorRequireHidden,true);assert.equal(r.forceHidden,true);assert.equal(r.manageVisible,true);
});
test('an administrative profile without a PIN requires a save-time confirmation',()=>{
 const r=fullUI(`await GameShelfProfiles.open();$('profile-add').click();await waitForUI(()=>$('profile-wizard-dialog').open,'Add Profile walkthrough');$('wizard-nickname').value='Open Adult';$('wizard-next').click();$('wizard-role-choices').querySelector('[value="adult"]').click();$('wizard-next').click();$('wizard-require-pin').click();result.noInlineWaiver=!$('profile-admin-waiver');$('wizard-create').click();await waitForUI(()=>$('profile-admin-warning').open,'unprotected admin warning');result.warning=$('profile-admin-warning').open;result.notSaved=profileState.profiles.length===0;$('profile-admin-save').click();await waitForUI(()=>!$('profile-admin-warning').open&&!$('profile-wizard-dialog').open&&profileState.profiles.length===1,'unprotected admin save');result.saved=profileState.profiles[0];result.body=JSON.parse(requests.filter(x=>x.url==='/api/profiles'&&x.method==='POST').at(-1).body);`,{configured:false,withProfiles:true,live:true});
 assert.equal(r.noInlineWaiver,true);assert.equal(r.warning,true);assert.equal(r.notSaved,true);assert.deepEqual(r.saved.roles,['adult']);assert.equal(r.saved.pinRequired,false);assert.equal(r.saved.unprotectedAdmin,true);assert.equal(r.body.acknowledgeAdmin,true);
});
test('role editor keeps Wipe fixed to Guardian-only and profile editor requires one role',()=>{
 const r=fullUI(`profileState.profiles=[{id:'m1',nickname:'Multi',roles:['child'],pinRequired:true,hasSavedPIN:true,allLibraries:true,allGames:true}];await GameShelfProfiles.open();$('profiles-list').querySelector('[aria-label="Edit Multi"]').click();await waitForUI(()=>$('profile-editor-dialog').open,'Edit Multi dialog');result.guardianAbsent=!$('profile-role-choices').querySelector('[value="administrator"]');result.helpIcons=$('profile-role-choices').querySelectorAll('.gs-help-mark').length;$('profile-role-choices').querySelector('[value="adult"]').click();result.multi=[...$('profile-role-choices').querySelectorAll('input:checked')].map(n=>n.value);$('profile-editor-save').click();await waitForUI(()=>!$('profile-editor-dialog').open,'single-role profile save');result.saved=profileState.profiles[0];$('role-add').click();await waitForUI(()=>$('role-editor-dialog').open,'Add Role dialog');const wipe=$('role-rules').querySelector('[data-action="wipe"] select');result.fixed=wipe.disabled&&wipe.value==='guardian';result.guardian=[...wipe.options].some(o=>o.value==='guardian'&&o.dataset.tooltip);`,{configured:false,withProfiles:true,live:true});
 assert.equal(r.guardianAbsent,true);assert.equal(r.helpIcons,0);assert.deepEqual(r.multi,['adult']);assert.deepEqual(r.saved.roles,['adult']);assert.equal('allowMultipleRoles' in r.saved,false);assert.equal('groups' in r.saved,false);assert.equal('inheritLibraries' in r.saved,false);assert.equal(r.fixed,true);assert.equal(r.guardian,true);
});
test('completed setup stays hidden while skipped or unfinished setup highlights its row and cog',()=>{
 const r=fullUI(`serverSettings={...serverSettings,setupCompleted:true,setupStatus:'complete'};syncSetupResume();result.completed=$('resume-setup-option').hidden&&!document.body.classList.contains('gs-setup-unfinished');serverSettings={...serverSettings,setupCompleted:true,setupStatus:''};syncSetupResume();result.legacyCompleted=$('resume-setup-option').hidden;serverSettings={...serverSettings,setupCompleted:true,setupStatus:'skipped'};syncSetupResume();result.skipped=!$('resume-setup-option').hidden&&document.body.classList.contains('gs-setup-unfinished');serverSettings={...serverSettings,setupCompleted:false,setupStatus:'pending'};syncSetupResume();result.unfinished=!$('resume-setup-option').hidden&&document.body.classList.contains('gs-setup-unfinished');serverSettings={...serverSettings,setupCompleted:false,setupStatus:''};syncSetupResume();result.legacyUnfinished=!$('resume-setup-option').hidden&&document.body.classList.contains('gs-setup-unfinished');result.label=$('resume-setup-option').textContent;`,{configured:false});
 assert.equal(r.completed,true);assert.equal(r.legacyCompleted,true);assert.equal(r.skipped,true);assert.equal(r.unfinished,true);assert.equal(r.legacyUnfinished,true);assert.match(r.label,/Finish First-time Setup/);
});

test('removing a Guardian profile confirms its replacement role and demotes it without leaving an orphaned PIN',()=>{
 const r=fullUI(`accessState.guardians=[{id:'guardian-1',name:'Pat'},{id:'guardian-2',name:'Sam'}];profileState.guardians=accessState.guardians;profileState.profiles=[{id:'guardian-profile',nickname:'Pat',roles:['administrator'],usesGuardianPIN:true,guardianID:'guardian-1',pinRequired:true,hasSavedPIN:true,avatar:'builtin:ember-knight'},{id:'g2',nickname:'Sam',roles:['administrator'],usesGuardianPIN:true,guardianID:'guardian-2',pinRequired:true,hasSavedPIN:true}];await GameShelfProfiles.open();$('profiles-list').querySelector('[aria-label="Remove Pat"]').click();await waitForUI(()=>$('guardian-unlink-dialog').open,'Guardian unlink dialog');result.confirm=$('guardian-unlink-dialog').open;result.defaultRole=$('guardian-replacement-role').value;result.disabled=$('guardian-unlink-confirm').disabled;$('guardian-unlink-ack').click();$('guardian-unlink-confirm').click();await waitForUI(()=>!$('guardian-unlink-dialog').open&&accessState.guardians.length===1,'Guardian removal');result.profile=profileState.profiles.find(p=>p.id==='guardian-profile');result.deletedCred=requests.some(x=>x.url.startsWith('/api/access?guardianID=guardian-1')&&x.method==='DELETE');result.remainingGuardians=accessState.guardians.map(g=>g.id);`,{configured:false,withProfiles:true,live:true});
 assert.equal(r.confirm,true);assert.equal(r.defaultRole,'adult');assert.equal(r.disabled,true);assert.equal(r.profile.usesGuardianPIN,false);assert.deepEqual(r.profile.roles,['adult']);assert.match(r.profile.avatar,/moonlit-knight/);assert.equal(r.deletedCred,true);assert.deepEqual(r.remainingGuardians,['guardian-2']);
});

test('last Guardian removal explains deactivation and offers a replacement before deletion',()=>{
 const r=fullUI(`accessState.guardians=[{id:'guardian-1',name:'Pat'}];profileState.guardians=accessState.guardians;await GameShelfProfiles.open();await GameShelfProfiles.removeGuardian('guardian-1');await waitForUI(()=>$('guardian-unlink-dialog').open,'last Guardian unlink dialog');result.warning=$('guardian-unlink-description').textContent;result.newPIN=!$('guardian-create-replacement').hidden;result.role=$('guardian-replacement-role').value;result.disabled=$('guardian-unlink-confirm').disabled;$('guardian-unlink-cancel').click();await waitForUI(()=>!$('guardian-unlink-dialog').open,'cancelled Guardian removal');result.noDelete=!requests.some(x=>x.url.startsWith('/api/access?guardianID=')&&x.method==='DELETE');`,{configured:false,withProfiles:true,live:true});
 assert.match(r.warning,/last Guardian PIN/);assert.match(r.warning,/turns off Family Profiles/);assert.equal(r.newPIN,true);assert.equal(r.role,'adult');assert.equal(r.disabled,true);assert.equal(r.noDelete,true);
});

test('resetting a built-in role confirms before replacing permissions and returns to the editor',()=>{
 const r=fullUI(`profileState.roleDefaults=JSON.parse(JSON.stringify(profileState.roles));profileState.roles.adult.name='Edited Adult';await GameShelfProfiles.open();$('roles-list').querySelector('[data-role="adult"]').closest('article').querySelector('button').click();await waitForUI(()=>$('role-editor-dialog').open,'Edit Adult role dialog');result.visible=!$('role-reset').hidden;$('role-reset').click();await waitForUI(()=>$('profile-remove-dialog').open,'role reset confirmation');result.prompt=$('profile-remove-dialog').open;result.notChanged=profileState.roles.adult.name;result.red=$('role-reset').classList.contains('gs-danger-action');$('profile-remove-confirm').click();await waitForUI(()=>!$('profile-remove-dialog').open&&$('role-name').value==='Adult','role reset completion');result.name=$('role-name').value;result.notice=$('notification-text').textContent;`,{configured:false,withProfiles:true,live:true});
 assert.equal(r.visible,true);assert.equal(r.prompt,true);assert.equal(r.notChanged,'Edited Adult');assert.equal(r.red,true);assert.equal(r.name,'Adult');assert.match(r.notice,/Role reset/);
});

// A native close event can arrive after the same dialog opens for another action.
test('a delayed close from the previous PIN prompt cannot cancel the next approval',()=>{
 const r=fullUI(`const first=GameShelfAccess.promptPIN('Jamie',async()=>{});let outcome='pending';first.then(()=>GameShelfAccess.ask(['admin'])).then(value=>outcome=value);$('pin-entry').value='2468';$('pin-form').requestSubmit();await waitForUI(()=>$('pin-dialog').open&&$('pin-action-label').textContent==='Family Controls','next approval prompt');await pause(40);result.open=$('pin-dialog').open;result.pending=outcome;$('pin-entry').value='7392';$('pin-form').requestSubmit();await waitForUI(()=>outcome!=='pending','second PIN approval');result.approved=outcome;`,{configured:true,live:true});
 assert.equal(r.open,true);assert.equal(r.pending,'pending');assert.equal(r.approved,true);
});


test('setup centers its form and joined dropdowns keep their master outline across themes',()=>{
 const r=fullUI(`$('setup-next').click();await pause(250);const themes=[...$('theme-select').options].map(o=>o.value).filter(t=>!['system','random'].includes(t));result.themes=[];for(const theme of themes){document.documentElement.dataset.theme=theme;GameShelfSelect.open($('setup-theme'));await pause(25);const select=$('setup-theme'),menu=$('gs-select-menu'),style=getComputedStyle(select);result.themes.push({theme,border:style.borderTopColor,menu:getComputedStyle(menu).borderLeftColor,radius:style.borderBottomLeftRadius,gap:Math.abs(select.getBoundingClientRect().bottom-menu.getBoundingClientRect().top)});GameShelfSelect.close(false,true);}const form=$('setup-page').getBoundingClientRect(),header=document.querySelector('.gs-header').getBoundingClientRect();result.center=Math.abs((form.top+form.bottom)/2-(header.bottom+innerHeight)/2);result.scroll=document.documentElement.scrollHeight>innerHeight+1;result.optional=$('setup-family-profiles').parentElement.textContent;`,{setup:true,withProfiles:true,configured:false,live:true});
 for(const item of r.themes){assert.equal(item.border,item.menu,JSON.stringify(item));assert.equal(item.radius,'0px');assert.ok(item.gap<=2);}
 assert.ok(r.center<6,JSON.stringify(r));assert.equal(r.scroll,false);assert.match(r.optional,/Family Profiles \(Optional\)/);
});

test('backup passphrase tools, two-row requirements, live checks, generated keys, and Show/Hide work inside the input',()=>{
 const r=fullUI(`profileState.hasProfileData=true;$('build-info').click();for(let n=0;n<30&&!$('settings-dialog').open;n++)await pause(20);$('export-library-data').click();await pause(100);const field=$('export-profile-key'),initialInput=field.getBoundingClientRect();result.tools=[...document.querySelector('.gs-passphrase-tools').children].map(n=>({id:n.id,inside:n.getBoundingClientRect().left>=initialInput.left&&n.getBoundingClientRect().right<=initialInput.right}));result.overflow=$('export-dialog').scrollHeight-$('export-dialog').clientHeight;result.items=[...$('backup-key-requirements').children].map(n=>{const b=n.getBoundingClientRect();return {x:b.left,right:b.right,y:b.top};});result.empty=[...$('backup-key-requirements').children].every(n=>!n.classList.contains('is-met'));field.value='alllower7!';field.dispatchEvent(new Event('input'));result.upper=$('backup-key-requirements').querySelector('[data-check="upper"]').classList.contains('is-met');result.weak=profileBackupKey('export-profile-key');$('backup-key-generate').click();result.strong=Object.values(backupPassphraseChecks(field.value)).every(Boolean);result.green=[...$('backup-key-requirements').children].every(n=>n.classList.contains('is-met'));const before=$('backup-key-show').innerHTML;$('backup-key-show').click();result.shown=field.type==='text';result.icon=before!==$('backup-key-show').innerHTML;const input=field.getBoundingClientRect(),show=$('backup-key-show').getBoundingClientRect();result.inside=show.left>=input.left&&show.right<=input.right;result.label=$('export-profile-key-field').querySelector('label').textContent;result.categories=[...$('export-options').querySelectorAll('legend')].map(n=>({text:n.textContent,capitalization:getComputedStyle(n).textTransform}));`,{withProfiles:true,configured:false,live:true,height:768});
 assert.deepEqual(r.tools.map(n=>n.id),['backup-key-generate','backup-key-copy','backup-key-show']);assert.ok(r.tools.every(n=>n.inside));assert.equal(r.overflow,0);assert.equal(r.items[0].y,r.items[1].y);assert.equal(r.items[0].y,r.items[2].y);assert.equal(r.items[3].y,r.items[4].y);assert.ok(r.items[3].y>r.items[0].y);assert.ok(Math.abs(((r.items[0].x+r.items[2].right)/2)-((r.items[3].x+r.items[4].right)/2))<4);assert.equal(r.empty,true);assert.equal(r.upper,false);assert.equal(r.weak,null);assert.equal(r.strong,true);assert.equal(r.green,true);assert.equal(r.shown,true);assert.equal(r.icon,true);assert.equal(r.inside,true);assert.equal(r.label,'Backup Passphrase');assert.deepEqual(r.categories.map(n=>n.text),['GameShelf data','Cover image archive']);assert.ok(r.categories.every(n=>n.capitalization==='capitalize'));
});

test('first Guardian creation explains the profile flow and offers a second Guardian without another approval',()=>{
 const r=fullUI(`await GameShelfProfiles.open();$('profiles-enabled').click();await waitForUI(()=>$('profile-wizard-dialog').open,'first Guardian walkthrough');result.wizard=$('profile-wizard-dialog').open;result.intro=$('wizard-identity-intro').textContent;$('wizard-nickname').value='Pat';$('wizard-next').click();$('wizard-next').click();$('wizard-new-pin').value='7392';$('wizard-confirm-pin').value='7392';$('wizard-create').click();await waitForUI(()=>$('guardian-second-dialog').open,'second Guardian offer');result.offer=$('guardian-second-dialog').open;result.text=$('guardian-second-dialog').textContent;$('guardian-second-yes').click();await waitForUI(()=>$('profile-wizard-dialog').open,'second Guardian walkthrough');result.second=$('profile-wizard-dialog').open;result.secondTitle=$('profile-wizard-title').textContent;result.noUnlock=!$('pin-dialog').open;`,{setup:true,withProfiles:true,profilesEnabled:false,configured:false,live:true});
 assert.equal(r.wizard,true);assert.match(r.intro,/first Guardian profile/);assert.equal(r.offer,true);assert.match(r.text,/up to two/);assert.equal(r.second,true);assert.equal(r.secondTitle,'Add Second Guardian');assert.equal(r.noUnlock,true);
});

test('opening and closing Add Profile does not redraw an unchanged theme and Edit Profile Game Access has a divider',()=>{
 const r=fullUI(`themePreference='retro';await GameShelfTheme.preview('retro');profileState.profiles=[{id:'p1',nickname:'Jamie',roles:['child'],pinRequired:false,allLibraries:true,allGames:true}];await GameShelfProfiles.open();$('profile-add').click();await waitForUI(()=>$('profile-wizard-dialog').open,'Add Profile walkthrough');await pause(30);result.inherited=$('wizard-theme').value;result.openFlash=document.getAnimations().some(n=>n.id==='gs-theme-redraw');result.tooltip=$('profile-add').dataset.tooltip||'';$('wizard-cancel').click();await waitForUI(()=>!$('profile-wizard-dialog').open,'closed Add Profile walkthrough');result.closeFlash=document.getAnimations().some(n=>n.id==='gs-theme-redraw');$('profiles-list').querySelector('[aria-label="Edit Jamie"]').click();await waitForUI(()=>$('profile-editor-dialog').open,'Edit Jamie dialog');const toolbar=document.querySelector('.gs-profile-game-toolbar'),search=$('profile-game-search').getBoundingClientRect(),box=toolbar.getBoundingClientRect();result.divider=getComputedStyle(toolbar).borderBottomWidth;result.center=Math.abs((search.top+search.bottom)/2-(box.top+box.bottom)/2);`,{withProfiles:true,configured:false,motion:1.1,live:true});
 assert.equal(r.inherited,'retro');assert.equal(r.openFlash,false);assert.equal(r.closeFlash,false);assert.equal(r.tooltip,'');assert.equal(r.divider,'1px');assert.ok(r.center<2,JSON.stringify(r));
});

test('expansion carets animate in both directions instead of snapping',()=>{
 const r=fullUI(`const details=document.querySelector('.gs-setup-help'),summary=details.querySelector('summary');const read=()=>getComputedStyle(summary,'::before').transform;const sample=()=>{read();const motion=summary.getAnimations({subtree:true}).find(a=>a.transitionProperty==='transform');if(!motion)return {animated:false,half:read(),end:read()};motion.pause();motion.currentTime=motion.effect.getTiming().duration/2;const half=read();motion.finish();return {animated:true,half,end:read()};};result.closed=read();summary.click();result.opening=sample();summary.click();result.closing=sample();for(const motion of details.getAnimations({subtree:true}))if(motion.id==='gs-details-resize')motion.finish();await Promise.resolve();details.open=true;result.externalOpen=sample().end;details.open=false;result.externalClosed=sample().end;`,{setup:true,configured:false,motion:1.1,live:true});
 assert.equal(r.opening.animated,true);assert.equal(r.closing.animated,true);assert.notEqual(r.opening.half,r.closed);assert.notEqual(r.opening.half,r.opening.end);assert.notEqual(r.closing.half,r.opening.end);assert.equal(r.closing.end,r.closed);assert.equal(r.externalOpen,r.opening.end);assert.equal(r.externalClosed,r.closed);
});

test('profile saves explain each missing dependency, keep single-role non-empty, focus invalid fields, and offer PIN creation only for unprotected administration',()=>{
 const r=fullUI(`profileState.profiles=[{id:'s1',nickname:'Sam',roles:['child'],pinRequired:true,hasSavedPIN:true,allLibraries:true,allGames:true}];await GameShelfProfiles.open();$('profiles-list').querySelector('[aria-label="Edit Sam"]').click();await waitForUI(()=>$('profile-editor-dialog').open,'Edit Sam dialog');$('profile-nickname').value='';$('profile-editor-save').click();result.name=$('notification-text').textContent;result.focusName=document.activeElement.id;$('profile-role-choices').querySelector('[value="child"]').click();result.singleRoleKept=$('profile-role-choices').querySelector('[value="child"]').checked;$('profile-role-choices').querySelector('[value="child"]').checked=false;$('profile-editor-save').click();result.both=$('notification-text').textContent;result.focusBoth=document.activeElement.id;$('profile-nickname').value='Sam';$('profile-editor-save').click();result.roles=$('notification-text').textContent;result.focusRole=document.activeElement.closest('#profile-role-choices')!==null;$('profile-role-choices').querySelector('[value="adult"]').click();$('profile-require-pin').click();$('profile-editor-save').click();await waitForUI(()=>$('profile-admin-warning').open,'unprotected admin warning');result.warning=$('profile-admin-warning').open;result.posted=requests.some(x=>x.method==='POST'&&x.url==='/api/profiles');$('profile-admin-create-pin').click();await waitForUI(()=>!$('profile-admin-warning').open&&$('profile-require-pin').checked,'create PIN from warning');result.pin=$('profile-require-pin').checked&&!$('profile-admin-warning').open;$('profile-new-pin').value='2468';$('profile-confirm-pin').value='2468';$('profile-editor-save').click();await waitForUI(()=>!$('profile-editor-dialog').open,'saved Sam profile');result.saved=profileState.profiles[0];result.warningAfter=$('profile-admin-warning').open;`,{withProfiles:true,configured:false,live:true});
 assert.equal(r.name,'Choose a nickname.');assert.equal(r.focusName,'profile-nickname');assert.equal(r.singleRoleKept,true);assert.match(r.both,/nickname and at least one role/);assert.equal(r.focusBoth,'profile-nickname');assert.equal(r.roles,'Choose at least one role.');assert.equal(r.focusRole,true);assert.equal(r.warning,true);assert.equal(r.posted,false);assert.equal(r.pin,true);assert.equal(r.saved.pinRequired,true);assert.equal(r.warningAfter,false);
});

test('shared checkbox help stays scoped to setting text without decorative question marks and keeps consistent option row geometry',()=>{
 const r=fullUI(`profileState.profiles=[{id:'p1',nickname:'Jamie',roles:['child'],pinRequired:true,hasSavedPIN:true,allLibraries:true,allGames:true}];await GameShelfProfiles.open();const input=$('profiles-enabled').getBoundingClientRect(),text=$('profiles-enabled').nextElementSibling.getBoundingClientRect();result.enable=Math.abs(input.top+input.height/2-text.top-text.height/2);GameShelfAccess.openPIN();await waitForUI(()=>$('family-pin-dialog').open,'PIN Settings dialog');result.intro=$('family-pin-intro').textContent;const remLabel=$('family-remember-enabled').closest('label'),remText=remLabel.querySelector('span');result.pointer=getComputedStyle(remLabel).cursor;const remRow={center:Math.abs(remLabel.querySelector('input').getBoundingClientRect().top+remLabel.querySelector('input').getBoundingClientRect().height/2-remText.getBoundingClientRect().top-remText.getBoundingClientRect().height/2),marks:remLabel.querySelectorAll('.gs-help-mark').length,labelTooltip:!!remLabel.dataset.tooltip,inputTooltip:!!$('family-remember-enabled').dataset.tooltip,textTooltip:remText.dataset.tooltip||'',describedBy:($('family-remember-enabled').getAttribute('aria-describedby')||'').split(/\\s+/).filter(Boolean).map(id=>$(id)?.textContent||'').join(' '),textCursor:getComputedStyle(remText).cursor};result.remRow=remRow;$('family-pin-cancel').click();await waitForUI(()=>!$('family-pin-dialog').open,'closed PIN Settings dialog');$('profiles-list').querySelector('[aria-label="Edit Jamie"]').click();await waitForUI(()=>$('profile-editor-dialog').open,'Edit Jamie dialog');const hiddenOpt=$('profile-hidden').closest('label');hiddenOpt.style.width='100%';const rect=hiddenOpt.getBoundingClientRect();hiddenOpt.dispatchEvent(new MouseEvent('click',{bubbles:true,cancelable:true,detail:1,clientX:rect.right-2,clientY:rect.top+rect.height/2}));result.blank=$('profile-hidden').checked;hiddenOpt.querySelector('span').click();result.textToggle=$('profile-hidden').checked;result.spacing=[...$('profile-options').querySelectorAll(':scope>.gs-profile-choice:not([hidden])')].map(row=>({margin:getComputedStyle(row).margin,padding:getComputedStyle(row).padding}));$('profile-require-pin').click();await waitForUI(()=>$('profile-pin-fields').inert,'PIN fields collapsed');result.rowTops=[...$('profile-options').querySelectorAll(':scope>.gs-profile-choice:not([hidden])')].map(row=>row.getBoundingClientRect().top);result.helpMarks=$('profile-options').querySelectorAll('.gs-help-mark').length;result.hiddenDescribedBy=($('profile-hidden').getAttribute('aria-describedby')||'').split(/\\s+/).filter(Boolean).map(id=>$(id)?.textContent||'').join(' ');`,{withProfiles:true,configured:false,live:true});
 assert.ok(r.enable<1,JSON.stringify(r));assert.match(r.intro,/Family Profiles requires at least one Guardian/);assert.equal(r.pointer,'pointer');assert.equal(r.blank,false);assert.equal(r.textToggle,true);assert.ok(r.remRow.center<1&&r.remRow.marks===0&&r.remRow.labelTooltip===false&&r.remRow.inputTooltip===false&&r.remRow.textCursor==='help',JSON.stringify(r.remRow));assert.match(r.remRow.textTooltip,/remember a PIN approval/i);assert.match(r.remRow.describedBy,/remember a PIN approval/i);assert.equal(new Set(r.spacing.map(v=>JSON.stringify(v))).size,1);assert.equal(r.helpMarks,0);assert.match(r.hiddenDescribedBy,/Hide this profile/i);const gaps=r.rowTops.slice(1).map((top,i)=>top-r.rowTops[i]);assert.ok(Math.max(...gaps)-Math.min(...gaps)<2,JSON.stringify(r));
});

test('nickname dice use theme-specific character pools without repeating the current selection',()=>{
 const r=fullUI(`
  await GameShelfProfiles.open();$('profile-add').click();
  await waitForUI(()=>$('profile-wizard-dialog').open,'Add Profile walkthrough');
  result.names={};result.previews=[];
  for(const theme of ['classic','light','dark','retro','neon','cartridge','cosmos','ion','rose','midnight','lattice','rain','storm','autumn','spring','summer','winter']){
   $('wizard-theme').value=theme;$('wizard-theme').dispatchEvent(new Event('change'));
   result.previews.push(document.body.dataset.theme);
   result.names[theme]=[];
   for(let n=0;n<18;n++){$('wizard-random-name').click();result.names[theme].push($('wizard-nickname').value);}
  }
  result.hint=$('wizard-random-name').dataset.tooltip;
  $('wizard-cancel').click();
  await waitForUI(()=>!$('profile-wizard-dialog').open,'dismissed Add Profile walkthrough');
  result.restored=document.body.dataset.theme;
  result.cleared=!document.querySelector('.gs-season-canvas');
 `,{withProfiles:true,configured:false,live:true});
 assert.deepEqual(r.previews,Object.keys(r.names));
 assert.equal(r.restored,'classic');assert.ok(r.cleared);
 assert.match(r.hint,/Choose a random nickname/);for(const names of Object.values(r.names)){assert.ok(names.every((name,i)=>name&&name.length<=60&&(!i||name!==names[i-1])));assert.ok(new Set(names).size>4);}
 const source=fs.readFileSync(path.join(__dirname,'../web/profiles.js'),'utf8');
 const choices=Function(source.slice(source.indexOf('const nicknamePools='),source.indexOf('function pickRandomNickname'))+'return nicknameChoices;')();
 const characters=new Set(choices('unknown'));
 assert.ok(characters.size>350);
 const handles=new Set();
 for(const [theme,rolls] of Object.entries(r.names)){
  const names=new Set(choices(theme));
  assert.ok(rolls.every(name=>names.has(name)),theme);
  assert.ok([...names].filter(name=>!characters.has(name)).length>=144,theme);
  for(const name of names)if(!characters.has(name))handles.add(name);
 }
 assert.ok(handles.size>2300);
 for(const [theme,name] of Object.entries({spring:'Clover Rabbit',summer:'Sunset Surfer',autumn:'Maple Fox',winter:'Frost Penguin'})){
  assert.deepEqual(Object.keys(r.names).filter(id=>choices(id).includes(name)),[theme]);
 }
});

test('profile library selection filters game choices, keeps individual exceptions, and keeps Guardian access fixed',()=>{
 const r=fullUI(`profileState.libraries.push({id:'secret',name:'Private Games',location:'/private'});profileState.profiles=[{id:'p',nickname:'Jamie',roles:['child'],pinRequired:true,allLibraries:false,libraries:['library'],allGames:false,games:['game']},{id:'g',nickname:'Pat',roles:['administrator'],usesGuardianPIN:true,guardianID:'guardian-1',pinRequired:true,allLibraries:true,allGames:true}];await GameShelfProfiles.open();$('profiles-list').querySelector('[aria-label="Edit Jamie"]').click();await waitForUI(()=>$('profile-editor-dialog').open,'Edit Jamie dialog');result.noInherit=!$('profile-inherit-libraries');result.game=$('profile-game-choices').querySelector('input').checked;const lib=$('profile-library-choices').querySelector('input[value="library"]');lib.checked=false;lib.dispatchEvent(new Event('change',{bubbles:true}));result.noGames=!$('profile-game-choices').querySelector('input');lib.checked=true;lib.dispatchEvent(new Event('change',{bubbles:true}));
  // The native close event finishes invalidating the previous editor after open becomes false.
  let closed=false;
  $('profile-editor-dialog').addEventListener('close',()=>{closed=true;},{once:true});
  $('profile-editor-save').click();
  await waitForUI(()=>closed&&!$('profile-editor-dialog').open,'saved Jamie profile');
  result.saved=profileState.profiles.find(p=>p.id==='p');$('profiles-list').querySelector('[aria-label="Edit Pat"]').click();await waitForUI(()=>$('profile-editor-dialog').open,'Edit Pat dialog');result.guardianAllLibsDisabled=$('profile-all-libraries').disabled&&$('profile-all-libraries').checked;result.guardianAllGamesDisabled=$('profile-all-games').disabled&&$('profile-all-games').checked;`,{withProfiles:true,configured:false,live:true});
 assert.equal(r.noInherit,true);assert.equal(r.game,true);assert.equal(r.noGames,true);assert.equal(r.saved.allLibraries,false);assert.deepEqual(r.saved.libraries,['library']);assert.deepEqual(r.saved.games,['game']);assert.equal(r.guardianAllLibsDisabled,true);assert.equal(r.guardianAllGamesDisabled,true);
});

test('unified Profile Manager completes standalone Guardian PINs without replacing PIN and demotes Guardians to custom roles',()=>{
 const r=fullUI(`accessState.guardians=[{id:'guardian-1',name:'Pat'},{id:'guardian-2',name:'Sam'}];profileState.guardians=accessState.guardians;profileState.roles.club={id:'club',name:'Evening Club',template:'child',rules:{}};profileState.profiles=[{id:'linked',nickname:'Pat',roles:['administrator'],usesGuardianPIN:true,guardianID:'guardian-1',pinRequired:true,avatar:'builtin:ember-knight'}];await GameShelfProfiles.open();const badge=$('profiles-list').querySelector('.gs-role-badge');result.shield=badge.firstElementChild.classList.contains('gs-guardian-mark');result.noSeparateGuardians=!$('profiles-pin')&&!$('guardians-dialog');result.unlinkedVisible=!$('unlinked-guardians').hidden&&$('unlinked-guardians-list').textContent.includes('Sam');$('unlinked-guardians-list').querySelector('[aria-label="Complete Profile for Sam"]').click();await waitForUI(()=>$('guardian-link-dialog').open,'Complete Profile dialog');$('guardian-link-confirm').click();await waitForUI(()=>$('profile-wizard-dialog').open,'Guardian completion walkthrough');result.wizardOpen=$('profile-wizard-dialog').open;result.prefilled=$('wizard-nickname').value;$('wizard-next').click();$('wizard-next').click();result.noForcedPIN=$('wizard-pin-fields').hidden&&$('wizard-pin-intro').textContent.includes('unchanged');$('wizard-cancel').click();await waitForUI(()=>!$('profile-wizard-dialog').open,'cancelled Guardian walkthrough');$('profiles-list').querySelector('[aria-label="Remove Pat"]').click();await waitForUI(()=>$('guardian-unlink-dialog').open,'Remove Pat dialog');$('guardian-replacement-role').value='club';$('guardian-replacement-role').dispatchEvent(new Event('change'));result.ack=$('guardian-unlink-ack-text').textContent;$('guardian-unlink-ack').click();$('guardian-unlink-confirm').click();await waitForUI(()=>!$('guardian-unlink-dialog').open&&!profileState.profiles.find(p=>p.id==='linked')?.usesGuardianPIN,'Pat demoted to custom role');result.profile=profileState.profiles.find(p=>p.id==='linked');`,{withProfiles:true,configured:false,live:true});
 assert.equal(r.shield,true);assert.equal(r.noSeparateGuardians,true);assert.equal(r.unlinkedVisible,true);assert.equal(r.wizardOpen,true);assert.equal(r.prefilled,'Sam');assert.equal(r.noForcedPIN,true);assert.match(r.ack,/Evening Club/);assert.deepEqual(r.profile.roles,['club']);assert.equal(r.profile.usesGuardianPIN,false);
});

test('dropdown closing clears the highlight at completion, including rapid reopening on another select',()=>{
 const r=fullUI(`$('setup-next').click();await pause(260);const a=$('setup-theme'),b=$('setup-refresh-preset');result.b=!!b;GameShelfSelect.open(a);await pause(230);GameShelfSelect.close();const m=$('gs-select-menu'),closing=m.getAnimations().find(a=>a.id==='gs-dropdown');closing.pause();closing.currentTime=closing.effect.getTiming().duration-1;result.during=a.classList.contains('gs-select-open');closing.finish();await pause(25);result.after=!a.classList.contains('gs-select-open')&&a.classList.contains('gs-select-changed');GameShelfSelect.open(a);await pause(40);GameShelfSelect.close();GameShelfSelect.open(b);await pause(40);result.clean=!a.classList.contains('gs-select-open')&&!a.classList.contains('gs-select-closing');result.second=b.classList.contains('gs-select-open');GameShelfSelect.close(false,true);`,{setup:true,configured:false,motion:1.1,live:true});
 assert.equal(r.b,true);assert.equal(r.during,true);assert.equal(r.after,true);assert.equal(r.clean,true);assert.equal(r.second,true);
});

test('header profile switcher hides the fallback SVG when a photo is shown, recovers on error, and clears stale state on switch',()=>{
 const r=fullUI(`
  const makeUploaded=()=>{const c=document.createElement('canvas');c.width=64;c.height=64;c.getContext('2d').fillRect(0,0,64,64);return c.toDataURL('image/jpeg',.85);};
  const uploaded=makeUploaded();
  const readSwitcher=()=>{const sw=$('profile-switcher'),svg=sw.querySelector('svg'),imgs=sw.querySelectorAll('img'),swRect=sw.getBoundingClientRect();return {imgs:imgs.length,imgSrc:imgs[0]?.src||'',svgDisplay:getComputedStyle(svg).display,svgHiddenAttr:svg.hasAttribute('hidden'),svgWidth:svg.getBoundingClientRect().width,hasPhoto:sw.classList.contains('has-photo'),label:sw.getAttribute('aria-label'),tooltip:sw.dataset.tooltip,w:Math.round(swRect.width),h:Math.round(swRect.height)};};
  profileState.enabled=true;
  profileState.profiles=[
   {id:'built',nickname:'Jamie',roles:['child'],pinRequired:false,avatar:'builtin:pixel-robot'},
   {id:'up',nickname:'Sam',roles:['adult'],pinRequired:false,avatar:uploaded},
   {id:'none',nickname:'Alex',roles:['adult'],pinRequired:false,avatar:''}
  ];
  sessionStorage.setItem('gameshelf:profile-context','built');
  profileState.active=profileState.profiles[0];
  await GameShelfProfiles.initialize(true);
  await waitForUI(()=>$('profile-switcher').querySelectorAll('img').length===1,'built-in switcher photo');
  result.builtin=readSwitcher();
  const bar=['random-game','open-cart','profile-switcher'].map(id=>$(id).getBoundingClientRect()),avatar=$('profile-switcher').querySelector('img').getBoundingClientRect();
  result.fullAvatar=avatar.width===bar[2].width&&avatar.height===bar[2].height&&Math.abs((bar[1].left-bar[0].right)-(bar[2].left-bar[1].right))<1&&$('build-info').hidden;
  const staleImg=$('profile-switcher').querySelector('img');
  sessionStorage.setItem('gameshelf:profile-context','up');
  profileState.active=profileState.profiles[1];
  await GameShelfProfiles.initialize(true);
  await waitForUI(()=>$('profile-switcher').querySelector('img')?.src.startsWith('data:image/jpeg;base64,'),'uploaded switcher photo');
  staleImg.dispatchEvent(new Event('error'));
  result.uploadedAfterStaleError=readSwitcher();
  $('profile-switcher').querySelector('img').dispatchEvent(new Event('error'));
  result.afterActiveError=readSwitcher();
  sessionStorage.setItem('gameshelf:profile-context','none');
  profileState.active=profileState.profiles[2];
  await GameShelfProfiles.initialize(true);
  await waitForUI(()=>$('profile-switcher').querySelectorAll('img').length===0,'no-photo switcher fallback');
  result.noPhoto=readSwitcher();
  await GameShelfTheme.commit('rose');
  profileState.active=null;
  await GameShelfProfiles.initialize(true);
  await waitForUI(()=>$('profile-switcher').dataset.tooltip==='Family profile','signed-out switcher');
  result.signedOut=readSwitcher();
  result.signOutTheme=[document.documentElement.dataset.theme,document.body.dataset.theme,localStorage.getItem('gameshelf:theme')];
  window.forceProfileNeeded=true;
  await GameShelfProfiles.initialize(true);
  await waitForUI(()=>$('profile-picker').open&&!!$('profile-picker-list').querySelector('.gs-profile-tile img'),'profile picker tile photo');
  const tile=$('profile-picker-list').querySelector('.gs-profile-tile');
  tile.querySelector('img').dispatchEvent(new Event('error'));
  result.pickerFallback={imgs:tile.querySelectorAll('img').length,placeholders:tile.querySelectorAll('.gs-profile-placeholder').length};
 `,{withProfiles:true,configured:false,live:true});
 assert.equal(r.fullAvatar,true);assert.equal(r.builtin.imgs,1);assert.match(r.builtin.imgSrc,/pixel-robot\.webp/);assert.equal(r.builtin.svgDisplay,'none');assert.equal(r.builtin.svgHiddenAttr,true);assert.equal(r.builtin.svgWidth,0);assert.equal(r.builtin.hasPhoto,true);assert.equal(r.builtin.label,'Profile · Jamie');assert.equal(r.builtin.tooltip,'Profile · Jamie');assert.ok(r.builtin.w>=40&&r.builtin.h>=40);
 assert.equal(r.uploadedAfterStaleError.imgs,1);assert.ok(r.uploadedAfterStaleError.imgSrc.startsWith('data:image/jpeg;base64,'));assert.equal(r.uploadedAfterStaleError.svgDisplay,'none');assert.equal(r.uploadedAfterStaleError.hasPhoto,true);assert.equal(r.uploadedAfterStaleError.tooltip,'Profile · Sam');
 assert.equal(r.afterActiveError.imgs,0);assert.notEqual(r.afterActiveError.svgDisplay,'none');assert.equal(r.afterActiveError.svgHiddenAttr,false);assert.ok(r.afterActiveError.svgWidth>0);assert.equal(r.afterActiveError.hasPhoto,false);
 assert.equal(r.noPhoto.imgs,0);assert.notEqual(r.noPhoto.svgDisplay,'none');assert.equal(r.noPhoto.svgHiddenAttr,false);assert.equal(r.noPhoto.hasPhoto,false);assert.equal(r.noPhoto.tooltip,'Profile · Alex');
 assert.deepEqual(r.signOutTheme,['classic','classic','rose']);assert.equal(r.signedOut.imgs,0);assert.notEqual(r.signedOut.svgDisplay,'none');assert.equal(r.signedOut.label,'Family profile');assert.equal(r.signedOut.tooltip,'Family profile');
 assert.deepEqual(r.pickerFallback,{imgs:0,placeholders:1});
});

test('all profile photo surfaces share consistent G2 squircle corners across palettes and viewports',()=>{
 const css=fs.readFileSync(path.join(__dirname,'../web/styles.css'),'utf8');
 assert.match(css,/--profile-photo-radius:\s*12%/);
 assert.match(css,/@supports\s*\(corner-shape:\s*squircle\)\s*\{[\s\S]*--profile-photo-radius:\s*20%/);
 const r=fullUI(`
  const c=document.createElement('canvas');c.width=128;c.height=128;c.getContext('2d').fillRect(0,0,128,128);
  const uploaded=c.toDataURL('image/jpeg',.88);
  profileState.enabled=true;
  profileState.guardians=[{id:'guardian-1',name:'Pat'}];
  accessState.guardians=profileState.guardians;
  profileState.profiles=[
   {id:'pat',nickname:'Pat',roles:['administrator'],usesGuardianPIN:true,guardianID:'guardian-1',pinRequired:true,avatar:'builtin:ember-knight'},
   {id:'jamie',nickname:'Jamie',roles:['child'],pinRequired:false,avatar:'builtin:pixel-robot'},
   {id:'sam',nickname:'Sam',roles:['adult'],pinRequired:false,avatar:uploaded},
   {id:'alex',nickname:'Alex',roles:['child'],pinRequired:false,avatar:''}
  ];
  sessionStorage.setItem('gameshelf:profile-context','jamie');
  profileState.active=profileState.profiles[1];
  await GameShelfProfiles.initialize(true);
  await waitForUI(()=>!!$('profile-switcher').querySelector('img'),'header switcher photo');
  const shape=el=>{const s=getComputedStyle(el);return {radius:s.borderRadius,corner:s.cornerShape,fit:el.tagName==='IMG'?s.objectFit:'n/a'};};
  result.supportsSquircle=CSS.supports('corner-shape','squircle');
  const themes=[...$('theme-select').options].map(o=>o.value).filter(t=>!['system','random'].includes(t));
  result.paletteChecks=[];
  for(const theme of themes){
   document.documentElement.dataset.theme=theme;
   result.paletteChecks.push({theme,...shape($('profile-switcher').querySelector('img'))});
  }
  document.documentElement.dataset.theme='classic';
  result.surfaces={header:shape($('profile-switcher').querySelector('img'))};
  // Open header profile dropdown first, verify G2 menu avatar, then open Personal Preferences.
  $('profile-switcher').click();
  await waitForUI(()=>!$('profile-menu').classList.contains('hidden')&&!!$('profile-menu-avatar').querySelector('img'),'header profile dropdown');
  result.surfaces.menuAvatar=shape($('profile-menu-avatar'));
  result.surfaces.menuAvatarImg=shape($('profile-menu-avatar').querySelector('img'));
  $('profile-menu-preferences').click();
  await waitForUI(()=>$('profile-self-dialog').open&&!$('profile-self-identity').hidden,'Personal Preferences dialog');
  result.identityFailures=[];
  function checkIdentity(photo,name,select){
   const button=$(photo),badge=button.querySelector('.gs-profile-photo-badge');
   for(const theme of themes){
    document.documentElement.dataset.theme=theme;
    const image=button.getBoundingClientRect(),label=$(name).closest('label').getBoundingClientRect(),field=$(select).getBoundingClientRect();
    if(Math.abs(image.top-label.top)>1||Math.abs(image.bottom-field.bottom)>1||button.parentElement.querySelectorAll('button[aria-label*="photo"]').length!==1||getComputedStyle(badge).borderTopWidth!=='0px'||getComputedStyle(badge).pointerEvents!=='none')result.identityFailures.push({theme,photo,image,label,field});
   }
   document.documentElement.dataset.theme='classic';
  }
  checkIdentity('profile-self-photo','profile-self-name','profile-self-theme');
  const selfPhotoRect=$('profile-self-photo').getBoundingClientRect();
  const selfImgRect=$('profile-self-image').getBoundingClientRect();
  result.selfVisible=$('profile-self-dialog').open&&!$('profile-self-identity').hidden&&selfPhotoRect.width>=80&&selfPhotoRect.height>=80&&selfImgRect.width>=80&&selfImgRect.height>=80;
  result.surfaces.selfPhoto=shape($('profile-self-photo'));
  result.surfaces.selfImg=shape($('profile-self-image'));
  result.selfLabel=$('profile-self-photo').getAttribute('aria-label');
  // Transition to Whose shelf? via the header menu.
  $('profile-self-cancel').click();
  await waitForUI(()=>!$('profile-self-dialog').open,'closed preferences');
  $('profile-switcher').click();
  await waitForUI(()=>!$('profile-menu').classList.contains('hidden'),'profile menu');
  $('profile-menu-switch').click();
  await waitForUI(()=>$('profile-picker').open&&!!$('profile-picker-list').querySelector('.gs-profile-tile'),'profile picker from preferences');
  const pickerTile=$('profile-picker-list').querySelector('.gs-profile-tile');
  const pickerPlaceholder=$('profile-picker-list').querySelector('.gs-profile-placeholder');
  result.surfaces.pickerTile=shape(pickerTile);
  result.surfaces.pickerImg=shape(pickerTile.querySelector('img'));
  result.surfaces.pickerPlaceholder=shape(pickerPlaceholder);
  $('profile-picker').close();
  await GameShelfProfiles.open();
  await waitForUI(()=>$('profiles-dialog').open&&!!$('profiles-list').querySelector('.gs-profile-entry'),'Profile Manager');
  const addTile=$('profile-add');
  const mgrCard=$('profiles-list').querySelector('.gs-profile-entry');
  const mgrPlaceholder=$('profiles-list').querySelector('.gs-profile-placeholder');
  const mgrRect=mgrCard.getBoundingClientRect();
  result.surfaces.addProfileBox=shape(addTile);
  result.surfaces.managerCard=shape(mgrCard);
  result.surfaces.managerMedia=shape(mgrCard.querySelector('.gs-profile-media'));
  result.surfaces.managerImg=shape(mgrCard.querySelector('img'));
  result.surfaces.managerPlaceholder=shape(mgrPlaceholder);
  result.managerActionsInside=[...mgrCard.querySelectorAll('.gs-profile-row-actions button')].every(b=>{const br=b.getBoundingClientRect();return br.width>=36&&br.height>=36&&br.left>=mgrRect.left-1&&br.right<=mgrRect.right+1&&br.top>=mgrRect.top-1&&br.bottom<=mgrRect.bottom+1;});
  addTile.click();
  await waitForUI(()=>$('profile-wizard-dialog').open,'Add Profile walkthrough');
  checkIdentity('wizard-photo','wizard-nickname','wizard-theme');
  result.surfaces.wizardPhoto=shape($('wizard-photo'));
  $('wizard-photo').click();
  await waitForUI(()=>$('avatar-dialog').open&&!!$('avatar-options').firstElementChild,'avatar picker');
  const preview=document.querySelector('.gs-avatar-preview'),opt=$('avatar-options').firstElementChild;
  result.surfaces.avatarPreview=shape(preview);
  result.surfaces.avatarCanvas=shape($('avatar-canvas'));
  result.surfaces.avatarOption=shape(opt);
  result.surfaces.avatarOptionImg=shape(opt.querySelector('img'));
  const blob=await new Promise(resolve=>c.toBlob(resolve,'image/png')),dt=new DataTransfer();
  dt.items.add(new File([blob],'unsaved.png',{type:'image/png'}));
  $('avatar-file').files=dt.files;$('avatar-file').dispatchEvent(new Event('change'));
  await waitForUI(()=>!$('avatar-canvas').hidden&&!$('avatar-select').disabled,'uploaded avatar preview');
  $('avatar-select').click();
  await waitForUI(()=>!$('avatar-dialog').open&&$('wizard-photo-image').src.startsWith('data:image/jpeg;base64,'),'unsaved avatar applied');
  result.surfaces.wizardUnsaved=shape($('wizard-photo'));
  result.surfaces.wizardUnsavedImg=shape($('wizard-photo-image'));
  result.unsavedDataURL=$('wizard-photo-image').src.startsWith('data:image/jpeg;base64,');
  $('wizard-nickname').value='Preview';$('wizard-next').click();
  await waitForUI(()=>!$('wizard-step-1').hidden,'wizard role step');
  $('wizard-next').click();
  await waitForUI(()=>!!$('wizard-summary-avatar').querySelector('img'),'wizard summary avatar');
  result.surfaces.wizardSummary=shape($('wizard-summary-avatar'));
  result.surfaces.wizardSummaryImg=shape($('wizard-summary-avatar').querySelector('img'));
  $('wizard-cancel').click();
  await waitForUI(()=>!$('profile-wizard-dialog').open,'closed walkthrough');
  $('profiles-list').querySelector('[aria-label="Edit Pat"]').click();
  await waitForUI(()=>$('profile-editor-dialog').open,'Edit Pat dialog');
  checkIdentity('profile-photo','profile-nickname','profile-theme');
  const games=$('profile-game-choices'),search=$('profile-game-search');
  result.gameHeight=games.offsetHeight;
  search.value='no matching game';search.dispatchEvent(new Event('input'));
  result.fixedResults=games.offsetHeight===result.gameHeight&&result.gameHeight>0&&games.textContent.includes('No games match');
  result.surfaces.editorPhoto=shape($('profile-photo'));
  result.surfaces.editorImg=shape($('profile-photo-image'));
 `,{withProfiles:true,configured:false,live:true});
 const narrow=fullUI(`
  profileState.enabled=true;
  profileState.guardians=[{id:'guardian-1',name:'Pat'}];
  accessState.guardians=profileState.guardians;
  profileState.profiles=[
   {id:'pat',nickname:'Pat',roles:['administrator'],usesGuardianPIN:true,guardianID:'guardian-1',pinRequired:true,avatar:'builtin:ember-knight'},
   {id:'alex',nickname:'Alex',roles:['child'],pinRequired:false,avatar:''}
  ];
  await GameShelfProfiles.open();
  await waitForUI(()=>$('profiles-dialog').open&&!!$('profiles-list').querySelector('.gs-profile-entry'),'narrow Profile Manager');
  const shape=el=>{const s=getComputedStyle(el);return {radius:s.borderRadius,corner:s.cornerShape,fit:el.tagName==='IMG'?s.objectFit:'n/a'};};
  const mgrCard=$('profiles-list').querySelector('.gs-profile-entry');
  result.surfaces={
   addProfileBox:shape($('profile-add')),
   managerCard:shape(mgrCard),
   managerMedia:shape(mgrCard.querySelector('.gs-profile-media')),
   managerImg:shape(mgrCard.querySelector('img')),
   managerPlaceholder:shape($('profiles-list').querySelector('.gs-profile-placeholder'))
  };
 `,{withProfiles:true,configured:false,width:390,height:844,live:true});
 const expectedRadius=r.supportsSquircle?'20%':'12%';
 const expectedCorner=r.supportsSquircle?'superellipse(2)':'round';
 assert.equal(r.paletteChecks.length,17);
 for(const item of r.paletteChecks){assert.equal(item.radius,expectedRadius,JSON.stringify(item));assert.equal(item.corner,expectedCorner,JSON.stringify(item));assert.equal(item.fit,'cover',JSON.stringify(item));}
 assert.deepEqual(r.identityFailures,[]);assert.equal(r.fixedResults,true);
 assert.equal(r.selfVisible,true);
 for(const [name,s] of Object.entries(r.surfaces)){assert.equal(s.radius,expectedRadius,name+': '+JSON.stringify(s));assert.equal(s.corner,expectedCorner,name+': '+JSON.stringify(s));if(s.fit!=='n/a')assert.equal(s.fit,'cover',name+': '+JSON.stringify(s));}
 for(const [name,s] of Object.entries(narrow.surfaces)){assert.equal(s.radius,expectedRadius,'narrow '+name+': '+JSON.stringify(s));assert.equal(s.corner,expectedCorner,'narrow '+name+': '+JSON.stringify(s));if(s.fit!=='n/a')assert.equal(s.fit,'cover','narrow '+name+': '+JSON.stringify(s));}
 assert.equal(r.selfLabel,'Change profile photo');
 assert.equal(r.managerActionsInside,true);
 assert.equal(r.unsavedDataURL,true);
});

test('active avatar opens profile dropdown with preferences, switch, sign-out, keyboard nav, and Personal Preferences PIN gating',()=>{
 const r=fullUI(`
  profileState.enabled=true;
  profileState.profiles=[
   {id:'jamie',nickname:'Jamie',roles:['child'],pinRequired:true,hasSavedPIN:true,avatar:'builtin:pixel-robot',preferences:{theme:'classic',view:'list'}},
   {id:'open',nickname:'Open Kid',roles:['child'],pinRequired:false,hasSavedPIN:false,avatar:'builtin:star-pilot',preferences:{theme:'classic'}}
  ];
  sessionStorage.setItem('gameshelf:profile-context','jamie');
  localStorage.setItem('gameshelf:active-profile','jamie');
  localStorage.setItem('gameshelf:theme','classic');
  localStorage.setItem('gameshelf:view','list');
  profileState.active=profileState.profiles[0];
  await GameShelfProfiles.initialize(true);
  const openPrefs=async()=>{
   if($('profile-menu').classList.contains('hidden'))$('profile-switcher').click();
   await waitForUI(()=>!$('profile-menu').classList.contains('hidden'),'profile dropdown menu');
   $('profile-menu-preferences').click();
  };
  // Clicking active avatar opens dropdown (not Personal Preferences directly), suppresses tooltip while open, and supports keyboard nav + Escape.
  $('profile-switcher').click();
  await waitForUI(()=>!$('profile-menu').classList.contains('hidden'),'profile dropdown menu');
  result.menuOpen=!$('profile-menu').classList.contains('hidden')&&!$('profile-self-dialog').open&&!$('profile-picker').open;
  result.menuTooltipSuppressed=!$('profile-switcher').dataset.tooltip&&$('profile-switcher').getAttribute('aria-expanded')==='true';
  result.menuItems=[...$('profile-menu').querySelectorAll('[role="menuitem"]')].filter(n=>!n.hidden).map(n=>n.id);
  $('profile-menu-preferences').focus();
  $('profile-menu').dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowDown',bubbles:true}));
  result.arrowMoved=document.activeElement?.id==='profile-menu-settings';
  $('profile-menu').dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true}));
  await waitForUI(()=>$('profile-menu').classList.contains('hidden')&&document.activeElement?.id==='profile-switcher','Escape closes profile menu');
  result.escapeClosed=$('profile-menu').classList.contains('hidden')&&document.activeElement?.id==='profile-switcher'&&$('profile-switcher').dataset.tooltip==='Profile · Jamie';
  $('profile-switcher').click();
  await waitForUI(()=>!$('profile-menu').classList.contains('hidden'),'profile menu for Tab dismissal');
  $('profile-menu-logout').focus();
  $('profile-menu').dispatchEvent(new KeyboardEvent('keydown',{key:'Tab',bubbles:true}));
  result.tabRestoredOrigin=$('profile-menu').classList.contains('hidden')&&document.activeElement?.id==='profile-switcher';
  // Switch Profile directly from dropdown opens Whose shelf? and returns focus on close.
  $('profile-switcher').click();
  await waitForUI(()=>!$('profile-menu').classList.contains('hidden'),'profile dropdown for switch');
  $('profile-menu-switch').click();
  await waitForUI(()=>$('profile-picker').open&&$('profile-menu').classList.contains('hidden'),'profile picker from dropdown');
  result.menuSwitchOpened=$('profile-picker').open&&$('profile-menu').classList.contains('hidden');
  $('profile-picker-close').click();
  await waitForUI(()=>!$('profile-picker').open&&document.activeElement?.id==='profile-switcher','picker closed to switcher');
  // Open Personal Preferences from dropdown.
  await openPrefs();
  const dlg=$('profile-self-dialog');
  await waitForUI(()=>dlg.open,'Personal Preferences dialog');
  result.open=dlg.open&&!$('profile-picker').open;
  result.title=$('profile-self-title').textContent;
  const toggle=$('profile-self-toggle-pin');
  result.collapsed=$('profile-self-pin-section').hidden&&toggle.getAttribute('aria-expanded')==='false';
  toggle.click();
  $('profile-self-pin').value='1234';
  toggle.click();
  result.cleared=$('profile-self-pin').value===''&&$('profile-self-pin-section').hidden;
  toggle.click();
  result.pinVisible=toggle.getAttribute('aria-expanded')==='true'&&document.activeElement===$('profile-self-current-pin')&&!$('profile-self-pin-section').hidden&&!$('profile-self-current-field').hidden;
  result.noAdminControls=dlg.querySelectorAll('#profiles-enabled,#profile-role-choices,#profile-group-choices,#family-rules,[data-role]').length===0&&dlg.querySelectorAll('select').length===1;
  result.initialName=$('profile-self-name').value;
  result.initialTheme=$('profile-self-theme').value;
  // Preview theme, change nickname, fail validation on empty nickname -> preserves dialog open.
  $('profile-self-theme').value='rose';$('profile-self-theme').dispatchEvent(new Event('change'));
  await waitForUI(()=>document.documentElement.dataset.theme==='rose','Rose theme preview');
  result.previewTheme=document.documentElement.dataset.theme;
  $('profile-self-name').value='   ';$('profile-self-save').click();await pause(20);
  result.emptyNameKeptOpen=dlg.open&&$('profile-self-theme').value==='rose';
  // Fail PIN reauth (wrong current PIN) -> server 401 preserves drafts.
  $('profile-self-name').value='Jamie Draft';
  $('profile-self-current-pin').value='0000';$('profile-self-pin').value='1357';$('profile-self-confirm').value='1357';
  $('profile-self-save').click();
  await waitForUI(()=>$('notification-banner').classList.contains('gs-notification-error')&&!$('profile-self-save').disabled,'wrong current PIN rejection');
  result.wrongPINKeepsDraft=dlg.open&&$('profile-self-name').value==='Jamie Draft'&&$('profile-self-theme').value==='rose';
  // Cancel restores theme preview and clears PIN fields.
  $('profile-self-cancel').click();
  await waitForUI(()=>!dlg.open&&document.documentElement.dataset.theme==='classic'&&$('profile-self-current-pin').value==='','cancelled Personal Preferences');
  result.afterCancelClosed=!dlg.open;
  result.restoredTheme=document.documentElement.dataset.theme;
  result.pinsCleared=$('profile-self-current-pin').value===''&&$('profile-self-pin').value===''&&$('profile-self-confirm').value==='';
  // Duplicate save prevention + successful atomic save without PIN prompt.
  await openPrefs();
  await waitForUI(()=>dlg.open,'reopened Personal Preferences');
  let putCalls=0,resolveDelayed=null;
  const baseFetch=window.fetch;
  window.fetch=async(input,opts)=>{
   const u=typeof input==='string'?input:input?.url||'';
   if(u==='/api/profiles/self'&&opts?.method==='PUT'){
    putCalls++;
    await new Promise(resolve=>resolveDelayed=resolve);
   }
   return baseFetch(input,opts);
  };
  $('profile-self-name').value='Jamie Saved';
  $('profile-self-theme').value='cosmos';$('profile-self-theme').dispatchEvent(new Event('change'));
  $('profile-self-save').click();
  $('profile-self-save').click();
  await waitForUI(()=>putCalls===1&&typeof resolveDelayed==='function'&&$('profile-self-save').disabled,'in-flight preferences save');
  result.busyPreventedDup=putCalls===1&&$('profile-self-save').disabled&&$('profile-self-toggle-pin').disabled;
  resolveDelayed();
  await waitForUI(()=>!dlg.open&&$('profile-switcher').dataset.tooltip==='Profile · Jamie Saved','saved Personal Preferences');
  window.fetch=baseFetch;
  result.savedClosed=!dlg.open;
  result.savedTheme=document.documentElement.dataset.theme;
  result.savedStorage=localStorage.getItem('gameshelf:theme');
  result.savedTooltip=$('profile-switcher').dataset.tooltip;
  // Late GET response after cancellation must not reopen cancelled panel.
  let resolveSlowGet=null;
  window.fetch=async(input,opts)=>{
   const u=typeof input==='string'?input:input?.url||'';
   if(u==='/api/profiles/self'&&(!opts||!opts.method||opts.method==='GET')){
    await new Promise(resolve=>resolveSlowGet=resolve);
   }
   return baseFetch(input,opts);
  };
  await openPrefs();
  await waitForUI(()=>typeof resolveSlowGet==='function','in-flight preferences fetch');
  $('profile-self-cancel').click();
  resolveSlowGet();await pause(60);
  window.fetch=baseFetch;
  result.lateResponseIgnored=!dlg.open;
  // Cancel restores the preview before switching from the header menu.
  await openPrefs();
  await waitForUI(()=>dlg.open,'Personal Preferences before switch');
  $('profile-self-theme').value='neon';$('profile-self-theme').dispatchEvent(new Event('change'));
  await waitForUI(()=>document.documentElement.dataset.theme==='neon','Neon theme preview');
  $('profile-self-cancel').click();
  await waitForUI(()=>!$('profile-self-dialog').open,'closed preferences');
  $('profile-switcher').click();
  await waitForUI(()=>!$('profile-menu').classList.contains('hidden'),'profile menu');
  $('profile-menu-switch').click();
  await waitForUI(()=>!dlg.open&&$('profile-picker').open&&document.documentElement.dataset.theme==='cosmos','switched to profile picker');
  result.switchedToPicker=!dlg.open&&$('profile-picker').open&&document.documentElement.dataset.theme==='cosmos';
  $('profile-picker-close').click();
  await waitForUI(()=>!$('profile-picker').open&&document.activeElement?.id==='profile-switcher','closed profile picker and returned focus');
  result.focusReturned=document.activeElement?.id==='profile-switcher';
  // Unprotected profile hides PIN section cleanly.
  sessionStorage.setItem('gameshelf:profile-context','open');
  localStorage.setItem('gameshelf:active-profile','open');
  localStorage.setItem('gameshelf:theme','classic');
  profileState.active=profileState.profiles[1];
  await GameShelfProfiles.initialize(true);
  await openPrefs();
  await waitForUI(()=>dlg.open,'unprotected Personal Preferences');
  result.unprotectedPinHidden=$('profile-self-pin-section').hidden&&$('profile-self-toggle-pin').hidden;
  $('profile-self-cancel').click();
  await waitForUI(()=>!dlg.open,'closed unprotected Personal Preferences');
  // Legacy standalone guardian session hides Personal Preferences in dropdown while keeping Switch Profile & Sign Out.
  sessionStorage.setItem('gameshelf:profile-context','guardian');
  localStorage.setItem('gameshelf:active-profile','guardian');
  profileState.active={id:'guardian',nickname:'Guardian',roles:['administrator']};
  await GameShelfProfiles.initialize(true);
  $('profile-switcher').click();
  await waitForUI(()=>!$('profile-menu').classList.contains('hidden'),'legacy guardian dropdown');
  result.guardianMenuItems=[...$('profile-menu').querySelectorAll('[role="menuitem"]')].filter(n=>!n.hidden).map(n=>n.id);
 `,{withProfiles:true,configured:false,live:true});
 assert.equal(r.menuOpen,true);assert.equal(r.menuTooltipSuppressed,true);assert.deepEqual(r.menuItems,['profile-menu-preferences','profile-menu-settings','profile-menu-switch','profile-menu-logout']);assert.equal(r.arrowMoved,true);assert.equal(r.escapeClosed,true);assert.equal(r.tabRestoredOrigin,true);assert.equal(r.menuSwitchOpened,true);
 assert.equal(r.open,true);assert.equal(r.title,'My Profile');assert.equal(r.collapsed,true);assert.equal(r.cleared,true);assert.equal(r.pinVisible,true);assert.equal(r.noAdminControls,true);assert.equal(r.initialName,'Jamie');assert.equal(r.initialTheme,'classic');
 assert.equal(r.previewTheme,'rose');assert.equal(r.emptyNameKeptOpen,true);assert.equal(r.wrongPINKeepsDraft,true);assert.equal(r.afterCancelClosed,true);assert.equal(r.restoredTheme,'classic');assert.equal(r.pinsCleared,true);
 assert.equal(r.busyPreventedDup,true);assert.equal(r.savedClosed,true);assert.equal(r.savedTheme,'cosmos');assert.equal(r.savedStorage,'cosmos');assert.equal(r.savedTooltip,'Profile · Jamie Saved');
 assert.equal(r.lateResponseIgnored,true);assert.equal(r.switchedToPicker,true);assert.equal(r.focusReturned,true);assert.equal(r.unprotectedPinHidden,true);
 assert.deepEqual(r.guardianMenuItems,['profile-menu-settings','profile-menu-switch','profile-menu-logout']);
});

test('failed profile-menu sign-out preserves the shelf and allows preferences to reopen',()=>{
 const r=fullUI(`
  profileState.profiles=[{id:'jamie',nickname:'Jamie',roles:['adult'],pinRequired:true,preferences:{theme:'classic'}}];
  profileState.active=profileState.profiles[0];
  sessionStorage.setItem('gameshelf:profile-context','jamie');
  localStorage.setItem('gameshelf:active-profile','jamie');
  localStorage.setItem('gameshelf:theme','classic');
  await GameShelfProfiles.initialize(true);
  const cardsBefore=document.querySelectorAll('.gs-card').length;
  const originalFetch=window.fetch;
  window.fetch=async(input,options)=>{
   const url=typeof input==='string'?input:input?.url||'';
   if(url==='/api/profiles/logout')return new Response('Sign out failed. Try again.',{status:503});
   return originalFetch(input,options);
  };
  $('profile-switcher').click();
  await waitForUI(()=>!$('profile-menu').classList.contains('hidden'),'profile menu before failed sign-out');
  $('profile-menu-logout').click();
  await waitForUI(()=>$('notification-banner').classList.contains('gs-notification-error'),'sign-out error');
  result.preserved=document.querySelectorAll('.gs-card').length===cardsBefore&&!document.body.classList.contains('gs-profile-required')&&profileState.active.id==='jamie';
  window.fetch=originalFetch;
  $('profile-switcher').click();
  await waitForUI(()=>!$('profile-menu').classList.contains('hidden'),'profile menu after failed sign-out');
  $('profile-menu-preferences').click();
  await waitForUI(()=>$('profile-self-dialog').open,'preferences after failed sign-out');
  result.recovered=$('profile-self-name').value==='Jamie';
 `,{withProfiles:true,configured:false,live:true});
 assert.equal(r.preserved,true);assert.equal(r.recovered,true);
});

test('Personal Preferences obtains theme approval before preview and preserves the choice on cancellation',()=>{
 const r=fullUI(`
  profileState.profiles=[{id:'jamie',nickname:'Jamie',roles:['child'],pinRequired:false,preferences:{theme:'classic'}}];
  profileState.active=profileState.profiles[0];
  sessionStorage.setItem('gameshelf:profile-context','jamie');localStorage.setItem('gameshelf:active-profile','jamie');localStorage.setItem('gameshelf:theme','classic');
  await GameShelfProfiles.initialize(true);await GameShelfAccess.refresh();
  $('profile-switcher').click();
  await waitForUI(()=>!$('profile-menu').classList.contains('hidden'),'profile dropdown menu');
  $('profile-menu-preferences').click();
  await waitForUI(()=>$('profile-self-dialog').open,'Personal Preferences dialog');
  $('profile-self-theme').value='rose';$('profile-self-theme').dispatchEvent(new Event('change'));
  await waitForUI(()=>$('pin-dialog').open,'theme PIN prompt');
  result.prompt=$('pin-dialog').open;result.before=document.documentElement.dataset.theme;
  $('pin-cancel').click();
  await waitForUI(()=>!$('pin-dialog').open&&$('profile-self-theme').value==='classic','cancelled theme PIN');
  result.cancelChoice=$('profile-self-theme').value;result.cancelTheme=document.documentElement.dataset.theme;
  $('profile-self-theme').value='rose';$('profile-self-theme').dispatchEvent(new Event('change'));
  await waitForUI(()=>$('pin-dialog').open,'second theme PIN prompt');
  $('pin-entry').value='7392';$('pin-form').requestSubmit();
  await waitForUI(()=>!$('pin-dialog').open&&document.documentElement.dataset.theme==='rose','approved Rose preview');
  result.approvedTheme=document.documentElement.dataset.theme;
  $('profile-self-cancel').click();
  await waitForUI(()=>!$('profile-self-dialog').open&&document.documentElement.dataset.theme==='classic','restored classic theme');
  result.restored=document.documentElement.dataset.theme;
 `,{withProfiles:true,rules:{theme:{mode:'pin'}},live:true});
 assert.equal(r.prompt,true);assert.equal(r.before,'classic');assert.equal(r.cancelChoice,'classic');assert.equal(r.cancelTheme,'classic');assert.equal(r.approvedTheme,'rose');assert.equal(r.restored,'classic');
});
test('Personal Preferences stays compact and overflow-free at 320px, 390px, and 1280px across all 17 palettes',()=>{
 for(const [width,height] of [[320,640],[390,844],[1280,900]]){
  const r=fullUI(`
   profileState.enabled=true;
   profileState.profiles=[{id:'pat',nickname:'Pat Guardian',roles:['administrator'],usesGuardianPIN:true,guardianID:'guardian-1',pinRequired:true,hasSavedPIN:true,avatar:'builtin:ember-knight',preferences:{theme:'classic'}}];
   sessionStorage.setItem('gameshelf:profile-context','pat');
   localStorage.setItem('gameshelf:active-profile','pat');
   localStorage.setItem('gameshelf:theme','classic');
   profileState.active=profileState.profiles[0];
   await GameShelfProfiles.initialize(true);
   $('profile-switcher').click();
   await waitForUI(()=>!$('profile-menu').classList.contains('hidden'),'profile dropdown menu');
   const menuRect=$('profile-menu').getBoundingClientRect();
   result.menuInside=menuRect.left>=0&&menuRect.right<=innerWidth+1&&menuRect.bottom<=innerHeight+1;
   $('profile-menu-preferences').click();
   await waitForUI(()=>$('profile-self-dialog').open,'Personal Preferences dialog');
   const dlg=$('profile-self-dialog'),themes=[...$('theme-select').options].map(o=>o.value).filter(t=>!['system','random'].includes(t));
   result.guardianLegend=$('profile-self-pin-legend').textContent;
   result.guardianCurrentLabel=$('profile-self-current-label').textContent;
   result.palettes=[];
   for(const theme of themes){
    document.documentElement.dataset.theme=theme;
    const rect=dlg.getBoundingClientRect(),sw=$('profile-self-toggle-pin').getBoundingClientRect(),save=$('profile-self-save').getBoundingClientRect(),cancel=$('profile-self-cancel').getBoundingClientRect();
    result.palettes.push({
     theme,
     overflowX:dlg.scrollWidth-dlg.clientWidth,
     insideViewport:rect.left>=0&&rect.right<=innerWidth+1&&rect.bottom<=innerHeight+1,
     toggleMin:Math.min(sw.width,sw.height),
     cancelMin:Math.min(cancel.width,cancel.height),
     saveMin:Math.min(save.width,save.height)
    });
   }
  `,{withProfiles:true,configured:false,width,height,live:true});
  assert.equal(r.menuInside,true,JSON.stringify({width,r}));
  assert.equal(r.guardianLegend,'Change Guardian PIN');
  assert.equal(r.guardianCurrentLabel,'Current Guardian PIN');
  assert.equal(r.palettes.length,17);
  for(const item of r.palettes){
   assert.ok(item.overflowX<=1,JSON.stringify({width,item}));
   assert.equal(item.insideViewport,true,JSON.stringify({width,item}));
   if(width<=680){
    assert.ok(item.toggleMin>=44&&item.cancelMin>=44&&item.saveMin>=44,JSON.stringify({width,item}));
   }
  }
 }
});

test('Profile Manager edit/delete corner overlays stay photo-led, readable, hit-testable against squircle clipping, and overlap-free across all 17 palettes',()=>{
 for(const [width,height] of [[320,700],[390,844],[768,1000],[1280,1000]]){
  const r=fullUI(`
   const mkSolid=color=>{const c=document.createElement('canvas');c.width=128;c.height=128;const x=c.getContext('2d');x.fillStyle=color;x.fillRect(0,0,128,128);return c.toDataURL('image/jpeg',.95);};
   const whitePhoto=mkSolid('#ffffff'),blackPhoto=mkSolid('#000000');
   profileState.enabled=true;
   profileState.guardians=[{id:'guardian-1',name:'Pat'}];
   accessState.guardians=profileState.guardians;
   profileState.profiles=[
    {id:'white',nickname:'Bright Photo',roles:['child'],pinRequired:false,avatar:whitePhoto},
    {id:'black',nickname:'Dark Photo',roles:['adult'],pinRequired:true,avatar:blackPhoto},
    {id:'guard',nickname:'Pat Guardian',roles:['administrator'],usesGuardianPIN:true,guardianID:'guardian-1',pinRequired:true,avatar:'builtin:ember-knight'}
   ];
   await GameShelfProfiles.open();
   await waitForUI(()=>$('profiles-dialog').open&&$('profiles-list').querySelectorAll('.gs-profile-entry').length===3,'Profile Manager entries');
   const list=$('profiles-list'),cards=[...list.querySelectorAll('.gs-profile-entry')];
   const themes=[...$('theme-select').options].map(o=>o.value).filter(t=>!['system','random'].includes(t));
   const parseRGBA=str=>{const m=str.match(/rgba?\\((\\d+),\\s*(\\d+),\\s*(\\d+)(?:,\\s*([\\d.]+))?\\)/);return m?[+m[1],+m[2],+m[3],m[4]===undefined?1:+m[4]]:[0,0,0,0];};
   const lum=([r,g,b])=>{const c=[r,g,b].map(v=>{v/=255;return v<=0.03928?v/12.92:Math.pow((v+0.055)/1.055,2.4);});return 0.2126*c[0]+0.7152*c[1]+0.0722*c[2];};
   const blend=(fg,bg)=>[fg[0]*fg[3]+bg[0]*(1-fg[3]),fg[1]*fg[3]+bg[1]*(1-fg[3]),fg[2]*fg[3]+bg[2]*(1-fg[3]),1];
   const contrast=(a,b)=>{const la=lum(a),lb=lum(b);return (Math.max(la,lb)+0.05)/(Math.min(la,lb)+0.05);};
   result.columns=getComputedStyle(list).gridTemplateColumns.split(' ').length;
   result.dialogOverflow=$('profiles-dialog').scrollWidth-$('profiles-dialog').clientWidth;
   result.labels=cards.map(card=>[...card.querySelectorAll('.gs-profile-row-actions button')].map(b=>b.getAttribute('aria-label')));
   result.checks=[];
   for(const theme of themes){
    document.documentElement.dataset.theme=theme;
    const card=cards[0],media=card.querySelector('.gs-profile-media'),summary=card.querySelector('.gs-profile-summary'),actions=card.querySelector('.gs-profile-row-actions');
    const cRect=card.getBoundingClientRect(),mRect=media.getBoundingClientRect(),sRect=summary.getBoundingClientRect(),aRect=actions.getBoundingClientRect(),addRect=$('profile-add').getBoundingClientRect(),nameEl=card.querySelector('strong'),badgeEl=card.querySelector('.gs-role-badge');
    const btns=[...actions.querySelectorAll('button')];
    const hitAll=btns.every(b=>{
     const br=b.getBoundingClientRect();
     const pts=[[br.left+br.width/2,br.top+br.height/2],[br.left+4,br.top+4],[br.right-4,br.top+4],[br.left+4,br.bottom-4],[br.right-4,br.bottom-4]];
     return pts.every(([x,y])=>{const el=document.elementFromPoint(x,y);return el===b||b.contains(el);});
    });
    const minW=Math.min(...btns.map(b=>b.getBoundingClientRect().width));
    const minH=Math.min(...btns.map(b=>b.getBoundingClientRect().height));
    const actionsBg=parseRGBA(getComputedStyle(actions).backgroundColor);
    const btnBg=parseRGBA(getComputedStyle(btns[0]).backgroundColor);
    const effectiveBg=btnBg[3]>0.5?btnBg:actionsBg;
    const onWhite=blend(effectiveBg,[255,255,255,1]);
    const onBlack=blend(effectiveBg,[0,0,0,1]);
    const iconColor=parseRGBA(getComputedStyle(btns[0]).color);
    const ratioWhite=contrast(iconColor,onWhite);
    const ratioBlack=contrast(iconColor,onBlack);
    const overlapSummary=!(aRect.bottom<=sRect.top+1||aRect.top>=sRect.bottom-1||aRect.right<=sRect.left+1||aRect.left>=sRect.right-1);
    const nameFont=parseFloat(getComputedStyle(nameEl).fontSize);
    const badgeFont=badgeEl?parseFloat(getComputedStyle(badgeEl).fontSize):12;
    const addFont=parseFloat(getComputedStyle($('profile-add')).fontSize);
    result.checks.push({theme,borderless:actionsBg[3]<.87&&actionsBg[3]>.8&&btns.every(b=>getComputedStyle(b).borderTopWidth==='0px'),hitAll,minW,minH,ratioWhite,ratioBlack,overlapSummary,nameFont,badgeFont,addFont,tileSquare:Math.abs(cRect.width-cRect.height)<2,addSquare:Math.abs(addRect.width-addRect.height)<2,flushMedia:Math.abs(mRect.width-cRect.width)<=2&&Math.abs(mRect.height-cRect.height)<=2,overlayInside:getComputedStyle(actions).position==='absolute'&&aRect.top>=cRect.top&&aRect.bottom<=cRect.bottom});
   }
  `,{withProfiles:true,configured:false,width,height,live:true});
  assert.equal(r.columns,width<=680?2:3,JSON.stringify({width,r}));
  assert.ok(r.dialogOverflow<=1,JSON.stringify({width,r}));
  assert.deepEqual(r.labels,[['Edit Bright Photo','Remove Bright Photo'],['Edit Dark Photo','Remove Dark Photo'],['Edit Pat Guardian','Remove Pat Guardian']]);
  assert.equal(r.checks.length,17);
  for(const item of r.checks){
   assert.equal(item.borderless,true,JSON.stringify(item));assert.equal(item.hitAll,true,JSON.stringify({width,item}));
   assert.equal(item.overlapSummary,false,JSON.stringify({width,item}));
   assert.equal(item.tileSquare,true,JSON.stringify({width,item}));
   assert.equal(item.addSquare,true,JSON.stringify({width,item}));
   assert.equal(item.flushMedia,true,JSON.stringify({width,item}));
   assert.equal(item.overlayInside,true,JSON.stringify({width,item}));
   assert.ok(item.ratioWhite>=4.5&&item.ratioBlack>=4.5,JSON.stringify({width,item}));
   assert.ok(item.nameFont>=12&&item.badgeFont>=12&&item.addFont>=12,JSON.stringify({width,item}));
   const expectedMin=width<=360?34:36;
   assert.ok(item.minW>=expectedMin&&item.minH>=expectedMin,JSON.stringify({width,item}));
  }
 }
});

test('Add Profile walkthrough keeps theme with name dice, functional photo edit, stable height, clickable completed steps, standard nav, and draft safety',()=>{
 const r=fullUI(`
  // Selection may resolve after the modal's close animation or image decode.
  const choose=GameShelfAvatars.choose;
  GameShelfAvatars.choose=async(...args)=>{const value=await choose(...args);await pause(160);return value;};
  await GameShelfProfiles.open();
  $('profile-add').click();
  await waitForUI(()=>$('profile-wizard-dialog').open,'Add Profile walkthrough');
  const dlg=$('profile-wizard-dialog');
  const readNav=()=>[...document.querySelectorAll('.gs-wizard-actions button')].filter(b=>!b.hidden).map(b=>({id:b.id,w:Math.round(b.getBoundingClientRect().width),h:Math.round(b.getBoundingClientRect().height)}));
  result.themeOnStep0=$('wizard-step-0').contains($('wizard-theme'))&&$('wizard-step-0').contains($('wizard-random-name'));
  result.step0H=Math.round(dlg.getBoundingClientRect().height);
  result.step0Nav=readNav();
  result.stepButtonsInitial=[...$('profile-wizard-steps').querySelectorAll('button[data-wizard-step-btn]')].map(b=>b.disabled);
  // Empty nickname validation blocks Next and stays on step 0.
  $('wizard-next').click();
  result.emptyNameErr=$('wizard-status').textContent;
  result.stillStep0=!$('wizard-step-0').hidden;
  // Pick photo via functional photo edit button, choose theme on Step 0, and advance via Enter key to Role step.
  $('wizard-photo').click();
  await waitForUI(()=>$('avatar-dialog').open&&!!$('avatar-options').querySelector('[data-avatar="builtin:star-pilot"]'),'avatar picker via edit button');
  $('avatar-options').querySelector('[data-avatar="builtin:star-pilot"]').click();
  await waitForUI(()=>!$('avatar-canvas').hidden&&!$('avatar-select').disabled,'star-pilot avatar preview');
  $('avatar-select').click();
  await waitForUI(()=>!$('avatar-dialog').open&&$('wizard-photo-image').getAttribute('src')?.includes('star-pilot'),'selected photo to reach the walkthrough');
  $('wizard-theme').value='cosmos';$('wizard-theme').dispatchEvent(new Event('change'));
  await waitForUI(()=>document.documentElement.dataset.theme==='cosmos','Cosmos theme preview on step 0');
  result.previewedTheme=document.documentElement.dataset.theme;
  $('wizard-nickname').value='Riley';
  $('wizard-nickname').dispatchEvent(new Event('input',{bubbles:true}));
  $('wizard-nickname').dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',bubbles:true}));
  await waitForUI(()=>!$('wizard-step-1').hidden,'walkthrough role step');
  result.enterToRole=!$('wizard-step-1').hidden;
  result.step1H=Math.round(dlg.getBoundingClientRect().height);
  result.step1Nav=readNav();
  result.stepButtonsOnRole=[...$('profile-wizard-steps').querySelectorAll('button[data-wizard-step-btn]')].map(b=>b.disabled);
  $('wizard-role-choices').querySelector('input[value="adult"]').click();
  $('wizard-next').click();
  await waitForUI(()=>!$('wizard-step-2').hidden,'walkthrough PIN step');
  result.step2H=Math.round(dlg.getBoundingClientRect().height);
  result.step2Nav=readNav();
  result.stepButtonsOnPin=[...$('profile-wizard-steps').querySelectorAll('button[data-wizard-step-btn]')].map(b=>b.disabled);
  $('wizard-new-pin').value='1357';$('wizard-new-pin').dispatchEvent(new Event('input'));
  $('wizard-confirm-pin').value='1357';$('wizard-confirm-pin').dispatchEvent(new Event('input'));
  // Click completed step 0 header directly from PIN step and verify ALL drafts survive round-trip.
  $('profile-wizard-steps').querySelector('button[data-wizard-step-btn="0"]').click();
  await waitForUI(()=>!$('wizard-step-0').hidden,'step header jump back to step 0');
  result.backStep0=$('wizard-nickname').value==='Riley'&&$('wizard-photo-image').src.includes('star-pilot')&&$('wizard-theme').value==='cosmos';
  $('wizard-next').click();
  await waitForUI(()=>!$('wizard-step-1').hidden,'advance back to role step');
  result.backStep1=$('wizard-role-choices').querySelector('input:checked').value==='adult';
  $('wizard-next').click();
  await waitForUI(()=>!$('wizard-step-2').hidden,'advance back to PIN step');
  result.backStep2=$('wizard-new-pin').value==='1357'&&$('wizard-confirm-pin').value==='1357';
  // Click completed step 1 header from PIN step, then Back to step 0.
  $('profile-wizard-steps').querySelector('button[data-wizard-step-btn="1"]').click();
  await waitForUI(()=>!$('wizard-step-1').hidden,'step header jump back to step 1');
  result.headerJumpToRole=!$('wizard-step-1').hidden;
  $('wizard-next').click();
  await waitForUI(()=>!$('wizard-step-2').hidden,'return to PIN step');
  // Failed server save retains all drafts and keeps dialog open.
  const baseFetch=window.fetch;
  let failOnce=true;
  window.fetch=async(url,opts)=>{
   const u=typeof url==='string'?url:url?.url||'';
   if(u==='/api/profiles'&&opts?.method==='POST'&&failOnce){failOnce=false;return new Response('Storage busy.',{status:503});}
   return baseFetch(url,opts);
  };
  $('wizard-create').click();
  await waitForUI(()=>$('wizard-status').textContent.includes('Storage busy')&&!$('wizard-create').disabled,'failed save status');
  result.failedRetainsDraft=$('profile-wizard-dialog').open&&$('wizard-new-pin').value==='1357'&&$('wizard-status').textContent.includes('Storage busy');
  // Duplicate click while in-flight submits only once.
  let postCount=0,releasePost=null;
  window.fetch=async(url,opts)=>{
   const u=typeof url==='string'?url:url?.url||'';
   if(u==='/api/profiles'&&opts?.method==='POST'){postCount++;await new Promise(resolve=>releasePost=resolve);}
   return baseFetch(url,opts);
  };
  $('wizard-create').click();$('wizard-create').click();
  await waitForUI(()=>postCount===1&&typeof releasePost==='function'&&$('wizard-create').disabled,'in-flight walkthrough submit');
  result.deduped=postCount===1&&$('wizard-create').disabled&&$('wizard-back').disabled;
  // Dismissing while in-flight suppresses late response and restores theme cleanly.
  $('profile-wizard-close').click();
  await waitForUI(()=>!$('profile-wizard-dialog').open&&document.documentElement.dataset.theme==='classic','cancelled walkthrough');
  releasePost();await pause(60);
  window.fetch=baseFetch;
  result.cancelledClosed=!$('profile-wizard-dialog').open;
  result.restoredAfterCancel=document.documentElement.dataset.theme==='classic';
  result.pinsCleared=$('wizard-new-pin').value===''&&$('wizard-confirm-pin').value==='';
  // Now perform a real create to confirm profile persists cleanly.
  $('profile-add').click();
  await waitForUI(()=>$('profile-wizard-dialog').open,'reopened walkthrough');
  $('wizard-nickname').value='Riley Two';$('wizard-theme').value='rose';$('wizard-theme').dispatchEvent(new Event('change'));$('wizard-next').click();$('wizard-role-choices').querySelector('input[value="adult"]').click();$('wizard-next').click();$('wizard-new-pin').value='1357';$('wizard-confirm-pin').value='1357';$('wizard-create').click();
  await waitForUI(()=>!$('profile-wizard-dialog').open&&profileState.profiles.some(p=>p.nickname==='Riley Two'),'Riley Two created');
  result.created=profileState.profiles.find(p=>p.nickname==='Riley Two');
 `,{withProfiles:true,configured:false,live:true});
 assert.equal(r.themeOnStep0,true);assert.equal(r.emptyNameErr,'Choose a nickname.');assert.equal(r.stillStep0,true);assert.equal(r.enterToRole,true);assert.equal(r.previewedTheme,'cosmos');
 assert.ok(Math.abs(r.step0H-r.step1H)<=2&&Math.abs(r.step1H-r.step2H)<=2,JSON.stringify({step0H:r.step0H,step1H:r.step1H,step2H:r.step2H}));
 for(const nav of [r.step0Nav,r.step1Nav,r.step2Nav])for(const btn of nav){assert.ok(btn.w>=112&&btn.h===40,JSON.stringify(btn));}
 assert.deepEqual(r.stepButtonsInitial,[true,true,true]);assert.deepEqual(r.stepButtonsOnRole,[false,true,true]);assert.deepEqual(r.stepButtonsOnPin,[false,false,true]);
 assert.equal(r.backStep0,true);assert.equal(r.backStep1,true);assert.equal(r.backStep2,true);assert.equal(r.headerJumpToRole,true);
 assert.equal(r.failedRetainsDraft,true);assert.equal(r.deduped,true);assert.equal(r.cancelledClosed,true);assert.equal(r.restoredAfterCancel,true);assert.equal(r.pinsCleared,true);
 assert.equal(r.created.nickname,'Riley Two');assert.deepEqual(r.created.roles,['adult']);assert.equal(r.created.preferences.theme,'rose');
});

test('unified Guardian flows support second-slot creation, ordinary profile promotion, 2-slot cap, and final Guardian replacement via walkthrough',()=>{
 const r=fullUI(`
  accessState.guardians=[{id:'guardian-1',name:'Pat'}];
  profileState.guardians=accessState.guardians;
  profileState.profiles=[
   {id:'g1',nickname:'Pat',roles:['administrator'],usesGuardianPIN:true,guardianID:'guardian-1',pinRequired:true,hasSavedPIN:true,allLibraries:true,allGames:true,avatar:'builtin:ember-knight'},
   {id:'ord',nickname:'Alex',roles:['adult'],pinRequired:true,hasSavedPIN:true,allLibraries:true,allGames:true}
  ];
  await GameShelfProfiles.open();
  await waitForUI(()=>$('profiles-dialog').open,'Profile Manager');
  // Promote Alex from Edit Profile (cancel first writes nothing, then promote atomically into guardian-2).
  $('profiles-list').querySelector('[aria-label="Edit Alex"]').click();
  await waitForUI(()=>$('profile-editor-dialog').open,'Edit Alex dialog');
  result.promoteVisible=!$('profile-promote-guardian').hidden;
  $('profile-promote-guardian').click();
  await waitForUI(()=>$('guardian-promote-dialog').open,'Guardian promotion dialog');
  result.promoteOpen=$('guardian-promote-dialog').open;
  const promotePINs=[$('guardian-promote-pin'),$('guardian-promote-confirm')];
  promotePINs[0].value='8642';promotePINs[1].value='9999';$('guardian-promote-confirm-btn').click();
  result.promoteMismatch=promotePINs.map(el=>el.getAttribute('aria-invalid'));
  promotePINs[1].value='8642';promotePINs[1].dispatchEvent(new Event('input',{bubbles:true}));
  result.promoteClear=promotePINs.map(el=>el.getAttribute('aria-invalid'));
  $('guardian-promote-cancel').click();
  await waitForUI(()=>!$('guardian-promote-dialog').open,'cancelled promotion dialog');
  result.cancelUnchanged=!profileState.profiles.find(p=>p.id==='ord').usesGuardianPIN;
  $('profile-promote-guardian').click();
  await waitForUI(()=>$('guardian-promote-dialog').open,'reopened promotion dialog');
  $('guardian-promote-pin').value='8642';$('guardian-promote-confirm').value='8642';
  $('guardian-promote-confirm-btn').click();
  await waitForUI(()=>!$('guardian-promote-dialog').open&&!$('profile-editor-dialog').open&&profileState.profiles.find(p=>p.id==='ord')?.usesGuardianPIN,'Alex promoted to Guardian');
  const alex=profileState.profiles.find(p=>p.id==='ord');
  result.promoted=alex.usesGuardianPIN&&alex.guardianID==='guardian-2'&&alex.roles[0]==='administrator';
  // With both Guardian slots linked, Add Profile disables Guardian role clearly.
  $('profile-add').click();
  await waitForUI(()=>$('profile-wizard-dialog').open,'Add Profile walkthrough');
  $('wizard-nickname').value='Third';$('wizard-next').click();
  result.guardianCapDisabled=$('wizard-role-choices').querySelector('input[value="administrator"]').disabled;
  $('wizard-cancel').click();
  await waitForUI(()=>!$('profile-wizard-dialog').open,'cancelled walkthrough');
  // Remove second Guardian (Alex -> demote back to Adult); removing a Guardian credential revokes approvals and closes Profile Manager cleanly.
  $('profiles-list').querySelector('[aria-label="Remove Alex"]').click();
  await waitForUI(()=>$('guardian-unlink-dialog').open,'Remove Alex dialog');
  $('guardian-unlink-ack').click();$('guardian-unlink-confirm').click();
  await waitForUI(()=>!$('guardian-unlink-dialog').open&&!$('profiles-dialog').open&&accessState.guardians.length===1,'Alex demoted');
  result.demotedBack=!profileState.profiles.find(p=>p.id==='ord').usesGuardianPIN&&accessState.guardians.length===1&&!$('profiles-dialog').open;
  accessState.configured=false;await GameShelfAccess.refresh();await GameShelfProfiles.open();
  $('profiles-list').querySelector('[aria-label="Remove Pat"]').click();
  await waitForUI(()=>$('guardian-unlink-dialog').open,'Remove Pat dialog');
  result.lastOffersReplacement=!$('guardian-create-replacement').hidden;
  $('guardian-create-replacement').click();
  await waitForUI(()=>$('profile-wizard-dialog').open,'replacement Guardian walkthrough');
  result.replacementOpensWizard=$('profile-wizard-dialog').open&&$('profile-wizard-title').textContent==='Add Second Guardian';
 `,{withProfiles:true,configured:false,live:true});
 assert.deepEqual(r.promoteMismatch,['true','true']);
 assert.deepEqual(r.promoteClear,[null,null]);
 assert.equal(r.promoteVisible,true);assert.equal(r.promoteOpen,true);assert.equal(r.cancelUnchanged,true);assert.equal(r.promoted,true);
 assert.equal(r.guardianCapDisabled,true);assert.equal(r.demotedBack,true);assert.equal(r.lastOffersReplacement,true);assert.equal(r.replacementOpensWizard,true);
});

test('Add Profile walkthrough and standalone Guardian panel stay bounded and >=44px on narrow widths across all 17 palettes',()=>{
 for(const [width,height] of [[320,640],[390,844],[768,900],[1280,900]]){
  const r=fullUI(`
   accessState.guardians=[{id:'guardian-1',name:'Legacy Guardian'}];
   profileState.guardians=accessState.guardians;
   profileState.profiles=[];
   await GameShelfProfiles.open();
   await waitForUI(()=>$('profiles-dialog').open&&!$('unlinked-guardians').hidden,'standalone Guardian panel');
   const unlinkedPanel=$('unlinked-guardians'),unlinkedBtns=[...$('unlinked-guardians-list').querySelectorAll('button')];
   result.unlinkedVisible=!unlinkedPanel.hidden;
   result.unlinkedOverflow=$('profiles-dialog').scrollWidth-$('profiles-dialog').clientWidth;
   result.unlinkedMinH=Math.min(...unlinkedBtns.map(b=>b.getBoundingClientRect().height));
   $('profile-add').click();
   await waitForUI(()=>$('profile-wizard-dialog').open,'Add Profile walkthrough');
   const dlg=$('profile-wizard-dialog'),themes=[...$('theme-select').options].map(o=>o.value).filter(t=>!['system','random'].includes(t));
   result.palettes=[];
   for(const family of ['system-ui','Verdana,sans-serif'])for(const theme of themes){
    document.documentElement.style.setProperty('--font-sans',family);
    document.documentElement.dataset.theme=theme;
    const rect=dlg.getBoundingClientRect(),stepsRect=$('profile-wizard-steps').getBoundingClientRect();
    const cancelBtn=$('wizard-cancel').getBoundingClientRect(),nextBtn=$('wizard-next').getBoundingClientRect();
    result.palettes.push({
     theme,family,
     overflowX:dlg.scrollWidth-dlg.clientWidth,
     stepsOverflow:$('profile-wizard-steps').scrollWidth-$('profile-wizard-steps').clientWidth,
     inside:rect.left>=0&&rect.right<=innerWidth+1&&rect.bottom<=innerHeight+1,
     stepsInside:stepsRect.right<=rect.right+1,
     actionMinH:Math.min(cancelBtn.height,nextBtn.height)
    });
   }
  `,{withProfiles:true,configured:false,width,height,live:true});
  assert.equal(r.unlinkedVisible,true);
  assert.ok(r.unlinkedOverflow<=1,JSON.stringify({width,r}));
  if(width<=680)assert.ok(r.unlinkedMinH>=44,JSON.stringify({width,r}));
  assert.equal(r.palettes.length,34);
  for(const item of r.palettes){
   assert.ok(item.overflowX<=1&&item.stepsOverflow<=1,JSON.stringify({width,item}));
   assert.equal(item.inside,true,JSON.stringify({width,item}));
   assert.equal(item.stepsInside,true,JSON.stringify({width,item}));
   if(width<=680)assert.ok(item.actionMinH>=44,JSON.stringify({width,item}));
  }
 }
});

test('promote to standalone Guardian sends only allowlisted profileWriteInput fields',()=>{
 const r=fullUI(`
  accessState.guardians=[{id:'guardian-1',name:'Legacy Guardian'}];
  profileState.guardians=accessState.guardians;
  profileState.profiles=[{id:'ord',nickname:'Alex',roles:['adult'],pinRequired:true,hasSavedPIN:true,allLibraries:false,libraries:['library'],allGames:false,games:['game'],hidden:true,tourPending:true}];
  await GameShelfProfiles.open();await pause(60);
  $('profiles-list').querySelector('[aria-label="Edit Alex"]').click();await pause(80);
  $('profile-nickname').value='Alex Guardian';
  $('profile-theme').value='cosmos';
  $('profile-promote-guardian').click();await pause(40);
  $('guardian-promote-slot').value='link:guardian-1';
  $('guardian-promote-slot').dispatchEvent(new Event('change'));
  $('guardian-promote-confirm-btn').click();await pause(160);
  const req=requests.filter(x=>x.url==='/api/profiles'&&x.method==='POST').at(-1);
  result.body=JSON.parse(req.body);
 `,{withProfiles:true,configured:false,live:true});
 const allowed=new Set(['id','nickname','avatar','guardianID','hidden','forcePINChange','usesGuardianPIN','tourPending','pinRequired','roles','unprotectedAdmin','hasSavedPIN','allLibraries','libraries','allGames','games','preferences','favorites','salt','hash']);
 assert.equal(r.body.operation,'linkGuardian');
 const unknown=Object.keys(r.body.profile).filter(k=>!allowed.has(k));
 assert.deepEqual(unknown,[],JSON.stringify(r.body));
 assert.equal(r.body.profile.id,'ord');
 assert.equal(r.body.profile.nickname,'Alex Guardian');
 assert.equal(r.body.profile.guardianID,'guardian-1');
 assert.equal(r.body.profile.usesGuardianPIN,true);
 assert.equal(r.body.profile.hidden,true);
 assert.equal(r.body.profile.tourPending,true);
 assert.equal(r.body.profile.preferences.theme,'cosmos');
});

test('Roles Manager cards keep Edit/Remove hit-testable without clipping across 320/390/768/1280 and all 17 palettes',()=>{
 for(const [width,height] of [[320,640],[390,844],[768,900],[1280,900]]){
  const r=fullUI(`
   profileState.roles.club={id:'club',name:'Evening Gaming Club',color:'#45d4a8',template:'child',rules:{}};
   profileState.roles.guest={id:'guest',name:'Weekend Guest',color:'#f080ff',template:'adult',rules:{}};
   await GameShelfProfiles.open();$('roles-manage').click();await pause(80);
   const list=$('roles-list'),cards=[...list.querySelectorAll('article')];
   result.dlgOverflow=$('roles-manager-dialog').scrollWidth-$('roles-manager-dialog').clientWidth;
   result.cards=cards.map(card=>{
    card.scrollIntoView({block:'nearest',behavior:'instant'});
    const cr=card.getBoundingClientRect();
    const btns=[...card.querySelectorAll('.gs-profile-row-actions button')];
    return {
     role:card.querySelector('.gs-role-badge')?.textContent,
     cardOverflow:card.scrollWidth-card.clientWidth,
     buttons:btns.map(b=>{
      const br=b.getBoundingClientRect();
      const pts=[[br.left+br.width/2,br.top+br.height/2],[br.left+4,br.top+4],[br.right-4,br.top+4],[br.left+4,br.bottom-4],[br.right-4,br.bottom-4]];
      const hit=pts.every(([x,y])=>{const el=document.elementFromPoint(x,y);return el===b||b.contains(el);});
      return {label:b.getAttribute('aria-label'),w:br.width,h:br.height,hit,clipped:br.left<cr.left-1||br.right>cr.right+1};
     })
    };
   });
  `,{withProfiles:true,configured:false,width,height,live:true});
  assert.ok(r.dlgOverflow<=1,JSON.stringify({width,r}));
  for(const card of r.cards){
   assert.ok(card.cardOverflow<=1,JSON.stringify({width,card}));
   for(const btn of card.buttons){
    assert.equal(btn.hit,true,JSON.stringify({width,card,btn}));
    assert.equal(btn.clipped,false,JSON.stringify({width,card,btn}));
    if(width<=680)assert.ok(btn.w>=44&&btn.h>=44,JSON.stringify({width,card,btn}));
   }
  }
 }
});

test('profile picker uses available viewport height, omits More profiles notice, and keeps scrolling tiles non-overlapping',()=>{
 for(const [width,height,count] of [[320,844,12],[390,844,12],[390,844,10]]){
  const r=fullUI(`
   profileState.enabled=true;
   profileState.profiles=Array.from({length:${count}},(_,i)=>({id:'p'+i,nickname:'Player '+(i+1),roles:[i===0?'administrator':'child'],usesGuardianPIN:i===0,guardianID:i===0?'guardian-1':''}));
   await GameShelfProfiles.initialize();await pause(120);
   const list=$('profile-picker-list'),tiles=[...list.querySelectorAll('.gs-profile-tile')].map(t=>t.getBoundingClientRect()),tile=tiles[0];
   const cols=getComputedStyle(list).gridTemplateColumns.split(' ').length;
   let overlap=false;
   for(let i=cols;i<tiles.length;i++){if(tiles[i].top<tiles[i-cols].bottom-1)overlap=true;}
   const lr=list.getBoundingClientRect();
   result.listH=lr.height;result.tileH=tile.height;result.scrollH=list.scrollHeight;
   result.noMoreNotice=!$('profile-picker-more');
   result.overlap=overlap;
   result.cueInitial=list.classList.contains('has-more-below');
   list.scrollTop=list.scrollHeight;list.dispatchEvent(new Event('scroll'));await pause(20);
   result.cueBottom=!list.classList.contains('has-more-below');
   result.dialogInside=$('profile-picker').getBoundingClientRect().bottom<=innerHeight+1;
  `,{withProfiles:true,configured:false,profileNeeded:true,width,height,live:true});
  assert.ok(r.listH>r.tileH*1.8,JSON.stringify({width,r}));
  assert.equal(r.scrollH>r.listH+10,count===12,JSON.stringify({width,count,r}));
  assert.equal(r.noMoreNotice,true,JSON.stringify({width,r}));
  assert.equal(r.overlap,false,JSON.stringify({width,r}));
  assert.equal(r.cueInitial,count===12,JSON.stringify({width,count,r}));
  assert.equal(r.cueBottom,true,JSON.stringify({width,r}));
  assert.equal(r.dialogInside,true,JSON.stringify({width,r}));
 }
});

test('Add Role defaults safely to Child, hides template on edit, guards dirty template overwrites, and focuses blank name',()=>{
 const r=fullUI(`
  profileState.actions={...accessState.actions,...profileState.actions};
  profileState.groups={...accessState.groups,...profileState.groups};
  await GameShelfProfiles.open();$('roles-manage').click();await pause(40);
  $('role-add').click();await pause(40);
  result.initialTemplate=$('role-template').value;
  result.templateVisible=!$('role-template').closest('label').hidden;
  result.initialAdmin=$('role-rules').querySelector('[data-action="admin"] .gs-role-mode').value;
  result.initialSettings=$('role-rules').querySelector('[data-action="settings"] .gs-role-mode').value;
  result.initialWipe=$('role-rules').querySelector('[data-action="wipe"] .gs-role-mode').value;
  const postsBefore=requests.filter(x=>x.method==='POST'&&x.url==='/api/profiles').length;
  $('role-editor-save').click();await pause(20);
  result.blankPosts=requests.filter(x=>x.method==='POST'&&x.url==='/api/profiles').length-postsBefore;
  result.blankFocus=document.activeElement.id;
  const dl=$('role-rules').querySelector('[data-action="downloads"] .gs-role-mode');
  dl.value='disable';dl.dispatchEvent(new Event('change',{bubbles:true}));
  $('role-template').value='adult';$('role-template').dispatchEvent(new Event('change'));await pause(40);
  result.confirmOpened=$('role-template-confirm-dialog').open;
  $('role-template-confirm-cancel').click();await pause(40);
  result.revertedTemplate=$('role-template').value;
  result.dirtyPreserved=$('role-rules').querySelector('[data-action="downloads"] .gs-role-mode').value;
  $('role-template').value='adult';$('role-template').dispatchEvent(new Event('change'));await pause(40);
  $('role-template-confirm-apply').click();await pause(40);
  result.appliedTemplate=$('role-template').value;
  result.appliedDownloads=$('role-rules').querySelector('[data-action="downloads"] .gs-role-mode').value;
  $('role-editor-cancel').click();await pause(40);
  $('roles-list').querySelector('[aria-label="Edit Adult"]').click();await pause(40);
  result.editHidesTemplate=$('role-template').closest('label').hidden;
  $('role-editor-cancel').click();await pause(40);
  $('roles-list').querySelector('[aria-label="Edit Guardian"]').click();await pause(40);
  result.guardianNoteVisible=!$('role-guardian-note').hidden&&$('role-guardian-note').textContent.includes('fixed');
 `,{withProfiles:true,configured:false,live:true});
 assert.equal(r.initialTemplate,'child');
 assert.equal(r.templateVisible,true);
 assert.equal(r.initialAdmin,'disable');
 assert.equal(r.initialSettings,'disable');
 assert.equal(r.initialWipe,'guardian');
 assert.equal(r.blankPosts,0);
 assert.equal(r.blankFocus,'role-name');
 assert.equal(r.confirmOpened,true);
 assert.equal(r.revertedTemplate,'child');
 assert.equal(r.dirtyPreserved,'disable');
 assert.equal(r.appliedTemplate,'adult');
 assert.equal(r.appliedDownloads,'allow');
 assert.equal(r.editHidesTemplate,true);
 assert.equal(r.guardianNoteVisible,true);
});

test('custom badges remain unfilled and built-in roles and Guardian shields stay >=4.5:1 across Light, Cartridge, and dark palettes with bright and dark custom colors while preserving photo scrims',()=>{
 const r=fullUI(`
  accessState.guardians=[{id:'guardian-1',name:'Pat'},{id:'guardian-2',name:'Legacy Guardian'}];
  profileState.guardians=accessState.guardians;
  profileState.roles.bright={id:'bright',name:'Mint Club',color:'#45d4a8',template:'child',rules:{}};
  profileState.roles.pink={id:'pink',name:'Neon Guest',color:'#f080ff',template:'adult',rules:{}};
  profileState.roles.darkc={id:'darkc',name:'Midnight Club',color:'#111827',template:'child',rules:{}};
  profileState.roles.red={id:'red',name:'Red Team',color:'#ff0000',template:'child',rules:{}};
  profileState.roles.gray={id:'gray',name:'Gray Team',color:'#828282',template:'adult',rules:{}};
  profileState.profiles=[
   {id:'g1',nickname:'Pat',roles:['administrator'],usesGuardianPIN:true,guardianID:'guardian-1',pinRequired:true,avatar:'builtin:ember-knight'},
   {id:'c1',nickname:'Kid',roles:['bright'],pinRequired:false,avatar:'builtin:star-pilot'}
  ];
  const parseRGBA=str=>{const m=str.match(/rgba?\\((\\d+),\\s*(\\d+),\\s*(\\d+)(?:,\\s*([\\d.]+))?\\)/);return m?[+m[1],+m[2],+m[3],m[4]===undefined?1:+m[4]]:[0,0,0,0];};
  const lum=([r,g,b])=>{const c=[r,g,b].map(v=>{v/=255;return v<=0.03928?v/12.92:Math.pow((v+0.055)/1.055,2.4);});return 0.2126*c[0]+0.7152*c[1]+0.0722*c[2];};
  const blend=(fg,bg)=>[fg[0]*fg[3]+bg[0]*(1-fg[3]),fg[1]*fg[3]+bg[1]*(1-fg[3]),fg[2]*fg[3]+bg[2]*(1-fg[3]),1];
  const contrast=(a,b)=>{const la=lum(a),lb=lum(b);return (Math.max(la,lb)+0.05)/(Math.min(la,lb)+0.05);};
  const bgOf=el=>{let cur=el;const stack=[];while(cur&&cur.nodeType===1){const c=parseRGBA(getComputedStyle(cur).backgroundColor);if(c[3]>0)stack.push(c);cur=cur.parentElement;}let base=[255,255,255,1];for(let i=stack.length-1;i>=0;i--)base=blend(stack[i],base);return base;};
  await GameShelfProfiles.open();$('roles-manage').click();await pause(60);
  const themes=[...$('theme-select').options].map(o=>o.value).filter(t=>!['system','random'].includes(t));
  result.roleFailures=[];
  for(const theme of themes){
   document.documentElement.dataset.theme=theme;
   for(const badge of $('roles-list').querySelectorAll('.gs-role-badge')){
    const ratio=contrast(parseRGBA(getComputedStyle(badge).color),bgOf(badge));
    if(badge.hasAttribute('data-custom-color')){
     const css=getComputedStyle(badge),color=profileState.roles[badge.dataset.roleId].color;
     if(css.backgroundColor!=='rgba(0, 0, 0, 0)'||css.paddingInline!=='0px'||css.color!=='rgb('+color.slice(1).match(/../g).map(x=>parseInt(x,16)).join(', ')+')')result.roleFailures.push({theme,color});
    }else if(ratio<4.5)result.roleFailures.push({theme,role:badge.textContent,ratio:+ratio.toFixed(2)});
   }
  }
  $('roles-manager-close').click();await pause(40);
  result.shieldFailures=[];
  for(const theme of ['light','cartridge','classic']){
   document.documentElement.dataset.theme=theme;
   const mark=$('unlinked-guardians-list').querySelector('.gs-guardian-mark');
   const badge=$('unlinked-guardians-list').querySelector('.gs-role-badge');
   const mRatio=contrast(parseRGBA(getComputedStyle(mark).color),bgOf(mark));
   const bRatio=contrast(parseRGBA(getComputedStyle(badge).color),bgOf(badge));
   if(mRatio<4.5||bRatio<4.5)result.shieldFailures.push({theme,mRatio:+mRatio.toFixed(2),bRatio:+bRatio.toFixed(2)});
  }
  document.documentElement.dataset.theme='light';
  const scrimMark=$('profiles-list').querySelector('.gs-profile-summary .gs-guardian-mark');
  result.scrimMarkColor=getComputedStyle(scrimMark).color;
  $('profiles-close').click();await pause(40);
  profileState.enabled=true;await GameShelfProfiles.initialize();await pause(60);
  result.pickerShieldFailures=[];
  for(const theme of ['light','cartridge']){
   document.documentElement.dataset.theme=theme;
   const btn=$('profile-guardian');
   const ratio=contrast(parseRGBA(getComputedStyle(btn).color),bgOf(btn));
   if(ratio<4.5)result.pickerShieldFailures.push({theme,ratio:+ratio.toFixed(2)});
  }
 `,{withProfiles:true,configured:false,live:true});
 assert.deepEqual(r.roleFailures,[]);
 assert.deepEqual(r.shieldFailures,[]);
 assert.equal(r.scrimMarkColor,'rgb(255, 195, 79)');
 assert.deepEqual(r.pickerShieldFailures,[]);
});

test('Change Guardian PIN from editor avoids surprise PIN prompt after rotation and avoids reload on cancel',()=>{
 const r=fullUI(`
  accessState.guardians=[{id:'guardian-1',name:'Pat'}];
  profileState.guardians=accessState.guardians;
  profileState.profiles=[{id:'g1',nickname:'Pat',roles:['administrator'],usesGuardianPIN:true,guardianID:'guardian-1',pinRequired:true,hasSavedPIN:true}];
  await fetch('/api/access/unlock',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({pin:'7392',actions:['admin'],remember:true})});
  await GameShelfAccess.refresh();
  await GameShelfProfiles.open();await pause(60);
  $('profiles-list').querySelector('[aria-label="Edit Pat"]').click();await pause(60);
  $('profile-change-guardian-pin').click();await pause(60);
  const manageBeforeCancel=requests.filter(x=>x.url==='/api/profiles?manage=1').length;
  $('family-pin-cancel').click();await pause(80);
  result.reloadedOnCancel=requests.filter(x=>x.url==='/api/profiles?manage=1').length>manageBeforeCancel;
  result.editorStillOpenOnCancel=$('profile-editor-dialog').open;
  $('profile-change-guardian-pin').click();await pause(60);
  $('family-current-pin').value='7392';
  $('family-new-pin').value='5193';
  $('family-confirm-pin').value='5193';
  $('family-pin-save').click();await pause(180);
  result.surprisePinPrompt=$('pin-dialog').open;
  result.editorClosedAfterRotate=!$('profile-editor-dialog').open;
  result.managerClosedAfterRotate=!$('profiles-dialog').open;
  result.rotateNotice=$('notification-text').textContent;
 `,{withProfiles:true,configured:true,live:true});
 assert.equal(r.reloadedOnCancel,false);
 assert.equal(r.editorStillOpenOnCancel,true);
 assert.equal(r.surprisePinPrompt,false);
 assert.equal(r.editorClosedAfterRotate,true);
 assert.equal(r.managerClosedAfterRotate,true);
 assert.match(r.rotateNotice,/Guardian PIN saved/i);
});

test('wizard focus padding, consistent busy cancel, Edit Profile editVersion/aria-busy, narrow identity targets, and non-hover disabled explanations',()=>{
 for(const [width,height] of [[320,640],[390,844]]){
  const r=fullUI(`
   accessState.guardians=[{id:'guardian-1',name:'Pat'},{id:'guardian-2',name:'Sam'}];
   profileState.guardians=accessState.guardians;
   profileState.profiles=[
    {id:'g1',nickname:'Pat',roles:['administrator'],usesGuardianPIN:true,guardianID:'guardian-1',pinRequired:true,hasSavedPIN:true,allLibraries:true,allGames:true},
    {id:'g2',nickname:'Sam',roles:['administrator'],usesGuardianPIN:true,guardianID:'guardian-2',pinRequired:true,hasSavedPIN:true,allLibraries:true,allGames:true},
    {id:'ord',nickname:'Jamie',roles:['child'],pinRequired:true,hasSavedPIN:true,allLibraries:true,allGames:true}
   ];
   await GameShelfProfiles.open();await pause(60);
   $('profile-add').click();await pause(60);
   const bodyStyle=getComputedStyle(document.querySelector('.gs-wizard-body'));
   result.wizPad={l:parseFloat(bodyStyle.paddingLeft),r:parseFloat(bodyStyle.paddingRight),t:parseFloat(bodyStyle.paddingTop)};
   const wInput=$('wizard-nickname').getBoundingClientRect(),wDice=$('wizard-random-name').getBoundingClientRect();
   result.wizDice={inside:wDice.top>=wInput.top-1&&wDice.bottom<=wInput.bottom+1,w:wDice.width,h:wDice.height};
   $('wizard-nickname').value='Kid';$('wizard-next').click();await pause(40);
   result.capNoteVisible=!$('wizard-guardian-cap-note').hidden&&$('wizard-guardian-cap-note').textContent.includes('Remove or demote');
   $('wizard-next').click();$('wizard-new-pin').value='1357';$('wizard-confirm-pin').value='1357';
   const baseFetch=window.fetch;let releaseWiz=null;
   window.fetch=async(u,o)=>{if((typeof u==='string'?u:u?.url)==='/api/profiles'&&o?.method==='POST'){await new Promise(res=>releaseWiz=res);}return baseFetch(u,o);};
   $('wizard-create').click();await pause(40);
   result.wizBusy={createBusy:$('wizard-create').getAttribute('aria-busy'),cancelDisabled:$('wizard-cancel').disabled,closeDisabled:$('profile-wizard-close').disabled,backDisabled:$('wizard-back').disabled};
   $('wizard-cancel').click();await pause(30);
   result.wizClosedBeforeRelease=!$('profile-wizard-dialog').open;
   releaseWiz();await pause(120);window.fetch=baseFetch;
   result.wizStayedClosed=!$('profile-wizard-dialog').open;

   $('profiles-list').querySelector('[aria-label="Edit Jamie"]').click();await pause(80);
   const idBox=document.querySelector('#profile-editor-dialog .gs-profile-identity').getBoundingClientRect();
   const themeBox=$('profile-theme').getBoundingClientRect();
   const optsBox=$('profile-options').getBoundingClientRect();
   const eInput=$('profile-nickname').getBoundingClientRect(),eDice=$('profile-random-name').getBoundingClientRect();
   result.editFit={themeInsideId:themeBox.bottom<=idBox.bottom+1,noOverlapOpts:themeBox.bottom<=optsBox.top+1,diceInside:eDice.top>=eInput.top-1&&eDice.bottom<=eInput.bottom+1,diceMin:Math.min(eDice.width,eDice.height),roleFont:Math.min(...[...$('profile-role-choices').querySelectorAll('.gs-role-badge')].map(el=>parseFloat(getComputedStyle(el).fontSize)))};
   let releaseEdit=null;
   window.fetch=async(u,o)=>{if((typeof u==='string'?u:u?.url)==='/api/profiles'&&o?.method==='POST'){await new Promise(res=>releaseEdit=res);}return baseFetch(u,o);};
   $('notification-text').textContent='';
   $('profile-editor-save').click();await pause(40);
   result.editBusy=$('profile-editor-save').getAttribute('aria-busy');
   $('profile-editor-cancel').click();await pause(30);
   releaseEdit();await pause(120);window.fetch=baseFetch;
   result.lateEditNotice=$('notification-text').textContent;

   $('profiles-list').querySelector('[aria-label="Edit Pat"]').click();await pause(60);
   result.guardianAccessNote=!$('profile-guardian-access-note').hidden&&$('profile-guardian-access-note').textContent.includes('all libraries and games');
   $('profile-editor-cancel').click();await pause(40);
   $('profiles-close').click();await pause(40);

   accessState.policy.rules.theme={mode:'disable'};
   profileState.enabled=true;
   profileState.active={id:'ord',nickname:'Jamie',roles:['child'],pinRequired:false,preferences:{theme:'classic'}};
   localStorage.setItem('gameshelf:theme','classic');
   sessionStorage.setItem('gameshelf:profile-context','ord');
   await GameShelfProfiles.initialize();await pause(60);
   $('profile-switcher').click();await waitForUI(()=>!$('profile-menu').classList.contains('hidden'),'profile menu');
   $('profile-menu-preferences').click();await waitForUI(()=>$('profile-self-dialog').open,'Personal Preferences dialog');
   result.selfThemeNote=!$('profile-self-theme-note').hidden&&$('profile-self-theme-note').textContent.includes('disabled by a GameShelf Guardian');
   result.selfOverflow=$('profile-self-dialog').scrollWidth-$('profile-self-dialog').clientWidth;
  `,{withProfiles:true,configured:false,width,height,live:true});
  assert.ok(r.wizPad.l>=6&&r.wizPad.r>=6&&r.wizPad.t>=6,JSON.stringify({width,r:r.wizPad}));
  assert.equal(r.wizDice.inside,true,JSON.stringify({width,r:r.wizDice}));
  assert.ok(r.wizDice.w>=44&&r.wizDice.h>=44,JSON.stringify({width,r:r.wizDice}));
  assert.equal(r.capNoteVisible,true);
  assert.equal(r.wizBusy.createBusy,'true');
  assert.equal(r.wizBusy.cancelDisabled,false);
  assert.equal(r.wizBusy.closeDisabled,false);
  assert.equal(r.wizBusy.backDisabled,true);
  assert.equal(r.wizClosedBeforeRelease,true);
  assert.equal(r.wizStayedClosed,true);
  assert.equal(r.editFit.themeInsideId,true,JSON.stringify({width,r:r.editFit}));
  assert.equal(r.editFit.noOverlapOpts,true,JSON.stringify({width,r:r.editFit}));
  assert.equal(r.editFit.diceInside,true,JSON.stringify({width,r:r.editFit}));
  assert.ok(r.editFit.diceMin>=44,JSON.stringify({width,r:r.editFit}));
  assert.ok(r.editFit.roleFont>=12,JSON.stringify({width,r:r.editFit}));
  assert.equal(r.editBusy,'true');
  assert.equal(r.lateEditNotice,'');
  assert.equal(r.guardianAccessNote,true);
  assert.equal(r.selfThemeNote,true);
  assert.ok(r.selfOverflow<=1);
 }
});


test('completed profile and role saves cannot close newer drafts after a delayed management refresh',()=>{
 for(const kind of ['profile','role']){
  const r=fullUI(`
   const until=async check=>{for(let n=0;n<100;n++){if(check())return;await pause(20);}throw Error('Editor state did not settle');};
   profileState.profiles=[{id:'a',nickname:'Alex',roles:['child'],pinRequired:false,allLibraries:true,allGames:true},{id:'b',nickname:'Blair',roles:['child'],pinRequired:false,allLibraries:true,allGames:true}];
   await GameShelfProfiles.open();
   const role=${JSON.stringify(kind)}==='role';
   if(role)$('roles-manage').click();
   const open=()=>role?$('roles-list').querySelector('[aria-label="Edit Adult"]').click():$('profiles-list').querySelector('[aria-label="Edit Alex"]').click();
   open();const dialog=$(role?'role-editor-dialog':'profile-editor-dialog'),input=$(role?'role-name':'profile-nickname'),save=$(role?'role-editor-save':'profile-editor-save');
   await until(()=>dialog.open&&!save.disabled);
   const original=window.fetch;let release,held=false,armed=false;
   window.fetch=async(url,options={})=>{const response=await original(url,options);if(url==='/api/profiles'&&options.method==='POST')armed=true;else if(armed&&!held&&url==='/api/profiles?manage=1'){held=true;await new Promise(resolve=>release=resolve);}return response;};
   input.value='Saved first';save.click();await until(()=>held);
   const closed=new Promise(resolve=>dialog.addEventListener('close',resolve,{once:true}));
   $(role?'role-editor-cancel':'profile-editor-cancel').click();await closed;
   if(role)$('roles-list').querySelector('[aria-label="Edit Child"]').click();else $('profiles-list').querySelector('[aria-label="Edit Blair"]').click();
   await until(()=>dialog.open&&input.value===(role?'Child':'Blair'));input.value='New unsaved draft';$('notification-text').textContent='';
   release();await until(()=>!save.hasAttribute('aria-busy'));await pause(40);
   result.open=dialog.open;result.name=input.value;result.staleToast=/saved\. Active profile sessions/.test($('notification-text').textContent);
  `,{withProfiles:true,configured:false,live:true});
  assert.equal(r.open,true,JSON.stringify({kind,r}));assert.equal(r.name,'New unsaved draft');assert.equal(r.staleToast,false);
 }
});

test('profile UI polish regressions: unclipped role glow, centered steppers, header silhouette, wizard edge alignment, backdrop guard, no static role text, transparent tile actions, 6-wide picker, and My Profile rename',()=>{
 for(const [width,height] of [[390,844],[1280,900]]){
  const r=fullUI(`
   profileState.enabled=true;
   profileState.profiles=Array.from({length:12},(_,i)=>({id:'p'+i,nickname:'Player '+(i+1),avatar:i===0?'':'builtin:star-pilot',roles:[i===0?'administrator':i%2?'adult':'child'],usesGuardianPIN:i===0,guardianID:i===0?'guardian-1':'',pinRequired:false,preferences:{theme:'classic'}}));
   await GameShelfProfiles.open();
   await waitForUI(()=>$('profiles-dialog').open,'Profile Manager');
   // #184 transparent Profile Manager tile action buttons inside corner pill
   const mgrActions=[...$('profiles-list').querySelector('.gs-profile-row-actions').querySelectorAll('button')];
   result.actionPointers=mgrActions.every(b=>getComputedStyle(b).cursor==='pointer'&&getComputedStyle(b.querySelector('svg')).cursor==='pointer');
   result.actionTransparent=mgrActions.every(b=>getComputedStyle(b).backgroundColor==='rgba(0, 0, 0, 0)'&&parseFloat(getComputedStyle(b).borderTopWidth)===0);
   // #206 midpoint between the previous 58 and 90 unit shoulder widths
   const placeholderSvg=$('profiles-list').querySelector('.gs-profile-placeholder svg');
   const headR=Number(placeholderSvg.querySelector('circle').getAttribute('r'));
   const headCy=Number(placeholderSvg.querySelector('circle').getAttribute('cy'));
   const bodyBox=placeholderSvg.querySelector('path').getBBox();
   result.silhouette={headR,bodyWidth:Math.round(bodyBox.width),neckGap:Number((bodyBox.y-(headCy+headR)).toFixed(1))};

   // Open Add Profile wizard
   $('profile-add').click();
   await waitForUI(()=>$('profile-wizard-dialog').open,'Add Profile wizard');
   const dlg=$('profile-wizard-dialog');
   // #181 centered stepper circles with full opacity
   result.steppers=[...$('profile-wizard-steps').querySelectorAll('.gs-wizard-step-btn>span')].map(s=>{
    const cs=getComputedStyle(s),b=s.getBoundingClientRect(),range=document.createRange();
    range.selectNodeContents(s.firstChild);const tb=range.getBoundingClientRect();
    return {text:s.textContent,opacity:Number(cs.opacity),dx:Math.abs((tb.left+tb.right)/2-(b.left+b.right)/2),dy:Math.abs((tb.top+tb.bottom)/2-(b.top+b.bottom)/2)};
   });
   // #194 backdrop click does NOT close Add Profile wizard
   const dr=dlg.getBoundingClientRect();
   dlg.dispatchEvent(new PointerEvent('pointerdown',{bubbles:true,clientX:Math.max(1,dr.left-20),clientY:Math.max(1,dr.top-20)}));
   dlg.dispatchEvent(new MouseEvent('click',{bubbles:true,clientX:Math.max(1,dr.left-20),clientY:Math.max(1,dr.top-20)}));
   await pause(50);
   result.backdropIgnored=dlg.open;

   // #183 Step 1 alignment
   const cancel1=$('wizard-cancel').getBoundingClientRect(),next1=$('wizard-next').getBoundingClientRect();
   const photo1=$('wizard-photo').getBoundingClientRect(),nick1=$('wizard-nickname').getBoundingClientRect();
   result.step1Aligned=Math.abs(Math.min(photo1.left,nick1.left)-cancel1.left)<=1.5&&Math.abs(nick1.right-next1.right)<=1.5;

   // Step 2: #180 role glow unclipped, #183 alignment, #195 no static description + tooltips/aria-describedby intact
   $('wizard-nickname').value='Atreus';
   $('wizard-next').click();
   await waitForUI(()=>!$('wizard-step-1').hidden,'Step 2');
   const roleLabels=[...$('wizard-role-choices').querySelectorAll('.gs-profile-choice')];
   const roleBoxes=roleLabels.map(el=>el.getBoundingClientRect());
   const cancel2=$('wizard-cancel').getBoundingClientRect(),next2=$('wizard-next').getBoundingClientRect();
   result.step2Aligned=Math.abs(Math.min(...roleBoxes.map(b=>b.left))-cancel2.left)<=1.5&&Math.abs(Math.max(...roleBoxes.map(b=>b.right))-next2.right)<=1.5;
   result.noStaticRoleDesc=$('wizard-role-note').hidden&&$('wizard-role-note').textContent==='';
   result.roleCursors=roleLabels.every(l=>{
    const cursor=getComputedStyle(l).cursor;
    return cursor===getComputedStyle(l.querySelector('.gs-role-badge')).cursor&&(l.querySelector('input').disabled?cursor==='not-allowed':cursor.startsWith('url(')&&cursor.endsWith('pointer'));
   });
   result.roleTooltipsIntact=roleLabels.every(l=>!!l.dataset.tooltip&&!!l.querySelector('input')?.getAttribute('aria-describedby'));
   const themes=[...$('theme-select').options].map(o=>o.value).filter(t=>!['system','random'].includes(t));
   result.allThemesRoleUnclipped=themes.every(t=>{
    document.documentElement.dataset.theme=t;
    return [...$('wizard-role-choices').querySelectorAll('.gs-role-badge')].every(b=>getComputedStyle(b).overflow==='visible');
   });
   document.documentElement.dataset.theme='classic';

   // Step 3: #180 summary badge unclipped, #183 alignment
   $('wizard-next').click();
   await waitForUI(()=>!$('wizard-step-2').hidden,'Step 3');
   const summary=$('wizard-summary').getBoundingClientRect(),pin1=$('wizard-new-pin').getBoundingClientRect(),pin2=$('wizard-confirm-pin').getBoundingClientRect(),cancel3=$('wizard-cancel').getBoundingClientRect(),create3=$('wizard-create').getBoundingClientRect();
   result.step3Aligned=Math.abs(summary.left-cancel3.left)<=1.5&&Math.abs(summary.right-create3.right)<=1.5&&Math.abs(pin1.left-cancel3.left)<=1.5&&Math.abs(pin2.right-create3.right)<=1.5;
   result.summaryBadgeUnclipped=getComputedStyle($('wizard-summary-tags').querySelector('.gs-role-badge')).overflow==='visible';

   // #194 Escape / Cancel still closes wizard cleanly
   $('wizard-cancel').click();
   await waitForUI(()=>!dlg.open,'wizard closed via Cancel');
   result.closedViaCancel=!dlg.open;
   $('profile-add').click();
   await waitForUI(()=>dlg.open,'wizard reopened for Escape');
   dlg.dispatchEvent(new Event('cancel',{cancelable:true}));
   await waitForUI(()=>!dlg.open,'wizard closed via Escape');
   result.closedViaEscape=!dlg.open;
   $('profiles-close').click();
   await waitForUI(()=>!$('profiles-dialog').open,'Profile Manager closed');

   // #185 Whose shelf? picker: 6-wide on desktop, non-overlapping tiles across rows, no More profiles notice, unclipped role badges
   profileState.active=null;
   window.forceProfileNeeded=true;
   await GameShelfProfiles.initialize(true);
   await waitForUI(()=>$('profile-picker').open,'Whose shelf picker');
   await pause(120);
   const pickerList=$('profile-picker-list'),pickerTiles=[...pickerList.querySelectorAll('.gs-profile-tile')].map(t=>t.getBoundingClientRect());
   const pickerCols=getComputedStyle(pickerList).gridTemplateColumns.split(' ').length;
   let pickerOverlap=false;
   for(let i=pickerCols;i<pickerTiles.length;i++){if(pickerTiles[i].top<pickerTiles[i-pickerCols].bottom-1)pickerOverlap=true;}
   result.picker={
    cols:pickerCols,
    overlap:pickerOverlap,
    noMore:!$('profile-picker-more'),
    badgesUnclipped:[...pickerList.querySelectorAll('.gs-role-badge')].every(b=>getComputedStyle(b).overflow==='visible'),
    horizOverflow:pickerList.scrollWidth-pickerList.clientWidth
   };

   // #187 My Profile rename and tightened menu/dialog sizing
   profileState.active=profileState.profiles[1];
   sessionStorage.setItem('gameshelf:profile-context',profileState.active.id);
   localStorage.setItem('gameshelf:active-profile',profileState.active.id);
   localStorage.setItem('gameshelf:theme','classic');
   window.forceProfileNeeded=false;
   $('profile-picker').close();
   await GameShelfProfiles.initialize(true);
   $('profile-switcher').click();
   await waitForUI(()=>!$('profile-menu').classList.contains('hidden'),'profile menu');
   result.menuLabel=$('profile-menu-preferences').textContent.trim();
   result.menuWidth=Math.round($('profile-menu').getBoundingClientRect().width);
   $('profile-menu-preferences').click();
   await waitForUI(()=>$('profile-self-dialog').open,'My Profile dialog');
   result.selfTitle=$('profile-self-title').textContent;
   result.selfCloseLabel=$('profile-self-close').getAttribute('aria-label');
   result.selfSaveLabel=$('profile-self-save').getAttribute('aria-label');
   result.selfWidth=Math.round($('profile-self-dialog').getBoundingClientRect().width);
  `,{withProfiles:true,configured:false,width,height,live:true});

  assert.equal(r.actionPointers,true);
  assert.equal(r.actionTransparent,true,JSON.stringify({width,r:r.actionTransparent}));
  assert.ok(r.silhouette.headR===4&&r.silhouette.bodyWidth===16&&r.silhouette.neckGap===-1,JSON.stringify({width,silhouette:r.silhouette}));
  for(const s of r.steppers){assert.ok(s.opacity===1&&s.dx<=1.5&&s.dy<=1.5,JSON.stringify({width,s}));}
  assert.equal(r.backdropIgnored,true);
  assert.equal(r.step1Aligned,true,JSON.stringify({width,r}));
  assert.equal(r.step2Aligned,true,JSON.stringify({width,r}));
  assert.equal(r.step3Aligned,true,JSON.stringify({width,r}));
  assert.equal(r.noStaticRoleDesc,true);
  assert.equal(r.roleCursors,true);
  assert.equal(r.roleTooltipsIntact,true);
  assert.equal(r.allThemesRoleUnclipped,true);
  assert.equal(r.summaryBadgeUnclipped,true);
  assert.equal(r.closedViaCancel,true);
  assert.equal(r.closedViaEscape,true);
  assert.equal(r.picker.overlap,false,JSON.stringify({width,picker:r.picker}));
  assert.equal(r.picker.noMore,true);
  assert.equal(r.picker.badgesUnclipped,true);
  assert.ok(r.picker.horizOverflow<=1,JSON.stringify({width,picker:r.picker}));
  if(width>=1280)assert.equal(r.picker.cols,6,JSON.stringify({width,picker:r.picker}));
  assert.equal(r.menuLabel,'My Profile');
  assert.ok(r.menuWidth<=260,JSON.stringify({width,menuWidth:r.menuWidth}));
  assert.equal(r.selfTitle,'My Profile');
  assert.equal(r.selfCloseLabel,'Close My Profile');
  assert.equal(r.selfSaveLabel,'Save My Profile');
  assert.ok(r.selfWidth<=422,JSON.stringify({width,selfWidth:r.selfWidth}));
 }
});

test('Edit Profile keeps section help on title text and uses one radio group',()=>{
 const r=fullUI(`
  profileState.profiles=[{id:'p',nickname:'Pat',roles:['child'],allLibraries:true,allGames:true}];
  await GameShelfProfiles.open();
  $('profiles-list').querySelector('[aria-label="Edit Pat"]').click();
  await waitForUI(()=>$('profile-editor-dialog').open,'Edit Pat');
  const section=$('profile-role-section'),choices=$('profile-role-choices');
  result.single=!$('profile-multiple-option')&&[...choices.querySelectorAll('input')].every(n=>n.type==='radio'&&n.name==='profile-role');
  result.cursors=[section,choices,choices.querySelector('label'),choices.querySelector('.gs-role-badge')].map(n=>getComputedStyle(n).cursor);
  result.empty=section.hasAttribute('data-tooltip');
  result.help=[];
  for(const span of document.querySelectorAll('#profile-editor-dialog legend span')){
   span.focus();await pause(30);
   result.help.push([span.textContent,span.tabIndex,getComputedStyle(span).cursor,!!span.dataset.tooltip&&$(span.getAttribute('aria-describedby'))?.textContent===span.dataset.tooltip]);
  }
  const header=$('profile-switcher').querySelector('svg');
  result.icons=[...document.querySelectorAll('.gs-profile-placeholder svg,.gs-profile-photo-empty svg,#avatar-empty svg')].every(svg=>svg.innerHTML===header.innerHTML&&getComputedStyle(svg).stroke==='none');
 `,{withProfiles:true,configured:false,live:true});
 assert.equal(r.single,true);assert.equal(r.empty,false);assert.equal(r.icons,true);
 assert.deepEqual(r.cursors,['default','default','pointer','pointer']);
 assert.deepEqual(r.help,['Profile Options','Role','Library Access','Game Access'].map(t=>[t,0,'help',true]));
});

for(const width of [390,1280])test('Category dashes follow the permission column at '+width+'px',()=>{
 const r=fullUI(`
  await GameShelfProfiles.open();$('role-add').click();await waitForUI(()=>$('role-editor-dialog').open,'Edit Role');
  const center=n=>{const b=n.getBoundingClientRect();return b.left+b.width/2;};
  const title=document.querySelector('.gs-role-columns>:nth-child(3)'),select=document.querySelector('.gs-role-level');
  const notes=[...document.querySelectorAll('.gs-role-category-note')];
  result.aligned=notes.length>0&&notes.every(n=>innerWidth<600?!n.getClientRects().length:Math.abs(center(n)-center(title))<1&&Math.abs(center(n)-center(select))<1);
 `,{width,withProfiles:true,configured:false,live:true});
 assert.equal(r.aligned,true);
});

test('Add Profile, My Profile, Edit Profile, Role Editor, and confirmation dialogs preserve screen-reader ARIA semantics',()=>{
 const r=fullUI(`
  profileState.profiles=[
   {id:'g1',nickname:'Alex Guardian',avatar:'builtin:ember-knight',roles:['administrator'],usesGuardianPIN:true,guardianID:'guardian-1',pinRequired:true,hasSavedPIN:true,allLibraries:true,allGames:true,preferences:{}},
   {id:'p1',nickname:'Jamie',avatar:'builtin:star-pilot',roles:['child'],pinRequired:true,hasSavedPIN:true,allLibraries:true,allGames:true,preferences:{}}
  ];
  profileState.active=profileState.profiles[0];
  sessionStorage.setItem('gameshelf:profile-context','g1');
  localStorage.setItem('gameshelf:active-profile','g1');
  await GameShelfProfiles.initialize(true);

  await GameShelfProfiles.open();
  await waitForUI(()=>$('profiles-dialog').open&&$('profile-add'),'profiles');
  $('profile-add').click();
  await waitForUI(()=>$('profile-wizard-dialog').open,'wizard');
  $('wizard-next').click();
  await waitForUI(()=>$('wizard-status').textContent.includes('nickname'),'step 1 err');
  const wn=$('wizard-nickname');
  result.wizStep1Err={invalid:wn.getAttribute('aria-invalid'),errMsg:wn.getAttribute('aria-errormessage'),desc:wn.getAttribute('aria-describedby')};
  wn.value='Morgan';wn.dispatchEvent(new Event('input',{bubbles:true}));
  result.wizStep1Clear={invalid:wn.getAttribute('aria-invalid'),desc:wn.getAttribute('aria-describedby')};
  $('wizard-next').click();await waitForUI(()=>!$('wizard-step-1').hidden,'step 2');
  $('wizard-next').click();await waitForUI(()=>!$('wizard-step-2').hidden,'step 3');
  $('wizard-new-pin').value='1234';$('wizard-confirm-pin').value='9999';
  $('wizard-create').click();
  await waitForUI(()=>$('wizard-status').textContent.includes('4-digit PIN'),'step 3 err');
  result.wizStep3Err={p1Inv:$('wizard-new-pin').getAttribute('aria-invalid'),p1Desc:$('wizard-new-pin').getAttribute('aria-describedby'),p2Inv:$('wizard-confirm-pin').getAttribute('aria-invalid')};
  $('wizard-new-pin').dispatchEvent(new Event('input',{bubbles:true}));
  result.wizStep3Clear={p1Inv:$('wizard-new-pin').getAttribute('aria-invalid'),p2Inv:$('wizard-confirm-pin').getAttribute('aria-invalid')};
  $('wizard-cancel').click();await waitForUI(()=>!$('profile-wizard-dialog').open,'wizard closed');

  $('profiles-list').querySelector('[aria-label="Edit Jamie"]').click();
  await waitForUI(()=>$('profile-editor-dialog').open,'edit profile');
  result.editRoleGroup={role:$('profile-role-choices').getAttribute('role'),labelledby:$('profile-role-choices').getAttribute('aria-labelledby')};
  $('profile-nickname').value='';$('profile-editor-save').click();
  result.editNameInvalid=$('profile-nickname').getAttribute('aria-invalid');
  $('profile-nickname').value='Jamie';$('profile-nickname').dispatchEvent(new Event('input',{bubbles:true}));
  result.editNameCleared=$('profile-nickname').getAttribute('aria-invalid');
  const pin=$('profile-new-pin'),confirm=$('profile-confirm-pin');
  const invalidPINs=()=>[pin,confirm].map(el=>el.getAttribute('aria-invalid'));
  pin.value='1234';confirm.value='9999';$('profile-editor-save').click();
  result.editMismatch=invalidPINs();
  confirm.value='1234';confirm.dispatchEvent(new Event('input',{bubbles:true}));
  result.editCorrected=invalidPINs();
  confirm.value='9999';$('profile-editor-save').click();
  result.editMismatchAgain=invalidPINs();
  $('profile-require-pin').click();$('profile-require-pin').click();
  result.editReset=invalidPINs();
  $('profile-editor-cancel').click();await waitForUI(()=>!$('profile-editor-dialog').open,'edit profile closed');

  $('roles-manage').click();await waitForUI(()=>$('roles-manager-dialog').open,'roles');
  $('role-add').click();await waitForUI(()=>$('role-editor-dialog').open,'role editor');
  $('role-name').value='';$('role-editor-save').click();
  result.roleNameInvalid=$('role-name').getAttribute('aria-invalid');
  $('role-name').value='Guest';$('role-name').dispatchEvent(new Event('input',{bubbles:true}));
  result.roleNameCleared=$('role-name').getAttribute('aria-invalid');
  const notes=[...document.querySelectorAll('#role-rules .gs-role-category-note')];
  const unavail=[...document.querySelectorAll('#role-rules .gs-role-field-unavailable')];
  result.categoryDashesOk=notes.length>0&&notes.every(n=>n.querySelector('[aria-hidden="true"]')?.textContent==='—'&&n.querySelector('.gs-sr-only')?.textContent==='Not applicable');
  result.unavailDivOnly=unavail.length>0&&unavail.every(el=>el.tagName==='DIV')&&document.querySelectorAll('#role-rules label.gs-role-field-unavailable').length===0;

  const firstRuleMode=$('role-rules').querySelector('.gs-role-mode');
  firstRuleMode.value='disable';firstRuleMode.dispatchEvent(new Event('change',{bubbles:true}));
  const tpl=$('role-template');
  tpl.focus();
  tpl.dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowDown',bubbles:true,cancelable:true}));
  await waitForUI(()=>$('gs-select-menu').matches(':popover-open'),'role template menu');
  $('gs-select-menu').dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowDown',bubbles:true,cancelable:true}));
  $('gs-select-menu').dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',bubbles:true,cancelable:true}));
  await waitForUI(()=>$('role-template-confirm-dialog').open,'role template confirm via GameShelfSelect');
  await waitForClose($('role-template-confirm-dialog'),()=>document.activeElement.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true,cancelable:true})),'role template confirm closed');
  result.templateConfirmFocus=document.activeElement?.id;

  await waitForClose($('role-editor-dialog'),()=>$('role-editor-cancel').click(),'role editor closed');
  await waitForClose($('roles-manager-dialog'),()=>$('roles-manager-close').click(),'roles closed');
  await waitForClose($('profiles-dialog'),()=>$('profiles-close').click(),'profiles closed');

  $('profile-switcher').focus();$('profile-switcher').click();await pause(40);
  $('profile-menu-preferences').click();await waitForUI(()=>$('profile-self-dialog').open,'my profile');
  $('profile-self-name').value='';$('profile-self-save').click();
  await waitForUI(()=>$('profile-self-status').textContent.includes('nickname'),'self name err');
  result.selfNameErr={invalid:$('profile-self-name').getAttribute('aria-invalid'),desc:$('profile-self-name').getAttribute('aria-describedby'),role:$('profile-self-status').getAttribute('role'),live:$('profile-self-status').getAttribute('aria-live')};
  $('profile-self-name').value='Alex Guardian';$('profile-self-name').dispatchEvent(new Event('input',{bubbles:true}));
  $('profile-self-toggle-pin').click();
  $('profile-self-current-pin').value='2468';$('profile-self-pin').value='1111';$('profile-self-confirm').value='2222';
  $('profile-self-save').click();
  await waitForUI(()=>$('profile-self-status').textContent.includes('4-digit PIN'),'self pin err');
  result.selfPinErr={p1Inv:$('profile-self-pin').getAttribute('aria-invalid'),p2Inv:$('profile-self-confirm').getAttribute('aria-invalid'),desc:$('profile-self-pin').getAttribute('aria-describedby')};
  $('profile-self-confirm').value='1111';$('profile-self-confirm').dispatchEvent(new Event('input',{bubbles:true}));
  result.selfClear=[$('profile-self-pin'),$('profile-self-confirm')].map(el=>el.getAttribute('aria-invalid'));
  document.activeElement.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true,cancelable:true}));
  await waitForUI(()=>!$('profile-self-dialog').open&&document.activeElement?.id==='profile-switcher','my profile closed and focus returned');
  result.selfEscFocus=document.activeElement?.id;

  $('profile-switcher').click();await pause(30);
  $('profile-menu-switch').click();await waitForUI(()=>$('profile-picker').open,'whose shelf picker');
  const jamieTile=$('profile-picker-list').querySelector('.gs-profile-tile[aria-label="Jamie"]');
  result.pickerTileAria={label:jamieTile?.getAttribute('aria-label'),describedRole:$(jamieTile?.getAttribute('aria-describedby'))?.textContent};
  $('profile-picker-close').click();await waitForUI(()=>!$('profile-picker').open,'picker closed');

  const pinPrompt=GameShelfAccess.promptPIN('Jamie',async()=>{throw new Error('Incorrect PIN.');});
  await waitForUI(()=>$('pin-dialog').open,'pin prompt');
  $('pin-entry').value='12';
  $('pin-form').dispatchEvent(new Event('submit',{cancelable:true}));
  await pause(20);
  result.pinFormatErr={invalid:$('pin-entry').getAttribute('aria-invalid'),desc:$('pin-entry').getAttribute('aria-describedby'),status:$('pin-status').textContent,bannerLive:$('notification-banner').getAttribute('aria-live')};
  $('pin-entry').value='1234';$('pin-entry').dispatchEvent(new Event('input',{bubbles:true}));
  result.pinInputClear={invalid:$('pin-entry').getAttribute('aria-invalid'),desc:$('pin-entry').getAttribute('aria-describedby'),status:$('pin-status').textContent};
  $('pin-form').dispatchEvent(new Event('submit',{cancelable:true}));
  await waitForUI(()=>$('pin-status').textContent==='Incorrect PIN.','wrong pin status');
  result.pinWrongErr={invalid:$('pin-entry').getAttribute('aria-invalid'),desc:$('pin-entry').getAttribute('aria-describedby'),status:$('pin-status').textContent};
  $('pin-cancel').click();await pinPrompt;
  result.pinCloseClear={invalid:$('pin-entry').getAttribute('aria-invalid'),desc:$('pin-entry').getAttribute('aria-describedby'),status:$('pin-status').textContent};

  const confirmIds=['role-template-confirm-dialog','profile-remove-dialog','guardian-second-dialog','guardian-last-dialog','profiles-disable-dialog','guardian-unlink-dialog','profile-no-library-dialog','profile-admin-warning','reset-confirm-dialog'];
  result.confirmAria=confirmIds.map(id=>{
   const d=$(id),lb=d.getAttribute('aria-labelledby'),db=d.getAttribute('aria-describedby');
   return {id,lbOk:Boolean(lb&&$(lb)),dbOk:Boolean(db&&$(db))};
  });
 `,{withProfiles:true,configured:false,live:true,motion:0});
 assert.deepEqual(r.wizStep1Err,{invalid:'true',errMsg:'wizard-status',desc:'wizard-status'});
 assert.deepEqual(r.wizStep1Clear,{invalid:null,desc:null});
 assert.deepEqual(r.wizStep3Err,{p1Inv:'true',p1Desc:'wizard-status',p2Inv:'true'});
 assert.deepEqual(r.wizStep3Clear,{p1Inv:null,p2Inv:null});
 assert.deepEqual(r.editRoleGroup,{role:'radiogroup',labelledby:'profile-role-legend'});
 assert.equal(r.editNameInvalid,'true');assert.equal(r.editNameCleared,null);
 assert.deepEqual(r.editMismatch,['true','true']);
 assert.deepEqual(r.editCorrected,[null,null]);
 assert.deepEqual(r.editMismatchAgain,['true','true']);
 assert.deepEqual(r.editReset,[null,null]);
 assert.equal(r.roleNameInvalid,'true');assert.equal(r.roleNameCleared,null);
 assert.equal(r.categoryDashesOk,true);
 assert.equal(r.unavailDivOnly,true);
 assert.equal(r.templateConfirmFocus,'role-template');
 assert.deepEqual(r.selfNameErr,{invalid:'true',desc:'profile-self-status',role:'alert',live:'assertive'});
 assert.deepEqual(r.selfPinErr,{p1Inv:'true',p2Inv:'true',desc:'profile-self-status'});
 assert.deepEqual(r.selfClear,[null,null]);
 assert.equal(r.selfEscFocus,'profile-switcher');
 assert.deepEqual(r.pickerTileAria,{label:'Jamie',describedRole:'Child'});
 assert.deepEqual(r.pinFormatErr,{invalid:'true',desc:'pin-status',status:'Enter a 4-digit PIN.',bannerLive:'assertive'});
 assert.deepEqual(r.pinInputClear,{invalid:null,desc:null,status:''});
 assert.deepEqual(r.pinWrongErr,{invalid:'true',desc:'pin-status',status:'Incorrect PIN.'});
 assert.deepEqual(r.pinCloseClear,{invalid:null,desc:null,status:''});
 for(const c of r.confirmAria)assert.ok(c.lbOk&&c.dbOk,JSON.stringify(c));
});

test('Whose shelf? polish (#234): inline close alignment, Family Controls label, bottom-flush placeholder, balanced even rows, and visible background branding',()=>{
 // 1, 2, 3, 5: inline header actions, Family Controls label, bottom-flush no-photo silhouette across shared surfaces, and visible GameShelf branding
 for(const [width,height] of [[1280,900],[390,844]]){
  const r=fullUI(`
   profileState.enabled=true;
   profileState.profiles=[
    {id:'g1',nickname:'Alex',avatar:'',roles:['administrator'],usesGuardianPIN:true,guardianID:'guardian-1',pinRequired:false,allLibraries:true,allGames:true,preferences:{theme:'classic'}},
    {id:'p1',nickname:'Jamie',avatar:'',roles:['child'],pinRequired:false,allLibraries:true,allGames:true,preferences:{theme:'classic'}}
   ];
   const checkFlush=(frame,svg)=>{
    const fb=frame.getBoundingClientRect(),cs=getComputedStyle(frame),path=svg.querySelector('path'),pb=path.getBoundingClientRect();
    const innerBottom=fb.bottom-(parseFloat(cs.borderBottomWidth)||0);
    const innerLeft=fb.left+(parseFloat(cs.borderLeftWidth)||0),innerRight=fb.right-(parseFloat(cs.borderRightWidth)||0);
    return {
     bottomGap:Number(Math.abs(pb.bottom-innerBottom).toFixed(2)),
     centerDx:Number(Math.abs(((pb.left+pb.right)/2)-((innerLeft+innerRight)/2)).toFixed(2)),
     radius:cs.borderTopLeftRadius
    };
   };
   const checkBrand=()=>{
    const icon=$('gs-logo-icon'),text=$('gs-logo-text'),brand=document.querySelector('.gs-brand'),picker=$('profile-picker');
    const ib=icon.getBoundingClientRect(),tb=text.getBoundingClientRect(),pb=picker.getBoundingClientRect();
    const ics=getComputedStyle(icon),tcs=getComputedStyle(text),bcs=getComputedStyle(brand),bd=getComputedStyle(picker,'::backdrop');
    return {
     iconVis:ics.visibility==='visible'&&Number(ics.opacity)>=0.85&&ib.width>0&&ib.height>0,
     textVis:tcs.visibility==='visible'&&Number(tcs.opacity)===1&&tb.width>0&&tb.height>0&&text.textContent.trim()==='GAMESHELF',
     brandClear:bcs.filter==='none'&&pb.top>=Math.max(ib.bottom,tb.bottom)-1,
     backdropClear:bd.backdropFilter==='none'&&bd.backgroundColor==='rgba(0, 0, 0, 0)'
    };
   };

   // Signed-out required picker: branding visible across themes, backdrop click ignored
   await GameShelfProfiles.initialize();
   await waitForUI(()=>$('profile-picker').open,'required picker');
   await pause(60);
   result.guardianLabel=$('profile-guardian').getAttribute('aria-label');
   result.guardianTooltip=$('profile-guardian').dataset.tooltip;
   result.noLegacyLabel=!/GameShelf Controls/i.test($('profile-picker').innerHTML);
   result.signedOutBrands=[];
   for(const theme of ['classic','light','cartridge','dark','neon','winter']){
    document.documentElement.dataset.theme=theme;
    window.dispatchEvent(new Event('resize'));await pause(20);
    result.signedOutBrands.push({theme,...checkBrand()});
   }
   document.documentElement.dataset.theme='classic';
   window.dispatchEvent(new Event('resize'));await pause(20);
   const reqRect=$('profile-picker').getBoundingClientRect();
   $('profile-picker').dispatchEvent(new PointerEvent('pointerdown',{bubbles:true,clientX:4,clientY:4}));
   $('profile-picker').dispatchEvent(new PointerEvent('pointerup',{bubbles:true,clientX:4,clientY:4}));
   $('profile-picker').dispatchEvent(new MouseEvent('click',{bubbles:true,clientX:4,clientY:4}));
   await pause(40);
   result.requiredStaysOpen=$('profile-picker').open&&reqRect.height>0;

   // Measure bottom-flush default avatar on Whose shelf?
   const pickerTile=$('profile-picker-list').querySelector('.gs-profile-tile');
   result.flushPicker=checkFlush(pickerTile,pickerTile.querySelector('.gs-profile-placeholder svg'));

   // Sign in -> open Switch Profile so #profile-guardian, #profile-sign-out, and #profile-picker-close are all visible
   profileState.active=profileState.profiles[0];
   sessionStorage.setItem('gameshelf:profile-context','g1');
   localStorage.setItem('gameshelf:active-profile','g1');
   localStorage.setItem('gameshelf:theme','classic');
   window.forceProfileNeeded=false;
   $('profile-picker').close();
   await GameShelfProfiles.initialize(true);
   $('profile-switcher').click();
   await waitForUI(()=>!$('profile-menu').classList.contains('hidden'),'profile menu');
   result.flushMenu=checkFlush($('profile-menu-avatar'),$('profile-menu-avatar').querySelector('.gs-profile-placeholder svg'));
   $('profile-menu-switch').click();
   await waitForUI(()=>$('profile-picker').open&&!$('profile-picker-close').hidden,'switch picker');
   await pause(60);
   result.signedInBrand=checkBrand();
   result.headerAlign=[];
   for(const theme of ['classic','light','cartridge','dark','winter']){
    document.documentElement.dataset.theme=theme;await pause(15);
    const g=$('profile-guardian').getBoundingClientRect(),s=$('profile-sign-out').getBoundingClientRect(),c=$('profile-picker-close').getBoundingClientRect();
    const cy=r=>r.top+r.height/2;
    result.headerAlign.push({
     theme,
     inline:getComputedStyle($('profile-picker-close')).position!=='absolute',
     ordered:g.right<=s.left+0.5&&s.right<=c.left+0.5,
     alignedY:Math.abs(cy(g)-cy(s))<=1&&Math.abs(cy(s)-cy(c))<=1,
     sameHeight:Math.abs(g.height-c.height)<=1&&Math.abs(s.height-c.height)<=1
    });
   }
   document.documentElement.dataset.theme='classic';
   // Backdrop stays inert (does not trigger background brand clicks) and inline close button dismisses non-required picker cleanly
   const refreshBefore=requests.filter(req=>req.url.includes('forceRefresh')).length;
   $('profile-picker').dispatchEvent(new PointerEvent('pointerdown',{bubbles:true,clientX:4,clientY:4}));
   $('profile-picker').dispatchEvent(new PointerEvent('pointerup',{bubbles:true,clientX:4,clientY:4}));
   $('profile-picker').dispatchEvent(new MouseEvent('click',{bubbles:true,clientX:4,clientY:4}));
   await pause(30);
   result.backdropInert=$('profile-picker').open&&requests.filter(req=>req.url.includes('forceRefresh')).length===refreshBefore;
   $('profile-picker-close').click();
   await waitForUI(()=>!$('profile-picker').open,'picker closed via inline close');
   result.closeDismissed=!$('profile-picker').open;

   // Shared no-photo avatar surfaces: My Profile, Profile Manager, Edit Profile, Add Profile wizard, Profile Photo picker
   $('profile-switcher').click();await waitForUI(()=>!$('profile-menu').classList.contains('hidden'),'menu for self');
   $('profile-menu-preferences').click();await waitForUI(()=>$('profile-self-dialog').open,'my profile');
   result.flushSelf=checkFlush($('profile-self-photo'),$('profile-self-photo').querySelector('.gs-profile-placeholder svg'));
   $('profile-self-close').click();await waitForUI(()=>!$('profile-self-dialog').open,'my profile closed');

   await GameShelfProfiles.open();await waitForUI(()=>$('profiles-dialog').open,'profile manager');
   const mgrMedia=$('profiles-list').querySelector('.gs-profile-media');
   result.flushManager=checkFlush(mgrMedia,mgrMedia.querySelector('.gs-profile-placeholder svg'));
   $('profiles-list').querySelector('[aria-label="Edit Alex"]').click();
   await waitForUI(()=>$('profile-editor-dialog').open,'edit profile');
   result.flushEditor=checkFlush($('profile-photo'),$('profile-photo').querySelector('.gs-profile-photo-empty svg'));
   $('profile-photo').click();await waitForUI(()=>$('avatar-dialog').open,'avatar dialog');
   result.flushAvatar=checkFlush(document.querySelector('.gs-avatar-preview'),$('avatar-empty').querySelector('svg'));
   $('avatar-close').click();await waitForUI(()=>!$('avatar-dialog').open,'avatar closed');
   $('profile-editor-close').click();await waitForUI(()=>!$('profile-editor-dialog').open,'editor closed');
   $('profile-add').click();await waitForUI(()=>$('profile-wizard-dialog').open,'wizard');
   result.flushWizard=checkFlush($('wizard-photo'),$('wizard-photo').querySelector('.gs-profile-photo-empty svg'));
  `,{withProfiles:true,configured:false,profileNeeded:true,width,height,live:true,motion:0});

  assert.equal(r.guardianLabel,'Family Controls');
  assert.equal(r.guardianTooltip,'Family Controls');
  assert.equal(r.noLegacyLabel,true);
  for(const b of r.signedOutBrands){
   assert.equal(b.iconVis,true,JSON.stringify({width,b}));
   assert.equal(b.textVis,true,JSON.stringify({width,b}));
   assert.equal(b.brandClear,true,JSON.stringify({width,b}));
   assert.equal(b.backdropClear,true,JSON.stringify({width,b}));
  }
  assert.equal(r.requiredStaysOpen,true);
  assert.equal(r.signedInBrand.iconVis,true,JSON.stringify({width,b:r.signedInBrand}));
  assert.equal(r.signedInBrand.textVis,true,JSON.stringify({width,b:r.signedInBrand}));
  assert.equal(r.signedInBrand.brandClear,true,JSON.stringify({width,b:r.signedInBrand}));
  assert.equal(r.signedInBrand.backdropClear,true,JSON.stringify({width,b:r.signedInBrand}));
  assert.equal(r.backdropInert,true);
  assert.equal(r.closeDismissed,true);
  for(const a of r.headerAlign){
   assert.equal(a.inline,true,JSON.stringify({width,a}));
   assert.equal(a.ordered,true,JSON.stringify({width,a}));
   assert.equal(a.alignedY,true,JSON.stringify({width,a}));
   assert.equal(a.sameHeight,true,JSON.stringify({width,a}));
  }
  for(const [name,m] of Object.entries({picker:r.flushPicker,menu:r.flushMenu,self:r.flushSelf,manager:r.flushManager,editor:r.flushEditor,avatar:r.flushAvatar,wizard:r.flushWizard})){
   assert.ok(m.bottomGap<=1.5,JSON.stringify({width,name,m}));
   assert.ok(m.centerDx<=1.5,JSON.stringify({width,name,m}));
   assert.notEqual(m.radius,'0px',JSON.stringify({width,name,m}));
  }
 }

 // 4: Dynamic balanced row layout for even counts > 6 on desktop + narrow viewport safety
 const desktopCases=[[6,6],[7,6],[8,4],[10,5],[12,6],[14,5],[16,4],[18,6],[20,5],[24,6]];
 const desk=fullUI(`
  profileState.enabled=true;
  result.cases=[];
  for(const [count,expected] of ${JSON.stringify(desktopCases)}){
   profileState.profiles=Array.from({length:count},(_,i)=>({id:'p'+i,nickname:'Player '+(i+1),roles:['child'],pinRequired:false}));
   await GameShelfProfiles.initialize(true);
   await waitForUI(()=>$('profile-picker').open&&$('profile-picker-list').children.length===count,'picker '+count);
   await pause(30);
   const dlg=$('profile-picker'),list=$('profile-picker-list'),tiles=[...list.querySelectorAll('.gs-profile-tile')].map(t=>t.getBoundingClientRect());
   const cols=getComputedStyle(list).gridTemplateColumns.split(' ').length;
   let overlap=false;
   for(let i=cols;i<tiles.length;i++){if(tiles[i].top<tiles[i-cols].bottom-1)overlap=true;}
   const db=dlg.getBoundingClientRect(),brand=document.querySelector('.gs-brand').getBoundingClientRect();
   result.cases.push({count,expected,cols,overlap,inBounds:db.left>=-1&&db.right<=innerWidth+1&&db.top>=brand.bottom-1&&db.bottom<=innerHeight+1,overflowX:Math.max(0,Math.round(list.scrollWidth-list.clientWidth))});
  }
 `,{withProfiles:true,configured:false,profileNeeded:true,width:1280,height:900,live:true,motion:0});
 for(const c of desk.cases){
  assert.equal(c.cols,c.expected,JSON.stringify(c));
  assert.equal(c.overlap,false,JSON.stringify(c));
  assert.equal(c.inBounds,true,JSON.stringify(c));
  assert.ok(c.overflowX<=1,JSON.stringify(c));
 }

 for(const [width,height] of [[390,844],[320,480]]){
  const narrow=fullUI(`
   profileState.enabled=true;
   result.cases=[];
   for(const count of [8,10,12,16]){
    profileState.profiles=Array.from({length:count},(_,i)=>({id:'p'+i,nickname:'Player '+(i+1),roles:['child'],pinRequired:false}));
    await GameShelfProfiles.initialize(true);
    await waitForUI(()=>$('profile-picker').open&&$('profile-picker-list').children.length===count,'narrow '+count);
    await pause(30);
    const dlg=$('profile-picker'),list=$('profile-picker-list'),db=dlg.getBoundingClientRect();
    const tiles=[...list.querySelectorAll('.gs-profile-tile')].map(t=>t.getBoundingClientRect());
    const cols=getComputedStyle(list).gridTemplateColumns.split(' ').length;
    result.cases.push({count,cols,inX:db.left>=-1&&db.right<=innerWidth+1,inY:db.top>=-1&&db.bottom<=innerHeight+1,overflowX:Math.max(0,Math.round(dlg.scrollWidth-dlg.clientWidth)),listOverflowX:Math.max(0,Math.round(list.scrollWidth-list.clientWidth)),square:Math.abs(tiles[0].width-tiles[0].height)<=1.5});
   }
  `,{withProfiles:true,configured:false,profileNeeded:true,width,height,live:true,motion:0});
  for(const c of narrow.cases){
   assert.equal(c.inX,true,JSON.stringify({width,height,c}));
   assert.equal(c.inY,true,JSON.stringify({width,height,c}));
   assert.ok(c.overflowX<=1&&c.listOverflowX<=1,JSON.stringify({width,height,c}));
   assert.equal(c.square,true,JSON.stringify({width,height,c}));
  }
 }

 // 5: Short/narrow scaled viewport (320x480 at 125% and 150% UI scale) keeps branding clear and list usable/hit-testable
 const scaledShort=fullUI(`
  profileState.enabled=true;
  profileState.profiles=Array.from({length:8},(_,i)=>({id:'p'+i,nickname:'Player '+(i+1),roles:['child'],pinRequired:false}));
  const themes=['classic','light','dark','retro','neon','cartridge','cosmos','ion','rose','midnight','lattice','rain','storm','autumn','spring','summer','winter'];
  const hitCheck=tile=>{
   tile.scrollIntoView({block:'center'});
   const r=tile.getBoundingClientRect();
   const hit=document.elementFromPoint(r.left+r.width/2,r.top+r.height/2);
   return Boolean(hit&&(hit===tile||tile.contains(hit)));
  };
  result.checks=[];
  for(const pct of [125,150]){
   dynamicScale=false;
   uiScale=pct/100;
   localStorage.setItem('gameshelf:dynamic-scale','0');
   localStorage.setItem('gameshelf:ui-scale',String(uiScale));
   applyUIScale();
   // Signed-out short/scaled branding + list check
   profileState.active=null;
   window.forceProfileNeeded=true;
   await GameShelfProfiles.initialize(true);
   await waitForUI(()=>$('profile-picker').open&&$('profile-picker-list').children.length===8,'signed-out '+pct);
   await pause(30);
   for(const theme of (pct===150?themes:['classic','light','cartridge'])){
    document.documentElement.dataset.theme=theme;
    window.dispatchEvent(new Event('resize'));
    await pause(15);
    const dlg=$('profile-picker'),list=$('profile-picker-list'),db=dlg.getBoundingClientRect();
    const icon=$('gs-logo-icon').getBoundingClientRect(),text=$('gs-logo-text').getBoundingClientRect();
    const tiles=[...list.querySelectorAll('.gs-profile-tile')];
    result.checks.push({
     mode:'signed-out',pct,theme,
     listHeight:list.clientHeight,
     brandClear:db.top>=Math.max(icon.bottom,text.bottom)-1,
     inY:db.bottom<=innerHeight+1,
     overflowX:Math.max(0,Math.round(dlg.scrollWidth-dlg.clientWidth)),
     firstHit:hitCheck(tiles[0]),
     lastHit:hitCheck(tiles[tiles.length-1])
    });
   }
   // Signed-in Switch Profile short/scaled check (all 3 inline header actions visible)
   profileState.active=profileState.profiles[0];
   sessionStorage.setItem('gameshelf:profile-context','p0');
   localStorage.setItem('gameshelf:active-profile','p0');
   window.forceProfileNeeded=false;
   $('profile-picker').close();
   document.documentElement.dataset.theme='classic';
   await GameShelfProfiles.initialize(true);
   await waitForUI(()=>$('profile-picker').open===false,'closed signed-in '+pct);
   $('profile-switcher').click();
   await waitForUI(()=>!$('profile-menu').classList.contains('hidden'),'menu '+pct);
   $('profile-menu-switch').click();
   await waitForUI(()=>$('profile-picker').open&&!$('profile-picker-close').hidden,'switch '+pct);
   await pause(30);
   for(const theme of (pct===150?themes:['classic','light','cartridge'])){
    document.documentElement.dataset.theme=theme;
    window.dispatchEvent(new Event('resize'));
    await pause(15);
    const dlg=$('profile-picker'),list=$('profile-picker-list'),db=dlg.getBoundingClientRect();
    const title=$('profile-picker-title').getBoundingClientRect();
    const g=$('profile-guardian').getBoundingClientRect(),s=$('profile-sign-out').getBoundingClientRect(),c=$('profile-picker-close').getBoundingClientRect();
    const cy=r=>r.top+r.height/2;
    const icon=$('gs-logo-icon').getBoundingClientRect(),text=$('gs-logo-text').getBoundingClientRect();
    const tiles=[...list.querySelectorAll('.gs-profile-tile')];
    result.checks.push({
     mode:'signed-in',pct,theme,
     titleWidth:Math.round(title.width),
     titleHeight:Math.round(title.height),
     listHeight:list.clientHeight,
     actionsInline:g.right<=s.left+0.5&&s.right<=c.left+0.5&&Math.abs(cy(g)-cy(s))<=1&&Math.abs(cy(s)-cy(c))<=1,
     brandClear:db.top>=Math.max(icon.bottom,text.bottom)-1,
     inY:db.bottom<=innerHeight+1,
     overflowX:Math.max(0,Math.round(dlg.scrollWidth-dlg.clientWidth)),
     firstHit:hitCheck(tiles[0]),
     lastHit:hitCheck(tiles[tiles.length-1])
    });
   }
   $('profile-picker-close').click();
   await waitForUI(()=>!$('profile-picker').open,'close switch '+pct);
  }
 `,{withProfiles:true,configured:false,profileNeeded:true,width:320,height:480,live:true,motion:0});
 for(const c of scaledShort.checks){
  assert.ok(c.listHeight>=70,JSON.stringify(c));
  assert.equal(c.brandClear,true,JSON.stringify(c));
  assert.equal(c.inY,true,JSON.stringify(c));
  assert.ok(c.overflowX<=1,JSON.stringify(c));
  assert.equal(c.firstHit,true,JSON.stringify(c));
  assert.equal(c.lastHit,true,JSON.stringify(c));
  if(c.mode==='signed-in'){
   assert.ok(c.titleWidth>=80&&c.titleHeight<=90,JSON.stringify(c));
   assert.equal(c.actionsInline,true,JSON.stringify(c));
  }
 }
});

test('signed-out Whose shelf? shows viewport-sized onboarding game cards behind the picker and hides them once signed in (#237)',()=>{
 for(const [width,height] of [[1280,900],[390,844]]){
  const r=fullUI(`
   profileState.enabled=true;
   profileState.profiles=[
    {id:'g1',nickname:'Alex',avatar:'builtin:ember-knight',roles:['administrator'],usesGuardianPIN:true,guardianID:'guardian-1',pinRequired:false,allLibraries:true,allGames:true,preferences:{theme:'classic'}},
    {id:'p1',nickname:'Jamie',avatar:'builtin:star-pilot',roles:['child'],pinRequired:false,allLibraries:true,allGames:true,preferences:{theme:'classic'}}
   ];
   await GameShelfProfiles.initialize();
   await waitForUI(()=>$('profile-picker').open&&document.body.classList.contains('gs-profile-required'),'signed-out picker');
   await pause(40);
   const layer=document.querySelector('.gs-onboarding-ambient');
   const tiles=[...layer.querySelectorAll('i')];
   const headerBottom=document.querySelector('.gs-header').getBoundingClientRect().bottom;
   const lcs=getComputedStyle(layer);
   result.signedOutDisplay=lcs.display;
   result.pointerEvents=lcs.pointerEvents;
   result.ariaHidden=layer.getAttribute('aria-hidden');
   result.tileCount=tiles.length;
   result.tilesSized=tiles.every(t=>{
    const r=t.getBoundingClientRect(),cs=getComputedStyle(t),before=getComputedStyle(t,'::before');
    return r.width>40&&r.height>60&&Number(cs.opacity)>0&&parseFloat(t.style.top)>0&&(before.backgroundImage.includes('setup-covers.png')||before.backgroundImage.includes('setup-cover-tidebreaker.png'));
   });
   result.clearOfHeader=tiles.every(t=>t.getBoundingClientRect().top>=headerBottom-1);
   result.noOverflowX=document.documentElement.scrollWidth<=innerWidth+1;
   const firstTile=$('profile-picker-list').querySelector('.gs-profile-tile'),ft=firstTile.getBoundingClientRect();
   const hit=document.elementFromPoint(ft.left+ft.width/2,ft.top+ft.height/2);
   result.tileHit=Boolean(hit&&(hit===firstTile||firstTile.contains(hit)));

   result.scales=[];
   for(const scale of [.75,1,1.25,1.5]){
    dynamicScale=false;uiScale=scale;applyUIScale();
    await pause(25);
    const rect=layer.getBoundingClientRect();
    result.scales.push({scale,width:rect.width,height:rect.height,viewport:[innerWidth,innerHeight]});
   }
   uiScale=1;applyUIScale();await pause(20);

   result.themes=[];
   for(const theme of ['classic','light','cartridge','dark','winter']){
    document.documentElement.dataset.theme=theme;await pause(15);
    const rect=layer.getBoundingClientRect();
    result.themes.push({theme,display:getComputedStyle(layer).display,width:Math.round(rect.width),height:Math.round(rect.height)});
   }
   document.documentElement.dataset.theme='classic';

   document.body.classList.add('gs-no-animations');
   result.noAnimDisplay=getComputedStyle(layer).display;
   result.noAnimTile=getComputedStyle(tiles[0]).animationName;
   document.body.classList.remove('gs-no-animations');

   // Sign in -> ambient cards must hide, including when opening Switch Profile
   profileState.active=profileState.profiles[0];
   sessionStorage.setItem('gameshelf:profile-context','g1');
   localStorage.setItem('gameshelf:active-profile','g1');
   localStorage.setItem('gameshelf:theme','classic');
   window.forceProfileNeeded=false;
   $('profile-picker').close();
   await GameShelfProfiles.initialize(true);
   await waitForUI(()=>!document.body.classList.contains('gs-profile-required'),'signed-in state');
   result.signedInDisplay=getComputedStyle(layer).display;
   $('profile-switcher').click();
   await waitForUI(()=>!$('profile-menu').classList.contains('hidden'),'profile menu');
   $('profile-menu-switch').click();
   await waitForUI(()=>$('profile-picker').open&&!$('profile-picker-close').hidden,'switch picker');
   result.switchPickerDisplay=getComputedStyle(layer).display;
   $('profile-picker-close').click();
   await waitForUI(()=>!$('profile-picker').open,'switch picker closed');

   // Disable profiles -> ambient cards remain hidden
   profileState.enabled=false;profileState.active=null;
   await GameShelfProfiles.initialize(true);
   result.disabledDisplay=getComputedStyle(layer).display;
  `,{withProfiles:true,configured:false,profileNeeded:true,width,height,live:true,motion:0});
  assert.equal(r.signedOutDisplay,'block',JSON.stringify({width,r}));
  assert.equal(r.pointerEvents,'none',JSON.stringify({width,r}));
  assert.equal(r.ariaHidden,'true',JSON.stringify({width,r}));
  assert.equal(r.tileCount,10,JSON.stringify({width,r}));
  assert.equal(r.tilesSized,true,JSON.stringify({width,r}));
  assert.equal(r.clearOfHeader,true,JSON.stringify({width,r}));
  assert.equal(r.noOverflowX,true,JSON.stringify({width,r}));
  assert.equal(r.tileHit,true,JSON.stringify({width,r}));
  for(const s of r.scales){
   assert.ok(Math.abs(s.width-s.viewport[0])<2,JSON.stringify({width,s}));
   assert.ok(Math.abs(s.height-s.viewport[1])<2,JSON.stringify({width,s}));
  }
  for(const t of r.themes){
   assert.equal(t.display,'block',JSON.stringify({width,t}));
   assert.ok(Math.abs(t.width-width)<2&&Math.abs(t.height-height)<2,JSON.stringify({width,t}));
  }
  assert.equal(r.noAnimDisplay,'block',JSON.stringify({width,r}));
  assert.equal(r.noAnimTile,'none',JSON.stringify({width,r}));
  assert.equal(r.signedInDisplay,'none',JSON.stringify({width,r}));
  assert.equal(r.switchPickerDisplay,'none',JSON.stringify({width,r}));
  assert.equal(r.disabledDisplay,'none',JSON.stringify({width,r}));
 }
});

test('Manage Roles stays vertically centered inside a block fieldset without boundary shift across viewports and scales (#239)',()=>{
 for(const [width,height] of [[1280,900],[390,844],[320,640]]){
  const r=fullUI(`
   profileState.profiles=[
    {id:'g1',nickname:'Pat',avatar:'builtin:ember-knight',usesGuardianPIN:true,guardianID:'guardian-1',roles:['administrator']},
    {id:'p1',nickname:'Jamie',avatar:'builtin:star-pilot',roles:['child']}
   ];
   await GameShelfProfiles.open();
   await waitForUI(()=>$('profiles-dialog').open,'profiles dialog');
   const opts=$('profiles-options');
   const fs=document.querySelector('.gs-access-managers fieldset');
   const leg=fs.querySelector('legend');
   const profLeg=[...document.querySelectorAll('#profiles-options > fieldset')].find(el=>!el.hidden).querySelector('legend');
   const btn=$('roles-manage');
   result.checks=[];
   for(const scale of ${width>=1280?'[1,1.25,1.5]':'[1,1.25]'}){
    dynamicScale=false;uiScale=scale;applyUIScale();
    await pause(25);
    opts.scrollTop=opts.scrollHeight;
    await pause(25);
    const fsCS=getComputedStyle(fs);
    document.body.classList.remove('gs-no-animations');
    const transitionProps=getComputedStyle(btn).transitionProperty;
    document.body.classList.add('gs-no-animations');
    const btnCS=getComputedStyle(btn);
    const fsR=fs.getBoundingClientRect(),legR=leg.getBoundingClientRect(),profLegR=profLeg.getBoundingClientRect(),btnR=btn.getBoundingClientRect();
    const borderTopY=legR.top+legR.height/2;
    const topGap=(btnR.top-borderTopY)/scale;
    const bottomGap=(fsR.bottom-btnR.bottom)/scale;
    const centerDeltaX=Math.abs(((btnR.left+btnR.right)/2)-((fsR.left+fsR.right)/2))/scale;
    btn.focus();
    const focusedFsR=fs.getBoundingClientRect(),focusedBtnR=btn.getBoundingClientRect();
    result.checks.push({
     scale,
     fsDisplay:fsCS.display,
     fsIsolation:fsCS.isolation,
     transitionProps,
     transform:btnCS.transform,
     btnH:btnR.height/scale,
     topGap,bottomGap,
     centerDeltaY:Math.abs(topGap-bottomGap),
     centerDeltaX,
     belowLegend:(btnR.top-legR.bottom)/scale,
     legendLeftDelta:Math.abs(legR.left-profLegR.left)/scale,
     insideFs:btnR.left>=fsR.left&&btnR.right<=fsR.right&&btnR.top>=fsR.top&&btnR.bottom<=fsR.bottom,
     focusStable:Math.abs(focusedFsR.height-fsR.height)<0.5&&Math.abs(focusedBtnR.top-btnR.top)<0.5,
     focusOutlineWidth:parseFloat(getComputedStyle(btn).outlineWidth)||0
    });
   }
  `,{withProfiles:true,configured:false,width,height,live:true,motion:0});
  for(const c of r.checks){
   assert.equal(c.fsDisplay,'block',JSON.stringify({width,c}));
   assert.equal(c.fsIsolation,'isolate',JSON.stringify({width,c}));
   assert.equal(c.transitionProps.includes('transform'),false,JSON.stringify({width,c}));
   assert.equal(c.transform,'none',JSON.stringify({width,c}));
   assert.ok(c.btnH>=(width<=680?43.5:39.5),JSON.stringify({width,c}));
   assert.ok(c.centerDeltaY<=2.5,JSON.stringify({width,c}));
   assert.ok(c.centerDeltaX<=2,JSON.stringify({width,c}));
   assert.ok(c.belowLegend>=4,JSON.stringify({width,c}));
   assert.ok(c.legendLeftDelta<=1.5,JSON.stringify({width,c}));
   assert.equal(c.insideFs,true,JSON.stringify({width,c}));
   assert.equal(c.focusStable,true,JSON.stringify({width,c}));
  }
 }
});

test('Remove Guardian replacement-role dropdown, selected value, and confirmation readout respect custom role colors (#240)',()=>{
 const r=fullUI(`
  accessState.guardians=[{id:'guardian-1',name:'Pat'},{id:'guardian-2',name:'Alex'}];
  profileState.guardians=accessState.guardians;
  profileState.profiles=[
   {id:'pat',nickname:'Pat',avatar:'builtin:ember-knight',usesGuardianPIN:true,guardianID:'guardian-1',roles:['administrator']},
   {id:'alex',nickname:'Alex',avatar:'builtin:star-pilot',usesGuardianPIN:true,guardianID:'guardian-2',roles:['administrator']}
  ];
  profileState.roles['test-role']={id:'test-role',name:'Test Role',color:'#a855f7',template:'child',rules:{}};
  profileState.roles['vip-role']={id:'vip-role',name:'VIP Role',color:'#ec4899',template:'adult',rules:{}};
  await GameShelfProfiles.open();
  await waitForUI(()=>$('profiles-dialog').open,'profiles');
  await GameShelfProfiles.removeGuardian('guardian-1');
  await waitForUI(()=>$('guardian-unlink-dialog').open,'remove guardian dialog');
  const sel=$('guardian-replacement-role');
  result.themes=[];
  for(const theme of ['classic','winter','light','cartridge']){
   document.documentElement.dataset.theme=theme;
   await pause(20);
   GameShelfSelect.open(sel,true);
   await waitForUI(()=>$('gs-select-menu').matches(':popover-open'),'select menu open');
   const items=[...$('gs-select-menu').querySelectorAll('[role="option"]')];
   const testItem=items.find(i=>i.dataset.value==='test-role');
   const vipItem=items.find(i=>i.dataset.value==='vip-role');
   const childItem=items.find(i=>i.dataset.value==='child');
   const adultItem=items.find(i=>i.dataset.value==='adult');
   const testBefore=getComputedStyle(testItem).color;
   const vipBefore=getComputedStyle(vipItem).color;
   const childBefore=getComputedStyle(childItem).color;
   const adultBefore=getComputedStyle(adultItem).color;
   // Highlight Test Role via pointermove and verify it keeps purple instead of accent cyan/gold
   testItem.dispatchEvent(new PointerEvent('pointermove',{bubbles:true}));
   const testHighlighted=testItem.classList.contains('is-highlighted');
   const testHighlightedColor=getComputedStyle(testItem).color;
   testItem.click();
   await waitForUI(()=>!$('gs-select-menu').matches(':popover-open')&&sel.value==='test-role','selected Test Role');
   const ackSpan=$('guardian-unlink-ack-text').querySelector('.gs-assignment-name');
   const ackCS=getComputedStyle(ackSpan);
   const selColor=getComputedStyle(sel).color;
   const ackColor=ackCS.color;
   const borderless=ackCS.backgroundColor==='rgba(0, 0, 0, 0)'&&ackCS.borderTopWidth==='0px';
   // Switch to built-in Adult and verify built-in color returns and custom color clears
   sel.value='adult';sel.dispatchEvent(new Event('change',{bubbles:true}));
   const adultSelColor=getComputedStyle(sel).color;
   const adultAckColor=getComputedStyle($('guardian-unlink-ack-text').querySelector('.gs-assignment-name')).color;
   // Switch to delete and verify role attributes/color clear
   sel.value='delete';sel.dispatchEvent(new Event('change',{bubbles:true}));
   const deleteCleared=!sel.dataset.role&&!sel.dataset.roleColor&&!sel.style.getPropertyValue('--role-color');
   const deleteAckText=$('guardian-unlink-ack-text').textContent;
   result.themes.push({theme,testBefore,vipBefore,childBefore,adultBefore,testHighlighted,testHighlightedColor,selColor,ackColor,borderless,adultSelColor,adultAckColor,deleteCleared,deleteAckText});
  }
  // Complete reassignment to Test Role and verify server request & profile state
  document.documentElement.dataset.theme='winter';
  sel.value='test-role';sel.dispatchEvent(new Event('change',{bubbles:true}));
  result.confirmDisabledBeforeAck=$('guardian-unlink-confirm').disabled;
  $('guardian-unlink-ack').click();
  result.confirmEnabledAfterAck=!$('guardian-unlink-confirm').disabled;
  $('guardian-unlink-confirm').click();
  await waitForUI(()=>!$('guardian-unlink-dialog').open,'guardian removed');
  result.deleteRequest=requests.find(x=>x.method==='DELETE'&&x.url.startsWith('/api/access'));
  result.patAfter=profileState.profiles.find(p=>p.id==='pat');
 `,{withProfiles:true,configured:false,live:true,motion:0});
 for(const t of r.themes){
  assert.equal(t.testBefore,'rgb(168, 85, 247)',JSON.stringify(t));
  assert.equal(t.vipBefore,'rgb(236, 72, 153)',JSON.stringify(t));
  assert.equal(t.testHighlighted,true,JSON.stringify(t));
  assert.equal(t.testHighlightedColor,'rgb(168, 85, 247)',JSON.stringify(t));
  assert.equal(t.selColor,'rgb(168, 85, 247)',JSON.stringify(t));
  assert.equal(t.ackColor,'rgb(168, 85, 247)',JSON.stringify(t));
  assert.equal(t.borderless,true,JSON.stringify(t));
  const lightTheme=t.theme==='light'||t.theme==='cartridge';
  assert.equal(t.childBefore,lightTheme?'rgb(17, 100, 57)':'rgb(100, 213, 138)',JSON.stringify(t));
  assert.equal(t.adultBefore,lightTheme?'rgb(27, 87, 143)':'rgb(112, 184, 255)',JSON.stringify(t));
  assert.equal(t.adultSelColor,t.adultBefore,JSON.stringify(t));
  assert.equal(t.adultAckColor,t.adultBefore,JSON.stringify(t));
  assert.equal(t.deleteCleared,true,JSON.stringify(t));
  assert.match(t.deleteAckText,/will be deleted/i,JSON.stringify(t));
 }
 assert.equal(r.confirmDisabledBeforeAck,true);
 assert.equal(r.confirmEnabledAfterAck,true);
 assert.ok(r.deleteRequest?.url.includes('role=test-role'),JSON.stringify(r.deleteRequest));
 assert.deepEqual(r.patAfter?.roles,['test-role']);
 assert.equal(r.patAfter?.usesGuardianPIN,false);
});
