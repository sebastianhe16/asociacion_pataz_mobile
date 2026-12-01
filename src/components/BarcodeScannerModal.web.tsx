import { MaterialCommunityIcons } from '@expo/vector-icons';
import { useState } from 'react';
import {
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { colors, layout, spacing } from '../core/theme';
import { useResponsiveLayout } from '../core/responsive';

interface BarcodeScannerModalProps {
  visible: boolean;
  onClose: () => void;
  onCodeScanned: (data: string) => void;
}

/**
 * Variante web del lector de códigos. Como la cámara nativa no está
 * disponible en el navegador, se ingresa el código del insumo de forma
 * manual con el mismo flujo de resultados que el escáner.
 */
export function BarcodeScannerModal({ visible, onClose, onCodeScanned }: BarcodeScannerModalProps) {
  const [code, setCode] = useState('');
  const [error, setError] = useState<string | null>(null);
  const { isDesktop } = useResponsiveLayout();

  const submit = () => {
    const trimmed = code.trim();
    if (!trimmed) {
      setError('Ingresa el código del insumo, por ejemplo AG-PAPA-325.');
      return;
    }
    setCode('');
    setError(null);
    onCodeScanned(trimmed);
  };

  return (
    <Modal
      visible={visible}
      animationType="slide"
      transparent
      onRequestClose={onClose}
    >
      <View style={styles.backdrop}>
        <View style={[styles.card, isDesktop && styles.cardDesktop]}>
          <View style={styles.header}>
            <View style={styles.headerCopy}>
              <Text style={styles.eyebrow}>IDENTIFICACIÓN DE INSUMOS</Text>
              <Text style={styles.title}>Ingresar código</Text>
            </View>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Cerrar"
              onPress={onClose}
              style={styles.close}
            >
              <MaterialCommunityIcons name="close" size={22} color={colors.text} />
            </Pressable>
          </View>

          <Text style={styles.description}>
            El lector de cámara no está disponible en el navegador. Escribe el
            código QR o de barras impreso en la etiqueta del insumo.
          </Text>

          <TextInput
            accessibilityLabel="Código del insumo"
            autoCapitalize="characters"
            autoCorrect={false}
            value={code}
            onChangeText={(value) => {
              setCode(value);
              setError(null);
            }}
            onSubmitEditing={submit}
            placeholder="AG-PAPA-325"
            placeholderTextColor="#8A9690"
            style={styles.input}
          />
          {error && <Text style={styles.error}>{error}</Text>}

          <Pressable
            accessibilityRole="button"
            onPress={submit}
            style={({ pressed }) => [styles.button, pressed && styles.buttonPressed]}
          >
            <MaterialCommunityIcons name="barcode-scan" size={20} color={colors.onPrimary} />
            <Text style={styles.buttonText}>Buscar insumo</Text>
          </Pressable>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: spacing.lg,
    backgroundColor: 'rgba(12, 20, 16, 0.55)',
  },
  card: {
    width: '100%',
    maxWidth: 460,
    padding: spacing.md,
    borderRadius: 18,
    gap: spacing.sm,
    backgroundColor: colors.surface,
  },
  cardDesktop: {
    maxWidth: Platform.OS === 'web' ? layout.modalMaxWidth : 460,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  headerCopy: { flex: 1, gap: 3 },
  eyebrow: {
    color: colors.primary,
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 1,
  },
  title: {
    color: colors.text,
    fontSize: 20,
    fontWeight: '800',
  },
  close: {
    width: 42,
    height: 42,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 21,
    backgroundColor: colors.background,
  },
  description: {
    color: colors.textSecondary,
    fontSize: 12,
    lineHeight: 18,
  },
  input: {
    minHeight: 50,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 12,
    paddingHorizontal: spacing.sm,
    color: colors.text,
    fontSize: 14,
    fontWeight: '700',
    backgroundColor: '#FCFDFC',
  },
  error: {
    color: colors.error,
    fontSize: 11,
  },
  button: {
    minHeight: 48,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.sm,
    borderRadius: 12,
    backgroundColor: colors.primary,
  },
  buttonPressed: { opacity: 0.85 },
  buttonText: {
    color: colors.onPrimary,
    fontSize: 14,
    fontWeight: '800',
  },
});
