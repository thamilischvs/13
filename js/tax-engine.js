/**
 * Motor de Cálculo Trabalhista — 13º Salário CLT (Tabelas 2026 + Lei 15.270/2025)
 * Funções puras e determinísticas para fácil auditoria, manutenção e testes automatizados.
 */

export const TAX_YEAR = 2026;

/** Faixas progressivas do INSS 2026: [tetoFaixa, aliquota] */
export const INSS_BRACKETS = [
  { label: '1ª faixa', min: 0, max: 1621.0, rate: 0.075 },
  { label: '2ª faixa', min: 1621.0, max: 2902.84, rate: 0.09 },
  { label: '3ª faixa', min: 2902.84, max: 4354.27, rate: 0.12 },
  { label: '4ª faixa', min: 4354.27, max: 8475.55, rate: 0.14 },
];

export const INSS_CEILING = INSS_BRACKETS[INSS_BRACKETS.length - 1].max;

/** Tabela progressiva mensal do IRRF 2026 (aplicada separadamente ao 13º salário) */
export const IRRF_BRACKETS = [
  { label: 'Isento', min: 0, max: 2428.8, rate: 0, deduction: 0 },
  { label: '7,5%', min: 2428.8, max: 2826.65, rate: 0.075, deduction: 182.16 },
  { label: '15,0%', min: 2826.65, max: 3751.05, rate: 0.15, deduction: 394.0 },
  { label: '22,5%', min: 3751.05, max: 4664.68, rate: 0.225, deduction: 675.49 },
  { label: '27,5%', min: 4664.68, max: Infinity, rate: 0.275, deduction: 908.73 },
];

export const DEPENDENT_DEDUCTION = 189.59;
export const SIMPLIFIED_DISCOUNT = 607.2;
export const LEI_15270_EXEMPTION_LIMIT = 5000.0;
export const LEI_15270_REDUCTION_LIMIT = 7350.0;
export const LEI_15270_CONST = 978.62;
export const LEI_15270_FACTOR = 0.133145;
export const PGBL_MAX_RATE = 0.12;

export const MONTH_LABELS = [
  'Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun',
  'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez',
];

export const SCENARIO_PRESETS = [
  {
    id: 'isento',
    name: 'Faixa isenta (Lei 15.270)',
    subtitle: 'R$ 3.500 · 12/12 avos',
    values: {
      salario: '3500',
      fixos: '0',
      admissao: '2024-03-01',
      ate: 'fim',
      faltas: '0',
      extras: '1200',
      comissoes: '0',
      noturno: '0',
      outrosVar: '0',
      dependentes: '0',
      outroVinculo: '0',
      pensaoFixa: '0',
      pensaoPct: '0',
      pgbl: '0',
      outros: '0',
      primeiraReal: '',
    },
  },
  {
    id: 'reducao',
    name: 'Redução gradual (Lei 15.270)',
    subtitle: 'R$ 6.200 · com variáveis',
    values: {
      salario: '5800',
      fixos: '400',
      admissao: '2025-02-10',
      ate: 'fim',
      faltas: '0',
      extras: '2400',
      comissoes: '1800',
      noturno: '0',
      outrosVar: '0',
      dependentes: '1',
      outroVinculo: '0',
      pensaoFixa: '0',
      pensaoPct: '0',
      pgbl: '0',
      outros: '0',
      primeiraReal: '',
    },
  },
  {
    id: 'teto',
    name: 'Teto do INSS + PGBL',
    subtitle: 'R$ 11.500 · deduções legais',
    values: {
      salario: '11500',
      fixos: '0',
      admissao: '2023-08-15',
      ate: 'fim',
      faltas: '0',
      extras: '0',
      comissoes: '6000',
      noturno: '0',
      outrosVar: '0',
      dependentes: '2',
      outroVinculo: '0',
      pensaoFixa: '0',
      pensaoPct: '0',
      pgbl: '1200',
      outros: '250',
      primeiraReal: '',
    },
  },
];

export function round2(value) {
  const num = Number(value || 0);
  if (!Number.isFinite(num) || num === 0) return 0;
  return Math.round(num * 100 + Math.sign(num) * 1e-9) / 100;
}

export function clampNonNegative(value) {
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
}

export function daysInMonth(year, month) {
  return new Date(year, month, 0).getDate();
}

export function formatBRL(value) {
  return Number(value || 0).toLocaleString('pt-BR', {
    style: 'currency',
    currency: 'BRL',
  });
}

export function formatPercent(value, decimals = 1) {
  return `${Number(value || 0).toLocaleString('pt-BR', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  })}%`;
}

/**
 * Calcula INSS progressivo e retorna o detalhamento faixa a faixa.
 */
