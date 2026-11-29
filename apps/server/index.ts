import { createUpdate } from '../updates.ts';
import { isIP } from 'node:net';
import { normalizeHandle, validHandle } from '../handle.ts';
import { createQuota } from './quota.ts';
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import fastify from 'fastify';
import helmet from '@fastify/helmet';
import serveStatic from '@fastify/static';
import { Server } from 'socket.io';
import { z } from 'zod';
import type { Snapshot, Status } from '../protocol.ts';
import { fetchEulerProfileAvatars, freshSnapshot, imageHosts, offline, openSource, retryDelay, sourceMemory } from './source.ts';

const env = z.object({
  HOST: z.string().default('127.0.0.1'),
  PORT: z.coerce.number().int().min(0).max(65535).default(3080),
  PUBLIC_ORIGIN: z.url({ protocol: /^https?$/ }).optional(),
  LIVE_PROVIDER: z.enum(['disabled', 'euler']).default('disabled'),
  QUOTA_STATE_FILE: z.string().min(1).optional(),
  TRUSTED_CF_PROXY: z.string().refine(value => isIP(value) !== 0).optional(),
  EULER_API_KEY: z.string().optional(),
  EULER_PROFILE_ACCESS: z.enum(['pilot', 'public']).default('pilot'),
  EULER_PILOT_HANDLES: z.string().default(''),
  MAX_UPSTREAM_STARTS_PER_DAY: z.coerce.number().int().min(1).max(1500).default(80),
  MAX_ACTIVE_ROOMS: z.coerce.number().int().min(1).max(25).default(3),
  MAX_CHAT_MESSAGES_PER_ROOM: z.coerce.number().int().min(1).max(200).default(200),
  MAX_RECENT_EVENTS_PER_ROOM: z.coerce.number().int().min(1).max(200).default(200),
  SESSION_IDLE_SECONDS: z.coerce.number().int().min(0).max(120).default(30),
}).parse(process.env);

const pilotHandles = new Set(env.EULER_PILOT_HANDLES.split(',').map(handle => handle.trim().replace(/^@/, '').toLowerCase()).filter(Boolean));
if (env.LIVE_PROVIDER === 'euler') {
  if (!env.EULER_API_KEY?.trim()) throw new Error('Euler requires an API key');
  if (env.EULER_PROFILE_ACCESS === 'pilot' && (!pilotHandles.size || pilotHandles.has('*'))) {
    throw new Error('Euler pilot mode requires at least one explicit pilot profile');
  }
}

const app = fastify({ logger: false });
const quota = createQuota(env.MAX_UPSTREAM_STARTS_PER_DAY, env.QUOTA_STATE_FILE);
const revisionFile = new URL('../../revision.txt', import.meta.url);
const revision = existsSync(revisionFile) ? readFileSync(revisionFile, 'utf8').trim() : undefined;

function operationalLog(event: string, fields: Record<string, string | number> = {}) {
  process.stdout.write(JSON.stringify({ at: new Date().toISOString(), event, ...fields }) + '\n');
}

function reserveQuota(now: number) {
  try {
    return quota.reserve(now);
  } catch {
    operationalLog('quota_storage_error');
    return false;
  }
}
await app.register(helmet, {
  contentSecurityPolicy: {
    directives: {
      defaultSrc: ["'self'"],
      connectSrc: ["'self'"],
      imgSrc: ["'self'", 'data:', ...imageHosts],
      styleSrc: ["'self'", "'unsafe-inline'"],
    },
  },
});

const origin = new URL(env.PUBLIC_ORIGIN ?? 'http://localhost:' + env.PORT);
const socketServer = new Server(app.server, {
  maxHttpBufferSize: 4096,
  connectTimeout: 10_000,
  pingInterval: 25_000,
  pingTimeout: 20_000,
  allowRequest(request, callback) {
    const provided = request.headers.origin;
    const loopback = ['localhost', '127.0.0.1', '[::1]'].includes(origin.hostname);
    const listening = app.server.address();
    const localPort = listening && typeof listening !== 'string' ? listening.port : env.PORT;
    const localOrigins = ['localhost', '127.0.0.1', '[::1]'].map(host => 'http://' + host + ':' + localPort);
    const permitted = !provided || provided === origin.origin || (loopback && localOrigins.includes(provided));
    const peer = (request.socket.remoteAddress ?? '').replace(/^::ffff:/, '');
    const forwarded = request.headers['cf-connecting-ip'];
    const address = peer === env.TRUSTED_CF_PROXY && typeof forwarded === 'string' && isIP(forwarded)
      ? forwarded : peer;
    const attempts = (connectionsByAddress.get(address) ?? [])
      .filter(at => Date.now() - at < 60_000);
    if (!permitted || socketServer.engine.clientsCount >= 150 || attempts.length >= 100) {
      callback('Connection limit', false);
      return;
    }
    if (!connectionsByAddress.has(address) && connectionsByAddress.size >= 2000) connectionsByAddress.delete(connectionsByAddress.keys().next().value!);
    connectionsByAddress.set(address, [...attempts, Date.now()]);
    callback(null, true);
  },
});

