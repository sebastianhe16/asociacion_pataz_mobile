export type CategoriaInsumo = 'Agrícola' | 'Salud' | 'Educación';
export type EjeProyecto =
  | 'Salud'
  | 'Agricultura'
  | 'Educación'
  | 'Agua y saneamiento';
export type SyncStatus = 'PENDING' | 'SYNCED' | 'ERROR' | 'CONFLICTO_STOCK';
export type TipoMovimiento = 'ENTRADA' | 'SALIDA';
export type OrigenMovimiento = 'COMPRA' | 'DONACION';
export type EstadoEnvio =
  | 'REGISTRADO_ALMACEN'
  | 'EN_TRANSITO'
  | 'EN_PUNTO_ENTREGA'
  | 'ENTREGADO';
export type EstadoConformidadEntrega =
  | 'PENDIENTE'
  | 'COMPLETA'
  | 'PARCIAL_CON_OBSERVACION';
export type MotivoDiferenciaEntrega =
  | 'Daño en ruta / clima'
  | 'Entrega parcial / fraccionada'
  | 'Merma operativa'
  | 'Extravío en tránsito'
  | 'Otro';

export interface HitoTracking {
  estado: EstadoEnvio;
  titulo: string;
  descripcion: string;
  fechaHora: string;
  responsable: string;
}
export * from './ordenCompra';
export * from './decision';

export interface Almacen {
  id: string;
  nombre: 'Lavasen' | 'Marañón' | 'Pataz';
  ubicacion: string;
}

export interface Insumo {
  id: string;
  codigo: string;
  nombre: string;
  categoria: CategoriaInsumo;
  unidad: string;
  stockActual: number;
  stockMinimo: number;
  /** Costo unitario referencial en soles (S/). Las donaciones se valorizan a precio de mercado. */
  costoUnitarioPen: number;
  almacenId: string;
}

export interface MovimientoAlmacen {
  id: string;
  tipo: TipoMovimiento;
  origen: OrigenMovimiento | null;
  insumoId: string;
  cantidad: number;
  responsable: string;
  destinoCaserio: string | null;
  timestamp: string;
  syncStatus: SyncStatus;
  /** Snapshot inmutable del costo unitario en soles al momento del movimiento. */
  costoUnitarioAplicadoPen: number;
  /** Acta de Salida (PDF 1) — receptor del transporte, GPS de salida, foto de carga, firma del almacenero. */
  receptorNombre: string | null;
  receptorDni: string | null;
  receptorCargo: string | null;
  latitud: number | null;
  longitud: number | null;
  fotoUri: string | null;
  firmaSvgPaths: string | null;
  hashSha256: string | null;
  codigoEnvio: string | null;
  estadoEnvio: EstadoEnvio | null;
  historialTrackingJson: string | null;
  cantidadEntregada: number | null;
  diferenciaEntrega: number;
  estadoConformidadEntrega: EstadoConformidadEntrega;
  motivoDiferencia: MotivoDiferenciaEntrega | null;
  observacionEntrega: string | null;
  /** Acta de Entrega (PDF 2) — evidencia capturada al llegar al punto de intervención. */
  entregaLatitud: number | null;
  entregaLongitud: number | null;
  entregaFotoUri: string | null;
  entregaFirmaSvgPaths: string | null;
  entregaReceptorNombre: string | null;
  entregaReceptorDni: string | null;
  hashActaEntrega: string | null;
}

export interface WarehouseMovementRecord extends MovimientoAlmacen {
  insumoCodigo: string;
  insumoNombre: string;
  insumoUnidad: string;
  almacenId: string;
  almacenNombre: string;
}

export interface ProyectoCampo {
  id: string;
  codigo: string;
  nombre: string;
  eje: EjeProyecto;
  caserio: string;
  /** Presupuesto total asignado en soles (S/). */
  presupuestoAsignadoPen: number;
}

export interface ProyectoCampoResumen extends ProyectoCampo {
  totalFichas: number;
  pendientesSync: number;
  erroresSync: number;
  fichasSincronizadas: number;
  avancePromedio: number;
  gastoValorizadoTotal: number;
}

/** KPIs de supervisión calculados desde movimientos de almacén y fichas de campo. */
export interface ProyectoKPIs {
  proyectoId: string;
  proyectoNombre: string;
  caserio: string;
  eje: EjeProyecto;
  presupuestoAsignadoPen: number;
  /** Suma de (cantidad * costo_unitario_aplicado_pen) de salidas ENTREGADO hacia el proyecto. */
  montoValorizadoDespachadoPen: number;
  /** montoValorizadoDespachado / presupuestoAsignado × 100. */
  pctEjecucionPresupuestal: number;
  /** Promedio de avance físico reportado en fichas de campo (0–100). */
  pctAvanceFisico: number;
  /** pctEjecucionPresupuestal - pctAvanceFisico. Positivo = alerta de sobrecosto. */
  brechaEficiencia: number;
  /** Alerta cuando la brecha supera 20 puntos porcentuales. */
  alertaSobreejercicio: boolean;
  /** Fichas registradas en el proyecto. */
  totalFichas: number;
  totalBeneficiarios: number;
  /** Órdenes aprobadas para el proyecto / total solicitadas. */
  fillRatePct: number;
  totalSolicitudes: number;
  solicitudesAtendidas: number;
}

