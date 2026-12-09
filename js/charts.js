import { formatBRL, formatPercent } from './tax-engine.js';

const SVG_NS = 'http://www.w3.org/2000/svg';

/**
 * Renderiza o gráfico de rosca SVG animado e interativo para a composição do 13º.
 */
export function renderDonutChart({ svgEl, centerValueEl, centerLabelEl, legendEl, data }) {
  const slices = [
    {
      id: 'liquido',
      label: 'Líquido a receber',
      value: Math.max(0, data.liquido),
      color: 'var(--chart-net)',
    },
    {
      id: 'inss',
      label: 'INSS',
      value: Math.max(0, data.inss),
      color: 'var(--chart-inss)',
    },
    {
      id: 'irrf',
      label: 'IRRF',
      value: Math.max(0, data.ir.valor),
      color: 'var(--chart-irrf)',
    },
    {
      id: 'outros',
      label: 'Outros descontos',
      value: Math.max(0, data.outrosDescontosTotal),
      color: 'var(--chart-other)',
    },
  ];

  const total = slices.reduce((sum, s) => sum + s.value, 0);
  const radius = 58;
  const circumference = 2 * Math.PI * radius;

  // Limpa segmentos anteriores mantendo apenas o trilho de fundo
  svgEl.querySelectorAll('.donut-segment').forEach((node) => node.remove());

  if (total <= 0) {
    centerValueEl.textContent = '—';
    centerLabelEl.textContent = 'Sem dados';
    legendEl.innerHTML = `
      <div class="legend-empty">
        Preencha o salário e a admissão para visualizar a distribuição.
      </div>
    `;
    return;
  }

  const netPct = (Math.max(0, data.liquido) / total) * 100;
  centerValueEl.textContent = formatPercent(netPct, 1);
  centerLabelEl.textContent = 'Líquido';

  let accumulatedFraction = 0;

  slices.forEach((slice) => {
    if (slice.value <= 0) return;

    const fraction = slice.value / total;
    const segmentLength = fraction * circumference;
    const gap = slices.filter((s) => s.value > 0).length > 1 ? 2 : 0;
    const visibleLength = Math.max(0.5, segmentLength - gap);

    const circle = document.createElementNS(SVG_NS, 'circle');
    circle.setAttribute('class', 'donut-segment');
    circle.setAttribute('cx', '76');
    circle.setAttribute('cy', '76');
    circle.setAttribute('r', String(radius));
    circle.setAttribute('fill', 'none');
    circle.setAttribute('stroke', slice.color);
    circle.setAttribute('stroke-width', '12');
    circle.setAttribute('stroke-linecap', 'butt');
    circle.setAttribute(
      'stroke-dasharray',
      `${visibleLength.toFixed(2)} ${(circumference - visibleLength).toFixed(2)}`
    );
    circle.setAttribute(
      'stroke-dashoffset',
      `${(-accumulatedFraction * circumference).toFixed(2)}`
    );
    circle.dataset.sliceId = slice.id;

    const pct = fraction * 100;
    circle.addEventListener('mouseenter', () => {
      centerValueEl.textContent = formatPercent(pct, 1);
      centerLabelEl.textContent = slice.label.split(' ')[0];
      highlightLegend(legendEl, slice.id);
    });

    circle.addEventListener('mouseleave', () => {
      centerValueEl.textContent = formatPercent(netPct, 1);
      centerLabelEl.textContent = 'Líquido';
      highlightLegend(legendEl, null);
    });

    svgEl.appendChild(circle);
    accumulatedFraction += fraction;
  });

  const visibleLegend = slices.filter((s) => s.value > 0 || s.id === 'liquido');
  legendEl.innerHTML = visibleLegend
    .map((slice) => {
      const pct = total > 0 ? (slice.value / total) * 100 : 0;
      return `
        <div class="legend-item" data-slice-id="${slice.id}">
          <span class="legend-left">
            <span class="legend-dot" style="background:${slice.color}"></span>
            <span class="legend-name">${slice.label}</span>
          </span>
          <span class="legend-right">
            <strong class="mono">${formatBRL(slice.value)}</strong>
            <span class="legend-pct mono">${formatPercent(pct, 1)}</span>
          </span>
        </div>
      `;
    })
    .join('');

  legendEl.querySelectorAll('.legend-item').forEach((item) => {
    const id = item.dataset.sliceId;
    item.addEventListener('mouseenter', () => {
      const target = slices.find((s) => s.id === id);
      if (!target || total <= 0) return;
      centerValueEl.textContent = formatPercent((target.value / total) * 100, 1);
      centerLabelEl.textContent = target.label.split(' ')[0];
      svgEl.querySelectorAll('.donut-segment').forEach((seg) => {
        seg.classList.toggle('is-dimmed', seg.dataset.sliceId !== id);
      });
    });
    item.addEventListener('mouseleave', () => {
      centerValueEl.textContent = formatPercent(netPct, 1);
      centerLabelEl.textContent = 'Líquido';
      svgEl.querySelectorAll('.donut-segment').forEach((seg) => {
        seg.classList.remove('is-dimmed');
      });
    });
  });
}

function highlightLegend(legendEl, sliceId) {
  legendEl.querySelectorAll('.legend-item').forEach((item) => {
    item.classList.toggle('is-active', Boolean(sliceId) && item.dataset.sliceId === sliceId);
  });
}

/**
 * Renderiza a barra empilhada horizontal de destino do valor bruto (1ª parcela, 2ª parcela, impostos).
 */
export function renderStackedBar({ barEl, labelsEl, data }) {
  const gross = data.bruto;
  if (gross <= 0) {
    barEl.innerHTML = '<div class="stack-empty"></div>';
    labelsEl.innerHTML = '';
    return;
  }

  const p1 = Math.max(0, data.primeira);
  const p2 = Math.max(0, data.segunda);
  const taxes = Math.max(0, data.inss + data.ir.valor);
  const others = Math.max(0, data.outrosDescontosTotal);
  const sum = p1 + p2 + taxes + others || gross;

  const segments = [
    { label: '1ª Parcela', value: p1, color: 'var(--chart-p1)' },
    { label: '2ª Parcela', value: p2, color: 'var(--chart-net)' },
    { label: 'INSS + IRRF', value: taxes, color: 'var(--chart-inss)' },
    { label: 'Outros', value: others, color: 'var(--chart-other)' },
  ].filter((seg) => seg.value > 0);

  barEl.innerHTML = segments
    .map((seg) => {
      const pct = (seg.value / sum) * 100;
      return `<div class="stack-seg" style="width:${pct.toFixed(2)}%;background:${seg.color}" title="${seg.label}: ${formatBRL(seg.value)} (${formatPercent(pct, 1)})"></div>`;
    })
    .join('');

  labelsEl.innerHTML = segments
    .map((seg) => {
      const pct = (seg.value / sum) * 100;
      return `
        <span class="stack-chip">
          <i style="background:${seg.color}"></i>
          <span>${seg.label}</span>
          <strong class="mono">${formatPercent(pct, 0)}</strong>
        </span>
      `;
    })
    .join('');
}
