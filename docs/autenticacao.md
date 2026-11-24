# Usuários, login e permissões

Implementação backend de usuários ativos, login/logout, tokens com expiração e
perfis OPERACIONAL, RH e ADMINISTRADOR. Usa a tabela `usuarios` já existente no
SQL. Não há cadastro público, senha padrão ou alteração automática do banco. Frontend existente: /login, /logout e gestão ADM em /usuarios; [guia da tela](../../front/docs/usuarios-adm.md).

## Permissões atuais

| Operação                                                  | OPERACIONAL | RH  | ADMINISTRADOR |
| --------------------------------------------------------- | ----------- | --- | ------------- |
| Consultar o próprio usuário e fazer logout                | Sim         | Sim | Sim           |
| Consultar setores, funções e prestadores                  | Sim         | Sim | Sim           |
| Criar, editar, desativar ou reativar esses cadastros      | Não         | Sim | Não           |
| Cadastrar, listar, editar, desativar ou reativar usuários | Não         | Não | Sim           |

A gestão de contas foi atribuída ao Administrador como decisão desta implementação.
Não há herança automática de permissões: Administrador não substitui RH na
manutenção de cadastros, preservando a separação de responsabilidades da RN02.
Jornadas: Operacional e RH podem criar; os três perfis podem consultar jornadas
e seus históricos. Apenas Operacional registra entrada, início/fim de intervalo
e saída. Veja [jornadas](jornadas.md) e [eventos e cálculo](jornadas-eventos.md).
RH também confere, corrige e registra pagamentos; Administrador autoriza ou rejeita.
Veja [fluxo de conferência e pagamento](jornadas-fluxo.md).
Os três perfis também podem consultar [relatórios e totais](relatorios.md), seguindo
as mesmas permissões de leitura das jornadas.

O guard global exige autenticação em todas as rotas, exceto `GET /` e
`POST /auth/login`, explicitamente públicas. `@Perfis(...)` restringe uma operação;
sem esse decorator, a rota permite qualquer usuário autenticado e ativo.
Perfil enviado no corpo, query ou header não concede acesso.

## Criar o primeiro administrador

Configure a conexão com o MySQL no `.env` e verifique que a tabela `usuarios`
existe e está vazia. Não execute o SQL de recriação sobre dados que deseja manter:
o script existente contém `DROP DATABASE`.

Na pasta `back`, execute no PowerShell:

```powershell
$env:BOOTSTRAP_ADMIN_NOME = Read-Host 'Nome do administrador'
$credencial = Get-Credential -UserName 'admin@example.com' -Message 'Informe o e-mail e uma senha de 8 a 128 caracteres'
$env:BOOTSTRAP_ADMIN_EMAIL = $credencial.UserName
$env:BOOTSTRAP_ADMIN_SENHA = $credencial.GetNetworkCredential().Password
try {
    npm.cmd run admin:criar
} finally {
    Remove-Item Env:BOOTSTRAP_ADMIN_NOME, Env:BOOTSTRAP_ADMIN_EMAIL, Env:BOOTSTRAP_ADMIN_SENHA -ErrorAction SilentlyContinue
    Remove-Variable credencial -ErrorAction SilentlyContinue
}
```

O comando compila e executa `src/criar-admin.ts`. Ele não inicia servidor HTTP,
usa um lock MySQL para impedir dois bootstraps simultâneos e recusa bancos que
já tenham qualquer usuário. Nunca sobrescreve contas e não imprime credenciais.
As variáveis BOOTSTRAP são lidas do ambiente do processo; não são uma configuração
permanente do `.env`. Novas contas são criadas pela API autenticada.

## Login e uso do token

Inicie a API com `npm.cmd run start:dev`. Em outro terminal:

