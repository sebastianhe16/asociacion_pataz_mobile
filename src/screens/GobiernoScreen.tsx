import { useCallback, useEffect, useRef, useState } from 'react';
import { useFocusEffect, useIsFocused, useNavigation } from '@react-navigation/native';
import type { BottomTabNavigationProp } from '@react-navigation/bottom-tabs';
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { SafeAreaView } from 'react-native-safe-area-context';
import { colors, spacing } from '../core/theme';
import { useResponsiveLayout } from '../core/responsive';
import { canExecuteDecisions } from '../core/permissions';
import type {
  DecisionGerencial,
  DonorAccountabilityRow,
  IntegrityRiskRow,
  OverstockAlertRow,
  TerritorialDistributionRow,
} from '../core/types';
import type { InventoryBalance } from '../database/db';
import {
  getDonorAccountability,
  getIncompleteDeliveryShipments,
  getIntegrityRisks,
  getInTransitShipments,
  getOverstockAlerts,
  getRecentManagerialDecisions,
  getTerritorialDistribution,
  getWarehouseStatusSummaries,
} from '../database/db';
import { getDonationSurplusOpportunities, getInventoryBalances, type DonationSurplusOpportunity } from '../services/inventory/desbalanceService';
import { useAuth } from '../services/auth/AuthProvider';
import { useSyncStatus } from '../services/sync/SyncProvider';
import DecisionGerencialModal from '../components/DecisionGerencialModal';
import type { MainTabParamList } from '../navigation/types';

type GobiernoNavigation = BottomTabNavigationProp<MainTabParamList, 'Gobierno'>;

interface DecisionTarget {
  mode: 'DONATION' | 'DEFICIT';
  item: DonationSurplusOpportunity | InventoryBalance;
}

type ActiveSection =
  | 'DONOR'
  | 'TERRITORIAL'
  | 'INTEGRITY'
  | 'OVERSTOCK'
  | 'DECISIONS'
  | 'OPERATIVE';

const solesFormatter = new Intl.NumberFormat('es-PE', {
  style: 'currency',
  currency: 'PEN',
  maximumFractionDigits: 0,
});
const pct = (v: number) => `${v.toFixed(1)} %`;
const sol = (v: number) => solesFormatter.format(v);
const days = (v: number | null) => v === null ? '—' : `${v} días`;

const RECOM_LABEL: Record<OverstockAlertRow['recomendacion'], string> = {
  REASIGNAR: 'Reasignar entre sedes',
  APERTURAR_PROYECTO: 'Aperturar proyecto',
  MONITOREAR: 'Monitorear',
};
const RECOM_COLOR: Record<OverstockAlertRow['recomendacion'], string> = {
  REASIGNAR: colors.offline,
  APERTURAR_PROYECTO: colors.error,
  MONITOREAR: colors.textSecondary,
};

