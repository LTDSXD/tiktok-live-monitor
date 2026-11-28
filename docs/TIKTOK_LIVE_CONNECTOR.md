# Integração TikTok LIVE

O modo `connector` usa o TikTok-Live-Connector 2.5.0 para resolver a sala e ler eventos públicos. A conexão depende de assinatura fornecida por serviço externo. O modo `euler` recebe eventos pelo WebSocket gerenciado do Euler Stream. A chave é uma credencial do servidor. [Documentação do conector](https://github.com/zerodytrash/TikTok-Live-Connector)

## Estado da integração

- O servidor valida o @, verifica o estado da sala e compartilha uma conexão por transmissão entre visitantes.
- No modo Euler, cadastre perfis explícitos em `EULER_PILOT_HANDLES`. Consulte os termos antes de ampliar a cobertura. [Termos do Euler Stream](https://www.eulerstream.com/terms)
- Chat, audiência, curtidas e presentes dependem dos eventos entregues pela fonte. Seguidores e compartilhamentos sem amostras aparecem como indisponíveis. O adaptador Euler atual não entrega batalhas PK ao painel.
- Consulte o [contrato das métricas](../ARCHITECTURE.md) para comparar totais da LIVE com observações da sessão.

## Vídeo

A reprodução no painel está fora do escopo atual. O botão **Abrir LIVE no TikTok** abre a transmissão original. A dependência HLS e o campo opcional em [Snapshot](../apps/protocol.ts) não ativam um player. A configuração de rede permanece descrita em [Segurança](../SECURITY.md).
