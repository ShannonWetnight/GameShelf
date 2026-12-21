const {test}=require('node:test');
const assert=require('node:assert/strict');
const {fullUI}=require('./browser-fixture.cjs');

test('dialog X targets, inline exceptions and text roles stay consistent in every palette',()=>{
 for(const width of [320,390,1280]){
  const r=fullUI(`
   const buttons=[...document.querySelectorAll('dialog button')].filter(b=>b.textContent.trim()==='×');
   result.count=buttons.length;result.errors=[];
   for(const b of buttons){b.hidden=false;b.closest('dialog').open=true;}
   const themes=Array.from($('theme-select').options,o=>o.value).filter(t=>!['system','random'].includes(t));
   result.themes=themes.length;
   const sizes={'#restore-title, #tour-title, #cover-editor-title':20,'body':16,'.gs-card-title':15,
    '#restore-cancel, #restore-browse, #network-protocol, .gs-settings-dialog legend':14,
    '#restore-intro, .gs-card-meta':13,'.gs-passphrase-requirements':12};
   for(const theme of themes){
    document.documentElement.dataset.theme=theme;
    await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
    for(const [selector,size] of Object.entries(sizes)){
     const nodes=document.querySelectorAll(selector);
     if(!nodes.length)result.errors.push({theme,selector});
     for(const node of nodes){
      const actual=parseFloat(getComputedStyle(node).fontSize);
      if(actual!==size)result.errors.push({theme,node:node.id||node.className,actual,size});
     }
    }
    for(const mode of ['basic','advanced']){
     $('settings-dialog').dataset.settingsLevel=mode;
     const tabs=$('settings-basic').parentElement.getBoundingClientRect(),close=$('settings-close').getBoundingClientRect();
     if(tabs.width!==142||tabs.height!==30||tabs.right>close.left||Math.abs(tabs.top+15-close.top-close.height/2)>1)
      result.errors.push({theme,mode,tabs,close});
    }
    for(const b of buttons){
     const panel=b.closest('.gs-tour-tooltip,dialog'),box=panel.getBoundingClientRect(),rect=b.getBoundingClientRect();
     const top=rect.top-box.top,right=box.right-rect.right;
     const group=b.id==='settings-close'||b.id==='logs-close'||b.id==='health-logs-close'||b.id==='profile-picker-close';
     const heading=b.closest('.gs-settings-header,.gs-tour-tooltip-head').querySelector('h2, #tour-count');
     const neighbor=b.previousElementSibling?.getBoundingClientRect();
     const target=innerWidth<600?44:36;
     if(!b.getAttribute('aria-label')||rect.width<target||rect.height<target||
        (group ? getComputedStyle(b).position==='absolute'||!neighbor||neighbor.right>rect.left||Math.abs(neighbor.top+neighbor.height/2-rect.top-rect.height/2)>1 :
         Math.abs(top-11)>0.6||Math.abs(right-11)>0.6||heading?.getBoundingClientRect().right>rect.left))
       result.errors.push({theme,id:b.id,top,right,size:rect.width});
    }
   }
  `,{width,live:true});
  assert.ok(r.count>=54&&r.themes>=17);
  assert.deepEqual(r.errors,[],JSON.stringify({width,errors:r.errors.slice(0,7)}));
 }
});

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
  for(const theme of ['classic','light','dark','retro','neon','cartridge','cosmos','ion','rose','midnight','lattice','rain','storm','autumn','spring','summer','winter']){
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
   for(const theme of ['classic','light','dark','retro','neon','cartridge','cosmos','ion','rose','midnight','lattice','rain','storm','autumn','spring','summer','winter']){
    document.documentElement.dataset.theme=theme;const rect=row.getBoundingClientRect(),mode=row.querySelector('.gs-role-mode'),box=mode.getBoundingClientRect();
    result.palettes.push({theme,overflow:$('role-editor-dialog').scrollWidth>$('role-editor-dialog').clientWidth+1,inside:box.left>=rect.left&&box.right<=rect.right+1,label:mode.closest('label').textContent.startsWith('Access'),size:parseFloat(getComputedStyle(mode).fontSize)});
   }
  `,{width,withProfiles:true,configured:false});
  for(const p of r.palettes){assert.equal(p.overflow,false,`${width}:${p.theme}`);assert.equal(p.inside,true,`${width}:${p.theme}`);assert.equal(p.label,true,`${width}:${p.theme}`);assert.ok(p.size>=12,JSON.stringify({width,p}));}
 }
});


test('Settings Basic/Advanced tabs, Playlist badge, Wipe button, and Game Over legend meet 4.5:1 contrast across all 17 palettes',()=>{
 const r=fullUI(`
  await loadGames();await pause(60);
  const parseRGB=s=>{const m=s.match(/rgba?\\((\\d+),\\s*(\\d+),\\s*(\\d+)(?:,\\s*([\\d.]+))?\\)/);return m?{r:+m[1],g:+m[2],b:+m[3],a:m[4]===undefined?1:+m[4]}:null;};
  const composite=(fg,bg)=>({r:fg.r*fg.a+bg.r*(1-fg.a),g:fg.g*fg.a+bg.g*(1-fg.a),b:fg.b*fg.a+bg.b*(1-fg.a),a:1});
  const lum=c=>{const f=v=>{v/=255;return v<=0.03928?v/12.92:((v+0.055)/1.055)**2.4;};return 0.2126*f(c.r)+0.7152*f(c.g)+0.0722*f(c.b);};
  const ratio=(a,b)=>{const l1=lum(a),l2=lum(b);return +((Math.max(l1,l2)+0.05)/(Math.min(l1,l2)+0.05)).toFixed(2);};
  toggleCart(gamesCache[0].id);
  $('build-info').click();await pause(30);$('settings-advanced').click();await pause(30);
  result.palettes=[];
  for(const theme of ['classic','light','dark','retro','neon','cartridge','cosmos','ion','rose','midnight','lattice','rain','storm','autumn','spring','summer','winter']){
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

test('Basic/Advanced settings toggle preserves compact 142x30 dimensions across desktop and narrow viewports in every palette',()=>{
 for(const width of [320,390,1280]){
  const r=fullUI(`
   $('build-info').click();$('settings-advanced').click();await pause();
   const mode=document.querySelector('.gs-settings-mode'),basic=$('settings-basic'),adv=$('settings-advanced');
   result.palettes=[];
   for(const theme of ['classic','light','dark','retro','neon','cartridge','cosmos','ion','rose','midnight','lattice','rain','storm','autumn','spring','summer','winter']){
    document.documentElement.dataset.theme=theme;
    const mr=mode.getBoundingClientRect(),br=basic.getBoundingClientRect(),ar=adv.getBoundingClientRect();
    result.palettes.push({theme,w:Math.round(mr.width),h:Math.round(mr.height),bh:Math.round(br.height),ah:Math.round(ar.height),bw:Math.round(br.width)});
   }
  `,{width,live:true});
  for(const p of r.palettes){
   assert.equal(p.w,142,JSON.stringify({width,p}));
   assert.equal(p.h,30,JSON.stringify({width,p}));
   assert.ok(p.bh>=24&&p.bh<=26&&p.ah>=24&&p.ah<=26,JSON.stringify({width,p}));
  }
 }
});

test('settings help hovers only on setting text with zero decorative question marks while keeping accessible descriptions',()=>{
 const r=fullUI(`
  $('build-info').click();$('settings-advanced').click();await pause();
  const hover=async el=>{
   el.dispatchEvent(new PointerEvent('pointerover',{bubbles:true}));
   await pause(230);
   const open=$('app-tooltip').matches(':popover-open'),text=$('app-tooltip').textContent;
   el.dispatchEvent(new PointerEvent('pointerout',{bubbles:true,relatedTarget:document.body}));
   await pause(20);
   return {open,text};
  };
  const cbRow=$('dynamic-scale').closest('.gs-settings-option');
  const cbText=cbRow.querySelector('strong'),cbSpan=cbRow.querySelector('span'),cbInput=$('dynamic-scale');
  const btnRow=$('open-library-manager').closest('.gs-settings-backup');
  const btnText=btnRow.querySelector('strong'),btnSpan=btnRow.querySelector('span'),btn=$('open-library-manager');
  const selRow=$('theme-select').closest('.gs-theme-option');
  const selText=selRow.querySelector('strong'),sel=$('theme-select');
  result.helpMarks=document.querySelectorAll('#settings-dialog .gs-help-mark, #library-manager-dialog .gs-help-mark').length;
  result.hoverCbText=await hover(cbText);
  result.hoverCbInput=await hover(cbInput);
  result.hoverCbRow=await hover(cbRow);
  result.hoverCbSpan=await hover(cbSpan);
  result.hoverBtnText=await hover(btnText);
  result.hoverBtn=await hover(btn);
  result.hoverBtnRow=await hover(btnRow);
  result.hoverSelText=await hover(selText);
  result.hoverSel=await hover(sel);
  result.btnTextTight=btnText.getBoundingClientRect().width<btnRow.getBoundingClientRect().width-btn.getBoundingClientRect().width-10;
  result.cbDescribedBy=(cbInput.getAttribute('aria-describedby')||'').split(/\\s+/).filter(Boolean).map(id=>$(id)?.textContent||'').join(' ');
  result.btnDescribedBy=(btn.getAttribute('aria-describedby')||'').split(/\\s+/).filter(Boolean).map(id=>$(id)?.textContent||'').join(' ');
  result.selDescribedBy=(sel.getAttribute('aria-describedby')||'').split(/\\s+/).filter(Boolean).map(id=>$(id)?.textContent||'').join(' ');
 `,{live:true});
 assert.equal(r.helpMarks,0);
 assert.equal(r.hoverCbText.open,true);assert.match(r.hoverCbText.text,/1080p/);
 assert.equal(r.hoverCbInput.open,false);assert.equal(r.hoverCbRow.open,false);assert.equal(r.hoverCbSpan.open,false);
 assert.equal(r.hoverBtnText.open,true);assert.match(r.hoverBtnText.text,/locations, health/);
 assert.equal(r.hoverBtn.open,false);assert.equal(r.hoverBtnRow.open,false);
 assert.equal(r.hoverSelText.open,true);assert.match(r.hoverSelText.text,/device/);
 assert.equal(r.hoverSel.open,false);
 assert.equal(r.btnTextTight,true);
 assert.match(r.cbDescribedBy,/1080p/);assert.match(r.btnDescribedBy,/locations, health/);assert.match(r.selDescribedBy,/device/);
});

test('native checkboxes render cleanly with themed styles and valid focus across scales without affecting switches',()=>{
 const r=fullUI(`
  $('build-info').click();$('settings-advanced').click();await pause();
  const cb=$('stretch-covers'),sw=$('profiles-enabled');
  result.scales=[];
  for(const scale of [0.75,1,1.25,1.5]){
   document.documentElement.style.setProperty('--ui-scale',String(scale));
   const cs=getComputedStyle(cb);
   result.scales.push({scale,appearance:cs.appearance,borderPhys:parseFloat(cs.borderTopWidth)*scale,boxShadow:cs.boxShadow,cursor:cs.cursor});
  }
  cb.checked=true;cb.dispatchEvent(new Event('change'));
  result.checkedBg=getComputedStyle(cb).backgroundColor;
  cb.indeterminate=true;
  const mixedMark=getComputedStyle(cb,'::before');
  result.mixed={transform:mixedMark.transform,clipPath:mixedMark.clipPath,background:mixedMark.backgroundColor};
  cb.indeterminate=false;cb.checked=false;
  result.uncheckedMark=getComputedStyle(cb,'::before').transform;
  result.switchRole=sw.getAttribute('role');
  result.switchAppearance=getComputedStyle(sw).appearance;
 `,{live:true});
 for(const s of r.scales){
  assert.equal(s.appearance,'none',JSON.stringify(s));
  assert.ok(s.borderPhys>=0.99,JSON.stringify(s));
  assert.equal(s.boxShadow,'none',JSON.stringify(s));
  assert.equal(s.cursor,'pointer',JSON.stringify(s));
 }
 assert.notEqual(r.checkedBg,'rgba(0, 0, 0, 0)');
 assert.equal(r.mixed.transform,'matrix(1, 0, 0, 1, 0, 0)');
 assert.equal(r.mixed.clipPath,'inset(42% 18%)');
 assert.notEqual(r.mixed.background,'rgba(0, 0, 0, 0)');
 assert.equal(r.uncheckedMark,'matrix(0, 0, 0, 0, 0, 0)');
 assert.equal(r.switchRole,'switch');assert.equal(r.switchAppearance,'none');
});

test('input and select focus indicators stay inside their visible containers across themes and UI scales',()=>{
 const r=fullUI(`
  profileState.profiles=[{id:'p1',nickname:'Jamie',roles:['child'],pinRequired:true,hasSavedPIN:true,allLibraries:true,allGames:true}];
  await GameShelfProfiles.open();
  await waitForUI(()=>$('profiles-dialog').open,'Profile Manager');
  document.querySelector('.gs-profile-add').click();
  await waitForUI(()=>$('profile-wizard-dialog').open,'Add Profile walkthrough');
  const checkInside=(el,container)=>{
   el.focus();
   const er=el.getBoundingClientRect(),cr=container.getBoundingClientRect(),cs=getComputedStyle(el);
   const ow=parseFloat(cs.outlineWidth)||0,oo=parseFloat(cs.outlineOffset)||0;
   const protrude=Math.max(0,ow+oo);
   return {
    outlineWidth:ow,
    outlineOffset:oo,
    clippedLeft:er.left-protrude<cr.left-0.5,
    clippedRight:er.right+protrude>cr.right+0.5,
    clippedTop:er.top-protrude<cr.top-0.5,
    clippedBottom:er.bottom+protrude>cr.bottom+0.5
   };
  };
  const body=document.querySelector('.gs-wizard-body');
  result.checks=[];
  for(const scale of [0.75,1.25,1.5]){
   document.documentElement.style.setProperty('--ui-scale',String(scale));
   for(const theme of ['classic','light','cartridge','midnight']){
    document.documentElement.dataset.theme=theme;
    result.checks.push({field:'wizard-nickname',scale,theme,...checkInside($('wizard-nickname'),body)});
   }
  }
  if($('wizard-theme').closest('[hidden]')){
   $('wizard-nickname').value='Alex';$('wizard-next').click();
   await waitForUI(()=>!$('wizard-theme').closest('[hidden]'),'wizard theme step');
  }
  for(const scale of [0.75,1.25,1.5]){
   document.documentElement.style.setProperty('--ui-scale',String(scale));
   for(const theme of ['classic','light','cartridge','midnight']){
    document.documentElement.dataset.theme=theme;
    result.checks.push({field:'wizard-theme',scale,theme,...checkInside($('wizard-theme'),body)});
   }
  }
  $('wizard-cancel').click();
  await waitForUI(()=>!$('profile-wizard-dialog').open,'closed wizard');
  $('profiles-list').querySelector('[aria-label="Edit Jamie"]').click();
  await waitForUI(()=>$('profile-editor-dialog').open,'Edit Jamie dialog');
  const pinWrap=document.querySelector('.gs-profile-pin-collapse > div');
  const scrollWrap=$('profile-editor-dialog').querySelector('.gs-profile-scroll');
  document.documentElement.style.setProperty('--ui-scale','1.25');
  document.documentElement.dataset.theme='classic';
  result.checks.push({field:'profile-nickname',scale:1.25,theme:'classic',...checkInside($('profile-nickname'),scrollWrap)});
  result.checks.push({field:'profile-theme',scale:1.25,theme:'classic',...checkInside($('profile-theme'),scrollWrap)});
  result.checks.push({field:'profile-new-pin',scale:1.25,theme:'classic',...checkInside($('profile-new-pin'),pinWrap)});
 `,{withProfiles:true,configured:false,live:true});
 for(const c of r.checks){
  assert.ok(c.outlineWidth*c.scale>=0.99,JSON.stringify(c));
  assert.ok(c.outlineOffset<0&&c.outlineWidth+c.outlineOffset<=0.05,JSON.stringify(c));
  assert.equal(c.clippedLeft,false,JSON.stringify(c));
  assert.equal(c.clippedRight,false,JSON.stringify(c));
  assert.equal(c.clippedTop,false,JSON.stringify(c));
  assert.equal(c.clippedBottom,false,JSON.stringify(c));
 }
});

test('profile menu supports keyboard navigation, short-viewport clamping, and focus return from Personal Preferences and Switch Profile',()=>{
 for(const [width,height] of [[320,480],[390,420],[640,360]]){
  const r=fullUI(`
   profileState.profiles=[{id:'p1',nickname:'Jamie',avatar:'builtin:star-pilot',roles:['adult'],pinRequired:true,hasSavedPIN:true,allLibraries:true,allGames:true,preferences:{}}];
   profileState.active=profileState.profiles[0];
   sessionStorage.setItem('gameshelf:profile-context','p1');
   localStorage.setItem('gameshelf:active-profile','p1');
   await GameShelfProfiles.initialize(true);
   const sw=$('profile-switcher'),menu=$('profile-menu');
   sw.focus();
   sw.dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowDown',bubbles:true,cancelable:true}));
   await pause(60);
   const mr=menu.getBoundingClientRect();
   result.open={expanded:sw.getAttribute('aria-expanded'),hidden:menu.classList.contains('hidden'),focus:document.activeElement?.id,inX:mr.left>=-1&&mr.right<=innerWidth+1,inY:mr.top>=-1&&mr.bottom<=innerHeight+1,overflowX:Math.max(0,menu.scrollWidth-menu.clientWidth)};
   const seq=[document.activeElement?.id];
   for(const key of ['ArrowDown','ArrowDown','ArrowDown','End','Home','ArrowUp']){
    menu.dispatchEvent(new KeyboardEvent('keydown',{key,bubbles:true,cancelable:true}));
    seq.push(document.activeElement?.id);
   }
   result.seq=seq;
   menu.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true,cancelable:true}));
   result.afterEsc={hidden:menu.classList.contains('hidden'),expanded:sw.getAttribute('aria-expanded'),focus:document.activeElement?.id};
   sw.dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowDown',bubbles:true,cancelable:true}));
   await pause(40);
   $('profile-menu-preferences').click();
   await waitForUI(()=>$('profile-self-dialog').open,'personal preferences');
   $('profile-self-name').value='   ';
   $('profile-self-save').click();
   await waitForUI(()=>$('notification-banner').classList.contains('gs-notification-error'),'validation error');
   result.selfVal={open:$('profile-self-dialog').open,focus:document.activeElement?.id,overflowX:Math.max(0,$('profile-self-dialog').scrollWidth-$('profile-self-dialog').clientWidth)};
   $('profile-self-cancel').click();
   await waitForUI(()=>!$('profile-self-dialog').open,'personal preferences closed');
   await pause(30);
   result.afterSelfFocus=document.activeElement?.id;
   sw.dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowDown',bubbles:true,cancelable:true}));
   await pause(40);
   $('profile-menu-switch').click();
   await waitForUI(()=>$('profile-picker').open,'profile picker');
   await pause(30);
   $('profile-picker-close').click();
   await waitForUI(()=>!$('profile-picker').open,'profile picker closed');
   await pause(30);
   result.afterSwitchFocus=document.activeElement?.id;
  `,{width,height,withProfiles:true,configured:true,live:true});
  assert.equal(r.open.expanded,'true',`${width}x${height}`);
  assert.equal(r.open.hidden,false,`${width}x${height}`);
  assert.equal(r.open.focus,'profile-menu-preferences',`${width}x${height}`);
  assert.equal(r.open.inX,true,JSON.stringify({width,height,open:r.open}));
  assert.equal(r.open.inY,true,JSON.stringify({width,height,open:r.open}));
  assert.ok(r.open.overflowX<=1,JSON.stringify({width,height,open:r.open}));
  assert.deepEqual(r.seq,['profile-menu-preferences','profile-menu-settings','profile-menu-switch','profile-menu-logout','profile-menu-logout','profile-menu-preferences','profile-menu-logout']);
  assert.deepEqual(r.afterEsc,{hidden:true,expanded:'false',focus:'profile-switcher'});
  assert.equal(r.selfVal.open,true);
  assert.equal(r.selfVal.focus,'profile-self-name');
  assert.ok(r.selfVal.overflowX<=1);
  assert.equal(r.afterSelfFocus,'profile-switcher');
  assert.equal(r.afterSwitchFocus,'profile-switcher');
 }
});

test('Settings nested validation and Add Profile nested photo/validation preserve drafts and unwind focus on short viewports',()=>{
 for(const [width,height] of [[390,420],[640,360]]){
  const r=fullUI(`
   profileState.profiles=[{id:'adult',nickname:'Alex',avatar:'builtin:star-pilot',roles:['adult'],pinRequired:false,allLibraries:true,allGames:true,preferences:{}}];
   profileState.active=profileState.profiles[0];
   sessionStorage.setItem('gameshelf:profile-context','adult');
   localStorage.setItem('gameshelf:active-profile','adult');
   await GameShelfProfiles.initialize(true);
   $('profile-switcher').focus();$('profile-switcher').click();
   await waitForUI(()=>!$('profile-menu').classList.contains('hidden'),'profile menu');
   $('profile-menu-settings').click();
   await waitForUI(()=>$('settings-dialog').open,'settings');
   $('settings-advanced').click();await pause(30);
   $('open-library-manager').focus();$('open-library-manager').click();
   await waitForUI(()=>$('library-manager-dialog').open,'library manager');
   $('open-library-health').focus();$('open-library-health').click();
   await waitForUI(()=>$('health-dialog').open&&$('health-sources').children.length>0,'health');
   $('health-configure').focus();$('health-configure').click();
   await waitForUI(()=>$('health-config-dialog').open,'health config');
   $('health-interval').value='29';$('health-save').click();
   await waitForUI(()=>$('health-config-status').textContent.includes('30'),'health validation');
   result.healthVal={open:$('health-config-dialog').open,draft:$('health-interval').value,overflowX:Math.max(0,$('health-config-dialog').scrollWidth-$('health-config-dialog').clientWidth)};
   $('health-config-cancel').click();await waitForUI(()=>!$('health-config-dialog').open,'health config closed');
   const retHealthCfg=document.activeElement?.id;
   $('health-close').click();await waitForUI(()=>!$('health-dialog').open,'health closed');
   const retHealth=document.activeElement?.id;
   $('library-manager-close').click();await waitForUI(()=>!$('library-manager-dialog').open,'library manager closed');
   const retLibMgr=document.activeElement?.id;
   document.querySelector('#settings-dialog .gs-settings-close').click();await waitForUI(()=>!$('settings-dialog').open,'settings closed');
   result.settingsReturns={retHealthCfg,retHealth,retLibMgr,retSettings:document.activeElement?.id};

   await GameShelfProfiles.open();
   await waitForUI(()=>$('profiles-dialog').open&&$('profile-add'),'profile manager');
   $('profile-add').focus();$('profile-add').click();
   await waitForUI(()=>$('profile-wizard-dialog').open,'wizard');
   $('wizard-nickname').dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',bubbles:true,cancelable:true}));
   await waitForUI(()=>$('wizard-status').textContent.includes('nickname'),'step 1 validation');
   result.step1Val={focus:document.activeElement?.id,step0Visible:!$('wizard-step-0').hidden};
   $('wizard-photo').focus();$('wizard-photo').click();
   await waitForUI(()=>$('avatar-dialog').open,'nested avatar');
   $('avatar-cancel').click();await waitForUI(()=>!$('avatar-dialog').open,'nested avatar closed');
   result.retAvatar=document.activeElement?.id;
   $('wizard-nickname').value='Short Viewport Kid';$('wizard-nickname').dispatchEvent(new Event('input',{bubbles:true}));
   $('wizard-next').click();await waitForUI(()=>!$('wizard-step-1').hidden,'step 2');
   $('wizard-next').click();await waitForUI(()=>!$('wizard-step-2').hidden,'step 3');
   $('wizard-new-pin').value='1234';$('wizard-confirm-pin').value='9999';
   $('wizard-confirm-pin').dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',bubbles:true,cancelable:true}));
   await waitForUI(()=>$('wizard-status').textContent.includes('4-digit PIN'),'step 3 validation');
   await waitForUI(()=>document.activeElement?.id==='wizard-new-pin','PIN focus after nested dialog close');
   result.step3Val={focus:document.activeElement?.id,step2Visible:!$('wizard-step-2').hidden};
   document.querySelector('[data-wizard-step="0"] .gs-wizard-step-btn').click();
   await waitForUI(()=>!$('wizard-step-0').hidden,'back to step 1');
   result.retainedDraft=$('wizard-nickname').value;
   $('wizard-cancel').click();await waitForUI(()=>!$('profile-wizard-dialog').open,'wizard closed');
   result.retWizard=document.activeElement?.id;
  `,{width,height,withProfiles:true,profilesEnabled:true,configured:false,live:true});
  assert.equal(r.healthVal.open,true,`${width}x${height}`);
  assert.equal(r.healthVal.draft,'29',`${width}x${height}`);
  assert.ok(r.healthVal.overflowX<=1,`${width}x${height}`);
  assert.deepEqual(r.settingsReturns,{retHealthCfg:'health-configure',retHealth:'open-library-health',retLibMgr:'open-library-manager',retSettings:'profile-switcher'});
  assert.deepEqual(r.step1Val,{focus:'wizard-nickname',step0Visible:true});
  assert.equal(r.retAvatar,'wizard-photo');
  assert.deepEqual(r.step3Val,{focus:'wizard-new-pin',step2Visible:true});
  assert.equal(r.retainedDraft,'Short Viewport Kid');
  assert.equal(r.retWizard,'profile-add');
 }
});

test('header prevents horizontal overflow, logo overlap, and off-screen actions across combined zoom/scale and all 17 palettes',()=>{
 const palettes=['classic','light','dark','retro','neon','cartridge','cosmos','ion','rose','midnight','lattice','rain','storm','autumn','spring','summer','winter'];
 const cases=[
  [1264,905,1.5,palettes],
  [843,603,1,['classic','light','cartridge']],
  [843,603,1.25,palettes],
  [843,603,1.5,palettes],
  [632,452,1.5,['classic','light','cartridge']],
  [320,480,1,['classic','light','cartridge']]
 ];
 for(const [width,height,scale,themes] of cases){
  const r=fullUI(`
   profileState.profiles=[{id:'p1',nickname:'Alex Guardian',avatar:'builtin:ember-knight',roles:['administrator'],usesGuardianPIN:true,guardianID:'guardian-1',pinRequired:true,hasSavedPIN:true,allLibraries:true,allGames:true,preferences:{}}];
   profileState.active=profileState.profiles[0];
   sessionStorage.setItem('gameshelf:profile-context','p1');
   localStorage.setItem('gameshelf:active-profile','p1');
   await GameShelfProfiles.initialize(true);
   dynamicScale=false;uiScale=${scale};applyUIScale();
   await pause(60);
   const ids=['sort-button','view-toggle','random-game','open-cart','profile-switcher'];
   const hitTest=el=>{const b=el.getBoundingClientRect();const x=b.left+b.width/2,y=b.top+b.height/2;const hit=document.elementFromPoint(x,y);return Boolean(hit&&(hit===el||el.contains(hit)));};
   result.standaloneCogHidden=$('build-info').hidden&&getComputedStyle($('build-info')).display==='none';
   result.checks=[];
   for(const theme of ${JSON.stringify(themes)}){
    document.documentElement.dataset.theme=theme;
    await pause(10);
    const pageOverflowX=Math.max(0,Math.round(document.documentElement.scrollWidth-innerWidth));
    const logo=$('gs-logo-text').getBoundingClientRect(),search=$('search-input').getBoundingClientRect();
    const sameRow=Math.abs((logo.top+logo.height/2)-(search.top+search.height/2))<20;
    const logoOverlapsSearch=sameRow&&logo.right>search.left+1;
    const logoOverflowX=Math.max(0,Math.round($('gs-logo-text').scrollWidth-$('gs-logo-text').clientWidth));
    const btns=ids.map(id=>{const el=$(id),b=el.getBoundingClientRect();return {id,inX:b.left>=-1&&b.right<=innerWidth+1,inY:b.top>=-1&&b.bottom<=innerHeight+1,w:+(b.width/uiScale).toFixed(1),h:+(b.height/uiScale).toFixed(1),hit:hitTest(el)};});
    result.checks.push({theme,pageOverflowX,searchInX:search.left>=-1&&search.right<=innerWidth+1,logoOverlapsSearch,logoOverflowX,btns});
   }
   $('sort-button').click();await pause(60);
   const sm=$('sort-menu').getBoundingClientRect();
   result.sortMenu={hidden:$('sort-menu').classList.contains('hidden'),inX:sm.left>=-1&&sm.right<=innerWidth+1,inY:sm.top>=-1&&sm.bottom<=innerHeight+1};
  `,{width,height,withProfiles:true,configured:true,live:true});
  assert.equal(r.standaloneCogHidden,true,JSON.stringify({width,height,scale}));
  for(const c of r.checks){
   assert.ok(c.pageOverflowX<=1,JSON.stringify({width,height,scale,c}));
   assert.equal(c.searchInX,true,JSON.stringify({width,height,scale,c}));
   assert.equal(c.logoOverlapsSearch,false,JSON.stringify({width,height,scale,c}));
   assert.ok(c.logoOverflowX<=1,JSON.stringify({width,height,scale,c}));
   for(const b of c.btns){
    assert.equal(b.inX,true,JSON.stringify({width,height,scale,theme:c.theme,b}));
    assert.equal(b.inY,true,JSON.stringify({width,height,scale,theme:c.theme,b}));
    assert.equal(b.hit,true,JSON.stringify({width,height,scale,theme:c.theme,b}));
    if(width/scale<=820)assert.ok(b.w>=43.5&&b.h>=43.5,JSON.stringify({width,height,scale,theme:c.theme,b}));
   }
  }
  assert.equal(r.sortMenu.hidden,false,JSON.stringify({width,height,scale,sortMenu:r.sortMenu}));
  assert.equal(r.sortMenu.inX,true,JSON.stringify({width,height,scale,sortMenu:r.sortMenu}));
  assert.equal(r.sortMenu.inY,true,JSON.stringify({width,height,scale,sortMenu:r.sortMenu}));
 }
});

test('Add Profile wizard keeps actions and inline validation unclipped across zoomed/short viewports, motion modes, and all 17 palettes',()=>{
 const palettes=['classic','light','dark','retro','neon','cartridge','cosmos','ion','rose','midnight','lattice','rain','storm','autumn','spring','summer','winter'];
 const cases=[
  [843,603,1.5,palettes,0],
  [632,452,1.25,['classic','light','cartridge'],0],
  [632,452,1.5,palettes,1],
  [320,480,1,palettes,0],
  [390,420,1,['classic','light','cartridge'],1],
  [640,360,1,['classic','light','cartridge'],0]
 ];
 for(const [width,height,scale,themes,motion] of cases){
  const r=fullUI(`
   dynamicScale=false;uiScale=${scale};applyUIScale();
   await GameShelfProfiles.open();
   await waitForUI(()=>$('profiles-dialog').open&&$('profile-add'),'profile manager');
   $('profile-add').click();
   await waitForUI(()=>$('profile-wizard-dialog').open,'wizard open');
   const dlg=$('profile-wizard-dialog');
   await Promise.all(dlg.getAnimations().map(a=>a.finished.catch(()=>{})));
   await pause(20);
   const checkBtn=id=>{
    const el=$(id),b=el.getBoundingClientRect(),d=dlg.getBoundingClientRect();
    const x=b.left+b.width/2,y=b.top+b.height/2,hit=document.elementFromPoint(x,y);
    return {id,inDialog:b.top>=d.top-1&&b.bottom<=d.bottom+1&&b.left>=d.left-1&&b.right<=d.right+1,inViewport:b.top>=-1&&b.bottom<=innerHeight+1&&b.left>=-1&&b.right<=innerWidth+1,hit:Boolean(hit&&(hit===el||el.contains(hit))),h:+(b.height/uiScale).toFixed(1),b:+(b.bottom).toFixed(1),db:+(d.bottom).toFixed(1)};
   };
   const checkDlg=()=>{
    const d=dlg.getBoundingClientRect();
    return {overflowX:Math.max(0,Math.round(dlg.scrollWidth-dlg.clientWidth)),inViewport:d.top>=-1&&d.bottom<=innerHeight+1&&d.left>=-1&&d.right<=innerWidth+1};
   };
   result.step1=[];
   $('wizard-next').click();
   await waitForUI(()=>$('wizard-status').textContent.includes('nickname'),'step 1 validation');
   result.step1Focus=document.activeElement?.id;
   for(const theme of ${JSON.stringify(themes)}){
    document.documentElement.dataset.theme=theme;await pause(5);
    const st=$('wizard-status').getBoundingClientRect(),d=dlg.getBoundingClientRect();
    result.step1.push({theme,dlg:checkDlg(),cancel:checkBtn('wizard-cancel'),next:checkBtn('wizard-next'),statusInDialog:st.top>=d.top-1&&st.bottom<=d.bottom+1});
   }
   document.documentElement.dataset.theme='classic';
   $('wizard-nickname').value='Super Long Profile Nickname For Stress Testing Clipping';
   $('wizard-nickname').dispatchEvent(new Event('input',{bubbles:true}));
   $('wizard-next').click();
   await waitForUI(()=>!$('wizard-step-1').hidden,'step 2');
   result.step2={dlg:checkDlg(),cancel:checkBtn('wizard-cancel'),back:checkBtn('wizard-back'),next:checkBtn('wizard-next')};
   $('wizard-next').click();
   await waitForUI(()=>!$('wizard-step-2').hidden,'step 3');
   $('wizard-new-pin').value='1234';$('wizard-confirm-pin').value='9999';
   $('wizard-create').click();
   await waitForUI(()=>$('wizard-status').textContent.includes('4-digit PIN'),'step 3 validation');
   result.step3Focus=document.activeElement?.id;
   const pinRect=$('wizard-new-pin').getBoundingClientRect(),bodyRect=dlg.querySelector('.gs-wizard-body').getBoundingClientRect();
   const pinHit=document.elementFromPoint(pinRect.left+pinRect.width/2,pinRect.top+pinRect.height/2);
   result.step3FieldVisible=pinRect.top>=bodyRect.top-1&&pinRect.bottom<=bodyRect.bottom+1&&pinHit===$('wizard-new-pin');
   result.step3=[];
   for(const theme of ${JSON.stringify(themes)}){
    document.documentElement.dataset.theme=theme;await pause(5);
    const st=$('wizard-status').getBoundingClientRect(),d=dlg.getBoundingClientRect();
    result.step3.push({theme,dlg:checkDlg(),cancel:checkBtn('wizard-cancel'),back:checkBtn('wizard-back'),create:checkBtn('wizard-create'),statusInDialog:st.top>=d.top-1&&st.bottom<=d.bottom+1});
   }
  `,{width,height,withProfiles:true,configured:false,live:true,motion});
  assert.equal(r.step1Focus,'wizard-nickname',JSON.stringify({width,height,scale}));
  assert.equal(r.step3Focus,'wizard-new-pin',JSON.stringify({width,height,scale}));
  assert.equal(r.step3FieldVisible,true,JSON.stringify({width,height,scale,field:'wizard-new-pin'}));
  for(const s of r.step1){
   assert.equal(s.dlg.inViewport,true,JSON.stringify({width,height,scale,s}));
   assert.ok(s.dlg.overflowX<=1,JSON.stringify({width,height,scale,s}));
   assert.equal(s.statusInDialog,true,JSON.stringify({width,height,scale,s}));
   for(const btn of [s.cancel,s.next]){
    assert.equal(btn.inDialog,true,JSON.stringify({width,height,scale,theme:s.theme,btn}));
    assert.equal(btn.inViewport,true,JSON.stringify({width,height,scale,theme:s.theme,btn}));
    assert.equal(btn.hit,true,JSON.stringify({width,height,scale,theme:s.theme,btn}));
    if(width<=680)assert.ok(btn.h>=43.5,JSON.stringify({width,height,scale,theme:s.theme,btn}));
   }
  }
  assert.equal(r.step2.dlg.inViewport,true,JSON.stringify({width,height,scale,step2:r.step2}));
  for(const btn of [r.step2.cancel,r.step2.back,r.step2.next]){
   assert.equal(btn.inDialog,true,JSON.stringify({width,height,scale,btn}));
   assert.equal(btn.inViewport,true,JSON.stringify({width,height,scale,btn}));
   assert.equal(btn.hit,true,JSON.stringify({width,height,scale,btn}));
  }
  for(const s of r.step3){
   assert.equal(s.dlg.inViewport,true,JSON.stringify({width,height,scale,s}));
   assert.ok(s.dlg.overflowX<=1,JSON.stringify({width,height,scale,s}));
   assert.equal(s.statusInDialog,true,JSON.stringify({width,height,scale,s}));
   for(const btn of [s.cancel,s.back,s.create]){
    assert.equal(btn.inDialog,true,JSON.stringify({width,height,scale,theme:s.theme,btn}));
    assert.equal(btn.inViewport,true,JSON.stringify({width,height,scale,theme:s.theme,btn}));
    assert.equal(btn.hit,true,JSON.stringify({width,height,scale,theme:s.theme,btn}));
    if(width<=680)assert.ok(btn.h>=43.5,JSON.stringify({width,height,scale,theme:s.theme,btn}));
   }
  }
 }
});

test('profile picker stays within viewport vertically and keeps tiles/header actions reachable at 200%+150% and short viewports across all 17 palettes',()=>{
 const palettes=['classic','light','dark','retro','neon','cartridge','cosmos','ion','rose','midnight','lattice','rain','storm','autumn','spring','summer','winter'];
 const cases=[
  [632,452,1.5,3,palettes],
  [632,452,1.5,1,['classic','light','cartridge']],
  [632,452,1.25,6,['classic','light','cartridge']],
  [320,480,1,4,['classic','light','cartridge']],
  [640,360,1,4,['classic','light','cartridge']]
 ];
 for(const [width,height,scale,count,themes] of cases){
  const r=fullUI(`
   profileState.enabled=true;
   profileState.profiles=Array.from({length:${count}},(_,i)=>({id:'p'+i,nickname:i===0?'Alex Guardian With A Very Long Household Profile Name':'Player '+(i+1),roles:[i===0?'administrator':'child'],usesGuardianPIN:i===0,guardianID:i===0?'guardian-1':'',pinRequired:false}));
   dynamicScale=false;uiScale=${scale};applyUIScale();
   await GameShelfProfiles.initialize();
   await waitForUI(()=>$('profile-picker').open&&$('profile-picker-list').children.length===${count},'picker open');
   await pause(80);
   const dlg=$('profile-picker'),list=$('profile-picker-list'),guardian=$('profile-guardian');
   const hitTest=el=>{const b=el.getBoundingClientRect();const x=b.left+b.width/2,y=b.top+b.height/2;const hit=document.elementFromPoint(x,y);return Boolean(hit&&(hit===el||el.contains(hit)));};
   result.checks=[];
   for(const theme of ${JSON.stringify(themes)}){
    document.documentElement.dataset.theme=theme;
    window.dispatchEvent(new Event('resize'));
    await pause(15);
    const d=dlg.getBoundingClientRect(),g=guardian.getBoundingClientRect(),t=list.querySelector('.gs-profile-tile').getBoundingClientRect();
    result.checks.push({
     theme,
     inX:d.left>=-1&&d.right<=innerWidth+1,
     inY:d.top>=-1&&d.bottom<=innerHeight+1,
     overflowX:Math.max(0,Math.round(dlg.scrollWidth-dlg.clientWidth)),
     guardianInDialog:g.top>=d.top-1&&g.bottom<=d.bottom+1&&g.bottom<=innerHeight+1,
     guardianHit:hitTest(guardian),
     tileHit:hitTest(list.querySelector('.gs-profile-tile')),
     tileSquare:Math.abs(t.width-t.height)<=1.5,
     dH:Math.round(d.height),vh:innerHeight
    });
   }
   document.documentElement.dataset.theme='classic';
   window.dispatchEvent(new Event('resize'));await pause(20);
   const tiles=[...list.querySelectorAll('.gs-profile-tile')];
   if(tiles.length>1){
    list.scrollTop=list.scrollHeight;list.dispatchEvent(new Event('scroll'));await pause(20);
    const last=tiles[tiles.length-1],lr=list.getBoundingClientRect(),tr=last.getBoundingClientRect();
    result.lastReachable=tr.bottom<=lr.bottom+2&&tr.top>=lr.top-2;
   }else{result.lastReachable=true;}
  `,{width,height,withProfiles:true,configured:false,profileNeeded:true,live:true});
  for(const c of r.checks){
   assert.equal(c.inX,true,JSON.stringify({width,height,scale,count,c}));
   assert.equal(c.inY,true,JSON.stringify({width,height,scale,count,c}));
   assert.ok(c.overflowX<=1,JSON.stringify({width,height,scale,count,c}));
   assert.equal(c.guardianInDialog,true,JSON.stringify({width,height,scale,count,c}));
   assert.equal(c.guardianHit,true,JSON.stringify({width,height,scale,count,c}));
   assert.equal(c.tileHit,true,JSON.stringify({width,height,scale,count,c}));
   assert.equal(c.tileSquare,true,JSON.stringify({width,height,scale,count,c}));
  }
  assert.equal(r.lastReachable,true,JSON.stringify({width,height,scale,count,r}));
 }
});

test('seasonal themes maintain contrast, non-blocking overlays, reduced-motion compliance, and short-landscape/zoom usability',()=>{
 const r=fullUI(`
  window.libraryViewGames=Array.from({length:6},(_,i)=>({id:'s'+i,name:'Season Game '+(i+1),hasCover:false,favorite:i===0,path:'/library/S'+i,fileCount:1,sizeBytes:1024*(i+1)}));
  await loadGames();await pause(60);
  const parseRGB=s=>{const m=s.match(/rgba?\\((\\d+),\\s*(\\d+),\\s*(\\d+)(?:,\\s*([\\d.]+))?\\)/);return m?{r:+m[1],g:+m[2],b:+m[3],a:m[4]===undefined?1:+m[4]}:null;};
  const lum=c=>{const f=v=>{v/=255;return v<=0.03928?v/12.92:((v+0.055)/1.055)**2.4;};return 0.2126*f(c.r)+0.7152*f(c.g)+0.0722*f(c.b);};
  const ratio=(a,b)=>{const l1=lum(a),l2=lum(b);return +((Math.max(l1,l2)+0.05)/(Math.min(l1,l2)+0.05)).toFixed(2);};
  const tokenColor=v=>{const s=document.createElement('span');s.style.color='var('+v+')';document.body.append(s);const c=parseRGB(getComputedStyle(s).color);s.remove();return c;};
  const hitOk=el=>{const b=el.getBoundingClientRect();const h=document.elementFromPoint(b.left+b.width/2,b.top+b.height/2);return Boolean(h&&(h===el||el.contains(h)));};
  result.themes=[];
  for(const theme of ['spring','summer','winter']){
   document.documentElement.dataset.theme=theme;document.body.dataset.theme=theme;
   window.GameShelfSeasons?.setTheme(theme,()=>animationSpeed);
   await pause(50);
   if(theme==='winter')GameShelfSeasons.triggerSantaFlyby();
   await pause(40);
   const canvas=document.querySelector('.gs-season-canvas'),strand=document.querySelector('.gs-winter-strand');
   const bg=parseRGB(getComputedStyle(document.body).backgroundColor);
   const bgElev=parseRGB(getComputedStyle($('settings-dialog')).backgroundColor);
   const cardBg=parseRGB(getComputedStyle(document.querySelector('.gs-card')).backgroundColor);
   const text=parseRGB(getComputedStyle(document.body).color);
   const muted=tokenColor('--text-muted'),accent=tokenColor('--accent'),danger=tokenColor('--danger');
   const headerOk=['gs-home-trigger','search-input','sort-button','view-toggle','random-game','open-cart','build-info'].every(id=>hitOk($(id)));
   const cardInfo=document.querySelector('.gs-card .gs-card-info');
   cardInfo.focus();await pause(260);
   const movingNormal=GameShelfSeasons.moving;
   const sp=$('animation-speed');sp.value='0';sp.dispatchEvent(new Event('change'));await pause(40);
   const movingOff=GameShelfSeasons.moving,flybyOff=theme==='winter'?GameShelfSeasons.triggerSantaFlyby():false;
   sp.value='1';sp.dispatchEvent(new Event('change'));await pause(40);
   result.themes.push({
    theme,
    canvasOk:Boolean(canvas)&&getComputedStyle(canvas).pointerEvents==='none'&&canvas.getAttribute('aria-hidden')==='true',
    strandOk:theme!=='winter'||(Boolean(strand)&&getComputedStyle(strand).pointerEvents==='none'&&strand.getAttribute('aria-hidden')==='true'),
    overflowX:Math.max(0,document.documentElement.scrollWidth-innerWidth),
    headerOk,
    cardInfoOk:hitOk(cardInfo),
    movingNormal,movingOff,flybyOff,
    contrasts:{textOnBg:ratio(text,bg),textOnElev:ratio(text,bgElev),mutedOnElev:ratio(muted,bgElev),mutedOnCard:ratio(muted,cardBg),accentOnElev:ratio(accent,bgElev),dangerOnElev:ratio(danger,bgElev)}
   });
  }
  document.documentElement.dataset.theme='classic';document.body.dataset.theme='classic';
  window.GameShelfSeasons?.setTheme('classic',()=>animationSpeed);await pause(30);
  result.cleaned=document.querySelectorAll('.gs-season-canvas,.gs-winter-strand').length===0&&!GameShelfSeasons.moving;
 `,{width:1280,height:900,live:true,motion:1});
 for(const t of r.themes){
  assert.equal(t.canvasOk,true,JSON.stringify(t));
  assert.equal(t.strandOk,true,JSON.stringify(t));
  assert.equal(t.overflowX,0,JSON.stringify(t));
  assert.equal(t.headerOk,true,JSON.stringify(t));
  assert.equal(t.cardInfoOk,true,JSON.stringify(t));
  assert.equal(t.movingNormal,true,JSON.stringify(t));
  assert.equal(t.movingOff,false,JSON.stringify(t));
  assert.equal(t.flybyOff,false,JSON.stringify(t));
  for(const [k,v] of Object.entries(t.contrasts))assert.ok(v>=4.5,`${t.theme}.${k}=${v}`);
 }
 assert.equal(r.cleaned,true);

 for(const [width,height,scale] of [[667,375,1],[568,320,1],[640,360,1.25]]){
  const vp=fullUI(`
   window.libraryViewGames=Array.from({length:4},(_,i)=>({id:'g'+i,name:'Game '+(i+1),hasCover:false,favorite:i===0,path:'/library/G'+i,fileCount:1,sizeBytes:1024}));
   await loadGames();await pause(60);
   dynamicScale=false;uiScale=${scale};applyUIScale();
   document.documentElement.dataset.theme='winter';document.body.dataset.theme='winter';
   window.GameShelfSeasons?.setTheme('winter',()=>animationSpeed);await pause(40);
   $('random-game').click();await pause(80);
   const inView=el=>{const b=el.getBoundingClientRect();return b.left>=-1&&b.right<=innerWidth+1&&b.top>=-1&&b.bottom<=innerHeight+1;};
   result.spotlightOk=['roll-options','reroll-game','return-library'].every(id=>inView($(id)));
   $('roll-options').click();await pause(60);
   result.rollPanelOk=inView($('roll-panel'))&&$('roll-panel').scrollWidth<=$('roll-panel').clientWidth+2;
   $('return-library').click();await pause(40);
   result.pageOverflowX=Math.max(0,document.documentElement.scrollWidth-innerWidth);
  `,{width,height,withProfiles:true,configured:false,live:true,motion:0});
  assert.equal(vp.spotlightOk,true,JSON.stringify({width,height,scale,vp}));
  assert.equal(vp.rollPanelOk,true,JSON.stringify({width,height,scale,vp}));
  assert.ok(vp.pageOverflowX<=1,JSON.stringify({width,height,scale,vp}));
 }
});

test('Role Editor keeps Downloads and Save reachable at short landscape scales and desktop',()=>{
 for(const [width,height,scale] of [[667,375,1],[568,320,1],[640,360,1.25],[640,360,1.5],[1280,900,1]]){
  const vp=fullUI(`
   dynamicScale=false;uiScale=${scale};applyUIScale();
   document.documentElement.dataset.theme='winter';document.body.dataset.theme='winter';
   window.GameShelfSeasons?.setTheme('winter',()=>animationSpeed);await pause(40);
   await GameShelfProfiles.open();await waitForUI(()=>$('profiles-dialog').open,'profiles');
   $('roles-manage').click();await waitForUI(()=>$('roles-manager-dialog').open,'roles');
   $('role-add').click();await waitForUI(()=>$('role-editor-dialog').open,'role editor');
   const re=$('role-editor-dialog');
   result.roleOverflowY=getComputedStyle(re).overflowY;
   const rules=$('role-rules'),columns=rules.querySelector('.gs-role-columns');
   const reachable=el=>{
    el.scrollIntoView({block:'center'});
    const b=el.getBoundingClientRect();
    return b.left>=-1&&b.right<=innerWidth+1&&b.top>=-1&&b.bottom<=innerHeight+1&&
     el.contains(document.elementFromPoint(b.left+b.width/2,b.top+b.height/2));
   };
   result.downloadsHit=reachable(rules.querySelector('[aria-label="Show Downloads controls"]'));
   result.rulesFit=rules.scrollWidth<=rules.clientWidth&&re.scrollWidth<=re.clientWidth;
   result.columns=getComputedStyle(columns).display;
   result.sticky=Math.abs(columns.getBoundingClientRect().top-rules.getBoundingClientRect().top)<=1;
   result.roleSaveHit=reachable($('role-editor-save'));
   result.pageOverflowX=Math.max(0,document.documentElement.scrollWidth-innerWidth);
  `,{width,height,withProfiles:true,configured:false,live:true,motion:0});
  assert.equal(vp.roleOverflowY,'auto',JSON.stringify({width,height,scale,vp}));
  assert.equal(vp.rulesFit,true,JSON.stringify({width,height,scale,vp}));
  assert.equal(vp.downloadsHit,true,JSON.stringify({width,height,scale,vp}));
  if(scale===1.5)assert.equal(vp.columns,'none');
  if(width===1280){assert.equal(vp.columns,'grid');assert.equal(vp.sticky,true);}
  assert.equal(vp.roleSaveHit,true,JSON.stringify({width,height,scale,vp}));
  assert.ok(vp.pageOverflowX<=1,JSON.stringify({width,height,scale,vp}));
 }
});

test('nested dialog Escape closes only the topmost modal and restores focus one level at a time across motion modes',()=>{
 for(const motion of [0,1]){
  const r=fullUI(`
   profileState.profiles=[{id:'p1',nickname:'Jamie',roles:['child'],pinRequired:true,hasSavedPIN:true,allLibraries:true,allGames:true}];
   await GameShelfProfiles.open();
   await waitForUI(()=>$('profiles-dialog').open,'profiles');
   $('roles-manage').focus();$('roles-manage').click();
   await waitForUI(()=>$('roles-manager-dialog').open,'roles');
   $('role-add').focus();$('role-add').click();
   await waitForUI(()=>$('role-editor-dialog').open,'role editor');
   const mode=$('role-rules').querySelector('.gs-role-mode');
   mode.value='disable';mode.dispatchEvent(new Event('change',{bubbles:true}));
   const tpl=$('role-template');
   tpl.focus();tpl.value='adult';tpl.dispatchEvent(new Event('change',{bubbles:true}));
   await waitForUI(()=>$('role-template-confirm-dialog').open,'template confirm');
   await waitForClose($('role-template-confirm-dialog'),()=>document.activeElement.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true,cancelable:true})),'template confirm closed');
   result.afterTplEsc={confirmOpen:$('role-template-confirm-dialog').open,editorOpen:$('role-editor-dialog').open,rolesOpen:$('roles-manager-dialog').open,profilesOpen:$('profiles-dialog').open,focus:document.activeElement?.id,tplReverted:tpl.value};
   await waitForClose($('role-editor-dialog'),()=>document.activeElement.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true,cancelable:true})),'role editor closed');
   result.afterRoleEsc={editorOpen:$('role-editor-dialog').open,rolesOpen:$('roles-manager-dialog').open,focus:document.activeElement?.id};
   await waitForClose($('roles-manager-dialog'),()=>$('roles-manager-close').click(),'roles manager closed');
   const remBtn=$('profiles-list').querySelector('[aria-label="Remove Jamie"]');
   remBtn.focus();remBtn.click();
   await waitForUI(()=>$('profile-remove-dialog').open,'remove dialog');
   await waitForClose($('profile-remove-dialog'),()=>document.activeElement.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true,cancelable:true})),'remove dialog closed');
   result.afterRemEsc={removeOpen:$('profile-remove-dialog').open,profilesOpen:$('profiles-dialog').open,focus:document.activeElement?.getAttribute?.('aria-label')||document.activeElement?.id};
  `,{withProfiles:true,configured:false,live:true,motion});
  assert.deepEqual(r.afterTplEsc,{confirmOpen:false,editorOpen:true,rolesOpen:true,profilesOpen:true,focus:'role-template',tplReverted:'child'},`motion=${motion}`);
  assert.deepEqual(r.afterRoleEsc,{editorOpen:false,rolesOpen:true,focus:'role-add'},`motion=${motion}`);
  assert.deepEqual(r.afterRemEsc,{removeOpen:false,profilesOpen:true,focus:'Remove Jamie'},`motion=${motion}`);
 }
});

test('header Settings entry switches cleanly by Family Profiles mode, honors Settings permissions and PIN gates, and survives mode toggles (#241)',()=>{
 // 1. Family Profiles disabled -> standalone Settings cog visible, profile switcher hidden.
 const off=fullUI(`
  result.cogVisible=!$('build-info').hidden&&getComputedStyle($('build-info')).display!=='none';
  result.switcherHidden=$('profile-switcher').hidden&&getComputedStyle($('profile-switcher')).display==='none';
  $('build-info').focus();$('build-info').click();
  await waitForUI(()=>$('settings-dialog').open,'settings from standalone cog');
  result.opened=$('settings-dialog').open;
  await waitForClose($('settings-dialog'),()=>$('settings-close').click(),'settings closed');
  result.returnFocus=document.activeElement?.id;
 `,{withProfiles:true,profilesEnabled:false,configured:false,live:true});
 assert.deepEqual(off,{cogVisible:true,switcherHidden:true,opened:true,returnFocus:'build-info'});

 // 2. Family Profiles enabled + Adult with PIN-gated Settings (no session PIN) -> cog removed, profile menu Settings enforces PIN gate & focus return.
 const gated=fullUI(`
  const loads=Number(sessionStorage.getItem('gs-test-settings-gated-loads')||'0')+1;
  sessionStorage.setItem('gs-test-settings-gated-loads',String(loads));
  profileState.profiles=[{id:'adult',nickname:'Alex',avatar:'builtin:star-pilot',roles:['adult'],pinRequired:true,hasSavedPIN:true,allLibraries:true,allGames:true,preferences:{}}];
  profileState.active=profileState.profiles[0];
  sessionStorage.setItem('gameshelf:profile-context','adult');
  localStorage.setItem('gameshelf:active-profile','adult');
  await GameShelfProfiles.initialize(true);
  result.cogHidden=$('build-info').hidden&&getComputedStyle($('build-info')).display==='none';
  result.switcherVisible=!$('profile-switcher').hidden;
  $('profile-switcher').click();
  await waitForUI(()=>!$('profile-menu').classList.contains('hidden'),'profile menu open');
  const item=$('profile-menu-settings');
  result.menuItem={hidden:item.hidden,label:item.textContent.trim(),hasIcon:Boolean(item.querySelector('svg')),role:item.getAttribute('role')};
  item.click();
  await waitForUI(()=>$('pin-dialog').open&&$('profile-menu').classList.contains('hidden'),'Settings PIN prompt');
  result.pinPrompted=$('pin-dialog').open&&!$('settings-dialog').open;
  await waitForClose($('pin-dialog'),()=>$('pin-cancel').click(),'PIN cancelled');
  result.cancelFocus=document.activeElement?.id;
  result.stillClosed=!$('settings-dialog').open;
  $('profile-switcher').click();
  await waitForUI(()=>!$('profile-menu').classList.contains('hidden'),'profile menu reopened');
  $('profile-menu-settings').click();
  await waitForUI(()=>$('pin-dialog').open,'Settings PIN prompt 2');
  $('pin-entry').value='7392';
  $('pin-form').requestSubmit();
  await waitForUI(()=>$('settings-dialog').open&&!$('pin-dialog').open,'Settings opened after PIN');
  result.openedAfterPin=$('settings-dialog').open;
  await waitForClose($('settings-dialog'),()=>$('settings-close').click(),'Settings closed');
  result.returnFocus=document.activeElement?.id;
  // Transition Family Profiles disabled -> standalone cog returns, profile switcher hides.
  profileState.enabled=false;profileState.active=null;
  await GameShelfProfiles.initialize(true);
  result.afterDisable={cogVisible:!$('build-info').hidden&&getComputedStyle($('build-info')).display!=='none',switcherHidden:$('profile-switcher').hidden,menuHidden:$('profile-menu').classList.contains('hidden')};
  // Restore the profile context cleared on disable before re-enabling.
  profileState.enabled=true;profileState.active=profileState.profiles[0];
  sessionStorage.setItem('gameshelf:profile-context','adult');
  localStorage.setItem('gameshelf:active-profile','adult');
  const reenableReady=await GameShelfProfiles.initialize(true);
  result.afterReenable={cogHidden:$('build-info').hidden&&getComputedStyle($('build-info')).display==='none',switcherVisible:!$('profile-switcher').hidden,ready:reenableReady,loads};
 `,{withProfiles:true,profilesEnabled:true,configured:true,rules:{settings:{mode:'pin'},advanced:{mode:'guardian'}},live:true});
 assert.equal(gated.cogHidden,true);
 assert.equal(gated.switcherVisible,true);
 assert.deepEqual(gated.menuItem,{hidden:false,label:'Settings',hasIcon:true,role:'menuitem'});
 assert.equal(gated.pinPrompted,true);
 assert.equal(gated.cancelFocus,'profile-switcher');
 assert.equal(gated.stillClosed,true);
 assert.equal(gated.openedAfterPin,true);
 assert.equal(gated.returnFocus,'profile-switcher');
 assert.deepEqual(gated.afterDisable,{cogVisible:true,switcherHidden:true,menuHidden:true});
 assert.deepEqual(gated.afterReenable,{cogHidden:true,switcherVisible:true,ready:true,loads:1});

 // 3. Family Profiles enabled + profile with session PIN proof opens settings:pin without repeat PIN, while Child (disabled/hidden) hides Settings completely.
 const sessionAndChild=fullUI(`
  profileState.profiles=[
   {id:'adult',nickname:'Alex',roles:['adult'],pinRequired:true,hasSavedPIN:true,allLibraries:true,allGames:true,preferences:{}},
   {id:'child',nickname:'Jamie',roles:['child'],pinRequired:false,allLibraries:true,allGames:true,preferences:{}}
  ];
  profileState.active=profileState.profiles[0];
  sessionStorage.setItem('gameshelf:profile-context','adult');
  localStorage.setItem('gameshelf:active-profile','adult');
  accessState.sessionPIN=true;
  await GameShelfAccess.refresh();
  await GameShelfProfiles.initialize(true);
  $('profile-switcher').click();
  await waitForUI(()=>!$('profile-menu').classList.contains('hidden'),'adult menu');
  $('profile-menu-settings').click();
  await waitForUI(()=>$('settings-dialog').open,'settings via session PIN');
  result.sessionOpenedNoPrompt=$('settings-dialog').open&&!$('pin-dialog').open;
  await waitForClose($('settings-dialog'),()=>$('settings-close').click(),'adult settings closed');
  // Switch to Child with Settings disabled & hidden.
  accessState.sessionPIN=false;
  accessState.policy.rules={settings:{mode:'disable',hidden:true}};
  profileState.active=profileState.profiles[1];
  sessionStorage.setItem('gameshelf:profile-context','child');
  localStorage.setItem('gameshelf:active-profile','child');
  await GameShelfAccess.refresh();
  await GameShelfProfiles.initialize(true);
  $('profile-switcher').click();
  await waitForUI(()=>!$('profile-menu').classList.contains('hidden'),'child menu');
  result.childHidden={cogHidden:$('build-info').hidden,itemHidden:$('profile-menu-settings').hidden,visibleIds:[...$('profile-menu').querySelectorAll('[role="menuitem"]')].filter(n=>!n.hidden).map(n=>n.id)};
  // Also check settings disabled with hidden:false -> still hidden from profile menu and blocked from opening.
  accessState.policy.rules={settings:{mode:'disable',hidden:false}};
  await GameShelfAccess.refresh();
  result.disabledNotHidden=$('profile-menu-settings').hidden;
  await window.GameShelfOpenSettings?.($('profile-switcher'));
  result.blockedDirectOpen=!$('settings-dialog').open;
 `,{withProfiles:true,profilesEnabled:true,configured:true,rules:{settings:{mode:'pin'}},live:true});
 assert.equal(sessionAndChild.sessionOpenedNoPrompt,true);
 assert.deepEqual(sessionAndChild.childHidden,{cogHidden:true,itemHidden:true,visibleIds:['profile-menu-preferences','profile-menu-switch','profile-menu-logout']});
 assert.equal(sessionAndChild.disabledNotHidden,true);
 assert.equal(sessionAndChild.blockedDirectOpen,true);
});

test('header menus coordinate single-chain dismissal, allow page scrolling, and stay anchored across viewports and motion settings (#241)',()=>{
 for(const [width,height,motion] of [[1280,720,0],[390,640,1.1],[320,568,0]]){
  const r=fullUI(`
   window.libraryViewSources=[{id:'family',name:'Family Games',state:'healthy',games:12},{id:'archive',name:'Archive Games',state:'healthy',games:12}];
   window.libraryViewGames=Array.from({length:24},(_,i)=>({id:'g-'+i,name:'Scrollable Game '+i,libraryID:i%2?'archive':'family',hasCover:false,favorite:false,fileCount:2,sizeBytes:1048576}));
   profileState.profiles=[{id:'adult',nickname:'Alex',avatar:'builtin:star-pilot',roles:['adult'],pinRequired:false,allLibraries:true,allGames:true,preferences:{}}];
   profileState.active=profileState.profiles[0];
   sessionStorage.setItem('gameshelf:profile-context','adult');
   localStorage.setItem('gameshelf:active-profile','adult');
   await loadGames();await GameShelfLibraryView.refresh();await GameShelfProfiles.initialize(true);
   const isOpen=id=>!$(id).classList.contains('hidden');
   // 1. Open profile menu, then click Sort by -> profile menu closes, Sort by opens (never both open).
   $('profile-switcher').click();
   await waitForUI(()=>isOpen('profile-menu'),'profile menu open');
   $('sort-button').click();
   await waitForUI(()=>isOpen('sort-menu'),'sort menu open');
   result.sortDismissedProfile=!isOpen('profile-menu')&&isOpen('sort-menu');
   // 2. Expand Library sources inside Sort by (intentional nested nav stays open), then click Profile -> entire Sort by + Library chain closes.
   $('library-view').click();
   result.nestedStayedOpen=isOpen('sort-menu')&&!$('library-menu').hidden;
   $('profile-switcher').click();
   await waitForUI(()=>isOpen('profile-menu'),'profile menu reopened');
   result.profileDismissedSort=!isOpen('sort-menu')&&$('library-menu').hidden&&isOpen('profile-menu');
   // 3. Clicking an unrelated toolbar button dismisses open menu AND executes the button's action.
   const viewBefore=currentView;
   $('view-toggle').click();
   result.viewActionDismissed=!isOpen('profile-menu')&&currentView!==viewBefore;
   // 4. Dragging starting inside a menu and releasing outside does NOT dismiss; genuine outside click DOES dismiss without stealing focus.
   $('sort-button').click();
   await waitForUI(()=>isOpen('sort-menu'),'sort menu for drag');
   const sortItem=$('sort-menu').querySelector('[data-sort="az"]');
   sortItem.dispatchEvent(new PointerEvent('pointerdown',{bubbles:true,clientX:10,clientY:10}));
   document.body.dispatchEvent(new MouseEvent('click',{bubbles:true,detail:1,clientX:2,clientY:2}));
   result.dragKeptOpen=isOpen('sort-menu');
   document.body.dispatchEvent(new PointerEvent('pointerdown',{bubbles:true,clientX:2,clientY:2}));
   document.body.dispatchEvent(new MouseEvent('click',{bubbles:true,detail:1,clientX:2,clientY:2}));
   result.outsideClosed=!isOpen('sort-menu')&&document.activeElement!==$('sort-button');
   // 5. Scrolling works while Sort by (including expanded Library) and Profile menus are open, with no overflow:hidden lock or detached overlay.
   $('sort-button').click();$('library-view').click();
   await pause(${motion?220:40});
   result.sortOverflow=[getComputedStyle(document.documentElement).overflow,getComputedStyle(document.body).overflow];
   window.scrollTo(0,320);
   window.dispatchEvent(new Event('scroll'));
   await pause(40);
   const sortBtnRect=$('sort-button').getBoundingClientRect(),sortRect=$('sort-menu').getBoundingClientRect();
   result.sortScrolled={y:Math.round(window.scrollY),stillOpen:isOpen('sort-menu'),anchored:Math.abs(sortRect.top-(sortBtnRect.bottom+8))<=2,inViewport:sortRect.left>=-1&&sortRect.right<=innerWidth+1&&sortRect.bottom<=innerHeight+1};
   $('profile-switcher').click();
   await pause(${motion?220:40});
   result.profileOverflow=[getComputedStyle(document.documentElement).overflow,getComputedStyle(document.body).overflow];
   window.scrollTo(0,120);
   window.dispatchEvent(new Event('scroll'));
   await pause(40);
   const swRect=$('profile-switcher').getBoundingClientRect(),profRect=$('profile-menu').getBoundingClientRect();
   result.profileScrolled={y:Math.round(window.scrollY),stillOpen:isOpen('profile-menu'),anchored:Math.abs(profRect.top-(swRect.bottom+8))<=2,inViewport:profRect.left>=-1&&profRect.right<=innerWidth+1&&profRect.bottom<=innerHeight+1};
   // 6. Repeated open/close leaves no stale menus or scroll locks.
   for(let i=0;i<3;i++){$('sort-button').click();$('profile-switcher').click();}
   document.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true,cancelable:true}));
   result.cleanAfterRepeat=!isOpen('sort-menu')&&!isOpen('profile-menu')&&getComputedStyle(document.documentElement).overflow!=='hidden';
  `,{width,height,motion,withProfiles:true,profilesEnabled:true,configured:false,live:true});
  assert.equal(r.sortDismissedProfile,true,`${width}x${height}`);
  assert.equal(r.nestedStayedOpen,true,`${width}x${height}`);
  assert.equal(r.profileDismissedSort,true,`${width}x${height}`);
  assert.equal(r.viewActionDismissed,true,`${width}x${height}`);
  assert.equal(r.dragKeptOpen,true,`${width}x${height}`);
  assert.equal(r.outsideClosed,true,`${width}x${height}`);
  assert.notEqual(r.sortOverflow[0],'hidden',`${width}x${height}`);
  assert.notEqual(r.sortOverflow[1],'hidden',`${width}x${height}`);
  assert.ok(r.sortScrolled.y>0,JSON.stringify({width,height,sortScrolled:r.sortScrolled}));
  assert.equal(r.sortScrolled.stillOpen,true,JSON.stringify({width,height,sortScrolled:r.sortScrolled}));
  assert.equal(r.sortScrolled.anchored,true,JSON.stringify({width,height,sortScrolled:r.sortScrolled}));
  assert.equal(r.sortScrolled.inViewport,true,JSON.stringify({width,height,sortScrolled:r.sortScrolled}));
  assert.notEqual(r.profileOverflow[0],'hidden',`${width}x${height}`);
  assert.notEqual(r.profileOverflow[1],'hidden',`${width}x${height}`);
  assert.ok(r.profileScrolled.y!==r.sortScrolled.y,JSON.stringify({width,height,sortScrolled:r.sortScrolled,profileScrolled:r.profileScrolled}));
  assert.equal(r.profileScrolled.stillOpen,true,JSON.stringify({width,height,profileScrolled:r.profileScrolled}));
  assert.equal(r.profileScrolled.anchored,true,JSON.stringify({width,height,profileScrolled:r.profileScrolled}));
  assert.equal(r.profileScrolled.inViewport,true,JSON.stringify({width,height,profileScrolled:r.profileScrolled}));
  assert.equal(r.cleanAfterRepeat,true,`${width}x${height}`);
 }
});

test('game cards, profile tiles, and comparable major boxes use softened hover and selected outlines across themes (#243)',()=>{
 const themes=['classic','light','dark','retro','neon','cartridge','cosmos','ion','rose','midnight','lattice','rain','storm','autumn','spring','summer','winter'];
 const r=fullUI(`
  profileState.enabled=true;
  profileState.profiles=[
   {id:'g1',nickname:'Pat',avatar:'builtin:ember-knight',usesGuardianPIN:true,guardianID:'guardian-1',roles:['administrator'],pinRequired:false},
   {id:'p1',nickname:'Jamie',avatar:'builtin:star-pilot',roles:['child'],pinRequired:false}
  ];
  profileState.active=profileState.profiles[0];
  sessionStorage.setItem('gameshelf:profile-context','g1');
  localStorage.setItem('gameshelf:active-profile','g1');
  await GameShelfProfiles.initialize(true);
  await waitForUI(()=>document.querySelectorAll('.gs-card').length>=1,'library card');
  const grid=$('games-container'),card=grid.querySelector('.gs-card');
  const root=document.documentElement;
  result.palettes=[];
  for(const theme of ${JSON.stringify(themes)}){
   root.dataset.theme=theme;
   const rootCS=getComputedStyle(root);
   const defaultBorder=getComputedStyle(card).borderTopColor;
   card.classList.add('gs-random-selected');
   const selCS=getComputedStyle(card);
   const selShadow=selCS.boxShadow,selBorder=selCS.borderTopColor;
   card.classList.remove('gs-random-selected');
   // Focus an action inside card to exercise :focus-within hover/focus treatment
   const infoBtn=card.querySelector('.gs-card-info');
   infoBtn.focus();
   const focusWithinCS=getComputedStyle(card);
   const focusWithinShadow=focusWithinCS.boxShadow,focusWithinBorder=focusWithinCS.borderTopColor;
   infoBtn.blur();
   // Also verify list view selected shadow
   grid.classList.add('list-view');
   card.classList.add('gs-random-selected');
   const listSelShadow=getComputedStyle(card).boxShadow;
   card.classList.remove('gs-random-selected');
   grid.classList.remove('list-view');
   result.palettes.push({
    theme,
    hasTokens:Boolean(rootCS.getPropertyValue('--hover-border').trim()&&rootCS.getPropertyValue('--selection-border').trim()&&rootCS.getPropertyValue('--hover-ring').trim()&&rootCS.getPropertyValue('--selection-ring').trim()),
    defaultBorder,selBorder,focusWithinBorder,
    selSoftBlur:/\\d+px\\s+\\d+px\\s+[1-9]\\d*px/.test(selShadow),
    focusSoftBlur:/\\d+px\\s+\\d+px\\s+[1-9]\\d*px/.test(focusWithinShadow),
    listSoftBlur:/\\d+px\\s+\\d+px\\s+[1-9]\\d*px/.test(listSelShadow),
    hoverDistinctFromSelected:selShadow!==focusWithinShadow
   });
  }
  root.dataset.theme='classic';
  // Check Whose shelf? profile picker tiles keep zero horizontal overflow with halo padding
  $('profile-switcher').click();
  await waitForUI(()=>!$('profile-menu').classList.contains('hidden'),'menu');
  $('profile-menu-switch').click();
  await waitForUI(()=>$('profile-picker').open,'picker');
  const pickerDlg=$('profile-picker'),pickerList=$('profile-picker-list'),tile=pickerList.querySelector('.gs-profile-tile');
  document.body.classList.remove('gs-no-animations');
  const tileTransition=getComputedStyle(tile).transitionProperty;
  document.body.classList.add('gs-no-animations');
  tile.focus();
  result.picker={
   listOverflowX:Math.max(0,Math.round(pickerList.scrollWidth-pickerList.clientWidth)),
   dlgOverflowX:Math.max(0,Math.round(pickerDlg.scrollWidth-pickerDlg.clientWidth)),
   tileTransition
  };
  $('profile-picker-close').click();
  await waitForUI(()=>!$('profile-picker').open,'picker closed');
  // Check Role choice cards and Avatar picker options have softened selection ring + non-color checkmark
  await GameShelfProfiles.open();
  await waitForUI(()=>$('profiles-dialog').open,'profiles');
  $('profiles-list').querySelector('[aria-label="Edit Jamie"]').click();
  await waitForUI(()=>$('profile-editor-dialog').open,'edit profile');
  const checkedChoice=$('profile-role-choices').querySelector('.gs-profile-choice:has(input:checked)');
  const choiceCS=getComputedStyle(checkedChoice),choiceAfter=getComputedStyle(checkedChoice,'::after');
  result.roleChoice={
   hasSoftRing:/\\d+px\\s+\\d+px\\s+[1-9]\\d*px/.test(choiceCS.boxShadow),
   hasCheckmark:choiceAfter.content.includes('✓')
  };
  $('profile-photo').click();
  await waitForUI(()=>$('avatar-dialog').open,'avatar dialog');
  const pressedAvatar=$('avatar-options').querySelector('.gs-avatar-option[aria-pressed="true"]')||$('avatar-options').querySelector('.gs-avatar-option');
  if(pressedAvatar.getAttribute('aria-pressed')!=='true')pressedAvatar.click();
  const avCS=getComputedStyle(pressedAvatar),avAfter=getComputedStyle(pressedAvatar,'::after');
  result.avatarOption={
   hasSoftRing:/\\d+px\\s+\\d+px\\s+[1-9]\\d*px/.test(avCS.boxShadow),
   hasCheckmark:avAfter.content.includes('✓')
  };
 `,{withProfiles:true,configured:false,live:true,motion:0});
 for(const p of r.palettes){
  assert.equal(p.hasTokens,true,JSON.stringify(p));
  assert.equal(p.selSoftBlur,true,JSON.stringify(p));
  assert.equal(p.focusSoftBlur,true,JSON.stringify(p));
  assert.equal(p.listSoftBlur,true,JSON.stringify(p));
  assert.equal(p.hoverDistinctFromSelected,true,JSON.stringify(p));
  assert.notEqual(p.selBorder,p.defaultBorder,JSON.stringify(p));
 }
 assert.ok(r.picker.listOverflowX<=1&&r.picker.dlgOverflowX<=1,JSON.stringify(r.picker));
 assert.equal(r.picker.tileTransition.includes('box-shadow'),true,JSON.stringify(r.picker));
 assert.equal(r.roleChoice.hasSoftRing,true,JSON.stringify(r.roleChoice));
 assert.equal(r.roleChoice.hasCheckmark,true,JSON.stringify(r.roleChoice));
 assert.equal(r.avatarOption.hasSoftRing,true,JSON.stringify(r.avatarOption));
 assert.equal(r.avatarOption.hasCheckmark,true,JSON.stringify(r.avatarOption));
});

test('release notes update popup respects all themes, viewports, UI scaling, scrolling, and focus recovery',()=>{
 const longNotes=[
  '## Changes',
  '',
  '- Redesigned settings, profile navigation, keyboard controls, and mobile layouts.',
  '- Keep `/data` on persistent storage so settings, profiles, and edited artwork survive updates.',
  '',
  '## Fixed',
  '',
  '- Restored `GAMESHELF_ADDR` so upgrades preserve custom listener addresses.',
  '- Fixed mobile grid, list, and dice-roll spacing across narrow viewports.',
  '',
  '## Added',
  '',
  ...Array.from({length:12},(_,i)=>`- Feature highlight ${i+1} with readable wrapping across narrow and wide layouts.`),
  '',
  '## Security',
  '',
  '- Added server-enforced profile permissions, Guardian approvals, and login rate limits.'
 ].join('\n');

 for(const [width,height,scales] of [[1280,900,[1,1.25,1.5]],[390,844,[1]],[320,640,[1]]]){
  const r=fullUI(`
   const notes=${JSON.stringify(longNotes)};
   result.opened=GameShelfReleaseNotes.open({version:'v2.2.0',channel:'stable',releaseNotes:notes,upgraded:true,previousVersion:'v2.1.3'});
   const dlg=$('release-notes-dialog'),body=$('release-notes-body'),closeBtn=$('release-notes-close'),dismiss=$('release-notes-dismiss'),link=$('release-notes-link'),heading=$('release-notes-title');
   result.subtitle=$('release-notes-subtitle').textContent;
   result.linkHref=link.href;
   result.linkVisible=!link.hidden;
   result.sections=body.querySelectorAll('.gs-release-notes-section').length;
   result.codes=body.querySelectorAll('code').length;
   result.initialFocus=document.activeElement?.id||'';
   result.checks=[];
   const themes=Array.from($('theme-select').options,o=>o.value).filter(t=>!['system','random'].includes(t));
   const scales=${JSON.stringify(scales)};
   for(const scale of scales){
    uiScale=scale;applyUIScale();
    for(const theme of (scale===1?themes:['classic','light','cartridge','winter'])){
     document.documentElement.dataset.theme=theme;
     await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
     const box=dlg.getBoundingClientRect(),bBox=body.getBoundingClientRect(),cBox=closeBtn.getBoundingClientRect(),dBox=dismiss.getBoundingClientRect(),hBox=heading.getBoundingClientRect(),lBox=link.getBoundingClientRect();
     const cs=getComputedStyle(dlg);
     result.checks.push({
      theme,scale,
      inViewport:box.left>=-1&&box.right<=innerWidth+1&&box.top>=-1&&box.bottom<=innerHeight+1,
      noHorizOverflow:dlg.scrollWidth<=dlg.clientWidth+1&&body.scrollWidth<=body.clientWidth+1,
      bodyScrollable:body.scrollHeight>body.clientHeight,
      footerBelowBody:dBox.top>=bBox.bottom-1,
      headingClearOfClose:hBox.right<=cBox.left+1,
      dismissSize:Math.min(dBox.width,dBox.height),
      linkHeight:lBox.height,
      bg:cs.backgroundColor,
      color:cs.color
     });
    }
   }
   // Preserves open state and scroll offset when switching themes mid-read.
   uiScale=1;applyUIScale();
   body.scrollTop=60;
   document.documentElement.dataset.theme='light';
   await pause(30);
   result.scrollKept=dlg.open&&body.scrollTop>=50;
   await waitForClose(dlg,()=>dismiss.click(),'release notes closed');
   result.persisted=localStorage.getItem('gameshelf:last-seen-version');
   result.returnFocus=document.activeElement?.id||'';
  `,{width,height,live:true,motion:0});

  assert.equal(r.opened,true);
  assert.equal(r.subtitle,"What's new in v2.2.0:");
  assert.equal(r.linkVisible,true);
  assert.equal(r.linkHref,'https://github.com/ShannonWetnight/GameShelf/releases/tag/v2.2.0');
  assert.equal(r.sections,4);
  assert.equal(r.codes,2);
  assert.equal(r.initialFocus,'release-notes-dismiss');
  assert.equal(r.scrollKept,true);
  assert.equal(r.persisted,'v2.2.0');
  assert.equal(r.returnFocus,'search-input');

  const classicCheck=r.checks.find(c=>c.theme==='classic'&&c.scale===1);
  const lightCheck=r.checks.find(c=>c.theme==='light'&&c.scale===1);
  assert.notEqual(classicCheck.bg,lightCheck.bg,'Release notes dialog must adopt active theme background');
  assert.notEqual(classicCheck.color,lightCheck.color,'Release notes dialog must adopt active theme text color');

  for(const c of r.checks){
   assert.equal(c.inViewport,true,JSON.stringify({width,height,c}));
   assert.equal(c.noHorizOverflow,true,JSON.stringify({width,height,c}));
   assert.equal(c.footerBelowBody,true,JSON.stringify({width,height,c}));
   assert.equal(c.headingClearOfClose,true,JSON.stringify({width,height,c}));
   if(width<=680){
    assert.ok(c.dismissSize>=44,JSON.stringify({width,c}));
    assert.ok(c.linkHeight>=44,JSON.stringify({width,c}));
   }
  }
 }
});
