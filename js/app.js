import {
  INSS_BRACKETS,
  INSS_CEILING,
  IRRF_BRACKETS,
  LEI_15270_EXEMPTION_LIMIT,
  LEI_15270_REDUCTION_LIMIT,
  SCENARIO_PRESETS,
  SIMPLIFIED_DISCOUNT,
  TAX_YEAR,
  formatBRL,
  formatPercent,
  simulate13thSalary,
} from './tax-engine.js';
import { renderDonutChart, renderStackedBar } from './charts.js';

const STORAGE_KEY = 'sim13_v2';
const LEGACY_STORAGE_KEY = 'sim13';
const THEME_KEY = 'sim13_theme_v3';

const FIELD_IDS = [
  'salario',
  'fixos',
  'admissao',
  'ate',
  'faltas',
  'extras',
  'comissoes',
  'noturno',
  'outrosVar',
  'dependentes',
  'outroVinculo',
  'pensaoFixa',
  'pensaoPct',
  'pgbl',
  'outros',
  'primeiraReal',
];

const EMPTY_VALUES = {
  salario: '',
  fixos: '0',
  admissao: '',
  ate: 'fim',
  faltas: '0',
  extras: '0',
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
};

const $ = (id) => document.getElementById(id);

let lastResult = null;
let activePresetId = null;
let displayedNet = 0;
let netAnimFrame = null;

function readFormValues() {
  const values = {};
  FIELD_IDS.forEach((id) => {
    const el = $(id);
    values[id] = el ? el.value : '';
  });
  return values;
}

function syncControlsFromValues(values) {
  const slider = $('salarioRange');
  if (slider) {
    const val = Math.min(20000, Math.max(1500, Number(values.salario) || 1500));
    slider.value = String(val);
    updateSliderTrack(slider);
  }

  const ateVal = values.ate || 'fim';
  document.querySelectorAll('[data-ate]').forEach((btn) => {
    const active = btn.dataset.ate === ateVal;
    btn.classList.toggle('is-active', active);
    btn.setAttribute('aria-pressed', String(active));
  });
}

function updateSliderTrack(slider) {
  const min = Number(slider.min);
  const max = Number(slider.max);
  const val = Number(slider.value);
  const pct = ((val - min) / (max - min)) * 100;
  slider.style.background = `linear-gradient(90deg, var(--accent) 0%, var(--accent) ${pct}%, var(--border) ${pct}%, var(--border) 100%)`;
}

function applyFormValues(values) {
  FIELD_IDS.forEach((id) => {
    const el = $(id);
    if (el && values[id] !== undefined) {
      el.value = values[id];
    }
  });
  syncControlsFromValues(values);
}

function saveState(values) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(values));
  } catch {
    // Storage indisponível
  }
}

function loadInitialState() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY) || localStorage.getItem(LEGACY_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object' && Object.keys(parsed).length > 0) {
        applyFormValues({ ...EMPTY_VALUES, ...parsed });
        return;
      }
    }
  } catch {
    // Fallback
  }

  const defaultPreset = SCENARIO_PRESETS[1];
  activePresetId = defaultPreset.id;
  applyFormValues(defaultPreset.values);
}

/* ---------- Tema Claro (padrão) / Escuro (grafite neutro) ---------- */

function applyTheme(theme) {
  const safeTheme = theme === 'dark' ? 'dark' : 'light';
  document.documentElement.setAttribute('data-theme', safeTheme);
  const btn = $('themeToggle');
  if (btn) {
    btn.setAttribute('aria-pressed', String(safeTheme === 'dark'));
    btn.setAttribute(
      'aria-label',
      safeTheme === 'dark' ? 'Alternar para modo claro' : 'Alternar para modo escuro'
    );
    const label = btn.querySelector('.theme-label');
    if (label) label.textContent = safeTheme === 'dark' ? 'Claro' : 'Escuro';
  }
  try {
    localStorage.setItem(THEME_KEY, safeTheme);
  } catch {
    // noop
  }
}

