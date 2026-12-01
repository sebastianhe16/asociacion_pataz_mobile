import { MaterialCommunityIcons } from '@expo/vector-icons';
import {
  ActivityIndicator,
  Modal,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import {
  CameraView,
  useCameraPermissions,
  type BarcodeScanningResult,
} from 'expo-camera';
import { colors, spacing } from '../core/theme';

interface BarcodeScannerModalProps {
  visible: boolean;
  onClose: () => void;
  onCodeScanned: (data: string) => void;
}

/**
 * Lector de códigos con cámara para dispositivos móviles. En web se usa
 * la variante manual (BarcodeScannerModal.web).
 */
export function BarcodeScannerModal({ visible, onClose, onCodeScanned }: BarcodeScannerModalProps) {
  const [permission, requestPermission] = useCameraPermissions();

  return (
    <Modal
      visible={visible}
      animationType="slide"
      presentationStyle="fullScreen"
      onRequestClose={onClose}
    >
      <SafeAreaView style={styles.scannerSafeArea}>
        <View style={styles.scannerHeader}>
          <View>
            <Text style={styles.eyebrow}>IDENTIFICACIÓN DE INSUMOS</Text>
            <Text style={styles.scannerTitle}>Escanear código</Text>
          </View>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Cerrar escáner"
            onPress={onClose}
            style={styles.scannerClose}
          >
            <MaterialCommunityIcons name="close" size={22} color={colors.text} />
          </Pressable>
        </View>
        <View style={styles.cameraFrame}>
          {permission?.granted ? (
            <>
              <CameraView
                style={styles.camera}
                facing="back"
                barcodeScannerSettings={{
                  barcodeTypes: ['qr', 'ean13', 'ean8', 'code128', 'code39'],
                }}
                onBarcodeScanned={({ data }: BarcodeScanningResult) => onCodeScanned(data)}
              />
              <View pointerEvents="none" style={styles.scanTarget}>
                <View style={styles.scanCornerTopLeft} />
                <View style={styles.scanCornerTopRight} />
                <View style={styles.scanCornerBottomLeft} />
                <View style={styles.scanCornerBottomRight} />
              </View>
            </>
          ) : permission ? (
            <View style={styles.permissionContent}>
              <MaterialCommunityIcons name="camera-lock-outline" size={42} color={colors.primary} />
              <Text style={styles.permissionTitle}>Permiso de cámara requerido</Text>
              <Text style={styles.permissionCopy}>
                Autoriza el acceso para leer códigos QR o de barras de los insumos.
              </Text>
              {permission.canAskAgain && (
                <Pressable
                  accessibilityRole="button"
                  onPress={requestPermission}
                  style={styles.permissionButton}
                >
                  <Text style={styles.permissionButtonText}>Permitir acceso a cámara</Text>
                </Pressable>
              )}
            </View>
          ) : (
            <View style={styles.permissionContent}>
              <ActivityIndicator size="large" color={colors.primary} />
              <Text style={styles.permissionCopy}>Verificando permisos de cámara…</Text>
            </View>
          )}
        </View>
        <View style={styles.scannerFooter}>
          <MaterialCommunityIcons name="barcode-scan" size={20} color={colors.primary} />
          <Text style={styles.scannerFooterText}>
            Centra el código dentro del marco. También se aceptan códigos de barras compatibles.
          </Text>
        </View>
      </SafeAreaView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  scannerSafeArea: {
    flex: 1,
    padding: spacing.md,
    backgroundColor: colors.background,
  },
  eyebrow: {
    color: colors.primary,
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 1,
  },
  scannerHeader: {
    minHeight: 54,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: spacing.md,
  },
  scannerTitle: {
    color: colors.text,
    fontSize: 20,
    fontWeight: '800',
    marginTop: 3,
  },
  scannerClose: {
    width: 42,
    height: 42,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 21,
    backgroundColor: colors.surface,
  },
  cameraFrame: {
    flex: 1,
    minHeight: 300,
    overflow: 'hidden',
    borderRadius: 18,
    backgroundColor: '#13241B',
  },
  camera: { flex: 1 },
  scanTarget: {
    position: 'absolute',
    top: '30%',
    left: '12%',
    right: '12%',
    height: 170,
  },
  scanCornerTopLeft: {
    position: 'absolute',
    top: 0,
    left: 0,
    width: 34,
    height: 34,
    borderTopWidth: 4,
    borderLeftWidth: 4,
    borderColor: '#FFFFFF',
    borderTopLeftRadius: 10,
  },
  scanCornerTopRight: {
    position: 'absolute',
    top: 0,
    right: 0,
    width: 34,
    height: 34,
    borderTopWidth: 4,
    borderRightWidth: 4,
    borderColor: '#FFFFFF',
    borderTopRightRadius: 10,
  },
  scanCornerBottomLeft: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    width: 34,
    height: 34,
    borderBottomWidth: 4,
    borderLeftWidth: 4,
    borderColor: '#FFFFFF',
    borderBottomLeftRadius: 10,
  },
  scanCornerBottomRight: {
    position: 'absolute',
    bottom: 0,
    right: 0,
    width: 34,
    height: 34,
    borderBottomWidth: 4,
    borderRightWidth: 4,
    borderColor: '#FFFFFF',
    borderBottomRightRadius: 10,
  },
  permissionContent: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.sm,
    padding: spacing.lg,
    backgroundColor: colors.surface,
  },
  permissionTitle: {
    color: colors.text,
    fontSize: 16,
    fontWeight: '800',
    textAlign: 'center',
  },
  permissionCopy: {
    color: colors.textSecondary,
    fontSize: 13,
    textAlign: 'center',
    lineHeight: 19,
  },
  permissionButton: {
    minHeight: 46,
    justifyContent: 'center',
    paddingHorizontal: spacing.md,
    borderRadius: 11,
    backgroundColor: colors.primary,
    marginTop: spacing.sm,
  },
  permissionButtonText: {
    color: colors.onPrimary,
    fontSize: 13,
    fontWeight: '700',
  },
  scannerFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingVertical: spacing.md,
  },
  scannerFooterText: {
    flex: 1,
    color: colors.textSecondary,
    fontSize: 12,
    lineHeight: 17,
  },
});
