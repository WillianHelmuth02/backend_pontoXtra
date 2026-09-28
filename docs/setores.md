# Módulo de setores

Implementa o cadastro previsto no RF04, usando a tabela existente `setores`.
Não cria nem altera tabelas: `synchronize`, `migrationsRun` e `dropSchema` permanecem desativados.

## Limite desta etapa

Ainda não existe autenticação no projeto. As rotas estão abertas para desenvolvimento local.
A autorização exclusiva do RH (RN01/RN02 e RNF05) está pendente e deve ser implementada
antes de disponibilizar a API a usuários. Não enviar perfil por header como substituto de autenticação.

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

```powershell
$setor = Invoke-RestMethod -Method Post -Uri http://localhost:3000/setores -ContentType 'application/json' -Body '{"nome":"Cozinha"}'
Invoke-RestMethod -Uri http://localhost:3000/setores
Invoke-RestMethod -Method Patch -Uri "http://localhost:3000/setores/$($setor.id)/desativar"
```

Esses exemplos gravam no banco local. Se Cozinha já existir, use outro nome.
Os testes automatizados usam um repository simulado e não gravam no MySQL.

## Organização

- `setor.entity.ts`: mapeia id, nome e ativo.
- `setores.validation.ts`: contratos de entrada (DTOs) e pipes de validação.
- `setores.controller.ts`: recebe requisições HTTP.
- `setores.service.ts`: consulta e grava usando o repository TypeORM, tratando conflitos.
- `setores.module.ts`: registra controller, service e repository.

Próximas etapas: autenticação e autorização do RH; módulos de funções e prestadores;
criação de jornadas usando somente cadastros ativos. Não implementamos as transições
de jornada ou cálculos financeiros neste módulo.
