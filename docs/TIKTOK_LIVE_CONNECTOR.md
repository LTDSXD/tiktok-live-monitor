# Integração TikTok LIVE

O painel recebe eventos públicos pelo WebSocket gerenciado do Euler Stream. A chave fica no servidor.

## Estado da integração

- O servidor valida o @, verifica o estado da sala e compartilha uma conexão por transmissão entre visitantes.
- No modo Euler, cadastre perfis explícitos em `EULER_PILOT_HANDLES`. Consulte os termos antes de ampliar a cobertura. [Termos do Euler Stream](https://www.eulerstream.com/terms)
- Chat, audiência, curtidas e presentes dependem dos eventos entregues pela fonte. Seguidores e compartilhamentos sem amostras aparecem como indisponíveis. O adaptador Euler atual não entrega batalhas PK ao painel.
- Consulte o [contrato das métricas](../ARCHITECTURE.md) para comparar totais da LIVE com observações da sessão.

O botão **Abrir no TikTok** direciona à transmissão original.
