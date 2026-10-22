// Local reminder notifications — meal nudges (like a food-delivery app's
// "haven't ordered yet?" ping), weigh-in day reminders, and body-comp audit
// reminders. Everything here is scheduled on-device; there's no backend
// pushing these, so "did they already log it" checks only happen whenever
// the app is foregrounded and re-evaluates (see where these are called from
// in app/(tabs)/index.tsx), not via a background task.
//
// expo-notifications reaches for a native push-subscription module
// (ExpoTopicSubscriptionModule) the moment it's imported, which doesn't
// exist in Expo Go and crashes the WHOLE app on startup if imported
// statically — this file must only ever `require()` it lazily, inside a
// try/catch, exactly like src/lib/health.ts does for Health Connect.
import { Platform } from 'react-native';
import { DailyLog } from '../store';
import { isExpoGo } from './expoGoGuard';

let handlerConfigured = false;

function loadNotifications(): typeof import('expo-notifications') | null {
  if (isExpoGo()) return null; // don't even attempt it — see expoGoGuard.ts
  try {
    const mod = require('expo-notifications');
    if (!handlerConfigured) {
      mod.setNotificationHandler({
        handleNotification: async () => ({
          shouldShowBanner: true,
          shouldShowList: true,
          shouldPlaySound: true,
          shouldSetBadge: false,
        }),
      });
      handlerConfigured = true;
    }
    return mod;
  } catch {
    return null;
  }
}

const CHANNEL_ID = 'aurafit-reminders';
const BODYCOMP_ID = 'bodycomp-reminder';

export async function requestNotificationPermissions(): Promise<boolean> {
  const Notifications = loadNotifications();
  if (!Notifications) return false;
  try {
    const existing = await Notifications.getPermissionsAsync();
    let granted = existing.granted;
    if (!granted) {
      const req = await Notifications.requestPermissionsAsync();
      granted = req.granted;
    }
    if (granted && Platform.OS === 'android') {
      await Notifications.setNotificationChannelAsync(CHANNEL_ID, {
        name: 'Reminders',
        importance: Notifications.AndroidImportance.DEFAULT,
      });
    }
    return granted;
  } catch {
    // A custom dev build is the only way to fully verify this — fail quiet.
    return false;
  }
}

export async function cancelAllReminders() {
  const Notifications = loadNotifications();
  if (!Notifications) return;
  try { await Notifications.cancelAllScheduledNotificationsAsync(); } catch {}
}

type MealId = 'breakfast' | 'lunch' | 'dinner';

function mealBucket(time: string): MealId {
  const hour = parseInt(time.split(':')[0], 10) || 0;
  if (hour < 11) return 'breakfast';
  if (hour < 17) return 'lunch';
  return 'dinner';
}

const MEAL_WINDOWS: { id: MealId; hour: number; minute: number; body: string }[] = [
  { id: 'breakfast', hour: 10, minute: 0, body: "Logged breakfast yet? A quick log keeps the brain accurate." },
  { id: 'lunch', hour: 14, minute: 30, body: "Don't forget to log lunch." },
  { id: 'dinner', hour: 21, minute: 0, body: "Log dinner before you wrap up the day." },
];
// End-of-day catch-all — only fires if something from above is still
// missing by this time, naming everything still outstanding in one go.
const END_OF_DAY = { id: 'end-of-day', hour: 22, minute: 30 };

function joinNames(ids: MealId[]): string {
  if (ids.length === 1) return ids[0];
  if (ids.length === 2) return `${ids[0]} and ${ids[1]}`;
  return `${ids.slice(0, -1).join(', ')}, and ${ids[ids.length - 1]}`;
}

/**
 * Re-evaluates today's meal reminders — call this whenever the dashboard
 * mounts or today's log changes. Always cancels + reschedules rather than
 * assuming an earlier schedule is still right.
 *
 * A window whose time already passed unlogged isn't fired on its own (it's
 * in the past) — instead it's folded into the next window that's still
 * upcoming, e.g. a missed lunch shows up inside the dinner reminder as
 * "Log today's lunch and dinner — both still missing." A final end-of-day
 * check lists anything still outstanding after dinner's own window too.
 */
