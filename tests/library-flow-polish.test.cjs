const {test}=require('node:test');
const assert=require('node:assert/strict');
const {fullUI}=require('./browser-fixture.cjs');

for(const width of [320,390])test(`mobile shelf fills ${width}px without scrollbar gutters and remains scrollable`,()=>{
 const r=fullUI(`
  const grid=document.querySelector('.gs-grid'),card=grid.querySelector('.gs-card');
  for(let i=0;i<8;i++)grid.append(card.cloneNode(true));
  result.palettes=[];
  for(const theme of ['classic','light','dark','retro','neon','cartridge','cosmos','ion','rose','midnight','lattice','rain','storm','autumn','spring','summer','winter']){
   document.documentElement.dataset.theme=theme;
   result.palettes.push({theme,body:document.body.getBoundingClientRect().width,viewport:innerWidth,overflow:document.documentElement.scrollWidth>innerWidth,bar:getComputedStyle(document.documentElement).scrollbarWidth});
  }
  window.scrollTo(0,document.documentElement.scrollHeight);await pause();result.scrolled=window.scrollY>0;
 `,{width,live:true});
 for(const x of r.palettes){assert.equal(x.body,x.viewport,x.theme);assert.equal(x.overflow,false,x.theme);assert.equal(x.bar,'none',x.theme);}
 assert.equal(r.scrolled,true);
});

test('desktop keeps its scrollbar and stable gutter',()=>{
 const r=fullUI(`result.bar=getComputedStyle(document.documentElement).scrollbarWidth;result.gutter=getComputedStyle(document.documentElement).scrollbarGutter;`);
 assert.equal(r.bar,'auto');assert.equal(r.gutter,'stable');
});

test('nested library dialogs return focus to their invoking controls',()=>{
 const r=fullUI(`
  const info=document.querySelector('.gs-card-info');info.focus();info.click();await pause();
  const files=$('game-details-download-summary');files.focus();files.click();await pause();
  $('game-files-close').click();await pause(350);result.nested=document.activeElement.id;
  $('game-details-close').click();await pause(350);result.outer=document.activeElement===info;
 `,{live:true});
 assert.equal(r.nested,'game-details-download-summary');assert.equal(r.outer,true);
});

test('closing details after a saved cover focuses the replacement card',()=>{
 const r=fullUI(`
  const info=document.querySelector('.gs-card-info');info.focus();info.click();await pause();
  const game=gamesCache[0],old=cardMap.get(game.id),replacement=createGameCard(game);
  old.replaceWith(replacement);cardMap.set(game.id,replacement);
  $('game-details-close').click();await pause(350);
  result.restored=document.activeElement===replacement.querySelector('.gs-card-info');
 `,{live:true});
 assert.equal(r.restored,true);
});

for(const width of [320,390,1280])test(`library file targets and cover upload focus work in every palette at ${width}px`,()=>{
 const r=fullUI(`
  document.querySelector('.gs-card-info').click();$('edit-game-cover').click();await pause();
  $('cover-source-trigger').click();await pause();
  $('cover-editor-upload').focus();result.focus=getComputedStyle(document.querySelector('.gs-cover-preview-upload')).outlineStyle;
  result.editorOverflow=$('cover-editor-dialog').scrollWidth>$('cover-editor-dialog').clientWidth+1;
  $('cover-editor-cancel').click();await pause();
  window.mockGameFiles={'*':{files:[{path:'Install/a-long-example-name.txt',sizeBytes:41},{path:'a.zip',sizeBytes:1234567890}]}};
  $('game-details-download-summary').click();
  await waitForUI(()=>$('game-files-list').children.length===2,'game file actions');
  const [link,other]=$('game-files-list').querySelectorAll('a');
  const [name,size]=link.parentNode.querySelectorAll('span');
  link.focus();await pause(250);
  result.action=[link.getAttribute('aria-label'),!!link.querySelector('svg'),getComputedStyle(link).borderWidth,getComputedStyle(link).backgroundColor];
  result.themes=[];
  for(const theme of ['classic','light','dark','retro','neon','cartridge','cosmos','ion','rose','midnight','lattice','rain','storm','autumn','spring','summer','winter']){
   document.documentElement.dataset.theme=theme;const box=link.getBoundingClientRect();
   result.themes.push({theme,aligned:Math.abs(box.x-other.getBoundingClientRect().x)<1,w:box.width,h:box.height,visible:getComputedStyle(link).opacity,separate:name.getBoundingClientRect().right<=box.left+1&&box.right<=size.getBoundingClientRect().left+1,overflow:$('game-files-dialog').scrollWidth>$('game-files-dialog').clientWidth+1});
  }
 `,{width,live:true});
 assert.equal(r.focus,'solid');
 assert.equal(r.editorOverflow,false);
 assert.deepEqual(r.action,['Download Install/a-long-example-name.txt',true,'0px','rgba(0, 0, 0, 0)']);
 const target=width<700?44:28;
 for(const x of r.themes){assert.ok(x.aligned&&x.w>=target&&x.h>=target,JSON.stringify(x));assert.equal(x.visible,'1',x.theme);assert.equal(x.separate,true,x.theme);assert.equal(x.overflow,false,x.theme);}
});


for(const width of [320,390])test(`mobile list actions remain 44px, unclipped, and hit-testable across all 17 palettes at ${width}px`,()=>{
 const r=fullUI(`
  window.libraryViewGames=[
   {id:'g1',name:'Halo',hasCover:false,favorite:true,path:'/library/Halo',fileCount:2,sizeBytes:1024},
   {id:'g2',name:'SuperUltraLongUnbrokenGameTitleForWrappingAndOverflowTesting2026',hasCover:false,favorite:false,path:'/library/Long',fileCount:3,sizeBytes:2048}
  ];
  await loadGames();await pause(80);$('view-toggle').click();await pause(60);
  result.palettes=[];
  for(const theme of ['classic','light','dark','retro','neon','cartridge','cosmos','ion','rose','midnight','lattice','rain','storm','autumn','spring','summer','winter']){
   document.documentElement.dataset.theme=theme;
   const card=cardMap.get('g2'),cardR=card.getBoundingClientRect();
   const titleR=card.querySelector('.gs-card-title').getBoundingClientRect();
   const controls=['.gs-favorite-star','.gs-card-download','.gs-card-cart','.gs-card-info'].map(sel=>card.querySelector(sel));
   const boxes=controls.map(el=>{const b=el.getBoundingClientRect();const hit=document.elementFromPoint(b.left+b.width/2,b.top+b.height/2);return {w:b.width,h:b.height,inside:b.left>=cardR.left-1&&b.right<=cardR.right+1&&b.top>=cardR.top-1&&b.bottom<=cardR.bottom+1,hit:Boolean(hit&&el.contains(hit)),left:b.left,right:b.right};});
   const noOverlap=boxes.every((b,i)=>i===0||boxes[i-1].right<=b.left+1);
   result.palettes.push({theme,overflow:document.documentElement.scrollWidth>innerWidth,titleVisible:titleR.width>=100&&titleR.height>=14,minW:Math.min(...boxes.map(b=>b.w)),minH:Math.min(...boxes.map(b=>b.h)),allInside:boxes.every(b=>b.inside),allHit:boxes.every(b=>b.hit),noOverlap});
  }
 `,{width,height:844,live:true});
 for(const p of r.palettes){
  assert.equal(p.overflow,false,JSON.stringify(p));
  assert.equal(p.titleVisible,true,JSON.stringify(p));
  assert.ok(p.minW>=44&&p.minH>=44,JSON.stringify(p));
  assert.equal(p.allInside,true,JSON.stringify(p));
  assert.equal(p.allHit,true,JSON.stringify(p));
  assert.equal(p.noOverlap,true,JSON.stringify(p));
 }
});