export default function GobiernoScreen() {
  const { user } = useAuth();
  const navigation = useNavigation<GobiernoNavigation>();
  const { isDesktop } = useResponsiveLayout();
  const { pendingApprovalOrderCount, refreshTrigger, refreshPendingCount } = useSyncStatus();
  const isFocused = useIsFocused();
  const isAdmin = canExecuteDecisions(user?.roleKey);

  // ── Data ──────────────────────────────────────────────────────────────────
  const [donors, setDonors] = useState<DonorAccountabilityRow[] | null>(null);
  const [territorial, setTerritorial] = useState<TerritorialDistributionRow[] | null>(null);
  const [integrity, setIntegrity] = useState<IntegrityRiskRow | null>(null);
  const [overstock, setOverstock] = useState<OverstockAlertRow[] | null>(null);
  const [decisions, setDecisions] = useState<DecisionGerencial[] | null>(null);
  // For non-admin operative view
  const [deficits, setDeficits] = useState<InventoryBalance[]>([]);
  const [incomplete, setIncomplete] = useState(0);
  const [inTransit, setInTransit] = useState(0);
  const [sedeSummary, setSedeSummary] = useState<{ lowStockCount: number; itemCount: number; nombre: string } | null>(null);
  const [decisionTarget, setDecisionTarget] = useState<DecisionTarget | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [activeSection, setActiveSection] = useState<ActiveSection>('DONOR');
  const lastTrigger = useRef(refreshTrigger);

  // ── Load ──────────────────────────────────────────────────────────────────
  const loadAll = useCallback(async (isActive: () => boolean = () => true) => {
    try {
      if (isAdmin) {
        const [
          donorRows, territorialRows, integrityRow, overstockRows,
          decisionRows, balances,
        ] = await Promise.all([
          getDonorAccountability(),
          getTerritorialDistribution(),
          getIntegrityRisks(),
          getOverstockAlerts(),
          getRecentManagerialDecisions(30),
          getInventoryBalances(),
        ]);
        const donationOps = await getDonationSurplusOpportunities(balances);
        void donationOps;
        if (!isActive()) return;
        setDonors(donorRows);
        setTerritorial(territorialRows);
        setIntegrity(integrityRow);
        setOverstock(overstockRows);
        setDecisions(decisionRows);
        setDeficits(balances.filter((b) => b.estadoBalance === 'DEFICIT'));
        setError(null);
      } else {
        const [balances, warehouses, incompleteRows, inTransitRows] = await Promise.all([
          getInventoryBalances(),
          getWarehouseStatusSummaries(),
          getIncompleteDeliveryShipments(100),
          getInTransitShipments(100),
        ]);
        if (!isActive()) return;
        setDeficits(balances.filter((b: { estadoBalance: string }) => b.estadoBalance === 'DEFICIT'));
        setIncomplete(incompleteRows.length);
        setInTransit(inTransitRows.length);
        const sedeWarehouse = warehouses.find((w: { nombre: string }) => w.nombre === user?.sedeAsignada);
        setSedeSummary(sedeWarehouse ?? null);
        setError(null);
      }
    } catch (err) {
      if (isActive()) {
        setError(err instanceof Error ? err.message : 'No se pudo cargar el módulo de gobierno.');
      }
    }
  }, [isAdmin, user?.sedeAsignada]);

  useFocusEffect(
    useCallback(() => {
      void refreshPendingCount();
      let active = true;
      void loadAll(() => active);
      return () => { active = false; };
    }, [loadAll, refreshPendingCount]),
  );

  useEffect(() => {
    if (!isFocused || lastTrigger.current === refreshTrigger) return undefined;
    lastTrigger.current = refreshTrigger;
    let active = true;
    void loadAll(() => active);
    return () => { active = false; };
  }, [isFocused, loadAll, refreshTrigger]);

  // ── Computed ──────────────────────────────────────────────────────────────
  const totalInmovilizado = donors?.reduce((s, d) => s + d.montoInmovilizadoPen, 0) ?? 0;
  const donorsConAlerta = donors?.filter((d) => d.alertaInmovilizacion).length ?? 0;
  const integrityScore = integrity
    ? Math.max(0, 100 - integrity.actasSinHash - integrity.entregasParciales * 2)
    : null;

  // ── Sections nav ─────────────────────────────────────────────────────────
  const SECTIONS: { id: ActiveSection; label: string; icon: string; badge?: number }[] = [
    { id: 'DONOR', label: 'Inversores', icon: 'account-tie-outline', badge: donorsConAlerta },
    { id: 'TERRITORIAL', label: 'Distribución', icon: 'map-marker-multiple-outline' },
    { id: 'INTEGRITY', label: 'Integridad', icon: 'shield-check-outline', badge: (integrity?.actasSinHash ?? 0) + (integrity?.entregasParciales ?? 0) },
    { id: 'OVERSTOCK', label: 'Sobrestock', icon: 'package-variant-closed', badge: overstock?.length },
    { id: 'DECISIONS', label: 'Decisiones', icon: 'gavel', badge: (deficits.length > 0 || (overstock?.length ?? 0) > 0) ? undefined : 0 },
  ];

  return (
    <SafeAreaView edges={['left', 'right', 'bottom']} style={styles.safeArea}>
      <ScrollView
        contentContainerStyle={[styles.page, isDesktop && styles.pageDesktop]}
        showsVerticalScrollIndicator={false}
      >
        {/* Header */}
        <View style={styles.header}>
          <View style={styles.headerCopy}>
            <Text style={styles.eyebrow}>GOBIERNO Y DECISIONES</Text>
            <Text style={styles.title}>{isAdmin ? 'Panel de Gobierno' : 'Alertas de sede'}</Text>
            <Text style={styles.subtitle}>
              {isAdmin
                ? 'Rendición de cuentas, distribución territorial, integridad y reasignación estratégica.'
                : 'Alertas operativas de tu sede para gestión local.'}
            </Text>
          </View>
          <View style={styles.headerIcon}>
            <MaterialCommunityIcons name="shield-account-outline" size={25} color={colors.primary} />
          </View>
        </View>

        {error && (
          <View style={styles.errorBanner}>
            <MaterialCommunityIcons name="alert-circle-outline" size={19} color={colors.error} />
            <Text style={styles.errorText}>{error}</Text>
          </View>
        )}

        {/* ══════ ADMIN VIEW ═══════════════════════════════════════════════ */}
        {isAdmin ? (
          <>
            {/* Summary strip */}
            <View style={styles.summaryStrip}>
              <SumCard icon="currency-usd" label="Stock inmovilizado" value={sol(totalInmovilizado)} alert={donorsConAlerta > 0} />
              <SumCard icon="shield-alert-outline" label="Riesgo integridad" value={integrityScore !== null ? `${integrityScore}/100` : '—'} alert={(integrity?.actasSinHash ?? 0) > 0} />
              <SumCard icon="alert-box-outline" label="Sobrestock activo" value={String(overstock?.length ?? '—')} alert={(overstock?.length ?? 0) > 2} />
              <SumCard icon="file-document-multiple-outline" label="Requerim. pendientes" value={String(pendingApprovalOrderCount)} alert={pendingApprovalOrderCount > 0} />
            </View>

            {/* Section tabs */}
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.sectionTabs}>
              {SECTIONS.map((sec) => (
                <Pressable
                  key={sec.id}
                  accessibilityRole="button"
                  accessibilityState={{ selected: activeSection === sec.id }}
                  onPress={() => setActiveSection(sec.id)}
                  style={[styles.sectionTab, activeSection === sec.id && styles.sectionTabActive]}
                >
                  <MaterialCommunityIcons
                    name={sec.icon as any}
                    size={16}
                    color={activeSection === sec.id ? colors.onPrimary : colors.textSecondary}
                  />
                  <Text style={[styles.sectionTabText, activeSection === sec.id && styles.sectionTabTextActive]}>
                    {sec.label}
                  </Text>
                  {!!sec.badge && sec.badge > 0 && (
                    <View style={styles.sectionBadge}>
                      <Text style={styles.sectionBadgeText}>{sec.badge}</Text>
                    </View>
                  )}
                </Pressable>
              ))}
            </ScrollView>

            {/* ── 1. DONOR ACCOUNTABILITY ──────────────────────────────── */}
            {activeSection === 'DONOR' && (
              <View style={styles.section}>
                <SectionHeading
                  icon="account-tie-outline"
                  title="Trazabilidad por Inversor"
                  subtitle="Monto donado vs. entregado con acta firmada vs. stock inmovilizado"
                />
                {donors === null ? <Loader /> : donors.length === 0 ? (
                  <EmptyState icon="hand-heart-outline" text="No hay aportes confirmados por inversores externos aún." />
                ) : (
                  <View style={[styles.cardList, isDesktop && styles.cardGrid]}>
                    {donors.map((d, i) => (
                      <View key={i} style={[styles.card, d.alertaInmovilizacion && styles.cardAlert]}>
                        {d.alertaInmovilizacion && (
                          <View style={styles.alertTopBanner}>
                            <MaterialCommunityIcons name="clock-alert-outline" size={14} color={colors.error} />
                            <Text style={styles.alertTopText}>
                              Stock inmovilizado &gt;30 días ({days(d.diasDesdeRecepcion)})
                            </Text>
                          </View>
                        )}
                        <Text style={styles.cardTitle}>{d.inversorNombre}</Text>
                        <Text style={styles.cardSubtitle}>{d.insumoNombre} · {d.almacenNombre}</Text>

                        <View style={styles.triRow}>
                          <MetricPill label="Donado" value={sol(d.montoDonadoPen)} qty={`${d.cantidadTotal} ${d.insumoUnidad}`} color={colors.primary} />
                          <MetricPill label="Entregado c/Acta" value={sol(d.montoEntregadoConActaPen)} qty={`${d.cantidadDespachada} ${d.insumoUnidad}`} color={colors.online} />
                          <MetricPill label="Inmovilizado" value={sol(d.montoInmovilizadoPen)} qty={`${d.cantidadInmovilizada} ${d.insumoUnidad}`} color={d.alertaInmovilizacion ? colors.error : colors.offline} />
                        </View>

                        {/* Progress bar: delivered / donated */}
                        {d.cantidadTotal > 0 && (
                          <View style={styles.progressTrack}>
                            <View style={[styles.progressBar, {
                              width: `${Math.min(100, (d.cantidadDespachada / d.cantidadTotal) * 100)}%` as any,
                              backgroundColor: colors.online,
                            }]} />
                          </View>
                        )}

                        <View style={styles.impactRow}>
                          <MaterialCommunityIcons name="map-marker-multiple-outline" size={13} color={colors.textSecondary} />
                          <Text style={styles.impactText} numberOfLines={2}>{d.caseriosImpactados}</Text>
                        </View>
                      </View>
                    ))}
                  </View>
                )}
              </View>
            )}

            {/* ── 2. TERRITORIAL DISTRIBUTION ─────────────────────────── */}
            {activeSection === 'TERRITORIAL' && (
              <View style={styles.section}>
                <SectionHeading
                  icon="map-marker-multiple-outline"
                  title="Equidad Territorial"
                  subtitle="Distribución de la inversión ejecutada entre sedes — detecta sub-atención o concentración"
                />
                {territorial === null ? <Loader /> : (
                  <View style={styles.cardList}>
                    {territorial.map((row, i) => (
                      <View key={i} style={styles.card}>
                        <View style={styles.cardTopRow}>
                          <Text style={styles.cardTitle}>{row.almacenNombre}</Text>
                          <Text style={styles.pctBig}>{pct(row.pctDelTotal)}</Text>
                        </View>
                        <Text style={styles.cardSubtitle}>{row.almacenUbicacion}</Text>
                        <View style={styles.progressTrack}>
                          <View style={[styles.progressBar, {
                            width: `${Math.min(100, row.pctDelTotal)}%` as any,
                            backgroundColor: row.pctDelTotal < 15
                              ? colors.error
                              : row.pctDelTotal > 60
                                ? colors.offline
                                : colors.online,
                          }]} />
                        </View>
                        <View style={styles.inlineStats}>
                          <InlineStat label="Monto ejecutado" value={sol(row.montoEjecutadoPen)} />
                          <InlineStat label="Movimientos" value={String(row.cantidadMovimientos)} />
                          <InlineStat label="Proyectos activos" value={String(row.cantidadProyectosActivos)} />
                        </View>
                        {row.pctDelTotal < 15 && row.pctDelTotal > 0 && (
                          <View style={styles.alertBanner}>
                            <MaterialCommunityIcons name="alert-outline" size={14} color={colors.error} />
                            <Text style={styles.alertBannerText}>Sede sub-atendida — revisar asignación de recursos</Text>
                          </View>
                        )}
                        {row.pctDelTotal > 60 && (
                          <View style={[styles.alertBanner, styles.alertBannerWarning]}>
                            <MaterialCommunityIcons name="alert-outline" size={14} color={colors.offline} />
                            <Text style={[styles.alertBannerText, { color: colors.offline }]}>Concentración elevada — considerar redistribución</Text>
                          </View>
                        )}
                      </View>
                    ))}
                  </View>
                )}
              </View>
            )}

            {/* ── 3. INTEGRITY RISKS ───────────────────────────────────── */}
            {activeSection === 'INTEGRITY' && (
              <View style={styles.section}>
                <SectionHeading
                  icon="shield-check-outline"
                  title="Semáforo de Integridad y Mermas"
                  subtitle="Entregas incompletas, actas sin sello criptográfico y mermas acumuladas"
                />
                {integrity === null ? <Loader /> : (
                  <View style={[styles.cardList, isDesktop && styles.cardGrid]}>
                    <IntegrityCard
                      icon="scale-unbalanced"
                      title="Mermas en tránsito"
                      value={sol(integrity.montoMermasPen)}
                      detail={`${integrity.totalMermasRegistradas} envíos con faltante confirmado`}
                      severity={integrity.totalMermasRegistradas > 0 ? 'danger' : 'ok'}
                    />
                    <IntegrityCard
                      icon="file-certificate-outline"
                      title="Actas sin sello SHA-256"
                      value={String(integrity.actasSinHash)}
                      detail="Salidas sin hash criptográfico de salida"
                      severity={integrity.actasSinHash > 0 ? 'warning' : 'ok'}
                    />
                    <IntegrityCard
                      icon="camera-off-outline"
                      title="Actas sin fotografía"
                      value={String(integrity.actasSinFoto)}
                      detail="Salidas sin evidencia fotográfica de carga"
                      severity={integrity.actasSinFoto > 2 ? 'warning' : 'ok'}
                    />
                    <IntegrityCard
                      icon="draw-pen"
                      title="Entregas sin firma"
                      value={String(integrity.actasSinFirmaEntrega)}
                      detail="Actas de Entrega sin firma del responsable del proyecto"
                      severity={integrity.actasSinFirmaEntrega > 0 ? 'danger' : 'ok'}
                    />
                    <IntegrityCard
                      icon="truck-alert-outline"
                      title="Entregas parciales"
                      value={String(integrity.entregasParciales)}
                      detail={`Monto no entregado: ${sol(integrity.montoEntregasParciales)}`}
                      severity={integrity.entregasParciales > 0 ? 'warning' : 'ok'}
                    />
                  </View>
                )}
              </View>
            )}

            {/* ── 4. OVERSTOCK / REASIGNACIÓN ──────────────────────────── */}
            {activeSection === 'OVERSTOCK' && (
              <View style={styles.section}>
                <SectionHeading
                  icon="package-variant-closed"
                  title="Motor de Reasignación"
                  subtitle="Insumos excedentes o sin movimiento · Recomendación de transferencia o apertura de proyecto"
                />
                {overstock === null ? <Loader /> : overstock.length === 0 ? (
                  <EmptyState icon="check-circle-outline" text="No hay insumos en sobrestock ni materiales inmovilizados." />
                ) : (
                  <View style={[styles.cardList, isDesktop && styles.cardGrid]}>
                    {overstock.map((row) => {
                      return (
                        <View key={row.insumoId} style={[styles.card, styles.cardOverstock]}>
                          <View style={styles.cardTopRow}>
                            <View style={{ flex: 1, gap: 2 }}>
                              <Text style={styles.cardTitle} numberOfLines={1}>{row.insumoNombre}</Text>
                              <Text style={styles.cardSubtitle}>{row.almacenNombre} · {row.insumoCodigo}</Text>
                            </View>
                            <View style={[styles.recomBadge, { borderColor: RECOM_COLOR[row.recomendacion] }]}>
                              <Text style={[styles.recomText, { color: RECOM_COLOR[row.recomendacion] }]}>
                                {RECOM_LABEL[row.recomendacion]}
                              </Text>
                            </View>
                          </View>
                          <View style={styles.inlineStats}>
                            <InlineStat label="Stock actual" value={`${row.stockActual} ${row.unidad}`} />
                            <InlineStat label="Excedente" value={`${row.excedente} ${row.unidad}`} highlight />
                            <InlineStat label="Valor en almacén" value={sol(row.valorStockPen)} />
                            <InlineStat label="Sin movimiento" value={days(row.diasSinMovimiento)} />
                          </View>
                          {/* CTA: open DecisionGerencialModal if there's a matching surplus */}
                          {row.esExcedente && (
                            <Pressable
                              accessibilityRole="button"
                              onPress={() => {
                                // Build a synthetic InventoryBalance to pass to DecisionGerencialModal
                                const syntheticBalance = {
                                  id: row.insumoId,
                                  codigo: row.insumoCodigo,
                                  nombre: row.insumoNombre,
                                  categoria: row.insumoCategoria as any,
                                  unidad: row.unidad,
                                  stockActual: row.stockActual,
                                  stockMinimo: row.stockMinimo,
                                  costoUnitarioPen: row.costoUnitarioPen,
                                  almacenId: row.almacenId,
                                  almacenNombre: row.almacenNombre,
                                  cantidadSolicitada: 0,
                                  diferencia: row.excedente,
                                  estadoBalance: 'EXCEDENTE' as const,
                                };
                                setDecisionTarget({ mode: 'DONATION', item: syntheticBalance });
                              }}
                              style={({ pressed }) => [styles.ctaButton, pressed && { opacity: 0.82 }]}
                            >
                              <MaterialCommunityIcons name="gavel" size={16} color={colors.onPrimary} />
                              <Text style={styles.ctaButtonText}>Registrar decisión gerencial</Text>
                            </Pressable>
                          )}
                        </View>
                      );
                    })}
                  </View>
                )}
              </View>
            )}

            {/* ── 5. BITÁCORA DE DECISIONES ────────────────────────────── */}
            {activeSection === 'DECISIONS' && (
              <View style={styles.section}>
                <SectionHeading
                  icon="gavel"
                  title="Bitácora de Decisiones Gerenciales"
                  subtitle="Historial auditable de gobierno de recursos y reasignaciones"
                />
                {/* Pending action triggers */}
                {deficits.length > 0 && (
                  <View style={styles.pendingActions}>
                    <Text style={styles.pendingTitle}>Alertas que requieren resolución</Text>
                    {deficits.slice(0, 3).map((item) => (
                      <Pressable
                        key={item.id}
                        accessibilityRole="button"
                        onPress={() => setDecisionTarget({ mode: 'DEFICIT', item })}
                        style={({ pressed }) => [styles.linkCard, pressed && { opacity: 0.82 }]}
                      >
                        <View style={[styles.linkIcon, { backgroundColor: colors.dangerBackground }]}>
                          <MaterialCommunityIcons name="alert-outline" size={18} color={colors.error} />
                        </View>
                        <View style={styles.linkCopy}>
                          <Text style={styles.linkTitle}>Déficit: {item.nombre}</Text>
                          <Text style={styles.linkDetail}>{Math.abs(item.diferencia)} {item.unidad} de diferencia · {item.almacenNombre}</Text>
                        </View>
                        <Text style={styles.linkCta}>Aprobar abastecimiento</Text>
                        <MaterialCommunityIcons name="chevron-right" size={18} color={colors.textSecondary} />
                      </Pressable>
                    ))}
                  </View>
                )}
                {decisions === null ? <Loader /> : decisions.length === 0 ? (
                  <EmptyState icon="clipboard-text-clock-outline" text="Las decisiones aprobadas aparecerán en esta bitácora." />
                ) : (
                  <View style={[styles.cardList, isDesktop && styles.cardGrid]}>
                    {decisions.map((d) => (
                      <DecisionRow key={d.id} decision={d} />
                    ))}
                  </View>
                )}
              </View>
            )}
          </>
        ) : (
          /* ══════ OPERARIO VIEW ═══════════════════════════════════════════ */
          <>
            <View style={styles.readOnlyBanner}>
              <MaterialCommunityIcons name="eye-outline" size={19} color={colors.primary} />
              <Text style={styles.readOnlyText}>
                Vista de solo lectura · Las decisiones gerenciales las ejecuta la administración.
              </Text>
            </View>
            <View style={styles.sedeCard}>
              <View style={styles.sedeIcon}>
                <MaterialCommunityIcons name="map-marker-outline" size={20} color={colors.onPrimary} />
              </View>
              <View style={styles.sedeCopy}>
                <Text style={styles.sedeTitle}>Sede: {user?.sedeAsignada ?? '—'}</Text>
                <Text style={styles.sedeDetail}>
                  {sedeSummary
                    ? `${sedeSummary.itemCount} insumos · ${sedeSummary.lowStockCount} por reponer`
                    : 'Sin almacén asociado.'}
                </Text>
              </View>
            </View>
            <SectionHeading icon="alert-outline" title="Alertas operativas" subtitle="Déficits, envíos y entregas que requieren tu atención" />
            {deficits.length === 0 && incomplete === 0 && inTransit === 0 ? (
              <EmptyState icon="check-circle-outline" text="Tu sede no presenta alertas operativas activas." />
            ) : (
              <View style={styles.cardList}>
                {deficits.map((item) => (
                  <Pressable
                    key={item.id}
                    accessibilityRole="button"
                    onPress={() => navigation.navigate('Requerimientos', {
                      createOrder: true,
                      deficitPrefill: { insumoId: item.id, cantidad: Math.abs(item.diferencia) },
                    })}
                    style={({ pressed }) => [styles.linkCard, pressed && { opacity: 0.82 }]}
                  >
                    <View style={[styles.linkIcon, { backgroundColor: colors.dangerBackground }]}>
                      <MaterialCommunityIcons name="alert-outline" size={18} color={colors.error} />
                    </View>
                    <View style={styles.linkCopy}>
                      <Text style={styles.linkTitle}>Déficit: {item.nombre}</Text>
                      <Text style={styles.linkDetail}>{Math.abs(item.diferencia)} {item.unidad} · {item.almacenNombre}</Text>
                    </View>
                    <Text style={styles.linkCta}>Crear requerimiento</Text>
                    <MaterialCommunityIcons name="chevron-right" size={18} color={colors.textSecondary} />
                  </Pressable>
                ))}
                {incomplete > 0 && (
                  <Pressable
                    accessibilityRole="button"
                    onPress={() => navigation.navigate('Warehouses', {})}
                    style={({ pressed }) => [styles.linkCard, pressed && { opacity: 0.82 }]}
                  >
                    <View style={[styles.linkIcon, { backgroundColor: colors.warningBackground }]}>
                      <MaterialCommunityIcons name="truck-alert-outline" size={18} color={colors.offline} />
                    </View>
                    <View style={styles.linkCopy}>
                      <Text style={styles.linkTitle}>Entregas con observación</Text>
                      <Text style={styles.linkDetail}>{incomplete} envíos con conformidad parcial</Text>
                    </View>
                    <Text style={[styles.linkCta, { color: colors.offline }]}>Ver en almacén</Text>
                    <MaterialCommunityIcons name="chevron-right" size={18} color={colors.textSecondary} />
                  </Pressable>
                )}
              </View>
            )}
          </>
        )}
      </ScrollView>

      {decisionTarget && (
        <DecisionGerencialModal
          key={`${decisionTarget.mode}-${decisionTarget.item.id}`}
          visible
          mode={decisionTarget.mode}
          item={decisionTarget.item}
          onClose={() => setDecisionTarget(null)}
          onSaved={() => { setDecisionTarget(null); void loadAll(); }}
        />
      )}
    </SafeAreaView>
  );
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

