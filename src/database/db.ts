import * as SQLite from 'expo-sqlite';
import * as Crypto from 'expo-crypto';
import type {
  Almacen,
  AporteExterno,
  AprobarDecisionGerencialInput,
  ConfirmacionAporteInput,
  DecisionGerencial,
  DonorAccountabilityRow,
  EstadoConformidadEntrega,
  EstadoOrdenCompra,
  EstadoEnvio,
  HitoTracking,
  Insumo,
  IntegrityRiskRow,
  MotivoDiferenciaEntrega,
  NuevaAporteExternoInput,
  NuevaOrdenCompraInput,
  OrdenCompra,
  OrdenCompraItem,
  OverstockAlertRow,
  PrioridadOrdenCompra,
  ProyectoKPIs,
  ReviewDecisionOrdenCompra,
  NuevaFichaCampo,
  OrigenMovimiento,
  ProyectoCampoResumen,
  SyncDashboardData,
  SyncEntityType,
  SyncLog,
  SyncQueueEntry,
  SyncStatus,
  TerritorialDistributionRow,
  TipoMovimiento,
  WarehouseMovementRecord,
} from '../core/types';
import type { RoleKey } from '../core/types/auth';
import { DATABASE_SCHEMA } from './schema';
import { createPassportHash, parseSignaturePaths } from '../services/warehouse/passportIntegrity';

const DATABASE_NAME = 'asociacion_pataz.db';
let databasePromise: Promise<SQLite.SQLiteDatabase> | null = null;

export interface InventoryItem extends Insumo {
  almacenNombre: string;
}

export interface WarehouseStatusSummary extends Almacen {
  itemCount: number;
  lowStockCount: number;
}

export interface RecentActivity {
  id: string;
  entityType: SyncEntityType;
  title: string;
  detail: string;
  timestamp: string;
  syncStatus: SyncStatus;
  hasActa: number;
  codigoEnvio: string | null;
  estadoEnvio: EstadoEnvio | null;
  estadoConformidadEntrega: EstadoConformidadEntrega | null;
  diferenciaEntrega: number | null;
}

export interface PassportEvidenceInput {
  receptorNombre: string;
  receptorDni: string;
  receptorCargo: string;
  latitud: number | null;
  longitud: number | null;
  fotoUri: string | null;
  firmaSvgPaths: string | null;
}

interface ValidatedPassportEvidence {
  receptorNombre: string;
  receptorDni: string;
  receptorCargo: string;
  latitud: number | null;
  longitud: number | null;
  fotoUri: string | null;
  firmaSvgPaths: string;
}

export interface RegisterWarehouseMovementInput {
  tipo: TipoMovimiento;
  origen: OrigenMovimiento | null;
  insumoId: string;
  cantidad: number;
  responsable: string;
  destinoCaserio: string;
  evidencia?: PassportEvidenceInput;
}

interface TrackingActor {
  nombreCompleto: string;
  roleKey: RoleKey;
}

export interface DeliveryVerificationInput {
  cantidadEntregada: number;
  motivoDiferencia: MotivoDiferenciaEntrega | null;
  observacionEntrega: string | null;
  /** Evidencia del Acta de Entrega (PDF 2) — capturada al llegar a destino */
  entregaLatitud: number | null;
  entregaLongitud: number | null;
  entregaFotoUri: string | null;
  entregaFirmaSvgPaths: string | null;
  entregaReceptorNombre: string;
  entregaReceptorDni: string;
}

export interface InventoryBalance extends InventoryItem {
  cantidadSolicitada: number;
  diferencia: number;
  estadoBalance: 'DEFICIT' | 'EXCEDENTE' | 'EQUILIBRADO';
}

export interface DonationMovementSummary {
  insumoId: string;
  quantityDonated: number;
  quantityDispatched: number;
}

export interface ShipmentStatusCounts {
  inTransit: number;
  delivered: number;
}

export interface PendingSyncPackage {
  id: string;
  timestamp: string;
  entityType: SyncEntityType;
  endpoint: string;
}

const almacenes = [
  { id: 'alm-lavasen', nombre: 'Lavasen', ubicacion: 'Base logística Lavasen, Pataz' },
  { id: 'alm-maranon', nombre: 'Marañón', ubicacion: 'Base logística Marañón, La Libertad' },
  { id: 'alm-pataz', nombre: 'Pataz', ubicacion: 'Base logística Pataz, La Libertad' },
] as const;

const insumos = [
  { id: 'ins-papa-lavasen', codigo: 'AG-PAPA-325', nombre: 'Semillas de papa INIA-325', categoria: 'Agrícola', unidad: 'kg', stock: 240, minimo: 50, almacen: 'alm-lavasen', costo: 8.5 },
  { id: 'ins-palta-lavasen', codigo: 'AG-PALTA-HASS', nombre: 'Plantones de palta Hass', categoria: 'Agrícola', unidad: 'plantón', stock: 75, minimo: 40, almacen: 'alm-lavasen', costo: 12 },
  { id: 'ins-sulfato-pataz', codigo: 'SA-SULF-FER', nombre: 'Sulfato ferroso (suplemento contra anemia)', categoria: 'Salud', unidad: 'frasco', stock: 15, minimo: 30, almacen: 'alm-pataz', costo: 6.8 },
  { id: 'ins-kit-pataz', codigo: 'ED-KIT-ESC', nombre: 'Kit escolar básico', categoria: 'Educación', unidad: 'kit', stock: 125, minimo: 35, almacen: 'alm-pataz', costo: 45 },
  { id: 'ins-fertilizante-maranon', codigo: 'AG-FERT-ORG', nombre: 'Fertilizante orgánico', categoria: 'Agrícola', unidad: 'saco', stock: 72, minimo: 20, almacen: 'alm-maranon', costo: 32 },
  { id: 'ins-planton-queuna-maranon', codigo: 'AG-QUE-PLT', nombre: 'Plantones de queuña', categoria: 'Agrícola', unidad: 'plantón', stock: 310, minimo: 80, almacen: 'alm-maranon', costo: 4.5 },
  { id: 'ins-botiquin-lavasen', codigo: 'SA-BOT-PRI', nombre: 'Botiquín de primeros auxilios', categoria: 'Salud', unidad: 'unidad', stock: 20, minimo: 8, almacen: 'alm-lavasen', costo: 85 },
  { id: 'ins-kit-agua-maranon', codigo: 'ED-KIT-AGU', nombre: 'Kit de herramientas para agua y saneamiento', categoria: 'Educación', unidad: 'kit', stock: 14, minimo: 5, almacen: 'alm-maranon', costo: 120 },
] as const;

const proyectos = [
  { id: 'proy-salud-anemia', codigo: 'P01-SAL-ANEMIA', nombre: 'Prevención de anemia infantil', eje: 'Salud', caserio: 'Chagual', presupuesto: 12000 },
  { id: 'proy-salud-familiar', codigo: 'P02-SAL-FAMILIA', nombre: 'Acompañamiento a familias saludables', eje: 'Salud', caserio: 'Nimpana', presupuesto: 8500 },
  { id: 'proy-agri-papa', codigo: 'P03-AGR-PAPA', nombre: 'Fortalecimiento de cultivo de papa', eje: 'Agricultura', caserio: 'Lavasen', presupuesto: 18000 },
  { id: 'proy-agri-frutales', codigo: 'P04-AGR-FRUTAL', nombre: 'Instalación de frutales altoandinos', eje: 'Agricultura', caserio: 'Marañón', presupuesto: 22000 },
  { id: 'proy-educ-escuela', codigo: 'P05-EDU-ESCUELA', nombre: 'Apoyo a la educación rural', eje: 'Educación', caserio: 'Pataz', presupuesto: 15000 },
  { id: 'proy-salud-nutricion', codigo: 'P06-SAL-NUTRI', nombre: 'Nutrición y desarrollo infantil temprano', eje: 'Salud', caserio: 'Suyubamba', presupuesto: 9800 },
  { id: 'proy-salud-materna', codigo: 'P07-SAL-MATERNA', nombre: 'Salud materna y acompañamiento prenatal', eje: 'Salud', caserio: 'Vijus', presupuesto: 11000 },
  { id: 'proy-salud-promotores', codigo: 'P08-SAL-PROMO', nombre: 'Formación de promotores comunitarios de salud', eje: 'Salud', caserio: 'Shicun', presupuesto: 7500 },
  { id: 'proy-salud-bucal', codigo: 'P09-SAL-BUCAL', nombre: 'Jornadas de salud bucal comunitaria', eje: 'Salud', caserio: 'Chuquitambo', presupuesto: 6000 },
  { id: 'proy-salud-adolescencia', codigo: 'P10-SAL-ADOLESCENCIA', nombre: 'Bienestar y salud para adolescentes', eje: 'Salud', caserio: 'Campamento', presupuesto: 5500 },
  { id: 'proy-agri-semillas', codigo: 'P11-AGR-SEMILLAS', nombre: 'Producción local de semillas certificadas', eje: 'Agricultura', caserio: 'Cachica', presupuesto: 14000 },
  { id: 'proy-agri-huertos', codigo: 'P12-AGR-HUERTOS', nombre: 'Huertos familiares y seguridad alimentaria', eje: 'Agricultura', caserio: 'Pías', presupuesto: 10500 },
  { id: 'proy-agri-ganaderia', codigo: 'P13-AGR-GANADERIA', nombre: 'Mejoramiento de crianza de ganado menor', eje: 'Agricultura', caserio: 'Alacoto', presupuesto: 16000 },
  { id: 'proy-agri-suelos', codigo: 'P14-AGR-SUELOS', nombre: 'Conservación de suelos y abonos orgánicos', eje: 'Agricultura', caserio: 'Vista Florida', presupuesto: 8000 },
  { id: 'proy-agri-riego', codigo: 'P15-AGR-RIEGO', nombre: 'Riego tecnificado para agricultura familiar', eje: 'Agricultura', caserio: 'Huariracra', presupuesto: 25000 },
  { id: 'proy-agri-forestal', codigo: 'P16-AGR-FORESTAL', nombre: 'Reforestación con especies nativas altoandinas', eje: 'Agricultura', caserio: 'Los Alisos', presupuesto: 12000 },
  { id: 'proy-educ-lectura', codigo: 'P17-EDU-LECTURA', nombre: 'Lectura y comprensión en escuelas rurales', eje: 'Educación', caserio: 'Monchacap', presupuesto: 7000 },
  { id: 'proy-educ-becas', codigo: 'P18-EDU-BECAS', nombre: 'Acompañamiento educativo y continuidad escolar', eje: 'Educación', caserio: 'Bella Aurora', presupuesto: 9000 },
  { id: 'proy-educ-materiales', codigo: 'P19-EDU-MATERIALES', nombre: 'Acceso a materiales para aprendizaje', eje: 'Educación', caserio: 'Shorey Chico', presupuesto: 6500 },
  { id: 'proy-educ-docentes', codigo: 'P20-EDU-DOCENTES', nombre: 'Fortalecimiento de capacidades docentes', eje: 'Educación', caserio: 'Nuevo Progreso', presupuesto: 8000 },
  { id: 'proy-educ-digital', codigo: 'P21-EDU-DIGITAL', nombre: 'Recursos digitales para educación rural', eje: 'Educación', caserio: 'Tayabamba', presupuesto: 11000 },
  { id: 'proy-agua-potable', codigo: 'P22-AGUA-POTABLE', nombre: 'Mejoramiento del acceso a agua segura', eje: 'Agua y saneamiento', caserio: 'La Soledad', presupuesto: 32000 },
  { id: 'proy-agua-jass', codigo: 'P23-AGUA-JASS', nombre: 'Fortalecimiento de juntas administradoras de agua', eje: 'Agua y saneamiento', caserio: 'Cerro Grande', presupuesto: 18000 },
  { id: 'proy-agua-saneamiento', codigo: 'P24-AGUA-SANEAMIENTO', nombre: 'Educación sanitaria y saneamiento familiar', eje: 'Agua y saneamiento', caserio: 'Huaylillas', presupuesto: 14000 },
  { id: 'proy-agua-cloracion', codigo: 'P25-AGUA-CLORACION', nombre: 'Vigilancia de calidad y cloración de agua', eje: 'Agua y saneamiento', caserio: 'Shiracmaca', presupuesto: 9500 },
  { id: 'proy-agua-mantenimiento', codigo: 'P26-AGUA-MANTENIMIENTO', nombre: 'Mantenimiento de sistemas de agua rural', eje: 'Agua y saneamiento', caserio: 'San Fernando', presupuesto: 21000 },
  { id: 'proy-agua-higiene', codigo: 'P27-AGUA-HIGIENE', nombre: 'Prácticas saludables de higiene y manejo de residuos', eje: 'Agua y saneamiento', caserio: 'Caserío El Pozo', presupuesto: 7800 },
] as const;

interface OrdenCompraRow {
  id: string;
  codigoOrden: string;
  proyectoId: string;
  proyectoNombre: string;
  almacenDestinoId: string;
  almacenDestinoNombre: string;
  solicitanteId: string;
  solicitanteNombre: string;
  justificacion: string;
  prioridad: string;
  estado: string;
  itemsJson: string;
  fechaSolicitud: string;
  aprobadoPorNombre: string | null;
  fechaRevision: string | null;
  observacionRevision: string | null;
  fechaActualizacion: string;
  syncStatus: string;
}

interface OrdenCompraActor {
  id: string;
  nombreCompleto: string;
  roleKey: RoleKey;
}

const ORDER_PRIORITIES: PrioridadOrdenCompra[] = ['NORMAL', 'ALTA', 'URGENTE'];
const ORDER_STATES: EstadoOrdenCompra[] = ['PENDIENTE', 'APROBADA', 'APROBADA_PARCIAL', 'RECHAZADA', 'DESPACHADA'];

function parseOrderItems(itemsJson: string): OrdenCompraItem[] {
  let parsed: unknown;
  try {
    parsed = JSON.parse(itemsJson);
  } catch {
    throw new Error('La orden contiene una lista de insumos inválida.');
  }
  if (!Array.isArray(parsed) || parsed.length === 0) {
    throw new Error('La orden debe incluir al menos un insumo.');
  }

  return parsed.map((item: unknown) => {
    if (typeof item !== 'object' || item === null) {
      throw new Error('La orden contiene un insumo inválido.');
    }
    const candidate = item as Record<string, unknown>;
    if (
      !(candidate.insumoId === null || typeof candidate.insumoId === 'string') ||
      typeof candidate.nombre !== 'string' ||
      !candidate.nombre.trim() ||
      typeof candidate.unidad !== 'string' ||
      !candidate.unidad.trim() ||
      typeof candidate.cantidad !== 'number' ||
      !Number.isFinite(candidate.cantidad) ||
      candidate.cantidad <= 0
    ) {
      throw new Error('La orden contiene datos de insumo inválidos.');
    }
    return {
      insumoId: candidate.insumoId,
      nombre: candidate.nombre.trim(),
      cantidad: candidate.cantidad,
      unidad: candidate.unidad.trim(),
    };
  });
}

function mapPurchaseOrder(row: OrdenCompraRow): OrdenCompra {
  if (
    !ORDER_PRIORITIES.includes(row.prioridad as PrioridadOrdenCompra) ||
    !ORDER_STATES.includes(row.estado as EstadoOrdenCompra) ||
    (row.syncStatus !== 'PENDING' && row.syncStatus !== 'SYNCED')
  ) {
    throw new Error(`La orden ${row.codigoOrden} contiene un estado o prioridad inválidos.`);
  }
  return {
    id: row.id,
    codigoOrden: row.codigoOrden,
    proyectoId: row.proyectoId,
    proyectoNombre: row.proyectoNombre,
    almacenDestinoId: row.almacenDestinoId,
    almacenDestinoNombre: row.almacenDestinoNombre,
    solicitanteId: row.solicitanteId,
    solicitanteNombre: row.solicitanteNombre,
    justificacion: row.justificacion,
    prioridad: row.prioridad as PrioridadOrdenCompra,
    estado: row.estado as EstadoOrdenCompra,
    items: parseOrderItems(row.itemsJson),
    fechaSolicitud: row.fechaSolicitud,
    aprobadoPorNombre: row.aprobadoPorNombre,
    fechaRevision: row.fechaRevision,
    observacionRevision: row.observacionRevision,
    fechaActualizacion: row.fechaActualizacion,
    syncStatus: row.syncStatus,
  };
}

