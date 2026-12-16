import { describe, expect, it } from 'vitest';
import {
  DEFAULT_PROGRAMA_MARGIN,
  getProgramOfficialPrice,
  getProgramRepasse,
  getProgramSellPrice,
  type Cycle,
} from '@/lib/pricing';
import { ACADEMIA_CYCLES, ACADEMIA_PROGRAMS } from './catalog';
import {
  buildConversionScenarios,
  calculateAcademiaDRE,
  calculateImplantationPayback,
  compareBundleVsCustom,
  EXTRA_SPECIALTY_IDS,
  getAssociadoBundle,
  getBaseModulePrice,
  getBuilderModules,
  priceCustomPackage,
  priceExtras,
  simulateAcademiaOwner,
  type OwnerSimulatorInput,
} from './pricing';

const NO_EXPENSES = { pessoal: 0, aluguel: 0, fixas: 0, marketing: 0, outras: 0 };

/** Cenário padrão da página: Performance, 6 meses, 30% + 5%, 25 alunos, todas via personal. */
const baseInput: OwnerSimulatorInput = {
  programId: 'performance',
  cycle: 6,
  students: 25,
  personalSales: 25,
  ownerMarginPercent: 30,
  personalCommissionPercent: 5,
  manualMonthlyPrice: null,
};

// ---------------------------------------------------------------------------

describe('paridade com o engine oficial', () => {
  it('não reimplementa a tabela de repasse', () => {
    // custoBase + PLATFORM_FEE_BY_CYCLE {3:100, 6:250, 12:400}
    expect([3, 6, 12].map((c) => getProgramRepasse('performance', c as Cycle))).toEqual([
      1076, 1967, 3328,
    ]);
    expect([3, 6, 12].map((c) => getProgramRepasse('sono-e-energia', c as Cycle))).toEqual([
      1013, 1992, 3479,
    ]);
  });

  it('o preço derivado bate com a coluna "Ref. calc. ÷0,70" da planilha', () => {
    expect([3, 6, 12].map((c) => getProgramSellPrice('performance', c as Cycle, 0.3))).toEqual([
      1540, 2810, 4755,
    ]);
    expect(getProgramSellPrice('emagrecimento-inteligente', 6, 0.3)).toBe(2600);
    expect(getProgramSellPrice('longevidade-ativa', 6, 0.3)).toBe(3240);
  });

  it('não confunde o derivado com o preço de tabela V8', () => {
    // O V8 é comercialmente arredondado (2.700 = 6 × 450). Com a margem Prontta
    // em 45% ele ficou ABAIXO do que a margem de 30% renderia (2.810) — são
    // números diferentes e nenhum substitui o outro. `lib/pricing/data.test.ts` trava a tabela toda.
    expect(getProgramOfficialPrice('performance', 6)).toBe(2700);
    expect(getProgramSellPrice('performance', 6, 0.3)).toBe(2810);
  });
});

// ---------------------------------------------------------------------------