const connectionsByAddress = new Map<string, number[]>();
const handleSchema = z.string().max(35).transform(normalizeHandle).refine(validHandle);
socketServer.engine.on('headers', headers => { headers['cache-control'] = 'no-store'; });

type Observer = (snapshot: Snapshot, reliable: boolean) => void;
type Source = ReturnType<typeof openSource>;
type Session = {
  state: Snapshot;
  source?: Source;
  observers: Set<Observer>;
  idle?: NodeJS.Timeout;
  retry?: NodeJS.Timeout;
  publish?: NodeJS.Timeout;
  upstreamRoomId?: string;
  failures: number;
  opening?: boolean;
  avatarLookupAt?: number;
  memory: ReturnType<typeof sourceMemory>;
  connectedAt?: number;
  coveredMs: number;
  closed: boolean;
};

const sessions = new Map<string, Session>();
const upstreamRooms = new Map<string, Session>();
const recentOffline = new Map<string, number>();
const upstreamStarts: number[] = [];
let cooldownUntil = 0;

function updateCoverage(session: Session) {
  const current = session.connectedAt === undefined ? 0 : Date.now() - session.connectedAt;
  if (current || session.coveredMs) session.state.metrics.observedSeconds = (session.coveredMs + current) / 1000;
}

function broadcast(session: Session, reliable: boolean) {
  updateCoverage(session);
  for (const observer of session.observers) observer(session.state, reliable);
}

function schedulePublish(session: Session) {
  if (session.publish || session.closed) return;
  session.publish = setTimeout(() => {
    session.publish = undefined;
    broadcast(session, false);
  }, 200);
}

function notify(session: Session, status: Status, message?: string) {
  if (session.state.status !== status) {
    operationalLog('session_status', { status, rooms: sessions.size, clients: socketServer.engine.clientsCount,
      elapsedMs: Date.now() - session.state.observedAt });
  }
  session.state.status = status;
  session.state.message = message;
  clearTimeout(session.publish);
  session.publish = undefined;
  broadcast(session, true);
}

function dispose(session: Session) {
  if (session.closed) return;
  session.closed = true;
  clearTimeout(session.idle);
  clearTimeout(session.retry);
  clearTimeout(session.publish);
  session.observers.clear();
  const release = () => {
    if (sessions.get(session.state.handle) === session) sessions.delete(session.state.handle);
    if (session.upstreamRoomId && upstreamRooms.get(session.upstreamRoomId) === session) {
      upstreamRooms.delete(session.upstreamRoomId);
    }
  };
  const source = session.source;
  session.source = undefined;
  session.memory = sourceMemory();
  if (source) void source.close().finally(release);
  else release();
}

function finish(session: Session, status: Status, message?: string) {
  if (session.closed) return;
  session.state = { ...freshSnapshot(session.state.handle), status, message };
  // Preserve the map key without retaining the finished session's data.
  notify(session, status, message);
  dispose(session);
}

function scheduleRetry(session: Session) {
  if (session.closed || session.retry) return;
  if (session.connectedAt !== undefined && Date.now() - session.connectedAt >= 60_000) session.failures = 0;
  if (session.failures >= 4) {
    finish(session, 'unavailable', 'A conexão com a fonte não foi restabelecida.');
    return;
  }
  if (session.connectedAt !== undefined) {
    session.coveredMs += Date.now() - session.connectedAt;
    session.connectedAt = undefined;
    session.state.history.push({ at: Date.now(), viewers: null });
    if (session.state.history.length > 240) session.state.history.shift();
  }
  notify(session, 'reconnecting', 'Tentando restabelecer a conexão.');
  const delay = Math.min(5000 * 2 ** session.failures++, 60_000) + Math.round(Math.random() * 1000);
  session.retry = setTimeout(() => {
    session.retry = undefined;
    if (!session.closed && session.observers.size > 0) void start(session);
  }, delay);
}