const PURCHASE_ORDER_SELECT = `
  SELECT
    o.id,
    o.codigo_orden AS codigoOrden,
    o.proyecto_id AS proyectoId,
    o.proyecto_nombre AS proyectoNombre,
    o.almacen_destino_id AS almacenDestinoId,
    a.nombre AS almacenDestinoNombre,
    o.solicitante_id AS solicitanteId,
    o.solicitante_nombre AS solicitanteNombre,
    o.justificacion,
    o.prioridad,
    o.estado,
    o.items_json AS itemsJson,
    o.fecha_solicitud AS fechaSolicitud,
    o.aprobado_por_nombre AS aprobadoPorNombre,
    o.fecha_revision AS fechaRevision,
    o.observacion_revision AS observacionRevision,
    o.fecha_actualizacion AS fechaActualizacion,
    o.sync_status AS syncStatus
  FROM ordenes_compra o
  INNER JOIN almacenes a ON a.id = o.almacen_destino_id`;

export async function getDatabase(): Promise<SQLite.SQLiteDatabase> {
  if (!databasePromise) {
    databasePromise = SQLite.openDatabaseAsync(DATABASE_NAME);
  }

  try {
    return await databasePromise;
  } catch (error) {
    databasePromise = null;
    throw error;
  }
}

export async function initDatabase(): Promise<void> {
  const database = await getDatabase();
  await database.execAsync(DATABASE_SCHEMA);
  await migrateProjectAxisConstraint(database);
  const movementColumns = new Set(
    (await database.getAllAsync<{ name: string }>(
      'PRAGMA table_info(movimientos_almacen)',
    )).map(({ name }) => name),
  );
  if (!movementColumns.has('origen')) {
    await database.execAsync(
      "ALTER TABLE movimientos_almacen ADD COLUMN origen TEXT CHECK (origen IN ('COMPRA', 'DONACION') OR origen IS NULL)",
    );
    movementColumns.add('origen');
  }

  const passportColumns = [
    ['receptor_nombre', 'TEXT'],
    ['receptor_dni', 'TEXT'],
    ['receptor_cargo', 'TEXT'],
    ['latitud', 'REAL'],
    ['longitud', 'REAL'],
    ['foto_uri', 'TEXT'],
    ['firma_svg_paths', 'TEXT'],
    ['hash_sha256', 'TEXT'],
  ] as const;
  for (const [name, type] of passportColumns) {
    if (!movementColumns.has(name)) {
      await database.execAsync(
        `ALTER TABLE movimientos_almacen ADD COLUMN ${name} ${type}`,
      );
      movementColumns.add(name);
    }
  }
  const trackingColumns = [
    ['codigo_envio', 'TEXT'],
    ['estado_envio', 'TEXT'],
    ['historial_tracking_json', 'TEXT'],
  ] as const;
  for (const [name, type] of trackingColumns) {
    if (!movementColumns.has(name)) {
      await database.execAsync(
        `ALTER TABLE movimientos_almacen ADD COLUMN ${name} ${type}`,
      );
      movementColumns.add(name);
    }
  }
  const deliveryColumns = [
    ['cantidad_entregada', 'REAL'],
    ['diferencia_entrega', 'REAL NOT NULL DEFAULT 0'],
    [
      'estado_conformidad_entrega',
      "TEXT NOT NULL DEFAULT 'PENDIENTE' CHECK (estado_conformidad_entrega IN ('PENDIENTE', 'COMPLETA', 'PARCIAL_CON_OBSERVACION'))",
    ],
    [
      'motivo_diferencia',
      `TEXT CHECK (motivo_diferencia IN ('Daño en ruta / clima', 'Entrega parcial / fraccionada', 'Merma operativa', 'Extravío en tránsito', 'Otro') OR motivo_diferencia IS NULL)`,
    ],
    ['observacion_entrega', 'TEXT'],
    ['entrega_latitud', 'REAL'],
    ['entrega_longitud', 'REAL'],
    ['entrega_foto_uri', 'TEXT'],
    ['entrega_firma_svg_paths', 'TEXT'],
    ['entrega_receptor_nombre', 'TEXT'],
    ['entrega_receptor_dni', 'TEXT'],
    ['hash_acta_entrega', 'TEXT'],
    ['costo_unitario_aplicado_pen', 'REAL NOT NULL DEFAULT 0'],
  ] as const;

  // Migrate insumos table (add costo_unitario_pen)
  const insumoColumns = new Set(
    (await database.getAllAsync<{ name: string }>(
      'PRAGMA table_info(insumos)',
    )).map(({ name }) => name),
  );
  if (!insumoColumns.has('costo_unitario_pen')) {
    await database.execAsync('ALTER TABLE insumos ADD COLUMN costo_unitario_pen REAL NOT NULL DEFAULT 0');
  }

  // Migrate proyectos table (add presupuesto_asignado_pen)
  const proyectosColumns = new Set(
    (await database.getAllAsync<{ name: string }>(
      'PRAGMA table_info(proyectos)',
    )).map(({ name }) => name),
  );
  if (!proyectosColumns.has('presupuesto_asignado_pen')) {
    await database.execAsync('ALTER TABLE proyectos ADD COLUMN presupuesto_asignado_pen REAL NOT NULL DEFAULT 0');
  }
  for (const [name, definition] of deliveryColumns) {
    if (!movementColumns.has(name)) {
      await database.execAsync(
        `ALTER TABLE movimientos_almacen ADD COLUMN ${name} ${definition}`,
      );
      movementColumns.add(name);
    }
  }
  await database.execAsync(
    'CREATE UNIQUE INDEX IF NOT EXISTS idx_movimientos_codigo_envio ON movimientos_almacen(codigo_envio)',
  );
  await backfillShipmentTracking(database);
  await migratePurchaseOrders(database);
  await migratePurchaseOrderStates(database);
  await migrateFichaCampoProgress(database);
  await createPassportImmutabilityTriggers(database);
  await seedInitialData(database);
}

async function migrateFichaCampoProgress(database: SQLite.SQLiteDatabase): Promise<void> {
  const columns = new Set(
    (await database.getAllAsync<{ name: string }>(
      'PRAGMA table_info(fichas_campo)',
    )).map(({ name }) => name),
  );
  const additions = [
    ['avance_fisico', 'REAL NOT NULL DEFAULT 0'],
    ['beneficiarios_atendidos', 'INTEGER NOT NULL DEFAULT 0'],
    ['gasto_valorizado', 'REAL NOT NULL DEFAULT 0'],
    ['incidencia', 'TEXT'],
    ['foto_evidencia_uri', 'TEXT'],
  ] as const;
  for (const [name, definition] of additions) {
    if (!columns.has(name)) {
      await database.execAsync(`ALTER TABLE fichas_campo ADD COLUMN ${name} ${definition}`);
    }
  }
  // Add aportes_externos table if missing
  await database.execAsync(`
    CREATE TABLE IF NOT EXISTS aportes_externos (
      id TEXT PRIMARY KEY NOT NULL,
      inversor_nombre TEXT NOT NULL,
      insumo_id TEXT NOT NULL REFERENCES insumos(id),
      almacen_destino_id TEXT NOT NULL REFERENCES almacenes(id),
      cantidad REAL NOT NULL CHECK (cantidad > 0),
      cantidad_recibida REAL CHECK (cantidad_recibida >= 0),
      fecha_estimada TEXT NOT NULL,
      estado TEXT NOT NULL CHECK (
        estado IN ('EN_CAMINO', 'ALMACENADO', 'ALMACENADO_PARCIAL', 'CANCELADO')
      ),
      registrado_por_nombre TEXT NOT NULL,
      fecha_registro TEXT NOT NULL,
      confirmado_por_nombre TEXT,
      nombre_transportista TEXT,
      fecha_confirmacion TEXT,
      evidencia_foto_uri TEXT,
      firma_transportista_svg TEXT,
      observaciones TEXT,
      movimiento_entrada_id TEXT,
      sync_status TEXT NOT NULL DEFAULT 'PENDING'
        CHECK (sync_status IN ('PENDING', 'SYNCED', 'ERROR', 'CONFLICTO_STOCK'))
    );
  `);
  await database.execAsync(
    'CREATE INDEX IF NOT EXISTS idx_aportes_estado ON aportes_externos(estado, fecha_registro)',
  );

  // Add new columns to existing aportes_externos installations
  const aporteColumns = new Set(
    (await database.getAllAsync<{ name: string }>(
      'PRAGMA table_info(aportes_externos)',
    )).map(({ name }) => name),
  );
  const aporteMigrations = [
    ['almacen_destino_id', 'TEXT NOT NULL DEFAULT \'alm-lavasen\''],
    ['cantidad_recibida', 'REAL'],
    ['nombre_transportista', 'TEXT'],
    ['firma_transportista_svg', 'TEXT'],
  ] as const;
  for (const [col, def] of aporteMigrations) {
    if (!aporteColumns.has(col)) {
      await database.execAsync(`ALTER TABLE aportes_externos ADD COLUMN ${col} ${def}`);
    }
  }
}

/**
 * Reconstruye ordenes_compra para permitir el estado APROBADA_PARCIAL
 * en instalaciones previas (el CHECK original no lo incluía).
 */
async function migratePurchaseOrderStates(database: SQLite.SQLiteDatabase): Promise<void> {
  const states = await database.getAllAsync<{ sql: string }>(
    "SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'ordenes_compra'",
  );
  const tableSql = states[0]?.sql ?? '';
  if (tableSql.includes('APROBADA_PARCIAL')) {
    return;
  }
  await database.execAsync('PRAGMA foreign_keys = OFF');
  try {
    await database.withTransactionAsync(async () => {
      await database.execAsync(`
        CREATE TABLE ordenes_compra_v2 (
          id TEXT PRIMARY KEY NOT NULL,
          codigo_orden TEXT NOT NULL UNIQUE,
          proyecto_id TEXT NOT NULL REFERENCES proyectos(id),
          proyecto_nombre TEXT NOT NULL,
          almacen_destino_id TEXT NOT NULL REFERENCES almacenes(id),
          solicitante_id TEXT NOT NULL,
          solicitante_nombre TEXT NOT NULL,
          justificacion TEXT NOT NULL,
          prioridad TEXT NOT NULL CHECK (prioridad IN ('NORMAL', 'ALTA', 'URGENTE')),
          estado TEXT NOT NULL CHECK (
            estado IN ('PENDIENTE', 'APROBADA', 'APROBADA_PARCIAL', 'RECHAZADA', 'DESPACHADA')
          ),
          items_json TEXT NOT NULL,
          fecha_solicitud TEXT NOT NULL,
          aprobado_por_nombre TEXT,
          fecha_revision TEXT,
          observacion_revision TEXT,
          fecha_atendida TEXT,
          fecha_actualizacion TEXT NOT NULL,
          sync_status TEXT NOT NULL DEFAULT 'PENDING'
            CHECK (sync_status IN ('PENDING', 'SYNCED', 'ERROR', 'CONFLICTO_STOCK'))
        );
      `);
      await database.execAsync(
        `INSERT INTO ordenes_compra_v2 (
          id, codigo_orden, proyecto_id, proyecto_nombre, almacen_destino_id,
          solicitante_id, solicitante_nombre, justificacion, prioridad, estado,
          items_json, fecha_solicitud, aprobado_por_nombre, fecha_revision,
          observacion_revision, fecha_atendida, fecha_actualizacion, sync_status
        )
        SELECT
          id, codigo_orden, proyecto_id, proyecto_nombre, almacen_destino_id,
          solicitante_id, solicitante_nombre, justificacion, prioridad, estado,
          items_json, fecha_solicitud, aprobado_por_nombre, fecha_revision,
          observacion_revision, fecha_atendida, fecha_actualizacion, sync_status
        FROM ordenes_compra`,
      );
      await database.execAsync('DROP TABLE ordenes_compra');
      await database.execAsync('ALTER TABLE ordenes_compra_v2 RENAME TO ordenes_compra');
      await database.execAsync(
        'CREATE INDEX IF NOT EXISTS idx_ordenes_sync_timestamp ON ordenes_compra(sync_status, fecha_actualizacion)',
      );
    });
  } finally {
    await database.execAsync('PRAGMA foreign_keys = ON');
  }
}

async function backfillShipmentTracking(
  database: SQLite.SQLiteDatabase,
): Promise<void> {
  const legacyShipments = await database.getAllAsync<{
    id: string;
    timestamp: string;
    responsable: string;
  }>(
    `SELECT id, timestamp, responsable
     FROM movimientos_almacen
     WHERE tipo = 'SALIDA' AND codigo_envio IS NULL
     ORDER BY timestamp ASC`,
  );
  if (legacyShipments.length === 0) {
    return;
  }

  await database.withTransactionAsync(async () => {
    for (const movement of legacyShipments) {
      const parsedYear = new Date(movement.timestamp).getUTCFullYear();
      const year = Number.isFinite(parsedYear) ? parsedYear : new Date().getUTCFullYear();
      const codigoEnvio = await generateShipmentCode(database, year);
      const hito: HitoTracking = {
        estado: 'REGISTRADO_ALMACEN',
        titulo: 'Registrado en Almacén',
        descripcion: 'Salida incorporada al seguimiento de envíos.',
        fechaHora: movement.timestamp,
        responsable: movement.responsable,
      };
      await database.runAsync(
        `UPDATE movimientos_almacen
         SET codigo_envio = ?, estado_envio = ?, historial_tracking_json = ?
         WHERE id = ? AND codigo_envio IS NULL`,
        codigoEnvio,
        hito.estado,
        JSON.stringify([hito]),
        movement.id,
      );
    }
  });
}

async function generateShipmentCode(
  database: SQLite.SQLiteDatabase,
  year: number,
): Promise<string> {
  const prefix = `SHL-${year}-`;
  const lastCode = await database.getFirstAsync<{ sequence: number }>(
    `SELECT COALESCE(
      MAX(CAST(substr(codigo_envio, ?) AS INTEGER)),
      0
    ) AS sequence
     FROM movimientos_almacen
     WHERE codigo_envio LIKE ?`,
    prefix.length + 1,
    `${prefix}%`,
  );
  return `${prefix}${String((lastCode?.sequence ?? 0) + 1).padStart(3, '0')}`;
}

async function migratePurchaseOrders(database: SQLite.SQLiteDatabase): Promise<void> {
  const columns = new Set(
    (await database.getAllAsync<{ name: string }>(
      'PRAGMA table_info(ordenes_compra)',
    )).map(({ name }) => name),
  );
  if (columns.size === 0) {
    return;
  }
  const additions = [
    ['fecha_atendida', 'TEXT'],
    ['fecha_actualizacion', "TEXT NOT NULL DEFAULT ''"],
    ['sync_status', "TEXT NOT NULL DEFAULT 'PENDING'"],
  ] as const;
  for (const [name, definition] of additions) {
    if (!columns.has(name)) {
      await database.execAsync(`ALTER TABLE ordenes_compra ADD COLUMN ${name} ${definition}`);
    }
  }
  await database.execAsync(
    'CREATE INDEX IF NOT EXISTS idx_ordenes_sync_timestamp ON ordenes_compra(sync_status, fecha_actualizacion)',
  );
}

