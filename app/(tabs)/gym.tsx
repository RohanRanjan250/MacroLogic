import React, { useState, useEffect, useRef, useMemo, useCallback } from 'react';
import {
  View, Text, StyleSheet, ScrollView, TouchableOpacity, TextInput,
  Alert, Modal, Dimensions, Vibration,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Spacing, FontSize, BorderRadius, ColorPalette } from '../../src/theme';
import { useThemeColors, useGradients } from '../../src/themeContext';
import { useStore, WorkoutLog, ExerciseLog, WorkoutSet } from '../../src/store';
import GlassCard from '../../src/components/GlassCard';
import SquircleButton from '../../src/components/SquircleButton';
import { getExercisesByCategory, getExercisesByMuscle, getExerciseById, Exercise } from '../../src/lib/exercises';
import { getGymStreak } from '../../src/lib/expenditure';
import { isVoiceRecognitionSupported, ParsedWorkoutVoice } from '../../src/lib/voiceWorkout';
import { LinearGradient } from 'expo-linear-gradient';

const SCREEN_W = Dimensions.get('window').width;

type PPLType = 'push' | 'pull' | 'legs';

export default function GymScreen() {
  const Colors = useThemeColors();
  const Gradients = useGradients();
  const styles = useMemo(() => makeStyles(Colors), [Colors]);
  const { workoutLogs, addWorkoutLog, dailyLogs, updateDailyLog } = useStore();
  const gymStreak = useMemo(() => getGymStreak(workoutLogs), [workoutLogs]);
  const [pplType, setPplType] = useState<PPLType>('push');
  const [activeExercises, setActiveExercises] = useState<ExerciseLog[]>([]);
  const [showTimer, setShowTimer] = useState(false);
  const [timerSeconds, setTimerSeconds] = useState(90);
  const timerRef = useRef<any>(null);
  // Checked once — true only inside a real dev build where the native speech
  // module actually exists; stays false (no crash) in Expo Go.
  const [voiceSupported] = useState(() => isVoiceRecognitionSupported());

  // More exercises modal
  const [showMoreExercises, setShowMoreExercises] = useState(false);
  const [swapIdx, setSwapIdx] = useState<number | null>(null);

  // Past workouts
  const [showPast, setShowPast] = useState(false);
  const [selectedPastDate, setSelectedPastDate] = useState<string | null>(null);
  const [showCalendar, setShowCalendar] = useState(false);
  
  // Calendar State
  const [displayMonth, setDisplayMonth] = useState(() => {
    const d = new Date();
    d.setDate(1);
    d.setHours(0,0,0,0);
    return d;
  });

  const nextMonth = () => {
    const d = new Date(displayMonth);
    d.setMonth(d.getMonth() + 1);
    setDisplayMonth(d);
  };
  const prevMonth = () => {
    const d = new Date(displayMonth);
    d.setMonth(d.getMonth() - 1);
    setDisplayMonth(d);
  };

  // Historical Streak Mapping
  const streakChains = useMemo(() => {
    const workoutDays = new Set(workoutLogs.map(w => w.date));
    if (workoutDays.size === 0) return [];
  
    const weeksMap = new Map<string, number>(); 
    let minDateStr = "9999-99-99";
    let maxDateStr = "0000-00-00";
    for (const date of workoutDays) {
       if (date < minDateStr) minDateStr = date;
       if (date > maxDateStr) maxDateStr = date;
    }
  
    const today = new Date();
    today.setHours(0,0,0,0);
    const todayStr = today.toISOString().split('T')[0];
    if (todayStr > maxDateStr) maxDateStr = todayStr;
  
    if (minDateStr === "9999-99-99") return [];
  
    const startMon = new Date(minDateStr);
    startMon.setDate(startMon.getDate() - ((startMon.getDay() + 6) % 7));
  
    const endMon = new Date(maxDateStr);
    endMon.setDate(endMon.getDate() - ((endMon.getDay() + 6) % 7));
  
    for (let ptr = new Date(startMon); ptr <= endMon; ptr.setDate(ptr.getDate() + 7)) {
       const ptrMonStr = ptr.toISOString().split('T')[0];
       let wCount = 0;
       for (let d = 0; d < 7; d++) {
          const check = new Date(ptr); check.setDate(check.getDate() + d);
          if (workoutDays.has(check.toISOString().split('T')[0])) wCount++;
       }
       weeksMap.set(ptrMonStr, wCount);
    }
  
    const currMon = new Date(today);
    currMon.setDate(currMon.getDate() - ((today.getDay() + 6) % 7));
    const currMonStr = currMon.toISOString().split('T')[0];
  
    const chains: { start: string, end: string }[] = [];
    let currentChain: { start: string, end: string } | null = null;
    
    for (let ptr = new Date(startMon); ptr <= endMon; ptr.setDate(ptr.getDate() + 7)) {
       const monStr = ptr.toISOString().split('T')[0];
       const wCount = weeksMap.get(monStr) || 0;
       const isActive = wCount >= 4 || monStr === currMonStr;
  
       if (isActive) {
          let chainEnd = new Date(ptr);
          chainEnd.setDate(chainEnd.getDate() + 6);
          if (chainEnd > today) chainEnd = new Date(today);
  
          if (!currentChain) {
             let firstWorkoutDate = new Date(ptr);
             for (let d = 0; d < 7; d++) {
               const check = new Date(ptr); check.setDate(check.getDate() + d);
               if (workoutDays.has(check.toISOString().split('T')[0])) {
                 firstWorkoutDate = check;
                 break;
               }
             }
             currentChain = { start: firstWorkoutDate.toISOString().split('T')[0], end: chainEnd.toISOString().split('T')[0] };
          } else {
             currentChain.end = chainEnd.toISOString().split('T')[0];
          }
       } else {
          if (currentChain) { chains.push(currentChain); currentChain = null; }
       }
    }
    if (currentChain) chains.push(currentChain);
    return chains;
  }, [workoutLogs]);

  const isDayInStreak = useCallback((dateStr: string) => {
     for (const chain of streakChains) {
        if (dateStr >= chain.start && dateStr <= chain.end) return true;
     }
     return false;
  }, [streakChains]);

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
      sets: prevData ? prevData.map(s => ({ ...s })) : [{ weight: 0, reps: 0, rpe: 7, ...(ex.isUnilateral ? { side: 'left' as const } : {}) }],
    }]);
  };

  const addFromMore = (ex: Exercise) => {
    addExercise(ex);
    if (swapIdx === null) setShowMoreExercises(false);
  };

  const handleVoiceParsed = (result: ParsedWorkoutVoice) => {
    const sets: WorkoutSet[] = result.sets.map(s => ({ weight: s.weight, reps: s.reps, rpe: s.rpe }));
    const exerciseId = result.exercise?.id || `voice_${result.spokenName.toLowerCase().replace(/\s+/g, '_')}`;
    const exerciseName = result.exercise?.name || result.spokenName.replace(/\b\w/g, c => c.toUpperCase());

    setActiveExercises(prev => {
      const idx = prev.findIndex(e => e.exerciseId === exerciseId);
      if (idx >= 0) {
        const updated = [...prev];
        updated[idx] = { ...updated[idx], sets: [...updated[idx].sets, ...sets] };
        return updated;
      }
      return [...prev, { exerciseId, exerciseName, sets }];
    });
    startRestTimer(90);
    Alert.alert('Voice logged', `${exerciseName}: ${sets.length} set${sets.length > 1 ? 's' : ''} added. Review below, then tap Save Workout.`);
  };

  const renderVoiceLogButton = () => {
    if (!voiceSupported) return null;
    try {
      const VoiceLogButton = require('../../src/components/VoiceLogButton').default;
      return <VoiceLogButton onParsed={handleVoiceParsed} />;
    } catch {
      return null;
    }
  };

  const addSet = (exIdx: number) => {
    const updated = [...activeExercises];
    const lastSet = updated[exIdx].sets[updated[exIdx].sets.length - 1];
    // Unilateral exercises alternate sides by default — easiest way to end
    // up with roughly equal volume on both sides without the user having to
    // remember to switch it themselves every set.
    const nextSide = lastSet.side === 'left' ? 'right' : lastSet.side === 'right' ? 'left' : undefined;
    updated[exIdx].sets.push({ ...lastSet, ...(nextSide ? { side: nextSide } : {}) });
    setActiveExercises(updated);
    startRestTimer(90);
  };

  const updateSet = (exIdx: number, setIdx: number, field: keyof WorkoutSet, value: string) => {
    const updated = [...activeExercises];
    updated[exIdx].sets[setIdx] = { ...updated[exIdx].sets[setIdx], [field]: parseFloat(value) || 0 };
    setActiveExercises(updated);
  };

  const setSide = (exIdx: number, setIdx: number, side: 'left' | 'right') => {
    const updated = [...activeExercises];
    updated[exIdx].sets[setIdx] = { ...updated[exIdx].sets[setIdx], side };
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
    const today = new Date().toISOString().split('T')[0];
    const workout: WorkoutLog = {
      id: Date.now().toString(),
      date: today,
      type: pplType,
      exercises: activeExercises,
    };
    await addWorkoutLog(workout);
    await updateDailyLog(today, { isRestDay: false });
    setActiveExercises([]);
    Alert.alert('Workout Saved', 'Great session! Keep pushing.');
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
              <Text style={styles.flameIconMini}>{gymStreak} Days</Text>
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
                {type === 'push' ? 'Push' : type === 'pull' ? 'Pull' : 'Legs'}
              </Text>
            </TouchableOpacity>
          ))}
        </View>

        {/* Muscle Gain Indicator */}
        {muscleGainIndicator && (
          <GlassCard glow>
            <View style={styles.muscleRow}>
              <Ionicons name="trending-up" size={22} color={Colors.success} style={styles.muscleIcon} />
              <View>
                <Text style={styles.muscleTitle}>Muscle Gain Detected</Text>
                <Text style={styles.muscleDesc}>Volume ↑ but body weight stable — likely gaining muscle!</Text>
              </View>
            </View>
          </GlassCard>
        )}

        {renderVoiceLogButton()}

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
          const isUnilateral = !!getExerciseById(ex.exerciseId)?.isUnilateral;
          return (
            <GlassCard key={ex.exerciseId + exIdx}>
              <View style={styles.exHeader}>
                <Text style={styles.exerciseName}>{ex.exerciseName}</Text>
                <TouchableOpacity onPress={() => { setSwapIdx(exIdx); setShowMoreExercises(true); }} style={styles.swapBtn}>
                  <Ionicons name="swap-horizontal-outline" size={16} color={Colors.textSecondary} />
                </TouchableOpacity>
              </View>

              {/* Previous session reference */}
              {prevData && (
                <View style={styles.prevSession}>
                  <View style={styles.prevLabelRow}>
                    <Ionicons name="time-outline" size={12} color={Colors.textMuted} />
                    <Text style={styles.prevLabel}>Last session:</Text>
                  </View>
                  <View style={styles.prevSets}>
                    {prevData.map((s, i) => (
                      <Text key={i} style={styles.prevSet}>{s.weight}kg × {s.reps}</Text>
                    ))}
                  </View>
                </View>
              )}

              <View style={styles.setHeader}>
                <Text style={styles.setHeaderText}>SET</Text>
                {isUnilateral && <Text style={styles.setHeaderText}>SIDE</Text>}
                <Text style={styles.setHeaderText}>KG</Text>
                <Text style={styles.setHeaderText}>REPS</Text>
                <Text style={styles.setHeaderText}>RPE</Text>
                <Text style={styles.setHeaderText}> </Text>
              </View>
              {ex.sets.map((set, setIdx) => (
                <View key={setIdx} style={styles.setRow}>
                  <Text style={styles.setNum}>{setIdx + 1}</Text>
                  {isUnilateral && (
                    <TouchableOpacity
                      style={styles.sideToggle}
                      onPress={() => setSide(exIdx, setIdx, set.side === 'left' ? 'right' : 'left')}
                    >
                      <Text style={styles.sideToggleText}>{set.side === 'right' ? 'R' : 'L'}</Text>
                    </TouchableOpacity>
                  )}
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
          <SquircleButton title="Save Workout" variant="primary" size="lg" onPress={saveWorkout} style={{ width: '100%', marginTop: Spacing.sm, marginBottom: Spacing.lg }} />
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

        <View style={{ height: 40 }} />
      </ScrollView>

      {/* More Exercises Modal */}
      <Modal visible={showMoreExercises} transparent animationType="slide">
        <View style={styles.pickerOverlay}>
          <View style={styles.pickerCard}>
            <View style={styles.pickerHeader}>
              <Text style={styles.pickerTitle}>{swapIdx !== null ? 'Swap Exercise' : 'More Exercises'}</Text>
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

      {/* Streak Calendar Modal (Matched to Reference Image) */}
      <Modal visible={showCalendar} transparent animationType="slide">
        <View style={styles.calendarOverlay}>
          <View style={styles.calTopHeader}>
            <TouchableOpacity onPress={() => setShowCalendar(false)} style={styles.calBackBtn}>
               <Text style={styles.calBackIcon}>←</Text>
            </TouchableOpacity>
            <Text style={styles.calTopTitle}>My Streak</Text>
            <View style={{ width: 30 }} />
          </View>

          <View style={styles.calMascotContainer}>
            <View>
              <Text style={styles.calBigStreak}>{gymStreak} <Text style={{ fontSize: 32 }}>🔥</Text></Text>
              <Text style={styles.calBigSub}>days streak</Text>
            </View>
            <Text style={{ fontSize: 90 }}>👻</Text>
          </View>

          <GlassCard style={styles.calWrapperCard}>
            <View style={styles.calMonthHeader}>
               <Text style={styles.calMonthLabel}>
                 {displayMonth.toLocaleString('default', { month: 'long', year: 'numeric' })}
               </Text>
               <View style={styles.calMonthArrows}>
                 <TouchableOpacity onPress={prevMonth} style={styles.calArrowPad}>
                    <Text style={styles.calArrowText}>‹</Text>
                 </TouchableOpacity>
                 <TouchableOpacity onPress={nextMonth} style={styles.calArrowPad}>
                    <Text style={styles.calArrowText}>›</Text>
                 </TouchableOpacity>
               </View>
            </View>

            <View style={styles.calDaysRow}>
              {['M','T','W','T','F','S','S'].map((d, i) => (
                <Text key={i} style={styles.calDayHeadText}>{d}</Text>
              ))}
            </View>

            <View style={{ gap: 8 }}>
              {(() => {
                const dates = [];
                const d = new Date(displayMonth);
                
                const firstDayOffset = (d.getDay() + 6) % 7;
                for (let i = 0; i < firstDayOffset; i++) dates.push(null);
                
                const daysInMonth = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();
                for (let i = 1; i <= daysInMonth; i++) {
                   const nd = new Date(d.getFullYear(), d.getMonth(), i);
                   dates.push(nd);
                }
                
                const rem = dates.length % 7;
                if (rem !== 0) {
                   for (let i=0; i < (7 - rem); i++) dates.push(null);
                }

                const workoutSet = new Set(workoutLogs.map(w => w.date));

                const rows = [];
                for (let i = 0; i < dates.length; i += 7) {
                   const weekChunk = dates.slice(i, i + 7);
                   rows.push(weekChunk);
                }

                return rows.map((week, wIdx) => (
                  <View key={wIdx} style={styles.calGridRow}>
                    {week.map((item, dIdx) => {
                      if (!item) return <View key={`empty-${dIdx}`} style={styles.calDaySlot} />;
                      
                      const dStr = item.toISOString().split('T')[0];
                      const isWorkout = workoutSet.has(dStr);
                      const inStreak = isDayInStreak(dStr);
                      
                      const isFirstInStreak = inStreak && (dIdx === 0 || !week[dIdx - 1] || !isDayInStreak(week[dIdx - 1]!.toISOString().split('T')[0]));
                      const isLastInStreak = inStreak && (dIdx === 6 || !week[dIdx + 1] || !isDayInStreak(week[dIdx + 1]!.toISOString().split('T')[0]));

                      return (
                        <View key={dStr} style={[
                           styles.calDaySlot, 
                           inStreak && styles.calSlotConnected,
                           isFirstInStreak && styles.calSlotRoundLeft,
                           isLastInStreak && styles.calSlotRoundRight
                        ]}>
                           {inStreak ? (
                              <View style={[styles.calContentInStreak, isWorkout && styles.calContentWorkout]}>
                                 {isWorkout ? (
                                    <Text style={styles.calIconFire}>🔥</Text>
                                 ) : (
                                    <View style={styles.calIconDot} />
                                 )}
                              </View>
                           ) : (
                              <View style={styles.calContentNotInStreak}>
                                 <Text style={styles.calDayNum}>{item.getDate()}</Text>
                              </View>
                           )}
                        </View>
                      );
                    })}
                  </View>
                ));
              })()}
            </View>

            <TouchableOpacity style={styles.calBottomBtn} onPress={() => setShowCalendar(false)}>
               <Text style={styles.calBottomBtnText}>CLOSE</Text>
            </TouchableOpacity>

          </GlassCard>
        </View>
      </Modal>
    </View>
  );
}

const makeStyles = (Colors: ColorPalette) => StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.bg },
  content: { padding: Spacing.lg, paddingTop: 60 },
  headerRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: Spacing.lg },
  title: { color: Colors.text, fontSize: FontSize.xxl, fontWeight: '800' },
  streakBadge: { flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: Colors.surfaceLight, paddingHorizontal: 12, paddingVertical: 6, borderRadius: BorderRadius.full, borderWidth: 1, borderColor: Colors.border },
  flameIconMini: { fontSize: FontSize.sm, fontWeight: '800', color: Colors.accent },
  pplRow: { flexDirection: 'row', gap: Spacing.sm, marginBottom: Spacing.lg },
  pplTab: {
    flex: 1, paddingVertical: 12, borderRadius: BorderRadius.lg,
    backgroundColor: Colors.surface, alignItems: 'center',
    borderWidth: 1.5, borderColor: Colors.border,
  },
  pplTabActive: { backgroundColor: Colors.accentDim, borderColor: Colors.accent },
  pplTabText: { color: Colors.textSecondary, fontSize: FontSize.sm, fontWeight: '700' },

  volRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  volRowDate: { width: 40, color: Colors.textMuted, fontSize: FontSize.xs, fontWeight: '700' },
  volBarTrack: { flex: 1, height: 14, borderRadius: BorderRadius.full, backgroundColor: Colors.cardFill, overflow: 'hidden' },
  volBarFill: { height: '100%', borderRadius: BorderRadius.full },
  volRowValue: { width: 44, textAlign: 'right', color: Colors.textSecondary, fontSize: FontSize.xs, fontWeight: '800' },
  volFootnote: { color: Colors.textMuted, fontSize: 11, marginTop: 4, lineHeight: 15 },
  pplTabTextActive: { color: Colors.accent },
  muscleRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.md },
  muscleIcon: {},
  muscleTitle: { color: Colors.success, fontSize: FontSize.md, fontWeight: '800' },
  muscleDesc: { color: Colors.textSecondary, fontSize: FontSize.sm, marginTop: 2 },
  sectionTitle: { color: Colors.text, fontSize: FontSize.md, fontWeight: '700', marginBottom: Spacing.md },
  infoBtn: { width: 22, height: 22, borderRadius: 11, backgroundColor: Colors.surfaceElevated, alignItems: 'center', justifyContent: 'center' },
  infoBtnText: { color: Colors.textMuted, fontSize: 12, fontWeight: '800', fontStyle: 'italic' },
  infoBubble: { backgroundColor: Colors.accentDim, padding: Spacing.sm, borderRadius: BorderRadius.md, marginBottom: Spacing.md, borderWidth: 1, borderColor: Colors.accentGlow },
  infoBubbleText: { color: Colors.accentLight, fontSize: 12, lineHeight: 18, fontWeight: '600' },

  // Exercise chips
  exerciseGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.sm },
  exerciseChip: {
    paddingVertical: 8, paddingHorizontal: 14, borderRadius: BorderRadius.md,
    backgroundColor: Colors.surface, borderWidth: 1, borderColor: Colors.border,
  },
  exerciseChipActive: { backgroundColor: Colors.accentDim, borderColor: Colors.accent },
  exerciseChipText: { color: Colors.textSecondary, fontSize: FontSize.md, fontWeight: '600' },
  exerciseChipTextActive: { color: Colors.accent },
  exerciseMuscle: { color: Colors.textMuted, fontSize: FontSize.xs, marginTop: 2 },

  // More button
  moreBtn: { marginTop: Spacing.md, paddingVertical: 10, borderRadius: BorderRadius.md, borderWidth: 1.5, borderColor: Colors.accent, borderStyle: 'dashed', alignItems: 'center' },
  moreBtnText: { color: Colors.accent, fontSize: FontSize.sm, fontWeight: '700' },

  // Exercise header with swap
  exHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: Spacing.md },
  swapBtn: { width: 34, height: 34, borderRadius: 10, backgroundColor: Colors.surface, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: Colors.border },

  // Previous session
  prevSession: { backgroundColor: Colors.surface, borderRadius: BorderRadius.sm, padding: 8, marginBottom: Spacing.sm },
  prevLabelRow: { flexDirection: 'row', alignItems: 'center', gap: 4, marginBottom: 4 },
  prevLabel: { color: Colors.textMuted, fontSize: 10, fontWeight: '700' },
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
  sideToggle: {
    width: 32, height: 32, borderRadius: BorderRadius.sm, backgroundColor: Colors.accentDim,
    borderWidth: 1, borderColor: Colors.accent, alignItems: 'center', justifyContent: 'center',
  },
  sideToggleText: { color: Colors.accent, fontSize: FontSize.sm, fontWeight: '800' },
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

  // Calendar Matching Reference
  calendarOverlay: { flex: 1, backgroundColor: Colors.bg, paddingTop: 60, paddingHorizontal: Spacing.lg },
  calTopHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: Spacing.xl },
  calBackBtn: { padding: 4 },
  calBackIcon: { color: Colors.text, fontSize: 24, fontWeight: '700' },
  calTopTitle: { color: Colors.text, fontSize: FontSize.md, fontWeight: '700' },
  calMascotContainer: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: Spacing.md, marginBottom: Spacing.xl },
  calBigStreak: { color: Colors.text, fontSize: 56, fontWeight: '900', lineHeight: 64 },
  calBigSub: { color: Colors.text, fontSize: FontSize.lg, fontWeight: '800' },
  
  calWrapperCard: { padding: Spacing.xl, borderRadius: 24, backgroundColor: Colors.surface },
  calMonthHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: Spacing.xl },
  calMonthLabel: { color: Colors.text, fontSize: FontSize.xl, fontWeight: '800' },
  calMonthArrows: { flexDirection: 'row', gap: Spacing.lg },
  calArrowPad: {
    width: 30, height: 30, borderRadius: 15, alignItems: 'center', justifyContent: 'center',
    backgroundColor: Colors.surfaceElevated, borderWidth: 1, borderColor: Colors.cardBorder,
  },
  calArrowText: { color: Colors.text, fontSize: 18, fontWeight: '800', marginTop: -2 },
  calDaysRow: { flexDirection: 'row', marginBottom: Spacing.md },
  calDayHeadText: { flex: 1, textAlign: 'center', color: Colors.textMuted, fontSize: FontSize.sm, fontWeight: '800' },

  calGridRow: { flexDirection: 'row', height: 40, alignItems: 'center' },
  calDaySlot: { flex: 1, height: '100%', alignItems: 'center', justifyContent: 'center' },
  calSlotConnected: { backgroundColor: Colors.surfaceElevated },
  calSlotRoundLeft: { borderTopLeftRadius: 20, borderBottomLeftRadius: 20 },
  calSlotRoundRight: { borderTopRightRadius: 20, borderBottomRightRadius: 20 },

  calContentNotInStreak: { width: 34, height: 34, borderRadius: 17, backgroundColor: Colors.surfaceLight, alignItems: 'center', justifyContent: 'center' },
  calDayNum: { color: Colors.textMuted, fontSize: FontSize.sm, fontWeight: '600' },
  
  calContentInStreak: { width: 34, height: 34, borderRadius: 17, alignItems: 'center', justifyContent: 'center' },
  calContentWorkout: { borderWidth: 1.5, borderColor: '#FDE047' }, // Yellow glowing border
  calIconFire: { fontSize: 16 },
  calIconDot: { width: 6, height: 6, borderRadius: 3, backgroundColor: '#F97316' }, // Orange rest dot

  calBottomBtn: { marginTop: Spacing.xxl, backgroundColor: Colors.text, paddingVertical: Spacing.md, borderRadius: BorderRadius.md, alignItems: 'center' },
  calBottomBtnText: { color: Colors.bg, fontSize: FontSize.md, fontWeight: '800', letterSpacing: 1 },
});
