import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { createServer } from 'node:net';
import { setTimeout as delay } from 'node:timers/promises';
import { test } from 'node:test';
import { io } from 'socket.io-client';

async function findFreePort() {
  const server = createServer();
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const { port } = server.address();
  await new Promise(resolve => server.close(resolve));
  return port;
}

async function waitForHealth(origin, server, getOutput) {
  for (let attempt = 0; attempt < 60 && server.exitCode === null; attempt += 1) {
    const response = await fetch(origin + '/api/health', {
      signal: AbortSignal.timeout(250),
    }).catch(() => null);
    if (response?.ok) return response.json();
    await delay(100);
  }
  assert.fail('O servidor não ficou disponível.\n' + getOutput());
}

async function startServer(t, provider = 'disabled') {
  const port = await findFreePort();
  const origin = 'http://127.0.0.1:' + port;
  const options = provider === 'connector' ? ['--import', './tests/fixtures/connector.mjs'] : [];
  const server = spawn(process.execPath, [...options, 'apps/server/index.ts'], {
    cwd: new URL('../', import.meta.url),
    env: {
      ...process.env,
      HOST: '127.0.0.1',
      PORT: String(port),
      PUBLIC_ORIGIN: origin,
      LIVE_PROVIDER: provider,
      EULER_API_KEY: '',
      MAX_ACTIVE_ROOMS: '1',
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let output = '';
  const exited = once(server, 'exit');
  t.after(async () => {
    if (server.exitCode === null && server.signalCode === null) server.kill('SIGKILL');
    await exited;
  });
  for (const stream of [server.stdout, server.stderr]) {
    stream.setEncoding('utf8');
    stream.on('data', chunk => { output = (output + chunk).slice(-4000); });
  }

  const getOutput = () => output;
  const health = await waitForHealth(origin, server, getOutput);
  assert.equal(health.ok, true);
  assert.equal(health.provider, provider);
  return { origin, getOutput };
}

async function openClient(t, origin) {
  const client = io(origin, {
    autoConnect: false,
    reconnection: false,
    timeout: 2000,
    transports: ['websocket'],
    extraHeaders: { Origin: origin },
  });
  t.after(() => client.disconnect());
  const connected = once(client, 'connect', { signal: AbortSignal.timeout(2500) });
  client.connect();
  await connected;
  return client;
}

test('produção serve o painel e responde a consultas com a fonte desativada', {
  timeout: 15000,
}, async t => {
  const { origin } = await startServer(t);
  const home = await fetch(origin);
  assert.equal(home.status, 200);
  const html = await home.text();
  assert.match(html, /TikTok LIVE Monitor/i);
  const script = html.match(/src="([^"]+\.js)"/)?.[1];
  assert.ok(script, 'O HTML referencia o frontend compilado. Execute npm run build.');
  const asset = await fetch(new URL(script, origin));
  assert.equal(asset.status, 200);
  assert.match(asset.headers.get('content-type') ?? '', /javascript/);
  await asset.body?.cancel();

  const client = await openClient(t, origin);
  const invalid = await client.timeout(2000).emitWithAck('monitor:subscribe', 'https://example.com');
  assert.equal(invalid.ok, false);

  const state = once(client, 'monitor:state', { signal: AbortSignal.timeout(2500) });
  const valid = await client.timeout(2000).emitWithAck('monitor:subscribe', '@teste_monitor');
  assert.equal(valid.ok, true);
  const [snapshot] = await state;
  assert.equal(snapshot.status, 'unavailable');
});

test('dois visitantes compartilham o feed, sem duplicar eventos ou presentes', {
  timeout: 15000,
}, async t => {
  const { origin, getOutput } = await startServer(t, 'connector');
  const [first, second] = await Promise.all([openClient(t, origin), openClient(t, origin)]);
  const seen = [[], []];
  const clients = [first, second];
  for (const [index, client] of clients.entries()) {
    client.on('monitor:state', snapshot => seen[index].push(snapshot));
  }

  const results = await Promise.all(clients.map(client =>
    client.timeout(2000).emitWithAck('monitor:subscribe', '@mesma_sala')));
  assert.ok(results.every(result => result.ok));

  for (let attempt = 0; attempt < 35; attempt += 1) {
    if (seen.every(states => states.some(snapshot => snapshot.status === 'ended'))) break;
    await delay(100);
  }

  assert.equal(getOutput().split('fixture-connector-open').length - 1, 1);
  for (const states of seen) {
    const active = states.find(snapshot => snapshot.status === 'live' && snapshot.metrics.gifts > 0);
    assert.ok(active, states.map(state => state.status).join(', '));
    assert.equal(active.metrics.comments, 1);
    assert.equal(active.chat.length, 1);
    assert.equal(active.metrics.gifts, 3);
    assert.equal(active.metrics.diamonds, 3);
    const ended = states.at(-1);
    assert.equal(ended.status, 'ended');
    assert.equal(ended.chat.length, 0);
  }
});
