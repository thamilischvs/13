# Simulador de 13º Salário · CLT 2026 (Lei 15.270/2025)

Aplicação web desenvolvida em **JavaScript ES6+ modular**, **HTML5 semântico**, **CSS com design tokens (Claro/Escuro)** e **gráficos SVG nativos** para simulação precisa do 13º salário brasileiro segundo as tabelas vigentes de 2026 e a **Lei 15.270/2025**.

🔗 **Aplicação ao vivo:** [thamilischvs.github.io/13](https://thamilischvs.github.io/13/)

## Principais Recursos

- **Motor de Cálculo CLT 2026 (`js/tax-engine.js`)**
  - Cálculo de avos proporcionais pela regra dos **15 dias trabalhados no mês**, com linha do tempo visual dos 12 meses e dedução por faltas injustificadas.
  - Integração de verbas variáveis pela média anual (horas extras, comissões, adicional noturno/DSR e outras verbas).
  - **INSS 2026 progressivo** faixa a faixa com teto de **R$ 8.475,55** e suporte a **segundo vínculo empregatício**.
  - **IRRF 2026** com tributação exclusiva na fonte, seleção automática entre **Deduções Legais** (INSS, dependentes, pensão e PGBL até 12%) e **Desconto Simplificado (R$ 607,20)**.
  - **Lei 15.270/2025**: isenção total para 13º bruto até **R$ 5.000,00** e redução gradual até **R$ 7.350,00**.
- **Visualização & Auditoria Transparente (`js/charts.js` + `js/app.js`)**
  - Gráfico de rosca SVG interativo e barra empilhada do fluxo do valor bruto.
  - Painel em abas: **Demonstrativo**, **Memória INSS/IR** (faixa a faixa) e **Comparativo** (*Hoje vs. 31/dez* e *Impacto da Lei 15.270*).
  - Cenários rápidos de demonstração (Faixa isenta, Redução gradual e Teto INSS + PGBL).
- **Produtividade & Exportação**
  - Tema **Claro / Escuro** persistido em `localStorage` junto com os dados preenchidos.
  - Cópia de resumo formatado, exportação em **CSV** (compatível com Excel PT-BR) e **Relatório PDF / Impressão** (`@media print`).

## Estrutura do Projeto

```text
├── index.html               # Estrutura semântica da aplicação
├── assets/
│   └── favicon.svg          # Identidade vetorial
├── styles/
│   └── main.css             # Design system fintech (light/dark + print)
├── js/
│   ├── tax-engine.js        # Motor puro de cálculo trabalhista e tributário
│   ├── charts.js            # Renderização SVG interativa (rosca + barra)
│   └── app.js               # Estado, eventos, persistência e exportações
└── tests/
    └── tax-engine.test.mjs  # Testes unitários automatizados (node:test)
```

## Executar Testes Automatizados

```bash
node --test tests/tax-engine.test.mjs
```

## Aviso Legal

Esta ferramenta tem finalidade educacional e de planejamento financeiro. Diferenças pontuais podem ocorrer em relação ao holerite oficial por critérios de arredondamento da folha ou convenções coletivas.
