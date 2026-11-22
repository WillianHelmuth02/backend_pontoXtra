# Jornadas: eventos e cálculo

> Revisão de 28/10/2026: eventos operacionais continuam restritos ao Operacional após primeira aprovação válida. O relatório mostra horas/valores persistidos, sem recalcular. [Especificação atual](../../Documentos/ESPECIFICACAO_ATUAL.md) e [roteiro](../../Documentos/ROTEIRO_HOMOLOGACAO.md).

> Atualização de 24/10/2026: dupla aprovação implementada. A criação aguarda autorização de realização do ADM; entrada inicia a execução; pagamento exige outra decisão após conferência RH. Consulte o [fluxo completo](jornadas-aprovacoes.md) e aplique a migração no ambiente antes de executar os exemplos.

Implementa RF06/RF07 e RN07–RN12, com histórico auditável na mesma transação.
Usa o SQL existente, sem alterar tabelas. Veja também [criação e consulta](jornadas.md).

## Rotas

Todas exigem token Bearer do perfil **OPERACIONAL**. RH e Administrador recebem 403. O usuário não precisa ser o criador da jornada. As respostas de sucesso
retornam 200 com os dados atualizados da jornada.

| Método | Caminho                        | Evento registrado             |
| ------ | ------------------------------ | ----------------------------- |
| PATCH  | /jornadas/:id/entrada          | ENTRADA                       |
| PATCH  | /jornadas/:id/inicio-intervalo | INICIO_INTERVALO              |
| PATCH  | /jornadas/:id/fim-intervalo    | FIM_INTERVALO                 |
| PATCH  | /jornadas/:id/saida            | SAIDA, cálculo e encerramento |

Envie sem corpo ou com `{}`. Campos como horário, autor, status ou valores são
rejeitados com 400. O relógio é `CURRENT_TIMESTAMP` do MySQL, capturado após o
bloqueio da jornada, na precisão de segundos das colunas DATETIME existentes.
A conversão de fuso usa a configuração atual da conexão. Não se aceita horário
informado pelo cliente e não se usa a data de referência como horário de entrada.

## Sequência

O fluxo é entrada → início do intervalo → fim do intervalo → saída.
Também é permitido entrada → saída, sem intervalo.

- Entrada exige AUTORIZADA_PARA_REALIZACAO com autor/instante de decisão válidos e sem marcações; muda o status para EM_ANDAMENTO. Os demais eventos exigem EM_ANDAMENTO e sem saída, com autorização inicial ou identificação explícita de legado já iniciado.
- Cada evento é registrado uma única vez. Há apenas um intervalo, conforme o SQL.
- Intervalo e saída exigem entrada. Fim de intervalo exige início.
- Não se pode sair com intervalo aberto nem iniciar outro intervalo após finalizá-lo.
- Início deve ser posterior à entrada; fim deve ser posterior ao início; saída
  deve ser posterior à entrada e ao fim do intervalo, quando houver.
- Eventos que exigem ordem temporal estrita não podem ocorrer no mesmo segundo.
- O cálculo aceita jornadas e intervalos atravessando meia-noite.
- Inativar prestador, função ou setor após criar a jornada não impede concluí-la.
  O autor do evento deve continuar ativo e com perfil Operacional.
- Operacional não edita horários. O RH pode corrigir jornadas pelos endpoints
  descritos no [fluxo de conferência e pagamento](jornadas-fluxo.md).

Na saída, o servidor preenche `saida_em`, `minutos_trabalhados`, `valor_calculado`
e muda o status para **AGUARDANDO_CONFERENCIA**. Novos eventos nessa jornada
recebem 409. O prestador fica disponível para criar uma nova jornada.
Conferência, decisão e pagamento estão descritos no [guia do fluxo](jornadas-fluxo.md).

## Cálculo

Tempo líquido = (saída − entrada) − duração do intervalo concluído.
Sem intervalo, o desconto é zero. Valores negativos e marcações incoerentes
são rejeitados antes da gravação.