async function start(session: Session) {
  if (session.closed || session.opening) return;
  const now = Date.now();
  while (upstreamStarts.length && upstreamStarts[0] <= now - 60_000) upstreamStarts.shift();
  if (now < cooldownUntil || upstreamStarts.length >= 8 || !reserveQuota(now)) {
    finish(session, 'capacity', 'Limite temporário da fonte. Tente novamente mais tarde.');
    return;
  }
  upstreamStarts.push(now);
  session.opening = true;
  try {
    if (session.source) await session.source.close();
    if (session.closed) return;
    const source = openSource(
      session.state.handle, env.EULER_API_KEY || undefined, session.state,
      { chat: env.MAX_CHAT_MESSAGES_PER_ROOM, events: env.MAX_RECENT_EVENTS_PER_ROOM, history: 240 },
      session.memory,
      {
        change: () => schedulePublish(session),
        closed: () => scheduleRetry(session),
        ended: () => finish(session, 'ended', 'LIVE encerrada.'),
        capacity: () => {
          cooldownUntil = Math.max(cooldownUntil, Date.now() + 60_000);
          finish(session, 'capacity', 'Limite temporário da fonte. Tente novamente mais tarde.');
        },
        identify: roomId => {
          const other = upstreamRooms.get(roomId);
          if (other && other !== session) {
            finish(session, 'unavailable', 'A sala já está sendo monitorada em @' + other.state.handle + '.');
            return false;
          }
          session.upstreamRoomId = roomId;
          upstreamRooms.set(roomId, session);
          return true;
        },
      },
    );
    session.source = source;
    if (await source.start() && !session.closed && !session.retry) {
      session.connectedAt = Date.now();
      session.state.connectionMs = session.connectedAt - now;
      notify(session, 'live');
      if (!session.state.avatar) refreshAvatar(session);
    }
  } catch (error) {
    if (session.closed) return;
    const backoff = retryDelay(error);
    operationalLog('source_open_failure', { reason: backoff !== undefined ? 'capacity' :
      offline(error) ? 'offline' : error instanceof Error && error.message === 'Euler room confirmation timed out' ? 'timeout' : 'unavailable',
      elapsedMs: Date.now() - now });
    if (backoff !== undefined) {
      cooldownUntil = Math.max(cooldownUntil, Date.now() + backoff);
      finish(session, 'capacity', 'Limite temporário da fonte. Tente novamente mais tarde.');
    } else if (offline(error)) {
      recentOffline.set(session.state.handle, Date.now() + 20_000);
      if (recentOffline.size > 100) recentOffline.delete(recentOffline.keys().next().value!);
      finish(session, session.state.roomId ? 'ended' : 'offline');
    } else if (session.state.roomId) {
      scheduleRetry(session);
    } else {
      finish(session, 'unavailable', 'Não foi possível confirmar uma LIVE pública nesta conta.');
    }
  } finally {
    session.opening = false;
  }
}

function refreshAvatar(session: Session) {
  if (!env.EULER_API_KEY || session.closed || session.state.status !== 'live' ||
      Date.now() < cooldownUntil || Date.now() - (session.avatarLookupAt ?? 0) < 45_000 ||
      !reserveQuota(Date.now())) return;
  const snapshot = session.state;
  session.avatarLookupAt = Date.now();
  void fetchEulerProfileAvatars(snapshot.handle, env.EULER_API_KEY).then(urls => {
    if (!urls?.length || session.closed || session.state !== snapshot) return;
    const [avatar, ...alternates] = urls;
    snapshot.avatar = avatar;
    snapshot.avatarAlternates = alternates;
    broadcast(session, true);
  }).catch(() => {});
}

