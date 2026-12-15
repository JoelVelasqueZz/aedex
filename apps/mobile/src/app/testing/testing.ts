/** JWT sin firma válida, suficiente para la app (la firma la comprueba el backend). */
export function tokenDePrueba(rol = 'TECNICO', sub = '7', enSegundos = 3600): string {
  const b64 = (o: object) => btoa(JSON.stringify(o)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  const exp = Math.floor(Date.now() / 1000) + enSegundos;
  return `${b64({ alg: 'HS256' })}.${b64({ sub, email: 'tecnico@test.ec', rol, exp })}.firma`;
}
