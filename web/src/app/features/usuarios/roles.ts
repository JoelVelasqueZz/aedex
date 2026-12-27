import { Rol, Usuario } from './usuarios-api';

export const ROLES_PERSONAL: { valor: Rol; nombre: string }[] = [
  { valor: 'TECNICO', nombre: 'Técnico de campo' },
  { valor: 'SUPERVISOR', nombre: 'Supervisión' },
  { valor: 'ADMIN', nombre: 'Administración' },
];

const CIUDADANIA: { valor: Rol; nombre: string } = { valor: 'CIUDADANO', nombre: 'Ciudadanía' };

/** A qué roles puede pasar. Las mismas reglas que auth-service: administrar exige contraseña y no es directo. */
export function rolesPara({ rol, solo_google }: Pick<Usuario, 'rol' | 'solo_google'>): { valor: Rol; nombre: string }[] {
  const otros = ROLES_PERSONAL.filter((r) => r.valor !== rol && (r.valor !== 'ADMIN' || (rol !== 'CIUDADANO' && !solo_google)));
  return solo_google && rol !== 'CIUDADANO' ? [...otros, CIUDADANIA] : otros;
}

export const nombreRol = (rol: Rol): string => ROLES_PERSONAL.find((r) => r.valor === rol)?.nombre ?? 'Ciudadanía';