socketServer.on('connection', socket => {
  let current: Session | undefined;
  let attempts = 0;
  let windowStart = Date.now();
  let previous: Snapshot | undefined;
  const incremental = socket.handshake.auth.incremental === true;
  const observer: Observer = (state, reliable) => {
    if (!incremental) {
      if (reliable) socket.emit('monitor:state', state);
      else socket.volatile.emit('monitor:state', state);
      return;
    }
    // Keep the last sent baseline when a slow transport cannot accept an update.
    if (!reliable && !socket.conn.transport.writable) return;
    if (reliable || !previous || previous.handle !== state.handle) socket.emit('monitor:state', state);
    else socket.emit('monitor:update', createUpdate(previous, state));
    previous = { ...state, chat: [...state.chat], events: [...state.events], history: [...state.history] };
  };
  function leave() {
    const session = current;
    current = undefined;
    previous = undefined;
    if (!session || session.closed) return;
    session.observers.delete(observer);
    if (session.observers.size === 0) {
      session.idle = setTimeout(() => dispose(session), env.SESSION_IDLE_SECONDS * 1000);
    }
  }
  socket.on('monitor:leave', leave);
  socket.on('monitor:refresh-avatar', () => { if (current) refreshAvatar(current); });
  socket.on('disconnect', leave);
  socket.on('monitor:subscribe', (input: unknown, respond: unknown) => {
    if (typeof respond !== 'function') return;
    if (Date.now() - windowStart > 30_000) {
      attempts = 0;
      windowStart = Date.now();
    }
    if (++attempts > 8) {
      respond({ ok: false, error: 'Muitas consultas. Aguarde e tente novamente.' });
      return;
    }
    const parsed = handleSchema.safeParse(input);
    if (!parsed.success) {
      respond({ ok: false, error: 'Digite um @usuário válido do TikTok.' });
      return;
    }
    const handle = parsed.data;
    leave();
    respond({ ok: true });
    const existing = sessions.get(handle);
    if (existing && !existing.closed) {
      current = existing;
      clearTimeout(existing.idle);
      existing.observers.add(observer);
      updateCoverage(existing);
      observer(existing.state, true);
      if (!existing.state.avatar) refreshAvatar(existing);
      if (existing.state.status === 'reconnecting' && !existing.retry && !existing.opening) scheduleRetry(existing);
      return;
    }
    const state = freshSnapshot(handle);
    if (env.LIVE_PROVIDER === 'disabled') {
      socket.emit('monitor:state', { ...state, status: 'unavailable', message: 'A integração de dados ao vivo está desativada. Você pode abrir o perfil no TikTok.' });
      return;
    }
    if (env.LIVE_PROVIDER === 'euler' && env.EULER_PROFILE_ACCESS === 'pilot' && !pilotHandles.has(handle)) {
      socket.emit('monitor:state', { ...state, status: 'unavailable', message: 'Este perfil está fora do piloto do monitor.' });
      return;
    }
    for (const [cachedHandle, expiresAt] of recentOffline) {
      if (expiresAt <= Date.now()) recentOffline.delete(cachedHandle);
    }
    if (recentOffline.has(handle)) {
      socket.emit('monitor:state', { ...state, status: 'offline' });
      return;
    }
    if (existing || sessions.size >= env.MAX_ACTIVE_ROOMS || Date.now() < cooldownUntil) {
      socket.emit('monitor:state', { ...state, status: 'capacity' });
      return;
    }
    const session: Session = { state, observers: new Set([observer]), failures: 0, closed: false, memory: sourceMemory(), coveredMs: 0 };
    sessions.set(handle, session);
    current = session;
    observer(state, true);
    void start(session);
  });
});

app.get('/api/health', async (_request, reply) =>
  reply.header('Cache-Control', 'no-store').send({ ok: true, provider: env.LIVE_PROVIDER, revision }));
const dist = fileURLToPath(new URL('../../dist/', import.meta.url));
if (existsSync(dist)) {
  await app.register(serveStatic, {
    root: dist,
    cacheControl: false,
    setHeaders(response, path) {
      const versioned = /[/\\]assets[/\\][^/\\]+-[\w-]{8,}\.(js|css)$/.test(path);
      response.header('Cache-Control', versioned ? 'public, max-age=31536000, immutable' : 'no-cache');
    },
  });
}

app.addHook('preClose', async () => {
  for (const session of sessions.values()) dispose(session);
  socketServer.disconnectSockets(true);
});

const stats = setInterval(() => operationalLog('service_stats', {
  rooms: sessions.size, clients: socketServer.engine.clientsCount,
  rssBytes: process.memoryUsage.rss(),
}), 60_000);
stats.unref();
app.addHook('onClose', async () => clearInterval(stats));
await app.listen({ host: env.HOST, port: env.PORT });
operationalLog('service_started', { provider: env.LIVE_PROVIDER, revision: revision ?? 'local' });
for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.once(signal, () => {
    void app.close().catch(() => { process.exitCode = 1; });
  });
}
