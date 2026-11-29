import { EulerConnection } from '../../apps/server/euler.ts';
import { ControlEvent, WebcastEvent } from 'tiktok-live-connector';

const fetchLocal = globalThis.fetch;
globalThis.fetch = (input, options) => {
  if (new URL(input).origin === 'https://api.eulerstream.com') {
    return Promise.resolve(new Response(null, { status: 404 }));
  }
  return fetchLocal(input, options);
};

let starts = 0;

EulerConnection.prototype.open = async function (_handle, _key, confirm) {
  const active = confirm({ roomInfo: { id: '12345', isLive: true }, raw: { data: { title: 'LIVE de teste' } } });
  console.log('fixture-euler-open');
  const firstDisconnect = process.env.FIXTURE_DISCONNECT_FIRST === 'true' && starts++ === 0;
  if (!active) return false;
  setTimeout(() => {
    const common = { msgId: '101', createTime: String(Date.now()) };
    const chat = { common, content: 'Mensagem de teste', user: { displayId: 'qa' } };
    this.emit(WebcastEvent.CHAT, chat);
    this.emit(WebcastEvent.CHAT, chat);
    for (const [id, repeatCount, repeatEnd] of [['102', 1, false], ['103', 3, true]]) {
      this.emit(WebcastEvent.GIFT, {
        common: { ...common, msgId: id },
        groupId: '20',
        gift: { type: 1, name: 'Flor', diamondCount: 1 },
        giftId: '10',
        repeatCount,
        repeatEnd,
        user: { id: '42', displayId: 'qa' },
      });
    }
  }, 100);
  setTimeout(() => this.emit(firstDisconnect ? ControlEvent.DISCONNECTED : WebcastEvent.STREAM_END, {}), 1300);
  return true;
};
