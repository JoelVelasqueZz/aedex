import { Routes } from '@angular/router';

/** Solo desarrollo: no entra en la compilación de producción (ver rutas-dev.ts). */
export const rutasCatalogo: Routes = [
  { path: '', loadComponent: () => import('./catalogo.page').then((m) => m.CatalogoPage) },
  { path: 'inicio', loadComponent: () => import('./pantalla-inicio').then((m) => m.PantallaInicio) },
  { path: 'hoy', loadComponent: () => import('./pantalla-hoy').then((m) => m.PantallaHoy) },
  { path: 'configuracion', loadComponent: () => import('./pantalla-configuracion').then((m) => m.PantallaConfiguracion) },
];
