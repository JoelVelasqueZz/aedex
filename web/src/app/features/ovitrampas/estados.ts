import { Estado } from './ovitrampas-api';

/** Cómo se dice cada estado; «ACTIVO» es el nombre que ya tenía en la base. */
export const ESTADOS: Record<Estado, { uno: string; varias: string }> = {
  ACTIVO: { uno: 'Instalada', varias: 'Instaladas' },
  SIN_INSTALAR: { uno: 'Sin instalar', varias: 'Sin instalar' },
  INACTIVO: { uno: 'Fuera de servicio', varias: 'Fuera de servicio' },
  RETIRADO: { uno: 'Retirada', varias: 'Retiradas' },
};
