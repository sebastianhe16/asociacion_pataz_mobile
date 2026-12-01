import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Image,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import * as Location from 'expo-location';
import * as ImagePicker from 'expo-image-picker';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { SafeAreaView } from 'react-native-safe-area-context';
import type {
  EstadoEnvio,
  HitoTracking,
  MotivoDiferenciaEntrega,
  WarehouseMovementRecord,
} from '../core/types';
import { colors, spacing, layout } from '../core/theme';
import { useResponsiveLayout } from '../core/responsive';
import { InfoBanner, StepIndicator } from '../components/StepIndicator';
import SignaturePad from '../components/SignaturePad';
import {
  advanceShipmentTracking,
  type DeliveryVerificationInput,
  getWarehouseMovementDetails,
} from '../database/db';
import { persistEvidencePhoto } from '../services/warehouse/evidencePhotoService';
import { useAuth } from '../services/auth/AuthProvider';
import { useNetworkStatus } from '../services/sync/NetworkProvider';
import { useSyncStatus } from '../services/sync/SyncProvider';

const STEPS: { estado: EstadoEnvio; titulo: string; icon: keyof typeof MaterialCommunityIcons.glyphMap }[] = [
  { estado: 'REGISTRADO_ALMACEN', titulo: 'Registrado en Almacén', icon: 'warehouse' },
  { estado: 'EN_TRANSITO', titulo: 'En Tránsito', icon: 'truck-fast-outline' },
  { estado: 'EN_PUNTO_ENTREGA', titulo: 'En Punto de Entrega', icon: 'map-marker-check-outline' },
  { estado: 'ENTREGADO', titulo: 'Entregado', icon: 'check-decagram-outline' },
];
const DELIVERY_REASONS: MotivoDiferenciaEntrega[] = [
  'Daño en ruta / clima',
  'Entrega parcial / fraccionada',
  'Merma operativa',
  'Extravío en tránsito',
  'Otro',
];

interface TrackingEnvioModalProps {
  visible: boolean;
  movement: WarehouseMovementRecord | null;
  onClose: () => void;
  onUpdated?: (movement: WarehouseMovementRecord) => void;
}

function parseHistory(value: string | null): HitoTracking[] {
  if (!value) {
    return [];
  }
  const parsed: unknown = JSON.parse(value);
  if (!Array.isArray(parsed)) {
    throw new Error('El historial de seguimiento no tiene un formato válido.');
  }
  return parsed.filter((entry: unknown): entry is HitoTracking => {
    if (typeof entry !== 'object' || entry === null) {
      return false;
    }
    const milestone = entry as Record<string, unknown>;
    return typeof milestone.estado === 'string'
      && STEPS.some((step) => step.estado === milestone.estado)
      && typeof milestone.titulo === 'string'
      && typeof milestone.descripcion === 'string'
      && typeof milestone.fechaHora === 'string'
      && typeof milestone.responsable === 'string';
  });
}

