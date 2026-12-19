const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),{pathToFileURL}=require('node:url');
const {fullUI}=require('./browser-fixture.cjs');
function screenshot(name){if(!process.env.CI&&!process.env.GAMESHELF_SCREENSHOTS)return null;const directory=path.resolve(__dirname,'../reports/screenshots');fs.mkdirSync(directory,{recursive:true});return path.join(directory,name+'.png');}
const icon=pathToFileURL(path.resolve(__dirname,'../web/gameshelf_icon.png')).href,placeholder=pathToFileURL(path.resolve(__dirname,'../web/placeholder.png')).href;
const visualSetup=`$('gs-logo-icon').src=${JSON.stringify(icon)};showGameTitles=true;localStorage.setItem('gameshelf:show-game-titles','true');$('show-game-titles').checked=true;document.body.classList.add('gs-show-game-titles');for(const card of document.querySelectorAll('.gs-card')){const image=card.querySelector('.gs-cover-image');setCoverImage(image,card.querySelector('.gs-card-cover'),${JSON.stringify(placeholder)},card.dataset.name);await image.decode();}await $('gs-logo-icon').decode();`;
const sample=`
 window.libraryViewSources=[{id:'family',name:'Family Games',state:'healthy',games:2},{id:'archive',name:'Archive Games',state:'critical',games:1}];
 window.libraryViewGames=[{id:'orbital',name:'Orbital Runner',libraryID:'family',hasCover:false,favorite:false,fileCount:3,sizeBytes:2048000},{id:'castle',name:'Castle Quest',libraryID:'family',hasCover:false,favorite:true,fileCount:8,sizeBytes:10485760},{id:'archive-game',name:'Deep Archive',libraryID:'archive',hasCover:false,favorite:false,unavailable:true,fileCount:4,sizeBytes:4194304}];
 await loadGames();await GameShelfLibraryView.refresh();
 const choose=id=>{if($('sort-menu').classList.contains('hidden'))$('sort-button').click();if($('library-menu').hidden)$('library-view').click();if(id){const cur=GameShelfLibraryView.selectedIds();if(cur.length&&!(cur.length===1&&cur[0]===id))$('library-view-select').querySelector('[data-library=""]').click();}[...$('library-view-select').children].find(item=>item.dataset.library===id).click();if(!$('sort-menu').classList.contains('hidden'))$('sort-button').click();};
 const summary=()=>$('library-view-select').querySelector('.active small').textContent.split(' · ');
 const visible=()=>[...document.querySelectorAll('.gs-card')].filter(card=>card.style.display!=='none').map(card=>card.dataset.id).sort();
`;

test('Sort by opens Library with keyboard navigation and restores focus one level at a time',()=>{
 const r=fullUI(sample+`
 const key=key=>document.activeElement.dispatchEvent(new KeyboardEvent('keydown',{key,bubbles:true,cancelable:true}));
 result.initial=GameShelfLibraryView.selected();
 $('sort-button').focus();key('ArrowDown');key('End');
 result.parent=document.activeElement.id;
 key('ArrowRight');
 result.all=document.activeElement.getAttribute('aria-checked');
 key('End');await GameShelfLibraryView.refresh();
 result.refresh=document.activeElement.dataset.library;
 key('Escape');result.back=document.activeElement.id;
 key('ArrowRight');key('ArrowDown');document.activeElement.click();
 result.chosen=[GameShelfLibraryView.selected(),!$('sort-menu').classList.contains('hidden'),!$('library-menu').hidden,document.activeElement.dataset.library,visible()];
 key('ArrowLeft');key('Escape');
 result.closed=[$('sort-button').getAttribute('aria-expanded'),document.activeElement.id];
 `,{width:320,live:true});
 assert.equal(r.initial,'');assert.equal(r.parent,'library-view');assert.equal(r.all,'true');
 assert.equal(r.refresh,'archive');assert.equal(r.back,'library-view');
 assert.deepEqual(r.chosen,['family',true,true,'family',['castle','orbital']]);
 assert.deepEqual(r.closed,['false','sort-button']);
});