describe('simulateAcademiaOwner — cenário padrão', () => {
  const result = simulateAcademiaOwner(baseInput);

  it('deriva o preço pela regra oficial: ceil R$ 5 sobre o TOTAL do ciclo', () => {
    // 1967 / (1 − 0,35) = 3026,15 → ceil5 → 3030 → 505/mês
    expect(result.repasseCycle).toBe(1967);
    expect(result.cycleSellTotal).toBe(3030);
    expect(result.monthlyPrice).toBe(505);
    expect(result.priceIsManual).toBe(false);
  });

  it('projeta receita e custo Prontta', () => {
    expect(result.pronttaMonthly).toBeCloseTo(327.8333, 4);
    expect(result.monthlyRevenue).toBe(12625);
    expect(result.cycleRevenue).toBe(75750);
    expect(result.pronttaMonthlyTotal).toBeCloseTo(8195.8333, 4);
    expect(result.pronttaCycleTotal).toBeCloseTo(49175, 4);
  });

  it('calcula a comissão dos personais', () => {
    expect(result.personalPerSale).toBe(25.25);
    expect(result.personalCommissionMonthly).toBe(631.25);
    expect(result.personalCommissionCycle).toBe(3787.5);
  });

  it('fecha o lucro e a margem efetiva da academia', () => {
    expect(result.academyProfitMonthly).toBeCloseTo(3797.9167, 4);
    expect(result.academyProfitCycle).toBeCloseTo(22787.5, 4);
    // Com o passo de R$ 5 o arredondamento quase não distorce a margem pedida (30,08%).
    expect(result.effectiveMarginPercent).toBeCloseTo(30.0825, 4);
  });

  it('divide cada mensalidade entre os três lados', () => {
    expect(result.split.associadoPays).toBe(505);
    expect(result.split.prontta).toBeCloseTo(327.8333, 4);
    expect(result.split.personal).toBe(25.25);
    expect(result.split.academia).toBeCloseTo(151.9167, 4);
  });

  it('invariante: o split soma exatamente a mensalidade', () => {
    const { prontta, personal, academia, associadoPays } = result.split;
    expect(prontta + personal + academia).toBeCloseTo(associadoPays, 9);
  });

  it('invariante: o mix soma 100%', () => {
    const { pronttaPercent, personalPercent, academiaPercent } = result.mix;
    expect(pronttaPercent).toBeCloseTo(64.9175, 4);
    expect(personalPercent).toBeCloseTo(5, 9);
    expect(academiaPercent).toBeCloseTo(30.0825, 4);
    expect(pronttaPercent + personalPercent + academiaPercent).toBeCloseTo(100, 9);
  });
});

describe('simulateAcademiaOwner — outros ciclos', () => {
  it('ciclo de 3 meses', () => {
    const result = simulateAcademiaOwner({ ...baseInput, cycle: 3 });
    // 1076 / 0,65 = 1655,4 → ceil5 → 1660 → 553,33/mês
    expect(result.cycleSellTotal).toBe(1660);
    expect(result.monthlyPrice).toBeCloseTo(553.3333, 4);
    expect(result.academyProfitCycle).toBeCloseTo(12525, 4);
    expect(result.effectiveMarginPercent).toBeCloseTo(30.1807, 4);
  });

  it('ciclo de 12 meses produz mensalidade quebrada — e isso é intencional', () => {
    // O ceil de R$ 5 é aplicado ao TOTAL do ciclo (regra oficial), não à
    // mensalidade. Se alguém "consertar" isso arredondando o mês, este teste cai.
    const result = simulateAcademiaOwner({ ...baseInput, cycle: 12 });
    expect(result.cycleSellTotal).toBe(5120); // ceil5(3328 / 0,65 = 5120,0)
    expect(result.monthlyPrice).toBeCloseTo(426.6667, 4);
    expect(result.monthlyPrice).not.toBe(380);
  });
});

describe('simulateAcademiaOwner — preço manual', () => {
  it('um preço manual acima do derivado sobe a margem re-derivada', () => {
    const result = simulateAcademiaOwner({ ...baseInput, manualMonthlyPrice: 510 });
    expect(result.priceIsManual).toBe(true);
    expect(result.cycleSellTotal).toBe(3060);
    // O derivado seria 505/mês; cobrar 510 entrega 30,72% em vez de 30,08%.
    expect(result.resolvedOwnerMarginPercent).toBeCloseTo(30.719, 3);
  });

  it('um preço manual mais alto sobe a margem re-derivada', () => {
    const result = simulateAcademiaOwner({ ...baseInput, manualMonthlyPrice: 600 });
    expect(result.monthlyPrice).toBe(600);
    expect(result.cycleSellTotal).toBe(3600);
    // 1 − 327,8333/600 − 0,05 = 40,36%
    expect(result.resolvedOwnerMarginPercent).toBeCloseTo(40.3611, 4);
  });

  it('ignora preço manual inválido e volta ao derivado', () => {
    for (const manualMonthlyPrice of [0, -10, Number.NaN, Number.POSITIVE_INFINITY]) {
      const result = simulateAcademiaOwner({ ...baseInput, manualMonthlyPrice });
      expect(result.priceIsManual).toBe(false);
      expect(result.monthlyPrice).toBe(505);
    }
  });
});