export function calculateINSSBreakdown(base) {
  const safeBase = clampNonNegative(base);
  const slices = INSS_BRACKETS.map((bracket) => {
    const taxableSlice =
      safeBase > bracket.min
        ? Math.max(0, Math.min(safeBase, bracket.max) - bracket.min)
        : 0;
    const tax = taxableSlice * bracket.rate;
    return {
      ...bracket,
      taxableSlice: round2(taxableSlice),
      tax: round2(tax),
      rawTax: tax,
      active: taxableSlice > 0,
    };
  });

  const rawTotal = slices.reduce((sum, item) => sum + item.rawTax, 0);
  const total = round2(rawTotal);

  return {
    base: round2(safeBase),
    capped: safeBase >= INSS_CEILING,
    total,
    effectiveRate: safeBase > 0 ? round2((total / safeBase) * 100) : 0,
    slices,
  };
}

/**
 * Calcula INSS considerando eventual segundo vínculo empregatício (respeitando teto único).
 */
export function calculateINSSWithOtherJob(bruto, outroVinculo = 0) {
  const safeBruto = clampNonNegative(bruto);
  const safeOutro = clampNonNegative(outroVinculo);

  if (safeOutro <= 0) {
    return {
      ...calculateINSSBreakdown(safeBruto),
      otherJobConsidered: 0,
      ceilingSaved: 0,
    };
  }

  const combined = calculateINSSBreakdown(safeBruto + safeOutro);
  const otherOnly = calculateINSSBreakdown(safeOutro);
  const solo = calculateINSSBreakdown(safeBruto);
  const total = Math.max(0, round2(combined.total - otherOnly.total));

  const slices = combined.slices.map((slice, idx) => {
    const otherSlice = otherOnly.slices[idx];
    const diffBase = Math.max(0, round2(slice.taxableSlice - otherSlice.taxableSlice));
    const diffTax = Math.max(0, round2(slice.rawTax - otherSlice.rawTax));
    return {
      ...slice,
      taxableSlice: diffBase,
      tax: diffTax,
      active: diffBase > 0,
    };
  });

  return {
    base: round2(safeBruto),
    capped: safeBruto + safeOutro >= INSS_CEILING,
    total,
    effectiveRate: safeBruto > 0 ? round2((total / safeBruto) * 100) : 0,
    slices,
    otherJobConsidered: round2(safeOutro),
    ceilingSaved: Math.max(0, round2(solo.total - total)),
  };
}

/**
 * Retorna a faixa e o imposto bruto pela tabela progressiva do IRRF.
 */
export function calculateIRRFTable(base) {
  const safeBase = clampNonNegative(base);
  const bracket =
    IRRF_BRACKETS.find((item) => safeBase <= item.max) ||
    IRRF_BRACKETS[IRRF_BRACKETS.length - 1];
  const rawTax = Math.max(0, safeBase * bracket.rate - bracket.deduction);

  return {
    bracket,
    taxBeforeReduction: round2(rawTax),
    rawTaxBeforeReduction: rawTax,
  };
}

/**
 * Calcula IRRF sobre o 13º escolhendo automaticamente o método mais vantajoso
 * (Deduções Legais vs. Desconto Simplificado) e aplicando a Lei 15.270/2025.
 */