test('spotlight playlist state and card replacements preserve playlist, spotlight, and details favorite labels',()=>{
 const r=fullUI(`
  window.libraryViewGames=[
   {id:'g1',name:'Aurora Circuit',hasCover:true,coverSource:'folder',favorite:false,path:'/library/Aurora',fileCount:3,sizeBytes:1048576},
   {id:'g2',name:'Beta Run',hasCover:false,favorite:false,path:'/library/Beta',fileCount:1,sizeBytes:512}
  ];
  const origFetch=window.fetch;
  window.fetch=async(input,opts)=>{
   const url=typeof input==='string'?input:input?.url||'';
   if(url.startsWith('/api/favorite/'))return new Response(JSON.stringify({favorite:true}),{status:200,headers:{'Content-Type':'application/json'}});
   if(url.startsWith('/api/game-title/'))return new Response(JSON.stringify({name:'Renamed Aurora'}),{status:200,headers:{'Content-Type':'application/json'}});
   if(url.startsWith('/api/metadata-reset/'))return new Response(JSON.stringify({id:'g1',name:'Aurora Circuit',hasCover:false,coverSource:'placeholder',favorite:false}),{status:200,headers:{'Content-Type':'application/json'}});
   return origFetch(input,opts);
  };
  await loadGames();await pause(60);
  toggleCart('g1');
  const realRandom=Math.random;Math.random=()=>0;suggestRandomGame();Math.random=realRandom;await pause(40);
  const sc=$('spotlight-cart');
  result.spotlightInitial={added:sc.classList.contains('is-added'),text:sc.textContent,aria:sc.getAttribute('aria-label'),tip:sc.dataset.tooltip,action:sc.dataset.accessAction};
  $('spotlight-info').click();await pause(40);
  const fav=$('game-details-favorite');
  fav.click();await pause(60);
  if($('favorite-order-dialog').open)$('favorite-order-dialog').close();
  result.favAfterAdd={text:fav.textContent,aria:fav.getAttribute('aria-label'),tip:fav.dataset.tooltip,action:fav.dataset.accessAction};
  $('game-title-input').value='Renamed Aurora';$('save-game-title').click();await pause(60);
  result.afterTitle={inCart:cardMap.get('g1').querySelector('.gs-card-cart').classList.contains('is-added'),spotlightSelected:cardMap.get('g1').classList.contains('gs-random-selected'),spotlightAria:$('spotlight-cart').getAttribute('aria-label')};
  $('reset-game-metadata').click();await pause(30);
  document.querySelector('#reset-metadata-options input[value="favorite"]').click();
  $('reset-metadata-next').click();await pause(30);$('reset-confirm-save').click();await pause(60);
  result.afterReset={inCart:cardMap.get('g1').querySelector('.gs-card-cart').classList.contains('is-added'),spotlightSelected:cardMap.get('g1').classList.contains('gs-random-selected'),favAria:fav.getAttribute('aria-label'),favTip:fav.dataset.tooltip,favAction:fav.dataset.accessAction};
 `,{live:true});
 assert.deepEqual(r.spotlightInitial,{added:true,text:'✓',aria:'Remove Aurora Circuit from Playlist',tip:'Remove from Playlist',action:'playlistRemove'});
 assert.deepEqual(r.favAfterAdd,{text:'★',aria:'Remove from favorites',tip:'Remove from favorites',action:'favoriteRemove'});
 assert.deepEqual(r.afterTitle,{inCart:true,spotlightSelected:true,spotlightAria:'Remove Renamed Aurora from Playlist'});
 assert.deepEqual(r.afterReset,{inCart:true,spotlightSelected:true,favAria:'Add to favorites',favTip:'Add to favorites',favAction:'favoriteAdd'});
});

test('global shortcuts ignore open modals and setup, sort Escape cleans up, and card keyboard focus and motion-off paths hold',()=>{
 const r=fullUI(`
  await loadGames();await pause(60);
  const cartBtn=document.querySelector('.gs-card-cart');
  cartBtn.focus();cartBtn.dispatchEvent(new MouseEvent('click',{bubbles:true,cancelable:true,detail:0}));await pause(30);
  result.keyboardKeptFocus=document.activeElement===cartBtn;
  $('sort-button').focus();$('sort-button').click();await pause(30);
  document.querySelector('#sort-menu button').focus();
  document.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true,cancelable:true}));await pause(30);
  result.sortEscape={hidden:$('sort-menu').classList.contains('hidden'),expanded:$('sort-button').getAttribute('aria-expanded'),activeClass:$('sort-button').classList.contains('gs-control-active'),bodyClass:document.body.classList.contains('gs-sort-open'),focus:$('sort-button')===document.activeElement};
  const realRandom=Math.random;Math.random=()=>0;suggestRandomGame();Math.random=realRandom;await pause(30);
  $('open-cart').click();await pause(30);
  const slashEv=new KeyboardEvent('keydown',{key:'/',bubbles:true,cancelable:true});document.dispatchEvent(slashEv);
  document.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true,cancelable:true}));
  result.modalGuard={slashPrevented:slashEv.defaultPrevented,spotlightIntact:suggestedGameId!==null};
  $('cart-close').click();await pause(30);
  const calls=[];window.scrollTo=opts=>calls.push(opts);
  $('scroll-to-top').hidden=false;$('scroll-to-top').click();
  result.scrollBehavior=calls.at(-1)?.behavior;
 `,{live:true,motion:0});
 assert.equal(r.keyboardKeptFocus,true);
 assert.deepEqual(r.sortEscape,{hidden:true,expanded:'false',activeClass:false,bodyClass:false,focus:true});
 assert.deepEqual(r.modalGuard,{slashPrevented:false,spotlightIntact:true});
 assert.equal(r.scrollBehavior,'auto');
});

for(const width of [320,390])test(`narrow touch targets hold at ${width}px for refresh, details cart, library filter, and setup`,()=>{
 const lib=fullUI(`
  window.libraryViewSources=[{id:'lib-a',name:'Local',state:'healthy',games:1},{id:'lib-b',name:'NAS',state:'healthy',games:1}];
  await loadGames();await pause(80);
  const box=el=>{const b=el.getBoundingClientRect();return {w:b.width,h:b.height};};
  result.refresh=box($('gs-refresh-trigger'));
  $('sort-button').click();
  result.librarySelect=box($('library-view'));
  $('library-view').click();
  result.libraryOption=box($('library-view-select').firstElementChild);
  $('sort-button').click();
  document.querySelector('.gs-card-info').click();await pause(40);
  result.detailsCart=box($('game-details-cart'));
  result.detailsFav=box($('game-details-favorite'));
  result.detailsDl=box($('game-details-download'));
 `,{width,height:844,live:true});
 for(const [name,b] of Object.entries(lib)){
  assert.ok(b.w>=44&&b.h>=44,`${width} ${name}: ${JSON.stringify(b)}`);
 }
 const setup=fullUI(`
  await pause(80);
  const box=el=>{const b=el.getBoundingClientRect();return {w:b.width,h:b.height};};
  result.importBtn=box($('setup-import'));result.nextBtn=box($('setup-next'));
  $('setup-next').click();await pause(40);
  result.backBtn=box($('setup-back'));result.saveBtn=box($('setup-save'));
  result.themeSelect=box($('setup-theme'));result.refreshSelect=box($('setup-refresh-preset'));
  result.familyBtn=box($('setup-family-profiles'));
  result.slashIgnored=(()=>{const ev=new KeyboardEvent('keydown',{key:'/',bubbles:true,cancelable:true});document.dispatchEvent(ev);return !ev.defaultPrevented;})();
 `,{width,height:844,setup:true,live:true});
 assert.equal(setup.slashIgnored,true);
 for(const [name,b] of Object.entries(setup)){
  if(name==='slashIgnored')continue;
  assert.ok(b.w>=44&&b.h>=44,`${width} setup ${name}: ${JSON.stringify(b)}`);
 }
});

