// Shared BMR/TDEE/macro math — the same formulas onboarding.tsx uses,
// extracted so the Settings -> Goal editor (and brain.ts's continuous
// recomputeTargets) can recompute a profile's targets without duplicating
// (and risking drifting from) the onboarding logic. calculateDynamicSurplus/
// Deficit live here (not brain.ts) specifically so brain.ts can import
// calculatePlan from this file without a circular import.

export type Intensity = 'sedentary' | 'light' | 'moderate' | 'very_active' | 'extra_active';
export type Goal = 'bulk' | 'cut' | 'maintain';
export type BulkStyle = 'lean' | 'aggressive';
export type CutStyle = 'lean' | 'aggressive';

export const ACTIVITY_MULT: Record<Intensity, number> = {
  sedentary: 1.2,
  light: 1.375,
  moderate: 1.55,
  very_active: 1.725,
  extra_active: 1.9,
};

export const INTENSITY_LABELS: Record<Intensity, string> = {
  sedentary: 'Sedentary',
  light: 'Lightly Active',
  moderate: 'Moderately Active',
  very_active: 'Very Active',
  extra_active: 'Extra Active',
};

// What someone's day looks like outside of training — the NEAT (non-exercise
// activity) side of TDEE, kept separate from training volume below since a
// desk worker and a construction worker who both lift 5x/week burn very
// different daily totals.
export type JobActivity = 'desk_sedentary' | 'desk_walking' | 'physical';

export const JOB_ACTIVITY_OPTIONS: { value: JobActivity; label: string; desc: string; icon: string }[] = [
  { value: 'desk_sedentary', label: 'Desk Job', desc: 'Mostly sitting, minimal walking', icon: '🪑' },
  { value: 'desk_walking', label: 'Desk Job + Walking', desc: 'Desk job, but walk 3–4km a day', icon: '🚶' },
  { value: 'physical', label: 'Physical / Ground Job', desc: 'On your feet, manual labor, physically demanding work', icon: '🏗️' },
];

type TrainingTier = 'none' | 'low' | 'moderate' | 'high' | 'veryHigh';

function trainingTier(weeklyHours: number): TrainingTier {
  if (weeklyHours <= 0) return 'none';
  if (weeklyHours <= 3) return 'low';
  if (weeklyHours <= 6) return 'moderate';
  if (weeklyHours <= 10) return 'high';
  return 'veryHigh';
}

const INTENSITY_MATRIX: Record<JobActivity, Record<TrainingTier, Intensity>> = {
  desk_sedentary: { none: 'sedentary', low: 'light', moderate: 'moderate', high: 'very_active', veryHigh: 'extra_active' },
  desk_walking: { none: 'light', low: 'moderate', moderate: 'moderate', high: 'very_active', veryHigh: 'extra_active' },
  physical: { none: 'moderate', low: 'very_active', moderate: 'very_active', high: 'extra_active', veryHigh: 'extra_active' },
};

/**
 * Derives the Harris-Benedict activity bucket (and its multiplier) from how
 * demanding someone's day job is plus how much they actually train —
 * replaces asking the user to pick a single "Activity Level" bucket that
 * conflated both.
 */
export function deriveIntensity(jobActivity: JobActivity, trainingDays: number, trainingHoursPerSession: number): Intensity {
  const weeklyHours = trainingDays * trainingHoursPerSession;
  return INTENSITY_MATRIX[jobActivity][trainingTier(weeklyHours)];
}

export interface PlanInput {
  height: number;
  weight: number;
  age: number;
  sex: 'male' | 'female';
  bodyFat?: number;
  intensity: Intensity;
  goal: Goal;
  bulkStyle?: BulkStyle;
  cutStyle?: CutStyle;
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
  const { height: h, weight: w, age: a, sex, bodyFat, intensity, goal, bulkStyle, cutStyle, targetWeight, targetMonths } = input;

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
    surplus = -calculateDynamicDeficit(w, targetWeight || w, targetMonths || 0, cutStyle || 'lean');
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

/** Single source of truth for the safe min/max daily surplus (bulk) or
 *  deficit (cut) magnitude for a given style — also used by brain.ts's
 *  checkGoalSafety to know what "safe" means without duplicating the numbers. */
export function getSafeRateRange(goal: 'bulk' | 'cut', style: 'lean' | 'aggressive'): { min: number; max: number } {
  if (goal === 'bulk') return style === 'aggressive' ? { min: 300, max: 600 } : { min: 150, max: 350 };
  return style === 'aggressive' ? { min: 500, max: 1000 } : { min: 250, max: 500 };
}

export function calculateDynamicSurplus(
  currentWeight: number,
  targetWeight: number,
  targetMonths: number,
  bulkStyle: BulkStyle
): number {
  const weightToGain = targetWeight - currentWeight;
  const totalDays = targetMonths * 30.4375;
  const { min, max } = getSafeRateRange('bulk', bulkStyle);

  if (!targetMonths || targetMonths <= 0 || weightToGain <= 0) {
    return bulkStyle === 'aggressive' ? 500 : 250;
  }

  // Core Thermodynamic Formula (7700 kcal per 1kg body mass)
  const calculatedSurplus = (weightToGain * 7700) / totalDays;

  return Math.round(Math.max(min, Math.min(calculatedSurplus, max)));
}

/**
 * Same idea as calculateDynamicSurplus, mirrored for cuts — previously cuts
 * had one undifferentiated 250-1000 kcal deficit range regardless of pace.
 * Lean = muscle-sparing, slower. Aggressive = faster fat loss, more muscle-
 * loss risk accepted. Returns a POSITIVE number (the deficit magnitude) —
 * callers subtract it from TDEE.
 */
export function calculateDynamicDeficit(
  currentWeight: number,
  targetWeight: number,
  targetMonths: number,
  cutStyle: CutStyle
): number {
  const weightToLose = currentWeight - targetWeight;
  const totalDays = targetMonths * 30.4375;
  const { min, max } = getSafeRateRange('cut', cutStyle);

  if (!targetMonths || targetMonths <= 0 || weightToLose <= 0) {
    return cutStyle === 'aggressive' ? 750 : 400;
  }

  const calculatedDeficit = (weightToLose * 7700) / totalDays;

  return Math.round(Math.max(min, Math.min(calculatedDeficit, max)));
}
