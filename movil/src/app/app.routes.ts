import { Routes } from '@angular/router';
import { bienvenidaGuard, ciudadanoGuard, inicioCampoGuard, porInstalarGuard, rolGuard, sesionGuard, sinSesionGuard, supervisionGuard } from './core/guards';
import { rutasDev } from './rutas-dev';

export const routes: Routes = [
  { path: 'registro', canActivate: [sinSesionGuard], loadComponent: () => import('./cuenta/registro.page').then((m) => m.RegistroPage) },
  { path: 'instalar', canActivate: [porInstalarGuard], loadComponent: () => import('./instalar/instalar.page').then((m) => m.InstalarPage) },
  { path: 'bienvenida', loadComponent: () => import('./bienvenida/bienvenida.page').then((m) => m.BienvenidaPage) },
  { path: 'avisos', canActivate: [sesionGuard], loadComponent: () => import('./cuenta/avisos.page').then((m) => m.AvisosPage) },
  { path: 'login', canActivate: [sinSesionGuard, bienvenidaGuard], loadComponent: () => import('./cuenta/login.page').then((m) => m.LoginPage) },
  { path: 'sin-acceso', loadComponent: () => import('./cuenta/sin-acceso.page').then((m) => m.SinAccesoPage) },
  // Fuera de las pestañas: el formulario usa toda la pantalla
  {
    path: 'inspeccion/:objetoId',
    canActivate: [rolGuard],
    loadComponent: () => import('./inspeccion/inspeccion.page').then((m) => m.InspeccionPage),
  },
  {
    path: 'instalacion/:objetoId',
    canActivate: [rolGuard],
    loadComponent: () => import('./instalacion/instalacion.page').then((m) => m.InstalacionPage),
  },
  // Pública: se puede leer antes de iniciar sesión
  { path: 'privacidad', loadComponent: () => import('./cuenta/privacidad.page').then((m) => m.PrivacidadPage) },
  {
    path: '',
    canActivate: [rolGuard],
    loadComponent: () => import('./paginas/pestanas.page').then((m) => m.PestanasPage),
    children: [
      { path: 'ruta', loadComponent: () => import('./ruta/ruta.page').then((m) => m.RutaPage) },
      { path: 'revision', canActivate: [supervisionGuard], loadComponent: () => import('./revision/revision.page').then((m) => m.RevisionPage) },
      { path: 'revision/:id', canActivate: [supervisionGuard], loadComponent: () => import('./revision/detalle.page').then((m) => m.DetalleRevisionPage) },
      { path: 'metricas', canActivate: [supervisionGuard], loadComponent: () => import('./revision/metricas.page').then((m) => m.MetricasPage) },
      { path: 'escanear', loadComponent: () => import('./etiquetas/escanear.page').then((m) => m.EscanearPage) },
      { path: 'pendientes', loadComponent: () => import('./cola/pendientes.page').then((m) => m.PendientesPage) },
      { path: 'historial', loadComponent: () => import('./historial/historial.page').then((m) => m.HistorialPage) },
      { path: 'mapa', loadComponent: () => import('./ruta/mapa.page').then((m) => m.MapaPage) },
      { path: 'ajustes', loadComponent: () => import('./cuenta/ajustes.page').then((m) => m.AjustesPage) },
      { path: 'perfil', redirectTo: 'ajustes', pathMatch: 'full' },
      { path: '', pathMatch: 'full', canActivate: [inicioCampoGuard], children: [] },
    ],
  },
  {
    path: 'ciudadano',
    canActivate: [ciudadanoGuard],
    loadComponent: () => import('./paginas/pestanas.page').then((m) => m.PestanasPage),
    children: [
      {
        path: 'inicio',
        // Las pantallas que cuelgan de Inicio mantienen esa pestaña marcada
        children: [
          { path: '', pathMatch: 'full', loadComponent: () => import('./ciudadano/inicio.page').then((m) => m.InicioPage) },
          { path: 'prevencion', loadComponent: () => import('./ciudadano/prevencion.page').then((m) => m.PrevencionPage) },
          { path: 'patio', loadComponent: () => import('./ciudadano/patio.page').then((m) => m.PatioPage) },
        ],
      },
      { path: 'prevencion', redirectTo: 'inicio/prevencion', pathMatch: 'full' },
      { path: 'patio', redirectTo: 'inicio/patio', pathMatch: 'full' },
      { path: 'reportar', loadComponent: () => import('./ciudadano/reportar.page').then((m) => m.ReportarPage) },
      { path: 'mis-reportes', loadComponent: () => import('./ciudadano/mis-reportes.page').then((m) => m.MisReportesPage) },
      // Cuelgan de «Mis reportes»: esa pestaña sigue marcada
      {
        path: 'mis-reportes/pendiente/:id',
        data: { enCola: true },
        loadComponent: () => import('./ciudadano/editar-reporte.page').then((m) => m.EditarReportePage),
      },
      { path: 'mis-reportes/:id', loadComponent: () => import('./ciudadano/detalle-reporte.page').then((m) => m.DetalleReportePage) },
      { path: 'mis-reportes/:id/editar', loadComponent: () => import('./ciudadano/editar-reporte.page').then((m) => m.EditarReportePage) },
      { path: 'ajustes', loadComponent: () => import('./cuenta/ajustes.page').then((m) => m.AjustesPage) },
      { path: '', redirectTo: 'inicio', pathMatch: 'full' },
    ],
  },
  // Solo desarrollo: en producción es una lista vacía
  ...rutasDev,
  { path: '**', redirectTo: 'ruta' },
];