async function createPassportImmutabilityTriggers(
  database: SQLite.SQLiteDatabase,
): Promise<void> {
  await database.execAsync(`
    CREATE TRIGGER IF NOT EXISTS trg_movimientos_pasaporte_immutable
    BEFORE UPDATE OF tipo, origen, insumo_id, cantidad, responsable, destino_caserio,
      timestamp, receptor_nombre, receptor_dni, receptor_cargo, latitud, longitud,
      foto_uri, firma_svg_paths, hash_sha256
    ON movimientos_almacen
    WHEN OLD.hash_sha256 IS NOT NULL
    BEGIN
      SELECT RAISE(ABORT, 'La evidencia fiduciaria de esta salida es inmutable.');
    END;

    CREATE TRIGGER IF NOT EXISTS trg_movimientos_pasaporte_no_delete
    BEFORE DELETE ON movimientos_almacen
    WHEN OLD.hash_sha256 IS NOT NULL
    BEGIN
      SELECT RAISE(ABORT, 'No se puede eliminar una salida con evidencia fiduciaria.');
    END;
  `);
}

async function migrateProjectAxisConstraint(
  database: SQLite.SQLiteDatabase,
): Promise<void> {
  const projectTable = await database.getFirstAsync<{ sql: string | null }>(
    "SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'proyectos'",
  );
  if (!projectTable?.sql || projectTable.sql.includes('Agua y saneamiento')) {
    return;
  }

  await database.execAsync('PRAGMA foreign_keys = OFF');
  try {
    await database.withTransactionAsync(async () => {
      await database.execAsync(`
        CREATE TABLE proyectos_v2 (
          id TEXT PRIMARY KEY NOT NULL,
          codigo TEXT NOT NULL UNIQUE,
          nombre TEXT NOT NULL,
          eje TEXT NOT NULL CHECK (
            eje IN ('Salud', 'Agricultura', 'Educación', 'Agua y saneamiento')
          ),
          caserio TEXT NOT NULL
        );
        INSERT INTO proyectos_v2 (id, codigo, nombre, eje, caserio)
          SELECT id, codigo, nombre, eje, caserio FROM proyectos;
        DROP TABLE proyectos;
        ALTER TABLE proyectos_v2 RENAME TO proyectos;
      `);
    });
  } finally {
    await database.execAsync('PRAGMA foreign_keys = ON');
  }
}

