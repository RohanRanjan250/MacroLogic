import { DailyLog, Profile } from '../store';

/**
 * Gaussian Weighted Moving Average for weight smoothing.
 * σ = 2, window = 7 days
 */
export function gaussianSmooth(weights: { date: string; weight: number }[]): { date: string; weight: number }[] {
  if (weights.length === 0) return [];
  const sigma = 2;
  const windowSize = 7;
  const half = Math.floor(windowSize / 2);

  const kernel: number[] = [];
  let kernelSum = 0;
  for (let i = -half; i <= half; i++) {
    const val = Math.exp(-(i * i) / (2 * sigma * sigma));
    kernel.push(val);
    kernelSum += val;
  }
  const normalizedKernel = kernel.map(k => k / kernelSum);

  return weights.map((entry, idx) => {
    let smoothed = 0;
    let usedKernelSum = 0;
    for (let j = -half; j <= half; j++) {
      const neighborIdx = idx + j;
      if (neighborIdx >= 0 && neighborIdx < weights.length) {
        const ki = j + half;
        smoothed += weights[neighborIdx].weight * normalizedKernel[ki];
        usedKernelSum += normalizedKernel[ki];
      }
    }
    return { date: entry.date, weight: smoothed / usedKernelSum };
  });
}

/**
 * 10-day rolling Exponential Moving Average
 */
export function ema10(values: number[]): number[] {
  if (values.length === 0) return [];
  const k = 2 / (10 + 1); // smoothing factor
  const result: number[] = [values[0]];
  for (let i = 1; i < values.length; i++) {
    result.push(values[i] * k + result[i - 1] * (1 - k));
  }
  return result;
}

/**
 * Calculate current expenditure from logs:
 * Expenditure = Average Calories In - (ΔWeightTrend × 7700)
 * Uses last 10 days of data.
 */
export function calcExpenditure(logs: DailyLog[]): number | null {
  const recent = logs
    .filter(l => l.weight != null && l.calories > 0)
    .sort((a, b) => a.date.localeCompare(b.date))
    .slice(-10);

  if (recent.length < 3) return null;

  const avgCalories = recent.reduce((s, l) => s + l.calories, 0) / recent.length;

  const smoothedWeights = gaussianSmooth(
    recent.map(l => ({ date: l.date, weight: l.weight! }))
  );

  const firstWeight = smoothedWeights[0].weight;
  const lastWeight = smoothedWeights[smoothedWeights.length - 1].weight;
  const days = recent.length;
  const deltaWeightPerDay = (lastWeight - firstWeight) / days;
  const deltaWeightPer7 = deltaWeightPerDay * 7;

  return Math.round(avgCalories - deltaWeightPer7 * 7700 / 7);
}

/**
 * Check if we should auto-adjust the calorie budget.
 * Every 10 days, compare weight trend slope vs goal rate.
 */
export function checkAutoAdjust(
  logs: DailyLog[],
  profile: Profile
): { shouldAdjust: boolean; newBudget: number; reason: string } {
  const sorted = logs
    .filter(l => l.weight != null)
    .sort((a, b) => a.date.localeCompare(b.date));

  if (sorted.length < 10) {
    return { shouldAdjust: false, newBudget: profile.calorieBudget, reason: 'Not enough data (need 10+ days)' };
  }

  const last10 = sorted.slice(-10);
  const smoothed = gaussianSmooth(last10.map(l => ({ date: l.date, weight: l.weight! })));

  const startW = smoothed[0].weight;
  const endW = smoothed[smoothed.length - 1].weight;
  const actualChangePerWeek = ((endW - startW) / 10) * 7; // kg/week

  // Desired rate based on goal
  let desiredRate = 0; // kg/week
  if (profile.goal === 'bulk') {
    desiredRate = profile.bulkStyle === 'aggressive' ? 0.5 : 0.25;
  } else if (profile.goal === 'cut') {
    desiredRate = -0.5;
  }

  const diff = desiredRate - actualChangePerWeek;

  if (Math.abs(diff) < 0.05) {
    return { shouldAdjust: false, newBudget: profile.calorieBudget, reason: 'On track' };
  }

  // Adjust: each 0.1 kg/wk diff ≈ 110 kcal/day (7700/7/10)
  const adjustment = Math.round(Math.max(-100, Math.min(100, diff * 200)));
  const newBudget = profile.calorieBudget + adjustment;

  return {
    shouldAdjust: true,
    newBudget,
    reason: diff > 0
      ? `Weight gain is slower than target. Budget increased by ${adjustment} kcal.`
      : `Weight change is faster than target. Budget adjusted by ${adjustment} kcal.`,
  };
}

/**
 * Get weight trend data for charting
 */
export function getWeightTrend(logs: DailyLog[]): { dates: string[]; raw: number[]; smoothed: number[] } {
  const withWeight = logs
    .filter(l => l.weight != null)
    .sort((a, b) => a.date.localeCompare(b.date));

  if (withWeight.length === 0) return { dates: [], raw: [], smoothed: [] };

  const raw = withWeight.map(l => l.weight!);
  const entries = withWeight.map(l => ({ date: l.date, weight: l.weight! }));
  const smoothedEntries = gaussianSmooth(entries);

  return {
    dates: withWeight.map(l => l.date.slice(5)), // MM-DD
    raw,
    smoothed: smoothedEntries.map(e => e.weight),
  };
}

/**
 * Calculate protein streak (consecutive days hitting protein target)
 */
export function getProteinStreak(logs: DailyLog[], targetProtein: number): number {
  const sorted = [...logs].sort((a, b) => b.date.localeCompare(a.date));
  let streak = 0;
  for (const log of sorted) {
    if (log.protein >= targetProtein * 0.9) {
      streak++;
    } else {
      break;
    }
  }
  return streak;
}
