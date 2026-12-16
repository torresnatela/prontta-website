import { describe, expect, it } from 'vitest';
import { DEFAULT_PROGRAMA_MARGIN } from './constants';
import {
  getConsultationCost,
  getProgramOfficialMonthly,
  getProgramOfficialPrice,
  getProgramRepasse,
  getProgramSellPrice,
  getShiftMultiple,
} from './engine';
import { PROGRAMS } from './programs';
import { SPECIALTIES } from './specialties';
import type { PlanId } from './types';

/**
 * Golden fixture da tabela oficial de especialidades
 * (`[nome, valorHora, consH_pop, consH_int, consH_prem]`). Custo por consulta e múltiplo de
 * plantão esperados por plano [popular, intermediário, premium]. Trava erros de digitação.
 */
const GOLDEN: Record<string, { costs: [number, number, number]; shifts: [number, number, number] }> = {
  'cardiologia-adulto': { costs: [150, 190, 375], shifts: [10, 8, 4] },
  dermatologia: { costs: [150, 190, 375], shifts: [10, 8, 4] },
  endocrinologia: { costs: [150, 190, 375], shifts: [10, 8, 4] },
  fonoaudiologia: { costs: [145, 95, 190], shifts: [6, 8, 4] },
  gastroenterologia: { costs: [150, 190, 375], shifts: [10, 8, 4] },
  geriatria: { costs: [190, 235, 470], shifts: [10, 8, 4] },
  'ginecologia-obstetricia': { costs: [150, 190, 375], shifts: [10, 8, 4] },
  hematologia: { costs: [190, 235, 470], shifts: [10, 8, 4] },
  hepatologia: { costs: [250, 315, 625], shifts: [10, 8, 4] },
  infectologia: { costs: [190, 235, 470], shifts: [10, 8, 4] },
  'medicina-da-familia': { costs: [150, 190, 375], shifts: [10, 8, 4] },
  'medico-generalista': { costs: [90, 110, 220], shifts: [10, 8, 4] },
  nefrologia: { costs: [190, 235, 470], shifts: [10, 8, 4] },
  'neurologia-adulto': { costs: [190, 235, 470], shifts: [10, 8, 4] },
  neuropediatria: { costs: [315, 395, 785], shifts: [10, 8, 4] },
  nutricao: { costs: [85, 95, 125], shifts: [6, 6, 4] },
  nutrologia: { costs: [165, 205, 410], shifts: [10, 8, 4] },
  oftalmologia: { costs: [150, 190, 375], shifts: [10, 8, 4] },
  ortopedia: { costs: [150, 190, 375], shifts: [10, 8, 4] },
  otorrinolaringologia: { costs: [150, 190, 375], shifts: [10, 8, 4] },
  pediatria: { costs: [190, 235, 470], shifts: [10, 8, 4] },
  pneumologia: { costs: [190, 235, 470], shifts: [10, 8, 4] },
  proctologia: { costs: [190, 235, 470], shifts: [10, 8, 4] },
  'psicologia-adulto': { costs: [85, 65, 125], shifts: [6, 8, 4] },
  'psicologia-infantil': { costs: [145, 145, 190], shifts: [6, 6, 4] },
  'psiquiatria-adulto': { costs: [150, 190, 375], shifts: [10, 8, 4] },
  'psiquiatria-infantil': { costs: [225, 285, 565], shifts: [10, 8, 4] },
  reumatologia: { costs: [190, 235, 470], shifts: [10, 8, 4] },
  urologia: { costs: [150, 190, 375], shifts: [10, 8, 4] },
};

const PLANS: PlanId[] = ['popular', 'intermediario', 'premium'];

describe('catálogo de especialidades (golden da tabela oficial)', () => {
  it('tem exatamente as 29 especialidades da tabela', () => {
    expect(SPECIALTIES.map((s) => s.id).sort()).toEqual(Object.keys(GOLDEN).sort());
  });

  it.each(Object.entries(GOLDEN))('%s: custos e plantões por plano', (id, expected) => {
    PLANS.forEach((plan, i) => {
      expect(getConsultationCost(id, plan), `custo ${id}/${plan}`).toBe(expected.costs[i]);
      expect(getShiftMultiple(id, plan), `plantão ${id}/${plan}`).toBe(expected.shifts[i]);
    });
  });

  it('toda especialidade tem nome legível', () => {
    for (const s of SPECIALTIES) {
      expect(s.name.length).toBeGreaterThan(2);
    }
  });
});