test('library rolls stay scoped, cancel cleanly and reveal a new pick with reduced motion',()=>{
 const r=fullUI(sample+`
 choose('family');
 const outside=cardMap.get('archive-game').querySelector('.gs-card-cover img');
 outside.src='data:image/svg+xml,<svg xmlns="http://www.w3.org/2000/svg"/>';
 suggestRandomGame();
 result.faces=[...document.querySelectorAll('.gs-shuffle-face img')].map(img=>img.src===outside.src);
 clearSuggestion();
 result.cancelled=!document.querySelector('.gs-shuffle-deck')&&!$('random-game').disabled;
 const original=window.matchMedia;
 window.matchMedia=query=>query.includes('prefers-reduced-motion')?{matches:true}:original(query);
 result.failures=[];
 for(const theme of ['classic','light','dark','retro','neon','cartridge','cosmos','ion','rose','midnight','lattice','rain','storm','autumn','spring','summer','winter']){
  document.documentElement.dataset.theme=theme;
  $('random-game').focus();$('random-game').click();
  const first=suggestedGameId;
  $('reroll-game').click();
  const nav=$('reroll-game').getBoundingClientRect();
  if(!first||!suggestedGameId||first===suggestedGameId||suggestedGameId==='archive-game'||isShuffling||nav.right>innerWidth||nav.height<44||document.activeElement!==$('reroll-game'))result.failures.push(theme);
  $('return-library').click();
 }
 result.restored=visible();
 `,{width:390,live:true,motion:1});
 assert.deepEqual(r.faces,[false,false,false]);assert.equal(r.cancelled,true);
 assert.deepEqual(r.failures,[]);assert.deepEqual(r.restored,['castle','orbital']);
});

test('named library browsing composes with search, favorites, grid/list and random suggestions',()=>{
 const r=fullUI(sample+`
 result.shown=!$('library-view').hidden;choose('family');result.family=visible();result.health=summary()[0];
 currentSort='favorites';applySearchFilter();result.favorites=visible();currentSort='all';currentSearch='orbital';applySearchFilter();result.search=visible();currentSearch='';
 currentView='list';applyViewMode();choose('archive');result.archive=visible();result.offline=summary()[0];result.count=summary()[1];
 suggestRandomGame();await pause(300);result.random=gamesCache.find(game=>game.id===suggestedGameId)?.libraryID;
 $('gs-home-trigger').click();await pause(100);result.reset=GameShelfLibraryView.selected();result.all=visible();
 `,{live:true});
 assert.equal(r.shown,true);assert.deepEqual(r.family,['castle','orbital']);assert.equal(r.health,'Online');assert.deepEqual(r.favorites,['castle']);assert.deepEqual(r.search,['orbital']);assert.deepEqual(r.archive,['archive-game']);assert.equal(r.offline,'Offline');assert.equal(r.count,'1 game');assert.equal(r.random,'archive');assert.equal(r.reset,'');assert.equal(r.all.length,3);
});

test('removing sources and failed refreshes leave predictable filters',()=>{
 const r=fullUI(sample+`
 choose('archive');window.libraryViewStatus=503;await GameShelfLibraryView.refresh();result.failureSelection=GameShelfLibraryView.selected();result.failureStatus=summary()[0];
 window.libraryViewStatus=200;window.libraryViewSources=[window.libraryViewSources[0]];await GameShelfLibraryView.refresh();result.removed=GameShelfLibraryView.selected();result.singleHidden=$('library-view').hidden;
 window.libraryViewSources.push({id:'new',name:'New Shelf',state:'unknown',games:0});await GameShelfLibraryView.refresh();choose('new');result.empty=$('empty-state').classList.contains('hidden');result.randomDisabled=$('random-game').disabled;
 window.libraryViewStatus=401;await GameShelfLibraryView.refresh();result.deniedHidden=$('library-view').hidden;result.names=$('library-view-select').textContent;
 `,{live:true});
 assert.equal(r.failureSelection,'archive');assert.equal(r.failureStatus,'Status unavailable');assert.equal(r.removed,'');assert.equal(r.singleHidden,true);assert.equal(r.empty,false);assert.equal(r.randomDisabled,true);assert.equal(r.deniedHidden,true);assert.equal(r.names,'All libraries');
});

test('identity clearing rejects an in-flight library list',()=>{
 const r=fullUI(sample+`window.libraryViewDelay=150;const pending=GameShelfLibraryView.refresh();GameShelfLibraryView.clear();await pending;result.hidden=$('library-view').hidden;result.names=$('library-view-select').textContent;`,{live:true});
 assert.equal(r.hidden,true);assert.equal(r.names,'All libraries');
});

