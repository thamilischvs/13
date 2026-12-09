import test from 'node:test';
import assert from 'node:assert/strict';
import {
  INSS_CEILING,
  calculateAvos,
  calculateINSSBreakdown,
  calculateINSSWithOtherJob,
  calculateIRRF,
  simulate13thSalary,
} from '../js/tax-engine.js';

test('INSS progressivo respeita todas as 4 faixas e o teto de 2026', () => {
  const faixa1 = calculateINSSBreakdown(1621.0);
  assert.equal(faixa1.total, 121.58);
  assert.equal(faixa1.capped, false);

  const teto = calculateINSSBreakdown(INSS_CEILING);
  assert.equal(teto.total, 988.09);
  assert.equal(teto.capped, true);

  const acimaTeto = calculateINSSBreakdown(20000);
  assert.equal(acimaTeto.total, teto.total);
});

test('INSS com segundo vínculo respeita o teto único e calcula economia', () => {
  const res = calculateINSSWithOtherJob(6000, 5000);
  const combined = calculateINSSBreakdown(11000).total;
  const other = calculateINSSBreakdown(5000).total;
  assert.equal(res.total, Number((combined - other).toFixed(2)));
  assert.equal(res.capped, true);
  assert.ok(res.ceilingSaved > 0);
});

test('IRRF aplica isenção total da Lei 15.270/2025 até R$ 5.000,00', () => {
  const inss = calculateINSSBreakdown(5000).total;
  const ir = calculateIRRF({ bruto: 5000, inss });
  assert.equal(ir.valor, 0);
  assert.equal(ir.enquadramentoLei15270, 'exempt');
  assert.ok(ir.reducaoLei15270 > 0);
});

test('IRRF aplica redução gradual da Lei 15.270/2025 entre R$ 5.000,01 e R$ 7.350,00', () => {
  const bruto = 6200;
  const inss = calculateINSSBreakdown(bruto).total;
  const ir = calculateIRRF({ bruto, inss });
  assert.equal(ir.enquadramentoLei15270, 'gradual');
  assert.ok(ir.reducaoLei15270 > 0);
  assert.ok(ir.valor < ir.impostoTabela);
});

test('IRRF escolhe automaticamente entre desconto simplificado e deduções legais', () => {
  // Sem dependentes e salário moderado: desconto simplificado (R$ 607,20) vence INSS menor
  const inssBaixo = calculateINSSBreakdown(3000).total;
  const irSimpl = calculateIRRF({ bruto: 3000, inss: inssBaixo });
  assert.equal(irSimpl.usaSimplificado, true);

  // Salário alto com dependentes e PGBL: deduções legais vencem R$ 607,20
  const inssAlto = calculateINSSBreakdown(11500).total;
  const irLegal = calculateIRRF({
    bruto: 11500,
    inss: inssAlto,
    dependentes: 2,
    pgbl: 1200,
  });
  assert.equal(irLegal.usaSimplificado, false);
  assert.equal(irLegal.pgblDedutivel, 1200);
});

test('PGBL respeita limite dedutível de 12% do 13º bruto', () => {
  const inss = calculateINSSBreakdown(10000).total;
  const ir = calculateIRRF({ bruto: 10000, inss, pgbl: 2500 });
  assert.equal(ir.pgblDedutivel, 1200);
});

test('Cálculo de avos aplica regra CLT de 15 dias e desconta faltas', () => {
  // Admitido em 17/03/2026: março tem 31-17+1 = 15 dias -> conta março (10 avos até dez)
  const res15 = calculateAvos({
    admissao: '2026-03-17',
    ate: 'fim',
    referenceDate: new Date(2026, 10, 15),
  });
  assert.equal(res15.avos, 10);

  // Admitido em 18/03/2026: março tem 14 dias -> não conta março (9 avos até dez)
  const res14 = calculateAvos({
    admissao: '2026-03-18',
    ate: 'fim',
    referenceDate: new Date(2026, 10, 15),
  });
  assert.equal(res14.avos, 9);

  // Com 2 meses de faltas injustificadas -> 7 avos
  const resFaltas = calculateAvos({
    admissao: '2026-03-18',
    ate: 'fim',
    faltas: 2,
    referenceDate: new Date(2026, 10, 15),
  });
  assert.equal(resFaltas.avos, 7);
});

test('Simulação completa reconcilia 1ª parcela, 2ª parcela e valor líquido', () => {
  const sim = simulate13thSalary(
    {
      salario: 5800,
      fixos: 400,
      admissao: '2025-01-10',
      ate: 'fim',
      extras: 2400,
      dependentes: 1,
    },
    new Date(2026, 10, 1)
  );

  assert.equal(sim.meses, 12);
  assert.equal(sim.baseProp, 6200);
  assert.equal(sim.variaveis, 200);
  assert.equal(sim.bruto, 6400);
  assert.equal(sim.primeira, 3100);
  assert.equal(
    Number((sim.primeira + sim.segunda).toFixed(2)),
    sim.liquido
  );
  assert.equal(
    Number((sim.bruto - sim.descontos).toFixed(2)),
    sim.liquido
  );
});
