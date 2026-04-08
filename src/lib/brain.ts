import { DailyLog, WorkoutLog, Profile, BrainInsight } from '../store';
import { gaussianSmooth } from './expenditure';

// ——————————————————————————————————————————————
// 1. OUTLIER DETECTION
// ——————————————————————————————————————————————

function mean(arr: number[]): number {
  return arr.reduce((s, v) => s + v, 0) / arr.length;
}

function stddev(arr: number[]): number {
  const m = mean(arr);
  return Math.sqrt(arr.reduce((s, v) => s + (v - m) ** 2, 0) / arr.length);
}

/**
 * Filter out outlier days (> 2.5 SD from 14-day mean).
 * Returns only "clean" logs for expenditure calculation.
 */
export function filterOutliers(logs: DailyLog[]): DailyLog[] {
  if (logs.length < 5) return logs;

  const cals = logs.filter(l => l.calories > 0).map(l => l.calories);
  const weights = logs.filter(l => l.weight != null).map(l => l.weight!);

  const calMean = mean(cals);
  const calSD = stddev(cals);
  const weightMean = weights.length > 0 ? mean(weights) : 0;
  const weightSD = weights.length > 0 ? stddev(weights) : 0;

  return logs.filter(l => {
    // Calorie outlier check
    if (l.calories > 0 && calSD > 0) {
      if (Math.abs(l.calories - calMean) > 2.5 * calSD) return false;
    }
    // Weight outlier check
    if (l.weight != null && weightSD > 0) {
      if (Math.abs(l.weight - weightMean) > 2.5 * weightSD) return false;
    }
    return true;
  });
}

// ——————————————————————————————————————————————
// 2. METABOLIC MIRROR (Nightly Truth Check)
// ——————————————————————————————————————————————

interface TruthCheckResult {
  newExpenditure: number;
  delta: number;         // how much it shifted
  explanation: string;
}

/**
 * Compares expected weight delta vs actual over 14-day window.
 * If actual differs from expected, adjusts expenditure by 5%.
 */
export function runTruthCheck(
  logs: DailyLog[],
  profile: Profile
): TruthCheckResult | null {
  const recent = logs
    .filter(l => l.weight != null && l.calories > 0)
    .sort((a, b) => a.date.localeCompare(b.date))
    .slice(-14);

  if (recent.length < 7) return null;

  // Filter outliers
  const clean = filterOutliers(recent);
  if (clean.length < 5) return null;

  const avgCalIn = mean(clean.map(l => l.calories));

  // Actual weight change (smoothed)
  const smoothed = gaussianSmooth(clean.map(l => ({ date: l.date, weight: l.weight! })));
  const actualDelta = smoothed[smoothed.length - 1].weight - smoothed[0].weight;
  const days = clean.length;

  // Current estimate
  const currentExp = profile.learnedExpenditure || profile.tdee;

  // Expected weight change = (avgCalIn - currentExp) * days / 7700
  const expectedDelta = ((avgCalIn - currentExp) * days) / 7700;

  // Error = actual - expected
  const error = actualDelta - expectedDelta;

  // If there's meaningful error, adjust by 5%
  if (Math.abs(error) < 0.05) {
    return { newExpenditure: currentExp, delta: 0, explanation: 'Expenditure on track.' };
  }

  // error > 0 means gained more than expected → expenditure is lower than thought
  // error < 0 means gained less than expected → expenditure is higher than thought
  const calorieError = (error * 7700) / days; // kcal/day
  const adjustment = Math.round(calorieError * -0.05 * 20); // 5% correction
  const clamped = Math.max(-150, Math.min(150, adjustment));
  const newExp = Math.round(currentExp + clamped);

  const direction = clamped > 0 ? 'higher' : 'lower';
  const explanation = `Your metabolism is ~${Math.abs(clamped)} kcal/day ${direction} than estimated. Expenditure updated from ${currentExp} → ${newExp} kcal.`;

  return { newExpenditure: newExp, delta: clamped, explanation };
}

