const {test}=require('node:test'),assert=require('node:assert/strict');
const {fullUI}=require('./browser-fixture.cjs');

test('disabled family profiles dismiss a stale required picker',()=>{
 const r=fullUI(`await GameShelfProfiles.initialize();result.before=$('profile-picker').open;profileState.enabled=false;await GameShelfProfiles.initialize();result.after=$('profile-picker').open;result.blocked=document.body.classList.contains('gs-profile-required');`,{withProfiles:true,configured:false,profileNeeded:true,live:true});
 assert.equal(r.before,true);assert.equal(r.after,false);assert.equal(r.blocked,false);
});

test('assignment paint controls align with name inputs and cards have no action separator',()=>{
 const r=fullUI(`await GameShelfProfiles.open();$('role-add').click();await waitForUI(()=>$('role-editor-dialog').open,'Add Role dialog');const input=$('role-name').getBoundingClientRect(),paint=$('role-color-field').getBoundingClientRect();result.delta=Math.abs((input.top+input.bottom-paint.top-paint.bottom)/2);result.line=getComputedStyle($('roles-list').querySelector('.gs-profile-row-actions')).borderBottomWidth;`,{withProfiles:true,configured:false,live:true});
 assert.ok(r.delta<1,JSON.stringify(r));assert.equal(r.line,'0px');
});

test('custom roles persist rule controls and keep Wipe fixed to Guardian-only',()=>{
 const r=fullUI(`await GameShelfProfiles.open();$('roles-manage').click();await waitForUI(()=>$('roles-manager-dialog').open,'Roles manager');$('role-add').click();await waitForUI(()=>$('role-editor-dialog').open,'Add Role dialog');$('role-name').value='Club';$('role-template').value='child';$('role-template').dispatchEvent(new Event('change'));const theme=$('role-rules').querySelector('[data-action="theme"]');theme.querySelector('.gs-role-mode').value='disable';theme.querySelector('.gs-role-level').value='advanced';theme.querySelector('.gs-role-visible').checked=false;theme.dispatchEvent(new Event('change',{bubbles:true}));$('role-editor-save').click();await waitForUI(()=>!$('role-editor-dialog').open&&!!profileState.roles['new-role'],'custom role saved');result.saved=profileState.roles['new-role'];$('roles-list').querySelector('[aria-label="Edit Club"]').click();await waitForUI(()=>$('role-editor-dialog').open,'reopened Club role');result.reopened=$('role-rules').querySelector('[data-action="theme"] .gs-role-mode').value;`,{withProfiles:true,configured:false,live:true});
 assert.equal(r.reopened,'disable');assert.deepEqual(r.saved.rules.theme,{mode:'disable',hidden:true,level:'advanced'});assert.equal(r.saved.rules.wipe.mode,'guardian');
});

test('Guardian deletion names the linked profile and requires a separate last-Guardian confirmation',()=>{
 const r=fullUI(`profileState.guardians=[{id:'guardian-1',name:'Pat'}];profileState.profiles=[{id:'pat',nickname:'Pat Guardian',usesGuardianPIN:true,guardianID:'guardian-1',roles:['administrator']}];await GameShelfProfiles.open();await GameShelfProfiles.removeGuardian('guardian-1');await waitForUI(()=>$('guardian-unlink-dialog').open,'Guardian unlink dialog');$('guardian-replacement-role').value='delete';$('guardian-replacement-role').dispatchEvent(new Event('change'));result.option=$('guardian-replacement-role').selectedOptions[0].textContent;result.ack=$('guardian-unlink-ack-text').textContent;$('guardian-unlink-ack').click();$('guardian-unlink-confirm').click();await waitForUI(()=>$('guardian-last-dialog').open,'last Guardian confirmation');result.confirm=$('guardian-last-dialog').open;result.closeGlyph=$('guardian-last-close').textContent;result.noDelete=!requests.some(r=>r.method==='DELETE');$('guardian-last-close').click();result.closedAfterGlyph=!$('guardian-last-dialog').open;result.retained=$('guardian-unlink-dialog').open;`,{withProfiles:true,configured:false,live:true});
 assert.equal(r.option,'None (Delete Guardian Profile)');assert.match(r.ack,/Pat Guardian.*deleted/);assert.equal(r.confirm,true);assert.equal(r.closeGlyph,'×');assert.equal(r.noDelete,true);assert.equal(r.closedAfterGlyph,true);assert.equal(r.retained,true);
});

test('current Guardian PIN field belongs to PIN Settings and color pickers follow theme icons',()=>{
 const r=fullUI(`result.parent=$('family-current-pin').closest('dialog').id;await GameShelfProfiles.open();$('role-add').click();result.items=[];for(const theme of ['classic','light','cartridge','neon']){window.GameShelfTheme.preview(theme);await pause(40);const paint=$('role-color-field'),svg=paint.querySelector('svg'),bounds=svg.getBoundingClientRect();result.items.push({theme,border:getComputedStyle(paint).borderWidth,color:getComputedStyle(svg).color,expected:getComputedStyle($('role-editor-close')).color,square:Math.abs(bounds.width-bounds.height)<1});}`,{withProfiles:true,configured:false,live:true});
 assert.equal(r.parent,'family-pin-dialog');assert.ok(r.items.every(x=>x.border==='0px'&&x.color===x.expected&&x.square),JSON.stringify(r));
});

