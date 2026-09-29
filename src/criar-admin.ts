import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { DataSource } from 'typeorm';
import { AppModule } from './app.module.js';
import { Usuario } from './usuarios/usuario.entity.js';
import { UsuarioBodyPipe } from './usuarios/usuarios.validation.js';
import type { CriarUsuarioDto } from './usuarios/usuarios.validation.js';
import { SenhasService } from './auth/senhas.service.js';

/** Bootstrap local, sem senha padrão ou rota HTTP pública; somente banco sem usuários. */
async function criarAdministrador() {
  const dto = new UsuarioBodyPipe().transform({
    nome: process.env.BOOTSTRAP_ADMIN_NOME,
    email: process.env.BOOTSTRAP_ADMIN_EMAIL,
    senha: process.env.BOOTSTRAP_ADMIN_SENHA,
    perfil: 'ADMINISTRADOR',
  }) as CriarUsuarioDto;
  const app = await NestFactory.createApplicationContext(AppModule, {
    logger: false,
    abortOnError: false,
  });
  const runner = app.get(DataSource).createQueryRunner();
  let bloqueado = false;
  try {
    await runner.connect();
    // Lock nomeado usa a mesma conexão para impedir dois bootstraps simultâneos.
    const rows: { adquirido: number }[] = await runner.query(
      "SELECT GET_LOCK('pontoxtra:primeiro-admin', 5) AS adquirido",
    );
    if (rows[0]?.adquirido !== 1)
      throw new Error('Outro bootstrap está em andamento.');
    bloqueado = true;
    const repo = runner.manager.getRepository(Usuario);
    if ((await repo.count()) !== 0)
      throw new Error(
        'Já existem usuários; use a API autenticada para gerenciar contas.',
      );
    const senha_hash = await app.get(SenhasService).gerar(dto.senha);
    await repo.save(
      repo.create({
        nome: dto.nome,
        email: dto.email,
        perfil: dto.perfil,
        senha_hash,
        ativo: true,
      }),
    );
    console.log('Administrador inicial criado. Faça login pela API.');
  } finally {
    try {
      if (bloqueado)
        await runner.query("SELECT RELEASE_LOCK('pontoxtra:primeiro-admin')");
    } finally {
      await runner.release();
      await app.close();
    }
  }
}

try {
  await criarAdministrador();
} catch {
  // Não imprime exceções de SQL, que podem incluir dados de credenciais.
  console.error(
    'Não foi possível criar o administrador. Confira as variáveis BOOTSTRAP_ADMIN_*, a conexão e se a tabela usuarios está vazia.',
  );
  process.exitCode = 1;
}