// ——————————————————————————————————————————————
// 3. PERFORMANCE-FUEL CORRELATION
// ——————————————————————————————————————————————

interface PerformanceCorrelation {
  insight: string;
  carbThreshold: number;
  volumeBoost: number; // percentage
  dayOfWeek: string;
}

/**
 * After 30+ days, looks for patterns:
 * "When carbs > X on day before workout, volume is Y% higher"
 */
export function findPerformanceCorrelations(
  dailyLogs: DailyLog[],
  workoutLogs: WorkoutLog[]
): PerformanceCorrelation[] {
  if (dailyLogs.length < 30 || workoutLogs.length < 8) return [];

  const correlations: PerformanceCorrelation[] = [];
  const dayNames = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

  // Group workouts by day of week
  const workoutsByDay = new Map<number, { volume: number; prevDayCarbs: number }[]>();

  for (const workout of workoutLogs) {
    const wDate = new Date(workout.date);
    const dow = wDate.getDay();

    // Total volume for this session
    let volume = 0;
    workout.exercises.forEach(ex => {
      ex.sets.forEach(s => { volume += s.weight * s.reps; });
    });

    // Previous day's carbs
    const prevDate = new Date(wDate);
    prevDate.setDate(prevDate.getDate() - 1);
    const prevStr = prevDate.toISOString().split('T')[0];
    const prevLog = dailyLogs.find(l => l.date === prevStr);
    if (!prevLog) continue;

    if (!workoutsByDay.has(dow)) workoutsByDay.set(dow, []);
    workoutsByDay.get(dow)!.push({ volume, prevDayCarbs: prevLog.carbs });
  }

  // Analyze each day
  for (const [dow, entries] of workoutsByDay) {
    if (entries.length < 4) continue;

    const carbValues = entries.map(e => e.prevDayCarbs);
    const medianCarbs = carbValues.sort((a, b) => a - b)[Math.floor(carbValues.length / 2)];

    const highCarb = entries.filter(e => e.prevDayCarbs > medianCarbs);
    const lowCarb = entries.filter(e => e.prevDayCarbs <= medianCarbs);

    if (highCarb.length < 2 || lowCarb.length < 2) continue;

    const avgHighVol = mean(highCarb.map(e => e.volume));
    const avgLowVol = mean(lowCarb.map(e => e.volume));

    const boost = ((avgHighVol - avgLowVol) / avgLowVol) * 100;

    if (boost > 5) {
      correlations.push({
        insight: `When carbs > ${Math.round(medianCarbs)}g on ${dayNames[(dow + 6) % 7]}, your ${dayNames[dow]} volume is ${Math.round(boost)}% higher.`,
        carbThreshold: Math.round(medianCarbs),
        volumeBoost: Math.round(boost),
        dayOfWeek: dayNames[dow],
      });
    }
  }

  return correlations;
}

// ——————————————————————————————————————————————
// 4. RPE + VOLUME FATIGUE (Deload Watchdog)
// ——————————————————————————————————————————————

interface DeloadResult {
  shouldDeload: boolean;
  reason: string;
  type: 'rpe_overload' | 'cns_fatigue' | 'none';
}

/**
 * Checks two fatigue signals:
 * 1) Average RPE >= 9.5 for 3+ consecutive sessions
 * 2) Volume drops > 10% over 2 consecutive sessions while RPE stays high
 */