test('role permission headers, Add Profile walkthrough, and profile editor stay bounded across palettes and widths',()=>{
 for(const width of [320,390,768,1280]){
 const r=fullUI(`profileState.actions={...accessState.actions,...profileState.actions};profileState.profiles=[{id:'jamie',nickname:'Jamie',roles:['child'],pinRequired:false,allLibraries:true,allGames:true}];await GameShelfProfiles.open();result.noGroupControls=!$('groups-manage')&&!$('profile-group-choices')&&!$('profile-inherit-libraries');result.noSeparateGuardians=!$('profiles-pin')&&!$('guardians-dialog');result.items=[];for(const theme of [...$('theme-select').options].map(o=>o.value).filter(t=>!['system','random'].includes(t))){window.GameShelfTheme.preview(theme);$('role-add').click();const area=$('role-rules');area.scrollTop=200;await pause(15);const header=area.querySelector('.gs-role-columns'),rect=header.getBoundingClientRect(),bounds=$('role-editor-dialog').getBoundingClientRect(),hidden=getComputedStyle(header).display==='none';result.items.push({theme,overflow:area.scrollWidth-area.clientWidth,inside:bounds.left>=0&&bounds.right<=innerWidth+1,covered:hidden||header.contains(document.elementFromPoint(rect.left+5,rect.top+2)),sticky:hidden||Math.abs(rect.top-area.getBoundingClientRect().top)<2});$('role-editor-cancel').click();await waitForUI(()=>!$('role-editor-dialog').open,'closed role editor');}$('profile-add').click();await waitForUI(()=>$('profile-wizard-dialog').open,'Add Profile walkthrough');const wb=$('profile-wizard-dialog').getBoundingClientRect();result.wizardInside=wb.left>=0&&wb.right<=innerWidth+1&&wb.top>=0&&wb.bottom<=innerHeight+1;$('wizard-cancel').click();await waitForUI(()=>!$('profile-wizard-dialog').open,'closed walkthrough');$('profiles-list').querySelector('[aria-label="Edit Jamie"]').click();await waitForUI(()=>$('profile-editor-dialog').open,'Edit Jamie dialog');const pb=$('profile-editor-dialog').getBoundingClientRect();result.profileInside=pb.left>=0&&pb.right<=innerWidth+1&&pb.top>=0&&pb.bottom<=innerHeight+1;`,{withProfiles:true,configured:false,width,live:true});
 assert.equal(r.noGroupControls,true);assert.equal(r.noSeparateGuardians,true);assert.equal(r.wizardInside,true,JSON.stringify({width,r}));assert.equal(r.profileInside,true,JSON.stringify({width,r}));
 assert.ok(r.items.every(x=>x.overflow<=1&&x.inside&&x.covered&&x.sticky),JSON.stringify({width,items:r.items.filter(x=>x.overflow>1||!x.inside||!x.covered||!x.sticky)}));
 }
});

test('reset dialogs title roles properly and management lists avoid superfluous remove buttons',()=>{
 const r=fullUI(`
  profileState.profiles=[
   {id:'pat',nickname:'Pat',usesGuardianPIN:true,guardianID:'guardian-1',roles:['administrator']},
   {id:'jamie',nickname:'Jamie',roles:['child']}
  ];
  profileState.roles.club={id:'club',name:'Club',template:'child',rules:{}};
  await GameShelfProfiles.open();
  await waitForUI(()=>$('profiles-dialog').open,'Profile Manager');
  result.noGroups=!$('groups-manage');
  const profileButtons=name=>[...$('profiles-list').querySelectorAll('.gs-profile-entry')].find(el=>el.textContent.includes(name)).querySelectorAll('.gs-profile-row-actions button').length;
  const profileLabels=name=>[...$('profiles-list').querySelectorAll('.gs-profile-entry')].find(el=>el.textContent.includes(name)).querySelectorAll('.gs-profile-row-actions button');
  result.guardianActions=[...profileLabels('Pat')].map(b=>b.getAttribute('aria-label'));
  result.memberActions=[...profileLabels('Jamie')].map(b=>b.getAttribute('aria-label'));
  $('roles-manage').click();
  await waitForUI(()=>$('roles-manager-dialog').open,'Roles manager');
  const roleLabels=name=>[...$('roles-list').querySelectorAll('.gs-profile-row')].find(el=>el.querySelector('.gs-role-badge').textContent===name).querySelectorAll('.gs-profile-row-actions button');
  result.builtinRoleActions=[...roleLabels('Adult')].map(b=>b.getAttribute('aria-label'));
  result.customRoleActions=[...roleLabels('Club')].map(b=>b.getAttribute('aria-label'));
  $('roles-list').querySelector('[aria-label="Edit Adult"]').click();
  await waitForUI(()=>$('role-editor-dialog').open,'Edit Adult role');
  $('role-name').value='Adult Edited';$('role-name').dispatchEvent(new Event('input'));
  $('role-reset').click();
  await waitForUI(()=>$('profile-remove-dialog').open,'Reset Role confirmation');
  result.roleReset={title:$('profile-remove-title').textContent,close:$('profile-remove-close').getAttribute('aria-label'),confirm:$('profile-remove-confirm').textContent};
  $('profile-remove-cancel').click();$('role-editor-cancel').click();$('roles-manager-close').click();
  await waitForUI(()=>!$('roles-manager-dialog').open,'closed Roles manager');
  $('profiles-list').querySelector('[aria-label="Remove Jamie"]').click();
  await waitForUI(()=>$('profile-remove-dialog').open,'Remove Jamie confirmation');
  result.deleteConfirm={title:$('profile-remove-title').textContent,confirm:$('profile-remove-confirm').textContent};
  result.counts=[profileButtons('Pat'),profileButtons('Jamie')];
 `,{withProfiles:true,configured:false,live:true});
 assert.equal(r.noGroups,true);
 assert.deepEqual(r.guardianActions,['Edit Pat','Remove Pat']);
 assert.deepEqual(r.memberActions,['Edit Jamie','Remove Jamie']);
 assert.deepEqual(r.builtinRoleActions,['Edit Adult']);
 assert.deepEqual(r.customRoleActions,['Edit Club','Remove Club']);
 assert.deepEqual(r.roleReset,{title:'Reset Role?',close:'Close Reset Role?',confirm:'Reset'});
 assert.deepEqual(r.deleteConfirm,{title:'Remove Item?',confirm:'Remove'});
});

