const {test}=require('node:test'),assert=require('node:assert/strict');
const {fullUI}=require('./browser-fixture.cjs');
const wait=`const until=async(check,label)=>{const end=performance.now()+2500;while(!check()){if(performance.now()>end)throw Error('Timed out: '+label);await pause(20);}};`;

test('Family Controls opens its hub and gates management by the saved enabled state',()=>{
 for(const enabled of [true,false]){
  const r=fullUI(`${wait}$('build-info').click();await until(()=>$('settings-dialog').open,'Settings');$('settings-advanced').click();await until(()=>$('settings-dialog').dataset.settingsLevel==='advanced','Advanced settings');$('open-family-controls').click();await until(()=>$('family-controls-dialog').open,'Family Controls hub');result.hub=$('family-controls-dialog').open;result.checked=$('profiles-enabled').checked;result.disabled=$('family-open-profiles').disabled&&$('family-configure').disabled;result.profiles=$('profiles-dialog').open;result.rules=$('family-dialog').open;if(${enabled}){$('family-open-profiles').click();await until(()=>$('profiles-dialog').open,'Manage Profiles');result.managed=true;}`,{configured:false,withProfiles:true,profilesEnabled:enabled,live:true});
  assert.equal(r.hub,true);assert.equal(r.checked,enabled);assert.equal(r.disabled,!enabled);assert.equal(r.profiles,false);assert.equal(r.rules,false);if(enabled)assert.equal(r.managed,true);
 }
});

test('Guardian management categories appear separately in Basic settings and Game Over content is centered',()=>{
 const r=fullUI(`${wait}accessState.guardianProfile=true;accessState.policy.rules.admin={mode:'guardian',level:'advanced'};accessState.policy.rules.libraryManager={mode:'allow',level:'advanced'};await GameShelfAccess.refresh();$('build-info').click();await until(()=>$('settings-dialog').open,'Settings');$('settings-basic').click();const a=$('open-family-controls').closest('.gs-settings-backup'),b=$('open-library-manager').closest('.gs-settings-backup'),fc=$('settings-family-controls'),lm=$('settings-library-manager');result.dependencies=GameShelfAccess.actionsFor('libraryManager');result.basic=[a,b,fc,lm].every(el=>getComputedStyle(el).display!=='none');result.legends=[lm.querySelector('legend').textContent,fc.querySelector('legend').textContent];result.distinct=a.closest('fieldset')===fc&&b.closest('fieldset')===lm&&fc!==lm&&fc.parentElement===lm.parentElement&&fc.parentElement.id==='settings-management';$('settings-advanced').click();await until(()=>$('settings-dialog').dataset.settingsLevel==='advanced','Advanced settings');const field=document.querySelector('.gs-game-over'),row=field.querySelector('.gs-settings-backup'),name=row.querySelector('strong').getBoundingClientRect(),button=$('open-reset-settings').getBoundingClientRect();const box=field.getBoundingClientRect(),legend=field.querySelector('legend').getBoundingClientRect();result.visible=box.height>0;result.boxCenter=Math.abs((button.top+button.bottom)/2-((legend.top+legend.bottom)/2+box.bottom)/2);result.center=Math.abs((name.top+name.bottom)/2-(button.top+button.bottom)/2);`,{configured:false,live:true});
 assert.equal(r.basic,true);assert.deepEqual(r.legends,['Library Manager','Family Controls']);assert.equal(r.dependencies.includes('advanced'),false);assert.equal(r.dependencies.includes('settings'),true);assert.equal(r.distinct,true);assert.equal(r.visible,true);assert.ok(r.boxCenter<2,JSON.stringify(r));assert.ok(r.center<2,JSON.stringify(r));
});

