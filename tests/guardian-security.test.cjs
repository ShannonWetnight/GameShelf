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
