# TikTok LIVE Monitor

Painel web independente para acompanhar transmissões públicas do TikTok em tempo real. O visitante informa um @usuário e acompanha audiência, chat e eventos disponíveis na integração, em modo de leitura.

---

## Estado do Projeto

A interface, o servidor e os testes automatizados estão disponíveis neste repositório.
- **Modo inicial (`LIVE_PROVIDER=disabled`)**: desativa a conexão ao vivo upstream e permite abrir a interface e testar a resposta de integração desativada sem credenciais. Os dados simulados são usados nos testes automatizados.
- **Modo Euler (`LIVE_PROVIDER=euler`)**: opera como piloto gerenciado e aceita somente os perfis configurados em `EULER_PILOT_HANDLES` com chave de API cadastrada.
- **Modo Conexão Direta (`LIVE_PROVIDER=connector`)**: integração direta experimental via Webcast do TikTok (`tiktok-live-connector`). Sujeita a rate limits de assinatura e bloqueios anti-bot da rede do TikTok.
- A reprodução de vídeo direto e o bypass de autenticação não fazem parte do escopo; o botão **Abrir LIVE no TikTok** encaminha para a transmissão oficial.

---

## 1. Requisitos de Ambiente

- **Node.js 24.x ou superior**: O projeto executa arquivos TypeScript no backend (`apps/server/index.ts`) diretamente via Node.js nativo (type stripping) e utiliza a flag `--env-file-if-exists`. Versões anteriores (como Node 18 ou 20) não suportam essa sintaxe sem loaders adicionais.
- **npm** (v10 ou superior).

---

## 2. Passo a Passo para Execução Local

### No Windows (PowerShell):
```powershell
# 1. Instalar dependências congeladas
npm ci

# 2. Criar arquivo de configuração de variáveis
Copy-Item .env.example .env

# 3. Validar tipagem TypeScript
npm run check

# 4. Compilar o frontend (essencial para que o servidor sirva a interface)
npm run build

# 5. Executar os testes automatizados
npm test

# 6. Iniciar o servidor de aplicação
npm start
```

### No Linux ou macOS (Bash):
```sh
npm ci
cp .env.example .env
npm run check
npm run build
npm test
npm start
```

