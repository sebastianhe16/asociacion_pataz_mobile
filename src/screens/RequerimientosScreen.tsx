import { useCallback, useEffect, useState } from 'react';
import { useFocusEffect, useIsFocused, useNavigation, useRoute } from '@react-navigation/native';
import type { RouteProp } from '@react-navigation/native';
import type { BottomTabNavigationProp } from '@react-navigation/bottom-tabs';
import { StyleSheet, View } from 'react-native';
import { colors } from '../core/theme';
import { useResponsiveLayout } from '../core/responsive';
import type { EstadoOrdenCompra } from '../core/types';
import type { MainTabParamList } from '../navigation/types';
import { useSyncStatus } from '../services/sync/SyncProvider';
import OrdenesCompraView, { type DeficitOrderPrefill } from './OrdenesCompraView';

type RequerimientosNavigation = BottomTabNavigationProp<MainTabParamList, 'Requerimientos'>;
type RequerimientosRoute = RouteProp<MainTabParamList, 'Requerimientos'>;

/**
 * Módulo "Requerimientos de materiales".
 * OPERARIO crea solicitudes y consulta estado; ADMIN evalúa, aprueba
 * (total/parcial) o rechaza.
 */
export default function RequerimientosScreen() {
  const navigation = useNavigation<RequerimientosNavigation>();
  const route = useRoute<RequerimientosRoute>();
  const { isDesktop } = useResponsiveLayout();
  const { refreshPendingCount } = useSyncStatus();
  const isFocused = useIsFocused();
  const [deficitPrefill, setDeficitPrefill] = useState<DeficitOrderPrefill | null>(null);
  const [initialOrderFilter, setInitialOrderFilter] = useState<EstadoOrdenCompra | undefined>();
  const [orderFilterRequestId, setOrderFilterRequestId] = useState(0);
  const [createOrderRequested, setCreateOrderRequested] = useState(false);

  // Consume navigation params (only once per param change)
  useEffect(() => {
    const params = route.params;
    if (!params || !(
      params.initialOrderFilter
      || params.createOrder
      || params.deficitPrefill
    )) {
      return;
    }
    const timer = setTimeout(() => {
      if (params.initialOrderFilter) {
        setInitialOrderFilter(params.initialOrderFilter);
        setOrderFilterRequestId((current) => current + 1);
      }
      if (params.createOrder) {
        setCreateOrderRequested(true);
      }
      if (params.deficitPrefill) {
        setDeficitPrefill(params.deficitPrefill);
      }
      navigation.setParams({
        initialOrderFilter: undefined,
        createOrder: undefined,
        deficitPrefill: undefined,
      });
    }, 0);
    return () => clearTimeout(timer);
  }, [navigation, route.params]);

  // Refresh pending count when the tab gains focus
  useFocusEffect(
    useCallback(() => {
      void refreshPendingCount();
    }, [refreshPendingCount]),
  );

  // When orders change, refresh the sync badge
  const handleOrdersChanged = useCallback(() => {
    void refreshPendingCount();
  }, [refreshPendingCount]);

  return (
    <View style={styles.safeArea}>
      <View style={[styles.frame, isDesktop && styles.frameDesktop]}>
        <OrdenesCompraView
          deficitPrefill={deficitPrefill}
          onDeficitPrefillConsumed={() => setDeficitPrefill(null)}
          onOrdersChanged={handleOrdersChanged}
          initialFilter={initialOrderFilter}
          initialFilterRequestId={orderFilterRequestId}
          createOrderRequested={createOrderRequested}
          onCreateOrderRequestConsumed={() => setCreateOrderRequested(false)}
          onStartDispatch={(order) => {
            const firstItem = order.items[0];
            navigation.navigate('Warehouses', {
              openMovement: true,
              movementPrefill: {
                insumoId: firstItem?.insumoId ?? undefined,
                quantity: firstItem ? String(firstItem.cantidad) : undefined,
                destination: order.proyectoNombre,
              },
            });
          }}
        />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: colors.background,
  },
  frame: {
    flex: 1,
  },
  frameDesktop: {
    width: '100%',
    maxWidth: 1120,
    alignSelf: 'center',
  },
});
