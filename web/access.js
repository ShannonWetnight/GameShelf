/* Family controls: browser affordances plus scoped, short-lived server grants. */
(() => {
 const http = window.GameShelfHTTP;
 const $ = id => document.getElementById(id);
 let guardianProfiles=[];let permit=null,menuLease=null,pinHandler=null,pinSettingsResolve=null,pinSettingsSaved=false;
 let state={configured:false,profilesEnabled:true,policy:{rules:{}},actions:{},grants:{},guardians:[]},promptPromise=null,promptResolve=null,promptActions=[],promptGuardianID='',loaded=false;
 let guardianPickerPromise=null,guardianPickerResolve=null;
 const replaying=new WeakSet();const controls=new WeakMap();let scheduled=false;
 const labels=()=>state.actions||{};const managerTools=new Set(['sources','storage','refresh','health','healthView']);
 const defaultGuardianManaged=new Set(['admin','wipe','export','restore','revert','libraryManager','sources','storage','refresh','health','healthView','logging','logs','setup']);
 function isGuardianManaged(action){return Array.isArray(state.guardianManagedActions)?state.guardianManagedActions.includes(action):defaultGuardianManaged.has(action);}
 function profilesEnabled(){
  const profileState=window.GameShelfProfiles?.isEnabled?.();
  if(typeof profileState==='boolean')return profileState;
  if(typeof state.profilesEnabled==='boolean')return state.profilesEnabled;
  return true;
 }
 function rule(action){return state.policy?.rules?.[action]||{mode:'allow',hidden:false};}
 function unlocked(action){return (action==='settings'&&mode(action)==='pin'&&state.configured&&profilesEnabled()&&!!state.sessionPIN)||menuLease&&menuLease.gates[action]&&Date.parse(menuLease.expiresAt)>Date.now()||Date.parse(state.grants?.[action]||'')>Date.now()||permit&&permit.actions.includes(action)&&Date.parse(permit.until)>Date.now();}
 function mode(action){
  if(!profilesEnabled()&&state.configured)return 'allow';
  if(action==='admin')return state.configured?'guardian':'allow';
  if(action==='wipe')return rule(action).mode==='disable'?'disable':state.configured&&profilesEnabled()?'guardian':'allow';
  if((action==='export'||action==='restore')&&!profilesEnabled()&&rule(action).mode==='guardian')return 'allow';
  return rule(action).mode||'allow';
 }
 function requiresGuardian(action){
  if(!profilesEnabled())return action==='admin';
  return isGuardianManaged(action)||mode(action)==='guardian';
 }
 function settingCategory(action){return state.guardianProfile&&['admin','libraryManager'].includes(action)?'basic':rule(action).level||state.levels?.[action];}
 function actionsFor(action){
  if(action==='revert')return ['revert','settings','advanced','admin','libraryManager','refresh','logging','health','theme','uiScale','motion','tileAnimation','buttonHints','staticTitles','placeholderArt','cardDepth','playlistFeature','listImages','favoritesFirst','pinnedStars','hoverNames','listOpacity','recentRange','imageExpand','stretchDefault'];
  const actions=action==='wipe'?['wipe','admin','sources','storage','refresh','logging','health','playlistRemove','covers','titles','metadata','favoriteRemove','theme','uiScale','motion','tileAnimation','buttonHints','staticTitles','placeholderArt','cardDepth','playlistFeature','listImages','favoritesFirst','pinnedStars','hoverNames','listOpacity','recentRange','imageExpand','stretchDefault']:[action];
  if(managerTools.has(action))actions.push('libraryManager');
  if(action!=='admin'&&!document.body.classList.contains('gs-needs-setup')&&(state.levels?.[action]||managerTools.has(action)||action==='advanced')){
   actions.push('settings');const level=settingCategory(action);if(action==='advanced'||level==='advanced'||managerTools.has(action)&&settingCategory('libraryManager')==='advanced')actions.push('advanced');
  }
  return [...new Set(actions)];
 }
 function disabled(action){if(!profilesEnabled()&&state.configured)return false;return actionsFor(action).some(item=>mode(item)==='disable');}
 function locked(actions){
  if(!profilesEnabled()&&state.configured)return [];
  if(actions.includes('wipe')&&!profilesEnabled())return [];
  if(actions.includes('revert')&&!profilesEnabled())return [];
  return actions.filter(action=>['pin','guardian'].includes(mode(action))&&!unlocked(action));}
 function clearPinError(){$('pin-status').textContent='';$('pin-entry').removeAttribute('aria-invalid');$('pin-entry').removeAttribute('aria-describedby');}
 function setPinError(message){$('pin-status').textContent=message;$('pin-entry').setAttribute('aria-invalid','true');$('pin-entry').setAttribute('aria-describedby','pin-status');}
 let pinFocusTimer=null,initialRefresh=null,familyOpening=null,familyOpeningCancelled=false;
 const pendingLeaves=new Map();
 const genericAvatarMarkup='<span class="gs-profile-placeholder"><svg viewBox="2 1 20 20" aria-hidden="true"><circle cx="12" cy="8" r="4"/><path d="M4 21v-2a8 8 0 0 1 16 0v2"/></svg></span>';
 function makeAvatarNode(value){
  if(!value||!window.GameShelfAvatars?.url){const wrap=document.createElement('span');wrap.innerHTML=genericAvatarMarkup;return wrap.firstElementChild;}
  const img=document.createElement('img');img.alt='';img.src=window.GameShelfAvatars.url(value);
  img.addEventListener('error',()=>{if(img.isConnected){const wrap=document.createElement('span');wrap.innerHTML=genericAvatarMarkup;img.replaceWith(wrap.firstElementChild);}},{once:true});
  return img;
 }
 function guardianShieldMarkup(){
  const mark=document.createElement('span');
  mark.className='gs-guardian-mark';
  mark.innerHTML='<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2 3 6v6c0 5 9 10 9 10s9-5 9-10V6zM9 12l2 2 4-5"/></svg>';
  return mark;
 }
 function closeGuardianPicker(chosen=null){
  const resolve=guardianPickerResolve;
  guardianPickerResolve=null;
  guardianPickerPromise=null;
  const dialog=$('guardian-picker');
  if(dialog?.open)dialog.close();
  resolve?.(chosen);
 }
 async function chooseGuardian(explainer=''){
  if(guardianPickerPromise)return guardianPickerPromise;
  const dialog=$('guardian-picker'),list=$('guardian-picker-list'),note=$('guardian-picker-explainer');
  const guardians=(state.guardians||[]).length?state.guardians:(window.GameShelfProfiles?.guardians?.()||[]);
  if(!dialog||!list||guardians.length<2)return guardians[0]||null;
  if(note){
   note.textContent=explainer||'This action requires permission from a GameShelf Guardian.';
   note.hidden=!note.textContent;
  }
  list.replaceChildren();
  for(const g of guardians){
   const tile=document.createElement('button');
   tile.type='button';
   tile.className='gs-profile-tile';
   tile.dataset.guardianId=g.id;
   tile.setAttribute('aria-label',g.name);
   if(!list.children.length)tile.autofocus=true;
   const caption=document.createElement('div');
   caption.className='gs-profile-caption';
   const name=document.createElement('span');
   name.className='gs-profile-name';
   name.textContent=g.name;
   const badges=document.createElement('div');
   badges.className='gs-profile-badges';
   const badge=document.createElement('span');
   badge.className='gs-role-badge';
   badge.dataset.role='administrator';
   badge.textContent='Guardian';
   badge.prepend(guardianShieldMarkup());
   badges.append(badge);
   caption.append(name,badges);
   tile.append(makeAvatarNode(g.avatar||'builtin:ember-knight'),caption);
   tile.addEventListener('click',()=>closeGuardianPicker(g));
   list.append(tile);
  }
  let resolveFn;
  guardianPickerPromise=new Promise(resolve=>{resolveFn=resolve;});
  guardianPickerResolve=resolveFn;
  openModal(dialog);
  return guardianPickerPromise;
 }
 function renderPinContext({isGuardian=false,actor=null,explainer=''}={}){
  $('pin-title').textContent=isGuardian?'Guardian PIN Required':'Profile PIN Required';
  const actorEl=$('pin-actor'),avatarEl=$('pin-actor-avatar'),nameEl=$('pin-actor-name'),roleEl=$('pin-actor-role'),expEl=$('pin-explainer');
  if(actorEl&&avatarEl&&nameEl&&roleEl){
   if(actor&&actor.name){
    avatarEl.replaceChildren(makeAvatarNode(actor.avatar||(isGuardian?'builtin:ember-knight':'')));
    nameEl.textContent=actor.name;
    if(isGuardian){
     roleEl.className='gs-role-badge gs-pin-actor-role';
     roleEl.dataset.role='administrator';
     roleEl.replaceChildren(guardianShieldMarkup(),document.createTextNode('GameShelf Guardian'));
    }else{
     roleEl.className='gs-pin-actor-role';
     delete roleEl.dataset.role;
     roleEl.textContent='Personal Profile';
    }
    actorEl.hidden=false;
   }else{
    actorEl.hidden=true;
   }
  }
  if(expEl){
   expEl.textContent=explainer||'';
   expEl.hidden=!explainer;
  }
 }
 function schedulePinFocus(){clearTimeout(pinFocusTimer);pinFocusTimer=setTimeout(()=>{pinFocusTimer=null;const dialog=$('pin-dialog');if(dialog.open&&!dialog.dataset.closing)$('pin-entry').focus({preventScroll:true});},100);}
 function closePrompt(approved){clearTimeout(pinFocusTimer);pinFocusTimer=null;if(!approved&&familyOpening)familyOpeningCancelled=true;const resolve=promptResolve;promptResolve=null;promptPromise=null;pinHandler=null;promptGuardianID='';clearPinError();$('pin-dialog').close();$('pin-entry').value='';resolve?.(approved);}
 function openPinPrompt(){
  let resolveFn;
  const nextPromise=new Promise(resolve=>{resolveFn=resolve;});
  promptPromise=nextPromise;promptResolve=resolveFn;
  try{openModal($('pin-dialog'));}catch(error){if(promptPromise===nextPromise){promptPromise=null;promptResolve=null;pinHandler=null;promptGuardianID='';}throw error;}
  schedulePinFocus();
  return nextPromise;
 }
 async function ask(actions,force=false,options={}){
  actions=[...new Set(actions)];if(promptPromise){const prior=await promptPromise;return prior?ask(actions,force,options):false;}
  const required=force?actions:locked(actions);if(!required.length)return true;
  if(!state.configured){showNotification('An item requiring a PIN has been selected, but no PIN has been set.','error');return false;}
  const activeProfile=window.GameShelfProfiles?.activeProfile?.()||null;
  const pickerOpen=Boolean($('profile-picker')?.open);
  const loggedInGuardian=profilesEnabled()&&!pickerOpen&&activeProfile?.usesGuardianPIN?(activeProfile.guardianID||'guardian-1'):'';
  const needsGuardian=Boolean(options?.requireGuardian||options?.guardianID||required.some(a=>requiresGuardian(a))||!state.personalPIN);
  let selectedGuardian=null;
  if(needsGuardian){
   let guardians=(state.guardians||[]).length?state.guardians:(window.GameShelfProfiles?.guardians?.()||[]);
   if(!guardians.length){await refresh().catch(()=>{});guardians=(state.guardians||[]).length?state.guardians:(window.GameShelfProfiles?.guardians?.()||[]);}
   const preferredGuardianID=options?.guardianID||loggedInGuardian;
   if(preferredGuardianID){
    selectedGuardian=guardians.find(g=>g.id===preferredGuardianID)||{id:preferredGuardianID,name:(activeProfile?.usesGuardianPIN&&(activeProfile.guardianID||'guardian-1')===preferredGuardianID&&activeProfile.nickname)||(preferredGuardianID==='guardian-2'?'Guardian 2':'Guardian 1'),avatar:(activeProfile?.usesGuardianPIN&&(activeProfile.guardianID||'guardian-1')===preferredGuardianID&&activeProfile.avatar)||'builtin:ember-knight'};
   }else if(guardians.length===1){
    selectedGuardian=guardians[0];
   }else if(guardians.length>=2){
    selectedGuardian=await chooseGuardian(options?.explainer||'This action requires permission from a GameShelf Guardian.');
    if(!selectedGuardian)return false;
   }
  }
  pinHandler=null;promptActions=required;promptGuardianID=selectedGuardian?.id||'';
  renderPinContext({
   isGuardian:needsGuardian,
   actor:needsGuardian?selectedGuardian:(activeProfile?{name:activeProfile.nickname,avatar:activeProfile.avatar}:null),
   explainer:options?.explainer||''
  });
  $('pin-entry').setAttribute('aria-label',needsGuardian?'4-digit Guardian PIN':'4-digit profile PIN');
  const remembrance=state.policy.remember||{enabled:true,minutes:5};
  const defaultRemember=!force&&remembrance.enabled&&!!state.sessionPIN&&!needsGuardian&&!required.some(a=>a==='wipe'||a==='admin');
  $('pin-remember-option').hidden=force||!remembrance.enabled;
  $('pin-remember').checked=defaultRemember;
  $('pin-remember').disabled=!remembrance.enabled;
  $('pin-remember-label').textContent='Remember me for '+remembrance.minutes+' minute'+(remembrance.minutes===1?'':'s')+'.';
  $('pin-action-label').textContent=required.map(action=>action==='admin'?'Family Controls':labels()[action]||action).join(', ');
  clearPinError();$('pin-entry').value='';
  return openPinPrompt();
 }
 function isProtectedPath(ctx) {
   return ctx.sameOrigin && (
     ctx.pathname.startsWith('/api/') ||
     ctx.pathname.startsWith('/download')
   );
 }

 async function refresh(manage = false) {
   if (!manage && !loaded && initialRefresh) return initialRefresh;
   const run = (async () => {
     const response = await http.fetch('/api/access' + (manage ? '?manage=1' : ''), { cache: 'no-store' }, { intercept: false });
     if (!response.ok) throw new Error('Family controls could not be loaded.');
     state = await response.json();
     state.policy ||= { rules: {} };
     state.grants ||= {};
     loaded = true;
     refreshUI();
     return state;
   })();
   if (!manage && !loaded) {
     initialRefresh = run;
     try { return await run; } finally { if (initialRefresh === run) initialRefresh = null; }
   }
   return run;
 }

 http.use({
   name: 'access',
   prepare(ctx) {
     if (!isProtectedPath(ctx)) return;
     if (permit && Date.parse(permit.until) > Date.now()) ctx.setHeader('X-GameShelf-PIN', permit.token);
     if (menuLease && Date.parse(menuLease.expiresAt) > Date.now()) ctx.setHeader('X-GameShelf-Menu', menuLease.lease);
   },
   async after(ctx, response) {
     if (!ctx.sameOrigin) return;
     if (response.headers?.get('X-GameShelf-PIN-Consumed') === 'true') permit = null;
     if (!ctx.intercept || ctx.pathname === '/api/access/unlock' || ctx.rawUrl === '/api/access/unlock') return;
     if (response.status === 423 && ctx.canRetry) {
       const detail = await ctx.readJSON(response);
       if (detail?.code === 'pin_required') {
         permit = null;
         if (menuLease && Array.isArray(detail.actions)) {
           for (const action of detail.actions) delete menuLease.gates?.[action];
         }
         await refresh();
         const actions = detail.actions || [];
         const forcePrompt = actions.includes('wipe') || (actions.includes('admin') && !profilesEnabled());
         if (await ask(actions, forcePrompt, { requireGuardian: actions.includes('admin') || actions.some(a => requiresGuardian(a)) })) return { retry: true };
         return new Response('Action cancelled.', { status: 403 });
       }
     }
     if (response.status === 403 || response.status === 428) {
       const detail = await ctx.readJSON(response);
       if (detail?.message) {
         showNotification(detail.message, 'error');
         await refresh().catch(() => {});
         return new Response(detail.message, { status: response.status });
       }
     }
   }
 });
 function setAction(element,action){if(element&&element.dataset.accessAction!==action)element.dataset.accessAction=action;}
 function bindUI(){
  const rows={'export-library-data':'export','open-library-restore':'restore','open-library-manager':'libraryManager','open-server-settings':'sources','open-refresh-settings':'refresh','configure-logs':'logging','view-logs':'logs','open-reset-settings':'wipe','resume-setup':'setup','open-library-health':'healthView','open-family-controls':'admin'};
  for(const [id,action]of Object.entries(rows)){const button=$(id);if(button){setAction(button,action);const row=button.closest('.gs-settings-backup');if(action==='admin'){if(row){row.dataset.accessLevelSetting='admin';row.dataset.accessSetting='admin';}}else if(['logs','logging'].includes(action)){if(row){delete row.dataset.accessSetting;row.dataset.accessBadge='logs';}button.dataset.accessLevelSetting=action;}else if(row&&row.dataset.accessSetting!==action)row.dataset.accessSetting=action;}}
  const preferences={'theme-select':'theme','ui-scale':'uiScale','dynamic-scale':'uiScale','animation-speed':'motion','animate-tiles':'tileAnimation','show-hover-text':'buttonHints','show-game-titles':'staticTitles','show-placeholder-images':'placeholderArt','card-depth':'cardDepth','enable-playlist':'playlistFeature','show-list-images':'listImages','favorites-first':'favoritesFirst','favorite-stars-only':'pinnedStars','hover-game-titles':'hoverNames','list-opacity':'listOpacity','open-recent-settings':'recentRange','expand-list-image':'imageExpand','stretch-covers':'stretchDefault'};
  for(const [id,action]of Object.entries(preferences)){const input=$(id);if(input){const row=input.closest('.gs-settings-option,.gs-theme-option,.gs-settings-backup')||input;if(row.dataset.accessSetting!==action)row.dataset.accessSetting=action;}}

  const fixed={'source-alert-manage':'libraryManager','edit-game-cover':'covers','cover-editor-save':'covers','cover-editor-file':'covers','cover-editor-folder':'covers','cover-rotate-left':'covers','cover-mirror':'covers','cover-snap':'covers','cover-editor-reset':'covers','cover-zoom':'covers','cover-tilt':'covers','game-cover-stretch':'covers','save-game-title':'titles','reset-game-metadata':'metadata','reset-metadata-next':'metadata','favorite-confirm':'favoriteRemove','cart-clear':'playlistRemove','playlist-confirm-accept':'playlistRemove','cart-checkout':'downloads','setup-next':'setup','setup-save':'setup','setup-defer':'setup','setup-add-folder':'sources','setup-add-network':'sources','server-add-folder':'sources','server-add-network':'sources','server-settings-save':'sources','network-test':'sources','network-use':'sources','source-folder-use':'sources','source-remove-confirm':'sources','reset-settings-confirm':'wipe','restore-apply':'restore','restore-browse':'restore','export-confirm':'export','wipe-export-data':'export','logs-copy':'logs','logs-download':'logs','health-check':'healthView','health-save':'health','health-configure':'health','health-view-logs':'healthView','health-logs-copy':'healthView','health-logs-download':'healthView','open-family-controls-setup':'admin'};
  for(const [id,action]of Object.entries(fixed))setAction($(id),action);setAction($('settings-advanced'),'advanced');if(document.body.classList.contains('gs-needs-setup')){delete $('build-info').dataset.accessAction;}else setAction($('build-info'),'settings');setAction($('profile-menu-settings'),'settings');setAction(document.querySelector('.gs-cover-preview-upload'),'covers');
  for(const button of document.querySelectorAll('.gs-favorite-star'))setAction(button,button.closest('.gs-card')?.dataset.favorite==='true'?'favoriteRemove':'favoriteAdd');
  const game=typeof gamesCache!=='undefined'?gamesCache.find(item=>item.id===detailsGameId):null;setAction($('game-details-favorite'),game?.favorite?'favoriteRemove':'favoriteAdd');
  for(const button of document.querySelectorAll('.gs-card-cart'))setAction(button,button.classList.contains('is-added')?'playlistRemove':'playlistAdd');
  for(const link of document.querySelectorAll('a[href^="/download"],a[href^="/api/game-file/"]'))setAction(link,'downloads');
 }
 function refreshUI(){
  if(!loaded)return;bindUI();const activeProfiles=profilesEnabled();const familyName=$('open-family-controls')?.closest('.gs-settings-backup')?.querySelector('strong');if(familyName)familyName.dataset.tooltip=activeProfiles?'Manage profiles, roles, and GameShelf Guardians.':'Enable family profiles to manage personal shelves, roles and PIN requirements.';
  for(const element of document.querySelectorAll('[data-access-action],[data-access-setting]')){
   const action=element.dataset.accessAction||element.dataset.accessSetting;
   const blocked=disabled(action),hidden=activeProfiles?!!rule(action).hidden:false;
   const needed=!blocked?locked(actionsFor(action)):[];
   const isLocked=needed.length>0;
   const isGuardianLocked=isLocked&&needed.some(a=>requiresGuardian(a));
   if(blocked)element.dataset.guardianTooltip='This option has been disabled by a GameShelf Guardian.';else delete element.dataset.guardianTooltip;
   element.classList.toggle('gs-access-hidden',hidden);element.classList.toggle('gs-access-disabled',blocked);element.classList.toggle('gs-access-locked',isLocked);element.classList.toggle('gs-access-guardian-locked',isGuardianLocked);
   for(const control of [element,...element.querySelectorAll('button,input,select,textarea')]){
    if(blocked){
     if(!controls.has(control))controls.set(control,{aria:control.getAttribute('aria-disabled'),inert:control.inert});
     control.inert=true;control.setAttribute('aria-disabled','true');
    }else if(controls.has(control)){
     const previous=controls.get(control);
     control.inert=previous.inert;controls.delete(control);
     if(control.dataset.unavailable!==undefined)control.setAttribute('aria-disabled',String(control.dataset.unavailable==='true'));
     else if(previous.aria===null)control.removeAttribute('aria-disabled');else control.setAttribute('aria-disabled',previous.aria);
    }
   }
  }
  const logsRow=$('logs-setting');
  if(logsRow){
   const logsBlocked=disabled('logs')&&disabled('logging');
   const logsNeeded=activeProfiles&&!logsBlocked?locked(actionsFor('logs')).concat(disabled('logging')?[]:locked(actionsFor('logging'))):[];
   const logsLocked=logsNeeded.length>0;
   logsRow.classList.toggle('gs-access-locked',logsLocked);
   logsRow.classList.toggle('gs-access-guardian-locked',logsLocked&&logsNeeded.some(a=>requiresGuardian(a)));
  }
  for(const element of document.querySelectorAll('[data-access-setting],[data-access-level-setting]')){if(!element.closest('#settings-dialog'))continue;const action=element.dataset.accessSetting||element.dataset.accessLevelSetting;const level=settingCategory(action);if(level==='advanced')element.dataset.settingLevel='advanced';else if(level==='basic')delete element.dataset.settingLevel;}
  const profileSettings=$('profile-menu-settings');if(profileSettings)profileSettings.hidden=document.body.classList.contains('gs-member')||(activeProfiles&&(!!rule('settings').hidden||mode('settings')==='disable'));
  accessObserver?.takeRecords();
 }
 function schedule(){if(!loaded||scheduled)return;scheduled=true;requestAnimationFrame(()=>{scheduled=false;refreshUI();});}
 const accessObserver=new MutationObserver(schedule);
 accessObserver.observe(document.body,{childList:true,subtree:true,attributes:true,attributeFilter:['data-access-action','data-access-setting','data-favorite']});
 async function intercept(event){
  const element=event.target.closest?.('[data-access-action],[data-access-setting]');if(!element)return;
  if(event.target.closest('#build-info,#profile-menu-settings,#settings-advanced,#open-library-manager,#open-family-controls,#open-family-controls-setup,#open-reset-settings,#reset-settings-confirm,#wipe-export-data'))return;
  if(event.target.closest('.gs-settings-close,.gs-cancel-action,[data-access-exempt]'))return;
  if(element.id==='cover-editor-folder'&&element.dataset.unavailable==='true'){event.preventDefault();event.stopImmediatePropagation();return;}
  const replay=event.target.closest('button,a,input,select');if(replay&&replaying.has(replay))return;
  const action=element.dataset.accessAction||element.dataset.accessSetting,actions=actionsFor(action);
  if(disabled(action)){event.preventDefault();event.stopImmediatePropagation();return;}
  // Export validates the selection first, then requests one approval for all selected data.
  if(action==='export'&&mode(action)==='guardian')return;
  if(event.type==='click'&&permit&&permit.actions.includes(action)&&(action==='playlistAdd'||event.target.closest('#edit-game-cover,#playlist-confirm-accept'))){
    event.preventDefault();event.stopImmediatePropagation();const target=event.target.closest('button,a');if(await enter(action)){replaying.add(target);target.click();replaying.delete(target);}return;
  }
  const required=locked(actions);if(!required.length){if(event.type==='click'&&element.dataset.menuScope&&actionsFor(element.dataset.menuScope).some(a=>['pin','guardian'].includes(mode(a)))&&!replaying.has(event.target.closest('button'))){event.preventDefault();event.stopImmediatePropagation();const target=event.target.closest('button');if(await enter(element.dataset.menuScope)){replaying.add(target);target.click();replaying.delete(target);}}return;}
  if(event.type==='keydown'&&!['Enter',' ','ArrowUp','ArrowDown','ArrowLeft','ArrowRight','F4'].includes(event.key))return;
  const target=event.target.closest('button,a,input,select,label[for]');
  if(event.type==='pointerdown'&&!target?.matches('select,input[type="range"]'))return;
  if(event.type==='click'&&target?.matches('select,input[type="range"]'))return;
  event.preventDefault();event.stopImmediatePropagation();
  if(await ask(actions)){refreshUI();const scope=element.dataset.menuScope;if(scope&&!await enter(scope))return;if(event.type==='click'&&target){replaying.add(target);target.click();replaying.delete(target);}else if(target?.matches('select')&&window.GameShelfSelect)window.GameShelfSelect.open(target,event.type==='keydown');else target?.focus({preventScroll:true});}
 }
 document.addEventListener('click',intercept,true);document.addEventListener('pointerdown',intercept,true);document.addEventListener('keydown',intercept,true);
 $('pin-entry').addEventListener('input',clearPinError);
 $('pin-form').addEventListener('submit',async event=>{
  event.preventDefault();const button=$('pin-submit');if(button.disabled)return;button.disabled=true;if(!/^\d{4}$/.test($('pin-entry').value)){button.disabled=false;setPinError('Enter a 4-digit PIN.');showNotification('Enter a 4-digit PIN.','error');$('pin-entry').focus();return;}
  try{if(pinHandler){const handler=pinHandler;await handler($('pin-entry').value);closePrompt(true);return;}const payload={pin:$('pin-entry').value,actions:promptActions,remember:$('pin-remember').checked&&!$('pin-remember-option').hidden};if(promptGuardianID)payload.guardianID=promptGuardianID;const response=await http.raw('/api/access/unlock',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload)});const result=await http.readJSON(response);if(!response.ok)throw new Error(result?.message||'Could not unlock. Try again.');if(result.token)permit={token:result.token,actions:result.unlocked,until:result.expiresAt};else for(const action of result.unlocked)state.grants[action]=result.expiresAt;refreshUI();closePrompt(true);}
  catch(error){const message=error.message||'Could not unlock. Try again.';setPinError(message);showNotification(message,'error');$('pin-entry').value='';$('pin-entry').focus();}finally{button.disabled=false;}
 });
 for(const id of ['pin-close','pin-cancel'])$(id).addEventListener('click',()=>closePrompt(false));$('pin-dialog').addEventListener('cancel',event=>{event.preventDefault();closePrompt(false);});$('pin-dialog').addEventListener('close',()=>{if(!$('pin-dialog').open){clearPinError();if(promptResolve){const resolve=promptResolve;promptResolve=null;promptPromise=null;promptGuardianID='';resolve(false);}}});
 $('guardian-picker-close')?.addEventListener('click',()=>closeGuardianPicker(null));
 $('guardian-picker')?.addEventListener('cancel',event=>{event.preventDefault();closeGuardianPicker(null);});
 $('guardian-picker')?.addEventListener('close',()=>{if(!$('guardian-picker').open&&guardianPickerResolve){const resolve=guardianPickerResolve;guardianPickerResolve=null;guardianPickerPromise=null;resolve(null);}});
 $('family-remember-enabled').addEventListener('change',()=>{$('family-remember-minutes').disabled=!$('family-remember-enabled').checked;});
 document.addEventListener('click',event=>{if(event.target.closest?.('a[href^="/download"],a[href^="/api/game-file/"]')&&permit)setTimeout(()=>{permit=null;},0);});
 function controlHelp(action){
 const help={settings:'Open the Settings menu.',advanced:'Open the Advanced tab in Settings.',admin:'Manage Family Profiles, roles, and GameShelf Guardians. Protected by a GameShelf Guardian PIN while Family Profiles are enabled.',libraryManager:'Manage game locations, refresh timing, and library health.',sources:'Add, edit, or remove local folders and network locations.',storage:'Change where GameShelf saves its own data.',refresh:'Change automatic library scanning intervals.',health:'Enable reachability monitoring and choose its interval.',healthView:'View library reachability and connection history.',theme:'Choose this browser’s theme.',uiScale:'Adjust the interface size from 75% to 150%.',motion:'Adjust the speed of animations, or turn motion off.',tileAnimation:'Animate game tiles as the library loads.',buttonHints:'Show GameShelf hints when hovering over controls.',staticTitles:'Keep game names visible below covers.',placeholderArt:'Show GameShelf artwork for games without covers.',cardDepth:'Add soft shadows and depth to game tiles.',stretchDefault:'Set the default cover fit; individual games can override it.',playlistFeature:'Show Playlist tools for collecting downloads.',listImages:'Display cover previews in list view.',favoritesFirst:'Place favorite games ahead of other games.',pinnedStars:'Keep active favorite stars visible on cards.',hoverNames:'Reveal the game name on hover.',listOpacity:'Choose the background opacity of list tiles.',recentRange:'Choose how many days count as Recently Added.',imageExpand:'Open a larger list image with one click, two clicks, or never.',export:'Download a backup of selected GameShelf data.',restore:'Replace selected saved data using a backup ZIP.',logging:'Choose the log sources and retention limits.',logs:'View, copy, or download application logs.',setup:'Resume unfinished first-time setup.',wipe:'Permanently remove all GameShelf data. Original game files stay untouched.',covers:'Edit artwork and its fit without changing original game files.',titles:'Change the title displayed by GameShelf.',favoriteAdd:'Mark a game as a favorite.',favoriteRemove:'Remove a game from favorites.',metadata:'Reset a game’s saved metadata.',playlistAdd:'Add games to the download Playlist.',playlistRemove:'Remove games from or clear the Playlist.',downloads:'Download games and individual files.'};
 return help[action]||labels()[action]+' controls.';
 }
 const ruleGroupOrder = ['Settings access', 'Appearance', 'Library View', 'Data and Diagnostics', 'Game actions', 'Library Manager'];
 const accessModeOptions = [
   ['allow', 'Allow', ''],
   ['pin', 'Require PIN', 'Ask for the current user’s profile PIN. Cannot authorize Guardian-managed settings.'],
   ['guardian', 'Guardian PIN', 'Only a GameShelf Guardian PIN can approve this action.'],
   ['disable', 'Disable', '']
 ];

 function renderRules(container, {
   actions = {},
   groups = {},
   levels = {},
   rules = {},
   variant = 'role',
   configured = false
 } = {}) {
   const root = typeof container === 'string' ? $(container) : container;
   const isFamily = variant === 'family';
   const columns = root.querySelector('.gs-role-columns');
   root.replaceChildren();
   if (columns) root.append(columns);

   const entries = Object.entries(actions).sort((a, b) => {
     const ga = groups?.[a[0]] || 'Game actions';
     const gb = groups?.[b[0]] || 'Game actions';
     return ruleGroupOrder.indexOf(ga) - ruleGroupOrder.indexOf(gb) ||
       (a[0] === 'libraryManager' ? -1 : b[0] === 'libraryManager' ? 1 : a[1].localeCompare(b[1]));
   });

   let previousGroup = '';
   let section = null;
   for (const [action, label] of entries) {
     const group = groups?.[action] || 'Game actions';
     if (group !== previousGroup) {
       section = document.createElement('fieldset');
       section.className = 'gs-family-group';
       const heading = document.createElement('legend');
       heading.className = 'gs-family-group-title';
       heading.textContent = group;
       section.append(heading);
       root.append(section);
       previousGroup = group;
     }

     const currentRule = rules?.[action] || {};
     const row = document.createElement('div');
     row.className = isFamily ? 'gs-family-rule' : 'gs-role-rule';
     row.dataset.action = action;

     const name = document.createElement('span');
     name.textContent = label;
     name.tabIndex = 0;
     name.dataset.tooltip = controlHelp(action);

     const gate = action === 'settings' || action === 'advanced';
     const admin = action === 'admin';
     const guardianManaged = isGuardianManaged(action);
     const guardianOnlyRole = !isFamily && guardianManaged;
     const guardianProtected = guardianOnlyRole || ((action === 'export' || action === 'restore') && (!isFamily || configured));
     const select = document.createElement('select');
     select.className = isFamily ? 'gs-family-access' : 'gs-role-mode';
     select.setAttribute('aria-label', label + ' access');
     for (const [value, text, tooltip] of accessModeOptions) {
       if (isFamily && (gate || admin) && value === 'disable') continue;
       if (guardianProtected && (value === 'allow' || value === 'pin')) continue;
       if (isFamily && guardianManaged && value === 'pin') continue;
       const option = document.createElement('option');
       option.value = value;
       option.textContent = text;
       if (tooltip) option.dataset.tooltip = tooltip;
       select.append(option);
     }
     select.value = action === 'wipe'
       ? 'guardian'
       : guardianProtected
         ? (currentRule.mode === 'disable' ? 'disable' : 'guardian')
         : isFamily && admin
           ? (configured ? 'guardian' : 'allow')
           : (isFamily && guardianManaged && currentRule.mode === 'pin')
             ? 'guardian'
             : currentRule.mode || 'allow';
     select.disabled = action === 'wipe' || (isFamily && admin && configured);
     if (action === 'wipe') select.dataset.tooltip = 'Wipe requires a GameShelf Guardian PIN while family profiles are enabled.';
     else if (guardianOnlyRole) select.dataset.tooltip = label + ' is managed by GameShelf Guardians and requires a Guardian PIN (or Disable) for non-Guardian roles.';
     else if (guardianProtected) select.dataset.tooltip = label + ' requires a GameShelf Guardian PIN (or Disable) while family profiles are enabled.';

     let category;
     const defaultLevel = levels?.[action];
     if (defaultLevel) {
       category = document.createElement('select');
       category.className = isFamily ? 'gs-family-level' : 'gs-role-level';
       category.setAttribute('aria-label', label + ' category');
       for (const value of ['basic', 'advanced']) {
         const option = document.createElement('option');
         option.value = value;
         option.textContent = value === 'basic' ? 'Basic' : 'Advanced';
         category.append(option);
       }
       category.value = currentRule.level || defaultLevel;
     } else {
       category = document.createElement('span');
       category.className = isFamily ? 'gs-family-category-note' : 'gs-role-category-note';
       if (isFamily) category.dataset.kind = managerTools.has(action) ? 'manager' : 'none';
       const dash = document.createElement('span');
       dash.setAttribute('aria-hidden', 'true');
       dash.textContent = '—';
       const srText = document.createElement('span');
       srText.className = 'gs-sr-only';
       srText.textContent = 'Not applicable';
       category.append(dash, srText);
     }

     const visible = document.createElement('input');
     visible.type = 'checkbox';
     if (!isFamily) visible.className = 'gs-role-visible';
     visible.checked = !currentRule.hidden;
     visible.disabled = isFamily && (gate || admin);
     visible.setAttribute('aria-label', 'Show ' + label + ' controls');

     if (isFamily) {
       row.append(name, select, category, visible);
     } else {
       const field = (caption, control) => {
         const unavailable = control.matches('span');
         const wrapper = document.createElement(unavailable ? 'div' : 'label');
         const text = document.createElement('span');
         wrapper.className = unavailable ? 'gs-role-field gs-role-field-unavailable' : 'gs-role-field';
         text.textContent = caption;
         wrapper.append(text, control);
         return wrapper;
       };
       const visibility = document.createElement('label');
       visibility.className = 'gs-role-visibility';
       const show = document.createElement('span');
       show.textContent = 'Show';
       visibility.append(show, visible);
       row.append(name, field('Access', select), field('Category', category), visibility);
     }
     section.append(row);
   }
 }

 function readRules(container, baseRules = null) {
   const root = typeof container === 'string' ? $(container) : container;
   const rules = {};
   for (const row of root.querySelectorAll('[data-action]')) {
     const action = row.dataset.action;
     const modeControl = row.querySelector('.gs-family-access, .gs-role-mode');
     const visibleControl = row.querySelector('.gs-role-visible, input[type="checkbox"]');
     const categoryControl = row.querySelector('.gs-family-level, .gs-role-level');
     rules[action] = {
       ...(baseRules?.[action] || {}),
       mode: modeControl.value,
       hidden: !visibleControl.checked,
       ...(categoryControl ? { level: categoryControl.value } : {})
     };
   }
   return rules;
 }

 function policyRows() {
   renderRules($('family-rules'), {
     actions: labels(),
     groups: state.groups,
     levels: state.levels,
     rules: state.policy?.rules || {},
     variant: 'family',
     configured: state.configured
   });
 }
 function waitDialogClosed(dialog){
  if(!dialog||(!dialog.dataset.closing&&!dialog.dataset.closePending))return Promise.resolve();
  return new Promise(resolve=>{
   const done=()=>{clearTimeout(timer);resolve();};
   const timer=setTimeout(done,(typeof motionDuration==='function'?motionDuration(160):160)+60);
   dialog.addEventListener('close',done,{once:true});
  });
 }
 async function prepareFamily(requireAdmin = false){
  if(!loaded)await refresh();
  const active=profilesEnabled();
  if(!active&&!requireAdmin){
   await refresh();
   $('family-status').textContent='';
   return true;
  }
  if(state.configured&&!await enter('admin'))return false;
  await refresh(true);
  const remember=state.policy.remember||{enabled:true,minutes:5};
  $('family-remember-enabled').checked=remember.enabled;
  $('family-remember-minutes').value=remember.minutes;
  $('family-remember-minutes').disabled=!remember.enabled;
  $('family-new-pin').value='';$('family-confirm-pin').value='';
  $('family-pin-label').textContent=state.configured?'New PIN':'PIN';
  $('family-status').textContent='';
  policyRows();
  return true;
 }
 async function openFamily(){
  if(familyOpening){
   if(!familyOpeningCancelled){
    if($('pin-dialog')?.open&&!$('pin-dialog').dataset.closing)$('pin-entry')?.focus({preventScroll:true});
    return familyOpening;
   }
   await familyOpening.catch(()=>{});
   if(familyOpening&&!familyOpeningCancelled)return familyOpening;
  }
  familyOpeningCancelled=false;
  const run=(async()=>{
   await waitDialogClosed($('family-controls-dialog'));
   if(await prepareFamily(false)){await window.GameShelfProfiles?.refreshControls?.();openModal($('family-controls-dialog'));}
  })();
  familyOpening=run;
  try{return await run;}finally{if(familyOpening===run){familyOpening=null;familyOpeningCancelled=false;}}
 }
 async function openPIN(selectedGuardian){
  if(pinSettingsResolve)return false;
  if(!await prepareFamily(true))return false;
  const profileData=await (await window.fetch('/api/profiles?manage=1')).json();
  guardianProfiles=profileData.profiles||[];
  const profilesEnabled=!!(profileData.enabled||window.GameShelfProfiles?.isEnabled?.());
  const select=$('family-guardian-select');
  select.replaceChildren();
  const existing=state.guardians||[];
  const slots=state.configured&&profilesEnabled
   ?(existing.length?existing.map(g=>g.id):['guardian-1'])
   :['guardian-1','guardian-2'];
  for(const slot of slots){
   const g=existing.find(item=>item.id===slot);
   const option=document.createElement('option');
   option.value=slot;
   option.textContent=g?.name||(slot==='guardian-2'?'Add Another Guardian PIN':'Guardian 1');
   select.append(option);
  }
  $('family-new-pin').value='';$('family-confirm-pin').value='';
  $('family-pin-title').textContent=state.configured?'Guardian PIN Settings':'Create Guardian PIN';
  $('family-pin-intro').textContent=state.configured?'Change a Guardian’s PIN or configure PIN remembrance. To add a new Guardian profile, use Add Profile or Promote to Guardian in Profile Manager.':'A Guardian PIN protects shared settings and approves restricted changes. Family Profiles requires at least one Guardian profile and PIN.';
  $('family-guardian-field').hidden=!state.configured||select.options.length<=1;
  select.value=(selectedGuardian&&[...select.options].some(o=>o.value===selectedGuardian))?selectedGuardian:(select.options[0]?.value||'guardian-1');
  syncGuardianName();
  $('family-pin-label').textContent=state.configured?'New PIN':'PIN';
  pinSettingsSaved=false;
  openModal($('family-pin-dialog'));
  return new Promise(resolve=>pinSettingsResolve=resolve);
 }
 for(const id of ['open-family-controls'])$(id).addEventListener('click',()=>openFamily().catch(error=>showNotification(error.message)));
 $('family-controls-close').addEventListener('click',()=>$('family-controls-dialog').close());
 $('family-configure').addEventListener('click',async()=>{try{if(await prepareFamily(true))openModal($('family-dialog'));}catch(error){showNotification(error.message,'error');}});
 for(const id of ['family-close','family-cancel'])$(id).addEventListener('click',()=>$('family-dialog').close());
 async function savePolicy(pin, remember, button) {
   const rules = readRules('family-rules');
   if (!state.configured && !pin && Object.entries(rules).some(([action, item]) => ['pin', 'guardian'].includes(item.mode) && !['wipe', 'export', 'restore'].includes(action))) {
     showNotification('An item requiring a PIN has been selected, but no PIN has been set.', 'error');
     return false;
   }
   const creating = !state.configured;
   button.disabled = true;
   try {
     const response = await window.fetch('/api/access', {
       method: 'PUT',
       headers: { 'Content-Type': 'application/json' },
       body: JSON.stringify({
         newPin: pin,
         currentPin: button.id === 'family-pin-save' ? $('family-current-pin').value : undefined,
         guardianID: $('family-guardian-select').value || 'guardian-1',
         guardianName: button.id === 'family-pin-save' ? $('family-guardian-name').value.trim() : undefined,
         policy: { rules, remember }
       })
     });
     const saved = await http.readJSON(response);
     if (!response.ok) throw new Error(saved?.message || await response.text());
     permit = null;
     menuLease = null;
     await refresh();
     if (saved?.lease) {
       menuLease = saved;
     } else if (saved?.created && pin) {
       const unlocked = await http.raw('/api/access/unlock', {
         method: 'POST',
         headers: { 'Content-Type': 'application/json' },
         body: JSON.stringify({ pin, actions: ['admin'], remember: false })
       });
       const grant = await http.readJSON(unlocked);
       if (unlocked.ok && grant?.token) {
         permit = { token: grant.token, actions: grant.unlocked, until: grant.expiresAt };
         await enter('admin');
       }
     }
     await loadServerSettings();
     showSaveFeedback(button);
     showNotification(creating && pin ? 'Guardian PIN created.' : pin ? 'Guardian PIN saved.' : 'Family controls saved.');
     return true;
   } catch (error) {
     showNotification(error.message || 'Could not save family controls.', 'error');
     return false;
   } finally {
     button.disabled = false;
   }
 }
 $('family-save').addEventListener('click',async()=>{if(await savePolicy('',state.policy.remember||{enabled:true,minutes:5},$('family-save')))$('family-dialog').close();});
 function syncGuardianName(){
  $('family-current-pin').value='';
  const id=$('family-guardian-select').value||'guardian-1';
  const exists=!!state.guardians?.some(g=>g.id===id);
  const linked=guardianProfiles.find(p=>p.usesGuardianPIN&&(p.guardianID||'guardian-1')===id);
  $('family-current-pin-field').hidden=!exists;
  $('family-guardian-name').value=linked?.nickname||state.guardians?.find(g=>g.id===id)?.name||'';
  $('family-guardian-name').disabled=!!linked;
  $('family-guardian-name').closest('label').dataset.tooltip=linked?'Rename this Guardian by editing its profile in Profile Manager.':'';
  $('family-guardian-remove').hidden=!exists;
  $('family-guardian-name').placeholder=id==='guardian-2'?'Guardian 2':'Guardian 1';
  for(const option of $('family-guardian-select').options){
   const g=state.guardians?.find(item=>item.id===option.value);
   const lp=guardianProfiles.find(p=>p.usesGuardianPIN&&(p.guardianID||'guardian-1')===option.value);
   option.textContent=lp?.nickname||g?.name||'Add Another Guardian PIN';
  }
 }
 $('family-guardian-select').addEventListener('change',()=>{syncGuardianName();$('family-new-pin').value='';$('family-confirm-pin').value='';});
 $('family-guardian-remove').addEventListener('click',()=>GameShelfProfiles.removeGuardian($('family-guardian-select').value));
 for(const id of ['family-pin-close','family-pin-cancel'])$(id).addEventListener('click',()=>$('family-pin-dialog').close());
 $('family-pin-save').addEventListener('click',async()=>{
  const guardianID=$('family-guardian-select').value||'guardian-1',wasConfigured=state.configured,pin=$('family-new-pin').value,minutes=Number($('family-remember-minutes').value);
  if((!state.configured||pin||!state.guardians?.some(g=>g.id===guardianID))&&(!/^\d{4}$/.test(pin)||pin!==$('family-confirm-pin').value)){showNotification('Enter the same 4-digit PIN twice.','error');return;}
  if(!Number.isInteger(minutes)||minutes<1||minutes>60){showNotification('Choose 1–60 minutes.','error');return;}
  if(await savePolicy(pin,{enabled:$('family-remember-enabled').checked,minutes},$('family-pin-save'))){pinSettingsSaved=true;$('family-pin-dialog').close();policyRows();if(pin&&wasConfigured)$('family-dialog').close();}
 });
 async function applyLease(leaseResult){
  permit=null;
  if(leaseResult?.lease)menuLease={lease:leaseResult.lease,expiresAt:leaseResult.expiresAt,gates:leaseResult.gates||{admin:true}};
  else menuLease=null;
  await refresh();
 }
 $('family-pin-dialog').addEventListener('close',()=>{if($('family-pin-dialog').open)return;$('family-current-pin').value='';$('family-new-pin').value='';$('family-confirm-pin').value='';const resolve=pinSettingsResolve;pinSettingsResolve=null;resolve?.(pinSettingsSaved);});
 addEventListener('DOMContentLoaded',()=>closeOnBackdropClick($('family-pin-dialog')));
 addEventListener('DOMContentLoaded',()=>{closeOnBackdropClick($('pin-dialog'),()=>closePrompt(false));closeOnBackdropClick($('guardian-picker'),()=>closeGuardianPicker(null));closeOnBackdropClick($('family-dialog'));closeOnBackdropClick($('family-controls-dialog'));});
 function canBackgroundRefresh(){return loaded&&!familyOpening&&!promptPromise&&!guardianPickerPromise&&!$('family-controls-dialog')?.open&&!$('family-dialog')?.open&&!$('family-pin-dialog')?.open&&!$('profiles-dialog')?.open;}
 addEventListener('focus',()=>{if(canBackgroundRefresh())refresh().catch(()=>{});});setInterval(()=>{if(document.visibilityState==='visible'&&canBackgroundRefresh())refresh().catch(()=>{});},30000);
 async function enter(action){
  const pending=pendingLeaves.get(action)||pendingLeaves.get('settings');
  if(pending)await pending.catch(()=>{});
  const level=action==='settings'&&typeof settingsLevel!=='undefined'?settingsLevel:undefined;
  const response=await window.fetch('/api/access/enter',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action,level})});
  if(response.status===428&&!state.configured&&['settings','advanced'].includes(action)){await openFamily();await openPIN();return false;}
  if(response.ok&&response.status!==204){const result=await http.readJSON(response);if(result?.lease)menuLease=result;refreshUI();}if(response.ok&&['libraryManager','sources','storage','refresh','logging','health'].includes(action)&&!await loadServerSettings()){showNotification('Could not load settings. Please try again.','error');return false;}return response.ok;
 }
 async function leave(scope) {
   if (!menuLease) return;
   const headers = { 'Content-Type': 'application/json', 'X-GameShelf-Menu': menuLease.lease };
   if (scope === 'settings') {
     menuLease = null;
   } else {
     delete menuLease.gates?.[scope];
     if (!menuLease.gates || !Object.keys(menuLease.gates).length) menuLease = null;
   }
   const run = (async () => {
     await http.raw('/api/access/leave', { method: 'POST', headers, body: JSON.stringify({ scope }) });
     refreshUI();
   })();
   pendingLeaves.set(scope, run);
   try { await run; } finally { if (pendingLeaves.get(scope) === run) pendingLeaves.delete(scope); }
 }
 for(const [id,scope]of [['settings-dialog','settings'],['family-dialog','admin'],['family-controls-dialog','admin'],['library-manager-dialog','libraryManager']])$(id).addEventListener('close',()=>{if($(id).open)return;if(scope==='admin'&&($('profiles-dialog').open||$('family-controls-dialog').open||$('family-dialog').open||$('family-pin-dialog').open||$('profile-wizard-dialog')?.open))return;leave(scope).catch(()=>{});});

 for(const [id,scope,dialog]of [['open-reset-settings','wipe','reset-settings-dialog'],['open-server-settings','sources','server-settings-dialog'],['open-refresh-settings','refresh','refresh-settings-dialog'],['configure-logs','logging','log-config-dialog'],['view-logs','logs','logs-dialog'],['open-library-health','healthView','health-dialog'],['health-configure','health','health-config-dialog'],['export-library-data','export','export-dialog'],['open-library-restore','restore','restore-dialog'],['edit-game-cover','covers','cover-editor-dialog'],['open-recent-settings','recentRange','recent-settings-dialog']]){if($(id))$(id).dataset.menuScope=scope;if($(dialog)&&scope!=='wipe')$(dialog).addEventListener('close',()=>{if($(dialog).open)return;leave(scope).catch(()=>{});});}
 for(const id of ['reset-settings-dialog','wipe-final-dialog'])$(id).addEventListener('close',()=>setTimeout(()=>{if(!$('reset-settings-dialog').open&&!$('wipe-final-dialog').open)leave('wipe').catch(()=>{});},0));
 $('family-dialog').addEventListener('close',()=>{if($('family-dialog').open)return;refresh().catch(()=>{});});
 async function promptPIN(label,handler,options={}){if(promptPromise)await promptPromise;pinHandler=handler;promptActions=[];promptGuardianID='';renderPinContext({isGuardian:!!options.guardian,actor:{name:options.name||label,avatar:options.avatar||''},explainer:options.explainer||''});$('pin-action-label').textContent=label;$('pin-entry').setAttribute('aria-label',(options.guardian?'Guardian PIN for ':'PIN for ')+label);$('pin-remember-option').hidden=true;clearPinError();$('pin-entry').value='';return openPinPrompt();}
 window.GameShelfAccess = {
   fresh: async (actions, options = {}) => { await refresh(); return ask([...new Set(actions)], true, options); },
   chooseGuardian,
   isGuardianManaged,
   actionsFor,
   available: action => (!profilesEnabled() && state.configured) || (!rule(action).hidden && mode(action) !== 'disable'),
   configured: () => state.configured,
   guardians: () => state.guardians || [],
   isBusy: () => Boolean(familyOpening || promptPromise || guardianPickerPromise),
   help: controlHelp,
   renderRules,
   readRules,
   openPIN,
   promptPIN,
   initialize: refresh,
   refresh,
   refreshUI,
   mode,
   ask,
   enter,
   openFamily,
   leave,
   applyLease,
   canUse: action => mode(action) === 'allow' || unlocked(action)
 };
})();