Após iniciar, acesse no navegador: [http://localhost:3080](http://localhost:3080).

---

## 3. Configuração de Provedores (`.env`)

Edite o arquivo `.env` para ajustar o comportamento da fonte de dados:

```env
HOST=127.0.0.1
PORT=3080
PUBLIC_ORIGIN=http://localhost:3080

# Modos: disabled | connector | euler
LIVE_PROVIDER=disabled

# A chave é obrigatória no modo Euler. O conector direto também pode usá-la para assinatura.
EULER_API_KEY=
# Perfis explícitos do piloto, separados por vírgula
EULER_PILOT_HANDLES=

# Limites de capacidade e buffers
MAX_ACTIVE_ROOMS=3
MAX_UPSTREAM_STARTS_PER_DAY=80
MAX_CHAT_MESSAGES_PER_ROOM=200
MAX_RECENT_EVENTS_PER_ROOM=200
SESSION_IDLE_SECONDS=30
```

### Comparativo dos Provedores:

| Provedor | Quando Usar | Requisitos | Comportamento |
| --- | --- | --- | --- |
| `disabled` (Padrão) | Avaliar a interface gráfica, layout e fluxos do cliente | Nenhum | Responde que a integração está desativada ao buscar perfis. Não gasta cotas nem realiza chamadas externas. |
| `connector` | Testes experimentais de conexão direta com o Webcast do TikTok | A conexão depende do serviço de assinatura. O projeto encaminha `EULER_API_KEY` quando fornecida. | Conecta diretamente via WebSocket do TikTok. Pode sofrer bloqueios temporários de IP (HTTP 429 ou `SignatureRateLimitError`) por mecanismos do TikTok. |
| `euler` | Piloto com conexões estáveis gerenciadas | Conta e chave técnica no [Euler Stream](https://www.eulerstream.com/terms) | Conecta via `wss://ws.eulerstream.com`. Aceita somente perfis listados em `EULER_PILOT_HANDLES`. |

Para testar isoladamente o fornecedor Euler via linha de comando:
```sh
npm run pilot:euler -- @usuario
```

---

## 4. Diagnóstico de Problemas: Por que não está funcionando?

Se a aplicação não iniciar ou não responder conforme o esperado, verifique as causas mais frequentes identificadas no diagnóstico do projeto:

### 1. Erro `ERR_MODULE_NOT_FOUND` (ex: `Cannot find package 'socket.io-client'`)
- **Causa**: As dependências do projeto ainda não foram baixadas na pasta `node_modules`.
- **Solução**: Execute `npm ci` na raiz do projeto.

### 2. Erro 404 ao acessar `http://localhost:3080`
- **Causa**: O frontend não foi compilado. O servidor Fastify busca os arquivos estáticos na pasta `dist/`. Se essa pasta não existir, a rota raiz (`/`) retorna 404.
- **Solução**: Execute `npm run build` antes de iniciar o servidor com `npm start`.

### 3. Mensagem no painel: "A integração de dados ao vivo está desativada"
- **Causa**: O arquivo `.env` está com `LIVE_PROVIDER=disabled` (ou o arquivo `.env` não foi criado a partir de `.env.example`).
- **Solução**: No `.env`, altere `LIVE_PROVIDER` para `connector` (conexão direta) ou `euler` (piloto gerenciado) e reinicie o servidor.

### 4. Erro: "Euler requires an API key and at least one explicit pilot profile" ao iniciar
- **Causa**: `LIVE_PROVIDER=euler` foi selecionado, mas `EULER_API_KEY` está em branco ou `EULER_PILOT_HANDLES` não contém nenhum perfil.
- **Solução**: Preencha uma chave válida em `EULER_API_KEY` e adicione ao menos um perfil em `EULER_PILOT_HANDLES` (ex: `EULER_PILOT_HANDLES=criadorexemplo`).

### 5. Mensagem no painel: "Este perfil está fora do piloto do monitor"
- **Causa**: Em modo `LIVE_PROVIDER=euler`, o sistema restringe o acesso aos criadores cadastrados na lista do piloto para limitar as consultas feitas com a chave do projeto. A seção 7.3 do Euler restringe buscas abertas por visitantes. [Termos do Euler Stream](https://www.eulerstream.com/terms)
- **Solução**: Insira o @ do criador na variável `EULER_PILOT_HANDLES` no `.env` e reinicie o servidor.

### 6. Mensagem no painel: "Limite temporário da fonte. Tente novamente mais tarde"
- **Causa**: Atingimento do limite diário (`MAX_UPSTREAM_STARTS_PER_DAY`), concorrência de salas (`MAX_ACTIVE_ROOMS`) ou resposta HTTP 429 da fonte upstream.
- **Solução**: Aguarde o período de resfriamento (backoff) ou ajuste os limites no `.env` respeitando a cota da sua chave.

### 7. Erros de sintaxe ao executar `node apps/server/index.ts`
- **Causa**: Versão do Node.js incompatível (Node.js 18 ou 20).
- **Solução**: Atualize o Node.js para a versão 24 ou superior (`node -v` deve exibir `v24.x.x`).

---

## 5. Execução em Contêiner Docker

Para executar em ambiente isolado via Docker:

```sh
# Validar configuração do Compose
docker compose config --quiet

# Construir imagem e subir serviço
docker compose up -d --build

# Checar saúde da API
curl --fail http://127.0.0.1:3080/api/health

# Acompanhar logs de execução
docker compose logs -f monitor
```

---

## 6. Arquitetura e Estrutura de Pastas

```text
tiktok-live-monitor/
├── apps/
│   ├── protocol.ts         # Tipos compartilhados de Snapshot, Status e eventos
│   ├── server/
│   │   ├── index.ts        # Ponto de entrada Fastify, Socket.IO e gestão de sessões
│   │   ├── source.ts       # Adaptador unificado (TikTokLiveConnection / EulerConnection)
│   │   └── euler.ts        # Driver WebSocket para EulerStream
│   └── web/
│       ├── main.tsx        # Aplicação React do painel de monitoramento
│       ├── AudienceChart.tsx # Gráfico de audiência (Recharts) com lazy loading
│       ├── Ambient.tsx     # Fundo animado com OGL / Shaders e motion safety
│       └── glass.ts        # Efeitos visuais e componentes de suporte
├── docs/
│   ├── README.md           # Índice de documentação adicional
│   └── TIKTOK_LIVE_CONNECTOR.md # Integração do conector e escopo de mídia
├── public/                 # Fontes e recursos estáticos
├── scripts/
│   └── pilot-euler.mjs     # Script de diagnóstico CLI do provedor Euler
├── tests/
│   ├── smoke.mjs           # Testes de integração E2E com Socket.IO e Fastify
│   ├── pilot-euler.mjs     # Testes unitários do parser de eventos Euler
│   └── fixtures/           # Mock do connector para testes sem credenciais
├── ARCHITECTURE.md         # Documento detalhado de arquitetura e métricas
├── PROJECT.md              # Escopo de produto e plano de pilotos
└── SECURITY.md             # Políticas de segurança e boas práticas
```

---

## 7. Validação e Testes

O projeto conta com bateria de testes automatizados com mocks de conectores e teste de fumaça com servidor real:

```sh
# Executar todos os testes
npm test

# Executar checagem estática de tipos
npm run check
```

## Verificação em produção

`/api/health` confirma que o processo responde e informa o modo configurado. Verifique o fornecedor com uma consulta a um perfil autorizado. O contador diário de aberturas é local ao processo e reinicia com ele. Atrás de um proxy, visitantes podem compartilhar o limite de conexões aplicado ao endereço TCP.

Veja o [índice da documentação](docs/README.md).
