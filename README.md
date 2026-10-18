# MacroLogic (AuraFit)

MacroLogic is a high-precision metabolic engine and fitness tracker built with React Native (Expo) and Google's Gemini AI. It treats the human body as a dynamic system, self-correcting nutritional requirements based on real-world performance and weight data.

## 🚀 Key Features

- **Brain Engine (Adherence-Neutral Expenditure Tracking)**: Automatically adjusts your daily calorie expenditure by analyzing food intake vs. weight change over a 14-day rolling window.
- **AI-Powered Nutrition Logging**: Describe your meal in natural language (e.g., "3 eggs and 100g oats"), and Gemini estimates macros and micronutrients.
- **Precision Gym Logger**: Track PPL (Push/Pull/Legs) sessions with RPE, volume tracking, and previous session data pre-filling.
- **Comprehensive History**: Horizontal section tabs for detailed logs, and a date scroller for past workout history.
- **Micronutrient Tracking**: Monitor Fiber, Vitamin C, Iron, Calcium, and Sodium levels automatically.

## 🛠 Tech Stack

- **Framework**: React Native / Expo (SDK 54)
- **AI**: Gemini 2.0 Flash
- **State**: React Context + AsyncStorage
- **Charts**: React Native Chart Kit

## 📈 Version History

### V1 & V2: Precision Metabolic Engine
- Established the 5-tier activity multiplier system.
- Implemented dynamic protein anchoring (Goal-dependent: Bulk/Maintain/Cut).
- Developed the "Brain" logic for expenditure self-correction.

### V3: Gym Tracker & AI Logger
- Created the PPL workout framework.
- Integrated Gemini 2.0 for macro estimation from natural language.
- Added exercise library with 45+ movements.

### V4: Micronutrients & Refined Macros
- Added tracking for 5 key micronutrients.
- Implemented AI autofill for micronutrients based on food names.
- Added outlier detection for metabolic data (SD > 2.5).

### V5: UI Polish & History
- Refactored Log screen with horizontal section tabs.
- Added Gym History section with a horizontal date scroller.07
- Fixed micronutrient carry-over from frequent food tiles.

## 🧪 Setup & Installation

1. Clone the repo: `git clone https://github.com/RohanRanjan250/MacroLogic.git`
2. Install dependencies: `npm install`
3. Start the app: `npx expo start`

*Note: Requires a Gemini API key (hardcoded in `src/lib/gemini.ts` for this version).*
