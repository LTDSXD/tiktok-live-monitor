# TikTok LIVE Monitor

Painel web independente para acompanhar transmissões públicas do TikTok em tempo real. O visitante informa um @usuário e acompanha audiência, chat e eventos disponíveis na integração, em modo de leitura.

## Estado do projeto

A interface, o servidor e os testes automatizados estão disponíveis neste repositório. O modo inicial desativa a fonte ao vivo. O modo Euler opera como piloto e aceita somente os perfis configurados pelo operador. Busca pública por qualquer @, reprodução de vídeo e disponibilidade de todos os eventos estão fora da cobertura validada. O botão **Abrir LIVE no TikTok** leva à transmissão original.

## 1. Executar no computador

Requisitos: Node.js 24 e npm. No GitHub, use **Code** para copiar a URL do repositório e clone-o. Dentro da pasta clonada, execute:

```sh
npm ci
cp .env.example .env
npm run check
npm run build
npm test
npm start
```

Abra [http://localhost:3080](http://localhost:3080). O modo inicial permite revisar a interface e a resposta de integração desativada. Os testes usam dados simulados para exercitar o painel e o fluxo do servidor sem credenciais.

## 2. Configurar uma fonte para o piloto

Edite o arquivo local `.env`. Configure `LIVE_PROVIDER=euler`, informe a chave do Euler em `EULER_API_KEY` e adicione os perfis definidos para o piloto em `EULER_PILOT_HANDLES`, separados por vírgula. Reinicie o processo após a edição. Use apenas uma modalidade que autorize o acesso e a exibição planejados. [Termos do Euler Stream](https://www.eulerstream.com/terms)

| Variável | Uso |
| --- | --- |
| `LIVE_PROVIDER` | `disabled` para avaliar a interface, `euler` para o piloto gerenciado e `connector` para a integração direta experimental. |
| `EULER_API_KEY` | Credencial técnica mantida no servidor. |
| `EULER_PILOT_HANDLES` | Lista de perfis do piloto Euler. |
| `HOST`, `PORT`, `PUBLIC_ORIGIN` | Endereço local, porta e origem HTTP ou HTTPS que o navegador usa. |
| `MAX_ACTIVE_ROOMS`, `MAX_UPSTREAM_STARTS_PER_DAY` | Limites locais de salas simultâneas e de aberturas de conexões. |
| `MAX_CHAT_MESSAGES_PER_ROOM`, `MAX_RECENT_EVENTS_PER_ROOM`, `SESSION_IDLE_SECONDS` | Capacidade dos buffers e prazo de descarte de uma sessão sem visitantes. |

Para testar a fonte isoladamente, rode `npm run pilot:euler -- @usuario` com um perfil do piloto. O comando observa por até dois minutos e mostra estados e contagens de eventos. Repita com um perfil offline para comparar as respostas.

## 3. Usar o painel

1. Digite o @ do criador e selecione **Monitorar LIVE**.
2. Em uma LIVE ativa, consulte espectadores, curtidas, evolução da audiência e chat. Presentes, ranking e batalhas aparecem quando a fonte entrega os dados correspondentes.
3. Use o filtro do chat, pause a rolagem ou limpe a visualização local. No celular, alterne entre as abas.
4. Use **Trocar perfil** para voltar à busca. O painel distingue LIVE encerrada, perfil offline, indisponibilidade e limite de capacidade.

As métricas indicam o escopo da observação. Parte dos números corresponde à sessão monitorada e depende da cobertura do fornecedor. O CSV reúne agregados. Consulte as condições do fornecedor antes de disponibilizar exportações a terceiros.

## 4. Hospedar com Docker

```sh
docker compose config --quiet
docker compose up -d --build
curl --fail http://127.0.0.1:3080/api/health
docker compose logs --tail 50 monitor
```

A porta local atende em loopback. Para publicação via túnel ou proxy reverso, configure HTTPS e encaminhe a origem para `http://127.0.0.1:3080` com suporte a WebSocket. Defina `PUBLIC_ORIGIN` com o endereço externo exato, reinicie o serviço e valide a página, o endpoint de saúde e uma consulta dentro do piloto. [Cloudflare Tunnel](https://developers.cloudflare.com/cloudflare-one/networks/connectors/cloudflare-tunnel/)

## Estrutura e revisão

- `apps/web` contém a interface React, os gráficos Recharts e o fundo animado OGL, com modo de movimento reduzido.
- `apps/server` contém o Fastify, o Socket.IO, as sessões compartilhadas e os adaptadores de leitura.
- `apps/protocol.ts` reúne os tipos de estados e eventos.
- `tests` e `scripts` contêm testes automatizados e a ferramenta de diagnóstico do fornecedor.

| Sintoma | Onde verificar |
| --- | --- |
| Integração desativada | Confira `LIVE_PROVIDER` e reinicie o servidor. |
| Perfil fora do piloto | Confira a lista de perfis da configuração Euler. |
| Perfil offline | Confirme o estado no TikTok e tente novamente quando houver transmissão. |
| Servidor desconectado | Confira `PUBLIC_ORIGIN`, HTTPS, WebSocket no proxy e os logs. |
| Capacidade atingida | Confira as sessões ativas, os limites locais e a cota do fornecedor. |

Leia também [escopo e integrações](PROJECT.md), [arquitetura e métricas](ARCHITECTURE.md), [segurança e privacidade](SECURITY.md) e [variáveis de exemplo](.env.example).
