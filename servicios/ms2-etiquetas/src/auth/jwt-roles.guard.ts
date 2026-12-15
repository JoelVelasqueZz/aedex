import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import { PUBLICO, ROLES } from './roles';

export interface Usuario {
  sub: string;
  email?: string;
  rol: string;
}

/**
 * Valida el JWT emitido por auth-service (HS256, mismo JWT_SECRET) sin
 * consultar su base, y exige uno de los roles declarados con @Roles.
 * Una ruta sin @Roles ni @Publico queda cerrada.
 */
@Injectable()
export class JwtRolesGuard implements CanActivate {
  constructor(
    private readonly jwt: JwtService,
    private readonly reflector: Reflector,
  ) {}

  async canActivate(ctx: ExecutionContext): Promise<boolean> {
    const objetivos = [ctx.getHandler(), ctx.getClass()];
    if (this.reflector.getAllAndOverride<boolean>(PUBLICO, objetivos)) return true;

    const req = ctx.switchToHttp().getRequest();
    const [tipo, token] = String(req.headers?.authorization ?? '').split(' ');
    if (tipo !== 'Bearer' || !token) throw new UnauthorizedException('Falta el token');

    let usuario: Usuario;
    try {
      usuario = await this.jwt.verifyAsync<Usuario>(token);
    } catch {
      throw new UnauthorizedException('Token inválido o vencido');
    }
    req.usuario = usuario;

    const roles = this.reflector.getAllAndOverride<string[]>(ROLES, objetivos);
    if (!roles?.length || !roles.includes(usuario.rol)) {
      throw new ForbiddenException('No tiene permiso para esta operación');
    }
    return true;
  }
}
