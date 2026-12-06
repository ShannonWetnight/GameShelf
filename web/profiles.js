/* Personal shelves use their own identity; the shared Guardian PIN protects management. */
(() => {
 const $=id=>document.getElementById(id),builtins=new Set(['child','adult','administrator']);
 let state={enabled:false,profiles:[]},management,catalog=[],editing,editingRole,editingGroup,groupLibraries=new Set(),pendingRemoval,required=false,initializing,enabledDraft=false,themePreviewed=false;
 const notifyError=error=>showNotification(error.message||'Could not save these choices.','error');
 async function request(url,options){const response=await fetch(url,options);if(!response.ok){const text=await response.text();let message=text;try{message=JSON.parse(text).message||text;}catch{}throw new Error(message||'GameShelf could not complete that request.');}return response.status===204?null:response.json();}
 async function ownerAccess(){if(!await GameShelfAccess.enter('admin'))throw new Error('Guardian approval is required.');}
 const post=async body=>{await ownerAccess();return request('/api/profiles',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});};
 function button(text,action,danger=false){const node=document.createElement('button');node.type='button';node.className=danger?'gs-danger-action':'gs-detail-action';node.textContent=text;node.addEventListener('click',()=>Promise.resolve(action()).catch(notifyError));return node;}
 function iconButton(label,action,path,danger=false,baseClass='gs-settings-close'){const node=button('',action,danger);node.className=baseClass+(danger?' gs-danger-icon':'');node.setAttribute('aria-label',label);node.dataset.tooltip=label;node.innerHTML='<svg viewBox="0 0 24 24" aria-hidden="true"><path d="'+path+'"/></svg>';return node;}
 function roleName(id){return management?.roles?.[id]?.name||state.roleNames?.[id]||({administrator:'Guardian',child:'Child',adult:'Adult'}[id])||id;}
 const nicknamePools={
 retro: ['Mario','Luigi','Peach','Daisy','Yoshi','Toad','Bowser','Donkey Kong','Diddy Kong','Dixie Kong','Link','Zelda','Samus Aran','Kirby','Meta Knight','King Dedede','Fox McCloud','Falco Lombardi','Captain Falcon','Ness','Lucas','Pit','Palutena','Sonic','Tails','Knuckles','Amy Rose','Dr. Robotnik','Mega Man','Proto Man','Roll','Pac-Man','Ms. Pac-Man','Bomberman','Q*bert','Frogger','Alex Kidd','Ristar','Sparkster','Earthworm Jim','Rayman','Crash Bandicoot','Spyro','Coco Bandicoot','Jak','Daxter','Banjo','Kazooie','Conker','Bub','Bob','Arthur','Simon Belmont','Ryu','Ken Masters','Chun-Li','Guile','Blanka','M. Bison','Mai Shiranui','Terry Bogard','Liu Kang','Kitana','Raiden','Sub-Zero','Scorpion','Axel Stone','Blaze Fielding','Billy Lee','Jimmy Lee','Guybrush Threepwood','Elaine Marley','Roger Wilco','Commander Keen'],
 space: ['Master Chief','Cortana','The Arbiter','Sergeant Johnson','Commander Shepard','Garrus Vakarian','Tali Zorah','Liara T Soni','Urdnot Wrex','Mordin Solus','EDI','Legion','Joker','James Vega','Samus Aran','Ridley','Captain Olimar','Louie','Fox McCloud','Falco Lombardi','Slippy Toad','Peppy Hare','James Raynor','Sarah Kerrigan','Artanis','Zeratul','Tassadar','Nova Terra','Isaac Clarke','Ellie Langford','Selene Vassos','Sam Porter Bridges','Ratchet','Clank','Rivet','Captain Qwark','Starkiller','Cal Kestis','BD-1','Revan','Bastila Shan','Kyle Katarn','Dash Rendar','Jyn Erso','Leia Organa','Luke Skywalker','Han Solo','Chewbacca','Ahsoka Tano','Din Djarin','Grogu','Spock','Jean-Luc Picard','Kathryn Janeway','Kara Thrace','Rocket Raccoon','Star-Lord'],
 fantasy: ['Link','Zelda','Midna','Impa','Urbosa','Daruk','Mipha','Revali','Tulin','Sidon','Riju','Ganondorf','Cloud Strife','Tifa Lockhart','Aerith Gainsborough','Barret Wallace','Yuffie Kisaragi','Zack Fair','Sephiroth','Squall Leonhart','Rinoa Heartilly','Vivi Ornitier','Zidane Tribal','Garnet Til Alexandros','Tidus','Yuna','Auron','Rikku','Noctis Lucis Caelum','Lightning','Terra Branford','Celes Chere','Edgar Figaro','Crono','Marle','Lucca','Frog','Magus','Serge','Kid','Geralt of Rivia','Ciri','Yennefer','Triss Merigold','Dandelion','Dovahkiin','Lydia','Serana','Paarthurnax','Aloy','Rost','Atreus','Kratos','Freya','Mimir','Faye','Baldur','Sora','Kairi','Riku','Aqua','Terra','Ventus','Shulk','Fiora','Pyra','Mythra','Rex','Noah','Mio','Amaterasu','Issun','Hollow Knight','Hornet','Ori','Naru','Ku','Shovel Knight','Plague Knight'],
 tech: ['Jill Valentine','Chris Redfield','Leon Kennedy','Claire Redfield','Ada Wong','Rebecca Chambers','Dante','Vergil','Nero','Bayonetta','Jeanne','Solid Snake','Raiden','Otacon','Revolver Ocelot','The Boss','Sam Fisher','Faith Connors','Adam Jensen','JC Denton','Alyx Vance','Gordon Freeman','Barney Calhoun','Chell','GLaDOS','Wheatley','Atlas','P-body','D.Va','Tracer','Winston','Mercy','Lucio','Sombra','Echo','Genji','Hanzo','Kiriko','Sojourn','Baptiste','Johnny Silverhand','Judy Alvarez','Panam Palmer','Viktor Vektor','Aiden Pearce','Marcus Holloway','Wrench','NiGHTS','Ulala','Beat','Gum','Corn','Chai','Peppermint','Korsica','Bastion','Zero','Axl','X','Tron Bonne','Jill Stingray'],
 cozy: ['Kirby','Yoshi','Toadette','Rosalina','Luma','Captain Toad','Birdo','Isabelle','Tom Nook','K.K. Slider','Blathers','Celeste','Brewster','Kappn','Sable','Mabel','Label','Pascal','Gulliver','Pikachu','Eevee','Bulbasaur','Charmander','Squirtle','Jigglypuff','Snorlax','Mew','Mewtwo','Togepi','Chikorita','Cyndaquil','Totodile','Rowlet','Torchic','Mudkip','Treecko','Sprigatito','Fuecoco','Quaxly','Piplup','Turtwig','Chimchar','Sylveon','Espeon','Umbreon','Leafeon','Glaceon','Vulpix','Alolan Vulpix','Mimikyu','Sackboy','Astro Bot','Klonoa','Hat Kid','Madeline','Theo','Mae Borowski','Gregg Lee','Bea Santello','Abigail','Sebastian','Penny','Leah','Elliott','Linus','Krobus','Junimo','Stella','Daffodil','Slime Rancher','Beatrix LeBeau','Chao','Ooblet','Ralsei','Niko'],
 shadow: ['Alucard','Richter Belmont','Trevor Belmont','Sypha Belnades','Maria Renard','Soma Cruz','Shanoa','Raziel','Kain','Garrett','Corvo Attano','Emily Kaldwin','Daud','Billie Lurk','Dishonored Outsider','Batman','Nightwing','Batgirl','Catwoman','Raven','Morrigan Aensland','Demitri Maximoff','Doom Slayer','B.J. Blazkowicz','Duke Nukem','Caleb','Gordon Freeman','Alan Wake','Saga Anderson','Jesse Faden','Max Payne','Mona Sax','Lara Croft','Nathan Drake','Chloe Frazer','Elena Fisher','Victor Sullivan','Ezio Auditore','Altair Ibn-La Ahad','Kassandra','Bayek','Aya','Evie Frye','Jacob Frye','Edward Kenway','Arno Dorian','Eivor','Phoenix Wright','Miles Edgeworth','Maya Fey','Professor Layton','Luke Triton','Carmen Sandiego','Sly Cooper','Bentley','Murray']
 };
 const nicknameThemes={retro:'retro',cartridge:'retro',neon:'tech',ion:'tech',lattice:'tech',cosmos:'space',rose:'cozy',midnight:'shadow',dark:'shadow',rain:'cozy',storm:'shadow',autumn:'fantasy'};
 function randomNickname(){let theme=$('profile-theme').value;if(theme==='system'||theme==='random')theme=document.documentElement.dataset.theme;const pool=nicknamePools[nicknameThemes[theme]]||[...new Set(Object.values(nicknamePools).flat())],old=$('profile-nickname').value;let choices=pool.filter(name=>name!==old);const value=choices[crypto.getRandomValues(new Uint32Array(1))[0]%choices.length];$('profile-nickname').value=value;$('profile-nickname').dispatchEvent(new Event('input',{bubbles:true}));animateControl($('profile-random-name'));const svg=$('profile-random-name').querySelector('svg');svg.animate?.([{transform:'rotate(0) scale(1)'},{transform:'rotate(-22deg) scale(1.12)'},{transform:'rotate(18deg) scale(1.05)'},{transform:'rotate(0) scale(1)'}],{duration:typeof motionDuration==='function'?motionDuration(350):350,easing:'ease-out'});}
 $('profile-random-name').addEventListener('click',randomNickname);
 const roleHelp=id=>({administrator:'Guardian: administers the shared shelf, profiles, and permissions.',adult:'Adult: browse and personalize the shelf, with Guardian approval for administration.',child:'Child: enjoy the allowed games without changing shared administration.'}[id]||'Custom role. Its permissions combine when multiple Roles and Groups are enabled.');
 function roleTone(id){const seen=new Set();while(management?.roles?.[id]?.template&&!builtins.has(id)&&!seen.has(id)){seen.add(id);id=management.roles[id].template;}return builtins.has(id)?id:'';}
 const palette={administrator:'#ffc34f',adult:'#70b8ff',child:'#65d98c'};
 function roleColor(id){return id==='administrator'?palette.administrator:management?.roles?.[id]?.color||state.roleColors?.[id]||palette[roleTone(id)]||'#70b8ff';}
 function colorInput(kind,item,fallback){const input=$(kind+'-color');input.value=item?.color||fallback;input.dataset.initial=input.value;input.disabled=kind==='role'?item?.id==='administrator':item?.id==='g-guardians';$(kind+'-color-field').dataset.tooltip=input.disabled?'GameShelf Guardians always use the Guardian gold color.':'Choose a '+kind+' color';}
 function chosenColor(kind,item){const input=$(kind+'-color');return input.disabled?'':input.value===input.dataset.initial?item?.color||'':input.value;}
 function roleBadge(id){const span=document.createElement('span');span.className='gs-role-badge';span.dataset.role=roleTone(id)||id;span.dataset.roleId=id;span.textContent=roleName(id);const color=management?.roles?.[id]?.color||state.roleColors?.[id];if(color&&id!=='administrator')span.style.setProperty('--role-color',color);span.dataset.tooltip=roleHelp(id);return span;}
 function roleBadges(roles,profile){const area=document.createElement('div');area.className='gs-profile-badges';for(const id of roles||[]){const badge=roleBadge(id);if(id==='administrator'&&profile?.usesGuardianPIN)badge.prepend(guardianMark(profile));area.append(badge);}return area;}
 function choice(text,value,checked){const label=document.createElement('label'),input=document.createElement('input');label.className='gs-profile-choice';input.type='checkbox';input.value=value;input.checked=checked;label.append(input,document.createTextNode(text));return label;}
 function clearIdentityState(){window.GameShelfLibraryView?.clear();if(document.body.classList.contains('gs-needs-setup'))return;if(typeof gamesCache!=='undefined')gamesCache=[];document.querySelectorAll('.gs-card').forEach(card=>card.remove());document.body.classList.add('gs-profile-required');}
 function persistIdentity(profile){const previous=localStorage.getItem('gameshelf:active-profile')||'',next=profile?.id||'';if(previous!==next){localStorage.setItem('gameshelf:playlist-profile:'+previous,localStorage.getItem('gameshelf:cart')||'[]');localStorage.setItem('gameshelf:cart',localStorage.getItem('gameshelf:playlist-profile:'+next)||'[]');for(const key of preferenceKeys)localStorage.removeItem('gameshelf:'+key);}if(profile)importPreferences(profile.preferences||{});localStorage.setItem('gameshelf:active-profile',next);sessionStorage.setItem('gameshelf:profile-context',next);}
 const genericUser='<svg viewBox="0 0 100 100" aria-hidden="true"><circle cx="50" cy="30" r="20"/><path d="M5 100V84a45 45 0 0 1 90 0v16Z"/></svg>';
 function avatarImage(value){if(!value){const placeholder=document.createElement('span');placeholder.className='gs-profile-placeholder';placeholder.innerHTML=genericUser;return placeholder;}const img=document.createElement('img');img.alt='';img.loading='lazy';img.addEventListener('error',()=>{if(img.isConnected)img.replaceWith(avatarImage(''));},{once:true});img.src=GameShelfAvatars.url(value);return img;}
 function editorPhoto(value){const button=$('profile-photo'),img=$('profile-photo-image'),hasPhoto=!!value;button.classList.toggle('has-photo',hasPhoto);img.hidden=!hasPhoto;if(hasPhoto)img.src=GameShelfAvatars.url(value);else img.removeAttribute('src');}
 function selfPhoto(value){const button=$('profile-self-photo'),img=$('profile-self-image'),hasPhoto=!!value;button.classList.toggle('has-photo',hasPhoto);img.hidden=!hasPhoto;button.querySelector('.gs-profile-placeholder')?.remove();if(hasPhoto)img.src=GameShelfAvatars.url(value);else {img.removeAttribute('src');button.prepend(avatarImage(''));}}
 function switcherPhoto(value){const switcher=$('profile-switcher'),fallbackSvg=switcher.querySelector('svg'),hasPhoto=!!value;switcher.querySelector('img')?.remove();switcher.classList.toggle('has-photo',hasPhoto);if(fallbackSvg)fallbackSvg.toggleAttribute('hidden',hasPhoto);if(!hasPhoto)return;const img=document.createElement('img');img.alt='';img.loading='eager';img.addEventListener('error',()=>{if(!img.isConnected)return;img.remove();switcher.classList.remove('has-photo');if(fallbackSvg)fallbackSvg.removeAttribute('hidden');},{once:true});img.src=GameShelfAvatars.url(value);switcher.append(img);}
 $('profile-photo-image').addEventListener('error',()=>{const img=$('profile-photo-image');if(!img.getAttribute('src'))return;img.hidden=true;$('profile-photo').classList.remove('has-photo');});
 $('profile-self-image').addEventListener('error',()=>{const button=$('profile-self-photo'),img=$('profile-self-image');if(!img.getAttribute('src'))return;img.hidden=true;button.classList.remove('has-photo');if(!button.querySelector('.gs-profile-placeholder'))button.prepend(avatarImage(''));});

 function guardianMark(profile){const mark=document.createElement('span');mark.className='gs-guardian-mark';mark.dataset.tooltip='Linked to '+(management?.guardians?.find(g=>g.id===(profile.guardianID||'guardian-1'))?.name||(profile.guardianID==='guardian-2'?'Guardian 2':'Guardian 1'));mark.innerHTML='<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2 3 6v6c0 5 9 10 9 10s9-5 9-10V6zM9 12l2 2 4-5"/></svg>';return mark;}
 async function loginProfile(profile,pin){const result=await request('/api/profiles/login',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({id:profile.id,pin})});if(result.changeRequired){state.active=null;required=true;clearIdentityState();$('profile-picker-close').hidden=true;$('profile-sign-out').hidden=true;setTimeout(()=>openSelfEditor(profile,true),typeof motionDuration==='function'?motionDuration(180):180);return;}persistIdentity(result.profile);if(result.showTour)sessionStorage.setItem('gameshelf:profile-tour',result.profile.id);localStorage.setItem('gameshelf:profile-change',String(Date.now()));location.reload();}
 function layoutPicker(){
  const dialog=$('profile-picker'),list=$('profile-picker-list');if(!list.children.length)return;
  const scale=typeof uiScale==='number'?uiScale:1,style=getComputedStyle(dialog),padding=parseFloat(style.paddingLeft)+parseFloat(style.paddingRight)+2;
  const width=innerWidth/scale-32-padding,height=innerHeight/scale-32,card=190,gap=12,count=Math.max(1,state.profiles.length),preferred=count<=5?count:3;
  const fits=columns=>{const rows=Math.min(columns,Math.ceil(count/columns));return columns*card+(columns-1)*gap<=width&&rows*card+(rows-1)*gap+130<=height;};
  const columns=fits(preferred)?preferred:fits(2)?Math.min(2,count):1;
  const size=Math.min(220,(width-(columns-1)*gap)/columns,Math.max(130,(height-130-(Math.min(Math.ceil(count/columns),columns)-1)*gap)/Math.min(Math.ceil(count/columns),columns)));
  dialog.style.width=(columns*size+(columns-1)*gap)+'px';list.style.gridTemplateColumns='repeat('+columns+',minmax(0,1fr))';
  const rows=Math.min(columns,Math.ceil(count/columns));list.style.maxHeight=(rows*size+(rows-1)*gap)+'px';
 }
 addEventListener('resize',layoutPicker);new MutationObserver(layoutPicker).observe(document.documentElement,{attributes:true,attributeFilter:['style']});
 function renderPicker(canClose=false){
  $('profile-picker-list').replaceChildren();$('profile-picker-close').hidden=!canClose;$('profile-sign-out').hidden=!state.active;
  for(const profile of state.profiles){const item=button('',async()=>{if(profile.pinRequired===false)await loginProfile(profile,'');else await GameShelfAccess.promptPIN(profile.nickname,pin=>loginProfile(profile,pin));});item.classList.add('gs-profile-tile');item.setAttribute('aria-label',profile.nickname);const caption=document.createElement('div'),name=document.createElement('span');caption.className='gs-profile-caption';name.className='gs-profile-name';name.textContent=profile.nickname;caption.append(name,roleBadges(profile.roles,profile));item.append(avatarImage(profile.avatar),caption);$('profile-picker-list').append(item);}
  if(!state.profiles.length){const p=document.createElement('p');p.textContent='Ask a Guardian to add a profile.';$('profile-picker-list').append(p);}layoutPicker();if(!$('profile-picker').open)openModal($('profile-picker'));
 }

 async function initialize(refresh=false){if(initializing){const ready=await initializing;if(!refresh)return ready;}initializing=(async()=>{state=await request('/api/profiles');if(typeof state.enabled!=='boolean')return true;$('profile-switcher').hidden=!state.enabled;
  if(!state.enabled){state.active=null;required=false;$('profile-picker').close();document.body.classList.remove('gs-profile-required');}
  switcherPhoto(state.active?.avatar||'');
  if(state.active){const old=sessionStorage.getItem('gameshelf:profile-context'),changed=old!==state.active.id||Object.entries(state.active.preferences||{}).some(([key,value])=>preferenceKeys.includes(key)&&localStorage.getItem('gameshelf:'+key)!==value);persistIdentity(state.active);if(changed){location.reload();return false;}const label='Personal Preferences · '+state.active.nickname;$('profile-switcher').dataset.tooltip=label;$('profile-switcher').setAttribute('aria-label',label);}
  else {$('profile-switcher').dataset.tooltip='Family profile';$('profile-switcher').setAttribute('aria-label','Family profile');if(!state.enabled&&localStorage.getItem('gameshelf:active-profile'))persistIdentity(null);}
  if(state.enabled&&state.needsProfile){required=true;clearIdentityState();document.body.classList.remove('gs-booting');renderPicker();return false;}document.body.classList.remove('gs-profile-required');required=false;return true;
 })();try{return await initializing;}finally{initializing=null;}}
 function offerTour(){if(!document.body.classList.contains('gs-needs-setup')&&state.active&&sessionStorage.getItem('gameshelf:profile-tour')===state.active.id){sessionStorage.removeItem('gameshelf:profile-tour');GameShelfTour.prepare();GameShelfTour.offer();}}
 $('profile-switcher').addEventListener('click',async()=>{if($('profile-self-dialog').open)return;const version=++selfOpenVersion;try{state=await request('/api/profiles');if(version!==selfOpenVersion||!state.enabled)return;if(state.needsProfile||!state.active||state.active.id==='guardian'){renderPicker(!state.needsProfile);return;}await openSelfEditor(state.active,false,version);}catch(error){if(version===selfOpenVersion)notifyError(error);}});
 $('profile-picker-close').addEventListener('click',()=>{if(!required)$('profile-picker').close();});$('profile-picker').addEventListener('cancel',event=>{if(required)event.preventDefault();});
 $('profile-sign-out').addEventListener('click',async()=>{selfOpenVersion++;try{clearIdentityState();await request('/api/profiles/logout',{method:'POST'});sessionStorage.removeItem('gameshelf:profile-context');localStorage.setItem('gameshelf:profile-change',String(Date.now()));location.reload();}catch(error){notifyError(error);}});
 $('profile-guardian').addEventListener('click',()=>GameShelfAccess.openFamily().catch(notifyError));
 addEventListener('storage',event=>{if(event.key==='gameshelf:profile-change'){clearIdentityState();location.reload();}});
 addEventListener('focus',async()=>{if(!state.enabled||management)return;try{const next=await request('/api/profiles');if(next.needsProfile||next.active?.id!==state.active?.id){clearIdentityState();location.reload();}}catch{}});
 $('profiles-pin').addEventListener('click',()=>openGuardians().catch(notifyError));
 function syncManagement(){const enabled=$('profiles-enabled').checked;enabledDraft=enabled;$('profiles-options').inert=!enabled;$('profiles-options').classList.toggle('gs-options-disabled',!enabled);$('family-open-profiles').disabled=!enabled;$('family-configure').disabled=!enabled;}
 function renderGuardians(){
  const select=$('guardians-select'),selected=select.value;select.replaceChildren();for(const guardian of management.guardians||[]){const option=document.createElement('option');option.value=guardian.id;option.textContent=guardian.name;select.append(option);}if([...select.options].some(o=>o.value===selected))select.value=selected;
  const linked=management.profiles.find(p=>p.usesGuardianPIN&&(p.guardianID||'guardian-1')===select.value),area=$('guardians-profiles');area.replaceChildren();
  if(linked){const card=button('',()=>editProfile(linked));card.classList.add('gs-guardian-profile','gs-profile-tile');const caption=document.createElement('div'),name=document.createElement('strong');caption.className='gs-profile-caption';name.className='gs-profile-name';name.textContent=linked.nickname;caption.append(name,roleBadges(['administrator'],linked));card.append(avatarImage(linked.avatar),caption);area.append(card);}else{const empty=document.createElement('p');empty.textContent=select.value?'No profile is linked to this Guardian PIN.':'Create a Guardian PIN to get started.';area.append(empty);}
  $('profiles-associate').disabled=!select.value||!!linked;$('profiles-associate').dataset.tooltip=linked?'This Guardian PIN already has an associated profile. Remove its link before linking another.':'Link this Guardian PIN to a new or existing profile.';
  $('guardians-unlink').hidden=!linked;$('guardians-add').hidden=(management.guardians||[]).length>=2;
 }
 async function openGuardians(){await reloadManagement();renderGuardians();openModal($('guardians-dialog'));}
 $('guardians-select').addEventListener('change',renderGuardians);$('guardians-close').addEventListener('click',()=>$('guardians-dialog').close());closeOnBackdropClick($('guardians-dialog'));
 $('guardians-pin-settings').addEventListener('click',()=>GameShelfAccess.openPIN($('guardians-select').value).catch(notifyError));
 $('guardians-add').addEventListener('click',()=>GameShelfAccess.openPIN((management.guardians||[]).some(g=>g.id==='guardian-1')?'guardian-2':'guardian-1').catch(notifyError));
 $('guardians-unlink').addEventListener('click',()=>openGuardianRemoval(false,$('guardians-select').value));
 $('family-pin-dialog').addEventListener('close',()=>{if($('guardians-dialog').open)reloadManagement().then(renderGuardians).catch(notifyError);});
  function renderManagement() {
    $('profiles-enabled').checked = enabledDraft;
    $('profiles-list').replaceChildren();
    const add = button('', () => editProfile());
    add.id = 'profile-add';
    add.classList.add('gs-profile-add');
    add.setAttribute('aria-label', 'Add Profile');
    add.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="9" cy="7" r="4"/><path d="M1 22v-3a8 8 0 0 1 16 0v3M19 8v8m-4-4h8"/></svg><span>Add Profile</span>';
    $('profiles-list').append(add);

    for (const profile of [...management.profiles]) {
      const row = document.createElement('article');
      row.className = 'gs-profile-row gs-profile-entry';
      const media = document.createElement('div');
      media.className = 'gs-profile-media';
      const summary = document.createElement('div');
      const name = document.createElement('strong');
      name.textContent = profile.nickname;
      summary.className = 'gs-profile-summary';
      summary.append(name, roleBadges(profile.effectiveRoles || profile.roles, profile));
      if (profile.hidden) {
        row.classList.add('is-hidden-profile');
        name.textContent += ' · Hidden';
      }
      media.append(avatarImage(profile.avatar), summary);
      const actions = document.createElement('div');
      actions.className = 'gs-profile-row-actions';
      if (profile.standaloneGuardian && !profile.usesGuardianPIN) {
        actions.append(iconButton('Associate Guardian PIN with a Profile', () => associateGuardian(), 'M8 12h8m-4-4v8M5 3h14v18H5z', false, 'gs-profile-action'));
      } else {
        if (!profile.standaloneGuardian) {
          actions.append(iconButton('Edit ' + profile.nickname, () => editProfile(profile), 'm4 16 12-12 4 4L8 20H4zM13 7l4 4', false, 'gs-profile-action'));
        }
        if (profile.usesGuardianPIN) {
          actions.append(iconButton('Manage Guardians', openGuardians, 'M12 2 3 6v6c0 5 9 10 9 10s9-5 9-10V6zM9 12l2 2 4-5', false, 'gs-profile-action'));
        } else {
          actions.append(iconButton('Remove ' + profile.nickname, () => confirmRemove('Remove ' + profile.nickname + '?', { operation: 'deleteProfile', profile: { id: profile.id } }), 'M4 6h16M9 6V3h6v3M6 6l1 15h10l1-15M10 10v7m4-7v7', true, 'gs-profile-action'));
        }
      }
      row.append(media, actions);
      $('profiles-list').append(row);
    }

    $('roles-list').replaceChildren();
    const roleOrder = ['administrator', 'adult', 'child'];
    for (const role of Object.values(management.roles).sort((a, b) => (roleOrder.indexOf(a.id) + 4) % 4 - (roleOrder.indexOf(b.id) + 4) % 4 || a.name.localeCompare(b.name))) {
      const row = document.createElement('article');
      row.className = 'gs-profile-row gs-assignment-card';
      const actions = document.createElement('div');
      actions.className = 'gs-profile-row-actions';
      actions.append(iconButton('Edit ' + role.name, () => editRole(role), 'm4 16 12-12 4 4L8 20H4zM13 7l4 4'));
      if (!builtins.has(role.id)) {
        actions.append(iconButton('Remove ' + role.name, () => confirmRemove('Remove ' + role.name + '?', { operation: 'deleteRole', role: { id: role.id } }), 'M4 6h16M9 6V3h6v3M6 6l1 15h10l1-15M10 10v7m4-7v7', true));
      }
      row.append(roleBadge(role.id), actions);
      $('roles-list').append(row);
    }

    $('groups-list').replaceChildren();
    const groupOrder = ['g-guardians', 'g-adults', 'g-children'];
    for (const group of Object.values(management.profileGroups || {}).sort((a, b) => (groupOrder.indexOf(a.id) + 4) % 4 - (groupOrder.indexOf(b.id) + 4) % 4 || a.name.localeCompare(b.name))) {
      const row = document.createElement('article');
      row.className = 'gs-profile-row gs-assignment-card';
      const name = document.createElement('strong');
      name.textContent = group.name;
      name.dataset.tooltip = 'Group: ' + group.roles.map(roleName).join(', ');
      const actions = document.createElement('div');
      actions.className = 'gs-profile-row-actions';
      actions.append(iconButton('Edit ' + group.name, () => editGroup(group), 'm4 16 12-12 4 4L8 20H4zM13 7l4 4'));
      if (group.id !== 'g-guardians' && !management.groupDefaults?.[group.id]) {
        actions.append(iconButton('Remove ' + group.name, () => confirmRemove('Remove ' + group.name + '?', { operation: 'deleteGroup', group: { id: group.id } }), 'M4 6h16M9 6V3h6v3M6 6l1 15h10l1-15M10 10v7m4-7v7', true));
      }
      name.dataset.role = group.roles.map(roleTone).find(Boolean) || '';
      if (group.color && group.id !== 'g-guardians') name.style.setProperty('--role-color', group.color);
      row.append(name, actions);
      $('groups-list').append(row);
    }
    syncManagement();
  }
 async function reloadManagement(){await ownerAccess();management=await request('/api/profiles?manage=1');renderManagement();if($('guardians-dialog').open)renderGuardians();}
 async function openManager(){if(!await GameShelfAccess.enter('admin'))return;if(document.body.classList.contains('gs-needs-setup'))await window.GameShelfSetup?.stageForProfiles();management=await request('/api/profiles?manage=1');enabledDraft=management.enabled;renderManagement();openModal($('profiles-dialog'));}
 $('family-open-profiles').addEventListener('click',()=>openManager().catch(notifyError));
 $('setup-family-profiles').addEventListener('click',async()=>{try{await window.GameShelfSetup?.stageForProfiles();await GameShelfAccess.openFamily();}catch(error){notifyError(error);}});
 $('family-controls-dialog').addEventListener('close',()=>{if(!$('profiles-dialog').open){management=null;initialize().catch(notifyError);}});
 $('profiles-close').addEventListener('click',()=>$('profiles-dialog').close());$('profiles-dialog').addEventListener('close',()=>{management=null;if(!$('family-dialog').open&&!$('family-controls-dialog').open)GameShelfAccess.leave('admin').catch(()=>{});initialize().catch(notifyError);});
 async function refreshControls(){const current=await request('/api/profiles');state.enabled=current.enabled;if(management)management.enabled=current.enabled;$('profiles-enabled').checked=current.enabled;$('family-open-profiles').disabled=!current.enabled;$('family-configure').disabled=!current.enabled;}
 $('profiles-enabled').addEventListener('change',async()=>{
  const input=$('profiles-enabled'),enabled=input.checked;input.disabled=true;$('family-open-profiles').disabled=true;$('family-configure').disabled=true;
  try{
   if(!await GameShelfAccess.enter('admin'))return;
   management=await request('/api/profiles?manage=1');enabledDraft=management.enabled;
   if(enabled&&!GameShelfAccess.configured()&&!await GameShelfAccess.openPIN())return;
   await ownerAccess();if(!enabled&&!await GameShelfAccess.fresh(['admin']))return;
   await request('/api/profiles',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({operation:'configure',enabled})});
   if(enabled)clearIdentityState();state.enabled=enabled;enabledDraft=enabled;if(!enabled){persistIdentity(null);await initialize(true);await GameShelfAccess.refresh();await loadServerSettings();await loadGames();}
   showNotification(enabled?'Family Profiles enabled.':'Family Profiles turned off.');
  }catch(error){notifyError(error);}finally{try{await refreshControls();}catch(error){input.checked=state.enabled;$('family-open-profiles').disabled=!state.enabled;$('family-configure').disabled=!state.enabled;notifyError(error);}input.disabled=false;}
 });
 for(const kind of ['roles','groups']){$(kind+'-manage').addEventListener('click',()=>openModal($(kind+'-manager-dialog')));$(kind+'-manager-close').addEventListener('click',()=>$(kind+'-manager-dialog').close());closeOnBackdropClick($(kind+'-manager-dialog'));}
 async function associateGuardian(){
  if(!GameShelfAccess.configured()&&!await GameShelfAccess.openPIN())return;await reloadManagement();const select=$('guardian-link-profile');select.replaceChildren();const fresh=document.createElement('option');fresh.value='';fresh.textContent='Create a new Guardian profile';select.append(fresh);for(const p of management.profiles.filter(p=>!p.usesGuardianPIN)){const option=document.createElement('option');option.value=p.id;option.textContent=p.nickname;select.append(option);}openModal($('guardian-link-dialog'));
 }
 for(const id of ['guardian-link-close','guardian-link-cancel'])$(id).addEventListener('click',()=>$('guardian-link-dialog').close());closeOnBackdropClick($('guardian-link-dialog'));
 $('guardian-link-confirm').addEventListener('click',async()=>{const save=$('guardian-link-confirm');save.disabled=true;try{const id=$('guardians-select').value,profile=management.profiles.find(p=>p.id===$('guardian-link-profile').value);if(!profile){$('guardian-link-dialog').close();await editProfile(null,true,id);return;}await post({operation:'linkGuardian',profile:{...profile,usesGuardianPIN:true,guardianID:id},acknowledgeAdmin:true});$('guardian-link-dialog').close();await reloadManagement();showNotification('Guardian profile linked. Sign in again to use the new access.');}catch(error){notifyError(error);}finally{save.disabled=false;}});
 $('profiles-associate').addEventListener('click',()=>associateGuardian().catch(notifyError));
 function profileLibraryAllows(library){
  if(!$('profile-all-libraries').checked&&!editing.selectedLibraries.has(library))return false;
  if(!$('profile-inherit-libraries').checked)return true;
  return [...$('profile-group-choices').querySelectorAll('input:checked')].some(input=>{const group=management.profileGroups[input.value];return group?.libraryPolicy==='all'||group?.libraryPolicy==='selected'&&group.libraries?.includes(library);});
 }
 function renderLibrarySummary(){
  const inherited=$('profile-inherit-libraries').checked;
  $('profile-library-summary').textContent=inherited?'Currently allowed: '+(management.libraries.filter(l=>profileLibraryAllows(l.id)).map(l=>l.name||l.location).join(', ')||'No libraries'):'Using individual library assignments.';
 }
 function renderGameChoices(){
  const area=$('profile-game-choices'),filter=$('profile-game-search').value.trim().toLocaleLowerCase();area.replaceChildren();renderLibrarySummary();
  const games=catalog.filter(game=>(!filter||game.name.toLocaleLowerCase().includes(filter))&&profileLibraryAllows(game.library));
  for(const game of games){const all=$('profile-all-games').checked,row=choice(game.name,game.id,all||editing.selectedGames.has(game.id)),input=row.querySelector('input');input.disabled=all;input.addEventListener('change',()=>{if(input.checked)editing.selectedGames.add(game.id);else editing.selectedGames.delete(game.id);});area.append(row);}if(!games.length){const p=document.createElement('p');p.textContent='No games match these libraries and search.';area.append(p);}
 }
 function syncAssignments(event){
  const all=$('profile-all-libraries').checked;if(event?.target===$('profile-all-libraries')&&!all&&editing.allLibraries)editing.selectedLibraries=new Set(management.libraries.map(l=>l.id));editing.allLibraries=all;
  for(const input of $('profile-library-choices').querySelectorAll('input')){input.checked=all||editing.selectedLibraries.has(input.value);input.disabled=all;}
  $('profile-library-choices').hidden=false;$('profile-game-choices').hidden=false;$('profile-game-search').hidden=false;renderGameChoices();
 }
 async function editProfile(profile,associated=false,guardianID=null){
  await ownerAccess();management=await request('/api/profiles?manage=1');catalog=await request('/api/profiles/catalog');editing={...(profile||{}),guardianWorkflow:associated,avatar:profile?.avatar||'',hasSavedPIN:profile?.hasSavedPIN??!!(profile?.id&&profile?.pinRequired!==false),pinPreference:profile?profile.pinRequired!==false:true,selectedGames:new Set(profile?.games||[]),selectedLibraries:new Set(profile?.libraries||[]),allLibraries:profile?.allLibraries??true};
  if(associated&&!editing.avatar)editing.avatar='builtin:ember-knight';editorPhoto(editing.avatar);
  $('profile-editor-title').textContent=profile?'Edit Profile':associated?'Associate Guardian Profile':'Add Profile';$('profile-nickname').value=profile?.nickname||'';$('profile-tour-next').checked=profile?.tourPending||false;
  $('profile-hidden').checked=profile?.hidden||false;$('profile-force-pin').checked=profile?.forcePINChange||false;$('profile-guardian-select').replaceChildren();for(const guardian of management.guardians||[]){const option=document.createElement('option');option.value=guardian.id;option.textContent=guardian.name;option.disabled=management.profiles.some(p=>p.id!==profile?.id&&p.usesGuardianPIN&&(p.guardianID||'guardian-1')===guardian.id);$('profile-guardian-select').append(option);}$('profile-guardian-select').value=guardianID||profile?.guardianID||[...$('profile-guardian-select').options].find(o=>!o.disabled)?.value||'';if(associated&&!$('profile-guardian-select').value){showNotification('Choose an available Guardian PIN before linking a profile.','error');return;}$('profile-guardian-pin').checked=associated||profile?.usesGuardianPIN||false;$('profile-guardian-pin').disabled=true;$('profile-guardian-pin-option').hidden=!associated;$('profile-new-pin').value='';$('profile-confirm-pin').value='';$('profile-new-pin').placeholder=profile&&!profile.usesGuardianPIN&&profile.pinRequired!==false?'Keep current PIN':'';
  $('profile-role-choices').replaceChildren();for(const role of Object.values(management.roles)){if(role.id==='administrator'&&!associated&&!profile?.usesGuardianPIN)continue;const selected=associated?role.id==='administrator':profile?profile.roles?.includes(role.id)||false:role.id==='child',row=choice('',role.id,selected);row.append(roleBadge(role.id));$('profile-role-choices').append(row);}
  $('profile-multiple-roles').checked=profile?.allowMultipleRoles||((profile?.roles?.length||0)+(profile?.groups?.length||0)>1);$('profile-group-choices').replaceChildren();for(const group of Object.values(management.profileGroups||{})){if(group.roles.includes('administrator'))continue;const row=choice('',group.id,profile?.groups?.includes(group.id)||false),name=document.createElement('strong');name.className='gs-assignment-name';name.textContent=group.name;row.dataset.role=roleTone(group.roles[0]);if(group.color)name.style.setProperty('--role-color',group.color);const badges=roleBadges(group.roles);for(const badge of badges.children)badge.prepend('Role: ');row.append(name,badges);row.dataset.tooltip='Group: '+group.roles.map(roleName).join(', ');$('profile-group-choices').append(row);}
  $('profile-theme').replaceChildren(...[...$('theme-select').options].map(option=>option.cloneNode(true)));$('profile-theme').value=profile?.preferences?.theme||(typeof themePreference==='string'?themePreference:'classic');
  $('profile-inherit-libraries').checked=profile?.inheritLibraries||false;$('profile-all-libraries').checked=profile?.allLibraries??true;$('profile-all-games').checked=profile?.allGames??true;$('profile-library-choices').replaceChildren();
  for(const library of management.libraries){const row=choice(library.name||library.location,library.id,editing.selectedLibraries.has(library.id)),input=row.querySelector('input');row.dataset.tooltip=library.location;input.addEventListener('change',()=>{if(input.checked)editing.selectedLibraries.add(input.value);else editing.selectedLibraries.delete(input.value);renderGameChoices();});$('profile-library-choices').append(row);}
  $('profile-game-search').value='';syncProfilePIN();syncAssignments();themePreviewed=false;openModal($('profile-editor-dialog'));
 }
 function selectedRoles(){const ids=[...$('profile-role-choices').querySelectorAll('input:checked')].map(n=>n.value);for(const input of $('profile-group-choices').querySelectorAll('input:checked'))for(const role of management.profileGroups[input.value].roles)if(!ids.includes(role))ids.push(role);return ids;}
 function rolesGrantAdmin(ids){return (management.pinProtectedActions||['settings','admin','covers']).some(action=>action!=='wipe'&&ids.some(id=>['allow','pin'].includes(management.roles[id]?.rules?.[action]?.mode||'allow')));}
 function rulesGrantAdmin(rules){return (management.pinProtectedActions||['settings','admin','covers']).some(action=>action!=='wipe'&&['allow','pin'].includes(rules[action]?.mode||'allow'));}
 function hasAdminAccess(){const direct=[...$('profile-role-choices').querySelectorAll('input:checked')].map(n=>n.value);return rolesGrantAdmin(direct)||[...$('profile-group-choices').querySelectorAll('input:checked')].some(input=>{const group=management.profileGroups[input.value];return group.rules&&Object.keys(group.rules).length?rulesGrantAdmin({...inheritedGroupRules(group.roles),...group.rules}):rolesGrantAdmin(group.roles);});}
 function syncProfilePIN(){
  const linked=$('profile-guardian-pin').checked,checkbox=$('profile-require-pin');
  for(const input of $('profile-role-choices').querySelectorAll('input')){if(linked)input.checked=input.value==='administrator';input.disabled=linked;const badge=input.closest('label').querySelector('[data-role]');if(linked)badge.dataset.guardianTooltip='This profile is associated with a GameShelf Guardian PIN and is required to keep all administrative access rights.';else delete badge.dataset.guardianTooltip;}
  for(const input of $('profile-group-choices').querySelectorAll('input')){if(linked)input.checked=false;input.disabled=linked;}
  $('profile-role-section').hidden=linked;$('profile-role-section').dataset.tooltip=linked?'This profile is associated with a GameShelf Guardian PIN and is required to keep all administrative access rights.':'';
  $('profile-multiple-option').hidden=linked;$('profile-require-pin-option').hidden=linked;$('profile-force-pin').closest('label').hidden=linked;
  checkbox.checked=linked||editing.pinPreference;checkbox.disabled=linked;
  $('profile-guardian-select-field').hidden=true;$('profile-remove-pin').hidden=linked||!editing.hasSavedPIN;$('profile-remove-pin').textContent=linked?'Remove Guardian Link':'Remove PIN';$('profile-reset-pin').hidden=linked||!editing.hasSavedPIN;$('profile-remove-pin').disabled=false;
  $('profile-force-pin').disabled=!checkbox.checked;if(!checkbox.checked)$('profile-force-pin').checked=false;
  $('profile-require-pin-option').querySelector('span').dataset.tooltip='Ask for a 4-digit PIN when opening this profile.';
  const expanded=checkbox.checked&&!linked,area=$('profile-pin-fields');area.classList.toggle('is-expanded',expanded);area.inert=!expanded;area.setAttribute('aria-hidden',String(!expanded));if(!expanded){$('profile-new-pin').value='';$('profile-confirm-pin').value='';}
  if(linked){$('profile-inherit-libraries').checked=false;$('profile-all-libraries').checked=true;$('profile-all-games').checked=true;syncAssignments();}
  for(const id of ['profile-inherit-libraries','profile-all-libraries','profile-all-games'])$(id).disabled=linked;
 }
 function changeSelection(event){if(event.target.checked&&!$('profile-multiple-roles').checked)for(const input of document.querySelectorAll('#profile-role-choices input,#profile-group-choices input'))if(input!==event.target)input.checked=false;editing.adminApproved=false;syncProfilePIN();renderGameChoices();}
 $('profile-role-choices').addEventListener('change',changeSelection);$('profile-group-choices').addEventListener('change',changeSelection);
 $('profile-multiple-roles').addEventListener('change',()=>{editing.adminApproved=false;if(!$('profile-multiple-roles').checked){const selected=[...document.querySelectorAll('#profile-role-choices input:checked,#profile-group-choices input:checked')];selected.slice(1).forEach(input=>input.checked=false);}syncProfilePIN();renderGameChoices();});
 $('profile-guardian-pin').addEventListener('change',()=>{if(editing.usesGuardianPIN&&!$('profile-guardian-pin').checked){$('profile-guardian-pin').checked=true;openGuardianRemoval(false,editing.guardianID);}else syncProfilePIN();});
 $('profile-require-pin').addEventListener('change',()=>{editing.pinPreference=$('profile-require-pin').checked;editing.adminApproved=false;syncProfilePIN();renderGameChoices();});
 for(const id of ['profile-inherit-libraries','profile-all-libraries','profile-all-games'])$(id).addEventListener('change',syncAssignments);$('profile-game-search').addEventListener('input',renderGameChoices);
 $('profile-photo').addEventListener('click',async()=>{const chosen=await GameShelfAvatars.choose(editing.avatar,{guardian:selectedRoles().includes('administrator')});if(chosen!==null){editing.avatar=chosen;editing.clearAvatar=chosen==='';editorPhoto(chosen);showNotification(chosen?'Profile photo selected. Save the profile to apply.':'Profile photo cleared. Save the profile to apply.');}});
 function restoreProfileTheme(){if(!themePreviewed)return Promise.resolve();themePreviewed=false;return window.GameShelfTheme?.restore();}
 $('profile-theme').addEventListener('change',()=>{themePreviewed=true;window.GameShelfTheme?.preview($('profile-theme').value);});
 async function saveEditedProfile(skipWarning=false){
  const save=$('profile-editor-save');if(save.disabled)return;
  const nickname=$('profile-nickname').value.trim(),roles=selectedRoles();
  if(!nickname&&!roles.length){showNotification('Choose a nickname and at least one role or group.','error');return;}
  if(!nickname){showNotification('Choose a nickname.','error');return;}if(!roles.length){showNotification('Choose at least one role or group.','error');return;}
  if(skipWarning)editing.libraryApproved=true;if(!editing.libraryApproved&&!$('profile-all-libraries').checked&&!editing.selectedLibraries.size){openModal($('profile-no-library-dialog'));return;}
  const linked=$('profile-guardian-pin').checked,needsPIN=$('profile-require-pin').checked,pin=$('profile-new-pin').value;
  if(needsPIN&&!linked&&(!editing.hasSavedPIN||editing.resetPIN||pin)&&(!/^\d{4}$/.test(pin)||pin!==$('profile-confirm-pin').value)){showNotification('Enter the same 4-digit PIN twice.','error');return;}
  if(hasAdminAccess()&&!needsPIN&&!editing.adminApproved){openModal($('profile-admin-warning'));return;}
  save.disabled=true;try{const profile={id:editing.id||'',avatar:editing.avatar,pinRequired:$('profile-require-pin').checked,usesGuardianPIN:$('profile-guardian-pin').checked,guardianID:$('profile-guardian-select').value,hidden:$('profile-hidden').checked,forcePINChange:$('profile-force-pin').checked,tourPending:$('profile-tour-next').checked,nickname:$('profile-nickname').value.trim(),roles:[...$('profile-role-choices').querySelectorAll('input:checked')].map(n=>n.value),groups:[...$('profile-group-choices').querySelectorAll('input:checked')].map(n=>n.value),allowMultipleRoles:$('profile-multiple-roles').checked,unprotectedAdmin:!!editing.adminApproved&&!$('profile-require-pin').checked,inheritLibraries:$('profile-inherit-libraries').checked,allLibraries:$('profile-all-libraries').checked,libraries:[...editing.selectedLibraries],allGames:$('profile-all-games').checked,games:[...editing.selectedGames],preferences:{theme:$('profile-theme').value}};
   await post({operation:editing.guardianWorkflow?'linkGuardian':'profile',profile,acknowledgeAdmin:!!editing.adminApproved,clearAvatar:!!editing.clearAvatar,pin:$('profile-new-pin').value,confirmPIN:$('profile-confirm-pin').value});await restoreProfileTheme();await reloadManagement();if(management.enabled)clearIdentityState();$('profile-editor-dialog').close();showNotification('Family profile saved. Active profile sessions must sign in again.');
  }catch(error){notifyError(error);}finally{save.disabled=false;}
 }
 $('profile-editor-save').addEventListener('click',()=>saveEditedProfile());
 $('profile-no-library-save').addEventListener('click',()=>{$('profile-no-library-dialog').close();saveEditedProfile(true);});for(const id of ['profile-no-library-close','profile-no-library-back'])$(id).addEventListener('click',()=>$('profile-no-library-dialog').close());closeOnBackdropClick($('profile-no-library-dialog'));
 for(const id of ['profile-editor-close','profile-editor-cancel'])$(id).addEventListener('click',()=>$('profile-editor-dialog').close());$('profile-editor-dialog').addEventListener('close',()=>{$('profile-new-pin').value='';$('profile-confirm-pin').value='';restoreProfileTheme();});
  function renderRoleRules(rules = {}, target = 'role-rules') {
    GameShelfAccess.renderRules(target, {
      actions: management.actions,
      groups: management.groups,
      levels: management.levels,
      rules,
      variant: 'role'
    });
  }
  function editRole(role){
    editingRole=role||null;$('role-editor-title').textContent=role?'Edit Role':'Add Role';$('role-name').value=role?.name||'';colorInput('role',role,roleColor(role?.id||'adult'));
    $('role-template').replaceChildren();const blank=document.createElement('option');blank.value='';blank.textContent='Custom';$('role-template').append(blank);
    for(const item of Object.values(management.roles)){const option=document.createElement('option');option.value=item.id;option.textContent=roleName(item.id);option.dataset.role=roleTone(item.id)||item.id;$('role-template').append(option);}
    $('role-template').value=role?.template||role?.id||'';syncTemplateColor();renderRoleRules(role?.rules);syncRoleLock();syncRoleReset();openModal($('role-editor-dialog'));
  }
  function showReset(id,visible){const node=$(id);node.hidden=false;node.classList.toggle('is-visible',visible);node.inert=!visible;node.setAttribute('aria-hidden',String(!visible));}
  function syncRoleLock(){const locked=editingRole?.id==='administrator';$('role-settings').hidden=locked;$('role-template').closest('label').hidden=locked;$('role-name').dataset.tooltip=locked?'Guardian permissions are fixed. You can change its display name.':'';}
  function syncRoleReset(){const defaults=management.roleDefaults?.[editingRole?.id];const changed=defaults&&($('role-name').value!==defaults.name||chosenColor('role',editingRole)!==(defaults.color||'')||[...$('role-rules').querySelectorAll('[data-action]')].some(row=>{const rule=defaults.rules[row.dataset.action]||{};return row.querySelector('.gs-role-mode').value!==(rule.mode||'allow')||row.querySelector('.gs-role-visible').checked===!!rule.hidden||(row.querySelector('.gs-role-level')?.value||'')!==(rule.level||management.levels?.[row.dataset.action]||'');}));showReset('role-reset',!!changed);}
  $('role-color').addEventListener('input',()=>{syncRoleReset();});$('role-name').addEventListener('input',syncRoleReset);$('role-rules').addEventListener('change',syncRoleReset);
  function syncTemplateColor(){const selected=$('role-template').selectedOptions[0];if(selected?.dataset.role)$('role-template').dataset.role=selected.dataset.role;else delete $('role-template').dataset.role;}
  $('role-add').addEventListener('click',()=>editRole());$('role-template').addEventListener('change',()=>{syncTemplateColor();renderRoleRules(management.roles[$('role-template').value]?.rules);syncRoleReset();});
  $('role-editor-save').addEventListener('click', async () => {
    const save = $('role-editor-save');
    if (save.disabled) return;
    save.disabled = true;
    try {
      const rules = GameShelfAccess.readRules('role-rules', editingRole?.rules);
      await post({
        operation: 'role',
        role: {
          id: editingRole?.id || '',
          name: $('role-name').value.trim(),
          color: chosenColor('role', editingRole),
          template: $('role-template').value,
          rules
        }
      });
      await reloadManagement();
      if (management.enabled && !document.body.classList.contains('gs-needs-setup')) clearIdentityState();
      $('role-editor-dialog').close();
      showNotification('Role saved. Active profile sessions must sign in again.');
    } catch (error) {
      notifyError(error);
    } finally {
      save.disabled = false;
    }
  });
  $('role-reset').addEventListener('click',()=>confirmRemove('Reset '+editingRole.name+' to its original defaults?',{operation:'resetRole',role:{id:editingRole.id}}));
  for(const id of ['role-editor-close','role-editor-cancel'])$(id).addEventListener('click',()=>$('role-editor-dialog').close());
  let guardianRemoval=null;
  function updateGuardianAcknowledgement(){const select=$('guardian-replacement-role'),option=select.selectedOptions[0],text=$('guardian-unlink-ack-text');if(guardianRemoval?.credential)$('guardian-unlink-description').textContent=(select.value==='delete'?'Remove the selected Guardian PIN and delete its linked Guardian profile.':'Remove this Guardian PIN and move its linked profile to the selected role or group. Set a personal PIN afterward to protect its sign-in.')+(guardianRemoval.last?' This is the last Guardian PIN. Removing it turns off Family Profiles.':'');if(select.value==='delete'){text.textContent='I understand that the GameShelf Guardian profile '+(guardianRemoval?.profile?.nickname||management.guardians.find(g=>g.id===guardianRemoval.id)?.name||'selected Guardian')+' will be deleted.';delete select.dataset.role;return;}text.replaceChildren(document.createTextNode("I understand that this profile's Guardian PIN will be removed and the role re-assigned to "));const name=document.createElement('span');name.className='gs-assignment-name';name.dataset.role=option?.dataset.role||'';name.textContent=option?.dataset.assignmentName||option?.textContent||'';text.append(name,document.createTextNode('.'));if(option?.dataset.role)select.dataset.role=option.dataset.role;else delete select.dataset.role;}
  $('guardian-replacement-role').addEventListener('change',updateGuardianAcknowledgement);
  async function openGuardianRemoval(credential,id){try{await ownerAccess();if(!management)management=await request('/api/profiles?manage=1');guardianRemoval={credential,id:id||'guardian-1',last:credential&&(management.guardians||[]).length===1,profile:management.profiles.find(p=>p.usesGuardianPIN&&(p.guardianID||'guardian-1')===(id||'guardian-1'))};$('guardian-create-replacement').hidden=!guardianRemoval.last;const select=$('guardian-replacement-role');select.replaceChildren();for(const item of Object.values(management.roles)){if(item.id==='administrator')continue;const option=document.createElement('option');option.value=item.id;option.textContent=item.name;option.dataset.role=roleTone(item.id)||item.id;select.append(option);}for(const group of Object.values(management.profileGroups||{})){if(group.roles.includes('administrator'))continue;const option=document.createElement('option');option.value='group:'+group.id;option.textContent=group.name+' (Group)';option.dataset.assignmentName=group.name;option.dataset.role=group.roles.map(roleTone).find(Boolean)||'';select.append(option);}if(credential){const option=document.createElement('option');option.value='delete';option.textContent='None (Delete Guardian Profile)';select.prepend(option);}select.value='adult';updateGuardianAcknowledgement();$('guardian-unlink-title').textContent=credential?'Remove Guardian PIN?':'Remove Guardian Link?';$('guardian-unlink-description').textContent=credential?'Remove this Guardian PIN and move its linked profile to the replacement role or group. Set a personal PIN afterward to protect its sign-in.':'Move this profile to the replacement role or group and remove its Guardian PIN link. The Guardian PIN itself stays available for approval.';if(guardianRemoval.last)$('guardian-unlink-description').textContent+=' This is the last Guardian PIN: removing it turns off Family Profiles. Create a new Guardian PIN instead to keep Family Profiles on.';$('guardian-unlink-ack').checked=false;$('guardian-unlink-confirm').disabled=true;$('guardian-unlink-confirm').textContent=credential?'Remove Guardian':'Remove Guardian Link';updateGuardianAcknowledgement();openModal($('guardian-unlink-dialog'));}catch(error){notifyError(error);}}
  $('guardian-create-replacement').addEventListener('click',()=>{const next=guardianRemoval.id==='guardian-1'?'guardian-2':'guardian-1';$('guardian-unlink-dialog').close();$('family-pin-dialog').close();setTimeout(()=>GameShelfAccess.openPIN(next).catch(notifyError),typeof motionDuration==='function'?motionDuration(220):220);});
  $('guardian-unlink-ack').addEventListener('change',()=>$('guardian-unlink-confirm').disabled=!$('guardian-unlink-ack').checked);
  async function submitGuardianRemoval(lastConfirmed=false){const save=$('guardian-unlink-confirm');if(save.disabled)return;if(guardianRemoval.last&&!lastConfirmed){openModal($('guardian-last-dialog'));return;}save.disabled=true;$('guardian-last-confirm').disabled=true;try{const role=$('guardian-replacement-role').value,group=role.startsWith('group:')?role.slice(6):'';if(guardianRemoval.credential){await request('/api/access?guardianID='+encodeURIComponent(guardianRemoval.id)+(role==='delete'?'&deleteProfile=1':group?'&group='+encodeURIComponent(group):'&role='+encodeURIComponent(role))+(guardianRemoval.last?'&disableProfiles=1':''),{method:'DELETE'});$('family-pin-dialog').close();if(guardianRemoval.last){enabledDraft=false;persistIdentity(null);for(const key of preferenceKeys)localStorage.removeItem('gameshelf:'+key);location.reload();return;}await GameShelfAccess.refresh();$('guardian-unlink-dialog').close();showNotification(role==='delete'?'Guardian PIN and linked Guardian profile deleted.':'Guardian PIN removed. Linked profiles moved to '+(group?management.profileGroups[group].name:roleName(role))+'.');if($('profiles-dialog').open)await reloadManagement();else management=null;}else{const profile=guardianRemoval.profile;if(!profile)throw Error('This Guardian has no linked profile.');await post({operation:'unlinkGuardian',profile:{...profile,usesGuardianPIN:false,guardianID:'',roles:group?[]:[role],groups:group?[group]:[],allowMultipleRoles:false,pinRequired:false,unprotectedAdmin:true},acknowledgeAdmin:true});await reloadManagement();$('guardian-unlink-dialog').close();showNotification('Guardian link removed. The profile now uses the selected role or group.');}}catch(error){notifyError(error);}finally{save.disabled=!$('guardian-unlink-ack').checked;$('guardian-last-confirm').disabled=false;}}
  $('guardian-unlink-confirm').addEventListener('click',()=>submitGuardianRemoval());$('guardian-last-confirm').addEventListener('click',()=>{$('guardian-last-dialog').close();submitGuardianRemoval(true);});for(const id of ['guardian-last-close','guardian-last-cancel'])$(id).addEventListener('click',()=>$('guardian-last-dialog').close());closeOnBackdropClick($('guardian-last-dialog'));
  for(const id of ['guardian-unlink-close','guardian-unlink-cancel'])$(id).addEventListener('click',()=>$('guardian-unlink-dialog').close());closeOnBackdropClick($('guardian-unlink-dialog'));
  function inheritedGroupRules(ids=[...$('group-role-choices').querySelectorAll('input:checked')].map(n=>n.value)){if(!ids.length)ids=['child'];const rules={},rank={allow:1,pin:2,guardian:3,disable:4};for(const action of Object.keys(management.actions)){for(const id of ids){const candidate=management.roles[id]?.rules?.[action]||{mode:'allow'},previous=rules[action];if(!previous||(rank[candidate.mode]||1)<(rank[previous.mode]||1))rules[action]={...candidate};else if((rank[candidate.mode]||1)===(rank[previous.mode]||1))previous.hidden=!!previous.hidden&&!!candidate.hidden;}}return rules;}
  function groupGrantsAdmin(){return $('group-custom-rules').checked?rulesGrantAdmin(GameShelfAccess.readRules('group-rules')):rolesGrantAdmin([...$('group-role-choices').querySelectorAll('input:checked')].map(n=>n.value));}
  $('group-custom-rules').addEventListener('change',()=>{if($('group-custom-rules').checked&&!groupRulesDirty)renderRoleRules(inheritedGroupRules(),'group-rules');$('group-rules').hidden=!$('group-custom-rules').checked;$('group-admin-ack').checked=false;syncGroupReset();});
  $('group-rules').addEventListener('change',()=>{groupRulesDirty=true;$('group-admin-ack').checked=false;syncGroupReset();});
  let pendingGroupRole=null,pendingGroupSave=false,groupRulesDirty=false;
  function syncGroupAdmin(){$('group-custom-rules').disabled=!$('group-role-choices').querySelector('input:checked');const admin=groupGrantsAdmin();$('group-admin-reveal').hidden=true;if(!admin)$('group-admin-ack').checked=false;syncGroupReset();}
  function syncGroupLibraries(){
   const selected=$('group-library-policy').value==='selected';$('group-library-choices').hidden=!selected;
   for(const input of $('group-library-choices').querySelectorAll('input'))input.disabled=!selected;
   syncGroupReset();
  }
  $('group-library-policy').addEventListener('change',syncGroupLibraries);
  function syncGroupReset(){const defaults=management.groupDefaults?.[editingGroup?.id],roles=[...$('group-role-choices').querySelectorAll('input:checked')].map(n=>n.value);showReset('group-reset',!!defaults&&($('group-name').value!==defaults.name||chosenColor('group',editingGroup)!==(defaults.color||'')||JSON.stringify([...roles].sort())!==JSON.stringify([...defaults.roles].sort())||$('group-library-policy').value!==(defaults.libraryPolicy||'')||JSON.stringify([...groupLibraries].sort())!==JSON.stringify([...(defaults.libraries||[])].sort())||$('group-custom-rules').checked));}
  function editGroup(group){
   editingGroup=group||null;groupLibraries=new Set(group?.libraries||[]);$('group-library-policy').value=group?.libraryPolicy||'';$('group-library-choices').replaceChildren();for(const library of management.libraries){const row=choice(library.name||library.location,library.id,groupLibraries.has(library.id)),input=row.querySelector('input');row.dataset.tooltip=library.location;input.addEventListener('change',()=>{if(input.checked)groupLibraries.add(input.value);else groupLibraries.delete(input.value);syncGroupReset();});$('group-library-choices').append(row);}const locked=group?.id==='g-guardians';$('group-editor-title').textContent=group?'Edit Group':'Add Group';$('group-name').value=group?.name||'';$('group-name').dataset.tooltip=locked?'Guardian membership and permissions are managed in Manage Guardians. You can change the group name.':'';$('group-admin-ack').checked=false;$('group-role-choices').replaceChildren();$('group-member-choices').replaceChildren();pendingGroupRole=null;pendingGroupSave=false;groupRulesDirty=!!group?.rules&&Object.keys(group.rules).length>0;colorInput('group',group,group?.id==='g-guardians'?palette.administrator:roleColor(group?.roles?.[0]||'adult'));
   for(const role of Object.values(management.roles)){if(role.id==='administrator'&&!locked)continue;const row=choice('',role.id,group?.roles.includes(role.id)||false);row.append(roleBadge(role.id));$('group-role-choices').append(row);}
   for(const p of management.profiles){if(p.usesGuardianPIN)continue;const row=choice('',p.id,group?p.groups?.includes(group.id)||false:false),input=row.querySelector('input'),caption=document.createElement('span'),name=document.createElement('strong');row.classList.add('gs-group-member');name.textContent=p.nickname;caption.className='gs-group-member-caption';caption.append(name,roleBadges(p.effectiveRoles||p.roles,p));row.replaceChildren(avatarImage(p.avatar),input,caption);input.disabled=p.usesGuardianPIN;row.dataset.tooltip=p.usesGuardianPIN?'Guardian profiles are assigned through Manage Guardians.':'';input.addEventListener('change',syncGroupMembers);$('group-member-choices').append(row);}
   $('group-custom-rules').checked=!!group?.rules&&Object.keys(group.rules).length>0;$('group-rules').hidden=!$('group-custom-rules').checked;renderRoleRules({...inheritedGroupRules(),...group?.rules},'group-rules');$('group-permissions').hidden=locked;syncGroupMembers();$('group-library-section').hidden=locked;syncGroupLibraries();$('group-role-choices').closest('fieldset').hidden=locked;$('group-member-choices').closest('fieldset').hidden=locked;syncGroupAdmin();openModal($('group-editor-dialog'));
  }
  function syncGroupMembers(){const inputs=[...$('group-member-choices').querySelectorAll('input')],count=inputs.filter(input=>input.checked).length;$('group-members-summary').textContent=count+' of '+inputs.length+' profiles selected';$('group-members-empty').hidden=!!inputs.length;$('group-member-choices').style.setProperty('--group-color',$('group-color').value);}
  $('group-color').addEventListener('input',()=>{syncGroupMembers();syncGroupReset();});
  function cancelGroupRole(){pendingGroupSave=false;if(pendingGroupRole){pendingGroupRole.checked=false;pendingGroupRole=null;if(!$('group-custom-rules').checked)renderRoleRules(inheritedGroupRules(),'group-rules');syncGroupAdmin();}}
  $('group-role-choices').addEventListener('change',event=>{const input=event.target;if(input.checked){for(const other of $('group-role-choices').querySelectorAll('input'))if(other!==input)other.checked=false;$('group-admin-ack').checked=false;if(!$('group-custom-rules').checked&&rolesGrantAdmin([input.value])){pendingGroupRole=input;openModal($('group-admin-dialog'));}}if(!$('group-custom-rules').checked)renderRoleRules(inheritedGroupRules(),'group-rules');syncGroupAdmin();});
  $('group-admin-confirm').addEventListener('click',()=>{const save=pendingGroupSave;pendingGroupRole=null;pendingGroupSave=false;$('group-admin-ack').checked=true;$('group-admin-dialog').close();if(save)saveEditedGroup();});
  for(const id of ['group-admin-close','group-admin-cancel'])$(id).addEventListener('click',()=>{cancelGroupRole();$('group-admin-dialog').close();});$('group-admin-dialog').addEventListener('cancel',cancelGroupRole);closeOnBackdropClick($('group-admin-dialog'),cancelGroupRole);
  $('group-name').addEventListener('input',syncGroupReset);$('group-reset').addEventListener('click',()=>confirmRemove('Reset '+editingGroup.name+' to its original defaults?',{operation:'resetGroup',group:{id:editingGroup.id}}));
  $('group-add').addEventListener('click',()=>editGroup());
  async function saveEditedGroup(){const save=$('group-editor-save');if(save.disabled)return;save.disabled=true;try{const roles=[...$('group-role-choices').querySelectorAll('input:checked')].map(n=>n.value);if(!roles.length)throw Error('Choose a role for this group.');if(editingGroup?.id!=='g-guardians'&&groupGrantsAdmin()&&!$('group-admin-ack').checked){pendingGroupRole=null;pendingGroupSave=true;openModal($('group-admin-dialog'));return;}const group={id:editingGroup?.id||'',name:$('group-name').value.trim(),color:chosenColor('group',editingGroup),roles,rules:$('group-custom-rules').checked?GameShelfAccess.readRules('group-rules'):undefined,libraryPolicy:editingGroup?.id==='g-guardians'?'':$('group-library-policy').value,libraries:editingGroup?.id==='g-guardians'?[]:[...groupLibraries]},members=[...$('group-member-choices').querySelectorAll('input:checked')].map(n=>n.value);await post({operation:'group',group,members,acknowledgeAdmin:$('group-admin-ack').checked});await reloadManagement();$('group-editor-dialog').close();showNotification('Group saved. Active profile sessions must sign in again.');}catch(error){notifyError(error);}finally{save.disabled=false;}}
  $('group-editor-save').addEventListener('click',saveEditedGroup);
  $('group-editor-dialog').addEventListener('close',()=>{pendingGroupSave=false;});
  for(const id of ['group-editor-close','group-editor-cancel'])$(id).addEventListener('click',()=>$('group-editor-dialog').close());closeOnBackdropClick($('group-editor-dialog'));
  addEventListener('gameshelf:create-guardian-profile',event=>{setTimeout(async()=>{try{if(!$('profiles-dialog').open)await openManager();await editProfile(null,true,event.detail.guardianID);}catch(error){notifyError(error);}},typeof motionDuration==='function'?motionDuration(200):200);});
  function confirmRemove(message, payload) {
    pendingRemoval = payload;
    const isReset = payload.operation.startsWith('reset');
    const title = payload.operation === 'resetGroup'
      ? 'Reset Group?'
      : payload.operation === 'resetRole'
        ? 'Reset Role?'
        : 'Remove Item?';
    $('profile-remove-title').textContent = title;
    $('profile-remove-close').setAttribute('aria-label', 'Close ' + title);
    $('profile-remove-confirm').textContent = isReset ? 'Reset' : 'Remove';
    $('profile-remove-question').textContent = message + ' This cannot be undone.';
    openModal($('profile-remove-dialog'));
  }
  $('profile-remove-confirm').addEventListener('click',async()=>{const save=$('profile-remove-confirm');save.disabled=true;try{const action=pendingRemoval;await post(action);await reloadManagement();$('profile-remove-dialog').close();if(action.operation==='resetRole'){editRole(management.roles[action.role.id]);showNotification('Role reset to its defaults.');}else if(action.operation==='resetGroup'){editGroup(management.profileGroups[action.group.id]);showNotification('Group reset to its defaults.');}else showNotification('Removed.');}catch(error){notifyError(error);}finally{save.disabled=false;}});
  for(const id of ['profile-remove-close','profile-remove-cancel'])$(id).addEventListener('click',()=>$('profile-remove-dialog').close());
  for(const id of ['profiles-dialog','profile-editor-dialog','role-editor-dialog','profile-remove-dialog'])closeOnBackdropClick($(id));
  $('profile-admin-save').addEventListener('click',()=>{editing.adminApproved=true;$('profile-admin-warning').close();saveEditedProfile();});$('profile-admin-create-pin').addEventListener('click',()=>{$('profile-admin-warning').close();editing.pinPreference=true;editing.adminApproved=false;syncProfilePIN();setTimeout(()=>$('profile-new-pin').focus({preventScroll:true}),typeof motionDuration==='function'?motionDuration(180):180);});for(const id of ['profile-admin-close','profile-admin-cancel'])$(id).addEventListener('click',()=>$('profile-admin-warning').close());closeOnBackdropClick($('profile-admin-warning'));
 $('profile-remove-pin').addEventListener('click',()=>{if($('profile-guardian-pin').checked){openGuardianRemoval(false,editing.guardianID);return;}editing.hasSavedPIN=false;editing.pinPreference=false;$('profile-require-pin').checked=false;syncProfilePIN();});$('profile-reset-pin').addEventListener('click',()=>{if($('profile-guardian-pin').checked){GameShelfAccess.openPIN($('profile-guardian-select').value);return;}editing.resetPIN=true;editing.pinPreference=true;syncProfilePIN();$('profile-new-pin').focus({preventScroll:true});});
 let selfEditing=null,selfThemePreviewed=false,selfOpenVersion=0;
 function restoreSelfTheme(){if(!selfThemePreviewed)return Promise.resolve();selfThemePreviewed=false;return window.GameShelfTheme?.restore();}
 function waitForDialogClose(dialog){if(!dialog.open)return Promise.resolve();return new Promise(resolve=>{let settled=false;const done=()=>{if(settled)return;settled=true;resolve();};dialog.addEventListener('close',done,{once:true});setTimeout(done,typeof motionDuration==='function'?motionDuration(260)+40:300);});}
 async function openSelfEditor(profile,forcedChange=false,providedVersion=null){
  const version=providedVersion??++selfOpenVersion;
  try{
   const info=await request('/api/profiles/self');
   if(version!==selfOpenVersion)return;
   const changeOnly=!!(info.changeOnly??forcedChange);
   const pinConfigured=typeof info.pinConfigured==='boolean'?info.pinConfigured:(info.profile?.pinRequired!==false&&(info.profile?.hasSavedPIN||info.profile?.usesGuardianPIN||info.profile?.pinRequired===true));
   const themeAllowed=typeof info.themeAllowed==='boolean'?info.themeAllowed:(window.GameShelfAccess?.mode?.('theme')!=='disable');
   selfEditing={...(info.profile||profile||{}),changeOnly,pinConfigured,themeAllowed};
   $('profile-self-title').textContent=changeOnly?'Choose a New PIN':'Personal Preferences';
   $('profile-self-close').setAttribute('aria-label',changeOnly?'Close Choose a New PIN':'Close Personal Preferences');
   $('profile-self-identity').hidden=changeOnly;
   $('profile-self-name').value=selfEditing.nickname||'';
   selfPhoto(selfEditing.avatar||'');
   const themeSelect=$('profile-self-theme');
   themeSelect.replaceChildren(...[...$('theme-select').options].map(option=>option.cloneNode(true)));
   const currentTheme=selfEditing.preferences?.theme||(typeof themePreference==='string'?themePreference:'classic');
   selfEditing.themeDraft=currentTheme;
   themeSelect.value=currentTheme;
   themeSelect.disabled=!themeAllowed;
   const themeField=$('profile-self-theme-field');
   if(!themeAllowed)themeField.dataset.guardianTooltip='This option has been disabled by a GameShelf Guardian.';
   else delete themeField.dataset.guardianTooltip;
   const showPIN=changeOnly||pinConfigured;
   $('profile-self-pin-section').hidden=!showPIN;
   $('profile-self-current-field').hidden=changeOnly||!pinConfigured;
   $('profile-self-pin-legend').textContent=changeOnly?'New PIN':selfEditing.usesGuardianPIN?'Change Guardian PIN':'Change PIN';
   $('profile-self-current-label').textContent=selfEditing.usesGuardianPIN?'Current Guardian PIN':'Current PIN';
   $('profile-self-pin-help').textContent=changeOnly
    ?'Choose a new 4-digit PIN to finish signing in.'
    :selfEditing.usesGuardianPIN
     ?'Leave blank to keep your current Guardian PIN. Changing it requires this Guardian’s current PIN and signs you out.'
     :'Leave blank to keep your current PIN. Changing your PIN requires your current PIN and signs you out.';
   $('profile-self-switch').hidden=changeOnly;
   $('profile-self-current-pin').value='';
   $('profile-self-pin').value='';
   $('profile-self-confirm').value='';
   selfThemePreviewed=false;
   openModal($('profile-self-dialog'));
  }catch(error){
   if(version===selfOpenVersion)notifyError(error);
  }
 }
 $('profile-self-theme').addEventListener('change',async()=>{
  if(!selfEditing||selfEditing.changeOnly||$('profile-self-theme').disabled)return;
  const version=selfOpenVersion,chosen=$('profile-self-theme').value;
  if(!await GameShelfAccess.ask(['theme'])){
   if(version===selfOpenVersion&&selfEditing)$('profile-self-theme').value=selfEditing.themeDraft;
   return;
  }
  if(version!==selfOpenVersion||!selfEditing||!$('profile-self-dialog').open||chosen!==$('profile-self-theme').value)return;
  selfEditing.themeDraft=chosen;
  selfThemePreviewed=true;
  window.GameShelfTheme?.preview(chosen);
 });
 $('profile-self-photo').addEventListener('click',async()=>{
  if(!selfEditing||selfEditing.changeOnly)return;
  const version=selfOpenVersion;
  const chosen=await GameShelfAvatars.choose(selfEditing.avatar,{guardian:(selfEditing.effectiveRoles||selfEditing.roles||[]).includes('administrator')});
  if(chosen===null||!selfEditing||version!==selfOpenVersion||!$('profile-self-dialog').open)return;
  selfEditing.avatar=chosen;
  selfEditing.clearAvatar=chosen==='';
  selfPhoto(chosen);
 });
 $('profile-self-switch').addEventListener('click',async()=>{
  if($('profile-self-save').disabled)return;
  cancelSelfEditor();
  const switchVersion=++selfOpenVersion;
  const dialog=$('profile-self-dialog');
  dialog._returnFocus=null;
  const closed=waitForDialogClose(dialog);
  dialog.close();
  try{
   const [nextState]=await Promise.all([request('/api/profiles'),closed]);
   if(switchVersion!==selfOpenVersion)return;
   state=nextState;
   if(!state.enabled)return;
   renderPicker(!state.needsProfile);
   $('profile-picker')._returnFocus=$('profile-switcher');
  }catch(error){
   if(switchVersion===selfOpenVersion)notifyError(error);
  }
 });
 $('profile-self-save').addEventListener('click',async()=>{
  const save=$('profile-self-save'),switchBtn=$('profile-self-switch');
  if(save.disabled||!selfEditing)return;
  const changeOnly=!!selfEditing.changeOnly;
  const currentPIN=$('profile-self-current-pin').value,pin=$('profile-self-pin').value,confirmPIN=$('profile-self-confirm').value;
  if(!changeOnly){
   const nickname=$('profile-self-name').value.trim();
   if(!nickname){showNotification('Choose a nickname.','error');$('profile-self-name').focus();return;}
   if(pin||confirmPIN||currentPIN){
    if(!selfEditing.pinConfigured){showNotification('This profile does not have a PIN configured.','error');return;}
    if(!pin&&!confirmPIN){showNotification('Enter a new 4-digit PIN twice.','error');$('profile-self-pin').focus();return;}
    if(!/^\d{4}$/.test(currentPIN)){showNotification(selfEditing.usesGuardianPIN?'Enter your current 4-digit Guardian PIN to change it.':'Enter your current 4-digit PIN to change it.','error');$('profile-self-current-pin').focus();return;}
    if(!/^\d{4}$/.test(pin)||pin!==confirmPIN){showNotification('Enter the same 4-digit PIN twice.','error');$('profile-self-pin').focus();return;}
   }
  }else if(!/^\d{4}$/.test(pin)||pin!==confirmPIN){
   showNotification('Enter the same 4-digit PIN twice.','error');$('profile-self-pin').focus();return;
  }
  const payload=changeOnly
   ?{newPIN:pin,confirmPIN}
   :{nickname:$('profile-self-name').value.trim(),avatar:selfEditing.avatar||'',clearAvatar:!!selfEditing.clearAvatar};
  if(!changeOnly&&selfEditing.themeAllowed&&!$('profile-self-theme').disabled){
   payload.preferences={theme:$('profile-self-theme').value};
  }
  if(!changeOnly&&pin){
   payload.currentPIN=currentPIN;
   payload.newPIN=pin;
   payload.confirmPIN=confirmPIN;
  }
  const version=selfOpenVersion;
  save.disabled=true;save.setAttribute('aria-busy','true');switchBtn.disabled=true;
  try{
   const result=await request('/api/profiles/self',{method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload)});
   if(version!==selfOpenVersion)return;
   const savedProfile={...selfEditing,...(result?.profile||{})};
   const reSignIn=!!(result?.reSignInRequired??pin);
   if(payload.preferences?.theme){
    selfThemePreviewed=false;
    await window.GameShelfTheme?.commit?.(payload.preferences.theme);
   }else{
    selfThemePreviewed=false;
   }
   selfEditing=null;
   $('profile-self-dialog').close();
   if(changeOnly){
    showNotification('New PIN saved.');
    await loginProfile(savedProfile,pin);
    return;
   }
   if(reSignIn){
    showNotification('Personal preferences and PIN saved. Sign in again with your new PIN.');
    state=await request('/api/profiles');
    required=state.needsProfile;
    if(required){clearIdentityState();renderPicker(false);}
    else if($('profile-picker').open)renderPicker(true);
    return;
   }
   state.active=savedProfile;
   if(Array.isArray(state.profiles)){
    state.profiles=state.profiles.map(item=>item.id===savedProfile.id?{...item,nickname:savedProfile.nickname,avatar:savedProfile.avatar}:item);
   }
   importPreferences(savedProfile.preferences||{});
   switcherPhoto(savedProfile.avatar||'');
   const label='Personal Preferences · '+savedProfile.nickname;
   $('profile-switcher').dataset.tooltip=label;
   $('profile-switcher').setAttribute('aria-label',label);
   showNotification('Personal preferences saved.');
  }catch(error){
   if(version===selfOpenVersion){
    notifyError(error);
    if(/current pin/i.test(error.message||''))$('profile-self-current-pin').focus();
   }
  }finally{
   save.disabled=false;save.removeAttribute('aria-busy');switchBtn.disabled=false;
  }
 });
 function cancelSelfEditor(){
  selfOpenVersion++;
  const wasChangeOnly=!!selfEditing?.changeOnly;
  selfEditing=null;
  restoreSelfTheme();
  if(wasChangeOnly)request('/api/profiles/logout',{method:'POST'}).catch(()=>{});
 }
 for(const id of ['profile-self-close','profile-self-cancel'])$(id).addEventListener('click',()=>{cancelSelfEditor();$('profile-self-dialog').close();});
 $('profile-self-dialog').addEventListener('cancel',cancelSelfEditor);
 $('profile-self-dialog').addEventListener('close',()=>{$('profile-self-current-pin').value='';$('profile-self-pin').value='';$('profile-self-confirm').value='';if(selfEditing||selfThemePreviewed)cancelSelfEditor();});
 closeOnBackdropClick($('profile-self-dialog'),()=>{cancelSelfEditor();$('profile-self-dialog').close();});
  window.GameShelfHTTP.use({
    name: 'profiles',
    async after(ctx, response) {
      if (!ctx.sameOrigin || !ctx.intercept || response.status !== 401) return;
      const result = await ctx.readJSON(response);
      if (result?.code === 'profile_required') {
        clearIdentityState();
        initialize().catch(notifyError);
      }
    }
  });
  window.GameShelfProfiles={refreshControls,isEnabled:()=>management?.enabled??state.enabled,removeGuardian:id=>openGuardianRemoval(true,id),initialize,open:openManager,offerTour,hasProfiles:async()=>{const value=await request('/api/profiles');return value.hasProfileData||value.profiles?.some(p=>!p.standaloneGuardian);}};
})();
