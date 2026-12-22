import { ROL_CIUDADANO } from './sesion';

export interface DefPestana {
  /** Coincide con la ruta hija del grupo de pestañas. */
  tab: string;
  href: string;
  etiqueta: string;
  icono: string;
  /** Lleva la insignia de lo que espera en la cola. */
  cola?: boolean;
}

const CIUDADANO: DefPestana[] = [
  { tab: 'inicio', href: '/ciudadano/inicio', etiqueta: 'Inicio', icono: 'home' },
  { tab: 'reportar', href: '/ciudadano/reportar', etiqueta: 'Reportar', icono: 'camera' },
  { tab: 'mis-reportes', href: '/ciudadano/mis-reportes', etiqueta: 'Mis reportes', icono: 'list', cola: true },
  { tab: 'ajustes', href: '/ciudadano/ajustes', etiqueta: 'Más', icono: 'ellipsis-horizontal-circle' },
];

// El mapa y el historial pasan a «Más».
const CAMPO: DefPestana[] = [
  { tab: 'ruta', href: '/ruta', etiqueta: 'Hoy', icono: 'today' },
  { tab: 'escanear', href: '/escanear', etiqueta: 'Escanear', icono: 'scan' },
  { tab: 'pendientes', href: '/pendientes', etiqueta: 'Cola', icono: 'paper-plane', cola: true },
  { tab: 'ajustes', href: '/ajustes', etiqueta: 'Más', icono: 'ellipsis-horizontal-circle' },
];

// Supervisión y administración revisan reportes y miran métricas; el trabajo de campo es del técnico.
const SUPERVISION: DefPestana[] = [
  { tab: 'revision', href: '/revision', etiqueta: 'Revisión', icono: 'file-tray-full' },
  { tab: 'metricas', href: '/metricas', etiqueta: 'Métricas', icono: 'stats-chart' },
  { tab: 'ajustes', href: '/ajustes', etiqueta: 'Más', icono: 'ellipsis-horizontal-circle' },
];

/** Las pestañas de la barra inferior según el rol: cuatro, y tres para supervisión y administración. */
export const pestanasDe = (rol: string | undefined): DefPestana[] =>
  rol === ROL_CIUDADANO ? CIUDADANO : rol === 'SUPERVISOR' || rol === 'ADMIN' ? SUPERVISION : CAMPO;
