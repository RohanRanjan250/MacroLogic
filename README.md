# AuraFit

AuraFit is an adaptive fitness and nutrition tracker built with React Native (Expo) and Google's Gemini AI. Instead of relying on static formulas, it treats the body as a system that's continuously measured and corrected: it learns your real metabolic expenditure from logged food and weight data, keeps your targets safe as your goal progresses, and reduces manual logging wherever it can (AI food estimation, photo/label scanning, voice-logged workouts, and automatic sync from Health Connect / Apple Health).

## Key Features

- **Goal-driven Brain Engine** — learns your true expenditure from food-in vs. weight-trend-out (not just a one-time formula), continuously recomputes calorie/macro targets with confidence-weighted blending, and includes safety rails that warn (then auto-correct) if a bulk/cut trajectory becomes unsafe.
- **AI-powered nutrition logging** — describe a meal in plain language or scan a nutrition label/photo, and Gemini estimates full macro + micronutrient breakdown (including fat quality: saturated/mono/poly/trans, omega-3, choline, iodine, added sugar).
- **Voice-logged workouts** — say a set out loud (e.g. "bench press 3 sets of 20, 25, 30 kg, 8 reps, with 8, 8.5, 9 rpe") and it's parsed into a matched exercise with per-set weight/reps/RPE, ready to review and save.
- **Gym tracker** — Push/Pull/Legs sessions with RPE, previous-session pre-fill, unilateral (left/right) exercise tracking, and workout streaks.
- **Health Connect / Apple Health sync** — reads weight and body fat % from whatever wrote them there (e.g. an InBody scale's own app), auto-filling weigh-ins and body composition logs instead of manual entry.
- **Regional body composition tracking** — optional InBody-style segmental fat % breakdown (per limb/trunk) with exercise recommendations for the region trending up fastest.
- **Google sign-in + offline-first cloud sync** — local storage is always the fast read/write path; Supabase sync runs best-effort in the background so the app works fully offline and catches up when reconnected.
- **Reminder notifications** — local meal nudges, weigh-in day reminders, and body-comp audit reminders, re-evaluated against your actual logs rather than fired blindly.
- **Light/dark theme**, a themed in-app alert system (no native OS popups), and a monochrome design throughout.

## Tech Stack

- **Framework**: React Native / Expo (SDK 57), TypeScript, Expo Router
- **AI**: Google Gemini (`gemini-3.8-flash`) — meal estimation, label/photo scanning, voice-log parsing
- **Backend**: Supabase (Postgres + Auth), Google OAuth sign-in
- **Native integrations**: Health Connect (Android) / HealthKit (iOS), `expo-speech-recognition`, `expo-notifications` — all native-module features that only work in a real EAS build, not Expo Go
- **State**: React Context + AsyncStorage (local-first), background sync to Supabase
- **Charts**: React Native Chart Kit

## Setup & Installation

1. Clone the repo: `git clone https://github.com/RohanRanjan250/MacroLogic.git`
2. Install dependencies: `npm install`
3. Create a `.env` file with:
   ```
   EXPO_PUBLIC_SUPABASE_URL=...
   EXPO_PUBLIC_SUPABASE_ANON_KEY=...
   EXPO_PUBLIC_GEMINI_API_KEY=...
   ```
4. Start the dev server: `npx expo start` and scan the QR code with Expo Go.

**Note:** Expo Go covers most of the app, but Health Connect/Apple Health sync, voice-logged workouts, and push-style reminder notifications are native modules that only work in a real build — run `eas build --profile preview --platform android` (see `eas.json`) to test those.
