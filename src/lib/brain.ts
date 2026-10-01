import { DailyLog, WorkoutLog, Profile, BrainInsight } from '../store';
import { gaussianSmooth, getCreatineStreak } from './expenditure';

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
  const adjustment = Math.round(calorieError * -0.05 * 20); // 5% correction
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
// 7. BRAIN V2 STRATEGY ENGINE (21-Day Epochs)
// ——————————————————————————————————————————————

import { EpochSnapshot } from '../store';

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
      title: '⚠️ EMERGENCY MUSCLE SPARING',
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
        title: '🏆 Holy Grail Bulk Detected',
        body: `Your Quality Score is ${qualityScore}. You are synthesizing muscle mass significantly faster than adipose fat tissue. MAINTAIN EVERYTHING exactly as it is right now.`,
      };
    }
    if (qualityScore >= 0.5 && qualityScore <= 1.0) {
      return {
        id: `strategy-qscore-${snapshot.id}`,
        date: snapshot.endDate,
        type: 'suggestion',
        title: '📊 Standard Productive Bulk',
        body: `Quality Score: ${qualityScore}. You are accumulating standard balanced tissue gains. Stay the course and keep increasing gym volume to push ratio higher.`,
      };
    }
    if (qualityScore < 0.3 && weightDelta > 0) {
      return {
        id: `strategy-qscore-${snapshot.id}`,
        date: snapshot.endDate,
        type: 'suggestion',
        title: '🍔 Dirty Bulk Warning',
        body: `Quality Score: ${qualityScore}. Fat gain is severely outpacing muscle growth. AUTOMATIC ACTION: We are restricting your next epoch by 200 kcal strictly through dietary fats to tighten your composition.`,
      };
    }
  }
  
  if (avgRPE >= 9.5) {
    return {
      id: `strategy-${snapshot.id}`,
      date: snapshot.endDate,
      type: 'suggestion',
      title: '🛡️ Next Block: High Fatigue Detected',
      body: 'Your fatigue over the last 21 days was extremely high. For the next block, add 20g of Fats for hormonal support and consider shifting to a 4-day split for recovery.',
    };
  }

  if (weightDelta > 0.8 * 3) { // more than ~0.8% bodyweight per week across 3 weeks (simplified)
    return {
      id: `strategy-${snapshot.id}`,
      date: snapshot.endDate,
      type: 'suggestion',
      title: '🚨 Next Block: Rapid Gain',
      body: 'Weight is increasing too fast. For the next block, reduce fats by 200 kcal and add 15 minutes of "Cardio Debt" daily.',
    };
  }

  if (volumeDelta <= 0 && weightDelta >= 0) {
    return {
      id: `strategy-${snapshot.id}`,
      date: snapshot.endDate,
      type: 'suggestion',
      title: '⚡ Next Block: Stagnant Strength (dV/dt ~ 0)',
      body: 'Your strength velocity has stalled despite eating enough. For the next block, bump carbs by 150 kcal and start with a 1-week 20% deload.',
    };
  }

  if (volumeDelta > 0 && weightDelta >= 0) {
    return {
      id: `strategy-${snapshot.id}`,
      date: snapshot.endDate,
      type: 'suggestion',
      title: '✅ Next Block: Sweet Spot',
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
      date: new Date().toISOString().split('T')[0],
      type: 'suggestion',
      title: '🆘 DEEP RECOVERY MODE INITIATED',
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
  const today = new Date().toISOString().split('T')[0];
  const insights: (BrainInsight | null)[] = [];

  // 1. Metabolic mirror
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

  // 2. Deload check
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

  // 3. Plateau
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

  // 4. Micronutrient gaps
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

  // 5. Performance correlations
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

  // 6. Deep Recovery Fail-Safe
  insights.push(checkDeepRecovery(epochSnapshots));

  return insights.filter(Boolean);
}

// ——————————————————————————————————————————————
// 9. DYNAMIC SURPLUS CALCULATION
// ——————————————————————————————————————————————

export function calculateDynamicSurplus(
  currentWeight: number, 
  targetWeight: number, 
  targetMonths: number, 
  bulkStyle: 'lean' | 'aggressive'
): number {
  const weightToGain = targetWeight - currentWeight;
  const totalDays = targetMonths * 30.4375;
  
  if (!targetMonths || targetMonths <= 0 || weightToGain <= 0) {
    return bulkStyle === 'aggressive' ? 500 : 250;
  }

  // Core Thermodynamic Formula (7700 kcal per 1kg body mass)
  let calculatedSurplus = (weightToGain * 7700) / totalDays;

  // HARD GUARDRAILS (Biologically safe clamping ranges)
  const MAX_SURPLUS = bulkStyle === 'aggressive' ? 600 : 350; 
  const MIN_SURPLUS = bulkStyle === 'aggressive' ? 300 : 150;

  // Clamp the calculation between our safety limits
  calculatedSurplus = Math.max(MIN_SURPLUS, Math.min(calculatedSurplus, MAX_SURPLUS));

  return Math.round(calculatedSurplus);
}