describe('simulateAcademiaOwner — margem efetiva vs margem por venda', () => {
  it('divergem quando nem toda adesão vem de um personal', () => {
    const result = simulateAcademiaOwner({ ...baseInput, personalSales: 10 });
    expect(result.personalCommissionMonthly).toBe(252.5);
    expect(result.academyProfitMonthly).toBeCloseTo(4176.6667, 4);
    // Margem efetiva sobe (menos comissão paga); a margem por venda não muda.
    expect(result.effectiveMarginPercent).toBeCloseTo(33.0825, 4);
    expect(result.resolvedOwnerMarginPercent).toBeCloseTo(30.0825, 4);
  });
});

describe('simulateAcademiaOwner — bordas', () => {
  it('sem alunos, tudo zera sem NaN ou Infinity', () => {
    const result = simulateAcademiaOwner({ ...baseInput, students: 0, personalSales: 0 });
    for (const value of Object.values(result)) {
      if (typeof value === 'number') expect(Number.isFinite(value)).toBe(true);
    }
    expect(result.monthlyRevenue).toBe(0);
    expect(result.effectiveMarginPercent).toBe(0);
    expect(result.mix).toEqual({ pronttaPercent: 0, personalPercent: 0, academiaPercent: 100 });
  });

  it('limita personalSales ao número de alunos', () => {
    const result = simulateAcademiaOwner({ ...baseInput, students: 10, personalSales: 999 });
    expect(result.personalCommissionMonthly).toBe(10 * result.personalPerSale);
  });

  it('com margem e comissão zeradas o preço nunca fica abaixo do repasse', () => {
    const result = simulateAcademiaOwner({
      ...baseInput,
      programId: 'sono-e-energia',
      cycle: 3,
      ownerMarginPercent: 0,
      personalCommissionPercent: 0,
    });
    expect(result.repasseCycle).toBe(1013);
    expect(result.cycleSellTotal).toBe(1015); // ceil5(1013): só o degrau de R$ 5
    expect(result.cycleSellTotal).toBeGreaterThanOrEqual(result.repasseCycle);
    expect(result.effectiveMarginPercent).toBeCloseTo((2 / 1015) * 100, 9);
  });

  it('clampa margem e comissão nos limites do produto', () => {
    const result = simulateAcademiaOwner({
      ...baseInput,
      ownerMarginPercent: 999,
      personalCommissionPercent: 999,
    });
    // 70 + 20 = 90 → divisor 0,10
    expect(result.cycleSellTotal).toBe(ceil5(1967 / 0.1));
  });
});

function ceil5(value: number): number {
  return Math.ceil(value / 5) * 5;
}

// ---------------------------------------------------------------------------

describe('buildConversionScenarios', () => {
  it('projeta 1% / 3% / 5% de uma base de 800 alunos', () => {
    const result = simulateAcademiaOwner(baseInput);
    const scenarios = buildConversionScenarios(result, 6, 800);
    expect(scenarios.map((s) => s.students)).toEqual([8, 24, 40]);
    expect(scenarios[0].academyMonthlyProfit).toBeCloseTo(1215.3333, 4);
    expect(scenarios[1].academyMonthlyProfit).toBeCloseTo(3646, 4);
    expect(scenarios[2].academyMonthlyProfit).toBeCloseTo(6076.6667, 4);
    expect(scenarios[2].academyCycleProfit).toBeCloseTo(36460, 4);
  });
});

// ---------------------------------------------------------------------------

describe('calculateAcademiaDRE', () => {
  const result = simulateAcademiaOwner(baseInput);
  const dre = calculateAcademiaDRE({ result, taxPercent: 6, expenses: NO_EXPENSES });

  it('reaproveita o calculateDRE do engine com o software zerado', () => {
    expect(dre.receitaBruta).toBe(12625);
    expect(dre.impostos).toBeCloseTo(757.5, 4);
    // Programas nunca pagam software mensal.
    expect(dre.software).toBe(0);
    expect(dre.totalDespesas).toBeCloseTo(1388.75, 4);
    expect(dre.resultadoLiquido).toBeCloseTo(3040.4167, 4);
    expect(dre.margemLiquidaPct).toBeCloseTo(24.0825, 4);
  });

  it('mantém a comissão FORA do repasse à Prontta', () => {
    expect(dre.repasse).toBeCloseTo(result.pronttaMonthlyTotal, 9);
    expect(dre.repasse).not.toBeCloseTo(
      result.pronttaMonthlyTotal + result.personalCommissionMonthly,
      2,
    );
  });

  it('reconcilia com o painel: margemBruta − comissão === lucro exibido', () => {
    expect(dre.margemBruta - result.personalCommissionMonthly).toBeCloseTo(
      result.academyProfitMonthly,
      9,
    );
  });

  it('não sobrescreve o campo "outras" digitado pelo dono', () => {
    const comExtras = calculateAcademiaDRE({
      result,
      taxPercent: 6,
      expenses: { ...NO_EXPENSES, outras: 100 },
    });
    expect(comExtras.totalDespesas).toBeCloseTo(dre.totalDespesas + 100, 9);
  });
});

