/* Compact settings keep descriptions available to the controls and assistive tech. */
(()=>{
 let next=0;
 for(const row of document.querySelectorAll('#settings-dialog .gs-theme-option,#settings-dialog .gs-settings-option,#settings-dialog .gs-settings-backup,#library-manager-dialog .gs-settings-backup')){
  const small=row.querySelector('small'),name=row.querySelector('strong');if(!small||!name)continue;
  const help=small.textContent.trim();small.id||='gs-settings-help-'+(++next);small.hidden=true;name.dataset.tooltip=help;
  for(const control of row.querySelectorAll('input:not([type="hidden"]),select,button')){
   const ids=new Set((control.getAttribute('aria-describedby')||'').split(/\s+/).filter(Boolean));ids.add(small.id);control.setAttribute('aria-describedby',[...ids].join(' '));
   control.dataset.helpTooltip||=help;
   if(control.matches('button')&&control.textContent.trim()==='Configure'&&!control.hasAttribute('aria-label'))control.setAttribute('aria-label','Configure '+name.textContent.trim());
  }
 }
})();