test('offscreen main covers defer loading, missing covers use placeholder directly, and failed or replaced covers recover cleanly',()=>{
 const r=fullUI(`
  window.libraryViewGames=Array.from({length:48},(_,i)=>({
   id:'g'+String(i+1).padStart(2,'0'),
   name:'Archive '+String(i+1).padStart(2,'0'),
   hasCover:i%10!==4,
   favorite:false,
   path:'/library/Archive '+String(i+1).padStart(2,'0'),
   fileCount:2,
   sizeBytes:1024*(i+1)
  }));
  await loadGames();await pause(60);
  restartStageEnter($('library-stage'));result.motionOffStageEnter=$('library-stage').classList.contains('gs-home-enter');
  const cards=[...document.querySelectorAll('.gs-card')];
  const eagerCovered=cards.slice(0,16).filter(c=>!c.classList.contains('gs-no-cover'));
  const deferredCards=cards.slice(16);
  const noCoverCards=cards.filter(c=>c.classList.contains('gs-no-cover'));
  result.counts={total:cards.length,eagerCovered:eagerCovered.length,deferred:deferredCards.length,noCover:noCoverCards.length};
  result.eagerAllEager=eagerCovered.every(c=>c.querySelector('.gs-cover-image').loading==='eager'&&c.querySelector('.gs-cover-image').decoding==='async');
  result.deferredAllLazy=deferredCards.every(c=>c.querySelector('.gs-cover-image').loading==='lazy'&&c.querySelector('.gs-cover-image').decoding==='async');
  result.listImagesAllLazy=cards.every(c=>c.querySelector('.gs-list-image').loading==='lazy'&&c.querySelector('.gs-list-image').decoding==='async');
  result.noCoverUsesPlaceholder=noCoverCards.every(c=>c.querySelector('.gs-cover-image').getAttribute('src')==='/placeholder.png'&&c.querySelector('.gs-list-image').getAttribute('src')==='/placeholder.png');
  result.coveredUsesApi=cards.filter(c=>!c.classList.contains('gs-no-cover')).every(c=>c.querySelector('.gs-cover-image').getAttribute('src').startsWith('/covers/'));

  noCoverCards[0].querySelector('.gs-card-info').click();await pause(40);
  result.detailsMissingSrc=$('game-details-image').getAttribute('src');
  $('game-details-close').click();await pause(40);

  const target=eagerCovered[0],frame=target.querySelector('.gs-card-cover'),img=target.querySelector('.gs-cover-image');
  const heightBefore=Math.round(target.getBoundingClientRect().height);
  img.dispatchEvent(new Event('error'));
  result.errorMarked=frame.classList.contains('gs-cover-unavailable')&&!frame.style.getPropertyValue('--cover-image');
  const svg='data:image/svg+xml,'+encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="400" height="600"><rect width="100%" height="100%" fill="#28466b"/></svg>');
  await new Promise(resolve=>{img.addEventListener('load',resolve,{once:true});setCoverImage(img,frame,svg,'Archive 01');});
  result.recovered=!frame.classList.contains('gs-cover-unavailable')&&frame.dataset.coverShape==='poster'&&Boolean(frame.style.getPropertyValue('--cover-image'));
  result.heightStable=Math.round(target.getBoundingClientRect().height)===heightBefore;

  const deferredGame=gamesCache.find(g=>g.id==='g26');
  coverVersions.set(deferredGame.id,999);
  const replaced=replaceGameCard(deferredGame);
  result.replacedEager=replaced.querySelector('.gs-cover-image').loading==='eager';
  result.replacedSrc=replaced.querySelector('.gs-cover-image').getAttribute('src');
  deferredGame.hasCover=false;
  const replacedMissing=replaceGameCard(deferredGame);
  result.replacedMissingSrc=replacedMissing.querySelector('.gs-cover-image').getAttribute('src');
 `,{width:1280,height:800,live:true,motion:0});
 assert.deepEqual(r.counts,{total:48,eagerCovered:14,deferred:32,noCover:5});
 assert.equal(r.motionOffStageEnter,false);
 assert.equal(r.eagerAllEager,true);
 assert.equal(r.deferredAllLazy,true);
 assert.equal(r.listImagesAllLazy,true);
 assert.equal(r.noCoverUsesPlaceholder,true);
 assert.equal(r.coveredUsesApi,true);
 assert.equal(r.detailsMissingSrc,'/placeholder.png');
 assert.equal(r.errorMarked,true);
 assert.equal(r.recovered,true);
 assert.equal(r.heightStable,true);
 assert.equal(r.replacedEager,true);
 assert.equal(r.replacedSrc,'/covers/g26?v=999');
 assert.equal(r.replacedMissingSrc,'/placeholder.png');
});

test('view switches suppress spurious card transitions, scope motion-speed updates, and preserve keyboard and all-palette geometry',()=>{
 const r=fullUI(`
  window.libraryViewGames=Array.from({length:60},(_,i)=>({
   id:'v'+String(i+1).padStart(2,'0'),
   name:'Shelf '+String(i+1).padStart(2,'0'),
   hasCover:i%10!==5,
   favorite:i===0,
   path:'/library/Shelf '+String(i+1).padStart(2,'0'),
   fileCount:1,
   sizeBytes:2048*(i+1)
  }));
  let cardTransitionRuns=0,ambienceRefreshes=0,rainRefreshes=0;
  window.GameShelfAmbience={...(window.GameShelfAmbience||{}),refresh(){ambienceRefreshes++;},stopCovers(){}};
  window.GameShelfRain={...(window.GameShelfRain||{}),refreshBackground(){rainRefreshes++;},stopAll(){}};
  $('games-container').addEventListener('transitionrun',()=>{cardTransitionRuns++;},true);
  await loadGames();
  result.tileFillInitial=document.querySelectorAll('.gs-card.gs-tile-fill').length;
  await pause(600);
  result.tileFillAfterAnim=document.querySelectorAll('.gs-card.gs-tile-fill').length;

  const toggle=$('view-toggle');
  toggle.focus();
  const refBefore=ambienceRefreshes+rainRefreshes;
  toggle.click();
  result.switchingClassSet=$('games-container').classList.contains('gs-view-switching');
  result.stageEnterNormal=$('library-stage').classList.contains('gs-home-enter');
  await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
  await pause(350);
  result.switchingCleaned=!$('games-container').classList.contains('gs-view-switching');
  result.stageEnterCleaned=!$('library-stage').classList.contains('gs-home-enter');
  result.listViewActive=$('games-container').classList.contains('list-view');
  result.focusKeptList=document.activeElement===toggle;
  const listSwitchTransitions=cardTransitionRuns;

  toggle.click();
  await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
  await pause(350);
  result.gridViewRestored=!$('games-container').classList.contains('list-view');
  result.focusKeptGrid=document.activeElement===toggle;
  result.cardTransitionRuns=listSwitchTransitions+cardTransitionRuns;
  result.backgroundRefreshesDuringSwitch=(ambienceRefreshes+rainRefreshes)-refBefore;

  result.gridPalettes=[];
  for(const theme of ['classic','light','dark','retro','neon','cartridge','cosmos','ion','rose','midnight','lattice','rain','storm','autumn','spring','summer','winter']){
   document.documentElement.dataset.theme=theme;
   const box=document.querySelector('.gs-card').getBoundingClientRect();
   result.gridPalettes.push({theme,w:Math.round(box.width),h:Math.round(box.height)});
  }
  toggle.click();await pause(60);
  result.listPalettes=[];
  for(const theme of ['classic','light','dark','retro','neon','cartridge','cosmos','ion','rose','midnight','lattice','rain','storm','autumn','spring','summer','winter']){
   document.documentElement.dataset.theme=theme;
   result.listPalettes.push({theme,h:Math.round(document.querySelector('.gs-card').getBoundingClientRect().height)});
  }
  document.documentElement.dataset.theme='classic';
  toggle.click();await pause(60);

  const speed=$('animation-speed');speed.value='0';speed.dispatchEvent(new Event('change'));
  toggle.click();await pause(40);
  result.motionOffSwitched=$('games-container').classList.contains('list-view')&&!$('library-stage').classList.contains('gs-home-enter');
 `,{width:1280,height:800,live:true,motion:1.1});
 assert.equal(r.tileFillInitial,16);
 assert.equal(r.tileFillAfterAnim,0);
 assert.equal(r.switchingClassSet,true);
 assert.equal(r.stageEnterNormal,true);
 assert.equal(r.switchingCleaned,true);
 assert.equal(r.stageEnterCleaned,true);
 assert.equal(r.listViewActive,true);
 assert.equal(r.focusKeptList,true);
 assert.equal(r.gridViewRestored,true);
 assert.equal(r.focusKeptGrid,true);
 assert.equal(r.cardTransitionRuns,0);
 assert.equal(r.backgroundRefreshesDuringSwitch,0);
 for(const p of r.listPalettes)assert.equal(p.h,72,JSON.stringify(p));
 for(const p of r.gridPalettes)assert.ok(p.w>=250&&Math.abs(p.h-Math.round(p.w*1.5))<=4,JSON.stringify(p));
 assert.equal(r.motionOffSwitched,true);
});

