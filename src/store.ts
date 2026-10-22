import AsyncStorage from '@react-native-async-storage/async-storage';
import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';

// ——— Types ———

export interface Profile {
  name?: string;
  height: number;
  weight: number;
  age: number;
  sex: 'male' | 'female';
  trainingDays: number;
  trainingHoursPerSession?: number; // hours per training session
  jobActivity?: 'desk_sedentary' | 'desk_walking' | 'physical'; // day-to-day activity besides training, used to derive `intensity`
  intensity: 'sedentary' | 'light' | 'moderate' | 'very_active' | 'extra_active';
  goal: 'bulk' | 'cut' | 'maintain';
  bulkStyle?: 'lean' | 'aggressive';
  cutStyle?: 'lean' | 'aggressive';
  targetWeight?: number;
  targetMonths?: number;
  goalSetDate?: string; // when the current goal/timeline was (re)set — used to detect falling behind schedule
  bmr: number;
  tdee: number;
  calorieBudget: number;
  protein: number;
  fat: number;
  carbs: number;
  onboardingComplete: boolean;
  learnedExpenditure?: number;
  lastWeightPromptDate?: string; // for 2-day weight popup
  waterRetentionPauseUntil?: number; // timestamp in MS
  katchMcardleActive?: boolean;
  firstWeekLockout?: boolean;
  // Goal-safety rail state (see checkGoalSafety in brain.ts)
  goalWarningIssuedAt?: string; // date the warning was first raised
  goalWarningReason?: 'overeating' | 'behind_schedule'; // which check raised it — determines what auto-correcting means
  goalAutoCapped?: boolean; // true once the brain has auto-corrected an unsafe surplus/deficit or timeline
  lastManualPlanEditDate?: string; // stamped whenever the user edits goal/calories themselves — cancels a pending warning
  // Goal-completion state (see checkGoalCompletion in brain.ts) — set once
  // reaching targetWeight auto-switches goal to 'maintain', so it only fires
  // once per goal until the user sets a new one via goal-editor.
  goalCompletionHandled?: boolean;
  // Health Connect (Android) / Apple Health (iOS) bridge — see src/lib/health.ts
  healthSyncEnabled?: boolean;
  // Local reminder notifications — see src/lib/notifications.ts
  notificationsEnabled?: boolean;
  // Set once the first-launch feature tour (src/components/FeatureTour.tsx) has been shown
  hasSeenFeatureTour?: boolean;
}

export interface FoodEntry {
  id: string;
  time: string;    // HH:MM
  description: string;
  calories: number;
  protein: number;
  carbs: number;
  fat: number;
  fiber?: number;
  vitaminA?: number;
  vitaminC?: number;
  vitaminD?: number;
  vitaminB12?: number;
  iron?: number;
  calcium?: number;
  sodium?: number;
  vitaminB1?: number;
  vitaminB2?: number;
  vitaminB3?: number;
  vitaminB5?: number;
  vitaminB6?: number;
  biotin?: number;
  folicAcid?: number;
  vitaminD2?: number;
  vitaminE?: number;
  vitaminK1?: number;
  zinc?: number;
  magnesium?: number;
  phosphorus?: number;
  copper?: number;
  potassium?: number;
  chromium?: number;
  selenium?: number;
  manganese?: number;
  molybdenum?: number;
  // Fat quality breakdown + the other nutrients DIET.md tracks that generic
  // "fat"/"carbs" totals don't capture.
  satFat?: number;
  monoFat?: number;
  polyFat?: number;
  transFat?: number;
  omega3?: number; // EPA+DHA, g
  choline?: number; // mg
  iodine?: number; // mcg
  addedSugar?: number; // g
  source: 'manual' | 'ai' | 'photo' | 'tile';
}

export interface DailyLog {
  date: string;
  weight?: number;
  bodyFat?: number;
  muscleMass?: number;
  // Per-body-part fat % from an InBody-style segmental scan — optional, since
  // most readings only give a whole-body bodyFat above. Lets the brain spot a
  // single region trending up faster than the rest (see checkRegionalFatTrend).
  segmentalFat?: { rightArm: number; leftArm: number; trunk: number; rightLeg: number; leftLeg: number };
  calories: number;
  protein: number;
  carbs: number;
  fat: number;
  fiber?: number;
  vitaminA?: number;
  vitaminC?: number;
  vitaminD?: number;
  vitaminB12?: number;
  iron?: number;
  calcium?: number;
  sodium?: number;
  vitaminB1?: number;
  vitaminB2?: number;
  vitaminB3?: number;
  vitaminB5?: number;
  vitaminB6?: number;
  biotin?: number;
  folicAcid?: number;
  vitaminD2?: number;
  vitaminE?: number;
  vitaminK1?: number;
  zinc?: number;
  magnesium?: number;
  phosphorus?: number;
  copper?: number;
  potassium?: number;
  chromium?: number;
  selenium?: number;
  manganese?: number;
  molybdenum?: number;
  satFat?: number;
  monoFat?: number;
  polyFat?: number;
  transFat?: number;
  omega3?: number;
  choline?: number;
  iodine?: number;
  addedSugar?: number;
  waterMl?: number;      // Deprecated in favor of water? Keeping for parsing safety
  water?: number;        // water intake in L
  creatine?: boolean;
  foodEntries: FoodEntry[];
  isRestDay?: boolean;
  waterRetentionFlag?: boolean; // if true, metabolism adjustments skipped
  extras?: { description: string; calories: number; protein: number; carbs: number; fat: number }[];
}