test('Library Manager and Family Controls fieldsets sit separated on desktop, stack on narrow, and respect Basic/Advanced and permissions',()=>{
 const desktop=fullUI(`${wait}$('build-info').click();await until(()=>$('settings-dialog').open,'Settings');result.basicHidden=[$('settings-management'),$('settings-library-manager'),$('settings-family-controls')].every(el=>getComputedStyle(el).display==='none');$('settings-advanced').click();await until(()=>$('settings-dialog').dataset.settingsLevel==='advanced','Advanced settings');const lm=$('settings-library-manager').getBoundingClientRect(),fc=$('settings-family-controls').getBoundingClientRect();result.gap=fc.left-lm.right;result.aligned=Math.abs(fc.top-lm.top)<2;accessState.policy.rules.libraryManager={mode:'allow',level:'basic'};accessState.policy.rules.admin={mode:'guardian',level:'advanced',hidden:true};await GameShelfAccess.refresh();$('settings-basic').click();await until(()=>$('settings-dialog').dataset.settingsLevel==='basic','Basic settings');result.partialBasic={lm:getComputedStyle($('settings-library-manager')).display!=='none',fc:getComputedStyle($('settings-family-controls')).display==='none'};`,{configured:false,live:true,width:1280,height:900});
 assert.equal(desktop.basicHidden,true);assert.ok(desktop.gap>=12,JSON.stringify(desktop));assert.equal(desktop.aligned,true);assert.deepEqual(desktop.partialBasic,{lm:true,fc:true});
 const narrow=fullUI(`${wait}$('build-info').click();await until(()=>$('settings-dialog').open,'Settings');$('settings-advanced').click();await until(()=>$('settings-dialog').dataset.settingsLevel==='advanced','Advanced settings');const lm=$('settings-library-manager').getBoundingClientRect(),fc=$('settings-family-controls').getBoundingClientRect();result.stacked=fc.top>=lm.bottom&&Math.abs(fc.left-lm.left)<2&&Math.abs(fc.width-lm.width)<2;`,{configured:false,live:true,width:390,height:900});
 assert.equal(narrow.stacked,true);
});

test('role editor persists Access, Category, Show, and color with consistent card icons and fixed Guardian branding',()=>{
 const r=fullUI(`${wait}await GameShelfProfiles.open();$('roles-list').querySelectorAll('button')[1].click();const row=$('role-rules').querySelector('[data-action="theme"]');row.querySelector('.gs-role-mode').value='pin';row.querySelector('.gs-role-level').value='advanced';row.querySelector('.gs-role-visible').checked=false;$('role-color').value='#c052bb';$('role-color').dispatchEvent(new Event('input'));$('role-editor-save').click();await until(()=>!$('role-editor-dialog').open,'role saved');result.saved=profileState.roles.adult;const card=$('roles-list').querySelector('[data-role-id="adult"]').closest('article');result.color=getComputedStyle(card.querySelector('[data-role-id]')).color;result.marker=getComputedStyle(card.querySelector('[data-role-id]'),'::before').content;result.edit=!!card.querySelector('[aria-label="Edit Adult"] svg');$('roles-list').querySelectorAll('button')[1].click();const reopened=$('role-rules').querySelector('[data-action="theme"]');result.reopened=[reopened.querySelector('.gs-role-level').value,reopened.querySelector('.gs-role-visible').checked];$('role-editor-cancel').click();await until(()=>!$('role-editor-dialog').open,'close adult');$('roles-list').querySelector('button').click();result.fixed=$('role-color').disabled;`,{withProfiles:true,configured:false,live:true});
 assert.deepEqual(r.saved.rules.theme,{mode:'pin',hidden:true,level:'advanced'});assert.equal(r.saved.color,'#c052bb');assert.equal(r.color,'rgb(192, 82, 187)');assert.equal(r.marker,'none');assert.equal(r.edit,true);assert.deepEqual(r.reopened,['advanced',false]);assert.equal(r.fixed,true);
});