test('tooltip pointermove short-circuits when idle, coalesces guardian scans, and keeps focus and hover hints',()=>{
 const r=fullUI(`
  const origDocQSA=Document.prototype.querySelectorAll;
  const origElQSA=Element.prototype.querySelectorAll;
  const origGBCR=Element.prototype.getBoundingClientRect;
  let guardianQsa=0,gbcr=0,sectionQsa=0;
  Document.prototype.querySelectorAll=function(sel){if(sel==='[data-guardian-tooltip]')guardianQsa++;return origDocQSA.call(this,sel);};
  Element.prototype.querySelectorAll=function(sel){if(typeof sel==='string'&&sel.includes('gs-settings-section'))sectionQsa++;return origElQSA.call(this,sel);};
  Element.prototype.getBoundingClientRect=function(){gbcr++;return origGBCR.call(this);};

  // Large grid render should not wake sections.js
  const frag=document.createDocumentFragment();
  for(let i=0;i<60;i++){const card=document.createElement('article');card.className='gs-card';card.textContent='G'+i;frag.append(card);}
  $('games-container').append(frag);await pause(30);
  result.sectionQsaOnGrid=sectionQsa;

  // Idle pointermove with 0 guardian targets: O(1) fast path
  guardianQsa=0;gbcr=0;
  for(let i=0;i<40;i++)document.dispatchEvent(new PointerEvent('pointermove',{bubbles:true,clientX:10+i,clientY:10+i}));
  await pause(30);
  result.idle={guardianQsa,gbcr};

  // Dynamic guardian target: leading + trailing coalescing without document.querySelectorAll
  const locked=document.createElement('button');
  locked.textContent='Locked';locked.style.cssText='position:fixed;left:40px;top:40px;width:80px;height:32px;';
  locked.dataset.guardianTooltip='Locked by Guardian';
  document.body.append(locked);
  const rect=origGBCR.call(locked);
  guardianQsa=0;gbcr=0;
  for(let i=0;i<40;i++)document.dispatchEvent(new PointerEvent('pointermove',{bubbles:true,clientX:rect.left+10,clientY:rect.top+10}));
  await pause(220);
  result.active={guardianQsa,gbcr,open:$('app-tooltip').matches(':popover-open'),text:$('app-tooltip').textContent};

  // Moving away hides guardian tooltip
  document.dispatchEvent(new PointerEvent('pointermove',{bubbles:true,clientX:rect.right+200,clientY:rect.bottom+200}));
  await pause(40);
  result.hiddenAfterLeave=!$('app-tooltip').matches(':popover-open');
  locked.remove();

  // Focus & Escape behavior preserved on regular tooltip target
  const focusBtn=document.createElement('button');
  focusBtn.textContent='Focus hint';focusBtn.style.cssText='position:fixed;left:40px;top:100px;';focusBtn.dataset.tooltip='Keyboard description';
  document.body.append(focusBtn);await pause(20);
  const describedId=focusBtn.getAttribute('aria-describedby');
  result.describedText=describedId?$(describedId)?.textContent:'';
  focusBtn.focus({preventScroll:true});await pause(220);
  result.focusOpen=$('app-tooltip').matches(':popover-open')&&$('app-tooltip').textContent==='Keyboard description';
  document.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true}));
  result.escapeClosed=!$('app-tooltip').matches(':popover-open');
  focusBtn.remove();await pause(30);
  result.cleanedUp=describedId?!$(describedId):false;
  const wrapper=document.createElement('div');
  wrapper.innerHTML='<dialog id="wrapped-dynamic-dialog"></dialog>';
  document.body.append(wrapper);await pause(30);
  const section=document.createElement('section');
  section.className='gs-settings-section';section.innerHTML='<h3>Dynamic section</h3><button>Keep control</button>';
  wrapper.querySelector('dialog').append(section);await pause(30);
  result.wrappedDialogEnhanced=!!wrapper.querySelector('fieldset.gs-settings-section > legend');
  wrapper.remove();
 `,{configured:false,live:true});
 assert.equal(r.sectionQsaOnGrid,0);
 assert.deepEqual(r.idle,{guardianQsa:0,gbcr:0});
 assert.equal(r.active.guardianQsa,0);
 assert.ok(r.active.gbcr<=10,JSON.stringify(r.active));
 assert.equal(r.active.open,true);
 assert.equal(r.active.text,'Locked by Guardian');
 assert.equal(r.hiddenAfterLeave,true);
 assert.equal(r.describedText,'Keyboard description');
 assert.equal(r.focusOpen,true);
 assert.equal(r.escapeClosed,true);
 assert.equal(r.cleanedUp,true);
 assert.equal(r.wrappedDialogEnhanced,true);
});

