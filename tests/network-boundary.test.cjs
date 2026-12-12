const { test } = require('node:test');
const assert = require('node:assert/strict');
const { fullUI } = require('./browser-fixture.cjs');

test('network location editor omits server-boundary checkbox and tests connections cleanly without it', () => {
 const r = fullUI(`
  $('setup-add-network').click();await pause();
  result.hasCheckbox=!!$('network-boundary-confirmed');
  result.hasNote=!!$('network-boundary-note');
  result.hasPermissionsNote=!$('network-permissions-note').hidden && $('network-permissions-note').textContent.includes('read-only');
  $('network-url').value='smb://nas/games';$('network-url').dispatchEvent(new Event('input'));
  $('network-test').click();await pause();
  const lastBody=JSON.parse(requests.filter(item=>item.url==='/api/network-test').at(-1).body);
  result.tested=requests.filter(item=>item.url==='/api/network-test').length===1;
  result.hasBoundaryProp=Object.prototype.hasOwnProperty.call(lastBody,'serverBoundaryConfirmed');
  result.message=$('notification-text').textContent;
 `, { setup:true });
 assert.equal(r.hasCheckbox,false);
 assert.equal(r.hasNote,false);
 assert.equal(r.hasPermissionsNote,true);
 assert.equal(r.tested,true);
 assert.equal(r.hasBoundaryProp,false);
 assert.match(r.message,/Connected/);
});

test('every protocol can add a network location cleanly without a server-boundary checkbox', () => {
 const r = fullUI(`
  $('setup-add-network').click();await pause();
  const dialog=$('network-editor-dialog');
  result.checkboxes=dialog.querySelectorAll('input[type=checkbox]').length;
  result.added=[];
  for(const protocol of ['smb','nfs','sftp','webdav','ftp','ftps']){
   if(!dialog.open){$('setup-add-network').click();await pause();}
   $('network-protocol').value=protocol;$('network-protocol').dispatchEvent(new Event('change'));
   $('network-url').value=(protocol==='webdav'?'https':protocol)+'://nas-'+protocol+'/games';
   $('network-url').dispatchEvent(new Event('input'));
   $('network-use').click();await pause(120);
   result.added.push(!dialog.open);
  }
  result.count=document.querySelectorAll('#setup-source-list .gs-source-card[data-source-key^="network:"]').length;
 `, {setup:true,width:320,live:true});
 assert.equal(r.checkboxes,0);
 assert.deepEqual(r.added,Array(6).fill(true));
 assert.equal(r.count,6);
});

test('legacy network sources edit and save cleanly without boundary reconfirmation', () => {
 const r=fullUI(`
  config.sources=[{id:'legacy-nas',protocol:'smb',url:'smb://nas/games',name:'Legacy NAS',username:'reader',hasPassword:true,serverBoundaryConfirmed:false}];
  await loadServerSettings();$('build-info').click();$('settings-advanced').click();await pause();$('open-library-manager').click();await pause();$('open-server-settings').click();await pause();
  document.querySelector('#server-source-list [aria-label="Edit Legacy NAS"]').click();await pause();
  result.hasCheckbox=!!$('network-boundary-confirmed');
  $('network-name').value='Updated NAS';$('network-name').dispatchEvent(new Event('input'));
  $('network-use').click();await pause(150);
  result.closed=!$('network-editor-dialog').open;
  result.updated=document.querySelector('#server-source-list').textContent.includes('Updated NAS');
 `);
 assert.equal(r.hasCheckbox,false);
 assert.equal(r.closed,true);
 assert.equal(r.updated,true);
});
