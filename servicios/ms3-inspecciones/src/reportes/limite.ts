/**
 * Comprueba los dos cupos y, solo si caben ambos, los consume: todo en un EVAL,
 * para que las peticiones simultáneas no se cuelen. Devuelve 0, o cuál se agotó.
 * KEYS: usuario, IP. ARGV: máximo usuario, máximo IP, caducidad en segundos.
 */
export const CONSUMIR = `for i = 1, 2 do
  if tonumber(redis.call('GET', KEYS[i]) or '0') >= tonumber(ARGV[i]) then return i end
end
for i = 1, 2 do
  if redis.call('INCR', KEYS[i]) == 1 then redis.call('EXPIRE', KEYS[i], ARGV[3]) end
end
return 0`;

/** Devuelve el cupo de un reporte que al final no se guardó. */
export const DEVOLVER = `for i = 1, 2 do
  if tonumber(redis.call('GET', KEYS[i]) or '0') > 0 then redis.call('DECR', KEYS[i]) end
end
return 0`;

export const CADUCIDAD_S = 2 * 24 * 60 * 60;

/** Claves del día en hora de Ecuador (UTC-5, sin horario de verano). */
export function claves(usuarioId: string, ip: string, ahora = Date.now()): [string, string] {
  const dia = new Date(ahora - 5 * 3_600_000).toISOString().slice(0, 10);
  return [`reportes:u:${usuarioId}:${dia}`, `reportes:ip:${ip}:${dia}`];
}