export interface WorkoutSet {
  weight: number;
  reps: number;
  rpe: number;
  side?: 'left' | 'right'; // only meaningful for unilateral exercises (see Exercise.isUnilateral)
}

export interface ExerciseLog {
  exerciseId: string;
  exerciseName: string;
  sets: WorkoutSet[];
}

export interface WorkoutLog {
  id: string;
  date: string;
  type: 'push' | 'pull' | 'legs';
  exercises: ExerciseLog[];
}

export interface FrequentFood {
  id: string;
  name: string;
  emoji?: string;
  unit: 'g' | 'ml' | 'unit' | 'scoop';
  defaultQty: number;
  caloriesPer: number;
  proteinPer: number;
  carbsPer: number;
  fatPer: number;
  // Optional micronutrients (per defaultQty)
  fiberPer?: number;
  vitaminCPer?: number;
  ironPer?: number;
  calciumPer?: number;
  sodiumPer?: number;
  isSupplement?: boolean;
  vitaminB1Per?: number;
  vitaminB2Per?: number;
  vitaminB3Per?: number;
  vitaminB5Per?: number;
  vitaminB6Per?: number;
  biotinPer?: number;
  folicAcidPer?: number;
  vitaminD2Per?: number;
  vitaminEPer?: number;
  vitaminK1Per?: number;
  zincPer?: number;
  magnesiumPer?: number;
  phosphorusPer?: number;
  copperPer?: number;
  potassiumPer?: number;
  chromiumPer?: number;
  seleniumPer?: number;
  manganesePer?: number;
  molybdenumPer?: number;
  satFatPer?: number;
  monoFatPer?: number;
  polyFatPer?: number;
  transFatPer?: number;
  omega3Per?: number;
  cholinePer?: number;
  iodinePer?: number;
  addedSugarPer?: number;
}

export interface EpochSnapshot {
  id: string;
  startDate: string;
  endDate: string;
  trueExpenditure: number;
  avgRPE: number;
  weightDelta: number;
  volumeDelta: number;
  pwr: number;
  startMuscle?: number;
  startFat?: number;
  endMuscle?: number;
  endFat?: number;
  qualityScore?: number;
}

export interface BrainInsight {
  id: string;
  date: string;
  type: 'metabolic' | 'performance' | 'deload' | 'plateau' | 'nutrient' | 'suggestion' | 'goal-safety' | 'regional-fat' | 'imbalance' | 'goal-complete';
  title: string;
  body: string; // short, plain-language — always shown
  details?: string; // the full numbers/reasoning — shown behind a "Why?" toggle
  actionLabel?: string;
  actionValue?: any;
  dismissed?: boolean;
}

interface StoreContextValue {
  profile: Profile | null;
  dailyLogs: DailyLog[];
  workoutLogs: WorkoutLog[];
  frequentFoods: FrequentFood[];
  insights: BrainInsight[];
  epochSnapshots: EpochSnapshot[];
  loaded: boolean;
  setProfile: (p: Profile) => Promise<void>;
  addDailyLog: (l: DailyLog) => Promise<void>;
  updateDailyLog: (date: string, l: Partial<DailyLog>) => Promise<void>;
  getDailyLog: (date: string) => DailyLog | undefined;
  getOrCreateDailyLog: (date: string) => DailyLog;
  addWorkoutLog: (w: WorkoutLog) => Promise<void>;
  addFrequentFood: (f: FrequentFood) => Promise<void>;
  removeFrequentFood: (id: string) => Promise<void>;
  updateFrequentFoods: (foods: FrequentFood[]) => Promise<void>;
  addInsight: (i: BrainInsight) => Promise<void>;
  dismissInsight: (id: string) => Promise<void>;
  addEpochSnapshot: (e: EpochSnapshot) => Promise<void>;
  clearAll: () => Promise<void>;
  /** Overwrites local state + AsyncStorage from a pulled remote snapshot (used on first sign-in on a new device). */
  hydrateFromRemote: (snapshot: {
    profile: Profile | null;
    dailyLogs: DailyLog[];
    workoutLogs: WorkoutLog[];
    frequentFoods: FrequentFood[];
    epochSnapshots: EpochSnapshot[];
  }) => Promise<void>;
}

