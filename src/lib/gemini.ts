// gemini-2.0-flash was retired by Google (404s now); gemini-3.8-flash is its
// replacement. The key itself must come from .env (EXPO_PUBLIC_GEMINI_API_KEY)
// — the previous hardcoded key got flagged as leaked and permanently revoked
// by Google, which is exactly what happens to API keys shipped in client
// source. Get a fresh key at https://aistudio.google.com/apikey.
const GEMINI_ENDPOINT = 'https://generativelanguage.googleapis.com/v1beta/models/gemini-3.8-flash:generateContent';
const API_KEY = process.env.EXPO_PUBLIC_GEMINI_API_KEY || '';
const isGeminiConfigured = Boolean(API_KEY);
if (!isGeminiConfigured) {
  console.warn('[Gemini] EXPO_PUBLIC_GEMINI_API_KEY is not set — AI food logging will silently use the crude keyword-matching fallback until a key is added to .env.');
}

// gemini-3.8-flash "thinks" before answering by default, which both burns
// through maxOutputTokens on reasoning (risking truncated JSON) and slows
// every call down for no benefit on a plain extraction task — disable it.
const FAST_EXTRACTION_CONFIG = { thinkingConfig: { thinkingBudget: 0 } };

/** The model sometimes splits its answer across multiple `parts` — reading
 *  only parts[0] silently truncates valid JSON mid-object. */
function extractText(data: any): string {
  const parts = data?.candidates?.[0]?.content?.parts;
  if (!Array.isArray(parts)) return '';
  return parts.map((p: any) => p?.text || '').join('');
}

export interface MacroResult {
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
  satFat?: number;
  monoFat?: number;
  polyFat?: number;
  transFat?: number;
  omega3?: number;
  choline?: number;
  iodine?: number;
  addedSugar?: number;
  description: string;
}

const TEXT_PROMPT = `You are a nutrition expert. The user will describe food they ate.
Estimate the macronutrients AND micronutrients as accurately as possible.
Return ONLY a valid JSON object with NO markdown formatting, NO backticks, NO explanation. Just the raw JSON:
{"calories": 0, "protein": 0, "carbs": 0, "fat": 0, "fiber": 0, "vitaminA": 0, "vitaminC": 0, "vitaminD": 0, "vitaminB12": 0, "iron": 0, "calcium": 0, "sodium": 0, "satFat": 0, "monoFat": 0, "polyFat": 0, "transFat": 0, "omega3": 0, "choline": 0, "iodine": 0, "addedSugar": 0, "description": "short name"}

All macro values in grams. Calories in kcal. Vitamins: A in mcg, C in mg, D in mcg, B12 in mcg. Iron in mg, Calcium in mg, Sodium in mg.
satFat/monoFat/polyFat/transFat in grams (should roughly sum to the total fat). omega3 is EPA+DHA in grams. choline in mg. iodine in mcg. addedSugar in grams (sugar added during processing/cooking — NOT natural sugar from fruit/milk; estimate 0 if the food has no added sugar).
Be realistic with Indian portion sizes.

User's food: `;

const PHOTO_PROMPT = `You are a nutrition facts label reader. The user has taken a photo of a nutrition facts label on food packaging.
Extract ALL the nutritional information visible on this label.
Return ONLY a valid JSON object with NO markdown formatting, NO backticks, NO explanation. Just the raw JSON:
{"calories": 0, "protein": 0, "carbs": 0, "fat": 0, "fiber": 0, "vitaminA": 0, "vitaminC": 0, "vitaminD": 0, "vitaminB12": 0, "iron": 0, "calcium": 0, "sodium": 0, "satFat": 0, "monoFat": 0, "polyFat": 0, "transFat": 0, "omega3": 0, "choline": 0, "iodine": 0, "addedSugar": 0, "description": "product name"}

All macro values in grams. Calories in kcal. Vitamins: A in mcg, C in mg, D in mcg, B12 in mcg. Iron in mg, Calcium in mg, Sodium in mg.
Indian labels usually list "Saturated Fat" directly (use it for satFat) and often "Added Sugar" separately from total sugar (use it for addedSugar) — read those exact fields when present rather than estimating.
If a value is not on the label, use 0. Read the label carefully.`;

