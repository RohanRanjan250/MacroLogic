// Offline-first cloud sync against the schema in supabase/schema.sql.
// Local AsyncStorage stays the source of truth the app always reads/writes
// instantly; these functions are best-effort — every call is wrapped in
// try/catch by the caller (SyncManager) so a flaky connection never blocks
// or corrupts local data.
import { supabase } from './supabase';
import { Profile, DailyLog, WorkoutLog, FrequentFood, EpochSnapshot } from '../store';

export interface RemoteSnapshot {
  profile: Profile | null;
  dailyLogs: DailyLog[];
  workoutLogs: WorkoutLog[];
  frequentFoods: FrequentFood[];
  epochSnapshots: EpochSnapshot[];
}

export interface LocalSnapshot {
  profile: Profile | null;
  dailyLogs: DailyLog[];
  workoutLogs: WorkoutLog[];
  frequentFoods: FrequentFood[];
  epochSnapshots: EpochSnapshot[];
}

/** Has this user ever synced before (i.e. is there a remote profile row)? */
export async function hasRemoteData(userId: string): Promise<boolean> {
  const { data, error } = await supabase.from('profiles').select('user_id').eq('user_id', userId).maybeSingle();
  if (error) throw error;
  return !!data;
}

export async function pullRemote(userId: string): Promise<RemoteSnapshot> {
  const [profileRes, dailyRes, workoutRes, foodsRes, epochRes] = await Promise.all([
    supabase.from('profiles').select('data').eq('user_id', userId).maybeSingle(),
    supabase.from('daily_logs').select('data').eq('user_id', userId),
    supabase.from('workout_logs').select('data').eq('user_id', userId),
    supabase.from('frequent_foods').select('data').eq('user_id', userId),
    supabase.from('epoch_snapshots').select('data').eq('user_id', userId),
  ]);
  for (const r of [profileRes, dailyRes, workoutRes, foodsRes, epochRes]) {
    if (r.error) throw r.error;
  }
  return {
    profile: (profileRes.data?.data as Profile) || null,
    dailyLogs: (dailyRes.data || []).map(r => r.data as DailyLog),
    workoutLogs: (workoutRes.data || []).map(r => r.data as WorkoutLog),
    frequentFoods: (foodsRes.data || []).map(r => r.data as FrequentFood),
    epochSnapshots: (epochRes.data || []).map(r => r.data as EpochSnapshot),
  };
}

export async function pushLocal(userId: string, snapshot: LocalSnapshot): Promise<void> {
  const now = new Date().toISOString();
  // Supabase's query builders are PromiseLike (thenable), not literal Promise instances.
  const ops: PromiseLike<{ error: any }>[] = [];

  if (snapshot.profile) {
    ops.push(supabase.from('profiles').upsert({ user_id: userId, data: snapshot.profile, updated_at: now }));
  }
  if (snapshot.dailyLogs.length) {
    ops.push(supabase.from('daily_logs').upsert(
      snapshot.dailyLogs.map(l => ({ user_id: userId, date: l.date, data: l, updated_at: now })),
      { onConflict: 'user_id,date' }
    ));
  }
  if (snapshot.workoutLogs.length) {
    ops.push(supabase.from('workout_logs').upsert(
      snapshot.workoutLogs.map(w => ({ id: w.id, user_id: userId, date: w.date, data: w, updated_at: now }))
    ));
  }
  if (snapshot.frequentFoods.length) {
    ops.push(supabase.from('frequent_foods').upsert(
      snapshot.frequentFoods.map(f => ({ id: f.id, user_id: userId, data: f, updated_at: now }))
    ));
  }
  if (snapshot.epochSnapshots.length) {
    ops.push(supabase.from('epoch_snapshots').upsert(
      snapshot.epochSnapshots.map(e => ({ id: e.id, user_id: userId, start_date: e.startDate, data: e, updated_at: now }))
    ));
  }

  const results = await Promise.all(ops);
  const failed = results.find(r => r.error);
  if (failed?.error) throw failed.error;
}

/**
 * Deletes every row this user owns across all synced tables. Note: this does
 * NOT delete the underlying Supabase auth user (that requires a service-role
 * key, which must never live in client code) — it only erases the data rows.
 * Pair with supabase.auth.signOut() and a real account-deletion backend
 * function if/when one exists.
 */
export async function deleteRemoteData(userId: string): Promise<void> {
  const tables = ['daily_logs', 'workout_logs', 'frequent_foods', 'epoch_snapshots', 'insights', 'profiles'] as const;
  const results = await Promise.all(tables.map(t => supabase.from(t).delete().eq('user_id', userId)));
  const failed = results.find(r => r.error);
  if (failed?.error) throw failed.error;
}