function initTheme() {
  let saved = null;
  try {
    saved = localStorage.getItem(THEME_KEY);
  } catch {
    // noop
  }
  applyTheme(saved || 'light');
}

/* ---------- Presets Compactos ---------- */

const PRESET_SHORT = {
  isento: { label: 'Isento IR', amt: 'R$ 3,5k' },
  reducao: { label: 'Lei 15.270', amt: 'R$ 6,2k' },
  teto: { label: 'Teto INSS', amt: 'R$ 11,5k' },
};

function renderPresets() {
  const container = $('presetList');
  if (!container) return;

  container.innerHTML = SCENARIO_PRESETS.map((preset) => {
    const meta = PRESET_SHORT[preset.id] || { label: preset.name, amt: '' };
    return `
      <button
        type="button"
        class="preset-pill ${activePresetId === preset.id ? 'is-active' : ''}"
        data-preset="${preset.id}"
        title="${preset.name} — ${preset.subtitle}"
      >
        <span>${meta.label}</span>
        <span class="preset-amt">${meta.amt}</span>
      </button>
    `;
  }).join('');

  container.querySelectorAll('[data-preset]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const preset = SCENARIO_PRESETS.find((item) => item.id === btn.dataset.preset);
      if (!preset) return;
      activePresetId = preset.id;
      applyFormValues(preset.values);
      updatePresetHighlight();
      runSimulation(true);
    });
  });
}

function updatePresetHighlight() {
  document.querySelectorAll('[data-preset]').forEach((btn) => {
    btn.classList.toggle('is-active', btn.dataset.preset === activePresetId);
  });
}

/* ---------- Badges Dinâmicos dos Acordeões ---------- */

function updateAccordionBadges(d) {
  const badgeVar = $('badgeVariaveis');
  if (badgeVar) {
    const hasVar = d.fixos > 0 || d.totalVar > 0;
    badgeVar.classList.toggle('has-value', hasVar);
    if (!hasVar) {
      badgeVar.textContent = 'Opcional';
    } else {
      const parts = [];
      if (d.fixos > 0) parts.push(`+${formatBRL(d.fixos)} fixo`);
      if (d.variaveis > 0) parts.push(`+${formatBRL(d.variaveis)} var.`);
      badgeVar.textContent = parts.join(' · ');
    }
  }

  const badgeAdv = $('badgeAvancado');
  if (badgeAdv) {
    const activeItems = [];
    if (d.pgbl > 0) activeItems.push('PGBL');
    if (d.pensao > 0) activeItems.push('Pensão');
    if (d.outroVinculo > 0) activeItems.push('2º vínculo');
    if (d.outros > 0) activeItems.push('Outros');
    if (d.avosInfo.faltasApplied > 0) activeItems.push(`${d.avosInfo.faltasApplied} falta(s)`);
    if (d.hasCustomPrimeira) activeItems.push('1ª parc. manual');

    badgeAdv.classList.toggle('has-value', activeItems.length > 0);
    badgeAdv.textContent = activeItems.length > 0 ? activeItems.join(' · ') : 'Opcional';
  }
}

/* ---------- Animação Suave do Valor Líquido ---------- */

function animateNetValue(target, animate) {
  const el = $('liquido');
  const barVal = $('barraVal');
  if (!el) return;

  if (netAnimFrame) cancelAnimationFrame(netAnimFrame);

  if (!animate || Math.abs(target - displayedNet) < 1) {
    displayedNet = target;
    el.textContent = formatBRL(target);
    if (barVal) barVal.textContent = formatBRL(target);
    return;
  }

  const start = displayedNet;
  const diff = target - start;
  const duration = 260;
  const t0 = performance.now();

  el.classList.add('is-pulse');

  function step(now) {
    const progress = Math.min(1, (now - t0) / duration);
    const eased = 1 - Math.pow(1 - progress, 3);
    const current = start + diff * eased;
    el.textContent = formatBRL(current);
    if (barVal) barVal.textContent = formatBRL(current);

    if (progress < 1) {
      netAnimFrame = requestAnimationFrame(step);
    } else {
      displayedNet = target;
      el.textContent = formatBRL(target);
      if (barVal) barVal.textContent = formatBRL(target);
      el.classList.remove('is-pulse');
    }
  }

  netAnimFrame = requestAnimationFrame(step);
}

