import { useCallback, useEffect, useState } from 'react';
import { useFocusEffect, useIsFocused } from '@react-navigation/native';
import * as ImagePicker from 'expo-image-picker';
import {
  ActivityIndicator,
  Image,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { SafeAreaView } from 'react-native-safe-area-context';
import { colors, spacing } from '../core/theme';
import { useResponsiveLayout } from '../core/responsive';
import { canConfirmAportes, canRegisterAportes } from '../core/permissions';
import type { AporteExterno , Almacen } from '../core/types';
import type { InventoryItem } from '../database/db';
import {
  confirmExternalContribution,
  getAllInventoryItems,
  getExternalContributions,
  getWarehouses,
  registerExternalContribution,
} from '../database/db';
import { persistEvidencePhoto } from '../services/warehouse/evidencePhotoService';
import SignaturePad from '../components/SignaturePad';
import { useAuth } from '../services/auth/AuthProvider';
import { useSyncStatus } from '../services/sync/SyncProvider';
import { useNetworkStatus } from '../services/sync/NetworkProvider';
import { InfoBanner } from '../components/StepIndicator';

const dateFmt = new Intl.DateTimeFormat('es-PE', { day: '2-digit', month: 'short', year: 'numeric' });

function formatDate(value: string | null): string {
  if (!value) return '—';
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? value : dateFmt.format(d);
}

/**
 * Módulo "Aportes de inversores externos".
 * ADMIN registra inversor, almacén destino, lote EN CAMINO y fecha estimada.
 * OPERARIO confirma recepción física con foto y firma del transportista.
 * Si cantidad_recibida < cantidad_esperada → ALMACENADO_PARCIAL + alerta.
 */
export default function AportesScreen() {
  const { user } = useAuth();
  const { isDesktop } = useResponsiveLayout();
  const { isOnline } = useNetworkStatus();
  const { refreshPendingCount, refreshTrigger, synchronize } = useSyncStatus();
  const isFocused = useIsFocused();
  const [aportes, setAportes] = useState<AporteExterno[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [registerOpen, setRegisterOpen] = useState(false);
  const [confirmTarget, setConfirmTarget] = useState<AporteExterno | null>(null);

  const isAdmin = canRegisterAportes(user?.roleKey);
  const isOperario = canConfirmAportes(user?.roleKey);

  const loadAportes = useCallback(async (isActive: () => boolean = () => true) => {
    try {
      const rows = await getExternalContributions();
      if (isActive()) {
        setAportes(rows);
        setError(null);
      }
    } catch (loadError) {
      if (isActive()) {
        setError(loadError instanceof Error ? loadError.message : 'No se pudieron cargar los aportes.');
      }
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      let active = true;
      void loadAportes(() => active);
      return () => { active = false; };
    }, [loadAportes]),
  );

  useEffect(() => {
    if (!toast) return undefined;
    const t = setTimeout(() => setToast(null), 5000);
    return () => clearTimeout(t);
  }, [toast]);

  useEffect(() => {
    if (!isFocused) return undefined;
    let active = true;
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void loadAportes(() => active);
    return () => { active = false; };
  }, [isFocused, loadAportes, refreshTrigger]);

  const inCamino = (aportes ?? []).filter((a) => a.estado === 'EN_CAMINO');
  const almacenados = (aportes ?? []).filter(
    (a) => a.estado === 'ALMACENADO' || a.estado === 'ALMACENADO_PARCIAL',
  );
  const cancelados = (aportes ?? []).filter((a) => a.estado === 'CANCELADO');

  const afterChange = useCallback(async (message: string) => {
    setToast(message);
    await loadAportes();
    await refreshPendingCount();
    if (isOnline) await synchronize();
  }, [isOnline, loadAportes, refreshPendingCount, synchronize]);

  return (
    <SafeAreaView edges={['left', 'right', 'bottom']} style={styles.safeArea}>
      <ScrollView
        contentContainerStyle={[styles.page, isDesktop && styles.pageDesktop]}
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.header}>
          <View style={styles.headerCopy}>
            <Text style={styles.eyebrow}>APORTES DE INVERSORES EXTERNOS</Text>
            <Text style={styles.title}>Lotes recibidos y en tránsito</Text>
            <Text style={styles.subtitle}>
              {isAdmin
                ? 'Registra el inversor, el almacén de destino, la cantidad esperada y la fecha estimada de llegada.'
                : 'Confirma la recepción con foto del lote y firma del transportista. Registra la cantidad exacta recibida.'}
            </Text>
          </View>
          <View style={styles.headerIcon}>
            <MaterialCommunityIcons name="hand-heart-outline" size={25} color={colors.primary} />
          </View>
        </View>

        {isAdmin && (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Registrar aporte de inversor externo"
            onPress={() => setRegisterOpen(true)}
            style={({ pressed }) => [styles.primaryButton, pressed && styles.buttonPressed]}
          >
            <MaterialCommunityIcons name="plus" size={20} color={colors.onPrimary} />
            <Text style={styles.primaryButtonText}>Registrar aporte en camino</Text>
          </Pressable>
        )}

        {toast && (
          <View style={styles.toast}>
            <MaterialCommunityIcons name="check-circle-outline" size={18} color={colors.online} />
            <Text style={styles.toastText}>{toast}</Text>
          </View>
        )}
        {error && (
          <View style={styles.errorBanner}>
            <MaterialCommunityIcons name="alert-circle-outline" size={19} color={colors.error} />
            <Text style={styles.errorText}>{error}</Text>
            <Pressable accessibilityRole="button" onPress={() => void loadAportes()} hitSlop={8}>
              <MaterialCommunityIcons name="refresh" size={19} color={colors.error} />
            </Pressable>
          </View>
        )}

        {/* Admin: alerta de discrepancias pendientes */}
        {isAdmin && almacenados.some((a) => a.estado === 'ALMACENADO_PARCIAL') && (
          <InfoBanner
            message={`${almacenados.filter((a) => a.estado === 'ALMACENADO_PARCIAL').length} lote(s) recibidos con faltante. Revisa y coordina el reclamo con el inversor.`}
            tone="warning"
            icon="alert-outline"
          />
        )}

        {aportes === null && !error ? (
          <View style={styles.loading}>
            <ActivityIndicator size="large" color={colors.primary} />
            <Text style={styles.loadingText}>Cargando aportes externos…</Text>
          </View>
        ) : inCamino.length === 0 ? (
          <View style={styles.emptyState}>
            <MaterialCommunityIcons name="truck-delivery-outline" size={32} color={colors.textSecondary} />
            <Text style={styles.emptyTitle}>No hay lotes en camino</Text>
            <Text style={styles.emptyCopy}>
              {isAdmin
                ? 'Registra un aporte indicando el almacén de destino para que los operarios puedan recibirlo.'
                : 'Los lotes registrados por la administración aparecerán aquí una vez asignados a tu sede.'}
            </Text>
          </View>
        ) : (
          <>
            <View style={styles.sectionHeading}>
              <Text style={styles.sectionTitle}>Lotes en camino</Text>
              <Text style={styles.sectionSubtitle}>Esperando recepción en almacén de destino</Text>
            </View>
            <View style={[styles.list, isDesktop && styles.gridTwoColumns]}>
              {inCamino.map((aporte) => (
                <AporteCard
                  key={aporte.id}
                  aporte={aporte}
                  canConfirm={isOperario}
                  onConfirm={() => setConfirmTarget(aporte)}
                />
              ))}
            </View>
          </>
        )}

        {almacenados.length > 0 && (
          <>
            <View style={styles.sectionHeading}>
              <Text style={styles.sectionTitle}>Recepciones confirmadas</Text>
              <Text style={styles.sectionSubtitle}>Lotes almacenados con evidencia verificada</Text>
            </View>
            <View style={[styles.list, isDesktop && styles.gridTwoColumns]}>
              {almacenados.map((aporte) => (
                <AporteCard key={aporte.id} aporte={aporte} canConfirm={false} onConfirm={() => undefined} />
              ))}
            </View>
          </>
        )}

        {cancelados.length > 0 && isAdmin && (
          <>
            <View style={styles.sectionHeading}>
              <Text style={styles.sectionTitle}>Cancelados</Text>
              <Text style={styles.sectionSubtitle}>Lotes anulados antes de su recepción</Text>
            </View>
            <View style={[styles.list, isDesktop && styles.gridTwoColumns]}>
              {cancelados.map((aporte) => (
                <AporteCard key={aporte.id} aporte={aporte} canConfirm={false} onConfirm={() => undefined} />
              ))}
            </View>
          </>
        )}
      </ScrollView>

      {isAdmin && (
        <AporteRegistroModal
          visible={registerOpen}
          onClose={() => setRegisterOpen(false)}
          onSaved={(message) => {
            setRegisterOpen(false);
            void afterChange(message);
          }}
        />
      )}
      {isOperario && (
        <AporteConfirmacionModal
          key={confirmTarget?.id ?? 'confirm'}
          visible={confirmTarget !== null}
          aporte={confirmTarget}
          onClose={() => setConfirmTarget(null)}
          onSaved={(message) => {
            setConfirmTarget(null);
            void afterChange(message);
          }}
        />
      )}
    </SafeAreaView>
  );
}

// ─── Tarjeta de aporte ───────────────────────────────────────────────────────

function AporteCard({
  aporte,
  canConfirm,
  onConfirm,
}: {
  aporte: AporteExterno;
  canConfirm: boolean;
  onConfirm: () => void;
}) {
  const enCamino = aporte.estado === 'EN_CAMINO';
  const esParcial = aporte.estado === 'ALMACENADO_PARCIAL';
  const esCancelado = aporte.estado === 'CANCELADO';

  return (
    <View style={[styles.card, esParcial && styles.cardParcial]}>
      <View style={styles.cardTop}>
        <View style={[
          styles.stateIcon,
          enCamino ? styles.stateIconCamino
          : esCancelado ? styles.stateIconCancelado
          : esParcial ? styles.stateIconParcial
          : styles.stateIconAlmacenado,
        ]}>
          <MaterialCommunityIcons
            name={
              enCamino ? 'truck-delivery-outline'
              : esCancelado ? 'close-circle-outline'
              : esParcial ? 'alert-circle-outline'
              : 'check-circle-outline'
            }
            size={20}
            color={enCamino ? colors.offline : esCancelado ? colors.error : esParcial ? colors.error : colors.online}
          />
        </View>
        <View style={styles.cardCopy}>
          <Text style={styles.inversorName} numberOfLines={1}>{aporte.inversorNombre}</Text>
          <Text style={styles.insumoName} numberOfLines={1}>
            {aporte.insumoNombre} · {aporte.cantidad} {aporte.insumoUnidad}
          </Text>
          {/* Almacén destino asignado explícitamente */}
          <View style={styles.almacenRow}>
            <MaterialCommunityIcons name="warehouse" size={12} color={colors.primary} />
            <Text style={styles.almacenText}>
              Destino: {aporte.almacenDestinoNombre}
            </Text>
          </View>
        </View>
        <View style={[
          styles.statePill,
          enCamino ? styles.pillCamino
          : esCancelado ? styles.pillCancelado
          : esParcial ? styles.pillParcial
          : styles.pillAlmacenado,
        ]}>
          <Text style={[
            styles.pillText,
            enCamino ? styles.pillTextCamino
            : esCancelado ? styles.pillTextCancelado
            : esParcial ? styles.pillTextParcial
            : styles.pillTextOk,
          ]}>
            {enCamino ? 'EN CAMINO'
            : esCancelado ? 'CANCELADO'
            : esParcial ? 'PARCIAL'
            : 'ALMACENADO'}
          </Text>
        </View>
      </View>

      <View style={styles.cardMeta}>
        <View style={styles.metaItem}>
          <Text style={styles.metaLabel}>LLEGADA ESTIMADA</Text>
          <Text style={styles.metaValue}>{formatDate(aporte.fechaEstimada)}</Text>
        </View>
        {!enCamino && aporte.fechaConfirmacion && (
          <View style={styles.metaItem}>
            <Text style={styles.metaLabel}>RECIBIDO</Text>
            <Text style={styles.metaValue}>{formatDate(aporte.fechaConfirmacion)}</Text>
          </View>
        )}
        <View style={styles.metaItem}>
          <Text style={styles.metaLabel}>{enCamino ? 'REGISTRADO POR' : 'CONFIRMADO POR'}</Text>
          <Text style={styles.metaValue} numberOfLines={1}>
            {enCamino ? aporte.registradoPorNombre : aporte.confirmadoPorNombre ?? '—'}
          </Text>
        </View>
      </View>

      {!enCamino && aporte.nombreTransportista && (
        <View style={styles.transportistaRow}>
          <MaterialCommunityIcons name="account-hard-hat-outline" size={14} color={colors.textSecondary} />
          <Text style={styles.transportistaText}>Transportista: {aporte.nombreTransportista}</Text>
        </View>
      )}

      {aporte.evidenciaFotoUri && (
        <Image source={{ uri: aporte.evidenciaFotoUri }} style={styles.evidenceImage} resizeMode="cover" />
      )}

      {esParcial && (
        <View style={styles.discrepanciaAlert}>
          <MaterialCommunityIcons name="alert-outline" size={16} color={colors.error} />
          <Text style={styles.discrepanciaText}>
            Recibido: {aporte.cantidadRecibida} de {aporte.cantidad} {aporte.insumoUnidad} — Faltante: {aporte.cantidad - (aporte.cantidadRecibida ?? 0)} {aporte.insumoUnidad}. Alerta enviada al Administrador.
          </Text>
        </View>
      )}

      {aporte.observaciones ? (
        <Text style={styles.observacion} numberOfLines={3}>{aporte.observaciones}</Text>
      ) : null}

      {canConfirm && enCamino && (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`Confirmar recepción del aporte de ${aporte.inversorNombre}`}
          onPress={onConfirm}
          style={({ pressed }) => [styles.confirmButton, pressed && styles.buttonPressed]}
        >
          <MaterialCommunityIcons name="check-circle-outline" size={19} color={colors.onPrimary} />
          <Text style={styles.confirmButtonText}>Registrar recepción</Text>
        </Pressable>
      )}
    </View>
  );
}

