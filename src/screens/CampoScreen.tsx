import { useAuth } from '../services/auth/AuthProvider';
import ProyectosCampoScreen from './ProyectosCampoScreen';
import SupervisionProyectosScreen from './SupervisionProyectosScreen';

/**
 * Pantalla del módulo "Campo / Fichas de avance".
 * - ADMIN: ve el panel de supervisión (KPIs de ejecución de gasto).
 * - OPERARIO: ve el registro de proyectos para crear fichas de campo.
 */
export default function CampoScreen() {
  const { user } = useAuth();
  if (user?.roleKey === 'ADMIN') {
    return <SupervisionProyectosScreen />;
  }
  return <ProyectosCampoScreen />;
}
