# PontoXtra — API

Revisão: 28/10/2026. NestJS/TypeScript, TypeORM e MySQL. Contas/acesso, prestadores, funções, setores, jornadas com duas aprovações, histórico, lixeira, relatórios e notificações. [Inventário e cobertura frontend](docs/api-cobertura.md).

## Preparar e executar

Instalar dependências a partir de package-lock.json com npm.cmd ci no ambiente preparado. Criar .env local a partir de .env.example e preencher DB_HOST, DB_PORT, DB_USERNAME, DB_PASSWORD e DB_DATABASE sem versionar credenciais. Configurar CORS_ORIGINS e AUTH_TOKEN_TTL_SECONDS. Push é desativado por padrão e depende de preparação específica.

TypeORM não sincroniza, migra ou recria schema automaticamente. Para base nova/descartável, consultar [BD](../BD/README.md); pontoxtra.sql contém DROP DATABASE. Base existente exige inspeção e migrações explícitas com recuperação planejada. Não executar SQL de recriação como atualização.

```powershell
npm.cmd run build
npm.cmd run db:check
npm.cmd run start:dev
```

API padrão http://localhost:3000. GET / é resposta básica, não comprova fluxo de negócio. Migrações: db:cancelamento, db:lixeira, db:notificacoes e db:aprovacoes; ler os guias antes de usar --apply. Manter janela sem escritas nas migrações que a exigem.

Primeiro ADM: script admin:criar com credenciais fornecidas localmente conforme [autenticação](docs/autenticacao.md); sem senha padrão/cadastro público. Não inserir senha na documentação ou em comandos compartilhados.

## Perfis e fluxo

RH mantém prestadores/funções/setores e confere/corrige/quita jornadas. ADM mantém usuários e decide realização/pagamento separadamente. Operacional cria e executa jornadas; RH também cria. Todos consultam jornadas/relatórios. Sem herança automática de permissões.

Criação pendente → ADM autoriza realização → Operacional executa/encerra → cálculo/conferência RH → ADM autoriza pagamento → RH quita. [Aprovações](docs/jornadas-aprovacoes.md), [visão geral](../Documentos/VISAO_GERAL_ATUAL.md).

## Contratos e guias

Token Bearer opaco com sessão em memória, expiração e revogação; senha scrypt. IDs e dinheiro em strings; validação no servidor; jornadas transacionais/auditáveis. Quatro cadastros removem por desativação; jornadas têm cancelamento/lixeira/purga controlada. Relatórios consultam, sem tabela própria.

[Autenticação/usuários](docs/autenticacao.md), [prestadores](docs/prestadores.md), [funções](docs/funcoes.md), [setores](docs/setores.md), [jornadas](docs/jornadas.md), [eventos/cálculo](docs/jornadas-eventos.md), [conferência/pagamento](docs/jornadas-fluxo.md), [cancelamento](docs/jornadas-cancelamento.md), [lixeira](docs/jornadas-lixeira.md), [relatórios](docs/relatorios.md), [notificações](docs/notificacoes.md).

## Verificação e limites

```powershell
npm.cmd test
npm.cmd run build
npm.cmd run lint
npm.cmd run test:e2e
node --env-file=.env scripts/inspect-schema.cjs
```

533 testes, build/lint e um E2E básico aprovados nesta revisão. E2E básico cobre GET /, não o ciclo completo. Inspeção somente leitura confirmou 11 tabelas e FKs; [dicionário](../BD/DICIONARIO_ATUAL.md). Scripts db:test-jornadas, db:test-lixeira e db:test-notificacoes usam fixtures e banco real: ler guias/ambiente antes de executar; não foram reexecutados nesta revisão.

Faltam homologação manual/Android, push real, concorrência entre conexões, HTTPS, fuso consistente, backup/restauração e desempenho. Sessões voláteis, recuperação autônoma de senha, exportação de relatórios e console push permanecem limitações/evoluções. [Estado](../Memoria_Projeto/02_ESTADO_ATUAL.md).

Este módulo é Git independente; compartilhar também a memória da raiz. O relato de dependências em docs/vulnerabilidade-dependencias-mysql2.md é histórico, não auditoria atual.
