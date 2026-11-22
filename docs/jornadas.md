# Jornadas: criação, consulta, eventos e cálculo

> Revisão de 28/10/2026: módulo integrado às telas de jornada, aos quatro cadastros e ao novo /relatorios. Os dez estados e as decisões independentes continuam vigentes. Fluxo consolidado em [visão geral](../../Documentos/VISAO_GERAL_ATUAL.md) e [especificação atual](../../Documentos/ESPECIFICACAO_ATUAL.md). Homologação manual/Android pendente.

> Consulta normal e detalhes excluem registros enviados à [lixeira](jornadas-lixeira.md). Somente canceladas sem marcações podem ser enviadas/restauradas/purgadas; exclusão definitiva remove também o histórico vinculado.

> Atualização de 24/10/2026: dupla aprovação implementada. A criação aguarda autorização de realização do ADM; entrada inicia a execução; pagamento exige outra decisão após conferência RH. Consulte o [fluxo completo](jornadas-aprovacoes.md) e aplique a migração no ambiente antes de executar os exemplos.

Implementa criação, consultas, eventos operacionais e cálculo (RF05 a RF07).
Inclui também [conferência, decisão, correção e pagamento](jornadas-fluxo.md).
O resumo paginado e as somas por status estão em [relatórios e totais](relatorios.md).
Usa as tabelas existentes
`jornadas` e `historico_jornada`, sem sincronizar schema automaticamente.
O cancelamento auditável acrescenta `CANCELADO` ao ENUM por migração explícita;
veja [cancelamento](jornadas-cancelamento.md). O SQL de instalação também foi
atualizado, mas não deve ser reexecutado no banco existente, pois recria tabelas.

## Rotas e permissões

Todas as rotas exigem token Bearer. Veja [autenticação](autenticacao.md).

| Método | Caminho                 | Permissão e resultado                           |
| ------ | ----------------------- | ----------------------------------------------- |
| POST   | /jornadas               | Operacional ou RH; cria e retorna 201           |
| GET    | /jornadas               | Todos os perfis; lista com filtros, retorna 200 |
| GET    | /jornadas/:id           | Todos os perfis; retorna os dados da jornada    |
| GET    | /jornadas/:id/historico | Todos os perfis; retorna histórico cronológico  |

Administrador pode consultar, mas não criar. Consultas não se restringem ao autor.
Não há PATCH/DELETE genérico, nem rotas de gravação do histórico pelo cliente.
Somente Operacional registra entrada, início/fim de intervalo e saída pelas
[rotas de eventos](jornadas-eventos.md). RH pode criar e consultar, mas não registrar eventos.

## Cadastro

```json
{
  "prestador_id": "1",
  "funcao_id": "2",
  "setor_id": "3",
  "data_jornada": "2026-09-28"
}
```

Todos os quatro campos são obrigatórios. IDs são strings decimais positivas,
sem zeros à esquerda, até o limite de BIGINT UNSIGNED. A data deve ser válida
no calendário e estar no formato YYYY-MM-DD, entre 1000 e 9999. Não se restringem
datas passadas ou futuras nesta etapa; a data é uma referência, não uma entrada.

O backend exige prestador, função e setor existentes e ativos. Copia `valor_hora`
da função, conforme o SQL atual, e guarda essa referência histórica como decimal
em string. O cliente não pode informar um valor diferente na criação. Alterações
futuras na função não modificam jornadas já criadas.

`criada_por` vem do usuário autenticado; a data de criação vem do MySQL. A jornada
começa em `AGUARDANDO_AUTORIZACAO_REALIZACAO`, mas entrada, intervalo, saída, resultados e decisões
ficam nulos. Criar a jornada não registra entrada automaticamente.

O cliente não pode informar status, autor, valor por hora, marcações ou totais.
Campos extras, nulos ou ausentes são rejeitados. As respostas usam os campos da
tabela, com IDs e valores decimais como strings; datas DATE não têm fuso, e
DATETIME segue a conversão da conexão já existente.

## Jornada em andamento e transação

A reserva impede mais de uma jornada pendente de realização, autorizada para realização ou EM_ANDAMENTO para o mesmo prestador, mesmo em datas distintas. Rejeição de realização, cancelamento ou encerramento libera nova criação.

O service abre uma transação e bloqueia a linha do prestador para escrita antes
de procurar uma jornada em andamento. Isso serializa criações concorrentes pela
API para o mesmo prestador, inclusive quando nenhuma jornada existia antes.
A consulta da jornada aberta também usa lock para ler a versão atual do MySQL.
Função, setor e autor são lidos com locks compartilhados para manter as validações
válidas até o commit. Todas as operações usam o manager da transação.