/**
 * Generic one-shot text prompt — returns the raw text response, or null if
 * Gemini isn't configured or the call fails. Used by callers that need their
 * own JSON schema (e.g. voiceWorkout.ts parsing a spoken set description)
 * without duplicating the endpoint/key/thinking-disable plumbing here.
 */
export async function callGeminiText(prompt: string, signal?: AbortSignal): Promise<string | null> {
  if (!isGeminiConfigured) return null;
  try {
    const body = {
      contents: [{ parts: [{ text: prompt }] }],
      generationConfig: { temperature: 0.1, maxOutputTokens: 512, ...FAST_EXTRACTION_CONFIG },
    };
    const response = await fetch(`${GEMINI_ENDPOINT}?key=${API_KEY}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal,
    });
    if (!response.ok) return null;
    const data = await response.json();
    return extractText(data) || null;
  } catch {
    // Includes the abort case (caller cancelled) — same "nothing usable" result either way.
    return null;
  }
}

export async function estimateMacros(foodDescription: string): Promise<MacroResult> {
  console.log('[Gemini] Estimating macros for:', foodDescription);
  if (!isGeminiConfigured) return mockEstimate(foodDescription);
  try {
    const body = {
      contents: [{
        parts: [{ text: TEXT_PROMPT + foodDescription }],
      }],
      generationConfig: {
        temperature: 0.1,
        maxOutputTokens: 512,
        ...FAST_EXTRACTION_CONFIG,
      },
    };
    console.log('[Gemini] Request URL:', `${GEMINI_ENDPOINT}?key=${API_KEY.substring(0, 10)}...`);

    const response = await fetch(`${GEMINI_ENDPOINT}?key=${API_KEY}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });

    console.log('[Gemini] Response status:', response.status);

    if (!response.ok) {
      const errText = await response.text();
      console.warn('[Gemini] API error:', errText);
      return mockEstimate(foodDescription);
    }

    const data = await response.json();
    console.log('[Gemini] Response data:', JSON.stringify(data).substring(0, 200));
    const text = extractText(data);
    console.log('[Gemini] Raw text:', text);
    return parseResult(text, foodDescription);
  } catch (e) {
    console.warn('[Gemini] Call failed:', e);
    return mockEstimate(foodDescription);
  }
}