export function checkDeloadNeeded(workoutLogs: WorkoutLog[]): DeloadResult {
  const sorted = [...workoutLogs].sort((a, b) => a.date.localeCompare(b.date));
  if (sorted.length < 3) return { shouldDeload: false, reason: '', type: 'none' };

  const last5 = sorted.slice(-5);

  // Calculate avg RPE and total volume per session
  const sessionStats = last5.map(w => {
    let totalRPE = 0;
    let setCount = 0;
    let volume = 0;
    w.exercises.forEach(ex => {
      ex.sets.forEach(s => {
        totalRPE += s.rpe;
        setCount++;
        volume += s.weight * s.reps;
      });
    });
    return { date: w.date, avgRPE: setCount > 0 ? totalRPE / setCount : 0, volume };
  });

  // Check 1: RPE overload (3+ consecutive sessions with avg RPE >= 9.5)
  const last3 = sessionStats.slice(-3);
  const allHighRPE = last3.every(s => s.avgRPE >= 9.5);
  if (allHighRPE) {
    return {
      shouldDeload: true,
      reason: `You've hit 100% intensity for ${last3.length} sessions straight. Recovery metrics are dropping. Suggesting a 20% deload for your next session to prevent injury.`,
      type: 'rpe_overload',
    };
  }

  // Check 2: CNS fatigue (volume drops >10% over 2 sessions while RPE is still high >=8)
  if (sessionStats.length >= 3) {
    const recent = sessionStats.slice(-3);
    const volDrop1 = (recent[0].volume - recent[1].volume) / recent[0].volume;
    const volDrop2 = (recent[1].volume - recent[2].volume) / recent[1].volume;

    const rpeStillHigh = recent[1].avgRPE >= 8 && recent[2].avgRPE >= 8;
    const volumeDropping = volDrop1 > 0.10 || volDrop2 > 0.10;

    if (rpeStillHigh && volumeDropping) {
      const dropPct = Math.round(Math.max(volDrop1, volDrop2) * 100);
      return {
        shouldDeload: true,
        reason: `Your strength dropped ${dropPct}% despite high effort (RPE ${recent[2].avgRPE.toFixed(1)}). Your nervous system is fried. Take a deload week — reduce weight by 40% and focus on form.`,
        type: 'cns_fatigue',
      };
    }
  }

  return { shouldDeload: false, reason: '', type: 'none' };
}

// ——————————————————————————————————————————————
// 5. PLATEAU BREAKER
// ——————————————————————————————————————————————

interface PlateauResult {
  isPlateaued: boolean;
  extraCalories: number;
  suggestion: string;
}

/**
 * If weight trend flat for 10+ days during a bulk,
 * calculates exact kcal to add to break the plateau.
 */
export function checkPlateau(logs: DailyLog[], profile: Profile): PlateauResult {
  const withWeight = logs
    .filter(l => l.weight != null)
    .sort((a, b) => a.date.localeCompare(b.date))
    .slice(-14);

  if (withWeight.length < 10) {
    return { isPlateaued: false, extraCalories: 0, suggestion: '' };
  }

  const smoothed = gaussianSmooth(withWeight.map(l => ({ date: l.date, weight: l.weight! })));
  const last10 = smoothed.slice(-10);

  const startW = last10[0].weight;
  const endW = last10[last10.length - 1].weight;
  const change = endW - startW;

  // "Flat" = less than 0.15 kg change in 10 days
  const isFlat = Math.abs(change) < 0.15;

  if (!isFlat || profile.goal === 'maintain') {
    return { isPlateaued: false, extraCalories: 0, suggestion: '' };
  }

  // For bulk: need to add calories
  // For cut: weight should be dropping, but isn't → reduce calories
  if (profile.goal === 'bulk') {
    const targetRate = profile.bulkStyle === 'aggressive' ? 0.5 : 0.25; // kg/week
    const neededKcalPerDay = Math.round((targetRate / 7) * 7700);
    const extra = Math.round(neededKcalPerDay * 0.5); // add half the gap

    return {
      isPlateaued: true,
      extraCalories: extra,
      suggestion: `Weight trend is stagnant at ${endW.toFixed(1)}kg. To maintain a ${profile.bulkStyle} bulk rate, add ~${extra} kcal/day. Try adding 15g peanut butter to your evening snack.`,
    };
  } else {
    // Cut: weight not dropping
    return {
      isPlateaued: true,
      extraCalories: -150,
      suggestion: `Weight hasn't budged in 10 days. Try reducing daily intake by 150 kcal or adding 20 min of cardio.`,
    };
  }
}

