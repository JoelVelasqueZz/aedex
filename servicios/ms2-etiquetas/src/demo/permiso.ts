/** La siembra escribe directo en la base: solo corre si la lanza scripts/datos-demo.ps1. */
export function exigirPermiso(env: NodeJS.ProcessEnv): void {
  if (env.DATOS_DEMO !== 'si') {
    throw new Error('Los datos de demostración se gestionan con scripts/datos-demo.ps1');
  }
}
