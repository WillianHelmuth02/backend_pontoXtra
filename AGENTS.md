# Contexto compartilhado do PontoXtra

Revisão de 28/10/2026: docs/api-cobertura.md relaciona as rotas com as telas; os módulos principais já têm frontend. ../BD/DICIONARIO_ATUAL.md registra onze tabelas inspecionadas sem escrita. Tabelas internas de histórico/fila/migração não são CRUDs públicos faltantes.

Antes de trabalhar no backend, leia `../AGENTS.md` e `../Memoria_Projeto/README.md`.

Leia especialmente `../Memoria_Projeto/decisoes/DEC-001-DUPLA-APROVACAO.md`: há duas aprovações distintas do ADM, uma para a realização antes da entrada e outra para pagamento após encerramento e conferência do RH. A regra está aceita, mas a implementação deve ser verificada em `../Memoria_Projeto/02_ESTADO_ATUAL.md` e no código.

Ao mudar comportamento, atualize a memória compartilhada e a documentação técnica. Diferencie requisitos, propostas e funcionalidades entregues. Preserve decisões e auditoria existentes ao preparar migrações.

Este diretório é um repositório independente. Se a raiz compartilhada não estiver disponível, registre a ausência e consulte a especificação antes de assumir que a autorização única existente é o fluxo vigente.