test('library picker fits mobile and provides a desktop visual record',()=>{
 for(const width of [390,1280]){
  const r=fullUI(sample+visualSetup+`choose('family');$('sort-button').click();$('library-view').click();await pause(100);const bar=$('library-menu').getBoundingClientRect(),select=$('library-view-select').getBoundingClientRect();result.bounds=bar.left>=0&&bar.right<=innerWidth+1&&select.right<=innerWidth+1;result.label=$('library-view-select').getAttribute('aria-label');result.selectWidth=select.width;`,{live:true,width,height:1000,screenshot:screenshot('library-view-'+width)});
  assert.equal(r.bounds,true);assert.equal(r.label,'Browse library');assert.ok(r.selectWidth>140,'library name has insufficient room');
 }
});

test('profile library assignments and roles manager have visual records',()=>{
 const setup=`profileState.libraries.push({id:'archive',name:'Archive Games',location:'/archive'});profileState.profiles=[{id:'jamie',nickname:'Jamie',avatar:'builtin:kid-cosmic-cat',roles:['child'],pinRequired:true,allLibraries:false,libraries:['library'],allGames:true},{id:'alex',nickname:'Alex',avatar:'builtin:kid-dragon-friend',roles:['child'],pinRequired:false,allLibraries:true,allGames:true}];await GameShelfProfiles.open();`;
 const roles=fullUI(setup+`$('roles-manage').click();await pause(100);result.open=$('roles-manager-dialog').open;`,{withProfiles:true,configured:false,live:true,screenshot:screenshot('roles-manager')});
 assert.equal(roles.open,true);
 const profile=fullUI(setup+`$('profiles-list').querySelector('[aria-label="Edit Jamie"]').click();await pause(150);$('profile-all-libraries').closest('fieldset').scrollIntoView({block:'center'});await pause(50);result.selected=[...$('profile-library-choices').querySelectorAll('input:checked')].map(i=>i.value);`,{withProfiles:true,configured:false,live:true,screenshot:screenshot('profile-library-assignments')});
 assert.deepEqual(profile.selected,['library']);
});

test('pawn offers scoped pools, a no-repeat cycle and session history',()=>{
 const r=fullUI(sample+`
  choose('family');
  const pawn=$('roll-options'),panel=$('roll-panel'),flag=$('return-library');
  const escape=()=>document.activeElement.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true,cancelable:true}));
  $('random-game').click();const first=suggestedGameId;
  pawn.click();await pause(80);
  result.controls=!$('show-all-games')&&flag.dataset.tooltip===flag.getAttribute('aria-label')&&[pawn,flag].every(n=>getComputedStyle(n).backgroundColor==='rgba(0, 0, 0, 0)'&&getComputedStyle(n).borderWidth==='0px');
  result.pool=[...$('roll-pools').children].map(n=>[n.textContent,n.firstChild.disabled]);
  result.focus=document.activeElement.value;
  $('roll-unique').click();escape();
  result.dismiss=!panel.matches(':popover-open')&&document.activeElement===pawn&&suggestedGameId===first;
  $('reroll-game').click();result.fresh=suggestedGameId!==first;
  pawn.click();await pause(40);
  $('roll-history').lastChild.click();result.jump=suggestedGameId===first&&document.activeElement===$('reroll-game');
  pawn.click();$('roll-pools').querySelector('[value="favorites"]').click();pawn.click();
  $('reroll-game').click();result.favorite=suggestedGameId;
  flag.click();result.returned=document.activeElement===$('random-game')&&visible().length===2;
  $('random-game').click();pawn.click();result.clean=$('roll-history').childElementCount===1&&!$('roll-unique').checked;
  escape();escape();result.escape=document.activeElement===$('random-game')&&!suggestedGameId;
 `,{width:320,live:true});
 assert.deepEqual(r.pool,[['All games (2)',false],['Favorites only (1)',false],['Recently added (0)',true]]);
 assert.equal(r.focus,'all');assert.equal(r.favorite,'castle');
 for(const key of ['controls','dismiss','fresh','jump','returned','clean','escape'])assert.equal(r[key],true,key);
});

