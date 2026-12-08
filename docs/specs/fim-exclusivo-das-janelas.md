# Término exclusivo das janelas UTC

Cada janela retornada por `bucketMetricSamples` informa
`endExclusive`, um instante ISO UTC não incluído no intervalo.
É o primeiro dos dois pontos: início mais duração nominal ou
meia-noite UTC seguinte. Assim uma janela nominal de 7 minutos
iniciada às 23:55 termina às 00:00, não às 00:02.

Preservar as propriedades existentes, a duração nominal em
`windowMinutes`, as agregações e a ordenação. O resumo diário e o
executável de demonstração continuam com o mesmo formato.
