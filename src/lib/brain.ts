import { DailyLog, WorkoutLog, Profile, BrainInsight, EpochSnapshot } from '../store';
import { gaussianSmooth, getCreatineStreak } from './expenditure';
import { calculatePlan, calculateDynamicSurplus, calculateDynamicDeficit, getSafeRateRange } from './planning';
import { getExerciseById, getExercisesForSegment, BodySegment } from './exercises';
import { localDateStr } from './date';

function daysBetween(dateA: string, dateB: string): number {
  return Math.round((new Date(dateB).getTime() - new Date(dateA).getTime()) / 86400000);
}

function getCreatineSaturationOffset(
  fullLogs: DailyLog[],
  startDate: string,
  endDate: string,
  baselineWeight: number
): number {
  const logsUpToStart = fullLogs.filter(l => l.date <= startDate);
  const logsUpToEnd = fullLogs.filter(l => l.date <= endDate);

  const startStreak = getCreatineStreak(logsUpToStart);
  const endStreak = getCreatineStreak(logsUpToEnd);

  const wasSaturatedAtStart = startStreak >= 5;
  const isSaturatedAtEnd = endStreak >= 5;

  const SATURATION_FACTOR = 0.015; // 1.5% body weight jump during saturation phase
  const estimatedWaterWeight = baselineWeight * SATURATION_FACTOR;

  if (!wasSaturatedAtStart && isSaturatedAtEnd) {
     return estimatedWaterWeight;
  }
  if (wasSaturatedAtStart && !isSaturatedAtEnd) {
     return -estimatedWaterWeight;
  }
  return 0;
}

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
  waterRetentionFlag?: boolean;
  waterRetentionPauseUntil?: number;
  lowAdherence?: boolean; // true when the correction was skipped for being too sparse to trust
}

/**
 * Checks for sudden spikes in carbs or sodium that signify water weight.
 */
export function checkWaterRetention(logs: DailyLog[]): boolean {
  if (logs.length < 8) return false;
  
  const today = logs[logs.length - 1];
  const last7 = logs.slice(-8, -1);
  
  const avgCarbs = mean(last7.map(l => l.carbs));
  const avgSodium = mean(last7.map(l => l.sodium || 0));

  if (avgCarbs > 0 && today.carbs > avgCarbs * 1.4) return true;
  if (avgSodium > 0 && (today.sodium || 0) > avgSodium * 1.4) return true;
  
  return false;
}

/**
 * Compares expected weight delta vs actual over 14-day window.
 * If actual differs from expected, adjusts expenditure by 5%.
 */
