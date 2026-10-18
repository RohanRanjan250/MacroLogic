// Voice-filled workout sets — say "bench press 3 sets of 20, 30, 40 kg with
// very high intensity" and it gets parsed into a matched exercise + sets you
// just review and save. Speech capture itself (expo-speech-recognition) is a
// native module — like Health Connect, it only works in a real dev build,
// not Expo Go, so every call here is wrapped defensively. The actual
// recording UI lives in src/components/VoiceLogButton.tsx, which is only
// ever reached via a lazy require from gym.tsx (see isVoiceRecognitionSupported)
// so an absent native module can't crash the whole screen on import.
import { callGeminiText } from './gemini';
import { EXERCISES, Exercise } from './exercises';
import { isExpoGo } from './expoGoGuard';

export function isVoiceRecognitionSupported(): boolean {
  if (isExpoGo()) return false; // don't even attempt it — see expoGoGuard.ts
  try {
    const { ExpoSpeechRecognitionModule } = require('expo-speech-recognition');
    return ExpoSpeechRecognitionModule.isRecognitionAvailable();
  } catch {
    return false;
  }
}

export async function requestVoicePermissions(): Promise<boolean> {
  if (isExpoGo()) return false;
  try {
    const { ExpoSpeechRecognitionModule } = require('expo-speech-recognition');
    const res = await ExpoSpeechRecognitionModule.requestPermissionsAsync();
    return !!res.granted;
  } catch {
    return false;
  }
}

export interface ParsedWorkoutVoice {
  exercise: Exercise | null;
  spokenName: string;
  sets: { weight: number; reps: number; rpe: number }[];
}

const PARSE_PROMPT = `You are a gym-logging assistant. The user spoke a sentence describing one exercise's sets out loud.
Extract it into JSON ONLY, no markdown, no explanation:
{"exerciseName": "...", "sets": [{"weight": 0, "reps": 0}], "intensity": "low|moderate|high|very_high"}

Rules:
- weight is in kilograms. If the user says pounds/lbs, convert to kg (divide by 2.2046).
- If a set's reps aren't explicitly said, reuse the most recently stated rep count in the sentence, or default to 8 if none was ever stated.
- If the user gives a list of weights for one exercise (e.g. "20, 30, 40kg"), treat it as one set per weight, in that order.
- "intensity" comes from words like "easy/light" (low), "moderate/normal" (moderate), "hard/heavy" (high), "very hard/max effort/failure" (very_high). Default "moderate" if not mentioned.

Spoken text: `;

const INTENSITY_TO_RPE: Record<string, number> = { low: 5, moderate: 7, high: 8, very_high: 9.5 };

/**
 * Turns a transcript into a matched exercise + structured sets. Returns null
 * if Gemini isn't configured/reachable or nothing usable came back — the
 * caller falls back to manual entry either way.
 */
export async function parseWorkoutVoice(transcript: string): Promise<ParsedWorkoutVoice | null> {
  const text = await callGeminiText(PARSE_PROMPT + transcript);
  if (!text) {
    console.warn('[VoiceWorkout] Gemini returned nothing for transcript:', transcript);
    return null;
  }
  try {
    // Gemini sometimes wraps the JSON in markdown fences or adds stray text
    // around it despite being told not to — pull out just the {...} object.
    const cleaned = text.replace(/```json|```/g, '').trim();
    const jsonMatch = cleaned.match(/\{[\s\S]*\}/);
    const parsed = JSON.parse(jsonMatch ? jsonMatch[0] : cleaned);
    const spokenName = String(parsed.exerciseName || '').trim();
    const spokenLower = spokenName.toLowerCase();
    const exercise = EXERCISES.find(e =>
      e.name.toLowerCase() === spokenLower ||
      e.name.toLowerCase().includes(spokenLower) ||
      (spokenLower && spokenLower.includes(e.name.toLowerCase()))
    ) || null;

    const rpe = INTENSITY_TO_RPE[parsed.intensity] ?? 7;
    const sets = Array.isArray(parsed.sets)
      ? parsed.sets.map((s: any) => ({ weight: Number(s.weight) || 0, reps: Number(s.reps) || 8, rpe }))
      : [];

    if (sets.length === 0 || !spokenName) {
      console.warn('[VoiceWorkout] Parsed JSON had no usable sets/name:', parsed);
      return null;
    }
    return { exercise, spokenName, sets };
  } catch (e) {
    console.warn('[VoiceWorkout] Failed to parse Gemini response as JSON:', text, e);
    return null;
  }
}