export async function seedInitialData(
  existingDatabase?: SQLite.SQLiteDatabase,
): Promise<void> {
  const database = existingDatabase ?? await getDatabase();

  await database.withTransactionAsync(async () => {
    for (const warehouse of almacenes) {
      await database.runAsync(
        'INSERT OR IGNORE INTO almacenes (id, nombre, ubicacion) VALUES (?, ?, ?)',
        warehouse.id,
        warehouse.nombre,
        warehouse.ubicacion,
      );
    }

    for (const item of insumos) {
      await database.runAsync(
        `INSERT OR IGNORE INTO insumos
          (id, codigo, nombre, categoria, unidad, stock_actual, stock_minimo, costo_unitario_pen, almacen_id)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        item.id,
        item.codigo,
        item.nombre,
        item.categoria,
        item.unidad,
        item.stock,
        item.minimo,
        item.costo,
        item.almacen,
      );
    }

    const seedStockAdjustments = [
      { id: 'ins-botiquin-lavasen', previous: 18, current: 20 },
      { id: 'ins-sulfato-pataz', previous: 96, current: 15 },
      { id: 'ins-palta-lavasen', previous: 180, current: 75 },
    ];
    for (const item of seedStockAdjustments) {
      await database.runAsync(
        `UPDATE insumos
         SET stock_actual = ?
         WHERE id = ? AND stock_actual = ?
           AND NOT EXISTS (
             SELECT 1 FROM movimientos_almacen
             WHERE movimientos_almacen.insumo_id = insumos.id
           )`,
        item.current,
        item.id,
        item.previous,
      );
    }
    await database.runAsync(
      `UPDATE insumos
       SET stock_minimo = 30
       WHERE id = 'ins-palta-lavasen' AND stock_minimo = 40
         AND NOT EXISTS (
           SELECT 1 FROM movimientos_almacen
           WHERE movimientos_almacen.insumo_id = insumos.id
         )`,
    );

    for (const project of proyectos) {
      await database.runAsync(
        'INSERT OR IGNORE INTO proyectos (id, codigo, nombre, eje, caserio, presupuesto_asignado_pen) VALUES (?, ?, ?, ?, ?, ?)',
        project.id,
        project.codigo,
        project.nombre,
        project.eje,
        project.caserio,
        project.presupuesto ?? 0,
      );
    }

    const seededAt = new Date().toISOString();
    const donationMovements = await database.getFirstAsync<{ count: number }>(
      'SELECT COUNT(*) AS count FROM movimientos_almacen WHERE insumo_id = ?',
      'ins-palta-lavasen',
    );
    if ((donationMovements?.count ?? 0) === 0) {
      await database.runAsync(
        `INSERT OR IGNORE INTO movimientos_almacen
          (id, tipo, origen, insumo_id, cantidad, responsable, destino_caserio,
           timestamp, sync_status, costo_unitario_aplicado_pen)
         VALUES ('mov-seed-donacion-palta', 'ENTRADA', 'DONACION', ?, 75,
           'Registro de donación institucional', NULL, ?, 'SYNCED', 12.00)`,
        'ins-palta-lavasen',
        seededAt,
      );
    }

    const seedOrders: {
      id: string;
      codigo: string;
      proyectoId: string;
      proyectoNombre: string;
      almacenId: string;
      solicitanteId: string;
      solicitanteNombre: string;
      justificacion: string;
      prioridad: PrioridadOrdenCompra;
      estado: EstadoOrdenCompra;
      items: OrdenCompraItem[];
      aprobadoPor: string | null;
      fechaRevision: string | null;
      observacion: string | null;
    }[] = [
      {
        id: 'oc-seed-agua-001',
        codigo: 'OC-2026-001',
        proyectoId: 'proy-agua-potable',
        proyectoNombre: 'Mejoramiento del acceso a agua segura',
        almacenId: 'alm-maranon',
        solicitanteId: 'pataz-operario-02',
        solicitanteNombre: 'José Luis Sánchez Vega',
        justificacion: 'Reposición de materiales para ampliar la cobertura de agua segura en el proyecto.',
        prioridad: 'ALTA',
        estado: 'PENDIENTE',
        items: [
          { insumoId: 'ins-kit-agua-maranon', nombre: 'Kit de herramientas para agua y saneamiento', cantidad: 4, unidad: 'kit' },
          { insumoId: null, nombre: 'Tubería PVC de 1 pulgada', cantidad: 120, unidad: 'metro' },
        ],
        aprobadoPor: null,
        fechaRevision: null,
        observacion: null,
      },
      {
        id: 'oc-seed-agua-002',
        codigo: 'OC-2026-002',
        proyectoId: 'proy-agua-saneamiento',
        proyectoNombre: 'Educación sanitaria y saneamiento familiar',
        almacenId: 'alm-pataz',
        solicitanteId: 'pataz-operario-02',
        solicitanteNombre: 'José Luis Sánchez Vega',
        justificacion: 'Materiales para las jornadas comunitarias de educación sanitaria.',
        prioridad: 'NORMAL',
        estado: 'APROBADA',
        items: [
          { insumoId: 'ins-kit-pataz', nombre: 'Kit escolar básico', cantidad: 12, unidad: 'kit' },
        ],
        aprobadoPor: 'Rosa Elena Castillo Díaz',
        fechaRevision: seededAt,
        observacion: 'Aprobada para despacho según disponibilidad.',
      },
      {
        id: 'oc-seed-desbalance-003',
        codigo: 'OC-2026-003',
        proyectoId: 'proy-agua-jass',
        proyectoNombre: 'Fortalecimiento de juntas administradoras de agua',
        almacenId: 'alm-lavasen',
        solicitanteId: 'pataz-operario-02',
        solicitanteNombre: 'José Luis Sánchez Vega',
        justificacion: 'Reposición prioritaria de botiquines para brigadas comunitarias.',
        prioridad: 'ALTA',
        estado: 'PENDIENTE',
        items: [
          { insumoId: 'ins-botiquin-lavasen', nombre: 'Botiquín de primeros auxilios', cantidad: 32, unidad: 'unidad' },
        ],
        aprobadoPor: null,
        fechaRevision: null,
        observacion: null,
      },
      {
        id: 'oc-seed-desbalance-004',
        codigo: 'OC-2026-004',
        proyectoId: 'proy-salud-anemia',
        proyectoNombre: 'Prevención de anemia infantil',
        almacenId: 'alm-pataz',
        solicitanteId: 'pataz-operario-02',
        solicitanteNombre: 'José Luis Sánchez Vega',
        justificacion: 'Cobertura de suplementación para las próximas jornadas de salud.',
        prioridad: 'URGENTE',
        estado: 'PENDIENTE',
        items: [
          { insumoId: 'ins-sulfato-pataz', nombre: 'Sulfato ferroso (suplemento contra anemia)', cantidad: 28, unidad: 'frasco' },
        ],
        aprobadoPor: null,
        fechaRevision: null,
        observacion: null,
      },
      {
        id: 'oc-seed-desbalance-005',
        codigo: 'OC-2026-005',
        proyectoId: 'proy-agri-frutales',
        proyectoNombre: 'Instalación de frutales altoandinos',
        almacenId: 'alm-lavasen',
        solicitanteId: 'pataz-operario-02',
        solicitanteNombre: 'José Luis Sánchez Vega',
        justificacion: 'Asignación de plantones para las parcelas demostrativas.',
        prioridad: 'NORMAL',
        estado: 'APROBADA',
        items: [
          { insumoId: 'ins-palta-lavasen', nombre: 'Plantones de palta Hass', cantidad: 20, unidad: 'plantón' },
        ],
        aprobadoPor: 'Rosa Elena Castillo Díaz',
        fechaRevision: seededAt,
        observacion: 'Aprobada para asignación a las parcelas demostrativas.',
      },
    ];

    for (const order of seedOrders) {
      await database.runAsync(
        `INSERT OR IGNORE INTO ordenes_compra
          (id, codigo_orden, proyecto_id, proyecto_nombre, almacen_destino_id,
           solicitante_id, solicitante_nombre, justificacion, prioridad, estado,
           items_json, fecha_solicitud, aprobado_por_nombre, fecha_revision,
           observacion_revision, fecha_atendida, fecha_actualizacion, sync_status)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, ?, 'PENDING')`,
        order.id,
        order.codigo,
        order.proyectoId,
        order.proyectoNombre,
        order.almacenId,
        order.solicitanteId,
        order.solicitanteNombre,
        order.justificacion,
        order.prioridad,
        order.estado,
        JSON.stringify(order.items),
        seededAt,
        order.aprobadoPor,
        order.fechaRevision,
        order.observacion,
        seededAt,
      );
    }
  });
}

export async function getPendingRecordCount(): Promise<number> {
  const database = await getDatabase();
  const result = await database.getFirstAsync<{ count: number }>(
    `SELECT
      (SELECT COUNT(*) FROM movimientos_almacen WHERE sync_status IN ('PENDING', 'ERROR')) +
      (SELECT COUNT(*) FROM fichas_campo WHERE sync_status IN ('PENDING', 'ERROR')) +
      (SELECT COUNT(*) FROM ordenes_compra WHERE sync_status = 'PENDING') AS count`,
  );

  return result?.count ?? 0;
}

export async function getProjectCount(): Promise<number> {
  const database = await getDatabase();
  const result = await database.getFirstAsync<{ count: number }>(
    'SELECT COUNT(*) AS count FROM proyectos',
  );
  return result?.count ?? 0;
}

export async function getPendingSyncPackages(limit = 20): Promise<PendingSyncPackage[]> {
  const database = await getDatabase();
  const [movements, fieldForms, orders, aportes] = await Promise.all([
    database.getAllAsync<{ id: string; timestamp: string }>(
      `SELECT id, timestamp FROM movimientos_almacen
       WHERE sync_status IN ('PENDING', 'ERROR') ORDER BY timestamp ASC LIMIT ?`,
      limit,
    ),
    database.getAllAsync<{ id: string; timestamp: string }>(
      `SELECT id, timestamp FROM fichas_campo
       WHERE sync_status IN ('PENDING', 'ERROR') ORDER BY timestamp ASC LIMIT ?`,
      limit,
    ),
    database.getAllAsync<{ id: string; timestamp: string }>(
      `SELECT id, fecha_actualizacion AS timestamp FROM ordenes_compra
       WHERE sync_status = 'PENDING' ORDER BY fecha_actualizacion ASC LIMIT ?`,
      limit,
    ),
    database.getAllAsync<{ id: string; timestamp: string }>(
      `SELECT id, fecha_registro AS timestamp FROM aportes_externos
       WHERE sync_status IN ('PENDING', 'ERROR') ORDER BY fecha_registro ASC LIMIT ?`,
      limit,
    ),
  ]);
  return [
    ...movements.map((item) => ({
      ...item,
      entityType: 'MOVIMIENTO_ALMACEN' as const,
      endpoint: '/api/v1/sisgeap/movimientos',
    })),
    ...fieldForms.map((item) => ({
      ...item,
      entityType: 'FICHA_CAMPO' as const,
      endpoint: '/api/v1/sisgeap/fichas-campo',
    })),
    ...orders.map((item) => ({
      ...item,
      entityType: 'ORDEN_COMPRA' as const,
      endpoint: '/api/v1/sisgeap/ordenes-compra',
    })),
    ...aportes.map((item) => ({
      ...item,
      entityType: 'APORTE_EXTERNO' as const,
      endpoint: '/api/v1/sisgeap/aportes-externos',
    })),
  ].sort((first, second) => first.timestamp.localeCompare(second.timestamp))
    .slice(0, limit);
}

export async function completeSyncPackage(item: PendingSyncPackage): Promise<void> {
  const tableByEntity: Record<SyncEntityType, string> = {
    MOVIMIENTO_ALMACEN: 'movimientos_almacen',
    FICHA_CAMPO: 'fichas_campo',
    ORDEN_COMPRA: 'ordenes_compra',
    APORTE_EXTERNO: 'aportes_externos',
  };
  const database = await getDatabase();
  const timestamp = new Date().toISOString();
  await database.withTransactionAsync(async () => {
    const result = await database.runAsync(
      `UPDATE ${tableByEntity[item.entityType]} SET sync_status = 'SYNCED' WHERE id = ?`,
      item.id,
    );
    if (result.changes !== 1) {
      throw new Error('El registro de sincronización ya no existe en la base local.');
    }
    await database.runAsync(
      `INSERT INTO sync_logs
        (id, entity_type, entity_id, sync_status, message, timestamp, endpoint)
       VALUES (?, ?, ?, 'SUCCESS', ?, ?, ?)`,
      Crypto.randomUUID(),
      item.entityType,
      item.id,
      'Paquete aceptado por el gateway simulado SISGEAP.',
      timestamp,
      item.endpoint,
    );
  });
}

export async function getSyncDashboardData(): Promise<SyncDashboardData> {
  const database = await getDatabase();
  const [
    movementCounts,
    fieldCounts,
    orderCounts,
    pendingApprovalOrderCounts,
    aporteCounts,
    movementRows,
    fieldRows,
    orderRows,
    aporteRows,
  ] = await Promise.all([
    database.getFirstAsync<{
      pendingMovementCount: number;
    }>(
      `SELECT
        COUNT(CASE WHEN sync_status IN ('PENDING', 'ERROR') THEN 1 END)
          AS pendingMovementCount
       FROM movimientos_almacen`,
    ),
    database.getFirstAsync<{ pendingFieldCount: number }>(
      `SELECT COUNT(CASE WHEN sync_status IN ('PENDING', 'ERROR') THEN 1 END)
         AS pendingFieldCount
       FROM fichas_campo`,
    ),
    database.getFirstAsync<{ pendingOrderCount: number }>(
      `SELECT COUNT(*) AS pendingOrderCount FROM ordenes_compra
       WHERE sync_status = 'PENDING'`,
    ),
    database.getFirstAsync<{ pendingApprovalOrderCount: number }>(
      `SELECT COUNT(*) AS pendingApprovalOrderCount FROM ordenes_compra
       WHERE estado = 'PENDIENTE'`,
    ),
    database.getFirstAsync<{ pendingAporteCount: number }>(
      `SELECT COUNT(CASE WHEN sync_status IN ('PENDING', 'ERROR') THEN 1 END)
         AS pendingAporteCount
       FROM aportes_externos`,
    ),
    database.getAllAsync<SyncQueueEntry>(
      `SELECT
        m.id,
        'MOVIMIENTO_ALMACEN' AS entityType,
        CASE
          WHEN m.tipo = 'ENTRADA' THEN
            'Entrada · ' || CASE m.origen
              WHEN 'DONACION' THEN 'Donación'
              WHEN 'COMPRA' THEN 'Compra'
              ELSE 'Sin origen'
            END
          ELSE 'Salida · ' || COALESCE(m.destino_caserio, 'Sin destino')
        END AS title,
        i.nombre || ' · ' || a.nombre || ' · Responsable: ' || m.responsable AS detail,
        m.timestamp,
        m.sync_status AS syncStatus
      FROM movimientos_almacen m
      INNER JOIN insumos i ON i.id = m.insumo_id
      INNER JOIN almacenes a ON a.id = i.almacen_id
      WHERE m.sync_status IN ('PENDING', 'ERROR')`,
    ),
    database.getAllAsync<SyncQueueEntry>(
      `SELECT
        f.id,
        'FICHA_CAMPO' AS entityType,
        'Ficha de campo · ' || p.codigo AS title,
        p.nombre || ' · ' || f.beneficiario_nombre || ' · ' || p.caserio AS detail,
        f.timestamp,
        f.sync_status AS syncStatus
      FROM fichas_campo f
      INNER JOIN proyectos p ON p.id = f.proyecto_id
      WHERE f.sync_status IN ('PENDING', 'ERROR')`,
    ),
    database.getAllAsync<SyncQueueEntry>(
      `SELECT
        o.id,
        'ORDEN_COMPRA' AS entityType,
        'Orden de compra · ' || o.codigo_orden AS title,
        o.proyecto_nombre || ' · ' || a.nombre || ' · ' || o.estado AS detail,
        o.fecha_actualizacion AS timestamp,
        o.sync_status AS syncStatus
      FROM ordenes_compra o
      INNER JOIN almacenes a ON a.id = o.almacen_destino_id
      WHERE o.sync_status = 'PENDING'`,
    ),
    database.getAllAsync<SyncQueueEntry>(
      `SELECT
        ap.id,
        'APORTE_EXTERNO' AS entityType,
        'Aporte externo · ' || ap.inversor_nombre AS title,
        i.nombre || ' · ' || ap.cantidad || ' ' || i.unidad || ' · ' || ap.estado AS detail,
        ap.fecha_registro AS timestamp,
        ap.sync_status AS syncStatus
      FROM aportes_externos ap
      INNER JOIN insumos i ON i.id = ap.insumo_id
      WHERE ap.sync_status IN ('PENDING', 'ERROR')`,
    ),
  ]);

  const queue = [...movementRows, ...fieldRows, ...orderRows, ...aporteRows].sort((first, second) =>
    first.timestamp.localeCompare(second.timestamp),
  );

  return {
    pendingMovementCount: movementCounts?.pendingMovementCount ?? 0,
    pendingFieldCount: fieldCounts?.pendingFieldCount ?? 0,
    pendingOrderCount: orderCounts?.pendingOrderCount ?? 0,
    pendingAporteCount: aporteCounts?.pendingAporteCount ?? 0,
    pendingApprovalOrderCount: pendingApprovalOrderCounts?.pendingApprovalOrderCount ?? 0,
    queue,
  };
}

export async function getPurchaseOrders(
  status?: EstadoOrdenCompra,
): Promise<OrdenCompra[]> {
  const database = await getDatabase();
  const query = `${PURCHASE_ORDER_SELECT}
    ${status ? 'WHERE o.estado = ?' : ''}
    ORDER BY o.fecha_solicitud DESC, o.codigo_orden DESC`;
  const rows = status
    ? await database.getAllAsync<OrdenCompraRow>(query, status)
    : await database.getAllAsync<OrdenCompraRow>(query);
  return rows.map(mapPurchaseOrder);
}

export async function getPurchaseOrder(id: string): Promise<OrdenCompra | null> {
  const database = await getDatabase();
  const row = await database.getFirstAsync<OrdenCompraRow>(
    `${PURCHASE_ORDER_SELECT} WHERE o.id = ?`,
    id,
  );
  return row ? mapPurchaseOrder(row) : null;
}

export async function createPurchaseOrder(
  input: NuevaOrdenCompraInput,
  actor: OrdenCompraActor,
): Promise<OrdenCompra> {
  if (actor.roleKey !== 'OPERARIO') {
    throw new Error('Solo el Operario de Campo puede crear requerimientos de compra.');
  }
  const justification = input.justificacion.trim();
  const items = parseOrderItems(JSON.stringify(input.items));
  if (justification.length < 10) {
    throw new Error('La justificación técnica debe incluir al menos 10 caracteres.');
  }
  if (!ORDER_PRIORITIES.includes(input.prioridad)) {
    throw new Error('Selecciona una prioridad válida.');
  }

  const database = await getDatabase();
  const orderId = Crypto.randomUUID();
  const timestamp = new Date().toISOString();
  let createdOrder: OrdenCompra | undefined;

  await database.withTransactionAsync(async () => {
    const project = await database.getFirstAsync<{ nombre: string }>(
      'SELECT nombre FROM proyectos WHERE id = ?',
      input.proyectoId,
    );
    const warehouse = await database.getFirstAsync<{ nombre: string }>(
      'SELECT nombre FROM almacenes WHERE id = ?',
      input.almacenDestinoId,
    );
    if (!project || !warehouse) {
      throw new Error('Selecciona un proyecto y un almacén existentes.');
    }
    for (const item of items) {
      if (item.insumoId) {
        const catalogItem = await database.getFirstAsync<{ nombre: string; unidad: string }>(
          'SELECT nombre, unidad FROM insumos WHERE id = ?',
          item.insumoId,
        );
        if (!catalogItem) {
          throw new Error(`El insumo ${item.nombre} ya no existe en el catálogo local.`);
        }
        if (
          catalogItem.nombre !== item.nombre ||
          catalogItem.unidad !== item.unidad
        ) {
          throw new Error('Los datos del insumo seleccionado ya no coinciden con el catálogo local.');
        }
      }
    }
    const currentYear = new Date().getFullYear();
    const previousCode = await database.getFirstAsync<{ codigoOrden: string }>(
      `SELECT codigo_orden AS codigoOrden FROM ordenes_compra
       WHERE codigo_orden LIKE ? ORDER BY codigo_orden DESC LIMIT 1`,
      `REQ-${currentYear}-%`,
    );
    const previousSequence = previousCode
      ? Number(previousCode.codigoOrden.split('-').pop())
      : 0;
    const nextSequence = Number.isFinite(previousSequence) ? previousSequence + 1 : 1;
    const code = `REQ-${currentYear}-${String(nextSequence).padStart(3, '0')}`;

    await database.runAsync(
      `INSERT INTO ordenes_compra
        (id, codigo_orden, proyecto_id, proyecto_nombre, almacen_destino_id,
         solicitante_id, solicitante_nombre, justificacion, prioridad, estado,
         items_json, fecha_solicitud, aprobado_por_nombre, fecha_revision,
         observacion_revision, fecha_atendida, fecha_actualizacion, sync_status)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'PENDIENTE', ?, ?, NULL, NULL, NULL, NULL, ?, 'PENDING')`,
      orderId,
      code,
      input.proyectoId,
      project.nombre,
      input.almacenDestinoId,
      actor.id,
      actor.nombreCompleto,
      justification,
      input.prioridad,
      JSON.stringify(items),
      timestamp,
      timestamp,
    );
    createdOrder = {
      id: orderId,
      codigoOrden: code,
      proyectoId: input.proyectoId,
      proyectoNombre: project.nombre,
      almacenDestinoId: input.almacenDestinoId,
      almacenDestinoNombre: warehouse.nombre,
      solicitanteId: actor.id,
      solicitanteNombre: actor.nombreCompleto,
      justificacion: justification,
      prioridad: input.prioridad,
      estado: 'PENDIENTE',
      items,
      fechaSolicitud: timestamp,
      aprobadoPorNombre: null,
      fechaRevision: null,
      observacionRevision: null,
      fechaActualizacion: timestamp,
      syncStatus: 'PENDING',
    };
  });

  if (!createdOrder) {
    throw new Error('No se pudo guardar la orden de compra.');
  }
  return createdOrder;
}

export async function reviewPurchaseOrder(
  orderId: string,
  decision: ReviewDecisionOrdenCompra,
  observation: string,
  actor: OrdenCompraActor,
  adjustedItems?: OrdenCompraItem[],
): Promise<void> {
  if (actor.roleKey !== 'ADMIN') {
    throw new Error('Solo el Administrador puede evaluar, aprobar o rechazar requerimientos.');
  }
  const timestamp = new Date().toISOString();
  const database = await getDatabase();
  const order = await database.getFirstAsync<{ itemsJson: string }>(
    'SELECT items_json AS itemsJson FROM ordenes_compra WHERE id = ? AND estado = ?',
    orderId,
    'PENDIENTE',
  );
  if (!order) {
    throw new Error('La orden ya no está pendiente o no existe.');
  }
  let itemsJson = order.itemsJson;
  if (decision === 'APROBADA_PARCIAL') {
    if (!adjustedItems || adjustedItems.length === 0) {
      throw new Error('Ajusta las cantidades para aprobar parcialmente la orden.');
    }
    const originalItems = parseOrderItems(order.itemsJson);
    const adjusted = adjustedItems.map((item, index) => {
      const original = originalItems[index];
      if (!original || original.nombre !== item.nombre) {
        throw new Error('Los ítems ajustados deben coincidir con la solicitud original.');
      }
      if (
        !Number.isFinite(item.cantidad)
        || item.cantidad <= 0
        || item.cantidad > original.cantidad
      ) {
        throw new Error(
          `La cantidad de ${original.nombre} debe ser mayor que cero y no superar lo solicitado.`,
        );
      }
      return { ...original, cantidad: item.cantidad };
    });
    if (adjusted.every((item, index) => item.cantidad === originalItems[index].cantidad)) {
      throw new Error(
        'La aprobación parcial requiere al menos una cantidad reducida; usa la aprobación total.',
      );
    }
    itemsJson = JSON.stringify(adjusted);
  }
  const result = await database.runAsync(
    `UPDATE ordenes_compra
     SET estado = ?, aprobado_por_nombre = ?, fecha_revision = ?,
         observacion_revision = ?, items_json = ?, fecha_actualizacion = ?, sync_status = 'PENDING'
     WHERE id = ? AND estado = 'PENDIENTE'`,
    decision,
    actor.nombreCompleto,
    timestamp,
    observation.trim() || null,
    itemsJson,
    timestamp,
    orderId,
  );
  if (result.changes === 0) {
    throw new Error('La orden ya no está pendiente o no existe.');
  }
}

export async function markPurchaseOrderDispatched(
  orderId: string,
  actor: OrdenCompraActor,
): Promise<void> {
  if (actor.roleKey !== 'OPERARIO') {
    throw new Error('Solo el Operario de Campo puede confirmar una orden despachada.');
  }
  const timestamp = new Date().toISOString();
  const database = await getDatabase();
  const result = await database.runAsync(
    `UPDATE ordenes_compra
     SET estado = 'DESPACHADA', fecha_atendida = ?, fecha_actualizacion = ?,
         sync_status = 'PENDING'
     WHERE id = ? AND estado IN ('APROBADA', 'APROBADA_PARCIAL')`,
    timestamp,
    timestamp,
    orderId,
  );
  if (result.changes === 0) {
    throw new Error('Solo se puede despachar una orden aprobada.');
  }
}

/** @deprecated Use markPurchaseOrderDispatched */
export async function markPurchaseOrderAttended(
  orderId: string,
  actor: OrdenCompraActor,
): Promise<void> {
  return markPurchaseOrderDispatched(orderId, actor);
}

export async function getProjectSummaries(): Promise<ProyectoCampoResumen[]> {
  const database = await getDatabase();
  return database.getAllAsync<ProyectoCampoResumen>(
    `SELECT
      p.id,
      p.codigo,
      p.nombre,
      p.eje,
      p.caserio,
      COUNT(f.id) AS totalFichas,
      SUM(CASE WHEN f.sync_status = 'PENDING' THEN 1 ELSE 0 END) AS pendientesSync,
      SUM(CASE WHEN f.sync_status = 'ERROR' OR f.sync_status = 'CONFLICTO_STOCK' THEN 1 ELSE 0 END) AS erroresSync,
      SUM(CASE WHEN f.sync_status = 'SYNCED' THEN 1 ELSE 0 END) AS fichasSincronizadas,
      COALESCE(AVG(f.avance_fisico), 0) AS avancePromedio,
      COALESCE(SUM(f.gasto_valorizado), 0) AS gastoValorizadoTotal
    FROM proyectos p
    LEFT JOIN fichas_campo f ON f.proyecto_id = p.id
    GROUP BY p.id, p.codigo, p.nombre, p.eje, p.caserio
    ORDER BY p.codigo ASC`,
  );
}

interface DecisionActor {
  nombreCompleto: string;
  roleKey: RoleKey;
}

async function getRequestedQuantity(
  database: SQLite.SQLiteDatabase,
  insumoId: string,
): Promise<number> {
  const activeOrders = await database.getAllAsync<{ itemsJson: string }>(
    `SELECT items_json AS itemsJson
     FROM ordenes_compra
     WHERE estado IN ('PENDIENTE', 'APROBADA')`,
  );
  return activeOrders.reduce((total, order) => (
    total + parseOrderItems(order.itemsJson)
      .filter((item) => item.insumoId === insumoId)
      .reduce((itemTotal, item) => itemTotal + item.cantidad, 0)
  ), 0);
}

export async function approveManagerialDecision(
  input: AprobarDecisionGerencialInput,
  actor: DecisionActor,
): Promise<DecisionGerencial> {
  if (actor.roleKey !== 'ADMIN') {
    throw new Error('Se requiere perfil de Gerencia/Administración para aprobar esta decisión.');
  }
  const titulo = input.titulo.trim();
  const detalle = input.detalle.trim();
  const destino = input.caserioOProyectoDestino?.trim() ?? '';
  if (!titulo || detalle.length < 8 || !destino) {
    throw new Error('Completa el título, la resolución y el destino de la decisión.');
  }

  const requiresInventory = input.tipo === 'NUEVO_PROYECTO_DONACION'
    || input.tipo === 'ABASTECIMIENTO_DESBALANCE';
  if (
    requiresInventory &&
    (!input.insumoId ||
      !input.insumoRelacionado?.trim() ||
      !Number.isFinite(input.cantidadInvolucrada) ||
      input.cantidadInvolucrada === null ||
      input.cantidadInvolucrada <= 0)
  ) {
    throw new Error('La decisión requiere un insumo y una cantidad válida.');
  }
  if (input.tipo === 'NUEVO_PROYECTO_DONACION') {
    const project = input.nuevoProyecto;
    if (!project || project.nombre.trim().length < 4 || project.caserio.trim().length < 2) {
      throw new Error('Completa el nombre del proyecto y el caserío de intervención.');
    }
  } else if (
    (input.tipo as string) === 'REDISTRIBUCION_STOCK'
    || input.tipo === 'REASIGNACION_ENTRE_SEDES'
    || input.tipo === 'RESOLUCION_CONFLICTO_STOCK'
    || input.tipo === 'CIERRE_MERMA_ENTREGA'
  ) {
    // Not yet enabled in this release
  }

  const database = await getDatabase();
  const id = Crypto.randomUUID();
  const fechaHora = new Date().toISOString();
  const decision: DecisionGerencial = {
    id,
    tipo: input.tipo,
    titulo,
    detalle,
    insumoRelacionado: input.insumoRelacionado,
    cantidadInvolucrada: input.cantidadInvolucrada,
    caserioOProyectoDestino: destino,
    decididoPorNombre: actor.nombreCompleto,
    fechaHora,
    estado: 'APROBADA',
  };

  await database.withTransactionAsync(async () => {
    if (requiresInventory && input.insumoId && input.cantidadInvolucrada !== null) {
      const item = await database.getFirstAsync<{
        nombre: string;
        stockActual: number;
        stockMinimo: number;
      }>(
        `SELECT nombre, stock_actual AS stockActual, stock_minimo AS stockMinimo
         FROM insumos WHERE id = ?`,
        input.insumoId,
      );
      if (!item) {
        throw new Error('El insumo relacionado ya no existe en el inventario.');
      }

      const requested = await getRequestedQuantity(database, input.insumoId);
      const difference = item.stockActual - requested;
      if (input.tipo === 'NUEVO_PROYECTO_DONACION') {
        if (difference <= item.stockMinimo * 1.5) {
          throw new Error('El insumo ya no tiene un excedente significativo disponible.');
        }
        const donation = await database.getFirstAsync<{
          donated: number;
          dispatched: number;
        }>(
          `SELECT
            SUM(CASE WHEN tipo = 'ENTRADA' AND origen = 'DONACION' THEN cantidad ELSE 0 END)
              AS donated,
            SUM(CASE WHEN tipo = 'SALIDA' THEN cantidad ELSE 0 END)
              AS dispatched
           FROM movimientos_almacen WHERE insumo_id = ?`,
          input.insumoId,
        );
        const donorBalance = Math.max(
          0,
          (donation?.donated ?? 0) - (donation?.dispatched ?? 0),
        );
        if (input.cantidadInvolucrada > Math.min(difference, donorBalance)) {
          throw new Error('La cantidad supera el excedente donado que permanece disponible.');
        }

        const project = input.nuevoProyecto;
        if (!project) {
          throw new Error('No se recibieron los datos del nuevo proyecto.');
        }
        const year = new Date(fechaHora).getUTCFullYear();
        const prefix = `GER-${year}-`;
        const lastCode = await database.getFirstAsync<{ sequence: number }>(
          `SELECT COALESCE(MAX(CAST(substr(codigo, ?) AS INTEGER)), 0) AS sequence
           FROM proyectos WHERE codigo LIKE ?`,
          prefix.length + 1,
          `${prefix}%`,
        );
        const projectId = Crypto.randomUUID();
        await database.runAsync(
          `INSERT INTO proyectos (id, codigo, nombre, eje, caserio)
           VALUES (?, ?, ?, ?, ?)`,
          projectId,
          `${prefix}${String((lastCode?.sequence ?? 0) + 1).padStart(3, '0')}`,
          project.nombre.trim(),
          project.eje,
          project.caserio.trim(),
        );
      } else if (difference >= 0 || input.cantidadInvolucrada > Math.abs(difference)) {
        throw new Error('El déficit cambió; actualiza el indicador antes de aprobar la compra.');
      }
    }

    await database.runAsync(
      `INSERT INTO decisiones_gerenciales
        (id, tipo, titulo, detalle, insumo_relacionado, cantidad_involucrada,
         caserio_o_proyecto_destino, decidido_por_nombre, fecha_hora, estado)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'APROBADA')`,
      id,
      input.tipo,
      titulo,
      detalle,
      input.insumoRelacionado,
      input.cantidadInvolucrada,
      destino,
      actor.nombreCompleto,
      fechaHora,
    );
  });

  return decision;
}

export async function insertFichaCampo(
  input: NuevaFichaCampo,
  actor: { nombreCompleto: string; roleKey: RoleKey },
): Promise<void> {
  if (actor.roleKey !== 'OPERARIO') {
    throw new Error('Solo el Operario de Campo puede registrar fichas de avance.');
  }
  const dni = input.beneficiarioDni.trim();
  const nombre = input.beneficiarioNombre.trim();
  const actividad = input.actividadRealizada.trim();

  if (!/^\d{8}$/.test(dni)) {
    throw new Error('El DNI debe contener exactamente 8 dígitos.');
  }
  if (nombre.length < 3) {
    throw new Error('Ingresa el nombre completo del beneficiario.');
  }
  if (!actividad) {
    throw new Error('Selecciona la actividad o asistencia realizada.');
  }
  if (
    !Number.isFinite(input.avanceFisico)
    || input.avanceFisico < 0
    || input.avanceFisico > 100
  ) {
    throw new Error('El avance físico debe estar entre 0 y 100 %.');
  }
  if (!Number.isFinite(input.beneficiariosAtendidos) || input.beneficiariosAtendidos < 0) {
    throw new Error('El número de beneficiarios no puede ser negativo.');
  }
  if (!Number.isFinite(input.gastoValorizado) || input.gastoValorizado < 0) {
    throw new Error('El gasto valorizado no puede ser negativo.');
  }
  if (input.incidencia && input.incidencia.trim().length > 500) {
    throw new Error('La incidencia no puede superar los 500 caracteres.');
  }
  const hasLatitude = input.latitud !== null;
  const hasLongitude = input.longitud !== null;
  if (hasLatitude !== hasLongitude) {
    throw new Error('Las coordenadas deben incluir latitud y longitud.');
  }
  if (
    (input.latitud !== null &&
      (!Number.isFinite(input.latitud) || input.latitud < -90 || input.latitud > 90)) ||
    (input.longitud !== null &&
      (!Number.isFinite(input.longitud) || input.longitud < -180 || input.longitud > 180))
  ) {
    throw new Error('Las coordenadas GPS están fuera de rango.');
  }

  const database = await getDatabase();
  const projectExists = await database.getFirstAsync<{ id: string }>(
    'SELECT id FROM proyectos WHERE id = ?',
    input.proyectoId,
  );
  if (!projectExists) {
    throw new Error('El proyecto seleccionado no existe en la base local.');
  }

  await database.runAsync(
    `INSERT INTO fichas_campo
      (id, proyecto_id, beneficiario_dni, beneficiario_nombre, actividad_realizada,
       observaciones, avance_fisico, beneficiarios_atendidos, gasto_valorizado,
       incidencia, foto_evidencia_uri, latitud, longitud, timestamp, sync_status)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'PENDING')`,
    Crypto.randomUUID(),
    input.proyectoId,
    dni,
    nombre,
    actividad,
    input.observaciones.trim(),
    input.avanceFisico,
    input.beneficiariosAtendidos,
    input.gastoValorizado,
    input.incidencia?.trim() || null,
    input.fotoEvidenciaUri,
    input.latitud,
    input.longitud,
    new Date().toISOString(),
  );
}

export async function getWarehouses(): Promise<Almacen[]> {
  const database = await getDatabase();
  return database.getAllAsync<Almacen>(
    'SELECT id, nombre, ubicacion FROM almacenes ORDER BY nombre ASC',
  );
}

export async function getWarehouseStatusSummaries(): Promise<WarehouseStatusSummary[]> {
  const database = await getDatabase();
  return database.getAllAsync<WarehouseStatusSummary>(
    `SELECT
      a.id,
      a.nombre,
      a.ubicacion,
      COUNT(i.id) AS itemCount,
      SUM(CASE
        WHEN i.id IS NOT NULL AND i.stock_actual <= i.stock_minimo THEN 1
        ELSE 0
      END) AS lowStockCount
    FROM almacenes a
    LEFT JOIN insumos i ON i.almacen_id = a.id
    GROUP BY a.id, a.nombre, a.ubicacion
    ORDER BY a.nombre COLLATE NOCASE ASC`,
  );
}

export async function getRecentActivities(limit = 6): Promise<RecentActivity[]> {
  const database = await getDatabase();
  return database.getAllAsync<RecentActivity>(
    `SELECT *
     FROM (
       SELECT
         m.id,
         'MOVIMIENTO_ALMACEN' AS entityType,
         CASE
           WHEN m.tipo = 'ENTRADA' THEN 'Entrada registrada'
           ELSE 'Salida registrada'
         END AS title,
         i.nombre || ' · ' || a.nombre AS detail,
         m.timestamp,
         m.sync_status AS syncStatus,
         CASE WHEN m.hash_sha256 IS NOT NULL THEN 1 ELSE 0 END AS hasActa,
         m.codigo_envio AS codigoEnvio,
         m.estado_envio AS estadoEnvio,
         m.estado_conformidad_entrega AS estadoConformidadEntrega,
         m.diferencia_entrega AS diferenciaEntrega
       FROM movimientos_almacen m
       INNER JOIN insumos i ON i.id = m.insumo_id
       INNER JOIN almacenes a ON a.id = i.almacen_id
       UNION ALL
       SELECT
         f.id,
         'FICHA_CAMPO' AS entityType,
         'Ficha de campo registrada' AS title,
         f.beneficiario_nombre || ' · ' || p.nombre AS detail,
         f.timestamp,
         f.sync_status AS syncStatus,
         0 AS hasActa,
         NULL AS codigoEnvio,
         NULL AS estadoEnvio,
         NULL AS estadoConformidadEntrega,
         NULL AS diferenciaEntrega
       FROM fichas_campo f
       INNER JOIN proyectos p ON p.id = f.proyecto_id
     )
     ORDER BY timestamp DESC
     LIMIT ?`,
    limit,
  );
}

export async function getShipmentStatusCounts(): Promise<ShipmentStatusCounts> {
  const database = await getDatabase();
  const counts = await database.getFirstAsync<ShipmentStatusCounts>(
    `SELECT
      COUNT(CASE WHEN estado_envio = 'EN_TRANSITO' THEN 1 END) AS inTransit,
      COUNT(CASE WHEN estado_envio = 'ENTREGADO' THEN 1 END) AS delivered
     FROM movimientos_almacen`,
  );
  return counts ?? { inTransit: 0, delivered: 0 };
}

export async function getInTransitShipments(limit = 5): Promise<WarehouseMovementRecord[]> {
  const database = await getDatabase();
  return database.getAllAsync<WarehouseMovementRecord>(
    `SELECT
      m.id,
      m.tipo,
      m.origen,
      m.insumo_id AS insumoId,
      m.cantidad,
      m.responsable,
      m.destino_caserio AS destinoCaserio,
      m.timestamp,
      m.sync_status AS syncStatus,
      m.receptor_nombre AS receptorNombre,
      m.receptor_dni AS receptorDni,
      m.receptor_cargo AS receptorCargo,
      m.latitud,
      m.longitud,
      m.foto_uri AS fotoUri,
      m.firma_svg_paths AS firmaSvgPaths,
      m.hash_sha256 AS hashSha256,
      m.codigo_envio AS codigoEnvio,
      m.estado_envio AS estadoEnvio,
      m.historial_tracking_json AS historialTrackingJson,
      m.cantidad_entregada AS cantidadEntregada,
      m.diferencia_entrega AS diferenciaEntrega,
      m.estado_conformidad_entrega AS estadoConformidadEntrega,
      m.motivo_diferencia AS motivoDiferencia,
      m.observacion_entrega AS observacionEntrega,
      i.codigo AS insumoCodigo,
      i.nombre AS insumoNombre,
      i.unidad AS insumoUnidad,
      a.id AS almacenId,
      a.nombre AS almacenNombre
    FROM movimientos_almacen m
    INNER JOIN insumos i ON i.id = m.insumo_id
    INNER JOIN almacenes a ON a.id = i.almacen_id
    WHERE m.tipo = 'SALIDA' AND m.estado_envio = 'EN_TRANSITO'
    ORDER BY m.timestamp DESC
    LIMIT ?`,
    limit,
  );
}

export async function getIncompleteDeliveryShipments(
  limit = 5,
): Promise<WarehouseMovementRecord[]> {
  const database = await getDatabase();
  return database.getAllAsync<WarehouseMovementRecord>(
    `SELECT
      m.id,
      m.tipo,
      m.origen,
      m.insumo_id AS insumoId,
      m.cantidad,
      m.responsable,
      m.destino_caserio AS destinoCaserio,
      m.timestamp,
      m.sync_status AS syncStatus,
      m.receptor_nombre AS receptorNombre,
      m.receptor_dni AS receptorDni,
      m.receptor_cargo AS receptorCargo,
      m.latitud,
      m.longitud,
      m.foto_uri AS fotoUri,
      m.firma_svg_paths AS firmaSvgPaths,
      m.hash_sha256 AS hashSha256,
      m.codigo_envio AS codigoEnvio,
      m.estado_envio AS estadoEnvio,
      m.historial_tracking_json AS historialTrackingJson,
      m.cantidad_entregada AS cantidadEntregada,
      m.diferencia_entrega AS diferenciaEntrega,
      m.estado_conformidad_entrega AS estadoConformidadEntrega,
      m.motivo_diferencia AS motivoDiferencia,
      m.observacion_entrega AS observacionEntrega,
      i.codigo AS insumoCodigo,
      i.nombre AS insumoNombre,
      i.unidad AS insumoUnidad,
      a.id AS almacenId,
      a.nombre AS almacenNombre
    FROM movimientos_almacen m
    INNER JOIN insumos i ON i.id = m.insumo_id
    INNER JOIN almacenes a ON a.id = i.almacen_id
    WHERE m.tipo = 'SALIDA'
      AND m.estado_conformidad_entrega = 'PARCIAL_CON_OBSERVACION'
    ORDER BY m.timestamp DESC
    LIMIT ?`,
    limit,
  );
}

export async function getDonationMovementSummaries(): Promise<DonationMovementSummary[]> {
  const database = await getDatabase();
  return database.getAllAsync<DonationMovementSummary>(
    `SELECT
      insumo_id AS insumoId,
      SUM(CASE WHEN tipo = 'ENTRADA' AND origen = 'DONACION' THEN cantidad ELSE 0 END)
        AS quantityDonated,
      SUM(CASE WHEN tipo = 'SALIDA' THEN cantidad ELSE 0 END)
        AS quantityDispatched
     FROM movimientos_almacen
     GROUP BY insumo_id
     HAVING SUM(CASE WHEN tipo = 'ENTRADA' AND origen = 'DONACION' THEN cantidad ELSE 0 END) > 0`,
  );
}

export async function getRecentManagerialDecisions(limit = 5): Promise<DecisionGerencial[]> {
  const database = await getDatabase();
  return database.getAllAsync<DecisionGerencial>(
    `SELECT
      id,
      tipo,
      titulo,
      detalle,
      insumo_relacionado AS insumoRelacionado,
      cantidad_involucrada AS cantidadInvolucrada,
      caserio_o_proyecto_destino AS caserioOProyectoDestino,
      decidido_por_nombre AS decididoPorNombre,
      fecha_hora AS fechaHora,
      estado
     FROM decisiones_gerenciales
     ORDER BY fecha_hora DESC
     LIMIT ?`,
    limit,
  );
}

export async function getRecentSyncLogs(limit = 8): Promise<SyncLog[]> {
  const database = await getDatabase();
  return database.getAllAsync<SyncLog>(
    `SELECT
      id,
      entity_type AS entityType,
      entity_id AS entityId,
      sync_status AS syncStatus,
      message,
      timestamp,
      endpoint
    FROM sync_logs
    ORDER BY timestamp DESC
    LIMIT ?`,
    limit,
  );
}

async function getInventoryItems(warehouseId?: string): Promise<InventoryItem[]> {
  const database = await getDatabase();
  const query = `SELECT
      i.id,
      i.codigo,
      i.nombre,
      i.categoria,
      i.unidad,
      i.stock_actual AS stockActual,
      i.stock_minimo AS stockMinimo,
      i.almacen_id AS almacenId,
      a.nombre AS almacenNombre
    FROM insumos i
    INNER JOIN almacenes a ON a.id = i.almacen_id
    ${warehouseId ? 'WHERE i.almacen_id = ?' : ''}
    ORDER BY i.nombre COLLATE NOCASE ASC`;

  return warehouseId
    ? database.getAllAsync<InventoryItem>(query, warehouseId)
    : database.getAllAsync<InventoryItem>(query);
}

export async function getInventoryByWarehouse(
  warehouseId: string,
): Promise<InventoryItem[]> {
  return getInventoryItems(warehouseId);
}

export async function getRecentWarehouseMovements(
  warehouseId: string,
  limit = 8,
): Promise<WarehouseMovementRecord[]> {
  const database = await getDatabase();
  return database.getAllAsync<WarehouseMovementRecord>(
    `SELECT
      m.id,
      m.tipo,
      m.origen,
      m.insumo_id AS insumoId,
      m.cantidad,
      m.responsable,
      m.destino_caserio AS destinoCaserio,
      m.timestamp,
      m.sync_status AS syncStatus,
      m.receptor_nombre AS receptorNombre,
      m.receptor_dni AS receptorDni,
      m.receptor_cargo AS receptorCargo,
      m.latitud,
      m.longitud,
      m.foto_uri AS fotoUri,
      m.firma_svg_paths AS firmaSvgPaths,
      m.hash_sha256 AS hashSha256,
      m.codigo_envio AS codigoEnvio,
      m.estado_envio AS estadoEnvio,
      m.historial_tracking_json AS historialTrackingJson,
      m.cantidad_entregada AS cantidadEntregada,
      m.diferencia_entrega AS diferenciaEntrega,
      m.estado_conformidad_entrega AS estadoConformidadEntrega,
      m.motivo_diferencia AS motivoDiferencia,
      m.observacion_entrega AS observacionEntrega,
      i.codigo AS insumoCodigo,
      i.nombre AS insumoNombre,
      i.unidad AS insumoUnidad,
      a.id AS almacenId,
      a.nombre AS almacenNombre
    FROM movimientos_almacen m
    INNER JOIN insumos i ON i.id = m.insumo_id
    INNER JOIN almacenes a ON a.id = i.almacen_id
    WHERE i.almacen_id = ?
    ORDER BY m.timestamp DESC
    LIMIT ?`,
    warehouseId,
    limit,
  );
}

export async function getAllInventoryItems(): Promise<InventoryItem[]> {
  return getInventoryItems();
}

export async function findInventoryItemByCode(code: string): Promise<InventoryItem | null> {
  const database = await getDatabase();
  return database.getFirstAsync<InventoryItem>(
    `SELECT
      i.id,
      i.codigo,
      i.nombre,
      i.categoria,
      i.unidad,
      i.stock_actual AS stockActual,
      i.stock_minimo AS stockMinimo,
      i.almacen_id AS almacenId,
      a.nombre AS almacenNombre
    FROM insumos i
    INNER JOIN almacenes a ON a.id = i.almacen_id
    WHERE i.codigo = ? OR i.id = ?
    LIMIT 1`,
    code.trim(),
    code.trim(),
  );
}

export async function registerWarehouseMovement(
  input: RegisterWarehouseMovementInput,
  actor: { nombreCompleto: string; roleKey: RoleKey },
): Promise<WarehouseMovementRecord> {
  if (actor.roleKey !== 'OPERARIO') {
    throw new Error(
      'Solo el Operario de Campo puede registrar entradas y salidas de almacén.',
    );
  }
  const responsable = input.responsable.trim();
  const destinoCaserio = input.destinoCaserio.trim();
  const evidence = input.evidencia;
  let passport: ValidatedPassportEvidence | null = null;

  if (!Number.isFinite(input.cantidad) || input.cantidad <= 0) {
    throw new Error('La cantidad debe ser un número mayor que cero.');
  }
  if (!responsable) {
    throw new Error('Ingresa el nombre del responsable.');
  }
  if (input.tipo === 'SALIDA' && !destinoCaserio) {
    throw new Error('Indica el caserío o proyecto de destino para registrar una salida.');
  }
  if (input.tipo === 'ENTRADA' && !input.origen) {
    throw new Error('Selecciona si la entrada corresponde a una compra o donación.');
  }
  if (input.tipo === 'SALIDA') {
    if (!evidence) {
      throw new Error('Completa la evidencia fiduciaria de la salida.');
    }
    const receptorNombre = evidence.receptorNombre.trim();
    const receptorDni = evidence.receptorDni.trim();
    const receptorCargo = evidence.receptorCargo.trim();
    if (!receptorNombre || !receptorCargo) {
      throw new Error('Completa el nombre y el cargo u organización del receptor.');
    }
    if (!/^\d{8}$/.test(receptorDni)) {
      throw new Error('El DNI del receptor debe contener exactamente 8 dígitos.');
    }
    if (!evidence.firmaSvgPaths || !parseSignaturePaths(evidence.firmaSvgPaths)) {
      throw new Error('Registra la firma del representante antes de guardar la salida.');
    }
    if ((evidence.latitud === null) !== (evidence.longitud === null)) {
      throw new Error('Las coordenadas deben incluir latitud y longitud.');
    }
    if (
      (evidence.latitud !== null &&
        (!Number.isFinite(evidence.latitud) || evidence.latitud < -90 || evidence.latitud > 90)) ||
      (evidence.longitud !== null &&
        (!Number.isFinite(evidence.longitud) || evidence.longitud < -180 || evidence.longitud > 180))
    ) {
      throw new Error('Las coordenadas GPS están fuera de rango.');
    }
    passport = {
      receptorNombre,
      receptorDni,
      receptorCargo,
      latitud: evidence.latitud,
      longitud: evidence.longitud,
      fotoUri: evidence.fotoUri,
      firmaSvgPaths: evidence.firmaSvgPaths,
    };
  }

  const database = await getDatabase();
  const item = await database.getFirstAsync<{
    id: string;
    codigo: string;
    nombre: string;
    unidad: string;
    almacenId: string;
    almacenNombre: string;
    costoUnitarioPen: number;
  }>(
    `SELECT i.id, i.codigo, i.nombre, i.unidad, i.almacen_id AS almacenId,
      a.nombre AS almacenNombre, COALESCE(i.costo_unitario_pen, 0) AS costoUnitarioPen
     FROM insumos i
     INNER JOIN almacenes a ON a.id = i.almacen_id
     WHERE i.id = ?`,
    input.insumoId,
  );
  if (!item) {
    throw new Error('El insumo seleccionado ya no existe en el inventario local.');
  }

  const id = Crypto.randomUUID();
  const timestamp = new Date().toISOString();
  const receptorNombre = passport?.receptorNombre ?? null;
  const receptorDni = passport?.receptorDni ?? null;
  const receptorCargo = passport?.receptorCargo ?? null;
  const latitud = passport?.latitud ?? null;
  const longitud = passport?.longitud ?? null;
  const fotoUri = passport?.fotoUri ?? null;
  const firmaSvgPaths = passport?.firmaSvgPaths ?? null;
  const hashSha256 = passport
    ? await createPassportHash({
      id,
      insumoCodigo: item.codigo,
      cantidad: input.cantidad,
      almacenId: item.almacenId,
      receptorDni: passport.receptorDni,
      latitud,
      longitud,
      timestamp,
      firmaSvgPaths: passport.firmaSvgPaths,
    })
    : null;

  let codigoEnvio: string | null = null;
  let estadoEnvio: EstadoEnvio | null = null;
  let historialTrackingJson: string | null = null;
  await database.withTransactionAsync(async () => {
    const stockUpdate = input.tipo === 'ENTRADA'
      ? await database.runAsync(
        'UPDATE insumos SET stock_actual = stock_actual + ? WHERE id = ?',
        input.cantidad,
        input.insumoId,
      )
      : await database.runAsync(
        `UPDATE insumos
         SET stock_actual = stock_actual - ?
         WHERE id = ? AND stock_actual >= ?`,
        input.cantidad,
        input.insumoId,
        input.cantidad,
      );

    if (stockUpdate.changes !== 1) {
      throw new Error(
        input.tipo === 'SALIDA'
          ? 'Stock insuficiente para completar esta salida.'
          : 'No se pudo actualizar el stock del insumo.',
      );
    }

    if (input.tipo === 'SALIDA') {
      codigoEnvio = await generateShipmentCode(database, new Date(timestamp).getUTCFullYear());
      estadoEnvio = 'REGISTRADO_ALMACEN';
      const firstMilestone: HitoTracking = {
        estado: estadoEnvio,
        titulo: 'Registrado en Almacén',
        descripcion: 'Envío registrado y preparado para despacho.',
        fechaHora: timestamp,
        responsable,
      };
      historialTrackingJson = JSON.stringify([firstMilestone]);
    }

    await database.runAsync(
      `INSERT INTO movimientos_almacen
        (id, tipo, origen, insumo_id, cantidad, responsable, destino_caserio, timestamp,
         sync_status, receptor_nombre, receptor_dni, receptor_cargo, latitud, longitud,
         foto_uri, firma_svg_paths, hash_sha256, codigo_envio, estado_envio,
         historial_tracking_json, costo_unitario_aplicado_pen)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'PENDING', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      id,
      input.tipo,
      input.origen,
      input.insumoId,
      input.cantidad,
      responsable,
      destinoCaserio || null,
      timestamp,
      receptorNombre,
      receptorDni,
      receptorCargo,
      latitud,
      longitud,
      fotoUri,
      firmaSvgPaths,
      hashSha256,
      codigoEnvio,
      estadoEnvio,
      historialTrackingJson,
      item.costoUnitarioPen,
    );
  });

  return {
    id,
    tipo: input.tipo,
    origen: input.origen,
    insumoId: input.insumoId,
    cantidad: input.cantidad,
    responsable,
    destinoCaserio: destinoCaserio || null,
    timestamp,
    syncStatus: 'PENDING',
    receptorNombre,
    receptorDni,
    receptorCargo,
    latitud,
    longitud,
    fotoUri,
    firmaSvgPaths,
    hashSha256,
    codigoEnvio,
    estadoEnvio,
    historialTrackingJson,
    cantidadEntregada: null,
    diferenciaEntrega: 0,
    estadoConformidadEntrega: 'PENDIENTE',
    motivoDiferencia: null,
    observacionEntrega: null,
    costoUnitarioAplicadoPen: item.costoUnitarioPen,
    entregaLatitud: null,
    entregaLongitud: null,
    entregaFotoUri: null,
    entregaFirmaSvgPaths: null,
    entregaReceptorNombre: null,
    entregaReceptorDni: null,
    hashActaEntrega: null,
    insumoCodigo: item.codigo,
    insumoNombre: item.nombre,
    insumoUnidad: item.unidad,
    almacenId: item.almacenId,
    almacenNombre: item.almacenNombre,
  };
}