export function runTruthCheck(
  logs: DailyLog[],
  profile: Profile
): TruthCheckResult | null {
  const sorted = [...logs].sort((a, b) => a.date.localeCompare(b.date));
  
  // 1. Noise Filter Check
  const hasSpike = checkWaterRetention(sorted);
  if (hasSpike) {
    // Pause for 48 hours from now
    return {
      newExpenditure: profile.learnedExpenditure || profile.tdee,
      delta: 0,
      explanation: 'Detected large carb/sodium spike. Pausing expenditure adjustments for 48h to prevent water-weight hunting.',
      waterRetentionFlag: true,
      waterRetentionPauseUntil: Date.now() + 48 * 60 * 60 * 1000,
    };
  }

  // If we are within the pause window, skip adjustments but don't flag as new spike
  if (profile.waterRetentionPauseUntil && Date.now() < profile.waterRetentionPauseUntil) {
    return null;
  }

  const recent = sorted
    .filter(l => l.weight != null && l.calories > 0)
    .slice(-14);

  if (recent.length < 7) return null;

  // Filter outliers
  const clean = filterOutliers(recent);
  if (clean.length < 5) return null;

  // Adherence check — the filters above only confirm 5+ qualifying entries
  // EXIST somewhere in history, not that they're actually clustered into a
  // real ~14-day window. A once-a-week logger could hit 5-7 qualifying days
  // spread across months; correcting expenditure off a "window" that stale
  // would be confidently wrong. Require the entries to be reasonably dense
  // within their own calendar span before trusting them.
  const spanDays = daysBetween(clean[0].date, clean[clean.length - 1].date) + 1;
  const IDEAL_SPAN_DAYS = 14;
  const adherencePct = clean.length / spanDays;
  if (spanDays > IDEAL_SPAN_DAYS * 1.5 || adherencePct < 0.5) {
    return {
      newExpenditure: profile.learnedExpenditure || profile.tdee,
      delta: 0,
      explanation: `Only ${clean.length} of the last ${spanDays} days were logged consistently — need more regular logging before this is trusted.`,
      lowAdherence: true,
    };
  }

  const avgCalIn = mean(clean.map(l => l.calories));

  // Actual weight change (smoothed)
  const smoothed = gaussianSmooth(clean.map(l => ({ date: l.date, weight: l.weight! })));
  const startW = smoothed[0].weight;
  const rawDelta = smoothed[smoothed.length - 1].weight - startW;
  const creatineOffset = getCreatineSaturationOffset(sorted, clean[0].date, clean[clean.length - 1].date, startW);
  const actualDelta = rawDelta - creatineOffset;
  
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
  // Bug fix: this was `* -0.05 * 20`, which multiplies out to exactly -1.0 —
  // a full, sign-inverted correction every time this fires, not the gentle
  // 5% nudge the comment (and the whole point of gradual learning) intended.
  // That's what let Expenditure swing by the full ±150 clamp on nearly every
  // check instead of easing toward the truth over many checks.
  const adjustment = Math.round(calorieError * -0.05);
  const clamped = Math.max(-150, Math.min(150, adjustment));
  const newExp = Math.round(currentExp + clamped);

  const direction = clamped > 0 ? 'higher' : 'lower';
  const explanation = `Your metabolism is ~${Math.abs(clamped)} kcal/day ${direction} than estimated. Expenditure updated from ${currentExp} → ${newExp} kcal.`;

  return { newExpenditure: newExp, delta: clamped, explanation, waterRetentionFlag: false };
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
    const prevStr = localDateStr(prevDate);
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
// 7. BRAIN V2 STRATEGY ENGINE (21-Day Epochs)
// ——————————————————————————————————————————————

export interface EpochEvaluationResult {
  snapshot: EpochSnapshot;
  hardBaselineLock?: number; // New locked baseline if stabilized
}

export function getMassMaintenanceBump(startW: number, endW: number, bodyFat?: number): number {
  if (bodyFat && bodyFat > 0) {
    return Math.round(21.6 * (endW - startW) * (1 - bodyFat / 100)); // Katch-McArdle differential
  }
  return Math.round((endW - startW) * 10); // Mifflin differential
}

export function evaluateEpoch(
  dailyLogs: DailyLog[],
  workoutLogs: WorkoutLog[],
  profile: Profile
): EpochEvaluationResult | null {
  if (dailyLogs.length < 21) return null;

  const sortedDaily = [...dailyLogs]
    .filter(l => l.calories > 0)
    .sort((a, b) => a.date.localeCompare(b.date));
    
  if (sortedDaily.length < 18) return null;

  const recent21 = sortedDaily.slice(-21);
  const startDate = recent21[0].date;
  const endDate = recent21[recent21.length - 1].date;

  const totalCalories = recent21.reduce((sum, l) => sum + l.calories, 0);

  const withWeight = recent21.filter(l => l.weight != null);
  if (withWeight.length < 5) return null;
  
  const smoothed = gaussianSmooth(withWeight.map(l => ({ date: l.date, weight: l.weight! })));
  const startW = smoothed[0].weight;
  const rawDelta = smoothed[smoothed.length - 1].weight - startW;
  const creatineOffset = getCreatineSaturationOffset(dailyLogs, withWeight[0].date, withWeight[withWeight.length - 1].date, startW);
  const weightDelta = rawDelta - creatineOffset;

  // True Expenditure = (Total Incoming Cals - (Delta * 7700)) / days
  const days = recent21.length;
  const trueExpenditure = Math.round((totalCalories - (weightDelta * 7700)) / days);

  // Performance metrics across this epoch
  let volumeDelta = 0;
  let avgRPE = 0;
  let pwr = 0;

  const epochWorkouts = workoutLogs.filter(w => w.date >= startDate && w.date <= endDate);
  
  if (epochWorkouts.length > 0) {
    let totalRpe = 0;
    let rpeCount = 0;
    
    const half = Math.floor(epochWorkouts.length / 2);
    if (half > 0) {
       let firstHalfVol = 0;
       epochWorkouts.slice(0, half).forEach(w => w.exercises.forEach(ex => ex.sets.forEach(s => firstHalfVol += s.weight * s.reps)));
       let secondHalfVol = 0;
       epochWorkouts.slice(-half).forEach(w => w.exercises.forEach(ex => ex.sets.forEach(s => secondHalfVol += s.weight * s.reps)));
       
       volumeDelta = secondHalfVol - firstHalfVol;
    }

    epochWorkouts.forEach(w => w.exercises.forEach(ex => ex.sets.forEach(s => {
      totalRpe += s.rpe;
      rpeCount++;
    })));

    avgRPE = rpeCount > 0 ? totalRpe / rpeCount : 0;
    pwr = weightDelta !== 0 ? volumeDelta / weightDelta : 0;
  }

  const snapshot: EpochSnapshot = {
    id: `epoch-${startDate}-to-${endDate}`,
    startDate,
    endDate,
    trueExpenditure,
    avgRPE,
    weightDelta,
    volumeDelta,
    pwr,
  };

  const withComp = recent21.filter(l => l.bodyFat && l.muscleMass).sort((a,b) => a.date.localeCompare(b.date));
  if (withComp.length >= 2) {
    const startComp = withComp[0];
    const endComp = withComp[withComp.length - 1];
    
    snapshot.startMuscle = startComp.muscleMass;
    snapshot.endMuscle = endComp.muscleMass;
    
    // Fat Mass roughly = Weight * (BodyFat/100)
    snapshot.startFat = startComp.weight ? startComp.weight * (startComp.bodyFat! / 100) : 0;
    snapshot.endFat = endComp.weight ? endComp.weight * (endComp.bodyFat! / 100) : 0;
    
    const muscleGain = snapshot.endMuscle! - snapshot.startMuscle!;
    const fatGain = snapshot.endFat! - snapshot.startFat!;
    
    if (muscleGain > 0 && fatGain <= 0) {
      snapshot.qualityScore = 9.9; // Infinite/Holy Grail
    } else if (fatGain > 0) {
      snapshot.qualityScore = Math.round((muscleGain / fatGain) * 100) / 100;
    }
  }

  // Stabilization check + Mass Maintenance Bump
  let hardBaselineLock: number | undefined;
  const currentExp = profile.learnedExpenditure || profile.tdee;
  
  let targetExp = trueExpenditure;
  if (Math.abs(currentExp - trueExpenditure) > 100) {
    targetExp = Math.round((currentExp + trueExpenditure) / 2);
  }
  
  const endW = smoothed[smoothed.length - 1].weight;
  const massMaintenanceBump = getMassMaintenanceBump(startW, endW, withComp.length ? withComp[withComp.length - 1].bodyFat : undefined);
  
  hardBaselineLock = Math.round(targetExp + massMaintenanceBump);

  return { snapshot, hardBaselineLock };
}

export function getNextBlockStrategy(snapshot: EpochSnapshot): BrainInsight | null {
  const { weightDelta, volumeDelta, avgRPE, qualityScore, startMuscle, endMuscle } = snapshot;
  
  // Emergency Muscle Sparing Protocol
  if (weightDelta < 0 && startMuscle && endMuscle && (endMuscle < startMuscle)) {
    return {
      id: `strategy-ms-${snapshot.id}`,
      date: snapshot.endDate,
      type: 'suggestion',
      title: 'EMERGENCY MUSCLE SPARING',
      body: 'You are losing weight, but your Skeletal Muscle Mass is degrading. Stop the cut immediately. Move to Maintenance calories and bump active Protein Intake tracking target to 2.6g/kg.',
    };
  }

  // Quality Score Insights
  if (qualityScore !== undefined) {
    if (qualityScore > 1.0) {
      return {
        id: `strategy-qscore-${snapshot.id}`,
        date: snapshot.endDate,
        type: 'suggestion',
        title: 'Holy Grail Bulk Detected',
        body: `Your Quality Score is ${qualityScore}. You are synthesizing muscle mass significantly faster than adipose fat tissue. MAINTAIN EVERYTHING exactly as it is right now.`,
      };
    }
    if (qualityScore >= 0.5 && qualityScore <= 1.0) {
      return {
        id: `strategy-qscore-${snapshot.id}`,
        date: snapshot.endDate,
        type: 'suggestion',
        title: 'Standard Productive Bulk',
        body: `Quality Score: ${qualityScore}. You are accumulating standard balanced tissue gains. Stay the course and keep increasing gym volume to push ratio higher.`,
      };
    }
    if (qualityScore < 0.3 && weightDelta > 0) {
      return {
        id: `strategy-qscore-${snapshot.id}`,
        date: snapshot.endDate,
        type: 'suggestion',
        title: 'Dirty Bulk Warning',
        body: `Quality Score: ${qualityScore}. Fat gain is severely outpacing muscle growth. AUTOMATIC ACTION: We are restricting your next epoch by 200 kcal strictly through dietary fats to tighten your composition.`,
      };
    }
  }
  
  if (avgRPE >= 9.5) {
    return {
      id: `strategy-${snapshot.id}`,
      date: snapshot.endDate,
      type: 'suggestion',
      title: 'Next Block: High Fatigue Detected',
      body: 'Your fatigue over the last 21 days was extremely high. For the next block, add 20g of Fats for hormonal support and consider shifting to a 4-day split for recovery.',
    };
  }

  if (weightDelta > 0.8 * 3) { // more than ~0.8% bodyweight per week across 3 weeks (simplified)
    return {
      id: `strategy-${snapshot.id}`,
      date: snapshot.endDate,
      type: 'suggestion',
      title: 'Next Block: Rapid Gain',
      body: 'Weight is increasing too fast. For the next block, reduce fats by 200 kcal and add 15 minutes of "Cardio Debt" daily.',
    };
  }

  if (volumeDelta <= 0 && weightDelta >= 0) {
    return {
      id: `strategy-${snapshot.id}`,
      date: snapshot.endDate,
      type: 'suggestion',
      title: 'Next Block: Stagnant Strength (dV/dt ~ 0)',
      body: 'Your strength velocity has stalled despite eating enough. For the next block, bump carbs by 150 kcal and start with a 1-week 20% deload.',
    };
  }

  if (volumeDelta > 0 && weightDelta >= 0) {
    return {
      id: `strategy-${snapshot.id}`,
      date: snapshot.endDate,
      type: 'suggestion',
      title: 'Next Block: Sweet Spot',
      body: 'All metrics are completely locked in. Perfect Purity Ratio. MAINTAIN current expenditure baseline and keep grinding.',
    };
  }

  return null;
}

export function checkDeepRecovery(epochSnapshots: EpochSnapshot[]): BrainInsight | null {
  if (epochSnapshots.length < 2) return null;
  
  const last2 = epochSnapshots.slice(-2);
  const stalledTwice = last2.every(e => e.volumeDelta <= 0 && e.avgRPE > 8.5);
  
  if (stalledTwice) {
    return {
      id: `deep-recovery-${Date.now()}`,
      date: localDateStr(),
      type: 'suggestion',
      title: 'DEEP RECOVERY MODE INITIATED',
      body: 'Rohan, you have stalled/regressed for 42 consecutive days. High fatigue + no strength gains. AI Diagnosis: Your nervous system is overtaxed. Move Pull-day to Thursday for the next 21 days to allow total recovery.',
    };
  }
  return null;
}

// ——————————————————————————————————————————————
// 8. MASTER: Generate All Insights
// ——————————————————————————————————————————————

export function generateInsights(
  dailyLogs: DailyLog[],
  workoutLogs: WorkoutLog[],
  profile: Profile,
  epochSnapshots: EpochSnapshot[] = []
): (BrainInsight | null)[] {
  const today = localDateStr();
  const insights: (BrainInsight | null)[] = [];

  // 1. Metabolic mirror
  const truth = runTruthCheck(dailyLogs, profile);
  if (truth && truth.lowAdherence) {
    insights.push({
      id: `metabolic-adherence-${today}`,
      date: today,
      type: 'metabolic',
      title: 'Inconsistent Logging',
      body: truth.explanation,
      details: `The brain needs weight + calories logged densely across roughly a 14-day window to trust a correction — entries scattered too thin across a much wider span get skipped rather than risk a confident adjustment off stale data. Log more consistently and this will resume automatically.`,
    });
  } else if (truth && truth.delta !== 0) {
    insights.push({
      id: `metabolic-${today}`,
      date: today,
      type: 'metabolic',
      title: 'Metabolic Mirror',
      body: truth.explanation,
      details: `Compares your actual trend-weight change over the last ~14 days against what your logged calories should have produced at your previous expenditure estimate (${(profile.learnedExpenditure || profile.tdee)} kcal). The gap between predicted and actual becomes a ${truth.delta > 0 ? '+' : ''}${truth.delta} kcal/day correction, capped at ±150/check so one noisy window can't swing it too far at once.`,
    });
  }

  // 2. Deload check
  const deload = checkDeloadNeeded(workoutLogs);
  if (deload.shouldDeload) {
    insights.push({
      id: `deload-${today}`,
      date: today,
      type: 'deload',
      title: deload.type === 'cns_fatigue' ? 'CNS Fatigue Detected' : 'Deload Recommended',
      body: deload.reason,
    });
  }

  // 3. Plateau
  const plateau = checkPlateau(dailyLogs, profile);
  if (plateau.isPlateaued) {
    insights.push({
      id: `plateau-${today}`,
      date: today,
      type: 'plateau',
      title: 'Plateau Detected',
      body: plateau.suggestion,
      details: `Trend weight has moved less than 0.15kg over the last 10 days (Gaussian-smoothed to filter out day-to-day water/sodium noise). ${plateau.extraCalories > 0 ? `Suggested addition (${plateau.extraCalories} kcal) is half the gap between your current trend and your target ${profile.bulkStyle || ''} bulk rate.` : `Suggested reduction (${plateau.extraCalories} kcal) is a standard first-step cut correction.`}`,
    });
  }

  // 4. Micronutrient gaps
  const gaps = checkMicronutrientGaps(dailyLogs, profile);
  for (const gap of gaps) {
    insights.push({
      id: `nutrient-${gap.nutrient}-${today}`,
      date: today,
      type: 'nutrient',
      title: `Low ${gap.nutrient}`,
      body: gap.suggestion,
    });
  }

  // 5. Performance correlations
  const correlations = findPerformanceCorrelations(dailyLogs, workoutLogs);
  for (const corr of correlations.slice(0, 2)) {
    insights.push({
      id: `perf-${corr.dayOfWeek}-${today}`,
      date: today,
      type: 'performance',
      title: 'Performance Pattern',
      body: corr.insight,
    });
  }

  // 6. Deep Recovery Fail-Safe
  insights.push(checkDeepRecovery(epochSnapshots));

  // 7. Regional body-fat trend (needs 3+ InBody segmental readings)
  insights.push(checkRegionalFatTrend(dailyLogs));

  // 8. Left/right volume imbalance on unilateral exercises
  insights.push(checkUnilateralImbalance(workoutLogs, dailyLogs));

  return insights.filter(Boolean);
}

const SEGMENT_LABELS: Record<BodySegment, string> = {
  rightArm: 'right arm', leftArm: 'left arm', trunk: 'trunk', rightLeg: 'right leg', leftLeg: 'left leg',
};

/**
 * Flags a single InBody segment (right/left arm, trunk, right/left leg)
 * gaining fat clearly faster than the rest of the body, and recommends
 * exercises for that region via getExercisesForSegment. Needs 3+ segmental
 * readings — most people will only have these from occasional InBody scans,
 * not every weigh-in, so this fires rarely by design.
 */
export function checkRegionalFatTrend(dailyLogs: DailyLog[]): BrainInsight | null {
  const withSegmental = dailyLogs
    .filter(l => l.segmentalFat)
    .sort((a, b) => a.date.localeCompare(b.date));
  if (withSegmental.length < 3) return null;

  const first = withSegmental[0].segmentalFat!;
  const last = withSegmental[withSegmental.length - 1].segmentalFat!;
  const segments: BodySegment[] = ['rightArm', 'leftArm', 'trunk', 'rightLeg', 'leftLeg'];
  const deltas = segments.map(s => ({ segment: s, delta: last[s] - first[s] }));
  const avgDelta = deltas.reduce((sum, d) => sum + d.delta, 0) / deltas.length;

  const worst = deltas.reduce((a, b) => (b.delta > a.delta ? b : a));
  // Needs to be rising faster than the whole-body average AND by a
  // meaningful absolute amount — otherwise a flat/cutting body trips this on noise.
  if (worst.delta - avgDelta < 0.5 || worst.delta < 0.5) return null;

  const today = localDateStr();
  const label = SEGMENT_LABELS[worst.segment];
  const recs = getExercisesForSegment(worst.segment).slice(0, 3).map(e => e.name);

  return {
    id: `regional-fat-${worst.segment}-${today}`,
    date: today,
    type: 'regional-fat',
    title: `Fat rising faster in your ${label}`,
    body: `Your ${label} has gained ${worst.delta.toFixed(1)}pp of fat since your first segmental reading — faster than the rest of your body (+${avgDelta.toFixed(1)}pp average).${recs.length ? ` Try adding: ${recs.join(', ')}.` : ''}`,
    details: `Comparing your first (${withSegmental[0].date}) and most recent (${withSegmental[withSegmental.length - 1].date}) InBody segmental readings. Whole-body average change across all 5 segments was +${avgDelta.toFixed(1)}pp; your ${label} moved +${worst.delta.toFixed(1)}pp over the same window.`,
  };
}

/**
 * Flags a unilateral exercise (lunges, Bulgarian split squat, concentration
 * curl, etc.) where one side has logged clearly less total volume than the
 * other across several sessions — and, if a recent InBody segmental reading
 * is available, notes when that same side also carries more fat.
 */
export function checkUnilateralImbalance(workoutLogs: WorkoutLog[], dailyLogs: DailyLog[]): BrainInsight | null {
  const bySide: Record<string, { left: number; right: number; sessions: Set<string> }> = {};

  for (const w of workoutLogs) {
    for (const ex of w.exercises) {
      const def = getExerciseById(ex.exerciseId);
      if (!def?.isUnilateral) continue;
      if (!ex.sets.some(s => s.side)) continue;
      const entry = bySide[ex.exerciseId] || (bySide[ex.exerciseId] = { left: 0, right: 0, sessions: new Set() });
      for (const s of ex.sets) {
        if (s.side === 'left') entry.left += s.weight * s.reps;
        if (s.side === 'right') entry.right += s.weight * s.reps;
      }
      entry.sessions.add(w.date);
    }
  }

  const today = localDateStr();
  const latestSegmental = [...dailyLogs]
    .filter(l => l.segmentalFat)
    .sort((a, b) => b.date.localeCompare(a.date))[0]?.segmentalFat;

  for (const [exerciseId, data] of Object.entries(bySide)) {
    if (data.sessions.size < 3) continue;
    const total = data.left + data.right;
    if (total === 0) continue;
    const diffPct = Math.abs(data.left - data.right) / total;
    if (diffPct < 0.15) continue;

    const weakerSide: 'left' | 'right' = data.left < data.right ? 'left' : 'right';
    const strongerSide: 'left' | 'right' = weakerSide === 'left' ? 'right' : 'left';
    const def = getExerciseById(exerciseId);
    const exName = def?.name || exerciseId;

    let crossRefNote = '';
    if (latestSegmental) {
      const isLeg = def?.category === 'legs';
      const isArm = def?.muscleGroup.includes('Biceps') || def?.muscleGroup.includes('Triceps');
      if (isLeg || isArm) {
        const weakKey = (isLeg ? (weakerSide === 'left' ? 'leftLeg' : 'rightLeg') : (weakerSide === 'left' ? 'leftArm' : 'rightArm')) as BodySegment;
        const strongKey = (isLeg ? (strongerSide === 'left' ? 'leftLeg' : 'rightLeg') : (strongerSide === 'left' ? 'leftArm' : 'rightArm')) as BodySegment;
        if (latestSegmental[weakKey] > latestSegmental[strongKey]) {
          crossRefNote = ' Your latest InBody scan also shows more fat on that same side — worth tackling both together.';
        }
      }
    }

    return {
      id: `imbalance-${exerciseId}-${today}`,
      date: today,
      type: 'imbalance',
      title: `${weakerSide === 'left' ? 'Left' : 'Right'} side lagging on ${exName}`,
      body: `Your ${weakerSide} side has moved ${Math.round(diffPct * 100)}% less total volume than your ${strongerSide} on ${exName} over your last ${data.sessions.size} sessions.${crossRefNote} Try starting your ${weakerSide} side first, or adding an extra set on that side.`,
      details: `Left volume: ${Math.round(data.left)} vs right volume: ${Math.round(data.right)} (weight × reps summed across logged sets, over ${data.sessions.size} sessions where a side was recorded).`,
    };
  }
  return null;
}

// calculateDynamicSurplus / calculateDynamicDeficit moved to planning.ts —
// brain.ts needs calculatePlan from planning.ts (for recomputeTargets below),
// and planning.ts already needed these two, so keeping them here would make
// a circular import between the two files.

// ——————————————————————————————————————————————
// 10. CONTINUOUS TARGET RECOMPUTATION (confidence-weighted)
// ——————————————————————————————————————————————

export type ConfidenceTier = 'low' | 'medium' | 'high';

/** 0-1 completed epochs = low, 2 = medium, 3+ = high. More history, more trust. */
export function getConfidenceTier(epochCount: number): ConfidenceTier {
  if (epochCount >= 3) return 'high';
  if (epochCount >= 2) return 'medium';
  return 'low';
}

// How much a fresh measurement moves the blended estimate — low confidence
// damps hard (early data is noisy), high confidence responds faster.
const CONFIDENCE_BLEND: Record<ConfidenceTier, number> = { low: 0.3, medium: 0.5, high: 0.7 };

export interface RecomputeResult {
  calorieBudget: number;
  protein: number;
  fat: number;
  carbs: number;
  tdee: number;
}

/**
 * Takes a freshly measured expenditure (from runTruthCheck or evaluateEpoch)
 * and recomputes the FULL target set — calorieBudget, protein, fat, AND
 * carbs. Previously only calorieBudget/protein ever got rewritten (at day 7
 * and day 21 only) and carbs/fat just sat stale; this is the fix, and it's
 * meant to be called every time a measurement actually changes, not on a
 * fixed day-7/day-21 schedule.
 */
export function recomputeTargets(profile: Profile, freshExpenditure: number, epochCount: number): RecomputeResult {
  const blend = CONFIDENCE_BLEND[getConfidenceTier(epochCount)];
  const currentExp = profile.learnedExpenditure || profile.tdee;
  const blendedExpenditure = Math.round(currentExp + (freshExpenditure - currentExp) * blend);

  // Reuse calculatePlan purely for the goal-rate sizing (bulk/cut surplus or
  // deficit) — not its own from-scratch Mifflin/Katch estimate, since the
  // whole point is anchoring to the LEARNED expenditure instead.
  const plan = calculatePlan({
    height: profile.height, weight: profile.weight, age: profile.age, sex: profile.sex,
    intensity: profile.intensity, goal: profile.goal, bulkStyle: profile.bulkStyle, cutStyle: profile.cutStyle,
    targetWeight: profile.targetWeight, targetMonths: profile.targetMonths,
  });
  const goalAdjustment = plan.calorieBudget - plan.tdee;
  const calorieBudget = Math.max(1200, Math.round(blendedExpenditure + goalAdjustment));

  const protein = plan.protein; // bodyweight-based, independent of calorieBudget
  const fatFromPct = Math.round((calorieBudget * 0.25) / 9);
  const fatFloor = Math.round(profile.weight * 0.8);
  const fatCeiling = Math.round(profile.weight * 1.2);
  const fat = Math.max(fatFloor, Math.min(fatCeiling, fatFromPct));
  const carbs = Math.max(0, Math.round((calorieBudget - protein * 4 - fat * 9) / 4));

  return { calorieBudget, protein, fat, carbs, tdee: blendedExpenditure };
}

// ——————————————————————————————————————————————
// 11. GOAL SAFETY RAIL — warn, then act if ignored
// ——————————————————————————————————————————————

export interface GoalSafetyResult {
  warning: BrainInsight | null;
  autoCorrection: BrainInsight | null;
  profileUpdates: Partial<Profile>;
}

const GRACE_PERIOD_DAYS = 7;

/**
 * Two different unsafe situations, each handled differently per the user:
 *  - "overeating": actively gaining faster than the safe rate / fat-dominant
 *    gain (evaluateEpoch's qualityScore, or the existing rapid-gain check).
 *    Auto-correction caps calorieBudget to the safe rate for their style.
 *  - "behind_schedule": they under-ate for a while, and hitting the ORIGINAL
 *    deadline would now require eating at/above the safe ceiling for a long
 *    stretch just to catch up. Auto-correction extends the timeline instead
 *    of pushing calories further (they're already capped) — the deadline,
 *    not the food, is what's unsafe here.
 * Either way: warn first, only act after a 7-day grace period, and never act
 * at all if the user manually edited their plan since the warning was raised.
 */
export function checkGoalSafety(
  profile: Profile,
  latestEpoch: EpochSnapshot | null
): GoalSafetyResult {
  const today = localDateStr();
  const noop: GoalSafetyResult = { warning: null, autoCorrection: null, profileUpdates: {} };

  if (profile.goal === 'maintain') return noop;

  // ---- Trigger A: overeating beyond a safe rate ----
  const overeating = !!latestEpoch && profile.goal === 'bulk' && (
    (latestEpoch.qualityScore !== undefined && latestEpoch.qualityScore < 0.3 && latestEpoch.weightDelta > 0) ||
    latestEpoch.weightDelta > profile.weight * 0.008 * 3 // >0.8% bodyweight/week sustained ~3 weeks
  );

  // ---- Trigger B: behind schedule — the deadline, not the food, is unsafe ----
  let behindSchedule = false;
  if (profile.targetWeight != null && profile.targetMonths && profile.goalSetDate) {
    const elapsedDays = daysBetween(profile.goalSetDate, today);
    const totalDays = profile.targetMonths * 30.4375;
    const remainingDays = totalDays - elapsedDays;
    const remainingChange = profile.goal === 'bulk'
      ? profile.targetWeight - profile.weight
      : profile.weight - profile.targetWeight;

    if (remainingDays > 0 && remainingDays < totalDays && remainingChange > 0) {
      const requiredDailyRate = (remainingChange * 7700) / remainingDays;
      const style = (profile.goal === 'bulk' ? profile.bulkStyle : profile.cutStyle) || 'lean';
      const { max: safeMax } = getSafeRateRange(profile.goal as 'bulk' | 'cut', style);
      behindSchedule = requiredDailyRate > safeMax;
    }
  }

  const reason: 'overeating' | 'behind_schedule' | null = overeating ? 'overeating' : behindSchedule ? 'behind_schedule' : null;

  const editedSinceWarning = profile.goalWarningIssuedAt && profile.lastManualPlanEditDate
    && profile.lastManualPlanEditDate >= profile.goalWarningIssuedAt;

  // User already acted on the warning — clear it, nothing left to do.
  if (profile.goalWarningIssuedAt && editedSinceWarning) {
    return { warning: null, autoCorrection: null, profileUpdates: { goalWarningIssuedAt: undefined, goalWarningReason: undefined } };
  }

  // Condition resolved on its own (e.g. they already slowed down) — clear it.
  if (profile.goalWarningIssuedAt && !reason) {
    return { warning: null, autoCorrection: null, profileUpdates: { goalWarningIssuedAt: undefined, goalWarningReason: undefined } };
  }

  // No active warning yet, but something just tripped — raise it.
  if (!profile.goalWarningIssuedAt && reason) {
    const body = reason === 'overeating'
      ? `You're gaining faster than planned, and it looks like mostly fat rather than muscle. You can lower your own calories, or in ${GRACE_PERIOD_DAYS} days we'll cap it to a safer rate automatically if nothing changes.`
      : `To still hit your original goal date, you'd need to eat right at the edge of what's safe for a long stretch — the timeline is what's unrealistic here, not your eating. You can push the date out yourself, or in ${GRACE_PERIOD_DAYS} days we'll adjust it for you automatically if nothing changes.`;
    const details = reason === 'overeating'
      ? `Quality score and/or weight trend over the last epoch show gain beyond the safe ~0.8%-bodyweight/week ceiling, with more fat than muscle being added.`
      : `Remaining weight change needed vs. remaining days on your current timeline implies a daily rate above the safe max for your ${profile.goal === 'bulk' ? 'bulk' : 'cut'} style.`;
    return {
      warning: {
        id: `goal-safety-${today}`, date: today, type: 'goal-safety',
        title: reason === 'overeating' ? 'Gaining Too Fast' : 'Behind Schedule',
        body, details,
      },
      autoCorrection: null,
      profileUpdates: { goalWarningIssuedAt: today, goalWarningReason: reason },
    };
  }

  // Active warning, same reason still firing, grace period elapsed — act.
  if (profile.goalWarningIssuedAt && reason === profile.goalWarningReason) {
    const daysSinceWarning = daysBetween(profile.goalWarningIssuedAt, today);
    if (daysSinceWarning >= GRACE_PERIOD_DAYS) {
      if (reason === 'overeating') {
        const style = profile.bulkStyle || 'lean';
        const safeSurplus = calculateDynamicSurplus(profile.weight, profile.targetWeight || profile.weight, profile.targetMonths || 1, style);
        const baseExp = profile.learnedExpenditure || profile.tdee;
        const cappedBudget = Math.round(baseExp + safeSurplus);
        return {
          warning: null,
          autoCorrection: {
            id: `goal-safety-autocap-${today}`, date: today, type: 'goal-safety',
            title: 'Calories Auto-Capped',
            body: `You didn't change anything after the warning, so we capped your daily budget to ${cappedBudget} kcal — the safe max for a ${style} bulk — to stop the excess fat gain.`,
            details: `Previous budget: ${profile.calorieBudget} kcal. New budget = learned expenditure (${baseExp}) + safe max surplus (${safeSurplus}).`,
          },
          profileUpdates: { calorieBudget: cappedBudget, goalWarningIssuedAt: undefined, goalWarningReason: undefined, goalAutoCapped: true },
        };
      } else {
        const elapsedDays = daysBetween(profile.goalSetDate || today, today);
        const remainingChange = profile.goal === 'bulk'
          ? (profile.targetWeight || profile.weight) - profile.weight
          : profile.weight - (profile.targetWeight || profile.weight);
        const style = (profile.goal === 'bulk' ? profile.bulkStyle : profile.cutStyle) || 'lean';
        const { max: safeMax } = getSafeRateRange(profile.goal as 'bulk' | 'cut', style);
        const neededDays = (remainingChange * 7700) / safeMax;
        const newTargetMonths = Math.max(1, Math.ceil((elapsedDays + neededDays) / 30.4375));
        return {
          warning: null,
          autoCorrection: {
            id: `goal-safety-autoextend-${today}`, date: today, type: 'goal-safety',
            title: 'Timeline Auto-Extended',
            body: `You didn't change anything after the warning, so we pushed your timeline to ${newTargetMonths} months — the earliest date you can still hit safely from here.`,
            details: `Previous timeline: ${profile.targetMonths} months from ${profile.goalSetDate}. Recalculated from the remaining ${remainingChange.toFixed(1)}kg at the safe max rate for a ${style} ${profile.goal}.`,
          },
          profileUpdates: { targetMonths: newTargetMonths, goalWarningIssuedAt: undefined, goalWarningReason: undefined, goalAutoCapped: true },
        };
      }
    }
  }

  return noop;
}

// ——————————————————————————————————————————————
// 12. GOAL COMPLETION — auto-switch to maintenance, ask for a new target
// ——————————————————————————————————————————————

export interface GoalCompletionResult {
  insight: BrainInsight | null;
  profileUpdates: Partial<Profile>;
}

const GOAL_COMPLETION_TOLERANCE_KG = 0.5;

/**
 * Once current weight is within ~0.5kg of targetWeight, there's nothing
 * left for a bulk/cut surplus or deficit to do — leaving it running would
 * just keep pushing weight past the goal. Switches goal to 'maintain'
 * automatically and raises a one-time insight asking the user to set a new
 * target; if they don't, maintenance just continues indefinitely (not an
 * error state — that's the deliberate fallback, not a nag loop). Fires once
 * per goal (goalCompletionHandled), reset by goal-editor.tsx whenever the
 * user sets a new one.
 */
export function checkGoalCompletion(profile: Profile): GoalCompletionResult {
  const noop: GoalCompletionResult = { insight: null, profileUpdates: {} };

  if (profile.goal === 'maintain') return noop;
  if (profile.targetWeight == null) return noop;
  if (profile.goalCompletionHandled) return noop;

  const diff = Math.abs(profile.weight - profile.targetWeight);
  if (diff > GOAL_COMPLETION_TOLERANCE_KG) return noop;

  const today = localDateStr();
  return {
    insight: {
      id: `goal-complete-${today}`,
      date: today,
      type: 'goal-complete',
      title: 'Goal Weight Reached',
      body: `You're within ${GOAL_COMPLETION_TOLERANCE_KG}kg of your ${profile.targetWeight}kg target, so we've switched you to Maintenance calories. Head to Goal Editor to set a new target — otherwise we'll just keep holding you steady here.`,
      details: `Current weight ${profile.weight}kg vs. target ${profile.targetWeight}kg (${diff.toFixed(1)}kg away) — within the ${GOAL_COMPLETION_TOLERANCE_KG}kg completion tolerance. Goal changed from ${profile.goal} to maintain automatically; surplus/deficit sizing is paused until a new target is set via the goal editor.`,
    },
    profileUpdates: { goal: 'maintain', goalCompletionHandled: true },
  };
}
