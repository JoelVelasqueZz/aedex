import { Routes } from '@angular/router';
import { conSesion, soloAdmin } from './core/guards';
import { Ajustes } from './features/ajustes/ajustes';
import { Login } from './features/login/login';
import { Resumen } from './features/resumen/resumen';
import { SinAcceso } from './features/sin-acceso/sin-acceso';
import { Usuarios } from './features/usuarios/usuarios';
import { Shell } from './shell/shell';

export const rutas: Routes = [
  { path: 'login', component: Login, title: 'Entrar · VectorTrack' },
  { path: 'sin-acceso', component: SinAcceso, title: 'Sin acceso · VectorTrack' },
  {
    path: '',
    component: Shell,
    canActivate: [conSesion],
    canActivateChild: [conSesion],
    children: [
      { path: '', component: Resumen, title: 'Resumen · VectorTrack' },
      { path: 'mapa', loadComponent: () => import('./features/mapa/mapa').then((m) => m.Mapa), title: 'Mapa · VectorTrack' },
      { path: 'inspecciones', loadComponent: () => import('./features/inspecciones/inspecciones').then((m) => m.Inspecciones), title: 'Inspecciones · VectorTrack' },
      { path: 'alertas', loadComponent: () => import('./features/alertas/alertas').then((m) => m.Alertas), title: 'Alertas · VectorTrack' },
      { path: 'ajustes', component: Ajustes, title: 'Ajustes · VectorTrack' },
      { path: 'usuarios', component: Usuarios, canActivate: [soloAdmin], title: 'Usuarios · VectorTrack' },
    ],
  },
  { path: '**', redirectTo: '' },
];
