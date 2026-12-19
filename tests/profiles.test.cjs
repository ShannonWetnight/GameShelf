const test=require('node:test'),assert=require('node:assert/strict');
const {fullUI}=require('./browser-fixture.cjs');

test('profile management creates personal shelves via walkthrough and edits library and game choices in Profile Manager',()=>{
 const r=fullUI(`
 await GameShelfProfiles.open();await waitForUI(()=>$('profiles-dialog').open,'Profile Manager');result.manager=$('profiles-dialog').open;
 $('profile-add').click();await waitForUI(()=>$('profile-wizard-dialog').open,'Add Profile walkthrough');result.wizard=$('profile-wizard-dialog').open;
 $('wizard-nickname').value='Jamie';$('wizard-next').click();$('wizard-next').click();$('wizard-next').click();
 $('wizard-new-pin').value='2468';$('wizard-confirm-pin').value='2468';
 $('wizard-create').click();await waitForUI(()=>!$('profile-wizard-dialog').open&&profileState.profiles.length===1,'Jamie profile created');result.created=profileState.profiles[0];result.wizardClosed=!$('profile-wizard-dialog').open;
 await waitForUI(()=>$('profiles-list').querySelector('[aria-label="Edit Jamie"]'),'refreshed Jamie tile');
 $('profiles-list').querySelector('[aria-label="Edit Jamie"]').click();await waitForUI(()=>$('profile-editor-dialog').open,'Edit Jamie dialog');result.editor=$('profile-editor-dialog').open;
 $('profile-all-libraries').checked=false;$('profile-all-libraries').dispatchEvent(new Event('change'));
 const library=$('profile-library-choices').querySelector('input');library.checked=true;library.dispatchEvent(new Event('change'));
 $('profile-all-games').checked=false;$('profile-all-games').dispatchEvent(new Event('change'));
 const game=$('profile-game-choices').querySelector('input');game.checked=true;game.dispatchEvent(new Event('change'));
 $('profile-editor-save').click();await waitForUI(()=>!$('profile-editor-dialog').open&&profileState.profiles[0]?.libraries?.includes('library'),'Jamie profile saved');result.saved=profileState.profiles[0];result.closed=!$('profile-editor-dialog').open;result.banner=$('notification-text').textContent;
 `,{withProfiles:true,configured:false,live:true});
 assert.equal(r.manager,true);assert.equal(r.wizard,true);assert.equal(r.wizardClosed,true);assert.equal(r.created.nickname,'Jamie');assert.equal(r.editor,true);assert.equal(r.saved.nickname,'Jamie');assert.deepEqual(r.saved.roles,['child']);assert.deepEqual(r.saved.libraries,['library']);assert.deepEqual(r.saved.games,['game']);assert.equal(r.closed,true);assert.match(r.banner,/profile saved/i);
});
test('family roles can start with a template and customize individual permissions',()=>{
 const r=fullUI(`await GameShelfProfiles.open();$('role-add').click();result.open=$('role-editor-dialog').open;$('role-name').value='Guests';$('role-template').value='adult';$('role-template').dispatchEvent(new Event('change'));$('role-rules').querySelector('[data-action="downloads"] select').value='disable';$('role-editor-save').click();await waitForUI(()=>!$('role-editor-dialog').open&&!!profileState.roles['new-role'],'custom role saved');result.role=profileState.roles['new-role'];`,{withProfiles:true,configured:false});
 assert.equal(r.open,true);assert.equal(r.role.name,'Guests');assert.equal(r.role.rules.downloads.mode,'disable');
});
test('profile picker holds the library closed until a person signs in',()=>{
 const r=fullUI(`result.picker=$('profile-picker').open;result.blocked=document.body.classList.contains('gs-profile-required');result.closeHidden=$('profile-picker-close').hidden;result.catalog=requests.some(item=>item.url==='/api/games');const event=new Event('cancel',{cancelable:true});$('profile-picker').dispatchEvent(event);result.prevented=event.defaultPrevented;await pause(200);result.stillOpen=$('profile-picker').open;`,{withProfiles:true,profileNeeded:true,configured:false});
 assert.equal(r.picker,true);assert.equal(r.blocked,true);assert.equal(r.closeHidden,true);assert.equal(r.catalog,false);assert.equal(r.prevented,true);assert.equal(r.stillOpen,true);
});
test('dynamic resolution defaults and manual scale only commit after release',()=>{
 for(const [width,height,expected]of [[1920,1080,1],[2560,1440,1.25],[3840,2160,1.5],[0,0,1]]){
  const r=fullUI(`result.initial=uiScale;$('dynamic-scale').checked=false;$('dynamic-scale').dispatchEvent(new Event('change'));await pause();$('ui-scale').value='.9';$('ui-scale').dispatchEvent(new Event('input'));result.during=uiScale;$('ui-scale').dispatchEvent(new Event('change'));await pause();result.after=uiScale;`,{screenSize:[width,height]});
  assert.equal(r.initial,expected);assert.equal(r.during,expected);assert.equal(r.after,.9);
 }
});
test('compact settings retain helpful themed descriptions without decorative help marks, and align art tools to the image',()=>{
 const r=fullUI(`$('build-info').click();await pause();$('settings-advanced').click();await pause();result.helpMarks=document.querySelectorAll('#settings-dialog .gs-help-mark').length;result.controlTooltips=document.querySelectorAll('#settings-dialog :is(input,select,button)[data-tooltip]').length;const descriptions=[...document.querySelectorAll('#settings-dialog .gs-settings-option small,#settings-dialog .gs-settings-backup small')];result.descriptors=descriptions.filter(el=>el.getClientRects().length>0).length;result.accessibleHelp=descriptions.length>0&&descriptions.every(el=>el.hidden&&el.id);result.themeHint=$('theme-select').closest('label').querySelector('strong').dataset.tooltip;document.querySelector('.gs-card-info').click();$('edit-game-cover').click();await pause();const dlg=$('cover-editor-dialog').getBoundingClientRect(),image=$('cover-preview').getBoundingClientRect(),zoom=$('cover-zoom').getBoundingClientRect(),tilt=$('cover-tilt').getBoundingClientRect();result.bounded=Math.abs((image.left+image.right)/2-(dlg.left+dlg.right)/2)<=2&&zoom.top>=image.bottom-1&&tilt.top>=zoom.bottom-1&&Math.abs(zoom.left-tilt.left)<1&&tilt.right<=dlg.right+1;result.title=$('cover-editor-title').textContent;result.ellipsis=getComputedStyle($('cover-editor-title')).textOverflow;result.fileTooltip=$('restore-browse').dataset.tooltip||'';result.fileCursor=getComputedStyle($('restore-file-name')).cursor;`);
 assert.equal(r.helpMarks,0);assert.equal(r.controlTooltips,0);assert.equal(r.descriptors,0);assert.equal(r.accessibleHelp,true);assert.match(r.themeHint,/device/);assert.equal(r.bounded,true);assert.equal(r.title,'Family Game');assert.equal(r.ellipsis,'ellipsis');assert.equal(r.fileTooltip,'');assert.equal(r.fileCursor,'default');
});
test('Family Controls keep PIN editing out of requirements and prevent PIN policies without a PIN',()=>{
 const r=fullUI(`$('build-info').click();$('settings-advanced').click();$('open-family-controls').click();await pause();openModal($('family-dialog'));result.fieldsHidden=!$('family-dialog').contains($('family-new-pin'));result.admin=document.querySelector('[data-action="admin"] select').value;document.querySelector('[data-action="theme"] select').value='pin';$('family-save').click();await pause();result.banner=$('notification-text').textContent;result.inline=$('family-status').textContent;result.open=$('family-dialog').open;result.noPinSettings=!$('family-open-pin')&&!$('family-remove');result.submenu=$('family-pin-dialog').open;`,{configured:false});
 assert.equal(r.fieldsHidden,true);assert.equal(r.admin,'allow');assert.match(r.banner,/no PIN has been set/);assert.equal(r.inline,'');assert.equal(r.open,true);assert.equal(r.noPinSettings,true);assert.equal(r.submenu,false);
});
test('required Settings and Advanced gates are authorized together for the open menu',()=>{
 const r=fullUI(`settingsLevel='advanced';$('build-info').click();await waitForUI(()=>$('pin-dialog').open,'Settings PIN prompt');result.title=$('pin-title').textContent;$('pin-entry').value='7392';$('pin-form').dispatchEvent(new Event('submit',{cancelable:true}));await waitForUI(()=>$('settings-dialog').open&&!$('pin-dialog').open,'authorized Settings menu');result.settings=$('settings-dialog').open;result.prompt=!$('pin-dialog').open;const inputs=requests.filter(x=>x.url==='/api/access/unlock').map(x=>JSON.parse(x.body));result.actions=inputs[0].actions;$('show-game-titles').click();await pause();result.noPrompt=!$('pin-dialog').open;result.unlocks=requests.filter(x=>x.url==='/api/access/unlock').length;`,{rules:{settings:{mode:'pin'},advanced:{mode:'pin'}}});
 assert.equal(r.title,'Guardian PIN Required');assert.equal(r.settings,true);assert.equal(r.prompt,true);assert.ok(r.actions.includes('settings')&&r.actions.includes('advanced'));assert.equal(r.noPrompt,true);assert.equal(r.unlocks,1);
});

