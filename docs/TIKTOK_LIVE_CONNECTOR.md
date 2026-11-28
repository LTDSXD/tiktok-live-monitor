# Análise Técnica: TikTok-Live-Connector e Reprodução de Vídeo da LIVE

Este documento registra a análise da biblioteca [`zerodytrash/TikTok-Live-Connector`](https://github.com/zerodytrash/TikTok-Live-Connector) (versão 2.5.0 instalada no projeto) e detalha o roteiro para integrar tanto o feed de eventos quanto a reprodução de vídeo da transmissão ao vivo na aplicação.

---

## 1. Visão Geral da Biblioteca

O `tiktok-live-connector` é um cliente Node.js que interage com os serviços internos não documentados do TikTok (Webcast API e Webcast Push Service via WebSocket).

### Fluxo de Comunicação:

1. **Resolução de Identificador (`fetchRoomId`):**
   - Recebe o `@usuario` público.
   - Faz scraping na rota web pública `https://www.tiktok.com/@usuario/live` ou consulta a API interna `api-live/user/room/` para recuperar o `roomId` numérico.
2. **Consulta de Metadados e Stream (`fetchRoomInfo`):**
   - Dispara requisição HTTP GET para a Webcast API (`room/info/`).
   - Retorna informações do criador, status da transmissão (`status === 2` para ativo, `4` para offline) e o objeto `stream_url` com os manifestos de vídeo.
3. **Handshake do WebSocket (`connect`):**
   - Estabelece conexão com os servidores de push do TikTok (`wss://webcast...tiktokv.com/webcast/sub/`).
   - **Requisito crítico:** O TikTok exige parâmetros de assinatura criptográfica nos parâmetros de conexão (`X-Bogus`, `msToken` ou assinaturas HMAC do Webcast). O conector delega essa assinatura a uma API de assinatura remota (gerenciada pelo EulerStream via parâmetro `signApiKey`).

---

## 2. Extração da Stream de Vídeo da LIVE

Quando a chamada `fetchRoomInfo(roomId)` é executada com sucesso, o payload retornado pela Webcast API contém a estrutura `stream_url`:

```json
{
  "status_code": 0,
  "data": {
    "id_str": "7320000000000000000",
    "status": 2,
    "title": "Título da LIVE",
    "stream_url": {
      "default_resolution": "ORIGIN",
      "hls_pull_url": "https://pull-hls-f16-c-useast2a.tiktokcdn.com/stage/stream-732...m3u8",
      "flv_pull_url": "https://pull-flv-f16-c-useast2a.tiktokcdn.com/stage/stream-732...flv",
      "pull_data": "{\"stream_data\":{\"ORIGIN\":{\"main\":{\"hls\":\"https://...\"}}}}"
    }
  }
}
```

- **`hls_pull_url`:** URL de streaming adaptativo HLS (formato Apple HTTP Live Streaming, com lista de reprodução `.m3u8` e segmentos de vídeo `.ts`).
- **`flv_pull_url`:** Stream HTTP-FLV contínuo, indicado para players baseados em decodificação WebAssembly ou RTMP.

---

## 3. Estado Atual no Projeto

O projeto `tiktok-live-monitor` já possui componentes arquiteturais preparados para esse fluxo:

1. **Tipagem:** O tipo `Snapshot` em [apps/protocol.ts](file:///g:/tiktok-live-monitor/apps/protocol.ts) já possui o campo opcional `hlsUrl?: string`.
2. **Dependência de Player:** A biblioteca [`hls.js`](file:///g:/tiktok-live-monitor/package.json) (v1.7.4) já consta nas dependências de produção.
3. **Estilos:** O arquivo [apps/web/style.css](file:///g:/tiktok-live-monitor/apps/web/style.css) já reserva a classe de layout `.player-panel`.
4. **Adaptador de Origem:** A classe `PublicLiveConnection` em [apps/server/source.ts](file:///g:/tiktok-live-monitor/apps/server/source.ts) já encapsula o `TikTokLiveConnection`, mas atualmente omite a atribuição de `hlsUrl` ao objeto `snapshot`.

---

## 4. Roteiro de Implementação do Player de Vídeo

Para habilitar a reprodução do vídeo da LIVE na interface, são necessárias alterações nas três camadas do sistema:

### 4.1. Camada de Servidor: Captura do HLS

No arquivo [apps/server/source.ts](file:///g:/tiktok-live-monitor/apps/server/source.ts), na função `open()` para o conector:

```ts
// Leitura do objeto de stream retornado na consulta da sala
const stream = record(room.stream_url);
const hlsUrl = boundedText(stream.hls_pull_url, 1500);

if (hlsUrl && /^https:\/\/[a-z0-9_.-]+\.tiktokcdn\.com\//i.test(hlsUrl)) {
  snapshot.hlsUrl = hlsUrl;
}
```

### 4.2. Segurança e Content Security Policy (CSP)

No arquivo [apps/server/index.ts](file:///g:/tiktok-live-monitor/apps/server/index.ts), o Fastify Helmet atualmente restringe requisições de rede para `'self'`. Para que o navegador consiga requisitar o manifesto `.m3u8` e os fragmentos `.ts` diretamente da CDN do TikTok, a política precisa autorizar os domínios de mídia:

```ts
await app.register(helmet, {
  contentSecurityPolicy: {
    directives: {
      defaultSrc: ["'self'"],
      connectSrc: [
        "'self'",
        'https://*.tiktokcdn.com',
        'https://*.tiktokcdn-us.com',
        'https://*.tiktokcdn-eu.com',
        'https://*.tiktokv.com',
      ],
      mediaSrc: [
        "'self'",
        'blob:',
        'https://*.tiktokcdn.com',
        'https://*.tiktokcdn-us.com',
        'https://*.tiktokcdn-eu.com',
      ],
      imgSrc: ["'self'", 'data:', ...imageHosts],
      styleSrc: ["'self'", "'unsafe-inline'"],
    },
  },
});
```

### 4.3. Restrições de CORS e Alternativa de Proxy

As CDNs do TikTok podem variar o envio de cabeçalhos `Access-Control-Allow-Origin` dependendo da região e da origem HTTP.
- **Navegadores Safari (macOS/iOS):** Suportam HLS nativamente via elemento `<video src="...">`, sem passar pelo mecanismo XHR/Fetch do JavaScript, sendo menos afetados por restrições estritas de CORS.
- **Navegadores Chromium e Firefox:** Requerem `hls.js`, que faz download dos manifestos via `fetch()`. Caso a CDN rejeite a requisição direta por falta de cabeçalho CORS, a solução arquitetural recomendada é criar uma rota proxy reversa no Fastify:
  - Rota: `/api/stream/manifest?target=<url_codificada>`
  - O backend faz o download do manifesto, reescreve os caminhos dos fragmentos `.ts` apontando para o proxy local e repassa os bytes ao cliente com `Access-Control-Allow-Origin: *`.

### 4.4. Camada de Frontend: Componente de Reprodução

Criar o componente `apps/web/LivePlayer.tsx` consumindo `hls.js`:

```tsx
import { useEffect, useRef } from 'react';
import Hls from 'hls.js';

interface LivePlayerProps {
  src: string;
  poster?: string;
}

export function LivePlayer({ src, poster }: LivePlayerProps) {
  const videoRef = useRef<HTMLVideoElement>(null);

  useEffect(() => {
    const video = videoRef.current;
    if (!video || !src) return;

    if (Hls.isSupported()) {
      const hls = new Hls({
        enableWorker: true,
        lowLatencyMode: true,
      });

      hls.loadSource(src);
      hls.attachMedia(video);

      return () => {
        hls.destroy();
      };
    } else if (video.canPlayType('application/vnd.apple.mpegurl')) {
      video.src = src;
    }
  }, [src]);

  return (
    <div className="player-panel">
      <video
        ref={videoRef}
        poster={poster}
        controls
        playsInline
        autoPlay
        muted
        className="w-full rounded-lg bg-black aspect-video object-contain"
      />
    </div>
  );
}
```

---

## 5. Comparativo: Conector Direto vs Provedor Gerenciado (Euler)

| Critério | `TikTok-Live-Connector` (`connector`) | `EulerConnection` (`euler`) |
| --- | --- | --- |
| **Conexão WebSocket** | Conexão direta com os nós de Webcast do TikTok | Conexão gerenciada com cluster da EulerStream |
| **Dependência de Assinatura** | Exige assinar a URL da Webcast API via `signApiKey` | Assinatura e autenticação mantidas pelo fornecedor |
| **Risco de Bloqueio de IP** | Alto se executado em servidores cloud ou datacenters (faixas conhecidas da AWS, GCP, Hetzner etc.) | Baixo (tráfego de coleta distribuído pelo provedor) |
| **Acesso a URL de Vídeo (HLS)** | Acessível diretamente pelo campo `stream_url` retornado em `fetchRoomInfo()` | Disponível apenas se o plano da API contratada incluir envio dos metadados completos da sala |
| **Consumo de Recursos Locais** | Processa decodificação Protobuf diretamente no processo Node.js | Recebe eventos JSON já normalizados |

---

## 6. Riscos e Recomendações Operacionais

1. **IP Rate Limit e Captchas:** O conector direto envia requisições HTTP para a infraestrutura do TikTok. Sem proxies residenciais, o TikTok pode responder com HTTP 429 ou exigir desafio interativo (CAPTCHA), o qual não deve ser automatizado ou contornado.
2. **Termos de Uso e Licença:** A extração e exibição contínua de streams de vídeo de terceiros devem respeitar os Termos de Serviço do TikTok e as políticas de propriedade intelectual vigentes.
3. **Resiliência:** Manter o link alternativo oficial ("Abrir LIVE no TikTok") disponível no painel como fallback para garantir que o usuário acesse a transmissão caso o player enfrente bloqueios de CORS ou descontinuidade de sinal.