test('health uses leading status explanations and a header refresh icon, and Sources sizes to content',()=>{
 const r=fullUI(`${wait}$('build-info').click();$('open-library-health').click();await until(()=>$('health-sources').children.length>0,'health sources');await pause(220);const heading=$('health-sources').querySelector('.gs-health-source-heading'),indicator=heading.firstElementChild,rect=$('health-dialog').getBoundingClientRect(),footer=$('health-view-logs').closest('.gs-settings-backup').getBoundingClientRect();result.padding=rect.bottom-footer.bottom;result.leading=indicator.classList.contains('gs-health-indicator');result.help=indicator.dataset.tooltip;result.legend=!!document.querySelector('.gs-health-legend');result.header=$('health-check').closest('.gs-settings-header')===$('health-close').closest('.gs-settings-header');result.icon=!!$('health-check').querySelector('svg');
 result.geometry=[];
 for(const option of $('theme-select').options){
  if(['system','random'].includes(option.value))continue;
  document.body.dataset.theme=document.documentElement.dataset.theme=option.value;
  const title=$('health-title').getBoundingClientRect(),button=$('health-check').getBoundingClientRect();
  const dot=indicator.getBoundingClientRect(),name=heading.querySelector('strong').getBoundingClientRect();
  if(button.left<title.right||button.left-title.right>16||Math.abs(dot.top+dot.height/2-name.top-name.height/2)>1||$('health-summary'))result.geometry.push(option.value);
 }
 $('health-check').click();await until(()=>checks===1&&$('notification-text').textContent,'refresh');result.checks=checks;result.note=$('notification-text').textContent;result.inline=$('health-status').textContent;$('health-close').click();await until(()=>!$('health-dialog').open,'close health');$('open-server-settings').click();await until(()=>$('server-settings-dialog').open,'sources');await pause(350);result.height=$('server-settings-dialog').getBoundingClientRect().height;`,{configured:false,live:true,height:1800});
 assert.ok(r.padding<40,JSON.stringify(r));assert.equal(r.leading,true);assert.match(r.help,/Healthy, no issues/);assert.equal(r.legend,false);assert.equal(r.header,true);assert.equal(r.icon,true);assert.deepEqual(r.geometry,[]);assert.equal(r.checks,1);assert.match(r.note,/check started/);assert.equal(r.inline,'');assert.ok(r.height<700,JSON.stringify(r));
});

test('checkout preserves addition order and opens at the newest item',()=>{
 const r=fullUI(`${wait}gamesCache=Array.from({length:30},(_,i)=>({id:'g'+i,name:'Game '+i,sizeBytes:100,hasCover:false}));cartGameIds.clear();for(const game of [...gamesCache].reverse())cartGameIds.add(game.id);$('open-cart').click();const list=$('cart-items');result.last=list.lastElementChild.querySelector('.gs-playlist-game-name').textContent;result.bottom=list.scrollHeight-list.clientHeight-list.scrollTop;list.scrollTop=0;$('cart-close').click();await until(()=>!$('cart-dialog').open,'checkout close');$('open-cart').click();result.reopened=list.scrollHeight-list.clientHeight-list.scrollTop;`,{configured:false,live:true});
 assert.match(r.last,/Game 0 /);assert.ok(r.bottom<=1,JSON.stringify(r));assert.ok(r.reopened<=1,JSON.stringify(r));
});

test('health header refresh retains Guardian approval before starting a check',()=>{
 const r=fullUI(`${wait}openModal($('health-dialog'));$('health-check').click();await until(()=>$('pin-dialog').open,'refresh approval');result.prompt=$('pin-dialog').open;result.before=checks;$('pin-cancel').click();await until(()=>!$('pin-dialog').open,'cancelled refresh');result.after=checks;`,{configured:true,live:true,rules:{healthView:{mode:'guardian'}}});
 assert.equal(r.prompt,true);assert.equal(r.before,0);assert.equal(r.after,0);
});