export async function getWarehouseMovementDetails(
  movementId: string,
): Promise<WarehouseMovementRecord | null> {
  const database = await getDatabase();
  return database.getFirstAsync<WarehouseMovementRecord>(
    `SELECT
      m.id,
      m.tipo,
      m.origen,
      m.insumo_id AS insumoId,
      m.cantidad,
      m.responsable,
      m.destino_caserio AS destinoCaserio,
      m.timestamp,
      m.sync_status AS syncStatus,
      m.receptor_nombre AS receptorNombre,
      m.receptor_dni AS receptorDni,
      m.receptor_cargo AS receptorCargo,
      m.latitud,
      m.longitud,
      m.foto_uri AS fotoUri,
      m.firma_svg_paths AS firmaSvgPaths,
      m.hash_sha256 AS hashSha256,
      m.codigo_envio AS codigoEnvio,
      m.estado_envio AS estadoEnvio,
      m.historial_tracking_json AS historialTrackingJson,
      m.cantidad_entregada AS cantidadEntregada,
      m.diferencia_entrega AS diferenciaEntrega,
      m.estado_conformidad_entrega AS estadoConformidadEntrega,
      m.motivo_diferencia AS motivoDiferencia,
      m.observacion_entrega AS observacionEntrega,
      i.codigo AS insumoCodigo,
      i.nombre AS insumoNombre,
      i.unidad AS insumoUnidad,
      a.id AS almacenId,
      a.nombre AS almacenNombre
    FROM movimientos_almacen m
    INNER JOIN insumos i ON i.id = m.insumo_id
    INNER JOIN almacenes a ON a.id = i.almacen_id
    WHERE m.id = ?
    LIMIT 1`,
    movementId,
  );
}

