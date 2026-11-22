# Relatórios e totais

Revisão de 28/10/2026: interface /relatorios disponível para Operacional/RH/ADM, com período, prestador, dez status, paginação e totais do conjunto completo. [Guia frontend](../../front/docs/relatorios.md). [Inventário da API](api-cobertura.md). Não houve mudança no contrato backend ou schema nesta entrega.

> Registros na lixeira são excluídos do relatório e dos totais por `excluida_em IS NULL`. Restaurar devolve a jornada como CANCELADO às consultas normais. Excluir definitivamente remove a jornada e seu histórico; veja [lixeira](jornadas-lixeira.md).

> Atualização de 24/10/2026: dupla aprovação implementada. A criação aguarda autorização de realização do ADM; entrada inicia a execução; pagamento exige outra decisão após conferência RH. Consulte o [fluxo completo](jornadas-aprovacoes.md) e aplique a migração no ambiente antes de executar os exemplos.

Implementa RF15 e RF16 com consultas REST JSON somente leitura. Não modifica
dados nem recalcula jornadas. Não exige novas tabelas. As duas rotas usam token
Bearer e permitem OPERACIONAL, RH e ADMINISTRADOR, seguindo o acesso atual às
consultas de jornadas. Não há filtro automático por autor.

## Filtros comuns

- `data_inicio` e `data_fim`: período inclusivo de `data_jornada`, não de criação
  ou pagamento. Aceita um limite só ou nenhum; início não pode ser posterior ao fim.
- `prestador_id`: string BIGINT positiva, sem zeros à esquerda.
- `status`: um dos dez estados de jornada (inclui pendência/autorização/rejeição da realização e CANCELADO); opcional. Nomes exatos em [aprovações](jornadas-aprovacoes.md).

Filtros podem ser combinados. Datas seguem YYYY-MM-DD. Valores inválidos, parâmetros
desconhecidos ou repetidos retornam 400. Filtros são parametrizados nas consultas SQL.
Cadastros inativos continuam aparecendo, preservando acesso aos dados históricos.

## GET /relatorios/jornadas

Relatório resumido com prestador, data, horas trabalhadas, valor por hora histórico,
valor calculado e status. Inclui paginação: `pagina` padrão 1 (máximo 1000000),
`limite` padrão 50 (máximo 100). Ordena por data da jornada e ID decrescentes.

```json
{
  "pagina": 1,
  "limite": 50,
  "tem_proxima": false,
  "itens": [
    {
      "id": "1",
      "prestador_id": "2",
      "prestador_nome": "Ana Silva",
      "data_jornada": "2026-09-28",
      "minutos_trabalhados": 420,
      "horas_trabalhadas": "07:00",
      "valor_hora": "25.50",
      "valor_calculado": "178.50",
      "status": "PAGO"
    }
  ]
}
```

IDs e valores monetários são strings. `horas_trabalhadas` é duração HH:MM, não
hora do relógio nem número decimal: pode ultrapassar 24 horas. Minutos e valores
ainda não calculados permanecem null; minutos zero aparecem como `"00:00"`.

O nome vem do cadastro atual do prestador (o SQL não guarda snapshot do nome).
Documento, telefone, e-mail e credenciais não são selecionados. A consulta usa
LEFT JOIN para não ocultar uma jornada caso haja inconsistência no vínculo.

`tem_proxima` informa se há mais registros; não há total de páginas nesta resposta.
Sem resultados, `itens` é `[]`. A paginação por offset pode refletir mudanças de
dados entre requisições; não é uma exportação congelada.

## GET /relatorios/totais

Retorna `geral` e `por_status`, com os dez status sempre presentes, mesmo zerados.
Cada grupo contém:

| Campo               | Significado                                |
| ------------------- | ------------------------------------------ |
| quantidade          | Número de jornadas                         |
| sem_calculo         | Jornadas cujo valor_calculado ainda é null |
| minutos_trabalhados | Soma dos minutos persistidos não nulos     |
| horas_trabalhadas   | Duração total HH:MM                        |
| valor_calculado     | Soma dos valores persistidos não nulos     |

**Contagens e minutos agregados também são strings**, para preservar somas que
ultrapassem a precisão de number no JavaScript. Valores monetários têm duas casas.
Grupos sem resultados retornam `"0"`, `"00:00"` e `"0.00"`, conforme o campo.

O banco agrega por status sem carregar todas as jornadas na memória. As somas
monetárias usam DECIMAL no MySQL e centavos BigInt na composição do total geral.
Não há arredondamento adicional nem recálculo de horas ou preços históricos.

O total geral inclui todos os status que correspondem aos filtros, inclusive
rejeitados. Portanto, **não representa automaticamente uma obrigação de pagamento**.
Use `status=AUTORIZADO` para valores autorizados ainda não pagos, ou `status=PAGO`
para pagamentos registrados. Com filtro de status, os demais grupos retornam zero.
Jornadas sem cálculo contribuem zero para a soma, mas são identificadas em `sem_calculo`.

Os totais abrangem todo o resultado filtrado, sem paginação. Enviar `pagina` ou
`limite` nessa rota retorna 400. Cada rota lê os dados no momento da requisição;
o relatório e os totais chamados separadamente podem refletir atualizações intermediárias.

## Exemplos e testes

Use `$headers` do [guia de autenticação](autenticacao.md):

```powershell
Invoke-RestMethod -Uri 'http://localhost:3000/relatorios/jornadas?data_inicio=2026-09-01&data_fim=2026-09-30&pagina=1&limite=50' -Headers $headers
Invoke-RestMethod -Uri 'http://localhost:3000/relatorios/totais?data_inicio=2026-09-01&data_fim=2026-09-30' -Headers $headers
Invoke-RestMethod -Uri 'http://localhost:3000/relatorios/totais?prestador_id=1&status=AUTORIZADO' -Headers $headers
```

Sucesso retorna 200; filtros inválidos 400; token ausente/inválido 401; perfil
não permitido 403. Prestador inexistente produz resultado vazio, não 404.

Execute `npm.cmd test -- src/relatorios`. Os testes usam HTTP, guard e service
reais com SQL simulado: verificam filtros, paginação, nulos, totais zerados e
precisão acima do limite de number. Há evidência histórica de execução das consultas no MySQL e integração de lixeira/fluxo com rollback, mas a reconciliação integral do relatório visual com uma massa conhecida ainda pertence à homologação. Nesta revisão o MySQL foi inspecionado somente por metadados. Não há exportação CSV/PDF nesta etapa.

Código em `src/relatorios`: controller recebe as consultas, pipes validam os
filtros e o service seleciona somente as colunas necessárias e agrega os valores.