export async function refreshMealReminders(todayLog: DailyLog | undefined) {
  const Notifications = loadNotifications();
  if (!Notifications) return;
  try {
    const loggedBuckets = new Set((todayLog?.foodEntries || []).map(e => mealBucket(e.time)));
    const now = new Date();

    for (const w of MEAL_WINDOWS) {
      await Notifications.cancelScheduledNotificationAsync(`meal-reminder-${w.id}`).catch(() => {});
    }
    await Notifications.cancelScheduledNotificationAsync(`meal-reminder-${END_OF_DAY.id}`).catch(() => {});

    const carriedForward: MealId[] = [];
    for (const w of MEAL_WINDOWS) {
      if (loggedBuckets.has(w.id)) continue;

      const fireAt = new Date();
      fireAt.setHours(w.hour, w.minute, 0, 0);
      if (fireAt.getTime() <= now.getTime()) {
        // Already passed and still unlogged — carry it into whichever
        // upcoming window fires next, instead of silently dropping it.
        carriedForward.push(w.id);
        continue;
      }

      const names = [...carriedForward, w.id];
      const body = names.length > 1
        ? `Log today's ${joinNames(names)} — still missing.`
        : w.body;

      await Notifications.scheduleNotificationAsync({
        identifier: `meal-reminder-${w.id}`,
        content: { title: 'AuraFit', body },
        trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: fireAt, channelId: CHANNEL_ID },
      });
      carriedForward.length = 0; // folded into this reminder, don't repeat it again below
    }

    const stillMissing = MEAL_WINDOWS.map(w => w.id).filter(id => !loggedBuckets.has(id));
    const eodFireAt = new Date();
    eodFireAt.setHours(END_OF_DAY.hour, END_OF_DAY.minute, 0, 0);
    if (stillMissing.length > 0 && eodFireAt.getTime() > now.getTime()) {
      await Notifications.scheduleNotificationAsync({
        identifier: `meal-reminder-${END_OF_DAY.id}`,
        content: { title: 'AuraFit', body: `Still missing today: ${joinNames(stillMissing)}. Log before the day resets.` },
        trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: eodFireAt, channelId: CHANNEL_ID },
      });
    }
  } catch {}
}

// Mon/Wed/Fri — the first day of each flexible weigh-in window already used
// in app/(tabs)/log.tsx. Notifications weekday is 1=Sunday..7=Saturday.
const WEIGHIN_WEEKDAYS = [2, 4, 6];

/** Fixed weekly reminders — safe to call repeatedly, always cancels + reschedules. */
export async function scheduleWeighInReminders() {
  const Notifications = loadNotifications();
  if (!Notifications) return;
  try {
    for (const weekday of WEIGHIN_WEEKDAYS) {
      const identifier = `weighin-${weekday}`;
      await Notifications.cancelScheduledNotificationAsync(identifier).catch(() => {});
      await Notifications.scheduleNotificationAsync({
        identifier,
        content: { title: 'AuraFit', body: 'Weigh-in day — log your weight (and body fat % if you have a reading).' },
        trigger: { type: Notifications.SchedulableTriggerInputTypes.WEEKLY, weekday, hour: 8, minute: 0, channelId: CHANNEL_ID },
      });
    }
  } catch {}
}

/**
 * Body Composition Audit nudge — mirrors the needsPassiveComp/needsMandatoryComp
 * flags already computed on the dashboard. Call whenever those change.
 */
export async function refreshBodyCompReminder(needsComp: boolean, mandatory: boolean) {
  const Notifications = loadNotifications();
  if (!Notifications) return;
  try {
    await Notifications.cancelScheduledNotificationAsync(BODYCOMP_ID).catch(() => {});
    if (!needsComp) return;
    const fireAt = new Date(Date.now() + 60 * 60 * 1000); // a gentle nudge an hour from now
    await Notifications.scheduleNotificationAsync({
      identifier: BODYCOMP_ID,
      content: {
        title: 'AuraFit',
        body: mandatory
          ? 'Mandatory body composition log needed to unlock insights.'
          : "It's been 7 days — log your body fat % and muscle mass.",
      },
      trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: fireAt, channelId: CHANNEL_ID },
    });
  } catch {}
}
