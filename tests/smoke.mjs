import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createQuota } from '../apps/server/quota.ts';
import { normalizeHandle, validHandle } from '../apps/handle.ts';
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

async function startServer(t, provider = 'disabled', optionsEnv = {}) {
  const port = await findFreePort();
  const origin = 'http://127.0.0.1:' + port;
  const options = provider === 'euler' ? ['--import', './tests/fixtures/euler.mjs'] : [];
  const server = spawn(process.execPath, [...options, 'apps/server/index.ts'], {
    cwd: new URL('../', import.meta.url),
    env: {
      ...process.env,
      HOST: '127.0.0.1',
      PORT: String(port),
      PUBLIC_ORIGIN: origin,
      LIVE_PROVIDER: provider,
      EULER_API_KEY: provider === 'euler' ? 'fixture-key' : '',
      EULER_PROFILE_ACCESS: 'pilot',
      EULER_PILOT_HANDLES: 'mesma_sala',
      MAX_ACTIVE_ROOMS: '1',
      ...optionsEnv,
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let output = '';
  const exited = once(server, 'exit');
  async function stop() {
    if (server.exitCode === null && server.signalCode === null) server.kill('SIGTERM');
    await exited;
  }
  t.after(stop);
  for (const stream of [server.stdout, server.stderr]) {
    stream.setEncoding('utf8');
    stream.on('data', chunk => { output = (output + chunk).slice(-4000); });
  }

  const getOutput = () => output;
  const health = await waitForHealth(origin, server, getOutput);
  assert.equal(health.ok, true);
  assert.equal(health.provider, provider);
  return { origin, getOutput, stop };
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
  assert.equal(home.headers.get('cache-control'), 'no-cache');
  const html = await home.text();
  assert.match(html, /TikTok LIVE Monitor/i);
  const script = html.match(/src="([^"]+\.js)"/)?.[1];
  assert.ok(script, 'O HTML referencia o frontend compilado. Execute npm run build.');
  const asset = await fetch(new URL(script, origin));
  assert.equal(asset.status, 200);
  assert.match(asset.headers.get('cache-control') ?? '', /immutable/);
  assert.match(asset.headers.get('content-type') ?? '', /javascript/);
  await asset.body?.cancel();
  for (const path of ['/api/health', '/socket.io/?EIO=4&transport=polling']) {
    const response = await fetch(origin + path);
    assert.equal(response.status, 200);
    assert.equal(response.headers.get('cache-control'), 'no-store');
    await response.body?.cancel();
  }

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
  const { origin, getOutput } = await startServer(t, 'euler');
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

  assert.equal(getOutput().split('fixture-euler-open').length - 1, 1);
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

test('cota sobrevive a reinícios, vira em UTC e rejeita estado corrompido', t => {
  const directory = mkdtempSync(join(tmpdir(), 'live-quota-'));
  t.after(() => rmSync(directory, { recursive: true, force: true }));
  const path = join(directory, 'quota.json');
  const midnight = Date.UTC(2026, 10, 29);
  assert.equal(createQuota(1, path).reserve(midnight - 1), true);
  assert.equal(createQuota(1, path).reserve(midnight - 1), false);
  assert.equal(createQuota(1, path).reserve(midnight), true);
  writeFileSync(path, '{');
  assert.throws(() => createQuota(1, path));
});

test('validação compartilhada preserva a sintaxe do servidor', () => {
  for (const value of [' @A ', 'a.b_2', 'x'.repeat(24)]) assert.ok(validHandle(normalizeHandle(value)));
  for (const value of ['', '.a', 'a.', '@@a', 'x'.repeat(25)]) assert.ok(!validHandle(normalizeHandle(value)));
});

test('atualizações incrementais preservam ordem, expulsão e remoção de comentários', async () => {
  const { applyUpdate, createUpdate } = await import('../apps/updates.ts');
  const item = id => ({ id, at: 1, user: 'fixture', text: id });
  const initial = { handle: 'fixture', chat: ['a', 'b', 'c'].map(item), history: [], events: [] };
  const appended = { ...initial, chat: ['b', 'c', 'd'].map(item) };
  const removed = { ...initial, chat: ['b', 'd'].map(item) };
  const delta = createUpdate(initial, appended);
  assert.equal(delta.chat.keep, 2);
  assert.deepEqual(delta.chat.append, [item('d')]);
  assert.deepEqual(applyUpdate(initial, delta), appended);
  assert.deepEqual(applyUpdate(appended, createUpdate(appended, removed)), removed);
});

test('reconecta após interrupção e encerra a sessão recuperada', { timeout: 15000 }, async t => {
  const { origin } = await startServer(t, 'euler', { FIXTURE_DISCONNECT_FIRST: 'true' });
  const client = await openClient(t, origin);
  const statuses = [];
  const ended = new Promise((resolve, reject) => {
    const signal = AbortSignal.timeout(12000);
    signal.addEventListener('abort', () => reject(signal.reason), { once: true });
    client.on('monitor:state', ({ status }) => {
      if (status !== statuses.at(-1)) statuses.push(status);
      if (status === 'ended') resolve();
    });
  });
  await client.timeout(2000).emitWithAck('monitor:subscribe', '@mesma_sala');
  await ended;
  assert.deepEqual(statuses, ['connecting', 'live', 'reconnecting', 'live', 'ended']);
});

test('cota persistida impede nova abertura mesmo após reiniciar o servidor', { timeout: 15000 }, async t => {
  const directory = mkdtempSync(join(tmpdir(), 'live-quota-server-'));
  t.after(() => rmSync(directory, { recursive: true, force: true }));
  const options = { MAX_UPSTREAM_STARTS_PER_DAY: '1', QUOTA_STATE_FILE: join(directory, 'quota.json') };
  const first = await startServer(t, 'euler', options);
  const active = await openClient(t, first.origin);
  const observed = once(active, 'monitor:state', { signal: AbortSignal.timeout(2500) });
  await active.timeout(2000).emitWithAck('monitor:subscribe', '@mesma_sala');
  await observed;
  await first.stop();
  const second = await startServer(t, 'euler', options);
  const retry = await openClient(t, second.origin);
  const blocked = new Promise(resolve => retry.on('monitor:state', snapshot => {
    if (snapshot.status === 'capacity') resolve(snapshot);
  }));
  await retry.timeout(2000).emitWithAck('monitor:subscribe', '@mesma_sala');
  const result = await Promise.race([blocked, delay(2000)]);
  assert.equal(result?.status, 'capacity');
  assert.doesNotMatch(second.getOutput(), /fixture-euler-open/);
});

test('descarta a sala após a saída do último observador', { timeout: 15000 }, async t => {
  const { origin, getOutput } = await startServer(t, 'euler', { SESSION_IDLE_SECONDS: '0' });
  const first = await openClient(t, origin);
  const seen = [];
  first.on('monitor:state', snapshot => seen.push(snapshot));
  await first.timeout(2000).emitWithAck('monitor:subscribe', '@mesma_sala');
  for (let i = 0; i < 20 && !seen.some(state => state.chat.length); i++) await delay(25);
  assert.ok(seen.some(state => state.chat.length));
  first.disconnect();
  await delay(150);

  const second = await openClient(t, origin);
  const state = once(second, 'monitor:state', { signal: AbortSignal.timeout(2000) });
  await second.timeout(2000).emitWithAck('monitor:subscribe', '@mesma_sala');
  const [snapshot] = await state;
  assert.equal(snapshot.status, 'connecting');
  assert.equal(snapshot.chat.length, 0);
  assert.equal(getOutput().split('fixture-euler-open').length - 1, 2);
});
