export type TipoDecisionGerencial =
  | 'APERTURA_PROYECTO_DONACION'
  | 'REASIGNACION_ENTRE_SEDES'
  | 'AUTORIZACION_COMPRA_DEFICIT'
  | 'RESOLUCION_CONFLICTO_STOCK'
  | 'CIERRE_MERMA_ENTREGA'
  // Aliases de compatibilidad con la implementación anterior
  | 'NUEVO_PROYECTO_DONACION'
  | 'ABASTECIMIENTO_DESBALANCE';

export interface DecisionGerencial {
  id: string;
  tipo: TipoDecisionGerencial;
  titulo: string;
  detalle: string;
  insumoRelacionado: string | null;
  cantidadInvolucrada: number | null;
  caserioOProyectoDestino: string | null;
  decididoPorNombre: string;
  fechaHora: string;
  estado: 'APROBADA';
}

export interface AprobarDecisionGerencialInput {
  tipo: TipoDecisionGerencial;
  titulo: string;
  detalle: string;
  insumoId: string | null;
  insumoRelacionado: string | null;
  cantidadInvolucrada: number | null;
  caserioOProyectoDestino: string | null;
  nuevoProyecto?: {
    nombre: string;
    eje: 'Salud' | 'Agricultura' | 'Educación';
    caserio: string;
  };
}