function Loader() {
  return (
    <View style={styles.loading}>
      <ActivityIndicator color={colors.primary} />
    </View>
  );
}

function EmptyState({ icon, text }: { icon: string; text: string }) {
  return (
    <View style={styles.empty}>
      <MaterialCommunityIcons name={icon as any} size={24} color={colors.textSecondary} />
      <Text style={styles.emptyText}>{text}</Text>
    </View>
  );
}

function SumCard({ icon, label, value, alert }: { icon: string; label: string; value: string; alert?: boolean }) {
  return (
    <View style={[styles.sumCard, alert && styles.sumCardAlert]}>
      <MaterialCommunityIcons name={icon as any} size={18} color={alert ? colors.error : colors.primary} />
      <Text style={[styles.sumValue, alert && styles.sumValueAlert]}>{value}</Text>
      <Text style={styles.sumLabel}>{label}</Text>
    </View>
  );
}

function SectionHeading({ icon, title, subtitle }: { icon: string; title: string; subtitle: string }) {
  return (
    <View style={styles.sectionHead}>
      <View style={styles.sectionHeadIcon}>
        <MaterialCommunityIcons name={icon as any} size={18} color={colors.primary} />
      </View>
      <View style={{ flex: 1, gap: 2 }}>
        <Text style={styles.sectionTitle}>{title}</Text>
        <Text style={styles.sectionSubtitle}>{subtitle}</Text>
      </View>
    </View>
  );
}

