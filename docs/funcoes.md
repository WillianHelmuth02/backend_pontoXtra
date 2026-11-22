# Módulo de funções

Revisão de 28/10/2026: manutenção RH disponível em /funcoes com busca, filtros, criação, edição e desativação/reativação. [Guia frontend](../../front/docs/cadastros-rh.md), [cobertura atual da API](api-cobertura.md). Alterar preço padrão não altera jornadas existentes.

Implementa a parte de funções e valor por hora do RF04, seguindo o módulo de
setores. Usa a tabela `funcoes` definida em `../BD/pontoxtra.sql`. O módulo não
cria nem altera tabelas: a sincronização automática permanece desativada.

## Rotas

| Método | Caminho                | Comportamento                            |
| ------ | ---------------------- | ---------------------------------------- |
| POST   | /funcoes               | Cria com nome e valor_hora; inicia ativa |
| GET    | /funcoes               | Lista todas, ordenadas por nome e ID     |
| GET    | /funcoes?ativo=true    | Filtra ativas; false filtra inativas     |
| GET    | /funcoes/:id           | Consulta uma função, inclusive inativa   |
| PATCH  | /funcoes/:id           | Edita nome, valor_hora e/ou ativo        |
| PATCH  | /funcoes/:id/desativar | Desativa sem apagar vínculos             |

Exemplo de cadastro:

```json
{ "nome": "Cozinheiro", "valor_hora": "25.50" }
```

Exemplo de resposta (o ID depende do banco):

```json
{ "id": "1", "nome": "Cozinheiro", "valor_hora": "25.50", "ativo": true }
```

## Regras de entrada e saída

- Nome obrigatório, com espaços externos removidos e até 100 caracteres.
- Nome único no banco, inclusive entre inativas, conforme a collation existente.
- Valor por hora obrigatório no cadastro: de 0.01 a 99999999.99, compatível com
  DECIMAL(10,2). Aceita número JSON ou texto decimal com ponto, sem espaços,
  zeros à esquerda ou notação científica no texto. Rejeita mais de duas casas
  decimais em vez de arredondar silenciosamente.
- `valor_hora` retorna como string com duas casas decimais; IDs também são strings,
  para preservar os valores BIGINT sem perda de precisão.
- Na edição, campos omitidos são preservados. Para reativar, envie `{"ativo":true}`.
- Campos desconhecidos, valores nulos e edição vazia são rejeitados. `ativo`
  deve ser boolean JSON; a string `"false"` não é aceita no corpo.
- Alterar o valor padrão da função não modifica os valores históricos de jornadas.
- Não há exclusão física. Todas as rotas exigem token Bearer; consultas permitem
  qualquer perfil autenticado e manutenção exige RH. Veja [login e permissões](autenticacao.md).

Respostas: 201 no cadastro; 200 nas consultas e edições; 400 para entrada inválida;
404 para ID inexistente; 409 para nome duplicado.

## Organização do código

- `funcao.entity.ts`: mapeia as quatro colunas da tabela.
- `funcoes.validation.ts`: DTOs e pipes que validam ID, nome, valor e situação.
- `funcoes.controller.ts`: recebe HTTP, aplica os pipes e chama o service.
- `funcoes.service.ts`: consulta e grava pelo repository, tratando ausência e duplicidade.
- `funcoes.module.ts`: registra os componentes e exporta o service para outros módulos.

Fluxo: requisição → pipes → controller → service → repository → MySQL.
Os DTOs descrevem tipos; os pipes validam o JSON em execução. Chamadas diretas
ao service por outros módulos não passam pelos pipes HTTP.

## Testes básicos

Automatizados: `npm test -- src/funcoes/funcoes.controller.spec.ts`.
Exercitam as rotas HTTP com repository simulado, sem gravar no MySQL.

Para testar a integração manualmente, inicie a API com `npm run start:dev`,
com o banco configurado e a tabela já criada. No PowerShell:

Obtenha um token de RH pelo [guia de login](autenticacao.md) e mantenha a variável `$headers` daquele exemplo.

```powershell
$funcao = Invoke-RestMethod -Headers $headers -Method Post -Uri http://localhost:3000/funcoes -ContentType 'application/json' -Body '{"nome":"Funcao de teste","valor_hora":"25.50"}'
Invoke-RestMethod -Headers $headers -Uri "http://localhost:3000/funcoes/$($funcao.id)"
Invoke-RestMethod -Headers $headers -Method Patch -Uri "http://localhost:3000/funcoes/$($funcao.id)" -ContentType 'application/json' -Body '{"valor_hora":"30.00"}'
Invoke-RestMethod -Headers $headers -Method Patch -Uri "http://localhost:3000/funcoes/$($funcao.id)/desativar"
Invoke-RestMethod -Headers $headers -Uri 'http://localhost:3000/funcoes?ativo=false'
```

Essas chamadas gravam no banco local. Use um nome novo se já existir. Verifique
também: nome repetido (409), valor zero ou com três casas decimais (400), ID
inválido (400), ID válido inexistente (404) e reativação via PATCH (200).
