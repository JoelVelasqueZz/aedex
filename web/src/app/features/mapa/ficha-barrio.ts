import { Icono } from '../../ui/icono';
import { Component, inject, input, output } from '@angular/core';
import { Preferencias } from '../../core/preferencias';
import { Simulado } from '../../core/simulado';
import { area } from '../../core/unidades';
import { formatear } from './coropleta';
import { Densidad } from './tipos';

/** Solo cifras agregadas del barrio: nada por vivienda. */
@Component({
  selector: 'app-ficha-barrio',
  imports: [Icono],
  template: `
    @let b = barrio();
    <section class="ficha panel-lateral" aria-labelledby="ficha-titulo">
      <div class="titulo">
        <h2 id="ficha-titulo">{{ simulado.nombre(b.nombre) }}</h2>
        <button type="button" class="cerrar" aria-label="Cerrar la ficha" (click)="cerrar.emit()"><app-icono nombre="cerrar" /></button>
      </div>
      @if (simulado.visible()) {
        <p class="simulado">SIMULADO</p>
      }
      <dl>
        <dt>Área aproximada</dt>
        <dd>{{ area(b.area_km2, unidades().area) }}</dd>
        <dt>Viviendas</dt>
        <dd>{{ n(b.viviendas) }}</dd>
        <dt>Ovitrampas</dt>
        <dd>{{ n(b.ovitrampas) }}</dd>
        <dt>Ovitrampas con focos</dt>
        <dd>{{ n(b.ovitrampas_con_focos) }}</dd>
        <dt>Focos</dt>
        <dd>{{ n(b.focos) }}</dd>
        <dt>Huevos</dt>
        <dd>{{ n(b.huevos) }}</dd>
        <dt>Densidad de focos</dt>
        <dd>{{ n(b.focos_por_km2) }} por km²</dd>
      </dl>
      <button type="button" (click)="ajustar.emit()">Ajustar a este barrio</button>
    </section>
  `,
})
export class FichaBarrio {
  readonly barrio = input.required<Densidad>();
  readonly cerrar = output<void>();
  readonly ajustar = output<void>();
  protected readonly simulado = inject(Simulado);
  protected readonly n = formatear;
  protected readonly area = area;
  protected readonly unidades = inject(Preferencias).valor;
}
