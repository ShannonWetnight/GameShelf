const {test}=require('node:test'),assert=require('node:assert/strict');
const {fullUI}=require('./browser-fixture.cjs');

test('disabled family profiles dismiss a stale required picker',()=>{
 const r=fullUI(`await GameShelfProfiles.initialize();result.before=$('profile-picker').open;profileState.enabled=false;await GameShelfProfiles.initialize();result.after=$('profile-picker').open;result.blocked=document.body.classList.contains('gs-profile-required');`,{withProfiles:true,configured:false,profileNeeded:true,live:true});
 assert.equal(r.before,true);assert.equal(r.after,false);assert.equal(r.blocked,false);
});

test('assignment paint controls align with name inputs and cards have no action separator',()=>{
 const r=fullUI(`await GameShelfProfiles.open();$('role-add').click();await pause();const input=$('role-name').getBoundingClientRect(),paint=$('role-color-field').getBoundingClientRect();result.delta=Math.abs((input.top+input.bottom-paint.top-paint.bottom)/2);result.line=getComputedStyle($('roles-list').querySelector('.gs-profile-row-actions')).borderBottomWidth;`,{withProfiles:true,configured:false,live:true});
 assert.ok(r.delta<1,JSON.stringify(r));assert.equal(r.line,'0px');
});

test('groups customize the same rule controls and retain drafts when switching inheritance',()=>{
 const r=fullUI(`await GameShelfProfiles.open();$('group-add').click();await pause();$('group-name').value='Club';$('group-role-choices').querySelector('[value="child"]').click();$('group-custom-rules').click();const theme=$('group-rules').querySelector('[data-action="theme"]');theme.querySelector('.gs-role-mode').value='disable';theme.querySelector('.gs-role-level').value='advanced';theme.querySelector('.gs-role-visible').checked=false;theme.dispatchEvent(new Event('change',{bubbles:true}));$('group-custom-rules').click();$('group-custom-rules').click();result.draft=theme.querySelector('.gs-role-mode').value;$('group-editor-save').click();await pause();if($('group-admin-dialog').open){$('group-admin-confirm').click();$('group-editor-save').click();await pause();}result.saved=profileState.profileGroups['new-group'];$('groups-list').querySelector('[aria-label="Edit Club"]').click();await pause();result.custom=$('group-custom-rules').checked;result.reopened=$('group-rules').querySelector('[data-action="theme"] .gs-role-mode').value;`,{withProfiles:true,configured:false,live:true});
 assert.equal(r.draft,'disable');assert.equal(r.custom,true);assert.equal(r.reopened,'disable');assert.deepEqual(r.saved.rules.theme,{mode:'disable',hidden:true,level:'advanced'});assert.equal(r.saved.rules.wipe.mode,'guardian');
});

test('Guardian deletion names the linked profile and requires a separate last-Guardian confirmation',()=>{
 const r=fullUI(`profileState.guardians=[{id:'guardian-1',name:'Pat'}];profileState.profiles=[{id:'pat',nickname:'Pat Guardian',usesGuardianPIN:true,guardianID:'guardian-1',roles:['administrator']}];await GameShelfProfiles.open();await GameShelfProfiles.removeGuardian('guardian-1');$('guardian-replacement-role').value='delete';$('guardian-replacement-role').dispatchEvent(new Event('change'));result.option=$('guardian-replacement-role').selectedOptions[0].textContent;result.ack=$('guardian-unlink-ack-text').textContent;$('guardian-unlink-ack').click();$('guardian-unlink-confirm').click();await pause();result.confirm=$('guardian-last-dialog').open;result.noDelete=!requests.some(r=>r.method==='DELETE');$('guardian-last-cancel').click();result.retained=$('guardian-unlink-dialog').open;`,{withProfiles:true,configured:false,live:true});
 assert.equal(r.option,'None (Delete Guardian Profile)');assert.match(r.ack,/Pat Guardian.*deleted/);assert.equal(r.confirm,true);assert.equal(r.noDelete,true);assert.equal(r.retained,true);
});

test('profile toolbar uses a photo only for an active profile with an avatar',()=>{
 const r=fullUI(`profileState.active={id:'pat',nickname:'Pat',avatar:'builtin:cosmic-fox',preferences:{}};sessionStorage.setItem('gameshelf:profile-context','pat');localStorage.setItem('gameshelf:active-profile','pat');await GameShelfProfiles.initialize();await pause(80);result.photo=!!$('profile-switcher').querySelector('img');result.person=$('profile-switcher').querySelector('svg').hidden;result.hint=$('profile-switcher').dataset.tooltip;profileState.active.avatar='';await GameShelfProfiles.initialize();result.fallback=!$('profile-switcher').querySelector('img')&&!$('profile-switcher').querySelector('svg').hidden;`,{withProfiles:true,configured:false,live:true});
 assert.equal(r.photo,true);assert.equal(r.person,true);assert.match(r.hint,/Pat/);assert.equal(r.fallback,true);
});

