# Future Ideas (post-v1)

Not scheduled, not started — just a running list of brain/logic and app feature ideas to pull from after v1 testing.

## Done

- ~~Adherence-aware trust~~ — `runTruthCheck` now checks that logged entries are actually clustered within ~14-21 days, not just that 5+ exist somewhere in history. A sparse logger gets an "Inconsistent Logging" insight instead of a confident correction off stale data.
- ~~Auto-transition to maintenance at goal weight~~ — `checkGoalCompletion` in `src/lib/brain.ts` auto-switches `goal` to `maintain` once weight is within 0.5kg of `targetWeight`, raises a one-time "Goal Weight Reached" insight prompting a new target in Goal Editor, and just stays in maintenance if ignored.

## Brain logic

1. **Per-exercise strength tracking (PRs + estimated 1RM)** — nothing currently tracks whether an individual lift (bench, squat, etc.) is progressing; `checkDeloadNeeded`/`checkPlateau` only look at whole-session volume and bodyweight trend. Add Epley-formula estimated 1RM per exercise, trend over time, and auto-detected PR callouts. Probably the highest-impact, most visible addition — motivating feedback every session.

2. **Diet-break detection** — after a long sustained deficit (8+ weeks), metabolic adaptation is real and the truth-check will keep drifting expenditure down. Detect "long cut, expenditure trending down for 3+ epochs" and suggest a scheduled maintenance week, then resume. Uses data already computed.

3. **Carb cycling** — `recomputeTargets` gives one flat carb number every day. Since workout days vs. rest days are already known, split carbs higher on training days / lower on rest days (same weekly total) — helps performance and fat partitioning.

## App features

4. **Progress photos + body measurements** (waist/chest/arm tape measurements) — InBody gives weight/fat%/segmental data, but a visual + tape-measure trend is what people actually find motivating day to day, and it's missing entirely.

5. **Friendly leaderboard** — since testers are all friends, an opt-in comparison (gym streak, weekly volume, who hit a PR this week) could make group testing more fun and sticky, not just a logic exercise.