// ——————————————————————————————————————————————
// 6. MICRONUTRIENT GAP ESTIMATION
// ——————————————————————————————————————————————

interface NutrientGap {
  nutrient: string;
  currentPct: number; // % of target
  suggestion: string;
}

/**
 * Rough micronutrient estimation from macro patterns.
 * Uses protein intake as proxy for B12/Iron, and carbs for fiber/folate.
 */
export function checkMicronutrientGaps(logs: DailyLog[], profile: Profile): NutrientGap[] {
  const last7 = logs.slice(-7);
  if (last7.length < 5) return [];

  const gaps: NutrientGap[] = [];
  const avgProtein = mean(last7.map(l => l.protein));
  const avgCarbs = mean(last7.map(l => l.carbs));
  const targetProtein = profile.protein;

  // B12 proxy: protein intake < 70% target suggests low animal product intake
  const b12Pct = Math.min(100, Math.round((avgProtein / targetProtein) * 100));
  if (b12Pct < 70) {
    gaps.push({
      nutrient: 'B12',
      currentPct: b12Pct,
      suggestion: `You're ${100 - b12Pct}% low on B12 this week. Adding 1 extra boiled egg to your breakfast will help fix this.`,
    });
  }

  // Iron proxy: if protein < 60% target
  if (b12Pct < 60) {
    gaps.push({
      nutrient: 'Iron',
      currentPct: b12Pct,
      suggestion: `Low protein intake suggests possible iron deficiency. Add spinach or lentils to one meal.`,
    });
  }

  // Fiber proxy: carbs < 150g suggests low fiber
  const fiberPct = Math.min(100, Math.round((avgCarbs / 250) * 100));
  if (fiberPct < 60) {
    gaps.push({
      nutrient: 'Fiber',
      currentPct: fiberPct,
      suggestion: `Carb intake is low — you're likely missing fiber. Add 30g oats or a banana to your morning routine.`,
    });
  }

  return gaps;
}

// ——————————————————————————————————————————————
// 7. MASTER: Generate All Insights
// ——————————————————————————————————————————————

export function generateInsights(
  dailyLogs: DailyLog[],
  workoutLogs: WorkoutLog[],
  profile: Profile
): BrainInsight[] {
  const today = new Date().toISOString().split('T')[0];
  const insights: BrainInsight[] = [];

  // Metabolic mirror
  const truth = runTruthCheck(dailyLogs, profile);
  if (truth && truth.delta !== 0) {
    insights.push({
      id: `metabolic-${today}`,
      date: today,
      type: 'metabolic',
      title: '🧠 Metabolic Mirror',
      body: truth.explanation,
    });
  }

  // Deload check
  const deload = checkDeloadNeeded(workoutLogs);
  if (deload.shouldDeload) {
    insights.push({
      id: `deload-${today}`,
      date: today,
      type: 'deload',
      title: deload.type === 'cns_fatigue' ? '🧠 CNS Fatigue Detected' : '⚠️ Deload Recommended',
      body: deload.reason,
    });
  }

  // Plateau
  const plateau = checkPlateau(dailyLogs, profile);
  if (plateau.isPlateaued) {
    insights.push({
      id: `plateau-${today}`,
      date: today,
      type: 'plateau',
      title: '📉 Plateau Detected',
      body: plateau.suggestion,
    });
  }

  // Micronutrient gaps
  const gaps = checkMicronutrientGaps(dailyLogs, profile);
  for (const gap of gaps) {
    insights.push({
      id: `nutrient-${gap.nutrient}-${today}`,
      date: today,
      type: 'nutrient',
      title: `🥗 Low ${gap.nutrient}`,
      body: gap.suggestion,
    });
  }

  // Performance correlations
  const correlations = findPerformanceCorrelations(dailyLogs, workoutLogs);
  for (const corr of correlations.slice(0, 2)) {
    insights.push({
      id: `perf-${corr.dayOfWeek}-${today}`,
      date: today,
      type: 'performance',
      title: '⚡ Performance Pattern',
      body: corr.insight,
    });
  }

  return insights;
}
