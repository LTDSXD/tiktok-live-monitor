# Arquitetura

Estrutura proposta para a produção:

    apps/web          React, Vite, TypeScript, Tailwind, Motion, Recharts e Lucide
    apps/server       Fastify, Socket.IO, gerenciador de sessões e adaptador da fonte
    apps/protocol.ts  Tipos compartilhados de eventos, estados e métricas

Uma instância Node serve os assets e o Socket.IO na mesma origem por trás do Cloudflare Tunnel. O navegador envia um @usuário validado. O servidor consulta o status sob demanda com cache curto, agrupa consultas simultâneas e abre o feed somente para uma sala pública em curso. O adaptador expõe consulta de estado, conexão de leitura e fechamento. O frontend recebe o estado completo da sala na inscrição e nas atualizações. Atualizações frequentes podem ser descartadas para clientes lentos. Após reconectar, o cliente repete a inscrição para receber o estado atual.

Uma sala mantém no máximo uma abertura em andamento e uma conexão ativa, usando o ID da sala assim que a origem o confirmar. A última saída dispara expiração curta. Encerramento confirmado revoga a sessão e libera a memória. Falhas transitórias mantêm estado **Reconectando** com backoff e jitter enquanto ainda houver interessados. Um novo ID indica outra LIVE. O estado offline depende de confirmação da fonte. O monitor não mantém polling contínuo de perfis offline.

## Contrato das métricas

| Informação | Origem ou cálculo |
| --- | --- |
| Criador, título e início | Metadados confirmados da sala. Duração da LIVE só aparece quando o início é conhecido. Cronômetro local mede o tempo de monitoramento. |
| Audiência atual | Última amostra fornecida pela sala com horário. Ao perder conexão, indicar que a informação está desatualizada. |
| Pico, média e evolução | Pico e série das amostras observadas. Média ponderada pelo tempo em intervalos cobertos, com lacunas durante desconexão. |
| Curtidas | Contador total da LIVE quando confirmado. A variação na janela observada usa os deltas disponíveis e leva em conta reinícios de contador. |
| Chat e eventos sociais | Contagens deduplicadas a partir da abertura da sessão. Comentários por minuto dividem o total capturado pelo tempo conectado. Entradas são eventos e uma pessoa pode gerar mais de uma. |
| Presentes, diamantes e ranking | Deduplicar por identificadores confiáveis. Consolidar a contagem da sequência ao encerrá-la conforme o contrato da fonte. Se faltar a confirmação, sinalizar a cobertura parcial. Somar diamantes apenas quando houver quantidade e valor confirmados. |
| PK | Estado por batalha com participantes, pontuação, relógio e resultado conforme os eventos disponíveis. A entrada no meio da batalha pode gerar campos ausentes. |

Cada métrica carrega origem, horário e escopo **Total da LIVE** ou **Desde o início do monitoramento**. Ausência de campo vira **Indisponível**. Zero depende de uma observação válida. Processar o lote inicial apenas se for possível distinguir eventos anteriores à abertura. Limitar campos e filas antes de distribuir, controlar clientes lentos e agrupar atualizações de alta frequência. A opção CSV exporta agregados da sessão ativa.

A reprodução de vídeo permanece inativa. A interface oferece um link para abrir a LIVE no TikTok.
