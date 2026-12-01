PRAGMA foreign_keys = ON;

-- ============================================================================
-- BLOQUE 1: NÚCLEO ORGANIZACIONAL Y SEGURIDAD (RBAC: ADMIN | OPERARIO)
-- ============================================================================

CREATE TABLE IF NOT EXISTS almacenes (
  id TEXT PRIMARY KEY,
  codigo TEXT NOT NULL UNIQUE,
  nombre TEXT NOT NULL,
  sede TEXT NOT NULL CHECK (sede IN ('Lavasen', 'Marañón', 'Pataz', 'Sede Central Pataz')),
  ubicacion_referencia TEXT,
  activo INTEGER NOT NULL DEFAULT 1 CHECK (activo IN (0, 1))
);

CREATE TABLE IF NOT EXISTS usuarios (
  id TEXT PRIMARY KEY,
  codigo_empleado TEXT NOT NULL UNIQUE,
  nombre_completo TEXT NOT NULL,
  correo TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  role_key TEXT NOT NULL CHECK (role_key IN ('ADMIN', 'OPERARIO')),
  almacen_asignado_id TEXT REFERENCES almacenes(id), -- NULL para ADMIN global, obligatorio para OPERARIO
  activo INTEGER NOT NULL DEFAULT 1 CHECK (activo IN (0, 1))
);

CREATE TABLE IF NOT EXISTS proyectos (
  id TEXT PRIMARY KEY,
  codigo TEXT NOT NULL UNIQUE,
  nombre TEXT NOT NULL,
  caserio_destino TEXT NOT NULL,
  sede TEXT NOT NULL CHECK (sede IN ('Lavasen', 'Marañón', 'Pataz', 'Sede Central Pataz')),
  presupuesto_asignado_pen REAL NOT NULL DEFAULT 0 CHECK (presupuesto_asignado_pen >= 0),
  avance_fisico_pct REAL NOT NULL DEFAULT 0 CHECK (avance_fisico_pct >= 0 AND avance_fisico_pct <= 100),
  estado TEXT NOT NULL DEFAULT 'ACTIVO' CHECK (estado IN ('PLANIFICADO', 'ACTIVO', 'SUSPENDIDO', 'CERRADO')),
  fecha_inicio TEXT NOT NULL,
  fecha_fin_estimada TEXT,
  updated_at TEXT NOT NULL
);

-- ============================================================================
-- BLOQUE 2: CATÁLOGO E INVENTARIO MULTI-SEDE CON RESERVAS
-- ============================================================================

CREATE TABLE IF NOT EXISTS catalogo_insumos (
  id TEXT PRIMARY KEY,
  codigo TEXT NOT NULL UNIQUE,
  nombre TEXT NOT NULL,
  categoria TEXT NOT NULL,
  unidad_medida TEXT NOT NULL,
  costo_unitario_referencial_pen REAL NOT NULL CHECK (costo_unitario_referencial_pen >= 0),
  stock_minimo_alerta REAL NOT NULL DEFAULT 0 CHECK (stock_minimo_alerta >= 0),
  requiere_vencimiento INTEGER NOT NULL DEFAULT 0 CHECK (requiere_vencimiento IN (0, 1))
);

CREATE TABLE IF NOT EXISTS inventario_sede (
  id TEXT PRIMARY KEY,
  almacen_id TEXT NOT NULL REFERENCES almacenes(id),
  insumo_id TEXT NOT NULL REFERENCES catalogo_insumos(id),
  stock_fisico REAL NOT NULL DEFAULT 0 CHECK (stock_fisico >= 0),
  stock_reservado REAL NOT NULL DEFAULT 0 CHECK (stock_reservado >= 0),
  updated_at TEXT NOT NULL,
  UNIQUE (almacen_id, insumo_id),
  CHECK (stock_reservado <= stock_fisico)
);

-- ============================================================================
-- BLOQUE 3: PROCESO 2 - INVERSORES EXTERNOS Y LOTES DONADOS
-- ============================================================================

CREATE TABLE IF NOT EXISTS inversores (
  id TEXT PRIMARY KEY,
  ruc_o_documento TEXT NOT NULL UNIQUE,
  razon_social_o_nombre TEXT NOT NULL,
  tipo_inversor TEXT NOT NULL CHECK (tipo_inversor IN ('EMPRESA_MINERA', 'COOPERACION_INTERNACIONAL', 'EMPRESA_PRIVADA', 'PERSONA_NATURAL')),
  contacto_nombre TEXT,
  contacto_telefono TEXT,
  activo INTEGER NOT NULL DEFAULT 1 CHECK (activo IN (0, 1))
);