test('pointer dismissal releases card highlights while keyboard dismissal restores focus',()=>{
 const r=fullUI(`
  const card=document.querySelector('.gs-card'),info=card.querySelector('.gs-card-info');
  const pointer=el=>el.dispatchEvent(new MouseEvent('click',{bubbles:true,cancelable:true,detail:1}));
  info.focus();pointer(info);await pause();result.open=$('game-details-dialog').open;
  $('game-details-close').click();await pause(350);result.pointer=card.matches(':focus-within');
  info.focus();info.click();await pause();$('game-details-close').click();await pause(350);
  result.keyboard=document.activeElement===info;
  $('games-container').classList.add('list-view');document.body.classList.add('gs-show-list-images');
  showListImages=true;listImageClick='single';
  const frame=card.querySelector('.gs-list-cover');frame.focus();pointer(frame.querySelector('img'));
  result.preview=$('list-image-dialog').open;$('list-image-dialog').close();await pause(350);
  result.listPointer=card.matches(':focus-within');
 `,{live:true});
 assert.deepEqual(r,{open:true,pointer:false,keyboard:true,preview:true,listPointer:false});
});

for(const width of [320,390,768,1280])test(`cover editor centers preview and keeps tools clear across palettes at ${width}px`,()=>{
 const r=fullUI(`
  document.querySelector('.gs-card-info').click();await pause();
  const rect=el=>el.getBoundingClientRect();
  const art=rect($('game-details-art')),frame=rect(document.querySelector('.gs-details-art-frame'));
  result.fullHeight=Math.abs(art.height-frame.height)<1;
  $('reset-game-metadata').click();await pause();
  result.divider=getComputedStyle(document.querySelector('#reset-metadata-dialog .gs-export-actions')).borderTopWidth;
  $('reset-metadata-close').click();await pause(350);$('edit-game-cover').click();await pause();
  const dialog=$('cover-editor-dialog');
  result.palettes=[];
  for(const theme of ['classic','light','dark','retro','neon','cartridge','cosmos','ion','rose','midnight','lattice','rain','storm','autumn','spring','summer','winter']){
   document.documentElement.dataset.theme=theme;
   const dlg=rect(dialog),preview=rect($('cover-editor-canvas')),trigger=rect($('cover-source-trigger'));
   const centered=Math.abs((preview.left+preview.right)/2-(dlg.left+dlg.right)/2)<=2;
   const triggerMin=innerWidth<=600?44:36;
   const triggerPlaced=trigger.width>=triggerMin&&trigger.height>=triggerMin&&trigger.right<=preview.right+1&&trigger.bottom<=preview.bottom+1&&trigger.left>=preview.left&&trigger.top>=preview.top;
   const controls=[...dialog.querySelectorAll('.gs-cover-tool-row button')];
   const clear=controls.every(el=>{
    const b=rect(el);
    return getComputedStyle(el).opacity==='1' && b.width>=44 && b.height>=44 && b.top>=preview.bottom-1 && b.right<=dlg.right+1;
   });
   const zoom=rect($('cover-zoom')),tilt=rect($('cover-tilt'));
   const slidersClear=zoom.top>=preview.bottom-1&&tilt.top>=zoom.bottom-1&&Math.abs(zoom.width-tilt.width)<1&&tilt.right<=dlg.right+1;
   result.palettes.push({theme,centered,triggerPlaced,clear,slidersClear,count:controls.length,overflow:dialog.scrollWidth>dialog.clientWidth+1});
  }
  $('cover-zoom').value='1.5';$('cover-zoom').dispatchEvent(new Event('input'));
  $('cover-tilt').value='12';$('cover-tilt').dispatchEvent(new Event('input'));
  $('cover-mirror').click();$('cover-snap').click();$('cover-rotate-left').click();
  result.adjusted=[$('cover-zoom-value').value,$('cover-tilt-value').value,$('cover-mirror').ariaPressed,$('cover-snap').ariaPressed];
  $('cover-editor-reset').click();
  result.reset=[$('cover-zoom-value').value,$('cover-tilt-value').value,$('cover-mirror').ariaPressed];
 `,{width,live:true});
 if(width>700)assert.equal(r.fullHeight,true);
 assert.equal(r.divider,'0px');
 for(const item of r.palettes)assert.ok(item.centered&&item.triggerPlaced&&item.clear&&item.slidersClear&&item.count===4&&!item.overflow,JSON.stringify(item));
 assert.deepEqual(r.adjusted,['150%','12°','true','false']);assert.deepEqual(r.reset,['100%','0°','false']);
});

for(const width of [320,1280])test(`cover source menu shows Upload and disabled folder option with tooltip when no folder cover exists at ${width}px`,()=>{
 const r=fullUI(`
  document.querySelector('.gs-card-info').click();$('edit-game-cover').click();await pause(80);
  const trigger=$('cover-source-trigger'),menu=$('cover-source-menu'),folder=$('cover-editor-folder');
  result.initialClosed=menu.hidden&&trigger.getAttribute('aria-expanded')==='false';
  trigger.click();await pause();
  const dlg=$('cover-editor-dialog').getBoundingClientRect(),box=menu.getBoundingClientRect();
  result.opened=!menu.hidden&&trigger.getAttribute('aria-expanded')==='true';
  result.items=[...menu.querySelectorAll('.gs-cover-source-item')].map(el=>el.textContent.trim());
  result.cleanMenuChildren=[...menu.children].every(el=>el.tagName==='BUTTON'&&el.getAttribute('role')==='menuitem')&&!menu.contains($('cover-editor-file'))&&$('cover-editor-file').hidden;
  trigger.focus();
  trigger.dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowDown',bubbles:true,cancelable:true}));
  const firstFocus=document.activeElement?.id;
  menu.dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowDown',bubbles:true,cancelable:true}));
  const secondFocus=document.activeElement?.id;
  menu.dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowUp',bubbles:true,cancelable:true}));
  const backFocus=document.activeElement?.id;
  result.menuKeys=[firstFocus,secondFocus,backFocus];
  result.menuInside=box.left>=dlg.left-1&&box.right<=dlg.right+1&&box.top>=dlg.top-1&&box.bottom<=dlg.bottom+1;
  result.overflow=$('cover-editor-dialog').scrollWidth>$('cover-editor-dialog').clientWidth+1;
  result.folderAriaDisabled=folder.getAttribute('aria-disabled');
  result.folderUnavailable=folder.dataset.unavailable;
  result.folderOpacity=parseFloat(getComputedStyle(folder).opacity);
  result.folderTooltip=folder.dataset.tooltip||'';
  const describedBy=(folder.getAttribute('aria-describedby')||'').split(/\\s+/).filter(Boolean).map(id=>$(id)?.textContent||'').join(' ');
  result.describedBy=describedBy;
  folder.dispatchEvent(new PointerEvent('pointerover',{bubbles:true}));await pause(220);
  result.hoverBubble=$('app-tooltip').hidden?'':$('app-tooltip').textContent;
  folder.click();await pause();
  result.folderDialogOpened=$('cover-folder-dialog').open;
  menu.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true,cancelable:true}));await pause();
  result.escapeClosedMenu=menu.hidden&&$('cover-editor-dialog').open&&document.activeElement===trigger;
 `,{width,live:true});
 assert.equal(r.initialClosed,true);
 assert.equal(r.opened,true);
 assert.deepEqual(r.items,['Upload cover image','From game folder']);
 assert.equal(r.cleanMenuChildren,true);
 assert.deepEqual(r.menuKeys,['cover-editor-upload','cover-editor-folder','cover-editor-upload']);
 assert.equal(r.menuInside,true,JSON.stringify(r));
 assert.equal(r.overflow,false);
 assert.equal(r.folderAriaDisabled,'true');
 assert.equal(r.folderUnavailable,'true');
 assert.ok(r.folderOpacity<0.7,String(r.folderOpacity));
 assert.match(r.folderTooltip,/No cover image found in this game folder/i);
 assert.match(r.describedBy,/No cover image found in this game folder/i);
 assert.match(r.hoverBubble,/No cover image found in this game folder/i);
 assert.equal(r.folderDialogOpened,false);
 assert.equal(r.escapeClosedMenu,true);
});

