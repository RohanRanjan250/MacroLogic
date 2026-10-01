// Seed data generator for testing graphs and brain features.
// Mirrors a real fixed Indian lean-bulk meal plan (5 meals/day, ~3025 kcal,
// ~147g protein, ~426g carbs, ~83g fat) instead of randomly shuffled generic
// meals, so the "Load Test Data" button produces logs that look like a real
// person actually eating the same plan every day with normal variance.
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

// ——————————————————————————————————————————————
// FOOD CATALOG — real per-serving macros, matching the actual diet plan
// ——————————————————————————————————————————————

interface FoodDef {
  name: string;
  emoji: string;
  cal: number; p: number; c: number; f: number;
  fiber?: number; sodium?: number;
  vitA?: number; vitC?: number; vitD?: number; vitE?: number;
  vitB1?: number; vitB2?: number; vitB3?: number; vitB6?: number; vitB12?: number;
  biotin?: number; folicAcid?: number;
  zinc?: number; magnesium?: number; potassium?: number; calcium?: number;
  iron?: number; copper?: number; selenium?: number; manganese?: number; chromium?: number; molybdenum?: number;
}

const FOODS: Record<string, FoodDef> = {
  banana: { name: '🍌 Banana (1 medium)', emoji: '🍌', cal: 105, p: 1.3, c: 27, f: 0.4, fiber: 3.1, sodium: 1, vitC: 10, potassium: 422, vitB6: 0.4 },
  milkZeroFat: { name: '🥛 Amul zero-fat milk 500ml', emoji: '🥛', cal: 175, p: 17.5, c: 25, f: 0.5, sodium: 325, calcium: 600, vitB12: 1.9 },
  oats: { name: '🥣 Oats 100g', emoji: '🥣', cal: 407, p: 12, c: 68.5, f: 9.5, fiber: 9, sodium: 4, iron: 4, magnesium: 130, zinc: 3 },
  peanutButter: { name: '🥜 Peanut butter 32g', emoji: '🥜', cal: 203, p: 8.6, c: 7.6, f: 15.4, fiber: 2.4, sodium: 150, vitE: 2, vitB3: 4 },
  creatine: { name: '💊 Creatine monohydrate 5g', emoji: '💊', cal: 0, p: 0, c: 0, f: 0 },
  chickenBreast: { name: '🍗 Chicken breast 200g raw', emoji: '🍗', cal: 240, p: 45, c: 0, f: 5.2, sodium: 75, iron: 1.4, zinc: 1.8, vitB6: 1.9, vitB12: 0.6 },
  cookingOil: { name: '🫒 Cooking oil 1 tbsp', emoji: '🫒', cal: 120, p: 0, c: 0, f: 14, vitE: 2.5 },
  riceCooked: { name: '🍚 Rice (cooked) 300g', emoji: '🍚', cal: 390, p: 8.1, c: 84, f: 0.9, fiber: 1.5, sodium: 3 },
  roti: { name: '🫓 4 rotis', emoji: '🫓', cal: 280, p: 8, c: 56, f: 4, fiber: 6, sodium: 5 },
  multivitamin: { name: '💊 Multivitamin tablet', emoji: '💊', cal: 0, p: 0, c: 0, f: 0, vitA: 900, vitC: 90, vitD: 20, vitE: 15, vitB1: 1.5, vitB2: 1.7, vitB3: 20, vitB6: 2, vitB12: 6, folicAcid: 400, biotin: 30, zinc: 11, selenium: 55, copper: 0.9, manganese: 2.3, chromium: 35, molybdenum: 45 },
  fishOil: { name: '🐟 Fish oil capsule', emoji: '🐟', cal: 14, p: 0.3, c: 0, f: 1.4 },
  salad: { name: '🥗 Salad bowl', emoji: '🥗', cal: 30, p: 1, c: 5, f: 0.2, fiber: 2, sodium: 10, vitA: 150, vitC: 15 },
  eggsBoiled4: { name: '🍳 4 boiled eggs', emoji: '🍳', cal: 286, p: 25.2, c: 1.4, f: 19, sodium: 280, vitD: 4.4, vitB12: 2.4, calcium: 112 },
  pohaDry: { name: '🍛 Poha (soaked) 125g dry', emoji: '🍛', cal: 451, p: 7.5, c: 102, f: 1.6, fiber: 4, sodium: 6, iron: 7 },
  dahi: { name: '🥣 Amul Masti dahi 450g', emoji: '🥣', cal: 277, p: 18, c: 20, f: 14, sodium: 225, calcium: 600 },
  sugar: { name: '🍬 Sugar 2 tsp', emoji: '🍬', cal: 40, p: 0, c: 10, f: 0 },
};