test('export, restore, and wipe stay Guardian-locked in role/family editors and disable-profiles warnings disclose unrestricted access',()=>{
 const r=fullUI(`
  accessState.actions={...accessState.actions,export:'Export Data',restore:'Restore Data'};
  accessState.groups={...accessState.groups,export:'Data and Diagnostics',restore:'Data and Diagnostics',wipe:'Data and Diagnostics'};
  accessState.grants.admin=new Date(Date.now()+60000).toISOString();
  profileState.guardians=[{id:'guardian-1',name:'Pat'}];
  profileState.profiles=[{id:'pat',nickname:'Pat Guardian',usesGuardianPIN:true,guardianID:'guardian-1',roles:['administrator']}];
  await GameShelfAccess.refresh();
  GameShelfAccess.enter=async()=>true;
  await GameShelfProfiles.open();
  $('roles-manage').click();await waitForUI(()=>$('roles-manager-dialog').open,'Roles manager');
  $('roles-list').querySelector('[aria-label="Edit Adult"]').click();await waitForUI(()=>$('role-editor-dialog').open,'Edit Adult role');
  const opts=action=>[...$('role-rules').querySelector('[data-action="'+action+'"] .gs-role-mode').options].map(o=>o.value);
  result.adultExport={value:$('role-rules').querySelector('[data-action="export"] .gs-role-mode').value,options:opts('export')};
  result.adultRestore={value:$('role-rules').querySelector('[data-action="restore"] .gs-role-mode').value,options:opts('restore')};
  result.adultWipe={value:$('role-rules').querySelector('[data-action="wipe"] .gs-role-mode').value,disabled:$('role-rules').querySelector('[data-action="wipe"] .gs-role-mode').disabled};
  $('role-editor-cancel').click();$('roles-manager-close').click();
  await GameShelfProfiles.removeGuardian('guardian-1');
  await waitForUI(()=>$('guardian-unlink-dialog').open,'last Guardian unlink');
  result.unlinkWarning=$('guardian-unlink-description').textContent;
  $('guardian-unlink-ack').click();$('guardian-unlink-confirm').click();
  await waitForUI(()=>$('guardian-last-dialog').open,'last Guardian final confirm');
  result.lastWarning=$('guardian-last-dialog').textContent;
  $('guardian-last-cancel').click();$('guardian-unlink-cancel').click();$('profiles-close').click();
  await GameShelfAccess.openFamily();
  await waitForUI(()=>$('family-controls-dialog').open,'Family Controls');
  $('family-configure').click();await waitForUI(()=>$('family-dialog').open,'Family rules');
  const famOpts=action=>[...$('family-rules').querySelector('[data-action="'+action+'"] .gs-family-access').options].map(o=>o.value);
  result.familyExport={value:$('family-rules').querySelector('[data-action="export"] .gs-family-access').value,options:famOpts('export')};
  result.familyRestore={value:$('family-rules').querySelector('[data-action="restore"] .gs-family-access').value,options:famOpts('restore')};
  $('family-cancel').click();
  profileState.enabled=false;
  accessState.policy.rules={export:{mode:'guardian'},restore:{mode:'guardian'},wipe:{mode:'guardian'}};
  await GameShelfProfiles.initialize(true);await GameShelfAccess.refresh();
  result.disabledModes=[GameShelfAccess.mode('export'),GameShelfAccess.mode('restore'),GameShelfAccess.mode('wipe')];
 `,{withProfiles:true,configured:true,profilesEnabled:true,live:true});
 assert.deepEqual(r.adultExport,{value:'guardian',options:['guardian','disable']});
 assert.deepEqual(r.adultRestore,{value:'guardian',options:['guardian','disable']});
 assert.deepEqual(r.adultWipe,{value:'guardian',disabled:true});
 assert.match(r.unlinkWarning,/export, restore, and wipe GameShelf/i);
 assert.match(r.lastWarning,/export, restore, and wipe GameShelf/i);
 assert.deepEqual(r.familyExport,{value:'guardian',options:['guardian','disable']});
 assert.deepEqual(r.familyRestore,{value:'guardian',options:['guardian','disable']});
 assert.deepEqual(r.disabledModes,['allow','allow','allow']);
});

