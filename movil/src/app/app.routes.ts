import { Routes } from '@angular/router';
import { ciudadanoGuard, rolGuard } from './core/guards';

export const routes: Routes = [
  { path: 'registro', loadComponent: () => import('./cuenta/registro.page').then((m) => m.RegistroPage) },
  { path: 'login', loadComponent: () => import('./cuenta/login.page').then((m) => m.LoginPage) },
  { path: 'sin-acceso', loadComponent: () => import('./cuenta/sin-acceso.page').then((m) => m.SinAccesoPage) },
  // Fuera de las pestañas: el formulario usa toda la pantalla
  {
    path: 'inspeccion/:objetoId',
    canActivate: [rolGuard],
    loadComponent: () => import('./inspeccion/inspeccion.page').then((m) => m.InspeccionPage),
  },
  // Pública: se puede leer antes de iniciar sesión
  { path: 'privacidad', loadComponent: () => import('./cuenta/privacidad.page').then((m) => m.PrivacidadPage) },
  {
    path: '',
    canActivate: [rolGuard],
    loadComponent: () => import('./paginas/pestanas.page').then((m) => m.PestanasPage),
    children: [
      { path: 'ruta', loadComponent: () => import('./ruta/ruta.page').then((m) => m.RutaPage) },
      { path: 'escanear', loadComponent: () => import('./etiquetas/escanear.page').then((m) => m.EscanearPage) },
      { path: 'pendientes', loadComponent: () => import('./cola/pendientes.page').then((m) => m.PendientesPage) },
      { path: 'historial', loadComponent: () => import('./historial/historial.page').then((m) => m.HistorialPage) },
      { path: 'mapa', loadComponent: () => import('./ruta/mapa.page').then((m) => m.MapaPage) },
      { path: 'ajustes', loadComponent: () => import('./cuenta/ajustes.page').then((m) => m.AjustesPage) },
      { path: 'perfil', redirectTo: 'ajustes', pathMatch: 'full' },
      { path: '', redirectTo: 'ruta', pathMatch: 'full' },
    ],
  },
  {
    path: 'ciudadano',
    canActivate: [ciudadanoGuard],
    loadComponent: () => import('./ciudadano/pestanas-ciudadano.page').then((m) => m.PestanasCiudadanoPage),
    children: [
      { path: 'reportar', loadComponent: () => import('./ciudadano/reportar.page').then((m) => m.ReportarPage) },
      { path: 'mis-reportes', loadComponent: () => import('./ciudadano/mis-reportes.page').then((m) => m.MisReportesPage) },
      { path: 'prevencion', loadComponent: () => import('./ciudadano/prevencion.page').then((m) => m.PrevencionPage) },
      { path: 'ajustes', loadComponent: () => import('./cuenta/ajustes.page').then((m) => m.AjustesPage) },
      { path: '', redirectTo: 'reportar', pathMatch: 'full' },
    ],
  },
  { path: '**', redirectTo: 'ruta' },
];
