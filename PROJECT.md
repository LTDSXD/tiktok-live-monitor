# Projeto

## Experiência

A entrada tem um campo **@usuário** e o botão **Monitorar LIVE**. O status é consultado no envio. Uma LIVE pública ativa abre o painel. Para um perfil offline, mostrar **Este perfil não está ao vivo** e **Consultar novamente**. Para falhas e capacidade esgotada, usar mensagens próprias. Após o fim da LIVE, fechar a sessão, descartar seus dados e voltar à busca com o aviso **LIVE encerrada**.

O painel começa com criador, título, status da conexão, cronômetro e link **Abrir LIVE no TikTok**. No computador, o gráfico ocupa a largura da janela e o chat, as métricas da sessão e os eventos aparecem lado a lado. No celular, a navegação inferior alterna entre **Resumo**, **Chat**, **Sessão** e **Eventos**. O resumo mostra o gráfico e as últimas atividades. Cada aba de detalhes aproveita o espaço do gráfico. O chat oferece filtro, pausa de rolagem e limpeza local. Presentes, apoiadores e batalhas PK aparecem conforme a cobertura da fonte.

## Integrações avaliadas

| Opção | Decisão |
| --- | --- |
| [Euler Stream WebSocket](https://www.eulerstream.com/websockets) | Segundo candidato, pela cobertura documentada mais ampla e conexão gerenciada. Comparar cobertura real, permissão de reexibição e estabilidade na modalidade Community. |
| [Research API](https://developers.tiktok.com/docs/en/about-research-api) e [Embed Player](https://developers.tiktok.com/docs/en/embed-player) | O primeiro exige aprovação e a documentação descreve consultas de pesquisa. O segundo incorpora posts. A documentação consultada não confirma um feed de LIVE para este escopo. |

[O Euler lista](https://www.eulerstream.com/pricing) no Community US$ 0, 1.500 requisições/dia, 100 salas distintas/dia e 25 WebSockets simultâneos. São limites anunciados para o plano, sujeitos às regras por rota e à modalidade de conexão. Confirmar o consumo de cada operação e a cota efetiva da chave gratuita. O cadastro técnico do operador no Euler é distinto do acesso anônimo dos visitantes. O orçamento para serviços novos é R$ 0, usando servidor e domínio existentes. Ao atingir capacidade, manter os monitoramentos ativos quando possível, recusar novas conexões com mensagem clara e respeitar o prazo de nova tentativa do fornecedor. [Limites de API](https://www.eulerstream.com/docs/api/rate-limits)

## Ordem de entrega

1. Confirmar uma fonte autorizada para ler e reexibir os campos no Brasil e verificar a licença da versão escolhida.
2. Fazer um piloto com uma LIVE pública autorizada e um perfil offline. Registrar versão, rota, evento, campos presentes, significado do contador, custo de cota e condições de acesso. Comparar abertura, reconexão, encerramento e reação a indisponibilidade. Usar apenas eventos públicos necessários ao produto.
3. Implementar busca, resumo, gráficos e chat de leitura com a cobertura validada. Adicionar presentes, ranking, inscrições, PK, perguntas, emotes, enquetes e outros eventos somente à medida que forem observados e autorizados.
4. Disponibilizar o link oficial para assistir à transmissão no TikTok.
5. Testar duas visitas simultâneas na mesma sala, troca de streamer, sinais de fim da LIVE, retomada da página, limites, uso de memória e interface móvel. Validar publicação e HTTPS após identificar como o túnel existente é gerenciado.

Para aprovar o lançamento, o piloto precisa confirmar a consulta por @usuário, a entrega de métricas e chat autorizados, a distinção entre offline e falha, e margem operacional na cota gratuita. Eventos extras entram conforme a cobertura demonstrada.
