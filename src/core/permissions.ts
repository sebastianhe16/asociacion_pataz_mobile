import type { RoleKey } from './types/auth';

/**
 * Registro central de módulos y capacidades por rol. La app se divide en
 * cinco módulos de negocio; ADMIN y OPERARIO acceden a todos, pero con
 * capacidades distintas. Ningún módulo se oculta por completo: el acceso
 * se controla a nivel de acción.
 */
export const MODULES = [
  {
    id: 'requerimientos',
    title: 'Requerimientos de materiales',
    icon: 'file-document-edit-outline' as const,
    admin: 'Evalúa, aprueba (total o parcial) o rechaza solicitudes',
    operario: 'Crea solicitudes y consulta su estado',
  },
  {
    id: 'aportes',
    title: 'Aportes de inversores externos',
    icon: 'hand-heart-outline' as const,
    admin: 'Registra inversor, lote EN CAMINO y fecha estimada',
    operario: 'Confirma recepción física (ALMACENADO) con evidencia',
  },
  {
    id: 'almacen',
    title: 'Movimientos de almacén y rutas',
    icon: 'warehouse' as const,
    admin: 'Consulta trazabilidad y auditoría',
    operario: 'Registra entradas/salidas, tracking y emite actas PDF',
  },
  {
    id: 'fichas',
    title: 'Fichas de avance en campo',
    icon: 'clipboard-list-outline' as const,
    admin: 'Consulta avance físico y gasto valorizado',
    operario: 'Registra avances e incidencias en proyecto',
  },
  {
    id: 'gobierno',
    title: 'Gobierno y decisiones',
    icon: 'shield-account-outline' as const,
    admin: 'Ejecuta decisiones gerenciales y reasignaciones',
    operario: 'Solo lectura de alertas operativas de su sede',
  },
] as const;

export type ModuleId = (typeof MODULES)[number]['id'];

/** El operario crea requerimientos de compra y consulta su estado. */
export function canCreateRequerimientos(role: RoleKey | undefined): boolean {
  return role === 'OPERARIO';
}

/** El administrador evalúa, aprueba (total/parcial) o rechaza requerimientos. */
export function canReviewRequerimientos(role: RoleKey | undefined): boolean {
  return role === 'ADMIN';
}

/** El administrador registra inversores y lotes en camino. */
export function canRegisterAportes(role: RoleKey | undefined): boolean {
  return role === 'ADMIN';
}

/** El operario confirma la recepción física de aportes con evidencia. */
export function canConfirmAportes(role: RoleKey | undefined): boolean {
  return role === 'OPERARIO';
}

/** El operario registra entradas/salidas, tracking y emite actas. */
export function canRegisterMovements(role: RoleKey | undefined): boolean {
  return role === 'OPERARIO';
}

/** El administrador consulta trazabilidad y auditoría (solo lectura). */
export function canAuditMovements(role: RoleKey | undefined): boolean {
  return role === 'ADMIN';
}

/** El operario registra fichas de avance e incidencias. */
export function canRegisterFichas(role: RoleKey | undefined): boolean {
  return role === 'OPERARIO';
}

/** El administrador consulta avance físico y gasto valorizado. */
export function canViewFieldProgress(role: RoleKey | undefined): boolean {
  return role === 'ADMIN';
}

/** El administrador ejecuta decisiones gerenciales y reasignaciones. */
export function canExecuteDecisions(role: RoleKey | undefined): boolean {
  return role === 'ADMIN';
}

/** Descripción de capacidades del rol dentro de un módulo. */
export function moduleCapabilitiesFor(
  moduleId: ModuleId,
  role: RoleKey | undefined,
): string {
  const module = MODULES.find((entry) => entry.id === moduleId);
  if (!module) {
    return '';
  }
  return role === 'ADMIN' ? module.admin : module.operario;
}
