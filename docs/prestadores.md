# Módulo de prestadores

Revisão de 28/10/2026: manutenção RH disponível em /prestadores, busca nome/documento, filtros, cadastro/edição e desativação/reativação. [Guia frontend](../../front/docs/cadastros-rh.md). Contatos apagados no formulário enviam null; documento mantém zeros/pontuação e unicidade global, inclusive inativos.

Implementa o cadastro do RF03 usando a tabela `prestadores` de
`../BD/pontoxtra.sql`, seguindo a organização de setores e funções.
O módulo não cria ou modifica tabelas. Todas as rotas exigem token Bearer;
consultas permitem qualquer perfil autenticado e manutenção exige RH.
Veja [login e permissões](autenticacao.md).

## Rotas

| Método | Caminho                    | Comportamento                                     |
| ------ | -------------------------- | ------------------------------------------------- |
| POST   | /prestadores               | Cadastra um prestador ativo                       |
| GET    | /prestadores               | Lista todos por nome e ID                         |
| GET    | /prestadores?ativo=true    | Filtra ativos; false filtra inativos              |
| GET    | /prestadores/:id           | Consulta inclusive prestadores inativos           |
| PATCH  | /prestadores/:id           | Edita apenas os campos enviados; permite reativar |
| PATCH  | /prestadores/:id/desativar | Define ativo=false sem excluir vínculos           |

Não há rota de exclusão física. Respostas: 201 no cadastro; 200 nas consultas,
edições e desativação; 400 para entrada inválida; 404 para ID inexistente;
409 para documento duplicado. Uma listagem sem resultados retorna `[]`.

## Contrato dos campos

| Campo         | Cadastro                | Edição e regras                                                 |
| ------------- | ----------------------- | --------------------------------------------------------------- |
| nome          | Obrigatório             | Texto não vazio, até 150 caracteres                             |
| documento     | Obrigatório             | Texto não vazio, até 30 caracteres; único conforme o banco      |
| telefone      | Opcional                | Texto não vazio, até 25 caracteres, ou null                     |
| email         | Opcional                | Texto com formato básico de e-mail, até 180 caracteres, ou null |
| ativo         | Não aceito; inicia true | Boolean JSON; false desativa e true reativa                     |
| id            | Gerado pelo banco       | Somente leitura; string BIGINT positiva                         |
| criado_em     | Gerado pelo banco       | Somente leitura                                                 |
| atualizado_em | Mantido pelo banco      | Somente leitura                                                 |

Textos têm espaços externos removidos. Campos omitidos no PATCH são preservados;
`null` limpa telefone e e-mail. Contatos omitidos no cadastro ficam `null`.
Campos desconhecidos, edição vazia, nome/documento nulos e booleanos como texto
são rejeitados. Telefone e documento devem ser strings para preservar zeros
iniciais e formatação; não há validação específica de CPF/CNPJ ou de operadora.
O e-mail recebe apenas validação básica de formato, sem confirmação de existência.

O documento segue a restrição UNIQUE já existente, inclusive entre inativos.
Somente espaços externos são removidos; não há remoção de pontuação. A comparação
de unicidade segue a collation do MySQL. Não foi alterada a regra atual do banco.

As datas são preenchidas pelo MySQL e retornadas como strings ISO no JSON após
leitura pelo TypeORM. A conversão depende da configuração de fuso da conexão e do
ambiente; a coluna DATETIME não armazena informação de fuso.

## Exemplos

Cadastro mínimo em `POST /prestadores`:

```json
{ "nome": "Ana Silva", "documento": "00123456789" }
```

Cadastro com contatos:

```json
{
  "nome": "Ana Silva",
  "documento": "00123456789",
  "telefone": "+55 (11) 99999-9999",
  "email": "ana@example.com"
}
```

Resposta ilustrativa (ID e datas são gerados pelo banco):

```json
{
  "id": "1",
  "nome": "Ana Silva",
  "documento": "00123456789",
  "telefone": null,
  "email": null,
  "ativo": true,
  "criado_em": "2026-09-28T12:00:00.000Z",
  "atualizado_em": "2026-09-28T12:00:00.000Z"
}
```

Para remover o e-mail, envie `{"email":null}` em `PATCH /prestadores/:id`.
Para reativar, envie `{"ativo":true}` na mesma rota.

## Organização e fluxo

- `prestador.entity.ts`: mapeia as colunas, incluindo contatos nulos e datas do banco.
- `prestadores.validation.ts`: DTOs e pipes para validar e normalizar as entradas.
- `prestadores.controller.ts`: expõe as rotas HTTP e aplica os pipes.
- `prestadores.service.ts`: persiste e consulta, tratando ausência e duplicidade.
- `prestadores.module.ts`: registra o repository e exporta o service.

Fluxo: requisição → pipes → controller → service → repository → MySQL.
Após criar ou editar, o service relê o registro para retornar também as datas
mantidas pelo banco. As interfaces DTO descrevem os tipos; chamadas diretas ao
service por outros módulos não passam pela validação HTTP dos pipes.

## Testes

Execute `npm test -- src/prestadores/prestadores.controller.spec.ts` para testar
as rotas com repository simulado, sem acessar o MySQL. A suíte cobre cadastro,
contatos, limites, edição parcial, filtros, IDs, duplicidade, ausência,
desativação e reativação. Isso não substitui um teste de integração com o banco.

Para testes manuais, configure o banco com a tabela existente e inicie a API
com `npm run start:dev`. No PowerShell (use `npm.cmd` se scripts .ps1 estiverem bloqueados):

Obtenha um token de RH pelo [guia de login](autenticacao.md) e mantenha a variável `$headers` daquele exemplo.

```powershell
$prestador = Invoke-RestMethod -Headers $headers -Method Post -Uri http://localhost:3000/prestadores -ContentType 'application/json' -Body '{"nome":"Prestador de teste","documento":"TESTE-PRESTADOR-001"}'
Invoke-RestMethod -Headers $headers -Uri "http://localhost:3000/prestadores/$($prestador.id)"
Invoke-RestMethod -Headers $headers -Method Patch -Uri "http://localhost:3000/prestadores/$($prestador.id)" -ContentType 'application/json' -Body '{"email":"teste@example.com"}'
Invoke-RestMethod -Headers $headers -Method Patch -Uri "http://localhost:3000/prestadores/$($prestador.id)" -ContentType 'application/json' -Body '{"email":null}'
Invoke-RestMethod -Headers $headers -Method Patch -Uri "http://localhost:3000/prestadores/$($prestador.id)/desativar"
Invoke-RestMethod -Headers $headers -Uri 'http://localhost:3000/prestadores?ativo=false'
```

Essas chamadas persistem dados. Use um documento novo se o exemplo já existir.
Confira também documento repetido (409), e-mail inválido (400), campo somente de
leitura enviado pelo cliente (400), ID inexistente (404) e reativação (200).
