// This preload is used only by the smoke test. It makes no network requests.
import { TikTokLiveConnection, WebcastEvent } from 'tiktok-live-connector';

const prototype = TikTokLiveConnection.prototype;
prototype.fetchRoomId = async () => '12345';
prototype.fetchRoomInfo = async () => ({ data: { status: 2, title: 'LIVE de teste' } });
prototype.connect = async function (roomId) {
  this.webClient.roomId = roomId;
  console.log('fixture-connector-open');
  setTimeout(() => {
    const common = { msgId: '101', createTime: String(Date.now()) };
    const chat = { common, content: 'Mensagem de teste', user: { displayId: 'qa' } };
    this.emit(WebcastEvent.CHAT, chat);
    this.emit(WebcastEvent.CHAT, chat);
    this.emit(WebcastEvent.GIFT, {
      common: { ...common, msgId: '102' },
      groupId: '20',
      gift: { type: 1, name: 'Flor', diamondCount: 1 },
      giftId: '10',
      repeatCount: 1,
      repeatEnd: false,
      user: { id: '42', displayId: 'qa' },
    });
    this.emit(WebcastEvent.GIFT, {
      common: { ...common, msgId: '103' },
      groupId: '20',
      gift: { type: 1, name: 'Flor', diamondCount: 1 },
      giftId: '10',
      repeatCount: 3,
      repeatEnd: true,
      user: { id: '42', displayId: 'qa' },
    });
  }, 100);
  setTimeout(() => this.emit(WebcastEvent.STREAM_END, {}), 1300);
  return {};
};
prototype.disconnect = async function () {};