test('current Guardian PIN field belongs to PIN Settings and color pickers follow theme icons',()=>{
 const r=fullUI(`result.parent=$('family-current-pin').closest('dialog').id;await GameShelfProfiles.open();$('role-add').click();result.items=[];for(const theme of ['classic','light','cartridge','neon']){window.GameShelfTheme.preview(theme);await pause(40);const paint=$('role-color-field'),svg=paint.querySelector('svg'),bounds=svg.getBoundingClientRect();result.items.push({theme,border:getComputedStyle(paint).borderWidth,color:getComputedStyle(svg).color,expected:getComputedStyle($('role-editor-close')).color,square:Math.abs(bounds.width-bounds.height)<1});}`,{withProfiles:true,configured:false,live:true});
 assert.equal(r.parent,'family-pin-dialog');assert.ok(r.items.every(x=>x.border==='0px'&&x.color===x.expected&&x.square),JSON.stringify(r));
});

test('role and group permission headers cover scrolling content across palettes and widths',()=>{
 for(const width of [320,768,1280]){
 const r=fullUI(`profileState.actions={...accessState.actions,...profileState.actions};await GameShelfProfiles.open();result.items=[];for(const theme of [...$('theme-select').options].map(o=>o.value).filter(t=>!['system','random'].includes(t))){window.GameShelfTheme.preview(theme);for(const kind of ['role','group']){$(kind+'-add').click();if(kind==='group'){$('group-role-choices').querySelector('[value="child"]').click();$('group-custom-rules').click();}const area=$(kind+'-rules');area.scrollTop=200;await pause(15);const header=area.querySelector('.gs-role-columns'),rect=header.getBoundingClientRect(),bounds=$(kind+'-editor-dialog').getBoundingClientRect(),hidden=getComputedStyle(header).display==='none';result.items.push({theme,kind,overflow:area.scrollWidth-area.clientWidth,inside:bounds.left>=0&&bounds.right<=innerWidth+1,covered:hidden||header.contains(document.elementFromPoint(rect.left+5,rect.top+2)),sticky:hidden||Math.abs(rect.top-area.getBoundingClientRect().top)<2});$(kind+'-editor-cancel').click();await pause(15);}}`,{withProfiles:true,configured:false,width,live:true});
 assert.ok(r.items.every(x=>x.overflow<=1&&x.inside&&x.covered&&x.sticky),JSON.stringify({width,items:r.items.filter(x=>x.overflow>1||!x.inside||!x.covered||!x.sticky)}));
 }
});

test('new groups require a preset before customization and canceled administrative choices do not seed grants',()=>{
 const r=fullUI(`await GameShelfProfiles.open();$('group-add').click();result.disabled=$('group-custom-rules').disabled;$('group-role-choices').querySelector('[value="adult"]').click();$('group-admin-cancel').click();await pause();result.afterCancel=$('group-custom-rules').disabled;$('group-role-choices').querySelector('[value="child"]').click();$('group-custom-rules').click();result.mode=$('group-rules').querySelector('[data-action="settings"] .gs-role-mode').value;`,{withProfiles:true,configured:false,live:true});
 assert.equal(r.disabled,true);assert.equal(r.afterCancel,true);assert.equal(r.mode,'disable');
});

test('custom administrative save completes after confirmation and restricted custom rules do not prompt for a base role',()=>{
 const r=fullUI(`await GameShelfProfiles.open();$('group-add').click();$('group-name').value='Custom Club';$('group-role-choices').querySelector('[value="child"]').click();$('group-custom-rules').click();const field=$('group-rules').querySelector('[data-action="settings"] .gs-role-mode');field.value='allow';field.dispatchEvent(new Event('change',{bubbles:true}));$('group-editor-save').click();result.warning=$('group-admin-dialog').open;$('group-admin-confirm').click();await pause(150);result.saved=!!profileState.profileGroups['new-group'];result.closed=!$('group-editor-dialog').open;$('group-add').click();$('group-role-choices').querySelector('[value="child"]').click();$('group-custom-rules').click();$('group-role-choices').querySelector('[value="adult"]').click();result.falseWarning=$('group-admin-dialog').open;`,{withProfiles:true,configured:false,live:true});
 assert.equal(r.warning,true);assert.equal(r.saved,true);assert.equal(r.closed,true);assert.equal(r.falseWarning,false);
});
