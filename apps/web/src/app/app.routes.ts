import { Routes } from '@angular/router';
import { conSesion, soloAdmin } from './core/guards';
import { Ajustes } from './features/ajustes';
import { Login } from './features/login';
import { Pendiente } from './features/pendiente';
import { Resumen } from './features/resumen';
import { SinAcceso } from './features/sin-acceso';
import { Usuarios } from './features/usuarios';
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
      { path: 'inspecciones', component: Pendiente, title: 'Inspecciones · VectorTrack', data: { titulo: 'Inspecciones' } },
      { path: 'alertas', component: Pendiente, title: 'Alertas · VectorTrack', data: { titulo: 'Alertas' } },
      { path: 'ajustes', component: Ajustes, title: 'Ajustes · VectorTrack' },
      { path: 'usuarios', component: Usuarios, canActivate: [soloAdmin], title: 'Usuarios · VectorTrack' },
    ],
  },
  { path: '**', redirectTo: '' },
];