test('issue #249: disabled Family Profiles clear all badges & open Family Controls without PIN; re-enable & two-Guardian Family Controls use Guardian selector; Role Editor enforces Guardian-managed actions',()=>{
 const r=fullUI(`
  accessState.actions={...accessState.actions,admin:'Family Controls',libraryManager:'Library Manager',sources:'Library Sources',storage:'Saved data location',refresh:'Refresh Interval',logging:'Logging configuration',logs:'View and export logs',health:'Configure health monitoring',healthView:'View Library Health',export:'Export Data',restore:'Restore Data',setup:'First-Time Setup',wipe:'Wipe GameShelf',theme:'Theme'};
  accessState.groups={...accessState.groups,admin:'Data and Diagnostics',libraryManager:'Library Manager',sources:'Library Manager',storage:'Library Manager',refresh:'Library Manager',logging:'Data and Diagnostics',logs:'Data and Diagnostics',health:'Library Manager',healthView:'Library Manager',export:'Data and Diagnostics',restore:'Data and Diagnostics',setup:'Data and Diagnostics',wipe:'Data and Diagnostics',theme:'Appearance'};
  accessState.policy.rules={theme:{mode:'pin'},logs:{mode:'guardian'},logging:{mode:'guardian'},sources:{mode:'guardian'},export:{mode:'guardian'},restore:{mode:'guardian'},wipe:{mode:'guardian'}};
  accessState.guardians=[
   {id:'guardian-1',name:'Pat',avatar:'builtin:ember-knight',profileID:'pat',standalone:false},
   {id:'guardian-2',name:'Sam',avatar:'builtin:star-pilot',profileID:'sam',standalone:false}
  ];
  profileState.guardians=accessState.guardians;
  profileState.profiles=[
   {id:'pat',nickname:'Pat',usesGuardianPIN:true,guardianID:'guardian-1',avatar:'builtin:ember-knight',roles:['administrator'],pinRequired:true},
   {id:'sam',nickname:'Sam',usesGuardianPIN:true,guardianID:'guardian-2',avatar:'builtin:star-pilot',roles:['administrator'],pinRequired:true,hidden:true}
  ];
  window.mockGuardianPins={'guardian-1':'7392','guardian-2':'8642'};

  // 1) Disabled Family Profiles: zero lock badges in Settings, Family Controls opens without PIN.
  await GameShelfProfiles.initialize(true);
  await GameShelfAccess.refresh();
  $('build-info').click();await waitForUI(()=>$('settings-dialog').open,'settings open');
  $('settings-advanced').click();await pause(30);
  result.disabledLockBadges=$('settings-dialog').querySelectorAll('.gs-access-locked,.gs-access-guardian-locked').length;
  $('open-family-controls').click();await waitForUI(()=>$('family-controls-dialog').open,'Family Controls open without PIN');
  result.noPinOnDisabledOpen=!$('pin-dialog').open&&!$('guardian-picker').open;

  // 2) Toggling Enable family profiles ON with 2 Guardians opens Guardian-filtered Whose shelf? picker with explainer.
  $('profiles-enabled').click();
  await waitForUI(()=>$('guardian-picker').open,'Guardian picker for re-enable');
  result.picker={
   title:$('guardian-picker-title').textContent,
   explainer:$('guardian-picker-explainer').textContent,
   tiles:[...$('guardian-picker-list').querySelectorAll('button')].map(b=>b.dataset.guardianId)
  };
  // Cancel leaves Family Profiles disabled.
  $('guardian-picker-close').click();
  await waitForUI(()=>!$('guardian-picker').open&&!$('profiles-enabled').disabled,'cancelled re-enable');
  result.cancelledStillOff=!profileState.enabled&&!$('profiles-enabled').checked;

  // Re-toggle ON, choose Guardian 2 (Sam, even though hidden!), enter Sam's PIN 8642 -> re-enabled and Sam signed in.
  $('profiles-enabled').click();
  await waitForUI(()=>$('guardian-picker').open,'Guardian picker reopen');
  $('guardian-picker-list').querySelector('[data-guardian-id="guardian-2"]').click();
  await waitForUI(()=>$('pin-dialog').open,'Guardian 2 PIN dialog');
  result.g2Pin={
   title:$('pin-title').textContent,
   actorName:$('pin-actor-name').textContent,
   explainer:$('pin-explainer').textContent
  };
  $('pin-entry').value='8642';
  $('pin-form').dispatchEvent(new Event('submit',{cancelable:true}));
  await waitForUI(()=>profileState.enabled&&!$('profiles-enabled').disabled,'re-enabled by Guardian 2');
  const unlockReq=requests.filter(x=>x.url==='/api/access/unlock').map(x=>JSON.parse(x.body)).at(-1);
  result.reenabled={enabled:profileState.enabled,guardianID:unlockReq?.guardianID,activeId:profileState.active?.id};

  // 3) Settings overview shows Guardian PIN badges on Family Controls, Application Logs, Export, etc., vs PIN badge on personal theme rule.
  $('family-controls-close').click();
  await waitForUI(()=>!$('family-controls-dialog').open,'closed family controls');
  accessState.grants={};
  await GameShelfAccess.applyLease(null);
  const fcRow=$('open-family-controls').closest('.gs-settings-backup');
  const logsRow=$('logs-setting');
  const themeRow=$('theme-select').closest('.gs-theme-option,.gs-settings-option');
  result.badges={
   familyGuardian:fcRow.classList.contains('gs-access-guardian-locked'),
   logsGuardian:logsRow.classList.contains('gs-access-guardian-locked'),
   themePin:themeRow.classList.contains('gs-access-locked')&&!themeRow.classList.contains('gs-access-guardian-locked')
  };
  $('settings-close').click();await waitForUI(()=>!$('settings-dialog').open,'closed settings');

  // 4) Role Editor enforces canonical guardianManagedActions on non-Guardian roles (Adult cannot set Allow or Require PIN).
  profileState.actions=accessState.actions;
  profileState.groups=accessState.groups;
  GameShelfAccess.enter=async()=>true;
  await GameShelfProfiles.open();
  await waitForUI(()=>$('profiles-dialog').open,'Profile Manager');
  $('roles-manage').click();await waitForUI(()=>$('roles-manager-dialog').open,'Roles manager');
  $('roles-list').querySelector('[aria-label="Edit Adult"]').click();await waitForUI(()=>$('role-editor-dialog').open,'Edit Adult');
  result.roleOptions={};
  for(const act of ['admin','libraryManager','sources','storage','refresh','health','healthView','logging','logs','setup','export','restore']){
   result.roleOptions[act]=[...$('role-rules').querySelector('[data-action="'+act+'"] .gs-role-mode').options].map(o=>o.value);
  }
  result.themeOptions=[...$('role-rules').querySelector('[data-action="theme"] .gs-role-mode').options].map(o=>o.value);
 `,{withProfiles:true,configured:true,profilesEnabled:false,live:true});
 assert.equal(r.disabledLockBadges,0);
 assert.equal(r.noPinOnDisabledOpen,true);
 assert.equal(r.picker.title,'Guardian PIN Required');
 assert.match(r.picker.explainer,/Guardian.*re-enable Family Profiles/i);
 assert.deepEqual(r.picker.tiles,['guardian-1','guardian-2']);
 assert.equal(r.cancelledStillOff,true);
 assert.equal(r.g2Pin.title,'Guardian PIN Required');
 assert.equal(r.g2Pin.actorName,'Sam');
 assert.match(r.g2Pin.explainer,/re-enable Family Profiles/i);
 assert.deepEqual(r.reenabled,{enabled:true,guardianID:'guardian-2',activeId:'sam'});
 assert.deepEqual(r.badges,{familyGuardian:true,logsGuardian:true,themePin:true});
 for(const act of ['admin','libraryManager','sources','storage','refresh','health','healthView','logging','logs','setup','export','restore']){
  assert.deepEqual(r.roleOptions[act],['guardian','disable'],act);
 }
 assert.deepEqual(r.themeOptions,['allow','pin','guardian','disable']);
});

