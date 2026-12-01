import { Platform, useWindowDimensions } from 'react-native';
import { breakpoints } from './theme';

export interface ResponsiveLayout {
  /** Ancho actual de la ventana (en web, el viewport del navegador). */
  width: number;
  isWeb: boolean;
  /** Web con ancho de tablet (>= 768px). */
  isTablet: boolean;
  /** Web con ancho de escritorio (>= 1024px). */
  isDesktop: boolean;
  /** Web con ancho de tablet o superior. */
  isWide: boolean;
}

/**
 * Determina el nivel de despliegue de la interfaz. En nativo siempre
 * devuelve el layout móvil para no alterar el diseño original.
 */
export function useResponsiveLayout(): ResponsiveLayout {
  const { width } = useWindowDimensions();
  const isWeb = Platform.OS === 'web';
  return {
    width,
    isWeb,
    isTablet: isWeb && width >= breakpoints.tablet,
    isDesktop: isWeb && width >= breakpoints.desktop,
    isWide: isWeb && width >= breakpoints.tablet,
  };
}
