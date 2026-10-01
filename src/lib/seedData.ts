// Seed data generator for testing graphs and brain features
import { DailyLog, FoodEntry, WorkoutLog, FrequentFood } from '../store';

function rand(min: number, max: number) {
  return Math.round(min + Math.random() * (max - min));
}

function randFloat(min: number, max: number, decimals = 1) {
  return parseFloat((min + Math.random() * (max - min)).toFixed(decimals));
}

function dateStr(daysAgo: number): string {
  const d = new Date();
  d.setDate(d.getDate() - daysAgo);
  return d.toISOString().split('T')[0];
}

const MEAL_TEMPLATES = [
  { desc: '🥣 Oats with milk', cal: 320, p: 12, c: 50, f: 8, fiber: 5, calcium: 200, vitC: 2, iron: 3 },
  { desc: '🍳 3 eggs scrambled', cal: 240, p: 18, c: 2, f: 18, fiber: 0, vitB12: 1.8, iron: 2.7, calcium: 75 },
  { desc: '🍗 Chicken breast 200g', cal: 330, p: 62, c: 0, f: 7, fiber: 0, vitB12: 0.6, iron: 1.3 },
  { desc: '🍚 Rice bowl with dal', cal: 450, p: 14, c: 75, f: 8, fiber: 6, iron: 3, calcium: 40 },
  { desc: '🥛 Protein shake', cal: 180, p: 30, c: 8, f: 3, fiber: 1, calcium: 150, vitB12: 1.2 },
  { desc: '🍌 2 bananas', cal: 178, p: 2, c: 46, f: 0, fiber: 5, vitC: 18, calcium: 10 },
  { desc: '🫓 3 rotis with sabzi', cal: 520, p: 15, c: 80, f: 14, fiber: 8, iron: 4.5, vitA: 200, vitC: 15 },
  { desc: '🥜 Almonds 30g', cal: 170, p: 6, c: 6, f: 15, fiber: 3, calcium: 75, iron: 1, vitE: 7 },
  { desc: '🥗 Paneer salad', cal: 280, p: 20, c: 10, f: 18, fiber: 3, calcium: 350, vitA: 100 },
  { desc: '🍞 PB toast', cal: 310, p: 10, c: 35, f: 16, fiber: 4, iron: 1.5 },
  { desc: '🐟 Fish curry', cal: 350, p: 35, c: 12, f: 18, fiber: 2, vitB12: 4, iron: 2, calcium: 60 },
  { desc: '🧀 Cheese sandwich', cal: 380, p: 16, c: 40, f: 18, fiber: 2, calcium: 300, sodium: 600 },
];