const KEYS = {
  profile: 'aurafit_profile',
  dailyLogs: 'aurafit_daily_logs',
  workoutLogs: 'aurafit_workout_logs',
  frequentFoods: 'aurafit_frequents',
  insights: 'aurafit_insights',
  epochs: 'aurafit_epochs',
};

const StoreContext = createContext<StoreContextValue | null>(null);

function emptyLog(date: string): DailyLog {
  return {
    date,
    calories: 0, protein: 0, carbs: 0, fat: 0,
    waterMl: 0,
    foodEntries: [],
  };
}

export function StoreProvider({ children }: { children: React.ReactNode }) {
  const [profile, setProfileState] = useState<Profile | null>(null);
  const [dailyLogs, setDailyLogs] = useState<DailyLog[]>([]);
  const [workoutLogs, setWorkoutLogs] = useState<WorkoutLog[]>([]);
  const [frequentFoods, setFrequentFoods] = useState<FrequentFood[]>([]);
  const [insights, setInsights] = useState<BrainInsight[]>([]);
  const [epochSnapshots, setEpochSnapshots] = useState<EpochSnapshot[]>([]);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    (async () => {
      try {
        const [p, d, w, f, ins, eps] = await Promise.all([
          AsyncStorage.getItem(KEYS.profile),
          AsyncStorage.getItem(KEYS.dailyLogs),
          AsyncStorage.getItem(KEYS.workoutLogs),
          AsyncStorage.getItem(KEYS.frequentFoods),
          AsyncStorage.getItem(KEYS.insights),
          AsyncStorage.getItem(KEYS.epochs),
        ]);
        if (p) setProfileState(JSON.parse(p));
        if (d) {
          // Migrate old logs that don't have waterMl/foodEntries
          const parsed = JSON.parse(d).map((l: any) => ({
            ...l,
            waterMl: l.waterMl ?? 0,
            foodEntries: l.foodEntries ?? [],
          }));
          setDailyLogs(parsed);
        }
        if (w) setWorkoutLogs(JSON.parse(w));
        if (f) setFrequentFoods(JSON.parse(f));
        if (ins) {
          // Insight titles used to be saved with a leading emoji baked in
          // (e.g. "🧠 Metabolic Mirror") — stripping emoji from brain.ts only
          // affects NEWLY generated insights, not ones already persisted
          // here, so clean up old records on load too.
          const parsedIns = JSON.parse(ins).map((i: BrainInsight) => ({
            ...i,
            title: i.title.replace(/^[\p{Emoji_Presentation}\p{Extended_Pictographic}️]+\s*/u, ''),
          }));
          setInsights(parsedIns);
        }
        if (eps) setEpochSnapshots(JSON.parse(eps));
      } catch (e) {
        console.error('Store load error:', e);
      }
      setLoaded(true);
    })();
  }, []);

  const setProfile = useCallback(async (p: Profile) => {
    setProfileState(p);
    await AsyncStorage.setItem(KEYS.profile, JSON.stringify(p));
  }, []);

  const addDailyLog = useCallback(async (log: DailyLog) => {
    setDailyLogs(prev => {
      const idx = prev.findIndex(l => l.date === log.date);
      let next: DailyLog[];
      if (idx >= 0) {
        next = [...prev];
        next[idx] = log;
      } else {
        next = [...prev, log].sort((a, b) => a.date.localeCompare(b.date));
      }
      AsyncStorage.setItem(KEYS.dailyLogs, JSON.stringify(next));
      return next;
    });
  }, []);

  const updateDailyLog = useCallback(async (date: string, partial: Partial<DailyLog>) => {
    setDailyLogs(prev => {
      const idx = prev.findIndex(l => l.date === date);
      let next: DailyLog[];
      if (idx >= 0) {
        next = [...prev];
        next[idx] = { ...next[idx], ...partial };
      } else {
        next = [...prev, { ...emptyLog(date), ...partial }].sort((a, b) => a.date.localeCompare(b.date));
      }
      AsyncStorage.setItem(KEYS.dailyLogs, JSON.stringify(next));
      return next;
    });
  }, []);

  const getDailyLog = useCallback((date: string) => {
    return dailyLogs.find(l => l.date === date);
  }, [dailyLogs]);

  const getOrCreateDailyLog = useCallback((date: string) => {
    return dailyLogs.find(l => l.date === date) || emptyLog(date);
  }, [dailyLogs]);

  const addWorkoutLog = useCallback(async (w: WorkoutLog) => {
    setWorkoutLogs(prev => {
      const next = [...prev, w].sort((a, b) => a.date.localeCompare(b.date));
      AsyncStorage.setItem(KEYS.workoutLogs, JSON.stringify(next));
      return next;
    });
  }, []);

  const addFrequentFood = useCallback(async (f: FrequentFood) => {
    setFrequentFoods(prev => {
      const next = [...prev, f];
      AsyncStorage.setItem(KEYS.frequentFoods, JSON.stringify(next));
      return next;
    });
  }, []);

  const removeFrequentFood = useCallback(async (id: string) => {
    setFrequentFoods(prev => {
      const next = prev.filter(f => f.id !== id);
      AsyncStorage.setItem(KEYS.frequentFoods, JSON.stringify(next));
      return next;
    });
  }, []);

  const updateFrequentFoods = useCallback(async (foods: FrequentFood[]) => {
    setFrequentFoods(foods);
    await AsyncStorage.setItem(KEYS.frequentFoods, JSON.stringify(foods));
  }, []);

  const addInsight = useCallback(async (i: BrainInsight) => {
    setInsights(prev => {
      const exists = prev.find(p => p.type === i.type && p.date === i.date);
      if (exists) return prev;
      const next = [...prev, i].slice(-50);
      AsyncStorage.setItem(KEYS.insights, JSON.stringify(next));
      return next;
    });
  }, []);

  const dismissInsight = useCallback(async (id: string) => {
    setInsights(prev => {
      const next = prev.map(i => i.id === id ? { ...i, dismissed: true } : i);
      AsyncStorage.setItem(KEYS.insights, JSON.stringify(next));
      return next;
    });
  }, []);

  const addEpochSnapshot = useCallback(async (e: EpochSnapshot) => {
    setEpochSnapshots(prev => {
      const next = [...prev, e].sort((a, b) => a.startDate.localeCompare(b.startDate));
      AsyncStorage.setItem(KEYS.epochs, JSON.stringify(next));
      return next;
    });
  }, []);

  const clearAll = useCallback(async () => {
    setProfileState(null);
    setDailyLogs([]);
    setWorkoutLogs([]);
    setFrequentFoods([]);
    setInsights([]);
    setEpochSnapshots([]);
    await AsyncStorage.multiRemove(Object.values(KEYS));
  }, []);

  const hydrateFromRemote = useCallback(async (snapshot: {
    profile: Profile | null;
    dailyLogs: DailyLog[];
    workoutLogs: WorkoutLog[];
    frequentFoods: FrequentFood[];
    epochSnapshots: EpochSnapshot[];
  }) => {
    if (snapshot.profile) {
      setProfileState(snapshot.profile);
      await AsyncStorage.setItem(KEYS.profile, JSON.stringify(snapshot.profile));
    }
    const sortedDaily = [...snapshot.dailyLogs].sort((a, b) => a.date.localeCompare(b.date));
    setDailyLogs(sortedDaily);
    await AsyncStorage.setItem(KEYS.dailyLogs, JSON.stringify(sortedDaily));

    const sortedWorkouts = [...snapshot.workoutLogs].sort((a, b) => a.date.localeCompare(b.date));
    setWorkoutLogs(sortedWorkouts);
    await AsyncStorage.setItem(KEYS.workoutLogs, JSON.stringify(sortedWorkouts));

    setFrequentFoods(snapshot.frequentFoods);
    await AsyncStorage.setItem(KEYS.frequentFoods, JSON.stringify(snapshot.frequentFoods));

    const sortedEpochs = [...snapshot.epochSnapshots].sort((a, b) => a.startDate.localeCompare(b.startDate));
    setEpochSnapshots(sortedEpochs);
    await AsyncStorage.setItem(KEYS.epochs, JSON.stringify(sortedEpochs));
  }, []);

  return React.createElement(StoreContext.Provider, {
    value: {
      profile, dailyLogs, workoutLogs, frequentFoods, insights, epochSnapshots, loaded,
      setProfile, addDailyLog, updateDailyLog, getDailyLog, getOrCreateDailyLog,
      addWorkoutLog, addFrequentFood, removeFrequentFood, updateFrequentFoods,
      addInsight, dismissInsight, addEpochSnapshot, clearAll, hydrateFromRemote,
    },
  }, children);
}

export function useStore(): StoreContextValue {
  const ctx = useContext(StoreContext);
  if (!ctx) throw new Error('useStore must be inside StoreProvider');
  return ctx;
}
