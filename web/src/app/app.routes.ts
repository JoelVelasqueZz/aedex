import { Routes } from '@angular/router';
import { conSesion, sinSesion, soloAdmin } from './core/guards';
import { Ajustes } from './features/ajustes/ajustes';
import { EliminarCuenta } from './features/eliminar-cuenta/eliminar-cuenta';
import { Login } from './features/login/login';
import { Privacidad } from './features/privacidad/privacidad';
import { Resumen } from './features/resumen/resumen';
import { SinAcceso } from './features/sin-acceso/sin-acceso';
import { Usuarios } from './features/usuarios/usuarios';
import { Shell } from './shell/shell';

export const rutas: Routes = [
  { path: 'login', component: Login, title: 'Entrar · AEDEX' },
  { path: 'eliminar-cuenta', component: EliminarCuenta, title: 'Eliminar tu cuenta · AEDEX' },
  { path: 'instalar', loadComponent: () => import('./features/instalar/instalar').then((m) => m.Instalar), title: 'Instalar la app · AEDEX' },
  { path: 'privacidad', component: Privacidad, title: 'Privacidad · AEDEX' },
  { path: 'sin-acceso', component: SinAcceso, title: 'Sin acceso · AEDEX' },
  { path: '', pathMatch: 'full', canMatch: [sinSesion], loadComponent: () => import('./features/publico/publico').then((m) => m.Publico), title: 'El dengue en El Oro · AEDEX' },
  {
    path: '',
    component: Shell,
    canActivate: [conSesion],
    canActivateChild: [conSesion],
    children: [
      { path: '', component: Resumen, title: 'Resumen · AEDEX' },
      { path: 'pronostico', loadComponent: () => import('./features/pronostico/pronostico').then((m) => m.Pronostico), title: 'Pronóstico · AEDEX' },
      { path: 'mapa', loadComponent: () => import('./features/mapa/mapa').then((m) => m.Mapa), title: 'Mapa · AEDEX' },
      { path: 'ovitrampas', loadComponent: () => import('./features/ovitrampas/ovitrampas').then((m) => m.Ovitrampas), title: 'Ovitrampas · AEDEX' },
      { path: 'tecnicos', loadComponent: () => import('./features/tecnicos/tecnicos').then((m) => m.Tecnicos), title: 'Técnicos · AEDEX' },
      { path: 'inspecciones', loadComponent: () => import('./features/inspecciones/inspecciones').then((m) => m.Inspecciones), title: 'Inspecciones · AEDEX' },
      { path: 'reportes', loadComponent: () => import('./features/reportes/reportes').then((m) => m.Reportes), title: 'Reportes · AEDEX' },
      { path: 'alertas', loadComponent: () => import('./features/alertas/alertas').then((m) => m.Alertas), title: 'Alertas · AEDEX' },
      { path: 'ajustes', component: Ajustes, title: 'Ajustes · AEDEX' },
      { path: 'usuarios', component: Usuarios, canActivate: [soloAdmin], title: 'Usuarios · AEDEX' },
    ],
  },
  { path: '**', redirectTo: '' },
];
