# Alertas de vulnerabilidade após instalar o mysql2

> Nota de 28/10/2026: relato histórico de instalação e investigação anterior, preservado para rastreabilidade. Não é auditoria atual de dependências; esta revisão não executou npm audit nem comprova ausência de vulnerabilidades. Execução e arquitetura vigentes no [README](../README.md).

## Problema

Ao instalar a integração do NestJS com o MySQL, o npm apresentou alertas de vulnerabilidade:

```bash
npm install @nestjs/config @nestjs/typeorm typeorm mysql2
```

A instalação foi concluída. Embora os alertas tenham aparecido nesse momento, o problema identificado não estava no `mysql2`: o `npm audit` verifica todas as dependências do projeto, inclusive as que já estavam instaladas.

## Causa identificada

O relatório investigado apontou esta cadeia de dependências:

```text
@nestjs/mau → inquirer → external-editor → tmp
```

O pacote `tmp` possuía vulnerabilidades relacionadas à criação de arquivos e diretórios temporários, envolvendo links simbólicos e caminhos que poderiam escapar do diretório esperado. O `@nestjs/mau` é uma ferramenta de deploy e não era necessário para o desenvolvimento local ou para conectar ao MySQL.

## Tentativa inicial

Foi executado `npm audit fix --force`. O comando alterou o `@nestjs/mau` de `^0.2.6` para `^0.0.6`, mas não resolveu o problema. Restaram quatro alertas: três de gravidade baixa e um de gravidade alta, relacionados à cadeia acima. A versão de `tmp` encontrada era `0.0.33`.

O uso de `--force` permite alterações fora das faixas de versões declaradas, podendo introduzir incompatibilidades. Por isso, não deve ser aplicado automaticamente sem analisar o relatório.

## Solução e resultado

Como o projeto não utilizava o deploy via Mau, removemos essa dependência:

```bash
npm uninstall @nestjs/mau
npm audit
npm run build
```

Na verificação realizada após a remoção, o npm informou **zero vulnerabilidades**, e o build do NestJS terminou com sucesso. O `mysql2` e o TypeORM foram mantidos no projeto.

Esse resultado corresponde à auditoria daquele momento; novas versões e novos avisos de segurança podem mudar relatórios futuros. Caso o projeto passe a usar Mau para deploy, sua dependência deverá ser reavaliada.

## Referências do diagnóstico

- [Aviso sobre links simbólicos no tmp](https://github.com/advisories/GHSA-52f5-9888-hmc6)
- [Aviso sobre caminhos no tmp](https://github.com/advisories/GHSA-ph9p-34f9-6g65)
- [Deploy com NestJS e Mau](https://docs.nestjs.com/deployment)
