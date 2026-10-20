// Only ever reached via a lazy `require()` from gym.tsx (never a static
// import anywhere) — this file statically imports expo-speech-recognition
// and calls its hook, which is only safe to do once we already know the
// native module exists (checked by isVoiceRecognitionSupported before this
// component is ever mounted). See voiceWorkout.ts for why.
import React, { useRef, useState } from 'react';
import { View, Text, StyleSheet, TouchableOpacity } from 'react-native';
import { showAlert } from './ThemedAlert';
import * as Haptics from 'expo-haptics';
import { Ionicons } from '@expo/vector-icons';
import { ExpoSpeechRecognitionModule, useSpeechRecognitionEvent } from 'expo-speech-recognition';
import { requestVoicePermissions, parseWorkoutVoice, ParsedWorkoutVoice } from '../lib/voiceWorkout';
import { Spacing, FontSize, BorderRadius, ColorPalette } from '../theme';
import { useThemeColors } from '../themeContext';

interface Props {
  onParsed: (result: ParsedWorkoutVoice) => void;
}

export default function VoiceLogButton({ onParsed }: Props) {
  const Colors = useThemeColors();
  const styles = React.useMemo(() => makeStyles(Colors), [Colors]);
  const [listening, setListening] = useState(false);
  const [transcript, setTranscript] = useState('');
  const [parsing, setParsing] = useState(false);
  // 'end' fires from a native event, not from our own code, so it needs a
  // ref (not just the `transcript` state) to reliably read the latest heard
  // text rather than whatever was captured in a stale closure.
  const transcriptRef = useRef('');
  // With continuous:true, each pause in speech finalizes the CURRENT
  // utterance and the next 'result' event starts counting from zero again —
  // reading only e.results[0].transcript on every event was overwriting
  // (not appending), so anything said before a pause got silently dropped.
  // This tracks everything already finalized so later utterances append
  // instead of replacing.
  const finalizedRef = useRef('');
  const abortRef = useRef<AbortController | null>(null);

  const finalize = async () => {
    const heard = transcriptRef.current;
    if (!heard.trim()) return;
    setParsing(true);
    const controller = new AbortController();
    abortRef.current = controller;
    const result = await parseWorkoutVoice(heard, controller.signal);
    const wasCancelled = controller.signal.aborted;
    abortRef.current = null;
    setParsing(false);
    if (wasCancelled) return; // user hit cancel — stay quiet, don't show a failure alert
    if (!result) {
      showAlert(
        'Could not parse that',
        `Heard: "${heard}"\n\nTry again, e.g. "bench press 3 sets of 20, 25, 30 kg, each 8 reps, with 8, 8.5, 9 rpe".`
      );
      return;
    }
    onParsed(result);
    setTranscript('');
    transcriptRef.current = '';
    finalizedRef.current = '';
  };

  const cancelParsing = () => {
    // Actually aborts the in-flight Gemini request — no point burning the
    // API call just to throw its answer away once the user's already
    // decided to re-record.
    abortRef.current?.abort();
    setParsing(false);
    setTranscript('');
    transcriptRef.current = '';
    finalizedRef.current = '';
  };

  useSpeechRecognitionEvent('result', (e) => {
    const t = e.results?.[0]?.transcript;
    if (!t) return;
    if (e.isFinal) {
      // This utterance is done — fold it permanently into the accumulator
      // so the next (post-pause) utterance appends after it instead of
      // starting over.
      finalizedRef.current = finalizedRef.current ? `${finalizedRef.current} ${t}` : t;
      setTranscript(finalizedRef.current);
      transcriptRef.current = finalizedRef.current;
    } else {
      // Still-in-progress utterance — show it live appended after whatever's
      // already finalized, but don't commit it until it finalizes (or the
      // session ends) in case the recognizer still revises it.
      const live = finalizedRef.current ? `${finalizedRef.current} ${t}` : t;
      setTranscript(live);
      transcriptRef.current = live;
    }
  });

  // This is the ONE place parsing happens — whether the session ended
  // because the user tapped stop, or because the recognizer itself decided
  // to end it. Previously parsing only ran from the manual tap handler,
  // which raced against the native auto-stop (continuous: false) and
  // usually lost, so most recordings never got parsed at all.
  useSpeechRecognitionEvent('end', () => {
    setListening(false);
    finalize();
  });

  useSpeechRecognitionEvent('error', () => {
    setListening(false);
  });

  const start = async () => {
    const granted = await requestVoicePermissions();
    if (!granted) {
      showAlert('Microphone needed', 'Allow microphone + speech recognition access to log workouts by voice.');
      return;
    }
    setTranscript('');
    transcriptRef.current = '';
    finalizedRef.current = '';
    setListening(true);
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    // continuous: true — keeps listening through natural pauses (e.g.
    // between "3 sets" and "of 20, 30, 40 kg") instead of ending the
    // session at the very first silence, which was cutting people off
    // mid-sentence before they finished. Since it no longer auto-stops
    // quickly, the "tap again when done" hint below matters more now.
    ExpoSpeechRecognitionModule.start({ lang: 'en-US', interimResults: true, continuous: true });
  };

  const stop = () => {
    // Parsing runs from the 'end' event this triggers, not from here.
    ExpoSpeechRecognitionModule.stop();
  };

  return (
    <View>
      {listening && (
        <View style={styles.tipBubble}>
          <Text style={styles.tipText}>Tap the mic again when you're done — don't wait for it to auto-stop.</Text>
        </View>
      )}
      <View style={styles.container}>
        <TouchableOpacity
          style={[styles.micBtn, listening && styles.micBtnActive]}
          onPress={listening ? stop : start}
          disabled={parsing}
        >
          {parsing ? (
            <Text style={styles.micBtnText}>…</Text>
          ) : listening ? (
            <Ionicons name="stop" size={18} color="#FFFFFF" />
          ) : (
            <Ionicons name="mic-outline" size={20} color={Colors.accent} />
          )}
        </TouchableOpacity>
        <View style={{ flex: 1 }}>
          <Text style={styles.label}>{listening ? 'Listening — tap to stop' : parsing ? 'Parsing…' : 'Voice Log'}</Text>
          {!!transcript && <Text style={styles.transcript} numberOfLines={2}>{transcript}</Text>}
          {!listening && !transcript && !parsing && (
            <Text style={styles.hint}>e.g. "bench press 3 sets of 20, 25, 30 kg, each 8 reps, with 8, 8.5, 9 rpe"</Text>
          )}
        </View>
        {parsing && (
          <TouchableOpacity onPress={cancelParsing} style={styles.cancelBtn}>
            <Ionicons name="close" size={16} color={Colors.textSecondary} />
          </TouchableOpacity>
        )}
      </View>
    </View>
  );
}

