# Jornadas: conferência, decisão, correção e pagamento

> Revisão de 28/10/2026: fluxo implementado nas telas e consultável em /relatorios, distinguindo autorização da realização e do pagamento. [Roteiro integrado](../../Documentos/ROTEIRO_HOMOLOGACAO.md). Não há transferência bancária, edição livre de estado ou correção de PAGO.

> Atualização de 24/10/2026: dupla aprovação implementada. A criação aguarda autorização de realização do ADM; entrada inicia a execução; pagamento exige outra decisão após conferência RH. Consulte o [fluxo completo](jornadas-aprovacoes.md) e aplique a migração no ambiente antes de executar os exemplos.

Completa RF10–RF14 e RN13–RN19 sobre as tabelas existentes, sem alterar o schema.
O pagamento é somente um registro de quitação; não executa transferência bancária.

Extensão: a [exclusão lógica auditável](jornadas-cancelamento.md) permite ao criador
ou ao RH cancelar jornadas nos estados anteriores à entrada permitidos, sem qualquer marcação. CANCELADO não aceita
conferência, decisão, correção, pagamento nem eventos operacionais.

## Rotas e permissões

Todas exigem token Bearer. Sucesso retorna 200 com a jornada atualizada.

| Método | Caminho                 | Perfil        | Corpo              |
| ------ | ----------------------- | ------------- | ------------------ |
| PATCH  | /jornadas/:id/conferir  | RH            | Ausente ou {}      |
| PATCH  | /jornadas/:id/autorizar | ADMINISTRADOR | Ausente ou {}      |
| PATCH  | /jornadas/:id/rejeitar  | ADMINISTRADOR | justificativa      |
| PATCH  | /jornadas/:id/corrigir  | RH            | Campos de correção |
| PATCH  | /jornadas/:id/pagar     | RH            | data_pagamento     |

Operacional não pode executar essas operações. O servidor obtém o autor pelo
token e revalida seu perfil e situação dentro da transação. Administrador não
herda permissões do RH. A consulta da jornada e do histórico permanece disponível
para os três perfis autenticados.

## Transições

1. RH confere uma jornada AGUARDANDO_CONFERENCIA, encerrada e com cálculo válido.
   Ela passa para AGUARDANDO_AUTORIZACAO e registra `conferida_por` e `conferida_em`.
2. Administrador decide sobre AGUARDANDO_AUTORIZACAO. Autorizar muda para AUTORIZADO;
   rejeitar muda para REJEITADO. Ambas registram `decidida_por` e `decidida_em`.
3. RH pode corrigir AGUARDANDO_CONFERENCIA ou REJEITADO. O cálculo é refeito e o
   status retorna para AGUARDANDO_CONFERENCIA, exigindo nova conferência e decisão.
4. RH registra pagamento apenas em AUTORIZADO. Passa para PAGO e preenche
   `paga_por` e `data_pagamento`. Depois de pago, nenhuma dessas alterações é permitida.

Não há alteração livre de status. Ações fora de sequência e repetições de
conferência, decisão ou pagamento retornam 409, sem sobrescrever a ação anterior.
Uma correção que não muda dados, totais ou status também recebe 409.

Conferência, decisão e pagamento validam o cálculo usando as marcações e o valor
histórico. Se houver divergência, retornam 409; não corrigem totais silenciosamente.
A conferência exige entrada, saída e eventual intervalo coerentes. Decisão exige
metadados de conferência; pagamento exige metadados de autorização.

## Rejeição

```json
{ "justificativa": "O horário de saída precisa ser corrigido." }
```

A justificativa é obrigatória, de 1 a 1000 caracteres após remover espaços externos.
É persistida em `justificativa_rejeicao` e no histórico. Campos extras são rejeitados.

## Correção com recálculo

Envie pelo menos um dos campos:

- `entrada_em` e `saida_em`: horários obrigatoriamente não nulos quando enviados.
- `inicio_intervalo_em` e `fim_intervalo_em`: horários ou null. Para remover um
  intervalo completo, envie ambos como null; deixar um intervalo incompleto falha.
- `valor_hora`: valor positivo até 99999999.99, com até duas casas decimais.
  Aceita string decimal com ponto ou número JSON, como no cadastro de funções.
