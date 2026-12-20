import { ArgumentMetadata, BadRequestException, ValidationPipe } from '@nestjs/common';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { NuevoReporteDto, ReemplazoReporteDto } from './dto';

describe('DTO de reportes', () => {
  // Las mismas opciones que configurarApp
  const pipe = new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true });
  const meta: ArgumentMetadata = { type: 'body', metatype: ReemplazoReporteDto };
  const completo = { tipo_criadero: 'TANQUE', ubicacion: { lat: -3.258, lng: -79.955 } };
  const probar = (cuerpo: unknown) => pipe.transform(cuerpo, meta);

  it('acepta el reemplazo completo', async () => {
    await expect(probar(completo)).resolves.toMatchObject(completo);
  });

  it.each([
    ['sin tipo_criadero', { ubicacion: completo.ubicacion }],
    ['sin ubicacion', { tipo_criadero: 'TANQUE' }],
    ['ubicacion incompleta', { ...completo, ubicacion: { lat: -3 } }],
    ['ubicacion nula', { ...completo, ubicacion: null }],
    ['tipo fuera de la lista', { ...completo, tipo_criadero: 'PISCINA' }],
    ['latitud imposible', { ...completo, ubicacion: { lat: -91, lng: 0 } }],
    ['campo de más en ubicacion', { ...completo, ubicacion: { lat: 0, lng: 0, alt: 1 } }],
    ['id', { ...completo, id: '00000000-0000-4000-8000-000000000000' }],
    ['usuario_id', { ...completo, usuario_id: '1' }],
    ['simulado', { ...completo, simulado: false }],
    ['creado_en', { ...completo, creado_en: '2020-01-01' }],
    ['foto', { ...completo, foto: 'x' }],
  ])('rechaza %s', async (_caso, cuerpo) => {
    await expect(probar(cuerpo)).rejects.toThrow(BadRequestException);
  });

  it('el alta sigue exigiendo el id', async () => {
    const errores = await validate(plainToInstance(NuevoReporteDto, completo));
    expect(errores.map((e) => e.property)).toEqual(['id']);
  });
});
