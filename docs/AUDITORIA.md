# Auditoria do LIVE Monitor

Revisão de 28/11/2026. Escopo de código, interface, integração Euler, armazenamento, implantação, logs e cache. Referência de produção no domínio público e no contêiner do monitor.

## Estado antes das correções

| Área | Evidência |
| --- | --- |
| Armazenamento | O monitor roda sem volumes Docker. O código mantém sessões, chat, eventos, série de audiência, deduplicação e rankings em memória. O frontend exporta CSV localmente quando solicitado. |
| Retenção | Padrão de 30 s após sair o último observador. O código limita chat e eventos a 200 por sala, a série a 240 pontos, o ranking interno a 200 usuários e cada conjunto de deduplicação a 4 mil chaves. A memória é liberada ao descartar a sessão. |
| Recursos | Uma medição de 75,73 MiB de RAM, com aproximadamente 242 MiB de dependências instaladas na imagem e 928 KiB de arquivos do frontend. O contêiner usa a memória disponível do host sem limite próprio. Trata-se de uma amostra pontual. |
| Logs | Fastify com logger desativado. O contêiner tinha uma linha de inicialização na amostra. O driver `json-file` não apresenta configuração de rotação para o monitor. A retenção dos logs do túnel e da borda ficou fora desta verificação. |
| Cache | O domínio entregava HTML com `public, max-age=0`, assets e fonte com `public, max-age=14400` e health com `CF-Cache-Status: DYNAMIC`. O health não trazia `Cache-Control` explícito. O cache de perfis offline vale 20 s para consultas e tem até 100 entradas. |
| Interface | Em uma navegação Chromium na viewport móvel de 390 × 844, LCP de 688 ms e TTFB de 220 ms na tela pública de busca. Interação, métricas de campo e carga do painel durante uma LIVE não foram medidas neste ensaio. |
| Verificação | TypeScript e cinco testes passaram. Os testes de integração usam fixtures. O health público confirma processo e provedor configurado. |

## Achados que orientaram as correções

1. **Preservar a cota após reinícios.** O limite diário de aberturas é um contador em memória, incluindo tentativas e reconexões. O ciclo vira à meia-noite UTC. Se o limite local precisar ser aplicado mesmo em redeploys, persistir só a data e a contagem de forma atômica, ou usar a cota oficial do fornecedor quando disponível. Incluir o fluxo REST de avatar no orçamento se ele consumir a mesma cota. [Controle de abertura e consulta de avatar](../apps/server/index.ts)
2. **Adicionar observabilidade com retenção curta.** Registrar eventos agregados como abertura confirmada, offline, timeout, cota, reconexão e encerramento. Definir rotação Docker, por exemplo 10 MiB por arquivo e três arquivos, com revisão conforme uso. Acompanhar total de salas, clientes, latência da fonte e memória. Excluir dos registros identificadores, conteúdo da LIVE, chaves, URLs assinadas e erros brutos da fonte. [Compose](../compose.yaml) · [Servidor](../apps/server/index.ts)
3. **Revisar limite de conexões no túnel.** O limitador usa o endereço TCP imediato. Atrás do proxy, visitantes podem compartilhar o mesmo contador. Confirmar o caminho em produção antes de mover parte do limite para a borda ou aceitar IP encaminhado de um proxy confiável. Manter os limites globais atuais durante a avaliação. [Admissão Socket.IO](../apps/server/index.ts)
4. **Explicitar política de cache.** HTML com revalidação, `no-store` para health e transporte de sessão e cache longo imutável para JS/CSS com hash. Servir fontes sem hash com política revalidável ou versionar o nome. Verificar cabeçalhos no Fastify e no Cloudflare. O cache offline já tem limite, mas entradas expiradas podem ficar no mapa até substituição. A limpeza por TTL é secundária porque o mapa tem teto de 100 entradas. [Servidor estático](../apps/server/index.ts)
5. **Medir tráfego e memória em carga controlada.** O Socket.IO pode enviar até cinco snapshots por segundo por sessão em atualização contínua. Cada snapshot inclui listas inteiras. Medir tamanho por mensagem, bytes por cliente e RAM com chats e eventos preenchidos. Se saturar com a carga esperada, manter snapshot para inscrição e reconexão e migrar atualizações frequentes para lotes incrementais. Dimensionar limite de RAM Docker depois do ensaio. [Publicação em lote](../apps/server/index.ts)
6. **Alinhar o contrato com Euler e cobrir casos de borda.** Os handlers de seguimento, compartilhamento e PK existem na normalização, mas a tabela do adaptador Euler não emite esses eventos. A interface deve continuar mostrando dados indisponíveis até haver amostras verificadas para suportá-los. A busca web também aceita ponto no início e exige dois caracteres, enquanto o servidor rejeita ponto inicial e aceita um. Unificar a validação e testar recuperação, descarte da sessão e comportamento com cota esgotada. [Adaptador Euler](../apps/server/euler.ts) · [Interface](../apps/web/main.tsx)
7. **Definir a fonte de publicação.** A pasta operacional e o checkout público divergem em frontend, servidor, protocolo e testes. Vincular cada publicação a uma versão rastreável e atualizar a documentação de acordo com o código efetivamente distribuído.

