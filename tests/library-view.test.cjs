const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),{pathToFileURL}=require('node:url');
const {fullUI}=require('./browser-fixture.cjs');
function screenshot(name){if(!process.env.CI&&!process.env.GAMESHELF_SCREENSHOTS)return null;const directory=path.resolve(__dirname,'../reports/screenshots');fs.mkdirSync(directory,{recursive:true});return path.join(directory,name+'.png');}
const icon=pathToFileURL(path.resolve(__dirname,'../web/gameshelf_icon.png')).href,placeholder=pathToFileURL(path.resolve(__dirname,'../web/placeholder.png')).href;
const visualSetup=`$('gs-logo-icon').src=${JSON.stringify(icon)};showGameTitles=true;localStorage.setItem('gameshelf:show-game-titles','true');$('show-game-titles').checked=true;document.body.classList.add('gs-show-game-titles');for(const card of document.querySelectorAll('.gs-card')){const image=card.querySelector('.gs-cover-image');setCoverImage(image,card.querySelector('.gs-card-cover'),${JSON.stringify(placeholder)},card.dataset.name);await image.decode();}await $('gs-logo-icon').decode();`;
const sample=`
 window.libraryViewSources=[{id:'family',name:'Family Games',state:'healthy',games:2},{id:'archive',name:'Archive Games',state:'critical',games:1}];
 window.libraryViewGames=[{id:'orbital',name:'Orbital Runner',libraryID:'family',hasCover:false,favorite:false,fileCount:3,sizeBytes:2048000},{id:'castle',name:'Castle Quest',libraryID:'family',hasCover:false,favorite:true,fileCount:8,sizeBytes:10485760},{id:'archive-game',name:'Deep Archive',libraryID:'archive',hasCover:false,favorite:false,unavailable:true,fileCount:4,sizeBytes:4194304}];
 await loadGames();await GameShelfLibraryView.refresh();
 const choose=id=>{$('sort-button').click();$('library-view').click();[...$('library-view-select').children].find(item=>item.dataset.library===id).click();};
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
 result.chosen=[GameShelfLibraryView.selected(),document.activeElement.id,visible()];
 $('sort-button').click();key('End');key('ArrowRight');key('ArrowLeft');key('Escape');
 result.closed=[$('sort-button').getAttribute('aria-expanded'),document.activeElement.id];
 `,{width:320,live:true});
 assert.equal(r.initial,'');assert.equal(r.parent,'library-view');assert.equal(r.all,'true');
 assert.equal(r.refresh,'archive');assert.equal(r.back,'library-view');
 assert.deepEqual(r.chosen,['family','sort-button',['castle','orbital']]);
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
