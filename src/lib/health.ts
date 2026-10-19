// Bridge to the phone's own health store — Health Connect on Android, Apple
// Health on iOS. We never talk to InBody (or any other scale maker) directly;
// their own app already writes weight/body-fat there, so this just reads
// whatever's most recent. Every call is wrapped in try/catch and the native
// modules are lazily required: this file must stay safe to import even when
// running in Expo Go, where these native modules aren't linked at all and a
// top-level require would crash the whole app on startup. Real use requires
// a custom dev build (`eas build --profile development`) — see app/health-sync.tsx.
import { Platform } from 'react-native';
import { isExpoGo } from './expoGoGuard';
import { localDateStr } from './date';

export interface HealthReading {
  weight?: number;  // kg
  bodyFat?: number; // percent, 0-100
  date?: string;    // ISO date (YYYY-MM-DD) the newest of the two readings was taken
}

export function healthPlatformLabel(): string {
  if (Platform.OS === 'android') return 'Health Connect';
  if (Platform.OS === 'ios') return 'Apple Health';
  return 'Health';
}

export function isHealthSupported(): boolean {
  return Platform.OS === 'android' || Platform.OS === 'ios';
}

export async function isHealthAvailable(): Promise<boolean> {
  if (isExpoGo()) return false; // don't even attempt it — see expoGoGuard.ts
  try {
    if (Platform.OS === 'android') {
      const hc = require('react-native-health-connect');
      const status = await hc.getSdkStatus();
      return status === hc.SdkAvailabilityStatus.SDK_AVAILABLE;
    }
    if (Platform.OS === 'ios') {
      const hk = require('@kingstinct/react-native-healthkit');
      return await hk.isHealthDataAvailableAsync();
    }
  } catch {
    // Native module isn't linked — e.g. still running in Expo Go.
  }
  return false;
}

export async function requestHealthPermissions(): Promise<boolean> {
  if (isExpoGo()) return false;
  try {
    if (Platform.OS === 'android') {
      const hc = require('react-native-health-connect');
      await hc.initialize();
      const granted = await hc.requestPermission([
        { accessType: 'read', recordType: 'Weight' },
        { accessType: 'read', recordType: 'BodyFat' },
      ]);
      return granted.length > 0;
    }
    if (Platform.OS === 'ios') {
      const hk = require('@kingstinct/react-native-healthkit');
      return await hk.requestAuthorization({
        toRead: ['HKQuantityTypeIdentifierBodyMass', 'HKQuantityTypeIdentifierBodyFatPercentage'],
      });
    }
  } catch {
    // Permission dialog failing/being unavailable just means the caller stays on manual entry.
  }
  return false;
}

/**
 * Pulls the most recent weight + body-fat readings from the platform health
 * store. Either field (or both) can come back undefined — the caller decides
 * what to do with whichever subset actually showed up (auto-fill vs. still
 * asking the user for the missing one).
 */
export async function readLatestBodyComposition(): Promise<HealthReading> {
  if (isExpoGo()) return {};
  try {
    if (Platform.OS === 'android') {
      const hc = require('react-native-health-connect');
      await hc.initialize();

      // No lower bound — body-comp readings (unlike daily weigh-ins) can be
      // months apart, so we want the single most recent record ever, not
      // just whatever falls inside an arbitrary recent window.
      const timeRangeFilter = { operator: 'before' as const, endTime: new Date().toISOString() };

      const [weightRes, bodyFatRes] = await Promise.all([
        hc.readRecords('Weight', { timeRangeFilter, ascendingOrder: false, pageSize: 1 }).catch(() => null),
        hc.readRecords('BodyFat', { timeRangeFilter, ascendingOrder: false, pageSize: 1 }).catch(() => null),
      ]);

      const weightRecord = weightRes?.records?.[0];
      const bodyFatRecord = bodyFatRes?.records?.[0];
      const latestTime = [weightRecord?.time, bodyFatRecord?.time].filter(Boolean).sort().pop();

      return {
        weight: weightRecord ? Math.round(weightRecord.weight.inKilograms * 10) / 10 : undefined,
        bodyFat: bodyFatRecord ? Math.round(bodyFatRecord.percentage * 10) / 10 : undefined,
        date: latestTime ? latestTime.split('T')[0] : undefined,
      };
    }
    if (Platform.OS === 'ios') {
      const hk = require('@kingstinct/react-native-healthkit');
      const [weightSample, bodyFatSample] = await Promise.all([
        hk.getMostRecentQuantitySample('HKQuantityTypeIdentifierBodyMass').catch(() => undefined),
        hk.getMostRecentQuantitySample('HKQuantityTypeIdentifierBodyFatPercentage').catch(() => undefined),
      ]);
      const latestDate = [weightSample?.startDate, bodyFatSample?.startDate].filter(Boolean).sort((a: Date, b: Date) => b.getTime() - a.getTime())[0];

      return {
        weight: weightSample ? Math.round(weightSample.quantity * 10) / 10 : undefined,
        // HealthKit's "%" unit for BodyFatPercentage is a 0-1 fraction, not 0-100.
        bodyFat: bodyFatSample ? Math.round(bodyFatSample.quantity * 100 * 10) / 10 : undefined,
        date: latestDate ? localDateStr(latestDate) : undefined,
      };
    }
  } catch {
    // Not available / not permitted — caller falls back to manual entry for everything.
  }
  return {};
}