const makeStyles = (Colors: ColorPalette) => StyleSheet.create({
  container: {
    flexDirection: 'row', alignItems: 'center', gap: Spacing.md,
    backgroundColor: Colors.surface, borderRadius: BorderRadius.lg,
    padding: Spacing.md, borderWidth: 1, borderColor: Colors.border, marginBottom: Spacing.md,
  },
  tipBubble: {
    backgroundColor: Colors.accentDim, borderRadius: BorderRadius.md,
    padding: Spacing.sm, marginBottom: Spacing.sm,
    borderWidth: 1, borderColor: Colors.accentGlow,
  },
  tipText: { color: Colors.accentLight, fontSize: 11, lineHeight: 15, fontWeight: '600' },
  micBtn: {
    width: 44, height: 44, borderRadius: 22, backgroundColor: Colors.accentDim,
    borderWidth: 1, borderColor: Colors.accent, alignItems: 'center', justifyContent: 'center',
  },
  micBtnActive: { backgroundColor: Colors.danger, borderColor: Colors.danger },
  micBtnText: { fontSize: 18 },
  label: { color: Colors.text, fontSize: FontSize.sm, fontWeight: '800' },
  transcript: { color: Colors.textSecondary, fontSize: FontSize.xs, marginTop: 2, fontWeight: '600' },
  hint: { color: Colors.textMuted, fontSize: 11, marginTop: 2, fontWeight: '600' },
  cancelBtn: {
    width: 28, height: 28, borderRadius: 14, backgroundColor: Colors.surfaceElevated,
    alignItems: 'center', justifyContent: 'center',
  },
});
