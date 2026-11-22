# Jornadas: lixeira e exclusão definitiva

> Revisão de 28/10/2026: /lixeira implementada; relatórios e consultas normais excluem registros enviados. Restaurar retorna CANCELADO. [Roteiro atual](../../Documentos/ROTEIRO_HOMOLOGACAO.md); purga é restrita às canceladas sem marcações.

Regra de 22/10/2026: somente jornadas CANCELADO e sem qualquer marcação podem sair da consulta normal para a lixeira. Após confirmação separada, a exclusão definitiva remove fisicamente a jornada e todos os registros de historico_jornada associados, sem snapshot residual no banco operacional.

## Ações e permissões

1. **Cancelar jornada:** ação existente, antes de marcações. Mantém a linha CANCELADO na consulta normal. Criador ou RH; motivo obrigatório.
2. **Excluir selecionadas:** envia canceladas à lixeira. Desaparecem da consulta normal, detalhes normais e relatórios/totais operacionais.
3. **Consultar lixeira:** criador consulta suas jornadas; RH consulta todas. ADM não recebe acesso administrativo à lixeira de outros usuários.
4. **Restaurar selecionadas:** retira o marcador de lixeira; devolve à consulta como CANCELADO. Não reabre a execução.
5. **Excluir definitivamente:** somente canceladas sem marcações já na lixeira. Apaga filhos e jornada na mesma transação. Não permite recuperação pelo app.

O criador ou RH pode executar envio, restauração e purga. Usuário ativo é revalidado dentro da transação. A autoria vem da sessão e de criada_por, nunca do corpo. Jornadas iniciadas, encerradas ou pagas não são excluídas por este fluxo, inclusive se houver dados inconsistentes com status CANCELADO e marcações preenchidas.

## Endpoints

| Método | Rota | Corpo / resposta |
| --- | --- | --- |
| GET | /jornadas/lixeira | Lista de jornadas no escopo autorizado |
| GET | /jornadas/lixeira/:id | Objeto com jornada e historico, dentro do escopo autorizado |
| POST | /jornadas/lixeira/enviar | `{ "ids": ["1", "2"] }`; resposta 201 com quantidade/acao |
| POST | /jornadas/lixeira/restaurar | Mesmo formato; resposta 201 |
| DELETE | /jornadas/lixeira | Mesmo formato; resposta 200 com quantidade/acao |

Todos exigem token Bearer. Lotes: 1 a 50 IDs string BIGINT UNSIGNED positivos, sem repetição; somente ids é aceito. Falha em qualquer registro rejeita o lote inteiro. Locks são adquiridos por ID crescente para reduzir conflito de ordem entre lotes. Escritas não são repetidas automaticamente pelo frontend.

401: sem sessão; 403: autoria/perfil inválido; 404: ID inexistente ou detalhe fora do escopo de consulta; 409: estado, horários ou situação na lixeira incompatíveis; 400: corpo inválido. Repetições não criam auditoria adicional.

Envio e restauração gravam auditoria com autor, horário do banco e estados anteriores/novos. A purga não grava um novo snapshot do registro apagado: isso violaria a regra de remoção completa escolhida pelo responsável. Não remove usuários, prestadores, funções ou setores compartilhados.

## Schema e migração

Campos opcionais em jornadas: excluida_em DATETIME e excluida_por BIGINT UNSIGNED com FK para usuarios. Índice idx_jornadas_lixeira(excluida_em,id). Valores antigos ficam NULL e continuam visíveis.

```powershell
npm.cmd run build
node dist/migrate-lixeira.js
node dist/migrate-lixeira.js --apply
```

Sem --apply, somente inspeciona. Exige o estado CANCELADO já disponível. Recusa colunas parciais/divergentes e valida a FK quando já aplicado. Um ALTER adiciona os dois campos, FK e índice; DDL MySQL tem commit implícito. Não reexecute BD/pontoxtra.sql na base existente: ele recria o banco.

A migração foi aplicada ao banco local configurado nesta entrega e reexecutada em inspeção para confirmar idempotência. Não houve exclusão de jornadas preexistentes. Bases externas precisam da mesma migração antes de usar o código novo.

## Interface e roteiro de demonstração

1. Criar uma jornada de teste e mostrar seus dados na consulta.
2. Fazer uma atualização permitida e consultar o histórico conforme o fluxo implementado.
3. Para demonstrar exclusão, usar outra jornada sem entrada; cancelá-la nos detalhes com motivo.
4. Na lista, abrir Selecionar para excluir, marcar a cancelada e confirmar Excluir selecionadas. Jornadas não elegíveis ficam indisponíveis para seleção nesse modo.
5. Abrir Lixeira, consultar a jornada e seu histórico; restaurar e verificar retorno como Cancelado.
6. Enviar novamente à lixeira e confirmar Excluir definitivamente. Mostrar que não existem mais linhas em jornadas ou historico_jornada para aquele ID.

O modo de exclusão múltipla é separado da seleção única usada para Entrada; não registra eventos em lote. API revalida todos os registros mesmo que a interface tenha dados antigos.

## Verificação

`npm.cmd test` cobre HTTP, rotas estáticas, guard real, escopo de leitura, autoria, marcações, estados, lotes, repetição e sequência da purga com persistência simulada. Na pasta front, `node scripts/test-jornadas.cjs` valida regras e contratos do cliente.

`npm.cmd run db:test-lixeira` cria apenas fixtures dentro de transação real no MySQL e verifica envio, retirada dos relatórios, consulta, permissões, restauração, purga de filhos/pai e rollback real após falha na segunda exclusão. Usa savepoints e rollback final; confirma por ID que nada temporário permaneceu. AUTO_INCREMENT pode avançar. Não é um teste de concorrência entre conexões ou de interface em Android.

Veja [DEC-003](../../Memoria_Projeto/decisoes/DEC-003-LIXEIRA-E-EXCLUSAO-DEFINITIVA.md). A dupla aprovação foi implementada posteriormente conforme [DEC-004](../../Memoria_Projeto/decisoes/DEC-004-IMPLEMENTACAO-DUPLA-APROVACAO.md); o cancelamento foi adaptado aos estados de realização, mantendo bloqueio após qualquer marcação.