/** Build one FoodEntry from a food-catalog item, with portion variance applied. */
function entry(id: string, time: string, food: FoodDef, mult: number): FoodEntry {
  const r = (v?: number, decimals = 0) => v == null ? undefined : parseFloat((v * mult).toFixed(decimals));
  return {
    id, time, description: food.name,
    calories: Math.round(food.cal * mult),
    protein: r(food.p, 1)!,
    carbs: r(food.c, 1)!,
    fat: r(food.f, 1)!,
    fiber: r(food.fiber),
    sodium: r(food.sodium),
    vitaminA: r(food.vitA), vitaminC: r(food.vitC), vitaminD: r(food.vitD, 1), vitaminE: r(food.vitE, 1),
    vitaminB1: r(food.vitB1, 1), vitaminB2: r(food.vitB2, 1), vitaminB3: r(food.vitB3, 1),
    vitaminB6: r(food.vitB6, 1), vitaminB12: r(food.vitB12, 1),
    biotin: r(food.biotin), folicAcid: r(food.folicAcid),
    zinc: r(food.zinc, 1), magnesium: r(food.magnesium), potassium: r(food.potassium), calcium: r(food.calcium),
    iron: r(food.iron, 1), copper: r(food.copper, 1), selenium: r(food.selenium), manganese: r(food.manganese, 1),
    chromium: r(food.chromium), molybdenum: r(food.molybdenum),
    source: 'ai' as const,
  };
}

