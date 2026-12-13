import { Routes } from '@angular/router';
import { rolGuard } from './core/guards';

export const routes: Routes = [
  { path: 'login', loadComponent: () => import('./paginas/login.page').then((m) => m.LoginPage) },
  { path: 'sin-acceso', loadComponent: () => import('./paginas/sin-acceso.page').then((m) => m.SinAccesoPage) },
  { path: 'ruta', canActivate: [rolGuard], loadComponent: () => import('./paginas/ruta.page').then((m) => m.RutaPage) },
  { path: 'escanear', canActivate: [rolGuard], loadComponent: () => import('./paginas/escanear.page').then((m) => m.EscanearPage) },
  {
    path: 'inspeccion/:objetoId',
    canActivate: [rolGuard],
    loadComponent: () => import('./paginas/inspeccion.page').then((m) => m.InspeccionPage),
  },
  { path: 'pendientes', canActivate: [rolGuard], loadComponent: () => import('./paginas/pendientes.page').then((m) => m.PendientesPage) },
  { path: '', redirectTo: 'ruta', pathMatch: 'full' },
  { path: '**', redirectTo: 'ruta' },
];