test('banner remains at the top of a long library on desktop and mobile at different scales',()=>{
 for(const [width,scale] of [[1280,1],[390,1.25]]){
  const r=fullUI(`${wait}uiScale=${scale};applyUIScale();const spacer=document.createElement('div');spacer.style.height='4000px';document.querySelector('.gs-main').append(spacer);window.scrollTo(0,1000);await pause(100);const header=document.querySelector('.gs-header').getBoundingClientRect();result.scrolled=window.scrollY;result.top=header.top;result.bottom=header.bottom;result.search=$('search-input').getBoundingClientRect().top;`,{configured:false,live:true,width,height:900});
  assert.ok(r.scrolled>500,JSON.stringify(r));assert.ok(Math.abs(r.top)<1,JSON.stringify(r));assert.ok(r.bottom<450,JSON.stringify(r));assert.ok(r.search>=0,JSON.stringify(r));
 }
});

// Follow the path shown in empty-shelf and recovery messages in both default views.
test('Library Manager guidance reaches sources and health from Guardian Basic and default Advanced',()=>{
 for(const guardian of [true,false]){
  const r=fullUI(`${wait}accessState.guardianProfile=${guardian};await GameShelfAccess.refresh();$('build-info').click();await until(()=>$('settings-dialog').open,'Settings');$('settings-${guardian?'basic':'advanced'}').click();await until(()=>$('settings-dialog').dataset.settingsLevel==='${guardian?'basic':'advanced'}','settings view');const manager=$('open-library-manager');result.section=manager.closest('#settings-library-manager').querySelector('legend').textContent;result.visible=getComputedStyle(manager.closest('.gs-settings-backup')).display!=='none';result.guidance=$('empty-hint').textContent;manager.click();await until(()=>$('library-manager-dialog').open,'Library Manager');$('open-server-settings').click();await until(()=>$('server-settings-dialog').open,'Library Sources');result.sources=$('server-settings-title').textContent;$('server-settings-close').click();await until(()=>!$('server-settings-dialog').open,'close sources');result.returned=$('library-manager-dialog').open;$('open-library-health').click();await until(()=>$('health-dialog').open,'Library Health');result.health=$('health-dialog').querySelector('h2').textContent;`,{configured:false,live:true});
  assert.equal(r.section,'Library Manager');assert.equal(r.visible,true);
  assert.match(r.guidance,/Settings → Library Manager → Library Sources/);
  assert.equal(r.sources,'Library Sources');assert.equal(r.returned,true);assert.equal(r.health,'Library Health');
 }
});

