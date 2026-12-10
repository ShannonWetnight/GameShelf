const {test}=require('node:test');
const assert=require('node:assert/strict');
const {fullUI}=require('./browser-fixture.cjs');

test('keyboard dropdown choices restore focus to the originating control',()=>{
 const r=fullUI(`
  $('setup-add-network').click();const select=$('network-protocol');result.choices=[];
  for(const key of ['Enter',' ']){
   select.focus();select.dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowDown',bubbles:true}));await pause();
   $('gs-select-menu').dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowDown',bubbles:true}));
   $('gs-select-menu').dispatchEvent(new KeyboardEvent('keydown',{key,bubbles:true}));
   // A busy compositor can delay the closing animation past a wall-clock sleep.
   if(key==='Enter'){const closing=$('gs-select-menu').getAnimations().find(a=>a.id==='gs-dropdown');closing.pause();setTimeout(()=>closing.play(),450);}
   const deadline=performance.now()+2000;
   while($('gs-select-menu').matches(':popover-open')&&performance.now()<deadline)await pause(20);
   result.choices.push({focus:document.activeElement.id,expanded:select.getAttribute('aria-expanded'),open:$('gs-select-menu').matches(':popover-open')});
  }
 `,{setup:true,live:true,motion:1});
 assert.deepEqual(r.choices,Array(2).fill({focus:'network-protocol',expanded:'false',open:false}));
});

test('settings help stays associated with controls even when visual hints are disabled',()=>{
 const r=fullUI(`
  $('build-info').click();$('settings-advanced').click();await pause();
  const button=$('open-library-manager');result.name=button.getAttribute('aria-label');
  const description=()=>button.getAttribute('aria-describedby')?.split(' ').map(id=>$(id)?.textContent).join(' ');
  result.help=description();document.body.classList.add('gs-hide-tooltips');result.hiddenHelp=description();
  result.extraStop=button.closest('.gs-settings-backup').querySelector('strong').hasAttribute('tabindex');
  const control=document.createElement('button');control.id='polish-hint';control.textContent='Example';
  const existing=document.createElement('span');existing.id='existing-help';existing.textContent='Existing help';
  document.body.append(existing);button.closest('dialog').append(control);control.setAttribute('aria-describedby','existing-help');control.dataset.tooltip='First hint';await pause();
  result.ids=control.getAttribute('aria-describedby').split(' ');result.initial=result.ids.map(id=>$(id).textContent);
  control.dataset.tooltip='Updated hint';await pause();result.updated=control.getAttribute('aria-describedby').split(' ').map(id=>$(id).textContent);
  delete control.dataset.tooltip;await pause();result.remaining=control.getAttribute('aria-describedby');
  control.dataset.tooltip='Temporary hint';await pause();const own=control.getAttribute('aria-describedby').split(' ').find(id=>id!=='existing-help');control.remove();await pause();result.cleaned=!$(own);
 `);
 assert.equal(r.name,'Configure Library Manager');assert.match(r.help,/locations, health/);assert.equal(r.hiddenHelp,r.help);assert.equal(r.extraStop,false);
 assert.deepEqual(r.initial,['Existing help','First hint']);assert.deepEqual(r.updated,['Existing help','Updated hint']);assert.equal(r.remaining,'existing-help');assert.equal(r.cleaned,true);
});

test('shared narrow-screen controls and action footers keep their geometry in every palette',()=>{
 const r=fullUI(`
  $('setup-add-network').click();const dialog=$('network-editor-dialog');$('network-advanced').open=true;
  result.themes=[];
  for(const theme of ['classic','light','dark','retro','neon','cartridge','cosmos','ion','rose','midnight','lattice','rain','storm','autumn']){
   document.documentElement.dataset.theme=theme;await pause(10);
   const close=$('network-editor-close').getBoundingClientRect(),actions=document.querySelector('.gs-network-editor-actions').getBoundingClientRect(),bounds=dialog.getBoundingClientRect();
   result.themes.push({theme,target:[close.width,close.height],footer:actions.top>=bounds.top&&actions.bottom<=bounds.bottom+1,overflow:dialog.scrollWidth>dialog.clientWidth+1});
  }
 `,{setup:true,width:390,live:true});
 for(const x of r.themes){assert.ok(x.target.every(n=>n>=44),JSON.stringify(x));assert.equal(x.footer,true,JSON.stringify(x));assert.equal(x.overflow,false,x.theme);}
});