test('no-repeat rolls exhaust a three-game pool and recent dates use the shelf range',()=>{
 const r=fullUI(sample+`
  gamesCache[0].addedAt=new Date().toISOString();
  Math.random=()=>0;
  $('random-game').click();
  const ids=[suggestedGameId];
  $('roll-options').click();$('roll-unique').click();$('roll-options').click();
  for(let i=0;i<3;i++){$('reroll-game').click();ids.push(suggestedGameId);}
  result.unique=new Set(ids.slice(0,3)).size;
  result.restarted=ids[3]===ids[0];
  $('roll-options').click();
  const recent=$('roll-pools').querySelector('[value="recent"]');
  result.count=recent.parentElement.textContent;recent.click();$('roll-options').click();
  $('reroll-game').click();result.recent=suggestedGameId===gamesCache[0].id;
 `,{live:true});
 assert.deepEqual(r,{unique:3,restarted:true,count:'Recently added (1)',recent:true});
});

test('Library sources extend Sort by inline without a harsh outline, wrap long names, scroll cleanly, and stay usable across palettes (#242)',()=>{
 for(const [width,height] of [[320,568],[390,640],[1280,720]]){
  const r=fullUI(`
   window.libraryViewSources=[
    {id:'long',name:'ExtremelyLongUnbrokenLibrarySourceNameForWrappingAndScrollVerification2026',state:'healthy',games:3},
    ...Array.from({length:12},(_,i)=>({id:'lib-'+i,name:'Collection Shelf '+(i+1),state:i%3===0?'critical':i%2===0?'degraded':'healthy',games:i+1}))
   ];
   window.libraryViewGames=[
    {id:'g1',name:'Alpha Quest',libraryID:'long',hasCover:false,favorite:false,fileCount:2,sizeBytes:1024},
    {id:'g2',name:'Beta Run',libraryID:'lib-11',hasCover:false,favorite:false,fileCount:2,sizeBytes:2048}
   ];
   await loadGames();await GameShelfLibraryView.refresh();
   $('sort-button').click();
   await pause(40);
   const menu=$('sort-menu'),lv=$('library-view'),panel=$('library-menu'),opts=$('library-view-select');
   const sortBtns=[...menu.querySelectorAll('[data-sort]')];
   result.beforeExpand={expanded:lv.getAttribute('aria-expanded'),panelHidden:panel.hidden,noBackButton:!$('library-back'),lvBorderTop:getComputedStyle(lv).borderTopWidth,lvBorder:getComputedStyle(lv).borderWidth};
   lv.click();
   await pause(40);
   const menuRect=menu.getBoundingClientRect(),lvRect=lv.getBoundingClientRect(),panelRect=panel.getBoundingClientRect();
   result.afterExpand={
    expanded:lv.getAttribute('aria-expanded'),
    panelHidden:panel.hidden,
    sortBtnsStillVisible:sortBtns.every(b=>b.getBoundingClientRect().height>0&&getComputedStyle(b).display!=='none'),
    belowLibraryRow:panelRect.top>=lvRect.bottom-1,
    insideSameMenu:panelRect.left>=menuRect.left-1&&panelRect.right<=menuRect.right+1,
    panelBorder:getComputedStyle(panel).borderWidth,
    menuOverflowX:Math.max(0,menu.scrollWidth-menu.clientWidth),
    scrollable:menu.scrollHeight>menu.clientHeight,
    inViewport:menuRect.left>=-1&&menuRect.right<=innerWidth+1&&menuRect.bottom<=innerHeight+1
   };
   // Scroll down to the final source and verify it can be chosen while keeping sort selection intact.
   const lastOpt=opts.lastElementChild;
   lastOpt.scrollIntoView({block:'nearest'});
   await pause(20);
   result.lastReachable=lastOpt.getBoundingClientRect().height>=(${width}<=900?44:28);
   // Toggle collapse via clicking Library row again keeps Sort by open.
   lv.click();
   result.toggledCollapsed=panel.hidden&&lv.getAttribute('aria-expanded')==='false'&&!menu.classList.contains('hidden');
   // Re-expand, choose the long-named library (keeps Sort by menu open), verify readout + sort intact, then switch back to All libraries.
   lv.click();
   opts.querySelector('[data-library="long"]').click();
   result.longChosen=[GameShelfLibraryView.selected(),$('library-current').textContent,currentSort,menu.classList.contains('hidden')];
   opts.querySelector('[data-library=""]').click();
   result.allRestored=[GameShelfLibraryView.selected(),$('library-current').textContent];
   // Check softened boundary & focus visibility across all 17 palettes.
   const paletteFailures=[];
   for(const theme of ['classic','light','dark','retro','neon','cartridge','cosmos','ion','rose','midnight','lattice','rain','storm','autumn','spring','summer','winter']){
    document.documentElement.dataset.theme=theme;
    if(getComputedStyle(lv).borderTopWidth!=='0px'||getComputedStyle(panel).borderWidth!=='0px')paletteFailures.push(theme);
   }
   result.paletteFailures=paletteFailures;
   // Verify reduced motion disables chevron transition.
   document.body.classList.add('gs-no-animations');
   result.reducedMotionTransition=getComputedStyle(lv,'::after').transitionDuration;
  `,{width,height,live:true});
  assert.deepEqual(r.beforeExpand,{expanded:'false',panelHidden:true,noBackButton:true,lvBorderTop:'0px',lvBorder:'0px'},`${width}x${height}`);
  assert.equal(r.afterExpand.expanded,'true',`${width}x${height}`);
  assert.equal(r.afterExpand.panelHidden,false,`${width}x${height}`);
  assert.equal(r.afterExpand.sortBtnsStillVisible,true,`${width}x${height}`);
  assert.equal(r.afterExpand.belowLibraryRow,true,`${width}x${height}`);
  assert.equal(r.afterExpand.insideSameMenu,true,`${width}x${height}`);
  assert.equal(r.afterExpand.panelBorder,'0px',`${width}x${height}`);
  assert.ok(r.afterExpand.menuOverflowX<=1,JSON.stringify({width,height,afterExpand:r.afterExpand}));
  assert.equal(r.afterExpand.scrollable,true,`${width}x${height}`);
  assert.equal(r.afterExpand.inViewport,true,JSON.stringify({width,height,afterExpand:r.afterExpand}));
  assert.equal(r.lastReachable,true,`${width}x${height}`);
  assert.equal(r.toggledCollapsed,true,`${width}x${height}`);
  assert.deepEqual(r.longChosen,['long','ExtremelyLongUnbrokenLibrarySourceNameForWrappingAndScrollVerification2026','all',false],`${width}x${height}`);
  assert.deepEqual(r.allRestored,['','All libraries'],`${width}x${height}`);
  assert.deepEqual(r.paletteFailures,[],`${width}x${height}`);
  assert.equal(r.reducedMotionTransition,'0s',`${width}x${height}`);
 }
});