// ---------------------------------------------------------------------------

describe('getBuilderModules / priceCustomPackage', () => {
  it('monta os módulos do Performance no ciclo de 6 meses', () => {
    const modules = getBuilderModules('performance', 6);
    expect(modules.map((m) => m.moduleId)).toEqual([
      'cardiologia-adulto',
      'endocrinologia',
      'nutricao',
      'psicologia-adulto',
    ]);
    expect(modules.map((m) => m.quantity)).toEqual([1, 2, 3, 12]);
    expect(modules.map((m) => m.unitSellPrice)).toEqual([215, 215, 125, 125]);
    expect(modules.map((m) => m.lineTotal)).toEqual([215, 430, 375, 1500]);
  });

  it('o módulo base é o fee de plataforma com a margem padrão', () => {
    expect(getBaseModulePrice(3)).toBe(145); // ceil5(100 / 0,7 = 142,86)
    expect(getBaseModulePrice(6)).toBe(360); // ceil5(250 / 0,7 = 357,14)
    expect(getBaseModulePrice(12)).toBe(575); // ceil5(400 / 0,7 = 571,43)
  });

  it('soma o pacote personalizado completo do Performance', () => {
    const all = getBuilderModules('performance', 6).map((m) => m.moduleId);
    const custom = priceCustomPackage('performance', 6, all);
    expect(custom.baseModulePrice).toBe(360);
    expect(custom.cycleTotal).toBe(2880); // 360 + 215 + 430 + 375 + 1500
    expect(custom.monthlyPrice).toBe(480);
  });

  it('cobre os demais ciclos e programas', () => {
    const total = (programId: Parameters<typeof priceCustomPackage>[0], cycle: Cycle) => {
      const all = getBuilderModules(programId, cycle).map((m) => m.moduleId);
      return priceCustomPackage(programId, cycle, all).cycleTotal;
    };
    expect(total('performance', 3)).toBe(1575);
    expect(total('performance', 12)).toBe(4865);
    expect(total('emagrecimento-inteligente', 6)).toBe(2665);
    expect(total('longevidade-ativa', 12)).toBe(5750);
    expect(total('sono-e-energia', 6)).toBe(2925);
  });

  it('sem nenhum módulo selecionado, resta só a base', () => {
    const custom = priceCustomPackage('performance', 6, []);
    expect(custom.cycleTotal).toBe(360);
    expect(custom.lines).toHaveLength(0);
  });

  it('ignora ids que não existem no programa/ciclo', () => {
    const custom = priceCustomPackage('performance', 6, ['geriatria', 'inexistente']);
    expect(custom.cycleTotal).toBe(360);
  });
});

describe('promessa do produto: montar sai sempre mais caro que o pacote fechado', () => {
  it('vale para os 4 programas × 3 ciclos', () => {
    for (const entry of ACADEMIA_PROGRAMS) {
      for (const cycle of ACADEMIA_CYCLES) {
        const all = getBuilderModules(entry.id, cycle).map((m) => m.moduleId);
        const custom = priceCustomPackage(entry.id, cycle, all);
        const bundle = getProgramSellPrice(entry.id, cycle, DEFAULT_PROGRAMA_MARGIN);
        expect(
          custom.cycleTotal,
          `${entry.id}/${cycle}m: custom ${custom.cycleTotal} vs pacote ${bundle}`,
        ).toBeGreaterThan(bundle);
      }
    }
  });
});

// ---------------------------------------------------------------------------

