import { BadRequestException, Injectable } from '@nestjs/common';
import type { PipeTransform } from '@nestjs/common';
import { PERFIS } from './usuario.entity.js';
import type { Perfil } from './usuario.entity.js';

export interface CriarUsuarioDto {
  nome: string;
  email: string;
  senha: string;
  perfil: Perfil;
}
export interface AtualizarUsuarioDto {
  nome?: string;
  email?: string;
  senha?: string;
  perfil?: Perfil;
  ativo?: boolean;
}
export interface LoginDto {
  email: string;
  senha: string;
}
export type AtualizarContaDto = Pick<
  AtualizarUsuarioDto,
  'nome' | 'email' | 'senha'
> & {
  senhaAtual?: string;
};

function objeto(value: unknown, permitidos: string[]): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value))
    throw new BadRequestException('Envie um objeto JSON.');
  const body = value as Record<string, unknown>;
  if (Object.keys(body).some((key) => !permitidos.includes(key)))
    throw new BadRequestException('O corpo contém campos não permitidos.');
  return body;
}

export function validarEmail(value: unknown): string {
  if (
    typeof value !== 'string' ||
    value.trim().length > 180 ||
    !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.trim())
  ) {
    throw new BadRequestException(
      'Informe um e-mail válido com até 180 caracteres.',
    );
  }
  return value.trim().toLowerCase();
}

/** Não faz trim da senha: espaços fazem parte da credencial. */
export function validarSenha(value: unknown): string {
  if (
    typeof value !== 'string' ||
    Array.from(value).length < 8 ||
    Array.from(value).length > 128 ||
    !value.trim()
  ) {
    throw new BadRequestException(
      'Senha deve conter entre 8 e 128 caracteres e não pode conter somente espaços.',
    );
  }
  return value;
}

function validarNome(value: unknown): string {
  if (
    typeof value !== 'string' ||
    !value.trim() ||
    Array.from(value.trim()).length > 120
  )
    throw new BadRequestException('Nome deve conter entre 1 e 120 caracteres.');
  return value.trim();
}

function validarSenhaExistente(value: unknown): string {
  if (typeof value !== 'string' || !value || Array.from(value).length > 128)
    throw new BadRequestException(
      'Informe a senha atual com até 128 caracteres.',
    );
  return value;
}

export class ContaBodyPipe implements PipeTransform {
  transform(value: unknown): AtualizarContaDto {
    const body = objeto(value, ['nome', 'email', 'senha', 'senhaAtual']);
    const dto: AtualizarContaDto = {};
    if ('nome' in body) dto.nome = validarNome(body.nome);
    if ('email' in body) dto.email = validarEmail(body.email);
    if ('senha' in body) dto.senha = validarSenha(body.senha);
    if (!Object.keys(dto).length)
      throw new BadRequestException(
        'Informe ao menos um campo para atualizar.',
      );
    if (dto.email !== undefined || dto.senha !== undefined)
      dto.senhaAtual = validarSenhaExistente(body.senhaAtual);
    return dto;
  }
}

export class UsuarioBodyPipe implements PipeTransform {
  constructor(private readonly parcial = false) {}
  transform(value: unknown): CriarUsuarioDto | AtualizarUsuarioDto {
    const body = objeto(
      value,
      this.parcial
        ? ['nome', 'email', 'senha', 'perfil', 'ativo']
        : ['nome', 'email', 'senha', 'perfil'],
    );
    const dto: AtualizarUsuarioDto = {};
    if (!this.parcial || 'nome' in body) dto.nome = validarNome(body.nome);
    if (!this.parcial || 'email' in body) dto.email = validarEmail(body.email);
    if (!this.parcial || 'senha' in body) dto.senha = validarSenha(body.senha);
    if (!this.parcial || 'perfil' in body) {
      if (!PERFIS.includes(body.perfil as Perfil))
        throw new BadRequestException(
          'Perfil deve ser OPERACIONAL, RH ou ADMINISTRADOR.',
        );
      dto.perfil = body.perfil as Perfil;
    }
    if ('ativo' in body) {
      if (typeof body.ativo !== 'boolean')
        throw new BadRequestException('Ativo deve ser true ou false.');
      dto.ativo = body.ativo;
    }
    if (!Object.keys(dto).length)
      throw new BadRequestException(
        'Informe ao menos um campo para atualizar.',
      );
    return dto;
  }
}

export class LoginBodyPipe implements PipeTransform {
  transform(value: unknown): LoginDto {
    const body = objeto(value, ['email', 'senha']);
    const email = validarEmail(body.email);
    // Login limita o tamanho, sem impor uma política nova a senhas já cadastradas.
    if (
      typeof body.senha !== 'string' ||
      !body.senha ||
      Array.from(body.senha).length > 128
    )
      throw new BadRequestException('Informe a senha com até 128 caracteres.');
    return { email, senha: body.senha };
  }
}

@Injectable()
export class UsuarioIdPipe implements PipeTransform<string, string> {
  transform(value: string): string {
    if (!/^[1-9]\d{0,19}$/.test(value) || BigInt(value) > 18446744073709551615n)
      throw new BadRequestException(
        'ID do usuário deve ser um inteiro positivo válido.',
      );
    return value;
  }
}
