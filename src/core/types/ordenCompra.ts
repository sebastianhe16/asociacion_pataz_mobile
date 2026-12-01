export type PrioridadOrdenCompra = 'NORMAL' | 'ALTA' | 'URGENTE';

/**
 * Estados del flujo de requerimientos de materiales.
 * PENDIENTE → APROBADA / APROBADA_PARCIAL / RECHAZADA → DESPACHADA
 */
export type EstadoOrdenCompra =
  | 'PENDIENTE'
  | 'APROBADA'
  | 'APROBADA_PARCIAL'
  | 'RECHAZADA'
  | 'DESPACHADA';

export type ReviewDecisionOrdenCompra = 'APROBADA' | 'APROBADA_PARCIAL' | 'RECHAZADA';

export type OrdenCompraSyncStatus = 'PENDING' | 'SYNCED' | 'ERROR' | 'CONFLICTO_STOCK';

export interface OrdenCompraItem {
  insumoId: string | null;
  nombre: string;
  cantidad: number;
  /** Cantidad aprobada por el ADMIN. Igual a cantidad si es aprobación total. */
  cantidadAprobada?: number;
  unidad: string;
}

export interface OrdenCompra {
  id: string;
  codigoOrden: string;
  proyectoId: string;
  proyectoNombre: string;
  almacenDestinoId: string;
  almacenDestinoNombre: string;
  solicitanteId: string;
  solicitanteNombre: string;
  justificacion: string;
  prioridad: PrioridadOrdenCompra;
  estado: EstadoOrdenCompra;
  items: OrdenCompraItem[];
  fechaSolicitud: string;
  aprobadoPorNombre: string | null;
  fechaRevision: string | null;
  observacionRevision: string | null;
  fechaActualizacion: string;
  syncStatus: OrdenCompraSyncStatus;
}

export interface NuevaOrdenCompraInput {
  proyectoId: string;
  almacenDestinoId: string;
  justificacion: string;
  prioridad: PrioridadOrdenCompra;
  items: OrdenCompraItem[];
}