/* ---------- Renderização de Avos (12 meses) ---------- */

function renderAvosTimeline(avosInfo) {
  $('infoMeses').textContent = avosInfo.message;
  $('avosBadge').textContent = `${avosInfo.avos}/12 avos`;

  const statusTitle = {
    counted: 'Contabilizado (≥ 15 dias)',
    'under-15-days': 'Menos de 15 dias trabalhados',
    'before-admission': 'Anterior à admissão',
    future: 'Fora do período selecionado',
    'deducted-absence': 'Desconsiderado por falta injustificada',
    empty: 'Aguardando data de admissão',
  };

  $('avosTimeline').innerHTML = avosInfo.timeline
    .map(
      (item) => `
        <div
          class="avo-cell is-${item.status}"
          title="${item.label}: ${statusTitle[item.status]}${item.daysWorked ? ` (${item.daysWorked} dias)` : ''}"
        >
          <span class="avo-month">${item.label}</span>
          <span class="avo-bar" aria-hidden="true"></span>
        </div>
      `
    )
    .join('');
}

/* ---------- Renderização dos Resultados ---------- */

function renderSummaryHero(d, animate) {
  animateNetValue(d.liquido, animate);
  $('brutoTopo').textContent = formatBRL(d.bruto);
  $('impostosTopo').textContent = formatBRL(d.inss + d.ir.valor);
  $('aliquotaEfetivaTop').textContent = formatPercent(d.aliquotaEfetivaTotal, 1);
  $('retencaoTop').textContent = `${formatPercent(d.retencaoLiquidaPct, 1)} líquido`;

  $('p1').textContent = formatBRL(d.primeira);
  $('p1Meta').textContent = d.hasCustomPrimeira
    ? 'Valor informado manualmente'
    : 'Até 30/nov · 50% do fixo proporcional';

  $('p2').textContent = formatBRL(d.segunda);
  const p2Card = $('p2Card');
  if (p2Card) {
    p2Card.classList.toggle('is-alert', d.segundaNegativa);
  }
  $('p2Meta').textContent = d.segundaNegativa
    ? 'Adiantamento superou o líquido final'
    : 'Até 20/dez · com INSS, IRRF e descontos';

  const lawBanner = $('leiBanner');
  if (d.bruto > 0 && d.ir.reducaoLei15270 > 0) {
    lawBanner.hidden = false;
    lawBanner.innerHTML =
      d.ir.enquadramentoLei15270 === 'exempt'
        ? `<span class="badge-dot"></span><span><strong>Lei 15.270/2025:</strong> isenção total de IRRF até ${formatBRL(LEI_15270_EXEMPTION_LIMIT)} (economia de <strong class="mono">${formatBRL(d.ir.reducaoLei15270)}</strong>).</span>`
        : `<span class="badge-dot"></span><span><strong>Lei 15.270/2025:</strong> redução gradual do IRRF de <strong class="mono">${formatBRL(d.ir.reducaoLei15270)}</strong> na faixa até ${formatBRL(LEI_15270_REDUCTION_LIMIT)}.</span>`;
  } else {
    lawBanner.hidden = true;
  }
}

