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
  { tab: 'inicio', href: '/ciudadano/inicio', etiqueta: 'Inicio', icono: 'home-outline' },
  { tab: 'reportar', href: '/ciudadano/reportar', etiqueta: 'Reportar', icono: 'camera-outline' },
  { tab: 'mis-reportes', href: '/ciudadano/mis-reportes', etiqueta: 'Mis reportes', icono: 'list-outline', cola: true },
  { tab: 'ajustes', href: '/ciudadano/ajustes', etiqueta: 'Más', icono: 'ellipsis-horizontal-circle-outline' },
];

// El mapa y el historial pasan a «Más».
const CAMPO: DefPestana[] = [
  { tab: 'ruta', href: '/ruta', etiqueta: 'Hoy', icono: 'today-outline' },
  { tab: 'escanear', href: '/escanear', etiqueta: 'Escanear', icono: 'scan-outline' },
  { tab: 'pendientes', href: '/pendientes', etiqueta: 'Cola', icono: 'paper-plane-outline', cola: true },
  { tab: 'ajustes', href: '/ajustes', etiqueta: 'Más', icono: 'ellipsis-horizontal-circle-outline' },
];

// Supervisión y administración revisan reportes y miran métricas; el trabajo de campo es del técnico.
const SUPERVISION: DefPestana[] = [
  { tab: 'revision', href: '/revision', etiqueta: 'Revisión', icono: 'file-tray-full-outline' },
  { tab: 'metricas', href: '/metricas', etiqueta: 'Métricas', icono: 'stats-chart-outline' },
  { tab: 'ajustes', href: '/ajustes', etiqueta: 'Más', icono: 'ellipsis-horizontal-circle-outline' },
];

/** Las pestañas de la barra inferior según el rol: cuatro, y tres para supervisión y administración. */
export const pestanasDe = (rol: string | undefined): DefPestana[] =>
  rol === ROL_CIUDADANO ? CIUDADANO : rol === 'SUPERVISOR' || rol === 'ADMIN' ? SUPERVISION : CAMPO;

/** «Más», la última pestaña de cada rol: adonde se vuelve desde lo que se abre en ella. */
export const masDe = (rol: string | undefined): string => (rol === ROL_CIUDADANO ? '/ciudadano/ajustes' : '/ajustes');
