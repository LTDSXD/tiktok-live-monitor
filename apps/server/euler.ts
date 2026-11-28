import { EventEmitter } from 'node:events';
import { ControlEvent, UserOfflineError, WebcastEvent } from 'tiktok-live-connector';

export class EulerCapacityError extends Error {}

const eventNames: Record<string, WebcastEvent> = {
  WebcastChatMessage: WebcastEvent.CHAT,
  WebcastRoomUserSeqMessage: WebcastEvent.ROOM_USER,
  WebcastLikeMessage: WebcastEvent.LIKE,
  WebcastGiftMessage: WebcastEvent.GIFT,
  WebcastMemberMessage: WebcastEvent.MEMBER,
  WebcastSubNotifyMessage: WebcastEvent.SUB_NOTIFY,
  WebcastImDeleteMessage: WebcastEvent.IM_DELETE,
};
const obj = (value: unknown): Record<string, unknown> =>
  value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : {};

export function mapEulerEvent(type: string, payload: unknown) {
  const data = obj(payload);
  const person = obj(data.user);
  const user = { ...person, id: person.userId, displayId: person.uniqueId, avatarThumb: person.profilePicture };
  switch (type) {
    case 'WebcastChatMessage': return { ...data, user, content: data.comment };
    case 'WebcastRoomUserSeqMessage': return { ...data, total: data.viewerCount };
    case 'WebcastLikeMessage': return { ...data, total: data.totalLikeCount };
    case 'WebcastGiftMessage': {
      const gift = obj(data.giftDetails ?? data.gift);
      return { ...data, user, gift: { ...gift, type: gift.giftType ?? gift.type,
        name: gift.giftName ?? gift.name, image: gift.giftImage ?? gift.image } };
    }
    case 'WebcastImDeleteMessage': return { ...data,
      deleteMsgIds: Array.isArray(data.deleteMsgIds) ? data.deleteMsgIds : [],
      deleteUserIds: Array.isArray(data.deleteUserIds) ? data.deleteUserIds : [] };
    default: return { ...data, user };
  }
}

export class EulerConnection extends EventEmitter {
  #socket?: WebSocket;
  #stopped = false;

  open(handle: string, key: string, confirm: (metadata: unknown) => boolean) {
    const url = new URL('wss://ws.eulerstream.com');
    url.searchParams.set('uniqueId', handle);
    url.searchParams.set('apiKey', key);
    url.searchParams.set('features.syntheticPresence', 'false');

    return new Promise<boolean>((resolve, reject) => {
      const socket = this.#socket = new WebSocket(url);
      let active = false;
      let settled = false;
      const timer = setTimeout(() => {
        settled = true;
        reject(new Error('Euler room confirmation timed out'));
        this.close();
      }, 12000);

      socket.addEventListener('message', ({ data }) => {
        if (this.#stopped || (settled && !active) || typeof data !== 'string' || data.length > 2_000_000) return;
        let frame: Record<string, unknown>;
        try { frame = obj(JSON.parse(data)); } catch { return; }
        for (const raw of [frame, ...(Array.isArray(frame.messages) ? frame.messages.slice(0, 2000) : [])]) {
          const { type, data: payload } = obj(raw);
          if (typeof type !== 'string') continue;
          if (type === 'roomInfo' && !settled) {
            settled = true;
            clearTimeout(timer);
            try {
              active = confirm(payload);
              resolve(active);
            } catch (error) {
              reject(error);
            }
            if (!active) break;
          } else if (active && !this.#stopped) {
            const event = eventNames[type];
            if (event && Object.hasOwn(eventNames, type)) this.emit(event, mapEulerEvent(type, payload));
          }
        }
      });
      socket.addEventListener('close', ({ code }) => {
        clearTimeout(timer);
        if (!settled) {
          settled = true;
          if (this.#stopped) resolve(false);
          else if (code === 4404) reject(new UserOfflineError('Offline'));
          else if (code === 4429) reject(new EulerCapacityError());
          else reject(new Error('Euler failed to verify the room'));
        } else if (active && !this.#stopped) {
          if (code === 4005 || code === 4404) this.emit(WebcastEvent.STREAM_END);
          else if (code === 4429) this.emit('eulerCapacity');
          else this.emit(ControlEvent.DISCONNECTED);
        }
      }, { once: true });
    });
  }

  close() {
    this.#stopped = true;
    const socket = this.#socket;
    if (socket && socket.readyState < WebSocket.CLOSING) socket.close();
  }
}
