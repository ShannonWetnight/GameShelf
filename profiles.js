/* Personal shelves use their own identity; the shared Guardian PIN protects management. */
(() => {
 const $=id=>document.getElementById(id),builtins=new Set(['child','adult','administrator']);
 let state={enabled:false,profiles:[]},management,catalog=[],editing,editingRole,pendingRemoval,required=false,initializing,enabledDraft=false,themePreviewed=false;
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
 // Keep the character names and mix in handles unique to each palette.
 // Build only the selected theme's combinations when someone rolls.
 const nicknameThemes={
  classic: ['Golden Amber Royal Lucky Brave Emerald Silver Noble Bold Grand Copper Blue Diamond Mighty Secret Ancient', 'Knight Champion Hero Player Ranger Scout Captain Legend Archer Squire Mage Dragon Rogue Bard Paladin Falcon'],
  light: ['Sunny Pearl Dawn Cloud Ivory Bright Daybreak Crystal Sky Honey Morning Clear Prism Opal Silver Sunbeam', 'Lark Finch Kite Glider Dancer Hare Dove Sparrow Swan Sprite Fox Sailor Drifter Angel Scout Pilot'],
  dark: ['Obsidian Ember Cinder Shadow Ash Iron Onyx Dim Silent Hidden Velvet Black Granite Raven Hollow Dusk', 'Ranger Knight Scout Wolf Lynx Hunter Oracle Seeker Cloak Warden Wanderer Fox Monk Drake Guardian Giant', 'shadow'],
  retro: ['Pixel Arcade Turbo Cosmic Bonus Combo Rainbow Laser Super Hyper Disco Astro', 'Jumper Runner Hero Blaster Racer Wizard Hopper Ninja Brawler Champ Kid Pilot', 'retro'],
  neon: ['Laser Electric Hotwire Neon Plasma Ultra Violet Chrome Pulse Strobe Vector Holo', 'Runner Glider Racer Rider Scout Hacker DJ Skater Striker Ghost Beat Nova', 'tech'],
  cartridge: ['Pocket Console Turbo Cable Link Power Retro Bonus Secret Turbocharged Stereo Mint', 'Kid Hero Jumper Ninja Bot Sprite Runner Champ Wizard Ranger Ace Gamer', 'retro'],
  cosmos: ['Orbital Comet Nova Solar Stellar Astral Nebula Cosmic Lunar Stardust Galaxy Eclipse', 'Voyager Pilot Ranger Scout Captain Drifter Pioneer Starling Hopper Nomad Pathfinder Explorer', 'space'],
  ion: ['Proton Quantum Ionic Reactor Atomic Fusion Plasma Photon Magnetic Electron Polar Prism', 'Rider Ranger Pilot Rocket Droid Spark Wave Bolt Knight Racer Titan Scout', 'tech'],
  rose: ['Rose Petal Berry Peony Lilac Blush Cherry Tulip Ruby Candy Peach Coral', 'Bunny Finch Bear Sprite Fox Cat Fairy Swan Scout Mouse Bee Panda', 'cozy'],
  midnight: ['Moonlit Twilight Eclipse Indigo Starlit Dream Lunar Evening Velvet Dusky Sapphire Silver', 'Owl Wanderer Voyager Wolf Cat Herald Wisp Watcher Moth Weaver Bard Oracle', 'shadow'],
  lattice: ['Binary Logic Circuit Cipher Vector Matrix Prism Fractal Crystal Cobalt Copper Digital', 'Weaver Architect Hacker Ghost Fox Engineer Coder Builder Pilot Agent Seeker Knight', 'tech'],
  rain: ['Misty Puddle River Rainy Dew Moss Silver Drizzle Ripple Brook Cloudy Foggy', 'Otter Duck Frog Hopper Scout Turtle Heron Sailor Sparrow Snail Skipper Sprout', 'cozy'],
  storm: ['Thunder Tempest Gale Lightning Cyclone Static Wild Squall Wind Flash Rolling Storm', 'Chaser Rider Hawk Hunter Drake Knight Glider Wolf Pilot Ranger Falcon Giant', 'shadow'],
  autumn: ['Maple Amber Harvest Pumpkin Cinnamon Orchard Chestnut Russet Acorn Hazelnut Oak Copper', 'Fox Owl Knight Badger Squirrel Scout Wizard Bard Hedgehog Bear Forager Sprite', 'fantasy'],
  spring: ['Clover Blossom Daffodil Meadow Willow Daisy Honeydew Fern Violet Petal Lily Cherry', 'Rabbit Bumblebee Fawn Gardener Sparrow Lamb Firefly Sprite Robin Panda Frog Finch', 'cozy'],
  summer: ['Sunset Mango Tidal Coconut Sunny Island Lagoon Coral Sandy Lemon Tropical Ocean', 'Surfer Dolphin Skipper Sailor Crab Glider Otter Explorer Ray Racer Ranger Turtle', 'retro'],
  winter: ['Frost Snowy Polar Glacier Icicle Arctic Evergreen Aurora Frosted Snowflake Alpine Ice', 'Penguin Fox Bear Skater Owl Ranger Yeti Knight Lynx Wolf Scout Hare', 'fantasy']
 };
 const allCharacters=[...new Set(Object.values(nicknamePools).flat())];
 function nicknameChoices(theme){
  const words=nicknameThemes[theme];
  if(!words)return allCharacters;
  const [prefixes,suffixes,group]=words;
  const endings=suffixes.split(' ');
  const handles=prefixes.split(' ').flatMap(prefix=>endings.map(ending=>prefix+' '+ending));
  return handles.concat(nicknamePools[group]||allCharacters);
 }
 function pickRandomNickname(themeValue,inputEl,buttonEl){
  const theme=(!themeValue||themeValue==='system'||themeValue==='random')?document.documentElement.dataset.theme:themeValue;
  const choices=nicknameChoices(theme).filter(name=>name!==inputEl.value);
  inputEl.value=choices[crypto.getRandomValues(new Uint32Array(1))[0]%choices.length];
  inputEl.dispatchEvent(new Event('input',{bubbles:true}));
  animateControl(buttonEl);
  const svg=buttonEl.querySelector('svg');
  svg?.animate?.([{transform:'rotate(0) scale(1)'},{transform:'rotate(-22deg) scale(1.12)'},{transform:'rotate(18deg) scale(1.05)'},{transform:'rotate(0) scale(1)'}],{duration:typeof motionDuration==='function'?motionDuration(350):350,easing:'ease-out'});
 }
 $('profile-random-name').addEventListener('click',()=>pickRandomNickname($('profile-theme').value,$('profile-nickname'),$('profile-random-name')));
 $('wizard-random-name').addEventListener('click',()=>pickRandomNickname(wizard?.theme||$('wizard-theme').value,$('wizard-nickname'),$('wizard-random-name')));
 const roleHelp=id=>({administrator:'Guardian: administers the shared shelf, profiles, and permissions.',adult:'Adult: browse and personalize the shelf, with Guardian approval for administration.',child:'Child: enjoy the allowed games without changing shared administration.'}[id]||'Custom role with permissions defined in Manage Roles.');
 function roleTone(id){const seen=new Set();while(management?.roles?.[id]?.template&&!builtins.has(id)&&!seen.has(id)){seen.add(id);id=management.roles[id].template;}return builtins.has(id)?id:'';}
 const palette={administrator:'#ffc34f',adult:'#70b8ff',child:'#65d98c'};
 function roleColor(id){return id==='administrator'?palette.administrator:management?.roles?.[id]?.color||state.roleColors?.[id]||palette[roleTone(id)]||'#70b8ff';}
 function colorInput(kind,item,fallback){const input=$(kind+'-color');input.value=item?.color||fallback;input.dataset.initial=input.value;input.disabled=item?.id==='administrator';$(kind+'-color-field').dataset.tooltip=input.disabled?'GameShelf Guardians always use the Guardian gold color.':'Choose a '+kind+' color';}
 function chosenColor(kind,item){const input=$(kind+'-color');return input.disabled?'':input.value===input.dataset.initial?item?.color||'':input.value;}
 function customRoleColor(id){const color=id&&id!=='administrator'?(management?.roles?.[id]?.color||state.roleColors?.[id]||''):'';return /^#[0-9a-f]{6}$/i.test(color)?color:'';}
 function applyRoleAppearance(node,id,tone=roleTone(id)||id){if(tone)node.dataset.role=tone;else delete node.dataset.role;if(id)node.dataset.roleId=id;else delete node.dataset.roleId;const color=customRoleColor(id);if(color){node.dataset.roleColor=color;node.dataset.customColor='true';node.style.setProperty('--role-color',color,'important');}else{delete node.dataset.roleColor;delete node.dataset.customColor;node.style.removeProperty('--role-color');}}
 function applyRoleOption(option,id){option.dataset.role=roleTone(id)||id;option.dataset.roleId=id;const color=customRoleColor(id);if(color){option.dataset.roleColor=color;option.dataset.customColor='true';}else{delete option.dataset.roleColor;delete option.dataset.customColor;}}
 function roleBadge(id){const span=document.createElement('span');span.className='gs-role-badge';span.textContent=roleName(id);applyRoleAppearance(span,id);span.dataset.tooltip=roleHelp(id);return span;}
 function roleBadges(roles,profile){const area=document.createElement('div');area.className='gs-profile-badges';const id=roles?.[0];if(id){const badge=roleBadge(id);if(id==='administrator'&&profile?.usesGuardianPIN)badge.prepend(guardianMark(profile));area.append(badge);}return area;}
 function choice(text,value,checked){const label=document.createElement('label'),input=document.createElement('input');label.className='gs-profile-choice';input.type='checkbox';input.value=value;input.checked=checked;label.append(input,document.createTextNode(text));return label;}
 function clearIdentityState(){window.GameShelfLibraryView?.clear();if(document.body.classList.contains('gs-needs-setup'))return;if(typeof gamesCache!=='undefined')gamesCache=[];document.querySelectorAll('.gs-card').forEach(card=>card.remove());document.body.classList.add('gs-profile-required');}
 function persistIdentity(profile){const previous=localStorage.getItem('gameshelf:active-profile')||'',next=profile?.id||'';if(previous!==next){localStorage.setItem('gameshelf:playlist-profile:'+previous,localStorage.getItem('gameshelf:cart')||'[]');localStorage.setItem('gameshelf:cart',localStorage.getItem('gameshelf:playlist-profile:'+next)||'[]');for(const key of preferenceKeys)localStorage.removeItem('gameshelf:'+key);}if(profile)importPreferences(profile.preferences||{});localStorage.setItem('gameshelf:active-profile',next);sessionStorage.setItem('gameshelf:profile-context',next);}
 const genericUser='<svg viewBox="2 1 20 20" aria-hidden="true">'+$('profile-switcher').querySelector('svg').innerHTML+'</svg>';
 function avatarImage(value){if(!value){const placeholder=document.createElement('span');placeholder.className='gs-profile-placeholder';placeholder.innerHTML=genericUser;return placeholder;}const img=document.createElement('img');img.alt='';img.loading='lazy';img.addEventListener('error',()=>{if(img.isConnected)img.replaceWith(avatarImage(''));},{once:true});img.src=GameShelfAvatars.url(value);return img;}
 function editorPhoto(value){const button=$('profile-photo'),img=$('profile-photo-image'),hasPhoto=!!value;button.classList.toggle('has-photo',hasPhoto);img.hidden=!hasPhoto;if(hasPhoto)img.src=GameShelfAvatars.url(value);else img.removeAttribute('src');}
 function selfPhoto(value){const button=$('profile-self-photo'),img=$('profile-self-image'),hasPhoto=!!value;button.classList.toggle('has-photo',hasPhoto);img.hidden=!hasPhoto;button.querySelector('.gs-profile-placeholder')?.remove();if(hasPhoto)img.src=GameShelfAvatars.url(value);else {img.removeAttribute('src');button.prepend(avatarImage(''));}}
 function switcherPhoto(value){const switcher=$('profile-switcher'),fallbackSvg=switcher.querySelector('svg'),hasPhoto=!!value;switcher.querySelector('img')?.remove();switcher.classList.toggle('has-photo',hasPhoto);if(fallbackSvg)fallbackSvg.toggleAttribute('hidden',hasPhoto);if(!hasPhoto)return;const img=document.createElement('img');img.alt='';img.loading='eager';img.addEventListener('error',()=>{if(!img.isConnected)return;img.remove();switcher.classList.remove('has-photo');if(fallbackSvg)fallbackSvg.removeAttribute('hidden');},{once:true});img.src=GameShelfAvatars.url(value);switcher.append(img);}
 $('profile-photo-image').addEventListener('error',()=>{const img=$('profile-photo-image');if(!img.getAttribute('src'))return;img.hidden=true;$('profile-photo').classList.remove('has-photo');});
 $('profile-self-image').addEventListener('error',()=>{const button=$('profile-self-photo'),img=$('profile-self-image');if(!img.getAttribute('src'))return;img.hidden=true;button.classList.remove('has-photo');if(!button.querySelector('.gs-profile-placeholder'))button.prepend(avatarImage(''));});

 function guardianMark(profile){const mark=document.createElement('span');mark.className='gs-guardian-mark';mark.dataset.tooltip='Linked to '+(management?.guardians?.find(g=>g.id===(profile.guardianID||'guardian-1'))?.name||(profile.guardianID==='guardian-2'?'Guardian 2':'Guardian 1'));mark.innerHTML='<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2 3 6v6c0 5 9 10 9 10s9-5 9-10V6zM9 12l2 2 4-5"/></svg>';return mark;}
 async function loginProfile(profile,pin){const result=await request('/api/profiles/login',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({id:profile.id,pin})});if(result.changeRequired){window.GameShelfTheme?.setSignedOut?.(true);state.active=null;required=true;clearIdentityState();$('profile-picker-close').hidden=true;$('profile-sign-out').hidden=true;setTimeout(()=>openSelfEditor(profile,true),typeof motionDuration==='function'?motionDuration(180):180);return;}persistIdentity(result.profile);if(result.showTour)sessionStorage.setItem('gameshelf:profile-tour',result.profile.id);localStorage.setItem('gameshelf:profile-change',String(Date.now()));location.reload();}
 function syncPickerScrollCue(){
  const list=$('profile-picker-list');
  if(!list)return;
  const moreBelow=list.scrollHeight-list.clientHeight-list.scrollTop>4;
  const moreAbove=list.scrollTop>4;
  list.classList.toggle('has-more-below',moreBelow);
  list.classList.toggle('has-more-above',moreAbove);
 }
 function pickerColumns(count,maxFittingCols){
  if(count<=6||count<=maxFittingCols||maxFittingCols<=2||count%2!==0)return maxFittingCols;
  const minBalanced=Math.min(4,maxFittingCols);
  for(let c=maxFittingCols;c>=minBalanced;c--){
   if(count%c===0)return c;
  }
  const minRows=Math.ceil(count/maxFittingCols);
  for(let c=maxFittingCols-1;c>=minBalanced;c--){
   if(Math.ceil(count/c)===minRows)return c;
  }
  return maxFittingCols;
 }
 function layoutPicker(){
  const dialog=$('profile-picker'),list=$('profile-picker-list');
  if(!state.profiles.length){
   dialog.style.removeProperty('max-height');
   dialog.style.removeProperty('margin-top');
   dialog.style.removeProperty('margin-bottom');
   list.style.gridTemplateColumns='';
   list.style.gridAutoRows='';
   list.style.removeProperty('--picker-tile-size');
   syncPickerScrollCue();
   return;
  }
  if(!list.children.length)return;
  const scale=typeof uiScale==='number'?uiScale:1,style=getComputedStyle(dialog);
  const borderH=(parseFloat(style.borderLeftWidth)||0)+(parseFloat(style.borderRightWidth)||0);
  const borderV=(parseFloat(style.borderTopWidth)||0)+(parseFloat(style.borderBottomWidth)||0);
  const padding=parseFloat(style.paddingLeft)+parseFloat(style.paddingRight)+borderH;
  const padV=parseFloat(style.paddingTop)+parseFloat(style.paddingBottom)+borderV;
  const headerEl=dialog.querySelector('.gs-settings-header');
  const headerMB=headerEl?(parseFloat(getComputedStyle(headerEl).marginBottom)||0):16;
  const viewportW=innerWidth/scale,viewportH=innerHeight/scale;
  const brandRect=document.querySelector('.gs-brand')?.getBoundingClientRect();
  const brandGap=viewportH<460?6:12;
  const bottomGap=viewportH<460?8:12;
  const rawBrandClear=brandRect&&brandRect.height>0?Math.ceil(brandRect.bottom/scale+brandGap):bottomGap;
  const minDialogH=140;
  const brandClear=viewportH-rawBrandClear-bottomGap>=minDialogH?rawBrandClear:Math.max(bottomGap,Math.floor(viewportH-minDialogH-bottomGap));
  const maxDialogH=Math.max(minDialogH,Math.floor(viewportH-brandClear-bottomGap));
  const width=Math.max(130,viewportW-24-padding),gap=12,count=Math.max(1,state.profiles.length);
  const hasDesktopScrollbar=!matchMedia('(max-width: 680px), (pointer: coarse)').matches;
  const applySizing=measuredHeaderH=>{
   const chrome=Math.ceil(padV+measuredHeaderH+headerMB);
   const availHeight=Math.max(72,Math.floor(maxDialogH-chrome));
   const minTile=Math.min(width<420?118:130,availHeight);
   const minColTile=width<420?Math.min(126,availHeight):Math.min(156,availHeight);
   const maxCols=Math.min(6,count);
   let maxFittingCols=1;
   for(let c=maxCols;c>=1;c--){
    if(c*minColTile+(c-1)*gap<=width){maxFittingCols=c;break;}
   }
   const columns=pickerColumns(count,maxFittingCols);
   const totalRows=Math.ceil(count/columns);
   const calcTile=availW=>{
    const maxByW=(availW-(columns-1)*gap)/columns;
    const fitAllH=(availHeight-(totalRows-1)*gap)/totalRows;
    const desired=totalRows*minTile+(totalRows-1)*gap<=availHeight?Math.min(220,maxByW,fitAllH):Math.min(220,maxByW,availHeight);
    return Math.max(72,Math.floor(Math.min(220,maxByW,availHeight,Math.max(minTile,desired))));
   };
   let size=calcTile(width);
   let needsScroll=totalRows*size+(totalRows-1)*gap>availHeight;
   const scrollGutter=needsScroll&&hasDesktopScrollbar?18:0;
   if(scrollGutter){
    size=calcTile(Math.max(130,width-scrollGutter));
    needsScroll=totalRows*size+(totalRows-1)*gap>availHeight;
   }
   const gridWidth=columns*size+(columns-1)*gap;
   const dialogInner=Math.max(Math.min(width,220),Math.min(width,gridWidth+(needsScroll?scrollGutter:0)));
   dialog.style.width=Math.ceil(dialogInner+padding)+'px';
   dialog.style.maxHeight=maxDialogH+'px';
   list.style.setProperty('--picker-tile-size',size+'px');
   list.style.gridTemplateColumns='repeat('+columns+','+size+'px)';
   list.style.gridAutoRows=size+'px';
   list.style.maxHeight=availHeight+'px';
   const estHeight=Math.min(maxDialogH,chrome+totalRows*size+(totalRows-1)*gap);
   if(brandClear>bottomGap&&(viewportH-estHeight)/2<brandClear){
    dialog.style.marginTop=brandClear+'px';
    dialog.style.marginBottom='auto';
   }else{
    dialog.style.removeProperty('margin-top');
    dialog.style.removeProperty('margin-bottom');
   }
  };
  let headerH=dialog.open?(headerEl?.getBoundingClientRect().height/scale||36):36;
  applySizing(headerH);
  if(dialog.open&&headerEl){
   const wrappedHeaderH=headerEl.getBoundingClientRect().height/scale||headerH;
   if(Math.abs(wrappedHeaderH-headerH)>1)applySizing(wrappedHeaderH);
  }
  syncPickerScrollCue();
 }
 $('profile-picker-list').addEventListener('scroll',syncPickerScrollCue,{passive:true});
 addEventListener('resize',layoutPicker);new MutationObserver(layoutPicker).observe(document.documentElement,{attributes:true,attributeFilter:['style']});
 const syncPickerOpen=()=>document.body.classList.toggle('gs-profile-picker-open',Boolean($('profile-picker')?.open));
 syncPickerOpen();
 if($('profile-picker')&&typeof MutationObserver==='function')new MutationObserver(syncPickerOpen).observe($('profile-picker'),{attributes:true,attributeFilter:['open']});
 $('profile-picker').addEventListener('close',syncPickerOpen);
 function renderPicker(canClose=false){
  window.GameShelfTheme?.setSignedOut?.(state.enabled&&!state.active);
  $('profile-picker-list').replaceChildren();$('profile-picker-close').hidden=!canClose;$('profile-sign-out').hidden=!state.active;
  for(const profile of state.profiles){const item=button('',async()=>{if(profile.pinRequired===false)await loginProfile(profile,'');else await GameShelfAccess.promptPIN(profile.nickname,pin=>loginProfile(profile,pin),{guardian:!!profile.usesGuardianPIN,avatar:profile.avatar||'',name:profile.nickname});});item.className='gs-profile-tile';item.autofocus=!$('profile-picker-list').children.length;item.setAttribute('aria-label',profile.nickname);const caption=document.createElement('div'),name=document.createElement('span'),badges=roleBadges(profile.roles,profile),badge=badges.querySelector('.gs-role-badge');if(badge){badge.id='profile-tile-role-'+$('profile-picker-list').children.length;item.setAttribute('aria-describedby',badge.id);}caption.className='gs-profile-caption';name.className='gs-profile-name';name.textContent=profile.nickname;caption.append(name,badges);item.append(avatarImage(profile.avatar),caption);$('profile-picker-list').append(item);}
  if(!state.profiles.length){const p=document.createElement('p');p.textContent='Ask a Guardian to add a profile.';$('profile-picker-list').append(p);}layoutPicker();const picker=$('profile-picker');if(!picker.open||picker.dataset.closing){openModal(picker);layoutPicker();}syncPickerOpen();requestAnimationFrame(layoutPicker);
 }

 let switcherTooltip='Family profile',profileMenuFrame=0;
 const profileMenu=document.createElement('div');
 profileMenu.id='profile-menu';
 profileMenu.className='gs-profile-menu hidden';
 profileMenu.setAttribute('role','menu');
 profileMenu.setAttribute('aria-label','Profile menu');
 profileMenu.innerHTML='<div id="profile-menu-head" class="gs-profile-menu-head"><div id="profile-menu-avatar" class="gs-profile-menu-avatar"></div><div class="gs-profile-menu-meta"><strong id="profile-menu-name"></strong><div id="profile-menu-roles"></div></div></div><div class="gs-profile-menu-items"><button id="profile-menu-preferences" class="gs-profile-menu-item" type="button" role="menuitem"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="8" r="4"/><path d="M4 21v-2a8 8 0 0 1 16 0v2"/></svg><span>My Profile</span></button><button id="profile-menu-settings" class="gs-profile-menu-item" type="button" role="menuitem" aria-haspopup="dialog" aria-controls="settings-dialog" data-access-action="settings"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09a1.65 1.65 0 0 0-1-1.51 1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09a1.65 1.65 0 0 0 1.51-1 1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33h.01a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51h.01a1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82v.01a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/></svg><span>Settings</span></button><button id="profile-menu-switch" class="gs-profile-menu-item" type="button" role="menuitem"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 8h15m0 0-3.5-3.5M19 8l-3.5 3.5M20 16H5m0 0 3.5-3.5M5 16l3.5 3.5"/></svg><span>Switch Profile</span></button><div id="profile-menu-sep" class="gs-profile-menu-sep" role="separator"></div><button id="profile-menu-logout" class="gs-profile-menu-item gs-profile-menu-danger" type="button" role="menuitem"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 4H4v16h5M10 12h11m-4-4 4 4-4 4"/></svg><span>Sign Out</span></button></div>';
 document.body.append(profileMenu);
 $('profile-switcher').setAttribute('aria-haspopup','menu');
 $('profile-switcher').setAttribute('aria-controls','profile-menu');
 $('profile-switcher').setAttribute('aria-expanded','false');
 const isProfileMenuOpen=()=>!profileMenu.classList.contains('hidden');
 const visibleProfileMenuItems=()=>[...profileMenu.querySelectorAll('[role="menuitem"]')].filter(item=>!item.hidden&&!item.disabled&&!item.classList.contains('gs-access-hidden')&&!item.classList.contains('gs-access-disabled'));
 function canShowProfileSettings(){
  return !document.body.classList.contains('gs-member')&&(!window.GameShelfAccess||window.GameShelfAccess.available('settings'));
 }
 function syncHeaderSettings(){
  const enabled=Boolean(state.enabled);
  const needsSetup=document.body.classList.contains('gs-needs-setup');
  const buildInfo=$('build-info');
  if(buildInfo)buildInfo.hidden=!needsSetup&&enabled;
  const switcher=$('profile-switcher');
  if(switcher)switcher.hidden=!enabled;
  const settingsItem=$('profile-menu-settings');
  if(settingsItem)settingsItem.hidden=!canShowProfileSettings();
 }
 function syncSwitcherLabel(profile){
  const sw=$('profile-switcher');
  switcherTooltip=profile?'Profile · '+profile.nickname:'Family profile';
  sw.setAttribute('aria-label',switcherTooltip);
  if(isProfileMenuOpen())delete sw.dataset.tooltip;
  else sw.dataset.tooltip=switcherTooltip;
 }
 function stopProfileMenuFollow(){
  cancelAnimationFrame(profileMenuFrame);
  profileMenuFrame=0;
  removeEventListener('scroll',positionProfileMenu);
  removeEventListener('resize',positionProfileMenu);
 }
 function positionProfileMenu(){
  if(!isProfileMenuOpen())return;
  const sw=$('profile-switcher');
  if(!sw.getBoundingClientRect||!profileMenu.getBoundingClientRect)return;
  const rect=sw.getBoundingClientRect();
  if(rect.width<=0||rect.height<=0||rect.bottom<=0||rect.top>=innerHeight){
   closeProfileMenu(false);
   return;
  }
  const scale=typeof uiScale==='number'?uiScale:1,width=profileMenu.getBoundingClientRect().width||196*scale;
  profileMenu.style.position='fixed';
  profileMenu.style.right='auto';
  profileMenu.style.left=Math.max(8,Math.min(innerWidth-width-8,rect.right-width))/scale+'px';
  profileMenu.style.top=(rect.bottom+8)/scale+'px';
  profileMenu.style.maxHeight=Math.max(120,(innerHeight-rect.bottom-20)/scale)+'px';
 }
 function followProfileMenu(){
  cancelAnimationFrame(profileMenuFrame);
  if(!isProfileMenuOpen())return;
  positionProfileMenu();
  if(isProfileMenuOpen())profileMenuFrame=requestAnimationFrame(followProfileMenu);
 }
 function closeProfileMenu(restoreFocus=false){
  stopProfileMenuFollow();
  const wasOpen=isProfileMenuOpen();
  profileMenu.classList.add('hidden');
  const sw=$('profile-switcher');
  sw.setAttribute('aria-expanded','false');
  sw.classList.remove('gs-control-active');
  document.body.classList.remove('gs-profile-menu-open');
  sw.dataset.tooltip=switcherTooltip;
  if(wasOpen&&restoreFocus)sw.focus({preventScroll:true});
 }
 window.GameShelfMenus?.register('profile',{
  isOpen:isProfileMenuOpen,
  contains:node=>Boolean(node?.closest?.('#profile-switcher,#profile-menu')),
  close:closeProfileMenu
 });
 function openProfileMenu(focusFirst=false){
  const active=state.active;
  if(!active||state.needsProfile){closeProfileMenu(false);renderPicker(!state.needsProfile);return;}
  window.GameShelfMenus?.open('profile');
  const canEditPrefs=active.id!=='guardian';
  $('profile-menu-avatar').replaceChildren(avatarImage(active.avatar||''));
  $('profile-menu-name').textContent=active.nickname||'Profile';
  const rolesEl=$('profile-menu-roles');
  rolesEl.replaceChildren();
  const badges=roleBadges(active.effectiveRoles||active.roles,active);
  if(badges.childElementCount)rolesEl.append(badges);
  $('profile-menu-preferences').hidden=!canEditPrefs;
  $('profile-menu-settings').hidden=!canShowProfileSettings();
  $('profile-menu-switch').hidden=false;
  $('profile-menu-logout').hidden=false;
  $('profile-menu-sep').hidden=false;
  const sw=$('profile-switcher');
  delete sw.dataset.tooltip;
  sw.classList.add('gs-control-active');
  sw.setAttribute('aria-expanded','true');
  document.body.classList.add('gs-profile-menu-open');
  profileMenu.classList.remove('hidden');
  addEventListener('scroll',positionProfileMenu,{passive:true});
  addEventListener('resize',positionProfileMenu,{passive:true});
  followProfileMenu();
  if(focusFirst)visibleProfileMenuItems()[0]?.focus({preventScroll:true});
 }
 async function signOutProfile(){
  closeProfileMenu(false);
  selfOpenVersion++;
  try{await request('/api/profiles/logout',{method:'POST'});clearIdentityState();sessionStorage.removeItem('gameshelf:profile-context');localStorage.setItem('gameshelf:profile-change',String(Date.now()));location.reload();}catch(error){notifyError(error);}
 }
 // Re-enabling profiles revokes the shared shelf immediately. Finish the
 // current settings visit before asking for a new identity.
 let pickerPending=false,focusChecking=false;
 const profileSettingsDialogs=['settings-dialog','family-controls-dialog','family-dialog','family-pin-dialog','profiles-dialog','profile-wizard-dialog','profile-editor-dialog','roles-manager-dialog','role-editor-dialog','role-template-confirm-dialog','profile-remove-dialog','profile-no-library-dialog','profile-admin-warning','guardian-link-dialog','guardian-last-dialog','guardian-unlink-dialog','guardian-promote-dialog','guardian-second-dialog','setup-profile-dialog','profiles-disable-dialog','avatar-dialog','guardian-picker'];
 function isDialogActive(id){const dialog=$(id);return !!(dialog&&dialog.open&&!dialog.dataset.closing);}
 function inProfileSettings(){return profileSettingsDialogs.some(isDialogActive);}
 function inAuthOrProfileFlow(){return inProfileSettings()||isDialogActive('pin-dialog')||isDialogActive('profile-self-dialog')||!!window.GameShelfAccess?.isBusy?.();}
 $('settings-dialog').addEventListener('close',()=>{
  if($('settings-dialog').open)return;
  if(pickerPending&&!inProfileSettings())initialize().catch(notifyError);
 });
 async function initialize(refresh=false){if(initializing){const ready=await initializing;if(!refresh)return ready;}initializing=(async()=>{state=await request('/api/profiles');if(typeof state.enabled!=='boolean')return true;syncHeaderSettings();
  if(!state.enabled){pickerPending=false;closeProfileMenu(false);state.active=null;required=false;$('profile-picker').close();syncPickerOpen();document.body.classList.remove('gs-profile-required');}
  window.GameShelfTheme?.setSignedOut?.(state.enabled&&!state.active);
  switcherPhoto(state.active?.avatar||'');
  if(state.active){const old=sessionStorage.getItem('gameshelf:profile-context'),changed=old!==state.active.id||Object.entries(state.active.preferences||{}).some(([key,value])=>preferenceKeys.includes(key)&&localStorage.getItem('gameshelf:'+key)!==value);persistIdentity(state.active);if(changed){location.reload();return false;}syncSwitcherLabel(state.active);}
  else {closeProfileMenu(false);syncSwitcherLabel(null);if(!state.enabled&&localStorage.getItem('gameshelf:active-profile'))persistIdentity(null);}
  if(state.enabled&&state.needsProfile){
   closeProfileMenu(false);required=true;clearIdentityState();document.body.classList.remove('gs-booting');
   if(inProfileSettings()||isDialogActive('pin-dialog')){pickerPending=true;return false;}
   pickerPending=false;
   renderPicker();return false;
  }
  pickerPending=false;
  document.body.classList.remove('gs-profile-required');required=false;return true;
 })();try{return await initializing;}finally{initializing=null;}}
 function offerTour(){if(!document.body.classList.contains('gs-needs-setup')&&state.active&&sessionStorage.getItem('gameshelf:profile-tour')===state.active.id){sessionStorage.removeItem('gameshelf:profile-tour');GameShelfTour.prepare();GameShelfTour.offer();}}
 $('profile-switcher').addEventListener('click',async event=>{
  if(isProfileMenuOpen()){closeProfileMenu(false);return;}
  if($('profile-self-dialog').open)return;
  const fromKeyboard=event.detail===0;
  if(state.enabled&&state.active&&!state.needsProfile){openProfileMenu(fromKeyboard);return;}
  const version=++selfOpenVersion;
  try{
   state=await request('/api/profiles');
   if(version!==selfOpenVersion||!state.enabled)return;
   if(state.needsProfile||!state.active){renderPicker(!state.needsProfile);return;}
   openProfileMenu(fromKeyboard);
  }catch(error){if(version===selfOpenVersion)notifyError(error);}
 });
 $('profile-switcher').addEventListener('keydown',event=>{
  if(event.key==='ArrowDown'||event.key==='ArrowUp'){
   if(!state.enabled)return;
   event.preventDefault();
   if(isProfileMenuOpen()){
    const items=visibleProfileMenuItems();
    (event.key==='ArrowDown'?items[0]:items.at(-1))?.focus({preventScroll:true});
   }else if(state.active&&!state.needsProfile){
    openProfileMenu(false);
    const items=visibleProfileMenuItems();
    (event.key==='ArrowDown'?items[0]:items.at(-1))?.focus({preventScroll:true});
   }else $('profile-switcher').click();
  }
 });
 profileMenu.addEventListener('keydown',event=>{
  const items=visibleProfileMenuItems();if(!items.length)return;
  const index=items.indexOf(document.activeElement);
  if(event.key==='ArrowDown'){event.preventDefault();items[(index+1)%items.length].focus({preventScroll:true});}
  else if(event.key==='ArrowUp'){event.preventDefault();items[(index-1+items.length)%items.length].focus({preventScroll:true});}
  else if(event.key==='Home'){event.preventDefault();items[0].focus({preventScroll:true});}
  else if(event.key==='End'){event.preventDefault();items[items.length-1].focus({preventScroll:true});}
  else if(event.key==='Escape'){event.preventDefault();event.stopPropagation();closeProfileMenu(true);}
  else if(event.key==='Tab'){closeProfileMenu(true);}
 });
 document.addEventListener('keydown',event=>{
  if(event.key==='Escape'&&isProfileMenuOpen()){event.preventDefault();event.stopImmediatePropagation();closeProfileMenu(true);}
 },true);
 $('profile-menu-settings').addEventListener('click',()=>{
  closeProfileMenu(false);
  window.GameShelfOpenSettings?.($('profile-switcher'));
 });
 $('profile-menu-preferences').addEventListener('click',async()=>{
  closeProfileMenu(false);
  if($('profile-self-dialog').open)return;
  const version=++selfOpenVersion;
  try{
   state=await request('/api/profiles');
   if(version!==selfOpenVersion||!state.enabled)return;
   if(state.needsProfile||!state.active||state.active.id==='guardian'){renderPicker(!state.needsProfile);return;}
   await openSelfEditor(state.active,false,version);
   $('profile-self-dialog')._returnFocus=$('profile-switcher');
  }catch(error){if(version===selfOpenVersion)notifyError(error);}
 });
 $('profile-menu-switch').addEventListener('click',async()=>{
  closeProfileMenu(false);
  const version=++selfOpenVersion;
  try{
   state=await request('/api/profiles');
   if(version!==selfOpenVersion||!state.enabled)return;
   renderPicker(!state.needsProfile);
   $('profile-picker')._returnFocus=$('profile-switcher');
  }catch(error){if(version===selfOpenVersion)notifyError(error);}
 });
 $('profile-menu-logout').addEventListener('click',signOutProfile);
 $('profile-picker-close').addEventListener('click',()=>{if(!required)$('profile-picker').close();});$('profile-picker').addEventListener('cancel',event=>{if(required)event.preventDefault();});
 $('profile-sign-out').addEventListener('click',signOutProfile);
 $('profile-guardian').addEventListener('click',async()=>{
  if($('profile-picker').dataset.closing)return;
  const button=$('profile-guardian');
  button.setAttribute('aria-busy','true');
  try{await GameShelfAccess.openFamily();}
  catch(error){notifyError(error);}
  finally{button.removeAttribute('aria-busy');}
 });
 addEventListener('storage',event=>{if(event.key==='gameshelf:profile-change'){clearIdentityState();location.reload();}});
 addEventListener('focus',async()=>{
  if(focusChecking||!state.enabled||management||initializing||inAuthOrProfileFlow())return;
  const prevEnabled=Boolean(state.enabled),prevNeedsProfile=Boolean(state.needsProfile),prevActiveId=state.active?.id||'';
  focusChecking=true;
  try{
   const next=await request('/api/profiles');
   if(management||initializing||inAuthOrProfileFlow())return;
   const nextEnabled=Boolean(next.enabled),nextNeedsProfile=Boolean(next.needsProfile),nextActiveId=next.active?.id||'';
   if(nextEnabled!==prevEnabled||nextNeedsProfile!==prevNeedsProfile||nextActiveId!==prevActiveId){
    if(nextNeedsProfile)clearIdentityState();
    location.reload();
   }
  }catch{}
  finally{focusChecking=false;}
 });
 function setFamilyActions(enabled){
  for(const id of ['family-open-profiles','family-configure']){
   const button=$(id),row=button.closest('.gs-settings-backup');
   button.disabled=!enabled;
   if(enabled){
    delete row.dataset.guardianTooltip;
    row.removeAttribute('tabindex');
   }else{
    row.tabIndex=0;
    row.dataset.guardianTooltip='Enable family profiles in Family Controls to use this option.';
   }
  }
 }
 function syncManagement(){const enabled=$('profiles-enabled').checked;enabledDraft=enabled;$('profiles-options').inert=!enabled;$('profiles-options').classList.toggle('gs-options-disabled',!enabled);setFamilyActions(enabled);}
 function linkedGuardianIDs(){return new Set((management?.profiles||[]).filter(p=>p.usesGuardianPIN).map(p=>p.guardianID||'guardian-1'));}
 function unlinkedGuardians(){const linked=linkedGuardianIDs();return (management?.guardians||[]).filter(g=>!linked.has(g.id));}
 function availableNewGuardianSlot(){const used=new Set((management?.guardians||[]).map(g=>g.id));if(used.size>=2)return '';return !used.has('guardian-1')?'guardian-1':'guardian-2';}
 function canAssignGuardian(){return unlinkedGuardians().length>0||availableNewGuardianSlot()!=='';}
 function guardianDisplayName(id){const slot=id||'guardian-1';const linked=management?.profiles?.find(p=>p.usesGuardianPIN&&(p.guardianID||'guardian-1')===slot);return linked?.nickname||management?.guardians?.find(g=>g.id===slot)?.name||(slot==='guardian-2'?'Guardian 2':'Guardian 1');}
 function allowlistedProfilePayload(source,overrides={}){
  const merged={...(source||{}),...overrides},out={};
  for(const key of ['id','nickname','avatar','guardianID','hidden','forcePINChange','usesGuardianPIN','tourPending','pinRequired','roles','unprotectedAdmin','hasSavedPIN','allLibraries','libraries','allGames','games','preferences','favorites']){
   if(merged[key]!==undefined)out[key]=merged[key];
  }
  return out;
 }
 async function openGuardianPINSettings(guardianID){
  const saved=await GameShelfAccess.openPIN(guardianID);
  if(!saved)return;
  if(!GameShelfAccess.canUse('admin')){
   if($('profile-editor-dialog').open){await restoreProfileTheme();$('profile-editor-dialog').close();}
   if($('profiles-dialog').open){management=null;$('profiles-dialog').close();}
   if(state.enabled&&!document.body.classList.contains('gs-needs-setup'))clearIdentityState();
   showNotification('Guardian PIN saved. Re-enter the new Guardian PIN to continue managing profiles.');
   return;
  }
  if($('profiles-dialog').open)await reloadManagement();
 }
  function renderManagement() {
    $('profiles-enabled').checked = enabledDraft;
    const unlinked = unlinkedGuardians();
    $('unlinked-guardians').hidden = unlinked.length === 0;
    const unlinkedList = $('unlinked-guardians-list');
    unlinkedList.replaceChildren();
    for (const guardian of unlinked) {
      const row = document.createElement('article');
      row.className = 'gs-unlinked-guardian-row';
      row.dataset.guardianId = guardian.id;
      const info = document.createElement('div');
      info.className = 'gs-unlinked-guardian-info';
      const shield = guardianMark({ guardianID: guardian.id });
      const title = document.createElement('strong');
      title.textContent = guardian.name;
      const badge = document.createElement('span');
      badge.className = 'gs-role-badge';
      badge.dataset.role = 'administrator';
      badge.textContent = 'Standalone PIN';
      info.append(shield, title, badge);
      const actions = document.createElement('div');
      actions.className = 'gs-unlinked-guardian-actions';
      const complete = button('Complete Profile', () => openCompleteGuardian(guardian.id));
      complete.setAttribute('aria-label', 'Complete Profile for ' + guardian.name);
      const pinBtn = button('PIN Settings', () => openGuardianPINSettings(guardian.id));
      pinBtn.setAttribute('aria-label', 'PIN Settings for ' + guardian.name);
      const removeBtn = button('Remove', () => openGuardianRemoval(true, guardian.id), true);
      removeBtn.setAttribute('aria-label', 'Remove ' + guardian.name);
      actions.append(complete, pinBtn, removeBtn);
      row.append(info, actions);
      unlinkedList.append(row);
    }

    $('profiles-list').replaceChildren();
    const add = button('', () => openProfileWizard());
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
      actions.append(iconButton('Edit ' + profile.nickname, () => editProfile(profile), 'm4 16 12-12 4 4L8 20H4zM13 7l4 4', false, 'gs-profile-action'));
      if (profile.usesGuardianPIN) {
        actions.append(iconButton('Remove ' + profile.nickname, () => openGuardianRemoval(true, profile.guardianID || 'guardian-1'), 'M4 6h16M9 6V3h6v3M6 6l1 15h10l1-15M10 10v7m4-7v7', true, 'gs-profile-action'));
      } else {
        actions.append(iconButton('Remove ' + profile.nickname, () => confirmRemove('Remove ' + profile.nickname + '?' + (management.enabled && management.profiles.length === 1 ? ' Removing the last profile turns off Family Profiles, so anyone will be able to export, restore, and wipe GameShelf.' : ''), { operation: 'deleteProfile', profile: { id: profile.id } }), 'M4 6h16M9 6V3h6v3M6 6l1 15h10l1-15M10 10v7m4-7v7', true, 'gs-profile-action'));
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
      const details = document.createElement('div'), count = document.createElement('small');
      details.className = 'gs-role-details';
      const assigned = management.profiles.filter(profile => profile.roles?.includes(role.id)).length;
      count.textContent = (builtins.has(role.id) ? 'Built-in' : 'Custom') + ' / ' + assigned + (assigned === 1 ? ' profile' : ' profiles');
      details.append(roleBadge(role.id), count);
      row.append(details, actions);
      $('roles-list').append(row);
    }
    syncManagement();
  }
 async function reloadManagement(){await ownerAccess();management=await request('/api/profiles?manage=1');renderManagement();}
 async function openManager(){if(!await GameShelfAccess.enter('admin'))return;if(document.body.classList.contains('gs-needs-setup'))await window.GameShelfSetup?.stageForProfiles();management=await request('/api/profiles?manage=1');enabledDraft=management.enabled;renderManagement();openModal($('profiles-dialog'));}
 $('family-open-profiles').addEventListener('click',()=>openManager().catch(notifyError));
 $('setup-family-profiles').addEventListener('click',async event=>{
  const button=event.currentTarget;
  button.disabled=true;
  try{
   await window.GameShelfSetup?.stageForProfiles();
   await GameShelfAccess.refresh();
   if(GameShelfAccess.configured()){await GameShelfAccess.openFamily();return;}
   await setupProfiles();
   management=null;
   await GameShelfAccess.leave('admin').catch(()=>{});
  }catch(error){notifyError(error);}
  finally{button.disabled=false;if(!document.querySelector('dialog[open]'))button.focus({preventScroll:true});}
 });
 function setupOffer(id){
  const dialog=$(id+'-dialog');
  return new Promise(resolve=>{
   dialog.addEventListener('close',()=>resolve(dialog.returnValue==='yes'),{once:true});
   dialog.returnValue='';
   openModal(dialog);
  });
 }
 for(const id of ['guardian-second','setup-profile']){
  for(const answer of ['yes','no'])$(id+'-'+answer).addEventListener('click',()=>$(id+'-dialog').close(answer));
 }
 async function setupProfiles(){
  if(!await openProfileWizard({bootstrapFirstGuardian:true,enableProfiles:true}))return;
  if(await setupOffer('guardian-second'))await openProfileWizard({guardianOnly:true,preferredSlot:'guardian-2'});
  while(await setupOffer('setup-profile')){
   if(!await openProfileWizard({regularOnly:true}))break;
  }
 }
 $('family-controls-dialog').addEventListener('close',()=>{if($('family-controls-dialog').open)return;if(!$('profiles-dialog').open&&!$('profile-wizard-dialog').open){management=null;if(!window.GameShelfAccess?.isBusy?.())initialize().catch(notifyError);}});
 $('profiles-close').addEventListener('click',()=>$('profiles-dialog').close());$('profiles-dialog').addEventListener('close',()=>{if($('profiles-dialog').open)return;management=null;if(!$('family-dialog').open&&!$('family-controls-dialog').open&&!$('profile-wizard-dialog').open)GameShelfAccess.leave('admin').catch(()=>{});initialize().catch(notifyError);});
 async function refreshControls(){const current=await request('/api/profiles');state.enabled=current.enabled;if(Array.isArray(current.guardians))state.guardians=current.guardians;if(management)management.enabled=current.enabled;$('profiles-enabled').checked=current.enabled;setFamilyActions(current.enabled);syncHeaderSettings();}
 function confirmDisableProfiles(){
  const dialog=$('profiles-disable-dialog');
  return new Promise(resolve=>{
   dialog.addEventListener('close',()=>resolve(dialog.returnValue==='confirm'),{once:true});
   dialog.returnValue='';
   openModal(dialog);
  });
 }
 $('profiles-disable-confirm').addEventListener('click',()=>$('profiles-disable-dialog').close('confirm'));
 for(const id of ['profiles-disable-close','profiles-disable-cancel'])$(id).addEventListener('click',()=>$('profiles-disable-dialog').close('cancel'));
 closeOnBackdropClick($('profiles-disable-dialog'));
 $('profiles-enabled').addEventListener('change',async()=>{
  const input=$('profiles-enabled'),enabled=input.checked;input.disabled=true;$('family-open-profiles').disabled=true;$('family-configure').disabled=true;
  try{
   const current=await request('/api/profiles');
   state.enabled=current.enabled;
   if(Array.isArray(current.guardians))state.guardians=current.guardians;
   await GameShelfAccess.refresh();
   if(enabled){
    const guardians=state.guardians||GameShelfAccess.guardians?.()||[];
    if(!GameShelfAccess.configured()||!guardians.length){
     if(document.body.classList.contains('gs-needs-setup'))await setupProfiles();
     else await openProfileWizard({bootstrapFirstGuardian:true,enableProfiles:true});
     return;
    }
    const explainer='Sign back in as a GameShelf Guardian to re-enable Family Profiles and restore profile permissions.';
    if(!await GameShelfAccess.fresh(['admin'],{requireGuardian:true,explainer}))return;
    const result=await request('/api/profiles',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({operation:'configure',enabled:true})});
    state.enabled=true;enabledDraft=true;if(management)management.enabled=true;
    if(result?.profile){
     state.active=result.profile;
     state.needsProfile=false;
     persistIdentity(result.profile);
     switcherPhoto(result.profile.avatar||'');
     syncSwitcherLabel(result.profile);
     pickerPending=false;
    }else{
     pickerPending=!document.body.classList.contains('gs-needs-setup');
     clearIdentityState();
    }
    await GameShelfAccess.applyLease(result);
    syncHeaderSettings();
    if(result?.profile){await loadServerSettings();await loadGames();}
    showNotification('Family Profiles enabled.');
    return;
   }
   if(!await confirmDisableProfiles())return;
   if(!await GameShelfAccess.fresh(['admin'],{requireGuardian:true,explainer:'Confirm with a GameShelf Guardian PIN to turn off Family Profiles.'}))return;
   await request('/api/profiles',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({operation:'configure',enabled:false})});
   state.enabled=false;enabledDraft=false;if(management)management.enabled=false;
   pickerPending=false;
   await GameShelfAccess.applyLease(null);
   persistIdentity(null);await initialize(true);await GameShelfAccess.refresh();await loadServerSettings();await loadGames();
   showNotification('Family Profiles turned off.');
  }catch(error){notifyError(error);}finally{try{await refreshControls();}catch(error){input.checked=state.enabled;setFamilyActions(state.enabled);notifyError(error);}input.disabled=false;}
 });
 $('roles-manage').addEventListener('click',()=>openModal($('roles-manager-dialog')));$('roles-manager-close').addEventListener('click',()=>$('roles-manager-dialog').close());closeOnBackdropClick($('roles-manager-dialog'));

 /* Guided Add Profile walkthrough (profile+photo+theme -> role -> PIN -> create). */
 let wizard=null,wizardVersion=0,wizardThemePreviewed=false,wizardResolve=null,adminWarningOwner='editor';
 function wizardPhoto(value){
  const btn=$('wizard-photo'),img=$('wizard-photo-image'),hasPhoto=!!value;
  btn.classList.toggle('has-photo',hasPhoto);
  img.hidden=!hasPhoto;
  if(hasPhoto)img.src=GameShelfAvatars.url(value);else img.removeAttribute('src');
  btn.setAttribute('aria-label',hasPhoto?'Change profile photo':'Choose profile photo');
  btn.dataset.tooltip=hasPhoto?'Change profile photo':'Choose or upload a profile photo';
 }
 $('wizard-photo-image').addEventListener('error',()=>{const img=$('wizard-photo-image');if(!img.getAttribute('src'))return;wizardPhoto('');});
 function restoreWizardTheme(){if(!wizardThemePreviewed)return Promise.resolve();wizardThemePreviewed=false;return window.GameShelfTheme?.restore();}
 function syncInvalidFields(allIds,statusId,message='',targets=[]){
  const status=statusId?$(statusId):null;
  if(status)status.textContent=message;
  const active=new Set(targets.filter(Boolean));
  for(const id of allIds){
   const el=$(id);
   if(!el)continue;
   const describedBy=(el.getAttribute('aria-describedby')||'').split(/\s+/).filter(token=>token&&token!==statusId);
   if(message&&active.has(el)){
    el.setAttribute('aria-invalid','true');
    if(statusId){
     el.setAttribute('aria-errormessage',statusId);
     el.setAttribute('aria-describedby',[statusId,...describedBy].join(' '));
    }
   }else{
    el.removeAttribute('aria-invalid');
    el.removeAttribute('aria-errormessage');
    if(describedBy.length)el.setAttribute('aria-describedby',describedBy.join(' '));
    else el.removeAttribute('aria-describedby');
   }
  }
 }
 const wizardInvalidIds=['wizard-nickname','wizard-role-choices','wizard-new-pin','wizard-confirm-pin'];
 function setWizardError(message='',targets=[]){ syncInvalidFields(wizardInvalidIds,'wizard-status',message,targets); }
 function resetWizardActionState(){
  $('wizard-create').disabled=false;$('wizard-create').removeAttribute('aria-busy');$('wizard-back').disabled=false;
 }
 function wizardIsLinkingExisting(){return !!(wizard&&wizard.role==='administrator'&&wizard.guardianSlotMode?.startsWith('link:'));}
 function wizardChosenLinkSlot(){return wizard?.guardianSlotMode?.startsWith('link:')?wizard.guardianSlotMode.slice(5):'';}
 function wizardChosenNewSlot(){return wizard?.guardianSlotMode?.startsWith('new:')?wizard.guardianSlotMode.slice(4):availableNewGuardianSlot();}
 function syncWizardGuardianSlotOptions(){
  if(!wizard)return;
  const field=$('wizard-guardian-slot-field'),select=$('wizard-guardian-slot');
  if(wizard.role!=='administrator'||wizard.bootstrapFirstGuardian){field.hidden=true;return;}
  if(wizard.linkGuardianID){wizard.guardianSlotMode='link:'+wizard.linkGuardianID;field.hidden=true;return;}
  const options=[];
  const newSlot=wizard.preferredSlot&&!management.guardians?.some(g=>g.id===wizard.preferredSlot)?wizard.preferredSlot:availableNewGuardianSlot();
  if(newSlot)options.push({value:'new:'+newSlot,label:'Create a new Guardian PIN'});
  for(const g of unlinkedGuardians())options.push({value:'link:'+g.id,label:'Use existing standalone PIN: '+g.name});
  select.replaceChildren();
  for(const item of options){const opt=document.createElement('option');opt.value=item.value;opt.textContent=item.label;select.append(opt);}
  if(options.some(o=>o.value===wizard.guardianSlotMode))select.value=wizard.guardianSlotMode;
  else wizard.guardianSlotMode=options[0]?.value||'';
  select.value=wizard.guardianSlotMode;
  field.hidden=options.length<=1;
 }
 function renderWizardRoles(){
  if(!wizard)return;
  const container=$('wizard-role-choices');container.replaceChildren();
  const guardianLocked=!!(wizard.bootstrapFirstGuardian||wizard.guardianOnly||wizard.linkGuardianID);
  const guardianAvailable=guardianLocked||canAssignGuardian();
  const order=['child','adult'];
  const roles=Object.values(management.roles).sort((a,b)=>{
   if(a.id==='administrator')return 1;
   if(b.id==='administrator')return -1;
   const ai=order.indexOf(a.id),bi=order.indexOf(b.id);
   if(ai>=0||bi>=0)return (ai<0?9:ai)-(bi<0?9:bi);
   return a.name.localeCompare(b.name);
  });
  for(const role of roles){
   if(wizard.regularOnly&&role.id==='administrator')continue;
   const label=document.createElement('label');label.className='gs-profile-choice';
   const input=document.createElement('input');input.type='radio';input.name='wizard-role';input.value=role.id;
   input.checked=wizard.role===role.id;
   if(guardianLocked&&role.id!=='administrator')input.disabled=true;
   if(!guardianLocked&&role.id==='administrator'&&!guardianAvailable){
    input.disabled=true;
    label.dataset.tooltip='Both Guardian slots are already linked to profiles. Remove or demote a Guardian in Profile Manager to free a slot.';
   }else{
    label.dataset.tooltip=roleHelp(role.id);
   }
   const badge=roleBadge(role.id);
   delete badge.dataset.tooltip;
   label.append(input,badge);
   container.append(label);
  }
  syncWizardGuardianSlotOptions();
  updateWizardRoleNote();
 }
 function updateWizardRoleNote(){
  if(!wizard)return;
  const guardianLocked=!!(wizard.bootstrapFirstGuardian||wizard.guardianOnly||wizard.linkGuardianID);
  const note=$('wizard-role-note'),capNote=$('wizard-guardian-cap-note'),choices=$('wizard-role-choices');
  const guardianCapped=!wizard.regularOnly&&!guardianLocked&&!canAssignGuardian();
  if(capNote){
   capNote.hidden=!guardianCapped;
   capNote.textContent=guardianCapped?'Guardian is unavailable: both Guardian slots are already linked to profiles. Remove or demote a Guardian in Profile Manager to free a slot.':'';
  }
  let specialNote='';
  if(wizard.bootstrapFirstGuardian)specialNote='Family Profiles requires at least one Guardian profile to manage settings and approvals.';
  else if(wizard.linkGuardianID)specialNote='This profile will be linked to '+guardianDisplayName(wizard.linkGuardianID)+'’s existing Guardian PIN.';
  else if(wizard.guardianOnly)specialNote='This second Guardian profile gets its own independent 4-digit Guardian PIN and full administrative access.';
  else if(wizard.role==='administrator'&&wizardIsLinkingExisting())specialNote='Uses '+guardianDisplayName(wizardChosenLinkSlot())+'’s existing standalone Guardian PIN without replacing it.';
  if(note){
   note.hidden=!specialNote;
   note.textContent=specialNote;
  }
  if(choices){
   const describedBy=[specialNote?'wizard-role-note':'',guardianCapped?'wizard-guardian-cap-note':''].filter(Boolean).join(' ');
   if(describedBy)choices.setAttribute('aria-describedby',describedBy);
   else choices.removeAttribute('aria-describedby');
  }
 }
 function renderWizardPINStep(){
  if(!wizard)return;
  const summaryAvatar=$('wizard-summary-avatar');summaryAvatar.replaceChildren(avatarImage(wizard.avatar));
  $('wizard-summary-name').textContent=wizard.nickname.trim();
  const tags=$('wizard-summary-tags');tags.replaceChildren(roleBadge(wizard.role));
  const themeLabel=$('wizard-theme').selectedOptions[0]?.textContent||wizard.theme;
  const themeSpan=document.createElement('span');themeSpan.textContent=themeLabel;tags.append(themeSpan);
  const isGuardian=wizard.role==='administrator',linkingExisting=wizardIsLinkingExisting();
  $('wizard-step-pin-label').textContent=linkingExisting?'Confirm':'PIN';
  $('wizard-require-pin-option').hidden=isGuardian;
  $('wizard-require-pin').checked=isGuardian?true:wizard.pinRequired;
  const showFields=isGuardian?!linkingExisting:wizard.pinRequired;
  $('wizard-pin-fields').hidden=linkingExisting;
  $('wizard-pin-fields').inert=!showFields;
  $('wizard-new-pin').disabled=!showFields;$('wizard-confirm-pin').disabled=!showFields;
  $('wizard-new-pin-label').textContent=isGuardian?'Guardian PIN':'4-digit PIN';
  if(isGuardian&&linkingExisting){
   $('wizard-pin-intro').textContent='This profile will sign in with '+guardianDisplayName(wizardChosenLinkSlot())+'’s existing Guardian PIN. Its current PIN stays unchanged.';
  }else if(isGuardian){
   $('wizard-pin-intro').textContent='Choose a 4-digit Guardian PIN. It protects shared settings, Family Controls, and signs in to this profile.';
  }else{
   $('wizard-pin-intro').textContent='Without a PIN, anyone on this network can open this profile. You can change this later in Profile Manager.';
  }
  $('wizard-new-pin').value=showFields?wizard.pin:'';
  $('wizard-confirm-pin').value=showFields?wizard.confirmPIN:'';
 }
 function saveWizardStepDrafts(){
  if(!wizard)return;
  if(wizard.step===0){wizard.nickname=$('wizard-nickname').value;wizard.theme=$('wizard-theme').value;}
  if(wizard.step===2&&!$('wizard-pin-fields').inert){wizard.pin=$('wizard-new-pin').value;wizard.confirmPIN=$('wizard-confirm-pin').value;}
 }
 function syncWizardStepHeaders(){
  if(!wizard)return;
  for(const item of $('profile-wizard-steps').querySelectorAll('li[data-wizard-step]')){
   const index=Number(item.dataset.wizardStep),btn=item.querySelector('button[data-wizard-step-btn]');
   const label=btn?.querySelector('b')?.textContent||item.textContent.trim();
   if(index===wizard.step){
    item.setAttribute('aria-current','step');
    delete item.dataset.complete;
    if(btn){btn.disabled=true;btn.setAttribute('aria-current','step');delete btn.dataset.tooltip;}
   }else if(index<wizard.step){
    item.removeAttribute('aria-current');
    item.dataset.complete='true';
    if(btn){btn.disabled=!!wizard.submitting;btn.removeAttribute('aria-current');btn.dataset.tooltip='Return to '+label;}
   }else{
    item.removeAttribute('aria-current');
    delete item.dataset.complete;
    if(btn){btn.disabled=true;btn.removeAttribute('aria-current');delete btn.dataset.tooltip;}
   }
  }
 }
 let wizardMotion;
 function animateWizard(element,offset,reverse=false){
  wizardMotion?.cancel();
  if(disableEffects||matchMedia('(prefers-reduced-motion: reduce)').matches)return;
  wizardMotion=element.animate?.([
   {opacity:0,transform:offset,visibility:'visible'},
   {opacity:1,transform:'none',visibility:'visible'}
  ],{duration:motionDuration(180),easing:'ease-out',direction:reverse?'reverse':'normal'});
 }
 function renderWizardStep(focusStep=true,direction=1){
  if(!wizard)return;
  setWizardError('');
  $('wizard-step-pin-label').textContent=wizardIsLinkingExisting()?'Confirm':'PIN';
  syncWizardStepHeaders();
  for(let i=0;i<3;i++)$('wizard-step-'+i).hidden=i!==wizard.step;
  $('wizard-back').hidden=wizard.step===0;
  $('wizard-next').hidden=wizard.step===2;
  $('wizard-create').hidden=wizard.step!==2;
  if(wizard.step===0){$('wizard-nickname').value=wizard.nickname;$('wizard-theme').value=wizard.theme;wizardPhoto(wizard.avatar);}
  if(wizard.step===1){renderWizardRoles();}
  if(wizard.step===2){renderWizardPINStep();}
  if(focusStep){
   animateWizard($('wizard-step-'+wizard.step),'translateX('+(12*direction)+'px)');
   const target=wizard.step===0?$('wizard-nickname')
    :wizard.step===1?($('wizard-role-choices').querySelector('input:checked')||$('wizard-role-choices').querySelector('input:not(:disabled)'))
    :(!$('wizard-pin-fields').inert?$('wizard-new-pin'):!$('wizard-require-pin-option').hidden?$('wizard-require-pin'):$('wizard-create'));
   focusWhenDialogTop($('profile-wizard-dialog'),target);
  }
 }
 function goToWizardStep(targetStep){
  if(!wizard||wizard.submitting)return;
  if(!Number.isInteger(targetStep)||targetStep<0||targetStep>=wizard.step)return;
  saveWizardStepDrafts();
  wizard.step=targetStep;
  renderWizardStep(true,-1);
 }
 $('profile-wizard-steps').addEventListener('click',event=>{
  const btn=event.target.closest('button[data-wizard-step-btn]');
  if(!btn||btn.disabled)return;
  goToWizardStep(Number(btn.dataset.wizardStepBtn));
 });
 async function openProfileWizard(options={}){
  const version=++wizardVersion;
  if(wizardResolve){const prev=wizardResolve;wizardResolve=null;prev(false);}
  try{
   if(!options.bootstrapFirstGuardian||GameShelfAccess.configured()){await ownerAccess();}
   const loaded=await request('/api/profiles?manage=1');
   if(version!==wizardVersion)return false;
   management=loaded;
   const guardianLocked=!!(options.bootstrapFirstGuardian||options.guardianOnly||options.linkGuardianID);
   let defaultName='';
   if(options.linkGuardianID){
    const existingName=management.guardians?.find(g=>g.id===options.linkGuardianID)?.name||'';
    if(existingName&&!/^Guardian [12]$/.test(existingName))defaultName=existingName;
   }
   const inheritedTheme=typeof themePreference==='string'?themePreference:'classic';
   const slotMode=options.linkGuardianID?'link:'+options.linkGuardianID:options.preferredSlot?'new:'+options.preferredSlot:'';
   wizard={
    step:0,
    nickname:defaultName,
    avatar:guardianLocked?'builtin:ember-knight':'',
    clearAvatar:false,
    theme:inheritedTheme,
    role:guardianLocked?'administrator':'child',
    pinRequired:true,
    pin:'',
    confirmPIN:'',
    guardianSlotMode:slotMode,
    bootstrapFirstGuardian:!!options.bootstrapFirstGuardian,
    enableProfiles:!!options.enableProfiles,
    regularOnly:!!options.regularOnly,
    guardianOnly:!!options.guardianOnly,
    linkGuardianID:options.linkGuardianID||'',
    preferredSlot:options.preferredSlot||'',
    adminApproved:false,
    submitting:false
   };
   const title=options.bootstrapFirstGuardian?'Create Guardian Profile':options.linkGuardianID?'Complete Guardian Profile':options.guardianOnly?'Add Second Guardian':'Add Profile';
   $('profile-wizard-title').textContent=title;
   $('profile-wizard-close').setAttribute('aria-label','Close '+title);
   $('wizard-identity-intro').textContent=options.bootstrapFirstGuardian?'Family Profiles needs a Guardian to manage shared settings and approve protected actions. Create your first Guardian profile to get started.':options.linkGuardianID?'Name and personalize the Guardian profile for '+guardianDisplayName(options.linkGuardianID)+'.':'Choose a nickname, theme, and optional photo for this shelf.';
   $('wizard-theme').replaceChildren(...[...$('theme-select').options].map(option=>option.cloneNode(true)));
   $('wizard-theme').value=wizard.theme;
   wizardThemePreviewed=false;
   renderWizardStep(false);
   resetWizardActionState();
   openModal($('profile-wizard-dialog'));
   setTimeout(()=>{if(version===wizardVersion&&$('profile-wizard-dialog').open)$('wizard-nickname').focus({preventScroll:true});},typeof motionDuration==='function'?motionDuration(120):120);
   return new Promise(resolve=>{wizardResolve=resolve;});
  }catch(error){
   if(version===wizardVersion)notifyError(error);
   return false;
  }
 }
 function cancelProfileWizard(){
  wizardMotion?.cancel();
  resetWizardActionState();
  wizardVersion++;
  wizard=null;
  setWizardError('');
  $('wizard-new-pin').value='';$('wizard-confirm-pin').value='';
  restoreWizardTheme();
  const resolve=wizardResolve;wizardResolve=null;
  const dialog=$('profile-wizard-dialog');
  if(dialog.open)dialog.addEventListener('close',()=>resolve?.(false),{once:true});
  else resolve?.(false);
 }
 $('wizard-nickname').addEventListener('input',()=>{if(!wizard)return;wizard.nickname=$('wizard-nickname').value;setWizardError('');});
 async function openWizardPhotoPicker(){
  if(!wizard||wizard.submitting)return;
  const version=wizardVersion;
  const allowGuardian=wizard.role==='administrator'||!!(wizard.bootstrapFirstGuardian||wizard.guardianOnly||wizard.linkGuardianID);
  const chosen=await GameShelfAvatars.choose(wizard.avatar,{guardian:allowGuardian});
  if(chosen===null||!wizard||version!==wizardVersion||!$('profile-wizard-dialog').open)return;
  wizard.avatar=chosen;wizard.clearAvatar=chosen==='';wizardPhoto(chosen);setWizardError('');
 }
 $('wizard-photo').addEventListener('click',openWizardPhotoPicker);
 $('wizard-theme').addEventListener('change',()=>{
  if(!wizard)return;
  wizard.theme=$('wizard-theme').value;
  wizardThemePreviewed=true;
  window.GameShelfTheme?.preview(wizard.theme);
 });
 $('wizard-role-choices').addEventListener('change',event=>{
  if(!wizard||!event.target.matches('input[name="wizard-role"]'))return;
  wizard.role=event.target.value;
  wizard.adminApproved=false;
  if(wizard.role!=='administrator'&&wizard.avatar==='builtin:ember-knight'){wizard.avatar='';wizardPhoto('');}
  syncWizardGuardianSlotOptions();
  updateWizardRoleNote();
  $('wizard-step-pin-label').textContent=wizardIsLinkingExisting()?'Confirm':'PIN';
  setWizardError('');
 });
 $('wizard-guardian-slot').addEventListener('change',()=>{
  if(!wizard)return;
  wizard.guardianSlotMode=$('wizard-guardian-slot').value;
  updateWizardRoleNote();
  $('wizard-step-pin-label').textContent=wizardIsLinkingExisting()?'Confirm':'PIN';
 });
 $('wizard-require-pin').addEventListener('change',()=>{
  if(!wizard||wizard.role==='administrator')return;
  wizard.pinRequired=$('wizard-require-pin').checked;
  wizard.adminApproved=false;
  if(!wizard.pinRequired){wizard.pin='';wizard.confirmPIN='';}
  renderWizardPINStep();
  animateWizard($('wizard-pin-fields'),'translateY(-6px)',!wizard.pinRequired);
  setWizardError('');
 });
 $('wizard-new-pin').addEventListener('input',()=>{if(wizard){wizard.pin=$('wizard-new-pin').value;setWizardError('');}});
 $('wizard-confirm-pin').addEventListener('input',()=>{if(wizard){wizard.confirmPIN=$('wizard-confirm-pin').value;setWizardError('');}});
 function advanceWizardStep(){
  if(!wizard||wizard.submitting)return;
  if(wizard.step===0){
   wizard.nickname=$('wizard-nickname').value.trim();
   wizard.theme=$('wizard-theme').value;
   if(!wizard.nickname){setWizardError('Choose a nickname.',[$('wizard-nickname')]);showNotification('Choose a nickname.','error');$('wizard-nickname').focus();return;}
  }
  if(wizard.step===1){
   if(!wizard.role||!management?.roles?.[wizard.role]){setWizardError('Choose a role.',[$('wizard-role-choices')]);showNotification('Choose a role.','error');$('wizard-role-choices').querySelector('input:not(:disabled)')?.focus();return;}
   if(wizard.role==='administrator'&&!wizard.bootstrapFirstGuardian&&!wizard.linkGuardianID&&!canAssignGuardian()){setWizardError('Both Guardian slots are already linked to profiles.',[$('wizard-role-choices')]);showNotification('Both Guardian slots are already linked to profiles.','error');$('wizard-role-choices').querySelector('input:not(:disabled)')?.focus();return;}
   if(wizard.role!=='administrator'&&wizard.avatar==='builtin:ember-knight')wizard.avatar='';
  }
  if(wizard.step<2){wizard.step++;renderWizardStep(true);}
 }
 $('wizard-next').addEventListener('click',advanceWizardStep);
 $('wizard-back').addEventListener('click',()=>{
  if(!wizard||wizard.submitting||wizard.step<=0)return;
  goToWizardStep(wizard.step-1);
 });
 $('wizard-nickname').addEventListener('keydown',event=>{if(event.key==='Enter'){event.preventDefault();advanceWizardStep();}});
 for(const id of ['wizard-new-pin','wizard-confirm-pin'])$(id).addEventListener('keydown',event=>{if(event.key==='Enter'){event.preventDefault();submitProfileWizard();}});
 async function submitProfileWizard(skipAdminWarning=false){
  if(!wizard||wizard.submitting)return;
  const createBtn=$('wizard-create'),backBtn=$('wizard-back');
  if(createBtn.disabled)return;
  const isGuardian=wizard.role==='administrator',linkingExisting=wizardIsLinkingExisting();
  wizard.nickname=wizard.nickname.trim();
  if(!wizard.nickname){wizard.step=0;renderWizardStep(true);setWizardError('Choose a nickname.',[$('wizard-nickname')]);return;}
  if(!isGuardian&&wizard.pinRequired||isGuardian&&!linkingExisting){
   wizard.pin=$('wizard-new-pin').value;wizard.confirmPIN=$('wizard-confirm-pin').value;
   if(!/^\d{4}$/.test(wizard.pin)||wizard.pin!==wizard.confirmPIN){
    setWizardError('Enter the same 4-digit PIN twice.',[$('wizard-new-pin'),$('wizard-confirm-pin')]);
    showNotification('Enter the same 4-digit PIN twice.','error');
    focusWhenDialogTop($('profile-wizard-dialog'),$('wizard-new-pin'));
    return;
   }
  }
  if(!isGuardian&&!wizard.pinRequired&&roleGrantsAdmin(wizard.role)&&!skipAdminWarning&&!wizard.adminApproved){
   adminWarningOwner='wizard';
   openModal($('profile-admin-warning'));
   return;
  }
  const version=wizardVersion,snapshot={...wizard};
  wizard.submitting=true;
  syncWizardStepHeaders();
  createBtn.disabled=true;createBtn.setAttribute('aria-busy','true');backBtn.disabled=true;
  setWizardError('');
  try{
   let result;
   if(isGuardian&&!linkingExisting){
    const payload={
     operation:'createGuardianProfile',
     profile:{nickname:snapshot.nickname,avatar:snapshot.avatar,guardianID:wizardChosenNewSlot(),preferences:{theme:snapshot.theme}},
     pin:snapshot.pin,
     confirmPIN:snapshot.confirmPIN
    };
    if(snapshot.enableProfiles)payload.enabled=true;
    result=GameShelfAccess.configured()
     ?await post(payload)
     :await request('/api/profiles',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload)});
   }else if(isGuardian&&linkingExisting){
    result=await post({
     operation:'linkGuardian',
     profile:{nickname:snapshot.nickname,avatar:snapshot.avatar,usesGuardianPIN:true,guardianID:wizardChosenLinkSlot(),roles:['administrator'],allLibraries:true,allGames:true,preferences:{theme:snapshot.theme}},
     acknowledgeAdmin:true
    });
   }else{
    result=await post({
     operation:'profile',
     profile:{
      id:'',avatar:snapshot.avatar,pinRequired:snapshot.pinRequired,usesGuardianPIN:false,guardianID:'',
      hidden:false,forcePINChange:false,tourPending:false,nickname:snapshot.nickname,
      roles:[snapshot.role],unprotectedAdmin:!!snapshot.adminApproved&&!snapshot.pinRequired,
      allLibraries:true,libraries:[],allGames:true,games:[],preferences:{theme:snapshot.theme}
     },
     acknowledgeAdmin:!!snapshot.adminApproved,
     clearAvatar:!!snapshot.clearAvatar,
     pin:snapshot.pinRequired?snapshot.pin:'',
     confirmPIN:snapshot.pinRequired?snapshot.confirmPIN:''
    });
   }
   if(version!==wizardVersion||!$('profile-wizard-dialog').open){
    if(isGuardian&&!linkingExisting&&result?.lease)GameShelfAccess.applyLease(result).catch(()=>{});
    if(snapshot.enableProfiles){state.enabled=true;enabledDraft=true;refreshControls().catch(()=>{});}
    if($('profiles-dialog').open)reloadManagement().catch(()=>{});
    return;
   }
   if(isGuardian&&!linkingExisting){await GameShelfAccess.applyLease(result);await loadServerSettings();}
   if(version!==wizardVersion||!$('profile-wizard-dialog').open)return;
   await restoreWizardTheme();
   if(version!==wizardVersion||!$('profile-wizard-dialog').open)return;
   wizard=null;
   $('wizard-new-pin').value='';$('wizard-confirm-pin').value='';
   const resolve=wizardResolve;wizardResolve=null;
   const dialog=$('profile-wizard-dialog');
   const closed=new Promise(done=>dialog.addEventListener('close',done,{once:true}));
   dialog.close();
   await closed;
   if(snapshot.enableProfiles){
    state.enabled=true;enabledDraft=true;
    if(!document.body.classList.contains('gs-needs-setup'))clearIdentityState();
    await refreshControls().catch(notifyError);
    if($('profiles-dialog').open)await reloadManagement().catch(notifyError);
    showNotification('Guardian profile created and Family Profiles enabled.');
    resolve?.(true);
    return;
   }
   if($('profiles-dialog').open)await reloadManagement().catch(notifyError);
   if(management?.enabled&&!document.body.classList.contains('gs-needs-setup'))clearIdentityState();
   showNotification(isGuardian?'Guardian profile created. Active profile sessions must sign in again.':'Family profile created. Active profile sessions must sign in again.');
   resolve?.(true);
  }catch(error){
   if(version===wizardVersion&&$('profile-wizard-dialog').open){
    setWizardError(error.message||'Could not create profile.');
    notifyError(error);
   }
  }finally{
   if(version===wizardVersion){
    if(wizard){wizard.submitting=false;syncWizardStepHeaders();}
    resetWizardActionState();
   }
  }
 }
 $('wizard-create').addEventListener('click',()=>submitProfileWizard());
 for(const id of ['profile-wizard-close','wizard-cancel'])$(id).addEventListener('click',()=>{cancelProfileWizard();$('profile-wizard-dialog').close();});
 $('profile-wizard-dialog').addEventListener('cancel',cancelProfileWizard);
 $('profile-wizard-dialog').addEventListener('close',()=>{if($('profile-wizard-dialog').open)return;if(wizard||wizardThemePreviewed)cancelProfileWizard();});

 /* Complete an existing standalone Guardian PIN without forcing a replacement PIN. */
 let linkingGuardianID='';
 async function openCompleteGuardian(guardianID){
  await reloadManagement();
  linkingGuardianID=guardianID;
  const select=$('guardian-link-profile');select.replaceChildren();
  const fresh=document.createElement('option');fresh.value='';fresh.textContent='Create a new Guardian profile';select.append(fresh);
  for(const p of management.profiles.filter(p=>!p.usesGuardianPIN)){const option=document.createElement('option');option.value=p.id;option.textContent=p.nickname;select.append(option);}
  $('guardian-link-intro').textContent='Create a new Guardian profile or link an existing profile to '+guardianDisplayName(guardianID)+'. Its current PIN stays unchanged.';
  openModal($('guardian-link-dialog'));
 }
 for(const id of ['guardian-link-close','guardian-link-cancel'])$(id).addEventListener('click',()=>$('guardian-link-dialog').close());closeOnBackdropClick($('guardian-link-dialog'));
 $('guardian-link-confirm').addEventListener('click',async()=>{
  const save=$('guardian-link-confirm');if(save.disabled)return;save.disabled=true;
  try{
   const id=linkingGuardianID,profile=management.profiles.find(p=>p.id===$('guardian-link-profile').value);
   if(!profile){$('guardian-link-dialog').close();await openProfileWizard({linkGuardianID:id});return;}
   await post({operation:'linkGuardian',profile:allowlistedProfilePayload(profile,{usesGuardianPIN:true,guardianID:id}),acknowledgeAdmin:true});
   $('guardian-link-dialog').close();await reloadManagement();showNotification('Guardian profile linked. Sign in again to use the new access.');
  }catch(error){notifyError(error);}finally{save.disabled=false;}
 });

 /* Promote an existing ordinary profile to Guardian from Edit Profile. */
 const promoteInvalidIds=['guardian-promote-pin','guardian-promote-confirm'];
 function setPromoteError(message='',targets=[]){ syncInvalidFields(promoteInvalidIds,'guardian-promote-status',message,targets); }
 function syncPromoteDialog(){
  const mode=$('guardian-promote-slot').value||'';
  const isNew=mode.startsWith('new:');
  $('guardian-promote-pin-fields').hidden=!isNew;
  $('guardian-promote-pin').disabled=!isNew;$('guardian-promote-confirm').disabled=!isNew;
  setPromoteError('');
  if(isNew){
   $('guardian-promote-intro').textContent='Promote '+(editing?.nickname||'this profile')+' to GameShelf Guardian. Choose a 4-digit Guardian PIN; its personal PIN will be replaced and it will receive full administrative access.';
  }else{
   const slot=mode.slice(5);
   $('guardian-promote-intro').textContent='Promote '+(editing?.nickname||'this profile')+' to GameShelf Guardian using '+guardianDisplayName(slot)+'’s existing PIN. Its personal PIN will be replaced and it will receive full administrative access.';
  }
 }
 function openPromoteGuardian(){
  if(!editing?.id||editing.usesGuardianPIN||!canAssignGuardian())return;
  const select=$('guardian-promote-slot');select.replaceChildren();
  const newSlot=availableNewGuardianSlot();
  if(newSlot){const opt=document.createElement('option');opt.value='new:'+newSlot;opt.textContent='Create a new Guardian PIN';select.append(opt);}
  for(const g of unlinkedGuardians()){const opt=document.createElement('option');opt.value='link:'+g.id;opt.textContent='Use existing standalone PIN: '+g.name;select.append(opt);}
  $('guardian-promote-slot-field').hidden=select.options.length<=1;
  $('guardian-promote-pin').value='';$('guardian-promote-confirm').value='';
  syncPromoteDialog();
  openModal($('guardian-promote-dialog'));
 }
 $('guardian-promote-slot').addEventListener('change',syncPromoteDialog);
 for(const id of ['guardian-promote-close','guardian-promote-cancel'])$(id).addEventListener('click',()=>$('guardian-promote-dialog').close());
 for(const id of promoteInvalidIds)$(id).addEventListener('input',()=>setPromoteError(''));
 $('guardian-promote-dialog').addEventListener('close',()=>{if($('guardian-promote-dialog').open)return;$('guardian-promote-pin').value='';$('guardian-promote-confirm').value='';setPromoteError('');});
 closeOnBackdropClick($('guardian-promote-dialog'));
 $('guardian-promote-confirm-btn').addEventListener('click',async()=>{
  const btn=$('guardian-promote-confirm-btn');if(btn.disabled||!editing?.id)return;
  const mode=$('guardian-promote-slot').value||'';
  const isNew=mode.startsWith('new:');
  const slot=mode.slice(isNew?4:5);
  const pin=$('guardian-promote-pin').value,confirmPIN=$('guardian-promote-confirm').value;
  if(isNew&&(!/^\d{4}$/.test(pin)||pin!==confirmPIN)){
   setPromoteError('Enter the same 4-digit PIN twice.',[$('guardian-promote-pin'),$('guardian-promote-confirm')]);
   showNotification('Enter the same 4-digit PIN twice.','error');
   $('guardian-promote-pin').focus();
   return;
  }
  btn.disabled=true;btn.setAttribute('aria-busy','true');
  const version=editVersion;
  try{
   const nickname=$('profile-nickname').value.trim()||editing.nickname;
   const theme=$('profile-theme').value;
   if(isNew){
    const result=await post({operation:'promoteGuardianProfile',profile:{id:editing.id,nickname,avatar:editing.avatar,guardianID:slot,preferences:{theme}},clearAvatar:!!editing.clearAvatar,pin,confirmPIN});
    await GameShelfAccess.applyLease(result);
   }else{
    await post({
     operation:'linkGuardian',
     profile:allowlistedProfilePayload({
      id:editing.id,
      nickname,
      avatar:editing.avatar||'',
      usesGuardianPIN:true,
      guardianID:slot,
      hidden:$('profile-hidden').checked,
      tourPending:$('profile-tour-next').checked,
      roles:['administrator'],
      allLibraries:true,
      libraries:[],
      allGames:true,
      games:[],
      preferences:{theme}
     }),
     clearAvatar:!!editing.clearAvatar,
     acknowledgeAdmin:true
    });
   }
   if(version!==editVersion||!$('profile-editor-dialog').open){
    if($('profiles-dialog').open)reloadManagement().catch(()=>{});
    if(management?.enabled&&!document.body.classList.contains('gs-needs-setup'))clearIdentityState();
    return;
   }
   await restoreProfileTheme();
   if($('profiles-dialog').open)await reloadManagement();
   if(management?.enabled&&!document.body.classList.contains('gs-needs-setup'))clearIdentityState();
   if(version!==editVersion||!$('profile-editor-dialog').open)return;
   $('guardian-promote-dialog').close();
   $('profile-editor-dialog').close();
   showNotification('Profile promoted to Guardian. Sign in again to use the new access.');
  }catch(error){
   if(version===editVersion&&$('guardian-promote-dialog').open){
    $('guardian-promote-status').textContent=error.message||'Could not promote profile.';
    notifyError(error);
   }
  }finally{
   btn.disabled=false;btn.removeAttribute('aria-busy');
  }
 });
 $('profile-promote-guardian').addEventListener('click',openPromoteGuardian);
 $('profile-change-guardian-pin').addEventListener('click',()=>{if(editing?.usesGuardianPIN)openGuardianPINSettings(editing.guardianID||'guardian-1').catch(notifyError);});
 $('profile-remove-guardian').addEventListener('click',()=>{if(editing?.usesGuardianPIN)openGuardianRemoval(true,editing.guardianID||'guardian-1');});
 function profileLibraryAllows(library){
  return $('profile-all-libraries').checked||editing.selectedLibraries.has(library);
 }
 function renderGameChoices(){
  const area=$('profile-game-choices'),filter=$('profile-game-search').value.trim().toLocaleLowerCase();area.replaceChildren();
  const games=catalog.filter(game=>(!filter||game.name.toLocaleLowerCase().includes(filter))&&profileLibraryAllows(game.library));
  for(const game of games){const all=$('profile-all-games').checked,row=choice(game.name,game.id,all||editing.selectedGames.has(game.id)),input=row.querySelector('input');input.disabled=all;input.addEventListener('change',()=>{if(input.checked)editing.selectedGames.add(game.id);else editing.selectedGames.delete(game.id);});area.append(row);}if(!games.length){const p=document.createElement('p');p.textContent='No games match these libraries and search.';area.append(p);}
 }
 function syncAssignments(event){
  const all=$('profile-all-libraries').checked;if(event?.target===$('profile-all-libraries')&&!all&&editing.allLibraries)editing.selectedLibraries=new Set(management.libraries.map(l=>l.id));editing.allLibraries=all;
  for(const input of $('profile-library-choices').querySelectorAll('input')){input.checked=all||editing.selectedLibraries.has(input.value);input.disabled=all;}
  $('profile-library-choices').hidden=false;$('profile-game-choices').hidden=false;$('profile-game-search').hidden=false;renderGameChoices();
 }
 let editVersion=0;
 async function editProfile(profile,associated=false,guardianID=null){
  const version=++editVersion;
  await ownerAccess();
  const [loadedManagement,loadedCatalog]=await Promise.all([request('/api/profiles?manage=1'),request('/api/profiles/catalog')]);
  if(version!==editVersion)return;
  management=loadedManagement;catalog=loadedCatalog;editing={...(profile||{}),guardianWorkflow:associated,avatar:profile?.avatar||'',hasSavedPIN:profile?.hasSavedPIN??!!(profile?.id&&profile?.pinRequired!==false),pinPreference:profile?profile.pinRequired!==false:true,selectedGames:new Set(profile?.games||[]),selectedLibraries:new Set(profile?.libraries||[]),allLibraries:profile?.allLibraries??true};
  if(associated&&!editing.avatar)editing.avatar='builtin:ember-knight';editorPhoto(editing.avatar);
  $('profile-editor-title').textContent=profile?'Edit Profile':associated?'Associate Guardian Profile':'Add Profile';$('profile-nickname').value=profile?.nickname||'';$('profile-tour-next').checked=profile?.tourPending||false;
  $('profile-hidden').checked=profile?.hidden||false;$('profile-force-pin').checked=profile?.forcePINChange||false;$('profile-guardian-select').replaceChildren();for(const guardian of management.guardians||[]){const option=document.createElement('option');option.value=guardian.id;option.textContent=guardian.name;option.disabled=management.profiles.some(p=>p.id!==profile?.id&&p.usesGuardianPIN&&(p.guardianID||'guardian-1')===guardian.id);$('profile-guardian-select').append(option);}$('profile-guardian-select').value=guardianID||profile?.guardianID||[...$('profile-guardian-select').options].find(o=>!o.disabled)?.value||'';if(associated&&!$('profile-guardian-select').value){showNotification('Choose an available Guardian PIN before linking a profile.','error');return;}$('profile-guardian-pin').checked=associated||profile?.usesGuardianPIN||false;$('profile-guardian-pin').disabled=true;$('profile-guardian-pin-option').hidden=!associated;$('profile-new-pin').value='';$('profile-confirm-pin').value='';$('profile-new-pin').placeholder=profile&&!profile.usesGuardianPIN&&profile.pinRequired!==false?'Keep current PIN':'';
  const choices=$('profile-role-choices');
  choices.replaceChildren();
  const currentRole=associated?'administrator':profile?profile.roles?.[0]:'child';
  for(const role of Object.values(management.roles)){
   if(role.id==='administrator'&&!associated&&!profile?.usesGuardianPIN)continue;
   const row=choice('',role.id,currentRole===role.id),input=row.querySelector('input');
   input.type='radio';
   input.name='profile-role';
   row.append(roleBadge(role.id));
   choices.append(row);
  }
  $('profile-theme').replaceChildren(...[...$('theme-select').options].map(option=>option.cloneNode(true)));$('profile-theme').value=profile?.preferences?.theme||(typeof themePreference==='string'?themePreference:'classic');
  $('profile-all-libraries').checked=profile?.allLibraries??true;$('profile-all-games').checked=profile?.allGames??true;$('profile-library-choices').replaceChildren();
  for(const library of management.libraries){const row=choice(library.name||library.location,library.id,editing.selectedLibraries.has(library.id)),input=row.querySelector('input');row.dataset.tooltip=library.location;input.addEventListener('change',()=>{if(input.checked)editing.selectedLibraries.add(input.value);else editing.selectedLibraries.delete(input.value);renderGameChoices();});$('profile-library-choices').append(row);}
  $('profile-game-search').value='';syncProfilePIN();syncAssignments();themePreviewed=false;openModal($('profile-editor-dialog'));
 }
 function selectedRole(){return $('profile-role-choices').querySelector('input:checked')?.value;}
 function roleGrantsAdmin(id){
  return (management.pinProtectedActions||['settings','admin','covers']).some(action=>
   action!=='wipe'&&['allow','pin'].includes(management.roles[id]?.rules?.[action]?.mode||'allow'));
 }
 function syncProfilePIN(){
  const linked=$('profile-guardian-pin').checked,checkbox=$('profile-require-pin');
  for(const input of $('profile-role-choices').querySelectorAll('input')){if(linked)input.checked=input.value==='administrator';input.disabled=linked;const badge=input.closest('label').querySelector('[data-role]');if(linked)badge.dataset.guardianTooltip='This profile is associated with a GameShelf Guardian PIN and is required to keep all administrative access rights.';else delete badge.dataset.guardianTooltip;}
  $('profile-role-section').hidden=linked;delete $('profile-role-section').dataset.tooltip;
  $('profile-require-pin-option').hidden=linked;$('profile-force-pin').closest('label').hidden=linked;
  $('profile-guardian-manage').hidden=!linked||!editing.id;
  if(linked&&editing.id){
   const slotLabel=editing.guardianID==='guardian-2'?'Guardian 2':'Guardian 1';
   $('profile-guardian-slot-note').textContent='Bound to '+slotLabel+'. Keeps full administrative access and signs in with its Guardian PIN.';
  }
  $('profile-promote-guardian').hidden=linked||!editing.id||!canAssignGuardian();
  checkbox.checked=linked||editing.pinPreference;checkbox.disabled=linked;
  $('profile-guardian-select-field').hidden=true;$('profile-remove-pin').hidden=linked||!editing.hasSavedPIN;$('profile-remove-pin').textContent=linked?'Remove Guardian':'Remove PIN';$('profile-reset-pin').hidden=linked||!editing.hasSavedPIN;$('profile-remove-pin').disabled=false;
  $('profile-force-pin').disabled=!checkbox.checked;if(!checkbox.checked)$('profile-force-pin').checked=false;
  $('profile-require-pin-option').querySelector('span').dataset.tooltip='Ask for a 4-digit PIN when opening this profile.';
  const expanded=checkbox.checked&&!linked,area=$('profile-pin-fields');area.classList.toggle('is-expanded',expanded);area.inert=!expanded;area.setAttribute('aria-hidden',String(!expanded));
  if(!expanded){$('profile-new-pin').value='';$('profile-confirm-pin').value='';clearEditPINInvalid();}
  if(linked){$('profile-all-libraries').checked=true;$('profile-all-games').checked=true;syncAssignments();}
  const accessNote=$('profile-guardian-access-note');if(accessNote)accessNote.hidden=!linked;
  for(const id of ['profile-all-libraries','profile-all-games']){$(id).disabled=linked;if(linked&&accessNote)$(id).setAttribute('aria-describedby','profile-guardian-access-note');else $(id).removeAttribute('aria-describedby');}
 }
 function changeSelection(){
  editing.adminApproved=false;syncProfilePIN();renderGameChoices();
 }
 $('profile-role-choices').addEventListener('change',changeSelection);
 $('profile-guardian-pin').addEventListener('change',()=>{if(editing.usesGuardianPIN&&!$('profile-guardian-pin').checked){$('profile-guardian-pin').checked=true;openGuardianRemoval(false,editing.guardianID);}else syncProfilePIN();});
 $('profile-require-pin').addEventListener('change',()=>{editing.pinPreference=$('profile-require-pin').checked;editing.adminApproved=false;syncProfilePIN();renderGameChoices();});
 for(const id of ['profile-all-libraries','profile-all-games'])$(id).addEventListener('change',syncAssignments);$('profile-game-search').addEventListener('input',renderGameChoices);
 $('profile-photo').addEventListener('click',async()=>{if(!editing||$('profile-editor-save').disabled)return;const version=editVersion;const chosen=await GameShelfAvatars.choose(editing.avatar,{guardian:selectedRole()==='administrator'});if(chosen===null||!editing||version!==editVersion||!$('profile-editor-dialog').open)return;editing.avatar=chosen;editing.clearAvatar=chosen==='';editorPhoto(chosen);showNotification(chosen?'Profile photo selected. Save the profile to apply.':'Profile photo cleared. Save the profile to apply.');});
 function restoreProfileTheme(){if(!themePreviewed)return Promise.resolve();themePreviewed=false;return window.GameShelfTheme?.restore();}
 $('profile-theme').addEventListener('change',()=>{themePreviewed=true;window.GameShelfTheme?.preview($('profile-theme').value);});
 const editPINIds=['profile-new-pin','profile-confirm-pin'];
 const editInvalidIds=['profile-nickname',...editPINIds];
 function clearEditPINInvalid(){for(const id of editPINIds)$(id).removeAttribute('aria-invalid');}
 $('profile-nickname').addEventListener('input',()=>$('profile-nickname').removeAttribute('aria-invalid'));
 for(const id of editPINIds)$(id).addEventListener('input',clearEditPINInvalid);
 async function saveEditedProfile(skipWarning=false){
  const save=$('profile-editor-save');if(save.disabled||!editing)return;
  for(const id of editInvalidIds)$(id).removeAttribute('aria-invalid');
  const nickname=$('profile-nickname').value.trim(),role=selectedRole();
  if(!nickname&&!role){$('profile-nickname').setAttribute('aria-invalid','true');showNotification('Choose a nickname and at least one role.','error');$('profile-nickname').focus();return;}
  if(!nickname){$('profile-nickname').setAttribute('aria-invalid','true');showNotification('Choose a nickname.','error');$('profile-nickname').focus();return;}
  if(!role){showNotification('Choose at least one role.','error');$('profile-role-choices').querySelector('input:not(:disabled)')?.focus();return;}
  if(skipWarning)editing.libraryApproved=true;if(!editing.libraryApproved&&!$('profile-all-libraries').checked&&!editing.selectedLibraries.size){openModal($('profile-no-library-dialog'));return;}
  const linked=$('profile-guardian-pin').checked,needsPIN=$('profile-require-pin').checked,pin=$('profile-new-pin').value;
  if(needsPIN&&!linked&&(!editing.hasSavedPIN||editing.resetPIN||pin)&&(!/^\d{4}$/.test(pin)||pin!==$('profile-confirm-pin').value)){$('profile-new-pin').setAttribute('aria-invalid','true');$('profile-confirm-pin').setAttribute('aria-invalid','true');showNotification('Enter the same 4-digit PIN twice.','error');$('profile-new-pin').focus();return;}
  if(roleGrantsAdmin(role)&&!needsPIN&&!editing.adminApproved){adminWarningOwner='editor';openModal($('profile-admin-warning'));return;}
  const version=editVersion;
  save.disabled=true;save.setAttribute('aria-busy','true');
  try{
   const profile={id:editing.id||'',avatar:editing.avatar,pinRequired:$('profile-require-pin').checked,usesGuardianPIN:$('profile-guardian-pin').checked,guardianID:$('profile-guardian-select').value,hidden:$('profile-hidden').checked,forcePINChange:$('profile-force-pin').checked,tourPending:$('profile-tour-next').checked,nickname:$('profile-nickname').value.trim(),roles:[role],unprotectedAdmin:!!editing.adminApproved&&!$('profile-require-pin').checked,allLibraries:$('profile-all-libraries').checked,libraries:[...editing.selectedLibraries],allGames:$('profile-all-games').checked,games:[...editing.selectedGames],preferences:{theme:$('profile-theme').value}};
   await post({operation:editing.guardianWorkflow?'linkGuardian':'profile',profile,acknowledgeAdmin:!!editing.adminApproved,clearAvatar:!!editing.clearAvatar,pin:$('profile-new-pin').value,confirmPIN:$('profile-confirm-pin').value});
   if(version!==editVersion||!$('profile-editor-dialog').open){
    if($('profiles-dialog').open)reloadManagement().catch(()=>{});
    if(management?.enabled)clearIdentityState();
    return;
   }
   await restoreProfileTheme();await reloadManagement();if(management.enabled)clearIdentityState();
   if(version!==editVersion||!$('profile-editor-dialog').open)return;
   $('profile-editor-dialog').close();showNotification('Family profile saved. Active profile sessions must sign in again.');
  }catch(error){if(version===editVersion&&$('profile-editor-dialog').open)notifyError(error);}finally{save.disabled=false;save.removeAttribute('aria-busy');}
 }
 $('profile-editor-save').addEventListener('click',()=>saveEditedProfile());
 $('profile-no-library-save').addEventListener('click',()=>{$('profile-no-library-dialog').close();saveEditedProfile(true);});for(const id of ['profile-no-library-close','profile-no-library-back'])$(id).addEventListener('click',()=>$('profile-no-library-dialog').close());closeOnBackdropClick($('profile-no-library-dialog'));
 for(const id of ['profile-editor-close','profile-editor-cancel'])$(id).addEventListener('click',()=>$('profile-editor-dialog').close());$('profile-editor-dialog').addEventListener('close',()=>{if($('profile-editor-dialog').open)return;editVersion++;editing=null;for(const id of editInvalidIds)$(id).removeAttribute('aria-invalid');$('profile-new-pin').value='';$('profile-confirm-pin').value='';restoreProfileTheme();});
  function renderRoleRules(rules = {}, target = 'role-rules') {
    GameShelfAccess.renderRules(target, {
      actions: management.actions,
      groups: management.groups,
      levels: management.levels,
      rules,
      variant: 'role'
    });
  }
  let roleEditVersion=0,roleRulesDirty=false,roleTemplatePrev='child',pendingRoleTemplate='';
  function editRole(role){
    roleEditVersion++;
    editingRole=role||null;
    roleRulesDirty=false;
    pendingRoleTemplate='';
    $('role-editor-title').textContent=role?'Edit Role':'Add Role';
    $('role-name').value=role?.name||'';
    const defaultTemplate=management.roles?.child?'child':(Object.keys(management.roles||{}).find(id=>id!=='administrator')||'child');
    colorInput('role',role,roleColor(role?.id||defaultTemplate));
    $('role-template').replaceChildren();
    const templateOrder=['child','adult','administrator'];
    const orderedRoles=Object.values(management.roles).sort((a,b)=>{
     const ai=templateOrder.indexOf(a.id),bi=templateOrder.indexOf(b.id);
     if(ai>=0||bi>=0)return (ai<0?9:ai)-(bi<0?9:bi);
     return a.name.localeCompare(b.name);
    });
    for(const item of orderedRoles){const option=document.createElement('option');option.value=item.id;option.textContent=roleName(item.id);applyRoleOption(option,item.id);$('role-template').append(option);}
    const initialTemplate=role?(role.template||role.id||defaultTemplate):defaultTemplate;
    $('role-template').value=[...$('role-template').options].some(o=>o.value===initialTemplate)?initialTemplate:($('role-template').options[0]?.value||'');
    roleTemplatePrev=$('role-template').value;
    syncTemplateColor();
    renderRoleRules(role?role.rules:management.roles?.[roleTemplatePrev]?.rules);
    syncRoleLock();syncRoleReset();openModal($('role-editor-dialog'));
  }
  function showReset(id,visible){const node=$(id);node.hidden=false;node.classList.toggle('is-visible',visible);node.inert=!visible;node.setAttribute('aria-hidden',String(!visible));}
  function syncRoleLock(){
    const locked=editingRole?.id==='administrator';
    $('role-settings').hidden=locked;
    $('role-template').closest('label').hidden=!!editingRole;
    const note=$('role-guardian-note');
    if(note)note.hidden=!locked;
    if(locked&&note)$('role-name').setAttribute('aria-describedby','role-guardian-note');
    else $('role-name').removeAttribute('aria-describedby');
    $('role-name').dataset.tooltip=locked?'Guardian permissions are fixed. You can change its display name.':'';
  }
  function syncRoleReset(){const defaults=management.roleDefaults?.[editingRole?.id];const changed=defaults&&($('role-name').value!==defaults.name||chosenColor('role',editingRole)!==(defaults.color||'')||[...$('role-rules').querySelectorAll('[data-action]')].some(row=>{const rule=defaults.rules[row.dataset.action]||{};return row.querySelector('.gs-role-mode').value!==(rule.mode||'allow')||row.querySelector('.gs-role-visible').checked===!!rule.hidden||(row.querySelector('.gs-role-level')?.value||'')!==(rule.level||management.levels?.[row.dataset.action]||'');}));showReset('role-reset',!!changed);}
  $('role-color').addEventListener('input',()=>{syncRoleReset();});$('role-name').addEventListener('input',()=>{$('role-name').removeAttribute('aria-invalid');syncRoleReset();});$('role-rules').addEventListener('change',()=>{roleRulesDirty=true;syncRoleReset();});
  function syncTemplateColor(){const select=$('role-template'),selected=select.selectedOptions[0];if(selected?.dataset.role)applyRoleAppearance(select,selected.dataset.roleId||selected.value,selected.dataset.role);else applyRoleAppearance(select,'','');}
  function applyRoleTemplate(templateID){
    roleTemplatePrev=templateID;
    pendingRoleTemplate='';
    roleRulesDirty=false;
    $('role-template').value=templateID;
    syncTemplateColor();
    renderRoleRules(management.roles[templateID]?.rules);
    syncRoleReset();
  }
  function cancelRoleTemplateChange(){
    pendingRoleTemplate='';
    $('role-template').value=roleTemplatePrev;
    syncTemplateColor();
  }
  $('role-add').addEventListener('click',()=>editRole());
  $('role-template').addEventListener('change',()=>{
    const next=$('role-template').value;
    if(roleRulesDirty&&next!==roleTemplatePrev){
      pendingRoleTemplate=next;
      $('role-template-confirm-text').textContent='Copying '+roleName(next)+' will replace your unsaved permission changes.';
      openModal($('role-template-confirm-dialog'));
      $('role-template-confirm-dialog')._returnFocus=$('role-template');
      return;
    }
    applyRoleTemplate(next);
  });
  $('role-template-confirm-apply').addEventListener('click',()=>{const next=pendingRoleTemplate;$('role-template-confirm-dialog').close();if(next)applyRoleTemplate(next);});
  for(const id of ['role-template-confirm-close','role-template-confirm-cancel'])$(id).addEventListener('click',()=>{cancelRoleTemplateChange();$('role-template-confirm-dialog').close();});
  $('role-template-confirm-dialog').addEventListener('cancel',cancelRoleTemplateChange);
  $('role-template-confirm-dialog').addEventListener('close',()=>{if(!$('role-template-confirm-dialog').open&&pendingRoleTemplate)cancelRoleTemplateChange();});
  closeOnBackdropClick($('role-template-confirm-dialog'),()=>{cancelRoleTemplateChange();$('role-template-confirm-dialog').close();});
  $('role-editor-save').addEventListener('click', async () => {
    const save = $('role-editor-save');
    if (save.disabled) return;
    const name = $('role-name').value.trim();
    if (!name) {
      $('role-name').setAttribute('aria-invalid', 'true');
      showNotification('Choose a role name.', 'error');
      $('role-name').focus();
      return;
    }
    $('role-name').removeAttribute('aria-invalid');
    const version = roleEditVersion;
    save.disabled = true;
    save.setAttribute('aria-busy', 'true');
    try {
      const rules = GameShelfAccess.readRules('role-rules', editingRole?.rules);
      await post({
        operation: 'role',
        role: {
          id: editingRole?.id || '',
          name,
          color: chosenColor('role', editingRole),
          template: editingRole ? (editingRole.template || '') : $('role-template').value,
          rules
        }
      });
      if (version !== roleEditVersion || !$('role-editor-dialog').open) {
        if ($('profiles-dialog').open) reloadManagement().catch(() => {});
        if (management?.enabled && !document.body.classList.contains('gs-needs-setup')) clearIdentityState();
        return;
      }
      await reloadManagement();
      if (management.enabled && !document.body.classList.contains('gs-needs-setup')) clearIdentityState();
      if (version !== roleEditVersion || !$('role-editor-dialog').open) return;
      $('role-editor-dialog').close();
      showNotification('Role saved. Active profile sessions must sign in again.');
    } catch (error) {
      if (version === roleEditVersion && $('role-editor-dialog').open) notifyError(error);
    } finally {
      save.disabled = false;
      save.removeAttribute('aria-busy');
    }
  });
  $('role-reset').addEventListener('click',()=>confirmRemove('Reset '+editingRole.name+' to its original defaults?',{operation:'resetRole',role:{id:editingRole.id}}));
  for(const id of ['role-editor-close','role-editor-cancel'])$(id).addEventListener('click',()=>$('role-editor-dialog').close());
  $('role-editor-dialog').addEventListener('close',()=>{if($('role-editor-dialog').open)return;$('role-name').removeAttribute('aria-invalid');roleEditVersion++;roleRulesDirty=false;pendingRoleTemplate='';});
  let guardianRemoval=null;
  function updateGuardianAcknowledgement(){
   const select=$('guardian-replacement-role'),option=select.selectedOptions[0],text=$('guardian-unlink-ack-text');
   const hasProfile=!!guardianRemoval?.profile;
   $('guardian-replacement-role-field').hidden=!hasProfile;
   if(guardianRemoval?.credential){
    if(!hasProfile){
     $('guardian-unlink-description').textContent='Remove this standalone Guardian PIN.'+(guardianRemoval.last?' This is the last Guardian PIN. Removing it turns off Family Profiles, so anyone will be able to export, restore, and wipe GameShelf.':'');
     text.textContent='I understand that the standalone Guardian PIN '+(management.guardians.find(g=>g.id===guardianRemoval.id)?.name||guardianRemoval.id)+' will be removed.';
     applyRoleAppearance(select,'','');
     return;
    }
    $('guardian-unlink-description').textContent=(select.value==='delete'?'Remove the selected Guardian PIN and delete its linked Guardian profile.':'Remove this Guardian PIN and move its linked profile to the selected role. Set a personal PIN afterward to protect its sign-in.')+(guardianRemoval.last?' This is the last Guardian PIN. Removing it turns off Family Profiles, so anyone will be able to export, restore, and wipe GameShelf.':'');
   }
   if(select.value==='delete'){text.textContent='I understand that the GameShelf Guardian profile '+(guardianRemoval?.profile?.nickname||management.guardians.find(g=>g.id===guardianRemoval.id)?.name||'selected Guardian')+' will be deleted.';applyRoleAppearance(select,'','');return;}
   text.replaceChildren(document.createTextNode("I understand that this profile's Guardian PIN will be removed and the role re-assigned to "));const name=document.createElement('span');name.className='gs-assignment-name';const roleId=option?.dataset.roleId||select.value,tone=option?.dataset.role||roleTone(roleId)||roleId;applyRoleAppearance(name,roleId,tone);name.textContent=option?.dataset.assignmentName||option?.textContent||'';text.append(name,document.createTextNode('.'));if(tone)applyRoleAppearance(select,roleId,tone);else applyRoleAppearance(select,'','');
  }
  $('guardian-replacement-role').addEventListener('change',updateGuardianAcknowledgement);
  async function openGuardianRemoval(credential,id){try{await ownerAccess();if(!management)management=await request('/api/profiles?manage=1');guardianRemoval={credential,id:id||'guardian-1',last:credential&&(management.guardians||[]).length===1,profile:management.profiles.find(p=>p.usesGuardianPIN&&(p.guardianID||'guardian-1')===(id||'guardian-1'))};$('guardian-create-replacement').hidden=!guardianRemoval.last;const select=$('guardian-replacement-role');select.replaceChildren();for(const item of Object.values(management.roles)){if(item.id==='administrator')continue;const option=document.createElement('option');option.value=item.id;option.textContent=item.name;applyRoleOption(option,item.id);select.append(option);}if(credential){const option=document.createElement('option');option.value='delete';option.textContent='None (Delete Guardian Profile)';select.prepend(option);}select.value='adult';$('guardian-unlink-title').textContent=credential?(guardianRemoval.profile?'Remove Guardian?':'Remove Standalone Guardian PIN?'):'Remove Guardian Link?';$('guardian-unlink-description').textContent=credential?'Remove this Guardian PIN and move its linked profile to the replacement role. Set a personal PIN afterward to protect its sign-in.':'Move this profile to the replacement role and remove its Guardian PIN link. The Guardian PIN itself stays available for approval.';if(guardianRemoval.last)$('guardian-unlink-description').textContent+=' This is the last Guardian PIN: removing it turns off Family Profiles, so anyone will be able to export, restore, and wipe GameShelf. Create a replacement Guardian instead to keep Family Profiles on.';$('guardian-unlink-ack').checked=false;$('guardian-unlink-confirm').disabled=true;$('guardian-unlink-confirm').textContent=credential?'Remove Guardian':'Remove Guardian Link';updateGuardianAcknowledgement();openModal($('guardian-unlink-dialog'));}catch(error){notifyError(error);}}
  $('guardian-create-replacement').addEventListener('click',()=>{const next=guardianRemoval.id==='guardian-1'?'guardian-2':'guardian-1';$('guardian-unlink-dialog').close();$('family-pin-dialog').close();$('profile-editor-dialog').close();setTimeout(()=>openProfileWizard({guardianOnly:true,preferredSlot:next}).catch(notifyError),typeof motionDuration==='function'?motionDuration(220):220);});
  $('guardian-unlink-ack').addEventListener('change',()=>$('guardian-unlink-confirm').disabled=!$('guardian-unlink-ack').checked);
  async function submitGuardianRemoval(lastConfirmed=false){const save=$('guardian-unlink-confirm');if(save.disabled)return;if(guardianRemoval.last&&!lastConfirmed){openModal($('guardian-last-dialog'));return;}save.disabled=true;$('guardian-last-confirm').disabled=true;try{const role=$('guardian-replacement-role').value;if(guardianRemoval.credential){await request('/api/access?guardianID='+encodeURIComponent(guardianRemoval.id)+(guardianRemoval.profile?(role==='delete'?'&deleteProfile=1':'&role='+encodeURIComponent(role)):'&role=adult')+(guardianRemoval.last?'&disableProfiles=1':''),{method:'DELETE'});$('family-pin-dialog').close();$('profile-editor-dialog').close();if(guardianRemoval.last){enabledDraft=false;persistIdentity(null);for(const key of preferenceKeys)localStorage.removeItem('gameshelf:'+key);location.reload();return;}await GameShelfAccess.applyLease(null);$('guardian-unlink-dialog').close();const message=!guardianRemoval.profile?'Standalone Guardian PIN removed.':role==='delete'?'Guardian PIN and linked Guardian profile deleted.':'Guardian PIN removed. Linked profile moved to '+roleName(role)+'.';if($('profiles-dialog').open){if(GameShelfAccess.mode('admin')==='guardian'){management=null;$('profiles-dialog').close();if(!document.body.classList.contains('gs-needs-setup'))clearIdentityState();showNotification(message+' Re-enter a remaining Guardian PIN to continue managing profiles.');}else{await reloadManagement();showNotification(message);}}else{management=null;showNotification(message);}}else{const profile=guardianRemoval.profile;if(!profile)throw Error('This Guardian has no linked profile.');await post({operation:'unlinkGuardian',profile:allowlistedProfilePayload(profile,{usesGuardianPIN:false,guardianID:'',roles:[role],pinRequired:false,unprotectedAdmin:true}),acknowledgeAdmin:true});await reloadManagement();$('guardian-unlink-dialog').close();showNotification('Guardian link removed. The profile now uses the selected role.');}}catch(error){notifyError(error);}finally{save.disabled=!$('guardian-unlink-ack').checked;$('guardian-last-confirm').disabled=false;}}
  $('guardian-unlink-confirm').addEventListener('click',()=>submitGuardianRemoval());$('guardian-last-confirm').addEventListener('click',()=>{$('guardian-last-dialog').close();submitGuardianRemoval(true);});for(const id of ['guardian-last-close','guardian-last-cancel'])$(id).addEventListener('click',()=>$('guardian-last-dialog').close());closeOnBackdropClick($('guardian-last-dialog'));
  for(const id of ['guardian-unlink-close','guardian-unlink-cancel'])$(id).addEventListener('click',()=>$('guardian-unlink-dialog').close());closeOnBackdropClick($('guardian-unlink-dialog'));
  addEventListener('gameshelf:create-guardian-profile',event=>{setTimeout(async()=>{try{if(!$('profiles-dialog').open)await openManager();await openProfileWizard({linkGuardianID:event.detail.guardianID});}catch(error){notifyError(error);}},typeof motionDuration==='function'?motionDuration(200):200);});
  function confirmRemove(message, payload) {
    pendingRemoval = payload;
    const isReset = payload.operation.startsWith('reset');
    const title = payload.operation === 'resetRole' ? 'Reset Role?' : 'Remove Item?';
    $('profile-remove-title').textContent = title;
    $('profile-remove-close').setAttribute('aria-label', 'Close ' + title);
    $('profile-remove-confirm').textContent = isReset ? 'Reset' : 'Remove';
    $('profile-remove-question').textContent = message + ' This cannot be undone.';
    openModal($('profile-remove-dialog'));
  }
  $('profile-remove-confirm').addEventListener('click',async()=>{const save=$('profile-remove-confirm');save.disabled=true;try{const action=pendingRemoval;await post(action);await reloadManagement();$('profile-remove-dialog').close();if(action.operation==='resetRole'){editRole(management.roles[action.role.id]);showNotification('Role reset to its defaults.');}else showNotification('Removed.');}catch(error){notifyError(error);}finally{save.disabled=false;}});
  for(const id of ['profile-remove-close','profile-remove-cancel'])$(id).addEventListener('click',()=>$('profile-remove-dialog').close());
  for(const id of ['profiles-dialog','profile-editor-dialog','role-editor-dialog','profile-remove-dialog'])closeOnBackdropClick($(id));
  $('profile-admin-save').addEventListener('click',()=>{
   $('profile-admin-warning').close();
   if(adminWarningOwner==='wizard'&&wizard){wizard.adminApproved=true;submitProfileWizard(true);return;}
   if(editing){editing.adminApproved=true;saveEditedProfile();}
  });
  $('profile-admin-create-pin').addEventListener('click',()=>{
   $('profile-admin-warning').close();
   if(adminWarningOwner==='wizard'&&wizard){
    wizard.pinRequired=true;wizard.adminApproved=false;renderWizardPINStep();
    setTimeout(()=>$('wizard-new-pin').focus({preventScroll:true}),typeof motionDuration==='function'?motionDuration(180):180);
    return;
   }
   if(editing){editing.pinPreference=true;editing.adminApproved=false;syncProfilePIN();setTimeout(()=>$('profile-new-pin').focus({preventScroll:true}),typeof motionDuration==='function'?motionDuration(180):180);}
  });
  for(const id of ['profile-admin-close','profile-admin-cancel'])$(id).addEventListener('click',()=>$('profile-admin-warning').close());closeOnBackdropClick($('profile-admin-warning'));
 $('profile-remove-pin').addEventListener('click',()=>{if($('profile-guardian-pin').checked){openGuardianRemoval(false,editing.guardianID);return;}editing.hasSavedPIN=false;editing.pinPreference=false;$('profile-require-pin').checked=false;syncProfilePIN();});$('profile-reset-pin').addEventListener('click',()=>{if($('profile-guardian-pin').checked){openGuardianPINSettings($('profile-guardian-select').value).catch(notifyError);return;}editing.resetPIN=true;editing.pinPreference=true;syncProfilePIN();$('profile-new-pin').focus({preventScroll:true});});
 let selfEditing=null,selfThemePreviewed=false,selfOpenVersion=0;
 const selfInvalidIds=['profile-self-name','profile-self-current-pin','profile-self-pin','profile-self-confirm'];
 function setSelfError(message='',targets=[]){ syncInvalidFields(selfInvalidIds,'profile-self-status',message,targets); }
 for(const id of selfInvalidIds)$(id).addEventListener('input',()=>setSelfError(''));
 function restoreSelfTheme(){if(!selfThemePreviewed)return Promise.resolve();selfThemePreviewed=false;return window.GameShelfTheme?.restore();}
 async function openSelfEditor(profile,forcedChange=false,providedVersion=null){
  const version=providedVersion??++selfOpenVersion;
  try{
   const info=await request('/api/profiles/self');
   if(version!==selfOpenVersion)return;
   const changeOnly=!!(info.changeOnly??forcedChange);
   const pinConfigured=typeof info.pinConfigured==='boolean'?info.pinConfigured:(info.profile?.pinRequired!==false&&(info.profile?.hasSavedPIN||info.profile?.usesGuardianPIN||info.profile?.pinRequired===true));
   const themeAllowed=typeof info.themeAllowed==='boolean'?info.themeAllowed:(window.GameShelfAccess?.mode?.('theme')!=='disable');
   selfEditing={...(info.profile||profile||{}),changeOnly,pinConfigured,themeAllowed};
   $('profile-self-title').textContent=changeOnly?'Choose a New PIN':'My Profile';
   $('profile-self-close').setAttribute('aria-label',changeOnly?'Close Choose a New PIN':'Close My Profile');
   $('profile-self-identity').hidden=changeOnly;
   $('profile-self-name').value=selfEditing.nickname||'';
   selfPhoto(selfEditing.avatar||'');
   const themeSelect=$('profile-self-theme');
   themeSelect.replaceChildren(...[...$('theme-select').options].map(option=>option.cloneNode(true)));
   const currentTheme=selfEditing.preferences?.theme||(typeof themePreference==='string'?themePreference:'classic');
   selfEditing.themeDraft=currentTheme;
   themeSelect.value=currentTheme;
   themeSelect.disabled=!themeAllowed;
   const themeField=$('profile-self-theme-field'),themeNote=$('profile-self-theme-note');
   if(themeNote)themeNote.hidden=changeOnly||themeAllowed;
   if(!themeAllowed){
    themeField.dataset.guardianTooltip='This option has been disabled by a GameShelf Guardian.';
    if(themeNote)themeSelect.setAttribute('aria-describedby','profile-self-theme-note');
   }else{
    delete themeField.dataset.guardianTooltip;
    themeSelect.removeAttribute('aria-describedby');
   }
   const toggle=$('profile-self-toggle-pin');
   toggle.hidden=changeOnly||!pinConfigured;
   toggle.setAttribute('aria-expanded','false');
   $('profile-self-pin-section').hidden=!changeOnly;
   $('profile-self-current-field').hidden=changeOnly||!pinConfigured;
   $('profile-self-pin-legend').textContent=changeOnly?'New PIN':selfEditing.usesGuardianPIN?'Change Guardian PIN':'Change PIN';
   $('profile-self-current-label').textContent=selfEditing.usesGuardianPIN?'Current Guardian PIN':'Current PIN';
   $('profile-self-pin-help').textContent=changeOnly
    ?'Choose a new 4-digit PIN to finish signing in.'
    :selfEditing.usesGuardianPIN
     ?'Leave blank to keep your current Guardian PIN. Changing it requires this Guardian’s current PIN and signs you out.'
     :'Leave blank to keep your current PIN. Changing your PIN requires your current PIN and signs you out.';
   $('profile-self-current-pin').value='';
   $('profile-self-pin').value='';
   $('profile-self-confirm').value='';
   setSelfError('');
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
 $('profile-self-toggle-pin').addEventListener('click',()=>{
  const section=$('profile-self-pin-section'),toggle=$('profile-self-toggle-pin');
  section.hidden=!section.hidden;
  toggle.setAttribute('aria-expanded',String(!section.hidden));
  setSelfError('');
  if(section.hidden){
   for(const input of section.querySelectorAll('input'))input.value='';
  }else $('profile-self-current-pin').focus();
 });
 $('profile-self-save').addEventListener('click',async()=>{
  const save=$('profile-self-save'),pinToggle=$('profile-self-toggle-pin');
  if(save.disabled||!selfEditing)return;
  setSelfError('');
  const changeOnly=!!selfEditing.changeOnly;
  const changingPIN=!$('profile-self-pin-section').hidden;
  const currentPIN=changingPIN?$('profile-self-current-pin').value:'',pin=changingPIN?$('profile-self-pin').value:'',confirmPIN=changingPIN?$('profile-self-confirm').value:'';
  if(!changeOnly){
   const nickname=$('profile-self-name').value.trim();
   if(!nickname){setSelfError('Choose a nickname.',[$('profile-self-name')]);showNotification('Choose a nickname.','error');$('profile-self-name').focus();return;}
   if(pin||confirmPIN||currentPIN){
    if(!selfEditing.pinConfigured){setSelfError('This profile does not have a PIN configured.');showNotification('This profile does not have a PIN configured.','error');return;}
    if(!pin&&!confirmPIN){setSelfError('Enter a new 4-digit PIN twice.',[$('profile-self-pin'),$('profile-self-confirm')]);showNotification('Enter a new 4-digit PIN twice.','error');$('profile-self-pin').focus();return;}
    if(!/^\d{4}$/.test(currentPIN)){const msg=selfEditing.usesGuardianPIN?'Enter your current 4-digit Guardian PIN to change it.':'Enter your current 4-digit PIN to change it.';setSelfError(msg,[$('profile-self-current-pin')]);showNotification(msg,'error');$('profile-self-current-pin').focus();return;}
    if(!/^\d{4}$/.test(pin)||pin!==confirmPIN){setSelfError('Enter the same 4-digit PIN twice.',[$('profile-self-pin'),$('profile-self-confirm')]);showNotification('Enter the same 4-digit PIN twice.','error');$('profile-self-pin').focus();return;}
   }
  }else if(!/^\d{4}$/.test(pin)||pin!==confirmPIN){
   setSelfError('Enter the same 4-digit PIN twice.',[$('profile-self-pin'),$('profile-self-confirm')]);showNotification('Enter the same 4-digit PIN twice.','error');$('profile-self-pin').focus();return;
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
  save.disabled=true;save.setAttribute('aria-busy','true');pinToggle.disabled=true;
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
    showNotification('My Profile and PIN saved. Sign in again with your new PIN.');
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
   syncSwitcherLabel(savedProfile);
   showNotification('My Profile saved.');
  }catch(error){
   if(version===selfOpenVersion){
    const msg=error.message||'Could not save My Profile.';
    const currentPinErr=/current pin/i.test(msg);
    setSelfError(msg,currentPinErr?[$('profile-self-current-pin')]:[]);
    notifyError(error);
    if(currentPinErr)$('profile-self-current-pin').focus();
   }
  }finally{
   save.disabled=false;save.removeAttribute('aria-busy');pinToggle.disabled=false;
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
 $('profile-self-dialog').addEventListener('close',()=>{if($('profile-self-dialog').open)return;setSelfError('');$('profile-self-current-pin').value='';$('profile-self-pin').value='';$('profile-self-confirm').value='';if(selfEditing||selfThemePreviewed)cancelSelfEditor();});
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
  window.GameShelfProfiles={refreshControls,syncHeaderSettings,isEnabled:()=>management?.enabled??state.enabled,activeProfile:()=>state.active||null,guardians:()=>state.guardians||[],removeGuardian:id=>openGuardianRemoval(true,id),openWizard:openProfileWizard,initialize,open:openManager,offerTour,backupOptions:async()=>{
    const value=await request('/api/profiles');
    return {
      available:value.hasProfileData||value.profiles?.some(p=>!p.standaloneGuardian),
      enabled:!!value.enabled,
      guardianConfigured:!!value.guardianConfigured,
      defaultChecked:!!value.enabled,
      canSkip:!value.enabled&&value.backupRequiresPassphrase===false
    };
  }};
})();
