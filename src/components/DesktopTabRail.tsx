import type { BottomTabBarProps } from '@react-navigation/bottom-tabs';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { colors, layout, spacing } from '../core/theme';
import { useSyncStatus } from '../services/sync/SyncProvider';

type IconName = keyof typeof MaterialCommunityIcons.glyphMap;

const RAIL_ICONS: Record<string, IconName> = {
  Home: 'view-dashboard-outline',
  Requerimientos: 'file-document-edit-outline',
  Aportes: 'hand-heart-outline',
  Warehouses: 'warehouse',
  Field: 'chart-areaspline',
  Gobierno: 'shield-account-outline',
  Sync: 'sync',
};

/**
 * Barra lateral de navegación para escritorio web. Reemplaza la barra
 * inferior móvil cuando el viewport es de escritorio, manteniendo los
 * mismos colores, iconos y textos del diseño original.
 */
export function DesktopTabRail({ state, navigation }: BottomTabBarProps) {
  const { pendingCount } = useSyncStatus();
  const currentRoute = state.routes[state.index];

  return (
    <View style={styles.rail} accessibilityRole="navigation">
      <Text style={styles.railEyebrow}>MÓDULOS</Text>
      {state.routes.map((route, index) => {
        const isFocused = state.index === index;
        const label = String(
          route.name === 'Home'
            ? 'Inicio'
            : route.name === 'Requerimientos'
              ? 'Requerimientos'
              : route.name === 'Aportes'
                ? 'Aportes'
                : route.name === 'Warehouses'
                  ? 'Almacén'
                  : route.name === 'Field'
                    ? (route.name === 'Field' && state.routes[state.index].name === 'Field'
                        ? 'Campo / KPIs'
                        : 'Campo')
                    : route.name === 'Gobierno'
                      ? 'Gobierno'
                      : 'Sincronizar',
        );
        const showBadge = route.name === 'Sync' && pendingCount > 0;

        return (
          <Pressable
            key={route.key}
            accessibilityRole="button"
            accessibilityState={{ selected: isFocused }}
            accessibilityLabel={`Ir a ${label}`}
            onPress={() => {
              const event = navigation.emit({
                type: 'tabPress',
                target: route.key,
                canPreventDefault: true,
              });
              if (!isFocused && !event.defaultPrevented) {
                navigation.navigate({
                  name: route.name,
                  params: undefined,
                  merge: true,
                });
              }
            }}
            style={({ pressed }) => [
              styles.item,
              isFocused && styles.itemFocused,
              pressed && styles.itemPressed,
            ]}
          >
            <MaterialCommunityIcons
              name={RAIL_ICONS[route.name] ?? 'circle-outline'}
              size={22}
              color={isFocused ? colors.onPrimary : colors.textSecondary}
            />
            <Text style={[styles.itemLabel, isFocused && styles.itemLabelFocused]}>
              {label}
            </Text>
            {showBadge && (
              <View style={styles.badge}>
                <Text style={styles.badgeText}>
                  {pendingCount > 99 ? '99+' : String(pendingCount)}
                </Text>
              </View>
            )}
          </Pressable>
        );
      })}

      <View style={styles.railFooter}>
        <View style={styles.railRule} />
        <Text style={styles.railFooterText} numberOfLines={2}>
          {currentRoute?.name === 'Field'
            ? 'Registro comunitario'
            : currentRoute?.name === 'Warehouses'
              ? 'Control logístico'
              : currentRoute?.name === 'Sync'
                ? 'Integración ERP'
                : 'Gestión gerencial'}
        </Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  rail: {
    width: layout.sidebarWidth,
    flexShrink: 0,
    backgroundColor: colors.surface,
    borderRightWidth: 1,
    borderRightColor: colors.border,
    paddingVertical: spacing.md,
    paddingHorizontal: spacing.sm,
    gap: spacing.xs,
  },
  railEyebrow: {
    color: colors.textSecondary,
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 1,
    paddingHorizontal: spacing.sm + 2,
    marginBottom: spacing.xs,
  },
  item: {
    minHeight: 48,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: spacing.sm + 2,
    borderRadius: 13,
  },
  itemFocused: {
    backgroundColor: colors.primary,
  },
  itemPressed: {
    opacity: 0.82,
  },
  itemLabel: {
    flex: 1,
    color: colors.textSecondary,
    fontSize: 13,
    fontWeight: '700',
  },
  itemLabelFocused: {
    color: colors.onPrimary,
    fontWeight: '800',
  },
  badge: {
    minWidth: 22,
    height: 22,
    borderRadius: 11,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 6,
    backgroundColor: colors.offline,
  },
  badgeText: {
    color: colors.onPrimary,
    fontSize: 10,
    fontWeight: '800',
  },
  railFooter: {
    marginTop: 'auto',
    gap: spacing.xs,
    paddingHorizontal: 2,
  },
  railRule: {
    height: 1,
    backgroundColor: colors.border,
    marginBottom: spacing.xs,
  },
  railFooterText: {
    color: colors.textSecondary,
    fontSize: 10,
    fontWeight: '600',
    lineHeight: 14,
  },
});
