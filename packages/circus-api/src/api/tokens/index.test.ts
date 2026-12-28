import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { once } from 'node:events';
import { test, before, after } from 'node:test';
import WebSocket from 'ws';
import type { TestHttpClient } from '../../test/util-http.ts';
import { createTestHttpClient } from '../../test/util-http.ts';
import { setUpMongoFixture } from '../../test/util-mongo.ts';
import type { ApiTest } from '../../test/util-routes.ts';
import { setUpAppForRoutesTest } from '../../test/util-routes.ts';
import { adminCliMongoConfig, runAdminCli } from '../../test/util-admin-cli.ts';
import httpStatus from 'http-status';

let apiTest: ApiTest, client: TestHttpClient;
before(async () => {
  apiTest = await setUpAppForRoutesTest({
    rsWebsocketVolumeConnectionHandlerCreator:
      ({ authFunctionProvider }) =>
      (socket, request) => {
        const allowed = authFunctionProvider(request);
        socket.on('message', async () => {
          socket.send(
            JSON.stringify([
              await allowed('111.222.333.444.444'),
              await allowed('111.222.333.444.777')
            ])
          );
        });
      }
  });
  client = apiTest.clients.alice;
});
after(async () => await apiTest.tearDown());

test('creates, lists, and deletes an access token', async () => {
  const res1 = await client.post('/api/tokens', { description: 'stella' });
  assert.equal(res1.status, httpStatus.CREATED);
  const tokenId = res1.data.tokenId;
  const keyClient = createTestHttpClient(apiTest.url, {
    Authorization: `Bearer ${res1.data.accessToken}`
  });
  assert.equal((await keyClient.get('/api/login-info')).status, httpStatus.OK);

  const res2 = await client.get('/api/tokens');
  assert.equal(res2.status, httpStatus.OK);
  // partialDeepStrictEqual allows extra array elements, unlike toMatchObject
  assert.equal(res2.data.items.length, 1);
  assert.partialDeepStrictEqual(res2.data, {
    items: [{ description: 'stella' }]
  });

  // Others cannot delete it
  const res3 = await apiTest.clients.bob.delete(`/api/tokens/${tokenId}`);
  assert.equal(res3.status, httpStatus.NOT_FOUND);

  const res4 = await client.delete(`/api/tokens/${tokenId}`);
  assert.equal(res4.status, httpStatus.NO_CONTENT);
  assert.equal(
    (await keyClient.get('/api/login-info')).status,
    httpStatus.UNAUTHORIZED
  );

  const res5 = await client.delete(`/api/tokens/${tokenId}`);
  assert.equal(res5.status, httpStatus.NOT_FOUND);
});

test('revoking Issue Access Token still allows token use and removal', async t => {
  const { carol } = apiTest.clients;
  const groups = apiTest.database.db.collection('groups');
  const url = '/api/tokens';
  const { data } = await carol.post(url, { description: 'Before revocation' });
  await groups.updateOne({ groupId: 4 }, { $set: { privileges: [] } });
  t.after(() => setUpMongoFixture(apiTest.database.db, ['groups']));
  assert.equal(
    (await carol.post(url, { description: 'After revocation' })).status,
    403
  );
  const tokenClient = createTestHttpClient(apiTest.url, {
    Authorization: `Bearer ${data.accessToken}`
  });
  assert.equal((await tokenClient.get(url)).status, 200);
  assert.equal((await carol.delete(url + '/' + data.tokenId)).status, 204);
});

test('limits permanent tokens per user across the API and admin CLI', async t => {
  const { bob } = apiTest.clients;
  const issue = () => bob.post('/api/tokens', { description: 'Test' });
  for (let i = 0; i < 9; i++) assert.equal((await issue()).status, 201);

  const last = await Promise.all([issue(), issue()]);
  assert.deepEqual(last.map(r => r.status).sort(), [201, 400]);
  const config = await adminCliMongoConfig(t);
  const cli = await runAdminCli(['token', 'issue', 'bob'], config);
  assert.notEqual(cli.code, 0);
  assert.match(cli.stderr, /10 .*tokens/);
  const list = (await bob.get('/api/tokens')).data;
  assert.equal(list.totalItems, 10);
  assert.equal((await client.get('/api/tokens')).data.totalItems, 0);

  await bob.delete('/api/tokens/' + list.items[0].tokenId);
  assert.equal((await issue()).status, 201);
});

test('rechecks an API key over HTTP and an open RS WebSocket', async t => {
  const accessToken = randomBytes(20).toString('hex');
  const permanentTokenId = randomBytes(20).toString('hex');
  const expires = new Date('2100-12-31T00:00:00');
  const tokens = apiTest.database.db.collection('tokens');
  await tokens.insertOne({
    accessToken,
    accessTokenExpiresAt: expires,
    clientId: 'CIRCUS Front UI',
    refreshToken: randomBytes(20).toString('hex'),
    refreshTokenExpiresAt: expires,
    userId: 'alice@example.com',
    permanentTokenId,
    permanentTokenDescription: 'Existing API key',
    createdAt: new Date(),
    updatedAt: new Date()
  });

  const keyClient = createTestHttpClient(apiTest.url, {
    Authorization: `Bearer ${accessToken}`
  });
  const info = await keyClient.get('/api/login-info', {
    headers: {
      Cookie: 'circus-session=stale',
      'X-Circus-User': 'bob@example.com'
    }
  });
  assert.equal(info.status, httpStatus.OK);
  assert.equal(info.data.userEmail, 'alice@example.com');
  assert.equal(
    (await keyClient.get('/api/admin/groups')).status,
    httpStatus.OK
  );

  const url = new URL('rs/ws/volume', apiTest.url);
  url.protocol = 'ws:';
  url.searchParams.set('token', accessToken);
  const socket = new WebSocket(url);
  t.after(() => socket.terminate());
  await once(socket, 'open');
  const volumeAccess = async () => {
    socket.send('check');
    const [message] = await once(socket, 'message');
    return JSON.parse(message.toString());
  };
  assert.deepEqual(await volumeAccess(), [true, false]);

  const setEnabled = (loginEnabled: boolean) =>
    apiTest.database.db
      .collection('users')
      .updateOne(
        { userEmail: 'alice@example.com' },
        { $set: { loginEnabled } }
      );
  await setEnabled(false);
  try {
    assert.equal(
      (await keyClient.get('/api/login-info')).status,
      httpStatus.UNAUTHORIZED
    );
    assert.deepEqual(await volumeAccess(), [false, false]);
  } finally {
    await setEnabled(true);
  }
  assert.equal((await keyClient.get('/api/login-info')).status, httpStatus.OK);
  assert.deepEqual(await volumeAccess(), [true, false]);

  await tokens.updateOne(
    { permanentTokenId },
    { $set: { accessTokenExpiresAt: new Date(0) } }
  );
  const expired = await keyClient.get('/api/login-info');
  assert.equal(expired.status, httpStatus.UNAUTHORIZED);
  assert.match(expired.data.error, /expired/);
  assert.equal(
    expired.headers.get('WWW-Authenticate'),
    'Bearer error="invalid_token"'
  );
  assert.deepEqual(await volumeAccess(), [false, false]);
});