export async function estimateFromPhoto(base64Image: string): Promise<MacroResult> {
  console.log('[Gemini] Scanning photo, base64 length:', base64Image.length);
  if (!isGeminiConfigured) return { calories: 0, protein: 0, carbs: 0, fat: 0, description: 'AI not configured — add EXPO_PUBLIC_GEMINI_API_KEY' };
  try {
    const body = {
      contents: [{
        parts: [
          { text: PHOTO_PROMPT },
          {
            inlineData: {
              mimeType: 'image/jpeg',
              data: base64Image,
            },
          },
        ],
      }],
      generationConfig: {
        temperature: 0.1,
        maxOutputTokens: 512,
        ...FAST_EXTRACTION_CONFIG,
      },
    };

    const response = await fetch(`${GEMINI_ENDPOINT}?key=${API_KEY}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });

    console.log('[Gemini Photo] Response status:', response.status);

    if (!response.ok) {
      const errText = await response.text();
      console.warn('[Gemini Photo] API error:', errText);
      return { calories: 0, protein: 0, carbs: 0, fat: 0, description: 'Failed to read label' };
    }

    const data = await response.json();
    const text = extractText(data);
    console.log('[Gemini Photo] Raw text:', text);
    return parseResult(text, 'Nutrition Label');
  } catch (e) {
    console.warn('[Gemini Photo] Call failed:', e);
    return { calories: 0, protein: 0, carbs: 0, fat: 0, description: 'Failed to read label' };
  }
}

function parseResult(text: string, fallbackDesc: string): MacroResult {
  // Try to extract JSON from the response
  const cleaned = text.replace(/```json\s*/g, '').replace(/```\s*/g, '').trim();
  const jsonMatch = cleaned.match(/\{[\s\S]*\}/);
  if (!jsonMatch) {
    console.warn('[Gemini] No JSON found in:', text);
    return mockEstimate(fallbackDesc);
  }

  try {
    const parsed = JSON.parse(jsonMatch[0]);
    const result: MacroResult = {
      calories: Math.round(parsed.calories || 0),
      protein: Math.round(parsed.protein || 0),
      carbs: Math.round(parsed.carbs || 0),
      fat: Math.round(parsed.fat || 0),
      fiber: Math.round(parsed.fiber || 0),
      vitaminA: Math.round(parsed.vitaminA || 0),
      vitaminC: Math.round(parsed.vitaminC || 0),
      vitaminD: parsed.vitaminD || 0,
      vitaminB12: parsed.vitaminB12 || 0,
      iron: parsed.iron || 0,
      calcium: Math.round(parsed.calcium || 0),
      sodium: Math.round(parsed.sodium || 0),
      description: parsed.description || fallbackDesc,
    };
    console.log('[Gemini] Parsed result:', result);
    return result;
  } catch (e) {
    console.warn('[Gemini] JSON parse error:', e);
    return mockEstimate(fallbackDesc);
  }
}

function mockEstimate(description: string): MacroResult {
  const lower = description.toLowerCase();
  if (lower.includes('egg')) {
    const count = parseInt(description) || 2;
    return { calories: count * 78, protein: count * 6, carbs: count * 1, fat: count * 5, fiber: 0, vitaminB12: count * 0.6, iron: count * 0.9, calcium: count * 25, sodium: count * 62, description: `${count} eggs` };
  }
  if (lower.includes('rice')) {
    return { calories: 240, protein: 5, carbs: 53, fat: 1, fiber: 1, description: 'Rice (1 cup)' };
  }
  if (lower.includes('chicken')) {
    return { calories: 280, protein: 42, carbs: 0, fat: 12, fiber: 0, iron: 1.3, description: 'Chicken breast (200g)' };
  }
  if (lower.includes('milk') || lower.includes('dudh')) {
    return { calories: 122, protein: 8, carbs: 12, fat: 5, calcium: 300, vitaminB12: 1.2, vitaminD: 2.5, description: 'Milk (250ml)' };
  }
  if (lower.includes('banana') || lower.includes('kela')) {
    const count = parseFloat(description) || 1;
    return { calories: Math.round(count * 89), protein: Math.round(count * 1), carbs: Math.round(count * 23), fat: 0, fiber: Math.round(count * 2.6), vitaminC: Math.round(count * 9), description: `${count} banana(s)` };
  }
  if (lower.includes('oat')) {
    return { calories: 350, protein: 12, carbs: 60, fat: 7, fiber: 8, iron: 3.4, description: '90g oats with milk' };
  }
  if (lower.includes('roti') || lower.includes('chapati') || lower.includes('roll')) {
    const count = parseInt(description) || 2;
    return { calories: count * 150, protein: count * 4, carbs: count * 25, fat: count * 5, fiber: count * 2, iron: count * 1.5, description: `${count} rotis` };
  }
  if (lower.includes('paneer')) {
    return { calories: 265, protein: 18, carbs: 4, fat: 20, calcium: 350, description: 'Paneer (100g)' };
  }
  return { calories: 300, protein: 15, carbs: 35, fat: 12, description: description.slice(0, 40) };
}

// ——— Autofill Micronutrients for Frequent Foods ———
const MICRO_PROMPT = `You are a nutrition expert. Given a food item and its known macros, estimate the micronutrients for the SPECIFIC DEFAULT QUANTITY provided.
CRITICAL: Do NOT estimate per 100g or 100ml. If the user specifies "Milk (250ml)", your JSON values MUST represent the nutrients in exactly 250ml.

Return ONLY a valid JSON object with NO markdown, NO backticks:
{
  "fiber": 0, "vitaminC": 0, "iron": 0, "calcium": 0, "sodium": 0,
  "vitaminB1": 0, "vitaminB2": 0, "vitaminB3": 0, "vitaminB5": 0, "vitaminB6": 0,
  "biotin": 0, "folicAcid": 0, "vitaminD2": 0, "vitaminE": 0, "vitaminK1": 0,
  "zinc": 0, "magnesium": 0, "phosphorus": 0, "copper": 0, "potassium": 0,
  "chromium": 0, "selenium": 0, "manganese": 0, "molybdenum": 0
}

Units: fiber(g), vitC(mg), iron(mg), calcium(mg), sodium(mg), B1(mg), B2(mg), B3(mg), B5(mg), B6(mg), biotin(mcg), folicAcid(mcg), D2(mcg), E(mg), K1(mcg), zinc(mg), magnesium(mg), phosphorus(mg), copper(mg), potassium(mg), chromium(mcg), selenium(mcg), manganese(mg), molybdenum(mcg).

Food: `;

export interface MicroResult {
  fiber: number;
  vitaminC: number;
  iron: number;
  calcium: number;
  sodium: number;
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
}

export async function autofillMicronutrients(
  foodName: string,
  macros: { calories: number; protein: number; carbs: number; fat: number; qty: number; unit: string }
): Promise<MicroResult> {
  const desc = `${foodName} (${macros.qty}${macros.unit}) — ${macros.calories}kcal, ${macros.protein}g protein, ${macros.carbs}g carbs, ${macros.fat}g fat`;
  console.log('[Gemini Micro] Autofilling for:', desc);
  if (!isGeminiConfigured) return fallbackMicros(foodName);

  try {
    const body = {
      contents: [{ parts: [{ text: MICRO_PROMPT + desc }] }],
      generationConfig: { temperature: 0.1, maxOutputTokens: 512, ...FAST_EXTRACTION_CONFIG },
    };

    const response = await fetch(`${GEMINI_ENDPOINT}?key=${API_KEY}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });

    if (!response.ok) {
      console.warn('[Gemini Micro] API error:', response.status);
      return fallbackMicros(foodName);
    }

    const data = await response.json();
    const text = extractText(data);
    const cleaned = text.replace(/```json\s*/g, '').replace(/```\s*/g, '').trim();
    const jsonMatch = cleaned.match(/\{[\s\S]*\}/);

    if (!jsonMatch) {
      console.warn('[Gemini Micro] No JSON found');
      return fallbackMicros(foodName);
    }

    const p = JSON.parse(jsonMatch[0]);
    return {
      fiber: Math.round((p.fiber || 0) * 10) / 10,
      vitaminC: Math.round(p.vitaminC || 0),
      iron: Math.round((p.iron || 0) * 10) / 10,
      calcium: Math.round(p.calcium || 0),
      sodium: Math.round(p.sodium || 0),
      vitaminB1: p.vitaminB1,
      vitaminB2: p.vitaminB2,
      vitaminB3: p.vitaminB3,
      vitaminB5: p.vitaminB5,
      vitaminB6: p.vitaminB6,
      biotin: p.biotin,
      folicAcid: p.folicAcid,
      vitaminD2: p.vitaminD2,
      vitaminE: p.vitaminE,
      vitaminK1: p.vitaminK1,
      zinc: p.zinc,
      magnesium: p.magnesium,
      phosphorus: p.phosphorus,
      copper: p.copper,
      potassium: p.potassium,
      chromium: p.chromium,
      selenium: p.selenium,
      manganese: p.manganese,
      molybdenum: p.molybdenum,
    };
  } catch (e) {
    console.warn('[Gemini Micro] Failed:', e);
    return fallbackMicros(foodName);
  }
}

function fallbackMicros(name: string): MicroResult {
  const lower = name.toLowerCase();
  if (lower.includes('milk')) return { fiber: 0, vitaminC: 0, iron: 0, calcium: 300, sodium: 100 };
  if (lower.includes('banana')) return { fiber: 2.6, vitaminC: 9, iron: 0.3, calcium: 5, sodium: 1 };
  if (lower.includes('oat')) return { fiber: 8, vitaminC: 0, iron: 3.4, calcium: 40, sodium: 5 };
  if (lower.includes('chicken')) return { fiber: 0, vitaminC: 0, iron: 1.3, calcium: 15, sodium: 74 };
  if (lower.includes('egg')) return { fiber: 0, vitaminC: 0, iron: 1.8, calcium: 50, sodium: 124 };
  if (lower.includes('rice')) return { fiber: 0.6, vitaminC: 0, iron: 0.2, calcium: 10, sodium: 1 };
  if (lower.includes('paneer')) return { fiber: 0, vitaminC: 0, iron: 0.2, calcium: 350, sodium: 15 };
  return { fiber: 1, vitaminC: 2, iron: 0.5, calcium: 20, sodium: 50 };
}
