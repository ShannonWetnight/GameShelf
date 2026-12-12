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
 assert.equal(r.title,'PIN Required');assert.equal(r.settings,true);assert.equal(r.prompt,true);assert.ok(r.actions.includes('settings')&&r.actions.includes('advanced'));assert.equal(r.noPrompt,true);assert.equal(r.unlocks,1);
});

test('Family Controls column labels center over their corresponding controls',()=>{
 const r=fullUI(`$('build-info').click();$('settings-advanced').click();$('open-family-controls').click();await pause();const header=[...document.querySelectorAll('.gs-family-table-head strong')],row=[...document.querySelector('.gs-family-rule').children];const center=node=>{const rect=node.getBoundingClientRect();return rect.left+rect.width/2;};result.gaps=header.slice(1).map((node,i)=>Math.abs(center(node)-center(row[i+1])));`,{configured:false});
 assert.ok(r.gaps.every(gap=>gap<2),JSON.stringify(r));
});

test('a fresh restore with locked menus offers PIN creation without opening those menus',()=>{
 const r=fullUI(`$('build-info').click();await pause(100);result.settings=$('settings-dialog').open;result.family=$('family-controls-dialog').open;result.create=$('family-pin-dialog').open;`,{configured:false,rules:{settings:{mode:'pin'}}});
 assert.equal(r.settings,false);assert.equal(r.family,true);assert.equal(r.create,true);
});
