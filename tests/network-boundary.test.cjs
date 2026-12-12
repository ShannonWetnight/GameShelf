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
  $('network-boundary-confirmed').click();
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
 assert.equal(r.initial,false);assert.equal(r.blocked,true);assert.match(r.message,/access and link restrictions/);
 assert.equal(r.focus,'network-boundary-confirmed');assert.equal(r.sent,true);assert.equal(r.nameRetains,true);
 assert.deepEqual(r.resets,Array(7).fill(true));assert.equal(r.protocolReset,true);
});

test('every protocol requires one explicit confirmation after the connection fields before adding', () => {
 const r = fullUI(`
  $('setup-add-network').click();await pause();
  const dialog=$('network-editor-dialog'),box=$('network-boundary-confirmed');
  result.labels=[...dialog.querySelectorAll('input[type=checkbox]')].map(input=>input.labels[0].innerText);
  result.description=box.ariaDescribedByElements.map(el=>el.textContent).join(' ');
  result.afterFields=!!($('network-advanced').compareDocumentPosition(box)&Node.DOCUMENT_POSITION_FOLLOWING);
  result.disclosures=[...dialog.querySelectorAll('summary')].map(el=>el.textContent);
  $('network-url').value='smb://nas/games';$('network-url').dispatchEvent(new Event('input'));
  result.blocked=[];
  for(const protocol of ['smb','nfs','sftp','webdav','ftp','ftps']){
   box.click();
   $('network-protocol').value=protocol;$('network-protocol').dispatchEvent(new Event('change'));
   dialog.scrollTop=0;
   $('network-use').click();await pause();
   const label=box.labels[0].getBoundingClientRect();
   const visible=label.top>=dialog.getBoundingClientRect().top && label.bottom<=dialog.querySelector('.gs-network-editor-actions').getBoundingClientRect().top;
   result.blocked.push(dialog.open && !box.checked && document.activeElement===box && visible);
  }
  result.sent=requests.some(item=>item.url==='/api/network-test');
 `, {setup:true,width:320,live:true});
 assert.equal(r.labels.length,1);
 assert.match(r.labels[0],/limits access to this library.*blocks links and aliases/);
 assert.match(r.description,/subfolder.*cannot verify/);
 assert.equal(r.afterFields,true);
 assert.doesNotMatch(r.disclosures.join(' '),/boundary/i);
 assert.deepEqual(r.blocked,Array(6).fill(true));
 assert.equal(r.sent,false);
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