export function generateSeedData(days = 21): { dailyLogs: DailyLog[]; workoutLogs: WorkoutLog[]; frequentFoods: FrequentFood[] } {
  const dailyLogs: DailyLog[] = [];
  const workoutLogs: WorkoutLog[] = [];

  // Weight starts at ~63 and trends slightly up (bulk)
  let baseWeight = 63;

  for (let i = days; i >= 0; i--) {
    const date = dateStr(i);

    // Pick 3-5 meals for the day
    const mealCount = rand(3, 5);
    const shuffled = [...MEAL_TEMPLATES].sort(() => Math.random() - 0.5);
    const meals = shuffled.slice(0, mealCount);

    const foodEntries: FoodEntry[] = meals.map((meal, idx) => {
      const mult = randFloat(0.7, 1.3); // portion variance
      return {
        id: `seed_${date}_${idx}`,
        time: ['08:30', '12:30', '16:00', '19:30', '22:00'][idx] || '12:00',
        description: meal.desc,
        calories: Math.round(meal.cal * mult),
        protein: Math.round(meal.p * mult),
        carbs: Math.round(meal.c * mult),
        fat: Math.round(meal.f * mult),
        fiber: Math.round((meal.fiber || 0) * mult),
        vitaminA: Math.round((meal.vitA || 0) * mult),
        vitaminC: Math.round((meal.vitC || 0) * mult),
        vitaminB12: parseFloat(((meal.vitB12 || 0) * mult).toFixed(1)),
        iron: parseFloat(((meal.iron || 0) * mult).toFixed(1)),
        calcium: Math.round((meal.calcium || 0) * mult),
        sodium: Math.round((meal.sodium || rand(100, 400)) * mult),
        source: 'ai' as const,
      };
    });

    // Sum totals
    const totals = foodEntries.reduce((acc, e) => ({
      cal: acc.cal + e.calories,
      p: acc.p + e.protein,
      c: acc.c + e.carbs,
      f: acc.f + e.fat,
      fiber: acc.fiber + (e.fiber || 0),
      vitA: acc.vitA + (e.vitaminA || 0),
      vitC: acc.vitC + (e.vitaminC || 0),
      vitB12: acc.vitB12 + (e.vitaminB12 || 0),
      iron: acc.iron + (e.iron || 0),
      calcium: acc.calcium + (e.calcium || 0),
      sodium: acc.sodium + (e.sodium || 0),
    }), { cal: 0, p: 0, c: 0, f: 0, fiber: 0, vitA: 0, vitC: 0, vitB12: 0, iron: 0, calcium: 0, sodium: 0 });

    // Weight: slow uptrend with noise
    const dayNoise = randFloat(-0.3, 0.3);
    const trendWeight = baseWeight + ((days - i) / days) * 3; // gain ~3kg over period
    const weight = parseFloat((trendWeight + dayNoise).toFixed(1));

    const isRestDay = i % 7 === 0 || i % 7 === 4; // rest on certain days

    // Workouts on non-rest days (PPL rotation)
    if (!isRestDay) {
      const types: ('push' | 'pull' | 'legs')[] = ['push', 'pull', 'legs'];
      const type = types[i % 3];
      const exerciseNames: Record<string, string[]> = {
        push: ['Bench Press', 'OHP', 'Incline DB'],
        pull: ['Barbell Row', 'Pull-ups', 'Bicep Curl'],
        legs: ['Squat', 'Leg Press', 'RDL'],
      };

      // Progressive overload: weight increases over time
      const baseLift = type === 'legs' ? 80 : type === 'push' ? 60 : 50;
      let progression = ((days - i) / days) * 15; // gain ~15kg over period
      let baseRPE = 7;

      // BRAIN V2 TEST DATA: Last 42 days (i <= 42) simulate stalled strength and high fatigue
      if (i <= 42) {
        progression = 8; // completely flat progression
        baseRPE = 8.5; // push rpe closer to 9-10
      }

      const exercises = exerciseNames[type].map((name, exIdx) => ({
        exerciseId: `${type}_${exIdx}`,
        exerciseName: name,
        sets: Array.from({ length: rand(3, 5) }).map(() => ({
          weight: Math.round(baseLift + progression + (exIdx * -10) + rand(-2, 2)),
          reps: rand(6, 12),
          rpe: randFloat(baseRPE, baseRPE + 1.5),
        })),
      }));

      workoutLogs.push({
        id: `seed_workout_${date}`,
        date,
        type,
        exercises,
      });
    }

    // BRAIN V2 TEST DATA: Simulate a massive sodium spike today (i=0) to trigger Noise Filter
    let simulatedSodium = totals.sodium;
    if (i === 0) simulatedSodium += 5000;

    const log: DailyLog = {
      date,
      weight: i % 2 === 0 ? weight : undefined,
      calories: totals.cal,
      protein: totals.p,
      carbs: totals.c,
      fat: totals.f,
      fiber: totals.fiber,
      vitaminA: totals.vitA,
      vitaminC: totals.vitC,
      vitaminB12: parseFloat(totals.vitB12.toFixed(1)),
      iron: parseFloat(totals.iron.toFixed(1)),
      calcium: totals.calcium,
      sodium: simulatedSodium,
      waterMl: rand(1500, 3500),
      foodEntries,
      isRestDay,
    };
    dailyLogs.push(log);
  }

  const frequentFoods: FrequentFood[] = [
    { id: 'ff1', name: 'Milk', emoji: '🥛', unit: 'ml', defaultQty: 250, caloriesPer: 0.49, proteinPer: 0.033, carbsPer: 0.048, fatPer: 0.02 },
    { id: 'ff2', name: 'Oats', emoji: '🥣', unit: 'g', defaultQty: 90, caloriesPer: 3.89, proteinPer: 0.137, carbsPer: 0.678, fatPer: 0.069 },
    { id: 'ff3', name: 'Banana', emoji: '🍌', unit: 'unit', defaultQty: 1, caloriesPer: 89, proteinPer: 1.1, carbsPer: 22.8, fatPer: 0.3 },
    { id: 'ff4', name: 'Eggs', emoji: '🍳', unit: 'unit', defaultQty: 1, caloriesPer: 78, proteinPer: 6.3, carbsPer: 0.6, fatPer: 5.3 },
    { id: 'ff5', name: 'Whey Scoop', emoji: '🥤', unit: 'scoop', defaultQty: 1, caloriesPer: 120, proteinPer: 24, carbsPer: 3, fatPer: 1.5 },
    { id: 'ff6', name: 'Rice', emoji: '🍚', unit: 'g', defaultQty: 150, caloriesPer: 1.3, proteinPer: 0.027, carbsPer: 0.28, fatPer: 0.003 },
  ];

  return { dailyLogs, workoutLogs, frequentFoods };
}
