import { useCallback, useEffect, useRef, useState } from 'react';
import { useFocusEffect, useIsFocused } from '@react-navigation/native';
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { SafeAreaView } from 'react-native-safe-area-context';
import type { EjeProyecto, ProyectoKPIs } from '../core/types';
import { colors, spacing } from '../core/theme';
import { useResponsiveLayout } from '../core/responsive';
import { getProjectKPIs } from '../database/db';
import { useSyncStatus } from '../services/sync/SyncProvider';

const solesFormatter = new Intl.NumberFormat('es-PE', {
  style: 'currency',
  currency: 'PEN',
  maximumFractionDigits: 0,
});

function formatSoles(value: number): string {
  return solesFormatter.format(value);
}

function formatPct(value: number): string {
  return `${value.toFixed(1)} %`;
}

type SortKey = 'brecha' | 'ejecucion' | 'avance' | 'fillRate' | 'nombre';

const EJE_COLORS: Record<EjeProyecto, string> = {
  'Salud': '#A43D38',
  'Agricultura': colors.primary,
  'Educación': '#76512C',
  'Agua y saneamiento': '#24647C',
};

const EJE_BG: Record<EjeProyecto, string> = {
  'Salud': '#F9EAE8',
  'Agricultura': colors.primaryLight,
  'Educación': '#F4EBDD',
  'Agua y saneamiento': '#E4F1F5',
};

/**
 * Módulo "Supervisión de Proyectos Activos y Ejecución de Gasto" (Proceso 4).
 * Solo ADMIN — el OPERARIO no ve este módulo.
 *
 * KPIs por proyecto:
 * a) Ejecución presupuestal valorizada (monto despachado vs. presupuesto asignado)
 * b) Índice de Eficiencia Físico-Financiera (% avance físico vs % recursos consumidos)
 * c) Fill Rate de requerimientos (solicitudes atendidas / total creadas)
 */
