import type { EntityManager } from 'typeorm';
import { Usuario } from '../usuarios/usuario.entity.js';
import type { Jornada } from '../jornadas/jornada.entity.js';

export const AVISOS = {
  SAIDA: {
    perfil: 'RH',
    tipo: 'CONFERENCIA_PENDENTE',
    titulo: 'Jornada aguardando conferência',
    mensagem: 'A jornada foi encerrada e aguarda conferência do RH.',
    criador: false,
  },
  CONFERENCIA: {
    perfil: 'ADMINISTRADOR',
    tipo: 'PAGAMENTO_PENDENTE',
    titulo: 'Pagamento aguardando aprovação',
    mensagem: 'O RH conferiu a jornada. O ADM pode decidir sobre o pagamento.',
    criador: false,
  },
  AUTORIZACAO: {
    perfil: 'RH',
    tipo: 'PAGAMENTO_AUTORIZADO',
    titulo: 'Pagamento autorizado',
    mensagem: 'O ADM autorizou o pagamento da jornada.',
    criador: true,
  },
  REJEICAO: {
    perfil: 'RH',
    tipo: 'PAGAMENTO_REJEITADO',
    titulo: 'Pagamento rejeitado',
    mensagem: 'O ADM rejeitou o pagamento. Consulte os detalhes da jornada.',
    criador: true,
  },
  // Contratos preparados para a futura implementação da DEC-001.
  CRIACAO_PENDENTE_REALIZACAO: {
    perfil: 'ADMINISTRADOR',
    tipo: 'REALIZACAO_PENDENTE',
    titulo: 'Jornada aguardando autorização',
    mensagem: 'Uma jornada aguarda autorização do ADM para ser realizada.',
    criador: false,
  },
  AUTORIZACAO_REALIZACAO: {
    perfil: 'RH',
    tipo: 'REALIZACAO_AUTORIZADA',
    titulo: 'Realização autorizada',
    mensagem: 'O ADM autorizou a realização da jornada.',
    criador: true,
  },
  REJEICAO_REALIZACAO: {
    perfil: 'RH',
    tipo: 'REALIZACAO_REJEITADA',
    titulo: 'Realização rejeitada',
    mensagem: 'O ADM rejeitou a realização. Consulte os detalhes da jornada.',
    criador: true,
  },
} as const;

export function destinatarios(usuarios: Usuario[], autorId: string) {
  return [
    ...new Set(
      usuarios.filter((u) => u.ativo && u.id !== autorId).map((u) => u.id),
    ),
  ];
}

/** Aviso + fila na mesma transação da jornada. Nenhuma chamada de rede aqui. */
export async function avisarJornada(
  manager: EntityManager,
  jornada: Jornada,
  acao: string,
  autorId: string,
) {
  if (!Object.hasOwn(AVISOS, acao)) return;
  const aviso = AVISOS[acao as keyof typeof AVISOS];
  const where = [
    { ativo: true, perfil: aviso.perfil },
    ...(aviso.criador && jornada.criada_por
      ? [{ ativo: true, id: jornada.criada_por }]
      : []),
  ];
  const usuarios = await manager.find(Usuario, { where });
  for (const usuarioId of destinatarios(usuarios, autorId)) {
    const result: { insertId: string | number } = await manager.query(
      'INSERT INTO notificacoes (usuario_id,jornada_id,tipo,titulo,mensagem) VALUES (?,?,?,?,?)',
      [usuarioId, jornada.id, aviso.tipo, aviso.titulo, aviso.mensagem],
    );
    await manager.query(
      `INSERT INTO entregas_push (notificacao_id,dispositivo_id)
      SELECT ?,id FROM dispositivos_notificacao WHERE usuario_id=? AND ativo=1`,
      [String(result.insertId), usuarioId],
    );
  }
}
