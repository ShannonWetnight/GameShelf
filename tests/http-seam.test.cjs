const { test } = require('node:test');
const assert = require('node:assert/strict');
const { createClient, describeTarget } = require('../web/http.js');
const { fullUI } = require('./browser-fixture.cjs');

test('GameShelfHTTP preserves Request/init semantics, merges headers without mutating init, and retries cloned Requests', async () => {
  const seen = [];
  let token = '';
  const client = createClient(async (input, init) => {
    const isReq = input instanceof Request;
    const headers = new Headers(init?.headers !== undefined ? init.headers : isReq ? input.headers : undefined);
    const bodyText = isReq ? await input.text() : (init?.body || '');
    seen.push({
      url: isReq ? input.url : String(input),
      method: init?.method || (isReq ? input.method : 'GET'),
      custom: headers.get('X-Custom'),
      pin: headers.get('X-GameShelf-PIN'),
      body: bodyText
    });
    if (seen.length === 1) {
      return new Response(JSON.stringify({ code: 'pin_required' }), { status: 423, headers: { 'Content-Type': 'application/json' } });
    }
    return new Response(JSON.stringify({ ok: true }), { status: 200, headers: { 'Content-Type': 'application/json' } });
  }, { baseHref: 'http://localhost:8080/' });

  client.use({
    name: 'auth',
    prepare(ctx) {
      if (ctx.sameOrigin && token) ctx.setHeader('X-GameShelf-PIN', token);
    },
    async after(ctx, response) {
      if (response.status === 423 && ctx.canRetry) {
        const detail = await ctx.readJSON(response);
        if (detail?.code === 'pin_required') {
          token = 'tok-123';
          return { retry: true };
        }
      }
    }
  });

  const req = new Request('http://localhost:8080/api/cover-fit/alpha', {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json', 'X-Custom': 'keep-me' },
    body: JSON.stringify({ stretch: true })
  });
  const res = await client.fetch(req);
  assert.equal(res.status, 200);
  assert.deepEqual(await res.json(), { ok: true });
  assert.equal(seen.length, 2);
  assert.deepEqual(seen[0], {
    url: 'http://localhost:8080/api/cover-fit/alpha',
    method: 'PUT',
    custom: 'keep-me',
    pin: null,
    body: '{"stretch":true}'
  });
  assert.deepEqual(seen[1], {
    url: 'http://localhost:8080/api/cover-fit/alpha',
    method: 'PUT',
    custom: 'keep-me',
    pin: 'tok-123',
    body: '{"stretch":true}'
  });

  // Verify init.headers replaces Request.headers per Fetch spec and caller init is never mutated.
  const callerInit = { headers: [['X-Override', 'yes']] };
  await client.fetch(new Request('http://localhost:8080/api/ping', { headers: { 'X-Custom': 'old' } }), callerInit);
  assert.deepEqual(callerInit.headers, [['X-Override', 'yes']]);
  assert.equal(seen[2].custom, null);
  assert.equal(seen[2].pin, 'tok-123');
});

