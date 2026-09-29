import { SetMetadata } from '@nestjs/common';
import type { Request } from 'express';
import type { Perfil, usuarioPublico } from '../usuarios/usuario.entity.js';

export const PUBLICA = 'pontoxtra:publica';
export const PERFIS_PERMITIDOS = 'pontoxtra:perfis';
export const Publica = () => SetMetadata(PUBLICA, true);
export const Perfis = (...perfis: Perfil[]) =>
  SetMetadata(PERFIS_PERMITIDOS, perfis);
export interface RequestAutenticada extends Request {
  usuario: ReturnType<typeof usuarioPublico>;
  token: string;
}