const SHIPMENT_STATES: EstadoEnvio[] = [
  'REGISTRADO_ALMACEN',
  'EN_TRANSITO',
  'EN_PUNTO_ENTREGA',
  'ENTREGADO',
];

function parseTrackingHistory(json: string | null): HitoTracking[] {
  if (!json) {
    return [];
  }
  let value: unknown;
  try {
    value = JSON.parse(json);
  } catch {
    throw new Error('El historial de seguimiento guardado no es válido.');
  }
  if (!Array.isArray(value)) {
    throw new Error('El historial de seguimiento guardado no es válido.');
  }
  return value.map((entry: unknown) => {
    if (typeof entry !== 'object' || entry === null) {
      throw new Error('El historial de seguimiento contiene un hito inválido.');
    }
    const milestone = entry as Record<string, unknown>;
    if (
      typeof milestone.estado !== 'string' ||
      !SHIPMENT_STATES.includes(milestone.estado as EstadoEnvio) ||
      typeof milestone.titulo !== 'string' ||
      typeof milestone.descripcion !== 'string' ||
      typeof milestone.fechaHora !== 'string' ||
      typeof milestone.responsable !== 'string'
    ) {
      throw new Error('El historial de seguimiento contiene un hito inválido.');
    }
    return {
      estado: milestone.estado as EstadoEnvio,
      titulo: milestone.titulo,
      descripcion: milestone.descripcion,
      fechaHora: milestone.fechaHora,
      responsable: milestone.responsable,
    };
  });
}