test('Family Controls column labels center over their corresponding controls',()=>{
 const r=fullUI(`$('build-info').click();$('settings-advanced').click();$('open-family-controls').click();await pause();const header=[...document.querySelectorAll('.gs-family-table-head strong')],row=[...document.querySelector('.gs-family-rule').children];const center=node=>{const rect=node.getBoundingClientRect();return rect.left+rect.width/2;};result.gaps=header.slice(1).map((node,i)=>Math.abs(center(node)-center(row[i+1])));`,{configured:false});
 assert.ok(r.gaps.every(gap=>gap<2),JSON.stringify(r));
});

test('a fresh restore with locked menus offers PIN creation without opening those menus',()=>{
 const r=fullUI(`$('build-info').click();await pause(100);result.settings=$('settings-dialog').open;result.family=$('family-controls-dialog').open;result.create=$('family-pin-dialog').open;`,{configured:false,rules:{settings:{mode:'pin'}}});
 assert.equal(r.settings,false);assert.equal(r.family,true);assert.equal(r.create,true);
});

test('#profile-guardian handles repeated clicks, closing animations, and PIN cancel/approve across motion speeds',()=>{
 for(const motion of [0,1.1,0.5]){
  const r=fullUI(`
   result.bootVersionRequests=requests.filter(item=>item.url==='/api/version').length;
   const errors=[];
   addEventListener('error',e=>errors.push(e.message||'error'));
   addEventListener('unhandledrejection',e=>errors.push(String(e.reason)));
   const originalRaw=GameShelfHTTP.raw.bind(GameShelfHTTP);
   GameShelfHTTP.raw=async(input,init)=>{
    const url=typeof input==='string'?input:input?.url||'';
    if(url.includes('/api/access/leave'))await pause(35);
    return originalRaw(input,init);
   };
   // Enforce server-like admin gating on GET /api/access?manage=1 and network delay on enter.
   GameShelfHTTP.use({
    name:'test-manage-delay',
    async prepare(ctx){
     if(ctx.pathname==='/api/access/enter'&&ctx.attempt===0)await pause(20);
    },
    async after(ctx,res){
     if(ctx.rawUrl==='/api/access?manage=1'&&res.ok){
      const leaseHeader=ctx.getHeader('X-GameShelf-Menu');
      const hasLease=leaseHeader&&mockLease&&leaseHeader===mockLease.lease&&mockLease.gates?.admin;
      const hasGrant=Date.parse(accessState.grants.admin||'')>Date.now();
      if(!hasLease&&!hasGrant)return new Response(JSON.stringify({code:'pin_required',actions:['admin'],message:'Enter PIN to continue.'}),{status:423,headers:{'Content-Type':'application/json'}});
     }
    }
   });
   await waitForUI(()=>$('profile-picker').open,'required picker open');
   result.pickerOpen=$('profile-picker').open;
   // 1. Rapid double-click on #profile-guardian deduplicates cleanly into one PIN prompt.
   const entersBefore=requests.filter(item=>item.url==='/api/access/enter').length;
   $('profile-guardian').click();
   $('profile-guardian').click();
   await waitForUI(()=>$('pin-dialog').open&&!$('pin-dialog').dataset.closing,'PIN prompt after double click');
   await pause(50);
   result.doubleClickEnters=requests.filter(item=>item.url==='/api/access/enter').length-entersBefore;
   // 2. Cancel PIN prompt and immediately click #profile-guardian during closing animation.
   $('pin-cancel').click();
   if(${motion}>0){await pause(20);}
   $('profile-guardian').click();
   await waitForUI(()=>$('pin-dialog').open&&!$('pin-dialog').dataset.closing,'reopened PIN prompt');
   result.reopenedPin=$('pin-dialog').open&&!$('pin-dialog').dataset.closing;
   // 3. Approve PIN and verify Family Controls opens cleanly.
   $('pin-entry').value='7392';
   $('pin-form').requestSubmit();
   await waitForUI(()=>$('family-controls-dialog').open&&!$('family-controls-dialog').dataset.closing,'Family Controls opened');
   result.familyOpened=$('family-controls-dialog').open;
   // 4. Immediately trigger a fresh PIN prompt while #pin-dialog may still be closing beneath #family-controls-dialog.
   const freshPromise=GameShelfAccess.ask(['admin'],true);
   await waitForUI(()=>$('pin-dialog').open&&!$('pin-dialog').dataset.closing,'nested PIN prompt promoted above Family Controls');
   const topMost=[...document.querySelectorAll('dialog[open]')].filter(d=>!d.dataset.closing);
   result.nestedPinTop=$('pin-dialog').open&&$('pin-dialog').matches(':modal')&&topMost.includes($('pin-dialog'));
   $('pin-cancel').click();
   result.nestedCancelled=(await freshPromise)===false;
   await waitForUI(()=>!$('pin-dialog').open,'nested PIN closed');
   // 5. Close Family Controls and immediately click #profile-guardian mid-close (tests leave/enter serialization).
   $('family-controls-close').click();
   if(${motion}>0){await pause(25);}
   $('profile-guardian').click();
   await waitForUI(()=>$('pin-dialog').open&&!$('pin-dialog').dataset.closing,'PIN prompt after mid-close reclick');
   $('pin-entry').value='7392';
   $('pin-form').requestSubmit();
   await waitForUI(()=>$('family-controls-dialog').open&&!$('family-controls-dialog').dataset.closing,'Family Controls reopened cleanly');
   result.reopenedFamily=$('family-controls-dialog').open&&!$('family-controls-dialog').dataset.closing;
   // 6. Close Family Controls and ensure picker remains open and interactive.
   await waitForClose($('family-controls-dialog'),()=>$('family-controls-close').click(),'Family Controls closed');
   result.pickerStillOpen=$('profile-picker').open&&!$('profile-picker').dataset.closing;
   result.errors=errors;
   result.errorToast=$('notification-banner').classList.contains('gs-notification-error')&&!$('notification-banner').hidden?$('notification-text').textContent:'';
  `,{withProfiles:true,profileNeeded:true,configured:true,motion,live:true});
  assert.equal(r.bootVersionRequests,0,`motion=${motion}: signed-out boot should not fetch /api/version`);
  assert.equal(r.pickerOpen,true,`motion=${motion}`);
  assert.equal(r.doubleClickEnters,1,`motion=${motion}: double-click should deduplicate enter requests`);
  assert.equal(r.reopenedPin,true,`motion=${motion}: cancel+reclick should reopen PIN cleanly`);
  assert.equal(r.familyOpened,true,`motion=${motion}: approving PIN should open Family Controls`);
  assert.equal(r.nestedPinTop,true,`motion=${motion}: nested PIN prompt should open above Family Controls`);
  assert.equal(r.nestedCancelled,true,`motion=${motion}`);
  assert.equal(r.reopenedFamily,true,`motion=${motion}: mid-close reclick should reopen Family Controls without 423 or InvalidStateError`);
  assert.equal(r.pickerStillOpen,true,`motion=${motion}: picker should stay usable after closing Family Controls`);
  assert.deepEqual(r.errors,[],`motion=${motion}: unexpected runtime errors`);
  assert.equal(r.errorToast,'',`motion=${motion}: unexpected error notification`);
 }
});

