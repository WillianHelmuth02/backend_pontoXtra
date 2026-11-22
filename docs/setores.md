# Módulo de setores

Revisão de 28/10/2026: manutenção RH disponível em /setores com busca, filtros, criação, edição e desativação/reativação. [Guia frontend](../../front/docs/cadastros-rh.md), [cobertura atual da API](api-cobertura.md). Remoção é lógica para preservar vínculos.

Implementa o cadastro previsto no RF04, usando a tabela existente `setores`.
Não cria nem altera tabelas: `synchronize`, `migrationsRun` e `dropSchema` permanecem desativados.

## Limite desta etapa

Todas as rotas exigem token Bearer. Consultas permitem qualquer perfil autenticado;
cadastro, edição e desativação exigem RH. Veja [login e permissões](autenticacao.md).

## Rotas

| Método | Caminho                | Comportamento                                   |
| ------ | ---------------------- | ----------------------------------------------- |
| POST   | /setores               | Cadastra com `{"nome":"Cozinha"}`; inicia ativo |
| GET    | /setores               | Lista todos, ordenados por nome                 |
| GET    | /setores?ativo=true    | Lista ativos; `false` lista inativos            |
| GET    | /setores/:id           | Consulta um setor                               |
| PATCH  | /setores/:id           | Edita `nome` e/ou `ativo`; permite reativação   |
| PATCH  | /setores/:id/desativar | Define `ativo=false`, sem apagar vínculos       |

IDs são strings no JSON porque a tabela usa BIGINT UNSIGNED.
Nome é obrigatório, sem espaços nas extremidades, com até 100 caracteres.
A unicidade é garantida pelo MySQL (inclusive para inativos, segundo a collation existente).
Campos desconhecidos, valores nulos, booleanos enviados como texto e edição vazia são rejeitados.
Retornos: 201 no cadastro, 200 nas consultas/edições, 400 para entrada inválida,
404 para ID inexistente e 409 para nome duplicado. Não há exclusão física.

## Teste manual no PowerShell

Execute `npm run start:dev` na pasta `back`. Em outro terminal:

Obtenha um token de RH pelo [guia de login](autenticacao.md) e mantenha a variável `$headers` daquele exemplo.

```powershell
$setor = Invoke-RestMethod -Headers $headers -Method Post -Uri http://localhost:3000/setores -ContentType 'application/json' -Body '{"nome":"Cozinha"}'
Invoke-RestMethod -Headers $headers -Uri http://localhost:3000/setores
Invoke-RestMethod -Headers $headers -Method Patch -Uri "http://localhost:3000/setores/$($setor.id)/desativar"
```

Esses exemplos gravam no banco local. Se Cozinha já existir, use outro nome.
Os testes automatizados usam um repository simulado e não gravam no MySQL.

## Organização

- `setor.entity.ts`: mapeia id, nome e ativo.
- `setores.validation.ts`: contratos de entrada (DTOs) e pipes de validação.
- `setores.controller.ts`: recebe requisições HTTP.
- `setores.service.ts`: consulta e grava usando o repository TypeORM, tratando conflitos.
- `setores.module.ts`: registra controller, service e repository.

### Como uma requisição percorre o módulo

Em `POST /setores`, o controller recebe o corpo JSON. Antes de chamar `criar`,
o Nest executa `SetorBodyPipe`, que verifica os campos e remove espaços externos
do nome. O controller entrega o DTO validado ao service. O service monta a entidade
com `ativo=true` e usa o repository para gravar no MySQL. O resultado volta como
JSON com status 201. Se o nome violar a restrição de unicidade do banco, o service
lança uma exceção que o Nest transforma em resposta 409.

O DTO descreve a entrada, a entidade descreve o registro persistido e o repository
executa as operações de banco. As interfaces TypeScript não validam requisições
em tempo de execução: essa tarefa pertence aos pipes. Se outro módulo chamar o
service diretamente, os pipes do controller não serão executados.

Na edição, apenas os campos enviados são atualizados. Na desativação, o mesmo
fluxo recebe `{ ativo: false }`. Não existe rota `DELETE`; os registros permanecem
disponíveis para consulta e podem ser reativados com `PATCH`.

## Roteiro de testes básicos da API

Com a API e o MySQL locais em execução, use um nome de setor ainda não cadastrado.
Guarde o `id` retornado no cadastro como texto e reutilize-o nas chamadas seguintes.
O roteiro pode ser executado em um cliente HTTP, como o Bruno, ou no PowerShell.

| Ação                      | Requisição                                                   | Resultado esperado                     |
| ------------------------- | ------------------------------------------------------------ | -------------------------------------- |
| Criar                     | `POST /setores` com `{"nome":"Setor de teste"}`              | 201; ID em string e `ativo: true`      |
| Consultar                 | `GET /setores/:id`                                           | 200; dados do setor criado             |
| Editar                    | `PATCH /setores/:id` com `{"nome":"Setor de teste editado"}` | 200; novo nome, mantendo ativo         |
| Desativar                 | `PATCH /setores/:id/desativar`                               | 200; `ativo: false`                    |
| Filtrar                   | `GET /setores?ativo=false`                                   | 200; lista contendo o setor desativado |
| Reativar                  | `PATCH /setores/:id` com `{"ativo":true}`                    | 200; `ativo: true`                     |
| Repetir nome              | `POST /setores` com o nome já utilizado                      | 409                                    |
| Enviar nome vazio         | `POST /setores` com `{"nome":" "}`                           | 400                                    |
| Enviar edição vazia       | `PATCH /setores/:id` com `{}`                                | 400                                    |
| Enviar boolean como texto | `PATCH /setores/:id` com `{"ativo":"false"}`                 | 400                                    |
| Enviar ID inválido        | `GET /setores/abc`                                           | 400                                    |
| Consultar ID ausente      | `GET /setores/:id` com ID válido confirmado como inexistente | 404                                    |

Esses testes manuais persistem dados. Ao terminar, o setor de teste pode ser
desativado. Para executar somente os testes automatizados de setores, sem acessar
o MySQL, use `npm test -- src/setores/setores.controller.spec.ts`. Esses testes
simulam o repository e não confirmam a integração com o banco real.

## Continuação prevista

Autenticação e permissões já foram integradas. As transições de jornada e os
cálculos financeiros serão implementados no módulo de jornadas.