function renderPayslip(d) {
  const rows = [
    {
      label: `13º proporcional (${d.meses}/12 de salário + fixos)`,
      value: formatBRL(d.baseProp),
      cls: '',
    },
    ...(d.variaveis > 0
      ? [{ label: 'Média de verbas variáveis', value: `+ ${formatBRL(d.variaveis)}`, cls: 'is-pos' }]
      : []),
    {
      label: 'Total bruto',
      value: formatBRL(d.bruto),
      cls: 'is-subtotal',
    },
    {
      label: `INSS (${formatPercent(d.inssInfo.effectiveRate, 1)} efetivo${d.inssInfo.capped ? ' · teto' : ''})`,
      value: d.inss > 0 ? `− ${formatBRL(d.inss)}` : formatBRL(0),
      cls: d.inss > 0 ? 'is-neg' : 'is-muted',
    },
    {
      label: `IRRF (${d.ir.metodo})`,
      value: d.ir.valor > 0 ? `− ${formatBRL(d.ir.valor)}` : formatBRL(0),
      cls: d.ir.valor > 0 ? 'is-neg' : 'is-muted',
    },
  ];

  if (d.pensao > 0) {
    rows.push({ label: 'Pensão alimentícia', value: `− ${formatBRL(d.pensao)}`, cls: 'is-neg' });
  }
  if (d.pgbl > 0) {
    rows.push({ label: 'Previdência privada (PGBL)', value: `− ${formatBRL(d.pgbl)}`, cls: 'is-neg' });
  }
  if (d.outros > 0) {
    rows.push({ label: 'Outros descontos', value: `− ${formatBRL(d.outros)}`, cls: 'is-neg' });
  }

  rows.push({
    label: '13º líquido estimado',
    value: formatBRL(d.liquido),
    cls: 'is-total',
  });

  $('detalhe').innerHTML = rows
    .map(
      (row) => `
        <div class="ledger-row ${row.cls}">
          <span>${row.label}</span>
          <span class="mono">${row.value}</span>
        </div>
      `
    )
    .join('');

  if (d.bruto <= 0) {
    $('irMethodBox').innerHTML =
      '<p class="muted-note">Informe o salário e a data de admissão para auditar o regime de IRRF.</p>';
    return;
  }

  const chosenLabel = d.ir.usaSimplificado ? 'Desconto simplificado' : 'Deduções legais';
  const savingNote =
    d.ir.economiaMetodo > 0
      ? `Economia de <strong class="mono">${formatBRL(d.ir.economiaMetodo)}</strong> frente ao outro modelo.`
      : 'Ambos os métodos resultam no mesmo imposto final nesta faixa.';

  $('irMethodBox').innerHTML = `
    <div class="method-header">
      <span class="method-kicker">Regime de IR aplicado</span>
      <span class="method-badge">${chosenLabel}</span>
    </div>
    <div class="method-grid">
      <div class="method-card ${!d.ir.usaSimplificado ? 'is-winner' : ''}">
        <span class="method-name">Deduções legais</span>
        <strong class="mono">${formatBRL(d.ir.deducoesLegaisTotal)}</strong>
        <small>Base IR: ${formatBRL(d.ir.baseLegal)}</small>
      </div>
      <div class="method-card ${d.ir.usaSimplificado ? 'is-winner' : ''}">
        <span class="method-name">Desconto simplificado</span>
        <strong class="mono">${formatBRL(SIMPLIFIED_DISCOUNT)}</strong>
        <small>Base IR: ${formatBRL(d.ir.baseSimplificada)}</small>
      </div>
    </div>
    <p class="method-footnote">${savingNote}</p>
  `;
}