test('Sort by removes on-page heading, shows sort toast, hides restricted health, unifies padding, and multi-selects libraries in place (#249)',()=>{
 const r=fullUI(`
  window.libraryViewSources=[
   {id:'lib-a',name:'PC Shelf',state:'restricted',games:2},
   {id:'lib-b',name:'NAS Archive',state:'healthy',games:1},
   {id:'lib-c',name:'Handhelds',state:'degraded',games:1}
  ];
  window.libraryViewGames=[
   {id:'g1',name:'Alpha',libraryID:'lib-a',hasCover:false,favorite:true,fileCount:1,sizeBytes:100},
   {id:'g2',name:'Beta',libraryID:'lib-a',hasCover:false,favorite:false,fileCount:1,sizeBytes:200},
   {id:'g3',name:'Gamma',libraryID:'lib-b',hasCover:false,favorite:false,fileCount:1,sizeBytes:300},
   {id:'g4',name:'Delta',libraryID:'lib-c',hasCover:false,favorite:false,fileCount:1,sizeBytes:400}
  ];
  await loadGames();await GameShelfLibraryView.refresh();
  result.noHeading=!$('sort-heading');
  $('sort-button').click();
  $('library-view').click();
  await pause(40);
  const sortBtn=$('sort-menu').querySelector('[data-sort="az"]');
  const allLibBtn=$('library-view-select').querySelector('[data-library=""]');
  const libABtn=$('library-view-select').querySelector('[data-library="lib-a"]');
  const libBBtn=$('library-view-select').querySelector('[data-library="lib-b"]');
  const libCBtn=$('library-view-select').querySelector('[data-library="lib-c"]');
  // Restricted health omits "Health hidden" text and tooltip completely.
  result.restrictedText=libABtn.querySelector('small').textContent;
  result.restrictedTitle=libABtn.querySelector('small').title;
  result.roles=[allLibBtn.getAttribute('role'),libABtn.getAttribute('role')];
  // Uniform button widths, left edges, and padding between Sort options and Library options.
  const sr=sortBtn.getBoundingClientRect(),ar=allLibBtn.getBoundingClientRect(),lr=libABtn.getBoundingClientRect();
  const sp=getComputedStyle(sortBtn),ap=getComputedStyle(allLibBtn),lp=getComputedStyle(libABtn);
  result.uniform={
   widthDelta:Math.max(Math.abs(sr.width-ar.width),Math.abs(sr.width-lr.width)),
   leftDelta:Math.max(Math.abs(sr.left-ar.left),Math.abs(sr.left-lr.left)),
   padLeft:[sp.paddingLeft,ap.paddingLeft,lp.paddingLeft],
   padRight:[sp.paddingRight,ap.paddingRight,lp.paddingRight]
  };
  const visible=()=>[...document.querySelectorAll('.gs-card')].filter(c=>c.style.display!=='none').map(c=>c.dataset.id).sort();
  // Select first library: menu stays open!
  libABtn.click();
  result.afterA={
   menuOpen:!$('sort-menu').classList.contains('hidden'),
   panelOpen:!$('library-menu').hidden,
   current:$('library-current').textContent,
   ids:GameShelfLibraryView.selectedIds(),
   visible:visible()
  };
  // Select second library: multi-select works, menu stays open!
  $('library-view-select').querySelector('[data-library="lib-b"]').click();
  result.afterAB={
   menuOpen:!$('sort-menu').classList.contains('hidden'),
   current:$('library-current').textContent,
   ariaLabel:$('sort-button').getAttribute('aria-label'),
   ids:GameShelfLibraryView.selectedIds(),
   visible:visible()
  };
  // Selecting third (all libraries) gracefully switches back to All libraries.
  $('library-view-select').querySelector('[data-library="lib-c"]').click();
  result.afterAll={
   menuOpen:!$('sort-menu').classList.contains('hidden'),
   current:$('library-current').textContent,
   ids:GameShelfLibraryView.selectedIds(),
   allChecked:$('library-view-select').querySelector('[data-library=""]').getAttribute('aria-checked'),
   visible:visible()
  };
  // Select A then click A again deselects back to All libraries.
  $('library-view-select').querySelector('[data-library="lib-a"]').click();
  $('library-view-select').querySelector('[data-library="lib-a"]').click();
  result.afterToggleOff=[$('library-current').textContent,GameShelfLibraryView.selectedIds(),!$('sort-menu').classList.contains('hidden')];
  // Clicking a Sort option above closes the menu and shows toast feedback.
  $('sort-menu').querySelector('[data-sort="favorites"]').click();
  result.afterSort={
   menuClosed:$('sort-menu').classList.contains('hidden'),
   toast:$('notification-text').textContent
  };
 `,{width:1280,height:900,live:true});
 assert.equal(r.noHeading,true);
 assert.equal(r.restrictedText,'2 games');
 assert.equal(r.restrictedTitle,'');
 assert.deepEqual(r.roles,['menuitemcheckbox','menuitemcheckbox']);
 assert.ok(r.uniform.widthDelta<1,JSON.stringify(r.uniform));
 assert.ok(r.uniform.leftDelta<1,JSON.stringify(r.uniform));
 assert.deepEqual(r.uniform.padLeft,['14px','14px','14px']);
 assert.deepEqual(r.uniform.padRight,['34px','34px','34px']);
 assert.deepEqual(r.afterA,{menuOpen:true,panelOpen:true,current:'PC Shelf',ids:['lib-a'],visible:['g1','g2']});
 assert.deepEqual(r.afterAB,{menuOpen:true,current:'2 libraries',ariaLabel:'Sort by, Libraries: PC Shelf, NAS Archive',ids:['lib-a','lib-b'],visible:['g1','g2','g3']});
 assert.deepEqual(r.afterAll,{menuOpen:true,current:'All libraries',ids:[],allChecked:'true',visible:['g1','g2','g3','g4']});
 assert.deepEqual(r.afterToggleOff,['All libraries',[],true]);
 assert.deepEqual(r.afterSort,{menuClosed:true,toast:'Showing: Favorites'});
});
