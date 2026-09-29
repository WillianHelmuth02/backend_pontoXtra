# Jornadas: criação e consulta

Implementa a criação do RF05 e consultas com filtros, sem eventos, cálculos,
conferência, autorização ou pagamento nesta etapa. Usa as tabelas existentes
`jornadas` e `historico_jornada`, sem modificar o SQL nem sincronizar schema.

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
começa em `EM_ANDAMENTO`, mas entrada, intervalo, saída, resultados e decisões
ficam nulos. Criar a jornada não registra entrada automaticamente.

O cliente não pode informar status, autor, valor por hora, marcações ou totais.
Campos extras, nulos ou ausentes são rejeitados. As respostas usam os campos da
tabela, com IDs e valores decimais como strings; datas DATE não têm fuso, e
DATETIME segue a conversão da conexão já existente.

## Jornada em andamento e transação

A RN06 impede mais de uma jornada EM_ANDAMENTO para o mesmo prestador, mesmo
em datas distintas e mesmo que a primeira ainda não tenha entrada. Jornada
encerrada em outro status não bloqueia uma nova criação.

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
- `status`: EM_ANDAMENTO, AGUARDANDO_CONFERENCIA, AGUARDANDO_AUTORIZACAO,
  AUTORIZADO, REJEITADO ou PAGO.
- `data_inicio` e `data_fim`: limites inclusivos da data de referência, não da
  data de criação. Aceita apenas um limite; quando ambos existem, início ≤ fim.

Exemplo: `/jornadas?prestador_id=1&status=EM_ANDAMENTO&data_inicio=2026-09-01&data_fim=2026-09-30`.
Filtros desconhecidos, repetidos ou inválidos retornam 400.

`GET /jornadas/:id` lê os dados persistidos, inclusive quando os cadastros
vinculados foram inativados posteriormente. Não recalcula valores nem busca
o preço atual da função. Retorna IDs dos vínculos, sem expandir os cadastros.

O histórico é ordenado por data e ID crescentes. Jornada inexistente retorna 404;
jornada existente sem histórico retorna `[]`. Nesta etapa só a criação gera evento.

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

Teste automatizado: `npm.cmd test -- src/jornadas/jornadas.controller.spec.ts`.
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

Essas chamadas criam dados. Repetir a criação para o mesmo prestador deve retornar 409. **Ainda não há rota para encerrar ou cancelar uma jornada**; a etapa seguinte
implementará os eventos e a saída. Use dados de teste considerando esse limite.
Para verificar concorrência no MySQL, duas criações simultâneas do mesmo prestador
devem produzir uma criação e um conflito, com apenas um histórico de criação.