test('window focus and visibilitychange never reload or flash the signed-out picker, PIN prompt, or Family Controls, while still reloading on genuine signed-in session loss',()=>{
 const r=fullUI(`
  const loads=Number(sessionStorage.getItem('gs-test-focus-loads')||'0')+1;
  sessionStorage.setItem('gs-test-focus-loads',String(loads));
  if(sessionStorage.getItem('gs-test-expect-reload')==='1'){
   Object.assign(result,JSON.parse(sessionStorage.getItem('gs-test-phase1')||'{}'),{reloadedOnInvalidation:true,finalLoads:loads});
  }else{
   let unloaded=false;
   addEventListener('beforeunload',()=>{unloaded=true;if(sessionStorage.getItem('gs-test-expect-reload')!=='1')sessionStorage.setItem('gs-test-focus-unloaded','1');});
   await waitForUI(()=>$('profile-picker').open,'picker open');
   // 1. Focus/blur/visibilitychange while signed out on "Whose shelf?" must not reload.
   window.dispatchEvent(new Event('blur'));
   document.dispatchEvent(new Event('visibilitychange'));
   window.dispatchEvent(new Event('focus'));
   await pause(120);
   window.dispatchEvent(new Event('focus'));
   await pause(120);
   const pickerAfterFocus=$('profile-picker').open&&!$('profile-picker').dataset.closing;
   // 2. Simultaneous window focus + clicking #profile-guardian (clicking back into an unfocused window on the shield).
   window.dispatchEvent(new Event('focus'));
   $('profile-guardian').click();
   await waitForUI(()=>$('pin-dialog').open&&!$('pin-dialog').dataset.closing,'PIN prompt with simultaneous focus');
   // 3. Focus/blur while PIN prompt is open must keep PIN prompt open and intact.
   window.dispatchEvent(new Event('blur'));
   window.dispatchEvent(new Event('focus'));
   await pause(120);
   const pinAfterFocus=$('pin-dialog').open&&!$('pin-dialog').dataset.closing;
   // 4. Approve PIN, then focus/blur/visibilitychange while Family Controls is open.
   $('pin-entry').value='7392';
   $('pin-form').requestSubmit();
   await waitForUI(()=>$('family-controls-dialog').open&&!$('family-controls-dialog').dataset.closing,'Family Controls open');
   window.dispatchEvent(new Event('blur'));
   document.dispatchEvent(new Event('visibilitychange'));
   window.dispatchEvent(new Event('focus'));
   await pause(120);
   const familyAfterFocus=$('family-controls-dialog').open&&!$('family-controls-dialog').dataset.closing;
   await waitForClose($('family-controls-dialog'),()=>$('family-controls-close').click(),'Family Controls closed');
   const phase1={loads,unloaded:unloaded||sessionStorage.getItem('gs-test-focus-unloaded')==='1',pickerAfterFocus,pinAfterFocus,familyAfterFocus,pickerFinal:$('profile-picker').open&&!$('profile-picker').dataset.closing};
   // 5. Genuine signed-in -> signed-out transition on window focus must still reload.
   profileState.profiles=[{id:'p-adult',nickname:'Alex',roles:['adult'],pinRequired:true,hasSavedPIN:true,allLibraries:true,allGames:true,preferences:{}}];
   profileState.active=profileState.profiles[0];
   window.forceProfileNeeded=false;
   sessionStorage.setItem('gameshelf:profile-context','p-adult');
   await GameShelfProfiles.initialize(true);
   $('profile-picker').close();
   await waitForUI(()=>!$('profile-picker').open,'picker closed while signed in');
   sessionStorage.setItem('gs-test-phase1',JSON.stringify(phase1));
   sessionStorage.setItem('gs-test-expect-reload','1');
   profileState.active=null;
   window.forceProfileNeeded=true;
   window.dispatchEvent(new Event('focus'));
   await pause(500);
   Object.assign(result,phase1,{reloadedOnInvalidation:false,finalLoads:loads});
  }
 `,{withProfiles:true,profileNeeded:true,configured:true,motion:1.1,live:true});
 assert.equal(r.loads,1);
 assert.equal(r.unloaded,false);
 assert.equal(r.pickerAfterFocus,true);
 assert.equal(r.pinAfterFocus,true);
 assert.equal(r.familyAfterFocus,true);
 assert.equal(r.pickerFinal,true);
 assert.equal(r.reloadedOnInvalidation,true);
 assert.equal(r.finalLoads,2);
});

