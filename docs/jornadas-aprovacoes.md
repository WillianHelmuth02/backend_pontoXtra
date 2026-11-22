# Duas aprovações do Administrador

> Revisão de 28/10/2026: dupla aprovação preservada; cadastros RH, gestão de contas ADM e relatórios já têm frontend. [Estado atual](../../Memoria_Projeto/02_ESTADO_ATUAL.md), [fluxo consolidado](../../Documentos/VISAO_GERAL_ATUAL.md). Evidências de MySQL abaixo mantêm suas datas originais.

Implementação de 24/10/2026 da DEC-001. Uma autorização permite realizar o serviço; outra autoriza registrar seu pagamento. Aprovar a realização nunca libera pagamento antecipado.

## Fluxo e ações

| Etapa | Status persistido | Próxima ação |
| --- | --- | --- |
| Criação por Operacional/RH | AGUARDANDO_AUTORIZACAO_REALIZACAO | ADM decide realização |
| Realização autorizada | AUTORIZADA_PARA_REALIZACAO | Operacional registra entrada |
| Realização rejeitada | REALIZACAO_REJEITADA | Criador/RH cancela e cria novo planejamento |
| Entrada registrada | EM_ANDAMENTO | Operacional registra intervalo/saída |
| Saída e cálculo | AGUARDANDO_CONFERENCIA | RH confere ou corrige |
| Conferida | AGUARDANDO_AUTORIZACAO | ADM decide pagamento |
| Pagamento autorizado | AUTORIZADO | RH registra quitação |
| Pagamento rejeitado | REJEITADO | RH corrige e confere novamente |
| Quitada | PAGO | Consulta |

Os três nomes internos antigos de pagamento permanecem por compatibilidade. Interface, histórico e avisos deixam explícita sua finalidade. Filtros e totais incluem os dez estados; não reutilizar um único rótulo genérico para as duas decisões.

### Rotas

- PATCH /jornadas/:id/autorizar-realizacao — ADM ativo, sem corpo ou objeto vazio.
- PATCH /jornadas/:id/rejeitar-realizacao — ADM ativo, justificativa de 1 a 1000 caracteres.
- PATCH /jornadas/:id/autorizar e /rejeitar — continuam sendo decisões de pagamento, após conferência RH.
- Entrada continua restrita ao Operacional; conferência/correção/quitação ao RH. Ter criado a jornada não concede permissão de aprovação.

Autor e horário vêm do servidor/sessão. O cliente não informa estados, autorizações ou marcações livremente. As duas decisões iniciais exigem pendência, ausência de marcações e de decisão anterior. Repetições/conflitos são recusados; locks de jornada serializam decisões e eventos. Não há reenvio automático de gravações após erro de rede.

## Persistência e políticas adotadas

Realização: realizacao_decidida_por, realizacao_decidida_em, justificativa_rejeicao_realizacao. Pagamento mantém decidida_por, decidida_em, justificativa_rejeicao. Histórico captura os dois conjuntos. Correção RH recalcula e invalida conferência/decisão de pagamento anteriores, preservando a primeira decisão. Entrada corrigida não pode anteceder a autorização de realização, exceto em legado já identificado.

Não existe editor de planejamento antes da entrada nesta entrega. Para mudar prestador, função, setor, data ou planejamento aprovado, cancelar antes das marcações e criar outra jornada, que exige nova autorização. Realização rejeitada não aceita entrada nem reaproveitamento da decisão; criador/RH pode cancelar e recriar. A regra de autoria e a lixeira permanecem conforme DEC-003.

Uma jornada pendente de realização, autorizada para realização ou em execução reserva o prestador. Lock na linha do prestador evita criações concorrentes. Rejeição inicial ou cancelamento libera a reserva. Não foi introduzido agendamento de múltiplas jornadas futuras por prestador.

## Legado e implantação

1. Parar a API antiga e impedir escritas enquanto preparar a migração; manter backup do ambiente conforme sua operação. Não misturar versões que criam estados diferentes.
2. npm run db:aprovacoes inspeciona. npm run db:aprovacoes -- --apply prepara colunas/ENUM e mapeia o legado. Requer schema de lixeira já aplicado. Em novo ambiente, preparar também npm run db:notificacoes -- --apply antes de usar o serviço, pois avisos participam das transações.
3. Estados antigos mantêm a posição no ENUM; novos estados são acrescentados. Sem recriar banco ou apagar jornadas/histórico.
4. EM_ANDAMENTO sem qualquer marcação nem decisão inicial passa a aguardar autorização. Jornadas iniciadas/encerradas sem aprovação inicial preservam estado e recebem legado_sem_aprovacao_previa=true. Não são preenchidos autor ou instante fictícios.
5. Legado pode continuar eventos/pagamento apenas se já tiver entrada. O flag não libera início novo. Linhas inconsistentes continuam sujeitas à validação de sequência e totais.
6. Marcador controle_migracoes_aprovacao/20261024_dupla_aprovacao impede repetir o mapeamento. DDL MySQL tem commit implícito; a parte de mapeamento/controle é transacional. Não há promessa de rollback automático do schema; manter a versão nova ou preparar correção explícita, sem truncar colunas/registros.
7. Reiniciar a API e o frontend atualizados. Banco local já possuía o ENUM e as quatro colunas da tentativa anterior; nesta entrega foram preparados o controle e o mapeamento idempotente. A contagem de jornadas foi preservada (3 antes/depois).

BD/pontoxtra.sql já contém o schema ampliado, mas recria o banco: não executá-lo como migração de uma base existente.

## Avisos

Criação pendente avisa ADMs ativos. Decisão inicial avisa criador e RH ativos. Saída avisa RH; conferência avisa ADM; decisão de pagamento avisa criador e RH. Autor da ação não recebe aviso próprio; destinatários são deduplicados. Aviso e fila são gravados na transação do evento, envio externo ocorre depois. Ver [notificações](notificacoes.md). Push real ainda depende de worker habilitado e homologação no APK; criação de aviso interno não comprova recebimento no celular.

## Validação e roteiro manual

Testes HTTP cobrem decisão inicial, perfis, motivos, repetição, bloqueio de entrada/pagamento, legado e preservação da primeira decisão. Testes de migração cobrem inspeção, mapeamento, reexecução e recusa de schema parcial. Script db:test-jornadas valida duas aprovações e avisos em MySQL real com fixtures e rollback; não substitui homologação visual ou concorrência entre conexões.

Roteiro: Operacional cria → tentar entrada deve falhar → ADM autoriza realização → Operacional executa/encerra → RH confere → ADM rejeita pagamento → RH corrige/confere → ADM autoriza pagamento → RH quita. Conferir que a primeira decisão permanece. Em outra jornada, rejeitar realização, verificar bloqueio de entrada, cancelar como criador/RH e criar outra pendente. Validar avisos em cada troca de perfil, além de seleção/lixeira/purga de canceladas.