test('permission controls keep readable labels and fit every palette on mobile and desktop',()=>{
 for(const width of [320,1280]){
  const r=fullUI(`
   await GameShelfProfiles.open();$('role-add').click();await pause();result.palettes=[];
   const row=$('role-rules').querySelector('[data-action="settings"]');
   for(const theme of ['classic','light','dark','retro','neon','cartridge','cosmos','ion','rose','midnight','lattice','rain','storm','autumn']){
    document.documentElement.dataset.theme=theme;const rect=row.getBoundingClientRect(),mode=row.querySelector('.gs-role-mode'),box=mode.getBoundingClientRect();
    result.palettes.push({theme,overflow:$('role-editor-dialog').scrollWidth>$('role-editor-dialog').clientWidth+1,inside:box.left>=rect.left&&box.right<=rect.right+1,label:mode.closest('label').textContent.startsWith('Access'),size:parseFloat(getComputedStyle(mode).fontSize)});
   }
  `,{width,withProfiles:true,configured:false});
  for(const p of r.palettes){assert.equal(p.overflow,false,`${width}:${p.theme}`);assert.equal(p.inside,true,`${width}:${p.theme}`);assert.equal(p.label,true,`${width}:${p.theme}`);assert.ok(p.size>=12,JSON.stringify({width,p}));}
 }
});


test('Settings Basic/Advanced tabs, Playlist badge, Wipe button, and Game Over legend meet 4.5:1 contrast across all 14 palettes',()=>{
 const r=fullUI(`
  await loadGames();await pause(60);
  const parseRGB=s=>{const m=s.match(/rgba?\\((\\d+),\\s*(\\d+),\\s*(\\d+)(?:,\\s*([\\d.]+))?\\)/);return m?{r:+m[1],g:+m[2],b:+m[3],a:m[4]===undefined?1:+m[4]}:null;};
  const composite=(fg,bg)=>({r:fg.r*fg.a+bg.r*(1-fg.a),g:fg.g*fg.a+bg.g*(1-fg.a),b:fg.b*fg.a+bg.b*(1-fg.a),a:1});
  const lum=c=>{const f=v=>{v/=255;return v<=0.03928?v/12.92:((v+0.055)/1.055)**2.4;};return 0.2126*f(c.r)+0.7152*f(c.g)+0.0722*f(c.b);};
  const ratio=(a,b)=>{const l1=lum(a),l2=lum(b);return +((Math.max(l1,l2)+0.05)/(Math.min(l1,l2)+0.05)).toFixed(2);};
  toggleCart(gamesCache[0].id);
  $('build-info').click();await pause(30);$('settings-advanced').click();await pause(30);
  result.palettes=[];
  for(const theme of ['classic','light','dark','retro','neon','cartridge','cosmos','ion','rose','midnight','lattice','rain','storm','autumn']){
   document.documentElement.dataset.theme=theme;document.body.dataset.theme=theme;await pause(10);
   const bgElev=parseRGB(getComputedStyle($('settings-dialog')).backgroundColor);
   const wipe=$('open-reset-settings'),wipeFg=parseRGB(getComputedStyle(wipe).color),wipeBgRaw=parseRGB(getComputedStyle(wipe).backgroundColor);
   const wipeBg=wipeBgRaw.a<1?composite(wipeBgRaw,bgElev):wipeBgRaw;
   const legend=document.querySelector('.gs-game-over > legend'),legendFg=parseRGB(getComputedStyle(legend).color);
   const badge=$('cart-count'),badgeFg=parseRGB(getComputedStyle(badge).color),badgeBg=parseRGB(getComputedStyle(badge).backgroundColor);
   $('settings-dialog').dataset.settingsLevel='basic';$('settings-basic').setAttribute('aria-pressed','true');$('settings-advanced').setAttribute('aria-pressed','false');
   const slider=document.querySelector('.gs-settings-mode-slider');
   const basicFg=parseRGB(getComputedStyle($('settings-basic')).color);
   const basicBg=theme==='retro'?{r:255,g:142,b:74,a:1}:parseRGB(getComputedStyle(slider).backgroundColor);
   const inactiveFg=parseRGB(getComputedStyle($('settings-advanced')).color);
   const modeBg=parseRGB(getComputedStyle(document.querySelector('.gs-settings-mode')).backgroundColor);
   $('settings-dialog').dataset.settingsLevel='advanced';$('settings-basic').setAttribute('aria-pressed','false');$('settings-advanced').setAttribute('aria-pressed','true');
   const advFg=parseRGB(getComputedStyle($('settings-advanced')).color),advBg=parseRGB(getComputedStyle(slider).backgroundColor);
   result.palettes.push({theme,basic:ratio(basicFg,basicBg),adv:ratio(advFg,advBg),inactive:ratio(inactiveFg,modeBg),badge:ratio(badgeFg,badgeBg),wipe:ratio(wipeFg,wipeBg),legend:ratio(legendFg,bgElev)});
  }
 `,{configured:false,live:true});
 for(const p of r.palettes){
  for(const key of ['basic','adv','inactive','badge','wipe','legend']){
   assert.ok(p[key]>=4.5,`${p.theme} ${key}=${p[key]} (${JSON.stringify(p)})`);
  }
 }
});
