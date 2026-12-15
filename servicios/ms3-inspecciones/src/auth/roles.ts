import { SetMetadata } from '@nestjs/common';

export const ROLES = 'roles';
export const PUBLICO = 'publico';

/** Roles que emite auth-service en el claim "rol". */
export const LECTURA = ['ADMIN', 'SUPERVISOR', 'TECNICO'];
export const ESCRITURA = ['ADMIN', 'SUPERVISOR'];

export const Roles = (...roles: string[]) => SetMetadata(ROLES, roles);
export const Publico = () => SetMetadata(PUBLICO, true);