export async function advanceShipmentTracking(
  movementId: string,
  note: string,
  actor: TrackingActor,
  delivery?: DeliveryVerificationInput,
): Promise<WarehouseMovementRecord> {
  if (actor.roleKey !== 'OPERARIO') {
    throw new Error('Solo el Operario de Campo puede actualizar el seguimiento de envíos.');
  }
  const database = await getDatabase();
  await database.withTransactionAsync(async () => {
    const movement = await database.getFirstAsync<{
      tipo: TipoMovimiento;
      cantidad: number;
      estadoEnvio: EstadoEnvio | null;
      historialTrackingJson: string | null;
    }>(
      `SELECT tipo, cantidad, estado_envio AS estadoEnvio,
        historial_tracking_json AS historialTrackingJson
       FROM movimientos_almacen WHERE id = ?`,
      movementId,
    );
    if (!movement || movement.tipo !== 'SALIDA' || !movement.estadoEnvio) {
      throw new Error('El movimiento no tiene un envío disponible para seguimiento.');
    }
    const currentIndex = SHIPMENT_STATES.indexOf(movement.estadoEnvio);
    const nextState = SHIPMENT_STATES[currentIndex + 1];
    if (!nextState) {
      throw new Error('El envío ya figura como entregado.');
    }
    const isFinalDelivery = nextState === 'ENTREGADO';
    const normalizedNote = note.trim();
    if (!isFinalDelivery && !normalizedNote) {
      throw new Error('Agrega una nota de control antes de avanzar el envío.');
    }
    if (normalizedNote.length > 500) {
      throw new Error('La nota de control no puede superar los 500 caracteres.');
    }
    if (isFinalDelivery && !delivery) {
      throw new Error('Verifica la cantidad recibida antes de confirmar la entrega.');
    }
    if (isFinalDelivery && delivery) {
      if (!delivery.entregaReceptorNombre.trim() || !/^\d{8}$/.test(delivery.entregaReceptorDni.trim())) {
        throw new Error('Registra el nombre y DNI (8 dígitos) del responsable del proyecto que recibe.');
      }
      if (!delivery.entregaFirmaSvgPaths || !parseSignaturePaths(delivery.entregaFirmaSvgPaths)) {
        throw new Error('Registra la firma del responsable del proyecto antes de confirmar la entrega.');
      }
      if ((delivery.entregaLatitud === null) !== (delivery.entregaLongitud === null)) {
        throw new Error('Las coordenadas de entrega deben incluir latitud y longitud.');
      }
    }
    if (!isFinalDelivery && delivery) {
      throw new Error('La verificación de recepción solo corresponde a la etapa de entrega final.');
    }

    let deliveryDescription = normalizedNote;
    let deliveredAmount: number | null = null;
    let deliveryDifference = 0;
    let deliveryStatus: EstadoConformidadEntrega | null = null;
    let differenceReason: MotivoDiferenciaEntrega | null = null;
    let deliveryObservation: string | null = null;
    if (isFinalDelivery && delivery) {
      deliveredAmount = delivery.cantidadEntregada;
      if (
        !Number.isFinite(deliveredAmount)
        || deliveredAmount < 0
        || deliveredAmount > movement.cantidad
      ) {
        throw new Error('La cantidad recibida debe estar entre cero y la cantidad despachada.');
      }
      deliveryDifference = deliveredAmount - movement.cantidad;
      if (deliveryDifference === 0) {
        deliveryStatus = 'COMPLETA';
        deliveryDescription =
          `Entrega completa verificada: ${deliveredAmount}/${movement.cantidad} unidades recibidas conformes`;
      } else {
        const validReasons: MotivoDiferenciaEntrega[] = [
          'Daño en ruta / clima',
          'Entrega parcial / fraccionada',
          'Merma operativa',
          'Extravío en tránsito',
          'Otro',
        ];
        differenceReason = delivery.motivoDiferencia;
        deliveryObservation = delivery.observacionEntrega?.trim() ?? '';
        if (!differenceReason || !validReasons.includes(differenceReason)) {
          throw new Error('Selecciona el motivo de la diferencia de entrega.');
        }
        if (!deliveryObservation) {
          throw new Error('Agrega una observación para documentar la entrega incompleta.');
        }
        if (deliveryObservation.length > 1000) {
          throw new Error('La observación de entrega no puede superar los 1000 caracteres.');
        }
        deliveryStatus = 'PARCIAL_CON_OBSERVACION';
        deliveryDescription =
          `Entrega parcial verificada: ${deliveredAmount}/${movement.cantidad} unidades recibidas (Faltante: ${deliveryDifference} und. · Motivo: ${differenceReason}) · Observación: ${deliveryObservation}`;
      }
    }

    const titles: Record<EstadoEnvio, string> = {
      REGISTRADO_ALMACEN: 'Registrado en Almacén',
      EN_TRANSITO: 'En Tránsito',
      EN_PUNTO_ENTREGA: 'En Punto de Entrega',
      ENTREGADO: 'Entregado',
    };
    const history = parseTrackingHistory(movement.historialTrackingJson);
    const updatedAt = new Date().toISOString();
    const milestone: HitoTracking = {
      estado: nextState,
      titulo: titles[nextState],
      descripcion: deliveryDescription,
      fechaHora: updatedAt,
      responsable: actor.nombreCompleto,
    };

    // Generate the Acta de Entrega hash (PDF 2) with delivery evidence
    let hashActaEntrega: string | null = null;
    if (isFinalDelivery && delivery) {
      const movimientoCompleto = await database.getFirstAsync<{
        id: string;
        insumoCodigo: string;
        cantidad: number;
        almacenId: string;
        receptorDni: string | null;
      }>(
        `SELECT m.id, i.codigo AS insumoCodigo, m.cantidad,
          i.almacen_id AS almacenId, m.receptor_dni AS receptorDni
         FROM movimientos_almacen m
         INNER JOIN insumos i ON i.id = m.insumo_id
         WHERE m.id = ?`,
        movementId,
      );
      if (movimientoCompleto) {
        hashActaEntrega = await createPassportHash({
          id: `${movementId}-entrega`,
          insumoCodigo: movimientoCompleto.insumoCodigo,
          cantidad: deliveredAmount ?? 0,
          almacenId: movimientoCompleto.almacenId,
          receptorDni: delivery.entregaReceptorDni.trim(),
          latitud: delivery.entregaLatitud,
          longitud: delivery.entregaLongitud,
          timestamp: updatedAt,
          firmaSvgPaths: delivery.entregaFirmaSvgPaths ?? '',
        });
      }
    }

    const result = isFinalDelivery
      ? await database.runAsync(
        `UPDATE movimientos_almacen
         SET estado_envio = ?, historial_tracking_json = ?, sync_status = 'PENDING',
             cantidad_entregada = ?, diferencia_entrega = ?,
             estado_conformidad_entrega = ?, motivo_diferencia = ?, observacion_entrega = ?,
             entrega_latitud = ?, entrega_longitud = ?, entrega_foto_uri = ?,
             entrega_firma_svg_paths = ?, entrega_receptor_nombre = ?,
             entrega_receptor_dni = ?, hash_acta_entrega = ?
         WHERE id = ? AND estado_envio = ?`,
        nextState,
        JSON.stringify([...history, milestone]),
        deliveredAmount,
        deliveryDifference,
        deliveryStatus,
        differenceReason,
        deliveryObservation,
        delivery?.entregaLatitud ?? null,
        delivery?.entregaLongitud ?? null,
        delivery?.entregaFotoUri ?? null,
        delivery?.entregaFirmaSvgPaths ?? null,
        delivery?.entregaReceptorNombre.trim() ?? null,
        delivery?.entregaReceptorDni.trim() ?? null,
        hashActaEntrega,
        movementId,
        movement.estadoEnvio,
      )
      : await database.runAsync(
        `UPDATE movimientos_almacen
         SET estado_envio = ?, historial_tracking_json = ?, sync_status = 'PENDING'
         WHERE id = ? AND estado_envio = ?`,
        nextState,
        JSON.stringify([...history, milestone]),
        movementId,
        movement.estadoEnvio,
      );
    if (result.changes !== 1) {
      throw new Error('El seguimiento cambió en otro proceso. Vuelve a cargar el envío.');
    }
  });
  const updatedMovement = await getWarehouseMovementDetails(movementId);
  if (!updatedMovement) {
    throw new Error('No se pudo volver a cargar el envío actualizado.');
  }
  return updatedMovement;
}

export interface AporteActor {
  nombreCompleto: string;
  roleKey: RoleKey;
}

const APORTE_SELECT = `SELECT
  ap.id,
  ap.inversor_nombre AS inversorNombre,
  ap.insumo_id AS insumoId,
  i.nombre AS insumoNombre,
  i.unidad AS insumoUnidad,
  i.almacen_id AS almacenId,
  a_insumo.nombre AS almacenNombre,
  ap.almacen_destino_id AS almacenDestinoId,
  a_dest.nombre AS almacenDestinoNombre,
  ap.cantidad,
  ap.cantidad_recibida AS cantidadRecibida,
  ap.fecha_estimada AS fechaEstimada,
  ap.estado,
  ap.registrado_por_nombre AS registradoPorNombre,
  ap.fecha_registro AS fechaRegistro,
  ap.confirmado_por_nombre AS confirmadoPorNombre,
  ap.nombre_transportista AS nombreTransportista,
  ap.fecha_confirmacion AS fechaConfirmacion,
  ap.evidencia_foto_uri AS evidenciaFotoUri,
  ap.firma_transportista_svg AS firmaTransportistaSvg,
  ap.observaciones,
  ap.movimiento_entrada_id AS movimientoEntradaId,
  ap.sync_status AS syncStatus
 FROM aportes_externos ap
 INNER JOIN insumos i ON i.id = ap.insumo_id
 INNER JOIN almacenes a_insumo ON a_insumo.id = i.almacen_id
 INNER JOIN almacenes a_dest ON a_dest.id = ap.almacen_destino_id`;

export async function getExternalContributions(): Promise<AporteExterno[]> {
  const database = await getDatabase();
  return database.getAllAsync<AporteExterno>(
    `${APORTE_SELECT}
     ORDER BY CASE ap.estado WHEN 'EN_CAMINO' THEN 0 ELSE 1 END, ap.fecha_registro DESC`,
  );
}

export async function registerExternalContribution(
  input: NuevaAporteExternoInput,
  actor: AporteActor,
): Promise<AporteExterno> {
  if (actor.roleKey !== 'ADMIN') {
    throw new Error('Solo el Administrador puede registrar aportes de inversores externos.');
  }
  const inversorNombre = input.inversorNombre.trim();
  if (inversorNombre.length < 3) {
    throw new Error('Ingresa el nombre del inversor o entidad externa.');
  }
  if (!Number.isFinite(input.cantidad) || input.cantidad <= 0) {
    throw new Error('La cantidad del aporte debe ser mayor que cero.');
  }
  if (Number.isNaN(new Date(input.fechaEstimada).getTime())) {
    throw new Error('Selecciona una fecha estimada de llegada válida.');
  }

  const database = await getDatabase();

  // Validate insumo
  const item = await database.getFirstAsync<{
    id: string;
    nombre: string;
    unidad: string;
    almacenId: string;
    almacenNombre: string;
  }>(
    `SELECT i.id, i.nombre, i.unidad, i.almacen_id AS almacenId, a.nombre AS almacenNombre
     FROM insumos i INNER JOIN almacenes a ON a.id = i.almacen_id
     WHERE i.id = ?`,
    input.insumoId,
  );
  if (!item) {
    throw new Error('El insumo del aporte no existe en el catálogo local.');
  }

  // Validate destination warehouse
  const destWarehouse = await database.getFirstAsync<{ id: string; nombre: string }>(
    'SELECT id, nombre FROM almacenes WHERE id = ?',
    input.almacenDestinoId,
  );
  if (!destWarehouse) {
    throw new Error('El almacén de destino no existe. Selecciona una sede válida.');
  }

  const id = Crypto.randomUUID();
  const timestamp = new Date().toISOString();
  await database.runAsync(
    `INSERT INTO aportes_externos
      (id, inversor_nombre, insumo_id, almacen_destino_id, cantidad,
       fecha_estimada, estado, registrado_por_nombre, fecha_registro,
       observaciones, sync_status)
     VALUES (?, ?, ?, ?, ?, ?, 'EN_CAMINO', ?, ?, ?, 'PENDING')`,
    id,
    inversorNombre,
    input.insumoId,
    input.almacenDestinoId,
    input.cantidad,
    input.fechaEstimada,
    actor.nombreCompleto,
    timestamp,
    input.observaciones?.trim() || null,
  );

  return {
    id,
    inversorNombre,
    insumoId: item.id,
    insumoNombre: item.nombre,
    insumoUnidad: item.unidad,
    almacenId: item.almacenId,
    almacenNombre: item.almacenNombre,
    almacenDestinoId: destWarehouse.id,
    almacenDestinoNombre: destWarehouse.nombre,
    cantidad: input.cantidad,
    cantidadRecibida: null,
    fechaEstimada: input.fechaEstimada,
    estado: 'EN_CAMINO',
    registradoPorNombre: actor.nombreCompleto,
    fechaRegistro: timestamp,
    confirmadoPorNombre: null,
    nombreTransportista: null,
    fechaConfirmacion: null,
    evidenciaFotoUri: null,
    firmaTransportistaSvg: null,
    observaciones: input.observaciones?.trim() || null,
    movimientoEntradaId: null,
    syncStatus: 'PENDING',
  };
}

export async function confirmExternalContribution(
  aporteId: string,
  confirmation: ConfirmacionAporteInput,
  actor: AporteActor,
): Promise<AporteExterno> {
  if (actor.roleKey !== 'OPERARIO') {
    throw new Error('Solo el Operario de Campo puede confirmar la recepción de aportes.');
  }
  if (!confirmation.nombreTransportista.trim()) {
    throw new Error('Registra el nombre del transportista o representante que entregó el lote.');
  }
  const database = await getDatabase();
  const aporte = await database.getFirstAsync<{
    id: string;
    inversorNombre: string;
    insumoId: string;
    insumoNombre: string;
    insumoUnidad: string;
    almacenDestinoId: string;
    almacenId: string;
    cantidad: number;
    fechaEstimada: string;
    registradoPorNombre: string;
    fechaRegistro: string;
    estado: string;
    observaciones: string | null;
  }>(
    `SELECT ap.id, ap.inversor_nombre AS inversorNombre, ap.insumo_id AS insumoId,
      i.nombre AS insumoNombre, i.unidad AS insumoUnidad,
      ap.almacen_destino_id AS almacenDestinoId, i.almacen_id AS almacenId,
      ap.cantidad, ap.fecha_estimada AS fechaEstimada,
      ap.registrado_por_nombre AS registradoPorNombre,
      ap.fecha_registro AS fechaRegistro,
      ap.estado, ap.observaciones
     FROM aportes_externos ap
     INNER JOIN insumos i ON i.id = ap.insumo_id
     WHERE ap.id = ?`,
    aporteId,
  );
  if (!aporte) {
    throw new Error('El aporte seleccionado no existe en la base local.');
  }
  if (aporte.estado !== 'EN_CAMINO') {
    throw new Error('El aporte ya fue confirmado o cancelado.');
  }
  if (
    !Number.isFinite(confirmation.cantidadRecibida)
    || confirmation.cantidadRecibida <= 0
    || confirmation.cantidadRecibida > aporte.cantidad
  ) {
    throw new Error(
      `La cantidad recibida debe estar entre 1 y ${aporte.cantidad} ${aporte.insumoUnidad}.`,
    );
  }

  const isPartial = confirmation.cantidadRecibida < aporte.cantidad;
  if (isPartial && !confirmation.observaciones?.trim()) {
    throw new Error('Describe el motivo o la condición de la entrega parcial (observaciones obligatorias).');
  }

  // Register stock entry in the destination warehouse
  const entrada = await registerWarehouseMovement(
    {
      tipo: 'ENTRADA',
      origen: 'DONACION',
      insumoId: aporte.insumoId,
      cantidad: confirmation.cantidadRecibida,
      responsable: actor.nombreCompleto,
      destinoCaserio: '',
    },
    actor,
  );

  const nuevoEstado: 'ALMACENADO' | 'ALMACENADO_PARCIAL' = isPartial ? 'ALMACENADO_PARCIAL' : 'ALMACENADO';
  const timestamp = new Date().toISOString();
  await database.runAsync(
    `UPDATE aportes_externos
     SET estado = ?, cantidad_recibida = ?, confirmado_por_nombre = ?,
         nombre_transportista = ?, fecha_confirmacion = ?,
         evidencia_foto_uri = ?, firma_transportista_svg = ?,
         observaciones = COALESCE(?, observaciones),
         movimiento_entrada_id = ?, sync_status = 'PENDING'
     WHERE id = ? AND estado = 'EN_CAMINO'`,
    nuevoEstado,
    confirmation.cantidadRecibida,
    actor.nombreCompleto,
    confirmation.nombreTransportista.trim(),
    timestamp,
    confirmation.evidenciaFotoUri,
    confirmation.firmaSvgPaths,
    confirmation.observaciones?.trim() || null,
    entrada.id,
    aporteId,
  );

  const updated = await database.getFirstAsync<AporteExterno>(
    `${APORTE_SELECT} WHERE ap.id = ?`,
    aporteId,
  );
  if (!updated) {
    throw new Error('No se pudo recargar el aporte confirmado.');
  }
  return updated;
}

export interface StockDisponiblePorSede {
  almacenId: string;
  almacenNombre: string;
  stockFisico: number;
  stockReservado: number;
  stockDisponible: number;
  unidad: string;
}

export interface AportePendientePorInsumo {
  aporteId: string;
  inversorNombre: string;
  cantidadEnCamino: number;
  fechaEstimada: string;
}

export interface DashboardItemRequerimiento {
  insumoId: string | null;
  insumoNombre: string;
  cantidadSolicitada: number;
  unidad: string;
  stockPorSede: StockDisponiblePorSede[];
  aportesEnCamino: AportePendientePorInsumo[];
  stockTotalDisponible: number;
  cobertura: 'CUBIERTO' | 'PARCIAL' | 'SIN_STOCK';
}

/**
 * Para cada ítem del requerimiento, devuelve stock disponible (físico -
 * reservado) por sede y lotes EN CAMINO de inversores externos. Permite
 * al ADMIN tomar una decisión informada antes de aprobar.
 */
