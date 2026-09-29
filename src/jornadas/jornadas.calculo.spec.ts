import { calcularJornada } from './jornadas.calculo.js';
import type { DadosCalculoJornada } from './jornadas.calculo.js';

const data = (hora: string) => new Date(`2026-09-28T${hora}:00Z`);
const base: DadosCalculoJornada = {
  entrada_em: data('08:00'),
  saida_em: data('16:00'),
  inicio_intervalo_em: null,
  fim_intervalo_em: null,
  valor_hora: '25.50',
};

describe('Cálculo de jornadas', () => {
  it('calcula oito horas sem intervalo', () => {
    expect(calcularJornada(base)).toEqual({
      minutos_trabalhados: 480,
      valor_calculado: '204.00',
    });
  });
  it('desconta o intervalo concluído', () => {
    expect(
      calcularJornada({
        ...base,
        inicio_intervalo_em: data('12:00'),
        fim_intervalo_em: data('13:00'),
      }),
    ).toEqual({ minutos_trabalhados: 420, valor_calculado: '178.50' });
  });
  it('calcula jornada e intervalo que atravessam meia-noite', () => {
    expect(
      calcularJornada({
        ...base,
        entrada_em: data('22:00'),
        inicio_intervalo_em: data('23:30'),
        fim_intervalo_em: new Date('2026-09-29T00:30:00Z'),
        saida_em: new Date('2026-09-29T06:00:00Z'),
      }),
    ).toEqual({ minutos_trabalhados: 420, valor_calculado: '178.50' });
  });
  it('desconta segundos do intervalo antes de truncar os minutos do saldo', () => {
    expect(
      calcularJornada({
        ...base,
        saida_em: new Date('2026-09-28T09:00:10Z'),
        inicio_intervalo_em: data('08:20'),
        fim_intervalo_em: new Date('2026-09-28T08:20:20Z'),
      }),
    ).toEqual({ minutos_trabalhados: 59, valor_calculado: '25.08' });
  });
  it('saldo menor que um minuto produz zero minutos e zero reais', () => {
    expect(
      calcularJornada({ ...base, saida_em: new Date('2026-09-28T08:00:59Z') }),
    ).toEqual({ minutos_trabalhados: 0, valor_calculado: '0.00' });
  });
  it.each([
    ['0.30', '0.01'],
    ['0.29', '0.00'],
    ['25.50', '0.43'],
    ['100.00', '1.67'],
  ])(
    'arredonda um minuto com valor/hora %s para %s',
    (valor_hora, esperado) => {
      expect(
        calcularJornada({ ...base, saida_em: data('08:01'), valor_hora })
          .valor_calculado,
      ).toBe(esperado);
    },
  );
  it('preserva centavos próximos do limite de DECIMAL(12,2)', () => {
    expect(
      calcularJornada({
        ...base,
        valor_hora: '99999999.99',
        saida_em: new Date(base.entrada_em!.getTime() + 6000 * 60000),
      }),
    ).toEqual({ minutos_trabalhados: 6000, valor_calculado: '9999999999.00' });
  });
  it('rejeita valor calculado que excede a coluna monetária', () => {
    expect(() =>
      calcularJornada({
        ...base,
        valor_hora: '99999999.99',
        saida_em: new Date(base.entrada_em!.getTime() + 6001 * 60000),
      }),
    ).toThrow('limite');
  });
  it.each([
    { entrada_em: null },
    { saida_em: null },
    { saida_em: new Date('invalida') },
    { saida_em: data('08:00') },
    { saida_em: data('07:00') },
    { inicio_intervalo_em: data('12:00') },
    { fim_intervalo_em: data('13:00') },
    { inicio_intervalo_em: data('12:00'), fim_intervalo_em: data('12:00') },
    { inicio_intervalo_em: data('07:00'), fim_intervalo_em: data('09:00') },
    { inicio_intervalo_em: data('12:00'), fim_intervalo_em: data('17:00') },
    { inicio_intervalo_em: data('12:00'), fim_intervalo_em: data('16:00') },
    { valor_hora: '0.00' },
    { valor_hora: '-1.00' },
    { valor_hora: '25,50' },
  ])('rejeita dados inconsistentes %j', (campos) => {
    expect(() => calcularJornada({ ...base, ...campos })).toThrow();
  });
});