export function generateSeedData(days = 21): { dailyLogs: DailyLog[]; workoutLogs: WorkoutLog[]; frequentFoods: FrequentFood[] } {
  const dailyLogs: DailyLog[] = [];
  const workoutLogs: WorkoutLog[] = [];

  // Weight starts at ~63 and trends slightly up (lean bulk)
  let baseWeight = 63;

  // Body composition starts here and improves slowly (lean bulk: muscle up, fat % down)
  const startBodyFat = 16.5;
  const startMuscleMass = 29.5;

  for (let i = days; i >= 0; i--) {
    const date = dateStr(i);
    const isRestDay = i % 7 === 0 || i % 7 === 4; // rest on certain days
    const progress = (days - i) / days; // 0 -> 1 across the seeded window

    // Portion variance per meal — real logging isn't identical every day
    const v = () => randFloat(0.9, 1.1, 2);
    const foodEntries: FoodEntry[] = [];
    let idx = 0;

    // 5:00 AM — pre-gym banana (only on training days)
    if (!isRestDay) {
      foodEntries.push(entry(`seed_${date}_${idx++}`, '05:00', FOODS.banana, v()));
    }

    // 7:00 AM — breakfast: milk + oats + 2 bananas + peanut butter + creatine
    const bfMult = v();
    foodEntries.push(entry(`seed_${date}_${idx++}`, '07:00', FOODS.milkZeroFat, bfMult));
    foodEntries.push(entry(`seed_${date}_${idx++}`, '07:00', FOODS.oats, bfMult));
    foodEntries.push(entry(`seed_${date}_${idx++}`, '07:05', FOODS.banana, v()));
    foodEntries.push(entry(`seed_${date}_${idx++}`, '07:05', FOODS.banana, v()));
    foodEntries.push(entry(`seed_${date}_${idx++}`, '07:10', FOODS.peanutButter, v()));
    foodEntries.push(entry(`seed_${date}_${idx++}`, '07:10', FOODS.creatine, 1));

    // 1:00 PM — lunch: chicken + oil + rice (occasionally roti) + multivitamin + fish oil (+ salad most days)
    const lunchMult = v();
    foodEntries.push(entry(`seed_${date}_${idx++}`, '13:00', FOODS.chickenBreast, lunchMult));
    foodEntries.push(entry(`seed_${date}_${idx++}`, '13:00', FOODS.cookingOil, v()));
    foodEntries.push(entry(`seed_${date}_${idx++}`, '13:00', Math.random() < 0.85 ? FOODS.riceCooked : FOODS.roti, v()));
    foodEntries.push(entry(`seed_${date}_${idx++}`, '13:05', FOODS.multivitamin, 1));
    foodEntries.push(entry(`seed_${date}_${idx++}`, '13:05', FOODS.fishOil, 1));
    if (Math.random() < 0.7) {
      foodEntries.push(entry(`seed_${date}_${idx++}`, '13:10', FOODS.salad, v()));
    }

    // 5:00 PM — evening snack: 4 eggs + banana
    foodEntries.push(entry(`seed_${date}_${idx++}`, '17:00', FOODS.eggsBoiled4, v()));
    foodEntries.push(entry(`seed_${date}_${idx++}`, '17:05', FOODS.banana, v()));

    // 9:00 PM — dinner: soaked poha + dahi + sugar
    const dinnerMult = v();
    foodEntries.push(entry(`seed_${date}_${idx++}`, '21:00', FOODS.pohaDry, dinnerMult));
    foodEntries.push(entry(`seed_${date}_${idx++}`, '21:00', FOODS.dahi, dinnerMult));
    foodEntries.push(entry(`seed_${date}_${idx++}`, '21:00', FOODS.sugar, v()));

    // Sum totals from the actual entries (no separate hardcoded totals to drift out of sync)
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

    // Weight: slow uptrend with noise (lean bulk)
    const dayNoise = randFloat(-0.3, 0.3);
    const trendWeight = baseWeight + progress * 3; // gain ~3kg over period
    const weight = parseFloat((trendWeight + dayNoise).toFixed(1));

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
      let progression = progress * 15; // gain ~15kg over period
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
      // Round every summed total — individual FoodEntry macros carry 1-2
      // decimals of portion-variance precision, and summing ~15 of them
      // across a day accumulates floating-point noise (e.g. 282.00000000003)
      // that otherwise shows up raw in the UI.
      calories: Math.round(totals.cal),
      protein: Math.round(totals.p),
      carbs: Math.round(totals.c),
      fat: Math.round(totals.f),
      fiber: Math.round(totals.fiber),
      vitaminA: Math.round(totals.vitA),
      vitaminC: Math.round(totals.vitC),
      vitaminB12: parseFloat(totals.vitB12.toFixed(1)),
      iron: parseFloat(totals.iron.toFixed(1)),
      calcium: Math.round(totals.calcium),
      sodium: Math.round(simulatedSodium),
      waterMl: rand(2500, 4000),
      foodEntries,
      isRestDay,
      creatine: true, // taken with breakfast every day in this plan — feeds the saturation offset + streak
    };

    // Body Composition Audit: a scale/InBody reading every ~7 days, slowly improving (lean bulk)
    if (i % 7 === 0) {
      log.bodyFat = parseFloat((startBodyFat - progress * 1.5 + randFloat(-0.2, 0.2)).toFixed(1));
      log.muscleMass = parseFloat((startMuscleMass + progress * 2.2 + randFloat(-0.15, 0.15)).toFixed(1));
    }

    dailyLogs.push(log);
  }

  const frequentFoods: FrequentFood[] = [
    { id: 'ff1', name: 'Amul Zero Fat Milk', emoji: '🥛', unit: 'ml', defaultQty: 500, caloriesPer: 0.35, proteinPer: 0.035, carbsPer: 0.05, fatPer: 0.001 },
    { id: 'ff2', name: 'Oats', emoji: '🥣', unit: 'g', defaultQty: 100, caloriesPer: 4.07, proteinPer: 0.12, carbsPer: 0.685, fatPer: 0.095 },
    { id: 'ff3', name: 'Banana', emoji: '🍌', unit: 'unit', defaultQty: 1, caloriesPer: 105, proteinPer: 1.3, carbsPer: 27, fatPer: 0.4 },
    { id: 'ff4', name: 'Peanut Butter', emoji: '🥜', unit: 'g', defaultQty: 32, caloriesPer: 6.34, proteinPer: 0.27, carbsPer: 0.24, fatPer: 0.48 },
    { id: 'ff5', name: 'Chicken Breast (raw)', emoji: '🍗', unit: 'g', defaultQty: 200, caloriesPer: 1.2, proteinPer: 0.225, carbsPer: 0, fatPer: 0.026 },
    { id: 'ff6', name: 'Rice (cooked)', emoji: '🍚', unit: 'g', defaultQty: 300, caloriesPer: 1.3, proteinPer: 0.027, carbsPer: 0.28, fatPer: 0.003 },
    { id: 'ff7', name: 'Eggs (boiled)', emoji: '🍳', unit: 'unit', defaultQty: 1, caloriesPer: 71.5, proteinPer: 6.3, carbsPer: 0.35, fatPer: 4.75 },
    { id: 'ff8', name: 'Poha (dry)', emoji: '🍛', unit: 'g', defaultQty: 125, caloriesPer: 3.61, proteinPer: 0.06, carbsPer: 0.816, fatPer: 0.0128 },
    { id: 'ff9', name: 'Amul Masti Dahi', emoji: '🥣', unit: 'g', defaultQty: 450, caloriesPer: 0.616, proteinPer: 0.04, carbsPer: 0.044, fatPer: 0.031 },
    { id: 'ff10', name: 'Creatine Monohydrate', emoji: '💊', unit: 'g', defaultQty: 5, caloriesPer: 0, proteinPer: 0, carbsPer: 0, fatPer: 0, isSupplement: true },
    { id: 'ff11', name: 'Multivitamin', emoji: '💊', unit: 'unit', defaultQty: 1, caloriesPer: 0, proteinPer: 0, carbsPer: 0, fatPer: 0, isSupplement: true },
    { id: 'ff12', name: 'Fish Oil', emoji: '🐟', unit: 'unit', defaultQty: 1, caloriesPer: 14, proteinPer: 0.3, carbsPer: 0, fatPer: 1.4, isSupplement: true },
  ];

  return { dailyLogs, workoutLogs, frequentFoods };
}
