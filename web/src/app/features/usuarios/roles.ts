import { Rol } from './usuarios-api';

export const ROLES_PERSONAL: { valor: Rol; nombre: string }[] = [
  { valor: 'TECNICO', nombre: 'Técnico de campo' },
  { valor: 'SUPERVISOR', nombre: 'Supervisión' },
  { valor: 'ADMIN', nombre: 'Administración' },
];

export const nombreRol = (rol: Rol): string => ROLES_PERSONAL.find((r) => r.valor === rol)?.nombre ?? 'Ciudadanía';