O registro de histórico `CRIACAO` guarda autor e os dados iniciais na mesma
transação. Se a gravação do histórico falhar, a criação é desfeita pelo TypeORM.
O bloqueio é uma garantia do fluxo da API: inserções diretas no banco que não
sigam esse protocolo não ficam protegidas por uma restrição UNIQUE de jornada
aberta, pois essa restrição não existe no SQL atual.

## Consultas

`GET /jornadas` retorna um array, ordenado por `data_jornada DESC, id DESC`, ou
`[]` quando não há resultados. Segue o formato dos cadastros atuais, sem paginação.
Filtros opcionais podem ser combinados:

- `prestador_id`: ID do prestador.
- `status`: AGUARDANDO_AUTORIZACAO_REALIZACAO, AUTORIZADA_PARA_REALIZACAO,
  REALIZACAO_REJEITADA, EM_ANDAMENTO, AGUARDANDO_CONFERENCIA,
  AGUARDANDO_AUTORIZACAO, AUTORIZADO, REJEITADO, PAGO ou CANCELADO.
  AGUARDANDO_AUTORIZACAO, AUTORIZADO e REJEITADO se referem ao pagamento.
- `data_inicio` e `data_fim`: limites inclusivos da data de referência, não da
  data de criação. Aceita apenas um limite; quando ambos existem, início ≤ fim.

Exemplo: `/jornadas?prestador_id=1&status=EM_ANDAMENTO&data_inicio=2026-09-01&data_fim=2026-09-30`.
Filtros desconhecidos, repetidos ou inválidos retornam 400.

`GET /jornadas/:id` lê os dados persistidos, inclusive quando os cadastros
vinculados foram inativados posteriormente. Não recalcula valores nem busca
o preço atual da função. Retorna IDs dos vínculos, sem expandir os cadastros.

O histórico é ordenado por data e ID crescentes. Jornada inexistente retorna 404;
jornada existente sem histórico retorna `[]`. Criação e cada evento operacional
geram histórico. Eventos guardam valores anteriores e novos das marcações e do cálculo.

## Respostas de erro

| Código | Situação                                                              |
| ------ | --------------------------------------------------------------------- |
| 400    | Corpo, data, ID ou filtro inválido                                    |
| 401    | Token ausente, inválido ou expirado                                   |
| 403    | Perfil sem permissão de criação ou autor não autorizado na transação  |
| 404    | Jornada ou referência de cadastro inexistente                         |
| 409    | Cadastro inativo, valor da função inválido ou jornada já em andamento |

## Código e testes

- `jornada.entity.ts` e `historico-jornada.entity.ts`: mapeamentos do SQL.
- `jornadas.validation.ts`: DTOs e pipes de corpo, ID e filtros.
- `jornadas.controller.ts`: rotas, permissões e identidade do autor pelo token.
- `jornadas.service.ts`: transação, regras, histórico e consultas.
- `jornadas.module.ts`: registros na conexão existente.
- `jornadas.eventos.ts`: validação da sequência e alterações de cada evento.
- `jornadas.calculo.ts`: cálculo isolado de banco e relógio, em minutos e centavos.

Testes automatizados: `npm.cmd test -- src/jornadas`.
Usa HTTP, guard, pipes e service reais com sessão e persistência simuladas.
Verifica o uso do manager transacional e locks, além da propagação de falhas,
mas não comprova concorrência nem rollback no MySQL real.

Para testar manualmente, faça login como RH ou Operacional e use `$headers`
do guia de autenticação. Substitua os IDs pelos cadastros ativos do seu banco:

```powershell
$body = @{ prestador_id = '1'; funcao_id = '2'; setor_id = '3'; data_jornada = '2026-09-28' } | ConvertTo-Json
$jornada = Invoke-RestMethod -Method Post -Uri http://localhost:3000/jornadas -Headers $headers -ContentType 'application/json' -Body $body
Invoke-RestMethod -Uri "http://localhost:3000/jornadas/$($jornada.id)" -Headers $headers
Invoke-RestMethod -Uri "http://localhost:3000/jornadas/$($jornada.id)/historico" -Headers $headers
Invoke-RestMethod -Uri 'http://localhost:3000/jornadas?status=EM_ANDAMENTO' -Headers $headers
```

Essas chamadas criam dados. Repetir a criação para o mesmo prestador retorna 409
enquanto houver reserva aberta. Antes de registrar entrada, autentique como ADM e autorize a realização por PATCH /jornadas/:id/autorizar-realizacao. Depois retome a sessão Operacional para executar e encerrar; veja [eventos e cálculo](jornadas-eventos.md). Cancelamento antes de marcações continua disponível ao criador/RH.
Para verificar concorrência no MySQL, duas criações simultâneas do mesmo prestador
devem produzir uma criação e um conflito, com apenas um histórico de criação.