// ─── Proceso 5: Gobierno ─────────────────────────────────────────────────────

export interface DonorAccountabilityRow {
  inversorNombre: string;
  montoDonadoPen: number;
  cantidadTotal: number;
  insumoUnidad: string;
  insumoNombre: string;
  almacenNombre: string;
  cantidadDespachada: number;
  montoEntregadoConActaPen: number;
  cantidadInmovilizada: number;
  montoInmovilizadoPen: number;
  alertaInmovilizacion: boolean;
  diasDesdeRecepcion: number | null;
  caseriosImpactados: string;
  beneficiariosEstimados: number;
}

export interface TerritorialDistributionRow {
  almacenNombre: string;
  almacenUbicacion: string;
  montoEjecutadoPen: number;
  cantidadMovimientos: number;
  cantidadProyectosActivos: number;
  pctDelTotal: number;
}

export interface IntegrityRiskRow {
  totalMermasRegistradas: number;
  montoMermasPen: number;
  actasSinHash: number;
  actasSinFoto: number;
  actasSinFirmaEntrega: number;
  entregasParciales: number;
  montoEntregasParciales: number;
}

export interface OverstockAlertRow {
  insumoId: string;
  insumoCodigo: string;
  insumoNombre: string;
  insumoCategoria: string;
  unidad: string;
  almacenNombre: string;
  almacenId: string;
  stockActual: number;
  stockMinimo: number;
  costoUnitarioPen: number;
  valorStockPen: number;
  excedente: number;
  diasSinMovimiento: number | null;
  esExcedente: boolean;
  recomendacion: 'REASIGNAR' | 'APERTURAR_PROYECTO' | 'MONITOREAR';
}

export interface FichaCampo {
  id: string;
  proyectoId: string;
  beneficiarioDni: string;
  beneficiarioNombre: string;
  actividadRealizada: string;
  observaciones: string;
  /** Porcentaje 0–100 de avance físico reportado. */
  avanceFisico: number;
  /** Número de beneficiarios atendidos en la visita. */
  beneficiariosAtendidos: number;
  gastoValorizado: number;
  incidencia: string | null;
  fotoEvidenciaUri: string | null;
  latitud: number | null;
  longitud: number | null;
  timestamp: string;
  syncStatus: SyncStatus;
}

export interface NuevaFichaCampo {
  proyectoId: string;
  beneficiarioDni: string;
  beneficiarioNombre: string;
  actividadRealizada: string;
  observaciones: string;
  avanceFisico: number;
  beneficiariosAtendidos: number;
  gastoValorizado: number;
  incidencia: string | null;
  fotoEvidenciaUri: string | null;
  latitud: number | null;
  longitud: number | null;
}

export type EstadoAporteExterno =
  | 'EN_CAMINO'
  | 'ALMACENADO'
  | 'ALMACENADO_PARCIAL'
  | 'CANCELADO';

export interface AporteExterno {
  id: string;
  inversorNombre: string;
  insumoId: string;
  insumoNombre: string;
  insumoUnidad: string;
  almacenDestinoId: string;
  almacenDestinoNombre: string;
  /** almacenId del insumo en el catálogo (puede diferir del destino real) */
  almacenId: string;
  almacenNombre: string;
  cantidad: number;
  cantidadRecibida?: number | null;
  fechaEstimada: string;
  estado: EstadoAporteExterno;
  registradoPorNombre: string;
  fechaRegistro: string;
  confirmadoPorNombre: string | null;
  nombreTransportista: string | null;
  fechaConfirmacion: string | null;
  evidenciaFotoUri: string | null;
  firmaTransportistaSvg: string | null;
  observaciones: string | null;
  movimientoEntradaId: string | null;
  syncStatus: SyncStatus;
}

export interface NuevaAporteExternoInput {
  inversorNombre: string;
  insumoId: string;
  almacenDestinoId: string;
  cantidad: number;
  fechaEstimada: string;
  observaciones: string | null;
}

export interface ConfirmacionAporteInput {
  evidenciaFotoUri: string | null;
  firmaSvgPaths: string | null;
  nombreTransportista: string;
  cantidadRecibida: number;
  observaciones: string | null;
}

export type SyncEntityType =
  | 'MOVIMIENTO_ALMACEN'
  | 'FICHA_CAMPO'
  | 'ORDEN_COMPRA'
  | 'APORTE_EXTERNO';
export type SyncLogStatus = 'SUCCESS' | 'ERROR';

export interface SyncQueueEntry {
  id: string;
  entityType: SyncEntityType;
  title: string;
  detail: string;
  timestamp: string;
  syncStatus: SyncStatus;
}

export interface SyncDashboardData {
  pendingMovementCount: number;
  pendingFieldCount: number;
  pendingOrderCount: number;
  pendingAporteCount: number;
  pendingApprovalOrderCount: number;
  queue: SyncQueueEntry[];
}

export interface SyncLog {
  id: string;
  entityType: SyncEntityType;
  entityId: string;
  syncStatus: SyncLogStatus;
  message: string;
  timestamp: string;
  endpoint: string;
}
