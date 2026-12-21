import { Routes } from '@angular/router';

/** Rutas que solo existen al desarrollar. La compilación de producción usa rutas-dev.prod.ts (vacío). */
export const rutasDev: Routes = [
  { path: 'catalogo', loadChildren: () => import('./catalogo/catalogo.routes').then((m) => m.rutasCatalogo) },
];
