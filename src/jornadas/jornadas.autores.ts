import { In } from 'typeorm';
import type { DataSource } from 'typeorm';
import { Usuario } from '../usuarios/usuario.entity.js';
import { HistoricoJornada } from './historico-jornada.entity.js';

const CAMPOS_USUARIO = [
  'criada_por',
  'realizacao_decidida_por',
  'conferida_por',
  'decidida_por',
  'paga_por',
  'excluida_por',
];

export async function buscarAutores(banco: DataSource, ids: (string | null)[]) {
  const unicos = [...new Set(ids.filter((id): id is string => !!id))];
  const autores = new Map<string, Pick<Usuario, 'nome' | 'perfil'>>();
  if (unicos.length === 0) return autores;
  const usuarios = await banco.getRepository(Usuario).find({
    where: { id: In(unicos) },
    select: { id: true, nome: true, perfil: true },
  });
  for (const { id, nome, perfil } of usuarios)
    autores.set(id, { nome, perfil });
  return autores;
}

export async function carregarHistorico(banco: DataSource, id: string) {
  const registros = await banco.getRepository(HistoricoJornada).find({
    where: { jornada_id: id },
    order: { criado_em: 'ASC', id: 'ASC' },
  });
  const referencias = registros.map((item) => {
    const ids = new Set<string>();
    for (const dados of [item.dados_anteriores, item.dados_novos]) {
      for (const campo of CAMPOS_USUARIO) {
        const valor = dados?.[campo];
        if (typeof valor === 'string' || typeof valor === 'number')
          ids.add(String(valor));
      }
    }
    return { item, ids };
  });
  const autores = await buscarAutores(
    banco,
    referencias.flatMap(({ item, ids }) => [item.usuario_id, ...ids]),
  );
  return referencias.map(({ item, ids }) => {
    const usuarios_referenciados = Object.fromEntries(
      [...ids].map((usuarioId) => [usuarioId, autores.get(usuarioId) ?? null]),
    );
    return Object.assign({}, item, {
      autor: autores.get(item.usuario_id) ?? null,
      usuarios_referenciados,
    });
  });
}