test('issue #249 follow-up: Guardian shield icon on settings, Guardian auth skip when logged in, role glow, stacked modal tooltip isolation, and disabled-profiles export/warning',()=>{
 const r=fullUI(`
  profileState.hasProfileData=true;
  accessState.guardians=[
   {id:'guardian-1',name:'Pat',avatar:'builtin:ember-knight',profileID:'pat',standalone:false},
   {id:'guardian-2',name:'Sam',avatar:'builtin:star-pilot',profileID:'sam',standalone:false}
  ];
  profileState.guardians=accessState.guardians;
  profileState.profiles=[
   {id:'pat',nickname:'Pat',usesGuardianPIN:true,guardianID:'guardian-1',avatar:'builtin:ember-knight',roles:['administrator'],pinRequired:true},
   {id:'sam',nickname:'Sam',usesGuardianPIN:true,guardianID:'guardian-2',avatar:'builtin:star-pilot',roles:['administrator'],pinRequired:true},
   {id:'alex',nickname:'Alex',usesGuardianPIN:false,avatar:'builtin:kid-robot-builder',roles:['adult'],pinRequired:true}
  ];
  window.mockGuardianPins={'guardian-1':'7392','guardian-2':'8642'};

  // 1) Disabled Family Profiles with configured Guardians: Export Data hides saved profile export & shows notice; disable warning lists all open-shelf actions.
  await GameShelfProfiles.initialize(true);
  await GameShelfAccess.refresh();
  $('build-info').click();await waitForUI(()=>$('settings-dialog').open,'settings open');
  $('export-library-data').click();await waitForUI(()=>$('export-dialog').open,'export dialog disabled profiles');
  result.disabledExport={
   optionsHidden:$('export-profile-options').hidden,
   noteVisible:!$('export-profiles-disabled-note').hidden,
   profilesChecked:$('export-profiles').checked
  };
  $('export-close').click();await waitForUI(()=>!$('export-dialog').open,'export closed');
  result.disableWarningText=$('profiles-disable-description').textContent;

  // 2) Stacked modal tooltip isolation: hovering over guardian-picker / pin-dialog above family-controls-dialog never triggers hidden disabled-row tooltip.
  $('settings-advanced').click();await pause(20);
  $('open-family-controls').click();await waitForUI(()=>$('family-controls-dialog').open,'family controls open');
  const manageRow=$('family-open-profiles').closest('.gs-settings-backup');
  const mr=manageRow.getBoundingClientRect();
  $('profiles-enabled').click();
  await waitForUI(()=>$('guardian-picker').open,'guardian picker open');
  document.dispatchEvent(new PointerEvent('pointermove',{bubbles:true,clientX:mr.left+mr.width/2,clientY:mr.top+mr.height/2}));
  await pause(230);
  result.tooltipOverGuardianPicker=$('app-tooltip')?.matches(':popover-open')||false;

  $('guardian-picker-list').querySelector('[data-guardian-id="guardian-1"]').click();
  await waitForUI(()=>$('pin-dialog').open,'pin dialog open');
  document.dispatchEvent(new PointerEvent('pointermove',{bubbles:true,clientX:mr.left+mr.width/2,clientY:mr.top+mr.height/2}));
  await pause(230);
  const roleEl=$('pin-actor-role');
  const roleStyle=getComputedStyle(roleEl);
  result.pinDialogCheck={
   tooltipLeaked:$('app-tooltip')?.matches(':popover-open')||false,
   roleDataset:roleEl.dataset.role,
   hasShield:!!roleEl.querySelector('.gs-guardian-mark svg'),
   hasGlow:roleStyle.textShadow!=='none',
   roleText:roleEl.textContent.trim()
  };

  // Complete re-enable as Guardian 1 (Pat).
  $('pin-entry').value='7392';
  $('pin-form').dispatchEvent(new Event('submit',{cancelable:true}));
  await waitForUI(()=>profileState.enabled&&!$('profiles-enabled').disabled,'re-enabled by Pat');
  $('family-controls-close').click();await waitForUI(()=>!$('family-controls-dialog').open,'fc closed');

  // 3) Settings Guardian shield icon replaces text banner on gs-access-guardian-locked rows.
  accessState.grants={};
  await GameShelfAccess.applyLease(null);
  const fcStrong=$('open-family-controls').closest('.gs-settings-backup').querySelector('strong');
  const fcAfter=getComputedStyle(fcStrong,'::after');
  result.shieldIcon={
   content:fcAfter.content,
   hasMask:(fcAfter.maskImage||fcAfter.webkitMaskImage||'').includes('data:image/svg+xml'),
   width:parseFloat(fcAfter.width),
   height:parseFloat(fcAfter.height)
  };

  // 4) Logged-in Guardian (Pat) skips #guardian-picker and goes straight to #pin-dialog bound to guardian-1.
  const askLoggedIn=GameShelfAccess.ask(['admin'],true);
  await waitForUI(()=>$('pin-dialog').open,'direct pin dialog for logged-in Guardian');
  result.loggedInGuardianSkippedPicker=!$('guardian-picker').open&&$('pin-actor-name').textContent==='Pat';
  $('pin-cancel').click();await askLoggedIn;

  // 5) Out-of-band Guardian auth (Adult Alex logged in) opens #guardian-picker with "Guardian PIN Required" and updated subtitle.
  profileState.active=profileState.profiles[2];
  sessionStorage.setItem('gameshelf:profile-context','alex');
  localStorage.setItem('gameshelf:active-profile','alex');
  await GameShelfProfiles.initialize(true);
  const askOutOfBand=GameShelfAccess.ask(['admin'],true);
  await waitForUI(()=>$('guardian-picker').open,'out-of-band guardian picker for Adult');
  result.outOfBandPicker={
   title:$('guardian-picker-title').textContent,
   explainer:$('guardian-picker-explainer').textContent
  };
  $('guardian-picker-close').click();await askOutOfBand;
 `,{withProfiles:true,configured:true,profilesEnabled:false,live:true});
 assert.deepEqual(r.disabledExport,{optionsHidden:true,noteVisible:true,profilesChecked:false});
 assert.match(r.disableWarningText,/revert/i);
 assert.match(r.disableWarningText,/Wipe GameShelf/i);
 assert.match(r.disableWarningText,/saved profiles and Guardian PINs/i);
 assert.equal(r.tooltipOverGuardianPicker,false);
 assert.deepEqual(r.pinDialogCheck,{tooltipLeaked:false,roleDataset:'administrator',hasShield:true,hasGlow:true,roleText:'GameShelf Guardian'});
 assert.equal(r.shieldIcon.hasMask,true);
 assert.equal(r.shieldIcon.width,16);
 assert.equal(r.shieldIcon.height,16);
 assert.equal(r.loggedInGuardianSkippedPicker,true);
 assert.equal(r.outOfBandPicker.title,'Guardian PIN Required');
 assert.equal(r.outOfBandPicker.explainer,'This action requires permission from a GameShelf Guardian.');
});

