const {test}=require('node:test');
const assert=require('node:assert/strict');
const {fullUI}=require('./browser-fixture.cjs');

for(const width of [320,390])test(`mobile shelf fills ${width}px without scrollbar gutters and remains scrollable`,()=>{
 const r=fullUI(`
  const grid=document.querySelector('.gs-grid'),card=grid.querySelector('.gs-card');
  for(let i=0;i<8;i++)grid.append(card.cloneNode(true));
  result.palettes=[];
  for(const theme of ['classic','light','dark','retro','neon','cartridge','cosmos','ion','rose','midnight','lattice','rain','storm','autumn']){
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

test('opening details synchronizes the Playlist accessible action',()=>{
 const r=fullUI(`
  document.querySelector('.gs-card-cart').click();document.querySelector('.gs-card-info').click();await pause();
  result.label=$('game-details-cart').getAttribute('aria-label');
 `);
 assert.equal(r.label,'Remove from Playlist');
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

for(const width of [320,390])test(`library file targets and cover upload focus work in every palette at ${width}px`,()=>{
 const r=fullUI(`
  document.querySelector('.gs-card-info').click();$('edit-game-cover').click();await pause();
  $('cover-editor-file').focus();result.focus=getComputedStyle(document.querySelector('.gs-cover-preview-upload')).outlineStyle;
  result.editorOverflow=$('cover-editor-dialog').scrollWidth>$('cover-editor-dialog').clientWidth+1;
  $('cover-editor-cancel').click();await pause();$('game-details-download-summary').click();await pause();
  const link=document.createElement('a');link.href='#';link.setAttribute('aria-label','Download example');const item=document.createElement('li'),name=document.createElement('span'),size=document.createElement('span');name.textContent='Install/a-long-example-name.txt';size.textContent='41.0 B';item.append(name,size,link);$('game-files-list').append(item);
  result.themes=[];
  for(const theme of ['classic','light','dark','retro','neon','cartridge','cosmos','ion','rose','midnight','lattice','rain','storm','autumn']){
   document.documentElement.dataset.theme=theme;const box=link.getBoundingClientRect();
   result.themes.push({theme,w:box.width,h:box.height,visible:getComputedStyle(link).opacity,separate:name.getBoundingClientRect().right<=box.left+1&&box.right<=size.getBoundingClientRect().left+1,overflow:$('game-files-dialog').scrollWidth>$('game-files-dialog').clientWidth+1});
  }
 `,{width,live:true});
 assert.equal(r.focus,'solid');
 assert.equal(r.editorOverflow,false);
 for(const x of r.themes){assert.ok(x.w>=44&&x.h>=44,JSON.stringify(x));assert.equal(x.visible,'1',x.theme);assert.equal(x.separate,true,x.theme);assert.equal(x.overflow,false,x.theme);}
});