test('Family Controls disabled rows show hover and keyboard explanations and clear them on enable',async()=>{
 const hint='Enable family profiles in Family Controls to use this option.';
 // Disabled state: both Manage and Configure rows get tabindex, guardian tooltip, and aria-describedby.
 {
  const r=fullUI(`${wait}await GameShelfAccess.openFamily();await until(()=>$('family-controls-dialog').open,'Family Controls');const manageRow=$('family-open-profiles').closest('.gs-settings-backup'),configRow=$('family-configure').closest('.gs-settings-backup');await pause(80);result.manageDisabled=$('family-open-profiles').disabled;result.configDisabled=$('family-configure').disabled;result.manageTabIndex=manageRow.getAttribute('tabindex');result.configTabIndex=configRow.getAttribute('tabindex');result.manageHint=manageRow.dataset.guardianTooltip||'';result.configHint=configRow.dataset.guardianTooltip||'';const mIds=(manageRow.getAttribute('aria-describedby')||'').split(/\\s+/).filter(Boolean),mDescId=mIds.find(id=>id.startsWith('gs-tooltip-description-'));result.manageDescText=mDescId?document.getElementById(mDescId)?.textContent:'';const cIds=(configRow.getAttribute('aria-describedby')||'').split(/\\s+/).filter(Boolean),cDescId=cIds.find(id=>id.startsWith('gs-tooltip-description-'));result.configDescText=cDescId?document.getElementById(cDescId)?.textContent:'';`,{configured:false,withProfiles:true,profilesEnabled:false,live:true});
  assert.equal(r.manageDisabled,true,'Manage button should be disabled when profiles off');
  assert.equal(r.configDisabled,true,'Configure button should be disabled when profiles off');
  assert.equal(r.manageTabIndex,'0','Manage row needs tabindex=0 for keyboard access to hint');
  assert.equal(r.configTabIndex,'0','Configure row needs tabindex=0 for keyboard access to hint');
  assert.equal(r.manageHint,hint,'Manage row guardian tooltip text');
  assert.equal(r.configHint,hint,'Configure row guardian tooltip text');
  assert.equal(r.manageDescText,hint,'Manage row aria-describedby span text matches hint');
  assert.equal(r.configDescText,hint,'Configure row aria-describedby span text matches hint');
 }
 // Enabled state: no guardian tooltip and no tabindex on either row.
 {
  const r=fullUI(`${wait}await GameShelfAccess.openFamily();await until(()=>$('family-controls-dialog').open,'Family Controls');const manageRow=$('family-open-profiles').closest('.gs-settings-backup'),configRow=$('family-configure').closest('.gs-settings-backup');await pause(80);result.manageDisabled=$('family-open-profiles').disabled;result.configDisabled=$('family-configure').disabled;result.manageTabIndex=manageRow.getAttribute('tabindex');result.configTabIndex=configRow.getAttribute('tabindex');result.manageHint=manageRow.dataset.guardianTooltip||'';result.configHint=configRow.dataset.guardianTooltip||'';`,{configured:false,withProfiles:true,profilesEnabled:true,live:true});
  assert.equal(r.manageDisabled,false,'Manage button should be enabled when profiles on');
  assert.equal(r.configDisabled,false,'Configure button should be enabled when profiles on');
  assert.equal(r.manageTabIndex,null,'Manage row must not have tabindex when enabled');
  assert.equal(r.configTabIndex,null,'Configure row must not have tabindex when enabled');
  assert.equal(r.manageHint,'','No guardian tooltip on Manage row when enabled');
  assert.equal(r.configHint,'','No guardian tooltip on Configure row when enabled');
 }
 // Enable transition: re-enabling requires fresh Guardian PIN, then hints and tabindex clear.
 {
  const r=fullUI(`${wait}await GameShelfAccess.openFamily();await until(()=>$('family-controls-dialog').open,'Family Controls');const manageRow=$('family-open-profiles').closest('.gs-settings-backup'),configRow=$('family-configure').closest('.gs-settings-backup');await pause(80);result.hintBefore=manageRow.dataset.guardianTooltip||'';result.tabBefore=manageRow.getAttribute('tabindex');$('profiles-enabled').click();await until(()=>$('pin-dialog').open,'Guardian PIN prompt');$('pin-entry').value='7392';$('pin-form').dispatchEvent(new Event('submit',{cancelable:true}));await until(()=>!$('profiles-enabled').disabled&&!$('family-open-profiles').disabled,'profiles enabled');await pause(80);result.hintAfter=manageRow.dataset.guardianTooltip||'';result.tabAfter=manageRow.getAttribute('tabindex');result.manageEnabled=!$('family-open-profiles').disabled;result.configEnabled=!$('family-configure').disabled;`,{configured:true,withProfiles:true,profilesEnabled:false,live:true});
  assert.equal(r.hintBefore,hint,'Hint present before enable');
  assert.equal(r.tabBefore,'0','tabindex=0 before enable');
  assert.equal(r.hintAfter,'','Guardian tooltip cleared after enable');
  assert.equal(r.tabAfter,null,'tabindex removed after enable');
  assert.equal(r.manageEnabled,true,'Manage button enabled after enable');
  assert.equal(r.configEnabled,true,'Configure button enabled after enable');
 }
});
