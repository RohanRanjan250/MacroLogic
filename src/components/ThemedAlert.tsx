// Drop-in replacement for React Native's Alert.alert — same call signature
// (showAlert(title, message, buttons)) — except it renders as a themed modal
// matching the app's own design instead of the native OS dialog (which
// looked jarringly out of place: plain white Android Material style,
// ignoring dark mode and the rest of the app's monochrome styling).
// Mount <ThemedAlertHost /> once near the root (see app/_layout.tsx); every
// other file just imports showAlert and calls it like Alert.alert.
import React, { useEffect, useState } from 'react';
import { Modal, View, Text, StyleSheet, TouchableOpacity } from 'react-native';
import { BorderRadius, FontSize, Spacing, ColorPalette } from '../theme';
import { useThemeColors } from '../themeContext';

export interface ThemedAlertButton {
  text: string;
  onPress?: () => void;
  style?: 'default' | 'cancel' | 'destructive';
}

interface AlertState {
  visible: boolean;
  title: string;
  message?: string;
  buttons: ThemedAlertButton[];
}

type Listener = (state: AlertState) => void;
let listener: Listener | null = null;

const HIDDEN_STATE: AlertState = { visible: false, title: '', message: undefined, buttons: [] };

/** Same shape as Alert.alert(title, message?, buttons?) — use exactly the same way. */
export function showAlert(title: string, message?: string, buttons?: ThemedAlertButton[]) {
  const finalButtons = buttons && buttons.length > 0 ? buttons : [{ text: 'OK' }];
  listener?.({ visible: true, title, message, buttons: finalButtons });
}

export function ThemedAlertHost() {
  const Colors = useThemeColors();
  const styles = React.useMemo(() => makeStyles(Colors), [Colors]);
  const [state, setState] = useState<AlertState>(HIDDEN_STATE);

  useEffect(() => {
    listener = setState;
    return () => { listener = null; };
  }, []);

  const close = () => setState(HIDDEN_STATE);
  const handlePress = (btn: ThemedAlertButton) => {
    close();
    btn.onPress?.();
  };

  return (
    <Modal visible={state.visible} transparent animationType="fade" onRequestClose={close}>
      <View style={styles.overlay}>
        <View style={styles.card}>
          <Text style={styles.title}>{state.title}</Text>
          {!!state.message && <Text style={styles.message}>{state.message}</Text>}
          <View style={styles.actions}>
            {state.buttons.map((btn, i) => (
              <TouchableOpacity key={i} onPress={() => handlePress(btn)} style={styles.btn}>
                <Text style={[
                  styles.btnText,
                  btn.style === 'destructive' && { color: Colors.danger },
                  btn.style === 'cancel' && { color: Colors.textSecondary, fontWeight: '600' },
                ]}>{btn.text}</Text>
              </TouchableOpacity>
            ))}
          </View>
        </View>
      </View>
    </Modal>
  );
}

const makeStyles = (Colors: ColorPalette) => StyleSheet.create({
  overlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.5)', alignItems: 'center', justifyContent: 'center', padding: Spacing.xl },
  card: {
    backgroundColor: Colors.surfaceElevated, borderRadius: BorderRadius.lg,
    padding: Spacing.lg, width: '100%', maxWidth: 340,
    borderWidth: 1, borderColor: Colors.cardBorder,
  },
  title: { color: Colors.text, fontSize: FontSize.md, fontWeight: '800', marginBottom: 6 },
  message: { color: Colors.textSecondary, fontSize: FontSize.sm, lineHeight: 20, marginBottom: Spacing.md },
  actions: { flexDirection: 'row', justifyContent: 'flex-end', gap: Spacing.lg, marginTop: Spacing.sm },
  btn: { paddingVertical: 6 },
  btnText: { color: Colors.accent, fontSize: FontSize.sm, fontWeight: '700' },
});
