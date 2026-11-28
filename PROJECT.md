# Projeto

## Experiência

A entrada tem um campo **@usuário** e o botão **Monitorar LIVE**. O status é consultado no envio. Uma LIVE pública ativa abre o painel. Para um perfil offline, mostrar **Este perfil não está ao vivo** e **Consultar novamente**. Para falhas e capacidade esgotada, usar mensagens próprias. Após o fim da LIVE, fechar a sessão, descartar seus dados e voltar à busca com o aviso **LIVE encerrada**.

O painel começa com criador, título, status da conexão, cronômetro e link **Abrir LIVE no TikTok**. Desktop usa métricas e gráficos ao lado do chat. Celular usa abas **Resumo**, **Chat** e **Eventos**, com presentes e PK quando disponíveis. O chat oferece filtro, pausa de rolagem e limpeza local. A interface usa a paleta e os painéis translúcidos do briefing, com contraste e movimento reduzido. A referência visual será aplicada quando estiver disponível.

## Integrações avaliadas

| Opção | Decisão |
| --- | --- |
| [TikTok-Live-Connector](https://github.com/zerodytrash/TikTok-Live-Connector) | Primeiro candidato por encaixar em Node/TypeScript e documentar os eventos básicos. O projeto usa o Webcast interno, depende de assinatura e o mantenedor o descreve como experimental. Conferir a licença modificada no commit escolhido antes de distribuir ou hospedar. |
| [Euler Stream WebSocket](https://www.eulerstream.com/websockets) | Segundo candidato, pela cobertura documentada mais ampla e conexão gerenciada. Comparar cobertura real, permissão de reexibição e estabilidade na modalidade Community. |
| [TikTokLive para Python](https://github.com/isaackogan/TikTokLive) e [cliente Go](https://github.com/gilang-as/go-tiktok-live-connector) | Alternativas de implementação com dependência de assinatura Euler documentada. A troca de linguagem acrescentaria operação e manteria uma dependência comum. |
| [Research API](https://developers.tiktok.com/docs/en/about-research-api) e [Embed Player](https://developers.tiktok.com/docs/en/embed-player) | O primeiro exige aprovação e a documentação descreve consultas de pesquisa. O segundo incorpora posts. A documentação consultada não confirma um feed de LIVE para este escopo. |

[O Euler lista](https://www.eulerstream.com/pricing) no Community US$ 0, 1.500 requisições/dia, 100 salas distintas/dia e 25 WebSockets simultâneos. São limites anunciados para o plano, sujeitos às regras por rota e à modalidade de conexão. Confirmar o consumo de cada operação e a cota efetiva da chave gratuita. O cadastro técnico do operador no Euler é distinto do acesso anônimo dos visitantes. O orçamento para serviços novos é R$ 0, usando servidor e domínio existentes. Ao atingir capacidade, manter os monitoramentos ativos quando possível, recusar novas conexões com mensagem clara e respeitar o prazo de nova tentativa do fornecedor. [Limites de API](https://www.eulerstream.com/docs/api/rate-limits)

## Ordem de entrega

1. Confirmar uma fonte autorizada para ler e reexibir os campos no Brasil e verificar a licença da versão escolhida.
2. Fazer um piloto com uma LIVE pública autorizada e um perfil offline. Registrar versão, rota, evento, campos presentes, significado do contador, custo de cota e condições de acesso. Comparar abertura, reconexão, encerramento e reação a indisponibilidade. Usar apenas eventos públicos necessários ao produto.
3. Implementar busca, resumo, gráficos e chat de leitura com a cobertura validada. Adicionar presentes, ranking, inscrições, PK, perguntas, emotes, enquetes e outros eventos somente à medida que forem observados e autorizados.
4. Verificar áudio, vídeo, expiração e CORS em Chrome e Safari se houver reprodução externa autorizada. O link oficial atende ao fluxo desde o primeiro release.
5. Testar duas visitas simultâneas na mesma sala, troca de streamer, sinais de fim da LIVE, retomada da página, limites, uso de memória e interface móvel. Validar publicação e HTTPS após identificar como o túnel existente é gerenciado.

Para aprovar o lançamento, o piloto precisa confirmar a consulta por @usuário, a entrega de métricas e chat autorizados, a distinção entre offline e falha, e margem operacional na cota gratuita. Eventos extras entram conforme a cobertura demonstrada.