function MetricPill({ label, value, qty, color }: { label: string; value: string; qty: string; color: string }) {
  return (
    <View style={styles.metricPill}>
      <Text style={styles.metricPillLabel}>{label}</Text>
      <Text style={[styles.metricPillValue, { color }]}>{value}</Text>
      <Text style={styles.metricPillQty}>{qty}</Text>
    </View>
  );
}

function InlineStat({ label, value, highlight }: { label: string; value: string; highlight?: boolean }) {
  return (
    <View style={styles.inlineStat}>
      <Text style={styles.inlineStatLabel}>{label}</Text>
      <Text style={[styles.inlineStatValue, highlight && styles.inlineStatValueHL]}>{value}</Text>
    </View>
  );
}

function IntegrityCard({
  icon, title, value, detail, severity,
}: { icon: string; title: string; value: string; detail: string; severity: 'ok' | 'warning' | 'danger' }) {
  const bg = severity === 'ok' ? colors.accentLight : severity === 'warning' ? colors.warningBackground : colors.dangerBackground;
  const textColor = severity === 'ok' ? colors.online : severity === 'warning' ? colors.offline : colors.error;
  return (
    <View style={[styles.integrityCard, { backgroundColor: bg }]}>
      <View style={styles.integrityTop}>
        <MaterialCommunityIcons name={icon as any} size={20} color={textColor} />
        <Text style={[styles.integrityValue, { color: textColor }]}>{value}</Text>
      </View>
      <Text style={styles.integrityTitle}>{title}</Text>
      <Text style={styles.integrityDetail}>{detail}</Text>
    </View>
  );
}