export default function SupervisionProyectosScreen() {
  const { isDesktop } = useResponsiveLayout();
  const { refreshTrigger } = useSyncStatus();
  const isFocused = useIsFocused();
  const [kpis, setKpis] = useState<ProyectoKPIs[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [sortBy, setSortBy] = useState<SortKey>('brecha');
  const [selectedEje, setSelectedEje] = useState<EjeProyecto | 'Todos'>('Todos');
  const lastTrigger = useRef(refreshTrigger);

  const loadKpis = useCallback(async (isActive: () => boolean = () => true) => {
    try {
      const rows = await getProjectKPIs();
      if (isActive()) {
        setKpis(rows);
        setError(null);
      }
    } catch (err) {
      if (isActive()) {
        setError(err instanceof Error ? err.message : 'No se pudieron calcular los KPIs.');
      }
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      let active = true;
      void loadKpis(() => active);
      return () => { active = false; };
    }, [loadKpis]),
  );

  useEffect(() => {
    if (!isFocused || lastTrigger.current === refreshTrigger) return undefined;
    lastTrigger.current = refreshTrigger;
    let active = true;
    void loadKpis(() => active);
    return () => { active = false; };
  }, [isFocused, loadKpis, refreshTrigger]);

  // Summary metrics
  const totalPresupuesto = (kpis ?? []).reduce((s, p) => s + p.presupuestoAsignadoPen, 0);
  const totalDespachado = (kpis ?? []).reduce((s, p) => s + p.montoValorizadoDespachadoPen, 0);
  const proyectosConAlerta = (kpis ?? []).filter((p) => p.alertaSobreejercicio).length;
  const avgFillRate = kpis && kpis.length > 0
    ? kpis.reduce((s, p) => s + p.fillRatePct, 0) / kpis.length
    : 0;

  // Filter + sort
  const ejes: (EjeProyecto | 'Todos')[] = ['Todos', 'Salud', 'Agricultura', 'Educación', 'Agua y saneamiento'];
  const filtered = (kpis ?? [])
    .filter((p) => {
      const matchEje = selectedEje === 'Todos' || p.eje === selectedEje;
      const q = search.trim().toLocaleLowerCase();
      const matchSearch = !q || `${p.proyectoNombre} ${p.caserio}`.toLocaleLowerCase().includes(q);
      return matchEje && matchSearch;
    })
    .sort((a, b) => {
      switch (sortBy) {
        case 'brecha': return b.brechaEficiencia - a.brechaEficiencia;
        case 'ejecucion': return b.pctEjecucionPresupuestal - a.pctEjecucionPresupuestal;
        case 'avance': return b.pctAvanceFisico - a.pctAvanceFisico;
        case 'fillRate': return b.fillRatePct - a.fillRatePct;
        default: return a.proyectoNombre.localeCompare(b.proyectoNombre);
      }
    });

  return (
    <SafeAreaView edges={['left', 'right', 'bottom']} style={styles.safeArea}>
      <ScrollView
        contentContainerStyle={[styles.page, isDesktop && styles.pageDesktop]}
        showsVerticalScrollIndicator={false}
      >
        {/* Header */}
        <View style={styles.header}>
          <View style={styles.headerCopy}>
            <Text style={styles.eyebrow}>SUPERVISIÓN GERENCIAL</Text>
            <Text style={styles.title}>Ejecución de proyectos</Text>
            <Text style={styles.subtitle}>
              Presupuesto, avance físico y eficiencia financiera por proyecto activo.
            </Text>
          </View>
          <View style={styles.headerIcon}>
            <MaterialCommunityIcons name="chart-areaspline" size={25} color={colors.primary} />
          </View>
        </View>

        {/* Summary cards */}
        {kpis !== null && (
          <View style={styles.summaryRow}>
            <SummaryCard
              icon="currency-usd"
              label="Presupuesto total"
              value={formatSoles(totalPresupuesto)}
              tint={colors.primaryLight}
              iconColor={colors.primary}
            />
            <SummaryCard
              icon="truck-fast-outline"
              label="Monto despachado"
              value={formatSoles(totalDespachado)}
              tint="#E4F1F5"
              iconColor="#24647C"
            />
            <SummaryCard
              icon="alert-outline"
              label="Proyectos con alerta"
              value={String(proyectosConAlerta)}
              tint={proyectosConAlerta > 0 ? colors.dangerBackground : colors.accentLight}
              iconColor={proyectosConAlerta > 0 ? colors.error : colors.online}
            />
            <SummaryCard
              icon="package-variant-closed"
              label="Fill Rate promedio"
              value={formatPct(avgFillRate)}
              tint="#F4EBDD"
              iconColor={colors.earth}
            />
          </View>
        )}

        {/* Filters */}
        <View style={styles.searchBox}>
          <MaterialCommunityIcons name="magnify" size={19} color={colors.textSecondary} />
          <TextInput
            accessibilityLabel="Buscar proyectos"
            value={search}
            onChangeText={setSearch}
            placeholder="Buscar por proyecto o caserío"
            placeholderTextColor={colors.textSecondary}
            style={styles.searchInput}
          />
        </View>

        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.filterRow}>
          {ejes.map((eje) => (
            <Pressable
              key={eje}
              accessibilityRole="button"
              accessibilityState={{ selected: selectedEje === eje }}
              onPress={() => setSelectedEje(eje)}
              style={[styles.filterChip, selectedEje === eje && styles.filterChipSelected]}
            >
              <Text style={[styles.filterChipText, selectedEje === eje && styles.filterChipTextSelected]}>{eje}</Text>
            </Pressable>
          ))}
        </ScrollView>

        {/* Sort */}
        <View style={styles.sortRow}>
          <Text style={styles.sortLabel}>Ordenar por:</Text>
          {([
            ['brecha', 'Mayor alerta'],
            ['ejecucion', 'Ejecución S/'],
            ['avance', '% Avance físico'],
            ['fillRate', 'Fill Rate'],
            ['nombre', 'Nombre'],
          ] as [SortKey, string][]).map(([key, label]) => (
            <Pressable
              key={key}
              accessibilityRole="button"
              accessibilityState={{ selected: sortBy === key }}
              onPress={() => setSortBy(key)}
              style={[styles.sortChip, sortBy === key && styles.sortChipSelected]}
            >
              <Text style={[styles.sortChipText, sortBy === key && styles.sortChipTextSelected]}>
                {label}
              </Text>
            </Pressable>
          ))}
        </View>

        {/* Body */}
        {error && (
          <View style={styles.errorBanner}>
            <MaterialCommunityIcons name="alert-circle-outline" size={18} color={colors.error} />
            <Text style={styles.errorText}>{error}</Text>
          </View>
        )}
        {kpis === null && !error ? (
          <View style={styles.loading}>
            <ActivityIndicator size="large" color={colors.primary} />
            <Text style={styles.loadingText}>Calculando KPIs de proyectos…</Text>
          </View>
        ) : filtered.length === 0 ? (
          <View style={styles.empty}>
            <MaterialCommunityIcons name="folder-open-outline" size={32} color={colors.textSecondary} />
            <Text style={styles.emptyText}>No hay proyectos que coincidan con el filtro.</Text>
          </View>
        ) : (
          <View style={[styles.kpiList, isDesktop && styles.kpiGrid]}>
            {filtered.map((kpi) => (
              <KpiCard key={kpi.proyectoId} kpi={kpi} />
            ))}
          </View>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

// ─── Summary card ─────────────────────────────────────────────────────────────

function SummaryCard({
  icon, label, value, tint, iconColor,
}: { icon: string; label: string; value: string; tint: string; iconColor: string }) {
  return (
    <View style={[styles.summaryCard, { borderColor: tint }]}>
      <View style={[styles.summaryIconWrap, { backgroundColor: tint }]}>
        <MaterialCommunityIcons name={icon as any} size={18} color={iconColor} />
      </View>
      <Text style={styles.summaryValue} numberOfLines={1} adjustsFontSizeToFit>{value}</Text>
      <Text style={styles.summaryLabel} numberOfLines={2}>{label}</Text>
    </View>
  );
}

// ─── Project KPI card ─────────────────────────────────────────────────────────

function KpiCard({ kpi }: { kpi: ProyectoKPIs }) {
  const ejeColor = EJE_COLORS[kpi.eje] ?? colors.primary;
  const ejeBg = EJE_BG[kpi.eje] ?? colors.primaryLight;

  const ejecucionColor = kpi.pctEjecucionPresupuestal > 90
    ? colors.error
    : kpi.pctEjecucionPresupuestal > 65
      ? colors.offline
      : colors.online;

  const alertaColor = kpi.alertaSobreejercicio ? colors.error : colors.textSecondary;

  return (
    <View style={[styles.kpiCard, kpi.alertaSobreejercicio && styles.kpiCardAlert]}>
      {/* Header */}
      <View style={styles.kpiCardHeader}>
        <View style={[styles.ejeBadge, { backgroundColor: ejeBg }]}>
          <Text style={[styles.ejeBadgeText, { color: ejeColor }]}>{kpi.eje.toLocaleUpperCase()}</Text>
        </View>
        {kpi.alertaSobreejercicio && (
          <View style={styles.alertBadge}>
            <MaterialCommunityIcons name="alert" size={12} color={colors.error} />
            <Text style={styles.alertBadgeText}>SOBRECOSTO</Text>
          </View>
        )}
      </View>
      <Text style={styles.kpiProjectName} numberOfLines={2}>{kpi.proyectoNombre}</Text>
      <View style={styles.kpiCaserio}>
        <MaterialCommunityIcons name="map-marker-outline" size={13} color={colors.textSecondary} />
        <Text style={styles.kpiCaserioText}>{kpi.caserio}</Text>
      </View>

      {/* KPI a: Ejecución presupuestal */}
      <View style={styles.kpiSection}>
        <Text style={styles.kpiSectionTitle}>Ejecución presupuestal</Text>
        <View style={styles.kpiRow}>
          <Text style={styles.kpiRowLabel}>Presupuesto asignado</Text>
          <Text style={styles.kpiRowValue}>{formatSoles(kpi.presupuestoAsignadoPen)}</Text>
        </View>
        <View style={styles.kpiRow}>
          <Text style={styles.kpiRowLabel}>Monto despachado valorizado</Text>
          <Text style={[styles.kpiRowValue, { color: ejecucionColor }]}>
            {formatSoles(kpi.montoValorizadoDespachadoPen)}
          </Text>
        </View>
        {/* Progress bar */}
        <View style={styles.progressTrack}>
          <View
            style={[
              styles.progressBar,
              {
                width: `${Math.min(100, kpi.pctEjecucionPresupuestal)}%` as any,
                backgroundColor: ejecucionColor,
              },
            ]}
          />
        </View>
        <Text style={[styles.pctText, { color: ejecucionColor }]}>
          {formatPct(kpi.pctEjecucionPresupuestal)} ejecutado
        </Text>
      </View>

      {/* KPI b: Eficiencia Físico-Financiera */}
      <View style={styles.kpiSection}>
        <Text style={styles.kpiSectionTitle}>Eficiencia Físico-Financiera</Text>
        <View style={styles.efficiencyRow}>
          <View style={styles.efficiencyItem}>
            <Text style={styles.efficiencyLabel}>Avance físico</Text>
            <Text style={styles.efficiencyPct}>{formatPct(kpi.pctAvanceFisico)}</Text>
            <Text style={styles.efficiencySource}>
              {kpi.totalFichas} {kpi.totalFichas === 1 ? 'ficha' : 'fichas'}
            </Text>
          </View>
          <View style={styles.efficiencyDivider} />
          <View style={styles.efficiencyItem}>
            <Text style={styles.efficiencyLabel}>Recursos consumidos</Text>
            <Text style={[styles.efficiencyPct, { color: ejecucionColor }]}>
              {formatPct(kpi.pctEjecucionPresupuestal)}
            </Text>
            <Text style={styles.efficiencySource}>del presupuesto</Text>
          </View>
          <View style={styles.efficiencyDivider} />
          <View style={styles.efficiencyItem}>
            <Text style={styles.efficiencyLabel}>Brecha</Text>
            <Text style={[styles.efficiencyBrecha, { color: alertaColor }]}>
              {kpi.brechaEficiencia >= 0 ? '+' : ''}{formatPct(kpi.brechaEficiencia)}
            </Text>
            <Text style={[styles.efficiencySource, { color: alertaColor }]}>
              {kpi.alertaSobreejercicio ? '⚠ Revisar' : 'Normal'}
            </Text>
          </View>
        </View>
        {kpi.alertaSobreejercicio && (
          <View style={styles.alertExplain}>
            <MaterialCommunityIcons name="alert-circle-outline" size={14} color={colors.error} />
            <Text style={styles.alertExplainText}>
              Se despachó el {formatPct(kpi.pctEjecucionPresupuestal)} del presupuesto
              pero el avance físico es solo {formatPct(kpi.pctAvanceFisico)}. Diferencia
              de {formatPct(Math.abs(kpi.brechaEficiencia))} — verificar eficiencia de uso.
            </Text>
          </View>
        )}
      </View>

      {/* KPI c: Fill Rate */}
      <View style={styles.kpiSection}>
        <Text style={styles.kpiSectionTitle}>Nivel de atención de requerimientos</Text>
        <View style={styles.fillRateRow}>
          <View style={styles.fillRateBar}>
            <View
              style={[
                styles.fillRateProgress,
                {
                  width: `${Math.min(100, kpi.fillRatePct)}%` as any,
                  backgroundColor: kpi.fillRatePct >= 70 ? colors.online : kpi.fillRatePct >= 40 ? colors.offline : colors.error,
                },
              ]}
            />
          </View>
          <Text style={[
            styles.fillRatePct,
            { color: kpi.fillRatePct >= 70 ? colors.online : kpi.fillRatePct >= 40 ? colors.offline : colors.error },
          ]}>
            {formatPct(kpi.fillRatePct)}
          </Text>
        </View>
        <Text style={styles.fillRateDetail}>
          {kpi.solicitudesAtendidas} de {kpi.totalSolicitudes} requerimientos aprobados o despachados
        </Text>
      </View>

      {/* Footer */}
      <View style={styles.kpiFooter}>
        <View style={styles.kpiFooterStat}>
          <MaterialCommunityIcons name="account-multiple-outline" size={14} color={colors.textSecondary} />
          <Text style={styles.kpiFooterText}>{kpi.totalBeneficiarios} beneficiarios</Text>
        </View>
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
  headerIcon: {
    width: 54, height: 54, alignItems: 'center', justifyContent: 'center',
    borderRadius: 16, backgroundColor: colors.primaryLight,
  },
  summaryRow: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  summaryCard: {
    flex: 1, minWidth: 130, gap: 4, padding: 11, borderRadius: 13,
    borderWidth: 1, backgroundColor: colors.surface,
  },
  summaryIconWrap: {
    width: 32, height: 32, alignItems: 'center', justifyContent: 'center',
    borderRadius: 10, marginBottom: 2,
  },
  summaryValue: { color: colors.text, fontSize: 15, fontWeight: '800' },
  summaryLabel: { color: colors.textSecondary, fontSize: 9, lineHeight: 12 },
  searchBox: {
    height: 46, flexDirection: 'row', alignItems: 'center', gap: 8,
    paddingHorizontal: 12, borderWidth: 1, borderColor: colors.border,
    borderRadius: 12, backgroundColor: colors.surface,
  },
  searchInput: { flex: 1, color: colors.text, fontSize: 13 },
  filterRow: { gap: spacing.sm, paddingVertical: 2 },
  filterChip: {
    paddingHorizontal: 14, paddingVertical: 7, borderRadius: 20,
    borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface,
  },
  filterChipSelected: { borderColor: colors.primary, backgroundColor: colors.primary },
  filterChipText: { color: colors.textSecondary, fontSize: 11, fontWeight: '700' },
  filterChipTextSelected: { color: colors.onPrimary },
  sortRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 6 },
  sortLabel: { color: colors.textSecondary, fontSize: 10, fontWeight: '700' },
  sortChip: {
    paddingHorizontal: 10, paddingVertical: 5, borderRadius: 10,
    borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface,
  },
  sortChipSelected: { borderColor: colors.primaryDark, backgroundColor: colors.primaryDark },
  sortChipText: { color: colors.textSecondary, fontSize: 10, fontWeight: '600' },
  sortChipTextSelected: { color: colors.onPrimary, fontWeight: '800' },
  errorBanner: {
    flexDirection: 'row', alignItems: 'center', gap: spacing.sm,
    padding: spacing.sm, borderRadius: 11, backgroundColor: colors.dangerBackground,
  },
  errorText: { flex: 1, color: colors.error, fontSize: 11 },
  loading: { minHeight: 180, alignItems: 'center', justifyContent: 'center', gap: spacing.sm },
  loadingText: { color: colors.textSecondary, fontSize: 12 },
  empty: {
    minHeight: 140, alignItems: 'center', justifyContent: 'center',
    gap: spacing.sm, padding: spacing.lg, borderRadius: 14,
    backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border,
  },
  emptyText: { color: colors.textSecondary, fontSize: 12, textAlign: 'center' },
  kpiList: { gap: spacing.md },
  kpiGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.md },
  kpiCard: {
    padding: 14, borderRadius: 16, borderWidth: 1, borderColor: colors.border,
    backgroundColor: colors.surface, gap: 12,
    flexBasis: '100%',
  },
  kpiCardAlert: {
    borderColor: '#F1D2CF',
    borderTopWidth: 4,
    borderTopColor: colors.error,
  },
  kpiCardHeader: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  ejeBadge: {
    paddingHorizontal: 9, paddingVertical: 4, borderRadius: 9,
  },
  ejeBadgeText: { fontSize: 8, fontWeight: '800', letterSpacing: 0.6 },
  alertBadge: {
    flexDirection: 'row', alignItems: 'center', gap: 4,
    paddingHorizontal: 8, paddingVertical: 4, borderRadius: 9,
    backgroundColor: colors.dangerBackground,
  },
  alertBadgeText: { color: colors.error, fontSize: 8, fontWeight: '800' },
  kpiProjectName: { color: colors.text, fontSize: 14, fontWeight: '800', lineHeight: 20 },
  kpiCaserio: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  kpiCaserioText: { color: colors.textSecondary, fontSize: 11 },
  kpiSection: {
    gap: 7, padding: 11, borderRadius: 11,
    backgroundColor: '#F7F9F8', borderWidth: 1, borderColor: colors.border,
  },
  kpiSectionTitle: { color: colors.primaryDark, fontSize: 10, fontWeight: '800', letterSpacing: 0.5 },
  kpiRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  kpiRowLabel: { color: colors.textSecondary, fontSize: 10, flex: 1 },
  kpiRowValue: { color: colors.text, fontSize: 11, fontWeight: '800' },
  progressTrack: {
    height: 7, borderRadius: 4, backgroundColor: colors.border, overflow: 'hidden',
  },
  progressBar: { height: '100%', borderRadius: 4 },
  pctText: { fontSize: 10, fontWeight: '800', textAlign: 'right' },
  efficiencyRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 2 },
  efficiencyItem: { flex: 1, alignItems: 'center', gap: 2 },
  efficiencyLabel: { color: colors.textSecondary, fontSize: 8, fontWeight: '700', textAlign: 'center' },
  efficiencyPct: { color: colors.text, fontSize: 15, fontWeight: '800' },
  efficiencyBrecha: { fontSize: 15, fontWeight: '800' },
  efficiencySource: { color: colors.textSecondary, fontSize: 8, textAlign: 'center' },
  efficiencyDivider: { width: 1, height: 48, backgroundColor: colors.border, marginTop: 4 },
  alertExplain: {
    flexDirection: 'row', alignItems: 'flex-start', gap: 6,
    padding: 8, borderRadius: 9, backgroundColor: colors.dangerBackground,
  },
  alertExplainText: { flex: 1, color: colors.error, fontSize: 10, lineHeight: 14 },
  fillRateRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  fillRateBar: {
    flex: 1, height: 9, borderRadius: 5, backgroundColor: colors.border, overflow: 'hidden',
  },
  fillRateProgress: { height: '100%', borderRadius: 5 },
  fillRatePct: { fontSize: 12, fontWeight: '800', minWidth: 50, textAlign: 'right' },
  fillRateDetail: { color: colors.textSecondary, fontSize: 10 },
  kpiFooter: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.md, paddingTop: 4 },
  kpiFooterStat: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  kpiFooterText: { color: colors.textSecondary, fontSize: 10 },
});
