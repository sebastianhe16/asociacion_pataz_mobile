import { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { SafeAreaView } from 'react-native-safe-area-context';
import type { EstadoOrdenCompra, OrdenCompra, OrdenCompraItem } from '../core/types';
import type { UsuarioSesion } from '../core/types/auth';
import { colors, spacing, layout } from '../core/theme';
import { useResponsiveLayout } from '../core/responsive';
import { InfoBanner, StepIndicator } from '../components/StepIndicator';
import {
  getRequirementEvaluationDashboard,
  type DashboardItemRequerimiento,
} from '../database/db';

interface DetalleOrdenCompraModalProps {
  visible: boolean;
  order: OrdenCompra | null;
  user: UsuarioSesion;
  onClose: () => void;
  onReview: (
    decision: 'APROBADA' | 'APROBADA_PARCIAL' | 'RECHAZADA',
    observation: string,
    adjustedItems?: OrdenCompraItem[],
  ) => Promise<void>;
  onAttend: () => Promise<void>;
  onRegisterExit: () => void;
}

const dateFormatter = new Intl.DateTimeFormat('es-PE', {
  dateStyle: 'medium',
  timeStyle: 'short',
});

function formatDate(value: string | null): string {
  if (!value) {
    return '—';
  }
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value : dateFormatter.format(date);
}

export default function DetalleOrdenCompraModal({
  visible,
  order,
  user,
  onClose,
  onReview,
  onAttend,
  onRegisterExit,
}: DetalleOrdenCompraModalProps) {
  const { isDesktop } = useResponsiveLayout();
  const [observation, setObservation] = useState('');
  const [busyAction, setBusyAction] = useState<'APROBADA' | 'APROBADA_PARCIAL' | 'RECHAZADA' | 'ATENDIDA' | null>(null);
  const [error, setError] = useState<string | null>(null);

  /* ── Dashboard de evaluación multi-almacén ───────────────────────────── */
  const [dashboardItems, setDashboardItems] = useState<DashboardItemRequerimiento[]>([]);
  const [dashboardLoading, setDashboardLoading] = useState(false);
  /* Cantidades ajustadas para aprobación parcial */
  const [adjustedQtys, setAdjustedQtys] = useState<Record<number, string>>({});

  useEffect(() => {
    if (!visible || !order || order.estado !== 'PENDIENTE' || user.roleKey !== 'ADMIN') {
      return;
    }
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setDashboardLoading(true);
    getRequirementEvaluationDashboard(order.id)
       
      .then((rows) => setDashboardItems(rows))
      .catch(() => setDashboardItems([]))
      .finally(() => setDashboardLoading(false));
  }, [visible, order, user.roleKey]);

  if (!order) {
    return null;
  }

  const canReview = user.roleKey === 'ADMIN' && order.estado === 'PENDIENTE';
  const canAttend =
    user.roleKey === 'OPERARIO' &&
    (order.estado === 'APROBADA' || order.estado === 'APROBADA_PARCIAL');
  const orderStep =
    order.estado === 'DESPACHADA' ? 2
    : order.estado === 'APROBADA' || order.estado === 'APROBADA_PARCIAL' ? 1
    : 0;

  async function runAction(action: 'APROBADA' | 'RECHAZADA' | 'APROBADA_PARCIAL' | 'ATENDIDA') {
    if (action === 'RECHAZADA' && !observation.trim()) {
      setError('El motivo de rechazo es obligatorio. Describe la razón de la decisión.');
      return;
    }
    if (action === 'APROBADA_PARCIAL' && !observation.trim()) {
      setError('El motivo de aprobación parcial es obligatorio. Indica qué justifica la reducción de cantidades.');
      return;
    }
    setError(null);
    setBusyAction(action);
    try {
      if (!order) {
        return;
      }
      if (action === 'ATENDIDA') {
        await onAttend();
      } else if (action === 'APROBADA_PARCIAL') {
        // Build adjusted items from adjustedQtys state
        const adjustedItems = order.items.map((item, index) => {
          const rawQty = adjustedQtys[index];
          const qty = rawQty !== undefined ? Number(rawQty.replace(',', '.')) : item.cantidad;
          if (!Number.isFinite(qty) || qty <= 0 || qty > item.cantidad) {
            throw new Error(
              `Cantidad inválida para ${item.nombre}: debe ser mayor que 0 y no superar ${item.cantidad} ${item.unidad}.`,
            );
          }
          return { ...item, cantidad: qty };
        });
        await onReview(action, observation, adjustedItems);
      } else {
        await onReview(action, observation);
      }
      setObservation('');
      setAdjustedQtys({});
    } catch (actionError) {
      setError(actionError instanceof Error ? actionError.message : 'No se pudo actualizar el requerimiento.');
    } finally {
      setBusyAction(null);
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
          <View style={styles.headerCopy}>
            <Text style={styles.eyebrow}>REQUERIMIENTO INTERNO</Text>
            <Text style={styles.title}>{order.codigoOrden}</Text>
          </View>
          <Pressable accessibilityRole="button" accessibilityLabel="Cerrar detalle" onPress={onClose} style={styles.closeButton}>
            <MaterialCommunityIcons name="close" size={22} color={colors.text} />
          </Pressable>
        </View>
        <ScrollView contentContainerStyle={[styles.content, isDesktop && styles.contentDesktop]} showsVerticalScrollIndicator={false}>
          <View style={styles.statusRow}>
            <View style={[styles.statusPill, statusStyle[order.estado]]}>
              <Text style={[styles.statusText, statusTextStyle[order.estado]]}>{order.estado}</Text>
            </View>
            <View style={styles.card}>
              <Text style={styles.cardTitle}>Flujo de atención</Text>
              <StepIndicator
                steps={['Solicitada', 'Aprobada', 'Despachada']}
                currentStep={orderStep}
              />
            </View>
            <Text style={styles.priority}>Prioridad {order.prioridad.toLocaleLowerCase()}</Text>
          </View>

          <InfoCard icon="clipboard-text-outline" title="Proyecto" value={order.proyectoNombre} detail={`Destino: ${order.almacenDestinoNombre}`} />
          <InfoCard icon="account-outline" title="Solicitante" value={order.solicitanteNombre} detail={`Solicitada: ${formatDate(order.fechaSolicitud)}`} />
          <InfoCard icon="text-box-check-outline" title="Justificación" value={order.justificacion} />

          {/* ── Dashboard de stock multi-almacén (solo ADMIN en PENDIENTE) ── */}
          {canReview && (
            <View style={styles.card}>
              <Text style={styles.cardTitle}>Disponibilidad por sede</Text>
              <Text style={styles.detailText}>
                Stock disponible = stock físico − stock reservado. Se muestra también los lotes EN CAMINO de inversores.
              </Text>
              {dashboardLoading ? (
                <ActivityIndicator color={colors.primary} size="small" style={{ marginTop: 8 }} />
              ) : (
                dashboardItems.map((dash, dIdx) => (
                  <View key={dash.insumoNombre + dIdx} style={styles.dashItem}>
                    <View style={styles.dashItemHeader}>
                      <View style={[
                        styles.coberturaDot,
                        dash.cobertura === 'CUBIERTO' ? styles.coberturaOk
                          : dash.cobertura === 'PARCIAL' ? styles.coberturaWarning
                            : styles.coberturaError,
                      ]} />
                      <Text style={styles.dashItemName}>{dash.insumoNombre}</Text>
                      <Text style={styles.dashItemReq}>
                        Solicitado: <Text style={styles.dashItemReqVal}>{dash.cantidadSolicitada} {dash.unidad}</Text>
                      </Text>
                    </View>
                    {/* Stock por sede */}
                    <View style={styles.dashTable}>
                      <View style={styles.dashTableHeader}>
                        <Text style={[styles.dashCell, styles.dashCellHead, styles.dashCellSede]}>SEDE</Text>
                        <Text style={[styles.dashCell, styles.dashCellHead, styles.dashCellNum]}>FÍSICO</Text>
                        <Text style={[styles.dashCell, styles.dashCellHead, styles.dashCellNum]}>RESERV.</Text>
                        <Text style={[styles.dashCell, styles.dashCellHead, styles.dashCellNum]}>DISPON.</Text>
                      </View>
                      {dash.stockPorSede.map((sede) => (
                        <View key={sede.almacenId} style={styles.dashTableRow}>
                          <Text style={[styles.dashCell, styles.dashCellSede]} numberOfLines={1}>{sede.almacenNombre}</Text>
                          <Text style={[styles.dashCell, styles.dashCellNum]}>{sede.stockFisico}</Text>
                          <Text style={[styles.dashCell, styles.dashCellNum, styles.dashReservado]}>{sede.stockReservado}</Text>
                          <Text style={[
                            styles.dashCell, styles.dashCellNum, styles.dashDisponible,
                            sede.stockDisponible === 0 && styles.dashDisponibleZero,
                          ]}>{sede.stockDisponible}</Text>
                        </View>
                      ))}
                    </View>
                    {/* Lotes EN CAMINO */}
                    {dash.aportesEnCamino.length > 0 && (
                      <View style={styles.aporteList}>
                        <Text style={styles.aporteListLabel}>EN CAMINO</Text>
                        {dash.aportesEnCamino.map((a) => (
                          <View key={a.aporteId} style={styles.aporteRow}>
                            <MaterialCommunityIcons name="truck-delivery-outline" size={13} color={colors.offline} />
                            <Text style={styles.aporteText}>
                              {a.inversorNombre} · {a.cantidadEnCamino} {dash.unidad} · llega {a.fechaEstimada}
                            </Text>
                          </View>
                        ))}
                      </View>
                    )}
                  </View>
                ))
              )}
            </View>
          )}

          <View style={styles.card}>
            <Text style={styles.cardTitle}>Materiales solicitados</Text>
            {order.items.map((item, index) => (
              <View key={`${order.id}-item-${index}`} style={styles.orderItem}>
                <View style={styles.orderItemCopy}>
                  <Text style={styles.orderItemName}>{item.nombre}</Text>
                  <Text style={styles.detailText}>{item.insumoId ? 'Insumo del catálogo' : 'Material requerido'}</Text>
                </View>
                <Text style={styles.orderItemQuantity}>{item.cantidad} {item.unidad}</Text>
              </View>
            ))}
          </View>

          <View style={styles.card}>
            <Text style={styles.cardTitle}>Trazabilidad</Text>
            <TimelineRow label="Solicitud" value={formatDate(order.fechaSolicitud)} />
            <TimelineRow label="Revisión" value={formatDate(order.fechaRevision)} />
            {order.aprobadoPorNombre && <TimelineRow label="Revisado por" value={order.aprobadoPorNombre} />}
            {order.observacionRevision && <TimelineRow label="Observación" value={order.observacionRevision} />}
            {order.estado === 'DESPACHADA' && <TimelineRow label="Despachada" value={formatDate(order.fechaActualizacion)} />}
            <TimelineRow label="Estado de envío SISGEAP" value={order.syncStatus === 'SYNCED' ? 'Sincronizada' : 'Pendiente de sincronizar'} />
          </View>

          {canReview ? (
            <View style={styles.actionPanel}>
              <Text style={styles.cardTitle}>Decisión del administrador</Text>
              <InfoBanner
                message="Revisa la disponibilidad de stock por sede. El motivo es obligatorio para Rechazo y Aprobación Parcial."
                tone="warning"
                icon="shield-account-outline"
              />

              {/* Ajuste de cantidades para aprobación parcial */}
              <View style={styles.card}>
                <Text style={styles.cardTitle}>Ajustar cantidades (aprobación parcial)</Text>
                <Text style={styles.detailText}>
                  Deja la cantidad original para aprobarla al 100 %. Reduce algún ítem para activar la aprobación parcial. El saldo no aprobado se cierra; el operario deberá crear un nuevo requerimiento si aún lo necesita.
                </Text>
                {order.items.map((item, index) => (
                  <View key={`adj-${index}`} style={styles.adjRow}>
                    <View style={styles.adjCopy}>
                      <Text style={styles.adjName} numberOfLines={1}>{item.nombre}</Text>
                      <Text style={styles.adjOriginal}>Solicitado: {item.cantidad} {item.unidad}</Text>
                    </View>
                    <TextInput
                      accessibilityLabel={`Cantidad aprobada de ${item.nombre}`}
                      value={adjustedQtys[index] ?? String(item.cantidad)}
                      onChangeText={(v) => setAdjustedQtys((prev) => ({ ...prev, [index]: v }))}
                      keyboardType="decimal-pad"
                      style={styles.adjInput}
                      selectTextOnFocus
                    />
                    <Text style={styles.adjUnit}>{item.unidad}</Text>
                  </View>
                ))}
              </View>

              <TextInput
                accessibilityLabel="Motivo de la decisión"
                value={observation}
                onChangeText={setObservation}
                placeholder="Motivo obligatorio para Rechazo o Aprobación Parcial"
                placeholderTextColor={colors.textSecondary}
                style={styles.input}
                multiline
              />
              <View style={styles.actionsRow}>
                <ActionButton
                  label="Rechazar"
                  icon="close-circle-outline"
                  disabled={busyAction !== null}
                  isBusy={busyAction === 'RECHAZADA'}
                  onPress={() => void runAction('RECHAZADA')}
                  secondary
                />
                <ActionButton
                  label="Parcial"
                  icon="minus-circle-outline"
                  disabled={busyAction !== null}
                  isBusy={busyAction === 'APROBADA_PARCIAL'}
                  onPress={() => void runAction('APROBADA_PARCIAL')}
                  partial
                />
                <ActionButton
                  label="Aprobar"
                  icon="check-circle-outline"
                  disabled={busyAction !== null}
                  isBusy={busyAction === 'APROBADA'}
                  onPress={() => void runAction('APROBADA')}
                />
              </View>
            </View>
          ) : order.estado === 'APROBADA' || order.estado === 'APROBADA_PARCIAL' ? (
            <View style={styles.actionPanel}>
              <Text style={styles.cardTitle}>¿Qué sigue ahora?</Text>
              <InfoBanner
                message={order.estado === 'APROBADA_PARCIAL'
                  ? 'Orden aprobada parcialmente. Registra la salida según las cantidades aprobadas y luego confirma como Despachada.'
                  : 'La orden está aprobada. Registra la salida de almacén y completa el pasaporte fiduciario.'}
                tone="success"
                icon="check-circle-outline"
              />
              <ActionButton
                label="Registrar salida en Almacén"
                icon="truck-fast-outline"
                disabled={busyAction !== null}
                isBusy={false}
                onPress={onRegisterExit}
              />
              {canAttend && (
                <ActionButton
                  label="Confirmar orden despachada"
                  icon="truck-check-outline"
                  disabled={busyAction !== null}
                  isBusy={busyAction === 'ATENDIDA'}
                  onPress={() => void runAction('ATENDIDA')}
                  secondary
                />
              )}
            </View>
          ) : order.estado === 'PENDIENTE' ? (
            <View style={styles.notice}>
              <MaterialCommunityIcons name="shield-account-outline" size={20} color={colors.primary} />
              <Text style={styles.noticeText}>En espera de revisión por Gerencia.</Text>
            </View>
          ) : null}
          {error && (
            <View style={styles.errorBanner}>
              <MaterialCommunityIcons name="alert-circle-outline" size={18} color={colors.error} />
              <Text style={styles.errorText}>{error}</Text>
            </View>
          )}
        </ScrollView>
      </SafeAreaView>
    </Modal>
  );
}

function InfoCard({ icon, title, value, detail }: { icon: keyof typeof MaterialCommunityIcons.glyphMap; title: string; value: string; detail?: string }) {
  return (
    <View style={styles.card}>
      <View style={styles.cardHeading}>
        <MaterialCommunityIcons name={icon} size={19} color={colors.primary} />
        <Text style={styles.cardTitle}>{title}</Text>
      </View>
      <Text style={styles.valueText}>{value}</Text>
      {detail && <Text style={styles.detailText}>{detail}</Text>}
    </View>
  );
}

function TimelineRow({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.timelineRow}>
      <Text style={styles.timelineLabel}>{label}</Text>
      <Text style={styles.timelineValue}>{value}</Text>
    </View>
  );
}

function ActionButton({
  label,
  icon,
  disabled,
  isBusy,
  onPress,
  secondary = false,
  partial = false,
}: {
  label: string;
  icon: keyof typeof MaterialCommunityIcons.glyphMap;
  disabled: boolean;
  isBusy: boolean;
  onPress: () => void;
  secondary?: boolean;
  partial?: boolean;
}) {
  const bg = secondary
    ? styles.secondaryButton
    : partial
      ? styles.partialButton
      : styles.primaryButton;
  const textColor = secondary ? colors.error : partial ? colors.offline : colors.onPrimary;
  return (
    <Pressable
      accessibilityRole="button"
      disabled={disabled}
      onPress={onPress}
      style={[styles.actionButton, bg, disabled && styles.disabledButton]}
    >
      {isBusy ? (
        <ActivityIndicator size="small" color={textColor} />
      ) : (
        <MaterialCommunityIcons name={icon} size={18} color={textColor} />
      )}
      <Text style={[styles.actionButtonText, { color: textColor }]}>{label}</Text>
    </Pressable>
  );
}

const statusStyle: Record<EstadoOrdenCompra, object> = {
  PENDIENTE: { backgroundColor: colors.warningBackground },
  APROBADA: { backgroundColor: colors.accentLight },
  APROBADA_PARCIAL: { backgroundColor: '#E4F1F5' },
  RECHAZADA: { backgroundColor: colors.dangerBackground },
  DESPACHADA: { backgroundColor: colors.accentLight },
};

const statusTextStyle: Record<EstadoOrdenCompra, object> = {
  PENDIENTE: { color: colors.offline },
  APROBADA: { color: colors.online },
  APROBADA_PARCIAL: { color: '#24647C' },
  RECHAZADA: { color: colors.error },
  DESPACHADA: { color: colors.online },
};

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: colors.background },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
    backgroundColor: colors.surface,
  },
  headerCopy: { flex: 1, gap: 2 },
  eyebrow: { color: colors.primary, fontSize: 9, fontWeight: '800', letterSpacing: 0.7 },
  title: { color: colors.text, fontSize: 20, fontWeight: '800' },
  closeButton: {
    width: 38,
    height: 38,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 12,
    backgroundColor: colors.background,
  },
  content: { padding: spacing.md, paddingBottom: spacing.xl, gap: 11 },
  statusRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  statusPill: { alignSelf: 'flex-start', paddingHorizontal: 10, paddingVertical: 6, borderRadius: 12 },
  statusText: { fontSize: 9, fontWeight: '800' },
  priority: { color: colors.textSecondary, fontSize: 10, fontWeight: '700', textTransform: 'capitalize' },
  card: {
    gap: 8,
    padding: 13,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 14,
    backgroundColor: colors.surface,
  },
  cardHeading: { flexDirection: 'row', alignItems: 'center', gap: 7 },
  cardTitle: { color: colors.text, fontSize: 12, fontWeight: '800' },
  valueText: { color: colors.text, fontSize: 13, fontWeight: '700', lineHeight: 19 },
  detailText: { color: colors.textSecondary, fontSize: 10, lineHeight: 15 },
  orderItem: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    paddingVertical: 7,
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
  orderItemCopy: { flex: 1, gap: 2 },
  orderItemName: { color: colors.text, fontSize: 11, fontWeight: '700' },
  orderItemQuantity: { color: colors.primary, fontSize: 10, fontWeight: '800' },
  timelineRow: { flexDirection: 'row', justifyContent: 'space-between', gap: 12 },
  timelineLabel: { color: colors.textSecondary, fontSize: 10 },
  timelineValue: { flex: 1, color: colors.text, fontSize: 10, fontWeight: '600', textAlign: 'right' },
  actionPanel: { gap: 10, padding: 13, borderRadius: 14, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border },
  input: {
    minHeight: 43,
    paddingHorizontal: 11,
    paddingVertical: 9,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 10,
    color: colors.text,
    fontSize: 11,
    backgroundColor: colors.background,
  },
  actionsRow: { flexDirection: 'row', gap: 8 },
  actionButton: {
    minHeight: 44,
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingHorizontal: 9,
    borderRadius: 10,
  },
  primaryButton: { backgroundColor: colors.primary },
  secondaryButton: { backgroundColor: colors.dangerBackground },
  partialButton: { backgroundColor: colors.warningBackground },
  disabledButton: { opacity: 0.6 },
  actionButtonText: { fontSize: 10, fontWeight: '800', textAlign: 'center' },
  /* Dashboard multi-almacén */
  dashItem: {
    marginTop: spacing.sm,
    gap: 7,
    padding: 10,
    borderRadius: 11,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: '#FAFBFA',
  },
  dashItemHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    flexWrap: 'wrap',
  },
  coberturaDot: {
    width: 10,
    height: 10,
    borderRadius: 5,
  },
  coberturaOk: { backgroundColor: colors.online },
  coberturaWarning: { backgroundColor: colors.offline },
  coberturaError: { backgroundColor: colors.error },
  dashItemName: { flex: 1, color: colors.text, fontSize: 11, fontWeight: '800' },
  dashItemReq: { color: colors.textSecondary, fontSize: 10 },
  dashItemReqVal: { fontWeight: '800', color: colors.text },
  dashTable: { gap: 2 },
  dashTableHeader: { flexDirection: 'row', paddingBottom: 3, borderBottomWidth: 1, borderBottomColor: colors.border },
  dashTableRow: { flexDirection: 'row', paddingVertical: 3, borderBottomWidth: 1, borderBottomColor: colors.border },
  dashCell: { fontSize: 10, lineHeight: 15 },
  dashCellHead: { color: colors.textSecondary, fontWeight: '800', fontSize: 9 },
  dashCellSede: { flex: 2, color: colors.text, fontWeight: '700' },
  dashCellNum: { flex: 1, textAlign: 'right', color: colors.text },
  dashReservado: { color: colors.offline },
  dashDisponible: { color: colors.online, fontWeight: '800' },
  dashDisponibleZero: { color: colors.error },
  aporteList: { gap: 4 },
  aporteListLabel: { color: colors.offline, fontSize: 8, fontWeight: '800', letterSpacing: 0.6 },
  aporteRow: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  aporteText: { flex: 1, color: colors.textSecondary, fontSize: 10, lineHeight: 14 },
  /* Ajuste de cantidades */
  adjRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingVertical: 7,
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
  adjCopy: { flex: 1, gap: 2 },
  adjName: { color: colors.text, fontSize: 11, fontWeight: '700' },
  adjOriginal: { color: colors.textSecondary, fontSize: 10 },
  adjInput: {
    width: 68,
    minHeight: 36,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 9,
    paddingHorizontal: 8,
    textAlign: 'center',
    color: colors.text,
    fontSize: 13,
    fontWeight: '800',
    backgroundColor: '#FCFDFC',
  },
  adjUnit: { color: colors.textSecondary, fontSize: 10, width: 40 },
  notice: { flexDirection: 'row', alignItems: 'center', gap: 9, padding: 12, borderRadius: 12, backgroundColor: colors.primaryLight },
  noticeText: { flex: 1, color: colors.primary, fontSize: 11, fontWeight: '700', lineHeight: 16 },
  errorBanner: { flexDirection: 'row', alignItems: 'center', gap: 7, padding: 10, borderRadius: 10, backgroundColor: colors.dangerBackground },
  errorText: { flex: 1, color: colors.error, fontSize: 10 },
  contentDesktop: {
    width: '100%',
    maxWidth: layout.modalMaxWidth,
    alignSelf: 'center',
  },
});
