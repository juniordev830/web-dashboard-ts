# Estado de saúde sem dados

Uma visualização não pode apresentar ausência de medições como serviço saudável. A interface pública deve poder distinguir uma lista vazia de uma lista saudável sem quebrar consumidores antigos.

## Critérios de aceitação

- `describeDashboardHealth([])` retorna `{status: 'NO_DATA', score: null, totalMetrics: 0}`.
- Uma lista não vazia retorna o estado global, a pontuação e a contagem com as regras existentes. Um valor zero medido continua sendo uma observação.
- As duas funções legadas mantêm o comportamento anterior, inclusive para listas vazias. As mesmas validações de entrada se aplicam; nenhum dado é alterado.
