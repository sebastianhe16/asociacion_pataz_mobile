export type RolUsuario =
  | 'Administrador General / Aprobador'
  | 'Operario de Campo';

export type SedeAsignada = 'Lavasen' | 'Marañón' | 'Pataz' | 'Sede Central Pataz';

/**
 * Roles de la aplicación. El Administrador (ADMIN) gobierna, evalúa y
 * audita; el Operario de Campo (OPERARIO) ejecuta el registro operativo
 * en almacén, campo y recepción de aportes.
 */
export type RoleKey = 'ADMIN' | 'OPERARIO';

export interface UsuarioApp {
  id: string;
  nombreCompleto: string;
  correo: string;
  password: string;
  rol: RolUsuario;
  sedeAsignada: SedeAsignada;
  codigoEmpleado: string;
  iniciales: string;
  roleKey: RoleKey;
}

export type UsuarioSesion = Omit<UsuarioApp, 'password'>;
