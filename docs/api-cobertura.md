# API e cobertura de interface — 28/10/2026

Controllers são a fonte das rotas; guard global exige sessão, exceto GET / e POST /auth/login. Token Bearer opaco com sessão em memória, não JWT persistido. Cinco módulos CRUD, sem necessidade de endpoint adicional para os fluxos principais atuais. A manutenção é restrita por perfil; o ADM não herda RH/Operacional.

## Inventário das rotas

Inventário de método e caminho nos controllers. Variantes de filtro pertencem à mesma rota.

| Método/caminho | Perfil/escopo | Interface |
| --- | --- | --- |
| GET / | Público, resposta básica da aplicação | Sem tela própria |
| POST /auth/login | Público, credenciais de usuário ativo | /login |
| GET /auth/me | Autenticado, próprio usuário | Auxiliar; sessão obtida do login |
| PATCH /auth/me | Autenticado, próprio nome, e-mail e senha | /minha-conta pelo cabeçalho |
| POST /auth/logout | Autenticado, própria sessão | /logout |
| POST /usuarios | ADM | /usuarios: criar |
| GET /usuarios | ADM; filtro ativo opcional | /usuarios: lista |
| GET /usuarios/:id | ADM | Endpoint disponível; edição usa dados da lista |
| PATCH /usuarios/:id | ADM, proteção da própria conta | /usuarios: editar/reativar |
| PATCH /usuarios/:id/desativar | ADM, sem autodesativação | /usuarios: confirmar |
| POST /prestadores | RH | /prestadores: criar |
| GET /prestadores | Autenticado; ativo opcional | Cadastro RH e seletores de jornadas/relatórios |
| GET /prestadores/:id | Autenticado | Auxiliar; sem página individual |
| PATCH /prestadores/:id | RH | /prestadores: editar/reativar |
| PATCH /prestadores/:id/desativar | RH | /prestadores: confirmar |
| POST /funcoes | RH | /funcoes: criar |
| GET /funcoes | Autenticado; ativo opcional | Cadastro RH e jornadas |
| GET /funcoes/:id | Autenticado | Auxiliar; sem página individual |
| PATCH /funcoes/:id | RH | /funcoes: editar/reativar |
| PATCH /funcoes/:id/desativar | RH | /funcoes: confirmar |
| POST /setores | RH | /setores: criar |
| GET /setores | Autenticado; ativo opcional | Cadastro RH e jornadas |
| GET /setores/:id | Autenticado | Auxiliar; sem página individual |
| PATCH /setores/:id | RH | /setores: editar/reativar |
| PATCH /setores/:id/desativar | RH | /setores: confirmar |
| POST /jornadas | Operacional/RH | /nova-jornada |
| GET /jornadas | Autenticado; filtros, fora da lixeira | /jornadas |
| GET /jornadas/:id | Autenticado; fora da lixeira; nome e perfil dos responsáveis pelas decisões | /jornada |
| GET /jornadas/:id/historico | Autenticado; inclui nome e perfil do autor e dos usuários referenciados nos valores anteriores e novos | /jornada |
| PATCH /jornadas/:id/autorizar-realizacao | ADM | /jornada |
| PATCH /jornadas/:id/rejeitar-realizacao | ADM, justificativa | /jornada |
| PATCH /jornadas/:id/entrada | Operacional, decisão inicial válida | /jornadas ou /jornada |
| PATCH /jornadas/:id/inicio-intervalo | Operacional | /jornada |
| PATCH /jornadas/:id/fim-intervalo | Operacional | /jornada |
| PATCH /jornadas/:id/saida | Operacional | /jornada |
| PATCH /jornadas/:id/conferir | RH | /jornada |
| PATCH /jornadas/:id/autorizar | ADM, pagamento após conferência | /jornada |
| PATCH /jornadas/:id/rejeitar | ADM, pagamento com justificativa | /jornada |
| PATCH /jornadas/:id/corrigir | RH, estados permitidos | /corrigir-jornada |
| PATCH /jornadas/:id/pagar | RH, pagamento autorizado | /jornada |
| PATCH /jornadas/:id/cancelar | Criador/RH, antes de marcações | /jornada |
| GET /jornadas/lixeira | RH todas, demais própria autoria | /lixeira |
| GET /jornadas/lixeira/:id | Mesmo escopo; histórico com nomes e perfis | /lixeira: detalhes/histórico |
| POST /jornadas/lixeira/enviar | Mesmo escopo, canceladas elegíveis | /jornadas: seleção |
| POST /jornadas/lixeira/restaurar | Mesmo escopo, lote | /lixeira |
| DELETE /jornadas/lixeira | Mesmo escopo, confirmação e lote | /lixeira |
| GET /relatorios/jornadas | ADM, filtros e paginação | /relatorios |
| GET /relatorios/totais | ADM, consolidados | /relatorios e painel ADM |
| GET /relatorios/distribuicoes | ADM, volume por setor e mês | /relatorios |
| GET /relatorios/minhas | Três perfis, jornadas do criador | /relatorios |
| GET /relatorios/pendencias-rh | RH, contagens para a fila de trabalho | /session |
| GET /notificacoes | Próprio destinatário; cada aviso inclui nome do prestador e data da jornada | /notificacoes e contador |
| PATCH /notificacoes/:id/lida | Próprio destinatário | /notificacoes |
| POST /notificacoes/dispositivo | Próprio usuário, token de instalação | Suporte push nativo |
| DELETE /notificacoes/dispositivo | Próprio usuário | Logout/suporte push |

## Contratos comuns

IDs: strings BIGINT UNSIGNED, sem perda de precisão. Valores: strings decimais. Corpo desconhecido/ID inválido é recusado pelos pipes. Datas da API são YYYY-MM-DD; eventos vêm do relógio do servidor. Erros principais: 400 entrada, 401 sessão, 403 perfil/autoria, 404 inexistente, 409 conflito/duplicidade/estado. Controllers específicos detalham respostas 200/201/204.

Quatro cadastros não oferecem DELETE físico: PATCH ativo=false/desativar é o D lógico. Jornada não oferece PATCH genérico nem escrita livre em histórico; cada ação valida estado, perfil, autoria e sequência.

## O que ainda não existe

Não há API de recuperação autônoma de senha, exportação CSV/PDF, filtro de relatório por data de pagamento, CRUD de agendamento múltiplo/edição de planejamento, estorno de quitação ou console administrativo de fila push. Não são endpoints prontos aguardando uma tela: são capacidades ausentes ou deliberadamente fora do fluxo atual. Sessões persistentes, operação multi-instância, paginação da lista principal de jornadas e verificações operacionais são possíveis evoluções a priorizar separadamente.

GET individuais de cadastros e /auth/me são os principais endpoints auxiliares sem página dedicada. Todas as operações de negócio necessárias aos cinco módulos possuem interface. Tabelas de histórico/fila/migração não exigem CRUD público.

## Guias

[Autenticação/contas](autenticacao.md), [prestadores](prestadores.md), [funções](funcoes.md), [setores](setores.md), [jornadas](jornadas.md), [aprovações](jornadas-aprovacoes.md), [lixeira](jornadas-lixeira.md), [relatórios](relatorios.md), [notificações](notificacoes.md). Cobertura funcional não equivale a homologação em produção.