function renderAuditBreakdown(d) {
  const inssRows = d.inssInfo.slices
    .map(
      (slice) => `
        <tr class="${slice.active ? 'is-active-row' : 'is-inactive-row'}">
          <td>${slice.label}</td>
          <td class="mono">${formatBRL(slice.min)} – ${formatBRL(slice.max)}</td>
          <td class="mono">${formatPercent(slice.rate * 100, 1)}</td>
          <td class="mono">${formatBRL(slice.taxableSlice)}</td>
          <td class="mono">${formatBRL(slice.tax)}</td>
        </tr>
      `
    )
    .join('');

  const otherJobNote =
    d.inssInfo.otherJobConsidered > 0
      ? `<p class="audit-note">Considerado 13º de ${formatBRL(d.inssInfo.otherJobConsidered)} em outro vínculo para respeitar o teto de ${formatBRL(INSS_CEILING)} (economia de ${formatBRL(d.inssInfo.ceilingSaved)} no INSS).</p>`
      : '';

  $('inssBreakdown').innerHTML = `
    <div class="table-scroll">
      <table class="audit-table">
        <thead>
          <tr>
            <th>Faixa</th>
            <th>Intervalo</th>
            <th>Alíq.</th>
            <th>Parcela</th>
            <th>INSS</th>
          </tr>
        </thead>
        <tbody>${inssRows}</tbody>
        <tfoot>
          <tr>
            <td colspan="3"><strong>Total INSS (${formatPercent(d.inssInfo.effectiveRate, 2)} efetivo)</strong></td>
            <td class="mono">${formatBRL(Math.min(d.bruto, INSS_CEILING))}</td>
            <td class="mono"><strong>${formatBRL(d.inss)}</strong></td>
          </tr>
        </tfoot>
      </table>
    </div>
    ${otherJobNote}
  `;

  const irSteps = [
    ['13º bruto tributável', formatBRL(d.bruto)],
    [
      `Dedução aplicada (${d.ir.metodo})`,
      `− ${formatBRL(d.ir.usaSimplificado ? SIMPLIFIED_DISCOUNT : d.ir.deducoesLegaisTotal)}`,
    ],
    ['Base de cálculo do IRRF', formatBRL(d.ir.base)],
    [
      `Faixa nominal (${d.ir.faixaLabel}) · dedução ${formatBRL(d.ir.parcelaDeduzir)}`,
      formatBRL(d.ir.impostoTabela),
    ],
    ['Redução Lei 15.270/2025', `− ${formatBRL(d.ir.reducaoLei15270)}`],
    ['IRRF final retido', formatBRL(d.ir.valor)],
  ];

  $('irBreakdown').innerHTML = `
    <div class="audit-steps">
      ${irSteps
        .map(
          ([label, val], idx) => `
            <div class="audit-step ${idx === irSteps.length - 1 ? 'is-final' : ''}">
              <span>${label}</span>
              <strong class="mono">${val}</strong>
            </div>
          `
        )
        .join('')}
    </div>
  `;
}

function renderComparison(values, currentResult) {
  const hojeSim = simulate13thSalary({ ...values, ate: 'hoje' });
  const fimSim = simulate13thSalary({ ...values, ate: 'fim' });
  const diffLiquido = fimSim.liquido - hojeSim.liquido;
  const irSemLei = currentResult.ir.impostoTabela;
  const irComLei = currentResult.ir.valor;
  const economiaLei = currentResult.ir.reducaoLei15270;

  $('comparisonPanel').innerHTML = `
    <div class="compare-block">
      <div class="compare-head">
        <h4>Acumulado até hoje vs. Projeção 31/dez</h4>
        <span class="compare-chip mono">+ ${formatBRL(Math.max(0, diffLiquido))} até dez</span>
      </div>
      <div class="compare-grid">
        <div class="compare-card ${values.ate === 'hoje' ? 'is-current' : ''}">
          <div class="compare-tag">Hoje · ${hojeSim.meses}/12 avos</div>
          <div class="compare-val mono">${formatBRL(hojeSim.liquido)}</div>
          <div class="compare-meta">
            <span>Bruto: <b class="mono">${formatBRL(hojeSim.bruto)}</b></span>
            <span>Impostos: <b class="mono">${formatBRL(hojeSim.inss + hojeSim.ir.valor)}</b></span>
          </div>
        </div>
        <div class="compare-card ${values.ate === 'fim' ? 'is-current' : ''}">
          <div class="compare-tag">31/dez · ${fimSim.meses}/12 avos</div>
          <div class="compare-val mono">${formatBRL(fimSim.liquido)}</div>
          <div class="compare-meta">
            <span>Bruto: <b class="mono">${formatBRL(fimSim.bruto)}</b></span>
            <span>Impostos: <b class="mono">${formatBRL(fimSim.inss + fimSim.ir.valor)}</b></span>
          </div>
        </div>
      </div>
    </div>

    <div class="compare-block">
      <div class="compare-head">
        <h4>Impacto da Lei 15.270/2025 no IRRF</h4>
        <span class="compare-chip ${economiaLei > 0 ? 'is-positive' : ''} mono">
          ${economiaLei > 0 ? `Economia de ${formatBRL(economiaLei)}` : 'Sem redução nesta faixa'}
        </span>
      </div>
      <div class="compare-grid">
        <div class="compare-card">
          <div class="compare-tag">Regra anterior (tabela pura)</div>
          <div class="compare-val mono">${formatBRL(irSemLei)}</div>
          <div class="compare-meta"><span>IRRF sem isenção/redução adicional</span></div>
        </div>
        <div class="compare-card is-current">
          <div class="compare-tag">Regra vigente (${TAX_YEAR})</div>
          <div class="compare-val mono">${formatBRL(irComLei)}</div>
          <div class="compare-meta"><span>IRRF efetivo aplicado no cálculo</span></div>
        </div>
      </div>
    </div>
  `;
}

