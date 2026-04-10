import React, { useState, useEffect, useRef, useMemo, useCallback } from 'react';
import {
  View, Text, StyleSheet, ScrollView, TouchableOpacity, TextInput,
  Alert, Modal, Dimensions, Vibration,
} from 'react-native';
import { Colors, Spacing, FontSize, BorderRadius } from '../../src/theme';
import { useStore, WorkoutLog, ExerciseLog, WorkoutSet } from '../../src/store';
import GlassCard from '../../src/components/GlassCard';
import SquircleButton from '../../src/components/SquircleButton';
import { getExercisesByCategory, getExercisesByMuscle, Exercise } from '../../src/lib/exercises';
import { getGymStreak } from '../../src/lib/expenditure';
import { BarChart } from 'react-native-chart-kit';

const SCREEN_W = Dimensions.get('window').width;

type PPLType = 'push' | 'pull' | 'legs';

export default function GymScreen() {
  const { workoutLogs, addWorkoutLog, dailyLogs } = useStore();
  const gymStreak = useMemo(() => getGymStreak(workoutLogs), [workoutLogs]);
  const [pplType, setPplType] = useState<PPLType>('push');
  const [activeExercises, setActiveExercises] = useState<ExerciseLog[]>([]);
  const [showTimer, setShowTimer] = useState(false);
  const [timerSeconds, setTimerSeconds] = useState(90);
  const timerRef = useRef<any>(null);

  // More exercises modal
  const [showMoreExercises, setShowMoreExercises] = useState(false);
  const [swapIdx, setSwapIdx] = useState<number | null>(null);

  // Past workouts
  const [showPast, setShowPast] = useState(false);
  const [selectedPastDate, setSelectedPastDate] = useState<string | null>(null);
  const [showVolInfo, setShowVolInfo] = useState(false);
  const [showCalendar, setShowCalendar] = useState(false);

  const exercises = useMemo(() => getExercisesByCategory(pplType), [pplType]);
  const exercisesByMuscle = useMemo(() => getExercisesByMuscle(pplType), [pplType]);

  // The "default" exercises shown as chips (first 6)
  const defaultExercises = useMemo(() => exercises.slice(0, 6), [exercises]);
  // "More" exercises not in default
  const moreExercises = useMemo(() => exercises.slice(6), [exercises]);

  // Past workout dates (for this PPL type)
  const pastDates = useMemo(() => {
    const dates = workoutLogs
      .filter(w => w.type === pplType)
      .map(w => w.date)
      .sort((a, b) => b.localeCompare(a));
    return [...new Set(dates)].slice(0, 30);
  }, [workoutLogs, pplType]);

  const selectedPastWorkout = useMemo(() => {
    if (!selectedPastDate) return null;
    return workoutLogs.find(w => w.date === selectedPastDate && w.type === pplType) || null;
  }, [selectedPastDate, workoutLogs, pplType]);

  // Previous session data for an exercise
  const getPreviousData = useCallback((exerciseId: string): WorkoutSet[] | null => {
    const sorted = [...workoutLogs].sort((a, b) => b.date.localeCompare(a.date));
    for (const w of sorted) {
      const ex = w.exercises.find(e => e.exerciseId === exerciseId);
      if (ex && ex.sets.length > 0) return ex.sets;
    }
    return null;
  }, [workoutLogs]);

  const startRestTimer = useCallback((seconds = 90) => {
    setTimerSeconds(seconds);
    setShowTimer(true);
    if (timerRef.current) clearInterval(timerRef.current);
    let remaining = seconds;
    timerRef.current = setInterval(() => {
      remaining--;
      setTimerSeconds(remaining);
      if (remaining <= 0) {
        clearInterval(timerRef.current);
        Vibration.vibrate([0, 400, 200, 400]);
        setShowTimer(false);
      }
    }, 1000);
  }, []);

  useEffect(() => {
    return () => { if (timerRef.current) clearInterval(timerRef.current); };
  }, []);

  const addExercise = (ex: Exercise) => {
    if (swapIdx !== null) {
      const updated = [...activeExercises];
      const prevData = getPreviousData(ex.id);
      updated[swapIdx] = {
        exerciseId: ex.id, exerciseName: ex.name,
        sets: prevData ? prevData.map(s => ({ ...s })) : [{ weight: 0, reps: 0, rpe: 7 }],
      };
      setActiveExercises(updated);
      setSwapIdx(null);
      setShowMoreExercises(false);
      return;
    }
    if (activeExercises.find(e => e.exerciseId === ex.id)) return;
    const prevData = getPreviousData(ex.id);
    setActiveExercises([...activeExercises, {
      exerciseId: ex.id, exerciseName: ex.name,
      sets: prevData ? prevData.map(s => ({ ...s })) : [{ weight: 0, reps: 0, rpe: 7 }],
    }]);
  };

  const addFromMore = (ex: Exercise) => {
    addExercise(ex);
    if (swapIdx === null) setShowMoreExercises(false);
  };

  const addSet = (exIdx: number) => {
    const updated = [...activeExercises];
    const lastSet = updated[exIdx].sets[updated[exIdx].sets.length - 1];
    updated[exIdx].sets.push({ ...lastSet });
    setActiveExercises(updated);
    startRestTimer(90);
  };

  const updateSet = (exIdx: number, setIdx: number, field: keyof WorkoutSet, value: string) => {
    const updated = [...activeExercises];
    updated[exIdx].sets[setIdx] = { ...updated[exIdx].sets[setIdx], [field]: parseFloat(value) || 0 };
    setActiveExercises(updated);
  };

  const removeSet = (exIdx: number, setIdx: number) => {
    const updated = [...activeExercises];
    updated[exIdx].sets.splice(setIdx, 1);
    if (updated[exIdx].sets.length === 0) updated.splice(exIdx, 1);
    setActiveExercises(updated);
  };

  const saveWorkout = async () => {
    if (activeExercises.length === 0) { Alert.alert('Empty', 'Add some exercises first!'); return; }
    const workout: WorkoutLog = {
      id: Date.now().toString(),
      date: new Date().toISOString().split('T')[0],
      type: pplType,
      exercises: activeExercises,
    };
    await addWorkoutLog(workout);
    setActiveExercises([]);
    Alert.alert('💪 Workout Saved', 'Great session! Keep pushing.');
  };

  // Volume chart
  const volumeData = useMemo(() => {
    const typeWorkouts = workoutLogs.filter(w => w.type === pplType).slice(-8);
    if (typeWorkouts.length === 0) return null;
    const volumes = typeWorkouts.map(w => {
      let total = 0;
      w.exercises.forEach(ex => ex.sets.forEach(s => { total += s.weight * s.reps; }));
      return total;
    });
    return { labels: typeWorkouts.map(w => w.date.slice(5)), volumes };
  }, [workoutLogs, pplType]);

  // Muscle gain indicator
  const muscleGainIndicator = useMemo(() => {
    if (!volumeData || volumeData.volumes.length < 3) return false;
    const vols = volumeData.volumes;
    const recentVol = vols.slice(-3).reduce((a, b) => a + b, 0) / 3;
    const earlyVol = vols.slice(0, 3).reduce((a, b) => a + b, 0) / 3;
    const volumeUp = recentVol > earlyVol * 1.05;
    const recentWeights = dailyLogs.filter(l => l.weight != null).slice(-7).map(l => l.weight!);
    if (recentWeights.length < 2) return volumeUp;
    return volumeUp && Math.abs(recentWeights[recentWeights.length - 1] - recentWeights[0]) < 0.5;
  }, [volumeData, dailyLogs]);

  return (
    <View style={styles.container}>
      <ScrollView contentContainerStyle={styles.content}>
        <View style={styles.headerRow}>
          <Text style={styles.title}>Gym Tracker</Text>
          <TouchableOpacity onPress={() => setShowCalendar(true)}>
            <View style={styles.streakBadge}>
              <Text style={styles.flameIconMini}>🎯 {gymStreak} Days</Text>
            </View>
          </TouchableOpacity>
        </View>

        {/* PPL Tabs */}
        <View style={styles.pplRow}>
          {(['push', 'pull', 'legs'] as PPLType[]).map(type => (
            <TouchableOpacity
              key={type}
              style={[styles.pplTab, pplType === type && styles.pplTabActive]}
              onPress={() => { setPplType(type); setActiveExercises([]); setShowPast(false); setSelectedPastDate(null); }}
            >
              <Text style={[styles.pplTabText, pplType === type && styles.pplTabTextActive]}>
                {type === 'push' ? '🏋️ Push' : type === 'pull' ? '🏗️ Pull' : '🦵 Legs'}
              </Text>
            </TouchableOpacity>
          ))}
        </View>

        {/* Muscle Gain Indicator */}
        {muscleGainIndicator && (
          <GlassCard glow>
            <View style={styles.muscleRow}>
              <Text style={styles.muscleIcon}>💪</Text>
              <View>
                <Text style={styles.muscleTitle}>Muscle Gain Detected</Text>
                <Text style={styles.muscleDesc}>Volume ↑ but body weight stable — likely gaining muscle!</Text>
              </View>
            </View>
          </GlassCard>
        )}

        {/* Exercise Chips (default) */}
        <GlassCard>
          <Text style={styles.sectionTitle}>Add Exercises</Text>
          <View style={styles.exerciseGrid}>
            {defaultExercises.map(ex => {
              const isAdded = activeExercises.some(a => a.exerciseId === ex.id);
              return (
                <TouchableOpacity
                  key={ex.id}
                  style={[styles.exerciseChip, isAdded && styles.exerciseChipActive]}
                  onPress={() => addExercise(ex)}
                  disabled={isAdded}
                >
                  <Text style={[styles.exerciseChipText, isAdded && styles.exerciseChipTextActive]}>
                    {ex.name}
                  </Text>
                  <Text style={styles.exerciseMuscle}>{ex.muscleGroup}</Text>
                </TouchableOpacity>
              );
            })}
          </View>
          {/* More Exercises Button */}
          <TouchableOpacity
            style={styles.moreBtn}
            onPress={() => { setSwapIdx(null); setShowMoreExercises(true); }}
          >
            <Text style={styles.moreBtnText}>+ More Exercises ({moreExercises.length})</Text>
          </TouchableOpacity>
        </GlassCard>

        {/* Active exercises + set logger */}
        {activeExercises.map((ex, exIdx) => {
          const prevData = getPreviousData(ex.exerciseId);
          return (
            <GlassCard key={ex.exerciseId + exIdx}>
              <View style={styles.exHeader}>
                <Text style={styles.exerciseName}>{ex.exerciseName}</Text>
                <TouchableOpacity onPress={() => { setSwapIdx(exIdx); setShowMoreExercises(true); }} style={styles.swapBtn}>
                  <Text style={styles.swapText}>🔄</Text>
                </TouchableOpacity>
              </View>

              {/* Previous session reference */}
              {prevData && (
                <View style={styles.prevSession}>
                  <Text style={styles.prevLabel}>📋 Last session:</Text>
                  <View style={styles.prevSets}>
                    {prevData.map((s, i) => (
                      <Text key={i} style={styles.prevSet}>{s.weight}kg × {s.reps}</Text>
                    ))}
                  </View>
                </View>
              )}

              <View style={styles.setHeader}>
                <Text style={styles.setHeaderText}>SET</Text>
                <Text style={styles.setHeaderText}>KG</Text>
                <Text style={styles.setHeaderText}>REPS</Text>
                <Text style={styles.setHeaderText}>RPE</Text>
                <Text style={styles.setHeaderText}> </Text>
              </View>
              {ex.sets.map((set, setIdx) => (
                <View key={setIdx} style={styles.setRow}>
                  <Text style={styles.setNum}>{setIdx + 1}</Text>
                  <TextInput style={styles.setInput} value={set.weight ? set.weight.toString() : ''} onChangeText={v => updateSet(exIdx, setIdx, 'weight', v)} keyboardType="numeric" placeholder="0" placeholderTextColor={Colors.textMuted} />
                  <TextInput style={styles.setInput} value={set.reps ? set.reps.toString() : ''} onChangeText={v => updateSet(exIdx, setIdx, 'reps', v)} keyboardType="numeric" placeholder="0" placeholderTextColor={Colors.textMuted} />
                  <TextInput style={styles.setInput} value={set.rpe ? set.rpe.toString() : ''} onChangeText={v => updateSet(exIdx, setIdx, 'rpe', v)} keyboardType="numeric" placeholder="7" placeholderTextColor={Colors.textMuted} />
                  <TouchableOpacity onPress={() => removeSet(exIdx, setIdx)} style={styles.removeBtn}>
                    <Text style={styles.removeBtnText}>✕</Text>
                  </TouchableOpacity>
                </View>
              ))}
              <TouchableOpacity style={styles.addSetBtn} onPress={() => addSet(exIdx)}>
                <Text style={styles.addSetText}>+ Add Set</Text>
              </TouchableOpacity>
            </GlassCard>
          );
        })}

        {activeExercises.length > 0 && (
          <SquircleButton title="💾 Save Workout" variant="success" size="lg" onPress={saveWorkout} style={{ marginBottom: Spacing.lg }} />
        )}

        {/* ═══════ PAST WORKOUTS ═══════ */}
        <TouchableOpacity style={styles.pastToggle} onPress={() => { setShowPast(!showPast); setSelectedPastDate(null); }}>
          <Text style={styles.pastToggleText}>{showPast ? '▼' : '▶'} Past Workouts</Text>
          <Text style={styles.pastCount}>{pastDates.length} sessions</Text>
        </TouchableOpacity>

        {showPast && (
          <>
            {/* Horizontal date scroller */}
            <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.dateScroller} contentContainerStyle={styles.dateScrollerContent}>
              {pastDates.map(date => {
                const d = new Date(date);
                const label = `${d.getDate()}/${d.getMonth() + 1}`;
                const dayName = d.toLocaleDateString('en-US', { weekday: 'short' });
                return (
                  <TouchableOpacity
                    key={date}
                    style={[styles.dateChip, selectedPastDate === date && styles.dateChipActive]}
                    onPress={() => setSelectedPastDate(selectedPastDate === date ? null : date)}
                  >
                    <Text style={[styles.dateDayName, selectedPastDate === date && styles.dateTextActive]}>{dayName}</Text>
                    <Text style={[styles.dateLabel, selectedPastDate === date && styles.dateTextActive]}>{label}</Text>
                  </TouchableOpacity>
                );
              })}
              {pastDates.length === 0 && <Text style={styles.noPast}>No past workouts for {pplType}.</Text>}
            </ScrollView>

            {/* Past workout details */}
            {selectedPastWorkout && (
              <GlassCard>
                <Text style={styles.pastDate}>{selectedPastWorkout.date}</Text>
                {selectedPastWorkout.exercises.map((ex, i) => {
                  let totalVol = 0;
                  ex.sets.forEach(s => { totalVol += s.weight * s.reps; });
                  return (
                    <View key={i} style={styles.pastEx}>
                      <View style={styles.pastExHeader}>
                        <Text style={styles.pastExName}>{ex.exerciseName}</Text>
                        <Text style={styles.pastExVol}>{totalVol} kg·vol</Text>
                      </View>
                      {ex.sets.map((s, si) => (
                        <View key={si} style={styles.pastSetRow}>
                          <Text style={styles.pastSetNum}>Set {si + 1}</Text>
                          <Text style={styles.pastSetData}>{s.weight}kg × {s.reps} reps</Text>
                          <Text style={styles.pastSetRpe}>RPE {s.rpe}</Text>
                        </View>
                      ))}
                    </View>
                  );
                })}
              </GlassCard>
            )}
          </>
        )}

        {/* Volume Chart */}
        {volumeData && (
          <GlassCard>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: Spacing.md }}>
               <Text style={[styles.sectionTitle, { marginBottom: 0 }]}>📈 Volume Over Time ({pplType})</Text>
               <TouchableOpacity onPress={() => setShowVolInfo(!showVolInfo)} style={styles.infoBtn}>
                 <Text style={styles.infoBtnText}>i</Text>
               </TouchableOpacity>
            </View>

            {showVolInfo && (
              <View style={styles.infoBubble}>
                <Text style={styles.infoBubbleText}>
                   Cumulative volume (Sets × Reps × Weight) across your recent sessions. Consistent upward volume directly correlates to structural muscle adaptation.
                </Text>
              </View>
            )}

            <BarChart
              data={{ labels: volumeData.labels, datasets: [{ data: volumeData.volumes }] }}
              width={SCREEN_W - Spacing.lg * 4}
              height={180}
              yAxisSuffix="" yAxisLabel=""
              chartConfig={{
                backgroundColor: 'transparent', backgroundGradientFrom: 'transparent', backgroundGradientTo: 'transparent',
                decimalPlaces: 0, color: () => Colors.accent, labelColor: () => Colors.textMuted,
                barPercentage: 0.6, propsForBackgroundLines: { stroke: Colors.border },
              }}
              style={{ marginLeft: -16, marginTop: 8 }}
              showValuesOnTopOfBars fromZero
            />
          </GlassCard>
        )}

        <View style={{ height: 40 }} />
      </ScrollView>

      {/* More Exercises Modal */}
      <Modal visible={showMoreExercises} transparent animationType="slide">
        <View style={styles.pickerOverlay}>
          <View style={styles.pickerCard}>
            <View style={styles.pickerHeader}>
              <Text style={styles.pickerTitle}>{swapIdx !== null ? '🔄 Swap Exercise' : '➕ More Exercises'}</Text>
              <TouchableOpacity onPress={() => { setShowMoreExercises(false); setSwapIdx(null); }}>
                <Text style={styles.pickerClose}>✕</Text>
              </TouchableOpacity>
            </View>
            <ScrollView style={styles.pickerScroll}>
              {Array.from(exercisesByMuscle.entries()).map(([muscle, exList]) => (
                <View key={muscle}>
                  <Text style={styles.muscleGroupTitle}>{muscle}</Text>
                  {exList.map(ex => {
                    const isAdded = activeExercises.some(a => a.exerciseId === ex.id);
                    const prev = getPreviousData(ex.id);
                    return (
                      <TouchableOpacity
                        key={ex.id}
                        style={[styles.pickerItem, isAdded && swapIdx === null && styles.pickerItemDisabled]}
                        onPress={() => addFromMore(ex)}
                        disabled={isAdded && swapIdx === null}
                      >
                        <View style={{ flex: 1 }}>
                          <Text style={[styles.pickerItemName, isAdded && swapIdx === null && { color: Colors.textMuted }]}>{ex.name}</Text>
                          {prev && <Text style={styles.pickerPrev}>Last: {prev[0].weight}kg × {prev[0].reps}</Text>}
                        </View>
                        <Text style={isAdded && swapIdx === null ? styles.pickerAdded : styles.pickerAdd}>
                          {isAdded && swapIdx === null ? '✓' : '+'}
                        </Text>
                      </TouchableOpacity>
                    );
                  })}
                </View>
              ))}
            </ScrollView>
          </View>
        </View>
      </Modal>

      {/* Rest Timer Modal */}
      <Modal visible={showTimer} transparent animationType="fade">
        <View style={styles.timerOverlay}>
          <GlassCard glow style={styles.timerCard}>
            <Text style={styles.timerLabel}>REST</Text>
            <Text style={styles.timerValue}>
              {Math.floor(timerSeconds / 60)}:{(timerSeconds % 60).toString().padStart(2, '0')}
            </Text>
            <SquircleButton title="Skip" variant="ghost" onPress={() => { if (timerRef.current) clearInterval(timerRef.current); setShowTimer(false); }} />
          </GlassCard>
        </View>
      </Modal>

      {/* Streak Calendar Modal */}
      <Modal visible={showCalendar} transparent animationType="fade">
        <View style={styles.pickerOverlay}>
          <View style={[styles.pickerCard, { padding: Spacing.lg }]}>
            <View style={[styles.pickerHeader, { borderBottomWidth: 0 }]}>
              <Text style={styles.pickerTitle}>🎯 {gymStreak} Day Streak</Text>
              <TouchableOpacity onPress={() => setShowCalendar(false)}>
                <Text style={styles.pickerClose}>✕</Text>
              </TouchableOpacity>
            </View>
            <Text style={{ color: Colors.textSecondary, marginBottom: Spacing.lg, fontSize: FontSize.sm, textAlign: 'center' }}>
              Your unbroken 4-day-a-week streak visualized across the last 6 weeks.
            </Text>

            {/* Days of week header */}
            <View style={{ flexDirection: 'row', marginBottom: 8, gap: 4 }}>
              {['M','T','W','T','F','S','S'].map((d, i) => (
                <Text key={i} style={{ flex: 1, textAlign: 'center', color: Colors.textMuted, fontSize: 10, fontWeight: '800' }}>{d}</Text>
              ))}
            </View>

            <View style={{ gap: 4 }}>
              {(() => {
                const workoutSet = new Set(workoutLogs.map(w => w.date));
                const t = new Date();
                t.setHours(0,0,0,0);
                const dayOfWeek = (t.getDay() + 6) % 7; 
                const currentWeekMonday = new Date(t);
                currentWeekMonday.setDate(t.getDate() - dayOfWeek);

                const weeks = [];
                for(let w = 5; w >= 0; w--) {
                  const weekMon = new Date(currentWeekMonday);
                  weekMon.setDate(currentWeekMonday.getDate() - (w * 7));
                  const days = [];
                  for(let d = 0; d < 7; d++) {
                    const ptr = new Date(weekMon);
                    ptr.setDate(weekMon.getDate() + d);
                    const diffDays = Math.ceil((t.getTime() - ptr.getTime()) / 86400000);
                    const isInStreak = diffDays < gymStreak && ptr <= t && diffDays >= 0;
                    days.push({
                      dateStr: ptr.toISOString().split('T')[0],
                      dayNum: ptr.getDate(),
                      isWorkout: workoutSet.has(ptr.toISOString().split('T')[0]),
                      isInStreak,
                      isFuture: ptr > t
                    });
                  }
                  weeks.push(days);
                }

                return weeks.map((week, wIdx) => (
                  <View key={wIdx} style={{ flexDirection: 'row', gap: 4 }}>
                    {week.map(item => (
                      <View key={item.dateStr} style={[styles.calBox, item.isInStreak && styles.calBoxStreak]}>
                        <Text style={[styles.calBoxText, item.isInStreak && styles.calBoxTextStreak, item.isFuture && { opacity: 0.2 }]}>
                          {item.dayNum}
                        </Text>
                        {item.isWorkout && <View style={styles.calBoxDot} />}
                      </View>
                    ))}
                  </View>
                ));
              })()}
            </View>
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.bg },
  content: { padding: Spacing.lg, paddingTop: 60 },
  headerRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: Spacing.lg },
  title: { color: Colors.text, fontSize: FontSize.xxl, fontWeight: '800' },
  streakBadge: { flexDirection: 'row', alignItems: 'center', backgroundColor: Colors.surfaceLight, paddingHorizontal: 12, paddingVertical: 6, borderRadius: BorderRadius.full, borderWidth: 1, borderColor: Colors.border },
  flameIconMini: { fontSize: FontSize.sm, fontWeight: '800', color: Colors.accent },
  pplRow: { flexDirection: 'row', gap: Spacing.sm, marginBottom: Spacing.lg },
  pplTab: {
    flex: 1, paddingVertical: 12, borderRadius: BorderRadius.lg,
    backgroundColor: Colors.surface, alignItems: 'center',
    borderWidth: 1.5, borderColor: Colors.border,
  },
  pplTabActive: { backgroundColor: Colors.accentDim, borderColor: Colors.accent },
  pplTabText: { color: Colors.textSecondary, fontSize: FontSize.sm, fontWeight: '700' },
  pplTabTextActive: { color: Colors.accent },
  muscleRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.md },
  muscleIcon: { fontSize: 32 },
  muscleTitle: { color: Colors.success, fontSize: FontSize.md, fontWeight: '800' },
  muscleDesc: { color: Colors.textSecondary, fontSize: FontSize.sm, marginTop: 2 },
  sectionTitle: { color: Colors.text, fontSize: FontSize.md, fontWeight: '700', marginBottom: Spacing.md },
  infoBtn: { width: 22, height: 22, borderRadius: 11, backgroundColor: 'rgba(255,255,255,0.1)', alignItems: 'center', justifyContent: 'center' },
  infoBtnText: { color: Colors.textMuted, fontSize: 12, fontWeight: '800', fontStyle: 'italic' },
  infoBubble: { backgroundColor: 'rgba(168,85,247,0.1)', padding: Spacing.sm, borderRadius: BorderRadius.md, marginBottom: Spacing.md, borderWidth: 1, borderColor: 'rgba(168,85,247,0.3)' },
  infoBubbleText: { color: Colors.accentLight, fontSize: 12, lineHeight: 18, fontWeight: '600' },

  // Exercise chips
  exerciseGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.sm },
  exerciseChip: {
    paddingVertical: 8, paddingHorizontal: 14, borderRadius: BorderRadius.md,
    backgroundColor: Colors.surface, borderWidth: 1, borderColor: Colors.border,
  },
  exerciseChipActive: { backgroundColor: Colors.accentDim, borderColor: Colors.accent },
  exerciseChipText: { color: Colors.textSecondary, fontSize: FontSize.sm, fontWeight: '600' },
  exerciseChipTextActive: { color: Colors.accent },
  exerciseMuscle: { color: Colors.textMuted, fontSize: FontSize.xs, marginTop: 2 },

  // More button
  moreBtn: { marginTop: Spacing.md, paddingVertical: 10, borderRadius: BorderRadius.md, borderWidth: 1.5, borderColor: Colors.accent, borderStyle: 'dashed', alignItems: 'center' },
  moreBtnText: { color: Colors.accent, fontSize: FontSize.sm, fontWeight: '700' },

  // Exercise header with swap
  exHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: Spacing.md },
  swapBtn: { width: 34, height: 34, borderRadius: 10, backgroundColor: Colors.surface, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: Colors.border },
  swapText: { fontSize: 16 },

  // Previous session
  prevSession: { backgroundColor: Colors.surface, borderRadius: BorderRadius.sm, padding: 8, marginBottom: Spacing.sm },
  prevLabel: { color: Colors.textMuted, fontSize: 10, fontWeight: '700', marginBottom: 4 },
  prevSets: { flexDirection: 'row', gap: 8, flexWrap: 'wrap' },
  prevSet: { color: Colors.textSecondary, fontSize: FontSize.xs, fontWeight: '600', backgroundColor: Colors.surfaceLight, paddingHorizontal: 8, paddingVertical: 3, borderRadius: 6 },

  exerciseName: { color: Colors.accent, fontSize: FontSize.lg, fontWeight: '800' },
  setHeader: { flexDirection: 'row', alignItems: 'center', marginBottom: 6, paddingHorizontal: 4 },
  setHeaderText: { flex: 1, color: Colors.textMuted, fontSize: FontSize.xs, fontWeight: '700', textTransform: 'uppercase', textAlign: 'center' },
  setRow: { flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 6 },
  setNum: { width: 28, color: Colors.textMuted, fontSize: FontSize.sm, fontWeight: '700', textAlign: 'center' },
  setInput: {
    flex: 1, backgroundColor: Colors.surface, borderRadius: BorderRadius.sm,
    padding: 10, color: Colors.text, fontSize: FontSize.md, fontWeight: '600',
    textAlign: 'center', borderWidth: 1, borderColor: Colors.border,
  },
  removeBtn: { width: 28, height: 28, borderRadius: 14, backgroundColor: Colors.dangerDim, alignItems: 'center', justifyContent: 'center' },
  removeBtnText: { color: Colors.danger, fontSize: 12, fontWeight: '700' },
  addSetBtn: {
    marginTop: 8, paddingVertical: 10, borderRadius: BorderRadius.md,
    borderWidth: 1, borderColor: Colors.accent, borderStyle: 'dashed', alignItems: 'center',
  },
  addSetText: { color: Colors.accent, fontSize: FontSize.sm, fontWeight: '700' },

  // Past Workouts
  pastToggle: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: Spacing.xl, marginBottom: Spacing.md, paddingVertical: Spacing.sm },
  pastToggleText: { color: Colors.text, fontSize: FontSize.lg, fontWeight: '800' },
  pastCount: { color: Colors.textMuted, fontSize: FontSize.sm, fontWeight: '600' },
  dateScroller: { marginBottom: Spacing.md },
  dateScrollerContent: { gap: 8, paddingVertical: 4 },
  dateChip: {
    paddingVertical: 10, paddingHorizontal: 16, borderRadius: BorderRadius.lg,
    backgroundColor: Colors.surface, borderWidth: 1.5, borderColor: Colors.border,
    alignItems: 'center', minWidth: 60,
  },
  dateChipActive: { borderColor: Colors.accent, backgroundColor: Colors.accentDim },
  dateDayName: { color: Colors.textMuted, fontSize: 10, fontWeight: '700', textTransform: 'uppercase' },
  dateLabel: { color: Colors.textSecondary, fontSize: FontSize.md, fontWeight: '800', marginTop: 2 },
  dateTextActive: { color: Colors.accent },
  noPast: { color: Colors.textMuted, fontSize: FontSize.sm, fontWeight: '600', paddingVertical: Spacing.md },
  pastDate: { color: Colors.accent, fontSize: FontSize.md, fontWeight: '800', marginBottom: Spacing.md },
  pastEx: { marginBottom: Spacing.md, paddingBottom: Spacing.md, borderBottomWidth: 1, borderBottomColor: Colors.border },
  pastExHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 },
  pastExName: { color: Colors.text, fontSize: FontSize.md, fontWeight: '700' },
  pastExVol: { color: Colors.accent, fontSize: FontSize.xs, fontWeight: '700' },
  pastSetRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.md, paddingVertical: 4 },
  pastSetNum: { color: Colors.textMuted, fontSize: FontSize.xs, fontWeight: '700', width: 40 },
  pastSetData: { color: Colors.text, fontSize: FontSize.sm, fontWeight: '600', flex: 1 },
  pastSetRpe: { color: Colors.textSecondary, fontSize: FontSize.xs, fontWeight: '600' },

  // More Exercises Modal
  pickerOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.85)', justifyContent: 'flex-end' },
  pickerCard: { backgroundColor: Colors.bg, borderTopLeftRadius: 24, borderTopRightRadius: 24, maxHeight: '75%', paddingBottom: 40 },
  pickerHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', padding: Spacing.lg, borderBottomWidth: 1, borderBottomColor: Colors.border },
  pickerTitle: { color: Colors.text, fontSize: FontSize.lg, fontWeight: '800' },
  pickerClose: { color: Colors.textMuted, fontSize: 20, fontWeight: '700', padding: 8 },
  pickerScroll: { paddingHorizontal: Spacing.lg },
  muscleGroupTitle: { color: Colors.accent, fontSize: FontSize.sm, fontWeight: '800', textTransform: 'uppercase', letterSpacing: 1, marginTop: Spacing.lg, marginBottom: Spacing.sm },
  pickerItem: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: Colors.border },
  pickerItemDisabled: { opacity: 0.4 },
  pickerItemName: { color: Colors.text, fontSize: FontSize.md, fontWeight: '600' },
  pickerPrev: { color: Colors.textMuted, fontSize: FontSize.xs, fontWeight: '600', marginTop: 2 },
  pickerAdded: { color: Colors.success, fontSize: 16, fontWeight: '700', padding: 8 },
  pickerAdd: { color: Colors.accent, fontSize: 20, fontWeight: '700', padding: 8 },

  // Timer
  timerOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.8)', justifyContent: 'center', alignItems: 'center', padding: Spacing.xl },
  timerCard: { width: '100%', alignItems: 'center', padding: Spacing.xl },
  timerLabel: { color: Colors.textSecondary, fontSize: FontSize.md, fontWeight: '700', textTransform: 'uppercase', letterSpacing: 2, marginBottom: Spacing.sm },
  timerValue: { color: Colors.accent, fontSize: 72, fontWeight: '900', marginBottom: Spacing.lg },

  // Calendar
  calBox: { flex: 1, aspectRatio: 1, backgroundColor: Colors.surface, borderRadius: BorderRadius.sm, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: Colors.border },
  calBoxStreak: { backgroundColor: 'rgba(168,85,247,0.15)', borderColor: Colors.accent },
  calBoxActive: { backgroundColor: Colors.accentDim },
  calBoxText: { color: Colors.textSecondary, fontSize: FontSize.sm, fontWeight: '700' },
  calBoxTextStreak: { color: Colors.accentLight },
  calBoxDot: { width: 6, height: 6, borderRadius: 3, backgroundColor: Colors.success, position: 'absolute', bottom: 4 },
});
