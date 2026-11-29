# Regras do LIVE Monitor

## Escopo e interface

- Mantenha o painel de leitura para transmissões públicas. A entrada recebe apenas o @ do perfil.
- Preserve o layout de PC e a navegação inferior no celular. Para mudanças visuais, confira um desktop e celulares de 390 px e 320 px de largura. Verifique chat, ações, rolagem interna e movimento reduzido quando afetados.
- Identifique o escopo das métricas, o estado de reconexão e dados indisponíveis. Use a mesma validação de @ na interface e no servidor quando alterar o contrato.

## Armazenamento, cache e logs

- Mantenha chat, eventos, ranking e amostras em memória. Ao criar uma estrutura de sessão, defina limite de entradas, tamanho de campos, descarte e comportamento na reconexão. Inclua teste para regressões nos limites ou no descarte.
- Reserve persistência a necessidades operacionais demonstradas, como preservar um contador de cota entre reinícios. Guarde somente os valores necessários e defina expiração. Qualquer histórico de pessoas ou transmissões exige uma decisão explícita de produto.
- Separe cache por finalidade. HTML deve revalidar. Assets com hash podem ter cache longo e imutável. Health, Socket.IO e dados da sessão devem passar sem cache compartilhado. Caches internos precisam de TTL e limite de cardinalidade. Confirme cabeçalhos na origem e no domínio após alterar a política.
- Use logs estruturados com evento, resultado, contagem e duração. Exclua mensagens, nomes de perfis e espectadores, URLs assinadas, chaves, cookies, cabeçalhos completos e payloads da fonte. Defina rotação para logs persistidos. Use métricas agregadas para falhas frequentes.
- Leia somente as chaves de configuração relevantes ao diagnosticar produção. Use `.env.example` para documentar opções. Evite imprimir os valores de segredos em saídas, comandos, capturas ou documentação.
- Só use IP encaminhado depois de validar a origem confiável do proxy e a topologia do túnel. Preserve o limite global de concorrência e o limite por conexão.

## Verificação

- Rode `npm run check`, `npm test` e `npm run build` antes de publicar alterações de código. Para regressões da integração, use fixtures do Euler; para smoke em produção, prefira verificações que não consumam cota de transmissão.
- Em revisões, diferencie o que está no código, o que foi medido e o que depende de testes com carga ou com o fornecedor.
- Registre a revisão e a ordem de trabalho em [docs/AUDITORIA.md](docs/AUDITORIA.md). Verifique a versão distribuída antes de editar ou publicar a partir de outra cópia do projeto.
