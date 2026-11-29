import assert from 'node:assert/strict';
import { test } from 'node:test';
import { probe } from '../scripts/pilot-euler.mjs';

function socketFixture(frames, closeCode) {
  return class extends EventTarget {
    constructor(url) {
      super();
      assert.equal(url.host, 'ws.eulerstream.com');
      assert.equal(url.searchParams.get('uniqueId'), 'creator');
      assert.equal(url.searchParams.get('features.syntheticPresence'), 'false');
      queueMicrotask(() => {
        this.dispatchEvent(new Event('open'));
        for (const frame of frames) this.dispatchEvent(new MessageEvent('message', { data: JSON.stringify(frame) }));
        this.dispatchEvent(Object.assign(new Event('close'), { code: closeCode }));
      });
    }
  };
}

test('Euler probe counts bundled events and distinguishes a finished LIVE', async () => {
  const frames = [{ type: 'roomInfo' }, { messages: [
    { type: 'WebcastChatMessage', data: { content: 'texto de teste' } },
    { type: 'WebcastRoomUserSeqMessage', data: { total: 10 } },
    { type: 'WebcastGiftMessage', data: {} },
  ] }];
  const result = await probe('creator', 'fixture-key', { Socket: socketFixture(frames, 4005) });
  assert.equal(result.chatEAudienciaConfirmados, true);
  assert.equal(result.metadadosRecebidos, true);
  assert.equal(result.status, 'live_encerrada');
  assert.equal(result.eventos.presentes, 1);
  assert.doesNotMatch(JSON.stringify(result), /fixture-key|texto de teste/);
});

test('Euler probe distinguishes offline, access denial and quota', async () => {
  for (const [code, expected] of [[4404, 'offline'], [4403, 'acesso_negado'], [4429, 'limite_atingido']]) {
    const result = await probe('creator', 'fixture-key', { Socket: socketFixture([], code) });
    assert.equal(result.status, expected);
    assert.equal(result.chatEAudienciaConfirmados, false);
  }
});

test('managed source maps room, chat, audience and likes and signals expiry for reconnect', async () => {
  const { openSource, freshSnapshot, sourceMemory } = await import('../apps/server/source.ts');
  const frames = [
    { type: 'roomInfo', data: { roomInfo: { id: '123', isLive: true }, raw: { data: { is_private: false } }, user: { nickname: 'Anfitrião' } } },
    { messages: [
      { type: 'WebcastChatMessage', data: { user: { uniqueId: 'viewer', userId: '456',
        profilePicture: { url: ['https://p16-common.tiktokcdn-eu.com/avatar.webp'] } }, comment: 'Teste' } },
      { type: 'WebcastRoomUserSeqMessage', data: { viewerCount: 21 } },
      { type: 'WebcastLikeMessage', data: { totalLikeCount: 320 } },
      { type: 'WebcastGiftMessage', data: { groupId: '1', giftId: 2, repeatCount: 1, repeatEnd: 0,
        giftDetails: { giftType: 1, giftName: 'Rosa', diamondCount: 1 } } },
      { type: 'WebcastGiftMessage', data: { groupId: '1', giftId: 2, repeatCount: 3, repeatEnd: 1,
        giftDetails: { giftType: 1, giftName: 'Rosa', diamondCount: 1 } } },
    ] },
  ];
  const original = globalThis.WebSocket;
  globalThis.WebSocket = class extends socketFixture(frames, 4555) {
    static CLOSING = 2;
    readyState = 3;
  };
  try {
    const snapshot = freshSnapshot('creator');
    let interrupted = 0;
    const source = openSource('creator', 'fixture-key', snapshot, { chat: 5, events: 5, history: 5 }, sourceMemory(), {
      change() {}, ended() {}, capacity() {}, identify: id => id === '123', closed() { interrupted++; },
    });
    assert.equal(await source.start(), true);
    assert.equal(snapshot.roomId, '123');
    assert.equal(snapshot.chat[0].text, 'Teste');
    assert.equal(snapshot.chat[0].avatar, 'https://p16-common.tiktokcdn-eu.com/avatar.webp');
    assert.equal(snapshot.metrics.viewers, 21);
    assert.equal(snapshot.metrics.likes, 320);
    assert.equal(snapshot.metrics.follows, undefined);
    assert.equal(snapshot.metrics.shares, undefined);
    assert.equal(snapshot.metrics.gifts, 3);
    assert.equal(snapshot.metrics.diamonds, 3);
    assert.equal(interrupted, 1);
    await source.close();
  } finally {
    globalThis.WebSocket = original;
  }
});
