const { test } = require('node:test');
const assert = require('node:assert/strict');
const { fullUI } = require('./browser-fixture.cjs');

test('network boundary starts unconfirmed, blocks requests, and resets after connection changes', () => {
 const r = fullUI(`
  $('setup-add-network').click();$('network-url').value='smb://nas/games';$('network-url').dispatchEvent(new Event('input'));
  result.initial=$('network-boundary-confirmed').checked;
  $('network-test').click();await pause();
  result.blocked=requests.filter(item=>item.url==='/api/network-test').length===0;
  result.message=$('notification-text').textContent;
  result.focus=document.activeElement.id;
  $('network-boundary-confirmed').checked=true;$('network-boundary-confirmed').dispatchEvent(new Event('change'));
  $('network-test').click();await pause();
  result.sent=JSON.parse(requests.filter(item=>item.url==='/api/network-test').at(-1).body).serverBoundaryConfirmed;
  $('network-name').value='NAS';$('network-name').dispatchEvent(new Event('input'));
  result.nameRetains=$('network-boundary-confirmed').checked;
  result.resets=[];
  for(const field of ['network-url','network-username','network-password','network-domain','network-uid','network-gid','network-nfs-version']){
   $('network-boundary-confirmed').checked=true;$(field).dispatchEvent(new Event('input'));result.resets.push(!$('network-boundary-confirmed').checked);
  }
  $('network-boundary-confirmed').checked=true;$('network-protocol').value='sftp';$('network-protocol').dispatchEvent(new Event('change'));
  result.protocolReset=!$('network-boundary-confirmed').checked;
 `, { setup:true });
 assert.equal(r.initial,false);assert.equal(r.blocked,true);assert.match(r.message,/server-side library boundary/);
 assert.equal(r.focus,'network-boundary-confirmed');assert.equal(r.sent,true);assert.equal(r.nameRetains,true);
 assert.deepEqual(r.resets,Array(7).fill(true));assert.equal(r.protocolReset,true);
});

test('legacy network sources need confirmation when edited; saved confirmation survives reopening', () => {
 const r=fullUI(`
  config.sources=[{id:'legacy-nas',protocol:'smb',url:'smb://nas/games',name:'Legacy NAS',username:'reader',hasPassword:true}];
  await loadServerSettings();$('build-info').click();$('settings-advanced').click();await pause();$('open-library-manager').click();await pause();$('open-server-settings').click();await pause();
  document.querySelector('#server-source-list [aria-label="Edit Legacy NAS"]').click();await pause();
  result.legacy=$('network-boundary-confirmed').checked;
  $('network-boundary-confirmed').checked=true;$('network-use').click();await pause(150);
  document.querySelector('#server-source-list [aria-label="Edit Legacy NAS"]').click();await pause();
  result.reopened=$('network-boundary-confirmed').checked;
 `);
 assert.equal(r.legacy,false);assert.equal(r.reopened,true);
});
