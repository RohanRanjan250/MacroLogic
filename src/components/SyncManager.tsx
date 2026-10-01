// Mounted once at the root. Orchestrates offline-first sync: local
// AsyncStorage (via useStore) is always the fast, always-available read/write
// path — this component only ever does best-effort background push/pull on
// top of it. Every network call is caught so a dropped connection never
// surfaces as an error to the user; it just retries on the next change or
// the next time the app comes to the foreground.
import { useEffect, useRef } from 'react';
import { AppState } from 'react-native';
import { useAuth } from '../auth';
import { useStore } from '../store';
import { hasRemoteData, pullRemote, pushLocal } from '../lib/sync';

export default function SyncManager() {
  const { session } = useAuth();
  const { profile, dailyLogs, workoutLogs, frequentFoods, epochSnapshots, loaded, hydrateFromRemote } = useStore();

  const didInitialSync = useRef(false);
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Reset the "did initial sync" flag whenever the signed-in user changes (sign out, or a different account).
  useEffect(() => {
    didInitialSync.current = false;
  }, [session?.user?.id]);

  // On sign-in: pull remote if this account has synced before (returning user /
  // new device), otherwise push whatever's local now as the first seed.
  useEffect(() => {
    if (!session || !loaded || didInitialSync.current) return;
    didInitialSync.current = true;
    (async () => {
      try {
        const remoteExists = await hasRemoteData(session.user.id);
        if (remoteExists) {
          const remote = await pullRemote(session.user.id);
          await hydrateFromRemote(remote);
        } else {
          await pushLocal(session.user.id, { profile, dailyLogs, workoutLogs, frequentFoods, epochSnapshots });
        }
      } catch (e) {
        console.warn('Initial sync failed — will retry opportunistically as data changes:', e);
      }
    })();
    // Deliberately only depends on session/loaded — this should run once per sign-in, not on every local edit.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [session, loaded]);

  // Debounced push whenever local data changes, once the initial sync has settled.
  useEffect(() => {
    if (!session || !didInitialSync.current) return;
    if (debounceRef.current) clearTimeout(debounceRef.current);
    debounceRef.current = setTimeout(() => {
      pushLocal(session.user.id, { profile, dailyLogs, workoutLogs, frequentFoods, epochSnapshots }).catch(e => {
        console.warn('Background sync push failed (likely offline) — will retry on next change:', e);
      });
    }, 2500);
    return () => { if (debounceRef.current) clearTimeout(debounceRef.current); };
  }, [session, profile, dailyLogs, workoutLogs, frequentFoods, epochSnapshots]);

  // Also retry whenever the app comes back to the foreground (likely after reconnecting).
  useEffect(() => {
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active' && session && didInitialSync.current) {
        pushLocal(session.user.id, { profile, dailyLogs, workoutLogs, frequentFoods, epochSnapshots }).catch(() => {});
      }
    });
    return () => sub.remove();
  }, [session, profile, dailyLogs, workoutLogs, frequentFoods, epochSnapshots]);

  return null;
}