test('cover source menu enables From game folder when folder covers are detected and supports wheel zoom',()=>{
 const r=fullUI(`
  window.mockGameFiles={game:{files:[{path:'cover.png',sizeBytes:1024},{path:'extras/poster.webp',sizeBytes:2048},{path:'readme.txt',sizeBytes:64}],truncated:false}};
  document.querySelector('.gs-card-info').click();$('edit-game-cover').click();
  await waitForUI(()=>$('cover-editor-dialog').open&&$('cover-editor-folder').dataset.unavailable==='false','cover folder option ready');
  $('cover-source-trigger').click();await pause();
  const folder=$('cover-editor-folder');
  result.enabled=folder.getAttribute('aria-disabled')==='false'&&folder.dataset.unavailable==='false'&&parseFloat(getComputedStyle(folder).opacity)===1&&!folder.dataset.tooltip;
  folder.click();await waitForUI(()=>$('cover-folder-dialog').open&&document.querySelectorAll('#cover-folder-list input').length===2,'cover folder opened');
  result.menuClosed=$('cover-source-menu').hidden;
  result.folderDialogOpen=$('cover-folder-dialog').open;
  result.listed=[...document.querySelectorAll('#cover-folder-list input')].map(el=>el.value);
  await waitForClose($('cover-folder-dialog'),()=>$('cover-folder-close').click(),'cover folder closed');
  result.folderReturnFocus=document.activeElement?.id;
  const art=document.createElement('canvas');art.width=600;art.height=900;
  editorImage=new Image();const loaded=new Promise(resolve=>editorImage.onload=resolve);editorImage.src=art.toDataURL();await loaded;
  drawCoverEditor();
  result.triggerUpdated=$('cover-source-trigger').getAttribute('aria-label');
  $('cover-editor-canvas').dispatchEvent(new WheelEvent('wheel',{deltaY:-100,bubbles:true,cancelable:true}));
  result.wheelZoom=$('cover-zoom-value').value;
  $('game-cover-stretch').click();await pause();
  result.stretch=$('game-cover-stretch').getAttribute('aria-pressed');
 `,{live:true});
 assert.equal(r.enabled,true);
 assert.equal(r.menuClosed,true);
 assert.equal(r.folderDialogOpen,true);
 assert.deepEqual(r.listed,['cover.png','extras/poster.webp']);
 assert.equal(r.folderReturnFocus,'cover-source-trigger');
 assert.equal(r.triggerUpdated,'Change cover image');
 assert.equal(r.wheelZoom,'110%');
 assert.equal(r.stretch,'true');
});

test('cover folder selection loads /api/cover-source via fetch with PIN approval and revokes object URLs',()=>{
 const r=fullUI(`
  window.mockGameFiles={game:{files:[{path:'cover.png',sizeBytes:1024}],truncated:false}};
  const created=[],revoked=[];
  const origCreate=URL.createObjectURL.bind(URL),origRevoke=URL.revokeObjectURL.bind(URL);
  URL.createObjectURL=blob=>{const url=origCreate(blob);created.push(url);return url;};
  URL.revokeObjectURL=url=>{revoked.push(url);return origRevoke(url);};
  await GameShelfAccess.refresh();
  document.querySelector('.gs-card-info').click();await pause();
  $('edit-game-cover').click();await waitForUI(()=>$('pin-dialog').open,'pin prompt for cover editor');
  $('pin-entry').value='7392';$('pin-remember').checked=false;$('pin-submit').click();
  await waitForUI(()=>$('cover-editor-dialog').open,'cover editor open after PIN');
  $('cover-source-trigger').click();await pause();
  $('cover-editor-folder').click();await waitForUI(()=>$('cover-folder-dialog').open&&document.querySelectorAll('#cover-folder-list input').length===1,'cover folder dialog');
  // Simulate expired menu lease so fetch('/api/cover-source/...') hits 423 and uses GameShelfHTTP retry.
  mockLease=null;
  document.querySelector('#cover-folder-list input').click();
  $('cover-folder-save').click();
  await waitForUI(()=>$('pin-dialog').open,'423 pin retry for /api/cover-source/');
  $('pin-entry').value='7392';$('pin-remember').checked=false;$('pin-submit').click();
  await waitForUI(()=>!$('cover-folder-dialog').open,'cover folder closed after image load');
  result.coverSourceCalls=requests.filter(req=>req.url.startsWith('/api/cover-source/')).length;
  result.saveEnabled=!$('cover-editor-save').disabled;
  result.createdCount=created.length;
  result.allRevoked=created.length>0&&created.every(url=>revoked.includes(url));
 `,{rules:{covers:{mode:'pin'}},live:true});
 assert.equal(r.coverSourceCalls,2,JSON.stringify(r));
 assert.equal(r.saveEnabled,true,JSON.stringify(r));
 assert.equal(r.createdCount,1,JSON.stringify(r));
 assert.equal(r.allRevoked,true,JSON.stringify(r));
});

for(const width of [320,390,1280])test('metadata reset spacing and disabled help at '+width+'px',()=>{
 const r=fullUI(`
  document.querySelector('.gs-card-info').click();await pause();$('reset-game-metadata').click();await pause();
  const next=$('reset-metadata-next'),options=$('reset-metadata-options'),dialog=$('reset-metadata-dialog');
  next.dispatchEvent(new PointerEvent('pointerover',{bubbles:true}));await pause(240);
  result.disabled=next.disabled&&$('app-tooltip').textContent==='Select at least one item.'&&$(next.getAttribute('aria-describedby')).textContent===next.dataset.tooltip;
  result.failures=[];
  for(const scale of [1,1.25,1.5]){
   uiScale=scale;applyUIScale();
   const [a,b,c]=[...options.children].map(n=>n.getBoundingClientRect()),box=dialog.getBoundingClientRect();
   if(b.top<=a.bottom||Math.abs((b.top-a.bottom)-(c.top-b.bottom))>1||c.bottom>next.getBoundingClientRect().top||c.right>box.right||dialog.scrollWidth>dialog.clientWidth+1||c.bottom>box.bottom+1)result.failures.push({scale,c,box});
  }
  const input=options.querySelector('input');input.click();await pause();
  result.enabled=!next.disabled&&!next.hasAttribute('data-tooltip')&&!next.getAttribute('aria-describedby');
  input.click();result.again=next.disabled&&!!next.dataset.tooltip;
 `,{width,height:width===320?568:844,live:true});
 assert.deepEqual(r.failures,[]);assert.equal(r.disabled,true);assert.equal(r.enabled,true);assert.equal(r.again,true);
});