function renderReferenceTables() {
  const inssBody = $('refInssBody');
  const irBody = $('refIrBody');
  if (inssBody) {
    inssBody.innerHTML = INSS_BRACKETS.map(
      (b) => `
        <tr>
          <td>${b.label}</td>
          <td class="mono">${formatBRL(b.min)} até ${formatBRL(b.max)}</td>
          <td class="mono">${formatPercent(b.rate * 100, 1)}</td>
        </tr>
      `
    ).join('');
  }
  if (irBody) {
    irBody.innerHTML = IRRF_BRACKETS.map(
      (b) => `
        <tr>
          <td>${b.label}</td>
          <td class="mono">${
            Number.isFinite(b.max)
              ? `${formatBRL(b.min)} até ${formatBRL(b.max)}`
              : `Acima de ${formatBRL(b.min)}`
          }</td>
          <td class="mono">${formatBRL(b.deduction)}</td>
        </tr>
      `
    ).join('');
  }
}

/* ---------- Ciclo principal ---------- */

function runSimulation(animate = false) {
  const values = readFormValues();
  const result = simulate13thSalary(values);
  lastResult = result;

  renderAvosTimeline(result.avosInfo);
  updateAccordionBadges(result);

  const infoMedia = $('infoMedia');
  if (infoMedia) {
    infoMedia.textContent =
      result.totalVar > 0 && result.meses > 0
        ? `Média mensal de variáveis: ${formatBRL(result.mediaMensalVar)} → reflexo de ${formatBRL(result.variaveis)} no 13º.`
        : 'Nenhuma verba variável informada.';
  }

  renderSummaryHero(result, animate);
  renderDonutChart({
    svgEl: $('donutSvg'),
    centerValueEl: $('donutCenterVal'),
    centerLabelEl: $('donutCenterLabel'),
    legendEl: $('donutLegend'),
    data: result,
  });
  renderStackedBar({
    barEl: $('stackedBar'),
    labelsEl: $('stackedLabels'),
    data: result,
  });
  renderPayslip(result);
  renderAuditBreakdown(result);
  renderComparison(values, result);

  const printDateEl = $('printDate');
  if (printDateEl) {
    printDateEl.textContent = `Simulação gerada em ${new Date().toLocaleDateString('pt-BR')} · Tabelas CLT ${TAX_YEAR} (Lei 15.270/2025)`;
  }

  saveState(values);
}

/* ---------- Tabs ---------- */