test('#profile-guardian works from signed-in Switch Profile picker and recovers a closing required picker without getting stuck',()=>{
 const r=fullUI(`
  profileState.profiles=[{id:'p-adult',nickname:'Alex',roles:['adult'],pinRequired:true,hasSavedPIN:true,allLibraries:true,allGames:true,preferences:{}}];
  profileState.active=profileState.profiles[0];
  window.forceProfileNeeded=false;
  sessionStorage.setItem('gameshelf:profile-context','p-adult');
  await GameShelfProfiles.initialize(true);
  await waitForUI(()=>!$('profile-switcher').hidden,'profile switcher visible');
  // Open "Whose shelf?" via profile menu -> Switch Profile while signed in.
  $('profile-switcher').click();
  await waitForUI(()=>!$('profile-menu').classList.contains('hidden'),'profile menu open');
  $('profile-menu-switch').click();
  await waitForUI(()=>$('profile-picker').open&&!$('profile-picker-close').hidden,'signed-in picker open');
  // Click #profile-guardian, cancel PIN, re-click immediately, then approve.
  $('profile-guardian').click();
  await waitForUI(()=>$('pin-dialog').open&&!$('pin-dialog').dataset.closing,'signed-in PIN prompt');
  $('pin-cancel').click();
  await pause(25);
  $('profile-guardian').click();
  await waitForUI(()=>$('pin-dialog').open&&!$('pin-dialog').dataset.closing,'signed-in PIN reopened');
  $('pin-entry').value='7392';
  $('pin-form').requestSubmit();
  await waitForUI(()=>$('family-controls-dialog').open&&!$('family-controls-dialog').dataset.closing,'signed-in Family Controls open');
  result.signedInFamilyOpen=$('family-controls-dialog').open;
  await waitForClose($('family-controls-dialog'),()=>$('family-controls-close').click(),'signed-in Family Controls closed');
  result.signedInPickerRemains=$('profile-picker').open&&!$('profile-picker-close').hidden;
  // Start closing #profile-picker, then require profile immediately mid-close: picker must recover instead of leaving a blank stuck screen.
  $('profile-picker-close').click();
  await pause(25);
  result.wasClosing=Boolean($('profile-picker').dataset.closing);
  profileState.active=null;
  window.forceProfileNeeded=true;
  await GameShelfProfiles.initialize(true);
  await pause(350);
  result.recoveredPickerOpen=$('profile-picker').open&&!$('profile-picker').dataset.closing;
  result.closeHiddenNow=$('profile-picker-close').hidden;
 `,{withProfiles:true,profileNeeded:false,configured:true,motion:0.5,live:true});
 assert.equal(r.signedInFamilyOpen,true);
 assert.equal(r.signedInPickerRemains,true);
 assert.equal(r.wasClosing,true);
 assert.equal(r.recoveredPickerOpen,true);
 assert.equal(r.closeHiddenNow,true);
});