function formatDate(value: string): string {
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? value
    : date.toLocaleString('es-PE', {
      day: '2-digit',
      month: 'long',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
}

function QuantityColumn({ label, value, unit }: { label: string; value: number | string; unit: string }) {
    return (
      <View style={styles.quantityColumn}>
        <Text style={styles.quantityLabel}>{label}</Text>
        <Text style={styles.quantityValue}>{value}</Text>
        <Text style={styles.quantityUnit}>{unit}</Text>
      </View>
    );
}

export default function TrackingEnvioModal({
  visible,
  movement,
  onClose,
  onUpdated,
}: TrackingEnvioModalProps) {
  const { isDesktop } = useResponsiveLayout();
  const { user } = useAuth();
  const { isOnline } = useNetworkStatus();
  const { synchronize } = useSyncStatus();
  const [currentMovement, setCurrentMovement] = useState<WarehouseMovementRecord | null>(movement);
  const [note, setNote] = useState('');
  const [receivedAmount, setReceivedAmount] = useState('');
  const [differenceReason, setDifferenceReason] = useState<MotivoDiferenciaEntrega | null>(null);
  const [deliveryObservation, setDeliveryObservation] = useState('');
  const [entregaLatitud, setEntregaLatitud] = useState<number | null>(null);
  const [entregaLongitud, setEntregaLongitud] = useState<number | null>(null);
  const [entregaFotoUri, setEntregaFotoUri] = useState<string | null>(null);
  const [entregaFirmaSvg, setEntregaFirmaSvg] = useState<string | null>(null);
  const [entregaReceptorNombre, setEntregaReceptorNombre] = useState('');
  const [entregaReceptorDni, setEntregaReceptorDni] = useState('');
  const [isCapturingGps, setIsCapturingGps] = useState(false);
  const [isHandlingPhoto, setIsHandlingPhoto] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [confirmationMessage, setConfirmationMessage] = useState<string | null>(null);
  const canAdvance = user?.roleKey === 'OPERARIO';
  const movementId = movement?.id;

  useEffect(() => {
    if (!visible || !movementId) {
      return;
    }
    let active = true;
    getWarehouseMovementDetails(movementId)
      .then((latest) => {
        if (active && latest) {
          setCurrentMovement(latest);
          setReceivedAmount(String(latest.cantidad));
          setDifferenceReason(null);
          setDeliveryObservation('');
          setError(null);
        }
      })
      .catch((cause: unknown) => {
        if (active) {
          setError(cause instanceof Error ? cause.message : 'No se pudo cargar el seguimiento.');
        }
      });
    return () => {
      active = false;
    };
  }, [movement, movementId, visible]);

  const parsedHistory = useMemo(() => {
    try {
      return {
        history: parseHistory(currentMovement?.historialTrackingJson ?? null),
        error: null,
      };
    } catch (cause: unknown) {
      return {
        history: [],
        error: cause instanceof Error ? cause.message : 'El historial no es válido.',
      };
    }
  }, [currentMovement?.historialTrackingJson]);
  const history = parsedHistory.history;
  const currentStep = STEPS.findIndex((step) => step.estado === currentMovement?.estadoEnvio);
  const nextStep = STEPS[currentStep + 1];
  const isFinalDelivery = nextStep?.estado === 'ENTREGADO';
  const receivedAmountValue = receivedAmount.trim() === '' ? Number.NaN : Number(receivedAmount);
  const isReceivedAmountValid = Number.isFinite(receivedAmountValue)
    && receivedAmountValue >= 0
    && (currentMovement === null || receivedAmountValue <= currentMovement.cantidad);
  const hasDeliveryDifference = isReceivedAmountValid
    && currentMovement !== null
    && receivedAmountValue < currentMovement.cantidad;

  const captureEntregaGps = useCallback(async () => {
    setIsCapturingGps(true);
    try {
      const permission = await Location.requestForegroundPermissionsAsync();
      if (!permission.granted) {
        if (Platform.OS === 'web') {
          setEntregaLatitud(-7.7852);
          setEntregaLongitud(-77.5905);
          return;
        }
        return;
      }
      const position = await Location.getCurrentPositionAsync({});
      setEntregaLatitud(position.coords.latitude);
      setEntregaLongitud(position.coords.longitude);
    } catch {
      if (Platform.OS === 'web') {
        setEntregaLatitud(-7.7852);
        setEntregaLongitud(-77.5905);
      }
    } finally {
      setIsCapturingGps(false);
    }
  }, []);

  const chooseEntregaFoto = useCallback(async () => {
    setIsHandlingPhoto(true);
    try {
      const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 0.65 });
      if (!result.canceled) {
        const asset = result.assets[0];
        setEntregaFotoUri(await persistEvidencePhoto(asset.uri, asset.fileName));
      }
    } catch {
      // silently ignore
    } finally {
      setIsHandlingPhoto(false);
    }
  }, []);

  async function advanceTracking() {
    if (!currentMovement || !user) {
      setError('No se pudo identificar el envío o la sesión actual.');
      return;
    }
    setIsSaving(true);
    setError(null);
    try {
      const delivery: DeliveryVerificationInput | undefined = isFinalDelivery
        ? {
          cantidadEntregada: receivedAmountValue,
          motivoDiferencia: hasDeliveryDifference ? differenceReason : null,
          observacionEntrega: hasDeliveryDifference ? deliveryObservation.trim() : null,
          entregaLatitud,
          entregaLongitud,
          entregaFotoUri,
          entregaFirmaSvgPaths: entregaFirmaSvg,
          entregaReceptorNombre,
          entregaReceptorDni,
        }
        : undefined;
      const updated = await advanceShipmentTracking(currentMovement.id, note, user, delivery);
      setCurrentMovement(updated);
      setNote('');
      const syncResult = isOnline ? await synchronize() : null;
      const latest = await getWarehouseMovementDetails(updated.id);
      const finalMovement = latest ?? updated;
      setCurrentMovement(finalMovement);
      setConfirmationMessage(syncResult !== null && syncResult.remainingCount === 0
        ? 'Etapa actualizada y sincronizada con SISGEAP.'
        : 'Etapa actualizada en el dispositivo; queda pendiente de sincronización.');
      onUpdated?.(finalMovement);
    } catch (cause: unknown) {
      setError(cause instanceof Error ? cause.message : 'No se pudo actualizar el seguimiento.');
    } finally {
      setIsSaving(false);
    }
  }

  return (
    <Modal
      visible={visible}
      animationType="slide"
      presentationStyle="pageSheet"
      onRequestClose={onClose}
    >
      <SafeAreaView style={styles.safeArea}>
        <View style={styles.header}>
          <View style={styles.headerIcon}>
            <MaterialCommunityIcons name="truck-fast-outline" size={22} color={colors.primary} />
          </View>
          <View style={styles.headerCopy}>
            <Text style={styles.eyebrow}>SEGUIMIENTO DE ENVÍO</Text>
            <Text style={styles.title}>{currentMovement?.codigoEnvio ?? 'Envío'}</Text>
          </View>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Cerrar seguimiento"
            onPress={onClose}
            style={styles.closeButton}
          >
            <MaterialCommunityIcons name="close" size={21} color={colors.text} />
          </Pressable>
        </View>

        <ScrollView
          contentContainerStyle={[styles.content, isDesktop && styles.contentDesktop]}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          {currentMovement ? (
            <>
              <StepIndicator
                steps={['Almacén', 'En Ruta', 'En Destino', 'Entregado']}
                currentStep={Math.max(currentStep, 0)}
              />
              {confirmationMessage && (
                <InfoBanner
                  message={confirmationMessage}
                  tone={confirmationMessage.includes('sincronizada') ? 'success' : 'warning'}
                  icon="check-circle-outline"
                />
              )}
              <View style={styles.summaryCard}>
                <View style={styles.summaryRow}>
                  <MaterialCommunityIcons name="warehouse" size={18} color={colors.primary} />
                  <View style={styles.summaryCopy}>
                    <Text style={styles.summaryLabel}>SEDE DE ORIGEN</Text>
                    <Text style={styles.summaryValue}>{currentMovement.almacenNombre}</Text>
                  </View>
                </View>
                <View style={styles.summaryDivider} />
                <View style={styles.summaryRow}>
                  <MaterialCommunityIcons name="map-marker-outline" size={18} color={colors.primary} />
                  <View style={styles.summaryCopy}>
                    <Text style={styles.summaryLabel}>DESTINO</Text>
                    <Text style={styles.summaryValue}>{currentMovement.destinoCaserio ?? 'Sin destino indicado'}</Text>
                  </View>
                </View>
                <View style={styles.parcelDetail}>
                  <Text style={styles.parcelName}>{currentMovement.insumoNombre}</Text>
                  <Text style={styles.parcelQuantity}>
                    {currentMovement.cantidad} {currentMovement.insumoUnidad} · {currentMovement.insumoCodigo}
                  </Text>
                </View>
              </View>

              {currentMovement.estadoEnvio === 'ENTREGADO' && (
                <View style={[
                  styles.deliveryVerificationCard,
                  currentMovement.estadoConformidadEntrega === 'COMPLETA'
                    ? styles.deliveryCompleteCard
                    : currentMovement.estadoConformidadEntrega === 'PARCIAL_CON_OBSERVACION'
                      ? styles.deliveryPartialCard
                      : styles.deliveryPendingCard,
                ]}>
                  <View style={styles.deliveryVerificationHeader}>
                    <Text style={styles.sectionTitle}>Conformidad de Recepción en Destino</Text>
                    <Text style={[
                      styles.deliveryBadge,
                      currentMovement.estadoConformidadEntrega === 'COMPLETA'
                        ? styles.deliveryCompleteBadge
                        : currentMovement.estadoConformidadEntrega === 'PARCIAL_CON_OBSERVACION'
                          ? styles.deliveryPartialBadge
                          : styles.deliveryPendingBadge,
                    ]}>
                      {currentMovement.estadoConformidadEntrega === 'COMPLETA'
                        ? 'Entrega Completa'
                        : currentMovement.estadoConformidadEntrega === 'PARCIAL_CON_OBSERVACION'
                          ? 'Entrega Parcial / Con Incidencia'
                          : 'Pendiente de verificación'}
                    </Text>
                  </View>
                  <View style={styles.quantityComparison}>
                    <QuantityColumn label="Despachado" value={currentMovement.cantidad} unit={currentMovement.insumoUnidad} />
                    <QuantityColumn
                      label="Recibido"
                      value={currentMovement.cantidadEntregada ?? '—'}
                      unit={currentMovement.insumoUnidad}
                    />
                    <QuantityColumn
                      label="Diferencia"
                      value={currentMovement.estadoConformidadEntrega === 'PENDIENTE'
                        ? '—'
                        : currentMovement.diferenciaEntrega}
                      unit={currentMovement.insumoUnidad}
                    />
                  </View>
                  {currentMovement.estadoConformidadEntrega === 'PENDIENTE' && (
                    <Text style={styles.deliveryIncidentText}>
                      Este envío no tiene una verificación final de recepción registrada.
                    </Text>
                  )}
                  {currentMovement.estadoConformidadEntrega === 'PARCIAL_CON_OBSERVACION' && (
                    <View style={styles.deliveryIncident}>
                      <Text style={styles.deliveryIncidentText}>
                        Motivo: {currentMovement.motivoDiferencia ?? 'No indicado'}
                      </Text>
                      <Text style={styles.deliveryIncidentText}>
                        Observación: {currentMovement.observacionEntrega ?? 'No registrada'}
                      </Text>
                    </View>
                  )}
                </View>
              )}

              <View style={styles.statusBanner}>
                <View style={styles.statusPulse}>
                  <MaterialCommunityIcons
                    name={STEPS[Math.max(currentStep, 0)]?.icon ?? 'package-variant'}
                    size={19}
                    color={colors.primary}
                  />
                </View>
                <View style={styles.statusCopy}>
                  <Text style={styles.statusLabel}>ESTADO ACTUAL</Text>
                  <Text style={styles.statusTitle}>
                    {STEPS[Math.max(currentStep, 0)]?.titulo ?? 'Estado no disponible'}
                  </Text>
                </View>
              </View>

              <Text style={styles.sectionTitle}>Historial de seguimiento</Text>
              <View style={styles.timeline}>
                {STEPS.map((step, index) => {
                  const milestone = history.find((entry) => entry.estado === step.estado);
                  const completed = index <= currentStep;
                  const active = index === currentStep;
                  return (
                    <View key={step.estado} style={styles.timelineRow}>
                      <View style={styles.timelineRail}>
                        <View
                          style={[
                            styles.timelineDot,
                            completed && styles.timelineDotCompleted,
                            active && styles.timelineDotActive,
                          ]}
                        >
                          <MaterialCommunityIcons
                            name={completed ? 'check' : step.icon}
                            size={13}
                            color={completed ? colors.onPrimary : colors.textSecondary}
                          />
                        </View>
                        {index < STEPS.length - 1 && (
                          <View style={[styles.timelineLine, completed && styles.timelineLineCompleted]} />
                        )}
                      </View>
                      <View style={[styles.milestoneCard, !completed && styles.milestoneCardPending]}>
                        <Text style={[styles.milestoneTitle, !completed && styles.milestoneTitlePending]}>
                          {step.titulo}
                        </Text>
                        {milestone ? (
                          <>
                            <Text style={styles.milestoneDescription}>{milestone.descripcion}</Text>
                            <Text style={styles.milestoneDate}>{formatDate(milestone.fechaHora)}</Text>
                            <Text style={styles.milestoneResponsible}>Responsable: {milestone.responsable}</Text>
                          </>
                        ) : (
                          <Text style={styles.milestoneWaiting}>Etapa pendiente</Text>
                        )}
                      </View>
                    </View>
                  );
                })}
              </View>

              {nextStep && canAdvance && (
                <View style={styles.advanceSection}>
                  <Text style={styles.sectionTitle}>
                    {isFinalDelivery ? 'Verificación de Recepción en Destino' : 'Actualizar etapa'}
                  </Text>
                  {isFinalDelivery ? (
                    <View style={styles.receiptForm}>
                      <Text style={styles.receiptReference}>
                        Cantidad despachada de almacén: {currentMovement.cantidad} {currentMovement.insumoUnidad}
                      </Text>
                      <Text style={styles.fieldLabel}>Cantidad que llegó a destino</Text>
                      <TextInput
                        accessibilityLabel="Cantidad que llegó a destino"
                        value={receivedAmount}
                        onChangeText={setReceivedAmount}
                        placeholder="Cantidad recibida"
                        placeholderTextColor={colors.textSecondary}
                        style={styles.receivedInput}
                        keyboardType="decimal-pad"
                      />
                      {!isReceivedAmountValid && (
                        <Text style={styles.errorText}>
                          Ingresa un valor entre 0 y {currentMovement.cantidad}.
                        </Text>
                      )}
                      {isReceivedAmountValid && !hasDeliveryDifference && (
                        <Text style={styles.completeReceiptText}>
                          Recepción completa (100% conforme)
                        </Text>
                      )}
                      {hasDeliveryDifference && (
                        <View style={styles.partialReceiptPanel}>
                          <Text style={styles.partialReceiptTitle}>
                            Faltante detectado: {receivedAmountValue - currentMovement.cantidad} {currentMovement.insumoUnidad}
                          </Text>
                          <Text style={styles.fieldLabel}>Motivo de la diferencia</Text>
                          <View style={styles.reasonChips}>
                            {DELIVERY_REASONS.map((reason) => (
                              <Pressable
                                key={reason}
                                accessibilityRole="button"
                                accessibilityState={{ selected: differenceReason === reason }}
                                onPress={() => setDifferenceReason(reason)}
                                style={[
                                  styles.reasonChip,
                                  differenceReason === reason && styles.reasonChipSelected,
                                ]}
                              >
                                <Text style={[
                                  styles.reasonChipText,
                                  differenceReason === reason && styles.reasonChipTextSelected,
                                ]}>
                                  {reason}
                                </Text>
                              </Pressable>
                            ))}
                          </View>
                          <Text style={styles.fieldLabel}>Observación de trazabilidad</Text>
                          <TextInput
                            accessibilityLabel="Observación de trazabilidad"
                            value={deliveryObservation}
                            onChangeText={setDeliveryObservation}
                            placeholder="Describe la incidencia observada en destino"
                            placeholderTextColor={colors.textSecondary}
                            style={styles.noteInput}
                            multiline
                            maxLength={1000}
                            textAlignVertical="top"
                          />
                        </View>
                      )}

                      {/* Acta de Entrega (PDF 2): evidencia en destino */}
                      <View style={styles.entregaEvidenceSection}>
                        <Text style={styles.evidenceSectionTitle}>Acta de Entrega · Evidencia en destino</Text>

                        <Text style={styles.fieldLabel}>Responsable del proyecto / autoridad comunal *</Text>
                        <TextInput
                          accessibilityLabel="Nombre del responsable del proyecto"
                          value={entregaReceptorNombre}
                          onChangeText={setEntregaReceptorNombre}
                          placeholder="Nombre completo de quien recibe"
                          placeholderTextColor={colors.textSecondary}
                          style={styles.receivedInput}
                          autoCapitalize="words"
                        />

                        <Text style={styles.fieldLabel}>DNI del responsable *</Text>
                        <TextInput
                          accessibilityLabel="DNI del responsable del proyecto"
                          value={entregaReceptorDni}
                          onChangeText={(v) => setEntregaReceptorDni(v.replace(/\D/g, '').slice(0, 8))}
                          placeholder="8 dígitos"
                          placeholderTextColor={colors.textSecondary}
                          style={styles.receivedInput}
                          keyboardType="number-pad"
                          maxLength={8}
                        />

                        <Text style={styles.fieldLabel}>GPS de destino</Text>
                        <Pressable
                          accessibilityRole="button"
                          onPress={() => void captureEntregaGps()}
                          disabled={isCapturingGps}
                          style={({ pressed }) => [styles.gpsButton, pressed && { opacity: 0.8 }]}
                        >
                          {isCapturingGps ? (
                            <ActivityIndicator size="small" color={colors.primary} />
                          ) : (
                            <>
                              <MaterialCommunityIcons name="crosshairs-gps" size={17} color={colors.primary} />
                              <Text style={styles.gpsButtonText}>
                                {entregaLatitud !== null
                                  ? `${entregaLatitud.toFixed(5)}, ${entregaLongitud?.toFixed(5)}`
                                  : 'Capturar GPS de destino'}
                              </Text>
                            </>
                          )}
                        </Pressable>

                        <Text style={styles.fieldLabel}>Fotografía de recepción</Text>
                        <Pressable
                          accessibilityRole="button"
                          onPress={() => void chooseEntregaFoto()}
                          disabled={isHandlingPhoto}
                          style={({ pressed }) => [styles.gpsButton, pressed && { opacity: 0.8 }]}
                        >
                          {isHandlingPhoto ? (
                            <ActivityIndicator size="small" color={colors.primary} />
                          ) : (
                            <>
                              <MaterialCommunityIcons name="camera-outline" size={17} color={colors.primary} />
                              <Text style={styles.gpsButtonText}>
                                {entregaFotoUri ? 'Cambiar fotografía' : 'Adjuntar foto de recepción'}
                              </Text>
                            </>
                          )}
                        </Pressable>
                        {entregaFotoUri && (
                          <Image source={{ uri: entregaFotoUri }} style={styles.entregaPhoto} resizeMode="cover" />
                        )}

                        <Text style={styles.fieldLabel}>Firma del responsable *</Text>
                        <SignaturePad
                          value={entregaFirmaSvg}
                          onChange={(paths) => setEntregaFirmaSvg(paths)}
                        />
                      </View>
                    </View>
                  ) : (
                    <TextInput
                      accessibilityLabel="Nota de control de envío"
                      value={note}
                      onChangeText={setNote}
                      placeholder={`Nota para «${nextStep.titulo}»`}
                      placeholderTextColor={colors.textSecondary}
                      style={styles.noteInput}
                      multiline
                      maxLength={500}
                      textAlignVertical="top"
                    />
                  )}
                  <Pressable
                    accessibilityRole="button"
                    disabled={isSaving
                      || (isFinalDelivery && (
                        !isReceivedAmountValid
                        || !entregaReceptorNombre.trim()
                        || !/^\d{8}$/.test(entregaReceptorDni)
                        || !entregaFirmaSvg
                        || (hasDeliveryDifference && (!differenceReason || !deliveryObservation.trim()))
                      ))
                      || (!isFinalDelivery && !note.trim())}
                    onPress={() => void advanceTracking()}
                    style={[
                      styles.advanceButton,
                      (isSaving
                        || (isFinalDelivery && (
                          !isReceivedAmountValid
                          || (hasDeliveryDifference && (!differenceReason || !deliveryObservation.trim()))
                        ))
                        || (!isFinalDelivery && !note.trim())) && styles.disabledButton,
                    ]}
                  >
                    {isSaving ? (
                      <ActivityIndicator color={colors.onPrimary} />
                    ) : (
                      <>
                        <MaterialCommunityIcons name="arrow-right-circle-outline" size={19} color={colors.onPrimary} />
                        <Text style={styles.advanceButtonText}>
                          {currentStep === 0
                            ? 'Confirmar salida a ruta (En Tránsito)'
                            : currentStep === 1
                              ? 'Confirmar llegada a destino (En Punto de Entrega)'
                              : 'Confirmar entrega final en destino'}
                        </Text>
                      </>
                    )}
                  </Pressable>
                </View>
              )}
              {currentStep === STEPS.length - 1 && (
                <View style={styles.deliveredBanner}>
                  <MaterialCommunityIcons name="check-decagram" size={19} color={colors.online} />
                  <Text style={styles.deliveredText}>Entrega registrada</Text>
                </View>
              )}
              {!canAdvance && currentStep < STEPS.length - 1 && (
                <Text style={styles.accessNote}>
                  La actualización de etapas está disponible para Administración y Logística.
                </Text>
              )}
            </>
          ) : (
            <View style={styles.loading}>
              <Text style={styles.mutedText}>No se encontró el registro del envío.</Text>
            </View>
          )}
          {(error ?? parsedHistory.error) && (
            <Text accessibilityLiveRegion="polite" style={styles.errorText}>
              {error ?? parsedHistory.error}
            </Text>
          )}
        </ScrollView>
      </SafeAreaView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: colors.background },
  header: {
    minHeight: 72,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingHorizontal: spacing.md,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
    backgroundColor: colors.surface,
  },
  headerIcon: {
    width: 42,
    height: 42,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 13,
    backgroundColor: colors.primaryLight,
  },
  headerCopy: { flex: 1, gap: 3 },
  eyebrow: { color: colors.primary, fontSize: 9, fontWeight: '800', letterSpacing: 0.8 },
  title: { color: colors.text, fontSize: 18, fontWeight: '800' },
  closeButton: {
    width: 40,
    height: 40,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 20,
    backgroundColor: colors.background,
  },
  content: { padding: spacing.md, paddingBottom: spacing.xl, gap: spacing.md },
  loading: { minHeight: 120, alignItems: 'center', justifyContent: 'center', gap: spacing.sm },
  mutedText: { color: colors.textSecondary, fontSize: 12 },
  summaryCard: {
    padding: spacing.md,
    gap: spacing.sm,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 15,
    backgroundColor: colors.surface,
  },
  deliveryVerificationCard: {
    gap: spacing.sm,
    padding: spacing.md,
    borderWidth: 1,
    borderRadius: 14,
  },
  deliveryCompleteCard: { borderColor: '#B9DCC4', backgroundColor: '#F2FAF4' },
  deliveryPartialCard: { borderColor: '#E8C887', backgroundColor: '#FFF8EB' },
  deliveryPendingCard: { borderColor: colors.border, backgroundColor: colors.surface },
  deliveryVerificationHeader: { gap: spacing.xs },
  deliveryBadge: {
    alignSelf: 'flex-start',
    overflow: 'hidden',
    paddingHorizontal: 9,
    paddingVertical: 5,
    borderRadius: 12,
    fontSize: 10,
    fontWeight: '800',
  },
  deliveryCompleteBadge: { color: colors.online, backgroundColor: colors.accentLight },
  deliveryPartialBadge: { color: colors.offline, backgroundColor: colors.warningBackground },
  deliveryPendingBadge: { color: colors.textSecondary, backgroundColor: colors.background },
  quantityComparison: { flexDirection: 'row', gap: spacing.sm },
  quantityColumn: {
    flex: 1,
    alignItems: 'center',
    gap: 3,
    padding: spacing.sm,
    borderRadius: 10,
    backgroundColor: colors.surface,
  },
  quantityLabel: { color: colors.textSecondary, fontSize: 9, fontWeight: '700' },
  quantityValue: { color: colors.primaryDark, fontSize: 16, fontWeight: '800' },
  quantityUnit: { color: colors.textSecondary, fontSize: 9 },
  deliveryIncident: { gap: 4, paddingTop: spacing.xs },
  deliveryIncidentText: { color: colors.text, fontSize: 11, lineHeight: 16 },
  summaryRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  summaryCopy: { flex: 1, gap: 2 },
  summaryLabel: { color: colors.textSecondary, fontSize: 8, fontWeight: '800', letterSpacing: 0.6 },
  summaryValue: { color: colors.text, fontSize: 12, fontWeight: '700' },
  summaryDivider: { height: StyleSheet.hairlineWidth, backgroundColor: colors.border },
  parcelDetail: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
    paddingTop: spacing.sm,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.border,
  },
  parcelName: { flex: 1, color: colors.textSecondary, fontSize: 11 },
  parcelQuantity: { color: colors.primary, fontSize: 10, fontWeight: '800' },
  statusBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    padding: 13,
    borderRadius: 14,
    backgroundColor: colors.primaryLight,
  },
  statusPulse: {
    width: 38,
    height: 38,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 12,
    backgroundColor: colors.surface,
  },
  statusCopy: { gap: 3 },
  statusLabel: { color: colors.primary, fontSize: 8, fontWeight: '800', letterSpacing: 0.7 },
  statusTitle: { color: colors.primaryDark, fontSize: 14, fontWeight: '800' },
  sectionTitle: { color: colors.text, fontSize: 14, fontWeight: '800' },
  timeline: { gap: 0 },
  timelineRow: { minHeight: 85, flexDirection: 'row', gap: 11 },
  timelineRail: { width: 27, alignItems: 'center' },
  timelineDot: {
    width: 25,
    height: 25,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 13,
    backgroundColor: colors.surface,
    zIndex: 1,
  },
  timelineDotCompleted: { borderColor: colors.online, backgroundColor: colors.online },
  timelineDotActive: { borderWidth: 3, borderColor: '#B9DCC4' },
  timelineLine: { width: 2, flex: 1, marginVertical: -1, backgroundColor: colors.border },
  timelineLineCompleted: { backgroundColor: colors.online },
  milestoneCard: {
    flex: 1,
    alignSelf: 'flex-start',
    gap: 4,
    marginBottom: 10,
    padding: 11,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 12,
    backgroundColor: colors.surface,
  },
  milestoneCardPending: { backgroundColor: '#F8F9F8' },
  milestoneTitle: { color: colors.text, fontSize: 11, fontWeight: '800' },
  milestoneTitlePending: { color: colors.textSecondary },
  milestoneDescription: { color: colors.textSecondary, fontSize: 10, lineHeight: 15 },
  milestoneDate: { color: colors.primary, fontSize: 9, fontWeight: '700' },
  milestoneResponsible: { color: colors.textSecondary, fontSize: 9 },
  milestoneWaiting: { color: colors.textSecondary, fontSize: 9 },
  advanceSection: { gap: spacing.sm, paddingTop: spacing.xs },
  receiptForm: { gap: spacing.sm },
  receiptReference: { color: colors.textSecondary, fontSize: 11, fontWeight: '700' },
  fieldLabel: { color: colors.textSecondary, fontSize: 10, fontWeight: '800' },
  receivedInput: {
    minHeight: 46,
    paddingHorizontal: spacing.md,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 11,
    color: colors.text,
    fontSize: 14,
    backgroundColor: colors.surface,
  },
  completeReceiptText: {
    padding: 10,
    borderRadius: 10,
    color: colors.online,
    fontSize: 11,
    fontWeight: '800',
    backgroundColor: colors.accentLight,
  },
  partialReceiptPanel: {
    gap: spacing.sm,
    padding: spacing.sm,
    borderRadius: 11,
    backgroundColor: colors.warningBackground,
  },
  partialReceiptTitle: { color: colors.error, fontSize: 12, fontWeight: '800' },
  reasonChips: { flexDirection: 'row', flexWrap: 'wrap', gap: 7 },
  reasonChip: {
    paddingHorizontal: 9,
    paddingVertical: 7,
    borderWidth: 1,
    borderColor: '#E8C887',
    borderRadius: 15,
    backgroundColor: colors.surface,
  },
  reasonChipSelected: { borderColor: colors.primary, backgroundColor: colors.primary },
  reasonChipText: { color: colors.text, fontSize: 9, fontWeight: '700' },
  reasonChipTextSelected: { color: colors.onPrimary },
  noteInput: {
    minHeight: 82,
    padding: 11,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 12,
    color: colors.text,
    fontSize: 12,
    backgroundColor: colors.surface,
  },
  advanceButton: {
    minHeight: 48,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
    paddingHorizontal: spacing.md,
    borderRadius: 12,
    backgroundColor: colors.primary,
  },
  advanceButtonText: { color: colors.onPrimary, fontSize: 12, fontWeight: '800' },
  disabledButton: { opacity: 0.7 },
  deliveredBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    padding: 12,
    borderRadius: 12,
    backgroundColor: colors.accentLight,
  },
  deliveredText: { color: colors.online, fontSize: 12, fontWeight: '800' },
  /* Evidencia del Acta de Entrega (PDF 2) */
  entregaEvidenceSection: {
    gap: 10,
    marginTop: 10,
    padding: 12,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: '#F7F9F8',
  },
  evidenceSectionTitle: {
    color: colors.primaryDark,
    fontSize: 12,
    fontWeight: '800',
    letterSpacing: 0.4,
  },
  gpsButton: {
    minHeight: 42,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  gpsButtonText: {
    color: colors.primary,
    fontSize: 11,
    fontWeight: '700',
  },
  entregaPhoto: {
    width: '100%',
    height: 130,
    borderRadius: 10,
    backgroundColor: colors.background,
  },
  accessNote: { color: colors.textSecondary, fontSize: 11, lineHeight: 16 },
  errorText: {
    padding: 10,
    borderRadius: 10,
    color: colors.error,
    fontSize: 11,
    backgroundColor: colors.dangerBackground,
  },
  contentDesktop: {
    width: '100%',
    maxWidth: layout.modalMaxWidth,
    alignSelf: 'center',
  },
});
