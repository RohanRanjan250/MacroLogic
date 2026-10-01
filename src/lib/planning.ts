// Shared BMR/TDEE/macro math — the same formulas onboarding.tsx uses,
// extracted so the Settings -> Goal editor can recompute a profile's targets
// without duplicating (and risking drifting from) the onboarding logic.
import { calculateDynamicSurplus } from './brain';

export type Intensity = 'sedentary' | 'light' | 'moderate' | 'very_active' | 'extra_active';
export type Goal = 'bulk' | 'cut' | 'maintain';
export type BulkStyle = 'lean' | 'aggressive';

export const ACTIVITY_MULT: Record<Intensity, number> = {
  sedentary: 1.2,
  light: 1.375,
  moderate: 1.55,
  very_active: 1.725,
  extra_active: 1.9,
};

export interface PlanInput {
  height: number;
  weight: number;
  age: number;
  sex: 'male' | 'female';
  bodyFat?: number;
  intensity: Intensity;
  goal: Goal;
  bulkStyle?: BulkStyle;
  targetWeight?: number;
  targetMonths?: number;
}

export interface PlanResult {
  bmr: number;
  tdee: number;
  calorieBudget: number;
  protein: number;
  fat: number;
  carbs: number;
}

export function calculatePlan(input: PlanInput): PlanResult {
  const { height: h, weight: w, age: a, sex, bodyFat, intensity, goal, bulkStyle, targetWeight, targetMonths } = input;

  let bmr = 0;
  if (bodyFat != null && bodyFat > 0 && bodyFat < 100) {
    const lbm = w * (1 - bodyFat / 100);
    bmr = 370 + 21.6 * lbm;
  } else {
    bmr = sex === 'male' ? 10 * w + 6.25 * h - 5 * a + 5 : 10 * w + 6.25 * h - 5 * a - 161;
  }

  const tdee = Math.round(bmr * ACTIVITY_MULT[intensity]);

  let surplus = 0;
  if (goal === 'bulk') {
    surplus = calculateDynamicSurplus(w, targetWeight || w, targetMonths || 0, bulkStyle || 'lean');
  } else if (goal === 'cut') {
    const wToLose = w - (targetWeight || w);
    const totalDays = (targetMonths || 0) * 30.4375;
    if (wToLose > 0 && totalDays > 0) {
      const def = (wToLose * 7700) / totalDays;
      surplus = -Math.max(250, Math.min(def, 1000));
      surplus = Math.round(surplus);
    } else {
      surplus = -500;
    }
  }

  const calorieBudget = tdee + surplus;

  const proteinMult = goal === 'cut' ? 2.4 : goal === 'bulk' ? 2.0 : 2.2;
  const protein = Math.round(w * proteinMult);

  const fatFromPct = Math.round((calorieBudget * 0.25) / 9);
  const fatFloor = Math.round(w * 0.8);
  const fatCeiling = Math.round(w * 1.2);
  const fat = Math.max(fatFloor, Math.min(fatCeiling, fatFromPct));

  const carbCals = calorieBudget - protein * 4 - fat * 9;
  const carbs = Math.max(0, Math.round(carbCals / 4));

  return { bmr: Math.round(bmr), tdee, calorieBudget, protein, fat, carbs };
}
