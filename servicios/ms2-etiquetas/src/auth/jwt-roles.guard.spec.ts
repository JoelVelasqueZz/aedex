import { ExecutionContext, ForbiddenException, UnauthorizedException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import { JwtRolesGuard } from './jwt-roles.guard';
import { ESCRITURA, LECTURA, Publico, Roles } from './roles';

const SECRETO = 'clave-jwt-de-prueba-de-al-menos-32-bytes';

class Rutas {
  @Roles(...LECTURA) leer() {}
  @Roles(...ESCRITURA) escribir() {}
  @Publico() salud() {}
  sinRoles() {}
}

describe('JwtRolesGuard', () => {
  const jwt = new JwtService({ secret: SECRETO, verifyOptions: { algorithms: ['HS256'] } });
  const guard = new JwtRolesGuard(jwt, new Reflector());
  const token = (rol: string, secreto = SECRETO) => jwt.sign({ sub: '7', rol }, { secret: secreto });

  const ctx = (ruta: keyof Rutas, authorization?: string) =>
    ({
      getHandler: () => Rutas.prototype[ruta],
      getClass: () => Rutas,
      switchToHttp: () => ({ getRequest: () => ({ headers: { authorization } }) }),
    }) as unknown as ExecutionContext;

  it('deja pasar rutas públicas sin token', async () => {
    await expect(guard.canActivate(ctx('salud'))).resolves.toBe(true);
  });

  it('exige token válido', async () => {
    await expect(guard.canActivate(ctx('leer'))).rejects.toThrow(UnauthorizedException);
    await expect(guard.canActivate(ctx('leer', `Bearer ${token('ADMIN', 'otra-clave-distinta-de-al-menos-32-bytes')}`))).rejects.toThrow(
      UnauthorizedException,
    );
  });

  it('TECNICO lee pero no escribe; CIUDADANO no entra', async () => {
    await expect(guard.canActivate(ctx('leer', `Bearer ${token('TECNICO')}`))).resolves.toBe(true);
    await expect(guard.canActivate(ctx('escribir', `Bearer ${token('TECNICO')}`))).rejects.toThrow(ForbiddenException);
    await expect(guard.canActivate(ctx('leer', `Bearer ${token('CIUDADANO')}`))).rejects.toThrow(ForbiddenException);
  });

  it('ADMIN y SUPERVISOR escriben; una ruta sin @Roles queda cerrada', async () => {
    await expect(guard.canActivate(ctx('escribir', `Bearer ${token('ADMIN')}`))).resolves.toBe(true);
    await expect(guard.canActivate(ctx('escribir', `Bearer ${token('SUPERVISOR')}`))).resolves.toBe(true);
    await expect(guard.canActivate(ctx('sinRoles', `Bearer ${token('ADMIN')}`))).rejects.toThrow(ForbiddenException);
  });
});
