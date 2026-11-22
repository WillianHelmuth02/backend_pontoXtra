# Notificações do PontoXtra

> Revisão de 28/10/2026: suporte frontend atual em Expo SDK 58; banco inspecionado com as três tabelas de notificações e FKs. Avisos das duas aprovações implementados. Não há console administrativo de entregas; worker é interno. Push em aparelho continua sem homologação. [Estado vigente](../../Memoria_Projeto/02_ESTADO_ATUAL.md).

Entrega de 23/10/2026: avisos internos e suporte Android a Expo Push. Atualização de 24/10/2026: [duas aprovações implementadas](jornadas-aprovacoes.md), com avisos também na criação pendente e na decisão de realização.

## Eventos conectados

| Evento confirmado | Destinatários ativos | Aviso |
| --- | --- | --- |
| Criação pendente de realização | ADM | Autorização para realização pendente |
| Autorização/rejeição de realização | RH e criador | Decisão sobre realização |
| Saída da jornada | RH | Conferência pendente |
| Conferência do RH | ADM | Aprovação de pagamento pendente |
| Autorização/rejeição de pagamento | RH e criador | Decisão de pagamento |

O autor da ação é excluído; destinatários são deduplicados. Criador é o usuário do sistema, não o prestador sem conta. Cada aviso é gerado somente quando sua operação é confirmada na transação da jornada; a aprovação de realização não gera aviso de pagamento aprovado.

## API autenticada

- GET /notificacoes: itens mais recentes (50), nao_lidas e proximo. GET /notificacoes?antes=ID carrega a página anterior.
- PATCH /notificacoes/:id/lida: leitura idempotente do próprio destinatário.
- POST /notificacoes/dispositivo: corpo token + plataforma (android ou ios), até dez tokens ativos por usuário. Um token é associado a uma conta por vez.
- DELETE /notificacoes/dispositivo: mesmo corpo; desativa somente associação da conta autenticada.

Identidade vem da sessão e não é aceita no corpo. Avisos de jornadas na lixeira ficam fora da consulta e contagem. A FK notificacoes → jornadas apaga os avisos ao purgar a jornada; FK entregas_push → notificacoes apaga as entregas correspondentes. Cadastro compartilhado de dispositivo permanece. Avisos já exibidos pelo sistema operacional não podem ser recolhidos pelo DELETE do banco.

## Persistência e envio

Aviso e entrega são gravados na mesma transação do evento de jornada. Se a gravação falhar, a operação é revertida; chamadas à Expo acontecem fora da transação. Não existe endpoint público de envio arbitrário.

Worker opt-in verifica uma entrega a cada 15 segundos. Lease de dois minutos e SKIP LOCKED permitem recuperação após reinício; requer MySQL compatível com SKIP LOCKED. Pendências já superadas, jornadas na lixeira, usuários inativos e dispositivos desativados/reassociados não são enviados. Mensagens de decisão anteriores permanecem como avisos históricos.

Ticket da Expo significa aceitação pela Expo. Worker consulta recibo após 15 minutos; recibo confirma processamento pelo provedor, não leitura pelo usuário ou recebimento garantido no aparelho. Recibo ausente é consultado por até 24 ciclos adicionais. Falhas de rede têm até três tentativas com espera crescente. Um envio aceito cuja resposta se perdeu pode ser repetido; não há garantia de entrega única. Token DeviceNotRegistered é desativado. Não registrar tokens ou respostas brutas nos logs.

## Preparar um ambiente

1. No backend: npm run db:notificacoes para inspeção; npm run db:notificacoes -- --apply para criar tabelas ausentes. DDL tem commit implícito; não recria tabelas existentes. Nunca executar BD/pontoxtra.sql como migração de uma base existente.
2. Frontend já aponta android.googleServicesFile para ./google-services.json, tem expo-notifications e plugin. O arquivo local foi conferido quanto a projeto pontoxtra e pacote com.pontoxtra.mobile, sem imprimir suas chaves.
3. Configurar EXPO_PUBLIC_API_URL com endereço acessível ao aparelho. localhost no celular aponta para o próprio celular. Preferir HTTPS no ambiente publicado.
4. Criar assinatura e APK: na pasta front, npx eas-cli@latest build --platform android --profile preview. Esse comando inicia build remoto e pode consumir a cota da conta; não foi executado nesta entrega. EAS pode gerar a keystore quando solicitado. O perfil preview usa distribuição interna; não publica na Play Store. Não usar development antes de configurar expo-dev-client.
5. Após preparar o ambiente, definir PUSH_NOTIFICATIONS_ENABLED=true no backend e reiniciá-lo. Sem essa variável o worker fica desativado, mas avisos internos continuam sendo gerados. EXPO_PUSH_ACCESS_TOKEN é opcional se a segurança adicional do serviço Expo estiver habilitada; nunca colocá-lo no frontend.
6. Instalar APK, fazer login, abrir Notificações e tocar Ativar avisos neste celular. Permissão já concedida é reutilizada no próximo login. Logout desassocia o token antes de revogar a sessão. Falha de rede permite nova tentativa de logout.

O registro push representa a conta no dispositivo e pode sobreviver à expiração da sessão; isso permite avisos com o app fechado. Logout explícito desativa o registro. Ao trocar de usuário, o mesmo token passa a pertencer à nova conta e entregas antigas são descartadas. O conteúdo do push é genérico; dados detalhados exigem sessão. iOS tem suporte no contrato, mas credenciais APNs e build iOS não foram configurados nem homologados.

## Homologação restante

Usar contas/aparelhos de teste para Operacional, RH e ADM. Encerrar jornada, conferir e aprovar/rejeitar: verificar destinatários, contador, leitura, abertura da jornada pelo push, foreground, background e abertura a partir do app fechado. Testar também logout, troca de conta, ausência de permissão e rede indisponível. Não usar Expo Go Android para push remoto no SDK 57. Não confundir app fechado com Forçar parada, que pode impedir a entrega.

Validação automatizada: suíte backend inclui HTTP com guard real e banco simulado; worker usa fetch simulado. db:test-notificacoes usa MySQL real com fixtures em transação e rollback, sem envio push. Frontend scripts/test-push.cjs usa SDK simulado. Nenhum deles comprova recebimento físico.

Fontes oficiais: [Expo SDK 57 Notifications](https://docs.expo.dev/versions/v57.0.0/sdk/notifications/), [envio, tickets e recibos](https://docs.expo.dev/push-notifications/sending-notifications/), [credenciais FCM V1](https://docs.expo.dev/push-notifications/fcm-credentials/).

## Homologação inicial em aparelho — 28/10/2026

Worker habilitado no .env local; envio aceito pela Expo, usuário confirmou recebimento nativo com som ou vibração em um aparelho/evento. Código existente e APK instalado atenderam ao caso. Continuam pendentes demais cenários de aparelhos/perfis/estados e troca de conta. Ver ../../Memoria_Projeto/08_ANDROID_REDE_LOCAL.md.