describe('getAssociadoBundle', () => {
  it('sem ?preco=, usa o preço sugerido pelo engine', () => {
    const bundle = getAssociadoBundle({ programa: 'performance', ciclo: 6, preco: null }, 6);
    expect(bundle.cycleTotal).toBe(2810);
    expect(bundle.monthlyPrice).toBeCloseTo(468.3333, 4);
    expect(bundle.fromOwnerPrice).toBe(false);
    expect(bundle.composition.map((l) => l.specialtyName)).toEqual([
      'Cardiologia Adulto',
      'Endocrinologia',
      'Nutrição',
      'Psicologia Adulto',
    ]);
  });

  it('com ?preco=, respeita exatamente o valor da academia no ciclo original', () => {
    const bundle = getAssociadoBundle({ programa: 'performance', ciclo: 6, preco: 450 }, 6);
    expect(bundle.cycleTotal).toBe(2700);
    expect(bundle.monthlyPrice).toBe(450);
    expect(bundle.fromOwnerPrice).toBe(true);
  });

  it('reprojeta a margem da academia ao trocar de ciclo', () => {
    // margem do dono = 1 − 1967/3030 = 0,350825 → 3328 / 0,649175 = 5126,5 → ceil5 5130
    const bundle = getAssociadoBundle({ programa: 'performance', ciclo: 6, preco: 505 }, 12);
    expect(bundle.cycleTotal).toBe(5130);
    expect(bundle.monthlyPrice).toBeCloseTo(427.5, 4);
    expect(bundle.fromOwnerPrice).toBe(true);
  });

  it('o round-trip do simulador preserva o total do ciclo, sem centavos fantasma', () => {
    // Ciclo 12: total 4515 → mensalidade 376,25 → o link leva 376,25.
    // Em outros programas a mensalidade é dízima e o Math.round recupera o total.
    for (const cycle of ACADEMIA_CYCLES) {
      for (const entry of ACADEMIA_PROGRAMS) {
        const simulado = simulateAcademiaOwner({
          ...baseInput,
          programId: entry.id,
          cycle,
        });
        const precoNoLink = Math.round(simulado.monthlyPrice * 100) / 100;
        const bundle = getAssociadoBundle(
          { programa: entry.id, ciclo: cycle, preco: precoNoLink },
          cycle,
        );
        expect(
          bundle.cycleTotal,
          `${entry.id}/${cycle}m: link ${precoNoLink} devolveu ${bundle.cycleTotal}`,
        ).toBe(simulado.cycleSellTotal);
      }
    }
  });

  it('a composição acompanha o ciclo visualizado', () => {
    const bundle = getAssociadoBundle({ programa: 'performance', ciclo: 6, preco: null }, 12);
    expect(bundle.composition.map((l) => l.quantity)).toEqual([2, 4, 6, 18]);
  });
});

describe('compareBundleVsCustom', () => {
  it('quantifica a economia do pacote fechado', () => {
    const bundle = getAssociadoBundle({ programa: 'performance', ciclo: 6, preco: null }, 6);
    const all = getBuilderModules('performance', 6).map((m) => m.moduleId);
    const custom = priceCustomPackage('performance', 6, all);
    const comparison = compareBundleVsCustom(bundle, custom);

    expect(comparison.bundleCycleTotal).toBe(2810);
    expect(comparison.customCycleTotal).toBe(2880);
    expect(comparison.savings).toBe(70);
    expect(comparison.bundleDiscountPercent).toBeCloseTo(2.431, 3);
    expect(comparison.customPremiumPercent).toBeCloseTo(2.4911, 4);
  });
});