- `data_jornada`: data de referência válida YYYY-MM-DD.

Campos omitidos são preservados. Horários manuais devem ser ISO **UTC explícito**,
com segundos e sufixo Z, por exemplo `2026-09-28T11:00:00Z`. Também aceita `.000Z`;
frações diferentes de zero são rejeitadas para respeitar DATETIME sem frações.
Converta o horário local para UTC antes de enviar. O driver mantém a configuração
de fuso da conexão já existente ao persistir e ler.

```json
{
  "saida_em": "2026-09-28T21:00:00Z",
  "valor_hora": "30.00"
}
```

A correção usa a mesma regra de cálculo: desconta o intervalo, conta minutos
completos e calcula dinheiro em centavos com arredondamento ao centavo mais próximo.
Não altera o cadastro original da função, nem troca prestador, função ou setor.
Não aceita minutos, total, responsáveis ou status informados pelo cliente.

Conferência, decisão, justificativa de rejeição e pagamento da versão anterior
são limpos da linha atual. Seus valores anteriores ficam no histórico CORRECAO,
junto com os novos horários, valor por hora, totais e status. Isso evita exibir
uma autorização antiga como se aprovasse os dados corrigidos.

## Pagamento

```json
{ "data_pagamento": "2026-09-29" }
```

A data é obrigatória e deve ser uma data real YYYY-MM-DD na faixa do MySQL.
Nesta etapa não há restrição adicional de data passada/futura; a API registra
a data declarada pelo RH, sem agendar ou executar transferências.
O valor pago é representado pelo valor calculado já autorizado; não se aceita
outro valor, pagamento parcial ou novo pagamento de uma jornada PAGO.

## Transação e histórico

Cada ação revalida o autor e usa `pessimistic_write` na jornada antes de analisar
o status. O horário de conferência/decisão vem de CURRENT_TIMESTAMP do banco.
Alteração e histórico usam o mesmo manager transacional; falhas propagam para
rollback pelo TypeORM. O histórico guarda usuário, data, ação e estado anterior/novo,
incluindo marcações, cálculo, conferência, decisão, rejeição e pagamento.

Para consultar: `GET /jornadas/:id/historico`. Não existe edição/exclusão de histórico.
Requisições concorrentes passam pela mesma verificação após adquirir o lock;
uma ação conflitante com a primeira gravação recebe 409.

## Erros e testes

| Código | Situação                                                                  |
| ------ | ------------------------------------------------------------------------- |
| 400    | ID, corpo, justificativa, data ou formato de horário inválido             |
| 401    | Token ausente/inválido/expirado                                           |
| 403    | Perfil indevido ou usuário não autorizado dentro da transação             |
| 404    | Jornada inexistente                                                       |
| 409    | Status incompatível, cálculo incoerente, repetição ou correção sem efeito |

Execute `npm.cmd test -- src/jornadas/jornadas.fluxo.spec.ts`. A suíte cobre o
fluxo completo, rejeição e retorno ao RH, recálculo, permissões, estados proibidos,
repetições, validação e falha do histórico. HTTP, guard e service são reais;
persistência e relógio SQL são simulados. Concorrência e rollback ainda exigem
teste de integração com MySQL real.

Exemplo manual, com jornada encerrada e tokens de RH/Administrador em variáveis
distintas (obtidos pelo [guia de autenticação](autenticacao.md)):

```powershell
Invoke-RestMethod -Method Patch -Uri "http://localhost:3000/jornadas/$($jornada.id)/conferir" -Headers $headersRh
Invoke-RestMethod -Method Patch -Uri "http://localhost:3000/jornadas/$($jornada.id)/autorizar" -Headers $headersAdmin
Invoke-RestMethod -Method Patch -Uri "http://localhost:3000/jornadas/$($jornada.id)/pagar" -Headers $headersRh -ContentType 'application/json' -Body '{"data_pagamento":"2026-09-29"}'
```

Essas chamadas persistem alterações; use jornadas de teste. Código:
`jornadas.fluxo.validation.ts` valida corpos, `jornadas.fluxo.ts` decide as
transições e snapshots, e `JornadasService.executarFluxo` coordena a transação.
