import Constants from 'expo-constants';

/**
 * True when running inside literal Expo Go (not a custom dev-client or
 * standalone build). Native modules added via a config plugin — Health
 * Connect, HealthKit, Speech Recognition, expo-notifications' push bits —
 * don't exist there, and merely *attempting* to reach them logs a scary
 * native-module error to the console even when the call is wrapped in
 * try/catch (the native module registry logs it before the JS exception is
 * even thrown). So callers should check this FIRST and skip the attempt
 * entirely, rather than attempt-and-catch.
 */
export function isExpoGo(): boolean {
  return Constants.appOwnership === 'expo';
}