const dateFmt = new Intl.DateTimeFormat('es-PE', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });

function DecisionRow({ decision }: { decision: DecisionGerencial }) {
  return (
    <View style={styles.decisionRow}>
      <View style={styles.decisionIcon}>
        <MaterialCommunityIcons
          name={decision.tipo === 'NUEVO_PROYECTO_DONACION' || decision.tipo === 'APERTURA_PROYECTO_DONACION' ? 'sprout-outline' : 'cart-check'}
          size={18}
          color={colors.primary}
        />
      </View>
      <View style={{ flex: 1, gap: 2 }}>
        <Text style={styles.decisionTitle} numberOfLines={2}>{decision.titulo}</Text>
        <Text style={styles.decisionDetail} numberOfLines={2}>{decision.detalle}</Text>
        <Text style={styles.decisionMeta}>
          {decision.caserioOProyectoDestino ?? 'Gestión'} · {dateFmt.format(new Date(decision.fechaHora))}
        </Text>
        <Text style={styles.decisionBy}>{decision.decididoPorNombre}</Text>
      </View>
      <View style={styles.approvedBadge}>
        <Text style={styles.approvedBadgeText}>APROBADA</Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: colors.background },
  page: { padding: spacing.md, paddingBottom: spacing.xl, gap: spacing.md },
  pageDesktop: { maxWidth: 1280, width: '100%', alignSelf: 'center' },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.sm },
  headerCopy: { flex: 1, gap: 3 },
  eyebrow: { color: colors.primary, fontSize: 10, fontWeight: '800', letterSpacing: 1 },
  title: { color: colors.text, fontSize: 22, fontWeight: '800' },
  subtitle: { color: colors.textSecondary, fontSize: 12, lineHeight: 17 },
  headerIcon: { width: 54, height: 54, alignItems: 'center', justifyContent: 'center', borderRadius: 16, backgroundColor: colors.primaryLight },
  errorBanner: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, padding: spacing.sm, borderRadius: 11, backgroundColor: colors.dangerBackground },
  errorText: { flex: 1, color: colors.error, fontSize: 11, lineHeight: 16 },
  summaryStrip: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  sumCard: { flex: 1, minWidth: 130, gap: 3, padding: 11, borderRadius: 13, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface },
  sumCardAlert: { borderColor: '#F1D2CF', backgroundColor: colors.dangerBackground },
  sumValue: { color: colors.text, fontSize: 15, fontWeight: '800' },
  sumValueAlert: { color: colors.error },
  sumLabel: { color: colors.textSecondary, fontSize: 9, lineHeight: 12 },
  sectionTabs: { gap: spacing.sm, paddingVertical: 2 },
  sectionTab: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 14, paddingVertical: 8, borderRadius: 20, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface },
  sectionTabActive: { borderColor: colors.primary, backgroundColor: colors.primary },
  sectionTabText: { color: colors.textSecondary, fontSize: 11, fontWeight: '700' },
  sectionTabTextActive: { color: colors.onPrimary },
  sectionBadge: { minWidth: 18, height: 18, borderRadius: 9, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 4, backgroundColor: colors.error },
  sectionBadgeText: { color: colors.onPrimary, fontSize: 9, fontWeight: '800' },
  section: { gap: spacing.md },
  sectionHead: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.sm },
  sectionHeadIcon: { width: 36, height: 36, alignItems: 'center', justifyContent: 'center', borderRadius: 11, backgroundColor: colors.primaryLight },
  sectionTitle: { color: colors.text, fontSize: 15, fontWeight: '800' },
  sectionSubtitle: { color: colors.textSecondary, fontSize: 10, lineHeight: 14 },
  cardList: { gap: spacing.sm },
  cardGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.md },
  card: { padding: 13, borderRadius: 14, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface, gap: 9, flexBasis: '100%' },
  cardAlert: { borderColor: '#F1D2CF', borderTopWidth: 4, borderTopColor: colors.error },
  cardOverstock: { borderColor: colors.warningBackground, borderTopWidth: 3, borderTopColor: colors.offline },
  cardTopRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.sm },
  cardTitle: { color: colors.text, fontSize: 13, fontWeight: '800' },
  cardSubtitle: { color: colors.textSecondary, fontSize: 10 },
  alertTopBanner: { flexDirection: 'row', alignItems: 'center', gap: 6, padding: 7, borderRadius: 9, backgroundColor: colors.dangerBackground },
  alertTopText: { flex: 1, color: colors.error, fontSize: 10, fontWeight: '700' },
  triRow: { flexDirection: 'row', gap: spacing.sm },
  metricPill: { flex: 1, gap: 2, padding: 7, borderRadius: 10, backgroundColor: colors.background },
  metricPillLabel: { color: colors.textSecondary, fontSize: 8, fontWeight: '700', letterSpacing: 0.4 },
  metricPillValue: { fontSize: 12, fontWeight: '800' },
  metricPillQty: { color: colors.textSecondary, fontSize: 9 },
  progressTrack: { height: 7, borderRadius: 4, backgroundColor: colors.border, overflow: 'hidden' },
  progressBar: { height: '100%', borderRadius: 4 },
  pctBig: { color: colors.primary, fontSize: 18, fontWeight: '800' },
  impactRow: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  impactText: { flex: 1, color: colors.textSecondary, fontSize: 10, lineHeight: 14 },
  inlineStats: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  inlineStat: { gap: 2, minWidth: 70 },
  inlineStatLabel: { color: colors.textSecondary, fontSize: 8, fontWeight: '700', letterSpacing: 0.4 },
  inlineStatValue: { color: colors.text, fontSize: 11, fontWeight: '700' },
  inlineStatValueHL: { color: colors.offline },
  alertBanner: { flexDirection: 'row', alignItems: 'center', gap: 6, padding: 8, borderRadius: 9, backgroundColor: colors.dangerBackground },
  alertBannerWarning: { backgroundColor: colors.warningBackground },
  alertBannerText: { flex: 1, color: colors.error, fontSize: 10, lineHeight: 14 },
  integrityCard: { flex: 1, minWidth: 140, gap: 5, padding: 12, borderRadius: 13, flexBasis: '48%' },
  integrityTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  integrityValue: { fontSize: 22, fontWeight: '800' },
  integrityTitle: { color: colors.text, fontSize: 11, fontWeight: '800' },
  integrityDetail: { color: colors.textSecondary, fontSize: 9, lineHeight: 13 },
  recomBadge: { paddingHorizontal: 8, paddingVertical: 4, borderRadius: 9, borderWidth: 1 },
  recomText: { fontSize: 9, fontWeight: '800' },
  ctaButton: { minHeight: 42, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: spacing.sm, borderRadius: 11, backgroundColor: colors.primary },
  ctaButtonText: { color: colors.onPrimary, fontSize: 12, fontWeight: '800' },
  pendingActions: { gap: spacing.sm, padding: 12, borderRadius: 13, backgroundColor: colors.dangerBackground },
  pendingTitle: { color: colors.error, fontSize: 10, fontWeight: '800', letterSpacing: 0.5 },
  linkCard: { minHeight: 60, flexDirection: 'row', alignItems: 'center', gap: spacing.sm, padding: 11, borderRadius: 13, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface },
  linkIcon: { width: 38, height: 38, alignItems: 'center', justifyContent: 'center', borderRadius: 11 },
  linkCopy: { flex: 1, gap: 2 },
  linkTitle: { color: colors.text, fontSize: 12, fontWeight: '800' },
  linkDetail: { color: colors.textSecondary, fontSize: 10 },
  linkCta: { color: colors.primary, fontSize: 9, fontWeight: '800' },
  decisionRow: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.sm, padding: 12, borderRadius: 13, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface },
  decisionIcon: { width: 36, height: 36, alignItems: 'center', justifyContent: 'center', borderRadius: 11, backgroundColor: colors.primaryLight },
  decisionTitle: { color: colors.text, fontSize: 12, fontWeight: '800', lineHeight: 17 },
  decisionDetail: { color: colors.textSecondary, fontSize: 10, lineHeight: 14 },
  decisionMeta: { color: colors.primary, fontSize: 9, fontWeight: '700' },
  decisionBy: { color: colors.textSecondary, fontSize: 8 },
  approvedBadge: { paddingHorizontal: 7, paddingVertical: 3, borderRadius: 8, backgroundColor: colors.accentLight },
  approvedBadgeText: { color: colors.online, fontSize: 8, fontWeight: '800' },
  loading: { minHeight: 120, alignItems: 'center', justifyContent: 'center' },
  empty: { minHeight: 100, flexDirection: 'row', alignItems: 'center', gap: 9, padding: 14, borderRadius: 13, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface },
  emptyText: { flex: 1, color: colors.textSecondary, fontSize: 11, lineHeight: 16 },
  readOnlyBanner: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, padding: spacing.sm, borderRadius: 11, backgroundColor: colors.primaryLight },
  readOnlyText: { flex: 1, color: colors.text, fontSize: 11, lineHeight: 16 },
  sedeCard: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, padding: 14, borderRadius: 16, backgroundColor: colors.primary },
  sedeIcon: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center', borderRadius: 12, backgroundColor: 'rgba(255,255,255,0.16)' },
  sedeCopy: { flex: 1, gap: 2 },
  sedeTitle: { color: colors.onPrimary, fontSize: 14, fontWeight: '800' },
  sedeDetail: { color: '#DCEBE2', fontSize: 11 },
});