// ─── Modal de registro (ADMIN) ───────────────────────────────────────────────

function AporteRegistroModal({
  visible,
  onClose,
  onSaved,
}: {
  visible: boolean;
  onClose: () => void;
  onSaved: (message: string) => void;
}) {
  const { user } = useAuth();
  const { isDesktop } = useResponsiveLayout();
  const [inversor, setInversor] = useState('');
  const [insumoId, setInsumoId] = useState<string | null>(null);
  const [almacenDestinoId, setAlmacenDestinoId] = useState<string | null>(null);
  const [cantidad, setCantidad] = useState('');
  const [fechaEstimada, setFechaEstimada] = useState(() => {
    const d = new Date();
    d.setDate(d.getDate() + 7);
    return d.toISOString().slice(0, 10);
  });
  const [observaciones, setObservaciones] = useState('');
  const [catalog, setCatalog] = useState<InventoryItem[]>([]);
  const [warehouses, setWarehouses] = useState<Almacen[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  useEffect(() => {
    if (!visible) return undefined;
    let active = true;
    Promise.all([getAllInventoryItems(), getWarehouses()])
      .then(([items, wh]) => {
        if (active) {
          setCatalog(items);
          setWarehouses(wh);
        }
      })
      .catch(() => undefined);
    return () => { active = false; };
  }, [visible]);

  async function save() {
    if (!user) return;
    const parsedCantidad = Number(cantidad.replace(',', '.'));
    if (inversor.trim().length < 3) {
      setError('Ingresa el nombre del inversor o entidad externa (mín. 3 caracteres).');
      return;
    }
    if (!insumoId) {
      setError('Selecciona el insumo que aportará el inversor.');
      return;
    }
    if (!almacenDestinoId) {
      setError('Selecciona el almacén de destino donde llegará el lote.');
      return;
    }
    if (!Number.isFinite(parsedCantidad) || parsedCantidad <= 0) {
      setError('Ingresa una cantidad válida mayor que cero.');
      return;
    }
    setIsSaving(true);
    setError(null);
    try {
      await registerExternalContribution(
        {
          inversorNombre: inversor,
          insumoId,
          almacenDestinoId,
          cantidad: parsedCantidad,
          fechaEstimada,
          observaciones: observaciones.trim() || null,
        },
        user,
      );
      const selectedWarehouse = warehouses.find((w) => w.id === almacenDestinoId);
      onSaved(
        `Aporte de ${inversor.trim()} registrado como EN CAMINO → ${selectedWarehouse?.nombre ?? 'almacén'}.`,
      );
      // Reset form
      setInversor('');
      setInsumoId(null);
      setAlmacenDestinoId(null);
      setCantidad('');
      setObservaciones('');
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : 'No se pudo registrar el aporte.');
    } finally {
      setIsSaving(false);
    }
  }

  const selectedItem = catalog.find((i) => i.id === insumoId);

  return (
    <Modal visible={visible} animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose}>
      <SafeAreaView style={styles.modalSafeArea}>
        <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
          <ScrollView
            contentContainerStyle={[styles.modalContent, isDesktop && styles.modalContentDesktop]}
            keyboardShouldPersistTaps="handled"
          >
            <View style={styles.modalHeading}>
              <View style={styles.modalHeadingCopy}>
                <Text style={styles.eyebrow}>INVERSORES EXTERNOS</Text>
                <Text style={styles.modalTitle}>Registrar aporte</Text>
              </View>
              <Pressable accessibilityRole="button" accessibilityLabel="Cerrar" onPress={onClose} style={styles.closeButton}>
                <MaterialCommunityIcons name="close" size={22} color={colors.text} />
              </Pressable>
            </View>

            <InfoBanner
              message="El lote queda en estado EN CAMINO. El operario de la sede de destino confirmará la recepción con evidencia fotográfica y firma."
              tone="info"
            />

            <Text style={styles.inputLabel}>Inversor o entidad externa *</Text>
            <TextInput
              value={inversor}
              onChangeText={setInversor}
              placeholder="Ej. Fundación Los Andes, Minera XYZ"
              placeholderTextColor="#8A9690"
              style={styles.input}
            />

            <Text style={styles.inputLabel}>Almacén de destino * <Text style={styles.inputHint}>(sede donde llegará el lote)</Text></Text>
            <View style={styles.chipRow}>
              {warehouses.map((warehouse) => {
                const sel = almacenDestinoId === warehouse.id;
                return (
                  <Pressable
                    key={warehouse.id}
                    accessibilityRole="button"
                    accessibilityState={{ selected: sel }}
                    onPress={() => setAlmacenDestinoId(warehouse.id)}
                    style={[styles.warehouseChip, sel && styles.warehouseChipSelected]}
                  >
                    <MaterialCommunityIcons
                      name="warehouse"
                      size={15}
                      color={sel ? colors.onPrimary : colors.primary}
                    />
                    <Text style={[styles.warehouseChipText, sel && styles.warehouseChipTextSelected]}>
                      {warehouse.nombre}
                    </Text>
                  </Pressable>
                );
              })}
            </View>

            <Text style={styles.inputLabel}>Insumo aportado *</Text>
            <View style={styles.insumoList}>
              {catalog.map((item) => {
                const sel = insumoId === item.id;
                return (
                  <Pressable
                    key={item.id}
                    accessibilityRole="button"
                    accessibilityState={{ selected: sel }}
                    onPress={() => setInsumoId(item.id)}
                    style={[styles.insumoChip, sel && styles.insumoChipSelected]}
                  >
                    <Text style={[styles.insumoChipText, sel && styles.insumoChipTextSelected]}>
                      {item.nombre} · Stock actual: {item.stockActual} {item.unidad}
                    </Text>
                  </Pressable>
                );
              })}
            </View>

            <Text style={styles.inputLabel}>
              Cantidad esperada ({selectedItem?.unidad ?? 'unidades'}) *
            </Text>
            <TextInput
              value={cantidad}
              onChangeText={setCantidad}
              keyboardType="decimal-pad"
              placeholder="Ej. 120"
              placeholderTextColor="#8A9690"
              style={styles.input}
            />

            <Text style={styles.inputLabel}>Fecha estimada de llegada *</Text>
            <TextInput
              value={fechaEstimada}
              onChangeText={setFechaEstimada}
              placeholder="YYYY-MM-DD"
              placeholderTextColor="#8A9690"
              style={styles.input}
            />

            <Text style={styles.inputLabel}>Observaciones del convenio (opcional)</Text>
            <TextInput
              value={observaciones}
              onChangeText={setObservaciones}
              placeholder="Condiciones, restricciones de uso, proyecto destino, etc."
              placeholderTextColor="#8A9690"
              style={[styles.input, styles.inputMultiline]}
              multiline
            />

            {error && (
              <View style={styles.errorBanner}>
                <MaterialCommunityIcons name="alert-circle-outline" size={18} color={colors.error} />
                <Text style={styles.errorText}>{error}</Text>
              </View>
            )}

            <Pressable
              accessibilityRole="button"
              disabled={isSaving}
              onPress={() => void save()}
              style={({ pressed }) => [
                styles.primaryButton,
                pressed && styles.buttonPressed,
                isSaving && styles.buttonDisabled,
              ]}
            >
              {isSaving
                ? <ActivityIndicator color={colors.onPrimary} />
                : <Text style={styles.primaryButtonText}>Registrar lote EN CAMINO</Text>}
            </Pressable>
          </ScrollView>
        </KeyboardAvoidingView>
      </SafeAreaView>
    </Modal>
  );
}