test('Dice Shuffle pawn popover, finish flag, Cover Editor, and Reset Metadata preserve ARIA state and nested Escape focus',()=>{
 const r=fullUI(`
  window.libraryViewGames=[
   {id:'g1',name:'Aurora Circuit',hasCover:false,favorite:true,path:'/library/Aurora',fileCount:2,sizeBytes:1024},
   {id:'g2',name:'Beta Run',hasCover:false,favorite:false,path:'/library/Beta',fileCount:1,sizeBytes:512}
  ];
  await loadGames();await pause(50);
  $('random-game').focus();$('random-game').click();await pause(60);
  const pawn=$('roll-options'),panel=$('roll-panel');
  result.initial={controls:pawn.getAttribute('aria-controls'),expanded:pawn.getAttribute('aria-expanded'),focus:document.activeElement?.id,statusLive:$('suggestion-status').getAttribute('aria-live')};
  pawn.focus();pawn.click();await pause(50);
  result.opened={open:panel.matches(':popover-open'),expanded:pawn.getAttribute('aria-expanded')};
  document.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true,cancelable:true}));await pause(40);
  result.afterEsc={open:panel.matches(':popover-open'),expanded:pawn.getAttribute('aria-expanded'),spotlightActive:suggestedGameId!==null,focus:document.activeElement?.id};
  pawn.click();await pause(40);
  $('return-library').click();await pause(40);
  result.afterFlag={open:panel.matches(':popover-open'),suggested:suggestedGameId,focus:document.activeElement?.id};

  document.querySelector('.gs-card-info').click();await waitForUI(()=>$('game-details-dialog').open,'details');
  $('reset-game-metadata').focus();$('reset-game-metadata').click();await waitForUI(()=>$('reset-metadata-dialog').open,'reset metadata');
  document.querySelector('#reset-metadata-options input').click();
  await waitForClose($('reset-metadata-dialog'),()=>{$('reset-metadata-next').focus();$('reset-metadata-next').click();},'reset metadata closed');
  await waitForUI(()=>$('reset-confirm-dialog').open,'reset confirm');
  result.resetConfirmDesc=$('reset-confirm-dialog').getAttribute('aria-describedby');
  await waitForClose($('reset-confirm-dialog'),()=>document.activeElement.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true,cancelable:true})),'reset confirm closed');
  result.afterResetEsc={confirmOpen:$('reset-confirm-dialog').open,detailsOpen:$('game-details-dialog').open,focus:document.activeElement?.id};

  showNotification('Test error','error');
  result.errorBanner={role:$('notification-banner').getAttribute('role'),live:$('notification-banner').getAttribute('aria-live')};
  showNotification('Test ok','success');
  result.okBanner={role:$('notification-banner').getAttribute('role'),live:$('notification-banner').getAttribute('aria-live')};
 `,{live:true,motion:0});
 assert.deepEqual(r.initial,{controls:'roll-panel',expanded:'false',focus:'reroll-game',statusLive:'polite'});
 assert.deepEqual(r.opened,{open:true,expanded:'true'});
 assert.deepEqual(r.afterEsc,{open:false,expanded:'false',spotlightActive:true,focus:'roll-options'});
 assert.deepEqual(r.afterFlag,{open:false,suggested:null,focus:'random-game'});
 assert.equal(r.resetConfirmDesc,'reset-confirm-question');
 assert.deepEqual(r.afterResetEsc,{confirmOpen:false,detailsOpen:true,focus:'reset-game-metadata'});
 assert.deepEqual(r.errorBanner,{role:'alert',live:'assertive'});
 assert.deepEqual(r.okBanner,{role:'status',live:'polite'});

 const animated=fullUI(`
  window.mockGameFiles={game:{files:[{path:'cover.png',sizeBytes:1024}],truncated:false}};
  document.querySelector('.gs-card-info').click();await waitForUI(()=>$('game-details-dialog').open,'details');
  $('edit-game-cover').click();await waitForUI(()=>$('cover-editor-dialog').open&&$('cover-editor-folder').dataset.unavailable==='false','cover editor ready');
  $('cover-source-trigger').focus();$('cover-source-trigger').click();await pause(30);
  $('cover-editor-folder').click();await waitForUI(()=>$('cover-folder-dialog').open,'cover folder');
  await waitForClose($('cover-folder-dialog'),()=>document.activeElement.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true,cancelable:true})),'cover folder closed');
  result.folderEscFocus=document.activeElement?.id;
  await waitForClose($('cover-editor-dialog'),()=>$('cover-editor-cancel').click(),'cover editor closed');
  $('reset-game-metadata').focus();$('reset-game-metadata').click();await waitForUI(()=>$('reset-metadata-dialog').open,'reset metadata');
  document.querySelector('#reset-metadata-options input').click();
  const resetDialogClosed=waitForClose($('reset-metadata-dialog'),null,'reset metadata closed');
  $('reset-metadata-next').focus();$('reset-metadata-next').click();await waitForUI(()=>$('reset-confirm-dialog').open,'reset confirm');
  await waitForClose($('reset-confirm-dialog'),()=>document.activeElement.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true,cancelable:true})),'reset confirm closed');
  await resetDialogClosed;
  result.resetConfirmEscFocus=document.activeElement?.id;
 `,{live:true,motion:1});
 assert.equal(animated.folderEscFocus,'cover-source-trigger');
 assert.equal(animated.resetConfirmEscFocus,'reset-game-metadata');
});

