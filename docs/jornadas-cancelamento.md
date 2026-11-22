# Cancelamento auditável de jornadas

> Revisão de 28/10/2026: cancelamento permanece anterior a qualquer marcação nos estados iniciais permitidos; lixeira/purga são ações separadas. As instruções antigas da migração de cancelamento descrevem schema anterior, não devem ser reaplicadas cegamente sobre o ENUM de dez estados. [Banco atual](../../BD/README.md), [aprovações](jornadas-aprovacoes.md).

> Evolução posterior em 22/10/2026: a ação deste guia se chama Cancelar jornada. A [lixeira](jornadas-lixeira.md) oferece Excluir selecionadas, restaurar como CANCELADO e DELETE específico para remover fisicamente jornada e histórico após confirmação. Portanto, a preservação do histórico descrita abaixo dura enquanto não houver exclusão definitiva, conforme [DEC-003](../../Memoria_Projeto/decisoes/DEC-003-LIXEIRA-E-EXCLUSAO-DEFINITIVA.md).

> Atualização de 24/10/2026: dupla aprovação implementada. A criação aguarda autorização de realização do ADM; entrada inicia a execução; pagamento exige outra decisão após conferência RH. Consulte o [fluxo completo](jornadas-aprovacoes.md) e aplique a migração no ambiente antes de executar os exemplos.

Extensão autorizada para completar a exclusão lógica no CRUD das jornadas.
Este endpoint de cancelamento não apaga fisicamente nem altera histórico existente. A purga é uma operação distinta na lixeira.

## Contrato

`PATCH /jornadas/:id/cancelar`, Bearer Token do criador ou do RH, corpo:

```json
{ "justificativa": "Jornada criada para o prestador incorreto." }
```

A justificativa tem de 1 a 1000 caracteres após trim, sem campos adicionais.
Somente jornadas anteriores à entrada (pendente de realização, realização autorizada/rejeitada ou EM_ANDAMENTO legado), sem entrada, início/fim de intervalo ou saída, podem ser
cancelada. O resultado é CANCELADO, terminal. Usuário ativo e autoria são
revalidados dentro da transação, após o lock de escrita na jornada. RH mantém
a permissão administrativa de cancelar jornadas de outros criadores. Operacional
e Administrador só podem excluir a própria jornada; isso permite preservar a autoria
mesmo se o criador tiver mudado de perfil. Veja a [DEC-002](../../Memoria_Projeto/decisoes/DEC-002-EXCLUSAO-PELO-CRIADOR.md).

Autor e instante ficam nas colunas do histórico; o motivo é preservado em
`dados_novos.justificativa_cancelamento`, junto dos snapshots anterior e novo.
Falha da auditoria rejeita a transação. A jornada deixa de impedir outra criação
para o mesmo prestador. Relatórios e consultas aceitam e incluem CANCELADO.
Operacional e Administrador recebem 403 ao tentar excluir jornada alheia; status
incompatível, marcação existente ou repetição recebem 409. Não há restauração de
CANCELADO para execução. A interface chama a ação de Cancelar jornada e explica a preservação
dos dados. A linha continua consultável como Cancelado, inclusive em relatórios;
não há remoção da consulta normal até usar Excluir selecionadas. Registros enviados
à lixeira deixam de aparecer na consulta e nos relatórios normais. Depois da purga,
o registro e todo seu histórico deixam de existir no banco operacional.

Essa ampliação de permissão não exige nova migração: criada_por, CANCELADO e
histórico já existem. O ENUM de cancelamento precisa estar previamente aplicado.

## Migração existente

`npm.cmd run db:cancelamento` compila e inspeciona a coluna de status sem alterá-la.
Para aplicar após a inspeção, use o comando explícito abaixo:

```powershell
npm.cmd run build
node dist/migrate-cancelamento.js
node dist/migrate-cancelamento.js --apply
```

A inspeção exige o ENUM anterior exato, NOT NULL e default EM_ANDAMENTO. Adiciona
CANCELADO ao final, preservando a ordem dos valores existentes. Se já aplicado,
informa isso e não altera a tabela. O script não apaga registros nem executa
`BD/pontoxtra.sql`. DDL do MySQL tem commit implícito: não há promessa de rollback
transacional da mudança de schema. Não há migração automática ao iniciar a API.

## Validação

`npm.cmd test` cobre HTTP, permissões, validação, transições e auditoria com
persistência simulada. `npm.cmd run db:test-jornadas` é um teste opt-in no MySQL
configurado: cria fixtures dentro de uma transação real, valida criação, conflito,
eventos operacionais, correção, conferência, rejeição, autorização, pagamento,
cancelamento e liberação para nova jornada, e executa rollback no final.
Confere por ID que nenhum registro temporário permaneceu no banco. Contadores
AUTO_INCREMENT podem avançar mesmo com rollback; isso não representa registro
persistido. O teste não mede concorrência entre conexões nem substitui login Web.