// ─── Modal de confirmación de recepción (OPERARIO) ───────────────────────────

function AporteConfirmacionModal({
  visible,
  aporte,
  onClose,
  onSaved,
}: {
  visible: boolean;
  aporte: AporteExterno | null;
  onClose: () => void;
  onSaved: (message: string) => void;
}) {
  const { user } = useAuth();
  const { isDesktop } = useResponsiveLayout();
  const [cantidadRecibida, setCantidadRecibida] = useState('');
  const [transportista, setTransportista] = useState('');
  const [observaciones, setObservaciones] = useState('');
  const [fotoUri, setFotoUri] = useState<string | null>(null);
  const [firmaSvg, setFirmaSvg] = useState<string | null>(null);
  const [isHandlingPhoto, setIsHandlingPhoto] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  useEffect(() => {
    if (aporte) {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setCantidadRecibida(String(aporte.cantidad));
      setTransportista('');
      setObservaciones('');
      setFotoUri(null);
      setFirmaSvg(null);
      setError(null);
    }
  }, [aporte]);

  const choosePhoto = useCallback(async () => {
    setIsHandlingPhoto(true);
    try {
      const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 0.65 });
      if (!result.canceled) {
        const asset = result.assets[0];
        setFotoUri(await persistEvidencePhoto(asset.uri, asset.fileName));
      }
    } catch (photoError) {
      setError(photoError instanceof Error ? photoError.message : 'No se pudo adjuntar la evidencia.');
    } finally {
      setIsHandlingPhoto(false);
    }
  }, []);

  const parsedRecibida = Number(cantidadRecibida.replace(',', '.'));
  const isPartial = aporte !== null
    && Number.isFinite(parsedRecibida)
    && parsedRecibida < aporte.cantidad;

  async function save() {
    if (!user || !aporte) return;
    if (!Number.isFinite(parsedRecibida) || parsedRecibida <= 0 || parsedRecibida > aporte.cantidad) {
      setError(`La cantidad recibida debe estar entre 1 y ${aporte.cantidad} ${aporte.insumoUnidad}.`);
      return;
    }
    if (!transportista.trim()) {
      setError('Registra el nombre del transportista o representante que entregó el lote.');
      return;
    }
    if (isPartial && !observaciones.trim()) {
      setError('La entrega parcial requiere observaciones explicando el faltante.');
      return;
    }
    setIsSaving(true);
    setError(null);
    try {
      await confirmExternalContribution(
        aporte.id,
        {
          evidenciaFotoUri: fotoUri,
          firmaSvgPaths: firmaSvg,
          nombreTransportista: transportista,
          cantidadRecibida: parsedRecibida,
          observaciones: observaciones.trim() || null,
        },
        user,
      );
      const finalState = isPartial ? 'ALMACENADO_PARCIAL' : 'ALMACENADO';
      const diff = aporte.cantidad - parsedRecibida;
      onSaved(
        finalState === 'ALMACENADO'
          ? `Recepción completa confirmada: ${parsedRecibida} ${aporte.insumoUnidad} de ${aporte.inversorNombre} → ${aporte.almacenDestinoNombre}.`
          : `Recepción parcial: ${parsedRecibida} de ${aporte.cantidad} ${aporte.insumoUnidad} recibidos. Faltante de ${diff} ${aporte.insumoUnidad} notificado a Administración.`,
      );
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : 'No se pudo confirmar la recepción.');
    } finally {
      setIsSaving(false);
    }
  }

  return (
    <Modal visible={visible} animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose}>
      <SafeAreaView style={styles.modalSafeArea}>
        <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
          <ScrollView
            contentContainerStyle={[styles.modalContent, isDesktop && styles.modalContentDesktop]}
            keyboardShouldPersistTaps="handled"
          >
            <View style={styles.modalHeading}>
              <View style={styles.modalHeadingCopy}>
                <Text style={styles.eyebrow}>RECEPCIÓN FÍSICA EN ALMACÉN</Text>
                <Text style={styles.modalTitle}>Confirmar aporte</Text>
              </View>
              <Pressable accessibilityRole="button" accessibilityLabel="Cerrar" onPress={onClose} style={styles.closeButton}>
                <MaterialCommunityIcons name="close" size={22} color={colors.text} />
              </Pressable>
            </View>

            {aporte && (
              <View style={styles.aporteResumen}>
                <View style={styles.aporteResumenRow}>
                  <MaterialCommunityIcons name="hand-heart-outline" size={18} color={colors.primary} />
                  <Text style={styles.aporteResumenInversor}>{aporte.inversorNombre}</Text>
                </View>
                <Text style={styles.aporteResumenInsumo}>
                  {aporte.insumoNombre} · {aporte.insumoUnidad}
                </Text>
                <View style={styles.aporteResumenRow}>
                  <MaterialCommunityIcons name="warehouse" size={14} color={colors.textSecondary} />
                  <Text style={styles.aporteResumenAlmacen}>Destino: {aporte.almacenDestinoNombre}</Text>
                </View>
                <View style={styles.cantidadEsperadaBadge}>
                  <Text style={styles.cantidadEsperadaLabel}>CANTIDAD ESPERADA</Text>
                  <Text style={styles.cantidadEsperadaVal}>{aporte.cantidad} {aporte.insumoUnidad}</Text>
                </View>
              </View>
            )}

            {isPartial && (
              <InfoBanner
                message={`La cantidad recibida (${parsedRecibida}) es menor a la esperada (${aporte?.cantidad}). Se registrará como ALMACENADO_PARCIAL y se notificará al Administrador.`}
                tone="warning"
                icon="alert-outline"
              />
            )}

            <Text style={styles.inputLabel}>Cantidad recibida * <Text style={styles.inputHint}>(lo que físicamente ingresó al almacén)</Text></Text>
            <TextInput
              accessibilityLabel="Cantidad recibida"
              value={cantidadRecibida}
              onChangeText={setCantidadRecibida}
              keyboardType="decimal-pad"
              style={styles.input}
              selectTextOnFocus
            />

            <Text style={styles.inputLabel}>Nombre del transportista / representante *</Text>
            <TextInput
              accessibilityLabel="Nombre del transportista"
              value={transportista}
              onChangeText={setTransportista}
              placeholder="Nombre completo del responsable de la entrega"
              placeholderTextColor="#8A9690"
              style={styles.input}
              autoCapitalize="words"
            />

            <Text style={styles.inputLabel}>Firma del transportista</Text>
            <SignaturePad
              value={firmaSvg}
              onChange={(paths) => setFirmaSvg(paths)}
            />

            <Text style={styles.inputLabel}>Fotografía del lote recibido</Text>
            <Pressable
              accessibilityRole="button"
              onPress={() => void choosePhoto()}
              disabled={isHandlingPhoto}
              style={({ pressed }) => [styles.photoButton, pressed && styles.buttonPressed]}
            >
              {isHandlingPhoto ? (
                <ActivityIndicator color={colors.primary} />
              ) : (
                <>
                  <MaterialCommunityIcons name="camera-outline" size={20} color={colors.primary} />
                  <Text style={styles.photoButtonText}>
                    {fotoUri ? 'Cambiar fotografía' : 'Adjuntar fotografía del lote'}
                  </Text>
                </>
              )}
            </Pressable>
            {fotoUri && <Image source={{ uri: fotoUri }} style={styles.evidenceImage} resizeMode="cover" />}

            <Text style={styles.inputLabel}>
              Observaciones {isPartial ? '* (obligatorio para entrega parcial)' : '(opcional)'}
            </Text>
            <TextInput
              accessibilityLabel="Observaciones de recepción"
              value={observaciones}
              onChangeText={setObservaciones}
              placeholder={
                isPartial
                  ? 'Explica el faltante: daño, robo en tránsito, error de carga, etc.'
                  : 'Estado del lote, condiciones de entrega, etc.'
              }
              placeholderTextColor="#8A9690"
              style={[styles.input, styles.inputMultiline]}
              multiline
            />

            {error && (
              <View style={styles.errorBanner}>
                <MaterialCommunityIcons name="alert-circle-outline" size={18} color={colors.error} />
                <Text style={styles.errorText}>{error}</Text>
              </View>
            )}

            <Pressable
              accessibilityRole="button"
              disabled={isSaving}
              onPress={() => void save()}
              style={({ pressed }) => [
                styles.primaryButton,
                pressed && styles.buttonPressed,
                isSaving && styles.buttonDisabled,
              ]}
            >
              {isSaving
                ? <ActivityIndicator color={colors.onPrimary} />
                : (
                  <>
                    <MaterialCommunityIcons
                      name={isPartial ? 'alert-circle-check-outline' : 'check-circle-outline'}
                      size={20}
                      color={colors.onPrimary}
                    />
                    <Text style={styles.primaryButtonText}>
                      {isPartial ? 'Confirmar recepción parcial' : 'Confirmar recepción completa'}
                    </Text>
                  </>
                )}
            </Pressable>
          </ScrollView>
        </KeyboardAvoidingView>
      </SafeAreaView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: colors.background },
  flex: { flex: 1 },
  page: { padding: spacing.md, paddingBottom: spacing.xl, gap: spacing.md },
  pageDesktop: { width: '100%', maxWidth: 1120, alignSelf: 'center' },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  headerCopy: { flex: 1, gap: 3 },
  eyebrow: { color: colors.primary, fontSize: 10, fontWeight: '800', letterSpacing: 1 },
  title: { color: colors.text, fontSize: 22, fontWeight: '800' },
  subtitle: { color: colors.textSecondary, fontSize: 12, lineHeight: 17 },
  headerIcon: {
    width: 54, height: 54, alignItems: 'center', justifyContent: 'center',
    borderRadius: 16, backgroundColor: colors.primaryLight,
  },
  primaryButton: {
    minHeight: 52, flexDirection: 'row', alignItems: 'center', justifyContent: 'center',
    gap: spacing.sm, borderRadius: 14, backgroundColor: colors.primary,
  },
  primaryButtonText: { color: colors.onPrimary, fontSize: 14, fontWeight: '800' },
  buttonPressed: { opacity: 0.82 },
  buttonDisabled: { opacity: 0.6 },
  toast: {
    flexDirection: 'row', alignItems: 'center', gap: spacing.sm,
    padding: spacing.sm, borderRadius: 11, backgroundColor: colors.accentLight,
  },
  toastText: { flex: 1, color: colors.text, fontSize: 11, lineHeight: 16 },
  errorBanner: {
    flexDirection: 'row', alignItems: 'center', gap: spacing.sm,
    padding: spacing.sm, borderRadius: 11, backgroundColor: colors.dangerBackground,
  },
  errorText: { flex: 1, color: colors.error, fontSize: 11, lineHeight: 16 },
  loading: { minHeight: 160, alignItems: 'center', justifyContent: 'center', gap: spacing.sm },
  loadingText: { color: colors.textSecondary, fontSize: 12 },
  emptyState: {
    minHeight: 180, alignItems: 'center', justifyContent: 'center',
    gap: spacing.sm, padding: spacing.lg, borderRadius: 16,
    borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface,
  },
  emptyTitle: { color: colors.text, fontSize: 15, fontWeight: '800' },
  emptyCopy: { color: colors.textSecondary, fontSize: 11, lineHeight: 16, textAlign: 'center' },
  sectionHeading: { gap: 2 },
  sectionTitle: { color: colors.text, fontSize: 16, fontWeight: '800' },
  sectionSubtitle: { color: colors.textSecondary, fontSize: 11 },
  list: { gap: spacing.sm },
  gridTwoColumns: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.md },
  /* Cards */
  card: {
    gap: 10, padding: 14, borderWidth: 1, borderColor: colors.border,
    borderRadius: 16, backgroundColor: colors.surface,
    flexBasis: '100%', width: '100%',
  },
  cardParcial: { borderColor: '#F1D2CF', borderTopWidth: 4, borderTopColor: colors.error },
  cardTop: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  stateIcon: {
    width: 40, height: 40, alignItems: 'center', justifyContent: 'center', borderRadius: 12,
  },
  stateIconCamino: { backgroundColor: colors.warningBackground },
  stateIconAlmacenado: { backgroundColor: colors.accentLight },
  stateIconParcial: { backgroundColor: colors.dangerBackground },
  stateIconCancelado: { backgroundColor: colors.dangerBackground },
  cardCopy: { flex: 1, gap: 2 },
  inversorName: { color: colors.text, fontSize: 14, fontWeight: '800' },
  insumoName: { color: colors.textSecondary, fontSize: 11 },
  almacenRow: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  almacenText: { color: colors.primary, fontSize: 10, fontWeight: '700' },
  statePill: { paddingHorizontal: 9, paddingVertical: 5, borderRadius: 10 },
  pillCamino: { backgroundColor: colors.warningBackground },
  pillAlmacenado: { backgroundColor: colors.accentLight },
  pillParcial: { backgroundColor: colors.dangerBackground },
  pillCancelado: { backgroundColor: colors.dangerBackground },
  pillText: { fontSize: 9, fontWeight: '800' },
  pillTextCamino: { color: colors.offline },
  pillTextOk: { color: colors.online },
  pillTextParcial: { color: colors.error },
  pillTextCancelado: { color: colors.error },
  cardMeta: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.md },
  metaItem: { gap: 2 },
  metaLabel: { color: colors.textSecondary, fontSize: 8, fontWeight: '800', letterSpacing: 0.5 },
  metaValue: { color: colors.text, fontSize: 11, fontWeight: '700' },
  transportistaRow: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  transportistaText: { color: colors.textSecondary, fontSize: 10 },
  evidenceImage: { width: '100%', height: 150, borderRadius: 11, backgroundColor: colors.background },
  discrepanciaAlert: {
    flexDirection: 'row', alignItems: 'center', gap: 6,
    padding: 9, borderRadius: 10, backgroundColor: colors.dangerBackground,
  },
  discrepanciaText: { flex: 1, color: colors.error, fontSize: 10, lineHeight: 14 },
  observacion: { color: colors.textSecondary, fontSize: 10, lineHeight: 15 },
  confirmButton: {
    minHeight: 46, flexDirection: 'row', alignItems: 'center', justifyContent: 'center',
    gap: spacing.sm, borderRadius: 12, backgroundColor: colors.primary,
  },
  confirmButtonText: { color: colors.onPrimary, fontSize: 12, fontWeight: '800' },
  /* Modals */
  modalSafeArea: { flex: 1, backgroundColor: colors.background },
  modalContent: { padding: spacing.md, paddingBottom: spacing.xl, gap: spacing.sm },
  modalContentDesktop: { width: '100%', maxWidth: 780, alignSelf: 'center' },
  modalHeading: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    marginBottom: spacing.xs,
  },
  modalHeadingCopy: { flex: 1, gap: 3 },
  modalTitle: { color: colors.text, fontSize: 20, fontWeight: '800' },
  closeButton: {
    width: 42, height: 42, alignItems: 'center', justifyContent: 'center',
    borderRadius: 21, backgroundColor: colors.surface,
  },
  inputLabel: { color: colors.text, fontSize: 11, fontWeight: '700', marginTop: spacing.xs },
  inputHint: { color: colors.textSecondary, fontWeight: '400', fontSize: 10 },
  input: {
    minHeight: 48, paddingHorizontal: 13, borderRadius: 12, borderWidth: 1,
    borderColor: colors.border, backgroundColor: '#FCFDFC', color: colors.text, fontSize: 13,
  },
  inputMultiline: { minHeight: 84, paddingVertical: 10, textAlignVertical: 'top' },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  warehouseChip: {
    flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 44,
    paddingHorizontal: 14, borderRadius: 12, borderWidth: 1,
    borderColor: colors.border, backgroundColor: '#FCFDFC',
  },
  warehouseChipSelected: { borderColor: colors.primary, backgroundColor: colors.primary },
  warehouseChipText: { color: colors.textSecondary, fontSize: 12, fontWeight: '700' },
  warehouseChipTextSelected: { color: colors.onPrimary, fontWeight: '800' },
  insumoList: { gap: 6 },
  insumoChip: {
    minHeight: 46, justifyContent: 'center', paddingHorizontal: 12,
    borderRadius: 11, borderWidth: 1, borderColor: colors.border, backgroundColor: '#FCFDFC',
  },
  insumoChipSelected: { borderColor: colors.primary, backgroundColor: colors.primaryLight },
  insumoChipText: { color: colors.textSecondary, fontSize: 12, fontWeight: '600' },
  insumoChipTextSelected: { color: colors.primary, fontWeight: '800' },
  photoButton: {
    minHeight: 46, flexDirection: 'row', alignItems: 'center', justifyContent: 'center',
    gap: spacing.sm, borderRadius: 12, borderWidth: 1,
    borderColor: colors.border, backgroundColor: colors.surface,
  },
  photoButtonSigned: { borderColor: colors.online, backgroundColor: colors.accentLight },
  photoButtonText: { color: colors.primary, fontSize: 12, fontWeight: '700' },
  photoButtonTextSigned: { color: colors.online },
  /* Resumen aporte en modal confirmación */
  aporteResumen: {
    gap: 6, padding: 13, borderRadius: 14, borderWidth: 1,
    borderColor: colors.border, backgroundColor: colors.primaryLight,
  },
  aporteResumenRow: { flexDirection: 'row', alignItems: 'center', gap: 7 },
  aporteResumenInversor: { color: colors.primaryDark, fontSize: 14, fontWeight: '800' },
  aporteResumenInsumo: { color: colors.text, fontSize: 12, fontWeight: '600' },
  aporteResumenAlmacen: { color: colors.textSecondary, fontSize: 11 },
  cantidadEsperadaBadge: {
    flexDirection: 'row', alignItems: 'center', gap: spacing.sm,
    padding: 8, borderRadius: 10, backgroundColor: colors.surface,
    marginTop: 4,
  },
  cantidadEsperadaLabel: { color: colors.textSecondary, fontSize: 9, fontWeight: '800', letterSpacing: 0.6 },
  cantidadEsperadaVal: { color: colors.primaryDark, fontSize: 16, fontWeight: '800' },
});
