import { ConflictException } from '@nestjs/common';

export interface DadosCalculoJornada {
  entrada_em: Date | null;
  inicio_intervalo_em: Date | null;
  fim_intervalo_em: Date | null;
  saida_em: Date | null;
  valor_hora: string;
}

/** Validação explícita evita que datas inválidas produzam NaN no cálculo. */
export function instante(data: Date | null): number {
  if (!(data instanceof Date) || !Number.isFinite(data.getTime())) {
    throw new ConflictException('Jornada contém horário ausente ou inválido.');
  }
  return data.getTime();
}

/**
 * RN09/RN11/RN12: desconta o intervalo antes de converter o saldo em minutos.
 * Calcula dinheiro em centavos com BigInt e arredonda metade para cima na divisão
 * por 60, evitando erros de ponto flutuante. Não acessa banco nem relógio.
 */
export function calcularJornada(dados: DadosCalculoJornada) {
  const entrada = instante(dados.entrada_em);
  const saida = instante(dados.saida_em);
  if (saida <= entrada)
    throw new ConflictException('Saída deve ser posterior à entrada.');
  let intervalo = 0;
  if (dados.inicio_intervalo_em !== null || dados.fim_intervalo_em !== null) {
    const inicio = instante(dados.inicio_intervalo_em);
    const fim = instante(dados.fim_intervalo_em);
    if (inicio < entrada || fim <= inicio || saida <= fim) {
      throw new ConflictException(
        'Intervalo deve estar concluído e contido na jornada, antes da saída.',
      );
    }
    intervalo = fim - inicio;
  }
  const saldo = saida - entrada - intervalo;
  if (saldo < 0)
    throw new ConflictException('Tempo trabalhado não pode ser negativo.');
  const minutos = Math.floor(saldo / 60000);
  if (minutos > 4294967295)
    throw new ConflictException('Tempo trabalhado excede o limite do banco.');
  if (!/^(0|[1-9]\d{0,7})\.\d{2}$/.test(dados.valor_hora)) {
    throw new ConflictException('Valor por hora histórico inválido.');
  }
  const centavosHora = BigInt(dados.valor_hora.replace('.', ''));
  if (centavosHora <= 0n)
    throw new ConflictException('Valor por hora deve ser maior que zero.');
  const centavos = (BigInt(minutos) * centavosHora + 30n) / 60n;
  if (centavos > 999999999999n)
    throw new ConflictException('Valor calculado excede o limite do banco.');
  return {
    minutos_trabalhados: minutos,
    valor_calculado: `${centavos / 100n}.${String(centavos % 100n).padStart(2, '0')}`,
  };
}