```powershell
$credencial = Get-Credential -UserName 'admin@example.com' -Message 'Login no PontoXtra'
$body = @{ email = $credencial.UserName; senha = $credencial.GetNetworkCredential().Password } | ConvertTo-Json
$login = Invoke-RestMethod -Method Post -Uri http://localhost:3000/auth/login -ContentType 'application/json' -Body $body
$headers = @{ Authorization = "Bearer $($login.access_token)" }
Remove-Variable body, credencial
Invoke-RestMethod -Uri http://localhost:3000/auth/me -Headers $headers
```

No Bruno, configure Bearer Token com o `access_token` retornado.
Login aceita somente `email` e `senha`; e-mail é normalizado para minúsculas e
sem espaços externos. A senha não sofre trim. Resposta 200:

```json
{
  "access_token": "TOKEN_ALEATORIO_RETORNADO_PELA_API",
  "token_type": "Bearer",
  "expires_in": 3600,
  "usuario": {
    "id": "1",
    "nome": "Administrador",
    "email": "admin@example.com",
    "perfil": "ADMINISTRADOR",
    "ativo": true,
    "criado_em": "2026-09-28T12:00:00.000Z",
    "atualizado_em": "2026-09-28T12:00:00.000Z"
  }
}
```

`GET /auth/me` retorna a conta atual. `POST /auth/logout` retorna 204 e revoga
imediatamente aquele token; outras sessões da mesma conta permanecem válidas.
Após o logout, o token antigo recebe 401. O cliente também deve descartá-lo.

```powershell
Invoke-RestMethod -Method Post -Uri http://localhost:3000/auth/logout -Headers $headers
Remove-Variable headers, login
```

Não há refresh token: após expirar, faça novo login. Login e `/auth/me` retornam
`Cache-Control: no-store`.

## Minha conta

`PATCH /auth/me` está disponível aos três perfis autenticados. O servidor usa o
ID da sessão e aceita alterações parciais em `nome`, `email` e `senha`. Para
alterar o e-mail ou a senha, envie também `senhaAtual`. A resposta contém os
dados públicos da própria conta. Alterar somente o nome mantém a sessão. Alterar
e-mail ou senha revoga todas as sessões da conta e exige novo login.

## API de usuários

Todas as rotas abaixo exigem token de Administrador:

| Método | Caminho                 | Comportamento                                         |
| ------ | ----------------------- | ----------------------------------------------------- |
| POST   | /usuarios               | Cria conta ativa; retorna 201                         |
| GET    | /usuarios               | Lista por nome e ID; filtro opcional ativo=true/false |
| GET    | /usuarios/:id           | Consulta inclusive inativos                           |
| PATCH  | /usuarios/:id           | Altera somente campos enviados                        |
| PATCH  | /usuarios/:id/desativar | Desativa sem exclusão física                          |

Corpo de cadastro (use uma senha própria ao testar):

```json
{
  "nome": "Equipe RH",
  "email": "rh@example.com",
  "senha": "Substitua por uma senha pessoal longa",
  "perfil": "RH"
}
```

- Nome obrigatório, de 1 a 120 caracteres, sem espaços externos.
- E-mail obrigatório, formato básico válido e até 180 caracteres; único inclusive
  entre inativos. A API armazena minúsculas e remove espaços externos.
- Senha obrigatória no cadastro, de 8 a 128 caracteres, sem regras de composição.
  Espaços são preservados. Senhas compostas só por espaços são rejeitadas.
- Perfil obrigatório: OPERACIONAL, RH ou ADMINISTRADOR.
- Cadastro não aceita `ativo`: inicia true. Edição aceita boolean real.
- ID BIGINT é string; datas são geradas pelo banco. IDs, datas e `senha_hash`
  enviados pelo cliente são rejeitados. Não há rota DELETE.
- PATCH vazio, campos desconhecidos e valores nulos são rejeitados.
- Alterações de senha, perfil, e-mail ou situação revogam todas as sessões da conta.
  Na próxima chamada será necessário novo login. Editar apenas nome mantém a sessão.
