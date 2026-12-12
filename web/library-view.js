/* Named library browsing uses server-filtered labels and cached health only. */
(() => {
 const get=id=>document.getElementById(id);
 const menu=get('sort-menu'),sort=get('sort-button'),trigger=get('library-view');
 const panel=get('library-menu'),options=get('library-view-select');
 const labels={healthy:'Online',degraded:'Connection issue',critical:'Offline',unknown:'Not checked',disabled:'Not monitored',restricted:'Health hidden'};
 let libraries=[],selected='',generation=0,unavailable=false;
 const allows=game=>!selected||game?.libraryID===selected;

 function back(){
  panel.hidden=true;
  trigger.setAttribute('aria-expanded','false');
  menu.scrollTop=0;
 }

 function render(){
  const focused=options.contains(document.activeElement)?document.activeElement.dataset.library:null;
  const current=libraries.find(item=>item.id===selected);
  trigger.hidden=libraries.length<2;
  const name=current?.name||'All libraries';
  get('library-current').textContent=name;
  sort.setAttribute('aria-label',current?'Sort by, Library: '+name:'Sort by');
  sort.classList.toggle('gs-filtered',Boolean(current));
  if(trigger.hidden&&!panel.hidden){
   back();
   menu.querySelector('[data-sort].active')?.focus();
  }
  options.replaceChildren();
  for(const item of [{id:'',name:'All libraries'},...libraries]){
   const button=document.createElement('button');
   button.type='button';
   button.tabIndex=-1;
   button.dataset.library=item.id;
   button.setAttribute('role','menuitemradio');
   button.setAttribute('aria-checked',String(item.id===selected));
   button.classList.toggle('active',item.id===selected);
   button.textContent=item.name;
   if(item.id){
    const info=document.createElement('small');
    info.textContent=(unavailable?'Status unavailable':labels[item.state])+' · '+item.games+(item.games===1?' game':' games');
    if(!unavailable)info.title=item.state==='restricted'
     ?'Your current profile or shared permissions hide library health.'
     :'Last recorded connection check. Use Library Manager to check again.';
    button.append(info);
   }
   options.append(button);
  }
  if(focused!=null&&!panel.hidden){
   const previous=Array.from(options.children).find(item=>item.dataset.library===focused);
   (previous||options.querySelector('.active')).focus();
  }
 }

 function bindMenu(close){
  trigger.addEventListener('click',()=>{
   panel.hidden=false;
   trigger.setAttribute('aria-expanded','true');
   menu.scrollTop=0;
   options.querySelector('.active').focus();
  });
  get('library-back').addEventListener('click',()=>{back();trigger.focus();});
  options.addEventListener('click',event=>{
   const choice=event.target.closest('button[data-library]');
   if(!choice)return;
   selected=choice.dataset.library;
   close();
   sort.focus();
   clearSuggestion();
   render();
   applySearchFilter();
  });
  const visibleItems=()=>Array.from(menu.querySelectorAll('button')).filter(item=>item.getClientRects().length);
  sort.addEventListener('keydown',event=>{
   if(!['ArrowDown','ArrowUp'].includes(event.key))return;
   event.preventDefault();
   if(menu.classList.contains('hidden'))sort.click();
   const items=visibleItems();
   (event.key==='ArrowDown'?items[0]:items.at(-1)).focus();
  });
  menu.addEventListener('keydown',event=>{
   const key=event.key;
   if(key==='Tab'){
    close();
    sort.focus();
    return;
   }
   if(key==='ArrowRight'&&event.target===trigger)trigger.click();
   else if(!panel.hidden&&(key==='ArrowLeft'||key==='Escape'))get('library-back').click();
   else {
    const items=visibleItems();
    const index=items.indexOf(event.target);
    if(key==='Home')items[0].focus();
    else if(key==='End')items.at(-1).focus();
    else if(key==='ArrowDown'||key==='ArrowUp')items[(index+(key==='ArrowDown'?1:-1)+items.length)%items.length].focus();
    else if(key.length===1&&key!==' '&&!event.ctrlKey&&!event.altKey&&!event.metaKey){
     items.slice(index+1).concat(items.slice(0,index+1)).find(item=>item.textContent.trim().toLowerCase().startsWith(key.toLowerCase()))?.focus();
    }else return;
   }
   event.preventDefault();
   event.stopPropagation();
  });
 }
 async function refresh(){
  const request=++generation;
  try{
   const response=await fetch('/api/libraries',{cache:'no-store'});if(request!==generation)return;if([401,403,428].includes(response.status)){clear();return;}if(!response.ok)throw Error('Library list unavailable');
   const data=await response.json();if(request!==generation)return;
   if(!Array.isArray(data)||data.some(item=>!item||typeof item.id!=='string'||!item.id||typeof item.name!=='string'||!Object.hasOwn(labels,item.state)||!Number.isInteger(item.games)||item.games<0))throw Error('Invalid library list');
   libraries=data;
   unavailable=false;
   if(libraries.length<2||!libraries.some(item=>item.id===selected))selected='';
   render();
   applySearchFilter();
  }catch{if(request===generation){unavailable=true;render();}}
 }
 function clear(){generation++;libraries=[];selected='';unavailable=false;render();}
 function reset(){selected='';render();}
 render();
 setInterval(()=>{if(hasLoadedGames&&!document.hidden&&!document.body.classList.contains('gs-profile-required')&&!document.body.classList.contains('gs-needs-setup'))refresh();},30000);
 window.GameShelfLibraryView={allows,back,bindMenu,clear,reset,refresh,selected:()=>selected};
})();
