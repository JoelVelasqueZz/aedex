/** Utilidades solo para pruebas. */
export const token = (claims: Record<string, unknown> = {}) =>
  `x.${btoa(JSON.stringify({ sub: '1', email: 'a@b.ec', rol: 'ADMIN', exp: Math.floor(Date.now() / 1000) + 3600, ...claims }))}.y`;
