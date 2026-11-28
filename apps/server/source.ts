import { EulerCapacityError, EulerConnection } from './euler.ts';
import {
  ControlEvent, SignatureRateLimitError, TikTokLiveConnection, UserOfflineError, WebcastEvent,
} from 'tiktok-live-connector';
import type { ClientEventMap, WebcastGotHttpConfig } from 'tiktok-live-connector';
import type { Snapshot } from '../protocol.ts';

type Common = { msgId?: string; createTime?: string };
type Person = { displayId?: string; nickname?: string; avatarThumb?: unknown };

class PublicLiveConnection extends TikTokLiveConnection {
  // The upstream declaration loses its EventEmitter inheritance under NodeNext.
  declare on: <T extends keyof ClientEventMap>(event: T, listener: ClientEventMap[T]) => unknown;
  protected override setupWebsocket(
    endpoint: string,
    parameters: { room_id: string; internal_ext: string; cursor: string; [key: string]: string | undefined },
    roomId: string,
  ): Promise<void> {
    const url = new URL(endpoint);
    const isTikTok = ['.tiktok.com', '.tiktokv.com', '.tiktokcdn.com', '.tiktokv.us'].some(suffix => url.hostname.endsWith(suffix));
    if (!isTikTok || url.protocol !== 'wss:' || url.username || url.password || url.port) {
      throw new Error('Unexpected upstream WebSocket origin');
    }
    return super.setupWebsocket(endpoint, parameters, roomId);
  }
}

export function boundedText(value: unknown, limit = 100): string | undefined {
  return typeof value === 'string' ? value.trim().slice(0, limit) || undefined : undefined;
}

export function count(value: unknown): number | undefined {
  if (typeof value !== 'number' && (typeof value !== 'string' || !/^\d+$/.test(value))) return;
  const result = Number(value);
  return Number.isSafeInteger(result) && result >= 0 ? result : undefined;
}

function record(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : {};
}

function timestamp(value: unknown): number | undefined {
  const at = count(value);
  if (!at) return;
  const milliseconds = at < 10_000_000_000 ? at * 1000 : at;
  return milliseconds <= Date.now() + 86_400_000 ? milliseconds : undefined;
}

export const imageHosts = [
  'https://*.tiktokcdn.com', 'https://*.tiktokcdn-us.com', 'https://*.tiktokcdn-eu.com',
  'https://*.tiktokcdn-us.net', 'https://*.tiktokcdn-eu.net', 'https://*.tiktokv.com',
];

function avatar(value: unknown): string | undefined {
  const image = record(value);
  const urls = image.urlList ?? image.url_list;
  if (!Array.isArray(urls)) return;
  for (const input of urls.slice(0, 5)) {
    if (typeof input !== 'string' || input.length > 1500) continue;
    try {
      const url = new URL(input);
      const trusted = imageHosts.some(host => url.hostname.endsWith(host.slice('https://*'.length)));
      if (trusted && url.protocol === 'https:' && !url.username && !url.password && !url.port) return url.href;
    } catch {
      continue;
    }
  }
}

function personName(person: Person | undefined): string | undefined {
  return boundedText(person?.displayId) ?? boundedText(person?.nickname);
}

function pushLimited<T>(target: T[], value: T, limit: number) {
  target.push(value);
  if (target.length > limit) target.shift();
}

export type Limits = { chat: number; events: number; history: number };

export function freshSnapshot(handle: string): Snapshot {
  return {
    handle, status: 'connecting', observedAt: Date.now(),
    metrics: { comments: 0, gifts: 0, joins: 0 },
    chat: [], events: [], history: [],
  };
}

export function offline(error: unknown) {
  return error instanceof UserOfflineError;
}

export function retryDelay(error: unknown): number | undefined {
  if (error instanceof EulerCapacityError) return 60_000;
  if (error instanceof SignatureRateLimitError) {
    const delay = Math.max(error.retryAfter || 0, (error.resetTime || 0) - Date.now());
    return delay > 0 ? delay : 900_000;
  }
  const response = record(record(error).response);
  const status = response.statusCode ?? response.status;
  if (status !== 429) return;
  const retry = record(response.headers)['retry-after'];
  const seconds = count(retry);
  const date = typeof retry === 'string' ? Date.parse(retry) : NaN;
  return Math.max(1000, seconds !== undefined ? seconds * 1000 : Number.isFinite(date) ? date - Date.now() : 900_000);
}