describe('calculateImplantationPayback', () => {
  const result = simulateAcademiaOwner(baseInput);
  const dre = calculateAcademiaDRE({ result, taxPercent: 6, expenses: NO_EXPENSES });

  it('isenta dá payback imediato', () => {
    const impl = calculateImplantationPayback({ mode: 'isento' }, dre.resultadoLiquido);
    expect(impl.value).toBe(0);
    expect(impl.paybackMonths).toEqual({ min: 0, max: 0 });
  });

  it('"a combinar" usa a faixa oficial R$ 10 mil – R$ 15 mil', () => {
    // resultado 2.672,08/mês → 10.000/2.672,08 = 3,74 ; 15.000/2.672,08 = 5,61
    const impl = calculateImplantationPayback({ mode: 'a_combinar' }, dre.resultadoLiquido);
    expect(impl.value).toBeNull();
    expect(impl.paybackMonths?.min).toBeCloseTo(3.289, 3);
    expect(impl.paybackMonths?.max).toBeCloseTo(4.934, 3);
  });

  it('valor definido dá um payback único', () => {
    const impl = calculateImplantationPayback({ mode: 'valor', value: 12_500 }, dre.resultadoLiquido);
    expect(impl.value).toBe(12_500);
    expect(impl.paybackMonths?.min).toBeCloseTo(4.111, 3);
    expect(impl.paybackMonths?.min).toBe(impl.paybackMonths?.max);
  });

  it('sem lucro não existe payback (nunca Infinity na tela)', () => {
    expect(calculateImplantationPayback({ mode: 'valor', value: 12_500 }, 0).paybackMonths).toBeNull();
    expect(calculateImplantationPayback({ mode: 'a_combinar' }, -500).paybackMonths).toBeNull();
  });

  it('isento continua zero mesmo no prejuízo — não há investimento a recuperar', () => {
    // Deliberado, e diferente dos outros modos: `value: 0` é o que distingue
    // "nada a pagar" de "payback indefinido".
    const impl = calculateImplantationPayback({ mode: 'isento' }, -500);
    expect(impl.value).toBe(0);
    expect(impl.paybackMonths).toEqual({ min: 0, max: 0 });
  });

  it('a implantação NÃO altera a DRE mensal — é investimento único', () => {
    // Mesmo racional do /proposta: consolidateProposal carrega a implantação,
    // mas calculateDRE a ignora.
    const semImplantacao = calculateAcademiaDRE({ result, taxPercent: 6, expenses: NO_EXPENSES });
    calculateImplantationPayback({ mode: 'valor', value: 15_000 }, semImplantacao.resultadoLiquido);
    expect(semImplantacao.resultadoLiquido).toBeCloseTo(3040.4167, 4);
  });
});

describe('priceExtras', () => {
  it('usa a margem de consulta do padrão oficial (30%)', () => {
    // custo 75 → ceil5(75/0,7) = 110 ; custo 130 → ceil5(130/0,7) = 190
    const { lines, total } = priceExtras([
      { specialtyId: 'nutricao', quantity: 2 },
      { specialtyId: 'cardiologia-adulto', quantity: 1 },
    ]);
    expect(lines).toHaveLength(2);
    expect(lines[0].unitSellPrice).toBe(125);
    expect(lines[1].unitSellPrice).toBe(215);
    expect(total).toBe(465); // 125×2 + 215
  });

  it('a extra custa o mesmo que o atendimento dentro do pacote', () => {
    // A planilha oficial tem UMA margem de parceiro (30%), então o desconto do
    // pacote fechado vem do preço do programa, não de um preço de avulsa inflado.
    const dentroDoPacote = getBuilderModules('performance', 6).find(
      (m) => m.specialtyId === 'cardiologia-adulto',
    );
    const avulsa = priceExtras([{ specialtyId: 'cardiologia-adulto', quantity: 1 }]);
    expect(dentroDoPacote?.unitSellPrice).toBe(215);
    expect(avulsa.lines[0].unitSellPrice).toBe(215);
  });

  it('descarta quantidades zeradas', () => {
    const { lines, total } = priceExtras([{ specialtyId: 'nutricao', quantity: 0 }]);
    expect(lines).toHaveLength(0);
    expect(total).toBe(0);
  });

  it('os módulos do builder seguem a margem de PROGRAMA (30%)', () => {
    // Comparação maçã-com-maçã com o pacote fechado, que também usa 30%.
    const modules = getBuilderModules('performance', 6);
    expect(modules.map((m) => m.unitSellPrice)).toEqual([215, 215, 125, 125]);
  });

  it('expõe só especialidades presentes nos 4 programas', () => {
    expect(EXTRA_SPECIALTY_IDS).toEqual([
      'cardiologia-adulto',
      'endocrinologia',
      'geriatria',
      'medico-generalista',
      'neurologia-adulto',
      'nutricao',
      'psicologia-adulto',
    ]);
  });
});
