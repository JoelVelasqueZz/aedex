import type { Usuario } from './auth/jwt-roles.guard';

/** Lo que usan los controladores de la petición y la respuesta de Express. */
export interface Peticion {
  /** Lo pone JwtRolesGuard. */
  usuario: Usuario;
}
export interface Respuesta {
  status(codigo: number): unknown;
}