describe('catálogo de programas (custo-base oficial)', () => {
  /**
   * [3m, 6m, 12m] — custo vigente do programa (aba 4, coluna D "Custo consultas"):
   * ROUND(custo-base da coluna I × 0,37 ÷ divisor atual 0,32).
   */
  const GOLDEN_COSTS: Record<string, [number, number, number]> = {
    performance: [976, 1717, 2928],
    'emagrecimento-inteligente': [826, 1567, 2627],
    'mente-em-equilibrio': [657, 1314, 2208],
    'desenvolvimento-infantil': [1892, 3783, 6098],
    'desenvolvimento-adolescente': [1411, 2821, 4194],
    'mulher-plena': [976, 2018, 3228],
    'fertilidade-e-vida': [1126, 2018, 3228],
    'respirar-livre': [1014, 1944, 3042],
    'saude-capilar': [620, 1005, 1709],
    'longevidade-ativa': [1126, 2018, 3417],
    'coracao-em-dia': [976, 1717, 2627],
    'sono-e-energia': [913, 1742, 3079],
  };

  /**
   * [3m, 6m, 12m] — preço DERIVADO na margem padrão de 30%.
   * É a coluna "Ref. calc. ÷0,70" da aba 4, não o preço de tabela (ver GOLDEN_V8).
   */
  const GOLDEN_SELL_30: Record<string, [number, number, number]> = {
    performance: [1540, 2810, 4755],
    'emagrecimento-inteligente': [1325, 2600, 4325],
    'mente-em-equilibrio': [1085, 2235, 3730],
    'desenvolvimento-infantil': [2850, 5765, 9285],
    'desenvolvimento-adolescente': [2160, 4390, 6565],
    'mulher-plena': [1540, 3240, 5185],
    'fertilidade-e-vida': [1755, 3240, 5185],
    'respirar-livre': [1595, 3135, 4920],
    'saude-capilar': [1030, 1795, 3015],
    'longevidade-ativa': [1755, 3240, 5455],
    'coracao-em-dia': [1540, 2810, 4325],
    'sono-e-energia': [1450, 2850, 4970],
  };

  /** [3m, 6m, 12m] — coluna "Preço paciente V8": o preço de tabela ao paciente. */
  const GOLDEN_V8: Record<string, [number, number, number]> = {
    performance: [1350, 2700, 4200],
    'emagrecimento-inteligente': [1200, 2400, 3900],
    'mente-em-equilibrio': [1050, 2100, 3300],
    'desenvolvimento-infantil': [2550, 5100, 8400],
    'desenvolvimento-adolescente': [1950, 3900, 6000],
    'mulher-plena': [1350, 3000, 4800],
    'fertilidade-e-vida': [1650, 3000, 4800],
    'respirar-livre': [1500, 3000, 4500],
    'saude-capilar': [1050, 1800, 2700],
    'longevidade-ativa': [1650, 3000, 4800],
    'coracao-em-dia': [1350, 2700, 3900],
    'sono-e-energia': [1350, 2700, 4500],
  };

  const CYCLES = [3, 6, 12] as const;
  const FEE = { 3: 100, 6: 250, 12: 400 } as const;

  it('tem exatamente os 12 programas da linha', () => {
    expect(PROGRAMS.map((p) => p.id).sort()).toEqual(Object.keys(GOLDEN_COSTS).sort());
  });

  it.each(Object.entries(GOLDEN_COSTS))('%s: repasse = custo-base + fee por ciclo', (id, costs) => {
    CYCLES.forEach((cycle, i) => {
      expect(getProgramRepasse(id, cycle), `repasse ${id}/${cycle}m`).toBe(costs[i] + FEE[cycle]);
    });
  });

  it.each(Object.entries(GOLDEN_SELL_30))('%s: preço ao paciente na margem padrão 30%', (id, sell) => {
    CYCLES.forEach((cycle, i) => {
      expect(getProgramSellPrice(id, cycle, DEFAULT_PROGRAMA_MARGIN), `venda ${id}/${cycle}m`).toBe(
        sell[i],
      );
    });
  });

  it.each(Object.entries(GOLDEN_V8))('%s: preço de tabela V8 ao paciente', (id, prices) => {
    CYCLES.forEach((cycle, i) => {
      expect(getProgramOfficialPrice(id, cycle), `V8 ${id}/${cycle}m`).toBe(prices[i]);
    });
  });

  it('o preço de tabela V8 sempre cobre o repasse à Prontta', () => {
    // Com a margem Prontta em 45% (desde 16/11/2026) o V8 ficou ABAIXO do preço
    // derivado na margem padrão de 30% em quase todos os ciclos — a planilha
    // manteve o V8. O mínimo que ele precisa garantir é não vender abaixo do repasse.
    for (const id of Object.keys(GOLDEN_COSTS)) {
      CYCLES.forEach((cycle) => {
        expect(getProgramOfficialPrice(id, cycle), `V8 ${id}/${cycle}m`).toBeGreaterThan(
          getProgramRepasse(id, cycle),
        );
      });
    }
  });

  it('deriva a mensalidade oficial dividindo o preço de tabela pelo ciclo', () => {
    expect(getProgramOfficialMonthly('performance', 6)).toBe(450);
    expect(getProgramOfficialMonthly('performance', 12)).toBe(350);
    expect(getProgramOfficialMonthly('saude-capilar', 12)).toBe(225);
  });

  it('toda composição referencia especialidades válidas com quantidades positivas', () => {
    const validIds = new Set(SPECIALTIES.map((s) => s.id));
    for (const program of PROGRAMS) {
      expect(program.description.length).toBeGreaterThan(10);
      expect(program.channels.length).toBeGreaterThan(0);
      for (const cycle of CYCLES) {
        const composition = program.compositionByCycle[cycle];
        expect(composition.length, `${program.id}/${cycle}m`).toBeGreaterThan(0);
        for (const item of composition) {
          expect(validIds.has(item.specialtyId), `${program.id}/${cycle}m → ${item.specialtyId}`).toBe(true);
          expect(item.quantity).toBeGreaterThan(0);
        }
      }
    }
  });
});