test('issue #249: Export Data Backup Passphrase buttons have uniform sizing, spacing, contained focus, and centered theme-highlighted checkmark morph across palettes',()=>{
 const r=fullUI(`
  window.libraryViewGames=Array.from({length:28},(_,i)=>({id:'g'+i,name:'Testing '+(i+1),hasCover:true,favorite:false,path:'/library/Testing '+(i+1),fileCount:1,sizeBytes:1024}));
  await loadGames();
  profileState.hasProfileData=true;
  $('build-info').click();await waitForUI(()=>$('settings-dialog').open,'settings');
  $('export-library-data').click();await waitForUI(()=>$('export-dialog').open&&!$('export-profile-key-field').hidden,'export dialog');
  Object.defineProperty(navigator,'clipboard',{configurable:true,value:{writeText:async()=>{}}});
  $('backup-key-generate').click();
  const input=$('export-profile-key'),gen=$('backup-key-generate'),copy=$('backup-key-copy'),show=$('backup-key-show');
  result.themes=[];
  for(const theme of ['classic','light','cartridge','winter']){
   window.GameShelfTheme.preview(theme);await pause(20);
   const ir=input.getBoundingClientRect(),gr=gen.getBoundingClientRect(),cr=copy.getBoundingClientRect(),sr=show.getBoundingClientRect();
   const gSvg=gen.querySelector('svg').getBoundingClientRect(),cSvg=copy.querySelector('.gs-copy-icon').getBoundingClientRect(),kSvg=copy.querySelector('.gs-copy-check').getBoundingClientRect(),sSvg=show.querySelector('svg').getBoundingClientRect();
   copy.click();await pause(200);
   const copiedStyle=getComputedStyle(copy);
   const copyIconOpacity=parseFloat(getComputedStyle(copy.querySelector('.gs-copy-icon')).opacity);
   const checkIconOpacity=parseFloat(getComputedStyle(copy.querySelector('.gs-copy-check')).opacity);
   const accentProbe=document.createElement('span');accentProbe.style.cssText='background:var(--accent);color:var(--bg);';document.body.append(accentProbe);
   const accentBg=getComputedStyle(accentProbe).backgroundColor,accentFg=getComputedStyle(accentProbe).color;
   accentProbe.remove();
   const gap1=cr.left-gr.right,gap2=sr.left-cr.right;
   result.themes.push({
    theme,
    uniformBtns:Math.abs(gr.width-cr.width)<0.5&&Math.abs(cr.width-sr.width)<0.5&&Math.abs(gr.height-cr.height)<0.5&&Math.abs(cr.height-sr.height)<0.5,
    uniformSvgs:Math.abs(gSvg.width-cSvg.width)<0.5&&Math.abs(cSvg.width-sSvg.width)<0.5&&Math.abs(gSvg.height-sSvg.height)<0.5,
    evenGaps:Math.abs(gap1-gap2)<0.5&&gap1>=3,
    insideInput:gr.top>=ir.top+1&&gr.bottom<=ir.bottom-1&&sr.right<=ir.right-1,
    centeredMorph:Math.abs((cSvg.left+cSvg.width/2)-(kSvg.left+kSvg.width/2))<1&&Math.abs((cSvg.top+cSvg.height/2)-(kSvg.top+kSvg.height/2))<1,
    noCrossover:!copy.classList.contains('gs-control-feedback')&&copyIconOpacity===0&&checkIconOpacity===1,
    themeHighlight:copiedStyle.backgroundColor===accentBg&&copiedStyle.color===accentFg
   });
   input.dispatchEvent(new Event('input'));
  }
  // Verify 125% UI scale export dialog keeps contained internal scrolling and zero footer overlap.
  window.GameShelfTheme.preview('classic');
  uiScale=1.25;applyUIScale();await pause(40);
  const dlg=$('export-dialog'),body=dlg.querySelector('.gs-export-body'),actions=dlg.querySelector('.gs-export-actions');
  const dr=dlg.getBoundingClientRect(),br=body.getBoundingClientRect(),ar=actions.getBoundingClientRect();
  result.scale125={
   dialogOverflowY:getComputedStyle(dlg).overflowY,
   bodyScrolls:body.scrollHeight>body.clientHeight,
   actionsBelowBody:ar.top>=br.bottom-1,
   actionsInsideDialog:ar.bottom<=dr.bottom+1,
   dialogFitsViewport:dr.height<=window.innerHeight+2
  };
 `,{withProfiles:true,configured:false,profilesEnabled:true,live:true,height:768});
 for(const row of r.themes){
  assert.equal(row.uniformBtns,true,JSON.stringify(row));
  assert.equal(row.uniformSvgs,true,JSON.stringify(row));
  assert.equal(row.evenGaps,true,JSON.stringify(row));
  assert.equal(row.insideInput,true,JSON.stringify(row));
  assert.equal(row.centeredMorph,true,JSON.stringify(row));
  assert.equal(row.noCrossover,true,JSON.stringify(row));
  assert.equal(row.themeHighlight,true,JSON.stringify(row));
 }
 assert.deepEqual(r.scale125,{dialogOverflowY:'hidden',bodyScrolls:true,actionsBelowBody:true,actionsInsideDialog:true,dialogFitsViewport:true});
});
