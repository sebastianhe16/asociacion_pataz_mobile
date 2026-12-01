import type { EstadoOrdenCompra } from '../core/types';

export type RootStackParamList = {
  Splash: undefined;
  Login: undefined;
  Main: undefined;
  Profile: undefined;
};

export interface MovementDispatchPrefill {
  insumoId?: string;
  quantity?: string;
  destination?: string;
}

export type MainTabParamList = {
  Home: undefined;
  Requerimientos: {
    initialOrderFilter?: EstadoOrdenCompra;
    createOrder?: boolean;
    deficitPrefill?: { insumoId: string; cantidad: number };
  } | undefined;
  Aportes: undefined;
  Warehouses: {
    initialCategoryFilter?: 'Desbalances';
    openMovement?: boolean;
    movementPrefill?: MovementDispatchPrefill;
  } | undefined;
  Field: undefined;
  Gobierno: undefined;
  Sync: undefined;
};