function initTabs() {
  const tabs = Array.from(document.querySelectorAll('[data-tab-target]'));
  const panels = Array.from(document.querySelectorAll('[data-tab-panel]'));

  tabs.forEach((tab) => {
    tab.addEventListener('click', () => {
      const target = tab.dataset.tabTarget;
      tabs.forEach((t) => {
        const isSelected = t === tab;
        t.classList.toggle('is-active', isSelected);
        t.setAttribute('aria-selected', String(isSelected));
      });
      panels.forEach((panel) => {
        panel.hidden = panel.dataset.tabPanel !== target;
      });
    });
  });
}

/* ---------- Exportações ---------- */

function buildPlainSummary(d) {
  const lines = [
    `SIMULAÇÃO DE 13º SALÁRIO (CLT ${TAX_YEAR} · LEI 15.270/2025)`,
    `--------------------------------------------------`,
    `Período / Avos: ${d.meses}/12 (${d.avosInfo.refText})`,
    `13º proporcional (fixo): ${formatBRL(d.baseProp)}`,
    `Média de variáveis: ${formatBRL(d.variaveis)}`,
    `13º bruto: ${formatBRL(d.bruto)}`,
    `INSS (${formatPercent(d.inssInfo.effectiveRate, 1)}): - ${formatBRL(d.inss)}`,
    `IRRF (${d.ir.metodo}): - ${formatBRL(d.ir.valor)}`,
  ];

  if (d.ir.reducaoLei15270 > 0) {
    lines.push(`Redução Lei 15.270/2025: ${formatBRL(d.ir.reducaoLei15270)}`);
  }
  if (d.pensao > 0) lines.push(`Pensão alimentícia: - ${formatBRL(d.pensao)}`);
  if (d.pgbl > 0) lines.push(`Previdência PGBL: - ${formatBRL(d.pgbl)}`);
  if (d.outros > 0) lines.push(`Outros descontos: - ${formatBRL(d.outros)}`);

  lines.push(
    `--------------------------------------------------`,
    `1ª parcela: ${formatBRL(d.primeira)}`,
    `2ª parcela: ${formatBRL(d.segunda)}`,
    `13º LÍQUIDO ESTIMADO: ${formatBRL(d.liquido)}`
  );

  return lines.join('\n');
}