export async function getRequirementEvaluationDashboard(
  orderId: string,
): Promise<DashboardItemRequerimiento[]> {
  const database = await getDatabase();
  const order = await getPurchaseOrder(orderId);
  if (!order) {
    throw new Error('El requerimiento no existe en la base local.');
  }
  const warehouses = await database.getAllAsync<{ id: string; nombre: string }>(
    'SELECT id, nombre FROM almacenes ORDER BY nombre ASC',
  );

  const results: DashboardItemRequerimiento[] = [];

  for (const item of order.items) {
    const stockPorSede: StockDisponiblePorSede[] = [];
    let stockTotalDisponible = 0;

    for (const warehouse of warehouses) {
      if (!item.insumoId) {
        stockPorSede.push({
          almacenId: warehouse.id,
          almacenNombre: warehouse.nombre,
          stockFisico: 0,
          stockReservado: 0,
          stockDisponible: 0,
          unidad: item.unidad,
        });
        continue;
      }
      const stock = await database.getFirstAsync<{
        stockFisico: number;
        stockReservado: number;
        unidad: string;
      }>(
        `SELECT i.stock_actual AS stockFisico,
          COALESCE(
            (SELECT SUM(od2.cantidad_reservada)
             FROM ordenes_detalle_reservas od2
             WHERE od2.insumo_id = i.id AND od2.almacen_id = i.almacen_id),
            0
          ) AS stockReservado,
          i.unidad
         FROM insumos i
         WHERE i.id = ? AND i.almacen_id = ?`,
        item.insumoId,
        warehouse.id,
      );
      // Fallback: si la tabla de reservas aún no existe, usa stock_actual
      const fisico = stock?.stockFisico ?? 0;
      const reservado = stock?.stockReservado ?? 0;
      const disponible = Math.max(0, fisico - reservado);
      stockTotalDisponible += disponible;
      stockPorSede.push({
        almacenId: warehouse.id,
        almacenNombre: warehouse.nombre,
        stockFisico: fisico,
        stockReservado: reservado,
        stockDisponible: disponible,
        unidad: stock?.unidad ?? item.unidad,
      });
    }

    // Lotes EN CAMINO para este insumo
    const aportesEnCamino: AportePendientePorInsumo[] = [];
    if (item.insumoId) {
      const lotes = await database.getAllAsync<{
        id: string;
        inversorNombre: string;
        cantidad: number;
        fechaEstimada: string;
      }>(
        `SELECT id, inversor_nombre AS inversorNombre, cantidad, fecha_estimada AS fechaEstimada
         FROM aportes_externos
         WHERE insumo_id = ? AND estado = 'EN_CAMINO'
         ORDER BY fecha_estimada ASC`,
        item.insumoId,
      );
      for (const lote of lotes) {
        aportesEnCamino.push({
          aporteId: lote.id,
          inversorNombre: lote.inversorNombre,
          cantidadEnCamino: lote.cantidad,
          fechaEstimada: lote.fechaEstimada,
        });
      }
    }

    const cobertura: DashboardItemRequerimiento['cobertura'] =
      stockTotalDisponible >= item.cantidad
        ? 'CUBIERTO'
        : stockTotalDisponible > 0
          ? 'PARCIAL'
          : 'SIN_STOCK';

    results.push({
      insumoId: item.insumoId,
      insumoNombre: item.nombre,
      cantidadSolicitada: item.cantidad,
      unidad: item.unidad,
      stockPorSede,
      aportesEnCamino,
      stockTotalDisponible,
      cobertura,
    });
  }
  return results;
}

/**
 * Calcula los KPIs de supervisión del Proceso 4 para todos los proyectos.
 * - Ejecución presupuestal valorizada (monto despachado / presupuesto asignado)
 * - Índice de Eficiencia Físico-Financiera (% avance físico vs % recursos consumidos)
 * - Fill Rate de requerimientos (solicitudes atendidas / total solicitadas)
 */
export async function getProjectKPIs(): Promise<ProyectoKPIs[]> {
  const database = await getDatabase();

  const projects = await database.getAllAsync<{
    id: string;
    nombre: string;
    caserio: string;
    eje: string;
    presupuestoAsignadoPen: number;
  }>(
    `SELECT id, nombre, caserio, eje,
      COALESCE(presupuesto_asignado_pen, 0) AS presupuestoAsignadoPen
     FROM proyectos ORDER BY codigo ASC`,
  );

  const results: ProyectoKPIs[] = [];

  for (const project of projects) {
    // 1. Monto valorizado despachado (solo SALIDAs cuyo destino es este proyecto)
    const despacho = await database.getFirstAsync<{ monto: number }>(
      `SELECT COALESCE(SUM(m.cantidad * m.costo_unitario_aplicado_pen), 0) AS monto
       FROM movimientos_almacen m
       WHERE m.tipo = 'SALIDA'
         AND LOWER(m.destino_caserio) LIKE '%' || LOWER(?) || '%'`,
      project.nombre,
    );

    // 2. Fichas de campo: avance y beneficiarios
    const fichas = await database.getFirstAsync<{
      totalFichas: number;
      avancePromedio: number;
      totalBeneficiarios: number;
    }>(
      `SELECT COUNT(*) AS totalFichas,
        COALESCE(AVG(avance_fisico), 0) AS avancePromedio,
        COALESCE(SUM(beneficiarios_atendidos), 0) AS totalBeneficiarios
       FROM fichas_campo WHERE proyecto_id = ?`,
      project.id,
    );

    // 3. Fill Rate: requerimientos del proyecto aprobados (total + parcial) / total creados
    const ordenes = await database.getFirstAsync<{
      totalSolicitudes: number;
      solicitudesAtendidas: number;
    }>(
      `SELECT COUNT(*) AS totalSolicitudes,
        SUM(CASE WHEN estado IN ('APROBADA', 'APROBADA_PARCIAL', 'DESPACHADA') THEN 1 ELSE 0 END)
          AS solicitudesAtendidas
       FROM ordenes_compra WHERE proyecto_id = ?`,
      project.id,
    );

    const monto = despacho?.monto ?? 0;
    const presupuesto = project.presupuestoAsignadoPen;
    const pctEjecucion = presupuesto > 0 ? Math.min(100, (monto / presupuesto) * 100) : 0;
    const pctAvance = fichas?.avancePromedio ?? 0;
    const brecha = pctEjecucion - pctAvance;

    const totalSolicitudes = ordenes?.totalSolicitudes ?? 0;
    const solicitudesAtendidas = ordenes?.solicitudesAtendidas ?? 0;

    results.push({
      proyectoId: project.id,
      proyectoNombre: project.nombre,
      caserio: project.caserio,
      eje: project.eje as ProyectoKPIs['eje'],
      presupuestoAsignadoPen: presupuesto,
      montoValorizadoDespachadoPen: monto,
      pctEjecucionPresupuestal: pctEjecucion,
      pctAvanceFisico: pctAvance,
      brechaEficiencia: brecha,
      alertaSobreejercicio: brecha > 20,
      totalFichas: fichas?.totalFichas ?? 0,
      totalBeneficiarios: fichas?.totalBeneficiarios ?? 0,
      fillRatePct: totalSolicitudes > 0
        ? Math.min(100, (solicitudesAtendidas / totalSolicitudes) * 100)
        : 0,
      totalSolicitudes,
      solicitudesAtendidas,
    });
  }

  return results;
}

// ════════════════════════════════════════════════════════════════════════════
// PROCESO 5 — GOBIERNO Y TOMA DE DECISIONES GERENCIALES
// ════════════════════════════════════════════════════════════════════════════



export async function getDonorAccountability(): Promise<DonorAccountabilityRow[]> {
  const database = await getDatabase();
  const rows = await database.getAllAsync<DonorAccountabilityRow & { costoUnitarioPen: number }>(
    `SELECT
       ap.inversor_nombre AS inversorNombre,
       i.nombre AS insumoNombre,
       i.unidad AS insumoUnidad,
       a_dest.nombre AS almacenNombre,
       ap.cantidad * COALESCE(i.costo_unitario_pen, 0) AS montoDonadoPen,
       ap.cantidad AS cantidadTotal,
       COALESCE((
         SELECT SUM(m_sal.cantidad)
         FROM movimientos_almacen m_sal
         INNER JOIN insumos i2 ON i2.id = m_sal.insumo_id
         WHERE m_sal.tipo = 'SALIDA'
           AND m_sal.insumo_id = ap.insumo_id
           AND i2.almacen_id = ap.almacen_destino_id
       ), 0) AS cantidadDespachada,
       COALESCE((
         SELECT SUM(m_sal.cantidad * m_sal.costo_unitario_aplicado_pen)
         FROM movimientos_almacen m_sal
         WHERE m_sal.tipo = 'SALIDA'
           AND m_sal.insumo_id = ap.insumo_id
           AND m_sal.hash_sha256 IS NOT NULL
           AND m_sal.estado_envio = 'ENTREGADO'
       ), 0) AS montoEntregadoConActaPen,
       MAX(0, ap.cantidad - COALESCE((
         SELECT SUM(m_sal.cantidad)
         FROM movimientos_almacen m_sal
         INNER JOIN insumos i2 ON i2.id = m_sal.insumo_id
         WHERE m_sal.tipo = 'SALIDA' AND m_sal.insumo_id = ap.insumo_id
           AND i2.almacen_id = ap.almacen_destino_id
       ), 0)) AS cantidadInmovilizada,
       COALESCE(i.costo_unitario_pen, 0) AS costoUnitarioPen,
       CASE
         WHEN ap.estado IN ('ALMACENADO', 'ALMACENADO_PARCIAL')
           AND julianday('now') - julianday(ap.fecha_confirmacion) > 30
         THEN 1 ELSE 0
       END AS alertaInmovilizacion,
       CASE
         WHEN ap.fecha_confirmacion IS NOT NULL
         THEN CAST(julianday('now') - julianday(ap.fecha_confirmacion) AS INTEGER)
         ELSE NULL
       END AS diasDesdeRecepcion,
       COALESCE((
         SELECT GROUP_CONCAT(DISTINCT m_sal.destino_caserio)
         FROM movimientos_almacen m_sal
         WHERE m_sal.tipo = 'SALIDA' AND m_sal.insumo_id = ap.insumo_id
           AND m_sal.destino_caserio IS NOT NULL
       ), '—') AS caseriosImpactados,
       0 AS beneficiariosEstimados
     FROM aportes_externos ap
     INNER JOIN insumos i ON i.id = ap.insumo_id
     INNER JOIN almacenes a_dest ON a_dest.id = ap.almacen_destino_id
     WHERE ap.estado IN ('ALMACENADO', 'ALMACENADO_PARCIAL')
     ORDER BY alertaInmovilizacion DESC, ap.fecha_registro DESC`,
  );
  return rows.map(({ costoUnitarioPen, ...r }) => ({
    ...r,
    montoInmovilizadoPen: r.cantidadInmovilizada * costoUnitarioPen,
  }));
}

export async function getTerritorialDistribution(): Promise<TerritorialDistributionRow[]> {
  const database = await getDatabase();
  const rows = await database.getAllAsync<Omit<TerritorialDistributionRow, 'pctDelTotal'>>(
    `SELECT
       a.nombre AS almacenNombre,
       a.ubicacion AS almacenUbicacion,
       COALESCE(SUM(m.cantidad * m.costo_unitario_aplicado_pen), 0) AS montoEjecutadoPen,
       COUNT(m.id) AS cantidadMovimientos,
       COALESCE((
         SELECT COUNT(DISTINCT o.proyecto_id)
         FROM ordenes_compra o
         WHERE o.almacen_destino_id = a.id
           AND o.estado IN ('APROBADA', 'APROBADA_PARCIAL', 'DESPACHADA')
       ), 0) AS cantidadProyectosActivos
     FROM almacenes a
     LEFT JOIN insumos i ON i.almacen_id = a.id
     LEFT JOIN movimientos_almacen m ON m.insumo_id = i.id AND m.tipo = 'SALIDA'
     GROUP BY a.id, a.nombre, a.ubicacion
     ORDER BY montoEjecutadoPen DESC`,
  );
  const total = rows.reduce((sum, r) => sum + r.montoEjecutadoPen, 0);
  return rows.map((r) => ({
    ...r,
    pctDelTotal: total > 0 ? (r.montoEjecutadoPen / total) * 100 : 0,
  }));
}

export async function getIntegrityRisks(): Promise<IntegrityRiskRow> {
  const database = await getDatabase();
  const result = await database.getFirstAsync<IntegrityRiskRow>(
    `SELECT
       COUNT(CASE WHEN diferencia_entrega < 0 AND estado_envio = 'ENTREGADO' THEN 1 END)
         AS totalMermasRegistradas,
       COALESCE(SUM(CASE
         WHEN diferencia_entrega < 0 AND estado_envio = 'ENTREGADO'
         THEN ABS(diferencia_entrega) * costo_unitario_aplicado_pen ELSE 0 END), 0)
         AS montoMermasPen,
       COUNT(CASE WHEN tipo = 'SALIDA' AND hash_sha256 IS NULL THEN 1 END)
         AS actasSinHash,
       COUNT(CASE WHEN tipo = 'SALIDA' AND foto_uri IS NULL THEN 1 END)
         AS actasSinFoto,
       COUNT(CASE
         WHEN tipo = 'SALIDA' AND estado_envio = 'ENTREGADO'
              AND entrega_firma_svg_paths IS NULL THEN 1 END)
         AS actasSinFirmaEntrega,
       COUNT(CASE
         WHEN estado_conformidad_entrega = 'PARCIAL_CON_OBSERVACION' THEN 1 END)
         AS entregasParciales,
       COALESCE(SUM(CASE
         WHEN estado_conformidad_entrega = 'PARCIAL_CON_OBSERVACION'
         THEN ABS(diferencia_entrega) * costo_unitario_aplicado_pen ELSE 0 END), 0)
         AS montoEntregasParciales
     FROM movimientos_almacen`,
  );
  return result ?? {
    totalMermasRegistradas: 0,
    montoMermasPen: 0,
    actasSinHash: 0,
    actasSinFoto: 0,
    actasSinFirmaEntrega: 0,
    entregasParciales: 0,
    montoEntregasParciales: 0,
  };
}

export async function getOverstockAlerts(): Promise<OverstockAlertRow[]> {
  const database = await getDatabase();
  return database.getAllAsync<OverstockAlertRow>(
    `SELECT
       i.id AS insumoId,
       i.codigo AS insumoCodigo,
       i.nombre AS insumoNombre,
       i.categoria AS insumoCategoria,
       i.unidad AS unidad,
       a.nombre AS almacenNombre,
       a.id AS almacenId,
       i.stock_actual AS stockActual,
       i.stock_minimo AS stockMinimo,
       COALESCE(i.costo_unitario_pen, 0) AS costoUnitarioPen,
       i.stock_actual * COALESCE(i.costo_unitario_pen, 0) AS valorStockPen,
       CASE
         WHEN i.stock_actual > i.stock_minimo * 1.5
         THEN ROUND(i.stock_actual - i.stock_minimo * 1.5, 2)
         ELSE 0
       END AS excedente,
       CAST(julianday('now') - julianday(
         COALESCE(
           (SELECT MAX(m.timestamp) FROM movimientos_almacen m
            WHERE m.insumo_id = i.id AND m.tipo = 'ENTRADA'),
           datetime('now', '-999 days')
         )
       ) AS INTEGER) AS diasSinMovimiento,
       CASE WHEN i.stock_actual > i.stock_minimo * 1.5 THEN 1 ELSE 0 END AS esExcedente,
       CASE
         WHEN i.stock_actual > i.stock_minimo * 2.5 THEN 'APERTURAR_PROYECTO'
         WHEN i.stock_actual > i.stock_minimo * 1.5 THEN 'REASIGNAR'
         ELSE 'MONITOREAR'
       END AS recomendacion
     FROM insumos i
     INNER JOIN almacenes a ON a.id = i.almacen_id
     WHERE i.stock_actual > i.stock_minimo * 1.5
        OR (
          julianday('now') - julianday(
            COALESCE(
              (SELECT MAX(m.timestamp) FROM movimientos_almacen m
               WHERE m.insumo_id = i.id AND m.tipo = 'ENTRADA'),
              datetime('now', '-999 days')
            )
          ) > 30
          AND i.stock_actual > 0
        )
     ORDER BY excedente DESC, diasSinMovimiento DESC`,
  );
}
