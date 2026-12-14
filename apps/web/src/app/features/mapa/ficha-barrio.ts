import { Component, input, output } from '@angular/core';
import { formatear } from './coropleta';
import { Densidad } from './tipos';

/** Solo cifras agregadas del barrio: nada por vivienda. */
@Component({
  selector: 'app-ficha-barrio',
  template: `
    @let b = barrio();
    <section class="ficha panel-lateral" aria-labelledby="ficha-titulo">
      <div class="titulo">
        <h2 id="ficha-titulo">{{ b.nombre }}</h2>
        <button type="button" class="cerrar" aria-label="Cerrar la ficha" (click)="cerrar.emit()">×</button>
      </div>
      <p class="simulado">SIMULADO</p>
      <dl>
        <dt>Área aproximada</dt>
        <dd>{{ n(b.area_km2) }} km²</dd>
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
  protected readonly n = formatear;
}