## O que pode sair

- `@paper-design/shaders-react`, `three` e `vanta` constam em devDependencies e não têm imports no código do projeto. O efeito usa OGL. Remover em uma alteração do manifesto e lockfile seguida de build.
- `public/editorial-light.webp` tem 28 KiB e segue para o build sem referências no frontend. Remover junto com os recursos antigos.
- Ferramentas usadas exclusivamente no build, como Tailwind e seu plugin Vite, podem sair da imagem final ao passar para devDependencies. A imagem ainda precisa das dependências de runtime importadas pelo servidor.
- Banco para histórico, Redis e coleta de payloads brutos têm baixo valor na implantação atual de instância única. A demanda concreta por persistência hoje é o contador da cota, caso precise sobreviver a reinícios.

## Correções aplicadas em 28/11/2026

- O Compose persiste o contador diário em um volume. O arquivo contém data UTC e total reservado. A gravação atômica ocorre antes da solicitação. A cota local inclui tentativas WebSocket e as consultas REST de avatar por precaução. A documentação do Euler descreve conjuntos de limites, mas não confirma que ambas as rotas deste projeto debitem o mesmo saldo para esta chave. O primeiro deploy com volume começa uma nova contagem local. [Limites Euler](https://www.eulerstream.com/docs/api/accounts#get-rate-limits)
- O serviço registra transições e falhas por categoria, além de contagens e RSS a cada minuto. A rotação mantém até três arquivos de aproximadamente 10 MiB. O Compose limita a memória a 384 MiB.
- Uma conexão pública confirmou o ingresso pelo loopback do host e pelo gateway da rede dedicada do contêiner. O serviço usa `CF-Connecting-IP` somente para o endereço TCP exato configurado como proxy confiável. [Cabeçalhos Cloudflare](https://developers.cloudflare.com/fundamentals/reference/http-headers/#cf-connecting-ip)
- HTML e arquivos sem hash revalidam. JS e CSS com hash são imutáveis por um ano. Health e respostas do transporte Socket.IO usam `no-store`. O cache negativo elimina entradas expiradas ao receber novas consultas.
- A simulação local de sete segundos, com 30 clientes em três salas e listas de 200 itens, caiu de 80,8 MB para 5,24 MB de payload JSON agregado, redução de aproximadamente 94%. Pico medido do processo após o ajuste de aproximadamente 150 MiB de RSS. A contagem exclui a sobrecarga do protocolo e a simulação não representa um ensaio prolongado em produção.
- Validação do @ compartilhada, recursos gráficos antigos removidos e dependências de frontend movidas para o build. A pasta de dependências do contêiner caiu de 242 MiB para 68 MiB. A versão publicada é identificada no health pelo hash de código, assets compilados, lockfile e configuração versionável da imagem. Esta auditoria descreve o código operacional que foi sincronizado com o repositório privado.
- Seguimentos, compartilhamentos e PK continuam dependentes de eventos confirmados do Euler. O contrato público consultado não exemplifica os frames necessários para ativar esses indicadores com segurança.