test('Dice Shuffle Rules menu rename, open/close transitions, and graceful finish-flag return respect motion settings',()=>{
 const animated=fullUI(`
  window.libraryViewGames=[
   {id:'g1',name:'Aurora Circuit',hasCover:false,favorite:true,path:'/library/Aurora',fileCount:2,sizeBytes:1024},
   {id:'g2',name:'Beta Run',hasCover:false,favorite:false,path:'/library/Beta',fileCount:1,sizeBytes:512}
  ];
  await loadGames();await pause(50);
  $('random-game').focus();$('random-game').click();
  await waitForUI(()=>suggestedGameId!==null,'spotlight ready');
  const pawn=$('roll-options'),panel=$('roll-panel'),flag=$('return-library'),stage=$('library-stage');
  result.labels={tooltip:pawn.dataset.tooltip,aria:pawn.getAttribute('aria-label'),heading:$('roll-heading').textContent.trim()};

  pawn.dispatchEvent(new PointerEvent('pointerover',{bubbles:true}));
  await pause(230);
  result.hoverTooltip={open:$('app-tooltip').matches(':popover-open'),text:$('app-tooltip').textContent};

  pawn.click();
  await new Promise(res=>requestAnimationFrame(res));
  const openAnims=panel.getAnimations();
  await Promise.all(openAnims.map(a=>a.ready));
  const box=panel.getBoundingClientRect();
  result.open={
   expanded:pawn.getAttribute('aria-expanded'),
   tooltipHidden:$('app-tooltip').hidden||!$('app-tooltip').matches(':popover-open'),
   placed:Boolean(panel.style.left&&panel.style.top)&&box.left>=0&&box.right<=innerWidth+1&&box.top>=0&&box.bottom<=innerHeight+1,
   props:openAnims.map(a=>a.transitionProperty).sort(),
   rates:openAnims.map(a=>a.playbackRate),
   focusValue:document.activeElement?.value||null
  };
  await Promise.all(openAnims.map(a=>a.finished.catch(()=>{})));

  document.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true,cancelable:true}));
  await new Promise(res=>requestAnimationFrame(res));
  const escAnims=panel.getAnimations();
  await Promise.all(escAnims.map(a=>a.ready));
  result.escClose={
   popoverOpen:panel.matches(':popover-open'),
   expanded:pawn.getAttribute('aria-expanded'),
   spotlightActive:suggestedGameId!==null,
   focus:document.activeElement?.id,
   closingDisplay:getComputedStyle(panel).display,
   props:escAnims.map(a=>a.transitionProperty).sort(),
   rates:escAnims.map(a=>a.playbackRate)
  };
  await Promise.all(escAnims.map(a=>a.finished.catch(()=>{})));
  result.escClosedDisplay=getComputedStyle(panel).display;

  pawn.click();
  await Promise.all(panel.getAnimations().map(a=>a.finished.catch(()=>{})));
  pawn.click();
  await new Promise(res=>requestAnimationFrame(res));
  pawn.click();
  await new Promise(res=>requestAnimationFrame(res));
  await Promise.all(panel.getAnimations().map(a=>a.finished.catch(()=>{})));
  result.interruptedReopen={open:panel.matches(':popover-open'),expanded:pawn.getAttribute('aria-expanded'),opacity:getComputedStyle(panel).opacity};

  flag.click();
  const stageAnims=stage.getAnimations();
  await Promise.all(stageAnims.map(a=>a.ready));
  result.flagReturn={
   panelOpen:panel.matches(':popover-open'),
   suggested:suggestedGameId,
   visibleCount:[...cardMap.values()].filter(c=>c.style.display!=='none').length,
   focus:document.activeElement?.id,
   stageClass:stage.classList.contains('gs-home-enter'),
   animNames:stageAnims.map(a=>a.animationName),
   rates:stageAnims.map(a=>a.playbackRate)
  };
  await Promise.all(stageAnims.map(a=>a.finished.catch(()=>{})));
  await pause(25);
  result.flagReturnCleaned=!stage.classList.contains('gs-home-enter');
 `,{live:true,motion:0.5});

 assert.deepEqual(animated.labels,{tooltip:'Rules',aria:'Rules',heading:'Rules'});
 assert.deepEqual(animated.hoverTooltip,{open:true,text:'Rules'});
 assert.equal(animated.open.expanded,'true');
 assert.equal(animated.open.tooltipHidden,true);
 assert.equal(animated.open.placed,true);
 assert.deepEqual(animated.open.props,['opacity','transform']);
 assert.deepEqual(animated.open.rates,[0.5,0.5]);
 assert.equal(animated.open.focusValue,'all');
 assert.equal(animated.escClose.popoverOpen,false);
 assert.equal(animated.escClose.expanded,'false');
 assert.equal(animated.escClose.spotlightActive,true);
 assert.equal(animated.escClose.focus,'roll-options');
 assert.equal(animated.escClose.closingDisplay,'block');
 assert.deepEqual(animated.escClose.props,['display','opacity','overlay','transform']);
 assert.deepEqual(animated.escClose.rates,[0.5,0.5,0.5,0.5]);
 assert.equal(animated.escClosedDisplay,'none');
 assert.deepEqual(animated.interruptedReopen,{open:true,expanded:'true',opacity:'1'});
 assert.deepEqual(animated.flagReturn,{panelOpen:false,suggested:null,visibleCount:2,focus:'random-game',stageClass:true,animNames:['gs-home-enter'],rates:[0.5]});
 assert.equal(animated.flagReturnCleaned,true);

 const interrupted=fullUI(`
  window.libraryViewGames=[
   {id:'g1',name:'Aurora Circuit',hasCover:false,favorite:true,path:'/library/Aurora',fileCount:2,sizeBytes:1024},
   {id:'g2',name:'Beta Run',hasCover:false,favorite:false,path:'/library/Beta',fileCount:1,sizeBytes:512}
  ];
  await loadGames();await pause(50);
  const flag=$('return-library'),stage=$('library-stage');
  $('random-game').click();
  await waitForUI(()=>suggestedGameId!==null,'second spotlight');
  flag.click();
  result.interruptedStarted=stage.classList.contains('gs-home-enter');
  $('random-game').click();
  result.interruptedCleared=!stage.classList.contains('gs-home-enter')&&(isShuffling||suggestedGameId!==null);
  await waitForUI(()=>suggestedGameId!==null,'third spotlight');
  flag.click();
  const speed=$('animation-speed');speed.value='0';speed.dispatchEvent(new Event('change'));
  result.speedZeroCleared=!stage.classList.contains('gs-home-enter');
 `,{live:true,motion:1.1});

 assert.equal(interrupted.interruptedStarted,true);
 assert.equal(interrupted.interruptedCleared,true);
 assert.equal(interrupted.speedZeroCleared,true);

 const motionOff=fullUI(`
  window.libraryViewGames=[
   {id:'g1',name:'Aurora Circuit',hasCover:false,favorite:true,path:'/library/Aurora',fileCount:2,sizeBytes:1024},
   {id:'g2',name:'Beta Run',hasCover:false,favorite:false,path:'/library/Beta',fileCount:1,sizeBytes:512}
  ];
  await loadGames();await pause(50);
  $('random-game').click();await pause(40);
  const pawn=$('roll-options'),panel=$('roll-panel'),flag=$('return-library'),stage=$('library-stage');
  pawn.click();
  result.openAnims=panel.getAnimations().length;
  result.openDisplay=getComputedStyle(panel).display;
  pawn.click();
  result.closeAnims=panel.getAnimations().length;
  result.closeDisplay=getComputedStyle(panel).display;
  flag.click();
  result.stageClass=stage.classList.contains('gs-home-enter');
  result.stageAnims=stage.getAnimations().length;
  result.focus=document.activeElement?.id;
  result.visibleCount=[...cardMap.values()].filter(c=>c.style.display!=='none').length;
 `,{live:true,motion:0});
 assert.deepEqual(motionOff,{openAnims:0,openDisplay:'block',closeAnims:0,closeDisplay:'none',stageClass:false,stageAnims:0,focus:'random-game',visibleCount:2});

 const reducedMotion=fullUI(`
  const origMatchMedia=window.matchMedia.bind(window);
  window.matchMedia=query=>query.includes('prefers-reduced-motion')?{matches:true,addEventListener(){}}:origMatchMedia(query);
  window.libraryViewGames=[
   {id:'g1',name:'Aurora Circuit',hasCover:false,favorite:true,path:'/library/Aurora',fileCount:2,sizeBytes:1024},
   {id:'g2',name:'Beta Run',hasCover:false,favorite:false,path:'/library/Beta',fileCount:1,sizeBytes:512}
  ];
  await loadGames();await pause(50);
  $('random-game').click();
  const stage=$('library-stage');
  $('return-library').click();
  result.stageClass=stage.classList.contains('gs-home-enter');
  result.stageAnims=stage.getAnimations().length;
  result.focus=document.activeElement?.id;
  result.visibleCount=[...cardMap.values()].filter(c=>c.style.display!=='none').length;
 `,{live:true,motion:1.1});
 assert.deepEqual(reducedMotion,{stageClass:false,stageAnims:0,focus:'random-game',visibleCount:2});
});