export function calculateIRRF({ bruto, inss, dependentes = 0, pensao = 0, pgbl = 0 }) {
  const safeBruto = clampNonNegative(bruto);
  if (safeBruto <= 0) {
    return {
      valor: 0,
      base: 0,
      baseLegal: 0,
      baseSimplificada: 0,
      deducoesLegaisTotal: 0,
      pgblDedutivel: 0,
      dependentesDedutivel: 0,
      impostoTabela: 0,
      reducaoLei15270: 0,
      economiaMetodo: 0,
      aliquotaNominal: 0,
      parcelaDeduzir: 0,
      aliquotaEfetiva: 0,
      faixaLabel: 'Isento',
      metodo: 'Sem incidência',
      usaSimplificado: false,
      enquadramentoLei15270: 'none',
    };
  }

  const depCount = Math.floor(clampNonNegative(dependentes));
  const dependentesDedutivel = round2(depCount * DEPENDENT_DEDUCTION);
  const pgblDedutivel = round2(Math.min(clampNonNegative(pgbl), safeBruto * PGBL_MAX_RATE));
  const safePensao = clampNonNegative(pensao);
  const safeInss = clampNonNegative(inss);

  const deducoesLegaisTotal = round2(
    safeInss + dependentesDedutivel + safePensao + pgblDedutivel
  );

  const baseLegal = Math.max(0, safeBruto - deducoesLegaisTotal);
  const baseSimplificada = Math.max(0, safeBruto - SIMPLIFIED_DISCOUNT);

  const usaSimplificado = baseSimplificada < baseLegal;
  const base = usaSimplificado ? baseSimplificada : baseLegal;

  const tableChosen = calculateIRRFTable(base);
  const tableAlt = calculateIRRFTable(usaSimplificado ? baseLegal : baseSimplificada);
  const impostoBruto = tableChosen.rawTaxBeforeReduction;

  let reducao = 0;
  let enquadramentoLei15270 = 'none';

  if (safeBruto <= LEI_15270_EXEMPTION_LIMIT) {
    reducao = impostoBruto;
    enquadramentoLei15270 = impostoBruto > 0 ? 'exempt' : 'already-exempt';
  } else if (safeBruto <= LEI_15270_REDUCTION_LIMIT) {
    reducao = Math.max(0, LEI_15270_CONST - LEI_15270_FACTOR * safeBruto);
    enquadramentoLei15270 = 'gradual';
  }

  reducao = Math.min(reducao, impostoBruto);
  const valor = Math.max(0, round2(impostoBruto - reducao));

  // Economia comparando método escolhido vs alternativo (após mesma redução da Lei 15.270)
  const altImposto = tableAlt.rawTaxBeforeReduction;
  const altReducao = Math.min(
    safeBruto <= LEI_15270_EXEMPTION_LIMIT
      ? altImposto
      : safeBruto <= LEI_15270_REDUCTION_LIMIT
        ? Math.max(0, LEI_15270_CONST - LEI_15270_FACTOR * safeBruto)
        : 0,
    altImposto
  );
  const altValor = Math.max(0, round2(altImposto - altReducao));
  const economiaMetodo = Math.max(0, round2(altValor - valor));

  return {
    valor,
    base: round2(base),
    baseLegal: round2(baseLegal),
    baseSimplificada: round2(baseSimplificada),
    deducoesLegaisTotal,
    pgblDedutivel,
    dependentesDedutivel,
    impostoTabela: round2(impostoBruto),
    reducaoLei15270: round2(reducao),
    economiaMetodo,
    aliquotaNominal: round2(tableChosen.bracket.rate * 100),
    parcelaDeduzir: tableChosen.bracket.deduction,
    aliquotaEfetiva: safeBruto > 0 ? round2((valor / safeBruto) * 100) : 0,
    faixaLabel: tableChosen.bracket.label,
    metodo: usaSimplificado ? 'Desconto simplificado' : 'Deduções legais',
    usaSimplificado,
    enquadramentoLei15270,
  };
}

/**
 * Calcula quantos avos (meses >= 15 dias trabalhados) o trabalhador possui no ano
 * e retorna a linha do tempo detalhada dos 12 meses.
 */
export function calculateAvos({ admissao, ate = 'fim', faltas = 0, referenceDate = new Date() }) {
  const year = referenceDate.getFullYear();
  const refMonth = ate === 'fim' ? 12 : referenceDate.getMonth() + 1;
  const refDay = ate === 'fim' ? 31 : referenceDate.getDate();
  const pad = (n) => String(n).padStart(2, '0');
  const refText = `${pad(refDay)}/${pad(refMonth)}/${year}`;

  const emptyTimeline = MONTH_LABELS.map((label, idx) => ({
    month: idx + 1,
    label,
    status: 'empty',
    daysWorked: 0,
  }));

  if (!admissao || !/^\d{4}-\d{2}-\d{2}$/.test(admissao)) {
    return {
      avos: 0,
      rawAvos: 0,
      faltasApplied: 0,
      year,
      refText,
      startText: null,
      message: 'Informe a data de admissão para calcular os avos do ano.',
      timeline: emptyTimeline,
    };
  }

  const [admYear, admMonth, admDay] = admissao.split('-').map(Number);

  if (
    admYear > year ||
    (admYear === year && (admMonth > refMonth || (admMonth === refMonth && admDay > refDay)))
  ) {
    return {
      avos: 0,
      rawAvos: 0,
      faltasApplied: 0,
      year,
      refText,
      startText: `${pad(admDay)}/${pad(admMonth)}/${admYear}`,
      message: 'Data de admissão posterior à data de referência — 0/12 avos.',
      timeline: MONTH_LABELS.map((label, idx) => ({
        month: idx + 1,
        label,
        status: 'before-admission',
        daysWorked: 0,
      })),
    };
  }

  const startMonth = admYear < year ? 1 : admMonth;
  const startDay = admYear < year ? 1 : admDay;
  const startText =
    admYear < year ? `01/01/${year}` : `${pad(admDay)}/${pad(admMonth)}/${admYear}`;

  let rawAvos = 0;
  const timeline = MONTH_LABELS.map((label, idx) => {
    const m = idx + 1;
    if (m < startMonth) {
      return { month: m, label, status: 'before-admission', daysWorked: 0 };
    }
    if (m > refMonth) {
      return { month: m, label, status: 'future', daysWorked: 0 };
    }
    const ini = m === startMonth ? startDay : 1;
    const fim = m === refMonth ? refDay : daysInMonth(year, m);
    const daysWorked = Math.max(0, fim - ini + 1);
    const qualifies = daysWorked >= 15;
    if (qualifies) rawAvos++;
    return {
      month: m,
      label,
      status: qualifies ? 'counted' : 'under-15-days',
      daysWorked,
    };
  });

  const faltasApplied = Math.min(Math.floor(clampNonNegative(faltas)), rawAvos);
  const avos = rawAvos - faltasApplied;

  // Marca os últimos meses qualificados como descontados por falta na timeline visual
  if (faltasApplied > 0) {
    let remaining = faltasApplied;
    for (let i = timeline.length - 1; i >= 0 && remaining > 0; i--) {
      if (timeline[i].status === 'counted') {
        timeline[i].status = 'deducted-absence';
        remaining--;
      }
    }
  }

  const avoLabel = avos === 1 ? 'avo' : 'avos';
  const faltasNote = faltasApplied
    ? ` · ${faltasApplied} desconsiderado${faltasApplied > 1 ? 's' : ''} por faltas`
    : '';

  return {
    avos,
    rawAvos,
    faltasApplied,
    year,
    refText,
    startText,
    message: `Período de ${startText} a ${refText}: ${avos} ${avoLabel} (${avos}/12)${faltasNote}`,
    timeline,
  };
}