export function sourceMemory() {
  return {
    nextId: 0,
    battleId: undefined as string | undefined,
    participants: new Map<string, NonNullable<Snapshot['battle']>['participants'][number]>(),
    dedup: new Set<string>(),
    supporters: new Map<string, NonNullable<Snapshot['supporters']>[number]>(),
    completedGroups: new Set<string>(),
    messageAuthors: new Map<string, string>(),
  };
}

export function openSource(
  handle: string,
  apiKey: string | undefined,
  snapshot: Snapshot,
  limits: Limits,
  memory: ReturnType<typeof sourceMemory>,
  callbacks: { change: () => void; closed: () => void; ended: () => void; capacity: () => void; identify: (roomId: string) => boolean },
  provider: 'connector' | 'euler' = 'connector',
) {
  const direct = provider === 'connector' ? new PublicLiveConnection(handle, {
    signApiKey: apiKey,
    processInitialData: false,
    fetchRoomInfoOnConnect: false,
    authenticateWs: false,
    enableExtendedGiftInfo: false,
    // The connector always supplies its own cookie jar even though it declares this option required.
    webClientOptions: { timeout: { request: 8000 }, retry: { limit: 0 }, followRedirect: false } as WebcastGotHttpConfig,
    wsClientOptions: { handshakeTimeout: 8000, followRedirects: false, maxPayload: 2 * 1024 * 1024 },
  }) : undefined;
  const euler = provider === 'euler' ? new EulerConnection() : undefined;
  const connection = (direct ?? euler) as Pick<PublicLiveConnection, 'on'>;
  euler?.on('eulerCapacity', callbacks.capacity);
  let disposed = false;
  let joined = false;
  const { dedup, supporters, completedGroups, messageAuthors, participants } = memory;

  function claim(id: string, bucket = dedup) {
    if (bucket.has(id)) return false;
    bucket.add(id);
    if (bucket.size > 4000) bucket.delete(bucket.values().next().value!);
    return true;
  }

  function accept(kind: string, common?: Common) {
    if (disposed || !joined) return;
    const upstreamId = common?.msgId && common.msgId !== '0' ? boundedText(common.msgId, 60) : undefined;
    if (upstreamId && !claim(kind + ':' + upstreamId)) return;
    return { id: upstreamId ?? kind + '-' + ++memory.nextId, at: timestamp(common?.createTime) ?? Date.now() };
  }

  function event(label: string, detail: string | undefined, item: { id: string; at: number }, kind: string, image?: string) {
    pushLimited(snapshot.events, { ...item, id: kind + ':' + item.id, label, detail, image }, limits.events);
    callbacks.change();
  }

  connection.on(ControlEvent.ERROR, () => {});
  connection.on(ControlEvent.DISCONNECTED, () => {
    if (!disposed && joined) callbacks.closed();
  });
  connection.on(WebcastEvent.STREAM_END, () => {
    if (!disposed && joined) callbacks.ended();
  });

  connection.on(WebcastEvent.CHAT, data => {
    if (data.visibleToSender) return;
    const text = boundedText(data.content, 500);
    const user = personName(data.user);
    const item = accept('chat', data.common);
    if (!item || !user || !text) return;
    if (snapshot.chat.length >= limits.chat) messageAuthors.delete(snapshot.chat[0].id);
    const authorId = boundedText(data.user?.id, 45);
    if (authorId && authorId !== '0') messageAuthors.set(item.id, authorId);
    pushLimited(snapshot.chat, { ...item, user, text, avatar: avatar(data.user?.avatarThumb) }, limits.chat);
    snapshot.metrics.comments++;
    callbacks.change();
  });
  connection.on(WebcastEvent.IM_DELETE, data => {
    if (disposed || !joined) return;
    const messages = new Set(data.deleteMsgIds.slice(0, 1000));
    const users = new Set(data.deleteUserIds.slice(0, 1000));
    snapshot.chat = snapshot.chat.filter(({ id }) => {
      if (!messages.has(id) && !users.has(messageAuthors.get(id) ?? '')) return true;
      messageAuthors.delete(id);
      return false;
    });
    callbacks.change();
  });
  connection.on(WebcastEvent.LIKE, data => {
    const likes = count(data.total);
    if (likes === undefined || !accept('likes', data.common)) return;
    snapshot.metrics.likes = likes;
    callbacks.change();
  });
  connection.on(WebcastEvent.ROOM_USER, data => {
    const viewers = count(data.total);
    const item = accept('viewers', data.common);
    if (viewers === undefined || !item) return;
    snapshot.metrics.viewers = viewers;
    snapshot.metrics.peakViewers = Math.max(snapshot.metrics.peakViewers ?? 0, viewers);
    const previous = snapshot.history.at(-1);
    if (!previous || previous.viewers === null || item.at - previous.at >= 5000) {
      pushLimited(snapshot.history, { at: item.at, viewers }, limits.history);
    }
    callbacks.change();
  });
  connection.on(WebcastEvent.GIFT, data => {
    if (data.disableGiftTracking || ((data.gift?.type === 1 || data.gift?.combo) && !data.repeatEnd)) return;
    const item = accept('gifts', data.common);
    if (!item) return;
    if (data.groupId && data.groupId !== '0') {
      const group = [data.groupId, data.giftId, data.user?.id].join(':');
      if (!claim(group, completedGroups)) return;
    }
    const user = personName(data.user);
    const quantity = count(data.repeatCount) || 1;
    const unitDiamonds = count(data.gift?.diamondCount);
    const diamonds = unitDiamonds !== undefined ? unitDiamonds * quantity : undefined;
    snapshot.metrics.gifts += quantity;
    if (diamonds !== undefined) snapshot.metrics.diamonds = (snapshot.metrics.diamonds ?? 0) + diamonds;
    if (user) {
      const key = data.user?.id || user;
      const entry = supporters.get(key);
      if (entry || supporters.size < 200) {
        supporters.set(key, {
          user, gifts: (entry?.gifts ?? 0) + quantity,
          diamonds: diamonds === undefined ? entry?.diamonds : (entry?.diamonds ?? 0) + diamonds,
        });
      }
      snapshot.supporters = [...supporters.values()]
        .sort((a, b) => (b.diamonds ?? 0) - (a.diamonds ?? 0) || b.gifts - a.gifts).slice(0, 10);
    }
    event('Presente', [user, quantity + ' × ' + (boundedText(data.gift?.name) ?? 'Presente')].filter(Boolean).join(' · '), item, 'gift', avatar(data.gift?.image ?? data.gift?.icon));
  });
  connection.on(WebcastEvent.FOLLOW, data => {
    const item = accept('follows', data.common);
    if (!item) return;
    snapshot.metrics.follows = (snapshot.metrics.follows ?? 0) + 1;
    event('Novo seguidor', personName(data.user), item, 'follow');
  });
  connection.on(WebcastEvent.SHARE, data => {
    const item = accept('shares', data.common);
    if (!item) return;
    snapshot.metrics.shares = (snapshot.metrics.shares ?? 0) + 1;
    event('Compartilhamento', undefined, item, 'share');
  });
  connection.on(WebcastEvent.MEMBER, data => {
    if (!accept('joins', data.common)) return;
    snapshot.metrics.joins++;
    callbacks.change();
  });
  connection.on(WebcastEvent.SUB_NOTIFY, data => {
    const item = accept('subscriptions', data.common);
    if (!item) return;
    snapshot.metrics.subscriptions = (snapshot.metrics.subscriptions ?? 0) + 1;
    event('Notificação de inscrição', personName(data.user), item, 'sub');
  });
  connection.on(WebcastEvent.LINK_MIC_BATTLE, data => {
    if (![4, 5, 6].includes(data.action) || !accept('battle', data.common) || !data.battleId || data.battleId === '0') return;
    if (memory.battleId !== data.battleId) {
      participants.clear();
      snapshot.battle = undefined;
      memory.battleId = data.battleId;
    }
    for (const anchor of data.anchorsInfo.slice(0, 12)) {
      const person = anchor.value?.user;
      const user = boundedText(person?.displayId) ?? boundedText(person?.nickName);
      if (user) {
        participants.set(anchor.key, { ...participants.get(anchor.key), user, avatar: avatar(person?.avatarThumb) });
      }
    }
    const results = Object.entries(data.battleResult);
    let winner: string | undefined;
    for (const [key, result] of results) {
      const participant = participants.get(key) ?? participants.get(result.userId);
      if (!participant) continue;
      participant.score = count(result.score) ?? participant.score;
      if (result.result === 0) winner = participant.user;
    }
    snapshot.battle = {
      participants: [...participants.values()],
      endsAt: timestamp(data.battleSettings?.endTimeMs) ?? snapshot.battle?.endsAt,
      status: data.action === 4 ? 'Em andamento' : 'Encerrada',
      result: data.action === 5 && winner ? 'Vitória: ' + winner : undefined,
    };
    callbacks.change();
  });
  connection.on(WebcastEvent.LINK_MIC_ARMIES, data => {
    if (data.battleId !== memory.battleId || !snapshot.battle || snapshot.battle.status === 'Encerrada' || !accept('battleScores', data.common)) return;
    for (const [key, army] of Object.entries(data.armies)) {
      const participant = participants.get(key) ?? participants.get(army.anchorIdStr);
      if (participant) participant.score = count(army.hostscore) ?? participant.score;
    }
    callbacks.change();
  });

  async function open() {
    if (euler && apiKey) {
      return euler.open(handle, apiKey, payload => {
        if (disposed) return false;
        const meta = record(payload);
        const room = record(meta.roomInfo);
        const raw = record(meta.raw);
        const owner = record(meta.user);
        const rawRoom = record(raw.data ?? raw);
        if (room.isLive === false) throw new UserOfflineError('Offline');
        const restricted = [rawRoom.is_private, rawRoom.is_paid, rawRoom.is_restricted, record(rawRoom.owner).secret].some(
          value => value === true || value === 'true' || (count(value) ?? 0) > 0,
        );
        const roomId = boundedText(room.id, 40);
        if (room.isLive !== true || !roomId || !/^\d{1,40}$/.test(roomId) || !Object.keys(rawRoom).length || restricted) {
          throw new Error('Public active room could not be confirmed');
        }
        if (snapshot.roomId && snapshot.roomId !== roomId) {
          callbacks.ended();
          return false;
        }
        if (!callbacks.identify(roomId)) return false;
        snapshot.roomId = roomId;
        snapshot.title = boundedText(rawRoom.title, 160);
        snapshot.startedAt = typeof room.startTime === 'string' && Number.isFinite(Date.parse(room.startTime))
          ? Date.parse(room.startTime) : timestamp(room.startTime);
        snapshot.name = boundedText(owner.nickname);
        snapshot.avatar = avatar({ urlList: [owner.avatarUrl] });
        joined = true;
        return true;
      });
    }
    if (!direct) throw new Error('Source configuration missing');
    const roomId = await direct.fetchRoomId();
    if (disposed) return false;
    if (!/^\d{1,40}$/.test(roomId)) throw new Error('Invalid room ID');
    if (snapshot.roomId && snapshot.roomId !== roomId) {
      callbacks.ended();
      return false;
    }

    const info = record(await direct.fetchRoomInfo(roomId));
    if (disposed) return false;
    const room = record(info.data);
    if (count(room.status) === 4) throw new UserOfflineError('Offline');
    const owner = record(room.owner);
    const restricted = [room.is_private, room.is_paid, room.is_restricted, owner.secret].some(
      value => value === true || value === 'true' || (count(value) ?? 0) > 0,
    );
    if (count(room.status) !== 2 || restricted) throw new Error('Public active room could not be confirmed');
    if (!callbacks.identify(roomId)) return false;
    const startedAt = timestamp(room.create_time);
    const title = boundedText(room.title, 160);
    const name = boundedText(owner.nickname);
    const profileImage = avatar(owner.avatar_thumb);

    await direct.connect(roomId);
    if (disposed) return false;
    if (direct.roomId !== roomId) throw new Error('Room changed during connection');
    joined = true;
    snapshot.startedAt = startedAt;
    snapshot.title = title;
    snapshot.name = name;
    snapshot.avatar = profileImage;
    snapshot.roomId = roomId;
    return true;
  }

  let opening: Promise<boolean> | undefined;
  let closing: Promise<void> | undefined;
  return {
    start() {
      opening ??= open();
      return opening;
    },
    close() {
      disposed = true;
      joined = false;
      closing ??= (async () => {
        euler?.close();
        await opening?.catch(() => false);
        await direct?.disconnect().catch(() => {});
      })();
      return closing;
    },
  };
}