test('500-game large library keeps Grid/List switches, search, Playlist, and deferred covers responsive in classic and winter themes',()=>{
 const r=fullUI(`
  window.libraryViewGames=Array.from({length:500},(_,i)=>({
   id:'g'+String(i+1).padStart(3,'0'),
   name:(i%25===0?'Zelda Chronicle ':'Arcade Title ')+String(i+1).padStart(3,'0'),
   hasCover:i%10!==4,
   favorite:i%30===0,
   path:'/library/Game '+(i+1),
   fileCount:2,
   sizeBytes:1048576*((i%10)+1)
  }));
  const nextPaint=()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
  result.runs={};
  for(const theme of ['classic','winter']){
   document.documentElement.dataset.theme=theme;document.body.dataset.theme=theme;
   window.GameShelfSeasons?.setTheme(theme,()=>animationSpeed);
   await nextPaint();
   const t0=performance.now();
   await loadGames();await nextPaint();
   const renderMs=+(performance.now()-t0).toFixed(1);
   const cards=[...document.querySelectorAll('.gs-card')];
   const eager=cards.filter(c=>c.querySelector('.gs-cover-image').loading==='eager').length;
   const lazy=cards.filter(c=>c.querySelector('.gs-cover-image').loading==='lazy').length;
   const listLazy=cards.filter(c=>c.querySelector('.gs-list-image').loading==='lazy').length;
   const toggle=$('view-toggle');
   const tG2L=performance.now();toggle.click();await nextPaint();const gridToListMs=+(performance.now()-tG2L).toFixed(1);
   const tL2G=performance.now();toggle.click();await nextPaint();const listToGridMs=+(performance.now()-tL2G).toFixed(1);
   const search=$('search-input');
   const tSearch=performance.now();search.value='Zelda';search.dispatchEvent(new Event('input',{bubbles:true}));await nextPaint();
   const searchMs=+(performance.now()-tSearch).toFixed(1);
   const matched=cards.filter(c=>c.style.display!=='none').length;
   search.value='';search.dispatchEvent(new Event('input',{bubbles:true}));await nextPaint();
   const restored=cards.filter(c=>c.style.display!=='none').length;
   for(let i=0;i<10;i++)toggleCart(gamesCache[i].id);
   $('open-cart').click();await nextPaint();
   const cartCount=$('cart-items').children.length;
   $('cart-close').click();
   for(let i=0;i<10;i++)toggleCart(gamesCache[i].id);
   result.runs[theme]={total:cards.length,renderMs,gridToListMs,listToGridMs,searchMs,matched,restored,cartCount,eager,lazy,listLazy,moving:GameShelfSeasons.moving};
  }
  const sp=$('animation-speed');sp.value='0';sp.dispatchEvent(new Event('change'));await pause(30);
  result.winterStopped=!GameShelfSeasons.moving;
 `,{width:1280,height:800,live:true,motion:1});
 for(const theme of ['classic','winter']){
  const run=r.runs[theme];
  assert.equal(run.total,500,JSON.stringify(run));
  assert.equal(run.eager,14,JSON.stringify(run));
  assert.equal(run.lazy,486,JSON.stringify(run));
  assert.equal(run.listLazy,500,JSON.stringify(run));
  assert.equal(run.matched,20,JSON.stringify(run));
  assert.equal(run.restored,500,JSON.stringify(run));
  assert.equal(run.cartCount,10,JSON.stringify(run));
  assert.ok(run.gridToListMs<2000&&run.listToGridMs<2000&&run.searchMs<1000,JSON.stringify(run));
  assert.equal(run.moving,theme==='winter',JSON.stringify(run));
 }
 assert.equal(r.winterStopped,true);
});

for(const [width,height] of [[320,568],[390,844]])test(`mobile grid, list, and spotlight stay centered, unclipped, and match desktop spotlight layout across all 17 palettes at ${width}x${height}`,()=>{
 const r=fullUI(`
  window.libraryViewGames=[
   {id:'g1',name:'Amber Circuit',hasCover:false,favorite:false,path:'/library/Amber',fileCount:2,sizeBytes:1024},
   {id:'g2',name:'Star Wars: X-Wing',hasCover:false,favorite:true,path:'/library/XWing',fileCount:3,sizeBytes:2048}
  ];
  await loadGames();await pause(60);
  const card0=cardMap.get('g1');
  const g0=card0.getBoundingClientRect();
  result.gridSymmetry=Math.abs(g0.left-(innerWidth-g0.right));
  card0.querySelector('.gs-card-info').focus();await pause(20);
  const topControls=['.gs-favorite-star','.gs-card-download','.gs-card-cart','.gs-card-info'].map(s=>card0.querySelector(s).getBoundingClientRect());
  const cy=b=>(b.top+b.bottom)/2;
  result.gridRowAligned=topControls.every(b=>Math.abs(cy(b)-cy(topControls[0]))<=1&&b.width>=44&&b.height>=44);
  $('view-toggle').click();await pause(50);
  const l0=card0.getBoundingClientRect();
  result.listSymmetry=Math.abs(l0.left-(innerWidth-l0.right));
  $('view-toggle').click();await pause(50);
  const realRandom=Math.random;Math.random=()=>0.6;
  $('random-game').click();Math.random=realRandom;await pause(60);
  result.palettes=[];
  const hdr=document.querySelector('.gs-header').getBoundingClientRect();
  window.GameShelfSeasons?.setTheme('winter',()=>0);await pause(20);
  const seasonCanvas=document.querySelector('.gs-season-canvas');
  const seasonStyle=seasonCanvas?getComputedStyle(seasonCanvas):null;
  const seasonBefore=seasonCanvas?[seasonCanvas.width,seasonCanvas.height]:null;
  window.dispatchEvent(new Event('resize'));
  const seasonAfter=seasonCanvas?[seasonCanvas.width,seasonCanvas.height]:null;
  result.mobileBgLocked=Boolean(seasonStyle&&seasonStyle.position==='fixed'&&seasonStyle.top==='0px'&&seasonCanvas.getBoundingClientRect().height>=innerHeight-1&&seasonBefore[0]===seasonAfter[0]&&seasonBefore[1]===seasonAfter[1]&&getComputedStyle(document.body).backgroundPositionY==='0%');
  window.GameShelfSeasons?.setTheme('classic',()=>0);
  for(const theme of ['classic','light','dark','retro','neon','cartridge','cosmos','ion','rose','midnight','lattice','rain','storm','autumn','spring','summer','winter']){
   document.documentElement.dataset.theme=theme;
   const spotCard=document.querySelector('#games-container .gs-card.gs-random-selected').getBoundingClientRect();
   const actions=$('spotlight-actions');
   const actionsR=actions.getBoundingClientRect();
   const nav=$('reroll-game').getBoundingClientRect();
   const toolsDisplay=getComputedStyle(document.querySelector('.gs-spotlight-tools')).display;
   const actionsBg=getComputedStyle(actions).backgroundColor;
   const actionsBorder=getComputedStyle(actions).borderTopWidth;
   result.palettes.push({
    theme,
    overflow:document.documentElement.scrollWidth>innerWidth,
    cardSymmetry:Math.abs(spotCard.left-(innerWidth-spotCard.right)),
    belowHeader:spotCard.top>=hdr.bottom-1,
    actionsInView:actionsR.bottom<=innerHeight+1,
    gap:actionsR.top-spotCard.bottom,
    toolsHidden:toolsDisplay==='none',
    unboxed:actionsBg==='rgba(0, 0, 0, 0)'&&actionsBorder==='0px',
    rerollCentered:Math.abs((nav.left+nav.right)/2-innerWidth/2)
   });
  }
 `,{width,height,live:true,motion:0});
 assert.ok(r.gridSymmetry<=1,JSON.stringify(r));
 assert.equal(r.gridRowAligned,true,JSON.stringify(r));
 assert.ok(r.listSymmetry<=1,JSON.stringify(r));
 assert.equal(r.mobileBgLocked,true,JSON.stringify(r));
 for(const p of r.palettes){
  assert.equal(p.overflow,false,JSON.stringify(p));
  assert.ok(p.cardSymmetry<=1,JSON.stringify(p));
  assert.equal(p.belowHeader,true,JSON.stringify(p));
  assert.equal(p.actionsInView,true,JSON.stringify(p));
  assert.ok(Math.abs(p.gap-12)<=1,JSON.stringify(p));
  assert.equal(p.toolsHidden,true,JSON.stringify(p));
  assert.equal(p.unboxed,true,JSON.stringify(p));
  assert.ok(p.rerollCentered<=1,JSON.stringify(p));
 }
});
