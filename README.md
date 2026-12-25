# Dashboard Metrics Utilities (TypeScript)

**Navegação** · [Tecnologias](#tecnologias) · [Instalação e comandos](#instalação-e-comandos) · [Funções disponíveis](#funções-disponíveis) · [Código e estudo](docs/ENGENHARIA_REVERSA.md)

Biblioteca/utilitário TypeScript de linha de comando para formatar e resumir métricas e **analisar tendências temporais por métrica**. O projeto ainda não inclui uma interface web, API ou coleta de telemetria real.

## Mapa de arquitetura

<!-- mapa-arquitetura: referencia-2026-12-17 -->

Apesar do nome, esta versão é uma biblioteca e um utilitário de terminal. O modo diário lê amostras locais pela entrada padrão. Não há interface web nem coleta de telemetria.

```mermaid
flowchart TD
  subgraph APP["Componentes do projeto"]
    I("CLI stdin e resumo de métricas<br/>src/index.ts")
    A("Regras de alertas<br/>src/alerts.ts")
    W("Janelas e totais diários<br/>src/windowed.ts")
    T("Datas e séries temporais<br/>src/trends.ts")
    S("Estatísticas e interpolação<br/>src/statistics.ts")
    M("Validação Unicode e identificação<br/>src/metric-id.ts")
    I -->|"avalia alertas"| A
    I -->|"agrupa as amostras"| W
    W -->|"valida os horários"| T
    W -->|"reutiliza a interpolação"| S
    W -->|"valida os identificadores"| M
    A -->|"compara os identificadores"| M
  end
  classDef card fill:#f1f3ff,stroke:#8b80ad,color:#222440;
  class I,A,W,T,S,M card;
  style APP fill:#e4e8fb,stroke:#9b8cba,color:#232642;
```

Código e dados: [`src/index.ts`](src/index.ts) · [`src/alerts.ts`](src/alerts.ts) · [`src/windowed.ts`](src/windowed.ts) · [`src/trends.ts`](src/trends.ts) · [`src/statistics.ts`](src/statistics.ts) · [`src/metric-id.ts`](src/metric-id.ts).

## Tecnologias

- TypeScript e Node.js
- Executor de testes nativo do Node.js
- TypeScript Compiler para validação/build
- Sem dependências adicionais para análise de tendências

## Instalação e comandos

Use Node.js 24 LTS e npm (versão testada no CI).

```bash
npm ci
npm run build
npm test
npm run dev
```

O comando `dev` imprime um exemplo local de resumo de métricas. Não inicia servidor.

### Primeiro resumo diário

Depois do build, copie o bloco abaixo. Ele envia dados fictícios pela
entrada padrão, sem exigir um arquivo de amostras ou iniciar um servidor:

```bash
node dist/index.js --daily-json <<'JSON'
[
  {"metricId":"latencia","timestamp":"2026-11-01T23:59:59.999Z","value":80},
  {"metricId":"latencia","timestamp":"2026-11-02T00:00:00.000Z","value":120},
  {"metricId":"latencia","timestamp":"2026-11-02T00:10:00.000Z","value":160}
]
JSON
```

O primeiro objeto do array tem data `2026-11-01`, contagem 1 e média 80.
O segundo tem data `2026-11-02`, contagem 2 e média 140. A mudança de dia
é determinada pela meia-noite **UTC**, não pelo horário local.

Para processar seus dados, use `node dist/index.js --daily-json < amostras.json`.
A entrada é um array de objetos com `metricId`, `timestamp` (ISO 8601 UTC
canônico com milissegundos) e `value` (número finito). Limites: 8 MiB em UTF-8
e 100 mil amostras.

A saída padrão contém apenas o array JSON de resumos diários, inclusive `[]`
quando não há amostras. Entradas inválidas deixam a saída padrão vazia e
emitem um erro na saída de diagnóstico (código 2). Nada é gravado ou enviado.

Para analisar intervalos menores (por exemplo, de 15 minutos) sem importar a
biblioteca, use:

```bash
node dist/index.js --window-json 15 < amostras.json
```

O intervalo deve ser um número inteiro de 1 a 1440 minutos. A saída JSON
contém apenas janelas com amostras, com início e fim exclusivo UTC
(`start` e `endExclusive`), contagem, mínimo, máximo e média por métrica.
As janelas recomeçam à meia-noite UTC; se o intervalo não dividir o dia
inteiro, a última janela termina à meia-noite e pode ser mais curta.


## Funções disponíveis

Resumos, distribuições, alertas e séries temporais validam os identificadores
com a mesma regra: texto não vazio, até 120 caracteres (unidades UTF-16) e
sem controles C0/C1, caracteres de direção ou substitutos UTF-16 isolados que prejudiquem a exibição. As funções de
agrupamento retiram espaços das extremidades. IDs distintos continuam separados mesmo quando a ordenação por idioma os considera equivalentes; nesses casos, o texto exato do ID desempata a ordem.

### `summarizeMetricDistributions(observations)`

Gera um resumo estatístico por métrica: quantidade de observações, mínimo, máximo, média, mediana e percentil 95 (**p95**). Aceita observações sem timestamp, agrupa pelo identificador e **não altera** os dados fornecidos.

```ts
import { summarizeMetricDistributions } from './src/index';

const distributions = summarizeMetricDistributions([
  { metricId: 'latency', value: 100 },
  { metricId: 'latency', value: 200 },
  { metricId: 'latency', value: 300 }
]);
// [{ metricId: 'latency', sampleCount: 3, min: 100,
//    max: 300, mean: 200, median: 200, p95: 290 }]
```

Os percentis usam interpolação linear na posição `(n - 1) * p` e não representam limites de SLA por si mesmos. IDs vazios e valores não numéricos ou não finitos são rejeitados. Amostras de um mesmo ID podem repetir valores; os dados de entrada permanecem intactos. A média utiliza cálculo incremental para evitar estouro de somas intermediárias.



### `calculateSummary(metrics)`

Agrupa valores por unidade, conta as métricas e retorna `healthStatus` como `HEALTHY`, `WARNING` ou `CRITICAL`, a partir dos estados de entrada `optimal`, `warning` e `critical`. IDs vazios, métricas malformadas, unidades ausentes, valores não numéricos e overflow são rejeitados com `RangeError`; coleções que não sejam arrays geram `TypeError`. A validação também se aplica a `calculateHealthScore(metrics)`. A agregação usa `Map`, inclusive para chaves especiais como `__proto__` e `constructor`.

### `calculateMetricTrends(samples)`

Compara o valor mais antigo com o mais recente em cada `metricId`, independentemente da ordem dos dados recebidos. Exige **timestamps UTC ISO 8601 canônicos**, com milissegundos, para evitar interpretações ambíguas.

```ts
import { calculateMetricTrends } from './src/trends';

const trends = calculateMetricTrends([
  { metricId: 'latency', timestamp: '2026-11-02T10:01:00.000Z', value: 150 },
  { metricId: 'latency', timestamp: '2026-11-02T10:00:00.000Z', value: 100 },
]);

console.log(trends[0]);
// { metricId: 'latency', sampleCount: 2,
//   firstTimestamp: '2026-11-02T10:00:00.000Z',
//   lastTimestamp: '2026-11-02T10:01:00.000Z',
//   firstValue: 100, lastValue: 150,
//   absoluteChange: 50, percentageChange: 50, direction: 'up' }
```

**Regras e limites:**

- Mantém os dados de entrada intactos; resultados são ordenados por ID.
- Ignora métricas com uma única amostra porque não permitem comparação.
- Rejeita IDs vazios, timestamps inválidos, valores não finitos, timestamps duplicados por métrica e overflow aritmético.
- Uma primeira observação igual a zero produz `percentageChange: null` (não infinito).
- Usa o valor absoluto da primeira observação como base da porcentagem; valores negativos são aceitos.
- A direção `up` ou `down` não significa necessariamente melhora ou piora — isso depende do tipo de métrica.
- Faz comparação simples de extremos observados, **não** previsão, média móvel, detecção de anomalias ou análise sazonal.

## Testes e CI

```bash
npm run build
npm test
```

A suíte cobre sumários, unidades com nomes especiais, valores não finitos, overflow, séries fora de ordem, métricas isoladas, baseline zero, timestamps e concorrência de identificadores. O workflow em `.github/workflows/ci.yml` executa `npm ci`, auditoria de dependências, build e testes em mudanças direcionadas à `main`.

## Organização

```text
src/
  index.ts             # Modelo de métricas, resumo e demonstração CLI
  index.test.ts        # Testes do resumo
  trends.ts            # Análise temporal pura
  trends.test.ts       # Testes de tendências
  statistics.ts        # Estatísticas descritivas
  statistics.test.ts   # Testes de estatísticas
  alerts.ts            # Avaliação de regras de alerta
  alerts.test.ts       # Testes de alertas
  windowed.ts          # Agregação temporal UTC
  windowed.test.ts     # Testes de janelas
```

## Pontuação de saúde e consumo da biblioteca

`calculateHealthScore(metrics)` começa em 100 e subtrai a penalidade média por métrica: 15 pontos por estado de aviso e 50 por estado crítico. O resultado é arredondado e limitado inferiormente a zero. Uma lista vazia retorna 100 por convenção; isso não comprova disponibilidade de um serviço.

Para exibir saúde no painel, use `describeDashboardHealth(metrics)`. Quando
não há observações, retorna `{ status: 'NO_DATA', score: null, totalMetrics: 0 }`;
com dados, retorna o estado global, a pontuação e a contagem habituais. Uma
medição válida com valor zero continua contando como observação. As funções
legadas mantêm sua convenção. Veja a [especificação](docs/specs/estado-sem-dados.md).

Exemplo: três métricas, uma em aviso e duas ótimas, produzem pontuação 95 e estado global `WARNING`. O estado global prioriza qualquer crítico sobre qualquer aviso, independentemente da pontuação.

Após `npm run build`, o ponto de entrada definido no pacote é `dist/index.js`. As funções de tendências e alertas ficam nos respectivos módulos; estatísticas e janelas UTC também são exportadas por `src/index.ts`. O comando `npm test` já compila o projeto antes de executar os testes. A pontuação não substitui SLA, SLO ou monitoramento de disponibilidade.

## Evolução planejada

- Adicionar uma interface web responsiva e gráficos.
- Integrar a coleta com uma API real, com autenticação e limites de uso.
- Visualizar no futuro painel as janelas UTC e tendências já calculadas pela biblioteca.
- Medir cobertura e integrar lint ao CI.

Projeto de Engenharia de Software em evolução, mantido na conta [juniordev830](https://github.com/juniordev830).


## Alertas por limites configuráveis

O módulo `src/alerts.ts` adiciona regras de monitoramento de métricas sem fazer chamadas de rede nem alterar o estado de entrada. Uma regra pode alertar quando o valor ultrapassa um limite (`above`) ou cai abaixo dele (`below`). Os limites de aviso e crítico são inclusivos, com validação de ordem, valores finitos e IDs duplicados.

```ts
import { evaluateMetricAlerts } from './src/alerts';

const report = evaluateMetricAlerts(
  [{ id: 'latency', title: 'API latency', value: 340, unit: 'ms', status: 'warning' }],
  [{ metricId: 'latency', direction: 'above', warning: 200, critical: 500 }]
);
console.log(report.alerts[0].level); // warning
```

Se houver uma regra para uma métrica sem observação, a situação será **`missing`**, nunca `ok`. O retorno inclui contadores de regras `ok`, `warning`, `critical` e `missing`. Execute `npm run dev` para ver um exemplo.

**Limitações:** não existem notificações, persistência nem coletas em tempo real; valores e limites são fictícios e precisam ser escolhidos conforme cada aplicação. Os testes validam condições de fronteira, dados ausentes, valores inválidos e imutabilidade.

## Agregação por janelas de tempo UTC

A função `bucketMetricSamples(samples, windowMinutes)`, exportada por `src/index.ts`, agrupa amostras por métrica em janelas UTC alinhadas de **1 a 1440 minutos** (padrão de 60). Cada janela começa em um múltiplo do intervalo contado a partir de **00:00 UTC do próprio dia**. Quando o intervalo não divide 24 horas (como 7 minutos), a última janela do dia é mais curta e não mistura amostras com o dia seguinte. Cada resultado tem início (`start`) e fim exclusivo (`endExclusive`) em ISO UTC, duração nominal (`windowMinutes`), quantidade, mínimo, máximo e média. O tipo de retorno é `BoundedMetricWindow`, que estende `MetricWindow` sem modificar o tipo base. Amostras com timestamp duplicado na mesma métrica são rejeitadas. Limite de 100 mil observações por chamada.

```ts
import { bucketMetricSamples } from './src/index';
const janelas = bucketMetricSamples([
  { metricId: 'latency', timestamp: '2026-11-09T10:00:00.000Z', value: 150 },
  { metricId: 'latency', timestamp: '2026-11-09T10:20:00.000Z', value: 250 }
], 60); // uma janela com media 200
```

Para gráficos diários, `summarizeDailyMetrics(samples)` usa a mesma agregação de 1440 minutos, mas retorna `metricId`, `date` (`AAAA-MM-DD` UTC), `count`, `minimum`, `maximum` e `average`, ordenados por dia e depois por métrica. Dias sem amostras não criam linhas.

É uma agregação estatística local, não um pipeline de telemetria ao vivo.

## Validação e manutenção

Para revisar alterações neste projeto, consulte o [guia técnico de validação](docs/GUIA_DE_VALIDACAO.md), com comandos, cenários de regressão e próximos incrementos.

## Código e roteiro de estudo

Quando uma janela vazia deve representar ausência de dados em vez de zero? O [guia de engenharia reversa](docs/ENGENHARIA_REVERSA.md) reúne o mapa dos módulos e uma pergunta técnica baseada no projeto.

## Distribuição local e manutenção — v1.1.1

A versão disponibiliza a biblioteca CommonJS de métricas e CLI local.
Não é um dashboard web nem monitor de produção. Node.js 24 e npm são
necessários para compilar; em execução, apenas Node.js, sem dependências
de terceiros. A licença MIT do código acompanha o pacote; as ferramentas
TypeScript, ts-node e tipos npm são exclusivamente de desenvolvimento,
obtidas separadamente pelo lockfile. Não são incluídos binários do Node,
bibliotecas externas, dados de clientes, configurações do editor ou credenciais.

O resumo não grava dados: mantenha sua entrada original e redirecione
a saída para um arquivo **novo**, se desejar. Use apenas métricas autorizadas:
identificadores válidos são devolvidos como recebidos (após trim); a CLI
não torna automaticamente informações identificáveis anônimas. Erros de
validação não imprimem amostras nem resultados parciais. As bibliotecas
podem emitir diagnósticos com identificadores, por isso não exponha seus
erros diretamente a usuários externos.

Para preparar a distribuição de fontes:

```bash
npm ci
npm audit --audit-level=high
npm test
python3 scripts/package.py ../web-dashboard-ts-1.1.1.zip
python3 -m unittest discover -s tests -p '*_test.py'
node scripts/benchmark.cjs
```

Python 3.9+ é usado exclusivamente para empacotar e testar a distribuição.
O ZIP contém uma lista explícita de fontes, testes, documentação, licença
e lockfile. Recusa sobrescrita e links simbólicos nos caminhos de entrada
e saída. Extraia em outra pasta, execute `npm ci && npm test` e rode o
comando CLI documentado; `dist/index.js` é também a entrada da biblioteca.
O CI compara dois ZIPs e o build recompilado da extração. As configurações de
VS Code/Codax são opcionais e ficam no repositório, não no pacote.
Para rollback, extraia o ZIP da versão anterior em outro diretório e
recompile com seu lockfile. Nenhum estado é migrado ou apagado.

Benchmark local (Linux, Node 24.24.0, 1.000 amostras sintéticas, cinco
execuções CLI completas): mediana observada de 83,33 ms, incluindo
inicialização do processo, parse e serialização. Não é garantia de SLA.