function exportCSV(d) {
  const rows = [
    ['Item', 'Valor (R$)', 'Observação'],
    ['Avos considerados', `${d.meses}/12`, d.avosInfo.message],
    ['13º proporcional (salário + fixos)', d.baseProp.toFixed(2), 'Base fixa proporcional'],
    ['Média de verbas variáveis', d.variaveis.toFixed(2), `Média mensal: ${d.mediaMensalVar.toFixed(2)}`],
    ['13º Bruto', d.bruto.toFixed(2), 'Total de proventos'],
    ['INSS', (-d.inss).toFixed(2), `Alíquota efetiva: ${d.inssInfo.effectiveRate}%`],
    ['IRRF', (-d.ir.valor).toFixed(2), `${d.ir.metodo} | Redução Lei 15.270: R$ ${d.ir.reducaoLei15270.toFixed(2)}`],
    ['Pensão alimentícia', (-d.pensao).toFixed(2), ''],
    ['Previdência PGBL', (-d.pgbl).toFixed(2), `Dedutível IR: R$ ${d.ir.pgblDedutivel.toFixed(2)}`],
    ['Outros descontos', (-d.outros).toFixed(2), ''],
    ['1ª Parcela', d.primeira.toFixed(2), 'Até 30/nov'],
    ['2ª Parcela', d.segunda.toFixed(2), 'Até 20/dez'],
    ['13º Líquido Estimado', d.liquido.toFixed(2), `Retenção líquida: ${d.retencaoLiquidaPct}%`],
  ];

  const csvContent =
    '\uFEFF' +
    rows
      .map((row) => row.map((cell) => `"${String(cell).replace(/"/g, '""')}"`).join(';'))
      .join('\r\n');

  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `simulacao-13-salario-${TAX_YEAR}.csv`;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

/* ---------- Eventos & Interações Dinâmicas ---------- */

function bindEvents() {
  FIELD_IDS.forEach((id) => {
    const el = $(id);
    if (!el || el.type === 'hidden') return;
    el.addEventListener('input', () => {
      activePresetId = null;
      updatePresetHighlight();
      if (id === 'salario') {
        const slider = $('salarioRange');
        if (slider) {
          slider.value = String(Math.min(20000, Math.max(1500, Number(el.value) || 1500)));
          updateSliderTrack(slider);
        }
      }
      runSimulation(false);
    });
    el.addEventListener('change', () => {
      activePresetId = null;
      updatePresetHighlight();
      runSimulation(false);
    });
  });

  // Slider interativo de salário
  const slider = $('salarioRange');
  if (slider) {
    slider.addEventListener('input', () => {
      updateSliderTrack(slider);
      $('salario').value = slider.value;
      activePresetId = null;
      updatePresetHighlight();
      runSimulation(false);
    });
  }

  // Botões rápidos +R$ 500 / +R$ 1.000
  document.querySelectorAll('[data-bump]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const inc = Number(btn.dataset.bump) || 0;
      const current = Number($('salario').value) || 0;
      const next = current + inc;
      $('salario').value = String(next);
      if (slider) {
        slider.value = String(Math.min(20000, Math.max(1500, next)));
        updateSliderTrack(slider);
      }
      activePresetId = null;
      updatePresetHighlight();
      runSimulation(true);
    });
  });

  // Toggle segmentado 31/dez vs Hoje
  document.querySelectorAll('[data-ate]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const nextVal = btn.dataset.ate;
      $('ate').value = nextVal;
      document.querySelectorAll('[data-ate]').forEach((b) => {
        const active = b.dataset.ate === nextVal;
        b.classList.toggle('is-active', active);
        b.setAttribute('aria-pressed', String(active));
      });
      activePresetId = null;
      updatePresetHighlight();
      runSimulation(true);
    });
  });

  // Stepper de dependentes
  $('depMinus')?.addEventListener('click', () => {
    const depInput = $('dependentes');
    const next = Math.max(0, (parseInt(depInput.value, 10) || 0) - 1);
    depInput.value = String(next);
    activePresetId = null;
    updatePresetHighlight();
    runSimulation(true);
  });

  $('depPlus')?.addEventListener('click', () => {
    const depInput = $('dependentes');
    const next = Math.min(20, (parseInt(depInput.value, 10) || 0) + 1);
    depInput.value = String(next);
    activePresetId = null;
    updatePresetHighlight();
    runSimulation(true);
  });

  $('themeToggle')?.addEventListener('click', () => {
    const current = document.documentElement.getAttribute('data-theme');
    applyTheme(current === 'dark' ? 'light' : 'dark');
  });

  $('limpar')?.addEventListener('click', () => {
    activePresetId = null;
    applyFormValues(EMPTY_VALUES);
    updatePresetHighlight();
    runSimulation(true);
  });

  $('copiar')?.addEventListener('click', async () => {
    if (!lastResult) return;
    const text = buildPlainSummary(lastResult);
    const btn = $('copiar');
    const label = btn.querySelector('span');
    try {
      await navigator.clipboard.writeText(text);
      if (label) label.textContent = 'Resumo copiado';
      btn.classList.add('is-success');
      setTimeout(() => {
        if (label) label.textContent = 'Copiar resumo';
        btn.classList.remove('is-success');
      }, 1800);
    } catch {
      window.prompt('Copie o resumo da simulação:', text);
    }
  });

  $('exportCsv')?.addEventListener('click', () => {
    if (lastResult) exportCSV(lastResult);
  });

  $('printBtn')?.addEventListener('click', () => window.print());
  $('printTopBtn')?.addEventListener('click', () => window.print());
}

initTheme();
loadInitialState();
renderPresets();
renderReferenceTables();
initTabs();
bindEvents();
runSimulation(false);