**Regra acordada:** primeiro descontar o intervalo, depois contar apenas os
minutos completos do saldo. Não se arredondam os horários nem os períodos
separadamente. Exemplo: 60 minutos e 10 segundos menos 20 segundos de intervalo
resultam em 59 minutos completos. Saldo positivo menor que um minuto produz
zero minutos e valor `"0.00"`.

Valor devido = (minutos trabalhados / 60) × valor por hora histórico da jornada.
O cálculo usa centavos inteiros com BigInt para evitar erros de ponto flutuante.
O resultado é arredondado ao centavo mais próximo, com metade para cima, e
retornado como string com duas casas. Exemplos:

| Tempo       | Valor por hora | Valor calculado |
| ----------- | -------------- | --------------- |
| 480 minutos | 25.50          | 204.00          |
| 420 minutos | 25.50          | 178.50          |
| 1 minuto    | 25.50          | 0.43            |
| 1 minuto    | 0.30           | 0.01            |

O valor atual da função não é consultado: usa-se o valor preservado na jornada.
Resultados além dos limites INT UNSIGNED ou DECIMAL(12,2) retornam 409 sem
encerrar a jornada.

## Transação, repetição e histórico

O service revalida o autor dentro da transação e bloqueia a jornada com
`pessimistic_write`. Depois captura o relógio, valida a sequência, grava a alteração
e o histórico. Tudo usa o manager transacional. Falhas na atualização ou no
histórico fazem a transação rejeitar, para rollback pelo TypeORM.

O histórico guarda usuário, data e ação, além dos valores anteriores e novos de
entrada, intervalo, saída, status, minutos, valor por hora e valor calculado.
Pode ser consultado em `GET /jornadas/:id/historico`.

Uma repetição depois da primeira gravação recebe 409, sem sobrescrever o horário
nem adicionar outro histórico. Em caso de falha de comunicação, consulte a jornada
para verificar se o evento foi registrado antes de tentar novamente.
Não há chave de idempotência nem repetição automática da resposta 200.

## Erros e testes

- 400: ID inválido ou corpo com campos não permitidos.
- 401: token ausente/inválido/expirado.
- 403: perfil indevido ou autor não autorizado na transação.
- 404: jornada inexistente.
- 409: evento repetido, sequência/horário inválido, jornada encerrada ou cálculo inválido.

Execute `npm.cmd test -- src/jornadas`. As suítes de eventos usam HTTP, guard,
pipes e service reais com banco, sessão e relógio SQL simulados. Os testes de
cálculo exercitam meia-noite, intervalo, segundos, arredondamento e limites.
Os mocks verificam uso dos locks e propagação de falhas, mas não comprovam
concorrência ou rollback no MySQL real.

Para testar manualmente, use dados de teste, token de Operacional em `$headers`
e a jornada criada em `$jornada`. Execute nos horários correspondentes:

```powershell
Invoke-RestMethod -Method Patch -Uri "http://localhost:3000/jornadas/$($jornada.id)/entrada" -Headers $headers
# No início do intervalo:
Invoke-RestMethod -Method Patch -Uri "http://localhost:3000/jornadas/$($jornada.id)/inicio-intervalo" -Headers $headers
# No retorno:
Invoke-RestMethod -Method Patch -Uri "http://localhost:3000/jornadas/$($jornada.id)/fim-intervalo" -Headers $headers
# Ao encerrar:
Invoke-RestMethod -Method Patch -Uri "http://localhost:3000/jornadas/$($jornada.id)/saida" -Headers $headers
```

Pode omitir ambas as chamadas de intervalo. Não execute eventos consecutivos
no mesmo segundo. Confira resultados e histórico, repita um evento (409) e tente
com RH ou Administrador (403). Para validar concorrência no MySQL, duas entradas
simultâneas devem gerar uma resposta 200 e uma 409, com um único histórico ENTRADA.
