export const colors = {
  primary: '#1B4D3E',
  primaryDark: '#0F382B',
  primaryLight: '#E1EEE8',
  accent: '#2E7D32',
  accentLight: '#E6F3E7',
  earth: '#8A5A36',
  earthLight: '#EFE2D4',
  background: '#F1F3F5',
  surface: '#FFFFFF',
  text: '#1C2823',
  textSecondary: '#69756F',
  border: '#E1E6E3',
  onPrimary: '#FFFFFF',
  online: '#2E7D32',
  offline: '#F57C00',
  pending: '#F57C00',
  error: '#D32F2F',
  synced: '#2E7D32',
  warningBackground: '#FFF4E5',
  dangerBackground: '#FDEDEC',
} as const;

export const typography = {
  heading: 20,
  subheading: 16,
  body: 14,
  caption: 12,
  button: 15,
} as const;

export const spacing = {
  xs: 4,
  sm: 8,
  md: 16,
  lg: 24,
  xl: 32,
  xxl: 40,
} as const;

/**
 * Puntos de corte para la adaptación web. En nativo la app mantiene
 * siempre el layout móvil original; en web el ancho de ventana define
 * el nivel de despliegue (móvil, tablet, escritorio).
 */
export const breakpoints = {
  tablet: 768,
  desktop: 1024,
} as const;

export const layout = {
  /** Ancho del marco de la app en tablet web. */
  tabletFrameWidth: 740,
  /** Ancho del marco de la app en escritorio web. */
  desktopFrameWidth: 1280,
  /** Ancho de la barra lateral de navegación en escritorio. */
  sidebarWidth: 232,
  /** Ancho máximo recomendado para formularios y tarjetas de modal. */
  modalMaxWidth: 780,
} as const;
