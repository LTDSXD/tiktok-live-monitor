import { pathToFileURL } from 'node:url';

const categories = new Map([
  ['chat', 'chat'], ['WebcastChatMessage', 'chat'],
  ['roomUser', 'audiencia'], ['WebcastRoomUserSeqMessage', 'audiencia'],
  ['gift', 'presentes'], ['WebcastGiftMessage', 'presentes'],
  ['like', 'curtidas'], ['WebcastLikeMessage', 'curtidas'],
]);

const closeStatus = new Map([
  [4005, 'live_encerrada'], [4006, 'sem_eventos'], [4400, 'opcoes_invalidas'],
  [4401, 'chave_recusada'], [4403, 'acesso_negado'], [4404, 'offline'],
  [4429, 'limite_atingido'], [4556, 'falha_webcast'], [4557, 'falha_metadados'],
]);

export function probe(handle, key, { Socket = WebSocket, timeoutMs = 120_000 } = {}) {
  const url = new URL('wss://ws.eulerstream.com');
  url.searchParams.set('uniqueId', handle);
  url.searchParams.set('apiKey', key);
  url.searchParams.set('features.syntheticPresence', 'false');

  return new Promise(resolve => {
    const counts = { chat: 0, audiencia: 0, presentes: 0, curtidas: 0 };
    const unknownTypes = new Set();
    let opened = false;
    let roomInfo = false;
    let completed = false;
    const socket = new Socket(url);
    const timer = setTimeout(() => {
      finish(opened ? 'janela_concluida' : 'tempo_conexao_esgotado');
      socket.close();
    }, timeoutMs);

    function finish(status, code) {
      if (completed) return;
      completed = true;
      clearTimeout(timer);
      resolve({ handle, status, code, socketAberto: opened, metadadosRecebidos: roomInfo,
        eventos: counts, outrosTipos: [...unknownTypes], chatEAudienciaConfirmados: counts.chat > 0 && counts.audiencia > 0 });
    }

    socket.addEventListener('open', () => { opened = true; });
    socket.addEventListener('message', event => {
      if (completed || typeof event.data !== 'string' || event.data.length > 2_000_000) return;
      let frame;
      try { frame = JSON.parse(event.data); } catch { return; }
      if (!frame || typeof frame !== 'object') return;
      const messages = Array.isArray(frame.messages) ? frame.messages : [];
      for (const item of [frame, ...messages]) {
        const type = item?.type ?? item?.event;
        if (type === 'roomInfo') roomInfo = true;
        const category = categories.get(type);
        if (category && item.data && typeof item.data === 'object') counts[category]++;
        else if (typeof type === 'string' && /^(Webcast[A-Za-z]+Message|[a-z][a-zA-Z]{0,39})$/.test(type)
          && unknownTypes.size < 30) unknownTypes.add(type);
      }
    });
    socket.addEventListener('close', event => finish(closeStatus.get(event.code) ?? 'conexao_encerrada', event.code));
    socket.addEventListener('error', () => {
      // On abnormal disconnect the close event supplies additional context.
    });
  });
}

async function main() {
  const handle = process.argv[2]?.trim().replace(/^@/, '').toLowerCase();
  if (!handle || !/^[a-z0-9_](?:[a-z0-9_.]{0,22}[a-z0-9_])?$/.test(handle)) {
    console.error('Informe um @usuário válido para o piloto.');
    return 2;
  }
  const key = process.env.EULER_API_KEY?.trim();
  if (!key) {
    console.error('Piloto real indisponível: EULER_API_KEY ausente no ambiente do servidor.');
    return 2;
  }
  try {
    const result = await probe(handle, key);
    console.log(JSON.stringify(result, null, 2));
    return result.chatEAudienciaConfirmados ? 0 : 1;
  } catch {
    console.error('Falha ao iniciar o WebSocket do piloto.');
    return 1;
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  process.exitCode = await main();
}
