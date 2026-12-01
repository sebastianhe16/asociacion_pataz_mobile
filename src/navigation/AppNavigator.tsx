import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { View } from 'react-native';
import { colors } from '../core/theme';
import { Header } from '../components/Header';
import { useSyncStatus } from '../services/sync/SyncProvider';
import HomeScreen from '../screens/HomeScreen';
import RequerimientosScreen from '../screens/RequerimientosScreen';
import AportesScreen from '../screens/AportesScreen';
import AlmacenesScreen from '../screens/AlmacenesScreen';
import CampoScreen from '../screens/CampoScreen';
import GobiernoScreen from '../screens/GobiernoScreen';
import SincronizacionScreen from '../screens/SincronizacionScreen';
import type { MainTabParamList } from './types';

const Tab = createBottomTabNavigator<MainTabParamList>();

export default function AppNavigator() {
  const { pendingCount } = useSyncStatus();

  return (
    <View style={{ flex: 1, backgroundColor: colors.background }}>
      <Header />
      <Tab.Navigator
        screenOptions={{
          headerShown: false,
          tabBarActiveTintColor: colors.primary,
          tabBarInactiveTintColor: colors.textSecondary,
          tabBarStyle: {
            minHeight: 58,
            paddingTop: 4,
            paddingBottom: 4,
            backgroundColor: colors.surface,
          },
          tabBarLabelStyle: { fontSize: 9.5, fontWeight: '700' },
        }}
      >
        <Tab.Screen
          name="Home"
          component={HomeScreen}
          options={{
            title: 'Inicio',
            tabBarIcon: ({ color, size }) => (
              <MaterialCommunityIcons
                name="view-dashboard-outline"
                color={String(color)}
                size={size}
              />
            ),
          }}
        />
        <Tab.Screen
          name="Requerimientos"
          component={RequerimientosScreen}
          options={{
            title: 'Requerim.',
            tabBarIcon: ({ color, size }) => (
              <MaterialCommunityIcons
                name="file-document-edit-outline"
                color={String(color)}
                size={size}
              />
            ),
          }}
        />
        <Tab.Screen
          name="Aportes"
          component={AportesScreen}
          options={{
            title: 'Aportes',
            tabBarIcon: ({ color, size }) => (
              <MaterialCommunityIcons
                name="hand-heart-outline"
                color={String(color)}
                size={size}
              />
            ),
          }}
        />
        <Tab.Screen
          name="Warehouses"
          component={AlmacenesScreen}
          options={{
            title: 'Almacén',
            tabBarIcon: ({ color, size }) => (
              <MaterialCommunityIcons name="warehouse" color={String(color)} size={size} />
            ),
          }}
        />
        <Tab.Screen
          name="Field"
          component={CampoScreen}
          options={{
            title: 'Campo',
            tabBarIcon: ({ color, size }) => (
              <MaterialCommunityIcons
                name="clipboard-list-outline"
                color={String(color)}
                size={size}
              />
            ),
          }}
        />
        <Tab.Screen
          name="Gobierno"
          component={GobiernoScreen}
          options={{
            title: 'Gobierno',
            tabBarIcon: ({ color, size }) => (
              <MaterialCommunityIcons
                name="shield-account-outline"
                color={String(color)}
                size={size}
              />
            ),
          }}
        />
        <Tab.Screen
          name="Sync"
          component={SincronizacionScreen}
          options={{
            title: 'Sync',
            tabBarBadge: pendingCount > 0 ? pendingCount : undefined,
            tabBarBadgeStyle: { backgroundColor: colors.offline, color: colors.onPrimary },
            tabBarIcon: ({ color, size }) => (
              <MaterialCommunityIcons name="sync" color={String(color)} size={size} />
            ),
          }}
        />
      </Tab.Navigator>
    </View>
  );
}
