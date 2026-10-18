// Only ever reached via a lazy `require()` from gym.tsx (never a static
// import anywhere) — this file statically imports expo-speech-recognition
// and calls its hook, which is only safe to do once we already know the
// native module exists (checked by isVoiceRecognitionSupported before this
// component is ever mounted). See voiceWorkout.ts for why.
import React, { useState } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, Alert } from 'react-native';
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

  useSpeechRecognitionEvent('result', (e) => {
    const t = e.results?.[0]?.transcript;
    if (t) setTranscript(t);
  });

  useSpeechRecognitionEvent('end', () => {
    setListening(false);
  });

  useSpeechRecognitionEvent('error', () => {
    setListening(false);
  });

  const start = async () => {
    const granted = await requestVoicePermissions();
    if (!granted) {
      Alert.alert('Microphone needed', 'Allow microphone + speech recognition access to log workouts by voice.');
      return;
    }
    setTranscript('');
    setListening(true);
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    ExpoSpeechRecognitionModule.start({ lang: 'en-US', interimResults: true, continuous: false });
  };

  const stopAndParse = async () => {
    ExpoSpeechRecognitionModule.stop();
    setListening(false);
    if (!transcript.trim()) return;
    setParsing(true);
    const result = await parseWorkoutVoice(transcript);
    setParsing(false);
    if (!result) {
      Alert.alert(
        'Could not parse that',
        `Heard: "${transcript}"\n\nTry again, e.g. "bench press 3 sets of 20, 30, 40 kg with very high intensity".`
      );
      return;
    }
    onParsed(result);
    setTranscript('');
  };

  return (
    <View style={styles.container}>
      <TouchableOpacity
        style={[styles.micBtn, listening && styles.micBtnActive]}
        onPress={listening ? stopAndParse : start}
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
          <Text style={styles.hint}>e.g. "bench press 3 sets of 20, 30, 40 kg, very high intensity"</Text>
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
  micBtn: {
    width: 44, height: 44, borderRadius: 22, backgroundColor: Colors.accentDim,
    borderWidth: 1, borderColor: Colors.accent, alignItems: 'center', justifyContent: 'center',
  },
  micBtnActive: { backgroundColor: Colors.danger, borderColor: Colors.danger },
  micBtnText: { fontSize: 18 },
  label: { color: Colors.text, fontSize: FontSize.sm, fontWeight: '800' },
  transcript: { color: Colors.textSecondary, fontSize: FontSize.xs, marginTop: 2, fontWeight: '600' },
  hint: { color: Colors.textMuted, fontSize: 11, marginTop: 2, fontWeight: '600' },
});