CREATE TABLE IF NOT EXISTS lotes_inversores (
  id TEXT PRIMARY KEY,
  codigo_lote TEXT NOT NULL UNIQUE,
  inversor_id TEXT NOT NULL REFERENCES inversores(id),
  almacen_destino_id TEXT NOT NULL REFERENCES almacenes(id),
  proyecto_vinculado_id TEXT REFERENCES proyectos(id), -- NULL si es aporte de libre disponibilidad
  estado TEXT NOT NULL DEFAULT 'EN_CAMINO' CHECK (estado IN ('EN_CAMINO', 'ALMACENADO', 'ALMACENADO_PARCIAL', 'CANCELADO')),
  fecha_registro TEXT NOT NULL,
  fecha_estimada_llegada TEXT NOT NULL,
  fecha_recepcion_real TEXT,
  registrado_por_admin_id TEXT NOT NULL REFERENCES usuarios(id),
  recibido_por_operario_id TEXT REFERENCES usuarios(id),
  -- Evidencia de recepción en almacén (cuando pasa a ALMACENADO / ALMACENADO_PARCIAL)
  gps_recepcion_lat REAL,
  gps_recepcion_lng REAL,
  foto_recepcion_uri TEXT,
  firma_recepcion_base64 TEXT,
  nombre_entrega_transportista TEXT,
  observacion_recepcion TEXT,
  hash_acta_recepcion TEXT,
  sync_status TEXT NOT NULL DEFAULT 'PENDING' CHECK (sync_status IN ('PENDING', 'SYNCED', 'ERROR', 'CONFLICTO_STOCK')),
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS lote_inversor_detalles (
  id TEXT PRIMARY KEY,
  lote_id TEXT NOT NULL REFERENCES lotes_inversores(id) ON DELETE CASCADE,
  insumo_id TEXT NOT NULL REFERENCES catalogo_insumos(id),
  cantidad_esperada REAL NOT NULL CHECK (cantidad_esperada > 0),
  cantidad_recibida REAL CHECK (cantidad_recibida >= 0),
  saldo_disponible_lote REAL NOT NULL DEFAULT 0 CHECK (saldo_disponible_lote >= 0),
  costo_unitario_valorizado_pen REAL NOT NULL CHECK (costo_unitario_valorizado_pen >= 0),
  fecha_vencimiento TEXT
);

-- ============================================================================
-- BLOQUE 4: PROCESO 1 - REQUERIMIENTOS Y EVALUACIÓN MULTI-ALMACÉN
-- ============================================================================

CREATE TABLE IF NOT EXISTS requerimientos (
  id TEXT PRIMARY KEY,
  codigo_requerimiento TEXT NOT NULL UNIQUE,
  proyecto_id TEXT NOT NULL REFERENCES proyectos(id),
  almacen_solicitante_id TEXT NOT NULL REFERENCES almacenes(id),
  solicitado_por_operario_id TEXT NOT NULL REFERENCES usuarios(id),
  evaluado_por_admin_id TEXT REFERENCES usuarios(id),
  estado TEXT NOT NULL DEFAULT 'PENDIENTE' CHECK (estado IN ('PENDIENTE', 'APROBADA', 'APROBADA_PARCIAL', 'RECHAZADA', 'DESPACHADA')),
  prioridad TEXT NOT NULL DEFAULT 'NORMAL' CHECK (prioridad IN ('NORMAL', 'URGENTE')),
  justificacion_operario TEXT NOT NULL,
  motivo_resolucion_admin TEXT, -- Obligatorio si es RECHAZADA o APROBADA_PARCIAL
  fecha_solicitud TEXT NOT NULL,
  fecha_resolucion TEXT,
  sync_status TEXT NOT NULL DEFAULT 'PENDING' CHECK (sync_status IN ('PENDING', 'SYNCED', 'ERROR', 'CONFLICTO_STOCK')),
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS requerimiento_detalles (
  id TEXT PRIMARY KEY,
  requerimiento_id TEXT NOT NULL REFERENCES requerimientos(id) ON DELETE CASCADE,
  insumo_id TEXT NOT NULL REFERENCES catalogo_insumos(id),
  cantidad_solicitada REAL NOT NULL CHECK (cantidad_solicitada > 0),
  cantidad_aprobada REAL NOT NULL DEFAULT 0 CHECK (cantidad_aprobada >= 0),
  cantidad_despachada REAL NOT NULL DEFAULT 0 CHECK (cantidad_despachada >= 0),
  CHECK (cantidad_aprobada <= cantidad_solicitada),
  CHECK (cantidad_despachada <= cantidad_aprobada)
);

-- Permite cubrir un ítem solicitado desde múltiples almacenes (Ej. 1000 Almacén A + 1000 Almacén B)
CREATE TABLE IF NOT EXISTS requerimiento_asignaciones (
  id TEXT PRIMARY KEY,
  requerimiento_detalle_id TEXT NOT NULL REFERENCES requerimiento_detalles(id) ON DELETE CASCADE,
  almacen_origen_id TEXT NOT NULL REFERENCES almacenes(id),
  lote_inversor_detalle_id TEXT REFERENCES lote_inversor_detalles(id), -- Opcional si se asigna desde un lote donado específico
  cantidad_asignada REAL NOT NULL CHECK (cantidad_asignada > 0),
  estado_reserva TEXT NOT NULL DEFAULT 'ACTIVA' CHECK (estado_reserva IN ('ACTIVA', 'DESPACHADA', 'LIBERADA')),
  created_at TEXT NOT NULL
);

-- ============================================================================
-- BLOQUE 5: PROCESO 3 - MOVIMIENTOS DE ALMACÉN, DOBLE ACTA PDF Y SEGUIMIENTO
-- ============================================================================

CREATE TABLE IF NOT EXISTS movimientos_almacen (
  id TEXT PRIMARY KEY,
  codigo_movimiento TEXT NOT NULL UNIQUE,
  codigo_envio TEXT UNIQUE, -- Generado en salidas hacia proyecto/caserío
  tipo_movimiento TEXT NOT NULL CHECK (tipo_movimiento IN ('ENTRADA_COMPRA', 'ENTRADA_DONACION', 'SALIDA_PROYECTO', 'TRANSFERENCIA_SALIDA', 'TRANSFERENCIA_ENTRADA', 'AJUSTE_INVENTARIO')),
  almacen_id TEXT NOT NULL REFERENCES almacenes(id),
  proyecto_id TEXT REFERENCES proyectos(id),
  requerimiento_asignacion_id TEXT REFERENCES requerimiento_asignaciones(id),
  lote_inversor_detalle_id TEXT REFERENCES lote_inversor_detalles(id),
  insumo_id TEXT NOT NULL REFERENCES catalogo_insumos(id),
  cantidad REAL NOT NULL CHECK (cantidad > 0),
  costo_unitario_aplicado_pen REAL NOT NULL CHECK (costo_unitario_aplicado_pen >= 0), -- Snapshot histórico inmutable
  operario_id TEXT NOT NULL REFERENCES usuarios(id),
  fecha_hora_movimiento TEXT NOT NULL,
  -- Evidencia del Acta de Salida (PDF 1)
  gps_salida_lat REAL,
  gps_salida_lng REAL,
  foto_salida_uri TEXT,
  firma_salida_base64 TEXT,
  receptor_transporte_nombre TEXT,
  hash_acta_salida TEXT,
  pdf_acta_salida_uri TEXT,
  observaciones TEXT,
  sync_status TEXT NOT NULL DEFAULT 'PENDING' CHECK (sync_status IN ('PENDING', 'SYNCED', 'ERROR', 'CONFLICTO_STOCK')),
  sync_error_msg TEXT,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS entregas_campo (
  id TEXT PRIMARY KEY,
  movimiento_salida_id TEXT NOT NULL UNIQUE REFERENCES movimientos_almacen(id),
  proyecto_id TEXT NOT NULL REFERENCES proyectos(id),
  caserio_destino TEXT NOT NULL,
  operario_entrega_id TEXT NOT NULL REFERENCES usuarios(id),
  estado_envio TEXT NOT NULL DEFAULT 'EN_TRANSITO' CHECK (estado_envio IN ('EN_TRANSITO', 'ENTREGADO', 'INCIDENCIA_RUTA')),
  estado_conformidad TEXT CHECK (estado_conformidad IN ('COMPLETA', 'PARCIAL_CON_OBSERVACION')),
  cantidad_despachada REAL NOT NULL CHECK (cantidad_despachada > 0),
  cantidad_entregada REAL CHECK (cantidad_entregada >= 0),
  motivo_diferencia TEXT, -- Obligatorio si cantidad_entregada < cantidad_despachada
  fecha_hora_entrega TEXT,
  -- Evidencia del Acta de Entrega en destino (PDF 2)
  gps_entrega_lat REAL,
  gps_entrega_lng REAL,
  foto_entrega_uri TEXT,
  firma_receptor_base64 TEXT,
  nombre_receptor_comunidad TEXT,
  dni_receptor_comunidad TEXT,
  hash_acta_entrega TEXT,
  pdf_acta_entrega_uri TEXT,
  sync_status TEXT NOT NULL DEFAULT 'PENDING' CHECK (sync_status IN ('PENDING', 'SYNCED', 'ERROR', 'CONFLICTO_STOCK')),
  updated_at TEXT NOT NULL
);

-- ============================================================================
-- BLOQUE 6: PROCESOS 4 Y 5 - AVANCE DE OBRA Y GOBIERNO GERENCIAL
-- ============================================================================

CREATE TABLE IF NOT EXISTS fichas_campo (
  id TEXT PRIMARY KEY,
  codigo_ficha TEXT NOT NULL UNIQUE,
  proyecto_id TEXT NOT NULL REFERENCES proyectos(id),
  operario_id TEXT NOT NULL REFERENCES usuarios(id),
  fecha_visita TEXT NOT NULL,
  avance_fisico_reportado_pct REAL NOT NULL CHECK (avance_fisico_reportado_pct >= 0 AND avance_fisico_reportado_pct <= 100),
  beneficiarios_atendidos INTEGER NOT NULL DEFAULT 0 CHECK (beneficiarios_atendidos >= 0),
  descripcion_actividades TEXT NOT NULL,
  incidencias_detectadas TEXT,
  gps_lat REAL,
  gps_lng REAL,
  foto_evidencia_uri TEXT,
  sync_status TEXT NOT NULL DEFAULT 'PENDING' CHECK (sync_status IN ('PENDING', 'SYNCED', 'ERROR', 'CONFLICTO_STOCK')),
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS decisiones_gerenciales (
  id TEXT PRIMARY KEY,
  tipo_decision TEXT NOT NULL CHECK (tipo_decision IN ('APERTURA_PROYECTO_DONACION', 'REASIGNACION_ENTRE_SEDES', 'AUTORIZACION_COMPRA_DEFICIT', 'RESOLUCION_CONFLICTO_STOCK', 'CIERRE_MERMA_ENTREGA')),
  titulo TEXT NOT NULL,
  justificacion TEXT NOT NULL,
  admin_id TEXT NOT NULL REFERENCES usuarios(id),
  inversor_id TEXT REFERENCES inversores(id),
  lote_inversor_id TEXT REFERENCES lotes_inversores(id),
  almacen_origen_id TEXT REFERENCES almacenes(id),
  almacen_destino_id TEXT REFERENCES almacenes(id),
  proyecto_destino_id TEXT REFERENCES proyectos(id),
  insumo_id TEXT REFERENCES catalogo_insumos(id),
  cantidad_involucrada REAL,
  monto_valorizado_pen REAL,
  fecha_hora TEXT NOT NULL,
  sync_status TEXT NOT NULL DEFAULT 'PENDING' CHECK (sync_status IN ('PENDING', 'SYNCED', 'ERROR', 'CONFLICTO_STOCK'))
);

-- ============================================================================
-- BLOQUE 7: PROCESO 6 - COLA CAUSAL DE SINCRONIZACIÓN OFFLINE (SISGEAP)
-- ============================================================================

CREATE TABLE IF NOT EXISTS sync_outbox (
  id TEXT PRIMARY KEY,
  entidad TEXT NOT NULL, -- 'REQUERIMIENTO', 'LOTE_INVERSOR', 'MOVIMIENTO', 'ENTREGA', 'FICHA_CAMPO', 'DECISION'
  entidad_id TEXT NOT NULL,
  operacion TEXT NOT NULL CHECK (operacion IN ('CREATE', 'UPDATE', 'STATE_TRANSITION')),
  payload_json TEXT NOT NULL,
  intentos INTEGER NOT NULL DEFAULT 0,
  ultimo_error TEXT,
  created_at TEXT NOT NULL
);

-- ============================================================================
-- ÍNDICES DE RENDIMIENTO PARA DASHBOARDS Y CONSULTAS DE GOBIERNO
-- ============================================================================

CREATE INDEX IF NOT EXISTS idx_inv_sede_insumo ON inventario_sede(insumo_id, almacen_id);
CREATE INDEX IF NOT EXISTS idx_lotes_estado_fecha ON lotes_inversores(estado, fecha_estimada_llegada);
CREATE INDEX IF NOT EXISTS idx_lote_det_saldo ON lote_inversor_detalles(insumo_id, saldo_disponible_lote);
CREATE INDEX IF NOT EXISTS idx_req_estado ON requerimientos(estado, fecha_solicitud);
CREATE INDEX IF NOT EXISTS idx_mov_proyecto ON movimientos_almacen(proyecto_id, tipo_movimiento);
CREATE INDEX IF NOT EXISTS idx_mov_lote ON movimientos_almacen(lote_inversor_detalle_id);
CREATE INDEX IF NOT EXISTS idx_entregas_estado ON entregas_campo(estado_envio, estado_conformidad);
CREATE INDEX IF NOT EXISTS idx_outbox_created ON sync_outbox(created_at);