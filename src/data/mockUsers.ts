import type { UsuarioApp } from '../core/types/auth';

export const mockUsers: UsuarioApp[] = [
  {
    id: 'pataz-admin-01',
    nombreCompleto: 'Rosa Elena Castillo Díaz',
    correo: 'admin@asociacionpataz.org',
    password: 'Pataz2026',
    rol: 'Administrador General / Aprobador',
    sedeAsignada: 'Sede Central Pataz',
    codigoEmpleado: 'AP-ADM-001',
    iniciales: 'RC',
    roleKey: 'ADMIN',
  },
  {
    id: 'pataz-operario-02',
    nombreCompleto: 'José Luis Sánchez Vega',
    correo: 'operario@asociacionpataz.org',
    password: 'Pataz2026',
    rol: 'Operario de Campo',
    sedeAsignada: 'Pataz',
    codigoEmpleado: 'AP-ME-027',
    iniciales: 'JS',
    roleKey: 'OPERARIO',
  },
];