/**
 * Executa a simulação completa do 13º salário.
 */
export function simulate13thSalary(input, referenceDate = new Date()) {
  const salario = clampNonNegative(input.salario);
  const fixos = clampNonNegative(input.fixos);
  const dependentes = Math.floor(clampNonNegative(input.dependentes));
  const extras = clampNonNegative(input.extras);
  const comissoes = clampNonNegative(input.comissoes);
  const noturno = clampNonNegative(input.noturno);
  const outrosVar = clampNonNegative(input.outrosVar);
  const totalVar = round2(extras + comissoes + noturno + outrosVar);
  const outroVinculo = clampNonNegative(input.outroVinculo);
  const pensaoFixa = clampNonNegative(input.pensaoFixa);
  const pensaoPct = Math.min(100, clampNonNegative(input.pensaoPct));
  const pgbl = clampNonNegative(input.pgbl);
  const outros = clampNonNegative(input.outros);

  const avosInfo = calculateAvos({
    admissao: input.admissao,
    ate: input.ate || 'fim',
    faltas: input.faltas || 0,
    referenceDate,
  });

  const meses = avosInfo.avos;
  const baseMensalFixa = round2(salario + fixos);
  const baseProp = round2((baseMensalFixa / 12) * meses);
  const variaveis = meses > 0 ? round2(totalVar / 12) : 0;
  const mediaMensalVar = meses > 0 ? round2(totalVar / meses) : 0;
  const bruto = round2(baseProp + variaveis);

  const primeiraAuto = round2(baseProp / 2);
  const hasCustomPrimeira =
    input.primeiraReal !== '' &&
    input.primeiraReal !== null &&
    input.primeiraReal !== undefined;
  const primeira = hasCustomPrimeira
    ? round2(clampNonNegative(input.primeiraReal))
    : primeiraAuto;

  const inssInfo = calculateINSSWithOtherJob(bruto, outroVinculo);
  const inss = inssInfo.total;

  const pensao = round2(
    pensaoFixa + (Math.max(0, bruto - inss) * pensaoPct) / 100
  );

  const ir = calculateIRRF({
    bruto,
    inss,
    dependentes,
    pensao,
    pgbl,
  });

  const descontos = round2(inss + ir.valor + pensao + pgbl + outros);
  const segunda = round2(bruto - primeira - descontos);
  const liquido = round2(primeira + segunda);
  const retencaoLiquidaPct = bruto > 0 ? round2((liquido / bruto) * 100) : 0;
  const aliquotaEfetivaTotal = bruto > 0 ? round2((descontos / bruto) * 100) : 0;
  const cargaTributariaPct =
    bruto > 0 ? round2(((inss + ir.valor) / bruto) * 100) : 0;

  return {
    salario,
    fixos,
    baseMensalFixa,
    meses,
    avosInfo,
    totalVar,
    mediaMensalVar,
    baseProp,
    variaveis,
    bruto,
    primeira,
    primeiraAuto,
    hasCustomPrimeira,
    segunda,
    segundaNegativa: segunda < 0,
    inss,
    inssInfo,
    ir,
    pensao,
    pgbl,
    outros,
    outrosDescontosTotal: round2(pensao + pgbl + outros),
    descontos,
    liquido,
    retencaoLiquidaPct,
    aliquotaEfetivaTotal,
    cargaTributariaPct,
    ate: input.ate || 'fim',
    dependentes,
    outroVinculo,
  };
}
