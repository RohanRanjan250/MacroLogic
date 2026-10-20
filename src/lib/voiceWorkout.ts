// Voice-filled workout sets — say "bench press 3 sets of 20, 25, 30 each 8
// reps with 8, 8.5, 9 rpe" and it gets parsed into a matched exercise + sets
// you just review and save. Speech capture itself (expo-speech-recognition) is a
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
{"exerciseName": "...", "sets": [{"weight": 0, "reps": 0, "rpe": 0}]}

Rules:
- weight is in kilograms. If the user says pounds/lbs, convert to kg (divide by 2.2046).
- If a set's reps aren't explicitly said, reuse the most recently stated rep count in the sentence, or default to 8 if none was ever stated.
- If the user gives a list of weights for one exercise (e.g. "20, 25, 30kg"), treat it as one set per weight, in that order.
- rpe (Rate of Perceived Exertion, 1-10 scale — half-points like 8.5 are valid) per set:
  - If the user gives a list of RPE numbers matching the number of sets (e.g. "with 8, 8.5, 9 rpe"), assign them to the sets in that same order.
  - If the user gives one RPE number for the whole exercise, apply it to every set.
  - If the user only uses descriptive words instead of numbers — "easy/light" ≈ 5, "moderate/normal" ≈ 7, "hard/heavy" ≈ 8, "very hard/max effort/failure" ≈ 9.5 — apply that estimate to every set.
  - If intensity/RPE isn't mentioned at all, use 7 for every set.

Spoken text: `;

/**
 * Picks the best exercise match for what was heard. A plain "X.includes(Y)"
 * substring check was matching "Incline Bench Press" to the shorter "Bench
 * Press" entry (since "bench press" is a substring of "incline bench
 * press", and that entry happens to come first in the catalog) — so among
 * every name that matches either direction, this prefers the LONGEST one,
 * which is always the more specific exercise.
 */
function matchExercise(spokenLower: string): Exercise | null {
  if (!spokenLower) return null;

  const exact = EXERCISES.find(e => e.name.toLowerCase() === spokenLower);
  if (exact) return exact;

  const candidates = EXERCISES.filter(e => {
    const nameLower = e.name.toLowerCase();
    return spokenLower.includes(nameLower) || nameLower.includes(spokenLower);
  });
  if (candidates.length === 0) return null;

  candidates.sort((a, b) => b.name.length - a.name.length);
  return candidates[0];
}

/**
 * Turns a transcript into a matched exercise + structured sets. Returns null
 * if Gemini isn't configured/reachable, the request was cancelled (signal),
 * or nothing usable came back — the caller falls back to manual entry either way.
 */
export async function parseWorkoutVoice(transcript: string, signal?: AbortSignal): Promise<ParsedWorkoutVoice | null> {
  const text = await callGeminiText(PARSE_PROMPT + transcript, signal);
  if (!text) {
    if (!signal?.aborted) console.warn('[VoiceWorkout] Gemini returned nothing for transcript:', transcript);
    return null;
  }
  try {
    // Gemini sometimes wraps the JSON in markdown fences or adds stray text
    // around it despite being told not to — pull out just the {...} object.
    const cleaned = text.replace(/```json|```/g, '').trim();
    const jsonMatch = cleaned.match(/\{[\s\S]*\}/);
    const parsed = JSON.parse(jsonMatch ? jsonMatch[0] : cleaned);
    const spokenName = String(parsed.exerciseName || '').trim();
    const exercise = matchExercise(spokenName.toLowerCase());

    const sets = Array.isArray(parsed.sets)
      ? parsed.sets.map((s: any) => ({ weight: Number(s.weight) || 0, reps: Number(s.reps) || 8, rpe: Number(s.rpe) || 7 }))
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