test('GameShelfHTTP enforces cross-origin isolation, file:// path resolution, raw bypass, and interceptor lifecycle', async () => {
  const calls = [];
  const client = createClient(async (input, init) => {
    const headers = new Headers(init?.headers);
    calls.push({ url: String(input), pin: headers.get('X-GameShelf-PIN') });
    return new Response(JSON.stringify({ code: 'profile_required' }), { status: 401, headers: { 'Content-Type': 'application/json' } });
  }, { baseHref: 'http://localhost:8080/' });

  let saw401 = 0;
  const offAuth = client.use({
    name: 'auth',
    prepare(ctx) {
      if (ctx.sameOrigin && ctx.pathname.startsWith('/api/')) ctx.setHeader('X-GameShelf-PIN', 'secret');
    }
  });
  // Registering same name replaces rather than stacks.
  client.use({
    name: 'auth',
    prepare(ctx) {
      if (ctx.sameOrigin && ctx.pathname.startsWith('/api/')) ctx.setHeader('X-GameShelf-PIN', 'replaced');
    }
  });
  const offProfile = client.use({
    name: 'profiles',
    async after(ctx, response) {
      if (ctx.intercept && response.status === 401) {
        const body = await ctx.readJSON(response);
        if (body?.code === 'profile_required') saw401++;
      }
    }
  });

  const same = await client.fetch('/api/games');
  assert.equal(same.status, 401);
  assert.deepEqual(await same.json(), { code: 'profile_required' });
  assert.equal(calls[0].pin, 'replaced');
  assert.equal(saw401, 1);

  await client.fetch('https://external.example/api/games');
  assert.equal(calls[1].pin, null);

  await client.raw('/api/access/unlock');
  assert.equal(calls[2].pin, null);
  assert.equal(saw401, 2); // external saw 401, raw did NOT increment

  offAuth();
  offProfile();
  const fileTarget = describeTarget('/api/access/unlock?x=1', 'file:///C:/tmp/test.html');
  assert.equal(fileTarget.sameOrigin, true);
  assert.equal(fileTarget.pathname, '/api/access/unlock');
});

test('integrated access and profiles interceptors preserve Request retries, menu headers, and 401 profile-required flow', () => {
  const r = fullUI(`
    // 1. 423 retry with Request object carrying JSON body and custom header
    const putReq = new Request(new URL('/api/cover-fit/game', location.href), {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', 'X-Client-Check': 'kept' },
      body: JSON.stringify({ stretch: true })
    });
    const pending = fetch(putReq);
    await pause(80);
    result.pinOpened = $('pin-dialog').open;
    $('pin-entry').value = '7392';
    $('pin-form').requestSubmit();
    const putRes = await pending;
    result.putStatus = putRes.status;
    result.putBody = await putRes.json();
    const coverCalls = requests.filter(item => item.url === '/api/cover-fit/game');
    result.retryCount = coverCalls.length;
    result.keptHeader = coverCalls.every(item => item.headers['x-client-check'] === 'kept');
    result.retryHasPin = Boolean(coverCalls[1]?.headers['x-gameshelf-pin']);

    // 2. Single-use permit was consumed on retry; second call without menu approval prompts again, cancelling returns 403
    const secondPending = fetch('/api/cover-fit/game', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ stretch: false })
    });
    await pause(80);
    result.reprompted = $('pin-dialog').open;
    $('pin-cancel').click();
    const cancelRes = await secondPending;
    result.cancelStatus = cancelRes.status;

    // 3. 401 profile_required clears identity state and re-opens picker via single HTTP seam while returning unconsumed 401
    profileState.enabled = true;
    profileState.profiles = [{ id: 'jamie', nickname: 'Jamie', roles: ['child'], pinRequired: false }];
    window.forceProfileNeeded = true;
    window.libraryViewSources = { code: 'profile_required' };
    window.libraryViewStatus = 401;
    const res401 = await fetch('/api/libraries');
    await pause(120);
    result.status401 = res401.status;
    result.body401 = await res401.json();
    result.pickerOpened = $('profile-picker').open;
    result.profileRequiredClass = document.body.classList.contains('gs-profile-required');
  `, { withProfiles: true, configured: true, rules: { covers: { mode: 'pin' } }, live: true });

  assert.equal(r.pinOpened, true);
  assert.equal(r.putStatus, 200);
  assert.deepEqual(r.putBody, { coverStretch: true });
  assert.equal(r.retryCount, 2);
  assert.equal(r.keptHeader, true);
  assert.equal(r.retryHasPin, true);
  assert.equal(r.reprompted, true);
  assert.equal(r.cancelStatus, 403);
  assert.equal(r.status401, 401);
  assert.deepEqual(r.body401, { code: 'profile_required' });
  assert.equal(r.pickerOpened, true);
  assert.equal(r.profileRequiredClass, true);
});
