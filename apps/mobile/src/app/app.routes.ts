import { Routes } from '@angular/router';
import { rolGuard } from './core/guards';

export const routes: Routes = [
  { path: 'login', loadComponent: () => import('./paginas/login.page').then((m) => m.LoginPage) },
  { path: 'sin-acceso', loadComponent: () => import('./paginas/sin-acceso.page').then((m) => m.SinAccesoPage) },
  // Fuera de las pestañas: el formulario usa toda la pantalla
  {
    path: 'inspeccion/:objetoId',
    canActivate: [rolGuard],
    loadComponent: () => import('./paginas/inspeccion.page').then((m) => m.InspeccionPage),
  },
  {
    path: '',
    canActivate: [rolGuard],
    loadComponent: () => import('./paginas/pestanas.page').then((m) => m.PestanasPage),
    children: [
      { path: 'ruta', loadComponent: () => import('./paginas/ruta.page').then((m) => m.RutaPage) },
      { path: 'escanear', loadComponent: () => import('./paginas/escanear.page').then((m) => m.EscanearPage) },
      { path: 'pendientes', loadComponent: () => import('./paginas/pendientes.page').then((m) => m.PendientesPage) },
      { path: 'perfil', loadComponent: () => import('./paginas/perfil.page').then((m) => m.PerfilPage) },
      { path: '', redirectTo: 'ruta', pathMatch: 'full' },
    ],
  },
  { path: '**', redirectTo: 'ruta' },
];