- Administrador não pode desativar a si mesmo nem mudar o próprio perfil para
  outro papel (409). Outro administrador pode gerenciar essa conta.
- O ADM pode redefinir a senha de uma conta pelo endpoint de usuários.

As respostas nunca incluem senha ou hash, mesmo no cadastro. Alterar senha não
altera os outros campos. Reativar usa `PATCH /usuarios/:id` com `{"ativo":true}`.

## Erros e limites

| Código | Situação                                                                   |
| ------ | -------------------------------------------------------------------------- |
| 400    | Corpo, ID ou filtro inválido                                               |
| 401    | Credenciais inválidas, usuário inativo ou token inválido/expirado/revogado |
| 403    | Usuário autenticado sem o perfil necessário                                |
| 404    | Usuário consultado não existe                                              |
| 409    | E-mail duplicado ou tentativa de retirar o próprio acesso administrativo   |
| 429    | Limite de tentativas de login                                              |
| 503    | Capacidade local de hashing/sessões ocupada                                |

Login usa a mesma mensagem para senha incorreta, conta inexistente ou inativa.
Há limite de 10 tentativas por e-mail e 30 por IP em uma janela de 15 minutos,
contando também logins bem-sucedidos. Não se confia em `X-Forwarded-For` no ambiente
atual. Se houver proxy, a configuração de confiança e os limites precisam ser
ajustados à implantação.

## Senhas e sessões

Senhas usam scrypt assíncrono com salt aleatório de 16 bytes, N=131072, r=8, p=1
e comparação de tempo constante. Os parâmetros seguem a
[orientação da OWASP para armazenamento de senhas](https://cheatsheetseries.owasp.org/cheatsheets/Password_Storage_Cheat_Sheet.html).
O custo de memória é limitado a duas operações concorrentes; uma terceira recebe
503 para evitar uma fila ilimitada. Usuários inexistentes também passam pelo
cálculo do hash. `senha_hash` tem `select:false` no mapeamento e as respostas usam
uma lista explícita de campos públicos.

Tokens opacos usam 32 bytes aleatórios. O servidor mantém apenas o SHA-256 do
token como chave da sessão; não há JWT ou segredo fixo a configurar. A sessão
guarda o ID e a versão do hash da senha; a cada requisição consulta o usuário
atual no banco. Mudanças externas de senha ou desativação são detectadas nessa
consulta. Para revogação consistente, gerencie contas pela API.

`AUTH_TOKEN_TTL_SECONDS` configura validade absoluta entre 60 e 86400 segundos
(padrão 3600). Valores inválidos impedem a inicialização. Sessões expiradas são
descartadas; há limite de 10000 sessões e 10000 chaves do limitador.

**Limite desta etapa:** sessões e limitadores ficam na memória de um único
processo. Reinício encerra sessões e limpa contadores. Para múltiplas instâncias
ou persistência de sessões, será necessário armazenamento compartilhado.
HTTPS deve ser configurado ao disponibilizar a API fora do ambiente local.

## Código e testes

`UsuariosModule` concentra entidade, validação e gestão de contas. `AuthModule`
registra login/logout e o guard global. `SenhasService` faz hashing;
`SessoesService` cria e revoga sessões. `@Publica()` dispensa autenticação;
`@Perfis(...)` restringe uma rota a papéis explícitos.

Execute `npm.cmd test`, `npm.cmd run build` e `npm.cmd run lint`.
`src/auth/auth.controller.spec.ts` exercita HTTP com AuthModule, guard e hashing
reais; apenas persistência é simulada. Inclui a matriz de permissões das rotas
existentes, logout, expiração, revogação, credenciais inválidas, dados sensíveis
e limites. As suítes isoladas de cadastros continuam cobrindo suas validações,
sem carregar o guard global. Integração com MySQL e bootstrap devem ser validados
no ambiente local; os testes automatizados não criam contas no banco real.
